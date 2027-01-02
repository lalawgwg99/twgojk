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

// 7 個台灣連假（順序與 app.js LEAVE_HACKS 一一對應，build 時會逐項核對 label；對不上就直接報錯停住，不讓錯頁上線）
const HOLIDAY_PAGES = [
  { slug: "spring-festival", name: "春節",   expect: "春節" },
  { slug: "228",             name: "228",    expect: "228" },
  { slug: "qingming",        name: "清明",   expect: "清明" },
  { slug: "labor-day",       name: "勞動節", expect: "勞動" },
  { slug: "dragon-boat",     name: "端午",   expect: "端午" },
  { slug: "mid-autumn",      name: "中秋",   expect: "中秋" },
  { slug: "national-day",    name: "雙十",   expect: "雙十" }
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
  jsSrc + "\nthis.__EXPORTS__ = { CITIES, SEASON_GUIDES, MONTH_GUIDES, HOLIDAYS, LEAVE_HACKS, getSeasonKey, evalRange, evalSingleDay, fmtDate, fmtMD, LINKS, tpKlook, agodaTrack, aviasalesSearchUrl, kkdayCityUrl, leaveDays, leaveText, priceWord, priceShort, multPlain, nightlyText, levelLabel, bestFiveInMonth, calVerdictFor };",
  sandbox
);
const { CITIES, SEASON_GUIDES, MONTH_GUIDES, HOLIDAYS, LEAVE_HACKS, getSeasonKey, evalRange, evalSingleDay, fmtDate, fmtMD, LINKS, tpKlook, agodaTrack, aviasalesSearchUrl, kkdayCityUrl, leaveDays, leaveText, priceWord, priceShort, multPlain, nightlyText, levelLabel, bestFiveInMonth, calVerdictFor } = sandbox.__EXPORTS__;

// 月份頁封面靜態值：照 app.js 進頁流程（selectBestWeekInMonth 挑該月最佳 5 天
// → renderDetail 封面同步）同一套算法產出，爬蟲不跑 JS 也讀到該城市正確文案，
// JS 載入後覆蓋的值與靜態一致。改 app.js 封面文案時這裡要同步。
function bestWeekInMonth(city, mIdx) {
  const best = bestFiveInMonth(city, TARGET_YEAR, mIdx);
  return { start: best.startStr, end: best.endStr };
}
// 月曆判斷句靜態值：跟 app.js renderCalVerdict 同一支 calVerdictFor，
// 爬蟲不跑 JS 也讀到該城市該月的正確判斷句，JS 載入後覆蓋同值。
function applyCalVerdictStatic(html, city, mIdx) {
  const v = calVerdictFor(city, TARGET_YEAR, mIdx);
  const dotCls = v.level === "green" ? "dot-g" : (v.level === "yellow" ? "dot-y" : "dot-r");
  const out = html
    .replace(/(<span class="dot )dot-[gyr](" id="calVerdictDot")/, `$1${dotCls}$2`)
    .replace(/(<span id="calVerdictTitle">)[^<]*(<\/span>)/, `$1${v.title}$2`)
    .replace(/(<p class="cal-verdict-sub" id="calVerdictSub">)[^<]*(<\/p>)/, `$1${v.sub}$2`)
    .replace(/(<span class="cal-scale-marker" id="calVerdictMarker" style="left:)[0-9]+%(">)/, `$1${v.markerPct}%$2`);
  if (!out.includes(`id="calVerdictTitle">${v.title}</span>`) || !out.includes(`id="calVerdictSub">${v.sub}</p>`)) {
    throw new Error(`cal verdict static replace failed: ${city.id} month ${mIdx + 1}`);
  }
  return out;
}
function coverStaticFor(city, mIdx) {
  const { start: startStr, end: endStr } = bestWeekInMonth(city, mIdx);
  const r = evalRange(city, startStr, endStr);
  const mNames = ["一", "二", "三", "四", "五", "六", "七", "八", "九", "十", "十一", "十二"];
  let title;
  if (r.level === "red") {
    title = `${city.name}，<br />${mNames[mIdx]}月先避開`;
  } else if (r.level === "yellow") {
    title = `${city.name}，<br />${mNames[mIdx]}月${priceShort(r.avgPrice)}`;
  } else {
    title = r.avgPrice <= 1.15
      ? `${city.name}，<br />${mNames[mIdx]}月裡，這幾天最划算`
      : `${city.name}，<br />${mNames[mIdx]}月裡，這幾天比較划算`;
  }
  const seal = levelLabel(r);
  const priceSay = priceWord(r.avgPrice, city);
  const localHits = r.allHits.filter(h => h.country !== "TW");
  const twHits = r.allHits.filter(h => h.country === "TW");
  const lede = localHits.length
    ? `這段時間撞上${localHits.map(h => h.name).join("、")}，人會很多，${priceSay}。${r.dayInfos.length}天${r.nights}夜，${leaveText(startStr, endStr)}，${r.mid.low}–${r.mid.high}°C，下雨機率 ${r.mid.rainPct}%。`
    : (twHits.length
      ? `台灣這段放假（${twHits.map(h => h.name).join("、")}），機票會貴一點；當地沒撞上大連假，人潮正常，${priceSay}。${r.dayInfos.length}天${r.nights}夜，${leaveText(startStr, endStr)}，${r.mid.low}–${r.mid.high}°C，下雨機率 ${r.mid.rainPct}%。`
      : `沒撞上當地連假，${priceSay}。${r.dayInfos.length}天${r.nights}夜，${leaveText(startStr, endStr)}，${r.mid.low}–${r.mid.high}°C，下雨機率 ${r.mid.rainPct}%。`);
  return {
    seal, title, lede,
    kicker: `2027 · ${city.en.toUpperCase()} · ${fmtMD(startStr)} – ${fmtMD(endStr)}`,
    price: `${(Math.round(city.baseNight * r.avgPrice / 10) * 10).toLocaleString("en-US")}`,
    rain: `${r.mid.rainPct}%`,
    days: `${r.dayInfos.length}天`
  };
}

// 數據對照圖（程式畫的長條圖，數字直接取月曆計算；文字版數字同時可見，不靠圖傳資訊）
function barChart(title, rows, note) {
  const max = Math.max(...rows.map(r => r.value));
  const bars = rows.map(r => {
    const pct = Math.max(6, Math.round(r.value / max * 100));
    const color = r.tone === "peak" ? "#9E382A" : (r.tone === "opt" ? "#1D5233" : "#8A8578");
    return `<div style="display:grid;grid-template-columns:106px 1fr 98px;gap:10px;align-items:center;margin:0 0 10px;font-size:14px;">
      <div style="line-height:1.4;">${r.label}</div>
      <div style="height:18px;background:rgba(26,26,24,0.08);border-radius:3px;overflow:hidden;"><div style="height:100%;width:${pct}%;background:${color};border-radius:3px;"></div></div>
      <div style="font-family:'DM Mono',monospace;font-size:14px;text-align:right;">${r.text}</div>
    </div>`;
  }).join("");
  const alt = rows.map(r => `${r.label} ${r.text}`).join("；");
  return `<figure role="img" aria-label="${title}：${alt}" style="margin:24px 0 8px;padding:20px 0 4px;border-top:1px solid rgba(26,26,24,0.14);">
    <figcaption style="font-family:'Noto Serif TC',serif;font-size:1.05rem;font-weight:700;margin:0 0 14px;">${title}</figcaption>
    ${bars}
    ${note ? `<p style="font-size:0.82rem;color:var(--ink-48);margin:6px 0 0;">${note}</p>` : ""}
  </figure>`;
}


// ============================================================================
// SHARED MINIMAL TOP NAV & AFFILIATE TEXT STRIP (少框規格・單一分潤來源)
// ============================================================================
const TOP_NAV_CSS = `
    .site-nav { display:flex; align-items:center; justify-content:space-between; gap:16px; border-bottom:1px solid rgba(26,26,24,0.12); padding:10px 0; overflow-x:auto; scrollbar-width:none; }
    .site-nav::-webkit-scrollbar { display:none; }
    .site-nav-links { display:flex; align-items:center; gap:18px; white-space:nowrap; }
    .site-nav a { display:inline-flex; align-items:center; min-height:44px; font-size:0.84rem; letter-spacing:0.05em; color:var(--ink-72); text-decoration:none; white-space:nowrap; }
    .site-nav a:hover, .site-nav a.active { color:var(--ink); font-weight:700; text-decoration:underline; text-underline-offset:6px; }
    .aff-list { display:flex; flex-wrap:wrap; gap:8px 20px; margin:0 0 12px; }
    .aff-list a { display:inline-flex; align-items:center; min-height:44px; color:var(--ink); text-decoration:underline; text-underline-offset:4px; font-size:0.88rem; }
    .aff-list a:hover { opacity:0.72; }
    .aff-disc { font-size:0.84rem; color:var(--ink-48); margin:0 0 18px; line-height:1.65; }
    .sr-only { position:absolute; width:1px; height:1px; margin:-1px; padding:0; overflow:hidden; clip:rect(0 0 0 0); white-space:nowrap; border:0; }
    .skip-link { position:absolute; left:16px; top:-60px; z-index:200; background:#1A1A18; color:#FDFCF9; padding:12px 18px; border-radius:4px; font-size:15px; font-weight:700; text-decoration:none; transition:top 0.2s ease; }
    .skip-link:focus { top:12px; }
    :focus-visible { outline:3px solid #9E382A; outline-offset:2px; border-radius:2px; }
    .footer a, .crumb a, .prevnext a { display:inline-flex; align-items:center; min-height:44px; }
    @media (prefers-color-scheme: dark) {
      :root { --paper:#171915; --surface:#211F1C; --ink:#EDE8DC; --ink-72:rgba(237,232,220,0.80); --ink-48:rgba(237,232,220,0.64); --ink-12:rgba(237,232,220,0.18); --opt-bg:#1E3325; --opt-ink:#A5D8B2; --std-bg:#3A2E14; --std-ink:#EBCB8B; --peak-bg:#3D2019; --peak-ink:#F2B3A4; }
      .site-nav { border-bottom-color:rgba(237,232,220,0.18); }
      .site-nav a { color:rgba(237,232,220,0.72); }
      .site-nav a:hover, .site-nav a.active, .aff-list a { color:#EDE8DC; }
      .aff-disc { color:rgba(237,232,220,0.68); }
      :focus-visible { outline-color:#F2B3A4; }
      .skip-link { background:#EDE8DC; color:#171915; }
    }
    @media print {
      .site-nav, .skip-link, .aff-list, .cta-row { display:none !important; }
      body { background:#fff !important; }
    }`;

function siteTopNav(activeKey) {
  const items = [
    ["home", "/", "挑日期"],
    ["holidays", "/2027-holidays/", "2027 連假總表"],
    ["column", "/column/", "旅人專欄"],
    ["card", "/tools/overseas-card-calculator/", "刷卡試算"]
  ];
  return `<nav class="site-nav" aria-label="全站導覽">
      <div class="site-nav-links">
        ${items.map(([k, href, lbl]) => `<a href="${href}"${k === activeKey ? ' class="active" aria-current="page"' : ""}>${lbl}</a>`).join("\n        ")}
      </div>
    </nav>`;
}

// 全站子頁頁尾聯絡列（單一來源：聯絡信箱＋關於／隱私連結）
const FOOTER_CONTACT = `<div>聯絡我們：<a class="link" href="mailto:mumu9988@muse.ai">聯絡信箱</a> · <a class="link" href="/about/">關於 FunGo365</a> · <a class="link" href="/methodology/">房價怎麼算</a> · <a class="link" href="/privacy/">隱私政策</a></div>`;

function detectCityFromLinks(links) {
  for (const p of (links || [])) {
    const m = p.match(/^\/(tokyo|osaka|kyoto|fukuoka|hokkaido|okinawa|seoul|busan)(?:[-/]|$)/);
    if (m) return m[1];
  }
  return "tokyo";
}

// flight 有給起訖日才加機票連結（連假頁用連假日期）；專欄／Hub 無日期情境不硬塞任意日期，
// 機票入口走月份頁按鈕。連結與 marker 全沿用 app.js aviasalesSearchUrl，不另抄識別碼。
function affiliateTextStrip(cityId, placement, flight = null) {
  const city = CITIES[cityId] || CITIES.tokyo;
  const isKR = city.country === "KR";
  const countryLabel = isKR ? "韓國" : "日本";
  const md = s => `${parseInt(s.slice(5, 7), 10)}/${parseInt(s.slice(8), 10)}`;
  const klookAct = tpKlook(`https://www.klook.com/zh-TW/search/result/?query=${encodeURIComponent(`${city.name} 門票 體驗`)}`);
  const klookTour = tpKlook(`https://www.klook.com/zh-TW/search/result/?query=${encodeURIComponent(`${city.name} 一日遊`)}`);
  const kkdayUrl = kkdayCityUrl(city);
  const agodaDest = (() => {
    const u = new URL(LINKS[city.id] || LINKS.tokyo);
    if (flight) {
      const nights = Math.max(1, Math.round((new Date(flight.end) - new Date(flight.start)) / 86400000));
      u.searchParams.set("checkIn", flight.start);
      u.searchParams.set("los", String(nights)); // 晚數跟選取一致，不封頂
      u.searchParams.set("adults", "2");
      u.searchParams.set("rooms", "1");
    }
    return u.toString();
  })();
  const esimUrl = isKR ? LINKS.esim_kr : LINKS.esim_jp;
  const sim6Url = isKR ? LINKS.simopt_kr : LINKS.simopt_jp;

  const linksHtml = [
    flight ? `<a href="${aviasalesSearchUrl(city.iata, flight.start, flight.end, 2)}" target="_blank" rel="noopener noreferrer sponsored" onclick="gtag('event','click_flight',{city:'${city.id}',placement:'${placement}'})">Aviasales 台北→${city.name}機票比價（${md(flight.start)}–${md(flight.end)}，2 人）→</a>` : "",
    `<a href="${agodaTrack(agodaDest)}" target="_blank" rel="noopener noreferrer sponsored" onclick="gtag('event','click_agoda',{city:'${city.id}',placement:'${placement}'})">Agoda ${city.name}訂房比價${flight ? `（${md(flight.start)} 入住、${Math.max(1, Math.round((new Date(flight.end) - new Date(flight.start)) / 86400000))} 晚、2 人 1 房）` : ""} →</a>`,
    `<a href="${klookAct}" target="_blank" rel="noopener noreferrer sponsored" onclick="gtag('event','click_klook',{city:'${city.id}',placement:'${placement}_act'})">Klook ${city.name}門票體驗 →</a>`,
    `<a href="${klookTour}" target="_blank" rel="noopener noreferrer sponsored" onclick="gtag('event','click_klook',{city:'${city.id}',placement:'${placement}_tour'})">Klook ${city.name}一日遊 →</a>`,
    `<a href="${kkdayUrl}" target="_blank" rel="noopener noreferrer sponsored" onclick="gtag('event','click_kkday',{city:'${city.id}',placement:'${placement}'})">KKday ${city.name}門票與體驗 →</a>`,
    !isKR ? `<a href="${LINKS.tocoo}" target="_blank" rel="noopener noreferrer sponsored" onclick="gtag('event','click_tocoo',{city:'${city.id}',placement:'${placement}'})">日本自駕租車比價（TOCOO）→</a>` : "",
    `<a href="${esimUrl}" target="_blank" rel="noopener noreferrer sponsored" onclick="gtag('event','click_esim',{city:'${city.id}',placement:'${placement}'})">${countryLabel}上網 eSIM（Klook）→</a>`,
    `<a href="${sim6Url}" target="_blank" rel="noopener noreferrer sponsored" onclick="gtag('event','click_esim6',{city:'${city.id}',placement:'${placement}'})">eSIM 比價（六仔電訊）→</a>`
  ].filter(Boolean).join("\n        ");

  return `<section class="sec" aria-label="出發前先比價">
      <h2>去${city.name}之前，先比價看看</h2>
      <div class="aff-list">
        ${linksHtml}
      </div>
      <p class="aff-disc">先說清楚：上面有些是分潤連結。你點了${isKR ? "買票或訂房" : "買票或租車"}，我們可能拿到一點佣金，你的價錢不會變貴。金額是估算，<a href="/methodology/" style="color:inherit;text-underline-offset:3px;">估算依據</a>在這裡。</p>
    </section>`;
}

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

const urls = [`${SITE_URL}/`, `${SITE_URL}/2027-holidays/`, `${SITE_URL}/tools/overseas-card-calculator/`];
let count = 0;

// 專欄封面城市插畫對照（key = 文章 slug；查不到 fallback 東京，不讓 build 炸）
const COLUMN_COVER_CITY = {
  "golden-week-2027": "tokyo",
  "fukuoka-winter": "fukuoka",
  "sakura-countdown": "fukuoka",
  "kiyosumi-shirakawa": "tokyo",
  "okinawa-december": "okinawa",
  "korea-new-year": "seoul",
  "osaka-february": "osaka",
  "hokkaido-snow": "hokkaido",
  "iksun-dong": "seoul",
  "seoul-october": "seoul",
  "golden-week-guide": "tokyo",
  "qingming-9-days": "kyoto",
  "busan-winter": "busan",
  "hokkaido-june": "hokkaido",
  "ohara-sanzenin": "kyoto",
  "fukuoka-october": "fukuoka",
  "dragon-boat-june": "hokkaido",
  "tokyo-june": "tokyo",
  "hokkaido-lavender": "hokkaido",
  "osaka-castle": "osaka",
  "kyoto-october": "kyoto",
  "korea-mid-autumn": "seoul",
  "okinawa-whale": "okinawa",
  "kyoto-maple": "kyoto",
  "itoshima-coast": "fukuoka",
  "busan-october": "busan",
  "fukuoka-228": "fukuoka",
  "tokyo-december-lights": "tokyo",
  "gamcheon-village": "busan",
  "hokkaido-november": "hokkaido",
  "golden-week-after": "tokyo",
  "japan-korea-off-season": "fukuoka",
  "singapore-f1-national-day": "singapore",
  "spring-festival-city-compare": "okinawa",
  "leave-leverage-2027": "fukuoka",
  "national-day-city-compare": "busan",
  "hokkaido-snow-festival-2027": "hokkaido",
  "kyoto-maple-2027-price": "kyoto",
  "tokyo-itinerary": "tokyo",
  "hakone-onsen": "tokyo",
  "yufuin-onsen": "fukuoka",
  "noboribetsu-onsen": "hokkaido",
  "osaka-itinerary": "osaka",
  "fukuoka-itinerary": "fukuoka",
  "fukuoka-food": "fukuoka",
  "okinawa-itinerary": "okinawa",
  "sakura-8-cities-2027": "tokyo",
  "japan-tax-refund": "tokyo",
  "busan-itinerary": "busan",
  "seoul-climate-card": "seoul",
  "seoul-itinerary": "seoul",
  "hokkaido-itinerary": "hokkaido",
  "uji-half-day": "kyoto",
  "kyoto-itinerary": "kyoto",
  "japan-korea-local-holidays-2027": "tokyo",
  "beppu-onsen": "fukuoka",
  "kamakura-day-trip": "tokyo",
  "busan-food": "busan",
  "osaka-food": "osaka",
  "seoul-shopping": "seoul",
  "tokyo-food": "tokyo",
  "toyako-onsen": "hokkaido"
};
// 封面城市顯示名：新加坡不在 8 城模型，封面插畫獨立資產，名稱在這裡給
const COVER_CITY_NAME = { singapore: "新加坡" };
const coverCityName = id => (CITIES[id] && CITIES[id].name) || COVER_CITY_NAME[id] || "東京";

// 月份頁 → 同城市專欄內鏈（標題直接讀原稿，不另維護一份）
const COLUMN_TITLES = {};
try {
  for (const f of fs.readdirSync(path.resolve("content/column"))) {
    if (!f.endsWith(".md")) continue;
    const slug = f.replace(/^\d+-/, "").replace(/\.md$/, "") === "golden-week" ? "golden-week-2027" : f.replace(/^\d+-/, "").replace(/\.md$/, "");
    const first = fs.readFileSync(path.resolve("content/column", f), "utf8").split(/\r?\n/).find(l => l.startsWith("# ")) || "";
    COLUMN_TITLES[slug] = first.replace(/^#\s*\d+｜/, "").trim();
  }
} catch {}
const relatedColumnLinks = cityId => Object.entries(COLUMN_COVER_CITY)
  .filter(([, c]) => c === cityId)
  .map(([slug]) => slug).filter(slug => COLUMN_TITLES[slug]).slice(0, 3)
  .map(slug => `<a href="/column/${slug}/" style="color:inherit;text-decoration:underline;text-underline-offset:4px;">${COLUMN_TITLES[slug]}</a>`).join(" · ");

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

    const pageTitle = `${TARGET_YEAR} ${city.name}${mNum}月天氣｜${low}–${high}°C、住宿整月平均${multPlain(basePrice)}、會不會撞連假｜FunGo365`;
    const pageDesc = `${TARGET_YEAR}年${mNum}月去${city.name}：平均${low}–${high}°C、下雨機率${rainPct}%、住宿整月平均${multPlain(basePrice)}，一晚約 ${(Math.round(city.baseNight * basePrice / 10) * 10).toLocaleString("en-US")} 元（2 人 1 房）。會不會撞連假、穿什麼、景點和3天行程、機票加住宿大概多少，這裡講清。`;

    const holidaySummary = monthHolidays.length
      ? monthHolidays.map(h => `${h.range} ${h.name}`).join("；")
      : `這個月沒有碰上${countryLabel}或台灣的大連假，人不會特別多，房價也比較穩。`;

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
          "name": `${city.name} ${mNum} 月天氣怎樣？衣服怎麼帶？`,
          "acceptedAnswer": { "@type": "Answer", "text": `${city.name} ${mNum} 月平均氣溫 ${low}–${high}°C，下雨機率約 ${rainPct}%，衣服這樣帶就好：「${wear}」。` }
        },
        {
          "@type": "Question",
          "name": `${city.name} ${mNum} 月有什麼好玩的？這個月限定的呢？`,
          "acceptedAnswer": { "@type": "Answer", "text": `這個月限定的有：${bonus}。我會去這幾個：${guide.spots.map(s => s[0]).join("、")}。${guide.note ? ` ${guide.note}` : ""}` }
        }
      ]
    };

    const breadcrumbJson = {
      "@context": "https://schema.org",
      "@type": "BreadcrumbList",
      "itemListElement": [
        { "@type": "ListItem", "position": 1, "name": "首頁", "item": `${SITE_URL}/` },
        { "@type": "ListItem", "position": 2, "name": `${city.name} ${TARGET_YEAR} 全年怎麼挑`, "item": `${SITE_URL}/${cityId}/` },
        { "@type": "ListItem", "position": 3, "name": `${city.name} ${mNum} 月`, "item": pageUrl }
      ]
    };

    const seoHead = `<script type="application/ld+json">${JSON.stringify(faqJson)}</script>\n  <script type="application/ld+json">${JSON.stringify(breadcrumbJson)}</script>`;

    const monthLinks = MONTH_SLUGS.map((slug, idx) =>
      `<a href="/${cityId}-${slug}/" style="color:inherit;text-decoration:underline;text-underline-offset:4px;">${city.name}${idx + 1}月</a>`
    ).join(" · ");

    const otherCityLinks = Object.entries(CITIES)
      .filter(([id]) => id !== cityId)
      .map(([id, c]) => `<a href="/${id}-${mSlug}/" style="color:inherit;text-decoration:underline;text-underline-offset:4px;">${c.name}${mNum}月</a>`)
      .join(" · ");

    // Rich static editorial content (600+ chars unique per page for strong Google indexing)
    const seoContent = `
  <article class="wrap" style="padding:0 22px 56px;font-size:0.84rem;color:var(--ink-72);line-height:1.85;">
    <div style="border-top:1px solid rgba(26,26,24,0.12);padding-top:32px;max-width:860px;margin:0 auto;">
      <h2 class="font-serif" style="font-size:1.15rem;color:var(--ink);margin:0 0 12px;">${TARGET_YEAR} 年 ${mNum} 月去${city.name}，先看這幾件事</h2>
      <p style="margin:0 0 14px;">打算 <strong>${TARGET_YEAR} 年 ${mNum} 月</strong>去${countryLabel}${city.name}玩？先講重點：平均氣溫 <strong>${low}–${high}°C</strong>，衣服這樣帶：${wear}。下雨機率約 <strong>${rainPct}%</strong>，住宿<strong>${multPlain(basePrice)}</strong>，一晚約 ${(Math.round(city.baseNight * basePrice / 10) * 10).toLocaleString("en-US")} 元（2 人 1 房；平常價就是不旺不淡時候的價錢）。這個月限定的：<strong>${bonus}</strong>。</p>
      <h3 class="font-serif" style="font-size:0.96rem;color:var(--ink);margin:18px 0 6px;">一、${TARGET_YEAR} 年 ${mNum} 月，會不會撞上連假？（撞期就是台灣放假、當地也放假，人擠人又貴）</h3>
      <p style="margin:0 0 14px;">${holidaySummary}</p>
      <h3 class="font-serif" style="font-size:0.96rem;color:var(--ink);margin:18px 0 6px;">二、${city.name} ${mNum} 月好玩的</h3>
      ${guide.note ? `<p style="margin:0 0 10px;"><strong>${mNum} 月先提醒你：</strong>${guide.note}</p>` : ""}
      <ul style="margin:0 0 14px;padding-left:20px;">
        ${guide.highlights.map(([k, v]) => `<li><strong>${k}</strong>：${v}</li>`).join("\n        ")}
        ${guide.spots.map(([k, v]) => `<li><strong>值得去｜${k}</strong>：${v}</li>`).join("\n        ")}
      </ul>
      <h3 class="font-serif" style="font-size:0.96rem;color:var(--ink);margin:18px 0 6px;">三、${city.name} ${mNum} 月，3 天這樣玩剛好</h3>
      <ul style="margin:0 0 20px;padding-left:20px;">
        ${guide.itinerary.map(([d, v]) => `<li><strong>${d}</strong>：${v}</li>`).join("\n        ")}
      </ul>
      <h3 class="font-serif" style="font-size:0.96rem;color:var(--ink);margin:18px 0 6px;">常見問題</h3>
      ${faqJson.mainEntity.map(q => `<p style="margin:0 0 10px;"><strong>${q.name}</strong><br />${q.acceptedAnswer.text}</p>`).join("\n      ")}
      <div style="padding-top:16px;border-top:1px dashed rgba(26,26,24,0.14);font-size:0.8rem;">
        <div style="margin-bottom:8px;"><strong>${city.name}其他月份：</strong><a href="/${cityId}/" style="color:inherit;text-decoration:underline;text-underline-offset:4px;">${city.name}全年怎麼挑</a> · ${monthLinks}</div>
        <div><strong>同一個月，其他城市：</strong>${otherCityLinks} · <a href="/2027-holidays/" style="color:inherit;text-decoration:underline;text-underline-offset:4px;">2027連假總表</a> · <a href="/" style="color:inherit;text-decoration:underline;text-underline-offset:4px;">回首頁</a></div>
        ${relatedColumnLinks(cityId) ? `<div style="margin-top:8px;"><strong>${city.name}旅人專欄：</strong>${relatedColumnLinks(cityId)}</div>` : ""}
      </div>
    </div>
  </article>`;

    const defaultInit = `<script>window.__DEFAULT_CITY__="${cityId}";window.__DEFAULT_YEAR__=${TARGET_YEAR};window.__DEFAULT_MONTH__=${mIdx};</script>`;

    const cover = coverStaticFor(city, mIdx);
    let html = template
      .replace(/<!-- HOME_SCHEMA_START -->[\s\S]*?<!-- HOME_SCHEMA_END -->\s*/, "")
      .replace(/<!-- HOME_CITY_GRID_START -->[\s\S]*?<!-- HOME_CITY_GRID_END -->\s*/, "")
      .replace(/<!-- HOME_VIDEO_START[\s\S]*?<!-- HOME_VIDEO_END -->\s*/, "")
      .replace(/<!-- HOME_SPRING_START[\s\S]*?<!-- HOME_SPRING_END -->\s*/, "")
      .replace(/<title>[\s\S]*?<\/title>/, `<title>${pageTitle}</title>`)
      .replace(/<meta name="description" content="[^"]*"\s*\/?>/, `<meta name="description" content="${pageDesc}" />`)
      .replace(/<link rel="canonical" href="[^"]*"\s*\/?>/, `<link rel="canonical" href="${pageUrl}" />`)
      .replace(/<meta property="og:title" content="[^"]*"\s*\/?>/, `<meta property="og:title" content="${pageTitle}" />`)
      .replace(/<meta property="og:description" content="[^"]*"\s*\/?>/, `<meta property="og:description" content="${pageDesc}" />`)
      .replace(/<meta property="og:url" content="[^"]*"\s*\/?>/, `<meta property="og:url" content="${pageUrl}" />`)
      .replace(/<meta property="og:image" content="[^"]*"\s*\/?>/, `<meta property="og:image" content="${SITE_URL}/assets/og-${cityId}.jpg" />`)
      .replace(/<meta property="og:image:alt" content="[^"]*"\s*\/?>/, `<meta property="og:image:alt" content="${city.name}城市實景與 FunGo365 日韓旅期指數" />`)
      // 封面圖＋banner 圖都是東京預設，兩處一起換（g flag）；alt 同理
      .replace(/src="\/assets\/cities\/tokyo-1200\.webp"/g, `src="${city.photo}"`)
      .replace(/srcset="\/assets\/cities\/tokyo-640\.webp 640w, \/assets\/cities\/tokyo-1200\.webp 1200w"/g, `srcset="${city.photo640} 640w, ${city.photo} 1200w"`)
      .replace(/imagesrcset="\/assets\/cities\/tokyo-640\.webp 640w, \/assets\/cities\/tokyo-1200\.webp 1200w"/, `imagesrcset="${city.photo640} 640w, ${city.photo} 1200w"`)
      .replace(/<link rel="preload" as="image" href="\/assets\/cities\/tokyo-1200\.webp"/, `<link rel="preload" as="image" href="${city.photo}"`)
      // 封面靜態文案換成該城市該月（爬蟲不跑 JS 也讀對；JS 載入後覆蓋同值）
      .replace(/(<div class="cover-seal" id="coverSeal">)[^<]*(<\/div>)/, `$1${cover.seal}$2`)
      .replace(/(<p class="cover-kicker" id="coverKicker">)[^<]*(<\/p>)/, `$1${cover.kicker}$2`)
      .replace(/(<h1 class="cover-title" id="coverTitle">)[\s\S]*?(<\/h1>)/, `$1${cover.title}$2`)
      .replace(/(<p class="cover-lede" id="coverLede">)[^<]*(<\/p>)/, `$1${cover.lede}$2`)
      .replace(/(<div class="cover-stat-n" id="coverStatPrice">)[^<]*(<\/div>)/, `$1${cover.price}$2`)
      .replace(/(<div class="cover-stat-n" id="coverStatRain">)[^<]*(<\/div>)/, `$1${cover.rain}$2`)
      .replace(/(<div class="cover-stat-n" id="coverStatDays">)[^<]*(<\/div>)/, `$1${cover.days}$2`)
      .replace(/(<span id="bannerEn" class="banner-en">)[^<]*(<\/span>)/, `$1${city.en}$2`)
      .replace(/(<div id="monthLabel" class="cal-month-label">)[^<]*(<\/div>)/, `$1${TARGET_YEAR} 年 ${mNum} 月$2`)
      .replace(/(<span id="monthEn" class="cal-month-en">)[^<]*(<\/span>)/, `$1${["January","February","March","April","May","June","July","August","September","October","November","December"][mIdx]}$2`)
      .replace('<div id="tocooWrap" style="margin-top:8px;">', city.country === "KR" ? '<div id="tocooWrap" style="margin-top:8px;display:none;">' : '<div id="tocooWrap" style="margin-top:8px;">')
      .replace("<!-- SEO_HEAD -->", seoHead)
      .replace("<!-- SEO_CONTENT -->", seoContent)
      .replace("<!-- DEFAULT_INIT -->", defaultInit);
    html = applyCalVerdictStatic(html, city, mIdx);
    // replace 沒 match 不會報錯：封面文案沒換掉就讓 build 失敗，不默默上線錯城市
    if (!html.includes(`id="coverTitle">${cover.title}</h1>`) || !html.includes(`id="coverKicker">${cover.kicker}</p>`) || !html.includes(`id="coverSeal">${cover.seal}</div>`) || !html.includes(`id="monthLabel" class="cal-month-label">${TARGET_YEAR} 年 ${mNum} 月</div>`) || !html.includes(`property="og:url" content="${pageUrl}"`)) {
      throw new Error(`cover static replace failed: ${dirSlug}`);
    }
    if (html.includes("coverVideo")) {
      throw new Error(`home video leaked into month page: ${dirSlug}`);
    }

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
  ["元旦跨年", "1/1（五）– 1/3（日）", "3 日", "碰上日本新年，很多小店休息", "red", "/?city=tokyo&start=2027-01-01&end=2027-01-03"],
  ["農曆春節", "2/4（四）– 2/10（三）", "7 日（請2休11）", "碰上韓國春節 2/6–2/9，很多店休息；去日本還好，就是機票貴", "red", "/?city=tokyo&start=2027-02-04&end=2027-02-10"],
  ["228 和平紀念日", "2/27（六）– 3/1（一）", "3 日", "日本沒大連假、去九州關西看梅花划算；韓國 3/1 三一節連休，去韓國房價會貴一點", "green", "/?city=fukuoka&start=2027-02-27&end=2027-03-01"],
  ["兒童與清明節", "4/3（六）– 4/6（二）", "4 日（請3休9）", "正好櫻花開最滿的時候，看櫻花首爾比京都便宜", "yellow", "/?city=seoul&start=2027-04-03&end=2027-04-07"],
  ["勞動節連假", "4/30（五）– 5/2（日）", "3 日", "正好撞上日本黃金週（4/29–5/5），這時候別飛日本", "red", "/?city=tokyo&start=2027-04-30&end=2027-05-02"],
  ["端午節（週三）", "6/9（三）", "1 日（請2休5）", "沒碰上日韓連假；北海道 6 月沒有梅雨，很適合去", "green", "/?city=hokkaido&start=2027-06-05&end=2027-06-09"],
  ["中秋節（週三）", "9/15（三）", "1 日（請2休5）", "撞上韓國中秋（9/14–9/16），很多店休息；這時候飛日本比較好", "red", "/?city=seoul&start=2027-09-14&end=2027-09-16"],
  ["國慶日連假", "10/9（六）– 10/11（一）", "3 日", "碰上日本體育日三連休（10/9–10/11），房間要提早訂", "yellow", "/?city=osaka&start=2027-10-09&end=2027-10-11"],
  ["光復節連假", "10/23（六）– 10/25（一）", "3 日", "沒碰上日韓連假！北海道、首爾看楓葉銀杏，這段時間最棒", "green", "/?city=hokkaido&start=2027-10-23&end=2027-10-25"],
  ["行憲紀念日", "12/24（五）– 12/26（日）", "3 日", "聖誕點燈最熱鬧，日本還沒開始新年大休息，氣氛很好", "yellow", "/?city=tokyo&start=2027-12-24&end=2027-12-26"]
];

