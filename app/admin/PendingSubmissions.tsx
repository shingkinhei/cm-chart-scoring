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

export default function PendingSubmissions({ supabase }: { supabase: SupabaseClient }) {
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
      // Table not created yet: stay quiet here, /submit explains the SQL.
      setItems([]);
      return;
    }
    setItems((data ?? []) as unknown as Submission[]);
  }, [supabase]);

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
    <section className="admin-card">
      <h2>榜主交榜審核（待審 {items.length}）</h2>
      <p className="muted">
        榜主經「交榜」頁提交嘅名次會先嚟呢度；批准先寫入入榜紀錄正式計分（覆蓋同週同榜舊名次）。
        如呢度一直空白但榜主話提交失敗，請先喺 Supabase SQL Editor 執行 supabase/chart-submissions.sql。
      </p>
      {error && <p className="admin-error">{error}</p>}
      {message && <p className="admin-success">{message}</p>}
      {items.length === 0 && <p className="muted">暫時冇待審提交。</p>}
      {items.map((item) => {
        const chartName = Array.isArray(item.charts) ? item.charts[0]?.name : item.charts?.name;
        return (
          <div key={item.id} style={{ borderTop: "1px solid var(--border)", padding: "12px 0" }}>
            <p style={{ margin: "0 0 6px" }}>
              <strong>{chartName ?? `榜 #${item.chart_id}`}</strong>
              {" "}{item.year} 年第 {item.week} 週 · 榜主 {item.owner_name}
              {item.contact ? ` · ${item.contact}` : ""}
              {" "}<span className="muted">{new Date(item.created_at).toLocaleString("zh-HK")}</span>
            </p>
            {item.note && <p className="muted" style={{ margin: "0 0 6px" }}>備註：{item.note}</p>}
            <ol style={{ margin: "6px 0", paddingLeft: 24 }}>
              {[...item.entries].sort((a, b) => a.position - b.position).map((r) => (
                <li key={r.position}>
                  {r.title} - {r.artist}
                  {r.collaborators ? ` (feat. ${r.collaborators})` : ""}
                  {r.release_year ? ` [${r.release_year}]` : ""}
                  {r.source === "non-plug" ? "（非派台／自薦）" : ""}
                </li>
              ))}
            </ol>
            <div className="admin-row">
              <button type="button" disabled={busyId !== null} onClick={() => void review(item, true)}>
                {busyId === item.id ? "處理中…" : "批准入榜"}
              </button>
              <button type="button" disabled={busyId !== null} onClick={() => void review(item, false)}>
                拒絕
              </button>
            </div>
          </div>
        );
      })}
    </section>
  );
}
