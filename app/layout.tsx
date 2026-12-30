import type { Metadata } from "next";
import Link from "next/link";
import "./globals.css";

export const metadata: Metadata = {
  title: "CM會員共和榜聯榜計分",
  description: "CM會員共和榜每週聯榜計分系統：各會員榜頭10位計12–3分。",
};

const NAV_GROUPS: { label: string; links: { href: string; label: string }[] }[] = [
  { label: "主頁", links: [
    { href: "/", label: "主頁" },
    { href: "/rankings", label: "每周名次" },
    { href: "/stats", label: "本年統計" },
    { href: "/rules", label: "計分規則" },
  ]},
  { label: "搜尋", links: [
    { href: "/songs", label: "歌曲" },
    { href: "/artists", label: "歌手" },
    { href: "/stats#stats-credits", label: "幕後" },
    { href: "/charts", label: "會員榜" },
  ]},
  { label: "榜主", links: [
    { href: "/submit", label: "交榜" },
    { href: "/rotating", label: "輪流榜分配／交榜紀錄" },
  ]},
  { label: "管理員", links: [
    { href: "/admin#admin-songs", label: "歌曲" },
    { href: "/admin#admin-artists", label: "歌手" },
    { href: "/admin#admin-allocation", label: "榜分配" },
    { href: "/admin#admin-active-dates", label: "榜有效時間" },
    { href: "/admin#admin-submissions", label: "交榜情況" },
    { href: "/admin#admin-credits", label: "幕後 config" },
    { href: "/admin", label: "管理員主頁" },
    { href: "/settings", label: "設定" },
  ]},
];

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="zh-Hant"><body><div className="container">
      <header className="site">
        <h1><Link href="/" className="site-title">CM會員共和榜 · 聯榜計分</Link></h1>
        <nav className="site-nav" aria-label="主要導覽">
          {NAV_GROUPS.map((group) => (
            <details key={group.label} className="nav-group">
              <summary>{group.label} <span aria-hidden="true">▾</span></summary>
              <div className="nav-menu">
                {group.links.map((link) => (
                  <Link key={link.href + link.label} href={link.href}>{link.label}</Link>
                ))}
              </div>
            </details>
          ))}
        </nav>
      </header>
      {children}
      <footer className="site">各會員榜頭 10 位計 12–3 分，第 11 位打後不計分。</footer>
    </div></body></html>
  );
}
