"use client";

import { useRouter } from "next/navigation";
import type { ChartRow, StatsPeriod, WeekRow } from "@/lib/supabase";

export default function StatsControls({
  period, year, quarter, fromWeek, toWeek, chartId, years, weeks, charts, owners, owner,
}: {
  period: StatsPeriod;
  year?: number;
  quarter: number;
  fromWeek: number;
  toWeek: number;
  chartId?: number;
  years: number[];
  weeks: WeekRow[];
  charts: ChartRow[];
  owners: string[];
  owner?: string;
}) {
  const router = useRouter();
  const weeksInYear = weeks.filter((w) => w.year === year)
    .sort((a, b) => a.week - b.week);
  const chartsInYear = charts.filter((c) => c.year === year);

  function go(next: Partial<{
    period: StatsPeriod; year: number; quarter: number;
    from: number; to: number; chart: string; owner: string;
  }>) {
    const params = new URLSearchParams();
    params.set("period", next.period ?? period);
    const y = next.year ?? year;
    if (y !== undefined) params.set("year", String(y));
    params.set("quarter", String(next.quarter ?? quarter));
    // Week range / chart belong to a year: reset them when the year changes.
    if (next.year === undefined || next.year === year) {
      params.set("from", String(next.from ?? fromWeek));
      params.set("to", String(next.to ?? toWeek));
      const chart = next.chart ?? (chartId !== undefined ? String(chartId) : "");
      if (chart) params.set("chart", chart);
      const own = next.owner ?? owner ?? "";
      if (own) params.set("owner", own);
    }
    router.push(`/stats?${params.toString()}`);
  }

  return (
    <div className="admin-row">
      <label>統計期間
        <select value={period}
          onChange={(e) => go({ period: e.target.value as StatsPeriod })}>
          <option value="quarter">每季</option>
          <option value="year">每年</option>
          <option value="range">指定週範圍</option>
        </select>
      </label>
      <label>年份
        <select value={year ?? ""}
          onChange={(e) => go({ year: Number(e.target.value) })}>
          {years.length === 0 && <option value="">暫無年份</option>}
          {years.map((y) => <option key={y} value={y}>{y} 年</option>)}
        </select>
      </label>
      {period === "quarter" && (
        <label>季度
          <select value={quarter}
            onChange={(e) => go({ quarter: Number(e.target.value) })}>
            <option value={1}>第 1 季（第 1–13 週）</option>
            <option value={2}>第 2 季（第 14–26 週）</option>
            <option value={3}>第 3 季（第 27–39 週）</option>
            <option value={4}>第 4 季（第 40–53 週）</option>
          </select>
        </label>
      )}
      {period === "range" && (
        <>
          <label>由第幾週
            <select value={fromWeek} disabled={weeksInYear.length === 0}
              onChange={(e) => go({ from: Number(e.target.value) })}>
              {weeksInYear.length === 0
                ? <option value={fromWeek}>暫無週數</option>
                : weeksInYear.map((w) => (
                  <option key={w.id} value={w.week}>第 {w.week} 週</option>
                ))}
            </select>
          </label>
          <label>至第幾週
            <select value={toWeek} disabled={weeksInYear.length === 0}
              onChange={(e) => go({ to: Number(e.target.value) })}>
              {weeksInYear.length === 0
                ? <option value={toWeek}>暫無週數</option>
                : weeksInYear.map((w) => (
                  <option key={w.id} value={w.week}>第 {w.week} 週</option>
                ))}
            </select>
          </label>
        </>
      )}
      <label>榜單
        <select value={chartId !== undefined ? String(chartId) : ""}
          onChange={(e) => go({ chart: e.target.value })}>
          <option value="">全部榜（聯榜）</option>
          {chartsInYear.map((c) => (
            <option key={c.id} value={c.id}>{c.name}（{c.year}）</option>
          ))}
        </select>
      </label>
      <label>榜主
        <select value={owner ?? ""}
          onChange={(e) => go({ owner: e.target.value })}>
          <option value="">全部榜主</option>
          {owners.map((o) => <option key={o} value={o}>{o}</option>)}
        </select>
      </label>
    </div>
  );
}
