// Skeleton shown while period stats are being fetched.
// Used by app/stats/loading.tsx (initial navigation into /stats) and as the
// Suspense fallback in page.tsx (changing year / quarter / range / chart).

const BAR_WIDTHS = [92, 78, 70, 62, 55, 47];
const LABEL_WIDTHS = [64, 52, 70, 46, 58, 50];
const ROW_WIDTHS: [number, number, number][] = [
  [72, 40, 56], [60, 34, 48], [80, 44, 62], [54, 38, 44],
  [68, 42, 58], [58, 36, 50], [76, 40, 54], [62, 34, 46],
];

function BarCardSkeleton() {
  return (
    <div className="viz-card" aria-hidden="true">
      <div className="skeleton skeleton-line skeleton-card-title" />
      <div className="viz-bars">
        {BAR_WIDTHS.map((w, i) => (
          <div className="viz-bar-row" key={i}>
            <div className="skeleton skeleton-line"
              style={{ width: `${LABEL_WIDTHS[i]}%` }} />
            <div className="viz-bar-track">
              <span className="skeleton skeleton-bar-fill"
                style={{ width: `${w}%` }} />
            </div>
            <div className="skeleton skeleton-line skeleton-value" />
          </div>
        ))}
      </div>
    </div>
  );
}

export default function StatsLoading({ heading = false }: { heading?: boolean }) {
  return (
    <>
      {heading && <h2>統計</h2>}
      <div className="stats-loading" role="status" aria-live="polite" aria-busy="true">
        <p className="stats-loading-text">
          <span className="stats-spinner" aria-hidden="true" />
          載入統計中…
          <span className="muted">正在讀取聯榜分數，請稍候。</span>
        </p>

        {/* Controls row */}
        <div className="admin-row" aria-hidden="true">
          {[120, 110, 170, 190].map((w, i) => (
            <div className="skeleton-field" key={i} style={{ width: w }}>
              <div className="skeleton skeleton-line skeleton-field-label" />
              <div className="skeleton skeleton-select" />
            </div>
          ))}
        </div>

        {/* Period heading + summary */}
        <div aria-hidden="true">
          <div className="skeleton skeleton-line skeleton-heading" />
          <div className="skeleton skeleton-line skeleton-summary" />
          <div className="skeleton skeleton-line skeleton-summary short" />
        </div>

        <BarCardSkeleton />
        <BarCardSkeleton />

        {/* Song stats table */}
        <div aria-hidden="true">
          <div className="skeleton skeleton-line skeleton-heading" />
          <div className="skeleton-table">
            {ROW_WIDTHS.map(([title, artist, points], i) => (
              <div className="skeleton-table-row" key={i}>
                <div className="skeleton skeleton-line skeleton-rank" />
                <div className="skeleton skeleton-line" style={{ width: `${title}%` }} />
                <div className="skeleton skeleton-line" style={{ width: `${artist}%` }} />
                <div className="skeleton skeleton-line skeleton-value"
                  style={{ width: points }} />
              </div>
            ))}
          </div>
        </div>
      </div>
    </>
  );
}
