-- The free trial is on Herder only. A member who switches to Top Dog in the billing portal
-- during the trial keeps Herder access until the first Top Dog payment is taken.
create or replace function public.current_tier() returns smallint
language sql stable security definer set search_path = public as $$
  select case
    when public.is_admin() then 3::smallint
    else coalesce((
      select case when s.status = 'trialing' then least(s.tier, 2::smallint) else s.tier end
      from public.subscriptions s
      where s.user_id = auth.uid() and s.status in ('active','trialing','past_due')
    ), 0::smallint)
  end;
$$;
