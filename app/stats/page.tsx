import { Suspense } from "react";
import Link from "next/link";
import {
  getPeriodStats, CREDIT_ROLES, formatPoints,
  type StatsSongRow, type OwnerStatsRow, type StatsCreditRow,
} from "@/lib/supabase";
import StatsControls from "./StatsControls";
import StatsLoading from "./StatsLoading";
import ArtistStatsSection from "./ArtistStatsSection";
import StatsSection, { StatsSectionToolbar } from "./StatsSection";
import { BarChart, PointsTrendChart } from "@/app/components/Charts";
import { AdminOnly } from "@/app/components/AdminGate";

export const dynamic = "force-dynamic";

const SONG_LIMIT = 100;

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

function CreditTable({ rows }: { rows: StatsCreditRow[] }) {
  if (!rows.length) return <p className="muted">呢段期間未有已填寫嘅幕後資料。</p>;
  return (
    <table className="chart">
      <thead><tr>
        <th className="num">名次</th><th>姓名</th><th className="num">總分</th>
        <th className="num">歌曲數</th><th className="num hide-sm">冠軍週數</th>
        <th className="hide-sm">最高分歌曲</th>
      </tr></thead>
      <tbody>
        {rows.slice(0, 20).map((r, i) => (
          <tr key={r.name} className={i === 0 ? "champion top10" : i < 3 ? "top10" : ""}>
            <td className="num rank">{i + 1}</td>
            <td className="song-title">{r.name}</td>
            <td className="num">{formatPoints(r.totalPoints)}</td>
            <td className="num">{r.songCount}</td>
            <td className="num hide-sm">{r.champions}</td>
            <td className="hide-sm">{r.topSong ?? "—"}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

const pct = (v: number | null) => (v === null ? "—" : `${Math.round(v * 100)}%`);

function OwnerTable({ rows }: { rows: OwnerStatsRow[] }) {
  return (
    <table className="chart">
      <thead><tr>
        <th>榜主</th><th className="num hide-sm">榜數</th>
        <th className="num">已交／欠交</th><th className="num">交榜率</th>
        <th className="num hide-sm">名次總數</th>
        <th className="num hide-sm">歌曲／歌手</th>
        <th className="num">冠軍歌／歌手</th>
        <th className="num">冠軍入聯榜頭十</th>
        <th className="num hide-sm">冠軍即聯榜冠軍</th>
        <th className="hide-sm">口味：最愛歌手</th>
      </tr></thead>
      <tbody>
        {rows.map((o) => (
          <tr key={o.owner}>
            <td className="song-title">{o.owner}
              <span className="muted">（{o.charts.map((c) => c.name).join("、")}）</span>
            </td>
            <td className="num hide-sm">{o.chartCount}</td>
            <td className="num">{o.submittedWeeks}／{o.missingWeeks}</td>
            <td className="num">{pct(o.submissionRate)}</td>
            <td className="num hide-sm">{o.entries}</td>
            <td className="num hide-sm">{o.distinctSongs}／{o.distinctArtists}</td>
            <td className="num">{o.championSongs}／{o.championArtists}</td>
            <td className="num">{pct(o.jointTop10Rate)}
              <span className="muted">（{o.jointTop10Count}／{o.championWeeks}）</span></td>
            <td className="num hide-sm">{pct(o.jointChampionRate)}
              <span className="muted">（{o.jointChampionCount}／{o.championWeeks}）</span></td>
            <td className="hide-sm">{o.topArtists.slice(0, 3).map((a) => a.name).join("、") || "—"}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function OwnerDetail({ o }: { o: OwnerStatsRow }) {
  return (
    <>
      <h3>榜主詳情：{o.owner}</h3>
      <p className="muted">
        擁有 {o.chartCount} 個榜（{o.charts.map((c) => (
          <span key={c.id}><Link href={`/charts/${c.id}`}>{c.name}</Link>{" "}</span>
        ))}），期間已交 {o.submittedWeeks} 週、欠交 {o.missingWeeks} 週，
        交榜率 {pct(o.submissionRate)}，共 {o.entries} 個名次、
        {o.distinctSongs} 首歌、{o.distinctArtists} 位歌手；
        冠軍歌 {o.championSongs} 首、冠軍歌手 {o.championArtists} 位
        （冠軍週 {o.championWeeks} 次）。
        佢嘅冠軍歌入聯榜頭十率 {pct(o.jointTop10Rate)}
        （{o.jointTop10Count}／{o.championWeeks}），
        同時係聯榜冠軍率 {pct(o.jointChampionRate)}
        （{o.jointChampionCount}／{o.championWeeks}）。
      </p>
      <BarChart title={`${o.owner} 口味：頭 5 位歌手（榜內分數）`}
        items={o.topArtists.map((a) => ({
          label: a.name, value: a.points, href: `/artists/${a.id}`,
        }))} />
      <BarChart title={`${o.owner} 口味：頭 5 首歌曲（榜內分數）`}
        items={o.topSongs.map((a) => ({
          label: a.name, sub: a.sub, value: a.points, href: `/songs/${a.id}`,
        }))} />
      {o.championHistory.length > 0 && (
        <>
          <h3>{o.owner} 歷週冠軍同聯榜名次</h3>
          <table className="chart">
            <thead><tr>
              <th>週數</th><th>榜單</th><th>冠軍歌</th><th>主唱</th>
              <th className="num">聯榜名次</th>
            </tr></thead>
            <tbody>
              {o.championHistory.map((c, i) => (
                <tr key={`${c.year}-${c.week}-${c.chartId}-${i}`}
                  className={c.jointRank === 1 ? "champion top10"
                    : c.jointRank !== null && c.jointRank <= 10 ? "top10" : ""}>
                  <td>{c.year} 年第 {c.week} 週</td>
                  <td><Link href={`/charts/${c.chartId}`}>{c.chartName}</Link></td>
                  <td className="song-title"><Link href={`/songs/${c.songId}`}>{c.title}</Link></td>
                  <td>{c.artist}</td>
                  <td className="num">{c.jointRank !== null ? `#${c.jointRank}` : "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </>
      )}
    </>
  );
}

type StatsSearchParams = {
  period?: string; year?: string; quarter?: string;
  from?: string; to?: string; chart?: string; owner?: string;
};

async function StatsContent({ sp }: { sp: StatsSearchParams }) {
  const num = (v?: string) => (v !== undefined && v !== "" && Number.isFinite(Number(v))
    ? Number(v) : undefined);
  const result = await getPeriodStats({
    period: sp.period, year: num(sp.year), quarter: num(sp.quarter),
    fromWeek: num(sp.from), toWeek: num(sp.to), chartId: num(sp.chart), owner: sp.owner,
  });

  return (
    <>
      {result.status === "not-configured" && (
        <div className="notice"><p>尚未接駁 Supabase。</p></div>
      )}
      {result.status === "error" && (
        <div className="notice"><p><strong>讀取失敗：</strong>{result.message}</p></div>
      )}
      {result.status === "ok" && (
        <>
          <div className="panel" style={{ marginBottom: 18 }}>
            <StatsControls
              period={result.period} year={result.year} quarter={result.quarter}
              fromWeek={result.fromWeek} toWeek={result.toWeek}
              chartId={result.chart?.id} years={result.years}
              weeks={result.weeks} charts={result.charts}
              owners={result.ownerRows.map((o) => o.owner)}
              owner={result.selectedOwner?.owner}
            />
          </div>

          <div className="panel-head" style={{ marginBottom: 8 }}>
            <div>
              <h2 style={{ margin: 0 }}>
                {result.periodLabel}
                {result.chart ? `・${result.chart.name}` : "・全部榜（聯榜）"}
              </h2>
              <p className="panel-sub">
                涵蓋 {result.includedWeeks.length} 週
                {result.includedWeeks.length > 0 && (
                  <>（第 {Math.min(...result.includedWeeks.map((w) => w.week))}
                  –{Math.max(...result.includedWeeks.map((w) => w.week))} 週）</>
                )}
                {result.chart
                  ? " · 個別榜名次計分（頭 10 位 12–3 分）"
                  : " · 官方頒獎禮計法（每週聯榜 Top 10 累計）"}
              </p>
            </div>
            {!result.chart && (
              <AdminOnly>
                <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                  <Link
                    href={`/social?mode=stats-songs&year=${result.year}&period=${result.period === "quarter" ? "quarter" : "year"}&quarter=${result.quarter}`}
                    className="btn btn-sm"
                  >
                    📣 出歌曲 Top 10 圖
                  </Link>
                  <Link
                    href={`/social?mode=stats-artists&year=${result.year}&period=${result.period === "quarter" ? "quarter" : "year"}&quarter=${result.quarter}`}
                    className="btn btn-secondary btn-sm"
                  >
                    🎤 出歌手 Top 10 圖
                  </Link>
                </div>
              </AdminOnly>
            )}
          </div>

          {result.songRows.length > 0 && (
            <section className="kpi-grid">
              <div className="kpi-card kpi-highlight">
                <div className="kpi-label"><span>領先歌曲</span><span className="badge badge-gold">#1</span></div>
                <div className="kpi-value">
                  <Link href={`/songs/${result.songRows[0].songId}`}>{result.songRows[0].title}</Link>
                </div>
                <div className="kpi-sub">
                  {result.songRows[0].artist} · {result.songRows[0].totalPoints} 分（{result.songRows[0].champions} 週冠軍）
                </div>
              </div>
              <div className="kpi-card">
                <div className="kpi-label"><span>領先歌手</span><span className="badge badge-sky">#1</span></div>
                <div className="kpi-value">
                  {result.artistRows[0]
                    ? <Link href={`/artists/${result.artistRows[0].artistId}`}>{result.artistRows[0].name}</Link>
                    : "—"}
                </div>
                <div className="kpi-sub">
                  {result.artistRows[0]
                    ? `${formatPoints(result.artistRows[0].totalPoints)} 分 · ${result.artistRows[0].songCount} 首歌`
                    : "無資料"}
                </div>
              </div>
              <div className="kpi-card">
                <div className="kpi-label"><span>計分歌曲 / 歌手</span><span className="badge">涵蓋 {result.includedWeeks.length} 週</span></div>
                <div className="kpi-value">{result.songRows.length} 首 / {result.artistRows.length} 位</div>
                <div className="kpi-sub">期間累計總分 {result.totalPoints}</div>
              </div>
              <div className="kpi-card">
                <div className="kpi-label"><span>活躍榜主</span><span className="badge badge-green">榜主分析</span></div>
                <div className="kpi-value">{result.ownerRows.length} 位榜主</div>
                <div className="kpi-sub">
                  幕後資料已補齊：{result.creditedSongCount} / {result.songRows.length} 首
                </div>
              </div>
            </section>
          )}

          <StatsSectionToolbar />
          {result.songRows.length === 0 ? (
            <div className="notice"><p>呢段期間暫時未有計分資料。</p></div>
          ) : (
            <>
              <StatsSection id="charts" title="圖表" defaultOpen
                subtitle="頭 10 首歌曲／歌手總分、頭 5 首走勢">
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
              </StatsSection>
              <StatsSection id="songs" title="歌曲統計"
                subtitle={result.songRows.length > SONG_LIMIT
                  ? `頭 ${SONG_LIMIT} 首` : `${result.songRows.length} 首`}>
                <SongStatsTable
                  rows={result.songRows.slice(0, SONG_LIMIT)}
                  peakLabel={result.chart ? "該榜最高" : "聯榜最高"}
                />
              </StatsSection>
              <StatsSection id="artists" title="歌手統計"
                subtitle={`${result.artistRows.length} 位・男／女／組合／合作・本年新人 ${result.artistRows.filter((a) => a.debutYear === result.year).length} 位`}>
                <ArtistStatsSection rows={result.artistRows} year={result.year} embedded />
              </StatsSection>
              <StatsSection id="rookies" title="本年新人（生力軍）"
                subtitle={`${result.year} 年出道・${result.artistRows.filter((a) => a.debutYear === result.year).length} 位上榜新人`}>
                <ArtistStatsSection rows={result.artistRows} year={result.year} rookieOnly embedded />
              </StatsSection>
              <StatsSection id="credits" title="幕後統計"
                subtitle="詞／曲／編／監">
              <p className="muted">
                跟官方頒獎禮計法：歌曲只計每週聯榜Top10週數分數，
                同一崗位多人署名（以「/」分隔）平分該歌分數，總分可有 .5
                （如官方 2024 作曲人林家謙 4043.5、作詞人陳詠謙 5184.5、
                編曲人蘇道哲 3557.5、製作人林家謙 3451）。
                {result.creditsAvailable
                  ? `呢段期間 ${result.songRows.length} 首計分歌曲入面，${result.creditedSongCount} 首已填幕後資料；未填嘅歌曲唔會計入，排名會隨補齊資料變動。`
                  : "幕後欄位尚未建立：請先喺 Supabase SQL Editor 執行 supabase/song-credits.sql，再喺管理員頁逐首填詞／曲／編／監。"}
                {result.chart ? "（現正睇個別榜，幕後分數以該榜計分計；官方大獎以聯榜計。）" : ""}
              </p>
              {CREDIT_ROLES.map(({ key, label, awardLabel }) => (
                <div key={key}>
                  <h3>{awardLabel}（{label}）</h3>
                  <CreditTable rows={result.creditRows[key]} />
                </div>
              ))}
              </StatsSection>
            </>
          )}

          <StatsSection id="owners" title="榜主分析"
            subtitle={result.selectedOwner
              ? result.selectedOwner.owner
              : `${result.ownerRows.length} 位榜主`}>
          <p className="muted">
            按榜主（未填榜主以榜名計）統計呢段期間交榜情況、口味同同聯榜嘅一致度：
            「冠軍入聯榜頭十」即佢榜冠軍歌嗰週喺聯榜排頭十嘅比率。
            上面揀個別榜主可睇詳情。
          </p>
          {result.ownerRows.length === 0 ? (
            <div className="notice"><p>呢年暫時未有榜主資料。</p></div>
          ) : result.selectedOwner ? (
            <OwnerDetail o={result.selectedOwner} />
          ) : (
            <>
              <BarChart title="榜主交榜率（%）" unit="%"
                items={[...result.ownerRows]
                  .filter((o) => o.submissionRate !== null)
                  .sort((a, b) => (b.submissionRate ?? 0) - (a.submissionRate ?? 0))
                  .slice(0, 15)
                  .map((o) => ({
                    label: o.owner, sub: `已交 ${o.submittedWeeks}／${o.expectedWeeks} 週`,
                    value: Math.round((o.submissionRate ?? 0) * 100),
                  }))} />
              <BarChart title="榜主冠軍入聯榜頭十率（%）" unit="%"
                items={[...result.ownerRows]
                  .filter((o) => o.jointTop10Rate !== null)
                  .sort((a, b) => (b.jointTop10Rate ?? 0) - (a.jointTop10Rate ?? 0))
                  .slice(0, 15)
                  .map((o) => ({
                    label: o.owner, sub: `${o.jointTop10Count}／${o.championWeeks} 次冠軍`,
                    value: Math.round((o.jointTop10Rate ?? 0) * 100),
                  }))} />
              <OwnerTable rows={result.ownerRows} />
            </>
          )}
          </StatsSection>
        </>
      )}
    </>
  );
}

export default async function StatsPage({
  searchParams,
}: {
  searchParams: Promise<StatsSearchParams>;
}) {
  const sp = await searchParams;
  return (
    <main>
      <div className="page-head">
        <div>
          <h1 className="page-head-title">走勢與年度統計</h1>
          <p className="page-head-sub">
            按季、按年或指定週範圍分析歌曲、歌手（主唱全分／合唱半分）、幕後詞曲編監及榜主走勢。
          </p>
        </div>
      </div>
      {/* Keyed by params so changing period/year/chart re-shows the skeleton
          while the new stats are fetched. */}
      <Suspense key={JSON.stringify(sp)} fallback={<StatsLoading />}>
        <StatsContent sp={sp} />
      </Suspense>
    </main>
  );
}
