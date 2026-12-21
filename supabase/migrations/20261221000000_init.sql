-- The Sheepdog Marketing Hub: initial schema
-- Tiers: 0 = no paid plan, 1 = Pup, 2 = Herder, 3 = Top Dog. Admins see everything.

-- ---------- profiles ----------
create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  name text not null default '' check (char_length(name) <= 80),
  business text not null default '' check (char_length(business) <= 120),
  business_type text not null default 'local'
    check (business_type in ('local','shop','online','b2b','hosp')),
  website text not null default '' check (char_length(website) <= 300),
  role text not null default 'member' check (role in ('member','admin')),
  created_at timestamptz not null default now()
);

-- ---------- subscriptions (written only by the Stripe webhook, as service role) ----------
create table public.subscriptions (
  user_id uuid primary key references auth.users (id) on delete cascade,
  stripe_customer_id text unique,
  stripe_subscription_id text unique,
  tier smallint not null default 0 check (tier between 0 and 3),
  billing text not null default 'monthly' check (billing in ('monthly','yearly')),
  status text not null default 'none',
  had_trial boolean not null default false,
  trial_end timestamptz,
  current_period_end timestamptz,
  cancel_at_period_end boolean not null default false,
  updated_at timestamptz not null default now()
);

-- ---------- helpers ----------
create function public.is_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.profiles where id = auth.uid() and role = 'admin');
$$;

create function public.current_tier() returns smallint
language sql stable security definer set search_path = public as $$
  select case
    when public.is_admin() then 3::smallint
    else coalesce((
      select s.tier from public.subscriptions s
      where s.user_id = auth.uid() and s.status in ('active','trialing','past_due')
    ), 0::smallint)
  end;
$$;

-- ---------- content ----------
create table public.resources (
  id text primary key,
  title text not null,
  category text not null,
  format text not null,
  tier smallint not null check (tier between 1 and 3),
  time_label text not null,
  summary text not null,
  steps jsonb not null,
  sort int not null default 0
);

create table public.courses (
  id text primary key,
  section text not null check (section in ('social','design','web')),
  tier smallint not null check (tier between 1 and 3),
  title text not null,
  summary text not null,
  sort int not null default 0
);

create table public.lessons (
  course_id text not null references public.courses (id) on delete cascade,
  idx int not null,
  title text not null,
  minutes int not null,
  steps jsonb not null,
  primary key (course_id, idx)
);

-- The Paddock shows locked items as previews, so every member can see titles
-- and summaries. Steps are only in public.resources, which row-level security guards.
create view public.resource_catalog as
  select id, title, category, format, tier, time_label, summary,
         jsonb_array_length(steps) as step_count, sort
  from public.resources;

-- ---------- member state (saved items, ticks, lesson progress, plan settings) ----------
create table public.member_state (
  user_id uuid primary key references auth.users (id) on delete cascade,
  saved jsonb not null default '[]',
  done jsonb not null default '{}',
  lessons jsonb not null default '{}',
  plan jsonb not null default '{}',
  updated_at timestamptz not null default now(),
  check (pg_column_size(saved) + pg_column_size(done) + pg_column_size(lessons) + pg_column_size(plan) < 200000)
);

