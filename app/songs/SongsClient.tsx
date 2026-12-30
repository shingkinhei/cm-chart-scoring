"use client";
import Link from "next/link";
import { useMemo, useState } from "react";
import { ARTIST_TYPE_LABEL, type SongSummary } from "@/lib/supabase";

export default function SongsClient({ songs, years, artists }: { songs: SongSummary[]; years: number[]; artists: string[] }) {
  const [q, setQ] = useState("");
  const [year, setYear] = useState("");
  const [artist, setArtist] = useState("");
  const [type, setType] = useState("");
  const [sort, setSort] = useState<"points" | "title" | "release">("points");
  const [language, setLanguage] = useState("");
  const [creditPerson, setCreditPerson] = useState("");

  const rows = useMemo(() => {
    const needle = q.trim().toLowerCase();
    const filtered = songs.filter((s) =>
      (!needle || s.title.toLowerCase().includes(needle) || s.artist.toLowerCase().includes(needle) || (s.collaborators ?? "").toLowerCase().includes(needle) || Object.values(s.credits).flat().join(" ").toLowerCase().includes(needle)) &&
      (!creditPerson || Object.values(s.credits).flat().includes(creditPerson)) &&
      (!year || s.releaseYear === Number(year)) &&
      (!language || s.language === language) &&
      (!artist || s.artist === artist) &&
      (!type || s.artistType === type),
    );
    return filtered.sort((a, b) =>
      sort === "title"
        ? a.title.localeCompare(b.title, "zh-Hant")
        : sort === "release"
          ? (b.releaseYear ?? 0) - (a.releaseYear ?? 0) || (b.releaseDate ?? "").localeCompare(a.releaseDate ?? "") || a.title.localeCompare(b.title, "zh-Hant")
          : b.cumulativePoints - a.cumulativePoints || a.title.localeCompare(b.title, "zh-Hant"),
    );
  }, [songs, q, year, artist, type, sort, language, creditPerson]);

  return (
    <>
      <div className="admin-card">
        <div className="admin-row">
          <label>搜尋歌名／歌手／幕後
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="輸入關鍵字" />
          </label>
          <label>推出年份
            <select value={year} onChange={(e) => setYear(e.target.value)}>
              <option value="">全部年份</option>
              {years.map((y) => <option key={y} value={y}>{y}</option>)}
            </select>
          </label>
          <label>歌手
            <select value={artist} onChange={(e) => setArtist(e.target.value)}>
              <option value="">全部歌手</option>
              {artists.map((a) => <option key={a} value={a}>{a}</option>)}
            </select>
          </label>
          <label>分類
            <select value={type} onChange={(e) => setType(e.target.value)}>
              <option value="">全部</option>
              <option value="male">男歌手</option>
              <option value="female">女歌手</option>
              <option value="group">組合</option>
              <option value="mixed">合作</option>
              <option value="unknown">未分類</option>
            </select>
          </label>
          <label>語言
            <select value={language} onChange={(e) => setLanguage(e.target.value)}>
              <option value="">全部語言</option>
              {[...new Set(songs.map((s) => s.language).filter(Boolean))].sort().map((l) => <option key={l} value={l as string}>{l}</option>)}
            </select>
          </label>
          <label>幕後人（詞曲編監）
            <select value={creditPerson} onChange={(e) => setCreditPerson(e.target.value)}>
              <option value="">全部幕後人</option>
              {[...new Set(songs.flatMap((s) => Object.values(s.credits).flat()))].sort((a, b) => a.localeCompare(b, "zh-Hant")).map((n) => <option key={n} value={n}>{n}</option>)}
            </select>
          </label>
          <label>排序
            <select value={sort} onChange={(e) => setSort(e.target.value as "points" | "title" | "release")}>
              <option value="points">累計分數</option>
              <option value="title">歌名</option>
              <option value="release">派台日期</option>
            </select>
          </label>
        </div>
        <p className="muted">共 {rows.length} 首</p>
      </div>
      {rows.length === 0 ? (
        <div className="notice"><p>冇符合篩選嘅歌曲。</p></div>
      ) : (
        <table className="chart">
          <thead><tr>
            <th>歌曲</th><th>主唱</th><th className="hide-sm">合唱歌手</th><th>分類</th>
            <th className="num">累計分</th><th className="num hide-sm">冠軍</th>
            <th className="num hide-sm">上榜週數</th><th className="num">最佳名次</th>
            <th className="num hide-sm">最近一週</th><th className="num hide-sm">推出年份</th><th className="hide-sm">派台日期</th><th>語言</th><th className="hide-sm">作詞</th><th className="hide-sm">作曲</th><th className="hide-sm">編曲</th><th className="hide-sm">監製</th>
          </tr></thead>
          <tbody>
            {rows.map((s) => (
              <tr key={s.id}>
                <td className="song-title"><Link href={`/songs/${s.id}`}>{s.title}</Link></td>
                <td>{s.artist}</td>
                <td className="hide-sm">{s.collaborators ?? "—"}</td>
                <td><span className="tag">{ARTIST_TYPE_LABEL[s.artistType]}</span></td>
                <td className="num">{s.cumulativePoints}</td>
                <td className="num hide-sm">{s.champions}</td>
                <td className="num hide-sm">{s.weeksCharted}</td>
                <td className="num">{s.bestRank ?? "—"}</td>
                <td className="num hide-sm">{s.latestRank ? `${s.latestYear} W${s.latestWeek} · #${s.latestRank}（${s.latestPoints}分）` : "—"}</td>
                <td className="num hide-sm">{s.releaseYear ?? "—"}</td>
                <td className="hide-sm">{s.releaseDate ?? "—"}</td>
                <td>{s.language ?? "—"}</td>
                <td className="hide-sm">{s.credits.lyricist.join(" / ") || "—"}</td>
                <td className="hide-sm">{s.credits.composer.join(" / ") || "—"}</td>
                <td className="hide-sm">{s.credits.arranger.join(" / ") || "—"}</td>
                <td className="hide-sm">{s.credits.producer.join(" / ") || "—"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </>
  );
}
