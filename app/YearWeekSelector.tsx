"use client";

import { useRouter } from "next/navigation";
import type { WeekRow } from "@/lib/supabase";

// Year <-> week mapping selector: week options are only the weeks that
// belong to the selected year (from the weeks table). Changing the year
// navigates to that year's latest week; a year with no weeks shows 暫無週數.
export default function YearWeekSelector({
  basePath,
  years,
  weeks,
  selectedYear,
  selectedWeek,
}: {
  basePath: string;
  years: number[];
  weeks: WeekRow[];
  selectedYear?: number;
  selectedWeek?: number;
}) {
  const router = useRouter();
  const yearOptions = [...new Set([...years, ...weeks.map((w) => w.year)])]
    .sort((a, b) => b - a);
  const year = selectedYear ?? yearOptions[0];
  const weeksInYear = weeks
    .filter((w) => w.year === year)
    .sort((a, b) => b.week - a.week);
  const week = weeksInYear.some((w) => w.week === selectedWeek)
    ? selectedWeek
    : weeksInYear[0]?.week;

  function go(nextYear: number, nextWeek?: number) {
    const params = new URLSearchParams({ year: String(nextYear) });
    if (nextWeek !== undefined) params.set("week", String(nextWeek));
    router.push(`${basePath}?${params.toString()}`);
  }

  return (
    <div className="admin-row">
      <label>年份
        <select
          value={year ?? ""}
          onChange={(e) => {
            const nextYear = Number(e.target.value);
            const latest = weeks
              .filter((w) => w.year === nextYear)
              .sort((a, b) => b.week - a.week)[0];
            go(nextYear, latest?.week);
          }}
        >
          {yearOptions.length === 0 && <option value="">暫無年份</option>}
          {yearOptions.map((y) => <option key={y} value={y}>{y} 年</option>)}
        </select>
      </label>
      <label>週數
        <select
          value={week ?? ""}
          disabled={weeksInYear.length === 0}
          onChange={(e) => {
            if (year !== undefined) go(year, Number(e.target.value));
          }}
        >
          {weeksInYear.length === 0
            ? <option value="">暫無週數</option>
            : weeksInYear.map((w) => (
              <option key={w.id} value={w.week}>第 {w.week} 週</option>
            ))}
        </select>
      </label>
      {weeksInYear.length === 0 && year !== undefined && (
        <span className="muted">{year} 年暫無週數</span>
      )}
    </div>
  );
}
