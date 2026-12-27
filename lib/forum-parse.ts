// Parser for CM forum （會員共和榜） member-chart text.
//
// Input is plain text pasted from a weekly joint-chart thread (the post that
// aggregates every member chart, usually 3#) or from a single member chart
// thread. Output is structured charts/entries ready for preview + import.
//
// This file intentionally uses only erasable TypeScript syntax and no imports,
// so scripts/crawl-forum.mjs can import it directly under Node's type
// stripping.

export type ParsedEntry = {
  position: number;
  title: string;
  artist: string;
  collaborators: string | null;
  raw: string;
};

export type ParsedChart = {
  /** Canonical chart name (matched against known charts when possible). */
  chartName: string;
  /** Heading exactly as it appeared in the text. */
  rawHeading: string;
  /** True when chartName matched a known chart (or a known alias). */
  matchedKnownChart: boolean;
  kind: "regular" | "rotating" | null;
  entries: ParsedEntry[];
};

export type ParseResult = {
  charts: ParsedChart[];
  /** Charts named on a 欠交榜 line (did not submit that week). */
  missingCharts: string[];
  warnings: string[];
  unparsedLines: string[];
};

export type ParseOptions = {
  /** Chart names already in the database, for heading matching. */
  knownCharts?: string[];
  /** Artist names already in the database, to split "歌名 歌手" lines. */
  knownArtists?: string[];
};

// ---------------------------------------------------------------------------
// Canonicalisation (same variants as supabase/generate_import_week51_52.py)
// ---------------------------------------------------------------------------

const TITLE_MAP: Record<string, string> = {
  "反悔制": "反悔掣",
  "Breathe In, Breath Out": "Breathe In, Breathe Out",
  "WINGS": "Wings",
  "BOOM BOOM BAK": "Boom Boom Bak",
  "YES BUT NO": "Yes but No",
  "呀!!!": "呀！！！",
  "世界在這晚變得温柔": "世界在這晚變得溫柔",
  "也許撑不下去": "也許撐不下去",
  "不在場（Are You There?）": "不在場",
  "不在場 (Are You There?)": "不在場",
};

const TITLE_CI: Record<string, string> = {
  "without you": "without you",
  "breathe in, breathe out": "Breathe In, Breathe Out",
  "breathe in, breath out": "Breathe In, Breathe Out",
};

const ARTIST_MAP: Record<string, string> = {
  "陳詠伽": "陳泳伽",
  "JW王灝兒": "JW",
  "Alice施詩然": "施詩然",
  "CONSTANCE": "康堤",
  "藍奕持": "Lester Lam",
  "關立": "Paul Kwan",
  "Carina 李晞彤": "李晞彤",
  "CARINA 李晞彤": "李晞彤",
  "Vincy 蘇詠淳": "蘇詠淳",
  "Gigi 炎明熹": "炎明熹",
  "Ivy 蘇雅琳": "蘇雅琳",
  "Locksmiths開鎖佬": "Locksmiths 開鎖佬",
  "Kaelyn Chan": "Kaelyn",
  "moon tang+陳蕾": "moon tang",
  "moon tang / 陳蕾": "moon tang",
  "moon tang/陳蕾": "moon tang",
};

const ARTIST_CI: Record<string, string> = {
  rubberband: "RubberBand",
  collar: "COLLAR",
  mirror: "MIRROR",
  teller: "TELLER",
  zpecial: "Zpecial",
  revery: "REVERY",
  freeeboyzzzz: "Freeeboyzzzz",
  "nowhere boys": "Nowhere Boys",
};

