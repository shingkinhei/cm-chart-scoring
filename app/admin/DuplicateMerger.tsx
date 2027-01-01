"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import {
  matchSplitArtistName,
  parseCompoundArtist,
  type CompoundArtistSplit,
} from "@/lib/artist-split";

export type MergerSong = {
  id: number;
  title: string;
  normalized_title: string;
  primary_artist_id: number;
  collaborators: string | null;
  release_date?: string | null;
  release_year?: number | null;
  composer?: string | null;
  lyricist?: string | null;
  arranger?: string | null;
  producer?: string | null;
};

export type MergerArtist = {
  id: number;
  name: string;
  artist_type?: string | null;
  debut_year?: number | null;
};

type CreditPersonRow = {
  id: number;
  name: string;
  normalized_name: string;
  artist_id: number | null;
  note: string | null;
  linkCount: number;
};

type MergeTab = "songs" | "artists" | "credits" | "split";
type SongGroupKind = "same-artist" | "cross-artist";
type SplitReasonFilter = "all" | "slash" | "feat" | "other";

type CompoundArtistCandidate = {
  artist: MergerArtist;
  parsed: CompoundArtistSplit;
  songs: MergerSong[];
};

type SongDupGroup = {
  key: string;
  kind: SongGroupKind;
  label: string;
  songs: MergerSong[];
};

type ArtistDupGroup = {
  key: string;
  label: string;
  artists: MergerArtist[];
};

type CreditDupGroup = {
  key: string;
  label: string;
  people: CreditPersonRow[];
};

/** Normalize strings aggressively for duplicate candidate detection (ignore case, whitespace, punctuation). */
function looseKey(value: string): string {
  return value
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[\s\p{P}\p{S}·・，。！？（）【】「」『』《》\-_/]+/gu, "")
    .trim();
}

async function fetchAll<T>(
  query: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: { message: string } | null }>,
): Promise<{ rows: T[]; error: string | null }> {
  const rows: T[] = [];
  const pageSize = 1000;
  for (let from = 0; ; from += pageSize) {
    const { data, error } = await query(from, from + pageSize - 1);
    if (error) return { rows, error: error.message };
    const batch = data ?? [];
    rows.push(...batch);
    if (batch.length < pageSize) break;
  }
  return { rows, error: null };
}

