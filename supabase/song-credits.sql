-- Behind-scenes credits （詞／曲／編／監） on songs.
-- Multiple names separated by " / " (e.g. '林家謙 / 陳詠謙').
-- Run once in the Supabase SQL Editor; safe to re-run.
alter table public.songs add column if not exists composer text;
alter table public.songs add column if not exists lyricist text;
alter table public.songs add column if not exists arranger text;
alter table public.songs add column if not exists producer text;

comment on column public.songs.composer is '作曲人， multiple names separated by /';
comment on column public.songs.lyricist is '作詞人， multiple names separated by /';
comment on column public.songs.arranger is '編曲人， multiple names separated by /';
comment on column public.songs.producer is '監製／製作人， multiple names separated by /';

-- Verify:
-- select count(*) filter (where composer is not null) as composer,
--        count(*) filter (where lyricist is not null) as lyricist,
--        count(*) filter (where arranger is not null) as arranger,
--        count(*) filter (where producer is not null) as producer,
--        count(*) as songs
-- from public.songs;
