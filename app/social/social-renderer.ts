import {
  ASPECT_DIM,
  FONT_PRESETS,
  type CardShape,
  type SocialDesignConfig,
  type SocialItem,
  type WidgetConfig,
  type WidgetSize,
} from "./social-types";

export type RenderSocialParams = {
  canvas: HTMLCanvasElement;
  config: SocialDesignConfig;
  mode: "weekly" | "stats-songs" | "stats-artists";
  title: string;
  subtitle: string;
  footer: string;
  items: SocialItem[];
  podiumImages: Record<1 | 2 | 3, HTMLImageElement | null>;
};

export function fmtPts(v: number): string {
  return Number.isInteger(v) ? String(v) : v.toFixed(1);
}

function movementInfo(item: SocialItem): { text: string; kind: "new" | "re" | "up" | "down" | "same" } {
  if (item.isNew) return { text: "NEW", kind: "new" };
  if (item.isReentry) return { text: "RE", kind: "re" };
  if (typeof item.delta === "number") {
    if (item.delta > 0) return { text: `▲${item.delta}`, kind: "up" };
    if (item.delta < 0) return { text: `▼${Math.abs(item.delta)}`, kind: "down" };
  }
  return { text: "—", kind: "same" };
}

function hexToRgba(hex: string, alpha: number): string {
  const clean = hex.replace("#", "").trim();
  if (clean.length === 3) {
    const r = parseInt(clean[0] + clean[0], 16);
    const g = parseInt(clean[1] + clean[1], 16);
    const b = parseInt(clean[2] + clean[2], 16);
    return `rgba(${r},${g},${b},${alpha})`;
  }
  if (clean.length === 6) {
    const r = parseInt(clean.slice(0, 2), 16);
    const g = parseInt(clean.slice(2, 4), 16);
    const b = parseInt(clean.slice(4, 6), 16);
    return `rgba(${r},${g},${b},${alpha})`;
  }
  return hex;
}

function isColorLight(hex: string): boolean {
  const clean = hex.replace("#", "").trim();
  if (clean.length !== 6 && clean.length !== 3) return false;
  const full = clean.length === 3 ? clean.split("").map((c) => c + c).join("") : clean;
  const r = parseInt(full.slice(0, 2), 16);
  const g = parseInt(full.slice(2, 4), 16);
  const b = parseInt(full.slice(4, 6), 16);
  const lum = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  return lum > 0.62;
}

function cardPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  shape: CardShape,
  radius = 14,
  cut = 18,
) {
  ctx.beginPath();
  if (shape === "sharp") {
    ctx.rect(x, y, w, h);
    return;
  }
  if (shape === "chamfer") {
    const c = Math.min(cut, w * 0.25, h * 0.42);
    ctx.moveTo(x, y);
    ctx.lineTo(x + w, y);
    ctx.lineTo(x + w, y + h - c);
    ctx.lineTo(x + w - c, y + h);
    ctx.lineTo(x, y + h);
    ctx.closePath();
    return;
  }
  const r = Math.min(radius, w / 2, h / 2);
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function truncateText(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string {
  if (maxWidth <= 10) return "";
  if (ctx.measureText(text).width <= maxWidth) return text;
  let s = text;
  while (s.length > 1 && ctx.measureText(`${s}…`).width > maxWidth) {
    s = s.slice(0, -1);
  }
  return `${s}…`;
}

function applyCase(text: string, uppercase: boolean): string {
  return uppercase ? text.toUpperCase() : text;
}

function drawCoverImage(
  ctx: CanvasRenderingContext2D,
  img: HTMLImageElement,
  x: number,
  y: number,
  w: number,
  h: number,
) {
  const iw = img.naturalWidth || img.width;
  const ih = img.naturalHeight || img.height;
  if (!iw || !ih) return;
  const scale = Math.max(w / iw, h / ih);
  const sw = w / scale;
  const sh = h / scale;
  const sx = (iw - sw) / 2;
  // Bias vertical crop slightly toward top for artist portraits
  const sy = Math.max(0, (ih - sh) * 0.22);
  ctx.drawImage(img, sx, sy, sw, sh, x, y, w, h);
}

function drawBackground(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  config: SocialDesignConfig,
) {
  const { bg1, bg2, accent, accent2 } = config.colors;

  if (config.bgPattern === "solid") {
    ctx.fillStyle = bg1;
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = accent;
    ctx.fillRect(0, 0, w, 6);
    return;
  }

  if (config.bgPattern === "stripes") {
    // MotoGP-inspired diagonal graphic stripes
    ctx.fillStyle = bg1;
    ctx.fillRect(0, 0, w, h);

    ctx.save();
    ctx.fillStyle = bg2;
    const stripeCount = 6;
    const bandH = h / 8.5;
    for (let i = -1; i < stripeCount; i++) {
      const y0 = i * (h / 4.2) + 40;
      ctx.beginPath();
      ctx.moveTo(0, y0);
      ctx.lineTo(w, y0 - w * 0.16);
      ctx.lineTo(w, y0 - w * 0.16 + bandH);
      ctx.lineTo(0, y0 + bandH);
      ctx.closePath();
      ctx.fill();
    }
    // Subtle corner diagonal accent slash
    ctx.fillStyle = hexToRgba(accent, 0.08);
    ctx.beginPath();
    ctx.moveTo(w * 0.65, 0);
    ctx.lineTo(w, 0);
    ctx.lineTo(w, h * 0.24);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
    return;
  }

  // Gradient base (used by "gradient" and "grid")
  const grad = ctx.createLinearGradient(0, 0, w, h);
  grad.addColorStop(0, bg1);
  grad.addColorStop(1, bg2);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);

  // Subtle radial glow
  const glow = ctx.createRadialGradient(w * 0.84, h * 0.1, 20, w * 0.84, h * 0.1, w * 0.72);
  glow.addColorStop(0, hexToRgba(accent, isColorLight(bg1) ? 0.14 : 0.18));
  glow.addColorStop(1, "rgba(0,0,0,0)");
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, w, h);

  if (config.bgPattern === "grid") {
    ctx.save();
    const step = 44;
    ctx.strokeStyle = hexToRgba(isColorLight(bg1) ? "#000000" : "#ffffff", 0.055);
    ctx.lineWidth = 1;
    for (let gx = 0; gx <= w; gx += step) {
      ctx.beginPath();
      ctx.moveTo(gx, 0);
      ctx.lineTo(gx, h);
      ctx.stroke();
    }
    for (let gy = 0; gy <= h; gy += step) {
      ctx.beginPath();
      ctx.moveTo(0, gy);
      ctx.lineTo(w, gy);
      ctx.stroke();
    }
    // Secondary glow bottom-left
    const glow2 = ctx.createRadialGradient(w * 0.12, h * 0.88, 20, w * 0.12, h * 0.88, w * 0.55);
    glow2.addColorStop(0, hexToRgba(accent2, 0.16));
    glow2.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = glow2;
    ctx.fillRect(0, 0, w, h);
    ctx.restore();
  }
}

