"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import type { Session } from "@supabase/supabase-js";
import { getSupabase } from "@/lib/supabase";
import {
  applyChartEntries, ensureWeek, normalizeName, validateRows, type SubmitRow,
} from "@/lib/chart-submit";

const ADMIN_EMAIL = "shingkinhei@gmail.com";
const MAX_ROWS = 20;
const RECENT_WEEKS = 8;

type Chart = { id: number; name: string; kind: string; active: boolean; year: number; owner_name: string | null };
type Week = { id: number; year: number; week: number; starts_on?: string | null };
type Artist = { id: number; name: string };
type Song = { id: number; title: string; normalized_title: string; primary_artist_id: number; collaborators: string | null; release_year: number | null };
// source: "candidate" = 派台候選歌曲下拉揀選；"custom" = 非派台／自薦歌曲自由填寫
type Row = { title: string; artist: string; collaborators: string; year: string; songId: number | null; source: "candidate" | "custom" | "" };

const emptyRow = (): Row => ({ title: "", artist: "", collaborators: "", year: "", songId: null, source: "" });
const emptyRows = (): Row[] => Array.from({ length: MAX_ROWS }, emptyRow);

function fmtDate(d: Date): string {
  return `${d.getFullYear()}年${d.getMonth() + 1}月${d.getDate()}日`;
}

/** Week period label: prefer weeks.starts_on (+6 days); else ISO-week Monday. */
function weekPeriodLabel(year: number | null, week: number, weeks: Week[]): string | null {
  if (year === null || !week) return null;
  const row = weeks.find((w) => w.year === year && w.week === week);
  if (row?.starts_on) {
    const start = new Date(`${row.starts_on}T00:00:00`);
    if (!Number.isNaN(start.getTime())) {
      const end = new Date(start); end.setDate(end.getDate() + 6);
      return `${year} 年第 ${week} 週（${fmtDate(start)} 至 ${fmtDate(end)}）`;
    }
  }
  // ISO week: Jan 4 is always in week 1; back up to that week's Monday.
  const jan4 = new Date(year, 0, 4);
  const monday = new Date(jan4);
  monday.setDate(jan4.getDate() - ((jan4.getDay() + 6) % 7) + (week - 1) * 7);
  const sunday = new Date(monday); sunday.setDate(sunday.getDate() + 6);
  return `${year} 年第 ${week} 週（約 ${fmtDate(monday)} 至 ${fmtDate(sunday)}）`;
}

