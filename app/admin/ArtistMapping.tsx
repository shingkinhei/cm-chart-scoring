"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import { collaboratorsInclude, normalizeTitle, splitCollaborators } from "@/lib/supabase";

type Artist = { id: number; name: string; artist_type?: string | null };
type Song = {
  id: number; title: string; normalized_title: string;
  primary_artist_id: number; collaborators: string | null;
  release_date?: string | null;
};
type LinkRow = { song_id: number; artist_id: number; role: string };

export default function ArtistMapping({
  supabase, artists, songs, onChanged,
}: {
  supabase: SupabaseClient;
  artists: Artist[];
  songs: Song[];
  onChanged: () => Promise<void> | void;
}) {
  const [links, setLinks] = useState<LinkRow[]>([]);
  const [artistId, setArtistId] = useState<number | null>(null);
  const [songQuery, setSongQuery] = useState("");
  const [addSongId, setAddSongId] = useState<number | null>(null);
  const [addRole, setAddRole] = useState<"lead" | "featured">("featured");
  const [reassign, setReassign] = useState<Record<number, number>>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  const loadLinks = useCallback(async () => {
    const rows: LinkRow[] = [];
    for (let from = 0; ; from += 1000) {
      const { data, error: err } = await supabase
        .from("song_artists")
        .select("song_id, artist_id, role")
        .order("song_id")
        .order("artist_id")
        .range(from, from + 999);
      if (err) { setError(`讀取歌手歌曲對應失敗：${err.message}`); return; }
      const batch = (data ?? []) as LinkRow[];
      rows.push(...batch);
      if (batch.length < 1000) break;
    }
    setLinks(rows);
  }, [supabase]);

  useEffect(() => { void loadLinks(); }, [loadLinks]);

  const artist = artists.find((a) => a.id === artistId) ?? null;
  const artistNameById = useMemo(
    () => new Map(artists.map((a) => [a.id, a.name])), [artists]);

  const mapped = useMemo(() => {
    if (!artist) return [];
    const featuredIds = new Set(
      links.filter((l) => l.artist_id === artist.id && l.role !== "primary")
        .map((l) => l.song_id));
    return songs
      .map((s) => {
        if (s.primary_artist_id === artist.id)
          return { song: s, role: "lead" as const, viaText: false };
        if (featuredIds.has(s.id))
          return { song: s, role: "featured" as const, viaText: false };
        if (collaboratorsInclude(s.collaborators, artist.name))
          return { song: s, role: "featured" as const, viaText: true };
        return null;
      })
      .filter((x): x is NonNullable<typeof x> => x !== null)
      .sort((a, b) =>
        (a.role === b.role ? 0 : a.role === "lead" ? -1 : 1) ||
        a.song.title.localeCompare(b.song.title, "zh-Hant"));
  }, [artist, links, songs]);

  const mappedIds = useMemo(() => new Set(mapped.map((m) => m.song.id)), [mapped]);

  const songOptions = useMemo(() => {
    const needle = songQuery.trim().toLowerCase();
    return songs.filter((s) =>
      !needle ||
      s.title.toLowerCase().includes(needle) ||
      (artistNameById.get(s.primary_artist_id) ?? "").toLowerCase().includes(needle));
  }, [songs, songQuery, artistNameById]);

  async function refresh(msg: string) {
    await Promise.all([loadLinks(), onChanged()]);
    setMessage(msg);
  }

  function fail(msg: string) { setError(msg); setMessage(null); }

  /** Set a song's lead artist, keeping song_artists + collaborators text in sync. */
  async function setLead(song: Song, newArtist: Artist): Promise<string | null> {
    if (song.primary_artist_id === newArtist.id)
      return `「${song.title}」主唱已經係 ${newArtist.name}，唔使改。`;
    const clash = songs.find((s) =>
      s.id !== song.id &&
      s.normalized_title === song.normalized_title &&
      s.primary_artist_id === newArtist.id);
    if (clash)
      return `${newArtist.name} 已經有一首同名歌曲「${clash.title}」，唔可以再將呢首轉俾佢做主唱（同名＋同主唱會重複）。`;
    const remaining = splitCollaborators(song.collaborators)
      .filter((n) => normalizeTitle(n) !== normalizeTitle(newArtist.name));
    const { error: err } = await supabase.from("songs")
      .update({
        primary_artist_id: newArtist.id,
        collaborators: remaining.length ? remaining.join(" / ") : null,
      })
      .eq("id", song.id);
    if (err) return `轉主唱失敗：${err.message}`;
    // Sync song_artists: drop old primary + any featured row for new lead.
    await supabase.from("song_artists").delete()
      .eq("song_id", song.id).eq("role", "primary");
    await supabase.from("song_artists").delete()
      .eq("song_id", song.id).eq("artist_id", newArtist.id);
    const { error: linkErr } = await supabase.from("song_artists")
      .insert({ song_id: song.id, artist_id: newArtist.id, role: "primary", share: 1 });
    if (linkErr) return `主唱已轉，但對應表同步失敗：${linkErr.message}`;
    return null;
  }

  async function addMapping() {
    if (!artist || addSongId === null) { fail("請先揀歌手同歌曲。"); return; }
    const song = songs.find((s) => s.id === addSongId);
    if (!song) { fail("搵唔到呢首歌，請重新揀。"); return; }
    setBusy(true); setError(null); setMessage(null);
    try {
      if (addRole === "lead") {
        const problem = await setLead(song, artist);
        if (problem) { fail(problem); return; }
        await refresh(`已將「${song.title}」主唱轉為 ${artist.name}。`);
        return;
      }
      // featured
      if (song.primary_artist_id === artist.id) {
        fail(`${artist.name} 已經係「${song.title}」主唱，唔可以同時做合唱。`);
        return;
      }
      const alreadyRow = links.some((l) =>
        l.song_id === song.id && l.artist_id === artist.id && l.role !== "primary");
      const alreadyText = collaboratorsInclude(song.collaborators, artist.name);
      if (alreadyRow && alreadyText) {
        fail(`${artist.name} 已經係「${song.title}」合唱歌手，唔好重複加入。`);
        return;
      }
      if (!alreadyRow) {
        const { error: err } = await supabase.from("song_artists")
          .insert({ song_id: song.id, artist_id: artist.id, role: "featured", share: 1 });
        if (err) { fail(`加入合唱對應失敗：${err.message}`); return; }
      }
      if (!alreadyText) {
        const names = [...splitCollaborators(song.collaborators), artist.name];
        const { error: err } = await supabase.from("songs")
          .update({ collaborators: names.join(" / ") }).eq("id", song.id);
        if (err) { fail(`合唱對應已加，但更新合唱歌手文字失敗：${err.message}`); return; }
      }
      await refresh(`已將 ${artist.name} 加入「${song.title}」做合唱歌手。`);
    } finally { setBusy(false); }
  }

  async function removeFeatured(song: Song) {
    if (!artist) return;
    setBusy(true); setError(null); setMessage(null);
    try {
      const { error: err } = await supabase.from("song_artists").delete()
        .eq("song_id", song.id).eq("artist_id", artist.id).neq("role", "primary");
      if (err) { fail(`移除對應失敗：${err.message}`); return; }
      const remaining = splitCollaborators(song.collaborators)
        .filter((n) => normalizeTitle(n) !== normalizeTitle(artist.name));
      const { error: textErr } = await supabase.from("songs")
        .update({ collaborators: remaining.length ? remaining.join(" / ") : null })
        .eq("id", song.id);
      if (textErr) { fail(`對應已移除，但更新合唱歌手文字失敗：${textErr.message}`); return; }
      await refresh(`已移除 ${artist.name} 同「${song.title}」嘅合唱對應。`);
    } finally { setBusy(false); }
  }

  async function reassignLead(song: Song) {
    const targetId = reassign[song.id];
    const target = artists.find((a) => a.id === targetId);
    if (!target) { fail("請先揀新主唱歌手。"); return; }
    setBusy(true); setError(null); setMessage(null);
    try {
      const problem = await setLead(song, target);
      if (problem) { fail(problem); return; }
      await refresh(`已將「${song.title}」主唱轉為 ${target.name}。`);
    } finally { setBusy(false); }
  }

  return (
    <section className="admin-card">
      <h2>歌手歌曲對應</h2>
      <p className="muted">
        揀歌手睇佢對應嘅歌曲（主唱＋合唱），可以加入對應、移除合唱對應，
        或者將歌曲主唱轉俾另一位歌手。公開頁：<Link href="/artists">歌手列表 →</Link>
      </p>
      {error && <p className="admin-error">{error}</p>}
      {message && <p className="admin-success">{message}</p>}
      <div className="admin-row">
        <label>
          歌手
          <select
            value={artistId ?? ""}
            onChange={(e) => {
              setArtistId(e.target.value ? Number(e.target.value) : null);
              setError(null); setMessage(null);
            }}
          >
            <option value="">— 揀歌手 —</option>
            {artists.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
          </select>
        </label>
        {artist && (
          <span className="muted">
            主唱 {mapped.filter((m) => m.role === "lead").length} 首・
            合唱 {mapped.filter((m) => m.role === "featured").length} 首・
            <Link href={`/artists/${artist.id}`}>公開頁 →</Link>
          </span>
        )}
      </div>

      {artist && (
        <>
          {mapped.length === 0 ? (
            <p className="muted">{artist.name} 暫時未有對應歌曲，用下面加入。</p>
          ) : (
            <ul className="admin-chart-list">
              {mapped.map(({ song, role, viaText }) => (
                <li key={`${role}-${song.id}`}>
                  <span>
                    <Link href={`/songs/${song.id}`}>{song.title}</Link>
                    {song.release_date ? <span className="muted">（{song.release_date}）</span> : null}
                    {role === "featured" && (
                      <span className="muted">
                        {" "}主唱：{artistNameById.get(song.primary_artist_id) ?? "—"}
                        {viaText ? "・文字記錄" : ""}
                      </span>
                    )}
                    {role === "lead" && song.collaborators && (
                      <span className="muted"> 合唱：{song.collaborators}</span>
                    )}
                  </span>
                  <span className="tag">{role === "lead" ? "主唱" : "合唱"}</span>
                  {role === "featured" ? (
                    <button type="button" disabled={busy} onClick={() => removeFeatured(song)}>
                      移除對應
                    </button>
                  ) : (
                    <>
                      <select
                        aria-label={`「${song.title}」新主唱`}
                        value={reassign[song.id] ?? ""}
                        onChange={(e) => setReassign((prev) => ({
                          ...prev, [song.id]: Number(e.target.value),
                        }))}
                      >
                        <option value="">— 轉主唱俾 —</option>
                        {artists.filter((a) => a.id !== artist.id)
                          .map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
                      </select>
                      <button
                        type="button" disabled={busy || !reassign[song.id]}
                        onClick={() => reassignLead(song)}
                      >
                        轉主唱
                      </button>
                    </>
                  )}
                </li>
              ))}
            </ul>
          )}

          <h3>加入對應</h3>
          <div className="admin-row">
            <label>
              搜尋歌曲
              <input
                value={songQuery}
                onChange={(e) => setSongQuery(e.target.value)}
                placeholder="歌名／主唱"
              />
            </label>
            <label>
              歌曲
              <select
                value={addSongId ?? ""}
                onChange={(e) => setAddSongId(e.target.value ? Number(e.target.value) : null)}
              >
                <option value="">— 揀歌曲（{songOptions.length} 首）—</option>
                {songOptions.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.title} — {artistNameById.get(s.primary_artist_id) ?? "—"}
                    {s.release_date ? `（${s.release_date.slice(0, 4)}）` : ""}
                    {mappedIds.has(s.id) ? "・已對應" : ""}
                  </option>
                ))}
              </select>
            </label>
            <label>
              角色
              <select value={addRole} onChange={(e) => setAddRole(e.target.value as "lead" | "featured")}>
                <option value="featured">合唱歌手</option>
                <option value="lead">主唱（轉主唱）</option>
              </select>
            </label>
            <button type="button" disabled={busy || addSongId === null} onClick={addMapping}>
              {busy ? "處理中…" : "加入對應"}
            </button>
          </div>
          <p className="muted">
            揀「主唱」會將該歌曲主唱轉為 {artist.name}；揀「合唱」會加入合唱對應，
            並同步合唱歌手文字。已對應嘅歌會標示「已對應」，重複加入會被攔截。
          </p>
        </>
      )}
    </section>
  );
}
