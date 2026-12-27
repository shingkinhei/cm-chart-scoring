-- Admin write access: only the authenticated admin email may insert/update/delete.
-- Public read policies from the init migration stay unchanged.

create or replace function public.is_admin()
returns boolean
language sql
stable
as $$
  select coalesce(auth.jwt() ->> 'email', '') = 'shingkinhei@gmail.com'
$$;

-- charts
create policy "admin insert" on public.charts
  for insert to authenticated with check (public.is_admin());
create policy "admin update" on public.charts
  for update to authenticated using (public.is_admin()) with check (public.is_admin());
create policy "admin delete" on public.charts
  for delete to authenticated using (public.is_admin());

-- artists
create policy "admin insert" on public.artists
  for insert to authenticated with check (public.is_admin());
create policy "admin update" on public.artists
  for update to authenticated using (public.is_admin()) with check (public.is_admin());
create policy "admin delete" on public.artists
  for delete to authenticated using (public.is_admin());

-- songs
create policy "admin insert" on public.songs
  for insert to authenticated with check (public.is_admin());
create policy "admin update" on public.songs
  for update to authenticated using (public.is_admin()) with check (public.is_admin());
create policy "admin delete" on public.songs
  for delete to authenticated using (public.is_admin());

-- song_artists
create policy "admin insert" on public.song_artists
  for insert to authenticated with check (public.is_admin());
create policy "admin update" on public.song_artists
  for update to authenticated using (public.is_admin()) with check (public.is_admin());
create policy "admin delete" on public.song_artists
  for delete to authenticated using (public.is_admin());

-- weeks
create policy "admin insert" on public.weeks
  for insert to authenticated with check (public.is_admin());
create policy "admin update" on public.weeks
  for update to authenticated using (public.is_admin()) with check (public.is_admin());
create policy "admin delete" on public.weeks
  for delete to authenticated using (public.is_admin());

-- chart_entries
create policy "admin insert" on public.chart_entries
  for insert to authenticated with check (public.is_admin());
create policy "admin update" on public.chart_entries
  for update to authenticated using (public.is_admin()) with check (public.is_admin());
create policy "admin delete" on public.chart_entries
  for delete to authenticated using (public.is_admin());

-- week_charts
create policy "admin insert" on public.week_charts
  for insert to authenticated with check (public.is_admin());
create policy "admin update" on public.week_charts
  for update to authenticated using (public.is_admin()) with check (public.is_admin());
create policy "admin delete" on public.week_charts
  for delete to authenticated using (public.is_admin());