/** Combined credits -> [primary artist, collaborators]. */
const COMBINED_CREDITS: Record<string, [string, string]> = {
  "蘇雅琳 (feat. 謝安琪)": ["蘇雅琳", "謝安琪"],
  "蘇雅琳 (Feat. 謝安琪)": ["蘇雅琳", "謝安琪"],
  "Ivy 蘇雅琳 (Feat. 謝安琪)": ["蘇雅琳", "謝安琪"],
  "蘇雅琳 / 謝安琪": ["蘇雅琳", "謝安琪"],
  "李駿傑 / 邱彥筒": ["李駿傑", "邱彥筒"],
  "林暐竣 / FYP": ["林暐竣", "FYP"],
  "林暐竣/FYP": ["林暐竣", "FYP"],
  "張蔓姿 / 康聰@Zpecial": ["張蔓姿", "康聰@Zpecial"],
  "張蔓姿 x 康聰@Zpecial": ["張蔓姿", "康聰@Zpecial"],
  "張蔓姿/Zpecial": ["張蔓姿", "康聰@Zpecial"],
  "張蔓姿 / Zpecial": ["張蔓姿", "康聰@Zpecial"],
  "曾傲棐 / Serrini": ["曾傲棐", "Serrini"],
  "曾傲棐/Serrini": ["曾傲棐", "Serrini"],
  "魏浚笙 / Nancy Kwai": ["魏浚笙", "Nancy Kwai"],
  "魏浚笙 x Nancy Kwai": ["魏浚笙", "Nancy Kwai"],
  "江若琳 / Bliss": ["江若琳", "Bliss"],
  "馮允謙 (feat. Amy Lo)": ["馮允謙", "Amy Lo"],
};

/** Chart heading aliases seen in the forum -> canonical chart name. */
export const CHART_ALIASES: Record<string, string> = {
  "Kwanie Music Top 20": "Kwanie Music Picks",
  "Garacy Music Chart": "Garacy's Music Choice",
  "My Music 流行榜": "My Music Chart",
  "JL推介榜 2026": "JL推介榜",
  "Jayant Replay 20": "Jayant Replay",
  "TN Local Chart Plugged Version": "TN Local Chart",
  "My Music Chart Plugged Edition": "My Music Chart",
  "JL 推介榜": "JL推介榜",
};

export function normalizeKey(value: string): string {
  return value.normalize("NFKC").trim().toLowerCase().replace(/\s+/g, " ");
}

function cleanTitle(raw: string): { title: string; collaborators: string | null } {
  let title = raw.trim();
  let collaborators: string | null = null;
  // "葬花辭 (feat. 謝安琪)" -> title + collaborators
  const feat = title.match(/^(.*?)\s*[（(]\s*feat\.?\s+(.+?)\s*[)）]\s*$/i);
  if (feat) {
    title = feat[1].trim();
    collaborators = feat[2].trim();
  }
  title = title
    .replace(/\s*\[\d+\]\s*$/, "")
    .replace(/\s*\(\d+ Weeks? No\.1\)\s*$/i, "")
    .replace(/\s*（\d+ Weeks? No\.1）\s*$/i, "")
    .replace(/\s*\(studio version\)\s*$/i, "")
    .replace(/\s*\*+\s*$/, "")
    .trim();
  title = TITLE_MAP[title] ?? TITLE_CI[title.toLowerCase()] ?? title;
  return { title, collaborators };
}

function cleanArtist(
  raw: string,
  title: string,
): { artist: string; collaborators: string | null } {
  let artist = raw.trim().replace(/\s*\*+\s*$/, "").trim();
  const combined = COMBINED_CREDITS[artist];
  if (combined) return { artist: combined[0], collaborators: combined[1] };
  // Generic "X (feat. Y)" / "X feat. Y"
  const feat = artist.match(/^(.*?)\s*(?:[（(]\s*feat\.?\s+(.+?)\s*[)）]|feat\.?\s+(.+))$/i);
  if (feat) {
    const primary = (ARTIST_MAP[feat[1].trim()] ?? feat[1].trim());
    return { artist: primary, collaborators: (feat[2] ?? feat[3]).trim() };
  }
  if (title === "葬花辭" && (artist === "蘇雅琳" || artist === "Ivy 蘇雅琳")) {
    return { artist: "蘇雅琳", collaborators: "謝安琪" };
  }
  artist = ARTIST_MAP[artist] ?? ARTIST_CI[artist.toLowerCase()] ?? artist;
  return { artist, collaborators: null };
}

export function canonicalizeEntry(
  rawTitle: string,
  rawArtist: string,
): { title: string; artist: string; collaborators: string | null } {
  const { title, collaborators: titleCollab } = cleanTitle(rawTitle);
  const { artist, collaborators: artistCollab } = cleanArtist(rawArtist, title);
  return { title, artist, collaborators: artistCollab ?? titleCollab };
}

