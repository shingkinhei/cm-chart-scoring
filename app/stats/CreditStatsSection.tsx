"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import {
  formatPoints,
  type CreditRole,
  type StatsCreditRow,
} from "@/lib/supabase";
import { BarChart } from "@/app/components/Charts";
import {
  SortTh,
  compareNullableNumber,
  compareNullableText,
  useTableSort,
} from "@/app/components/TableSort";

const ROLE_TABS: { key: CreditRole; short: string; label: string; awardLabel: string }[] = [
  { key: "lyricist", short: "填詞", label: "填詞", awardLabel: "作詞人" },
  { key: "composer", short: "作曲", label: "作曲", awardLabel: "作曲人" },
  { key: "arranger", short: "編曲", label: "編曲", awardLabel: "編曲人" },
  { key: "producer", short: "監製", label: "監製", awardLabel: "製作人" },
];

type CreditTabKey = CreditRole | "all";
type CreditSortKey = "name" | "totalPoints" | "songCount" | "champions" | "topSong";

function RoleTable({ rows, limit = 30 }: { rows: StatsCreditRow[]; limit?: number }) {
  const { sortKey, sortDir, toggleSort } = useTableSort<CreditSortKey>("totalPoints", "desc");

  const sorted = useMemo(() => {
    return [...rows].sort((a, b) => {
      let cmp = 0;
      switch (sortKey) {
        case "name":
          cmp = compareNullableText(a.name, b.name, sortDir);
          break;
        case "songCount":
          cmp = compareNullableNumber(a.songCount, b.songCount, sortDir);
          break;
        case "champions":
          cmp = compareNullableNumber(a.champions, b.champions, sortDir);
          break;
        case "topSong":
          cmp = compareNullableText(a.topSong, b.topSong, sortDir);
          break;
        case "totalPoints":
        default:
          cmp = compareNullableNumber(a.totalPoints, b.totalPoints, sortDir);
          break;
      }
      return cmp || b.totalPoints - a.totalPoints || compareNullableText(a.name, b.name, "asc");
    });
  }, [rows, sortKey, sortDir]);

  if (!rows.length) return <p className="muted">呢段期間未有已填寫嘅幕後資料。</p>;
  return (
    <div className="table-wrap">
      <table className="chart">
        <thead>
          <tr>
            <th className="num">名次</th>
            <SortTh label="姓名" colKey="name" sortKey={sortKey} sortDir={sortDir} onSort={toggleSort} defaultDir="asc" />
            <SortTh label="總分" colKey="totalPoints" sortKey={sortKey} sortDir={sortDir} onSort={toggleSort} defaultDir="desc" align="right" />
            <SortTh label="歌曲數" colKey="songCount" sortKey={sortKey} sortDir={sortDir} onSort={toggleSort} defaultDir="desc" align="right" />
            <SortTh label="冠軍週數" colKey="champions" sortKey={sortKey} sortDir={sortDir} onSort={toggleSort} defaultDir="desc" align="right" className="hide-sm" />
            <SortTh label="最高分歌曲" colKey="topSong" sortKey={sortKey} sortDir={sortDir} onSort={toggleSort} defaultDir="asc" className="hide-sm" />
          </tr>
        </thead>
        <tbody>
          {sorted.slice(0, limit).map((r, i) => (
            <tr key={r.name} className={i === 0 ? "champion top10" : i < 3 ? "top10" : ""}>
              <td className="num rank">{i + 1}</td>
              <td className="song-title">
                <Link href={`/credits/${encodeURIComponent(r.name)}`}>{r.name}</Link>
              </td>
              <td className="num">{formatPoints(r.totalPoints)}</td>
              <td className="num">{r.songCount}</td>
              <td className="num hide-sm">{r.champions}</td>
              <td className="hide-sm">{r.topSong ?? "—"}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export default function CreditStatsSection({
  creditRows,
}: {
  creditRows: Record<CreditRole, StatsCreditRow[]>;
}) {
  const [activeTab, setActiveTab] = useState<CreditTabKey>("lyricist");

  const activeRoleMeta = ROLE_TABS.find((t) => t.key === activeTab);

  return (
    <div>
      <div className="tab-bar" role="tablist" aria-label="幕後詞曲編監分類" style={{ marginTop: 12 }}>
        {ROLE_TABS.map((t) => {
          const count = creditRows[t.key]?.length ?? 0;
          const active = activeTab === t.key;
          return (
            <button
              key={t.key}
              type="button"
              role="tab"
              aria-selected={active}
              className={`tab-btn${active ? " active" : ""}`}
              onClick={() => setActiveTab(t.key)}
            >
              {t.short}（{t.awardLabel}）
              <span className="tab-count">{count}</span>
            </button>
          );
        })}
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === "all"}
          className={`tab-btn${activeTab === "all" ? " active" : ""}`}
          onClick={() => setActiveTab("all")}
        >
          全部四項
        </button>
      </div>

      {activeTab === "all" ? (
        <div style={{ display: "flex", flexDirection: "column", gap: 20 }}>
          {ROLE_TABS.map((t) => (
            <div key={t.key}>
              <h3 style={{ marginBottom: 8 }}>
                {t.awardLabel}（{t.label}・{creditRows[t.key].length} 位）
              </h3>
              <RoleTable rows={creditRows[t.key]} limit={20} />
            </div>
          ))}
        </div>
      ) : activeRoleMeta ? (
        <div>
          {creditRows[activeRoleMeta.key].length > 0 && (
            <BarChart
              title={`頭 10 位${activeRoleMeta.awardLabel}（${activeRoleMeta.label}）總分`}
              items={creditRows[activeRoleMeta.key].slice(0, 10).map((r) => ({
                label: r.name,
                sub: `${r.songCount} 首${r.champions > 0 ? ` · ${r.champions} 冠` : ""}`,
                value: r.totalPoints,
                href: `/credits/${encodeURIComponent(r.name)}`,
              }))}
            />
          )}
          <RoleTable rows={creditRows[activeRoleMeta.key]} limit={50} />
        </div>
      ) : null}
    </div>
  );
}