const jpRows = [
  ["日本新年假期（很多小店休息、房價最貴）", "12/29 – 1/3", "大家都返鄉，12/29 起很多小餐廳休息，1/1–1/2 最明顯"],
  ["成人之日三連休", "1/9 – 1/11", "滑雪場和溫泉區人會變多"],
  ["建國紀念日", "2/11（四）", "單日國定假，日本人請假湊長假，景點人變多"],
  ["天皇誕生日", "2/23（二）", "單日國定假，皇居一帶人多"],
  ["春分三連休", "3/20 – 3/22", "櫻花快開了，週末住宿偏貴"],
  ["日本黃金週（GW）", "4/29 – 5/5", "全年塞車最嚴重、住宿最貴的一週，先避開"],
  ["海之日三連休", "7/17 – 7/19", "暑假開始，富良野薰衣草也開最滿"],
  ["山之日", "8/11（三）", "單日國定假，連著盂蘭盆一起請假的人多"],
  ["盂蘭盆節", "8/13 – 8/16", "日本國內大移動，又熱，車票和飯店都貴"],
  ["敬老之日三連休", "9/18 – 9/20", "2027 沒有 5 天長假，但這三天人還是偏多"],
  ["秋分之日", "9/23（四）", "單日國定假"],
  ["體育之日三連休", "10/9 – 10/11", "與台灣國慶連假完全重疊"],
  ["文化之日", "11/3（三）", "單日國定假，賞楓季人多"],
  ["勤勞感謝賞楓週", "11/21 – 11/23", "京都、東京紅葉最紅的時候，住宿全年最難訂"]
];

const holidaysFaq = {
  "@context": "https://schema.org",
  "@type": "FAQPage",
  "mainEntity": [
    {
      "@type": "Question",
      "name": "2027 年去日本旅遊最應該避開哪些日期？",
      "acceptedAnswer": { "@type": "Answer", "text": "這幾段先避開：日本黃金週（4/29–5/5）、盂蘭盆節（8/13–8/16）、新年假期（12/29–1/3），還有跟台灣國慶重疊的體育日三連休（10/9–10/11）。" }
    },
    {
      "@type": "Question",
      "name": "2027 年去韓國旅遊要避開哪幾天？",
      "acceptedAnswer": { "@type": "Answer", "text": "2027 年韓國春節（2/6–2/9）和韓國中秋（9/14–9/16），很多餐廳和傳統市場會休息，KTX 火車票也很難搶，能錯開就錯開。五月和十月不是整段連假，只有 5/1、5/3、5/5 和 10/3、10/4、10/9、10/11 放假，中間的平常日子不用避開。" }
    }
  ]
};

const holidaysBreadcrumb = {
  "@context": "https://schema.org",
  "@type": "BreadcrumbList",
  "itemListElement": [
    { "@type": "ListItem", "position": 1, "name": "首頁", "item": `${SITE_URL}/` },
    { "@type": "ListItem", "position": 2, "name": "2027 台日韓連假總表", "item": holidaysPageUrl }
  ]
};

// 連假 × 城市深度評估入口（56 頁，2E 節產出）：每個台灣連假 × 8 城
const holCityLinks = HOLIDAY_PAGES.map((hp, i) => {
  const h = LEAVE_HACKS[i];
  const md = s => `${parseInt(s.slice(5, 7), 10)}/${parseInt(s.slice(8), 10)}`;
  const cities = Object.entries(CITIES).map(([id, c]) => `<a class="link" style="display:inline-flex;align-items:center;min-height:44px;padding:0 6px;" href="/holidays/${hp.slug}-${id}/">${c.name}</a>`).join("");
  return `<div style="padding:12px 0;border-top:1px solid var(--ink-14);"><strong>${hp.name}</strong> <span style="font-family:'DM Mono',monospace;font-size:0.8rem;color:var(--ink-48);">${md(h.start)}–${md(h.end)}</span><div style="display:flex;flex-wrap:wrap;gap:0 6px;margin-top:2px;">${cities}</div></div>`;
}).join("");

const holidaysHtml = `<!DOCTYPE html>
<html lang="zh-Hant-TW">
<head>
  <meta charset="UTF-8" />
  <meta name="google-site-verification" content="uzIEgHhX5gjLepmAdURqjD2dY5Izp80ZyjIs9dw4qco" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <link rel="icon" href="/favicon.ico" sizes="16x16 32x32 48x48" />
  <link rel="icon" href="/favicon.svg" type="image/svg+xml" />
  <link rel="icon" href="/favicon-16x16.png" type="image/png" sizes="16x16" />
  <link rel="icon" href="/favicon-32x32.png" type="image/png" sizes="32x32" />
  <link rel="icon" href="/favicon-48x48.png" type="image/png" sizes="48x48" />
  <link rel="icon" href="/favicon-96x96.png" type="image/png" sizes="96x96" />
  <link rel="icon" href="/icon-192.png" type="image/png" sizes="192x192" />
  <link rel="icon" href="/icon-512.png" type="image/png" sizes="512x512" />
  <link rel="apple-touch-icon" href="/apple-touch-icon.png" sizes="180x180" />
  <link rel="manifest" href="/site.webmanifest" />
  <meta name="theme-color" content="#1A1A18" />
  <title>2027 台灣×日本×韓國 連假避雷總表與請假攻略（116年行事曆）｜FunGo365</title>
  <meta name="description" content="2027 台日韓連假對照：清明請 3 休 9（4/3–4/11）、端午請 2 休 5（6/5–6/9）、中秋請 2 休 5（9/11–9/15）；勞動連假 4/30–5/2 撞日本黃金週、中秋撞韓國中秋 9/14–9/16，哪段去最划算一次看清。" />
  <link rel="canonical" href="${holidaysPageUrl}" />
  <meta property="og:type" content="article" />
  <meta property="og:title" content="2027 台灣×日本×韓國 連假避雷總表與請假攻略（116年行事曆）｜FunGo365" />
  <meta property="og:description" content="2027 台日韓連假對照：清明請 3 休 9（4/3–4/11）、端午請 2 休 5（6/5–6/9）、中秋請 2 休 5（9/11–9/15）；勞動連假 4/30–5/2 撞日本黃金週、中秋撞韓國中秋 9/14–9/16，哪段去最划算一次看清。" />
  <meta property="og:url" content="${holidaysPageUrl}" />
  <meta property="og:image" content="${SITE_URL}/og-cover.png" />
  <meta property="og:image:width" content="1200" />
  <meta property="og:image:height" content="630" />
  <meta property="og:image:alt" content="FunGo365 2027 台日韓連假避雷總表" />
  <meta name="twitter:card" content="summary_large_image" />
  <script type="application/ld+json">${JSON.stringify(holidaysFaq)}</script>
  <script type="application/ld+json">${JSON.stringify(holidaysBreadcrumb)}</script>
  <script async src="https://www.googletagmanager.com/gtag/js?id=G-YHX7DJHBJK"></script>
  <script>window.dataLayer=window.dataLayer||[];function gtag(){dataLayer.push(arguments);}gtag('js',new Date());gtag('config','G-YHX7DJHBJK');</script>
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
    :root { --paper:#F5F2EB; --surface:#FDFCF9; --ink:#1A1A18; --ink-72:rgba(26,26,24,0.72); --ink-48:rgba(26,26,24,0.62); --ink-12:rgba(26,26,24,0.12); --opt-bg:#E5EFE8; --opt-ink:#1D5233; --std-bg:#F6EFE0; --std-ink:#7D5410; --peak-bg:#F6E3DF; --peak-ink:#9E382A; }
    * { box-sizing:border-box; }
    body { margin:0; background:var(--paper); color:var(--ink); font-family:'Noto Sans TC',sans-serif; line-height:1.7; letter-spacing:0.03em; }
    .wrap { max-width:960px; margin:0 auto; padding:0 16px; }
    .header { padding:40px 0 28px; text-align:center; }
    .eyebrow { font-family:'DM Mono',monospace; font-size:0.72rem; letter-spacing:0.2em; color:var(--ink-48); margin-bottom:10px; }
    h1 { font-family:'Noto Serif TC',serif; font-size:clamp(1.5rem,3.6vw,2.15rem); margin:0 0 10px; letter-spacing:0.08em; }
    h1 .seg { display:inline-block; }
    .sub { color:var(--ink-72); font-size:0.9rem; margin:0 0 18px; }
    .back-btn { display:inline-block; background:var(--ink); color:var(--surface); text-decoration:none; padding:12px 22px; border-radius:4px; font-size:0.84rem; letter-spacing:0.06em; min-height:44px; }
    .sub-btn { display:inline-block; background:var(--ink); color:var(--surface); text-decoration:none; padding:12px 18px; border-radius:4px; font-size:0.84rem; letter-spacing:0.04em; min-height:44px; margin:0 8px 8px 0; border:none; cursor:pointer; font-family:inherit; }
    .sub-btn.ghost { background:var(--surface); color:var(--ink); border:1px solid var(--ink-12); }
    .ics-note { font-size:0.82rem; color:var(--ink-72); margin:6px 0 0; }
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
${TOP_NAV_CSS}
  </style>
</head>
<body>
  <a class="skip-link" href="#main">跳到主要內容</a>
  <div class="wrap">
    ${siteTopNav("holidays")}
    <main id="main" tabindex="-1">
    <header class="header">
      <h1><span class="seg">2027 台・日・韓</span> <span class="seg">連假避雷總表</span></h1>
      <p class="sub">日期照行政院人事行政總處 116 年行事曆和日韓官方假期對過了（2027 全年不用補班）</p>
      <a href="/" class="back-btn">← 打開月曆，挑最划算的出發日</a>
    </header>

    <section class="card" id="ics-subscribe" aria-label="訂閱 2027 連假行事曆">
      <h2>訂閱 2027 連假行事曆</h2>
      <p style="color:var(--ink-72);font-size:0.9rem;margin:0 0 14px;">訂一次，2027 台日韓連假就進你的行事曆。</p>
      <div>
        <a class="sub-btn" href="webcal://${SITE_URL.replace(/^https?:\/\//, "")}/2027-holidays.ics">訂閱行事曆（iPhone / Mac 點此）</a>
        <a class="sub-btn ghost" href="${SITE_URL}/2027-holidays.ics">下載 .ics 檔案</a>
        <button type="button" class="sub-btn ghost" onclick="copyIcsUrl()">複製訂閱網址</button>
        <span id="icsMsg" style="font-size:0.82rem;color:var(--ink-72);" aria-live="polite"></span>
      </div>
      <p class="ics-note">iPhone：點「訂閱行事曆」後按提示加入即可。Google 日曆：設定 → 新增日曆 → 輸入網址，貼上 ${SITE_URL}/2027-holidays.ics。</p>
      <script>
      function copyIcsUrl() {
        var url = "${SITE_URL}/2027-holidays.ics";
        var msg = document.getElementById("icsMsg");
        function done(ok) { msg.textContent = ok ? "已複製，貼進行事曆就能訂閱。" : "複製失敗，請直接長按網址複製。"; }
        if (navigator.clipboard && navigator.clipboard.writeText) {
          navigator.clipboard.writeText(url).then(function(){ done(true); }, function(){ fallback(); });
        } else { fallback(); }
        function fallback() {
          try {
            var ta = document.createElement("textarea");
            ta.value = url; ta.setAttribute("readonly", "");
            ta.style.position = "fixed"; ta.style.top = "0"; ta.style.opacity = "0";
            document.body.appendChild(ta); ta.focus(); ta.setSelectionRange(0, ta.value.length);
            var ok = document.execCommand("copy"); ta.remove(); done(ok);
          } catch (e) { done(false); }
        }
      }
      </script>
    </section>

    <section class="card">
      <h2>一、2027 台灣連假：去日韓會不會撞上當地連假？</h2>
      <table>
        <thead>
          <tr><th>台灣連假</th><th>放假日期</th><th>天數／請假怎麼請</th><th>去日韓要注意什麼</th><th>月曆</th></tr>
        </thead>
        <tbody>
          ${twRows.map(([name, dt, days, note, lvl, href]) => `
          <tr>
            <td><strong>${name}</strong></td>
            <td style="font-family:'DM Mono',monospace;">${dt}</td>
            <td>${days}</td>
            <td><span class="pill p-${lvl}">${lvl === "red" ? "人多又貴" : (lvl === "yellow" ? "比平常貴一點" : "這段去不錯")}</span> ${note}</td>
            <td><a class="link" href="${href}">看月曆 →</a></td>
          </tr>`).join("")}
        </tbody>
      </table>
    </section>

    <section class="card">
      <h2>一張圖看完：哪幾段先避開、哪幾段去剛好</h2>
      <p style="color:var(--ink-72);font-size:0.9rem;margin:0 0 14px;">點圖看大圖。</p>
      <a href="/assets/2027-holidays-infographic.webp"><img src="/assets/2027-holidays-infographic.webp" alt="2027 台灣連假去日韓對照圖：元旦、春節、勞動節、中秋人多又貴；清明、國慶、行憲比平常貴一點；228、端午、光復這段去不錯" width="2400" height="2487" loading="lazy" style="width:100%;height:auto;display:block;" /></a>
    </section>

    <section class="card">
      <h2>二、2027 日本連假清單（這幾段盡量錯開）</h2>
      <table>
        <thead>
          <tr><th>日本假期</th><th>日期</th><th>對旅行的影響</th></tr>
        </thead>
        <tbody>
          ${jpRows.map(([n, d, desc]) => `
          <tr><td><strong>${n}</strong></td><td style="font-family:'DM Mono',monospace;">${d}</td><td>${desc}</td></tr>`).join("")}
        </tbody>
      </table>
    </section>

    <section class="card">
      <h2>三、2027 韓國大連假（很多餐廳會休息）</h2>
      <table>
        <thead><tr><th>韓國假期</th><th>日期</th><th>對旅行的影響</th></tr></thead>
        <tbody>
          <tr><td><strong>韓國農曆新年（Seollal）</strong></td><td style="font-family:'DM Mono',monospace;">2/6 – 2/9</td><td>跟台灣春節重疊，很多在地食堂和傳統市場休息 2–3 天，KTX 火車票很難買。</td></tr>
          <tr><td><strong>韓國勞動節・兒童節</strong></td><td style="font-family:'DM Mono',monospace;">5/1、5/3 補假、5/5</td><td>不是整段連假：5/2、5/4 是平常日子。放假那幾天韓國家庭出門玩，首爾、釜山觀光區人會變多。</td></tr>
          <tr><td><strong>韓國顯忠日</strong></td><td style="font-family:'DM Mono',monospace;">6/6</td><td>單日國定假，景點人會變多一點。</td></tr>
          <tr><td><strong>韓國中秋（Chuseok）</strong></td><td style="font-family:'DM Mono',monospace;">9/14 – 9/16</td><td>跟台灣中秋重疊，很多在地老店休息，出發前先確認有沒有開。</td></tr>
          <tr><td><strong>韓國開天節・韓文節</strong></td><td style="font-family:'DM Mono',monospace;">10/3、10/4 補假、10/9、10/11 補假</td><td>不是整週連假：10/5–10/8 是平常上班日，不用避開。放假那幾天飯店會貴一點。</td></tr>
          <tr><td><strong>韓國其他國定假</strong></td><td style="font-family:'DM Mono',monospace;">1/1–1/3、3/1、5/13、7/17–7/19、8/14–8/16、12/25–12/27</td><td>新年三連休、三一節、佛誕節、制憲節三連休、光復節三連休、聖誕三連休，這幾段當地人也放假，景點和海邊人會變多。</td></tr>
        </tbody>
      </table>
    </section>

    <section class="card">
      <h2>四、每個連假去哪個城市好？（56 頁）</h2>
      <p style="color:var(--ink-72);font-size:0.9rem;margin:0 0 8px;">點城市看那段連假去划不划算。</p>
      ${holCityLinks}
    </section>

    <section class="card">
      <h2>常見問題</h2>
      ${holidaysFaq.mainEntity.map(q => `<p style="margin:0 0 12px;"><strong>${q.name}</strong><br />${q.acceptedAnswer.text}</p>`).join("\n      ")}
    </section>
    </main>
    <footer class="footer">
      <a href="/" class="link">回月曆挑日期</a>
      ${FOOTER_CONTACT}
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
// 2B. GENERATE 8 CITY HUB PAGES: /<city>/index.html (P1-2 + P1-1)
// ============================================================================
let hubCount = 0;
for (const [cityId, city] of Object.entries(CITIES)) {
  const countryLabel = city.country === "JP" ? "日本" : "韓國";
  const hubUrl = `${SITE_URL}/${cityId}/`;

  const monthData = city.m.map(([low, high, rainPct, basePrice, wear, bonus], idx) => {
    const level = basePrice >= 1.9 ? "red" : ((basePrice >= 1.4 || rainPct >= 42 || high >= 33) ? "yellow" : "green");
    const levelLabel = level === "red" ? "人多又貴" : (level === "yellow" ? priceShort(basePrice) : (basePrice <= 1.15 ? "最划算" : "比較划算"));
    return { idx, mNum: idx + 1, slug: MONTH_SLUGS[idx], low, high, rainPct, basePrice, wear, bonus, level, levelLabel };
  });

  // Dynamically compute best 3 months, peak 2 months, min/max stats from CITIES data
  const best3 = [...monthData].sort((a, b) => a.basePrice - b.basePrice || a.rainPct - b.rainPct).slice(0, 3);
  const peak2 = [...monthData].sort((a, b) => b.basePrice - a.basePrice || b.rainPct - a.rainPct).slice(0, 2);
  const minPrice = best3[0].basePrice;
  const maxPrice = peak2[0].basePrice;
  const coldest = [...monthData].sort((a, b) => a.low - b.low)[0];
  const hottest = [...monthData].sort((a, b) => b.high - a.high)[0];
  const wettest = [...monthData].sort((a, b) => b.rainPct - a.rainPct)[0];

  const hubTitle = `${TARGET_YEAR} ${city.name}幾月去最便宜？全年 12 月房價貴多少、氣溫與連假總表｜FunGo365`;
  const hubDesc = `${TARGET_YEAR} ${countryLabel}${city.name}全年怎麼挑：最便宜的是 ${best3.map(x => `${x.mNum}月（住宿${multPlain(x.basePrice)}）`).join("、")}，最貴的是 ${peak2.map(x => `${x.mNum}月（住宿${multPlain(x.basePrice)}）`).join("、")}。12 個月房價比平常貴多少、天氣怎樣、哪幾段會撞連假，這裡講清。`;

  const hubFaq = {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    "mainEntity": [
      {
        "@type": "Question",
        "name": `${TARGET_YEAR} 年去${city.name}幾月最便宜、最划算？`,
        "acceptedAnswer": { "@type": "Answer", "text": `照我們算的，${city.name}最便宜的 3 個月是 ${best3.map(x => `${x.mNum}月（住宿${multPlain(x.basePrice)}，下雨機率 ${x.rainPct}%）`).join("、")}，最便宜是${multPlain(minPrice)}。` }
      },
      {
        "@type": "Question",
        "name": `${TARGET_YEAR} 年去${city.name}哪幾個月房價最貴、最容易人擠人？`,
        "acceptedAnswer": { "@type": "Answer", "text": `${city.name}全年住宿最貴的是 ${peak2.map(x => `${x.mNum}月（住宿${multPlain(x.basePrice)}，${x.bonus}）`).join("和")}，最貴${multPlain(maxPrice)}；要是再撞上當地大連假，還會更貴。` }
      },
      {
        "@type": "Question",
        "name": `${city.name}什麼時候最冷、最熱、最多雨？`,
        "acceptedAnswer": { "@type": "Answer", "text": `${city.name}最冷是 ${coldest.mNum} 月（${coldest.low}–${coldest.high}°C），最熱是 ${hottest.mNum} 月（${hottest.low}–${hottest.high}°C），雨下最多的是 ${wettest.mNum} 月（下雨機率約 ${wettest.rainPct}%）。` }
      }
    ]
  };

  const hubBreadcrumb = {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    "itemListElement": [
      { "@type": "ListItem", "position": 1, "name": "首頁", "item": `${SITE_URL}/` },
      { "@type": "ListItem", "position": 2, "name": `${city.name} ${TARGET_YEAR} 全年怎麼挑`, "item": hubUrl }
    ]
  };

  const otherHubs = Object.entries(CITIES)
    .filter(([id]) => id !== cityId)
    .map(([id, c]) => `<a class="link" href="/${id}/">${c.name}全年</a>`)
    .join(" · ");

  const hubHtml = `<!DOCTYPE html>
