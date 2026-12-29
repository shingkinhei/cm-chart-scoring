"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import {
  ARTIST_TYPE_LABEL, formatPoints, type ArtistType, type StatsArtistRow,
} from "@/lib/supabase";
import { BarChart } from "@/app/components/Charts";

const ARTIST_LIMIT = 50;

const TYPE_TABS: { value: ArtistType | "all"; label: string }[] = [
  { value: "all", label: "全部" },
  { value: "male", label: "男歌手" },
  { value: "female", label: "女歌手" },
  { value: "group", label: "組合" },
  { value: "mixed", label: "合作" },
  { value: "unknown", label: "未分類" },
];

const SUMMARY_TYPES: ArtistType[] = ["male", "female", "group", "mixed", "unknown"];

export default function ArtistStatsSection({ rows, embedded = false }: {
  rows: StatsArtistRow[];
  /** Inside a collapsible StatsSection the heading lives in the summary. */
  embedded?: boolean;
}) {
  const [type, setType] = useState<ArtistType | "all">("all");
  const [debut, setDebut] = useState<string>("all");

  const debutYears = useMemo(
    () => [...new Set(rows.map((r) => r.debutYear).filter((y): y is number => y !== null))]
      .sort((a, b) => b - a),
    [rows],
  );
  // Group totals by debut decade (e.g. 2010年代) for generation comparison.
  const decadeSummary = useMemo(() => {
    const byDecade = new Map<string, { count: number; totalPoints: number; champions: number }>();
    for (const r of rows) {
      const key = r.debutYear === null ? "未填" : `${Math.floor(r.debutYear / 10) * 10}年代`;
      const agg = byDecade.get(key) ?? { count: 0, totalPoints: 0, champions: 0 };
      agg.count += 1; agg.totalPoints += r.totalPoints; agg.champions += r.champions;
      byDecade.set(key, agg);
    }
    return [...byDecade.entries()]
      .map(([decade, agg]) => ({ decade, ...agg }))
      .sort((a, b) => (a.decade === "未填" ? 1 : b.decade === "未填" ? -1 : b.decade.localeCompare(a.decade)));
  }, [rows]);

  const filtered = useMemo(
    () => rows.filter((r) =>
      (type === "all" || r.artistType === type) &&
      (debut === "all" ||
        (debut === "unknown" ? r.debutYear === null : r.debutYear === Number(debut)))),
    [rows, type, debut],
  );

  const summary = useMemo(() => SUMMARY_TYPES.map((t) => {
    const ofType = rows.filter((r) => r.artistType === t);
    return {
      type: t,
      label: ARTIST_TYPE_LABEL[t],
      count: ofType.length,
      totalPoints: ofType.reduce((sum, r) => sum + r.totalPoints, 0),
      champions: ofType.reduce((sum, r) => sum + r.champions, 0),
      top: ofType[0] ?? null, // rows arrive sorted by total points desc
    };
  }).filter((s) => s.count > 0), [rows]);

  const activeLabel = type === "all" ? "" : `${ARTIST_TYPE_LABEL[type]}・`;

  return (
    <>
      {!embedded && (
        <h2>歌手統計{filtered.length > ARTIST_LIMIT
          ? `（${activeLabel}頭 ${ARTIST_LIMIT} 位）`
          : `（${activeLabel}${filtered.length} 位）`}</h2>
      )}

      <div className="admin-row" role="tablist" aria-label="歌手分類">
        {TYPE_TABS.map((tab) => {
          const count = tab.value === "all"
            ? rows.length
            : rows.filter((r) => r.artistType === tab.value).length;
          if (tab.value !== "all" && count === 0) return null;
          const active = type === tab.value;
          return (
            <button key={tab.value} type="button" role="tab" aria-selected={active}
              onClick={() => setType(tab.value)}
              style={active
                ? { fontWeight: 700, borderColor: "var(--accent)", color: "var(--accent)" }
                : undefined}>
              {tab.label}（{count}）
            </button>
          );
        })}
      </div>

      <div className="admin-row">
        <label>
          出道年份
          <select value={debut} onChange={(e) => setDebut(e.target.value)}>
            <option value="all">全部（{rows.length}）</option>
            {debutYears.map((y) => (
              <option key={y} value={y}>
                {y}（{rows.filter((r) => r.debutYear === y).length}）
              </option>
            ))}
            <option value="unknown">
              未填（{rows.filter((r) => r.debutYear === null).length}）
            </option>
          </select>
        </label>
        <span className="muted">按出道年代：{decadeSummary.map((d) =>
          `${d.decade} ${d.count}位・${formatPoints(d.totalPoints)}分`).join("／")}</span>
      </div>

      <table className="chart">
        <thead><tr>
          <th>分類</th><th className="num">歌手數</th>
          <th className="num">總分</th><th className="num hide-sm">冠軍</th>
          <th>分類第一</th><th className="num">第一分數</th>
        </tr></thead>
        <tbody>
          {summary.map((s) => (
            <tr key={s.type} className={type === s.type ? "top10" : ""}>
              <td>
                <button type="button" onClick={() => setType(s.type)}
                  style={{ fontWeight: type === s.type ? 700 : undefined }}>
                  {s.label}
                </button>
              </td>
              <td className="num">{s.count}</td>
              <td className="num">{formatPoints(s.totalPoints)}</td>
              <td className="num hide-sm">{s.champions}</td>
              <td className="song-title">{s.top
                ? <Link href={`/artists/${s.top.artistId}`}>{s.top.name}</Link> : "—"}</td>
              <td className="num">{s.top ? formatPoints(s.top.totalPoints) : "—"}</td>
            </tr>
          ))}
        </tbody>
      </table>

      {filtered.length === 0 ? (
        <div className="notice"><p>呢段期間暫時未有{activeLabel}歌手計分資料。</p></div>
      ) : (
        <>
          <BarChart title={`頭 10 位${activeLabel}歌手總分`}
            items={filtered.slice(0, 10).map((r) => ({
              label: r.name, value: r.totalPoints, href: `/artists/${r.artistId}`,
            }))} />
          <table className="chart">
            <thead><tr>
              <th className="num">名次</th><th>歌手</th><th className="hide-sm">分類</th><th className="num hide-sm">出道年份</th>
              <th className="num">總分</th><th className="num hide-sm">主唱分</th>
              <th className="num hide-sm">合唱分</th><th className="num">冠軍</th>
              <th className="num hide-sm">歌曲數</th><th className="num hide-sm">最高名次</th>
            </tr></thead>
            <tbody>
              {filtered.slice(0, ARTIST_LIMIT).map((row, i) => (
                <tr key={row.artistId}
                  className={i === 0 ? "champion top10" : i < 10 ? "top10" : ""}>
                  <td className="num rank">{i + 1}</td>
                  <td className="song-title">
                    <Link href={`/artists/${row.artistId}`}>{row.name}</Link></td>
                  <td className="hide-sm">{ARTIST_TYPE_LABEL[row.artistType]}</td>
                  <td className="num hide-sm">{row.debutYear ?? "—"}</td>
                  <td className="num">{formatPoints(row.totalPoints)}</td>
                  <td className="num hide-sm">{formatPoints(row.leadPoints)}</td>
                  <td className="num hide-sm">{formatPoints(row.featuredPoints)}</td>
                  <td className="num">{row.champions}
                    <span className="muted hide-sm">
                      （主唱 {row.leadChampions}／合唱 {row.featuredChampions}）</span>
                  </td>
                  <td className="num hide-sm">{row.songCount}
                    <span className="muted">
                      （主唱 {row.leadSongCount}／合唱 {row.featuredSongCount}）</span>
                  </td>
                  <td className="num hide-sm">{row.peak ?? "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </>
      )}
    </>
  );
}
