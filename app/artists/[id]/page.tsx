import Link from "next/link";
import { ARTIST_TYPE_LABEL, formatPoints, getArtistDetail } from "@/lib/supabase";
import ArtistSongsTable from "./ArtistSongsTable";

export const dynamic = "force-dynamic";

export default async function ArtistDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const result = await getArtistDetail(Number(id));
  if (result.status === "not-configured")
    return <main><div className="notice"><p>尚未接駁 Supabase。</p></div></main>;
  if (result.status === "not-found")
    return (
      <main>
        <div className="notice">
          <p>搵唔到呢位歌手。<Link href="/artists">返歌手列表</Link></p>
        </div>
      </main>
    );
  if (result.status === "error")
    return <main><div className="notice"><p><strong>讀取失敗：</strong>{result.message}</p></div></main>;

  const { artist, songs } = result;
  const lead = songs.filter((s) => s.role === "lead");
  const featured = songs.filter((s) => s.role === "featured");
  const leadPoints = lead.reduce((sum, s) => sum + s.creditedPoints, 0);
  const featuredPoints = featured.reduce((sum, s) => sum + s.creditedPoints, 0);
  const totalPoints = leadPoints + featuredPoints;

  return (
    <main>
      <p><Link href="/artists">← 歌手列表</Link></p>
      <h2>{artist.name}</h2>
      <p className="muted">
        <span className="tag">{ARTIST_TYPE_LABEL[artist.artistType]}</span>{" "}
        {artist.debutYear && <><span className="tag">{artist.debutYear} 年出道</span>{" "}</>}
        主唱 {lead.length} 首・合唱 {featured.length} 首・共 {songs.length} 首
        ・累積 {formatPoints(totalPoints)} 分（主唱 {formatPoints(leadPoints)}
        ＋合唱半分 {formatPoints(featuredPoints)}；官方計法：只計每週聯榜Top10週，主唱全分、合唱半分）
      </p>
      {songs.length === 0 ? (
        <div className="notice">
          <p>呢位歌手暫時未有對應歌曲。</p>
        </div>
      ) : (
        <ArtistSongsTable songs={songs} />
      )}
    </main>
  );
}
