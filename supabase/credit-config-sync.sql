-- 詞／曲／編／監 config <-> songs text columns: two-way sync.
-- Run once in Supabase SQL Editor AFTER credit-config.sql (re-runnable).
--
-- Before: songs.* text -> song_credits (one-way trigger). Renaming or
-- merging a credit person left the text columns stale.
-- After: song_credits / credit_people changes also rewrite
-- songs.composer/lyricist/arranger/producer with canonical names, so
-- config, text columns, song list/detail, admin and 幕後統計 agree.
-- A transaction-local flag prevents trigger loops.

-- Guard the existing text->config sync so its link rebuild does not
-- bounce back into the text columns.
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
  perform set_config('app.credit_sync', 'from_text', true);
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
  perform set_config('app.credit_sync', '', true);
end;
$$;

-- Rewrite one song's text columns from its config links (canonical).
create or replace function public.sync_song_credit_text(target_song_id bigint)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if coalesce(current_setting('app.credit_sync', true), '') = 'from_text' then
    return;
  end if;
  update public.songs s set
    composer = sub.composer,
    lyricist = sub.lyricist,
    arranger = sub.arranger,
    producer = sub.producer
  from (
    select
      (select string_agg(p.name, ' / ' order by sc.sort_order, p.id)
         from public.song_credits sc join public.credit_people p on p.id = sc.person_id
        where sc.song_id = target_song_id and sc.role = 'composer') as composer,
      (select string_agg(p.name, ' / ' order by sc.sort_order, p.id)
         from public.song_credits sc join public.credit_people p on p.id = sc.person_id
        where sc.song_id = target_song_id and sc.role = 'lyricist') as lyricist,
      (select string_agg(p.name, ' / ' order by sc.sort_order, p.id)
         from public.song_credits sc join public.credit_people p on p.id = sc.person_id
        where sc.song_id = target_song_id and sc.role = 'arranger') as arranger,
      (select string_agg(p.name, ' / ' order by sc.sort_order, p.id)
         from public.song_credits sc join public.credit_people p on p.id = sc.person_id
        where sc.song_id = target_song_id and sc.role = 'producer') as producer
  ) sub
  where s.id = target_song_id
    and (s.composer is distinct from sub.composer
      or s.lyricist is distinct from sub.lyricist
      or s.arranger is distinct from sub.arranger
      or s.producer is distinct from sub.producer);
end;
$$;

create or replace function public.song_credits_sync_text_trigger()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if tg_op in ('UPDATE', 'DELETE') then
    perform public.sync_song_credit_text(old.song_id);
  end if;
  if tg_op in ('INSERT', 'UPDATE') then
    perform public.sync_song_credit_text(new.song_id);
  end if;
  return coalesce(new, old);
end;
$$;

create or replace function public.credit_people_sync_text_trigger()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  sid bigint;
begin
  if tg_op = 'UPDATE' and old.name is not distinct from new.name then
    return new;
  end if;
  -- On DELETE the links cascade away first/after depending on timing;
  -- affected songs are handled by the song_credits trigger. Rename is
  -- the case that needs a sweep here.
  if tg_op = 'UPDATE' then
    for sid in select distinct song_id from public.song_credits where person_id = new.id loop
      perform public.sync_song_credit_text(sid);
    end loop;
  end if;
  return coalesce(new, old);
end;
$$;

revoke execute on function public.sync_song_credit_text(bigint) from public, anon, authenticated;
revoke execute on function public.song_credits_sync_text_trigger() from public, anon, authenticated;
revoke execute on function public.credit_people_sync_text_trigger() from public, anon, authenticated;

drop trigger if exists song_credits_sync_text on public.song_credits;
create trigger song_credits_sync_text
  after insert or update or delete on public.song_credits
  for each row execute function public.song_credits_sync_text_trigger();

drop trigger if exists credit_people_sync_text on public.credit_people;
create trigger credit_people_sync_text
  after update of name on public.credit_people
  for each row execute function public.credit_people_sync_text_trigger();

-- Backfill: first text -> config (catch drift), then config -> text
-- (canonicalise every credited song's columns).
do $$
declare s record;
begin
  for s in select id from public.songs
    where coalesce(btrim(composer), '') <> '' or coalesce(btrim(lyricist), '') <> ''
       or coalesce(btrim(arranger), '') <> '' or coalesce(btrim(producer), '') <> ''
  loop
    perform public.sync_song_credits_from_text(s.id);
  end loop;
  for s in select distinct song_id as id from public.song_credits loop
    perform public.sync_song_credit_text(s.id);
  end loop;
end;
$$;

-- Verify: mismatched_songs should be 0.
select
  (select count(*) from public.credit_people) as credit_people,
  (select count(*) from public.song_credits) as song_credit_links,
  (select count(distinct song_id) from public.song_credits) as songs_with_config_credits,
  (select count(*) from public.songs s
    where exists (select 1 from public.song_credits sc where sc.song_id = s.id)
      and (
        coalesce(s.composer, '') is distinct from coalesce((select string_agg(p.name, ' / ' order by sc.sort_order, p.id) from public.song_credits sc join public.credit_people p on p.id = sc.person_id where sc.song_id = s.id and sc.role = 'composer'), '')
        or coalesce(s.lyricist, '') is distinct from coalesce((select string_agg(p.name, ' / ' order by sc.sort_order, p.id) from public.song_credits sc join public.credit_people p on p.id = sc.person_id where sc.song_id = s.id and sc.role = 'lyricist'), '')
        or coalesce(s.arranger, '') is distinct from coalesce((select string_agg(p.name, ' / ' order by sc.sort_order, p.id) from public.song_credits sc join public.credit_people p on p.id = sc.person_id where sc.song_id = s.id and sc.role = 'arranger'), '')
        or coalesce(s.producer, '') is distinct from coalesce((select string_agg(p.name, ' / ' order by sc.sort_order, p.id) from public.song_credits sc join public.credit_people p on p.id = sc.person_id where sc.song_id = s.id and sc.role = 'producer'), '')
      )) as mismatched_songs;
