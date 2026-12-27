import Link from "next/link";
import { getCharts } from "@/lib/supabase";

export const dynamic = "force-dynamic";

export default async function ChartsPage() {
  const result = await getCharts();
  return (
    <main>
      <h2>榜單</h2>
      {result.status === "not-configured" && <div className="notice"><p>尚未接駁 Supabase。</p></div>}
      {result.status === "error" && <div className="notice"><p><strong>讀取失敗：</strong>{result.message}</p></div>}
      {result.status === "ok" && result.charts.length === 0 && (
        <div className="notice"><p>未有會員榜，去<Link href="/settings">設定</Link>新增。</p></div>
      )}
      {result.status === "ok" && [...new Set(result.charts.map((c) => c.year))].map((year) => (
        <section key={year}>
          <h2>{year} 年（{result.charts.filter((c) => c.year === year).length} 個榜）</h2>
          <table className="chart">
            <thead><tr><th>榜名</th><th>類別</th><th className="hide-sm">生效期</th><th>狀態</th></tr></thead>
            <tbody>
              {result.charts.filter((c) => c.year === year).map((c) => (
                <tr key={c.id}>
                  <td className="song-title"><Link href={`/charts/${c.id}`}>{c.name}</Link></td>
                  <td><span className="tag">{c.kind === "rotating" ? "輪流榜" : "常規榜"}</span></td>
                  <td className="hide-sm muted">{c.form_active_date ?? "…"} 至 {c.to_active_date ?? "…"}</td>
                  <td>{c.active ? "生效中" : "已停用"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      ))}
    </main>
  );
}
