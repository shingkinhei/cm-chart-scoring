-- Atomic admin-only duplicate merge RPCs for songs, artists, and credit people.
-- All three functions are SECURITY INVOKER with explicit is_admin() checks and
-- empty search_path, relying on existing admin RLS policies on all tables.

create or replace function public.merge_songs(
  p_target_song_id bigint,
  p_source_song_ids bigint[]
)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_target public.songs%rowtype;
  v_src public.songs%rowtype;
  v_src_id bigint;
  v_src_ids bigint[];
  v_merged_songs integer := 0;
  v_moved_entries integer := 0;
  v_deduped_entries integer := 0;
  v_cnt integer := 0;
  v_next_sort integer := 0;
begin
  if not public.is_admin() then
    raise exception '只限管理員執行合併操作';
  end if;

  if p_target_song_id is null then
    raise exception '請指定要保留嘅主歌';
  end if;

  select * into v_target
  from public.songs
  where id = p_target_song_id
  for update;

  if not found then
    raise exception '搵唔到目標主歌（#%）', p_target_song_id;
  end if;

  select coalesce(array_agg(distinct s_id order by s_id), '{}')
    into v_src_ids
  from unnest(coalesce(p_source_song_ids, '{}')) as s_id
  where s_id is not null and s_id <> p_target_song_id;

  if array_length(v_src_ids, 1) is null then
    raise exception '請最少揀一首要合併嘅重複歌曲';
  end if;

  foreach v_src_id in array v_src_ids loop
    select * into v_src
    from public.songs
    where id = v_src_id
    for update;

    if not found then
      continue;
    end if;

    -- 1. Inherit missing metadata on target song without overwriting existing values.
    update public.songs t
    set
      release_date = coalesce(t.release_date, v_src.release_date),
      release_year = coalesce(t.release_year, v_src.release_year),
      collaborators = coalesce(nullif(btrim(t.collaborators), ''), nullif(btrim(v_src.collaborators), '')),
      composer = coalesce(nullif(btrim(t.composer), ''), nullif(btrim(v_src.composer), '')),
      lyricist = coalesce(nullif(btrim(t.lyricist), ''), nullif(btrim(v_src.lyricist), '')),
      arranger = coalesce(nullif(btrim(t.arranger), ''), nullif(btrim(v_src.arranger), '')),
      producer = coalesce(nullif(btrim(t.producer), ''), nullif(btrim(v_src.producer), ''))
    where t.id = p_target_song_id;

    -- 2. Merge non-primary song_artists (featured / duet) onto target song.
    insert into public.song_artists (song_id, artist_id, role, share)
    select p_target_song_id, sa.artist_id, sa.role, sa.share
    from public.song_artists sa
    where sa.song_id = v_src_id
      and sa.role <> 'primary'
    on conflict (song_id, artist_id) do nothing;

    -- 3. Merge song_credits onto target song (triggers sync text columns on target).
    select coalesce(max(sort_order), 0) into v_next_sort
    from public.song_credits
    where song_id = p_target_song_id;

    insert into public.song_credits (song_id, person_id, role, sort_order)
    select
      p_target_song_id,
      sc.person_id,
      sc.role,
      v_next_sort + row_number() over (partition by sc.role order by sc.sort_order, sc.person_id)
    from public.song_credits sc
    where sc.song_id = v_src_id
    on conflict (song_id, person_id, role) do nothing;

    -- 4. Resolve same-(week_id, chart_id) chart_entries collisions keeping the better (lower) position.
    -- 4a. If source ranked higher than target in the same week+chart, remove target's lower-ranked entry.
    delete from public.chart_entries ce_t
    using public.chart_entries ce_s
    where ce_t.song_id = p_target_song_id
      and ce_s.song_id = v_src_id
      and ce_t.week_id = ce_s.week_id
      and ce_t.chart_id = ce_s.chart_id
      and ce_s.position < ce_t.position;
    get diagnostics v_cnt = row_count;
    v_deduped_entries := v_deduped_entries + v_cnt;

    -- 4b. If target ranked equal/higher in the same week+chart, remove source's duplicate entry.
    delete from public.chart_entries ce_s
    using public.chart_entries ce_t
    where ce_s.song_id = v_src_id
      and ce_t.song_id = p_target_song_id
      and ce_s.week_id = ce_t.week_id
      and ce_s.chart_id = ce_t.chart_id;
    get diagnostics v_cnt = row_count;
    v_deduped_entries := v_deduped_entries + v_cnt;

    -- 4c. Reassign all remaining chart_entries from source song to target song.
    update public.chart_entries
    set song_id = p_target_song_id
    where song_id = v_src_id;
    get diagnostics v_cnt = row_count;
    v_moved_entries := v_moved_entries + v_cnt;

    -- 5. Delete the duplicate song row (song_artists & song_credits cascade).
    delete from public.songs where id = v_src_id;
    v_merged_songs := v_merged_songs + 1;
  end loop;

  return jsonb_build_object(
    'target_song_id', p_target_song_id,
    'merged_songs', v_merged_songs,
    'moved_entries', v_moved_entries,
    'deduped_entries', v_deduped_entries
  );
