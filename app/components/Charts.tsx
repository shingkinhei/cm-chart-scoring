import Link from "next/link";
import type { WeeklyTrend } from "@/lib/supabase";

export const SERIES_COLORS = [
  "#f2b84b", "#5cb8ff", "#3cd089", "#f26b7a", "#fb923c", "#2dd4bf",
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
  title, xLabels, series, yUnit = "", invert = false, yTicks,
}: {
  title: string;
  xLabels: string[];
  series: LineSeries[];
  yUnit?: string;
  invert?: boolean;
  yTicks?: number[];
}) {
  const all = series.flatMap((s) => s.values.filter((v): v is number => v !== null));
  if (all.length === 0 || xLabels.length === 0) return null;
  const W = 760, H = 290, L = 46, R = 18, T = 16, B = 34;
  const iw = W - L - R, ih = H - T - B;
  let min = invert ? 1 : 0;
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
      <h3 className="viz-title">{title}</h3>
      <div className="viz-legend">
        {series.map((s) => (
          <span key={s.name} className="viz-legend-item">
            <span className="viz-swatch" style={{ background: s.color }} />{s.name}
          </span>
        ))}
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
          const pts = s.values
            .map((v, i) => (v === null ? null : `${x(i)},${y(v)}`))
            .filter(Boolean).join(" ");
          return (
            <g key={s.name}>
              {pts.includes(" ") && (
                <polyline points={pts} fill="none" stroke={s.color}
                  strokeWidth="2.6" strokeLinejoin="round" strokeLinecap="round" />
              )}
              {s.values.map((v, i) => v !== null && (
                <circle key={i} cx={x(i)} cy={y(v)} r="4" fill={s.color}
                  stroke="#0a0d13" strokeWidth="1.6">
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

/** Weekly points trend for the top songs in a period / chart. */
export function PointsTrendChart({ title, trend }: { title: string; trend: WeeklyTrend }) {
  if (trend.weeks.length === 0 || trend.series.length === 0) return null;
  return (
    <LineChart
      title={title}
      xLabels={trend.weeks.map((w) => `W${w.week}`)}
      yUnit=" 分"
      series={trend.series.map((s, i) => ({
        name: `${s.title}（${s.artist}）`,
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
