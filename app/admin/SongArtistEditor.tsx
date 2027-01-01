"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import { normalizeTitle, splitCollaborators } from "@/lib/supabase";
import { mergeCollaboratorStrings, parseCompoundArtist } from "@/lib/artist-split";

type Artist = { id: number; name: string; artist_type?: string | null; debut_year?: number | null };
type Song = {
  id: number; title: string; normalized_title: string;
  primary_artist_id: number; collaborators: string | null;
  release_date?: string | null; release_year?: number | null;
  composer?: string | null; lyricist?: string | null;
  arranger?: string | null; producer?: string | null;
};

const CREDIT_FIELDS = [
  { key: "composer", label: "作曲人（曲）" },
  { key: "lyricist", label: "作詞人（詞）" },
  { key: "arranger", label: "編曲人（編）" },
  { key: "producer", label: "監製／製作人（監）" },
] as const;
type CreditKey = (typeof CREDIT_FIELDS)[number]["key"];

const ARTIST_TYPES = [
  { value: "male", label: "男歌手" },
  { value: "female", label: "女歌手" },
  { value: "group", label: "組合" },
  { value: "mixed", label: "合作" },
  { value: "unknown", label: "未分類" },
] as const;

const PAGE_SIZE_OPTIONS = [
  { value: 30, label: "每頁 30" },
  { value: 50, label: "每頁 50" },
  { value: 100, label: "每頁 100" },
  { value: 0, label: "顯示全部" },
] as const;

