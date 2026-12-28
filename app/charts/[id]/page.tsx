import Link from "next/link";
import { getChartDetail, getChartStats, ARTIST_TYPE_LABEL, formatPoints } from "@/lib/supabase";
import YearWeekSelector from "@/app/YearWeekSelector";
import { BarChart, PointsTrendChart } from "@/app/components/Charts";

export const dynamic = "force-dynamic";

export default async function ChartDetailPage({
  params, searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ year?: string; week?: string }>;
}) {
  const { id } = await params;
  const sp = await searchParams;
  const [result, statsResult] = await Promise.all([
    getChartDetail(
      Number(id),
      sp.year ? Number(sp.year) : undefined,
      sp.week ? Number(sp.week) : undefined,
    ),
    getChartStats(Number(id)),
  ]);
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
      <YearWeekSelector
        basePath={`/charts/${chart.id}`}
        years={[chart.year]}
        weeks={weeks}
        selectedYear={chart.year}
        selectedWeek={target?.week}
      />
      {weeks.length === 0 && (
        <div className="notice"><p>{chart.year} 年暫無週數。</p></div>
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

      <h2>統計</h2>
      {statsResult.status === "error" && (
        <div className="notice"><p><strong>統計讀取失敗：</strong>{statsResult.message}</p></div>
      )}
      {statsResult.status === "ok" && statsResult.stats.submittedWeeks === 0 && (
        <div className="notice"><p>呢個榜暫時未有入榜資料，未有統計。</p></div>
      )}
      {statsResult.status === "ok" && statsResult.stats.submittedWeeks > 0 && (
        <>
          <p className="muted">
            已交 {statsResult.stats.submittedWeeks} 週、{statsResult.stats.totalEntries} 個名次，
            共 {statsResult.stats.songCount} 首歌上過榜，
            {statsResult.stats.championSongCount} 首歌攞過冠軍。
            分數以呢個榜名次計（頭 10 位 12–3 分）。
            {" "}<Link href={`/stats?period=year&year=${chart.year}&chart=${chart.id}`}>
              喺統計頁按季／年睇呢個榜 →
            </Link>
          </p>

          <BarChart title="呢個榜頭 10 首歌曲總分"
            items={statsResult.stats.topSongs.slice(0, 10).map((r) => ({
              label: r.title, sub: r.artist, value: r.totalPoints,
              href: `/songs/${r.songId}`,
            }))} />
          <PointsTrendChart title="頭 5 首歌曲喺呢個榜嘅每週分數走勢"
            trend={statsResult.stats.trend} />
          <p className="muted">冠軍每週固定 12 分，所以走勢圖以頭 5 首歌每週得分顯示，較能睇出升跌。</p>
          <h2>冠軍歌（最多冠軍週數）</h2>
          {statsResult.stats.mostChampionWeeks.length === 0 ? (
            <div className="notice"><p>暫時未有冠軍紀錄。</p></div>
          ) : (
            <table className="chart">
              <thead><tr>
                <th className="num">名次</th><th>歌曲</th><th>主唱</th>
                <th className="num">冠軍週數</th><th className="hide-sm">冠軍週</th>
                <th className="num hide-sm">總分</th>
              </tr></thead>
              <tbody>
                {statsResult.stats.mostChampionWeeks.slice(0, 20).map((row, i) => (
                  <tr key={row.songId} className={i === 0 ? "champion top10" : i < 10 ? "top10" : ""}>
                    <td className="num rank">{i + 1}</td>
                    <td className="song-title"><Link href={`/songs/${row.songId}`}>{row.title}</Link></td>
                    <td>{row.artistId
                      ? <Link href={`/artists/${row.artistId}`}>{row.artist}</Link> : row.artist}</td>
                    <td className="num">{row.champions}</td>
                    <td className="hide-sm">{row.championWeekLabels.join("、")}</td>
                    <td className="num hide-sm">{formatPoints(row.totalPoints)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}

          <h2>歷週冠軍名單</h2>
          <table className="chart">
            <thead><tr>
              <th>週數</th><th>冠軍歌曲</th><th>主唱</th>
              <th className="hide-sm">合唱歌手</th>
            </tr></thead>
            <tbody>
              {statsResult.stats.championsList.map((c) => (
                <tr key={`${c.year}-${c.week}`} className="champion top10">
                  <td>{c.year} 年第 {c.week} 週</td>
                  <td className="song-title"><Link href={`/songs/${c.songId}`}>{c.title}</Link></td>
                  <td>{c.artist}</td>
                  <td className="hide-sm">{c.collaborators ?? "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>

          <h2>最高分歌曲（頭 20 首）</h2>
          <table className="chart">
            <thead><tr>
              <th className="num">名次</th><th>歌曲</th><th>主唱</th>
              <th className="num">總分</th><th className="num">冠軍週數</th>
              <th className="num hide-sm">上榜週數</th><th className="num hide-sm">最高名次</th>
            </tr></thead>
            <tbody>
              {statsResult.stats.topSongs.slice(0, 20).map((row, i) => (
                <tr key={row.songId} className={i === 0 ? "champion top10" : i < 10 ? "top10" : ""}>
                  <td className="num rank">{i + 1}</td>
                  <td className="song-title"><Link href={`/songs/${row.songId}`}>{row.title}</Link></td>
                  <td>{row.artistId
                    ? <Link href={`/artists/${row.artistId}`}>{row.artist}</Link> : row.artist}</td>
                  <td className="num">{formatPoints(row.totalPoints)}</td>
                  <td className="num">{row.champions}</td>
                  <td className="num hide-sm">{row.weeksCharted}</td>
                  <td className="num hide-sm">{row.peak ?? "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>

          <h2>歌手統計（頭 20 位）</h2>
          <p className="muted">主唱同合唱分開列，歌手總分主唱全分、合唱半分（總分可有 .5）。</p>
          <table className="chart">
            <thead><tr>
              <th className="num">名次</th><th>歌手</th><th className="hide-sm">分類</th>
              <th className="num">總分</th><th className="num hide-sm">主唱分</th>
              <th className="num hide-sm">合唱分</th><th className="num">冠軍</th>
              <th className="num hide-sm">歌曲數</th><th className="num hide-sm">最高名次</th>
            </tr></thead>
            <tbody>
              {statsResult.stats.artistRows.slice(0, 20).map((row, i) => (
                <tr key={row.artistId} className={i === 0 ? "champion top10" : i < 10 ? "top10" : ""}>
                  <td className="num rank">{i + 1}</td>
                  <td className="song-title"><Link href={`/artists/${row.artistId}`}>{row.name}</Link></td>
                  <td className="hide-sm">{ARTIST_TYPE_LABEL[row.artistType]}</td>
                  <td className="num">{formatPoints(row.totalPoints)}</td>
                  <td className="num hide-sm">{formatPoints(row.leadPoints)}</td>
                  <td className="num hide-sm">{formatPoints(row.featuredPoints)}</td>
                  <td className="num">{row.champions}
                    <span className="muted hide-sm">（主唱 {row.leadChampions}／合唱 {row.featuredChampions}）</span>
                  </td>
                  <td className="num hide-sm">{row.songCount}
                    <span className="muted">（主唱 {row.leadSongCount}／合唱 {row.featuredSongCount}）</span>
                  </td>
                  <td className="num hide-sm">{row.peak ?? "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </>
      )}
    </main>
  );
}
