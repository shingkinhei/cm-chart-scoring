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
      <h2>榜主交榜</h2>
      <SubmitClient
        initialYear={num(params.year)}
        initialWeek={num(params.week)}
        initialChartId={num(params.chart)}
      />
      <SubmissionTimetable compact />
    </main>
  );
}
