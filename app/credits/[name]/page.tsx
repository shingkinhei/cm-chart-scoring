import Link from "next/link";
import { formatPoints, getCreditDetail, type CreditRole } from "@/lib/supabase";
import CreditSongsTable from "./CreditSongsTable";

export const dynamic = "force-dynamic";

const ROLE_META: { key: CreditRole; label: string; awardLabel: string }[] = [
  { key: "lyricist", label: "填詞", awardLabel: "作詞人" },
  { key: "composer", label: "作曲", awardLabel: "作曲人" },
  { key: "arranger", label: "編曲", awardLabel: "編曲人" },
  { key: "producer", label: "監製", awardLabel: "製作人" },
];

export default async function CreditDetailPage({
  params,
}: {
  params: Promise<{ name: string }>;
}) {
  const { name } = await params;
  const decoded = decodeURIComponent(name);
  const result = await getCreditDetail(decoded);

  if (result.status === "not-configured") {
    return <main><div className="notice"><p>尚未接駁 Supabase。</p></div></main>;
  }
  if (result.status === "not-found") {
    return (
      <main>
        <div className="notice">
          <p>搵唔到「{decoded}」嘅幕後作品紀錄。<Link href="/credits">← 返回幕後查詢</Link></p>
        </div>
      </main>
    );
  }
  if (result.status === "error") {
    return <main><div className="notice notice-danger"><p><strong>讀取失敗：</strong>{result.message}</p></div></main>;
  }

  return (
    <main>
      <p><Link href="/credits">← 幕後查詢</Link></p>
      <div className="page-head" style={{ marginBottom: 14 }}>
        <div>
          <h1 className="page-head-title">{result.name}</h1>
          <p className="page-head-sub">
            參與共 {result.songs.length} 首歌曲（作品累計 {formatPoints(result.totalSongPoints)} 分；同一崗位多人署名平分該歌分數）
          </p>
        </div>
      </div>

      <section className="kpi-grid" aria-label="各崗位得分摘要">
        {ROLE_META.filter((m) => result.byRole[m.key].songCount > 0).map((m) => {
          const st = result.byRole[m.key];
          return (
            <div key={m.key} className="kpi-card">
              <div className="kpi-label">
                <span>{m.label}（{m.awardLabel}）</span>
                <span className="badge badge-gold">{st.songCount} 首</span>
              </div>
              <div className="kpi-value">{formatPoints(st.points)} 分</div>
              <div className="kpi-sub">
                冠軍週數 {st.champions} · 聯榜最高 {st.bestRank ? `#${st.bestRank}` : "—"}
              </div>
            </div>
          );
        })}
      </section>

      <CreditSongsTable songs={result.songs} availableRoles={result.roles} />
    </main>
  );
}
