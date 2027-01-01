"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import type { Session } from "@supabase/supabase-js";
import { collaboratorsInclude, getSupabase } from "@/lib/supabase";
import {
  applyChartEntries,
  ensureWeek,
  normalizeName,
  validateRows,
  type SubmitRow,
} from "@/lib/chart-submit";
import { compareEnThenStroke } from "@/lib/sort";
import { mergeCollaboratorStrings, parseCompoundArtist } from "@/lib/artist-split";

const ADMIN_EMAIL = "shingkinhei@gmail.com";
const MAX_ROWS = 20;
const RECENT_WEEKS = 8;

type Chart = {
  id: number;
  name: string;
  kind: string;
  active: boolean;
  year: number;
  owner_name: string | null;
};
type Week = { id: number; year: number; week: number; starts_on?: string | null };
type Artist = { id: number; name: string };
type Song = {
  id: number;
  title: string;
  normalized_title: string;
  primary_artist_id: number;
  collaborators: string | null;
  release_year: number | null;
  release_date?: string | null;
};
type SongArtistLink = { song_id: number; artist_id: number; role: string };

type Row = {
  title: string;
  artist: string;
  collaborators: string;
  year: string;
  songId: number | null;
  source: "candidate" | "custom" | "";
};

const emptyRow = (): Row => ({
  title: "",
  artist: "",
  collaborators: "",
  year: "",
  songId: null,
  source: "",
});
const emptyRows = (): Row[] => Array.from({ length: MAX_ROWS }, emptyRow);

function fmtDate(d: Date): string {
  return `${d.getFullYear()}年${d.getMonth() + 1}月${d.getDate()}日`;
}

function weekPeriodLabel(year: number | null, week: number, weeks: Week[]): string | null {
  if (year === null || !week) return null;
  const row = weeks.find((w) => w.year === year && w.week === week);
  if (row?.starts_on) {
    const start = new Date(`${row.starts_on}T00:00:00`);
    if (!Number.isNaN(start.getTime())) {
      const end = new Date(start);
      end.setDate(end.getDate() + 6);
      return `${year} 年第 ${week} 週（${fmtDate(start)} 至 ${fmtDate(end)}）`;
    }
  }
  const jan4 = new Date(year, 0, 4);
  const monday = new Date(jan4);
  monday.setDate(jan4.getDate() - ((jan4.getDay() + 6) % 7) + (week - 1) * 7);
  const sunday = new Date(monday);
  sunday.setDate(sunday.getDate() + 6);
  return `${year} 年第 ${week} 週（約 ${fmtDate(monday)} 至 ${fmtDate(sunday)}）`;
}

function releaseYearOfSong(s: Song): number | null {
  if (s.release_year) return s.release_year;
  if (s.release_date) {
    const y = Number(s.release_date.slice(0, 4));
    if (Number.isInteger(y)) return y;
  }
  return null;
}

