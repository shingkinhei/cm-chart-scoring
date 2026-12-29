"use client";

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
    const { data: sub } = supabase.auth.onAuthStateChange((_event, session) => {
      if (!mounted) return;
      setEmail(session?.user.email ?? null);
      setAuthReady(true);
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
