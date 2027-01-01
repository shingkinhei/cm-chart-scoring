/**
 * Shared detector and parser for compound / collaboration artist strings
 * (e.g. "Gareth.T / 攬佬", "Georgina 陳樂頤 Feat. 吳林峰",
 * "SHIMICA (feat. CY陳宗澤 & K Lau)", "力臻 x Michael C x 黃妍").
 *
 * Intentionally does NOT split plain "&" band names like "Luna & The Bosin"
 * or "Me&" unless "&" appears inside a feat./ft. tail.
 */

export type CompoundArtistSplit = {
  primary: string;
  featured: string[];
  reason: "feat" | "slash" | "dunhao" | "x";
};

function normKey(value: string): string {
  return value.normalize("NFKC").trim().toLowerCase().replace(/\s+/g, " ");
}

function looseKey(value: string): string {
  return value
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[\s\p{P}\p{S}·・，。！？（）【】「」『』《》\-_/]+/gu, "")
    .trim();
}

function splitTailNames(tail: string): string[] {
  return tail
    .split(/\s*(?:\/|／|、|,|，|&|\+|\s+and\s+)\s*/i)
    .map((s) => s.trim())
    .filter(Boolean);
}

function dedupeParts(primary: string, featured: string[]): { primary: string; featured: string[] } | null {
  const cleanPrimary = primary.trim();
  if (!cleanPrimary) return null;
  const seen = new Set<string>([normKey(cleanPrimary)]);
  const uniqueFeatured: string[] = [];
  for (const raw of featured) {
    const clean = raw.trim();
    if (!clean) continue;
    const k = normKey(clean);
    if (seen.has(k)) continue;
    seen.add(k);
    uniqueFeatured.push(clean);
  }
  if (uniqueFeatured.length === 0) return null;
  return { primary: cleanPrimary, featured: uniqueFeatured };
}

/**
 * Parse a compound artist name into `{ primary, featured, reason }`, or return `null`
 * if the name looks like a single artist / band.
 */
export function parseCompoundArtist(raw: string | null | undefined): CompoundArtistSplit | null {
  const value = (raw ?? "").normalize("NFKC").trim();
  if (!value) return null;

  // 1. Parenthesized feat. / ft. / featuring, e.g. "SHIMICA (feat. CY陳宗澤 & K Lau)"
  const parenFeat = value.match(/^(.+?)\s*[（(]\s*(?:feat\.?|ft\.?|featuring)\s+(.+?)\s*[）)]$/i);
  if (parenFeat) {
    const headParts = parenFeat[1].split(/\s*[\/／、]\s*/).map((s) => s.trim()).filter(Boolean);
    const tailParts = splitTailNames(parenFeat[2]);
    const res = dedupeParts(headParts[0] ?? "", [...headParts.slice(1), ...tailParts]);
    if (res) return { ...res, reason: "feat" };
  }

  // 2. Inline feat. / ft. / featuring, e.g. "Georgina 陳樂頤 Feat. 吳林峰"
  const inlineFeat = value.match(/^(.+?)\s+(?:feat\.?|ft\.?|featuring)\.?\s+(.+)$/i);
  if (inlineFeat) {
    const headParts = inlineFeat[1].split(/\s*[\/／、]\s*/).map((s) => s.trim()).filter(Boolean);
    const tailParts = splitTailNames(inlineFeat[2]);
    const res = dedupeParts(headParts[0] ?? "", [...headParts.slice(1), ...tailParts]);
    if (res) return { ...res, reason: "feat" };
  }

  // 3. Slash separator "/" or "／", e.g. "Gareth.T / 攬佬", "Y5/MEHZ"
  if (/[\/／]/.test(value)) {
    const parts = value.split(/\s*[\/／]\s*/).map((s) => s.trim()).filter(Boolean);
    if (parts.length >= 2) {
      const res = dedupeParts(parts[0], parts.slice(1));
      if (res) return { ...res, reason: "slash" };
    }
  }

  // 4. Dunhao "、", e.g. "Tyson Yoshi、周殷廷"
  if (/、/.test(value)) {
    const parts = value.split(/\s*、\s*/).map((s) => s.trim()).filter(Boolean);
    if (parts.length >= 2) {
      const res = dedupeParts(parts[0], parts.slice(1));
      if (res) return { ...res, reason: "dunhao" };
    }
  }

  // 5. Collaboration "x" or "×" with spacing / CJK boundaries (never breaks "P1X3L", "Felix", etc.)
  const xRe = /(?:\s+[x×]\s+|(?<=[\u4e00-\u9fff])[x×]\s+|\s+[x×](?=[\u4e00-\u9fff])|\s*×\s*)/i;
  if (xRe.test(value)) {
    const parts = value.split(xRe).map((s) => s.trim()).filter(Boolean);
    if (parts.length >= 2) {
      const res = dedupeParts(parts[0], parts.slice(1));
      if (res) return { ...res, reason: "x" };
    }
  }

  return null;
}

