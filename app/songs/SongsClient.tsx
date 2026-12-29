"use client";
import Link from "next/link";
import { useMemo, useState } from "react";
import { ARTIST_TYPE_LABEL, splitCollaborators, type CreditRole, type SongSummary } from "@/lib/supabase";
import { compareEnThenStroke } from "@/lib/sort";

const CREDIT_ROLE_OPTIONS: { value: "all" | CreditRole; label: string }[] = [
  { value: "all", label: "全部幕後（詞/曲/編/監）" },
  { value: "lyricist", label: "作詞（詞）" },
  { value: "composer", label: "作曲（曲）" },
  { value: "arranger", label: "編曲（編）" },
  { value: "producer", label: "監製（監）" },
];

export default function SongsClient({ songs, years, artists }: { songs: SongSummary[]; years: number[]; artists: string[] }) {
  const [q, setQ] = useState("");
  const [year, setYear] = useState("");
  const [artist, setArtist] = useState("");
  const [type, setType] = useState("");
  const [creditRole, setCreditRole] = useState<"all" | CreditRole>("all");
  const [creditName, setCreditName] = useState("");
  const [sort, setSort] = useState<"points" | "title" | "release">("points");
  const [language, setLanguage] = useState("");

  const sortedArtists = useMemo(
    () => [...artists].sort((a, b) => compareEnThenStroke(a, b)),
    [artists],
  );

  // Collect all unique credited names for autocomplete (sorted English A-Z -> Chinese strokes)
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
    return filtered.sort((a, b) =>
      sort === "title"
        ? compareEnThenStroke(a.title, b.title)
        : sort === "release"
          ? (b.releaseYear ?? 0) - (a.releaseYear ?? 0) ||
            (b.releaseDate ?? "").localeCompare(a.releaseDate ?? "") ||
            compareEnThenStroke(a.title, b.title)
          : b.cumulativePoints - a.cumulativePoints || compareEnThenStroke(a.title, b.title),
    );
  }, [songs, q, year, artist, type, creditRole, creditName, sort, language]);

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
          <label>排序
            <select value={sort} onChange={(e) => setSort(e.target.value as "points" | "title" | "release")}>
              <option value="points">累計分數</option>
              <option value="title">歌名（英→筆劃）</option>
              <option value="release">派台日期</option>
            </select>
          </label>
        </div>
        <datalist id="song-credit-names">
          {creditSuggestions.map((name) => <option key={name} value={name} />)}
        </datalist>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 8 }}>
          <p className="muted" style={{ margin: 0 }}>共 {rows.length} 首</p>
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
              <th>歌曲</th>
              <th>主唱</th>
              <th className="hide-sm">合唱</th>
              <th className="hide-sm">作詞</th>
              <th className="hide-sm">作曲</th>
              <th className="hide-sm">編曲</th>
              <th className="hide-sm">監製</th>
              <th>分類</th>
              <th className="num">累計分</th>
              <th className="num hide-sm">冠軍</th>
              <th className="num hide-sm">上榜週數</th>
              <th className="num">最佳名次</th>
              <th className="num hide-sm">推出年份</th>
              <th className="hide-sm">語言</th>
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