const SIZE_MULT: Record<WidgetSize, number> = {
  sm: 0.78,
  md: 1.0,
  lg: 1.32,
};

type GridRow = {
  widgets: WidgetConfig[];
  fixedH: number | null;
  weight: number;
};

function packWidgetRows(widgets: WidgetConfig[], aspect: SocialDesignConfig["aspect"]): GridRow[] {
  const enabled = widgets.filter((w) => w.enabled);
  const rows: GridRow[] = [];
  let i = 0;

  while (i < enabled.length) {
    const cur = enabled[i];
    if (cur.colSpan === 1 && i + 1 < enabled.length && enabled[i + 1].colSpan === 1) {
      const next = enabled[i + 1];
      rows.push({
        widgets: [cur, next],
        fixedH: null,
        weight: Math.max(widgetWeight(cur, aspect), widgetWeight(next, aspect)),
      });
      i += 2;
    } else {
      const fixedH = widgetFixedHeight(cur, aspect);
      rows.push({
        widgets: [cur],
        fixedH,
        weight: fixedH === null ? widgetWeight(cur, aspect) : 0,
      });
      i += 1;
    }
  }
  return rows;
}

function widgetFixedHeight(w: WidgetConfig, aspect: SocialDesignConfig["aspect"]): number | null {
  const mult = SIZE_MULT[w.size];
  if (w.type === "header") {
    const base = aspect === "16:9" ? 118 : aspect === "9:16" ? 176 : 154;
    return Math.round(base * mult);
  }
  if (w.type === "footer") {
    return Math.round(40 * (w.size === "lg" ? 1.25 : 1));
  }
  return null;
}

function widgetWeight(w: WidgetConfig, aspect: SocialDesignConfig["aspect"]): number {
  const mult = SIZE_MULT[w.size];
  switch (w.type) {
    case "podium":
      return (aspect === "16:9" ? 3.2 : 3.65) * mult;
    case "rankings": {
      const start = Math.max(1, w.rankStart ?? 1);
      const end = Math.max(start, w.rankEnd ?? 10);
      const count = end - start + 1;
      const cols = w.columns ?? 1;
      const rows = Math.ceil(count / cols);
      return Math.max(2.2, rows * 0.62) * mult;
    }
    case "champion":
      return 3.0 * mult;
    case "kpi":
      return 1.25 * mult;
    case "climbers":
    case "new_entries":
      return 2.35 * mult;
    default:
      return 1.5 * mult;
  }
}

export function renderSocialCanvas({
  canvas,
  config,
  mode,
  title,
  subtitle,
  footer,
  items,
  podiumImages,
}: RenderSocialParams) {
  const { w, h } = ASPECT_DIM[config.aspect];
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d");
  if (!ctx) return;

  const fonts = FONT_PRESETS[config.fontPreset];
  const fs = config.fontScale;
  const c = config.colors;

  drawBackground(ctx, w, h, config);

  const padX = config.aspect === "16:9" ? 64 : 52;
  const padY = config.aspect === "9:16" ? 86 : config.aspect === "16:9" ? 40 : 48;
  const rowGap = config.aspect === "16:9" ? 16 : 20;
  const colGap = 20;
  const contentW = w - padX * 2;
  const contentH = h - padY * 2;

  const rows = packWidgetRows(config.widgets, config.aspect);
  if (rows.length === 0) {
    ctx.fillStyle = c.headerSubText;
    ctx.font = `700 ${Math.round(30 * fs)}px ${fonts.body}`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText("請至少開啟一個 Widget 區塊", w / 2, h / 2);
    return;
  }

  const totalGaps = Math.max(0, rows.length - 1) * rowGap;
  const fixedTotal = rows.reduce((sum, r) => sum + (r.fixedH ?? 0), 0);
  const weightTotal = rows.reduce((sum, r) => sum + r.weight, 0);
  const flexSpace = Math.max(120, contentH - totalGaps - fixedTotal);

  const climbers = [...items]
    .filter((i) => typeof i.delta === "number" && i.delta > 0)
    .sort((a, b) => (b.delta ?? 0) - (a.delta ?? 0) || a.rank - b.rank)
    .slice(0, 6);
  const newEntries = items.filter((i) => i.isNew).slice(0, 6);

  let curY = padY;

  for (const row of rows) {
    const rowH =
      row.fixedH !== null
        ? row.fixedH
        : weightTotal > 0
          ? (flexSpace * row.weight) / weightTotal
          : flexSpace;

    if (row.widgets.length === 1) {
      drawWidget(ctx, row.widgets[0], padX, curY, contentW, rowH, {
        config,
        fonts,
        fs,
        mode,
        title,
        subtitle,
        footer,
        items,
        climbers,
        newEntries,
        podiumImages,
      });
    } else {
      const halfW = (contentW - colGap) / 2;
      drawWidget(ctx, row.widgets[0], padX, curY, halfW, rowH, {
        config,
        fonts,
        fs,
        mode,
        title,
        subtitle,
        footer,
        items,
        climbers,
        newEntries,
        podiumImages,
      });
      drawWidget(ctx, row.widgets[1], padX + halfW + colGap, curY, halfW, rowH, {
        config,
        fonts,
        fs,
        mode,
        title,
        subtitle,
        footer,
        items,
        climbers,
        newEntries,
        podiumImages,
      });
    }

    curY += rowH + rowGap;
  }
}

