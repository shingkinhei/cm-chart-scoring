"use client";

import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import type { WeekRow } from "@/lib/supabase";

export type SocialItem = {
  rank: number;
  title: string;
  artist: string;
  collaborators: string | null;
  points: number;
  chartCount: number;
  champions: number;
  prevRank: number | null;
  delta: number | null;
  isNew: boolean;
  isReentry: boolean;
  weeksOnChart: number;
};

type TemplateKey = "top10" | "champion" | "movers";
type AspectKey = "4:5" | "9:16" | "1:1" | "16:9";
type ThemeKey = "gold" | "midnight" | "paper" | "studio";
type CopyFormat = "ig" | "forum" | "short";

const ASPECT_DIM: Record<AspectKey, { w: number; h: number; label: string }> = {
  "4:5": { w: 1080, h: 1350, label: "IG 貼文 4:5" },
  "9:16": { w: 1080, h: 1920, label: "IG Story 9:16" },
  "1:1": { w: 1080, h: 1080, label: "方形 1:1" },
  "16:9": { w: 1600, h: 900, label: "橫圖 / 論壇 16:9" },
};

const THEMES: Record<ThemeKey, {
  label: string;
  bg1: string;
  bg2: string;
  card: string;
  cardBorder: string;
  champCard: string;
  champBorder: string;
  text: string;
  subText: string;
  accent: string;
  accentText: string;
  up: string;
  down: string;
  newCol: string;
  barTrack: string;
}> = {
  gold: {
    label: "黑金廣播",
    bg1: "#0b0e14",
    bg2: "#161d2b",
    card: "rgba(255, 255, 255, 0.045)",
    cardBorder: "rgba(255, 255, 255, 0.09)",
    champCard: "rgba(242, 184, 75, 0.16)",
    champBorder: "rgba(242, 184, 75, 0.55)",
    text: "#f5f7fc",
    subText: "#9aa4bc",
    accent: "#f2b84b",
    accentText: "#121620",
    up: "#3cd089",
    down: "#f26b7a",
    newCol: "#5cb8ff",
    barTrack: "rgba(255, 255, 255, 0.1)",
  },
  midnight: {
    label: "港樂夜藍",
    bg1: "#07111c",
    bg2: "#0f2438",
    card: "rgba(255, 255, 255, 0.05)",
    cardBorder: "rgba(92, 184, 255, 0.16)",
    champCard: "rgba(56, 189, 248, 0.18)",
    champBorder: "rgba(56, 189, 248, 0.55)",
    text: "#f0f7ff",
    subText: "#8fb3cf",
    accent: "#38bdf8",
    accentText: "#081421",
    up: "#34d399",
    down: "#fb7185",
    newCol: "#fbbf24",
    barTrack: "rgba(255, 255, 255, 0.12)",
  },
  paper: {
    label: "編輯白紙",
    bg1: "#f7f5ef",
    bg2: "#ece7dc",
    card: "rgba(255, 255, 255, 0.84)",
    cardBorder: "rgba(20, 24, 32, 0.11)",
    champCard: "#fff7e3",
    champBorder: "#d48b17",
    text: "#141820",
    subText: "#5d6678",
    accent: "#c97a0d",
    accentText: "#ffffff",
    up: "#0f9458",
    down: "#d13c4f",
    newCol: "#0277bd",
    barTrack: "rgba(20, 24, 32, 0.09)",
  },
  studio: {
    label: "深紅錄音室",
    bg1: "#140b0e",
    bg2: "#261219",
    card: "rgba(255, 255, 255, 0.05)",
    cardBorder: "rgba(243, 210, 143, 0.14)",
    champCard: "rgba(232, 93, 117, 0.2)",
    champBorder: "rgba(243, 210, 143, 0.55)",
    text: "#fcf5f6",
    subText: "#c2a3aa",
    accent: "#f3c778",
    accentText: "#1a0e12",
    up: "#4ade80",
    down: "#fb7185",
    newCol: "#7dd3fc",
    barTrack: "rgba(255, 255, 255, 0.12)",
  },
};

function fmtPts(v: number): string {
  return Number.isInteger(v) ? String(v) : v.toFixed(1);
}

