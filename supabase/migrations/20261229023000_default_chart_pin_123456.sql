-- Set default chart submission PIN to '123456' for existing and future charts.

alter table public.chart_pins
  alter column pin_code set default '123456';

insert into public.chart_pins (chart_id, pin_code)
select c.id, '123456'
from public.charts c
on conflict (chart_id) do nothing;

create or replace function public.ensure_default_chart_pin()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.chart_pins (chart_id, pin_code)
  values (new.id, '123456')
  on conflict (chart_id) do nothing;
  return new;
end;
$$;

drop trigger if exists trg_charts_default_pin on public.charts;
create trigger trg_charts_default_pin
  after insert on public.charts
  for each row
  execute function public.ensure_default_chart_pin();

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

  v_expected_pin := coalesce(nullif(trim(v_expected_pin), ''), '123456');

  if p_pin is null or trim(p_pin) <> v_expected_pin then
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