type WidgetDrawCtx = {
  config: SocialDesignConfig;
  fonts: { display: string; body: string };
  fs: number;
  mode: "weekly" | "stats-songs" | "stats-artists";
  title: string;
  subtitle: string;
  footer: string;
  items: SocialItem[];
  climbers: SocialItem[];
  newEntries: SocialItem[];
  podiumImages: Record<1 | 2 | 3, HTMLImageElement | null>;
};

function drawWidget(
  ctx: CanvasRenderingContext2D,
  widget: WidgetConfig,
  x: number,
  y: number,
  w: number,
  h: number,
  d: WidgetDrawCtx,
) {
  switch (widget.type) {
    case "header":
      drawHeaderWidget(ctx, widget, x, y, w, h, d);
      break;
    case "podium":
      drawPodiumWidget(ctx, x, y, w, h, d);
      break;
    case "rankings":
      drawRankingsWidget(ctx, widget, x, y, w, h, d);
      break;
    case "champion":
      drawChampionWidget(ctx, x, y, w, h, d);
      break;
    case "kpi":
      drawKpiWidget(ctx, x, y, w, h, d);
      break;
    case "climbers":
      drawMoversListWidget(ctx, x, y, w, h, "🚀 本週升幅亮點", d.config.colors.up, d.climbers, "本週未有上升歌曲", d);
      break;
    case "new_entries":
      drawMoversListWidget(ctx, x, y, w, h, "✨ 本週新上榜", d.config.colors.newCol, d.newEntries, "本週未有新上榜歌曲", d);
      break;
    case "footer":
      drawFooterWidget(ctx, x, y, w, h, d);
      break;
  }
}

function drawHeaderWidget(
  ctx: CanvasRenderingContext2D,
  widget: WidgetConfig,
  x: number,
  y: number,
  w: number,
  h: number,
  d: WidgetDrawCtx,
) {
  const { config, fonts, fs, title, subtitle } = d;
  const c = config.colors;
  const centered = (widget.align ?? "center") === "center";
  const badgeText = applyCase(config.brandBadge || "CM會員共和榜", config.uppercaseLatin);
  const mainText = applyCase(title || "TOP 10", config.uppercaseLatin);

  ctx.save();
  ctx.textBaseline = "middle";

  // Top brand badge
  const badgeFont = Math.round(Math.min(20, Math.max(14, h * 0.13)) * fs);
  ctx.font = `800 ${badgeFont}px ${fonts.display}`;
  const badgeW = Math.min(w * 0.7, ctx.measureText(badgeText).width + 36);
  const badgeH = Math.round(badgeFont * 1.65);
  const bx = centered ? x + (w - badgeW) / 2 : x;
  const by = y + 2;

  cardPath(ctx, bx, by, badgeW, badgeH, config.cardShape === "sharp" ? "sharp" : config.cardShape, 999, 10);
  ctx.fillStyle = c.accent;
  ctx.fill();

  ctx.fillStyle = c.accentText;
  ctx.textAlign = "center";
  ctx.fillText(truncateText(ctx, badgeText, badgeW - 18), bx + badgeW / 2, by + badgeH / 2 + 1);

  // Main giant display title
  const titleSize = Math.round(Math.min(64, Math.max(30, h * 0.36)) * fs);
  ctx.font = `900 ${titleSize}px ${fonts.display}`;
  ctx.fillStyle = c.headerText;
  ctx.textAlign = centered ? "center" : "left";
  const tx = centered ? x + w / 2 : x;
  const ty = by + badgeH + Math.max(26, h * 0.27);
  ctx.fillText(truncateText(ctx, mainText, w), tx, ty);

  // Subtitle + accent bar
  if (subtitle.trim()) {
    const subSize = Math.round(Math.min(24, Math.max(15, h * 0.145)) * fs);
    ctx.font = `600 ${subSize}px ${fonts.body}`;
    ctx.fillStyle = c.headerSubText;
    const sy = Math.min(y + h - 14, ty + titleSize * 0.56 + 10);
    ctx.fillText(truncateText(ctx, subtitle, w), tx, sy);
  } else {
    ctx.fillStyle = c.accent;
    const barW = 72;
    ctx.fillRect(centered ? x + (w - barW) / 2 : x, y + h - 8, barW, 4);
  }
  ctx.restore();
}

