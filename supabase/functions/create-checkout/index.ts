// POST { tier: 1 | 2 | 3, billing?: "monthly" | "yearly", code?: string } -> { url }
// New members go to Stripe Checkout. Only Herder has a free trial: 7 days, once per member.
// A tester code (made in the Admin centre) gives its tier free for 1 to 3 months instead,
// with no card needed; the membership cancels itself at the end unless a card is added.
// Members who already pay go to the billing portal to change plan.
import { admin, cors, getUser, json, LIVE_STATUSES, priceForTier, SITE_URL, stripe, StripeNotConfigured, TRIAL_DAYS, TRIAL_TIER } from "../_shared/common.ts";

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json({ error: "method_not_allowed" }, 405);
  try {
    const user = await getUser(req);
    if (!user) return json({ error: "not_signed_in" }, 401);
    const body = await req.json().catch(() => ({}));
    let { tier, billing = "monthly" } = body;
    const code = typeof body.code === "string" && body.code.trim() ? body.code.trim().toUpperCase().slice(0, 40) : null;
    if (!code && ![1, 2, 3].includes(tier)) return json({ error: "bad_tier" }, 400);
    if (!["monthly", "yearly"].includes(billing)) return json({ error: "bad_billing" }, 400);

    const db = admin();
    const { data: sub } = await db.from("subscriptions").select("*").eq("user_id", user.id).maybeSingle();

    let free: { code: string; tier: number; months: number } | null = null;
    if (code) {
      if (sub?.stripe_subscription_id && LIVE_STATUSES.includes(sub.status)) return json({ error: "code_member_already" }, 409);
      const { data: problem, error: pe } = await db.rpc("code_problem", { p_code: code, p_user: user.id });
      if (pe) throw pe;
      if (problem) return json({ error: problem }, 400);
      const { data: c, error: ce } = await db.from("access_codes").select("code, tier, months").eq("code", code).single();
      if (ce) throw ce;
      // The code decides the tier, and its free month is on the monthly price.
      free = c;
      tier = c.tier;
      billing = "monthly";
    }

    if (sub?.stripe_subscription_id && LIVE_STATUSES.includes(sub.status)) {
      const portal = await stripe().billingPortal.sessions.create({
        customer: sub.stripe_customer_id,
        return_url: `${SITE_URL}/app#profile`,
      });
      return json({ url: portal.url, portal: true });
    }

    let customer = sub?.stripe_customer_id as string | undefined;
    if (!customer) {
      // One Stripe customer per member, even if two requests race: the idempotency
      // key makes Stripe return the same customer for the same member.
      const c = await stripe().customers.create(
        { email: user.email, metadata: { user_id: user.id } },
        { idempotencyKey: `customer-${user.id}` },
      );
      customer = c.id;
      const { error } = await db.from("subscriptions").upsert({ user_id: user.id, stripe_customer_id: customer });
      if (error) throw error;
    }

    const price = await priceForTier(tier, billing);
    const trial = !free && tier === TRIAL_TIER && !sub?.had_trial;
    // The free months end on the same date a number of months from now (Stripe needs a timestamp).
    let freeEnd = 0;
    if (free) {
      const d = new Date();
      d.setUTCMonth(d.getUTCMonth() + free.months);
      freeEnd = Math.floor(d.getTime() / 1000);
    }
    // A double click, or a retry after a timeout, gets the same Checkout page back
    // instead of a second one (which could start a second subscription). The key
    // changes every hour, so a member who comes back later gets a fresh page.
    const hour = Math.floor(Date.now() / 3_600_000);
    const session = await stripe().checkout.sessions.create({
      mode: "subscription",
      customer,
      client_reference_id: user.id,
      line_items: [{ price: price.id, quantity: 1 }],
      subscription_data: {
        metadata: { user_id: user.id, ...(free ? { code: free.code, code_tier: String(free.tier) } : {}) },
        // Flexible billing mode: Stripe's recommended mode for new subscriptions.
        billing_mode: { type: "flexible" },
        ...(trial ? { trial_period_days: TRIAL_DAYS } : {}),
        ...(free ? {
          trial_end: freeEnd,
          // No card at the end of the free months: the membership ends rather than going unpaid.
          trial_settings: { end_behavior: { missing_payment_method: "cancel" } },
        } : {}),
      },
      // Testers on a code don't need to enter a card.
      ...(free ? { payment_method_collection: "if_required" as const } : { allow_promotion_codes: true }),
      custom_text: {
        submit: {
          message: free
            ? `Your free ${free.months === 1 ? "month" : `${free.months} months`} needs no card. It ends on its own unless you add a card in your billing settings. By starting it you agree to our Terms of Service (${SITE_URL}/terms.html) and Privacy Policy (${SITE_URL}/privacy.html).`
            : `Your membership renews automatically until you cancel. By starting it you agree to our Terms of Service (${SITE_URL}/terms.html) and Privacy Policy (${SITE_URL}/privacy.html).`,
        },
      },
      success_url: `${SITE_URL}/app?checkout=success`,
      cancel_url: `${SITE_URL}/app?checkout=cancelled`,
    }, { idempotencyKey: `checkout-${user.id}-${price.id}-${free ? `code-${free.code}` : trial ? "trial" : "paid"}-${hour}` });
    return json({ url: session.url });
  } catch (e) {
    console.error(e);
    if (e instanceof StripeNotConfigured) return json({ error: "stripe_not_configured" }, 503);
    return json({ error: "checkout_failed" }, 500);
  }
});
