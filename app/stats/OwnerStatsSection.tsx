"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import type { FillInSummary, OwnerStatsRow } from "@/lib/supabase";
import { BarChart } from "@/app/components/Charts";
import {
  SortTh,
  compareNullableNumber,
  compareNullableText,
  useTableSort,
} from "@/app/components/TableSort";

type OwnerKindTab = "all" | "regular" | "rotating" | "fillin";
type OwnerSortKey =
  | "owner"
  | "kind"
  | "chartCount"
  | "submittedWeeks"
  | "fillInWeeks"
  | "submissionRate"
  | "entries"
  | "distinctSongs"
  | "championSongs"
  | "jointTop10Rate"
  | "jointChampionRate";

type FillInOwnerSortKey =
  | "owner"
  | "submittedWeeks"
  | "scheduledSubmittedWeeks"
  | "fillInWeeks"
  | "fillInShare";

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
  if (tab === "fillin") return o.charts.some((c) => c.kind === "rotating") || o.fillInWeeks > 0;
  return o.charts.some((c) => c.kind === tab);
}

export default function OwnerStatsSection({
  rows,
  fillInSummary,
}: {
  rows: OwnerStatsRow[];
  fillInSummary: FillInSummary;
}) {
  const [tab, setTab] = useState<OwnerKindTab>("all");
  const [selectedFillInOwner, setSelectedFillInOwner] = useState<string>("");
  const { sortKey, sortDir, toggleSort } = useTableSort<OwnerSortKey>("submissionRate", "desc");
  const fillInSort = useTableSort<FillInOwnerSortKey>("fillInWeeks", "desc");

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
        case "fillInWeeks":
          cmp = compareNullableNumber(a.fillInWeeks, b.fillInWeeks, sortDir);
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

  const fillInOwnerRows = useMemo(() => {
    const base = rows.filter((o) => o.charts.some((c) => c.kind === "rotating") || o.fillInWeeks > 0);
    return [...base].sort((a, b) => {
      const shareA = a.submittedWeeks > 0 ? a.fillInWeeks / a.submittedWeeks : null;
      const shareB = b.submittedWeeks > 0 ? b.fillInWeeks / b.submittedWeeks : null;
      let cmp = 0;
      switch (fillInSort.sortKey) {
        case "owner":
          cmp = compareNullableText(a.owner, b.owner, fillInSort.sortDir);
          break;
        case "submittedWeeks":
          cmp = compareNullableNumber(a.submittedWeeks, b.submittedWeeks, fillInSort.sortDir);
          break;
        case "scheduledSubmittedWeeks":
          cmp = compareNullableNumber(
            a.scheduledSubmittedWeeks,
            b.scheduledSubmittedWeeks,
            fillInSort.sortDir,
          );
          break;
        case "fillInShare":
          cmp = compareNullableNumber(shareA, shareB, fillInSort.sortDir);
          break;
        case "fillInWeeks":
        default:
          cmp = compareNullableNumber(a.fillInWeeks, b.fillInWeeks, fillInSort.sortDir);
          break;
      }
      return cmp || b.submittedWeeks - a.submittedWeeks || compareNullableText(a.owner, b.owner, "asc");
    });
  }, [rows, fillInSort.sortKey, fillInSort.sortDir]);

  const filteredFillInEvents = useMemo(() => {
    if (!selectedFillInOwner) return fillInSummary.events;
    return fillInSummary.events.filter((ev) =>
      ev.fillIns.some((f) => f.owner === selectedFillInOwner),
    );
  }, [fillInSummary.events, selectedFillInOwner]);

  const groupSummaries = useMemo(() => {
    const calc = (key: "regular" | "rotating", label: string, list: OwnerStatsRow[]) => {
      const submitted = list.reduce((s, o) => s + o.submittedWeeks, 0);
      const missing = list.reduce((s, o) => s + o.missingWeeks, 0);
      const expected = list.reduce((s, o) => s + o.expectedWeeks, 0);
      const fillIns = list.reduce((s, o) => s + o.fillInWeeks, 0);
      const champWeeks = list.reduce((s, o) => s + o.championWeeks, 0);
      const jointTop10 = list.reduce((s, o) => s + o.jointTop10Count, 0);
      const jointChamp = list.reduce((s, o) => s + o.jointChampionCount, 0);
      return {
        key,
        label,
        count: list.length,
        submitted,
        missing,
        fillIns,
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
        <button
          type="button"
          role="tab"
          aria-selected={tab === "fillin"}
          className={`tab-btn${tab === "fillin" ? " active" : ""}`}
          onClick={() => setTab("fillin")}
        >
          因欠交補上
          <span className="tab-count">{fillInSummary.totalFillInSlots}</span>
        </button>
      </div>

      {tab === "fillin" ? (
        <div>
          <p className="muted" style={{ marginTop: 8 }}>
            系統根據全年輪流榜實際交榜次序，自動還原年度輪流隊列（每週常規滿額時原定排期{" "}
            <strong>{fillInSummary.baseSlots}</strong> 個輪流榜，共湊足{" "}
            <strong>{fillInSummary.targetTotalCharts}</strong> 榜；全年{" "}
            {fillInSummary.exactMatchWeeks}／{fillInSummary.totalActiveWeeks} 週完全脗合循環隊列）。
            當週有常規榜或原定輪流榜欠交時，隊列中順位接上嘅輪流榜主即標記為「<strong>因欠交補上</strong>」。
          </p>

          {fillInSummary.queue.length > 0 && (
            <div className="fillin-queue" aria-label="推算輪流隊列順序">
              <span className="muted" style={{ fontSize: "0.84rem" }}>輪流次序：</span>
              {fillInSummary.queue.map((q, idx) => (
                <span key={q.chartId} className="fillin-chip fillin-chip-muted">
                  {idx + 1}. {q.owner}
                </span>
              ))}
            </div>
          )}

          {fillInSummary.totalFillInSlots === 0 ? (
            <div className="notice">
              <p>呢段期間未有偵測到因欠交而由輪流榜補上嘅紀錄。</p>
            </div>
          ) : (
            <>
              <BarChart
                title="因有人欠交榜而補上次數（週）"
                unit=" 週"
                items={[...fillInOwnerRows]
                  .filter((o) => o.fillInWeeks > 0)
                  .sort((a, b) => b.fillInWeeks - a.fillInWeeks || b.submittedWeeks - a.submittedWeeks)
                  .map((o) => ({
                    label: o.owner,
                    sub: `佔已交 ${o.submittedWeeks} 週中 ${o.fillInWeeks} 週（${pct(o.submittedWeeks > 0 ? o.fillInWeeks / o.submittedWeeks : null)}）`,
                    value: o.fillInWeeks,
                  }))}
              />

              <h3>輪流榜主補上統計（共 {fillInSummary.weeksWithFillIns} 週・{fillInSummary.totalFillInSlots} 人次補上）</h3>
              <p className="muted" style={{ fontSize: "0.86rem", marginTop: 4 }}>
                點擊榜主名稱可篩選下方「每週補上明細」。
              </p>
              <div className="table-wrap" style={{ marginBottom: 18 }}>
                <table className="chart">
                  <thead>
                    <tr>
                      <SortTh
                        label="輪流榜主"
                        colKey="owner"
                        sortKey={fillInSort.sortKey}
                        sortDir={fillInSort.sortDir}
                        onSort={fillInSort.toggleSort}
                        defaultDir="asc"
                      />
                      <SortTh
                        label="總已交"
                        colKey="submittedWeeks"
                        sortKey={fillInSort.sortKey}
                        sortDir={fillInSort.sortDir}
                        onSort={fillInSort.toggleSort}
                        defaultDir="desc"
                        align="right"
                      />
                      <SortTh
                        label="原定排期"
                        colKey="scheduledSubmittedWeeks"
                        sortKey={fillInSort.sortKey}
                        sortDir={fillInSort.sortDir}
                        onSort={fillInSort.toggleSort}
                        defaultDir="desc"
                        align="right"
                      />
                      <SortTh
                        label="因欠交補上"
                        colKey="fillInWeeks"
                        sortKey={fillInSort.sortKey}
                        sortDir={fillInSort.sortDir}
                        onSort={fillInSort.toggleSort}
                        defaultDir="desc"
                        align="right"
                      />
                      <SortTh
                        label="補上佔比"
                        colKey="fillInShare"
                        sortKey={fillInSort.sortKey}
                        sortDir={fillInSort.sortDir}
                        onSort={fillInSort.toggleSort}
                        defaultDir="desc"
                        align="right"
                        className="hide-sm"
                      />
                      <th className="hide-sm">補上週數</th>
                    </tr>
                  </thead>
                  <tbody>
                    {fillInOwnerRows.map((o) => {
                      const share = o.submittedWeeks > 0 ? o.fillInWeeks / o.submittedWeeks : null;
                      const isSelected = selectedFillInOwner === o.owner;
                      return (
                        <tr key={o.owner} className={isSelected ? "top10" : ""}>
                          <td className="song-title">
                            <button
                              type="button"
                              className="btn btn-ghost btn-sm"
                              style={{ padding: "2px 6px", fontWeight: isSelected ? 700 : 600 }}
                              onClick={() =>
                                setSelectedFillInOwner((cur) => (cur === o.owner ? "" : o.owner))
                              }
                            >
                              {o.owner}
                              {isSelected ? " ✓" : ""}
                            </button>
                          </td>
                          <td className="num">{o.submittedWeeks}</td>
                          <td className="num">{o.scheduledSubmittedWeeks}</td>
                          <td className="num">
                            {o.fillInWeeks > 0 ? (
                              <span className="fillin-chip">{o.fillInWeeks} 週</span>
                            ) : (
                              <span className="muted">0</span>
                            )}
                          </td>
                          <td className="num hide-sm">{pct(share)}</td>
                          <td className="hide-sm muted" style={{ fontSize: "0.84rem" }}>
                            {o.fillInWeekNumbers.length > 0
                              ? o.fillInWeekNumbers.map((w) => `W${w}`).join("、")
                              : "—"}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  flexWrap: "wrap",
                  gap: 8,
                  marginBottom: 8,
                }}
              >
                <h3 style={{ margin: 0 }}>
                  每週補上明細
                  {selectedFillInOwner ? `（只睇 ${selectedFillInOwner}：${filteredFillInEvents.length} 週）` : `（共 ${filteredFillInEvents.length} 週）`}
                </h3>
                {selectedFillInOwner && (
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm"
                    onClick={() => setSelectedFillInOwner("")}
                  >
                    顯示全部榜主 ✕
                  </button>
                )}
              </div>
              <div className="table-wrap">
                <table className="chart">
                  <thead>
                    <tr>
                      <th>週數</th>
                      <th>欠交／跳過榜單</th>
                      <th className="hide-sm">原定排期輪流榜</th>
                      <th>補上榜主</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredFillInEvents.map((ev) => (
                      <tr key={ev.weekId}>
                        <td className="song-title" style={{ whiteSpace: "nowrap" }}>
                          <Link href={`/rankings?year=${ev.year}&week=${ev.week}`}>
                            第 {ev.week} 週
                          </Link>
                        </td>
                        <td>
                          <div style={{ display: "flex", flexWrap: "wrap", gap: 4 }}>
                            {ev.missingRegular.map((m) => (
                              <span key={`r-${m.chartId}`} className="fillin-chip fillin-chip-miss">
                                {m.owner}（常規欠交）
                              </span>
                            ))}
                            {ev.missingRotating.map((m) => (
                              <span key={`t-${m.chartId}`} className="fillin-chip fillin-chip-miss">
                                {m.owner}（輪流欠交）
                              </span>
                            ))}
                            {ev.unlistedSkipped.map((m) => (
                              <span key={`u-${m.chartId}`} className="fillin-chip fillin-chip-muted">
                                {m.owner}（跳過／未列欠交）
                              </span>
                            ))}
                          </div>
                        </td>
                        <td className="hide-sm muted" style={{ fontSize: "0.84rem" }}>
                          {ev.scheduledRotating.map((s, idx) => (
                            <span key={s.chartId}>
                              {idx > 0 ? "、" : ""}
                              <span style={s.submitted ? undefined : { textDecoration: "line-through" }}>
                                {s.owner}
                              </span>
                            </span>
                          ))}
                        </td>
                        <td>
                          <div style={{ display: "flex", flexWrap: "wrap", gap: 4 }}>
                            {ev.fillIns.map((f) => (
                              <Link
                                key={f.chartId}
                                href={`/charts/${f.chartId}`}
                                className="fillin-chip"
                                style={{ textDecoration: "none" }}
                              >
                                ★ {f.owner}
                              </Link>
                            ))}
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </div>
      ) : (
        <>
          {tab === "all" && (
            <div className="table-wrap" style={{ marginBottom: 16 }}>
              <table className="chart">
                <thead>
                  <tr>
                    <th>榜單類別</th>
                    <th className="num">榜主數</th>
                    <th className="num">總已交／欠交</th>
                    <th className="num">整體交榜率</th>
                    <th className="num">因欠交補上</th>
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
                      <td className="num">
                        {g.key === "rotating" && g.fillIns > 0 ? (
                          <button
                            type="button"
                            className="btn btn-ghost btn-sm"
                            style={{ padding: "1px 6px" }}
                            onClick={() => setTab("fillin")}
                          >
                            <span className="fillin-chip">{g.fillIns} 人次</span>
                          </button>
                        ) : (
                          <span className="muted">—</span>
                        )}
                      </td>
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
                    sub: `${tab === "all" ? `${ownerKindLabel(o)} · ` : ""}已交 ${o.submittedWeeks}／${o.expectedWeeks} 週${o.fillInWeeks > 0 ? `（含補上 ${o.fillInWeeks} 週）` : ""}`,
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
                      {tab !== "regular" && (
                        <SortTh label="補上" colKey="fillInWeeks" sortKey={sortKey} sortDir={sortDir} onSort={toggleSort} defaultDir="desc" align="right" />
                      )}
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
                        {tab !== "regular" && (
                          <td className="num">
                            {o.fillInWeeks > 0 ? (
                              <button
                                type="button"
                                className="btn btn-ghost btn-sm"
                                style={{ padding: "1px 4px" }}
                                title={`補上週數：${o.fillInWeekNumbers.map((w) => `第 ${w} 週`).join("、")}`}
                                onClick={() => {
                                  setSelectedFillInOwner(o.owner);
                                  setTab("fillin");
                                }}
                              >
                                <span className="fillin-chip">{o.fillInWeeks}</span>
                              </button>
                            ) : (
                              <span className="muted">—</span>
                            )}
                          </td>
                        )}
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
        </>
      )}
    </div>
  );
}
