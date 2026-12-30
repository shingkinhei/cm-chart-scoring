import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import {
  inferRotatingFillIns,
  type FillInChartRef,
  type FillInWeekEvent,
} from "./rotating-fillin";

export type { FillInChartRef, FillInWeekEvent };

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
  songId?: number;
  artistId?: number | null;
  title: string;
  artist: string;
  collaborators: string | null;
  chartCount: number;
  champions: number;
  runnersUp: number;
  thirds: number;
  totalPoints: number;
  prevRank?: number | null;
  delta?: number | null;
  isNew?: boolean;
  isReentry?: boolean;
  weeksOnChart?: number;
  peakRank?: number;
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
  primary_artist_id?: number | null;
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
  releaseDate: string | null; releaseYear: number | null; language: string | null;
  composer: string | null; lyricist: string | null; arranger: string | null; producer: string | null;
};

function artistName(field: unknown): string {
  if (Array.isArray(field)) return field[0]?.name ?? "—";
  return (field as { name?: string } | null)?.name ?? "—";
}
function artistTypeOf(field: unknown): ArtistType {
  const t = Array.isArray(field) ? field[0]?.artist_type : (field as { artist_type?: string } | null)?.artist_type;
  return (["male","female","group","mixed"].includes(t ?? "") ? t : "unknown") as ArtistType;
}

export type TimeRangeMode = "all" | "weeks" | "dates" | "release";

export type TimeRangeQuery = {
  mode?: TimeRangeMode;
  fromYear?: number;
  fromWeek?: number;
  toYear?: number;
  toWeek?: number;
  fromDate?: string;
  toDate?: string;
};

export type TimeRangeMeta = {
  active: boolean;
  mode: TimeRangeMode;
  label: string;
  includedWeeksCount: number;
  weeks: WeekRow[];
  fromYear?: number;
  fromWeek?: number;
  toYear?: number;
  toWeek?: number;
  fromDate?: string;
  toDate?: string;
};

export function parseTimeRangeParams(sp: {
  range?: string;
  fy?: string;
  fw?: string;
  ty?: string;
  tw?: string;
  fd?: string;
  td?: string;
}): TimeRangeQuery {
  const num = (v?: string) => (v !== undefined && v !== "" && Number.isFinite(Number(v)) ? Number(v) : undefined);
  const mode: TimeRangeMode =
    sp.range === "weeks" || sp.range === "dates" || sp.range === "release" ? sp.range : "all";
  return {
    mode,
    fromYear: num(sp.fy),
    fromWeek: num(sp.fw),
    toYear: num(sp.ty),
    toWeek: num(sp.tw),
    fromDate: sp.fd && /^\d{4}-\d{2}-\d{2}$/.test(sp.fd) ? sp.fd : undefined,
    toDate: sp.td && /^\d{4}-\d{2}-\d{2}$/.test(sp.td) ? sp.td : undefined,
  };
}

function resolveTimeRange(
  rawWeeks: { id: number; year: number; week: number; starts_on?: string | null }[],
  yearRows: YearRow[],
  range?: TimeRangeQuery,
): {
  includedWeekIds: Set<number> | null;
  releaseDateBounds: { from: string; to: string } | null;
  meta: TimeRangeMeta;
} {
  const sortedWeeks: WeekRow[] = rawWeeks
    .map((w) => ({ id: w.id, year: w.year, week: w.week }))
    .sort((a, b) => b.year - a.year || b.week - a.week);
  const mode: TimeRangeMode = range?.mode ?? "all";

  if (mode === "weeks" && sortedWeeks.length > 0) {
    const oldest = sortedWeeks[sortedWeeks.length - 1];
    const newest = sortedWeeks[0];
    let fy = range?.fromYear ?? oldest.year;
    let fw = range?.fromWeek ?? 1;
    let ty = range?.toYear ?? newest.year;
    let tw = range?.toWeek ?? 53;
    if (fy * 100 + fw > ty * 100 + tw) {
      [fy, fw, ty, tw] = [ty, tw, fy, fw];
    }
    const fromKey = fy * 100 + fw;
    const toKey = ty * 100 + tw;
    const matched = rawWeeks.filter((w) => {
      const k = w.year * 100 + w.week;
      return k >= fromKey && k <= toKey;
    });
    return {
      includedWeekIds: new Set(matched.map((w) => w.id)),
      releaseDateBounds: null,
      meta: {
        active: true,
        mode: "weeks",
        label: `${fy} 年第 ${fw} 週 至 ${ty} 年第 ${tw} 週`,
        includedWeeksCount: matched.length,
        weeks: sortedWeeks,
        fromYear: fy,
        fromWeek: fw,
        toYear: ty,
        toWeek: tw,
      },
    };
  }

  if (mode === "dates" && (range?.fromDate || range?.toDate)) {
    let fd = range?.fromDate ?? "1900-01-01";
    let td = range?.toDate ?? "2100-12-31";
    if (fd > td) [fd, td] = [td, fd];
    const fromMs = parseDateOnly(fd) ?? Date.UTC(1900, 0, 1);
    const toMs = parseDateOnly(td) ?? Date.UTC(2100, 11, 31);
    const yearStart = new Map<number, number>();
    for (const y of yearRows) {
      const ms = y.starts_on ? parseDateOnly(y.starts_on) : null;
      if (ms !== null) yearStart.set(y.year, ms);
    }
    const matched = rawWeeks.filter((w) => {
      const exact = w.starts_on ? parseDateOnly(w.starts_on) : null;
      const fromYearStart = yearStart.has(w.year)
        ? yearStart.get(w.year)! + (w.week - 1) * 7 * DAY_MS
        : null;
      const startMs = exact ?? fromYearStart ?? isoWeekStartMs(w.year, w.week);
      const endMs = startMs + 6 * DAY_MS;
      return endMs >= fromMs && startMs <= toMs;
    });
    return {
      includedWeekIds: new Set(matched.map((w) => w.id)),
      releaseDateBounds: null,
      meta: {
        active: true,
        mode: "dates",
        label: `${range?.fromDate ?? "最早"} 至 ${range?.toDate ?? "最新"}（上榜週期）`,
        includedWeeksCount: matched.length,
        weeks: sortedWeeks,
        fromDate: range?.fromDate,
        toDate: range?.toDate,
      },
    };
  }

  if (mode === "release" && (range?.fromDate || range?.toDate)) {
    let fd = range?.fromDate ?? "1900-01-01";
    let td = range?.toDate ?? "2100-12-31";
    if (fd > td) [fd, td] = [td, fd];
    return {
      includedWeekIds: null,
      releaseDateBounds: { from: fd, to: td },
      meta: {
        active: true,
        mode: "release",
        label: `${range?.fromDate ?? "最早"} 至 ${range?.toDate ?? "最新"}（派台日期）`,
        includedWeeksCount: sortedWeeks.length,
        weeks: sortedWeeks,
        fromDate: range?.fromDate,
        toDate: range?.toDate,
      },
    };
  }

  return {
    includedWeekIds: null,
    releaseDateBounds: null,
    meta: {
      active: false,
      mode: "all",
      label: "全部時間",
      includedWeeksCount: sortedWeeks.length,
      weeks: sortedWeeks,
    },
  };
}

export async function getSongs(range?: TimeRangeQuery): Promise<
  | { status: "not-configured" } | { status: "empty" }
  | { status: "error"; message: string }
  | { status: "ok"; songs: SongSummary[]; years: number[]; artists: string[]; timeRange: TimeRangeMeta }
