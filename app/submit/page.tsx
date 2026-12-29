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
            憑管理員提供嘅交榜 PIN 碼即可交榜（唔使填榜主名稱）；點選候選歌曲、載入上週名次微調，或貼上文字自動填入；頭 10 位計 12–3 分。
          </p>
        </div>
      </div>
      <SubmitClient
        initialYear={num(params.year)}
        initialWeek={num(params.week)}
        initialChartId={num(params.chart)}
      />
      <div style={{ marginTop: 28 }}>
        <SubmissionTimetable compact />
      </div>
    </main>
  );
}