<html lang="zh-Hant-TW">
<head>
  <meta charset="UTF-8" />
  <meta name="google-site-verification" content="uzIEgHhX5gjLepmAdURqjD2dY5Izp80ZyjIs9dw4qco" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <link rel="icon" href="/favicon.ico" sizes="16x16 32x32 48x48" />
  <link rel="icon" href="/favicon.svg" type="image/svg+xml" />
  <link rel="icon" href="/favicon-16x16.png" type="image/png" sizes="16x16" />
  <link rel="icon" href="/favicon-32x32.png" type="image/png" sizes="32x32" />
  <link rel="icon" href="/favicon-48x48.png" type="image/png" sizes="48x48" />
  <link rel="icon" href="/favicon-96x96.png" type="image/png" sizes="96x96" />
  <link rel="icon" href="/icon-192.png" type="image/png" sizes="192x192" />
  <link rel="icon" href="/icon-512.png" type="image/png" sizes="512x512" />
  <link rel="apple-touch-icon" href="/apple-touch-icon.png" sizes="180x180" />
  <link rel="manifest" href="/site.webmanifest" />
  <meta name="theme-color" content="#1A1A18" />
  <title>${hubTitle}</title>
  <meta name="description" content="${hubDesc}" />
  <link rel="canonical" href="${hubUrl}" />
  <meta property="og:type" content="article" />
  <meta property="og:title" content="${hubTitle}" />
  <meta property="og:description" content="${hubDesc}" />
  <meta property="og:url" content="${hubUrl}" />
  <meta property="og:image" content="${SITE_URL}/assets/og-${cityId}.jpg" />
  <meta property="og:image:width" content="1200" />
  <meta property="og:image:height" content="630" />
  <meta property="og:image:alt" content="${city.name}城市實景與 FunGo365 日韓旅期指數" />
  <meta name="twitter:card" content="summary_large_image" />
  <script type="application/ld+json">${JSON.stringify(hubFaq)}</script>
  <script type="application/ld+json">${JSON.stringify(hubBreadcrumb)}</script>
  <script async src="https://www.googletagmanager.com/gtag/js?id=G-YHX7DJHBJK"></script>
  <script>window.dataLayer=window.dataLayer||[];function gtag(){dataLayer.push(arguments);}gtag('js',new Date());gtag('config','G-YHX7DJHBJK');</script>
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
    :root { --paper:#F5F2EB; --surface:#FDFCF9; --ink:#1A1A18; --ink-72:rgba(26,26,24,0.72); --ink-48:rgba(26,26,24,0.62); --ink-14:rgba(26,26,24,0.14); --opt-bg:#E5EFE8; --opt-ink:#1D5233; --std-bg:#F6EFE0; --std-ink:#7D5410; --peak-bg:#F6E3DF; --peak-ink:#9E382A; }
    * { box-sizing:border-box; }
    body { margin:0; background:var(--paper); color:var(--ink); font-family:'Noto Sans TC',sans-serif; font-size:16px; line-height:1.7; letter-spacing:0.03em; }
    .wrap { max-width:960px; margin:0 auto; padding:0 16px; }
    @media (min-width:768px) { .wrap { padding:0 36px; } }
    .crumb { padding:24px 0 12px; font-size:0.8rem; color:var(--ink-48); }
    .crumb a { color:var(--ink-72); text-decoration:underline; text-underline-offset:4px; }
    .hero { padding:12px 0 32px; border-bottom:1px solid var(--ink-14); }
    .eyebrow { font-family:'DM Mono',monospace; font-size:0.72rem; letter-spacing:0.18em; color:var(--ink-48); margin-bottom:8px; }
    h1 { font-family:'Noto Serif TC',serif; font-size:clamp(1.65rem,4vw,2.2rem); margin:0 0 12px; line-height:1.35; letter-spacing:0.04em; }
    .hero-sub { color:var(--ink-72); font-size:0.94rem; margin:0 0 14px; max-width:680px; }
    .hero-answer { font-size:1rem; line-height:1.75; margin:0 0 22px; max-width:720px; }
    .city-hero { margin:0 0 22px; }
    .city-hero img { display:block; width:100%; height:auto; aspect-ratio:16/9; object-fit:cover; object-position:50% 42%; border-radius:6px; }
    .focus-row { display:flex; flex-wrap:wrap; align-items:baseline; gap:12px 32px; margin-bottom:22px; }
    .focus-num { font-family:'DM Mono',monospace; font-size:clamp(2.6rem,7vw,3.4rem); font-weight:500; line-height:1.05; color:var(--opt-ink); }
    .focus-meta { font-size:0.88rem; color:var(--ink-72); }
    .cta-btn { display:inline-flex; align-items:center; min-height:44px; padding:0 22px; background:var(--ink); color:var(--surface); text-decoration:none; border-radius:4px; font-size:0.88rem; letter-spacing:0.06em; }
    .cta-btn:hover { opacity:0.86; }
    .sec { padding:32px 0 8px; border-bottom:1px solid var(--ink-14); }
    .rate-def { font-size:0.9rem; color:var(--ink-72); margin:0 0 4px; }
    .rate-legend { font-size:0.82rem; color:var(--ink-48); margin:0 0 12px; }
    .rate-legend .dot { display:inline-block; width:9px; height:9px; border-radius:50%; margin:0 4px 0 10px; vertical-align:baseline; }
    .rate-legend .dot:first-child { margin-left:0; }
    .rate-table-wrap { overflow-x:auto; -webkit-overflow-scrolling:touch; margin:0 0 8px; }
    .rate-table { border-collapse:collapse; width:100%; min-width:600px; font-size:14px; }
    .rate-table th, .rate-table td { padding:8px 6px; text-align:center; border-bottom:1px solid var(--ink-14); font-variant-numeric:tabular-nums; }
    .rate-table thead th { font-weight:500; color:var(--ink-48); border-top:1px solid var(--ink-14); }
    .rate-table th.city { text-align:left; font-weight:700; white-space:nowrap; position:sticky; left:0; background:var(--paper); padding-right:14px; }
    .rate-table td.low { background:var(--opt-bg); color:var(--opt-ink); font-weight:700; }
    .rate-table td.high { background:var(--peak-bg); color:var(--peak-ink); font-weight:700; }
    h2 { font-family:'Noto Serif TC',serif; font-size:1.2rem; margin:0 0 16px; letter-spacing:0.05em; }
    .top3-list { list-style:none; margin:0 0 24px; padding:0; }
    .top3-list li { display:flex; flex-wrap:wrap; justify-content:space-between; align-items:baseline; gap:8px 16px; padding:14px 0; border-bottom:1px solid var(--ink-14); }
    .top3-list li:last-child { border-bottom:none; }
    table { width:100%; border-collapse:collapse; text-align:left; font-size:0.88rem; margin-bottom:24px; }
    th { font-weight:500; font-size:0.76rem; color:var(--ink-48); padding:0 12px 12px 0; border-bottom:1px solid var(--ink-14); }
    td { padding:14px 12px 14px 0; border-bottom:1px solid var(--ink-14); vertical-align:middle; }
    @media (max-width:640px) {
      table, tbody, tr, td { display:block; width:100%; }
      thead { display:none; }
      tr { padding:14px 0 12px; border-bottom:1px solid var(--ink-14); }
      td { border:none; padding:2px 0; }
      td .link { display:inline-flex; align-items:center; min-height:44px; }
    }
    .pill { display:inline-block; padding:3px 10px; border-radius:999px; font-size:0.74rem; font-weight:500; }
    .p-green { background:var(--opt-bg); color:var(--opt-ink); }
    .p-yellow { background:var(--std-bg); color:var(--std-ink); }
    .p-red { background:var(--peak-bg); color:var(--peak-ink); }
    .link { color:var(--ink); text-decoration:underline; text-underline-offset:4px; white-space:nowrap; }
    .faq-item { padding:14px 0; border-bottom:1px solid var(--ink-14); }
    .faq-item:last-child { border-bottom:none; }
    .faq-q { font-weight:700; font-size:0.95rem; margin:0 0 6px; }
    .faq-a { margin:0; font-size:0.88rem; color:var(--ink-72); }
    .footer { padding:28px 0 44px; font-size:0.78rem; color:var(--ink-48); line-height:1.9; }
${TOP_NAV_CSS}
  </style>
</head>
<body>
  <a class="skip-link" href="#main">跳到主要內容</a>
  <div class="wrap">
    ${siteTopNav("")}
    <main id="main" tabindex="-1">
    <nav class="crumb" aria-label="麵包屑導覽">
      <a href="/">首頁</a> / <span>${city.name} ${TARGET_YEAR} 全年怎麼挑</span>
    </nav>

    <header class="hero">
      <h1>${TARGET_YEAR} ${city.name}幾月去最便宜？全年 12 個月怎麼挑</h1>
      <p class="hero-answer"><strong>先講結論：</strong>2027 年${city.name}最便宜是 ${best3[0].mNum} 月，住宿整月平均${multPlain(best3[0].basePrice)}，一晚約 ${(Math.round(city.baseNight * best3[0].basePrice / 10) * 10).toLocaleString("en-US")} 元（2 人 1 房，氣溫 ${best3[0].low}–${best3[0].high}°C、下雨機率 ${best3[0].rainPct}%）；最貴是 ${peak2[0].mNum} 月，住宿${multPlain(peak2[0].basePrice)}。房價是模型試算、不是即時報價，算法看<a class="link" href="/methodology/">房價怎麼算</a>。</p>
      <figure class="city-hero"><img src="/assets/city-${cityId}.webp" alt="${city.name}城市插畫" width="1200" height="1591" loading="eager" fetchpriority="high" /></figure>
      <div class="focus-row">
        <div class="focus-num">${(Math.round(city.baseNight * minPrice / 10) * 10).toLocaleString("en-US")}元</div>
        <div class="focus-meta">${best3[0].mNum} 月最便宜（2 人 1 房）｜最貴是 ${peak2[0].mNum} 月，住宿${multPlain(maxPrice)}</div>
      </div>
      <a href="/?city=${cityId}" class="cta-btn">打開月曆，挑去${city.name}的日期 →</a>
    </header>

    <section class="sec" aria-label="最佳 3 個月推薦">
      <h2>${TARGET_YEAR} 我最推薦這 3 個月去${city.name}</h2>
      <ul class="top3-list">
        ${best3.map((x, i) => `
        <li>
          <div>
            <strong>0${i + 1} · ${city.name} ${x.mNum} 月</strong>
            <span class="pill p-${x.level}" style="margin-left:8px;">${x.levelLabel}</span>
            <div style="font-size:0.85rem;color:var(--ink-72);margin-top:4px;">住宿${multPlain(x.basePrice)}，一晚約 ${(Math.round(city.baseNight * x.basePrice / 10) * 10).toLocaleString("en-US")} 元 · 氣溫 ${x.low}–${x.high}°C · 下雨機率 ${x.rainPct}%｜${x.bonus}${x.mNum === 2 ? (city.country === "KR" ? "｜注意：2/6–2/9 韓國春節很多店休息，避開那幾天" : "｜注意：2/4–2/10 台灣春節機票最貴，避開那週") : ""}</div>
          </div>
          <a class="link" href="/${cityId}-${x.slug}/" style="min-height:44px;display:inline-flex;align-items:center;">看 ${x.mNum} 月怎麼玩 →</a>
        </li>`).join("")}
      </ul>
    </section>

    <section class="sec" aria-label="全年 12 月對照表">
      <h2>${city.name} 1 到 12 月，房價和天氣一次看</h2>
      <table>
        <thead>
          <tr><th>月份</th><th>貴不貴</th><th>房價（比平常貴多少）</th><th>氣溫</th><th>下雨機率</th><th>這個月有什麼</th><th>月曆</th></tr>
        </thead>
        <tbody>
          ${monthData.map(x => `
          <tr>
            <td><strong>${x.mNum} 月</strong></td>
            <td><span class="pill p-${x.level}">${x.levelLabel}</span></td>
            <td>${multPlain(x.basePrice)}<br /><span style="color:var(--ink-72);font-size:0.85rem;">一晚約 ${(Math.round(city.baseNight * x.basePrice / 10) * 10).toLocaleString("en-US")} 元</span></td>
            <td style="font-family:'DM Mono',monospace;">${x.low}–${x.high}°C</td>
            <td style="font-family:'DM Mono',monospace;">${x.rainPct}%</td>
            <td>${x.bonus}</td>
            <td><a class="link" href="/${cityId}-${x.slug}/">看月曆 →</a></td>
          </tr>`).join("")}
        </tbody>
      </table>
    </section>

    ${affiliateTextStrip(cityId, "hub", bestWeekInMonth(city, best3[0].idx))}

    <section class="sec" aria-label="常見問題">
      <h2>大家最常問的</h2>
      ${hubFaq.mainEntity.map(q => `
      <div class="faq-item">
        <p class="faq-q">${q.name}</p>
        <p class="faq-a">${q.acceptedAnswer.text}</p>
      </div>`).join("")}
    </section>

    </main>
    <footer class="footer">
      <div><strong>其他城市全年怎麼挑：</strong>${otherHubs}</div>
      <div><a class="link" href="/2027-holidays/">2027 台日韓連假總表</a> · <a class="link" href="/">回 FunGo365 首頁</a></div>
      ${FOOTER_CONTACT}
    </footer>
  </div>
  <!-- Affiliates.One 聯盟網頻道驗證（2026-12-07） -->
  <script>var ConverlyCustomData = {channelId: null};</script>
  <script async defer src="https://cdn.adotone.com/production/adlinks/4ea56ffe4bad67dafd901913775122aea1146c6fa54272db72d29a95b0e9190f.js"></script>
</body>
</html>
`;

  const hubDir = path.resolve(cityId);
  fs.mkdirSync(hubDir, { recursive: true });
  fs.writeFileSync(path.join(hubDir, "index.html"), hubHtml, "utf8");
  urls.push(hubUrl);
  hubCount++;
}

// ============================================================================
// 2C. GENERATE COLUMN PAGES: /column/ + /column/<slug>/ (batch 1+2, 10 articles)
//    Source: ./content/column/*.md (in repo; missing -> skip, keep existing pages)
//    Homepage teaser: injected into index.html between COLUMN_TEASER markers.
// ============================================================================
const COLUMN_PUBLISH_DATE = "2026-12-10";
const COLUMN_SLUG_OVERRIDES = { "golden-week": "golden-week-2027" };
const COLUMN_EDITOR_NOTES = {};
// 各篇發布日（未列者用 COLUMN_PUBLISH_DATE）
const COLUMN_PUBLISH_DATES = {
  "qingming-9-days": "2026-12-12",
  "busan-winter": "2026-12-12",
  "hokkaido-june": "2026-12-12",
  "ohara-sanzenin": "2026-12-12",
  "fukuoka-october": "2026-12-12",
  "dragon-boat-june": "2026-12-13",
  "tokyo-june": "2026-12-13",
  "hokkaido-lavender": "2026-12-13",
  "osaka-castle": "2026-12-13",
  "kyoto-october": "2026-12-13",
  "korea-mid-autumn": "2026-12-14",
  "okinawa-whale": "2026-12-14",
  "kyoto-maple": "2026-12-14",
  "itoshima-coast": "2026-12-14",
  "busan-october": "2026-12-14",
  "fukuoka-228": "2026-12-15",
  "tokyo-december-lights": "2026-12-15",
  "gamcheon-village": "2026-12-15",
  "hokkaido-november": "2026-12-15",
  "golden-week-after": "2026-12-15",
  "japan-korea-off-season": "2026-12-15",
  "singapore-f1-national-day": "2026-12-19",
  "spring-festival-city-compare": "2026-12-20",
  "leave-leverage-2027": "2026-12-20",
  "national-day-city-compare": "2026-12-20",
  "hokkaido-snow-festival-2027": "2026-12-20",
  "kyoto-maple-2027-price": "2026-12-20",
  "hakone-onsen": "2026-12-21",
  "yufuin-onsen": "2026-12-22",
  "noboribetsu-onsen": "2026-12-22",
  "osaka-itinerary": "2026-12-22",
  "fukuoka-itinerary": "2026-12-22",
  "fukuoka-food": "2026-12-23",
  "okinawa-itinerary": "2026-12-23",
  "sakura-8-cities-2027": "2026-12-23",
  "japan-tax-refund": "2026-12-24",
  "busan-itinerary": "2026-12-24",
  "seoul-climate-card": "2026-12-25",
  "seoul-itinerary": "2026-12-25",
  "hokkaido-itinerary": "2026-12-26",
  "uji-half-day": "2026-12-27",
  "kyoto-itinerary": "2026-12-27",
  "japan-korea-local-holidays-2027": "2026-12-28",
  "beppu-onsen": "2026-12-29",
  "kamakura-day-trip": "2026-12-30",
  "busan-food": "2026-12-31",
  "osaka-food": "2026-12-31",
  "seoul-shopping": "2027-01-01",
  "tokyo-food": "2027-01-01",
  "toyako-onsen": "2027-01-02"
};
const columnPublishDate = slug => COLUMN_PUBLISH_DATES[slug] || COLUMN_PUBLISH_DATE;
// 客人看的分類：由既有「切角」＋slug 題材歸類，資料驅動不手寫每篇
function columnCategory(a) {
  if (/-food$/.test(a.slug)) return "美食";
  if (/onsen/.test(a.slug) || a.angle === "溫泉") return "溫泉";
  if (/itinerary|day-trip|half-day/.test(a.slug) || a.angle === "城市區域路線" || a.angle === "路線規劃") return "路線";
  if (a.angle === "美食型") return "美食";
  if (a.angle === "風景型") return "季節風景";
  if (a.angle === "景觀型" || a.angle === "冷門潛力點") return "城市散步";
  if (a.angle === "交通票券型") return "交通票券";
  if (a.angle === "購物型") return "購物退稅";
  return "連假請假";
}
const columnDateLabel = d => `${parseInt(d.slice(5,7),10)}/${parseInt(d.slice(8),10)}`;
// 每篇分潤/CTA 的情境日期：跟文章講的那段時間對齊，不拿任意月份的便宜週冒充
const COLUMN_CONTEXT = {
  "golden-week-2027": ["tokyo","2027-05-06","2027-05-10"], "fukuoka-winter": ["fukuoka","2027-01-17","2027-01-21"],
  "sakura-countdown": ["fukuoka","2027-03-25","2027-03-29"], "kiyosumi-shirakawa": ["tokyo","2027-10-16","2027-10-20"],
  "okinawa-december": ["okinawa","2027-12-10","2027-12-12"], "korea-new-year": ["seoul","2027-02-13","2027-02-17"],
  "osaka-february": ["osaka","2027-02-14","2027-02-18"], "hokkaido-snow": ["hokkaido","2027-03-14","2027-03-18"],
  "iksun-dong": ["seoul","2027-09-04","2027-09-08"], "seoul-october": ["seoul","2027-10-15","2027-10-17"],
  "golden-week-guide": ["tokyo","2027-05-06","2027-05-10"], "qingming-9-days": ["tokyo","2027-04-03","2027-04-11"],
  "busan-winter": ["busan","2027-01-17","2027-01-21"], "hokkaido-june": ["hokkaido","2027-06-13","2027-06-17"],
  "ohara-sanzenin": ["kyoto","2027-05-15","2027-05-19"], "fukuoka-october": ["fukuoka","2027-10-15","2027-10-17"],
  "dragon-boat-june": ["hokkaido","2027-06-05","2027-06-09"], "tokyo-june": ["tokyo","2027-06-13","2027-06-17"],
  "hokkaido-lavender": ["hokkaido","2027-06-20","2027-06-24"], "osaka-castle": ["osaka","2027-10-16","2027-10-20"],
  "kyoto-october": ["kyoto","2027-10-15","2027-10-17"], "korea-mid-autumn": ["seoul","2027-09-18","2027-09-22"],
  "okinawa-whale": ["okinawa","2027-01-17","2027-01-21"], "kyoto-maple": ["kyoto","2027-10-16","2027-10-20"],
  "itoshima-coast": ["fukuoka","2027-10-16","2027-10-20"], "busan-october": ["busan","2027-10-15","2027-10-17"],
  "fukuoka-228": ["fukuoka","2027-02-27","2027-03-01"], "tokyo-december-lights": ["tokyo","2027-12-10","2027-12-14"],
  "gamcheon-village": ["busan","2027-05-15","2027-05-19"], "hokkaido-november": ["hokkaido","2027-11-12","2027-11-14"],
  "golden-week-after": ["tokyo","2027-05-06","2027-05-10"], "japan-korea-off-season": ["busan","2027-01-17","2027-01-21"],
  "singapore-f1-national-day": ["fukuoka","2027-10-16","2027-10-18"],
  "spring-festival-city-compare": ["okinawa","2027-02-04","2027-02-10"],
  "leave-leverage-2027": ["fukuoka","2027-06-05","2027-06-09"],
  "national-day-city-compare": ["busan","2027-10-09","2027-10-11"],
  "hokkaido-snow-festival-2027": ["hokkaido","2027-02-04","2027-02-08"],
  "kyoto-maple-2027-price": ["kyoto","2027-11-29","2027-12-03"],
  "tokyo-itinerary": ["tokyo","2027-01-15","2027-01-19"],
  "hakone-onsen": ["tokyo","2027-01-04","2027-01-08"],
  "yufuin-onsen": ["fukuoka","2027-01-17","2027-01-21"],
  "noboribetsu-onsen": ["hokkaido","2027-03-11","2027-03-15"],
  "osaka-itinerary": ["osaka","2027-01-17","2027-01-21"],
  "fukuoka-itinerary": ["fukuoka","2027-01-17","2027-01-21"],
  "fukuoka-food": ["fukuoka","2027-01-17","2027-01-21"],
  "okinawa-itinerary": ["okinawa","2027-01-17","2027-01-21"],
  "sakura-8-cities-2027": ["tokyo","2027-03-25","2027-03-29"],
  "japan-tax-refund": ["tokyo","2027-01-04","2027-01-08"],
  "busan-itinerary": ["busan","2027-01-17","2027-01-21"],
  "seoul-climate-card": ["seoul","2027-01-17","2027-01-21"],
  "seoul-itinerary": ["seoul","2027-01-17","2027-01-21"],
  "hokkaido-itinerary": ["hokkaido","2027-03-11","2027-03-15"],
  "uji-half-day": ["kyoto","2027-05-15","2027-05-19"],
  "kyoto-itinerary": ["kyoto","2027-05-15","2027-05-19"],
  "japan-korea-local-holidays-2027": ["tokyo","2027-05-06","2027-05-10"],
  "beppu-onsen": ["fukuoka","2027-01-17","2027-01-21"],
  "kamakura-day-trip": ["tokyo","2027-01-17","2027-01-21"],
  "busan-food": ["busan","2027-01-17","2027-01-21"],
  "osaka-food": ["osaka","2027-02-14","2027-02-18"],
  "seoul-shopping": ["seoul","2027-01-17","2027-01-21"],
  "tokyo-food": ["tokyo","2027-01-17","2027-01-21"],
  "toyako-onsen": ["hokkaido","2027-03-11","2027-03-15"]
};
function offSeasonStrip() {
  const rows = Object.values(CITIES).map(c => {
    const bestIdx = c.m.map((m, i) => [m[3], i]).sort((a, b) => a[0] - b[0])[0][1];
    const w = bestWeekInMonth(c, bestIdx);
    const u = new URL(LINKS[c.id]); u.searchParams.set("checkIn", w.start);
    u.searchParams.set("los", "4"); u.searchParams.set("adults", "2"); u.searchParams.set("rooms", "1");
    const md = s => `${parseInt(s.slice(5,7),10)}/${parseInt(s.slice(8),10)}`;
    return `<div style="padding:10px 0;border-top:1px solid var(--ink-14);"><div><strong>${c.name}</strong> 最便宜是 ${bestIdx+1} 月（${multPlain(c.m[bestIdx][3])}）：</div><div class="aff-list" style="margin:2px 0 0;">
      <a class="link" href="${agodaTrack(u.toString())}" target="_blank" rel="noopener noreferrer sponsored" onclick="gtag('event','click_agoda',{city:'${c.id}',placement:'off-season'})">Agoda 訂房（${md(w.start)} 入住，2 人 1 房）→</a>
      <a class="link" href="${aviasalesSearchUrl(c.iata, w.start, w.end, 2)}" target="_blank" rel="noopener noreferrer sponsored" onclick="gtag('event','click_flight',{city:'${c.id}',placement:'off-season'})">Aviasales 機票（${md(w.start)}–${md(w.end)}，2 人）→</a></div></div>`;
  }).join("");
  return `<section class="sec" aria-label="8 城淡季訂房機票"><h2>8 個城市淡季怎麼訂</h2>
    <p style="color:var(--ink-72);font-size:0.92rem;">每一城都挑它全年最便宜的那個月，日期和人數（2 人 1 房）都幫你帶好了，點下去直接比價。</p>${rows}
    <p class="aff-disc">上面是分潤連結，你的價錢不會變貴。</p></section>`;
}
// 新加坡分潤條：Klook（tpKlook 既有包裝）＋ Aviasales 台北→新加坡（既有 marker）。
// Agoda 東南亞 offer 涵蓋未查證、KKday 目的地表無新加坡，兩者不硬湊。
function singaporeAffiliateStrip() {
  const klookAct = tpKlook(`https://www.klook.com/zh-TW/search/result/?query=${encodeURIComponent("新加坡 門票 體驗")}`);
  const klookTour = tpKlook(`https://www.klook.com/zh-TW/search/result/?query=${encodeURIComponent("新加坡 一日遊")}`);
  const flight = aviasalesSearchUrl("SIN", "2027-10-08", "2027-10-11", 2);
  return `<section class="sec" aria-label="出發前先比價">
      <h2>去新加坡之前，先比價看看</h2>
      <div class="aff-list">
        <a href="${flight}" target="_blank" rel="noopener noreferrer sponsored" onclick="gtag('event','click_flight',{city:'singapore',placement:'column'})">Aviasales 台北→新加坡機票比價（10/8–10/11，2 人）→</a>
        <a href="${klookAct}" target="_blank" rel="noopener noreferrer sponsored" onclick="gtag('event','click_klook',{city:'singapore',placement:'column_act'})">Klook 新加坡門票體驗 →</a>
        <a href="${klookTour}" target="_blank" rel="noopener noreferrer sponsored" onclick="gtag('event','click_klook',{city:'singapore',placement:'column_tour'})">Klook 新加坡一日遊 →</a>
      </div>
      <p class="aff-disc">先說清楚：上面是分潤連結。你點了買票，我們可能拿到一點佣金，你的價錢不會變貴。新加坡不在我們月曆的八座城市裡，這篇的飯店漲幅是市場整理、不是本站試算，實際以訂房平台為準。</p>
    </section>`;
}
const columnCoverCity = slug => COLUMN_COVER_CITY[slug] || "tokyo";
const escHtml = s => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
function columnSlug(file) {
  const base = file.replace(/^\d+-/, "").replace(/\.md$/, "");
  return COLUMN_SLUG_OVERRIDES[base] || base;
}
function parseColumnMd(text) {
  const lines = text.split(/\r?\n/);
  const titleLine = lines.find(l => l.startsWith("# ")) || "";
  const title = titleLine.replace(/^#\s*\d+｜/, "").trim();
  const meta = {};
  for (const l of lines) {
    const m = l.match(/^-\s*(目標關鍵字|切角|內鏈)：(.*)$/);
    if (m) meta[m[1]] = m[2].trim();
  }
  const sections = {};
  let cur = null;
  for (const l of lines) {
    const h = l.match(/^##\s+(.+)$/);
    if (h) { cur = h[1].trim(); sections[cur] = []; continue; }
    if (cur) sections[cur].push(l);
  }
  const bodyParas = (sections["正文"] || []).join("\n").split(/\n\s*\n/).map(s => s.trim()).filter(Boolean);
  const dataRows = (sections["旅期數據卡"] || []).filter(l => l.trim().startsWith("- ")).map(l => {
    const t = l.replace(/^-\s*/, "").trim();
    const i = t.indexOf("：");
    return i >= 0 ? { k: t.slice(0, i), v: t.slice(i + 1) } : { k: t, v: "" };
  });
  const briefScene = (sections["配圖 brief"] || []).map(l => l.trim()).find(l => l.startsWith("- 畫面：")) || "";
  const links = (meta["內鏈"] || "").split("、").map(s => s.trim()).filter(Boolean);
  return { title, keywords: meta["目標關鍵字"] || "", angle: meta["切角"] || "", links, bodyParas, dataRows, briefScene: briefScene.replace(/^-\s*畫面：/, "").trim() };
}
function columnLinkLabel(p) {
  if (p === "/2027-holidays/") return "2027 台日韓連假總表";
  const m = p.match(/^\/([a-z]+)-([a-z]+)\/$/);
  if (m) { const c = CITIES[m[1]]; const mi = MONTH_SLUGS.indexOf(m[2]); if (c && mi >= 0) return `${c.name}${mi + 1}月怎麼玩`; }
  const h = p.match(/^\/([a-z]+)\/$/);
  if (h && CITIES[h[1]]) return `${CITIES[h[1]].name}全年怎麼挑`;
  return p;
}
function columnParaToHtml(p) {
  let t = escHtml(p);
  t = t.replace(/https:\/\/fungo365\.com(\/[^\s）)）]*)/g, (m, path) => `<a href="${path}" style="color:inherit;text-decoration:underline;text-underline-offset:4px;">${m}</a>`);
  return `<p style="margin:0 0 16px;">${t}</p>`;
}
function renderDataCard(rows) {
  const isRateRow = r => / 12 月房價貴多少$/.test(r.k) && (r.v.match(/\d+月\s*[\d.]+/g) || []).length === 12;
  let html = "", i = 0;
  while (i < rows.length) {
    if (isRateRow(rows[i])) {
      const group = [];
      while (i < rows.length && isRateRow(rows[i])) { group.push(rows[i]); i++; }
      const trs = group.map(r => {
        const city = r.k.replace(/ 12 月房價貴多少$/, "");
        const vals = [...r.v.matchAll(/(\d+)月\s*([\d.]+)/g)].map(m => parseFloat(m[2]));
        const min = Math.min(...vals);
        const tds = vals.map(v => `<td class="${v === min ? "low" : v >= 1.9 ? "high" : ""}">${multPlain(v)}</td>`).join("");
        return `<tr><th class="city" scope="row">${escHtml(city)}</th>${tds}</tr>`;
      }).join("\n        ");
      html += `<h3 style="font-family:'Noto Serif TC',serif;font-size:1.05rem;margin:8px 0 8px;">全年 12 個月，住宿比平常貴多少</h3>
      <p class="rate-legend"><span class="dot" style="background:var(--opt-ink);"></span>這城市全年最便宜的月<span class="dot" style="background:var(--peak-ink);"></span>貴九成以上，旺季很貴</p>
      <p style="font-size:0.82rem;color:var(--ink-48);margin:0 0 6px;">表格可以左右滑，看 1 到 12 月。</p>
      <div class="rate-table-wrap"><table class="rate-table">
        <thead><tr><th class="city" scope="col">城市</th>${Array.from({length:12},(_,m)=>`<th scope="col">${m+1}月</th>`).join("")}</tr></thead>
        <tbody>
        ${trs}
        </tbody></table></div>\n      `;
    } else {
      const plain = s => s.replace(/ 12 月房價貴多少$/, " 全年 12 個月房價貴多少")
        .replaceAll("機票基準", "機票平常價錢").replaceAll("住宿基準", "住宿平常價錢")
        .replaceAll("旅宿", "住宿").replaceAll("溢價", "比平常貴的價錢")
        .replaceAll("均溫", "平均氣溫").replace(/降雨 (\d+%)/g, "下雨機率 $1")
        .replaceAll("核心段", "最擠的幾天");
      html += `<div class="data-row"><span>${escHtml(plain(rows[i].k))}</span><span>${escHtml(plain(rows[i].v))}</span></div>\n      `;
      i++;
    }
  }
  return html;
}
const columnHead = (pageTitle, pageDesc, pageUrl, extraSchema, ogImage = `${SITE_URL}/og-cover.png`, ogType = "article") => `<!DOCTYPE html>
<html lang="zh-Hant-TW">
<head>
  <meta charset="UTF-8" />
  <meta name="google-site-verification" content="uzIEgHhX5gjLepmAdURqjD2dY5Izp80ZyjIs9dw4qco" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <link rel="icon" href="/favicon.ico" sizes="16x16 32x32 48x48" />
  <link rel="icon" href="/favicon.svg" type="image/svg+xml" />
  <link rel="icon" href="/favicon-16x16.png" type="image/png" sizes="16x16" />
  <link rel="icon" href="/favicon-32x32.png" type="image/png" sizes="32x32" />
  <link rel="icon" href="/favicon-48x48.png" type="image/png" sizes="48x48" />
  <link rel="icon" href="/favicon-96x96.png" type="image/png" sizes="96x96" />
  <link rel="icon" href="/icon-192.png" type="image/png" sizes="192x192" />
  <link rel="icon" href="/icon-512.png" type="image/png" sizes="512x512" />
  <link rel="apple-touch-icon" href="/apple-touch-icon.png" sizes="180x180" />
  <link rel="manifest" href="/site.webmanifest" />
  <meta name="theme-color" content="#1A1A18" />
  <title>${escHtml(pageTitle)}</title>
  <meta name="description" content="${escHtml(pageDesc)}" />
  <link rel="canonical" href="${pageUrl}" />
  <meta property="og:type" content="${ogType}" />
  <meta property="og:title" content="${escHtml(pageTitle)}" />
  <meta property="og:description" content="${escHtml(pageDesc)}" />
  <meta property="og:url" content="${pageUrl}" />
  <meta property="og:image" content="${ogImage}" />
  <meta property="og:image:width" content="1200" />
  <meta property="og:image:height" content="630" />
  <meta property="og:image:alt" content="${escHtml(pageTitle)}" />
  <meta name="twitter:card" content="summary_large_image" />
  ${extraSchema}
  <script async src="https://www.googletagmanager.com/gtag/js?id=G-YHX7DJHBJK"></script>
  <script>window.dataLayer=window.dataLayer||[];function gtag(){dataLayer.push(arguments);}gtag('js',new Date());gtag('config','G-YHX7DJHBJK');</script>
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
    :root { --paper:#F5F2EB; --surface:#FDFCF9; --ink:#1A1A18; --ink-72:rgba(26,26,24,0.72); --ink-48:rgba(26,26,24,0.62); --ink-14:rgba(26,26,24,0.14); --opt-bg:#E5EFE8; --opt-ink:#1D5233; --std-bg:#F6EFE0; --std-ink:#7D5410; --peak-bg:#F6E3DF; --peak-ink:#9E382A; }
    * { box-sizing:border-box; }
    body { margin:0; background:var(--paper); color:var(--ink); font-family:'Noto Sans TC',sans-serif; font-size:16px; line-height:1.75; letter-spacing:0.03em; }
    .wrap { max-width:960px; margin:0 auto; padding:0 16px; }
    @media (min-width:768px) { .wrap { padding:0 36px; } }
    .crumb { padding:24px 0 12px; font-size:0.8rem; color:var(--ink-48); }
    .crumb a { color:var(--ink-72); text-decoration:underline; text-underline-offset:4px; }
    .eyebrow { font-family:'DM Mono',monospace; font-size:0.72rem; letter-spacing:0.18em; color:var(--ink-48); margin-bottom:8px; }
    h1 { font-family:'Noto Serif TC',serif; font-size:clamp(1.65rem,4vw,2.2rem); margin:0 0 12px; line-height:1.35; letter-spacing:0.04em; }
    h2 { font-family:'Noto Serif TC',serif; font-size:1.2rem; margin:0 0 16px; letter-spacing:0.05em; }
    .meta { font-size:0.82rem; color:var(--ink-48); margin:0 0 24px; }
    .col-hero { margin:0 0 28px; }
    .col-hero img { display:block; width:100%; height:auto; aspect-ratio:16/9; object-fit:cover; object-position:50% 42%; border-radius:6px; }
    .col-hero figcaption { font-size:0.78rem; color:var(--ink-48); margin-top:8px; line-height:1.6; }
    .col-thumb { width:112px; height:auto; aspect-ratio:16/9; object-fit:cover; object-position:50% 42%; border-radius:6px; flex:none; }
    @media (max-width:640px) { .col-thumb { width:84px; } }
${TOP_NAV_CSS}
    .data-row { display:flex; justify-content:space-between; gap:16px; padding:12px 0; border-bottom:1px solid var(--ink-14); font-size:0.9rem; }
    .data-row:first-of-type { border-top:1px solid var(--ink-14); }
    .data-row span:first-child { font-weight:700; white-space:nowrap; }
    .data-row span:last-child { text-align:right; color:var(--ink-72); }
    .sec { padding:32px 0 8px; border-bottom:1px solid var(--ink-14); }
    .rate-def { font-size:0.9rem; color:var(--ink-72); margin:0 0 4px; }
    .rate-legend { font-size:0.82rem; color:var(--ink-48); margin:0 0 12px; }
    .rate-legend .dot { display:inline-block; width:9px; height:9px; border-radius:50%; margin:0 4px 0 10px; vertical-align:baseline; }
    .rate-legend .dot:first-child { margin-left:0; }
    .rate-table-wrap { overflow-x:auto; -webkit-overflow-scrolling:touch; margin:0 0 8px; }
    .rate-table { border-collapse:collapse; width:100%; min-width:600px; font-size:14px; }
    .rate-table th, .rate-table td { padding:8px 6px; text-align:center; border-bottom:1px solid var(--ink-14); font-variant-numeric:tabular-nums; }
    .rate-table thead th { font-weight:500; color:var(--ink-48); border-top:1px solid var(--ink-14); }
    .rate-table th.city { text-align:left; font-weight:700; white-space:nowrap; position:sticky; left:0; background:var(--paper); padding-right:14px; }
    .rate-table td.low { background:var(--opt-bg); color:var(--opt-ink); font-weight:700; }
    .rate-table td.high { background:var(--peak-bg); color:var(--peak-ink); font-weight:700; }
    .cta-btn { display:inline-flex; align-items:center; min-height:44px; padding:0 22px; background:var(--ink); color:var(--surface); text-decoration:none; border-radius:4px; font-size:0.88rem; letter-spacing:0.06em; }
    .link { color:var(--ink); text-decoration:underline; text-underline-offset:4px; white-space:nowrap; }
    .col-list { list-style:none; margin:0; padding:0; }
    .col-list li { border-bottom:1px solid var(--ink-14); }
    .col-list li:first-child { border-top:1px solid var(--ink-14); }
    .col-row { display:flex; gap:16px; align-items:center; padding:20px 0; text-decoration:none; color:inherit; min-height:44px; }
    .col-num { font-family:'DM Mono',monospace; font-size:0.85rem; color:var(--ink-48); }
    .col-main strong { display:block; font-size:1.05rem; line-height:1.5; margin-bottom:4px; }
    .col-main .col-sum { display:block; font-size:0.88rem; color:var(--ink-72); line-height:1.7; }
    .col-cat { font-size:0.78rem; font-weight:700; letter-spacing:0.08em; color:var(--opt-ink); display:block; margin-bottom:3px; }
    .col-cat time { font-weight:400; letter-spacing:0; color:var(--ink-48); }
    .faq-item { padding:14px 0; border-bottom:1px solid var(--ink-14); }
    .faq-item:last-child { border-bottom:none; }
    .faq-q { font-weight:700; font-size:0.95rem; margin:0 0 6px; }
    .faq-a { margin:0; font-size:0.92rem; color:var(--ink-72); }
    .prevnext { display:flex; flex-wrap:wrap; gap:8px 32px; padding:20px 0; }
    .prevnext .link { white-space:normal; line-height:1.7; }
    .footer { padding:28px 0 44px; font-size:0.78rem; color:var(--ink-48); line-height:1.9; }
    @media (max-width:640px) {
      .data-row { flex-direction:column; gap:2px; }
      .data-row span:first-child { white-space:normal; }
      .data-row span:last-child { text-align:left; }
    }
  </style>
</head>`;

function columnChart(slug) {
  if (slug === "golden-week-after") {
    const rows = Object.values(CITIES).map(c => {
      const gw = evalRange(c, "2027-04-30", "2027-05-02");
      const after = evalRange(c, "2027-05-06", "2027-05-10");
      return { name: c.name, gw: gw.avgPrice, after: after.avgPrice };
    });
    return barChart("黃金週 vs 黃金週後，住宿比平常貴多少",
      rows.flatMap(r => [
        { label: `${r.name}・黃金週核心段`, value: r.gw, text: `${multPlain(r.gw)}`, tone: "peak" },
        { label: `${r.name}・5/6 之後`, value: r.after, text: `${multPlain(r.after)}`, tone: "opt" }
      ]),
      "平常價就是不旺不淡時候的價錢，貴一倍就是平常價的兩倍。黃金週核心段取 4/30–5/2（住的那兩晚平均），之後取 5/6–5/10（住的四晚平均），跟內文同一個區間，我們月曆自己算的。");
  }
  if (slug === "kyoto-maple") {
    const kyoto = CITIES.kyoto;
    return barChart("京都三個月的住宿貴多少", [9, 10, 11].map(m => ({
      label: `${m + 1} 月`, value: kyoto.m[m][3], text: `${multPlain(kyoto.m[m][3])}`,
      tone: kyoto.m[m][3] >= 1.9 ? "peak" : (kyoto.m[m][3] <= 1.5 ? "opt" : "")
    })), "11 月楓葉最紅，也最貴；10 月和 12 月初便宜很多。房價貴多少 1.0 是平常價錢。");
  }
  if (slug === "hokkaido-lavender") {
    const hk = CITIES.hokkaido;
    return barChart("北海道夏天前後的住宿貴多少", [5, 6, 7, 8].map(m => ({
      label: `${m + 1} 月`, value: hk.m[m][3], text: `${multPlain(hk.m[m][3])}`,
      tone: hk.m[m][3] >= 1.9 ? "peak" : (hk.m[m][3] <= 1.3 ? "opt" : "")
    })), "7、8 月薰衣草和避暑人潮一起來，房價跳到快兩倍；6 月和 9 月便宜很多。");
  }
  if (slug === "spring-festival-city-compare" || slug === "national-day-city-compare") {
    const spring = slug === "spring-festival-city-compare";
    const [s, e] = spring ? ["2027-02-04", "2027-02-10"] : ["2027-10-09", "2027-10-11"];
    const rows = Object.values(CITIES).map(c => ({ name: c.name, r: evalRange(c, s, e, 2) }))
      .sort((a, b) => a.r.total - b.r.total);
    return barChart(spring ? "春節 2/4–2/10，8 城住宿比平常貴多少（依兩人總價由低到高）" : "國慶 10/9–10/11，8 城住宿比平常貴多少（依兩人總價由低到高）",
      rows.map(({ name, r }) => ({
        label: name, value: r.avgPrice, text: `${multPlain(r.avgPrice)}・約 ${r.total.toLocaleString("en-US")} 元`,
        tone: r.avgPrice >= 1.9 ? "peak" : (r.avgPrice <= 1.2 ? "opt" : "")
      })),
      spring ? "平常價就是不旺不淡時候的價錢。總價是 2 人 1 房、住 6 晚的機票加住宿模型估算，不是即時報價；韓國這段撞農曆新年，在地商家多公休。"
             : "平常價就是不旺不淡時候的價錢。總價是 2 人 1 房、住 2 晚的機票加住宿模型估算，不是即時報價；這段撞日本體育之日三連休。");
  }
  if (slug === "hokkaido-snow-festival-2027") {
    const rows = [["雪祭 2/4–2/8", "2027-02-04", "2027-02-08"], ["1 月下旬 1/21–1/25", "2027-01-21", "2027-01-25"], ["3 月中旬 3/11–3/15", "2027-03-11", "2027-03-15"]]
      .map(([label, s, e]) => ({ label, r: evalRange(CITIES.hokkaido, s, e, 2) }));
    return barChart("北海道住宿比平常貴多少：雪祭週 vs 前後替代週",
      rows.map(({ label, r }) => ({ label, value: r.avgPrice, text: `${multPlain(r.avgPrice)}・約 ${r.total.toLocaleString("en-US")} 元`, tone: r.avgPrice >= 1.9 ? "peak" : "" })),
      "平常價就是不旺不淡時候的價錢。總價是 2 人 1 房、住 4 晚的機票加住宿模型估算，不是即時報價；雪祭週整段落在台灣春節連假裡。");
  }
  if (slug === "kyoto-maple-2027-price") {
    const rows = [["高峰週 11/22–11/26", "2027-11-22", "2027-11-26"], ["11 月中段 11/15–11/19", "2027-11-15", "2027-11-19"], ["晚一週 11/29–12/3", "2027-11-29", "2027-12-03"], ["12 月上旬 12/1–12/5", "2027-12-01", "2027-12-05"]]
      .map(([label, s, e]) => ({ label, r: evalRange(CITIES.kyoto, s, e, 2) }));
    return barChart("京都紅葉季住宿比平常貴多少：哪週最不貴",
      rows.map(({ label, r }) => ({ label, value: r.avgPrice, text: `${multPlain(r.avgPrice)}・約 ${r.total.toLocaleString("en-US")} 元`, tone: r.avgPrice >= 1.9 ? "peak" : "" })),
      "平常價就是不旺不淡時候的價錢。總價是 2 人 1 房、住 4 晚的機票加住宿模型估算，不是即時報價；京都 11 月整月貴一倍多是全年最貴月份。");
  }
  if (slug === "tokyo-itinerary") {
    const rows = [["1 月 1/17–1/21", "2027-01-17", "2027-01-21"], ["6 月 6/13–6/17", "2027-06-13", "2027-06-17"], ["10 月 10/16–10/20", "2027-10-16", "2027-10-20"], ["櫻花季 4/3–4/7", "2027-04-03", "2027-04-07"], ["黃金週 4/30–5/4", "2027-04-30", "2027-05-04"]]
      .map(([label, s, e]) => ({ label, r: evalRange(CITIES.tokyo, s, e, 2) }));
    return barChart("同一條東京 5 天路線，什麼時候走住宿比平常貴多少",
      rows.map(({ label, r }) => ({ label, value: r.avgPrice, text: `${multPlain(r.avgPrice)}・約 ${r.total.toLocaleString("en-US")} 元`, tone: r.avgPrice >= 1.9 ? "peak" : (r.avgPrice <= 1.2 ? "opt" : "") })),
      "平常價就是不旺不淡時候的價錢。總價是 2 人 1 房、住 4 晚的機票加住宿模型估算，不是即時報價；路線一樣，挑的週不一樣，總價差一倍。");
  }
  if (slug === "hakone-onsen") {
    const rows = [["1 月上旬 1/4–1/8 纜車全線開放", "2027-01-04", "2027-01-08"], ["1 月下旬 1/17–1/21 纜車一段停駛", "2027-01-17", "2027-01-21"], ["228 連假 2/27–3/3 纜車復駛", "2027-02-27", "2027-03-03"], ["楓葉期 11/22–11/26", "2027-11-22", "2027-11-26"]]
      .map(([label, s, e]) => ({ label, r: evalRange(CITIES.tokyo, s, e, 2) }));
    return barChart("去箱根泡湯，東京住宿比平常貴多少",
      rows.map(({ label, r }) => ({ label, value: r.avgPrice, text: `${multPlain(r.avgPrice)}・約 ${r.total.toLocaleString("en-US")} 元`, tone: r.avgPrice >= 1.9 ? "peak" : (r.avgPrice <= 1.2 ? "opt" : "") })),
      "房價貴多少 1.0 是平常價錢，箱根是東京近郊、跟著東京房價走。總價是 2 人 1 房、住 4 晚的機票加住宿模型估算，不是即時報價；箱根旅館房價不在模型內。空中纜車 2027/1/12–2/26 桃源台段點檢停駛，改代行巴士。");
  }
  if (slug === "yufuin-onsen") {
    const rows = [["1 月晨霧季 1/17–1/21", "2027-01-17", "2027-01-21"], ["228 連假 2/27–3/3", "2027-02-27", "2027-03-03"], ["10 月 10/15–10/19", "2027-10-15", "2027-10-19"], ["楓葉期 11/22–11/26", "2027-11-22", "2027-11-26"]]
      .map(([label, s, e]) => ({ label, r: evalRange(CITIES.fukuoka, s, e, 2) }));
    return barChart("去由布院泡湯，福岡住宿比平常貴多少",
      rows.map(({ label, r }) => ({ label, value: r.avgPrice, text: `${multPlain(r.avgPrice)}・約 ${r.total.toLocaleString("en-US")} 元`, tone: r.avgPrice >= 1.9 ? "peak" : (r.avgPrice <= 1.2 ? "opt" : "") })),
      "房價貴多少 1.0 是平常價錢，由布院是福岡近郊、跟著福岡房價走。總價是 2 人 1 房、住 4 晚的機票加住宿模型估算，不是即時報價；由布院旅館房價不在模型內。金鱗湖晨霧在秋末到冬天冷的清晨最有機會。");
  }
  if (slug === "noboribetsu-onsen") {
    const rows = [["雪祭春節 2/4–2/8", "2027-02-04", "2027-02-08"], ["1 月雪景 1/17–1/21", "2027-01-17", "2027-01-21"], ["3 月春雪 3/11–3/15", "2027-03-11", "2027-03-15"], ["11 月淡季 11/12–11/16", "2027-11-12", "2027-11-16"]]
      .map(([label, s, e]) => ({ label, r: evalRange(CITIES.hokkaido, s, e, 2) }));
    return barChart("去登別泡湯，北海道住宿比平常貴多少",
      rows.map(({ label, r }) => ({ label, value: r.avgPrice, text: `${multPlain(r.avgPrice)}・約 ${r.total.toLocaleString("en-US")} 元`, tone: r.avgPrice >= 1.9 ? "peak" : (r.avgPrice <= 1.2 ? "opt" : "") })),
      "房價貴多少 1.0 是平常價錢，登別跟著北海道房價走。總價是 2 人 1 房、住 4 晚的機票加住宿模型估算，不是即時報價；登別旅館房價不在模型內。2 月雪祭加春節最貴，想看雪又怕貴選 3 月中旬。");
  }
  if (slug === "osaka-itinerary") {
    const rows = [["1 月 1/17–1/21", "2027-01-17", "2027-01-21"], ["228 連假 2/27–3/3", "2027-02-27", "2027-03-03"], ["10 月 10/15–10/19", "2027-10-15", "2027-10-19"], ["黃金週 4/30–5/4", "2027-04-30", "2027-05-04"]]
      .map(([label, s, e]) => ({ label, r: evalRange(CITIES.osaka, s, e, 2) }));
    return barChart("同一條大阪路線，住宿比平常貴多少",
      rows.map(({ label, r }) => ({ label, value: r.avgPrice, text: `${multPlain(r.avgPrice)}・約 ${r.total.toLocaleString("en-US")} 元`, tone: r.avgPrice >= 1.9 ? "peak" : (r.avgPrice <= 1.2 ? "opt" : "") })),
      "平常價就是不旺不淡時候的價錢。總價是 2 人 1 房、住 4 晚的機票加住宿模型估算，不是即時報價；路線一樣，挑的週不一樣，總價差一倍。");
  }
  if (slug === "fukuoka-itinerary") {
    const rows = [["1 月 1/17–1/21", "2027-01-17", "2027-01-21"], ["228 連假接著走 2/27–3/3", "2027-02-27", "2027-03-03"], ["10 月 10/15–10/19", "2027-10-15", "2027-10-19"], ["櫻花季 3/25–3/29", "2027-03-25", "2027-03-29"]]
      .map(([label, s, e]) => ({ label, r: evalRange(CITIES.fukuoka, s, e, 2) }));
    return barChart("同一條福岡路線，住宿比平常貴多少",
      rows.map(({ label, r }) => ({ label, value: r.avgPrice, text: `${multPlain(r.avgPrice)}・約 ${r.total.toLocaleString("en-US")} 元`, tone: r.avgPrice >= 1.9 ? "peak" : (r.avgPrice <= 1.2 ? "opt" : "") })),
      "平常價就是不旺不淡時候的價錢。總價是 2 人 1 房、住 4 晚的機票加住宿模型估算，不是即時報價；228 只走三天不用請假，住宿貴一成、兩人約 30,800 元。");
  }
  if (slug === "fukuoka-food") {
    const rows = [["1 月 1/17–1/21", "2027-01-17", "2027-01-21"], ["228 連假接著走 2/27–3/3", "2027-02-27", "2027-03-03"], ["10 月 10/15–10/19", "2027-10-15", "2027-10-19"], ["櫻花季 3/25–3/29", "2027-03-25", "2027-03-29"]]
      .map(([label, s, e]) => ({ label, r: evalRange(CITIES.fukuoka, s, e, 2) }));
    return barChart("去福岡吃這幾週，住宿比平常貴多少",
      rows.map(({ label, r }) => ({ label, value: r.avgPrice, text: `${multPlain(r.avgPrice)}・約 ${r.total.toLocaleString("en-US")} 元`, tone: r.avgPrice >= 1.9 ? "peak" : (r.avgPrice <= 1.2 ? "opt" : "") })),
      "平常價就是不旺不淡時候的價錢。總價是 2 人 1 房、住 4 晚的機票加住宿模型估算，不是即時報價；228 只走三天不用請假，住宿貴一成、兩人約 30,800 元。吃的東西一樣，差的是房間那一截。");
  }
  if (slug === "okinawa-itinerary") {
    const rows = [["1 月 1/17–1/21", "2027-01-17", "2027-01-21"], ["228 連假接著走 2/27–3/3", "2027-02-27", "2027-03-03"], ["10 月 10/15–10/19", "2027-10-15", "2027-10-19"], ["8 月盂蘭盆 8/10–8/14", "2027-08-10", "2027-08-14"]]
      .map(([label, s, e]) => ({ label, r: evalRange(CITIES.okinawa, s, e, 2) }));
    return barChart("同一條沖繩路線，住宿比平常貴多少",
      rows.map(({ label, r }) => ({ label, value: r.avgPrice, text: `${multPlain(r.avgPrice)}・約 ${r.total.toLocaleString("en-US")} 元`, tone: r.avgPrice >= 1.9 ? "peak" : (r.avgPrice <= 1.2 ? "opt" : "") })),
      "平常價就是不旺不淡時候的價錢。總價是 2 人 1 房、住 4 晚的機票加住宿模型估算，不是即時報價；228 只走三天不用請假，住宿貴二成、兩人約 25,600 元。租車油錢不在模型內。");
  }
  if (slug === "sakura-8-cities-2027") {
    const rows = [["東京滿開週 3/25–3/29", "2027-03-25", "2027-03-29", CITIES.tokyo], ["京都滿開週 3/30–4/3", "2027-03-30", "2027-04-03", CITIES.kyoto], ["福岡滿開週 3/29–4/2", "2027-03-29", "2027-04-02", CITIES.fukuoka], ["釜山滿開週 3/30–4/3", "2027-03-30", "2027-04-03", CITIES.busan]]
      .map(([label, s, e, c]) => ({ label, r: evalRange(c, s, e, 2) }));
    return barChart("櫻花滿開那週，住宿比平常貴多少",
      rows.map(({ label, r }) => ({ label, value: r.avgPrice, text: `${multPlain(r.avgPrice)}・約 ${r.total.toLocaleString("en-US")} 元`, tone: r.avgPrice >= 1.9 ? "peak" : (r.avgPrice <= 1.2 ? "opt" : "") })),
      "平常價就是不旺不淡時候的價錢。總價是 2 人 1 房、住 4 晚的機票加住宿模型估算，不是即時報價；花期依日本氣象株式會社 2026/12/17 第 1 回預測，韓國官方預測 2 月下旬公布。");
  }
  if (slug === "japan-tax-refund") {
    const rows = [["1 月初賣 1/4–1/8", "2027-01-04", "2027-01-08"], ["228 連假接著走 2/27–3/3", "2027-02-27", "2027-03-03"], ["櫻花季 3/25–3/29", "2027-03-25", "2027-03-29"], ["黃金週 4/30–5/4", "2027-04-30", "2027-05-04"]]
      .map(([label, s, e]) => ({ label, r: evalRange(CITIES.tokyo, s, e, 2) }));
    return barChart("去東京買東西這幾週，住宿比平常貴多少",
      rows.map(({ label, r }) => ({ label, value: r.avgPrice, text: `${multPlain(r.avgPrice)}・約 ${r.total.toLocaleString("en-US")} 元`, tone: r.avgPrice >= 1.9 ? "peak" : (r.avgPrice <= 1.2 ? "opt" : "") })),
      "平常價就是不旺不淡時候的價錢。總價是 2 人 1 房、住 4 晚的機票加住宿模型估算，不是即時報價；228 只走三天不用請假。買的東西一樣，差的是房間那一截，退稅退的是消費稅、不是賺錢。");
  }
  if (slug === "busan-itinerary") {
    const rows = [["1 月 1/17–1/21", "2027-01-17", "2027-01-21"], ["228 連假接著走 2/27–3/3", "2027-02-27", "2027-03-03"], ["5 月 5/15–5/19", "2027-05-15", "2027-05-19"], ["10 月 10/15–10/19", "2027-10-15", "2027-10-19"], ["8 月 8/10–8/14", "2027-08-10", "2027-08-14"]]
      .map(([label, s, e]) => ({ label, r: evalRange(CITIES.busan, s, e, 2) }));
    return barChart("同一條釜山路線，住宿比平常貴多少",
      rows.map(({ label, r }) => ({ label, value: r.avgPrice, text: `${multPlain(r.avgPrice)}・約 ${r.total.toLocaleString("en-US")} 元`, tone: r.avgPrice >= 1.9 ? "peak" : (r.avgPrice <= 1.2 ? "opt" : "") })),
      "平常價就是不旺不淡時候的價錢。總價是 2 人 1 房、住 4 晚的機票加住宿模型估算，不是即時報價；228 只走三天不用請假，住宿貴一成、兩人約 24,500 元。膠囊列車門票不在模型內。");
  }
  if (slug === "seoul-climate-card") {
    const rows = [["1 月 1/17–1/21", "2027-01-17", "2027-01-21"], ["228 連假接著走 2/27–3/3", "2027-02-27", "2027-03-03"], ["櫻花段 4/3–4/7", "2027-04-03", "2027-04-07"], ["10 月 10/15–10/19", "2027-10-15", "2027-10-19"]]
      .map(([label, s, e]) => ({ label, r: evalRange(CITIES.seoul, s, e, 2) }));
    return barChart("去首爾這幾週，住宿比平常貴多少",
      rows.map(({ label, r }) => ({ label, value: r.avgPrice, text: `${multPlain(r.avgPrice)}・約 ${r.total.toLocaleString("en-US")} 元`, tone: r.avgPrice >= 1.9 ? "peak" : (r.avgPrice <= 1.2 ? "opt" : "") })),
      "平常價就是不旺不淡時候的價錢。總價是 2 人 1 房、住 4 晚的機票加住宿模型估算，不是即時報價；228 只走三天不用請假，住宿貴二成、兩人約 28,700 元。氣候同行卡票錢不在模型內。");
  }
  if (slug === "seoul-itinerary") {
    const rows = [["1 月 1/17–1/21", "2027-01-17", "2027-01-21"], ["228 連假接著走 2/27–3/3", "2027-02-27", "2027-03-03"], ["春節撞期 2/6–2/10", "2027-02-06", "2027-02-10"], ["5 月 5/15–5/19", "2027-05-15", "2027-05-19"], ["10 月 10/15–10/19", "2027-10-15", "2027-10-19"]]
      .map(([label, s, e]) => ({ label, r: evalRange(CITIES.seoul, s, e, 2) }));
    return barChart("同一條首爾路線，住宿比平常貴多少",
      rows.map(({ label, r }) => ({ label, value: r.avgPrice, text: `${multPlain(r.avgPrice)}・約 ${r.total.toLocaleString("en-US")} 元`, tone: r.avgPrice >= 1.9 ? "peak" : (r.avgPrice <= 1.2 ? "opt" : "") })),
      "平常價就是不旺不淡時候的價錢。總價是 2 人 1 房、住 4 晚的機票加住宿模型估算，不是即時報價；228 只走三天不用請假，住宿貴二成、兩人約 28,700 元。春節撞韓國春節，貴又多店休。門票交通不在模型內。");
  }
  if (slug === "hokkaido-itinerary") {
    const rows = [["3 月春雪 3/11–3/15", "2027-03-11", "2027-03-15"], ["6 月無梅雨 6/13–6/17", "2027-06-13", "2027-06-17"], ["11 月淡季 11/12–11/16", "2027-11-12", "2027-11-16"], ["雪祭 2/4–2/8", "2027-02-04", "2027-02-08"], ["7 月薰衣草 7/17–7/21", "2027-07-17", "2027-07-21"]]
      .map(([label, s, e]) => ({ label, r: evalRange(CITIES.hokkaido, s, e, 2) }));
    return barChart("同一條北海道路線，住宿比平常貴多少",
      rows.map(({ label, r }) => ({ label, value: r.avgPrice, text: `${multPlain(r.avgPrice)}・約 ${r.total.toLocaleString("en-US")} 元`, tone: r.avgPrice >= 1.9 ? "peak" : (r.avgPrice <= 1.2 ? "opt" : "") })),
      "平常價就是不旺不淡時候的價錢。總價是 2 人 1 房、住 4 晚的機票加住宿模型估算，不是即時報價；228 連假只走三天不用請假，住宿貴一倍多、兩人約 63,700 元。門票交通與溫泉旅館房價不在模型內。");
  }
  if (slug === "uji-half-day") {
    const rows = [["5 月中新茶 5/15–5/19", "2027-05-15", "2027-05-19"], ["紫藤段 4/25–4/29", "2027-04-25", "2027-04-29"], ["6 月梅雨 6/13–6/17", "2027-06-13", "2027-06-17"], ["10 月 10/15–10/19", "2027-10-15", "2027-10-19"]]
      .map(([label, s, e]) => ({ label, r: evalRange(CITIES.kyoto, s, e, 2) }));
    return barChart("去京都順遊宇治，住宿比平常貴多少",
      rows.map(({ label, r }) => ({ label, value: r.avgPrice, text: `${multPlain(r.avgPrice)}・約 ${r.total.toLocaleString("en-US")} 元`, tone: r.avgPrice >= 1.9 ? "peak" : (r.avgPrice <= 1.2 ? "opt" : "") })),
      "平常價就是不旺不淡時候的價錢。總價是 2 人 1 房、住 4 晚的機票加住宿模型估算，不是即時報價；紫藤 4 月下旬最美，但京都住宿貴一倍多，比 5 月中多約 14,900 元。門票交通不在模型內。");
  }
  if (slug === "kyoto-itinerary") {
    const rows = [["5 月中青楓 5/15–5/19", "2027-05-15", "2027-05-19"], ["賞楓高峰 11/22–11/26", "2027-11-22", "2027-11-26"], ["晚楓 11/29–12/3", "2027-11-29", "2027-12-03"], ["6 月梅雨 6/13–6/17", "2027-06-13", "2027-06-17"]]
      .map(([label, s, e]) => ({ label, r: evalRange(CITIES.kyoto, s, e, 2) }));
    return barChart("京都五天，住宿比平常貴多少",
      rows.map(({ label, r }) => ({ label, value: r.avgPrice, text: `${multPlain(r.avgPrice)}・約 ${r.total.toLocaleString("en-US")} 元`, tone: r.avgPrice >= 1.9 ? "peak" : (r.avgPrice <= 1.2 ? "opt" : "") })),
      "平常價就是不旺不淡時候的價錢。總價是 2 人 1 房、住 4 晚的機票加住宿模型估算，不是即時報價；賞楓高峰週貴一倍半全年最貴，晚一週去省約 11,100 元。門票交通不在模型內。");
  }
  if (slug === "japan-korea-local-holidays-2027") {
    const rows = [["黃金週後 5/6–5/10", "2027-05-06", "2027-05-10"], ["黃金週 4/29–5/3", "2027-04-29", "2027-05-03"], ["盂蘭盆 8/12–8/16", "2027-08-12", "2027-08-16"], ["盂蘭盆後一週 8/19–8/23", "2027-08-19", "2027-08-23"], ["年末 12/29–1/2", "2027-12-29", "2028-01-02"]]
      .map(([label, s, e]) => ({ label, r: evalRange(CITIES.tokyo, s, e, 2) }));
    return barChart("東京撞上當地連假，住宿比平常貴多少",
      rows.map(({ label, r }) => ({ label, value: r.avgPrice, text: `${multPlain(r.avgPrice)}・約 ${r.total.toLocaleString("en-US")} 元`, tone: r.avgPrice >= 1.9 ? "peak" : (r.avgPrice <= 1.2 ? "opt" : "") })),
      "平常價就是不旺不淡時候的價錢。總價是 2 人 1 房、住 4 晚的機票加住宿模型估算，不是即時報價；黃金週晚一週出發省約 35,800 元，盂蘭盆晚一週省約 10,000 元。門票交通不在模型內。");
  }
  if (slug === "beppu-onsen") {
    const rows = [["1 月泡湯季 1/17–1/21", "2027-01-17", "2027-01-21"], ["6 月梅雨 6/13–6/17", "2027-06-13", "2027-06-17"], ["10 月 10/15–10/19", "2027-10-15", "2027-10-19"], ["年末兩晚 12/29–12/31", "2027-12-29", "2027-12-31"]]
      .map(([label, s, e]) => ({ label, r: evalRange(CITIES.fukuoka, s, e, 2) }));
    return barChart("去別府泡湯，福岡住宿比平常貴多少",
      rows.map(({ label, r }) => ({ label, value: r.avgPrice, text: `${multPlain(r.avgPrice)}・約 ${r.total.toLocaleString("en-US")} 元`, tone: r.avgPrice >= 1.9 ? "peak" : (r.avgPrice <= 1.2 ? "opt" : "") })),
      "房價貴多少 1.0 是平常價錢，別府是福岡近郊、跟著福岡房價走。總價是 2 人 1 房的機票加住宿模型估算，不是即時報價；年末那列只住兩晚、其餘住 4 晚。地獄門票、巴士與砂湯不在模型內。年末貴一倍多又撞小店休假，1 月平常價泡湯最對季。");
  }
  if (slug === "kamakura-day-trip") {
    const rows = [["1 月冬晴 1/17–1/21", "2027-01-17", "2027-01-21"], ["6 月繡球 6/13–6/17", "2027-06-13", "2027-06-17"], ["10 月 10/15–10/19", "2027-10-15", "2027-10-19"], ["櫻花 3/27–3/31", "2027-03-27", "2027-03-31"]]
      .map(([label, s, e]) => ({ label, r: evalRange(CITIES.tokyo, s, e, 2) }));
    return barChart("去鎌倉一日遊，東京住宿比平常貴多少",
      rows.map(({ label, r }) => ({ label, value: r.avgPrice, text: `${multPlain(r.avgPrice)}・約 ${r.total.toLocaleString("en-US")} 元`, tone: r.avgPrice >= 1.9 ? "peak" : (r.avgPrice <= 1.2 ? "opt" : "") })),
      "平常價就是不旺不淡時候的價錢，鎌倉是東京近郊、跟著東京房價走。總價是 2 人 1 房、住 4 晚的機票加住宿模型估算，不是即時報價；江之電與門票不在模型內。1 月冬晴看富士山、6 月長谷寺繡球，兩段同價最划算。");
  }
  if (slug === "busan-food") {
    const rows = [["1 月喝熱湯 1/17–1/21", "2027-01-17", "2027-01-21"], ["228 連假 2/27–3/1", "2027-02-27", "2027-03-01"], ["10 月 10/15–10/19", "2027-10-15", "2027-10-19"], ["8 月 8/13–8/17", "2027-08-13", "2027-08-17"]]
      .map(([label, s, e]) => ({ label, r: evalRange(CITIES.busan, s, e, 2) }));
    return barChart("去釜山吃一輪，住宿比平常貴多少",
      rows.map(({ label, r }) => ({ label, value: r.avgPrice, text: `${multPlain(r.avgPrice)}・約 ${r.total.toLocaleString("en-US")} 元`, tone: r.avgPrice >= 1.9 ? "peak" : (r.avgPrice <= 1.2 ? "opt" : "") })),
      "平常價就是不旺不淡時候的價錢。總價是 2 人 1 房的機票加住宿模型估算，不是即時報價；228 是三天兩晚、其餘五天四晚。餐飲不在模型內。1 月平常價喝豬肉湯飯最對季，8 月貴一倍又熱又擠。");
  }
  if (slug === "osaka-food") {
    const rows = [["2 月吃粉物 2/14–2/18", "2027-02-14", "2027-02-18"], ["228 連假 2/27–3/1", "2027-02-27", "2027-03-01"], ["10 月 10/16–10/20", "2027-10-16", "2027-10-20"], ["清明櫻花 4/3–4/7", "2027-04-03", "2027-04-07"]]
      .map(([label, s, e]) => ({ label, r: evalRange(CITIES.osaka, s, e, 2) }));
    return barChart("去大阪吃一輪，住宿比平常貴多少",
      rows.map(({ label, r }) => ({ label, value: r.avgPrice, text: `${multPlain(r.avgPrice)}・約 ${r.total.toLocaleString("en-US")} 元`, tone: r.avgPrice >= 1.9 ? "peak" : (r.avgPrice <= 1.2 ? "opt" : "") })),
      "平常價就是不旺不淡時候的價錢。總價是 2 人 1 房的機票加住宿模型估算，不是即時報價；228 是三天兩晚、其餘五天四晚。餐飲不在模型內。2 月平常價吃熱粉物最對季，清明櫻花貴八成不值得為了吃去。");
  }
  if (slug === "seoul-shopping") {
    const rows = [["1 月買最省 1/17–1/21", "2027-01-17", "2027-01-21"], ["228 連假 2/27–3/1", "2027-02-27", "2027-03-01"], ["3 月大促月 3/14–3/18", "2027-03-14", "2027-03-18"], ["清明櫻花 4/3–4/7", "2027-04-03", "2027-04-07"]]
      .map(([label, s, e]) => ({ label, r: evalRange(CITIES.seoul, s, e, 2) }));
    return barChart("去首爾買一輪，住宿比平常貴多少",
      rows.map(({ label, r }) => ({ label, value: r.avgPrice, text: `${multPlain(r.avgPrice)}・約 ${r.total.toLocaleString("en-US")} 元`, tone: r.avgPrice >= 1.9 ? "peak" : (r.avgPrice <= 1.2 ? "opt" : "") })),
      "平常價就是不旺不淡時候的價錢。總價是 2 人 1 房的機票加住宿模型估算，不是即時報價；228 是三天兩晚、其餘五天四晚。購物不在模型內。1 月貴一成買最省，清明櫻花貴六成不值得為了購物去。");
  }
  if (slug === "tokyo-food") {
    const rows = [["1 月吃一輪 1/17–1/21", "2027-01-17", "2027-01-21"], ["228 連假 2/27–3/1", "2027-02-27", "2027-03-01"], ["10 月 10/16–10/20", "2027-10-16", "2027-10-20"], ["清明櫻花 4/3–4/7", "2027-04-03", "2027-04-07"]]
      .map(([label, s, e]) => ({ label, r: evalRange(CITIES.tokyo, s, e, 2) }));
    return barChart("去東京吃一輪，住宿比平常貴多少",
      rows.map(({ label, r }) => ({ label, value: r.avgPrice, text: `${multPlain(r.avgPrice)}・約 ${r.total.toLocaleString("en-US")} 元`, tone: r.avgPrice >= 1.9 ? "peak" : (r.avgPrice <= 1.2 ? "opt" : "") })),
      "平常價就是不旺不淡時候的價錢。總價是 2 人 1 房的機票加住宿模型估算，不是即時報價；228 是三天兩晚、其餘五天四晚。餐飲不在模型內。1 月貴一成吃最省，清明櫻花貴八成不值得為了吃去。");
  }
  if (slug === "toyako-onsen") {
    const rows = [["3 月中旬纜車復駛 3/11–3/15", "2027-03-11", "2027-03-15"], ["1 月雪景 1/17–1/21", "2027-01-17", "2027-01-21"], ["11 月淡季 11/12–11/16", "2027-11-12", "2027-11-16"], ["雪祭春節 2/4–2/8", "2027-02-04", "2027-02-08"]]
      .map(([label, s, e]) => ({ label, r: evalRange(CITIES.hokkaido, s, e, 2) }));
    return barChart("去洞爺湖住一晚，住宿比平常貴多少",
      rows.map(({ label, r }) => ({ label, value: r.avgPrice, text: `${multPlain(r.avgPrice)}・約 ${r.total.toLocaleString("en-US")} 元`, tone: r.avgPrice >= 1.9 ? "peak" : (r.avgPrice <= 1.2 ? "opt" : "") })),
      "平常價就是不旺不淡時候的價錢。總價是 2 人 1 房的機票加住宿模型估算，不是即時報價；四段都是五天四晚。冬季煙火在最貴的 2 月，有珠山纜車 1/12–3/7 停駛，3 月中旬兩個坑都避開。");
  }
  if (slug === "leave-leverage-2027") {
    const rows = [
      ["春節請 2 休 11", 11 / 2, "休 11 天"],
      ["教師節請 1 休 4", 4 / 1, "休 4 天"],
      ["清明請 3 休 9", 9 / 3, "休 9 天"],
      ["端午請 2 休 5", 5 / 2, "休 5 天"],
      ["中秋請 2 休 5", 5 / 2, "休 5 天"],
      ["行憲請 4 休 10", 10 / 4, "休 10 天"],
      ["國慶請 4 休 9", 9 / 4, "休 9 天"],
      ["光復請 4 休 9", 9 / 4, "休 9 天"]
    ];
    return barChart("2027 請假槓桿排行：請 1 天假換幾天連休",
      rows.map(([label, v, text]) => ({ label, value: v, text: `${v.toFixed(1)} 倍・${text}`, tone: v >= 3 ? "opt" : "" })),
      "槓桿就是連休天數除以請假天數，日期依人事行政總處 116 年辦公日曆表。槓桿高不等於便宜，出國前先看月曆房價。");
  }
  return "";
}


// 專欄 FAQ：每篇用該篇情境日期（COLUMN_CONTEXT）即時算真數字，
// 可見問答與 FAQPage schema 同一份來源，不手寫數字、不會對不上。
function columnFaq(a) {
  // 新加坡不在本站 8 城模型：FAQ 用查證事實＋日韓替代真數字，不套城市情境公式
  if (a.slug === "singapore-f1-national-day") {
    const fuk = evalRange(CITIES.fukuoka, "2027-10-16", "2027-10-18", 2);
    const bus = evalRange(CITIES.busan, "2027-10-09", "2027-10-11", 2);
    return [
      ["2027 新加坡 F1 跟台灣國慶連假撞哪幾天？",
       "F1 是 2027 年 10 月 8 日到 10 日（週五練習、週六排位、週日晚上正賽），台灣國慶連假是 10 月 9 日到 11 日，幾乎整段疊在一起，不用請假就去得了。想看完整賽事週，10 月 8 日週五請 1 天假就好；請 10 月 12 日到 15 日四天，可以連休 9 天。日期以 Formula 1 官方賽曆與人事行政總處辦公日曆表為準。"],
      ["F1 那週新加坡飯店貴多少？",
       "看住哪一區。新加坡不在我們月曆的八座城市裡，這不是本站算的：過去賽事週的市場整理，濱海灣賽道周邊比平常週末貴兩倍到三倍，烏節路約貴八成到一倍半，聖淘沙約貴三成到八成，武吉士和外圍區漲得最少。這些是 2026 年賽事週的整理、不是 2027 年報價，實際以訂房平台當下價格為準。"],
      ["不想付賽事週的價，有什麼替代方案？",
       `提早訂可以免費取消的房、改住烏節路或武吉士搭地鐵進場，通常就省一大截。不是非看 F1 不可的話，同一週去日本也撞體育之日三連休，我們月曆算福岡約貴九成，韓國釜山約 ${multPlain(bus.avgPrice)}；往後挪一週，10 月 16 日到 18 日請 1 天假，福岡降到約 ${multPlain(fuk.avgPrice)}。或用 10 月 23 日到 25 日光復節連假，不用請假。`]
    ];
  }
  if (a.slug === "spring-festival-city-compare") {
    const oki = evalRange(CITIES.okinawa, "2027-02-04", "2027-02-10", 2);
    const fuk = evalRange(CITIES.fukuoka, "2027-02-04", "2027-02-10", 2);
    const hok = evalRange(CITIES.hokkaido, "2027-02-04", "2027-02-10", 2);
    return [
      ["2027 春節去日本韓國，哪座城市最不貴？",
       `春節連假 2 月 4 日到 10 日共 7 天不用請假。八城算下來，兩個人機票加住宿估算最便宜是沖繩約 ${oki.total.toLocaleString("en-US")} 元（住宿 ${multPlain(oki.avgPrice)}）；住宿最不貴是福岡和大阪貴一成，福岡兩人約 ${fuk.total.toLocaleString("en-US")} 元。最貴是北海道雪祭季 ${multPlain(hok.avgPrice)}、約 ${hok.total.toLocaleString("en-US")} 元。金額是模型估算，不是即時報價。`],
      ["春節去韓國好嗎？",
       "要三思。台灣春節幾乎整段疊上韓國農曆新年 2 月 6 日到 9 日，首爾住宿升到貴六成、釜山貴一半，而且很多在地餐廳和市場直接公休。釜山兩人總價約 38,000 元看起來不貴，但能吃的、能逛的會少一截。想去韓國，挑一月下旬或 228 連假比較好。"],
      ["春節出國要請假嗎？有更便宜的替代時間嗎？",
       "不用請假，2 月 4 日到 10 日連休 7 天；再請 2 月 11、12 日兩天，可以連休 11 天。想更便宜，避開春節那週：2 月本來就是福岡、大阪、釜山的淡季，住宿平常價到一成，貴的主要是春節機票。把日期挪到一月下旬或 228 連假，總價會再降一截。"]
    ];
  }
  if (a.slug === "leave-leverage-2027") {
    const fuk = evalRange(CITIES.fukuoka, "2027-06-05", "2027-06-09", 2);
    const bus = evalRange(CITIES.busan, "2027-04-03", "2027-04-11", 2);
    return [
      ["2027 年請假槓桿最高的是哪一段？",
       "春節。連假 2 月 4 日到 10 日共 7 天，再請 2 月 11、12 日兩天，連休 11 天，請 1 天換 5 天半。排第二是教師節，9 月 28 日週二放假，請 9 月 27 日一天連休 4 天。清明請 3 休 9 排第三。2027 年全年沒有補班日，日期依人事行政總處 116 年辦公日曆表。"],
      ["特休不多，哪一段出國最划算？",
       `端午請 2 休 5。6 月 9 日週三放假，請 6 月 7、8 日就能連休 5 天，這段去福岡住宿只要平常價錢的 ${multPlain(fuk.avgPrice)}，兩個人機票加住宿估算約 ${fuk.total.toLocaleString("en-US")} 元。中秋同樣請 2 休 5，但福岡升到貴三成，韓國還撞中秋公休。`],
      ["清明請 3 休 9 去哪裡比較不貴？",
       `清明 4 月 3 日到 11 日連休 9 天，但撞櫻花高峰，東京住宿貴九成、京都貴一倍多。想省改去釜山，住宿 ${multPlain(bus.avgPrice)}、兩人約 ${bus.total.toLocaleString("en-US")} 元；或沖繩約 46,600 元。北海道住宿只要 貴二成，但機票貴，總價約 64,800 元。`]
    ];
  }
  if (a.slug === "national-day-city-compare") {
    const bus = evalRange(CITIES.busan, "2027-10-09", "2027-10-11", 2);
    const fukAlt = evalRange(CITIES.fukuoka, "2027-10-16", "2027-10-18", 2);
    const fuk = evalRange(CITIES.fukuoka, "2027-10-09", "2027-10-11", 2);
    return [
      ["2027 國慶連假去日本韓國，哪座城市最不貴？",
       `國慶連假 10 月 9 日到 11 日不用請假，但整段撞日本體育之日三連休，日本六城住宿貴九成到一倍。八城最不貴是釜山，住宿 ${multPlain(bus.avgPrice)}、兩個人機票加住宿約 ${bus.total.toLocaleString("en-US")} 元；其次沖繩貴九成、約 32,800 元。金額是模型估算，不是即時報價。`],
      ["國慶週為什麼這麼貴？",
       "因為台灣和日本同一週放假。台灣國慶連假 10 月 9 日到 11 日，日本體育之日三連休也是 10 月 9 日到 11 日，兩邊的人一起擠同一批飯店，東京、大阪、福岡、沖繩住宿都衝到貴九成，京都和北海道貴一倍。韓國 10 月 9 日韓文節、11 日補假，首爾貴八成、釜山貴七成，輕一點但也不便宜。"],
      ["不想付國慶週的價，有什麼替代方案？",
       `換一週。10 月 16 日到 18 日請 1 天假，福岡從 ${multPlain(fuk.avgPrice)}降到 ${multPlain(fukAlt.avgPrice)}，兩人約 ${fukAlt.total.toLocaleString("en-US")} 元，省約 ${(fuk.total - fukAlt.total).toLocaleString("en-US")} 元。或用光復節連假 10 月 23 日到 25 日，一樣不用請假，福岡貴三成、釜山貴一半。`]
    ];
  }
  if (a.slug === "hokkaido-snow-festival-2027") {
    const fest = evalRange(CITIES.hokkaido, "2027-02-04", "2027-02-08", 2);
    const mar = evalRange(CITIES.hokkaido, "2027-03-11", "2027-03-15", 2);
    return [
      ["2027 北海道雪祭是什麼時候？要門票嗎？",
       "2027 年 2 月 4 日到 11 日共 8 天，大通、薄野、つどーむ三個會場，免費入場。大通點燈到 22 點、薄野到 23 點（2 月 11 日到 22 點）、つどーむ只有 10 點到 16 點，排一天就上午つどーむ、傍晚大通、晚上薄野。2 月 12 日早上雪雕就拆，晚到看不到。"],
      ["雪祭那週北海道住宿貴多少？",
       `我們月曆算，2 月 4 日到 8 日五天四晚住宿平常價錢的 ${multPlain(fest.avgPrice)}，兩個人機票加住宿估算約 ${fest.total.toLocaleString("en-US")} 元。這段整段落在台灣春節連假裡，不用請假，但機票也是全年最貴的時候。北海道 2 月整月住宿平均 貴一倍，是全年最貴月份。金額是模型估算，不是即時報價。`],
      ["小樽雪燈之路值得加嗎？不堅持看雪雕什麼時候去最划算？",
       `小樽值得加：2027 年 2 月 6 日到 13 日每晚 17 點到 21 點運河點蠟燭、免費，札幌搭 JR 單程 800 日圓、快速約 34 到 41 分鐘，2 月 6 日到 11 日跟雪祭重疊，12、13 日只剩小樽。不堅持看雪雕改 3 月中旬：3 月 11 日到 15 日住宿降到 ${multPlain(mar.avgPrice)}，兩人約 ${mar.total.toLocaleString("en-US")} 元，比雪祭段省約 ${(fest.total - mar.total).toLocaleString("en-US")} 元，春雪和海鮮都還在。`]
    ];
  }
  if (a.slug === "kyoto-maple-2027-price") {
    const peak = evalRange(CITIES.kyoto, "2027-11-22", "2027-11-26", 2);
    const late = evalRange(CITIES.kyoto, "2027-11-29", "2027-12-03", 2);
    return [
      ["京都紅葉 2027 什麼時候最紅？",
       "市區名所高峰通常落在 11 月下旬，永觀堂、東福寺、清水寺、嵐山幾乎同一時間轉紅，晚楓可以延續到 12 月上旬。實際轉色受氣溫影響，2027 年的預測要到當年秋天才公布，出發前以日本氣象協會等當年預測為準。"],
      ["京都 11 月住宿貴多少？",
       `京都 11 月整月住宿平均比平常貴一倍多，全年最貴月份，比櫻花季 4 月的 貴一倍多還高。紅葉高峰週 11 月 22 日到 26 日衝到 ${multPlain(peak.avgPrice)}，兩個人機票加住宿估算約 ${peak.total.toLocaleString("en-US")} 元，這段還撞日本勤勞感謝連假。金額是模型估算，不是即時報價。`],
      ["看京都紅葉哪一週最不貴？",
       `晚一週出發。11 月 29 日到 12 月 3 日住宿降到 ${multPlain(late.avgPrice)}，兩人約 ${late.total.toLocaleString("en-US")} 元，比高峰週省約 ${(peak.total - late.total).toLocaleString("en-US")} 元，清水寺、嵐山的晚楓通常還在。12 月上旬 12 月 1 日到 5 日更降到貴六成、約 41,300 元。`]
    ];
  }
  if (a.slug === "tokyo-itinerary") {
    const jan = evalRange(CITIES.tokyo, "2027-01-17", "2027-01-21", 2);
    const gw = evalRange(CITIES.tokyo, "2027-04-30", "2027-05-04", 2);
    return [
      ["東京第一次去，3 天夠嗎？怎麼排？",
       "夠走經典。Day 1 東邊：淺草寺、晴空塔、上野阿美橫町，淺草回上野銀座線 5 分鐘。Day 2 西邊：明治神宮、原宿、表參道、澀谷，靠山手線串聯。Day 3 築地場外市場吃早餐、銀座買伴手禮、往機場。住上野或淺草一帶，成田搭 Skyliner 到京成上野最快 41 分鐘。"],
      ["東京 5 天路線什麼時候走最便宜？",
       `1 月、2 月和 6 月住宿只要比平常貴一成。1 月 17 日到 21 日五天四晚，兩個人機票加住宿估算約 ${jan.total.toLocaleString("en-US")} 元，要請 4 天假；含週末的 1 月 15 日到 19 日約 36,500 元，請 3 天假。6 月同樣便宜，但下雨機率 44%，要排雨天備案。金額是模型估算，不是即時報價。`],
      ["東京哪些日子最不建議去？",
       `黃金週和國慶週。黃金週 4 月 30 日到 5 月 4 日住宿衝到 ${multPlain(gw.avgPrice)}，兩人約 ${gw.total.toLocaleString("en-US")} 元，是 1 月的兩倍；國慶 10 月 9 日到 11 日撞日本體育之日三連休，三天兩人約 49,500 元，比 1 月五天還貴。想看櫻花認 4 月貴八成，提早訂可免費取消的房。`]
    ];
  }
  if (a.slug === "hakone-onsen") {
    const jan = evalRange(CITIES.tokyo, "2027-01-04", "2027-01-08", 2);
    return [
      ["箱根住一晚還是當天來回好？",
       "想把登山電車、空中纜車、海賊船繞一圈再泡湯，住一晚；只想泡湯，當天來回就好。繞圈加泡湯一天走完太趕，傍晚泡完湯還要趕車回東京，箱根最舒服的那段就沒了。只泡湯的話，箱根湯寮平日大人 1,700 日圓起、天山湯治鄉 1,450 日圓，都在湯本一帶。"],
      ["箱根周遊券值得買嗎？多少錢？",
       "繞黃金路線就值得，只去湯本泡湯就不要買。新宿出發 2 日版大人 7,100 日圓、3 日版 7,500 日圓（2025 年 10 月 1 日起新價，舊文寫的 6,100 已過期），含小田急線來回各一次和箱根山裡 8 種交通無限搭。浪漫號特急券另付單程 1,200 日圓，合計 9,500 日圓。"],
      ["2027 年什麼時候去箱根最划算？纜車會停駛嗎？",
       `1 月上旬。東京住宿 1 月只要比平常貴一成，1 月 4 日到 8 日五天兩個人機票加住宿估算約 ${jan.total.toLocaleString("en-US")} 元，冬天富士山能見度也最好。注意空中纜車 2027 年 1 月 12 日到 2 月 26 日桃源台到大涌谷段定期點檢停駛，改搭代行巴士；想坐完整纜車，1 月 11 日前去。金額是模型估算，不是即時報價。`]
    ];
  }
  if (a.slug === "yufuin-onsen") {
    const jan = evalRange(CITIES.fukuoka, "2027-01-17", "2027-01-21", 2);
    return [
      ["由布院住一晚還是福岡當天來回好？",
       "想看金鱗湖晨霧、泡完湯慢慢吃晚餐，住一晚；只逛湯之坪街道買伴手禮，當天來回也夠。晨霧在日出前後，當天來回的人看不到。由布院之森博多往由布院一天 3 班、車程約 2 小時 14 分、全車指定席，當天來回來回四個多小時在車上。"],
      ["由布院之森要提早訂嗎？日歸溫泉多少錢？",
       "要，全車指定席沒有自由座，熱門日子常客滿，有些日子改由特急「由布」代駛，訂票看清車名。日歸溫泉：山之飯店夢想園大人 1,000 日圓（受理 10:00–14:00）、ゆふいん山水館 1,000 日圓（13:00–15:00），在地共同浴場湯之坪溫泉 200 日圓、乙丸溫泉館 300 日圓。"],
      ["2027 年什麼時候去由布院最划算？",
       `1 月。福岡住宿 1 月只要是平常價，1 月 17 日到 21 日五天兩個人機票加住宿估算約 ${jan.total.toLocaleString("en-US")} 元，也是晨霧最有機會的季節，代價是冷。11 月楓葉最美但福岡衝到貴八成。金額是模型估算，不是即時報價。`]
    ];
  }
  if (a.slug === "beppu-onsen") {
    const jan = evalRange(CITIES.fukuoka, "2027-01-17", "2027-01-21", 2);
    return [
      ["別府地獄可以泡嗎？共通券多少錢？",
       "不能泡，地獄是看的，池子約 98 度上下。7 個地獄共通觀覽券大人 2,400 日圓、小學中學生 1,200 日圓，2 天有效各進一次，官網網頁優惠券現金再折 200 日圓；單一地獄 500 日圓，進 4 個以下單買便宜、5 個以上買共通券。7 處都是 8:00 到 17:00、年中無休。"],
      ["福岡到別府怎麼去？當天來回來得及嗎？",
       "來得及。JR 特急音速號博多到別府最快約 2 小時 1 分、一天 31 班，自由座 6,380 日圓、指定席 6,910 日圓，提早 3 天網路訂早特3 只要 2,950 日圓起，末班別府 21:38 開回博多。高速巴士 3,250 日圓、約 2 小時 43 到 49 分，停機場國際線和鐵輪口，住鐵輪或機場直達選巴士。"],
      ["別府真正泡湯去哪？2027 年什麼時候去最划算？",
       `去竹瓦溫泉：普通浴 300 日圓，砂湯 1,500 日圓含普通浴、8:00 到 22:30 最後受付 21:30，不接受預約、每月第 3 個星期三休館。時間選 1 月，福岡住宿平常價，1 月 17 日到 21 日五天兩個人機票加住宿估算約 ${jan.total.toLocaleString("en-US")} 元，冬天泡湯最對季；年末貴一倍多又撞小店休假。金額是模型估算，不是即時報價。`]
    ];
  }
  if (a.slug === "kamakura-day-trip") {
    const jan = evalRange(CITIES.tokyo, "2027-01-17", "2027-01-21", 2);
    return [
      ["江之電一日券值得買嗎？多少錢？",
       "多數人不用買。のりおりくん大人 800 日圓、兒童 400 日圓，經典三段鎌倉到長谷 200、長谷到江之島 260、江之島回鎌倉 260，單買合計 720 日圓還便宜 80；中途多下車鎌倉高校前、七里濱，搭到 4 次以上才回本。只去長谷看大佛來回 400 日圓，刷 Suica 就好。"],
      ["東京到鎌倉怎麼去？小田急フリーパス多少錢？",
       "看住哪邊。住東京站品川搭 JR 橫須賀線直達鎌倉，單程 1,040 日圓約 55 到 60 分。住新宿一帶買小田急江之島・鎌倉フリーパス，新宿出發大人 1,640 日圓、兒童 430 日圓，含新宿到藤澤來回一次加江之電全線一天不限搭，單買同樣行程要 1,820 日圓起，フリーパス比較省。"],
      ["鎌倉一日怎麼排？2027 年什麼時候去最划算？",
       `上午鎌倉小町通加鶴岡八幡宮，中午前江之電到長谷看大佛和長谷寺（寺院傍晚前關門，要排上午），下午海岸線往江之島看夕陽，一邊進一邊出不走回頭路。時間選 1 月冬晴看富士山或 6 月長谷寺繡球，東京住宿貴一成，1 月 17 日到 21 日五天兩個人機票加住宿估算約 ${jan.total.toLocaleString("en-US")} 元；櫻花段貴六成、年末貴一倍多。金額是模型估算，不是即時報價。`]
    ];
  }
  if (a.slug === "busan-food") {
    const jan = evalRange(CITIES.busan, "2027-01-17", "2027-01-21", 2);
    return [
      ["釜山豬肉湯飯一碗多少錢？怎麼吃？",
       "多數名店一碗 10,000 韓元，範圍 9,000 到 12,000 韓元。上桌清淡是正常的，先喝原湯，再依序加韭菜、蝦醬、辣醬自己調味。兩個人建議一人湯飯、一人水煮肉套餐，像雙胞胎豬肉湯飯套餐 12,000 韓元，肉另外切一盤再附湯和飯。"],
      ["札嘎其市場吃生魚片要注意什麼？",
       "分兩段付錢：樓下買魚、樓上餐廳切片，座位費一人約 5,000 到 7,000 韓元，魚骨煮辣湯約再加 10,000 韓元。魚是時價沒有公定表，下刀前先講好魚種、重量和總價。市場約 5:00 到 22:00，每月第 1、第 3 個星期二休市。不想談價就點生魚片拌飯，約 15,000 韓元。"],
      ["釜山吃的怎麼排？2027 年什麼時候去最划算？",
       `豬肉湯飯當日常、小麥冷麵吃午餐（專門店 8,000 到 9,000 韓元）、札嘎其生魚片留給最重要的一餐，南浦洞市場小吃穿插。時間選 1 月，釜山住宿平常價，1 月 17 日到 21 日五天兩個人機票加住宿估算約 ${jan.total.toLocaleString("en-US")} 元，冬天喝熱湯最對季；8 月貴一倍又熱又擠。金額是模型估算，不是即時報價。`]
    ];
  }
  if (a.slug === "osaka-food") {
    const feb = evalRange(CITIES.osaka, "2027-02-14", "2027-02-18", 2);
    return [
      ["大阪章魚燒一盒多少錢？大阪燒呢？",
       "道頓堀一帶章魚燒 8 個約 650 到 1,080 日圓看店，わなか千日前本店 8 個 750 日圓，只收現金或 PayPay。美津の大阪燒山芋焼約 1,950 到 2,150 日圓、美津の焼約 1,650 日圓，價格各來源不完全一致，以現場菜單為準；不能訂位，避開尖峰排隊。"],
      ["新世界串炸怎麼吃？黑門市場要注意什麼？",
       "だるま新世界總本店多數單串 143 到 154 日圓，9 串加土手焼套餐 1,793 日圓；12 席、只收現金、不能預約，每人至少點一杯飲料，老規矩醬只能沾一次。黑門市場是白天的市場，平日早上 9 到 11 點最舒服，部分老店週日休息；價格是觀光區價，海鮮丼約 2,000 到 4,000 日圓，先看牌價再點。"],
      ["大阪吃的怎麼排？2027 年什麼時候去最划算？",
       `道頓堀吃粉物、黑門排一個早上、新世界串炸排一晚，551 肉包和今井烏龍麵穿插，一天最多認真吃兩頓大的。時間選 2 月，大阪住宿平常價，2 月 14 日到 18 日五天兩個人機票加住宿估算約 ${feb.total.toLocaleString("en-US")} 元，冷天吃熱粉物最對季；清明櫻花貴八成不值得為了吃去。金額是模型估算，不是即時報價。`]
    ];
  }
  if (a.slug === "seoul-shopping") {
    const jan = evalRange(CITIES.seoul, "2027-01-17", "2027-01-21", 2);
    return [
      ["韓國退稅要買多少？Olive Young 怎麼退？",
       "單張收據含稅滿 15,000 韓元就能退，兩張小收據不能合併。Olive Young 結帳時遞護照正本（照片影本不行），稅直接從帳單扣，退約 5% 到 8%：買 15,000 韓元退 1,000，買 100,000 韓元約退 7,000。即時退稅單張要低於 1,000,000 韓元、整趟總額 5,000,000 韓元以內，商品 3 個月內帶出境、不要拆封。"],
      ["超過退稅上限或沒帶護照怎麼辦？",
       "請店員開退稅單，事後退。市區退稅櫃檯單張上限 6,000,000 韓元，要帶護照和信用卡擔保；機場退稅沒有金額上限，出境那天多留時間辦理。沒帶護照正本當場退不了，先付全額拿單子，不要回飯店拿護照再重排一次隊。"],
      ["首爾購物怎麼排？2027 年什麼時候去最划算？",
       `明洞一個下午排完：Olive Young 買美妝保養（旗艦店 10:00 到 22:30），Daiso 補小東西（全館 500 到 5,000 韓元六種價）。時間選 1 月，首爾住宿貴一成，1 月 17 日到 21 日五天兩個人機票加住宿估算約 ${jan.total.toLocaleString("en-US")} 元；清明櫻花貴六成不值得為了購物去。金額是模型估算，不是即時報價。`]
    ];
  }
  if (a.slug === "tokyo-food") {
    const jan = evalRange(CITIES.tokyo, "2027-01-17", "2027-01-21", 2);
    return [
      ["築地場外市場幾點去？週日有開嗎？",
       "旅客 9:00 到 14:00 去，店最齊；6:00 到 9:00 是專業買家優先，14:00 後很多店陸續收。週日、國定假日和多數週三跟著批發市場休市，多數店休息，週日只剩約三分之一店開，出發前查官方休市日曆。價格先看牌：一般海鮮丼約 2,000 到 5,000 日圓，玉子燒串約 150 到 300 日圓；不要邊走邊吃，部分店只收現金。"],
      ["淺草天丼和月島文字燒多少錢？要注意什麼？",
       "大黑家天麩羅本店基本天丼 2,300 日圓、海老天丼 2,700 日圓，11:00 到 20:00、無固定公休，只收現金、不接受預約，避開中午尖峰。月島文字燒基本款一份約 800 到 913 日圓，明太子麻糬起司約 1,600 到 2,090 日圓看店，一人含飲料抓 2,000 到 3,500 日圓；第一次可請店員代煎，用小鏟刮焦邊吃。"],
      ["東京吃的怎麼排？2027 年什麼時候去最划算？",
       `早上築地場外市場、白天淺草炸肉餅墊胃加大黑家天丼、晚上月島文字燒，拉麵和便利商店穿插，一天認真吃兩頓大的。時間選 1 月，東京住宿貴一成，1 月 17 日到 21 日五天兩個人機票加住宿估算約 ${jan.total.toLocaleString("en-US")} 元，冷天吃熱的正對季；清明櫻花貴八成不值得為了吃去。金額是模型估算，不是即時報價。`]
    ];
  }
  if (a.slug === "toyako-onsen") {
    const mar = evalRange(CITIES.hokkaido, "2027-03-11", "2027-03-15", 2);
    return [
      ["洞爺湖住一晚還是札幌當天來回好？",
       "住一晚。溫泉街回 JR 洞爺站的末班巴士 18:50 就開走，冬季煙火 20:30 才放，當天來回看不到，泡湯也要趕。札幌搭道南巴士直達約 2 小時 40 分、成人單程 3,700 日圓，一天 4 班要先預約；搭 JR 到洞爺站再轉巴士 400 日圓，巴士不能刷交通 IC 卡，備現金。"],
      ["有珠山纜車冬天有開嗎？冬季煙火什麼時候？",
       "2027 年 1 月 12 日到 3 月 7 日纜車維修停駛，3 月 8 日復駛，期間可能調整，出發前看官網。冬季煙火只有 2 月 3 日到 12 日每晚 20:30 約 8 分鐘，免費、荒天中止；那段正好是北海道房價全年最貴的時候。燈光隧道 11 月 1 日到 4 月 27 日每晚點燈，免費。"],
      ["2027 年什麼時候去洞爺湖最划算？",
       `選 3 月中旬：3 月 11 日到 15 日北海道住宿貴四成、五天兩個人機票加住宿估算約 ${mar.total.toLocaleString("en-US")} 元，纜車已復駛、雪還在。2 月雪祭春節段貴一倍多、約 73,800 元，除非衝雪祭順路住，否則避開。金額是模型估算，不是即時報價。`]
    ];
  }
  if (a.slug === "noboribetsu-onsen") {
    const mar = evalRange(CITIES.hokkaido, "2027-03-11", "2027-03-15", 2);
    return [
      ["登別住一晚還是札幌當天來回好？",
       "住一晚。傍晚泡一次、隔天早上再泡一次才泡得透；當天來回要算回程巴士，湯還沒泡出感覺就要走。札幌搭 JR 特急到登別站約 1 小時 10 分到 1 小時 20 分、指定席單程 4,890 日圓，再轉道南巴士上溫泉街大人 450 日圓、約 15 到 20 分鐘，巴士不能刷交通 IC 卡，備現金。"],
      ["登別日歸溫泉選哪間？多少錢？",
       "選一間泡透就好。第一瀧本館在地獄谷旁邊，大浴場 5 種泉質、35 個浴槽，日歸大人 2,500 日圓含毛巾，9:00 到 18:00 受理；2027 年 4 月 5 日到 15 日全館休館。登別有 9 種泉質，皮膚敏感的人酸湯別久泡。"],
      ["2027 年什麼時候去登別最划算？",
       `想看雪又怕貴選 3 月中旬：3 月 11 日到 15 日北海道住宿貴四成、五天兩個人估算約 ${mar.total.toLocaleString("en-US")} 元。2 月雪祭加春節衝到貴一倍多、約 73,800 元，除非衝雪祭否則避開。金額是模型估算，不是即時報價。`]
    ];
  }
  if (a.slug === "osaka-itinerary") {
    const jan = evalRange(CITIES.osaka, "2027-01-17", "2027-01-21", 2);
    return [
      ["大阪住難波還是梅田好？",
       "愛吃愛逛、晚上走路回飯店住難波；想去京都奈良、拖行李不想轉車住梅田。難波到京都要先轉車到梅田，梅田出門就是 JR 大阪站，新快速 580 日圓、約 29 分鐘到京都；去奈良反而是難波順，近鐵 680 日圓、約 38 分鐘到近鐵奈良站。"],
      ["大阪周遊卡值得買嗎？多少錢？",
       "一天排得進大阪城、通天閣、梅田空中庭園就值得，只逛街吃東西不要買。1 日券 3,500 日圓、2 日券 5,000 日圓，手機 QR 電子票、大人小孩同價，含市區電車巴士和約 40 個設施；三個設施參考價合計 4,700 日圓。2027 年 4 月後價格官方未公布，出發前確認。"],
      ["2027 年什麼時候走大阪路線最划算？",
       `1 月。1 月 17 日到 21 日五天大阪住宿貴一成、兩個人機票加住宿估算約 ${jan.total.toLocaleString("en-US")} 元，請 4 天假；黃金週 4 月 30 日到 5 月 4 日衝到貴一倍半、約 63,600 元，貴一倍。金額是模型估算，不是即時報價。`]
    ];
  }
  if (a.slug === "fukuoka-itinerary") {
    const jan = evalRange(CITIES.fukuoka, "2027-01-17", "2027-01-21", 2);
    return [
      ["福岡住博多還是天神好？",
       "拖行李、早班機、想去太宰府柳川方便住博多；愛逛街、晚上想走路去中洲屋台住天神或中洲。機場地鐵到博多 5 分鐘、到天神 11 分鐘，大人都是 260 日圓，兩邊進城都順，差別只在晚上想走回哪裡。"],
      ["福岡機場到市區怎麼搭？太宰府怎麼去？",
       "國際線航廈先搭免費聯絡巴士約 10 分鐘到國內線，再搭地鐵。去太宰府：住天神從西鐵福岡（天神）站在二日市轉太宰府線，約 35 分鐘、480 日圓；住博多搭直達巴士「旅人」約 40 分鐘、800 日圓，刷卡或 IC 卡 780 日圓，不用轉車。"],
      ["2027 年什麼時候走福岡路線最划算？",
       `1 月。1 月 17 日到 21 日五天福岡住宿平常價、兩個人機票加住宿估算約 ${jan.total.toLocaleString("en-US")} 元，請 4 天假；228 連假 2 月 27 日到 3 月 1 日三天不用請假，住宿貴一成、約 30,800 元。櫻花季 3 月 25 日到 29 日升到貴一半、約 34,600 元。金額是模型估算，不是即時報價。`]
    ];
  }
  if (a.slug === "fukuoka-food") {
    const jan = evalRange(CITIES.fukuoka, "2027-01-17", "2027-01-21", 2);
    return [
      ["一個人能吃牛腸鍋嗎？",
       "前田屋可以，一人前 2,068 日圓、辛味 2,288 日圓，收尾強棒麵 308 日圓起；多數牛腸鍋店兩人份起點，一個人去先確認店家規定，不要到了門口才發現吃不了。"],
      ["福岡屋台要訂位嗎？怎麼玩不踩雷？",
       "多數現場排隊，不用訂位。福岡約 101 軒屋台在天神、中洲、長浜三區，多數傍晚 6 點半後開、午夜前後收；坐下前先看價目表，一晚跑兩三攤、每攤點一兩樣就走。出發前用福岡市官方 LINE「FUKUOKA GUIDE」查當晚哪攤有開。"],
      ["2027 年什麼時候去福岡吃最划算？",
       `1 月。1 月 17 日到 21 日五天福岡住宿平常價、兩個人機票加住宿估算約 ${jan.total.toLocaleString("en-US")} 元，請 4 天假，冬天吃鍋正對季；228 連假 2 月 27 日到 3 月 1 日三天不用請假，住宿貴一成、約 30,800 元。櫻花季 3 月 25 日到 29 日升到貴一半、約 34,600 元。金額是模型估算，不是即時報價。`]
    ];
  }
  if (a.slug === "okinawa-itinerary") {
    const jan = evalRange(CITIES.okinawa, "2027-01-17", "2027-01-21", 2);
    return [
      ["沖繩 3 天要租車嗎？5 天呢？",
       "3 天住那霸不用租車：單軌電車機場到縣廳前約 13 分鐘、290 日圓，到牧志 320 日圓，國際通、首里、南部半日靠單軌加巴士計程車就夠。5 天要去中部美國村、北部美麗海再租車，租後面兩天就好；那霸開車到美麗海約 2 小時，不開車搭高速巴士約 2 個半小時。"],
      ["首里城正殿怎麼預約？門票多少？",
       "2026 年 11 月 23 日正殿重開，收費區大人 1,000 日圓，進正殿內部要先在官方線上預約時段、不另收費，參觀月份兩個月前的 1 日下午 1 點開賣；沒預約也能逛收費區其他地方。單軌到首里站約 27 分鐘、360 日圓，出站走約 15 分鐘，官方建議預約抵達首里站後 40 到 50 分鐘的時段。"],
      ["2027 年什麼時候走沖繩路線最划算？",
       `1 月。1 月 17 日到 21 日五天沖繩住宿平常價、兩個人機票加住宿估算約 ${jan.total.toLocaleString("en-US")} 元，請 4 天假，賞鯨季海景飯店最甜；228 連假 2 月 27 日到 3 月 1 日三天不用請假，住宿貴二成、約 25,600 元。8 月盂蘭盆週衝到貴一倍多、約 41,200 元，還要賭颱風。金額是模型估算，不是即時報價。`]
    ];
  }
  if (a.slug === "sakura-8-cities-2027") {
    const fuk = evalRange(CITIES.fukuoka, "2027-03-29", "2027-04-02", 2);
    return [
      ["2027 年日本櫻花什麼時候滿開？",
       "日本氣象株式會社 2026 年 12 月 17 日第 1 回預測：東京 3 月 27 日滿開、比平年早 4 天，京都 4 月 1 日，大阪和福岡 3 月 31 日，札幌 4 月 23 日。下一回更新是 2027 年 1 月 5 日，越接近 3 月越準。韓國官方預測 2 月下旬才公布，歷年釜山 3 月底到 4 月初、首爾 4 月上旬到中旬滿開。"],
      ["現在訂櫻花季還來得及嗎？怎麼訂最穩？",
       "來得及。先鎖可以免費取消的房，預測更新或花期漂移都能改日期；機票看到合理價就下手，不要等花期確定，櫻花週的票只會越賣越少。不能改期的特價票不要跟櫻花日期綁死。"],
      ["2027 櫻花季哪座城市最便宜？",
       `福岡和釜山。福岡 3 月 29 日到 4 月 2 日住宿貴四成、兩個人機票加住宿估算約 ${fuk.total.toLocaleString("en-US")} 元，要請 5 天假；釜山 3 月 30 日到 4 月 3 日一樣 貴四成、約 32,000 元。京都滿開週貴九成、約 54,300 元最貴。金額是模型估算，不是即時報價。`]
    ];
  }
  if (a.slug === "japan-tax-refund") {
    const jan = evalRange(CITIES.tokyo, "2027-01-04", "2027-01-08", 2);
    return [
      ["日本退稅新制怎麼退？要準備什麼？",
       "2026 年 11 月 1 日起先付後退：同一家店、同一天買滿未稅 5,000 日圓，結帳出示護照正本、先付含稅價並登記退款方式；出境時託運行李之前，先到機場免稅終端機刷護照，綠燈完成、紅燈去海關櫃台出示物品；海關確認後由店家或退稅業者退款，海關不退錢。購買日起 90 天內要出境，先託運就不能補辦。"],
      ["藥妝零食拆來吃，退稅會怎樣？",
       "整張收據全部不能退。海關以一張收據為單位判定，少帶一件、或食品化妝品等消耗品已在日本拆封使用，該筆全部失去資格，不是只扣那一件。想先吃的零食另外結帳，不要跟免稅單混在一起；衣服鞋包用過沒關係，帶得出去就好。"],
      ["2027 年什麼時候去東京買東西最划算？",
       `1 月初賣季。1 月 4 日到 8 日五天東京住宿 ${multPlain(jan.avgPrice)}、兩個人機票加住宿估算約 ${jan.total.toLocaleString("en-US")} 元，請 5 天假，折扣季加退稅買大件最有感；228 連假 2 月 27 日到 3 月 1 日三天不用請假，適合藥妝快閃補貨。金額是模型估算，不是即時報價。`]
    ];
  }
  if (a.slug === "busan-itinerary") {
    const jan = evalRange(CITIES.busan, "2027-01-17", "2027-01-21", 2);
    return [
      ["釜山住西面、海雲台還是南浦洞？",
       "第一次來住西面：地鐵 1、2 號線交會，金海機場輕軌轉地鐵約 25 分鐘、交通卡 1,600 韓元就到，去甘川洞跟海雲台都順。只想看海住海雲台，機場過去約 56 分鐘、1,800 韓元，去西邊那天早出發；愛市場老城住南浦洞，機場約 42 分鐘、1,800 韓元。"],
      ["膠囊列車怎麼訂？甘川洞幾點去？",
       "膠囊列車尾浦到青沙浦單程約 30 分鐘，兩人一台 50,000 韓元，官方每週二早上 7 點（韓國時間）開放四週後那一週的票，訂的是入場時段。甘川洞 2027 年 1 月 1 日起居民密集區只開放遊客 9 點到 18 點，冬天到 17 點，早上 9 點多到最穩，搭地鐵 1 號線到土城站 6 號出口換社區巴士上山。"],
      ["2027 年什麼時候走釜山路線最划算？",
       `1 月。1 月 17 日到 21 日五天釜山住宿平常價、兩個人機票加住宿估算約 ${jan.total.toLocaleString("en-US")} 元，請 4 天假，海風冷但全站最便宜；228 連假 2 月 27 日到 3 月 1 日三天不用請假，住宿貴一成、約 24,500 元。8 月 10 日到 14 日升到貴七成、約 30,700 元，沙灘最擠。金額是模型估算，不是即時報價。`]
    ];
  }
  if (a.slug === "seoul-climate-card") {
    const jan = evalRange(CITIES.seoul, "2027-01-17", "2027-01-21", 2);
    return [
      ["首爾氣候同行卡多少錢？買幾天划算？",
       "1 日 5,000、2 日 8,000、3 日 10,000、5 日 15,000、7 日 20,000 韓元，實體卡另付 3,000 韓元。地鐵一趟基本票價 1,550 韓元，3 日券含卡費搭 9 趟回本、5 日券搭 12 趟回本；回程搭普通車去仁川機場含在券裡，先省 4,750 韓元。五天市區跑好跑滿買 5 日券，中間有一天去市外買 3 日券。"],
      ["氣候同行卡能從仁川機場搭進首爾嗎？",
       "不能。2026 年 10 月 1 日起範圍只剩首爾市內地鐵跟首爾市核發巴士，機場鐵路只能從市內搭去、在仁川機場第一或第二航廈下車，不能在機場上車，機場也買不到卡。抵達進城另外付：普通車到首爾站 4,750 韓元約 59 分鐘，直達車 13,000 韓元約 43 分鐘，直達車不含在券裡。"],
      ["2027 年什麼時候去首爾最划算？",
       `1 月。1 月 17 日到 21 日五天首爾住宿貴一成、兩個人機票加住宿估算約 ${jan.total.toLocaleString("en-US")} 元，請 4 天假，零下天氣但全站最便宜；228 連假 2 月 27 日到 3 月 1 日三天不用請假，住宿貴二成、約 28,700 元，剛好配 3 日券。金額是模型估算，不是即時報價。`]
    ];
  }
  if (a.slug === "seoul-itinerary") {
    const jan = evalRange(CITIES.seoul, "2027-01-17", "2027-01-21", 2);
    return [
      ["首爾住弘大、明洞、益善洞還是江南？",
       "快閃逛街住弘大或孔德，機場鐵路普通車直達不用轉車；第一次來住明洞或市廳，地鐵去哪都方便；愛老城市場住益善洞、鐘路，晚上走路就有得吃。江南適合商務、醫美、百貨，觀光為主每天跨江去老城太遠，不建議住那邊。"],
      ["景福宮、北村、廣藏市場有什麼時間規矩？",
       "景福宮成人 3,000 韓元、穿整套韓服免費、週二休館，守門將交接 10 點與 14 點。北村路 11 街一帶紅區遊客只能 10 點到 17 點參觀，時間外可罰 100,000 韓元。廣藏市場一般商店週日休，但美食街每天 9 點到 23 點，週日去吃沒問題。"],
      ["2027 年什麼時候走首爾路線最划算？",
       `1 月。1 月 17 日到 21 日五天首爾住宿貴一成、兩個人機票加住宿估算約 ${jan.total.toLocaleString("en-US")} 元，請 4 天假，零下天氣但全站最便宜；228 連假 2 月 27 日到 3 月 1 日三天不用請假，住宿貴二成、約 28,700 元。春節 2 月 6 日到 10 日衝到貴八成、約 42,000 元，韓國商家多公休，避開。金額是模型估算，不是即時報價。`]
    ];
  }
  if (a.slug === "hokkaido-itinerary") {
    const mar = evalRange(CITIES.hokkaido, "2027-03-11", "2027-03-15", 2);
    return [
      ["北海道住札幌站、大通還是薄野？",
       "第一次來、要搭車去小樽和旭川，住札幌站旁邊最省力，JR 快速 Airport 自由席 1,230 日圓、最快 33 到 37 分鐘直達；愛吃愛逛、晚上想走路回飯店，住大通或薄野。帶長輩小孩行李多，住地鐵站步行五分鐘內，不要為了便宜拖行李走雪路。"],
      ["登別和定山溪溫泉選哪個？旭山動物園怎麼排？",
       "想看溫泉鄉和地獄谷選登別，JR 特急加巴士約 1 小時半、住一晚；想近想輕鬆選定山溪，札幌站直達巴士約 60 分鐘、成人 1,700 日圓要前一天預約。旭山動物園冬天 10 點 30 分到 15 點 30 分，企鵝散步 11 點和 14 點 30 分、3 月只剩 11 點，札幌搭特急到旭川約 1 小時 25 分再轉巴士 40 分鐘，要早出發。"],
      ["2027 年什麼時候走北海道路線最划算？",
       `看雪選 3 月。3 月 11 日到 15 日五天北海道住宿貴四成、兩個人機票加住宿估算約 ${mar.total.toLocaleString("en-US")} 元，請 3 天假，春雪還在、人比雪祭少；只想便宜選 6 月或 11 月，住宿貴二成、約 43,100 元。雪祭 2 月 4 日到 8 日衝到貴一倍多、約 73,800 元，除非衝雪祭否則避開。金額是模型估算，不是即時報價。`]
    ];
  }
  if (a.slug === "uji-half-day") {
    const may = evalRange(CITIES.kyoto, "2027-05-15", "2027-05-19", 2);
    return [
      ["宇治半天夠嗎？平等院、宇治上神社怎麼排？",
       "半天只看平等院加茶街夠，一天再加東岸更完整。早上 8 點 45 分開門進平等院，先領鳳凰堂內部參觀號碼牌（9 點 10 分起、另付 300 日圓現金、每梯 35 人），庭園加鳳翔館大人 700 日圓；中午表參道吃抹茶，下午過河去宇治上神社（免費、16 點關門）和源氏物語博物館（大人 600 日圓、週一休館）。宇治不要排週一。"],
      ["京都去宇治搭 JR 還是京阪？一日券要買嗎？",
       "住京都車站搭 JR 奈良線快速約 17 到 18 分鐘、大人 240 日圓直達；住祇園四條搭京阪約 31 分鐘、大人 360 日圓，在中書島轉車。去程 JR、回程京阪最順，西岸進東岸出不回頭。京阪京都 1 日乘車券 1,100 日圓，只去宇治來回 720 日圓，單買就好。"],
      ["2027 年什麼時候去宇治最划算？紫藤季值得嗎？",
       `5 月中。5 月 15 日到 19 日五天京都住宿貴三成、兩個人機票加住宿估算約 ${may.total.toLocaleString("en-US")} 元，請 3 天假，新茶上市、青楓正綠。紫藤 4 月下旬最美，但 4 月 25 日到 29 日住宿貴一倍多、約 50,700 元，多花約 14,900 元還撞黃金週人潮；想便宜選 6 月貴一成約 32,100 元，代價是梅雨。金額是模型估算，不是即時報價。`]
    ];
  }
  if (a.slug === "kyoto-itinerary") {
    const may = evalRange(CITIES.kyoto, "2027-05-15", "2027-05-19", 2);
    return [
      ["京都 3 天怎麼排？5 天多加哪裡？",
       "一天一個區域。3 天：東山（清水寺清晨進、二年坂三年坂、八坂神社、祇園）、嵐山加金閣寺、市中心二條城加錦市場，伏見稻荷插清晨。5 天再加宇治半日（JR 約 17 分鐘）和大原三千院或銀閣寺哲學之道，不用換飯店。住京都車站搭 JR 最省力，住四條河原町晚上吃飯方便。"],
      ["京都交通一日券要買嗎？巴士一日券還有嗎？",
       "巴士一日券 2023 年 9 月底就停售，現在是地下鐵・巴士一日券大人 1,100 日圓。市巴士一趟 230 日圓，一天搭不到 5 趟就刷 IC 卡。這篇排法主要靠 JR、京阪和走路，多數日子不用買一日券；關西機場進京都搭 JR 特急 HARUKA 約 75 到 80 分鐘直達京都站。"],
      ["2027 年什麼時候去京都最划算？賞楓值得嗎？",
       `5 月中。5 月 15 日到 19 日五天京都住宿貴三成、兩個人機票加住宿估算約 ${may.total.toLocaleString("en-US")} 元，請 3 天假，青楓新綠。賞楓 11 月 22 日到 26 日貴一倍半、約 58,200 元全年最貴；晚一週 11 月 29 日到 12 月 3 日貴九成約 47,100 元，省約 11,100 元。想便宜選 6 月貴一成約 32,100 元，代價是梅雨。金額是模型估算，不是即時報價。`]
    ];
  }
  if (a.slug === "japan-korea-local-holidays-2027") {
    const after = evalRange(CITIES.tokyo, "2027-05-06", "2027-05-10", 2);
    return [
      ["2027 年日本黃金週和盂蘭盆是哪幾天？",
       "黃金週連休是 5 月 1 日星期六到 5 月 5 日星期三，4 月 29 日昭和之日和中間的 4 月 30 日上班日，很多人請假湊成 7 天，人潮 4 月 29 日就開始。盂蘭盆是 8 月 13 日到 16 日，不是國定假日，但很多公司休，加上 8 月 11 日山之日，請一天假就連休 6 天，新幹線和高速公路最擠。年末年始官公廳休 12 月 29 日到 1 月 3 日，小店餐廳博物館很多跟著關。"],
      ["2027 年韓國春節秋夕去首爾會怎樣？",
       "春節 2 月 6 日到 9 日、秋夕 9 月 14 日到 16 日，市區變空、地鐵好搭，但傳統市場和小餐廳很多休息，正日關最多，KTX 連假車票往年先給會員預售、很快賣完。往年春節秋夕古宮免費開放，2027 年等國家遺產廳公告。排法是住市區逛古宮和大型商場，跨城市移動排在連假外面。"],
      ["撞上當地連假貴多少？晚一週差多少？",
       `東京黃金週 4 月 29 日到 5 月 3 日五天住宿貴一倍多、兩個人約 74,500 元，晚一週 5 月 6 日到 10 日貴三成、約 ${after.total.toLocaleString("en-US")} 元，差約 35,800 元。首爾秋夕段貴九成約 43,500 元，晚一週貴四成約 30,100 元。金額是模型估算，不是即時報價。`]
    ];
  }
  const ctx = COLUMN_CONTEXT[a.slug];
  if (!ctx) throw new Error(`COLUMN_FAQ_CTX_MISSING: ${a.slug}`);
  const city = CITIES[ctx[0]];
  const [start, end] = [ctx[1], ctx[2]];
  const r = evalRange(city, start, end, 2);
  const mIdx = parseInt(start.slice(5, 7), 10) - 1;
  const [low, high, rainPct, basePrice] = city.m[mIdx];
  const localHits = r.allHits.filter(h => h.country !== "TW");
  const twHits = r.allHits.filter(h => h.country === "TW");
  const span = `${fmtMD(start)}–${fmtMD(end)}`;
  // 替代日：同天數、前後移 1–14 天，挑住宿平均最不貴的一段（還在 2027 年內）
  const len = r.dayInfos.length;
  let alt = null;
  for (let shift = -14; shift <= 14; shift++) {
    if (!shift) continue;
    const s = new Date(start + "T00:00:00"); s.setDate(s.getDate() + shift);
    const e = new Date(s); e.setDate(e.getDate() + len - 1);
    if (s.getFullYear() !== TARGET_YEAR || e.getFullYear() !== TARGET_YEAR) continue;
    const ar = evalRange(city, fmtDate(s), fmtDate(e), 2);
    if (!alt || ar.avgPrice < alt.r.avgPrice) alt = { s: fmtDate(s), e: fmtDate(e), r: ar };
  }
  const altSay = alt && alt.r.avgPrice < r.avgPrice
    ? `想更便宜，同樣 ${len} 天改 ${fmtMD(alt.s)}–${fmtMD(alt.e)}，住宿降到${multPlain(alt.r.avgPrice)}，${leaveText(alt.s, alt.e)}。`
    : `前後兩週內同樣 ${len} 天的區間，沒有比這段更便宜的。`;
  return [
    [`2027 年 ${span} 去${city.name}，住宿貴不貴？`,
     `這段 ${len} 天${r.nights}夜，${priceWord(r.avgPrice, city)}。${city.name}${mIdx + 1}月整月平均${multPlain(basePrice)}，氣溫約 ${low}–${high}°C，下雨機率 ${rainPct}%。房價是模型試算，不是即時報價，算法在「房價怎麼算」那頁。`],
    [`這段會撞上連假嗎？`,
     localHits.length
       ? `會，撞上當地${localHits.map(h => h.name).join("、")}，人會比較多，房價也已經把這段算進去了。${twHits.length ? `台灣這段也放假（${twHits.map(h => h.name).join("、")}），機票會再貴一點。` : "台灣這段沒放連假。"}`
       : `不會撞上當地連假。${twHits.length ? `但台灣這段放假（${twHits.map(h => h.name).join("、")}），機票會貴一點；台灣放假不會讓海外飯店漲價，房價不受影響。` : "台灣這段也沒放連假，機票和房價都沒有連假加成。"}`],
    [`這段要請幾天假？有更便宜的替代日嗎？`,
     `${span} ${leaveText(start, end)}。${altSay}`]
  ];
}

// 專欄 description 答案句（2026-12-19 GEO 缺口 A）：每篇第一句先給判斷與真數字
// （房價貴多少／撞期日期／請假天數，逐篇對該篇正文與旅期數據卡核實），故事在後。
const COLUMN_ANSWER = {
  "golden-week-2027": "2027 台灣勞動連假 4/30–5/2 整段撞進日本黃金週 4/29–5/5：東京 4 月住宿貴八成、京都貴一倍多，改 5/6 後出發東京回落到 5 月貴二成。",
  "fukuoka-winter": "福岡 1、2 月住宿都是平常價全站最低，一晚 1,900 元、住 4 晚 7,600 元；對照東京 4 月貴八成，同樣 4 晚要 17,280 元。",
  "sakura-countdown": "福岡三月底最早滿開、3 月住宿貴四成，東京 3 月下旬接棒 貴六成、京都貴七成；追櫻由南往北排，花期賭錯也有備援。",
  "kiyosumi-shirakawa": "東京 10 月住宿貴三成、15–22°C，清澄白河與谷根千躲開淺草人潮；11 月銀杏季升到貴六成。",
  "okinawa-december": "沖繩 12 月住宿貴一成、16–21°C，台北直飛約 90 分鐘，週末快閃不用請假；8 月貴一倍颱風季最貴最險。",
  "korea-new-year": "台灣春節 2/4–2/10 幾乎整段疊上韓國春節 2/6–2/9，市場餐廳多公休；春節後首爾 2 月貴一成、釜山 平常價。",
  "osaka-february": "大阪 2 月住宿平常價全年最低，一晚 2,100 元、住 4 晚 8,400 元；4 月貴七成同樣 4 晚要 14,280 元。",
  "hokkaido-snow": "北海道 2 月雪祭住宿貴一倍全年最高，一晚約 4,800 元；3 月春雪降到貴三成，海鮮正肥又不擠。",
  "iksun-dong": "首爾 9 月住宿貴三成、10 月貴一半最晴朗；益善洞早上 9 點前安靜好拍，下午人潮湧入是另一個地方。",
  "seoul-october": "首爾 10 月住宿貴一半、10–20°C 全年最晴朗乾爽，兩晚住宿約 5,400 元；想便宜改 9 月中秋後 貴三成。",
  "golden-week-guide": "2027 日本黃金週 4/29–5/5 正撞台灣勞動連假 4/30–5/2，8 城房價漲幅與 5/6 後便宜窗口全對照，非去不可也有解法。",
  "qingming-9-days": "清明請 3 休 9（4/3–4/11）正撞櫻花高峰，東京 4 月貴八成、京都貴一倍多；後段轉北海道 4 月貴一成最省。",
  "busan-winter": "釜山 1、2 月住宿平常價全站最低，一晚 1,600 元、住 4 晚 6,400 元；8 月旺季貴六成同樣 4 晚要 10,240 元。",
  "hokkaido-june": "北海道 6 月住宿貴二成、降雨機率 20%，全日本唯一無梅雨季；對照東京、京都 6 月降雨機率 44%。",
  "ohara-sanzenin": "京都 5 月青楓住宿貴三成、10 月貴四成，大原三千院避開市區人潮；11 月紅葉 貴一倍多全年最貴，別碰。",
  "fukuoka-october": "福岡 10 月住宿貴二成、16–23°C，全年最推薦的美食快閃期；1 月 平常價更便宜，但天冷。",
  "dragon-boat-june": "端午請 2 休 5（6/5–6/9）正撞日本梅雨，東京、京都 6 月降雨機率 44%；改北海道 6 月貴二成、降雨 20% 無梅雨。",
  "tokyo-june": "東京 6 月住宿貴一成房價低點，順遊鎌倉紫陽花；代價是降雨機率 44%，對照 4 月櫻花季貴八成。",
  "hokkaido-lavender": "北海道 7、8 月薰衣草住宿貴九成全年第二貴；6 月貴二成無梅雨先卡位，要花海就認 7 月。",
  "osaka-castle": "大阪 10 月住宿貴三成最宜漫步，大阪城公園清晨與中之島水岸避開道頓堀人潮；2 月 平常價全年最便宜。",
  "kyoto-october": "京都 10 月住宿貴四成、14–23°C 步調最舒適，還沒進賞楓溢價；11 月紅葉跳到 貴一倍多全年最貴。",
  "korea-mid-autumn": "台灣中秋請 2 休 5（9/11–9/15）正撞韓國中秋 9/14–9/16，餐廳市場大量公休；改 9 月下旬首爾貴三成最宜人。",
  "okinawa-whale": "沖繩 1 月賞鯨季住宿平常價、15–20°C，海景渡假村全年最甜；2 月貴一成，座頭鯨活動更頻繁。",
  "kyoto-maple": "京都 11 月紅葉住宿貴一倍多全年最貴；10 月貴四成步調舒適，12 月初 貴一半賞晚楓、人潮減半。",
  "itoshima-coast": "福岡 10 月與 5 月住宿都 貴二成，糸島海岸一日看白色鳥居與夫婦岩；8 月貴三成，留意颱風。",
  "busan-october": "釜山 10 月住宿貴四成、14–22°C，國際電影節加上全年天氣最穩；9 月中秋後 貴二成更便宜。",
  "fukuoka-228": "228 連假 2/27–3/1 不用請假去福岡，2 月住宿平常價全年低點，太宰府梅花季加博多屋台。",
  "tokyo-december-lights": "東京 12 月點燈住宿貴一半；晚一個月 1 月降到貴一成，冬季折扣季、富士山能見度最佳。",
  "gamcheon-village": "釜山 5 月住宿貴二成、10 月貴四成最穩；甘川洞別只拍彩色房子，鑽進巷弄慢慢爬才值得。",
  "hokkaido-november": "北海道 11 月住宿貴一成換季淡季、白色燈樹節剛亮，週末快閃划算；2 月雪祭 貴一倍全年最貴。",
  "golden-week-after": "黃金週 4/30–5/2 東京住宿約貴一倍多，5/6–5/10 掉回約貴三成；五天機票加住宿約 25,600 元，比黃金週三天還便宜。",
  "japan-korea-off-season": "2027 日韓淡季最便宜在 1–2 月、6 月與 11 月北海道：福岡、大阪、釜山、沖繩都有 平常價月份，避開台灣連假更省。",
  "singapore-f1-national-day": "2027 新加坡 F1 在 10/8–10/10，正撞台灣國慶連假 10/9–10/11 不用請假；濱海灣賽道邊飯店過去賽事週約平常週末 貴兩倍到三倍，住外圍、提早訂才划算。",
  "spring-festival-city-compare": "2027 春節去日本韓國哪裡便宜？2/4–2/10 連休 7 天不用請假，8 城兩人總價最便宜沖繩約 35,200 元，福岡、大阪住宿貴一成；北海道雪祭 貴一倍多約 83,800 元最貴，韓國撞農曆新年多公休。",
  "leave-leverage-2027": "2027 請假攻略：春節請 2 休 11、清明請 1 休 5、教師節請 1 休 4；最划算的出國組合是端午請 2 休 5 去福岡，住宿貴一成、兩人約 35,000 元，全年無補班日。",
  "national-day-city-compare": "2027 國慶連假 10/9–10/11 撞日本體育之日三連休，日本六城住宿貴九成到一倍，8 城最不貴是釜山貴七成、兩人約 30,400 元；挪到光復節連假不用請假，福岡降到貴三成。",
  "hokkaido-snow-festival-2027": "2027 札幌雪祭 2/4–2/11 三會場免費，整段落在台灣春節連假不用請假，北海道住宿貴一倍多、兩人五天約 73,800 元；改 3 月中旬看春雪降到貴四成，省約 26,200 元。",
  "kyoto-maple-2027-price": "京都 11 月住宿貴一倍多全年最貴，紅葉高峰週 11/22–11/26 衝到貴一倍半、兩人約 58,200 元；晚一週 11/29–12/3 降到貴九成，省約 11,100 元，晚楓通常還在。",
  "tokyo-itinerary": "東京 3 天走東邊淺草晴空塔加西邊原宿澀谷、5 天再加築地銀座和近郊，照區域排不回頭；同一條路線 1 月走住宿貴一成、5 天兩人約 34,600 元，黃金週貴一倍半約 70,600 元，貴一倍。",
  "hakone-onsen": "箱根繞黃金路線加泡湯要住一晚、買 2 日周遊券 7,100 日圓，只泡湯當天來回別買券；2027 年 1 月上旬東京住宿貴一成、兩人約 34,600 元，纜車全線開放，1/12 起桃源台段點檢停駛到 2/26。",
  "yufuin-onsen": "由布院看金鱗湖晨霧要住一晚、只逛街當天來回，由布院之森全車指定席要先訂；2027 年 1 月福岡住宿平常價、兩人五天約 26,600 元，晨霧機會最高，11 月楓葉衝到貴八成。",
  "noboribetsu-onsen": "登別住一晚泡兩次湯、札幌當天來回太趕，JR 特急加巴士單程約 5,340 日圓；2027 年 3 月中旬北海道住宿貴四成、兩人約 47,600 元，2 月雪祭春節 貴一倍多約 73,800 元避開。",
  "osaka-itinerary": "大阪 3 天照區域排難波、大阪城天王寺、梅田，5 天加京都奈良各一天不用換飯店；住難波吃逛方便、住梅田去京都快，2027 年 1 月住宿貴一成、兩人五天約 31,200 元，黃金週貴一倍半貴一倍。",
  "fukuoka-itinerary": "福岡 3 天照區域排博多老城、天神加大濠公園、太宰府半日，5 天加柳川糸島各一天不用換飯店；住博多進出方便、住天神逛街吃屋台順，2027 年 1 月住宿平常價、兩人五天約 26,600 元，櫻花季貴一半。",
  "fukuoka-food": "福岡吃的排分工不排名店：拉麵當日常約 1,000 日圓、牛腸鍋當晚餐一人前 2,068 日圓、水炊き套餐 7,700 日圓起留給最重要的一餐，屋台約 101 軒只負責氣氛；2027 年 1 月住宿平常價、兩人五天約 26,600 元，冬天吃鍋最對季。",
  "okinawa-itinerary": "沖繩 3 天照區域排國際通、首里、南部瀨長島住那霸不租車，5 天租車加中部美國村、北部美麗海古宇利；2027 年 1 月住宿平常價、兩人五天約 22,400 元，8 月盂蘭盆 貴一倍多避開。",
  "sakura-8-cities-2027": "2027 櫻花東京 3/27 滿開、京都 4/1、福岡大阪 3/31（日本氣象 12/17 第 1 回預測），現在訂還來得及、先鎖免費取消房；滿開週最便宜福岡釜山住宿貴四成兩人約 32,000–33,000 元，京都貴九成約 54,300 元最貴。",
  "japan-tax-refund": "日本退稅 2026/11/1 起先付後退：店內付含稅價、機場託運前刷免稅機台、海關確認後店家退款，未稅滿 5,000 日圓、90 天內出境；少帶一件整張單不能退。1 月去東京買住宿貴一成兩人約 34,600 元。",
  "busan-itinerary": "釜山 3 天照區域排西邊甘川洞札嘎其、東邊海雲台膠囊列車、西面田浦，5 天加機張龍宮寺與影島；住西面機場進城約 25 分最省力，2027 年 1 月住宿平常價、兩人五天約 21,400 元，8 月貴七成避開。",
  "seoul-climate-card": "首爾氣候同行卡 3 日券 10,000 韓元、5 日券 15,000 韓元，卡另付 3,000；2026 年 10 月起只限首爾市內，回程普通車去仁川機場含在券裡，但抵達不能在機場上車；2027 年 1 月住宿貴一成、兩人五天約 25,700 元最划算。",
  "seoul-itinerary": "首爾 3 天照區域排老城景福宮北村、西邊弘大延南洞、中區明洞南山，5 天加聖水首爾林與水原華城不用換飯店；住孔德明洞最省力，2027 年 1 月住宿貴一成、兩人五天約 25,700 元，春節撞期 貴八成避開。",
  "hokkaido-itinerary": "北海道 3 天守住札幌加小樽、5 天加溫泉住一晚與旭川旭山動物園，不要把函館富良野硬塞進短天數；住札幌站搭車最省力，2027 年 3 月中旬春雪住宿貴四成、兩人五天約 47,600 元，雪祭貴一倍多避開。",
  "uji-half-day": "宇治給半天到一天：京都站搭 JR 17 分鐘、240 日圓到平等院，早上先搶鳳凰堂內部號碼牌，下午過河宇治上神社加源氏物語博物館；2027 年 5 月中京都住宿貴三成、兩人五天約 35,800 元，紫藤季 4 月下旬貴一倍多約 50,700 元不划算。",
  "kyoto-itinerary": "京都一天一個區域：3 天東山清晨、嵐山加金閣寺、市中心二條城錦市場，5 天加宇治半日與大原或銀閣寺，不換飯店；住京都車站或四條河原町，2027 年 5 月中住宿貴三成、兩人五天約 35,800 元，賞楓高峰貴一倍半約 58,200 元。",
  "japan-korea-local-holidays-2027": "2027 避開五段當地連假：韓春節 2/6–2/9、日本黃金週 5/1–5/5、盂蘭盆 8/13–8/16、韓秋夕 9/14–9/16、日本年末 12/29–1/3；東京黃金週住宿貴一倍多兩人約 74,500 元，晚一週貴三成約 38,700 元，差約 35,800 元。",
  "beppu-onsen": "別府地獄是看的不是泡的：7 處共通券 2,400 日圓、進 5 個以上才划算，泡湯去竹瓦溫泉砂湯 1,500 日圓含普通浴；福岡搭音速號約 2 小時、網路早鳥 2,950 日圓起，當天來回可行，2027 年 1 月福岡住宿平常價、兩人五天約 26,600 元。",
  "kamakura-day-trip": "鎌倉一日排一邊進一邊出不走回頭路：JR 進鎌倉逛小町通鶴岡八幡宮，江之電往西玩長谷大佛到江之島，小田急回新宿；江之電一日券 800 日圓經典三段單買只要 720、多數人不用買，住新宿買小田急フリーパス 1,640 日圓最省，2027 年 1 月東京住宿貴一成、兩人五天約 34,600 元。",
  "busan-food": "釜山吃的照分工排：豬肉湯飯當日常多數店一碗 10,000 韓元、水煮肉套餐 12,000 韓元，小麥冷麵午餐 8,000 到 9,000 韓元，札嘎其生魚片留給最重要的一餐、下刀前講定總價另加座位費一人約 5,000 到 7,000 韓元；2027 年 1 月住宿平常價、兩人五天約 21,400 元，冬天喝熱湯最對季。",
  "osaka-food": "大阪吃的照分區排：道頓堀粉物主場章魚燒 8 個約 650 到 1,080 日圓、わなか 750 日圓，美津の大阪燒山芋焼約 1,950 到 2,150 日圓，新世界だるま串炸單串 143 到 154 日圓、9 串套餐 1,793 日圓只收現金，黑門市場是觀光區價先看牌價；2027 年 2 月住宿平常價、兩人五天約 29,400 元，冷天吃熱粉物最對季。",
  "seoul-shopping": "首爾買的只分兩家：Olive Young 買美妝、帶護照正本結帳當場退稅，單張滿 15,000 韓元退約 5% 到 8%、單張低於 1,000,000 韓元，Daiso 全館 500 到 5,000 韓元補小東西；2027 年 1 月住宿貴一成、兩人五天約 25,700 元買最省，清明櫻花貴六成避開。",
  "tokyo-food": "東京吃的照時段排：早上築地場外市場 9:00 到 14:00 去、避開週日與多數週三，海鮮丼約 2,000 到 5,000 日圓先看牌價，玉子燒串約 150 到 300 日圓；白天淺草大黑家天丼 2,300 日圓只收現金不能訂位，晚上月島文字燒基本款約 800 到 913 日圓、招牌款約 1,600 到 2,090 日圓請店員代煎；2027 年 1 月住宿貴一成、兩人五天約 34,600 元吃最省。",
  "toyako-onsen": "洞爺湖住一晚、札幌搭道南巴士直達約 2 小時 40 分單程 3,700 日圓，末班回程巴士 18:50、冬季煙火 20:30，當天來回看不到；有珠山纜車 2027 年 1/12–3/7 停駛、冬季煙火 2/3–2/12 在房價最貴的 2 月，選 3 月中旬住宿貴四成、兩人五天約 47,600 元，纜車復駛雪還在。"
};

let columnCount = 0;
let columnListForLlms = [];
try {
  const columnSrcDir = new URL("./content/column/", import.meta.url);
  const mdFiles = fs.readdirSync(columnSrcDir).filter(f => f.endsWith(".md")).sort();
  const articles = mdFiles.map((f, i) => {
    const a = parseColumnMd(fs.readFileSync(new URL(f, columnSrcDir), "utf8"));
    const slug = columnSlug(f);
    // summary 同時當 meta description 與列表摘要：答案句開頭（房價貴多少／撞期／請假
    // 真數字，逐篇對正文與旅期數據卡核實），故事開場保留在後。缺答案句就停，
    // 不讓新專欄默默退回故事開場。
    const answer = COLUMN_ANSWER[slug];
    if (!answer) throw new Error(`COLUMN_ANSWER_MISSING: ${slug}`);
    const sentences = a.bodyParas.join("").split("。").map(x => x.trim()).filter(Boolean);
    let summary = answer;
    for (const sent of sentences) {
      if (summary.length + sent.length + 1 > 118) break;
      summary += sent + "。";
      if (summary.length >= 95) break;
    }
    return { ...a, slug, num: String(i + 1).padStart(2, "0"), summary, wordCount: a.bodyParas.join("").replace(/\s/g, "").length, coverCity: columnCoverCity(slug), publishDate: columnPublishDate(slug), category: columnCategory({ slug, angle: a.angle }), url: `${SITE_URL}/column/${slug}/` };
  });

  columnListForLlms = articles.map(a => ({ title: a.title, url: a.url }));
  // --- /column/<slug>/ single article pages ---
  articles.forEach((a, idx) => {
    const prev = articles[idx - 1] || null;
    const next = articles[idx + 1] || null;
    const articleJson = {
      "@context": "https://schema.org", "@type": "Article",
      "headline": a.title, "description": a.summary,
      "author": { "@type": "Organization", "@id": `${SITE_URL}/#organization`, "name": "FunGo365", "url": SITE_URL },
      "publisher": { "@type": "Organization", "@id": `${SITE_URL}/#organization`, "name": "FunGo365", "url": SITE_URL, "logo": { "@type": "ImageObject", "url": `${SITE_URL}/icon-512.png` } },
      "datePublished": a.publishDate, "dateModified": a.publishDate,
      "mainEntityOfPage": a.url, "inLanguage": "zh-Hant-TW", "image": `${SITE_URL}/assets/og-${a.coverCity}.jpg`
    };
    const crumbJson = {
      "@context": "https://schema.org", "@type": "BreadcrumbList",
      "itemListElement": [
        { "@type": "ListItem", "position": 1, "name": "首頁", "item": `${SITE_URL}/` },
        { "@type": "ListItem", "position": 2, "name": "旅人專欄", "item": `${SITE_URL}/column/` },
        { "@type": "ListItem", "position": 3, "name": a.title, "item": a.url }
      ]
    };
    const faqPairs = columnFaq(a);
    if (faqPairs.length !== 3) throw new Error(`COLUMN_FAQ_COUNT: ${a.slug} ${faqPairs.length}`);
    const faqJson = {
      "@context": "https://schema.org", "@type": "FAQPage",
      "mainEntity": faqPairs.map(([q, ans]) => ({ "@type": "Question", "name": q, "acceptedAnswer": { "@type": "Answer", "text": ans } }))
    };
    const schema = `<script type="application/ld+json">${JSON.stringify(articleJson)}</script>\n  <script type="application/ld+json">${JSON.stringify(crumbJson)}</script>\n  <script type="application/ld+json">${JSON.stringify(faqJson)}</script>`;
    const pageTitle = `${a.title}｜FunGo365 旅人專欄`;
    const note = COLUMN_EDITOR_NOTES[a.slug] ? `<p style="font-size:0.82rem;color:var(--ink-48);margin:0 0 16px;">${escHtml(COLUMN_EDITOR_NOTES[a.slug])}</p>` : "";
    const html = columnHead(pageTitle, a.summary, a.url, schema, `${SITE_URL}/assets/og-${a.coverCity}.jpg`) + `
<body>
  <a class="skip-link" href="#main">跳到主要內容</a>
  <div class="wrap">
    ${siteTopNav("column")}
    <main id="main" tabindex="-1">
    <nav class="crumb" aria-label="麵包屑導覽">
      <a href="/">首頁</a> / <a href="/column/">旅人專欄</a> / <span>${escHtml(a.title)}</span>
    </nav>
    <header style="padding:12px 0 8px;">
      <h1>${escHtml(a.title)}</h1>
      <p class="meta">發布 ${a.publishDate} · 讀完約 ${a.wordCount} 字</p>
      <figure class="col-hero">
        <img src="/assets/city-${a.coverCity}.webp" alt="${coverCityName(a.coverCity)}城市插畫" width="1200" height="1591" loading="eager" fetchpriority="high" />
        <figcaption>${coverCityName(a.coverCity)}插畫（不是實拍照）</figcaption>
      </figure>
    </header>
    <article style="font-size:1rem;max-width:720px;">
      ${a.bodyParas.map(columnParaToHtml).join("\n      ")}
      ${note}
    </article>
    <section class="sec" aria-label="這篇的數字">
      <h2>這篇的數字</h2>
      <p class="rate-def">先講白話：平常價就是不旺不淡時候的房價，貴一成、貴一半、貴一倍，都是跟平常價比。</p>
      ${columnChart(a.slug)}
      ${renderDataCard(a.dataRows)}
      <p style="font-size:0.78rem;color:var(--ink-48);margin:16px 0 0;">這些數字是我們月曆自己算的，不是官方報價。花什麼時候開、店幾點開，還是以官方公告為準。</p>
    </section>
    <section class="sec" aria-label="常見問題">
      <h2>大家最常問的</h2>
      ${faqPairs.map(([q, ans]) => `<div class="faq-item"><p class="faq-q">${escHtml(q)}</p><p class="faq-a">${escHtml(ans)}</p></div>`).join("\n      ")}
      <p style="font-size:0.88rem;color:var(--ink-72);margin:14px 0 0;">房價怎麼算的，看<a class="link" href="/methodology/">房價怎麼算</a>。</p>
    </section>
    <section class="sec" aria-label="相關月曆">
      <h2>想去的話，先看月曆</h2>
      <p style="margin:0 0 20px;">${a.links.map(p => `<a class="link" href="${p}">${escHtml(columnLinkLabel(p))}</a>`).join(" · ")}</p>
      <p style="margin:0 0 20px;"><a href="${a.links[0] || "/"}" class="cta-btn">打開${escHtml(columnLinkLabel(a.links[0] || "/"))}看看 →</a></p>
    </section>
    <section class="sec" aria-label="分享這篇">
      <button type="button" class="cta-btn" onclick="shareColumn()">分享給旅伴 →</button>
      <span id="colShareMsg" style="font-size:0.9rem;margin-left:12px;" aria-live="polite"></span>
      <div id="colShareFallback"></div>
      <script>
      async function shareColumn() {
        var msg = document.title + "\\n" + location.href;
        var note = function (s) { document.getElementById("colShareMsg").textContent = s; };
        if (navigator.share) { try { await navigator.share({ title: document.title, text: msg, url: location.href }); note("分享好了。"); return; } catch (e) { if (e && e.name === "AbortError") return; } }
        try { await navigator.clipboard.writeText(msg); note("複製好了，貼給旅伴看吧。"); return; } catch (e) {}
        note("複製被擋住了，長按下面文字複製。在 LINE 裡點右上角「⋯」選「以預設瀏覽器開啟」再試。");
        document.getElementById("colShareFallback").innerHTML = '<textarea readonly rows="3" style="width:100%;font-size:16px;padding:10px;box-sizing:border-box;margin-top:10px;">' + msg + "</textarea>";
      }
      </script>
    </section>
    ${a.slug === "japan-korea-off-season" ? offSeasonStrip() : ""}
    ${a.slug === "singapore-f1-national-day" ? singaporeAffiliateStrip() : (() => { const ctx = COLUMN_CONTEXT[a.slug]; return ctx ? affiliateTextStrip(ctx[0], "column", { start: ctx[1], end: ctx[2] }) : affiliateTextStrip(detectCityFromLinks(a.links), "column", null); })()}
    <nav class="prevnext" aria-label="上下篇">
      ${prev ? `<a class="link" href="/column/${prev.slug}/">← 上一篇：${escHtml(prev.title)}</a>` : `<span style="color:var(--ink-48);font-size:0.88rem;">已是第一篇</span>`}
      ${next ? `<a class="link" href="/column/${next.slug}/">下一篇：${escHtml(next.title)} →</a>` : `<span style="color:var(--ink-48);font-size:0.88rem;">已是最新一篇</span>`}
    </nav>
    </main>
    <footer class="footer">
      <div><a class="link" href="/column/">旅人專欄全部文章</a> · <a class="link" href="/2027-holidays/">2027 台日韓連假總表</a> · <a class="link" href="/">回 FunGo365 首頁</a></div>
      ${FOOTER_CONTACT}
    </footer>
  </div>
  <!-- Affiliates.One 聯盟網頻道驗證（2026-12-07） -->
  <script>var ConverlyCustomData = {channelId: null};</script>
  <script async defer src="https://cdn.adotone.com/production/adlinks/4ea56ffe4bad67dafd901913775122aea1146c6fa54272db72d29a95b0e9190f.js"></script>
</body>
</html>
`;
    const outDir = path.resolve("column", a.slug);
    fs.mkdirSync(outDir, { recursive: true });
    fs.writeFileSync(path.join(outDir, "index.html"), html, "utf8");
    urls.push(a.url);
    columnCount++;
  });

  // --- /column/ index page ---
  const colIndexUrl = `${SITE_URL}/column/`;
  const colCrumb = {
    "@context": "https://schema.org", "@type": "BreadcrumbList",
    "itemListElement": [
      { "@type": "ListItem", "position": 1, "name": "首頁", "item": `${SITE_URL}/` },
      { "@type": "ListItem", "position": 2, "name": "旅人專欄", "item": colIndexUrl }
    ]
  };
  const colListJson = {
    "@context": "https://schema.org", "@type": "CollectionPage",
    "name": "旅人專欄｜FunGo365", "url": colIndexUrl, "inLanguage": "zh-Hant-TW",
    "isPartOf": { "@type": "WebSite", "@id": `${SITE_URL}/#website`, "name": "FunGo365", "url": SITE_URL },
    "mainEntity": { "@type": "ItemList", "numberOfItems": articles.length,
      "itemListElement": articles.map((a, i) => ({ "@type": "ListItem", "position": i + 1, "name": a.title, "url": a.url })) }
  };
  const colSchema = `<script type="application/ld+json">${JSON.stringify(colListJson)}</script>\n  <script type="application/ld+json">${JSON.stringify(colCrumb)}</script>`;
  const colHtml = columnHead("旅人專欄｜FunGo365", "FunGo365 日韓旅人專欄共 36 篇，涵蓋東京、大阪、京都、福岡、北海道、沖繩、首爾、釜山 2027 年淡旺季、連假避雷與實算房價，幫你判斷哪幾天去最划算。", colIndexUrl, colSchema) + `
<body>
  <a class="skip-link" href="#main">跳到主要內容</a>
  <div class="wrap">
    ${siteTopNav("column")}
    <main id="main" tabindex="-1">
    <nav class="crumb" aria-label="麵包屑導覽">
      <a href="/">首頁</a> / <span>旅人專欄</span>
    </nav>
    <header style="padding:12px 0 24px;">
      <h1>旅人專欄</h1>
      <p style="color:var(--ink-72);font-size:0.94rem;margin:0;max-width:680px;">共 ${articles.length} 篇。</p>
    </header>
    <div style="display:flex;flex-wrap:wrap;gap:8px 18px;align-items:center;margin:0 0 18px;">
      <label class="sr-only" for="colSearch">搜尋專欄文章</label>
      <input id="colSearch" type="search" placeholder="搜尋文章（例如：櫻花、釜山）" aria-label="搜尋專欄文章" style="flex:1 1 220px;min-height:44px;font-size:16px;padding:8px 12px;box-sizing:border-box;" />
      ${[["all","全部"],["tokyo","東京"],["osaka","大阪"],["kyoto","京都"],["fukuoka","福岡"],["hokkaido","北海道"],["okinawa","沖繩"],["seoul","首爾"],["busan","釜山"]].map(([k, label]) => `<button type="button" class="col-filter" data-city="${k}" aria-pressed="${k === "all" ? "true" : "false"}" style="min-height:44px;padding:8px 6px;background:none;border:none;font-size:0.95rem;cursor:pointer;font-family:inherit;${k === "all" ? "font-weight:700;text-decoration:underline;text-underline-offset:5px;" : ""}">${label}</button>`).join("")}
    </div>
    <p id="colEmpty" hidden style="color:var(--ink-72);">找不到符合的文章，換個關鍵字或點「全部」。</p>
    <ul class="col-list" id="colList">
      ${[...articles].sort((x, y) => y.publishDate.localeCompare(x.publishDate) || y.num.localeCompare(x.num)).map(a => `
      <li data-city="${a.coverCity}" data-text="${escHtml((a.title + a.summary + coverCityName(a.coverCity)).toLowerCase())}">
        <a class="col-row" href="/column/${a.slug}/">
          <img class="col-thumb" src="/assets/city-${a.coverCity}.webp" alt="${coverCityName(a.coverCity)}城市插畫" width="112" height="63" loading="lazy" />
          <span class="col-num">${a.num}</span>
          <span class="col-main">
            <span class="col-cat">${escHtml(a.category)} <time datetime="${a.publishDate}">${columnDateLabel(a.publishDate)}</time></span>
            <strong>${escHtml(a.title)}</strong>
            <span class="col-sum">${escHtml(a.summary)}</span>
          </span>
        </a>
      </li>`).join("")}
    </ul>
    <script>
    (function () {
      var city = "all";
      function apply() {
        var q = document.getElementById("colSearch").value.trim().toLowerCase();
        var shown = 0;
        document.querySelectorAll("#colList li").forEach(function (li) {
          var ok = (city === "all" || li.dataset.city === city) && (!q || li.dataset.text.includes(q));
          li.style.display = ok ? "" : "none"; if (ok) shown++;
        });
        document.getElementById("colEmpty").hidden = shown > 0;
      }
      document.getElementById("colSearch").addEventListener("input", apply);
      document.querySelectorAll(".col-filter").forEach(function (b) {
        b.addEventListener("click", function () {
          city = b.dataset.city;
          document.querySelectorAll(".col-filter").forEach(function (x) { x.style.fontWeight = x === b ? "700" : ""; x.style.textDecoration = x === b ? "underline" : ""; x.setAttribute("aria-pressed", x === b ? "true" : "false"); });
          apply();
        });
      });
    })();
    </script>
    </main>
    <footer class="footer">
      <div><a class="link" href="/2027-holidays/">2027 台日韓連假總表</a> · <a class="link" href="/">回 FunGo365 首頁</a></div>
      ${FOOTER_CONTACT}
    </footer>
  </div>
  <!-- Affiliates.One 聯盟網頻道驗證（2026-12-07） -->
  <script>var ConverlyCustomData = {channelId: null};</script>
  <script async defer src="https://cdn.adotone.com/production/adlinks/4ea56ffe4bad67dafd901913775122aea1146c6fa54272db72d29a95b0e9190f.js"></script>
</body>
</html>
`;
  const colDir = path.resolve("column");
  fs.mkdirSync(colDir, { recursive: true });
  fs.writeFileSync(path.join(colDir, "index.html"), colHtml, "utf8");
  urls.push(colIndexUrl);

  // --- Homepage 最新文章: latest 6 by publish date, injected between markers (idempotent) ---
  const latest = [...articles].sort((x, y) => y.publishDate.localeCompare(x.publishDate) || y.num.localeCompare(x.num)).slice(0, 6);
  const teaser = `<!-- COLUMN_TEASER_START -->
    <section id="sec-column" aria-label="最新文章" style="padding:28px 0 8px;border-bottom:1px solid rgba(26,26,24,0.14);">
      <div style="display:flex;align-items:baseline;justify-content:space-between;gap:16px;flex-wrap:wrap;">
        <h2 style="font-family:'Noto Serif TC',serif;font-size:1.35rem;margin:0;letter-spacing:0.05em;">最新文章</h2>
        <a href="/column/" style="color:inherit;font-size:0.92rem;text-underline-offset:4px;display:inline-flex;align-items:center;min-height:44px;">看全部 ${articles.length} 篇 →</a>
      </div>
      ${latest.map(a => `<div style="padding:12px 0;border-top:1px solid rgba(26,26,24,0.14);"><div style="font-size:0.78rem;font-weight:700;letter-spacing:0.08em;color:var(--opt-ink);margin-bottom:3px;">${escHtml(a.category)} <time datetime="${a.publishDate}" style="font-weight:400;letter-spacing:0;color:var(--ink-48);">${columnDateLabel(a.publishDate)}</time></div><a href="/column/${a.slug}/" style="color:inherit;text-decoration:none;font-weight:700;font-size:1rem;line-height:1.6;display:block;">${escHtml(a.title)}</a></div>`).join("\n      ")}
    </section>
    <!-- COLUMN_TEASER_END -->`;
  const indexPath = path.resolve("index.html");
  let indexHtml = fs.readFileSync(indexPath, "utf8");
  if (/<!-- COLUMN_TEASER_START -->[\s\S]*?<!-- COLUMN_TEASER_END -->/.test(indexHtml)) {
    indexHtml = indexHtml.replace(/<!-- COLUMN_TEASER_START -->[\s\S]*?<!-- COLUMN_TEASER_END -->/, teaser);
  } else if (indexHtml.includes("<!-- HOME_CITY_GRID_START -->")) {
    indexHtml = indexHtml.replace("<!-- HOME_CITY_GRID_START -->", teaser + "\n\n    <!-- HOME_CITY_GRID_START -->");
  }
  fs.writeFileSync(indexPath, indexHtml, "utf8");

  // 月份頁是用 build 開頭讀到的舊 template 生成的，teaser 會落後一個 build：
  // 在此把新 teaser 直接補進 96 頁月份頁，否則舊文案／錯字會一直殘留在月份頁上。
  const teaserRe = /<!-- COLUMN_TEASER_START -->[\s\S]*?<!-- COLUMN_TEASER_END -->/;
  for (const cityId of Object.keys(CITIES)) {
    for (const s of MONTH_SLUGS) {
      const fp = path.join(`${cityId}-${s}`, "index.html");
      if (!fs.existsSync(fp)) continue;
      const html = fs.readFileSync(fp, "utf8");
      if (teaserRe.test(html)) fs.writeFileSync(fp, html.replace(teaserRe, teaser), "utf8");
    }
  }
  // 首頁靜態封面／月曆標頭跟 JS 預設一致：JS 預設是「下個月、東京、該月最佳 5 天」，
  // build 時把靜態 HTML 同步成同一組，爬蟲與沒跑 JS 的人看到的跟進站後一樣。
  {
    const now = new Date();
    let mIdx = now.getFullYear() < TARGET_YEAR ? 0
      : (now.getFullYear() === TARGET_YEAR ? Math.min(11, now.getMonth() + 1) : 0);
    if (now.getFullYear() === TARGET_YEAR - 1 && now.getMonth() < 11) mIdx = 0;
    const cover = coverStaticFor(CITIES.tokyo, mIdx);
    const monthEn = ["January","February","March","April","May","June","July","August","September","October","November","December"][mIdx];
    let home = fs.readFileSync(indexPath, "utf8");
    home = home
      .replace(/(<div class="cover-seal" id="coverSeal">)[^<]*(<\/div>)/, `$1${cover.seal}$2`)
      .replace(/(<p class="cover-kicker" id="coverKicker">)[^<]*(<\/p>)/, `$1${cover.kicker}$2`)
      .replace(/(<h1 class="cover-title" id="coverTitle">)[\s\S]*?(<\/h1>)/, `$1${cover.title}$2`)
      .replace(/(<p class="cover-lede" id="coverLede">)[^<]*(<\/p>)/, `$1${cover.lede}$2`)
      .replace(/(<div class="cover-stat-n" id="coverStatPrice">)[^<]*(<\/div>)/, `$1${cover.price}$2`)
      .replace(/(<div class="cover-stat-n" id="coverStatRain">)[^<]*(<\/div>)/, `$1${cover.rain}$2`)
      .replace(/(<div class="cover-stat-n" id="coverStatDays">)[^<]*(<\/div>)/, `$1${cover.days}$2`)
      .replace(/(<div id="monthLabel" class="cal-month-label">)[^<]*(<\/div>)/, `$1${TARGET_YEAR} 年 ${mIdx + 1} 月$2`)
      .replace(/(<span id="monthEn" class="cal-month-en">)[^<]*(<\/span>)/, `$1${monthEn}$2`);
    home = applyCalVerdictStatic(home, CITIES.tokyo, mIdx);
    if (!home.includes(`id="monthLabel" class="cal-month-label">${TARGET_YEAR} 年 ${mIdx + 1} 月</div>`)) {
      throw new Error("homepage static month label sync failed");
    }
    fs.writeFileSync(indexPath, home, "utf8");
  }
} catch (e) {
  console.warn(`COLUMN_SKIP: content/column sources not available (${e.message}); existing column pages kept.`);
}

// ============================================================================
// 2D. GENERATE 2027-HOLIDAYS.ICS — 可訂閱的 2027 台日韓連假行事曆（webcal）
//     來源：app.js HOLIDAYS（單一來源）。只收與 2027 重疊的連假：
//     - 非跨年條目：起訖與 2027-01-01–2027-12-31 有重疊才收（排除 2026-09-24 韓中秋、2028-01-26 韓春節）
//     - 跨年條目（rec）：2026-12-29 日本新年同時產出 2026-12-29 與 2027-12-29 兩筆發生（皆與 2027 重疊）
//     預期 33 筆：日本 15（14 條目＋新年跨年 2 筆）＋韓國 11＋台灣 7
// ============================================================================
function icsEscape(s) {
  return s.replace(/\\/g, "\\\\").replace(/;/g, "\\;").replace(/,/g, "\\,").replace(/\r?\n/g, "\\n");
}
// RFC 5545：每行 ≤75 octets，超長折行，續行以一個空白開頭（以 UTF-8 位元組計）。
function foldIcsLine(line) {
  const bytes = Buffer.from(line, "utf8");
  if (bytes.length <= 75) return line;
  let out = "";
  let cur = Buffer.alloc(0);
  let first = true;
  for (const ch of line) {
    const cb = Buffer.from(ch, "utf8");
    const limit = first ? 75 : 74;
    if (cur.length + cb.length > limit) {
      out += cur.toString("utf8") + "\r\n ";
      cur = cb;
      first = false;
    } else {
      cur = Buffer.concat([cur, cb]);
    }
  }
  return out + cur.toString("utf8");
}
function icsDate(d) {
  return `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, "0")}${String(d.getDate()).padStart(2, "0")}`;
}
{
  const yStart = new Date(2027, 0, 1);
  const yEnd = new Date(2027, 11, 31);
  // DTSTAMP 固定寫死：檔是靜態的，只有連假資料改才該變；用 build 時間會讓每次 build 都產生假 diff
  const stamp = "20261210T000000Z";
  const countryLabel = { JP: "日本", KR: "韓國", TW: "台灣" };
  const events = [];
  HOLIDAYS.forEach((h, idx) => {
    const occs = [];
    if (!h.rec) {
      const [sy, sm, sd] = h.s.split("-").map(Number);
      const [ey, em, ed] = h.e.split("-").map(Number);
      occs.push([new Date(sy, sm - 1, sd), new Date(ey, em - 1, ed)]);
    } else {
      const [sm, sd] = h.s.split("-").map(Number);
      const [em, ed] = h.e.split("-").map(Number);
      for (const y of [2026, 2027]) {
        occs.push([new Date(y, sm - 1, sd), new Date(em < sm ? y + 1 : y, em - 1, ed)]);
      }
    }
    for (const [hs, he] of occs) {
      if (hs > yEnd || he < yStart) continue;
      const endExcl = new Date(he.getTime() + 86400000);
      events.push([
        "BEGIN:VEVENT",
        `UID:fungo365-h${idx}-${icsDate(hs)}@fungo365.com`,
        `DTSTAMP:${stamp}`,
        `DTSTART;VALUE=DATE:${icsDate(hs)}`,
        `DTEND;VALUE=DATE:${icsDate(endExcl)}`,
        `SUMMARY:${icsEscape(`【${countryLabel[h.country]}】${h.name}`)}`,
        `DESCRIPTION:${icsEscape(`${h.name}\n看會不會撞上當地連假、請假怎麼請：${SITE_URL}/2027-holidays/`)}`,
        "END:VEVENT"
      ].map(foldIcsLine).join("\r\n"));
    }
  });
  const ics = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//FunGo365//2027 Holidays//ZH-TW",
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
    "X-WR-CALNAME:2027 台日韓連假｜FunGo365",
    ...events,
    "END:VCALENDAR",
    ""
  ].join("\r\n");
  fs.writeFileSync(path.resolve("2027-holidays.ics"), ics, "utf8");
  console.log(`ICS_OK: ${events.length} events → 2027-holidays.ics`);
}