> {
  const supabase = getSupabase();
  if (!supabase) return { status: "not-configured" };
  const [songsRes, rankingRes, weeksRes, yearRows] = await Promise.all([
    (async () => {
      const withCredits = await fetchAllRows<any>(supabase, (f, t) =>
        supabase
          .from("songs")
          .select("id, title, collaborators, release_date, release_year, language, composer, lyricist, arranger, producer, artists:primary_artist_id(name, artist_type)")
          .order("id")
          .range(f, t),
      );
      if (!withCredits.error) return withCredits;
      return fetchAllRows<any>(supabase, (f, t) =>
        supabase
          .from("songs")
          .select("id, title, collaborators, release_date, release_year, language, artists:primary_artist_id(name, artist_type)")
          .order("id")
          .range(f, t),
      );
    })(),
    fetchAllRows<any>(supabase, (f, t) =>
      supabase
        .from("weekly_ranking")
        .select("week_id, song_id, total_points, champions, rank")
        .order("week_id")
        .order("song_id")
        .range(f, t),
    ),
    (async () => {
      const withStart = await fetchAllRows<any>(supabase, (f, t) =>
        supabase.from("weeks").select("id, year, week, starts_on").order("id").range(f, t),
      );
      if (!withStart.error) return withStart;
      return fetchAllRows<any>(supabase, (f, t) =>
        supabase.from("weeks").select("id, year, week").order("id").range(f, t),
      );
    })(),
    getYears(),
  ]);
  if (songsRes.error) return { status: "error", message: songsRes.error };
  if (rankingRes.error) return { status: "error", message: rankingRes.error };
  if (weeksRes.error) return { status: "error", message: weeksRes.error };
  const songs = songsRes.rows;
  if (songs.length === 0) return { status: "empty" };

  const { includedWeekIds, releaseDateBounds, meta: timeRange } = resolveTimeRange(
    weeksRes.rows,
    yearRows,
    range,
  );
  const weekMap = new Map(weeksRes.rows.map((w: any) => [w.id, w]));
  type Agg = { points: number; champions: number; weekIds: Set<number>; years: Set<number>; bestRank: number | null; latestKey: number; latestYear: number | null; latestWeek: number | null; latestRank: number | null; latestPoints: number | null };
  const agg = new Map<number, Agg>();
  for (const r of rankingRes.rows as any[]) {
    if (includedWeekIds !== null && !includedWeekIds.has(r.week_id)) continue;
    const w = weekMap.get(r.week_id); if (!w) continue;
    const a = agg.get(r.song_id) ?? { points: 0, champions: 0, weekIds: new Set(), years: new Set(), bestRank: null, latestKey: -1, latestYear: null, latestWeek: null, latestRank: null, latestPoints: null };
    // Official annual method: only weeks ranked in the joint Top 10 count.
    if (r.rank <= 10) a.points += r.total_points;
    if (r.rank === 1) a.champions += 1;
    a.weekIds.add(r.week_id); a.years.add(w.year);
    a.bestRank = a.bestRank === null ? r.rank : Math.min(a.bestRank, r.rank);
    const key = w.year * 100 + w.week;
    if (key > a.latestKey) { a.latestKey = key; a.latestYear = w.year; a.latestWeek = w.week; a.latestRank = r.rank; a.latestPoints = r.total_points; }
    agg.set(r.song_id, a);
  }
  const summaries: SongSummary[] = (songs as any[])
    .filter((s) => {
      if (includedWeekIds !== null && !agg.has(s.id)) return false;
      if (releaseDateBounds !== null) {
        if (!s.release_date) return false;
        const d = String(s.release_date).slice(0, 10);
        if (d < releaseDateBounds.from || d > releaseDateBounds.to) return false;
      }
      return true;
    })
    .map((s) => {
      const a = agg.get(s.id);
      return {
        id: s.id, title: s.title, artist: artistName(s.artists), collaborators: s.collaborators ?? null, artistType: artistTypeOf(s.artists),
        years: a ? [...a.years].sort((x, y) => y - x) : [],
        cumulativePoints: a?.points ?? 0, champions: a?.champions ?? 0,
        weeksCharted: a?.weekIds.size ?? 0, bestRank: a?.bestRank ?? null,
        latestYear: a?.latestYear ?? null, latestWeek: a?.latestWeek ?? null,
        latestRank: a?.latestRank ?? null, latestPoints: a?.latestPoints ?? null,
        releaseDate: s.release_date ?? null,
        // Canonical release year; fallbacks keep pre-migration rows mapped.
        releaseYear: s.release_year ?? (s.release_date ? Number(s.release_date.slice(0, 4)) : null)
          ?? (a && a.years.size ? Math.min(...a.years) : null),
        language: s.language ?? null,
        composer: s.composer ?? null,
        lyricist: s.lyricist ?? null,
        arranger: s.arranger ?? null,
        producer: s.producer ?? null,
      };
    });
  const years = [...new Set(summaries.map((s) => s.releaseYear).filter((y): y is number => y !== null))].sort((a, b) => b - a);
  const artists = [...new Set(summaries.map((s) => s.artist))].sort((a, b) => a.localeCompare(b, "zh-Hant"));
  return { status: "ok", songs: summaries, years, artists, timeRange };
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
  let { data: song, error } = await supabase.from("songs")
    .select("id, title, collaborators, release_date, release_year, language, composer, lyricist, arranger, producer, artists:primary_artist_id(name, artist_type)").eq("id", id).maybeSingle();
  if (error && /composer|lyricist|arranger|producer|column/i.test(error.message)) {
    ({ data: song, error } = await supabase.from("songs")
      .select("id, title, collaborators, release_date, release_year, language, artists:primary_artist_id(name, artist_type)").eq("id", id).maybeSingle() as any);
  }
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
    // Official annual method: only joint-Top-10 weeks count; champions = joint #1 weeks.
    cumulativePoints: history.reduce((s, h) => s + (h.rank <= 10 ? h.points : 0), 0),
    champions: history.filter((h) => h.rank === 1).length,
    weeksCharted: history.length,
    bestRank: history.length ? Math.min(...history.map((h) => h.rank)) : null,
    latestYear: latest?.year ?? null, latestWeek: latest?.week ?? null,
    latestRank: latest?.rank ?? null, latestPoints: latest?.points ?? null,
    releaseDate: (song as any).release_date ?? null,
    releaseYear: (song as any).release_year
      ?? ((song as any).release_date ? Number(String((song as any).release_date).slice(0, 4)) : null)
      ?? (history.length ? Math.min(...history.map((h) => h.year)) : null),
    language: (song as any).language ?? null,
    composer: (song as any).composer ?? null,
    lyricist: (song as any).lyricist ?? null,
    arranger: (song as any).arranger ?? null,
    producer: (song as any).producer ?? null,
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
  const [weeks, yearRows] = await Promise.all([getWeeks(), getYears()]);
  // Year options come from the years table plus any year present in weeks.
  const years = [...new Set([...yearRows.map((y) => y.year), ...weeks.map((w) => w.year)])]
    .sort((a, b) => b - a);
  if (!weeks.length) {
    return { status: "empty" as const, week: null, weeks, years, requestedYear: year };
  }
  // Year <-> week mapping: a requested year only maps to its own weeks.
  // No week (or a week that does not belong to that year) -> latest week
  // of that year WITH ranking results, so a newly created empty week
  // (e.g. next year's week 1) does not become the landing page;
  // a year with no weeks -> empty, never another year's week.
  const { data: rankedWeeks } = await supabase.from("weekly_ranking")
    .select("week_id");
  const rankedWeekIds = new Set(
    (rankedWeeks ?? []).map((r: { week_id: number }) => r.week_id),
  );
  const latestRanked = (list: WeekRow[]) =>
    list.find((w) => rankedWeekIds.has(w.id)) ?? list[0];
  let target: WeekRow | undefined;
  if (year !== undefined && Number.isFinite(year)) {
    const weeksInYear = weeks.filter((w) => w.year === year);
    if (!weeksInYear.length) {
      return { status: "empty" as const, week: null, weeks, years, requestedYear: year };
    }
    target = weeksInYear.find((w) => w.week === week) ?? latestRanked(weeksInYear);
  } else {
    target = latestRanked(weeks);
  }
  const { data: ranking, error } = await supabase.from("weekly_ranking")
    .select("song_id, total_points, chart_count, champions, runners_up, thirds, best_position, rank")
    .eq("week_id", target.id).order("rank", { ascending: true });
  if (error) return { status: "error" as const, message: error.message, weeks, years };
  if (!ranking?.length) return { status: "empty" as const, week: { year: target.year, week: target.week }, weeks, years, requestedYear: year };
  const records = ranking as WeeklyRankingRecord[];
  const songIds = records.map((r) => r.song_id);

  // Determine previous ranked week chronologically before target
  const targetKey = target.year * 100 + target.week;
  const prevWeekRow = weeks.find(
    (w) => (w.year * 100 + w.week) < targetKey && rankedWeekIds.has(w.id),
  ) ?? null;
  const weekKeyById = new Map(weeks.map((w) => [w.id, w.year * 100 + w.week]));

  const [songsRes, prevRes, historyRes, entriesChartsRes] = await Promise.all([
    supabase.from("songs")
      .select("id, title, primary_artist_id, collaborators, artists:primary_artist_id(name)")
      .in("id", songIds),
    prevWeekRow
      ? supabase.from("weekly_ranking").select("song_id, rank").eq("week_id", prevWeekRow.id)
      : Promise.resolve({ data: [], error: null }),
    supabase.from("weekly_ranking").select("song_id, week_id, rank").in("song_id", songIds),
    supabase.from("chart_entries").select("chart_id").eq("week_id", target.id),
  ]);
  if (songsRes.error) return { status: "error" as const, message: songsRes.error.message, weeks, years };

  const songMap = new Map<number, SongRecord>();
  for (const s of (songsRes.data ?? []) as SongRecord[]) songMap.set(s.id, s);

  const prevRankMap = new Map<number, number>();
  for (const p of (prevRes.data ?? []) as { song_id: number; rank: number }[]) {
    prevRankMap.set(p.song_id, p.rank);
  }

  const wocMap = new Map<number, number>();
  const peakMap = new Map<number, number>();
  for (const h of (historyRes.data ?? []) as { song_id: number; week_id: number; rank: number }[]) {
    const wk = weekKeyById.get(h.week_id);
    if (wk === undefined || wk > targetKey) continue;
    wocMap.set(h.song_id, (wocMap.get(h.song_id) ?? 0) + 1);
    const prevPeak = peakMap.get(h.song_id);
    peakMap.set(h.song_id, prevPeak === undefined ? h.rank : Math.min(prevPeak, h.rank));
  }

  const submittedChartsCount = new Set(
    ((entriesChartsRes.data ?? []) as { chart_id: number }[]).map((e) => e.chart_id),
  ).size;

  const rows: RankingRow[] = records.map((r) => {
    const song = songMap.get(r.song_id);
    const prevRank = prevRankMap.get(r.song_id) ?? null;
    const woc = wocMap.get(r.song_id) ?? 1;
    const peakRank = peakMap.get(r.song_id) ?? r.rank;
    const isNew = prevRank === null && woc <= 1;
    const isReentry = prevRank === null && woc > 1;
    const delta = prevRank !== null ? prevRank - r.rank : null;
    return {
      rank: r.rank,
      songId: r.song_id,
      artistId: song?.primary_artist_id ?? null,
      title: song?.title ?? `#${r.song_id}`,
      artist: artistName(song?.artists),
      collaborators: song?.collaborators ?? null,
      chartCount: r.chart_count,
      champions: r.champions,
      runnersUp: r.runners_up,
      thirds: r.thirds,
      totalPoints: r.total_points,
      prevRank,
      delta,
      isNew,
      isReentry,
      weeksOnChart: woc,
      peakRank,
    };
  });
  return {
    status: "ok" as const,
    week: { year: target.year, week: target.week },
    prevWeek: prevWeekRow ? { year: prevWeekRow.year, week: prevWeekRow.week } : null,
    submittedChartsCount,
    rows,
    weeks,
    years,
  };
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
  // Year <-> week mapping: this chart belongs to one year, so only that
  // year's weeks map; no/invalid week -> latest week of the chart's year.
  const target = weeks.find((w) => w.year === year && w.week === week) ?? weeks[0] ?? null;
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

// ---- Artist <-> song mapping ----
// Lead: songs.primary_artist_id. Featuring: song_artists rows with
// role != 'primary', plus legacy songs.collaborators text credits that
// exactly match an artist name (pre-mapping imports).

export function splitCollaborators(value: string | null | undefined): string[] {
  if (!value) return [];
  return value
    .split(/\s*(?:\/|、|,|，|&|\+|feat\.?|ft\.?|featuring)\s*/i)
    .map((s) => s.trim())
    .filter(Boolean);
}

export function collaboratorsInclude(
  value: string | null | undefined,
  artistName: string,
): boolean {
  const target = normalizeTitle(artistName);
  return splitCollaborators(value).some((n) => normalizeTitle(n) === target);
}

/** Artist totals can land on .5 (featured = half points); show it only then. */
export function formatPoints(value: number): string {
  return Number.isInteger(value) ? String(value) : value.toFixed(1);
}

export type ArtistSongRole = "lead" | "featured";

export type ArtistMappedSong = {
  id: number; title: string; role: ArtistSongRole;
  leadArtist: string; collaborators: string | null;
  releaseDate: string | null; releaseYear: number | null;
  chartedYears: number[]; language: string | null;
  bestRank: number | null; totalPoints: number;
  /** Points credited to this artist: lead = full, featured = half. */
  creditedPoints: number;
  weeksCharted: number; champions: number;
};

export type ArtistSummary = {
  id: number; name: string; artistType: ArtistType; debutYear: number | null;
  leadCount: number; featuredCount: number; songCount: number;
  totalPoints: number; leadPoints: number; featuredPoints: number;
  bestRank: number | null;
};

async function loadArtistMappingData(range?: TimeRangeQuery) {
  const supabase = getSupabase();
  if (!supabase) return { status: "not-configured" as const };
  // Paginated: weekly_ranking alone is well over the 1000-row cap, and a
  // truncated read would silently understate artist totals.
  const [artistsRes, songsRes, linksRes, rankingRes, weeksRes, yearRows] = await Promise.all([
    fetchAllRows<any>(supabase, (f, t) => supabase.from("artists")
      .select("id, name, artist_type, debut_year").order("name").order("id").range(f, t)),
    fetchAllRows<any>(supabase, (f, t) => supabase.from("songs")
      .select("id, title, primary_artist_id, collaborators, release_date, release_year, language")
      .order("title").order("id").range(f, t)),
    fetchAllRows<any>(supabase, (f, t) => supabase.from("song_artists")
      .select("song_id, artist_id, role").order("song_id").order("artist_id").range(f, t)),
    fetchAllRows<any>(supabase, (f, t) => supabase.from("weekly_ranking")
      .select("week_id, song_id, total_points, champions, rank")
      .order("week_id").order("song_id").range(f, t)),
    (async () => {
      const withStart = await fetchAllRows<any>(supabase, (f, t) =>
        supabase.from("weeks").select("id, year, week, starts_on").order("id").range(f, t));
      if (!withStart.error) return withStart;
      return fetchAllRows<any>(supabase, (f, t) =>
        supabase.from("weeks").select("id, year, week").order("id").range(f, t));
    })(),
    getYears(),
  ]);
  const err = artistsRes.error ?? songsRes.error ?? linksRes.error ?? rankingRes.error ?? weeksRes.error;
  if (err) return { status: "error" as const, message: err };

  const { includedWeekIds, meta: timeRange } = resolveTimeRange(weeksRes.rows, yearRows, range);
  const weekYearById = new Map<number, number>(
    (weeksRes.rows as { id: number; year: number }[]).map((w) => [w.id, w.year]),
  );

  const artists = artistsRes.rows as { id: number; name: string; artist_type: string | null; debut_year: number | null }[];
  const songs = songsRes.rows as {
    id: number; title: string; primary_artist_id: number;
    collaborators: string | null; release_date: string | null;
    release_year: number | null; language: string | null;
  }[];
  const links = linksRes.rows as { song_id: number; artist_id: number; role: string }[];

  type Agg = { points: number; champions: number; weeks: number; bestRank: number | null; years: Set<number> };
  const agg = new Map<number, Agg>();
  for (const r of rankingRes.rows as any[]) {
    if (includedWeekIds !== null && !includedWeekIds.has(r.week_id)) continue;
    const a = agg.get(r.song_id) ?? { points: 0, champions: 0, weeks: 0, bestRank: null, years: new Set<number>() };
    if (r.rank <= 10) a.points += r.total_points;
    if (r.rank === 1) a.champions += 1;
    a.weeks += 1;
    a.bestRank = a.bestRank === null ? r.rank : Math.min(a.bestRank, r.rank);
    const wy = weekYearById.get(r.week_id);
    if (wy) a.years.add(wy);
    agg.set(r.song_id, a);
  }

  const artistNameById = new Map(artists.map((a) => [a.id, a.name]));
  const featuredIdsByArtist = new Map<number, Set<number>>();
  for (const l of links) {
    if (l.role === "primary") continue;
    (featuredIdsByArtist.get(l.artist_id) ?? featuredIdsByArtist.set(l.artist_id, new Set()).get(l.artist_id)!).add(l.song_id);
  }
  // Legacy collaborators text credits.
  for (const s of songs) {
    for (const name of splitCollaborators(s.collaborators)) {
      const match = artists.find((a) => normalizeTitle(a.name) === normalizeTitle(name));
      if (match && match.id !== s.primary_artist_id) {
        (featuredIdsByArtist.get(match.id) ?? featuredIdsByArtist.set(match.id, new Set()).get(match.id)!).add(s.id);
      }
    }
  }

  const mappedByArtist = new Map<number, ArtistMappedSong[]>();
  for (const artist of artists) {
    const featured = featuredIdsByArtist.get(artist.id) ?? new Set<number>();
    const mapped: ArtistMappedSong[] = [];
    for (const s of songs) {
      const role: ArtistSongRole | null =
        s.primary_artist_id === artist.id ? "lead" : featured.has(s.id) ? "featured" : null;
      if (!role) continue;
      if (includedWeekIds !== null && !agg.has(s.id)) continue;
      const a = agg.get(s.id);
      const chartedYears = a ? [...a.years].sort((x, y) => x - y) : [];
      const dateYear = s.release_date ? Number(s.release_date.slice(0, 4)) : null;
      const releaseYear = s.release_year ?? (dateYear && Number.isInteger(dateYear) ? dateYear : null);
      mapped.push({
        id: s.id, title: s.title, role,
        leadArtist: artistNameById.get(s.primary_artist_id) ?? "—",
        collaborators: s.collaborators ?? null,
        releaseDate: s.release_date ?? null,
        releaseYear,
        chartedYears,
        language: s.language ?? null,
        bestRank: a?.bestRank ?? null, totalPoints: a?.points ?? 0,
        // Official artist method: lead full points, featured half.
        creditedPoints: (a?.points ?? 0) * (role === "lead" ? 1 : 0.5),
        weeksCharted: a?.weeks ?? 0, champions: a?.champions ?? 0,
      });
    }
    mapped.sort((x, y) =>
      (x.role === y.role ? 0 : x.role === "lead" ? -1 : 1) ||
      y.totalPoints - x.totalPoints ||
      (y.releaseYear ?? 0) - (x.releaseYear ?? 0) ||
      (y.releaseDate ?? "").localeCompare(x.releaseDate ?? "") ||
      x.title.localeCompare(y.title, "zh-Hant"));
    mappedByArtist.set(artist.id, mapped);
  }
  return { status: "ok" as const, artists, mappedByArtist, timeRange };
}

export async function getArtists(range?: TimeRangeQuery) {
  const data = await loadArtistMappingData(range);
  if (data.status !== "ok") return data;
  const summaries: ArtistSummary[] = data.artists
    .map((a) => {
      const mapped = data.mappedByArtist.get(a.id) ?? [];
      const ranks = mapped.map((s) => s.bestRank).filter((r): r is number => r !== null);
      return {
        id: a.id, name: a.name,
        artistType: (["male", "female", "group", "mixed"].includes(a.artist_type ?? "")
          ? a.artist_type : "unknown") as ArtistType,
        debutYear: a.debut_year ?? null,
        leadCount: mapped.filter((s) => s.role === "lead").length,
        featuredCount: mapped.filter((s) => s.role === "featured").length,
        songCount: mapped.length,
        totalPoints: mapped.reduce((sum, s) => sum + s.creditedPoints, 0),
        leadPoints: mapped.filter((s) => s.role === "lead")
          .reduce((sum, s) => sum + s.creditedPoints, 0),
        featuredPoints: mapped.filter((s) => s.role === "featured")
          .reduce((sum, s) => sum + s.creditedPoints, 0),
        bestRank: ranks.length ? Math.min(...ranks) : null,
      };
    })
    .filter((a) => !data.timeRange.active || a.songCount > 0)
    .sort((x, y) =>
      data.timeRange.active
        ? y.totalPoints - x.totalPoints || y.songCount - x.songCount || x.name.localeCompare(y.name, "zh-Hant")
        : y.songCount - x.songCount || y.totalPoints - x.totalPoints || x.name.localeCompare(y.name, "zh-Hant"),
    );
  return { status: "ok" as const, artists: summaries, timeRange: data.timeRange };
}

export async function getArtistDetail(id: number) {
  const data = await loadArtistMappingData();
  if (data.status !== "ok") return data;
  const artist = data.artists.find((a) => a.id === id);
  if (!artist) return { status: "not-found" as const };
  return {
    status: "ok" as const,
    artist: {
      id: artist.id, name: artist.name,
      artistType: (["male", "female", "group", "mixed"].includes(artist.artist_type ?? "")
        ? artist.artist_type : "unknown") as ArtistType,
      debutYear: artist.debut_year ?? null,
    },
    songs: data.mappedByArtist.get(id) ?? [],
  };
}

// ---- 幕後人員資料庫（詞／曲／編／監查詢）----

export type CreditRoleStats = {
  songCount: number;
  points: number;
  champions: number;
  bestRank: number | null;
  topSong: { id: number; title: string; artist: string } | null;
};

export type CreditSummary = {
  name: string;
  roles: CreditRole[];
  byRole: Record<CreditRole, CreditRoleStats>;
  songCount: number;
  totalPoints: number;
  champions: number;
  bestRank: number | null;
  topSong: { id: number; title: string; artist: string } | null;
};

export type CreditDetailSong = {
  id: number;
  title: string;
  artist: string;
  collaborators: string | null;
  releaseYear: number | null;
  releaseDate: string | null;
  chartedYears: number[];
  roles: CreditRole[];
  rolePoints: Partial<Record<CreditRole, number>>;
  bestRank: number | null;
  weeksCharted: number;
  champions: number;
  songPoints: number;
};

const ALL_CREDIT_ROLES: CreditRole[] = ["lyricist", "composer", "arranger", "producer"];

function emptyRoleStats(): CreditRoleStats {
  return { songCount: 0, points: 0, champions: 0, bestRank: null, topSong: null };
}

export async function getCredits(range?: TimeRangeQuery) {
  const res = await getSongs(range);
  if (res.status === "not-configured") return { status: "not-configured" as const };
  if (res.status === "error") return { status: "error" as const, message: res.message };
  if (res.status === "empty") {
    const emptyRange: TimeRangeMeta = {
      active: false,
      mode: "all",
      label: "全部時間",
      includedWeeksCount: 0,
      weeks: [],
    };
    return {
      status: "ok" as const,
      credits: [] as CreditSummary[],
      creditedSongCount: 0,
      totalSongCount: 0,
      timeRange: emptyRange,
    };
  }

  type Acc = {
    name: string;
    byRole: Record<CreditRole, CreditRoleStats & { topPts: number }>;
    songIds: Set<number>;
    totalPoints: number;
    champions: number;
    bestRank: number | null;
    topPts: number;
    topSong: { id: number; title: string; artist: string } | null;
  };

  const map = new Map<string, Acc>();
  let creditedSongCount = 0;

  for (const s of res.songs) {
    let songHasCredit = false;
    for (const role of ALL_CREDIT_ROLES) {
      const rawNames = splitCollaborators(s[role]);
      if (rawNames.length === 0) continue;
      songHasCredit = true;
      const seenInRole = new Map<string, string>();
      for (const n of rawNames) {
        const key = normalizeTitle(n);
        if (key && !seenInRole.has(key)) seenInRole.set(key, n.trim());
      }
      const share = seenInRole.size > 0 ? 1 / seenInRole.size : 0;
      const rolePts = s.cumulativePoints * share;

      for (const [key, displayName] of seenInRole.entries()) {
        let acc = map.get(key);
        if (!acc) {
          acc = {
            name: displayName,
            byRole: {
              lyricist: { ...emptyRoleStats(), topPts: -1 },
              composer: { ...emptyRoleStats(), topPts: -1 },
              arranger: { ...emptyRoleStats(), topPts: -1 },
              producer: { ...emptyRoleStats(), topPts: -1 },
            },
            songIds: new Set(),
            totalPoints: 0,
            champions: 0,
            bestRank: null,
            topPts: -1,
            topSong: null,
          };
          map.set(key, acc);
        }

        const rs = acc.byRole[role];
        rs.songCount += 1;
        rs.points += rolePts;
        rs.champions += s.champions;
        if (s.bestRank !== null) {
          rs.bestRank = rs.bestRank === null ? s.bestRank : Math.min(rs.bestRank, s.bestRank);
        }
        if (s.cumulativePoints > rs.topPts) {
          rs.topPts = s.cumulativePoints;
          rs.topSong = { id: s.id, title: s.title, artist: s.artist };
        }

        if (!acc.songIds.has(s.id)) {
          acc.songIds.add(s.id);
          acc.totalPoints += s.cumulativePoints;
          acc.champions += s.champions;
          if (s.bestRank !== null) {
            acc.bestRank = acc.bestRank === null ? s.bestRank : Math.min(acc.bestRank, s.bestRank);
          }
          if (s.cumulativePoints > acc.topPts) {
            acc.topPts = s.cumulativePoints;
            acc.topSong = { id: s.id, title: s.title, artist: s.artist };
          }
        }
      }
    }
    if (songHasCredit) creditedSongCount += 1;
  }

  const credits: CreditSummary[] = [...map.values()]
    .map((acc) => ({
      name: acc.name,
      roles: ALL_CREDIT_ROLES.filter((r) => acc.byRole[r].songCount > 0),
      byRole: {
        lyricist: {
          songCount: acc.byRole.lyricist.songCount,
          points: acc.byRole.lyricist.points,
          champions: acc.byRole.lyricist.champions,
          bestRank: acc.byRole.lyricist.bestRank,
          topSong: acc.byRole.lyricist.topSong,
        },
        composer: {
          songCount: acc.byRole.composer.songCount,
          points: acc.byRole.composer.points,
          champions: acc.byRole.composer.champions,
          bestRank: acc.byRole.composer.bestRank,
          topSong: acc.byRole.composer.topSong,
        },
        arranger: {
          songCount: acc.byRole.arranger.songCount,
          points: acc.byRole.arranger.points,
          champions: acc.byRole.arranger.champions,
          bestRank: acc.byRole.arranger.bestRank,
          topSong: acc.byRole.arranger.topSong,
        },
        producer: {
          songCount: acc.byRole.producer.songCount,
          points: acc.byRole.producer.points,
          champions: acc.byRole.producer.champions,
          bestRank: acc.byRole.producer.bestRank,
          topSong: acc.byRole.producer.topSong,
        },
      },
      songCount: acc.songIds.size,
      totalPoints: acc.totalPoints,
      champions: acc.champions,
      bestRank: acc.bestRank,
      topSong: acc.topSong,
    }))
    .sort(
      (a, b) =>
        b.totalPoints - a.totalPoints ||
        b.songCount - a.songCount ||
        a.name.localeCompare(b.name, "zh-Hant"),
    );

  return {
    status: "ok" as const,
    credits,
    creditedSongCount,
    totalSongCount: res.songs.length,
    timeRange: res.timeRange,
  };
}

export async function getCreditDetail(rawName: string) {
  const targetKey = normalizeTitle(rawName);
  if (!targetKey) return { status: "not-found" as const };
  const res = await getSongs();
  if (res.status === "not-configured") return { status: "not-configured" as const };
  if (res.status === "error") return { status: "error" as const, message: res.message };
  if (res.status === "empty") return { status: "not-found" as const };

  let displayName: string | null = null;
  const byRole: Record<CreditRole, CreditRoleStats> = {
    lyricist: emptyRoleStats(),
    composer: emptyRoleStats(),
    arranger: emptyRoleStats(),
    producer: emptyRoleStats(),
  };
  const songs: CreditDetailSong[] = [];

  for (const s of res.songs) {
    const matchedRoles: CreditRole[] = [];
    const rolePoints: Partial<Record<CreditRole, number>> = {};

    for (const role of ALL_CREDIT_ROLES) {
      const names = splitCollaborators(s[role]);
      if (names.length === 0) continue;
      const seen = new Map<string, string>();
      for (const n of names) {
        const k = normalizeTitle(n);
        if (k && !seen.has(k)) seen.set(k, n.trim());
      }
      const matched = seen.get(targetKey);
      if (!matched) continue;
      if (!displayName) displayName = matched;
      matchedRoles.push(role);
      const pts = s.cumulativePoints / seen.size;
      rolePoints[role] = pts;

      const rs = byRole[role];
      rs.songCount += 1;
      rs.points += pts;
      rs.champions += s.champions;
      if (s.bestRank !== null) {
        rs.bestRank = rs.bestRank === null ? s.bestRank : Math.min(rs.bestRank, s.bestRank);
      }
    }

    if (matchedRoles.length > 0) {
      songs.push({
        id: s.id,
        title: s.title,
        artist: s.artist,
        collaborators: s.collaborators,
        releaseYear: s.releaseYear,
        releaseDate: s.releaseDate,
        chartedYears: s.years,
        roles: matchedRoles,
        rolePoints,
        bestRank: s.bestRank,
        weeksCharted: s.weeksCharted,
        champions: s.champions,
        songPoints: s.cumulativePoints,
      });
    }
  }

  if (!displayName || songs.length === 0) {
    return { status: "not-found" as const };
  }

  songs.sort(
    (a, b) =>
      b.songPoints - a.songPoints ||
      (b.releaseYear ?? 0) - (a.releaseYear ?? 0) ||
      a.title.localeCompare(b.title, "zh-Hant"),
  );

  return {
    status: "ok" as const,
    name: displayName,
    roles: ALL_CREDIT_ROLES.filter((r) => byRole[r].songCount > 0),
    byRole,
    songs,
    totalSongPoints: songs.reduce((sum, s) => sum + s.songPoints, 0),
  };
}

// ---- Statistics: per-chart + quarterly / yearly / week-range ----

export type StatsPeriod = "quarter" | "year" | "range";
export const QUARTER_WEEKS: Record<number, [number, number]> = {
  1: [1, 13], 2: [14, 26], 3: [27, 39], 4: [40, 53],
};

export type StatsSongRow = {
  songId: number; title: string; artist: string; artistId: number | null;
  collaborators: string | null; totalPoints: number; champions: number;
  weeksCharted: number; peak: number | null; chartCount: number;
};
export type TrendSeries = {
  songId: number; title: string; artist: string; points: number[];
};
export type WeeklyTrend = {
  weeks: { year: number; week: number }[];
  series: TrendSeries[];
};

export type StatsArtistRow = {
  artistId: number; name: string; artistType: ArtistType; debutYear: number | null;
  totalPoints: number; leadPoints: number; featuredPoints: number;
  champions: number; leadChampions: number; featuredChampions: number;
  songCount: number; leadSongCount: number; featuredSongCount: number;
  peak: number | null;
};


export type OwnerTopItem = {
  id: number; name: string; sub?: string; points: number; champions: number;
};
export type OwnerChampionEntry = {
  year: number; week: number; chartId: number; chartName: string;
  songId: number; title: string; artist: string; jointRank: number | null;
};
export type OwnerStatsRow = {
  owner: string;
  charts: { id: number; name: string; kind: string }[];
  chartCount: number;
  submittedWeeks: number; missingWeeks: number; expectedWeeks: number;
  submissionRate: number | null;
  fillInWeeks: number;
  fillInWeekNumbers: number[];
  scheduledSubmittedWeeks: number;
  entries: number; distinctSongs: number; distinctArtists: number;
  championSongs: number; championArtists: number; championWeeks: number;
  topArtists: OwnerTopItem[]; topSongs: OwnerTopItem[];
  jointTop10Rate: number | null; jointChampionRate: number | null;
  jointTop10Count: number; jointChampionCount: number;
  championHistory: OwnerChampionEntry[];
};

export type FillInSummary = {
  baseSlots: number;
  targetTotalCharts: number;
  queue: FillInChartRef[];
  exactMatchWeeks: number;
  totalActiveWeeks: number;
  events: FillInWeekEvent[];
  totalFillInSlots: number;
  weeksWithFillIns: number;
};

export type CreditRole = "composer" | "lyricist" | "arranger" | "producer";
export const CREDIT_ROLES: { key: CreditRole; label: string; awardLabel: string }[] = [
  { key: "composer", label: "作曲", awardLabel: "作曲人" },
  { key: "lyricist", label: "作詞", awardLabel: "作詞人" },
  { key: "arranger", label: "編曲", awardLabel: "編曲人" },
  { key: "producer", label: "監製", awardLabel: "製作人" },
];
export type StatsCreditRow = {
  name: string; totalPoints: number; songCount: number;
  champions: number; topSong: string | null;
};
export type CreditPerson = {
  id: number; name: string; normalized_name: string;
  artist_id: number | null; note: string | null;
};
export type CreditPersonAlias = {
  id: number; person_id: number; alias: string; normalized_alias: string;
};
export type SongCreditLink = {
  song_id: number; person_id: number; role: CreditRole; sort_order: number;
};
type StatsSong = {
  id: number; title: string; primary_artist_id: number;
  collaborators: string | null;
  composer?: string | null; lyricist?: string | null;
  arranger?: string | null; producer?: string | null;
};
type StatsArtist = { id: number; name: string; artist_type: string | null; debut_year?: number | null };
type StatsEntry = { week_id: number; chart_id: number; song_id: number; position: number; points: number };

async function fetchAllRows<T>(
  supabase: SupabaseClient,
  build: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: { message: string } | null }>,
): Promise<{ rows: T[]; error?: string }> {
  const rows: T[] = [];
  const pageSize = 1000;
  for (let from = 0; ; from += pageSize) {
    const { data, error } = await build(from, from + pageSize - 1);
    if (error) return { rows, error: error.message };
    rows.push(...(data ?? []));
    if (!data || data.length < pageSize) break;
  }
  return { rows };
}