function drawPodiumWidget(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  d: WidgetDrawCtx,
) {
  const { config, fonts, fs, items, podiumImages, mode } = d;
  const c = config.colors;
  const top3 = [items[0], items[1], items[2]];

  if (!items[0]) {
    ctx.fillStyle = c.headerSubText;
    ctx.font = `700 ${Math.round(24 * fs)}px ${fonts.body}`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText("暫無三甲資料", x + w / 2, y + h / 2);
    return;
  }

  // Stepped 2 - 1 - 3 layout like MotoGP photo-1.jpg
  const gap = 14;
  const cardW = (w - gap * 2) / 3;
  const slots: { rank: 1 | 2 | 3; item?: SocialItem; col: number; topOffset: number; gradA: string; gradB: string; pillBg: string }[] = [
    {
      rank: 2,
      item: top3[1],
      col: 0,
      topOffset: Math.round(h * 0.085),
      gradA: "#475569",
      gradB: "#1e293b",
      pillBg: "#60a5fa",
    },
    {
      rank: 1,
      item: top3[0],
      col: 1,
      topOffset: 0,
      gradA: c.accent,
      gradB: "#1e1b4b",
      pillBg: c.accent,
    },
    {
      rank: 3,
      item: top3[2],
      col: 2,
      topOffset: Math.round(h * 0.135),
      gradA: c.accent2,
      gradB: "#0f172a",
      pillBg: c.accent2,
    },
  ];

  for (const slot of slots) {
    const item = slot.item;
    const cx = x + slot.col * (cardW + gap);
    const cy = y + slot.topOffset;
    const ch = h - slot.topOffset;
    if (!item || ch < 80) continue;

    ctx.save();
    cardPath(ctx, cx, cy, cardW, ch, config.cardShape, 18, 26);
    ctx.clip();

    // Upper visual stage
    const captionH = Math.max(92, Math.min(138, ch * 0.34));
    const stageH = ch - captionH;

    const img = podiumImages[slot.rank];
    if (img) {
      drawCoverImage(ctx, img, cx, cy, cardW, stageH + 24);
    } else {
      const g = ctx.createLinearGradient(cx, cy, cx + cardW, cy + stageH);
      g.addColorStop(0, slot.gradA);
      g.addColorStop(1, slot.gradB);
      ctx.fillStyle = g;
      ctx.fillRect(cx, cy, cardW, stageH + 24);

      // Subtle diagonal speed sheen
      ctx.fillStyle = "rgba(255,255,255,0.08)";
      ctx.beginPath();
      ctx.moveTo(cx + cardW * 0.35, cy);
      ctx.lineTo(cx + cardW * 0.72, cy);
      ctx.lineTo(cx + cardW * 0.25, cy + stageH);
      ctx.lineTo(cx - cardW * 0.05, cy + stageH);
      ctx.closePath();
      ctx.fill();

      // Stylized vinyl/disc emblem + artist initial
      const discR = Math.min(cardW * 0.28, stageH * 0.34);
      const dcx = cx + cardW * 0.56;
      const dcy = cy + stageH * 0.5;
      ctx.beginPath();
      ctx.arc(dcx, dcy, discR, 0, Math.PI * 2);
      ctx.fillStyle = "rgba(0,0,0,0.28)";
      ctx.fill();
      ctx.lineWidth = 2;
      ctx.strokeStyle = "rgba(255,255,255,0.24)";
      ctx.stroke();

      ctx.beginPath();
      ctx.arc(dcx, dcy, discR * 0.62, 0, Math.PI * 2);
      ctx.strokeStyle = "rgba(255,255,255,0.14)";
      ctx.stroke();

      const rawName = (item.artist || item.title).trim();
      const isShortCjk = rawName.length <= 4 && /[\u4e00-\u9fff]/.test(rawName);
      const emblemText = isShortCjk
        ? rawName
        : rawName
            .split(/\s+/)
            .map((part) => part[0] ?? "")
            .join("")
            .slice(0, 3)
            .toUpperCase() || rawName.slice(0, 2).toUpperCase();
      const emblemScale = emblemText.length >= 4 ? 0.36 : emblemText.length === 3 ? 0.44 : 0.62;
      ctx.fillStyle = "rgba(255,255,255,0.92)";
      ctx.font = `900 ${Math.round(discR * emblemScale)}px ${isShortCjk ? fonts.body : fonts.display}`;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(emblemText, dcx, dcy + 2);
    }

    // Giant watermark rank number in upper-left (signature MotoGP detail)
    ctx.fillStyle = "rgba(255,255,255,0.24)";
    ctx.font = `900 ${Math.round(Math.min(cardW * 0.52, stageH * 0.64))}px ${fonts.display}`;
    ctx.textAlign = "left";
    ctx.textBaseline = "top";
    ctx.fillText(String(slot.rank), cx + 10, cy + 4);

    // Top-right crown/chart badge
    const topTag = slot.rank === 1 ? "NO.1" : slot.rank === 2 ? "NO.2" : "NO.3";
    ctx.fillStyle = "rgba(0,0,0,0.45)";
    ctx.fillRect(cx + cardW - 76, cy + 12, 64, 24);
    ctx.fillStyle = "#ffffff";
    ctx.font = `800 13px ${fonts.display}`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(topTag, cx + cardW - 44, cy + 25);

    // Bottom scrim blending stage into dark caption box
    const scrim = ctx.createLinearGradient(cx, cy + stageH - 54, cx, cy + stageH + 6);
    scrim.addColorStop(0, "rgba(0,0,0,0)");
    scrim.addColorStop(1, c.cardBg);
    ctx.fillStyle = scrim;
    ctx.fillRect(cx, cy + stageH - 54, cardW, 60);

    // Caption plate
    ctx.fillStyle = c.cardBg;
    ctx.fillRect(cx, cy + stageH, cardW, captionH + 4);

    // Metric row right above title (colored badge left + huge PTS right — exact MotoGP visual anchor!)
    const metricY = cy + stageH - 6;
    const mv = movementInfo(item);
    const plateText =
      config.showMovement && mode === "weekly"
        ? mv.text
        : item.champions > 0
          ? `${item.champions}冠`
          : `${item.chartCount}榜`;
    const plateColor =
      config.showMovement && mode === "weekly"
        ? mv.kind === "up"
          ? c.up
          : mv.kind === "down"
            ? c.down
            : mv.kind === "new"
              ? c.newCol
              : slot.pillBg
        : slot.pillBg;

    const plateW = Math.min(82, cardW * 0.34);
    const plateH = 30;
    ctx.fillStyle = plateColor;
    ctx.fillRect(cx + 14, metricY - plateH / 2, plateW, plateH);
    ctx.fillStyle = isColorLight(plateColor) ? "#0b0d12" : "#ffffff";
    ctx.font = `900 ${Math.round(16 * fs)}px ${fonts.display}`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(truncateText(ctx, plateText, plateW - 8), cx + 14 + plateW / 2, metricY + 1);

    if (config.showPoints) {
      const ptsStr = fmtPts(item.points);
      const unitStr = config.pointsUnit;
      ctx.textAlign = "right";
      ctx.textBaseline = "alphabetic";
      ctx.fillStyle = c.cardSubText;
      const unitSize = Math.round(14 * fs);
      ctx.font = `800 ${unitSize}px ${fonts.display}`;
      const unitW = ctx.measureText(unitStr).width;
      ctx.fillText(unitStr, cx + cardW - 14, metricY + 10);

      ctx.fillStyle = slot.rank === 1 ? c.accent : c.cardText;
      const ptsSize = Math.round(Math.min(38, cardW * 0.135) * fs);
      ctx.font = `900 ${ptsSize}px ${fonts.display}`;
      ctx.fillText(ptsStr, cx + cardW - 18 - unitW, metricY + 11);
    }

    // Song title & Artist inside caption box
    const textMaxW = cardW - 28;
    ctx.textAlign = "left";
    ctx.textBaseline = "middle";

    const artistSize = Math.round(Math.min(20, Math.max(14, captionH * 0.17)) * fs);
    ctx.fillStyle = c.cardSubText;
    ctx.font = `600 ${artistSize}px ${fonts.body}`;
    ctx.fillText(
      truncateText(ctx, applyCase(item.artist, config.uppercaseLatin), textMaxW),
      cx + 14,
      cy + stageH + captionH * 0.34,
    );

    const titleSize = Math.round(Math.min(26, Math.max(17, captionH * 0.24)) * fs);
    ctx.fillStyle = c.cardText;
    ctx.font = `900 ${titleSize}px ${fonts.body}`;
    ctx.fillText(
      truncateText(ctx, applyCase(item.title, config.uppercaseLatin), textMaxW),
      cx + 14,
      cy + stageH + captionH * 0.68,
    );

    ctx.restore();

    // Subtle border stroke
    ctx.save();
    cardPath(ctx, cx, cy, cardW, ch, config.cardShape, 18, 26);
    ctx.lineWidth = slot.rank === 1 ? 2.5 : 1.2;
    ctx.strokeStyle = slot.rank === 1 ? c.accent : hexToRgba(c.cardBorder, 0.7);
    ctx.stroke();
    ctx.restore();
  }
}

