"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import type { Session } from "@supabase/supabase-js";
import { getSupabase } from "@/lib/supabase";
import ForumImport from "./ForumImport";

const ADMIN_EMAIL = "shingkinhei@gmail.com";
const MAX_ROWS = 20;

type Week = { id: number; year: number; week: number };
type Chart = { id: number; name: string; kind: "regular" | "rotating"; active: boolean };
type Artist = { id: number; name: string; artist_type?: string | null };
type Song = { id: number; title: string; normalized_title: string; primary_artist_id: number; collaborators: string | null };
type WeekChart = { chart_id: number; submitted: boolean };
type EntryRow = { title: string; artist: string; collaborators: string };

const emptyRows = (): EntryRow[] =>
  Array.from({ length: MAX_ROWS }, () => ({ title: "", artist: "", collaborators: "" }));

function normalizeTitle(value: string): string {
  return value.normalize("NFKC").trim().toLowerCase().replace(/\s+/g, " ");
}

function parseAuthLink(): { needsPassword: boolean; linkError: string | null } {
  if (typeof window === "undefined") return { needsPassword: false, linkError: null };
  const hash = new URLSearchParams(window.location.hash.replace(/^#/, ""));
  const query = new URLSearchParams(window.location.search);
  const type = hash.get("type") ?? query.get("type");
  const errorDescription =
    hash.get("error_description") ?? query.get("error_description");
  const errorCode = hash.get("error_code") ?? query.get("error_code");
  const error = hash.get("error") ?? query.get("error");
  return {
    needsPassword: type === "invite" || type === "recovery",
    linkError: errorDescription ?? errorCode ?? error,
  };
}

export default function AdminPage() {
  const supabase = useMemo(() => getSupabase(), []);
  const [authLink] = useState(parseAuthLink);
  const [needsPassword, setNeedsPassword] = useState(authLink.needsPassword);
  const [linkError, setLinkError] = useState<string | null>(authLink.linkError);
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [session, setSession] = useState<Session | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [email, setEmail] = useState(ADMIN_EMAIL);
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);

  const [weeks, setWeeks] = useState<Week[]>([]);
  const [charts, setCharts] = useState<Chart[]>([]);
  const [artists, setArtists] = useState<Artist[]>([]);
  const [songs, setSongs] = useState<Song[]>([]);
  const [weekCharts, setWeekCharts] = useState<WeekChart[]>([]);
  const [typeArtistId, setTypeArtistId] = useState<number | null>(null);
  const [typeValue, setTypeValue] = useState("unknown");
  const [weekId, setWeekId] = useState<number | null>(null);
  const [chartId, setChartId] = useState<number | null>(null);
  const [rows, setRows] = useState<EntryRow[]>(emptyRows());

  const now = new Date();
  const [newYear, setNewYear] = useState(now.getFullYear());
  const [newWeek, setNewWeek] = useState(1);
  const [newChartName, setNewChartName] = useState("");
  const [newChartKind, setNewChartKind] = useState<"regular" | "rotating">("regular");

  const isAdmin = session?.user.email === ADMIN_EMAIL;

  useEffect(() => {
    if (!supabase) {
      setAuthReady(true);
      return;
    }
    supabase.auth.getSession().then(({ data }) => {
      setSession(data.session);
      setAuthReady(true);
    });
    const { data: sub } = supabase.auth.onAuthStateChange((event, next) => {
      if (event === "PASSWORD_RECOVERY") setNeedsPassword(true);
      setSession(next);
      setAuthReady(true);
    });
    return () => sub.subscription.unsubscribe();
  }, [supabase]);

  const loadBase = useCallback(async () => {
    if (!supabase) return;
    const [weeksRes, chartsRes, artistsRes, songsRes] = await Promise.all([
      supabase.from("weeks").select("id, year, week")
        .order("year", { ascending: false }).order("week", { ascending: false }),
      supabase.from("charts").select("id, name, kind, active").order("name"),
      supabase.from("artists").select("id, name, artist_type").order("name"),
      supabase.from("songs").select("id, title, normalized_title, primary_artist_id, collaborators").order("title"),
    ]);
    const firstError = weeksRes.error ?? chartsRes.error ?? artistsRes.error ?? songsRes.error;
    if (firstError) {
      setError(`讀取資料失敗：${firstError.message}`);
      return;
    }
    const loadedWeeks = (weeksRes.data ?? []) as Week[];
    setWeeks(loadedWeeks);
    setCharts((chartsRes.data ?? []) as Chart[]);
    setArtists((artistsRes.data ?? []) as Artist[]);
    setSongs((songsRes.data ?? []) as Song[]);
    setWeekId((prev) => prev ?? loadedWeeks[0]?.id ?? null);
  }, [supabase]);

  useEffect(() => {
    if (isAdmin) void loadBase();
  }, [isAdmin, loadBase]);

  const loadWeekCharts = useCallback(async () => {
    if (!supabase || weekId === null) {
      setWeekCharts([]);
      return;
    }
    const { data, error: err } = await supabase
      .from("week_charts").select("chart_id, submitted").eq("week_id", weekId);
    if (err) setError(`讀取交榜狀態失敗：${err.message}`);
    else setWeekCharts((data ?? []) as WeekChart[]);
  }, [supabase, weekId]);

  useEffect(() => {
    if (isAdmin) void loadWeekCharts();
  }, [isAdmin, loadWeekCharts]);

  const loadEntries = useCallback(async () => {
    if (!supabase || weekId === null || chartId === null) {
      setRows(emptyRows());
      return;
    }
    const { data, error: err } = await supabase
      .from("chart_entries")
      .select("position, songs(title, collaborators, artists:primary_artist_id(name))")
      .eq("week_id", weekId)
      .eq("chart_id", chartId)
      .order("position");
    if (err) {
      setError(`讀取現有入榜失敗：${err.message}`);
      return;
    }
    const next = emptyRows();
    type EntryRecord = {
      position: number;
      songs: { title: string; collaborators: string | null; artists: { name: string } | { name: string }[] | null } | null;
    };
    for (const entry of (data ?? []) as unknown as EntryRecord[]) {
      if (entry.position >= 1 && entry.position <= MAX_ROWS && entry.songs) {
        const artistField = entry.songs.artists;
        next[entry.position - 1] = {
          title: entry.songs.title,
          collaborators: entry.songs.collaborators ?? "",
          artist: Array.isArray(artistField)
            ? (artistField[0]?.name ?? "")
            : (artistField?.name ?? ""),
        };
      }
    }
    setRows(next);
  }, [supabase, weekId, chartId]);

  useEffect(() => {
    if (isAdmin) void loadEntries();
  }, [isAdmin, loadEntries]);

  async function handleLogin(e: React.FormEvent) {
    e.preventDefault();
    if (!supabase) return;
    setBusy(true);
    setError(null);
    const { error: err } = await supabase.auth.signInWithPassword({ email, password });
    setBusy(false);
    if (err) setError(`登入失敗：${err.message}`);
    else setPassword("");
  }

  async function handleSetPassword(e: React.FormEvent) {
    e.preventDefault();
    if (!supabase) return;
    if (newPassword.length < 6) {
      setError("密碼最少要 6 個字元。");
      return;
    }
    if (newPassword !== confirmPassword) {
      setError("兩次輸入嘅密碼唔一致，請再輸入。");
      return;
    }
    setBusy(true);
    setError(null);
    const { error: err } = await supabase.auth.updateUser({ password: newPassword });
    setBusy(false);
    if (err) {
      setError(`設定密碼失敗：${err.message}。連結可能已過期，請重新寄邀請電郵再試。`);
      return;
    }
    setNewPassword("");
    setConfirmPassword("");
    setNeedsPassword(false);
    setLinkError(null);
    window.history.replaceState(null, "", window.location.pathname);
    setMessage("密碼設定成功，歡迎使用管理員介面。");
  }

  async function handleLogout() {
    if (!supabase) return;
    await supabase.auth.signOut();
    setMessage(null);
    setSaved(false);
  }

  async function createOrSelectWeek() {
    if (!supabase) return;
    if (!Number.isInteger(newYear) || !Number.isInteger(newWeek) || newWeek < 1 || newWeek > 53) {
      setError("年份／週數唔正確（週數 1–53）。");
      return;
    }
    setBusy(true);
    setError(null);
    const { data, error: err } = await supabase
      .from("weeks")
      .upsert({ year: newYear, week: newWeek }, { onConflict: "year,week" })
      .select("id, year, week")
      .single();
    setBusy(false);
    if (err) {
      setError(`建立週數失敗：${err.message}`);
      return;
    }
    await loadBase();
    setWeekId((data as Week).id);
    setMessage(`已揀 ${newYear} 年第 ${newWeek} 週。`);
  }

  async function addChart() {
    if (!supabase) return;
    const name = newChartName.trim();
    if (!name) {
      setError("請輸入會員榜名稱。");
      return;
    }
    setBusy(true);
    setError(null);
    const { data, error: err } = await supabase
      .from("charts")
      .insert({ name, kind: newChartKind })
      .select("id, name, kind, active")
      .single();
    setBusy(false);
    if (err) {
      setError(`新增會員榜失敗：${err.message}`);
      return;
    }
    setNewChartName("");
    await loadBase();
    setChartId((data as Chart).id);
    setMessage(`已新增會員榜「${name}」。`);
  }

  async function toggleSubmitted(chart: Chart, submitted: boolean) {
    if (!supabase || weekId === null) return;
    setBusy(true);
    setError(null);
    const { error: err } = await supabase
      .from("week_charts")
      .upsert(
        { week_id: weekId, chart_id: chart.id, submitted },
        { onConflict: "week_id,chart_id" },
      );
    setBusy(false);
    if (err) setError(`更新交榜狀態失敗：${err.message}`);
    else await loadWeekCharts();
  }

  function updateRow(index: number, field: keyof EntryRow, value: string) {
    setRows((prev) => {
      const next = prev.map((row, i) => (i === index ? { ...row, [field]: value } : row));
      if (field === "title" && !next[index].artist.trim()) {
        const matches = songs.filter(
          (s) => s.normalized_title === normalizeTitle(value),
        );
        if (matches.length === 1) {
          const artist = artists.find((a) => a.id === matches[0].primary_artist_id);
          if (artist) next[index] = { ...next[index], artist: artist.name };
          if (!next[index].collaborators.trim() && matches[0].collaborators) {
            next[index] = { ...next[index], collaborators: matches[0].collaborators };
          }
        }
      }
      return next;
    });
    setSaved(false);
  }


  async function saveArtistType() {
    if (!supabase || typeArtistId === null) return;
    setBusy(true); setError(null); setMessage(null);
    const { error: err } = await supabase.from("artists")
      .update({ artist_type: typeValue }).eq("id", typeArtistId);
    setBusy(false);
    if (err) { setError(`儲存歌手分類失敗：${err.message}`); return; }
    setArtists((prev) => prev.map((a) => a.id === typeArtistId ? { ...a, artist_type: typeValue } : a));
    setMessage("歌手分類已儲存。");
  }

  async function saveEntries() {
    if (!supabase || weekId === null || chartId === null) {
      setError("請先揀週數同會員榜。");
      return;
    }
    const filled = rows
      .map((row, i) => ({
        position: i + 1,
        title: row.title.trim(),
        artist: row.artist.trim(),
        collaborators: row.collaborators.trim(),
      }))
      .filter((row) => row.title || row.artist || row.collaborators);
    const incomplete = filled.find((row) => !row.title || !row.artist);
    if (incomplete) {
      setError(`第 ${incomplete.position} 位要同時填歌名同主唱歌手（合唱歌手可選）。`);
      return;
    }
    const seen = new Set<string>();
    for (const row of filled) {
      const key = `${normalizeTitle(row.title)}|${normalizeTitle(row.artist)}`;
      if (seen.has(key)) {
        setError(`「${row.title}」喺呢個榜重複咗。`);
        return;
      }
      seen.add(key);
    }

    setBusy(true);
    setError(null);
    setMessage(null);
    setSaved(false);
    try {
      const entries: { week_id: number; chart_id: number; song_id: number; position: number }[] = [];
      for (const row of filled) {
        let artist = artists.find(
          (a) => normalizeTitle(a.name) === normalizeTitle(row.artist),
        );
        if (!artist) {
          const { data, error: err } = await supabase
            .from("artists")
            .upsert({ name: row.artist }, { onConflict: "name" })
            .select("id, name")
            .single();
          if (err) throw new Error(`儲存歌手「${row.artist}」失敗：${err.message}`);
          artist = data as Artist;
        }

        const normalized = normalizeTitle(row.title);
        const { data: songData, error: songErr } = await supabase
          .from("songs")
          .upsert(
            {
              title: row.title,
              normalized_title: normalized,
              primary_artist_id: artist.id,
              collaborators: row.collaborators || null,
            },
            { onConflict: "normalized_title,primary_artist_id" },
          )
          .select("id")
          .single();
        if (songErr) throw new Error(`儲存歌曲「${row.title}」失敗：${songErr.message}`);
        const songId = (songData as { id: number }).id;

        const { error: linkErr } = await supabase
          .from("song_artists")
          .upsert(
            { song_id: songId, artist_id: artist.id, role: "primary", share: 1 },
            { onConflict: "song_id,artist_id", ignoreDuplicates: true },
          );
        if (linkErr) throw new Error(`連結歌曲歌手失敗：${linkErr.message}`);

        entries.push({ week_id: weekId, chart_id: chartId, song_id: songId, position: row.position });
      }

      const { error: deleteErr } = await supabase
        .from("chart_entries")
        .delete()
        .eq("week_id", weekId)
        .eq("chart_id", chartId);
      if (deleteErr) throw new Error(`清除舊入榜失敗：${deleteErr.message}`);

      if (entries.length > 0) {
        const { error: insertErr } = await supabase.from("chart_entries").insert(entries);
        if (insertErr) throw new Error(`儲存入榜失敗：${insertErr.message}`);
      }

      const { error: markErr } = await supabase
        .from("week_charts")
        .upsert(
          { week_id: weekId, chart_id: chartId, submitted: true },
          { onConflict: "week_id,chart_id" },
        );
      if (markErr) throw new Error(`標記已交榜失敗：${markErr.message}`);

      await Promise.all([loadBase(), loadWeekCharts(), loadEntries()]);
      setSaved(true);
      setMessage(`已儲存 ${entries.length} 首，聯榜分數已自動更新。`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "儲存失敗，請再試。");
    } finally {
      setBusy(false);
    }
  }

  if (!supabase) {
    return (
      <div className="notice">
        未設定 Supabase 環境變數（<code>NEXT_PUBLIC_SUPABASE_URL</code>／
        <code>NEXT_PUBLIC_SUPABASE_ANON_KEY</code>），管理員頁暫時用唔到。
      </div>
    );
  }

  if (!authReady) return <p className="muted">載入中…</p>;

  if (needsPassword && session) {
    return (
      <section className="admin-card">
        <h2>設定密碼</h2>
        <p className="muted">
          你經邀請／重設連結登入（{session.user.email}），請先設定密碼，之後就可以用電郵加密碼登入管理員介面。
        </p>
        <form onSubmit={handleSetPassword} className="admin-form">
          <label>
            新密碼
            <input
              type="password"
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              autoComplete="new-password"
              required
            />
          </label>
          <label>
            確認新密碼
            <input
              type="password"
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              autoComplete="new-password"
              required
            />
          </label>
          {error && <p className="admin-error">{error}</p>}
          <button type="submit" disabled={busy}>{busy ? "設定中…" : "設定密碼"}</button>
        </form>
      </section>
    );
  }

  if (!session) {
    return (
      <section className="admin-card">
        <h2>管理員登入</h2>
        {(linkError || needsPassword) && (
          <p className="admin-error">
            邀請／重設連結無效或已過期{linkError ? `（${linkError}）` : ""}。
            請喺 Supabase 後台 Authentication → Users 重新寄邀請電郵，
            再撳新連結設定密碼；如果已經設定咗密碼，可以直接喺下面登入。
          </p>
        )}
        <form onSubmit={handleLogin} className="admin-form">
          <label>
            電郵
            <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} required />
          </label>
          <label>
            密碼
            <input
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
            />
          </label>
          {error && <p className="admin-error">{error}</p>}
          <button type="submit" disabled={busy}>{busy ? "登入中…" : "登入"}</button>
        </form>
      </section>
    );
  }

  if (!isAdmin) {
    return (
      <section className="admin-card">
        <h2>冇權限</h2>
        <p>呢個帳戶（{session.user.email}）唔係管理員，唔可以入榜。</p>
        <button type="button" onClick={handleLogout}>登出</button>
      </section>
    );
  }

  const submittedIds = new Set(weekCharts.filter((w) => w.submitted).map((w) => w.chart_id));
  const missingCharts = charts.filter((c) => c.active && !submittedIds.has(c.id));
  const selectedWeek = weeks.find((w) => w.id === weekId);

  return (
    <div>
      <div className="admin-toolbar">
        <span className="muted">已登入：{session.user.email}</span>
        <button type="button" onClick={handleLogout}>登出</button>
      </div>
      {linkError && (
        <p className="admin-error">
          邀請／重設連結有錯誤（{linkError}），如需重設密碼請重新寄邀請電郵。
        </p>
      )}
      {error && <p className="admin-error">{error}</p>}
      {message && (
        <p className="admin-success">
          {message}
          {saved && (
            <>
              {" "}
              <Link href="/">睇本週聯榜 →</Link>
            </>
          )}
        </p>
      )}

      <section className="admin-card">
        <h2>週數</h2>
        <div className="admin-row">
          <label>
            已有週數
            <select
              value={weekId ?? ""}
              onChange={(e) => setWeekId(e.target.value ? Number(e.target.value) : null)}
            >
              <option value="">— 未揀 —</option>
              {weeks.map((w) => (
                <option key={w.id} value={w.id}>{w.year} 年第 {w.week} 週</option>
              ))}
            </select>
          </label>
          <label>
            年份
            <input type="number" value={newYear} onChange={(e) => setNewYear(Number(e.target.value))} />
          </label>
          <label>
            週數
            <input
              type="number" min={1} max={53} value={newWeek}
              onChange={(e) => setNewWeek(Number(e.target.value))}
            />
          </label>
          <button type="button" onClick={createOrSelectWeek} disabled={busy}>
            建立／揀呢週
          </button>
        </div>
      </section>

      <section className="admin-card">
        <h2>會員榜{selectedWeek ? `（${selectedWeek.year} 年第 ${selectedWeek.week} 週交榜狀態）` : ""}</h2>
        <div className="admin-row">
          <label>
            新會員榜名稱
            <input value={newChartName} onChange={(e) => setNewChartName(e.target.value)} />
          </label>
          <label>
            類別
            <select
              value={newChartKind}
              onChange={(e) => setNewChartKind(e.target.value as "regular" | "rotating")}
            >
              <option value="regular">常規榜</option>
              <option value="rotating">輪流榜</option>
            </select>
          </label>
          <button type="button" onClick={addChart} disabled={busy}>新增會員榜</button>
        </div>
        {charts.length === 0 ? (
          <p className="muted">未有會員榜，先新增。</p>
        ) : (
          <ul className="admin-chart-list">
            {charts.map((chart) => {
              const submitted = submittedIds.has(chart.id);
              return (
                <li key={chart.id}>
                  <span>
                    {chart.name}
                    <span className="muted">
                      （{chart.kind === "rotating" ? "輪流榜" : "常規榜"}
                      {chart.active ? "" : "・已停用"}）
                    </span>
                  </span>
                  <span className={submitted ? "admin-submitted" : "admin-missing"}>
                    {weekId === null ? "未揀週數" : submitted ? "已交" : "欠交／未標記"}
                  </span>
                  <button
                    type="button"
                    disabled={busy || weekId === null}
                    onClick={() => toggleSubmitted(chart, !submitted)}
                  >
                    {submitted ? "標記欠交" : "標記已交"}
                  </button>
                  <button type="button" onClick={() => setChartId(chart.id)}>入榜</button>
                </li>
              );
            })}
          </ul>
        )}
        {weekId !== null && (
          <p className="muted">
            欠交／未標記（{missingCharts.length}）：
            {missingCharts.length ? missingCharts.map((c) => c.name).join("、") : "冇，全部交齊"}
          </p>
        )}
      </section>


      <ForumImport
        supabase={supabase}
        charts={charts}
        artists={artists}
        songs={songs}
        defaultYear={selectedWeek?.year ?? now.getFullYear()}
        defaultWeek={selectedWeek ? Math.min(53, selectedWeek.week + 1) : 1}
        onImported={async () => { await Promise.all([loadBase(), loadWeekCharts()]); }}
      />

      <section className="admin-card">
        <h2>歌手分類</h2>
        <div className="admin-row">
          <label>歌手
            <select value={typeArtistId ?? ""} onChange={(e) => {
              const id = e.target.value ? Number(e.target.value) : null;
              setTypeArtistId(id);
              const a = artists.find((x) => x.id === id);
              setTypeValue(a?.artist_type ?? "unknown");
            }}>
              <option value="">— 揀歌手 —</option>
              {artists.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
            </select>
          </label>
          <label>分類
            <select value={typeValue} onChange={(e) => setTypeValue(e.target.value)}>
              <option value="male">男歌手</option>
              <option value="female">女歌手</option>
              <option value="group">組合</option>
              <option value="mixed">合作</option>
              <option value="unknown">未分類</option>
            </select>
          </label>
          <button type="button" onClick={saveArtistType} disabled={busy || typeArtistId === null}>儲存分類</button>
        </div>
        <p className="muted">未分類歌手：{artists.filter((a) => !a.artist_type || a.artist_type === "unknown").map((a) => a.name).join("、") || "冇"}</p>
      </section>

      <section className="admin-card">
        <h2>入榜編輯</h2>
        <div className="admin-row">
          <label>
            會員榜
            <select
              value={chartId ?? ""}
              onChange={(e) => setChartId(e.target.value ? Number(e.target.value) : null)}
            >
              <option value="">— 揀會員榜 —</option>
              {charts.map((c) => (
                <option key={c.id} value={c.id}>{c.name}</option>
              ))}
            </select>
          </label>
        </div>
        <p className="muted">
          逐位填歌名、主唱歌手同合唱歌手（可選；頭 10 位計 12–3 分，11–20 位記錄但唔計分）。
          已有歌曲會自動配對，冇就新建。儲存會取代呢個榜今週嘅入榜。
        </p>
        <datalist id="song-titles">
          {[...new Set(songs.map((s) => s.title))].map((title) => (
            <option key={title} value={title} />
          ))}
        </datalist>
        <datalist id="artist-names">
          {artists.map((a) => (
            <option key={a.id} value={a.name} />
          ))}
        </datalist>
        <table className="chart admin-entries">
          <thead>
            <tr><th className="num">名次</th><th>歌名</th><th>主唱歌手</th><th>合唱歌手（可選）</th><th className="num">分數</th></tr>
          </thead>
          <tbody>
            {rows.map((row, i) => (
              <tr key={i}>
                <td className="num">{i + 1}</td>
                <td>
                  <input
                    list="song-titles" value={row.title} placeholder="歌名"
                    onChange={(e) => updateRow(i, "title", e.target.value)}
                  />
                </td>
                <td>
                  <input
                    list="artist-names" value={row.artist} placeholder="主唱歌手"
                    onChange={(e) => updateRow(i, "artist", e.target.value)}
                  />
                </td>
                <td>
                  <input
                    value={row.collaborators} placeholder="合唱歌手"
                    onChange={(e) => updateRow(i, "collaborators", e.target.value)}
                  />
                </td>
                <td className="num">{i < 10 ? 12 - i : 0}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <div className="admin-row">
          <button
            type="button" onClick={saveEntries}
            disabled={busy || weekId === null || chartId === null}
          >
            {busy ? "儲存中…" : "儲存入榜"}
          </button>
          <Link href="/">睇本週聯榜 →</Link>
        </div>
      </section>
    </div>
  );
}
