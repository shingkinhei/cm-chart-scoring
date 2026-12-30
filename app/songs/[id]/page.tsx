import Link from "next/link";
import { ARTIST_TYPE_LABEL, getSongDetail, splitCollaborators } from "@/lib/supabase";
import { RankTrendChart } from "@/app/components/Charts";

export const dynamic = "force-dynamic";

function CreditLinks({ value }: { value: string | null }) {
  const names = splitCollaborators(value);
  if (names.length === 0) return <>—</>;
  return (
    <>
      {names.map((name, i) => (
        <span key={`${name}-${i}`}>
          {i > 0 && " / "}
          <Link href={`/credits/${encodeURIComponent(name)}`}>{name}</Link>
        </span>
      ))}
    </>
  );
}

export default async function SongDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const result = await getSongDetail(Number(id));
  if (result.status === "not-configured") {
    return <main><div className="notice"><p><strong>尚未接駁 Supabase。</strong></p></div></main>;
  }
  if (result.status === "not-found") {
    return <main><div className="notice"><p>搵唔到呢首歌。</p><p><Link href="/songs">← 返回歌曲列表</Link></p></div></main>;
  }
  if (result.status === "error") {
    return <main><div className="notice"><p><strong>讀取失敗：</strong>{result.message}</p></div></main>;
  }
  const { summary: s, history, latestCharts, latestYear, latestWeek } = result.detail;
  return (
    <main>
      <p><Link href="/songs">← 返回歌曲列表</Link></p>
      <h2>{s.title}</h2>
      <p>主唱：{s.artist} <span className="tag">{ARTIST_TYPE_LABEL[s.artistType]}</span></p>
      <p>合唱歌手：{s.collaborators ?? "—"}</p>
      <p>
        作詞：<CreditLinks value={s.lyricist} />　作曲：<CreditLinks value={s.composer} />　編曲：<CreditLinks value={s.arranger} />　監製：<CreditLinks value={s.producer} />
      </p>
      <p className="muted">累計分全年計法：只計每週聯榜Top10週數分數（官方頒獎禮計法）；冠軍次數即聯榜冠軍週數。</p>
      <p>推出年份：{s.releaseYear ?? "—"}　派台日期：{s.releaseDate ?? "—"}　語言：{s.language ?? "—"}</p>
      <div className="points-table">
        <div className="cell"><div className="pos">累計分</div><div className="pts">{s.cumulativePoints}</div></div>
        <div className="cell"><div className="pos">冠軍次數</div><div className="pts">{s.champions}</div></div>
        <div className="cell"><div className="pos">上榜週數</div><div className="pts">{s.weeksCharted}</div></div>
        <div className="cell"><div className="pos">最佳聯榜名次</div><div className="pts">{s.bestRank ?? "—"}</div></div>
        <div className="cell"><div className="pos">最近一週</div><div className="pts">{s.latestRank ? `#${s.latestRank}` : "—"}</div></div>
      </div>

      {history.length > 0 && (
        <RankTrendChart title="聯榜名次走勢（第 1 位喺頂）" history={history} />
      )}
      <h2>每週成績</h2>
      {history.length === 0 ? <p className="muted">未有上榜紀錄。</p> : (
        <table className="chart">
          <thead><tr><th>週數</th><th className="num">聯榜名次</th><th className="num">總分</th><th className="num">榜數</th><th className="num hide-sm">冠軍</th></tr></thead>
          <tbody>
            {history.map((h) => (
              <tr key={`${h.year}-${h.week}`} className={h.rank === 1 ? "champion top10" : h.rank <= 10 ? "top10" : ""}>
                <td>{h.year} 年第 {h.week} 週</td>
                <td className="num rank">{h.rank}</td>
                <td className="num">{h.points}</td>
                <td className="num">{h.chartCount}</td>
                <td className="num hide-sm">{h.champions}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}

      {latestYear && (
        <>
          <h2>最近一週（{latestYear} 年第 {latestWeek} 週）出現嘅會員榜</h2>
          {latestCharts.length === 0 ? <p className="muted">該週未有入榜紀錄。</p> : (
            <table className="chart">
              <thead><tr><th>會員榜</th><th className="num">名次</th><th className="num">得分</th></tr></thead>
              <tbody>
                {latestCharts.map((c) => (
                  <tr key={c.chart}><td>{c.chart}</td><td className="num">{c.position}</td><td className="num">{c.points}</td></tr>
                ))}
              </tbody>
            </table>
          )}
        </>
      )}
    </main>
  );
}