// ============================================================================
// 2E. GENERATE 56 HOLIDAY x CITY PAGES: /holidays/{連假}-{城市}/
//     7 個台灣連假（LEAVE_HACKS）× 8 城。內容全由現成資料組合：撞期（HOLIDAYS）、
//     房價貴多少／氣候（CITIES.m）、機酒預算（evalRange，與首頁同一套估算）、3 日行程
//     （MONTH_GUIDES）。每頁另有一段旅人第一人稱判斷（連假核心＋當地連假對策＋
//     該城該月數據句＋替代日結論），56 段逐一驗證不重複，拒絕薄內容。
// ============================================================================
let holPageCount = 0;
const HOLIDAY_CORE = {
  "spring-festival": "春節七天假聽起來很多，但機票全年最貴是躲不掉的，重點是落地之後有沒有得玩、有沒有店開。",
  "228": "228 只有三天，我不會為它請假去太遠的地方——重點是這三天剛好卡在一個很划算的空檔。",
  "qingming": "清明請三休九很誘人，但這九天正好是櫻花季最貴的那段，假放得多、錢也花得多。",
  "labor-day": "勞動節三天假看似普通，但它正好撞上日本全年最可怕的一週，選錯目的地整趟就毀了。",
  "dragon-boat": "端午請二休五，日期卡在六月初——這是我心裡最被低估的一段出國空檔。",
  "mid-autumn": "中秋請二休五很划算，但九月中的韓國有個大坑，飛首爾或釜山之前一定要先看這篇。",
  "national-day": "國慶三天假不長，但十月是全年最舒服的季節之一，問題只在你有沒有撞上當地的連假——日本體育三連休和韓國韓文節補假都在這段。"
};
const HOLIDAY_COUNTRY = {
  "spring-festival": {
    JP: "日本那幾天其實相對平穩，春節人潮主要在機票和機場，進了市區該開的店都開著；我會把預算留給機票，住宿不用太焦慮。",
    KR: "韓國春節 2/6–2/9 期間很多在地食堂、傳統市場直接公休，連宮殿周邊的小店都可能關門；我寧可把首爾、釜山往後挪一週，或把這幾天排給百貨和大型景點。"
  },
  "228": {
    JP: "日本二月底沒有大型連假，梅花剛開、櫻花還沒來，住宿是一年裡最便宜的幾週之一。",
    KR: "韓國二月底同樣沒有大型連假（3/1 是三一節，剛好是連假最後一天），天冷但晴朗，住宿在全年低點；首爾看古宮和市場、釜山看冬天的海，都不用跟人擠。"
  },
  "qingming": {
    JP: "日本四月初沒有全國連假，但櫻花滿開本身就是人潮——京都和東京的住宿會衝到全年高點，這個貴跟連假無關，是花季的價錢。",
    KR: "韓國四月初也沒有大型連假，首爾櫻花比京都晚一週開，住宿明顯便宜一截，同樣是賞櫻，我會先看首爾。"
  },
  "labor-day": {
    JP: "日本黃金週 4/29–5/5 是全年最可怕的一週：新幹線票很難買，熱門飯店翻倍還訂不到。勞動節三天全在黃金週最擠的那幾天，我不會在這個時間去日本。",
    KR: "韓國 5/1 勞動節、5/3 補假、5/5 兒童節也在同一週（5/2、5/4 是平常日子），首爾櫻花早就過季了，這時候看的是新綠和漢江；觀光區人潮會增加，但比起日本黃金週還算能忍——真的非去不可，我會選韓國不選日本。"
  },
  "dragon-boat": {
    JP: "日本六月初沒有大型連假，梅雨季剛開始，住宿是一年裡的低點；我會把端午的五天假拿來慢慢玩關西或北海道。",
    KR: "韓國六月初同樣沒有大型連假，首爾和釜山天氣轉暖、還沒到酷暑，住宿也在低點。"
  },
  "mid-autumn": {
    JP: "日本九月中沒有大型連假，敬老三連休要到 9/18 才開始；中秋這幾天飛日本相對穩，秋意剛起、住宿也還沒漲。",
    KR: "韓國中秋 9/14–9/16 期間大量在地美食老店公休，首爾、釜山都一樣，出發前一定要逐家確認營業日；我寧可這段先飛日本，或把韓國行程排到中秋結束後再出發，不要想說釜山不行就改飛首爾，兩邊都店休。"
  },
  "national-day": {
    JP: "日本體育之日三連休 10/9–10/11 跟國慶完全重疊，東京和大阪的週末住宿會被日本國內旅客先搶一輪；我會提早鎖房，或把重心放在平日。",
    KR: "韓國 10/9 是韓文節、10/11 還有補假，跟台灣國慶連假整段重疊，10/12 之後才恢復正常；10/5–10/8 反而是平常上班日，能請假的話那幾天去最清靜。"
  }
};
{
  const fmtD = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  const fmtTWD2 = n => `NT$ ${(Math.round(n / 100) * 100).toLocaleString("en-US")}`;
  const parseD = s => { const [y, m, d] = s.split("-").map(Number); return new Date(y, m - 1, d); };
  const mdShort = s => `${parseInt(s.slice(5, 7), 10)}/${parseInt(s.slice(8), 10)}`;
  const countryLabel = { JP: "日本", KR: "韓國" };

  // 當地連假在 2027 年的實際發生（跨年 rec 展開 2026/2027 兩個起年）
  function localOccurrences(country) {
    const out = [];
    for (const h of HOLIDAYS) {
      if (h.country !== country) continue;
      if (!h.rec) {
        out.push({ ...h, hs: parseD(h.s), he: parseD(h.e) });
      } else {
        const [sm, sd] = h.s.split("-").map(Number);
        const [em, ed] = h.e.split("-").map(Number);
        for (const y of [2026, 2027]) {
          out.push({ ...h, hs: new Date(y, sm - 1, sd), he: new Date(em < sm ? y + 1 : y, em - 1, ed) });
        }
      }
    }
    return out;
  }

  const CHART_PAGES = new Set(["labor-day-tokyo", "labor-day-kyoto", "labor-day-hokkaido", "labor-day-fukuoka", "spring-festival-seoul"]);
  const verdictParas = new Set();
  const dupParas = [];
  holPageCount = 0;

  HOLIDAY_PAGES.forEach((hp, hi) => {
    const hack = LEAVE_HACKS[hi];
    if (!hack || !hack.label.startsWith(hp.expect)) {
      throw new Error(`HOLIDAY_SLUG_MISMATCH: HOLIDAY_PAGES[${hi}] ${hp.slug} 對不上 LEAVE_HACKS[${hi}] (${hack ? hack.label : "缺失"})，停住不產頁`);
    }
    const ws = parseD(hack.start), we = parseD(hack.end);
    const days = Math.round((we - ws) / 86400000) + 1;
    const pmIdx = ws.getMonth();
    const emIdx = we.getMonth();

    for (const [cityId, city] of Object.entries(CITIES)) {
      const country = city.country;
      const collisions = localOccurrences(country).filter(o => o.hs <= we && o.he >= ws)
        .sort((a, b) => a.hs - b.hs);
      const guide = (MONTH_GUIDES[cityId] && MONTH_GUIDES[cityId][pmIdx]) || SEASON_GUIDES[cityId][getSeasonKey(pmIdx)];
      const [low, high, rainPct, basePrice, wear, bonus] = city.m[pmIdx];

      // 最佳替代日：前後兩個月內逐日掃描同天數區間，挑兩人總價最低、且不撞紅區連假的一段
      // （舊版只看整月房價貴多少、固定從 1 號起算，會把跨年/春節/黃金週紅區推薦成便宜替代日）
      const rCur = evalRange(city, hack.start, hack.end, 2);
      let altStart = null, altEnd = null, rAlt = null;
      const scanFrom = new Date(2027, Math.max(0, pmIdx - 2), 1);
      const scanTo = new Date(2027, Math.min(11, pmIdx + 2) + 1, 0);
      for (let d = new Date(scanFrom); d <= scanTo; d.setDate(d.getDate() + 1)) {
        const candEnd = new Date(d.getTime() + (days - 1) * 86400000);
        if (candEnd.getFullYear() > 2027) break;
        if (d <= we && candEnd >= ws) continue; // 不跟連假本段重疊
        const r = evalRange(city, fmtD(d), fmtD(candEnd), 2);
        if (r.level === "red") continue;
        if (!rAlt || r.total < rAlt.total) { altStart = new Date(d); altEnd = candEnd; rAlt = r; }
      }
      if (!rAlt) { // 保底：前後兩月全是紅區時退回整月最低房價貴多少月份的 1 號
        let altIdx0 = pmIdx === 0 ? 1 : pmIdx - 1;
        altStart = new Date(2027, altIdx0, 1);
        altEnd = new Date(altStart.getTime() + (days - 1) * 86400000);
        rAlt = evalRange(city, fmtD(altStart), fmtD(altEnd), 2);
      }
      const altIdx = altStart.getMonth();
      const altPrice = rAlt.avgPrice;
      const cur2 = rCur.total;
      const alt2 = rAlt.total;
      const altCheaper = alt2 < cur2 - 500;

      const lvlLabel = levelLabel(rCur);
      const lvlClass = rCur.level === "red" ? "p-red" : (rCur.level === "yellow" ? "p-yellow" : "p-green");
      const h0 = guide.highlights && guide.highlights[0];
      // 判斷句用這段連假的實際房價貴多少（rCur.avgPrice），不用整月平均，避免跟同頁大數字打架
      const curLeave = leaveDays(hack.start, hack.end);
      const altLeave = leaveDays(fmtD(altStart), fmtD(altEnd));
      const leaveDiff = altLeave - curLeave;
      const leaveDiffText = leaveDiff > 0
        ? `代價是要多請 ${leaveDiff} 天假（連假這段${curLeave === 0 ? "不用請假" : `要請 ${curLeave} 天`}，改過去要請 ${altLeave} 天）`
        : (leaveDiff < 0 ? `而且還少請 ${-leaveDiff} 天假` : `請假天數一樣（${altLeave === 0 ? "都不用請" : `都要請 ${altLeave} 天`}）`);
      const altLocalHits = rAlt.allHits.filter(h => h.country !== "TW");
      const altHitText = altLocalHits.length
        ? `提醒一下，替代日會撞上${altLocalHits.map(h => h.name).join("、")}，人會變多。`
        : `替代日沒撞上當地連假。`;
      const monthDiff = rCur.avgPrice - basePrice;
      const vsMonth = monthDiff >= 0.4
        ? `整個 ${pmIdx + 1} 月平均${multPlain(basePrice)}，連假這幾天比整月平均貴很多`
        : (monthDiff >= 0.2
          ? `整個 ${pmIdx + 1} 月平均${multPlain(basePrice)}，連假這幾天比整月平均貴不少`
          : (monthDiff > 0.05
            ? `整個 ${pmIdx + 1} 月平均${multPlain(basePrice)}，連假這幾天比整月平均再貴一點`
            : (monthDiff < -0.05
              ? `整個 ${pmIdx + 1} 月平均${multPlain(basePrice)}，連假這幾天反而比整月平均便宜一點`
              : `跟整個 ${pmIdx + 1} 月平均${multPlain(basePrice)}差不多`)));
      const citySentence = `這段連假去${city.name}，${priceWord(rCur.avgPrice, city)}；${vsMonth}；氣溫 ${low}–${high}°C，${wear}。這段${curLeave === 0 ? "不用請假" : `要請 ${curLeave} 天假`}。`;
      const altSentence = altCheaper
        ? `如果日期能挪，我會改到 ${mdShort(fmtD(altStart))}–${mdShort(fmtD(altEnd))}（同樣 ${days} 天），那段住宿${multPlain(altPrice)}，兩人（住 1 間房）機票加住宿大概能省 ${fmtTWD2(cur2 - alt2)}，${leaveDiffText}。${altHitText}同樣的${city.name}，只是換幾天出發。`
        : `前後兩個月我也比過了，挪過去省不到多少（最便宜那段 ${mdShort(fmtD(altStart))}–${mdShort(fmtD(altEnd))} 要請 ${altLeave} 天假）。別換了，照原日期去，記得提早訂房。`;
      const verdict = `${HOLIDAY_CORE[hp.slug]}${HOLIDAY_COUNTRY[hp.slug][country]}${citySentence}${h0 ? `這個月我最想追的是「${h0[0]}」——${h0[1]}。` : ""}${altSentence}`;
      if (verdictParas.has(verdict)) dupParas.push(`${hp.slug}-${cityId}`);
      verdictParas.add(verdict);

      const pageSlug = `${hp.slug}-${cityId}`;
      const pageUrl = `${SITE_URL}/holidays/${pageSlug}/`;
      const isGwJp = hp.slug === "labor-day" && country === "JP";
      const pageTitle = isGwJp
        ? `2027 勞動節撞日本黃金週，去${city.name}好嗎？房價貴多少與最佳替代日｜FunGo365`
        : `2027 ${hp.name}去${city.name}好嗎？撞期、房價貴多少與最佳替代日｜FunGo365`;
      const pageDesc = isGwJp
        ? `2027 年勞動節連假（${mdShort(hack.start)}–${mdShort(hack.end)}）正撞日本黃金週（4/29–5/5），去${city.name}住宿平常價錢的 ${multPlain(rCur.avgPrice)}，兩人 ${days} 天機票加住宿約 ${fmtTWD2(cur2)}（住 1 間房）。還有撞期對照、5/6 之後便宜的那段時間、3 天怎麼玩。`
        : `2027 年${hp.name}連假（${mdShort(hack.start)}–${mdShort(hack.end)}）去${city.name}會撞當地連假嗎？這段連假${city.name}住宿${multPlain(rCur.avgPrice)}（整個 ${pmIdx + 1} 月平均${multPlain(basePrice)}），兩人 ${days} 天機票加住宿約 ${fmtTWD2(cur2)}。還有會不會撞上當地連假、改哪幾天更便宜、3 天怎麼玩。`;

      const monthRows = [];
      for (let m = pmIdx; m <= emIdx; m++) {
        const [l2, h2, r2, p2, w2] = city.m[m];
        monthRows.push(`<tr><td><strong>${m + 1} 月</strong></td><td>${multPlain(p2)}，一晚約 ${(Math.round(city.baseNight * p2 / 10) * 10).toLocaleString("en-US")} 元</td><td>${l2}–${h2}°C</td><td>${r2}%</td><td>${w2}</td></tr>`);
      }
      const collisionBlock = collisions.length
        ? `<table><thead><tr><th>會撞上的當地連假</th><th>日期</th><th>要注意什麼</th></tr></thead><tbody>
          ${collisions.map(c => `<tr><td><strong>${c.name}</strong></td><td style="font-family:'DM Mono',monospace;">${mdShort(fmtD(c.hs))}–${mdShort(fmtD(c.he))}</td><td><span class="pill ${c.lvl === "red" ? "p-red" : "p-yellow"}">${c.lvl === "red" ? "人多又貴" : "比平常貴一點"}</span> ${c.tag}</td></tr>`).join("")}
          </tbody></table>`
        : `<p style="color:var(--ink-72);font-size:0.9rem;">好消息：這段時間沒撞上${countryLabel[country]}大連假，當地人潮跟平常週末差不多。貴不貴，就看這個季節房價高不高。</p>`;

      const otherCityLinks = Object.entries(CITIES).filter(([id]) => id !== cityId)
        .map(([id, c]) => `<a class="link" href="/holidays/${hp.slug}-${id}/">${c.name}</a>`).join(" · ");
      const otherHolLinks = HOLIDAY_PAGES.filter((_, j) => j !== hi)
        .map(h2 => `<a class="link" href="/holidays/${h2.slug}-${cityId}/">${h2.name}</a>`).join(" · ");
      const monthLinks = [];
      for (let m = pmIdx; m <= emIdx; m++) monthLinks.push(`<a class="link" href="/${cityId}-${MONTH_SLUGS[m]}/">${city.name}${m + 1}月月曆</a>`);
      const pageFaq = {
        "@context": "https://schema.org",
        "@type": "FAQPage",
        "mainEntity": [
          { "@type": "Question", name: `2027 年${hp.name}連假去${city.name}會撞當地連假嗎？`, acceptedAnswer: { "@type": "Answer", text: collisions.length ? `會撞上${collisions.map(c => c.name).join("、")}，${collisions[0].lvl === "red" ? "人會很多、房價也高，能錯開就錯開，不然就提早訂房。" : "會比平常貴一點，提早訂房就好。"}` : `不會撞上${countryLabel[country]}大連假，人潮跟平常週末差不多。` } },
          { "@type": "Question", name: `${city.name} ${pmIdx + 1} 月住宿比平常貴多少？`, acceptedAnswer: { "@type": "Answer", text: `${city.name} ${pmIdx + 1} 月住宿${multPlain(basePrice)}，一晚約 ${(Math.round(city.baseNight * basePrice / 10) * 10).toLocaleString("en-US")} 元（2 人 1 房），氣溫 ${low}–${high}°C，下雨機率約 ${rainPct}%。` } },
          { "@type": "Question", name: `2027 ${hp.name}去${city.name}會不會很貴？`, acceptedAnswer: { "@type": "Answer", text: `${hp.name}連假（${mdShort(hack.start)}–${mdShort(hack.end)}）${city.name}住宿${multPlain(rCur.avgPrice)}，一晚約 ${(Math.round(city.baseNight * rCur.avgPrice / 10) * 10).toLocaleString("en-US")} 元（${lvlLabel}），兩人 ${days} 天機票加住宿約 ${fmtTWD2(cur2)}。${altCheaper ? `改到 ${altIdx + 1} 月，大概能省 ${fmtTWD2(cur2 - alt2)}。` : "這段時間本來就是前後兩個月裡最便宜的。"}` } },
          { "@type": "Question", name: `${hp.name}去${city.name}，改哪幾天去最划算？`, acceptedAnswer: { "@type": "Answer", text: altCheaper ? `改到 ${altIdx + 1} 月（${mdShort(fmtD(altStart))}–${mdShort(fmtD(altEnd))}），住宿${multPlain(altPrice)}，兩人同樣 ${days} 天，機票加住宿大概能省 ${fmtTWD2(cur2 - alt2)}，${leaveDiffText}。${altHitText}` : `前後兩個月比過了，挪過去省不到多少，就照原日期去，記得提早訂房。` } }
        ]
      };
      const pageBreadcrumb = {
        "@context": "https://schema.org",
        "@type": "BreadcrumbList",
        "itemListElement": [
          { "@type": "ListItem", position: 1, name: "首頁", item: `${SITE_URL}/` },
          { "@type": "ListItem", position: 2, name: "2027 台日韓連假總表", item: `${SITE_URL}/2027-holidays/` },
          { "@type": "ListItem", position: 3, name: `${hp.name}${city.name}`, item: pageUrl }
        ]
      };

      const holHtml = `<!DOCTYPE html>
<html lang="zh-Hant-TW">
<head>
  <meta charset="UTF-8" />
  <meta name="google-site-verification" content="uzIEgHhX5gjLepmAdURqjD2dY5Izp80ZyjIs9dw4qco" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <link rel="icon" href="/favicon.ico" sizes="16x16 32x32 48x48" />
  <link rel="icon" href="/favicon.svg" type="image/svg+xml" />
  <link rel="icon" href="/favicon-16x16.png" type="image/png" sizes="16x16" />
  <link rel="icon" href="/favicon-32x32.png" type="image/png" sizes="32x32" />
  <link rel="icon" href="/favicon-48x48.png" type="image/png" sizes="48x48" />
  <link rel="icon" href="/favicon-96x96.png" type="image/png" sizes="96x96" />
  <link rel="icon" href="/icon-192.png" type="image/png" sizes="192x192" />
  <link rel="icon" href="/icon-512.png" type="image/png" sizes="512x512" />
  <link rel="apple-touch-icon" href="/apple-touch-icon.png" sizes="180x180" />
  <link rel="manifest" href="/site.webmanifest" />
  <meta name="theme-color" content="#1A1A18" />
  <title>${pageTitle}</title>
  <meta name="description" content="${pageDesc}" />
  <link rel="canonical" href="${pageUrl}" />
  <meta property="og:type" content="article" />
  <meta property="og:title" content="${pageTitle}" />
  <meta property="og:description" content="${pageDesc}" />
  <meta property="og:url" content="${pageUrl}" />
  <meta property="og:image" content="${SITE_URL}/assets/og-${cityId}.jpg" />
  <meta property="og:image:width" content="1200" />
  <meta property="og:image:height" content="630" />
  <meta property="og:image:alt" content="${city.name}城市實景與 FunGo365 日韓旅期指數" />
  <meta name="twitter:card" content="summary_large_image" />
  <script type="application/ld+json">${JSON.stringify(pageFaq)}</script>
  <script type="application/ld+json">${JSON.stringify(pageBreadcrumb)}</script>
  <script async src="https://www.googletagmanager.com/gtag/js?id=G-YHX7DJHBJK"></script>
  <script>window.dataLayer=window.dataLayer||[];function gtag(){dataLayer.push(arguments);}gtag('js',new Date());gtag('config','G-YHX7DJHBJK');</script>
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
    :root { --paper:#F5F2EB; --surface:#FDFCF9; --ink:#1A1A18; --ink-72:rgba(26,26,24,0.72); --ink-48:rgba(26,26,24,0.62); --ink-14:rgba(26,26,24,0.14); --opt-bg:#E5EFE8; --opt-ink:#1D5233; --std-bg:#F6EFE0; --std-ink:#7D5410; --peak-bg:#F6E3DF; --peak-ink:#9E382A; }
    * { box-sizing:border-box; }
    body { margin:0; background:var(--paper); color:var(--ink); font-family:'Noto Sans TC',sans-serif; font-size:16px; line-height:1.7; letter-spacing:0.03em; }
    .wrap { max-width:960px; margin:0 auto; padding:0 16px; }
    @media (min-width:768px) { .wrap { padding:0 36px; } }
    .crumb { padding:24px 0 12px; font-size:0.8rem; color:var(--ink-48); }
    .crumb a { color:var(--ink-72); text-decoration:underline; text-underline-offset:4px; }
    .hero { padding:12px 0 32px; border-bottom:1px solid var(--ink-14); }
    .eyebrow { font-family:'DM Mono',monospace; font-size:0.72rem; letter-spacing:0.18em; color:var(--ink-48); margin-bottom:8px; }
    h1 { font-family:'Noto Serif TC',serif; font-size:clamp(1.65rem,4vw,2.2rem); margin:0 0 12px; line-height:1.35; letter-spacing:0.04em; }
    .hero-sub { color:var(--ink-72); font-size:0.94rem; margin:0 0 22px; max-width:680px; }
    .focus-row { display:flex; flex-wrap:wrap; align-items:baseline; gap:12px 32px; margin-bottom:22px; }
    .focus-num { font-family:'DM Mono',monospace; font-size:clamp(2.6rem,7vw,3.4rem); font-weight:500; line-height:1.05; }
    .focus-meta { font-size:0.88rem; color:var(--ink-72); }
    .cta-btn { display:inline-flex; align-items:center; min-height:44px; padding:0 22px; background:var(--ink); color:var(--surface); text-decoration:none; border-radius:4px; font-size:0.88rem; letter-spacing:0.06em; }
    .sec { padding:32px 0 8px; border-bottom:1px solid var(--ink-14); }
    .rate-def { font-size:0.9rem; color:var(--ink-72); margin:0 0 4px; }
    .rate-legend { font-size:0.82rem; color:var(--ink-48); margin:0 0 12px; }
    .rate-legend .dot { display:inline-block; width:9px; height:9px; border-radius:50%; margin:0 4px 0 10px; vertical-align:baseline; }
    .rate-legend .dot:first-child { margin-left:0; }
    .rate-table-wrap { overflow-x:auto; -webkit-overflow-scrolling:touch; margin:0 0 8px; }
    .rate-table { border-collapse:collapse; width:100%; min-width:600px; font-size:14px; }
    .rate-table th, .rate-table td { padding:8px 6px; text-align:center; border-bottom:1px solid var(--ink-14); font-variant-numeric:tabular-nums; }
    .rate-table thead th { font-weight:500; color:var(--ink-48); border-top:1px solid var(--ink-14); }
    .rate-table th.city { text-align:left; font-weight:700; white-space:nowrap; position:sticky; left:0; background:var(--paper); padding-right:14px; }
    .rate-table td.low { background:var(--opt-bg); color:var(--opt-ink); font-weight:700; }
    .rate-table td.high { background:var(--peak-bg); color:var(--peak-ink); font-weight:700; }
    h2 { font-family:'Noto Serif TC',serif; font-size:1.2rem; margin:0 0 16px; letter-spacing:0.05em; }
    p { margin:0 0 14px; font-size:0.92rem; }
    table { width:100%; border-collapse:collapse; text-align:left; font-size:0.88rem; margin-bottom:24px; }
    th { font-weight:500; font-size:0.76rem; color:var(--ink-48); padding:0 12px 12px 0; border-bottom:1px solid var(--ink-14); }
    td { padding:14px 12px 14px 0; border-bottom:1px solid var(--ink-14); vertical-align:middle; }
    @media (max-width:640px) {
      table, tbody, tr, td { display:block; width:100%; }
      thead { display:none; }
      tr { padding:14px 0 12px; border-bottom:1px solid var(--ink-14); }
      td { border:none; padding:2px 0; }
      td .link { display:inline-flex; align-items:center; min-height:44px; }
    }
    .pill { display:inline-block; padding:3px 10px; border-radius:999px; font-size:0.74rem; font-weight:500; }
    .p-green { background:var(--opt-bg); color:var(--opt-ink); }
    .p-yellow { background:var(--std-bg); color:var(--std-ink); }
    .p-red { background:var(--peak-bg); color:var(--peak-ink); }
    .link { color:var(--ink); text-decoration:underline; text-underline-offset:4px; overflow-wrap:anywhere; }
    .faq-item { padding:14px 0; border-bottom:1px solid var(--ink-14); }
    .faq-item:last-child { border-bottom:none; }
    .faq-q { font-weight:700; font-size:0.95rem; margin:0 0 6px; }
    .faq-a { margin:0; font-size:0.88rem; color:var(--ink-72); }
    .footer { padding:28px 0 44px; font-size:0.78rem; color:var(--ink-48); line-height:1.9; }
${TOP_NAV_CSS}
  </style>
</head>
<body>
  <a class="skip-link" href="#main">跳到主要內容</a>
  <div class="wrap">
    ${siteTopNav("holidays")}
    <main id="main" tabindex="-1">
    <nav class="crumb" aria-label="麵包屑導覽">
      <a href="/">首頁</a> / <a href="/2027-holidays/">2027 台日韓連假總表</a> / <span>${hp.name} × ${city.name}</span>
    </nav>

    <header class="hero">
      <h1>2027 ${hp.name}去${city.name}好嗎？</h1>
      <p class="hero-sub">${hack.label}（${mdShort(hack.start)}–${mdShort(hack.end)}，${days} 天）去${countryLabel[country]}${city.name}划不划算。</p>
      <div class="focus-row">
        <div class="focus-num">${(Math.round(city.baseNight * rCur.avgPrice / 10) * 10).toLocaleString("en-US")}元</div>
        <div class="focus-meta"><span class="pill ${lvlClass}">${lvlLabel}</span>　這段時間住宿${multPlain(rCur.avgPrice)}，一晚約 ${(Math.round(city.baseNight * rCur.avgPrice / 10) * 10).toLocaleString("en-US")} 元（2 人 1 房）｜兩人 ${days} 天機票加住宿約 ${fmtTWD2(cur2)}｜${curLeave === 0 ? "不用請假" : `要請 ${curLeave} 天假`}</div>
      </div>
      <div style="display:flex;flex-wrap:wrap;gap:10px;">
        <a href="/?city=${cityId}&start=${hack.start}&end=${hack.end}" class="cta-btn">在月曆上看這組日期 →</a>
        <a href="/?city=${cityId}&start=${hack.start}&end=${hack.end}&save=1" class="cta-btn" style="background:transparent;color:var(--ink);border:1px solid var(--ink);">把這組日期存進我的清單</a>
      </div>
    </header>

    <section class="sec" aria-label="旅人判斷">
      <h2>一、我會怎麼選</h2>
      <p>${verdict}</p>
      <p><a class="link" href="/?city=${cityId}&start=${fmtD(altStart)}&end=${fmtD(altEnd)}" style="display:inline-flex;align-items:center;min-height:44px;">在月曆上看替代日 ${mdShort(fmtD(altStart))}–${mdShort(fmtD(altEnd))}（要請 ${altLeave} 天假）→</a></p>
      ${CHART_PAGES.has(pageSlug) && altCheaper ? barChart(`連假去 vs 換幾天去，差多少`, [
        { label: `${hp.name}連假 ${mdShort(hack.start)}–${mdShort(hack.end)}`, value: cur2, text: fmtTWD2(cur2), tone: "peak" },
        { label: `換到 ${mdShort(fmtD(altStart))}–${mdShort(fmtD(altEnd))}`, value: alt2, text: fmtTWD2(alt2), tone: "opt" }
      ], `兩個人 ${days} 天，來回機票加住宿的估算。連假這段住宿${multPlain(rCur.avgPrice)}，換過去那段${multPlain(altPrice)}。`) : ""}
    </section>

    <section class="sec" aria-label="會不會撞上當地連假">
      <h2>二、會不會撞上當地連假？</h2>
      ${collisionBlock}
    </section>

    <section class="sec" aria-label="房價與氣候">
      <h2>三、${city.name}房價和天氣</h2>
      <table>
        <thead><tr><th>月份</th><th>住宿（比平常貴多少）</th><th>氣溫</th><th>下雨機率</th><th>衣服怎麼帶</th></tr></thead>
        <tbody>${monthRows.join("")}</tbody>
      </table>
      <p style="color:var(--ink-72);">這個月限定的：${bonus || "看你選哪個月"}${guide.note ? `　${guide.note}` : ""}</p>
    </section>

    <section class="sec" aria-label="機票加住宿預算">
      <h2>四、機票加住宿，大概要抓多少（我們估的）</h2>
      <p>${hp.name}連假（${mdShort(hack.start)}–${mdShort(hack.end)}，${days} 天，${curLeave === 0 ? "不用請假" : `要請 ${curLeave} 天假`}）：平均每人約 NT$ ${(cur2 / 2).toLocaleString("en-US")}，兩個人去約 ${fmtTWD2(cur2)}（機票每人一張、住宿 ${rCur.nights} 晚 1 間房）。${altCheaper ? `改到 <a class="link" href="/?city=${cityId}&start=${fmtD(altStart)}&end=${fmtD(altEnd)}">${altIdx + 1} 月（${mdShort(fmtD(altStart))}–${mdShort(fmtD(altEnd))}）</a>兩人約 ${fmtTWD2(alt2)}，能省 ${fmtTWD2(cur2 - alt2)}，${leaveDiffText}。${altHitText}` : `前後兩個月最便宜的那段時間（${mdShort(fmtD(altStart))}–${mdShort(fmtD(altEnd))}，要請 ${altLeave} 天假），兩個人也要 ${fmtTWD2(alt2)}，省不到多少。`}</p>
      <p style="color:var(--ink-48);font-size:0.82rem;">這是我們估的數字，抓個大概就好。真的要訂的時候，價錢以平台當下顯示的為準。</p>
    </section>

    <section class="sec" aria-label="3 日行程">
      <h2>五、3 天這樣玩</h2>
      <ul style="margin:0 0 24px;padding-left:20px;font-size:0.92rem;">
        ${guide.itinerary.map(([d, v]) => `<li style="margin-bottom:8px;"><strong>${d}</strong>：${v}</li>`).join("")}
      </ul>
      <p style="color:var(--ink-72);">值得去的地方：${guide.spots.map(([k, v]) => `<strong>${k}</strong>（${v}）`).join("；")}。</p>
    </section>

    ${affiliateTextStrip(cityId, "holiday", { start: hack.start, end: hack.end })}

    <section class="sec" aria-label="常見問題">
      <h2>常見問題</h2>
      ${pageFaq.mainEntity.map(q => `
      <div class="faq-item">
        <p class="faq-q">${q.name}</p>
        <p class="faq-a">${q.acceptedAnswer.text}</p>
      </div>`).join("")}
    </section>

    </main>
    <footer class="footer">
      <div><strong>同一個連假，其他城市：</strong>${otherCityLinks}</div>
      <div><strong>其他連假去${city.name}：</strong>${otherHolLinks}</div>
      <div><a class="link" href="/?city=${cityId}&start=${hack.start}&end=${hack.end}&save=1">把這組日期存進我的清單</a> · ${monthLinks.join(" · ")} · <a class="link" href="/${cityId}/">${city.name}全年怎麼挑</a> · <a class="link" href="/2027-holidays/">2027 台日韓連假總表</a> · <a class="link" href="/">回 FunGo365 首頁</a></div>
      ${FOOTER_CONTACT}
    </footer>
  </div>
  <!-- Affiliates.One 聯盟網頻道驗證（2026-12-07） -->
  <script>var ConverlyCustomData = {channelId: null};</script>
  <script async defer src="https://cdn.adotone.com/production/adlinks/4ea56ffe4bad67dafd901913775122aea1146c6fa54272db72d29a95b0e9190f.js"></script>
</body>
</html>
`;

      const holDir = path.resolve("holidays", pageSlug);
      fs.mkdirSync(holDir, { recursive: true });
      fs.writeFileSync(path.join(holDir, "index.html"), holHtml, "utf8");
      urls.push(pageUrl);
      holPageCount++;
    }
  });
  if (dupParas.length) {
    throw new Error(`HOLIDAY_VERDICT_DUP: 判斷段落重複 ${dupParas.join(", ")}，拒絕產出薄內容頁`);
  }
  if (holPageCount !== 56) {
    throw new Error(`HOLIDAY_PAGE_COUNT: 預期 56 頁，實際 ${holPageCount} 頁`);
  }
  console.log(`HOLIDAY_PAGES_OK: ${holPageCount} pages, ${verdictParas.size} unique verdicts`);
}