export default function SubmitClient({
  initialYear, initialWeek, initialChartId,
}: {
  initialYear?: number; initialWeek?: number; initialChartId?: number;
} = {}) {
  const supabase = useMemo(() => getSupabase(), []);
  const [session, setSession] = useState<Session | null>(null);
  const [charts, setCharts] = useState<Chart[]>([]);
  const [weeks, setWeeks] = useState<Week[]>([]);
  const [artists, setArtists] = useState<Artist[]>([]);
  const [songs, setSongs] = useState<Song[]>([]);
  const [candidateIds, setCandidateIds] = useState<Set<number>>(new Set());
  const [candidateWeeks, setCandidateWeeks] = useState<string>("");
  const [year, setYear] = useState<number | null>(null);
  const [week, setWeek] = useState<number>(1);
  const [chartId, setChartId] = useState<number | null>(null);
  const [ownerName, setOwnerName] = useState("");
  const [contact, setContact] = useState("");
  const [note, setNote] = useState("");
  const [rows, setRows] = useState<Row[]>(emptyRows());
  const [existing, setExisting] = useState(false);
  const [showTop20, setShowTop20] = useState(false);
  const [search, setSearch] = useState("");
  const [sortBy, setSortBy] = useState<"title" | "artist">("title");
  const [scope, setScope] = useState<"recent" | "all">("recent");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [copyText, setCopyText] = useState<string | null>(null);

  const isAdmin = session?.user.email === ADMIN_EMAIL;
  const chart = charts.find((c) => c.id === chartId) ?? null;
  const yearOptions = useMemo(
    () => [...new Set([
      ...weeks.map((w) => w.year), ...charts.map((c) => c.year),
      ...(initialYear ? [initialYear] : []),
    ])].sort((a, b) => b - a),
    [weeks, charts, initialYear],
  );
  const chartsInYear = charts.filter((c) => year === null || c.year === year);
  const artistName = useCallback(
    (id: number) => artists.find((a) => a.id === id)?.name ?? "",
    [artists],
  );

  useEffect(() => {
    if (!supabase) return;
    supabase.auth.getSession().then(({ data }) => setSession(data.session));
    const { data: sub } = supabase.auth.onAuthStateChange((_e, next) => setSession(next));
    (async () => {
      const [chartsRes, weeksRes, artistsRes, songsRes] = await Promise.all([
        supabase.from("charts").select("id, name, kind, active, year, owner_name").order("name"),
        supabase.from("weeks").select("id, year, week, starts_on").order("year", { ascending: false }).order("week", { ascending: false }).range(0, 9999),
        supabase.from("artists").select("id, name").order("name").range(0, 9999),
        supabase.from("songs").select("id, title, normalized_title, primary_artist_id, collaborators, release_year").order("title").range(0, 9999),
      ]);
      let loadedWeeks = (weeksRes.data ?? []) as Week[];
      if (weeksRes.error) {
        // starts_on may not exist in older schema; retry without it.
        const retry = await supabase.from("weeks").select("id, year, week")
          .order("year", { ascending: false }).order("week", { ascending: false }).range(0, 9999);
        loadedWeeks = (retry.data ?? []) as Week[];
      }
      const loadedCharts = (chartsRes.data ?? []) as Chart[];
      setCharts(loadedCharts);
      if (initialChartId) {
        const c = loadedCharts.find((x) => x.id === initialChartId);
        if (c) {
          setChartId(c.id);
          if (c.owner_name) setOwnerName((prev) => prev || c.owner_name!);
          if (!initialYear) setYear(c.year);
        }
      }
      setWeeks(loadedWeeks);
      setArtists((artistsRes.data ?? []) as Artist[]);
      setSongs((songsRes.data ?? []) as Song[]);
      const latest = loadedWeeks[0];
      if (initialYear) setYear(initialYear);
      else if (latest && !initialChartId) setYear(latest.year);
      if (initialWeek) setWeek(initialWeek);
      else if (latest) setWeek(latest.week);
      if (chartsRes.error) setError(`讀取榜單失敗：${chartsRes.error.message}`);
    })();
    return () => sub.subscription.unsubscribe();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [supabase]);

  // Candidate songs: distinct songs charted in the selected week and the
  // previous RECENT_WEEKS-1 weeks (official-system style 候選歌曲).
  useEffect(() => {
    if (!supabase || year === null || weeks.length === 0) return;
    const eligible = weeks
      .filter((w) => w.year < year || (w.year === year && w.week <= week))
      .sort((a, b) => b.year - a.year || b.week - a.week)
      .slice(0, RECENT_WEEKS);
    const useWeeks = eligible.length > 0 ? eligible : weeks.slice(0, RECENT_WEEKS);
    setCandidateWeeks(
      useWeeks.length
        ? `${useWeeks[useWeeks.length - 1].year} 年第 ${useWeeks[useWeeks.length - 1].week} 週至 ${useWeeks[0].year} 年第 ${useWeeks[0].week} 週`
        : "",
    );
    let cancelled = false;
    (async () => {
      const ids = new Set<number>();
      for (let from = 0; ; from += 1000) {
        const { data, error: err } = await supabase
          .from("chart_entries").select("song_id")
          .in("week_id", useWeeks.map((w) => w.id))
          .range(from, from + 999);
        if (err || !data) break;
        for (const r of data as { song_id: number }[]) ids.add(r.song_id);
        if (data.length < 1000) break;
      }
      if (!cancelled) setCandidateIds(ids);
    })();
    return () => { cancelled = true; };
  }, [supabase, year, week, weeks]);

  const candidates = useMemo(() => {
    const pool = scope === "recent" ? songs.filter((s) => candidateIds.has(s.id)) : songs;
    const q = normalizeName(search);
    const filtered = q
      ? pool.filter((s) =>
          normalizeName(s.title).includes(q) ||
          normalizeName(artistName(s.primary_artist_id)).includes(q) ||
          normalizeName(s.collaborators ?? "").includes(q))
      : pool;
    return [...filtered].sort((a, b) =>
      sortBy === "title"
        ? a.title.localeCompare(b.title, "zh-Hant") || artistName(a.primary_artist_id).localeCompare(artistName(b.primary_artist_id), "zh-Hant")
        : artistName(a.primary_artist_id).localeCompare(artistName(b.primary_artist_id), "zh-Hant") || a.title.localeCompare(b.title, "zh-Hant"));
  }, [songs, candidateIds, scope, search, sortBy, artistName]);

  const chosenIds = useMemo(
    () => new Set(rows.map((r) => r.songId).filter((id): id is number => id !== null)),
    [rows],
  );

  // Prefill existing entries for the chosen chart/week so owners can
  // amend instead of retyping; flag that a submission already exists.
  const loadExisting = useCallback(async () => {
    if (!supabase || chartId === null || year === null) return;
    const weekRow = weeks.find((w) => w.year === year && w.week === week);
    if (!weekRow) { setExisting(false); return; }
    const { data, error: err } = await supabase
      .from("chart_entries")
      .select("position, song_id, songs(title, collaborators, release_year, artists:primary_artist_id(name))")
      .eq("week_id", weekRow.id).eq("chart_id", chartId).order("position");
    if (err || !data || data.length === 0) { setExisting(false); return; }
    type Rec = { position: number; song_id: number; songs: { title: string; collaborators: string | null; release_year: number | null; artists: { name: string } | { name: string }[] | null } | null };
    const next = emptyRows();
    let maxPos = 0;
    for (const e of data as unknown as Rec[]) {
      if (e.position >= 1 && e.position <= MAX_ROWS && e.songs) {
        const a = e.songs.artists;
        next[e.position - 1] = {
          title: e.songs.title,
          artist: Array.isArray(a) ? (a[0]?.name ?? "") : (a?.name ?? ""),
          collaborators: e.songs.collaborators ?? "",
          year: e.songs.release_year ? String(e.songs.release_year) : "",
          songId: e.song_id,
          source: "candidate",
        };
        maxPos = Math.max(maxPos, e.position);
      }
    }
    setRows(next);
    setExisting(true);
    if (maxPos > 10) setShowTop20(true);
  }, [supabase, chartId, year, week, weeks]);

  useEffect(() => { void loadExisting(); }, [loadExisting]);

  function selectCandidate(index: number, value: string) {
    setRows((prev) => prev.map((r, i) => {
      if (i !== index) return r;
      if (value === "") return emptyRow();
      if (value === "custom") return { ...emptyRow(), source: "custom" as const };
      const song = songs.find((s) => s.id === Number(value));
      if (!song) return r;
      return {
        title: song.title,
        artist: artistName(song.primary_artist_id),
        collaborators: song.collaborators ?? "",
        year: song.release_year ? String(song.release_year) : "",
        songId: song.id,
        source: "candidate" as const,
      };
    }));
  }

  function updateRow(index: number, field: "title" | "artist" | "collaborators" | "year", value: string) {
    setRows((prev) => prev.map((r, i) => (i === index ? { ...r, [field]: value } : r)));
  }

  function toSubmitRows(): SubmitRow[] {
    return rows.map((r, i) => ({
      position: i + 1,
      title: r.title.trim(),
      artist: r.artist.trim(),
      collaborators: r.collaborators.trim(),
      release_year: r.year.trim() ? Number(r.year) : null,
      song_id: r.songId,
      source: r.source === "custom" ? "non-plug" as const : "plug" as const,
    }));
  }

  function plainText(submitRows: SubmitRow[]): string {
    const lines = submitRows.filter((r) => r.title).map((r) =>
      `${r.position}. ${r.title} - ${r.artist}${r.collaborators ? ` (feat. ${r.collaborators})` : ""}${r.release_year ? ` [${r.release_year}]` : ""}${r.source === "non-plug" ? "（非派台／自薦）" : ""}`);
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
        const weekId = await ensureWeek(supabase, year, week);
        const count = await applyChartEntries(supabase, weekId, chart.id, filled);
        setExisting(true);
        setMessage(`已直接入榜 ${count} 首（${chart.name} ${year} 年第 ${week} 週），聯榜分數已更新。`);
      } else {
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

  const visibleCount = showTop20 ? MAX_ROWS : 10;
  const period = weekPeriodLabel(year, week, weeks);

  return (
    <section className="admin-card">
      <h2>榜主交榜</h2>
      <p className="muted">
        揀你嘅會員榜同週數，喺候選歌曲下拉揀名次；唔喺候選入面嘅歌揀「非派台／自薦歌曲」自行填寫。
        {isAdmin
          ? "你已用管理員帳戶登入，提交會直接入榜計分。"
          : "唔使登入：提交後會等管理員審核，批准先正式計分。"}
        頭 10 位計 12–3 分，第 11 位打後不計分。同一首歌唔可以重複揀。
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
        {period && <p className="notice">交榜週期：{period}</p>}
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
        <div className="admin-row" style={{ alignItems: "end" }}>
          <label>
            候選歌曲搜尋（歌名／歌手）
            <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="打字篩選下拉清單" />
          </label>
          <label>
            候選範圍
            <select value={scope} onChange={(e) => setScope(e.target.value as "recent" | "all")}>
              <option value="recent">近 {RECENT_WEEKS} 週入榜歌曲{candidateWeeks ? `（${candidateWeeks}）` : ""}</option>
              <option value="all">全部歌曲</option>
            </select>
          </label>
          <div>
            <span className="muted" style={{ display: "block", marginBottom: 4 }}>下拉排序</span>
            <button type="button" disabled={sortBy === "title"} onClick={() => setSortBy("title")}>按歌名</button>{" "}
            <button type="button" disabled={sortBy === "artist"} onClick={() => setSortBy("artist")}>按歌手</button>
          </div>
          <span className="muted">候選 {candidates.length} 首</span>
        </div>
        <div style={{ overflowX: "auto" }}>
          <table className="chart admin-entries">
            <thead>
              <tr><th>名次</th><th>候選歌曲／非派台自薦</th><th>歌名</th><th>主唱歌手</th><th>合唱歌手（/ 分隔）</th><th>推出年份</th></tr>
            </thead>
            <tbody>
              {rows.slice(0, visibleCount).map((row, i) => {
                const selectedSong = row.songId !== null ? songs.find((s) => s.id === row.songId) : undefined;
                const selectedInList = selectedSong ? candidates.some((s) => s.id === selectedSong.id) : false;
                return (
                  <tr key={i} className={i < 10 ? "top10" : undefined}>
                    <td className="rank">{i + 1}</td>
                    <td>
                      <select
                        aria-label={`第 ${i + 1} 位候選歌曲`}
                        value={row.source === "custom" ? "custom" : row.songId !== null ? String(row.songId) : ""}
                        onChange={(e) => selectCandidate(i, e.target.value)}
                        style={{ maxWidth: 320 }}
                      >
                        <option value="">— 揀候選歌曲 —</option>
                        <option value="custom">非派台／自薦歌曲（自行填寫）</option>
                        {selectedSong && !selectedInList && (
                          <option value={selectedSong.id}>
                            {selectedSong.title} - {artistName(selectedSong.primary_artist_id)}（已揀）
                          </option>
                        )}
                        {candidates.map((s) => {
                          const taken = chosenIds.has(s.id) && row.songId !== s.id;
                          return (
                            <option key={s.id} value={s.id} disabled={taken}>
                              {sortBy === "artist"
                                ? `${artistName(s.primary_artist_id)} - ${s.title}`
                                : `${s.title} - ${artistName(s.primary_artist_id)}`}
                              {s.collaborators ? ` (feat. ${s.collaborators})` : ""}
                              {taken ? "（已喺其他名次揀咗）" : ""}
                            </option>
                          );
                        })}
                      </select>
                    </td>
                    <td>
                      <input value={row.title} disabled={row.source === "candidate"}
                        onChange={(e) => updateRow(i, "title", e.target.value)}
                        placeholder={row.source === "custom" ? "自薦歌名" : ""} />
                    </td>
                    <td>
                      <input list="submit-artist-names" value={row.artist} disabled={row.source === "candidate"}
                        onChange={(e) => updateRow(i, "artist", e.target.value)}
                        placeholder={row.source === "custom" ? "主唱歌手" : ""} />
                    </td>
                    <td>
                      <input list="submit-artist-names" value={row.collaborators} disabled={row.source === "candidate"}
                        onChange={(e) => updateRow(i, "collaborators", e.target.value)} />
                    </td>
                    <td>
                      <input type="number" min={1900} max={2100} style={{ width: 90 }} value={row.year}
                        disabled={row.source === "candidate"}
                        onChange={(e) => updateRow(i, "year", e.target.value)}
                        placeholder={year ? String(year) : ""} />
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <datalist id="submit-artist-names">
          {artists.map((a) => <option key={a.id} value={a.name} />)}
        </datalist>
        <div className="admin-row">
          <button type="button" onClick={() => setShowTop20((v) => !v)}>
            {showTop20 ? "收起至 Top 10" : "展開 Top 20（第 11–20 位）"}
          </button>
          {!showTop20 && rows.slice(10).some((r) => r.title) && (
            <span className="muted">第 11–20 位已有填寫，收起咗都會一齊提交。</span>
          )}
        </div>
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
