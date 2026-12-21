// Stripe -> Supabase. The only place a member's tier is ever set.
// Deployed with JWT verification off (Stripe can't send a Supabase token);
// every event is checked against Stripe's signature instead.
import Stripe from "npm:stripe@17.7.0";
import { admin, stripe } from "../_shared/common.ts";

const secret = Deno.env.get("STRIPE_WEBHOOK_SECRET") ?? "";
const crypto = Stripe.createSubtleCryptoProvider();

const ts = (s?: number | null) => (s ? new Date(s * 1000).toISOString() : null);

async function sync(s: Stripe.Subscription) {
  const db = admin();
  let userId = s.metadata?.user_id;
  const customer = typeof s.customer === "string" ? s.customer : s.customer.id;
  if (!userId) {
    const { data } = await db.from("subscriptions").select("user_id").eq("stripe_customer_id", customer).maybeSingle();
    userId = data?.user_id;
  }
  if (!userId) throw new Error(`No member for customer ${customer}`);

  const item = s.items.data[0];
  const tier = Number(item?.price?.metadata?.tier ?? 0);
  // current_period_end moved onto the item in newer Stripe API versions.
  // deno-lint-ignore no-explicit-any
  const periodEnd = (item as any)?.current_period_end ?? (s as any).current_period_end;

  const { data: prev } = await db.from("subscriptions").select("had_trial").eq("user_id", userId).maybeSingle();
  const { error } = await db.from("subscriptions").upsert({
    user_id: userId,
    stripe_customer_id: customer,
    stripe_subscription_id: s.id,
    tier: tier >= 1 && tier <= 3 ? tier : 0,
    billing: item?.price?.recurring?.interval === "year" ? "yearly" : "monthly",
    status: s.status,
    had_trial: Boolean(prev?.had_trial || s.trial_end),
    trial_end: ts(s.trial_end),
    current_period_end: ts(periodEnd),
    cancel_at_period_end: s.cancel_at_period_end,
    updated_at: new Date().toISOString(),
  });
  if (error) throw error;
}

Deno.serve(async (req) => {
  const sig = req.headers.get("stripe-signature");
  if (req.method !== "POST" || !sig) return new Response("bad request", { status: 400 });
  const body = await req.text();
  let event: Stripe.Event;
  try {
    event = await stripe.webhooks.constructEventAsync(body, sig, secret, undefined, crypto);
  } catch {
    return new Response("invalid signature", { status: 400 });
  }
  try {
    switch (event.type) {
      case "customer.subscription.created":
      case "customer.subscription.updated":
      case "customer.subscription.deleted":
      case "customer.subscription.paused":
      case "customer.subscription.resumed":
        await sync(event.data.object as Stripe.Subscription);
        break;
      case "checkout.session.completed": {
        const cs = event.data.object as Stripe.Checkout.Session;
        if (cs.subscription) {
          const id = typeof cs.subscription === "string" ? cs.subscription : cs.subscription.id;
          await sync(await stripe.subscriptions.retrieve(id));
        }
        break;
      }
    }
    return new Response(JSON.stringify({ received: true }), { headers: { "Content-Type": "application/json" } });
  } catch (e) {
    console.error(e);
    return new Response("handler error", { status: 500 }); // Stripe retries
  }
});
