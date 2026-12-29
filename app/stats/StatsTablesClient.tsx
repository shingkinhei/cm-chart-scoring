"use client";

import Link from "next/link";
import { useMemo } from "react";
import type { OwnerStatsRow, StatsSongRow } from "@/lib/supabase";
import {
  SortTh,
  compareNullableNumber,
  compareNullableText,
  useTableSort,
} from "@/app/components/TableSort";

type SongStatsSortKey =
  | "title"
  | "artist"
  | "collaborators"
  | "totalPoints"
  | "champions"
  | "weeksCharted"
  | "peak"
  | "chartCount";

export function SortableSongStatsTable({
  rows,
  peakLabel,
}: {
  rows: StatsSongRow[];
  peakLabel: string;
}) {
  const { sortKey, sortDir, toggleSort } = useTableSort<SongStatsSortKey>("totalPoints", "desc");

  const sorted = useMemo(() => {
    return [...rows].sort((a, b) => {
      let cmp = 0;
      switch (sortKey) {
        case "title":
          cmp = compareNullableText(a.title, b.title, sortDir);
          break;
        case "artist":
          cmp = compareNullableText(a.artist, b.artist, sortDir);
          break;
        case "collaborators":
          cmp = compareNullableText(a.collaborators, b.collaborators, sortDir);
          break;
        case "champions":
          cmp = compareNullableNumber(a.champions, b.champions, sortDir);
          break;
        case "weeksCharted":
          cmp = compareNullableNumber(a.weeksCharted, b.weeksCharted, sortDir);
          break;
        case "peak":
          cmp = compareNullableNumber(a.peak, b.peak, sortDir);
          break;
        case "chartCount":
          cmp = compareNullableNumber(a.chartCount, b.chartCount, sortDir);
          break;
        case "totalPoints":
        default:
          cmp = compareNullableNumber(a.totalPoints, b.totalPoints, sortDir);
          break;
      }
      return cmp || b.totalPoints - a.totalPoints || compareNullableText(a.title, b.title, "asc");
    });
  }, [rows, sortKey, sortDir]);

  return (
    <div className="table-wrap">
      <table className="chart">
        <thead>
          <tr>
            <th className="num">名次</th>
            <SortTh label="歌曲" colKey="title" sortKey={sortKey} sortDir={sortDir} onSort={toggleSort} defaultDir="asc" />
            <SortTh label="主唱" colKey="artist" sortKey={sortKey} sortDir={sortDir} onSort={toggleSort} defaultDir="asc" />
            <SortTh label="合唱歌手" colKey="collaborators" sortKey={sortKey} sortDir={sortDir} onSort={toggleSort} defaultDir="asc" className="hide-sm" />
            <SortTh label="總分" colKey="totalPoints" sortKey={sortKey} sortDir={sortDir} onSort={toggleSort} defaultDir="desc" align="right" />
            <SortTh label="冠軍週數" colKey="champions" sortKey={sortKey} sortDir={sortDir} onSort={toggleSort} defaultDir="desc" align="right" />
            <SortTh label="上榜週數" colKey="weeksCharted" sortKey={sortKey} sortDir={sortDir} onSort={toggleSort} defaultDir="desc" align="right" className="hide-sm" />
            <SortTh label={peakLabel} colKey="peak" sortKey={sortKey} sortDir={sortDir} onSort={toggleSort} defaultDir="asc" align="right" className="hide-sm" />
            <SortTh label="入榜榜數" colKey="chartCount" sortKey={sortKey} sortDir={sortDir} onSort={toggleSort} defaultDir="desc" align="right" className="hide-sm" />
          </tr>
        </thead>
        <tbody>
          {sorted.map((row, i) => (
            <tr key={row.songId} className={i === 0 ? "champion top10" : i < 10 ? "top10" : ""}>
              <td className="num rank">{i + 1}</td>
              <td className="song-title"><Link href={`/songs/${row.songId}`}>{row.title}</Link></td>
              <td>{row.artistId ? <Link href={`/artists/${row.artistId}`}>{row.artist}</Link> : row.artist}</td>
              <td className="hide-sm">{row.collaborators ?? "—"}</td>
              <td className="num">{row.totalPoints}</td>
              <td className="num">{row.champions}</td>
              <td className="num hide-sm">{row.weeksCharted}</td>
              <td className="num hide-sm">{row.peak ?? "—"}</td>
              <td className="num hide-sm">{row.chartCount}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

type OwnerSortKey =
  | "owner"
  | "chartCount"
  | "submittedWeeks"
  | "submissionRate"
  | "entries"
  | "distinctSongs"
  | "championSongs"
  | "jointTop10Rate"
  | "jointChampionRate";

const pct = (v: number | null) => (v === null ? "—" : `${Math.round(v * 100)}%`);

export function SortableOwnerTable({ rows }: { rows: OwnerStatsRow[] }) {
  const { sortKey, sortDir, toggleSort } = useTableSort<OwnerSortKey>("submissionRate", "desc");

  const sorted = useMemo(() => {
    return [...rows].sort((a, b) => {
      let cmp = 0;
      switch (sortKey) {
        case "owner":
          cmp = compareNullableText(a.owner, b.owner, sortDir);
          break;
        case "chartCount":
          cmp = compareNullableNumber(a.chartCount, b.chartCount, sortDir);
          break;
        case "submittedWeeks":
          cmp = compareNullableNumber(a.submittedWeeks, b.submittedWeeks, sortDir);
          break;
        case "entries":
          cmp = compareNullableNumber(a.entries, b.entries, sortDir);
          break;
        case "distinctSongs":
          cmp = compareNullableNumber(a.distinctSongs, b.distinctSongs, sortDir);
          break;
        case "championSongs":
          cmp = compareNullableNumber(a.championSongs, b.championSongs, sortDir);
          break;
        case "jointTop10Rate":
          cmp = compareNullableNumber(a.jointTop10Rate, b.jointTop10Rate, sortDir);
          break;
        case "jointChampionRate":
          cmp = compareNullableNumber(a.jointChampionRate, b.jointChampionRate, sortDir);
          break;
        case "submissionRate":
        default:
          cmp = compareNullableNumber(a.submissionRate, b.submissionRate, sortDir);
          break;
      }
      return cmp || compareNullableText(a.owner, b.owner, "asc");
    });
  }, [rows, sortKey, sortDir]);

  return (
    <div className="table-wrap">
      <table className="chart">
        <thead>
          <tr>
            <SortTh label="榜主" colKey="owner" sortKey={sortKey} sortDir={sortDir} onSort={toggleSort} defaultDir="asc" />
            <SortTh label="榜數" colKey="chartCount" sortKey={sortKey} sortDir={sortDir} onSort={toggleSort} defaultDir="desc" align="right" className="hide-sm" />
            <SortTh label="已交／欠交" colKey="submittedWeeks" sortKey={sortKey} sortDir={sortDir} onSort={toggleSort} defaultDir="desc" align="right" />
            <SortTh label="交榜率" colKey="submissionRate" sortKey={sortKey} sortDir={sortDir} onSort={toggleSort} defaultDir="desc" align="right" />
            <SortTh label="名次總數" colKey="entries" sortKey={sortKey} sortDir={sortDir} onSort={toggleSort} defaultDir="desc" align="right" className="hide-sm" />
            <SortTh label="歌曲／歌手" colKey="distinctSongs" sortKey={sortKey} sortDir={sortDir} onSort={toggleSort} defaultDir="desc" align="right" className="hide-sm" />
            <SortTh label="冠軍歌／歌手" colKey="championSongs" sortKey={sortKey} sortDir={sortDir} onSort={toggleSort} defaultDir="desc" align="right" />
            <SortTh label="冠軍入聯榜頭十" colKey="jointTop10Rate" sortKey={sortKey} sortDir={sortDir} onSort={toggleSort} defaultDir="desc" align="right" />
            <SortTh label="冠軍即聯榜冠軍" colKey="jointChampionRate" sortKey={sortKey} sortDir={sortDir} onSort={toggleSort} defaultDir="desc" align="right" className="hide-sm" />
            <th className="hide-sm">口味：最愛歌手</th>
          </tr>
        </thead>
        <tbody>
          {sorted.map((o) => (
            <tr key={o.owner}>
              <td className="song-title">
                {o.owner}
                <span className="muted">（{o.charts.map((c) => c.name).join("、")}）</span>
              </td>
              <td className="num hide-sm">{o.chartCount}</td>
              <td className="num">{o.submittedWeeks}／{o.missingWeeks}</td>
              <td className="num">{pct(o.submissionRate)}</td>
              <td className="num hide-sm">{o.entries}</td>
              <td className="num hide-sm">{o.distinctSongs}／{o.distinctArtists}</td>
              <td className="num">{o.championSongs}／{o.championArtists}</td>
              <td className="num">
                {pct(o.jointTop10Rate)}
                <span className="muted">（{o.jointTop10Count}／{o.championWeeks}）</span>
              </td>
              <td className="num hide-sm">
                {pct(o.jointChampionRate)}
                <span className="muted">（{o.jointChampionCount}／{o.championWeeks}）</span>
              </td>
              <td className="hide-sm">
                {o.topArtists.length
                  ? o.topArtists.slice(0, 3).map((a) => `${a.name}（${a.points}）`).join("、")
                  : "—"}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
