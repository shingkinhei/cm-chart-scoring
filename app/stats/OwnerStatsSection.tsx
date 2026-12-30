"use client";

import { useMemo, useState } from "react";
import type { OwnerStatsRow } from "@/lib/supabase";
import { BarChart } from "@/app/components/Charts";
import {
  SortTh,
  compareNullableNumber,
  compareNullableText,
  useTableSort,
} from "@/app/components/TableSort";

type OwnerKindTab = "all" | "regular" | "rotating";
type OwnerSortKey =
  | "owner"
  | "kind"
  | "chartCount"
  | "submittedWeeks"
  | "submissionRate"
  | "entries"
  | "distinctSongs"
  | "championSongs"
  | "jointTop10Rate"
  | "jointChampionRate";

const pct = (v: number | null) => (v === null ? "—" : `${Math.round(v * 100)}%`);

function ownerKindLabel(o: OwnerStatsRow): string {
  const hasReg = o.charts.some((c) => c.kind === "regular");
  const hasRot = o.charts.some((c) => c.kind === "rotating");
  if (hasReg && hasRot) return "常規＋輪流";
  if (hasRot) return "輪流榜";
  return "常規榜";
}

function ownerMatchesTab(o: OwnerStatsRow, tab: OwnerKindTab): boolean {
  if (tab === "all") return true;
  return o.charts.some((c) => c.kind === tab);
}

export default function OwnerStatsSection({ rows }: { rows: OwnerStatsRow[] }) {
  const [tab, setTab] = useState<OwnerKindTab>("all");
  const { sortKey, sortDir, toggleSort } = useTableSort<OwnerSortKey>("submissionRate", "desc");

  const regularRows = useMemo(() => rows.filter((o) => ownerMatchesTab(o, "regular")), [rows]);
  const rotatingRows = useMemo(() => rows.filter((o) => ownerMatchesTab(o, "rotating")), [rows]);

  const filtered = useMemo(() => {
    if (tab === "regular") return regularRows;
    if (tab === "rotating") return rotatingRows;
    return rows;
  }, [rows, regularRows, rotatingRows, tab]);

  const sorted = useMemo(() => {
    return [...filtered].sort((a, b) => {
      let cmp = 0;
      switch (sortKey) {
        case "owner":
          cmp = compareNullableText(a.owner, b.owner, sortDir);
          break;
        case "kind":
          cmp = compareNullableText(ownerKindLabel(a), ownerKindLabel(b), sortDir);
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
  }, [filtered, sortKey, sortDir]);

  const groupSummaries = useMemo(() => {
    const calc = (key: "regular" | "rotating", label: string, list: OwnerStatsRow[]) => {
      const submitted = list.reduce((s, o) => s + o.submittedWeeks, 0);
      const missing = list.reduce((s, o) => s + o.missingWeeks, 0);
      const expected = list.reduce((s, o) => s + o.expectedWeeks, 0);
      const champWeeks = list.reduce((s, o) => s + o.championWeeks, 0);
      const jointTop10 = list.reduce((s, o) => s + o.jointTop10Count, 0);
      const jointChamp = list.reduce((s, o) => s + o.jointChampionCount, 0);
      return {
        key,
        label,
        count: list.length,
        submitted,
        missing,
        submissionRate: expected > 0 ? submitted / expected : null,
        jointTop10Rate: champWeeks > 0 ? jointTop10 / champWeeks : null,
        jointChampionRate: champWeeks > 0 ? jointChamp / champWeeks : null,
      };
    };
    return [
      calc("regular", "常規榜", regularRows),
      calc("rotating", "輪流榜", rotatingRows),
    ];
  }, [regularRows, rotatingRows]);

  const tabTitlePrefix =
    tab === "regular" ? "常規榜" : tab === "rotating" ? "輪流榜" : "";

  return (
    <div>
      <div className="tab-bar" role="tablist" aria-label="榜主類別篩選" style={{ marginTop: 12 }}>
        <button
          type="button"
          role="tab"
          aria-selected={tab === "all"}
          className={`tab-btn${tab === "all" ? " active" : ""}`}
          onClick={() => setTab("all")}
        >
          全部榜主
          <span className="tab-count">{rows.length}</span>
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === "regular"}
          className={`tab-btn${tab === "regular" ? " active" : ""}`}
          onClick={() => setTab("regular")}
        >
          常規榜
          <span className="tab-count">{regularRows.length}</span>
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === "rotating"}
          className={`tab-btn${tab === "rotating" ? " active" : ""}`}
          onClick={() => setTab("rotating")}
        >
          輪流榜
          <span className="tab-count">{rotatingRows.length}</span>
        </button>
      </div>

      {tab === "all" && (
        <div className="table-wrap" style={{ marginBottom: 16 }}>
          <table className="chart">
            <thead>
              <tr>
                <th>榜單類別</th>
                <th className="num">榜主數</th>
                <th className="num">總已交／欠交</th>
                <th className="num">整體交榜率</th>
                <th className="num">冠軍入聯榜頭十</th>
                <th className="num hide-sm">冠軍即聯榜冠軍</th>
              </tr>
            </thead>
            <tbody>
              {groupSummaries.map((g) => (
                <tr key={g.key}>
                  <td>
                    <button
                      type="button"
                      className="btn btn-ghost btn-sm"
                      onClick={() => setTab(g.key)}
                    >
                      {g.label}
                    </button>
                  </td>
                  <td className="num">{g.count}</td>
                  <td className="num">{g.submitted}／{g.missing}</td>
                  <td className="num"><strong>{pct(g.submissionRate)}</strong></td>
                  <td className="num">{pct(g.jointTop10Rate)}</td>
                  <td className="num hide-sm">{pct(g.jointChampionRate)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {filtered.length === 0 ? (
        <div className="notice">
          <p>呢段期間暫時未有{tabTitlePrefix}榜主資料。</p>
        </div>
      ) : (
        <>
          <BarChart
            title={`${tabTitlePrefix}榜主交榜率（%）`}
            unit="%"
            items={[...filtered]
              .filter((o) => o.submissionRate !== null)
              .sort((a, b) => (b.submissionRate ?? 0) - (a.submissionRate ?? 0))
              .slice(0, 15)
              .map((o) => ({
                label: o.owner,
                sub: `${tab === "all" ? `${ownerKindLabel(o)} · ` : ""}已交 ${o.submittedWeeks}／${o.expectedWeeks} 週`,
                value: Math.round((o.submissionRate ?? 0) * 100),
              }))}
          />
          <BarChart
            title={`${tabTitlePrefix}榜主冠軍入聯榜頭十率（%）`}
            unit="%"
            items={[...filtered]
              .filter((o) => o.jointTop10Rate !== null)
              .sort((a, b) => (b.jointTop10Rate ?? 0) - (a.jointTop10Rate ?? 0))
              .slice(0, 15)
              .map((o) => ({
                label: o.owner,
                sub: `${tab === "all" ? `${ownerKindLabel(o)} · ` : ""}${o.jointTop10Count}／${o.championWeeks} 次冠軍`,
                value: Math.round((o.jointTop10Rate ?? 0) * 100),
              }))}
          />

          <div className="table-wrap">
            <table className="chart">
              <thead>
                <tr>
                  <SortTh label="榜主" colKey="owner" sortKey={sortKey} sortDir={sortDir} onSort={toggleSort} defaultDir="asc" />
                  <SortTh label="類別" colKey="kind" sortKey={sortKey} sortDir={sortDir} onSort={toggleSort} defaultDir="asc" />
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
                    <td>
                      <span className="tag">{ownerKindLabel(o)}</span>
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
        </>
      )}
    </div>
  );
}
