-- The Training page counts the courses a member hasn't unlocked yet ("2 more with Herder").
-- Courses and lessons are guarded by row-level security, so this view gives every member
-- the outline only: no lessons, no steps.
create view public.course_catalog as
  select c.id, c.section, c.tier, c.title, c.summary, c.sort,
         (select count(*) from public.lessons l where l.course_id = c.id) as lesson_count
  from public.courses c where not c.hidden;
revoke all on public.course_catalog from anon, authenticated;
grant select on public.course_catalog to authenticated;
