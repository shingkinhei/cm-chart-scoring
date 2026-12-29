"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { ARTIST_TYPE_LABEL, formatPoints, type ArtistSummary, type ArtistType } from "@/lib/supabase";

const TYPE_OPTIONS: { value: ArtistType | "all"; label: string }[] = [
  { value: "all", label: "全部" },
  { value: "male", label: "男歌手" },
  { value: "female", label: "女歌手" },
  { value: "group", label: "組合" },
  { value: "mixed", label: "合作" },
  { value: "unknown", label: "未分類" },
];

export default function ArtistsClient({ artists }: { artists: ArtistSummary[] }) {
  const [type, setType] = useState<ArtistType | "all">("all");
  const [debutYear, setDebutYear] = useState<string>("all");
  const [query, setQuery] = useState("");

  const debutYears = useMemo(
    () =>
      [...new Set(artists.map((a) => a.debutYear).filter((y): y is number => y !== null))].sort(
        (a, b) => b - a,
      ),
    [artists],
  );

  const filtered = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return artists.filter(
      (a) =>
        (type === "all" || a.artistType === type) &&
        (debutYear === "all" ||
          (debutYear === "none" ? a.debutYear === null : a.debutYear === Number(debutYear))) &&
        (!needle || a.name.toLowerCase().includes(needle)),
    );
  }, [artists, type, debutYear, query]);

  return (
    <>
      <div className="admin-row">
        <label>
          分類
          <select value={type} onChange={(e) => setType(e.target.value as ArtistType | "all")}>
            {TYPE_OPTIONS.map((o) => (
              <option key={o.value} value={o.value}>
                {o.label}
                {o.value !== "all"
                  ? `（${artists.filter((a) => a.artistType === o.value).length}）`
                  : `（${artists.length}）`}
              </option>
            ))}
          </select>
        </label>
        <label>
          出道年份
          <select value={debutYear} onChange={(e) => setDebutYear(e.target.value)}>
            <option value="all">全部年份</option>
            {debutYears.map((y) => (
              <option key={y} value={y}>{y} 年</option>
            ))}
            <option value="none">未填寫</option>
          </select>
        </label>
        <label>
          搜尋歌手
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="歌手名"
          />
        </label>
        <span className="muted">顯示 {filtered.length} 位歌手</span>
      </div>
      {filtered.length === 0 ? (
        <div className="notice"><p>冇符合嘅歌手。</p></div>
      ) : (
        <div className="table-wrap">
          <table className="chart">
            <thead>
              <tr>
                <th>歌手</th>
                <th>分類</th>
                <th className="num hide-sm">出道年份</th>
                <th className="num">主唱歌曲</th>
                <th className="num">合唱歌曲</th>
                <th className="num">歌曲總數</th>
                <th className="num hide-sm">聯榜最高名次</th>
                <th className="num hide-sm">主唱分</th>
                <th className="num hide-sm">合唱分（半分）</th>
                <th className="num">累積分數</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((a) => (
                <tr key={a.id}>
                  <td className="song-title">
                    <Link href={`/artists/${a.id}`}>{a.name}</Link>
                  </td>
                  <td><span className="tag">{ARTIST_TYPE_LABEL[a.artistType]}</span></td>
                  <td className="num hide-sm muted">{a.debutYear ?? "—"}</td>
                  <td className="num">{a.leadCount}</td>
                  <td className="num">{a.featuredCount}</td>
                  <td className="num">{a.songCount}</td>
                  <td className="num hide-sm">{a.bestRank ?? "—"}</td>
                  <td className="num hide-sm">{formatPoints(a.leadPoints)}</td>
                  <td className="num hide-sm">{formatPoints(a.featuredPoints)}</td>
                  <td className="num">{formatPoints(a.totalPoints)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}
