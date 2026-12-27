-- Separate collaborating artists （合唱歌手） from the primary artist.
-- Existing Week 51/52 imports stored combined credits in artists.name
-- (e.g. '蘇雅琳 (feat. 謝安琪)', '李駿傑 / 邱彥筒'); split them here.
alter table public.songs
  add column if not exists collaborators text;

-- Clean primary artists (insert if missing, set type).
insert into public.artists (name, artist_type) values
  ('蘇雅琳', 'female'),
  ('李駿傑', 'male'),
  ('林暐竣', 'male'),
  ('張蔓姿', 'female'),
  ('曾傲棐', 'male'),
  ('魏浚笙', 'male'),
  ('江若琳', 'female'),
  ('馮允謙', 'male')
on conflict (name) do update set artist_type = excluded.artist_type;

-- Backfill collaborators + point primary_artist_id at the clean primary.
-- Titles in the import are already clean (no feat. in title); the 葬花辭
-- update also cleans the title defensively.
update public.songs s
set title = '葬花辭',
    normalized_title = '葬花辭',
    collaborators = '謝安琪',
    primary_artist_id = (select id from public.artists where name = '蘇雅琳')
where s.normalized_title in ('葬花辭', '葬花辭 (feat. 謝安琪)');

update public.songs s
set collaborators = '邱彥筒',
    primary_artist_id = (select id from public.artists where name = '李駿傑')
where s.normalized_title = 'whistle';

update public.songs s
set collaborators = 'FYP',
    primary_artist_id = (select id from public.artists where name = '林暐竣')
where s.normalized_title = '世界在這晚變得溫柔';

update public.songs s
set collaborators = '康聰@Zpecial',
    primary_artist_id = (select id from public.artists where name = '張蔓姿')
where s.normalized_title = '靜靜的度過';

update public.songs s
set collaborators = 'Serrini',
    primary_artist_id = (select id from public.artists where name = '曾傲棐')
where s.normalized_title = '友路';

update public.songs s
set collaborators = 'Nancy Kwai',
    primary_artist_id = (select id from public.artists where name = '魏浚笙')
where s.normalized_title = '你好就夠';

update public.songs s
set collaborators = 'Bliss',
    primary_artist_id = (select id from public.artists where name = '江若琳')
where s.normalized_title = '癲到底';

update public.songs s
set collaborators = 'Amy Lo',
    primary_artist_id = (select id from public.artists where name = '馮允謙')
where s.normalized_title = '不在場';

-- Keep song_artists primary links in sync: drop stale combined-credit
-- primary links for the songs above, then insert the clean primary link.
delete from public.song_artists sa
using public.songs s
where sa.song_id = s.id
  and sa.role = 'primary'
  and sa.artist_id <> s.primary_artist_id
  and s.normalized_title in (
    '葬花辭', 'whistle', '世界在這晚變得溫柔', '靜靜的度過',
    '友路', '你好就夠', '癲到底', '不在場'
  );

insert into public.song_artists (song_id, artist_id, role, share)
select s.id, s.primary_artist_id, 'primary', 1
from public.songs s
where s.normalized_title in (
  '葬花辭', 'whistle', '世界在這晚變得溫柔', '靜靜的度過',
  '友路', '你好就夠', '癲到底', '不在場'
)
on conflict (song_id, artist_id) do nothing;
