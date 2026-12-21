# Stripe integration plan and review

Generated with Stripe's implementation planner (Stripe MCP, `stripe_implementation_planner`) on
21 December 2026, then checked against the code in `supabase/functions/` and `scripts/stripe-setup.mjs`.

## What the planner chose for the Sheepdog Hub

| Decision | Choice | Why |
|---|---|---|
| How to collect payment | **Stripe-hosted Checkout** (Stripe's default) | Web site, a redirect is fine, no custom payment page needed |
| Pricing model | **Flat rate**: Pup, Herder, Top Dog, monthly or yearly | No seats or usage |
| Billing model | **Free trial with a card on file**, Herder only, 7 days, once per member | Card taken at sign-up, converts to paid automatically |
| Changes after sign-up | **Customer Portal** | Members upgrade, downgrade, update their card and cancel themselves |
| Failed payments | **Stripe's defaults**: Smart Retries, failed-payment emails, automatic card updates | No code; Dashboard settings |
| Tax | **Free threshold monitoring** for now | Below the UK VAT threshold; switch on Stripe Tax collection when you register for VAT |
| Sales-team contracts (Quotes) | Not used | Self-serve only |

### Connect and Payments

Payments is covered: Checkout takes card payments for the subscriptions. **Connect isn't needed**
for this business. Connect is for platforms that pay money out to other people, such as a
marketplace paying sellers. Consider it only if you later pay Guides, affiliates or partners through Stripe.

## Review of the existing code

Already in line with the plan: hosted Checkout in subscription mode, prices found by lookup key,
the trial on Herder only, the Customer Portal (switch plans, update card, cancel at period end,
invoices), webhook signatures checked on the raw body, secrets read from server settings only,
and access decided by the database row the webhook writes.

Changed to meet the plan's production rules:

1. **Stripe library 17.7.0 → 23.4.0** (API version `2026-12-16.endive`, pinned by the library).
2. **Flexible billing mode** on new subscriptions (Stripe's default recommendation).
3. **Webhook re-reads the subscription from Stripe for every event** instead of trusting the
   event's copy. Duplicate, late or out-of-order events then write the same up-to-date row.
4. **`invoice.paid` and `invoice.payment_failed` handled**: renewals and failed payments update
   the member's status (active, past_due, unpaid) straight away.
5. **Mismatch check**: a subscription is never attached to a member whose stored Stripe customer
   is different, and an event about an old, ended subscription can't overwrite a newer one.
6. **Idempotency keys**: one Stripe customer per member even if two requests race, and a double
   click on "Join" returns the same Checkout page instead of risking a second subscription.
7. **Any live subscription** (active, trialing, past due, unpaid or paused) sends the member to
   the portal rather than to a new Checkout.
8. **Setup script** finds existing products by listing them (search can lag a minute and cause
   duplicates on a quick re-run), and accepts an optional `TAX_CODE`.

Verified in the Stripe test sandbox: the products and six prices exist, a re-run creates nothing
new, and Stripe accepts the Checkout settings (flexible billing, the trial, the terms message;
a repeated request returns the same page).

## Live test, 21 December 2026 (Stripe test sandbox → live Supabase project)

Functions deployed; webhook `we_1UpF1TJt24gBTS0gSE6TOoSq` sends 8 events. With a throwaway member:

| Step | Result |
|---|---|
| Unsigned or forged webhook request | Rejected (400) |
| Herder subscription with a 7-day trial | Member's row: Herder, trialing, monthly, trial end and renewal date stored |
| Switch to Top Dog during the trial | Row says Top Dog; member still gets Herder (23 resources, no Top Dog ones) |
| Cancel | Row says canceled; member gets nothing |
| Stripe's delivery | All 5 events delivered and accepted, none waiting |

The test member and Stripe customer were deleted afterwards.

The functions read the Stripe key from the Edge Function secret `STRIPE_SECRET_KEY`, or
`Stripe Secret Key` (the name used in this project's dashboard).

## Still to do

- **Front end**: after Checkout, show "Setting up your membership…" until the webhook has
  confirmed the subscription, rather than assuming success from the `?checkout=success` address.
- **Dashboard settings** (Billing → Revenue recovery): turn on Smart Retries, failed-payment and
  expiring-card emails, and automatic card updates; choose what happens when retries run out
  (recommended: cancel the subscription).
- **Tax**: choose your product tax code from https://docs.stripe.com/tax/tax-codes (Stripe won't
  pick it for you, and neither will we), add your head-office address in Stripe Tax settings,
  then run the setup script with `TAX_CODE=...`.
- **Optional, newer Stripe features the planner mentioned**: trial offers and Accounts v2
  customers. Neither is needed; the current Customers and `trial_period_days` approach is
  fully supported.
