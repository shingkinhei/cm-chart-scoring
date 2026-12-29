"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import {
  ARTIST_TYPE_LABEL, formatPoints, type ArtistType, type StatsArtistRow,
} from "@/lib/supabase";
import { BarChart } from "@/app/components/Charts";
import { AdminOnly } from "@/app/components/AdminGate";
import {
  SortTh,
  compareNullableNumber,
  compareNullableText,
  useTableSort,
} from "@/app/components/TableSort";

const ARTIST_LIMIT = 50;

type MainTab = ArtistType | "all" | "rookie";

const TYPE_TABS: { value: ArtistType | "all"; label: string }[] = [
  { value: "all", label: "全部" },
  { value: "male", label: "男歌手" },
  { value: "female", label: "女歌手" },
  { value: "group", label: "組合" },
  { value: "mixed", label: "合作" },
  { value: "unknown", label: "未分類" },
];

const ROOKIE_SUB_TABS: { value: ArtistType | "all"; label: string }[] = [
  { value: "all", label: "全部新人" },
  { value: "male", label: "男新人" },
  { value: "female", label: "女新人" },
  { value: "group", label: "組合新人" },
  { value: "mixed", label: "合作" },
  { value: "unknown", label: "未分類" },
];

const SUMMARY_TYPES: ArtistType[] = ["male", "female", "group", "mixed", "unknown"];

