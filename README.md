# CM會員共和榜聯榜計分系統

每週將 CM會員共和榜各會員榜（常規榜＋輪流榜）合併計分，產生聯榜 Top 10 同完整排名。

## 計分規則

- 每個會員榜只計頭 10 位：第 1 位 12 分、第 2 位 11 分……第 10 位 3 分；第 11 位打後 0 分，亦不計入榜數。
- 歌曲每週總分 = 各會員榜分數總和；冠軍冇額外加分。
- 同分排序：總分 → 冠軍次數 → 亞軍次數 → 季軍次數 → 榜數 → 最高單榜名次。
- 輪流榜與常規榜同分計算；欠交不扣分、不補分。
- 年度歌曲／歌手分 = 每週分數累計（合唱按 `song_artists.share` 分配）。

## 技術

- Next.js（App Router）+ TypeScript
- Supabase（Postgres + Row Level Security，公開唯讀）
- Vercel 部署

## 本機開發

```bash
npm install
cp .env.example .env.local   # 填入 Supabase URL 同 anon key
npm run dev
```

未設定環境變數時，首頁會顯示設定提示同計分規則，唔會出錯。

## Supabase 設定

1. 喺 [supabase.com](https://supabase.com) 建立 project（免費計劃即可）。
2. 執行 migration，二選一：
   - Dashboard → SQL Editor，貼上 `supabase/migrations/20261227000000_init.sql` 全文執行；或
   - 用 Supabase CLI：`supabase link --project-ref <ref>` 後 `supabase db push`。
3. 喺 Project Settings → API 取得 Project URL 同 `anon` public key，填入環境變數（見 `.env.example`）。
4. 入資料：`charts`（會員榜）、`artists`、`songs`、`song_artists`、`weeks`、`chart_entries`（每週各榜名次）。分數同排名由 `weekly_scores` / `weekly_ranking` view 自動計算，唔使人手計。

> 注意：migration 只開咗公開唯讀 policy。寫入需要 service role key 或之後再加管理員 policy；切勿將 service role key 放喺前端或 commit 入 repo。

## Vercel 部署

1. 將 repo 推上 GitHub。
2. 喺 [vercel.com](https://vercel.com) Import 該 GitHub repo（Framework 會自動偵測 Next.js）。
3. 喺 Project Settings → Environment Variables 加入：
   - `NEXT_PUBLIC_SUPABASE_URL`
   - `NEXT_PUBLIC_SUPABASE_ANON_KEY`
4. Deploy。之後每次 push 去 main 都會自動重新部署。

## 資料表一覽

| 表／View | 用途 |
| --- | --- |
| `charts` | 會員榜（regular／rotating） |
| `artists` / `songs` / `song_artists` | 歌手、歌曲、合唱份額 |
| `weeks` | 週數 |
| `chart_entries` | 每週各榜入榜名次（`points` 自動計算） |
| `week_charts` | 每週邊啲榜有交／欠交 |
| `weekly_scores` / `weekly_ranking` | 每週總分同排名（含同分排序） |
| `annual_song_scores` / `annual_artist_scores` | 年度累計 |

## 論壇導入／爬蟲

數據來源係論壇 **fid=28 成員榜發佈區**各成員自己嘅年度帖（標題格式「榜名 年份」，
例如 `SSN Chart 2026`）；fid=19 聯榜帖係人手整理，唔依賴佢做來源。

管理員頁（`/admin`）「論壇導入」有兩種模式：

- **單一成員榜**：揀榜＋週數，貼上該成員帖今週一樓嘅內容，解析預覽後導入。
- **整週多榜**：貼上多個榜嘅內容一次過導入。
- 亦可輸入帖連結嘗試自動抓取（`/api/forum-fetch`）。

解析邏輯喺 `lib/forum-parse.ts`：榜名別名、歌曲／歌手 canonicalisation
（反悔制→反悔掣、合唱歌手拆分等），同各榜格式（SSN 定寬欄、Garacy
`RK LW NW Songs - Singers`、Yan 本週／上週／走勢串、`1 歌名 — 歌手` 等）。

本機爬蟲直接爬 fid=28：掃帖子列表（預設 7 頁）抽榜名＋年份（排除總結／Awards），
逐帖抓最後幾頁，只取 OP 作者含 Week 週數嘅樓，排除簽名／引用／編輯行，輸出 JSON：

```bash
node scripts/crawl-forum.mjs --year 2026 --week 52 --out week52.json
node scripts/crawl-forum.mjs --tid 12345 --week 52          # 單一成員帖
node scripts/crawl-forum.mjs --text-file pasted.txt --chart "SSN Chart" --year 2026 --week 52
```

> **Cloudflare 限制**：cmusichart.com 有 Cloudflare 防護，伺服器／數據中心 IP
> （包括 Vercel）直接抓取通常會被擋（403「Just a moment…」），`/api/forum-fetch`
> 同爬蟲都會回報 `cloudflare_blocked`。住宅網絡本機跑可能抓到；抓唔到就喺瀏覽器
> 開成員帖、複製今週嗰樓，貼入管理員「論壇導入」單一成員榜模式，或者存成文字檔
> 用 `--text-file` 解析。爬蟲唔會登入、唔會發帖。
