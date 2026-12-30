"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { formatPoints, type CreditRole, type CreditSummary } from "@/lib/supabase";
import {
  SortTh,
  compareNullableNumber,
  compareNullableText,
  useTableSort,
} from "@/app/components/TableSort";

type RoleFilter = "all" | CreditRole;
type CreditSortKey =
  | "name"
  | "lyricistCount"
  | "composerCount"
  | "arrangerCount"
  | "producerCount"
  | "songCount"
  | "champions"
  | "bestRank"
  | "points"
  | "topSong";

const ROLE_TABS: { key: RoleFilter; label: string; short: string }[] = [
  { key: "all", label: "全部幕後", short: "全部" },
  { key: "lyricist", label: "填詞（作詞人）", short: "詞" },
  { key: "composer", label: "作曲（作曲人）", short: "曲" },
  { key: "arranger", label: "編曲（編曲人）", short: "編" },
  { key: "producer", label: "監製（製作人）", short: "監" },
];

const ROLE_SHORT: Record<CreditRole, string> = {
  lyricist: "詞",
  composer: "曲",
  arranger: "編",
  producer: "監",
};

export default function CreditsClient({
  credits,
  creditedSongCount,
  totalSongCount,
}: {
  credits: CreditSummary[];
  creditedSongCount: number;
  totalSongCount: number;
}) {
  const [role, setRole] = useState<RoleFilter>("all");
  const [query, setQuery] = useState("");
  const { sortKey, sortDir, toggleSort } = useTableSort<CreditSortKey>("points", "desc");

  const rows = useMemo(() => {
    const needle = query.trim().toLowerCase();
    const list = credits
      .filter((c) => {
        if (role !== "all" && c.byRole[role].songCount === 0) return false;
        if (needle) {
          const topTitle = (role === "all" ? c.topSong?.title : c.byRole[role].topSong?.title) ?? "";
          if (!c.name.toLowerCase().includes(needle) && !topTitle.toLowerCase().includes(needle)) {
            return false;
          }
        }
        return true;
      })
      .map((c) => {
        const activeStats = role === "all" ? null : c.byRole[role];
        return {
          ...c,
          activeSongCount: activeStats ? activeStats.songCount : c.songCount,
          activePoints: activeStats ? activeStats.points : c.totalPoints,
          activeChampions: activeStats ? activeStats.champions : c.champions,
          activeBestRank: activeStats ? activeStats.bestRank : c.bestRank,
          activeTopSong: activeStats ? activeStats.topSong : c.topSong,
        };
      });

    return list.sort((a, b) => {
      let cmp = 0;
      switch (sortKey) {
        case "name":
          cmp = compareNullableText(a.name, b.name, sortDir);
          break;
        case "lyricistCount":
          cmp = compareNullableNumber(a.byRole.lyricist.songCount, b.byRole.lyricist.songCount, sortDir);
          break;
        case "composerCount":
          cmp = compareNullableNumber(a.byRole.composer.songCount, b.byRole.composer.songCount, sortDir);
          break;
        case "arrangerCount":
          cmp = compareNullableNumber(a.byRole.arranger.songCount, b.byRole.arranger.songCount, sortDir);
          break;
        case "producerCount":
          cmp = compareNullableNumber(a.byRole.producer.songCount, b.byRole.producer.songCount, sortDir);
          break;
        case "songCount":
          cmp = compareNullableNumber(a.activeSongCount, b.activeSongCount, sortDir);
          break;
        case "champions":
          cmp = compareNullableNumber(a.activeChampions, b.activeChampions, sortDir);
          break;
        case "bestRank":
          cmp = compareNullableNumber(a.activeBestRank, b.activeBestRank, sortDir);
          break;
        case "topSong":
          cmp = compareNullableText(a.activeTopSong?.title, b.activeTopSong?.title, sortDir);
          break;
        case "points":
        default:
          cmp = compareNullableNumber(a.activePoints, b.activePoints, sortDir);
          break;
      }
      return cmp || b.activePoints - a.activePoints || compareNullableText(a.name, b.name, "asc");
    });
  }, [credits, role, query, sortKey, sortDir]);

  return (
    <>
      <div className="tab-bar" role="tablist" aria-label="幕後崗位篩選">
        {ROLE_TABS.map((t) => {
          const count =
            t.key === "all"
              ? credits.length
              : credits.filter((c) => c.byRole[t.key as CreditRole].songCount > 0).length;
          const active = role === t.key;
          return (
            <button
              key={t.key}
              type="button"
              role="tab"
              aria-selected={active}
              className={`tab-btn${active ? " active" : ""}`}
              onClick={() => setRole(t.key)}
            >
              {t.label}
              <span className="tab-count">{count}</span>
            </button>
          );
        })}
      </div>

      <div className="admin-card">
        <div className="admin-row" style={{ marginTop: 0 }}>
          <label style={{ minWidth: 240 }}>
            搜尋幕後姓名或代表作
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="例如 林家謙、黃偉文、陳詠謙、蘇道哲"
            />
          </label>
        </div>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 8 }}>
          <span className="muted">
            顯示 {rows.length} 位幕後音樂人（涵蓋 {creditedSongCount} / {totalSongCount} 首已填幕後歌曲；點擊姓名可睇完整作品表）
          </span>
          {(query || role !== "all") && (
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              onClick={() => {
                setQuery("");
                setRole("all");
              }}
            >
              清除篩選
            </button>
          )}
        </div>
      </div>

      {rows.length === 0 ? (
        <div className="notice"><p>冇符合條件嘅幕後音樂人。</p></div>
      ) : (
        <div className="table-wrap">
          <table className="chart">
            <thead>
              <tr>
                <th className="num">名次</th>
                <SortTh label="幕後姓名" colKey="name" sortKey={sortKey} sortDir={sortDir} onSort={toggleSort} defaultDir="asc" />
                <th>崗位</th>
                {role === "all" && (
                  <>
                    <SortTh label="詞" colKey="lyricistCount" sortKey={sortKey} sortDir={sortDir} onSort={toggleSort} defaultDir="desc" align="right" className="hide-sm" />
                    <SortTh label="曲" colKey="composerCount" sortKey={sortKey} sortDir={sortDir} onSort={toggleSort} defaultDir="desc" align="right" className="hide-sm" />
                    <SortTh label="編" colKey="arrangerCount" sortKey={sortKey} sortDir={sortDir} onSort={toggleSort} defaultDir="desc" align="right" className="hide-sm" />
                    <SortTh label="監" colKey="producerCount" sortKey={sortKey} sortDir={sortDir} onSort={toggleSort} defaultDir="desc" align="right" className="hide-sm" />
                  </>
                )}
                <SortTh label={role === "all" ? "參與歌數" : "歌曲數"} colKey="songCount" sortKey={sortKey} sortDir={sortDir} onSort={toggleSort} defaultDir="desc" align="right" />
                <SortTh label="冠軍週數" colKey="champions" sortKey={sortKey} sortDir={sortDir} onSort={toggleSort} defaultDir="desc" align="right" className="hide-sm" />
                <SortTh label="最佳名次" colKey="bestRank" sortKey={sortKey} sortDir={sortDir} onSort={toggleSort} defaultDir="asc" align="right" className="hide-sm" />
                <SortTh label={role === "all" ? "作品總分" : "崗位計分"} colKey="points" sortKey={sortKey} sortDir={sortDir} onSort={toggleSort} defaultDir="desc" align="right" />
                <SortTh label="最高分代表作" colKey="topSong" sortKey={sortKey} sortDir={sortDir} onSort={toggleSort} defaultDir="asc" className="hide-sm" />
              </tr>
            </thead>
            <tbody>
              {rows.map((c, idx) => (
                <tr key={c.name} className={idx === 0 && sortKey === "points" && sortDir === "desc" && c.activePoints > 0 ? "champion top10" : ""}>
                  <td className="num muted">{idx + 1}</td>
                  <td className="song-title">
                    <Link href={`/credits/${encodeURIComponent(c.name)}`}>{c.name}</Link>
                  </td>
                  <td>
                    <div style={{ display: "flex", gap: 4, flexWrap: "wrap" }}>
                      {c.roles.map((r) => (
                        <span key={r} className="tag">{ROLE_SHORT[r]}</span>
                      ))}
                    </div>
                  </td>
                  {role === "all" && (
                    <>
                      <td className="num hide-sm muted">{c.byRole.lyricist.songCount || "—"}</td>
                      <td className="num hide-sm muted">{c.byRole.composer.songCount || "—"}</td>
                      <td className="num hide-sm muted">{c.byRole.arranger.songCount || "—"}</td>
                      <td className="num hide-sm muted">{c.byRole.producer.songCount || "—"}</td>
                    </>
                  )}
                  <td className="num">{c.activeSongCount}</td>
                  <td className="num hide-sm">{c.activeChampions}</td>
                  <td className="num hide-sm">{c.activeBestRank ?? "—"}</td>
                  <td className="num"><strong>{formatPoints(c.activePoints)}</strong></td>
                  <td className="hide-sm">
                    {c.activeTopSong ? (
                      <Link href={`/songs/${c.activeTopSong.id}`}>
                        {c.activeTopSong.title}
                        <span className="muted">（{c.activeTopSong.artist}）</span>
                      </Link>
                    ) : "—"}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}