export default function DuplicateMerger({
  supabase,
  songs,
  artists,
  onChanged,
  initialTab = "songs",
}: {
  supabase: SupabaseClient;
  songs: MergerSong[];
  artists: MergerArtist[];
  onChanged: () => Promise<void>;
  initialTab?: MergeTab;
}) {
  const [tab, setTab] = useState<MergeTab>(initialTab);
  const [songGroupFilter, setSongGroupFilter] = useState<"all" | SongGroupKind>("all");
  const [splitReasonFilter, setSplitReasonFilter] = useState<SplitReasonFilter>("all");
  const [search, setSearch] = useState("");
  const [loadingAux, setLoadingAux] = useState(false);
  const [busy, setBusy] = useState(false);
  const [batchProgress, setBatchProgress] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Entry counts per song, song_artists counts per artist, and credit_people rows
  const [entryCountBySong, setEntryCountBySong] = useState<Record<number, number>>({});
  const [creditPeople, setCreditPeople] = useState<CreditPersonRow[]>([]);

  // Per-group selected target & checked sources
  const [groupTargets, setGroupTargets] = useState<Record<string, number>>({});
  const [groupExcluded, setGroupExcluded] = useState<Record<string, Record<number, boolean>>>({});

  // Compound artist split drafts & batch selection
  const [splitDrafts, setSplitDrafts] = useState<Record<number, { primary: string; featuredText: string }>>({});
  const [splitSelectedIds, setSplitSelectedIds] = useState<Record<number, boolean>>({});
  const [manualSplitSearch, setManualSplitSearch] = useState("");
  const [manualSplitArtistId, setManualSplitArtistId] = useState<number | null>(null);
  const [manualSplitPrimary, setManualSplitPrimary] = useState("");
  const [manualSplitFeatured, setManualSplitFeatured] = useState("");

  // Manual merge states
  const [showManual, setShowManual] = useState(false);
  const [manualSearchTarget, setManualSearchTarget] = useState("");
  const [manualSearchSource, setManualSearchSource] = useState("");
  const [manualTargetId, setManualTargetId] = useState<number | null>(null);
  const [manualSourceIds, setManualSourceIds] = useState<number[]>([]);

  const artistNameById = useMemo(
    () => new Map(artists.map((a) => [a.id, a.name])),
    [artists],
  );

  const songCountByArtist = useMemo(() => {
    const map: Record<number, number> = {};
    for (const s of songs) {
      map[s.primary_artist_id] = (map[s.primary_artist_id] ?? 0) + 1;
    }
    return map;
  }, [songs]);

  const loadAuxData = useCallback(async () => {
    setLoadingAux(true);
    try {
      const [entriesRes, peopleRes, linksRes] = await Promise.all([
        fetchAll<{ song_id: number }>((f, t) =>
          supabase.from("chart_entries").select("song_id").range(f, t),
        ),
        fetchAll<{ id: number; name: string; normalized_name: string; artist_id: number | null; note: string | null }>((f, t) =>
          supabase.from("credit_people").select("id, name, normalized_name, artist_id, note").order("name").range(f, t),
        ),
        fetchAll<{ person_id: number }>((f, t) =>
          supabase.from("song_credits").select("person_id").range(f, t),
        ),
      ]);

      if (!entriesRes.error) {
        const counts: Record<number, number> = {};
        for (const r of entriesRes.rows) {
          counts[r.song_id] = (counts[r.song_id] ?? 0) + 1;
        }
        setEntryCountBySong(counts);
      }

      if (!peopleRes.error) {
        const linkCounts: Record<number, number> = {};
        if (!linksRes.error) {
          for (const l of linksRes.rows) {
            linkCounts[l.person_id] = (linkCounts[l.person_id] ?? 0) + 1;
          }
        }
        setCreditPeople(
          peopleRes.rows.map((p) => ({
            ...p,
            linkCount: linkCounts[p.id] ?? 0,
          })),
        );
      }
    } finally {
      setLoadingAux(false);
    }
  }, [supabase]);

  useEffect(() => {
    void loadAuxData();
  }, [loadAuxData]);

  // Reset manual selection when switching sub-tab
  useEffect(() => {
    setManualTargetId(null);
    setManualSourceIds([]);
    setManualSearchTarget("");
    setManualSearchSource("");
  }, [tab]);

  // ---- Auto-detected duplicate song groups ----
  const songDupGroups = useMemo<SongDupGroup[]>(() => {
    const groups: SongDupGroup[] = [];
    const sameArtistMap = new Map<string, MergerSong[]>();
    const byLooseTitleMap = new Map<string, MergerSong[]>();

    for (const s of songs) {
      const lk = looseKey(s.title);
      if (!lk) continue;
      const saKey = `${s.primary_artist_id}:${lk}`;
      const saArr = sameArtistMap.get(saKey) ?? [];
      saArr.push(s);
      sameArtistMap.set(saKey, saArr);

      if (lk.length >= 2) {
        const tArr = byLooseTitleMap.get(lk) ?? [];
        tArr.push(s);
        byLooseTitleMap.set(lk, tArr);
      }
    }

    const coveredSongIds = new Set<number>();
    const sortSongs = (arr: MergerSong[]) =>
      [...arr].sort(
        (a, b) =>
          (entryCountBySong[b.id] ?? 0) - (entryCountBySong[a.id] ?? 0) ||
          a.id - b.id,
      );

    // 1. Same artist + same loose title (highest confidence)
    for (const [saKey, list] of sameArtistMap) {
      if (list.length < 2) continue;
      const sorted = sortSongs(list);
      for (const s of sorted) coveredSongIds.add(s.id);
      const artistName = artistNameById.get(sorted[0].primary_artist_id) ?? `#${sorted[0].primary_artist_id}`;
      groups.push({
        key: `song-sa-${saKey}`,
        kind: "same-artist",
        label: `${sorted[0].title} — ${artistName}`,
        songs: sorted,
      });
    }

    // 2. Same loose title across different artist rows (e.g. feat./collab spelling differences)
    for (const [lk, list] of byLooseTitleMap) {
      if (list.length < 2) continue;
      const distinctArtists = new Set(list.map((s) => s.primary_artist_id));
      if (distinctArtists.size < 2) continue;
      // Avoid duplicating exact same set already covered
      if (list.every((s) => coveredSongIds.has(s.id))) continue;
      const sorted = sortSongs(list);
      groups.push({
        key: `song-xa-${lk}`,
        kind: "cross-artist",
        label: `${sorted[0].title}（${distinctArtists.size} 種歌手寫法）`,
        songs: sorted,
      });
    }

    return groups.sort(
      (a, b) =>
        (a.kind === b.kind ? 0 : a.kind === "same-artist" ? -1 : 1) ||
        b.songs.length - a.songs.length ||
        (entryCountBySong[b.songs[0].id] ?? 0) - (entryCountBySong[a.songs[0].id] ?? 0),
    );
  }, [songs, entryCountBySong, artistNameById]);

  // ---- Auto-detected duplicate artist groups ----
  const artistDupGroups = useMemo<ArtistDupGroup[]>(() => {
    const map = new Map<string, MergerArtist[]>();
    for (const a of artists) {
      const lk = looseKey(a.name);
      if (lk.length < 2) continue;
      const arr = map.get(lk) ?? [];
      arr.push(a);
      map.set(lk, arr);
    }
    const groups: ArtistDupGroup[] = [];
    for (const [lk, list] of map) {
      if (list.length < 2) continue;
      const sorted = [...list].sort(
        (a, b) => (songCountByArtist[b.id] ?? 0) - (songCountByArtist[a.id] ?? 0) || a.id - b.id,
      );
      groups.push({
        key: `artist-${lk}`,
        label: sorted[0].name,
        artists: sorted,
      });
    }
    return groups.sort(
      (a, b) =>
        b.artists.length - a.artists.length ||
        (songCountByArtist[b.artists[0].id] ?? 0) - (songCountByArtist[a.artists[0].id] ?? 0),
    );
  }, [artists, songCountByArtist]);

  // ---- Auto-detected duplicate credit people groups ----
  const creditDupGroups = useMemo<CreditDupGroup[]>(() => {
    const map = new Map<string, CreditPersonRow[]>();
    for (const p of creditPeople) {
      const lk = looseKey(p.name);
      if (lk.length < 2) continue;
      const arr = map.get(lk) ?? [];
      arr.push(p);
      map.set(lk, arr);
    }
    const groups: CreditDupGroup[] = [];
    for (const [lk, list] of map) {
      if (list.length < 2) continue;
      const sorted = [...list].sort((a, b) => b.linkCount - a.linkCount || a.id - b.id);
      groups.push({
        key: `credit-${lk}`,
        label: sorted[0].name,
        people: sorted,
      });
    }
    return groups.sort((a, b) => b.people.length - a.people.length || b.people[0].linkCount - a.people[0].linkCount);
  }, [creditPeople]);

  const filteredSongGroups = useMemo(() => {
    const q = search.trim().toLowerCase();
    return songDupGroups.filter((g) => {
      if (songGroupFilter !== "all" && g.kind !== songGroupFilter) return false;
      if (!q) return true;
      return g.songs.some((s) => {
        const aName = artistNameById.get(s.primary_artist_id) ?? "";
        return `${s.title} ${aName} ${s.collaborators ?? ""}`.toLowerCase().includes(q);
      });
    });
  }, [songDupGroups, songGroupFilter, search, artistNameById]);

  const filteredArtistGroups = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return artistDupGroups;
    return artistDupGroups.filter((g) => g.artists.some((a) => a.name.toLowerCase().includes(q)));
  }, [artistDupGroups, search]);

  const filteredCreditGroups = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return creditDupGroups;
    return creditDupGroups.filter((g) => g.people.some((p) => p.name.toLowerCase().includes(q)));
  }, [creditDupGroups, search]);

  function getTarget(groupKey: string, defaultId: number): number {
    return groupTargets[groupKey] ?? defaultId;
  }

  function isChecked(groupKey: string, itemId: number, targetId: number): boolean {
    if (itemId === targetId) return false;
    return !(groupExcluded[groupKey]?.[itemId] ?? false);
  }

  function toggleSourceChecked(groupKey: string, itemId: number) {
    setGroupExcluded((prev) => ({
      ...prev,
      [groupKey]: {
        ...(prev[groupKey] ?? {}),
        [itemId]: !(prev[groupKey]?.[itemId] ?? false),
      },
    }));
  }

  async function runMergeSongs(targetId: number, sourceIds: number[], targetLabel: string) {
    if (sourceIds.length === 0) {
      setError("請最少勾選一首要合併嘅重複歌曲。");
      return;
    }
    if (
      typeof window !== "undefined" &&
      !window.confirm(
        `確定將 ${sourceIds.length} 首重複歌曲合併入主歌「${targetLabel}」（#${targetId}）？\n\n系統會自動轉移所有入榜名次（同週同榜保留較高名次）、補齊年份／合唱／詞曲編監，再刪除舊歌。此操作無法自動復原。`,
      )
    ) {
      return;
    }
    setBusy(true);
    setError(null);
    setMessage(null);
    try {
      const { data, error: rpcErr } = await supabase.rpc("merge_songs", {
        p_target_song_id: targetId,
        p_source_song_ids: sourceIds,
      });
      if (rpcErr) throw new Error(rpcErr.message);
      const res = (data ?? {}) as { merged_songs?: number; moved_entries?: number; deduped_entries?: number };
      await Promise.all([onChanged(), loadAuxData()]);
      setManualSourceIds([]);
      setMessage(
        `已將 ${res.merged_songs ?? sourceIds.length} 首重複歌合併入「${targetLabel}」：轉移 ${res.moved_entries ?? 0} 筆入榜紀錄` +
          ((res.deduped_entries ?? 0) > 0 ? `（清理 ${res.deduped_entries} 筆同週同榜重複名次）` : "") +
          "，聯榜分數已即時合體！",
      );
    } catch (err) {
      setError(`合併歌曲失敗：${err instanceof Error ? err.message : "未知錯誤"}`);
    } finally {
      setBusy(false);
    }
  }

  async function runMergeArtists(targetId: number, sourceIds: number[], targetLabel: string) {
    if (sourceIds.length === 0) {
      setError("請最少勾選一位要合併嘅重複歌手。");
      return;
    }
    if (
      typeof window !== "undefined" &&
      !window.confirm(
        `確定將 ${sourceIds.length} 位重複歌手合併入「${targetLabel}」（#${targetId}）？\n\n系統會自動轉移旗下歌曲（如遇同名歌會自動合併入榜紀錄）、合唱連結與幕後關聯，並繼承分類與出道年份。此操作無法自動復原。`,
      )
    ) {
      return;
    }
    setBusy(true);
    setError(null);
    setMessage(null);
    try {
      const { data, error: rpcErr } = await supabase.rpc("merge_artists", {
        p_target_artist_id: targetId,
        p_source_artist_ids: sourceIds,
      });
      if (rpcErr) throw new Error(rpcErr.message);
      const res = (data ?? {}) as {
        merged_artists?: number;
        moved_songs?: number;
        merged_colliding_songs?: number;
        moved_credit_links?: number;
      };
      await Promise.all([onChanged(), loadAuxData()]);
      setManualSourceIds([]);
      setMessage(
        `已將 ${res.merged_artists ?? sourceIds.length} 位重複歌手合併入「${targetLabel}」：轉移 ${res.moved_songs ?? 0} 首歌曲` +
          ((res.merged_colliding_songs ?? 0) > 0 ? `、自動合併 ${res.merged_colliding_songs} 首同名重複歌` : "") +
          ((res.moved_credit_links ?? 0) > 0 ? `、更新 ${res.moved_credit_links} 個幕後關聯` : "") +
          "。",
      );
    } catch (err) {
      setError(`合併歌手失敗：${err instanceof Error ? err.message : "未知錯誤"}`);
    } finally {
      setBusy(false);
    }
  }

  async function runMergeCredits(targetId: number, sourceIds: number[], targetLabel: string) {
    if (sourceIds.length === 0) {
      setError("請最少勾選一位要合併嘅重複幕後音樂人。");
      return;
    }
    if (
      typeof window !== "undefined" &&
      !window.confirm(
        `確定將 ${sourceIds.length} 位重複幕後人合併入「${targetLabel}」（#${targetId}）？\n\n系統會轉移全部詞曲編監連結、同步回寫歌曲幕後文字，並自動將舊名加為別名。`,
      )
    ) {
      return;
    }
    setBusy(true);
    setError(null);
    setMessage(null);
    try {
      const { data, error: rpcErr } = await supabase.rpc("merge_credit_people", {
        p_target_person_id: targetId,
        p_source_person_ids: sourceIds,
      });
      if (rpcErr) throw new Error(rpcErr.message);
      const res = (data ?? {}) as {
        merged_people?: number;
        moved_links?: number;
        added_aliases?: number;
      };
      await Promise.all([onChanged(), loadAuxData()]);
      setManualSourceIds([]);
      setMessage(
        `已將 ${res.merged_people ?? sourceIds.length} 位幕後音樂人合併入「${targetLabel}」：轉移 ${res.moved_links ?? 0} 筆幕後連結、新增 ${res.added_aliases ?? 0} 個別名，歌曲幕後文字已同步更新！`,
      );
    } catch (err) {
      setError(`合併幕後失敗：${err instanceof Error ? err.message : "未知錯誤"}`);
    } finally {
      setBusy(false);
    }
  }

  // ---- Auto-detected compound / collaboration artists ----
  const songsByPrimaryArtist = useMemo(() => {
    const map = new Map<number, MergerSong[]>();
    for (const s of songs) {
      const arr = map.get(s.primary_artist_id) ?? [];
      arr.push(s);
      map.set(s.primary_artist_id, arr);
    }
    return map;
  }, [songs]);

  const cleanArtists = useMemo(
    () => artists.filter((a) => parseCompoundArtist(a.name) === null),
    [artists],
  );

  const compoundCandidates = useMemo<CompoundArtistCandidate[]>(() => {
    const list: CompoundArtistCandidate[] = [];
    for (const a of artists) {
      const parsed = parseCompoundArtist(a.name);
      if (!parsed) continue;
      list.push({
        artist: a,
        parsed,
        songs: songsByPrimaryArtist.get(a.id) ?? [],
      });
    }
    return list.sort((a, b) => b.songs.length - a.songs.length || a.artist.name.localeCompare(b.artist.name, "zh-Hant"));
  }, [artists, songsByPrimaryArtist]);

  const filteredCompoundCandidates = useMemo(() => {
    const q = search.trim().toLowerCase();
    return compoundCandidates.filter((c) => {
      if (splitReasonFilter === "slash" && c.parsed.reason !== "slash") return false;
      if (splitReasonFilter === "feat" && c.parsed.reason !== "feat") return false;
      if (splitReasonFilter === "other" && c.parsed.reason !== "dunhao" && c.parsed.reason !== "x") return false;
      if (!q) return true;
      return (
        c.artist.name.toLowerCase().includes(q) ||
        c.songs.some((s) => s.title.toLowerCase().includes(q))
      );
    });
  }, [compoundCandidates, splitReasonFilter, search]);

  const getSplitDraft = useCallback(
    (c: CompoundArtistCandidate): { primary: string; featuredText: string } => {
      const existing = splitDrafts[c.artist.id];
      if (existing) return existing;
      // Auto-canonicalize exact normalized matches (e.g. "kayan9896" -> "Kayan9896")
      const pMatch = matchSplitArtistName(c.parsed.primary, cleanArtists);
      const primary = pMatch.kind === "exact" ? pMatch.artist.name : c.parsed.primary;
      const featured = c.parsed.featured.map((f) => {
        const m = matchSplitArtistName(f, cleanArtists);
        return m.kind === "exact" ? m.artist.name : f;
      });
      return { primary, featuredText: featured.join(" / ") };
    },
    [splitDrafts, cleanArtists],
  );

  function setDraftField(artistId: number, fallback: { primary: string; featuredText: string }, patch: Partial<{ primary: string; featuredText: string }>) {
    setSplitDrafts((prev) => ({
      ...prev,
      [artistId]: {
        ...(prev[artistId] ?? fallback),
        ...patch,
      },
    }));
  }

  function swapDraftPrimary(artistId: number, current: { primary: string; featuredText: string }) {
    const featured = current.featuredText.split(/\s*[\/／、]\s*/).map((s) => s.trim()).filter(Boolean);
    if (featured.length === 0) return;
    const nextPrimary = featured[0];
    const nextFeatured = [current.primary.trim(), ...featured.slice(1)].filter(Boolean);
    setSplitDrafts((prev) => ({
      ...prev,
      [artistId]: { primary: nextPrimary, featuredText: nextFeatured.join(" / ") },
    }));
  }

  function parseFeaturedInput(text: string): string[] {
    return text
      .split(/\s*(?:\/|／|、|,|，)\s*/)
      .map((s) => s.trim())
      .filter(Boolean);
  }

  async function runSplitCompound(
    compoundArtist: MergerArtist,
    primaryName: string,
    featuredNames: string[],
    skipConfirm = false,
  ) {
    const cleanPrimary = primaryName.trim();
    const cleanFeatured = featuredNames.map((s) => s.trim()).filter(Boolean);
    if (!cleanPrimary) {
      setError("請填寫主唱歌手名稱。");
      return;
    }
    if (
      !skipConfirm &&
      typeof window !== "undefined" &&
      !window.confirm(
        `確定將複合歌手「${compoundArtist.name}」（#${compoundArtist.id}）拆解為：\n` +
          `• 主唱歌手：${cleanPrimary}\n` +
          `• 合唱歌手：${cleanFeatured.length ? cleanFeatured.join(" / ") : "（無）"}\n\n` +
          `系統會自動更新相關歌曲主唱／合唱與 song_artists 關聯、如有同名重複歌會自動合併入榜紀錄，再刪除舊複合歌手記錄。`,
      )
    ) {
      return;
    }

    setBusy(true);
    setError(null);
    setMessage(null);
    try {
      const { data, error: rpcErr } = await supabase.rpc("split_compound_artist", {
        p_compound_artist_id: compoundArtist.id,
        p_primary_artist_name: cleanPrimary,
        p_featured_artist_names: cleanFeatured,
      });
      if (rpcErr) throw new Error(rpcErr.message);
      const res = (data ?? {}) as {
        primary_artist_name?: string;
        featured_artist_names?: string[];
        updated_songs?: number;
        merged_songs?: number;
        deleted_compound?: boolean;
      };
      setSplitDrafts((prev) => {
        const next = { ...prev };
        delete next[compoundArtist.id];
        return next;
      });
      setSplitSelectedIds((prev) => {
        const next = { ...prev };
        delete next[compoundArtist.id];
        return next;
      });
      if (manualSplitArtistId === compoundArtist.id) {
        setManualSplitArtistId(null);
        setManualSplitPrimary("");
        setManualSplitFeatured("");
      }
      await Promise.all([onChanged(), loadAuxData()]);
      const featSummary = (res.featured_artist_names ?? cleanFeatured).join(" / ");
      setMessage(
        `已拆解「${compoundArtist.name}」→ 主唱「${res.primary_artist_name ?? cleanPrimary}」` +
          (featSummary ? ` + 合唱「${featSummary}」` : "") +
          `：更新 ${res.updated_songs ?? 0} 首歌曲` +
          ((res.merged_songs ?? 0) > 0 ? `、自動合併 ${res.merged_songs} 首重複歌` : "") +
          (res.deleted_compound ? "，已清理舊複合歌手記錄。" : "。"),
      );
    } catch (err) {
      setError(`拆解複合歌手失敗：${err instanceof Error ? err.message : "未知錯誤"}`);
    } finally {
      setBusy(false);
    }
  }

  async function runBatchSplit(items: CompoundArtistCandidate[]) {
    if (items.length === 0) {
      setError("請先勾選最少一位要批次拆解嘅複合歌手。");
      return;
    }
    if (
      typeof window !== "undefined" &&
      !window.confirm(
        `確定批次拆解已勾選嘅 ${items.length} 位複合歌手？\n\n每位會按各自欄位現時嘅「主唱歌手＋合唱歌手」拆解，如有同名重複歌會自動合併入榜紀錄，再刪除空殼複合歌手記錄。`,
      )
    ) {
      return;
    }

    setBusy(true);
    setError(null);
    setMessage(null);
    let okCount = 0;
    let totalUpdated = 0;
    let totalMerged = 0;
    const failures: string[] = [];

    try {
      for (let i = 0; i < items.length; i++) {
        const c = items[i];
        const draft = getSplitDraft(c);
        const cleanPrimary = draft.primary.trim();
        const cleanFeatured = parseFeaturedInput(draft.featuredText);
        setBatchProgress(`正在拆解 ${i + 1} / ${items.length}：${c.artist.name}…`);
        if (!cleanPrimary) {
          failures.push(`${c.artist.name}（主唱空白）`);
          continue;
        }
        const { data, error: rpcErr } = await supabase.rpc("split_compound_artist", {
          p_compound_artist_id: c.artist.id,
          p_primary_artist_name: cleanPrimary,
          p_featured_artist_names: cleanFeatured,
        });
        if (rpcErr) {
          failures.push(`${c.artist.name}（${rpcErr.message}）`);
          continue;
        }
        const res = (data ?? {}) as { updated_songs?: number; merged_songs?: number };
        okCount += 1;
        totalUpdated += res.updated_songs ?? 0;
        totalMerged += res.merged_songs ?? 0;
      }

      setSplitSelectedIds({});
      await Promise.all([onChanged(), loadAuxData()]);
      if (failures.length > 0) {
        setError(`其中 ${failures.length} 位拆解失敗：${failures.slice(0, 5).join("；")}${failures.length > 5 ? "…" : ""}`);
      }
      if (okCount > 0) {
        setMessage(
          `批次拆解完成：成功處理 ${okCount} 位複合歌手（更新 ${totalUpdated} 首歌曲` +
            (totalMerged > 0 ? `、自動合併 ${totalMerged} 首重複歌` : "") +
            "）。",
        );
      }
    } finally {
      setBatchProgress(null);
      setBusy(false);
    }
  }

  const manualSplitCandidates = useMemo(() => {
    const q = manualSplitSearch.trim().toLowerCase();
    if (!q) return [];
    return artists
      .filter((a) => a.name.toLowerCase().includes(q))
      .slice(0, 25);
  }, [artists, manualSplitSearch]);

  // Manual search candidates
  const manualTargetCandidates = useMemo(() => {
    const q = manualSearchTarget.trim().toLowerCase();
    if (!q) return [];
    if (tab === "songs") {
      return songs
        .filter((s) => `${s.title} ${artistNameById.get(s.primary_artist_id) ?? ""}`.toLowerCase().includes(q))
        .slice(0, 25)
        .map((s) => ({
          id: s.id,
          label: `${s.title} — ${artistNameById.get(s.primary_artist_id) ?? "?"}（${entryCountBySong[s.id] ?? 0} 筆・#${s.id}）`,
        }));
    }
    if (tab === "artists") {
      return artists
        .filter((a) => a.name.toLowerCase().includes(q))
        .slice(0, 25)
        .map((a) => ({
          id: a.id,
          label: `${a.name}（${songCountByArtist[a.id] ?? 0} 首・#${a.id}）`,
        }));
    }
    return creditPeople
      .filter((p) => p.name.toLowerCase().includes(q))
      .slice(0, 25)
      .map((p) => ({
        id: p.id,
        label: `${p.name}（${p.linkCount} 筆幕後・#${p.id}）`,
      }));
  }, [tab, manualSearchTarget, songs, artists, creditPeople, artistNameById, entryCountBySong, songCountByArtist]);

  const manualSourceCandidates = useMemo(() => {
    const q = manualSearchSource.trim().toLowerCase();
    if (!q) return [];
    if (tab === "songs") {
      return songs
        .filter(
          (s) =>
            s.id !== manualTargetId &&
            !manualSourceIds.includes(s.id) &&
            `${s.title} ${artistNameById.get(s.primary_artist_id) ?? ""}`.toLowerCase().includes(q),
        )
        .slice(0, 25)
        .map((s) => ({
          id: s.id,
          label: `${s.title} — ${artistNameById.get(s.primary_artist_id) ?? "?"}（${entryCountBySong[s.id] ?? 0} 筆・#${s.id}）`,
        }));
    }
    if (tab === "artists") {
      return artists
        .filter((a) => a.id !== manualTargetId && !manualSourceIds.includes(a.id) && a.name.toLowerCase().includes(q))
        .slice(0, 25)
        .map((a) => ({
          id: a.id,
          label: `${a.name}（${songCountByArtist[a.id] ?? 0} 首・#${a.id}）`,
        }));
    }
    return creditPeople
      .filter((p) => p.id !== manualTargetId && !manualSourceIds.includes(p.id) && p.name.toLowerCase().includes(q))
      .slice(0, 25)
      .map((p) => ({
        id: p.id,
        label: `${p.name}（${p.linkCount} 筆幕後・#${p.id}）`,
      }));
  }, [tab, manualSearchSource, manualTargetId, manualSourceIds, songs, artists, creditPeople, artistNameById, entryCountBySong, songCountByArtist]);

  const manualTargetLabel = useMemo(() => {
    if (manualTargetId === null) return null;
    if (tab === "songs") {
      const s = songs.find((x) => x.id === manualTargetId);
      return s ? `${s.title} — ${artistNameById.get(s.primary_artist_id) ?? "?"}` : `#${manualTargetId}`;
    }
    if (tab === "artists") {
      return artists.find((x) => x.id === manualTargetId)?.name ?? `#${manualTargetId}`;
    }
    return creditPeople.find((x) => x.id === manualTargetId)?.name ?? `#${manualTargetId}`;
  }, [tab, manualTargetId, songs, artists, creditPeople, artistNameById]);

  const manualItemLabel = (id: number) => {
    if (tab === "songs") {
      const s = songs.find((x) => x.id === id);
      return s ? `${s.title} — ${artistNameById.get(s.primary_artist_id) ?? "?"} (#${id})` : `#${id}`;
    }
    if (tab === "artists") {
      const a = artists.find((x) => x.id === id);
      return a ? `${a.name} (#${id})` : `#${id}`;
    }
    const p = creditPeople.find((x) => x.id === id);
    return p ? `${p.name} (#${id})` : `#${id}`;
  };

  return (
    <div>
      {/* Sub-tabs: Songs / Artists / Credits */}
      <div className="tab-bar" role="tablist" aria-label="重複資料合併類型" style={{ marginTop: 0 }}>
        <button
          type="button"
          role="tab"
          aria-selected={tab === "songs"}
          className={`tab-btn${tab === "songs" ? " active" : ""}`}
          onClick={() => { setTab("songs"); setError(null); }}
        >
          🎵 重複歌曲
          <span className="tab-count">{songDupGroups.length}</span>
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === "artists"}
          className={`tab-btn${tab === "artists" ? " active" : ""}`}
          onClick={() => { setTab("artists"); setError(null); }}
        >
          🎤 重複歌手
          <span className="tab-count">{artistDupGroups.length}</span>
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === "credits"}
          className={`tab-btn${tab === "credits" ? " active" : ""}`}
          onClick={() => { setTab("credits"); setError(null); }}
        >
          🎬 重複幕後
          <span className="tab-count">{creditDupGroups.length}</span>
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === "split"}
          className={`tab-btn${tab === "split" ? " active" : ""}`}
          onClick={() => { setTab("split"); setError(null); }}
        >
          ✂️ 拆解合唱歌手
          <span className="tab-count">{compoundCandidates.length}</span>
        </button>
      </div>

      {error && <p className="admin-error">{error}</p>}
      {message && <p className="admin-success">{message}</p>}
      {batchProgress && <p className="muted" style={{ fontSize: "0.86rem", marginBottom: 8 }}>⏳ {batchProgress}</p>}

      {/* Filter & Manual Merge Toggle Bar */}
      <div className="admin-row" style={{ justifyContent: "space-between", marginBottom: 12 }}>
        <div style={{ display: "flex", gap: 6, flexWrap: "wrap", alignItems: "center" }}>
          {tab === "songs" && (
            <div className="option-pills">
              <button
                type="button"
                className={`option-pill${songGroupFilter === "all" ? " active" : ""}`}
                onClick={() => setSongGroupFilter("all")}
              >
                全部（{songDupGroups.length} 組）
              </button>
              <button
                type="button"
                className={`option-pill${songGroupFilter === "same-artist" ? " active" : ""}`}
                onClick={() => setSongGroupFilter("same-artist")}
              >
                同歌手・標點空格（{songDupGroups.filter((g) => g.kind === "same-artist").length}）
              </button>
              <button
                type="button"
                className={`option-pill${songGroupFilter === "cross-artist" ? " active" : ""}`}
                onClick={() => setSongGroupFilter("cross-artist")}
              >
                同歌名・不同歌手寫法（{songDupGroups.filter((g) => g.kind === "cross-artist").length}）
              </button>
            </div>
          )}
          {tab === "split" && (
            <div className="option-pills">
              <button
                type="button"
                className={`option-pill${splitReasonFilter === "all" ? " active" : ""}`}
                onClick={() => setSplitReasonFilter("all")}
              >
                全部（{compoundCandidates.length}）
              </button>
              <button
                type="button"
                className={`option-pill${splitReasonFilter === "slash" ? " active" : ""}`}
                onClick={() => setSplitReasonFilter("slash")}
              >
                斜線 /（{compoundCandidates.filter((c) => c.parsed.reason === "slash").length}）
              </button>
              <button
                type="button"
                className={`option-pill${splitReasonFilter === "feat" ? " active" : ""}`}
                onClick={() => setSplitReasonFilter("feat")}
              >
                Feat. / ft.（{compoundCandidates.filter((c) => c.parsed.reason === "feat").length}）
              </button>
              <button
                type="button"
                className={`option-pill${splitReasonFilter === "other" ? " active" : ""}`}
                onClick={() => setSplitReasonFilter("other")}
              >
                頓號／x（{compoundCandidates.filter((c) => c.parsed.reason === "dunhao" || c.parsed.reason === "x").length}）
              </button>
            </div>
          )}
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={
              tab === "songs"
                ? "篩選歌名或歌手…"
                : tab === "artists"
                  ? "篩選歌手名…"
                  : tab === "split"
                    ? "篩選複合歌手或歌名…"
                    : "篩選幕後人名…"
            }
            style={{ width: 190, padding: "6px 10px", fontSize: "0.86rem" }}
          />
        </div>

        <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
          <button
            type="button"
            className={showManual ? "btn btn-sm" : "btn btn-secondary btn-sm"}
            onClick={() => setShowManual((v) => !v)}
          >
            {tab === "split"
              ? showManual ? "收起手動拆解 ▴" : "🔧 手動拆解其他歌手 ▾"
              : showManual ? "收起手動合併 ▴" : "🔧 手動揀選任意項目合併 ▾"}
          </button>
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            disabled={loadingAux || busy}
            onClick={() => void loadAuxData()}
          >
            {loadingAux ? "掃描中…" : "↻ 重新掃描"}
          </button>
        </div>
      </div>

      {/* Manual Merge Box (songs / artists / credits) */}
      {showManual && tab !== "split" && (
        <div
          style={{
            padding: "14px 16px",
            background: "var(--surface-2)",
            border: "1px solid var(--border-strong)",
            borderRadius: 10,
            marginBottom: 16,
          }}
        >
          <h3 style={{ margin: "0 0 6px" }}>
            手動合併任意{tab === "songs" ? "歌曲" : tab === "artists" ? "歌手" : "幕後音樂人"}
          </h3>
          <p className="muted" style={{ margin: "0 0 10px", fontSize: "0.85rem" }}>
            適用喺拼寫唔同（例如繁簡異體字、中英文名如「張弛豪」→「張馳豪」、「Locksmiths 開鎖佬」→「Locksmiths」）而自動偵測未配對嘅項目。
          </p>

          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(250px, 1fr))", gap: 12 }}>
            <div>
              <label style={{ display: "block", fontSize: "0.84rem", marginBottom: 4 }}>
                <strong>1. 揀要保留嘅主項目</strong>
              </label>
              <input
                type="search"
                value={manualSearchTarget}
                onChange={(e) => setManualSearchTarget(e.target.value)}
                placeholder="輸入關鍵字搜尋…"
                style={{ width: "100%", marginBottom: 6 }}
              />
              {manualTargetId !== null && (
                <div style={{ marginBottom: 6, display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
                  <span className="badge badge-green">保留：{manualTargetLabel} (#{manualTargetId})</span>
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm"
                    onClick={() => setManualTargetId(null)}
                  >
                    清除
                  </button>
                </div>
              )}
              {manualTargetCandidates.length > 0 && (
                <div style={{ maxHeight: 160, overflowY: "auto", border: "1px solid var(--border)", borderRadius: 8 }}>
                  {manualTargetCandidates.map((c) => (
                    <button
                      key={c.id}
                      type="button"
                      className="btn btn-ghost btn-sm"
                      style={{
                        width: "100%",
                        justifyContent: "flex-start",
                        borderRadius: 0,
                        borderBottom: "1px solid var(--border)",
                        fontWeight: manualTargetId === c.id ? 700 : 400,
                      }}
                      onClick={() => {
                        setManualTargetId(c.id);
                        setManualSourceIds((prev) => prev.filter((x) => x !== c.id));
                        setManualSearchTarget("");
                      }}
                    >
                      {c.label}
                    </button>
                  ))}
                </div>
              )}
            </div>

            <div>
              <label style={{ display: "block", fontSize: "0.84rem", marginBottom: 4 }}>
                <strong>2. 揀要合併（併入後刪除）嘅重複項目（可多選）</strong>
              </label>
              <input
                type="search"
                value={manualSearchSource}
                onChange={(e) => setManualSearchSource(e.target.value)}
                placeholder="輸入關鍵字加入重複項目…"
                style={{ width: "100%", marginBottom: 6 }}
              />
              {manualSourceIds.length > 0 && (
                <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginBottom: 6 }}>
                  {manualSourceIds.map((sid) => (
                    <span key={sid} className="badge badge-rose" style={{ display: "inline-flex", alignItems: "center", gap: 4 }}>
                      {manualItemLabel(sid)}
                      <button
                        type="button"
                        onClick={() => setManualSourceIds((prev) => prev.filter((x) => x !== sid))}
                        style={{ background: "none", border: "none", color: "inherit", cursor: "pointer", padding: 0 }}
                        aria-label="移除"
                      >
                        ✕
                      </button>
                    </span>
                  ))}
                </div>
              )}
              {manualSourceCandidates.length > 0 && (
                <div style={{ maxHeight: 160, overflowY: "auto", border: "1px solid var(--border)", borderRadius: 8 }}>
                  {manualSourceCandidates.map((c) => (
                    <button
                      key={c.id}
                      type="button"
                      className="btn btn-ghost btn-sm"
                      style={{
                        width: "100%",
                        justifyContent: "flex-start",
                        borderRadius: 0,
                        borderBottom: "1px solid var(--border)",
                      }}
                      onClick={() => {
                        setManualSourceIds((prev) => (prev.includes(c.id) ? prev : [...prev, c.id]));
                        setManualSearchSource("");
                      }}
                    >
                      ＋ {c.label}
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>

          <div className="admin-row" style={{ marginTop: 12, marginBottom: 0 }}>
            <button
              type="button"
              disabled={busy || manualTargetId === null || manualSourceIds.length === 0}
              onClick={() => {
                if (manualTargetId === null) return;
                if (tab === "songs") {
                  void runMergeSongs(manualTargetId, manualSourceIds, manualTargetLabel ?? `#${manualTargetId}`);
                } else if (tab === "artists") {
                  void runMergeArtists(manualTargetId, manualSourceIds, manualTargetLabel ?? `#${manualTargetId}`);
                } else {
                  void runMergeCredits(manualTargetId, manualSourceIds, manualTargetLabel ?? `#${manualTargetId}`);
                }
              }}
            >
              {busy
                ? "合併中…"
                : `✓ 一鍵合併 ${manualSourceIds.length} 項 → 保留主項目`}
            </button>
          </div>
        </div>
      )}

      {/* ==================== TAB 1: DUPLICATE SONGS ==================== */}
      {tab === "songs" && (
        <>
          {filteredSongGroups.length === 0 ? (
            <p className="admin-success">✓ 呢個篩選條件下未偵測到疑似重複歌曲！</p>
          ) : (
            <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
              {filteredSongGroups.map((g) => {
                const targetId = getTarget(g.key, g.songs[0].id);
                const targetSong = g.songs.find((s) => s.id === targetId) ?? g.songs[0];
                const checkedSourceIds = g.songs
                  .filter((s) => isChecked(g.key, s.id, targetSong.id))
                  .map((s) => s.id);

                return (
                  <div
                    key={g.key}
                    style={{
                      padding: "12px 14px",
                      background: "var(--surface-2)",
                      border: "1px solid var(--border)",
                      borderRadius: 10,
                    }}
                  >
                    <div
                      style={{
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "space-between",
                        gap: 8,
                        flexWrap: "wrap",
                        marginBottom: 8,
                      }}
                    >
                      <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                        <strong>{g.label}</strong>
                        <span className={g.kind === "same-artist" ? "badge badge-gold" : "badge"}>
                          {g.kind === "same-artist" ? "同歌手・標點空格" : "同歌名・不同歌手寫法"}
                        </span>
                        <span className="muted" style={{ fontSize: "0.82rem" }}>{g.songs.length} 筆候選</span>
                      </div>
                      <button
                        type="button"
                        className="btn btn-sm"
                        disabled={busy || checkedSourceIds.length === 0}
                        onClick={() =>
                          void runMergeSongs(
                            targetSong.id,
                            checkedSourceIds,
                            `${targetSong.title}（${artistNameById.get(targetSong.primary_artist_id) ?? ""}）`,
                          )
                        }
                      >
                        {busy ? "合併中…" : `一鍵合併已選（${checkedSourceIds.length} 首）→ 保留主歌`}
                      </button>
                    </div>

                    <div className="table-wrap">
                      <table className="chart">
                        <thead>
                          <tr>
                            <th style={{ width: 68 }}>主歌</th>
                            <th style={{ width: 68 }}>合併</th>
                            <th>歌名</th>
                            <th>主唱歌手</th>
                            <th className="num">入榜筆數</th>
                            <th className="hide-sm">年份／幕後</th>
                          </tr>
                        </thead>
                        <tbody>
                          {g.songs.map((s) => {
                            const isTarget = s.id === targetSong.id;
                            const checked = isChecked(g.key, s.id, targetSong.id);
                            const yr = s.release_year ?? (s.release_date ? Number(s.release_date.slice(0, 4)) : null);
                            const hasCredits = Boolean(s.composer || s.lyricist || s.arranger || s.producer);
                            return (
                              <tr key={s.id} className={isTarget ? "top10" : undefined}>
                                <td>
                                  <label style={{ display: "inline-flex", alignItems: "center", gap: 4, cursor: "pointer" }}>
                                    <input
                                      type="radio"
                                      name={`target-${g.key}`}
                                      checked={isTarget}
                                      onChange={() =>
                                        setGroupTargets((prev) => ({ ...prev, [g.key]: s.id }))
                                      }
                                    />
                                    <span style={{ fontSize: "0.8rem" }}>{isTarget ? "保留" : ""}</span>
                                  </label>
                                </td>
                                <td>
                                  {isTarget ? (
                                    <span className="muted" style={{ fontSize: "0.8rem" }}>—</span>
                                  ) : (
                                    <input
                                      type="checkbox"
                                      aria-label={`勾選合併 ${s.title}`}
                                      checked={checked}
                                      onChange={() => toggleSourceChecked(g.key, s.id)}
                                    />
                                  )}
                                </td>
                                <td className="song-title">
                                  {s.title} <span className="muted" style={{ fontSize: "0.78rem" }}>#{s.id}</span>
                                </td>
                                <td>
                                  {artistNameById.get(s.primary_artist_id) ?? `#${s.primary_artist_id}`}
                                  {s.collaborators && <span className="muted"> feat. {s.collaborators}</span>}
                                </td>
                                <td className="num">
                                  <strong>{entryCountBySong[s.id] ?? 0}</strong>
                                </td>
                                <td className="hide-sm muted" style={{ fontSize: "0.82rem" }}>
                                  {yr ? `${yr}年` : "缺年份"} · {hasCredits ? "有幕後" : "缺幕後"}
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </>
      )}

      {/* ==================== TAB 2: DUPLICATE ARTISTS ==================== */}
      {tab === "artists" && (
        <>
          {filteredArtistGroups.length === 0 ? (
            <p className="admin-success">✓ 未偵測到疑似重複歌手！如需合併異體字或中英文別名，可用上方「手動揀選任意項目合併」。</p>
          ) : (
            <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
              {filteredArtistGroups.map((g) => {
                const targetId = getTarget(g.key, g.artists[0].id);
                const targetArtist = g.artists.find((a) => a.id === targetId) ?? g.artists[0];
                const checkedSourceIds = g.artists
                  .filter((a) => isChecked(g.key, a.id, targetArtist.id))
                  .map((a) => a.id);

                return (
                  <div
                    key={g.key}
                    style={{
                      padding: "12px 14px",
                      background: "var(--surface-2)",
                      border: "1px solid var(--border)",
                      borderRadius: 10,
                    }}
                  >
                    <div
                      style={{
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "space-between",
                        gap: 8,
                        flexWrap: "wrap",
                        marginBottom: 8,
                      }}
                    >
                      <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                        <strong>{g.label}</strong>
                        <span className="badge badge-gold">{g.artists.length} 個相近寫法</span>
                      </div>
                      <button
                        type="button"
                        className="btn btn-sm"
                        disabled={busy || checkedSourceIds.length === 0}
                        onClick={() =>
                          void runMergeArtists(targetArtist.id, checkedSourceIds, targetArtist.name)
                        }
                      >
                        {busy ? "合併中…" : `一鍵合併已選（${checkedSourceIds.length} 位）→ ${targetArtist.name}`}
                      </button>
                    </div>

                    <div className="table-wrap">
                      <table className="chart">
                        <thead>
                          <tr>
                            <th style={{ width: 68 }}>保留</th>
                            <th style={{ width: 68 }}>合併</th>
                            <th>歌手名稱</th>
                            <th className="num">主唱歌曲數</th>
                            <th className="hide-sm">分類／出道年份</th>
                          </tr>
                        </thead>
                        <tbody>
                          {g.artists.map((a) => {
                            const isTarget = a.id === targetArtist.id;
                            const checked = isChecked(g.key, a.id, targetArtist.id);
                            return (
                              <tr key={a.id} className={isTarget ? "top10" : undefined}>
                                <td>
                                  <label style={{ display: "inline-flex", alignItems: "center", gap: 4, cursor: "pointer" }}>
                                    <input
                                      type="radio"
                                      name={`target-${g.key}`}
                                      checked={isTarget}
                                      onChange={() =>
                                        setGroupTargets((prev) => ({ ...prev, [g.key]: a.id }))
                                      }
                                    />
                                    <span style={{ fontSize: "0.8rem" }}>{isTarget ? "保留" : ""}</span>
                                  </label>
                                </td>
                                <td>
                                  {isTarget ? (
                                    <span className="muted" style={{ fontSize: "0.8rem" }}>—</span>
                                  ) : (
                                    <input
                                      type="checkbox"
                                      aria-label={`勾選合併 ${a.name}`}
                                      checked={checked}
                                      onChange={() => toggleSourceChecked(g.key, a.id)}
                                    />
                                  )}
                                </td>
                                <td className="song-title">
                                  {a.name} <span className="muted" style={{ fontSize: "0.78rem" }}>#{a.id}</span>
                                </td>
                                <td className="num">
                                  <strong>{songCountByArtist[a.id] ?? 0}</strong>
                                </td>
                                <td className="hide-sm muted" style={{ fontSize: "0.82rem" }}>
                                  {a.artist_type || "未分類"} · {a.debut_year ? `${a.debut_year}年出道` : "未填出道年"}
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </>
      )}

      {/* ==================== TAB 3: DUPLICATE CREDIT PEOPLE ==================== */}
      {tab === "credits" && (
        <>
          {filteredCreditGroups.length === 0 ? (
            <p className="admin-success">✓ 未偵測到疑似重複幕後音樂人！如需合併唔同寫法或筆名，可用上方「手動揀選任意項目合併」。</p>
          ) : (
            <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
              {filteredCreditGroups.map((g) => {
                const targetId = getTarget(g.key, g.people[0].id);
                const targetPerson = g.people.find((p) => p.id === targetId) ?? g.people[0];
                const checkedSourceIds = g.people
                  .filter((p) => isChecked(g.key, p.id, targetPerson.id))
                  .map((p) => p.id);

                return (
                  <div
                    key={g.key}
                    style={{
                      padding: "12px 14px",
                      background: "var(--surface-2)",
                      border: "1px solid var(--border)",
                      borderRadius: 10,
                    }}
                  >
                    <div
                      style={{
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "space-between",
                        gap: 8,
                        flexWrap: "wrap",
                        marginBottom: 8,
                      }}
                    >
                      <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                        <strong>{g.label}</strong>
                        <span className="badge badge-gold">{g.people.length} 個相近寫法</span>
                      </div>
                      <button
                        type="button"
                        className="btn btn-sm"
                        disabled={busy || checkedSourceIds.length === 0}
                        onClick={() =>
                          void runMergeCredits(targetPerson.id, checkedSourceIds, targetPerson.name)
                        }
                      >
                        {busy ? "合併中…" : `一鍵合併（${checkedSourceIds.length} 位）→ ${targetPerson.name}`}
                      </button>
                    </div>

                    <div className="table-wrap">
                      <table className="chart">
                        <thead>
                          <tr>
                            <th style={{ width: 68 }}>保留</th>
                            <th style={{ width: 68 }}>合併</th>
                            <th>幕後音樂人</th>
                            <th className="num">幕後連結數</th>
                            <th className="hide-sm">備註／歌手連結</th>
                          </tr>
                        </thead>
                        <tbody>
                          {g.people.map((p) => {
                            const isTarget = p.id === targetPerson.id;
                            const checked = isChecked(g.key, p.id, targetPerson.id);
                            return (
                              <tr key={p.id} className={isTarget ? "top10" : undefined}>
                                <td>
                                  <label style={{ display: "inline-flex", alignItems: "center", gap: 4, cursor: "pointer" }}>
                                    <input
                                      type="radio"
                                      name={`target-${g.key}`}
                                      checked={isTarget}
                                      onChange={() =>
                                        setGroupTargets((prev) => ({ ...prev, [g.key]: p.id }))
                                      }
                                    />
                                    <span style={{ fontSize: "0.8rem" }}>{isTarget ? "保留" : ""}</span>
                                  </label>
                                </td>
                                <td>
                                  {isTarget ? (
                                    <span className="muted" style={{ fontSize: "0.8rem" }}>—</span>
                                  ) : (
                                    <input
                                      type="checkbox"
                                      aria-label={`勾選合併 ${p.name}`}
                                      checked={checked}
                                      onChange={() => toggleSourceChecked(g.key, p.id)}
                                    />
                                  )}
                                </td>
                                <td className="song-title">
                                  {p.name} <span className="muted" style={{ fontSize: "0.78rem" }}>#{p.id}</span>
                                </td>
                                <td className="num">
                                  <strong>{p.linkCount}</strong>
                                </td>
                                <td className="hide-sm muted" style={{ fontSize: "0.82rem" }}>
                                  {p.artist_id ? `關聯歌手：${artistNameById.get(p.artist_id) ?? `#${p.artist_id}`}` : "—"}
                                  {p.note ? ` · ${p.note}` : ""}
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </>
      )}

      {/* ==================== TAB 4: SPLIT COMPOUND ARTISTS ==================== */}
      {tab === "split" && (
        <>
          <p className="muted" style={{ fontSize: "0.84rem", marginTop: 0, marginBottom: 12 }}>
            自動偵測被當成單獨歌手建立嘅合唱寫法（<code>/</code>、<code>feat.</code>、<code>ft.</code>、<code>、</code>、<code>x</code>；自動避開 <code>Me&amp;</code>、<code>Luna &amp; The Bosin</code> 等真組合）。
            拆解會更新相關歌曲嘅主唱／合唱與 <code>song_artists</code> 關聯，若撞到同名同主唱歌曲會自動安全合併入榜紀錄，最後清理舊嘅空殼複合歌手。
          </p>

          {/* Manual Split Box for any custom artist (e.g. A & B) */}
          {showManual && (
            <div
              style={{
                padding: "14px 16px",
                background: "var(--surface-2)",
                border: "1px solid var(--border-strong)",
                borderRadius: 10,
                marginBottom: 14,
              }}
            >
              <div style={{ fontWeight: 700, marginBottom: 6 }}>🔧 手動拆解任意歌手（適合「&amp;」或其他特殊分隔寫法）</div>
              <div className="admin-row" style={{ alignItems: "flex-start", gap: 12, marginBottom: 8 }}>
                <div style={{ flex: "1 1 240px" }}>
                  <label style={{ width: "100%" }}>
                    1. 揀要拆解嘅複合歌手
                    <input
                      value={manualSplitSearch}
                      onChange={(e) => setManualSplitSearch(e.target.value)}
                      placeholder="輸入歌手名搜尋…"
                    />
                  </label>
                  {manualSplitCandidates.length > 0 && (
                    <div
                      style={{
                        maxHeight: 160,
                        overflowY: "auto",
                        border: "1px solid var(--border)",
                        borderRadius: 8,
                        marginTop: 6,
                        background: "var(--surface)",
                      }}
                    >
                      {manualSplitCandidates.map((a) => (
                        <button
                          key={a.id}
                          type="button"
                          onClick={() => {
                            const parsed = parseCompoundArtist(a.name);
                            setManualSplitArtistId(a.id);
                            setManualSplitPrimary(parsed?.primary ?? a.name);
                            setManualSplitFeatured(parsed?.featured.join(" / ") ?? "");
                            setManualSplitSearch("");
                          }}
                          style={{
                            display: "block",
                            width: "100%",
                            textAlign: "left",
                            padding: "6px 10px",
                            border: "none",
                            borderBottom: "1px solid var(--border)",
                            background: manualSplitArtistId === a.id ? "var(--gold-dim)" : "transparent",
                            color: "var(--text)",
                            fontSize: "0.84rem",
                            cursor: "pointer",
                          }}
                        >
                          {a.name}（{songCountByArtist[a.id] ?? 0} 首・#{a.id}）
                        </button>
                      ))}
                    </div>
                  )}
                </div>

                {manualSplitArtistId !== null && (() => {
                  const targetArtist = artists.find((a) => a.id === manualSplitArtistId);
                  if (!targetArtist) return null;
                  return (
                    <div style={{ flex: "2 1 360px", display: "flex", flexDirection: "column", gap: 8 }}>
                      <div style={{ fontSize: "0.86rem" }}>
                        已揀：<strong>{targetArtist.name}</strong> <span className="muted">（#{targetArtist.id}・{songCountByArtist[targetArtist.id] ?? 0} 首歌）</span>
                      </div>
                      <div className="admin-row" style={{ margin: 0, gap: 8 }}>
                        <label style={{ flex: "1 1 160px" }}>
                          主唱歌手
                          <input
                            list="split-clean-artists"
                            value={manualSplitPrimary}
                            onChange={(e) => setManualSplitPrimary(e.target.value)}
                            placeholder="主唱歌手名"
                          />
                        </label>
                        <label style={{ flex: "1 1 200px" }}>
                          合唱歌手（/ 分隔）
                          <input
                            value={manualSplitFeatured}
                            onChange={(e) => setManualSplitFeatured(e.target.value)}
                            placeholder="例如 歌手B / 歌手C"
                          />
                        </label>
                        <button
                          type="button"
                          className="btn btn-sm"
                          disabled={busy || !manualSplitPrimary.trim()}
                          onClick={() =>
                            void runSplitCompound(
                              targetArtist,
                              manualSplitPrimary,
                              parseFeaturedInput(manualSplitFeatured),
                            )
                          }
                        >
                          {busy ? "處理中…" : "✂️ 執行手動拆解"}
                        </button>
                      </div>
                    </div>
                  );
                })()}
              </div>
            </div>
          )}

          {/* Batch Action Bar */}
          {filteredCompoundCandidates.length > 0 && (() => {
            const selectedVisible = filteredCompoundCandidates.filter((c) => splitSelectedIds[c.artist.id]);
            const allVisibleSelected =
              filteredCompoundCandidates.length > 0 &&
              selectedVisible.length === filteredCompoundCandidates.length;
            return (
              <div
                className="admin-row"
                style={{
                  justifyContent: "space-between",
                  alignItems: "center",
                  padding: "8px 12px",
                  background: "var(--surface-2)",
                  border: "1px solid var(--border)",
                  borderRadius: 10,
                  marginBottom: 12,
                }}
              >
                <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    disabled={busy}
                    onClick={() => {
                      if (allVisibleSelected) {
                        setSplitSelectedIds((prev) => {
                          const next = { ...prev };
                          for (const c of filteredCompoundCandidates) delete next[c.artist.id];
                          return next;
                        });
                      } else {
                        setSplitSelectedIds((prev) => {
                          const next = { ...prev };
                          for (const c of filteredCompoundCandidates) next[c.artist.id] = true;
                          return next;
                        });
                      }
                    }}
                  >
                    {allVisibleSelected
                      ? `取消全選（${filteredCompoundCandidates.length}）`
                      : `全選目前顯示（${filteredCompoundCandidates.length}）`}
                  </button>
                  <span className="muted" style={{ fontSize: "0.84rem" }}>
                    已勾選 {selectedVisible.length} 位（可先逐個微調主唱／套用現有歌手建議，再一次過批次拆解）
                  </span>
                </div>
                <button
                  type="button"
                  className="btn btn-sm"
                  disabled={busy || selectedVisible.length === 0}
                  onClick={() => void runBatchSplit(selectedVisible)}
                >
                  {busy ? "批次拆解中…" : `✂️ 批次拆解已勾選（${selectedVisible.length} 位）`}
                </button>
              </div>
            );
          })()}

          {filteredCompoundCandidates.length === 0 ? (
            <p className="admin-success">✓ 未偵測到需要拆解嘅複合合唱歌手！</p>
          ) : (
            <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
              {filteredCompoundCandidates.map((c) => {
                const draft = getSplitDraft(c);
                const primaryHint = matchSplitArtistName(draft.primary, cleanArtists);
                const featTokens = parseFeaturedInput(draft.featuredText);
                const featHints = featTokens.map((tok) => ({
                  token: tok,
                  hint: matchSplitArtistName(tok, cleanArtists),
                }));
                const isSelected = !!splitSelectedIds[c.artist.id];
                const reasonLabel =
                  c.parsed.reason === "feat"
                    ? "Feat. / ft."
                    : c.parsed.reason === "slash"
                      ? "斜線 /"
                      : c.parsed.reason === "dunhao"
                        ? "頓號 、"
                        : "合作 x";

                return (
                  <div
                    key={c.artist.id}
                    style={{
                      padding: "12px 14px",
                      background: "var(--surface-2)",
                      border: isSelected ? "1px solid var(--gold)" : "1px solid var(--border)",
                      borderRadius: 10,
                    }}
                  >
                    <div
                      style={{
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "space-between",
                        gap: 8,
                        flexWrap: "wrap",
                        marginBottom: 8,
                      }}
                    >
                      <label style={{ display: "inline-flex", alignItems: "center", gap: 8, cursor: "pointer", margin: 0 }}>
                        <input
                          type="checkbox"
                          checked={isSelected}
                          onChange={() =>
                            setSplitSelectedIds((prev) => ({
                              ...prev,
                              [c.artist.id]: !prev[c.artist.id],
                            }))
                          }
                        />
                        <strong style={{ fontSize: "0.96rem" }}>{c.artist.name}</strong>
                        <span className="muted" style={{ fontSize: "0.78rem" }}>#{c.artist.id}</span>
                        <span className="badge badge-gold">{reasonLabel}</span>
                        <span className="tag">{c.songs.length} 首歌</span>
                      </label>
                      <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                        <button
                          type="button"
                          className="btn btn-ghost btn-sm"
                          disabled={busy || featTokens.length === 0}
                          title="將第一位合唱歌手同主唱歌手對調"
                          onClick={() => swapDraftPrimary(c.artist.id, draft)}
                        >
                          ⇄ 對調主唱
                        </button>
                        <button
                          type="button"
                          className="btn btn-sm"
                          disabled={busy || !draft.primary.trim()}
                          onClick={() =>
                            void runSplitCompound(c.artist, draft.primary, featTokens)
                          }
                        >
                          {busy ? "處理中…" : "✂️ 拆解呢位"}
                        </button>
                      </div>
                    </div>

                    {c.songs.length > 0 && (
                      <div className="muted" style={{ fontSize: "0.8rem", marginBottom: 8 }}>
                        受影響歌曲：
                        {c.songs.slice(0, 5).map((s, idx) => (
                          <span key={s.id}>
                            {idx > 0 ? "、" : ""}《{s.title}》
                            {s.release_year ? `(${s.release_year})` : ""}
                          </span>
                        ))}
                        {c.songs.length > 5 && ` 等共 ${c.songs.length} 首`}
                      </div>
                    )}

                    <div className="admin-row" style={{ margin: 0, gap: 10, alignItems: "flex-start" }}>
                      <div style={{ flex: "1 1 200px" }}>
                        <label style={{ width: "100%" }}>
                          主唱歌手（100% 全分）
                          <input
                            list="split-clean-artists"
                            value={draft.primary}
                            onChange={(e) => setDraftField(c.artist.id, draft, { primary: e.target.value })}
                          />
                        </label>
                        <div style={{ marginTop: 4, display: "flex", gap: 6, flexWrap: "wrap", alignItems: "center" }}>
                          {primaryHint.kind === "exact" && (
                            <span className="badge badge-green" style={{ fontSize: "0.74rem" }}>
                              ✓ 對應現有：{primaryHint.artist.name}
                            </span>
                          )}
                          {primaryHint.kind === "similar" && (
                            <button
                              type="button"
                              className="option-pill"
                              style={{ fontSize: "0.74rem", padding: "2px 8px" }}
                              onClick={() => setDraftField(c.artist.id, draft, { primary: primaryHint.artist.name })}
                            >
                              ✨ 改用現有：{primaryHint.artist.name}
                            </button>
                          )}
                          {primaryHint.kind === "new" && draft.primary.trim() && (
                            <span className="tag" style={{ fontSize: "0.74rem" }}>
                              ＋ 新建歌手：{draft.primary.trim()}
                            </span>
                          )}
                        </div>
                      </div>

                      <div style={{ flex: "1.4 1 260px" }}>
                        <label style={{ width: "100%" }}>
                          合唱歌手（/ 分隔，50% 半分）
                          <input
                            value={draft.featuredText}
                            onChange={(e) => setDraftField(c.artist.id, draft, { featuredText: e.target.value })}
                            placeholder="例如 歌手B / 歌手C"
                          />
                        </label>
                        <div style={{ marginTop: 4, display: "flex", gap: 6, flexWrap: "wrap", alignItems: "center" }}>
                          {featHints.map(({ token, hint }, idx) => (
                            <span key={`${token}-${idx}`}>
                              {hint.kind === "exact" && (
                                <span className="badge badge-green" style={{ fontSize: "0.74rem" }}>
                                  ✓ {hint.artist.name}
                                </span>
                              )}
                              {hint.kind === "similar" && (
                                <button
                                  type="button"
                                  className="option-pill"
                                  style={{ fontSize: "0.74rem", padding: "2px 8px" }}
                                  onClick={() => {
                                    const nextTokens = featTokens.map((t, j) => (j === idx ? hint.artist.name : t));
                                    setDraftField(c.artist.id, draft, { featuredText: nextTokens.join(" / ") });
                                  }}
                                >
                                  ✨ {token} → {hint.artist.name}
                                </button>
                              )}
                              {hint.kind === "new" && (
                                <span className="tag" style={{ fontSize: "0.74rem" }}>
                                  ＋ 新建：{token}
                                </span>
                              )}
                            </span>
                          ))}
                        </div>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          <datalist id="split-clean-artists">
            {cleanArtists.map((a) => (
              <option key={a.id} value={a.name} />
            ))}
          </datalist>
        </>
      )}
    </div>
  );
}
