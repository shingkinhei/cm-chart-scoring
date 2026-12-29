"use client";

import { useEffect, useState, type ReactNode } from "react";

const STORAGE_PREFIX = "cm-stats-section-";
const TOGGLE_EVENT = "cm-stats-sections-toggle";

/** Expand / collapse every stats section at once. */
export function StatsSectionToolbar() {
  const setAll = (open: boolean) => {
    window.dispatchEvent(new CustomEvent<boolean>(TOGGLE_EVENT, { detail: open }));
  };
  return (
    <div className="stats-section-toolbar">
      <button type="button" onClick={() => setAll(true)}>全部展開</button>
      <button type="button" onClick={() => setAll(false)}>全部收起</button>
    </div>
  );
}

/**
 * One collapsible stats block (native <details> dropdown).
 * First section is open by default; the reader's open/closed choice is
 * remembered in localStorage per section id.
 */
export default function StatsSection({
  id, title, subtitle, defaultOpen = false, children,
}: {
  id: string;
  title: string;
  subtitle?: string;
  defaultOpen?: boolean;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(defaultOpen);

  // Restore the remembered state after mount (server renders the default,
  // so hydration matches; a remembered choice applies right after).
  useEffect(() => {
    try {
      if (window.location.hash === "#stats-" + id) { setOpen(true); return; }
      const saved = window.localStorage.getItem(STORAGE_PREFIX + id);
      if (saved === "open") setOpen(true);
      else if (saved === "closed") setOpen(false);
    } catch {
      // localStorage unavailable (private mode etc.) — keep the default.
    }
  }, [id]);

  useEffect(() => {
    const onToggleAll = (e: Event) => {
      const next = (e as CustomEvent<boolean>).detail;
      setOpen(next);
      try {
        window.localStorage.setItem(STORAGE_PREFIX + id, next ? "open" : "closed");
      } catch { /* ignore */ }
    };
    window.addEventListener(TOGGLE_EVENT, onToggleAll);
    return () => window.removeEventListener(TOGGLE_EVENT, onToggleAll);
  }, [id]);

  return (
    <details id={`stats-${id}`}
      className="stats-section"
      open={open}
      onToggle={(e) => {
        const next = e.currentTarget.open;
        setOpen(next);
        try {
          window.localStorage.setItem(STORAGE_PREFIX + id, next ? "open" : "closed");
        } catch { /* ignore */ }
      }}
    >
      <summary className="stats-section-summary">
        <span className="stats-section-title">{title}</span>
        {subtitle && <span className="stats-section-subtitle">{subtitle}</span>}
        <span className="stats-section-chevron" aria-hidden="true">▾</span>
      </summary>
      <div className="stats-section-body">{children}</div>
    </details>
  );
}
