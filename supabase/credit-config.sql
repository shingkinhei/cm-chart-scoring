-- 詞／曲／編／監 config tables (normalised credits).
--
-- Before: songs.composer / lyricist / arranger / producer are free text,
-- multiple names separated by " / ". The same person spelled two ways
-- (e.g. an English name vs a Chinese name) counted as two people in
-- 幕後統計.
--
-- After running this once in the Supabase SQL Editor (safe to re-run):
--   credit_people          one row per behind-scenes person (canonical
--                          name; artist_id optionally links the same
--                          person in the artists table)
--   credit_person_aliases  alternative spellings -> canonical person
--   song_credits           song x person x role (composer/lyricist/
--                          arranger/producer), sort_order = credit order
--
-- The text columns stay as a fallback / human-readable copy:
--   * a trigger rebuilds song_credits whenever a song's credit text is
--     inserted/updated, resolving names through aliases and creating
--     new credit_people rows for names not seen before, so existing
--     flows (admin song editor, credits-batch*.sql) keep working;
--   * 幕後統計 prefers song_credits and only falls back to splitting
--     the text (still resolving aliases) for songs with no config rows.
-- Manage people/aliases/merges in /admin#admin-credits.
-- Then run credit-config-sync.sql for the reverse direction
-- (config rename/merge/delete -> canonical songs.* text columns).

-- Text columns first, in case song-credits.sql was never run.
alter table public.songs add column if not exists composer text;
alter table public.songs add column if not exists lyricist text;
alter table public.songs add column if not exists arranger text;
alter table public.songs add column if not exists producer text;

