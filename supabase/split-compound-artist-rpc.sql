-- Atomic admin-only RPC for splitting a compound/collaboration artist row
-- (e.g. "Gareth.T / 攬佬" or "Georgina 陳樂頤 Feat. 吳林峰") into a clean
-- primary artist + featured collaborators across songs and song_artists,
-- auto-merging any resulting duplicate song collisions and deleting the
-- leftover compound artist row once unreferenced.
--
-- SECURITY INVOKER + explicit public.is_admin() check + empty search_path.

create or replace function public.split_compound_artist(
  p_compound_artist_id bigint,
  p_primary_artist_name text,
  p_featured_artist_names text[] default '{}'
)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_compound public.artists%rowtype;
  v_primary_input text;
  v_primary_id bigint;
  v_primary_name text;
  v_raw_feat text;
  v_feat_trimmed text;
  v_feat_id bigint;
  v_feat_name text;
  v_feat_ids bigint[] := '{}';
  v_feat_names text[] := '{}';
  v_song record;
  v_existing_song_id bigint;
  v_existing_collab text;
  v_merged_collab text;
  v_existing_parts text[];
  v_part text;
  v_updated_songs integer := 0;
  v_merged_songs integer := 0;
  v_relinked_featured integer := 0;
  v_remaining_songs integer := 0;
  v_deleted_compound boolean := false;
