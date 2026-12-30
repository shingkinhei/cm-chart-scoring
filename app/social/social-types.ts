export type ArtistSocialCategory = "all" | "male" | "female" | "group" | "rookie";
export type RookieSubCategory = "all" | "male" | "female" | "group";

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
  artistType?: "male" | "female" | "group" | "mixed" | "unknown";
  debutYear?: number | null;
};

export type AspectKey = "4:5" | "9:16" | "1:1" | "16:9";
export type BgPattern = "stripes" | "gradient" | "grid" | "solid";
export type CardShape = "chamfer" | "rounded" | "sharp";
export type RowStyle = "moto" | "card" | "minimal";
export type PointsUnit = "分" | "PTS";
export type FontPresetKey = "moto" | "modern" | "editorial" | "rounded" | "poster";
export type WidgetSize = "sm" | "md" | "lg";

export type WidgetType =
  | "header"
  | "podium"
  | "rankings"
  | "champion"
  | "kpi"
  | "climbers"
  | "new_entries"
  | "footer";

export type WidgetConfig = {
  id: string;
  type: WidgetType;
  label: string;
  enabled: boolean;
  colSpan: 1 | 2;
  size: WidgetSize;
  // Optional widget-specific options
  align?: "center" | "left";
  rankStart?: number;
  rankEnd?: number;
  columns?: 1 | 2;
  rowStyle?: RowStyle;
};

export type SocialColors = {
  bg1: string;
  bg2: string;
  headerText: string;
  headerSubText: string;
  cardBg: string;
  cardBorder: string;
  cardText: string;
  cardSubText: string;
  accent: string;
  accent2: string;
  accentText: string;
  up: string;
  down: string;
  newCol: string;
};

export type SocialDesignConfig = {
  aspect: AspectKey;
  themeId: string;
  colors: SocialColors;
  bgPattern: BgPattern;
  cardShape: CardShape;
  fontPreset: FontPresetKey;
  fontScale: number;
  uppercaseLatin: boolean;
  pointsUnit: PointsUnit;
  brandBadge: string;
  showPoints: boolean;
  showMovement: boolean;
  showMeta: boolean;
  widgets: WidgetConfig[];
};

export const ASPECT_DIM: Record<AspectKey, { w: number; h: number; label: string }> = {
  "4:5": { w: 1080, h: 1350, label: "IG 貼文 4:5" },
  "9:16": { w: 1080, h: 1920, label: "IG Story 9:16" },
  "1:1": { w: 1080, h: 1080, label: "方形 1:1" },
  "16:9": { w: 1600, h: 900, label: "橫圖 / 論壇 16:9" },
};

export const FONT_PRESETS: Record<
  FontPresetKey,
  {
    label: string;
    desc: string;
    display: string;
    body: string;
  }
> = {
  moto: {
    label: "競速寬體",
    desc: "MotoGP 風 · 寬體數字＋俐落黑體",
    display: '"Orbitron", "Noto Sans TC", "PingFang TC", sans-serif',
    body: '"Noto Sans TC", "PingFang TC", "Microsoft JhengHei", sans-serif',
  },
  modern: {
    label: "現代黑體",
    desc: "乾淨俐落 · 適合日常每週榜單",
    display: '"Inter", "Noto Sans TC", "PingFang TC", sans-serif',
    body: '"Inter", "Noto Sans TC", "PingFang TC", "Microsoft JhengHei", sans-serif',
  },
  poster: {
    label: "銳利海報",
    desc: "硬朗科技感 · 鮮明立體標題",
    display: '"Chakra Petch", "Noto Sans TC", "PingFang TC", sans-serif',
    body: '"Chakra Petch", "Noto Sans TC", "PingFang TC", sans-serif',
  },
  editorial: {
    label: "雜誌明體",
    desc: "高雅音樂雜誌 · 適合季度／年度總結",
    display: '"Playfair Display", "Noto Serif TC", "Songti TC", serif',
    body: '"Noto Serif TC", "Songti TC", "PMingLiU", serif',
  },
  rounded: {
    label: "潮流圓體",
    desc: "親切圓潤 · 輕鬆社群互動風",
    display: '"Fredoka", "Zen Maru Gothic", "Noto Sans TC", sans-serif',
    body: '"Zen Maru Gothic", "Noto Sans TC", "PingFang TC", sans-serif',
  },
};

export const GOOGLE_FONTS_HREF =
  "https://fonts.googleapis.com/css2?family=Chakra+Petch:wght@600;700&family=Fredoka:wght@600;700&family=Inter:wght@600;700;900&family=Noto+Sans+TC:wght@500;700;900&family=Noto+Serif+TC:wght@600;700;900&family=Orbitron:wght@700;800;900&family=Playfair+Display:wght@700;900&family=Zen+Maru+Gothic:wght@500;700;900&display=swap";

