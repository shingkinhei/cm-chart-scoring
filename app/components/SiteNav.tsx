"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { useIsAdmin } from "./AdminGate";

const PUBLIC_PRIMARY_LINKS = [
  { href: "/", label: "總覽 Dashboard" },
  { href: "/rankings", label: "每週名次" },
  { href: "/stats", label: "走勢統計" },
];

const DATABASE_LINKS = [
  { href: "/songs", label: "歌曲查詢" },
  { href: "/artists", label: "歌手查詢" },
  { href: "/credits", label: "幕後查詢" },
  { href: "/charts", label: "會員榜單" },
  { href: "/rotating", label: "輪流榜時間表" },
];

const PUBLIC_EXTRA_LINKS = [
  { href: "/rules", label: "計分規則" },
];

const ADMIN_LINKS = [
  { href: "/admin", label: "管理員工作台" },
  { href: "/social", label: "Social 出圖工作室" },
  { href: "/admin#admin-allocation", label: "榜分配／交榜審核" },
  { href: "/admin#admin-future-allocation", label: "未來交榜編排" },
  { href: "/admin#admin-pins", label: "交榜 PIN 碼管理" },
  { href: "/admin#admin-songs", label: "歌曲管理" },
  { href: "/admin#admin-artists", label: "歌手管理" },
  { href: "/admin#admin-duplicates", label: "重複合併（歌／歌手／幕後）" },
  { href: "/admin#admin-active-dates", label: "年度榜主名單" },
  { href: "/settings", label: "系統設定" },
];

export default function SiteNav() {
  const pathname = usePathname();
  const { isAdmin } = useIsAdmin();
  const [dbOpen, setDbOpen] = useState(false);
  const [adminOpen, setAdminOpen] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [mobileDbOpen, setMobileDbOpen] = useState(false);
  const [mobileAdminOpen, setMobileAdminOpen] = useState(false);
  const headerRef = useRef<HTMLDivElement>(null);
  const dbRef = useRef<HTMLDivElement>(null);
  const adminRef = useRef<HTMLDivElement>(null);

  const closeMobile = () => {
    setMobileOpen(false);
    setMobileDbOpen(false);
    setMobileAdminOpen(false);
  };

  useEffect(() => {
    setDbOpen(false);
    setAdminOpen(false);
    setMobileOpen(false);
    setMobileDbOpen(false);
    setMobileAdminOpen(false);
  }, [pathname]);

  useEffect(() => {
    function onClickOutside(e: MouseEvent) {
      const target = e.target as Node;
      if (dbRef.current && !dbRef.current.contains(target)) {
        setDbOpen(false);
      }
      if (adminRef.current && !adminRef.current.contains(target)) {
        setAdminOpen(false);
      }
      if (headerRef.current && !headerRef.current.contains(target)) {
        setMobileOpen(false);
      }
    }
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") {
        setDbOpen(false);
        setAdminOpen(false);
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

  const dbActive =
    DATABASE_LINKS.some((l) => isActive(l.href)) ||
    PUBLIC_EXTRA_LINKS.some((l) => isActive(l.href));
  const adminActive =
    pathname.startsWith("/admin") ||
    pathname.startsWith("/settings") ||
    pathname.startsWith("/social");

  return (
    <div className="site-header-wrap" ref={headerRef}>
      <header className="site-header-inner">
        <Link href="/" className="site-brand">
          <span className="site-brand-mark" aria-hidden="true">CM</span>
          <span>CM會員共和榜</span>
          <span className="site-brand-sub">聯榜計分</span>
        </Link>

        <nav className="site-nav-desktop" aria-label="主要導覽">
          {PUBLIC_PRIMARY_LINKS.map((item) => (
            <Link
              key={item.href}
              href={item.href}
              className={`nav-link${isActive(item.href) ? " active" : ""}`}
            >
              {item.label}
            </Link>
          ))}

          <div className="nav-dropdown" ref={dbRef}>
            <button
              type="button"
              className={`nav-link${dbActive ? " active" : ""}`}
              aria-expanded={dbOpen}
              onClick={() => { setDbOpen((v) => !v); setAdminOpen(false); }}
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
                {PUBLIC_EXTRA_LINKS.map((item) => (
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

          {isAdmin && (
            <div className="nav-dropdown" ref={adminRef}>
              <button
                type="button"
                className={`nav-link${adminActive ? " active" : ""}`}
                aria-expanded={adminOpen}
                onClick={() => { setAdminOpen((v) => !v); setDbOpen(false); }}
              >
                管理員 <span aria-hidden="true">▾</span>
              </button>
              {adminOpen && (
                <div className="nav-dropdown-panel" role="menu">
                  {ADMIN_LINKS.map((item) => (
                    <Link
                      key={item.href}
                      href={item.href}
                      onClick={() => setAdminOpen(false)}
                    >
                      {item.label}
                    </Link>
                  ))}
                </div>
              )}
            </div>
          )}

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

      <nav className={`nav-mobile-drawer${mobileOpen ? " open" : ""}`} aria-label="手機導覽">
        <div className="nav-mobile-stack">
          {PUBLIC_PRIMARY_LINKS.map((item) => (
            <Link
              key={item.href}
              href={item.href}
              className={`nav-mobile-item${isActive(item.href) ? " active" : ""}`}
              onClick={closeMobile}
            >
              {item.label}
            </Link>
          ))}

          <div className="nav-mobile-group">
            <button
              type="button"
              className={`nav-mobile-group-btn${dbActive ? " active" : ""}${mobileDbOpen ? " open" : ""}`}
              aria-expanded={mobileDbOpen}
              onClick={() => {
                setMobileDbOpen((v) => !v);
                setMobileAdminOpen(false);
              }}
            >
              <span>資料庫</span>
              <span className="nav-mobile-chevron" aria-hidden="true">▾</span>
            </button>
            {mobileDbOpen && (
              <div className="nav-mobile-sublist">
                {DATABASE_LINKS.map((item) => (
                  <Link
                    key={item.href}
                    href={item.href}
                    className={isActive(item.href) ? "active" : undefined}
                    onClick={closeMobile}
                  >
                    {item.label}
                  </Link>
                ))}
                <div className="nav-dropdown-divider" />
                {PUBLIC_EXTRA_LINKS.map((item) => (
                  <Link
                    key={item.href}
                    href={item.href}
                    className={isActive(item.href) ? "active" : undefined}
                    onClick={closeMobile}
                  >
                    {item.label}
                  </Link>
                ))}
              </div>
            )}
          </div>

          {isAdmin && (
            <div className="nav-mobile-group">
              <button
                type="button"
                className={`nav-mobile-group-btn${adminActive ? " active" : ""}${mobileAdminOpen ? " open" : ""}`}
                aria-expanded={mobileAdminOpen}
                onClick={() => {
                  setMobileAdminOpen((v) => !v);
                  setMobileDbOpen(false);
                }}
              >
                <span>管理員</span>
                <span className="nav-mobile-chevron" aria-hidden="true">▾</span>
              </button>
              {mobileAdminOpen && (
                <div className="nav-mobile-sublist">
                  {ADMIN_LINKS.map((item) => (
                    <Link
                      key={item.href}
                      href={item.href}
                      className={isActive(item.href) && !item.href.includes("#") ? "active" : undefined}
                      onClick={closeMobile}
                    >
                      {item.label}
                    </Link>
                  ))}
                </div>
              )}
            </div>
          )}

          <Link
            href="/submit"
            className="nav-cta nav-mobile-cta"
            onClick={closeMobile}
          >
            ＋ 榜主交榜
          </Link>
        </div>
      </nav>
    </div>
  );
}