function drawRankingsWidget(
  ctx: CanvasRenderingContext2D,
  widget: WidgetConfig,
  x: number,
  y: number,
  w: number,
  h: number,
  d: WidgetDrawCtx,
) {
  const { config, fonts, fs, items, mode } = d;
  const c = config.colors;
  const start = Math.max(1, widget.rankStart ?? 1);
  const end = Math.max(start, widget.rankEnd ?? 10);
  const list = items.slice(start - 1, end);

  if (list.length === 0) {
    ctx.fillStyle = c.headerSubText;
    ctx.font = `700 ${Math.round(22 * fs)}px ${fonts.body}`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText("此名次區間暫無歌曲資料", x + w / 2, y + h / 2);
    return;
  }

  const cols = widget.columns === 2 && w >= 680 ? 2 : 1;
  const rowsPerCol = Math.ceil(list.length / cols);
  const rowStyle = widget.rowStyle ?? "moto";
  const gapY = rowStyle === "moto" ? 6 : 8;
  const gapX = 16;
  const colW = (w - (cols - 1) * gapX) / cols;
  const rowH = Math.max(24, (h - gapY * Math.max(0, rowsPerCol - 1)) / rowsPerCol);
  const narrowCol = colW < 520;
  const maxPts = Math.max(...items.map((r) => r.points), 1);

  list.forEach((item, idx) => {
    const col = Math.floor(idx / rowsPerCol);
    const rowIdx = idx % rowsPerCol;
    const rx = x + col * (colW + gapX);
    const ry = y + rowIdx * (rowH + gapY);
    const isChamp = item.rank === 1;

    ctx.save();
    if (rowStyle === "minimal") {
      ctx.fillStyle = hexToRgba(c.cardBorder, 0.5);
      ctx.fillRect(rx, ry + rowH - 1, colW, 1.5);
    } else {
      cardPath(
        ctx,
        rx,
        ry,
        colW,
        rowH,
        config.cardShape,
        rowStyle === "moto" ? 8 : 14,
        rowStyle === "moto" ? Math.min(16, rowH * 0.34) : 14,
      );
      ctx.fillStyle = isChamp && rowStyle === "card" ? hexToRgba(c.accent, 0.2) : c.cardBg;
      ctx.fill();
      if (rowStyle === "card" || isChamp) {
        ctx.lineWidth = isChamp ? 2 : 1;
        ctx.strokeStyle = isChamp ? c.accent : hexToRgba(c.cardBorder, 0.8);
        ctx.stroke();
      }
    }

    const primaryTxt = rowStyle === "minimal" ? c.headerText : c.cardText;
    const subTxt = rowStyle === "minimal" ? c.headerSubText : c.cardSubText;

    // 1. Rank Number
    const rankW = Math.min(64, Math.max(38, rowH * 0.88));
    const rankFont = Math.round(Math.min(34, Math.max(18, rowH * 0.48)) * fs);
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";

    if (rowStyle === "card") {
      const bSize = Math.min(narrowCol ? 40 : 46, rowH * 0.68);
      const bx = rx + 12;
      const by = ry + (rowH - bSize) / 2;
      cardPath(ctx, bx, by, bSize, bSize, config.cardShape, 10, 8);
      ctx.fillStyle = isChamp ? c.accent : hexToRgba(c.cardText, 0.1);
      ctx.fill();
      ctx.fillStyle = isChamp ? c.accentText : primaryTxt;
      ctx.font = `900 ${Math.round(bSize * 0.52 * fs)}px ${fonts.display}`;
      ctx.fillText(String(item.rank), bx + bSize / 2, by + bSize / 2 + 1);
    } else {
      ctx.fillStyle = isChamp ? c.accent : primaryTxt;
      ctx.font = `900 ${rankFont}px ${fonts.display}`;
      ctx.fillText(String(item.rank), rx + rankW * 0.54, ry + rowH / 2 + 1);
    }

    let cursorX = rx + (rowStyle === "card" ? Math.min(narrowCol ? 40 : 46, rowH * 0.68) + 22 : rankW + 6);

    // 2. Movement / Status color plate (MotoGP number plate style!)
    if (config.showMovement && mode === "weekly") {
      const mv = movementInfo(item);
      const pw = narrowCol ? 48 : Math.min(72, Math.max(54, rowH * 1.05));
      const ph = Math.min(narrowCol ? 26 : 32, Math.max(20, rowH * 0.52));
      const py = ry + (rowH - ph) / 2;

      const bgPlate =
        mv.kind === "up"
          ? c.up
          : mv.kind === "down"
            ? c.down
            : mv.kind === "new"
              ? c.newCol
              : mv.kind === "re"
                ? c.accent
                : hexToRgba(subTxt, 0.25);

      if (rowStyle === "moto") {
        ctx.fillStyle = bgPlate;
        ctx.fillRect(cursorX, py, pw, ph);
        ctx.fillStyle = mv.kind === "same" ? primaryTxt : isColorLight(bgPlate) ? "#0b0d12" : "#ffffff";
      } else {
        cardPath(ctx, cursorX, py, pw, ph, config.cardShape, 8, 6);
        ctx.fillStyle = hexToRgba(bgPlate, 0.22);
        ctx.fill();
        ctx.fillStyle = mv.kind === "same" ? subTxt : bgPlate;
      }
      ctx.font = `900 ${Math.round(Math.min(narrowCol ? 14 : 18, ph * 0.58) * fs)}px ${fonts.display}`;
      ctx.textAlign = "center";
      ctx.fillText(mv.text, cursorX + pw / 2, py + ph / 2 + 1);
      cursorX += pw + (narrowCol ? 10 : 14);
    }

    // 3. Right reserve (points + optional meta)
    const rightReserve = config.showPoints ? (narrowCol ? 96 : 158) : 20;
    const metaReserve = config.showMeta && rowStyle === "moto" && !narrowCol ? 92 : 0;
    const textMaxW = Math.max(60, rx + colW - rightReserve - metaReserve - cursorX - 8);

    // 4. Title & Artist
    ctx.textAlign = "left";
    const compactSingleLine = rowH < 50;
    const titleFont = Math.round(Math.min(28, Math.max(15, rowH * (compactSingleLine ? 0.42 : 0.34))) * fs);
    const subFont = Math.round(Math.min(19, Math.max(13, rowH * 0.24)) * fs);

    if (compactSingleLine) {
      const combined = `${applyCase(item.title, config.uppercaseLatin)} · ${applyCase(item.artist, config.uppercaseLatin)}`;
      ctx.fillStyle = primaryTxt;
      ctx.font = `800 ${titleFont}px ${fonts.body}`;
      ctx.fillText(truncateText(ctx, combined, textMaxW), cursorX, ry + rowH / 2 + 1);
    } else {
      ctx.fillStyle = primaryTxt;
      ctx.font = `800 ${titleFont}px ${fonts.body}`;
      ctx.fillText(
        truncateText(ctx, applyCase(item.title, config.uppercaseLatin), textMaxW),
        cursorX,
        ry + rowH * 0.35,
      );

      const artistLine = `${applyCase(item.artist, config.uppercaseLatin)}${
        item.collaborators ? ` feat. ${item.collaborators}` : ""
      }${config.showMeta && rowStyle !== "moto" && !narrowCol ? ` · ${item.chartCount}榜${item.champions > 0 ? ` / ${item.champions}冠` : ""}` : ""}`;
      ctx.fillStyle = subTxt;
      ctx.font = `600 ${subFont}px ${fonts.body}`;
      ctx.fillText(truncateText(ctx, artistLine, textMaxW), cursorX, ry + rowH * 0.72);
    }

    // Moto-style subtle right team/chart-count tag
    if (metaReserve > 0) {
      const tagStr = `${item.chartCount}榜${item.champions > 0 ? `·${item.champions}冠` : ""}`;
      ctx.textAlign = "right";
      ctx.fillStyle = subTxt;
      ctx.font = `700 ${Math.round(15 * fs)}px ${fonts.body}`;
      ctx.fillText(tagStr, rx + colW - rightReserve + 6, ry + rowH / 2 + 1);
    }

    // 5. Points (+ mini bar for card mode)
    if (config.showPoints) {
      const ptsStr = fmtPts(item.points);
      const unitStr = config.pointsUnit;
      const rightEdge = rx + colW - (config.cardShape === "chamfer" ? 22 : 16);

      if (rowStyle === "card" && rowH >= 56) {
        ctx.textAlign = "right";
        ctx.fillStyle = isChamp ? c.accent : primaryTxt;
        ctx.font = `900 ${Math.round(Math.min(28, rowH * 0.35) * fs)}px ${fonts.display}`;
        ctx.fillText(`${ptsStr}${unitStr}`, rightEdge, ry + rowH * 0.38);

        const barW = Math.min(104, rightReserve - 36);
        const barH = 6;
        const barX = rightEdge - barW;
        const barY = ry + rowH * 0.72 - barH / 2;
        ctx.fillStyle = hexToRgba(primaryTxt, 0.14);
        ctx.fillRect(barX, barY, barW, barH);
        ctx.fillStyle = isChamp ? c.accent : c.accent2;
        ctx.fillRect(barX, barY, Math.max(8, barW * (item.points / maxPts)), barH);
      } else {
        ctx.textAlign = "right";
        ctx.textBaseline = "alphabetic";
        const uSize = Math.round(Math.min(15, rowH * 0.24) * fs);
        ctx.font = `800 ${uSize}px ${fonts.display}`;
        ctx.fillStyle = subTxt;
        const uW = ctx.measureText(unitStr).width;
        const baseY = ry + rowH * 0.64;
        ctx.fillText(unitStr, rightEdge, baseY);

        const pSize = Math.round(Math.min(34, Math.max(20, rowH * 0.48)) * fs);
        ctx.font = `900 ${pSize}px ${fonts.display}`;
        ctx.fillStyle = isChamp ? c.accent : primaryTxt;
        ctx.fillText(ptsStr, rightEdge - uW - 5, baseY + 1);
      }
    }

    ctx.restore();
  });
}

