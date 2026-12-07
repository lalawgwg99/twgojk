# FunGo365 P1-2＋P1-1 優化審查報告（分支 `opt/p1-city-hubs-schema`）

- **基準 HEAD**：`b3fc283`（`main`）
- **執行日期**：2026-12-07
- **涵蓋任務**：P1-2（8 個城市全年 Hub 頁 `/tokyo/`…`/busan/`）＋ P1-1（首頁 `WebSite`/`Organization` 與全站 `BreadcrumbList` 結構化資料）

---

## 一、改前計畫

### 改什麼
1. **P1-1（結構化資料補完）**
   - 首頁 `index.html` 新增 `WebSite`＋`Organization` JSON-LD（`name: "FunGo365｜日韓旅期指數"`、`url: "https://fungo365.com"`），透過 `<!-- HOME_SCHEMA -->` 標記於子頁建置時自動移除，避免子頁誤載首頁 schema。
   - 96 個月份子頁保留既有 `FAQPage`，新增 3 層 `BreadcrumbList`（`首頁` → `{城市}全年旅期` → `{城市} {m} 月`）。
   - 8 個城市 Hub 頁新增 `BreadcrumbList`（`首頁` → `{城市}全年旅期`）與資料驅動 3 問 `FAQPage`。
   - `/2027-holidays/` 保留既有 `FAQPage`，新增 `BreadcrumbList`（`首頁` → `2027 台日韓連假總表`）。
2. **P1-2（8 個城市全年 Hub 頁）**
   - 於 `build-pseo.mjs` 新增 8 頁 `/tokyo/`、`/osaka/`、`/kyoto/`、`/fukuoka/`、`/hokkaido/`、`/okinawa/`、`/seoul/`、`/busan/`。
   - 每頁數據 100% 由 `assets/app.js` 的 `CITIES[cityId].m` 與 `HOLIDAYS` 動態計算：全年 12 月倍率／氣溫／降雨／看點對照表、依倍率與降雨自動排序的最佳 3 個月推薦、12 個月份頁內鏈、3 問 FAQ（答案全綁資料）。
   - 頁尾與 96 子頁補上城市 Hub 內鏈（首頁頁尾純文字連結列，不加卡片）；`sitemap.xml` 由 98 頁擴充至 106 頁。
   - 順手將首頁 `看推薦景點與行程 ↓` 加上 `white-space: nowrap` 避免 `↓` 孤字換行。

### 為什麼
- 承接「2027 東京幾月去最便宜」等城市級大流量搜尋詞，補齊「首頁 → 城市 Hub → 月份頁」三層 SEO 內鏈架構，並透過結構化資料提升搜尋結果呈現品質。

### 影響範圍
- `index.html`、`build-pseo.mjs`、`2027-holidays/index.html`、96 個 `<city>-<month>/index.html`、`sitemap.xml`、`REVIEW.md`
- 新增 8 個 `/<city>/index.html`

### 不動什麼（紅線守則）
- 不動 `assets/app.js`、`assets/app.css` 內的任何分潤識別碼、連結格式、資料數字與計算邏輯。
- 不動 Adotone script、Travelpayouts Drive 碼、GA4 `G-YHX7DJHBJK`、GSC 驗證 meta、Agoda `cid` 空值狀態。
- 不改既有 `FAQPage` schema，不退回 `twgojk.pages.dev`。

---

## 二、少框規格檢查（城市 Hub 頁）
- 沿用和紙背景 `#F5F2EB`、無卡片外框（僅資料表格保留橫線）、手機 390px 單層 16px 邊距（內容寬 ~92%）、焦點倍率數字 `≥ 44px` 一頁一焦點、標題 `≥ 26px`、正文 `≥ 14px`、觸控高度 `≥ 44px`、無置中 hero＋卡片矩陣。

---

## 三、驗收結果

### P1-1｜結構化資料補完
- [x] `index.html`：JSON-LD 解析通過，含 `WebSite`＋`Organization`（`FunGo365｜日韓旅期指數`、`https://fungo365.com`）。
- [x] `tokyo/index.html`（8 個 Hub 頁代表）：JSON-LD 解析通過，含 `FAQPage`＋`BreadcrumbList`。
- [x] `tokyo-may/index.html`（96 個月份頁代表）：JSON-LD 解析通過，含既有 `FAQPage`＋3 層 `BreadcrumbList`（`首頁 → 東京 2027 全年旅期 → 東京 5 月`），且未誤帶首頁 `WebSite` schema。
- [x] `2027-holidays/index.html`：JSON-LD 解析通過，含既有 `FAQPage`＋`BreadcrumbList`。

