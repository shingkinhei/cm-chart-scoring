"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import {
  CREDIT_ROLES, normalizeTitle, splitCollaborators,
  type CreditPerson, type CreditPersonAlias, type SongCreditLink,
} from "@/lib/supabase";

type Artist = { id: number; name: string };

const PAGE_SIZE_OPTIONS = [
  { value: 30, label: "每頁 30" },
  { value: 50, label: "每頁 50" },
  { value: 100, label: "每頁 100" },
  { value: 0, label: "顯示全部" },
] as const;
const ROLE_LABEL = Object.fromEntries(CREDIT_ROLES.map((r) => [r.key, r.label]));

/**
 * 詞／曲／編／監 config table admin: canonical credit people, their
 * aliases, optional link to the artists table, and merging duplicate
 * spellings into one person. Song links (song_credits) and the
 * songs.* text columns are kept in sync both ways (DB triggers in
 * credit-config-sync.sql, plus explicit text rewrite here).
 */
export default function CreditConfig({
  supabase, artists,
}: {
  supabase: SupabaseClient;
  artists: Artist[];
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [available, setAvailable] = useState<boolean | null>(null);
  const [people, setPeople] = useState<CreditPerson[]>([]);
  const [aliases, setAliases] = useState<CreditPersonAlias[]>([]);
  const [links, setLinks] = useState<SongCreditLink[]>([]);

  const [query, setQuery] = useState("");
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState<number>(50);
  const [personId, setPersonId] = useState<number | null>(null);
  const [name, setName] = useState("");
  const [aliasesText, setAliasesText] = useState("");
  const [artistName, setArtistName] = useState("");
  const [note, setNote] = useState("");
  const [mergeTargetId, setMergeTargetId] = useState<number | null>(null);

  const [newName, setNewName] = useState("");
  const [newAliases, setNewAliases] = useState("");

  const load = useCallback(async () => {
    async function fetchAll<T>(table: string, columns: string, order: string) {
      const rows: T[] = [];
      for (let from = 0; ; from += 1000) {
        const { data, error: err } = await supabase.from(table)
          .select(columns).order(order).range(from, from + 999);
        if (err) return { rows, error: err.message };
        rows.push(...((data ?? []) as T[]));
        if (!data || data.length < 1000) break;
      }
      return { rows, error: null as string | null };
    }
    const [peopleRes, aliasesRes, linksRes] = await Promise.all([
      fetchAll<CreditPerson>("credit_people", "id, name, normalized_name, artist_id, note", "name"),
      fetchAll<CreditPersonAlias>("credit_person_aliases", "id, person_id, alias, normalized_alias", "alias"),
      fetchAll<SongCreditLink>("song_credits", "song_id, person_id, role, sort_order", "song_id"),
    ]);
    const err = peopleRes.error ?? aliasesRes.error ?? linksRes.error;
    if (err) {
      setAvailable(false);
      setPeople([]); setAliases([]); setLinks([]);
      return;
    }
    setAvailable(true);
    setPeople(peopleRes.rows);
    setAliases(aliasesRes.rows);
    setLinks(linksRes.rows);
  }, [supabase]);

  useEffect(() => { void load(); }, [load]);

  const aliasesByPerson = useMemo(() => {
    const map = new Map<number, CreditPersonAlias[]>();
    for (const a of aliases) {
      (map.get(a.person_id) ?? map.set(a.person_id, []).get(a.person_id)!).push(a);
    }
    return map;
  }, [aliases]);

  const statsByPerson = useMemo(() => {
    const map = new Map<number, { songs: Set<number>; roles: Record<string, number> }>();
    for (const l of links) {
      const s = map.get(l.person_id) ??
        map.set(l.person_id, { songs: new Set(), roles: {} }).get(l.person_id)!;
      s.songs.add(l.song_id);
      s.roles[l.role] = (s.roles[l.role] ?? 0) + 1;
    }
    return map;
  }, [links]);

  const artistNameById = useMemo(
    () => new Map(artists.map((a) => [a.id, a.name])), [artists]);
  const person = people.find((p) => p.id === personId) ?? null;

  const results = useMemo(() => {
    const needle = normalizeTitle(query);
    const filtered = needle
      ? people.filter((p) =>
          normalizeTitle(p.name).includes(needle) ||
          (aliasesByPerson.get(p.id) ?? []).some(
            (a) => normalizeTitle(a.alias).includes(needle)))
      : people;
    return [...filtered].sort((a, b) =>
      (statsByPerson.get(b.id)?.songs.size ?? 0) -
        (statsByPerson.get(a.id)?.songs.size ?? 0) ||
      a.name.localeCompare(b.name, "zh-Hant"));
  }, [people, query, aliasesByPerson, statsByPerson]);

  function fail(msg: string) { setError(msg); setMessage(null); }

  /** Rewrite songs.composer/lyricist/arranger/producer from config links
   *  (canonical names) for the given songs, so text columns never go
   *  stale after rename/merge/delete. Updating text re-fires the DB
   *  trigger, which rebuilds the same links. */
  async function syncSongTextColumns(songIds: number[]) {
    const ids = [...new Set(songIds)];
    if (!ids.length) return;
    const allPeople: { id: number; name: string }[] = [];
    for (let from = 0; ; from += 1000) {
      const { data, error: pErr } = await supabase
        .from("credit_people")
        .select("id, name")
        .order("id")
        .range(from, from + 999);
      if (pErr) throw new Error(`同步歌曲文字欄失敗：${pErr.message}`);
      const batch = (data ?? []) as { id: number; name: string }[];
      allPeople.push(...batch);
      if (batch.length < 1000) break;
    }
    const linksRes = await supabase
      .from("song_credits")
      .select("song_id, person_id, role, sort_order")
      .in("song_id", ids);
    if (linksRes.error) throw new Error(`同步歌曲文字欄失敗：${linksRes.error.message}`);
    const nameById = new Map(allPeople.map((x) => [x.id, x.name]));
    for (const songId of ids) {
      const values: Record<string, string | null> = {};
      for (const { key } of CREDIT_ROLES) {
        const names = (linksRes.data ?? [])
          .filter((l: any) => l.song_id === songId && l.role === key)
          .sort((a: any, b: any) => a.sort_order - b.sort_order || a.person_id - b.person_id)
          .map((l: any) => nameById.get(l.person_id)).filter(Boolean);
        values[key] = names.length ? [...new Set(names)].join(" / ") : null;
      }
      const { error: err } = await supabase.from("songs").update(values).eq("id", songId);
      if (err && !/composer|lyricist|arranger|producer|column|schema cache/i.test(err.message)) {
        throw new Error(`同步歌曲 #${songId} 文字欄失敗：${err.message}`);
      }
    }
  }

  function selectPerson(p: CreditPerson) {
    setPersonId(p.id);
    setName(p.name);
    setAliasesText((aliasesByPerson.get(p.id) ?? []).map((a) => a.alias).join(" / "));
    setArtistName(p.artist_id ? artistNameById.get(p.artist_id) ?? "" : "");
    setNote(p.note ?? "");
    setMergeTargetId(null);
    setError(null); setMessage(null);
  }

  function parseAliases(text: string, canonicalName: string): string[] {
    return [...new Map(
      splitCollaborators(text)
        .filter((a) => normalizeTitle(a) !== normalizeTitle(canonicalName))
        .map((a) => [normalizeTitle(a), a] as const),
    ).values()];
  }

  /** Replace a person's alias set; surfaces unique-alias conflicts. */
  async function syncAliases(pid: number, wanted: string[]) {
    const current = aliasesByPerson.get(pid) ?? [];
    const wantedNorm = new Set(wanted.map(normalizeTitle));
    const removed = current.filter((a) => !wantedNorm.has(a.normalized_alias));
    if (removed.length) {
      const { error: err } = await supabase.from("credit_person_aliases")
        .delete().in("id", removed.map((a) => a.id));
      if (err) throw new Error(`刪除舊別名失敗：${err.message}`);
    }
    const currentNorm = new Set(current.map((a) => a.normalized_alias));
    const added = wanted.filter((a) => !currentNorm.has(normalizeTitle(a)));
    if (added.length) {
      const { error: err } = await supabase.from("credit_person_aliases").insert(
        added.map((alias) => ({
          person_id: pid, alias, normalized_alias: normalizeTitle(alias),
        })));
      if (err) {
        throw new Error(
          `新增別名失敗：${err.message}（別名唔可以同其他幕後人嘅名／別名重複；如係同一人請用合併）`);
      }
    }
  }

  function resolveArtistId(text: string): number | null | undefined {
    const trimmed = text.trim();
    if (!trimmed) return null;
    const match = artists.find(
      (a) => normalizeTitle(a.name) === normalizeTitle(trimmed));
    return match ? match.id : undefined;
  }

  async function addPerson() {
    const trimmed = newName.trim();
    if (!trimmed) { fail("請輸入幕後人姓名。"); return; }
    const clash = people.find(
      (p) => normalizeTitle(p.name) === normalizeTitle(trimmed));
    if (clash) { fail(`已經有幕後人「${clash.name}」，請喺下面揀佢編輯或合併。`); return; }
    const aliasClash = aliases.find(
      (a) => a.normalized_alias === normalizeTitle(trimmed));
    if (aliasClash) {
      const owner = people.find((p) => p.id === aliasClash.person_id);
      fail(`「${trimmed}」已經係「${owner?.name ?? "?"}」嘅別名，唔使重複建立。`);
      return;
    }
    setBusy(true); setError(null); setMessage(null);
    try {
      const { data, error: err } = await supabase.from("credit_people")
        .insert({ name: trimmed, normalized_name: normalizeTitle(trimmed) })
        .select("id, name, normalized_name, artist_id, note").single();
      if (err) { fail(`新增幕後人失敗：${err.message}`); return; }
      const created = data as CreditPerson;
      await syncAliases(created.id, parseAliases(newAliases, trimmed));
      setNewName(""); setNewAliases("");
      await load();
      setMessage(`已新增幕後人「${trimmed}」。喺歌曲編輯填呢個名或佢嘅別名，儲存後會自動連到佢。`);
    } catch (err) {
      fail(err instanceof Error ? err.message : "新增失敗，請再試。");
    } finally { setBusy(false); }
  }

  async function savePerson() {
    if (!person) { fail("請先搜尋同揀一位幕後人。"); return; }
    const trimmed = name.trim();
    if (!trimmed) { fail("姓名唔可以空白。"); return; }
    const clash = people.find((p) =>
      p.id !== person.id && normalizeTitle(p.name) === normalizeTitle(trimmed));
    if (clash) {
      fail(`已經有幕後人叫「${clash.name}」；如係同一人，請用下面合併功能。`);
      return;
    }
    const artistId = resolveArtistId(artistName);
    if (artistId === undefined) {
      fail(`歌手表冇「${artistName.trim()}」，請揀現有歌手名或留空。`);
      return;
    }
    setBusy(true); setError(null); setMessage(null);
    try {
      const { error: err } = await supabase.from("credit_people")
        .update({
          name: trimmed,
          normalized_name: normalizeTitle(trimmed),
          artist_id: artistId,
          note: note.trim() || null,
          updated_at: new Date().toISOString(),
        })
        .eq("id", person.id);
      if (err) { fail(`儲存幕後人失敗：${err.message}`); return; }
      await syncAliases(person.id, parseAliases(aliasesText, trimmed));
      await syncSongTextColumns(links.filter((l) => l.person_id === person.id).map((l) => l.song_id));
      await load();
      setMessage(`已儲存「${trimmed}」。幕後統計同歌曲文字欄已同步 canonical 名。`);
    } catch (err) {
      fail(err instanceof Error ? err.message : "儲存失敗，請再試。");
    } finally { setBusy(false); }
  }

  async function deletePerson() {
    if (!person) return;
    const songCount = statsByPerson.get(person.id)?.songs.size ?? 0;
    if (!window.confirm(
      `刪除幕後人「${person.name}」？佢嘅別名同 ${songCount} 首歌嘅 config 連結會一併刪除；` +
      "歌曲文字欄唔受影響，之後儲存嗰啲歌會重新建立呢個人。")) return;
    setBusy(true); setError(null); setMessage(null);
    const affectedSongIds = links.filter((l) => l.person_id === person.id).map((l) => l.song_id);
    try {
      const { error: err } = await supabase.from("credit_people")
        .delete().eq("id", person.id);
      if (err) { fail(`刪除失敗：${err.message}`); return; }
      await syncSongTextColumns(affectedSongIds);
    } catch (err) {
      fail(err instanceof Error ? err.message : "刪除失敗，請再試。");
      return;
    } finally { setBusy(false); }
    setPersonId(null);
    await load();
    setMessage(`已刪除「${person.name}」，歌曲文字欄已同步移除。`);
  }

  async function mergePerson() {
    if (!person || mergeTargetId === null) {
      fail("請揀要合併去邊位幕後人。");
      return;
    }
    const target = people.find((p) => p.id === mergeTargetId);
    if (!target) { fail("合併目標唔存在，請重新載入。"); return; }
    if (!window.confirm(
      `將「${person.name}」合併入「${target.name}」？歌曲連結同別名會轉移，` +
      `「${person.name}」會變成「${target.name}」嘅別名，之後文字欄再出現舊名都會歸入同一人。`)) return;
    setBusy(true); setError(null); setMessage(null);
    try {
      // Move song links (duplicates collapse via the primary key).
      const sourceLinks = links.filter((l) => l.person_id === person.id);
      if (sourceLinks.length) {
        const { error: err } = await supabase.from("song_credits").upsert(
          sourceLinks.map((l) => ({
            song_id: l.song_id, person_id: target.id,
            role: l.role, sort_order: l.sort_order,
          })),
          { onConflict: "song_id,person_id,role", ignoreDuplicates: true });
        if (err) throw new Error(`轉移歌曲連結失敗：${err.message}`);
        const { error: delErr } = await supabase.from("song_credits")
          .delete().eq("person_id", person.id);
        if (delErr) throw new Error(`清除舊連結失敗：${delErr.message}`);
      }
      // Move aliases, then keep the old canonical name as an alias.
      const { error: aliasErr } = await supabase.from("credit_person_aliases")
        .update({ person_id: target.id }).eq("person_id", person.id);
      if (aliasErr) throw new Error(`轉移別名失敗：${aliasErr.message}`);
      if (normalizeTitle(person.name) !== normalizeTitle(target.name)) {
        const { error: err } = await supabase.from("credit_person_aliases")
          .upsert(
            {
              person_id: target.id, alias: person.name,
              normalized_alias: normalizeTitle(person.name),
            },
            { onConflict: "normalized_alias", ignoreDuplicates: true });
        if (err) throw new Error(`保留舊名做別名失敗：${err.message}`);
      }
      // Inherit artist link / note when the target has none.
      const inherit: Record<string, unknown> = {};
      if (!target.artist_id && person.artist_id) inherit.artist_id = person.artist_id;
      if (!target.note && person.note) inherit.note = person.note;
      if (Object.keys(inherit).length) {
        const { error: err } = await supabase.from("credit_people")
          .update({ ...inherit, updated_at: new Date().toISOString() })
          .eq("id", target.id);
        if (err) throw new Error(`繼承歌手連結／備註失敗：${err.message}`);
      }
      const { error: delErr } = await supabase.from("credit_people")
        .delete().eq("id", person.id);
      if (delErr) throw new Error(`刪除被合併幕後人失敗：${delErr.message}`);
      await syncSongTextColumns(sourceLinks.map((l) => l.song_id));
      setPersonId(null);
      setMergeTargetId(null);
      await load();
      setMessage(`已將「${person.name}」合併入「${target.name}」，幕後統計同歌曲文字欄即時歸一。`);
    } catch (err) {
      fail(err instanceof Error ? err.message : "合併失敗，請再試。");
    } finally { setBusy(false); }
  }

  return (
    <section className="admin-card" id="admin-credits">
      <h2>幕後 config（詞／曲／編／監）</h2>
      {available === null && <p className="muted">載入中…</p>}
      {available === false && (
        <p className="admin-error">
          幕後 config table 尚未建立：請先喺 Supabase SQL Editor 執行
          supabase/credit-config.sql（會由現有歌曲文字欄 backfill）。
          未執行前幕後統計照用文字欄計算。
        </p>
      )}
      {available && (
        <>
          <p className="muted">
            共 {people.length} 位幕後人、{aliases.length} 個別名、
            {links.length} 條歌曲連結（{new Set(links.map((l) => l.song_id)).size} 首歌）。
            統一姓名同別名之後，幕後統計會將唔同寫法合併到同一人；
            歌曲編輯以 config 多選，文字欄同步 canonical 名；改名／合併／刪除亦會回寫文字欄。
          </p>
          {error && <p className="admin-error">{error}</p>}
          {message && <p className="admin-success">{message}</p>}

          <div className="admin-row">
            <label>新增幕後人
              <input value={newName} placeholder="姓名"
                onChange={(e) => setNewName(e.target.value)} />
            </label>
            <label>別名（/ 分隔，可留空）
              <input value={newAliases} placeholder="例如英文名 / 舊名"
                onChange={(e) => setNewAliases(e.target.value)} />
            </label>
            <button type="button" disabled={busy} onClick={() => void addPerson()}>
              {busy ? "處理中…" : "新增"}
            </button>
          </div>

          {(() => {
            const totalPages = pageSize > 0 ? Math.max(1, Math.ceil(results.length / pageSize)) : 1;
            const safePage = Math.min(page, totalPages);
            const startIdx = pageSize > 0 ? (safePage - 1) * pageSize : 0;
            const paged = pageSize > 0 ? results.slice(startIdx, startIdx + pageSize) : results;
            return (
              <>
                <div className="admin-row">
                  <label>搜尋幕後人／別名
                    <input value={query} placeholder="姓名或別名"
                      onChange={(e) => { setQuery(e.target.value); setPage(1); }} />
                  </label>
                  <label>每頁顯示
                    <select
                      value={pageSize}
                      onChange={(e) => { setPageSize(Number(e.target.value)); setPage(1); }}
                    >
                      {PAGE_SIZE_OPTIONS.map((o) => (
                        <option key={o.value} value={o.value}>{o.label}</option>
                      ))}
                    </select>
                  </label>
                  <span className="muted">
                    {results.length === 0
                      ? "搵唔到符合條件嘅幕後人"
                      : pageSize > 0
                        ? `共 ${results.length} 位，顯示第 ${startIdx + 1}–${Math.min(startIdx + pageSize, results.length)} 位（第 ${safePage} / ${totalPages} 頁）`
                        : `顯示全部 ${results.length} 位`}
                  </span>
                </div>
                {paged.length > 0 && (
                  <>
                    <ul className="admin-chart-list" style={{ maxHeight: 360, overflowY: "auto" }}>
                      {paged.map((p) => {
                        const s = statsByPerson.get(p.id);
                        const roleText = CREDIT_ROLES
                          .filter(({ key }) => s?.roles[key])
                          .map(({ key }) => `${ROLE_LABEL[key]} ${s!.roles[key]}`)
                          .join("・");
                        return (
                          <li key={p.id}>
                            <span>
                              {p.name}
                              <span className="muted">
                                （{s ? `${s.songs.size} 首歌${roleText ? `・${roleText}` : ""}` : "未有歌曲連結"}
                                {(aliasesByPerson.get(p.id) ?? []).length
                                  ? `・別名 ${(aliasesByPerson.get(p.id) ?? []).map((a) => a.alias).join(" / ")}`
                                  : ""}
                                {p.artist_id
                                  ? `・歌手 ${artistNameById.get(p.artist_id) ?? `#${p.artist_id}`}`
                                  : ""}）
                              </span>
                            </span>
                            <button type="button" disabled={busy}
                              onClick={() => selectPerson(p)}>
                              {personId === p.id ? "編輯中" : "揀呢位"}
                            </button>
                          </li>
                        );
                      })}
                    </ul>
                    {totalPages > 1 && (
                      <div className="admin-row" style={{ marginTop: 8, marginBottom: 4, alignItems: "center", gap: 8 }}>
                        <button
                          type="button"
                          className="btn btn-secondary btn-sm"
                          disabled={safePage <= 1}
                          onClick={() => setPage(1)}
                        >
                          « 首頁
                        </button>
                        <button
                          type="button"
                          className="btn btn-secondary btn-sm"
                          disabled={safePage <= 1}
                          onClick={() => setPage((p) => Math.max(1, p - 1))}
                        >
                          ← 上一頁
                        </button>
                        <label style={{ flexDirection: "row", alignItems: "center", gap: 6, margin: 0 }}>
                          <span className="muted">跳至</span>
                          <select
                            aria-label="幕後人頁數"
                            value={safePage}
                            onChange={(e) => setPage(Number(e.target.value))}
                            style={{ width: "auto" }}
                          >
                            {Array.from({ length: totalPages }, (_, i) => i + 1).map((p) => (
                              <option key={p} value={p}>第 {p} / {totalPages} 頁</option>
                            ))}
                          </select>
                        </label>
                        <button
                          type="button"
                          className="btn btn-secondary btn-sm"
                          disabled={safePage >= totalPages}
                          onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                        >
                          下一頁 →
                        </button>
                        <button
                          type="button"
                          className="btn btn-secondary btn-sm"
                          disabled={safePage >= totalPages}
                          onClick={() => setPage(totalPages)}
                        >
                          末頁 »
                        </button>
                      </div>
                    )}
                  </>
                )}
              </>
            );
          })()}

          {person && (
            <>
              <div className="admin-row">
                <label>姓名（canonical）
                  <input value={name} onChange={(e) => setName(e.target.value)} />
                </label>
                <label>別名（/ 分隔，可留空）
                  <input value={aliasesText} placeholder="例如英文名 / 舊名"
                    onChange={(e) => setAliasesText(e.target.value)} />
                </label>
                <label>同一歌手（可留空）
                  <input list="credit-config-artists" value={artistName}
                    placeholder="歌手表姓名"
                    onChange={(e) => setArtistName(e.target.value)} />
                </label>
                <label>備註（可留空）
                  <input value={note} onChange={(e) => setNote(e.target.value)} />
                </label>
                <button type="button" disabled={busy}
                  onClick={() => void savePerson()}>
                  {busy ? "處理中…" : "儲存幕後人"}
                </button>
                <button type="button" disabled={busy}
                  onClick={() => void deletePerson()}>
                  刪除
                </button>
              </div>
              <div className="admin-row">
                <label>合併「{person.name}」入
                  <select value={mergeTargetId ?? ""}
                    onChange={(e) => setMergeTargetId(
                      e.target.value ? Number(e.target.value) : null)}>
                    <option value="">— 揀目標幕後人 —</option>
                    {people.filter((p) => p.id !== person.id).map((p) => (
                      <option key={p.id} value={p.id}>{p.name}</option>
                    ))}
                  </select>
                </label>
                <button type="button" disabled={busy || mergeTargetId === null}
                  onClick={() => void mergePerson()}>
                  合併（舊名變別名）
                </button>
              </div>
            </>
          )}
          <datalist id="credit-config-artists">
            {artists.map((a) => <option key={a.id} value={a.name} />)}
          </datalist>
        </>
      )}
    </section>
  );
}
