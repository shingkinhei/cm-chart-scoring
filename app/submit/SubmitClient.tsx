"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import type { Session } from "@supabase/supabase-js";
import { getSupabase } from "@/lib/supabase";
import {
  applyChartEntries, ensureWeek, normalizeName, validateRows, type SubmitRow,
} from "@/lib/chart-submit";

const ADMIN_EMAIL = "shingkinhei@gmail.com";
const MAX_ROWS = 20;

type Chart = { id: number; name: string; kind: string; active: boolean; year: number; owner_name: string | null };
type Week = { id: number; year: number; week: number };
type Artist = { id: number; name: string };
type Song = { id: number; title: string; normalized_title: string; primary_artist_id: number; collaborators: string | null; release_year: number | null };
type Row = { title: string; artist: string; collaborators: string; year: string };

const emptyRows = (): Row[] =>
  Array.from({ length: MAX_ROWS }, () => ({ title: "", artist: "", collaborators: "", year: "" }));

export default function SubmitClient() {
  const supabase = useMemo(() => getSupabase(), []);
  const [session, setSession] = useState<Session | null>(null);
  const [charts, setCharts] = useState<Chart[]>([]);
  const [weeks, setWeeks] = useState<Week[]>([]);
  const [artists, setArtists] = useState<Artist[]>([]);
  const [songs, setSongs] = useState<Song[]>([]);
  const [year, setYear] = useState<number | null>(null);
  const [week, setWeek] = useState<number>(1);
  const [chartId, setChartId] = useState<number | null>(null);
  const [ownerName, setOwnerName] = useState("");
  const [contact, setContact] = useState("");
  const [note, setNote] = useState("");
  const [rows, setRows] = useState<Row[]>(emptyRows());
  const [existing, setExisting] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [copyText, setCopyText] = useState<string | null>(null);

  const isAdmin = session?.user.email === ADMIN_EMAIL;
  const chart = charts.find((c) => c.id === chartId) ?? null;
  const yearOptions = useMemo(
    () => [...new Set([...weeks.map((w) => w.year), ...charts.map((c) => c.year)])].sort((a, b) => b - a),
    [weeks, charts],
  );
  const chartsInYear = charts.filter((c) => year === null || c.year === year);

  useEffect(() => {
    if (!supabase) return;
    supabase.auth.getSession().then(({ data }) => setSession(data.session));
    const { data: sub } = supabase.auth.onAuthStateChange((_e, next) => setSession(next));
    (async () => {
      const [chartsRes, weeksRes, artistsRes, songsRes] = await Promise.all([
        supabase.from("charts").select("id, name, kind, active, year, owner_name").order("name"),
        supabase.from("weeks").select("id, year, week").order("year", { ascending: false }).order("week", { ascending: false }).range(0, 9999),
        supabase.from("artists").select("id, name").order("name").range(0, 9999),
        supabase.from("songs").select("id, title, normalized_title, primary_artist_id, collaborators, release_year").order("title").range(0, 9999),
      ]);
      const loadedCharts = (chartsRes.data ?? []) as Chart[];
      const loadedWeeks = (weeksRes.data ?? []) as Week[];
      setCharts(loadedCharts);
      setWeeks(loadedWeeks);
      setArtists((artistsRes.data ?? []) as Artist[]);
      setSongs((songsRes.data ?? []) as Song[]);
      const latest = loadedWeeks[0];
      if (latest) { setYear(latest.year); setWeek(latest.week); }
      if (chartsRes.error) setError(`讀取榜單失敗：${chartsRes.error.message}`);
    })();
    return () => sub.subscription.unsubscribe();
  }, [supabase]);

  // Prefill existing entries for the chosen chart/week so owners can
  // amend instead of retyping; flag that a submission already exists.
  const loadExisting = useCallback(async () => {
    if (!supabase || chartId === null || year === null) return;
    const weekRow = weeks.find((w) => w.year === year && w.week === week);
    if (!weekRow) { setExisting(false); return; }
    const { data, error: err } = await supabase
      .from("chart_entries")
      .select("position, songs(title, collaborators, release_year, artists:primary_artist_id(name))")
      .eq("week_id", weekRow.id).eq("chart_id", chartId).order("position");
    if (err || !data || data.length === 0) { setExisting(false); return; }
    type Rec = { position: number; songs: { title: string; collaborators: string | null; release_year: number | null; artists: { name: string } | { name: string }[] | null } | null };
    const next = emptyRows();
    for (const e of data as unknown as Rec[]) {
      if (e.position >= 1 && e.position <= MAX_ROWS && e.songs) {
        const a = e.songs.artists;
        next[e.position - 1] = {
          title: e.songs.title,
          artist: Array.isArray(a) ? (a[0]?.name ?? "") : (a?.name ?? ""),
          collaborators: e.songs.collaborators ?? "",
          year: e.songs.release_year ? String(e.songs.release_year) : "",
        };
      }
    }
    setRows(next);
    setExisting(true);
  }, [supabase, chartId, year, week, weeks]);

  useEffect(() => { void loadExisting(); }, [loadExisting]);

  function updateRow(index: number, field: keyof Row, value: string) {
    setRows((prev) => {
      const next = prev.map((r, i) => (i === index ? { ...r, [field]: value } : r));
      if (field === "title" && !next[index].artist.trim()) {
        const matches = songs.filter((s) => s.normalized_title === normalizeName(value));
        if (matches.length === 1) {
          const artist = artists.find((a) => a.id === matches[0].primary_artist_id);
          if (artist) next[index].artist = artist.name;
          if (!next[index].collaborators && matches[0].collaborators) next[index].collaborators = matches[0].collaborators;
          if (!next[index].year && matches[0].release_year) next[index].year = String(matches[0].release_year);
        }
      }
      return next;
    });
  }

  function toSubmitRows(): SubmitRow[] {
    return rows.map((r, i) => ({
      position: i + 1,
      title: r.title.trim(),
      artist: r.artist.trim(),
      collaborators: r.collaborators.trim(),
      release_year: r.year.trim() ? Number(r.year) : null,
    }));
  }

  function plainText(submitRows: SubmitRow[]): string {
    const lines = submitRows.filter((r) => r.title).map((r) =>
      `${r.position}. ${r.title} - ${r.artist}${r.collaborators ? ` (feat. ${r.collaborators})` : ""}${r.release_year ? ` [${r.release_year}]` : ""}`);
    return `${chart?.name ?? ""} ${year} 年第 ${week} 週（榜主：${ownerName}）\n${lines.join("\n")}`;
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!supabase) return;
    if (!chart || year === null) { setError("請先揀年份、週數同會員榜。"); return; }
    if (!ownerName.trim()) { setError("請填榜主名稱，方便管理員核對。"); return; }
    const submitRows = toSubmitRows();
    const invalid = validateRows(submitRows);
    if (invalid) { setError(invalid); return; }
    const filled = submitRows.filter((r) => r.title);
    setBusy(true); setError(null); setMessage(null); setCopyText(null);
    try {
      if (isAdmin) {
        // Admin login: write straight to chart_entries, same as /admin.
        const weekId = await ensureWeek(supabase, year, week);
        const count = await applyChartEntries(supabase, weekId, chart.id, filled);
        setExisting(true);
        setMessage(`已直接入榜 ${count} 首（${chart.name} ${year} 年第 ${week} 週），聯榜分數已更新。`);
      } else {
        // Owner (no account needed): pending submission for admin review.
        const { error: err } = await supabase.from("chart_submissions").insert({
          chart_id: chart.id, year, week,
          owner_name: ownerName.trim(),
          contact: contact.trim() || null,
          note: note.trim() || null,
          entries: filled,
          status: "pending",
        });
        if (err) {
          setCopyText(plainText(submitRows));
          throw new Error(
            `提交失敗：${err.message}。如果係資料表未建立，請管理員先喺 Supabase SQL Editor 執行 supabase/chart-submissions.sql；你亦可複製下面文字交俾管理員。`,
          );
        }
        setMessage(`已提交 ${filled.length} 首（${chart.name} ${year} 年第 ${week} 週），等管理員審核後正式計分。唔使重複提交。`);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "提交失敗，請再試。");
    } finally {
      setBusy(false);
    }
  }

  if (!supabase) {
    return <div className="notice">未設定 Supabase 環境變數，交榜頁暫時用唔到。</div>;
  }

  return (
    <section className="admin-card">
      <h2>榜主交榜</h2>
      <p className="muted">
        揀你嘅會員榜同週數，填 Top 20 名次提交。
        {isAdmin
          ? "你已用管理員帳戶登入，提交會直接入榜計分。"
          : "唔使登入：提交後會等管理員審核，批准先正式計分。"}
        頭 10 位計 12–3 分，第 11 位打後不計分。
      </p>
      <form onSubmit={handleSubmit}>
        <div className="admin-row">
          <label>
            年份
            <select value={year ?? ""} onChange={(e) => { setYear(Number(e.target.value)); setChartId(null); }}>
              <option value="" disabled>— 揀年份 —</option>
              {yearOptions.map((y) => <option key={y} value={y}>{y} 年</option>)}
            </select>
          </label>
          <label>
            週數
            <input type="number" min={1} max={53} value={week}
              onChange={(e) => setWeek(Number(e.target.value))} required />
          </label>
          <label>
            會員榜
            <select value={chartId ?? ""} onChange={(e) => {
              const id = Number(e.target.value);
              setChartId(id);
              const c = charts.find((x) => x.id === id);
              if (c?.owner_name && !ownerName) setOwnerName(c.owner_name);
            }} required>
              <option value="" disabled>— 揀會員榜 —</option>
              {chartsInYear.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}{c.kind === "rotating" ? "（輪流榜）" : ""}{c.active ? "" : "（停用）"}
                </option>
              ))}
            </select>
          </label>
        </div>
        <div className="admin-row">
          <label>
            榜主名稱 *
            <input value={ownerName} onChange={(e) => setOwnerName(e.target.value)} required placeholder="論壇用戶名" />
          </label>
          <label>
            聯絡方法（可選）
            <input value={contact} onChange={(e) => setContact(e.target.value)} placeholder="電郵／論壇私訊" />
          </label>
          <label>
            備註（可選）
            <input value={note} onChange={(e) => setNote(e.target.value)} />
          </label>
        </div>
        {existing && (
          <p className="notice">呢週呢個榜已經有入榜紀錄（已預填）。再提交即係申請更正，管理員批准後會覆蓋舊名次。</p>
        )}
        <div style={{ overflowX: "auto" }}>
          <table className="chart admin-entries">
            <thead>
              <tr><th>名次</th><th>歌名</th><th>主唱歌手</th><th>合唱歌手（/ 分隔）</th><th>推出年份</th></tr>
            </thead>
            <tbody>
              {rows.map((row, i) => (
                <tr key={i} className={i < 10 ? "top10" : undefined}>
                  <td className="rank">{i + 1}</td>
                  <td><input list="submit-song-titles" value={row.title} onChange={(e) => updateRow(i, "title", e.target.value)} /></td>
                  <td><input list="submit-artist-names" value={row.artist} onChange={(e) => updateRow(i, "artist", e.target.value)} /></td>
                  <td><input list="submit-artist-names" value={row.collaborators} onChange={(e) => updateRow(i, "collaborators", e.target.value)} /></td>
                  <td><input type="number" min={1900} max={2100} style={{ width: 90 }} value={row.year} onChange={(e) => updateRow(i, "year", e.target.value)} placeholder={year ? String(year) : ""} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <datalist id="submit-song-titles">
          {[...new Set(songs.map((s) => s.title))].map((t) => <option key={t} value={t} />)}
        </datalist>
        <datalist id="submit-artist-names">
          {artists.map((a) => <option key={a.id} value={a.name} />)}
        </datalist>
        {error && <p className="admin-error">{error}</p>}
        {message && <p className="admin-success">{message}</p>}
        {copyText && <pre className="forum-unparsed">{copyText}</pre>}
        <div className="admin-row">
          <button type="submit" disabled={busy}>
            {busy ? "提交中…" : isAdmin ? "直接入榜" : "提交等審核"}
          </button>
          <button type="button" disabled={busy} onClick={() => { setRows(emptyRows()); setExisting(false); }}>
            清空名次
          </button>
        </div>
      </form>
    </section>
  );
}
