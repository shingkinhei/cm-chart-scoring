"use client";

import { useEffect, useMemo, useState } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";

export type RosterChart = {
  id: number;
  name: string;
  owner_name: string | null;
  kind: "regular" | "rotating";
  active: boolean;
  year: number;
  form_active_date: string | null;
  to_active_date: string | null;
};

export type RosterYear = {
  year: number;
  starts_on: string | null;
  ends_on: string | null;
  label: string | null;
};

type RowDraft = {
  name: string;
  owner_name: string;
  kind: "regular" | "rotating";
  active: boolean;
  year: number;
  form_active_date: string;
  to_active_date: string;
};

function chartToDraft(c: RosterChart): RowDraft {
  return {
    name: c.name,
    owner_name: c.owner_name ?? "",
    kind: c.kind === "rotating" ? "rotating" : "regular",
    active: c.active,
    year: c.year,
    form_active_date: c.form_active_date ?? "",
    to_active_date: c.to_active_date ?? "",
  };
}

function isRowDirty(c: RosterChart, d?: RowDraft): boolean {
  if (!d) return false;
  return (
    d.name.trim() !== c.name ||
    d.owner_name.trim() !== (c.owner_name ?? "") ||
    d.kind !== c.kind ||
    d.active !== c.active ||
    d.year !== c.year ||
    d.form_active_date !== (c.form_active_date ?? "") ||
    d.to_active_date !== (c.to_active_date ?? "")
  );
}

