-- Artist debut year (歌手出道年份).
-- Convention used when filling data (supabase/artist-debut-years-data.sql):
--   individual artists = solo debut year (個人出道年, e.g. 陳健安 2019,
--   邱彥筒 2023); groups/bands = group debut year (組合出道年).
--   Acting/modelling debuts are NOT counted. Unknown/obscure = NULL.
-- Run this first, then artist-debut-years-data.sql. Idempotent.
alter table public.artists
  add column if not exists debut_year int;

-- Sanity range; drop first so re-running after edits stays idempotent.
alter table public.artists
  drop constraint if exists artists_debut_year_range;
alter table public.artists
  add constraint artists_debut_year_range
  check (debut_year is null or (debut_year >= 1900 and debut_year <= 2100));

comment on column public.artists.debut_year is
  '歌手出道年份: solo debut year for individuals, group debut year for groups; NULL = unknown';

-- Verify:
-- select count(*) filter (where debut_year is not null) as filled,
--        count(*) filter (where debut_year is null) as unknown,
--        count(*) as total from public.artists;
