-- Chart owner PIN verification for /submit:
-- 1. chart_pins stores per-chart PIN codes readable/writable ONLY by admin (never exposed to anon).
-- 2. Direct anon INSERT into chart_submissions is removed; non-admin submissions must go through
--    submit_chart_with_pin(), which validates the PIN and auto-fills owner_name from charts.

create table if not exists public.chart_pins (
  chart_id bigint primary key references public.charts(id) on delete cascade,
  pin_code text not null check (char_length(trim(pin_code)) between 4 and 20),
  updated_at timestamptz not null default now()
);

alter table public.chart_pins enable row level security;

drop policy if exists "admin read pins" on public.chart_pins;
create policy "admin read pins" on public.chart_pins
  for select to authenticated using (public.is_admin());

drop policy if exists "admin insert pins" on public.chart_pins;
create policy "admin insert pins" on public.chart_pins
  for insert to authenticated with check (public.is_admin());

drop policy if exists "admin update pins" on public.chart_pins;
create policy "admin update pins" on public.chart_pins
  for update to authenticated using (public.is_admin()) with check (public.is_admin());

drop policy if exists "admin delete pins" on public.chart_pins;
create policy "admin delete pins" on public.chart_pins
  for delete to authenticated using (public.is_admin());

drop policy if exists "public submit pending" on public.chart_submissions;
drop policy if exists "admin insert submissions" on public.chart_submissions;
create policy "admin insert submissions" on public.chart_submissions
  for insert to authenticated with check (public.is_admin());

create or replace function public.submit_chart_with_pin(
  p_chart_id bigint,
  p_year int,
  p_week int,
  p_pin text,
  p_entries jsonb,
  p_contact text default null,
  p_note text default null
)
returns bigint
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_chart_name text;
  v_owner_name text;
  v_expected_pin text;
  v_submission_id bigint;
begin
  if p_year is null or p_year < 2000 or p_year > 2100 then
    raise exception '年份不正確';
  end if;
  if p_week is null or p_week < 1 or p_week > 53 then
    raise exception '週數必須介乎 1 至 53';
  end if;
  if p_entries is null or jsonb_typeof(p_entries) <> 'array'
     or jsonb_array_length(p_entries) < 1 or jsonb_array_length(p_entries) > 20 then
    raise exception '入榜歌曲數量必須介乎 1 至 20 首';
  end if;

  select c.name, coalesce(nullif(trim(c.owner_name), ''), c.name)
    into v_chart_name, v_owner_name
  from public.charts c
  where c.id = p_chart_id;

  if v_chart_name is null then
    raise exception '搵唔到呢個會員榜';
  end if;

  select cp.pin_code into v_expected_pin
  from public.chart_pins cp
  where cp.chart_id = p_chart_id;

  if v_expected_pin is null then
    raise exception '呢個會員榜尚未設定 PIN 碼，請聯絡管理員設定';
  end if;

  if p_pin is null or trim(p_pin) <> trim(v_expected_pin) then
    raise exception 'PIN 碼不正確，請重新輸入或聯絡管理員核對';
  end if;

  insert into public.chart_submissions (
    chart_id, year, week, owner_name, contact, note, entries, status
  ) values (
    p_chart_id,
    p_year,
    p_week,
    left(v_owner_name, 100),
    nullif(left(trim(coalesce(p_contact, '')), 200), ''),
    nullif(left(trim(coalesce(p_note, '')), 500), ''),
    p_entries,
    'pending'
  )
  returning id into v_submission_id;

  return v_submission_id;
end;
$$;

revoke all on function public.submit_chart_with_pin(bigint, int, int, text, jsonb, text, text) from public;
grant execute on function public.submit_chart_with_pin(bigint, int, int, text, jsonb, text, text) to anon, authenticated;

comment on table public.chart_pins is '各會員榜專用交榜 PIN 碼（只限管理員讀寫，榜主經 submit_chart_with_pin RPC 驗證）';
