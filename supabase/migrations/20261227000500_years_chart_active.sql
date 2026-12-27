-- Years table + per-year member charts with active period.
-- Charts change every year, so a chart row belongs to one year:
-- unique(name, year) replaces unique(name), and form_active_date /
-- to_active_date record when that year's chart is in effect.

create table if not exists public.years (
  year int primary key,
  starts_on date,
  ends_on date,
  label text,
  check (starts_on is null or ends_on is null or starts_on <= ends_on)
);

insert into public.years (year, starts_on, ends_on, label) values
  (2026, '2026-01-01', '2026-12-31', '2026'),
  (2027, '2027-01-01', '2027-12-31', '2027')
on conflict (year) do nothing;

-- Any year already used by weeks needs a years row before the FK is added.
insert into public.years (year, starts_on, ends_on, label)
select distinct
  w.year,
  make_date(w.year, 1, 1),
  make_date(w.year, 12, 31),
  w.year::text
from public.weeks w
on conflict (year) do nothing;

alter table public.years enable row level security;

drop policy if exists "public read" on public.years;
create policy "public read" on public.years for select using (true);

drop policy if exists "admin insert" on public.years;
create policy "admin insert" on public.years
  for insert to authenticated with check (public.is_admin());

drop policy if exists "admin update" on public.years;
create policy "admin update" on public.years
  for update to authenticated using (public.is_admin()) with check (public.is_admin());

drop policy if exists "admin delete" on public.years;
create policy "admin delete" on public.years
  for delete to authenticated using (public.is_admin());

-- Charts: year + active period (exact column names as requested).
alter table public.charts
  add column if not exists form_active_date date,
  add column if not exists to_active_date date,
  add column if not exists year int references public.years(year);

update public.charts
set year = coalesce(year, 2026),
    form_active_date = coalesce(form_active_date, '2026-01-01'),
    to_active_date = coalesce(to_active_date, '2026-12-31')
where year is null or form_active_date is null or to_active_date is null;

alter table public.charts alter column year set not null;

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.charts'::regclass
      and conname = 'charts_active_period_check'
  ) then
    alter table public.charts
      add constraint charts_active_period_check
      check (form_active_date is null or to_active_date is null
             or form_active_date <= to_active_date);
  end if;
end $$;

-- Replace unique(name) with unique(name, year): the same chart name
-- can exist once per year. Drop the old single-column unique safely.
do $$
declare
  con record;
  name_attnum smallint;
begin
  select attnum into name_attnum
  from pg_attribute
  where attrelid = 'public.charts'::regclass and attname = 'name';

  for con in
    select conname
    from pg_constraint
    where conrelid = 'public.charts'::regclass
      and contype = 'u'
      and conkey = array[name_attnum]::smallint[]
  loop
    execute format('alter table public.charts drop constraint %I', con.conname);
  end loop;

  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.charts'::regclass
      and conname = 'charts_name_year_key'
  ) then
    alter table public.charts
      add constraint charts_name_year_key unique (name, year);
  end if;
end $$;

create index if not exists charts_year_idx on public.charts (year);

-- Weeks belong to a year row.
do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.weeks'::regclass
      and conname = 'weeks_year_fk'
  ) then
    alter table public.weeks
      add constraint weeks_year_fk
      foreign key (year) references public.years(year);
  end if;
end $$;