create table if not exists public.credit_people (
  id bigint generated always as identity primary key,
  name text not null check (char_length(btrim(name)) between 1 and 200),
  normalized_name text not null unique,
  artist_id bigint references public.artists(id) on delete set null,
  note text check (note is null or char_length(note) <= 500),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.credit_person_aliases (
  id bigint generated always as identity primary key,
  person_id bigint not null references public.credit_people(id) on delete cascade,
  alias text not null check (char_length(btrim(alias)) between 1 and 200),
  normalized_alias text not null unique,
  created_at timestamptz not null default now()
);
create index if not exists credit_person_aliases_person_idx
  on public.credit_person_aliases (person_id);

create table if not exists public.song_credits (
  song_id bigint not null references public.songs(id) on delete cascade,
  person_id bigint not null references public.credit_people(id) on delete cascade,
  role text not null check (role in ('composer', 'lyricist', 'arranger', 'producer')),
  sort_order int not null default 1 check (sort_order >= 1),
  created_at timestamptz not null default now(),
  primary key (song_id, person_id, role)
);
create index if not exists song_credits_person_role_idx
  on public.song_credits (person_id, role);
create index if not exists song_credits_role_idx
  on public.song_credits (role, song_id);

comment on table public.credit_people is '詞曲編監 config: canonical behind-scenes people';
comment on table public.credit_person_aliases is '詞曲編監 config: alternative spellings of a credit person';
comment on table public.song_credits is '詞曲編監 config: song x person x role links; songs.* text stays as fallback';

-- Same normalisation as normalizeTitle() in lib/supabase.ts.
create or replace function public.normalize_credit_name(value text)
returns text
language sql
immutable
as $$
  select btrim(regexp_replace(lower(normalize(coalesce(value, ''), NFKC)), '\s+', ' ', 'g'))
$$;

-- Resolve a credited name to a person: canonical name first, then alias,
-- otherwise create the person. Security definer so the songs trigger can
-- maintain the config tables; direct RPC execution is revoked below.
create or replace function public.resolve_credit_person(raw_name text)
returns bigint
language plpgsql
security definer
set search_path = public
as $$
declare
  cleaned text := btrim(regexp_replace(coalesce(raw_name, ''), '\s+', ' ', 'g'));
  norm text := public.normalize_credit_name(raw_name);
  pid bigint;
begin
  if cleaned = '' or norm = '' then
    return null;
  end if;
  select id into pid from public.credit_people where normalized_name = norm;
  if pid is not null then return pid; end if;
  select person_id into pid from public.credit_person_aliases
    where normalized_alias = norm;
  if pid is not null then return pid; end if;
  insert into public.credit_people (name, normalized_name)
  values (cleaned, norm)
  on conflict (normalized_name) do nothing
  returning id into pid;
  if pid is null then
    select id into pid from public.credit_people where normalized_name = norm;
  end if;
  return pid;
end;
$$;

-- Rebuild one song's song_credits rows from its credit text columns.
-- Splitting matches splitCollaborators() in lib/supabase.ts.
create or replace function public.sync_song_credits_from_text(target_song_id bigint)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  song_row public.songs%rowtype;
  role_name text;
  credit_text text;
  part record;
  pid bigint;
begin
  select * into song_row from public.songs where id = target_song_id;
  if not found then return; end if;
  delete from public.song_credits where song_id = target_song_id;
  foreach role_name in array array['composer', 'lyricist', 'arranger', 'producer'] loop
    credit_text := case role_name
      when 'composer' then song_row.composer
      when 'lyricist' then song_row.lyricist
      when 'arranger' then song_row.arranger
      else song_row.producer
    end;
    if credit_text is null or btrim(credit_text) = '' then
      continue;
    end if;
    for part in
      select btrim(x.name) as name, min(x.ord) as ord
      from regexp_split_to_table(
             credit_text,
             '\s*(/|、|,|，|&|\+|feat\.?|ft\.?|featuring)\s*',
             'i') with ordinality as x(name, ord)
      where btrim(x.name) <> ''
      group by public.normalize_credit_name(x.name), btrim(x.name)
      order by min(x.ord)
    loop
      pid := public.resolve_credit_person(part.name);
      if pid is not null then
        insert into public.song_credits (song_id, person_id, role, sort_order)
        values (target_song_id, pid, role_name, part.ord)
        on conflict (song_id, person_id, role) do nothing;
      end if;
    end loop;
  end loop;
end;
$$;

create or replace function public.songs_sync_credits_trigger()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  perform public.sync_song_credits_from_text(new.id);
  return new;
end;
$$;

-- Not callable directly by anon/authenticated API users; only the
-- trigger (and this script, as table owner) maintains the config.
revoke execute on function public.resolve_credit_person(text) from public, anon, authenticated;
revoke execute on function public.sync_song_credits_from_text(bigint) from public, anon, authenticated;
revoke execute on function public.songs_sync_credits_trigger() from public, anon, authenticated;

drop trigger if exists songs_sync_credits on public.songs;
create trigger songs_sync_credits
  after insert or update of composer, lyricist, arranger, producer
  on public.songs
  for each row execute function public.songs_sync_credits_trigger();

-- Row level security: public read (stats/song pages), admin write —
-- same is_admin() rule as the other tables.
alter table public.credit_people enable row level security;
alter table public.credit_person_aliases enable row level security;
alter table public.song_credits enable row level security;

drop policy if exists "public read" on public.credit_people;
create policy "public read" on public.credit_people for select using (true);
drop policy if exists "admin insert" on public.credit_people;
create policy "admin insert" on public.credit_people
  for insert to authenticated with check (public.is_admin());
drop policy if exists "admin update" on public.credit_people;
create policy "admin update" on public.credit_people
  for update to authenticated using (public.is_admin()) with check (public.is_admin());
drop policy if exists "admin delete" on public.credit_people;
create policy "admin delete" on public.credit_people
  for delete to authenticated using (public.is_admin());

drop policy if exists "public read" on public.credit_person_aliases;
create policy "public read" on public.credit_person_aliases for select using (true);
drop policy if exists "admin insert" on public.credit_person_aliases;
create policy "admin insert" on public.credit_person_aliases
  for insert to authenticated with check (public.is_admin());
drop policy if exists "admin update" on public.credit_person_aliases;
create policy "admin update" on public.credit_person_aliases
  for update to authenticated using (public.is_admin()) with check (public.is_admin());
drop policy if exists "admin delete" on public.credit_person_aliases;
create policy "admin delete" on public.credit_person_aliases
  for delete to authenticated using (public.is_admin());

drop policy if exists "public read" on public.song_credits;
create policy "public read" on public.song_credits for select using (true);
drop policy if exists "admin insert" on public.song_credits;
create policy "admin insert" on public.song_credits
  for insert to authenticated with check (public.is_admin());
drop policy if exists "admin update" on public.song_credits;
create policy "admin update" on public.song_credits
  for update to authenticated using (public.is_admin()) with check (public.is_admin());
drop policy if exists "admin delete" on public.song_credits;
create policy "admin delete" on public.song_credits
  for delete to authenticated using (public.is_admin());

-- Backfill from the existing text fields (670/1564 songs had credits
-- when this was written). Re-running re-syncs every credited song
-- through the current aliases, so it also repairs drift.
do $$
declare
  s record;
begin
  for s in
    select id from public.songs
    where coalesce(btrim(composer), '') <> ''
       or coalesce(btrim(lyricist), '') <> ''
       or coalesce(btrim(arranger), '') <> ''
       or coalesce(btrim(producer), '') <> ''
  loop
    perform public.sync_song_credits_from_text(s.id);
  end loop;
end;
$$;

-- Link people to the artists table where the name matches exactly
-- (normalised). Only fills blanks; never overwrites an admin's link.
update public.credit_people p
set artist_id = a.id, updated_at = now()
from public.artists a
where p.artist_id is null
  and public.normalize_credit_name(a.name) = p.normalized_name;

-- Verify (shown as the result of this script):
select
  (select count(*) from public.credit_people) as credit_people,
  (select count(*) from public.credit_person_aliases) as aliases,
  (select count(*) from public.song_credits) as song_credit_links,
  (select count(distinct song_id) from public.song_credits) as songs_with_config_credits,
  (select count(*) from public.songs
    where coalesce(btrim(composer), '') <> ''
       or coalesce(btrim(lyricist), '') <> ''
       or coalesce(btrim(arranger), '') <> ''
       or coalesce(btrim(producer), '') <> '') as songs_with_credit_text;
