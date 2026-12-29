import Link from "next/link";
import { getRanking, type RankingRow } from "@/lib/supabase";
import YearWeekSelector from "@/app/YearWeekSelector";
import MovementBadge from "@/app/components/MovementBadge";
import { AdminOnly } from "@/app/components/AdminGate";

export const dynamic = "force-dynamic";

function RankingTable({ rows, maxPoints }: { rows: RankingRow[]; maxPoints: number }) {
  return (
    <div className="table-wrap">
      <table className="chart">
        <thead>
          <tr>
            <th className="num">名次</th>
            <th>走勢</th>
            <th className="num hide-sm">上週</th>
            <th>歌曲</th>
            <th>主唱</th>
            <th className="hide-sm">合唱歌手</th>
            <th className="num hide-sm">週數 / 最高</th>
            <th className="num">榜數</th>
            <th className="num hide-sm">冠/亞/季</th>
            <th className="num">總分</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr
              key={`${row.rank}-${row.title}-${row.artist}`}
              className={[
                row.rank === 1 ? "champion top10" : row.rank <= 10 ? "top10" : "",
                row.rank === 10 && rows.length > 10 ? "top10-cutoff" : "",
              ].filter(Boolean).join(" ")}
            >
              <td className="num">
                <span className={`rank-pill ${row.rank === 1 ? "rank-1" : row.rank <= 3 ? "rank-top3" : ""}`}>
                  {row.rank}
                </span>
              </td>
              <td><MovementBadge row={row} /></td>
              <td className="num hide-sm muted">{row.prevRank ? `#${row.prevRank}` : "—"}</td>
              <td className="song-title">
                {row.songId ? <Link href={`/songs/${row.songId}`}>{row.title}</Link> : row.title}
              </td>
              <td>
                {row.artistId ? <Link href={`/artists/${row.artistId}`}>{row.artist}</Link> : row.artist}
              </td>
              <td className="hide-sm muted">{row.collaborators ?? "—"}</td>
              <td className="num hide-sm muted">
                {row.weeksOnChart ?? 1}w / #{row.peakRank ?? row.rank}
              </td>
              <td className="num">{row.chartCount}</td>
              <td className="num hide-sm muted">
                {row.champions} / {row.runnersUp} / {row.thirds}
              </td>
              <td className="num">
                <span className="score-mini-wrap">
                  <span className="score-mini-bar">
                    <span className="score-mini-fill" style={{ width: `${Math.round((row.totalPoints / Math.max(maxPoints, 1)) * 100)}%` }} />
                  </span>
                  <strong>{row.totalPoints}</strong>
                </span>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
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
  const years = ("years" in result ? result.years : undefined) ?? [];
  const requestedYear = "requestedYear" in result ? result.requestedYear : undefined;
  const selectedYear = result.status === "ok" || (result.status === "empty" && result.week)
    ? result.week!.year : requestedYear ?? years[0];
  const selectedWeek = result.status === "ok" || (result.status === "empty" && result.week)
    ? result.week!.week : undefined;
  const yearHasWeeks = weeks.some((w) => w.year === selectedYear);

  const champion = result.status === "ok" ? result.rows[0] : null;
  const newCount = result.status === "ok" ? result.rows.filter((r) => r.isNew).length : 0;
  const biggestClimber = result.status === "ok"
    ? [...result.rows].filter((r) => (r.delta ?? 0) > 0).sort((a, b) => (b.delta ?? 0) - (a.delta ?? 0))[0] ?? null
    : null;
  const maxPoints = result.status === "ok" && result.rows.length > 0 ? result.rows[0].totalPoints : 1;

  return (
    <main>
      <div className="page-head">
        <div>
          <h1 className="page-head-title">每週聯榜名次</h1>
          <p className="page-head-sub">
            {result.status === "ok"
              ? `${result.week.year} 年第 ${result.week.week} 週 · 共 ${result.rows.length} 首上榜歌曲 · ${result.submittedChartsCount} 個會員榜計分`
              : "選擇年份同週數查閱每週聯榜分數同走勢。"}
          </p>
        </div>
        {result.status === "ok" && (
          <div className="page-head-actions">
            <AdminOnly>
              <Link
                href={`/social?mode=weekly&year=${result.week.year}&week=${result.week.week}`}
                className="btn"
              >
                📣 製作本週 Social Media 圖卡
              </Link>
            </AdminOnly>
            <Link href="/submit" className="btn btn-secondary">＋ 榜主交榜</Link>
          </div>
        )}
      </div>

      {(years.length > 0 || weeks.length > 0) && (
        <div className="panel" style={{ marginBottom: 18 }}>
          <YearWeekSelector
            basePath="/rankings"
            years={years}
            weeks={weeks}
            selectedYear={selectedYear}
            selectedWeek={selectedWeek}
          />
        </div>
      )}

      {result.status === "not-configured" && (
        <div className="notice"><p><strong>尚未接駁 Supabase。</strong>請設定環境變數後再睇聯榜，計分方式見<Link href="/rules">計分規則</Link>。</p></div>
      )}
      {result.status === "error" && (
        <div className="notice notice-danger"><p><strong>讀取失敗：</strong>{result.message}</p></div>
      )}
      {result.status === "empty" && (
        <div className="notice"><p>{result.week
            ? `${result.week.year} 年第 ${result.week.week} 週暫時未有計分結果。`
            : selectedYear !== undefined && !yearHasWeeks
              ? `${selectedYear} 年暫無週數。`
              : "暫時未有任何週數資料。"}</p></div>
      )}

      {result.status === "ok" && (
        <>
          <section className="kpi-grid">
            <div className="kpi-card kpi-highlight">
              <div className="kpi-label"><span>本週冠軍</span><span className="badge badge-gold">#1</span></div>
              <div className="kpi-value">{champion?.title ?? "—"}</div>
              <div className="kpi-sub">{champion ? `${champion.artist} · ${champion.totalPoints} 分` : ""}</div>
            </div>
            <div className="kpi-card">
              <div className="kpi-label"><span>最大升幅</span>{biggestClimber?.delta && <span className="move-badge move-up">▲ {biggestClimber.delta}</span>}</div>
              <div className="kpi-value">{biggestClimber?.title ?? "—"}</div>
              <div className="kpi-sub">{biggestClimber ? `${biggestClimber.artist} · #${biggestClimber.prevRank} → #${biggestClimber.rank}` : "無"}</div>
            </div>
            <div className="kpi-card">
              <div className="kpi-label"><span>新上榜歌曲</span><span className="move-badge move-new">NEW</span></div>
              <div className="kpi-value">{newCount} 首</div>
              <div className="kpi-sub">本週首次打入聯榜</div>
            </div>
            <div className="kpi-card">
              <div className="kpi-label"><span>計分會員榜</span><span className="badge badge-green">已計分</span></div>
              <div className="kpi-value">{result.submittedChartsCount} 個榜</div>
              <div className="kpi-sub">共 {result.rows.length} 首歌曲得分</div>
            </div>
          </section>

          <section style={{ marginTop: 12 }}>
            <div className="panel-head">
              <div>
                <h2 style={{ margin: 0 }}>{result.week.year} 年第 {result.week.week} 週完整排名（{result.rows.length} 首）</h2>
                <p className="panel-sub">金色虛線以上為聯榜 Top 10（計入官方年度累計分）</p>
              </div>
            </div>
            <RankingTable rows={result.rows} maxPoints={maxPoints} />
          </section>
        </>
      )}
    </main>
  );
}