async function loadStatsBase(supabase: SupabaseClient) {
  const [weeksRes, yearsRes, chartsRes, songsRes, artistsRes, linksRes] = await Promise.all([
    fetchAllRows<any>(supabase, (f, t) => supabase.from("weeks").select("id, year, week, starts_on").range(f, t)),
    getYears(),
    fetchAllRows<any>(supabase, (f, t) => supabase.from("charts")
      .select("id, name, owner_name, kind, active, year, form_active_date, to_active_date").range(f, t)),
    // Credits columns may not exist until supabase/song-credits.sql is
    // run; fall back to the base columns so stats keep working.
    (async () => {
      const withCredits = await fetchAllRows<StatsSong>(supabase, (f, t) =>
        supabase.from("songs")
          .select("id, title, primary_artist_id, collaborators, composer, lyricist, arranger, producer")
          .range(f, t));
      if (!withCredits.error) return { ...withCredits, creditsAvailable: true };
      const baseOnly = await fetchAllRows<StatsSong>(supabase, (f, t) =>
        supabase.from("songs")
          .select("id, title, primary_artist_id, collaborators").range(f, t));
      return { ...baseOnly, creditsAvailable: false };
    })(),
    fetchAllRows<StatsArtist>(supabase, (f, t) => supabase.from("artists")
      .select("id, name, artist_type, debut_year").range(f, t)),
    fetchAllRows<any>(supabase, (f, t) => supabase.from("song_artists")
      .select("song_id, artist_id, role").range(f, t)),
  ]);
  const error = weeksRes.error ?? chartsRes.error ?? songsRes.error ?? artistsRes.error ?? linksRes.error;
  if (error) return { status: "error" as const, message: error };
  const weeks = (weeksRes.rows as { id: number; year: number; week: number; starts_on: string | null }[])
    .sort((a, b) => b.year - a.year || b.week - a.week);
  const years = [...new Set([...yearsRes.map((y) => y.year), ...weeks.map((w) => w.year)])]
    .sort((a, b) => b - a);
  const charts = (chartsRes.rows as ChartRow[])
    .sort((a, b) => b.year - a.year || a.name.localeCompare(b.name, "zh-Hant"));
  const songs = songsRes.rows;
  const artists = artistsRes.rows;
  const songById = new Map(songs.map((s) => [s.id, s]));
  const artistById = new Map(artists.map((a) => [a.id, a]));
  // Featured credits: song_artists role != primary + legacy collaborators text.
  const featuredBySong = new Map<number, Set<number>>();
  const addFeatured = (songId: number, artistId: number) => {
    const song = songById.get(songId);
    if (!song || song.primary_artist_id === artistId) return;
    (featuredBySong.get(songId) ?? featuredBySong.set(songId, new Set()).get(songId)!).add(artistId);
  };
  for (const l of linksRes.rows as { song_id: number; artist_id: number; role: string }[]) {
    if (l.role !== "primary") addFeatured(l.song_id, l.artist_id);
  }
  for (const s of songs) {
    for (const name of splitCollaborators(s.collaborators)) {
      const match = artists.find((a) => normalizeTitle(a.name) === normalizeTitle(name));
      if (match) addFeatured(s.id, match.id);
    }
  }
  return { status: "ok" as const, weeks, years, charts, songs, artists, songById, artistById, featuredBySong, creditsAvailable: songsRes.creditsAvailable };
}

