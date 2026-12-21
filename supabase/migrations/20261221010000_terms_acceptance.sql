-- Record which version of the Terms of Service each member agreed to at sign-up, and when.
-- The sign-up form sends terms_version in the user metadata; members can't change these columns later.
alter table public.profiles
  add column terms_version text check (char_length(terms_version) <= 20),
  add column terms_accepted_at timestamptz;

create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
declare tv text := left(nullif(new.raw_user_meta_data->>'terms_version', ''), 20);
begin
  insert into public.profiles (id, name, business, business_type, terms_version, terms_accepted_at)
  values (
    new.id,
    left(coalesce(new.raw_user_meta_data->>'name', ''), 80),
    left(coalesce(new.raw_user_meta_data->>'business', ''), 120),
    case when new.raw_user_meta_data->>'business_type' in ('local','shop','online','b2b','hosp')
         then new.raw_user_meta_data->>'business_type' else 'local' end,
    tv,
    case when tv is not null then now() end
  );
  insert into public.member_state (user_id) values (new.id);
  insert into public.subscriptions (user_id) values (new.id);
  return new;
end $$;
