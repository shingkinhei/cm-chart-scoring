-- Chart-owner self-submission: owners submit weekly Top 20 via /submit
-- without an account; submissions land here as 'pending' and only count
-- after the admin approves them in /admin (which writes chart_entries).
-- Run once in the Supabase SQL Editor. Safe to re-run.

create table if not exists public.chart_submissions (
  id bigint generated always as identity primary key,
  chart_id bigint not null references public.charts(id) on delete cascade,
  year int not null check (year between 2000 and 2100),
  week int not null check (week between 1 and 53),
  owner_name text not null check (char_length(owner_name) between 1 and 100),
  contact text check (contact is null or char_length(contact) <= 200),
  note text check (note is null or char_length(note) <= 500),
  -- [{position,title,artist,collaborators,release_year}, ...] max 20 rows
  entries jsonb not null check (jsonb_typeof(entries) = 'array'
    and jsonb_array_length(entries) between 1 and 20),
  status text not null default 'pending'
    check (status in ('pending', 'approved', 'rejected')),
  created_at timestamptz not null default now(),
  reviewed_at timestamptz
);

create index if not exists chart_submissions_status_idx
  on public.chart_submissions (status, created_at desc);

alter table public.chart_submissions enable row level security;

-- Anyone (anon or signed in) may submit, but only as pending and only
-- with a plausible payload. No public read: owners cannot see others'
-- submissions or contact details.
drop policy if exists "public submit pending" on public.chart_submissions;
create policy "public submit pending" on public.chart_submissions
  for insert to anon, authenticated
  with check (status = 'pending' and reviewed_at is null);

-- Admin (same is_admin() as other tables) reviews.
drop policy if exists "admin read submissions" on public.chart_submissions;
create policy "admin read submissions" on public.chart_submissions
  for select to authenticated using (public.is_admin());
drop policy if exists "admin update submissions" on public.chart_submissions;
create policy "admin update submissions" on public.chart_submissions
  for update to authenticated using (public.is_admin()) with check (public.is_admin());
drop policy if exists "admin delete submissions" on public.chart_submissions;
create policy "admin delete submissions" on public.chart_submissions
  for delete to authenticated using (public.is_admin());
