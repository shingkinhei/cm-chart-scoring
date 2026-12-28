import { getArtists } from "@/lib/supabase";
import ArtistsClient from "./ArtistsClient";

export const dynamic = "force-dynamic";

export default async function ArtistsPage() {
  const result = await getArtists();
  return (
    <main>
      <h2>歌手</h2>
      <p className="muted">
        每位歌手對應嘅歌曲：主唱計主唱歌曲，合唱（feat.／合作）計合唱歌曲。
        撳歌手名睇全部歌曲。總分跟官方頒獎禮計法：只計每週聯榜Top10週數分數，主唱全分、合唱半分（總分可有 .5）。
      </p>
      {result.status === "not-configured" && (
        <div className="notice"><p>尚未接駁 Supabase。</p></div>
      )}
      {result.status === "error" && (
        <div className="notice"><p><strong>讀取失敗：</strong>{result.message}</p></div>
      )}
      {result.status === "ok" && result.artists.length === 0 && (
        <div className="notice"><p>暫時未有歌手資料。</p></div>
      )}
      {result.status === "ok" && result.artists.length > 0 && (
        <ArtistsClient artists={result.artists} />
      )}
    </main>
  );
}