// ---------------------------------------------------------------------------
// Heading handling
// ---------------------------------------------------------------------------

const CHART_KEYWORD =
  /(chart|choice|selection|picks?|recommendation|collection|replay|powerpick|榜|十大|推介)/i;

/** Strip week/date/decoration suffixes from a chart heading. */
export function cleanChartHeading(raw: string): string {
  let name = raw.trim();
  name = name
    .replace(/^[【\[(（★☆◆●■\s]+/, "")
    .replace(/[】\])）★☆◆●■\s]+$/, "")
    .replace(/\s*[-—–]\s*$/, "")
    .replace(/\s*\/\/\s*$/, "")
    .trim();
  name = name.replace(/\s*\/\/.*$/, "").trim();
  // Trailing parentheticals: (19/12/2026), (2026 WEEK #51), (Plugged Edition)…
  name = name.replace(/\s*[（(][^)）]*[)）]\s*$/, "").trim();
  name = name
    .replace(/\s+(?:Plugged\s+(?:Version|Edition)|Plug\s+Version)$/i, "")
    .replace(/\s+(?:Year\s+)?20\d{2}\s*(?:WEEK|Week|WK|週|年第)?\s*#?\s*\d{1,2}$/i, "")
    .replace(/\s+Week\s*#?\s*\d{1,2}$/i, "")
    .replace(/\s+WK\s*\d{1,2}$/i, "")
    .replace(/\s+20\d{2}$/, "")
    .replace(/\s*\[20\d{2}\s*年第\s*\d{1,2}\s*週\]$/, "")
    .replace(/\s*20\d{2}\s*年第\s*\d{1,2}\s*週$/, "")
    .replace(/\s+\d{1,2}\/\d{1,2}(?:\/20\d{2})?$/, "")
    .replace(/\s*(?:[-—–:：]|\/\/)\s*$/, "")
    .trim();
  return CHART_ALIASES[name] ?? name;
}

function matchKnownChart(
  cleaned: string,
  knownCharts: string[],
): string | null {
  const key = normalizeKey(cleaned);
  for (const known of knownCharts) {
    if (normalizeKey(known) === key) return known;
  }
  // Heading may embed the known name with extra words around it.
  for (const known of knownCharts) {
    const knownKey = normalizeKey(known);
    if (knownKey.length >= 4 && (key.includes(knownKey) || knownKey.includes(key))) {
      return known;
    }
  }
  return null;
}

// ---------------------------------------------------------------------------
// Ranked-line handling
// ---------------------------------------------------------------------------

const RANKED_LINE =
  /^\s*(?:【|\[|#|No\.?\s*)?\s*0*(\d{1,2})\s*(?:】|\]|[.、)）:：])?\s+(.+?)\s*$/;
const RANKED_LINE_TIGHT =
  /^\s*(?:【|\[|#)\s*0*(\d{1,2})\s*(?:】|\])\s*(.+?)\s*$/;

const SEPARATORS = [" — ", " – ", " ― ", " - ", " | ", " ~ ", "：", " : ", "／", " / "];

function splitTitleArtist(
  rest: string,
  knownArtists: string[],
): { title: string; artist: string } | null {
  let text = rest
    .replace(/\s*[↑↓→↗↘]\s*\d*\s*$/, "")
    .replace(/\s*[（(](?:新|NE|RE|上週[^)）]*|LW[^)）]*)[)）]\s*$/i, "")
    .trim();
  for (const sep of SEPARATORS) {
    const idx = text.lastIndexOf(sep);
    if (idx > 0) {
      const title = text.slice(0, idx).trim();
      const artist = text.slice(idx + sep.length).trim();
      if (title && artist) return { title, artist };
    }
  }
  // No separator: try a known artist name at either end ("歌名 歌手" / "歌手 歌名").
  const sorted = [...knownArtists].sort((a, b) => b.length - a.length);
  for (const artist of sorted) {
    if (!artist) continue;
    if (text.endsWith(artist) && text.length > artist.length) {
      return { title: text.slice(0, -artist.length).trim(), artist };
    }
    if (text.startsWith(artist) && text.length > artist.length) {
      return { title: text.slice(artist.length).trim(), artist };
    }
  }
  return null;
}


const COLUMN_HEADER = /(\bRK\b|\bLW\b|\bNW\b|本週|上週|Songs?\s*-\s*Singers?|名次.*歌名|排名.*歌手)/i;

/** Strip a trailing chart-run/trend string, e.g. "5→3→1", "↑2", "(走勢 3-2-1)". */
function stripTrend(text: string): string {
  return text
    .replace(/\s*[（(]走勢[^)）]*[)）]\s*$/, "")
    .replace(/\s+(?:\d{1,2}\s*(?:→|->|-|\/)\s*){2,}\d{1,2}\s*$/, "")
    .replace(/\s*[↑↓→]\s*\d*\s*$/, "")
    .trim();
}

/**
 * Parse one ranked line in the formats member charts use:
 *   "1 歌名 — 歌手" / "01. 歌名 - 歌手" / "【1】歌名 歌手"
 *   Garacy:  "1 3 5 歌名 - 歌手"        (RK LW NW)
 *   Yan:     "1 2 歌名 歌手 5→3→1"      （本週 上週 … 走勢）
 *   SSN 定寬： "01  歌名        歌手"     (tab / multi-space columns)
 */
function parseRankedLine(
  line: string,
  columnMode: boolean,
): { position: number; rest: string } | null {
  // Tab / multi-space columns first (fixed-width layouts).
  const columns = line.split(/\t|\s{2,}/).map((c) => c.trim()).filter(Boolean);
  if (columns.length >= 3 && /^0*\d{1,2}[.、)]?$/.test(columns[0])) {
    const position = Number(columns[0].replace(/\D/g, ""));
    let rest = columns.slice(1);
    // Drop extra leading numeric columns (LW / NW / 上週 / 週數).
    while (rest.length > 2 && /^(?:0*\d{1,2}|-|NE|RE|NEW)$/i.test(rest[0])) {
      rest = rest.slice(1);
    }
    // Drop a trailing trend / weeks column.
    if (rest.length > 2 && /^(?:[\d→↑↓\-/\s]+)$/.test(rest[rest.length - 1])) {
      rest = rest.slice(0, -1);
    }
    if (position >= 1 && position <= 40 && rest.length >= 2) {
      return { position, rest: `${rest.slice(0, -1).join(" ")} — ${rest[rest.length - 1]}` };
    }
  }
  const tight = line.match(RANKED_LINE_TIGHT);
  if (tight) return { position: Number(tight[1]), rest: stripTrend(tight[2]) };
  if (columnMode) {
    // RK LW NW … / 本週 上週 …
    const multi = line.match(
      /^\s*0*(\d{1,2})\s+(?:0*\d{1,2}|-|NE|RE|NEW)\s+(?:0*\d{1,2}\s+)?(.+?)\s*$/i,
    );
    if (multi) return { position: Number(multi[1]), rest: stripTrend(multi[2]) };
  }
  const plain = line.match(RANKED_LINE);
  if (plain) return { position: Number(plain[1]), rest: stripTrend(plain[2]) };
  return null;
}

const SKIP_LINE =
  /^(?:本週|上週|週數|歌曲|歌手|主唱|榜數|冠軍|亞軍|季軍|總分|名次|排名|作者|發表於|回覆|查看|RK\b|Songs?\b|本帖最後由|https?:\/\/|www\.|={3,}|-{3,}|_{3,}|\*+$)/;
const SKIP_SECTION =
  /(聯榜|共和榜|完整分數|落榜歌曲|非上榜冠軍|每週共和貢獻|貢獻榜\s*Top)/;

function isMetadataLine(line: string): boolean {
  if (SKIP_LINE.test(line)) return true;
  if (/^\d{4}-\d{2}-\d{2}/.test(line)) return true;
  if (/^(?:輪流榜|欠交榜)\s*\[\d+\]\s*$/.test(line)) return true;
  return false;
}

// ---------------------------------------------------------------------------
// Main parser
// ---------------------------------------------------------------------------

export function parseForumText(text: string, options: ParseOptions = {}): ParseResult {
  const knownCharts = options.knownCharts ?? [];
  const knownArtists = options.knownArtists ?? [];
  const lines = text.replace(/\r\n?/g, "\n").split("\n");

  const charts: ParsedChart[] = [];
  const missingCharts: string[] = [];
  const warnings: string[] = [];
  const unparsedLines: string[] = [];

  let current: ParsedChart | null = null;
  let skippingSection = false;
  let columnMode = false;
  const rotatingNames = new Set<string>();

  const startChart = (rawHeading: string, kind: "regular" | "rotating" | null) => {
    const cleaned = cleanChartHeading(rawHeading);
    const matched = matchKnownChart(cleaned, knownCharts);
    current = {
      chartName: matched ?? cleaned,
      rawHeading: rawHeading.trim(),
      matchedKnownChart: matched !== null,
      kind,
      entries: [],
    };
    charts.push(current);
    skippingSection = false;
    columnMode = false;
  };

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i].trim();
    if (!line) continue;

    // 欠交榜 [4]：A｜B｜C  /  輪流榜 [3]：A｜B｜C
    const listMatch = line.match(/^(欠交榜|輪流榜)\s*(?:\[\d+\])?\s*[：:]\s*(.+)$/);
    if (listMatch) {
      const names = listMatch[2]
        .split(/[｜|、,，]/)
        .map((n) => cleanChartHeading(n))
        .filter(Boolean);
      if (listMatch[1] === "欠交榜") {
        for (const name of names) {
          const matched = matchKnownChart(name, knownCharts);
          missingCharts.push(matched ?? name);
        }
      } else {
        for (const name of names) {
          const matched = matchKnownChart(name, knownCharts);
          rotatingNames.add(normalizeKey(matched ?? name));
        }
      }
      continue;
    }
    if (/^輪流榜\s*(?:\[\d+\])?\s*$/.test(line)) continue;

    if (COLUMN_HEADER.test(line) && !parseRankedLine(line, columnMode)) {
      columnMode = true;
      continue;
    }
    const ranked = parseRankedLine(line, columnMode);
    const position = ranked ? ranked.position : null;
    const looksRanked =
      ranked !== null && position !== null && position >= 1 && position <= 40;

    if (!looksRanked) {
      // Possible heading / section line.
      if (SKIP_SECTION.test(line) && !matchKnownChart(cleanChartHeading(line), knownCharts)) {
        skippingSection = true;
        current = null;
        continue;
      }
      if (isMetadataLine(line)) continue;
      const cleaned = cleanChartHeading(line);
      const matched = matchKnownChart(cleaned, knownCharts);
      // Look ahead: a heading is followed (within 2 non-empty lines) by a
      // ranked line, ideally position 1.
      let nextRankedPosition: number | null = null;
      for (let j = i + 1, seen = 0; j < lines.length && seen < 2; j++) {
        const next = lines[j].trim();
        if (!next) continue;
        seen++;
        const m = parseRankedLine(next, columnMode);
        if (m) {
          nextRankedPosition = m.position;
          break;
        }
      }
      const isHeading =
        matched !== null ||
        (nextRankedPosition === 1 &&
          line.length <= 80 &&
          (CHART_KEYWORD.test(line) || current === null || (current as ParsedChart).entries.length > 0));
      if (isHeading && cleaned) {
        const kind =
          /輪流/.test(line) || rotatingNames.has(normalizeKey(matched ?? cleaned))
            ? "rotating"
            : null;
        startChart(line.replace(/輪流榜/g, "").trim() || line, kind);
        continue;
      }
      const activeChart: ParsedChart | null = current;
      if (!skippingSection && activeChart && (activeChart as ParsedChart).entries.length > 0) {
        unparsedLines.push(line);
      } else if (!skippingSection && !activeChart) {
        unparsedLines.push(line);
      }
      continue;
    }

    // Ranked line.
    if (skippingSection) continue;
    const rest = ranked!.rest;
    const split = splitTitleArtist(rest, knownArtists);
    if (!split) {
      warnings.push(`無法拆分歌名／歌手：${line}`);
      unparsedLines.push(line);
      continue;
    }
    if (!current) {
      warnings.push(`名次行之前未有榜名標題，暫以「未命名榜」處理：${line}`);
      startChart("未命名榜", null);
    }
    // A fresh position 1 after entries usually means a new chart whose
    // heading we missed.
    if (position === 1 && current!.entries.length > 0) {
      warnings.push(`「${current!.chartName}」之後出現新的第 1 位但未偵測到標題，已另開一榜。`);
      startChart("未命名榜", null);
    }
    if (current!.entries.some((e) => e.position === position)) {
      warnings.push(`「${current!.chartName}」名次 ${position} 重複，已略過：${line}`);
      continue;
    }
    const canon = canonicalizeEntry(split.title, split.artist);
    if (
      current!.entries.some(
        (e) =>
          normalizeKey(e.title) === normalizeKey(canon.title) &&
          normalizeKey(e.artist) === normalizeKey(canon.artist),
      )
    ) {
      warnings.push(`「${current!.chartName}」歌曲重複「${canon.title}」，已略過。`);
      continue;
    }
    current!.entries.push({ position: position!, ...canon, raw: line });
  }

  // Drop empty charts; sort entries; sanity warnings.
  const nonEmpty = charts.filter((c) => {
    if (c.entries.length === 0) {
      warnings.push(`「${c.chartName}」未解析到任何名次，已略過。`);
      return false;
    }
    return true;
  });
  for (const chart of nonEmpty) {
    chart.entries.sort((a, b) => a.position - b.position);
    const positions = chart.entries.map((e) => e.position);
    const expected = positions.map((_, idx) => idx + 1);
    if (positions.some((p, idx) => p !== expected[idx])) {
      warnings.push(
        `「${chart.chartName}」名次不連續（${positions.join(",")}），請檢查原文。`,
      );
    }
    if (!chart.matchedKnownChart && knownCharts.length > 0) {
      warnings.push(`「${chart.chartName}」唔喺現有會員榜名單，導入時會新建。`);
    }
  }
  if (nonEmpty.length === 0) {
    warnings.push("未解析到任何會員榜。請確認貼上嘅係各會員榜名次內容（通常係聯榜帖 3#）。");
  }

  return { charts: nonEmpty, missingCharts, warnings, unparsedLines };
}

