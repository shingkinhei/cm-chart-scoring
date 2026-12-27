import { getCharts, getYears } from "@/lib/supabase";
import ChartsClient from "./ChartsClient";

export const dynamic = "force-dynamic";

export default async function ChartsPage() {
  const [result, years] = await Promise.all([getCharts(), getYears()]);
  return (
    <main>
      <h2>榜單</h2>
      {result.status === "not-configured" && <div className="notice"><p>尚未接駁 Supabase。</p></div>}
      {result.status === "error" && <div className="notice"><p><strong>讀取失敗：</strong>{result.message}</p></div>}
      {result.status === "ok" && <ChartsClient charts={result.charts} years={years} />}
    </main>
  );
}
