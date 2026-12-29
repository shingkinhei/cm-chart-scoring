"use client";

import { useCallback, useState } from "react";
import { compareEnThenStroke } from "@/lib/sort";

export type SortDir = "asc" | "desc";

export function useTableSort<K extends string>(defaultKey: K, defaultDir: SortDir = "desc") {
  const [sortKey, setSortKey] = useState<K>(defaultKey);
  const [sortDir, setSortDir] = useState<SortDir>(defaultDir);

  const toggleSort = useCallback(
    (key: K, initialDir: SortDir = "desc") => {
      if (sortKey === key) {
        setSortDir((prev) => (prev === "asc" ? "desc" : "asc"));
      } else {
        setSortKey(key);
        setSortDir(initialDir);
      }
    },
    [sortKey],
  );

  const setSort = useCallback((key: K, dir: SortDir) => {
    setSortKey(key);
    setSortDir(dir);
  }, []);

  return { sortKey, sortDir, toggleSort, setSort };
}

/** Numeric compare that always sinks null/undefined values to the bottom. */
export function compareNullableNumber(
  a: number | null | undefined,
  b: number | null | undefined,
  dir: SortDir,
): number {
  const aMissing = a === null || a === undefined || Number.isNaN(a);
  const bMissing = b === null || b === undefined || Number.isNaN(b);
  if (aMissing && bMissing) return 0;
  if (aMissing) return 1;
  if (bMissing) return -1;
  return dir === "asc" ? a - b : b - a;
}

/** Text compare (English A-Z -> Traditional Chinese strokes) that sinks empty/null values to the bottom. */
export function compareNullableText(
  a: string | null | undefined,
  b: string | null | undefined,
  dir: SortDir,
): number {
  const av = (a ?? "").trim();
  const bv = (b ?? "").trim();
  if (!av && !bv) return 0;
  if (!av) return 1;
  if (!bv) return -1;
  const cmp = compareEnThenStroke(av, bv);
  return dir === "asc" ? cmp : -cmp;
}

/** Sortable table header cell with dual up/down arrows (▲/▼). */
export function SortTh<K extends string>({
  label,
  colKey,
  sortKey,
  sortDir,
  onSort,
  defaultDir = "desc",
  className = "",
  align = "left",
}: {
  label: string;
  colKey: K;
  sortKey: K;
  sortDir: SortDir;
  onSort: (key: K, initialDir?: SortDir) => void;
  defaultDir?: SortDir;
  className?: string;
  align?: "left" | "right";
}) {
  const active = sortKey === colKey;
  const ariaSort = active ? (sortDir === "asc" ? "ascending" : "descending") : "none";
  const classes = [align === "right" ? "num" : "", className, "sort-th"].filter(Boolean).join(" ");

  return (
    <th className={classes} aria-sort={ariaSort}>
      <button
        type="button"
        className={`sort-th-btn${align === "right" ? " align-right" : ""}${active ? " active" : ""}`}
        onClick={() => onSort(colKey, defaultDir)}
        title={`按「${label}」排序`}
      >
        <span>{label}</span>
        <span className="sort-arrows" aria-hidden="true">
          <span className={`sort-arrow up${active && sortDir === "asc" ? " on" : ""}`}>▲</span>
          <span className={`sort-arrow down${active && sortDir === "desc" ? " on" : ""}`}>▼</span>
        </span>
      </button>
    </th>
  );
}
