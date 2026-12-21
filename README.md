# The Sheepdog Marketing Hub

A membership site of marketing plans, strategies, training and done-for-you help for small businesses, sold in three tiers:

| Tier | Monthly | Yearly (2 months free) | Includes |
|---|---|---|---|
| Pup | £29.99 | £299.90 | Social media and website basics, starter training |
| Herder | £59.99 | £599.90 | Advanced tactics and projects, more training, 2 Ask a Guide requests a month |
| Top Dog | £139.99 | £1,399.90 | Full-suite strategy, all training, 6 Ask a Guide requests a month |

Herder is the recommended tier and the only one with a free trial: 7 days, once per member. Pup and Top Dog are charged from day one.

## Status

**`index.html` is the working MVP.** It runs as the claude.ai demo as it is, and Vercel builds it into the live site (real sign-in, Supabase and Stripe; see SETUP.md, "The live site"). It includes:

- a sign-in screen on every visit, member accounts and profiles, and one admin account
- a dashboard home page
- The Paddock: 32 resources, locked by tier
- the training school: 16 courses with 52 lessons, each tied to a tier
- the herding plan builder
- Ask a Guide, with a Guide inbox for the admin
- An Admin centre where the admin adds, edits, hides and restores resources and training courses, attaches downloadable files to resources, and has Claude rewrite a resource's steps to fit its file
- the kennel and the Tiers page

In the MVP, accounts, tiers and progress are stored in the visitor's browser, and no payment is taken.

**The real back end is being built** with Supabase (accounts and database) and Stripe (subscriptions). See [SETUP.md](SETUP.md) for what's done, what's next, and the deploy steps.

| Path | What it is |
|---|---|
| `supabase/migrations/` | Database schema and row-level security |
| `supabase/seed.sql` | All resources, courses and lessons, generated from `index.html` |
| `supabase/functions/` | Stripe checkout, billing portal and webhook (Deno) |
| `supabase/tests/` | Security tests that run on plain Postgres |
| `scripts/` | Seed generator and Stripe product setup |
| `launch-plan.html` | The plan for moving to real logins and payments |
| `privacy.html`, `terms.html`, `cookies.html` | Privacy policy, terms of service and cookie notice, styled by `legal.css`. Fill in the highlighted placeholders before launch |

## Never commit secrets

Stripe secret keys, the Stripe webhook secret and the Supabase service-role key go in Supabase's function secrets, never in this repository. This repository is public.
