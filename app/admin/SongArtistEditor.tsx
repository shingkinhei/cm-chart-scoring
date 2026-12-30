"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import {
  fetchCreditConfig, normalizeTitle, splitCollaborators,
  type CreditPerson, type CreditPersonAlias,
} from "@/lib/supabase";

type CreditPick = { id: number | null; name: string };

type Artist = { id: number; name: string; artist_type?: string | null; debut_year?: number | null };
type Song = {
  id: number; title: string; normalized_title: string;
  primary_artist_id: number; collaborators: string | null;
  release_date?: string | null; release_year?: number | null;
  composer?: string | null; lyricist?: string | null;
  arranger?: string | null; producer?: string | null;
};

const CREDIT_FIELDS = [
  { key: "composer", label: "作曲人（曲）" },
  { key: "lyricist", label: "作詞人（詞）" },
  { key: "arranger", label: "編曲人（編）" },
  { key: "producer", label: "監製／製作人（監）" },
] as const;
type CreditKey = (typeof CREDIT_FIELDS)[number]["key"];

const ARTIST_TYPES = [
  { value: "male", label: "男歌手" },
  { value: "female", label: "女歌手" },
  { value: "group", label: "組合" },
  { value: "mixed", label: "合作" },
  { value: "unknown", label: "未分類" },
] as const;

const MAX_RESULTS = 30;