// ============================================================================
// 2E. GENERATE /about/ + /privacy/ (信任頁：站是什麼、房價怎麼算、隱私與分潤揭露)
// ============================================================================
const STATIC_PAGES = [
  {
    slug: "about",
    title: "關於 FunGo365｜2027 日韓旅期指數",
    desc: "FunGo365 是什麼、房價怎麼看、預算怎麼估、專欄怎麼寫。2027 日韓 8 個城市、12 個月的月曆，先看哪幾天會撞上當地連假、哪幾天房價最貴，再決定哪天出發。",
    eyebrow: "FUNGO365 · ABOUT",
    h1: "關於 FunGo365",
    sections: [
      ["這站是做什麼的", [
        "FunGo365 幫你挑 2027 年去日韓的好日子。台灣人去日本、韓國自由行，最怕兩件事：撞到當地連假，人擠人又排隊；房價被旺季抬上去，同樣的房間貴一倍。",
        "我們把東京、大阪、京都、福岡、北海道、沖繩、首爾、釜山 8 個城市、2027 年 12 個月攤開成月曆：哪幾天台灣放假、哪幾天當地也放假（兩邊撞在一起，人擠人又貴）、房價大概比平常貴多少、機票加住宿要抓多少錢。先看完月曆，再決定哪天出發，順序不要反過來。"
      ]],
      ["房價怎麼看？預算怎麼估？", [
        "平常價就是不旺不淡時候的房價，貴一成、貴一半、貴一倍，都是跟平常價比。碰上當地連假、櫻花季、滑雪季，房價就往上調。它是拿來比「哪段時間去比較不痛」的，不是旅行社報價，也不是你現在打開訂房網站看到的即時價錢。",
        "機票加住宿的預算也一樣，是抓個大概，讓你先編預算、比方案。真的要訂之前，價錢以平台當下顯示的為準——看到比我們估的便宜，就下手，不用等。",
        "算法講清楚：每個城市先定一個平常價錢。機票平常價錢：東京 11,500、大阪 10,500、京都 10,500、福岡 9,500、北海道 14,500、沖繩 7,200、首爾 8,500、釜山 7,500（來回、每人）。住宿平常價錢（一間房一晚）：東京 2,400、大阪 2,100、京都 2,300、福岡 1,900、北海道 2,400、沖繩 2,000、首爾 1,800、釜山 1,600。",
        "住宿總價＝一晚平常價錢 × 這段住的每一晚平均貴多少 × 住幾晚 × 幾間房。2 人住 1 房、4 人住 2 房；退房那天沒住，不算進去；只去一天當日來回，住宿就是 0 元。機票每人一張，撞上台灣連假會貴一點；台灣放假不會讓海外飯店漲價，所以房價只看當地連假和季節。",
        "完整定義、每天房價怎麼加、請假怎麼算，寫在<a class=\"link\" href=\"/methodology/\">房價怎麼算</a>那頁，數字跟月曆用的是同一套。"
      ]],
      ["專欄怎麼寫", [
        "旅人專欄用旅人的眼睛寫日韓：吃到的、看到的、踩過的雷，每篇都附上月曆數字，幫你判斷那個時間去划不划算。",
        "站上的城市圖是插畫，不是實拍照，我們會標清楚，不拿示意圖假裝去過。"
      ]],
      ["聯絡我們", [
        "有問題、發現數據怪怪的、想許願新城市，寫信到 <a class=\"link\" href=\"mailto:mumu9988@muse.ai\">mumu9988@muse.ai</a>，我們看到會回。"
      ]]
    ]
  },
  {
    slug: "methodology",
    title: "房價貴多少怎麼算｜FunGo365 方法與限制",
    desc: "FunGo365 住宿倍率的定義：1.00 是平常價錢。每天倍率、區間平均、機票與住宿估算、房數模型（2 人 1 房、4 人 2 房）、退房日不計、請假算法、資料來源與限制，一頁講清。",
    eyebrow: "FUNGO365 · METHODOLOGY",
    h1: "房價貴多少，怎麼算",
    sections: [
      ["先講結論", [
        "先講白話：平常價就是不旺不淡時的房價，貴一成、貴一半、貴一倍，都是跟平常價比。站上內部用一個倍率數字算（1.00 是平常價錢（不旺不淡的平季），1.10 貴約一成，1.40 貴四成，2.00 是貴一倍，0.90 是比平常便宜約一成）。",
        "它是模型試算，用來比「哪段時間去比較不痛」，不是即時報價，也不是旅行社或訂房網站現在的售價。真的要訂，以平台當下顯示的價錢為準。"
      ]],
      ["每天的倍率怎麼來", [
        "每個城市、每個月先有一個整月平均倍率（例如某城 1 月 0.9、櫻花季的月份 1.8）。這是我們依季節旺淡、當地活動與歷年房價走勢整理的估計值，不是官方統計，也不是即時抓訂房網站的價錢。",
        "再看你選的那一天：週五、週六入住加 0.2（週末本來就比較貴）；撞上當地連假或大型活動，再依強度往上加；一天的倍率最高算到 3.4。台灣放假不會讓海外飯店漲價，所以台灣連假不進房價倍率，只影響機票估算。",
        "你選一段日期時，站上顯示的是「住的那幾晚」的平均倍率：退房那天沒住，不算進去。只去一天當日來回，住宿算 0 元。"
      ]],
      ["機票加住宿怎麼估", [
        `每個城市先定平常價錢。機票（台北出發來回、每人）：${Object.values(CITIES).map(c => `${c.name} ${c.baseFlight.toLocaleString("en-US")}`).join("、")} 元。住宿（一間房一晚）：${Object.values(CITIES).map(c => `${c.name} ${c.baseNight.toLocaleString("en-US")}`).join("、")} 元。`,
        "住宿估算＝一晚平常價錢 × 這段平均倍率 × 住幾晚 × 幾間房，四捨五入到百元。房數照人數算：2 人 1 房、4 人 2 房（1 人也是 1 房）。",
        "機票估算＝平常價錢 ×（1＋（平均倍率−1）×0.45），撞上台灣連假再加 0.35，最高算到平常價錢的 2.2 倍，四捨五入到百元。白話講：當地越旺、台灣又放假，機票越貴，但不會跟房價一樣翻倍。"
      ]],
      ["請假怎麼算", [
        "請假天數＝你選的日期裡，週一到週五、又不是台灣國定假日的天數。週六日和台灣假日（元旦、春節、228、清明、勞動節、端午、中秋、雙十、行憲紀念日等，照 2027 年台灣官方行事曆）不用請假。",
        "這是一般上班族的算法。你的公司排班、補班或特休規則不同，請假天數會不一樣，以你公司的規定為準。"
      ]],
      ["資料來源", [
        "台灣、日本、韓國 2027 年連假與國定假日，照三地官方行事曆核對；日本黃金週、韓國秋夕這類大型連假另外標出強度。",
        "各城市每月氣溫與下雨機率是季節常態的整理值（大概這個月通常多冷、多常下雨），不是天氣預報，出發前請再看即時預報。",
        "每月倍率與平常價錢是我們的模型估計，會隨季節與活動調整；調整時月曆、專欄與這頁用同一套數字，不會各說各話。"
      ]],
      ["限制，先說清楚", [
        "倍率比的是「時間」，不是「飯店」。同一段日期，便宜旅館和五星飯店價差很大，倍率只告訴你這段時間整體貴不貴。",
        "熱門活動（演唱會、展覽、球賽）可能讓某幾天突然變貴，模型不一定抓得到；訂房前看到價錢跟估算差很多，以平台價錢為準。",
        "目前只做 2027 年、8 個城市（東京、大阪、京都、福岡、北海道、沖繩、首爾、釜山），機票以台北出發估算。其他年份、城市與出發地不在範圍內。",
        "站上有分潤連結（訂房、機票、門票、eSIM），你點了購買我們可能拿到佣金，你的價錢不會變貴；分潤不影響倍率和排序。"
      ]]
    ],
    faq: [
      ["住宿倍率 1.00 是什麼意思？", "1.00 是平常價錢，也就是不旺不淡的平季房價。1.10 是貴約一成，2.00 是兩倍，0.90 是便宜約一成。"],
      ["倍率是即時房價嗎？", "不是。它是模型試算，用來比較哪段時間去比較便宜。真的訂房時，以訂房平台當下顯示的價錢為準。"],
      ["為什麼退房那天不算倍率？", "因為退房那天沒有住。站上平均的是你實際住的那幾晚；只去一天當日來回，住宿估算就是 0 元。"],
      ["2 個人和 4 個人，住宿怎麼算？", "照房間算：2 人 1 房、4 人 2 房。住宿估算＝一晚平常價錢 × 平均倍率 × 晚數 × 房數。"]
    ]
  },
  {
    slug: "privacy",
    title: "隱私政策｜FunGo365",
    desc: "我們怎麼用流量統計、分潤連結是怎麼回事、你的清單存在哪裡。這站不用註冊，我們也不收集姓名電話。",
    eyebrow: "FUNGO365 · PRIVACY",
    h1: "隱私政策",
    sections: [
      ["流量統計", [
        "我們用 Google Analytics 4 看有多少人來、大家都在查哪個城市哪個月，下一篇文章就知道該寫什麼。它會在你的瀏覽器放一個 cookie（小檔案）來認訪客。不想被統計，把 cookie 擋掉或用無痕模式就好，網站照樣能用。"
      ]],
      ["分潤連結", [
        "站上有 Agoda 訂房、Aviasales 機票、Klook、KKday、TOCOO 租車、eSIM 這些分潤連結。你點了買門票、行程或租車，我們可能拿到一點佣金。你的價錢不會變貴，這筆錢是平台從行銷預算出的。點不點、買不買都看你，我們只是把比價的入口放在那裡，方便你用。"
      ]],
      ["我的清單存在哪裡", [
        "首頁「我的清單」就存在你自己的瀏覽器裡（localStorage，一個瀏覽器的小儲物格），不會上傳到任何伺服器。換手機、換電腦，或清掉瀏覽器資料，清單就不見了。我們本來就沒地方存你的資料，也不想存。"
      ]],
      ["我們不收集什麼", [
        "這站不用註冊，不收集姓名、電話、身分證字號。你寫信給我們時，信箱只用來回信，不會拿去做別的。"
      ]],
      ["聯絡我們", [
        "對隱私或分潤有問題，寫信到 <a class=\"link\" href=\"mailto:mumu9988@muse.ai\">mumu9988@muse.ai</a>。"
      ]]
    ]
  }
];
for (const p of STATIC_PAGES) {
  const pageUrl = `${SITE_URL}/${p.slug}/`;
  const pageSchema = `<script type="application/ld+json">${JSON.stringify({
    "@context": "https://schema.org", "@type": "WebPage",
    "name": p.title, "description": p.desc, "url": pageUrl, "inLanguage": "zh-Hant-TW",
    "isPartOf": { "@type": "WebSite", "@id": `${SITE_URL}/#website`, "name": "FunGo365", "url": SITE_URL },
    "publisher": { "@type": "Organization", "@id": `${SITE_URL}/#organization`, "name": "FunGo365", "url": SITE_URL }
  })}</script>${p.faq ? `
  <script type="application/ld+json">${JSON.stringify({
    "@context": "https://schema.org", "@type": "FAQPage",
    "mainEntity": p.faq.map(([q, ans]) => ({ "@type": "Question", "name": q, "acceptedAnswer": { "@type": "Answer", "text": ans } }))
  })}</script>` : ""}
  <script type="application/ld+json">${JSON.stringify({
    "@context": "https://schema.org", "@type": "BreadcrumbList",
    "itemListElement": [
      { "@type": "ListItem", "position": 1, "name": "首頁", "item": `${SITE_URL}/` },
      { "@type": "ListItem", "position": 2, "name": p.h1, "item": pageUrl }
    ]
  })}</script>`;
  const html = columnHead(p.title, p.desc, pageUrl, pageSchema, `${SITE_URL}/og-cover.png`, "website") + `
