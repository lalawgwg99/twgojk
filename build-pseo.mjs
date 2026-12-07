import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import crypto from "node:crypto";

// ============================================================================
// CONFIGURATION (換自訂網域時，只需改這一行或傳入環境變數 SITE_URL 再執行 npm run build)
// ============================================================================
const SITE_URL = (process.env.SITE_URL || "https://fungo365.com").replace(/\/$/, "");
const TARGET_YEAR = 2027;

const MONTH_SLUGS = [
  "january", "february", "march", "april", "may", "june",
  "july", "august", "september", "october", "november", "december"
];

// ============================================================================
// 0. HASHED EXTERNAL ASSETS (Single Source of Truth: assets/app.css & assets/app.js)
// ============================================================================
const assetsDir = path.resolve("assets");
const cssSrc = fs.readFileSync(path.join(assetsDir, "app.css"), "utf8");
const jsSrc = fs.readFileSync(path.join(assetsDir, "app.js"), "utf8");
// 正規化換行後再 hash，避免 Windows(CRLF)/Linux(LF) 算出不同檔名造成全站 churn
const cssHash = crypto.createHash("sha256").update(cssSrc.replace(/\r\n/g, "\n")).digest("hex").slice(0, 8);
const jsHash = crypto.createHash("sha256").update(jsSrc.replace(/\r\n/g, "\n")).digest("hex").slice(0, 8);
const cssFile = `app.${cssHash}.css`;
const jsFile = `app.${jsHash}.js`;

for (const f of fs.readdirSync(assetsDir)) {
  if (/^app\.[0-9a-f]{8}\.(css|js)$/.test(f) && f !== cssFile && f !== jsFile) {
    fs.unlinkSync(path.join(assetsDir, f));
  }
}
fs.writeFileSync(path.join(assetsDir, cssFile), cssSrc, "utf8");
fs.writeFileSync(path.join(assetsDir, jsFile), jsSrc, "utf8");

let template = fs.readFileSync(path.resolve("index.html"), "utf8")
  .replace(/\/assets\/app\.[0-9a-f]{8}\.css/g, `/assets/${cssFile}`)
  .replace(/\/assets\/app\.[0-9a-f]{8}\.js/g, `/assets/${jsFile}`);
fs.writeFileSync(path.resolve("index.html"), template, "utf8");

// Single Source of Truth: extract CITIES, SEASON_GUIDES, MONTH_GUIDES, HOLIDAYS directly from assets/app.js
const sandbox = {
  window: { addEventListener: () => {}, location: { host: "fungo365.com", href: SITE_URL, search: "" }, history: { replaceState: () => {} } },
  document: { getElementById: () => null, createElement: () => ({}), head: { appendChild: () => {} } },
  URL, URLSearchParams, Date, Math, Set, Array, Object, String, Number, JSON,
  localStorage: { getItem: () => null, setItem: () => {} },
  fetch: () => Promise.resolve({ ok: false })
};
vm.createContext(sandbox);
vm.runInContext(
  jsSrc + "\nthis.__EXPORTS__ = { CITIES, SEASON_GUIDES, MONTH_GUIDES, HOLIDAYS, LEAVE_HACKS, getSeasonKey };",
  sandbox
);
const { CITIES, SEASON_GUIDES, MONTH_GUIDES, HOLIDAYS, LEAVE_HACKS, getSeasonKey } = sandbox.__EXPORTS__;

function getHolidaysForMonth(country, year, monthIdx) {
  const mStart = new Date(year, monthIdx, 1);
  const mEnd = new Date(year, monthIdx + 1, 0);
  const hits = [];
  for (const h of HOLIDAYS) {
    if (h.country !== country && h.country !== "TW") continue;
    if (!h.rec) {
      const [sy, sm, sd] = h.s.split("-").map(Number);
      const [ey, em, ed] = h.e.split("-").map(Number);
      const hs = new Date(sy, sm - 1, sd);
      const he = new Date(ey, em - 1, ed);
      if (hs <= mEnd && he >= mStart) hits.push({ ...h, range: `${sm}/${sd}–${em}/${ed}` });
    } else {
      const [sm, sd] = h.s.split("-").map(Number);
      const [em, ed] = h.e.split("-").map(Number);
      for (const y of [year - 1, year, year + 1]) {
        const hs = new Date(y, sm - 1, sd);
        const he = new Date(em < sm ? y + 1 : y, em - 1, ed);
        if (hs <= mEnd && he >= mStart) {
          hits.push({ ...h, range: `${sm}/${sd}–${em}/${ed}` });
          break;
        }
      }
    }
  }
  return hits;
}

