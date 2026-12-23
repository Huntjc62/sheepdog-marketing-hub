# The Sheepdog Marketing Hub: moving to real logins and payments

## What's in this folder

| Path | What it is | Status |
|---|---|---|
| `index.html` | The current MVP (demo sign-in, browser storage) | Live as a claude.ai page |
| `supabase/migrations/` | Database: profiles, subscriptions, content, member progress, Guide requests, files, security rules | **Live** on Supabase project `jtsrawoxskcgrmjmfjvk` (Ireland, eu-west-1), 21 December 2026 |
| `supabase/seed.sql` | All 32 resources, 16 courses and 52 lessons, generated from `index.html` | **Loaded** into the live project |
| `supabase/tests/` | 36 security checks | All pass, on plain Postgres and on the live project (test accounts removed afterwards) |
| `supabase/functions/create-checkout` | Sends a member to Stripe Checkout (7-day trial on Herder, the first time) | **Deployed** |
| `supabase/functions/customer-portal` | Opens Stripe's billing portal (change plan, card, cancel) | **Deployed** |
| `supabase/functions/stripe-webhook` | Stripe tells the database which tier a member has paid for | **Deployed**; Stripe test webhook connected (8 events) |
| `scripts/stripe-setup.mjs` | Creates the three products with monthly and yearly GBP prices in Stripe | **Run** in the Stripe test sandbox, 21 December 2026 |
| `STRIPE-PLAN.md` | Stripe's integration plan for the hub, and the review of this code against it | New |
| `scripts/make-seed.mjs` | Rebuilds `seed.sql` from the content in `index.html` | Built |
| Front end using Supabase and Stripe | The site itself, signing in for real | Next, once accounts exist |

## Decisions made
- Prices: Pup £39.99, Herder £69.99, Top Dog £99.99 a month, or yearly at 10× monthly (two months free): £399.90, £699.90 and £999.90. Members can switch between monthly and yearly in the billing portal.
- Free trial: Herder only, 7 days, once per member, card taken at sign-up. Herder is pre-selected and marked Recommended. During a trial, access is capped at Herder, so switching to Top Dog in the billing portal can't unlock a free Top Dog trial.
- Sign-in: email and password, with email verification and password reset.
- Guide requests: none on Pup, 2 a month on Herder, 6 on Top Dog. The database enforces this, with months running on UK time.
- A failed payment (`past_due`) keeps access while Stripe retries. Cancelling keeps access to the end of the paid period.

## What the owner needs to do
1. **Connect GitHub to Claude** at https://claude.ai/connect-github so the code can live in a repository.
2. ~~Create a Supabase project~~ Done: `jtsrawoxskcgrmjmfjvk`, in Ireland (eu-west-1).
3. **Create a Stripe account** at https://stripe.com and stay in **test mode** for now.
4. Tell Claude when these are ready. Claude will then ask for the Supabase project reference, and for the keys through a secure form, never in chat.

## Sign-up and onboarding
Signing up asks only for name, email, password and agreement to the terms. New members then go through five onboarding steps before they reach the hub:
1. main goal;
2. business name and type (both required) and website (optional);
3. weekly time, monthly marketing budget and experience;
4. choice of tier (Herder pre-selected and recommended, with reasons based on their answers) and monthly or yearly billing;
5. a summary with their first week's plan.

"Finish later" saves the answers, and the member picks up at the same step next time they sign in. The admin account skips onboarding. In the live version, step 2 to 4 answers go to `profiles` and `member_state` (`onboarding_step`, `level`), and step 5 calls `create-checkout`: Herder starts the free trial, Pup and Top Dog go straight to payment.

## Admin centre
Signed in as Admin, the **Admin centre** page lets the owner manage content:
- **Overview:** live counts by tier, what's been added, edited or hidden, and new Guide requests.
- **Resources and Training courses:** search and filter, then add, edit, preview or hide any item. Built-in items can be restored to the original. Items the admin added can be deleted.
- **Course editor:** section, tier, summary and any number of lessons, each with a title, minutes and steps, which can be reordered.

In the demo hub, changes are saved in the page's shared storage under `content/` (readable by everyone, writable only by the owner and editors), so every member sees them straight away. Only the owner's own sign-in can save: the Admin login on anyone else's claude.ai account can look but not save.

In the live version, the same actions write to `resources`, `courses` and `lessons`. The `20261221040000_admin_content.sql` migration lets only the admin insert, update or delete them, adds a `hidden` flag that removes an item for members, and keeps hidden resources out of `resource_catalog`.

