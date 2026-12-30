"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { WeekRow } from "@/lib/supabase";
import {
  ASPECT_DIM,
  COLOR_PRESETS,
  FONT_PRESETS,
  GOOGLE_FONTS_HREF,
  LAYOUT_PRESETS,
  WIDGET_META,
  cloneWidgets,
  createDefaultConfig,
  type ArtistSocialCategory,
  type AspectKey,
  type BgPattern,
  type CardShape,
  type FontPresetKey,
  type PointsUnit,
  type RookieSubCategory,
  type RowStyle,
  type SocialColors,
  type SocialDesignConfig,
  type SocialItem,
  type WidgetConfig,
  type WidgetSize,
} from "./social-types";
import { fmtPts, renderSocialCanvas } from "./social-renderer";

export type { SocialItem };

type ControlTab = "widgets" | "colors" | "fonts";
type CopyFormat = "ig" | "forum" | "short";

const ARTIST_CATEGORY_OPTIONS: { value: ArtistSocialCategory; label: string; titleLabel: string }[] = [
  { value: "all", label: "全部歌手", titleLabel: "歌手積分" },
  { value: "male", label: "男歌手", titleLabel: "男歌手積分" },
  { value: "female", label: "女歌手", titleLabel: "女歌手積分" },
  { value: "group", label: "組合", titleLabel: "組合積分" },
  { value: "rookie", label: "新人（生力軍）", titleLabel: "新人（生力軍）積分" },
];

const ROOKIE_SUB_OPTIONS: { value: RookieSubCategory; label: string; titleLabel: string }[] = [
  { value: "all", label: "全部新人", titleLabel: "新人（生力軍）積分" },
  { value: "male", label: "男新人", titleLabel: "男新人（生力軍）積分" },
  { value: "female", label: "女新人", titleLabel: "女新人（生力軍）積分" },
  { value: "group", label: "組合新人", titleLabel: "組合新人（生力軍）積分" },
];

const STORAGE_KEY = "cm-chart-social-studio-v2";

function loadSavedConfig(): SocialDesignConfig | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<SocialDesignConfig>;
    const base = createDefaultConfig();
    if (!parsed || !Array.isArray(parsed.widgets) || !parsed.colors) return null;
    return {
      ...base,
      ...parsed,
      colors: { ...base.colors, ...parsed.colors },
      widgets: parsed.widgets.map((w) => ({ ...w })),
    };
  } catch {
    return null;
  }
}