const urls = [`${SITE_URL}/`, `${SITE_URL}/2027-holidays/`];
let count = 0;

// ============================================================================
// 1. GENERATE 96 RICH STATIC pSEO PAGES (8 CITIES x 12 MONTHS)
// ============================================================================
for (const [cityId, city] of Object.entries(CITIES)) {
  const countryLabel = city.country === "JP" ? "日本" : "韓國";
  for (let mIdx = 0; mIdx < 12; mIdx++) {
    const mNum = mIdx + 1;
    const mSlug = MONTH_SLUGS[mIdx];
    const dirSlug = `${cityId}-${mSlug}`;
    const pageUrl = `${SITE_URL}/${dirSlug}/`;
    const [low, high, rainPct, basePrice, wear, bonus] = city.m[mIdx];
    const sk = getSeasonKey(mIdx);
    const guide = (MONTH_GUIDES[cityId] && MONTH_GUIDES[cityId][mIdx]) || SEASON_GUIDES[cityId][sk];
    const monthHolidays = getHolidaysForMonth(city.country, TARGET_YEAR, mIdx);

    const pageTitle = `${TARGET_YEAR} ${city.name} ${mNum} 月旅遊避雷日曆｜連假、房價水位、必遊景點與 3 日行程｜FunGo365`;
    const pageDesc = `${TARGET_YEAR} 年 ${mNum} 月去${city.name}會撞連假或買貴嗎？平均氣溫 ${low}–${high}°C、降雨率 ${rainPct}%、基準住宿約平季 ${basePrice} 倍。附當季必遊景點、3 日行程與機酒預算試算。`;

    const holidaySummary = monthHolidays.length
      ? monthHolidays.map(h => `${h.range} ${h.name}`).join("；")
      : `本月份沒有重疊大型${countryLabel}或台灣國定連假，旅遊步調與房價相對平穩。`;

    const faqJson = {
      "@context": "https://schema.org",
      "@type": "FAQPage",
      "mainEntity": [
        {
          "@type": "Question",
          "name": `${TARGET_YEAR} 年 ${mNum} 月去${city.name}會撞到連假嗎？`,
          "acceptedAnswer": { "@type": "Answer", "text": holidaySummary }
        },
        {
          "@type": "Question",
          "name": `${city.name} ${mNum} 月天氣與穿衣怎麼準備？`,
          "acceptedAnswer": { "@type": "Answer", "text": `${city.name} ${mNum} 月平均氣溫 ${low}–${high}°C，降雨機率約 ${rainPct}%，建議準備「${wear}」。` }
        },
        {
          "@type": "Question",
          "name": `${city.name} ${mNum} 月有哪些必遊景點與限定看點？`,
          "acceptedAnswer": { "@type": "Answer", "text": `當季看點包含：${bonus}。推薦必訪：${guide.spots.map(s => s[0]).join("、")}。${guide.note ? ` ${guide.note}` : ""}` }
        }
      ]
    };

    const seoHead = `<script type="application/ld+json">${JSON.stringify(faqJson)}</script>`;

    const monthLinks = MONTH_SLUGS.map((slug, idx) =>
      `<a href="/${cityId}-${slug}/" style="color:inherit;text-decoration:underline;text-underline-offset:4px;">${city.name}${idx + 1}月</a>`
    ).join(" · ");

    const otherCityLinks = Object.entries(CITIES)
      .filter(([id]) => id !== cityId)
      .map(([id, c]) => `<a href="/${id}-${mSlug}/" style="color:inherit;text-decoration:underline;text-underline-offset:4px;">${c.name}${mNum}月</a>`)
      .join(" · ");

    // Rich static editorial content (600+ chars unique per page for strong Google indexing)
    const seoContent = `
  <article class="wrap" style="padding:0 22px 56px;font-size:0.84rem;color:rgba(26,26,24,0.72);line-height:1.85;">
    <div style="border-top:1px solid rgba(26,26,24,0.12);padding-top:32px;max-width:860px;margin:0 auto;">
      <h2 class="font-serif" style="font-size:1.15rem;color:#1A1A18;margin:0 0 12px;">${TARGET_YEAR} 年 ${mNum} 月${city.name}旅遊完整避雷與行程摘要</h2>
      <p style="margin:0 0 14px;">計畫在 <strong>${TARGET_YEAR} 年 ${mNum} 月</strong>前往${countryLabel}${city.name}自由行？本月歷史平均氣溫為 <strong>${low}–${high}°C</strong>（著裝建議：${wear}），降雨機率約 <strong>${rainPct}%</strong>，基準住宿水位約為平季 <strong>${basePrice} 倍</strong>。當季限定看點：<strong>${bonus}</strong>。</p>
      <h3 class="font-serif" style="font-size:0.96rem;color:#1A1A18;margin:18px 0 6px;">一、${TARGET_YEAR} 年 ${mNum} 月台／${countryLabel}連假提醒</h3>
      <p style="margin:0 0 14px;">${holidaySummary}</p>
      <h3 class="font-serif" style="font-size:0.96rem;color:#1A1A18;margin:18px 0 6px;">二、${city.name} ${mNum} 月必追限定與必遊景點</h3>
      ${guide.note ? `<p style="margin:0 0 10px;"><strong>${mNum} 月提醒：</strong>${guide.note}</p>` : ""}
      <ul style="margin:0 0 14px;padding-left:20px;">
        ${guide.highlights.map(([k, v]) => `<li><strong>${k}</strong>：${v}</li>`).join("\n        ")}
        ${guide.spots.map(([k, v]) => `<li><strong>必遊地標｜${k}</strong>：${v}</li>`).join("\n        ")}
      </ul>
      <h3 class="font-serif" style="font-size:0.96rem;color:#1A1A18;margin:18px 0 6px;">三、${city.name} ${mNum} 月建議 3 日行程節奏</h3>
      <ul style="margin:0 0 20px;padding-left:20px;">
        ${guide.itinerary.map(([d, v]) => `<li><strong>${d}</strong>：${v}</li>`).join("\n        ")}
      </ul>
      <div style="padding-top:16px;border-top:1px dashed rgba(26,26,24,0.14);font-size:0.8rem;">
        <div style="margin-bottom:8px;"><strong>${city.name}全年指南：</strong>${monthLinks}</div>
        <div><strong>${mNum} 月其他日韓城市：</strong>${otherCityLinks} · <a href="/2027-holidays/" style="color:inherit;text-decoration:underline;text-underline-offset:4px;">2027連假總表</a> · <a href="/" style="color:inherit;text-decoration:underline;text-underline-offset:4px;">返回首頁</a></div>
      </div>
    </div>
  </article>`;

    const defaultInit = `<script>window.__DEFAULT_CITY__="${cityId}";window.__DEFAULT_YEAR__=${TARGET_YEAR};window.__DEFAULT_MONTH__=${mIdx};</script>`;

    let html = template
      .replace(/<title>[\s\S]*?<\/title>/, `<title>${pageTitle}</title>`)
      .replace(/<meta name="description" content="[^"]*"\s*\/?>/, `<meta name="description" content="${pageDesc}" />`)
      .replace(/<link rel="canonical" href="[^"]*"\s*\/?>/, `<link rel="canonical" href="${pageUrl}" />`)
      .replace(/<meta property="og:title" content="[^"]*"\s*\/?>/, `<meta property="og:title" content="${pageTitle}" />`)
      .replace(/<meta property="og:description" content="[^"]*"\s*\/?>/, `<meta property="og:description" content="${pageDesc}" />`)
      .replace(/<meta property="og:image" content="[^"]*"\s*\/?>/, `<meta property="og:image" content="${SITE_URL}/og-cover.png" />`)
      .replace(/src="\/assets\/cities\/tokyo-1200\.webp"/, `src="${city.photo}"`)
      .replace(/srcset="\/assets\/cities\/tokyo-640\.webp 640w, \/assets\/cities\/tokyo-1200\.webp 1200w"/, `srcset="${city.photo640} 640w, ${city.photo} 1200w"`)
      .replace(/alt="東京城市實景"/, `alt="${city.name}城市實景"`)
      .replace("<!-- SEO_HEAD -->", seoHead)
      .replace("<!-- SEO_CONTENT -->", seoContent)
      .replace("<!-- DEFAULT_INIT -->", defaultInit);

    const outDir = path.resolve(dirSlug);
    fs.mkdirSync(outDir, { recursive: true });
    fs.writeFileSync(path.join(outDir, "index.html"), html, "utf8");
    urls.push(pageUrl);
    count++;
  }
}

