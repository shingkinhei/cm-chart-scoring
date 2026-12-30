import Link from "next/link";
import {
  getPeriodStats,
  getRanking,
  type RankingRow,
  type WeekRow,
} from "@/lib/supabase";
import { AdminPageGate } from "@/app/components/AdminGate";
import SocialStudio, { type SocialItem } from "./SocialStudio";

export const dynamic = "force-dynamic";

const DEMO_ITEMS: SocialItem[] = [
  { rank: 1, title: "普渡眾生", artist: "林家謙", collaborators: null, points: 118, chartCount: 11, champions: 5, prevRank: 2, delta: 1, isNew: false, isReentry: false, weeksOnChart: 6 },
  { rank: 2, title: "心之科學", artist: "容祖兒", collaborators: null, points: 104, chartCount: 10, champions: 3, prevRank: 1, delta: -1, isNew: false, isReentry: false, weeksOnChart: 8 },
  { rank: 3, title: "會再見的", artist: "馮允謙", collaborators: null, points: 92, chartCount: 9, champions: 2, prevRank: 7, delta: 4, isNew: false, isReentry: false, weeksOnChart: 4 },
  { rank: 4, title: "黑玻璃", artist: "洪嘉豪", collaborators: null, points: 86, chartCount: 9, champions: 1, prevRank: null, delta: null, isNew: true, isReentry: false, weeksOnChart: 1 },
  { rank: 5, title: "數到十", artist: "陳蕾", collaborators: null, points: 79, chartCount: 8, champions: 0, prevRank: 4, delta: -1, isNew: false, isReentry: false, weeksOnChart: 5 },
  { rank: 6, title: "緊急聯絡人", artist: "Gareth.T", collaborators: null, points: 73, chartCount: 8, champions: 1, prevRank: 12, delta: 6, isNew: false, isReentry: false, weeksOnChart: 3 },
  { rank: 7, title: "說謊者", artist: "MC 張天賦", collaborators: null, points: 68, chartCount: 7, champions: 0, prevRank: 5, delta: -2, isNew: false, isReentry: false, weeksOnChart: 7 },
  { rank: 8, title: "泥菩薩", artist: "柳應廷", collaborators: null, points: 61, chartCount: 7, champions: 0, prevRank: null, delta: null, isNew: true, isReentry: false, weeksOnChart: 1 },
  { rank: 9, title: "記憶棉", artist: "張敬軒", collaborators: null, points: 55, chartCount: 6, champions: 0, prevRank: 9, delta: 0, isNew: false, isReentry: false, weeksOnChart: 9 },
  { rank: 10, title: "三生有幸", artist: "周殷廷", collaborators: null, points: 49, chartCount: 6, champions: 0, prevRank: 14, delta: 4, isNew: false, isReentry: false, weeksOnChart: 2 },
];

function rankingToSocialItems(rows: RankingRow[]): SocialItem[] {
  return rows.map((r) => ({
    rank: r.rank,
    title: r.title,
    artist: r.artist,
    collaborators: r.collaborators,
    points: r.totalPoints,
    chartCount: r.chartCount,
    champions: r.champions,
    prevRank: r.prevRank ?? null,
    delta: r.delta ?? null,
    isNew: r.isNew ?? false,
    isReentry: r.isReentry ?? false,
    weeksOnChart: r.weeksOnChart ?? 1,
  }));
}

