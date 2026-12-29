import Link from "next/link";
import {
  getSubmissionTimetable,
  type TimetableChartStatus,
  type TimetableEntry,
} from "@/lib/supabase";

const STATUS_LABEL: Record<TimetableChartStatus, string> = {
  submitted: "已交",
  missing: "欠交",
  pending: "待交",
};
const STATUS_MARK: Record<TimetableChartStatus, string> = {
  submitted: "✓",
  missing: "✗",
  pending: "…",
};

function fmt(iso: string, withYear = false): string {
  const [y, m, d] = iso.split("-").map(Number);
  return withYear ? `${y}年${m}月${d}日` : `${m}月${d}日`;
}

function deadlineLabel(e: TimetableEntry): string {
  if (e.phase === "past") return `期限 ${fmt(e.endsOn)}（已過）`;
  if (e.daysToDeadline === 0) return `期限 ${fmt(e.endsOn)}（今日到期）`;
  return `期限 ${fmt(e.endsOn)}（仲有 ${e.daysToDeadline} 日）`;
}

function EntryRow({ e }: { e: TimetableEntry }) {
  const submitted = e.assigned.filter((a) => a.status === "submitted").length;
  const phaseLabel =
    e.phase === "current" ? "本週" : e.phase === "upcoming" ? "即將" : "已完結";
  return (
    <tr className={e.phase === "current" ? "timetable-current" : undefined}>
      <td className="song-title timetable-week">
        {e.year} 年第 {e.week} 週
        <span className="tag"> {phaseLabel}</span>
        {!e.recorded && <span className="tag"> 推算</span>}
        <div className="muted timetable-dates">
          {e.approx ? "約 " : ""}{fmt(e.startsOn, true)} 至 {fmt(e.endsOn)}
        </div>
        <div className="muted timetable-dates">{deadlineLabel(e)}</div>
      </td>
      <td>
        {e.assigned.length > 0 ? (
          <div className="timetable-chips">
            {e.assigned.map(({ chart, status }) => (
              <span key={chart.id} className={`timetable-chip rotating-${status === "pending" ? "not-assigned" : status}`}>
                {STATUS_MARK[status]}{" "}
                <Link href={`/charts/${chart.id}`}>{chart.name}</Link>
                <span className="muted"> {STATUS_LABEL[status]}</span>
                {status === "pending" && (
                  <>
                    {" · "}
                    <Link href={`/submit?year=${e.year}&week=${e.week}&chart=${chart.id}`}>交榜</Link>
                  </>
                )}
              </span>
            ))}
          </div>
        ) : e.pool.length > 0 ? (
          <>
            <span className="muted">分配未定，輪流榜池（{e.pool.length} 個）：</span>
            <div className="timetable-chips">
              {e.pool.map((c) => (
                <span key={c.id} className="timetable-chip">
                  <Link href={`/charts/${c.id}`}>{c.name}</Link>
                </span>
              ))}
            </div>
          </>
        ) : (
          <span className="muted">未有分配紀錄</span>
        )}
      </td>
      <td className="num timetable-summary">
        {e.assigned.length > 0 ? (
          <>
            已交 {submitted}／{e.assigned.length}
            {e.assigned.some((a) => a.status === "missing") && (
              <div className="admin-missing">
                欠 {e.assigned.filter((a) => a.status === "missing").length}
              </div>
            )}
            {e.assigned.some((a) => a.status === "pending") && (
              <div className="muted">
                待交 {e.assigned.filter((a) => a.status === "pending").length}
              </div>
            )}
          </>
        ) : e.pool.length > 0 ? (
          <span className="muted">待分配</span>
        ) : (
          "—"
        )}
      </td>
    </tr>
  );
}

/**
 * 交榜分配時間表. Full version (recent + current + upcoming weeks) for
 * /rotating; compact version (current/upcoming only) for /submit.
 * Deadline = last day of the week period (no separate deadline data).
 */
export default async function SubmissionTimetable({
  compact = false,
}: {
  compact?: boolean;
}) {
  const result = await getSubmissionTimetable();
  if (result.status === "not-configured") return null;
  if (result.status === "error") {
    return (
      <div className="notice">
        <p><strong>時間表讀取失敗：</strong>{result.message}</p>
      </div>
    );
  }
  const rows = compact ? result.upcoming : result.entries;
  if (rows.length === 0) return null;
  return (
    <section>
      <h2>交榜分配時間表</h2>
      <p className="muted">
        {compact
          ? "本週同即將到來週數嘅輪流榜分配；撳「交榜」可預填年份、週數同榜名。"
          : "最近幾週、本週同即將到來週數嘅輪流榜分配同交榜狀態。"}
        系統未有獨立截止時間，期限以週期最後一日顯示；未有分配紀錄嘅未來週數會列出輪流榜池，分配以官方公佈為準。
        {compact && (
          <>
            {" "}<Link href="/rotating">睇完整分配及交榜紀錄 →</Link>
          </>
        )}
      </p>
      <div className="rotating-scroll">
        <table className="chart timetable">
          <thead>
            <tr>
              <th>週期</th>
              <th>分配輪流榜</th>
              <th className="num">狀態</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((e) => (
              <EntryRow key={`${e.year}-${e.week}-${e.startsOn}`} e={e} />
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