/** Merge newly split featured names into an existing collaborators string (deduped, "/" separated). */
export function mergeCollaboratorStrings(
  existingCollaborators: string,
  addedFeatured: string[],
  primaryArtist: string,
): string {
  const existingParts = existingCollaborators
    .split(/\s*(?:\/|／|、|,|，)\s*/)
    .map((s) => s.trim())
    .filter(Boolean);
  const seen = new Set<string>([normKey(primaryArtist)]);
  const merged: string[] = [];
  for (const name of [...addedFeatured, ...existingParts]) {
    const clean = name.trim();
    if (!clean) continue;
    const k = normKey(clean);
    if (seen.has(k)) continue;
    seen.add(k);
    merged.push(clean);
  }
  return merged.join(" / ");
}

export type ArtistMatchHint<T extends { id: number; name: string }> =
  | { kind: "exact"; artist: T }
  | { kind: "similar"; artist: T }
  | { kind: "new" };

/**
 * Resolve a split artist token against existing non-compound artists.
 * Returns exact match, fuzzy/contained suggestion (e.g. "Georgina 陳樂頤" -> "陳樂頤",
 * "kayan9896" -> "Kayan9896"), or "new".
 */
export function matchSplitArtistName<T extends { id: number; name: string }>(
  rawName: string,
  cleanArtists: T[],
): ArtistMatchHint<T> {
  const trimmed = rawName.trim();
  if (!trimmed) return { kind: "new" };
  const targetNorm = normKey(trimmed);

  // 1. Exact normalized match
  const exact = cleanArtists.find((a) => normKey(a.name) === targetNorm);
  if (exact) return { kind: "exact", artist: exact };

  // 2. Loose key match (case/spacing/punctuation differences, e.g. "$altyChick" vs "$alty Chick")
  const targetLoose = looseKey(trimmed);
  if (targetLoose.length >= 2) {
    const loose = cleanArtists.find((a) => looseKey(a.name) === targetLoose);
    if (loose) return { kind: "similar", artist: loose };
  }

  // 3. Contained CJK/English name match (e.g. "Georgina 陳樂頤" contains existing "陳樂頤")
  if (trimmed.length >= 4) {
    const candidates = cleanArtists.filter((a) => {
      const an = a.name.trim();
      if (an.length < 2) return false;
      // Avoid short 2-char English substring false positives like "JC" inside unrelated words
      const hasCjk = /[\u4e00-\u9fff]/.test(an);
      if (!hasCjk && an.length < 4) return false;
      return targetNorm.includes(normKey(an));
    });
    if (candidates.length > 0) {
      // Pick longest matching artist name
      candidates.sort((a, b) => b.name.length - a.name.length);
      return { kind: "similar", artist: candidates[0] };
    }
  }

  return { kind: "new" };
}