// ============================================================================
// 2. GENERATE HIGH-SEARCH VOLUME PAGE: /2027-holidays/index.html
// ============================================================================
const holidaysPageUrl = `${SITE_URL}/2027-holidays/`;
const twRows = [
  ["元旦跨年", "1/1（五）– 1/3（日）", "3 日", "重疊日本新年假期（多數個人店休）", "red", "/?city=tokyo&start=2027-01-01&end=2027-01-03"],
  ["農曆春節", "2/4（四）– 2/10（三）", "7 日（請2休11）", "撞韓國春節 2/6–2/9（多店休）；日本平穩但機票貴", "red", "/?city=tokyo&start=2027-02-04&end=2027-02-10"],
  ["228 和平紀念日", "2/27（六）– 3/1（一）", "3 日", "避開日韓大連假，九州／關西賞梅高 CP", "green", "/?city=fukuoka&start=2027-02-27&end=2027-03-01"],
  ["兒童與清明節", "4/3（六）– 4/6（二）", "4 日（請3休9）", "正逢日韓櫻花高峰，首爾性價比優於京都", "yellow", "/?city=seoul&start=2027-04-03&end=2027-04-07"],
  ["勞動節連假", "4/30（五）– 5/2（日）", "3 日", "正面撞擊日本黃金週（4/29–5/5），極度不建議飛日本", "red", "/?city=tokyo&start=2027-04-30&end=2027-05-02"],
  ["端午節（週三）", "6/9（三）", "1 日（請2休5）", "避開所有日韓連假；北海道 6 月無梅雨季首選", "green", "/?city=hokkaido&start=2027-06-05&end=2027-06-09"],
  ["中秋節（週三）", "9/15（三）", "1 日（請2休5）", "正面撞擊韓國中秋（9/14–9/16，多店休）；飛日本較穩", "red", "/?city=seoul&start=2027-09-14&end=2027-09-16"],
  ["國慶日連假", "10/9（六）– 10/11（一）", "3 日", "撞日本體育日三連休（10/9–10/11），建議提早鎖房", "yellow", "/?city=osaka&start=2027-10-09&end=2027-10-11"],
  ["光復節連假", "10/23（六）– 10/25（一）", "3 日", "未撞日韓連假！北海道／首爾秋楓銀杏神級窗口", "green", "/?city=hokkaido&start=2027-10-23&end=2027-10-25"],
  ["行憲紀念日", "12/24（五）– 12/26（日）", "3 日", "聖誕點燈高峰但尚未進入日本新年大休，氣氛極佳", "yellow", "/?city=tokyo&start=2027-12-24&end=2027-12-26"]
];

