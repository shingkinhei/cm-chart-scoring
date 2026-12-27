#!/usr/bin/env node
// Local crawler for CM forum member charts (fid=28 成員榜發佈區）.
//
// The weekly joint-chart thread (fid=19) is hand-compiled, so this crawler
// goes to the source instead: each member's own yearly thread in fid=28
// (titles like "SSN Chart 2026", "Garacy's Music Choice 2026"). It scans the
// forum list, opens each chart thread's last pages, keeps only posts by the
// thread starter (OP) that mention the target week, strips signatures /
// quotes / edit lines, and parses the rankings with lib/forum-parse.ts.
//
// Usage:
//   node scripts/crawl-forum.mjs [--year 2026] [--week 52] [--out file.json]
//   node scripts/crawl-forum.mjs --tid 12345 --week 52        # one thread
//   node scripts/crawl-forum.mjs --text-file pasted.txt --chart "SSN Chart" --year 2026 --week 52
// Options: --fid (default 28), --pages (list pages to scan, default 7),
//          --last-pages (thread pages to read, default 3), --limit N (debug)
//
// Output JSON: { year, week, charts: [{ name, tid, author, entries }],
//                missingCharts, warnings }
//
// Cloudflare limitation: cmusichart.com is behind Cloudflare. Requests from
// datacenter IPs (Vercel, CI, most VPS) get a 403 "Just a moment…" challenge
// and this script exits with an error. It may work from a residential
// connection; if not, open the member thread in a browser, copy the week's
// post into a text file and use --text-file, or paste it into the admin
// 論壇導入 (single-chart mode). The script never logs in and never posts.

import { readFile, writeFile } from "node:fs/promises";
import {
  cleanChartHeading,
  extractYearWeek,
  parseSingleChart,
} from "../lib/forum-parse.ts";

const BASE = "https://www.cmusichart.com/discuz";
const UA =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 " +
  "(KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function parseArgs(argv) {
  const args = {
    fid: 28, pages: 7, lastPages: 3, tid: null, out: null,
    textFile: null, chart: null, year: null, week: null, limit: null,
  };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === "--fid") args.fid = Number(argv[++i]);
    else if (arg === "--pages") args.pages = Number(argv[++i]);
    else if (arg === "--last-pages") args.lastPages = Number(argv[++i]);
    else if (arg === "--tid") args.tid = Number(argv[++i]);
    else if (arg === "--out") args.out = argv[++i];
    else if (arg === "--text-file") args.textFile = argv[++i];
    else if (arg === "--chart") args.chart = argv[++i];
    else if (arg === "--year") args.year = Number(argv[++i]);
    else if (arg === "--week") args.week = Number(argv[++i]);
    else if (arg === "--limit") args.limit = Number(argv[++i]);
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
    .replace(/&#x([0-9a-f]+);/gi, (_, code) =>
      String.fromCodePoint(parseInt(code, 16)),
    );
}

/** Strip signature / quote / attachment blocks from a post body HTML. */
function stripPostChrome(html) {
  return html
    .replace(/<div[^>]*class="[^"]*\bsign\b[^"]*"[^>]*>[\s\S]*?<\/div>/gi, "")
    .replace(/<blockquote[\s\S]*?<\/blockquote>/gi, "")
    .replace(/<div[^>]*class="[^"]*\bquote\b[^"]*"[^>]*>[\s\S]*?<\/div>/gi, "")
    .replace(/<div[^>]*class="[^"]*\bpattl\b[^"]*"[^>]*>[\s\S]*?<\/div>/gi, "")
    .replace(/<i[^>]*class="[^"]*\bpstatus\b[^"]*"[^>]*>[\s\S]*?<\/i>/gi, "");
}

function htmlToText(html) {
  let text = stripPostChrome(html)
    .replace(/<script[\s\S]*?<\/script>/gi, "")
    .replace(/<style[\s\S]*?<\/style>/gi, "")
    .replace(/<!--[\s\S]*?-->/g, "");
  text = text
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/(?:p|div|tr|li|h\d)>/gi, "\n")
    .replace(/<\/t[dh]>/gi, "\t")
    .replace(/<[^>]+>/g, "");
  return decodeEntities(text)
    .split("\n")
    .map((line) => line.replace(/[ \t]+/g, " ").trim())
    .filter((line) => !/^本帖最後由.*編輯/.test(line))
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

