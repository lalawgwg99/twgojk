import fs from "node:fs";
import path from "node:path";

// ============================================================================
// CONFIGURATION (未來換自訂網域時，只需修改這一行再執行 npm run build)
// ============================================================================
const SITE_URL = process.env.SITE_URL || "https://twgojk.pages.dev";
const TARGET_YEAR = 2027;

const MONTH_SLUGS = [
  "january", "february", "march", "april", "may", "june",
  "july", "august", "september", "october", "november", "december"
];

const CITIES = {
  tokyo:    { name: "東京",   en: "Tokyo",   country: "日本", m: [
    [2,10,14,1.1,"大衣與多層次穿搭","冬季折扣季・富士山能見度最佳"],
    [3,11,18,1.1,"大衣與圍巾","旅宿淡季・近郊河津櫻"],
    [6,15,28,1.6,"長袖搭配風衣","三月下旬櫻花季展開"],
    [11,20,32,1.8,"薄外套即可","四月初櫻吹雪・月中後漸趨平穩"],
    [15,24,30,1.2,"短袖搭配薄襯衫","避開黃金週後，全年最宜城市漫遊"],
    [19,26,44,1.1,"隨身攜帶雨具","房價低點・鎌倉紫陽花季"],
    [23,30,34,1.3,"透氣短袖與防曬","夏季百貨折扣・隅田川花火"],
    [24,32,30,1.4,"防曬與避暑安排","夏日祭典・留意太平洋颱風"],
    [21,28,42,1.2,"輕薄長袖與雨具","初秋新裝上市・偶有秋雨"],
    [15,22,34,1.3,"長袖配薄外套","氣候涼爽宜人・秋旬料理季"],
    [9,17,20,1.6,"針織衫與大衣","神宮外苑銀杏・冬季點燈序幕"],
    [4,12,14,1.5,"保暖大衣與圍巾","六本木與丸之內聖誕燈飾"]
  ]},
  osaka:    { name: "大阪",   en: "Osaka",   country: "日本", m: [
    [3,10,16,1.1,"保暖大衣","冬季購物折扣・環球影城人潮較緩"],
    [3,10,20,1.0,"防風保暖外套","全年旅宿價格低點"],
    [6,15,28,1.5,"長袖與外套","三月底大阪城公園賞櫻"],
    [11,20,30,1.7,"薄外套","造幣局晚櫻通道限定開放"],
    [16,25,28,1.2,"短袖與薄襯衫","氣候舒適・適合美食與街區探索"],
    [20,27,42,1.1,"折疊傘必備","旅宿實惠・梅田地下街全室內購物"],
    [24,32,34,1.3,"透氣短袖與防曬","夏季大拍賣・天神祭花火"],
    [25,34,28,1.4,"極端高溫避暑","建議安排海遊館與室內商場"],
    [22,29,38,1.2,"短袖與雨具","環球影城萬聖節檔期展開"],
    [15,23,28,1.3,"薄長袖即可","秋高氣爽・城市漫步黃金期"],
    [10,18,20,1.6,"針織衫配大衣","御堂筋銀杏大道・順遊關西紅葉"],
    [5,12,16,1.4,"大衣與圍巾","御堂筋冬季光之饗宴點燈"]
  ]},
  kyoto:    { name: "京都",   en: "Kyoto",   country: "日本", m: [
    [1,9,18,1.1,"防風羽絨大衣","全年最靜謐的古都・偶見雪金閣"],
    [2,10,22,1.1,"保暖大衣","旅宿實惠・北野天滿宮梅花"],
    [5,14,30,1.7,"洋蔥式穿搭","三月底古都櫻花陸續盛開"],
    [10,20,32,2.1,"薄外套","櫻花高峰・旅宿溢價顯著"],
    [15,25,28,1.3,"短袖與薄衫","青楓新綠絕美・旅宿價格回穩"],
    [19,27,44,1.1,"隨身攜帶雨傘","雨中苔寺意境獨特・淡季實惠"],
    [24,33,36,1.4,"防曬與補水","祇園祭盛典・鴨川納涼床"],
    [25,34,30,1.4,"避暑穿搭","五山送火・建議清晨走訪寺院"],
    [21,29,38,1.3,"輕薄服裝與雨具","人潮相對緩和・偶有秋雨"],
    [14,23,28,1.4,"薄長袖","步調最舒適・尚未進入賞楓溢價"],
    [8,17,20,2.2,"毛衣與大衣","紅葉最高峰・旅宿全年最貴"],
    [3,11,16,1.5,"大衣與圍巾","十二月初可賞晚楓且人潮減半"]
  ]},
  fukuoka:  { name: "福岡",   en: "Fukuoka", country: "日本", m: [
    [4,10,22,1.0,"防風外套","屋台美食與鍋物・旅宿高性價比"],
    [5,11,24,1.0,"保暖大衣","淡季好預訂・太宰府梅花季"],
    [8,15,30,1.4,"長袖搭配風衣","三月底最早迎來滿開的櫻花城市"],
    [12,20,32,1.5,"薄外套","四月中旬後氣候宜人且步調輕鬆"],
    [16,24,28,1.2,"短袖與薄衫","避開黃金週後非常適合短途旅行"],
    [20,27,46,1.0,"雨具必備","九州梅雨季・適合天神地下街漫遊"],
    [25,31,40,1.3,"輕便穿搭與雨具","夏季折扣・博多祇園山笠祭"],
    [25,32,32,1.3,"防曬避暑","糸島海岸咖啡・留意颱風動態"],
    [22,28,36,1.2,"薄衫與雨具","人潮緩和・人氣餐廳候位較短"],
    [16,23,24,1.2,"薄長袖","全年最推薦的福岡美食快閃期"],
    [11,18,22,1.4,"針織衫與外套","太宰府賞楓・微涼夜晚最宜屋台"],
    [6,12,20,1.3,"大衣與圍巾","博多車站經典聖誕市集"]
  ]},
  hokkaido: { name: "北海道", en: "Sapporo", country: "日本", m: [
    [-7,-1,32,1.6,"防滑靴與羽絨","頂級粉雪與小樽雪景"],
    [-6,0,30,2.0,"極寒防風裝備","二月初札幌雪祭為全年最高峰"],
    [-2,4,26,1.3,"防水防滑鞋","春雪性價比高・當季海鮮肥美"],
    [3,12,22,1.1,"防風毛衣","四月底櫻花展開・旅宿價格親民"],
    [8,17,22,1.2,"長袖與薄外套","五月初櫻花與芝櫻同步盛開"],
    [13,22,20,1.2,"短袖配薄外套","全日本唯一無梅雨季・晴朗涼爽"],
    [17,26,22,1.9,"短袖與薄衫","富良野薰衣草花海高峰"],
    [19,27,26,1.9,"短袖與薄外套","盛夏避暑首選・夕張哈密瓜季"],
    [14,22,26,1.3,"長袖配薄外套","札幌秋季豐收美食節"],
    [8,16,26,1.4,"毛衣與外套","北海道大學銀杏・定山溪紅葉"],
    [1,8,28,1.1,"羽絨外套","換季淡季房價甜・白色燈樹節"],
    [-4,2,32,1.7,"防滑靴與羽絨","慕尼黑聖誕市集・雪場陸續開放"]
  ]},
  okinawa:  { name: "沖繩",   en: "Okinawa", country: "日本", m: [
    [15,20,26,1.0,"薄長袖與防風衣","冬季賞鯨季・海景渡假村價格最甜"],
    [15,20,28,1.1,"長袖防風衣","賞鯨黃金期・自駕環島步調悠閒"],
    [17,22,30,1.2,"短袖配薄外套","三月底陸續開放海灘水域"],
    [19,24,30,1.4,"短袖與防曬","梅雨季前最佳戲水窗口"],
    [22,27,46,1.2,"短袖與雨具","沖繩最早進入梅雨季，降雨頻繁"],
    [25,30,44,1.3,"短袖與防曬","六月下旬出梅後轉為晴朗藍海"],
    [27,32,28,1.9,"泳裝與防曬","海水透明度最高・暑假旅宿偏貴"],
    [27,32,36,2.0,"防曬並留意氣象","全年颱風機率最高，建議加保不便險"],
    [26,31,36,1.5,"短袖與防曬","暑假結束人潮漸緩・留意秋颱"],
    [23,28,26,1.3,"短袖即可","內行首選窗口：少颱風、不酷熱"],
    [20,25,24,1.1,"短袖與薄衫","宜人自駕氣候・適合美食與咖啡廳"],
    [16,21,24,1.1,"薄長袖","90 分鐘直飛・輕鬆週末海島快閃"]
  ]},
  seoul:    { name: "首爾",   en: "Seoul",   country: "韓國", m: [
    [-6,2,14,1.1,"長版羽絨與圍巾","乾冷晴朗・韓國冬季草莓季"],
    [-3,5,16,1.1,"羽絨與防風衣","避開春節後旅宿實惠・街區好逛"],
    [2,11,20,1.2,"大衣與針織衫","春季時尚上新・晴天率高"],
    [8,18,22,1.6,"薄長袖配風衣","四月初石村湖與汝矣島櫻花盛開"],
    [13,24,24,1.3,"短袖與薄外套","漢江河畔野餐最佳氣候"],
    [18,27,32,1.2,"短袖與雨傘","七月雨季前，逛街步調依然舒適"],
    [22,29,52,1.2,"必備雨具","韓國梅雨暴雨期，建議多排室內點"],
    [23,30,44,1.3,"輕便穿搭與雨具","濕熱多雨・適合現代百貨與咖啡廳"],
    [17,26,28,1.3,"薄長袖","避開韓國中秋後，氣候清爽宜人"],
    [10,20,16,1.5,"毛衣與風衣","全年最晴朗乾爽・月底迎來秋楓"],
    [3,12,18,1.4,"大衣與圍巾","十一月初古宮銀杏與紅葉最美"],
    [-3,4,14,1.3,"保暖羽絨與手套","現代百貨與明洞聖誕裝置藝術"]
  ]},
  busan:    { name: "釜山",   en: "Busan",   country: "韓國", m: [
    [0,8,14,1.0,"防風大衣","晴朗少雨・旅宿高性價比"],
    [2,10,18,1.0,"保暖外套","淡季輕鬆預約海岸膠囊列車"],
    [6,14,24,1.3,"長袖搭配風衣","三月底海岸櫻花滿開"],
    [11,19,26,1.4,"薄外套","櫻花尾聲・大渚生態公園油菜花"],
    [15,23,26,1.2,"短袖與薄衫","廣安里海風與無人機展演"],
    [19,25,34,1.2,"薄衫與雨具","六月上旬氣候尚穩，人潮適中"],
    [23,28,48,1.4,"雨具必備","梅雨季降雨偏多"],
    [24,30,38,1.6,"短袖與防曬","韓國本地海灘渡假高峰"],
    [20,26,32,1.2,"薄衫與雨具","避開中秋連假後海岸漫步愜意"],
    [14,22,16,1.4,"薄長袖","釜山國際電影節・全年天氣最穩"],
    [8,17,16,1.3,"毛衣與外套","十一月下旬梵魚寺紅葉季"],
    [2,10,12,1.2,"防風大衣","全年降雨最少・冬季海鮮最肥美"]
  ]}
};

