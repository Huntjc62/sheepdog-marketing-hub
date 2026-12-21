-- Admin centre: save a course and its lessons in one transaction, so a dropped
-- connection can never leave a course with half its lessons. Runs with the
-- caller's rights: row-level security still allows only the admin.
create function public.admin_save_course(c jsonb, ls jsonb) returns void
language plpgsql security invoker set search_path = public as $$
begin
  if not public.is_admin() then
    raise exception 'not_admin' using errcode = '42501';
  end if;
  if jsonb_typeof(ls) <> 'array' or jsonb_array_length(ls) = 0 then
    raise exception 'course_needs_lessons' using errcode = '22023';
  end if;
  insert into public.courses (id, section, tier, title, summary, sort)
  values (c->>'id', c->>'section', (c->>'tier')::smallint, c->>'title', c->>'summary', coalesce((c->>'sort')::int, 0))
  on conflict (id) do update
    set section = excluded.section, tier = excluded.tier, title = excluded.title, summary = excluded.summary;
  delete from public.lessons where course_id = c->>'id';
  insert into public.lessons (course_id, idx, title, minutes, steps)
  select c->>'id', (t.ord - 1)::int, t.l->>'title', (t.l->>'minutes')::int, t.l->'steps'
  from jsonb_array_elements(ls) with ordinality as t(l, ord);
end $$;
revoke execute on function public.admin_save_course(jsonb, jsonb) from public, anon;
grant execute on function public.admin_save_course(jsonb, jsonb) to authenticated;
