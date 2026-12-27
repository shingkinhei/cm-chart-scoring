import { getSongs } from "@/lib/supabase";
import SongsClient from "./SongsClient";

export const dynamic = "force-dynamic";

export default async function SongsPage() {
  const result = await getSongs();
  return (
    <main>
      <h2>歌曲</h2>
      {result.status === "not-configured" && (
        <div className="notice"><p><strong>尚未接駁 Supabase。</strong>請設定 <code>NEXT_PUBLIC_SUPABASE_URL</code> 同 <code>NEXT_PUBLIC_SUPABASE_ANON_KEY</code> 後再嚟睇歌曲列表。</p></div>
      )}
      {result.status === "error" && (
        <div className="notice"><p><strong>讀取 Supabase 失敗：</strong>{result.message}</p><p className="muted">請檢查環境變數同 migration 是否已執行（包括 artist_type migration）。</p></div>
      )}
      {result.status === "empty" && (
        <div className="notice"><p>暫時未有任何歌曲資料。喺管理員介面入榜後，歌曲會自動出現喺呢度。</p></div>
      )}
      {result.status === "ok" && (
        <SongsClient songs={result.songs} years={result.years} artists={result.artists} />
      )}
    </main>
  );
}
