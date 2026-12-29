import { getArtists, parseTimeRangeParams } from "@/lib/supabase";
import ArtistsClient from "./ArtistsClient";
import TimeRangeFilter from "@/app/components/TimeRangeFilter";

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

export default async function ArtistsPage({
  searchParams,
}: {
  searchParams: Promise<TimeSearchParams>;
}) {
  const sp = await searchParams;
  const result = await getArtists(parseTimeRangeParams(sp));
  return (
    <main>
      <div className="page-head">
        <div>
          <h1 className="page-head-title">歌手查詢</h1>
          <p className="page-head-sub">
            支援分類、出道年份及自訂時間範圍篩選；總分跟官方頒獎禮計法：主唱全分、合唱半分（只計聯榜 Top 10 週）。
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
          <TimeRangeFilter basePath="/artists" timeRange={result.timeRange} />
          {result.artists.length === 0 ? (
            <div className="notice"><p>呢段時間範圍內暫時未有符合嘅上榜歌手資料。</p></div>
          ) : (
            <ArtistsClient artists={result.artists} />
          )}
        </>
      )}
    </main>
  );
}
