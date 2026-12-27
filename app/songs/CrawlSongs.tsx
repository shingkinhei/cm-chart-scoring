"use client";

// 「爬歌曲」: import 派台歌 from a customisable forum URL (default tid=28035
// 派台歌資料 thread) or pasted text. Fetch goes through /api/forum-fetch;
// Cloudflare usually blocks server fetch, so paste is the reliable path.

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import type { Session } from "@supabase/supabase-js";
import { getSupabase, normalizeTitle, type SongSummary } from "@/lib/supabase";
import { parseSongText, type SongEntry } from "@/lib/song-parse";

const ADMIN_EMAIL = "shingkinhei@gmail.com";
const DEFAULT_URL =
  "https://www.cmusichart.com/discuz/viewthread.php?tid=28035&extra=page%3D1";
const URL_KEY = "cm-song-crawl-url";
const PREVIEW_LIMIT = 200;

export default function CrawlSongs({ songs }: { songs: SongSummary[] }) {
  const supabase = useMemo(() => getSupabase(), []);
  const router = useRouter();
  const [session, setSession] = useState<Session | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [open, setOpen] = useState(false);
  const [url, setUrl] = useState(DEFAULT_URL);
  const [text, setText] = useState("");
  const [entries, setEntries] = useState<SongEntry[] | null>(null);
  const [warnings, setWarnings] = useState<string[]>([]);
  const [unparsed, setUnparsed] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const saved = localStorage.getItem(URL_KEY);
    if (saved) setUrl(saved);
  }, []);

  useEffect(() => {
    if (!supabase) {
      setAuthReady(true);
      return;
    }
    supabase.auth.getSession().then(({ data }) => {
      setSession(data.session);
      setAuthReady(true);
    });
    const { data: sub } = supabase.auth.onAuthStateChange((_e, next) => {
      setSession(next);
      setAuthReady(true);
    });
    return () => sub.subscription.unsubscribe();
  }, [supabase]);

  const isAdmin = session?.user.email === ADMIN_EMAIL;
  const existingKeys = useMemo(
    () =>
      new Set(
        songs.map((s) => `${normalizeTitle(s.title)}|${normalizeTitle(s.artist)}`),
      ),
    [songs],
  );
  const isExisting = (e: SongEntry) =>
    existingKeys.has(`${normalizeTitle(e.title)}|${normalizeTitle(e.artist)}`);

  function changeUrl(value: string) {
    setUrl(value);
    localStorage.setItem(URL_KEY, value);
  }

  function parse(source: string) {
    const result = parseSongText(source);
    setEntries(result.entries);
    setWarnings(result.warnings);
    setUnparsed(result.unparsedLines);
    setMessage(null);
    setError(null);
  }

  async function fetchUrl() {
    setBusy(true);
    setError(null);
    setMessage(null);
    try {
      const res = await fetch("/api/forum-fetch", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ url: url.trim() }),
      });
      const data = (await res.json()) as { text?: string; error?: string };
      if (!res.ok || !data.text) {
        setError(data.error ?? "抓取失敗，請改為手動貼上帖文內容。");
        return;
      }
      setText(data.text);
      parse(data.text);
    } catch {
      setError("抓取失敗，請改為手動貼上帖文內容。");
    } finally {
      setBusy(false);
    }
  }

  async function importEntries() {
    if (!supabase || !isAdmin || !entries?.length) return;
    setBusy(true);
    setError(null);
    setMessage(null);
    try {
      // Artists: insert missing in batches.
      const { data: allArtists, error: aErr } = await supabase
        .from("artists")
        .select("id, name");
      if (aErr) throw new Error(`讀取歌手失敗：${aErr.message}`);
      const artistId = new Map<string, number>();
      for (const a of (allArtists ?? []) as { id: number; name: string }[]) {
        artistId.set(normalizeTitle(a.name), a.id);
      }
      const missingArtists = [
        ...new Map(
          entries
            .filter((e) => !artistId.has(normalizeTitle(e.artist)))
            .map((e) => [normalizeTitle(e.artist), e.artist]),
        ).values(),
      ];
      for (let i = 0; i < missingArtists.length; i += 200) {
        const batch = missingArtists.slice(i, i + 200).map((name) => ({ name }));
        const { data, error } = await supabase
          .from("artists")
          .insert(batch)
          .select("id, name");
        if (error) throw new Error(`新增歌手失敗：${error.message}`);
        for (const a of (data ?? []) as { id: number; name: string }[]) {
          artistId.set(normalizeTitle(a.name), a.id);
        }
      }

      // Existing songs: keep non-null release_date/language/collaborators.
      const { data: allSongs, error: sErr } = await supabase
        .from("songs")
        .select("id, normalized_title, primary_artist_id, collaborators, release_date, language");
      if (sErr) throw new Error(`讀取歌曲失敗：${sErr.message}`);
      type SongRow = {
        id: number; normalized_title: string; primary_artist_id: number;
        collaborators: string | null; release_date: string | null; language: string | null;
      };
      const existingSong = new Map<string, SongRow>();
      for (const s of (allSongs ?? []) as SongRow[]) {
        existingSong.set(`${s.normalized_title}|${s.primary_artist_id}`, s);
      }

      let inserted = 0;
      let updated = 0;
      const rows = entries.map((e) => {
        const aid = artistId.get(normalizeTitle(e.artist))!;
        const prev = existingSong.get(`${normalizeTitle(e.title)}|${aid}`);
        if (prev) updated += 1;
        else inserted += 1;
        return {
          title: e.title,
          normalized_title: normalizeTitle(e.title),
          primary_artist_id: aid,
          collaborators: e.collaborators ?? prev?.collaborators ?? null,
          release_date: e.releaseDate ?? prev?.release_date ?? null,
          language: e.language ?? prev?.language ?? null,
        };
      });
      const songIds: { id: number; primary_artist_id: number }[] = [];
      for (let i = 0; i < rows.length; i += 200) {
        const { data, error } = await supabase
          .from("songs")
          .upsert(rows.slice(i, i + 200), {
            onConflict: "normalized_title,primary_artist_id",
          })
          .select("id, primary_artist_id");
        if (error) throw new Error(`導入歌曲失敗：${error.message}`);
        songIds.push(...((data ?? []) as typeof songIds));
      }
      for (let i = 0; i < songIds.length; i += 200) {
        const { error } = await supabase.from("song_artists").upsert(
          songIds.slice(i, i + 200).map((s) => ({
            song_id: s.id, artist_id: s.primary_artist_id, role: "primary", share: 1,
          })),
          { onConflict: "song_id,artist_id", ignoreDuplicates: true },
        );
        if (error) throw new Error(`連結歌曲歌手失敗：${error.message}`);
      }

      setMessage(`導入完成：新增 ${inserted} 首、更新 ${updated} 首（派台日期／語言）。`);
      setEntries(null);
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "導入失敗，請再試。");
    } finally {
      setBusy(false);
    }
  }

  if (!supabase) return null;

  return (
    <section className="admin-card">
      <div className="admin-row">
        <h2 style={{ margin: 0 }}>爬歌曲（派台歌）</h2>
        {authReady && isAdmin && (
          <button type="button" onClick={() => setOpen((v) => !v)}>
            {open ? "收起" : "爬歌曲"}
          </button>
        )}
      </div>
      {!authReady && <p className="muted">載入中…</p>}
      {authReady && !isAdmin && (
        <p className="muted">
          爬歌曲導入要管理員登入。<Link href="/admin">去管理員頁登入 →</Link>
        </p>
      )}
      {message && <p className="admin-success">{message}</p>}
      {error && <p className="admin-error">{error}</p>}
      {isAdmin && open && (
        <div className="admin-form">
          <label>
            論壇網址（可自定義，會記住）
            <input value={url} onChange={(e) => changeUrl(e.target.value)} />
          </label>
          <div className="admin-row">
            <button type="button" disabled={busy} onClick={fetchUrl}>
              {busy ? "處理中…" : "由網址抓取"}
            </button>
            <span className="muted">Cloudflare 可能擋伺服器抓取，唔得就貼上帖文內容：</span>
          </div>
          <label>
            貼上派台歌帖內容（1# 月份列表或回覆）
            <textarea
              rows={8}
              value={text}
              onChange={(e) => setText(e.target.value)}
              placeholder={"2026年1月\n02/01 陳健安 - 天下無敵 (C)"}
            />
          </label>
          <button type="button" disabled={busy || !text.trim()} onClick={() => parse(text)}>
            解析預覽
          </button>
          {warnings.map((w) => (
            <p key={w} className="muted">{w}</p>
          ))}
          {unparsed.length > 0 && (
            <details>
              <summary>未解析行（{unparsed.length}）</summary>
              <pre>{unparsed.slice(0, 50).join("\n")}</pre>
            </details>
          )}
          {entries && entries.length > 0 && (
            <>
              <p className="muted">
                解析到 {entries.length} 首（新歌 {entries.filter((e) => !isExisting(e)).length}、
                已有 {entries.filter(isExisting).length}）
                {entries.length > PREVIEW_LIMIT && `，預覽首 ${PREVIEW_LIMIT} 首`}
              </p>
              <table className="chart">
                <thead><tr>
                  <th>派台日期</th><th>主唱</th><th className="hide-sm">合唱歌手</th>
                  <th>歌曲</th><th>語言</th><th>狀態</th>
                </tr></thead>
                <tbody>
                  {entries.slice(0, PREVIEW_LIMIT).map((e, i) => (
                    <tr key={i}>
                      <td>{e.releaseDate ?? "—"}</td>
                      <td>{e.artist}</td>
                      <td className="hide-sm">{e.collaborators ?? "—"}</td>
                      <td className="song-title">{e.title}</td>
                      <td>{e.language ?? "—"}</td>
                      <td>{isExisting(e) ? "已有" : <span className="tag">新歌</span>}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <button type="button" disabled={busy} onClick={importEntries}>
                {busy ? "導入中…" : `確認導入 ${entries.length} 首`}
              </button>
            </>
          )}
        </div>
      )}
    </section>
  );
}
