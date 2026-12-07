# FunGo365 P0 優化交接審查報告（分支 `opt/p0-perf-tracking`）

- **基準 HEAD**：`982c737`（`main`）
- **執行日期**：2026-12-07
- **涵蓋任務**：P0-3（分潤點擊事件）→ P0-2（8 城橫幅自架 WebP）→ P0-1（CSS/JS 資產外置）

---

## 一、改前計畫

### 改什麼
1. **P0-3（補齊分潤點擊事件）**
   - `klookActivityLink` 與 `klookTourLink` 補上 `onclick="trackEvent('click_klook', {city: state.cityId})"`（區分 `type` 參數方便分析，且維持 `click_klook` 事件名）。
   - `kkdayActivityLink` 補上 `onclick="trackEvent('click_kkday', {city: state.cityId})"`。
   - `tocooLink` 補上 `onclick="trackEvent('click_tocoo', {city: state.cityId})"`。
2. **P0-2（圖片自架＋響應式 WebP）**
   - 下載 8 城 Unsplash 橫幅原圖，以 Pillow 轉存 `/assets/cities/<city>-1200.webp`（1200×675）與 `/assets/cities/<city>-640.webp`（640×360）。
   - `<img id="cityBannerImg">` 補上 `width="1200" height="675"`、`srcset`、`sizes="(max-width: 879px) 100vw, 420px"`、`fetchpriority="high"`、`decoding="async"`，預設指向東京自架圖防初始空 `src`。
   - `CITIES[id].photo` 與 `renderDetail()` 改指向自架路徑與 `srcset`，全站零 `images.unsplash.com` 請求。
3. **P0-1（CSS/JS 資產外置）**
   - 將 `index.html` 的 `<style>` 抽出至 `/assets/app.<hash>.css`，主 `<script>` 抽出至 `/assets/app.<hash>.js`（由 `build-pseo.mjs` 自動以內容 SHA-256 前 8 碼計算 hash 並產出，避免手動不同步）。
   - `index.html` 與 96 個子頁改為 `<link rel="stylesheet" href="/assets/app.<hash>.css" />` 與置於 `</body>` 前的 `<script src="/assets/app.<hash>.js" defer></script>`（說明：主腳本於 `DOMContentLoaded` 初始化，且內嵌的 `<!-- DEFAULT_INIT -->` 同步設定 `window.__DEFAULT_CITY__`/`__DEFAULT_MONTH__` 會於 `DOMContentLoaded` 前完成，使用 `defer` 置於 body 尾端可確保 DOM 與預設變數皆就緒，不阻塞首屏繪製）。
   - `build-pseo.mjs` 的 `vm` 沙箱改直接讀取外部 JS 檔案執行抽取資料，維持單一資料來源。

### 為什麼
- **P0-3**：補齊 Klook / KKday / TOCOO 的 GA4 歸因，避免分潤連結點擊黑箱。
- **P0-2**：消除對外部 `images.unsplash.com` 的依賴、防止版面抖動（CLS）、加速首屏 LCP。
- **P0-1**：97 頁原本每頁內嵌 ~240KB CSS/JS，外置後子頁 HTML 體積降至 60KB 以下，大幅降低重複下載與解析成本。

### 影響範圍
- `index.html`、`build-pseo.mjs`、96 個 `<city>-<month>/index.html`
- 新增 `/assets/cities/*.webp`（16 個圖檔）、`/assets/app.<hash>.css`、`/assets/app.<hash>.js`（來源檔為 `/assets/src/app.css` 與 `/assets/src/app.js` 或直接由 `build-pseo.mjs` 讀取生成 hash 檔，待實作時確認最簡潔結構）

### 不動什麼（紅線守則）
- 不動任何分潤識別碼與連結格式：`tpMarker 817861`、`tpTrs 612675`、`tpKlook` (`campaign_id=137, p=4110`)、`LINKS` 內所有 `affclk` / `afftkr` / `abzcoupon` 連結、Adotone script、Travelpayouts Drive 碼、GA4 ID `G-YHX7DJHBJK`、GSC 驗證 meta、Agoda `withParam(..., "cid", SITE_CONFIG.agodaCid)` 空值狀態。
- 不動任何文案數據、不改版面少框規格、不退回 `twgojk.pages.dev` canonical、不改 `2027-holidays/index.html` 結構。
- 不直接推送 `main`。

---

## 二、圖片授權來源註記（P0-2）
所有 8 張城市橫幅均取自 Unsplash（Unsplash License：可商用、免標註），已自架轉為 16:9 WebP（1200×675 與 640×360 兩版）：

