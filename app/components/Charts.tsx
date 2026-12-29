"use client";

import Link from "next/link";
import { useState, type ReactNode } from "react";
import type { WeeklyTrend } from "@/lib/supabase";

export const SERIES_COLORS = [
  "#f2b84b",
  "#5cb8ff",
  "#3cd089",
  "#f26b7a",
  "#fb923c",
  "#2dd4bf",
  "#a78bfa",
  "#f472b6",
  "#facc15",
  "#38bdf8",
  "#4ade80",
  "#fb7185",
  "#c084fc",
  "#818cf8",
  "#34d399",
  "#f97316",
  "#22d3ee",
  "#e879f9",
  "#a3e635",
  "#fca5a5",
];

/** Horizontal bar chart (CSS). Items should already be sorted desc. */
export function BarChart({
  title, items, unit = "分",
}: {
  title: string;
  items: { label: string; sub?: string; value: number; href?: string }[];
  unit?: string;
}) {
  if (items.length === 0) return null;
  const max = Math.max(...items.map((i) => i.value), 1);
  return (
    <section className="viz-card" aria-label={title}>
      <h3 className="viz-title">{title}</h3>
      <div className="viz-bars">
        {items.map((item, i) => (
          <div className="viz-bar-row" key={`${item.label}-${i}`}
            title={`${item.label}${item.sub ? `（${item.sub}）` : ""}：${Number.isInteger(item.value) ? item.value : item.value.toFixed(1)} ${unit}`}>
            <span className="viz-bar-label">
              {item.href
                ? <Link href={item.href}>{item.label}</Link>
                : item.label}
              {item.sub && <span className="muted"> · {item.sub}</span>}
            </span>
            <span className="viz-bar-track">
              <span className="viz-bar-fill" style={{
                width: `${Math.max((item.value / max) * 100, 2)}%`,
                background: SERIES_COLORS[i % SERIES_COLORS.length],
              }} />
            </span>
            <span className="viz-bar-value">
              {Number.isInteger(item.value) ? item.value : item.value.toFixed(1)}
              {unit === "%" ? "%" : ""}
            </span>
          </div>
        ))}
      </div>
    </section>
  );
}

type LineSeries = { name: string; color: string; values: (number | null)[] };

/**
 * Multi-series line chart (pure SVG, responsive via viewBox).
 * invert=true puts smaller values at the top (for ranks).
 */
export function LineChart({
  title, xLabels, series, yUnit = "", invert = false, yTicks, headerExtra,
}: {
  title: string;
  xLabels: string[];
  series: LineSeries[];
  yUnit?: string;
  invert?: boolean;
  yTicks?: number[];
  headerExtra?: ReactNode;
}) {
  const [focusedName, setFocusedName] = useState<string | null>(null);
  const all = series.flatMap((s) => s.values.filter((v): v is number => v !== null));
  if (all.length === 0 || xLabels.length === 0) return null;
  const activeFocus = focusedName && series.some((s) => s.name === focusedName) ? focusedName : null;

  const W = 760, H = 300, L = 46, R = 18, T = 16, B = 34;
  const iw = W - L - R, ih = H - T - B;
  const min = invert ? 1 : 0;
  let max = Math.max(...all);
  if (!invert) max = Math.max(max, 1);
  if (max === min) max = min + 1;
  const x = (i: number) => L + (xLabels.length === 1 ? iw / 2 : (i / (xLabels.length - 1)) * iw);
  const y = (v: number) => invert
    ? T + ((v - min) / (max - min)) * ih
    : T + ih - ((v - min) / (max - min)) * ih;
  const ticks = yTicks ?? Array.from({ length: 5 }, (_, i) =>
    Math.round(min + ((max - min) * i) / 4));
  const labelEvery = Math.max(1, Math.ceil(xLabels.length / 10));

  return (
    <section className="viz-card" aria-label={title}>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10, flexWrap: "wrap", marginBottom: 8 }}>
        <h3 className="viz-title" style={{ margin: 0 }}>{title}</h3>
        {headerExtra}
      </div>
      <div className="viz-legend">
        {series.map((s) => {
          const dimmed = activeFocus !== null && activeFocus !== s.name;
          const highlighted = activeFocus === s.name;
          return (
            <button
              key={s.name}
              type="button"
              className="viz-legend-item"
              onClick={() => setFocusedName((cur) => (cur === s.name ? null : s.name))}
              title="撳此單獨突顯呢首歌嘅走勢線（再撳還原）"
              style={{
                background: highlighted ? "var(--accent-soft)" : "transparent",
                border: highlighted ? "1px solid var(--accent)" : "1px solid transparent",
                borderRadius: 6,
                padding: "2px 6px",
                cursor: "pointer",
                color: "inherit",
                font: "inherit",
                opacity: dimmed ? 0.35 : 1,
                transition: "opacity 0.14s ease",
              }}
            >
              <span className="viz-swatch" style={{ background: s.color }} />{s.name}
            </button>
          );
        })}
      </div>
      <svg className="viz-svg" viewBox={`0 0 ${W} ${H}`} role="img" aria-label={title}>
        {ticks.map((t) => (
          <g key={t}>
            <line x1={L} x2={W - R} y1={y(t)} y2={y(t)} className="viz-grid" />
            <text x={L - 8} y={y(t) + 4} textAnchor="end" className="viz-axis">
              {invert ? `#${t}` : t}
            </text>
          </g>
        ))}
        {xLabels.map((label, i) => (i % labelEvery === 0 || i === xLabels.length - 1) && (
          <text key={i} x={x(i)} y={H - 10} textAnchor="middle" className="viz-axis">
            {label}
          </text>
        ))}
        {series.map((s) => {
          const dimmed = activeFocus !== null && activeFocus !== s.name;
          const highlighted = activeFocus === s.name;
          const pts = s.values
            .map((v, i) => (v === null ? null : `${x(i)},${y(v)}`))
            .filter(Boolean).join(" ");
          return (
            <g key={s.name} opacity={dimmed ? 0.15 : 1}>
              {pts.includes(" ") && (
                <polyline points={pts} fill="none" stroke={s.color}
                  strokeWidth={highlighted ? 3.5 : 2.5} strokeLinejoin="round" strokeLinecap="round" />
              )}
              {s.values.map((v, i) => v !== null && (
                <circle key={i} cx={x(i)} cy={y(v)} r={highlighted ? 4.8 : 3.6} fill={s.color}
                  stroke="#0a0d13" strokeWidth="1.5">
                  <title>{`${s.name}・${xLabels[i]}：${invert ? `第 ${v} 位` : `${v}${yUnit}`}`}</title>
                </circle>
              ))}
            </g>
          );
        })}
      </svg>
    </section>
  );
}

