"use client";
import Link from "next/link";
import { useMemo, useState } from "react";
import { ARTIST_TYPE_LABEL, splitCollaborators, type CreditRole, type SongSummary } from "@/lib/supabase";
import { compareEnThenStroke } from "@/lib/sort";
import {
  SortTh,
  compareNullableNumber,
  compareNullableText,
  useTableSort,
} from "@/app/components/TableSort";

const CREDIT_ROLE_OPTIONS: { value: "all" | CreditRole; label: string }[] = [
  { value: "all", label: "全部幕後（詞/曲/編/監）" },
  { value: "lyricist", label: "作詞（詞）" },
  { value: "composer", label: "作曲（曲）" },
  { value: "arranger", label: "編曲（編）" },
  { value: "producer", label: "監製（監）" },
];

type SongSortKey =
  | "title"
  | "artist"
  | "collaborators"
  | "lyricist"
  | "composer"
  | "arranger"
  | "producer"
  | "artistType"
  | "cumulativePoints"
  | "champions"
  | "weeksCharted"
  | "bestRank"
  | "releaseYear"
  | "language";

export default function SongsClient({ songs, years, artists }: { songs: SongSummary[]; years: number[]; artists: string[] }) {
  const [q, setQ] = useState("");
  const [year, setYear] = useState("");
  const [artist, setArtist] = useState("");
  const [type, setType] = useState("");
  const [creditRole, setCreditRole] = useState<"all" | CreditRole>("all");
  const [creditName, setCreditName] = useState("");
  const [language, setLanguage] = useState("");
  const { sortKey, sortDir, toggleSort, setSort } = useTableSort<SongSortKey>("cumulativePoints", "desc");

  const sortedArtists = useMemo(
    () => [...artists].sort((a, b) => compareEnThenStroke(a, b)),
    [artists],
  );

  const creditSuggestions = useMemo(() => {
    const map = new Map<string, string>();
    const roles: CreditRole[] =
      creditRole === "all" ? ["lyricist", "composer", "arranger", "producer"] : [creditRole];
    for (const s of songs) {
      for (const r of roles) {
        for (const name of splitCollaborators(s[r])) {
          const key = name.trim().toLowerCase();
          if (key && !map.has(key)) map.set(key, name.trim());
        }
      }
    }
    return [...map.values()].sort((a, b) => compareEnThenStroke(a, b));
  }, [songs, creditRole]);

  const rows = useMemo(() => {
    const needle = q.trim().toLowerCase();
    const creditNeedle = creditName.trim().toLowerCase();
    const filtered = songs.filter((s) => {
      if (needle) {
        const hay = [
          s.title,
          s.artist,
          s.collaborators ?? "",
          s.lyricist ?? "",
          s.composer ?? "",
          s.arranger ?? "",
          s.producer ?? "",
        ].join(" ").toLowerCase();
        if (!hay.includes(needle)) return false;
      }
      if (creditNeedle) {
        const fields =
          creditRole === "all"
            ? [s.lyricist, s.composer, s.arranger, s.producer]
            : [s[creditRole]];
        const matched = fields.some((f) => (f ?? "").toLowerCase().includes(creditNeedle));
        if (!matched) return false;
      }
      if (year && s.releaseYear !== Number(year)) return false;
      if (language && s.language !== language) return false;
      if (artist && s.artist !== artist) return false;
      if (type && s.artistType !== type) return false;
      return true;
    });

    return [...filtered].sort((a, b) => {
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
        case "lyricist":
          cmp = compareNullableText(a.lyricist, b.lyricist, sortDir);
          break;
        case "composer":
          cmp = compareNullableText(a.composer, b.composer, sortDir);
          break;
        case "arranger":
          cmp = compareNullableText(a.arranger, b.arranger, sortDir);
          break;
        case "producer":
          cmp = compareNullableText(a.producer, b.producer, sortDir);
          break;
        case "artistType":
          cmp = compareNullableText(ARTIST_TYPE_LABEL[a.artistType], ARTIST_TYPE_LABEL[b.artistType], sortDir);
          break;
        case "champions":
          cmp = compareNullableNumber(a.champions, b.champions, sortDir);
          break;
        case "weeksCharted":
          cmp = compareNullableNumber(a.weeksCharted, b.weeksCharted, sortDir);
          break;
        case "bestRank":
          cmp = compareNullableNumber(a.bestRank, b.bestRank, sortDir);
          break;
        case "releaseYear":
          cmp =
            compareNullableNumber(a.releaseYear, b.releaseYear, sortDir) ||
            compareNullableText(a.releaseDate, b.releaseDate, sortDir);
          break;
        case "language":
          cmp = compareNullableText(a.language, b.language, sortDir);
          break;
        case "cumulativePoints":
        default:
          cmp = compareNullableNumber(a.cumulativePoints, b.cumulativePoints, sortDir);
          break;
      }
      return cmp || b.cumulativePoints - a.cumulativePoints || compareEnThenStroke(a.title, b.title);
    });
  }, [songs, q, year, artist, type, creditRole, creditName, sortKey, sortDir, language]);

  return (
    <>
      <div className="admin-card">
        <div className="admin-row">
          <label style={{ minWidth: 210 }}>搜尋歌名／歌手／詞曲編監
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="歌名、歌手或幕後姓名" />
          </label>
          <label>推出年份
            <select value={year} onChange={(e) => setYear(e.target.value)}>
              <option value="">全部年份</option>
              {years.map((y) => <option key={y} value={y}>{y} 年</option>)}
            </select>
          </label>
          <label>歌手
            <select value={artist} onChange={(e) => setArtist(e.target.value)}>
              <option value="">全部歌手</option>
              {sortedArtists.map((a) => <option key={a} value={a}>{a}</option>)}
            </select>
          </label>
          <label>分類
            <select value={type} onChange={(e) => setType(e.target.value)}>
              <option value="">全部</option>
              <option value="male">男歌手</option>
              <option value="female">女歌手</option>
              <option value="group">組合</option>
              <option value="mixed">合作</option>
              <option value="unknown">未分類</option>
            </select>
          </label>
          <label>幕後崗位
            <select value={creditRole} onChange={(e) => setCreditRole(e.target.value as "all" | CreditRole)}>
              {CREDIT_ROLE_OPTIONS.map((o) => (
                <option key={o.value} value={o.value}>{o.label}</option>
              ))}
            </select>
          </label>
          <label>幕後姓名（詞／曲／編／監）
            <input
              list="song-credit-names"
              value={creditName}
              onChange={(e) => setCreditName(e.target.value)}
              placeholder="例如 林家謙、黃偉文"
            />
          </label>
          <label>語言
            <select value={language} onChange={(e) => setLanguage(e.target.value)}>
              <option value="">全部語言</option>
              {[...new Set(songs.map((s) => s.language).filter(Boolean))].sort().map((l) => <option key={l} value={l as string}>{l}</option>)}
            </select>
          </label>
          <label>快速排序
            <select
              value={sortKey === "title" || sortKey === "releaseYear" || sortKey === "bestRank" ? sortKey : "cumulativePoints"}
              onChange={(e) => {
                const v = e.target.value as SongSortKey;
                setSort(v, v === "title" || v === "bestRank" ? "asc" : "desc");
              }}
            >
              <option value="cumulativePoints">累計分數</option>
              <option value="title">歌名（英→筆劃）</option>
              <option value="releaseYear">推出年份</option>
              <option value="bestRank">最佳名次</option>
            </select>
          </label>
        </div>
        <datalist id="song-credit-names">
          {creditSuggestions.map((name) => <option key={name} value={name} />)}
        </datalist>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 8 }}>
          <p className="muted" style={{ margin: 0 }}>共 {rows.length} 首（點擊表頭箭嘴可按任何欄位升降序排列）</p>
          {(q || year || artist || type || creditName || language) && (
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              onClick={() => {
                setQ(""); setYear(""); setArtist(""); setType("");
                setCreditRole("all"); setCreditName(""); setLanguage("");
              }}
            >
              清除篩選
            </button>
          )}
        </div>
      </div>

      {rows.length === 0 ? (
        <div className="notice"><p>冇符合篩選嘅歌曲。</p></div>
      ) : (
        <div className="table-wrap">
          <table className="chart">
            <thead><tr>
              <SortTh label="歌曲" colKey="title" sortKey={sortKey} sortDir={sortDir} onSort={toggleSort} defaultDir="asc" />
              <SortTh label="主唱" colKey="artist" sortKey={sortKey} sortDir={sortDir} onSort={toggleSort} defaultDir="asc" />
              <SortTh label="合唱" colKey="collaborators" sortKey={sortKey} sortDir={sortDir} onSort={toggleSort} defaultDir="asc" className="hide-sm" />
              <SortTh label="作詞" colKey="lyricist" sortKey={sortKey} sortDir={sortDir} onSort={toggleSort} defaultDir="asc" className="hide-sm" />
              <SortTh label="作曲" colKey="composer" sortKey={sortKey} sortDir={sortDir} onSort={toggleSort} defaultDir="asc" className="hide-sm" />
              <SortTh label="編曲" colKey="arranger" sortKey={sortKey} sortDir={sortDir} onSort={toggleSort} defaultDir="asc" className="hide-sm" />
              <SortTh label="監製" colKey="producer" sortKey={sortKey} sortDir={sortDir} onSort={toggleSort} defaultDir="asc" className="hide-sm" />
              <SortTh label="分類" colKey="artistType" sortKey={sortKey} sortDir={sortDir} onSort={toggleSort} defaultDir="asc" />
              <SortTh label="累計分" colKey="cumulativePoints" sortKey={sortKey} sortDir={sortDir} onSort={toggleSort} defaultDir="desc" align="right" />
              <SortTh label="冠軍" colKey="champions" sortKey={sortKey} sortDir={sortDir} onSort={toggleSort} defaultDir="desc" align="right" className="hide-sm" />
              <SortTh label="上榜週數" colKey="weeksCharted" sortKey={sortKey} sortDir={sortDir} onSort={toggleSort} defaultDir="desc" align="right" className="hide-sm" />
              <SortTh label="最佳名次" colKey="bestRank" sortKey={sortKey} sortDir={sortDir} onSort={toggleSort} defaultDir="asc" align="right" />
              <SortTh label="推出年份" colKey="releaseYear" sortKey={sortKey} sortDir={sortDir} onSort={toggleSort} defaultDir="desc" align="right" className="hide-sm" />
              <SortTh label="語言" colKey="language" sortKey={sortKey} sortDir={sortDir} onSort={toggleSort} defaultDir="asc" className="hide-sm" />
            </tr></thead>
            <tbody>
              {rows.map((s) => (
                <tr key={s.id}>
                  <td className="song-title"><Link href={`/songs/${s.id}`}>{s.title}</Link></td>
                  <td>{s.artist}</td>
                  <td className="hide-sm muted">{s.collaborators ?? "—"}</td>
                  <td className="hide-sm muted">{s.lyricist ?? "—"}</td>
                  <td className="hide-sm muted">{s.composer ?? "—"}</td>
                  <td className="hide-sm muted">{s.arranger ?? "—"}</td>
                  <td className="hide-sm muted">{s.producer ?? "—"}</td>
                  <td><span className="tag">{ARTIST_TYPE_LABEL[s.artistType]}</span></td>
                  <td className="num">{s.cumulativePoints}</td>
                  <td className="num hide-sm">{s.champions}</td>
                  <td className="num hide-sm">{s.weeksCharted}</td>
                  <td className="num">{s.bestRank ?? "—"}</td>
                  <td className="num hide-sm">{s.releaseYear ?? "—"}</td>
                  <td className="hide-sm">{s.language ?? "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}
