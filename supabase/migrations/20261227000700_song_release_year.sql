-- Song release-year mapping: songs.release_year is the canonical 推出年份
-- used for year filtering/mapping. Plain column (not generated) so a year
-- can be recorded even when the exact release_date is unknown; a trigger
-- keeps it in sync whenever release_date is set.
alter table public.songs
  add column if not exists release_year int
    check (release_year is null or release_year between 1900 and 2100);

-- Backfill 1: from the known release (派台) date.
update public.songs
set release_year = extract(year from release_date)::int
where release_date is not null
  and release_year is distinct from extract(year from release_date)::int;

-- Backfill 2: no release_date but charted -> earliest charted week year.
update public.songs s
set release_year = c.first_year
from (
  select e.song_id, min(w.year) as first_year
  from public.chart_entries e
  join public.weeks w on w.id = e.week_id
  group by e.song_id
) c
where c.song_id = s.id
  and s.release_date is null
  and s.release_year is null;

create index if not exists songs_release_year_idx
  on public.songs (release_year);

-- Keep release_year synced from release_date on insert/update.
-- When release_date is null, a manually assigned release_year is kept.
create or replace function public.sync_song_release_year()
returns trigger
language plpgsql
as $$
begin
  if new.release_date is not null then
    new.release_year := extract(year from new.release_date)::int;
  end if;
  return new;
end;
$$;

drop trigger if exists songs_sync_release_year on public.songs;
create trigger songs_sync_release_year
  before insert or update of release_date, release_year on public.songs
  for each row execute function public.sync_song_release_year();
