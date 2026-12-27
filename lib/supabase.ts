import { createClient, type SupabaseClient } from "@supabase/supabase-js";

export function getSupabase(): SupabaseClient | null {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !anonKey) return null;
  return createClient(url, anonKey);
}

export function normalizeTitle(value: string): string {
  return value.normalize("NFKC").trim().toLowerCase().replace(/\s+/g, " ");
}

export type RankingRow = {
  rank: number;
  title: string;
  artist: string;
  collaborators: string | null;
  chartCount: number;
  champions: number;
  runnersUp: number;
  thirds: number;
  totalPoints: number;
};

export type WeekInfo = { year: number; week: number };

type WeeklyRankingRecord = {
  song_id: number;
  total_points: number;
  chart_count: number;
  champions: number;
  runners_up: number;
  thirds: number;
  best_position: number;
  rank: number;
};

type SongRecord = {
  id: number;
  title: string;
  collaborators: string | null;
  artists: { name: string } | { name: string }[] | null;
};

export async function getLatestRanking(): Promise<
  | { status: "not-configured" }
  | { status: "empty"; week: WeekInfo | null }
  | { status: "error"; message: string }
  | { status: "ok"; week: WeekInfo; rows: RankingRow[] }
> {
  const supabase = getSupabase();
  if (!supabase) return { status: "not-configured" };

  const { data: weeks, error: weekError } = await supabase
    .from("weeks")
    .select("id, year, week")
    .order("year", { ascending: false })
    .order("week", { ascending: false })
    .limit(1);
  if (weekError) return { status: "error", message: weekError.message };
  if (!weeks || weeks.length === 0) return { status: "empty", week: null };

  const latest = weeks[0] as { id: number; year: number; week: number };

  const { data: ranking, error: rankingError } = await supabase
    .from("weekly_ranking")
    .select(
      "song_id, total_points, chart_count, champions, runners_up, thirds, best_position, rank",
    )
    .eq("week_id", latest.id)
    .order("rank", { ascending: true })
    .order("total_points", { ascending: false });
  if (rankingError) return { status: "error", message: rankingError.message };
  if (!ranking || ranking.length === 0) {
    return { status: "empty", week: { year: latest.year, week: latest.week } };
  }

  const records = ranking as WeeklyRankingRecord[];
  const songIds = records.map((r) => r.song_id);
  const { data: songs, error: songError } = await supabase
    .from("songs")
    .select("id, title, collaborators, artists:primary_artist_id(name)")
    .in("id", songIds);
  if (songError) return { status: "error", message: songError.message };

  const songMap = new Map<number, SongRecord>();
  for (const song of (songs ?? []) as SongRecord[]) songMap.set(song.id, song);

  const rows: RankingRow[] = records.map((r) => {
    const song = songMap.get(r.song_id);
    const artistField = song?.artists;
    const artist = Array.isArray(artistField)
      ? (artistField[0]?.name ?? "—")
      : (artistField?.name ?? "—");
    return {
      rank: r.rank,
      title: song?.title ?? `#${r.song_id}`,
      artist,
      collaborators: song?.collaborators ?? null,
      chartCount: r.chart_count,
      champions: r.champions,
      runnersUp: r.runners_up,
      thirds: r.thirds,
      totalPoints: r.total_points,
    };
  });

  return {
    status: "ok",
    week: { year: latest.year, week: latest.week },
    rows,
  };
}

export type ArtistType = "male" | "female" | "group" | "mixed" | "unknown";
export const ARTIST_TYPE_LABEL: Record<ArtistType, string> = {
  male: "男歌手", female: "女歌手", group: "組合", mixed: "合作", unknown: "未分類",
};

export type SongSummary = {
  id: number; title: string; artist: string; collaborators: string | null; artistType: ArtistType;
  years: number[]; cumulativePoints: number; champions: number;
  weeksCharted: number; bestRank: number | null;
  latestYear: number | null; latestWeek: number | null;
  latestRank: number | null; latestPoints: number | null;
  releaseDate: string | null; language: string | null;
};