export default async function SocialPage({
  searchParams,
}: {
  searchParams: Promise<{
    mode?: string;
    year?: string;
    week?: string;
    period?: string;
    quarter?: string;
    kind?: string;
    artistCat?: string;
    rookieSub?: string;
  }>;
}) {
  const sp = await searchParams;
  const num = (v?: string) => (v && Number.isFinite(Number(v)) ? Number(v) : undefined);

  const mode: "weekly" | "stats-songs" | "stats-artists" =
    sp.mode === "stats-artists"
      ? "stats-artists"
      : sp.mode === "stats-songs" || sp.mode === "stats"
        ? "stats-songs"
        : "weekly";

  const initialArtistCategory: "all" | "male" | "female" | "group" | "rookie" =
    sp.artistCat === "male" ||
    sp.artistCat === "female" ||
    sp.artistCat === "group" ||
    sp.artistCat === "rookie"
      ? sp.artistCat
      : "all";
  const initialRookieSub: "all" | "male" | "female" | "group" =
    sp.rookieSub === "male" || sp.rookieSub === "female" || sp.rookieSub === "group"
      ? sp.rookieSub
      : "all";

  let items: SocialItem[] = [];
  let years: number[] = [];
  let weeks: WeekRow[] = [];
  let selectedYear: number | undefined = num(sp.year);
  let selectedWeek: number | undefined = num(sp.week);
  const selectedPeriod: "year" | "quarter" = sp.period === "quarter" ? "quarter" : "year";
  let selectedQuarter = num(sp.quarter) ?? 4;
  let periodLabel = "";
  let headingLabel = "";
  let subLabel = "";
  let isDemo = false;
  let errorMessage: string | null = null;

  if (mode === "weekly") {
    const res = await getRanking(selectedYear, selectedWeek);
    if (res.status === "not-configured") {
      isDemo = true;
      items = DEMO_ITEMS;
      selectedYear = 2026;
      selectedWeek = 52;
      headingLabel = "2026 年第 52 週聯榜 Top 10";
      subLabel = "CM會員共和榜 · 12 個會員榜計分（示範數據）";
    } else if (res.status === "error") {
      errorMessage = res.message;
      years = res.years;
      weeks = res.weeks;
    } else if (res.status === "empty") {
      years = res.years;
      weeks = res.weeks;
      selectedYear = res.week?.year ?? selectedYear ?? years[0];
      selectedWeek = res.week?.week ?? selectedWeek;
      headingLabel = selectedYear && selectedWeek
        ? `${selectedYear} 年第 ${selectedWeek} 週聯榜 Top 10`
        : "每週聯榜 Top 10";
      subLabel = "該週暫時未有計分結果";
    } else {
      years = res.years;
      weeks = res.weeks;
      selectedYear = res.week.year;
      selectedWeek = res.week.week;
      items = rankingToSocialItems(res.rows);
      headingLabel = `${res.week.year} 年第 ${res.week.week} 週聯榜 Top 10`;
      subLabel = `CM會員共和榜 · 共 ${res.rows.length} 首上榜 · ${res.submittedChartsCount} 個會員榜計分`;
    }
  } else {
    const res = await getPeriodStats({
      period: selectedPeriod,
      year: selectedYear,
      quarter: selectedQuarter,
    });
    if (res.status === "not-configured") {
      isDemo = true;
      items = DEMO_ITEMS;
      selectedYear = 2026;
      periodLabel = "2026 年全年";
      headingLabel = "2026 年全年聯榜歌曲 Top 10";
      subLabel = "CM會員共和榜 · 官方年度累計計法（示範數據）";
    } else if (res.status === "error") {
      errorMessage = res.message;
    } else {
      years = res.years;
      weeks = res.weeks;
      selectedYear = res.year;
      selectedQuarter = res.quarter;
      periodLabel = res.periodLabel;
      if (mode === "stats-artists") {
        // Send full artist list with artistType & debutYear so client-side
        // 男歌手 / 女歌手 / 組合 / 新人 filtering re-ranks accurately and instantly.
        items = res.artistRows.map((a, idx) => ({
          rank: idx + 1,
          title: a.name,
          artist: `主唱 ${a.leadSongCount} 首 · 合唱 ${a.featuredSongCount} 首`,
          collaborators: null,
          points: a.totalPoints,
          chartCount: a.songCount,
          champions: a.champions,
          prevRank: null,
          delta: null,
          isNew: false,
          isReentry: false,
          weeksOnChart: a.songCount,
          artistType: a.artistType,
          debutYear: a.debutYear,
        }));
        headingLabel = `${res.periodLabel} · 歌手積分 Top 10`;
        subLabel = `CM會員共和榜 · 涵蓋 ${res.includedWeeks.length} 週 · 主唱全分／合唱半分`;
      } else {
        items = res.songRows.slice(0, 20).map((s, idx) => ({
          rank: idx + 1,
          title: s.title,
          artist: s.artist,
          collaborators: s.collaborators,
          points: s.totalPoints,
          chartCount: s.chartCount,
          champions: s.champions,
          prevRank: null,
          delta: null,
          isNew: false,
          isReentry: false,
          weeksOnChart: s.weeksCharted,
        }));
        headingLabel = `${res.periodLabel} · 歌曲積分 Top 10`;
        subLabel = `CM會員共和榜 · 涵蓋 ${res.includedWeeks.length} 週 · 聯榜 Top 10 累計`;
      }
    }
  }

  return (
    <main>
      <div className="page-head">
        <div>
          <h1 className="page-head-title">Social Media 出圖與文案工作室</h1>
          <p className="page-head-sub">
            管理員專用：自由配搭 Widget 網格（支援 MotoGP 三甲頒獎台、Bento 雙欄網格）、自定義配色、切角造型與字體，一鍵匯出高清 PNG 圖卡。
          </p>
        </div>
        <div className="page-head-actions">
          <Link href="/admin" className="btn btn-secondary btn-sm">← 返回管理員工作台</Link>
          {isDemo && <span className="badge badge-sky">示範預覽模式（未接駁 Supabase）</span>}
        </div>
      </div>

      <AdminPageGate
        title="Social Media 出圖只限管理員使用"
        description="請先以管理員帳戶登入，先可以使用 Social Media 圖卡與文案工作室。"
      >
        {errorMessage && (
          <div className="notice notice-danger">
            <p><strong>讀取資料失敗：</strong>{errorMessage}</p>
          </div>
        )}

        <SocialStudio
          mode={mode}
          year={selectedYear}
          week={selectedWeek}
          period={selectedPeriod}
          quarter={selectedQuarter}
          periodLabel={periodLabel}
          initialArtistCategory={initialArtistCategory}
          initialRookieSub={initialRookieSub}
          years={years}
          weeks={weeks}
          items={items}
          defaultTitle={headingLabel}
          defaultSubtitle={subLabel}
          isDemo={isDemo}
        />
      </AdminPageGate>
    </main>
  );
}
