"use client";

import { useMemo, useState } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";

type Artist = { id: number; name: string };
type Song = {
  id: number; title: string; primary_artist_id: number;
  release_date?: string | null; release_year?: number | null;
};

export default function SongReleaseYear({
  supabase, artists, songs, years, onChanged,
}: {
  supabase: SupabaseClient;
  artists: Artist[];
  songs: Song[];
  years: number[];
  onChanged: () => Promise<void> | void;
}) {
  const [selected, setSelected] = useState<Set<number>>(new Set());
  const [assignYear, setAssignYear] = useState<number>(new Date().getFullYear());
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const artistName = useMemo(
    () => new Map(artists.map((a) => [a.id, a.name])),
    [artists],
  );
  // Missing = no release_year and no release_date to derive one from.
  const missing = useMemo(
    () => songs.filter((s) => !s.release_year && !s.release_date),
    [songs],
  );
  const yearOptions = useMemo(
    () => [...new Set([...years, assignYear, new Date().getFullYear()])].sort((a, b) => b - a),
    [years, assignYear],
  );

  function toggle(id: number) {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id); else next.add(id);
      return next;
    });
  }

  async function assign(ids: number[]) {
    if (!ids.length) return;
    if (!Number.isInteger(assignYear) || assignYear < 1900 || assignYear > 2100) {
      setError("推出年份要係 1900–2100 之間嘅整數。");
      return;
    }
    setBusy(true); setError(null); setMessage(null);
    const { error: err } = await supabase
      .from("songs")
      .update({ release_year: assignYear })
      .in("id", ids);
    setBusy(false);
    if (err) { setError(`指派推出年份失敗：${err.message}`); return; }
    setSelected(new Set());
    setMessage(`已將 ${ids.length} 首歌指派為 ${assignYear} 年推出。`);
    await onChanged();
  }

  return (
    <section className="admin-card">
      <h2>歌曲推出年份</h2>
      <p className="muted">
        未有推出年份（release_year）又冇派台日期嘅歌曲：{missing.length} 首。
        剔選後揀年份一次過指派；有派台日期嘅歌會自動同步年份。
      </p>
      {error && <p className="admin-error">{error}</p>}
      {message && <p className="admin-success">{message}</p>}
      {missing.length === 0 ? (
        <p className="muted">全部歌曲都已經有推出年份。</p>
      ) : (
        <>
          <div className="admin-row">
            <label>指派年份
              <select value={assignYear} onChange={(e) => setAssignYear(Number(e.target.value))}>
                {yearOptions.map((y) => <option key={y} value={y}>{y} 年</option>)}
              </select>
            </label>
            <label>自訂年份
              <input
                type="number" min={1900} max={2100} value={assignYear}
                onChange={(e) => setAssignYear(Number(e.target.value))}
                style={{ width: 100 }}
              />
            </label>
            <button
              type="button" disabled={busy || selected.size === 0}
              onClick={() => void assign([...selected])}
            >
              指派俾已剔選（{selected.size} 首）
            </button>
            <button
              type="button" disabled={busy}
              onClick={() => void assign(missing.map((s) => s.id))}
            >
              全部指派（{missing.length} 首）
            </button>
            <button
              type="button" disabled={busy}
              onClick={() => setSelected(
                selected.size === missing.length ? new Set() : new Set(missing.map((s) => s.id)),
              )}
            >
              {selected.size === missing.length ? "取消全選" : "全選"}
            </button>
          </div>
          <table className="chart">
            <thead><tr><th></th><th>歌曲</th><th>主唱</th></tr></thead>
            <tbody>
              {missing.map((s) => (
                <tr key={s.id}>
                  <td>
                    <input
                      type="checkbox" checked={selected.has(s.id)}
                      onChange={() => toggle(s.id)}
                      aria-label={`剔選 ${s.title}`}
                    />
                  </td>
                  <td className="song-title">{s.title}</td>
                  <td>{artistName.get(s.primary_artist_id) ?? "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </>
      )}
    </section>
  );
}