const jpRows = [
  ["新年假期", "1/1 – 1/3", "全國返鄉，1/1–1/2 個人餐飲大量公休"],
  ["成人之日三連休", "1/9 – 1/11", "滑雪場與溫泉區人潮增加"],
  ["春分三連休", "3/20 – 3/22", "緊鄰櫻花前線開跑，週末住宿偏貴"],
  ["日本黃金週（GW）", "4/29 – 5/5", "全年最嚴重大塞車與天價旅宿，務必避開"],
  ["海之日三連休", "7/17 – 7/19", "暑假開跑＋富良野薰衣草高峰"],
  ["盂蘭盆節", "8/13 – 8/16", "境內大移動＋高溫酷暑，交通與飯店皆貴"],
  ["敬老之日三連休", "9/18 – 9/20", "2027 無 5 天白銀週，但此三日人潮偏多"],
  ["體育之日三連休", "10/9 – 10/11", "與台灣國慶連假完全重疊"],
  ["勤勞感謝賞楓週", "11/21 – 11/23", "京都／東京紅葉最高峰，旅宿全年最難訂"]
];

const holidaysFaq = {
  "@context": "https://schema.org",
  "@type": "FAQPage",
  "mainEntity": [
    {
      "@type": "Question",
      "name": "2027 年去日本旅遊最應該避開哪些日期？",
      "acceptedAnswer": { "@type": "Answer", "text": "務必避開日本黃金週（4/29–5/5）、盂蘭盆節（8/13–8/16）、新年假期（12/29–1/3）以及與台灣國慶重疊的體育日三連休（10/9–10/11）。" }
    },
    {
      "@type": "Question",
      "name": "2027 年去韓國旅遊要避開哪幾天？",
      "acceptedAnswer": { "@type": "Answer", "text": "2027 年韓國春節（2/6–2/9）與韓國中秋（9/14–9/16）當地會有大量餐廳與傳統市場公休，KTX 車票也極難搶，建議錯開。" }
    }
  ]
};

