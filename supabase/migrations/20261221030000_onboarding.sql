-- Onboarding: the step a new member has reached (2 = goal, 3 = business, 4 = time and budget,
-- 5 = choose tier, 6 = all set; 0 = finished). Step 1 is creating the account, so new rows start at 2.
-- Members can update their own row; the hub resumes onboarding from here after sign-in.
alter table public.member_state
  add column onboarding_step smallint not null default 2 check (onboarding_step between 0 and 6),
  add column level text check (level in ('new','some','pro'));