export default function AnnualRosterManager({
  supabase,
  charts,
  years,
  defaultYear,
  onChanged,
}: {
  supabase: SupabaseClient;
  charts: RosterChart[];
  years: RosterYear[];
  defaultYear?: number;
  onChanged: () => Promise<void>;
}) {
  const allYears = useMemo(() => {
    const s = new Set<number>();
    for (const y of years) s.add(y.year);
    for (const c of charts) s.add(c.year);
    return [...s].sort((a, b) => b - a);
  }, [years, charts]);

  const [selectedYear, setSelectedYear] = useState<number>(
    () => defaultYear ?? allYears[0] ?? new Date().getFullYear(),
  );
  const [kindFilter, setKindFilter] = useState<"all" | "regular" | "rotating" | "inactive">("all");
  const [search, setSearch] = useState("");
  const [drafts, setDrafts] = useState<Record<number, RowDraft>>({});

  // Quick add new year
  const [newYearInput, setNewYearInput] = useState<string>(() =>
    String((allYears[0] ?? new Date().getFullYear()) + 1),
  );

  // Copy from another year
  const [copyFromYear, setCopyFromYear] = useState<number>(() => {
    const cur = defaultYear ?? allYears[0] ?? new Date().getFullYear();
    return allYears.find((y) => y < cur && charts.some((c) => c.year === y)) ?? allYears[0] ?? cur - 1;
  });

  // Add single chart form
  const [showAddForm, setShowAddForm] = useState(false);
  const [newName, setNewName] = useState("");
  const [newOwner, setNewOwner] = useState("");
  const [newKind, setNewKind] = useState<"regular" | "rotating">("regular");
  const [newFrom, setNewFrom] = useState(`${selectedYear}-01-01`);
  const [newTo, setNewTo] = useState(`${selectedYear}-12-31`);

  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Keep drafts synced with charts (preserve untouched edits? reset on fresh load)
  useEffect(() => {
    setDrafts(Object.fromEntries(charts.map((c) => [c.id, chartToDraft(c)])));
  }, [charts]);

  // Sync default dates & copy source when selectedYear changes
  useEffect(() => {
    setNewFrom(`${selectedYear}-01-01`);
    setNewTo(`${selectedYear}-12-31`);
    const prevYearWithCharts = allYears.find(
      (y) => y !== selectedYear && charts.some((c) => c.year === y && c.active),
    );
    if (prevYearWithCharts !== undefined) {
      setCopyFromYear(prevYearWithCharts);
    }
  }, [selectedYear, allYears, charts]);

  const yearCharts = useMemo(
    () =>
      charts
        .filter((c) => c.year === selectedYear)
        .sort(
          (a, b) =>
            (a.active === b.active ? 0 : a.active ? -1 : 1) ||
            (a.kind === b.kind ? 0 : a.kind === "regular" ? -1 : 1) ||
            a.name.localeCompare(b.name, "zh-Hant"),
        ),
    [charts, selectedYear],
  );

  const counts = useMemo(() => {
    const activeRegular = yearCharts.filter((c) => c.active && c.kind === "regular").length;
    const activeRotating = yearCharts.filter((c) => c.active && c.kind === "rotating").length;
    const inactive = yearCharts.filter((c) => !c.active).length;
    return {
      total: yearCharts.length,
      activeRegular,
      activeRotating,
      activeTotal: activeRegular + activeRotating,
      inactive,
    };
  }, [yearCharts]);

  const visibleCharts = useMemo(() => {
    const q = search.trim().toLowerCase();
    return yearCharts.filter((c) => {
      if (kindFilter === "regular" && !(c.active && c.kind === "regular")) return false;
      if (kindFilter === "rotating" && !(c.active && c.kind === "rotating")) return false;
      if (kindFilter === "inactive" && c.active) return false;
      if (q) {
        const hay = `${c.name} ${c.owner_name ?? ""}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [yearCharts, kindFilter, search]);

  const dirtyCharts = useMemo(
    () => yearCharts.filter((c) => isRowDirty(c, drafts[c.id])),
    [yearCharts, drafts],
  );

  const sourceYearOptions = useMemo(
    () =>
      allYears.filter(
        (y) => y !== selectedYear && charts.some((c) => c.year === y && c.active),
      ),
    [allYears, selectedYear, charts],
  );

  function updateDraft(id: number, patch: Partial<RowDraft>) {
    setDrafts((prev) => {
      const base = prev[id] ?? chartToDraft(charts.find((c) => c.id === id)!);
      return { ...prev, [id]: { ...base, ...patch } };
    });
  }

  async function ensureYear(y: number): Promise<string | null> {
    const { error: err } = await supabase.from("years").upsert(
      { year: y, starts_on: `${y}-01-01`, ends_on: `${y}-12-31`, label: String(y) },
      { onConflict: "year", ignoreDuplicates: true },
    );
    return err ? err.message : null;
  }

  async function handleCreateYear() {
    const y = Number(newYearInput);
    if (!Number.isInteger(y) || y < 2000 || y > 2100) {
      setError("請輸入有效年份（例如 2027）。");
      return;
    }
    setBusy(true);
    setError(null);
    setMessage(null);
    const err = await ensureYear(y);
    setBusy(false);
    if (err) {
      setError(`建立年份失敗：${err}`);
      return;
    }
    await onChanged();
    setSelectedYear(y);
    setNewYearInput(String(y + 1));
    setMessage(`已建立／切換至 ${y} 年，現可直接從過往年度複製名單或逐個新增榜主。`);
  }

  async function handleCopyFromYear() {
    if (!sourceYearOptions.includes(copyFromYear)) {
      setError("請選擇有生效榜單嘅來源年度。");
      return;
    }
    setBusy(true);
    setError(null);
    setMessage(null);
    try {
      const yErr = await ensureYear(selectedYear);
      if (yErr) throw new Error(`建立 ${selectedYear} 年失敗：${yErr}`);

      const [srcRes, pinRes] = await Promise.all([
        supabase
          .from("charts")
          .select("id, name, owner_name, kind, active")
          .eq("year", copyFromYear)
          .eq("active", true),
        supabase.from("chart_pins").select("chart_id, pin_code"),
      ]);
      if (srcRes.error) throw new Error(srcRes.error.message);
      const srcRows = (srcRes.data ?? []) as {
        id: number;
        name: string;
        owner_name: string | null;
        kind: "regular" | "rotating";
        active: boolean;
      }[];
      if (srcRows.length === 0) {
        throw new Error(`${copyFromYear} 年未有生效中嘅會員榜。`);
      }

      const existingNames = new Set(
        charts.filter((c) => c.year === selectedYear).map((c) => c.name.trim().toLowerCase()),
      );
      const toInsert = srcRows.filter((c) => !existingNames.has(c.name.trim().toLowerCase()));
      if (toInsert.length === 0) {
        setMessage(`${copyFromYear} 年所有生效會員榜都已經存在於 ${selectedYear} 年，無需重複複製。`);
        setBusy(false);
        return;
      }

      const { data: inserted, error: insErr } = await supabase
        .from("charts")
        .insert(
          toInsert.map((c) => ({
            name: c.name,
            owner_name: c.owner_name,
            kind: c.kind,
            active: true,
            year: selectedYear,
            form_active_date: `${selectedYear}-01-01`,
            to_active_date: `${selectedYear}-12-31`,
          })),
        )
        .select("id, name");
      if (insErr) throw new Error(`複製會員榜失敗：${insErr.message}`);

      // Carry over existing PINs from source year (overriding default 123456 trigger if customized)
      const pinByOldId = new Map(
        ((pinRes.data ?? []) as { chart_id: number; pin_code: string }[]).map((p) => [
          p.chart_id,
          p.pin_code,
        ]),
      );
      const oldIdByName = new Map(toInsert.map((c) => [c.name, c.id]));
      const carriedPins = ((inserted ?? []) as { id: number; name: string }[])
        .map((c) => {
          const oldId = oldIdByName.get(c.name);
          const pin = oldId !== undefined ? pinByOldId.get(oldId) : undefined;
          return pin ? { chart_id: c.id, pin_code: pin } : null;
        })
        .filter((x): x is { chart_id: number; pin_code: string } => x !== null);
      if (carriedPins.length > 0) {
        await supabase.from("chart_pins").upsert(carriedPins, { onConflict: "chart_id" });
      }

      await onChanged();
      setMessage(
        `已從 ${copyFromYear} 年複製 ${toInsert.length} 個會員榜至 ${selectedYear} 年${
          carriedPins.length > 0 ? `（連同 ${carriedPins.length} 個交榜 PIN 碼）` : ""
        }。你而家可以直接喺下表微調常規／輪流、榜主名或停用退出嘅榜單！`,
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "複製會員榜失敗。");
    } finally {
      setBusy(false);
    }
  }

  async function handleAddChart(e: React.FormEvent) {
    e.preventDefault();
    const cleanName = newName.trim();
    if (!cleanName) {
      setError("請輸入會員榜名稱。");
      return;
    }
    if (newFrom && newTo && newFrom > newTo) {
      setError("生效開始日期唔可以遲過結束日期。");
      return;
    }
    setBusy(true);
    setError(null);
    setMessage(null);
    try {
      const yErr = await ensureYear(selectedYear);
      if (yErr) throw new Error(`建立年份失敗：${yErr}`);
      const { error: insErr } = await supabase.from("charts").insert({
        name: cleanName,
        owner_name: newOwner.trim() || null,
        kind: newKind,
        active: true,
        year: selectedYear,
        form_active_date: newFrom || null,
        to_active_date: newTo || null,
      });
      if (insErr) {
        if (insErr.code === "23505" || /duplicate|unique/i.test(insErr.message)) {
          throw new Error(`${selectedYear} 年已經有「${cleanName}」，唔可以重複新增。`);
        }
        throw new Error(insErr.message);
      }
      setNewName("");
      setNewOwner("");
      setNewKind("regular");
      await onChanged();
      setMessage(`已新增 ${selectedYear} 年會員榜「${cleanName}」（預設交榜 PIN 為 123456）。`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "新增會員榜失敗。");
    } finally {
      setBusy(false);
    }
  }

  function validateDraft(d: RowDraft): string | null {
    if (!d.name.trim()) return "榜單名稱唔可以留空。";
    if (!Number.isInteger(d.year) || d.year < 2000 || d.year > 2100) return "年份格式唔正確。";
    if (d.form_active_date && d.to_active_date && d.form_active_date > d.to_active_date) {
      return `「${d.name}」生效開始日期唔可以遲過結束日期。`;
    }
    return null;
  }

  async function saveSingleRow(chart: RosterChart) {
    const d = drafts[chart.id];
    if (!d) return;
    const vErr = validateDraft(d);
    if (vErr) {
      setError(vErr);
      return;
    }
    setBusy(true);
    setError(null);
    setMessage(null);
    try {
      const yErr = await ensureYear(d.year);
      if (yErr) throw new Error(`建立年份失敗：${yErr}`);
      const { error: updErr } = await supabase
        .from("charts")
        .update({
          name: d.name.trim(),
          owner_name: d.owner_name.trim() || null,
          kind: d.kind,
          active: d.active,
          year: d.year,
          form_active_date: d.form_active_date || null,
          to_active_date: d.to_active_date || null,
        })
        .eq("id", chart.id);
      if (updErr) {
        if (updErr.code === "23505" || /duplicate|unique/i.test(updErr.message)) {
          throw new Error(`${d.year} 年已經有同名會員榜「${d.name.trim()}」。`);
        }
        throw new Error(updErr.message);
      }
      await onChanged();
      setMessage(`已更新「${d.name.trim()}」設定。`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "儲存失敗。");
    } finally {
      setBusy(false);
    }
  }

  async function saveAllDirty() {
    if (dirtyCharts.length === 0) return;
    for (const c of dirtyCharts) {
      const vErr = validateDraft(drafts[c.id]);
      if (vErr) {
        setError(vErr);
        return;
      }
    }
    setBusy(true);
    setError(null);
    setMessage(null);
    try {
      const targetYears = [...new Set(dirtyCharts.map((c) => drafts[c.id].year))];
      for (const y of targetYears) {
        const yErr = await ensureYear(y);
        if (yErr) throw new Error(`建立 ${y} 年失敗：${yErr}`);
      }
      for (const c of dirtyCharts) {
        const d = drafts[c.id];
        const { error: updErr } = await supabase
          .from("charts")
          .update({
            name: d.name.trim(),
            owner_name: d.owner_name.trim() || null,
            kind: d.kind,
            active: d.active,
            year: d.year,
            form_active_date: d.form_active_date || null,
            to_active_date: d.to_active_date || null,
          })
          .eq("id", c.id);
        if (updErr) {
          throw new Error(`更新「${d.name.trim()}」失敗：${updErr.message}`);
        }
      }
      const savedCount = dirtyCharts.length;
      await onChanged();
      setMessage(`已批次儲存 ${savedCount} 個會員榜變更！`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "批次儲存失敗。");
    } finally {
      setBusy(false);
    }
  }

  async function handleDeleteChart(chart: RosterChart) {
    setBusy(true);
    setError(null);
    setMessage(null);
    try {
      const [entriesRes, wcRes] = await Promise.all([
        supabase.from("chart_entries").select("id", { count: "exact", head: true }).eq("chart_id", chart.id),
        supabase.from("week_charts").select("week_id", { count: "exact", head: true }).eq("chart_id", chart.id),
      ]);
      const entryCnt = entriesRes.count ?? 0;
      const wcCnt = wcRes.count ?? 0;
      if (entryCnt > 0 || wcCnt > 0) {
        setBusy(false);
        setError(
          `「${chart.name}」已有歷史紀錄（${entryCnt} 筆入榜名次、${wcCnt} 週分配紀錄），為免影響統計唔可以直接刪除；請改按「已停用」停用此榜。`,
        );
        return;
      }
      if (
        typeof window !== "undefined" &&
        !window.confirm(`確定永久刪除 ${chart.year} 年會員榜「${chart.name}」？（此榜未有任何入榜或排期紀錄）`)
      ) {
        setBusy(false);
        return;
      }
      const { error: delErr } = await supabase.from("charts").delete().eq("id", chart.id);
      if (delErr) throw new Error(delErr.message);
      await onChanged();
      setMessage(`已刪除 ${chart.year} 年會員榜「${chart.name}」。`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "刪除失敗。");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="roster-manager">
      {/* Year Picker + Quick Create Year */}
      <div className="admin-row" style={{ justifyContent: "space-between", marginBottom: 12 }}>
        <div className="option-pills" role="tablist" aria-label="選擇榜主名單年度">
          {allYears.map((y) => {
            const cnt = charts.filter((c) => c.year === y && c.active).length;
            return (
              <button
                key={y}
                type="button"
                role="tab"
                aria-selected={selectedYear === y}
                className={`option-pill${selectedYear === y ? " active" : ""}`}
                onClick={() => {
                  setSelectedYear(y);
                  setError(null);
                  setMessage(null);
                }}
              >
                {y} 年（{cnt}）
              </button>
            );
          })}
        </div>

        <div style={{ display: "flex", gap: 6, alignItems: "center", flexWrap: "wrap" }}>
          <input
            type="number"
            aria-label="開新年度"
            value={newYearInput}
            onChange={(e) => setNewYearInput(e.target.value)}
            style={{ width: 90 }}
            placeholder="2027"
          />
          <button type="button" className="btn btn-secondary btn-sm" disabled={busy} onClick={handleCreateYear}>
            ＋ 開新年度
          </button>
        </div>
      </div>

      {/* Live Year Summary Strip */}
      <div
        className="admin-row"
        style={{
          padding: "10px 14px",
          background: "var(--surface-2)",
          border: "1px solid var(--border)",
          borderRadius: 10,
          marginBottom: 12,
          justifyContent: "space-between",
        }}
      >
        <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
          <strong>{selectedYear} 年名單：</strong>
          <span className="badge badge-gold">常規榜 {counts.activeRegular}</span>
          <span className="badge badge-green">輪流榜 {counts.activeRotating}</span>
          <span className="badge">生效合計 {counts.activeTotal}</span>
          {counts.inactive > 0 && <span className="badge badge-rose">已停用 {counts.inactive}</span>}
        </div>

        {/* One-click copy from another year */}
        {sourceYearOptions.length > 0 && (
          <div style={{ display: "flex", gap: 6, alignItems: "center", flexWrap: "wrap" }}>
            <select
              aria-label="複製來源年度"
              value={copyFromYear}
              onChange={(e) => setCopyFromYear(Number(e.target.value))}
              style={{ padding: "5px 8px", fontSize: "0.84rem" }}
            >
              {sourceYearOptions.map((y) => (
                <option key={y} value={y}>
                  從 {y} 年複製（{charts.filter((c) => c.year === y && c.active).length} 榜）
                </option>
              ))}
            </select>
            <button
              type="button"
              className="btn btn-sm"
              disabled={busy}
              onClick={handleCopyFromYear}
            >
              📋 複製名單到 {selectedYear} 年
            </button>
          </div>
        )}
      </div>

      {error && <p className="admin-error">{error}</p>}
      {message && <p className="admin-success">{message}</p>}

      {/* Action Bar: Add Chart Toggle + Filter + Search + Batch Save */}
      <div className="admin-row" style={{ justifyContent: "space-between", marginBottom: 10 }}>
        <div style={{ display: "flex", gap: 6, flexWrap: "wrap", alignItems: "center" }}>
          <button
            type="button"
            className={showAddForm ? "btn btn-secondary btn-sm" : "btn btn-sm"}
            onClick={() => setShowAddForm((v) => !v)}
          >
            {showAddForm ? "收起新增表單 ▴" : `＋ 新增 ${selectedYear} 年榜主`}
          </button>
          <div className="option-pills">
            <button
              type="button"
              className={`option-pill${kindFilter === "all" ? " active" : ""}`}
              onClick={() => setKindFilter("all")}
            >
              全部（{counts.total}）
            </button>
            <button
              type="button"
              className={`option-pill${kindFilter === "regular" ? " active" : ""}`}
              onClick={() => setKindFilter("regular")}
            >
              常規（{counts.activeRegular}）
            </button>
            <button
              type="button"
              className={`option-pill${kindFilter === "rotating" ? " active" : ""}`}
              onClick={() => setKindFilter("rotating")}
            >
              輪流（{counts.activeRotating}）
            </button>
            {counts.inactive > 0 && (
              <button
                type="button"
                className={`option-pill${kindFilter === "inactive" ? " active" : ""}`}
                onClick={() => setKindFilter("inactive")}
              >
                已停用（{counts.inactive}）
              </button>
            )}
          </div>
        </div>

        <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="搜尋榜名或榜主…"
            style={{ width: 170, padding: "6px 10px", fontSize: "0.86rem" }}
          />
          {dirtyCharts.length > 0 && (
            <>
              <button type="button" className="btn btn-sm" disabled={busy} onClick={saveAllDirty}>
                ✓ 批次儲存變更（{dirtyCharts.length}）
              </button>
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                disabled={busy}
                onClick={() => {
                  setDrafts(Object.fromEntries(charts.map((c) => [c.id, chartToDraft(c)])));
                  setError(null);
                }}
              >
                還原
              </button>
            </>
          )}
        </div>
      </div>

      {/* Collapsible Add New Chart Form */}
      {showAddForm && (
        <form
          onSubmit={handleAddChart}
          style={{
            padding: "12px 14px",
            background: "var(--surface-2)",
            border: "1px solid var(--border-strong)",
            borderRadius: 10,
            marginBottom: 14,
          }}
        >
          <div className="admin-row" style={{ marginBottom: 0 }}>
            <label>
              榜單名稱
              <input
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                placeholder="例如 SSN Chart"
                required
              />
            </label>
            <label>
              榜主名稱（可選）
              <input
                value={newOwner}
                onChange={(e) => setNewOwner(e.target.value)}
                placeholder="留空則以榜名計"
                style={{ width: 150 }}
              />
            </label>
            <label>
              類別
              <select
                value={newKind}
                onChange={(e) => setNewKind(e.target.value as "regular" | "rotating")}
              >
                <option value="regular">常規榜</option>
                <option value="rotating">輪流榜</option>
              </select>
            </label>
            <label>
              生效由
              <input type="date" value={newFrom} onChange={(e) => setNewFrom(e.target.value)} />
            </label>
            <label>
              生效至
              <input type="date" value={newTo} onChange={(e) => setNewTo(e.target.value)} />
            </label>
            <button type="submit" disabled={busy}>
              {busy ? "新增中…" : `＋ 加入 ${selectedYear} 年`}
            </button>
          </div>
        </form>
      )}

      {/* Editable Roster Table */}
      {yearCharts.length === 0 ? (
        <div className="notice">
          <p>
            {selectedYear} 年暫時未有會員榜。你可以按上方「📋 複製名單到 {selectedYear} 年」一次過沿用去年名單，再微調常規／輪流及增減榜主，或者按「＋ 新增 {selectedYear} 年榜主」逐個加入。
          </p>
        </div>
      ) : visibleCharts.length === 0 ? (
        <p className="muted">呢個篩選條件下暫無會員榜。</p>
      ) : (
        <div className="table-wrap">
          <table className="chart roster-table">
            <thead>
              <tr>
                <th>榜單名稱</th>
                <th>榜主名稱</th>
                <th>類別</th>
                <th>狀態</th>
                <th>年份</th>
                <th>生效由</th>
                <th>生效至</th>
                <th className="num">操作</th>
              </tr>
            </thead>
            <tbody>
              {visibleCharts.map((c) => {
                const d = drafts[c.id] ?? chartToDraft(c);
                const dirty = isRowDirty(c, d);
                return (
                  <tr key={c.id} className={dirty ? "top10" : undefined} style={!d.active ? { opacity: 0.65 } : undefined}>
                    <td>
                      <input
                        aria-label="榜單名稱"
                        value={d.name}
                        onChange={(e) => updateDraft(c.id, { name: e.target.value })}
                        style={{ minWidth: 170, width: "100%", padding: "6px 8px", fontSize: "0.86rem" }}
                      />
                    </td>
                    <td>
                      <input
                        aria-label="榜主名稱"
                        value={d.owner_name}
                        onChange={(e) => updateDraft(c.id, { owner_name: e.target.value })}
                        placeholder="留空用榜名"
                        style={{ minWidth: 115, width: "100%", padding: "6px 8px", fontSize: "0.86rem" }}
                      />
                    </td>
                    <td>
                      <select
                        aria-label="類別"
                        value={d.kind}
                        onChange={(e) => updateDraft(c.id, { kind: e.target.value as "regular" | "rotating" })}
                        style={{ padding: "6px 8px", fontSize: "0.85rem" }}
                      >
                        <option value="regular">常規榜</option>
                        <option value="rotating">輪流榜</option>
                      </select>
                    </td>
                    <td>
                      <button
                        type="button"
                        className={`btn btn-sm ${d.active ? "btn-secondary" : "btn-ghost"}`}
                        style={{
                          whiteSpace: "nowrap",
                          color: d.active ? "var(--green)" : "var(--accent-2)",
                          borderColor: d.active ? "rgba(60, 208, 137, 0.35)" : "rgba(242, 107, 122, 0.35)",
                        }}
                        onClick={() => updateDraft(c.id, { active: !d.active })}
                      >
                        {d.active ? "✓ 生效中" : "已停用"}
                      </button>
                    </td>
                    <td>
                      <input
                        type="number"
                        aria-label="年份"
                        value={d.year}
                        onChange={(e) => updateDraft(c.id, { year: Number(e.target.value) })}
                        style={{ width: 74, padding: "6px 6px", fontSize: "0.85rem" }}
                      />
                    </td>
                    <td>
                      <input
                        type="date"
                        aria-label="生效由"
                        value={d.form_active_date}
                        onChange={(e) => updateDraft(c.id, { form_active_date: e.target.value })}
                        style={{ padding: "5px 6px", fontSize: "0.82rem" }}
                      />
                    </td>
                    <td>
                      <input
                        type="date"
                        aria-label="生效至"
                        value={d.to_active_date}
                        onChange={(e) => updateDraft(c.id, { to_active_date: e.target.value })}
                        style={{ padding: "5px 6px", fontSize: "0.82rem" }}
                      />
                    </td>
                    <td className="num" style={{ whiteSpace: "nowrap" }}>
                      <div style={{ display: "inline-flex", gap: 4 }}>
                        <button
                          type="button"
                          className={dirty ? "btn btn-sm" : "btn btn-secondary btn-sm"}
                          disabled={busy || !dirty}
                          onClick={() => saveSingleRow(c)}
                        >
                          儲存
                        </button>
                        <button
                          type="button"
                          className="btn btn-ghost btn-sm"
                          disabled={busy}
                          title="只可刪除未有任何入榜或排期紀錄嘅榜單；已有紀錄請改為停用"
                          onClick={() => handleDeleteChart(c)}
                        >
                          刪除
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