export type ColorPreset = {
  id: string;
  label: string;
  bgPattern: BgPattern;
  cardShape: CardShape;
  colors: SocialColors;
};

export const COLOR_PRESETS: ColorPreset[] = [
  {
    id: "moto_light",
    label: "🏁 賽道銀白",
    bgPattern: "stripes",
    cardShape: "chamfer",
    colors: {
      bg1: "#f2f3f5",
      bg2: "#e1e4e9",
      headerText: "#0c0e12",
      headerSubText: "#4b5563",
      cardBg: "#0a0c10",
      cardBorder: "#262b36",
      cardText: "#ffffff",
      cardSubText: "#b6becd",
      accent: "#e10600",
      accent2: "#2563eb",
      accentText: "#ffffff",
      up: "#22c55e",
      down: "#f43f5e",
      newCol: "#38bdf8",
    },
  },
  {
    id: "gold_dark",
    label: "✨ 黑金廣播",
    bgPattern: "gradient",
    cardShape: "rounded",
    colors: {
      bg1: "#0b0e14",
      bg2: "#182032",
      headerText: "#f5f7fc",
      headerSubText: "#9aa4bc",
      cardBg: "#151c29",
      cardBorder: "#2a3448",
      cardText: "#f5f7fc",
      cardSubText: "#9aa4bc",
      accent: "#f2b84b",
      accent2: "#5cb8ff",
      accentText: "#121620",
      up: "#3cd089",
      down: "#f26b7a",
      newCol: "#5cb8ff",
    },
  },
  {
    id: "crimson_speed",
    label: "🔥 紅黑競速",
    bgPattern: "stripes",
    cardShape: "chamfer",
    colors: {
      bg1: "#111318",
      bg2: "#1c2028",
      headerText: "#ffffff",
      headerSubText: "#a1a8b8",
      cardBg: "#08090c",
      cardBorder: "#2f3542",
      cardText: "#ffffff",
      cardSubText: "#9ca3af",
      accent: "#ef4444",
      accent2: "#facc15",
      accentText: "#ffffff",
      up: "#4ade80",
      down: "#fb7185",
      newCol: "#38bdf8",
    },
  },
  {
    id: "midnight_neon",
    label: "🌌 霓虹電音",
    bgPattern: "grid",
    cardShape: "rounded",
    colors: {
      bg1: "#070b18",
      bg2: "#131b3a",
      headerText: "#f0f7ff",
      headerSubText: "#8fb3cf",
      cardBg: "#0e1730",
      cardBorder: "#243b6b",
      cardText: "#f0f7ff",
      cardSubText: "#93b4d4",
      accent: "#38bdf8",
      accent2: "#ec4899",
      accentText: "#06111e",
      up: "#34d399",
      down: "#fb7185",
      newCol: "#fbbf24",
    },
  },
  {
    id: "editorial_cream",
    label: "📰 雜誌暖紙",
    bgPattern: "solid",
    cardShape: "sharp",
    colors: {
      bg1: "#f6f2e8",
      bg2: "#e8e0cf",
      headerText: "#16181d",
      headerSubText: "#5f6573",
      cardBg: "#ffffff",
      cardBorder: "#d8cfbd",
      cardText: "#16181d",
      cardSubText: "#5d6678",
      accent: "#c97a0d",
      accent2: "#1d4ed8",
      accentText: "#ffffff",
      up: "#0f9458",
      down: "#d13c4f",
      newCol: "#0277bd",
    },
  },
  {
    id: "emerald_studio",
    label: "🌿 翡翠錄音室",
    bgPattern: "gradient",
    cardShape: "rounded",
    colors: {
      bg1: "#071612",
      bg2: "#102d24",
      headerText: "#ecfdf5",
      headerSubText: "#86b5a5",
      cardBg: "#0c221b",
      cardBorder: "#1f4c3d",
      cardText: "#ecfdf5",
      cardSubText: "#8cb8a8",
      accent: "#34d399",
      accent2: "#fbbf24",
      accentText: "#052017",
      up: "#4ade80",
      down: "#fb7185",
      newCol: "#38bdf8",
    },
  },
];

export type LayoutPreset = {
  id: string;
  label: string;
  desc: string;
  recommendedThemeId?: string;
  recommendedFont?: FontPresetKey;
  recommendedUnit?: PointsUnit;
  widgets: WidgetConfig[];
};

