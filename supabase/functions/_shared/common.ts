import Stripe from "npm:stripe@23.4.0";
import { createClient, type User } from "npm:@supabase/supabase-js@2.49.1";

// The SDK pins its API version (2026-12-16.endive for 23.4.0), so a Dashboard
// change to the account's default version can't change how these functions behave.
// Made on first use: the library refuses to start without a key, and a missing
// key should give a clear error, not stop the function from booting.
export class StripeNotConfigured extends Error {
  constructor() { super("No Stripe key in the Edge Function secrets (STRIPE_SECRET_KEY or \"Stripe Secret Key\")"); }
}
let client: Stripe | undefined;
export function stripe(): Stripe {
  if (!client) {
    // The conventional name first; "Stripe Secret Key" is the name used in this project's dashboard.
    const key = Deno.env.get("STRIPE_SECRET_KEY") || Deno.env.get("Stripe Secret Key");
    if (!key) throw new StripeNotConfigured();
    client = new Stripe(key, { httpClient: Stripe.createFetchHttpClient(), maxNetworkRetries: 2 });
  }
  return client;
}

// A subscription is "live" in any of these states: the member keeps a billing
// account and changes plans in the portal rather than starting a second subscription.
export const LIVE_STATUSES = ["active", "trialing", "past_due", "unpaid", "paused"];

export const SITE_URL = (Deno.env.get("SITE_URL") ?? "").replace(/\/$/, "");

// Prices are found by lookup key, set up by scripts/stripe-setup.mjs.
// Yearly prices are 10 x monthly: two months free.
const TIER_ID: Record<number, string> = { 1: "pup", 2: "herder", 3: "topdog" };
export type Billing = "monthly" | "yearly";
export const lookupKey = (tier: number, billing: Billing) => `${TIER_ID[tier]}_${billing}`;
export const TRIAL_DAYS = 7;
// The free trial is on Herder only. Pup and Top Dog are charged from day one.
export const TRIAL_TIER = 2;

export const cors = {
  "Access-Control-Allow-Origin": SITE_URL || "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

export const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });

// Service-role client: bypasses row-level security, so only use it server-side.
export const admin = () =>
  createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, {
    auth: { persistSession: false },
  });

// The signed-in member making the request, from their access token.
export async function getUser(req: Request): Promise<User | null> {
  const token = (req.headers.get("Authorization") ?? "").replace(/^Bearer\s+/i, "");
  if (!token) return null;
  const { data, error } = await admin().auth.getUser(token);
  return error ? null : data.user;
}

export async function priceForTier(tier: number, billing: Billing) {
  const key = lookupKey(tier, billing);
  const { data } = await stripe().prices.list({ lookup_keys: [key], active: true, limit: 1 });
  if (!data.length) throw new Error(`No active Stripe price with lookup key ${key}`);
  return data[0];
}
