#!/usr/bin/env node
// Local crawler for CM forum 派台歌資料 (default tid=28035
// 「誠邀各位協助搜集最新派台歌資料 (2026年)」).
//
// Usage:
//   node scripts/crawl-songs.mjs [--url <custom thread URL>] [--out file.json]
//   node scripts/crawl-songs.mjs --text-file pasted.txt [--year 2026]
// Options: --url (any cmusichart viewthread URL, default tid=28035),
//          --pages N (thread pages to fetch, default 1 = first post list),
//          --year YYYY (assumed year for DD/MM lines), --out file.json
//
// Output JSON: { url, count, entries: [{ releaseDate, artist,
//   collaborators, title, language }], warnings, unparsedLines }
//
// Cloudflare limitation: cmusichart.com is behind Cloudflare. Requests from
// datacenter IPs (Vercel, CI, most VPS) get a 403 "Just a moment…" challenge
// and this script exits with an error. It may work from a residential
// connection; if not, open the thread in a browser, copy the 1# monthly
// list (or replies) into a text file and use --text-file, or paste it into
// the songs page 「爬歌曲」 section. Never logs in, never posts.

import { readFile, writeFile } from "node:fs/promises";
import { parseSongText } from "../lib/song-parse.ts";

const DEFAULT_URL =
  "https://www.cmusichart.com/discuz/viewthread.php?tid=28035&extra=page%3D1";
const UA =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 " +
  "(KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function parseArgs(argv) {
  const args = { url: DEFAULT_URL, pages: 1, year: null, out: null, textFile: null };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === "--url") args.url = argv[++i];
    else if (arg === "--pages") args.pages = Number(argv[++i]);
    else if (arg === "--year") args.year = Number(argv[++i]);
    else if (arg === "--out") args.out = argv[++i];
    else if (arg === "--text-file") args.textFile = argv[++i];
    else if (arg === "--help" || arg === "-h") args.help = true;
    else throw new Error(`Unknown argument: ${arg}`);
  }
  return args;
}

function decodeEntities(html) {
  return html
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, '"')
    .replace(/&#0?39;|&apos;/gi, "'")
    .replace(/&#(\d+);/g, (_, code) => String.fromCodePoint(Number(code)))
    .replace(/&#x([0-9a-f]+);/gi, (_, code) => String.fromCodePoint(parseInt(code, 16)));
}

/** Extract Discuz post bodies (td.t_f) as plain text, signatures excluded. */
function postsToText(html) {
  const posts = [...html.matchAll(/<td[^>]*class="t_f"[^>]*>([\s\S]*?)<\/td>/gi)].map((m) => m[1]);
  const body = posts.length > 0 ? posts.join("\n\n") : html;
  return decodeEntities(
    body
      .replace(/<script[\s\S]*?<\/script>/gi, "")
      .replace(/<style[\s\S]*?<\/style>/gi, "")
      .replace(/<br\s*\/?>/gi, "\n")
      .replace(/<\/(?:p|div|tr|li|h\d)>/gi, "\n")
      .replace(/<[^>]+>/g, ""),
  )
    .split("\n")
    .map((line) => line.replace(/[ \t]+/g, " ").trim())
    .join("\n");
}

async function fetchPage(url) {
  const res = await fetch(url, {
    headers: { "User-Agent": UA, "Accept-Language": "zh-HK,zh-TW;q=0.9,zh;q=0.8" },
    redirect: "follow",
    signal: AbortSignal.timeout(20000),
  });
  const html = await res.text();
  if (
    res.status === 403 || res.status === 503 ||
    /just a moment|cf-challenge|challenge-platform|verify you are human/i.test(html)
  ) {
    throw new Error(
      "Cloudflare 擋住抓取（403）。請喺住宅網絡跑，或者瀏覽器複製帖文用 --text-file / 歌曲頁「爬歌曲」貼上。",
    );
  }
  if (!res.ok) throw new Error(`論壇回應 HTTP ${res.status}`);
  return html;
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  if (args.help) {
    console.log("Usage: node scripts/crawl-songs.mjs [--url URL] [--pages N] [--year YYYY] [--out file.json] [--text-file pasted.txt]");
    return;
  }

  let text;
  if (args.textFile) {
    text = await readFile(args.textFile, "utf8");
  } else {
    const base = new URL(args.url);
    const parts = [];
    for (let page = 1; page <= Math.max(1, args.pages); page++) {
      const url = new URL(base);
      if (page > 1) url.searchParams.set("page", String(page));
      parts.push(postsToText(await fetchPage(url.toString())));
      if (page < args.pages) await sleep(800);
    }
    text = parts.join("\n\n");
  }

  const { entries, warnings, unparsedLines } = parseSongText(text, {
    defaultYear: args.year ?? undefined,
  });
  const output = {
    url: args.textFile ? null : args.url,
    count: entries.length,
    entries: entries.map(({ raw, ...e }) => e),
    warnings,
    unparsedLines,
  };
  const json = JSON.stringify(output, null, 2);
  if (args.out) {
    await writeFile(args.out, json + "\n");
    console.error(`Wrote ${entries.length} songs to ${args.out}`);
  } else {
    console.log(json);
  }
}

main().catch((err) => {
  console.error(`Error: ${err.message}`);
  process.exit(1);
});
