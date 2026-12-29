import type { Metadata } from "next";
import Link from "next/link";
import "./globals.css";

export const metadata: Metadata = {
  title: "CM會員共和榜聯榜計分",
  description: "CM會員共和榜每週聯榜計分系統：各會員榜頭10位計12–3分。",
};

export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="zh-Hant">
      <body>
        <div className="container">
          <header className="site">
            <h1>CM會員共和榜 · 聯榜計分</h1>
            <nav>
              <Link href="/rankings">榜單名次</Link>
              <Link href="/charts">榜單</Link>
              <Link href="/rotating">輪流榜</Link>
              <Link href="/songs">歌曲</Link>
              <Link href="/artists">歌手</Link>
              <Link href="/stats">統計</Link>
              <Link href="/submit">榜主交榜</Link>
              <Link href="/settings">設定</Link>
              <Link href="/admin">管理員</Link>
              <Link href="/rules">計分規則</Link>
            </nav>
          </header>
          {children}
          <footer className="site">
            各會員榜頭 10 位計 12–3 分，第 11 位打後不計分。
          </footer>
        </div>
      </body>
    </html>
  );
}
