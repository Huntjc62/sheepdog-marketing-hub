-- Downloadable files on resources: an uploaded file in Storage and/or a link to one,
-- plus a short note on what's in it. Only members whose tier unlocks the resource can download.
alter table public.resources
  add column file_path text check (char_length(file_path) <= 300),
  add column file_name text check (char_length(file_name) <= 120),
  add column file_type text check (char_length(file_type) <= 100),
  add column file_size bigint check (file_size >= 0),
  add column file_link text check (file_link ~ '^https://' and char_length(file_link) <= 500),
  add column file_link_label text check (char_length(file_link_label) <= 80),
  add column file_note text check (char_length(file_note) <= 300);

-- Locked previews in the Paddock can say a download is included, without revealing it.
create or replace view public.resource_catalog as
  select id, title, category, format, tier, time_label, summary,
         jsonb_array_length(steps) as step_count, sort,
         (file_path is not null or file_link is not null) as has_download
  from public.resources where not hidden;

-- Supabase Storage: a private bucket. The admin uploads and deletes; a member can download
-- a file only if a visible resource at or below their tier points at it.
do $$
begin
  if exists (select 1 from information_schema.schemata where schema_name = 'storage') then
    insert into storage.buckets (id, name, public, file_size_limit)
      values ('resource-files', 'resource-files', false, 52428800)
      on conflict (id) do nothing;
    execute $p$create policy "admin manages resource files" on storage.objects for all to authenticated
      using (bucket_id = 'resource-files' and public.is_admin())
      with check (bucket_id = 'resource-files' and public.is_admin())$p$;
    execute $p$create policy "members download unlocked files" on storage.objects for select to authenticated
      using (bucket_id = 'resource-files' and exists (
        select 1 from public.resources r
        where r.file_path = storage.objects.name and not r.hidden and r.tier <= public.current_tier()))$p$;
  end if;
end $$;
