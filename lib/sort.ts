const strokeCollator = new Intl.Collator("zh-Hant-TW-u-co-stroke", {
  numeric: true,
  sensitivity: "base",
});

const enCollator = new Intl.Collator("en", {
  numeric: true,
  sensitivity: "base",
});

function sortKey(value: string): string {
  return value
    .normalize("NFKC")
    .trim()
    .replace(/^[《〈「『（(\["'【\s]+/, "");
}

function startsWithLatinOrDigit(value: string): boolean {
  return /^[0-9A-Za-z]/.test(value);
}

/**
 * Sort labels with English letters / numbers (A-Z, 0-9) first,
 * followed by Traditional Chinese sorted by stroke count (中文筆劃順序).
 */
export function compareEnThenStroke(a: string, b: string): number {
  const ka = sortKey(a);
  const kb = sortKey(b);
  const aLatin = startsWithLatinOrDigit(ka);
  const bLatin = startsWithLatinOrDigit(kb);
  if (aLatin !== bLatin) return aLatin ? -1 : 1;
  if (aLatin && bLatin) {
    const en = enCollator.compare(ka, kb);
    if (en !== 0) return en;
  }
  const stroke = strokeCollator.compare(ka, kb);
  if (stroke !== 0) return stroke;
  return a.localeCompare(b, "zh-Hant");
}