begin
  if not public.is_admin() then
    raise exception '只限管理員執行拆解合唱歌手操作';
  end if;

  if p_compound_artist_id is null then
    raise exception '請指定要拆解嘅複合歌手';
  end if;

  select * into v_compound
  from public.artists
  where id = p_compound_artist_id
  for update;

  if not found then
    raise exception '搵唔到要拆解嘅歌手（#%）', p_compound_artist_id;
  end if;

  v_primary_input := btrim(coalesce(p_primary_artist_name, ''));
  if v_primary_input = '' then
    raise exception '請填寫主唱歌手名稱';
  end if;

  if lower(v_primary_input) = lower(btrim(v_compound.name)) then
    raise exception '主唱歌手名唔可以同原本嘅複合歌手名相同';
  end if;

  -- 1. Resolve or create the primary artist (case-insensitive match excluding compound row).
  select id, name
    into v_primary_id, v_primary_name
  from public.artists
  where lower(btrim(name)) = lower(v_primary_input)
    and id <> p_compound_artist_id
  order by id
  limit 1;

  if v_primary_id is null then
    insert into public.artists (name)
    values (v_primary_input)
    on conflict (name) do update set name = excluded.name
    returning id, name into v_primary_id, v_primary_name;
  end if;

  -- 2. Resolve or create each unique featured artist.
  foreach v_raw_feat in array coalesce(p_featured_artist_names, '{}') loop
    v_feat_trimmed := btrim(coalesce(v_raw_feat, ''));
    if v_feat_trimmed = '' then
      continue;
    end if;
    if lower(v_feat_trimmed) = lower(btrim(v_primary_name))
       or lower(v_feat_trimmed) = lower(btrim(v_compound.name)) then
      continue;
    end if;

    v_feat_id := null;
    v_feat_name := null;
    select id, name
      into v_feat_id, v_feat_name
    from public.artists
    where lower(btrim(name)) = lower(v_feat_trimmed)
      and id <> p_compound_artist_id
    order by id
    limit 1;

    if v_feat_id is null then
      insert into public.artists (name)
      values (v_feat_trimmed)
      on conflict (name) do update set name = excluded.name
      returning id, name into v_feat_id, v_feat_name;
    end if;

    if v_feat_id <> v_primary_id and not (v_feat_id = any(v_feat_ids)) then
      v_feat_ids := array_append(v_feat_ids, v_feat_id);
      v_feat_names := array_append(v_feat_names, v_feat_name);
    end if;
  end loop;

  -- 3. Reassign or merge all songs whose primary_artist_id is the compound artist.
  for v_song in
    select id, normalized_title, collaborators
    from public.songs
    where primary_artist_id = p_compound_artist_id
    order by id
  loop
    -- Combine new featured names with any existing collaborators on the song.
    v_existing_parts := '{}';
    foreach v_part in array v_feat_names loop
      if not exists (
        select 1 from unnest(v_existing_parts) as ep where lower(btrim(ep)) = lower(btrim(v_part))
      ) then
        v_existing_parts := array_append(v_existing_parts, v_part);
      end if;
    end loop;

    if nullif(btrim(coalesce(v_song.collaborators, '')), '') is not null then
      for v_part in
        select btrim(tok)
        from unnest(regexp_split_to_array(v_song.collaborators, '\s*(?:/|／|、|,|，)\s*')) as tok
        where btrim(tok) <> ''
      loop
        if lower(v_part) <> lower(btrim(v_primary_name))
           and lower(v_part) <> lower(btrim(v_compound.name))
           and not exists (
             select 1 from unnest(v_existing_parts) as ep where lower(btrim(ep)) = lower(v_part)
           ) then
          v_existing_parts := array_append(v_existing_parts, v_part);
        end if;
      end loop;
    end if;

    v_merged_collab := case
      when array_length(v_existing_parts, 1) is not null then array_to_string(v_existing_parts, ' / ')
      else null
    end;

    -- Check for existing song with same normalized_title + target primary artist.
    select id, collaborators
      into v_existing_song_id, v_existing_collab
    from public.songs
    where primary_artist_id = v_primary_id
      and normalized_title = v_song.normalized_title
      and id <> v_song.id
    limit 1;

    if v_existing_song_id is not null then
      -- Ensure featured links and collaborators exist on target song before merging.
      foreach v_feat_id in array v_feat_ids loop
        insert into public.song_artists (song_id, artist_id, role, share)
        values (v_existing_song_id, v_feat_id, 'featured', 1)
        on conflict (song_id, artist_id) do nothing;
      end loop;

      if v_merged_collab is not null and nullif(btrim(coalesce(v_existing_collab, '')), '') is null then
        update public.songs
        set collaborators = v_merged_collab
        where id = v_existing_song_id;
      end if;

      delete from public.song_artists
      where song_id = v_song.id and artist_id = p_compound_artist_id;

      perform public.merge_songs(v_existing_song_id, array[v_song.id]);
      v_merged_songs := v_merged_songs + 1;
    else
      update public.songs
      set
        primary_artist_id = v_primary_id,
        collaborators = v_merged_collab
      where id = v_song.id;

      delete from public.song_artists
      where song_id = v_song.id and artist_id = p_compound_artist_id;

      insert into public.song_artists (song_id, artist_id, role, share)
      values (v_song.id, v_primary_id, 'primary', 1)
      on conflict (song_id, artist_id) do update
        set role = 'primary', share = 1;

      foreach v_feat_id in array v_feat_ids loop
        insert into public.song_artists (song_id, artist_id, role, share)
        values (v_song.id, v_feat_id, 'featured', 1)
        on conflict (song_id, artist_id) do nothing;
      end loop;

      v_updated_songs := v_updated_songs + 1;
    end if;
  end loop;

  -- 4. Replace any remaining non-primary song_artists rows referencing the compound artist.
  for v_song in
    select sa.song_id, s.primary_artist_id
    from public.song_artists sa
    join public.songs s on s.id = sa.song_id
    where sa.artist_id = p_compound_artist_id
  loop
    if v_primary_id <> v_song.primary_artist_id then
      insert into public.song_artists (song_id, artist_id, role, share)
      values (v_song.song_id, v_primary_id, 'featured', 1)
      on conflict (song_id, artist_id) do nothing;
    end if;
    foreach v_feat_id in array v_feat_ids loop
      if v_feat_id <> v_song.primary_artist_id then
        insert into public.song_artists (song_id, artist_id, role, share)
        values (v_song.song_id, v_feat_id, 'featured', 1)
        on conflict (song_id, artist_id) do nothing;
      end if;
    end loop;
    v_relinked_featured := v_relinked_featured + 1;
  end loop;

  delete from public.song_artists where artist_id = p_compound_artist_id;

  -- 5. Delete the now-unused compound artist row if no songs still reference it.
  select count(*) into v_remaining_songs
  from public.songs
  where primary_artist_id = p_compound_artist_id;

  if v_remaining_songs = 0 then
    delete from public.artists where id = p_compound_artist_id;
    v_deleted_compound := true;
  end if;

  return jsonb_build_object(
    'compound_artist_id', p_compound_artist_id,
    'compound_artist_name', v_compound.name,
    'primary_artist_id', v_primary_id,
    'primary_artist_name', v_primary_name,
    'featured_artist_names', to_jsonb(v_feat_names),
    'updated_songs', v_updated_songs,
    'merged_songs', v_merged_songs,
    'relinked_featured', v_relinked_featured,
    'deleted_compound', v_deleted_compound
  );
end;
$$;

revoke all on function public.split_compound_artist(bigint, text, text[]) from public, anon;
grant execute on function public.split_compound_artist(bigint, text, text[]) to authenticated;
