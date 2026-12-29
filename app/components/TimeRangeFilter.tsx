"use client";

import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import type { TimeRangeMeta, TimeRangeMode } from "@/lib/supabase";

export default function TimeRangeFilter({
  basePath,
  timeRange,
  allowReleaseDate = false,
}: {
  basePath: string;
  timeRange: TimeRangeMeta;
  allowReleaseDate?: boolean;
}) {
  const router = useRouter();
  const weeks = timeRange.weeks; // sorted newest-first
  const years = useMemo(
    () => [...new Set(weeks.map((w) => w.year))].sort((a, b) => b - a),
    [weeks],
  );

  // Pick a sensible default year that has more than 1 week (avoid empty future 2027 W1)
  const latestPopulatedYear = useMemo(() => {
    for (const y of years) {
      if (weeks.filter((w) => w.year === y).length > 1) return y;
    }
    return years[0] ?? new Date().getFullYear();
  }, [years, weeks]);

  const latestWeeksInYear = useMemo(
    () => weeks.filter((w) => w.year === latestPopulatedYear).sort((a, b) => a.week - b.week),
    [weeks, latestPopulatedYear],
  );

  const [mode, setMode] = useState<TimeRangeMode>(timeRange.mode);
  const [fy, setFy] = useState<number>(timeRange.fromYear ?? latestPopulatedYear);
  const [fw, setFw] = useState<number>(timeRange.fromWeek ?? (latestWeeksInYear[0]?.week ?? 1));
  const [ty, setTy] = useState<number>(timeRange.toYear ?? latestPopulatedYear);
  const [tw, setTw] = useState<number>(
    timeRange.toWeek ?? (latestWeeksInYear[latestWeeksInYear.length - 1]?.week ?? 52),
  );
  const [fd, setFd] = useState<string>(timeRange.fromDate ?? `${latestPopulatedYear}-01-01`);
  const [td, setTd] = useState<string>(timeRange.toDate ?? `${latestPopulatedYear}-12-31`);

  useEffect(() => {
    setMode(timeRange.mode);
    if (timeRange.fromYear !== undefined) setFy(timeRange.fromYear);
    if (timeRange.fromWeek !== undefined) setFw(timeRange.fromWeek);
    if (timeRange.toYear !== undefined) setTy(timeRange.toYear);
    if (timeRange.toWeek !== undefined) setTw(timeRange.toWeek);
    if (timeRange.fromDate !== undefined) setFd(timeRange.fromDate);
    if (timeRange.toDate !== undefined) setTd(timeRange.toDate);
  }, [timeRange]);

  const fromYearWeeks = useMemo(
    () => weeks.filter((w) => w.year === fy).sort((a, b) => a.week - b.week),
    [weeks, fy],
  );
  const toYearWeeks = useMemo(
    () => weeks.filter((w) => w.year === ty).sort((a, b) => a.week - b.week),
    [weeks, ty],
  );

  function pushParams(params: URLSearchParams) {
    const qs = params.toString();
    router.push(qs ? `${basePath}?${qs}` : basePath);
  }

  function resetAll() {
    setMode("all");
    router.push(basePath);
  }

  function applyRange(override?: {
    mode?: TimeRangeMode;
    fy?: number;
    fw?: number;
    ty?: number;
    tw?: number;
    fd?: string;
    td?: string;
  }) {
    const m = override?.mode ?? mode;
    if (m === "all") {
      resetAll();
      return;
    }
    const params = new URLSearchParams();
    params.set("range", m);
    if (m === "weeks") {
      params.set("fy", String(override?.fy ?? fy));
      params.set("fw", String(override?.fw ?? fw));
      params.set("ty", String(override?.ty ?? ty));
      params.set("tw", String(override?.tw ?? tw));
    } else {
      const fromD = override?.fd ?? fd;
      const toD = override?.td ?? td;
      if (fromD) params.set("fd", fromD);
      if (toD) params.set("td", toD);
    }
    pushParams(params);
  }

  function applyRecentWeeks(count: number) {
    // Use populated weeks from latestPopulatedYear downward
    const pool = weeks.filter((w) => w.year <= latestPopulatedYear);
    if (pool.length === 0) return;
    const newest = pool[0];
    const oldest = pool[Math.min(count - 1, pool.length - 1)];
    setMode("weeks");
    setFy(oldest.year);
    setFw(oldest.week);
    setTy(newest.year);
    setTw(newest.week);
    applyRange({
      mode: "weeks",
      fy: oldest.year,
      fw: oldest.week,
      ty: newest.year,
      tw: newest.week,
    });
  }

  function applyWholeYear(targetYear: number) {
    const list = weeks.filter((w) => w.year === targetYear).sort((a, b) => a.week - b.week);
    if (list.length === 0) return;
    const first = list[0].week;
    const last = list[list.length - 1].week;
    setMode("weeks");
    setFy(targetYear);
    setFw(first);
    setTy(targetYear);
    setTw(last);
    applyRange({ mode: "weeks", fy: targetYear, fw: first, ty: targetYear, tw: last });
  }

  const populatedYears = useMemo(
    () => years.filter((y) => weeks.filter((w) => w.year === y).length > 1).slice(0, 3),
    [years, weeks],
  );

  return (
    <section className="panel" style={{ marginBottom: 16 }}>
      <div className="panel-head" style={{ marginBottom: 10 }}>
        <div>
          <h3 className="panel-title" style={{ fontSize: "0.98rem" }}>
            時間範圍篩選
            {timeRange.active && (
              <>
                {" "}
                <span className="badge badge-gold">
                  {timeRange.label}
                  {timeRange.mode !== "release" ? `（涵蓋 ${timeRange.includedWeeksCount} 週）` : ""}
                </span>
              </>
            )}
          </h3>
          <p className="panel-sub">
            {timeRange.active
              ? timeRange.mode === "release"
                ? "正按派台日期篩選歌曲（分數維持全部時間累計）。"
                : "表格內嘅累計分、冠軍次數、上榜週數及最佳名次已按所選時間範圍即時重算。"
              : "預設顯示全部時間累計成績；可自訂週數或日期範圍重計指定時段成績。"}
          </p>
        </div>
        {timeRange.active && (
          <button type="button" className="btn btn-ghost btn-sm" onClick={resetAll}>
            ✕ 重設全部時間
          </button>
        )}
      </div>

      {/* Mode pills + Quick presets */}
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10, flexWrap: "wrap", marginBottom: mode === "all" ? 0 : 12 }}>
        <div className="option-pills">
          <button
            type="button"
            className={`option-pill${mode === "all" ? " active" : ""}`}
            onClick={resetAll}
          >
            全部時間
          </button>
          <button
            type="button"
            className={`option-pill${mode === "weeks" ? " active" : ""}`}
            onClick={() => setMode("weeks")}
          >
            自訂週數
          </button>
          <button
            type="button"
            className={`option-pill${mode === "dates" ? " active" : ""}`}
            onClick={() => setMode("dates")}
          >
            自訂日期（上榜週期）
          </button>
          {allowReleaseDate && (
            <button
              type="button"
              className={`option-pill${mode === "release" ? " active" : ""}`}
              onClick={() => setMode("release")}
            >
              自訂派台日期
            </button>
          )}
        </div>

        <div className="option-pills">
          <button type="button" className="option-pill" onClick={() => applyRecentWeeks(4)}>
            近 4 週
          </button>
          <button type="button" className="option-pill" onClick={() => applyRecentWeeks(13)}>
            近 13 週
          </button>
          {populatedYears.map((y) => (
            <button key={y} type="button" className="option-pill" onClick={() => applyWholeYear(y)}>
              {y} 全年
            </button>
          ))}
        </div>
      </div>

      {/* Custom Weeks Inputs */}
      {mode === "weeks" && (
        <div className="admin-row" style={{ marginBottom: 0 }}>
          <label>
            開始年份
            <select
              value={fy}
              onChange={(e) => {
                const nextY = Number(e.target.value);
                setFy(nextY);
                const list = weeks.filter((w) => w.year === nextY).sort((a, b) => a.week - b.week);
                if (list.length) setFw(list[0].week);
              }}
            >
              {years.map((y) => <option key={y} value={y}>{y} 年</option>)}
            </select>
          </label>
          <label>
            開始週數
            <select value={fw} onChange={(e) => setFw(Number(e.target.value))}>
              {fromYearWeeks.map((w) => (
                <option key={w.id} value={w.week}>第 {w.week} 週</option>
              ))}
            </select>
          </label>
          <span className="muted" style={{ paddingBottom: 8 }}>至</span>
          <label>
            結束年份
            <select
              value={ty}
              onChange={(e) => {
                const nextY = Number(e.target.value);
                setTy(nextY);
                const list = weeks.filter((w) => w.year === nextY).sort((a, b) => a.week - b.week);
                if (list.length) setTw(list[list.length - 1].week);
              }}
            >
              {years.map((y) => <option key={y} value={y}>{y} 年</option>)}
            </select>
          </label>
          <label>
            結束週數
            <select value={tw} onChange={(e) => setTw(Number(e.target.value))}>
              {toYearWeeks.map((w) => (
                <option key={w.id} value={w.week}>第 {w.week} 週</option>
              ))}
            </select>
          </label>
          <button type="button" className="btn" onClick={() => applyRange({ mode: "weeks" })}>
            套用週數範圍
          </button>
        </div>
      )}

      {/* Custom Dates Inputs */}
      {(mode === "dates" || mode === "release") && (
        <div className="admin-row" style={{ marginBottom: 0 }}>
          <label>
            開始日期
            <input type="date" value={fd} onChange={(e) => setFd(e.target.value)} />
          </label>
          <span className="muted" style={{ paddingBottom: 8 }}>至</span>
          <label>
            結束日期
            <input type="date" value={td} onChange={(e) => setTd(e.target.value)} />
          </label>
          <button type="button" className="btn" onClick={() => applyRange({ mode })}>
            {mode === "release" ? "套用派台日期" : "套用日期範圍"}
          </button>
        </div>
      )}
    </section>
  );
}
