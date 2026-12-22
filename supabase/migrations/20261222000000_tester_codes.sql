-- Tester codes: the admin makes codes that give a free month of Herder or Top Dog,
-- with no card needed. Checkout turns a code into a Stripe trial that cancels
-- itself at the end unless the member adds a card. One code per member, ever.
create table public.access_codes (
  code text primary key check (code ~ '^[A-Z0-9-]{4,40}$'),
  tier smallint not null check (tier in (2, 3)),
  months smallint not null default 1 check (months between 1 and 3),
  max_uses int not null default 1 check (max_uses between 1 and 1000),
  uses int not null default 0,
  expires_at timestamptz,
  active boolean not null default true,
  note text not null default '' check (length(note) <= 200),
  created_at timestamptz not null default now()
);
create table public.code_redemptions (
  user_id uuid primary key references auth.users (id) on delete cascade,
  code text not null references public.access_codes (code) on delete cascade,
  stripe_subscription_id text,
  redeemed_at timestamptz not null default now()
);
alter table public.access_codes enable row level security;
alter table public.code_redemptions enable row level security;
revoke all on public.access_codes, public.code_redemptions from anon, authenticated;
grant select, insert, update, delete on public.access_codes to authenticated;
grant select on public.code_redemptions to authenticated;
create policy "admin manages codes" on public.access_codes for all to authenticated
  using (public.is_admin()) with check (public.is_admin());
create policy "admin reads redemptions" on public.code_redemptions for select to authenticated
  using (public.is_admin());
-- The admin can change a code's settings, but never its use count.
revoke update on public.access_codes from authenticated;
grant update (months, max_uses, expires_at, active, note) on public.access_codes to authenticated;

-- The tier a code's free month gives, so the trial isn't capped at Herder.
alter table public.subscriptions add column code_tier smallint check (code_tier in (2, 3));

create or replace function public.current_tier() returns smallint
language sql stable security definer set search_path = public as $$
  select case
    when public.is_admin() then 3::smallint
    else coalesce((
      select case when s.status = 'trialing' then least(s.tier, coalesce(s.code_tier, 2::smallint)) else s.tier end
      from public.subscriptions s
      where s.user_id = auth.uid() and s.status in ('active','trialing','past_due')
    ), 0::smallint)
  end;
$$;

-- Why a code can't be used, or null if it can. Used by checkout (service role) and
-- by check_code for the member. Codes are compared in capitals.
create function public.code_problem(p_code text, p_user uuid) returns text
language sql stable security definer set search_path = public as $$
  select case
    when exists (select 1 from public.code_redemptions r where r.user_id = p_user) then 'code_already_used'
    when c.code is null or not c.active then 'code_invalid'
    when c.expires_at is not null and c.expires_at <= now() then 'code_expired'
    when c.uses >= c.max_uses then 'code_used_up'
  end
  from (select 1) one left join public.access_codes c on c.code = upper(trim(p_code));
$$;
revoke execute on function public.code_problem(text, uuid) from public, anon, authenticated;

-- For the sign-up screen: does this code work for me, and what does it give?
create function public.check_code(p_code text) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare p text := public.code_problem(p_code, auth.uid()); c public.access_codes;
begin
  if auth.uid() is null then raise exception 'not_signed_in' using errcode = '42501'; end if;
  if p is not null then return jsonb_build_object('error', p); end if;
  select * into c from public.access_codes where code = upper(trim(p_code));
  return jsonb_build_object('code', c.code, 'tier', c.tier, 'months', c.months);
end $$;
revoke execute on function public.check_code(text) from public, anon;
grant execute on function public.check_code(text) to authenticated;

-- Called by the Stripe webhook (service role) once the member's free month has started.
-- Safe to call again: a member is only counted once.
create function public.redeem_code(p_user uuid, p_code text, p_sub text) returns void
language plpgsql security definer set search_path = public as $$
begin
  insert into public.code_redemptions (user_id, code, stripe_subscription_id)
  values (p_user, upper(p_code), p_sub) on conflict (user_id) do nothing;
  if found then update public.access_codes set uses = uses + 1 where code = upper(p_code); end if;
end $$;
revoke execute on function public.redeem_code(uuid, text, text) from public, anon, authenticated;
