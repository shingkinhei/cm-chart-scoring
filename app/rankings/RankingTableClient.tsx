"use client";

import Link from "next/link";
import { useMemo } from "react";
import type { RankingRow } from "@/lib/supabase";
import MovementBadge from "@/app/components/MovementBadge";
import {
  SortTh,
  compareNullableNumber,
  compareNullableText,
  useTableSort,
} from "@/app/components/TableSort";

type RankingSortKey =
  | "rank"
  | "delta"
  | "prevRank"
  | "title"
  | "artist"
  | "collaborators"
  | "weeksOnChart"
  | "chartCount"
  | "champions"
  | "totalPoints";

export default function RankingTableClient({
  rows,
  maxPoints,
}: {
  rows: RankingRow[];
  maxPoints: number;
}) {
  const { sortKey, sortDir, toggleSort } = useTableSort<RankingSortKey>("rank", "asc");

  const sorted = useMemo(() => {
    const moveVal = (r: RankingRow): number | null => {
      if (r.isNew) return 999;
      if (r.isReentry) return 500;
      return typeof r.delta === "number" ? r.delta : null;
    };

    return [...rows].sort((a, b) => {
      let cmp = 0;
      switch (sortKey) {
        case "delta":
          cmp = compareNullableNumber(moveVal(a), moveVal(b), sortDir);
          break;
        case "prevRank":
          cmp = compareNullableNumber(a.prevRank, b.prevRank, sortDir);
          break;
        case "title":
          cmp = compareNullableText(a.title, b.title, sortDir);
          break;
        case "artist":
          cmp = compareNullableText(a.artist, b.artist, sortDir);
          break;
        case "collaborators":
          cmp = compareNullableText(a.collaborators, b.collaborators, sortDir);
          break;
        case "weeksOnChart":
          cmp = compareNullableNumber(a.weeksOnChart ?? 1, b.weeksOnChart ?? 1, sortDir);
          break;
        case "chartCount":
          cmp = compareNullableNumber(a.chartCount, b.chartCount, sortDir);
          break;
        case "champions":
          cmp =
            compareNullableNumber(a.champions, b.champions, sortDir) ||
            compareNullableNumber(a.runnersUp, b.runnersUp, sortDir) ||
            compareNullableNumber(a.thirds, b.thirds, sortDir);
          break;
        case "totalPoints":
          cmp = compareNullableNumber(a.totalPoints, b.totalPoints, sortDir);
          break;
        case "rank":
        default:
          cmp = compareNullableNumber(a.rank, b.rank, sortDir);
          break;
      }
      return cmp || a.rank - b.rank;
    });
  }, [rows, sortKey, sortDir]);

  const isDefaultOrder = sortKey === "rank" && sortDir === "asc";

  return (
    <div className="table-wrap">
      <table className="chart">
        <thead>
          <tr>
            <SortTh label="名次" colKey="rank" sortKey={sortKey} sortDir={sortDir} onSort={toggleSort} defaultDir="asc" align="right" />
            <SortTh label="走勢" colKey="delta" sortKey={sortKey} sortDir={sortDir} onSort={toggleSort} defaultDir="desc" />
            <SortTh label="上週" colKey="prevRank" sortKey={sortKey} sortDir={sortDir} onSort={toggleSort} defaultDir="asc" align="right" className="hide-sm" />
            <SortTh label="歌曲" colKey="title" sortKey={sortKey} sortDir={sortDir} onSort={toggleSort} defaultDir="asc" />
            <SortTh label="主唱" colKey="artist" sortKey={sortKey} sortDir={sortDir} onSort={toggleSort} defaultDir="asc" />
            <SortTh label="合唱歌手" colKey="collaborators" sortKey={sortKey} sortDir={sortDir} onSort={toggleSort} defaultDir="asc" className="hide-sm" />
            <SortTh label="週數 / 最高" colKey="weeksOnChart" sortKey={sortKey} sortDir={sortDir} onSort={toggleSort} defaultDir="desc" align="right" className="hide-sm" />
            <SortTh label="榜數" colKey="chartCount" sortKey={sortKey} sortDir={sortDir} onSort={toggleSort} defaultDir="desc" align="right" />
            <SortTh label="冠/亞/季" colKey="champions" sortKey={sortKey} sortDir={sortDir} onSort={toggleSort} defaultDir="desc" align="right" className="hide-sm" />
            <SortTh label="總分" colKey="totalPoints" sortKey={sortKey} sortDir={sortDir} onSort={toggleSort} defaultDir="desc" align="right" />
          </tr>
        </thead>
        <tbody>
          {sorted.map((row) => (
            <tr
              key={`${row.rank}-${row.title}-${row.artist}`}
              className={[
                row.rank === 1 ? "champion top10" : row.rank <= 10 ? "top10" : "",
                isDefaultOrder && row.rank === 10 && rows.length > 10 ? "top10-cutoff" : "",
              ].filter(Boolean).join(" ")}
            >
              <td className="num">
                <span className={`rank-pill ${row.rank === 1 ? "rank-1" : row.rank <= 3 ? "rank-top3" : ""}`}>
                  {row.rank}
                </span>
              </td>
              <td><MovementBadge row={row} /></td>
              <td className="num hide-sm muted">{row.prevRank ? `#${row.prevRank}` : "—"}</td>
              <td className="song-title">
                {row.songId ? <Link href={`/songs/${row.songId}`}>{row.title}</Link> : row.title}
              </td>
              <td>
                {row.artistId ? <Link href={`/artists/${row.artistId}`}>{row.artist}</Link> : row.artist}
              </td>
              <td className="hide-sm muted">{row.collaborators ?? "—"}</td>
              <td className="num hide-sm muted">
                {row.weeksOnChart ?? 1}w / #{row.peakRank ?? row.rank}
              </td>
              <td className="num">{row.chartCount}</td>
              <td className="num hide-sm muted">
                {row.champions} / {row.runnersUp} / {row.thirds}
              </td>
              <td className="num">
                <span className="score-mini-wrap">
                  <span className="score-mini-bar">
                    <span className="score-mini-fill" style={{ width: `${Math.round((row.totalPoints / Math.max(maxPoints, 1)) * 100)}%` }} />
                  </span>
                  <strong>{row.totalPoints}</strong>
                </span>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