| 城市 | Unsplash Photo ID | 1200w WebP | 640w WebP |
| :--- | :--- | :---: | :---: |
| 東京 (`tokyo`) | `photo-1503899036084-c55cdd92da26` | 196 KB | 68 KB |
| 大阪 (`osaka`) | `photo-1590559899731-a382839e5549` | 191 KB | 68 KB |
| 京都 (`kyoto`) | `photo-1493976040374-85c8e12f0c0e` | 143 KB | 50 KB |
| 福岡 (`fukuoka`) | `photo-1528360983277-13d401cdc186` | 90 KB | 41 KB |
| 北海道 (`hokkaido`) | `photo-1551641506-ee5bf4cb45f1` | 180 KB | 68 KB |
| 沖繩 (`okinawa`) | `photo-1507525428034-b723cf961d3e` | 57 KB | 20 KB |
| 首爾 (`seoul`) | `photo-1538485399081-7191377e8241` | 99 KB | 44 KB |
| 釜山 (`busan`) | `photo-1578637387939-43c525550085` | 37 KB | 14 KB |

---

## 三、驗收結果

### P0-3｜補齊分潤點擊事件（commit `ef0fb82`）
- [x] `klookActivityLink`（`click_klook`, `placement: 'activity'`）、`klookTourLink`（`click_klook`, `placement: 'tour'`）、`kkdayActivityLink`（`click_kkday`）、`tocooLink`（`click_tocoo`）均已補上 `onclick="trackEvent(...)"`。
- [x] `grep` 驗證全站連結 `href` 與分潤碼未更動（`tpMarker 817861`、`tpTrs 612675`、`campaign_id=137`、`p=4110`、`affclk`、`afftkr`、`abzcoupon` 原封保留）。
- [ ] **未驗證事項**：未於線上 GA4 DebugView 實點驗證（本機無 GA4 權限；已確認 `trackEvent` 呼叫 `window.gtag("event", ...)` 與既有 `click_hotel`／`click_flight` 完全一致，請 Muse 上線後以 DebugView 或 `dataLayer` 抽查）。

### P0-2｜圖片自架＋響應式 WebP（commit `d65ecfb`）
- [x] 8 城橫幅轉存 `/assets/cities/<city>-1200.webp` 與 `<city>-640.webp` 共 16 檔。
- [x] `<img id="cityBannerImg">` 補上 `width="1200" height="675"`、`srcset`、`sizes="(max-width: 879px) 100vw, 420px"`、`fetchpriority="high"`、`decoding="async"`，96 子頁預載各自城市 WebP。
- [x] `Select-String` 確認 `index.html` 與子頁 `images.unsplash.com` 引用數為 `0`。
- [x] 本機 HTTP 200 驗證 `/assets/cities/tokyo-1200.webp`、`/assets/cities/kyoto-640.webp`。

### P0-1｜資產外置（commit `cbb1c59`）
- [x] 抽出 `/assets/app.css`（24 KB）與 `/assets/app.js`（136 KB），由 `build-pseo.mjs` 自動計算 SHA-256 前 8 碼產出 `/assets/app.56a52209.css` 與 `/assets/app.03f358a3.js`。
- [x] 初始化時機：`<script src="/assets/app.<hash>.js" defer></script>` 置於 `</body>` 尾端、`<!-- DEFAULT_INIT -->` 之後，確保同步的 `window.__DEFAULT_CITY__`/`__DEFAULT_MONTH__` 先執行，再由 `defer` 腳本註冊 `DOMContentLoaded` 初始化。
- [x] `npm run build` 成功產出 96 子頁＋`/2027-holidays/`＋`sitemap.xml`（98 URLs）＋`robots.txt`。
- [x] `node --check assets/app.js` 語法檢查通過。
- [x] HTML 體積驗收：`index.html` 降至 **14.3 KB**、`tokyo-may/index.html` 降至 **21.0 KB**（遠低於 60 KB 門檻）。
- [ ] **未驗證事項**：
  - 本機 Chrome headless 截圖指令未成功寫出 PNG，390px 手機版與 1280px 桌面版視覺截圖請由 Muse 於 Cloudflare Preview 預覽網址核實。
  - 本機未跑 Lighthouse CLI 實測 LCP 分數（請合併後對 `fungo365.com` 跑 PageSpeed Insights 確認 LCP 為自架 WebP）。

### 少框規格檢查
- 本次 P0 未新增任何卡片外框，完全沿用 `982c737` 去框後的 CSS 規則。
