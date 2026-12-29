"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { ARTIST_TYPE_LABEL, formatPoints, type ArtistSummary, type ArtistType } from "@/lib/supabase";
import {
  SortTh,
  compareNullableNumber,
  compareNullableText,
  useTableSort,
} from "@/app/components/TableSort";

const TYPE_OPTIONS: { value: ArtistType | "all"; label: string }[] = [
  { value: "all", label: "全部" },
  { value: "male", label: "男歌手" },
  { value: "female", label: "女歌手" },
  { value: "group", label: "組合" },
  { value: "mixed", label: "合作" },
  { value: "unknown", label: "未分類" },
];

type ArtistSortKey =
  | "name"
  | "artistType"
  | "debutYear"
  | "leadCount"
  | "featuredCount"
  | "songCount"
  | "bestRank"
  | "leadPoints"
  | "featuredPoints"
  | "totalPoints";

export default function ArtistsClient({ artists }: { artists: ArtistSummary[] }) {
  const [type, setType] = useState<ArtistType | "all">("all");
  const [debutYear, setDebutYear] = useState<string>("all");
  const [query, setQuery] = useState("");
  const { sortKey, sortDir, toggleSort, setSort } = useTableSort<ArtistSortKey>("totalPoints", "desc");

  const debutYears = useMemo(
    () =>
      [...new Set(artists.map((a) => a.debutYear).filter((y): y is number => y !== null))].sort(
        (a, b) => b - a,
      ),
    [artists],
  );

  const filtered = useMemo(() => {
    const needle = query.trim().toLowerCase();
    const list = artists.filter(
      (a) =>
        (type === "all" || a.artistType === type) &&
        (debutYear === "all" ||
          (debutYear === "none" ? a.debutYear === null : a.debutYear === Number(debutYear))) &&
        (!needle || a.name.toLowerCase().includes(needle)),
    );
    return [...list].sort((a, b) => {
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
        case "leadCount":
          cmp = compareNullableNumber(a.leadCount, b.leadCount, sortDir);
          break;
        case "featuredCount":
          cmp = compareNullableNumber(a.featuredCount, b.featuredCount, sortDir);
          break;
        case "songCount":
          cmp = compareNullableNumber(a.songCount, b.songCount, sortDir);
          break;
        case "bestRank":
          cmp = compareNullableNumber(a.bestRank, b.bestRank, sortDir);
          break;
        case "leadPoints":
          cmp = compareNullableNumber(a.leadPoints, b.leadPoints, sortDir);
          break;
        case "featuredPoints":
          cmp = compareNullableNumber(a.featuredPoints, b.featuredPoints, sortDir);
          break;
        case "totalPoints":
        default:
          cmp = compareNullableNumber(a.totalPoints, b.totalPoints, sortDir);
          break;
      }
      return cmp || b.totalPoints - a.totalPoints || compareNullableText(a.name, b.name, "asc");
    });
  }, [artists, type, debutYear, sortKey, sortDir, query]);

  return (
    <>
      <div className="admin-card">
        <div className="admin-row" style={{ marginTop: 0 }}>
          <label>
            搜尋歌手
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="歌手名"
            />
          </label>
          <label>
            分類
            <select value={type} onChange={(e) => setType(e.target.value as ArtistType | "all")}>
              {TYPE_OPTIONS.map((o) => (
                <option key={o.value} value={o.value}>
                  {o.label}
                  {o.value !== "all"
                    ? `（${artists.filter((a) => a.artistType === o.value).length}）`
                    : `（${artists.length}）`}
                </option>
              ))}
            </select>
          </label>
          <label>
            出道年份
            <select value={debutYear} onChange={(e) => setDebutYear(e.target.value)}>
              <option value="all">全部年份</option>
              {debutYears.map((y) => (
                <option key={y} value={y}>{y} 年</option>
              ))}
              <option value="none">未填寫</option>
            </select>
          </label>
          <label>
            快速排序
            <select
              value={sortKey === "songCount" || sortKey === "name" || sortKey === "debutYear" ? sortKey : "totalPoints"}
              onChange={(e) => {
                const v = e.target.value as ArtistSortKey;
                setSort(v, v === "name" ? "asc" : "desc");
              }}
            >
              <option value="totalPoints">累積分數</option>
              <option value="songCount">歌曲總數</option>
              <option value="debutYear">出道年份</option>
              <option value="name">歌手名（英→筆劃）</option>
            </select>
          </label>
        </div>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 8 }}>
          <span className="muted">顯示 {filtered.length} 位歌手（點擊表頭箭嘴可按任何欄位升降序排列）</span>
          {(type !== "all" || debutYear !== "all" || query) && (
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              onClick={() => { setType("all"); setDebutYear("all"); setQuery(""); }}
            >
              清除篩選
            </button>
          )}
        </div>
      </div>

      {filtered.length === 0 ? (
        <div className="notice"><p>冇符合嘅歌手。</p></div>
      ) : (
        <div className="table-wrap">
          <table className="chart">
            <thead>
              <tr>
                <th className="num">名次</th>
                <SortTh label="歌手" colKey="name" sortKey={sortKey} sortDir={sortDir} onSort={toggleSort} defaultDir="asc" />
                <SortTh label="分類" colKey="artistType" sortKey={sortKey} sortDir={sortDir} onSort={toggleSort} defaultDir="asc" />
                <SortTh label="出道年份" colKey="debutYear" sortKey={sortKey} sortDir={sortDir} onSort={toggleSort} defaultDir="desc" align="right" className="hide-sm" />
                <SortTh label="主唱歌曲" colKey="leadCount" sortKey={sortKey} sortDir={sortDir} onSort={toggleSort} defaultDir="desc" align="right" />
                <SortTh label="合唱歌曲" colKey="featuredCount" sortKey={sortKey} sortDir={sortDir} onSort={toggleSort} defaultDir="desc" align="right" />
                <SortTh label="歌曲總數" colKey="songCount" sortKey={sortKey} sortDir={sortDir} onSort={toggleSort} defaultDir="desc" align="right" />
                <SortTh label="聯榜最高名次" colKey="bestRank" sortKey={sortKey} sortDir={sortDir} onSort={toggleSort} defaultDir="asc" align="right" className="hide-sm" />
                <SortTh label="主唱分" colKey="leadPoints" sortKey={sortKey} sortDir={sortDir} onSort={toggleSort} defaultDir="desc" align="right" className="hide-sm" />
                <SortTh label="合唱分（半分）" colKey="featuredPoints" sortKey={sortKey} sortDir={sortDir} onSort={toggleSort} defaultDir="desc" align="right" className="hide-sm" />
                <SortTh label="累積分數" colKey="totalPoints" sortKey={sortKey} sortDir={sortDir} onSort={toggleSort} defaultDir="desc" align="right" />
              </tr>
            </thead>
            <tbody>
              {filtered.map((a, idx) => (
                <tr key={a.id} className={idx === 0 && sortKey === "totalPoints" && sortDir === "desc" && a.totalPoints > 0 ? "champion top10" : ""}>
                  <td className="num muted">{idx + 1}</td>
                  <td className="song-title">
                    <Link href={`/artists/${a.id}`}>{a.name}</Link>
                  </td>
                  <td><span className="tag">{ARTIST_TYPE_LABEL[a.artistType]}</span></td>
                  <td className="num hide-sm muted">{a.debutYear ?? "—"}</td>
                  <td className="num">{a.leadCount}</td>
                  <td className="num">{a.featuredCount}</td>
                  <td className="num">{a.songCount}</td>
                  <td className="num hide-sm">{a.bestRank ?? "—"}</td>
                  <td className="num hide-sm">{formatPoints(a.leadPoints)}</td>
                  <td className="num hide-sm">{formatPoints(a.featuredPoints)}</td>
                  <td className="num"><strong>{formatPoints(a.totalPoints)}</strong></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}
