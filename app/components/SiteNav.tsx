"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";

const PRIMARY_LINKS = [
  { href: "/", label: "總覽 Dashboard" },
  { href: "/rankings", label: "每週名次" },
  { href: "/stats", label: "走勢統計" },
  { href: "/social", label: "Social 出圖" },
  { href: "/admin", label: "管理員" },
];

const DATABASE_LINKS = [
  { href: "/songs", label: "歌曲庫" },
  { href: "/artists", label: "歌手庫" },
  { href: "/charts", label: "會員榜單" },
  { href: "/rotating", label: "輪流榜時間表" },
  { href: "/stats#stats-credits", label: "幕後詞曲編監" },
];

const EXTRA_LINKS = [
  { href: "/rules", label: "計分規則" },
  { href: "/settings", label: "系統設定" },
];

export default function SiteNav() {
  const pathname = usePathname();
  const [dbOpen, setDbOpen] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const dropdownRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setDbOpen(false);
    setMobileOpen(false);
  }, [pathname]);

  useEffect(() => {
    function onClickOutside(e: MouseEvent) {
      if (dropdownRef.current && !dropdownRef.current.contains(e.target as Node)) {
        setDbOpen(false);
      }
    }
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") {
        setDbOpen(false);
        setMobileOpen(false);
      }
    }
    document.addEventListener("mousedown", onClickOutside);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onClickOutside);
      document.removeEventListener("keydown", onKey);
    };
  }, []);

  const isActive = (href: string) => {
    const clean = href.split("#")[0];
    if (clean === "/") return pathname === "/";
    return pathname === clean || pathname.startsWith(`${clean}/`);
  };

  const dbActive = DATABASE_LINKS.some((l) => isActive(l.href)) || EXTRA_LINKS.some((l) => isActive(l.href));

  return (
    <div className="site-header-wrap">
      <header className="site-header-inner">
        <Link href="/" className="site-brand">
          <span className="site-brand-mark" aria-hidden="true">CM</span>
          <span>CM會員共和榜</span>
          <span className="site-brand-sub">聯榜計分</span>
        </Link>

        <nav className="site-nav-desktop" aria-label="主要導覽">
          {PRIMARY_LINKS.map((item) => (
            <Link
              key={item.href}
              href={item.href}
              className={`nav-link${isActive(item.href) ? " active" : ""}`}
            >
              {item.label}
            </Link>
          ))}

          <div className="nav-dropdown" ref={dropdownRef}>
            <button
              type="button"
              className={`nav-link${dbActive ? " active" : ""}`}
              aria-expanded={dbOpen}
              onClick={() => setDbOpen((v) => !v)}
            >
              資料庫 <span aria-hidden="true">▾</span>
            </button>
            {dbOpen && (
              <div className="nav-dropdown-panel" role="menu">
                {DATABASE_LINKS.map((item) => (
                  <Link
                    key={item.href}
                    href={item.href}
                    className={isActive(item.href) ? "active" : undefined}
                    onClick={() => setDbOpen(false)}
                  >
                    {item.label}
                  </Link>
                ))}
                <div className="nav-dropdown-divider" />
                {EXTRA_LINKS.map((item) => (
                  <Link
                    key={item.href}
                    href={item.href}
                    className={isActive(item.href) ? "active" : undefined}
                    onClick={() => setDbOpen(false)}
                  >
                    {item.label}
                  </Link>
                ))}
              </div>
            )}
          </div>

          <Link href="/submit" className="nav-cta" style={{ marginLeft: 6 }}>
            ＋ 榜主交榜
          </Link>
        </nav>

        <button
          type="button"
          className="nav-mobile-toggle"
          aria-expanded={mobileOpen}
          onClick={() => setMobileOpen((v) => !v)}
        >
          {mobileOpen ? "✕ 關閉" : "☰ 選單"}
        </button>
      </header>

      <div className={`nav-mobile-drawer${mobileOpen ? " open" : ""}`}>
        <div className="nav-mobile-grid">
          <Link href="/" className={isActive("/") ? "active" : undefined}>總覽 Dashboard</Link>
          <Link href="/submit" className={isActive("/submit") ? "active" : undefined}>＋ 榜主交榜</Link>
          <Link href="/rankings" className={isActive("/rankings") ? "active" : undefined}>每週名次</Link>
          <Link href="/stats" className={isActive("/stats") ? "active" : undefined}>走勢統計</Link>
          <Link href="/social" className={isActive("/social") ? "active" : undefined}>Social 出圖</Link>
          <Link href="/admin" className={isActive("/admin") ? "active" : undefined}>管理員工作台</Link>
          <Link href="/songs" className={isActive("/songs") ? "active" : undefined}>歌曲庫</Link>
          <Link href="/artists" className={isActive("/artists") ? "active" : undefined}>歌手庫</Link>
          <Link href="/charts" className={isActive("/charts") ? "active" : undefined}>會員榜單</Link>
          <Link href="/rotating" className={isActive("/rotating") ? "active" : undefined}>輪流榜時間表</Link>
          <Link href="/rules" className={isActive("/rules") ? "active" : undefined}>計分規則</Link>
          <Link href="/settings" className={isActive("/settings") ? "active" : undefined}>系統設定</Link>
        </div>
      </div>
    </div>
  );
}
