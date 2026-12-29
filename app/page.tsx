import Link from "next/link";
import { formatPoints, getDashboardData } from "@/lib/supabase";
import MovementBadge from "@/app/components/MovementBadge";
import { PointsTrendChart } from "@/app/components/Charts";
import { AdminOnly } from "@/app/components/AdminGate";

export const dynamic = "force-dynamic";

const PUBLIC_QUICK_LINKS = [
  { href: "/rankings", label: "每週完整名次", desc: "查閱歷週聯榜 Top 10 同完整得分" },
  { href: "/stats", label: "本年及季度走勢統計", desc: "歌曲、歌手、幕後詞曲編監及榜主分析" },
  { href: "/submit", label: "榜主入榜交榜", desc: "快速載入上週名次、點選候選歌提交" },
  { href: "/rotating", label: "輪流榜時間表", desc: "查閱本週及未來輪流榜交榜情況" },
];

const ADMIN_QUICK_LINKS = [
  {
    href: "/admin",
    label: "管理員資料整理",
    desc: "審核榜主提交、榜分配、歌曲與歌手管理及系統設定",
  },
  {
    href: "/social",
    label: "Social Media 出圖工作室",
    desc: "自定義 Widget 網格、用色及字體生成高清榜單圖卡及文案",
  },
];

