"use client";

import Link from "next/link";
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { getSupabase } from "@/lib/supabase";

export const ADMIN_EMAIL = "shingkinhei@gmail.com";

export function useIsAdmin() {
  const supabase = useMemo(() => getSupabase(), []);
  const [authReady, setAuthReady] = useState(false);
  const [email, setEmail] = useState<string | null>(null);

  useEffect(() => {
    if (!supabase) {
      setAuthReady(true);
      return;
    }
    let mounted = true;
    supabase.auth.getSession().then(({ data }) => {
      if (!mounted) return;
      setEmail(data.session?.user.email ?? null);
      setAuthReady(true);
    });
    const { data: sub } = supabase.auth.onAuthStateChange((event, session) => {
      if (!mounted) return;
      setEmail(session?.user.email ?? null);
      setAuthReady(true);
      if (
        event === "PASSWORD_RECOVERY" &&
        typeof window !== "undefined" &&
        window.location.pathname !== "/admin" &&
        window.location.pathname !== "/settings"
      ) {
        window.location.replace("/admin?type=recovery");
      }
    });
    return () => {
      mounted = false;
      sub.subscription.unsubscribe();
    };
  }, [supabase]);

  return {
    isAdmin: email === ADMIN_EMAIL,
    authReady,
    email,
  };
}

export function AdminOnly({
  children,
  fallback = null,
}: {
  children: ReactNode;
  fallback?: ReactNode;
}) {
  const { isAdmin, authReady } = useIsAdmin();
  if (!authReady || !isAdmin) return <>{fallback}</>;
  return <>{children}</>;
}

export function AdminPageGate({
  children,
  title = "只限管理員存取",
  description = "此功能屬於管理員專用工具，請先以管理員帳戶登入後使用。",
}: {
  children: ReactNode;
  title?: string;
  description?: string;
}) {
  const { isAdmin, authReady, email } = useIsAdmin();

  if (!authReady) {
    return <p className="muted">驗證管理員權限中…</p>;
  }

  if (!isAdmin) {
    return (
      <section className="admin-card">
        <h2>{title}</h2>
        <p className="muted">
          {email
            ? `目前登入帳戶（${email}）並非管理員，未能使用此功能。`
            : description}
        </p>
        <div className="admin-row" style={{ marginBottom: 0 }}>
          <Link href="/admin" className="btn">前往管理員登入 →</Link>
          <Link href="/" className="btn btn-secondary">返回首頁</Link>
        </div>
      </section>
    );
  }

  return <>{children}</>;
}
