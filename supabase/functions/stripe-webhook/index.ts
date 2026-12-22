// Stripe -> Supabase. The only place a member's tier is ever set.
// Deployed with JWT verification off (Stripe can't send a Supabase token);
// every event is checked against Stripe's signature instead.
//
// Stripe can send events twice, late or out of order. So every event is used
// only as a signal: the handler fetches the subscription's current state from
// Stripe and stores that. Handling the same event again, or an older event after
// a newer one, writes the same up-to-date row.
import Stripe from "npm:stripe@23.4.0";
import { admin, stripe } from "../_shared/common.ts";

const secret = Deno.env.get("STRIPE_WEBHOOK_SECRET") ?? "";
const crypto = Stripe.createSubtleCryptoProvider();

const ts = (s?: number | null) => (s ? new Date(s * 1000).toISOString() : null);
const idOf = (x: string | { id: string } | null | undefined) => (typeof x === "string" ? x : x?.id ?? null);

class Mismatch extends Error {}

async function sync(subscriptionId: string) {
  const s = await stripe().subscriptions.retrieve(subscriptionId);
  const db = admin();
  const customer = idOf(s.customer)!;

  // Find the member by our own references: the user id we put on the
  // subscription at checkout, or else the customer id we stored.
  let userId = s.metadata?.user_id as string | undefined;
  if (!userId) {
    const { data } = await db.from("subscriptions").select("user_id").eq("stripe_customer_id", customer).maybeSingle();
    userId = data?.user_id;
  }
  // Not found yet (for example, the member's row is still being saved): fail so Stripe retries.
  if (!userId) throw new Error(`No member for customer ${customer}`);

  const { data: prev } = await db.from("subscriptions")
    .select("stripe_customer_id, stripe_subscription_id, had_trial").eq("user_id", userId).maybeSingle();
  if (!prev) throw new Error(`No subscriptions row for member ${userId}`);
  // The stored customer must be the one Stripe reports; never move a member onto someone else's billing.
  if (prev.stripe_customer_id && prev.stripe_customer_id !== customer) {
    throw new Mismatch(`Subscription ${s.id} is for customer ${customer}, but member ${userId} has ${prev.stripe_customer_id}`);
  }
  // A member has one subscription. An event about an older, ended one must not replace a newer one.
  if (prev.stripe_subscription_id && prev.stripe_subscription_id !== s.id && ["canceled", "incomplete_expired"].includes(s.status)) {
    console.log(`Ignoring ended subscription ${s.id}; member ${userId} now has ${prev.stripe_subscription_id}`);
    return;
  }

  const item = s.items.data[0];
  const tier = Number(item?.price?.metadata?.tier ?? 0);
  // A tester code's free month: count the code once, and let the trial reach the code's tier.
  const code = s.metadata?.code as string | undefined;
  const codeTier = Number(s.metadata?.code_tier ?? 0);
  if (code) {
    const { error: re } = await db.rpc("redeem_code", { p_user: userId, p_code: code, p_sub: s.id });
    if (re) throw re;
  }
  const { error } = await db.from("subscriptions").update({
    stripe_customer_id: customer,
    stripe_subscription_id: s.id,
    tier: tier >= 1 && tier <= 3 ? tier : 0,
    billing: item?.price?.recurring?.interval === "year" ? "yearly" : "monthly",
    status: s.status,
    had_trial: Boolean(prev.had_trial || s.trial_end),
    code_tier: code && (codeTier === 2 || codeTier === 3) ? codeTier : null,
    trial_end: ts(s.trial_end),
    current_period_end: ts(item?.current_period_end),
    cancel_at_period_end: s.cancel_at_period_end,
    updated_at: new Date().toISOString(),
  }).eq("user_id", userId);
  if (error) throw error;
}

// Which subscription an event is about, or null if it's not about one.
function subscriptionOf(event: Stripe.Event): string | null {
  switch (event.type) {
    case "customer.subscription.created":
    case "customer.subscription.updated":
    case "customer.subscription.deleted":
    case "customer.subscription.paused":
    case "customer.subscription.resumed":
      return event.data.object.id;
    case "checkout.session.completed":
      return event.data.object.mode === "subscription" ? idOf(event.data.object.subscription) : null;
    // Renewals and failed payments: the subscription's status (active, past_due,
    // unpaid) is what decides access, so re-read it.
    case "invoice.paid":
    case "invoice.payment_failed":
      return idOf(event.data.object.parent?.subscription_details?.subscription);
    default:
      return null;
  }
}

Deno.serve(async (req) => {
  const sig = req.headers.get("stripe-signature");
  if (req.method !== "POST" || !sig) return new Response("bad request", { status: 400 });
  const body = await req.text();
  let event: Stripe.Event;
  try {
    // Checking the signature needs only the signing secret, not the API key.
    event = await Stripe.webhooks.constructEventAsync(body, sig, secret, undefined, crypto);
  } catch {
    return new Response("invalid signature", { status: 400 });
  }
  try {
    const id = subscriptionOf(event);
    if (id) await sync(id);
    return new Response(JSON.stringify({ received: true }), { headers: { "Content-Type": "application/json" } });
  } catch (e) {
    console.error(event.id, event.type, e);
    // A mismatch won't fix itself, so don't ask Stripe to retry it for days; it's in the logs.
    if (e instanceof Mismatch) return new Response(JSON.stringify({ received: true, ignored: "mismatch" }), { headers: { "Content-Type": "application/json" } });
    return new Response("handler error", { status: 500 }); // Stripe retries
  }
});