<body>
  <a class="skip-link" href="#main">跳到主要內容</a>
  <div class="wrap">
    ${siteTopNav("")}
    <main id="main" tabindex="-1">
    <nav class="crumb" aria-label="麵包屑導覽">
      <a href="/">首頁</a> / <span>${p.h1}</span>
    </nav>
    <header style="padding:12px 0 8px;">
      <h1>${p.h1}</h1>
    </header>
    <article style="font-size:1rem;max-width:720px;">
      ${p.sections.map(([h, paras]) => `<section class="sec" aria-label="${h}">
        <h2>${h}</h2>
        ${paras.map(t => `<p style="margin:0 0 16px;">${t}</p>`).join("\n        ")}
      </section>`).join("\n      ")}
      ${p.faq ? `<section class="sec" aria-label="常見問題">
        <h2>大家最常問的</h2>
        ${p.faq.map(([q, ans]) => `<div class="faq-item"><p class="faq-q">${q}</p><p class="faq-a">${ans}</p></div>`).join("\n        ")}
      </section>` : ""}
    </article>
    </main>
    <footer class="footer">
      <div><a class="link" href="/column/">旅人專欄</a> · <a class="link" href="/2027-holidays/">2027 台日韓連假總表</a> · <a class="link" href="/">回 FunGo365 首頁</a></div>
      ${FOOTER_CONTACT}
    </footer>
  </div>
  <!-- Affiliates.One 聯盟網頻道驗證（2026-12-07） -->
  <script>var ConverlyCustomData = {channelId: null};</script>
  <script async defer src="https://cdn.adotone.com/production/adlinks/4ea56ffe4bad67dafd901913775122aea1146c6fa54272db72d29a95b0e9190f.js"></script>
