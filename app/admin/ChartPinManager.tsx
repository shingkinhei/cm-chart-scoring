"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";

type Chart = {
  id: number;
  name: string;
  kind: "regular" | "rotating";
  active: boolean;
  year: number;
};

function randomPin(): string {
  // 6-digit numeric PIN (100000-999999)
  const buf = new Uint32Array(1);
  if (typeof crypto !== "undefined" && crypto.getRandomValues) {
    crypto.getRandomValues(buf);
    return String(100000 + (buf[0] % 900000));
  }
  return String(Math.floor(100000 + Math.random() * 900000));
}

export default function ChartPinManager({
  supabase,
  charts,
}: {
  supabase: SupabaseClient;
  charts: Chart[];
}) {
  const chartYears = useMemo(
    () => [...new Set(charts.map((c) => c.year))].sort((a, b) => b - a),
    [charts],
  );
  const [filterYear, setFilterYear] = useState<number | "all">(chartYears[0] ?? "all");
  const [pins, setPins] = useState<Record<number, string>>({});
  const [drafts, setDrafts] = useState<Record<number, string>>({});
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (filterYear !== "all" && chartYears.length > 0 && !chartYears.includes(filterYear)) {
      setFilterYear(chartYears[0]);
    } else if (filterYear === "all" && chartYears.length > 0) {
      setFilterYear(chartYears[0]);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [chartYears.length]);

  const loadPins = useCallback(async () => {
    const { data, error: err } = await supabase.from("chart_pins").select("chart_id, pin_code");
    if (err) {
      setError(`讀取 PIN 碼失敗：${err.message}`);
      return;
    }
    const map: Record<number, string> = {};
    for (const r of (data ?? []) as { chart_id: number; pin_code: string }[]) {
      map[r.chart_id] = r.pin_code;
    }
    setPins(map);
    setDrafts(map);
  }, [supabase]);

  useEffect(() => {
    void loadPins();
  }, [loadPins]);

  const shownCharts = useMemo(
    () =>
      charts
        .filter((c) => filterYear === "all" || c.year === filterYear)
        .sort((a, b) => b.year - a.year || a.name.localeCompare(b.name, "zh-Hant")),
    [charts, filterYear],
  );

  const missingPinCharts = useMemo(
    () => shownCharts.filter((c) => c.active && !pins[c.id]),
    [shownCharts, pins],
  );

  async function savePin(chart: Chart, overridePin?: string) {
    const val = (overridePin ?? drafts[chart.id] ?? "").trim();
    if (val.length < 4 || val.length > 20) {
      setError(`「${chart.name}」嘅 PIN 碼長度必須係 4 至 20 個字元。`);
      return;
    }
    setBusy(true);
    setError(null);
    setMessage(null);
    const { error: err } = await supabase.from("chart_pins").upsert(
      { chart_id: chart.id, pin_code: val, updated_at: new Date().toISOString() },
      { onConflict: "chart_id" },
    );
    setBusy(false);
    if (err) {
      setError(`儲存「${chart.name}」PIN 碼失敗：${err.message}`);
      return;
    }
    setPins((prev) => ({ ...prev, [chart.id]: val }));
    setDrafts((prev) => ({ ...prev, [chart.id]: val }));
    setMessage(`已儲存「${chart.name}」交榜 PIN 碼。`);
  }

  async function generateAllMissing() {
    if (missingPinCharts.length === 0) return;
    setBusy(true);
    setError(null);
    setMessage(null);
    const rows = missingPinCharts.map((c) => ({
      chart_id: c.id,
      pin_code: randomPin(),
      updated_at: new Date().toISOString(),
    }));
    const { error: err } = await supabase.from("chart_pins").upsert(rows, { onConflict: "chart_id" });
    setBusy(false);
    if (err) {
      setError(`批量產生 PIN 碼失敗：${err.message}`);
      return;
    }
    await loadPins();
    setMessage(`已為 ${rows.length} 個未設定 PIN 碼嘅會員榜隨機產生 6 位數 PIN 碼！`);
  }

  async function copyPin(chart: Chart) {
    const code = pins[chart.id] ?? "123456";
    const text = `${chart.name}（${chart.year}）交榜 PIN 碼：${code}`;
    try {
      await navigator.clipboard.writeText(text);
      setMessage(`已複製：${text}`);
      setError(null);
    } catch {
      setError("複製失敗，請手動複製。");
    }
  }

  async function copyAllPins() {
    const lines = shownCharts.map((c) => `${c.name}（${c.year}）：${pins[c.id] ?? "123456"}`);
    if (lines.length === 0) {
      setError("目前未有會員榜可以複製。");
      return;
    }
    try {
      await navigator.clipboard.writeText(lines.join("\n"));
      setMessage(`已複製 ${lines.length} 個會員榜 PIN 碼清單到剪貼簿！`);
      setError(null);
    } catch {
      setError("複製失敗，請手動複製。");
    }
  }

  return (
    <section className="admin-card" id="admin-pins">
      <div className="panel-head" style={{ marginBottom: 10 }}>
        <div>
          <h2 style={{ margin: 0 }}>榜主交榜 PIN 碼管理</h2>
          <p className="panel-sub">
            所有會員榜預設交榜 PIN 碼為 <code>123456</code>（只限管理員檢視／修改，公眾無法讀取）。管理員可隨時逐個改密碼或隨機產生新 PIN 碼。
          </p>
        </div>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          {missingPinCharts.length > 0 && (
            <button
              type="button"
              className="btn btn-sm"
              disabled={busy}
              onClick={() => void generateAllMissing()}
            >
              🎲 為未設定榜一鍵產生隨機 PIN（{missingPinCharts.length}）
            </button>
          )}
          <button type="button" className="btn btn-secondary btn-sm" onClick={() => void copyAllPins()}>
            📋 複製全部 PIN 清單
          </button>
        </div>
      </div>

      <div className="option-pills" style={{ marginBottom: 12 }}>
        {chartYears.map((y) => (
          <button
            key={y}
            type="button"
            className={`option-pill${filterYear === y ? " active" : ""}`}
            onClick={() => setFilterYear(y)}
          >
            {y} 年
          </button>
        ))}
        <button
          type="button"
          className={`option-pill${filterYear === "all" ? " active" : ""}`}
          onClick={() => setFilterYear("all")}
        >
          全部年份
        </button>
      </div>

      {error && <p className="admin-error">{error}</p>}
      {message && <p className="admin-success">{message}</p>}

      {shownCharts.length === 0 ? (
        <p className="muted">呢個年度暫未有會員榜。</p>
      ) : (
        <ul className="admin-chart-list">
          {shownCharts.map((c) => {
            const savedPin = pins[c.id] ?? "123456";
            const draft = drafts[c.id] ?? savedPin;
            const isDefault = savedPin === "123456";
            return (
              <li key={c.id}>
                <span>
                  <strong>{c.name}</strong>{" "}
                  <span className="tag">{c.year}</span>{" "}
                  <span className="tag">{c.kind === "rotating" ? "輪流榜" : "常規榜"}</span>
                </span>
                <span className={isDefault ? "badge badge-gold" : "badge badge-green"}>
                  {isDefault ? "預設 123456" : "✓ 自訂 PIN"}
                </span>
                <div style={{ display: "flex", gap: 6, alignItems: "center", flexWrap: "wrap" }}>
                  <input
                    aria-label={`${c.name} PIN 碼`}
                    value={draft}
                    placeholder="預設 123456"
                    style={{ width: 138, fontFamily: "monospace" }}
                    onChange={(e) => setDrafts((prev) => ({ ...prev, [c.id]: e.target.value }))}
                  />
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm"
                    disabled={busy}
                    onClick={() => {
                      const next = randomPin();
                      setDrafts((prev) => ({ ...prev, [c.id]: next }));
                    }}
                  >
                    🎲 隨機
                  </button>
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    disabled={busy || !draft.trim()}
                    onClick={() => void savePin(c)}
                  >
                    儲存
                  </button>
                  {savedPin && (
                    <button
                      type="button"
                      className="btn btn-ghost btn-sm"
                      onClick={() => void copyPin(c)}
                    >
                      📋 複製
                    </button>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