export default function SocialStudio({
  mode,
  year,
  week,
  period,
  quarter,
  periodLabel = "",
  initialArtistCategory = "all",
  initialRookieSub = "all",
  years,
  weeks,
  items,
  defaultTitle,
  defaultSubtitle,
  isDemo,
}: {
  mode: "weekly" | "stats-songs" | "stats-artists";
  year?: number;
  week?: number;
  period: "year" | "quarter";
  quarter: number;
  periodLabel?: string;
  initialArtistCategory?: ArtistSocialCategory;
  initialRookieSub?: RookieSubCategory;
  years: number[];
  weeks: WeekRow[];
  items: SocialItem[];
  defaultTitle: string;
  defaultSubtitle: string;
  isDemo: boolean;
}) {
  const router = useRouter();
  const canvasRef = useRef<HTMLCanvasElement>(null);

  const [config, setConfig] = useState<SocialDesignConfig>(() => createDefaultConfig());
  const [activeLayoutId, setActiveLayoutId] = useState<string>("podium_moto");
  const [controlTab, setControlTab] = useState<ControlTab>("widgets");
  const [artistCategory, setArtistCategory] = useState<ArtistSocialCategory>(initialArtistCategory);
  const [rookieSub, setRookieSub] = useState<RookieSubCategory>(initialRookieSub);
  const [title, setTitle] = useState(defaultTitle);
  const [subtitle, setSubtitle] = useState(defaultSubtitle);
  const [footer, setFooter] = useState("CM會員共和榜 · cmusichart.com");
  const [copyFormat, setCopyFormat] = useState<CopyFormat>("ig");
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [fontTick, setFontTick] = useState(0);
  const [dragIndex, setDragIndex] = useState<number | null>(null);

  // Optional local images for #1, #2, #3 podium / champion cards
  const [podiumImageUrls, setPodiumImageUrls] = useState<Record<1 | 2 | 3, string | null>>({
    1: null,
    2: null,
    3: null,
  });
  const [podiumImages, setPodiumImages] = useState<Record<1 | 2 | 3, HTMLImageElement | null>>({
    1: null,
    2: null,
    3: null,
  });

  // Load saved custom template from localStorage on client mount
  useEffect(() => {
    const saved = loadSavedConfig();
    if (saved) {
      setConfig(saved);
      setActiveLayoutId("custom");
    }
  }, []);

  // Load Google Fonts dynamically for Canvas rendering & re-render once ready
  useEffect(() => {
    if (typeof document === "undefined") return;
    const linkId = "cm-social-google-fonts";
    if (!document.getElementById(linkId)) {
      const link = document.createElement("link");
      link.id = linkId;
      link.rel = "stylesheet";
      link.href = GOOGLE_FONTS_HREF;
      document.head.appendChild(link);
    }
    let cancelled = false;
    const onFonts = () => {
      if (!cancelled) setFontTick((n) => n + 1);
    };
    if (document.fonts) {
      void document.fonts.ready.then(onFonts);
      document.fonts.addEventListener?.("loadingdone", onFonts);
      return () => {
        cancelled = true;
        document.fonts.removeEventListener?.("loadingdone", onFonts);
      };
    }
    return undefined;
  }, []);

  // Re-trigger font load check when switching font presets
  useEffect(() => {
    if (typeof document === "undefined" || !document.fonts) return;
    const fam = FONT_PRESETS[config.fontPreset].display.split(",")[0]?.trim();
    if (!fam) return;
    void document.fonts.load(`900 42px ${fam}`).then(() => setFontTick((n) => n + 1));
  }, [config.fontPreset]);

  useEffect(() => {
    setArtistCategory(initialArtistCategory);
    setRookieSub(initialRookieSub);
  }, [initialArtistCategory, initialRookieSub, mode, year, period, quarter]);

  const artistCategoryCounts = useMemo(() => {
    if (mode !== "stats-artists") {
      return { all: 0, male: 0, female: 0, group: 0, rookie: 0, rookieMale: 0, rookieFemale: 0, rookieGroup: 0 };
    }
    const rookies = year !== undefined ? items.filter((a) => a.debutYear === year) : [];
    return {
      all: items.length,
      male: items.filter((a) => a.artistType === "male").length,
      female: items.filter((a) => a.artistType === "female").length,
      group: items.filter((a) => a.artistType === "group").length,
      rookie: rookies.length,
      rookieMale: rookies.filter((a) => a.artistType === "male").length,
      rookieFemale: rookies.filter((a) => a.artistType === "female").length,
      rookieGroup: rookies.filter((a) => a.artistType === "group").length,
    };
  }, [mode, items, year]);

  const displayItems = useMemo(() => {
    if (mode !== "stats-artists") return items;
    let list = items;
    if (artistCategory === "rookie") {
      list = year !== undefined ? items.filter((a) => a.debutYear === year) : [];
      if (rookieSub !== "all") {
        list = list.filter((a) => a.artistType === rookieSub);
      }
    } else if (artistCategory !== "all") {
      list = items.filter((a) => a.artistType === artistCategory);
    }
    return list.slice(0, 20).map((item, idx) => ({ ...item, rank: idx + 1 }));
  }, [mode, items, artistCategory, rookieSub, year]);

  const computedDefaultTitle = useMemo(() => {
    if (mode !== "stats-artists") return defaultTitle;
    const prefix = periodLabel || (year ? `${year} 年` : "歌手");
    const catTitle =
      artistCategory === "rookie"
        ? (ROOKIE_SUB_OPTIONS.find((o) => o.value === rookieSub)?.titleLabel ?? "新人（生力軍）積分")
        : (ARTIST_CATEGORY_OPTIONS.find((o) => o.value === artistCategory)?.titleLabel ?? "歌手積分");
    const topCount = Math.min(10, Math.max(1, displayItems.length));
    const topLabel = displayItems.length > 0 && displayItems.length < 10 ? `Top ${topCount}` : "Top 10";
    return `${prefix} · ${catTitle} ${topLabel}`;
  }, [mode, defaultTitle, periodLabel, year, artistCategory, rookieSub, displayItems.length]);

  const computedDefaultSubtitle = useMemo(() => {
    if (mode !== "stats-artists") return defaultSubtitle;
    if (artistCategory === "rookie" && year !== undefined) {
      return `${defaultSubtitle} · ${year} 年出道生力軍`;
    }
    return defaultSubtitle;
  }, [mode, defaultSubtitle, artistCategory, year]);

  useEffect(() => {
    setTitle(computedDefaultTitle);
    setSubtitle(computedDefaultSubtitle);
    setConfig((prev) => ({ ...prev, showMovement: mode === "weekly" }));
  }, [computedDefaultTitle, computedDefaultSubtitle, mode]);

  const syncCategoryUrl = useCallback((nextCat: ArtistSocialCategory, nextRookieSub: RookieSubCategory) => {
    if (typeof window === "undefined") return;
    const url = new URL(window.location.href);
    if (nextCat === "all") {
      url.searchParams.delete("artistCat");
      url.searchParams.delete("rookieSub");
    } else {
      url.searchParams.set("artistCat", nextCat);
      if (nextCat === "rookie" && nextRookieSub !== "all") {
        url.searchParams.set("rookieSub", nextRookieSub);
      } else {
        url.searchParams.delete("rookieSub");
      }
    }
    window.history.replaceState(null, "", url.pathname + url.search);
  }, []);

  // Decode uploaded ObjectURLs into HTMLImageElement for Canvas drawing
  useEffect(() => {
    let active = true;
    const ranks: (1 | 2 | 3)[] = [1, 2, 3];
    for (const rank of ranks) {
      const url = podiumImageUrls[rank];
      if (!url) {
        setPodiumImages((prev) => (prev[rank] ? { ...prev, [rank]: null } : prev));
        continue;
      }
      const img = new Image();
      img.onload = () => {
        if (active) setPodiumImages((prev) => ({ ...prev, [rank]: img }));
      };
      img.src = url;
    }
    return () => {
      active = false;
    };
  }, [podiumImageUrls]);

  const weeksInYear = useMemo(
    () => weeks.filter((w) => w.year === year).sort((a, b) => b.week - a.week),
    [weeks, year],
  );

  const navigate = useCallback(
    (next: {
      mode?: "weekly" | "stats-songs" | "stats-artists";
      year?: number;
      week?: number;
      period?: "year" | "quarter";
      quarter?: number;
      artistCat?: ArtistSocialCategory;
      rookieSub?: RookieSubCategory;
    }) => {
      const p = new URLSearchParams();
      const m = next.mode ?? mode;
      p.set("mode", m);
      const y = next.year ?? year;
      if (y !== undefined) p.set("year", String(y));
      if (m === "weekly") {
        if (next.week !== undefined) p.set("week", String(next.week));
        else if (next.year === undefined && week !== undefined) p.set("week", String(week));
      } else {
        p.set("period", next.period ?? period);
        p.set("quarter", String(next.quarter ?? quarter));
        if (m === "stats-artists") {
          const cat = next.artistCat ?? artistCategory;
          const rSub = next.rookieSub ?? rookieSub;
          if (cat !== "all") p.set("artistCat", cat);
          if (cat === "rookie" && rSub !== "all") p.set("rookieSub", rSub);
        }
      }
      router.push(`/social?${p.toString()}`);
    },
    [router, mode, year, week, period, quarter, artistCategory, rookieSub],
  );

  const top10 = useMemo(() => displayItems.slice(0, 10), [displayItems]);
  const climbers = useMemo(
    () =>
      [...displayItems]
        .filter((i) => typeof i.delta === "number" && i.delta > 0)
        .sort((a, b) => (b.delta ?? 0) - (a.delta ?? 0) || a.rank - b.rank)
        .slice(0, 5),
    [displayItems],
  );
  const newEntries = useMemo(() => displayItems.filter((i) => i.isNew).slice(0, 5), [displayItems]);

  // Render live Canvas whenever any setting, widget, color, font, or photo changes
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    renderSocialCanvas({
      canvas,
      config,
      mode,
      title,
      subtitle,
      footer,
      items: displayItems,
      podiumImages,
    });
  }, [config, mode, title, subtitle, footer, displayItems, podiumImages, fontTick]);

  // Social Media Copy generator
  const generatedCopy = useMemo(() => {
    if (top10.length === 0) return "暫時未有資料可以生成文案。";
    const champ = top10[0];
    const isArtistMode = mode === "stats-artists";
    const moveIcon = (item: SocialItem) => {
      if (mode !== "weekly") return "";
      if (item.isNew) return " [NEW]";
      if (item.isReentry) return " [RE]";
      if (typeof item.delta === "number") {
        if (item.delta > 0) return ` [▲${item.delta}]`;
        if (item.delta < 0) return ` [▼${Math.abs(item.delta)}]`;
        return " [—]";
      }
      return "";
    };

    if (copyFormat === "ig") {
      const lines = top10.map((r) => {
        const rankEmoji = r.rank === 1 ? "👑 1." : `${String(r.rank).padStart(2, " ")}.`;
        const feat = r.collaborators ? ` feat. ${r.collaborators}` : "";
        const pts = config.showPoints ? `（${fmtPts(r.points)}分）` : "";
        if (isArtistMode) {
          return `${rankEmoji} ${r.title}${pts} · ${r.artist}`.trim();
        }
        return `${rankEmoji} ${r.title} - ${r.artist}${feat}${moveIcon(r)} ${pts}`.trim();
      });
      const extra: string[] = [];
      if (mode === "weekly" && climbers[0]) {
        extra.push(
          `🚀 最大升幅：${climbers[0].title} - ${climbers[0].artist}（#${climbers[0].prevRank} → #${climbers[0].rank}，升 ${climbers[0].delta} 位）`,
        );
      }
      if (mode === "weekly" && newEntries.length > 0) {
        extra.push(`✨ 本週新上榜：${newEntries.slice(0, 3).map((n) => `#${n.rank} ${n.title}`).join("、")}`);
      }
      const champLine = isArtistMode
        ? `🏆 榜首歌手：${champ.title}（${fmtPts(champ.points)}分 · ${champ.artist}）`
        : `🏆 ${mode === "weekly" ? "本週焦點冠軍" : "榜首歌曲"}：${champ.title} - ${champ.artist}（${fmtPts(champ.points)}分${champ.champions > 0 ? `，共奪 ${champ.champions} 榜冠軍` : ""}）`;
      const ctaLine = isArtistMode
        ? "💬 你心水嘅年度／季度歌手係邊位？留言話我哋知！"
        : "💬 你心水嘅今週冠軍係邊首？留言話我哋知！";
      return [
        `🎵【${title}】`,
        subtitle,
        "",
        champLine,
        "",
        ...lines,
        ...(extra.length ? ["", ...extra] : []),
        "",
        ctaLine,
        "#CM會員共和榜 #廣東歌 #香港樂壇 #樂壇榜單 #Cantopop",
      ].join("\n");
    }

    if (copyFormat === "forum") {
      const lines = top10.map((r) => {
        const feat = r.collaborators ? ` (feat. ${r.collaborators})` : "";
        const meta = config.showMeta
          ? isArtistMode
            ? ` | ${r.artist}`
            : ` | ${r.chartCount}榜${r.champions > 0 ? ` (${r.champions}冠)` : ""}`
          : "";
        return isArtistMode
          ? `${String(r.rank).padStart(2, "0")}. ${r.title} — ${fmtPts(r.points)}分${meta}`
          : `${String(r.rank).padStart(2, "0")}. ${r.title} - ${r.artist}${feat}${moveIcon(r)} — ${fmtPts(r.points)}分${meta}`;
      });
      return [
        `[b]${title}[/b]`,
        subtitle,
        "----------------------------------------",
        ...lines,
        "----------------------------------------",
        `完整排名及走勢請見：${footer}`,
      ].join("\n");
    }

    return [
      `📊 ${title}`,
      ...top10.map((r) =>
        isArtistMode
          ? `${r.rank}. ${r.title} (${fmtPts(r.points)}分)`
          : `${r.rank}. ${r.title} - ${r.artist}${moveIcon(r)} (${fmtPts(r.points)})`,
      ),
      footer,
    ].join("\n");
  }, [top10, mode, copyFormat, title, subtitle, footer, config.showPoints, config.showMeta, climbers, newEntries]);

  const [copyDraft, setCopyDraft] = useState(generatedCopy);
  useEffect(() => {
    setCopyDraft(generatedCopy);
  }, [generatedCopy]);

  function flash(msg: string) {
    setStatusMsg(msg);
    setTimeout(() => setStatusMsg((cur) => (cur === msg ? null : cur)), 3200);
  }

  function applyLayoutPreset(presetId: string) {
    const preset = LAYOUT_PRESETS.find((p) => p.id === presetId);
    if (!preset) return;
    setActiveLayoutId(preset.id);
    setConfig((prev) => {
      const next: SocialDesignConfig = {
        ...prev,
        widgets: cloneWidgets(preset.widgets),
      };
      if (preset.recommendedThemeId) {
        const cp = COLOR_PRESETS.find((c) => c.id === preset.recommendedThemeId);
        if (cp) {
          next.themeId = cp.id;
          next.colors = { ...cp.colors };
          next.bgPattern = cp.bgPattern;
          next.cardShape = cp.cardShape;
        }
      }
      if (preset.recommendedFont) next.fontPreset = preset.recommendedFont;
      if (preset.recommendedUnit) next.pointsUnit = preset.recommendedUnit;
      return next;
    });
  }

  function applyColorPreset(themeId: string) {
    const cp = COLOR_PRESETS.find((c) => c.id === themeId);
    if (!cp) return;
    setConfig((prev) => ({
      ...prev,
      themeId: cp.id,
      colors: { ...cp.colors },
      bgPattern: cp.bgPattern,
      cardShape: cp.cardShape,
    }));
  }

  function updateColor(key: keyof SocialColors, value: string) {
    setConfig((prev) => ({
      ...prev,
      themeId: "custom",
      colors: { ...prev.colors, [key]: value },
    }));
  }

  function updateWidget(id: string, patch: Partial<WidgetConfig>) {
    setActiveLayoutId("custom");
    setConfig((prev) => ({
      ...prev,
      widgets: prev.widgets.map((w) => (w.id === id ? { ...w, ...patch } : w)),
    }));
  }

  function moveWidget(index: number, dir: -1 | 1) {
    const target = index + dir;
    if (target < 0 || target >= config.widgets.length) return;
    setActiveLayoutId("custom");
    setConfig((prev) => {
      const next = [...prev.widgets];
      const [item] = next.splice(index, 1);
      next.splice(target, 0, item);
      return { ...prev, widgets: next };
    });
  }

  function reorderWidget(fromIdx: number, toIdx: number) {
    if (fromIdx === toIdx || fromIdx < 0 || toIdx < 0) return;
    setActiveLayoutId("custom");
    setConfig((prev) => {
      const next = [...prev.widgets];
      const [moved] = next.splice(fromIdx, 1);
      next.splice(toIdx, 0, moved);
      return { ...prev, widgets: next };
    });
  }

  function handleUploadPodiumImage(rank: 1 | 2 | 3, file: File | null) {
    setPodiumImageUrls((prev) => {
      if (prev[rank]) URL.revokeObjectURL(prev[rank]!);
      return { ...prev, [rank]: file ? URL.createObjectURL(file) : null };
    });
  }

  function savePresetToBrowser() {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(config));
      flash("已儲存你嘅專屬 Widget 網格、配色同字體設定（下次開啟自動載入）！");
    } catch {
      flash("儲存失敗（瀏覽器可能限制 localStorage）。");
    }
  }

  function resetToDefault() {
    try {
      window.localStorage.removeItem(STORAGE_KEY);
    } catch {
      // ignore
    }
    setConfig(createDefaultConfig());
    setActiveLayoutId("podium_moto");
    flash("已重設為預設「頒獎台賽道 (MotoGP 風)」範本。");
  }

  function categorySlug(): string {
    if (mode !== "stats-artists" || artistCategory === "all") return "";
    if (artistCategory === "rookie" && rookieSub !== "all") return `-rookie-${rookieSub}`;
    return `-${artistCategory}`;
  }

  function downloadPng() {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const link = document.createElement("a");
    const slug =
      mode === "weekly" && year && week
        ? `cm-chart-${year}-w${week}`
        : `cm-chart-${mode}${categorySlug()}-${year ?? "stats"}${period === "quarter" ? `-q${quarter}` : ""}`;
    link.download = `${slug}-${activeLayoutId}-${config.aspect.replace(":", "x")}.png`;
    link.href = canvas.toDataURL("image/png");
    link.click();
    flash("已下載高清 PNG 圖卡！");
  }

  async function copyImage() {
    const canvas = canvasRef.current;
    if (!canvas || !navigator.clipboard || typeof ClipboardItem === "undefined") {
      flash("呢個瀏覽器唔支援直接複製圖片，請用「下載高清 PNG」。");
      return;
    }
    try {
      const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/png"));
      if (!blob) throw new Error("無法產生圖片");
      await navigator.clipboard.write([new ClipboardItem({ "image/png": blob })]);
      flash("已複製圖卡到剪貼簿，可直接貼上 IG / TG / WhatsApp！");
    } catch {
      flash("未能直接複製圖片，請改用「下載高清 PNG」。");
    }
  }

  async function copyPostText() {
    try {
      await navigator.clipboard.writeText(copyDraft);
      flash("已複製發帖文案！");
    } catch {
      flash("複製失敗，請手動全選複製。");
    }
  }

  function downloadCsv() {
    const headers = ["名次", "歌曲/名稱", "歌手/說明", "合唱", "總分", "榜數", "冠軍數", "上週名次", "升跌", "上榜週數"];
    const esc = (v: unknown) => `"${String(v ?? "").replace(/"/g, '""')}"`;
    const csvRows = [
      headers.map(esc).join(","),
      ...displayItems.map((r) =>
        [
          r.rank,
          r.title,
          r.artist,
          r.collaborators ?? "",
          fmtPts(r.points),
          r.chartCount,
          r.champions,
          r.prevRank ?? "",
          r.isNew ? "NEW" : r.isReentry ? "RE" : r.delta ?? 0,
          r.weeksOnChart,
        ]
          .map(esc)
          .join(","),
      ),
    ];
    const blob = new Blob(["\uFEFF" + csvRows.join("\n")], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `cm-chart-${mode}${categorySlug()}-${year ?? "data"}${week ? `-w${week}` : period === "quarter" ? `-q${quarter}` : ""}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    flash("已匯出 CSV 報表！");
  }

  const enabledWidgets = config.widgets.filter((w) => w.enabled);
  const showPodiumPhotoBox = enabledWidgets.some((w) => w.type === "podium" || w.type === "champion");

  return (
    <div className="social-grid">
      {/* Left Control Column */}
      <div className="dashboard-stack">
        {!isDemo && (
          <section className="panel">
            <h2 className="panel-title" style={{ marginBottom: 10 }}>1. 選擇資料來源</h2>
            <div className="social-control-group">
              <div className="option-pills">
                <button
                  type="button"
                  className={`option-pill${mode === "weekly" ? " active" : ""}`}
                  onClick={() => navigate({ mode: "weekly" })}
                >
                  每週聯榜
                </button>
                <button
                  type="button"
                  className={`option-pill${mode === "stats-songs" ? " active" : ""}`}
                  onClick={() => navigate({ mode: "stats-songs" })}
                >
                  年度/季度歌曲
                </button>
                <button
                  type="button"
                  className={`option-pill${mode === "stats-artists" ? " active" : ""}`}
                  onClick={() => navigate({ mode: "stats-artists" })}
                >
                  年度/季度歌手
                </button>
              </div>

              <div className="admin-row" style={{ margin: 0 }}>
                <label>
                  年份
                  <select
                    value={year ?? ""}
                    onChange={(e) => navigate({ year: Number(e.target.value), week: undefined })}
                  >
                    {years.map((y) => (
                      <option key={y} value={y}>{y} 年</option>
                    ))}
                  </select>
                </label>

                {mode === "weekly" ? (
                  <label>
                    週數
                    <select
                      value={week ?? ""}
                      disabled={weeksInYear.length === 0}
                      onChange={(e) => navigate({ week: Number(e.target.value) })}
                    >
                      {weeksInYear.map((w) => (
                        <option key={w.id} value={w.week}>第 {w.week} 週</option>
                      ))}
                    </select>
                  </label>
                ) : (
                  <>
                    <label>
                      期間
                      <select
                        value={period}
                        onChange={(e) => navigate({ period: e.target.value as "year" | "quarter" })}
                      >
                        <option value="year">全年</option>
                        <option value="quarter">季度</option>
                      </select>
                    </label>
                    {period === "quarter" && (
                      <label>
                        季度
                        <select
                          value={quarter}
                          onChange={(e) => navigate({ quarter: Number(e.target.value) })}
                        >
                          <option value={1}>Q1</option>
                          <option value={2}>Q2</option>
                          <option value={3}>Q3</option>
                          <option value={4}>Q4</option>
                        </select>
                      </label>
                    )}
                  </>
                )}
              </div>

              {mode === "stats-artists" && (
                <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                  <div>
                    <span className="field-label" style={{ marginBottom: 6 }}>歌手分類</span>
                    <div className="option-pills" role="group" aria-label="歌手分類篩選">
                      {ARTIST_CATEGORY_OPTIONS.map((opt) => {
                        const cnt =
                          opt.value === "all"
                            ? artistCategoryCounts.all
                            : opt.value === "male"
                              ? artistCategoryCounts.male
                              : opt.value === "female"
                                ? artistCategoryCounts.female
                                : opt.value === "group"
                                  ? artistCategoryCounts.group
                                  : artistCategoryCounts.rookie;
                        return (
                          <button
                            key={opt.value}
                            type="button"
                            className={`option-pill${artistCategory === opt.value ? " active" : ""}`}
                            onClick={() => {
                              setArtistCategory(opt.value);
                              const nextSub: RookieSubCategory = opt.value === "rookie" ? rookieSub : "all";
                              if (opt.value !== "rookie") setRookieSub("all");
                              syncCategoryUrl(opt.value, nextSub);
                            }}
                          >
                            {opt.label}（{cnt}）
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {artistCategory === "rookie" && (
                    <div>
                      <span className="field-label" style={{ marginBottom: 6 }}>
                        {year ? `${year} 年生力軍細分` : "新人細分"}
                      </span>
                      <div className="option-pills" role="group" aria-label="新人細分篩選">
                        {ROOKIE_SUB_OPTIONS.map((sub) => {
                          const cnt =
                            sub.value === "all"
                              ? artistCategoryCounts.rookie
                              : sub.value === "male"
                                ? artistCategoryCounts.rookieMale
                                : sub.value === "female"
                                  ? artistCategoryCounts.rookieFemale
                                  : artistCategoryCounts.rookieGroup;
                          return (
                            <button
                              key={sub.value}
                              type="button"
                              className={`option-pill${rookieSub === sub.value ? " active" : ""}`}
                              onClick={() => {
                                setRookieSub(sub.value);
                                syncCategoryUrl("rookie", sub.value);
                              }}
                            >
                              {sub.label}（{cnt}）
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {displayItems.length === 0 && (
                    <p className="muted" style={{ fontSize: "0.84rem", margin: 0 }}>
                      呢個分類喺所選期間暫時未有上榜歌手（如「新人」為 0，可到管理員工作台 → 歌手管理補填出道年份）。
                    </p>
                  )}
                </div>
              )}
            </div>
          </section>
        )}

        {/* Modular Studio Controls (Tabbed: Widget Grid / Colors / Fonts) */}
        <section className="panel">
          <div className="panel-head" style={{ marginBottom: 10 }}>
            <h2 className="panel-title" style={{ margin: 0 }}>
              {isDemo ? "版面與樣式自定義" : "2. 自定義 Widget 網格・用色・字體"}
            </h2>
          </div>

          <div className="social-studio-tabs" role="tablist" aria-label="圖卡設計分頁">
            <button
              type="button"
              role="tab"
              aria-selected={controlTab === "widgets"}
              className={`social-studio-tab${controlTab === "widgets" ? " active" : ""}`}
              onClick={() => setControlTab("widgets")}
            >
              🧩 Widget 網格
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={controlTab === "colors"}
              className={`social-studio-tab${controlTab === "colors" ? " active" : ""}`}
              onClick={() => setControlTab("colors")}
            >
              🎨 用色造型
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={controlTab === "fonts"}
              className={`social-studio-tab${controlTab === "fonts" ? " active" : ""}`}
              onClick={() => setControlTab("fonts")}
            >
              🔤 字體文字
            </button>
          </div>

          {/* ===== TAB 1: WIDGET GRID BUILDER ===== */}
          {controlTab === "widgets" && (
            <div className="social-control-group">
              <div>
                <span className="field-label" style={{ marginBottom: 6 }}>一鍵範本（再自由改網格）</span>
                <div className="option-pills">
                  {LAYOUT_PRESETS.map((p) => (
                    <button
                      key={p.id}
                      type="button"
                      className={`option-pill${activeLayoutId === p.id ? " active" : ""}`}
                      title={p.desc}
                      onClick={() => applyLayoutPreset(p.id)}
                    >
                      {p.label}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <span className="field-label" style={{ marginBottom: 6 }}>輸出尺寸比例</span>
                <div className="option-pills">
                  {(Object.keys(ASPECT_DIM) as AspectKey[]).map((k) => (
                    <button
                      key={k}
                      type="button"
                      className={`option-pill${config.aspect === k ? " active" : ""}`}
                      onClick={() => setConfig((prev) => ({ ...prev, aspect: k }))}
                    >
                      {ASPECT_DIM[k].label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Visual 2-Column Mini Grid Blueprint */}
              <div>
                <span className="field-label" style={{ marginBottom: 6 }}>
                  網格排版預覽（拖曳下方區塊或撳 ↑ ↓ 調次序）
                </span>
                <div className="widget-mini-blueprint" aria-label="Widget 雙欄網格縮圖">
                  {enabledWidgets.length === 0 ? (
                    <span className="muted" style={{ gridColumn: "1 / -1", textAlign: "center", fontSize: "0.8rem" }}>
                      未開啟任何 Widget
                    </span>
                  ) : (
                    enabledWidgets.map((w) => (
                      <div
                        key={w.id}
                        className={`widget-mini-block size-${w.size}`}
                        style={{ gridColumn: w.colSpan === 2 ? "1 / -1" : "span 1" }}
                      >
                        <span>{WIDGET_META[w.type].icon} {w.label}</span>
                        <span className="widget-mini-meta">
                          {w.colSpan === 2 ? "全寬" : "半寬"} · {w.size.toUpperCase()}
                        </span>
                      </div>
                    ))
                  )}
                </div>
              </div>

              {/* Interactive Widget Stack */}
              <div className="widget-editor-list">
                {config.widgets.map((w, idx) => {
                  const meta = WIDGET_META[w.type];
                  return (
                    <div
                      key={w.id}
                      draggable
                      onDragStart={() => setDragIndex(idx)}
                      onDragOver={(e) => e.preventDefault()}
                      onDrop={() => {
                        if (dragIndex !== null) reorderWidget(dragIndex, idx);
                        setDragIndex(null);
                      }}
                      onDragEnd={() => setDragIndex(null)}
                      className={`widget-editor-card${w.enabled ? " enabled" : ""}${dragIndex === idx ? " dragging" : ""}`}
                    >
                      <div className="widget-editor-top">
                        <label className="checkbox-item" style={{ fontWeight: 700, color: w.enabled ? "var(--text)" : "var(--text-muted)" }}>
                          <input
                            type="checkbox"
                            checked={w.enabled}
                            onChange={(e) => updateWidget(w.id, { enabled: e.target.checked })}
                          />
                          <span>{meta.icon} {w.label}</span>
                        </label>
                        <div className="widget-editor-actions">
                          <button
                            type="button"
                            className="btn btn-ghost btn-icon"
                            title="上移"
                            disabled={idx === 0}
                            onClick={() => moveWidget(idx, -1)}
                          >
                            ↑
                          </button>
                          <button
                            type="button"
                            className="btn btn-ghost btn-icon"
                            title="下移"
                            disabled={idx === config.widgets.length - 1}
                            onClick={() => moveWidget(idx, 1)}
                          >
                            ↓
                          </button>
                        </div>
                      </div>

                      {w.enabled && (
                        <div className="widget-editor-controls">
                          {meta.supportsHalf && (
                            <button
                              type="button"
                              className={`option-pill${w.colSpan === 1 ? " active" : ""}`}
                              onClick={() => updateWidget(w.id, { colSpan: w.colSpan === 2 ? 1 : 2 })}
                              title="切換全寬或雙欄半寬並排"
                            >
                              {w.colSpan === 2 ? "寬：全寬" : "寬：半寬 (1/2)"}
                            </button>
                          )}

                          <div className="option-pills" style={{ gap: 4 }}>
                            {(["sm", "md", "lg"] as WidgetSize[]).map((sz) => (
                              <button
                                key={sz}
                                type="button"
                                className={`option-pill${w.size === sz ? " active" : ""}`}
                                style={{ padding: "3px 7px", fontSize: "0.75rem" }}
                                onClick={() => updateWidget(w.id, { size: sz })}
                              >
                                {sz === "sm" ? "小" : sz === "md" ? "中" : "大"}
                              </button>
                            ))}
                          </div>

                          {w.type === "header" && (
                            <button
                              type="button"
                              className="option-pill"
                              style={{ padding: "3px 8px", fontSize: "0.75rem" }}
                              onClick={() => updateWidget(w.id, { align: w.align === "left" ? "center" : "left" })}
                            >
                              {w.align === "left" ? "靠左對齊" : "置中對齊"}
                            </button>
                          )}

                          {w.type === "rankings" && (
                            <div className="widget-ranking-opts">
                              <label>
                                <span>由 #</span>
                                <input
                                  type="number"
                                  min={1}
                                  max={20}
                                  value={w.rankStart ?? 1}
                                  onChange={(e) =>
                                    updateWidget(w.id, { rankStart: Math.max(1, Math.min(20, Number(e.target.value) || 1)) })
                                  }
                                />
                              </label>
                              <label>
                                <span>至 #</span>
                                <input
                                  type="number"
                                  min={1}
                                  max={20}
                                  value={w.rankEnd ?? 10}
                                  onChange={(e) =>
                                    updateWidget(w.id, { rankEnd: Math.max(1, Math.min(20, Number(e.target.value) || 10)) })
                                  }
                                />
                              </label>
                              <select
                                aria-label="名次樣式"
                                value={w.rowStyle ?? "moto"}
                                onChange={(e) => updateWidget(w.id, { rowStyle: e.target.value as RowStyle })}
                              >
                                <option value="moto">賽車高對比條</option>
                                <option value="card">圓角卡片</option>
                                <option value="minimal">極簡線條</option>
                              </select>
                              <select
                                aria-label="欄數"
                                value={w.columns ?? 1}
                                onChange={(e) => updateWidget(w.id, { columns: Number(e.target.value) as 1 | 2 })}
                              >
                                <option value={1}>單欄</option>
                                <option value={2}>雙欄</option>
                              </select>
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>

              {/* Optional Top 1/2/3 Photo Uploader for MotoGP Podium / Champion cards */}
              {showPodiumPhotoBox && (
                <div className="podium-photo-box">
                  <span className="field-label" style={{ marginBottom: 6 }}>
                    🖼️ 三甲封面／歌手相片（可選，僅於本機瀏覽器合成）
                  </span>
                  <div className="podium-photo-grid">
                    {([1, 2, 3] as const).map((rank) => {
                      const item = displayItems[rank - 1];
                      const hasImg = Boolean(podiumImageUrls[rank]);
                      return (
                        <div key={rank} className="podium-photo-slot">
                          <div className="podium-photo-label">
                            <strong>#{rank}</strong>{" "}
                            <span className="muted">
                              {item ? (mode === "stats-artists" ? item.title : item.artist) : "—"}
                            </span>
                          </div>
                          <div style={{ display: "flex", gap: 6, alignItems: "center" }}>
                            <label className="btn btn-secondary btn-sm" style={{ cursor: "pointer", flex: 1, justifyContent: "center" }}>
                              {hasImg ? "更換圖片" : "上傳圖片"}
                              <input
                                type="file"
                                accept="image/*"
                                style={{ display: "none" }}
                                onChange={(e) => handleUploadPodiumImage(rank, e.target.files?.[0] ?? null)}
                              />
                            </label>
                            {hasImg && (
                              <button
                                type="button"
                                className="btn btn-ghost btn-icon"
                                title="移除圖片"
                                onClick={() => handleUploadPodiumImage(rank, null)}
                              >
                                ✕
                              </button>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* ===== TAB 2: CUSTOM COLORS & SHAPES ===== */}
          {controlTab === "colors" && (
            <div className="social-control-group">
              <div>
                <span className="field-label" style={{ marginBottom: 6 }}>精選配色主題</span>
                <div className="option-pills">
                  {COLOR_PRESETS.map((cp) => (
                    <button
                      key={cp.id}
                      type="button"
                      className={`option-pill${config.themeId === cp.id ? " active" : ""}`}
                      onClick={() => applyColorPreset(cp.id)}
                    >
                      <span
                        className="color-dot"
                        style={{ background: cp.colors.bg1, borderColor: cp.colors.accent }}
                        aria-hidden="true"
                      />
                      {cp.label}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <span className="field-label" style={{ marginBottom: 6 }}>背景紋理樣式</span>
                <div className="option-pills">
                  {(
                    [
                      { k: "stripes", l: "🏁 斜紋賽道" },
                      { k: "gradient", l: "✨ 漸層光暈" },
                      { k: "grid", l: "▦ 細微網格" },
                      { k: "solid", l: "▭ 極簡純色" },
                    ] as { k: BgPattern; l: string }[]
                  ).map((item) => (
                    <button
                      key={item.k}
                      type="button"
                      className={`option-pill${config.bgPattern === item.k ? " active" : ""}`}
                      onClick={() => setConfig((prev) => ({ ...prev, bgPattern: item.k }))}
                    >
                      {item.l}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <span className="field-label" style={{ marginBottom: 6 }}>Widget 卡片切角造型</span>
                <div className="option-pills">
                  {(
                    [
                      { k: "chamfer", l: "◢ 賽車斜切角" },
                      { k: "rounded", l: "▢ 現代圓角" },
                      { k: "sharp", l: "□ 俐落直角" },
                    ] as { k: CardShape; l: string }[]
                  ).map((item) => (
                    <button
                      key={item.k}
                      type="button"
                      className={`option-pill${config.cardShape === item.k ? " active" : ""}`}
                      onClick={() => setConfig((prev) => ({ ...prev, cardShape: item.k }))}
                    >
                      {item.l}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <span className="field-label" style={{ marginBottom: 8 }}>自定義細項用色</span>
                <div className="color-picker-grid">
                  {(
                    [
                      { key: "bg1", label: "背景主色" },
                      { key: "bg2", label: "背景條紋／漸層" },
                      { key: "headerText", label: "大標題字色" },
                      { key: "headerSubText", label: "副標題字色" },
                      { key: "cardBg", label: "卡片／條列底色" },
                      { key: "cardText", label: "卡片主文字色" },
                      { key: "cardSubText", label: "卡片副文字色" },
                      { key: "accent", label: "強調主色 (冠軍/分數)" },
                      { key: "accent2", label: "次要點綴色" },
                      { key: "up", label: "上升徽章色" },
                    ] as { key: keyof SocialColors; label: string }[]
                  ).map(({ key, label }) => (
                    <label key={key} className="color-swatch-field">
                      <input
                        type="color"
                        value={config.colors[key]}
                        onChange={(e) => updateColor(key, e.target.value)}
                      />
                      <div>
                        <span className="color-swatch-name">{label}</span>
                        <span className="color-swatch-hex">{config.colors[key].toUpperCase()}</span>
                      </div>
                    </label>
                  ))}
                </div>
              </div>
            </div>
          )}

          {/* ===== TAB 3: FONTS & TEXT ===== */}
          {controlTab === "fonts" && (
            <div className="social-control-group">
              <div>
                <span className="field-label" style={{ marginBottom: 6 }}>字體風格</span>
                <div className="font-preset-list">
                  {(Object.keys(FONT_PRESETS) as FontPresetKey[]).map((fk) => {
                    const fp = FONT_PRESETS[fk];
                    return (
                      <button
                        key={fk}
                        type="button"
                        className={`font-preset-card${config.fontPreset === fk ? " active" : ""}`}
                        onClick={() => setConfig((prev) => ({ ...prev, fontPreset: fk }))}
                      >
                        <strong style={{ fontFamily: fp.display }}>{fp.label} · TOP 10</strong>
                        <span className="muted" style={{ fontSize: "0.78rem" }}>{fp.desc}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              <label className="field-label">
                字體大小比例（{Math.round(config.fontScale * 100)}%）
                <input
                  type="range"
                  min={0.85}
                  max={1.2}
                  step={0.05}
                  value={config.fontScale}
                  onChange={(e) => setConfig((prev) => ({ ...prev, fontScale: Number(e.target.value) }))}
                />
              </label>

              <div>
                <span className="field-label" style={{ marginBottom: 6 }}>分數單位顯示</span>
                <div className="option-pills">
                  {(["PTS", "分"] as PointsUnit[]).map((u) => (
                    <button
                      key={u}
                      type="button"
                      className={`option-pill${config.pointsUnit === u ? " active" : ""}`}
                      onClick={() => setConfig((prev) => ({ ...prev, pointsUnit: u }))}
                    >
                      {u === "PTS" ? "PTS（賽車／英文風格）" : "分（中文風格）"}
                    </button>
                  ))}
                </div>
              </div>

              <label className="field-label">
                頂部品牌徽章文字
                <input
                  value={config.brandBadge}
                  onChange={(e) => setConfig((prev) => ({ ...prev, brandBadge: e.target.value }))}
                  placeholder="例如 CM會員共和榜"
                />
              </label>
              <label className="field-label">
                主標題
                <input value={title} onChange={(e) => setTitle(e.target.value)} />
              </label>
              <label className="field-label">
                副標題
                <input value={subtitle} onChange={(e) => setSubtitle(e.target.value)} />
              </label>
              <label className="field-label">
                頁尾浮水印／來源
                <input value={footer} onChange={(e) => setFooter(e.target.value)} />
              </label>

              <div className="checkbox-row">
                <label className="checkbox-item">
                  <input
                    type="checkbox"
                    checked={config.uppercaseLatin}
                    onChange={(e) => setConfig((prev) => ({ ...prev, uppercaseLatin: e.target.checked }))}
                  />
                  英文字母全大階
                </label>
                <label className="checkbox-item">
                  <input
                    type="checkbox"
                    checked={config.showPoints}
                    onChange={(e) => setConfig((prev) => ({ ...prev, showPoints: e.target.checked }))}
                  />
                  顯示總分
                </label>
                {mode === "weekly" && (
                  <label className="checkbox-item">
                    <input
                      type="checkbox"
                      checked={config.showMovement}
                      onChange={(e) => setConfig((prev) => ({ ...prev, showMovement: e.target.checked }))}
                    />
                    顯示升跌 (▲/NEW)
                  </label>
                )}
                <label className="checkbox-item">
                  <input
                    type="checkbox"
                    checked={config.showMeta}
                    onChange={(e) => setConfig((prev) => ({ ...prev, showMeta: e.target.checked }))}
                  />
                  顯示榜數／冠軍數
                </label>
              </div>
            </div>
          )}

          {/* Save / Reset custom design */}
          <div style={{ display: "flex", gap: 8, marginTop: 14, paddingTop: 12, borderTop: "1px solid var(--border)" }}>
            <button type="button" className="btn btn-secondary btn-sm" style={{ flex: 1 }} onClick={savePresetToBrowser}>
              💾 記住我的設定
            </button>
            <button type="button" className="btn btn-ghost btn-sm" onClick={resetToDefault}>
              ↺ 重設預設
            </button>
          </div>
        </section>
      </div>

      {/* Right Preview + Copy Studio */}
      <div className="dashboard-stack">
        <section className="panel">
          <div className="panel-head">
            <div>
              <h2 className="panel-title">
                圖卡即時預覽（{ASPECT_DIM[config.aspect].w} × {ASPECT_DIM[config.aspect].h} px）
              </h2>
              <p className="panel-sub">高清 PNG 直接適用 Instagram、Threads、Facebook 及論壇發帖</p>
            </div>
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
              <button type="button" className="btn" onClick={downloadPng}>
                ⬇ 下載高清 PNG
              </button>
              <button type="button" className="btn btn-secondary" onClick={() => void copyImage()}>
                📋 複製圖片
              </button>
              <button type="button" className="btn btn-ghost" onClick={downloadCsv}>
                📄 匯出 CSV
              </button>
            </div>
          </div>

          {statusMsg && <p className="admin-success" style={{ marginTop: 0 }}>{statusMsg}</p>}

          <div className="social-preview-stage">
            <canvas ref={canvasRef} aria-label="Social Media 榜單圖卡預覽" />
          </div>
        </section>

        <section className="panel">
          <div className="panel-head">
            <div>
              <h2 className="panel-title">Social Media 發帖文案</h2>
              <p className="panel-sub">切換不同平台格式，可自由微調後一鍵複製</p>
            </div>
            <button type="button" className="btn" onClick={() => void copyPostText()}>
              📋 一鍵複製文案
            </button>
          </div>
          <div className="option-pills" style={{ marginBottom: 12 }}>
            <button
              type="button"
              className={`option-pill${copyFormat === "ig" ? " active" : ""}`}
              onClick={() => setCopyFormat("ig")}
            >
              IG / Threads 貼文
            </button>
            <button
              type="button"
              className={`option-pill${copyFormat === "forum" ? " active" : ""}`}
              onClick={() => setCopyFormat("forum")}
            >
              論壇 Discuz 格式
            </button>
            <button
              type="button"
              className={`option-pill${copyFormat === "short" ? " active" : ""}`}
              onClick={() => setCopyFormat("short")}
            >
              精簡快報 (TG / WA)
            </button>
          </div>
          <textarea
            className="forum-textarea"
            rows={14}
            value={copyDraft}
            onChange={(e) => setCopyDraft(e.target.value)}
          />
        </section>
      </div>
    </div>
  );
}