function aggregateArtists(
  songRows: StatsSongRow[],
  base: Extract<Awaited<ReturnType<typeof loadStatsBase>>, { status: "ok" }>,
): StatsArtistRow[] {
  type Agg = Omit<StatsArtistRow, "artistId" | "name" | "artistType" | "debutYear"> & {
    leadSongs: Set<number>; featuredSongs: Set<number>;
  };
  const agg = new Map<number, Agg>();
  const get = (id: number) => agg.get(id) ?? agg.set(id, {
    totalPoints: 0, leadPoints: 0, featuredPoints: 0,
    champions: 0, leadChampions: 0, featuredChampions: 0,
    songCount: 0, leadSongCount: 0, featuredSongCount: 0, peak: null,
    leadSongs: new Set(), featuredSongs: new Set(),
  }).get(id)!;
  for (const row of songRows) {
    const song = base.songById.get(row.songId);
    if (!song) continue;
    const lead = get(song.primary_artist_id);
    lead.leadPoints += row.totalPoints; lead.leadChampions += row.champions;
    lead.leadSongs.add(row.songId);
    lead.peak = lead.peak === null || (row.peak !== null && row.peak < lead.peak) ? row.peak : lead.peak;
    for (const artistId of base.featuredBySong.get(row.songId) ?? []) {
      const feat = get(artistId);
      // Official artist method (2024 awards): lead full points, featured
      // half points, on Top-10-weeks song totals. Totals may end in .5.
      feat.featuredPoints += row.totalPoints / 2;
      feat.featuredChampions += row.champions;
      feat.featuredSongs.add(row.songId);
      feat.peak = feat.peak === null || (row.peak !== null && row.peak < feat.peak) ? row.peak : feat.peak;
    }
  }
  return [...agg.entries()].map(([artistId, a]) => {
    const artist = base.artistById.get(artistId);
    return {
      artistId, name: artist?.name ?? `#${artistId}`,
      artistType: (["male", "female", "group", "mixed"].includes(artist?.artist_type ?? "")
        ? artist!.artist_type : "unknown") as ArtistType,
      debutYear: artist?.debut_year ?? null,
      totalPoints: a.leadPoints + a.featuredPoints,
      leadPoints: a.leadPoints, featuredPoints: a.featuredPoints,
      champions: a.leadChampions + a.featuredChampions,
      leadChampions: a.leadChampions, featuredChampions: a.featuredChampions,
      songCount: new Set([...a.leadSongs, ...a.featuredSongs]).size,
      leadSongCount: a.leadSongs.size, featuredSongCount: a.featuredSongs.size,
      peak: a.peak,
    };
  }).filter((r) => r.totalPoints > 0 || r.champions > 0)
    .sort((x, y) => y.totalPoints - x.totalPoints || y.champions - x.champions ||
      (x.peak ?? 999) - (y.peak ?? 999) || x.name.localeCompare(y.name, "zh-Hant"));
}

/**
 * 幕後統計： each credited name shares the song's official points
 * (Top-10 weeks only, as in songRows) split equally among the names
 * credited for that role — hence totals can end in .5, matching the
 * shape of the official 2024 幕後大獎 figures. Unverified against
 * official until credits are entered for the charted songs.
 */
