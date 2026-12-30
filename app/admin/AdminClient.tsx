"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import type { Session } from "@supabase/supabase-js";
import { getSupabase } from "@/lib/supabase";
import ForumImport from "./ForumImport";
import ArtistMapping from "./ArtistMapping";
import SongReleaseYear from "./SongReleaseYear";
import SongArtistEditor from "./SongArtistEditor";
import PendingSubmissions from "./PendingSubmissions";
import CreditConfig from "./CreditConfig";

const ADMIN_EMAIL = "shingkinhei@gmail.com";
const MAX_ROWS = 20;

type Week = { id: number; year: number; week: number };
type Chart = {
  id: number; name: string; kind: "regular" | "rotating"; active: boolean;
  year: number; form_active_date: string | null; to_active_date: string | null;
};
type YearRow = { year: number; starts_on: string | null; ends_on: string | null; label: string | null };
type Artist = { id: number; name: string; artist_type?: string | null; debut_year?: number | null };
type Song = { id: number; title: string; normalized_title: string; primary_artist_id: number; collaborators: string | null; release_date?: string | null; release_year?: number | null; composer?: string | null; lyricist?: string | null; arranger?: string | null; producer?: string | null };
type WeekChart = { chart_id: number; submitted: boolean };
type EntryRow = { title: string; artist: string; collaborators: string; year: number | "all" | null };

const emptyRows = (): EntryRow[] =>
  Array.from({ length: MAX_ROWS }, () => ({ title: "", artist: "", collaborators: "", year: null }));

function normalizeTitle(value: string): string {
  return value.normalize("NFKC").trim().toLowerCase().replace(/\s+/g, " ");
}

