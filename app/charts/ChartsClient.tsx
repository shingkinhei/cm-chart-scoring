"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import type { Session } from "@supabase/supabase-js";
import { getSupabase, type ChartRow, type YearRow } from "@/lib/supabase";

const ADMIN_EMAIL = "shingkinhei@gmail.com";

export default function ChartsClient({ charts, years: initialYears }: { charts: ChartRow[]; years: YearRow[] }) {
  const supabase = useMemo(() => getSupabase(), []);
  const router = useRouter();
  const [session, setSession] = useState<Session | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [years, setYears] = useState<YearRow[]>(initialYears);
  const chartYears = useMemo(() => [...new Set(charts.map((c) => c.year))].sort((a, b) => b - a), [charts]);
  const [filterYear, setFilterYear] = useState<number | "all">(chartYears[0] ?? "all");
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [owner, setOwner] = useState("");
  const [kind, setKind] = useState("regular");
  const [year, setYear] = useState<number>(initialYears[0]?.year ?? new Date().getFullYear());
  const [newYear, setNewYear] = useState("");
  const [fromDate, setFromDate] = useState(`${initialYears[0]?.year ?? new Date().getFullYear()}-01-01`);
  const [toDate, setToDate] = useState(`${initialYears[0]?.year ?? new Date().getFullYear()}-12-31`);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!supabase) { setAuthReady(true); return; }
    supabase.auth.getSession().then(({ data }) => { setSession(data.session); setAuthReady(true); });
    const { data: sub } = supabase.auth.onAuthStateChange((_e, next) => { setSession(next); setAuthReady(true); });
    return () => sub.subscription.unsubscribe();
  }, [supabase]);

  const isAdmin = session?.user.email === ADMIN_EMAIL;
  const shown = filterYear === "all" ? charts : charts.filter((c) => c.year === filterYear);
  const shownYears = filterYear === "all" ? chartYears : chartYears.filter((y) => y === filterYear);

  function pickYear(y: number) {
    setYear(y);
    setFromDate(`${y}-01-01`);
    setToDate(`${y}-12-31`);
  }

  async function addYear() {
    if (!supabase || !isAdmin) return;
    const y = Number(newYear);
    if (!Number.isInteger(y) || y < 2000 || y > 2100) { setError("請入有效年份（例如 2027）。"); return; }
    setBusy(true); setError(null); setMessage(null);
    const { error: err } = await supabase.from("years").upsert(
      { year: y, starts_on: `${y}-01-01`, ends_on: `${y}-12-31`, label: String(y) },
      { onConflict: "year", ignoreDuplicates: true },
    );
    setBusy(false);
    if (err) { setError(`新增年份失敗：${err.message}`); return; }
    setYears((prev) => [...prev.filter((r) => r.year !== y), { year: y, starts_on: `${y}-01-01`, ends_on: `${y}-12-31`, label: String(y) }].sort((a, b) => b.year - a.year));
    pickYear(y);
    setNewYear("");
    setMessage(`已加入 ${y} 年。`);
    router.refresh();
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!supabase || !isAdmin) return;
    const cleanName = name.trim();
    if (!cleanName) { setError("請填榜單名稱。"); return; }
    if (fromDate && toDate && fromDate > toDate) { setError("生效開始日期唔可以遲過結束日期。"); return; }
    setBusy(true); setError(null); setMessage(null);
    try {
      const { error: yearErr } = await supabase.from("years").upsert(
        { year, starts_on: `${year}-01-01`, ends_on: `${year}-12-31`, label: String(year) },
        { onConflict: "year", ignoreDuplicates: true },
      );
      if (yearErr) throw new Error(`年份處理失敗：${yearErr.message}`);
      const { error: err } = await supabase.from("charts").insert({
        name: cleanName,
        owner_name: owner.trim() || null,
        kind,
        year,
        form_active_date: fromDate || null,
        to_active_date: toDate || null,
        active: true,
      });
      if (err) {
        if (err.code === "23505" || /duplicate|unique/i.test(err.message)) {
          throw new Error(`${year} 年已經有「${cleanName}」呢個榜，唔可以重複加入。`);
        }
        throw new Error(`加入榜單失敗：${err.message}`);
      }
      setName(""); setOwner(""); setKind("regular");
      setFilterYear(year);
      setMessage(`已加入 ${year} 年榜單「${cleanName}」。`);
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "加入榜單失敗，請再試。");
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <div className="admin-row" style={{ marginBottom: 16 }}>
        <label>
          年度
          <select value={String(filterYear)} onChange={(e) => setFilterYear(e.target.value === "all" ? "all" : Number(e.target.value))}>
            <option value="all">全部年度</option>
            {chartYears.map((y) => <option key={y} value={y}>{y} 年</option>)}
          </select>
        </label>
        {chartYears.map((y) => (
          <button key={y} type="button" onClick={() => setFilterYear(y)} style={filterYear === y ? undefined : { opacity: 0.65 }}>
            {y}
          </button>
        ))}
      </div>

      <section className="admin-card">
        <div className="admin-row">
          <h2 style={{ margin: 0 }}>加入榜單</h2>
          {authReady && isAdmin && (
            <button type="button" onClick={() => setOpen((v) => !v)}>{open ? "收起" : "＋ 加入榜單"}</button>
          )}
        </div>
        {!authReady && <p className="muted">載入中…</p>}
        {authReady && !isAdmin && (
          <p className="muted">加入榜單要管理員登入。<Link href="/admin">去管理員頁登入後加入 →</Link></p>
        )}
        {message && <p className="admin-success">{message}</p>}
        {error && <p className="admin-error">{error}</p>}
        {isAdmin && open && (
          <form onSubmit={handleSubmit} className="admin-form" style={{ maxWidth: 520 }}>
            <label>榜單名稱<input value={name} onChange={(e) => setName(e.target.value)} required placeholder="例如 SSN Chart" /></label>
            <label>榜主（可選）<input value={owner} onChange={(e) => setOwner(e.target.value)} /></label>
            <label>類別
              <select value={kind} onChange={(e) => setKind(e.target.value)}>
                <option value="regular">常規榜</option>
                <option value="rotating">輪流榜</option>
              </select>
            </label>
            <label>年度
              <select value={year} onChange={(e) => pickYear(Number(e.target.value))}>
                {years.map((r) => <option key={r.year} value={r.year}>{r.label ?? r.year} 年</option>)}
              </select>
            </label>
            <div className="admin-row">
              <label>新增年度<input inputMode="numeric" value={newYear} onChange={(e) => setNewYear(e.target.value)} placeholder="2027" style={{ width: 110 }} /></label>
              <button type="button" onClick={addYear} disabled={busy}>＋ 年度</button>
            </div>
            <label>生效開始<input type="date" value={fromDate} onChange={(e) => setFromDate(e.target.value)} /></label>
            <label>生效結束<input type="date" value={toDate} onChange={(e) => setToDate(e.target.value)} /></label>
            <button type="submit" disabled={busy}>{busy ? "加入中…" : "加入榜單"}</button>
          </form>
        )}
      </section>

      {shown.length === 0 && <div className="notice"><p>呢個年度未有會員榜。</p></div>}
      {shownYears.map((y) => (
        <section key={y}>
          <h2>{y} 年（{shown.filter((c) => c.year === y).length} 個榜）</h2>
          <table className="chart">
            <thead><tr><th>榜名</th><th className="hide-sm">榜主</th><th>類別</th><th className="hide-sm">生效期</th><th>狀態</th></tr></thead>
            <tbody>
              {shown.filter((c) => c.year === y).map((c) => (
                <tr key={c.id}>
                  <td className="song-title"><Link href={`/charts/${c.id}`}>{c.name}</Link></td>
                  <td className="hide-sm muted">{c.owner_name ?? "—"}</td>
                  <td><span className="tag">{c.kind === "rotating" ? "輪流榜" : "常規榜"}</span></td>
                  <td className="hide-sm muted">{c.form_active_date ?? "…"} 至 {c.to_active_date ?? "…"}</td>
                  <td>{c.active ? "生效中" : "已停用"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      ))}
    </>
  );
}