function aggregateCredits(
  songRows: StatsSongRow[],
  base: Extract<Awaited<ReturnType<typeof loadStatsBase>>, { status: "ok" }>,
): Record<CreditRole, StatsCreditRow[]> {
  const out = {} as Record<CreditRole, StatsCreditRow[]>;
  for (const { key } of CREDIT_ROLES) {
    const agg = new Map<string, {
      totalPoints: number; songs: Set<number>; champions: number;
      topSong: string | null; topPoints: number;
    }>();
    for (const row of songRows) {
      const names = [...new Map(
        splitCollaborators(base.songById.get(row.songId)?.[key])
          .map((n) => [normalizeTitle(n), n] as const),
      ).values()];
      if (!names.length) continue;
      const share = row.totalPoints / names.length;
      for (const name of names) {
        const a = agg.get(normalizeTitle(name)) ??
          agg.set(normalizeTitle(name), {
            totalPoints: 0, songs: new Set(), champions: 0,
            topSong: null, topPoints: -1,
          }).get(normalizeTitle(name))!;
        a.totalPoints += share;
        a.songs.add(row.songId);
        a.champions += row.champions;
        if (share > a.topPoints) { a.topPoints = share; a.topSong = row.title; }
        // Keep the first-seen display spelling.
        (a as { display?: string }).display ??= name;
      }
    }
    out[key] = [...agg.values()].map((a) => ({
      name: (a as { display?: string }).display ?? "—",
      totalPoints: a.totalPoints, songCount: a.songs.size,
      champions: a.champions, topSong: a.topSong,
    })).sort((x, y) => y.totalPoints - x.totalPoints ||
      y.champions - x.champions || x.name.localeCompare(y.name, "zh-Hant"));
  }
  return out;
}

function toSongRows(
  agg: Map<number, { points: number; champions: number; weekIds: Set<number>; peak: number | null; chartIds: Set<number> }>,
  base: Extract<Awaited<ReturnType<typeof loadStatsBase>>, { status: "ok" }>,
): StatsSongRow[] {
  return [...agg.entries()].map(([songId, a]) => {
    const song = base.songById.get(songId);
    return {
      songId, title: song?.title ?? `#${songId}`,
      artist: song ? (base.artistById.get(song.primary_artist_id)?.name ?? "—") : "—",
      artistId: song?.primary_artist_id ?? null,
      collaborators: song?.collaborators ?? null,
      totalPoints: a.points, champions: a.champions,
      weeksCharted: a.weekIds.size, peak: a.peak, chartCount: a.chartIds.size,
    };
  }).sort((x, y) => y.totalPoints - x.totalPoints || y.champions - x.champions ||
    (x.peak ?? 999) - (y.peak ?? 999) || y.weeksCharted - x.weeksCharted ||
    x.title.localeCompare(y.title, "zh-Hant"));
}

export async function getPeriodStats(params: {
  period?: string; year?: number; quarter?: number;
  fromWeek?: number; toWeek?: number; chartId?: number; owner?: string;
}) {
  const supabase = getSupabase();
  if (!supabase) return { status: "not-configured" as const };
  const base = await loadStatsBase(supabase);
  if (base.status !== "ok") return base;

  const period: StatsPeriod = params.period === "quarter" || params.period === "range"
    ? params.period : "year";
  // Default to the latest year that actually has weeks.
  const year = params.year !== undefined && base.years.includes(params.year)
    ? params.year : (base.weeks[0]?.year ?? base.years[0]);
  const weeksInYear = base.weeks.filter((w) => w.year === year)
    .sort((a, b) => a.week - b.week);
  // Default quarter: the quarter of that year's latest week with data.
  const latestWeekNo = weeksInYear[weeksInYear.length - 1]?.week ?? 1;
  const defaultQuarter = latestWeekNo <= 13 ? 1 : latestWeekNo <= 26 ? 2
    : latestWeekNo <= 39 ? 3 : 4;
  const quarter = params.quarter !== undefined && QUARTER_WEEKS[params.quarter]
    ? params.quarter : defaultQuarter;
  let fromWeek = params.fromWeek ?? weeksInYear[0]?.week ?? 1;
  let toWeek = params.toWeek ?? weeksInYear[weeksInYear.length - 1]?.week ?? 52;
  if (fromWeek > toWeek) [fromWeek, toWeek] = [toWeek, fromWeek];
  const [rangeFrom, rangeTo] = period === "quarter" ? QUARTER_WEEKS[quarter]
    : period === "range" ? [fromWeek, toWeek] : [1, 53];
  const includedWeeks = weeksInYear.filter((w) => w.week >= rangeFrom && w.week <= rangeTo);
  const includedWeekIds = new Set(includedWeeks.map((w) => w.id));
  const chartsInYear = base.charts.filter((c) => c.year === year);
  const chart = params.chartId !== undefined
    ? chartsInYear.find((c) => c.id === params.chartId) ?? null : null;

  const periodLabel = period === "quarter"
    ? `${year} 年第 ${quarter} 季（第 ${rangeFrom}–${rangeTo} 週）`
    : period === "range" ? `${year} 年第 ${rangeFrom}–${rangeTo} 週`
    : `${year} 年全年`;

  type SongAgg = { points: number; champions: number; weekIds: Set<number>; peak: number | null; chartIds: Set<number> };
  const agg = new Map<number, SongAgg>();
  const getAgg = (songId: number) => agg.get(songId) ?? agg.set(songId, {
    points: 0, champions: 0, weekIds: new Set(), peak: null, chartIds: new Set(),
  }).get(songId)!;
  const weekIndex = new Map(includedWeeks.map((w, i) => [w.id, i]));
  const songWeekPoints = new Map<number, number[]>();
  const addWeekPoints = (songId: number, weekId: number, points: number) => {
    const i = weekIndex.get(weekId);
    if (i === undefined) return;
    const arr = songWeekPoints.get(songId) ??
      songWeekPoints.set(songId, new Array(includedWeeks.length).fill(0)).get(songId)!;
    arr[i] += points;
  };

  // Shared raw data: period song/artist stats + 榜主分析 both need these.
  const [entriesRes, rankingRes, weekChartsRes] = await Promise.all([
    fetchAllRows<StatsEntry>(supabase, (f, t) =>
      supabase.from("chart_entries").select("week_id, chart_id, song_id, position, points").range(f, t)),
    fetchAllRows<any>(supabase, (f, t) =>
      supabase.from("weekly_ranking")
        .select("week_id, song_id, total_points, chart_count, champions, rank").range(f, t)),
    fetchAllRows<any>(supabase, (f, t) =>
      supabase.from("week_charts").select("week_id, chart_id, submitted").range(f, t)),
  ]);
  const sharedError = entriesRes.error ?? rankingRes.error ?? weekChartsRes.error;
  if (sharedError) return { status: "error" as const, message: sharedError };
  const periodEntries = entriesRes.rows.filter((e) => includedWeekIds.has(e.week_id));
  const periodRanking = (rankingRes.rows as any[]).filter((r) => includedWeekIds.has(r.week_id));

  if (chart) {
    // Individual chart: aggregate that chart's own entries/points.
    for (const e of periodEntries) {
      if (e.chart_id !== chart.id) continue;
      const a = getAgg(e.song_id);
      a.points += e.points;
      addWeekPoints(e.song_id, e.week_id, e.points);
      if (e.position === 1) a.champions += 1;
      a.weekIds.add(e.week_id); a.chartIds.add(e.chart_id);
      a.peak = a.peak === null ? e.position : Math.min(a.peak, e.position);
    }
  } else {
    // All charts, official annual/quarter/range method (verified against
    // the 2024 awards): a week's points only count if the song ranked in
    // that week's joint Top 10. Rank comes from weekly_ranking, so ties
    // are handled exactly as in the weekly joint chart. Champions are
    // joint-#1 weeks; weeksCharted counts joint-Top-10 weeks.
    const top10WeekSongs = new Set<string>();
    for (const r of periodRanking) {
      if (r.rank > 10) continue;
      top10WeekSongs.add(`${r.week_id}:${r.song_id}`);
      const a = getAgg(r.song_id);
      a.points += r.total_points;
      if (r.rank === 1) a.champions += 1;
      addWeekPoints(r.song_id, r.week_id, r.total_points);
      a.weekIds.add(r.week_id);
      a.peak = a.peak === null ? r.rank : Math.min(a.peak, r.rank);
    }
    for (const e of periodEntries) {
      if (e.points <= 0) continue;
      if (!top10WeekSongs.has(`${e.week_id}:${e.song_id}`)) continue;
      getAgg(e.song_id).chartIds.add(e.chart_id);
    }
  }

  // ---- 榜主分析: group the year's charts by owner over the same period ----
  const jointRankByWeekSong = new Map<string, number>();
  for (const r of periodRanking) jointRankByWeekSong.set(`${r.week_id}:${r.song_id}`, r.rank);
  const weekById = new Map(includedWeeks.map((w) => [w.id, w]));
  const chartById = new Map(chartsInYear.map((c) => [c.id, c]));
  const ownerOf = (c: ChartRow) => (c.owner_name?.trim() ? c.owner_name.trim() : c.name);
  type OwnerAgg = {
    owner: string; charts: ChartRow[];
    submittedKeys: Set<string>; missingKeys: Set<string>;
    entries: number; songs: Set<number>; artists: Set<number>;
    championSongIds: Set<number>; championArtistIds: Set<number>;
    championHistory: OwnerChampionEntry[];
    artistPoints: Map<number, { points: number; champions: number }>;
    songPoints: Map<number, { points: number; champions: number }>;
  };
  const ownerAgg = new Map<string, OwnerAgg>();
  const getOwner = (owner: string) => ownerAgg.get(owner) ?? ownerAgg.set(owner, {
    owner, charts: [], submittedKeys: new Set(), missingKeys: new Set(),
    entries: 0, songs: new Set(), artists: new Set(),
    championSongIds: new Set(), championArtistIds: new Set(),
    championHistory: [], artistPoints: new Map(), songPoints: new Map(),
  }).get(owner)!;
  for (const c of chartsInYear) getOwner(ownerOf(c)).charts.push(c);
  const ownerByChartId = new Map(chartsInYear.map((c) => [c.id, ownerOf(c)]));
  for (const wc of weekChartsRes.rows as { week_id: number; chart_id: number; submitted: boolean }[]) {
    if (!includedWeekIds.has(wc.week_id)) continue;
    const owner = ownerByChartId.get(wc.chart_id);
    if (!owner) continue;
    const o = getOwner(owner);
    (wc.submitted ? o.submittedKeys : o.missingKeys)
      .add(`${wc.week_id}:${wc.chart_id}`);
  }
  for (const e of periodEntries) {
    const owner = ownerByChartId.get(e.chart_id);
    if (!owner) continue;
    const o = getOwner(owner);
    // Entries prove submission even if week_charts was never marked.
    o.submittedKeys.add(`${e.week_id}:${e.chart_id}`);
    o.missingKeys.delete(`${e.week_id}:${e.chart_id}`);
    o.entries += 1;
    o.songs.add(e.song_id);
    const song = base.songById.get(e.song_id);
    if (song) o.artists.add(song.primary_artist_id);
    const sp = o.songPoints.get(e.song_id) ??
      o.songPoints.set(e.song_id, { points: 0, champions: 0 }).get(e.song_id)!;
    sp.points += e.points;
    if (song) {
      const ap = o.artistPoints.get(song.primary_artist_id) ??
        o.artistPoints.set(song.primary_artist_id, { points: 0, champions: 0 }).get(song.primary_artist_id)!;
      ap.points += e.points;
      if (e.position === 1) ap.champions += 1;
    }
    if (e.position === 1) {
      sp.champions += 1;
      o.championSongIds.add(e.song_id);
      if (song) o.championArtistIds.add(song.primary_artist_id);
      const w = weekById.get(e.week_id);
      o.championHistory.push({
        year: w?.year ?? year, week: w?.week ?? 0,
        chartId: e.chart_id, chartName: chartById.get(e.chart_id)?.name ?? `#${e.chart_id}`,
        songId: e.song_id, title: song?.title ?? `#${e.song_id}`,
        artist: song ? (base.artistById.get(song.primary_artist_id)?.name ?? "—") : "—",
        jointRank: jointRankByWeekSong.get(`${e.week_id}:${e.song_id}`) ?? null,
      });
    }
  }
  // Infer full-year rotating circular queue so quarter/range views still know
  // the exact queue pointer at the start of the selected period.
  const yearWeekIds = new Set(weeksInYear.map((w) => w.id));
  const yearSubmittedEntryKeys = new Set<string>();
  for (const e of entriesRes.rows) {
    if (yearWeekIds.has(e.week_id)) {
      yearSubmittedEntryKeys.add(`${e.week_id}:${e.chart_id}`);
    }
  }
  const fullYearFillIn = inferRotatingFillIns({
    weeksInYear,
    chartsInYear,
    weekCharts: weekChartsRes.rows as { week_id: number; chart_id: number; submitted: boolean }[],
    submittedEntryKeys: yearSubmittedEntryKeys,
  });
  const periodFillInEvents = fullYearFillIn.events
    .filter((ev) => includedWeekIds.has(ev.weekId) && ev.fillIns.length > 0)
    .sort((a, b) => b.week - a.week);
  const periodFillInWeeksByOwner = new Map<string, Set<number>>();
  const periodFillInCountByOwner = new Map<string, number>();
  for (const ev of periodFillInEvents) {
    for (const fi of ev.fillIns) {
      const set = periodFillInWeeksByOwner.get(fi.owner) ?? new Set<number>();
      set.add(ev.week);
      periodFillInWeeksByOwner.set(fi.owner, set);
      periodFillInCountByOwner.set(fi.owner, (periodFillInCountByOwner.get(fi.owner) ?? 0) + 1);
    }
  }
  const fillInSummary: FillInSummary = {
    baseSlots: fullYearFillIn.baseSlots,
    targetTotalCharts: fullYearFillIn.targetTotalCharts,
    queue: fullYearFillIn.queue,
    exactMatchWeeks: fullYearFillIn.exactMatchWeeks,
    totalActiveWeeks: fullYearFillIn.totalActiveWeeks,
    events: periodFillInEvents,
    totalFillInSlots: periodFillInEvents.reduce((s, ev) => s + ev.fillIns.length, 0),
    weeksWithFillIns: periodFillInEvents.length,
  };

  const ownerRows: OwnerStatsRow[] = [...ownerAgg.values()].map((o) => {
    const submittedWeeks = o.submittedKeys.size;
    const missingWeeks = o.missingKeys.size;
    const expectedWeeks = submittedWeeks + missingWeeks;
    const fillInWeekNumbers = [...(periodFillInWeeksByOwner.get(o.owner) ?? [])].sort((a, b) => a - b);
    const fillInWeeks = periodFillInCountByOwner.get(o.owner) ?? 0;
    const rotatingSubmittedWeeks = [...o.submittedKeys].filter((k) => {
      const cid = Number(k.split(":")[1]);
      return chartById.get(cid)?.kind === "rotating";
    }).length;
    const scheduledSubmittedWeeks = Math.max(0, rotatingSubmittedWeeks - fillInWeeks);
    const champs = o.championHistory
      .sort((x, y) => y.year - x.year || y.week - x.week);
    const jointTop10Count = champs.filter((c) => c.jointRank !== null && c.jointRank <= 10).length;
    const jointChampionCount = champs.filter((c) => c.jointRank === 1).length;
    return {
      owner: o.owner,
      charts: o.charts.map((c) => ({ id: c.id, name: c.name, kind: c.kind })),
      chartCount: o.charts.length,
      submittedWeeks, missingWeeks, expectedWeeks,
      submissionRate: expectedWeeks > 0 ? submittedWeeks / expectedWeeks : null,
      fillInWeeks,
      fillInWeekNumbers,
      scheduledSubmittedWeeks,
      entries: o.entries, distinctSongs: o.songs.size, distinctArtists: o.artists.size,
      championSongs: o.championSongIds.size, championArtists: o.championArtistIds.size,
      championWeeks: champs.length,
      topArtists: [...o.artistPoints.entries()].map(([id, v]) => ({
        id, name: base.artistById.get(id)?.name ?? `#${id}`,
        points: v.points, champions: v.champions,
      })).sort((x, y) => y.points - x.points || y.champions - x.champions).slice(0, 5),
      topSongs: [...o.songPoints.entries()].map(([id, v]) => {
        const song = base.songById.get(id);
        return {
          id, name: song?.title ?? `#${id}`,
          sub: song ? (base.artistById.get(song.primary_artist_id)?.name ?? undefined) : undefined,
          points: v.points, champions: v.champions,
        };
      }).sort((x, y) => y.points - x.points || y.champions - x.champions).slice(0, 5),
      jointTop10Rate: champs.length > 0 ? jointTop10Count / champs.length : null,
      jointChampionRate: champs.length > 0 ? jointChampionCount / champs.length : null,
      jointTop10Count, jointChampionCount,
      championHistory: champs,
    };
  }).sort((x, y) => y.submittedWeeks - x.submittedWeeks ||
    (y.submissionRate ?? -1) - (x.submissionRate ?? -1) ||
    x.owner.localeCompare(y.owner, "zh-Hant"));
  const selectedOwner = params.owner
    ? ownerRows.find((o) => o.owner === params.owner) ?? null : null;

  const songRows = toSongRows(agg, base).filter((r) => r.totalPoints > 0);
  const artistRows = aggregateArtists(songRows, base);
  const creditRows = aggregateCredits(songRows, base);
  const creditedSongCount = songRows.filter((r) => {
    const song = base.songById.get(r.songId);
    return CREDIT_ROLES.some(({ key }) => song?.[key]?.trim());
  }).length;
  const trend: WeeklyTrend = {
    weeks: includedWeeks.map((w) => ({ year: w.year, week: w.week })),
    series: songRows.slice(0, 20).map((r) => ({
      songId: r.songId, title: r.title, artist: r.artist,
      points: songWeekPoints.get(r.songId) ?? new Array(includedWeeks.length).fill(0),
    })),
  };
  return { trend,
    status: "ok" as const, period, year, quarter, fromWeek, toWeek,
    rangeFrom, rangeTo, periodLabel, years: base.years, weeks: base.weeks,
    weeksInYear, includedWeeks, charts: chartsInYear, chart,
    songRows, artistRows, creditRows, creditedSongCount,
    creditsAvailable: base.creditsAvailable, ownerRows, selectedOwner,
    fillInSummary,
    totalPoints: songRows.reduce((s, r) => s + r.totalPoints, 0),
  };
}

