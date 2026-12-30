import Link from "next/link";

const GROUPS = [
  { title: "主頁", links: [
    { href: "/rankings", label: "每周名次", desc: "每週聯榜名次同分數" },
    { href: "/stats", label: "本年統計", desc: "歌曲／歌手／幕後／榜主統計" },
  ]},
  { title: "搜尋", links: [
    { href: "/songs", label: "歌曲", desc: "搜尋歌曲同上榜紀錄" },
    { href: "/artists", label: "歌手", desc: "搜尋歌手同作品" },
    { href: "/stats#stats-credits", label: "幕後", desc: "詞／曲／編／監統計" },
    { href: "/charts", label: "會員榜", desc: "各會員榜列表" },
  ]},
  { title: "榜主", links: [
    { href: "/submit", label: "交榜", desc: "填寫每週名次提交" },
    { href: "/rotating", label: "輪流榜分配／交榜紀錄", desc: "分配時間表同交榜情況" },
  ]},
  { title: "管理員", links: [
    { href: "/admin#admin-songs", label: "歌曲", desc: "修改歌曲資料" },
    { href: "/admin#admin-artists", label: "歌手", desc: "修改歌手資料同分類" },
    { href: "/admin#admin-allocation", label: "榜分配", desc: "每週分配邊啲榜" },
    { href: "/admin#admin-active-dates", label: "榜有效時間", desc: "榜年份同生效期" },
    { href: "/admin#admin-submissions", label: "交榜情況", desc: "已交／欠交同待審提交" },
    { href: "/admin#admin-credits", label: "幕後 config", desc: "詞／曲／編／監人員同別名" },
  ]},
];

export default function HomePage() {
  return (
    <main>
      <h2>主頁</h2>
      {GROUPS.map((g) => (
        <section key={g.title} className="home-group">
          <h3>{g.title}</h3>
          <div className="home-links">
            {g.links.map((l) => (
              <Link key={l.href + l.label} href={l.href} className="home-link">
                <strong>{l.label}</strong><span className="muted">{l.desc}</span>
              </Link>
            ))}
          </div>
        </section>
      ))}
      <p className="muted"><Link href="/rules">計分規則</Link> · <Link href="/settings">設定</Link></p>
    </main>
  );
}
