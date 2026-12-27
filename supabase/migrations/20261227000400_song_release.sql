-- Song release (派台) metadata from the forum 派台歌資料 thread (tid=28035):
-- release_date = 派台日期, language = 語言代碼 (C 粵語 / M 國語 / E 英語 / C/M).
alter table public.songs
  add column if not exists release_date date,
  add column if not exists language text;

create index if not exists songs_release_date_idx
  on public.songs (release_date);