export type ChartStats = {
  submittedWeeks: number; totalEntries: number; songCount: number;
  championSongCount: number;
  championsList: { year: number; week: number; songId: number; title: string; artist: string; collaborators: string | null }[];
  mostChampionWeeks: (StatsSongRow & { championWeekLabels: string[] })[];
  topSongs: StatsSongRow[];
  artistRows: StatsArtistRow[];
  trend: WeeklyTrend;
};

export async function getChartStats(chartId: number) {
  const supabase = getSupabase();
  if (!supabase) return { status: "not-configured" as const };
  const base = await loadStatsBase(supabase);
  if (base.status !== "ok") return base;
  const entriesRes = await fetchAllRows<StatsEntry>(supabase, (f, t) =>
    supabase.from("chart_entries").select("week_id, chart_id, song_id, position, points")
      .eq("chart_id", chartId).range(f, t));
  if (entriesRes.error) return { status: "error" as const, message: entriesRes.error };
  const weekById = new Map(base.weeks.map((w) => [w.id, w]));
  const entries = entriesRes.rows.filter((e) => weekById.has(e.week_id));

  type SongAgg = { points: number; champions: number; weekIds: Set<number>; peak: number | null; chartIds: Set<number> };
  const agg = new Map<number, SongAgg>();
  const championWeeksBySong = new Map<number, string[]>();
  const championsList: ChartStats["championsList"] = [];
  for (const e of entries) {
    const a = agg.get(e.song_id) ?? agg.set(e.song_id, {
      points: 0, champions: 0, weekIds: new Set(), peak: null, chartIds: new Set(),
    }).get(e.song_id)!;
    a.points += e.points; a.weekIds.add(e.week_id); a.chartIds.add(e.chart_id);
    a.peak = a.peak === null ? e.position : Math.min(a.peak, e.position);
    if (e.position === 1) {
      a.champions += 1;
      const w = weekById.get(e.week_id)!;
      const song = base.songById.get(e.song_id);
      championsList.push({
        year: w.year, week: w.week, songId: e.song_id,
        title: song?.title ?? `#${e.song_id}`,
        artist: song ? (base.artistById.get(song.primary_artist_id)?.name ?? "—") : "—",
        collaborators: song?.collaborators ?? null,
      });
      (championWeeksBySong.get(e.song_id) ??
        championWeeksBySong.set(e.song_id, []).get(e.song_id)!)
        .push(`${w.year} 年第 ${w.week} 週`);
    }
  }
  championsList.sort((x, y) => y.year - x.year || y.week - x.week);
  const songRows = toSongRows(agg, base);
  const trendWeeks = [...new Set(entries.map((e) => e.week_id))]
    .map((id) => weekById.get(id)!)
    .sort((a, b) => a.year - b.year || a.week - b.week);
  const trendWeekIndex = new Map(trendWeeks.map((w, i) => [w.id, i]));
  const trendPoints = new Map<number, number[]>();
  for (const e of entries) {
    const i = trendWeekIndex.get(e.week_id);
    if (i === undefined) continue;
    const arr = trendPoints.get(e.song_id) ??
      trendPoints.set(e.song_id, new Array(trendWeeks.length).fill(0)).get(e.song_id)!;
    arr[i] += e.points;
  }
  const trend: WeeklyTrend = {
    weeks: trendWeeks.map((w) => ({ year: w.year, week: w.week })),
    series: songRows.slice(0, 20).map((r) => ({
      songId: r.songId, title: r.title, artist: r.artist,
      points: trendPoints.get(r.songId) ?? new Array(trendWeeks.length).fill(0),
    })),
  };
  const stats: ChartStats = {
    submittedWeeks: new Set(entries.map((e) => e.week_id)).size,
    totalEntries: entries.length,
    songCount: agg.size,
    championSongCount: championWeeksBySong.size,
    championsList,
    mostChampionWeeks: songRows.filter((r) => r.champions > 0)
      .map((r) => ({ ...r, championWeekLabels: championWeeksBySong.get(r.songId) ?? [] }))
      .sort((x, y) => y.champions - x.champions || y.totalPoints - x.totalPoints),
    topSongs: songRows,
    artistRows: aggregateArtists(songRows.filter((r) => r.totalPoints > 0), base),
    trend,
  };
  return { status: "ok" as const, stats };
}

// ---- 輪流榜每週分配及交榜紀錄 ----
// week_charts row = chart assigned that week; submitted=false = assigned
// but missing. Entries prove submission even if week_charts was never
// marked (same rule as 榜主分析). No row and no entries = not assigned.

export type RotatingStatus = "submitted" | "fill-in" | "missing" | "not-assigned";
export type RotatingChartRef = {
  id: number; name: string; owner: string | null; active: boolean;
  formActiveDate: string | null; toActiveDate: string | null;
};
export type RotatingWeekRow = {
  week: number;
  startsOn: string | null;
  assigned: RotatingChartRef[];
  submitted: RotatingChartRef[];
  fillIns: RotatingChartRef[];
  missing: RotatingChartRef[];
  /** status per rotating chart id, for the weekly matrix */
  statusByChart: Record<number, RotatingStatus>;
};
export type RotatingChartHistory = {
  chart: RotatingChartRef;
  assignedWeeks: number[]; submittedWeeks: number[]; fillInWeeks: number[]; missingWeeks: number[];
  assignedCount: number; submittedCount: number; fillInCount: number; missingCount: number;
  submissionRate: number | null;
  lastSubmittedWeek: number | null;
};