const template = fs.readFileSync(path.resolve("index.html"), "utf8");
const urls = [`${SITE_URL}/`];
let count = 0;

for (const [cityId, city] of Object.entries(CITIES)) {
  for (let mIdx = 0; mIdx < 12; mIdx++) {
    const mNum = mIdx + 1;
    const mSlug = MONTH_SLUGS[mIdx];
    const dirSlug = `${cityId}-${mSlug}`;
    const pageUrl = `${SITE_URL}/${dirSlug}/`;
    const [low, high, rainPct, basePrice, wear, bonus] = city.m[mIdx];

    const pageTitle = `${TARGET_YEAR} ${city.name} ${mNum} 月旅遊避雷日曆｜連假、住宿水位與穿衣指南｜TWGoJK`;
    const pageDesc = `${TARGET_YEAR} 年 ${mNum} 月去${city.name}會踩雷嗎？平均氣溫 ${low}–${high}°C、降雨率 ${rainPct}%、基準住宿約平季 ${basePrice} 倍。立即看月曆避開${city.country}連假高峰。`;

    const faqJson = {
      "@context": "https://schema.org",
      "@type": "FAQPage",
      "mainEntity": [
        {
          "@type": "Question",
          "name": `${TARGET_YEAR} 年 ${mNum} 月去${city.name}旅遊適合嗎？`,
          "acceptedAnswer": {
            "@type": "Answer",
            "text": `${city.name} ${mNum} 月基準旅宿約平季 ${basePrice} 倍，當季看點為「${bonus}」。建議透過上方月曆挑選綠色「最佳窗口」日期，避開當地連假與週末溢價。`
          }
        },
        {
          "@type": "Question",
          "name": `${city.name} ${mNum} 月天氣與穿衣怎麼準備？`,
          "acceptedAnswer": {
            "@type": "Answer",
            "text": `${city.name} ${mNum} 月歷史平均氣溫約 ${low}–${high}°C，降雨機率約 ${rainPct}%，建議準備「${wear}」。`
          }
        }
      ]
    };

    const seoHead = `
  <link rel="canonical" href="${pageUrl}" />
  <meta property="og:type" content="website" />
  <meta property="og:title" content="${pageTitle}" />
  <meta property="og:description" content="${pageDesc}" />
  <meta property="og:url" content="${pageUrl}" />
  <script type="application/ld+json">${JSON.stringify(faqJson)}</script>`;

    const monthLinks = MONTH_SLUGS.map((slug, idx) =>
      `<a href="/${cityId}-${slug}/" style="color:inherit;text-decoration:underline;text-underline-offset:4px;">${city.name}${idx + 1}月</a>`
    ).join(" · ");

    const otherCityLinks = Object.entries(CITIES)
      .filter(([id]) => id !== cityId)
      .map(([id, c]) => `<a href="/${id}-${mSlug}/" style="color:inherit;text-decoration:underline;text-underline-offset:4px;">${c.name}${mNum}月</a>`)
      .join(" · ");

    const seoContent = `
  <section class="wrap" style="padding:0 22px 48px;font-size:0.82rem;color:rgba(26,26,24,0.68);line-height:1.85;">
    <div style="border-top:1px solid rgba(26,26,24,0.12);padding-top:28px;max-width:780px;margin:0 auto;">
      <h2 class="font-serif" style="font-size:1.05rem;color:#1A1A18;margin:0 0 10px;">${TARGET_YEAR} 年 ${mNum} 月${city.name}旅期摘要</h2>
      <p style="margin:0 0 14px;">${city.name} ${mNum} 月平均氣溫落於 <strong>${low}–${high}°C</strong>（建議${wear}），降雨機率約 <strong>${rainPct}%</strong>，基準住宿約為平季 <strong>${basePrice} 倍</strong>。當季限定看點：${bonus}。</p>
      <div style="margin-bottom:8px;"><strong>${city.name}各月指南：</strong>${monthLinks}</div>
      <div><strong>同月份其他日韓城市：</strong>${otherCityLinks} · <a href="/" style="color:inherit;text-decoration:underline;text-underline-offset:4px;">返回首頁</a></div>
    </div>
  </section>`;

    const defaultInit = `<script>window.__DEFAULT_CITY__="${cityId}";window.__DEFAULT_YEAR__=${TARGET_YEAR};window.__DEFAULT_MONTH__=${mIdx};</script>`;

    let html = template
      .replace(/<title>[\s\S]*?<\/title>/, `<title>${pageTitle}</title>`)
      .replace(/<meta name="description" content="[^"]*"\s*\/?>/, `<meta name="description" content="${pageDesc}" />`)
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

// Generate sitemap.xml
const today = new Date().toISOString().slice(0, 10);
const sitemap = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urls.map((u, idx) => `  <url>
    <loc>${u}</loc>
    <lastmod>${today}</lastmod>
    <changefreq>monthly</changefreq>
    <priority>${idx === 0 ? "1.0" : "0.8"}</priority>
  </url>`).join("\n")}
</urlset>
`;
fs.writeFileSync(path.resolve("sitemap.xml"), sitemap, "utf8");

// Generate robots.txt
const robots = `User-agent: *
Allow: /

Sitemap: ${SITE_URL}/sitemap.xml
`;
fs.writeFileSync(path.resolve("robots.txt"), robots, "utf8");

console.log(`PSEO_BUILD_OK: generated ${count} pages, sitemap.xml (${urls.length} URLs), robots.txt`);