export default function SubmitClient({
  initialYear,
  initialWeek,
  initialChartId,
}: {
  initialYear?: number;
  initialWeek?: number;
  initialChartId?: number;
} = {}) {
  const supabase = useMemo(() => getSupabase(), []);
  const [session, setSession] = useState<Session | null>(null);
  const [charts, setCharts] = useState<Chart[]>([]);
  const [weeks, setWeeks] = useState<Week[]>([]);
  const [artists, setArtists] = useState<Artist[]>([]);
  const [songs, setSongs] = useState<Song[]>([]);
  const [songLinks, setSongLinks] = useState<SongArtistLink[]>([]);
  const [candidateIds, setCandidateIds] = useState<Set<number>>(new Set());
  const [candidateWeeks, setCandidateWeeks] = useState<string>("");

  // Wizard state
  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [submittedDone, setSubmittedDone] = useState(false);

  // Step 1 fields
  const [year, setYear] = useState<number | null>(null);
  const [week, setWeek] = useState<number>(1);
  const [chartId, setChartId] = useState<number | null>(null);
  const [pin, setPin] = useState("");
  const [showPin, setShowPin] = useState(false);

  // Step 2 fields
  const [rows, setRows] = useState<Row[]>(emptyRows());
  const [existing, setExisting] = useState(false);
  const [showTop20, setShowTop20] = useState(false);
  const [activeSlot, setActiveSlot] = useState<number>(0);
  const [mobilePickerOpen, setMobilePickerOpen] = useState(false);
  const [pickerMode, setPickerMode] = useState<"library" | "custom">("library");

  // Unified Picker Filters
  const [scope, setScope] = useState<"recent" | "all">("recent");
  const [search, setSearch] = useState("");
  const [pickerYear, setPickerYear] = useState<number | "all">("all");
  const [pickerArtistId, setPickerArtistId] = useState<number | null>(null);
  const [sortBy, setSortBy] = useState<"artist" | "title">("artist");

  // Custom song form inside picker
  const [customTitle, setCustomTitle] = useState("");
  const [customArtist, setCustomArtist] = useState("");
  const [customCollab, setCustomCollab] = useState("");
  const [customYear, setCustomYear] = useState("");

  // Paste box
  const [showPasteBox, setShowPasteBox] = useState(false);
  const [pasteInput, setPasteInput] = useState("");

  // Step 3 optional fields
  const [contact, setContact] = useState("");
  const [note, setNote] = useState("");

  // Feedback
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [copyText, setCopyText] = useState<string | null>(null);

  const isAdmin = session?.user.email === ADMIN_EMAIL;
  const chart = charts.find((c) => c.id === chartId) ?? null;

  const yearOptions = useMemo(
    () =>
      [
        ...new Set([
          ...weeks.map((w) => w.year),
          ...charts.map((c) => c.year),
          ...(initialYear ? [initialYear] : []),
        ]),
      ].sort((a, b) => b - a),
    [weeks, charts, initialYear],
  );

  const chartsInYear = useMemo(
    () =>
      charts
        .filter((c) => year === null || c.year === year)
        .sort((a, b) => Number(b.active) - Number(a.active) || a.name.localeCompare(b.name, "zh-Hant")),
    [charts, year],
  );

  const sortedArtists = useMemo(
    () => [...artists].sort((a, b) => compareEnThenStroke(a.name, b.name)),
    [artists],
  );
  const artistNameMap = useMemo(() => new Map(artists.map((a) => [a.id, a.name])), [artists]);
  const artistName = useCallback((id: number) => artistNameMap.get(id) ?? "", [artistNameMap]);

  const featuredArtistsBySong = useMemo(() => {
    const map = new Map<number, Set<number>>();
    for (const l of songLinks) {
      if (l.role === "primary") continue;
      let set = map.get(l.song_id);
      if (!set) {
        set = new Set();
        map.set(l.song_id, set);
      }
      set.add(l.artist_id);
    }
    return map;
  }, [songLinks]);

  const songHasArtist = useCallback(
    (song: Song, artistId: number): boolean => {
      if (song.primary_artist_id === artistId) return true;
      if (featuredArtistsBySong.get(song.id)?.has(artistId)) return true;
      const targetName = artistNameMap.get(artistId);
      if (targetName && collaboratorsInclude(song.collaborators, targetName)) return true;
      return false;
    },
    [featuredArtistsBySong, artistNameMap],
  );

  const songReleaseYears = useMemo(() => {
    const set = new Set<number>();
    for (const s of songs) {
      const y = releaseYearOfSong(s);
      if (y !== null) set.add(y);
    }
    if (year !== null) set.add(year);
    return [...set].sort((a, b) => b - a);
  }, [songs, year]);

  // Initial data load
  useEffect(() => {
    if (!supabase) return;
    supabase.auth.getSession().then(({ data }) => setSession(data.session));
    const { data: sub } = supabase.auth.onAuthStateChange((_e, next) => setSession(next));

    async function fetchAll<T>(
      query: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: { message: string } | null }>,
    ): Promise<{ rows: T[]; error?: string }> {
      const out: T[] = [];
      for (let from = 0; ; from += 1000) {
        const { data, error: err } = await query(from, from + 999);
        if (err) return { rows: out, error: err.message };
        out.push(...(data ?? []));
        if (!data || data.length < 1000) break;
      }
      return { rows: out };
    }

    (async () => {
      const [chartsRes, weeksRes, artistsRes, songsRes, linksRes] = await Promise.all([
        supabase.from("charts").select("id, name, kind, active, year, owner_name").order("name"),
        fetchAll<Week>((f, t) =>
          supabase
            .from("weeks")
            .select("id, year, week, starts_on")
            .order("year", { ascending: false })
            .order("week", { ascending: false })
            .range(f, t),
        ),
        fetchAll<Artist>((f, t) => supabase.from("artists").select("id, name").order("id").range(f, t)),
        fetchAll<Song>((f, t) =>
          supabase
            .from("songs")
            .select("id, title, normalized_title, primary_artist_id, collaborators, release_year, release_date")
            .order("id")
            .range(f, t),
        ),
        fetchAll<SongArtistLink>((f, t) =>
          supabase.from("song_artists").select("song_id, artist_id, role").order("song_id").range(f, t),
        ),
      ]);
      let loadedWeeks = weeksRes.rows;
      if (weeksRes.error) {
        const retry = await fetchAll<Week>((f, t) =>
          supabase
            .from("weeks")
            .select("id, year, week")
            .order("year", { ascending: false })
            .order("week", { ascending: false })
            .range(f, t),
        );
        loadedWeeks = retry.rows;
      }
      const loadedCharts = (chartsRes.data ?? []) as Chart[];
      setCharts(loadedCharts);
      if (initialChartId) {
        const c = loadedCharts.find((x) => x.id === initialChartId);
        if (c) {
          setChartId(c.id);
          if (!initialYear) setYear(c.year);
        }
      }
      setWeeks(loadedWeeks);
      setArtists(artistsRes.rows);
      setSongs(songsRes.rows);
      if (!linksRes.error) setSongLinks(linksRes.rows);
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

  // Recent 8-week candidate pool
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
          .from("chart_entries")
          .select("song_id")
          .in(
            "week_id",
            useWeeks.map((w) => w.id),
          )
          .range(from, from + 999);
        if (err || !data) break;
        for (const r of data as { song_id: number }[]) ids.add(r.song_id);
        if (data.length < 1000) break;
      }
      if (!cancelled) setCandidateIds(ids);
    })();
    return () => {
      cancelled = true;
    };
  }, [supabase, year, week, weeks]);

  const getPoolForYear = useCallback(
    (yearFilter: number | "all", forceAll = false): Song[] => {
      const useRecent = scope === "recent" && !forceAll && (yearFilter === "all" || yearFilter === year);
      let base = useRecent ? songs.filter((s) => candidateIds.has(s.id)) : songs;
      if (yearFilter !== "all") {
        base = base.filter((s) => releaseYearOfSong(s) === yearFilter);
        if (base.length === 0 && useRecent) {
          base = songs.filter((s) => releaseYearOfSong(s) === yearFilter);
        }
      }
      return base;
    },
    [songs, candidateIds, scope, year],
  );

  const pickerArtists = useMemo(() => {
    const pool = getPoolForYear(pickerYear);
    const counts = new Map<number, number>();
    for (const s of pool) {
      counts.set(s.primary_artist_id, (counts.get(s.primary_artist_id) ?? 0) + 1);
      for (const fid of featuredArtistsBySong.get(s.id) ?? []) {
        if (fid !== s.primary_artist_id) {
          counts.set(fid, (counts.get(fid) ?? 0) + 1);
        }
      }
    }
    return [...counts.entries()]
      .map(([id, count]) => ({ id, name: artistName(id), count }))
      .filter((a) => a.name)
      .sort((a, b) => compareEnThenStroke(a.name, b.name));
  }, [getPoolForYear, featuredArtistsBySong, artistName, pickerYear]);

  const candidates = useMemo(() => {
    const q = normalizeName(search);
    // When searching text or filtering by an explicit artist, search across all songs in that release year so nothing is hidden
    let pool = getPoolForYear(pickerYear, pickerArtistId !== null || q.length > 0);
    if (pickerArtistId !== null) {
      pool = pool.filter((s) => songHasArtist(s, pickerArtistId));
    }
    if (q) {
      pool = pool.filter(
        (s) =>
          normalizeName(s.title).includes(q) ||
          normalizeName(artistName(s.primary_artist_id)).includes(q) ||
          normalizeName(s.collaborators ?? "").includes(q),
      );
    }
    return [...pool].sort((a, b) => {
      if (pickerArtistId === null && sortBy === "artist") {
        return (
          compareEnThenStroke(artistName(a.primary_artist_id), artistName(b.primary_artist_id)) ||
          compareEnThenStroke(a.title, b.title)
        );
      }
      return (
        compareEnThenStroke(a.title, b.title) ||
        compareEnThenStroke(artistName(a.primary_artist_id), artistName(b.primary_artist_id))
      );
    });
  }, [getPoolForYear, pickerYear, pickerArtistId, search, songHasArtist, sortBy, artistName]);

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
    if (!weekRow) {
      setExisting(false);
      return;
    }
    const { data, error: err } = await supabase
      .from("chart_entries")
      .select("position, song_id, songs(title, primary_artist_id, collaborators, release_year, release_date, artists:primary_artist_id(name))")
      .eq("week_id", weekRow.id)
      .eq("chart_id", chartId)
      .order("position");
    if (err || !data || data.length === 0) {
      setExisting(false);
      return;
    }
    type Rec = {
      position: number;
      song_id: number;
      songs: {
        title: string;
        collaborators: string | null;
        release_year: number | null;
        release_date?: string | null;
        artists: { name: string } | { name: string }[] | null;
      } | null;
    };
    const next = emptyRows();
    let maxPos = 0;
    for (const e of data as unknown as Rec[]) {
      if (e.position >= 1 && e.position <= MAX_ROWS && e.songs) {
        const a = e.songs.artists;
        const ry = e.songs.release_year ?? (e.songs.release_date ? Number(e.songs.release_date.slice(0, 4)) : null);
        next[e.position - 1] = {
          title: e.songs.title,
          artist: Array.isArray(a) ? (a[0]?.name ?? "") : (a?.name ?? ""),
          collaborators: e.songs.collaborators ?? "",
          year: ry ? String(ry) : "",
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

  useEffect(() => {
    void loadExisting();
  }, [loadExisting]);

  async function loadPreviousWeek() {
    if (!supabase || chartId === null || year === null) {
      setError("請先揀年份、週數同會員榜。");
      return;
    }
    setBusy(true);
    setError(null);
    setMessage(null);
    try {
      const targetKey = year * 100 + week;
      const prevCandidates = weeks
        .filter((w) => w.year * 100 + w.week < targetKey)
        .sort((a, b) => b.year - a.year || b.week - a.week)
        .slice(0, 6);
      type Rec = {
        position: number;
        song_id: number;
        songs: {
          title: string;
          collaborators: string | null;
          release_year: number | null;
          release_date?: string | null;
          artists: { name: string } | { name: string }[] | null;
        } | null;
      };
      let loaded: Rec[] = [];
      let foundWeek: Week | null = null;
      for (const pw of prevCandidates) {
        const { data } = await supabase
          .from("chart_entries")
          .select("position, song_id, songs(title, collaborators, release_year, release_date, artists:primary_artist_id(name))")
          .eq("week_id", pw.id)
          .eq("chart_id", chartId)
          .order("position");
        if (data && data.length > 0) {
          loaded = data as unknown as Rec[];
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
          const ry = e.songs.release_year ?? (e.songs.release_date ? Number(e.songs.release_date.slice(0, 4)) : null);
          next[e.position - 1] = {
            title: e.songs.title,
            artist: Array.isArray(a) ? (a[0]?.name ?? "") : (a?.name ?? ""),
            collaborators: e.songs.collaborators ?? "",
            year: ry ? String(ry) : "",
            songId: e.song_id,
            source: "candidate",
          };
          maxPos = Math.max(maxPos, e.position);
        }
      }
      setRows(next);
      if (maxPos > 10) setShowTop20(true);
      setMessage(`已載入 ${foundWeek.year} 年第 ${foundWeek.week} 週嘅 ${loaded.length} 首名次，可直接微調升降或更換歌曲！`);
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

      const match =
        songs.find(
          (s) =>
            normalizeName(s.title) === normalizeName(titlePart) &&
            (!artistPart || normalizeName(artistName(s.primary_artist_id)) === normalizeName(artistPart)),
        ) ?? songs.find((s) => normalizeName(s.title) === normalizeName(titlePart));

      if (match) {
        matchedCount += 1;
        const ry = releaseYearOfSong(match);
        next[idx] = {
          title: match.title,
          artist: artistName(match.primary_artist_id),
          collaborators: match.collaborators ?? "",
          year: ry ? String(ry) : "",
          songId: match.id,
          source: "candidate",
        };
      } else {
        const split = parseCompoundArtist(artistPart);
        const cleanPrimary = split ? split.primary : artistPart;
        const cleanCollab = split ? split.featured.join(" / ") : "";
        next[idx] = {
          title: titlePart,
          artist: cleanPrimary,
          collaborators: cleanCollab,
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
    setMessage(`已解析填入 ${idx} 首歌曲（其中 ${matchedCount} 首自動配對曲庫）。`);
    setError(null);
  }

  function advanceToNextEmpty(updatedRows: Row[], justFilledIdx: number) {
    const limit = showTop20 ? MAX_ROWS : 10;
    const afterEmpty = updatedRows.findIndex((r, i) => i > justFilledIdx && i < limit && !r.title.trim());
    if (afterEmpty !== -1) {
      setActiveSlot(afterEmpty);
      return;
    }
    const anyEmpty = updatedRows.findIndex((r, i) => i < limit && !r.title.trim());
    if (anyEmpty !== -1) {
      setActiveSlot(anyEmpty);
      return;
    }
    // All visible slots filled: close mobile sheet
    setMobilePickerOpen(false);
  }

  function pickLibrarySongForSlot(song: Song, slotIdx: number) {
    const existingRank = chosenRankBySongId.get(song.id);
    if (existingRank !== undefined && existingRank - 1 !== slotIdx) return;

    const ry = releaseYearOfSong(song);
    const nextRows = rows.map((r, i) =>
      i === slotIdx
        ? {
            title: song.title,
            artist: artistName(song.primary_artist_id),
            collaborators: song.collaborators ?? "",
            year: ry ? String(ry) : "",
            songId: song.id,
            source: "candidate" as const,
          }
        : r,
    );
    setRows(nextRows);
    setError(null);
    advanceToNextEmpty(nextRows, slotIdx);
  }

  function applyCustomSongToSlot() {
    const t = customTitle.trim();
    const rawArtist = customArtist.trim();
    if (!t || !rawArtist) {
      setError("自薦歌曲請填寫歌名同主唱歌手。");
      return;
    }
    const split = parseCompoundArtist(rawArtist);
    const cleanPrimary = split ? split.primary : rawArtist;
    const cleanCollab = split
      ? mergeCollaboratorStrings(customCollab, split.featured, cleanPrimary)
      : customCollab.trim();
    const nextRows = rows.map((r, i) =>
      i === activeSlot
        ? {
            title: t,
            artist: cleanPrimary,
            collaborators: cleanCollab,
            year: customYear.trim() || (year ? String(year) : ""),
            songId: null,
            source: "custom" as const,
          }
        : r,
    );
    setRows(nextRows);
    setCustomTitle("");
    setCustomArtist("");
    setCustomCollab("");
    setCustomYear("");
    setError(null);
    setPickerMode("library");
    advanceToNextEmpty(nextRows, activeSlot);
  }

  function openSlotPicker(idx: number) {
    setActiveSlot(idx);
    const r = rows[idx];
    if (r.source === "custom") {
      setCustomTitle(r.title);
      setCustomArtist(r.artist);
      setCustomCollab(r.collaborators);
      setCustomYear(r.year);
      setPickerMode("custom");
    } else {
      setPickerMode("library");
    }
    setMobilePickerOpen(true);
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
    if (activeSlot === index) setActiveSlot(target);
  }

  function clearRow(index: number) {
    setRows((prev) => prev.map((r, i) => (i === index ? emptyRow() : r)));
    setActiveSlot(index);
  }

  function toSubmitRows(): SubmitRow[] {
    return rows.map((r, i) => ({
      position: i + 1,
      title: r.title.trim(),
      artist: r.artist.trim(),
      collaborators: r.collaborators.trim(),
      release_year: r.year.trim() ? Number(r.year) : null,
      song_id: r.songId,
      source: r.source === "custom" ? ("non-plug" as const) : ("plug" as const),
    }));
  }

  function plainText(submitRows: SubmitRow[]): string {
    const lines = submitRows
      .filter((r) => r.title)
      .map(
        (r) =>
          `${r.position}. ${r.title} - ${r.artist}${r.collaborators ? ` (feat. ${r.collaborators})` : ""}${r.release_year ? ` [${r.release_year}]` : ""}${r.source === "non-plug" ? "（非派台／自薦）" : ""}`,
      );
    return `${chart?.name ?? "會員榜"} ${year ?? ""} 年第 ${week} 週${chart?.owner_name ? `（榜主：${chart.owner_name}）` : ""}\n${lines.join("\n")}`;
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

  const step1Valid = Boolean(chart && year !== null && week >= 1 && week <= 53 && (isAdmin || pin.trim().length > 0));

  function goToStep2() {
    if (!chart || year === null) {
      setError("請先揀年份、週數同會員榜。");
      return;
    }
    if (!isAdmin && !pin.trim()) {
      setError("請輸入該會員榜嘅交榜 PIN 碼。");
      return;
    }
    setError(null);
    setMessage(null);
    const firstEmpty = rows.slice(0, 10).findIndex((r) => !r.title.trim());
    setActiveSlot(firstEmpty === -1 ? 0 : firstEmpty);
    setStep(2);
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  function goToStep3() {
    const submitRows = toSubmitRows();
    const invalid = validateRows(submitRows);
    if (invalid) {
      setError(invalid);
      return;
    }
    setError(null);
    setMessage(null);
    setMobilePickerOpen(false);
    setStep(3);
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  async function handleFinalSubmit() {
    if (!supabase || !chart || year === null) return;
    if (!isAdmin && !pin.trim()) {
      setError("請先輸入該會員榜嘅交榜 PIN 碼。");
      setStep(1);
      return;
    }
    const submitRows = toSubmitRows();
    const invalid = validateRows(submitRows);
    if (invalid) {
      setError(invalid);
      return;
    }
    const filled = submitRows.filter((r) => r.title);
    setBusy(true);
    setError(null);
    setMessage(null);
    setCopyText(null);
    try {
      if (isAdmin) {
        const weekId = await ensureWeek(supabase, year, week);
        const count = await applyChartEntries(supabase, weekId, chart.id, filled);
        setExisting(true);
        setSubmittedDone(true);
        setMessage(`管理員模式：已直接入榜 ${count} 首（${chart.name} ${year} 年第 ${week} 週），聯榜分數已即時更新。`);
      } else {
        const { error: err } = await supabase.rpc("submit_chart_with_pin", {
          p_chart_id: chart.id,
          p_year: year,
          p_week: week,
          p_pin: pin.trim(),
          p_entries: filled,
          p_contact: contact.trim() || null,
          p_note: note.trim() || null,
        });
        if (err) {
          setCopyText(plainText(submitRows));
          throw new Error(`提交失敗：${err.message}（你亦可複製下面純文字榜單交俾管理員）。`);
        }
        setSubmittedDone(true);
        setMessage(`PIN 驗證成功！已提交 ${filled.length} 首（${chart.name} ${year} 年第 ${week} 週），等管理員審核後正式計分。`);
      }
      window.scrollTo({ top: 0, behavior: "smooth" });
    } catch (err) {
      setError(err instanceof Error ? err.message : "提交失敗，請再試。");
    } finally {
      setBusy(false);
    }
  }

  function resetForAnother() {
    setSubmittedDone(false);
    setStep(1);
    setRows(emptyRows());
    setExisting(false);
    setError(null);
    setMessage(null);
    setCopyText(null);
    setNote("");
  }

  if (!supabase) {
    return <div className="notice">未設定 Supabase 環境變數，交榜頁暫時用唔到。</div>;
  }

  const visibleCount = showTop20 ? MAX_ROWS : 10;
  const period = weekPeriodLabel(year, week, weeks);
  const top10Filled = rows.slice(0, 10).filter((r) => r.title.trim() && r.artist.trim()).length;
  const filledRows = rows
    .map((r, i) => ({ ...r, rank: i + 1, pts: i < 10 ? 12 - i : 0 }))
    .filter((r) => r.title.trim());

  // ==================== SUCCESS SCREEN ====================
  if (submittedDone) {
    return (
      <section className="panel submit-card-narrow" style={{ textAlign: "center", padding: "32px 24px" }}>
        <div style={{ fontSize: "2.6rem", marginBottom: 8 }}>🎉</div>
        <h2 style={{ margin: "0 0 8px" }}>交榜提交成功！</h2>
        {message && <p className="admin-success" style={{ textAlign: "left" }}>{message}</p>}
        <p className="muted" style={{ marginBottom: 18 }}>
          {chart?.name} · {year} 年第 {week} 週 · 共 {filledRows.length} 首歌曲
        </p>
        <div style={{ display: "flex", gap: 10, justifyContent: "center", flexWrap: "wrap" }}>
          <button type="button" className="btn" onClick={() => void copyPlainText()}>
            📄 複製純文字榜單（貼上論壇／IG）
          </button>
          <button type="button" className="btn btn-secondary" onClick={resetForAnother}>
            ＋ 提交另一份榜單
          </button>
        </div>
        {copyText && (
          <pre className="forum-unparsed" style={{ textAlign: "left", marginTop: 16 }}>
            {copyText}
          </pre>
        )}
      </section>
    );
  }

  return (
    <div>
      {/* 3-Step Visual Stepper */}
      <nav className="submit-stepper" aria-label="交榜步驟">
        {[
          { num: 1 as const, title: "揀榜單與 PIN", sub: chart ? chart.name : "選擇週數與會員榜" },
          { num: 2 as const, title: "排定本週名次", sub: `計分位 ${top10Filled}/10` },
          { num: 3 as const, title: "核對並提交", sub: `共 ${filledRows.length} 首` },
        ].map((s) => {
          const done = step > s.num;
          const active = step === s.num;
          const canJump =
            s.num === 1 ||
            (s.num === 2 && step1Valid) ||
            (s.num === 3 && step1Valid && filledRows.length > 0);
          return (
            <button
              key={s.num}
              type="button"
              className={`submit-step-item${active ? " active" : ""}${done ? " done" : ""}`}
              disabled={!canJump}
              onClick={() => {
                if (s.num === 1) { setError(null); setStep(1); }
                else if (s.num === 2) goToStep2();
                else if (s.num === 3) goToStep3();
              }}
            >
              <span className="submit-step-circle">{done ? "✓" : s.num}</span>
              <span className="submit-step-text">
                <strong>{s.title}</strong>
                <span>{s.sub}</span>
              </span>
            </button>
          );
        })}
      </nav>

      {error && (
        <div className="admin-error" style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10, flexWrap: "wrap" }}>
          <span>{error}</span>
          {step === 3 && error.includes("PIN") && (
            <button type="button" className="btn btn-secondary btn-sm" onClick={() => { setError(null); setStep(1); }}>
              ← 返回第 1 步修改 PIN 碼
            </button>
          )}
        </div>
      )}
      {message && <p className="admin-success">{message}</p>}
      {copyText && <pre className="forum-unparsed">{copyText}</pre>}

      {/* ==================== STEP 1: CHART & PIN ==================== */}
      {step === 1 && (
        <section className="panel submit-card-narrow">
          <div className="panel-head" style={{ marginBottom: 14 }}>
            <div>
              <h2 className="panel-title">第 1 步：揀選榜單同輸入 PIN 碼</h2>
              <p className="panel-sub">
                {isAdmin
                  ? "管理員已登入：免 PIN 碼，最後一步提交會直接入榜計分。"
                  : "唔使登入、唔使填榜主名稱；揀好會員榜同輸入交榜 PIN 碼即可進入下一步。"}
              </p>
            </div>
            {isAdmin && <span className="badge badge-green">管理員模式</span>}
          </div>

          <div className="submit-step1-grid">
            <label className="field-label">
              年份
              <select
                value={year ?? ""}
                onChange={(e) => {
                  setYear(Number(e.target.value));
                  setChartId(null);
                }}
              >
                <option value="" disabled>— 揀年份 —</option>
                {yearOptions.map((y) => (
                  <option key={y} value={y}>{y} 年</option>
                ))}
              </select>
            </label>

            <label className="field-label">
              週數（1–53）
              <input
                type="number"
                min={1}
                max={53}
                value={week}
                onChange={(e) => setWeek(Number(e.target.value))}
              />
            </label>

            <label className="field-label" style={{ gridColumn: "1 / -1" }}>
              會員榜 *
              <select
                value={chartId ?? ""}
                onChange={(e) => setChartId(Number(e.target.value))}
              >
                <option value="" disabled>— 請選擇你嘅會員榜 —</option>
                {chartsInYear.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                    {c.kind === "rotating" ? "（輪流榜）" : ""}
                    {c.active ? "" : "（停用）"}
                  </option>
                ))}
              </select>
            </label>

            {!isAdmin && (
              <label className="field-label" style={{ gridColumn: "1 / -1" }}>
                交榜 PIN 碼 *
                <div style={{ display: "flex", gap: 8 }}>
                  <input
                    type={showPin ? "text" : "password"}
                    inputMode="numeric"
                    autoComplete="off"
                    value={pin}
                    onChange={(e) => setPin(e.target.value)}
                    placeholder="輸入管理員提供嘅 PIN 碼"
                    style={{ flex: 1 }}
                  />
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={() => setShowPin((v) => !v)}
                  >
                    {showPin ? "隱藏" : "顯示"}
                  </button>
                </div>
              </label>
            )}
          </div>

          {period && (
            <div className="notice notice-info" style={{ marginTop: 14, marginBottom: 0 }}>
              <p style={{ margin: 0 }}>
                📅 <strong>交榜週期：</strong>{period}
                {existing && " · ⚠️ 呢週已有入榜紀錄（已自動預填，下一步可直接微調更正）"}
              </p>
            </div>
          )}

          <div className="submit-step-actions" style={{ justifyContent: "flex-end" }}>
            <button
              type="button"
              className="btn"
              disabled={!step1Valid}
              onClick={goToStep2}
            >
              下一步：排定本週名次 →
            </button>
          </div>
        </section>
      )}

      {/* ==================== STEP 2: RANKING WORKSPACE ==================== */}
      {step === 2 && (
        <>
          {/* Compact context bar + quick fill helpers */}
          <section className="panel" style={{ marginBottom: 14, padding: "14px 18px" }}>
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12, flexWrap: "wrap" }}>
              <div>
                <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                  <strong style={{ fontSize: "1.02rem" }}>{chart?.name}</strong>
                  <span className="badge badge-gold">{year} 年第 {week} 週</span>
                  <span className={top10Filled === 10 ? "badge badge-green" : "badge"}>
                    計分位 {top10Filled} / 10
                  </span>
                </div>
                <p className="muted" style={{ margin: "4px 0 0", fontSize: "0.84rem" }}>
                  點左邊名次，再喺右邊（手機點擊開啟）直接撳歌名填入；支援載入上週名次微調。
                </p>
              </div>
              <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  disabled={busy}
                  onClick={() => void loadPreviousWeek()}
                >
                  📋 載入上週名次
                </button>
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={() => setShowPasteBox((v) => !v)}
                >
                  📝 {showPasteBox ? "收起文字匯入" : "貼上文字匯入"}
                </button>
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  disabled={busy || filledRows.length === 0}
                  onClick={() => {
                    setRows(emptyRows());
                    setExisting(false);
                    setActiveSlot(0);
                  }}
                >
                  清空
                </button>
              </div>
            </div>

            <div className="progress-track" style={{ marginTop: 10 }}>
              <div className="progress-fill" style={{ width: `${Math.round((top10Filled / 10) * 100)}%` }} />
            </div>

            {showPasteBox && (
              <div className="notice notice-info" style={{ marginTop: 12, marginBottom: 0 }}>
                <p style={{ marginBottom: 8 }}>
                  <strong>貼上文字自動填入：</strong>每行一首（例如 <code>1. 歌名 - 歌手</code>），系統會自動比對曲庫。
                </p>
                <textarea
                  className="forum-textarea"
                  rows={5}
                  value={pasteInput}
                  onChange={(e) => setPasteInput(e.target.value)}
                  placeholder={"1. 歌名 - 歌手\n2. 歌名 - 歌手\n3. 歌名 - 歌手"}
                />
                <div className="admin-row" style={{ marginBottom: 0 }}>
                  <button type="button" className="btn btn-sm" onClick={applyPastedText}>
                    自動解析填入
                  </button>
                  <button type="button" className="btn btn-ghost btn-sm" onClick={() => setShowPasteBox(false)}>
                    取消
                  </button>
                </div>
              </div>
            )}
          </section>

          {/* Clean 2-Column Workspace: Left Clean Rank Slots + Right Unified Smart Picker */}
          <div className="submit-workspace-simple">
            {/* Left: Clean Rank Slot List */}
            <section className="panel">
              <div className="panel-head" style={{ marginBottom: 10 }}>
                <div>
                  <h2 className="panel-title">每週名次清單（頭 10 位計 12–3 分）</h2>
                  <p className="panel-sub">點擊任何一位即可揀歌或更換；用 ↑ ↓ 隨時調位</p>
                </div>
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  onClick={() => setShowTop20((v) => !v)}
                >
                  {showTop20 ? "收起至 Top 10" : "＋ 展開至 Top 20"}
                </button>
              </div>

              <div className="submit-rank-list">
                {rows.slice(0, visibleCount).map((row, i) => {
                  const pts = i < 10 ? 12 - i : 0;
                  const isFilled = Boolean(row.title.trim());
                  const isActive = activeSlot === i;

                  return (
                    <div
                      key={i}
                      className={[
                        "submit-slot-card",
                        isFilled ? "filled" : "empty",
                        isActive ? "active" : "",
                        i === 0 ? "rank-top1" : "",
                      ]
                        .filter(Boolean)
                        .join(" ")}
                      onClick={() => openSlotPicker(i)}
                    >
                      <div className="submit-rank-num">
                        <span className={`rank-pill ${i === 0 ? "rank-1" : i < 3 ? "rank-top3" : ""}`}>
                          {i + 1}
                        </span>
                        <span className={`submit-rank-pts${pts === 0 ? " zero" : ""}`}>
                          {pts > 0 ? `${pts}分` : "0分"}
                        </span>
                      </div>

                      <div className="submit-slot-body">
                        {isFilled ? (
                          <>
                            <div className="submit-slot-title">
                              {row.title}
                              {row.source === "custom" && (
                                <span className="badge badge-sky" style={{ marginLeft: 6, fontSize: "0.7rem" }}>
                                  自薦
                                </span>
                              )}
                            </div>
                            <div className="submit-slot-sub">
                              {row.artist}
                              {row.collaborators ? ` feat. ${row.collaborators}` : ""}
                              {row.year ? ` · ${row.year}` : ""}
                            </div>
                          </>
                        ) : (
                          <div className="submit-slot-placeholder">
                            ＋ 點此揀選第 {i + 1} 位歌曲
                          </div>
                        )}
                      </div>

                      <div
                        className="submit-rank-controls"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <button
                          type="button"
                          className="btn btn-ghost btn-sm"
                          style={{ padding: "4px 8px", fontSize: "0.78rem" }}
                          onClick={() => openSlotPicker(i)}
                        >
                          {isFilled ? "更換" : "揀歌"}
                        </button>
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
                        {isFilled && (
                          <button
                            type="button"
                            className="btn btn-ghost btn-icon"
                            title="清除此名次"
                            onClick={() => clearRow(i)}
                          >
                            ✕
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>

              {!showTop20 && rows.slice(10).some((r) => r.title) && (
                <p className="muted" style={{ marginTop: 10, fontSize: "0.84rem" }}>
                  提示：第 11–20 位已有填寫，收起咗都會一齊提交。
                </p>
              )}

              <div className="submit-step-actions">
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={() => {
                    setError(null);
                    setStep(1);
                  }}
                >
                  ← 上一步
                </button>
                <button
                  type="button"
                  className="btn"
                  disabled={filledRows.length === 0}
                  onClick={goToStep3}
                >
                  下一步：核對並提交（{filledRows.length} 首）→
                </button>
              </div>
            </section>

            {/* Right (Desktop sticky) / Overlay Sheet (Mobile): Unified Song Picker */}
            <aside
              className={`panel candidate-panel submit-picker-drawer${mobilePickerOpen ? " mobile-open" : ""}`}
              aria-label="選歌助手"
            >
              <div className="panel-head" style={{ marginBottom: 10 }}>
                <div>
                  <span className="badge badge-gold" style={{ marginBottom: 4 }}>
                    正在揀選：第 {activeSlot + 1} 位（{activeSlot < 10 ? `${12 - activeSlot}分` : "0分"}）
                  </span>
                  <h2 className="panel-title" style={{ marginTop: 4 }}>選歌助手</h2>
                </div>
                <button
                  type="button"
                  className="btn btn-ghost btn-sm submit-mobile-close"
                  onClick={() => setMobilePickerOpen(false)}
                >
                  ✕ 完成
                </button>
              </div>

              <div className="social-studio-tabs" style={{ gridTemplateColumns: "1fr 1fr", marginBottom: 10 }}>
                <button
                  type="button"
                  className={`social-studio-tab${pickerMode === "library" ? " active" : ""}`}
                  onClick={() => setPickerMode("library")}
                >
                  🎵 曲庫選歌（{candidates.length}）
                </button>
                <button
                  type="button"
                  className={`social-studio-tab${pickerMode === "custom" ? " active" : ""}`}
                  onClick={() => setPickerMode("custom")}
                >
                  ✎ 自薦／非派台
                </button>
              </div>

              {pickerMode === "library" ? (
                <>
                  <input
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder="🔍 搜尋歌名、主唱或合唱…"
                    style={{ width: "100%", marginBottom: 8 }}
                  />

                  <div className="submit-row-filters" style={{ marginBottom: 8 }}>
                    <select
                      aria-label="推出年份篩選"
                      value={String(pickerYear)}
                      onChange={(e) => {
                        const v = e.target.value === "all" ? ("all" as const) : Number(e.target.value);
                        setPickerYear(v);
                        setPickerArtistId(null);
                      }}
                    >
                      <option value="all">全部年份</option>
                      {songReleaseYears.map((y) => (
                        <option key={y} value={y}>{y} 年</option>
                      ))}
                    </select>
                    <select
                      aria-label="歌手篩選（英 A–Z → 中文筆劃）"
                      value={pickerArtistId !== null ? String(pickerArtistId) : ""}
                      onChange={(e) => setPickerArtistId(e.target.value ? Number(e.target.value) : null)}
                    >
                      <option value="">全部歌手（{pickerArtists.length} 位）</option>
                      {pickerArtists.map((a) => (
                        <option key={a.id} value={a.id}>
                          {a.name}（{a.count}）
                        </option>
                      ))}
                    </select>
                  </div>

                  <div style={{ display: "flex", gap: 6, flexWrap: "wrap", justifyContent: "space-between", alignItems: "center" }}>
                    <div className="option-pills">
                      <button
                        type="button"
                        className={`option-pill${scope === "recent" ? " active" : ""}`}
                        style={{ padding: "4px 9px", fontSize: "0.78rem" }}
                        onClick={() => setScope("recent")}
                        title={candidateWeeks ? `涵蓋 ${candidateWeeks}` : undefined}
                      >
                        近 {RECENT_WEEKS} 週熱門
                      </button>
                      <button
                        type="button"
                        className={`option-pill${scope === "all" ? " active" : ""}`}
                        style={{ padding: "4px 9px", fontSize: "0.78rem" }}
                        onClick={() => setScope("all")}
                      >
                        全部曲庫
                      </button>
                    </div>
                    <div className="option-pills">
                      <button
                        type="button"
                        className={`option-pill${sortBy === "artist" ? " active" : ""}`}
                        style={{ padding: "4px 8px", fontSize: "0.76rem" }}
                        onClick={() => setSortBy("artist")}
                      >
                        歌手
                      </button>
                      <button
                        type="button"
                        className={`option-pill${sortBy === "title" ? " active" : ""}`}
                        style={{ padding: "4px 8px", fontSize: "0.76rem" }}
                        onClick={() => setSortBy("title")}
                      >
                        歌名
                      </button>
                    </div>
                  </div>

                  <div className="candidate-list">
                    {candidates.slice(0, 120).map((s) => {
                      const rank = chosenRankBySongId.get(s.id);
                      const takenElsewhere = rank !== undefined && rank - 1 !== activeSlot;
                      const isCurrentSlotSong = rank !== undefined && rank - 1 === activeSlot;
                      const ry = releaseYearOfSong(s);
                      return (
                        <button
                          key={s.id}
                          type="button"
                          className={`candidate-item${takenElsewhere ? " picked" : ""}${isCurrentSlotSong ? " active-song" : ""}`}
                          disabled={takenElsewhere}
                          onClick={() => pickLibrarySongForSlot(s, activeSlot)}
                        >
                          <div className="candidate-item-info">
                            <div className="candidate-item-title">{s.title}</div>
                            <div className="candidate-item-artist">
                              {artistName(s.primary_artist_id)}
                              {s.collaborators ? ` feat. ${s.collaborators}` : ""}
                              {ry ? ` · ${ry}` : ""}
                            </div>
                          </div>
                          {rank !== undefined ? (
                            <span className="badge badge-green">#{rank}</span>
                          ) : (
                            <span className="badge badge-gold">填入 #{activeSlot + 1}</span>
                          )}
                        </button>
                      );
                    })}
                    {candidates.length > 120 && (
                      <p className="muted" style={{ textAlign: "center", fontSize: "0.8rem", margin: "8px 0" }}>
                        只顯示頭 120 首，請用年份／歌手或關鍵字收窄搜尋。
                      </p>
                    )}
                    {candidates.length === 0 && (
                      <div style={{ textAlign: "center", padding: "18px 8px" }}>
                        <p className="muted" style={{ marginBottom: 10, fontSize: "0.86rem" }}>
                          搵唔到符合嘅曲庫歌曲？
                        </p>
                        <button
                          type="button"
                          className="btn btn-secondary btn-sm"
                          onClick={() => {
                            setCustomTitle(search.trim());
                            setPickerMode("custom");
                          }}
                        >
                          ✎ 改用自薦／非派台歌曲填寫
                        </button>
                      </div>
                    )}
                  </div>
                </>
              ) : (
                <div className="social-control-group">
                  <p className="muted" style={{ margin: 0, fontSize: "0.84rem" }}>
                    曲庫未收錄嘅新歌或非派台作品可以直接喺度填寫，加入第 {activeSlot + 1} 位：
                  </p>
                  <label className="field-label">
                    歌名 *
                    <input
                      value={customTitle}
                      onChange={(e) => setCustomTitle(e.target.value)}
                      placeholder="例如：普渡眾生"
                    />
                  </label>
                  <label className="field-label">
                    主唱歌手 *
                    <input
                      list="submit-artist-names"
                      value={customArtist}
                      onChange={(e) => setCustomArtist(e.target.value)}
                      placeholder="輸入或點選歌手名（合唱歌手請填落下一欄）"
                    />
                  </label>
                  {(() => {
                    const split = parseCompoundArtist(customArtist);
                    if (!split) return null;
                    return (
                      <div
                        style={{
                          padding: "8px 10px",
                          borderRadius: 8,
                          background: "var(--gold-dim)",
                          border: "1px solid var(--gold)",
                          fontSize: "0.8rem",
                          display: "flex",
                          flexDirection: "column",
                          gap: 6,
                        }}
                      >
                        <span>
                          ⚠️ 偵測到合唱寫法：主唱 <strong>{split.primary}</strong> ＋ 合唱{" "}
                          <strong>{split.featured.join(" / ")}</strong>（加入時會自動分開填寫）
                        </span>
                        <button
                          type="button"
                          className="btn btn-secondary btn-sm"
                          style={{ alignSelf: "flex-start" }}
                          onClick={() => {
                            setCustomArtist(split.primary);
                            setCustomCollab((prev) =>
                              mergeCollaboratorStrings(prev, split.featured, split.primary),
                            );
                          }}
                        >
                          ✂️ 立即拆開主唱＋合唱
                        </button>
                      </div>
                    );
                  })()}
                  <label className="field-label">
                    合唱歌手（可選）
                    <input
                      list="submit-artist-names"
                      value={customCollab}
                      onChange={(e) => setCustomCollab(e.target.value)}
                      placeholder="多於一位可用 / 分隔"
                    />
                  </label>
                  <label className="field-label">
                    推出年份（可選）
                    <input
                      type="number"
                      min={1900}
                      max={2100}
                      value={customYear}
                      onChange={(e) => setCustomYear(e.target.value)}
                      placeholder={`例如 ${year ?? 2026}`}
                    />
                  </label>
                  <button
                    type="button"
                    className="btn"
                    onClick={applyCustomSongToSlot}
                  >
                    ＋ 填入第 {activeSlot + 1} 位
                  </button>
                </div>
              )}

              <datalist id="submit-artist-names">
                {sortedArtists.map((a) => (
                  <option key={a.id} value={a.name} />
                ))}
              </datalist>
            </aside>
            {mobilePickerOpen && (
              <div
                className="submit-picker-backdrop"
                onClick={() => setMobilePickerOpen(false)}
                aria-hidden="true"
              />
            )}
          </div>
        </>
      )}

      {/* ==================== STEP 3: REVIEW & SUBMIT ==================== */}
      {step === 3 && (
        <section className="panel submit-card-narrow">
          <div className="panel-head" style={{ marginBottom: 14 }}>
            <div>
              <h2 className="panel-title">第 3 步：核對榜單並確認提交</h2>
              <p className="panel-sub">
                請檢查以下名次無誤，確認後撳最下方按鈕即可提交。
              </p>
            </div>
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => void copyPlainText()}>
              📄 複製純文字
            </button>
          </div>

          <div className="submit-review-meta">
            <div>
              <span className="muted">會員榜</span>
              <strong>{chart?.name}</strong>
            </div>
            <div>
              <span className="muted">交榜週數</span>
              <strong>{year} 年第 {week} 週</strong>
            </div>
            <div>
              <span className="muted">驗證方式</span>
              <strong>{isAdmin ? "管理員直接入榜" : "🔑 PIN 碼驗證"}</strong>
            </div>
            <div>
              <span className="muted">已填歌曲</span>
              <strong>{filledRows.length} 首（計分位 {top10Filled}/10）</strong>
            </div>
          </div>

          <div className="table-wrap" style={{ marginTop: 14 }}>
            <table className="chart">
              <thead>
                <tr>
                  <th className="num">名次</th>
                  <th>歌曲</th>
                  <th>歌手</th>
                  <th className="num">分數</th>
                </tr>
              </thead>
              <tbody>
                {filledRows.map((r) => (
                  <tr key={r.rank} className={r.rank === 1 ? "champion top10" : r.rank <= 10 ? "top10" : ""}>
                    <td className="num rank">{r.rank}</td>
                    <td className="song-title">
                      {r.title}
                      {r.source === "custom" && (
                        <span className="badge badge-sky" style={{ marginLeft: 6 }}>自薦</span>
                      )}
                    </td>
                    <td>
                      {r.artist}
                      {r.collaborators ? ` feat. ${r.collaborators}` : ""}
                    </td>
                    <td className="num">{r.pts > 0 ? `${r.pts} 分` : "0 分"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="submit-step1-grid" style={{ marginTop: 16 }}>
            <label className="field-label">
              聯絡方法（可選）
              <input
                value={contact}
                onChange={(e) => setContact(e.target.value)}
                placeholder="電郵／論壇私訊（如有需要）"
              />
            </label>
            <label className="field-label">
              備註（可選）
              <input
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder="例如更正原因、新歌備註"
              />
            </label>
          </div>

          <div className="submit-step-actions">
            <button
              type="button"
              className="btn btn-secondary"
              disabled={busy}
              onClick={() => {
                setError(null);
                setStep(2);
              }}
            >
              ← 返回修改名次
            </button>
            <button
              type="button"
              className="btn"
              disabled={busy}
              onClick={() => void handleFinalSubmit()}
            >
              {busy ? "提交中…" : isAdmin ? "✓ 確認直接入榜計分" : "✓ 確認提交榜單"}
            </button>
          </div>
        </section>
      )}
    </div>
  );
}
