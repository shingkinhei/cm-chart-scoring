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
  releaseDate: string | null; releaseYear: number | null; language: string | null;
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
    supabase.from("songs").select("id, title, collaborators, release_date, release_year, language, artists:primary_artist_id(name, artist_type)"),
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
      releaseDate: s.release_date ?? null,
      // Canonical release year; fallbacks keep pre-migration rows mapped.
      releaseYear: s.release_year ?? (s.release_date ? Number(s.release_date.slice(0, 4)) : null)
        ?? (a && a.years.size ? Math.min(...a.years) : null),
      language: s.language ?? null,
    };
  });
  const years = [...new Set(summaries.map((s) => s.releaseYear).filter((y): y is number => y !== null))].sort((a, b) => b - a);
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
    .select("id, title, collaborators, release_date, release_year, language, artists:primary_artist_id(name, artist_type)").eq("id", id).maybeSingle();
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
    releaseDate: (song as any).release_date ?? null,
    releaseYear: (song as any).release_year
      ?? ((song as any).release_date ? Number(String((song as any).release_date).slice(0, 4)) : null)
      ?? (history.length ? Math.min(...history.map((h) => h.year)) : null),
    language: (song as any).language ?? null,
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
  const { data: songs, error: songError } = await supabase.from("songs")
    .select("id, title, collaborators, artists:primary_artist_id(name)")
    .in("id", records.map((r) => r.song_id));
  if (songError) return { status: "error" as const, message: songError.message, weeks, years };
  const songMap = new Map<number, SongRecord>();
  for (const s of (songs ?? []) as SongRecord[]) songMap.set(s.id, s);
  const rows: RankingRow[] = records.map((r) => {
    const song = songMap.get(r.song_id);
    return { rank: r.rank, title: song?.title ?? `#${r.song_id}`, artist: artistName(song?.artists),
      collaborators: song?.collaborators ?? null, chartCount: r.chart_count, champions: r.champions,
      runnersUp: r.runners_up, thirds: r.thirds, totalPoints: r.total_points };
  });
  return { status: "ok" as const, week: { year: target.year, week: target.week }, rows, weeks, years };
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

export type ArtistSongRole = "lead" | "featured";

export type ArtistMappedSong = {
  id: number; title: string; role: ArtistSongRole;
  leadArtist: string; collaborators: string | null;
  releaseDate: string | null; language: string | null;
  bestRank: number | null; totalPoints: number;
  weeksCharted: number; champions: number;
};

export type ArtistSummary = {
  id: number; name: string; artistType: ArtistType;
  leadCount: number; featuredCount: number; songCount: number;
  totalPoints: number; bestRank: number | null;
};

async function loadArtistMappingData() {
  const supabase = getSupabase();
  if (!supabase) return { status: "not-configured" as const };
  const [artistsRes, songsRes, linksRes, rankingRes] = await Promise.all([
    supabase.from("artists").select("id, name, artist_type").order("name"),
    supabase.from("songs").select("id, title, primary_artist_id, collaborators, release_date, language").order("title"),
    supabase.from("song_artists").select("song_id, artist_id, role"),
    supabase.from("weekly_ranking").select("song_id, total_points, champions, rank"),
  ]);
  const err = artistsRes.error ?? songsRes.error ?? linksRes.error ?? rankingRes.error;
  if (err) return { status: "error" as const, message: err.message };

  const artists = (artistsRes.data ?? []) as { id: number; name: string; artist_type: string | null }[];
  const songs = (songsRes.data ?? []) as {
    id: number; title: string; primary_artist_id: number;
    collaborators: string | null; release_date: string | null; language: string | null;
  }[];
  const links = (linksRes.data ?? []) as { song_id: number; artist_id: number; role: string }[];

  type Agg = { points: number; champions: number; weeks: number; bestRank: number | null };
  const agg = new Map<number, Agg>();
  for (const r of (rankingRes.data ?? []) as any[]) {
    const a = agg.get(r.song_id) ?? { points: 0, champions: 0, weeks: 0, bestRank: null };
    a.points += r.total_points; a.champions += r.champions; a.weeks += 1;
    a.bestRank = a.bestRank === null ? r.rank : Math.min(a.bestRank, r.rank);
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
      const a = agg.get(s.id);
      mapped.push({
        id: s.id, title: s.title, role,
        leadArtist: artistNameById.get(s.primary_artist_id) ?? "—",
        collaborators: s.collaborators ?? null,
        releaseDate: s.release_date ?? null, language: s.language ?? null,
        bestRank: a?.bestRank ?? null, totalPoints: a?.points ?? 0,
        weeksCharted: a?.weeks ?? 0, champions: a?.champions ?? 0,
      });
    }
    mapped.sort((x, y) =>
      (x.role === y.role ? 0 : x.role === "lead" ? -1 : 1) ||
      y.totalPoints - x.totalPoints ||
      (y.releaseDate ?? "").localeCompare(x.releaseDate ?? "") ||
      x.title.localeCompare(y.title, "zh-Hant"));
    mappedByArtist.set(artist.id, mapped);
  }
  return { status: "ok" as const, artists, mappedByArtist };
}

export async function getArtists() {
  const data = await loadArtistMappingData();
  if (data.status !== "ok") return data;
  const summaries: ArtistSummary[] = data.artists.map((a) => {
    const mapped = data.mappedByArtist.get(a.id) ?? [];
    const ranks = mapped.map((s) => s.bestRank).filter((r): r is number => r !== null);
    return {
      id: a.id, name: a.name,
      artistType: (["male", "female", "group", "mixed"].includes(a.artist_type ?? "")
        ? a.artist_type : "unknown") as ArtistType,
      leadCount: mapped.filter((s) => s.role === "lead").length,
      featuredCount: mapped.filter((s) => s.role === "featured").length,
      songCount: mapped.length,
      totalPoints: mapped.reduce((sum, s) => sum + s.totalPoints, 0),
      bestRank: ranks.length ? Math.min(...ranks) : null,
    };
  }).sort((x, y) => y.songCount - x.songCount || y.totalPoints - x.totalPoints ||
    x.name.localeCompare(y.name, "zh-Hant"));
  return { status: "ok" as const, artists: summaries };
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
    },
    songs: data.mappedByArtist.get(id) ?? [],
  };
}