export const WIDGET_META: Record<WidgetType, { label: string; icon: string; supportsHalf: boolean }> = {
  header: { label: "標頭橫幅", icon: "🏷️", supportsHalf: false },
  podium: { label: "三甲頒獎台 (2-1-3)", icon: "🏆", supportsHalf: false },
  rankings: { label: "名次排行清單", icon: "📋", supportsHalf: true },
  champion: { label: "冠軍海報焦點", icon: "👑", supportsHalf: true },
  kpi: { label: "本週焦點數據", icon: "📊", supportsHalf: true },
  climbers: { label: "最大升幅亮點", icon: "🚀", supportsHalf: true },
  new_entries: { label: "本週新上榜", icon: "✨", supportsHalf: true },
  footer: { label: "底部簽名註腳", icon: "🔖", supportsHalf: false },
};

export const LAYOUT_PRESETS: LayoutPreset[] = [
  {
    id: "podium_moto",
    label: "🏁 頒獎台賽道 (MotoGP 風)",
    desc: "置中寬體大標 + 2-1-3 階梯頒獎台 + 高對比 #4–#10 黑條排行",
    recommendedThemeId: "moto_light",
    recommendedFont: "moto",
    recommendedUnit: "PTS",
    widgets: [
      { id: "w-header", type: "header", label: "標頭橫幅", enabled: true, colSpan: 2, size: "md", align: "center" },
      { id: "w-podium", type: "podium", label: "三甲頒獎台 (2-1-3)", enabled: true, colSpan: 2, size: "md" },
      {
        id: "w-rankings",
        type: "rankings",
        label: "名次排行清單",
        enabled: true,
        colSpan: 2,
        size: "lg",
        rankStart: 4,
        rankEnd: 10,
        columns: 1,
        rowStyle: "moto",
      },
      { id: "w-champion", type: "champion", label: "冠軍海報焦點", enabled: false, colSpan: 2, size: "md" },
      { id: "w-kpi", type: "kpi", label: "本週焦點數據", enabled: false, colSpan: 2, size: "sm" },
      { id: "w-climbers", type: "climbers", label: "最大升幅亮點", enabled: false, colSpan: 1, size: "sm" },
      { id: "w-new", type: "new_entries", label: "本週新上榜", enabled: false, colSpan: 1, size: "sm" },
      { id: "w-footer", type: "footer", label: "底部簽名註腳", enabled: true, colSpan: 2, size: "sm" },
    ],
  },
  {
    id: "bento_dashboard",
    label: "🧩 Bento 儀表板網格",
    desc: "標題 + 冠軍／數據雙格並排 + Top 10 清單 + 升幅／新上榜雙拼",
    recommendedThemeId: "gold_dark",
    recommendedFont: "modern",
    recommendedUnit: "分",
    widgets: [
      { id: "w-header", type: "header", label: "標頭橫幅", enabled: true, colSpan: 2, size: "sm", align: "left" },
      { id: "w-champion", type: "champion", label: "冠軍海報焦點", enabled: true, colSpan: 1, size: "md" },
      { id: "w-kpi", type: "kpi", label: "本週焦點數據", enabled: true, colSpan: 1, size: "md" },
      {
        id: "w-rankings",
        type: "rankings",
        label: "名次排行清單",
        enabled: true,
        colSpan: 2,
        size: "lg",
        rankStart: 1,
        rankEnd: 10,
        columns: 2,
        rowStyle: "card",
      },
      { id: "w-climbers", type: "climbers", label: "最大升幅亮點", enabled: true, colSpan: 1, size: "sm" },
      { id: "w-new", type: "new_entries", label: "本週新上榜", enabled: true, colSpan: 1, size: "sm" },
      { id: "w-podium", type: "podium", label: "三甲頒獎台 (2-1-3)", enabled: false, colSpan: 2, size: "md" },
      { id: "w-footer", type: "footer", label: "底部簽名註腳", enabled: true, colSpan: 2, size: "sm" },
    ],
  },
  {
    id: "classic_top10",
    label: "📋 經典 Top 10 榜單",
    desc: "左對齊標題 + 完整 #1–#10 排行卡片 + 頁尾",
    recommendedThemeId: "gold_dark",
    recommendedFont: "modern",
    recommendedUnit: "分",
    widgets: [
      { id: "w-header", type: "header", label: "標頭橫幅", enabled: true, colSpan: 2, size: "md", align: "left" },
      {
        id: "w-rankings",
        type: "rankings",
        label: "名次排行清單",
        enabled: true,
        colSpan: 2,
        size: "lg",
        rankStart: 1,
        rankEnd: 10,
        columns: 1,
        rowStyle: "card",
      },
      { id: "w-podium", type: "podium", label: "三甲頒獎台 (2-1-3)", enabled: false, colSpan: 2, size: "md" },
      { id: "w-champion", type: "champion", label: "冠軍海報焦點", enabled: false, colSpan: 2, size: "md" },
      { id: "w-kpi", type: "kpi", label: "本週焦點數據", enabled: false, colSpan: 2, size: "sm" },
      { id: "w-climbers", type: "climbers", label: "最大升幅亮點", enabled: false, colSpan: 1, size: "sm" },
      { id: "w-new", type: "new_entries", label: "本週新上榜", enabled: false, colSpan: 1, size: "sm" },
      { id: "w-footer", type: "footer", label: "底部簽名註腳", enabled: true, colSpan: 2, size: "sm" },
    ],
  },
  {
    id: "champion_poster",
    label: "👑 冠軍焦點海報",
    desc: "特大冠軍焦點卡 + 焦點數據 + #2–#5 緊隨名單",
    recommendedThemeId: "editorial_cream",
    recommendedFont: "editorial",
    recommendedUnit: "分",
    widgets: [
      { id: "w-header", type: "header", label: "標頭橫幅", enabled: true, colSpan: 2, size: "sm", align: "center" },
      { id: "w-champion", type: "champion", label: "冠軍海報焦點", enabled: true, colSpan: 2, size: "lg" },
      { id: "w-kpi", type: "kpi", label: "本週焦點數據", enabled: true, colSpan: 2, size: "sm" },
      {
        id: "w-rankings",
        type: "rankings",
        label: "名次排行清單",
        enabled: true,
        colSpan: 2,
        size: "md",
        rankStart: 2,
        rankEnd: 5,
        columns: 1,
        rowStyle: "card",
      },
      { id: "w-podium", type: "podium", label: "三甲頒獎台 (2-1-3)", enabled: false, colSpan: 2, size: "md" },
      { id: "w-climbers", type: "climbers", label: "最大升幅亮點", enabled: false, colSpan: 1, size: "sm" },
      { id: "w-new", type: "new_entries", label: "本週新上榜", enabled: false, colSpan: 1, size: "sm" },
      { id: "w-footer", type: "footer", label: "底部簽名註腳", enabled: true, colSpan: 2, size: "sm" },
    ],
  },
  {
    id: "movers_split",
    label: "🚀 走勢亮點雙拼",
    desc: "焦點數據 + 最大升幅與本週新上榜並排雙格",
    recommendedThemeId: "midnight_neon",
    recommendedFont: "poster",
    recommendedUnit: "分",
    widgets: [
      { id: "w-header", type: "header", label: "標頭橫幅", enabled: true, colSpan: 2, size: "sm", align: "left" },
      { id: "w-kpi", type: "kpi", label: "本週焦點數據", enabled: true, colSpan: 2, size: "sm" },
      { id: "w-climbers", type: "climbers", label: "最大升幅亮點", enabled: true, colSpan: 1, size: "lg" },
      { id: "w-new", type: "new_entries", label: "本週新上榜", enabled: true, colSpan: 1, size: "lg" },
      { id: "w-podium", type: "podium", label: "三甲頒獎台 (2-1-3)", enabled: false, colSpan: 2, size: "md" },
      {
        id: "w-rankings",
        type: "rankings",
        label: "名次排行清單",
        enabled: false,
        colSpan: 2,
        size: "md",
        rankStart: 1,
        rankEnd: 10,
        columns: 1,
        rowStyle: "card",
      },
      { id: "w-champion", type: "champion", label: "冠軍海報焦點", enabled: false, colSpan: 2, size: "md" },
      { id: "w-footer", type: "footer", label: "底部簽名註腳", enabled: true, colSpan: 2, size: "sm" },
    ],
  },
];

export function cloneWidgets(widgets: WidgetConfig[]): WidgetConfig[] {
  return widgets.map((w) => ({ ...w }));
}

export function createDefaultConfig(): SocialDesignConfig {
  const preset = LAYOUT_PRESETS[0];
  const colorPreset = COLOR_PRESETS[0];
  return {
    aspect: "4:5",
    themeId: colorPreset.id,
    colors: { ...colorPreset.colors },
    bgPattern: colorPreset.bgPattern,
    cardShape: colorPreset.cardShape,
    fontPreset: preset.recommendedFont ?? "moto",
    fontScale: 1,
    uppercaseLatin: true,
    pointsUnit: preset.recommendedUnit ?? "PTS",
    brandBadge: "CM會員共和榜",
    showPoints: true,
    showMovement: true,
    showMeta: true,
    widgets: cloneWidgets(preset.widgets),
  };
}
