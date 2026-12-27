import { createClient, type SupabaseClient } from "@supabase/supabase-js";

export function getSupabase(): SupabaseClient | null {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !anonKey) return null;
  return createClient(url, anonKey);
}

export type RankingRow = {
  rank: number;
  title: string;
  artist: string;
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
    .select("id, title, artists:primary_artist_id(name)")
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
