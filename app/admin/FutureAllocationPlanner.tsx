"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";

type Week = { id: number; year: number; week: number; starts_on?: string | null };
type YearRow = { year: number; starts_on: string | null; ends_on: string | null; label: string | null };
type Chart = {
  id: number;
  name: string;
  owner_name?: string | null;
  kind: "regular" | "rotating";
  active: boolean;
  year: number;
  form_active_date: string | null;
  to_active_date: string | null;
};

type PlannedWeek = {
  key: string; // `${year}-${week}`
  year: number;
  week: number;
  existingWeekId: number | null;
  startsOn: string;
  endsOn: string;
};

const DAY_MS = 86400000;

function parseDateOnly(value: string): number | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(value);
  if (!m) return null;
  return Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
}

function fmtIso(ms: number): string {
  const d = new Date(ms);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
}

function fmtShort(iso: string): string {
  const [, m, d] = iso.split("-").map(Number);
  return `${m}月${d}日`;
}

function isoWeekStartMs(year: number, week: number): number {
  const jan4 = Date.UTC(year, 0, 4);
  const dow = (new Date(jan4).getUTCDay() + 6) % 7; // Monday = 0
  return jan4 - dow * DAY_MS + (week - 1) * 7 * DAY_MS;
}

export default function FutureAllocationPlanner({
  supabase,
  charts,
  weeks,
  years,
  defaultYear,
  defaultWeek,
  onSaved,
}: {
  supabase: SupabaseClient;
  charts: Chart[];
  weeks: Week[];
  years: YearRow[];
  defaultYear: number;
  defaultWeek: number;
  onSaved: () => Promise<void> | void;
}) {
  const [startYear, setStartYear] = useState<number>(defaultYear);
  const [startWeek, setStartWeek] = useState<number>(defaultWeek);
  const [touchedStart, setTouchedStart] = useState(false);
  const [horizon, setHorizon] = useState<number>(8);
  const [kindFilter, setKindFilter] = useState<"rotating" | "all">("rotating");
  const [perWeekRotating, setPerWeekRotating] = useState<number>(3);

  useEffect(() => {
    if (!touchedStart) {
      setStartYear(defaultYear);
      setStartWeek(defaultWeek);
    }
  }, [defaultYear, defaultWeek, touchedStart]);

  // Map: weekKey (`${year}-${week}`) -> Set<chartId>
  const [selectedMap, setSelectedMap] = useState<Record<string, Set<number>>>({});
  const [submittedMap, setSubmittedMap] = useState<Record<string, Set<number>>>({});
  const [loaded, setLoaded] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const yearStartMap = useMemo(() => {
    const m = new Map<number, number>();
    for (const y of years) {
      const ms = y.starts_on ? parseDateOnly(y.starts_on) : null;
      if (ms !== null) m.set(y.year, ms);
    }
    return m;
  }, [years]);

  const weekByKey = useMemo(() => {
    const m = new Map<string, Week>();
    for (const w of weeks) m.set(`${w.year}-${w.week}`, w);
    return m;
  }, [weeks]);

  const plannedWeeks = useMemo<PlannedWeek[]>(() => {
    const list: PlannedWeek[] = [];
    let y = startYear;
    let w = Math.max(1, Math.min(53, startWeek));
    for (let i = 0; i < horizon; i++) {
      const key = `${y}-${w}`;
      const existing = weekByKey.get(key) ?? null;
      const exactMs = existing?.starts_on ? parseDateOnly(existing.starts_on) : null;
      const fromYearMs = yearStartMap.has(y)
        ? yearStartMap.get(y)! + (w - 1) * 7 * DAY_MS
        : null;
      const startMs = exactMs ?? fromYearMs ?? isoWeekStartMs(y, w);
      list.push({
        key,
        year: y,
        week: w,
        existingWeekId: existing?.id ?? null,
        startsOn: fmtIso(startMs),
        endsOn: fmtIso(startMs + 6 * DAY_MS),
      });
      w += 1;
      if (w > 52) {
        y += 1;
        w = 1;
      }
    }
    return list;
  }, [startYear, startWeek, horizon, weekByKey, yearStartMap]);

  const loadExistingAllocations = useCallback(async () => {
    const existingIds = plannedWeeks
      .map((pw) => pw.existingWeekId)
      .filter((id): id is number => id !== null);

    const nextSel: Record<string, Set<number>> = {};
    const nextSub: Record<string, Set<number>> = {};
    for (const pw of plannedWeeks) {
      nextSel[pw.key] = new Set();
      nextSub[pw.key] = new Set();
    }

    if (existingIds.length > 0) {
      const [wcRes, entriesRes] = await Promise.all([
        supabase.from("week_charts").select("week_id, chart_id, submitted").in("week_id", existingIds),
        supabase.from("chart_entries").select("week_id, chart_id").in("week_id", existingIds),
      ]);
      const keyByWeekId = new Map(
        plannedWeeks.filter((pw) => pw.existingWeekId !== null).map((pw) => [pw.existingWeekId!, pw.key]),
      );
      for (const wc of (wcRes.data ?? []) as { week_id: number; chart_id: number; submitted: boolean }[]) {
        const k = keyByWeekId.get(wc.week_id);
        if (!k) continue;
        nextSel[k].add(wc.chart_id);
        if (wc.submitted) nextSub[k].add(wc.chart_id);
      }
      for (const e of (entriesRes.data ?? []) as { week_id: number; chart_id: number }[]) {
        const k = keyByWeekId.get(e.week_id);
        if (!k) continue;
        nextSel[k].add(e.chart_id);
        nextSub[k].add(e.chart_id);
      }
    }

    setSelectedMap(nextSel);
    setSubmittedMap(nextSub);
    setLoaded(true);
  }, [supabase, plannedWeeks]);

  useEffect(() => {
    void loadExistingAllocations();
  }, [loadExistingAllocations]);

  const chartsByYear = useMemo(() => {
    const m = new Map<number, Chart[]>();
    for (const c of charts) {
      if (!c.active) continue;
      if (kindFilter === "rotating" && c.kind !== "rotating") continue;
      const arr = m.get(c.year) ?? [];
      arr.push(c);
      m.set(c.year, arr);
    }
    for (const [, arr] of m) {
      arr.sort((a, b) => (a.kind === b.kind ? 0 : a.kind === "rotating" ? -1 : 1) || a.name.localeCompare(b.name, "zh-Hant"));
    }
    return m;
  }, [charts, kindFilter]);

  // Detect any years inside the planned horizon that don't have charts yet
  const missingChartYears = useMemo(() => {
    const yearsInPlan = [...new Set(plannedWeeks.map((pw) => pw.year))];
    return yearsInPlan.filter((y) => !charts.some((c) => c.year === y));
  }, [plannedWeeks, charts]);

  const latestChartYear = useMemo(() => {
    const ys = [...new Set(charts.map((c) => c.year))].sort((a, b) => b - a);
    return ys[0] ?? null;
  }, [charts]);

  async function cloneChartsToYear(targetYear: number) {
    if (!latestChartYear) return;
    const sourceCharts = charts.filter((c) => c.year === latestChartYear && c.active);
    if (sourceCharts.length === 0) return;

    setBusy(true);
    setError(null);
    setMessage(null);
    try {
      const { error: yErr } = await supabase.from("years").upsert(
        { year: targetYear, starts_on: `${targetYear}-01-01`, ends_on: `${targetYear}-12-31`, label: String(targetYear) },
        { onConflict: "year", ignoreDuplicates: true },
      );
      if (yErr) throw new Error(`建立 ${targetYear} 年份失敗：${yErr.message}`);

      // Fetch full source charts including owner_name & existing pins
      const [srcRes, pinRes] = await Promise.all([
        supabase
          .from("charts")
          .select("id, name, owner_name, kind, active")
          .eq("year", latestChartYear)
          .eq("active", true),
        supabase.from("chart_pins").select("chart_id, pin_code"),
      ]);
      if (srcRes.error) throw new Error(srcRes.error.message);
      const srcRows = (srcRes.data ?? []) as { id: number; name: string; owner_name: string | null; kind: string; active: boolean }[];
      const pinByOldId = new Map(
        ((pinRes.data ?? []) as { chart_id: number; pin_code: string }[]).map((p) => [p.chart_id, p.pin_code]),
      );

      const { data: inserted, error: insErr } = await supabase
        .from("charts")
        .upsert(
          srcRows.map((c) => ({
            name: c.name,
            owner_name: c.owner_name,
            kind: c.kind,
            active: true,
            year: targetYear,
            form_active_date: `${targetYear}-01-01`,
            to_active_date: `${targetYear}-12-31`,
          })),
          { onConflict: "name,year", ignoreDuplicates: true },
        )
        .select("id, name");
      if (insErr) throw new Error(`複製會員榜失敗：${insErr.message}`);

      // Also carry over PINs by matching chart name
      const oldIdByName = new Map(srcRows.map((c) => [c.name, c.id]));
      const newPins = ((inserted ?? []) as { id: number; name: string }[])
        .map((c) => {
          const oldId = oldIdByName.get(c.name);
          const pin = oldId !== undefined ? pinByOldId.get(oldId) : undefined;
          return pin ? { chart_id: c.id, pin_code: pin } : null;
        })
        .filter((x): x is { chart_id: number; pin_code: string } => x !== null);
      if (newPins.length > 0) {
        await supabase.from("chart_pins").upsert(newPins, { onConflict: "chart_id", ignoreDuplicates: true });
      }

      await onSaved();
      setMessage(`已從 ${latestChartYear} 年複製 ${srcRows.length} 個會員榜到 ${targetYear} 年${newPins.length > 0 ? `（連同 ${newPins.length} 個 PIN 碼）` : ""}，而家可以編排 ${targetYear} 年排期！`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "複製會員榜失敗。");
    } finally {
      setBusy(false);
    }
  }

  function toggleChart(weekKey: string, chartId: number) {
    if (submittedMap[weekKey]?.has(chartId)) return; // Already submitted, keep locked
    setSelectedMap((prev) => {
      const cur = new Set(prev[weekKey] ?? []);
      if (cur.has(chartId)) cur.delete(chartId);
      else cur.add(chartId);
      return { ...prev, [weekKey]: cur };
    });
  }

  function autoRotateAssign() {
    setSelectedMap((prev) => {
      const next: Record<string, Set<number>> = {};
      const cursorByYear = new Map<number, number>();
      for (const pw of plannedWeeks) {
        const cur = new Set(prev[pw.key] ?? []);
        const sub = submittedMap[pw.key] ?? new Set();
        const yearRotating = charts
          .filter((c) => c.year === pw.year && c.active && c.kind === "rotating")
          .sort((a, b) => a.name.localeCompare(b.name, "zh-Hant"));
        // Remove unsubmitted rotating assignments before redistributing
        for (const c of yearRotating) {
          if (!sub.has(c.id)) cur.delete(c.id);
        }
        if (yearRotating.length > 0) {
          let cursor = cursorByYear.get(pw.year) ?? 0;
          const targetCount = Math.min(perWeekRotating, yearRotating.length);
          let assigned = 0;
          let guard = 0;
          while (assigned < targetCount && guard < yearRotating.length * 2) {
            const pick = yearRotating[cursor % yearRotating.length];
            cursor += 1;
            guard += 1;
            cur.add(pick.id);
            assigned += 1;
          }
          cursorByYear.set(pw.year, cursor);
        }
        next[pw.key] = cur;
      }
      return next;
    });
    setMessage(`已為未來 ${plannedWeeks.length} 週自動平均輪流編排（每週 ${perWeekRotating} 個輪流榜），請檢查後撳「儲存全部未來排期」。`);
    setError(null);
  }

  function selectAllRegular() {
    setSelectedMap((prev) => {
      const next: Record<string, Set<number>> = {};
      for (const pw of plannedWeeks) {
        const cur = new Set(prev[pw.key] ?? []);
        for (const c of charts) {
          if (c.year === pw.year && c.active && c.kind === "regular") {
            cur.add(c.id);
          }
        }
        next[pw.key] = cur;
      }
      return next;
    });
    setMessage("已為顯示嘅未來週數全選常規榜，記得撳「儲存全部未來排期」。");
    setError(null);
  }

  async function saveSchedule() {
    setBusy(true);
    setError(null);
    setMessage(null);
    try {
      // 1. Ensure all years exist
      const uniqueYears = [...new Set(plannedWeeks.map((pw) => pw.year))];
      for (const y of uniqueYears) {
        const { error: yErr } = await supabase.from("years").upsert(
          { year: y, starts_on: `${y}-01-01`, ends_on: `${y}-12-31`, label: String(y) },
          { onConflict: "year", ignoreDuplicates: true },
        );
        if (yErr) throw new Error(`建立年份 ${y} 失敗：${yErr.message}`);
      }

      // 2. Ensure all week rows exist (preserving existing rows, setting starts_on for newly created ones)
      const weekIdByKey = new Map<string, number>();
      for (const pw of plannedWeeks) {
        if (pw.existingWeekId !== null) {
          weekIdByKey.set(pw.key, pw.existingWeekId);
          continue;
        }
        // Only create future week row if it has at least one assigned chart
        const assigned = selectedMap[pw.key] ?? new Set();
        if (assigned.size === 0) continue;

        const { data: wData, error: wErr } = await supabase
          .from("weeks")
          .upsert({ year: pw.year, week: pw.week, starts_on: pw.startsOn }, { onConflict: "year,week" })
          .select("id")
          .single();
        if (wErr) throw new Error(`建立 ${pw.year} 年第 ${pw.week} 週失敗：${wErr.message}`);
        weekIdByKey.set(pw.key, (wData as { id: number }).id);
      }

      // 3. Sync week_charts for every touched week (scoped to charts shown in kindFilter so regular/rotating don't clobber each other!)
      let totalAssigned = 0;
      let touchedWeeks = 0;

      for (const pw of plannedWeeks) {
        const weekId = weekIdByKey.get(pw.key);
        if (weekId === undefined) continue;
        const visibleCharts = chartsByYear.get(pw.year) ?? [];
        if (visibleCharts.length === 0) continue;

        const desired = selectedMap[pw.key] ?? new Set<number>();
        const sub = submittedMap[pw.key] ?? new Set<number>();

        const toUpsert = visibleCharts
          .filter((c) => desired.has(c.id))
          .map((c) => ({ week_id: weekId, chart_id: c.id, submitted: false }));

        const toRemoveIds = visibleCharts
          .filter((c) => !desired.has(c.id) && !sub.has(c.id))
          .map((c) => c.id);

        if (toUpsert.length > 0) {
          const { error: upErr } = await supabase
            .from("week_charts")
            .upsert(toUpsert, { onConflict: "week_id,chart_id", ignoreDuplicates: true });
          if (upErr) throw new Error(`寫入 ${pw.year} W${pw.week} 分配失敗：${upErr.message}`);
          totalAssigned += toUpsert.length;
        }

        if (toRemoveIds.length > 0) {
          const { error: delErr } = await supabase
            .from("week_charts")
            .delete()
            .eq("week_id", weekId)
            .eq("submitted", false)
            .in("chart_id", toRemoveIds);
          if (delErr) throw new Error(`清除 ${pw.year} W${pw.week} 未選分配失敗：${delErr.message}`);
        }
        touchedWeeks += 1;
      }

      await onSaved();
      await loadExistingAllocations();
      setMessage(`已儲存 ${touchedWeeks} 週共 ${totalAssigned} 項交榜分配！公開時間表已即時更新。`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "儲存未來排期失敗，請再試。");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="admin-card" id="admin-future-allocation">
      <div className="panel-head" style={{ marginBottom: 10 }}>
        <div>
          <h2 style={{ margin: 0 }}>未來交榜分配排期表（編排將來名單）</h2>
          <p className="panel-sub">
            一次過預先編排未來 4–12 週嘅輪流榜／常規榜分配名單；儲存時會自動建立未有嘅未來週數，並即時顯示喺公開交榜時間表。
          </p>
        </div>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          <Link href="/rotating" className="btn btn-ghost btn-sm">睇公開時間表 →</Link>
        </div>
      </div>

      <div className="admin-row" style={{ marginTop: 0 }}>
        <label>
          起始年份
          <input
            type="number"
            min={2020}
            max={2100}
            style={{ width: 92 }}
            value={startYear}
            onChange={(e) => { setTouchedStart(true); setStartYear(Number(e.target.value)); }}
          />
        </label>
        <label>
          起始週數
          <input
            type="number"
            min={1}
            max={53}
            style={{ width: 82 }}
            value={startWeek}
            onChange={(e) => { setTouchedStart(true); setStartWeek(Number(e.target.value)); }}
          />
        </label>
        <label>
          編排週數
          <select value={horizon} onChange={(e) => setHorizon(Number(e.target.value))}>
            <option value={4}>未來 4 週</option>
            <option value={8}>未來 8 週</option>
            <option value={12}>未來 12 週</option>
          </select>
        </label>
        <label>
          編排對象
          <select value={kindFilter} onChange={(e) => setKindFilter(e.target.value as "rotating" | "all")}>
            <option value="rotating">只編排輪流榜</option>
            <option value="all">全部榜（常規＋輪流）</option>
          </select>
        </label>
        <label>
          自動編排（每週輪流榜數）
          <select value={perWeekRotating} onChange={(e) => setPerWeekRotating(Number(e.target.value))}>
            {[1, 2, 3, 4, 5, 6].map((n) => (
              <option key={n} value={n}>每週 {n} 個</option>
            ))}
          </select>
        </label>
        <button type="button" className="btn btn-secondary" disabled={busy} onClick={autoRotateAssign}>
          🎲 自動輪流編排
        </button>
        {kindFilter === "all" && (
          <button type="button" className="btn btn-ghost" disabled={busy} onClick={selectAllRegular}>
            ✓ 全選常規榜
          </button>
        )}
      </div>

      {missingChartYears.length > 0 && latestChartYear !== null && (
        <div className="notice notice-info">
          <p style={{ marginBottom: 8 }}>
            <strong>提示：</strong>
            {missingChartYears.map((y) => `${y} 年`).join("、")} 尚未建立會員榜名單，所以暫時未能揀選該年度嘅榜。
          </p>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            {missingChartYears.map((targetY) => (
              <button
                key={targetY}
                type="button"
                className="btn btn-sm"
                disabled={busy}
                onClick={() => void cloneChartsToYear(targetY)}
              >
                {busy ? "複製中…" : `從 ${latestChartYear} 年複製會員榜（含 PIN 碼）到 ${targetY} 年`}
              </button>
            ))}
          </div>
        </div>
      )}

      {error && <p className="admin-error">{error}</p>}
      {message && <p className="admin-success">{message}</p>}

      {!loaded ? (
        <p className="muted">載入排期中…</p>
      ) : (
        <div className="table-wrap" style={{ marginTop: 12 }}>
          <table className="chart timetable">
            <thead>
              <tr>
                <th style={{ width: 190 }}>週期</th>
                <th>點擊切換該週分配名單（金色 = 已分配，綠色 = 已交）</th>
                <th className="num" style={{ width: 92 }}>已分配</th>
              </tr>
            </thead>
            <tbody>
              {plannedWeeks.map((pw) => {
                const yearCharts = chartsByYear.get(pw.year) ?? [];
                const sel = selectedMap[pw.key] ?? new Set<number>();
                const sub = submittedMap[pw.key] ?? new Set<number>();
                const visibleAssignedCount = yearCharts.filter((c) => sel.has(c.id)).length;
                return (
                  <tr key={pw.key}>
                    <td className="timetable-week">
                      <div className="song-title">
                        {pw.year} 年第 {pw.week} 週{" "}
                        {pw.existingWeekId === null && <span className="badge badge-sky">新週</span>}
                      </div>
                      <div className="muted timetable-dates">
                        {fmtShort(pw.startsOn)} 至 {fmtShort(pw.endsOn)}
                      </div>
                    </td>
                    <td>
                      {yearCharts.length === 0 ? (
                        <span className="muted">
                          {pw.year} 年未有可用會員榜（請按上方一鍵複製或於「榜單與年份管理」新增）
                        </span>
                      ) : (
                        <div className="option-pills">
                          {yearCharts.map((c) => {
                            const isSub = sub.has(c.id);
                            const isSel = sel.has(c.id);
                            return (
                              <button
                                key={c.id}
                                type="button"
                                disabled={isSub}
                                onClick={() => toggleChart(pw.key, c.id)}
                                className={`option-pill${isSel ? " active" : ""}`}
                                style={
                                  isSub
                                    ? { background: "var(--green-soft)", borderColor: "var(--green)", color: "var(--green)", opacity: 0.9 }
                                    : undefined
                                }
                                title={isSub ? "已交榜，無法取消分配" : isSel ? "撳此取消分配" : "撳此分配到該週"}
                              >
                                {isSub ? "✓ " : isSel ? "● " : "＋ "}
                                {c.name}
                                {kindFilter === "all" && c.kind === "rotating" ? "（輪）" : ""}
                              </button>
                            );
                          })}
                        </div>
                      )}
                    </td>
                    <td className="num">
                      <strong>{visibleAssignedCount}</strong> 榜
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      <div className="admin-row" style={{ marginTop: 14, marginBottom: 0 }}>
        <button type="button" className="btn" disabled={busy} onClick={() => void saveSchedule()}>
          {busy ? "儲存中…" : "💾 儲存全部未來排期"}
        </button>
        <Link href="/rotating" className="btn btn-secondary">查看輪流榜時間表 →</Link>
        <Link href="/submit" className="btn btn-ghost">查看榜主交榜頁 →</Link>
      </div>
    </section>
  );
}
