-- CM會員共和榜聯榜計分系統 schema
-- Scoring: each member chart's Top 10 scores 12..3 points; below #10 scores 0.

create table public.charts (
  id bigint generated always as identity primary key,
  name text not null unique,
  owner_name text,
  kind text not null default 'regular' check (kind in ('regular','rotating')),
  active boolean not null default true,
  created_at timestamptz not null default now()
);

create table public.artists (
  id bigint generated always as identity primary key,
  name text not null unique,
  created_at timestamptz not null default now()
);

create table public.songs (
  id bigint generated always as identity primary key,
  title text not null,
  normalized_title text not null,
  primary_artist_id bigint not null references public.artists(id),
  created_at timestamptz not null default now(),
  unique (normalized_title, primary_artist_id)
);

create table public.song_artists (
  song_id bigint not null references public.songs(id) on delete cascade,
  artist_id bigint not null references public.artists(id) on delete cascade,
  role text not null default 'primary' check (role in ('primary','featured','duet')),
  share numeric not null default 1 check (share > 0 and share <= 1),
  primary key (song_id, artist_id)
);

create table public.weeks (
  id bigint generated always as identity primary key,
  year int not null,
  week int not null check (week between 1 and 53),
  starts_on date,
  unique (year, week)
);

create table public.chart_entries (
  id bigint generated always as identity primary key,
  week_id bigint not null references public.weeks(id) on delete cascade,
  chart_id bigint not null references public.charts(id) on delete cascade,
  song_id bigint not null references public.songs(id),
  position int not null check (position >= 1),
  points int generated always as (case when position between 1 and 10 then 13 - position else 0 end) stored,
  unique (week_id, chart_id, position),
  unique (week_id, chart_id, song_id)
);

create table public.week_charts (
  week_id bigint not null references public.weeks(id) on delete cascade,
  chart_id bigint not null references public.charts(id) on delete cascade,
  submitted boolean not null default false,
  primary key (week_id, chart_id)
);

create view public.weekly_scores as
select
  e.week_id,
  e.song_id,
  sum(e.points)::int as total_points,
  count(*) filter (where e.position <= 10)::int as chart_count,
  count(*) filter (where e.position = 1)::int as champions,
  count(*) filter (where e.position = 2)::int as runners_up,
  count(*) filter (where e.position = 3)::int as thirds,
  min(e.position)::int as best_position
from public.chart_entries e
group by e.week_id, e.song_id
having sum(e.points) > 0;

create view public.weekly_ranking as
select
  ws.*,
  rank() over (
    partition by ws.week_id
    order by ws.total_points desc, ws.champions desc, ws.runners_up desc,
             ws.thirds desc, ws.chart_count desc, ws.best_position asc
  )::int as rank
from public.weekly_scores ws;

create view public.annual_song_scores as
select w.year, ws.song_id, sum(ws.total_points)::int as total_points,
       sum(ws.champions)::int as champions
from public.weekly_scores ws
join public.weeks w on w.id = ws.week_id
group by w.year, ws.song_id;

create view public.annual_artist_scores as
select w.year, sa.artist_id,
       sum(ws.total_points * sa.share)::numeric as total_points
from public.weekly_scores ws
join public.weeks w on w.id = ws.week_id
join public.song_artists sa on sa.song_id = ws.song_id
group by w.year, sa.artist_id;

alter table public.charts enable row level security;
alter table public.artists enable row level security;
alter table public.songs enable row level security;
alter table public.song_artists enable row level security;
alter table public.weeks enable row level security;
alter table public.chart_entries enable row level security;
alter table public.week_charts enable row level security;

create policy "public read" on public.charts for select using (true);
create policy "public read" on public.artists for select using (true);
create policy "public read" on public.songs for select using (true);
create policy "public read" on public.song_artists for select using (true);
create policy "public read" on public.weeks for select using (true);
create policy "public read" on public.chart_entries for select using (true);
create policy "public read" on public.week_charts for select using (true);
-- Writes: authenticated admins only (add admin policy after creating users).