end;
$$;

revoke all on function public.merge_songs(bigint, bigint[]) from public, anon;
grant execute on function public.merge_songs(bigint, bigint[]) to authenticated;


create or replace function public.merge_artists(
  p_target_artist_id bigint,
  p_source_artist_ids bigint[]
)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_target public.artists%rowtype;
  v_src public.artists%rowtype;
  v_src_id bigint;
  v_src_ids bigint[];
  v_song record;
  v_existing_song_id bigint;
  v_merged_artists integer := 0;
  v_moved_songs integer := 0;
  v_merged_songs integer := 0;
  v_moved_credit_links integer := 0;
  v_cnt integer := 0;
begin
  if not public.is_admin() then
    raise exception '只限管理員執行合併操作';
  end if;

  if p_target_artist_id is null then
    raise exception '請指定要保留嘅目標歌手';
  end if;

  select * into v_target
  from public.artists
  where id = p_target_artist_id
  for update;

  if not found then
    raise exception '搵唔到目標歌手（#%）', p_target_artist_id;
  end if;

  select coalesce(array_agg(distinct a_id order by a_id), '{}')
    into v_src_ids
  from unnest(coalesce(p_source_artist_ids, '{}')) as a_id
  where a_id is not null and a_id <> p_target_artist_id;

  if array_length(v_src_ids, 1) is null then
    raise exception '請最少揀一位要合併嘅重複歌手';
  end if;

  foreach v_src_id in array v_src_ids loop
    select * into v_src
    from public.artists
    where id = v_src_id
    for update;

    if not found then
      continue;
    end if;

    -- 1. Inherit missing artist_type and debut_year on target artist.
    update public.artists a
    set
      artist_type = case
        when (a.artist_type is null or a.artist_type = 'unknown')
             and v_src.artist_type is not null
             and v_src.artist_type <> 'unknown'
        then v_src.artist_type
        else a.artist_type
      end,
      debut_year = coalesce(a.debut_year, v_src.debut_year)
    where a.id = p_target_artist_id;

    -- 2. Move or merge songs owned by source artist.
    for v_song in
      select id, normalized_title
      from public.songs
      where primary_artist_id = v_src_id
      order by id
    loop
      select id into v_existing_song_id
      from public.songs
      where primary_artist_id = p_target_artist_id
        and normalized_title = v_song.normalized_title
      limit 1;

      if v_existing_song_id is not null then
        perform public.merge_songs(v_existing_song_id, array[v_song.id]);
        v_merged_songs := v_merged_songs + 1;
      else
        update public.songs
        set primary_artist_id = p_target_artist_id
        where id = v_song.id;
        v_moved_songs := v_moved_songs + 1;
      end if;
    end loop;

    -- 3. Move song_artists rows (avoid duplicate (song_id, artist_id)).
    insert into public.song_artists (song_id, artist_id, role, share)
    select sa.song_id, p_target_artist_id, sa.role, sa.share
    from public.song_artists sa
    where sa.artist_id = v_src_id
    on conflict (song_id, artist_id) do nothing;

    delete from public.song_artists where artist_id = v_src_id;

    -- 4. Move credit_people.artist_id references.
    update public.credit_people
    set artist_id = p_target_artist_id
    where artist_id = v_src_id;
    get diagnostics v_cnt = row_count;
    v_moved_credit_links := v_moved_credit_links + v_cnt;

    -- 5. Delete duplicate artist row.
    delete from public.artists where id = v_src_id;
    v_merged_artists := v_merged_artists + 1;
  end loop;

  return jsonb_build_object(
    'target_artist_id', p_target_artist_id,
    'merged_artists', v_merged_artists,
    'moved_songs', v_moved_songs,
    'merged_colliding_songs', v_merged_songs,
    'moved_credit_links', v_moved_credit_links
  );
