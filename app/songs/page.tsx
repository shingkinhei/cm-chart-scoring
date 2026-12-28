import { getSongs } from "@/lib/supabase";
import SongsClient from "./SongsClient";
import AddSongForm from "./AddSongForm";
import CrawlSongs from "./CrawlSongs";

export const dynamic = "force-dynamic";

export default async function SongsPage() {
  const result = await getSongs();
  return (
    <main>
      <h2>歌曲</h2>
      <p className="muted">累計分全年計法：只計每週聯榜Top10週數分數（官方頒獎禮計法）；冠軍即聯榜冠軍週數。</p>
      {result.status === "not-configured" && (
        <div className="notice"><p><strong>尚未接駁 Supabase。</strong>請設定 <code>NEXT_PUBLIC_SUPABASE_URL</code> 同 <code>NEXT_PUBLIC_SUPABASE_ANON_KEY</code> 後再嚟睇歌曲列表。</p></div>
      )}
      {result.status === "error" && (
        <div className="notice"><p><strong>讀取 Supabase 失敗：</strong>{result.message}</p><p className="muted">請檢查環境變數同 migration 是否已執行（包括 artist_type、collaborators 同 release_date／language migration）。</p></div>
      )}
      {result.status === "empty" && (
        <>
          <AddSongForm artists={[]} />
          <CrawlSongs songs={[]} />
          <div className="notice"><p>暫時未有任何歌曲資料。可以用上面「加入歌曲」，或者喺管理員介面入榜後自動出現。</p></div>
        </>
      )}
      {result.status === "ok" && (
        <>
          <AddSongForm artists={result.artists} />
          <CrawlSongs songs={result.songs} />
          <SongsClient songs={result.songs} years={result.years} artists={result.artists} />
        </>
      )}
    </main>
  );
}