export async function getRotatingSchedule(yearParam?: number) {
  const supabase = getSupabase();
  if (!supabase) return { status: "not-configured" as const };
  const [weeksRes, chartsRes, weekChartsRes, entriesRes, yearRows] = await Promise.all([
    (async () => {
      const withStart = await fetchAllRows<any>(supabase, (f, t) =>
        supabase.from("weeks").select("id, year, week, starts_on").range(f, t));
      if (!withStart.error) return withStart;
      return fetchAllRows<any>(supabase, (f, t) =>
        supabase.from("weeks").select("id, year, week").range(f, t));
    })(),
    fetchAllRows<any>(supabase, (f, t) =>
      supabase.from("charts")
        .select("id, name, owner_name, kind, active, year, form_active_date, to_active_date")
        .range(f, t)),
    fetchAllRows<any>(supabase, (f, t) =>
      supabase.from("week_charts").select("week_id, chart_id, submitted").range(f, t)),
    fetchAllRows<any>(supabase, (f, t) =>
      supabase.from("chart_entries").select("week_id, chart_id").range(f, t)),
    getYears(),
  ]);
  const error = weeksRes.error ?? chartsRes.error ?? weekChartsRes.error ?? entriesRes.error;
  if (error) return { status: "error" as const, message: error };

  const weeks = (weeksRes.rows as WeekRow[])
    .sort((a, b) => b.year - a.year || b.week - a.week);
  const allCharts = chartsRes.rows as ChartRow[];
  const rotating = allCharts.filter((c) => c.kind === "rotating");
  const years = [...new Set([
    ...yearRows.map((y) => y.year),
    ...weeks.map((w) => w.year),
    ...rotating.map((c) => c.year),
  ])].sort((a, b) => b - a);
  // Default: latest year that has weeks (an empty future year must not
  // become the landing page).
  const year = yearParam !== undefined && years.includes(yearParam)
    ? yearParam : (weeks[0]?.year ?? years[0]);
  const weeksInYear = weeks.filter((w) => w.year === year)
    .sort((a, b) => a.week - b.week);
  const allChartsInYear = allCharts.filter((c) => c.year === year);
  const chartsInYear = rotating.filter((c) => c.year === year)
    .sort((a, b) => a.name.localeCompare(b.name, "zh-Hant"));
  const chartIds = new Set(chartsInYear.map((c) => c.id));
  const weekById = new Map(weeksInYear.map((w) => [w.id, w]));

  const status = new Map<string, RotatingStatus>();
  const key = (weekId: number, chartId: number) => `${weekId}:${chartId}`;
  const submittedEntryKeys = new Set<string>();
  for (const wc of weekChartsRes.rows as { week_id: number; chart_id: number; submitted: boolean }[]) {
    if (!weekById.has(wc.week_id) || !chartIds.has(wc.chart_id)) continue;
    status.set(key(wc.week_id, wc.chart_id), wc.submitted ? "submitted" : "missing");
  }
  for (const e of entriesRes.rows as { week_id: number; chart_id: number }[]) {
    if (!weekById.has(e.week_id)) continue;
    submittedEntryKeys.add(key(e.week_id, e.chart_id));
    if (!chartIds.has(e.chart_id)) continue;
    status.set(key(e.week_id, e.chart_id), "submitted");
  }

  const fillInAnalysis = inferRotatingFillIns({
    weeksInYear,
    chartsInYear: allChartsInYear,
    weekCharts: weekChartsRes.rows as { week_id: number; chart_id: number; submitted: boolean }[],
    submittedEntryKeys,
  });
  for (const fk of fillInAnalysis.fillInKeys) {
    if (status.get(fk) === "submitted") status.set(fk, "fill-in");
  }

  const ref = (c: ChartRow): RotatingChartRef => ({
    id: c.id, name: c.name, owner: c.owner_name, active: c.active,
    formActiveDate: c.form_active_date, toActiveDate: c.to_active_date,
  });

  const weekRows: RotatingWeekRow[] = weeksInYear.map((w) => {
    const statusByChart: Record<number, RotatingStatus> = {};
    const assigned: RotatingChartRef[] = [];
    const submitted: RotatingChartRef[] = [];
    const fillIns: RotatingChartRef[] = [];
    const missing: RotatingChartRef[] = [];
    for (const c of chartsInYear) {
      const s = status.get(key(w.id, c.id)) ?? "not-assigned";
      statusByChart[c.id] = s;
      if (s !== "not-assigned") assigned.push(ref(c));
      if (s === "submitted" || s === "fill-in") submitted.push(ref(c));
      if (s === "fill-in") fillIns.push(ref(c));
      if (s === "missing") missing.push(ref(c));
    }
    return { week: w.week, startsOn: (w as { starts_on?: string | null }).starts_on ?? null, assigned, submitted, fillIns, missing, statusByChart };
  });

  const histories: RotatingChartHistory[] = chartsInYear.map((c) => {
    const assignedWeeks: number[] = [];
    const submittedWeeks: number[] = [];
    const fillInWeeks: number[] = [];
    const missingWeeks: number[] = [];
    for (const w of weeksInYear) {
      const s = status.get(key(w.id, c.id));
      if (!s) continue;
      assignedWeeks.push(w.week);
      if (s === "submitted" || s === "fill-in") submittedWeeks.push(w.week);
      if (s === "fill-in") fillInWeeks.push(w.week);
      if (s === "missing") missingWeeks.push(w.week);
    }
    return {
      chart: ref(c), assignedWeeks, submittedWeeks, fillInWeeks, missingWeeks,
      assignedCount: assignedWeeks.length,
      submittedCount: submittedWeeks.length,
      fillInCount: fillInWeeks.length,
      missingCount: missingWeeks.length,
      submissionRate: assignedWeeks.length
        ? submittedWeeks.length / assignedWeeks.length : null,
      lastSubmittedWeek: submittedWeeks.length
        ? submittedWeeks[submittedWeeks.length - 1] : null,
    };
  }).sort((a, b) => b.submittedCount - a.submittedCount ||
    b.assignedCount - a.assignedCount ||
    a.chart.name.localeCompare(b.chart.name, "zh-Hant"));

  return {
    status: "ok" as const, year, years,
    charts: chartsInYear.map(ref),
    weekRows, histories,
    totals: {
      rotatingCharts: chartsInYear.length,
      weeks: weeksInYear.length,
      assigned: histories.reduce((s, h) => s + h.assignedCount, 0),
      submitted: histories.reduce((s, h) => s + h.submittedCount, 0),
      fillIn: histories.reduce((s, h) => s + h.fillInCount, 0),
      missing: histories.reduce((s, h) => s + h.missingCount, 0),
    },
  };
}


// ---- 交榜分配時間表 ----
// Timetable around today (Asia/Hong_Kong): recent weeks, current week and
// upcoming weeks. Period dates come from weeks.starts_on (+6 days), else
// years.starts_on offset, else ISO-week approximation (marked approx).
// There is no separate deadline column, so the deadline shown is the
// last day of the week period. Future weeks with no week_charts
// allocation (including synthetic weeks after the latest recorded week)
// show the rotating pool instead: active rotating charts whose active
// dates cover the period.

export type TimetablePhase = "past" | "current" | "upcoming";
export type TimetableChartStatus = "submitted" | "missing" | "pending";
export type TimetableEntry = {
  year: number; week: number;
  startsOn: string; endsOn: string; approx: boolean;
  phase: TimetablePhase;
  /** days from today (HKT) to period end; negative = already passed */
  daysToDeadline: number;
  /** week row exists in DB (false = projected future week) */
  recorded: boolean;
  assigned: { chart: RotatingChartRef; status: TimetableChartStatus }[];
  /** rotating pool shown when allocation is not yet known */
  pool: RotatingChartRef[];
};

const DAY_MS = 86400000;
function parseDateOnly(value: string): number | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(value);
  if (!m) return null;
  return Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
}
function fmtDateOnly(ms: number): string {
  const d = new Date(ms);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
}
function todayHktMs(): number {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Hong_Kong", year: "numeric", month: "2-digit", day: "2-digit",
  }).format(new Date());
  return parseDateOnly(parts) ?? Date.now();
}
function isoWeekStartMs(year: number, week: number): number {
  const jan4 = Date.UTC(year, 0, 4);
  const dow = (new Date(jan4).getUTCDay() + 6) % 7; // Monday = 0
  return jan4 - dow * DAY_MS + (week - 1) * 7 * DAY_MS;
}

export async function getSubmissionTimetable() {
  const supabase = getSupabase();
  if (!supabase) return { status: "not-configured" as const };
  const [weeksRes, chartsRes, weekChartsRes, entriesRes, yearRows] = await Promise.all([
    (async () => {
      const withStart = await fetchAllRows<any>(supabase, (f, t) =>
        supabase.from("weeks").select("id, year, week, starts_on").range(f, t));
      if (!withStart.error) return withStart;
      return fetchAllRows<any>(supabase, (f, t) =>
        supabase.from("weeks").select("id, year, week").range(f, t));
    })(),
    fetchAllRows<any>(supabase, (f, t) =>
      supabase.from("charts")
        .select("id, name, owner_name, kind, active, year, form_active_date, to_active_date")
        .eq("kind", "rotating").range(f, t)),
    fetchAllRows<any>(supabase, (f, t) =>
      supabase.from("week_charts").select("week_id, chart_id, submitted").range(f, t)),
    fetchAllRows<any>(supabase, (f, t) =>
      supabase.from("chart_entries").select("week_id, chart_id").range(f, t)),
    getYears(),
  ]);
  const error = weeksRes.error ?? chartsRes.error ?? weekChartsRes.error ?? entriesRes.error;
  if (error) return { status: "error" as const, message: error };

  const today = todayHktMs();
  const rotating = chartsRes.rows as ChartRow[];
  const chartById = new Map(rotating.map((c) => [c.id, c]));
  const ref = (c: ChartRow): RotatingChartRef => ({
    id: c.id, name: c.name, owner: c.owner_name, active: c.active,
    formActiveDate: c.form_active_date, toActiveDate: c.to_active_date,
  });
  const yearStart = new Map<number, number>();
  for (const y of yearRows) {
    const ms = y.starts_on ? parseDateOnly(y.starts_on) : null;
    if (ms !== null) yearStart.set(y.year, ms);
  }

  type RawWeek = { id: number; year: number; week: number; starts_on?: string | null };
  const submittedKeys = new Set<string>();
  const assignedByWeek = new Map<number, Set<number>>();
  for (const wc of weekChartsRes.rows as { week_id: number; chart_id: number; submitted: boolean }[]) {
    if (!chartById.has(wc.chart_id)) continue;
    (assignedByWeek.get(wc.week_id) ??
      assignedByWeek.set(wc.week_id, new Set()).get(wc.week_id)!).add(wc.chart_id);
    if (wc.submitted) submittedKeys.add(`${wc.week_id}:${wc.chart_id}`);
  }
  for (const e of entriesRes.rows as { week_id: number; chart_id: number }[]) {
    if (!chartById.has(e.chart_id)) continue;
    (assignedByWeek.get(e.week_id) ??
      assignedByWeek.set(e.week_id, new Set()).get(e.week_id)!).add(e.chart_id);
    submittedKeys.add(`${e.week_id}:${e.chart_id}`);
  }

  const poolFor = (year: number, startMs: number, endMs: number): RotatingChartRef[] => {
    const yearsWithCharts = [...new Set(rotating.map((c) => c.year))].sort((a, b) => a - b);
    const poolYear = yearsWithCharts.includes(year)
      ? year
      : ([...yearsWithCharts].reverse().find((y) => y < year) ?? yearsWithCharts[0]);
    return rotating
      .filter((c) => c.year === poolYear && c.active)
      .filter((c) => {
        const from = c.form_active_date ? parseDateOnly(c.form_active_date) : null;
        const to = c.to_active_date ? parseDateOnly(c.to_active_date) : null;
        return (from === null || from <= endMs) && (to === null || to >= startMs);
      })
      .sort((a, b) => a.name.localeCompare(b.name, "zh-Hant"))
      .map(ref);
  };

  const makeEntry = (
    year: number, week: number, startMs: number, approx: boolean,
    recorded: boolean, weekId: number | null,
  ): TimetableEntry => {
    const endMs = startMs + 6 * DAY_MS;
    const phase: TimetablePhase =
      today < startMs ? "upcoming" : today > endMs ? "past" : "current";
    const assignedIds = weekId !== null ? [...(assignedByWeek.get(weekId) ?? [])] : [];
    const assigned = assignedIds
      .map((id) => chartById.get(id)!)
      .sort((a, b) => a.name.localeCompare(b.name, "zh-Hant"))
      .map((c) => ({
        chart: ref(c),
        status: (submittedKeys.has(`${weekId}:${c.id}`)
          ? "submitted"
          : phase === "past" ? "missing" : "pending") as TimetableChartStatus,
      }));
    return {
      year, week,
      startsOn: fmtDateOnly(startMs), endsOn: fmtDateOnly(endMs), approx,
      phase, daysToDeadline: Math.round((endMs - today) / DAY_MS),
      recorded, assigned,
      pool: assigned.length === 0 && phase !== "past"
        ? poolFor(year, startMs, endMs) : [],
    };
  };

  const entries: TimetableEntry[] = (weeksRes.rows as RawWeek[]).map((w) => {
    const exact = w.starts_on ? parseDateOnly(w.starts_on) : null;
    const fromYear = yearStart.has(w.year)
      ? yearStart.get(w.year)! + (w.week - 1) * 7 * DAY_MS : null;
    const startMs = exact ?? fromYear ?? isoWeekStartMs(w.year, w.week);
    return makeEntry(w.year, w.week, startMs, exact === null, true, w.id);
  }).sort((a, b) => a.startsOn.localeCompare(b.startsOn) || a.year - b.year || a.week - b.week);

  // Project upcoming weeks after the latest recorded week until at
  // least 4 current/upcoming entries exist (allocation unknown -> pool).
  let guard = 0;
  while (
    entries.filter((e) => e.phase !== "past").length < 4 && guard < 8
  ) {
    guard += 1;
    const last = entries[entries.length - 1];
    const baseMs = last ? parseDateOnly(last.endsOn)! + DAY_MS : today;
    let year = last ? last.year : new Date(today).getUTCFullYear();
    let week = last ? last.week + 1 : 1;
    if (week > 52) { year += 1; week = 1; }
    entries.push(makeEntry(year, week, baseMs, true, false, null));
  }

  const anchor = entries.findIndex((e) => e.phase !== "past");
  const upcomingAll = entries.filter((e) => e.phase !== "past");
  const lastScheduledIdx = upcomingAll.reduce(
    (last, e, idx) => (e.assigned.length > 0 ? idx : last),
    -1,
  );
  const upcomingCount = Math.min(12, Math.max(4, lastScheduledIdx + 1));
  const startIdx = anchor === -1
    ? Math.max(0, entries.length - 10)
    : Math.max(0, anchor - 4);
  const pastShown = anchor === -1 ? 0 : anchor - startIdx;
  return {
    status: "ok" as const,
    today: fmtDateOnly(today),
    entries: entries.slice(startIdx, startIdx + Math.max(10, pastShown + upcomingCount)),
    upcoming: upcomingAll.slice(0, upcomingCount),
  };
}

