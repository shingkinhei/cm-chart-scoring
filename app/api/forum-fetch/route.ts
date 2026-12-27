import { NextResponse } from "next/server";

// Fetch a CM forum thread server-side and return its post text.
//
// NOTE: cmusichart.com sits behind Cloudflare; datacenter IPs (including
// Vercel) usually get a 403 "Just a moment…" challenge. In that case we
// return code "cloudflare_blocked" and the admin UI falls back to pasting
// the thread text manually.

const BROWSER_UA =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 " +
  "(KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";

function decodeEntities(html: string): string {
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

function htmlToText(html: string): string {
  let text = html
    .replace(/<script[\s\S]*?<\/script>/gi, "")
    .replace(/<style[\s\S]*?<\/style>/gi, "")
    .replace(/<!--[\s\S]*?-->/g, "");
  // Discuz post bodies: <td class="t_f" id="postmessage_123">…</td>
  const posts = [...text.matchAll(/<td[^>]*class="t_f"[^>]*>([\s\S]*?)<\/td>/gi)].map(
    (m) => m[1],
  );
  if (posts.length > 0) text = posts.join("\n\n");
  text = text
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/(?:p|div|tr|li|h\d)>/gi, "\n")
    .replace(/<\/t[dh]>/gi, "\t")
    .replace(/<[^>]+>/g, "");
  text = decodeEntities(text);
  return text
    .split("\n")
    .map((line) => line.replace(/[ \t]+/g, " ").trim())
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

export async function POST(request: Request) {
  let url: string;
  try {
    const body = (await request.json()) as { url?: string };
    url = (body.url ?? "").trim();
  } catch {
    return NextResponse.json(
      { error: "請求格式錯誤。", code: "bad_request" },
      { status: 400 },
    );
  }

  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return NextResponse.json(
      { error: "URL 格式唔正確。", code: "bad_url" },
      { status: 400 },
    );
  }
  if (
    !/(^|\.)cmusichart\.com$/i.test(parsed.hostname) ||
    !/\/(?:discuz\/)?(?:viewthread|forumdisplay)\.php$/i.test(parsed.pathname)
  ) {
    return NextResponse.json(
      {
        error: "只支援 cmusichart.com 嘅 viewthread／forumdisplay 連結。",
        code: "unsupported_url",
      },
      { status: 400 },
    );
  }

  let response: Response;
  try {
    response = await fetch(parsed.toString(), {
      headers: {
        "User-Agent": BROWSER_UA,
        Accept: "text/html,application/xhtml+xml",
        "Accept-Language": "zh-HK,zh-TW;q=0.9,zh;q=0.8,en;q=0.7",
      },
      redirect: "follow",
      signal: AbortSignal.timeout(15000),
    });
  } catch (err) {
    return NextResponse.json(
      {
        error: `抓取失敗：${err instanceof Error ? err.message : "網絡錯誤"}。請改為手動貼上帖文內容。`,
        code: "fetch_failed",
      },
      { status: 502 },
    );
  }

  const html = await response.text();
  const cloudflare =
    response.status === 403 ||
    response.status === 503 ||
    /just a moment|cf-challenge|challenge-platform|verify you are human/i.test(html);
  if (cloudflare) {
    return NextResponse.json(
      {
        error:
          "論壇有 Cloudflare 防護，伺服器直接抓取被擋（403）。" +
          "請喺瀏覽器開帖、全選複製各會員榜內容，再貼落下面文字框解析。",
        code: "cloudflare_blocked",
      },
      { status: 502 },
    );
  }
  if (!response.ok) {
    return NextResponse.json(
      {
        error: `論壇回應 HTTP ${response.status}，抓取唔到。請改為手動貼上帖文內容。`,
        code: "http_error",
      },
      { status: 502 },
    );
  }

  const titleMatch = html.match(/<title>([\s\S]*?)<\/title>/i);
  const title = titleMatch ? decodeEntities(titleMatch[1]).trim() : "";
  const text = htmlToText(html);
  if (!text) {
    return NextResponse.json(
      { error: "抓到頁面但抽唔到帖文內容，請改為手動貼上。", code: "empty" },
      { status: 502 },
    );
  }
  return NextResponse.json({ title, text });
}
