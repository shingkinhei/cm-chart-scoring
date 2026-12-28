import Link from "next/link";
import {
  getPeriodStats, ARTIST_TYPE_LABEL,
  type StatsArtistRow, type StatsSongRow,
} from "@/lib/supabase";
import StatsControls from "./StatsControls";
import { BarChart, PointsTrendChart } from "@/app/components/Charts";

export const dynamic = "force-dynamic";

const SONG_LIMIT = 100;
const ARTIST_LIMIT = 50;

function SongStatsTable({ rows, peakLabel }: { rows: StatsSongRow[]; peakLabel: string }) {
  return (
    <table className="chart">
      <thead><tr>
        <th className="num">名次</th><th>歌曲</th><th>主唱</th>
        <th className="hide-sm">合唱歌手</th><th className="num">總分</th>
        <th className="num">冠軍週數</th><th className="num hide-sm">上榜週數</th>
        <th className="num hide-sm">{peakLabel}</th><th className="num hide-sm">入榜榜數</th>
      </tr></thead>
      <tbody>
        {rows.map((row, i) => (
          <tr key={row.songId} className={i === 0 ? "champion top10" : i < 10 ? "top10" : ""}>
            <td className="num rank">{i + 1}</td>
            <td className="song-title"><Link href={`/songs/${row.songId}`}>{row.title}</Link></td>
            <td>{row.artistId
              ? <Link href={`/artists/${row.artistId}`}>{row.artist}</Link> : row.artist}</td>
            <td className="hide-sm">{row.collaborators ?? "—"}</td>
            <td className="num">{row.totalPoints}</td>
            <td className="num">{row.champions}</td>
            <td className="num hide-sm">{row.weeksCharted}</td>
            <td className="num hide-sm">{row.peak ?? "—"}</td>
            <td className="num hide-sm">{row.chartCount}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function ArtistStatsTable({ rows }: { rows: StatsArtistRow[] }) {
  return (
    <table className="chart">
      <thead><tr>
        <th className="num">名次</th><th>歌手</th><th className="hide-sm">分類</th>
        <th className="num">總分</th><th className="num hide-sm">主唱分</th>
        <th className="num hide-sm">合唱分</th><th className="num">冠軍</th>
        <th className="num hide-sm">歌曲數</th><th className="num hide-sm">最高名次</th>
      </tr></thead>
      <tbody>
        {rows.map((row, i) => (
          <tr key={row.artistId} className={i === 0 ? "champion top10" : i < 10 ? "top10" : ""}>
            <td className="num rank">{i + 1}</td>
            <td className="song-title"><Link href={`/artists/${row.artistId}`}>{row.name}</Link></td>
            <td className="hide-sm">{ARTIST_TYPE_LABEL[row.artistType]}</td>
            <td className="num">{row.totalPoints}</td>
            <td className="num hide-sm">{row.leadPoints}</td>
            <td className="num hide-sm">{row.featuredPoints}</td>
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
  );
}

export default async function StatsPage({
  searchParams,
}: {
  searchParams: Promise<{
    period?: string; year?: string; quarter?: string;
    from?: string; to?: string; chart?: string;
  }>;
}) {
  const sp = await searchParams;
  const num = (v?: string) => (v !== undefined && v !== "" && Number.isFinite(Number(v))
    ? Number(v) : undefined);
  const result = await getPeriodStats({
    period: sp.period, year: num(sp.year), quarter: num(sp.quarter),
    fromWeek: num(sp.from), toWeek: num(sp.to), chartId: num(sp.chart),
  });

  return (
    <main>
      <h2>統計</h2>
      <p className="muted">
        按季、按年或指定週範圍統計聯榜分數，亦可只睇個別會員榜。
        季度以週數劃分（Q1 第 1–13 週、Q2 第 14–26 週、Q3 第 27–39 週、Q4 第 40–53 週）。
        歌手分數主唱同合唱分開列，合唱歌全分計入合唱歌手。
      </p>
      {result.status === "not-configured" && (
        <div className="notice"><p>尚未接駁 Supabase。</p></div>
      )}
      {result.status === "error" && (
        <div className="notice"><p><strong>讀取失敗：</strong>{result.message}</p></div>
      )}
      {result.status === "ok" && (
        <>
          <StatsControls
            period={result.period} year={result.year} quarter={result.quarter}
            fromWeek={result.fromWeek} toWeek={result.toWeek}
            chartId={result.chart?.id} years={result.years}
            weeks={result.weeks} charts={result.charts}
          />
          <h2>
            {result.periodLabel}
            {result.chart ? `・${result.chart.name}` : "・全部榜（聯榜）"}
          </h2>
          <p className="muted">
            涵蓋 {result.includedWeeks.length} 週
            {result.includedWeeks.length > 0 && (
              <>（第 {Math.min(...result.includedWeeks.map((w) => w.week))}
              –{Math.max(...result.includedWeeks.map((w) => w.week))} 週）</>
            )}
            ，共 {result.songRows.length} 首歌、{result.artistRows.length} 位歌手，
            總分 {result.totalPoints}。
            {result.chart
              ? "個別榜以該榜名次計分（頭 10 位 12–3 分），冠軍週數即該榜冠軍週數，最高名次即該榜最高位置。"
              : "全部榜以每週聯榜分數累計，冠軍週數即各會員榜冠軍次數總和，最高名次即聯榜最高名次。"}
          </p>
          {result.songRows.length === 0 ? (
            <div className="notice"><p>呢段期間暫時未有計分資料。</p></div>
          ) : (
            <>
              <BarChart title="頭 10 首歌曲總分"
                items={result.songRows.slice(0, 10).map((r) => ({
                  label: r.title, sub: r.artist, value: r.totalPoints,
                  href: `/songs/${r.songId}`,
                }))} />
              <BarChart title="頭 10 位歌手總分"
                items={result.artistRows.slice(0, 10).map((r) => ({
                  label: r.name, value: r.totalPoints,
                  href: `/artists/${r.artistId}`,
                }))} />
              <PointsTrendChart title="頭 5 首歌曲每週分數走勢" trend={result.trend} />
              <h2>歌曲統計{result.songRows.length > SONG_LIMIT
                ? `（頭 ${SONG_LIMIT} 首）` : `（${result.songRows.length} 首）`}</h2>
              <SongStatsTable
                rows={result.songRows.slice(0, SONG_LIMIT)}
                peakLabel={result.chart ? "該榜最高" : "聯榜最高"}
              />
              <h2>歌手統計{result.artistRows.length > ARTIST_LIMIT
                ? `（頭 ${ARTIST_LIMIT} 位）` : `（${result.artistRows.length} 位）`}</h2>
              <ArtistStatsTable rows={result.artistRows.slice(0, ARTIST_LIMIT)} />
            </>
          )}
        </>
      )}
    </main>
  );
}