async function fetchHtml(url) {
  const res = await fetch(url, {
    headers: {
      "User-Agent": UA,
      Accept: "text/html,application/xhtml+xml",
      "Accept-Language": "zh-HK,zh-TW;q=0.9,zh;q=0.8,en;q=0.7",
    },
    redirect: "follow",
    signal: AbortSignal.timeout(20000),
  });
  const html = await res.text();
  if (
    res.status === 403 ||
    res.status === 503 ||
    /just a moment|cf-challenge|challenge-platform|verify you are human/i.test(html)
  ) {
    throw new Error(
      `Cloudflare blocked the request to ${url} (HTTP ${res.status}). ` +
        "Run from a residential connection, or copy the member chart post " +
        "in a browser and use --text-file / admin 論壇導入 instead.",
    );
  }
  if (!res.ok) throw new Error(`HTTP ${res.status} fetching ${url}`);
  return html;
}

/**
 * Scan forum list pages for member chart threads.
 * Thread titles look like "<chart name> <year>"; summary/awards threads
 * （總結 / Awards / 年度…) are excluded.
 */
function extractChartThreads(html, year) {
  const threads = [];
  const linkRe =
    /<a[^>]+href="[^"]*viewthread\.php\?tid=(\d+)[^"]*"[^>]*>([\s\S]*?)<\/a>/gi;
  for (const match of html.matchAll(linkRe)) {
    const title = decodeEntities(match[2].replace(/<[^>]+>/g, "")).trim();
    const m = title.match(/^(.+?)\s+(20\d{2})$/);
    if (!m) continue;
    const name = cleanChartHeading(m[1]);
    const threadYear = Number(m[2]);
    if (year && threadYear !== year) continue;
    if (/總結|awards?|年度|回顧|頒獎/i.test(title)) continue;
    threads.push({ tid: Number(match[1]), name, year: threadYear, title });
  }
  return threads;
}

/** Split a Discuz thread page into posts: [{ author, date, text }]. */
function extractPosts(html) {
  const posts = [];
  const chunks = html.split(/<div[^>]+id="post_\d+"/i).slice(1);
  for (const chunk of chunks) {
    const authorMatch =
      chunk.match(/<a[^>]+class="xw1"[^>]*>([\s\S]*?)<\/a>/i) ??
      chunk.match(/<div[^>]+class="authi"[^>]*>\s*<a[^>]*>([\s\S]*?)<\/a>/i);
    const bodyMatch = chunk.match(/<td[^>]*class="t_f"[^>]*>([\s\S]*?)<\/td>/i);
    if (!bodyMatch) continue;
    const dateMatch = chunk.match(/發表於\s*([^<]+)</);
    posts.push({
      author: authorMatch
        ? decodeEntities(authorMatch[1].replace(/<[^>]+>/g, "")).trim()
        : "",
      date: dateMatch ? dateMatch[1].trim() : "",
      text: htmlToText(bodyMatch[1]),
    });
  }
  return posts;
}

function maxPage(html) {
  let max = 1;
  for (const m of html.matchAll(/[?&]page=(\d+)/g)) {
    max = Math.max(max, Number(m[1]));
  }
  const total = html.match(/共\s*(\d+)\s*頁/);
  if (total) max = Math.max(max, Number(total[1]));
  return max;
}