function artistName(field: unknown): string {
  if (Array.isArray(field)) return field[0]?.name ?? "—";
  return (field as { name?: string } | null)?.name ?? "—";
}
function artistTypeOf(field: unknown): ArtistType {
  const t = Array.isArray(field) ? field[0]?.artist_type : (field as { artist_type?: string } | null)?.artist_type;
  return (["male","female","group","mixed"].includes(t ?? "") ? t : "unknown") as ArtistType;
}

export async function getSongs(): Promise<
  | { status: "not-configured" } | { status: "empty" }
  | { status: "error"; message: string }
  | { status: "ok"; songs: SongSummary[]; years: number[]; artists: string[] }
> {
  const supabase = getSupabase();
  if (!supabase) return { status: "not-configured" };
  const [songsRes, rankingRes, weeksRes] = await Promise.all([
    supabase.from("songs").select("id, title, collaborators, release_date, language, artists:primary_artist_id(name, artist_type)"),
    supabase.from("weekly_ranking").select("week_id, song_id, total_points, champions, rank"),
    supabase.from("weeks").select("id, year, week"),
  ]);
  if (songsRes.error) return { status: "error", message: songsRes.error.message };
  if (rankingRes.error) return { status: "error", message: rankingRes.error.message };
  if (weeksRes.error) return { status: "error", message: weeksRes.error.message };
  const songs = songsRes.data ?? [];
  if (songs.length === 0) return { status: "empty" };
  const weekMap = new Map((weeksRes.data ?? []).map((w: any) => [w.id, w]));
  type Agg = { points: number; champions: number; weekIds: Set<number>; years: Set<number>; bestRank: number | null; latestKey: number; latestYear: number | null; latestWeek: number | null; latestRank: number | null; latestPoints: number | null };
  const agg = new Map<number, Agg>();
  for (const r of (rankingRes.data ?? []) as any[]) {
    const w = weekMap.get(r.week_id); if (!w) continue;
    const a = agg.get(r.song_id) ?? { points: 0, champions: 0, weekIds: new Set(), years: new Set(), bestRank: null, latestKey: -1, latestYear: null, latestWeek: null, latestRank: null, latestPoints: null };
    a.points += r.total_points; a.champions += r.champions;
    a.weekIds.add(r.week_id); a.years.add(w.year);
    a.bestRank = a.bestRank === null ? r.rank : Math.min(a.bestRank, r.rank);
    const key = w.year * 100 + w.week;
    if (key > a.latestKey) { a.latestKey = key; a.latestYear = w.year; a.latestWeek = w.week; a.latestRank = r.rank; a.latestPoints = r.total_points; }
    agg.set(r.song_id, a);
  }
  const summaries: SongSummary[] = (songs as any[]).map((s) => {
    const a = agg.get(s.id);
    return {
      id: s.id, title: s.title, artist: artistName(s.artists), collaborators: s.collaborators ?? null, artistType: artistTypeOf(s.artists),
      years: a ? [...a.years].sort((x, y) => y - x) : [],
      cumulativePoints: a?.points ?? 0, champions: a?.champions ?? 0,
      weeksCharted: a?.weekIds.size ?? 0, bestRank: a?.bestRank ?? null,
      latestYear: a?.latestYear ?? null, latestWeek: a?.latestWeek ?? null,
      latestRank: a?.latestRank ?? null, latestPoints: a?.latestPoints ?? null,
      releaseDate: s.release_date ?? null, language: s.language ?? null,
    };
  });
  const years = [...new Set(summaries.flatMap((s) => [...s.years, ...(s.releaseDate ? [Number(s.releaseDate.slice(0, 4))] : [])]))].sort((a, b) => b - a);
  const artists = [...new Set(summaries.map((s) => s.artist))].sort((a, b) => a.localeCompare(b, "zh-Hant"));
  return { status: "ok", songs: summaries, years, artists };
}