export default function SongArtistEditor({
  supabase, artists, songs, onChanged, mode = "all",
}: {
  supabase: SupabaseClient;
  artists: Artist[];
  songs: Song[];
  onChanged: () => Promise<void> | void;
  mode?: "all" | "songs" | "artists";
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  // ---- song editing ----
  const [songQuery, setSongQuery] = useState("");
  const [songFilter, setSongFilter] = useState<"all" | "missing-year" | "missing-credits">("all");
  const [songYearFilter, setSongYearFilter] = useState<string>("all");
  const [songPage, setSongPage] = useState(1);
  const [songPageSize, setSongPageSize] = useState<number>(50);
  const [songId, setSongId] = useState<number | null>(null);
  const [title, setTitle] = useState("");
  const [primaryName, setPrimaryName] = useState("");
  const [featuredText, setFeaturedText] = useState("");
  const [releaseYear, setReleaseYear] = useState("");
  const [credits, setCredits] = useState<Record<CreditKey, string>>({
    composer: "", lyricist: "", arranger: "", producer: "",
  });

  // ---- artist editing ----
  const [artistQuery, setArtistQuery] = useState("");
  const [artistFilter, setArtistFilter] = useState<"all" | "unknown" | "missing-debut">("all");
  const [artistPage, setArtistPage] = useState(1);
  const [artistPageSize, setArtistPageSize] = useState<number>(50);
  const [artistId, setArtistId] = useState<number | null>(null);
  const [artistName, setArtistName] = useState("");
  const [artistType, setArtistType] = useState<string>("unknown");
  const [artistDebutYear, setArtistDebutYear] = useState<string>("");

  const artistNameById = useMemo(
    () => new Map(artists.map((a) => [a.id, a.name])), [artists]);
  const song = songs.find((s) => s.id === songId) ?? null;
  const artist = artists.find((a) => a.id === artistId) ?? null;

  const songYears = useMemo(() => {
    const ys = new Set<number>();
    for (const s of songs) {
      const y = s.release_year ?? (s.release_date ? Number(s.release_date.slice(0, 4)) : null);
      if (y && Number.isInteger(y)) ys.add(y);
    }
    return [...ys].sort((a, b) => b - a);
  }, [songs]);

  const missingYearCount = useMemo(
    () => songs.filter((s) => !s.release_year && !s.release_date).length,
    [songs],
  );
  const missingCreditsCount = useMemo(
    () => songs.filter((s) => !s.composer && !s.lyricist && !s.arranger && !s.producer).length,
    [songs],
  );
  const unknownArtistsCount = useMemo(
    () => artists.filter((a) => !a.artist_type || a.artist_type === "unknown").length,
    [artists],
  );
  const missingDebutCount = useMemo(
    () => artists.filter((a) => !a.debut_year).length,
    [artists],
  );

  const filteredSongs = useMemo(() => {
    const needle = normalizeTitle(songQuery);
    let pool = songs;
    if (songFilter === "missing-year") {
      pool = pool.filter((s) => !s.release_year && !s.release_date);
    } else if (songFilter === "missing-credits") {
      pool = pool.filter((s) => !s.composer && !s.lyricist && !s.arranger && !s.producer);
    }
    if (songYearFilter === "missing") {
      pool = pool.filter((s) => !s.release_year && !s.release_date);
    } else if (songYearFilter !== "all") {
      const targetYear = Number(songYearFilter);
      pool = pool.filter((s) => {
        const y = s.release_year ?? (s.release_date ? Number(s.release_date.slice(0, 4)) : null);
        return y === targetYear;
      });
    }
    if (!needle) return pool;
    return pool.filter((s) =>
      normalizeTitle(s.title).includes(needle) ||
      normalizeTitle(artistNameById.get(s.primary_artist_id) ?? "").includes(needle) ||
      normalizeTitle(s.collaborators ?? "").includes(needle) ||
      CREDIT_FIELDS.some(({ key }) =>
        normalizeTitle(s[key] ?? "").includes(needle)),
    );
  }, [songs, songQuery, songFilter, songYearFilter, artistNameById]);

  const songTotalPages = songPageSize > 0
    ? Math.max(1, Math.ceil(filteredSongs.length / songPageSize))
    : 1;
  const safeSongPage = Math.min(songPage, songTotalPages);
  const songStartIdx = songPageSize > 0 ? (safeSongPage - 1) * songPageSize : 0;
  const songResults = useMemo(
    () => (songPageSize > 0 ? filteredSongs.slice(songStartIdx, songStartIdx + songPageSize) : filteredSongs),
    [filteredSongs, songPageSize, songStartIdx],
  );

  const filteredArtists = useMemo(() => {
    const needle = normalizeTitle(artistQuery);
    let pool = artists;
    if (artistFilter === "unknown") {
      pool = pool.filter((a) => !a.artist_type || a.artist_type === "unknown");
    } else if (artistFilter === "missing-debut") {
      pool = pool.filter((a) => !a.debut_year);
    }
    if (!needle) return pool;
    return pool.filter((a) => normalizeTitle(a.name).includes(needle));
  }, [artists, artistQuery, artistFilter]);

  const artistTotalPages = artistPageSize > 0
    ? Math.max(1, Math.ceil(filteredArtists.length / artistPageSize))
    : 1;
  const safeArtistPage = Math.min(artistPage, artistTotalPages);
  const artistStartIdx = artistPageSize > 0 ? (safeArtistPage - 1) * artistPageSize : 0;
  const artistResults = useMemo(
    () => (artistPageSize > 0 ? filteredArtists.slice(artistStartIdx, artistStartIdx + artistPageSize) : filteredArtists),
    [filteredArtists, artistPageSize, artistStartIdx],
  );

  function fail(msg: string) { setError(msg); setMessage(null); }

  function selectSong(s: Song) {
    setSongId(s.id);
    setTitle(s.title);
    setPrimaryName(artistNameById.get(s.primary_artist_id) ?? "");
    setFeaturedText(s.collaborators ?? "");
    setReleaseYear(
      s.release_year ? String(s.release_year)
        : s.release_date ? s.release_date.slice(0, 4) : "");
    setCredits({
      composer: s.composer ?? "", lyricist: s.lyricist ?? "",
      arranger: s.arranger ?? "", producer: s.producer ?? "",
    });
    setError(null); setMessage(null);
  }

  function selectArtist(a: Artist) {
    setArtistId(a.id);
    setArtistName(a.name);
    setArtistType(a.artist_type ?? "unknown");
    setArtistDebutYear(a.debut_year ? String(a.debut_year) : "");
    setError(null); setMessage(null);
  }

  /** Resolve an artist by exact (normalised) name, creating it if new. */
  async function ensureArtist(name: string): Promise<Artist> {
    const existing = artists.find(
      (a) => normalizeTitle(a.name) === normalizeTitle(name));
    if (existing) return existing;
    const { data, error: err } = await supabase
      .from("artists")
      .upsert({ name }, { onConflict: "name" })
      .select("id, name, artist_type")
      .single();
    if (err) throw new Error(`儲存歌手「${name}」失敗：${err.message}`);
    return data as Artist;
  }

  async function saveSong() {
    if (!song) { fail("請先搜尋同揀一首歌。"); return; }
    const newTitle = title.trim();
    const newPrimary = primaryName.trim();
    if (!newTitle) { fail("歌名唔可以空白。"); return; }
    if (!newPrimary) { fail("主唱歌手唔可以空白。"); return; }
    let year: number | null = null;
    if (releaseYear.trim()) {
      year = Number(releaseYear.trim());
      if (!Number.isInteger(year) || year < 1900 || year > 2100) {
        fail("推出年份要係 1900–2100 之間嘅整數，或者留空。");
        return;
      }
    }
    const featuredNames = [...new Map(
      splitCollaborators(featuredText)
        .filter((n) => normalizeTitle(n) !== normalizeTitle(newPrimary))
        .map((n) => [normalizeTitle(n), n] as const),
    ).values()];

    setBusy(true); setError(null); setMessage(null);
    try {
      const primary = await ensureArtist(newPrimary);
      const featured: Artist[] = [];
      for (const name of featuredNames) featured.push(await ensureArtist(name));

      const clash = songs.find((s) =>
        s.id !== song.id &&
        s.normalized_title === normalizeTitle(newTitle) &&
        s.primary_artist_id === primary.id);
      if (clash) {
        fail(`${primary.name} 已經有一首同名歌曲「${clash.title}」（#${clash.id}），改完會同佢重複；請到「🧹 重複合併」分頁一鍵合併兩首歌。`);
        return;
      }

      const creditValues = Object.fromEntries(CREDIT_FIELDS.map(({ key }) => {
        const names = [...new Map(
          splitCollaborators(credits[key])
            .map((n) => [normalizeTitle(n), n] as const),
        ).values()];
        return [key, names.length ? names.join(" / ") : null];
      })) as Record<CreditKey, string | null>;
      const baseUpdate = {
        title: newTitle,
        normalized_title: normalizeTitle(newTitle),
        primary_artist_id: primary.id,
        collaborators: featured.length
          ? featured.map((a) => a.name).join(" / ") : null,
        release_year: year,
      };
      let creditsSaved = true;
      let { error: err } = await supabase.from("songs")
        .update({ ...baseUpdate, ...creditValues }).eq("id", song.id);
      if (err && /composer|lyricist|arranger|producer|column|schema cache/i.test(err.message)) {
        creditsSaved = false;
        ({ error: err } = await supabase.from("songs")
          .update(baseUpdate).eq("id", song.id));
      }
      if (err) { fail(`儲存歌曲失敗：${err.message}`); return; }

      const featuredIds = featured.map((a) => a.id);
      let deleteQuery = supabase.from("song_artists").delete()
        .eq("song_id", song.id).neq("role", "primary");
      if (featuredIds.length)
        deleteQuery = deleteQuery.not("artist_id", "in", `(${featuredIds.join(",")})`);
      const { error: delFeatErr } = await deleteQuery;
      if (delFeatErr) { fail(`歌曲已儲存，但移除舊合唱對應失敗：${delFeatErr.message}`); return; }

      const { error: delPrimErr } = await supabase.from("song_artists").delete()
        .eq("song_id", song.id).eq("role", "primary").neq("artist_id", primary.id);
      if (delPrimErr) { fail(`歌曲已儲存，但移除舊主唱對應失敗：${delPrimErr.message}`); return; }

      const { error: linkErr } = await supabase.from("song_artists").upsert(
        [
          { song_id: song.id, artist_id: primary.id, role: "primary", share: 1 },
          ...featured.map((a) => ({
            song_id: song.id, artist_id: a.id, role: "featured", share: 1,
          })),
        ],
        { onConflict: "song_id,artist_id" },
      );
      if (linkErr) { fail(`歌曲已儲存，但歌手對應同步失敗：${linkErr.message}`); return; }

      await onChanged();
      setMessage(
        `已儲存「${newTitle}」— 主唱 ${primary.name}` +
        (featured.length ? `、合唱 ${featured.map((a) => a.name).join("、")}` : "、冇合唱") +
        (year ? `、${year} 年推出` : "、推出年份留空") +
        (creditsSaved
          ? "。詞／曲／編／監已儲存。"
          : "。注意：詞／曲／編／監欄位尚未建立，未能儲存幕後資料，請先喺 Supabase SQL Editor 執行 supabase/song-credits.sql。"));
    } catch (err) {
      fail(err instanceof Error ? err.message : "儲存失敗，請再試。");
    } finally {
      setBusy(false);
    }
  }

  async function saveArtist() {
    if (!artist) { fail("請先搜尋同揀一位歌手。"); return; }
    const newName = artistName.trim();
    if (!newName) { fail("歌手名唔可以空白。"); return; }
    let debutYearNum: number | null = null;
    if (artistDebutYear.trim()) {
      debutYearNum = Number(artistDebutYear.trim());
      if (!Number.isInteger(debutYearNum) || debutYearNum < 1900 || debutYearNum > 2100) {
        fail("出道年份要係 1900–2100 之間嘅整數，或者留空。");
        return;
      }
    }
    const clash = artists.find((a) =>
      a.id !== artist.id && normalizeTitle(a.name) === normalizeTitle(newName));
    if (clash) {
      fail(`已經有歌手叫「${clash.name}」（#${clash.id}），改名會重複；請到「🧹 重複合併 → 重複歌手」一鍵合併兩位歌手。`);
      return;
    }
    setBusy(true); setError(null); setMessage(null);
    try {
      const { error: err } = await supabase.from("artists")
        .update({ name: newName, artist_type: artistType, debut_year: debutYearNum })
        .eq("id", artist.id);
      if (err) { fail(`儲存歌手失敗：${err.message}`); return; }

      if (normalizeTitle(newName) !== normalizeTitle(artist.name)) {
        const affected = songs.filter((s) =>
          splitCollaborators(s.collaborators)
            .some((n) => normalizeTitle(n) === normalizeTitle(artist.name)));
        for (const s of affected) {
          const names = splitCollaborators(s.collaborators).map((n) =>
            normalizeTitle(n) === normalizeTitle(artist.name) ? newName : n);
          const { error: textErr } = await supabase.from("songs")
            .update({ collaborators: names.join(" / ") }).eq("id", s.id);
          if (textErr) {
            fail(`歌手已儲存，但更新「${s.title}」合唱文字失敗：${textErr.message}`);
            return;
          }
        }
      }
      await onChanged();
      const typeLabel = ARTIST_TYPES.find((t) => t.value === artistType)?.label;
      setMessage(
        `已儲存歌手「${newName}」（${typeLabel}${debutYearNum ? `・${debutYearNum} 年出道` : ""}）。`,
      );
    } catch (err) {
      fail(err instanceof Error ? err.message : "儲存失敗，請再試。");
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      {(mode === "all" || mode === "songs") && (
        <section className="admin-card" id="admin-songs">
          <div className="panel-head" style={{ marginBottom: 10 }}>
            <div>
              <h2 style={{ margin: 0 }}>歌曲資料編輯（歌名／合唱／年份／幕後）</h2>
              <p className="panel-sub">
                搜尋揀歌或用下方缺漏篩選快速補齊資料；儲存會自動同步歌手對應表。
                <Link href="/songs" style={{ marginLeft: 8 }}>歌曲列表 →</Link>
              </p>
            </div>
          </div>
          {error && <p className="admin-error">{error}</p>}
          {message && <p className="admin-success">{message}</p>}

          <div className="option-pills" style={{ marginBottom: 10 }}>
            <button
              type="button"
              className={`option-pill${songFilter === "all" ? " active" : ""}`}
              onClick={() => { setSongFilter("all"); setSongPage(1); }}
            >
              全部歌曲（共 {songs.length} 首）
            </button>
            <button
              type="button"
              className={`option-pill${songFilter === "missing-year" ? " active" : ""}`}
              onClick={() => { setSongFilter("missing-year"); setSongPage(1); }}
            >
              缺推出年份（{missingYearCount}）
            </button>
            <button
              type="button"
              className={`option-pill${songFilter === "missing-credits" ? " active" : ""}`}
              onClick={() => { setSongFilter("missing-credits"); setSongPage(1); }}
            >
              缺幕後詞曲編監（{missingCreditsCount}）
            </button>
          </div>

          <div className="admin-row">
            <label style={{ minWidth: 220 }}>
              搜尋歌曲
              <input
                value={songQuery} placeholder="歌名、歌手或幕後姓名"
                onChange={(e) => { setSongQuery(e.target.value); setSongPage(1); }}
              />
            </label>
            <label>
              推出年份
              <select
                value={songYearFilter}
                onChange={(e) => { setSongYearFilter(e.target.value); setSongPage(1); }}
              >
                <option value="all">全部年份</option>
                {songYears.map((y) => <option key={y} value={String(y)}>{y} 年</option>)}
                <option value="missing">未填年份</option>
              </select>
            </label>
            <label>
              每頁顯示
              <select
                value={songPageSize}
                onChange={(e) => { setSongPageSize(Number(e.target.value)); setSongPage(1); }}
              >
                {PAGE_SIZE_OPTIONS.map((o) => (
                  <option key={o.value} value={o.value}>{o.label}</option>
                ))}
              </select>
            </label>
            <span className="muted">
              {filteredSongs.length === 0
                ? "搵唔到符合條件嘅歌曲"
                : songPageSize > 0
                  ? `共 ${filteredSongs.length} 首，顯示第 ${songStartIdx + 1}–${Math.min(songStartIdx + songPageSize, filteredSongs.length)} 首（第 ${safeSongPage} / ${songTotalPages} 頁）`
                  : `顯示全部 ${filteredSongs.length} 首`}
            </span>
          </div>

          {songResults.length > 0 && (
            <>
              <ul className="admin-chart-list" style={{ maxHeight: 360, overflowY: "auto" }}>
                {songResults.map((s) => (
                  <li key={s.id}>
                    <span>
                      <strong>{s.title}</strong>
                      <span className="muted">
                        {" "}（{artistNameById.get(s.primary_artist_id) ?? "—"}
                        {s.collaborators ? ` feat. ${s.collaborators}` : ""}
                        {s.release_year ? `・${s.release_year}` : "・未填年份"}）
                      </span>
                    </span>
                    <button
                      type="button"
                      className={songId === s.id ? "btn btn-sm" : "btn btn-secondary btn-sm"}
                      disabled={busy}
                      onClick={() => selectSong(s)}
                    >
                      {songId === s.id ? "編輯中" : "編輯"}
                    </button>
                  </li>
                ))}
              </ul>
              {songTotalPages > 1 && (
                <div className="admin-row" style={{ marginTop: 8, marginBottom: 4, alignItems: "center", gap: 8 }}>
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    disabled={safeSongPage <= 1}
                    onClick={() => setSongPage(1)}
                  >
                    « 首頁
                  </button>
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    disabled={safeSongPage <= 1}
                    onClick={() => setSongPage((p) => Math.max(1, p - 1))}
                  >
                    ← 上一頁
                  </button>
                  <label style={{ flexDirection: "row", alignItems: "center", gap: 6, margin: 0 }}>
                    <span className="muted">跳至</span>
                    <select
                      aria-label="歌曲頁數"
                      value={safeSongPage}
                      onChange={(e) => setSongPage(Number(e.target.value))}
                      style={{ width: "auto" }}
                    >
                      {Array.from({ length: songTotalPages }, (_, i) => i + 1).map((p) => (
                        <option key={p} value={p}>第 {p} / {songTotalPages} 頁</option>
                      ))}
                    </select>
                  </label>
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    disabled={safeSongPage >= songTotalPages}
                    onClick={() => setSongPage((p) => Math.min(songTotalPages, p + 1))}
                  >
                    下一頁 →
                  </button>
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    disabled={safeSongPage >= songTotalPages}
                    onClick={() => setSongPage(songTotalPages)}
                  >
                    末頁 »
                  </button>
                </div>
              )}
            </>
          )}

          {song && (
            <div className="panel" style={{ marginTop: 14, background: "var(--bg-elevated)" }}>
              <div className="panel-head" style={{ marginBottom: 10 }}>
                <h3 style={{ margin: 0 }}>正在編輯：{song.title}</h3>
                <Link href={`/songs/${song.id}`} className="btn btn-ghost btn-sm">睇公開歌曲頁 →</Link>
              </div>
              <div className="admin-row" style={{ marginTop: 0 }}>
                <label>歌名
                  <input value={title} onChange={(e) => setTitle(e.target.value)} />
                </label>
                <label>主唱歌手
                  <input
                    list="song-artist-editor-artists" value={primaryName}
                    onChange={(e) => setPrimaryName(e.target.value)}
                  />
                  {(() => {
                    const split = parseCompoundArtist(primaryName);
                    if (!split) return null;
                    return (
                      <button
                        type="button"
                        className="option-pill"
                        style={{ marginTop: 4, fontSize: "0.75rem", padding: "3px 8px" }}
                        onClick={() => {
                          setPrimaryName(split.primary);
                          setFeaturedText((prev) =>
                            mergeCollaboratorStrings(prev, split.featured, split.primary),
                          );
                        }}
                      >
                        ✂️ 拆成主唱「{split.primary}」＋合唱「{split.featured.join(" / ")}」
                      </button>
                    );
                  })()}
                </label>
                <label>合唱歌手（/ 分隔，可留空）
                  <input
                    value={featuredText} placeholder="例如 Serrini / 陳蕾"
                    onChange={(e) => setFeaturedText(e.target.value)}
                  />
                </label>
                <label>推出年份
                  <input
                    type="number" min={1900} max={2100} value={releaseYear}
                    placeholder="留空 = 未知" style={{ width: 110 }}
                    onChange={(e) => setReleaseYear(e.target.value)}
                  />
                </label>
              </div>
              <div className="admin-row">
                {CREDIT_FIELDS.map(({ key, label }) => (
                  <label key={key}>{label}（/ 分隔）
                    <input
                      value={credits[key]} placeholder="例如 林家謙 / 陳詠謙"
                      onChange={(e) => setCredits((c) => ({ ...c, [key]: e.target.value }))}
                    />
                  </label>
                ))}
              </div>
              <div className="admin-row" style={{ marginBottom: 0 }}>
                <button type="button" disabled={busy} onClick={() => void saveSong()}>
                  {busy ? "儲存中…" : "✓ 儲存歌曲資料"}
                </button>
                <button type="button" className="btn btn-ghost" onClick={() => setSongId(null)}>
                  收起編輯
                </button>
              </div>
            </div>
          )}

          <datalist id="song-artist-editor-artists">
            {artists.map((a) => <option key={a.id} value={a.name} />)}
          </datalist>
        </section>
      )}

      {(mode === "all" || mode === "artists") && (
        <section className="admin-card" id="admin-artists">
          <div className="panel-head" style={{ marginBottom: 10 }}>
            <div>
              <h2 style={{ margin: 0 }}>歌手資料編輯（改名／分類／出道年份）</h2>
              <p className="panel-sub">
                改名會同步歌曲合唱文字入面嘅舊名，亦可填寫出道年份方便新人統計。
                <Link href="/artists" style={{ marginLeft: 8 }}>歌手列表 →</Link>
              </p>
            </div>
          </div>
          {mode === "artists" && error && <p className="admin-error">{error}</p>}
          {mode === "artists" && message && <p className="admin-success">{message}</p>}

          <div className="option-pills" style={{ marginBottom: 10 }}>
            <button
              type="button"
              className={`option-pill${artistFilter === "all" ? " active" : ""}`}
              onClick={() => { setArtistFilter("all"); setArtistPage(1); }}
            >
              全部歌手（共 {artists.length} 位）
            </button>
            <button
              type="button"
              className={`option-pill${artistFilter === "unknown" ? " active" : ""}`}
              onClick={() => { setArtistFilter("unknown"); setArtistPage(1); }}
            >
              只睇未分類歌手（{unknownArtistsCount}）
            </button>
            <button
              type="button"
              className={`option-pill${artistFilter === "missing-debut" ? " active" : ""}`}
              onClick={() => { setArtistFilter("missing-debut"); setArtistPage(1); }}
            >
              缺出道年份（{missingDebutCount}）
            </button>
          </div>

          <div className="admin-row">
            <label style={{ minWidth: 220 }}>
              搜尋歌手
              <input
                value={artistQuery} placeholder="歌手名"
                onChange={(e) => { setArtistQuery(e.target.value); setArtistPage(1); }}
              />
            </label>
            <label>
              每頁顯示
              <select
                value={artistPageSize}
                onChange={(e) => { setArtistPageSize(Number(e.target.value)); setArtistPage(1); }}
              >
                {PAGE_SIZE_OPTIONS.map((o) => (
                  <option key={o.value} value={o.value}>{o.label}</option>
                ))}
              </select>
            </label>
            <span className="muted">
              {filteredArtists.length === 0
                ? "搵唔到符合條件嘅歌手"
                : artistPageSize > 0
                  ? `共 ${filteredArtists.length} 位，顯示第 ${artistStartIdx + 1}–${Math.min(artistStartIdx + artistPageSize, filteredArtists.length)} 位（第 ${safeArtistPage} / ${artistTotalPages} 頁）`
                  : `顯示全部 ${filteredArtists.length} 位`}
            </span>
          </div>

          {artistResults.length > 0 && (
            <>
              <ul className="admin-chart-list" style={{ maxHeight: 340, overflowY: "auto" }}>
                {artistResults.map((a) => (
                  <li key={a.id}>
                    <span>
                      <strong>{a.name}</strong>
                      {" "}
                      <span className="tag">
                        {ARTIST_TYPES.find((t) => t.value === (a.artist_type ?? "unknown"))?.label ?? "未分類"}
                      </span>
                      {a.debut_year && (
                        <span className="tag" style={{ marginLeft: 4 }}>{a.debut_year} 出道</span>
                      )}
                    </span>
                    <button
                      type="button"
                      className={artistId === a.id ? "btn btn-sm" : "btn btn-secondary btn-sm"}
                      disabled={busy}
                      onClick={() => selectArtist(a)}
                    >
                      {artistId === a.id ? "編輯中" : "編輯"}
                    </button>
                  </li>
                ))}
              </ul>
              {artistTotalPages > 1 && (
                <div className="admin-row" style={{ marginTop: 8, marginBottom: 4, alignItems: "center", gap: 8 }}>
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    disabled={safeArtistPage <= 1}
                    onClick={() => setArtistPage(1)}
                  >
                    « 首頁
                  </button>
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    disabled={safeArtistPage <= 1}
                    onClick={() => setArtistPage((p) => Math.max(1, p - 1))}
                  >
                    ← 上一頁
                  </button>
                  <label style={{ flexDirection: "row", alignItems: "center", gap: 6, margin: 0 }}>
                    <span className="muted">跳至</span>
                    <select
                      aria-label="歌手頁數"
                      value={safeArtistPage}
                      onChange={(e) => setArtistPage(Number(e.target.value))}
                      style={{ width: "auto" }}
                    >
                      {Array.from({ length: artistTotalPages }, (_, i) => i + 1).map((p) => (
                        <option key={p} value={p}>第 {p} / {artistTotalPages} 頁</option>
                      ))}
                    </select>
                  </label>
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    disabled={safeArtistPage >= artistTotalPages}
                    onClick={() => setArtistPage((p) => Math.min(artistTotalPages, p + 1))}
                  >
                    下一頁 →
                  </button>
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    disabled={safeArtistPage >= artistTotalPages}
                    onClick={() => setArtistPage(artistTotalPages)}
                  >
                    末頁 »
                  </button>
                </div>
              )}
            </>
          )}

          {artist && (
            <div className="panel" style={{ marginTop: 14, background: "var(--bg-elevated)" }}>
              <div className="panel-head" style={{ marginBottom: 10 }}>
                <h3 style={{ margin: 0 }}>正在編輯歌手：{artist.name}</h3>
                <Link href={`/artists/${artist.id}`} className="btn btn-ghost btn-sm">睇歌手頁 →</Link>
              </div>
              <div className="admin-row" style={{ margin: 0 }}>
                <label>歌手名
                  <input value={artistName} onChange={(e) => setArtistName(e.target.value)} />
                </label>
                <label>分類
                  <select value={artistType} onChange={(e) => setArtistType(e.target.value)}>
                    {ARTIST_TYPES.map((t) => (
                      <option key={t.value} value={t.value}>{t.label}</option>
                    ))}
                  </select>
                </label>
                <label>出道年份
                  <input
                    type="number"
                    min={1900}
                    max={2100}
                    value={artistDebutYear}
                    placeholder="例如 2024"
                    style={{ width: 118 }}
                    onChange={(e) => setArtistDebutYear(e.target.value)}
                  />
                </label>
                <button type="button" disabled={busy} onClick={() => void saveArtist()}>
                  {busy ? "儲存中…" : "✓ 儲存歌手"}
                </button>
              </div>
            </div>
          )}
        </section>
      )}
    </>
  );
}