export default async function HomePage() {
  const result = await getDashboardData();

  if (result.status !== "ok") {
    return (
      <main>
        <div className="page-head">
          <div>
            <h1 className="page-head-title">聯榜總覽儀表板</h1>
            <p className="page-head-sub">CM會員共和榜每週聯榜計分、走勢追蹤與榜主交榜。</p>
          </div>
          <div className="page-head-actions">
            <Link href="/submit" className="btn">＋ 榜主交榜</Link>
            <AdminOnly>
              <Link href="/social" className="btn btn-secondary">📣 Social 出圖</Link>
            </AdminOnly>
          </div>
        </div>

        {result.status === "not-configured" && (
          <div className="notice">
            <p>
              <strong>尚未接駁 Supabase。</strong>請於環境變數設定{" "}
              <code>NEXT_PUBLIC_SUPABASE_URL</code> 及 <code>NEXT_PUBLIC_SUPABASE_ANON_KEY</code> 後即可載入即時榜單數據。
              你亦可以先查閱 <Link href="/rules">計分規則</Link>。
            </p>
          </div>
        )}
        {result.status === "empty" && (
          <div className="notice">
            <p>
              暫時未有已計分嘅週數資料。榜主可由 <Link href="/submit">榜主交榜頁</Link> 提交名次。
            </p>
          </div>
        )}
        {result.status === "error" && (
          <div className="notice notice-danger">
            <p><strong>讀取儀表板資料失敗：</strong>{result.message}</p>
          </div>
        )}

        <section>
          <h2>快速功能入口</h2>
          <div className="quick-links-grid">
            {PUBLIC_QUICK_LINKS.map((item) => (
              <Link key={item.href} href={item.href} className="quick-link-card">
                <strong>{item.label}</strong>
                <span>{item.desc}</span>
              </Link>
            ))}
            <AdminOnly>
              {ADMIN_QUICK_LINKS.map((item) => (
                <Link key={item.href} href={item.href} className="quick-link-card">
                  <strong>{item.label}</strong>
                  <span>{item.desc}</span>
                </Link>
              ))}
            </AdminOnly>
          </div>
        </section>
      </main>
    );
  }

  const d = result.data;
  const top10 = d.rows.slice(0, 10);
  const maxPoints = Math.max(...top10.map((r) => r.totalPoints), 1);
  const subPct = d.submissionStatus.assignedCount > 0
    ? Math.round((d.submissionStatus.submittedCount / d.submissionStatus.assignedCount) * 100)
    : 0;

  return (
    <main>
      <div className="page-head">
        <div>
          <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap", marginBottom: 6 }}>
            <span className="badge badge-gold">{d.week.year} 年第 {d.week.week} 週</span>
            {d.prevWeek && (
              <span className="badge">對比 {d.prevWeek.year} 年第 {d.prevWeek.week} 週</span>
            )}
            {d.pendingSubmissionsCount > 0 && (
              <AdminOnly>
                <Link href="/admin#admin-submissions" className="badge badge-rose">
                  ● {d.pendingSubmissionsCount} 份榜主提交待審
                </Link>
              </AdminOnly>
            )}
          </div>
          <h1 className="page-head-title">聯榜走勢儀表板</h1>
          <p className="page-head-sub">
            共 {d.rows.length} 首歌曲上榜 · {d.submissionStatus.submittedCount} 個會員榜已計分
          </p>
        </div>
        <div className="page-head-actions">
          <Link href="/submit" className="btn">＋ 榜主交榜</Link>
          <AdminOnly>
            <Link href={`/social?mode=weekly&year=${d.week.year}&week=${d.week.week}`} className="btn btn-secondary">
              📣 出 Social Media 圖
            </Link>
          </AdminOnly>
          <Link href={`/rankings?year=${d.week.year}&week=${d.week.week}`} className="btn btn-ghost">
            完整排名 →
          </Link>
        </div>
      </div>

      {/* KPI Summary Strip */}
      <section className="kpi-grid" aria-label="本週重點指標">
        <div className="kpi-card kpi-highlight">
          <div className="kpi-label">
            <span>本週聯榜冠軍</span>
            <span className="badge badge-gold">#1</span>
          </div>
          <div className="kpi-value">
            {d.champion ? (
              d.champion.songId
                ? <Link href={`/songs/${d.champion.songId}`}>{d.champion.title}</Link>
                : d.champion.title
            ) : "—"}
          </div>
          <div className="kpi-sub">
            {d.champion
              ? `${d.champion.artist} · ${d.champion.totalPoints} 分 · ${d.champion.champions} 榜冠軍`
              : "未有資料"}
          </div>
        </div>

        <div className="kpi-card">
          <div className="kpi-label">
            <span>本週最大升幅</span>
            {d.biggestClimber?.delta && (
              <span className="move-badge move-up">▲ {d.biggestClimber.delta}</span>
            )}
          </div>
          <div className="kpi-value">
            {d.biggestClimber ? (
              d.biggestClimber.songId
                ? <Link href={`/songs/${d.biggestClimber.songId}`}>{d.biggestClimber.title}</Link>
                : d.biggestClimber.title
            ) : "—"}
          </div>
          <div className="kpi-sub">
            {d.biggestClimber
              ? `${d.biggestClimber.artist} · #${d.biggestClimber.prevRank} → #${d.biggestClimber.rank}`
              : "本週未有升幅紀錄"}
          </div>
        </div>

        <div className="kpi-card">
          <div className="kpi-label">
            <span>最高新上榜</span>
            {d.highestNewEntry && <span className="move-badge move-new">NEW</span>}
          </div>
          <div className="kpi-value">
            {d.highestNewEntry ? (
              d.highestNewEntry.songId
                ? <Link href={`/songs/${d.highestNewEntry.songId}`}>{d.highestNewEntry.title}</Link>
                : d.highestNewEntry.title
            ) : "—"}
          </div>
          <div className="kpi-sub">
            {d.highestNewEntry
              ? `${d.highestNewEntry.artist} · 空降第 ${d.highestNewEntry.rank} 位（共 ${d.newEntries.length} 首新歌）`
              : "本週未有新上榜歌曲"}
          </div>
        </div>

        <div className="kpi-card">
          <div className="kpi-label">
            <span>本週交榜進度</span>
            <span className={d.submissionStatus.missingCount === 0 ? "badge badge-green" : "badge badge-rose"}>
              {subPct}%
            </span>
          </div>
          <div className="kpi-value">
            {d.submissionStatus.submittedCount} / {d.submissionStatus.assignedCount} 榜
          </div>
          <div className="progress-track" style={{ marginTop: 4 }}>
            <div className="progress-fill" style={{ width: `${subPct}%` }} />
          </div>
          <div className="kpi-sub">
            {d.submissionStatus.missingCount > 0
              ? `尚有 ${d.submissionStatus.missingCount} 榜待交`
              : "本週所有應交會員榜已齊集"}
          </div>
        </div>
      </section>

      {/* Main Dashboard 2-Column Layout */}
      <div className="dashboard-grid">
        <div className="dashboard-stack">
          {/* Weekly Top 10 Table */}
          <section className="panel">
            <div className="panel-head">
              <div>
                <h2 className="panel-title">{d.week.year} 年第 {d.week.week} 週聯榜 Top 10</h2>
                <p className="panel-sub">只計入頭 10 位週數先會計入官方年度累計分</p>
              </div>
              <div style={{ display: "flex", gap: 8 }}>
                <AdminOnly>
                  <Link href={`/social?mode=weekly&year=${d.week.year}&week=${d.week.week}`} className="btn btn-secondary btn-sm">
                    出圖 / 文案
                  </Link>
                </AdminOnly>
                <Link href={`/rankings?year=${d.week.year}&week=${d.week.week}`} className="btn btn-ghost btn-sm">
                  全部 {d.rows.length} 首 →
                </Link>
              </div>
            </div>
            <div className="table-wrap">
              <table className="chart">
                <thead>
                  <tr>
                    <th className="num">名次</th>
                    <th>走勢</th>
                    <th>歌曲 / 主唱</th>
                    <th className="num hide-sm">週數</th>
                    <th className="num">榜數</th>
                    <th className="num hide-sm">冠軍</th>
                    <th className="num">總分</th>
                  </tr>
                </thead>
                <tbody>
                  {top10.map((row) => (
                    <tr key={`${row.rank}-${row.title}-${row.artist}`} className={row.rank === 1 ? "champion top10" : "top10"}>
                      <td className="num">
                        <span className={`rank-pill ${row.rank === 1 ? "rank-1" : row.rank <= 3 ? "rank-top3" : ""}`}>
                          {row.rank}
                        </span>
                      </td>
                      <td><MovementBadge row={row} /></td>
                      <td>
                        <div className="song-title">
                          {row.songId ? <Link href={`/songs/${row.songId}`}>{row.title}</Link> : row.title}
                        </div>
                        <div className="muted" style={{ fontSize: "0.82rem" }}>
                          {row.artistId ? <Link href={`/artists/${row.artistId}`} style={{ color: "var(--muted)" }}>{row.artist}</Link> : row.artist}
                          {row.collaborators ? ` feat. ${row.collaborators}` : ""}
                        </div>
                      </td>
                      <td className="num hide-sm muted">{row.weeksOnChart ?? 1}w</td>
                      <td className="num">{row.chartCount}</td>
                      <td className="num hide-sm">{row.champions > 0 ? <span className="badge badge-gold">{row.champions}</span> : "—"}</td>
                      <td className="num">
                        <span className="score-mini-wrap">
                          <span className="score-mini-bar">
                            <span className="score-mini-fill" style={{ width: `${Math.round((row.totalPoints / maxPoints) * 100)}%` }} />
                          </span>
                          <strong>{row.totalPoints}</strong>
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          {/* Multi-week Points Trend */}
          {d.trend.weeks.length > 1 && d.trend.series.length > 0 && (
            <PointsTrendChart
              title={`本週頭 5 首歌曲近 ${d.trend.weeks.length} 週分數走勢`}
              trend={d.trend}
            />
          )}
        </div>

        {/* Right Rail */}
        <div className="dashboard-stack">
          {/* Submission Progress Card */}
          <section className="panel">
            <div className="panel-head">
              <div>
                <h2 className="panel-title">榜主交榜情況</h2>
                <p className="panel-sub">{d.week.year} 年第 {d.week.week} 週會員榜狀態</p>
              </div>
              <Link href="/submit" className="btn btn-sm">去交榜</Link>
            </div>
            <div className="timetable-chips" style={{ marginBottom: 12 }}>
              {d.submissionStatus.charts.slice(0, 24).map((c) => (
                <Link
                  key={c.id}
                  href={c.submitted ? `/charts/${c.id}?year=${d.week.year}&week=${d.week.week}` : `/submit?year=${d.week.year}&week=${d.week.week}&chart=${c.id}`}
                  className="timetable-chip"
                  style={c.submitted ? undefined : { borderColor: "rgba(242, 107, 122, 0.4)", color: "var(--accent-2)" }}
                >
                  <span className={c.submitted ? "rotating-submitted" : "rotating-missing"}>
                    {c.submitted ? "✓" : "✗"}
                  </span>
                  <span>{c.name}</span>
                </Link>
              ))}
            </div>
            <div style={{ display: "flex", justifyContent: "space-between", fontSize: "0.84rem" }}>
              <Link href="/rotating">輪流榜時間表 →</Link>
              <AdminOnly>
                <Link href="/admin#admin-submissions">管理員審核 →</Link>
              </AdminOnly>
            </div>
          </section>

          {/* Movers & New Entries */}
          {(d.topClimbers.length > 0 || d.newEntries.length > 0) && (
            <section className="panel">
              <div className="panel-head">
                <h2 className="panel-title">本週走勢亮點</h2>
                <span className="badge badge-sky">升幅 / 新歌</span>
              </div>
              <div className="mover-list">
                {d.topClimbers.slice(0, 3).map((r) => (
                  <div className="mover-item" key={`climb-${r.rank}-${r.title}`}>
                    <div className="mover-info">
                      <div className="mover-title">
                        #{r.rank} {r.songId ? <Link href={`/songs/${r.songId}`}>{r.title}</Link> : r.title}
                      </div>
                      <div className="mover-sub">{r.artist} · 上週 #{r.prevRank}</div>
                    </div>
                    <MovementBadge row={r} />
                  </div>
                ))}
                {d.newEntries.slice(0, 3).map((r) => (
                  <div className="mover-item" key={`new-${r.rank}-${r.title}`}>
                    <div className="mover-info">
                      <div className="mover-title">
                        #{r.rank} {r.songId ? <Link href={`/songs/${r.songId}`}>{r.title}</Link> : r.title}
                      </div>
                      <div className="mover-sub">{r.artist} · {r.totalPoints} 分</div>
                    </div>
                    <MovementBadge row={r} />
                  </div>
                ))}
              </div>
            </section>
          )}

          {/* YTD Leaderboard Snapshot */}
          {d.ytdTopSongs.length > 0 && (
            <section className="panel">
              <div className="panel-head">
                <div>
                  <h2 className="panel-title">{d.week.year} 年度積分領先</h2>
                  <p className="panel-sub">官方計法：每週聯榜 Top 10 累計</p>
                </div>
                <Link href={`/stats?period=year&year=${d.week.year}`} className="btn btn-ghost btn-sm">詳情 →</Link>
              </div>
              <div className="mover-list">
                {d.ytdTopSongs.map((s, idx) => (
                  <div className="mover-item" key={s.songId}>
                    <span className={`rank-pill ${idx === 0 ? "rank-1" : idx < 3 ? "rank-top3" : ""}`}>{idx + 1}</span>
                    <div className="mover-info">
                      <div className="mover-title"><Link href={`/songs/${s.songId}`}>{s.title}</Link></div>
                      <div className="mover-sub">{s.artist}{s.champions > 0 ? ` · ${s.champions} 週冠軍` : ""}</div>
                    </div>
                    <strong className="num" style={{ color: "var(--accent)" }}>{s.totalPoints}</strong>
                  </div>
                ))}
              </div>
              {d.ytdTopArtists.length > 0 && (
                <>
                  <h3 style={{ fontSize: "0.9rem", color: "var(--muted)", margin: "16px 0 8px" }}>年度領先歌手（Top 5）</h3>
                  <div className="mover-list">
                    {d.ytdTopArtists.map((a, idx) => (
                      <div className="mover-item" key={a.artistId}>
                        <span className={`rank-pill ${idx === 0 ? "rank-1" : ""}`}>{idx + 1}</span>
                        <div className="mover-info">
                          <div className="mover-title"><Link href={`/artists/${a.artistId}`}>{a.name}</Link></div>
                          <div className="mover-sub">{a.champions > 0 ? `${a.champions} 次冠軍` : "持續上榜"}</div>
                        </div>
                        <strong className="num">{formatPoints(a.totalPoints)}</strong>
                      </div>
                    ))}
                  </div>
                </>
              )}
            </section>
          )}
        </div>
      </div>

      {/* Quick Navigation */}
      <section style={{ marginTop: 28 }}>
        <h2>快速功能入口</h2>
        <div className="quick-links-grid">
          {PUBLIC_QUICK_LINKS.map((item) => (
            <Link key={item.href} href={item.href} className="quick-link-card">
              <strong>{item.label}</strong>
              <span>{item.desc}</span>
            </Link>
          ))}
          <AdminOnly>
            {ADMIN_QUICK_LINKS.map((item) => (
              <Link key={item.href} href={item.href} className="quick-link-card">
                <strong>{item.label}</strong>
                <span>{item.desc}</span>
              </Link>
            ))}
          </AdminOnly>
        </div>
      </section>
    </main>
  );
}
