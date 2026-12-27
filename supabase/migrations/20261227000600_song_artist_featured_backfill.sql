-- Artist <-> song mapping: backfill featured rows in song_artists from the
-- legacy songs.collaborators text credits (exact artist-name matches only).
-- Lead mapping already lives in songs.primary_artist_id (+ primary rows).
-- Idempotent: safe to re-run.

insert into public.song_artists (song_id, artist_id, role, share)
select s.id, a.id, 'featured', 1
from public.songs s
cross join lateral regexp_split_to_table(
  coalesce(s.collaborators, ''),
  '\s*(/|、|,|，|&|\+)\s*'
) as credit(name)
join public.artists a
  on lower(trim(a.name)) = lower(trim(credit.name))
where trim(credit.name) <> ''
  and a.id <> s.primary_artist_id
on conflict (song_id, artist_id) do nothing;