export type SongDetail = {
  summary: SongSummary;
  history: { year: number; week: number; rank: number; points: number; chartCount: number; champions: number }[];
  latestCharts: { chart: string; position: number; points: number }[];
  latestYear: number | null; latestWeek: number | null;
};

export async function getSongDetail(id: number): Promise<
  | { status: "not-configured" } | { status: "not-found" }
  | { status: "error"; message: string } | { status: "ok"; detail: SongDetail }
> {
  const supabase = getSupabase();
  if (!supabase) return { status: "not-configured" };
  const { data: song, error } = await supabase.from("songs")
    .select("id, title, collaborators, release_date, language, artists:primary_artist_id(name, artist_type)").eq("id", id).maybeSingle();
  if (error) return { status: "error", message: error.message };
  if (!song) return { status: "not-found" };
  const [rankingRes, weeksRes] = await Promise.all([
    supabase.from("weekly_ranking").select("week_id, total_points, chart_count, champions, rank").eq("song_id", id),
    supabase.from("weeks").select("id, year, week"),
  ]);
  if (rankingRes.error) return { status: "error", message: rankingRes.error.message };
  if (weeksRes.error) return { status: "error", message: weeksRes.error.message };
  const weekMap = new Map((weeksRes.data ?? []).map((w: any) => [w.id, w]));
  const history = ((rankingRes.data ?? []) as any[])
    .map((r) => { const w = weekMap.get(r.week_id); return w ? { year: w.year, week: w.week, rank: r.rank, points: r.total_points, chartCount: r.chart_count, champions: r.champions, weekId: r.week_id } : null; })
    .filter(Boolean)
    .sort((a: any, b: any) => b.year - a.year || b.week - a.week) as any[];
  const latest = history[0] ?? null;
  let latestCharts: SongDetail["latestCharts"] = [];
  if (latest) {
    const { data: entries, error: eErr } = await supabase.from("chart_entries")
      .select("position, points, charts:chart_id(name)").eq("song_id", id).eq("week_id", latest.weekId)
      .order("position", { ascending: true });
    if (eErr) return { status: "error", message: eErr.message };
    latestCharts = ((entries ?? []) as any[]).map((e) => ({ chart: artistName(e.charts), position: e.position, points: e.points }));
  }
  const summary: SongSummary = {
    id: (song as any).id, title: (song as any).title, artist: artistName((song as any).artists),
    collaborators: (song as any).collaborators ?? null,
    artistType: artistTypeOf((song as any).artists),
    years: [...new Set(history.map((h) => h.year))].sort((a, b) => b - a),
    cumulativePoints: history.reduce((s, h) => s + h.points, 0),
    champions: history.reduce((s, h) => s + h.champions, 0),
    weeksCharted: history.length,
    bestRank: history.length ? Math.min(...history.map((h) => h.rank)) : null,
    latestYear: latest?.year ?? null, latestWeek: latest?.week ?? null,
    latestRank: latest?.rank ?? null, latestPoints: latest?.points ?? null,
    releaseDate: (song as any).release_date ?? null, language: (song as any).language ?? null,
  };
  return { status: "ok", detail: { summary, history: history.map(({ weekId, ...h }) => h), latestCharts, latestYear: latest?.year ?? null, latestWeek: latest?.week ?? null } };
}

export type WeekRow = { id: number; year: number; week: number };
export type ChartRow = { id: number; name: string; owner_name: string | null; kind: string; active: boolean; year: number; form_active_date: string | null; to_active_date: string | null };
export type YearRow = { year: number; starts_on: string | null; ends_on: string | null; label: string | null };

export async function getYears(): Promise<YearRow[]> {
  const supabase = getSupabase(); if (!supabase) return [];
  const { data } = await supabase.from("years").select("year, starts_on, ends_on, label")
    .order("year", { ascending: false });
  return (data ?? []) as YearRow[];
}