function drawChampionWidget(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  d: WidgetDrawCtx,
) {
  const { config, fonts, fs, items, podiumImages } = d;
  const c = config.colors;
  const champ = items[0];
  if (!champ) return;

  ctx.save();
  cardPath(ctx, x, y, w, h, config.cardShape, 20, 26);
  ctx.clip();

  ctx.fillStyle = c.cardBg;
  ctx.fillRect(x, y, w, h);

  // Subtle accent gradient wash
  const g = ctx.createLinearGradient(x, y, x + w, y + h);
  g.addColorStop(0, hexToRgba(c.accent, 0.24));
  g.addColorStop(1, "rgba(0,0,0,0)");
  ctx.fillStyle = g;
  ctx.fillRect(x, y, w, h);

  const img = podiumImages[1];
  const hasPhoto = Boolean(img && w >= 520);
  const photoW = hasPhoto ? Math.min(w * 0.34, h * 0.95) : 0;
  if (img && hasPhoto) {
    drawCoverImage(ctx, img, x + w - photoW, y, photoW, h);
    const fade = ctx.createLinearGradient(x + w - photoW, y, x + w - photoW + 70, y);
    fade.addColorStop(0, c.cardBg);
    fade.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = fade;
    ctx.fillRect(x + w - photoW, y, 70, h);
  }

  const pad = Math.min(32, w * 0.055);
  const textW = w - pad * 2 - (hasPhoto ? photoW - 10 : 0);

  ctx.textAlign = "left";
  ctx.textBaseline = "middle";

  // Badge
  ctx.fillStyle = c.accent;
  ctx.font = `900 ${Math.round(Math.min(22, h * 0.1) * fs)}px ${fonts.display}`;
  ctx.fillText("👑  NO.1 CHAMPION", x + pad, y + pad + 8);

  // Title
  const tSize = Math.round(Math.min(58, Math.max(28, h * 0.22)) * fs);
  ctx.fillStyle = c.cardText;
  ctx.font = `900 ${tSize}px ${fonts.body}`;
  ctx.fillText(truncateText(ctx, applyCase(champ.title, config.uppercaseLatin), textW), x + pad, y + h * 0.44);

  // Artist
  const aSize = Math.round(Math.min(28, Math.max(18, h * 0.115)) * fs);
  ctx.fillStyle = c.cardSubText;
  ctx.font = `700 ${aSize}px ${fonts.body}`;
  const artistStr = `${champ.artist}${champ.collaborators ? ` feat. ${champ.collaborators}` : ""}`;
  ctx.fillText(truncateText(ctx, applyCase(artistStr, config.uppercaseLatin), textW), x + pad, y + h * 0.65);

  // Bottom stat line
  const stats = [
    config.showPoints ? `${fmtPts(champ.points)} ${config.pointsUnit}` : null,
    `${champ.chartCount} 榜上榜`,
    champ.champions > 0 ? `${champ.champions} 榜冠軍` : null,
    `第 ${champ.weeksOnChart} 週`,
  ]
    .filter(Boolean)
    .join("  ·  ");
  ctx.fillStyle = c.accent;
  ctx.font = `800 ${Math.round(Math.min(21, Math.max(14, h * 0.085)) * fs)}px ${fonts.display}`;
  ctx.fillText(truncateText(ctx, stats, textW), x + pad, y + h - pad);

  ctx.restore();

  ctx.save();
  cardPath(ctx, x, y, w, h, config.cardShape, 20, 26);
  ctx.lineWidth = 2.2;
  ctx.strokeStyle = c.accent;
  ctx.stroke();
  ctx.restore();
}

