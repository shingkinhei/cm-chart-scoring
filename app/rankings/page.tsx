import Link from "next/link";
import { getRanking } from "@/lib/supabase";
import YearWeekSelector from "@/app/YearWeekSelector";
import { AdminOnly } from "@/app/components/AdminGate";
import RankingTableClient from "./RankingTableClient";

export const dynamic = "force-dynamic";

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
            <RankingTableClient rows={result.rows} maxPoints={maxPoints} />
          </section>
        </>
      )}
    </main>
  );
}
