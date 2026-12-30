import { getCredits, parseTimeRangeParams } from "@/lib/supabase";
import TimeRangeFilter from "@/app/components/TimeRangeFilter";
import CreditsClient from "./CreditsClient";

export const dynamic = "force-dynamic";

type TimeSearchParams = {
  range?: string;
  fy?: string;
  fw?: string;
  ty?: string;
  tw?: string;
  fd?: string;
  td?: string;
};

export default async function CreditsPage({
  searchParams,
}: {
  searchParams: Promise<TimeSearchParams>;
}) {
  const sp = await searchParams;
  const result = await getCredits(parseTimeRangeParams(sp));

  return (
    <main>
      <div className="page-head">
        <div>
          <h1 className="page-head-title">幕後查詢（詞／曲／編／監）</h1>
          <p className="page-head-sub">
            按姓名、崗位（填詞／作曲／編曲／監製）及自訂時間範圍搜尋幕後音樂人作品與得分；單一崗位多人署名平分該歌分數。
          </p>
        </div>
      </div>

      {result.status === "not-configured" && (
        <div className="notice"><p>尚未接駁 Supabase。</p></div>
      )}
      {result.status === "error" && (
        <div className="notice notice-danger"><p><strong>讀取失敗：</strong>{result.message}</p></div>
      )}
      {result.status === "ok" && (
        <>
          <TimeRangeFilter basePath="/credits" timeRange={result.timeRange} allowReleaseDate />
          {result.credits.length === 0 ? (
            <div className="notice">
              <p>
                呢段時間範圍內暫時未有已填寫嘅幕後資料
                （共 {result.totalSongCount} 首歌曲，其中 {result.creditedSongCount} 首已填寫幕後）。
              </p>
            </div>
          ) : (
            <CreditsClient
              credits={result.credits}
              creditedSongCount={result.creditedSongCount}
              totalSongCount={result.totalSongCount}
            />
          )}
        </>
      )}
    </main>
  );
}