-- ---------- Ask a Guide ----------
create table public.guide_requests (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  type text not null check (char_length(type) between 1 and 80),
  business text not null check (char_length(business) between 1 and 120),
  link text not null default '' check (char_length(link) <= 400),
  want text not null check (char_length(want) between 1 and 4000),
  audience text not null default '' check (char_length(audience) <= 300),
  tone text not null default '' check (char_length(tone) <= 80),
  due text not null default '' check (char_length(due) <= 80),
  email text not null default '' check (char_length(email) <= 200),
  notes text not null default '' check (char_length(notes) <= 2000),
  status text not null default 'new' check (status in ('new','progress','done')),
  reply text not null default '' check (char_length(reply) <= 20000),
  tier_at_send smallint not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index guide_requests_user_created on public.guide_requests (user_id, created_at desc);
create index guide_requests_status on public.guide_requests (status, created_at desc);

-- Monthly allowance by tier: Herder 2, Top Dog 6, Pup none. Months run on UK time.
create function public.guide_allowance(t smallint) returns int
language sql immutable as $$ select case t when 2 then 2 when 3 then 6 else 0 end $$;

create function public.guide_requests_before_insert() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  t smallint := public.current_tier();
  used int;
  month_start timestamptz := date_trunc('month', now() at time zone 'Europe/London') at time zone 'Europe/London';
begin
  if public.is_admin() then t := 3; end if;
  select count(*) into used from public.guide_requests
    where user_id = auth.uid() and created_at >= month_start;
  if used >= public.guide_allowance(t) then
    raise exception 'guide_allowance_used' using errcode = 'P0001',
      hint = 'No Guide requests left this month on this tier.';
  end if;
  new.user_id := auth.uid();
  new.status := 'new';
  new.reply := '';
  new.tier_at_send := t;
  new.created_at := now();
  new.updated_at := now();
  return new;
end $$;
create trigger guide_requests_limit before insert on public.guide_requests
  for each row execute function public.guide_requests_before_insert();

create function public.touch_updated_at() returns trigger language plpgsql as $$
begin new.updated_at := now(); return new; end $$;
create trigger guide_requests_touch before update on public.guide_requests
  for each row execute function public.touch_updated_at();
create trigger member_state_touch before update on public.member_state
  for each row execute function public.touch_updated_at();

-- Remaining allowance, for the Ask a Guide page.
create function public.guide_quota() returns json
language sql stable security definer set search_path = public as $$
  select json_build_object(
    'allowance', public.guide_allowance(public.current_tier()),
    'used', (select count(*) from public.guide_requests
             where user_id = auth.uid()
               and created_at >= date_trunc('month', now() at time zone 'Europe/London') at time zone 'Europe/London'));
$$;

-- ---------- new sign-ups get a profile and an empty state row ----------
create function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id, name, business, business_type)
  values (
    new.id,
    left(coalesce(new.raw_user_meta_data->>'name', ''), 80),
    left(coalesce(new.raw_user_meta_data->>'business', ''), 120),
    case when new.raw_user_meta_data->>'business_type' in ('local','shop','online','b2b','hosp')
         then new.raw_user_meta_data->>'business_type' else 'local' end
  );
  insert into public.member_state (user_id) values (new.id);
  insert into public.subscriptions (user_id) values (new.id);
  return new;
end $$;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

-- ---------- row-level security ----------
alter table public.profiles enable row level security;
alter table public.subscriptions enable row level security;
alter table public.resources enable row level security;
alter table public.courses enable row level security;
alter table public.lessons enable row level security;
alter table public.member_state enable row level security;
alter table public.guide_requests enable row level security;

create policy "own profile or admin" on public.profiles for select to authenticated
  using (id = auth.uid() or public.is_admin());
create policy "update own profile" on public.profiles for update to authenticated
  using (id = auth.uid()) with check (id = auth.uid());

create policy "own subscription or admin" on public.subscriptions for select to authenticated
  using (user_id = auth.uid() or public.is_admin());

create policy "resources at my tier" on public.resources for select to authenticated
  using (tier <= public.current_tier());
create policy "courses at my tier" on public.courses for select to authenticated
  using (tier <= public.current_tier());
create policy "lessons at my tier" on public.lessons for select to authenticated
  using (exists (select 1 from public.courses c where c.id = course_id and c.tier <= public.current_tier()));

create policy "own state" on public.member_state for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());

create policy "own requests or admin" on public.guide_requests for select to authenticated
  using (user_id = auth.uid() or public.is_admin());
create policy "send own request" on public.guide_requests for insert to authenticated
  with check (true); -- the trigger fixes user_id, status and reply, and enforces the allowance
create policy "admin replies" on public.guide_requests for update to authenticated
  using (public.is_admin()) with check (public.is_admin());
create policy "admin deletes" on public.guide_requests for delete to authenticated
  using (public.is_admin());

-- ---------- grants: members can only change these columns ----------
revoke all on public.profiles, public.subscriptions, public.resources, public.courses,
  public.lessons, public.member_state, public.guide_requests, public.resource_catalog from anon, authenticated;
grant select on public.profiles to authenticated;
grant update (name, business, business_type, website) on public.profiles to authenticated;
grant select on public.subscriptions to authenticated;
grant select on public.resources, public.courses, public.lessons, public.resource_catalog to authenticated;
grant select, insert, update on public.member_state to authenticated;
grant select, insert on public.guide_requests to authenticated;
grant update (status, reply) on public.guide_requests to authenticated;
grant delete on public.guide_requests to authenticated;
revoke execute on function public.handle_new_user(), public.guide_requests_before_insert() from public, anon, authenticated;
grant execute on function public.guide_quota(), public.current_tier(), public.is_admin() to authenticated;
