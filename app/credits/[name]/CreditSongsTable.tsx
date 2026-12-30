"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { formatPoints, type CreditDetailSong, type CreditRole } from "@/lib/supabase";
import {
  SortTh,
  compareNullableNumber,
  compareNullableText,
  useTableSort,
} from "@/app/components/TableSort";

const ROLE_LABEL: Record<CreditRole, string> = {
  lyricist: "填詞",
  composer: "作曲",
  arranger: "編曲",
  producer: "監製",
};

type DetailSortKey = "title" | "year" | "artist" | "bestRank" | "weeksCharted" | "champions" | "points";

export default function CreditSongsTable({
  songs,
  availableRoles,
}: {
  songs: CreditDetailSong[];
  availableRoles: CreditRole[];
}) {
  const [roleFilter, setRoleFilter] = useState<"all" | CreditRole>("all");
  const { sortKey, sortDir, toggleSort } = useTableSort<DetailSortKey>("points", "desc");

  const filtered = useMemo(
    () => (roleFilter === "all" ? songs : songs.filter((s) => s.roles.includes(roleFilter))),
    [songs, roleFilter],
  );

  const sorted = useMemo(() => {
    const yearOf = (s: CreditDetailSong) =>
      s.releaseYear ?? (s.chartedYears.length ? Math.min(...s.chartedYears) : null);
    const ptsOf = (s: CreditDetailSong) =>
      roleFilter === "all" ? s.songPoints : (s.rolePoints[roleFilter] ?? s.songPoints);

    return [...filtered].sort((a, b) => {
      let cmp = 0;
      switch (sortKey) {
        case "title":
          cmp = compareNullableText(a.title, b.title, sortDir);
          break;
        case "year":
          cmp = compareNullableNumber(yearOf(a), yearOf(b), sortDir);
          break;
        case "artist":
          cmp = compareNullableText(a.artist, b.artist, sortDir);
          break;
        case "bestRank":
          cmp = compareNullableNumber(a.bestRank, b.bestRank, sortDir);
          break;
        case "weeksCharted":
          cmp = compareNullableNumber(a.weeksCharted || null, b.weeksCharted || null, sortDir);
          break;
        case "champions":
          cmp = compareNullableNumber(a.champions, b.champions, sortDir);
          break;
        case "points":
        default:
          cmp = compareNullableNumber(ptsOf(a), ptsOf(b), sortDir);
          break;
      }
      return cmp || b.songPoints - a.songPoints || compareNullableText(a.title, b.title, "asc");
    });
  }, [filtered, roleFilter, sortKey, sortDir]);

  return (
    <>
      {availableRoles.length > 1 && (
        <div className="option-pills" style={{ marginBottom: 14 }}>
          <button
            type="button"
            className={`option-pill${roleFilter === "all" ? " active" : ""}`}
            onClick={() => setRoleFilter("all")}
          >
            全部作品（{songs.length}）
          </button>
          {availableRoles.map((r) => (
            <button
              key={r}
              type="button"
              className={`option-pill${roleFilter === r ? " active" : ""}`}
              onClick={() => setRoleFilter(r)}
            >
              {ROLE_LABEL[r]}（{songs.filter((s) => s.roles.includes(r)).length}）
            </button>
          ))}
        </div>
      )}

      <div className="table-wrap">
        <table className="chart">
          <thead>
            <tr>
              <SortTh label="歌曲" colKey="title" sortKey={sortKey} sortDir={sortDir} onSort={toggleSort} defaultDir="asc" />
              <SortTh label="年份" colKey="year" sortKey={sortKey} sortDir={sortDir} onSort={toggleSort} defaultDir="desc" align="right" />
              <SortTh label="主唱" colKey="artist" sortKey={sortKey} sortDir={sortDir} onSort={toggleSort} defaultDir="asc" />
              <th>擔任崗位</th>
              <SortTh label="聯榜最高" colKey="bestRank" sortKey={sortKey} sortDir={sortDir} onSort={toggleSort} defaultDir="asc" align="right" />
              <SortTh label="上榜週數" colKey="weeksCharted" sortKey={sortKey} sortDir={sortDir} onSort={toggleSort} defaultDir="desc" align="right" className="hide-sm" />
              <SortTh label="冠軍週數" colKey="champions" sortKey={sortKey} sortDir={sortDir} onSort={toggleSort} defaultDir="desc" align="right" className="hide-sm" />
              <SortTh label={roleFilter === "all" ? "歌曲總分" : "該崗位計分"} colKey="points" sortKey={sortKey} sortDir={sortDir} onSort={toggleSort} defaultDir="desc" align="right" />
            </tr>
          </thead>
          <tbody>
            {sorted.map((s) => {
              const shownPts = roleFilter === "all" ? s.songPoints : (s.rolePoints[roleFilter] ?? s.songPoints);
              return (
                <tr key={s.id} className={s.bestRank === 1 ? "champion" : ""}>
                  <td className="song-title">
                    <Link href={`/songs/${s.id}`}>{s.title}</Link>
                  </td>
                  <td className="num">
                    {s.releaseYear ?? (s.chartedYears.length ? s.chartedYears.join("／") : "—")}
                  </td>
                  <td>
                    {s.artist}
                    {s.collaborators ? <span className="muted"> feat. {s.collaborators}</span> : null}
                  </td>
                  <td>
                    <div style={{ display: "flex", gap: 4, flexWrap: "wrap" }}>
                      {s.roles.map((r) => (
                        <span key={r} className="tag">{ROLE_LABEL[r]}</span>
                      ))}
                    </div>
                  </td>
                  <td className="num">{s.bestRank ?? "—"}</td>
                  <td className="num hide-sm">{s.weeksCharted || "—"}</td>
                  <td className="num hide-sm">{s.champions}</td>
                  <td className="num">
                    <strong>{formatPoints(shownPts)}</strong>
                    {roleFilter !== "all" && shownPts !== s.songPoints && (
                      <span className="muted">（全曲 {formatPoints(s.songPoints)}）</span>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </>
  );
}
