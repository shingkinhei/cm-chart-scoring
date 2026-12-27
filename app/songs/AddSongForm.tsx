"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import type { Session } from "@supabase/supabase-js";
import { getSupabase, normalizeTitle } from "@/lib/supabase";

const ADMIN_EMAIL = "shingkinhei@gmail.com";

export default function AddSongForm({ artists }: { artists: string[] }) {
  const supabase = useMemo(() => getSupabase(), []);
  const router = useRouter();
  const [session, setSession] = useState<Session | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [open, setOpen] = useState(false);
  const [title, setTitle] = useState("");
  const [artist, setArtist] = useState("");
  const [collaborators, setCollaborators] = useState("");
  const [artistType, setArtistType] = useState("unknown");
  const [releaseYear, setReleaseYear] = useState("");
  const [releaseDate, setReleaseDate] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!supabase) {
      setAuthReady(true);
      return;
    }
    supabase.auth.getSession().then(({ data }) => {
      setSession(data.session);
      setAuthReady(true);
    });
    const { data: sub } = supabase.auth.onAuthStateChange((_event, next) => {
      setSession(next);
      setAuthReady(true);
    });
    return () => sub.subscription.unsubscribe();
  }, [supabase]);

  const isAdmin = session?.user.email === ADMIN_EMAIL;

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!supabase || !isAdmin) return;
    const cleanTitle = title.trim();
    const cleanArtist = artist.trim();
    const cleanCollaborators = collaborators.trim();
    const yearNum = releaseYear.trim() ? Number(releaseYear) : null;
    if (yearNum !== null && (!Number.isInteger(yearNum) || yearNum < 1900 || yearNum > 2100)) {
      setError("推出年份要係 1900–2100 之間嘅整數。");
      return;
    }
    if (!cleanTitle || !cleanArtist) {
      setError("請填歌名同主唱歌手。");
      return;
    }
    setBusy(true);
    setError(null);
    setMessage(null);
    try {
      // Insert artist if new; update type when a classification is chosen.
      const { data: allArtists, error: findErr } = await supabase
        .from("artists")
        .select("id, name, artist_type");
      if (findErr) throw new Error(`讀取歌手失敗：${findErr.message}`);
      const existing = (allArtists ?? []).find(
        (a) => normalizeTitle((a as { name: string }).name) === normalizeTitle(cleanArtist),
      );

      let artistId: number;
      if (existing) {
        artistId = (existing as { id: number }).id;
        if (artistType !== "unknown") {
          const { error: typeErr } = await supabase
            .from("artists")
            .update({ artist_type: artistType })
            .eq("id", artistId);
          if (typeErr) throw new Error(`更新歌手分類失敗：${typeErr.message}`);
        }
      } else {
        const { data, error: insertErr } = await supabase
          .from("artists")
          .insert({ name: cleanArtist, artist_type: artistType })
          .select("id")
          .single();
        if (insertErr) throw new Error(`新增歌手失敗：${insertErr.message}`);
        artistId = (data as { id: number }).id;
      }

      const { data: songData, error: songErr } = await supabase
        .from("songs")
        .upsert(
          {
            title: cleanTitle,
            normalized_title: normalizeTitle(cleanTitle),
            primary_artist_id: artistId,
            collaborators: cleanCollaborators || null,
            // Only send when provided so re-adding a song keeps its year.
            // release_date wins: the DB trigger syncs release_year from it.
            ...(releaseDate
              ? { release_date: releaseDate, release_year: Number(releaseDate.slice(0, 4)) }
              : yearNum !== null
                ? { release_year: yearNum }
                : {}),
          },
          { onConflict: "normalized_title,primary_artist_id" },
        )
        .select("id")
        .single();
      if (songErr) throw new Error(`加入歌曲失敗：${songErr.message}`);
      const songId = (songData as { id: number }).id;

      const { error: linkErr } = await supabase
        .from("song_artists")
        .upsert(
          { song_id: songId, artist_id: artistId, role: "primary", share: 1 },
          { onConflict: "song_id,artist_id", ignoreDuplicates: true },
        );
      if (linkErr) throw new Error(`連結歌曲歌手失敗：${linkErr.message}`);

      setTitle("");
      setArtist("");
      setCollaborators("");
      setArtistType("unknown");
      setReleaseYear("");
      setReleaseDate("");
      setMessage(
        `已加入「${cleanTitle}」— 主唱 ${cleanArtist}${cleanCollaborators ? `，合唱 ${cleanCollaborators}` : ""}。`,
      );
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "加入歌曲失敗，請再試。");
    } finally {
      setBusy(false);
    }
  }

  if (!supabase) return null;

  return (
    <section className="admin-card">
      <div className="admin-row">
        <h2 style={{ margin: 0 }}>加入歌曲</h2>
        {authReady && isAdmin && (
          <button type="button" onClick={() => setOpen((v) => !v)}>
            {open ? "收起" : "＋ 加入歌曲"}
          </button>
        )}
      </div>
      {!authReady && <p className="muted">載入中…</p>}
      {authReady && !isAdmin && (
        <p className="muted">
          加入歌曲要管理員登入。<Link href="/admin">去管理員頁登入後加入 →</Link>
        </p>
      )}
      {message && <p className="admin-success">{message}</p>}
      {error && <p className="admin-error">{error}</p>}
      {isAdmin && open && (
        <form onSubmit={handleSubmit} className="admin-form" style={{ maxWidth: 520 }}>
          <label>
            歌名
            <input value={title} onChange={(e) => setTitle(e.target.value)} required />
          </label>
          <label>
            主唱歌手
            <input
              list="add-song-artists"
              value={artist}
              onChange={(e) => setArtist(e.target.value)}
              required
            />
          </label>
          <datalist id="add-song-artists">
            {artists.map((a) => (
              <option key={a} value={a} />
            ))}
          </datalist>
          <label>
            合唱歌手（可選）
            <input
              value={collaborators}
              onChange={(e) => setCollaborators(e.target.value)}
              placeholder="例如 謝安琪"
            />
          </label>
          <label>
            主唱分類
            <select value={artistType} onChange={(e) => setArtistType(e.target.value)}>
              <option value="unknown">未分類</option>
              <option value="male">男歌手</option>
              <option value="female">女歌手</option>
              <option value="group">組合</option>
              <option value="mixed">合作</option>
            </select>
          </label>
          <label>
            推出年份（可選）
            <input
              type="number" min={1900} max={2100} placeholder="例如 2026"
              value={releaseYear}
              onChange={(e) => setReleaseYear(e.target.value)}
            />
          </label>
          <label>
            派台日期（可選，填咗會自動定推出年份）
            <input
              type="date" value={releaseDate}
              onChange={(e) => {
                setReleaseDate(e.target.value);
                if (e.target.value) setReleaseYear(e.target.value.slice(0, 4));
              }}
            />
          </label>
          <button type="submit" disabled={busy}>
            {busy ? "加入中…" : "加入歌曲"}
          </button>
        </form>
      )}
    </section>
  );
}