</body>
</html>
`;
  const outDir = path.resolve(p.slug);
  fs.mkdirSync(outDir, { recursive: true });
  fs.writeFileSync(path.join(outDir, "index.html"), html, "utf8");
  urls.push(pageUrl);
}

// ============================================================================
// 3. GENERATE SITEMAP.XML & ROBOTS.TXT
// ============================================================================
const today = new Date().toISOString().slice(0, 10);
const sitemap = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urls.map(u => `  <url>
    <loc>${u}</loc>
    <lastmod>${today}</lastmod>
  </url>`).join("\n")}
</urlset>
`;
fs.writeFileSync(path.resolve("sitemap.xml"), sitemap, "utf8");

const robots = `User-agent: *
Allow: /

Sitemap: ${SITE_URL}/sitemap.xml
`;
fs.writeFileSync(path.resolve("robots.txt"), robots, "utf8");


// llms.txt：給 AI 搜尋/摘要工具的站點說明，誠實寫範圍與限制，不誇大。
const llmsTxt = `# FunGo365｜日韓旅期指數

> 幫台灣旅客挑 2027 年去日本、韓國的好日子：8 個城市（東京、大阪、京都、福岡、北海道、沖繩、首爾、釜山）× 12 個月月曆，標出台灣與當地連假、住宿貴多少（1.00 = 平常價錢）、氣溫、下雨機率與機票加住宿估算。

重要限制：住宿貴多少與金額是模型試算，用來比較哪段時間去比較便宜，不是即時報價；實際訂房與機票價格以平台當下顯示為準。範圍只涵蓋 2027 年與上述 8 個城市，機票以台北出發估算。

## 方法與定義
- [住宿貴多少怎麼算](${SITE_URL}/methodology/): 房價貴多少定義（1.00 = 平常價錢）、每天房價貴多少算法、房數模型（2 人 1 房、4 人 2 房）、退房日不計、請假算法、資料來源與限制
- [關於 FunGo365](${SITE_URL}/about/): 這站做什麼、預算怎麼估
- [隱私政策](${SITE_URL}/privacy/): 流量統計與分潤連結說明

## 主要頁面
- [首頁：挑日期](${SITE_URL}/): 選城市與日期，看房價貴多少、連假、請假天數與估算總價，可比較兩組日期
- [2027 台日韓連假總表](${SITE_URL}/2027-holidays/): 台灣、日本、韓國 2027 年連假對照
- [旅人專欄](${SITE_URL}/column/): ${columnListForLlms.length} 篇日韓旅行專欄，每篇附月曆數字
${Object.entries(CITIES).map(([id, c]) => `- [2027 ${c.name}幾月去最便宜](${SITE_URL}/${id}/): ${c.name}全年 12 個月房價貴多少、氣溫、下雨機率與連假總表`).join("\n")}

## 城市 × 月份頁
每座城市 12 個月各一頁，網址格式 ${SITE_URL}/<城市英文>-<月份英文>/（例如 ${SITE_URL}/tokyo-january/、${SITE_URL}/fukuoka-may/），共 96 頁，內容為該月天氣、房價貴多少、連假與適合去的日子。

## 連假 × 城市頁
7 個台灣連假（春節、228、清明、勞動節、端午、中秋、雙十）× 8 座城市共 56 頁，網址格式 ${SITE_URL}/holidays/<連假>-<城市>/，內容為該連假去該城市貴不貴、撞不撞當地假期、要請幾天假。

## 專欄文章
${columnListForLlms.map(a => `- [${a.title}](${a.url})`).join("\n")}
`;
fs.writeFileSync(path.resolve("llms.txt"), llmsTxt, "utf8");

console.log(`PSEO_BUILD_OK: generated ${hubCount} city hubs + ${count} city-month pages + /2027-holidays/ + ${columnCount} column articles + ${holPageCount} holiday x city pages + /about/ + /methodology/ + /privacy/ + llms.txt, sitemap.xml (${urls.length} URLs), robots.txt`);