export async function getWeeks(): Promise<WeekRow[]> {
  const supabase = getSupabase(); if (!supabase) return [];
  const { data } = await supabase.from("weeks").select("id, year, week")
    .order("year", { ascending: false }).order("week", { ascending: false });
  return (data ?? []) as WeekRow[];
}

export async function getRanking(year?: number, week?: number) {
  const supabase = getSupabase();
  if (!supabase) return { status: "not-configured" as const };
  const weeks = await getWeeks();
  if (!weeks.length) return { status: "empty" as const, week: null, weeks };
  const target = weeks.find((w) => w.year === year && w.week === week) ?? weeks[0];
  const { data: ranking, error } = await supabase.from("weekly_ranking")
    .select("song_id, total_points, chart_count, champions, runners_up, thirds, best_position, rank")
    .eq("week_id", target.id).order("rank", { ascending: true });
  if (error) return { status: "error" as const, message: error.message, weeks };
  if (!ranking?.length) return { status: "empty" as const, week: { year: target.year, week: target.week }, weeks };
  const records = ranking as WeeklyRankingRecord[];
  const { data: songs, error: songError } = await supabase.from("songs")
    .select("id, title, collaborators, artists:primary_artist_id(name)")
    .in("id", records.map((r) => r.song_id));
  if (songError) return { status: "error" as const, message: songError.message, weeks };
  const songMap = new Map<number, SongRecord>();
  for (const s of (songs ?? []) as SongRecord[]) songMap.set(s.id, s);
  const rows: RankingRow[] = records.map((r) => {
    const song = songMap.get(r.song_id);
    return { rank: r.rank, title: song?.title ?? `#${r.song_id}`, artist: artistName(song?.artists),
      collaborators: song?.collaborators ?? null, chartCount: r.chart_count, champions: r.champions,
      runnersUp: r.runners_up, thirds: r.thirds, totalPoints: r.total_points };
  });
  return { status: "ok" as const, week: { year: target.year, week: target.week }, rows, weeks };
}

export async function getCharts() {
  const supabase = getSupabase();
  if (!supabase) return { status: "not-configured" as const };
  const { data, error } = await supabase.from("charts")
    .select("id, name, owner_name, kind, active, year, form_active_date, to_active_date")
    .order("year", { ascending: false }).order("name");
  if (error) return { status: "error" as const, message: error.message };
  return { status: "ok" as const, charts: (data ?? []) as ChartRow[] };
}

export async function getChartDetail(id: number, year?: number, week?: number) {
  const supabase = getSupabase();
  if (!supabase) return { status: "not-configured" as const };
  const { data: chart, error } = await supabase.from("charts")
    .select("id, name, owner_name, kind, active, year, form_active_date, to_active_date").eq("id", id).maybeSingle();
  if (error) return { status: "error" as const, message: error.message };
  if (!chart) return { status: "not-found" as const };
  const weeks = (await getWeeks()).filter((w) => w.year === (chart as ChartRow).year);
  const target = weeks.find((w) => w.year === year && w.week === week) ?? null;
  let entries: { position: number; title: string; artist: string; collaborators: string | null; points: number }[] = [];
  let submitted: boolean | null = null;
  if (target) {
    const [entriesRes, wcRes] = await Promise.all([
      supabase.from("chart_entries").select("position, points, songs(title, collaborators, artists:primary_artist_id(name))")
        .eq("chart_id", id).eq("week_id", target.id).order("position"),
      supabase.from("week_charts").select("submitted").eq("chart_id", id).eq("week_id", target.id).maybeSingle(),
    ]);
    if (entriesRes.error) return { status: "error" as const, message: entriesRes.error.message };
    entries = ((entriesRes.data ?? []) as any[]).map((e) => ({
      position: e.position, points: e.points, title: e.songs?.title ?? "—",
      artist: artistName(e.songs?.artists), collaborators: e.songs?.collaborators ?? null }));
    submitted = wcRes.data?.submitted ?? (entries.length ? true : null);
  }
  return { status: "ok" as const, chart: chart as ChartRow, weeks, target, entries, submitted };
}
