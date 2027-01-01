import type { SupabaseClient } from "@supabase/supabase-js";
import { mergeCollaboratorStrings, parseCompoundArtist } from "@/lib/artist-split";

export type SubmitRow = {
  position: number;
  title: string;
  artist: string;
  collaborators: string;
  release_year: number | null;
  /** Candidate song id when picked from the dropdown; null for free text. */
  song_id?: number | null;
  /** "plug" = 候選派台歌曲；"non-plug" = 非派台／自薦自由填寫。 */
  source?: "plug" | "non-plug";
};

export function normalizeName(value: string): string {
  return value.normalize("NFKC").trim().toLowerCase().replace(/\s+/g, " ");
}

export function validateRows(rows: SubmitRow[]): string | null {
  const filled = rows.filter((r) => r.title || r.artist || r.collaborators);
  if (filled.length === 0) return "請最少填一首歌。";
  const incomplete = filled.find((r) => !r.title || !r.artist);
  if (incomplete) return `第 ${incomplete.position} 位要同時填歌名同主唱歌手（合唱歌手可選）。`;
  const seen = new Set<string>();
  for (const row of filled) {
    const split = parseCompoundArtist(row.artist);
    const effectiveArtist = split ? split.primary : row.artist;
    const key = `${normalizeName(row.title)}|${normalizeName(effectiveArtist)}`;
    if (seen.has(key)) return `「${row.title}」喺呢個榜重複咗。`;
    seen.add(key);
    if (row.release_year !== null && (row.release_year < 1900 || row.release_year > 2100)) {
      return `第 ${row.position} 位推出年份唔正確。`;
    }
  }
  return null;
}

async function ensureArtist(supabase: SupabaseClient, name: string): Promise<number> {
  const { data, error } = await supabase
    .from("artists")
    .upsert({ name }, { onConflict: "name" })
    .select("id")
    .single();
  if (error) throw new Error(`儲存歌手「${name}」失敗：${error.message}`);
  return (data as { id: number }).id;
}

/**
 * Write one chart's week entries (admin RLS required): upserts
 * artists/songs, replaces chart_entries for week+chart, marks submitted.
 * Automatically splits compound primary artist strings (e.g. "A / B", "A feat. B")
 * into primary artist + collaborators so duplicate compound artist rows are avoided.
 */
export async function applyChartEntries(
  supabase: SupabaseClient,
  weekId: number,
  chartId: number,
  rows: SubmitRow[],
): Promise<number> {
  const filled = rows.filter((r) => r.title && r.artist);
  const entries: { week_id: number; chart_id: number; song_id: number; position: number }[] = [];
  for (const row of filled) {
    const split = parseCompoundArtist(row.artist);
    const primaryName = split ? split.primary : row.artist.trim();
    const effectiveCollaborators = split
      ? mergeCollaboratorStrings(row.collaborators, split.featured, primaryName)
      : row.collaborators.trim();

    const artistId = await ensureArtist(supabase, primaryName);
    const { data: songData, error: songErr } = await supabase
      .from("songs")
      .upsert(
        {
          title: row.title,
          normalized_title: normalizeName(row.title),
          primary_artist_id: artistId,
          collaborators: effectiveCollaborators || null,
          ...(row.release_year ? { release_year: row.release_year } : {}),
        },
        { onConflict: "normalized_title,primary_artist_id" },
      )
      .select("id")
      .single();
    if (songErr) throw new Error(`儲存歌曲「${row.title}」失敗：${songErr.message}`);
    const songId = (songData as { id: number }).id;

    const links = [{ song_id: songId, artist_id: artistId, role: "primary", share: 1 }];
    for (const name of effectiveCollaborators.split(/\s*(?:\/|／|、|,|，)\s*/).map((s) => s.trim()).filter(Boolean)) {
      if (normalizeName(name) === normalizeName(primaryName)) continue;
      const featuredId = await ensureArtist(supabase, name);
      links.push({ song_id: songId, artist_id: featuredId, role: "featured", share: 1 });
    }
    const { error: linkErr } = await supabase
      .from("song_artists")
      .upsert(links, { onConflict: "song_id,artist_id", ignoreDuplicates: true });
    if (linkErr) throw new Error(`連結歌曲歌手失敗：${linkErr.message}`);

    entries.push({ week_id: weekId, chart_id: chartId, song_id: songId, position: row.position });
  }

  const { error: deleteErr } = await supabase
    .from("chart_entries").delete().eq("week_id", weekId).eq("chart_id", chartId);
  if (deleteErr) throw new Error(`清除舊入榜失敗：${deleteErr.message}`);
  if (entries.length > 0) {
    const { error } = await supabase.from("chart_entries").insert(entries);
    if (error) throw new Error(`儲存入榜失敗：${error.message}`);
  }
  const { error: markErr } = await supabase
    .from("week_charts")
    .upsert({ week_id: weekId, chart_id: chartId, submitted: true }, { onConflict: "week_id,chart_id" });
  if (markErr) throw new Error(`標記已交榜失敗：${markErr.message}`);
  return entries.length;
}

export async function ensureWeek(
  supabase: SupabaseClient, year: number, week: number,
): Promise<number> {
  const { data, error } = await supabase
    .from("weeks")
    .upsert({ year, week }, { onConflict: "year,week" })
    .select("id")
    .single();
  if (error) throw new Error(`建立週數失敗：${error.message}`);
  return (data as { id: number }).id;
}