export default function ArtistStatsSection({
  rows,
  year,
  embedded = false,
  rookieOnly = false,
}: {
  rows: StatsArtistRow[];
  /** Selected stats year; artists with debutYear === year count as 本年新人（生力軍）. */
  year?: number;
  /** Inside a collapsible StatsSection the heading lives in the summary. */
  embedded?: boolean;
  /** Render only the 本年新人（生力軍） view (used by the dedicated rookies section). */
  rookieOnly?: boolean;
}) {
  const [tab, setTab] = useState<MainTab>(rookieOnly ? "rookie" : "all");
  const [rookieSubType, setRookieSubType] = useState<ArtistType | "all">("all");
  const { sortKey, sortDir, toggleSort } = useTableSort<
    "name" | "artistType" | "debutYear" | "totalPoints" | "leadPoints" | "featuredPoints" | "champions" | "songCount" | "peak"
  >("totalPoints", "desc");

  const rookieRows = useMemo(
    () => (year !== undefined ? rows.filter((r) => r.debutYear === year) : []),
    [rows, year],
  );

  const isRookieView = rookieOnly || tab === "rookie";

  const filtered = useMemo(() => {
    if (isRookieView) {
      return rookieSubType === "all"
        ? rookieRows
        : rookieRows.filter((r) => r.artistType === rookieSubType);
    }
    return tab === "all" ? rows : rows.filter((r) => r.artistType === tab);
  }, [rows, rookieRows, isRookieView, tab, rookieSubType]);

  const sortedFiltered = useMemo(() => {
    return [...filtered].sort((a, b) => {
      let cmp = 0;
      switch (sortKey) {
        case "name":
          cmp = compareNullableText(a.name, b.name, sortDir);
          break;
        case "artistType":
          cmp = compareNullableText(ARTIST_TYPE_LABEL[a.artistType], ARTIST_TYPE_LABEL[b.artistType], sortDir);
          break;
        case "debutYear":
          cmp = compareNullableNumber(a.debutYear, b.debutYear, sortDir);
          break;
        case "leadPoints":
          cmp = compareNullableNumber(a.leadPoints, b.leadPoints, sortDir);
          break;
        case "featuredPoints":
          cmp = compareNullableNumber(a.featuredPoints, b.featuredPoints, sortDir);
          break;
        case "champions":
          cmp = compareNullableNumber(a.champions, b.champions, sortDir);
          break;
        case "songCount":
          cmp = compareNullableNumber(a.songCount, b.songCount, sortDir);
          break;
        case "peak":
          cmp = compareNullableNumber(a.peak, b.peak, sortDir);
          break;
        case "totalPoints":
        default:
          cmp = compareNullableNumber(a.totalPoints, b.totalPoints, sortDir);
          break;
      }
      return cmp || b.totalPoints - a.totalPoints || compareNullableText(a.name, b.name, "asc");
    });
  }, [filtered, sortKey, sortDir]);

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

  const rookieSummary = useMemo(() => {
    if (year === undefined) return null;
    return {
      count: rookieRows.length,
      totalPoints: rookieRows.reduce((sum, r) => sum + r.totalPoints, 0),
      champions: rookieRows.reduce((sum, r) => sum + r.champions, 0),
      top: rookieRows[0] ?? null,
    };
  }, [year, rookieRows]);

  const activeLabel = isRookieView
    ? `${year ?? ""} 年新人（生力軍）${rookieSubType === "all" ? "" : `・${ROOKIE_SUB_TABS.find((t) => t.value === rookieSubType)?.label ?? ""}`}・`
    : tab === "all"
      ? ""
      : `${ARTIST_TYPE_LABEL[tab]}・`;

  return (
    <>
      {!embedded && (
        <h2>歌手統計{filtered.length > ARTIST_LIMIT
          ? `（${activeLabel}頭 ${ARTIST_LIMIT} 位）`
          : `（${activeLabel}${filtered.length} 位）`}</h2>
      )}

      {!rookieOnly && (
        <div className="tab-bar" role="tablist" aria-label="歌手分類" style={{ marginTop: 14 }}>
          {TYPE_TABS.map((t) => {
            const count = t.value === "all"
              ? rows.length
              : rows.filter((r) => r.artistType === t.value).length;
            if (t.value !== "all" && count === 0) return null;
            const active = tab === t.value;
            return (
              <button
                key={t.value}
                type="button"
                role="tab"
                aria-selected={active}
                className={`tab-btn${active ? " active" : ""}`}
                onClick={() => setTab(t.value)}
              >
                {t.label}
                <span className="tab-count">{count}</span>
              </button>
            );
          })}
          {year !== undefined && (
            <button
              type="button"
              role="tab"
              aria-selected={tab === "rookie"}
              className={`tab-btn${tab === "rookie" ? " active" : ""}`}
              onClick={() => { setTab("rookie"); setRookieSubType("all"); }}
            >
              ⭐ 只睇本年新人（生力軍）
              <span className="tab-count">{rookieRows.length}</span>
            </button>
          )}
        </div>
      )}

      {isRookieView && (
        <>
          <p className="muted" style={{ marginTop: 10 }}>
            篩選條件：歌手出道年份（<code>debut_year</code>）為 <strong>{year} 年</strong> 嘅上榜歌手／組合（可睇全部或細分男／女／組合）。
          </p>
          <div className="tab-bar" role="tablist" aria-label="本年新人細分分類" style={{ marginTop: 10, marginBottom: 14 }}>
            {ROOKIE_SUB_TABS.map((sub) => {
              const count = sub.value === "all"
                ? rookieRows.length
                : rookieRows.filter((r) => r.artistType === sub.value).length;
              // Always keep 全部新人 / 男新人 / 女新人 / 組合新人 visible; only hide 合作/未分類 if 0
              const coreRookieTab =
                sub.value === "all" || sub.value === "male" || sub.value === "female" || sub.value === "group";
              if (!coreRookieTab && count === 0) return null;
              const active = rookieSubType === sub.value;
              return (
                <button
                  key={sub.value}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  className={`tab-btn${active ? " active" : ""}`}
                  onClick={() => setRookieSubType(sub.value)}
                >
                  {sub.label}
                  <span className="tab-count">{count}</span>
                </button>
              );
            })}
          </div>

          {rookieSubType === "all" && rookieRows.length > 0 && (
            <div className="table-wrap" style={{ marginBottom: 16 }}>
              <table className="chart">
                <thead>
                  <tr>
                    <th>新人分類</th>
                    <th className="num">人數</th>
                    <th className="num">總分</th>
                    <th className="num hide-sm">冠軍</th>
                    <th>分類領先</th>
                    <th className="num">領先分數</th>
                  </tr>
                </thead>
                <tbody>
                  {(["male", "female", "group", "mixed", "unknown"] as ArtistType[]).map((t) => {
                    const ofType = rookieRows.filter((r) => r.artistType === t);
                    const isCore = t === "male" || t === "female" || t === "group";
                    if (!isCore && ofType.length === 0) return null;
                    const label = ROOKIE_SUB_TABS.find((x) => x.value === t)?.label ?? ARTIST_TYPE_LABEL[t];
                    const top = ofType[0] ?? null;
                    return (
                      <tr key={t}>
                        <td>
                          <button
                            type="button"
                            className="btn btn-ghost btn-sm"
                            onClick={() => setRookieSubType(t)}
                          >
                            {label}
                          </button>
                        </td>
                        <td className="num">{ofType.length}</td>
                        <td className="num">{formatPoints(ofType.reduce((s, r) => s + r.totalPoints, 0))}</td>
                        <td className="num hide-sm">{ofType.reduce((s, r) => s + r.champions, 0)}</td>
                        <td className="song-title">
                          {top ? <Link href={`/artists/${top.artistId}`}>{top.name}</Link> : "—"}
                        </td>
                        <td className="num">{top ? formatPoints(top.totalPoints) : "—"}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </>
      )}

      {!rookieOnly && !isRookieView && (
        <div className="table-wrap" style={{ marginBottom: 16 }}>
          <table className="chart">
            <thead><tr>
              <th>分類</th><th className="num">歌手數</th>
              <th className="num">總分</th><th className="num hide-sm">冠軍</th>
              <th>分類第一</th><th className="num">第一分數</th>
            </tr></thead>
            <tbody>
              {summary.map((s) => (
                <tr key={s.type} className={tab === s.type ? "top10" : ""}>
                  <td>
                    <button
                      type="button"
                      className="btn btn-ghost btn-sm"
                      onClick={() => setTab(s.type)}
                      style={tab === s.type ? { borderColor: "var(--accent)", color: "var(--accent)" } : undefined}
                    >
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
              {rookieSummary && (
                <tr>
                  <td>
                    <button
                      type="button"
                      className="btn btn-ghost btn-sm"
                      onClick={() => { setTab("rookie"); setRookieSubType("all"); }}
                      style={{ borderColor: "rgba(242, 184, 75, 0.45)", color: "var(--accent)" }}
                    >
                      ⭐ 本年新人（{year} 生力軍）
                    </button>
                  </td>
                  <td className="num">{rookieSummary.count}</td>
                  <td className="num">{formatPoints(rookieSummary.totalPoints)}</td>
                  <td className="num hide-sm">{rookieSummary.champions}</td>
                  <td className="song-title">{rookieSummary.top
                    ? <Link href={`/artists/${rookieSummary.top.artistId}`}>{rookieSummary.top.name}</Link> : "—"}</td>
                  <td className="num">{rookieSummary.top ? formatPoints(rookieSummary.top.totalPoints) : "—"}</td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      )}

      {filtered.length === 0 ? (
        <div className="notice">
          <p>
            {isRookieView
              ? `${year ?? ""} 年暫時未有標記為該年出道嘅上榜新人資料。`
              : `呢段期間暫時未有${activeLabel}歌手計分資料。`}
          </p>
          {isRookieView && (
            <AdminOnly>
              <p className="muted" style={{ marginTop: 6 }}>
                管理員可前往 <Link href="/admin#admin-artists">歌手管理 → 缺出道年份</Link> 補填歌手出道年份，填完後即時自動顯示。
              </p>
            </AdminOnly>
          )}
        </div>
      ) : (
        <>
          <BarChart title={`頭 10 位${activeLabel}歌手總分`}
            items={filtered.slice(0, 10).map((r) => ({
              label: r.name,
              sub: isRookieView ? ARTIST_TYPE_LABEL[r.artistType] : undefined,
              value: r.totalPoints,
              href: `/artists/${r.artistId}`,
            }))} />
          <div className="table-wrap">
            <table className="chart">
              <thead><tr>
                <th className="num">名次</th>
                <SortTh label="歌手" colKey="name" sortKey={sortKey} sortDir={sortDir} onSort={toggleSort} defaultDir="asc" />
                <SortTh label="分類" colKey="artistType" sortKey={sortKey} sortDir={sortDir} onSort={toggleSort} defaultDir="asc" className="hide-sm" />
                <SortTh label="出道年份" colKey="debutYear" sortKey={sortKey} sortDir={sortDir} onSort={toggleSort} defaultDir="desc" align="right" className="hide-sm" />
                <SortTh label="總分" colKey="totalPoints" sortKey={sortKey} sortDir={sortDir} onSort={toggleSort} defaultDir="desc" align="right" />
                <SortTh label="主唱分" colKey="leadPoints" sortKey={sortKey} sortDir={sortDir} onSort={toggleSort} defaultDir="desc" align="right" className="hide-sm" />
                <SortTh label="合唱分" colKey="featuredPoints" sortKey={sortKey} sortDir={sortDir} onSort={toggleSort} defaultDir="desc" align="right" className="hide-sm" />
                <SortTh label="冠軍" colKey="champions" sortKey={sortKey} sortDir={sortDir} onSort={toggleSort} defaultDir="desc" align="right" />
                <SortTh label="歌曲數" colKey="songCount" sortKey={sortKey} sortDir={sortDir} onSort={toggleSort} defaultDir="desc" align="right" className="hide-sm" />
                <SortTh label="最高名次" colKey="peak" sortKey={sortKey} sortDir={sortDir} onSort={toggleSort} defaultDir="asc" align="right" className="hide-sm" />
              </tr></thead>
              <tbody>
                {sortedFiltered.slice(0, ARTIST_LIMIT).map((row, i) => (
                  <tr key={row.artistId}
                    className={i === 0 ? "champion top10" : i < 10 ? "top10" : ""}>
                    <td className="num rank">{i + 1}</td>
                    <td className="song-title">
                      <Link href={`/artists/${row.artistId}`}>{row.name}</Link></td>
                    <td className="hide-sm">{ARTIST_TYPE_LABEL[row.artistType]}</td>
                    <td className="num hide-sm muted">{row.debutYear ?? "—"}</td>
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
          </div>
        </>
      )}
    </>
  );
}