function weekOfPost(text) {
  const m = text.match(/(?:WEEK|Week|WK|第)\s*#?\s*(\d{1,2})\s*週?/i);
  return m ? Number(m[1]) : null;
}

/** Fetch one member thread and return its parsed chart for the target week. */
async function crawlThread(thread, { week, lastPages }) {
  const threadUrl = (page) =>
    `${BASE}/viewthread.php?tid=${thread.tid}&extra=page%3D1&page=${page}`;
  const firstHtml = await fetchHtml(threadUrl(1));
  const firstPosts = extractPosts(firstHtml);
  const opAuthor = firstPosts[0]?.author ?? "";
  const pages = maxPage(firstHtml);
  const wanted = new Set([1]);
  for (let p = Math.max(2, pages - lastPages + 1); p <= pages; p++) wanted.add(p);

  let posts = [...firstPosts];
  for (const page of [...wanted].filter((p) => p > 1).sort((a, b) => a - b)) {
    await sleep(400);
    posts.push(...extractPosts(await fetchHtml(threadUrl(page))));
  }

  // OP posts mentioning a week; pick target week, else the latest week found.
  const candidates = posts
    .filter((post) => !opAuthor || post.author === opAuthor)
    .map((post) => ({ ...post, postWeek: weekOfPost(post.text) }))
    .filter((post) => post.postWeek !== null);
  const targetWeek =
    week ?? candidates.reduce((max, p) => Math.max(max, p.postWeek), 0) ?? null;
  const chosen = candidates.filter((p) => p.postWeek === targetWeek).at(-1);
  if (!chosen) {
    return {
      name: thread.name, tid: thread.tid, author: opAuthor,
      week: targetWeek || null, entries: [],
      warnings: [`「${thread.name}」搵唔到 Week ${week ?? "?"} 嘅 OP 帖。`],
    };
  }
  const parsed = parseSingleChart(chosen.text, thread.name);
  return {
    name: thread.name,
    tid: thread.tid,
    author: opAuthor,
    week: targetWeek,
    entries: parsed.charts[0]?.entries ?? [],
    warnings: parsed.warnings,
  };
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  if (args.help) {
    console.log(
      "Usage: node scripts/crawl-forum.mjs [--year 2026] [--week 52] [--out file.json]\n" +
        "       node scripts/crawl-forum.mjs --tid 12345 --week 52\n" +
        "       node scripts/crawl-forum.mjs --text-file pasted.txt --chart \"SSN Chart\" --year 2026 --week 52",
    );
    return;
  }

  let output;
  if (args.textFile) {
    const text = await readFile(args.textFile, "utf8");
    const yw = extractYearWeek(text);
    const name = args.chart ?? "未命名榜";
    const parsed = parseSingleChart(text, name);
    output = {
      year: args.year ?? yw?.year ?? null,
      week: args.week ?? yw?.week ?? null,
      charts: [{
        name, tid: null, author: null,
        entries: parsed.charts[0]?.entries ?? [],
      }],
      missingCharts: [],
      warnings: parsed.warnings,
    };
  } else {
    const year = args.year ?? new Date().getFullYear();
    let threads;
    if (args.tid) {
      threads = [{ tid: args.tid, name: args.chart ?? `tid=${args.tid}`, year }];
    } else {
      const byTid = new Map();
      for (let page = 1; page <= args.pages; page++) {
        const url = `${BASE}/forumdisplay.php?fid=${args.fid}&page=${page}`;
        const html = await fetchHtml(url);
        for (const thread of extractChartThreads(html, year)) {
          if (!byTid.has(thread.tid)) byTid.set(thread.tid, thread);
        }
        console.error(`fid=${args.fid} page ${page}: ${byTid.size} chart threads so far`);
        await sleep(400);
      }
      threads = [...byTid.values()];
      // Same chart name may have several threads; keep the first (newest activity).
      const seenNames = new Set();
      threads = threads.filter((t) => {
        const key = t.name.toLowerCase();
        if (seenNames.has(key)) return false;
        seenNames.add(key);
        return true;
      });
    }
    if (args.limit) threads = threads.slice(0, args.limit);
    if (threads.length === 0) {
      throw new Error(
        `fid=${args.fid} 搵唔到 ${year} 年成員榜帖（標題格式「榜名 年份」）。` +
          "檢查 --fid／--year，或者用 --tid 指定。",
      );
    }

    const charts = [];
    const warnings = [];
    let detectedWeek = args.week;
    for (const thread of threads) {
      try {
        const result = await crawlThread(thread, {
          week: args.week, lastPages: args.lastPages,
        });
        detectedWeek = detectedWeek ?? result.week;
        warnings.push(...result.warnings);
        if (result.entries.length > 0) {
          charts.push({
            name: result.name, tid: result.tid,
            author: result.author, entries: result.entries,
          });
          console.error(
            `${result.name}: Week ${result.week}, ${result.entries.length} entries`,
          );
        } else {
          console.error(`${result.name}: no entries for Week ${args.week ?? "latest"}`);
        }
      } catch (err) {
        if (/Cloudflare blocked/.test(err.message)) throw err;
        warnings.push(`「${thread.name}」(tid=${thread.tid}) 抓取失敗：${err.message}`);
      }
      await sleep(400);
    }
    const foundNames = new Set(charts.map((c) => c.name.toLowerCase()));
    output = {
      year,
      week: detectedWeek,
      charts,
      missingCharts: threads
        .filter((t) => !foundNames.has(t.name.toLowerCase()))
        .map((t) => t.name),
      warnings,
    };
  }

  const json = JSON.stringify(output, null, 1) + "\n";
  if (args.out) {
    await writeFile(args.out, json);
    console.error(
      `Wrote ${args.out}: ${output.charts.length} charts, ` +
        `${output.charts.reduce((n, c) => n + c.entries.length, 0)} entries.`,
    );
  } else {
    process.stdout.write(json);
  }
  if (output.charts.length === 0) process.exitCode = 2;
}

main().catch((err) => {
  console.error(`Error: ${err instanceof Error ? err.message : err}`);
  process.exitCode = 1;
});
