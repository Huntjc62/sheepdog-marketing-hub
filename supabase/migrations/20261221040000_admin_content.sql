-- Admin centre: only the admin can add, edit, hide or delete resources, courses and lessons.
-- Hidden items stay in the database for the admin but disappear for members.
alter table public.resources add column hidden boolean not null default false,
  add column updated_at timestamptz not null default now();
alter table public.courses add column hidden boolean not null default false,
  add column updated_at timestamptz not null default now();

drop policy "resources at my tier" on public.resources;
drop policy "courses at my tier" on public.courses;
drop policy "lessons at my tier" on public.lessons;
create policy "resources at my tier" on public.resources for select to authenticated
  using (public.is_admin() or (not hidden and tier <= public.current_tier()));
create policy "courses at my tier" on public.courses for select to authenticated
  using (public.is_admin() or (not hidden and tier <= public.current_tier()));
create policy "lessons at my tier" on public.lessons for select to authenticated
  using (public.is_admin() or exists (select 1 from public.courses c
    where c.id = course_id and not c.hidden and c.tier <= public.current_tier()));

create policy "admin manages resources" on public.resources for all to authenticated
  using (public.is_admin()) with check (public.is_admin());
create policy "admin manages courses" on public.courses for all to authenticated
  using (public.is_admin()) with check (public.is_admin());
create policy "admin manages lessons" on public.lessons for all to authenticated
  using (public.is_admin()) with check (public.is_admin());
grant insert, update, delete on public.resources, public.courses, public.lessons to authenticated;

-- The Paddock's locked previews: members see titles of hidden items no longer.
create or replace view public.resource_catalog as
  select id, title, category, format, tier, time_label, summary,
         jsonb_array_length(steps) as step_count, sort
  from public.resources where not hidden;

create trigger resources_touch before update on public.resources
  for each row execute function public.touch_updated_at();
create trigger courses_touch before update on public.courses
  for each row execute function public.touch_updated_at();