// ---- Dashboard Overview ----

export type DashboardChartChip = {
  id: number;
  name: string;
  kind: string;
  submitted: boolean;
};

export type DashboardData = {
  week: WeekInfo;
  prevWeek: WeekInfo | null;
  rows: RankingRow[];
  champion: RankingRow | null;
  biggestClimber: RankingRow | null;
  highestNewEntry: RankingRow | null;
  newEntries: RankingRow[];
  topClimbers: RankingRow[];
  trend: WeeklyTrend;
  submissionStatus: {
    submittedCount: number;
    missingCount: number;
    assignedCount: number;
    charts: DashboardChartChip[];
  };
  ytdTopSongs: {
    songId: number;
    title: string;
    artist: string;
    artistId: number | null;
    totalPoints: number;
    champions: number;
  }[];
  ytdTopArtists: {
    artistId: number;
    name: string;
    totalPoints: number;
    champions: number;
  }[];
  pendingSubmissionsCount: number;
};

export async function getDashboardData(): Promise<
  | { status: "not-configured" }
  | { status: "empty" }
  | { status: "error"; message: string }
  | { status: "ok"; data: DashboardData }
> {
  const supabase = getSupabase();
  if (!supabase) return { status: "not-configured" };

  const rankingRes = await getRanking();
  if (rankingRes.status === "not-configured") return { status: "not-configured" };
  if (rankingRes.status === "error") return { status: "error", message: rankingRes.message };
  if (rankingRes.status === "empty") return { status: "empty" };

  const { week, prevWeek, rows, weeks } = rankingRes;
  const targetWeekRow = weeks.find((w) => w.year === week.year && w.week === week.week);
  const topTrendSongs = rows.slice(0, 15).filter((r): r is RankingRow & { songId: number } => r.songId !== undefined);
  const topTrendIds = topTrendSongs.map((r) => r.songId);

  const weeksInYear = weeks
    .filter((w) => w.year === week.year)
    .sort((a, b) => a.week - b.week);
  const yearWeekIds = weeksInYear.map((w) => w.id);

  // Recent 8 weeks up to and including target week for sparkline/trend
  const targetKey = week.year * 100 + week.week;
  const recentWeeks = weeks
    .filter((w) => w.year * 100 + w.week <= targetKey)
    .slice(0, 8)
    .reverse();
  const recentWeekIds = recentWeeks.map((w) => w.id);

  const [chartsRes, wcRes, entriesRes, trendRankRes, ytdRankRes, pendingRes] = await Promise.all([
    supabase
      .from("charts")
      .select("id, name, kind, active, year")
      .eq("year", week.year)
      .order("name"),
    targetWeekRow
      ? supabase.from("week_charts").select("chart_id, submitted").eq("week_id", targetWeekRow.id)
      : Promise.resolve({ data: [], error: null }),
    targetWeekRow
      ? supabase.from("chart_entries").select("chart_id").eq("week_id", targetWeekRow.id)
      : Promise.resolve({ data: [], error: null }),
    topTrendIds.length > 0 && recentWeekIds.length > 0
      ? supabase
          .from("weekly_ranking")
          .select("week_id, song_id, total_points")
          .in("song_id", topTrendIds)
          .in("week_id", recentWeekIds)
      : Promise.resolve({ data: [], error: null }),
    yearWeekIds.length > 0
      ? fetchAllRows<{ week_id: number; song_id: number; total_points: number; rank: number }>(
          supabase,
          (f, t) =>
            supabase
              .from("weekly_ranking")
              .select("week_id, song_id, total_points, rank")
              .in("week_id", yearWeekIds)
              .lte("rank", 10)
              .range(f, t),
        )
      : Promise.resolve({ rows: [] as { week_id: number; song_id: number; total_points: number; rank: number }[] }),
    supabase
      .from("chart_submissions")
      .select("id", { count: "exact", head: true })
      .eq("status", "pending"),
  ]);

  // Submission status for current week
  const yearCharts = (chartsRes.data ?? []) as { id: number; name: string; kind: string; active: boolean }[];
  const submittedIds = new Set<number>();
  const assignedIds = new Set<number>();
  for (const wc of (wcRes.data ?? []) as { chart_id: number; submitted: boolean }[]) {
    assignedIds.add(wc.chart_id);
    if (wc.submitted) submittedIds.add(wc.chart_id);
  }
  for (const e of (entriesRes.data ?? []) as { chart_id: number }[]) {
    assignedIds.add(e.chart_id);
    submittedIds.add(e.chart_id);
  }
  const activeCharts = yearCharts.filter((c) => c.active || assignedIds.has(c.id));
  const chartChips: DashboardChartChip[] = activeCharts
    .filter((c) => assignedIds.has(c.id) || c.kind === "regular")
    .map((c) => ({
      id: c.id,
      name: c.name,
      kind: c.kind,
      submitted: submittedIds.has(c.id),
    }))
    .sort((a, b) => Number(a.submitted) - Number(b.submitted) || a.name.localeCompare(b.name, "zh-Hant"));

  const submittedCount = chartChips.filter((c) => c.submitted).length;
  const missingCount = chartChips.length - submittedCount;

  // Trend series for current Top 5 over recent 8 weeks
  const trendWeekIndex = new Map(recentWeeks.map((w, i) => [w.id, i]));
  const pointsBySong = new Map<number, number[]>();
  for (const r of (trendRankRes.data ?? []) as { week_id: number; song_id: number; total_points: number }[]) {
    const idx = trendWeekIndex.get(r.week_id);
    if (idx === undefined) continue;
    const arr = pointsBySong.get(r.song_id) ?? new Array(recentWeeks.length).fill(0);
    arr[idx] = r.total_points;
    pointsBySong.set(r.song_id, arr);
  }
  const trend: WeeklyTrend = {
    weeks: recentWeeks.map((w) => ({ year: w.year, week: w.week })),
    series: topTrendSongs.map((r) => ({
      songId: r.songId,
      title: r.title,
      artist: r.artist,
      points: pointsBySong.get(r.songId) ?? new Array(recentWeeks.length).fill(0),
    })),
  };

  // YTD Top 5 songs & artists (official Top-10-weeks points)
  const ytdSongAgg = new Map<number, { points: number; champions: number }>();
  for (const r of ytdRankRes.rows) {
    const cur = ytdSongAgg.get(r.song_id) ?? { points: 0, champions: 0 };
    cur.points += r.total_points;
    if (r.rank === 1) cur.champions += 1;
    ytdSongAgg.set(r.song_id, cur);
  }

  const ytdSongIds = [...ytdSongAgg.keys()];
  let ytdTopSongs: DashboardData["ytdTopSongs"] = [];
  let ytdTopArtists: DashboardData["ytdTopArtists"] = [];

  if (ytdSongIds.length > 0) {
    const [ytdSongsRes, linksRes, artistsRes] = await Promise.all([
      supabase
        .from("songs")
        .select("id, title, primary_artist_id, collaborators")
        .in("id", ytdSongIds),
      supabase
        .from("song_artists")
        .select("song_id, artist_id, role")
        .in("song_id", ytdSongIds),
      fetchAllRows<{ id: number; name: string }>(supabase, (f, t) =>
        supabase.from("artists").select("id, name").range(f, t),
      ),
    ]);
    const artistMap = new Map(artistsRes.rows.map((a) => [a.id, a.name]));
    const songsList = (ytdSongsRes.data ?? []) as {
      id: number;
      title: string;
      primary_artist_id: number;
      collaborators: string | null;
    }[];
    const songInfoMap = new Map(songsList.map((s) => [s.id, s]));

    ytdTopSongs = [...ytdSongAgg.entries()]
      .map(([songId, a]) => {
        const s = songInfoMap.get(songId);
        return {
          songId,
          title: s?.title ?? `#${songId}`,
          artist: s ? (artistMap.get(s.primary_artist_id) ?? "—") : "—",
          artistId: s?.primary_artist_id ?? null,
          totalPoints: a.points,
          champions: a.champions,
        };
      })
      .sort((a, b) => b.totalPoints - a.totalPoints || b.champions - a.champions)
      .slice(0, 5);

    const featuredBySong = new Map<number, Set<number>>();
    for (const l of (linksRes.data ?? []) as { song_id: number; artist_id: number; role: string }[]) {
      if (l.role === "primary") continue;
      const set = featuredBySong.get(l.song_id) ?? new Set<number>();
      set.add(l.artist_id);
      featuredBySong.set(l.song_id, set);
    }
    const artistAgg = new Map<number, { points: number; champions: number }>();
    const addArtist = (artistId: number, pts: number, champs: number) => {
      const cur = artistAgg.get(artistId) ?? { points: 0, champions: 0 };
      cur.points += pts;
      cur.champions += champs;
      artistAgg.set(artistId, cur);
    };
    for (const [songId, a] of ytdSongAgg.entries()) {
      const s = songInfoMap.get(songId);
      if (!s) continue;
      addArtist(s.primary_artist_id, a.points, a.champions);
      for (const fid of featuredBySong.get(songId) ?? []) {
        if (fid !== s.primary_artist_id) addArtist(fid, a.points / 2, a.champions);
      }
    }
    ytdTopArtists = [...artistAgg.entries()]
      .map(([artistId, a]) => ({
        artistId,
        name: artistMap.get(artistId) ?? `#${artistId}`,
        totalPoints: a.points,
        champions: a.champions,
      }))
      .sort((a, b) => b.totalPoints - a.totalPoints || b.champions - a.champions)
      .slice(0, 5);
  }

  const topClimbers = [...rows]
    .filter((r) => typeof r.delta === "number" && r.delta > 0)
    .sort((a, b) => (b.delta ?? 0) - (a.delta ?? 0) || a.rank - b.rank)
    .slice(0, 5);
  const newEntries = rows.filter((r) => r.isNew).slice(0, 6);

  return {
    status: "ok",
    data: {
      week,
      prevWeek,
      rows,
      champion: rows[0] ?? null,
      biggestClimber: topClimbers[0] ?? null,
      highestNewEntry: newEntries[0] ?? null,
      newEntries,
      topClimbers,
      trend,
      submissionStatus: {
        submittedCount,
        missingCount,
        assignedCount: chartChips.length,
        charts: chartChips,
      },
      ytdTopSongs,
      ytdTopArtists,
      pendingSubmissionsCount: pendingRes.error ? 0 : (pendingRes.count ?? 0),
    },
  };
}