### Files on resources
Each resource can carry a downloadable file, a link to a file, or both, plus a short "What's in the file" note that members see:
- **Upload:** Word (.docx), Excel (.xlsx), PowerPoint (.pptx), PDF, images, MP4/WebM video, CSV, text, Markdown or JSON, up to 32 MB (23 MB for Office files) in the demo hub. The demo hub's storage doesn't take Office files directly, so the page packs each one inside a JSON file and unpacks it when a member downloads, so they get the original .docx, .xlsx or .pptx. Older .doc, .xls and .ppt files need saving in the newer format first. Canva designs go in as a share link.
- **Rewrite steps to fit the file:** Claude takes the resource's current steps and rewrites them around the attached file. It reads the text inside Word, Excel (cell text) and PowerPoint files, CSV, text and JSON files, and looks at images; for PDFs and links it works from the file name and the note. The new steps go into the editor to check and change before saving, and there's an Undo button.
- Replacing or removing a file deletes the old one when you save. An upload you cancel is deleted, as is the file on a resource you delete or restore to the original.
- Members see a Download button (and Open link) on unlocked resources. Locked resources only say that a download is included.

In the demo hub, uploaded files are reachable by anyone who can open the hub if they know the file's address; the hub only shows the button to members whose tier unlocks the resource. In the live version, `20261221050000_resource_files.sql` adds the file columns and a private `resource-files` Storage bucket where a member can download a file only if a visible resource at or below their tier points at it, and only the admin can upload or delete. Any file type works there (50 MB limit).

Note: lesson progress is stored by position, so reordering or removing lessons in a course members have started can shift their ticks.

## Tester codes (live site)
For feedback testers: in the Admin centre, open **Tester codes**, choose Herder or Top Dog, how long it's free
(1 to 3 months), how many people can use it and an optional use-by date, then **Make a code**. It's copied for you.

- The tester types the code at the "Pick your tier" step of sign-up. Checkout then needs **no card** and charges nothing.
- They get the code's tier in full (a Top Dog code isn't capped at Herder like the normal free trial).
- When the free time ends, Stripe cancels the membership on its own unless the tester has added a card in their
  billing settings (`trial_settings.end_behavior.missing_payment_method = cancel`).
- Each member can use one code, ever. A code counts as used only once checkout finishes (the webhook calls
  `redeem_code`), so abandoned checkouts don't use it up. Two people finishing at the same moment can both get in
  on a code's last place.
- The Admin centre shows who used each code and whether they're still free, paying or ended. Used codes can be
  switched off but not deleted, so the record stays.
- Tables: `access_codes`, `code_redemptions`; `subscriptions.code_tier`. Only the admin can read or make codes.

## Legal pages
`privacy.html`, `terms.html` and `cookies.html` share `legal.css` and are linked from the sign-in screen, the footer, the tiers page and the sign-up form, which needs a tick to agree to the terms. The database records the terms version and time each member agreed (`profiles.terms_version`, `terms_accepted_at`). Checkout shows a renewal and terms notice, and the billing portal links to both pages when `SITE_URL` is set for `stripe-setup.mjs`.

Before going live, the owner fills in the highlighted placeholders:
- business legal name and registered address (all three pages);
- company number and VAT number, if they apply, or delete those lines (terms, privacy);
- support and privacy contact emails;
- website host and email provider, once chosen (privacy);
- the Guide reply target, currently 5 working days (terms).

Also:
- Register with the ICO and pay the data protection fee (from £52 a year) unless exempt: https://ico.org.uk/fee
- In Stripe, add the terms and privacy page addresses under Settings, Public details.
- When the terms change, update the date on the page, the `terms:'2026-12-21'` value in `index.html` and the `terms_version` sent at sign-up, and email members 30 days before a significant change.
- These pages are a solid starting point written for a UK subscription business, not legal advice. Have a solicitor or a service such as a trade body's template check them, especially if your setup differs.

## The public website
Visitors land on a marketing website at the site's root: Home, Features, Pricing, About and FAQ, in the hub's
colours. Its pages are in `site/` (shared header and footer in `site/_header.html` and `site/_footer.html`);
the build fills them in and serves them with clean addresses (`/pricing`, `/faq`). The hub itself is at `/app`:
"Start free trial" buttons go to `/app#join`, which opens the hub on "Create account", and "Sign in" goes to `/app`.

- Screenshots in `site/img/` are real screens from the hub's demo, with a made-up business. Retake them with
  Playwright if the hub's look changes. `site/img/og.jpg` is the picture shown when a link is shared.
