// POST -> { url } for Stripe's billing portal: change plan, update card, cancel, invoices.
import { admin, cors, getUser, json, SITE_URL, stripe, StripeNotConfigured } from "../_shared/common.ts";

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json({ error: "method_not_allowed" }, 405);
  try {
    const user = await getUser(req);
    if (!user) return json({ error: "not_signed_in" }, 401);
    const { data: sub } = await admin().from("subscriptions").select("stripe_customer_id").eq("user_id", user.id).maybeSingle();
    if (!sub?.stripe_customer_id) return json({ error: "no_billing_account" }, 404);
    const portal = await stripe().billingPortal.sessions.create({
      customer: sub.stripe_customer_id,
      return_url: `${SITE_URL}/app#profile`,
    });
    return json({ url: portal.url });
  } catch (e) {
    console.error(e);
    if (e instanceof StripeNotConfigured) return json({ error: "stripe_not_configured" }, 503);
    return json({ error: "portal_failed" }, 500);
  }
});
