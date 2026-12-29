import type { Metadata } from "next";
import Link from "next/link";
import SiteNav from "./components/SiteNav";
import "./globals.css";

export const metadata: Metadata = {
  title: "CM會員共和榜 · 聯榜計分儀表板",
  description: "CM會員共和榜每週聯榜計分系統：走勢儀表板、榜主交榜、管理員資料整理與 Social Media 出圖。",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="zh-Hant">
      <body>
        <SiteNav />
        <div className="container">
          {children}
          <footer className="site">
            <span>CM會員共和榜聯榜計分 · 各會員榜頭 10 位計 12–3 分，第 11 位打後不計分。</span>
            <div className="footer-links">
              <Link href="/rankings">每週名次</Link>
              <Link href="/stats">走勢統計</Link>
              <Link href="/submit">榜主交榜</Link>
              <Link href="/social">Social 出圖</Link>
              <Link href="/rules">計分規則</Link>
              <Link href="/admin" style={{ opacity: 0.7 }}>管理員登入</Link>
            </div>
          </footer>
        </div>
      </body>
    </html>
  );
}