- Numbers on the website (32 resources, 16 courses, 52 lessons, and each tier's counts) are written into the pages.
  Update them if you add or remove a lot of content in the Admin centre.
- The logo (chosen 22 December 2026) is in `brand/`: `sheepdog-logo-icon.svg`, `sheepdog-logo-icon-gold.svg` (for indigo
  backgrounds) and `sheepdog-logo-mark.svg`, with PNGs and the LinkedIn banner made by `node scripts/make-brand.cjs`.
  `node scripts/make-og.cjs` remakes the link-preview picture. The options that weren't chosen are in `brand/concepts/`.
- Files in `site/static/` are served exactly as they are at the site's root, such as Google Search Console's
  verification file (`/google79ec53d1b6108dcc.html`). Don't delete it, or Search Console loses its verification.
  Short addresses like `/pricing` come from the `rewrites` in `vercel.json`, so add a line there for any new page.
- The build also writes `sitemap.xml` and `robots.txt` (which keeps search engines out of `/app`).
- Stripe returns members to `/app` after checkout and from billing settings, and sign-up and password emails link there.

## The live site (Vercel)

`index.html` is two things at once:

- **The claude.ai demo.** All content is inside the page, accounts are kept in the browser, and no payment is taken.
- **The live site.** Vercel runs `node scripts/build-site.mjs` (set in `vercel.json`) and serves `dist/`. The build empties
  the built-in resources and courses, adds the Supabase address and its *publishable* key from `site.config.json`,
  and stops if any paid step text would still be in the page. In this version the hub:
  - signs people in with Supabase (email and password, confirmation email, password reset; the session ends when the tab closes);
  - saves onboarding, profile and progress to `profiles` and `member_state`;
  - takes the tier only from the member's Stripe subscription, through Checkout and the billing portal;
  - loads content from the database, with locked items sent as outlines only (`resource_catalog`, `course_catalog`);
  - stores Guide requests in `guide_requests`, with the monthly allowance enforced by the database;
  - downloads files through short-lived Storage links;
  - gives the admin the Admin centre: add, edit, hide and delete resources and courses in the database, with
    files uploaded to the private `resource-files` bucket (up to 50 MB) and unused files deleted. A course and its
    lessons save together through `admin_save_course`. "Restore original" is demo-only: the live site keeps no copy.

Not yet on the live site: the AI step rewrite (it needs an Anthropic API key behind an Edge Function).

**Content is still public in this repository** (`index.html`, `supabase/seed.sql`). Make the GitHub repository private
before you launch; Vercel keeps deploying from a private repository.

**Sign-up emails** use Supabase's built-in sender until you add your own (Supabase: Authentication → Emails → SMTP).
It sends only a couple of emails an hour, so set up an email provider before inviting testers.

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
Then add a webhook endpoint in Stripe pointing at `https://<ref>.supabase.co/functions/v1/stripe-webhook` with these events: `checkout.session.completed`, `customer.subscription.created`, `.updated`, `.deleted`, `.paused` and `.resumed`, `invoice.paid` and `invoice.payment_failed`. (Done for the test sandbox on 21 December 2026.)

## Making yourself admin
Done on 21 December 2026: the owner's account is the live site's admin. To add another admin later, have them sign up, then run this once in Supabase's SQL editor:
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

## Lesson notes and quizzes

Lesson steps are plain lines, so the Admin centre can edit them. A few line openings show as something other than a numbered step:

- `Why it matters: ...` shows as an introduction.
- `Example: ...` and `Your task: ...` show as boxes.
- `Quiz: Question | *Right answer | Wrong answer | Wrong answer | Why: explanation` shows as a clickable question. Mark exactly one answer with `*`.

Every course opens on its own page in the Hub (`#learn/<course id>`). Each lesson runs as screens: the key points, then Example and Your task (with notes the member can save), then each Quiz line as one question at a time, then a summary. After the last lesson, the course check asks every question in the course in a new order; 70% or more completes the course and takes the member back to the training school, where the next course is marked "Up next". Best scores and notes are kept in `member_state.training` (migration `20261223030000_course_pages.sql`). Every course has questions: the click-by-click courses got two per lesson in `20261223040000_course_questions.sql`. When you add a lesson in the Admin centre, add at least one Quiz line so its course check has something to ask.

The training levels use all of these (Beginner to Intermediate on Herder, Advanced and Expert on Top Dog since `20261223080000_top_dog_levels.sql`): Beginner is Marketing foundations (7 courses), Improver is Core skills (7 courses), Intermediate is Channels (8 courses), Advanced is Paid and data (9 courses) and Expert is Strategy (9 courses). The level shows as a badge on each training section (`lvl` in `SECS`) and on its course pages. Lesson text that said "Stage 1" to "Stage 5" was renamed by `20261223070000_training_levels.sql`; course ids such as `f7-stage-1-project` keep their old names, which members never see. They went live with the migrations `20261223000000_marketing_foundations.sql`, `20261223010000_core_skills.sql`, `20261223020000_channels.sql` and `20261223050000_paid_and_data.sql`. Strategy was loaded straight into the live database: its content is not in this repository, because the repository is public.
