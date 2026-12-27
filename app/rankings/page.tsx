import Link from "next/link";
import { getRanking, type RankingRow } from "@/lib/supabase";

export const dynamic = "force-dynamic";

function RankingTable({ rows }: { rows: RankingRow[] }) {
  return (
    <table className="chart">
      <thead><tr>
        <th className="num">名次</th><th>歌曲</th><th>主唱</th>
        <th className="hide-sm">合唱歌手</th><th className="num">榜數</th>
        <th className="num hide-sm">冠軍</th><th className="num hide-sm">亞軍</th>
        <th className="num hide-sm">季軍</th><th className="num">總分</th>
      </tr></thead>
      <tbody>
        {rows.map((row) => (
          <tr key={`${row.rank}-${row.title}-${row.artist}`}
            className={row.rank === 1 ? "champion top10" : row.rank <= 10 ? "top10" : ""}>
            <td className="num rank">{row.rank}</td>
            <td className="song-title">{row.title}</td>
            <td>{row.artist}</td>
            <td className="hide-sm">{row.collaborators ?? "—"}</td>
            <td className="num">{row.chartCount}</td>
            <td className="num hide-sm">{row.champions}</td>
            <td className="num hide-sm">{row.runnersUp}</td>
            <td className="num hide-sm">{row.thirds}</td>
            <td className="num">{row.totalPoints}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

export default async function RankingsPage({
  searchParams,
}: { searchParams: Promise<{ year?: string; week?: string }> }) {
  const params = await searchParams;
  const result = await getRanking(
    params.year ? Number(params.year) : undefined,
    params.week ? Number(params.week) : undefined,
  );
  const weeks = ("weeks" in result ? result.weeks : undefined) ?? [];
  const years = [...new Set(weeks.map((w) => w.year))];
  const selectedYear = result.status === "ok" || (result.status === "empty" && result.week)
    ? result.week!.year : years[0];
  const selectedWeek = result.status === "ok" || (result.status === "empty" && result.week)
    ? result.week!.week : undefined;

  return (
    <main>
      <h2>榜單名次</h2>
      {weeks.length > 0 && (
        <form method="get" className="admin-row">
          <label>年份
            <select name="year" defaultValue={selectedYear}>
              {years.map((y) => <option key={y} value={y}>{y} 年</option>)}
            </select>
          </label>
          <label>週數
            <select name="week" defaultValue={selectedWeek}>
              {weeks.filter((w) => w.year === selectedYear).map((w) => (
                <option key={w.id} value={w.week}>第 {w.week} 週</option>
              ))}
            </select>
          </label>
          <button type="submit">查看</button>
        </form>
      )}
      {result.status === "not-configured" && (
        <div className="notice"><p><strong>尚未接駁 Supabase。</strong>請設定環境變數後再睇聯榜，計分方式見<Link href="/rules">計分規則</Link>。</p></div>
      )}
      {result.status === "error" && (
        <div className="notice"><p><strong>讀取失敗：</strong>{result.message}</p></div>
      )}
      {result.status === "empty" && (
        <div className="notice"><p>{result.week ? `${result.week.year} 年第 ${result.week.week} 週暫時未有計分結果。` : "暫時未有任何週數資料。"}</p></div>
      )}
      {result.status === "ok" && (
        <>
          <h2>{result.week.year} 年第 {result.week.week} 週聯榜 Top 10</h2>
          <RankingTable rows={result.rows.slice(0, 10)} />
          <h2>完整排名（{result.rows.length} 首）</h2>
          <RankingTable rows={result.rows} />
        </>
      )}
    </main>
  );
}