function parseAuthLink(): { needsPassword: boolean; linkError: string | null } {
  if (typeof window === "undefined") return { needsPassword: false, linkError: null };
  const hash = new URLSearchParams(window.location.hash.replace(/^#/, ""));
  const query = new URLSearchParams(window.location.search);
  const type = hash.get("type") ?? query.get("type");
  const errorDescription =
    hash.get("error_description") ?? query.get("error_description");
  const errorCode = hash.get("error_code") ?? query.get("error_code");
  const error = hash.get("error") ?? query.get("error");
  return {
    needsPassword: type === "invite" || type === "recovery",
    linkError: errorDescription ?? errorCode ?? error,
  };
}

export default function AdminClient({ section = "admin" }: { section?: "admin" | "settings" }) {
  const supabase = useMemo(() => getSupabase(), []);
  const [authLink] = useState(parseAuthLink);
  const [needsPassword, setNeedsPassword] = useState(authLink.needsPassword);
  const [linkError, setLinkError] = useState<string | null>(authLink.linkError);
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [session, setSession] = useState<Session | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [email, setEmail] = useState(ADMIN_EMAIL);
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);

  const [weeks, setWeeks] = useState<Week[]>([]);
  const [charts, setCharts] = useState<Chart[]>([]);
  const [years, setYears] = useState<YearRow[]>([]);
  const [chartEdits, setChartEdits] = useState<Record<number, { year: number; form_active_date: string; to_active_date: string }>>({});
  const [artists, setArtists] = useState<Artist[]>([]);
  const [songs, setSongs] = useState<Song[]>([]);
  const [weekCharts, setWeekCharts] = useState<WeekChart[]>([]);
  const [typeArtistId, setTypeArtistId] = useState<number | null>(null);
  const [typeValue, setTypeValue] = useState("unknown");
  const [weekId, setWeekId] = useState<number | null>(null);
  // Year <-> week mapping: chosen year for the week selector, kept even
  // when that year has no weeks yet (weekId then stays null).
  const [weekYear, setWeekYear] = useState<number | null>(null);
  const [chartId, setChartId] = useState<number | null>(null);
  const [rows, setRows] = useState<EntryRow[]>(emptyRows());
  const [songChartedYears, setSongChartedYears] = useState<Record<number, number[]>>({});
  // null = 跟隨所選週數年份；"all" = 全部年份
  const [songYear, setSongYear] = useState<number | "all" | null>(null);

  const now = new Date();
  const [newYear, setNewYear] = useState(now.getFullYear());
  const [newWeek, setNewWeek] = useState(1);
  const [newChartName, setNewChartName] = useState("");
  const [newChartKind, setNewChartKind] = useState<"regular" | "rotating">("regular");
  const [newChartYear, setNewChartYear] = useState(now.getFullYear());
  const [newChartFrom, setNewChartFrom] = useState(`${now.getFullYear()}-01-01`);
  const [newChartTo, setNewChartTo] = useState(`${now.getFullYear()}-12-31`);
  const [addYear, setAddYear] = useState(now.getFullYear() + 1);
  const [addYearLabel, setAddYearLabel] = useState("");
  const [addYearFrom, setAddYearFrom] = useState(`${now.getFullYear() + 1}-01-01`);
  const [addYearTo, setAddYearTo] = useState(`${now.getFullYear() + 1}-12-31`);

  const isAdmin = session?.user.email === ADMIN_EMAIL;

  useEffect(() => {
    if (!supabase) {
      setAuthReady(true);
      return;
    }
    supabase.auth.getSession().then(({ data }) => {
      setSession(data.session);
      setAuthReady(true);
    });
    const { data: sub } = supabase.auth.onAuthStateChange((event, next) => {
      if (event === "PASSWORD_RECOVERY") setNeedsPassword(true);
      setSession(next);
      setAuthReady(true);
    });
    return () => sub.subscription.unsubscribe();
  }, [supabase]);

  const loadBase = useCallback(async () => {
    if (!supabase) return;
    const [weeksRes, chartsRes, artistsRes, songsRes, yearsRes, entriesRes] = await Promise.all([
      supabase.from("weeks").select("id, year, week")
        .order("year", { ascending: false }).order("week", { ascending: false })
        .range(0, 9999),
      supabase.from("charts").select("id, name, kind, active, year, form_active_date, to_active_date")
        .order("year", { ascending: false }).order("name"),
      // debut_year may not exist until supabase/artist-debut-year.sql runs.
      supabase.from("artists").select("id, name, artist_type, debut_year").order("name").range(0, 9999)
        .then(async (res) => res.error
          ? supabase.from("artists").select("id, name, artist_type").order("name").range(0, 9999)
          : res),
      // Credits columns may not exist until supabase/song-credits.sql runs.
      supabase.from("songs").select("id, title, normalized_title, primary_artist_id, collaborators, release_date, release_year, composer, lyricist, arranger, producer").order("title").range(0, 9999)
        .then(async (res) => res.error
          ? supabase.from("songs").select("id, title, normalized_title, primary_artist_id, collaborators, release_date, release_year").order("title").range(0, 9999)
          : res),
      supabase.from("years").select("year, starts_on, ends_on, label").order("year", { ascending: false }),
      supabase.from("chart_entries").select("song_id, week_id").range(0, 99999),
    ]);
    // A failure in one list must not blank the week selector: populate
    // whatever loaded (weeks first) and only then surface the error.
    const firstError = weeksRes.error ?? chartsRes.error ?? artistsRes.error ?? songsRes.error ?? yearsRes.error;
    if (firstError) {
      setError(`讀取資料失敗：${firstError.message}`);
    }
    const loadedWeeks = ((weeksRes.data ?? []) as Week[])
      .slice()
      .sort((a, b) => b.year - a.year || b.week - a.week);
    setWeeks(loadedWeeks);
    const loadedCharts = (chartsRes.data ?? []) as Chart[];
    setCharts(loadedCharts);
    setYears((yearsRes.data ?? []) as YearRow[]);
    setChartEdits(Object.fromEntries(loadedCharts.map((c) => [c.id, {
      year: c.year,
      form_active_date: c.form_active_date ?? "",
      to_active_date: c.to_active_date ?? "",
    }])));
    setArtists((artistsRes.data ?? []) as Artist[]);
    setSongs((songsRes.data ?? []) as Song[]);
    if (!entriesRes.error) {
      const weekYear = new Map(loadedWeeks.map((w) => [w.id, w.year]));
      const bySong: Record<number, Set<number>> = {};
      for (const e of (entriesRes.data ?? []) as { song_id: number; week_id: number }[]) {
        const y = weekYear.get(e.week_id);
        if (y) (bySong[e.song_id] ??= new Set()).add(y);
      }
      setSongChartedYears(Object.fromEntries(
        Object.entries(bySong).map(([id, ys]) => [id, [...ys].sort((a, b) => b - a)]),
      ));
    }
    // Default to the latest week WITH entries, not merely the latest
    // week row: a newly created empty week (e.g. 2027 week 1) otherwise
    // becomes the landing selection and the editor looks unselectable /
    // blank. Probe candidates newest-first; normally 1-2 queries.
    let defaultWeek: Week | undefined = loadedWeeks[0];
    for (const candidate of loadedWeeks) {
      const { data: probe, error: probeErr } = await supabase
        .from("chart_entries").select("week_id").eq("week_id", candidate.id).limit(1);
      if (probeErr) break;
      if (probe && probe.length > 0) { defaultWeek = candidate; break; }
    }
    setWeekId((prev) =>
      prev !== null && loadedWeeks.some((w) => w.id === prev)
        ? prev
        : defaultWeek?.id ?? null);
    setWeekYear((prev) => {
      // Keep a deliberately chosen year; otherwise follow the default week.
      if (prev !== null && loadedWeeks.some((w) => w.year === prev)) return prev;
      return defaultWeek?.year ?? prev;
    });
  }, [supabase]);

  useEffect(() => {
    if (isAdmin) void loadBase();
  }, [isAdmin, loadBase]);

  const loadWeekCharts = useCallback(async () => {
    if (!supabase || weekId === null) {
      setWeekCharts([]);
      return;
    }
    const { data, error: err } = await supabase
      .from("week_charts").select("chart_id, submitted").eq("week_id", weekId);
    if (err) setError(`讀取交榜狀態失敗：${err.message}`);
    else setWeekCharts((data ?? []) as WeekChart[]);
  }, [supabase, weekId]);

  useEffect(() => {
    if (isAdmin) void loadWeekCharts();
  }, [isAdmin, loadWeekCharts]);

  const loadEntries = useCallback(async () => {
    if (!supabase || weekId === null || chartId === null) {
      setRows(emptyRows());
      return;
    }
    const { data, error: err } = await supabase
      .from("chart_entries")
      .select("position, songs(title, collaborators, release_year, release_date, artists:primary_artist_id(name))")
      .eq("week_id", weekId)
      .eq("chart_id", chartId)
      .order("position");
    if (err) {
      setError(`讀取現有入榜失敗：${err.message}`);
      return;
    }
    const next = emptyRows();
    type EntryRecord = {
      position: number;
      songs: { title: string; collaborators: string | null; release_year: number | null; release_date: string | null; artists: { name: string } | { name: string }[] | null } | null;
    };
    for (const entry of (data ?? []) as unknown as EntryRecord[]) {
      if (entry.position >= 1 && entry.position <= MAX_ROWS && entry.songs) {
        const artistField = entry.songs.artists;
        next[entry.position - 1] = {
          title: entry.songs.title,
          collaborators: entry.songs.collaborators ?? "",
          artist: Array.isArray(artistField)
            ? (artistField[0]?.name ?? "")
            : (artistField?.name ?? ""),
          year: entry.songs.release_year ?? (entry.songs.release_date ? Number(entry.songs.release_date.slice(0,4)) : null),
        };
      }
    }
    setRows(next);
  }, [supabase, weekId, chartId]);

  useEffect(() => {
    if (isAdmin) void loadEntries();
  }, [isAdmin, loadEntries]);

  // Charts belong to one year: when the selected year changes, drop a
  // chart from another year so entries never load/save against a
  // mismatched week/chart pair.
  useEffect(() => {
    if (chartId === null || weekYear === null) return;
    const chart = charts.find((c) => c.id === chartId);
    if (chart && chart.year !== weekYear) setChartId(null);
  }, [chartId, weekYear, charts]);

  async function handleLogin(e: React.FormEvent) {
    e.preventDefault();
    if (!supabase) return;
    setBusy(true);
    setError(null);
    const { error: err } = await supabase.auth.signInWithPassword({ email, password });
    setBusy(false);
    if (err) setError(`登入失敗：${err.message}`);
    else setPassword("");
  }

  async function handleSetPassword(e: React.FormEvent) {
    e.preventDefault();
    if (!supabase) return;
    if (newPassword.length < 6) {
      setError("密碼最少要 6 個字元。");
      return;
    }
    if (newPassword !== confirmPassword) {
      setError("兩次輸入嘅密碼唔一致，請再輸入。");
      return;
    }
    setBusy(true);
    setError(null);
    const { error: err } = await supabase.auth.updateUser({ password: newPassword });
    setBusy(false);
    if (err) {
      setError(`設定密碼失敗：${err.message}。連結可能已過期，請重新寄邀請電郵再試。`);
      return;
    }
    setNewPassword("");
    setConfirmPassword("");
    setNeedsPassword(false);
    setLinkError(null);
    window.history.replaceState(null, "", window.location.pathname);
    setMessage("密碼設定成功，歡迎使用管理員介面。");
  }

  async function handleLogout() {
    if (!supabase) return;
    await supabase.auth.signOut();
    setMessage(null);
    setSaved(false);
  }

  async function createOrSelectWeek() {
    if (!supabase) return;
    if (!Number.isInteger(newYear) || !Number.isInteger(newWeek) || newWeek < 1 || newWeek > 53) {
      setError("年份／週數唔正確（週數 1–53）。");
      return;
    }
    setBusy(true);
    setError(null);
    const { error: yearErr } = await supabase.from("years").upsert(
      { year: newYear, starts_on: `${newYear}-01-01`, ends_on: `${newYear}-12-31`, label: String(newYear) },
      { onConflict: "year", ignoreDuplicates: true },
    );
    if (yearErr) {
      setBusy(false);
      setError(`建立年份失敗：${yearErr.message}`);
      return;
    }
    const { data, error: err } = await supabase
      .from("weeks")
      .upsert({ year: newYear, week: newWeek }, { onConflict: "year,week" })
      .select("id, year, week")
      .single();
    setBusy(false);
    if (err) {
      setError(`建立週數失敗：${err.message}`);
      return;
    }
    await loadBase();
    setWeekId((data as Week).id);
    setWeekYear((data as Week).year);
    setMessage(`已揀 ${newYear} 年第 ${newWeek} 週。`);
  }

  async function ensureYear(year: number) {
    if (!supabase) return null;
    const { error: err } = await supabase.from("years").upsert(
      { year, starts_on: `${year}-01-01`, ends_on: `${year}-12-31`, label: String(year) },
      { onConflict: "year", ignoreDuplicates: true },
    );
    return err;
  }

  async function addYearRow() {
    if (!supabase) return;
    if (!Number.isInteger(addYear)) { setError("年份唔正確。"); return; }
    if (addYearFrom && addYearTo && addYearFrom > addYearTo) {
      setError("年份開始日期唔可以遲過結束日期。"); return;
    }
    setBusy(true); setError(null);
    const { error: err } = await supabase.from("years").upsert(
      {
        year: addYear,
        starts_on: addYearFrom || null,
        ends_on: addYearTo || null,
        label: addYearLabel.trim() || String(addYear),
      },
      { onConflict: "year" },
    );
    setBusy(false);
    if (err) { setError(`新增年份失敗：${err.message}`); return; }
    await loadBase();
    setMessage(`已新增／更新 ${addYear} 年。`);
  }

  async function addChart() {
    if (!supabase) return;
    const name = newChartName.trim();
    if (!name) {
      setError("請輸入會員榜名稱。");
      return;
    }
    if (!Number.isInteger(newChartYear)) { setError("會員榜年份唔正確。"); return; }
    if (newChartFrom && newChartTo && newChartFrom > newChartTo) {
      setError("生效開始日期唔可以遲過結束日期。"); return;
    }
    setBusy(true);
    setError(null);
    const yearErr = await ensureYear(newChartYear);
    if (yearErr) {
      setBusy(false);
      setError(`建立年份失敗：${yearErr.message}`);
      return;
    }
    const { data, error: err } = await supabase
      .from("charts")
      .insert({
        name, kind: newChartKind, year: newChartYear,
        form_active_date: newChartFrom || null,
        to_active_date: newChartTo || null,
      })
      .select("id, name, kind, active, year, form_active_date, to_active_date")
      .single();
    setBusy(false);
    if (err) {
      setError(`新增會員榜失敗：${err.message}（同一年唔可以有同名榜）`);
      return;
    }
    setNewChartName("");
    await loadBase();
    setChartId((data as Chart).id);
    setMessage(`已新增 ${newChartYear} 年會員榜「${name}」。`);
  }

  async function saveChartActive(chart: Chart) {
    if (!supabase) return;
    const edit = chartEdits[chart.id];
    if (!edit || !Number.isInteger(edit.year)) { setError("會員榜年份唔正確。"); return; }
    if (edit.form_active_date && edit.to_active_date && edit.form_active_date > edit.to_active_date) {
      setError("生效開始日期唔可以遲過結束日期。"); return;
    }
    setBusy(true); setError(null);
    const yearErr = await ensureYear(edit.year);
    if (yearErr) {
      setBusy(false);
      setError(`建立年份失敗：${yearErr.message}`);
      return;
    }
    const { error: err } = await supabase.from("charts").update({
      year: edit.year,
      form_active_date: edit.form_active_date || null,
      to_active_date: edit.to_active_date || null,
    }).eq("id", chart.id);
    setBusy(false);
    if (err) { setError(`儲存會員榜年份／生效期失敗：${err.message}`); return; }
    await loadBase();
    setMessage(`已更新「${chart.name}」年份同生效期。`);
  }

  async function toggleSubmitted(chart: Chart, submitted: boolean) {
    if (!supabase || weekId === null) return;
    setBusy(true);
    setError(null);
    const { error: err } = await supabase
      .from("week_charts")
      .upsert(
        { week_id: weekId, chart_id: chart.id, submitted },
        { onConflict: "week_id,chart_id" },
      );
    setBusy(false);
    if (err) setError(`更新交榜狀態失敗：${err.message}`);
    else await loadWeekCharts();
  }

  async function toggleAllocation(chart: Chart, allocated: boolean) {
    if (!supabase || weekId === null) return;
    setBusy(true); setError(null);
    const { error: err } = allocated
      ? await supabase.from("week_charts").upsert(
          { week_id: weekId, chart_id: chart.id, submitted: false },
          { onConflict: "week_id,chart_id", ignoreDuplicates: true })
      : await supabase.from("week_charts").delete()
          .eq("week_id", weekId).eq("chart_id", chart.id);
    setBusy(false);
    if (err) setError(`更新榜分配失敗：${err.message}`);
    else { await loadWeekCharts(); setMessage(allocated ? `已分配「${chart.name}」到呢週。` : `已取消分配「${chart.name}」。`); }
  }

  // Canonical 推出年份 mapping: release_year, falling back to the
  // release_date year, then the earliest charted year.
  const releaseYearOf = useCallback((song: Song): number | null => {
    if (song.release_year) return song.release_year;
    if (song.release_date) {
      const y = Number(song.release_date.slice(0, 4));
      if (Number.isInteger(y)) return y;
    }
    const charted = songChartedYears[song.id] ?? [];
    return charted.length ? Math.min(...charted) : null;
  }, [songChartedYears]);

  function updateRow(index: number, field: "title"|"artist"|"collaborators", value: string) {
    setRows((prev) => {
      const next = prev.map((row, i) => (i === index ? { ...row, [field]: value } : row));
      if (field === "title" && !next[index].artist.trim()) {
        const allMatches = songs.filter(
          (s) => s.normalized_title === normalizeTitle(value),
        );
        const effYear = prev[index].year ?? songYear ?? weeks.find((w) => w.id === weekId)?.year;
        const yearMatches = typeof effYear === "number"
          ? allMatches.filter((s) => releaseYearOf(s) === effYear)
          : allMatches;
        const matches = yearMatches.length ? yearMatches : allMatches;
        if (matches.length === 1) {
          const artist = artists.find((a) => a.id === matches[0].primary_artist_id);
          if (artist) next[index] = { ...next[index], artist: artist.name };
          if (!next[index].collaborators.trim() && matches[0].collaborators) {
            next[index] = { ...next[index], collaborators: matches[0].collaborators };
          }
          const ry = releaseYearOf(matches[0]);
          if (ry) next[index] = { ...next[index], year: ry };
        }
      }
      return next;
    });
    setSaved(false);
  }


  async function saveArtistType() {
    if (!supabase || typeArtistId === null) return;
    setBusy(true); setError(null); setMessage(null);
    const { error: err } = await supabase.from("artists")
      .update({ artist_type: typeValue }).eq("id", typeArtistId);
    setBusy(false);
    if (err) { setError(`儲存歌手分類失敗：${err.message}`); return; }
    setArtists((prev) => prev.map((a) => a.id === typeArtistId ? { ...a, artist_type: typeValue } : a));
    setMessage("歌手分類已儲存。");
  }

  async function saveEntries() {
    if (!supabase || weekId === null || chartId === null) {
      setError("請先揀週數同會員榜。");
      return;
    }
    const filled = rows
      .map((row, i) => ({
        position: i + 1,
        title: row.title.trim(),
        artist: row.artist.trim(),
        collaborators: row.collaborators.trim(),
      }))
      .filter((row) => row.title || row.artist || row.collaborators);
    const incomplete = filled.find((row) => !row.title || !row.artist);
    if (incomplete) {
      setError(`第 ${incomplete.position} 位要同時填歌名同主唱歌手（合唱歌手可選）。`);
      return;
    }
    const seen = new Set<string>();
    for (const row of filled) {
      const key = `${normalizeTitle(row.title)}|${normalizeTitle(row.artist)}`;
      if (seen.has(key)) {
        setError(`「${row.title}」喺呢個榜重複咗。`);
        return;
      }
      seen.add(key);
    }

    setBusy(true);
    setError(null);
    setMessage(null);
    setSaved(false);
    try {
      const entries: { week_id: number; chart_id: number; song_id: number; position: number }[] = [];
      for (const row of filled) {
        let artist = artists.find(
          (a) => normalizeTitle(a.name) === normalizeTitle(row.artist),
        );
        if (!artist) {
          const { data, error: err } = await supabase
            .from("artists")
            .upsert({ name: row.artist }, { onConflict: "name" })
            .select("id, name")
            .single();
          if (err) throw new Error(`儲存歌手「${row.artist}」失敗：${err.message}`);
          artist = data as Artist;
        }

        const normalized = normalizeTitle(row.title);
        const { data: songData, error: songErr } = await supabase
          .from("songs")
          .upsert(
            {
              title: row.title,
              normalized_title: normalized,
              primary_artist_id: artist.id,
              collaborators: row.collaborators || null,
            },
            { onConflict: "normalized_title,primary_artist_id" },
          )
          .select("id")
          .single();
        if (songErr) throw new Error(`儲存歌曲「${row.title}」失敗：${songErr.message}`);
        const songId = (songData as { id: number }).id;

        const { error: linkErr } = await supabase
          .from("song_artists")
          .upsert(
            { song_id: songId, artist_id: artist.id, role: "primary", share: 1 },
            { onConflict: "song_id,artist_id", ignoreDuplicates: true },
          );
        if (linkErr) throw new Error(`連結歌曲歌手失敗：${linkErr.message}`);

        entries.push({ week_id: weekId, chart_id: chartId, song_id: songId, position: row.position });
      }

      const { error: deleteErr } = await supabase
        .from("chart_entries")
        .delete()
        .eq("week_id", weekId)
        .eq("chart_id", chartId);
      if (deleteErr) throw new Error(`清除舊入榜失敗：${deleteErr.message}`);

      if (entries.length > 0) {
        const { error: insertErr } = await supabase.from("chart_entries").insert(entries);
        if (insertErr) throw new Error(`儲存入榜失敗：${insertErr.message}`);
      }

      const { error: markErr } = await supabase
        .from("week_charts")
        .upsert(
          { week_id: weekId, chart_id: chartId, submitted: true },
          { onConflict: "week_id,chart_id" },
        );
      if (markErr) throw new Error(`標記已交榜失敗：${markErr.message}`);

      await Promise.all([loadBase(), loadWeekCharts(), loadEntries()]);
      setSaved(true);
      setMessage(`已儲存 ${entries.length} 首，聯榜分數已自動更新。`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "儲存失敗，請再試。");
    } finally {
      setBusy(false);
    }
  }

  if (!supabase) {
    return (
      <div className="notice">
        未設定 Supabase 環境變數（<code>NEXT_PUBLIC_SUPABASE_URL</code>／
        <code>NEXT_PUBLIC_SUPABASE_ANON_KEY</code>），管理員頁暫時用唔到。
      </div>
    );
  }

  if (!authReady) return <p className="muted">載入中…</p>;

  if (needsPassword && session) {
    return (
      <section className="admin-card">
        <h2>設定密碼</h2>
        <p className="muted">
          你經邀請／重設連結登入（{session.user.email}），請先設定密碼，之後就可以用電郵加密碼登入管理員介面。
        </p>
        <form onSubmit={handleSetPassword} className="admin-form">
          <label>
            新密碼
            <input
              type="password"
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              autoComplete="new-password"
              required
            />
          </label>
          <label>
            確認新密碼
            <input
              type="password"
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              autoComplete="new-password"
              required
            />
          </label>
          {error && <p className="admin-error">{error}</p>}
          <button type="submit" disabled={busy}>{busy ? "設定中…" : "設定密碼"}</button>
        </form>
      </section>
    );
  }

  if (!session) {
    return (
      <section className="admin-card">
        <h2>管理員登入</h2>
        {(linkError || needsPassword) && (
          <p className="admin-error">
            邀請／重設連結無效或已過期{linkError ? `（${linkError}）` : ""}。
            請喺 Supabase 後台 Authentication → Users 重新寄邀請電郵，
            再撳新連結設定密碼；如果已經設定咗密碼，可以直接喺下面登入。
          </p>
        )}
        <form onSubmit={handleLogin} className="admin-form">
          <label>
            電郵
            <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} required />
          </label>
          <label>
            密碼
            <input
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
            />
          </label>
          {error && <p className="admin-error">{error}</p>}
          <button type="submit" disabled={busy}>{busy ? "登入中…" : "登入"}</button>
        </form>
      </section>
    );
  }

  if (!isAdmin) {
    return (
      <section className="admin-card">
        <h2>冇權限</h2>
        <p>呢個帳戶（{session.user.email}）唔係管理員，唔可以入榜。</p>
        <button type="button" onClick={handleLogout}>登出</button>
      </section>
    );
  }

  const submittedIds = new Set(weekCharts.filter((w) => w.submitted).map((w) => w.chart_id));
  const allocatedIds = new Set(weekCharts.map((w) => w.chart_id));
  const selectedWeek = weeks.find((w) => w.id === weekId);
  const weekYearOptions = [...new Set([
    ...years.map((y) => y.year),
    ...weeks.map((w) => w.year),
  ])].sort((a, b) => b - a);
  const effectiveWeekYear = weekYear ?? selectedWeek?.year ?? weekYearOptions[0];
  const weeksInYear = weeks
    .filter((w) => w.year === effectiveWeekYear)
    .sort((a, b) => b.week - a.week);
  const chartsInWeekYear = effectiveWeekYear === undefined
    ? charts
    : charts.filter((c) => c.year === effectiveWeekYear);

  // Shared year <-> week selector, rendered both in the 週數 card and
  // inside 入榜編輯 (which previously had no week selector at all, so
  // the week could not be changed from the editor). Both instances
  // drive the same weekYear/weekId state and stay in sync.
  const weekSelector = (
    <>
      <label>
        年份
        <select
          aria-label="年份"
          value={effectiveWeekYear ?? ""}
          onChange={(e) => {
            const nextYear = Number(e.target.value);
            setWeekYear(nextYear);
            // Map to that year's latest week; no weeks -> 暫無週數.
            const latest = weeks
              .filter((w) => w.year === nextYear)
              .sort((a, b) => b.week - a.week)[0];
            setWeekId(latest?.id ?? null);
          }}
        >
          <option value="" disabled>— 揀年份 —</option>
          {weekYearOptions.map((y) => (
            <option key={y} value={y}>{y} 年</option>
          ))}
        </select>
      </label>
      <label>
        週數
        <select
          aria-label="週數"
          value={selectedWeek && selectedWeek.year === effectiveWeekYear ? selectedWeek.id : ""}
          disabled={weeksInYear.length === 0}
          onChange={(e) => setWeekId(e.target.value ? Number(e.target.value) : null)}
        >
          <option value="" disabled>
            {weeksInYear.length === 0 ? "暫無週數" : "— 揀週數 —"}
          </option>
          {weeksInYear.map((w) => (
            <option key={w.id} value={w.id}>第 {w.week} 週</option>
          ))}
        </select>
      </label>
      {weeksInYear.length === 0 && effectiveWeekYear !== undefined && (
        <span className="muted">{effectiveWeekYear} 年暫無週數，可用右邊建立</span>
      )}
    </>
  );
  const missingCharts = charts.filter(
    (c) => c.active && allocatedIds.has(c.id) && !submittedIds.has(c.id) &&
      (!selectedWeek || c.year === selectedWeek.year),
  );
  const unallocatedCharts = charts.filter(
    (c) => c.active && !allocatedIds.has(c.id) &&
      (!selectedWeek || c.year === selectedWeek.year),
  );

  const effectiveSongYear: number | "all" =
    songYear ?? selectedWeek?.year ?? "all";
  const songYearOptions = [...new Set([
    ...songs.map((s) => releaseYearOf(s)).filter((y): y is number => y !== null),
    ...(selectedWeek ? [selectedWeek.year] : []),
  ])].sort((a, b) => b - a);
  const filteredSongs = effectiveSongYear === "all"
    ? songs
    : songs.filter((s) => releaseYearOf(s) === effectiveSongYear);
  const artistNameById = new Map(artists.map((a) => [a.id, a.name]));
  const rowYear = (row: EntryRow): number | "all" => row.year ?? effectiveSongYear;
  const songsForYear = (y: number | "all") => y === "all" ? songs : songs.filter((s) => releaseYearOf(s) === y);

  return (
    <div>
      <div className="admin-toolbar">
        <span className="muted">已登入：{session.user.email}</span>
        <button type="button" onClick={handleLogout}>登出</button>
      </div>
      <nav className="admin-group-nav" aria-label="管理員功能分組">
        <a href="/admin#admin-songs">歌曲</a>
        <a href="/admin#admin-artists">歌手</a>
        <a href="/admin#admin-allocation">榜分配</a>
        <a href="/admin#admin-active-dates">榜有效時間</a>
        <a href="/admin#admin-submissions">交榜情況</a>
        <a href="/admin#admin-credits">幕後 config</a>
        <a href="/admin#admin-entry">入榜編輯</a>
      </nav>
      {linkError && (
        <p className="admin-error">
          邀請／重設連結有錯誤（{linkError}），如需重設密碼請重新寄邀請電郵。
        </p>
      )}
      {error && <p className="admin-error">{error}</p>}
      {message && (
        <p className="admin-success">
          {message}
          {saved && (
            <>
              {" "}
              <Link href="/rankings">睇榜單名次 →</Link>
            </>
          )}
        </p>
      )}

      {section === "admin" && (<section className="admin-card" id="admin-allocation">
        <h2>榜分配（揀週數）</h2>
        <div className="admin-row">
          {weekSelector}
          <label>
            年份
            <input type="number" value={newYear} onChange={(e) => setNewYear(Number(e.target.value))} />
          </label>
          <label>
            週數
            <input
              type="number" min={1} max={53} value={newWeek}
              onChange={(e) => setNewWeek(Number(e.target.value))}
            />
          </label>
          <button type="button" onClick={createOrSelectWeek} disabled={busy}>
            建立／揀呢週
          </button>
        </div>
      </section>)}

      {(<section className="admin-card">
        <h2>年份</h2>
        <p className="muted">
          已有年份：{years.length ? years.map((y) => y.label && y.label !== String(y.year) ? `${y.year}（${y.label}）` : String(y.year)).join("、") : "未有"}
        </p>
        <div className="admin-row">
          <label>年份
            <input type="number" value={addYear} onChange={(e) => {
              const y = Number(e.target.value);
              setAddYear(y);
              if (Number.isInteger(y)) { setAddYearFrom(`${y}-01-01`); setAddYearTo(`${y}-12-31`); }
            }} />
          </label>
          <label>標籤（可選）
            <input value={addYearLabel} onChange={(e) => setAddYearLabel(e.target.value)} placeholder="例如 2027" />
          </label>
          <label>開始日期
            <input type="date" value={addYearFrom} onChange={(e) => setAddYearFrom(e.target.value)} />
          </label>
          <label>結束日期
            <input type="date" value={addYearTo} onChange={(e) => setAddYearTo(e.target.value)} />
          </label>
          <button type="button" onClick={addYearRow} disabled={busy}>新增／更新年份</button>
        </div>
      </section>)}

      <section className="admin-card" id="admin-active-dates">
        <span className="anchor" id="admin-submissions" />
        <h2>榜分配・榜有效時間・交榜情況{selectedWeek ? `（${selectedWeek.year} 年第 ${selectedWeek.week} 週）` : ""}</h2>
        <p className="muted">每行可改年份同生效期（form_active_date／to_active_date）；「分配／取消分配」決定呢週邊啲榜要交榜，交榜情況分已交／已分配待交／未分配。</p>
        {(<div className="admin-row">
          <label>
            新會員榜名稱
            <input value={newChartName} onChange={(e) => setNewChartName(e.target.value)} />
          </label>
          <label>
            類別
            <select
              value={newChartKind}
              onChange={(e) => setNewChartKind(e.target.value as "regular" | "rotating")}
            >
              <option value="regular">常規榜</option>
              <option value="rotating">輪流榜</option>
            </select>
          </label>
          <label>
            年份
            <input type="number" value={newChartYear} onChange={(e) => {
              const y = Number(e.target.value);
              setNewChartYear(y);
              if (Number.isInteger(y)) { setNewChartFrom(`${y}-01-01`); setNewChartTo(`${y}-12-31`); }
            }} />
          </label>
          <label>
            生效由（form_active_date）
            <input type="date" value={newChartFrom} onChange={(e) => setNewChartFrom(e.target.value)} />
          </label>
          <label>
            生效至（to_active_date）
            <input type="date" value={newChartTo} onChange={(e) => setNewChartTo(e.target.value)} />
          </label>
          <button type="button" onClick={addChart} disabled={busy}>新增會員榜</button>
        </div>)}
        <p className="muted">會員榜每年變更：同一榜名可以喺唔同年份各有一行，靠年份同生效期區分。</p>
        {charts.length === 0 ? (
          <p className="muted">未有會員榜，先新增。</p>
        ) : (
          <ul className="admin-chart-list">
            {charts.map((chart) => {
              const submitted = submittedIds.has(chart.id);
              return (
                <li key={chart.id}>
                  <span>
                    {chart.name}
                    <span className="muted">
                      （{chart.year} 年・{chart.kind === "rotating" ? "輪流榜" : "常規榜"}
                      {chart.form_active_date || chart.to_active_date
                        ? `・${chart.form_active_date ?? "…"} 至 ${chart.to_active_date ?? "…"}`
                        : ""}
                      {chart.active ? "" : "・已停用"}）
                    </span>
                  </span>
                  {(<span className="admin-row" style={{ margin: 0 }}>
                    <label>年份
                      <input type="number" style={{ width: 80 }}
                        value={chartEdits[chart.id]?.year ?? chart.year}
                        onChange={(e) => setChartEdits((prev) => ({
                          ...prev,
                          [chart.id]: { ...(prev[chart.id] ?? { year: chart.year, form_active_date: chart.form_active_date ?? "", to_active_date: chart.to_active_date ?? "" }), year: Number(e.target.value) },
                        }))} />
                    </label>
                    <label>由
                      <input type="date"
                        value={chartEdits[chart.id]?.form_active_date ?? ""}
                        onChange={(e) => setChartEdits((prev) => ({
                          ...prev,
                          [chart.id]: { ...(prev[chart.id] ?? { year: chart.year, form_active_date: "", to_active_date: chart.to_active_date ?? "" }), form_active_date: e.target.value },
                        }))} />
                    </label>
                    <label>至
                      <input type="date"
                        value={chartEdits[chart.id]?.to_active_date ?? ""}
                        onChange={(e) => setChartEdits((prev) => ({
                          ...prev,
                          [chart.id]: { ...(prev[chart.id] ?? { year: chart.year, form_active_date: chart.form_active_date ?? "", to_active_date: "" }), to_active_date: e.target.value },
                        }))} />
                    </label>
                    <button type="button" disabled={busy} onClick={() => saveChartActive(chart)}>
                      儲存年份／生效期
                    </button>
                  </span>)}
                  {section === "admin" && (<>
                  <span className={submitted ? "admin-submitted" : allocatedIds.has(chart.id) ? "admin-missing" : "muted"}>
                    {weekId === null ? "未揀週數" : submitted ? "已交" : allocatedIds.has(chart.id) ? "已分配・待交" : "未分配"}
                  </span>
                  <button type="button" disabled={busy || weekId === null}
                    onClick={() => toggleAllocation(chart, !allocatedIds.has(chart.id))}>
                    {allocatedIds.has(chart.id) ? "取消分配" : "分配到呢週"}
                  </button>
                  <button
                    type="button"
                    disabled={busy || weekId === null}
                    onClick={() => toggleSubmitted(chart, !submitted)}
                  >
                    {submitted ? "標記欠交" : "標記已交"}
                  </button>
                  <button type="button" onClick={() => setChartId(chart.id)}>入榜</button>
                  </>)}
                </li>
              );
            })}
          </ul>
        )}
        {section === "admin" && weekId !== null && (
          <p className="muted">
            交榜情況：已交 {submittedIds.size}・已分配待交（{missingCharts.length}）：
            {missingCharts.length ? missingCharts.map((c) => c.name).join("、") : "冇"}
            ・未分配（{unallocatedCharts.length}）：
            {unallocatedCharts.length ? unallocatedCharts.map((c) => c.name).join("、") : "冇"}
          </p>
        )}
      </section>


      {section === "admin" && supabase && (
        <PendingSubmissions supabase={supabase} />
      )}

      {section === "admin" && supabase && (
        <CreditConfig supabase={supabase} artists={artists} />
      )}

      {section === "admin" && supabase && (
        <SongArtistEditor
          supabase={supabase}
          artists={artists}
          songs={songs}
          onChanged={loadBase}
        />
      )}

      {section === "admin" && (<ForumImport
        supabase={supabase}
        charts={charts}
        artists={artists}
        songs={songs}
        defaultYear={selectedWeek?.year ?? now.getFullYear()}
        defaultWeek={selectedWeek ? Math.min(53, selectedWeek.week + 1) : 1}
        onImported={async () => { await Promise.all([loadBase(), loadWeekCharts()]); }}
      />)}

      {(<section className="admin-card" id="admin-artist-types">
        <h2>歌手分類</h2>
        <div className="admin-row">
          <label>歌手
            <select value={typeArtistId ?? ""} onChange={(e) => {
              const id = e.target.value ? Number(e.target.value) : null;
              setTypeArtistId(id);
              const a = artists.find((x) => x.id === id);
              setTypeValue(a?.artist_type ?? "unknown");
            }}>
              <option value="">— 揀歌手 —</option>
              {artists.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
            </select>
          </label>
          <label>分類
            <select value={typeValue} onChange={(e) => setTypeValue(e.target.value)}>
              <option value="male">男歌手</option>
              <option value="female">女歌手</option>
              <option value="group">組合</option>
              <option value="mixed">合作</option>
              <option value="unknown">未分類</option>
            </select>
          </label>
          <button type="button" onClick={saveArtistType} disabled={busy || typeArtistId === null}>儲存分類</button>
        </div>
        <p className="muted">未分類歌手：{artists.filter((a) => !a.artist_type || a.artist_type === "unknown").map((a) => a.name).join("、") || "冇"}</p>
      </section>)}

      {supabase && (
        <SongReleaseYear
          supabase={supabase}
          artists={artists}
          songs={songs}
          years={years.map((y) => y.year)}
          onChanged={loadBase}
        />
      )}

      {supabase && (
        <ArtistMapping
          supabase={supabase}
          artists={artists}
          songs={songs}
          onChanged={loadBase}
        />
      )}

      {section === "admin" && (<section className="admin-card" id="admin-entry">
        <h2>入榜編輯{selectedWeek ? `（${selectedWeek.year} 年第 ${selectedWeek.week} 週）` : ""}</h2>
        <div className="admin-row">
          {weekSelector}
          <label>
            會員榜
            <select
              value={chartId ?? ""}
              onChange={(e) => setChartId(e.target.value ? Number(e.target.value) : null)}
            >
              <option value="">— 揀會員榜 —</option>
              {chartsInWeekYear.map((c) => (
                <option key={c.id} value={c.id}>{c.name}（{c.year}）</option>
              ))}
            </select>
          </label>
          {chartsInWeekYear.length === 0 && effectiveWeekYear !== undefined && (
            <span className="muted">{effectiveWeekYear} 年未有會員榜，去榜單頁加入</span>
          )}
          <label>
            全部名次推出年份（預設）
            <select
              value={String(effectiveSongYear)}
              onChange={(e) => { const v = e.target.value === "all" ? "all" as const : Number(e.target.value); setSongYear(v); setRows((prev) => prev.map((r) => ({ ...r, year: v }))); }}
            >
              <option value="all">全部年份</option>
              {songYearOptions.map((y) => (
                <option key={y} value={y}>{y} 年</option>
              ))}
            </select>
          </label>
          <span className="muted">
            歌名建議：{filteredSongs.length} 首
            {effectiveSongYear === "all" ? "（全部）" : `（${effectiveSongYear} 年推出）`}
            ；新歌可直接打字
          </span>
        </div>
        <p className="muted">
          逐位填歌名、主唱歌手同合唱歌手（可選；頭 10 位計 12–3 分，11–20 位記錄但唔計分）。
          已有歌曲會自動配對，冇就新建。儲存會取代呢個榜今週嘅入榜。
        </p>
        {rows.map((row, i) => (
          <datalist key={i} id={`song-titles-${i}`}>
            {songsForYear(rowYear(row)).map((s) => (
              <option key={s.id} value={s.title} label={[artistNameById.get(s.primary_artist_id), releaseYearOf(s)].filter(Boolean).join("・")} />
            ))}
          </datalist>
        ))}
        <datalist id="artist-names">
          {artists.map((a) => (
            <option key={a.id} value={a.name} />
          ))}
        </datalist>
        <table className="chart admin-entries">
          <thead>
            <tr><th className="num">名次</th><th>推出年份</th><th>歌名</th><th>主唱歌手</th><th>合唱歌手（可選）</th><th className="num">分數</th></tr>
          </thead>
          <tbody>
            {rows.map((row, i) => (
              <tr key={i}>
                <td className="num">{i + 1}</td>
                <td>
                  <select aria-label={`第 ${i+1} 位推出年份`} value={String(rowYear(row))}
                    onChange={(e) => { const v = e.target.value === "all" ? "all" as const : Number(e.target.value); setRows((prev) => prev.map((r, j) => j === i ? { ...r, year: v } : r)); }}>
                    <option value="all">全部</option>
                    {songYearOptions.map((y) => <option key={y} value={y}>{y}</option>)}
                  </select>
                </td>
                <td>
                  <input
                    list={`song-titles-${i}`} value={row.title} placeholder="歌名"
                    onChange={(e) => updateRow(i, "title", e.target.value)}
                  />
                </td>
                <td>
                  <input
                    list="artist-names" value={row.artist} placeholder="主唱歌手"
                    onChange={(e) => updateRow(i, "artist", e.target.value)}
                  />
                </td>
                <td>
                  <input
                    value={row.collaborators} placeholder="合唱歌手"
                    onChange={(e) => updateRow(i, "collaborators", e.target.value)}
                  />
                </td>
                <td className="num">{i < 10 ? 12 - i : 0}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <div className="admin-row">
          <button
            type="button" onClick={saveEntries}
            disabled={busy || weekId === null || chartId === null}
          >
            {busy ? "儲存中…" : "儲存入榜"}
          </button>
          <Link href="/rankings">睇榜單名次 →</Link>
        </div>
      </section>)}
    </div>
  );
}
