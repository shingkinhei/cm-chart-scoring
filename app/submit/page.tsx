import SubmitClient from "./SubmitClient";
import SubmissionTimetable from "@/app/components/SubmissionTimetable";

export const dynamic = "force-dynamic";

export default async function SubmitPage({
  searchParams,
}: {
  searchParams: Promise<{ year?: string; week?: string; chart?: string }>;
}) {
  const params = await searchParams;
  const num = (v?: string) => {
    const n = v ? Number(v) : NaN;
    return Number.isFinite(n) && n > 0 ? n : undefined;
  };
  return (
    <main>
      <div className="page-head">
        <div>
          <h1 className="page-head-title">榜主入榜交榜</h1>
          <p className="page-head-sub">
            三步完成交榜：揀榜入 PIN → 點選歌曲排位（或載入上週微調）→ 核對提交；頭 10 位計 12–3 分。
          </p>
        </div>
      </div>
      <SubmitClient
        initialYear={num(params.year)}
        initialWeek={num(params.week)}
        initialChartId={num(params.chart)}
      />
      <details className="panel submit-timetable-collapse" style={{ marginTop: 22 }}>
        <summary className="submit-timetable-summary">
          📅 查看本週及未來輪流榜交榜時間表（撳此展開）
        </summary>
        <div style={{ marginTop: 14 }}>
          <SubmissionTimetable compact />
        </div>
      </details>
    </main>
  );
}