const holidaysHtml = `<!DOCTYPE html>
<html lang="zh-Hant-TW">
<head>
  <meta charset="UTF-8" />
  <meta name="google-site-verification" content="uzIEgHhX5gjLepmAdURqjD2dY5Izp80ZyjIs9dw4qco" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>2027 台灣×日本×韓國 連假避雷總表與請假攻略（116年行事曆）｜FunGo365</title>
  <meta name="description" content="完整核對 2027（民國 116 年）台灣、日本、韓國官方連假！一眼看穿哪些台灣連假會撞日本黃金週、韓國中秋與日本三連休，附請假攻略與月曆連結。" />
  <link rel="canonical" href="${holidaysPageUrl}" />
  <meta property="og:type" content="article" />
  <meta property="og:title" content="2027 台灣×日本×韓國 連假避雷總表與請假攻略｜FunGo365" />
  <meta property="og:description" content="一次對照 2027 台日韓官方連假，避開黃金週、盂蘭盆節與韓國中秋店休潮。" />
  <meta property="og:image" content="${SITE_URL}/og-cover.png" />
  <meta name="twitter:card" content="summary_large_image" />
  <script type="application/ld+json">${JSON.stringify(holidaysFaq)}</script>
  <script data-noptimize="1" data-cfasync="false" data-wpfc-render="false">
    (function () {
      var script = document.createElement("script");
      script.async = 1;
      script.src = 'https://emrldtp.com/NjEyNjc1.js?t=612675';
      document.head.appendChild(script);
    })();
  </script>
  <link rel="preconnect" href="https://fonts.googleapis.com" />
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
  <link href="https://fonts.googleapis.com/css2?family=DM+Mono:wght@400;500&family=Noto+Sans+TC:wght@400;500;700&family=Noto+Serif+TC:wght@600;700&display=swap" rel="stylesheet" />
  <style>
    :root { --paper:#F5F2EB; --surface:#FDFCF9; --ink:#1A1A18; --ink-72:rgba(26,26,24,0.72); --ink-48:rgba(26,26,24,0.48); --ink-12:rgba(26,26,24,0.12); --opt-bg:#E5EFE8; --opt-ink:#1D5233; --std-bg:#F6EFE0; --std-ink:#7D5410; --peak-bg:#F6E3DF; --peak-ink:#9E382A; }
    * { box-sizing:border-box; }
    body { margin:0; background:var(--paper); color:var(--ink); font-family:'Noto Sans TC',sans-serif; line-height:1.7; letter-spacing:0.03em; }
    .wrap { max-width:960px; margin:0 auto; padding:0 16px; }
    .header { padding:40px 0 28px; text-align:center; }
    .eyebrow { font-family:'DM Mono',monospace; font-size:0.72rem; letter-spacing:0.2em; color:var(--ink-48); margin-bottom:10px; }
    h1 { font-family:'Noto Serif TC',serif; font-size:clamp(1.5rem,3.6vw,2.15rem); margin:0 0 10px; letter-spacing:0.08em; }
    h1 .seg { display:inline-block; }
    .sub { color:var(--ink-72); font-size:0.9rem; margin:0 0 18px; }
    .back-btn { display:inline-block; background:var(--ink); color:var(--surface); text-decoration:none; padding:12px 22px; border-radius:4px; font-size:0.84rem; letter-spacing:0.06em; min-height:44px; }
    .card { border-top:1px solid var(--ink-12); padding:30px 0 8px; margin:0; }
    h2 { font-family:'Noto Serif TC',serif; font-size:1.2rem; margin:0 0 8px; letter-spacing:0.04em; }
    table { width:100%; border-collapse:collapse; text-align:left; font-size:0.88rem; }
    th { font-weight:500; font-size:0.76rem; color:var(--ink-48); padding:0 12px 12px 0; border-bottom:1px solid var(--ink-12); }
    td { padding:14px 12px 14px 0; border-bottom:1px solid var(--ink-12); vertical-align:middle; }
    @media (max-width:640px) {
      .header { padding:32px 0 24px; }
      .eyebrow { font-size:0.64rem; letter-spacing:0.12em; }
      h1 { font-size:1.42rem; letter-spacing:0.02em; line-height:1.45; }
      h2 { font-size:1.08rem; line-height:1.5; }
      table, tbody, tr, td { display:block; width:100%; }
      thead { display:none; }
      tr { padding:14px 0 12px; border-bottom:1px solid var(--ink-12); }
      td { border:none; padding:2px 0; }
      td:first-child { font-size:1rem; margin-bottom:2px; }
      td .link { display:inline-block; padding:8px 0; min-height:44px; }
    }
    .pill { display:inline-block; padding:3px 10px; border-radius:999px; font-size:0.74rem; font-weight:500; }
    .p-green { background:var(--opt-bg); color:var(--opt-ink); }
    .p-yellow { background:var(--std-bg); color:var(--std-ink); }
    .p-red { background:var(--peak-bg); color:var(--peak-ink); }
    .link { color:var(--ink); text-decoration:underline; text-underline-offset:4px; white-space:nowrap; }
    .footer { border-top:1px solid var(--ink-12); padding:26px 0 40px; text-align:center; font-size:0.76rem; color:var(--ink-48); }
  </style>
</head>
<body>
  <div class="wrap">
    <header class="header">
      <div class="eyebrow">FUNGO365 · 2027 OFFICIAL HOLIDAY CROSS-CHECK</div>
      <h1><span class="seg">2027 台・日・韓</span> <span class="seg">連假避雷總表</span></h1>
      <p class="sub">依行政院人事行政總處 116 年行事曆與日韓官方祝日核對（全年無補班日）</p>
      <a href="/" class="back-btn">← 開啟互動月曆挑最佳出發日</a>
    </header>

    <section class="card">
      <h2>一、2027 台灣連假與請假攻略（對照日韓撞期風險）</h2>
      <table>
        <thead>
          <tr><th>台灣連假</th><th>放假日期</th><th>天數／攻略</th><th>日韓撞期風險提示</th><th>操作</th></tr>
        </thead>
        <tbody>
          ${twRows.map(([name, dt, days, note, lvl, href]) => `
          <tr>
            <td><strong>${name}</strong></td>
            <td style="font-family:'DM Mono',monospace;">${dt}</td>
            <td>${days}</td>
            <td><span class="pill p-${lvl}">${lvl === "red" ? "高峰警戒" : (lvl === "yellow" ? "留意溢價" : "推薦出發")}</span> ${note}</td>
            <td><a class="link" href="${href}">看月曆 →</a></td>
          </tr>`).join("")}
        </tbody>
      </table>
    </section>

    <section class="card">
      <h2>二、2027 日本官方連假與三連休清單（建議錯開）</h2>
      <table>
        <thead>
          <tr><th>日本假期</th><th>日期</th><th>旅遊影響說明</th></tr>
        </thead>
        <tbody>
          ${jpRows.map(([n, d, desc]) => `
          <tr><td><strong>${n}</strong></td><td style="font-family:'DM Mono',monospace;">${d}</td><td>${desc}</td></tr>`).join("")}
        </tbody>
      </table>
    </section>

    <section class="card">
      <h2>三、2027 韓國大型連假（避開餐廳大量公休）</h2>
      <table>
        <thead><tr><th>韓國假期</th><th>日期</th><th>旅遊影響說明</th></tr></thead>
        <tbody>
          <tr><td><strong>韓國農曆新年（Seollal）</strong></td><td style="font-family:'DM Mono',monospace;">2/6 – 2/9</td><td>與台灣春節重疊，多數在地食堂與傳統市場公休 2–3 日，KTX 一票難求。</td></tr>
          <tr><td><strong>韓國五月連假</strong></td><td style="font-family:'DM Mono',monospace;">5/1 – 5/5</td><td>勞動節與兒童節家庭出遊潮，首爾／釜山觀光區人潮增加。</td></tr>
          <tr><td><strong>韓國中秋（Chuseok）</strong></td><td style="font-family:'DM Mono',monospace;">9/14 – 9/16</td><td>與台灣中秋重疊，大量在地美食老店公休，出發前務必確認營業日。</td></tr>
          <tr><td><strong>韓國十月連假週</strong></td><td style="font-family:'DM Mono',monospace;">10/3 – 10/9</td><td>開天節與韓文節密集，飯店價格微幅上揚。</td></tr>
        </tbody>
      </table>
    </section>

    <footer class="footer">
      FUNGO365 · EAST ASIA TRAVEL TIMING INDEX｜<a href="/" class="link">返回日韓旅期指數月曆</a>
    </footer>
  </div>
  <!-- Affiliates.One 聯盟網頻道驗證（2026-12-07） -->
  <script>var ConverlyCustomData = {channelId: null};</script>
  <script async defer src="https://cdn.adotone.com/production/adlinks/4ea56ffe4bad67dafd901913775122aea1146c6fa54272db72d29a95b0e9190f.js"></script>
</body>
</html>
`;

const holDir = path.resolve("2027-holidays");
fs.mkdirSync(holDir, { recursive: true });
fs.writeFileSync(path.join(holDir, "index.html"), holidaysHtml, "utf8");

// ============================================================================
// 3. GENERATE SITEMAP.XML (98 URLs) & ROBOTS.TXT
// ============================================================================
const today = new Date().toISOString().slice(0, 10);
const sitemap = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urls.map((u, idx) => `  <url>
    <loc>${u}</loc>
    <lastmod>${today}</lastmod>
    <changefreq>monthly</changefreq>
    <priority>${idx === 0 ? "1.0" : (idx === 1 ? "0.95" : "0.8")}</priority>
  </url>`).join("\n")}
</urlset>
`;
fs.writeFileSync(path.resolve("sitemap.xml"), sitemap, "utf8");

const robots = `User-agent: *
Allow: /

Sitemap: ${SITE_URL}/sitemap.xml
`;
fs.writeFileSync(path.resolve("robots.txt"), robots, "utf8");

console.log(`PSEO_BUILD_OK: generated ${count} city-month pages + /2027-holidays/, sitemap.xml (${urls.length} URLs), robots.txt`);