end;
$$;

revoke all on function public.merge_artists(bigint, bigint[]) from public, anon;
grant execute on function public.merge_artists(bigint, bigint[]) to authenticated;


create or replace function public.merge_credit_people(
  p_target_person_id bigint,
  p_source_person_ids bigint[]
)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_target public.credit_people%rowtype;
  v_src public.credit_people%rowtype;
  v_src_id bigint;
  v_src_ids bigint[];
  v_merged_people integer := 0;
  v_moved_links integer := 0;
  v_added_aliases integer := 0;
  v_cnt integer := 0;
begin
  if not public.is_admin() then
    raise exception '只限管理員執行合併操作';
  end if;

  if p_target_person_id is null then
    raise exception '請指定要保留嘅目標幕後音樂人';
  end if;

  select * into v_target
  from public.credit_people
  where id = p_target_person_id
  for update;

  if not found then
    raise exception '搵唔到目標幕後音樂人（#%）', p_target_person_id;
  end if;

  select coalesce(array_agg(distinct p_id order by p_id), '{}')
    into v_src_ids
  from unnest(coalesce(p_source_person_ids, '{}')) as p_id
  where p_id is not null and p_id <> p_target_person_id;

  if array_length(v_src_ids, 1) is null then
    raise exception '請最少揀一位要合併嘅重複幕後音樂人';
  end if;

  foreach v_src_id in array v_src_ids loop
    select * into v_src
    from public.credit_people
    where id = v_src_id
    for update;

    if not found then
      continue;
    end if;

    -- 1. Inherit missing artist_id / note on target credit person.
    update public.credit_people cp
    set
      artist_id = coalesce(cp.artist_id, v_src.artist_id),
      note = coalesce(nullif(btrim(cp.note), ''), nullif(btrim(v_src.note), ''))
    where cp.id = p_target_person_id;

    -- 2. Move song_credits links (song_credits_sync_text trigger updates songs.* text).
    insert into public.song_credits (song_id, person_id, role, sort_order)
    select sc.song_id, p_target_person_id, sc.role, sc.sort_order
    from public.song_credits sc
    where sc.person_id = v_src_id
    on conflict (song_id, person_id, role) do nothing;
    get diagnostics v_cnt = row_count;
    v_moved_links := v_moved_links + v_cnt;

    delete from public.song_credits where person_id = v_src_id;

    -- 3. Move existing aliases and record source's old canonical name as an alias.
    update public.credit_person_aliases
    set person_id = p_target_person_id
    where person_id = v_src_id;

    if v_src.normalized_name <> v_target.normalized_name then
      insert into public.credit_person_aliases (person_id, alias, normalized_alias)
      values (p_target_person_id, v_src.name, v_src.normalized_name)
      on conflict (normalized_alias) do nothing;
      get diagnostics v_cnt = row_count;
      v_added_aliases := v_added_aliases + v_cnt;
    end if;

    -- 4. Delete duplicate credit_people row.
    delete from public.credit_people where id = v_src_id;
    v_merged_people := v_merged_people + 1;
  end loop;

  return jsonb_build_object(
    'target_person_id', p_target_person_id,
    'merged_people', v_merged_people,
    'moved_links', v_moved_links,
    'added_aliases', v_added_aliases
  );
end;
$$;

revoke all on function public.merge_credit_people(bigint, bigint[]) from public, anon;
grant execute on function public.merge_credit_people(bigint, bigint[]) to authenticated;
