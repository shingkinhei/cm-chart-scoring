"use client";

import Link from "next/link";
import { useMemo } from "react";
import { formatPoints, type ArtistMappedSong } from "@/lib/supabase";
import {
  SortTh,
  compareNullableNumber,
  compareNullableText,
  useTableSort,
} from "@/app/components/TableSort";

type SortKey =
  | "title"
  | "year"
  | "role"
  | "partner"
  | "releaseDate"
  | "bestRank"
  | "weeksCharted"
  | "creditedPoints";

export default function ArtistSongsTable({ songs }: { songs: ArtistMappedSong[] }) {
  const { sortKey, sortDir, toggleSort } = useTableSort<SortKey>("creditedPoints", "desc");

  const sorted = useMemo(() => {
    const yearOf = (s: ArtistMappedSong) =>
      s.releaseYear ?? (s.chartedYears.length ? s.chartedYears[0] : null);
    const partnerOf = (s: ArtistMappedSong) =>
      s.role === "lead" ? (s.collaborators ?? "") : s.leadArtist;

    return [...songs].sort((a, b) => {
      let cmp = 0;
      switch (sortKey) {
        case "title":
          cmp = compareNullableText(a.title, b.title, sortDir);
          break;
        case "year":
          cmp = compareNullableNumber(yearOf(a), yearOf(b), sortDir);
          break;
        case "role":
          cmp = compareNullableNumber(a.role === "lead" ? 0 : 1, b.role === "lead" ? 0 : 1, sortDir);
          break;
        case "partner":
          cmp = compareNullableText(partnerOf(a), partnerOf(b), sortDir);
          break;
        case "releaseDate":
          cmp = compareNullableText(a.releaseDate, b.releaseDate, sortDir);
          break;
        case "bestRank":
          cmp = compareNullableNumber(a.bestRank, b.bestRank, sortDir);
          break;
        case "weeksCharted":
          cmp = compareNullableNumber(a.weeksCharted || null, b.weeksCharted || null, sortDir);
          break;
        case "creditedPoints":
        default:
          cmp = compareNullableNumber(a.creditedPoints, b.creditedPoints, sortDir);
          break;
      }
      return cmp || b.creditedPoints - a.creditedPoints || compareNullableText(a.title, b.title, "asc");
    });
  }, [songs, sortKey, sortDir]);

  return (
    <div className="table-wrap">
      <table className="chart">
        <thead>
          <tr>
            <SortTh label="歌曲" colKey="title" sortKey={sortKey} sortDir={sortDir} onSort={toggleSort} defaultDir="asc" />
            <SortTh label="年份" colKey="year" sortKey={sortKey} sortDir={sortDir} onSort={toggleSort} defaultDir="desc" align="right" />
            <SortTh label="角色" colKey="role" sortKey={sortKey} sortDir={sortDir} onSort={toggleSort} defaultDir="asc" />
            <SortTh label="主唱／合唱" colKey="partner" sortKey={sortKey} sortDir={sortDir} onSort={toggleSort} defaultDir="asc" className="hide-sm" />
            <SortTh label="派台日期" colKey="releaseDate" sortKey={sortKey} sortDir={sortDir} onSort={toggleSort} defaultDir="desc" className="hide-sm" />
            <SortTh label="聯榜最高" colKey="bestRank" sortKey={sortKey} sortDir={sortDir} onSort={toggleSort} defaultDir="asc" align="right" />
            <SortTh label="上榜週數" colKey="weeksCharted" sortKey={sortKey} sortDir={sortDir} onSort={toggleSort} defaultDir="desc" align="right" className="hide-sm" />
            <SortTh label="計入分數" colKey="creditedPoints" sortKey={sortKey} sortDir={sortDir} onSort={toggleSort} defaultDir="desc" align="right" />
          </tr>
        </thead>
        <tbody>
          {sorted.map((s) => (
            <tr key={`${s.role}-${s.id}`} className={s.bestRank === 1 ? "champion" : ""}>
              <td className="song-title">
                <Link href={`/songs/${s.id}`}>{s.title}</Link>
              </td>
              <td className="num">
                {s.releaseYear ?? (s.chartedYears.length ? s.chartedYears.join("／") : "—")}
              </td>
              <td>
                <span className="tag">{s.role === "lead" ? "主唱" : "合唱"}</span>
              </td>
              <td className="hide-sm">
                {s.role === "lead"
                  ? (s.collaborators ? `合唱：${s.collaborators}` : "—")
                  : `主唱：${s.leadArtist}`}
              </td>
              <td className="hide-sm">{s.releaseDate ?? "—"}</td>
              <td className="num">{s.bestRank ?? "—"}</td>
              <td className="num hide-sm">{s.weeksCharted || "—"}</td>
              <td className="num">
                {formatPoints(s.creditedPoints)}
                {s.role === "featured" && s.totalPoints > 0 && (
                  <span className="muted">（歌曲 {formatPoints(s.totalPoints)}）</span>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
