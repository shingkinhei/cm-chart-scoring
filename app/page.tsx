import Link from "next/link";
import { getLatestRanking, type RankingRow } from "@/lib/supabase";

export const dynamic = "force-dynamic";

function RankingTable({ rows }: { rows: RankingRow[] }) {
  return (
    <table className="chart">
      <thead>
        <tr>
          <th className="num">名次</th>
          <th>歌曲</th>
          <th>主唱</th>
          <th className="hide-sm">合唱歌手</th>
          <th className="num">榜數</th>
          <th className="num hide-sm">冠軍</th>
          <th className="num hide-sm">亞軍</th>
          <th className="num hide-sm">季軍</th>
          <th className="num">總分</th>
        </tr>
      </thead>
      <tbody>
        {rows.map((row) => (
          <tr
            key={`${row.rank}-${row.title}-${row.artist}`}
            className={
              row.rank === 1 ? "champion top10" : row.rank <= 10 ? "top10" : ""
            }
          >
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

function SetupNotice() {
  return (
    <div className="notice">
      <p>
        <strong>尚未接駁 Supabase。</strong>
        請先喺 Supabase 建立 project、執行{" "}
        <code>supabase/migrations/20261227000000_init.sql</code>，
        然後設定環境變數 <code>NEXT_PUBLIC_SUPABASE_URL</code> 同{" "}
        <code>NEXT_PUBLIC_SUPABASE_ANON_KEY</code>
        （本機放喺 <code>.env.local</code>，Vercel 放喺 Project Settings →
        Environment Variables）。設定完成後，呢頁會顯示最新一週聯榜。
      </p>
    </div>
  );
}

export default async function HomePage() {
  const result = await getLatestRanking();

  return (
    <main>
      {result.status === "not-configured" && (
        <>
          <SetupNotice />
          <h2>計分方式</h2>
          <p>
            每個會員榜頭 10 位分別得 12、11、10、9、8、7、6、5、4、3
            分，第 11 位打後不計分；歌曲總分係各榜分數總和。同分時依次比較
            冠軍、亞軍、季軍次數、榜數同最高單榜名次。詳情見
            <Link href="/rules">計分規則</Link>。
          </p>
        </>
      )}

      {result.status === "error" && (
        <div className="notice">
          <p>
            <strong>讀取 Supabase 失敗：</strong>
            {result.message}
          </p>
          <p className="muted">
            請檢查環境變數是否正確，以及 migration 是否已執行。
          </p>
        </div>
      )}

      {result.status === "empty" && (
        <div className="notice">
          <p>
            {result.week
              ? `${result.week.year} 年第 ${result.week.week} 週暫時未有計分結果。`
              : "暫時未有任何週數資料。"}
            入榜後呢頁會自動顯示聯榜 Top 10 同完整排名。
          </p>
        </div>
      )}

      {result.status === "ok" && (
        <>
          <h2>
            {result.week.year} 年第 {result.week.week} 週聯榜 Top 10
          </h2>
          <RankingTable rows={result.rows.slice(0, 10)} />
          <h2>完整排名（{result.rows.length} 首）</h2>
          <RankingTable rows={result.rows} />
        </>
      )}
    </main>
  );
}
