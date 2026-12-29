import { getSongs, parseTimeRangeParams } from "@/lib/supabase";
import SongsClient from "./SongsClient";
import AddSongForm from "./AddSongForm";
import CrawlSongs from "./CrawlSongs";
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

export default async function SongsPage({
  searchParams,
}: {
  searchParams: Promise<TimeSearchParams>;
}) {
  const sp = await searchParams;
  const result = await getSongs(parseTimeRangeParams(sp));
  return (
    <main>
      <div className="page-head">
        <div>
          <h1 className="page-head-title">歌曲查詢</h1>
          <p className="page-head-sub">
            支援歌名、歌手、詞曲編監及自訂時間範圍篩選；累計分只計每週聯榜 Top 10 週數分數（官方頒獎禮計法）。
          </p>
        </div>
      </div>
      {result.status === "not-configured" && (
        <div className="notice"><p><strong>尚未接駁 Supabase。</strong>請設定 <code>NEXT_PUBLIC_SUPABASE_URL</code> 同 <code>NEXT_PUBLIC_SUPABASE_ANON_KEY</code> 後再嚟睇歌曲列表。</p></div>
      )}
      {result.status === "error" && (
        <div className="notice notice-danger"><p><strong>讀取 Supabase 失敗：</strong>{result.message}</p><p className="muted">請檢查環境變數同 migration 是否已執行。</p></div>
      )}
      {result.status === "empty" && (
        <>
          <AddSongForm artists={[]} />
          <CrawlSongs songs={[]} />
          <div className="notice"><p>暫時未有任何歌曲資料。</p></div>
        </>
      )}
      {result.status === "ok" && (
        <>
          <AddSongForm artists={result.artists} />
          <CrawlSongs songs={result.songs} />
          <TimeRangeFilter basePath="/songs" timeRange={result.timeRange} allowReleaseDate />
          <SongsClient songs={result.songs} years={result.years} artists={result.artists} />
        </>
      )}
    </main>
  );
}