const TREND_PRESETS = [3, 5, 8, 10, 15, 20];

/** Weekly points trend for the top songs in a period / chart, with adjustable song count. */
export function PointsTrendChart({
  title,
  trend,
  defaultCount = 5,
}: {
  title: string;
  trend: WeeklyTrend;
  defaultCount?: number;
}) {
  const maxAvailable = trend.series.length;
  const [count, setCount] = useState<number>(() => Math.min(defaultCount, Math.max(1, maxAvailable)));

  if (trend.weeks.length === 0 || maxAvailable === 0) return null;

  const shownCount = Math.max(1, Math.min(count, maxAvailable));
  const shownSeries = trend.series.slice(0, shownCount);
  const dynamicTitle = title.replace(/頭\s*\d+\s*首/, `頭 ${shownCount} 首`);

  const presetCounts = TREND_PRESETS.filter((n) => n <= maxAvailable);
  if (!presetCounts.includes(maxAvailable) && maxAvailable > 1) {
    presetCounts.push(maxAvailable);
  }

  const controls = maxAvailable > 1 ? (
    <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
      <span className="muted" style={{ fontSize: "0.78rem" }}>顯示歌曲數：</span>
      <div className="option-pills" style={{ gap: 4 }}>
        {presetCounts.map((n) => (
          <button
            key={n}
            type="button"
            className={`option-pill${shownCount === n ? " active" : ""}`}
            style={{ padding: "3px 8px", fontSize: "0.76rem" }}
            onClick={() => setCount(n)}
          >
            {n} 首
          </button>
        ))}
      </div>
      <input
        type="number"
        aria-label="自訂走勢歌曲數目"
        min={1}
        max={maxAvailable}
        value={shownCount}
        onChange={(e) => {
          const val = Number(e.target.value);
          if (Number.isFinite(val)) setCount(Math.max(1, Math.min(maxAvailable, Math.round(val))));
        }}
        style={{ width: 58, padding: "3px 6px", fontSize: "0.78rem" }}
      />
    </div>
  ) : null;

  return (
    <LineChart
      title={dynamicTitle}
      headerExtra={controls}
      xLabels={trend.weeks.map((w) => `W${w.week}`)}
      yUnit=" 分"
      series={shownSeries.map((s, i) => ({
        name: `#${i + 1} ${s.title}（${s.artist}）`,
        color: SERIES_COLORS[i % SERIES_COLORS.length],
        values: s.points,
      }))}
    />
  );
}

/** Rank trend over weeks, #1 at the top. history may be newest-first. */
export function RankTrendChart({
  title, history,
}: {
  title: string;
  history: { year: number; week: number; rank: number }[];
}) {
  if (history.length === 0) return null;
  const sorted = [...history].sort((a, b) => a.year - b.year || a.week - b.week);
  const maxRank = Math.max(...sorted.map((h) => h.rank));
  const tickSet = [1, 5, 10, 20, 30, 50, 75, 100].filter((t) => t <= maxRank);
  if (!tickSet.includes(maxRank)) tickSet.push(maxRank);
  return (
    <LineChart
      title={title}
      invert
      yTicks={tickSet}
      xLabels={sorted.map((h) => `${h.year} W${h.week}`)}
      series={[{
        name: "聯榜名次",
        color: SERIES_COLORS[0],
        values: sorted.map((h) => h.rank),
      }]}
    />
  );
}
