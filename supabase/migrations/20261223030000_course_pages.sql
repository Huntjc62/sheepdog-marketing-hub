-- Course pages: each member's course check scores and task notes.
-- training = { "b": { "<course id>": best course check %, ... },
--              "n": { "<course id>:<lesson index>": "note text", ... },
--              "last": "<course id of the last course completed>" }

alter table public.member_state
  add column if not exists training jsonb not null default '{}';

alter table public.member_state drop constraint if exists member_state_training_size;
alter table public.member_state
  add constraint member_state_training_size
  check (jsonb_typeof(training) = 'object' and pg_column_size(training) < 400000);

grant select (training), insert (training), update (training) on public.member_state to authenticated;
