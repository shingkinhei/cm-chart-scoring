"use client";

import { useMemo, useState } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import {
  extractYearWeek,
  normalizeKey,
  parseForumText,
  parseSingleChart,
  type ParseResult,
} from "@/lib/forum-parse";

type Chart = {
  id: number; name: string; kind: "regular" | "rotating"; active: boolean;
  year: number; form_active_date: string | null; to_active_date: string | null;
};
type Artist = { id: number; name: string };
type Song = {
  id: number;
  title: string;
  normalized_title: string;
  primary_artist_id: number;
  collaborators: string | null;
};

type Props = {
  supabase: SupabaseClient;
  charts: Chart[];
  artists: Artist[];
  songs: Song[];
  defaultYear: number;
  defaultWeek: number;
  onImported: () => Promise<void>;
};

export default function ForumImport({
  supabase,
  charts,
  artists,
  songs,
  defaultYear,
  defaultWeek,
  onImported,
}: Props) {
  const [mode, setMode] = useState<"single" | "weekly">("single");
  const [singleChartName, setSingleChartName] = useState("");
  const [url, setUrl] = useState("");
  const [text, setText] = useState("");
  const [year, setYear] = useState(defaultYear);
  const [week, setWeek] = useState(defaultWeek);
  const [result, setResult] = useState<ParseResult | null>(null);
  const [excluded, setExcluded] = useState<Set<number>>(new Set());
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const artistNameById = useMemo(
    () => new Map(artists.map((a) => [a.id, a.name])),
    [artists],
  );
  const knownSongKeys = useMemo(
    () =>
      new Set(
        songs.map(
          (s) =>
            `${s.normalized_title}|${normalizeKey(artistNameById.get(s.primary_artist_id) ?? "")}`,
        ),
      ),
    [songs, artistNameById],
  );
  const isKnownSong = (title: string, artist: string) =>
    knownSongKeys.has(`${normalizeKey(title)}|${normalizeKey(artist)}`);

  function runParse(source: string) {
    const parsed =
      mode === "single" && singleChartName.trim()
        ? parseSingleChart(source, singleChartName.trim(), {
            knownCharts: charts.map((c) => c.name),
            knownArtists: artists.map((a) => a.name),
          })
        : parseForumText(source, {
            knownCharts: charts.map((c) => c.name),
            knownArtists: artists.map((a) => a.name),
          });
    setResult(parsed);
    setExcluded(new Set());
    const yw = extractYearWeek(source);
    if (yw) {
      setYear(yw.year);
      setWeek(yw.week);
    }
    return parsed;
  }

  async function handleFetch() {
    if (!url.trim()) {
      setError("請先輸入論壇帖連結。");
      return;
    }
    setBusy(true);
    setError(null);
    setMessage(null);
    try {
      const res = await fetch("/api/forum-fetch", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ url: url.trim() }),
      });
      const data = (await res.json()) as {
        title?: string;
        text?: string;
        error?: string;
        code?: string;
      };
      if (!res.ok || !data.text) {
        setError(data.error ?? "抓取失敗，請改為手動貼上帖文內容。");
        return;
      }
      const combined = data.title ? `${data.title}\n\n${data.text}` : data.text;
      setText(combined);
      const parsed = runParse(combined);
      setMessage(
        `已抓取帖文，解析到 ${parsed.charts.length} 個會員榜，請檢查預覽再確認導入。`,
      );
    } catch {
      setError("抓取失敗（網絡錯誤），請改為手動貼上帖文內容。");
    } finally {
      setBusy(false);
    }
  }

  async function ensureArtist(name: string, cache: Map<string, Artist>): Promise<Artist> {
    const key = normalizeKey(name);
    const cached = cache.get(key);
    if (cached) return cached;
    const { data, error: err } = await supabase
      .from("artists")
      .upsert({ name }, { onConflict: "name" })
      .select("id, name")
      .single();
    if (err) throw new Error(`儲存歌手「${name}」失敗：${err.message}`);
    const artist = data as Artist;
    cache.set(key, artist);
    return artist;
  }

  async function handleImport() {
    if (!result || result.charts.length === 0) {
      setError("未有可導入嘅解析結果，請先解析預覽。");
      return;
    }
    if (!Number.isInteger(year) || !Number.isInteger(week) || week < 1 || week > 53) {
      setError("年份／週數唔正確（週數 1–53）。");
      return;
    }
    const included = result.charts.filter((_, i) => !excluded.has(i));
    if (included.length === 0) {
      setError("全部會員榜都剔走咗，冇嘢導入。");
      return;
    }
    setBusy(true);
    setError(null);
    setMessage(null);
    try {
      const { error: yearErr } = await supabase.from("years").upsert(
        { year, starts_on: `${year}-01-01`, ends_on: `${year}-12-31`, label: String(year) },
        { onConflict: "year", ignoreDuplicates: true },
      );
      if (yearErr) throw new Error(`建立年份失敗：${yearErr.message}`);
      const { data: weekData, error: weekErr } = await supabase
        .from("weeks")
        .upsert({ year, week }, { onConflict: "year,week" })
        .select("id")
        .single();
      if (weekErr) throw new Error(`建立週數失敗：${weekErr.message}`);
      const weekId = (weekData as { id: number }).id;

      const artistCache = new Map(artists.map((a) => [normalizeKey(a.name), a]));
      const existingSongByKey = new Map(
        songs.map((s) => [
          `${s.normalized_title}|${normalizeKey(artistNameById.get(s.primary_artist_id) ?? "")}`,
          s,
        ]),
      );
      let entryCount = 0;

      for (const parsedChart of included) {
        // Charts change every year: match by name + the week's year.
        const existingChart = charts.find(
          (c) => c.year === year &&
            normalizeKey(c.name) === normalizeKey(parsedChart.chartName),
        );
        const { data: chartData, error: chartErr } = await supabase
          .from("charts")
          .upsert(
            {
              name: existingChart?.name ?? parsedChart.chartName,
              kind: parsedChart.kind ?? existingChart?.kind ?? "regular",
              year,
              form_active_date: existingChart?.form_active_date ?? `${year}-01-01`,
              to_active_date: existingChart?.to_active_date ?? `${year}-12-31`,
            },
            { onConflict: "name,year" },
          )
          .select("id")
          .single();
        if (chartErr) {
          throw new Error(`儲存會員榜「${parsedChart.chartName}」失敗：${chartErr.message}`);
        }
        const chartId = (chartData as { id: number }).id;

        const entries: { week_id: number; chart_id: number; song_id: number; position: number }[] = [];
        for (const entry of parsedChart.entries) {
          const artist = await ensureArtist(entry.artist, artistCache);
          const key = `${normalizeKey(entry.title)}|${normalizeKey(entry.artist)}`;
          const existingSong = existingSongByKey.get(key);
          const { data: songData, error: songErr } = await supabase
            .from("songs")
            .upsert(
              {
                title: entry.title,
                normalized_title: normalizeKey(entry.title),
                primary_artist_id: artist.id,
                // Keep existing collaborators when the forum text has none.
                collaborators: entry.collaborators ?? existingSong?.collaborators ?? null,
              },
              { onConflict: "normalized_title,primary_artist_id" },
            )
            .select("id")
            .single();
          if (songErr) throw new Error(`儲存歌曲「${entry.title}」失敗：${songErr.message}`);
          const songId = (songData as { id: number }).id;
          const { error: linkErr } = await supabase
            .from("song_artists")
            .upsert(
              { song_id: songId, artist_id: artist.id, role: "primary", share: 1 },
              { onConflict: "song_id,artist_id", ignoreDuplicates: true },
            );
          if (linkErr) throw new Error(`連結歌曲歌手失敗：${linkErr.message}`);
          entries.push({ week_id: weekId, chart_id: chartId, song_id: songId, position: entry.position });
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
        entryCount += entries.length;
      }

      // Charts named on the 欠交榜 line: record as not submitted.
      for (const missingName of result.missingCharts) {
        if (included.some((c) => normalizeKey(c.chartName) === normalizeKey(missingName))) continue;
        const existingChart = charts.find(
          (c) => c.year === year &&
            normalizeKey(c.name) === normalizeKey(missingName),
        );
        const { data: chartData, error: chartErr } = await supabase
          .from("charts")
          .upsert(
            {
              name: existingChart?.name ?? missingName,
              kind: existingChart?.kind ?? "regular",
              year,
              form_active_date: existingChart?.form_active_date ?? `${year}-01-01`,
              to_active_date: existingChart?.to_active_date ?? `${year}-12-31`,
            },
            { onConflict: "name,year" },
          )
          .select("id")
          .single();
        if (chartErr) continue;
        await supabase.from("week_charts").upsert(
          { week_id: weekId, chart_id: (chartData as { id: number }).id, submitted: false },
          { onConflict: "week_id,chart_id" },
        );
      }

      await onImported();
      setMessage(
        `已導入 ${year} 年第 ${week} 週：${included.length} 個會員榜、${entryCount} 條名次` +
          (result.missingCharts.length ? `，欠交 ${result.missingCharts.length} 個榜已標記` : "") +
          "。聯榜分數已自動更新。",
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "導入失敗，請再試。");
    } finally {
      setBusy(false);
    }
  }

  const totalEntries = result?.charts.reduce((sum, c) => sum + c.entries.length, 0) ?? 0;
  const newSongCount =
    result?.charts.reduce(
      (sum, c) => sum + c.entries.filter((e) => !isKnownSong(e.title, e.artist)).length,
      0,
    ) ?? 0;

  return (
    <section className="admin-card">
      <h2>論壇導入</h2>
      <p className="muted">
        成員榜喺論壇 fid=28 發佈區各成員帖。揀「單一成員榜」貼上該榜今週一樓嘅內容，
        或者「整週多榜」貼上多個榜一次過導入；亦可輸入帖連結嘗試自動抓取。
        論壇有 Cloudflare 防護，自動抓取好可能被擋，咁就手動複製貼上。
        解析後先預覽，確認先導入；導入會取代該週該榜嘅舊名次。
      </p>
      <div className="admin-row">
        <label>
          模式
          <select value={mode} onChange={(e) => setMode(e.target.value as "single" | "weekly")}>
            <option value="single">單一成員榜（fid=28 單帖）</option>
            <option value="weekly">整週多榜</option>
          </select>
        </label>
        {mode === "single" && (
          <label>
            會員榜
            <input
              list="forum-chart-names"
              value={singleChartName}
              onChange={(e) => setSingleChartName(e.target.value)}
              placeholder="揀或輸入榜名"
            />
            <datalist id="forum-chart-names">
              {[...new Set(charts.map((c) => c.name))].map((name) => (
                <option key={name} value={name} />
              ))}
            </datalist>
          </label>
        )}
      </div>
      <div className="admin-row">
        <label style={{ flex: 1, minWidth: 260 }}>
          論壇帖連結
          <input
            value={url}
            onChange={(e) => setUrl(e.target.value)}
            placeholder="https://www.cmusichart.com/discuz/viewthread.php?tid=…"
          />
        </label>
        <button type="button" onClick={handleFetch} disabled={busy}>
          {busy ? "處理中…" : "抓取帖文"}
        </button>
      </div>
      <label className="forum-textarea-label">
        帖文內容（各會員榜名次）
        <textarea
          className="forum-textarea"
          value={text}
          onChange={(e) => setText(e.target.value)}
          rows={10}
          placeholder={mode === "single" ? "SSN Chart 2026 WEEK 53\n1 歌名 — 歌手\n2 歌名 — 歌手\n…" : "Daabinlo's Music Chart Week 53\n1 歌名 — 歌手\n…\n\nSSN Chart Week 53\n1 歌名 — 歌手\n…"}
        />
      </label>
      <div className="admin-row">
        <label>
          年份
          <input type="number" value={year} onChange={(e) => setYear(Number(e.target.value))} />
        </label>
        <label>
          週數
          <input
            type="number" min={1} max={53} value={week}
            onChange={(e) => setWeek(Number(e.target.value))}
          />
        </label>
        <button
          type="button"
          disabled={busy || !text.trim() || (mode === "single" && !singleChartName.trim())}
          onClick={() => {
            setError(null);
            setMessage(null);
            runParse(text);
          }}
        >
          解析預覽
        </button>
        <button type="button" disabled={busy || !result} onClick={handleImport}>
          {busy ? "導入中…" : "確認導入"}
        </button>
      </div>
      {error && <p className="admin-error">{error}</p>}
      {message && <p className="admin-success">{message}</p>}

      {result && (
        <div>
          <p className="muted">
            解析到 {result.charts.length} 個會員榜、{totalEntries} 條名次
            {newSongCount > 0 ? `，其中 ${newSongCount} 條係新歌曲（導入時新建）` : ""}
            {result.missingCharts.length > 0
              ? `；欠交：${result.missingCharts.join("、")}`
              : ""}
            。
          </p>
          {result.warnings.length > 0 && (
            <ul className="forum-warnings">
              {result.warnings.map((w, i) => (
                <li key={i}>{w}</li>
              ))}
            </ul>
          )}
          {result.charts.map((chart, chartIndex) => (
            <div key={chartIndex} className="forum-preview-chart">
              <label className="forum-preview-heading">
                <input
                  type="checkbox"
                  checked={!excluded.has(chartIndex)}
                  onChange={(e) =>
                    setExcluded((prev) => {
                      const next = new Set(prev);
                      if (e.target.checked) next.delete(chartIndex);
                      else next.add(chartIndex);
                      return next;
                    })
                  }
                />
                <strong>{chart.chartName}</strong>
                <span className="muted">
                  （{chart.kind === "rotating" ? "輪流榜" : "常規榜"}・{chart.entries.length} 首
                  {chart.matchedKnownChart ? "" : "・新榜"}）
                </span>
              </label>
              <table className="chart">
                <thead>
                  <tr>
                    <th className="num">名次</th><th>歌名</th><th>主唱</th>
                    <th>合唱</th><th>狀態</th>
                  </tr>
                </thead>
                <tbody>
                  {chart.entries.map((entry) => {
                    const known = isKnownSong(entry.title, entry.artist);
                    return (
                      <tr key={entry.position} className={known ? undefined : "forum-new-song"}>
                        <td className="num">{entry.position}</td>
                        <td>{entry.title}</td>
                        <td>{entry.artist}</td>
                        <td>{entry.collaborators ?? "—"}</td>
                        <td>{known ? "已有" : <span className="tag">新歌</span>}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          ))}
          {result.unparsedLines.length > 0 && (
            <details>
              <summary className="muted">
                未解析行（{result.unparsedLines.length}）— 標題／說明文字會喺呢度
              </summary>
              <pre className="forum-unparsed">{result.unparsedLines.join("\n")}</pre>
            </details>
          )}
        </div>
      )}
    </section>
  );
}