function drawKpiWidget(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  d: WidgetDrawCtx,
) {
  const { config, fonts, fs, items, climbers, newEntries } = d;
  const c = config.colors;
  const champ = items[0];
  const topClimber = climbers[0];

  const stats = [
    { k: "冠軍總分", v: champ ? `${fmtPts(champ.points)} ${config.pointsUnit}` : "—", col: c.accent },
    { k: "上榜歌曲", v: `${items.length} 首`, col: c.cardText },
    { k: "本週新上榜", v: `${newEntries.length} 首`, col: c.newCol },
    {
      k: "最大升幅",
      v: topClimber?.delta ? `▲ +${topClimber.delta}` : "—",
      col: c.up,
    },
  ];

  // 2x2 grid when half-width (narrow), 4x1 row when full-width
  const twoByTwo = w < 620 || h > 165;
  const cols = twoByTwo ? 2 : 4;
  const rows = twoByTwo ? 2 : 1;
  const gap = 12;
  const cellW = (w - (cols - 1) * gap) / cols;
  const cellH = (h - (rows - 1) * gap) / rows;

  stats.forEach((st, idx) => {
    const col = idx % cols;
    const row = Math.floor(idx / cols);
    const cx = x + col * (cellW + gap);
    const cy = y + row * (cellH + gap);

    ctx.save();
    cardPath(ctx, cx, cy, cellW, cellH, config.cardShape, 14, 14);
    ctx.fillStyle = c.cardBg;
    ctx.fill();
    ctx.lineWidth = 1;
    ctx.strokeStyle = hexToRgba(c.cardBorder, 0.8);
    ctx.stroke();

    ctx.textAlign = "left";
    ctx.textBaseline = "middle";
    ctx.fillStyle = c.cardSubText;
    ctx.font = `600 ${Math.round(Math.min(18, Math.max(13, cellH * 0.2)) * fs)}px ${fonts.body}`;
    ctx.fillText(st.k, cx + 16, cy + cellH * 0.3);

    ctx.fillStyle = st.col;
    ctx.font = `900 ${Math.round(Math.min(32, Math.max(20, cellH * 0.36)) * fs)}px ${fonts.display}`;
    ctx.fillText(truncateText(ctx, st.v, cellW - 28), cx + 16, cy + cellH * 0.68);
    ctx.restore();
  });
}

