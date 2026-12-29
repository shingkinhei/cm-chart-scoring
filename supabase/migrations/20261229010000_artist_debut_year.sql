-- Artist debut year (出道年份): nullable integer 1900..2100 for rookie/newcomer filtering and artist profiles.
alter table public.artists
  add column if not exists debut_year int;

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'artists_debut_year_check'
      and conrelid = 'public.artists'::regclass
  ) then
    alter table public.artists
      add constraint artists_debut_year_check
      check (debut_year is null or debut_year between 1900 and 2100);
  end if;
end $$;

create index if not exists artists_debut_year_idx
  on public.artists (debut_year);

comment on column public.artists.debut_year is '歌手出道年份（1900-2100，可留空）';