export default function SongArtistEditor({
  supabase, artists, songs, onChanged,
}: {
  supabase: SupabaseClient;
  artists: Artist[];
  songs: Song[];
  onChanged: () => Promise<void> | void;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  // ---- song editing ----
  const [songQuery, setSongQuery] = useState("");
  const [songId, setSongId] = useState<number | null>(null);
  const [title, setTitle] = useState("");
  const [primaryName, setPrimaryName] = useState("");
  const [featuredText, setFeaturedText] = useState("");
  const [releaseYear, setReleaseYear] = useState("");
  const [credits, setCredits] = useState<Record<CreditKey, CreditPick[]>>({
    composer: [], lyricist: [], arranger: [], producer: [],
  });
  const [creditQuery, setCreditQuery] = useState<Record<CreditKey, string>>({
    composer: "", lyricist: "", arranger: "", producer: "",
  });

  // ---- artist editing ----
  const [artistQuery, setArtistQuery] = useState("");
  const [artistId, setArtistId] = useState<number | null>(null);
  const [artistName, setArtistName] = useState("");
  const [artistType, setArtistType] = useState<string>("unknown");
  const [debutYear, setDebutYear] = useState("");

  // 詞／曲／編／監 config: canonical people + aliases for suggestions,
  // and per-song config links so the editor shows canonical names
  // (saving the text then re-syncs links via the DB trigger).
  const [creditPeople, setCreditPeople] = useState<CreditPerson[]>([]);
  const [creditAliases, setCreditAliases] = useState<CreditPersonAlias[]>([]);
  const [creditConfigAvailable, setCreditConfigAvailable] = useState(false);
  const [configCreditsBySong, setConfigCreditsBySong] = useState<
    Map<number, Partial<Record<CreditKey, CreditPick[]>>>>(new Map());
  const loadCreditConfig = async () => {
    const config = await fetchCreditConfig(supabase);
    setCreditConfigAvailable(config.available);
    if (!config.available) return;
    setCreditPeople(config.people);
    setCreditAliases(config.aliases);
    const personById = new Map(config.people.map((person) => [person.id, person]));
    const bySong = new Map<number, Partial<Record<CreditKey, CreditPick[]>>>();
    for (const link of [...config.links]
      .sort((a, b) => a.sort_order - b.sort_order || a.person_id - b.person_id)) {
      const person = personById.get(link.person_id);
      if (!person) continue;
      const byRole = bySong.get(link.song_id) ??
        bySong.set(link.song_id, {}).get(link.song_id)!;
      const picks = byRole[link.role] ?? (byRole[link.role] = []);
      if (!picks.some((pick) => pick.id === person.id)) picks.push({ id: person.id, name: person.name });
    }
    setConfigCreditsBySong(bySong);
  };
  useEffect(() => { void loadCreditConfig(); }, [supabase]); // eslint-disable-line react-hooks/exhaustive-deps
  const creditPersonBySpelling = useMemo(() => {
    const map = new Map<string, CreditPerson>();
    for (const person of creditPeople) map.set(normalizeTitle(person.name), person);
    for (const alias of creditAliases) {
      const person = creditPeople.find((p) => p.id === alias.person_id);
      if (person) map.set(normalizeTitle(alias.alias), person);
    }
    return map;
  }, [creditPeople, creditAliases]);

  const artistNameById = useMemo(
    () => new Map(artists.map((a) => [a.id, a.name])), [artists]);
  const song = songs.find((s) => s.id === songId) ?? null;
  const artist = artists.find((a) => a.id === artistId) ?? null;

  const songResults = useMemo(() => {
    const needle = normalizeTitle(songQuery);
    if (!needle) return [];
    return songs.filter((s) =>
      normalizeTitle(s.title).includes(needle) ||
      normalizeTitle(artistNameById.get(s.primary_artist_id) ?? "").includes(needle) ||
      normalizeTitle(s.collaborators ?? "").includes(needle) ||
      CREDIT_FIELDS.some(({ key }) =>
        normalizeTitle(s[key] ?? "").includes(needle)),
    ).slice(0, MAX_RESULTS);
  }, [songs, songQuery, artistNameById]);

  const artistResults = useMemo(() => {
    const needle = normalizeTitle(artistQuery);
    if (!needle) return [];
    return artists.filter((a) => normalizeTitle(a.name).includes(needle))
      .slice(0, MAX_RESULTS);
  }, [artists, artistQuery]);

  function fail(msg: string) { setError(msg); setMessage(null); }

  function selectSong(s: Song) {
    setSongId(s.id);
    setTitle(s.title);
    setPrimaryName(artistNameById.get(s.primary_artist_id) ?? "");
    setFeaturedText(s.collaborators ?? "");
    setReleaseYear(
      s.release_year ? String(s.release_year)
        : s.release_date ? s.release_date.slice(0, 4) : "");
    const configCredits = configCreditsBySong.get(s.id);
    const picksFor = (key: CreditKey): CreditPick[] =>
      configCredits?.[key]?.length ? configCredits[key]! :
      splitCollaborators(s[key]).map((name) => {
        const person = creditPersonBySpelling.get(normalizeTitle(name));
        return person ? { id: person.id, name: person.name } : { id: null, name };
      });
    setCredits({
      composer: picksFor("composer"), lyricist: picksFor("lyricist"),
      arranger: picksFor("arranger"), producer: picksFor("producer"),
    });
    setCreditQuery({ composer: "", lyricist: "", arranger: "", producer: "" });
    setError(null); setMessage(null);
  }

  function selectArtist(a: Artist) {
    setArtistId(a.id);
    setArtistName(a.name);
    setArtistType(a.artist_type ?? "unknown");
    setDebutYear(a.debut_year ? String(a.debut_year) : "");
    setError(null); setMessage(null);
  }

  /** Resolve an artist by exact (normalised) name, creating it if new. */
  async function ensureArtist(name: string): Promise<Artist> {
    const existing = artists.find(
      (a) => normalizeTitle(a.name) === normalizeTitle(name));
    if (existing) return existing;
    let { data, error: err } = await supabase
      .from("artists")
      .upsert({ name }, { onConflict: "name" })
      .select("id, name, artist_type, debut_year")
      .single();
    if (err && /debut_year|column|schema cache/i.test(err.message)) {
      ({ data, error: err } = await supabase
        .from("artists")
        .upsert({ name }, { onConflict: "name" })
        .select("id, name, artist_type")
        .single());
    }
    if (err) throw new Error(`儲存歌手「${name}」失敗：${err.message}`);
    return data as Artist;
  }

  async function saveSong() {
    if (!song) { fail("請先搜尋同揀一首歌。"); return; }
    const newTitle = title.trim();
    const newPrimary = primaryName.trim();
    if (!newTitle) { fail("歌名唔可以空白。"); return; }
    if (!newPrimary) { fail("主唱歌手唔可以空白。"); return; }
    let year: number | null = null;
    if (releaseYear.trim()) {
      year = Number(releaseYear.trim());
      if (!Number.isInteger(year) || year < 1900 || year > 2100) {
        fail("推出年份要係 1900–2100 之間嘅整數，或者留空。");
        return;
      }
    }
    const featuredNames = [...new Map(
      splitCollaborators(featuredText)
        .filter((n) => normalizeTitle(n) !== normalizeTitle(newPrimary))
        .map((n) => [normalizeTitle(n), n] as const),
    ).values()];

    setBusy(true); setError(null); setMessage(null);
    try {
      const primary = await ensureArtist(newPrimary);
      const featured: Artist[] = [];
      for (const name of featuredNames) featured.push(await ensureArtist(name));

      const clash = songs.find((s) =>
        s.id !== song.id &&
        s.normalized_title === normalizeTitle(newTitle) &&
        s.primary_artist_id === primary.id);
      if (clash) {
        fail(`${primary.name} 已經有一首同名歌曲「${clash.title}」（#${clash.id}），改完會同佢重複，請先處理重複歌曲。`);
        return;
      }

      // Resolve picker selections to config people (creating new ones),
      // then derive the songs.* text columns from canonical names so
      // config, text columns, list/detail and stats all agree.
      const resolvedCredits = {} as Record<CreditKey, CreditPick[]>;
      for (const { key } of CREDIT_FIELDS) {
        const picks: CreditPick[] = [];
        for (const pick of [...new Map(credits[key].map((x) => [normalizeTitle(x.name), x] as const)).values()]) {
          const known = pick.id !== null
            ? creditPeople.find((person) => person.id === pick.id)
            : creditPersonBySpelling.get(normalizeTitle(pick.name));
          if (known) {
            if (!picks.some((x) => x.id === known.id)) picks.push({ id: known.id, name: known.name });
          } else if (creditConfigAvailable) {
            const { data, error: personErr } = await supabase.from("credit_people")
              .insert({ name: pick.name, normalized_name: normalizeTitle(pick.name) })
              .select("id, name, normalized_name, artist_id, note").single();
            if (personErr) throw new Error(`新增幕後人「${pick.name}」失敗：${personErr.message}`);
            picks.push({ id: (data as CreditPerson).id, name: (data as CreditPerson).name });
          } else if (!picks.some((x) => normalizeTitle(x.name) === normalizeTitle(pick.name))) {
            picks.push(pick);
          }
        }
        resolvedCredits[key] = picks;
      }
      const creditValues = Object.fromEntries(CREDIT_FIELDS.map(({ key }) => {
        const names = resolvedCredits[key].map((pick) => pick.name);
        return [key, names.length ? names.join(" / ") : null];
      })) as Record<CreditKey, string | null>;
      const baseUpdate = {
        title: newTitle,
        normalized_title: normalizeTitle(newTitle),
        primary_artist_id: primary.id,
        collaborators: featured.length
          ? featured.map((a) => a.name).join(" / ") : null,
        release_year: year,
      };
      let creditsSaved = true;
      let { error: err } = await supabase.from("songs")
        .update({ ...baseUpdate, ...creditValues }).eq("id", song.id);
      if (err && /composer|lyricist|arranger|producer|column|schema cache/i.test(err.message)) {
        // Credits columns not created yet (supabase/song-credits.sql):
        // save the rest and tell the admin, instead of losing the edit.
        creditsSaved = false;
        ({ error: err } = await supabase.from("songs")
          .update(baseUpdate).eq("id", song.id));
      }
      if (err) { fail(`儲存歌曲失敗：${err.message}`); return; }
      if (creditsSaved && creditConfigAvailable) {
        const { error: delCreditErr } = await supabase.from("song_credits")
          .delete().eq("song_id", song.id);
        if (delCreditErr) { fail(`歌曲已儲存，但同步幕後 config 連結失敗：${delCreditErr.message}`); return; }
        const linkRows = CREDIT_FIELDS.flatMap(({ key }) =>
          resolvedCredits[key].filter((pick) => pick.id !== null)
            .map((pick, i) => ({ song_id: song.id, person_id: pick.id!, role: key, sort_order: i + 1 })));
        if (linkRows.length) {
          const { error: linkCreditErr } = await supabase.from("song_credits").insert(linkRows);
          if (linkCreditErr) { fail(`歌曲已儲存，但寫入幕後 config 連結失敗：${linkCreditErr.message}`); return; }
        }
        setCredits(resolvedCredits);
        await loadCreditConfig();
      }

      // Sync song_artists: primary row + featured rows (half points are
      // applied at scoring time from role, share stays 1 as elsewhere).
      const featuredIds = featured.map((a) => a.id);
      let deleteQuery = supabase.from("song_artists").delete()
        .eq("song_id", song.id).neq("role", "primary");
      if (featuredIds.length)
        deleteQuery = deleteQuery.not("artist_id", "in", `(${featuredIds.join(",")})`);
      const { error: delFeatErr } = await deleteQuery;
      if (delFeatErr) { fail(`歌曲已儲存，但移除舊合唱對應失敗：${delFeatErr.message}`); return; }

      const { error: delPrimErr } = await supabase.from("song_artists").delete()
        .eq("song_id", song.id).eq("role", "primary").neq("artist_id", primary.id);
      if (delPrimErr) { fail(`歌曲已儲存，但移除舊主唱對應失敗：${delPrimErr.message}`); return; }

      const { error: linkErr } = await supabase.from("song_artists").upsert(
        [
          { song_id: song.id, artist_id: primary.id, role: "primary", share: 1 },
          ...featured.map((a) => ({
            song_id: song.id, artist_id: a.id, role: "featured", share: 1,
          })),
        ],
        { onConflict: "song_id,artist_id" },
      );
      if (linkErr) { fail(`歌曲已儲存，但歌手對應同步失敗：${linkErr.message}`); return; }

      await onChanged();
      setMessage(
        `已儲存「${newTitle}」— 主唱 ${primary.name}` +
        (featured.length ? `、合唱 ${featured.map((a) => a.name).join("、")}` : "、冇合唱") +
        (year ? `、${year} 年推出` : "、推出年份留空") +
        (creditsSaved
          ? "。詞／曲／編／監已儲存並同步幕後 config。"
          : "。注意：詞／曲／編／監欄位尚未建立，未能儲存幕後資料，請先喺 Supabase SQL Editor 執行 supabase/song-credits.sql。"));
    } catch (err) {
      fail(err instanceof Error ? err.message : "儲存失敗，請再試。");
    } finally {
      setBusy(false);
    }
  }

  async function saveArtist() {
    if (!artist) { fail("請先搜尋同揀一位歌手。"); return; }
    const newName = artistName.trim();
    if (!newName) { fail("歌手名唔可以空白。"); return; }
    let debut: number | null = null;
    if (debutYear.trim()) {
      debut = Number(debutYear.trim());
      if (!Number.isInteger(debut) || debut < 1900 || debut > 2100) {
        fail("出道年份要係 1900–2100 之間嘅整數，或者留空。");
        return;
      }
    }
    const clash = artists.find((a) =>
      a.id !== artist.id && normalizeTitle(a.name) === normalizeTitle(newName));
    if (clash) {
      fail(`已經有歌手叫「${clash.name}」（#${clash.id}），改名會重複；如要合併兩位歌手，請用設定頁嘅歌手歌曲對應逐首轉移。`);
      return;
    }
    setBusy(true); setError(null); setMessage(null);
    try {
      let debutSaved = true;
      let { error: err } = await supabase.from("artists")
        .update({ name: newName, artist_type: artistType, debut_year: debut })
        .eq("id", artist.id);
      if (err && /debut_year|column|schema cache/i.test(err.message)) {
        debutSaved = false;
        ({ error: err } = await supabase.from("artists")
          .update({ name: newName, artist_type: artistType })
          .eq("id", artist.id));
      }
      if (err) { fail(`儲存歌手失敗：${err.message}`); return; }

      // Keep legacy collaborators text in sync when the name changes,
      // so featured credits still match this artist by name.
      if (normalizeTitle(newName) !== normalizeTitle(artist.name)) {
        const affected = songs.filter((s) =>
          splitCollaborators(s.collaborators)
            .some((n) => normalizeTitle(n) === normalizeTitle(artist.name)));
        for (const s of affected) {
          const names = splitCollaborators(s.collaborators).map((n) =>
            normalizeTitle(n) === normalizeTitle(artist.name) ? newName : n);
          const { error: textErr } = await supabase.from("songs")
            .update({ collaborators: names.join(" / ") }).eq("id", s.id);
          if (textErr) {
            fail(`歌手已儲存，但更新「${s.title}」合唱文字失敗：${textErr.message}`);
            return;
          }
        }
      }
      await onChanged();
      const typeLabel = ARTIST_TYPES.find((t) => t.value === artistType)?.label;
      setMessage(`已儲存歌手「${newName}」（${typeLabel}${debut ? `・${debut} 年出道` : "・出道年份留空"}）。` +
        (debutSaved ? "" : "注意：debut_year 欄位尚未建立，出道年份未能儲存，請先喺 Supabase SQL Editor 執行 supabase/artist-debut-year.sql。"));
    } catch (err) {
      fail(err instanceof Error ? err.message : "儲存失敗，請再試。");
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <section className="admin-card" id="admin-songs">
        <h2>歌曲（修改歌曲資料）</h2>
        <p className="muted">
          搜尋歌名／主唱／合唱／幕後姓名揀歌，改歌名、主唱、合唱歌手（用「/」分隔多位，
          冇就留空；新歌手名會自動建立）、推出年份同幕後資料
          （作曲／作詞／編曲／監製由幕後 config 多選，搜尋姓名／別名加入，新名儲存後自動建立；歌曲文字欄會同步 canonical 名，幕後統計平分）。
          儲存會同步歌手對應表，合唱計半分。公開頁：<Link href="/songs">歌曲列表 →</Link>
        </p>
        {error && <p className="admin-error">{error}</p>}
        {message && <p className="admin-success">{message}</p>}
        <div className="admin-row">
          <label>搜尋歌曲
            <input
              value={songQuery} placeholder="歌名或歌手名"
              onChange={(e) => setSongQuery(e.target.value)}
            />
          </label>
          <span className="muted">
            {songQuery.trim()
              ? `搵到 ${songResults.length} 首${songResults.length === MAX_RESULTS ? "（只顯示頭 30 首，請收窄搜尋）" : ""}`
              : `共 ${songs.length} 首歌`}
          </span>
        </div>
        {songResults.length > 0 && (
          <ul className="admin-chart-list">
            {songResults.map((s) => (
              <li key={s.id}>
                <span>
                  {s.title}
                  <span className="muted">
                    （{artistNameById.get(s.primary_artist_id) ?? "—"}
                    {s.collaborators ? ` feat. ${s.collaborators}` : ""}
                    {s.release_year ? `・${s.release_year}` : ""}）
                  </span>
                </span>
                <button type="button" disabled={busy} onClick={() => selectSong(s)}>
                  {songId === s.id ? "編輯中" : "揀呢首"}
                </button>
              </li>
            ))}
          </ul>
        )}
        {song && (
          <div className="admin-row">
            <label>歌名
              <input value={title} onChange={(e) => setTitle(e.target.value)} />
            </label>
            <label>主唱歌手
              <input
                list="song-artist-editor-artists" value={primaryName}
                onChange={(e) => setPrimaryName(e.target.value)}
              />
            </label>
            <label>合唱歌手（/ 分隔，可留空）
              <input
                value={featuredText} placeholder="例如 Serrini / 陳蕾"
                onChange={(e) => setFeaturedText(e.target.value)}
              />
            </label>
            <label>推出年份
              <input
                type="number" min={1900} max={2100} value={releaseYear}
                placeholder="留空 = 未知" style={{ width: 110 }}
                onChange={(e) => setReleaseYear(e.target.value)}
              />
            </label>
            {CREDIT_FIELDS.map(({ key, label }) => {
              const query = creditQuery[key].trim();
              const needle = normalizeTitle(query);
              const results = needle ? creditPeople.filter((person) =>
                !credits[key].some((pick) => pick.id === person.id) &&
                (normalizeTitle(person.name).includes(needle) ||
                 creditAliases.some((a) => a.person_id === person.id && normalizeTitle(a.alias).includes(needle))))
                .slice(0, 8) : [];
              const exact = query && creditPersonBySpelling.has(needle);
              return (
              <div key={key} style={{ minWidth: 240 }}>
                <span>{label}（config 多選）</span>
                <div>
                  {credits[key].map((pick, i) => (
                    <span key={`${pick.id ?? pick.name}-${i}`} className="tag" style={{ marginRight: 4 }}>
                      {pick.name}{pick.id === null ? "（新）" : ""}
                      <button type="button" aria-label={`移除${pick.name}`} disabled={busy}
                        onClick={() => setCredits((c) => ({ ...c, [key]: c[key].filter((_, j) => j !== i) }))}>×</button>
                    </span>
                  ))}
                  {credits[key].length === 0 && <span className="muted">未填</span>}
                </div>
                <input value={creditQuery[key]} placeholder="搜尋幕後人／別名"
                  onChange={(e) => setCreditQuery((q) => ({ ...q, [key]: e.target.value }))} />
                {results.map((person) => (
                  <button key={person.id} type="button" disabled={busy}
                    onClick={() => { setCredits((c) => ({ ...c, [key]: [...c[key], { id: person.id, name: person.name }] })); setCreditQuery((q) => ({ ...q, [key]: "" })); }}>
                    ＋{person.name}
                  </button>
                ))}
                {query && !exact && (
                  <button type="button" disabled={busy}
                    onClick={() => { setCredits((c) => ({ ...c, [key]: [...c[key], { id: null, name: query }] })); setCreditQuery((q) => ({ ...q, [key]: "" })); }}>
                    ＋新增「{query}」
                  </button>
                )}
              </div>
              );
            })}
            <button type="button" disabled={busy} onClick={() => void saveSong()}>
              {busy ? "儲存中…" : "儲存歌曲"}
            </button>
            <Link href={`/songs/${song.id}`}>睇歌曲頁 →</Link>
          </div>
        )}
        <datalist id="song-artist-editor-artists">
          {artists.map((a) => <option key={a.id} value={a.name} />)}
        </datalist>
      </section>

      <section className="admin-card" id="admin-artists">
        <h2>歌手（修改歌手資料）</h2>
        <p className="muted">
          搜尋揀歌手，改名、分類（男／女／組合／合作／未分類）同出道年份（個人以個人出道年計，組合以組合出道年計）。
          改名會同步歌曲合唱文字入面嘅舊名。公開頁：<Link href="/artists">歌手列表 →</Link>
        </p>
        <div className="admin-row">
          <label>搜尋歌手
            <input
              value={artistQuery} placeholder="歌手名"
              onChange={(e) => setArtistQuery(e.target.value)}
            />
          </label>
          <span className="muted">
            {artistQuery.trim()
              ? `搵到 ${artistResults.length} 位${artistResults.length === MAX_RESULTS ? "（只顯示頭 30 位，請收窄搜尋）" : ""}`
              : `共 ${artists.length} 位歌手`}
          </span>
        </div>
        {artistResults.length > 0 && (
          <ul className="admin-chart-list">
            {artistResults.map((a) => (
              <li key={a.id}>
                <span>
                  {a.name}
                  <span className="muted">
                    （{ARTIST_TYPES.find((t) => t.value === (a.artist_type ?? "unknown"))?.label ?? "未分類"}{a.debut_year ? `・${a.debut_year} 出道` : ""}）
                  </span>
                </span>
                <button type="button" disabled={busy} onClick={() => selectArtist(a)}>
                  {artistId === a.id ? "編輯中" : "揀呢位"}
                </button>
              </li>
            ))}
          </ul>
        )}
        {artist && (
          <div className="admin-row">
            <label>歌手名
              <input value={artistName} onChange={(e) => setArtistName(e.target.value)} />
            </label>
            <label>分類
              <select value={artistType} onChange={(e) => setArtistType(e.target.value)}>
                {ARTIST_TYPES.map((t) => (
                  <option key={t.value} value={t.value}>{t.label}</option>
                ))}
              </select>
            </label>
            <label>出道年份
              <input
                type="number" min={1900} max={2100} value={debutYear}
                placeholder="留空 = 未知" style={{ width: 110 }}
                onChange={(e) => setDebutYear(e.target.value)}
              />
            </label>
            <button type="button" disabled={busy} onClick={() => void saveArtist()}>
              {busy ? "儲存中…" : "儲存歌手"}
            </button>
            <Link href={`/artists/${artist.id}`}>睇歌手頁 →</Link>
          </div>
        )}
      </section>
    </>
  );
}
