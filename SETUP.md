# The Sheepdog Marketing Hub: moving to real logins and payments

## What's in this folder

| Path | What it is | Status |
|---|---|---|
| `index.html` | The current MVP (demo sign-in, browser storage) | Live as a claude.ai page |
| `supabase/migrations/…_init.sql` | Database: profiles, subscriptions, content, member progress, Guide requests, security rules | Built and tested |
| `supabase/seed.sql` | All 32 resources, 16 courses and 52 lessons, generated from `index.html` | Built |
| `supabase/tests/` | 23 security checks run against plain Postgres | All pass |
| `supabase/functions/create-checkout` | Sends a member to Stripe Checkout (7-day trial the first time) | Built, type-checked |
| `supabase/functions/customer-portal` | Opens Stripe's billing portal (change plan, card, cancel) | Built, type-checked |
| `supabase/functions/stripe-webhook` | Stripe tells the database which tier a member has paid for | Built, type-checked |
| `scripts/stripe-setup.mjs` | Creates the three products with monthly and yearly GBP prices in Stripe | Built |
| `scripts/make-seed.mjs` | Rebuilds `seed.sql` from the content in `index.html` | Built |
| Front end using Supabase and Stripe | The site itself, signing in for real | Next, once accounts exist |

## Decisions made
- Prices: Pup £29.99, Herder £59.99, Top Dog £139.99 a month, or yearly at 10× monthly (two months free): £299.90, £599.90 and £1,399.90. Members can switch between monthly and yearly in the billing portal.
- Free trial: 7 days, once per member, card taken at sign-up.
- Sign-in: email and password, with email verification and password reset.
- Guide requests: none on Pup, 2 a month on Herder, 6 on Top Dog. The database enforces this, with months running on UK time.
- A failed payment (`past_due`) keeps access while Stripe retries. Cancelling keeps access to the end of the paid period.

## What the owner needs to do
1. **Connect GitHub to Claude** at https://claude.ai/connect-github so the code can live in a repository.
2. **Create a Supabase project** at https://supabase.com. Pick the London (eu-west-2) region. Note the project's reference: the short code in its web address.
3. **Create a Stripe account** at https://stripe.com and stay in **test mode** for now.
4. Tell Claude when these are ready. Claude will then ask for the Supabase project reference, and for the keys through a secure form, never in chat.

## Deploy steps (Claude runs these once access is set up)
```bash
supabase link --project-ref <ref>
supabase db push
psql "$DATABASE_URL" -f supabase/seed.sql
STRIPE_SECRET_KEY=sk_test_... node scripts/stripe-setup.mjs
supabase secrets set STRIPE_SECRET_KEY=... STRIPE_WEBHOOK_SECRET=... SITE_URL=https://...
supabase functions deploy create-checkout customer-portal
supabase functions deploy stripe-webhook --no-verify-jwt
```
Then add a webhook endpoint in Stripe pointing at `https://<ref>.supabase.co/functions/v1/stripe-webhook` with these events: `checkout.session.completed` and `customer.subscription.created`, `.updated`, `.deleted`, `.paused` and `.resumed`.

## Making yourself admin
After you sign up on the real site, run this once in Supabase's SQL editor:
```sql
update public.profiles set role = 'admin'
where id = (select id from auth.users where email = 'YOUR EMAIL');
```
Then turn on two-factor sign-in for that account. The demo's Admin / Admin account goes away.

## Running the security tests locally
```bash
psql -d test -f supabase/tests/supabase_stub.sql
psql -d test -f supabase/migrations/20261221000000_init.sql
psql -d test -f supabase/seed.sql
psql -d test -f supabase/tests/rls_test.sql
```