function roundRectPath(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  const rr = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.arcTo(x + w, y, x + w, y + h, rr);
  ctx.arcTo(x + w, y + h, x, y + h, rr);
  ctx.arcTo(x, y + h, x, y, rr);
  ctx.arcTo(x, y, x + w, y, rr);
  ctx.closePath();
}

function truncateText(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string {
  if (ctx.measureText(text).width <= maxWidth) return text;
  let s = text;
  while (s.length > 1 && ctx.measureText(`${s}…`).width > maxWidth) {
    s = s.slice(0, -1);
  }
  return `${s}…`;
}

function movementText(item: SocialItem): { text: string; kind: "new" | "re" | "up" | "down" | "same" } {
  if (item.isNew) return { text: "NEW", kind: "new" };
  if (item.isReentry) return { text: "RE", kind: "re" };
  if (typeof item.delta === "number") {
    if (item.delta > 0) return { text: `▲${item.delta}`, kind: "up" };
    if (item.delta < 0) return { text: `▼${Math.abs(item.delta)}`, kind: "down" };
  }
  return { text: "—", kind: "same" };
}

export default function SocialStudio({
  mode,
  year,
  week,
  period,
  quarter,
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
  years: number[];
  weeks: WeekRow[];
  items: SocialItem[];
  defaultTitle: string;
  defaultSubtitle: string;
  isDemo: boolean;
}) {
  const router = useRouter();
  const canvasRef = useRef<HTMLCanvasElement>(null);

  const [template, setTemplate] = useState<TemplateKey>("top10");
  const [aspect, setAspect] = useState<AspectKey>("4:5");
  const [themeKey, setThemeKey] = useState<ThemeKey>("gold");
  const [title, setTitle] = useState(defaultTitle);
  const [subtitle, setSubtitle] = useState(defaultSubtitle);
  const [footer, setFooter] = useState("CM會員共和榜 · cmusichart.com");
  const [showPoints, setShowPoints] = useState(true);
  const [showMovement, setShowMovement] = useState(mode === "weekly");
  const [showMeta, setShowMeta] = useState(true);
  const [copyFormat, setCopyFormat] = useState<CopyFormat>("ig");
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  useEffect(() => {
    setTitle(defaultTitle);
    setSubtitle(defaultSubtitle);
    setShowMovement(mode === "weekly");
  }, [defaultTitle, defaultSubtitle, mode]);

  const weeksInYear = useMemo(
    () => weeks.filter((w) => w.year === year).sort((a, b) => b.week - a.week),
    [weeks, year],
  );

  function navigate(next: {
    mode?: "weekly" | "stats-songs" | "stats-artists";
    year?: number;
    week?: number;
    period?: "year" | "quarter";
    quarter?: number;
  }) {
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
    }
    router.push(`/social?${p.toString()}`);
  }

  const top10 = useMemo(() => items.slice(0, 10), [items]);
  const climbers = useMemo(
    () =>
      [...items]
        .filter((i) => typeof i.delta === "number" && i.delta > 0)
        .sort((a, b) => (b.delta ?? 0) - (a.delta ?? 0) || a.rank - b.rank)
        .slice(0, 5),
    [items],
  );
  const newEntries = useMemo(() => items.filter((i) => i.isNew).slice(0, 5), [items]);

  // Generate post copy
  const generatedCopy = useMemo(() => {
    if (top10.length === 0) return "暫時未有資料可以生成文案。";
    const champ = top10[0];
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
        const pts = showPoints ? `（${fmtPts(r.points)}分）` : "";
        return `${rankEmoji} ${r.title} - ${r.artist}${feat}${moveIcon(r)} ${pts}`.trim();
      });
      const extra: string[] = [];
      if (mode === "weekly" && climbers[0]) {
        extra.push(`🚀 最大升幅：${climbers[0].title} - ${climbers[0].artist}（#${climbers[0].prevRank} → #${climbers[0].rank}，升 ${climbers[0].delta} 位）`);
      }
      if (mode === "weekly" && newEntries.length > 0) {
        extra.push(`✨ 本週新上榜：${newEntries.slice(0, 3).map((n) => `#${n.rank} ${n.title}`).join("、")}`);
      }
      return [
        `🎵【${title}】`,
        subtitle,
        "",
        `🏆 本週焦點冠軍：${champ.title} - ${champ.artist}（${fmtPts(champ.points)}分${champ.champions > 0 ? `，共奪 ${champ.champions} 榜冠軍` : ""}）`,
        "",
        ...lines,
        ...(extra.length ? ["", ...extra] : []),
        "",
        "💬 你心水嘅今週冠軍係邊首？留言話我哋知！",
        "#CM會員共和榜 #廣東歌 #香港樂壇 #樂壇榜單 #Cantopop",
      ].join("\n");
    }

    if (copyFormat === "forum") {
      const lines = top10.map((r) => {
        const feat = r.collaborators ? ` (feat. ${r.collaborators})` : "";
        const meta = showMeta
          ? ` | ${r.chartCount}榜${r.champions > 0 ? ` (${r.champions}冠)` : ""}`
          : "";
        return `${String(r.rank).padStart(2, "0")}. ${r.title} - ${r.artist}${feat}${moveIcon(r)} — ${fmtPts(r.points)}分${meta}`;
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

    // short
    return [
      `📊 ${title}`,
      ...top10.map((r) => `${r.rank}. ${r.title} - ${r.artist}${moveIcon(r)} (${fmtPts(r.points)})`),
      footer,
    ].join("\n");
  }, [top10, mode, copyFormat, title, subtitle, footer, showPoints, showMeta, climbers, newEntries]);

  const [copyDraft, setCopyDraft] = useState(generatedCopy);
  useEffect(() => {
    setCopyDraft(generatedCopy);
  }, [generatedCopy]);

  // Render Canvas Preview
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const { w, h } = ASPECT_DIM[aspect];
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const th = THEMES[themeKey];
    const fontFamily = '"PingFang TC", "Noto Sans TC", "Microsoft JhengHei", system-ui, sans-serif';

    // Background gradient
    const bgGrad = ctx.createLinearGradient(0, 0, w, h);
    bgGrad.addColorStop(0, th.bg1);
    bgGrad.addColorStop(1, th.bg2);
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, w, h);

    // Subtle radial highlight top-right
    const glow = ctx.createRadialGradient(w * 0.85, h * 0.1, 20, w * 0.85, h * 0.1, w * 0.75);
    glow.addColorStop(0, themeKey === "paper" ? "rgba(201,122,13,0.12)" : "rgba(242,184,75,0.16)");
    glow.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, w, h);

    const padX = aspect === "16:9" ? 68 : 60;
    const padTop = aspect === "9:16" ? 110 : aspect === "16:9" ? 50 : 62;
    const padBottom = aspect === "9:16" ? 96 : 50;
    const contentW = w - padX * 2;

    // Header badge + Title
    ctx.fillStyle = th.accent;
    roundRectPath(ctx, padX, padTop, 178, 36, 18);
    ctx.fill();
    ctx.fillStyle = th.accentText;
    ctx.font = `800 18px ${fontFamily}`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText("CM會員共和榜", padX + 89, padTop + 19);

    ctx.textAlign = "left";
    ctx.fillStyle = th.text;
    const titleSize = aspect === "16:9" ? 44 : aspect === "9:16" ? 50 : 42;
    ctx.font = `900 ${titleSize}px ${fontFamily}`;
    ctx.fillText(truncateText(ctx, title || "聯榜 Top 10", contentW), padX, padTop + 76);

    ctx.fillStyle = th.subText;
    ctx.font = `500 ${aspect === "16:9" ? 22 : 24}px ${fontFamily}`;
    ctx.fillText(truncateText(ctx, subtitle || "", contentW), padX, padTop + 118);

    // Divider accent line
    ctx.fillStyle = th.accent;
    ctx.fillRect(padX, padTop + 144, 72, 4);

    const bodyTop = padTop + 170;
    const bodyBottom = h - padBottom - 44;
    const bodyH = bodyBottom - bodyTop;

    if (top10.length === 0) {
      ctx.fillStyle = th.subText;
      ctx.font = `600 30px ${fontFamily}`;
      ctx.textAlign = "center";
      ctx.fillText("暫時未有該期計分資料", w / 2, bodyTop + bodyH / 2);
    } else if (template === "top10") {
      const maxPts = Math.max(...top10.map((r) => r.points), 1);
      const twoCol = aspect === "16:9";
      const rowsPerCol = twoCol ? 5 : top10.length;
      const gap = twoCol ? 14 : aspect === "9:16" ? 18 : 11;
      const colGap = 24;
      const colW = twoCol ? (contentW - colGap) / 2 : contentW;
      const rowH = Math.min(twoCol ? 106 : 126, (bodyH - gap * (rowsPerCol - 1)) / rowsPerCol);

      top10.forEach((item, idx) => {
        const col = twoCol ? Math.floor(idx / 5) : 0;
        const rowInCol = twoCol ? idx % 5 : idx;
        const rx = padX + col * (colW + colGap);
        const ry = bodyTop + rowInCol * (rowH + gap);
        const isChamp = item.rank === 1;

        roundRectPath(ctx, rx, ry, colW, rowH, 14);
        ctx.fillStyle = isChamp ? th.champCard : th.card;
        ctx.fill();
        ctx.lineWidth = isChamp ? 2 : 1;
        ctx.strokeStyle = isChamp ? th.champBorder : th.cardBorder;
        ctx.stroke();

        // Rank badge
        const badgeSize = Math.min(54, rowH * 0.64);
        const bx = rx + 16;
        const by = ry + (rowH - badgeSize) / 2;
        roundRectPath(ctx, bx, by, badgeSize, badgeSize, 12);
        ctx.fillStyle = isChamp ? th.accent : th.barTrack;
        ctx.fill();
        ctx.fillStyle = isChamp ? th.accentText : th.text;
        ctx.font = `900 ${Math.round(badgeSize * 0.52)}px ${fontFamily}`;
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText(String(item.rank), bx + badgeSize / 2, by + badgeSize / 2 + 1);

        // Movement pill (if enabled)
        let textStartX = bx + badgeSize + 18;
        if (showMovement && mode === "weekly") {
          const mv = movementText(item);
          const mw = 66;
          const mh = 30;
          const my = ry + (rowH - mh) / 2;
          roundRectPath(ctx, textStartX, my, mw, mh, 8);
          ctx.fillStyle =
            mv.kind === "up" ? "rgba(60,208,137,0.18)" :
            mv.kind === "down" ? "rgba(242,107,122,0.18)" :
            mv.kind === "new" ? "rgba(92,184,255,0.2)" :
            mv.kind === "re" ? "rgba(242,184,75,0.2)" : th.barTrack;
          ctx.fill();
          ctx.fillStyle =
            mv.kind === "up" ? th.up :
            mv.kind === "down" ? th.down :
            mv.kind === "new" ? th.newCol :
            mv.kind === "re" ? th.accent : th.subText;
          ctx.font = `800 17px ${fontFamily}`;
          ctx.textAlign = "center";
          ctx.fillText(mv.text, textStartX + mw / 2, my + mh / 2 + 1);
          textStartX += mw + 16;
        }

        // Right points area
        const rightReserve = showPoints ? (twoCol ? 120 : 168) : 20;
        const textMaxW = rx + colW - rightReserve - textStartX;

        // Song title & artist
        ctx.textAlign = "left";
        ctx.fillStyle = th.text;
        const songFont = Math.min(28, Math.max(20, Math.round(rowH * 0.31)));
        ctx.font = `800 ${songFont}px ${fontFamily}`;
        ctx.fillText(truncateText(ctx, item.title, textMaxW), textStartX, ry + rowH * 0.36);

        const artistLine = `${item.artist}${item.collaborators ? ` feat. ${item.collaborators}` : ""}${
          showMeta ? ` · ${item.chartCount}榜${item.champions > 0 ? ` / ${item.champions}冠` : ""}` : ""
        }`;
        ctx.fillStyle = th.subText;
        const subFont = Math.min(20, Math.max(16, Math.round(rowH * 0.22)));
        ctx.font = `500 ${subFont}px ${fontFamily}`;
        ctx.fillText(truncateText(ctx, artistLine, textMaxW), textStartX, ry + rowH * 0.71);

        // Score + mini bar
        if (showPoints) {
          ctx.textAlign = "right";
          ctx.fillStyle = isChamp ? th.accent : th.text;
          ctx.font = `900 ${Math.min(30, Math.max(22, Math.round(rowH * 0.33)))}px ${fontFamily}`;
          ctx.fillText(`${fmtPts(item.points)}分`, rx + colW - 18, ry + rowH * 0.4);

          const barW = twoCol ? 82 : 114;
          const barH = 7;
          const barX = rx + colW - 18 - barW;
          const barY = ry + rowH * 0.71 - barH / 2;
          roundRectPath(ctx, barX, barY, barW, barH, 4);
          ctx.fillStyle = th.barTrack;
          ctx.fill();
          roundRectPath(ctx, barX, barY, Math.max(8, barW * (item.points / maxPts)), barH, 4);
          ctx.fillStyle = isChamp ? th.accent : th.newCol;
          ctx.fill();
        }
      });
    } else if (template === "champion") {
      const champ = top10[0];
      const heroH = Math.round(bodyH * 0.52);
      roundRectPath(ctx, padX, bodyTop, contentW, heroH, 24);
      ctx.fillStyle = th.champCard;
      ctx.fill();
      ctx.lineWidth = 2.5;
      ctx.strokeStyle = th.champBorder;
      ctx.stroke();

      ctx.textAlign = "left";
      ctx.fillStyle = th.accent;
      ctx.font = `900 28px ${fontFamily}`;
      ctx.fillText("👑  NO. 1 CHAMPION", padX + 44, bodyTop + 62);

      ctx.fillStyle = th.text;
      ctx.font = `900 ${aspect === "16:9" ? 64 : 74}px ${fontFamily}`;
      ctx.fillText(truncateText(ctx, champ.title, contentW - 88), padX + 44, bodyTop + heroH * 0.44);

      ctx.fillStyle = th.subText;
      ctx.font = `700 34px ${fontFamily}`;
      const artistFull = `${champ.artist}${champ.collaborators ? ` feat. ${champ.collaborators}` : ""}`;
      ctx.fillText(truncateText(ctx, artistFull, contentW - 88), padX + 44, bodyTop + heroH * 0.65);

      // Stat pills inside hero
      const stats = [
        { k: "本週總分", v: `${fmtPts(champ.points)} 分` },
        { k: "上榜會員榜", v: `${champ.chartCount} 榜` },
        { k: "冠軍榜數", v: `${champ.champions} 冠` },
        { k: "上榜週數", v: `第 ${champ.weeksOnChart} 週` },
      ];
      const pillGap = 14;
      const pillW = (contentW - 88 - pillGap * 3) / 4;
      const pillY = bodyTop + heroH - 94;
      stats.forEach((st, i) => {
        const px = padX + 44 + i * (pillW + pillGap);
        roundRectPath(ctx, px, pillY, pillW, 66, 12);
        ctx.fillStyle = th.card;
        ctx.fill();
        ctx.fillStyle = th.subText;
        ctx.font = `600 17px ${fontFamily}`;
        ctx.fillText(st.k, px + 16, pillY + 22);
        ctx.fillStyle = th.accent;
        ctx.font = `900 24px ${fontFamily}`;
        ctx.fillText(st.v, px + 16, pillY + 48);
      });

      // Runners-up #2 - #5
      const rest = top10.slice(1, 5);
      const listTop = bodyTop + heroH + 28;
      const listH = bodyBottom - listTop;
      const rGap = 12;
      const rH = (listH - rGap * Math.max(rest.length - 1, 0)) / Math.max(rest.length, 1);

      rest.forEach((r, idx) => {
        const ry = listTop + idx * (rH + rGap);
        roundRectPath(ctx, padX, ry, contentW, rH, 14);
        ctx.fillStyle = th.card;
        ctx.fill();
        ctx.lineWidth = 1;
        ctx.strokeStyle = th.cardBorder;
        ctx.stroke();

        ctx.fillStyle = th.accent;
        ctx.font = `900 30px ${fontFamily}`;
        ctx.textAlign = "left";
        ctx.fillText(`#${r.rank}`, padX + 24, ry + rH / 2 + 2);

        ctx.fillStyle = th.text;
        ctx.font = `800 26px ${fontFamily}`;
        ctx.fillText(truncateText(ctx, `${r.title} — ${r.artist}`, contentW - 230), padX + 94, ry + rH / 2 + 2);

        if (showPoints) {
          ctx.textAlign = "right";
          ctx.fillStyle = th.subText;
          ctx.font = `800 24px ${fontFamily}`;
          ctx.fillText(`${fmtPts(r.points)} 分`, padX + contentW - 24, ry + rH / 2 + 2);
        }
      });
    } else {
      // movers template: Climbers + New Entries
      const splitSideBySide = aspect === "16:9";
      const boxGap = 24;
      const boxW = splitSideBySide ? (contentW - boxGap) / 2 : contentW;
      const boxH = splitSideBySide ? bodyH : (bodyH - boxGap) / 2;

      const drawSection = (
        bx: number,
        by: number,
        heading: string,
        badgeColor: string,
        list: SocialItem[],
        emptyText: string,
      ) => {
        roundRectPath(ctx, bx, by, boxW, boxH, 20);
        ctx.fillStyle = th.card;
        ctx.fill();
        ctx.lineWidth = 1.5;
        ctx.strokeStyle = th.cardBorder;
        ctx.stroke();

        ctx.textAlign = "left";
        ctx.fillStyle = badgeColor;
        ctx.font = `900 28px ${fontFamily}`;
        ctx.fillText(heading, bx + 28, by + 44);

        if (list.length === 0) {
          ctx.fillStyle = th.subText;
          ctx.font = `600 22px ${fontFamily}`;
          ctx.fillText(emptyText, bx + 28, by + 110);
          return;
        }
        const innerTop = by + 74;
        const innerH = boxH - 96;
        const itemGap = 10;
        const itemH = Math.min(92, (innerH - itemGap * (list.length - 1)) / list.length);
        list.forEach((item, i) => {
          const iy = innerTop + i * (itemH + itemGap);
          roundRectPath(ctx, bx + 22, iy, boxW - 44, itemH, 12);
          ctx.fillStyle = th.barTrack;
          ctx.fill();

          ctx.fillStyle = th.accent;
          ctx.font = `900 26px ${fontFamily}`;
          ctx.textAlign = "left";
          ctx.fillText(`#${item.rank}`, bx + 40, iy + itemH / 2 + 2);

          ctx.fillStyle = th.text;
          ctx.font = `800 23px ${fontFamily}`;
          ctx.fillText(truncateText(ctx, item.title, boxW - 260), bx + 108, iy + itemH * 0.36);

          ctx.fillStyle = th.subText;
          ctx.font = `500 18px ${fontFamily}`;
          ctx.fillText(
            truncateText(ctx, `${item.artist}${item.prevRank ? ` · 上週 #${item.prevRank}` : ""}`, boxW - 260),
            bx + 108,
            iy + itemH * 0.72,
          );

          const mv = movementText(item);
          ctx.textAlign = "right";
          ctx.fillStyle = badgeColor;
          ctx.font = `900 24px ${fontFamily}`;
          ctx.fillText(mv.text, bx + boxW - 40, iy + itemH / 2 + 2);
        });
      };

      drawSection(padX, bodyTop, "🚀  本週升幅亮點", th.up, climbers, "本週未有上升歌曲數據");
      drawSection(
        splitSideBySide ? padX + boxW + boxGap : padX,
        splitSideBySide ? bodyTop : bodyTop + boxH + boxGap,
        "✨  本週新上榜歌曲",
        th.newCol,
        newEntries,
        "本週未有新上榜歌曲",
      );
    }

    // Footer watermark
    ctx.textAlign = "left";
    ctx.fillStyle = th.subText;
    ctx.font = `600 20px ${fontFamily}`;
    ctx.fillText(footer, padX, h - padBottom);
    ctx.textAlign = "right";
    ctx.fillStyle = th.accent;
    ctx.font = `700 19px ${fontFamily}`;
    ctx.fillText("頭 10 位計 12–3 分", w - padX, h - padBottom);
  }, [aspect, themeKey, template, title, subtitle, footer, showPoints, showMovement, showMeta, top10, climbers, newEntries, mode]);

  function flash(msg: string) {
    setStatusMsg(msg);
    setTimeout(() => setStatusMsg((cur) => (cur === msg ? null : cur)), 3200);
  }

  function downloadPng() {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const link = document.createElement("a");
    const slug = mode === "weekly" && year && week ? `cm-chart-${year}-w${week}` : `cm-chart-${mode}-${year ?? "stats"}`;
    link.download = `${slug}-${template}-${aspect.replace(":", "x")}.png`;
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
      ...items.map((r) =>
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
    a.download = `cm-chart-${mode}-${year ?? "data"}${week ? `-w${week}` : ""}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    flash("已匯出 CSV 報表！");
  }

  return (
    <div className="social-grid">
      {/* Left Control Column */}
      <div className="dashboard-stack">
        {!isDemo && (
          <section className="panel">
            <h2 className="panel-title" style={{ marginBottom: 12 }}>1. 選擇資料來源</h2>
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
                    {years.map((y) => <option key={y} value={y}>{y} 年</option>)}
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
            </div>
          </section>
        )}

        <section className="panel">
          <h2 className="panel-title" style={{ marginBottom: 12 }}>
            {isDemo ? "版面設計與尺寸" : "2. 版面設計與尺寸"}
          </h2>
          <div className="social-control-group">
            <div>
              <span className="field-label" style={{ marginBottom: 6 }}>圖卡範本</span>
              <div className="option-pills">
                <button
                  type="button"
                  className={`option-pill${template === "top10" ? " active" : ""}`}
                  onClick={() => setTemplate("top10")}
                >
                  🏆 Top 10 榜單
                </button>
                <button
                  type="button"
                  className={`option-pill${template === "champion" ? " active" : ""}`}
                  onClick={() => setTemplate("champion")}
                >
                  👑 冠軍海報
                </button>
                {mode === "weekly" && (
                  <button
                    type="button"
                    className={`option-pill${template === "movers" ? " active" : ""}`}
                    onClick={() => setTemplate("movers")}
                  >
                    🚀 升幅 / 新上榜
                  </button>
                )}
              </div>
            </div>

            <div>
              <span className="field-label" style={{ marginBottom: 6 }}>輸出比例</span>
              <div className="option-pills">
                {(Object.keys(ASPECT_DIM) as AspectKey[]).map((k) => (
                  <button
                    key={k}
                    type="button"
                    className={`option-pill${aspect === k ? " active" : ""}`}
                    onClick={() => setAspect(k)}
                  >
                    {ASPECT_DIM[k].label}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <span className="field-label" style={{ marginBottom: 6 }}>配色主題</span>
              <div className="option-pills">
                {(Object.keys(THEMES) as ThemeKey[]).map((k) => (
                  <button
                    key={k}
                    type="button"
                    className={`option-pill${themeKey === k ? " active" : ""}`}
                    onClick={() => setThemeKey(k)}
                  >
                    {THEMES[k].label}
                  </button>
                ))}
              </div>
            </div>

            <label className="field-label">
              主標題
              <input value={title} onChange={(e) => setTitle(e.target.value)} />
            </label>
            <label className="field-label">
              副標題
              <input value={subtitle} onChange={(e) => setSubtitle(e.target.value)} />
            </label>
            <label className="field-label">
              頁尾浮水印 / 來源
              <input value={footer} onChange={(e) => setFooter(e.target.value)} />
            </label>

            <div className="checkbox-row">
              <label className="checkbox-item">
                <input type="checkbox" checked={showPoints} onChange={(e) => setShowPoints(e.target.checked)} />
                顯示總分
              </label>
              {mode === "weekly" && (
                <label className="checkbox-item">
                  <input type="checkbox" checked={showMovement} onChange={(e) => setShowMovement(e.target.checked)} />
                  顯示升跌 (▲/NEW)
                </label>
              )}
              <label className="checkbox-item">
                <input type="checkbox" checked={showMeta} onChange={(e) => setShowMeta(e.target.checked)} />
                顯示榜數／冠軍數
              </label>
            </div>
          </div>
        </section>
      </div>

      {/* Right Preview + Copy Studio */}
      <div className="dashboard-stack">
        <section className="panel">
          <div className="panel-head">
            <div>
              <h2 className="panel-title">圖卡即時預覽（{ASPECT_DIM[aspect].w} × {ASPECT_DIM[aspect].h} px）</h2>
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
