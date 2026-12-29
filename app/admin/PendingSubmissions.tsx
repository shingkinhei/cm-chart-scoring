"use client";

import { useCallback, useEffect, useState } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import { applyChartEntries, ensureWeek, type SubmitRow } from "@/lib/chart-submit";

type Submission = {
  id: number;
  chart_id: number;
  year: number;
  week: number;
  owner_name: string;
  contact: string | null;
  note: string | null;
  entries: SubmitRow[];
  status: string;
  created_at: string;
  charts: { name: string } | { name: string }[] | null;
};

export default function PendingSubmissions({
  supabase,
  onCountChange,
  onApproved,
}: {
  supabase: SupabaseClient;
  onCountChange?: (count: number) => void;
  onApproved?: () => Promise<void> | void;
}) {
  const [items, setItems] = useState<Submission[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [busyId, setBusyId] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  const load = useCallback(async () => {
    const { data, error: err } = await supabase
      .from("chart_submissions")
      .select("id, chart_id, year, week, owner_name, contact, note, entries, status, created_at, charts(name)")
      .eq("status", "pending")
      .order("created_at", { ascending: true });
    setLoaded(true);
    if (err) {
      setItems([]);
      onCountChange?.(0);
      return;
    }
    const list = (data ?? []) as unknown as Submission[];
    setItems(list);
    onCountChange?.(list.length);
  }, [supabase, onCountChange]);

  useEffect(() => { void load(); }, [load]);

  async function review(item: Submission, approve: boolean) {
    setBusyId(item.id); setError(null); setMessage(null);
    try {
      if (approve) {
        const weekId = await ensureWeek(supabase, item.year, item.week);
        const count = await applyChartEntries(supabase, weekId, item.chart_id, item.entries);
        const { error: err } = await supabase.from("chart_submissions")
          .update({ status: "approved", reviewed_at: new Date().toISOString() }).eq("id", item.id);
        if (err) throw new Error(err.message);
        setMessage(`已批准並入榜 ${count} 首。`);
        await onApproved?.();
      } else {
        const { error: err } = await supabase.from("chart_submissions")
          .update({ status: "rejected", reviewed_at: new Date().toISOString() }).eq("id", item.id);
        if (err) throw new Error(err.message);
        setMessage("已拒絕該提交。");
      }
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "審核失敗，請再試。");
    } finally {
      setBusyId(null);
    }
  }

  if (!loaded) return null;

  return (
    <section className="admin-card" id="admin-pending">
      <div className="panel-head" style={{ marginBottom: 8 }}>
        <div>
          <h2 style={{ margin: 0 }}>
            榜主交榜審核
            {" "}
            <span className={items.length > 0 ? "badge badge-rose" : "badge badge-green"}>
              待審 {items.length}
            </span>
          </h2>
          <p className="panel-sub">
            榜主經「交榜」頁提交嘅名次會先嚟呢度；批准後正式寫入並自動更新聯榜分數。
          </p>
        </div>
        <button type="button" className="btn btn-ghost btn-sm" onClick={() => void load()}>
          ↻ 重新整理
        </button>
      </div>
      {error && <p className="admin-error">{error}</p>}
      {message && <p className="admin-success">{message}</p>}
      {items.length === 0 && <p className="muted" style={{ marginBottom: 0 }}>目前冇待審提交。</p>}
      {items.map((item) => {
        const chartName = Array.isArray(item.charts) ? item.charts[0]?.name : item.charts?.name;
        return (
          <div key={item.id} style={{ borderTop: "1px solid var(--border)", padding: "14px 0" }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, flexWrap: "wrap", marginBottom: 8 }}>
              <div>
                <strong style={{ fontSize: "1rem" }}>{chartName ?? `榜 #${item.chart_id}`}</strong>
                {" "}
                <span className="badge badge-gold">{item.year} 年第 {item.week} 週</span>
                {" "}
                <span className="muted">榜主：{item.owner_name}{item.contact ? ` · ${item.contact}` : ""}</span>
              </div>
              <span className="muted" style={{ fontSize: "0.82rem" }}>
                {new Date(item.created_at).toLocaleString("zh-HK")}
              </span>
            </div>
            {item.note && <p className="muted" style={{ margin: "0 0 8px", fontSize: "0.88rem" }}>備註：{item.note}</p>}
            <ol style={{ margin: "8px 0 12px", paddingLeft: 24, columns: item.entries.length > 10 ? 2 : 1 }}>
              {[...item.entries].sort((a, b) => a.position - b.position).map((r) => (
                <li key={r.position} style={{ marginBottom: 2 }}>
                  <strong>{r.title}</strong> - {r.artist}
                  {r.collaborators ? ` (feat. ${r.collaborators})` : ""}
                  {r.release_year ? ` [${r.release_year}]` : ""}
                  {r.source === "non-plug" ? <span className="badge badge-sky" style={{ marginLeft: 4 }}>自薦</span> : ""}
                </li>
              ))}
            </ol>
            <div className="admin-row" style={{ margin: 0 }}>
              <button type="button" className="btn btn-sm" disabled={busyId !== null} onClick={() => void review(item, true)}>
                {busyId === item.id ? "處理中…" : "✓ 批准入榜"}
              </button>
              <button type="button" className="btn btn-danger btn-sm" disabled={busyId !== null} onClick={() => void review(item, false)}>
                ✕ 拒絕
              </button>
            </div>
          </div>
        );
      })}
    </section>
  );
}
