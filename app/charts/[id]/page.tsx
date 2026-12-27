import Link from "next/link";
import { getChartDetail } from "@/lib/supabase";

export const dynamic = "force-dynamic";

export default async function ChartDetailPage({
  params, searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ year?: string; week?: string }>;
}) {
  const { id } = await params;
  const sp = await searchParams;
  const result = await getChartDetail(
    Number(id),
    sp.year ? Number(sp.year) : undefined,
    sp.week ? Number(sp.week) : undefined,
  );
  if (result.status === "not-configured") return <main><div className="notice"><p>尚未接駁 Supabase。</p></div></main>;
  if (result.status === "not-found") return <main><div className="notice"><p>搵唔到呢個榜。<Link href="/charts">返榜單列表</Link></p></div></main>;
  if (result.status === "error") return <main><div className="notice"><p><strong>讀取失敗：</strong>{result.message}</p></div></main>;

  const { chart, weeks, target, entries, submitted } = result;
  return (
    <main>
      <p><Link href="/charts">← 榜單列表</Link></p>
      <h2>{chart.name}（{chart.year}）</h2>
      <p className="muted">
        <span className="tag">{chart.kind === "rotating" ? "輪流榜" : "常規榜"}</span>{" "}
        生效期 {chart.form_active_date ?? "…"} 至 {chart.to_active_date ?? "…"}
        {chart.active ? "" : "・已停用"}
      </p>
      {weeks.length === 0 ? (
        <div className="notice"><p>{chart.year} 年未有週數資料。</p></div>
      ) : (
        <form method="get" className="admin-row">
          <label>週數
            <select name="week" defaultValue={target?.week ?? ""}>
              <option value="">— 揀週數 —</option>
              {weeks.map((w) => <option key={w.id} value={w.week}>{w.year} 年第 {w.week} 週</option>)}
            </select>
          </label>
          <input type="hidden" name="year" value={chart.year} />
          <button type="submit">查看</button>
        </form>
      )}
      {target && (
        <>
          <h2>{target.year} 年第 {target.week} 週名次{submitted === false ? "（欠交）" : ""}</h2>
          {entries.length === 0 ? (
            <div className="notice"><p>呢週未有入榜資料{submitted === false ? "（已標記欠交）" : ""}。</p></div>
          ) : (
            <table className="chart">
              <thead><tr><th className="num">名次</th><th>歌曲</th><th>主唱</th><th className="hide-sm">合唱歌手</th><th className="num">分數</th></tr></thead>
              <tbody>
                {entries.map((e) => (
                  <tr key={e.position} className={e.position === 1 ? "champion top10" : e.position <= 10 ? "top10" : ""}>
                    <td className="num rank">{e.position}</td>
                    <td className="song-title">{e.title}</td>
                    <td>{e.artist}</td>
                    <td className="hide-sm">{e.collaborators ?? "—"}</td>
                    <td className="num">{e.points}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </>
      )}
    </main>
  );
}
