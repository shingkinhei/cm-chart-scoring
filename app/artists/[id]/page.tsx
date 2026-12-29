import Link from "next/link";
import { ARTIST_TYPE_LABEL, formatPoints, getArtistDetail } from "@/lib/supabase";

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
        <div className="table-wrap">
          <table className="chart">
            <thead>
              <tr>
                <th>歌曲</th>
                <th className="num">年份</th>
                <th>角色</th>
                <th className="hide-sm">主唱／合唱</th>
                <th className="hide-sm">派台日期</th>
                <th className="num">聯榜最高</th>
                <th className="num hide-sm">上榜週數</th>
                <th className="num">計入分數</th>
              </tr>
            </thead>
            <tbody>
              {songs.map((s) => (
                <tr key={`${s.role}-${s.id}`} className={s.bestRank === 1 ? "champion" : ""}>
                  <td className="song-title">
                    <Link href={`/songs/${s.id}`}>{s.title}</Link>
                  </td>
                  <td className="num">
                    {s.releaseYear ?? (s.chartedYears.length ? s.chartedYears.join("／") : "—")}
                  </td>
                  <td>
                    <span className="tag">{s.role === "lead" ? "主唱" : "合唱"}</span>
                  </td>
                  <td className="hide-sm">
                    {s.role === "lead"
                      ? (s.collaborators ? `合唱：${s.collaborators}` : "—")
                      : `主唱：${s.leadArtist}`}
                  </td>
                  <td className="hide-sm">{s.releaseDate ?? "—"}</td>
                  <td className="num">{s.bestRank ?? "—"}</td>
                  <td className="num hide-sm">{s.weeksCharted || "—"}</td>
                  <td className="num">{formatPoints(s.creditedPoints)}
                    {s.role === "featured" && s.totalPoints > 0 && (
                      <span className="muted">（歌曲 {formatPoints(s.totalPoints)}）</span>
                    )}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </main>
  );
}
