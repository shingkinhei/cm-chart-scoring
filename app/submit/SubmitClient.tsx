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
  const [showPasteBox, setShowPasteBox] = useState(false);
  const [pasteInput, setPasteInput] = useState("");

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
  const artistNameMap = useMemo(() => new Map(artists.map((a) => [a.id, a.name])), [artists]);
  const artistName = useCallback(
    (id: number) => artistNameMap.get(id) ?? "",
    [artistNameMap],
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

  // Candidate songs: distinct songs charted in the selected week and previous RECENT_WEEKS-1 weeks.
  useEffect(() => {
    if (!supabase || year === null || weeks.length === 0) return;
    const eligible = weeks
      .filter((w) => w.year < year || (w.year === year && w.week <= week))
      .sort((a, b) => b.year - a.year || b.week - a.week)
      .slice(0, RECENT_WEEKS);
    const useWeeks = eligible.length > 0 ? eligible : weeks.slice(0, RECENT_WEEKS);
    setCandidateWeeks(
      useWeeks.length
        ? `${useWeeks[useWeeks.length - 1].year} W${useWeeks[useWeeks.length - 1].week} – ${useWeeks[0].year} W${useWeeks[0].week}`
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

  const chosenRankBySongId = useMemo(() => {
    const map = new Map<number, number>();
    rows.forEach((r, idx) => {
      if (r.songId !== null) map.set(r.songId, idx + 1);
    });
    return map;
  }, [rows]);

  // Prefill existing entries for chosen chart/week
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

  async function loadPreviousWeek() {
    if (!supabase || chartId === null || year === null) {
      setError("請先揀年份、週數同會員榜，先可以載入上週名次。");
      return;
    }
    setBusy(true); setError(null); setMessage(null);
    try {
      const targetKey = year * 100 + week;
      const prevCandidates = weeks
        .filter((w) => w.year * 100 + w.week < targetKey)
        .sort((a, b) => b.year - a.year || b.week - a.week)
        .slice(0, 6);
      let loaded: { position: number; song_id: number; songs: { title: string; collaborators: string | null; release_year: number | null; artists: { name: string } | { name: string }[] | null } | null }[] = [];
      let foundWeek: Week | null = null;
      for (const pw of prevCandidates) {
        const { data } = await supabase
          .from("chart_entries")
          .select("position, song_id, songs(title, collaborators, release_year, artists:primary_artist_id(name))")
          .eq("week_id", pw.id)
          .eq("chart_id", chartId)
          .order("position");
        if (data && data.length > 0) {
          loaded = data as unknown as typeof loaded;
          foundWeek = pw;
          break;
        }
      }
      if (!foundWeek || loaded.length === 0) {
        setError("呢個榜喺最近幾週未有上榜紀錄可以載入。");
        return;
      }
      const next = emptyRows();
      let maxPos = 0;
      for (const e of loaded) {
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
      if (maxPos > 10) setShowTop20(true);
      setMessage(`已載入 ${foundWeek.year} 年第 ${foundWeek.week} 週嘅 ${loaded.length} 首名次，請按本週情況微調！`);
    } finally {
      setBusy(false);
    }
  }

  function applyPastedText() {
    const lines = pasteInput
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);
    if (lines.length === 0) return;

    const next = emptyRows();
    let idx = 0;
    let matchedCount = 0;

    for (const rawLine of lines) {
      if (idx >= MAX_ROWS) break;
      const cleaned = rawLine.replace(/^(?:#?\d{1,2}\s*[.、)\]:：-]\s*|\[\d{1,2}\]\s*)/, "").trim();
      if (!cleaned) continue;
      const parts = cleaned.split(/\s*(?:—|–| - |－|\/)\s*/);
      const titlePart = (parts[0] ?? "").trim();
      const artistPart = (parts[1] ?? "").trim();
      if (!titlePart) continue;

      const match = songs.find(
        (s) =>
          normalizeName(s.title) === normalizeName(titlePart) &&
          (!artistPart || normalizeName(artistName(s.primary_artist_id)) === normalizeName(artistPart)),
      ) ?? songs.find((s) => normalizeName(s.title) === normalizeName(titlePart));

      if (match) {
        matchedCount += 1;
        next[idx] = {
          title: match.title,
          artist: artistName(match.primary_artist_id),
          collaborators: match.collaborators ?? "",
          year: match.release_year ? String(match.release_year) : "",
          songId: match.id,
          source: "candidate",
        };
      } else {
        next[idx] = {
          title: titlePart,
          artist: artistPart,
          collaborators: "",
          year: year ? String(year) : "",
          songId: null,
          source: "custom",
        };
      }
      idx += 1;
    }

    setRows(next);
    if (idx > 10) setShowTop20(true);
    setShowPasteBox(false);
    setPasteInput("");
    setMessage(`已解析並填入 ${idx} 首歌曲（其中 ${matchedCount} 首自動配對曲庫，其餘設為自薦填寫）。`);
    setError(null);
  }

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

  function quickAddSong(song: Song) {
    if (chosenRankBySongId.has(song.id)) return;
    const limit = showTop20 ? MAX_ROWS : 10;
    const emptyIdx = rows.findIndex((r, i) => i < limit && !r.title.trim() && r.source !== "custom");
    if (emptyIdx === -1) {
      if (!showTop20) {
        setShowTop20(true);
        const nextIdx = rows.findIndex((r, i) => i >= 10 && !r.title.trim());
        if (nextIdx !== -1) {
          selectCandidate(nextIdx, String(song.id));
          return;
        }
      }
      setError("所有名次都已經填滿，請先清空或調整某一位。");
      return;
    }
    setError(null);
    selectCandidate(emptyIdx, String(song.id));
  }

  function moveRow(index: number, dir: -1 | 1) {
    const target = index + dir;
    if (target < 0 || target >= MAX_ROWS) return;
    if (target >= 10 && !showTop20) setShowTop20(true);
    setRows((prev) => {
      const copy = [...prev];
      const tmp = copy[index];
      copy[index] = copy[target];
      copy[target] = tmp;
      return copy;
    });
  }

  function clearRow(index: number) {
    setRows((prev) => prev.map((r, i) => (i === index ? emptyRow() : r)));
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
    return `${chart?.name ?? "會員榜"} ${year ?? ""} 年第 ${week} 週${ownerName ? `（榜主：${ownerName}）` : ""}\n${lines.join("\n")}`;
  }

  async function copyPlainText() {
    const txt = plainText(toSubmitRows());
    try {
      await navigator.clipboard.writeText(txt);
      setMessage("已複製本週純文字榜單，可以直接貼上論壇或 Social Media！");
      setError(null);
    } catch {
      setCopyText(txt);
    }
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
  const top10Filled = rows.slice(0, 10).filter((r) => r.title.trim() && r.artist.trim()).length;
  const totalFilled = rows.filter((r) => r.title.trim()).length;

  return (
    <form onSubmit={handleSubmit}>
      {/* Step 1: Chart & Owner Info */}
      <section className="panel" style={{ marginBottom: 18 }}>
        <div className="panel-head">
          <div>
            <h2 className="panel-title">1. 榜單資料與交榜週期</h2>
            <p className="panel-sub">
              {isAdmin
                ? "管理員模式：提交後會直接入榜計分。"
                : "唔使登入：提交後由管理員審核批准即正式計分。"}
            </p>
          </div>
          <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
            <span className={top10Filled === 10 ? "badge badge-green" : "badge badge-gold"}>
              計分位：{top10Filled} / 10
            </span>
            {existing && <span className="badge badge-sky">已有紀錄（更正模式）</span>}
          </div>
        </div>

        <div className="admin-row" style={{ marginTop: 0 }}>
          <label>
            年份
            <select value={year ?? ""} onChange={(e) => { setYear(Number(e.target.value)); setChartId(null); }}>
              <option value="" disabled>— 揀年份 —</option>
              {yearOptions.map((y) => <option key={y} value={y}>{y} 年</option>)}
            </select>
          </label>
          <label>
            週數
            <input type="number" min={1} max={53} value={week} style={{ width: 92 }}
              onChange={(e) => setWeek(Number(e.target.value))} required />
          </label>
          <label style={{ minWidth: 210 }}>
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
            <input value={note} onChange={(e) => setNote(e.target.value)} placeholder="例如更正原因" />
          </label>
        </div>

        {period && (
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 10, marginTop: 8 }}>
            <span className="muted" style={{ fontSize: "0.88rem" }}>📅 交榜週期：{period}</span>
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
              <button type="button" className="btn btn-secondary btn-sm" disabled={busy || chartId === null} onClick={() => void loadPreviousWeek()}>
                📋 載入上週名次
              </button>
              <button type="button" className="btn btn-secondary btn-sm" onClick={() => setShowPasteBox((v) => !v)}>
                📝 {showPasteBox ? "收起文字匯入" : "貼上文字自動填入"}
              </button>
              <button type="button" className="btn btn-ghost btn-sm" disabled={totalFilled === 0} onClick={() => void copyPlainText()}>
                📄 複製純文字
              </button>
            </div>
          </div>
        )}

        {showPasteBox && (
          <div className="notice notice-info" style={{ marginTop: 12 }}>
            <p style={{ marginBottom: 8 }}>
              <strong>快速文字匯入：</strong>每行一首（格式如 <code>1. 歌名 - 歌手</code>），系統會自動比對曲庫並填入名次。
            </p>
            <textarea
              className="forum-textarea"
              rows={6}
              value={pasteInput}
              onChange={(e) => setPasteInput(e.target.value)}
              placeholder={"1. 歌名 - 歌手\n2. 歌名 - 歌手\n3. 歌名 - 歌手"}
            />
            <div className="admin-row" style={{ marginBottom: 0 }}>
              <button type="button" className="btn btn-sm" onClick={applyPastedText}>自動解析填入</button>
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => setShowPasteBox(false)}>取消</button>
            </div>
          </div>
        )}

        {existing && (
          <div className="notice notice-info" style={{ marginBottom: 0 }}>
            <p>呢週呢個榜已經有入榜紀錄（已預填）。再提交即申請更正，批准後會覆蓋舊名次。</p>
          </div>
        )}
      </section>

      {error && <p className="admin-error">{error}</p>}
      {message && <p className="admin-success">{message}</p>}
      {copyText && <pre className="forum-unparsed">{copyText}</pre>}

      {/* Step 2: 2-Column Rank Editor + Quick Candidate Picker */}
      <div className="submit-workspace">
        {/* Left: Rank Editor */}
        <section className="panel">
          <div className="panel-head">
            <div>
              <h2 className="panel-title">2. 排定每週名次（已填 {totalFilled} 首）</h2>
              <p className="panel-sub">撳右邊候選歌直接加入空位，或用 ↑ ↓ 箭咀快速調位</p>
            </div>
            <div style={{ display: "flex", gap: 6 }}>
              <button type="button" className="btn btn-secondary btn-sm" onClick={() => setShowTop20((v) => !v)}>
                {showTop20 ? "收起至 Top 10" : "展開 Top 20"}
              </button>
              <button
                type="button"
                className="btn btn-danger btn-sm"
                disabled={busy || totalFilled === 0}
                onClick={() => { setRows(emptyRows()); setExisting(false); }}
              >
                清空
              </button>
            </div>
          </div>

          <div className="progress-track" style={{ marginBottom: 14 }}>
            <div className="progress-fill" style={{ width: `${Math.round((top10Filled / 10) * 100)}%` }} />
          </div>

          <div className="submit-rank-list">
            {rows.slice(0, visibleCount).map((row, i) => {
              const pts = i < 10 ? 12 - i : 0;
              const isFilled = Boolean(row.title.trim());
              const selectedSong = row.songId !== null ? songs.find((s) => s.id === row.songId) : undefined;
              const selectedInList = selectedSong ? candidates.some((s) => s.id === selectedSong.id) : false;

              return (
                <div
                  key={i}
                  className={[
                    "submit-rank-row",
                    isFilled ? "filled" : "",
                    i === 0 ? "rank-top1" : "",
                  ].filter(Boolean).join(" ")}
                >
                  <div className="submit-rank-num">
                    <span className={`rank-pill ${i === 0 ? "rank-1" : i < 3 ? "rank-top3" : ""}`}>
                      {i + 1}
                    </span>
                    <span className={`submit-rank-pts${pts === 0 ? " zero" : ""}`}>
                      {pts > 0 ? `${pts}分` : "0分"}
                    </span>
                  </div>

                  <div className="submit-rank-main">
                    <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
                      <select
                        aria-label={`第 ${i + 1} 位候選歌曲`}
                        value={row.source === "custom" ? "custom" : row.songId !== null ? String(row.songId) : ""}
                        onChange={(e) => selectCandidate(i, e.target.value)}
                        style={{ flex: 1, minWidth: 190 }}
                      >
                        <option value="">— 揀候選歌曲（或喺右邊點選）—</option>
                        <option value="custom">✎ 非派台／自薦歌曲（自行填寫）</option>
                        {selectedSong && !selectedInList && (
                          <option value={selectedSong.id}>
                            {selectedSong.title} - {artistName(selectedSong.primary_artist_id)}（已揀）
                          </option>
                        )}
                        {candidates.map((s) => {
                          const takenRank = chosenRankBySongId.get(s.id);
                          const taken = takenRank !== undefined && row.songId !== s.id;
                          return (
                            <option key={s.id} value={s.id} disabled={taken}>
                              {sortBy === "artist"
                                ? `${artistName(s.primary_artist_id)} - ${s.title}`
                                : `${s.title} - ${artistName(s.primary_artist_id)}`}
                              {s.collaborators ? ` (feat. ${s.collaborators})` : ""}
                              {taken ? `（已排 #${takenRank}）` : ""}
                            </option>
                          );
                        })}
                      </select>
                      {row.source !== "custom" && row.title && (
                        <span className="muted" style={{ fontSize: "0.82rem" }}>
                          {row.artist}{row.collaborators ? ` feat. ${row.collaborators}` : ""}{row.year ? ` · ${row.year}` : ""}
                        </span>
                      )}
                    </div>

                    {row.source === "custom" && (
                      <div className="submit-custom-grid">
                        <input
                          value={row.title}
                          onChange={(e) => updateRow(i, "title", e.target.value)}
                          placeholder="自薦歌名 *"
                        />
                        <input
                          list="submit-artist-names"
                          value={row.artist}
                          onChange={(e) => updateRow(i, "artist", e.target.value)}
                          placeholder="主唱歌手 *"
                        />
                        <input
                          list="submit-artist-names"
                          value={row.collaborators}
                          onChange={(e) => updateRow(i, "collaborators", e.target.value)}
                          placeholder="合唱歌手（/ 分隔，可選）"
                        />
                        <input
                          type="number"
                          min={1900}
                          max={2100}
                          value={row.year}
                          onChange={(e) => updateRow(i, "year", e.target.value)}
                          placeholder={`推出年份（如 ${year ?? 2026}）`}
                        />
                      </div>
                    )}
                  </div>

                  <div className="submit-rank-controls">
                    <button
                      type="button"
                      className="btn btn-ghost btn-icon"
                      title="上移一位"
                      disabled={i === 0}
                      onClick={() => moveRow(i, -1)}
                    >
                      ↑
                    </button>
                    <button
                      type="button"
                      className="btn btn-ghost btn-icon"
                      title="下移一位"
                      disabled={i === visibleCount - 1}
                      onClick={() => moveRow(i, 1)}
                    >
                      ↓
                    </button>
                    <button
                      type="button"
                      className="btn btn-ghost btn-icon"
                      title="清除此名次"
                      disabled={!isFilled && row.source !== "custom"}
                      onClick={() => clearRow(i)}
                    >
                      ✕
                    </button>
                  </div>
                </div>
              );
            })}
          </div>

          <datalist id="submit-artist-names">
            {artists.map((a) => <option key={a.id} value={a.name} />)}
          </datalist>

          {!showTop20 && rows.slice(10).some((r) => r.title) && (
            <p className="muted" style={{ marginTop: 10, fontSize: "0.85rem" }}>
              提示：第 11–20 位已有填寫，收起咗都會一齊提交。
            </p>
          )}

          <div className="admin-row" style={{ marginTop: 18, marginBottom: 0 }}>
            <button type="submit" className="btn" disabled={busy}>
              {busy ? "提交中…" : isAdmin ? "✓ 直接入榜計分" : "✓ 提交榜單等審核"}
            </button>
            <button type="button" className="btn btn-secondary" disabled={totalFilled === 0} onClick={() => void copyPlainText()}>
              📄 複製純文字榜單
            </button>
          </div>
        </section>

        {/* Right: Quick Candidate Song Picker */}
        <aside className="panel candidate-panel">
          <div className="panel-head" style={{ marginBottom: 10 }}>
            <div>
              <h2 className="panel-title">快速點選候選歌曲</h2>
              <p className="panel-sub">共 {candidates.length} 首{scope === "recent" && candidateWeeks ? ` · ${candidateWeeks}` : ""}</p>
            </div>
          </div>

          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="🔍 搜尋歌名、主唱或合唱…"
            style={{ width: "100%", marginBottom: 10 }}
          />

          <div style={{ display: "flex", gap: 6, flexWrap: "wrap", justifyContent: "space-between", alignItems: "center" }}>
            <div className="option-pills">
              <button
                type="button"
                className={`option-pill${scope === "recent" ? " active" : ""}`}
                onClick={() => setScope("recent")}
              >
                近 {RECENT_WEEKS} 週
              </button>
              <button
                type="button"
                className={`option-pill${scope === "all" ? " active" : ""}`}
                onClick={() => setScope("all")}
              >
                全部曲庫
              </button>
            </div>
            <div className="option-pills">
              <button
                type="button"
                className={`option-pill${sortBy === "title" ? " active" : ""}`}
                onClick={() => setSortBy("title")}
              >
                歌名
              </button>
              <button
                type="button"
                className={`option-pill${sortBy === "artist" ? " active" : ""}`}
                onClick={() => setSortBy("artist")}
              >
                歌手
              </button>
            </div>
          </div>

          <div className="candidate-list">
            {candidates.slice(0, 120).map((s) => {
              const rank = chosenRankBySongId.get(s.id);
              return (
                <button
                  key={s.id}
                  type="button"
                  className={`candidate-item${rank !== undefined ? " picked" : ""}`}
                  disabled={rank !== undefined}
                  onClick={() => quickAddSong(s)}
                >
                  <div className="candidate-item-info">
                    <div className="candidate-item-title">{s.title}</div>
                    <div className="candidate-item-artist">
                      {artistName(s.primary_artist_id)}
                      {s.collaborators ? ` feat. ${s.collaborators}` : ""}
                      {s.release_year ? ` · ${s.release_year}` : ""}
                    </div>
                  </div>
                  {rank !== undefined ? (
                    <span className="badge badge-green">#{rank}</span>
                  ) : (
                    <span className="badge badge-gold">＋ 加入</span>
                  )}
                </button>
              );
            })}
            {candidates.length > 120 && (
              <p className="muted" style={{ textAlign: "center", fontSize: "0.8rem", margin: "8px 0" }}>
                只顯示頭 120 首，請輸入關鍵字收窄搜尋。
              </p>
            )}
            {candidates.length === 0 && (
              <p className="muted" style={{ textAlign: "center", fontSize: "0.86rem", margin: "16px 0" }}>
                搵唔到符合嘅候選歌，可於左邊揀「非派台／自薦歌曲」自由填寫。
              </p>
            )}
          </div>
        </aside>
      </div>
    </form>
  );
}