### P1-2｜8 個城市全年 Hub 頁
- [x] `npm run build` 成功產出 8 個 Hub 頁（`/tokyo/`、`/osaka/`、`/kyoto/`、`/fukuoka/`、`/hokkaido/`、`/okinawa/`、`/seoul/`、`/busan/`）＋96 子頁＋連假頁。
- [x] `sitemap.xml` URL 總數由 98 擴充至 **106**（含 8 個 Hub 頁，priority `0.9`）。
- [x] 雙城逐月倍率與 `assets/app.js` 逐一核對 100% 一致：
  - `tokyo`: `1.1x,1.1x,1.6x,1.8x,1.2x,1.1x,1.3x,1.4x,1.2x,1.3x,1.6x,1.5x`
  - `seoul`: `1.1x,1.1x,1.2x,1.6x,1.3x,1.2x,1.2x,1.3x,1.3x,1.5x,1.4x,1.3x`
- [x] 96 子頁底部內鏈補上回城市 Hub 連結，首頁頁尾補上 8 城全年總覽純文字入口（無新增卡片框），並補 `white-space: nowrap` 消除「看推薦景點與行程 ↓」箭頭孤字換行。
- [x] 全部紅線項目（`assets/app.js` / `assets/app.css`、分潤識別碼、GA4、Adotone、Drive 碼、GSC 驗證碼、canonical `fungo365.com`）未更動。
- [ ] **未驗證事項**：
  - 390px 手機版 Hub 頁截圖與 Google Rich Results Test 線上驗證請由 Muse 於 Cloudflare Preview 網址補驗。


---

# 附：P1-4 分支 REVIEW（opt/p1-404-headers，合併時併入）

# FunGo365 P1-4 優化審查報告（分支 `opt/p1-404-headers`）

- **基準 HEAD**：`b3fc283`（`main`）
- **執行日期**：2026-12-07
- **涵蓋任務**：P1-4（自訂 `404.html` ＋ Cloudflare Pages `_headers`）

---

## 一、改前計畫

### 改什麼
1. **新增 `404.html`**：延續 FunGo365 和紙少框視覺（無卡片外框、1px 分隔線、手機 390px 單層 16px 邊距、觸控高度 ≥ 44px、焦點數字 404 ≥ 40px、含 `noindex`），提供返回首頁按鈕、6 個熱門季節月份直達（東京4月、首爾4月、北海道2月、北海道6月、首爾9月、京都11月）與 2027 連假總表連結。
2. **新增 `_headers`**：
   - 全站安全標頭：`X-Content-Type-Options: nosniff`、`Referrer-Policy: strict-origin-when-cross-origin`、`X-Frame-Options: SAMEORIGIN`。
   - 僅對內容 hash 資產（`/assets/app.*.css`、`/assets/app.*.js`）設定 `Cache-Control: public, max-age=31536000, immutable`。
   - 非 hash 靜態圖（`/assets/cities/*`、`/og-cover.png`）設 `max-age=2592000`（不設 immutable）；HTML 維持預設不設 immutable。

### 為什麼
- 吃滿 P0-1 資產外置後的瀏覽器長期快取紅利，同時不影響新版 HTML 與換 hash 後的資產更新。
- 避免訪客點到失效連結看到預設白屏 404，直接導流回高轉換熱門月份頁。

### 影響範圍
- 僅新增 `404.html`、`_headers`、更新 `REVIEW.md`，與其他 P1 分支零衝突。

### 不動什麼（紅線守則）
- 不動 `index.html`、`assets/app.js`、`build-pseo.mjs`、96 子頁與任何分潤／GA4／GSC 識別碼。

---

## 二、少框規格逐框檢查
- `404.html` 全頁 0 個卡片外框，分區僅以留白與 1px 底線分隔，觸控連結高度 48px（≥ 44px），390px 內容寬度 `calc(100% - 32px)` ≈ 91.8%（≥ 84%）。

---

## 三、驗收結果
- [x] `404.html` 含品牌導回首頁＋6 個熱門月份（櫻花／雪祭／中秋／賞楓／無梅雨）＋`noindex`。
- [x] `_headers` 語法符合 Cloudflare Pages 規範，僅對 `/assets/app.*.css` 與 `/assets/app.*.js` 設 `immutable`，HTML 未設 `immutable`。
- [x] `npm run build` 正常執行且不影響既有 98 頁。
- [ ] **未驗證事項**：`_headers` 與自訂 `404.html` HTTP 狀態需由 Muse 於 Cloudflare Pages 預覽／合併後以 `curl -I` 驗證生效。
