// POST { tier: 1 | 2 | 3, billing?: "monthly" | "yearly" } -> { url }
// New members go to Stripe Checkout. Only Herder has a free trial: 7 days, once per member.
// Members who already pay go to the billing portal to change plan.
import { admin, cors, getUser, json, LIVE_STATUSES, priceForTier, SITE_URL, stripe, StripeNotConfigured, TRIAL_DAYS, TRIAL_TIER } from "../_shared/common.ts";

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json({ error: "method_not_allowed" }, 405);
  try {
    const user = await getUser(req);
    if (!user) return json({ error: "not_signed_in" }, 401);
    const { tier, billing = "monthly" } = await req.json().catch(() => ({}));
    if (![1, 2, 3].includes(tier)) return json({ error: "bad_tier" }, 400);
    if (!["monthly", "yearly"].includes(billing)) return json({ error: "bad_billing" }, 400);

    const db = admin();
    const { data: sub } = await db.from("subscriptions").select("*").eq("user_id", user.id).maybeSingle();

    if (sub?.stripe_subscription_id && LIVE_STATUSES.includes(sub.status)) {
      const portal = await stripe().billingPortal.sessions.create({
        customer: sub.stripe_customer_id,
        return_url: `${SITE_URL}/#profile`,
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
    const trial = tier === TRIAL_TIER && !sub?.had_trial;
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
        metadata: { user_id: user.id },
        // Flexible billing mode: Stripe's recommended mode for new subscriptions.
        billing_mode: { type: "flexible" },
        ...(trial ? { trial_period_days: TRIAL_DAYS } : {}),
      },
      allow_promotion_codes: true,
      custom_text: {
        submit: {
          message: `Your membership renews automatically until you cancel. By starting it you agree to our Terms of Service (${SITE_URL}/terms.html) and Privacy Policy (${SITE_URL}/privacy.html).`,
        },
      },
      success_url: `${SITE_URL}/?checkout=success`,
      cancel_url: `${SITE_URL}/?checkout=cancelled`,
    }, { idempotencyKey: `checkout-${user.id}-${price.id}-${trial ? "trial" : "paid"}-${hour}` });
    return json({ url: session.url });
  } catch (e) {
    console.error(e);
    if (e instanceof StripeNotConfigured) return json({ error: "stripe_not_configured" }, 503);
    return json({ error: "checkout_failed" }, 500);
  }
});
