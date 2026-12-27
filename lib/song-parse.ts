// Parser for the CM forum 派台歌資料 thread (tid=28035
// 「誠邀各位協助搜集最新派台歌資料 (2026年)」) and similar song lists.
//
// Two formats appear in that thread:
//   1# monthly list:  month heading "2026年1月", then lines
//      "DD/MM 歌手 - 歌名 (C)"   (language code C/M/E/C/M in brackets)
//   replies:          date heading "DD/MM/YYYY", then lines
//      "歌名 - 歌手 (C)"
//
// Output entries carry releaseDate (ISO yyyy-mm-dd or null), artist,
// collaborators, title and language code. Canonicalisation reuses
// lib/forum-parse.ts so variants match chart imports （反悔制→反悔掣 etc).
//
// Erasable TypeScript only, so scripts/crawl-songs.mjs can import it.

import { canonicalizeEntry, normalizeKey } from "./forum-parse.ts";

export type SongEntry = {
  releaseDate: string | null;
  artist: string;
  collaborators: string | null;
  title: string;
  language: string | null;
  raw: string;
};

export type SongParseResult = {
  entries: SongEntry[];
  warnings: string[];
  unparsedLines: string[];
};

export type SongParseOptions = {
  /** Year assumed for DD/MM lines when no heading gives one. */
  defaultYear?: number;
};

const LANG = "(C/M|M/C|C|M|E|J|K)";
const LANG_SUFFIX = new RegExp(`[（(]\\s*${LANG}\\s*[)）]\\s*$`, "i");
const MONTH_HEADING = /^(\d{4})\s*年\s*(\d{1,2})\s*月/;
const DATE_HEADING = /^(\d{1,2})[/-](\d{1,2})[/-](\d{4})\s*[:：]?\s*$/;
const DATE_PREFIX = /^(\d{1,2})[/-](\d{1,2})(?:[/-](\d{4}))?\s+/;

function isoDate(year: number, month: number, day: number): string | null {
  if (month < 1 || month > 12 || day < 1 || day > 31) return null;
  const d = new Date(Date.UTC(year, month - 1, day));
  if (d.getUTCMonth() !== month - 1 || d.getUTCDate() !== day) return null;
  const mm = String(month).padStart(2, "0");
  const dd = String(day).padStart(2, "0");
  return `${year}-${mm}-${dd}`;
}

/** Split "主唱 / 合唱"、"主唱, 合唱"、"主唱 feat. 合唱" credits. */
function splitCredit(credit: string): { artist: string; collaborators: string | null } {
  const feat = credit.match(/^(.*?)\s*(?:[（(]\s*feat\.?\s+(.+?)\s*[)）]|feat\.?\s+(.+))$/i);
  if (feat) {
    return { artist: feat[1].trim(), collaborators: (feat[2] ?? feat[3]).trim() };
  }
  const parts = credit.split(/\s*[/、]\s*|\s*,\s*(?=[^\d])/).map((p) => p.trim()).filter(Boolean);
  if (parts.length > 1) {
    return { artist: parts[0], collaborators: parts.slice(1).join(" / ") };
  }
  return { artist: credit.trim(), collaborators: null };
}

function makeEntry(
  releaseDate: string | null,
  rawArtist: string,
  rawTitle: string,
  language: string | null,
  raw: string,
): SongEntry | null {
  const credit = splitCredit(rawArtist);
  const canon = canonicalizeEntry(rawTitle, credit.artist);
  if (!canon.title || !canon.artist) return null;
  const collabParts = [credit.collaborators, canon.collaborators]
    .filter((c): c is string => Boolean(c))
    .flatMap((c) => c.split(/\s*\/\s*/));
  const collaborators =
    [...new Map(collabParts.map((c) => [normalizeKey(c), c])).values()].join(" / ") || null;
  return {
    releaseDate,
    artist: canon.artist,
    collaborators,
    title: canon.title,
    language: language ? language.toUpperCase() : null,
    raw,
  };
}

/**
 * Parse pasted 派台歌 text. Lines that look like song lines but cannot be
 * parsed land in unparsedLines; headings/intro text are ignored quietly.
 */
export function parseSongText(text: string, options: SongParseOptions = {}): SongParseResult {
  const entries: SongEntry[] = [];
  const warnings: string[] = [];
  const unparsedLines: string[] = [];
  const seen = new Set<string>();

  let currentYear = options.defaultYear ?? new Date().getFullYear();
  let headingDate: string | null = null;

  const push = (entry: SongEntry | null, raw: string) => {
    if (!entry) {
      unparsedLines.push(raw);
      return;
    }
    const key = `${normalizeKey(entry.title)}|${normalizeKey(entry.artist)}`;
    if (seen.has(key)) {
      // Same song listed again (1# + reply): keep the first, note it.
      warnings.push(`重複歌曲（保留首次）：${entry.title} — ${entry.artist}`);
      return;
    }
    seen.add(key);
    entries.push(entry);
  };

  for (const rawLine of text.split(/\r?\n/)) {
    const line = rawLine.replace(/[ \t]+/g, " ").trim();
    if (!line) continue;

    const month = line.match(MONTH_HEADING);
    if (month) {
      currentYear = Number(month[1]);
      headingDate = null;
      continue;
    }
    const dateHeading = line.match(DATE_HEADING);
    if (dateHeading) {
      headingDate = isoDate(Number(dateHeading[3]), Number(dateHeading[2]), Number(dateHeading[1]));
      currentYear = Number(dateHeading[3]);
      continue;
    }
    // Thread title / instructions / separators: skip.
    if (/誠邀|協助搜集|派台歌資料|^[-=_*~]{3,}$/.test(line)) continue;

    let rest = line;
    let releaseDate = headingDate;
    let dated = false;
    const prefix = rest.match(DATE_PREFIX);
    if (prefix) {
      const year = prefix[3] ? Number(prefix[3]) : currentYear;
      releaseDate = isoDate(year, Number(prefix[2]), Number(prefix[1]));
      rest = rest.slice(prefix[0].length).trim();
      dated = true;
    }

    let language: string | null = null;
    const lang = rest.match(LANG_SUFFIX);
    if (lang) {
      language = lang[1];
      rest = rest.slice(0, lang.index).trim();
    }

    // Split on " - " / " — " / " – " (keep hyphens inside names intact).
    const split = rest.match(/^(.+?)\s+[-—–]\s+(.+)$/);
    if (!split) {
      if (dated || language) unparsedLines.push(line);
      continue;
    }
    const [, left, right] = split;

    if (dated) {
      // 1# format: DD/MM 歌手 - 歌名 (C)
      push(makeEntry(releaseDate, left, right, language, line), line);
    } else if (headingDate || language) {
      // Reply format: 歌名 - 歌手 (C)
      push(makeEntry(releaseDate, right, left, language, line), line);
    }
    // Undated, codeless "X - Y" lines are probably prose; ignore.
  }

  if (entries.length === 0) {
    warnings.push("解析唔到任何歌曲，請檢查貼上內容格式（DD/MM 歌手 - 歌名 (C) 或日期標題下 歌名 - 歌手 (C)）。");
  }
  return { entries, warnings, unparsedLines };
}
