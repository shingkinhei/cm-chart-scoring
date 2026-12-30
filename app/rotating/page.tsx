import Link from "next/link";
import { getRotatingSchedule, type RotatingStatus } from "@/lib/supabase";
import SubmissionTimetable from "@/app/components/SubmissionTimetable";

export const dynamic = "force-dynamic";

const STATUS_LABEL: Record<RotatingStatus, string> = {
  submitted: "已交",
  "fill-in": "補上",
  missing: "欠交",
  "not-assigned": "未分配",
};
const STATUS_MARK: Record<RotatingStatus, string> = {
  submitted: "✓",
  "fill-in": "★",
  missing: "✗",
  "not-assigned": "·",
};

export default async function RotatingPage({
  searchParams,
}: {
  searchParams: Promise<{ year?: string }>;
}) {
  const params = await searchParams;
  const yearParam = params.year ? Number(params.year) : undefined;
  const result = await getRotatingSchedule(
    yearParam !== undefined && Number.isFinite(yearParam) ? yearParam : undefined,
  );

  return (
    <main>
      <h2>輪流榜分配及交榜紀錄</h2>
      <p className="muted">
        每週邊啲輪流榜獲分配、已交定欠交，同每個輪流榜嘅交榜紀錄。
        「已交」以交榜紀錄或已有入榜資料為準；「★ 補上」係按全年輪流次序推算、因當週有人欠交榜而順位補上嘅輪流榜；
        獲分配但未交係「欠交」；冇紀錄即嗰週「未分配」。
      </p>
      <SubmissionTimetable />
      {result.status === "not-configured" && (
        <div className="notice"><p>尚未接駁 Supabase。</p></div>
      )}
      {result.status === "error" && (
        <div className="notice"><p><strong>讀取失敗：</strong>{result.message}</p></div>
      )}
      {result.status === "ok" && (
        <>
          <div className="admin-row" style={{ marginBottom: 16 }}>
            <span className="muted">年度</span>
            {result.years.map((y) => (
              <Link
                key={y}
                href={`/rotating?year=${y}`}
                className="tag"
                style={y === result.year
                  ? { color: "var(--accent)", borderColor: "var(--accent)", fontWeight: 700 }
                  : undefined}
              >
                {y} 年
              </Link>
            ))}
          </div>

          <p>
            {result.year} 年：{result.totals.rotatingCharts} 個輪流榜、共{" "}
            {result.totals.weeks} 週；分配 {result.totals.assigned} 次，
            已交 <span className="admin-submitted">{result.totals.submitted}</span> 次
            {result.totals.fillIn > 0 && (
              <>（其中因欠交補上 <span style={{ color: "var(--accent)", fontWeight: 700 }}>{result.totals.fillIn}</span> 次）</>
            )}
            ，欠交 <span className="admin-missing">{result.totals.missing}</span> 次
            {result.totals.assigned > 0 && (
              <>（交榜率 {Math.round((result.totals.submitted / result.totals.assigned) * 100)}%）</>
            )}。
          </p>

          {result.charts.length === 0 && (
            <div className="notice"><p>{result.year} 年未有輪流榜。</p></div>
          )}

          {result.charts.length > 0 && (
            <>
              <h2>每週分配名單</h2>
              <div className="rotating-scroll">
                <table className="chart rotating-matrix">
                  <thead>
                    <tr>
                      <th>週</th>
                      {result.charts.map((c) => (
                        <th key={c.id}>
                          <Link href={`/charts/${c.id}`}>{c.name}</Link>
                        </th>
                      ))}
                      <th className="num">已交／分配</th>
                    </tr>
                  </thead>
                  <tbody>
                    {[...result.weekRows].reverse().map((row) => (
                      <tr key={row.week}>
                        <td className="song-title">
                          第 {row.week} 週
                          {row.startsOn && (
                            <div className="muted timetable-dates">
                              {row.startsOn.slice(5).replace("-", "月")}日開始
                            </div>
                          )}
                        </td>
                        {result.charts.map((c) => {
                          const s = row.statusByChart[c.id] ?? "not-assigned";
                          return (
                            <td
                              key={c.id}
                              className={`rotating-cell rotating-${s}`}
                              title={
                                s === "fill-in"
                                  ? `${c.name}：因當週有人欠交榜而補上`
                                  : `${c.name}：${STATUS_LABEL[s]}`
                              }
                            >
                              {STATUS_MARK[s]}<span className="hide-sm"> {STATUS_LABEL[s]}</span>
                            </td>
                          );
                        })}
                        <td className="num">
                          {row.submitted.length}／{row.assigned.length}
                          {row.fillIns.length > 0 && (
                            <span style={{ color: "var(--accent)" }}>（補 {row.fillIns.length}）</span>
                          )}
                          {row.missing.length > 0 && (
                            <span className="admin-missing">（欠 {row.missing.length}）</span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <p className="muted">✓ 原定已交　★ 因欠交補上　✗ 欠交　· 未分配</p>

              <h2>各輪流榜交榜紀錄</h2>
              <div className="rotating-scroll">
                <table className="chart">
                  <thead>
                    <tr>
                      <th>輪流榜</th>
                      <th className="hide-sm">榜主</th>
                      <th className="num">分配</th>
                      <th className="num">已交</th>
                      <th className="num">因欠交補上</th>
                      <th className="num">欠交</th>
                      <th className="num">交榜率</th>
                      <th className="num hide-sm">最近交榜</th>
                    </tr>
                  </thead>
                  <tbody>
                    {result.histories.map((h) => (
                      <tr key={h.chart.id}>
                        <td className="song-title">
                          <Link href={`/charts/${h.chart.id}`}>{h.chart.name}</Link>
                          {!h.chart.active && <span className="tag"> 已停用</span>}
                        </td>
                        <td className="hide-sm muted">{h.chart.owner ?? "—"}</td>
                        <td className="num">{h.assignedCount}</td>
                        <td className="num admin-submitted">{h.submittedCount}</td>
                        <td className="num">
                          {h.fillInCount > 0 ? (
                            <span className="fillin-chip">{h.fillInCount}</span>
                          ) : (
                            <span className="muted">0</span>
                          )}
                        </td>
                        <td className="num admin-missing">{h.missingCount}</td>
                        <td className="num">
                          {h.submissionRate === null
                            ? "—"
                            : `${Math.round(h.submissionRate * 100)}%`}
                        </td>
                        <td className="num hide-sm">
                          {h.lastSubmittedWeek === null ? "—" : `第 ${h.lastSubmittedWeek} 週`}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {result.histories.map((h) => (
                <details key={h.chart.id} className="stats-section">
                  <summary className="stats-section-summary">
                    <span className="stats-section-title">{h.chart.name}</span>
                    <span className="stats-section-subtitle">
                      分配 {h.assignedCount}・已交 {h.submittedCount}
                      {h.fillInCount > 0 ? `（含補上 ${h.fillInCount}）` : ""}
                      ・欠交 {h.missingCount}
                    </span>
                    <span className="stats-section-chevron" aria-hidden>▾</span>
                  </summary>
                  <div className="stats-section-body">
                    <p>
                      <strong>已交週數：</strong>
                      {h.submittedWeeks.length
                        ? h.submittedWeeks.map((w) => `第 ${w} 週`).join("、")
                        : "未有"}
                    </p>
                    <p>
                      <strong>因欠交補上週數：</strong>
                      {h.fillInWeeks.length
                        ? h.fillInWeeks.map((w) => `第 ${w} 週`).join("、")
                        : "未有"}
                    </p>
                    <p>
                      <strong>欠交週數：</strong>
                      {h.missingWeeks.length
                        ? h.missingWeeks.map((w) => `第 ${w} 週`).join("、")
                        : "未有"}
                    </p>
                    <p className="muted">
                      生效期 {h.chart.formActiveDate ?? "…"} 至 {h.chart.toActiveDate ?? "…"}
                      {" · "}
                      <Link href={`/charts/${h.chart.id}`}>睇榜單詳情 →</Link>
                    </p>
                  </div>
                </details>
              ))}
            </>
          )}
        </>
      )}
    </main>
  );
}