function drawMoversListWidget(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  heading: string,
  badgeColor: string,
  list: SocialItem[],
  emptyText: string,
  d: WidgetDrawCtx,
) {
  const { config, fonts, fs } = d;
  const c = config.colors;

  ctx.save();
  cardPath(ctx, x, y, w, h, config.cardShape, 18, 20);
  ctx.fillStyle = c.cardBg;
  ctx.fill();
  ctx.lineWidth = 1.2;
  ctx.strokeStyle = hexToRgba(c.cardBorder, 0.85);
  ctx.stroke();

  const pad = 20;
  ctx.textAlign = "left";
  ctx.textBaseline = "middle";
  ctx.fillStyle = badgeColor;
  ctx.font = `900 ${Math.round(Math.min(24, Math.max(17, h * 0.1)) * fs)}px ${fonts.body}`;
  ctx.fillText(heading, x + pad, y + pad + 6);

  if (list.length === 0) {
    ctx.fillStyle = c.cardSubText;
    ctx.font = `600 ${Math.round(18 * fs)}px ${fonts.body}`;
    ctx.fillText(emptyText, x + pad, y + h / 2 + 10);
    ctx.restore();
    return;
  }

  const headSpace = 50;
  const availH = h - headSpace - pad;
  const maxItems = Math.max(1, Math.min(list.length, Math.floor(availH / 46)));
  const shown = list.slice(0, maxItems);
  const gap = 8;
  const itemH = (availH - gap * Math.max(0, shown.length - 1)) / shown.length;

  shown.forEach((item, i) => {
    const iy = y + headSpace + i * (itemH + gap);
    cardPath(ctx, x + pad, iy, w - pad * 2, itemH, config.cardShape, 10, 10);
    ctx.fillStyle = hexToRgba(c.cardText, 0.06);
    ctx.fill();

    ctx.fillStyle = c.accent;
    ctx.font = `900 ${Math.round(Math.min(22, itemH * 0.42) * fs)}px ${fonts.display}`;
    ctx.textAlign = "left";
    ctx.fillText(`#${item.rank}`, x + pad + 12, iy + itemH / 2 + 1);

    const mv = movementInfo(item);
    const titleX = x + pad + 66;
    const titleMaxW = Math.max(50, w - pad * 2 - 148);
    ctx.fillStyle = c.cardText;
    ctx.font = `800 ${Math.round(Math.min(20, itemH * 0.35) * fs)}px ${fonts.body}`;
    ctx.fillText(truncateText(ctx, item.title, titleMaxW), titleX, iy + itemH * 0.35);

    ctx.fillStyle = c.cardSubText;
    ctx.font = `500 ${Math.round(Math.min(16, itemH * 0.27) * fs)}px ${fonts.body}`;
    ctx.fillText(truncateText(ctx, item.artist, titleMaxW), titleX, iy + itemH * 0.72);

    ctx.textAlign = "right";
    ctx.fillStyle = badgeColor;
    ctx.font = `900 ${Math.round(Math.min(20, itemH * 0.38) * fs)}px ${fonts.display}`;
    ctx.fillText(mv.text, x + w - pad - 12, iy + itemH / 2 + 1);
  });

  ctx.restore();
}

function drawFooterWidget(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  d: WidgetDrawCtx,
) {
  const { config, fonts, fs, footer } = d;
  const c = config.colors;
  const midY = y + h / 2;

  ctx.save();
  ctx.fillStyle = hexToRgba(c.headerSubText, 0.25);
  ctx.fillRect(x, y + 2, w, 1.5);

  ctx.textBaseline = "middle";
  ctx.textAlign = "left";
  ctx.fillStyle = c.headerSubText;
  ctx.font = `700 ${Math.round(18 * fs)}px ${fonts.body}`;
  ctx.fillText(truncateText(ctx, footer || "CM會員共和榜", w * 0.68), x, midY + 5);

  ctx.textAlign = "right";
  ctx.fillStyle = c.accent;
  ctx.font = `800 ${Math.round(17 * fs)}px ${fonts.display}`;
  ctx.fillText("頭 10 位計 12–3 分", x + w, midY + 5);
  ctx.restore();
}
