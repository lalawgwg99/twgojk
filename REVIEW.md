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
