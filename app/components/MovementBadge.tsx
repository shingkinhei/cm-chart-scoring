import type { RankingRow } from "@/lib/supabase";

export default function MovementBadge({ row }: { row: Pick<RankingRow, "prevRank" | "delta" | "isNew" | "isReentry"> }) {
  if (row.isNew) {
    return <span className="move-badge move-new" title="本週新上榜">NEW</span>;
  }
  if (row.isReentry) {
    return <span className="move-badge move-re" title="重新上榜">RE</span>;
  }
  if (typeof row.delta === "number") {
    if (row.delta > 0) {
      return (
        <span className="move-badge move-up" title={`上週第 ${row.prevRank} 位，上升 ${row.delta} 位`}>
          ▲ {row.delta}
        </span>
      );
    }
    if (row.delta < 0) {
      return (
        <span className="move-badge move-down" title={`上週第 ${row.prevRank} 位，下跌 ${Math.abs(row.delta)} 位`}>
          ▼ {Math.abs(row.delta)}
        </span>
      );
    }
    return <span className="move-badge move-same" title={`維持第 ${row.prevRank} 位`}>—</span>;
  }
  return <span className="move-badge move-same">—</span>;
}
