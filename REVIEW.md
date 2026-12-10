# FunGo365 優化審查報告（分支 `opt/content-cta-nav`）

- **基準 HEAD**：`ac19d4a`（`main`）
- **執行日期**：2026-12-10
- **涵蓋任務**：
  1. 為 10 篇 `/column/*` 專欄與 56 頁 `/holidays/*` 連假×城市頁補上單一來源的文字分潤 CTA（Klook／KKday／TOCOO／eSIM）與 GA4 事件。
  2. 為 `/column/`、`/holidays/*`、`/2027-holidays/` 與 `/tools/overseas-card-calculator/` 頂部補上 1 行極簡全站導覽（`旅期月曆`｜`2027 連假`｜`旅人專欄`｜`刷卡試算`）。

---

## 一、改前計畫

### 改什麼
1. **`build-pseo.mjs`**：
   - 自 `assets/app.js` 沙箱額外匯出 `LINKS` 與 `tpKlook`（單一來源，零手寫分潤碼）。
   - 新增極簡頂部 1 行導覽 `siteTopNav(activeKey)`（1px 底線、無外框、觸控 ≥ 44px）並置入專欄頁、專欄總覽、56 頁連假×城市頁與 `/2027-holidays/`。
   - 新增無框文字分潤列 `affiliateTextStrip(cityId)` 並置入 10 篇專欄文末與 56 頁連假×城市頁文末：含 Klook 門票體驗、KKday 行程、TOCOO 租車（韓國頁自動隱藏）、Klook eSIM、六仔電訊 eSIM，全數帶 `rel="noopener noreferrer sponsored"`、`target="_blank"` 與 GA4 `gtag('event', ...)` 歸因，並附分潤揭露文字。
2. **`tools/overseas-card-calculator/index.html`**：
   - 頂部補上同款 1 行極簡全站導覽，頁尾補上日韓 eSIM 順手比價連結（不改既有計算邏輯與 10 張信用卡資料）。

### 為什麼
- 新上線的 66 篇高搜尋量專欄與連假子頁原本沒有直接變現出口，自然搜尋訪客看完離開即流失；補上極簡文字連結與頂部導覽，同時拉高單頁變現率與站內留存。

### 影響範圍
- `build-pseo.mjs`、`tools/overseas-card-calculator/index.html`、`/column/*`（11 頁）、`/holidays/*`（56 頁）、`/2027-holidays/index.html`、`REVIEW.md`。

### 不動什麼（紅線守則）
- 不動 `index.html`、`assets/app.js`、`assets/app.css`、96 個城市月份頁、8 個城市 Hub 頁、任何分潤識別碼與連結格式、GA4 ID、Adotone script、Drive 碼、GSC 驗證碼、Agoda `cid` 空值狀態。

---

## 二、少框規格檢查
- 頂部導覽與分潤 CTA 皆採 0 卡片框設計，僅以 1px 底線與留白分區，連結觸控高度 ≥ 44px，手機 390px 自動折行／無水平溢出。

---

## 三、驗收結果
- [x] `npm run build` 成功產出 174 頁（8 Hub ＋ 96 月份 ＋ 10 專欄 ＋ 56 連假×城市 ＋ 連假總表 ＋ 刷卡試算器）。
- [x] 分潤連結 100% 從 `assets/app.js` 沙箱匯出 `LINKS` 與 `tpKlook`，未改動任何紅線識別碼（`817861`／`612675`／`137`／`4110`／`affclkr`／`afflnk`／`afftkr`／`abzcoupon`）。
- [x] 抽查確認：日本頁（`column/golden-week-2027/`、`holidays/labor-day-tokyo/`）完整顯示 Klook、KKday、TOCOO、eSIM 與 GA4 事件；韓國頁（`column/seoul-october/`、`holidays/mid-autumn-seoul/`）自動隱藏 TOCOO、正確帶入 `LINKS.kkday_kr` 與韓國 eSIM。
- [x] 頂部 1 行極簡導覽（`.site-nav`，觸控高度 44px、無卡片框）已覆蓋專欄、專欄總覽、56 頁連假×城市、`/2027-holidays/` 與 `/tools/overseas-card-calculator/`。
- [ ] **未驗證事項**：390px 手機版頂部導覽與文末分潤列視覺截圖、GA4 DebugView 實點事件待合併部署後由 Muse 核實。