/** Best-effort year/week extraction from a thread title or body text. */
export function extractYearWeek(
  text: string,
): { year: number; week: number } | null {
  const patterns = [
    /(20\d{2})\s*(?:年)?\s*(?:WEEK|Week|WK|第)\s*#?\s*(\d{1,2})\s*週?/i,
    /(20\d{2})\s*W(\d{1,2})\b/i,
  ];
  for (const pattern of patterns) {
    const m = text.match(pattern);
    if (m) {
      const year = Number(m[1]);
      const week = Number(m[2]);
      if (week >= 1 && week <= 53) return { year, week };
    }
  }
  return null;
}

/**
 * Parse a single member chart post (fid=28) under a chosen chart name.
 * Headings inside the post are ignored for naming; entries are merged by
 * position (first occurrence wins).
 */
export function parseSingleChart(
  text: string,
  chartName: string,
  options: ParseOptions = {},
): ParseResult {
  const result = parseForumText(text, {
    knownCharts: [chartName, ...(options.knownCharts ?? [])],
    knownArtists: options.knownArtists,
  });
  const byPosition = new Map<number, ParsedEntry>();
  for (const chart of result.charts) {
    for (const entry of chart.entries) {
      if (!byPosition.has(entry.position)) byPosition.set(entry.position, entry);
    }
  }
  const entries = [...byPosition.values()].sort((a, b) => a.position - b.position);
  const warnings = [...result.warnings];
  if (result.charts.length > 1) {
    warnings.push(
      `偵測到 ${result.charts.length} 個榜段，已合併為「${chartName}」一榜（同名次取先出現者）。`,
    );
  }
  if (entries.length === 0) {
    warnings.push(`未解析到「${chartName}」任何名次，請確認貼上嘅係該榜名次內容。`);
  }
  return {
    charts: entries.length
      ? [{
          chartName,
          rawHeading: chartName,
          matchedKnownChart: (options.knownCharts ?? []).some(
            (c) => normalizeKey(c) === normalizeKey(chartName),
          ),
          kind: result.charts[0]?.kind ?? null,
          entries,
        }]
      : [],
    missingCharts: [],
    warnings,
    unparsedLines: result.unparsedLines,
  };
}
