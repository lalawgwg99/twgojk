// =========================================================================
    // 1. SINGLE MONETIZATION & ANALYTICS CONFIG (申請好帳號後只要改這裡，再跑 npm run build)
    // =========================================================================
    const SITE_CONFIG = {
      // Agoda 訂房分潤：聯盟網 offer 5968（大中華區，4.2% CPS，2026-12-11 接線）
      agodaTrackBase: "https://afftck.site/track/clicks/8682/c627c2bc9b0727d9fc83ec23d62e9e44256645c863b2a0f90f66ba0771401de3c021e7e5593c99616c",
      // Aviasales 機票分潤：Travelpayouts 已開通，marker 格式比照連結產生器產出（2026-12-11 接線）
      aviasalesMarker: "817861.Zz430d1fef5dd044f3b6835f8-817861",
      tripAllianceId: "", // 填入 Trip.com Alliance ID（填入後「查詢航班」自動切為分潤連結）
      tripSid: "",        // 填入 Trip.com SID
      ga4Id: "G-YHX7DJHBJK", // Google Analytics 4 評估 ID（2026-12-07 建立）
      tpMarker: "817861", // Travelpayouts 帳號 marker
      tpTrs: "612675"     // Travelpayouts Project ID（FunGo365）
    };

    // Auto-inject GA4 if ga4Id is provided
    (function initAnalytics() {
      if (!SITE_CONFIG.ga4Id) return;
      const s = document.createElement("script");
      s.async = true;
      s.src = `https://www.googletagmanager.com/gtag/js?id=${encodeURIComponent(SITE_CONFIG.ga4Id)}`;
      document.head.appendChild(s);
      window.dataLayer = window.dataLayer || [];
      window.gtag = function(){ window.dataLayer.push(arguments); };
      window.gtag("js", new Date());
      window.gtag("config", SITE_CONFIG.ga4Id);
    })();

    // GA 事件名統一：Agoda 一律 click_agoda（2026-12-18 前首頁/月份頁叫 click_hotel，
    // 之後改成跟靜態頁同名；看長期趨勢時把 click_hotel 的歷史段接上 click_agoda）
    function trackEvent(eventName, params = {}) {
      try {
        if (typeof window.gtag === "function") {
          window.gtag("event", eventName, params);
        }
      } catch {}
    }

    // iOS Safari 不支援 <a download> 觸發下載、剪貼簿也常失敗：下載類走新分頁、複製類走備援。
    function isIOSDevice() {
      return /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
    }

    // 提示訊息統一走 showMsg：舊計時器先清掉，否則前一則的清除會計時剛好洗掉新訊息。
    let copyMsgTimer = null;
    function showMsg(text, ms) {
      const el = document.getElementById("copyMsg");
      el.textContent = text;
      clearTimeout(copyMsgTimer);
      copyMsgTimer = setTimeout(() => { el.textContent = ""; }, ms);
    }

    // 螢幕閱讀器播報：選了什麼、結果多少，不用自己滑去找
    function announce(text) {
      const el = document.getElementById("srAnnounce");
      if (!el) return;
      el.textContent = "";
      setTimeout(() => { el.textContent = text; }, 30);
    }
    // 重繪會把被點的按鈕換掉、鍵盤焦點掉回頁首：記住是哪一顆，重繪後把焦點還給同一顆
    function captureFocus(container) {
      const a = document.activeElement;
      if (!a || !container || !container.contains(a) || !a.dataset || !a.dataset.fk) return null;
      return a.dataset.fk;
    }
    function restoreFocus(container, fk) {
      if (!fk || !container) return;
      const el = container.querySelector(`[data-fk="${fk}"]`);
      if (el) el.focus({ preventScroll: true });
    }

    async function copyTextWithFallback(text) {
      try {
        await navigator.clipboard.writeText(text);
        return true;
      } catch {}
      try {
        const ta = document.createElement("textarea");
        ta.value = text;
        ta.setAttribute("readonly", "");
        ta.style.position = "fixed";
        ta.style.top = "0";
        ta.style.opacity = "0";
        document.body.appendChild(ta);
        // iOS Safari 只靠 ta.select() 常選不到：先 focus 再 setSelectionRange 才穩。
        ta.focus();
        ta.setSelectionRange(0, ta.value.length);
        const ok = document.execCommand("copy");
        ta.remove();
        return ok;
      } catch {
        return false;
      }
    }

    function withParam(base, key, val) {
      if (!val) return base;
      const u = new URL(base);
      u.searchParams.set(key, val);
      return u.toString();
    }

    // Travelpayouts 分潤包裝（Klook campaign_id=137, p=4110；後台範例連結實測格式）
    function tpKlook(dest) {
      if (!SITE_CONFIG.tpMarker || !SITE_CONFIG.tpTrs) return dest;
      return "https://tp.media/r?campaign_id=137&marker=" + SITE_CONFIG.tpMarker + "&p=4110&trs=" + SITE_CONFIG.tpTrs + "&u=" + encodeURIComponent(dest);
    }

    // 聯盟網追蹤連結：目的地雙重編碼放 t 參數（與 KKday 產出格式相同，2026-12-11 實測產出比對）
    function agodaTrack(dest) {
      return SITE_CONFIG.agodaTrackBase + "?t=" + encodeURIComponent(encodeURIComponent(dest));
    }
    function aviasalesSearchUrl(iata, startStr, retStr, pax = 1) {
      const ddmm = d => d.slice(8, 10) + d.slice(5, 7);
      const n = Math.min(9, Math.max(1, Math.round(pax) || 1));
      return `https://www.aviasales.com/search/TPE${ddmm(startStr)}${iata}${ddmm(retStr)}${n}?marker=${SITE_CONFIG.aviasalesMarker}`;
    }
    // KKday 每城目的地深連結：追蹤碼（cid/ud1 歸因）沿用既有聯盟網連結不動，
    // 只把 t 目的地換成該城市（舊版全日本跳東京、全韓國跳首爾，使用者測試抓包）。
    const KKDAY_DEST = { tokyo: "jp-tokyo", osaka: "jp-osaka", kyoto: "jp-kyoto", fukuoka: "jp-fukuoka", hokkaido: "jp-hokkaido", okinawa: "jp-okinawa", seoul: "kr-seoul", busan: "kr-busan" };
    function kkdayCityUrl(city) {
      const base = city.country === "KR"
        ? "https://afflnk.site/track/clicks/2652/c627c2bc9b0727d9ff8bec23d62e9e44256645c863b2a0f90566b70771401de3c021e7e5593c99616c"
        : "https://affclkr.online/track/clicks/2652/c627c2bc9b0727d9ff8bec23d62e9e44256645c863b2a0f90566b70771401de3c021e7e5593c99616c";
      const dest = `https://www.kkday.com/zh-tw/destination/${KKDAY_DEST[city.id] || "jp-tokyo"}`;
      return base + "?t=" + encodeURIComponent(encodeURIComponent(dest));
    }
    // 倍率文案同一套門檻（封面印章／標籤／結果句共用）：≤1.15 跟平常差不多，
    // 1.16–1.35 貴一點（約貴二到四成），1.36–1.7 貴不少，1.71–2 很貴，>2 貴很多。
    function priceShort(avg) {
      if (avg <= 1.15) return "跟平常差不多";
      if (avg <= 1.35) return "貴一點";
      if (avg <= 1.7) return "貴不少";
      if (avg <= 2) return "很貴";
      return "貴很多";
    }
    function priceWord(avg) {
      const cheng = Math.round((avg - 1) * 10);
      if (avg <= 1.15) return "房價跟平常差不多";
      if (avg <= 1.35) return `房價比平常貴一點（約貴${cheng}成）`;
      if (avg <= 1.7) return `房價比平常貴不少（約貴${cheng}成）`;
      if (avg <= 2) return cheng >= 10 ? `房價很貴（約是平常的 ${avg.toFixed(1)} 倍）` : `房價很貴（約貴${cheng}成）`;
      return `房價貴很多（約是平常的 ${avg.toFixed(1)} 倍）`;
    }
    function levelLabel(r) {
      if (r.level === "red") return r.avgPrice > 1.35 ? "人多又貴" : "人很多";
      if (r.level === "yellow") return priceShort(r.avgPrice);
      return r.avgPrice <= 1.15 ? "最划算" : "比較划算";
    }
    // 日期合法性 round-trip：2/31、13/1、0/10 這種不存在的日子直接擋，不靜默換組
    function validDateStr(s) {
      if (!/^2027-\d{2}-\d{2}$/.test(s || "")) return false;
      const [y, m, d] = s.split("-").map(Number);
      const dt = new Date(y, m - 1, d);
      return dt.getFullYear() === y && dt.getMonth() === m - 1 && dt.getDate() === d;
    }
    function roomsFor(pax) { return Math.ceil((pax || 1) / 2); }
    // 台灣 2027 國定假日（扣請假天數用；含端午 6/9、中秋 9/15 單日）
    const TW_HOLIDAY_DATES = new Set([
      "2027-01-01",
      "2027-02-04","2027-02-05","2027-02-06","2027-02-07","2027-02-08","2027-02-09","2027-02-10",
      "2027-02-27","2027-02-28","2027-03-01",
      "2027-04-03","2027-04-04","2027-04-05","2027-04-06",
      "2027-04-30","2027-05-01","2027-05-02",
      "2027-06-09","2027-09-15",
      "2027-10-09","2027-10-10","2027-10-11",
      "2027-10-23","2027-10-24","2027-10-25",
      "2027-12-24","2027-12-25","2027-12-26"
    ]);
    function leaveDays(startStr, endStr) {
      let n = 0;
      const s = new Date(startStr + "T00:00:00"), e = new Date(endStr + "T00:00:00");
      for (let d = new Date(s); d <= e; d.setDate(d.getDate() + 1)) {
        const dow = d.getDay();
        const ds = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
        if (dow !== 0 && dow !== 6 && !TW_HOLIDAY_DATES.has(ds)) n++;
      }
      return n;
    }
    function leaveText(startStr, endStr) {
      const n = leaveDays(startStr, endStr);
      return n === 0 ? "不用請假" : `要請 ${n} 天假`;
    }

    const LINKS = {
      esim_jp: tpKlook("https://www.klook.com/zh-TW/activity/109393-japan-esim-high-speed-internet-qr-code-voucher/"),
      esim_kr: tpKlook("https://www.klook.com/zh-TW/activity/109398-south-korea-esim-high-speed-internet-qr-code-voucher/"),
      // Affiliates.One 聯盟網（2026-12-07 開通：KKday / TOCOO / SimOptions）
      kkday_jp: "https://affclkr.online/track/clicks/2652/c627c2bc9b0727d9ff8bec23d62e9e44256645c863b2a0f90566b70771401de3c021e7e5593c99616c?t=https%253A%252F%252Fwww.kkday.com%252Fzh-tw%252Fdestination%252Fjp-tokyo",
      kkday_kr: "https://afflnk.site/track/clicks/2652/c627c2bc9b0727d9ff8bec23d62e9e44256645c863b2a0f90566b70771401de3c021e7e5593c99616c?t=https%253A%252F%252Fwww.kkday.com%252Fzh-tw%252Fdestination%252Fkr-seoul",
      simopt_jp: "https://afftkr.site/track/clicks/8866/c627c2bc9b0727d9ff8eec23d62e9e44256645c863b2a0f90f68b40371401de3c021e7e5593c99616c?t=https%253A%252F%252Fwww.esimpass.net%252Fpages%252Fjapan-esim",
      simopt_kr: "https://afftkr.site/track/clicks/8866/c627c2bc9b0727d9ff8eec23d62e9e44256645c863b2a0f90f68b40371401de3c021e7e5593c99616c?t=https%253A%252F%252Fwww.esimpass.net%252Fpages%252Fkorea-sim-esim",
      tocoo: "https://abzcoupon.com/track/clicks/8918/c627c2bc9b0727d9ff88ec23d62e9e44256645c863b2a0f90f69b30d71401de3c021e7e5593c99616c?t=https%253A%252F%252Fwww.tocoo.jp%252Fcn%252F",
      tokyo:    "https://www.agoda.com/zh-tw/city/tokyo-jp.html",
      osaka:    "https://www.agoda.com/zh-tw/city/osaka-jp.html",
      kyoto:    "https://www.agoda.com/zh-tw/city/kyoto-jp.html",
      fukuoka:  "https://www.agoda.com/zh-tw/city/fukuoka-jp.html",
      hokkaido: "https://www.agoda.com/zh-tw/city/sapporo-jp.html",
      okinawa:  "https://www.agoda.com/zh-tw/city/okinawa-main-island-jp.html",
      seoul:    "https://www.agoda.com/zh-tw/city/seoul-kr.html",
      busan:    "https://www.agoda.com/zh-tw/city/busan-kr.html"
    };

    const MONTH_EN = ["January","February","March","April","May","June","July","August","September","October","November","December"];

    // =========================================================================
    // 2. 2027 TAIWAN OFFICIAL HOLIDAY WINDOWS (依行政院人事行政總處 116 年行事曆核對)
    // =========================================================================
    const LEAVE_HACKS = [
      { label: "春節 連休 7日", start: "2027-02-04", end: "2027-02-10" },
      { label: "228 連休 3日",  start: "2027-02-27", end: "2027-03-01" },
      { label: "清明 請3休9",   start: "2027-04-03", end: "2027-04-11" },
      { label: "勞動 連休 3日", start: "2027-04-30", end: "2027-05-02" },
      { label: "端午 請2休5",   start: "2027-06-05", end: "2027-06-09" },
      { label: "中秋 請2休5",   start: "2027-09-11", end: "2027-09-15" },
      { label: "雙十 連休 3日", start: "2027-10-09", end: "2027-10-11" }
    ];

    // =========================================================================
    // 2B. THEME REVERSE-FINDER ("我想追什麼？")
    // =========================================================================
    const THEME_FINDER = [
      { id: "sakura", label: "追櫻賞花", picks: [
        { city: "fukuoka", month: 2, note: "3月底最早滿開", start: "2027-03-25", end: "2027-03-29" },
        { city: "tokyo",   month: 2, note: "3月底目黑川夜櫻", start: "2027-03-26", end: "2027-03-30" },
        { city: "seoul",   month: 3, note: "4月初石村湖櫻花（房價貴）", start: "2027-04-03", end: "2027-04-07" },
        { city: "hokkaido",month: 3, note: "4月底避開黃金週", start: "2027-04-24", end: "2027-04-28" }
      ]},
      { id: "maple", label: "秋楓銀杏", picks: [
        { city: "hokkaido",month: 9, note: "10月底北大銀杏" },
        { city: "seoul",   month: 10, note: "11月初古宮楓葉" },
        { city: "tokyo",   month: 10, note: "11月底外苑銀杏" },
        { city: "kyoto",   month: 11, note: "12月初晚楓，房價約11月的68%" }
      ]},
      { id: "snow", label: "滑雪粉雪", picks: [
        { city: "hokkaido",month: 0, note: "1月最厚乾爽粉雪" },
        { city: "hokkaido",month: 2, note: "3月春雪房價大降" },
        { city: "seoul",   month: 0, note: "1月近郊滑雪＋草莓" },
        { city: "kyoto",   month: 0, note: "1月碰運氣看雪金閣" }
      ]},
      { id: "kpop", label: "追星巡演", picks: [
        { city: "seoul",   month: 0, note: "1月頒獎季＋聖水洞" },
        { city: "seoul",   month: 6, note: "7月水彈節＋夏巡" },
        { city: "tokyo",   month: 0, note: "1月巨蛋巡演＋折扣" },
        { city: "osaka",   month: 9, note: "10月萬聖節＋巨蛋" }
      ]},
      { id: "budget", label: "1人2萬內最省", picks: [
        { city: "busan",   month: 0, note: "1月晴朗住宿最低" },
        { city: "okinawa", month: 0, note: "1月賞鯨、住宿便宜" },
        { city: "fukuoka", month: 1, note: "2月美食快閃超省" },
        { city: "osaka",   month: 1, note: "2月全年最低房價" }
      ]},
      { id: "dry", label: "晴朗無雨", picks: [
        { city: "hokkaido",month: 5, note: "6月唯一無梅雨季" },
        { city: "seoul",   month: 9, note: "10月晴天率最高" },
        { city: "busan",   month: 11, note: "12月全年最少雨" },
        { city: "tokyo",   month: 0, note: "1月乾爽看富士山" }
      ]}
    ];

    // Live FX rates (TWD per 1 foreign unit; auto-refreshed via open.er-api.com)
    let fxRates = { JPY: 0.212, KRW: 0.0235, live: false };

    async function loadLiveFx() {
      const CACHE_KEY = "twgojk_fx_v1";
      try {
        const cached = JSON.parse(localStorage.getItem(CACHE_KEY) || "null");
        if (cached && Date.now() - cached.ts < 6 * 3600 * 1000) {
          fxRates = { JPY: cached.JPY, KRW: cached.KRW, live: true };
          renderDetail();
          return;
        }
      } catch {}
      try {
        const res = await fetch("https://open.er-api.com/v6/latest/TWD");
        if (!res.ok) return;
        const data = await res.json();
        if (data?.rates?.JPY && data?.rates?.KRW) {
          fxRates = {
            JPY: +(1 / data.rates.JPY).toFixed(4),
            KRW: +(1 / data.rates.KRW).toFixed(5),
            live: true
          };
          try { localStorage.setItem(CACHE_KEY, JSON.stringify({ ...fxRates, ts: Date.now() })); } catch {}
          renderDetail();
        }
      } catch {}
    }

    let activeThemeId = null;
    let planA = null; // { cityId, startStr, endStr }

    function switchTopStrip(tab) {
      document.getElementById("swHoliday").classList.toggle("active", tab === "holiday");
      document.getElementById("swTheme").classList.toggle("active", tab === "theme");
      document.getElementById("swHoliday").setAttribute("aria-pressed", String(tab === "holiday"));
      document.getElementById("swTheme").setAttribute("aria-pressed", String(tab === "theme"));
      document.getElementById("holidayRow").style.display = tab === "holiday" ? "flex" : "none";
      document.getElementById("themeRow").style.display = tab === "theme" ? "flex" : "none";
      if (tab === "holiday") {
        document.getElementById("themeResults").classList.remove("show");
      } else if (activeThemeId) {
        document.getElementById("themeResults").classList.add("show");
      }
    }

    function renderThemeBar() {
      const row = document.getElementById("themeRow");
      const fk = captureFocus(row);
      row.innerHTML = "";
      THEME_FINDER.forEach(t => {
        const b = document.createElement("button");
        b.type = "button";
        b.className = `leave-btn ${t.id === activeThemeId ? "active" : ""}`;
        b.dataset.fk = `theme-${t.id}`;
        b.setAttribute("aria-pressed", String(t.id === activeThemeId));
        b.textContent = `# ${t.label}`;
        b.onclick = () => selectTheme(t.id);
        row.appendChild(b);
      });
      restoreFocus(row, fk);
    }

    function selectTheme(themeId) {
      activeThemeId = themeId;
      renderThemeBar();
      const theme = THEME_FINDER.find(t => t.id === themeId);
      const box = document.getElementById("themeResults");
      box.innerHTML = "";
      if (!theme) return;
      theme.picks.forEach(p => {
        const c = CITIES[p.city];
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = "theme-hit";
        const dotCls = p.start && p.end
          ? ({ green: "dot-g", yellow: "dot-y", red: "dot-r" })[evalRange(c, p.start, p.end).level]
          : getMonthDotClass(c, p.month);
        btn.innerHTML = `<span class="dot ${dotCls}" aria-hidden="true"></span><strong>${c.name} ${p.month + 1}月</strong><span class="theme-hit-sub">${p.note}</span>`;
        btn.onclick = () => {
          state.cityId = p.city;
          state.year = 2027;
          state.month = p.month;
          if (p.start && p.end) {
            state.pendingStart = null;
            state.startStr = p.start;
            state.endStr = p.end;
            state.month = parseDate(p.start).getMonth();
            renderAll();
          } else {
            selectBestWeekInMonth();
          }
        };
        box.appendChild(btn);
      });
      box.classList.add("show");
    }

    // =========================================================================
    // 3. VERIFIED HOLIDAY DATABASE (2027 JP / KR / TW 官方行事曆核對版)
    // =========================================================================
    const HOLIDAYS = [
      // 日本 2027 官方祝日與大型連假
      { country: "JP", rec: true,  s: "12-29", e: "01-03", tag: "跨年",   name: "日本新年假期（很多小店休息、房價最貴）", lvl: "red", boost: 0.9 },
      { country: "JP", rec: false, s: "2027-01-09", e: "2027-01-11", tag: "三連休", name: "日本成人之日三連休（1/9–1/11）", lvl: "yellow", boost: 0.3 },
      { country: "JP", rec: false, s: "2027-02-11", e: "2027-02-11", tag: "建國日", name: "日本建國紀念日（2/11 週四，日本人請假湊長假，景點人變多）", lvl: "yellow", boost: 0.25 },
      { country: "JP", rec: false, s: "2027-02-23", e: "2027-02-23", tag: "天皇誕生", name: "日本天皇誕生日（2/23 週二，皇居一帶人多）", lvl: "yellow", boost: 0.25 },
      { country: "JP", rec: false, s: "2027-03-20", e: "2027-03-22", tag: "三連休", name: "日本春分三連休（3/20–3/22，遇櫻花前夕）", lvl: "yellow", boost: 0.4 },
      { country: "JP", rec: true,  s: "04-29", e: "05-05", tag: "黃金週", name: "日本黃金週（4/29–5/5，全年最擠、住宿最貴）", lvl: "red", boost: 1.1 },
      { country: "JP", rec: false, s: "2027-07-17", e: "2027-07-19", tag: "三連休", name: "日本海之日三連休（7/17–7/19）", lvl: "yellow", boost: 0.35 },
      { country: "JP", rec: false, s: "2027-08-11", e: "2027-08-11", tag: "山之日", name: "日本山之日（8/11 週三，連著盂蘭盆一起請假的人多）", lvl: "yellow", boost: 0.3 },
      { country: "JP", rec: true,  s: "08-13", e: "08-16", tag: "盂蘭盆", name: "日本盂蘭盆節（8/13–8/16，日本人返鄉出遊，人很多）", lvl: "red", boost: 0.7 },
      { country: "JP", rec: false, s: "2027-09-18", e: "2027-09-20", tag: "三連休", name: "日本敬老之日三連休（9/18–9/20）", lvl: "yellow", boost: 0.4 },
      { country: "JP", rec: false, s: "2027-09-23", e: "2027-09-23", tag: "秋分", name: "日本秋分之日（9/23 週四）", lvl: "yellow", boost: 0.25 },
      { country: "JP", rec: false, s: "2027-10-09", e: "2027-10-11", tag: "三連休", name: "日本體育之日三連休（10/9–10/11，跟台灣國慶連假撞在一起）", lvl: "red", boost: 0.55 },
      { country: "JP", rec: false, s: "2027-11-03", e: "2027-11-03", tag: "文化日", name: "日本文化之日（11/3 週三，賞楓季人多）", lvl: "yellow", boost: 0.3 },
      { country: "JP", rec: true,  s: "11-21", e: "11-23", tag: "賞楓假", name: "日本勤勞感謝連假（正好楓葉最紅，房價很貴）", lvl: "red", boost: 0.7 },

      // 韓國 2027 官方連假與單日國定假
      { country: "KR", rec: false, s: "2027-01-01", e: "2027-01-03", tag: "韓新年", name: "韓國新年三連休（1/1–1/3）", lvl: "yellow", boost: 0.3 },
      { country: "KR", rec: false, s: "2027-03-01", e: "2027-03-01", tag: "三一節", name: "韓國三一節（3/1 週一，連週末三連休）", lvl: "yellow", boost: 0.25 },
      { country: "KR", rec: false, s: "2027-05-13", e: "2027-05-13", tag: "佛誕節", name: "韓國佛誕節（5/13 週四，寺廟一帶人多）", lvl: "yellow", boost: 0.25 },
      { country: "KR", rec: false, s: "2027-07-17", e: "2027-07-19", tag: "制憲節", name: "韓國制憲節三連休（7/17–7/19，含補假）", lvl: "yellow", boost: 0.3 },
      { country: "KR", rec: false, s: "2027-08-14", e: "2027-08-16", tag: "光復節", name: "韓國光復節三連休（8/14–8/16，含補假，海邊人多）", lvl: "yellow", boost: 0.35 },
      { country: "KR", rec: false, s: "2027-10-11", e: "2027-10-11", tag: "韓補假", name: "韓國韓文節補假（10/11 週一）", lvl: "yellow", boost: 0.3 },
      { country: "KR", rec: false, s: "2027-12-25", e: "2027-12-27", tag: "韓聖誕", name: "韓國聖誕三連休（12/25–12/27，含補假）", lvl: "yellow", boost: 0.35 },
      { country: "KR", rec: false, s: "2027-02-06", e: "2027-02-09", tag: "韓春節", name: "韓國農曆新年（2/6–2/9，多數在地商家公休）", lvl: "red", boost: 0.7 },
      { country: "KR", rec: false, s: "2028-01-26", e: "2028-01-29", tag: "韓春節", name: "韓國農曆新年（多數在地商家公休）", lvl: "red", boost: 0.7 },
      { country: "KR", rec: false, s: "2026-09-24", e: "2026-09-26", tag: "韓中秋", name: "韓國中秋連假（在地餐飲大量店休）", lvl: "red", boost: 0.75 },
      { country: "KR", rec: false, s: "2027-09-14", e: "2027-09-16", tag: "韓中秋", name: "韓國中秋連假（9/14–9/16，在地餐飲大量店休）", lvl: "red", boost: 0.75 },
      { country: "KR", rec: false, s: "2027-05-01", e: "2027-05-01", tag: "勞動節", name: "韓國勞動節（5/1 週六）", lvl: "yellow", boost: 0.4 },
      { country: "KR", rec: false, s: "2027-05-03", e: "2027-05-03", tag: "韓補假", name: "韓國勞動節補假（5/3 週一）", lvl: "yellow", boost: 0.4 },
      { country: "KR", rec: false, s: "2027-05-05", e: "2027-05-05", tag: "兒童節", name: "韓國兒童節（5/5 週三，樂園人多）", lvl: "yellow", boost: 0.4 },
      { country: "KR", rec: false, s: "2027-06-06", e: "2027-06-06", tag: "顯忠日", name: "韓國顯忠日（6/6 週日）", lvl: "yellow", boost: 0.25 },
      { country: "KR", rec: false, s: "2027-10-03", e: "2027-10-03", tag: "開天節", name: "韓國開天節（10/3 週日）", lvl: "yellow", boost: 0.45 },
      { country: "KR", rec: false, s: "2027-10-04", e: "2027-10-04", tag: "韓補假", name: "韓國開天節補假（10/4 週一）", lvl: "yellow", boost: 0.45 },
      { country: "KR", rec: false, s: "2027-10-09", e: "2027-10-09", tag: "韓文節", name: "韓國韓文節（10/9 週六）", lvl: "yellow", boost: 0.45 },

      // 台灣 2027（民國 116 年）官方連假（含元旦／端午／中秋單日，機票加成與月曆標記都靠這裡）
      { country: "TW", rec: false, s: "2027-01-01", e: "2027-01-01", tag: "元旦", name: "台灣元旦（1/1 週五，機票貴一點）", lvl: "yellow", boost: 0.2 },
      { country: "TW", rec: false, s: "2027-02-04", e: "2027-02-10", tag: "台春節", name: "台灣農曆春節 7 日連假（2/4–2/10，機票全年最貴）", lvl: "red", boost: 0.45 },
      { country: "TW", rec: false, s: "2027-02-27", e: "2027-03-01", tag: "228假",  name: "台灣 228 連假（2/27–3/1，機票貴一點）", lvl: "yellow", boost: 0.25 },
      { country: "TW", rec: false, s: "2027-04-03", e: "2027-04-06", tag: "清明假", name: "台灣兒童清明 4 日連假（4/3–4/6，機票最搶手）", lvl: "red", boost: 0.45 },
      { country: "TW", rec: false, s: "2027-04-30", e: "2027-05-02", tag: "勞動假", name: "台灣勞動節 3 日連假（4/30–5/2，緊鄰日本黃金週）", lvl: "yellow", boost: 0.3 },
      { country: "TW", rec: false, s: "2027-06-09", e: "2027-06-09", tag: "端午", name: "台灣端午節（6/9 週三，請 2 休 5，機票貴一點）", lvl: "yellow", boost: 0.2 },
      { country: "TW", rec: false, s: "2027-09-15", e: "2027-09-15", tag: "中秋", name: "台灣中秋節（9/15 週三，請 2 休 5，機票貴一點）", lvl: "yellow", boost: 0.2 },
      { country: "TW", rec: false, s: "2027-10-09", e: "2027-10-11", tag: "國慶假", name: "台灣國慶 3 日連假（10/9–10/11，撞日本體育三連休）", lvl: "yellow", boost: 0.25 },
      { country: "TW", rec: false, s: "2027-10-23", e: "2027-10-25", tag: "光復假", name: "台灣光復節 3 日連假（10/23–10/25）", lvl: "yellow", boost: 0.2 },
      { country: "TW", rec: false, s: "2027-12-24", e: "2027-12-26", tag: "聖誕假", name: "台灣行憲紀念日 3 日連假（12/24–12/26）", lvl: "yellow", boost: 0.25 }
    ];

    // =========================================================================
    // 4. 8 DESTINATIONS
    // =========================================================================
    const CITIES = {
      tokyo: {
        id: "tokyo", name: "東京", en: "TOKYO · JAPAN", country: "JP", iata: "TYO", baseFlight: 11500, baseNight: 2400,
        photo: "/assets/cities/tokyo-1200.webp",
        photo640: "/assets/cities/tokyo-640.webp",
        m: [
          [2,10,14,1.1,"大衣與多層次穿搭","冬季折扣季・富士山能見度最佳",""],
          [3,11,18,1.1,"大衣與圍巾","住宿便宜・近郊河津櫻先開",""],
          [6,15,28,1.6,"長袖搭配風衣","三月下旬櫻花開始開","花季"],
          [11,20,32,1.8,"薄外套即可","四月初櫻花瓣像雪一樣落・月中後慢慢平靜下來","花季"],
          [15,24,30,1.2,"短袖搭配薄襯衫","避開黃金週，全年最適合慢慢逛城市",""],
          [19,26,44,1.1,"隨身攜帶雨具","房價最便宜・鎌倉紫陽花季","梅雨"],
          [23,30,34,1.3,"透氣短袖與防曬","夏季百貨折扣・隅田川花火","盛夏"],
          [24,32,30,1.4,"防曬與避暑安排","夏日祭典・留意太平洋颱風","酷暑"],
          [21,28,42,1.2,"輕薄長袖與雨具","初秋新裝上市・偶有秋雨","多雨"],
          [15,22,34,1.3,"長袖配薄外套","天氣涼爽舒服・秋天好吃的季節",""],
          [9,17,20,1.6,"針織衫與大衣","神宮外苑銀杏・冬季點燈剛亮起","秋楓"],
          [4,12,14,1.5,"保暖大衣與圍巾","六本木與丸之內聖誕燈飾","點燈"]
        ]
      },
      osaka: {
        id: "osaka", name: "大阪", en: "OSAKA · JAPAN", country: "JP", iata: "KIX", baseFlight: 10500, baseNight: 2100,
        photo: "/assets/cities/osaka-1200.webp",
        photo640: "/assets/cities/osaka-640.webp",
        m: [
          [3,10,16,1.1,"保暖大衣","冬季購物折扣・環球影城人潮較緩",""],
          [3,10,20,1.0,"防風保暖外套","全年住宿最便宜","便宜"],
          [6,15,28,1.5,"長袖與外套","三月底大阪城公園賞櫻","賞櫻"],
          [11,20,30,1.7,"薄外套","造幣局晚櫻通道限定開放","花季"],
          [16,25,28,1.2,"短袖與薄襯衫","氣候舒適・適合美食與街區探索",""],
          [20,27,42,1.1,"折疊傘必備","住宿便宜・梅田地下街全室內好逛","梅雨"],
          [24,32,34,1.3,"透氣短袖與防曬","夏季大拍賣・天神祭花火","盛夏"],
          [25,34,28,1.4,"極端高溫避暑","建議安排海遊館與室內商場","酷暑"],
          [22,29,38,1.2,"短袖與雨具","環球影城萬聖節開始了","多雨"],
          [15,23,28,1.3,"薄長袖即可","秋天乾爽涼快・最適合慢慢逛城市",""],
          [10,18,20,1.6,"針織衫配大衣","御堂筋銀杏大道・順遊關西紅葉","秋楓"],
          [5,12,16,1.4,"大衣與圍巾","御堂筋冬季光之饗宴點燈","點燈"]
        ]
      },
      kyoto: {
        id: "kyoto", name: "京都", en: "KYOTO · JAPAN", country: "JP", iata: "KIX", baseFlight: 10500, baseNight: 2300,
        photo: "/assets/cities/kyoto-1200.webp",
        photo640: "/assets/cities/kyoto-640.webp",
        m: [
          [1,9,18,1.1,"防風羽絨大衣","全年最靜謐的古都・偶見雪金閣",""],
          [2,10,22,1.1,"保暖大衣","住宿便宜・北野天滿宮梅花",""],
          [5,14,30,1.7,"洋蔥式穿搭","三月底古都櫻花陸續盛開","花季"],
          [10,20,32,2.1,"薄外套","櫻花開最滿・住宿貴很多","最貴"],
          [15,25,28,1.3,"短袖與薄衫","青楓新綠很美・住宿比櫻花季便宜",""],
          [19,27,44,1.1,"隨身攜帶雨傘","雨中的苔寺特別有味道・人少又便宜","梅雨"],
          [24,33,36,1.4,"防曬與補水","祇園祭盛典・鴨川納涼床","酷暑"],
          [25,34,30,1.4,"避暑穿搭","五山送火・建議清晨走訪寺院","酷暑"],
          [21,29,38,1.3,"輕薄服裝與雨具","人潮相對緩和・偶有秋雨","多雨"],
          [14,23,28,1.4,"薄長袖","慢慢逛最舒服・還沒開始賞楓加價",""],
          [8,17,20,2.2,"毛衣與大衣","紅葉最紅・住宿全年最貴","最貴"],
          [3,11,16,1.5,"大衣與圍巾","十二月初可賞晚楓且人潮減半",""]
        ]
      },
      fukuoka: {
        id: "fukuoka", name: "福岡", en: "FUKUOKA · JAPAN", country: "JP", iata: "FUK", baseFlight: 9500, baseNight: 1900,
        photo: "/assets/cities/fukuoka-1200.webp",
        photo640: "/assets/cities/fukuoka-640.webp",
        m: [
          [4,10,22,1.0,"防風外套","屋台小吃和鍋物・住宿很划算","便宜"],
          [5,11,24,1.0,"保暖大衣","人少好訂房・太宰府梅花季","便宜"],
          [8,15,30,1.4,"長袖搭配風衣","三月底最早迎來滿開的櫻花城市","賞櫻"],
          [12,20,32,1.5,"薄外套","四月中旬後天氣舒服，慢慢逛很輕鬆",""],
          [16,24,28,1.2,"短袖與薄衫","避開黃金週後非常適合短途旅行",""],
          [20,27,46,1.0,"雨具必備","九州梅雨季・適合天神地下街漫遊","梅雨"],
          [25,31,40,1.3,"輕便穿搭與雨具","夏季折扣・博多祇園山笠祭","多雨"],
          [25,32,32,1.3,"防曬避暑","糸島海岸咖啡・留意颱風動態","盛夏"],
          [22,28,36,1.2,"薄衫與雨具","人潮緩和・人氣餐廳候位較短",""],
          [16,23,24,1.2,"薄長袖","一年裡最推薦來福岡吃吃喝喝的時候","推薦"],
          [11,18,22,1.4,"針織衫與外套","太宰府賞楓・微涼夜晚最宜屋台",""],
          [6,12,20,1.3,"大衣與圍巾","博多車站經典聖誕市集",""]
        ]
      },
      hokkaido: {
        id: "hokkaido", name: "北海道", en: "SAPPORO · JAPAN", country: "JP", iata: "CTS", baseFlight: 14500, baseNight: 2400,
        photo: "/assets/cities/hokkaido-1200.webp",
        photo640: "/assets/cities/hokkaido-640.webp",
        m: [
          [-7,-1,32,1.6,"防滑靴與羽絨","頂級粉雪與小樽雪景","雪季"],
          [-6,0,30,2.0,"極寒防風裝備","二月初札幌雪祭，全年最擠最貴","最貴"],
          [-2,4,26,1.3,"防水防滑鞋","春雪滑起來很划算・海鮮正肥",""],
          [3,12,22,1.1,"防風毛衣","四月底櫻花開始開・住宿價錢便宜",""],
          [8,17,22,1.2,"長袖與薄外套","五月初櫻花與芝櫻同步盛開",""],
          [13,22,20,1.2,"短袖配薄外套","全日本唯一沒有梅雨的地方・晴朗涼爽","推薦"],
          [17,26,22,1.9,"短袖與薄衫","富良野薰衣草開最滿","人多"],
          [19,27,26,1.9,"短袖與薄外套","夏天避暑最推薦・夕張哈密瓜季","人多"],
          [14,22,26,1.3,"長袖配薄外套","札幌秋季豐收美食節",""],
          [8,16,26,1.4,"毛衣與外套","北海道大學銀杏・定山溪紅葉","秋楓"],
          [1,8,28,1.1,"羽絨外套","換季人少、房價便宜・白色燈樹節","便宜"],
          [-4,2,32,1.7,"防滑靴與羽絨","慕尼黑聖誕市集・雪場陸續開放","雪季"]
        ]
      },
      okinawa: {
        id: "okinawa", name: "沖繩", en: "OKINAWA · JAPAN", country: "JP", iata: "OKA", baseFlight: 7200, baseNight: 2000,
        photo: "/assets/cities/okinawa-1200.webp",
        photo640: "/assets/cities/okinawa-640.webp",
        m: [
          [15,20,26,1.0,"薄長袖與防風衣","冬季賞鯨季・海景渡假村價格最甜","便宜"],
          [15,20,28,1.1,"長袖防風衣","賞鯨最好的時候・開車環島慢慢玩",""],
          [17,22,30,1.2,"短袖配薄外套","三月底陸續開放海灘水域",""],
          [19,24,30,1.4,"短袖與防曬","梅雨來之前，下水玩最好的時候",""],
          [22,27,46,1.2,"短袖與雨具","沖繩最早進入梅雨季，降雨頻繁","梅雨"],
          [25,30,44,1.3,"短袖與防曬","六月下旬出梅後轉為晴朗藍海","梅雨"],
          [27,32,28,1.9,"泳裝與防曬","海水最清澈・暑假住宿偏貴","人多"],
          [27,32,36,2.0,"防曬並留意氣象","全年颱風機率最高，建議加保不便險","颱風"],
          [26,31,36,1.5,"短袖與防曬","暑假結束人潮漸緩・留意秋颱","多雨"],
          [23,28,26,1.3,"短袖即可","懂玩的人最愛這時候：少颱風、不酷熱","推薦"],
          [20,25,24,1.1,"短袖與薄衫","開車舒服的天氣・適合吃美食跑咖啡廳",""],
          [16,21,24,1.1,"薄長袖","90 分鐘直飛・輕鬆週末海島快閃",""]
        ]
      },
      seoul: {
        id: "seoul", name: "首爾", en: "SEOUL · KOREA", country: "KR", iata: "ICN", baseFlight: 8500, baseNight: 1800,
        photo: "/assets/cities/seoul-1200.webp",
        photo640: "/assets/cities/seoul-640.webp",
        m: [
          [-6,2,14,1.1,"長版羽絨與圍巾","乾冷晴朗・韓國冬季草莓季",""],
          [-3,5,16,1.1,"羽絨與防風衣","避開春節，住宿便宜・街區好逛",""],
          [2,11,20,1.2,"大衣與針織衫","春季時尚上新・晴天率高",""],
          [8,18,22,1.6,"薄長袖配風衣","四月初石村湖與汝矣島櫻花盛開","賞櫻"],
          [13,24,24,1.3,"短袖與薄外套","漢江河畔野餐最佳氣候",""],
          [18,27,32,1.2,"短袖與雨傘","七月雨季還沒來，逛街還是很舒服",""],
          [22,29,52,1.2,"必備雨具","韓國梅雨暴雨期，建議多排室內點","梅雨"],
          [23,30,44,1.3,"輕便穿搭與雨具","濕熱多雨・適合現代百貨與咖啡廳","多雨"],
          [17,26,28,1.3,"薄長袖","避開韓國中秋，天氣清爽舒服",""],
          [10,20,16,1.5,"毛衣與風衣","全年最晴朗乾爽・月底迎來秋楓",""],
          [3,12,18,1.4,"大衣與圍巾","十一月初古宮銀杏與紅葉最美","秋楓"],
          [-3,4,14,1.3,"保暖羽絨與手套","現代百貨與明洞聖誕裝置藝術",""]
        ]
      },
      busan: {
        id: "busan", name: "釜山", en: "BUSAN · KOREA", country: "KR", iata: "PUS", baseFlight: 7500, baseNight: 1600,
        photo: "/assets/cities/busan-1200.webp",
        photo640: "/assets/cities/busan-640.webp",
        m: [
          [0,8,14,1.0,"防風大衣","晴朗少雨・住宿很划算","便宜"],
          [2,10,18,1.0,"保暖外套","人少，海岸膠囊列車輕鬆訂得到","便宜"],
          [6,14,24,1.3,"長袖搭配風衣","三月底海岸櫻花滿開","賞櫻"],
          [11,19,26,1.4,"薄外套","櫻花快謝了・大渚生態公園油菜花",""],
          [15,23,26,1.2,"短袖與薄衫","廣安里海風與無人機展演",""],
          [19,25,34,1.2,"薄衫與雨具","六月上旬氣候尚穩，人潮適中",""],
          [23,28,48,1.4,"雨具必備","梅雨季降雨偏多","梅雨"],
          [24,30,38,1.6,"短袖與防曬","韓國人去海邊度假，人最多","人多"],
          [20,26,32,1.2,"薄衫與雨具","避開中秋連假，海岸散步很舒服",""],
          [14,22,16,1.4,"薄長袖","釜山國際電影節・全年天氣最穩","推薦"],
          [8,17,16,1.3,"毛衣與外套","十一月下旬梵魚寺紅葉季",""],
          [2,10,12,1.2,"防風大衣","全年降雨最少・冬季海鮮最肥美",""]
        ]
      }
    };

    // =========================================================================
    // 4B. CURATED SEASONAL GUIDES (追花 / 追雪 / 追星 / 祭典 / 美食 / 3日行程)
    // =========================================================================
    function getSeasonKey(mIdx) {
      if (mIdx === 11 || mIdx <= 1) return "winter";
      if (mIdx >= 2 && mIdx <= 4) return "spring";
      if (mIdx >= 5 && mIdx <= 7) return "summer";
      return "autumn";
    }

    const SEASON_GUIDES = {
      tokyo: {
        winter: {
          tags: ["冬季折扣", "聖誕點燈", "晴看富士山", "追星聖地"],
          highlights: [
            ["追星・展覽", "澀谷／原宿限定 Pop-up 與東京巨蛋冬季巡演"],
            ["極致夜景", "六本木櫸坂、丸之內香檳金點燈與晴空塔夜景"],
            ["換季折扣", "1 月初百貨新年福袋與 5 折起冬季大拍賣"]
          ],
          spots: [
            ["河口湖・下吉田", "冬季晴天率最高，最容易拍到完整雪頂富士山"],
            ["澀谷 SKY 展望台", "冬日空氣最通透，黃昏直看夕陽與東京鐵塔"],
            ["表參道・代官山", "節慶氛圍濃厚，順逛設計選物與街邊咖啡"]
          ],
          itinerary: [
            ["D1", "淺草雷門 → 晴空塔 → 丸之內聖誕／冬季點燈"],
            ["D2", "河口湖富士山一日遊（富士回遊特急直達）"],
            ["D3", "原宿表參道購物 → 澀谷 SKY 夜景 → 居酒屋"]
          ]
        },
        spring: {
          tags: ["追花賞櫻", "春季甜點", "城市漫步"],
          highlights: [
            ["追花最推薦", "目黑川櫻花河岸夜櫻與千鳥之淵護城河划船"],
            ["限定美食", "全日本春季草莓甜點、櫻花季限定星巴克與伴手禮"],
            ["舒適氣候", "4 月中至 5 月中乾爽微暖，最適合徒步探索下町"]
          ],
          spots: [
            ["中目黑・目黑川", "東京最具代表性的河岸櫻花與文青選物街區"],
            ["新宿御苑", "草皮寬敞、多品種櫻花接著開到 4 月下旬"],
            ["鎌倉・江之島", "春季海風舒服，搭江之電看海喝咖啡超放鬆"]
          ],
          itinerary: [
            ["D1", "新宿御苑賞櫻 → 表參道午茶 → 目黑川夜櫻"],
            ["D2", "鎌倉大佛 → 長谷寺 → 江之電看海日落"],
            ["D3", "築地市場海鮮 → 銀座旗艦店購物 → 東京車站"]
          ]
        },
        summer: {
          tags: ["花火大會", "夏季打折", "室內避暑", "動漫追星"],
          highlights: [
            ["夏日限定", "7 月底隅田川花火大會與江戶川納涼煙火"],
            ["動漫追星", "秋葉原、池袋 Animate 與夏季大型動漫展／音樂祭"],
            ["避暑折扣", "7 月百貨夏季大拍賣，躲進冷氣商場最划算"]
          ],
          spots: [
            ["台場 teamLab Planets", "全室內沉浸式光影展，暴雨酷暑完全不受影響"],
            ["輕井澤 Outlet", "新幹線 70 分鐘上山避暑，氣溫比東京低 5°C"],
            ["下北澤・清澄白河", "室內古著店與精品咖啡廳密集，午後納涼最推薦"]
          ],
          itinerary: [
            ["D1", "豐洲 teamLab → 台場海景商場 → 傍晚看彩虹大橋"],
            ["D2", "輕井澤騎車逛森林教堂＋王子 Outlet 避暑"],
            ["D3", "秋葉原／池袋巡禮 → 銀座百貨夏季折扣採買"]
          ]
        },
        autumn: {
          tags: ["追花賞楓", "金黃銀杏", "秋旬美食"],
          highlights: [
            ["金黃絕景", "明治神宮外苑與東京大學很美銀杏大道"],
            ["近郊追楓", "河口湖紅葉迴廊與高尾山纜車滿山楓紅"],
            ["美食季節", "秋蟹、松茸、栗子蒙布朗與清酒新酒上市"]
          ],
          spots: [
            ["明治神宮外苑", "11 月底至 12 月初整排金黃銀杏隧道必拍"],
            ["河口湖楓葉迴廊", "11 月中旬富士山配火紅楓葉，年度神級構圖"],
            ["六義園夜楓", "江戶迴遊式庭園夜間點燈，古意十足"]
          ],
          itinerary: [
            ["D1", "神宮外苑銀杏 → 青山咖啡 → 六義園夜間賞楓"],
            ["D2", "河口湖紅葉迴廊＋大石公園看富士山一日遊"],
            ["D3", "清澄白河散步 → 日本橋老舖美食 → 銀座購物"]
          ]
        }
      },
      osaka: {
        winter: {
          tags: ["冬季折扣", "御堂筋點燈", "環球影城"],
          highlights: [
            ["冬季點燈", "御堂筋綿延 4 公里光之饗宴與中之島光雕秀"],
            ["便宜又人少", "1–2 月環球影城排隊時間明顯縮短、住宿全年最低"],
            ["暖胃美食", "河豚鍋、黑門市場海鮮與道頓堀熱呼呼章魚燒"]
          ],
          spots: [
            ["日本環球影城 USJ", "任天堂世界與冬季限定聖誕／新年活動"],
            ["梅田空中庭園", "冬夜視野清晰，360 度俯瞰大阪港灣夜景"],
            ["神戶有馬溫泉", "離大阪僅 1 小時，體驗日本三大古湯金之湯"]
          ],
          itinerary: [
            ["D1", "心齋橋冬季折扣 → 道頓堀美食 → 御堂筋點燈"],
            ["D2", "日本環球影城 USJ 全日狂歡（提早入園最穩）"],
            ["D3", "神戶三宮吃神戶牛 → 有馬溫泉半日泡湯"]
          ]
        },
        spring: {
          tags: ["追花賞櫻", "造幣局晚櫻", "美食巡禮"],
          highlights: [
            ["追花雙響", "3 月底大阪城公園滿開、4 月中造幣局八重櫻接著來"],
            ["關西串遊", "住大阪飯店較省錢，搭 30 分鐘電車就能去京都奈良"],
            ["舒服散步", "5 月黃金週後氣候微暖，逛街吃美食最不累"]
          ],
          spots: [
            ["大阪城公園", "3,000 棵櫻花環繞天守閣，西之丸庭園夜櫻必看"],
            ["毛馬櫻之宮公園", "沿大川河岸延伸 4.7 公里櫻花步道，野餐超舒服"],
            ["奈良公園・宇治", "春季小鹿配櫻花、宇治川畔吃道地抹茶甜點"]
          ],
          itinerary: [
            ["D1", "大阪城公園賞櫻 → 天滿橋咖啡 → 心齋橋逛街"],
            ["D2", "奈良餵鹿賞櫻 → 宇治平等院吃抹茶 → 回難波"],
            ["D3", "木津市場早餐 → 梅田百貨購物 → 阿倍野夜景"]
          ]
        },
        summer: {
          tags: ["天神祭花火", "室內商場", "海遊館避暑"],
          highlights: [
            ["日本三大祭", "7 月底大阪天神祭船渡御與奉納煙火盛典"],
            ["全室內動線", "梅田龐大地下城與心齋橋有頂商店街，雨天酷暑免怕"],
            ["親子最推薦", "海遊館吹冷氣看大鯨鯊＋USJ 夏日水花遊行"]
          ],
          spots: [
            ["大阪海遊館", "世界最大級室內水族館，酷暑雨天最佳去處"],
            ["梅田 Grand Front", "連通車站的超大商場群，吹冷氣逛整天"],
            ["神戶港摩賽克廣場", "傍晚吹海風看神戶塔夜景，比大阪市區涼爽"]
          ],
          itinerary: [
            ["D1", "木津市場 → 海遊館＆天保山 → 難波地下街美食"],
            ["D2", "USJ 環球影城夏日限定濕身派對"],
            ["D3", "梅田百貨夏季大拍賣 → 傍晚衝神戶港看海夜景"]
          ]
        },
        autumn: {
          tags: ["萬聖節派對", "御堂筋銀杏", "箕面賞楓"],
          highlights: [
            ["萬聖節狂歡", "9–10 月 USJ 殭屍萬聖節為全亞洲最具規模活動"],
            ["秘境追楓", "箕面瀑布滿山楓紅配特色炸楓葉點心"],
            ["銀杏大道", "11 月底御堂筋整條金黃銀杏接著是聖誕點燈"]
          ],
          spots: [
            ["箕面國定公園", "離梅田僅 30 分鐘電車的很美溪谷賞楓步道"],
            ["勝尾寺", "滿山遍野的紅色達摩不倒翁配楓葉，拍照超震撼"],
            ["中崎町老宅街區", "秋日涼爽最適合穿梭古民家咖啡與選物店"]
          ],
          itinerary: [
            ["D1", "勝尾寺祈福看達摩 → 箕面瀑布賞楓 → 梅田晚餐"],
            ["D2", "USJ 環球影城萬聖節限定日夜場"],
            ["D3", "中崎町文青咖啡 → 心齋橋藥妝採買 → 御堂筋銀杏"]
          ]
        }
      },
      kyoto: {
        winter: {
          tags: ["靜謐古都", "雪金閣", "京都溫泉"],
          highlights: [
            ["夢幻雪景", "1–2 月寒流來襲有機會遇見傳說中的「雪金閣」"],
            ["包場體驗", "全年觀光客最少時期，清晨清水寺與嵐山竹林超清幽"],
            ["京料理暖冬", "湯豆腐、鴨肉鍋與熱騰騰宇治抹茶善哉"]
          ],
          spots: [
            ["金閣寺・貴船神社", "冬日冷冽空氣襯托金閣倒影，貴船積雪點燈極美"],
            ["美山合掌村", "1 月底雪燈廊點燈，比白川鄉更近更清幽"],
            ["錦市場＆新京極", "全程有頂遮風避雨，邊吃京漬物邊買伴手禮"]
          ],
          itinerary: [
            ["D1", "清晨清水寺 → 二年坂咖啡 → 祇園花見小路晚餐"],
            ["D2", "金閣寺 → 嵐山竹林小徑＋渡月橋吃湯豆腐"],
            ["D3", "伏見稻荷千本鳥居 → 宇治抹茶 → 京都車站購物"]
          ]
        },
        spring: {
          tags: ["追花賞櫻", "古寺夜櫻", "青楓新綠"],
          highlights: [
            ["頂級追花", "哲學之道櫻花水渠、醍醐寺垂枝櫻與高台寺夜櫻"],
            ["五月初新綠", "避開 4 月櫻花天價，5 月中旬瑠璃光院青楓美到像畫"],
            ["和服體驗", "春暖花開最適合穿和服漫步鴨川與石塀小路"]
          ],
          spots: [
            ["哲學之道・蹴上鐵道", "京都最經典的櫻花鐵道與水岸散步路線"],
            ["醍醐寺・圓山公園", "百年枝垂櫻王與祇園夜櫻氣氛滿分"],
            ["宇治平等院", "4 月底紫藤花瀑接著來，茶香配古蹟超療癒"]
          ],
          itinerary: [
            ["D1", "蹴上傾斜鐵道 → 哲學之道 → 祇園白川夜櫻"],
            ["D2", "嵐山保津川遊船／小火車 → 天龍寺 → 渡月橋"],
            ["D3", "伏見稻荷 → 宇治品茶 → 鴨川傍晚散步"]
          ]
        },
        summer: {
          tags: ["祇園祭", "鴨川納涼床", "避暑溪谷"],
          highlights: [
            ["千年祭典", "7 月整月祇園祭，山鉾巡行與宵山夜市為日本必看"],
            ["夏夜限定", "鴨川納涼床與貴船川床流水麵，京都獨有避暑美學"],
            ["雨中苔寺", "6 月梅雨季三千院與青蓮院青苔翠綠欲滴，房價最低"]
          ],
          spots: [
            ["貴船神社川床", "坐在溪流上方吃涼麵，體感比京都市區涼 8°C"],
            ["大原三千院", "6 月紫陽花海配百年苔庭，靜謐遠離人潮"],
            ["天橋立・伊根舟屋", "夏季日本海湛藍清澈，搭船餵海鷗看海上木屋"]
          ],
          itinerary: [
            ["D1", "貴船神社川床午餐 → 鞍馬山森林避暑 → 鴨川納涼"],
            ["D2", "清晨伏見稻荷 → 下午京都車站＆河原町吹冷氣逛街"],
            ["D3", "天橋立＆伊根舟屋日本海一日小旅行"]
          ]
        },
        autumn: {
          tags: ["追花賞楓", "寺院夜楓", "秋旬懷石"],
          highlights: [
            ["日本第一追楓", "東福寺通天橋楓海、永觀堂夜楓與清水寺紅葉舞台"],
            ["高 CP 撿尾刀", "12 月初下鴨神社與光明寺仍有滿開晚楓且房價大降"],
            ["美食旬味", "松茸土瓶蒸、丹波黑豆與季節限定栗子甜點"]
          ],
          spots: [
            ["東福寺・永觀堂", "京都紅葉密度最高雙霸主，紅黃交織震撼全場"],
            ["嵐山常寂光寺", "茅草門配滿地紅楓苔蘚，攝影師公認最美機位"],
            ["高雄神護寺", "11 月初最早轉紅的山林古寺，避開下旬人潮"]
          ],
          itinerary: [
            ["D1", "08:00 東福寺 → 清水寺 → 永觀堂很美夜楓"],
            ["D2", "嵐山常寂光寺 → 祐齋亭鏡面紅葉 → 渡月橋"],
            ["D3", "南禪寺水路閣 → 哲學之道 → 河原町伴手禮"]
          ]
        }
      },
      fukuoka: {
        winter: {
          tags: ["屋台美食", "博多聖誕市集", "溫泉泡湯"],
          highlights: [
            ["聖誕氛圍", "12 月博多車站光之街與全九州最美歐洲聖誕市集"],
            ["暖冬美食", "博多牛腸鍋、水炊雞鍋、一蘭總本店與中洲屋台"],
            ["很划算", "1–2 月人少的時候機酒超便宜，機場進市區只要 5 分鐘"]
          ],
          spots: [
            ["中洲・天神屋台", "冷天鑽進路邊布簾吃關東煮與明太子玉子燒"],
            ["由布院・別府溫泉", "搭由布院之森特急進山泡露天風呂看晨霧"],
            ["太宰府天滿宮", "2 月 6,000 棵紅白梅花盛開，順吃現烤梅枝餅"]
          ],
          itinerary: [
            ["D1", "博多車站逛街 → 中洲屋台體驗 → 運河城水舞"],
            ["D2", "由布院之森列車 → 金鱗湖散步 → 溫泉老街"],
            ["D3", "太宰府天滿宮 → 天神地下街藥妝 → 機場 15 分返程"]
          ]
        },
        spring: {
          tags: ["最早賞櫻", "海濱花海", "美食快閃"],
          highlights: [
            ["搶先追花", "3 月下旬全九州率先滿開，舞鶴公園城跡配櫻花超美"],
            ["粉蝶花海", "4 月海之中道海濱公園藍色粉蝶花與鬱金香盛開"],
            ["輕旅行最推薦", "飛行僅 2 小時，週五請假就能輕鬆玩 3 天 2 夜"]
          ],
          spots: [
            ["舞鶴公園・大濠公園", "福岡城跡護城河櫻花倒影，夜櫻燈光很美"],
            ["海之中道海濱公園", "騎單車穿越百萬朵春季花海與動物森林"],
            ["門司港懷舊區", "搭新幹線 15 分鐘吃燒咖哩、拍百年紅磚港灣"]
          ],
          itinerary: [
            ["D1", "舞鶴公園賞櫻 → 大濠公園湖畔咖啡 → 天神逛街"],
            ["D2", "海之中道騎車看粉蝶花 → Lalaport 看 1:1 鋼彈"],
            ["D3", "門司港復古港灣吃燒咖哩 → 博多車站伴手禮"]
          ]
        },
        summer: {
          tags: ["糸島看海", "博多山笠祭", "室內購物"],
          highlights: [
            ["熱血祭典", "7 月上旬博多祇園山笠祭，清晨扛山車氣勢驚人"],
            ["海景咖啡", "糸島白色鳥居與海岸網美咖啡，IG 打卡必訪"],
            ["雨天救星", "天神地下街、博多 AMU 與 Lalaport 全室內好逛"]
          ],
          spots: [
            ["糸島・櫻井二見浦", "海中白色鳥居與夫婦岩，夏天海水藍到發光"],
            ["福岡 Lalaport", "實體大 RX-93ff 牛鋼彈定時表演＋超好逛商場"],
            ["福岡塔・百道海濱", "傍晚吹海風看夕陽，夜景一覽博多灣"]
          ],
          itinerary: [
            ["D1", "天神地下街避暑購物 → 傍晚百道海濱＆福岡塔"],
            ["D2", "糸島一日自駕／包車（夫婦岩、海景早午餐、布丁）"],
            ["D3", "Lalaport 看鋼彈購物 → 博多吃豚骨拉麵返台"]
          ]
        },
        autumn: {
          tags: ["全年最推", "雷山賞楓", "秋日美食"],
          highlights: [
            ["黃金氣候", "10–11 月乾爽晴朗不悶熱，吃喝逛街體感滿分"],
            ["秘境追楓", "糸島雷山千如寺 400 年巨大紅楓樹震撼力十足"],
            ["秋旬海味", "呼子活花枝、明太子與九州和牛燒肉"]
          ],
          spots: [
            ["雷山千如寺", "11 月中旬巨型古楓紅遍寺院，九州必訪紅葉點"],
            ["柳川遊船", "秋風涼爽搭扁舟聽船夫唱歌、品嚐百年鰻魚飯"],
            ["藥院・大名街區", "福岡最時髦的選物店與職人烘焙咖啡聚集地"]
          ],
          itinerary: [
            ["D1", "柳川遊船吃鰻魚飯 → 太宰府天滿宮 → 博多晚餐"],
            ["D2", "雷山千如寺賞楓 → 糸島海邊咖啡廳看夕陽"],
            ["D3", "大名＆藥院選物店巡禮 → 天神採買免稅品"]
          ]
        }
      },
      hokkaido: {
        winter: {
          tags: ["追雪粉雪", "札幌雪祭", "流冰破冰船"],
          highlights: [
            ["世界級追雪", "二世谷、留壽都與星野 Tomamu 頂級乾爽粉雪"],
            ["冬季限定", "2 月初札幌大通公園雪祭、小樽雪燈之路與網走破冰船"],
            ["冰火享受", "零下大雪泡露天溫泉＋狂吃帝王蟹與湯咖哩"]
          ],
          spots: [
            ["小樽運河・天狗山", "雪夜煤油燈倒映運河，電影《情書》浪漫雪景"],
            ["旭山動物園", "12–3 月限定「企鵝雪地散步」，近距離萌翻全場"],
            ["二世谷／星野度假村", "滑雪初學者也能輕鬆體驗雪地香蕉船與冰之教堂"]
          ],
          itinerary: [
            ["D1", "札幌市區 → 白色戀人公園 → 狸小路吃湯咖哩"],
            ["D2", "旭山動物園看企鵝散步 → 美瑛聖誕樹雪原"],
            ["D3", "小樽運河雪景＋甜點老街 → 札幌成吉思汗烤肉"]
          ]
        },
        spring: {
          tags: ["最晚賞櫻", "芝櫻花毯", "避開梅雨"],
          highlights: [
            ["壓軸追花", "4 月底至 5 月初日本最晚賞櫻，錯過本州來這補看"],
            ["滿山粉紅", "5 月中下旬道東芝櫻與鬱金香花海超壯觀"],
            ["超高 CP", "4 月底避開黃金週，房價只有雪祭和暑假的一半"]
          ],
          spots: [
            ["函館五稜郭公園", "星形護城河開滿 1,600 棵粉色櫻花，登塔俯瞰必看"],
            ["札幌圓山公園", "在地人櫻花樹下烤成吉思汗烤肉的獨特文化"],
            ["登別地獄谷溫泉", "春寒微涼泡硫磺溫泉，火山谷地貌震撼"]
          ],
          itinerary: [
            ["D1", "札幌圓山公園＆北海道神宮賞櫻 → 大通公園"],
            ["D2", "小樽海岸散步 → 余市威士忌酒廠微醺見學"],
            ["D3", "登別地獄谷一日溫泉＋熊牧場 → 返札幌吃海鮮"]
          ]
        },
        summer: {
          tags: ["追花薰衣草", "避暑天堂", "無梅雨季"],
          highlights: [
            ["6月神級氣候", "全日本唯一沒有梅雨季！晴朗乾爽又涼快"],
            ["紫色花海", "7 月中富良野富田農場薰衣草與美瑛拼布之路最擠最貴的時候"],
            ["夏日限定", "夕張哈密瓜吃到飽、海膽產季與大通公園露天啤酒節"]
          ],
          spots: [
            ["富良野・富田農場", "7 月中旬整片紫色薰衣草與七彩花田最美時刻"],
            ["美瑛青池・四季彩之丘", "蒂芬妮藍湖水與起伏丘陵花毯，隨手拍都像桌布"],
            ["積丹半島神威岬", "6–8 月限定積丹藍海景＋現剖馬糞海膽丼"]
          ],
          itinerary: [
            ["D1", "札幌大通公園 → 場外市場吃海膽哈密瓜 → 藻岩山夜景"],
            ["D2", "富良野富田農場 → 美瑛青池 → 四季彩之丘一日遊"],
            ["D3", "積丹半島看海吃海膽 → 小樽運河傍晚散步"]
          ]
        },
        autumn: {
          tags: ["最早賞楓", "北大銀杏", "秋蟹美食祭"],
          highlights: [
            ["全日本最早楓", "9 月中大雪山搶先轉紅、10 月底札幌市區楓葉銀杏滿開"],
            ["美食嘉年華", "9 月札幌秋季豐收節，一次吃遍全北海道和牛海產"],
            ["泡湯賞楓", "定山溪溫泉溪谷紅楓配露天溫泉，房價比京都甜太多"]
          ],
          spots: [
            ["北海道大學銀杏大道", "10 月底至 11 月初 70 棵金黃銀杏隧道美翻"],
            ["定山溪・豐平峽水壩", "離札幌 1 小時，滿山楓紅映照碧綠水庫"],
            ["大沼國定公園", "道南湖光山色配秋楓，適合慢節奏騎車散步"]
          ],
          itinerary: [
            ["D1", "北海道大學銀杏大道 → 中島公園賞楓 → 螃蟹料理"],
            ["D2", "豐平峽水壩賞楓 → 定山溪溫泉泡湯一日遊"],
            ["D3", "小樽運河秋景 → 札幌二條市場海鮮丼 → 採買伴手禮"]
          ]
        }
      },
      okinawa: {
        winter: {
          tags: ["冬季賞鯨", "最早櫻花", "海島高CP"],
          highlights: [
            ["冬季限定", "1–3 月出海近距離看座頭鯨躍出海面，成功率極高"],
            ["日本最早櫻", "1 月底名護與今歸仁城跡緋寒櫻盛開，全台最早賞櫻"],
            ["便宜又人少", "五星海景度假村房價打對折，1.5 小時直飛超輕鬆"]
          ],
          spots: [
            ["慶良間海域賞鯨", "從那霸搭船 40 分鐘追座頭鯨，冬季必玩體驗"],
            ["美麗海水族館", "黑潮之海巨型鯨鯊水槽，不受海風影響"],
            ["美國村・港川外人住宅", "微涼氣候散步逛美式古著與水果塔名店超舒服"]
          ],
          itinerary: [
            ["D1", "那霸租車 → 港川外人住宅甜點 → 美國村看夕陽"],
            ["D2", "上午出海賞鯨體驗 → 下午 Parco City 海景商場購物"],
            ["D3", "美麗海水族館 → 古宇利島吃蝦蝦飯 → 國際通阿古豬"]
          ]
        },
        spring: {
          tags: ["開海玩水", "梅雨前最好的時候", "海景自駕"],
          highlights: [
            ["搶先玩海", "3 月底陸續開放海灘，4 月溫暖不酷熱最適合浮潛"],
            ["避開酷暑", "比 7–8 月涼爽許多且無颱風干擾，親子自駕最穩"],
            ["花季彩蛋", "4 月伊江島百萬朵鐵砲百合花海盛開"]
          ],
          spots: [
            ["青之洞窟浮潛", "春季海水清澈見底，欣賞夢幻藍光與熱帶魚"],
            ["古宇利島・心形岩", "開車馳騁跨海大橋，拍果凍色漸層海景"],
            ["瀨長島純白露台", "離機場 15 分鐘，邊吃幸福鬆餅邊看飛機起降"]
          ],
          itinerary: [
            ["D1", "瀨長島吃鬆餅看海 → 國際通屋台村晚餐"],
            ["D2", "青之洞窟浮潛 → 殘波岬燈塔 → 美國村海景飯店"],
            ["D3", "古宇利大橋＆蝦蝦飯 → 美麗海水族館 → 燒肉琉球之牛"]
          ]
        },
        summer: {
          tags: ["湛藍海島", "水上活動", "夏日祭典"],
          highlights: [
            ["極致果凍海", "6 月底出梅後至 7 月海水最清澈透明，跳島最推薦"],
            ["熱帶體驗", "慶良間跳島潛水、透明獨木舟與海灘夕陽 BBQ"],
            ["先提醒你", "8 月颱風機率高，務必安排室內商場與水族館備案"]
          ],
          spots: [
            ["渡嘉敷島／座間味島", "搭船 1 小時直達世界級「慶良間藍」無人沙灘"],
            ["備瀨福木林道", "翠綠林蔭遮陽騎單車，直通退潮珊瑚礁海灘"],
            ["浦添 Parco City", "正午避暑吹冷氣最推薦，無敵海景美食街＋免稅購物"]
          ],
          itinerary: [
            ["D1", "泊港搭船慶良間跳島浮潛 → 晚上那霸吃石垣牛燒肉"],
            ["D2", "美麗海水族館 → 備瀨福木林道騎車 → 恩納海景泳池"],
            ["D3", "Parco City 吹冷氣購物 → 瀨長島日落收尾"]
          ]
        },
        autumn: {
          tags: ["內行最推", "少颱風戲水", "慢活自駕"],
          highlights: [
            ["年度神月", "10 月少颱風、不暴曬且仍可下水，內行人最愛這段時間"],
            ["海島咖啡", "11 月涼爽微風最適合南城市懸崖海景咖啡巡禮"],
            ["人潮減半", "暑假結束後知名餐廳與渡假村都好訂很多"]
          ],
          spots: [
            ["南城市濱邊茶屋", "坐窗邊聽海浪喝冰咖啡，慢活氛圍滿分"],
            ["玉泉洞・沖繩世界", "壯觀鐘乳石洞與熱血沖繩太鼓秀，雨天也好玩"],
            ["瀨底島沙灘", "人少水清的白沙灘，秋日夕陽溫柔不刺眼"]
          ],
          itinerary: [
            ["D1", "玉泉洞鐘乳石 → 南城市海景咖啡廳 → 國際通"],
            ["D2", "瀨底島玩水 → 美麗海水族館 → 古宇利島日落"],
            ["D3", "美國村早午餐 → Ashibinaa Outlet 採買 → 還車返台"]
          ]
        }
      },
      seoul: {
        winter: {
          tags: ["追星巡禮", "冬季草莓", "聖誕打卡", "滑雪體驗"],
          highlights: [
            ["追星最忙季", "年末歌謠大戰、頒獎典禮、偶像生日應援咖啡廳滿街都是"],
            ["打卡天花板", "汝矣島現代百貨與新世界百貨超浮誇冬季聖誕裝置"],
            ["冬季限定", "零下吃烤肉喝雪濃湯、飯店草莓自助下午茶與近郊滑雪"]
          ],
          spots: [
            ["聖水洞・漢南洞", "最新韓星同款潮牌旗艦店與限定 Pop-up 快閃總部"],
            ["汝矣島現代百貨", "全室內空中花園百貨，避寒逛爆韓國設計師品牌"],
            ["洪川大明／伊利希安", "首爾出發 1.5 小時就能體驗一日滑雪＋採草莓"]
          ],
          itinerary: [
            ["D1", "聖水洞 Pop-up 逛街 → 漢南洞咖啡 → 明洞聖誕燈飾"],
            ["D2", "首爾近郊一日滑雪＋韓國大草莓園現採體驗"],
            ["D3", "汝矣島現代百貨購物 → 弘大追星應援店＆韓式烤肉"]
          ]
        },
        spring: {
          tags: ["追花賞櫻", "漢江野餐", "春裝購物"],
          highlights: [
            ["高 CP 追花", "4 月初石村湖、汝矣島與延南洞櫻花滿開，比日本便宜"],
            ["韓劇儀式感", "5 月氣候神舒服，必去漢江公園鋪野餐墊叫炸雞泡麵"],
            ["追星＆逛街", "HYBE／SM／JYP 大樓巡禮＋聖水洞春裝新上市"]
          ],
          spots: [
            ["蠶室石村湖", "樂天世界城堡倒映環湖櫻花，日夜都超好拍"],
            ["汝矣島漢江公園", "賞櫻＋體驗漢江現煮拉麵機與外送韓式炸雞"],
            ["景福宮・北村韓屋", "春暖最適合穿韓服拍古宮粉櫻與紅牆"]
          ],
          itinerary: [
            ["D1", "景福宮韓服賞櫻 → 安國站爆紅貝果 → 益善洞韓屋"],
            ["D2", "石村湖櫻花環湖 → 樂天世界塔 → 聖水洞晚餐"],
            ["D3", "汝矣島漢江野餐 → 弘大／延南洞逛街與追星打卡"]
          ]
        },
        summer: {
          tags: ["水彈音樂節", "追星演唱會", "百貨避雨"],
          highlights: [
            ["追星狂歡", "7–8 月 Waterbomb 水彈音樂節與韓團夏季巡演最擠的時候"],
            ["室內爽玩", "7 月梅雨季直接排現代百貨、COEX 星空圖書館與汗蒸幕"],
            ["消暑美食", "雪冰哈密瓜刨冰、水冷麵與三伏天人蔘雞湯"]
          ],
          spots: [
            ["江南 COEX 商場", "星空圖書館、水族館與百間美食全室內連通"],
            ["聖水洞＆林蔭道", "躲進冷氣十足的風格選物店與網美冰品店"],
            ["清溪川・盤浦大橋", "夏夜吹涼風看盤浦彩虹噴泉燈光秀"]
          ],
          itinerary: [
            ["D1", "COEX 星空圖書館 → 江南逛街 → 盤浦大橋月光噴泉"],
            ["D2", "聖水洞旗艦店＆雪冰 → 龍山汗蒸幕放鬆排汗"],
            ["D3", "汝矣島現代百貨避雨購物 → 弘大夜市吃宵夜"]
          ]
        },
        autumn: {
          tags: ["全年最美", "古宮銀杏", "追楓秘境"],
          highlights: [
            ["神級氣候", "10 月晴天率全年最高、乾爽涼快，逛街走路零負擔"],
            ["古宮追楓", "11 月初景福宮、德壽宮石牆路與南山公園金黃火紅交錯"],
            ["近郊大景", "南怡島水杉大道與內藏山滿山楓紅，CP 值大勝京都"]
          ],
          spots: [
            ["德壽宮石牆路・三清洞", "金黃銀杏落葉配古宮紅牆，韓劇最愛取景地"],
            ["天空公園粉黛亂子草", "10 月滿山芒草與粉紅草海，黃昏逆光美到像電影"],
            ["南怡島・晨靜樹木園", "首爾近郊最經典的秋日水杉楓葉一日遊"]
          ],
          itinerary: [
            ["D1", "德壽宮銀杏 → 景福宮 → 三清洞＆北村秋色散步"],
            ["D2", "南怡島＋江村鐵道自行車秋楓一日遊"],
            ["D3", "天空公園粉紅草海 → 弘大採買秋裝 → 韓牛燒肉"]
          ]
        }
      },
      busan: {
        winter: {
          tags: ["晴朗避寒", "海雲台點燈", "海鮮帝王蟹"],
          highlights: [
            ["乾爽暖冬", "比首爾暖 5–6°C 且全年降雨最少，冬天看海超晴朗"],
            ["冬季慶典", "海雲台沙灘光之慶典與五星汗蒸幕 Spa Land 泡湯"],
            ["肥美海味", "機張市場現挑松葉蟹／帝王蟹＋熱呼呼豬肉湯飯"]
          ],
          spots: [
            ["海雲台天空膠囊列車", "人少的時候最好預約！沿海岸懸崖看蔚藍冬海"],
            ["Centum City Spa Land", "世界最大百貨內的五星級汗蒸幕，暖身超享受"],
            ["機張市場・海東龍宮寺", "海上懸崖古寺配現蒸松葉蟹大餐"]
          ],
          itinerary: [
            ["D1", "海雲台膠囊列車 → 青沙浦烤貝 → 海雲台冬季點燈"],
            ["D2", "海東龍宮寺 → 機張市場吃長腳蟹 → Spa Land 汗蒸幕"],
            ["D3", "甘川洞文化村 → 南浦洞吃豬肉湯飯 → 樂天超市採買"]
          ]
        },
        spring: {
          tags: ["追花賞櫻", "鎮海櫻花季", "油菜花海"],
          highlights: [
            ["韓國第一追花", "3 月底海雲台迎月路、三樂生態公園綿延數公里櫻花道"],
            ["必衝近郊", "搭車 55 分鐘直達鎮海余佐川＆慶和火車站櫻花隧道"],
            ["雙花齊放", "4 月初大渚生態公園超遼闊黃色油菜花海配櫻花"]
          ],
          spots: [
            ["海雲台迎月路・三樂公園", "山海櫻花與河岸粉紅隧道，美到不用濾鏡"],
            ["鎮海軍港節（3月底–4月初）", "全韓國最大規模櫻花慶典，鐵道配花海必朝聖"],
            ["廣安里海灘", "春風吹拂看廣安大橋與週六夜間無人機秀"]
          ],
          itinerary: [
            ["D1", "三樂公園櫻花道 → 西面商圈逛街 → 廣安里無人機秀"],
            ["D2", "鎮海櫻花節一日遊（余佐川＋慶和車站）"],
            ["D3", "海雲台迎月路 → 膠囊列車 → 白淺灘文化村海景咖啡"]
          ]
        },
        summer: {
          tags: ["海灘渡假", "無人機秀", "室內汗蒸幕"],
          highlights: [
            ["海島渡假感", "海雲台與廣安里海灘開放，滿滿海景酒吧與水上活動"],
            ["夜生活亮點", "每週六廣安里大型無人機燈光秀＋The Bay 101 夜景"],
            ["雨天備案", "7 月梅雨直接躲進新世界百貨、樂天 Outlet 與汗蒸幕"]
          ],
          spots: [
            ["白淺灘文化村", "韓國版聖托里尼，挑間海景咖啡廳吹冷氣看海"],
            ["BUSAN X the SKY", "99 樓全球最高星巴克，俯瞰整個海雲台海岸線"],
            ["松島海上纜車", "搭透明水晶車廂橫跨碧藍海灣"]
          ],
          itinerary: [
            ["D1", "海雲台海灘 → X the SKY 99樓星巴克 → 夜間遊艇看煙火"],
            ["D2", "白淺灘海景咖啡 → 松島海上纜車 → 札嘎其海鮮"],
            ["D3", "新世界百貨＆Spa Land 吹冷氣 → 西面採買"]
          ]
        },
        autumn: {
          tags: ["釜山電影節", "千年古寺賞楓", "慶州古都"],
          highlights: [
            ["影迷盛事", "10 月釜山國際電影節（BIFF），星光熠熠且天氣全年最穩"],
            ["追楓最推薦", "11 月中下旬梵魚寺與金井山城滿山紅葉，房價極便宜"],
            ["順遊古都", "搭車 50 分鐘進慶州看佛國寺紅楓與皇理團路韓屋"]
          ],
          spots: [
            ["梵魚寺", "釜山最具代表性的千年山寺，11 月下旬楓葉紅透古瓦"],
            ["慶州佛國寺・皇理團路", "世界遺產古寺楓葉＋時髦韓屋咖啡街一日搞定"],
            ["海雲台藍線公園", "秋高氣爽散步海岸木棧道，陽光柔和超好拍"]
          ],
          itinerary: [
            ["D1", "海雲台海岸列車 → 青沙浦咖啡 → 廣安里夕陽夜景"],
            ["D2", "慶州一日遊（佛國寺賞楓＋大陵苑＋皇理團路）"],
            ["D3", "梵魚寺賞楓 → 溫泉場吃東萊蔥餅 → 南浦洞購物"]
          ]
        }
      }
    };

    // =========================================================================
    // MONTH GUIDES: per-month overrides (batch 1, 2026-12-07)
    // Lookup order in renderGuide: MONTH_GUIDES[city][monthIdx] -> SEASON_GUIDES
    // =========================================================================
    const MONTH_GUIDES = {
      tokyo: {
        0: {
          tags: ["初詣人潮", "成人之日三連休", "乾冷晴天"],
          note: "整個 1 月平均住宿約平常價錢的 1.1 倍，但 1/1–3 初詣人潮人最多、住宿約 2.2 倍，熱門神社排隊以小時計；1/9–11 成人之日三連休約 1.5 倍，日本國內出遊也偏多。月中後才相對平穩。",
          highlights: [
            ["初詣文化", "元旦起三天明治神宮與淺草寺參拜人潮破百萬，清晨或傍晚前往最不用排隊"],
            ["福袋折扣", "1 月初百貨新春福袋與冬季大拍賣接著來，銀座與新宿折扣最有感"],
            ["晴空萬里", "1 月降雨率僅約 14%，乾冷晴天最適合登高看富士山與夜景"]
          ],
          spots: [
            ["明治神宮", "初詣人氣第一的森林神社，避開元旦正午、清晨參拜最清幽"],
            ["江之島・湘南寶石", "冬季點燈持續至 2 月下旬，海島燈海配夕陽富士山一次看個夠"],
            ["谷中銀座", "下町商店街年始氣氛濃厚，邊吃炸物邊逛老舖最有年味"]
          ],
          itinerary: [
            ["D1", "明治神宮初詣 → 表參道福袋購物 → 澀谷夜景"],
            ["D2", "江之島湘南寶石點燈 → 鎌倉小町通 → 橫濱中華街晚餐"],
            ["D3", "谷中銀座散步 → 上野博物館 → 阿美橫町採買"]
          ]
        },
        1: {
          tags: ["河津櫻先行", "梅花季", "春節最擠的時候"],
          note: "台灣春節 2/4–10 機票全年最貴，東京當地人潮正常、住宿沒跟著漲；想省機票錢避開這週，2 月中下旬河津櫻與梅花接著來。",
          highlights: [
            ["早櫻先行", "伊豆河津櫻 2 月上旬起開花、2 月下旬開最滿，比染井吉野早一個月"],
            ["梅花滿開", "湯島天滿宮梅祭 2 月開始，學問之神配白梅紅梅正是時候"],
            ["春節先避開", "2/4–10 台灣春節連假，熱門景點與機票同步最擠的時候，能閃就閃"]
          ],
          spots: [
            ["伊豆河津町", "河津川兩岸 850 棵河津櫻粉紅長廊，搭踊子號特急一日可達"],
            ["湯島天滿宮", "梅祭期間境內梅香四溢，順逛上野與御徒町老街"],
            ["藏前", "隅田川畔的職人與咖啡街區，冬日午後散步最舒服"]
          ],
          itinerary: [
            ["D1", "伊豆河津櫻一日遊（河津川散步＋溫泉足湯）"],
            ["D2", "湯島天滿宮梅祭 → 上野公園 → 御徒町居酒屋"],
            ["D3", "藏前咖啡巡禮 → 淺草寺 → 晴空塔夜景"]
          ]
        },
        4: {
          tags: ["黃金週後段", "神田祭大祭年", "新綠季"],
          note: "整個 5 月平均住宿約平常價錢的 1.2 倍，但 5/1–5 仍是黃金週最擠的時候、住宿約 2.3 倍；5/6 後人潮與價格同步回落，又逢兩年一度神田祭大祭年（5 月中旬），是全月最好的時候。",
          highlights: [
            ["神田祭大祭", "2027 年逢奇數年大祭，5 月中旬神輿巡行穿越日本橋與秋葉原"],
            ["三社祭接著來", "淺草三社祭 5 月中旬登場，江戶三大祭的熱鬧在同一週接著來"],
            ["新綠與杜鵑", "5 月上旬根津神社杜鵑苑開最滿，庭園新綠取代櫻花成為主角"]
          ],
          spots: [
            ["神田明神", "神田祭總本社，祭典期間神輿與山車齊聚，秋葉原旁順遊最方便"],
            ["根津神社", "杜鵑花祭 5 月上旬快結束，千本鳥居配杜鵑花海是春季名景"],
            ["高尾山", "新綠登山季，纜車上山後沿藥王院步道散步，空氣清新不悶熱"]
          ],
          itinerary: [
            ["D1", "神田明神看祭典 → 日本橋老舖 → 銀座購物"],
            ["D2", "淺草三社祭 → 隅田川散步 → 晴空塔"],
            ["D3", "高尾山新綠健行 → 新宿晚餐 → 澀谷夜景"]
          ]
        },
        5: {
          tags: ["梅雨季", "紫陽花", "房價低點"],
          note: "6 月進入梅雨，降雨率約 44%，但整個 6 月平均住宿回到平常價錢的 1.1 倍低點；台灣端午請 2 休 5（6/5–9）那幾天約 1.2 倍、旅客稍多，月中後反而最清靜。",
          highlights: [
            ["紫陽花季", "6 月鎌倉明月院與白山神社紫陽花滿開，雨中花色更鮮明"],
            ["梅雨備案", "雨天把行程切給美術館與百貨，東京室內景點密度全日本最高"],
            ["價格甜點", "梅雨季住宿與機票同步鬆動，是上半年最容易撿到便宜的月份"]
          ],
          spots: [
            ["鎌倉明月院", "「紫陽花寺」6 月整片藍紫花海，開門前抵達避開人潮"],
            ["白山神社", "文京紫陽花祭 6 月上中旬開始，境內 3,000 株紫陽花免費參觀"],
            ["國立新美術館", "六本木波浪玻璃建築，雨天看展加咖啡廳可耗半天"]
          ],
          itinerary: [
            ["D1", "鎌倉明月院紫陽花 → 長谷寺 → 江之電看海"],
            ["D2", "白山神社紫陽花祭 → 谷根千散步 → 上野晚餐"],
            ["D3", "國立新美術館 → 六本木購物 → 東京鐵塔夜景"]
          ]
        },
        7: {
          tags: ["盂蘭盆返鄉潮", "神宮外苑花火", "酷暑對策"],
          note: "整個 8 月平均住宿約平常價錢的 1.4 倍，8/13–16 盂蘭盆節日本全國返鄉旅遊，那幾天住宿約 2.2 倍且新幹線指定席難搶；8 月下旬人潮退去後出發最划算。",
          highlights: [
            ["花火接著來", "神宮外苑花火大會 8 月上旬預定舉行，球場與夜空同框是東京招牌"],
            ["深川八幡祭", "8 月中旬富岡八幡宮例大祭，神輿淋水巡行清涼又熱鬧"],
            ["颱風留意", "8 月太平洋颱風接近機率上升，行程保留彈性並加保旅遊不便險"]
          ],
          spots: [
            ["明治神宮外苑", "花火主場周邊，傍晚先逛青山再往球場方向移動卡位"],
            ["富岡八幡宮・深川", "下町祭典氛圍濃厚，順吃深川飯與老舖和菓子"],
            ["奧多摩", "電車約 1.5 小時抵達的溪谷秘境，避暑玩水比市區涼爽許多"]
          ],
          itinerary: [
            ["D1", "青山散步 → 神宮外苑花火 → 六本木夜景"],
            ["D2", "富岡八幡宮祭典 → 清澄白河咖啡 → 錦系町晚餐"],
            ["D3", "奧多摩溪谷避暑一日遊 → 新宿採買"]
          ]
        },
        8: {
          tags: ["敬老三連休", "彼岸花", "秋雨季"],
          note: "9/18–20 日本敬老之日三連休，台灣中秋請 2 休 5（9/11–15）也帶來一波旅客；9 月下旬兩波人潮退去後，房價與天氣同步轉好。",
          highlights: [
            ["彼岸花海", "9 月中下旬巾着田曼珠沙華開最滿，500 萬株紅花鋪滿河岸林間"],
            ["秋裝上市", "9 月百貨秋裝與限定甜點上架，初秋購物季正式開跑"],
            ["秋雨對策", "9 月降雨率約 42%，行程排一兩個室內備案，午後陣雨不掃興"]
          ],
          spots: [
            ["巾着田曼珠沙華公園", "埼玉日高市的彼岸花名所，開最滿的時候建議平日清晨前往"],
            ["清澄庭園", "池泉迴遊庭園初秋清幽，順逛清澄白河精品咖啡街"],
            ["自由之丘", "雜貨與甜點小店密集的住宅街區，雨天逛街也從容"]
          ],
          itinerary: [
            ["D1", "巾着田彼岸花一日遊 → 池袋晚餐"],
            ["D2", "清澄庭園 → 清澄白河咖啡巡禮 → 日本橋老舖"],
            ["D3", "自由之丘雜貨散步 → 澀谷秋裝採買 → 居酒屋"]
          ]
        },
        9: {
          tags: ["體育三連休撞國慶", "秋高氣爽", "東京影展"],
          note: "整個 10 月平均住宿約平常價錢的 1.3 倍，10/9–11 日本體育之日三連休與台灣國慶連假完全重疊，那幾天住宿約 1.9 倍；10/23–25 台灣光復連假約 1.4 倍、人潮次之，月中平日最舒服。",
          highlights: [
            ["連假撞在一起", "10/9–11 台日連假疊加，熱門景點與飯店同步最擠的時候，能避則避"],
            ["秋旬美食", "秋刀魚、栗子與新米上市，10 月是東京餐桌最豐盛的月份"],
            ["影展之秋", "東京國際影展 10 月下旬預定舉行，六本木周邊星光與展映熱鬧"]
          ],
          spots: [
            ["高尾山", "秋日登山氣候最佳，山頂展望台晴天可遠眺富士山"],
            ["日比谷公園", "市中心綠洲秋色漸濃，順逛銀座與丸之內街區"],
            ["橫濱港未來", "海風涼爽的港灣散步，紅磚倉庫與摩天輪夜景經典"]
          ],
          itinerary: [
            ["D1", "高尾山秋日健行 → 新宿晚餐 → 澀谷夜景"],
            ["D2", "日比谷公園 → 銀座秋旬美食 → 東京車站"],
            ["D3", "橫濱港未來散步 → 中華街晚餐 → 夜景收尾"]
          ]
        },
        11: {
          tags: ["聖誕點燈", "行憲連假", "跨年店休"],
          note: "12 月點燈季整個 12 月平均住宿約平常價錢的 1.5 倍，台灣行憲連假 12/24–26 那幾天約 1.7 倍、旅客集中；12/29 起日本新年假期多數個人店公休，跨年行程要先確認營業時間。",
          highlights: [
            ["點燈最擠的時候", "丸之內香檳金、惠比壽水晶燈與六本木櫸坂 12 月全數亮起"],
            ["聖誕市集", "日比谷公園與外苑的聖誕市集 12 月熱鬧開市，熱紅酒配德式香腸"],
            ["跨年先避開", "12/29–1/3 神社初詣人潮與店休並存，餐廳訂位務必提早"]
          ],
          spots: [
            ["惠比壽花園廣場", "バカラ水晶吊燈每年 11 月下旬至 1 月中旬點燈，浪漫指標"],
            ["丸之內仲通", "香檳金燈海綿延整條街，順逛東京車站與皇居外苑"],
            ["台場海濱公園", "彩虹大橋冬季點燈配自由女神像，夜景與購物一次滿足"]
          ],
          itinerary: [
            ["D1", "丸之內點燈 → 東京車站聖誕市集 → 銀座夜逛"],
            ["D2", "惠比壽水晶燈 → 代官山選物 → 澀谷點燈夜景"],
            ["D3", "台場海濱 → 豐洲市場 → 晴空塔跨年夜景"]
          ]
        },
        2: {
          tags: ["三月下旬滿開", "春分三連休", "草莓季快結束"],
          note: "整個 3 月平均住宿約平常價錢的 1.6 倍，滿開約落在 3 月底，恰與日本春分三連休（3/20–22）前後重疊，那幾天約 2.1 倍，訂房與賞櫻名店都要提早。",
          highlights: [
            ["開花倒數", "染井吉野 3 月下旬開花、月底滿開，早鳥可先看河津櫻與寒緋櫻"],
            ["春分人潮", "3/20–22 日本三連休，國內旅客出遊，熱門景點與新幹線偏擠"],
            ["春季甜點", "草莓季快結束了，櫻花限定甜點與伴手禮 3 月中旬起陸續上架"]
          ],
          spots: [
            ["上野恩賜公園", "3 月底櫻花隧道成形，博物館與動物園可排同一天"],
            ["千鳥之淵", "護城河櫻花倒影經典機位，滿開週末建議清晨抵達"],
            ["目黑川", "河岸夜櫻點燈約 3 月下旬開始，順逛中目黑選物店"]
          ],
          itinerary: [
            ["D1", "上野公園賞櫻 → 國立博物館 → 阿美橫町晚餐"],
            ["D2", "千鳥之淵清晨賞櫻 → 皇居東御苑 → 銀座甜點巡禮"],
            ["D3", "中目黑目黑川夜櫻 → 代官山咖啡 → 澀谷購物"]
          ]
        },
        3: {
          tags: ["櫻吹雪", "清明連假", "月中相對平穩"],
          note: "4/3–6 台灣清明連假與月底黃金週（4/29 起）是兩波最擠的時候，4 月中旬出發房價與人潮都明顯緩和。",
          highlights: [
            ["櫻吹雪", "4 月初花瓣隨風落下如雪，千鳥之淵護城河面鋪滿粉色"],
            ["連假夾擊", "清明連假台灣旅客集中，4/29 起日本黃金週接著來，整月住宿約 1.8 倍"],
            ["新綠登場", "4 月中下旬櫻花退場，庭園新綠與藤花接著來，慢慢逛很悠閒"]
          ],
          spots: [
            ["新宿御苑", "多品種櫻花接著來到 4 月下旬，草皮野餐不輸滿開期"],
            ["濱離宮恩賜庭園", "櫻花與高樓同框，4 月中後新綠與油菜花更出色"],
            ["龜戶天神社", "4 月中下旬紫藤滿開，藤棚配晴空塔是春季限定構圖"]
          ],
          itinerary: [
            ["D1", "新宿御苑賞櫻野餐 → 明治神宮 → 原宿表參道"],
            ["D2", "濱離宮庭園 → 築地場外市場 → 銀座購物"],
            ["D3", "龜戶天神紫藤 → 晴空塔 → 淺草夜散步"]
          ]
        },
        6: {
          tags: ["隅田川花火", "夏季折扣", "海之日三連休"],
          note: "隅田川花火預定 7 月底週六（7/31）舉行，當日淺草周邊交通管制；7/17–19 海之日三連休日本國內人潮也偏多。",
          highlights: [
            ["花火之夜", "7/31 隅田川花火大會，兩萬發煙火照亮晴空塔，河岸需提早卡位"],
            ["百貨折扣", "7 月上旬夏季大拍賣開跑，服飾 5 折起，避暑購物兩相宜"],
            ["梅雨快結束", "7 月中旬前仍潮濕多雨，下旬轉晴後氣溫直逼 30°C"]
          ],
          spots: [
            ["淺草・隅田川", "花火主場河岸，建議下午先逛淺草寺再往河邊移動"],
            ["豐洲 teamLab", "全室內沉浸展覽，午後雷陣雨或酷暑時的最佳備案"],
            ["下北澤", "古著與小劇場街區，傍晚逛最舒服，順吃湯咖哩"]
          ],
          itinerary: [
            ["D1", "淺草寺 → 隅田川河岸卡位看花火 → 晴空塔夜景"],
            ["D2", "豐洲市場早餐 → teamLab → 台場海濱散步"],
            ["D3", "下北澤古著巡禮 → 澀谷百貨折扣 → 居酒屋收尾"]
          ]
        },
        10: {
          tags: ["神宮外苑銀杏", "冬季點燈剛亮起", "勤勞感謝連假"],
          note: "整個 11 月平均住宿約平常價錢的 1.6 倍，11/21–23 日本勤勞感謝三連休撞上楓葉最紅，那幾天住宿約 2.3 倍；銀杏最佳觀賞期約 11 月下旬。",
          highlights: [
            ["金黃大道", "明治神宮外苑銀杏 11 月下旬轉金，兩排樹冠形成黃色隧道"],
            ["點燈剛亮起", "丸之內與六本木冬季點燈 11 月中旬陸續亮起，夜景季開跑"],
            ["楓紅近郊", "河口湖楓葉迴廊 11 月中旬開最滿，富士山配紅葉一日可達"]
          ],
          spots: [
            ["明治神宮外苑", "銀杏大道清晨人最少，順逛青山與表參道咖啡"],
            ["六義園", "江戶庭園夜楓點燈 11 月下旬開始，紅葉倒映池面"],
            ["河口湖大石公園", "楓葉與富士山同框，搭富士回遊特急直達最省時"]
          ],
          itinerary: [
            ["D1", "神宮外苑銀杏 → 青山咖啡 → 丸之內點燈夜景"],
            ["D2", "河口湖楓葉迴廊＋大石公園一日遊"],
            ["D3", "六義園夜楓 → 巢鴨老街 → 東京車站伴手禮"]
          ]
        }
      },
      osaka: {
        0: {
          tags: ["十日戎", "初詣", "冬季折扣"],
          note: "整個 1 月平均住宿約平常價錢的 1.1 倍，但 1/9–11 今宮戎神社十日戎與成人之日三連休重疊，那幾天住宿約 1.5 倍、難波一帶人很多；1 月中下旬折扣季快結束，價格才穩下來。",
          highlights: [
            ["十日戎", "1/9–11 今宮戎神社求商賣繁盛，福娘與寶惠駕行列是大阪新年招牌"],
            ["初詣巡禮", "住吉大社與大阪天滿宮年始參拜，太鼓橋與梅苑冬景清幽"],
            ["折扣快結束", "1 月中下旬冬季大拍賣快結束了，梅田與心齋橋出清折扣最深"]
          ],
          spots: [
            ["今宮戎神社", "十日戎主場，買福笹求財運，順逛通天閣與新世界串炸"],
            ["住吉大社", "日本最古老神社之一，初詣人潮退去後太鼓橋倒影最美"],
            ["黑門市場", "年始海鮮與河豚鍋正當季，邊走邊吃大阪人的廚房"]
          ],
          itinerary: [
            ["D1", "今宮戎十日戎 → 新世界串炸 → 通天閣夜景"],
            ["D2", "住吉大社初詣 → 天王寺購物 → 阿倍野展望台"],
            ["D3", "黑門市場早餐 → 心齋橋折扣掃貨 → 道頓堀晚餐"]
          ]
        },
        1: {
          tags: ["全年價格低點", "大阪城梅林", "春節最擠的時候"],
          note: "整個 2 月平均是大阪全年住宿最便宜（約平常價錢的 1.0 倍），但 2/4–10 台灣春節連假那幾天住宿約 1.1 倍，機票與熱門飯店同步上揚；2 月中下旬梅花接著來、價格最甜。",
          highlights: [
            ["梅花剛開", "大阪城梅林 2 月下旬起陸續開花，1,200 棵梅樹搶先報春"],
            ["便宜的時候", "春節過後住宿回到全年低點，USJ 排隊時間也明顯縮短"],
            ["暖胃鍋物", "2 月河豚與牡蠣正肥美，法善寺橫丁的鍋物老店最暖胃"]
          ],
          spots: [
            ["大阪城梅林", "梅林與天守閣同框，2 月下旬至 3 月上旬開最滿"],
            ["鶴見綠地公園", "1990 花博會場改造的寬敞綠地，冬末梅花與溫室花卉可看"],
            ["法善寺橫丁", "石板小巷藏滿老舖居酒屋，冬夜吃鍋喝酒氣氛最佳"]
          ],
          itinerary: [
            ["D1", "大阪城梅林 → 京橋午餐 → 梅田購物"],
            ["D2", "USJ 環球影城人少玩得盡興（提早入園最穩）"],
            ["D3", "鶴見綠地散步 → 法善寺橫丁晚餐 → 道頓堀夜景"]
          ]
        },
        4: {
          tags: ["黃金週後回穩", "中之島玫瑰", "新綠季"],
          note: "整個 5 月平均住宿約平常價錢的 1.2 倍，但 5/1–5 黃金週快結束人潮仍在、住宿約 2.3 倍；5/6 後價格回落、氣候 16–25°C 最舒適，中之島玫瑰園 5 月中旬開最滿。",
          highlights: [
            ["玫瑰開最滿", "中之島玫瑰園 5 月中旬約 3,700 株玫瑰齊開，河岸花香四溢"],
            ["價格回落", "黃金週結束後機票與住宿同步鬆動，是上半年最划算的這段時間"],
            ["新綠近郊", "箕面瀑布與勝尾寺新綠清爽，避開賞楓季人潮的另一種美"]
          ],
          spots: [
            ["中之島玫瑰園", "免費入園的河岸玫瑰園，清晨散步配北浜咖啡最舒服"],
            ["箕面瀑布", "新綠步道沿溪而行，瀑布水量豐沛、炸楓葉點心照常販售"],
            ["鶴橋韓國街", "大阪小韓國，韓式燒肉與泡菜市場逛吃一整圈"]
          ],
          itinerary: [
            ["D1", "中之島玫瑰園 → 北浜咖啡 → 心齋橋購物"],
            ["D2", "箕面瀑布新綠健行 → 勝尾寺 → 梅田晚餐"],
            ["D3", "鶴橋韓國街 → 天王寺動物園周邊散步 → 阿倍野夜景"]
          ]
        },
        5: {
          tags: ["梅雨季", "紫陽花", "地下街避雨"],
          note: "6 月梅雨降雨率約 42%，整個 6 月平均住宿約平常價錢的 1.1 倍；台灣端午請 2 休 5（6/5–9）那幾天約 1.2 倍、旅客稍多，梅田地下街與有頂商店街讓雨天行程不受影響。",
          highlights: [
            ["紫陽花季", "長居植物園與勝尾寺紫陽花 6 月滿開，雨後花色更飽和"],
            ["雨天動線", "梅田地下城連通車站與百貨，整天不淋雨也能逛好吃滿"],
            ["便宜的房價", "梅雨季住宿便宜，熱門餐廳候位時間明顯縮短"]
          ],
          spots: [
            ["長居植物園", "6 月紫陽花園滿開，順逛大阪自然史博物館避雨"],
            ["勝尾寺", "紫陽花配滿山達摩，雨霧中山門意境獨特"],
            ["梅田地下街", "Whity 與 Diamor 地下城串連百貨，雨天購物美食全包"]
          ],
          itinerary: [
            ["D1", "長居植物園紫陽花 → 天王寺購物 → 新世界晚餐"],
            ["D2", "勝尾寺紫陽花 → 箕面溫泉街 → 梅田地下街美食"],
            ["D3", "海遊館避雨 → 天保山摩天輪 → 難波採買"]
          ]
        },
        6: {
          tags: ["天神祭", "海之日三連休", "夏季折扣"],
          note: "整個 7 月平均住宿約平常價錢的 1.3 倍，7/24–25 大阪天神祭（2027 年恰逢週末）船渡御與奉納煙火人潮最高、住宿約 1.5 倍，7/17–19 海之日三連休約 1.8 倍、國內旅客也多。",
          highlights: [
            ["天神祭本宮", "7/25 船渡御百船齊發、夜晚奉納煙火，大川河岸提前卡位"],
            ["宵宮熱鬧", "7/24 宵宮鉦鼓與獅子舞巡行，天神橋筋商店街整日祭典氣氛"],
            ["夏季大拍賣", "7 月上旬百貨折扣開跑，祭典前先逛街、傍晚再往河岸移動"]
          ],
          spots: [
            ["大阪天滿宮", "天神祭總本社，宵宮參拜配天神橋筋商店街逛吃"],
            ["大川河岸・櫻之宮", "船渡御與煙火最佳觀賞帶，傍晚先占位再吃屋台"],
            ["臨空城 Premium Outlets", "關西機場旁 Outlet，離境前掃貨兼避暑"]
          ],
          itinerary: [
            ["D1", "天滿宮宵宮 → 天神橋筋商店街 → 大川河岸看煙火"],
            ["D2", "海遊館避暑 → 天保山 → 心齋橋夏季折扣"],
            ["D3", "大阪城公園清晨散步 → 臨空城 Outlet → 機場"]
          ]
        },
        8: {
          tags: ["USJ萬聖節開幕", "敬老三連休", "初秋雨季"],
          note: "9/18–20 敬老之日三連休與台灣中秋請 2 休 5（9/11–15）兩波人潮相連；USJ 萬聖節 9 月上旬開始，開幕初期人潮比 10 月少一截。",
          highlights: [
            ["萬聖節搶先", "USJ 殭屍萬聖節 9 月開幕，趁 10 月最擠的時候前先玩、排隊較短"],
            ["彼岸氛圍", "四天王寺彼岸會 9 月中下旬，古剎秋分氣氛莊嚴清幽"],
            ["秋雨備案", "9 月降雨率約 38%，海遊館與梅田商場是穩妥的雨天備案"]
          ],
          spots: [
            ["日本環球影城 USJ", "萬聖節限定夜場殭屍出沒，建議買提早入園或快速通關"],
            ["四天王寺", "日本最古官寺，彼岸期間夕陽與五重塔同框"],
            ["中之島", "河岸美術館與圖書館建築群，初秋傍晚散步最舒服"]
          ],
          itinerary: [
            ["D1", "USJ 萬聖節全日（夜場殭屍必看）"],
            ["D2", "四天王寺 → 新世界串炸 → 通天閣"],
            ["D3", "中之島美術館 → 北浜咖啡 → 梅田夜景"]
          ]
        },
        9: {
          tags: ["萬聖節最擠最貴的時候", "體育三連休撞國慶", "銀杏剛轉黃"],
          note: "整個 10 月平均住宿約平常價錢的 1.3 倍，但 10/9–11 體育之日三連休撞台灣國慶，那幾天住宿約 1.9 倍；10/31 萬聖節當天 USJ 人潮全年最高，10 月中下旬平日前往最聰明。",
          highlights: [
            ["萬聖節巔峰", "10 月下旬 USJ 殭屍夜場與街頭變裝熱度最高，門票務必預購"],
            ["連假撞在一起", "10/9–11 台日連假疊加，10/23–25 光復連假再一波，月中平日最清靜"],
            ["銀杏轉黃", "御堂筋銀杏 10 月下旬開始轉黃，11 月底接著來冬季點燈"]
          ],
          spots: [
            ["日本環球影城 USJ", "萬聖節主場，10/31 前後建議直接買快速通關省時間"],
            ["御堂筋大道", "銀杏並木秋色漸濃，從本町散步到心齋橋最順"],
            ["大阪城公園", "秋高氣爽的野餐季，天守閣配初秋晴空最上鏡"]
          ],
          itinerary: [
            ["D1", "USJ 萬聖節夜場（平日前往避開週末）"],
            ["D2", "大阪城公園野餐 → 京橋午餐 → 御堂筋銀杏散步"],
            ["D3", "中崎町老宅咖啡 → 心齋橋採買 → 道頓堀夜景"]
          ]
        },
        11: {
          tags: ["光之饗宴", "行憲連假", "跨年店休"],
          note: "御堂筋光之饗宴點燈至 12/31，整個 12 月平均住宿約平常價錢的 1.4 倍，台灣行憲連假 12/24–26 那幾天約 1.6 倍、旅客集中；12/29 起日本新年假期多數個人店公休。",
          highlights: [
            ["光之饗宴", "御堂筋 4 公里燈海綿延至 12/31，中之島光雕秀 12 月中旬預定登場"],
            ["聖誕市集", "梅田天空大廈德式聖誕市集熱紅酒與薑餅，冬季限定氛圍"],
            ["跨年先避開", "12/29–1/3 百貨多縮短營業，餐廳訂位與初詣人潮都要先安排"]
          ],
          spots: [
            ["御堂筋大道", "從梅田散步到難波一路燈海，順逛心齋橋聖誕櫥窗"],
            ["中之島光之文藝復興", "大阪市中央公會堂光雕投影，12 月中旬預定舉行"],
            ["阿倍野 Harukas 展望台", "冬夜視野最通透，360 度俯瞰大阪燈海"]
          ],
          itinerary: [
            ["D1", "梅田聖誕市集 → 御堂筋點燈散步 → 心齋橋夜逛"],
            ["D2", "中之島光雕秀 → 北浜晚餐 → 阿倍野夜景"],
            ["D3", "黑門市場 → 難波採買 → 道頓堀跨年夜景"]
          ]
        },
        2: {
          tags: ["大阪城滿開", "春分三連休", "USJ春假人潮"],
          note: "大阪城櫻花約 3 月底滿開；3/20–22 日本春分三連休加上學校春假，環球影城與賞櫻名所都偏擠。",
          highlights: [
            ["滿開倒數", "大阪城公園 3 月底滿開，3,000 棵櫻花環繞天守閣"],
            ["春假人潮", "日本學校 3 月下旬春假，USJ 與海遊館排隊時間拉長"],
            ["河岸野餐", "毛馬櫻之宮公園沿大川 4.7 公里櫻花步道，野餐正是時候"]
          ],
          spots: [
            ["大阪城西之丸庭園", "夜櫻點燈期間限定，天守閣與櫻花同框最經典"],
            ["毛馬櫻之宮公園", "大川河岸櫻花長廊，搭水上巴士看兩岸花海"],
            ["萬博紀念公園", "櫻花祭期間太陽之塔配櫻花海，腹地寬敞不擁擠"]
          ],
          itinerary: [
            ["D1", "大阪城公園賞櫻 → 西之丸庭園夜櫻 → 京橋晚餐"],
            ["D2", "毛馬櫻之宮野餐 → 天滿橋咖啡 → 心齋橋購物"],
            ["D3", "萬博紀念公園櫻花祭 → 梅田空中庭園夜景"]
          ]
        },
        3: {
          tags: ["造幣局晚櫻", "清明連假", "月底黃金週"],
          note: "造幣局櫻花通道 4 月中旬限定開放、近年採事前預約制；4/3–6 清明連假與 4/29 起黃金週是兩波人潮最擠的時候。",
          highlights: [
            ["晚櫻限定", "造幣局約 140 種八重櫻 4 月中旬接著來，櫻花通道一年只開一週"],
            ["連假夾擊", "清明連假台灣旅客集中，月底黃金週日本國內出遊，住宿約 1.7 倍"],
            ["新綠關西", "4 月下旬櫻花退場，奈良新綠與宇治茶香正盛，適合串遊"]
          ],
          spots: [
            ["造幣局櫻花通道", "八重櫻花球垂掛如簾，出發前先上官網預約入場時段"],
            ["大阪城公園", "4 月初櫻吹雪，護城河花筏是滿開後的另一種美"],
            ["奈良公園", "櫻花快謝了配小鹿與新綠，東大寺周邊節奏悠閒"]
          ],
          itinerary: [
            ["D1", "造幣局賞晚櫻 → 天滿市場午餐 → 中之島散步"],
            ["D2", "奈良公園餵鹿 → 宇治平等院抹茶 → 回難波"],
            ["D3", "大阪城櫻吹雪 → 心齋橋購物 → 道頓堀美食"]
          ]
        },
        7: {
          tags: ["盂蘭盆最擠的時候", "極端高溫", "室內避暑"],
          note: "8/13–16 日本盂蘭盆節返鄉旅遊最擠的時候，住宿與新幹線都偏貴；8 月大阪高溫達 34°C，行程以室內為主。",
          highlights: [
            ["盆節最擠的時候", "8/13–16 日本人返鄉度假，USJ 與熱門餐廳排隊時間全年最長"],
            ["酷暑對策", "白天高溫 34°C，梅田地下城與有頂商店街是移動最推薦"],
            ["夏日限定", "USJ 夏季水花活動與夜間遊行，濕身消暑正是時候"]
          ],
          spots: [
            ["大阪海遊館", "世界最大級室內水族館，鯨鯊水槽前吹冷氣躲正午烈日"],
            ["梅田地下城", "車站連通的龐大地下街與商場群，不出地面逛整天"],
            ["天保山摩天輪", "傍晚搭乘看大阪港夕陽，避開正午高溫時段"]
          ],
          itinerary: [
            ["D1", "木津市場早餐 → 海遊館 → 天保山夕陽摩天輪"],
            ["D2", "USJ 夏日活動全日（避開盆節週更順暢）"],
            ["D3", "梅田地下城購物 → 心齋橋有頂商店街 → 難波晚餐"]
          ]
        },
        10: {
          tags: ["御堂筋銀杏", "箕面楓紅", "勤勞感謝連假"],
          note: "整個 11 月平均住宿約平常價錢的 1.6 倍，11/21–23 勤勞感謝三連休撞楓葉最紅，那幾天住宿約 2.3 倍；御堂筋銀杏與點燈 11 月下旬最盛。",
          highlights: [
            ["銀杏大道", "御堂筋 4 公里銀杏 11 月下旬轉金，傍晚接續冬季點燈"],
            ["溪谷楓紅", "箕面瀑布步道 11 月中下旬楓紅，炸楓葉是當地限定點心"],
            ["萬聖收尾", "USJ 萬聖節檔期 11 月初收尾，月初到訪還能趕上夜間活動"]
          ],
          spots: [
            ["箕面國定公園", "離梅田 30 分鐘的溪谷步道，瀑布配滿山楓紅"],
            ["勝尾寺", "滿山紅色達摩配楓葉，祈福拍照一次滿足"],
            ["御堂筋", "銀杏與點燈同框的夜間大道，澱屋橋到難波一路逛"]
          ],
          itinerary: [
            ["D1", "勝尾寺看達摩 → 箕面瀑布賞楓 → 梅田晚餐"],
            ["D2", "USJ 萬聖節收尾日夜場（11 月初限定）"],
            ["D3", "中崎町咖啡 → 心齋橋採買 → 御堂筋銀杏點燈"]
          ]
        }
      },
      seoul: {
        0: {
          tags: ["嚴寒乾冷", "草莓季", "滑雪季"],
          note: "1 月首爾約 -6 至 2°C、降雨率僅 14% 乾冷晴朗，長版羽絨與圍巾必備；整個 1 月平均住宿約平常價錢的 1.1 倍，近郊滑雪場人正多。",
          highlights: [
            ["冬季草莓", "韓國草莓季 1 月正甜，廣藏市場與百貨超市都能買到大顆雪香草莓"],
            ["滑雪一日遊", "首爾近郊滑雪場車程約 1.5 小時，當日來回體驗粉雪最方便"],
            ["乾冷晴天", "1 月晴天率高，景福宮雪景與南山塔夜景能見度全年最佳"]
          ],
          spots: [
            ["景福宮", "雪後宮殿銀白莊嚴，租韓服入場免費、拍照最有氛圍"],
            ["廣藏市場", "綠豆煎餅、麻藥飯捲與熱湯麵，嚴寒天吃市場小吃最暖"],
            ["明洞", "冬季折扣季快結束，藥妝與服飾出清價最有感"]
          ],
          itinerary: [
            ["D1", "景福宮雪景 → 北村韓屋村 → 仁寺洞晚餐"],
            ["D2", "近郊滑雪場一日遊 → 弘大夜逛"],
            ["D3", "廣藏市場早餐 → 明洞冬季折扣 → 南山塔夜景"]
          ]
        },
        1: {
          tags: ["韓春節店休", "春節重疊", "月中後回穩"],
          note: "整個 2 月平均住宿約平常價錢的 1.1 倍，但韓國春節 2/6–9 那幾天住宿約 1.9 倍、多數在地商家公休，恰與台灣春節 2/4–10 完全重疊；避開這週，2 月中下旬街區恢復熱鬧。",
          highlights: [
            ["春節先避開", "2/6–9 傳統市場與個人餐廳大量公休，連鎖店與百貨多照常營業"],
            ["價格回落", "春節過後機票與住宿同步鬆動，是冬季最容易撿便宜的這段時間"],
            ["冬季折扣", "2 月百貨冬季大拍賣快結束，羽絨與大衣出清折扣最深"]
          ],
          spots: [
            ["北村韓屋村", "春節過後人潮退去，韓屋巷弄清晨散步最清幽"],
            ["東大門設計廣場 DDP", "夜間燈光秀配周邊批發商場夜購，越夜越熱鬧"],
            ["仁寺洞", "傳統工藝與茶屋街區，冬末喝熱茶買伴手禮最合適"]
          ],
          itinerary: [
            ["D1", "北村韓屋村 → 景福宮 → 仁寺洞茶屋"],
            ["D2", "東大門夜購 → 廣藏市場晚餐 → 清溪川散步"],
            ["D3", "明洞冬季折扣 → 樂天百貨 → 南山塔夜景"]
          ]
        },
        4: {
          tags: ["韓國勞動節與兒童節", "漢江野餐", "玫瑰季"],
          note: "整個 5 月平均住宿約平常價錢的 1.3 倍，韓國 5/1 勞動節、5/3 補假、5/5 兒童節那幾天國內出遊人潮高；5/6 後氣候 13–24°C 進入漢江野餐最佳季節。",
          highlights: [
            ["連假避開", "5/1、5/3、5/5 韓國放假，景點與樂園排隊最長，延後一週出發差很多"],
            ["漢江野餐", "5 月漢江河畔野餐季，租帳篷吃炸雞配河景是首爾人日常"],
            ["玫瑰盛開", "中浪玫瑰公園 5 月中旬玫瑰開最滿，河岸花海免費參觀"]
          ],
          spots: [
            ["汝矣島漢江公園", "野餐、騎車、看夕陽一次滿足，傍晚月光彩虹噴泉預定開放"],
            ["中浪玫瑰公園", "5 月中旬玫瑰隧道滿開，順逛中浪川河岸步道"],
            ["景福宮夜間開放", "春季夜間特別開放預定 5 月舉行，夜宮燈影需預約入場"]
          ],
          itinerary: [
            ["D1", "汝矣島漢江野餐 → 現代百貨 → 盤浦噴泉夜景"],
            ["D2", "中浪玫瑰公園 → 景福宮夜間開放 → 光化門晚餐"],
            ["D3", "聖水洞咖啡巡禮 → 首爾林散步 → 弘大夜逛"]
          ]
        },
        5: {
          tags: ["雨季來之前", "漢江夜市", "端午連假"],
          note: "6 月首爾 18–27°C、雨季尚未開始，逛街慢慢逛最舒服；整個 6 月平均住宿約平常價錢的 1.2 倍，台灣端午請 2 休 5（6/5–9）那幾天約 1.3 倍、旅客稍多，不太漲。",
          highlights: [
            ["雨季前夕", "7 月梅雨前最後的好天氣這段時間，戶外行程盡量排在 6 月"],
            ["漢江夜市", "漢江夜間市集 5–6 月預定舉行，餐車與手作攤位河岸齊聚"],
            ["初夏綠意", "首爾林與南山綠意最濃，清晨登山看城市天際線最清爽"]
          ],
          spots: [
            ["盤浦漢江公園", "月光彩虹噴泉夜間演出，河岸夜市同場加映"],
            ["益善洞韓屋村", "韓屋咖啡與小店密集，初夏傍晚散步最有氛圍"],
            ["首爾林", "市中心森林公園，鹿園與湖畔步道適合慢慢逛"]
          ],
          itinerary: [
            ["D1", "益善洞韓屋咖啡 → 仁寺洞 → 清溪川夜散步"],
            ["D2", "首爾林野餐 → 聖水洞選物 → 盤浦夜市看噴泉"],
            ["D3", "南山清晨散步 → 明洞購物 → 弘大晚餐"]
          ]
        },
        6: {
          tags: ["梅雨暴雨", "室內行程", "夏季折扣"],
          note: "7 月是韓國梅雨暴雨期，降雨率約 52%，戶外行程務必留備案；整個 7 月平均住宿約平常價錢的 1.2 倍，百貨夏季大拍賣同步開跑。",
          highlights: [
            ["梅雨對策", "7 月暴雨說來就來，行程以室內為主、戶外點排在雨停空檔"],
            ["室內天堂", "現代百貨汝矣島、COEX 星空圖書館與博物館雨天也能玩整天"],
            ["夏季大拍賣", "7 月百貨與明洞夏季折扣開跑，雨天逛街購物最划算"]
          ],
          spots: [
            ["現代百貨汝矣島", "室內瀑布花園配品牌齊全，雨天最推薦一站式行程"],
            ["COEX 星空圖書館", "挑高書牆打卡點，順逛水族館與地下商場"],
            ["國立中央博物館", "免費參觀的韓國最大博物館，雨天沉浸半天剛好"]
          ],
          itinerary: [
            ["D1", "現代百貨汝矣島 → 漢江雨停空檔散步 → 弘大晚餐"],
            ["D2", "COEX 星空圖書館＋水族館 → 江南購物"],
            ["D3", "國立中央博物館 → 龍山 I'Park Mall → 明洞折扣"]
          ]
        },
        7: {
          tags: ["濕熱盛夏", "光復節", "漢江水上活動"],
          note: "8 月首爾 23–30°C 濕熱多雨（降雨率約 44%），8/15 光復節（週日）前後國內出遊稍多；整個 8 月平均住宿約平常價錢的 1.3 倍，行程以水上活動與室內穿插最佳。",
          highlights: [
            ["漢江戲水", "汝矣島與蠶院漢江泳池 8 月開放，市民戲水避暑最熱鬧"],
            ["光復節效應", "8/15 光復節逢週日，樂園與近郊景點人潮小幅上升"],
            ["避暑穿搭", "濕熱天氣輕便透氣為主，午後雷陣雨隨身帶傘最保險"]
          ],
          spots: [
            ["汝矣島漢江泳池", "市中心戶外泳池，傍晚戲水配漢江夕陽最消暑"],
            ["北漢山", "清晨登山避開酷暑，山頂俯瞰首爾全景最清爽"],
            ["樂天世界", "全室內樂園不受天氣影響，盛夏親子最推薦"]
          ],
          itinerary: [
            ["D1", "北漢山清晨健行 → 益善洞咖啡 → 弘大晚餐"],
            ["D2", "汝矣島漢江泳池 → 現代百貨 → 盤浦噴泉"],
            ["D3", "樂天世界全日 → 蠶室樂天塔夜景"]
          ]
        },
        10: {
          tags: ["楓葉最紅", "銀杏大道", "月底初雪可能"],
          note: "11 月上旬首爾楓葉銀杏開最滿，整個 11 月平均住宿約平常價錢的 1.4 倍；韓國 11 月無大型連假，避開賞楓週末後價格與人潮同步回落，月底有初雪機會。",
          highlights: [
            ["宮牆銀杏", "德壽宮石牆路與景福宮銀杏 11 月上旬金黃，是首爾秋日招牌"],
            ["南怡島楓紅", "11 月上旬南怡島楓葉隧道開最滿，一日遊順訪小法國村"],
            ["初雪預報", "11 月下旬首爾有初雪機會，韓屋村雪景可遇不可求"]
          ],
          spots: [
            ["德壽宮石牆路", "銀杏大道配宮牆，秋日午後散步拍照最經典"],
            ["南怡島", "楓葉與銀杏隧道 11 月上旬最美，搭 ITX 一日可達"],
            ["景福宮", "秋楓環繞的宮殿，韓服拍照與守門將換崗儀式同場"]
          ],
          itinerary: [
            ["D1", "景福宮秋楓 → 德壽宮石牆路 → 明洞晚餐"],
            ["D2", "南怡島楓葉一日遊 → 春川辣炒雞排"],
            ["D3", "北村韓屋村 → 仁寺洞採買 → 南山塔夜景"]
          ]
        },
        11: {
          tags: ["聖誕燈飾", "滑雪季開場", "行憲連假"],
          note: "12 月首爾 -3 至 4°C 乾冷少雨，整個 12 月平均住宿約平常價錢的 1.3 倍，台灣行憲連假 12/24–26 那幾天約 1.7 倍、旅客集中；近郊滑雪場 12 月陸續開場。",
          highlights: [
            ["聖誕氛圍", "明洞與現代百貨聖誕裝置 12 月全數亮起，清溪川燈節預定舉行"],
            ["滑雪開場", "12 月中下旬近郊滑雪場陸續開放，初學者一日課程最方便"],
            ["跨年先避開", "12/31 普信閣敲鐘人很多，跨年夜餐廳與計程車都要提早安排"]
          ],
          spots: [
            ["明洞聖誕街區", "樂天與新世界百貨聖誕櫥窗，夜逛藥妝與小吃最熱鬧"],
            ["清溪川", "冬季燈節預定 12 月開始，河岸燈飾散步配熱飲最浪漫"],
            ["蠶室樂天世界", "室內樂園聖誕遊行，順逛樂天塔聖誕市集"]
          ],
          itinerary: [
            ["D1", "明洞聖誕夜逛 → 清溪川燈節 → 廣藏市場晚餐"],
            ["D2", "近郊滑雪場一日遊 → 弘大夜逛"],
            ["D3", "樂天世界聖誕遊行 → 樂天塔夜景 → 跨年倒數"]
          ]
        },
        2: {
          tags: ["櫻花前夕", "春裝上市", "晴天率高"],
          note: "首爾櫻花約 4 月初才滿開，3 月下旬多為花苞與早開品種；春季微塵天氣較多，備口罩較安心。",
          highlights: [
            ["開花倒數", "3 月下旬首爾櫻花陸續綻放，南部鎮海一帶已先滿開"],
            ["春裝換季", "聖水洞與漢南洞春裝新上市，3 月購物選擇最齊全"],
            ["晴空乾爽", "3 月降雨率僅約兩成，早晚溫差大，洋蔥式穿搭最實用"]
          ],
          spots: [
            ["景福宮・北村", "春暖花苞初綻，穿韓服拍古宮與韓屋街正舒服"],
            ["延南洞", "櫻花季前的人氣咖啡街，京義線林蔭道適合散步"],
            ["南山首爾塔", "3 月能見度佳，黃昏登塔看首爾全景與夕陽"]
          ],
          itinerary: [
            ["D1", "景福宮韓服散步 → 北村韓屋 → 益善洞晚餐"],
            ["D2", "聖水洞春裝採買 → 漢南洞咖啡 → 梨泰院夜景"],
            ["D3", "延南洞林蔭道 → 弘大逛街 → 南山塔夜景"]
          ]
        },
        3: {
          tags: ["石村湖滿開", "清明連假", "房價高檔"],
          note: "石村湖與汝矣島櫻花約 4 月初滿開，整個 4 月平均住宿約平常價錢的 1.6 倍，恰逢台灣清明連假（4/3–6）那幾天約 1.7 倍，熱門景點需提早出門。",
          highlights: [
            ["環湖櫻花", "石村湖櫻花環繞樂天世界城堡，4 月初滿開日夜都好拍"],
            ["連假撞花", "清明連假台灣旅客集中賞櫻，汝矣島週末實施人潮管制"],
            ["漢江野餐", "4 月中下旬氣溫回暖，漢江公園野餐叫炸雞正是時候"]
          ],
          spots: [
            ["蠶室石村湖", "環湖步道櫻花滿開，清晨人少，順逛樂天世界塔"],
            ["汝矣島漢江公園", "櫻花大道配漢江拉麵機，野餐賞櫻一次滿足"],
            ["德壽宮石牆路", "古宮櫻花與石牆路春色，順遊貞洞一帶咖啡館"]
          ],
          itinerary: [
            ["D1", "石村湖清晨賞櫻 → 樂天世界塔 → 聖水洞晚餐"],
            ["D2", "景福宮韓服賞櫻 → 三清洞咖啡 → 北村散步"],
            ["D3", "汝矣島漢江野餐 → 弘大／延南洞逛街"]
          ]
        },
        8: {
          tags: ["韓國中秋", "避開店休", "秋高氣爽"],
          note: "韓國中秋 9/14–16 在地餐廳與市場大量公休，台灣中秋請 2 休 5（9/11–15）正好撞上連假；9/17 後出發價格與人潮都緩和。",
          highlights: [
            ["中秋店休", "9/14–16 韓國人返鄉過節，傳統市場與小店多半休息"],
            ["撞假效應", "台灣中秋連假旅客集中，9 月中旬機票與住宿同步上揚"],
            ["秋意初起", "9 月下旬氣溫降至 20°C 上下，天空公園芒草季揭幕"]
          ],
          spots: [
            ["天空公園", "9 月下旬芒草與粉黛亂子草漸盛，黃昏逆光最美"],
            ["北村韓屋村", "中秋過後人潮回穩，韓屋巷弄散步最悠閒"],
            ["漢江盤浦大橋", "秋夜涼風配彩虹噴泉，避開 10/9 韓文節更舒服"]
          ],
          itinerary: [
            ["D1", "景福宮 → 北村韓屋 → 仁寺洞晚餐"],
            ["D2", "天空公園芒草 → 弘大逛街 → 韓牛燒肉"],
            ["D3", "聖水洞選物 → 漢江野餐 → 盤浦大橋夜景"]
          ]
        },
        9: {
          tags: ["全年最晴朗", "韓文節補假", "天空公園芒草"],
          note: "整個 10 月平均住宿約平常價錢的 1.5 倍，韓國 10/3 開天節、10/4 補假、10/9 韓文節、10/11 補假，10/9–11 台灣雙十連假接著來、那幾天住宿約 1.8 倍；10/5–10/8 是平常上班日、住宿約 1.5 倍，或月中後出發相對平穩。",
          highlights: [
            ["晴空之月", "10 月下雨機率低（約 16%），乾爽涼快，戶外行程幾乎不受天氣干擾"],
            ["連假接著來", "10/9 韓文節、10/11 補假撞台灣雙十連假，那幾天景點與餐廳偏擠；10/5–10/8 是平常上班日"],
            ["秋色初起", "10 月下旬古宮銀杏轉黃，南怡島水杉大道開始變色"]
          ],
          spots: [
            ["天空公園", "滿山芒草與粉紅草海 10 月最盛，黃昏時段最夢幻"],
            ["德壽宮石牆路", "銀杏落葉配古宮紅牆，10 月下旬秋色漸濃"],
            ["南怡島", "水杉大道 10 月下旬轉金，近郊秋日一日遊最推薦"]
          ],
          itinerary: [
            ["D1", "德壽宮石牆路 → 景福宮 → 三清洞散步"],
            ["D2", "南怡島＋江村鐵道自行車一日遊"],
            ["D3", "天空公園粉紅草海 → 弘大秋裝採買 → 烤肉晚餐"]
          ]
        }
      },
      kyoto: {
        0: {
          tags: ["初詣與十日戎", "全年最靜謐", "雪金閣機會"],
          note: "整個 1 月平均住宿約平常價錢的 1.1 倍，但跨年 12/29–1/3 與 1/9–11 成人之日三連休（約 1.5 倍）是 1 月兩個最擠的時候，其餘時段才穩；1–9°C 寒流來時金閣寺偶見雪景。",
          highlights: [["十日戎熱鬧", "京都ゑびす神社 1/8–12 舉行十日戎，祈求商運的福笹與參拜人潮最有新年氣氛"], ["初詣走春", "伏見稻荷與平安神宮年初參拜集中在元旦後幾天，1 月中旬後寺院明顯清靜"], ["雪金閣機會", "氣溫 1–9°C，寒流南下時金閣寺屋頂覆雪的畫面最難得，只能碰運氣無法預約"]],
          spots: [["京都ゑびす神社", "1/8–12 十日戎期間參拜商運，傍晚人潮最旺"], ["金閣寺", "冬季晴天金箔最耀眼，遇雪時雪金閣是京都代表畫面"], ["伏見稻荷大社", "1 月中旬後千本鳥居人潮銳減，清晨登山最清幽"]],
          itinerary: [["D1", "京都ゑびす神社十日戎 → 祇園花見小路 → 八坂神社"], ["D2", "金閣寺 → 北野天滿宮 → 錦市場暖胃晚餐"], ["D3", "伏見稻荷清晨登山 → 清水寺 → 京都車站採買"]]
        },
        1: {
          tags: ["北野梅花", "春節機票貴", "城南宮枝垂梅"],
          note: "整個 2 月平均住宿約平常價錢的 1.1 倍，台灣春節 2/4–10 那幾天約 1.2 倍、機票最貴，避開該週最划算；2 月下旬梅花進入開最滿，是櫻花季前最划算的賞花時段。",
          highlights: [["梅花祭典", "北野天滿宮 2/25 梅花祭舉行野點茶會，梅苑在 2 月中下旬最盛"], ["枝垂梅開", "城南宮 2 月下旬枝垂梅與椿同框，粉色梅隧道是京都早春代表"], ["春節避峰", "2/4–10 春節機票價格最高，改 2 月中旬後出發可避開人潮與高價"]],
          spots: [["北野天滿宮", "梅苑約 2 月中下旬開最滿，2/25 梅花祭茶會最熱鬧"], ["城南宮", "枝垂梅 2 月下旬盛開，梅與落椿同框最上鏡"], ["清水寺", "2 月人潮僅次於 1 月人少的時候，清晨舞台人最少"]],
          itinerary: [["D1", "北野天滿宮梅苑 → 金閣寺 → 錦市場晚餐"], ["D2", "城南宮枝垂梅 → 伏見稻荷大社 → 祇園夜散步"], ["D3", "清水寺清晨參拜 → 二三年坂 → 京都車站採買"]]
        },
        2: {
          tags: ["櫻花開花預測", "春分三連休", "梅花快謝了"],
          note: "整個 3 月平均住宿約平常價錢的 1.7 倍，京都櫻花約 3 月底陸續開花，3/20–22 春分三連休日本國內旅客先湧入、那幾天住宿約 2.2 倍，3 月中旬前出發價格相對溫和。",
          highlights: [
            ["開花倒數", "3 月下旬染井吉野陸續開花，哲學之道與平野神社月底進入開最滿"],
            ["春分人潮", "3/20–22 日本三連休，嵐山與清水寺周邊電車巴士明顯擁擠"],
            ["梅櫻交接", "3 月上旬北野天滿宮梅花快謝了，梅與櫻在同一月交接登場"]
          ],
          spots: [
            ["平野神社", "京都早櫻名所，3 月下旬夜櫻點燈配屋台最有祭典感"],
            ["哲學之道", "月底櫻花隧道成形，清晨散步避開觀光人潮"],
            ["北野天滿宮", "梅苑 3 月上旬快結束，學問之神配梅香最清幽"]
          ],
          itinerary: [
            ["D1", "平野神社夜櫻 → 金閣寺 → 錦市場晚餐"],
            ["D2", "哲學之道清晨散步 → 南禪寺 → 祇園花見小路"],
            ["D3", "北野天滿宮梅苑 → 嵐山竹林 → 京都車站採買"]
          ]
        },
        3: {
          tags: ["櫻花開最滿", "清明連假", "住大阪更省"],
          note: "京都整個 4 月平均住宿約平常價錢的 2.1 倍為全年次高，4/3–6 清明連假那幾天約 2.2 倍、人最多，月中後新綠登場、價格逐步回落。",
          highlights: [
            ["古都滿開", "4 月初哲學之道與嵐山櫻花滿開，清晨造訪才避得開人潮"],
            ["連假最擠的時候", "清明連假台灣旅客集中，京都住宿價格衝上全年高檔"],
            ["新綠接著來", "4 月中下旬青楓新綠登場，庭園轉為清新綠意，人潮減半"]
          ],
          spots: [
            ["哲學之道", "沿琵琶湖疏水 2 公里櫻花步道，4 月初花瓣漂浮水面"],
            ["嵐山・渡月橋", "櫻花與嵐山同框經典構圖，建議清晨 8 點前抵達"],
            ["南禪寺・蹴上", "4 月中下旬新綠青楓，紅磚水路閣拍照別有風味"]
          ],
          itinerary: [
            ["D1", "哲學之道清晨賞櫻 → 銀閣寺 → 祇園夜散步"],
            ["D2", "嵐山渡月橋 → 天龍寺 → 嵯峨野竹林"],
            ["D3", "南禪寺新綠 → 錦市場美食 → 河原町購物"]
          ]
        },
        4: {
          tags: ["葵祭 5/15", "青楓新綠", "黃金週後回落"],
          note: "日本黃金週 4/29–5/5 後人潮與房價回落，整個 5 月平均住宿約平常價錢的 1.3 倍；15–25°C 氣候最舒服，葵祭 5/15 是全月焦點。",
          highlights: [["葵祭行列", "5/15 葵祭行列從京都御所出發，經下鴨神社至上賀茂神社，平安裝束最華麗"], ["青楓新綠", "5 月下鴨糺之森與嵐山青楓轉為鮮綠，降雨率 28% 出遊天氣穩定"], ["人潮回落", "5/6 後日本國內旅客退潮，熱門景點排隊時間大幅縮短"]],
          spots: [["下鴨神社", "糺之森 5 月新綠最濃，是葵祭行列中途停留處"], ["上賀茂神社", "葵祭行列終點，神社境內青楓與溪流最清涼"], ["嵐山竹林", "5 月竹林新綠最鮮，清晨 8 點前人最少"]],
          itinerary: [["D1", "下鴨神社糺之森 → 京都御所 → 鴨川納涼床晚餐"], ["D2", "嵐山竹林清晨散步 → 天龍寺庭園 → 渡月橋"], ["D3", "上賀茂神社 → 北野天滿宮 → 錦市場採買"]]
        },
        5: {
          tags: ["梅雨紫陽花", "苔寺預約", "房價低點"],
          note: "6 月降雨率 44% 為全年最高，整個 6 月平均住宿約平常價錢的 1.1 倍是價格低點；雨天安排寺院庭園與室內行程，隨身雨傘必備。",
          highlights: [["紫陽花開", "三室戶寺 6 月紫陽花進入開最滿，雨後花色最鮮豔"], ["苔庭最盛", "梅雨滋潤下苔寺（西芳寺）苔庭翠綠最盛，參拜須事先預約"], ["人少又便宜", "櫻花與祇園祭之間的人潮空窗，熱門餐廳與住宿都比人多的時候好訂"]],
          spots: [["三室戶寺", "6 月紫陽花滿開，雨後庭園色彩最鮮明"], ["西芳寺（苔寺）", "苔庭梅雨季最翠綠，參拜採事前預約制"], ["錦市場", "雨天備案最推薦，室內逛吃京都食材與小吃最方便"]],
          itinerary: [["D1", "三室戶寺紫陽花 → 宇治平等院 → 宇治抹茶甜點"], ["D2", "西芳寺苔寺預約參拜 → 嵐山竹林 → 渡月橋"], ["D3", "錦市場雨天逛吃 → 京都國立博物館 → 河原町購物"]]
        },
        6: {
          tags: ["祇園祭整月", "山鉾巡行", "鴨川納涼床"],
          note: "祇園祭 7/17 前祭與 7/24 後祭山鉾巡行最熱鬧，整個 7 月平均住宿約平常價錢的 1.4 倍；24–33°C 酷暑加上梅雨下旬出梅，防曬補水不可少。",
          highlights: [["前祭巡行", "7/17 前祭山鉾巡行是祇園祭最高潮，前一晚宵山街道擠滿人潮"], ["後祭雅致", "7/24 後祭山鉾巡行規模較小但更雅致，花傘巡行同日舉行"], ["納涼床席", "鴨川納涼床 5–9 月營業，7 月夜晚在河床上用餐是京都夏日限定"]],
          spots: [["四条河原町", "宵山期間山鉾林立，7/16 晚人最多"], ["八坂神社", "祇園祭主祭神社，7/17 巡行後神幸祭神輿出發"], ["鴨川納涼床", "5–9 月河床餐廳，傍晚入座看鴨川夜色最涼快"]],
          itinerary: [["D1", "四条通宵山散步 → 八坂神社 → 祇園花見小路"], ["D2", "山鉾巡行卡位 → 錦市場午餐 → 鴨川納涼床晚餐"], ["D3", "清水寺清晨參拜 → 二三年坂 → 京都車站採買"]]
        },
        7: {
          tags: ["五山送火", "盂蘭盆返鄉", "清晨走寺院"],
          note: "整個 8 月平均住宿約平常價錢的 1.4 倍，8/13–16 盂蘭盆日本返鄉最擠的時候電車最擠，那幾天住宿約 2.2 倍，8/16 還有五山送火；25–34°C 酷暑建議清晨走寺院、午後避暑。",
          highlights: [["五山送火", "8/16 夜晚五山送火點亮京都盆地，大文字山火床最具代表性"], ["返鄉最擠的時候", "8/13–16 盂蘭盆期間新幹線與高速巴士最擁擠，車票須提早訂"], ["清晨避暑", "8 月高溫 34°C，寺院開門時段參拜最涼快，午後改室內行程"]],
          spots: [["哲學之道", "8/16 晚觀賞大文字送火，沿線河岸卡位要趁早"], ["貴船川床", "溪上流水麵與川床料理，8 月避暑最受歡迎"], ["嵐山竹林", "清晨 7 點前竹林最涼爽，避開正午酷暑人潮"]],
          itinerary: [["D1", "貴船川床午餐 → 貴船神社 → 鴨川納涼床晚餐"], ["D2", "嵐山竹林清晨散步 → 天龍寺 → 錦市場室內避暑"], ["D3", "清水寺清晨參拜 → 哲學之道傍晚散步 → 五山送火觀賞"]]
        },
        8: {
          tags: ["中秋請假潮", "敬老三連休", "秋雨緩和期"],
          note: "整個 9 月平均住宿約平常價錢的 1.3 倍，台灣中秋請 2 休 5（9/11–15）約 1.3 倍，日本敬老三連休 9/18–20 約 1.8 倍，前後旅客最多；降雨率 38% 秋雨頻繁，雨具必備。",
          highlights: [["中旬最擠", "9/11–15 台灣中秋連假與 9/18–20 日本敬老三連休接連登場，中旬人潮最高"], ["秋雨頻繁", "9 月降雨率 38%，秋雨前線帶來連續陰雨，庭園苔色與綠意反而最濃"], ["楓前空窗", "紅葉季前的人潮緩和期，9 月下旬熱門景點排隊時間明顯縮短"]],
          spots: [["貴船神社", "9 月川床快結束營業，溪水清涼配初秋綠意最舒服"], ["清水寺", "9 月下旬人潮緩和，清晨舞台視野最開闊"], ["鴨川納涼床", "9 月底快結束營業，秋風初起的河床晚餐最舒服"]],
          itinerary: [["D1", "清水寺清晨參拜 → 二三年坂 → 鴨川納涼床晚餐"], ["D2", "貴船川床午餐 → 貴船神社 → 鞍馬寺散步"], ["D3", "嵐山竹林 → 天龍寺庭園 → 京都車站採買"]]
        },
        9: {
          tags: ["時代祭", "鞍馬火祭", "楓紅前哨"],
          note: "10 月京都尚未進入賞楓加價，整個 10 月平均住宿約平常價錢的 1.4 倍；但 10/9–11 體育三連休撞台灣國慶，那幾天住宿約 2.0 倍、人潮最高，10/22 時代祭與鞍馬火祭同日登場。",
          highlights: [
            ["雙祭同日", "10/22 平安神宮時代祭行列與鞍馬火祭同日舉行，古都祭典密度最高"],
            ["楓紅前哨", "10 月下旬大原與高雄山區楓葉開始轉色，價格還沒漲到 11 月水準"],
            ["連假避開", "10/9–11 台日連假疊加，清水寺與嵐山建議改平日清晨前往"]
          ],
          spots: [
            ["平安神宮", "時代祭行列終點，朱紅大鳥居配時代裝束行列最壯觀"],
            ["鞍馬・由貴神社", "火祭夜晚松明火焰照亮山村，需提早卡位並注意回程電車"],
            ["大原三千院", "青楓剛開始轉色的山間古剎，苔庭與往生極樂院最清幽"]
          ],
          itinerary: [
            ["D1", "平安神宮時代祭 → 岡崎疏水散步 → 祇園晚餐"],
            ["D2", "大原三千院 → 貴船神社 → 鞍馬火祭夜晚"],
            ["D3", "嵐山清晨散步 → 天龍寺 → 京都車站採買"]
          ]
        },
        10: {
          tags: ["紅葉最紅", "夜楓點燈", "全年最貴"],
          note: "京都整個 11 月平均住宿約平常價錢的 2.2 倍為全年最貴，11/21–23 勤勞感謝三連休那幾天約 2.9 倍、更是最擠最貴；熱門寺院建議提早入場或預約。",
          highlights: [
            ["楓紅盛宴", "11 月中下旬永觀堂與東福寺楓紅開最滿，通天橋人潮如織"],
            ["夜楓點燈", "高台寺與清水寺夜間特別參拜 11 月中旬起開始"],
            ["連假夾擊", "勤勞感謝三連休日本國內旅客湧入，餐廳與巴士都需排隊"]
          ],
          spots: [
            ["永觀堂", "京都賞楓第一名所，11 月下旬夜楓點燈最震撼"],
            ["東福寺通天橋", "俯瞰整片楓紅山谷，清晨開門時段人最少"],
            ["嵐山・常寂光寺", "楓紅與茅葺山門同框，順遊竹林與渡月橋"]
          ],
          itinerary: [
            ["D1", "東福寺清晨賞楓 → 伏見稻荷 → 祇園夜散步"],
            ["D2", "嵐山常寂光寺 → 天龍寺庭園 → 渡月橋夕陽"],
            ["D3", "永觀堂夜楓點燈 → 河原町晚餐 → 京都塔夜景"]
          ]
        },
        11: {
          tags: ["晚楓快結束", "終い弘法", "除夜鐘跨年"],
          note: "12 月初下鴨神社與光明寺晚楓快結束人潮減半，整個 12 月平均住宿約平常價錢的 1.5 倍；12/24–26 行憲連假那幾天約 1.7 倍、台灣旅客稍多，跨年除夜鐘最熱鬧。",
          highlights: [["晚楓快結束", "12 月初下鴨神社糺之森與光明寺楓葉仍在，價格已從 11 月最貴的時候回落"], ["終い弘法", "12/21 東寺弘法市（終い弘法）是全年最後一場市集，骨董與小吃攤最齊全"], ["除夜鐘聲", "12/31 夜晚各寺院敲響除夜鐘，知恩院大鐘聲最具代表性，跨年人潮集中祇園一帶"]],
          spots: [["下鴨神社", "12 月初糺之森晚楓快結束，落葉參道最有冬意"], ["東寺", "12/21 終い弘法市集，五重塔配市集人潮最有歲末感"], ["知恩院", "除夜鐘跨年代表，12/31 夜晚參拜人最多"]],
          itinerary: [["D1", "下鴨神社晚楓 → 京都御所 → 祇園夜散步"], ["D2", "東寺終い弘法市集 → 伏見稻荷大社 → 錦市場晚餐"], ["D3", "嵐山冬日散步 → 天龍寺庭園 → 京都車站採買"]]
        }
      },
      hokkaido: {
        0: {
          tags: ["粉雪滑雪", "流冰開場", "冰濤祭"],
          note: "1月札幌-7至-1°C粉雪正盛，整個 1 月平均住宿約平常價錢的 1.6 倍，1/9–11成人之日三連休那幾天約 2.0 倍、日本國內旅客集中，雪地行走務必穿防滑靴。",
          highlights: [["粉雪正盛", "1月雪質乾鬆，札幌近郊與二世谷滑雪場進入粉雪最佳期"], ["流冰靠岸", "1月下旬鄂霍次克海流冰陸續抵達網走與紋別，破冰船預定開航"], ["冰濤點燈", "支笏湖冰濤祭1月下旬至2月中旬舉行，冰雕夜間點燈最值得看"]],
          spots: [["小樽運河", "冬季雪景配煤氣燈，傍晚散步後吃壽司與甜點"], ["支笏湖", "冰濤祭期間湖畔冰雕林立，可順遊溫泉暖身"], ["札幌國際滑雪場", "距札幌約一小時車程，粉雪雪道適合各級滑雪者"]],
          itinerary: [["D1", "札幌大通公園雪景 → 地下街避寒購物 → 湯咖哩晚餐"], ["D2", "小樽運河雪景 → 堺町通玻璃工藝 → 海鮮丼晚餐"], ["D3", "支笏湖冰濤祭 → 溫泉泡湯 → 回札幌"]]
        },
        1: {
          tags: ["札幌雪祭", "撞上春節連假", "粉雪最好的時候"],
          note: "札幌雪祭 2 月上旬舉行，與台灣春節連假（2/4–10）重疊，機票與札幌住宿全年最貴，務必提早訂；路面結冰需防滑鞋。",
          highlights: [
            ["雪祭盛典", "大通公園巨型雪雕與冰雕 2 月上旬展出，夜間點燈最夢幻"],
            ["春節夾擊", "台灣春節與韓國新年（2/6–9）旅客集中，札幌房價約平常價錢的 2 倍"],
            ["粉雪之巔", "2 月雪質最乾鬆，近郊滑雪場與小樽雪景都在最佳狀態"]
          ],
          spots: [
            ["大通公園雪祭會場", "雪雕夜間光雕秀必看，順逛地下街避寒吃湯咖哩"],
            ["小樽運河", "雪燈之路期間運河兩岸燭光搖曳，配壽司與玻璃工藝"],
            ["白色戀人公園", "雪中歐風庭園與巧克力工廠，親子與情侶都適合"]
          ],
          itinerary: [
            ["D1", "札幌大通雪祭 → 地下街購物 → 湯咖哩晚餐"],
            ["D2", "小樽運河雪燈 → 壽司午餐 → 音樂盒堂"],
            ["D3", "白色戀人公園 → 札幌啤酒博物館 → 拉麵橫丁"]
          ]
        },
        2: {
          tags: ["春雪滑雪", "毛蟹當季", "春分三連休"],
          note: "3月雪祭熱潮退去，整個 3 月平均住宿約平常價錢的 1.3 倍、春雪滑雪最划算，3/20–22春分三連休那幾天約 1.8 倍、日本旅客增多，台灣228連假2/27–3/1尾巴也可銜接出發。",
          highlights: [["春雪划算", "3月雪場人潮減少，春雪滑雪價格與雪質取得最佳平衡"], ["流冰快結束", "鄂霍次克海流冰3月上旬快結束了，網走破冰船把握最後班次"], ["毛蟹肥美", "3月毛蟹與當季海鮮最肥美，札幌場外市場與小樽最值得吃"]],
          spots: [["札幌場外市場", "清晨海鮮丼與毛蟹最鮮，順買昆布與干貝乾貨"], ["小樽運河", "3月雪景漸融人潮減少，運河散步配壽司最悠閒"], ["網走流冰觀光船", "3月上旬搭破冰船看流冰快結束，配流冰館體驗"]],
          itinerary: [["D1", "札幌場外市場海鮮丼 → 大通公園 → 薄野晚餐"], ["D2", "小樽運河 → 壽司午餐 → 天狗山夜景"], ["D3", "近郊滑雪場春雪體驗 → 溫泉泡湯 → 回札幌"]]
        },
        3: {
          tags: ["櫻花開始開", "房價便宜", "黃金週前夕"],
          note: "整個 4 月平均住宿約平常價錢的 1.1 倍為全年相對便宜，櫻花4月下旬自松前與五稜郭開始，4/29黃金週起房價轉漲，雪融期路面泥濘需防水鞋。",
          highlights: [["櫻花初綻", "松前城與五稜郭櫻花約4月下旬開始，是北海道櫻季起點"], ["價格便宜", "4月避開雪祭與暑假最擠的時候，札幌住宿價格全年最便宜"], ["雪融泥濘", "4月上旬雪融路面濕滑泥濘，行程以市區與溫泉為主最穩"]],
          spots: [["五稜郭公園", "星形要塞櫻花4月下旬初綻，登塔俯瞰最壯觀"], ["松前城", "北海道最南櫻花名所，4月下旬櫻花祭預定開始"], ["定山溪溫泉", "雪融期泡湯最舒服，溪谷新綠與溫泉街散步"]],
          itinerary: [["D1", "札幌大通公園 → 北海道神宮 → 湯咖哩晚餐"], ["D2", "函館五稜郭櫻花 → 函館山夜景 → 海鮮晚餐"], ["D3", "定山溪溫泉 → 札幌車站購物 → 新千歲機場"]]
        },
        4: {
          tags: ["櫻花滿開", "芝櫻花海", "黃金週後"],
          note: "5月櫻花上旬滿開、芝櫻中下旬接著來，整個 5 月平均住宿約平常價錢的 1.2 倍，但 5/1–5黃金週那幾天住宿約 2.3 倍、最擠，過後回落，避開該段最划算。",
          highlights: [["櫻花滿開", "札幌圓山公園與五稜郭櫻花5月上旬滿開，花期比本州晚約一個月"], ["芝櫻接著來", "東藻琴與滝上芝櫻5月中下旬盛開，粉紅花毯鋪滿山丘"], ["湖畔花火", "洞爺湖花火4月下旬起每晚施放，湖畔溫泉邊看煙火最浪漫"]],
          spots: [["圓山公園", "札幌櫻花滿開5月上旬最盛，順遊北海道神宮"], ["東藻琴芝櫻公園", "5月中下旬芝櫻花毯最壯觀，建議自駕前往道東"], ["洞爺湖", "每晚湖上花火配溫泉，湖畔散步看羊蹄山"]],
          itinerary: [["D1", "札幌圓山公園賞櫻 → 北海道神宮 → 薄野晚餐"], ["D2", "洞爺湖溫泉 → 湖畔花火 → 湖景早餐"], ["D3", "小樽運河 → 海鮮丼午餐 → 回札幌"]]
        },
        5: {
          tags: ["無梅雨", "端午連假", "新綠初夏"],
          note: "北海道是全日本唯一無梅雨的地區，6 月晴朗涼爽；端午請 2 休 5（6/5–9）可完整利用，薰衣草 6 月下旬漸開、7 月才滿開。",
          highlights: [
            ["避雨天堂", "本州梅雨季時北海道晴空萬里，氣溫 13–22°C 最宜戶外活動"],
            ["新綠初夏", "札幌大通公園新綠與丁香花開，戶外啤酒花園陸續開張"],
            ["花季剛開始", "富良野薰衣草 6 月下旬開始變色，人潮尚未湧入最划算"]
          ],
          spots: [
            ["大通公園", "新綠草坪與電視塔同框，順逛狸小路商店街"],
            ["小樽運河", "初夏海風舒適，運河散步配海鮮丼與玻璃工藝"],
            ["富良野・美瑛", "6 月下旬花田漸開，青池與四季彩之丘一日串遊"]
          ],
          itinerary: [
            ["D1", "札幌大通公園 → 北海道神宮 → 海鮮居酒屋"],
            ["D2", "小樽運河 → 天狗山夜景 → 壽司晚餐"],
            ["D3", "富良野花田 → 美瑛青池 → 回札幌"]
          ]
        },
        6: {
          tags: ["薰衣草開最滿", "海之日三連休", "避暑涼爽"],
          note: "7 月富良野薰衣草月中開最滿，整個 7 月平均住宿約平常價錢的 1.9 倍、人開始變多；7/17–19 海之日三連休那幾天約 2.4 倍、國內旅客最擠最貴，避開該週最划算。",
          highlights: [
            ["薰衣草花海", "富田農場 7 月中旬薰衣草與彩色花田齊開，北海道夏日招牌"],
            ["啤酒花園", "札幌大通公園啤酒花園 7 月中旬至 8 月中旬預定開張，夜晚最熱鬧"],
            ["避暑天堂", "7 月札幌 17–26°C 乾爽涼快，是全日本最舒服的避暑地"]
          ],
          spots: [
            ["富良野富田農場", "薰衣草花田配十勝岳連峰，建議自駕或搭薰衣草巴士前往"],
            ["美瑛青池", "夢幻藍色池水配白樺枯木，順遊四季彩之丘花田"],
            ["札幌大通公園", "啤酒花園與電視塔夜景，夏夜散步吃成吉思汗烤肉"]
          ],
          itinerary: [
            ["D1", "札幌大通公園啤酒花園 → 薄野晚餐 → 藻岩山夜景"],
            ["D2", "富良野薰衣草＋美瑛青池一日遊"],
            ["D3", "小樽運河散步 → 海鮮市場 → 新千歲機場採買"]
          ]
        },
        7: {
          tags: ["避暑盛夏", "哈密瓜季", "盂蘭盆最擠的時候"],
          note: "8月札幌19–27°C避暑最舒服，整個 8 月平均住宿約平常價錢的 1.9 倍，8/13–16盂蘭盆那幾天約 2.7 倍、日本返鄉最擠最貴，避開該段或提早訂房。",
          highlights: [["盛夏涼爽", "8月北海道19–27°C乾爽涼快，是日本盛夏避暑最推薦地"], ["哈密瓜甜", "夕張哈密瓜8月進入產季最擠的時候，富良野與札幌市場都吃得到"], ["夏夜乾杯", "大通公園啤酒花園7月下旬至8月中旬開張，夜晚人潮最熱鬧"]],
          spots: [["富良野花田", "薰衣草快結束了，向日葵與彩色花田8月接著來盛開"], ["大通公園", "啤酒花園夏夜最熱鬧，配成吉思汗烤肉與電視塔夜景"], ["小樽運河", "盛夏海風涼爽，運河散步配海鮮丼與甜點"]],
          itinerary: [["D1", "札幌大通公園啤酒花園 → 狸小路購物 → 成吉思汗烤肉晚餐"], ["D2", "富良野向日葵花田 → 美瑛青池 → 哈密瓜甜點"], ["D3", "小樽運河散步 → 堺町通購物 → 回札幌"]]
        },
        8: {
          tags: ["美食節", "最早紅葉", "中秋連假"],
          note: "整個 9 月平均住宿約平常價錢的 1.3 倍，台灣中秋請2休5（9/11–15）那幾天約 1.3 倍、好請假，9/18–20敬老之日三連休約 1.8 倍、日本國內旅客增多，札幌美食節人潮最旺。",
          highlights: [["豐收美食", "札幌秋季豐收美食節9月在大通公園舉行，吃遍北海道秋味"], ["紅葉初染", "層雲峽紅葉9月中下旬轉紅，是日本最早迎來紅葉的地區之一"], ["秋涼舒服", "9月札幌14–22°C秋高氣爽，戶外散步與溫泉都最舒服"]],
          spots: [["大通公園", "秋季豐收美食節9月登場，和牛海鮮與甜點一次吃齊"], ["層雲峽", "9月中下旬溪谷紅葉初染，纜車上黑岳看層次最美"], ["北海道神宮", "秋日林蔭散步最舒服，順吃六花亭判官餅"]],
          itinerary: [["D1", "札幌大通公園美食節 → 狸小路購物 → 薄野晚餐"], ["D2", "層雲峽紅葉 → 黑岳纜車 → 溫泉泡湯"], ["D3", "北海道神宮 → 札幌車站採買 → 新千歲機場"]]
        },
        9: {
          tags: ["紅葉銀杏", "撞上國慶連假", "初雪山區"],
          note: "整個 10 月平均住宿約平常價錢的 1.4 倍，台灣國慶10/9–11撞日本體育之日三連休同段，那幾天住宿約 2.0 倍，札幌與溫泉區最搶手，務必提早訂房。",
          highlights: [["溪谷楓紅", "定山溪紅葉10月中旬最盛，溪谷楓林配溫泉最值得專程前往"], ["銀杏金黃", "北海道大學銀杏大道10月下旬金黃滿開，校園散步最有秋意"], ["山區初雪", "10月山區偶現初雪，登山行程需備保暖衣物與防滑鞋"]],
          spots: [["定山溪溫泉", "10月中旬紅葉最盛，溫泉街散步配溪谷楓景"], ["北海道大學", "銀杏大道10月下旬金黃，校園博物館順遊半日"], ["大通公園", "秋日散步配電視塔，順逛地下街與狸小路"]],
          itinerary: [["D1", "札幌大通公園 → 北海道大學銀杏大道 → 薄野晚餐"], ["D2", "定山溪紅葉 → 溫泉泡湯 → 溪谷散步"], ["D3", "小樽運河秋景 → 海鮮丼午餐 → 回札幌"]]
        },
        10: {
          tags: ["人少房價便宜", "燈樹節", "雪場初開"],
          note: "整個 11 月平均住宿約平常價錢的 1.1 倍、換季最甜，白色燈樹節11月下旬點燈，11/21–23勤勞感謝連假那幾天約 1.8 倍、日本旅客增多，避開該段更划算。",
          highlights: [["燈海點亮", "大通公園燈飾11月下旬起點亮，初雪夜晚散步最有氣氛"], ["人少房價便宜", "11月雪季與紅葉之間換季，札幌住宿價格全年相對便宜"], ["雪場初開", "近郊滑雪場11月下旬陸續開放，初雪粉雪適合熱身體驗"]],
          spots: [["大通公園", "白色燈樹節11月下旬點燈，電視塔展望台看燈海"], ["小樽運河", "初雪運河配煤氣燈，傍晚散步後吃壽司"], ["藻岩山", "纜車上山看札幌初雪夜景，燈海與雪景同框"]],
          itinerary: [["D1", "大通公園燈樹節 → 狸小路購物 → 湯咖哩晚餐"], ["D2", "小樽運河初雪散步 → 音樂盒堂 → 壽司晚餐"], ["D3", "近郊滑雪場初雪體驗 → 札幌車站採買 → 新千歲機場"]]
        },
        11: {
          tags: ["慕尼黑聖誕市集", "雪季開場", "行憲連假"],
          note: "12 月札幌 -4 至 2°C 進入雪季，整個 12 月平均住宿約平常價錢的 1.7 倍；大通公園慕尼黑聖誕市集至 12/25，台灣行憲連假 12/24–26 那幾天約 1.9 倍、旅客集中。",
          highlights: [
            ["聖誕市集", "大通公園慕尼黑聖誕市集 11 月下旬至 12/25，熱紅酒配德式點心"],
            ["白色燈樹節", "大通公園與站前通燈飾 11 月下旬起點亮，雪地燈海最浪漫"],
            ["滑雪開場", "12 月中下旬近郊滑雪場陸續開放，粉雪初體驗正是時候"]
          ],
          spots: [
            ["大通公園", "聖誕市集與燈樹節同場，電視塔展望台看雪夜全景"],
            ["小樽運河", "雪景運河配煤氣燈，傍晚點燈後氣氛最佳"],
            ["藻岩山", "日本新三大夜景之一，纜車上山看札幌雪夜燈海"]
          ],
          itinerary: [
            ["D1", "大通公園聖誕市集 → 薄野晚餐 → 藻岩山夜景"],
            ["D2", "小樽運河雪景 → 海鮮丼午餐 → 堺町通購物"],
            ["D3", "近郊滑雪場半日體驗 → 札幌車站採買"]
          ]
        }
      },
      fukuoka: {
        0: {
          tags: ["恵比須大祭", "成人之日連休", "全年最低房價"],
          note: "整個 1 月平均房價約平常價錢的 1.0 倍，是全年最好訂的月份；但 1/8–11 十日恵比須正月大祭撞上 1/9–11 成人之日三連休，那幾天房價約 1.3 倍，博多站周邊會熱鬧一點。",
          highlights: [
            ["恵比須大祭", "十日恵比須神社 1/8–11 正月大祭，求福笹祈福人潮最旺"],
            ["屋台鍋物", "1 月低溫 4–10°C，中洲屋台配水炊鍋與牛腸鍋最暖身"],
            ["人少好訂房", "房價約平常價錢的 1.0 倍，熱門屋台與旅館平日多半免排隊"]
          ],
          spots: [
            ["十日恵比須神社", "1/8–11 大祭期間求福笹，夜間攤販燈火最熱鬧"],
            ["中洲屋台街", "沿那珂川一字排開，拉麵與關東煮邊吃邊暖身"],
            ["博多舊市街", "櫛田神社與東長寺徒步可達，冬日人少好慢慢逛"]
          ],
          itinerary: [
            ["D1", "博多站抵達 → 十日恵比須神社大祭 → 中洲屋台晚餐"],
            ["D2", "櫛田神社 → 博多舊市街 → 天神地下街"],
            ["D3", "大濠公園散步 → 福岡塔夜景 → 博多拉麵"]
          ]
        },
        1: {
          tags: ["太宰府梅花", "春節機票貴", "人少的時候低房價"],
          note: "整個 2 月平均房價約平常價錢的 1.0 倍仍在低點，台灣春節 2/4–10 那幾天房價約 1.1 倍、機票偏貴，避開春節那週，太宰府梅花最清靜。",
          highlights: [
            ["太宰府梅香", "太宰府天滿宮 2 月梅花盛開，飛梅傳說本殿前最值得看"],
            ["春節價差", "2/4–10 台灣春節機票漲，福岡住宿仍約平常價錢的 1.0 倍"],
            ["博多座戲劇", "博多座 2 月歌舞伎與舞台劇排檔，雨天室內行程最推薦"]
          ],
          spots: [
            ["太宰府天滿宮", "2 月梅花滿園，參道梅枝餅配熱茶最應景"],
            ["博多座", "福岡代表劇場，晚場戲碼接中洲夜宵剛好"],
            ["福岡亞洲美術館", "天神商圈室內展覽，冬雨天躲雨好去處"]
          ],
          itinerary: [
            ["D1", "太宰府賞梅 → 九州國立博物館 → 博多座晚場"],
            ["D2", "天神地下街 → 福岡亞洲美術館 → 中洲屋台"],
            ["D3", "大濠公園 → 博多運河城 → 機場採買"]
          ]
        },
        2: {
          tags: ["全日最早滿開", "春分三連休", "舞鶴公園夜櫻"],
          note: "福岡是日本櫻花開花最早的城市之一，3 月底滿開；3/20–22 春分三連休日本國內人潮偏多，滿開週末舞鶴公園夜櫻最擠。",
          highlights: [
            ["最早滿開", "福岡櫻花 3 月下旬滿開，比東京大阪早約一週，追花搶先機"],
            ["夜櫻盛典", "舞鶴公園櫻花祭夜間點燈，福岡城跡配櫻花海最經典"],
            ["春分人潮", "3/20–22 日本三連休，太宰府與天神商圈人潮明顯增加"]
          ],
          spots: [
            ["舞鶴公園・福岡城跡", "約千棵櫻花環繞城跡，夜櫻點燈期間最熱鬧"],
            ["西公園", "福岡賞櫻名所，展望台可俯瞰博多灣與櫻花海"],
            ["太宰府天滿宮", "3 月櫻花接著來梅花，參道梅枝餅配星巴克概念店"]
          ],
          itinerary: [
            ["D1", "舞鶴公園賞櫻 → 大濠公園散步 → 天神屋台晚餐"],
            ["D2", "太宰府天滿宮 → 九州國立博物館 → 博多拉麵"],
            ["D3", "西公園櫻花海 → 博多運河城購物 → 中洲夜景"]
          ]
        },
        3: {
          tags: ["櫻花快謝了", "粉蝶盛開", "清明連假人潮"],
          note: "整個 4 月平均房價約平常價錢的 1.5 倍為春季高點，清明連假 4/3–6 那幾天約 1.6 倍、台灣旅客集中，4 月中旬後人潮退去、粉蝶花正盛。",
          highlights: [
            ["櫻花快謝了", "4 月上旬舞鶴公園櫻花收尾，落櫻配新綠最輕鬆"],
            ["海濱花毯", "海之中道 4 月粉蝶花與鬱金香齊開，藍色花毯最上鏡"],
            ["藤花接著來", "4 月下旬藤花接著來，太宰府與近郊藤棚陸續開最滿"]
          ],
          spots: [
            ["海之中道海濱公園", "4 月粉蝶花海與鬱金香同框，租單車環園最省力"],
            ["舞鶴公園", "4 月上旬落櫻滿地，福岡城跡草坪野餐正舒服"],
            ["能古島", "渡輪 10 分鐘登島，春季花田與海景一次看個夠"]
          ],
          itinerary: [
            ["D1", "舞鶴公園櫻尾 → 大濠公園 → 天神晚餐"],
            ["D2", "海之中道粉蝶花 → 水族館 → 博多海鮮丼"],
            ["D3", "能古島花田 → 博多運河城 → 中洲散步"]
          ]
        },
        4: {
          tags: ["どんたく祭典", "黃金週最擠的時候", "月中後回落"],
          note: "整個 5 月平均房價約平常價錢的 1.2 倍，但 5/3–4 博多どんたく撞上黃金週，人最多、人潮達兩百萬級，那幾天房價約 2.3 倍，5 月中旬後回落最適合短途快閃。",
          highlights: [
            ["どんたく熱", "博多どんたく港まつり 5/3–4 登場，花車遊行擠滿明治通"],
            ["黃金週價", "4/29–5/5 日本黃金週住宿最緊，5 月中旬後明顯回落"],
            ["快閃剛好", "5 月高溫 24°C 乾爽舒適，3 天 2 夜吃逛福岡剛好"]
          ],
          spots: [
            ["博多站前廣場", "どんたく主舞台與花車起點，5/3–4 人潮最集中"],
            ["大濠公園", "5 月湖畔新綠舒適，晨跑與散步體感最佳"],
            ["糸島海岸", "5 月海風涼爽，白色鳥居與咖啡店適合半日自駕"]
          ],
          itinerary: [
            ["D1", "博多どんたく遊行 → 天神商圈 → 屋台晚餐"],
            ["D2", "大濠公園散步 → 福岡城跡 → 博多拉麵"],
            ["D3", "糸島半日遊 → 博多運河城 → 機場返程"]
          ]
        },
        5: {
          tags: ["梅雨雨最多", "房價低點", "端午連假"],
          note: "6 月降雨率 46% 為全年最高，整個 6 月平均房價約平常價錢的 1.0 倍回到低點；台灣端午請 2 休 5 在 6/5–9，那幾天約 1.1 倍，雨天行程先排室內。",
          highlights: [
            ["梅雨對策", "6 月降雨率 46%，天神地下街連通百貨雨天照逛"],
            ["便宜的時候", "梅雨人少的時候房價約平常價錢的 1.0 倍，熱門旅館好訂又便宜"],
            ["撞上端午連假", "台灣 6/5–9 請 2 休 5，機票比平日貴、住宿仍便宜"]
          ],
          spots: [
            ["天神地下街", "歐風地下街連通百貨與地鐵，梅雨天全程不淋雨"],
            ["博多運河城", "室內水舞與購物齊全，雨天消磨半天最方便"],
            ["福岡塔", "雨後登塔看博多灣雲海，傍晚燈光最有氣氛"]
          ],
          itinerary: [
            ["D1", "天神地下街 → 博多運河城 → 屋台晚餐"],
            ["D2", "福岡塔 → 百道海濱散步 → 天神居酒屋"],
            ["D3", "太宰府雨中參拜 → 博多站採買 → 機場返程"]
          ]
        },
        6: {
          tags: ["祇園山笠", "追い山清晨", "海之日連休"],
          note: "博多祇園山笠 7/1–15 登場、7/15 清晨追い山最熱血，整個 7 月平均房價約平常價錢的 1.3 倍；7/17–19 海之日三連休接著來，那幾天房價約 1.8 倍，人潮再衝一波。",
          highlights: [
            ["山笠開跑", "博多祇園山笠 7/1–15 舉行，飾山笠立於市區各處"],
            ["清晨決戰", "7/15 清晨追い山扛山車競速，櫛田神社前最震撼"],
            ["折扣季開", "7 月夏季折扣開跑，天神與博多百貨折扣最有感"]
          ],
          spots: [
            ["櫛田神社", "山笠祭起點，7/15 清晨追い山從此出發"],
            ["博多運河城", "飾山笠展示點之一，購物順看祭典裝飾"],
            ["天神商圈", "7 月折扣季主戰場，百貨與地下街一起掃貨"]
          ],
          itinerary: [
            ["D1", "櫛田神社參拜 → 飾山笠巡禮 → 中洲屋台"],
            ["D2", "清晨追い山觀賽 → 大濠公園休息 → 天神折扣購物"],
            ["D3", "博多運河城 → 福岡塔 → 機場採買"]
          ]
        },
        7: {
          tags: ["大濠花火", "盂蘭盆人潮", "颱風留意"],
          note: "8 月高溫 32°C 最熱，整個 8 月平均房價約平常價錢的 1.3 倍，盂蘭盆 8/13–16 日本國內返鄉人潮多、那幾天房價約 2.1 倍，颱風季務必留彈性行程。",
          highlights: [
            ["湖畔花火", "大濠公園花火 8 月上旬預定登場，湖面倒影最美"],
            ["盂蘭盆假", "8/13–16 日本盂蘭盆假期，車站與機場人潮最擠"],
            ["糸島避暑", "糸島海岸咖啡配海風，盛夏看海吹風最消暑"]
          ],
          spots: [
            ["大濠公園", "8 月上旬花火主場，湖畔草坪提早卡位最重要"],
            ["糸島櫻井二見浦", "白色鳥居配海岸咖啡，夕陽時段人潮最旺"],
            ["百道海濱公園", "福岡塔旁人工沙灘，傍晚散步避開正午烈日"]
          ],
          itinerary: [
            ["D1", "大濠公園花火 → 天神晚餐 → 中洲夜景"],
            ["D2", "糸島海岸咖啡 → 櫻井二見浦 → 海鮮午餐"],
            ["D3", "福岡塔 → 百道海濱 → 博多站採買"]
          ]
        },
        8: {
          tags: ["放生会祭典", "中秋連假撞在一起", "下旬人潮退"],
          note: "整個 9 月平均房價約平常價錢的 1.2 倍，台灣中秋請 2 休 5 在 9/11–15 撞上放生会、那幾天約 1.3 倍，緊接 9/18–20 敬老三連休約 1.7 倍，9 月下旬人潮退去最好逛。",
          highlights: [
            ["放生会熱", "筥崎宮放生会 9/12–18 舉行，參道攤販綿延最熱鬧"],
            ["雙連假撞", "9/11–15 台灣中秋連假接 9/18–20 日本敬老三連休"],
            ["餐廳好訂", "9 月人潮緩和，人氣拉麵與屋台候位明顯變短"]
          ],
          spots: [
            ["筥崎宮", "放生会主場，9/12–18 參道夜市攤販最密集"],
            ["博多舊市街", "9 月天氣轉涼，櫛田神社與町家散步最舒服"],
            ["大濠公園", "初秋湖畔涼爽，傍晚散步接天神晚餐剛好"]
          ],
          itinerary: [
            ["D1", "筥崎宮放生会 → 博多舊市街 → 屋台晚餐"],
            ["D2", "大濠公園散步 → 天神商圈 → 中洲夜景"],
            ["D3", "太宰府天滿宮 → 博多運河城 → 機場返程"]
          ]
        },
        9: {
          tags: ["美食快閃最推薦", "雙國連假撞在一起", "秋高氣爽"],
          note: "整個 10 月平均房價約平常價錢的 1.2 倍，但 10/9–11 台灣國慶撞日本體育之日三連休，那幾天房價約 1.9 倍；避開該週，10 月乾爽涼爽是全年美食快閃最推薦。",
          highlights: [
            ["快閃最推薦", "10 月高溫 23°C 乾爽舒適，週末快閃福岡體感滿分"],
            ["雙假同週", "10/9–11 台日雙連假同週，機酒價格與人潮齊衝高"],
            ["舊市街遊", "博多舊市街秋日散步，櫛田神社與町家最有味道"]
          ],
          spots: [
            ["博多舊市街", "櫛田神社周邊町家林立，秋日徒步最有氛圍"],
            ["中洲屋台街", "10 月夜晚涼爽，屋台拉麵與串燒候位最剛好"],
            ["福岡城跡", "秋高氣爽登高望遠，博多灣景色一覽無遺"]
          ],
          itinerary: [
            ["D1", "博多舊市街 → 櫛田神社 → 中洲屋台"],
            ["D2", "福岡城跡 → 大濠公園 → 天神美食巡禮"],
            ["D3", "太宰府天滿宮 → 博多站採買 → 機場返程"]
          ]
        },
        10: {
          tags: ["太宰府紅葉", "勤勞感謝連假", "聖誕市集剛開"],
          note: "11 月下旬太宰府紅葉最紅，整個 11 月平均住宿約平常價錢的 1.4 倍，11/21–23 日本勤勞感謝連假那幾天約 2.1 倍、國內旅客偏多；博多車站聖誕市集 11 月中旬預定開幕。",
          highlights: [
            ["紅葉最紅", "太宰府天滿宮與竈門神社 11 月下旬楓紅，九州賞楓代表地"],
            ["連假效應", "11/21–23 日本三連休太宰府參道擁擠，建議平日清晨前往"],
            ["市集剛開", "博多車站聖誕市集 11 月中旬起熱紅酒與燈飾，冬季氛圍開跑"]
          ],
          spots: [
            ["太宰府天滿宮", "紅葉配朱紅本殿，參道梅枝餅邊走邊吃最經典"],
            ["竈門神社", "太宰府近郊賞楓秘境，石階楓紅與展望台視野絕佳"],
            ["博多車站前廣場", "聖誕市集與燈飾 11 月中旬登場，順逛車站百貨採買"]
          ],
          itinerary: [
            ["D1", "太宰府天滿宮賞楓 → 竈門神社 → 天神晚餐"],
            ["D2", "柳川遊船 → 博多運河城購物 → 屋台晚餐"],
            ["D3", "博多車站聖誕市集 → 櫛田神社 → 機場採買"]
          ]
        },
        11: {
          tags: ["聖誕市集最後幾天", "行憲連假", "跨年公休注意"],
          note: "博多車站聖誕市集至 12/25，整個 12 月平均房價約平常價錢的 1.3 倍，台灣行憲連假 12/24–26 撞市集最後幾天、那幾天房價約 1.5 倍；12/29 起日本店家陸續公休。",
          highlights: [
            ["市集最後幾天", "博多車站聖誕市集至 12/25，熱紅酒與燈飾最濃"],
            ["聖誕連假", "12/24–26 台灣行憲連假，市集最後週末人潮最擠"],
            ["跨年公休", "12/29 起日本店家陸續休假，跨年行程先查營業時間"]
          ],
          spots: [
            ["博多車站前廣場", "聖誕市集與光之街燈飾，12/25 前夜晚最熱鬧"],
            ["天神中央公園", "聖誕市集分會場，燈飾與攤販逛起來更寬敞"],
            ["中洲屋台街", "冬夜屋台熱湯暖身，12 月夜晚氣氛最濃"]
          ],
          itinerary: [
            ["D1", "博多車站聖誕市集 → 天神燈飾 → 屋台晚餐"],
            ["D2", "太宰府天滿宮 → 博多運河城 → 中洲夜景"],
            ["D3", "大濠公園散步 → 博多站採買 → 機場返程"]
          ]
        }
      },
      okinawa: {
        0: {
          tags: ["賞鯨季", "八重岳櫻", "海景最甜"],
          note: "1 月 15–20°C 不能下水，整個 1 月平均海景渡假村約平常價錢的 1.0 倍為全年最甜；1/9–11 成人之日三連休那幾天約 1.4 倍，之後日本國內旅客退潮。",
          highlights: [["座頭鯨躍海", "慶良間座間味賞鯨船 1–3 月出航，近距離看座頭鯨躍出海面"], ["八重岳櫻開", "八重岳櫻花 1 月下旬起綻放，是日本最早的櫻花季"], ["海景房最甜", "海景渡假村約平常價錢的 1.0 倍，冬季升級海景房最划算"]],
          spots: [["座間味島", "賞鯨船出發地，慶良間藍在冬季一樣透亮"], ["八重岳", "山頂櫻花隧道 1 月下旬起開花，自駕上山最方便"], ["美麗海水族館", "不能下水的季節，室內看鯨鯊一樣震撼"]],
          itinerary: [["D1", "那霸國際通 → 首里城 → 瀨長島夕陽"], ["D2", "座間味賞鯨船 → 慶良間海景 → 那霸晚餐"], ["D3", "八重岳賞櫻 → 美麗海水族館 → 名護晚餐"]]
        },
        1: {
          tags: ["櫻花祭", "賞鯨黃金", "春節錯峰"],
          note: "整個 2 月平均房價約平常價錢的 1.1 倍仍相對低，台灣春節 2/4–10 那幾天房價約 1.2 倍、機票貴；沖繩櫻花祭 2 月上旬登場，賞鯨也進入最好的時候。",
          highlights: [["緋寒櫻濃粉", "寒緋櫻是濃粉紅色，2 月上旬櫻花祭在名護與今歸仁最盛"], ["賞鯨最好的時候", "2 月座頭鯨活動最頻繁，座間味賞鯨成功率全年最高"], ["春節錯峰住", "春節機票貴但房價約平常價錢的 1.1 倍，住渡假村比東京大阪划算"]],
          spots: [["今歸仁城跡", "城牆配緋寒櫻，2 月上旬櫻花祭主場"], ["座間味島", "賞鯨出航點，半日船班最熱門"], ["國際通", "春節採買沖繩伴手禮，牧志市場吃海鮮"]],
          itinerary: [["D1", "那霸國際通 → 牧志市場 → 首里城"], ["D2", "今歸仁城跡賞櫻 → 美麗海水族館 → 古宇利島"], ["D3", "座間味賞鯨船 → 瀨長島 → 那霸晚餐"]]
        },
        2: {
          tags: ["海開き", "水溫偏涼", "春分連休"],
          note: "整個 3 月平均房價約平常價錢的 1.2 倍，台灣 228 連假 2/27–3/1 尾巴與日本春分三連休 3/20–22 先後到，春分那幾天房價約 1.7 倍；海開き 3 月下旬起海灘陸續開放。",
          highlights: [["海灘陸續開", "海開き 3 月下旬起各海灘陸續開放水域，戲水季正式開始"], ["水溫二十二", "3 月水溫約 22°C 下水偏涼，浮潛建議穿防寒衣"], ["春分三連休", "3/20–22 春分三連休日本國內旅客多，熱門景點提早訂"]],
          spots: [["波之上海灘", "那霸市區海灘，海開き後最方便下水"], ["瀨長島", "3 月海風涼爽，夕陽與飛機起降同框"], ["首里城", "春分連休人潮多，建議清晨入場避開團客"]],
          itinerary: [["D1", "首里城 → 國際通購物 → 牧志市場晚餐"], ["D2", "波之上海灘戲水 → 瀨長島夕陽 → 那霸晚餐"], ["D3", "美麗海水族館 → 古宇利島自駕 → 名護晚餐"]]
        },
        3: {
          tags: ["梅雨前戲水", "清明連假", "慶良間浮潛"],
          note: "整個 4 月平均房價約平常價錢的 1.4 倍，清明連假 4/3–6 那幾天約 1.5 倍、台灣旅客多；4 月是梅雨前最佳戲水這段時間，4/29 起黃金週人潮再升。",
          highlights: [["慶良間透藍", "4 月慶良間浮潛透明度高，水溫回升下水剛剛好"], ["梅雨來之前", "梅雨來臨前晴天多，是上半年最穩定的戲水期"], ["清明人潮多", "清明連假 4/3–6 台灣旅客集中，租車與船班提早訂"]],
          spots: [["阿嘉島", "慶良間跳島浮潛，海龜出沒機率高"], ["古宇利島", "4 月海色最藍，跨海大橋自駕必停"], ["殘波岬", "燈塔配斷崖海景，梅雨前夕陽最乾淨"]],
          itinerary: [["D1", "那霸國際通 → 首里城 → 瀨長島夕陽"], ["D2", "慶良間阿嘉島浮潛 → 座間味海景 → 那霸晚餐"], ["D3", "古宇利島自駕 → 美麗海水族館 → 殘波岬夕陽"]]
        },
        4: {
          tags: ["最早入梅", "那霸龍舟", "撞黃金週"],
          note: "整個 5 月平均房價約平常價錢的 1.2 倍，但勞動連假 4/30–5/2 撞上日本黃金週 4/29–5/5，那幾天房價約 2.6 倍；沖繩 5 月中旬最早入梅，降雨率 46% 全年最高。",
          highlights: [["那霸龍舟祭", "那霸ハーリー龍舟 5/3–5 在那霸港競渡，黃金週限定熱鬧"], ["中旬入梅雨", "沖繩 5 月中旬最早入梅，降雨率 46% 出門必帶雨具"], ["黃金週撞假", "勞動連假撞黃金週，熱門餐廳與租車一位難求"]],
          spots: [["那霸港", "5/3–5 龍舟競渡現場，攤販與太鼓最熱鬧"], ["玉泉洞", "梅雨天最推薦室內景點，鐘乳石洞恆溫涼爽"], ["國際通", "雨天購物避雨，牧志市場吃沖繩料理"]],
          itinerary: [["D1", "那霸港龍舟祭 → 國際通購物 → 牧志市場晚餐"], ["D2", "玉泉洞 → 平和祈念公園 → 瀨長島夕陽"], ["D3", "美麗海水族館 → 古宇利島自駕 → 名護晚餐"]]
        },
        5: {
          tags: ["梅雨快結束", "慰靈日", "出梅轉晴"],
          note: "6 月沖繩梅雨季降雨率約 44%，6 月下旬出梅後轉為晴朗藍海；整個 6 月平均住宿約平常價錢的 1.3 倍，台灣端午請 2 休 5（6/5–9）那幾天也約 1.3 倍、旅客稍多。",
          highlights: [
            ["梅雨結束後", "6 月下旬梅雨結束後，海水透明度回升，是暑假漲價前下水最好的時候"],
            ["慰靈日", "6/23 慰靈日平和祈念公園舉行追悼儀式，行程安排宜保持莊重"],
            ["颱風前哨", "6 月颱風尚少，但海況變化快，出海行程保留彈性最保險"]
          ],
          spots: [
            ["美麗海水族館", "雨天最推薦的室內景點，黑潮之海大水槽看鯨鯊最震撼"],
            ["古宇利島", "出梅後古宇利大橋海景最藍，自駕環島順吃蝦蝦飯"],
            ["首里城", "復興中的琉球王國象徵，梅雨空檔散步最清幽"]
          ],
          itinerary: [
            ["D1", "首里城 → 國際通購物 → 牧志市場晚餐"],
            ["D2", "美麗海水族館 → 古宇利島自駕 → 名護晚餐"],
            ["D3", "平和祈念公園 → 玉泉洞 → 瀨長島夕陽"]
          ]
        },
        6: {
          tags: ["海水最透明", "暑假人多", "海之日三連休"],
          note: "7 月沖繩海水透明度最高但也是暑假人多，整個 7 月平均住宿約平常價錢的 1.9 倍；7/17–19 海之日三連休那幾天約 2.4 倍、日本國內旅客集中，颱風季也已開始，建議加保不便險。",
          highlights: [
            ["藍海之巔", "梅雨結束後，海水透明度全年最高，浮潛與離島船班最熱門"],
            ["連假人潮", "海之日三連休與暑假重疊，熱門海灘與租車需提早預訂"],
            ["颱風戒備", "7 月起颱風機率上升，行程留一天彈性、船班以官方公告為準"]
          ],
          spots: [
            ["古宇利島", "跨海大橋配翡翠海色，7 月清晨人少水色最透"],
            ["青之洞窟", "真榮田岬浮潛看藍色洞窟，夏季水溫最舒適"],
            ["美麗海水族館", "正午避暑最推薦，黑潮之海鯨鯊餵食秀必看"]
          ],
          itinerary: [
            ["D1", "那霸國際通 → 首里城 → 瀨長島夕陽"],
            ["D2", "美麗海水族館 → 古宇利島跨海大橋 → 恩納村海灘"],
            ["D3", "青之洞窟浮潛 → 美國村購物 → 那霸晚餐"]
          ]
        },
        7: {
          tags: ["颱風最高", "盂蘭盆", "舊盆太鼓"],
          note: "8 月颱風機率全年最高，整個 8 月平均房價約平常價錢的 2.0 倍為全年最貴；盂蘭盆 8/13–16 那幾天房價約 2.8 倍、日本國內旅客集中，建議加保不便險。",
          highlights: [["颱風備案先", "8 月颱風最頻繁，出海行程務必留室內備案與不便險"], ["太鼓舞盛典", "舊盆エイサー 8 月中旬在各地登場，太鼓舞是沖繩夏日象徵"], ["人多房價高", "暑假加盂蘭盆房價約平常價錢的 2.0 倍，訂房越早越省"]],
          spots: [["美麗海水族館", "颱風天室內最推薦，黑潮之海看鯨鯊避雨"], ["沖繩世界", "玉泉洞加文化王國，雨天一整天都好逛"], ["美國村", "北谷海濱購物餐飲，颱風空檔看夕陽"]],
          itinerary: [["D1", "那霸國際通 → 首里城 → 瀨長島夕陽"], ["D2", "美麗海水族館 → 古宇利島自駕 → 名護晚餐"], ["D3", "沖繩世界玉泉洞 → 美國村購物 → 那霸晚餐"]]
        },
        8: {
          tags: ["秋颱留意", "中秋連假", "海水仍暖"],
          note: "整個 9 月平均房價約平常價錢的 1.5 倍，台灣中秋請 2 休 5（9/11–15）那幾天約 1.6 倍，日本敬老之日三連休 9/18–20 約 2.0 倍，先後到；暑假結束人潮緩，但秋颱仍活躍。",
          highlights: [["人潮退潮後", "暑假結束知名餐廳與渡假村都好訂，慢慢逛最悠閒"], ["海水仍溫暖", "9 月海水仍暖可下水，浮潛透明度維持高檔"], ["秋颱要戒備", "秋颱 9 月仍活躍，船班以官方公告為準留彈性"]],
          spots: [["慶良間諸島", "9 月海水暖人潮少，跳島浮潛最舒服"], ["青之洞窟", "真榮田岬浮潛看藍洞，水溫仍適合下水"], ["瀨長島", "秋日夕陽配海風，咖啡廳看飛機起降"]],
          itinerary: [["D1", "那霸國際通 → 首里城 → 瀨長島夕陽"], ["D2", "慶良間跳島浮潛 → 座間味海景 → 那霸晚餐"], ["D3", "青之洞窟浮潛 → 美國村購物 → 那霸晚餐"]]
        },
        9: {
          tags: ["內行最推薦", "大綱挽祭", "雙連假撞在一起"],
          note: "整個 10 月平均房價約平常價錢的 1.3 倍，但國慶連假 10/9–11 撞上日本體育之日三連休，那幾天房價約 1.9 倍；避開那段，10 月少颱風不酷熱，是內行最推薦這段時間。",
          highlights: [["大綱挽盛祭", "那霸大綱挽まつり 10 月上旬在國際通登場，萬人拔河最壯觀"], ["雙連假撞在一起", "台日連假同週撞上連假，機票與租車價格同步上揚"], ["戲水季尾巴", "10 月仍可下水且不暴曬，戲水季最舒服的尾巴"]],
          spots: [["國際通", "大綱挽まつり主場，10 月上旬封街拔河"], ["首里城", "秋高氣爽散步最舒服，避開連假清晨入場"], ["恩納村海灘", "10 月海水仍暖，渡假村戲水人潮適中"]],
          itinerary: [["D1", "國際通大綱挽 → 首里城 → 牧志市場晚餐"], ["D2", "恩納村海灘戲水 → 美麗海水族館 → 古宇利島"], ["D3", "瀨長島夕陽 → 國際通購物 → 那霸晚餐"]]
        },
        10: {
          tags: ["首里城祭", "自駕舒服", "房價回落"],
          note: "11 月 20–25°C 自駕最舒服，整個 11 月平均房價約平常價錢的 1.1 倍；首里城祭 11 月上旬登場，11/21–23 勤勞感謝連假那幾天房價約 1.8 倍、日本旅客稍多。",
          highlights: [["首里城祭典", "首里城祭 11 月上旬舉行，琉球王朝行列重現古禮"], ["自駕最舒服", "11 月涼爽不悶熱，環島自駕與咖啡巡禮最舒服"], ["咖啡巡禮季", "南城懸崖海景咖啡 11 月微風最舒服，適合慢遊"]],
          spots: [["首里城", "11 月上旬首里城祭主場，王朝行列必看"], ["南城市", "懸崖海景咖啡巡禮，11 月微風配夕陽"], ["古宇利島", "秋日海色清透，自駕環島順吃蝦蝦飯"]],
          itinerary: [["D1", "首里城祭 → 國際通購物 → 牧志市場晚餐"], ["D2", "古宇利島自駕 → 美麗海水族館 → 名護晚餐"], ["D3", "南城海景咖啡 → 玉泉洞 → 瀨長島夕陽"]]
        },
        11: {
          tags: ["避寒快閃", "行憲連假", "跨年公休"],
          note: "12 月 16–21°C 避寒快閃最剛好，整個 12 月平均房價約平常價錢的 1.1 倍，行憲連假 12/24–26 那幾天房價約 1.3 倍；跨年 12/29 起日本店家陸續公休，石垣島與宮古島進入人少的時候。",
          highlights: [["避寒快閃遊", "90 分鐘直飛避寒，12 月週末快閃沖繩最輕鬆"], ["跨年多公休", "12/29 起日本店家陸續跨年公休，餐廳訂位提早確認"], ["離島人變少了", "石垣島與宮古島 12 月人少的時候，機票與住宿最划算"]],
          spots: [["國際通", "聖誕採買沖繩伴手禮，跨年前最熱鬧"], ["瀨長島", "冬日夕陽配海風，咖啡廳看飛機起降"], ["石垣島", "12 月人少時跳島最推薦，川平灣人少景美"]],
          itinerary: [["D1", "那霸國際通 → 首里城 → 瀨長島夕陽"], ["D2", "石垣島川平灣 → 竹富島散步 → 石垣晚餐"], ["D3", "美麗海水族館 → 古宇利島自駕 → 那霸晚餐"]]
        }
      },
      busan: {
        0: {
          tags: ["光之慶典", "晴朗看海", "房價低點"],
          note: "1月 0–8°C 海風強但晴朗少雨，海雲台光之慶典延續至本月；整個 1 月平均住宿約平常價錢的 1.0 倍，是全年最划算的看海時段。",
          highlights: [["沙灘光影", "海雲台光之慶典 11月下旬開幕延續至1月，沙灘燈飾入夜最美"], ["冬海晴空", "降雨率僅14%，冬柏島與迎月之路白天視野最通透"], ["海鮮當令", "冬季海鮮肥美，札嘎其市場與機張適合吃蟹與貝類"]],
          spots: [["海雲台海水浴場", "光之慶典主場，傍晚看燈飾亮起再吃海鮮"], ["冬柏島", "環島步道看海與廣安大橋，晴天遠眺最清楚"], ["札嘎其市場", "冬季魚貝最肥，挑選後上樓代客料理最方便"]],
          itinerary: [["D1", "海雲台光之慶典 → 冬柏島散步 → The Bay 101 夜景"], ["D2", "札嘎其市場海鮮 → 甘川洞文化村 → 南浦洞晚餐"], ["D3", "迎月之路 → 青沙浦咖啡 → 機場"]]
        },
        1: {
          tags: ["撞上春節連假", "膠囊好訂", "迎月之路"],
          note: "整個 2 月平均住宿約平常價錢的 1.0 倍，但台灣春節 2/4–10 與韓國農曆新年 2/6–9 重疊，2/6–9 那幾天住宿約 1.8 倍、機票偏貴且在地商家大量公休；避開那段後膠囊列車好訂。",
          highlights: [["新年公休", "2/6–9 韓國農曆新年，傳統市場與小店多休，連鎖店較穩"], ["人少的好處", "春節後人潮退去，海岸膠囊列車與熱門餐廳免搶位"], ["迎月海景", "2月 2–10°C 晴冷，迎月之路與青沙浦海岸線最清透"]],
          spots: [["海雲台藍線公園", "人少的時候膠囊列車時段好選，尾浦到青沙浦看海最輕鬆"], ["迎月之路", "沿海步道眺望月光海，冬末晴天景色最乾淨"], ["西面", "新年期間連鎖餐飲與百貨較穩定，適合作落腳點"]],
          itinerary: [["D1", "海雲台藍線公園 → 青沙浦咖啡 → 迎月之路"], ["D2", "西面購物 → 田浦咖啡街 → 廣安里夜景"], ["D3", "甘川洞文化村 → 南浦洞午餐 → 機場"]]
        },
        2: {
          tags: ["櫻花滿開", "鎮海軍港", "228尾巴"],
          note: "台灣 228 連假 2/27–3/1 尾巴帶來首波旅客，3月下旬櫻花滿開後人潮再升；整個 3 月平均住宿約平常價錢的 1.3 倍，賞櫻週末需提早訂房。",
          highlights: [["南川櫻道", "3月下旬南川洞櫻花路滿開，櫻花隧道配海景最經典"], ["鎮海軍港", "鎮海軍港節 3月下旬至4月上旬預定舉行，余佐川櫻花最盛"], ["春寒提醒", "3月 6–14°C 日夜溫差大，賞櫻需長袖加風衣保暖"]],
          spots: [["南川洞櫻花路", "滿開時整條路被櫻花覆蓋，清晨人少最好拍"], ["海雲台迎月路", "櫻花與海岸同框，傍晚光線最柔和"], ["三樂生態公園", "洛東江畔櫻花道綿延，適合騎單車賞櫻"]],
          itinerary: [["D1", "南川洞櫻花路 → 廣安里海灘 → 西面晚餐"], ["D2", "鎮海軍港節 → 余佐川櫻花 → 回釜山南浦洞"], ["D3", "海雲台迎月路 → 青沙浦咖啡 → 機場"]]
        },
        3: {
          tags: ["油菜花海", "櫻花快謝了", "清明連假"],
          note: "4 月上旬釜山櫻花快結束了，台灣清明連假 4/3–6 那幾天住宿約 1.5 倍、旅客集中；4 月中旬大渚生態公園油菜花開最滿，整個 4 月平均住宿約平常價錢的 1.4 倍。",
          highlights: [
            ["油菜花海", "大渚生態公園 4 月中旬油菜花滿開，洛東江畔金黃花海免費參觀"],
            ["櫻花快謝了", "4 月上旬南川洞櫻花道花吹雪，月底前還有晚櫻可看"],
            ["連假避開", "4/3–6 清明連假機票與熱門飯店同步最擠的時候，月中出發最划算"]
          ],
          spots: [
            ["大渚生態公園", "油菜花與櫻花同框的河岸公園，騎單車遊覽最舒服"],
            ["甘川洞文化村", "彩色山城春日晴空最上鏡，清晨前往避開團客"],
            ["廣安里海水浴場", "春日海風涼爽，廣安大橋夜景配海鮮晚餐最經典"]
          ],
          itinerary: [
            ["D1", "大渚生態公園油菜花 → 西面購物 → 廣安里夜景"],
            ["D2", "甘川洞文化村 → 松島纜車 → 南浦洞晚餐"],
            ["D3", "海雲台海岸列車 → 青沙浦咖啡 → 機場"]
          ]
        },
        4: {
          tags: ["五月連假", "無人機秀", "影島海岸"],
          note: "韓國 5/1 勞動節、5/3 補假、5/5 兒童節，本地人潮集中，台灣勞動連假 4/30–5/2 同期旅客多；整個 5 月平均住宿約平常價錢的 1.2 倍，連假後平日最舒適。",
          highlights: [["連假人潮", "5/1、5/3、5/5 韓國放假，廣安里與海雲台最擁擠"], ["週六夜空", "廣安里無人機展演週六常態舉行，海灘看秀配夜景最佳"], ["初夏海岸", "5月 15–23°C 海風舒適，影島白淺灘適合散步看海"]],
          spots: [["廣安里海水浴場", "週六無人機秀主場，提早卡位看廣安大橋夜景"], ["白淺灘文化村", "影島海岸小巷與咖啡店，初夏散步最舒服"], ["海雲台海水浴場", "戲水季前人潮適中，沙灘與海景酒吧剛熱鬧起來"]],
          itinerary: [["D1", "廣安里海灘 → 民樂水邊公園 → 無人機秀夜景"], ["D2", "影島白淺灘 → 太宗台 → 南浦洞晚餐"], ["D3", "海雲台散步 → 青沙浦咖啡 → 機場"]]
        },
        5: {
          tags: ["梅雨前窗", "海灘開放", "端午連假"],
          note: "台灣端午請2休5 6/5–9 那幾天住宿約 1.3 倍、旅客增加，6月上旬氣候尚穩；整個 6 月平均住宿約平常價錢的 1.2 倍，下旬海水浴場開放後週末變貴。",
          highlights: [["上旬這段時間", "6月上旬梅雨未至，19–25°C 戶外行程最穩定好安排"], ["海灘開幕", "海雲台海水浴場 6月下旬起開放，戲水季正式開始"], ["端午人潮", "6/5–9 台灣連假，膠囊列車與熱門海景房需提早訂"]],
          spots: [["海雲台海水浴場", "下旬開放戲水，月初沙灘散步人潮剛好"], ["松島海上纜車", "梅雨前晴天視野最佳，海上纜車看松島全景"], ["甘川洞文化村", "初夏晴空色彩最鮮明，避開正午前往最舒服"]],
          itinerary: [["D1", "松島纜車 → 甘川洞文化村 → 南浦洞晚餐"], ["D2", "海雲台海灘 → 青沙浦咖啡 → 廣安里夜景"], ["D3", "西面購物 → 田浦咖啡街 → 機場"]]
        },
        6: {
          tags: ["梅雨雨最多", "海灘戲水", "室內備案"],
          note: "7月梅雨降雨率 48% 為全年最高，海水浴場正式開放但天氣不穩；整個 7 月平均住宿約平常價錢的 1.4 倍，行程需預留室內備案。",
          highlights: [["梅雨提醒", "降雨率 48%，戶外行程建議排上午並隨時改室內"], ["戲水季節", "海雲台與廣安里海水浴場正式開放，晴天適合下水"], ["百貨避雨", "雨天可轉往 Centum City 新世界百貨，購物餐飲與 Spa Land 都在同一區"]],
          spots: [["海雲台海水浴場", "梅雨間晴天戲水最佳，留意海況與降雨預報"], ["廣安里海水浴場", "夏夜海灘酒吧熱鬧，週六無人機秀照常舉行"], ["新世界百貨 Centum City", "梅雨天最推薦室內據點，購物與汗蒸幕都在同區"]],
          itinerary: [["D1", "海雲台戲水 → 青沙浦咖啡 → 廣安里夜景"], ["D2", "新世界百貨 Centum City → Spa Land 汗蒸幕 → 西面晚餐"], ["D3", "甘川洞文化村 → 札嘎其市場 → 機場"]]
        },
        7: {
          tags: ["渡假最擠的時候", "海洋節", "颱風留意"],
          note: "8月為韓國海灘渡假最擠最貴的時候，整個 8 月平均住宿約平常價錢的 1.6 倍為全年最高；8/15 光復節逢週日、8/16 替代公休，連假人潮再加碼。",
          highlights: [["海洋節慶", "釜山海洋節 8月上旬預定舉行，海雲台與廣安里活動最密集"], ["光復連假", "8/15 逢週日、8/16 替代公休，本地旅客集中海邊"], ["颱風風險", "8月降雨率 38% 且有颱風可能，出發前查海況與航班"]],
          spots: [["海雲台海水浴場", "渡假最擠的時候沙灘最熱鬧，海景房需提早一個月訂"], ["廣安里海水浴場", "海洋節與無人機秀交錯，夏夜氣氛最濃"], ["機張海岸", "避開市區人潮的海岸選擇，海鮮與咖啡店兼具"]],
          itinerary: [["D1", "海雲台海灘 → 迎月之路 → 廣安里夜景"], ["D2", "機張市場海鮮 → 竹城聖堂 → 青沙浦咖啡"], ["D3", "松島海灘 → 南浦洞午餐 → 機場"]]
        },
        8: {
          tags: ["撞上中秋連假", "海岸漫步", "秋颱快結束"],
          note: "整個 9 月平均住宿約平常價錢的 1.2 倍，但台灣中秋請2休5 9/11–15 與韓國中秋 9/14–16 重疊，9/14–16 那幾天住宿約 1.9 倍、餐飲大量店休；避開中秋後海岸漫步最舒服。",
          highlights: [["中秋店休", "9/14–16 韓國中秋，傳統餐飲與市場多休，連鎖店較穩"], ["兩邊連假撞在一起", "9/11–15 台灣連假同期，機票與海景房價格同步上揚"], ["秋初海岸", "中秋後 20–26°C 海風轉涼，廣安里與海雲台散步最舒服"]],
          spots: [["廣安里海水浴場", "中秋後人潮退去，傍晚散步看廣安大橋最舒服"], ["海雲台藍線公園", "秋初海色清透，膠囊列車避開中秋週最好訂"], ["札嘎其市場", "中秋期間部分攤位休市，節後海鮮供應恢復正常"]],
          itinerary: [["D1", "海雲台藍線公園 → 青沙浦咖啡 → 廣安里散步"], ["D2", "甘川洞文化村 → 札嘎其市場 → 南浦洞晚餐"], ["D3", "影島白淺灘 → 松島纜車 → 機場"]]
        },
        9: {
          tags: ["釜山影展", "全年天氣最穩", "韓文節補假"],
          note: "釜山國際影展 10 月上旬舉行，海雲台一帶住宿偏貴；韓國 10/3 開天節、10/4 補假、10/9 韓文節、10/11 補假，10/5–10/8 是平常上班日，10/9–11 台灣雙十連假接著來，月中後出發最平穩。",
          highlights: [
            ["影展之城", "10 月上旬釜山國際影展，電影殿堂與海雲台星光大道最熱鬧"],
            ["晴空海岸", "10 月下雨機率低，14–22°C 海風舒適，戶外行程零負擔"],
            ["連假接著來", "10/9 韓文節、10/11 補假撞台灣雙十連假，那幾天膠囊列車需搶票；10/5–10/8 是平常上班日"]
          ],
          spots: [
            ["海雲台藍線公園", "海岸膠囊列車配秋日海色，建議線上提早預約時段"],
            ["廣安里海灘", "週六晚間無人機燈光秀，廣安大橋夜景最經典"],
            ["甘川文化村", "秋高氣爽逛彩色山城，順遊札嘎其市場吃海鮮"]
          ],
          itinerary: [
            ["D1", "海雲台藍線公園 → 青沙浦咖啡 → 廣安里無人機秀"],
            ["D2", "甘川文化村 → 札嘎其市場海鮮 → 南浦洞購物"],
            ["D3", "影展電影殿堂 → 冬柏島散步 → 海雲台晚餐"]
          ]
        },
        10: {
          tags: ["梵魚紅葉", "煙火節", "光之開幕"],
          note: "釜山煙火節 11月上旬預定在廣安里舉行，下旬梵魚寺紅葉與光之慶典接著來；整個 11 月平均住宿約平常價錢的 1.3 倍，煙火週末最貴。",
          highlights: [["廣安煙火", "釜山煙火節 11月上旬預定舉行，廣安里海灘為最佳觀賞點"], ["梵魚紅葉", "11月下旬梵魚寺紅葉最紅，金井山步道秋色最濃"], ["燈飾開幕", "海雲台光之慶典 11月下旬開幕，沙灘燈飾延續至冬季"]],
          spots: [["廣安里海水浴場", "煙火節主場，提早卡位看廣安大橋煙火最震撼"], ["梵魚寺", "下旬紅葉配古寺建築，金井山城順遊最完整"], ["海雲台海水浴場", "下旬光之慶典開幕，夜晚沙灘燈飾最上鏡"]],
          itinerary: [["D1", "廣安里海灘 → 民樂水邊公園 → 煙火夜景"], ["D2", "梵魚寺紅葉 → 金井山城 → 西面晚餐"], ["D3", "海雲台光之慶典 → 青沙浦咖啡 → 機場"]]
        },
        11: {
          tags: ["降雨最少", "冬季海鮮", "迎新日出"],
          note: "12月降雨率 12% 為全年最少，冬季海鮮最肥美；整個 12 月平均住宿約平常價錢的 1.2 倍，台灣行憲連假 12/24–26 那幾天約 1.6 倍、旅客稍多。",
          highlights: [["乾冷晴空", "12月 2–10°C 降雨最少，海岸視野全年最通透"], ["市場海味", "札嘎其市場冬季魚貝肥美，現挑現煮最划算"], ["迎新日出", "海雲台與廣安里為跨年日出熱點，12月下旬訂房需提早"]],
          spots: [["札嘎其市場", "冬季海鮮主場，蟹與貝類當令價格最實在"], ["海雲台海水浴場", "光之慶典持續中，晴朗冬日看海最舒服"], ["廣安里海水浴場", "冬夜廣安大橋燈光配海鮮晚餐最經典"]],
          itinerary: [["D1", "札嘎其市場海鮮 → 甘川洞文化村 → 南浦洞晚餐"], ["D2", "海雲台光之慶典 → 冬柏島散步 → 廣安里夜景"], ["D3", "青沙浦日出咖啡 → 迎月之路 → 機場"]]
        }
      }
    };

    function renderGuide(city, monthIdx) {
      const sk = getSeasonKey(monthIdx);
      const g = MONTH_GUIDES[city.id]?.[monthIdx] || SEASON_GUIDES[city.id]?.[sk];
      if (!g) return;

      const mNum = monthIdx + 1;
      document.getElementById("guideTitle").textContent = `${city.name} ${mNum} 月這樣玩`;

      const noteEl = document.getElementById("guideMonthNote");
      if (noteEl) {
        noteEl.textContent = g.note ? `${mNum} 月提醒：${g.note}` : "";
        noteEl.hidden = !g.note;
      }

      const tagBox = document.getElementById("guideTags");
      tagBox.innerHTML = g.tags.map(t => `<span class="theme-pill"># ${t}</span>`).join("");

      document.getElementById("guideHighlights").innerHTML = g.highlights
        .map(([k, v], i) => `<li><span class="g-num">0${i + 1}</span><span><span class="g-strong">${k}</span>｜${v}</span></li>`)
        .join("");

      document.getElementById("guideSpots").innerHTML = g.spots
        .map(([k, v], i) => `<li><span class="g-num">0${i + 1}</span><span><span class="g-strong">${k}</span>｜${v}</span></li>`)
        .join("");

      document.getElementById("guideItinerary").innerHTML = g.itinerary
        .map(([day, v]) => `<li><span class="g-num">${day}</span><span>${v}</span></li>`)
        .join("");

      const bonus = city.m[monthIdx][5];
      document.getElementById("guideHighlightNote").textContent = `${mNum} 月重點：${bonus}`;

      const qAct = encodeURIComponent(`${city.name} 門票 體驗`);
      const qTour = encodeURIComponent(`${city.name} 一日遊`);
      const klookActEl = document.getElementById("klookActivityLink");
      klookActEl.href = tpKlook(`https://www.klook.com/zh-TW/search/result/?query=${qAct}`);
      klookActEl.textContent = `Klook ${city.name}門票和體驗 →`;
      const klookTourEl = document.getElementById("klookTourLink");
      klookTourEl.href = tpKlook(`https://www.klook.com/zh-TW/search/result/?query=${qTour}`);
      klookTourEl.textContent = `Klook ${city.name}近郊一日遊 →`;
      // KKday 每城目的地深連結（追蹤碼不動，只換目的地城市）
      const kkdayEl = document.getElementById("kkdayActivityLink");
      kkdayEl.href = kkdayCityUrl(city);
      kkdayEl.textContent = `KKday ${city.name}門票與體驗 →`;
      const tocooWrap = document.getElementById("tocooWrap");
      if (city.country === "KR") { tocooWrap.style.display = "none"; document.getElementById("tocooLink").removeAttribute("href"); } else { tocooWrap.style.display = ""; document.getElementById("tocooLink").href = LINKS.tocoo; }
    }

    // =========================================================================
    // 5. STATE & EVALUATOR
    // =========================================================================
    const now = new Date();
    const defaultNext = new Date(now.getFullYear(), now.getMonth() + 1, 1);

    let state = {
      cityId: "tokyo",
      year: defaultNext.getFullYear(),
      month: defaultNext.getMonth(),
      startStr: null,
      endStr: null,
      pendingStart: null,
      pax: 1
    };

    function fmtDate(dt) {
      return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, "0")}-${String(dt.getDate()).padStart(2, "0")}`;
    }
    function parseDate(s) {
      const [y, m, d] = s.split("-").map(Number);
      return new Date(y, m - 1, d);
    }
    function fmtMD(s) {
      const [, m, d] = s.split("-").map(Number);
      return `${m}/${d}`;
    }
    function fmtTWD(n) {
      return `NT$ ${Math.round(n / 100) * 100}`.replace(/\B(?=(\d{3})+(?!\d))/g, ",");
    }
    function daysNightsText(r) { return r.nights === 0 ? "1天・當日來回" : `${r.dayInfos.length}天${r.nights}夜`; }
    function shareUrl() {
      const params = { city: state.cityId, start: state.startStr, end: state.endStr, pax: String(state.pax) };
      if (planA) { params.pkCity = planA.cityId; params.pkStart = planA.startStr; params.pkEnd = planA.endStr; }
      return `${window.location.origin}${window.location.pathname}?${new URLSearchParams(params).toString()}`;
    }
    function pendingBlock() {
      if (!state.pendingStart) return false;
      showMsg(`已選 ${fmtMD(state.pendingStart)} 出發，先在月曆再點一天選回程，才能收藏、比價和分享。`, 4500);
      document.getElementById("sec-calendar").scrollIntoView({ behavior: "smooth" });
      return true;
    }
    // 複製／新分頁被擋時的頁面內備援：可選取文字（LINE 內建瀏覽器常擋複製與彈窗）
    function showSelectableFallback(text, note) {
      let box = document.getElementById("fallbackBox");
      if (!box) {
        box = document.createElement("div"); box.id = "fallbackBox";
        box.style.cssText = "margin:14px 0;padding:14px 0;border-top:1px solid var(--ink-12);";
        document.getElementById("copyMsg").after(box);
      }
      box.innerHTML = "";
      const pEl = document.createElement("p");
      pEl.style.cssText = "font-size:0.9rem;line-height:1.7;margin:0 0 8px;";
      pEl.textContent = note || "複製被瀏覽器擋住了。長按下面這段文字選「複製」，就能貼給旅伴。在 LINE 裡打不開時，點右上角「⋯」選「以預設瀏覽器開啟」再試。";
      const ta = document.createElement("textarea");
      ta.value = text; ta.readOnly = true; ta.rows = Math.min(8, text.split("\n").length + 1);
      ta.style.cssText = "width:100%;font-size:16px;line-height:1.6;padding:10px;box-sizing:border-box;";
      box.append(pEl, ta);
      box.scrollIntoView({ behavior: "smooth", block: "center" });
      ta.focus(); ta.setSelectionRange(0, ta.value.length);
    }

    function getDayHolidays(country, dt) {
      const yr = dt.getFullYear();
      const hits = [];
      HOLIDAYS.forEach(h => {
        if (h.country !== country && h.country !== "TW") return;
        if (!h.rec) {
          if (dt >= parseDate(h.s) && dt <= parseDate(h.e)) hits.push(h);
        } else {
          const [sm, sd] = h.s.split("-").map(Number);
          const [em, ed] = h.e.split("-").map(Number);
          for (const y of [yr - 1, yr, yr + 1]) {
            const hs = new Date(y, sm - 1, sd);
            const he = new Date(em < sm ? y + 1 : y, em - 1, ed);
            if (dt >= hs && dt <= he) { hits.push(h); break; }
          }
        }
      });
      return hits;
    }

    function evalSingleDay(city, dt) {
      const mIdx = dt.getMonth();
      const [low, high, rainPct, basePrice, wear, bonus, peakTag] = city.m[mIdx];
      const dow = dt.getDay();
      const isWeekend = (dow === 0 || dow === 6);
      const isFriSat = (dow === 5 || dow === 6);
      const hits = getDayHolidays(city.country, dt);

      const localHits = hits.filter(h => h.country !== "TW");
      const redHit = localHits.find(h => h.lvl === "red");
      const yellowHit = localHits.find(h => h.lvl === "yellow");

      // 台灣放假不會讓海外飯店漲價：台灣連假只推機票（evalRange 的 flightMult），不進房價與燈號
      let price = basePrice + (isFriSat ? 0.2 : 0);
      localHits.forEach(h => { price += h.boost; });
      price = Math.min(3.4, +price.toFixed(1));

      let level = "green";
      let tag = peakTag || "不錯";

      if (redHit || price >= 2.1) {
        level = "red";
        tag = redHit ? redHit.tag : (peakTag || "貴");
      } else if (yellowHit || price >= 1.4 || rainPct >= 42 || high >= 33) {
        level = "yellow";
        if (yellowHit) tag = yellowHit.tag;
        else if (rainPct >= 42) tag = peakTag || "多雨";
        else if (isWeekend) tag = "週末";
        else tag = peakTag || "普通";
      } else if (isWeekend && price >= 1.3) {
        level = "yellow";
        tag = "週末";
      }

      // 只有台灣放假、當地沒放假的日子，月曆格也標出來（元旦／端午／中秋），不然客人看不出那天台灣放假
      const twHit = hits.find(h => h.country === "TW");
      if (!localHits.length && twHit) tag = twHit.tag;
      return { dt, dateStr: fmtDate(dt), level, tag, price, low, high, rainPct, wear, bonus, hits };
    }

    function evalRange(city, startStr, endStr, pax = 1) {
      const sDt = parseDate(startStr), eDt = parseDate(endStr);
      const dayInfos = [];
      for (let d = new Date(sDt); d <= eDt; d.setDate(d.getDate() + 1)) {
        dayInfos.push(evalSingleDay(city, new Date(d)));
      }
      // 住幾晚就只算幾晚的房價：退房那天沒住，不進平均。1 天當日來回＝0 夜、住宿 0 元。
      const nights = Math.max(0, dayInfos.length - 1);
      const hotelDays = nights > 0 ? dayInfos.slice(0, nights) : dayInfos;
      const avgPrice = +(hotelDays.reduce((a, b) => a + b.price, 0) / hotelDays.length).toFixed(1);
      const hasRed = dayInfos.some(di => di.level === "red");
      const hasYellow = dayInfos.some(di => di.level === "yellow");
      let level = hasRed ? "red" : (hasYellow ? "yellow" : "green");
      // 燈號跟倍率文案不打架：綠燈不配貴四成，紅燈不配跟平常差不多
      if (level === "green" && avgPrice >= 1.4) level = "yellow";
      if (level === "red" && avgPrice <= 1.15) level = "yellow";
      const mid = dayInfos[Math.floor(dayInfos.length / 2)];

      const allHits = [];
      const seen = new Set();
      dayInfos.forEach(di => di.hits.forEach(h => {
        if (!seen.has(h.name)) { seen.add(h.name); allHits.push(h); }
      }));

      const hasTwHoliday = allHits.some(h => h.country === "TW");
      const flightMult = Math.min(2.2, 1 + (avgPrice - 1) * 0.45 + (hasTwHoliday ? 0.35 : 0));
      const round100 = (n) => Math.round(n / 100) * 100;
      const n = [1, 2, 4].includes(pax) ? pax : 1;
      const rooms = roomsFor(n);
      // 機票每人一張；住宿照房間算（2 人 1 房、4 人 2 房），跟 Agoda 連結同一個算法
      const estFlight = round100(city.baseFlight * flightMult);
      // 住宿先算一間房、四捨五入到百元，再乘房間數：4 人 2 房剛好是 2 人 1 房的兩倍，每人不會反而更貴
      const estHotel = nights === 0 ? 0 : round100(city.baseNight * avgPrice * nights) * rooms;
      const total = estFlight * n + estHotel;
      const perPerson = total / n;

      return { dayInfos, nights, avgPrice, level, mid, allHits, estFlight, estHotel, perPerson, total, rooms, pax: n };
    }

    function getMonthDotClass(city, monthIdx) {
      const [, high, rainPct, basePrice] = city.m[monthIdx];
      if (basePrice >= 1.9) return "dot-r";
      if (basePrice >= 1.4 || rainPct >= 42 || high >= 33) return "dot-y";
      return "dot-g";
    }

    // =========================================================================
    // 6. RENDERING
    // =========================================================================
    function renderCities() {
      const bar = document.getElementById("cityBar");
      const fk = captureFocus(bar);
      bar.innerHTML = "";
      Object.values(CITIES).forEach(c => {
        const b = document.createElement("button");
        b.type = "button";
        b.className = `city-btn ${c.id === state.cityId ? "active" : ""}`;
        b.dataset.fk = `city-${c.id}`;
        b.setAttribute("aria-pressed", String(c.id === state.cityId));
        b.textContent = c.name;
        b.onclick = () => { state.cityId = c.id; renderAll(); announce(`已選${c.name}，${fmtMD(state.startStr)} 到 ${fmtMD(state.endStr)}。`); };
        bar.appendChild(b);
      });
      restoreFocus(bar, fk);
    }

    function renderLeaveBar() {
      const bar = document.getElementById("holidayRow");
      const fk = captureFocus(bar);
      bar.innerHTML = "";
      LEAVE_HACKS.forEach(h => {
        const b = document.createElement("button");
        b.type = "button";
        b.className = "leave-btn";
        b.dataset.fk = `leave-${h.start}`;
        b.textContent = h.label;
        b.onclick = () => {
          const sDt = parseDate(h.start);
          state.year = sDt.getFullYear();
          state.month = sDt.getMonth();
          state.pendingStart = null;
          state.startStr = h.start;
          state.endStr = h.end;
          renderAll();
          announce(`已選${h.label}，${fmtMD(h.start)} 到 ${fmtMD(h.end)}。`);
        };
        bar.appendChild(b);
      });
      restoreFocus(bar, fk);
      renderThemeBar();
    }

    function renderMonthStrip() {
      const city = CITIES[state.cityId];
      const strip = document.getElementById("monthStrip");
      const fk = captureFocus(strip);
      strip.innerHTML = "";
      for (let i = 0; i < 12; i++) {
        const b = document.createElement("button");
        b.type = "button";
        b.className = `m-chip ${i === state.month ? "active" : ""}`;
        b.dataset.fk = `month-${i}`;
        b.setAttribute("aria-pressed", String(i === state.month));
        const base = city.m[i][3];
        b.setAttribute("aria-label", `${i + 1}月，住宿約平常價錢的 ${base.toFixed(1)} 倍，${priceShort(base)}`);
        b.innerHTML = `<span>${i + 1}月</span><span class="m-dot ${getMonthDotClass(city, i)}" aria-hidden="true"></span>`;
        b.onclick = () => { state.year = 2027; state.month = i; renderMonthStrip(); renderCalendar(); renderGuide(CITIES[state.cityId], state.month); announce(`已切到 ${i + 1} 月月曆。`); };
        strip.appendChild(b);
      }
      restoreFocus(strip, fk);
    }

    function shiftMonth(delta) {
      // 本站只賣 2027：箭頭不准離開 2027（舊版放行 2026/2028，會用 2027 月份數據冒充別的年份）
      const m = state.month + delta;
      if (m < 0 || m > 11) return;
      state.year = 2027;
      state.month = m;
      // 只換顯示月份：已選區間與待選起日都不洗掉（跨月選 2/27–3/5 靠這個）
      renderMonthStrip();
      renderCalendar();
      renderGuide(CITIES[state.cityId], state.month);
      announce(`已切到 ${state.month + 1} 月月曆。`);
    }

    function setPax(n) {
      state.pax = n;
      document.querySelectorAll(".pax-btn").forEach(b => {
        const on = b.textContent === `${n}人`;
        b.classList.toggle("active", on);
        b.setAttribute("aria-pressed", String(on));
      });
      announce(`已改成 ${n} 人，總價重新算好了。`);
      renderDetail();
      renderPk();
      renderCompare();
      syncUrl();
    }

    function renderCalendar() {
      const city = CITIES[state.cityId];
      document.getElementById("monthLabel").textContent = `${state.year} 年 ${state.month + 1} 月`;
      document.getElementById("monthEn").textContent = MONTH_EN[state.month];

      const firstDow = new Date(state.year, state.month, 1).getDay();
      const daysInMonth = new Date(state.year, state.month + 1, 0).getDate();
      const grid = document.getElementById("calGrid");
      const fk = captureFocus(grid);
      grid.innerHTML = "";

      for (let i = 0; i < firstDow; i++) {
        const empty = document.createElement("div");
        empty.className = "day-cell empty";
        grid.appendChild(empty);
      }

      for (let d = 1; d <= daysInMonth; d++) {
        const dt = new Date(state.year, state.month, d);
        const info = evalSingleDay(city, dt);
        const inRange = !state.pendingStart && state.startStr && state.endStr && info.dateStr >= state.startStr && info.dateStr <= state.endStr;
        const isPending = info.dateStr === state.pendingStart;
        const isEdge = isPending || (!state.pendingStart && (info.dateStr === state.startStr || info.dateStr === state.endStr));

        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = `day-cell lvl-${info.level} ${inRange ? "in-range" : ""} ${isEdge ? "is-edge" : ""} ${isPending ? "is-pending" : ""}`;
        btn.dataset.fk = `day-${info.dateStr}`;
        btn.dataset.date = info.dateStr;
        // 月曆只佔一個 Tab 位置，裡面用方向鍵移動（31 格逐格 Tab 太累）
        const ym = `${state.year}-${String(state.month + 1).padStart(2, "0")}`;
        const rovingDate = (state.pendingStart && state.pendingStart.startsWith(ym)) ? state.pendingStart
          : (state.startStr && state.startStr.startsWith(ym) ? state.startStr : `${ym}-01`);
        btn.tabIndex = info.dateStr === rovingDate ? 0 : -1;
        if (inRange || isPending) btn.setAttribute("aria-pressed", "true");
        btn.onclick = () => handleDayClick(info.dateStr);
        btn.innerHTML = `<span class="day-num">${d}</span><span class="day-tag">${info.tag}</span>`;
        // 無障礙標籤：只念 innerHTML 會變成「17 適宜」，聽不出星期、貴不貴、是不是連假。
        // 等級文案沿用站上既有 lblMap（最佳窗口／季節常態／高峰警戒），不另創一套；
        // info.tag 若與連假 tag 相同就不重複念，改念連假全名（info.hits[].name）。
        const lvlLabel = info.level === "green" ? (info.price <= 1.15 ? "最划算" : "比較划算") : (info.level === "yellow" ? priceShort(info.price) : (info.price > 1.35 ? "人多又貴" : "人很多"));
        const tagPart = info.tag && !info.hits.some(h => h.tag === info.tag) ? `，${info.tag}` : "";
        const hitPart = info.hits.length ? `，${info.hits.map(h => h.name).join("；")}` : "";
        btn.setAttribute("aria-label",
          `${state.year}年${state.month + 1}月${d}日，星期${"日一二三四五六"[dt.getDay()]}，${lvlLabel}${tagPart}${hitPart}${inRange ? "，已選取" : ""}`);
        grid.appendChild(btn);
      }
      restoreFocus(grid, fk);
      const hint = document.getElementById("calHint");
      if (hint) {
        const edgeNote = state.month === 0 ? "本站只看 2027 年，1 月之前沒有月曆。" : (state.month === 11 ? "本站只看 2027 年，跨到 2028 年 1 月的行程還不支援，先選到 12/31。" : "");
        hint.textContent = (state.pendingStart
          ? `已選 ${fmtMD(state.pendingStart)} 出發，再點一天選回程（可以翻到下個月再點）`
          : "先點出發那天，再點回來那天，整段旅程就選好了。") + (edgeNote ? ` ${edgeNote}` : "");
        const prevBtn = document.getElementById("navPrev"), nextBtn = document.getElementById("navNext");
        if (prevBtn) { prevBtn.disabled = state.month === 0; prevBtn.setAttribute("aria-disabled", String(state.month === 0)); }
        if (nextBtn) { nextBtn.disabled = state.month === 11; nextBtn.setAttribute("aria-disabled", String(state.month === 11)); }
        hint.classList.toggle("is-pending", !!state.pendingStart);
      }
      renderCalVerdict();
    }

    function handleDayClick(dateStr) {
      // 兩點式選日期：第一次點＝新起日（待選狀態），第二次點＝迄日完成區間。
      // 第二次點比起日早，就自動交換。預選區間不會被延伸。
      if (state.pendingStart) {
        const a = state.pendingStart;
        state.startStr = a <= dateStr ? a : dateStr;
        state.endStr = a <= dateStr ? dateStr : a;
        state.pendingStart = null;
      } else {
        state.pendingStart = dateStr;
        state.startStr = dateStr;
        state.endStr = dateStr;
      }
      renderCalendar();
      renderDetail();
      renderPk();
      renderCompare();
      syncUrl();
      if (state.pendingStart) {
        announce(`已選 ${fmtMD(state.pendingStart)} 出發，再點一天選回程。`);
      } else {
        const r = evalRange(CITIES[state.cityId], state.startStr, state.endStr, state.pax);
        announce(`已選 ${CITIES[state.cityId].name} ${fmtMD(state.startStr)} 到 ${fmtMD(state.endStr)}，${daysNightsText(r)}，${leaveText(state.startStr, state.endStr)}，機票加住宿約 ${fmtTWD(r.total)}。`);
      }
    }

    // 本月最佳 5 日：唯一算法。「選取本月最佳 5 日」按鈕、月曆上方判斷句、
    // build 產月份頁靜態值都用這支，不准另寫一套（數字才對得起來）。
    function bestFiveInMonth(city, year, month) {
      const daysInMonth = new Date(year, month + 1, 0).getDate();
      let bestStart = 1, bestScore = -999;
      for (let d = 1; d <= daysInMonth - 4; d++) {
        let score = 0;
        for (let k = 0; k < 5; k++) {
          const info = evalSingleDay(city, new Date(year, month, d + k));
          score += (info.level === "green" ? 10 : (info.level === "yellow" ? 4 : -10)) - info.price * 2;
        }
        if (score > bestScore) { bestScore = score; bestStart = d; }
      }
      return {
        startStr: fmtDate(new Date(year, month, bestStart)),
        endStr: fmtDate(new Date(year, month, bestStart + 4))
      };
    }

    // 月曆上方判斷句：先給結論再給格子。倍率用 evalRange 同一套（住幾晚算幾晚，
    // 跟按下「選取本月最佳 5 日」後結果卡顯示的倍率一致）。
    // 黃燈／紅燈不硬講「最划算」：黃講「最划算的一段」＋原因，紅講「最不貴的一段」。
    function calVerdictFor(city, year, month) {
      const { startStr, endStr } = bestFiveInMonth(city, year, month);
      const r = evalRange(city, startStr, endStr);
      const range = `${fmtMD(startStr)}–${fmtMD(endStr)}`;
      const mult = `${r.avgPrice.toFixed(1)}×`;
      let title, sub;
      if (r.level === "green") {
        title = `這個月最划算：${range}，住宿 ${mult}`;
        sub = `${priceWord(r.avgPrice)}。先看這段，再點下面日期改成你想去的那幾天。`;
      } else if (r.level === "yellow") {
        title = `這個月最划算的一段：${range}，住宿 ${mult}`;
        const localHits = r.allHits.filter(h => h.country !== "TW");
        const why = r.avgPrice > 1.15
          ? "，已經是這個月裡相對便宜的一段"
          : (localHits.length
            ? `，只是會碰上${localHits.map(h => h.name).join("、")}，人會多一點`
            : (r.mid.rainPct >= 42 ? "，只是這個月雨比較多" : "，只是天氣要多留意"));
        sub = `${priceWord(r.avgPrice)}${why}。先看這段，再點下面日期改成你想去的那幾天。`;
      } else {
        title = `這個月最不貴的一段：${range}，住宿 ${mult}`;
        sub = `${priceWord(r.avgPrice)}，整個${month + 1}月都偏貴。想省錢可以換個月份看看；日期照樣能點。`;
      }
      // 刻度指針位置：綠段 0–40%（≤1.15）、黃段 40–65%（1.15–1.7）、紅段 65–100%（>1.7），
      // 跟 priceShort 同一組門檻，指針落在哪段就跟文案講的等級一致。
      const a = r.avgPrice;
      const markerPct = a <= 1.15
        ? Math.max(3, Math.min(37, 4 + (a - 0.9) / 0.25 * 33))
        : (a <= 1.7
          ? 40 + (a - 1.15) / 0.55 * 25
          : Math.min(97, 65 + (a - 1.7) / 0.7 * 32));
      return { title, sub, level: r.level, avgPrice: r.avgPrice, startStr, endStr, markerPct: Math.round(markerPct) };
    }

    function renderCalVerdict() {
      const titleEl = document.getElementById("calVerdictTitle");
      if (!titleEl) return;
      const v = calVerdictFor(CITIES[state.cityId], state.year, state.month);
      titleEl.textContent = v.title;
      document.getElementById("calVerdictSub").textContent = v.sub;
      const dot = document.getElementById("calVerdictDot");
      dot.className = `dot ${v.level === "green" ? "dot-g" : (v.level === "yellow" ? "dot-y" : "dot-r")}`;
      document.getElementById("calVerdictMarker").style.left = `${v.markerPct}%`;
    }

    function selectBestWeekInMonth() {
      const city = CITIES[state.cityId];
      const best = bestFiveInMonth(city, state.year, state.month);
      state.pendingStart = null;
      state.startStr = best.startStr;
      state.endStr = best.endStr;
      renderAll();
      announce(`已選 ${fmtMD(state.startStr)} 到 ${fmtMD(state.endStr)}，這是這個月比較划算的 5 天。`);
    }

    function renderDetail() {
      const city = CITIES[state.cityId];
      const r = evalRange(city, state.startStr, state.endStr, state.pax);

      // Banner image & text
      const img = document.getElementById("cityBannerImg");
      img.onload = () => { img.style.opacity = "0.78"; };
      img.alt = ""; // 裝飾圖：城市名標題已講，圖片載入失敗時不讓 alt 文字壓住畫面
      img.srcset = `${city.photo640} 640w, ${city.photo} 1200w`;
      img.src = city.photo;
      if (img.complete && img.naturalWidth > 0) img.style.opacity = "0.78";
      document.getElementById("bannerEn").textContent = city.en;

      // Magazine cover sync（V2 首屏：跟著城市與選取區間走）
      const coverImg = document.getElementById("coverImg");
      if (coverImg) {
        coverImg.alt = "";
        coverImg.srcset = `${city.photo640} 640w, ${city.photo} 1200w`;
        coverImg.src = city.photo;
        const mNames = ["一","二","三","四","五","六","七","八","九","十","十一","十二"];
        const mNum = Number(state.startStr.slice(5, 7));
        const seal = document.getElementById("coverSeal");
        seal.dataset.level = state.pendingStart ? "yellow" : r.level;
        const title = document.getElementById("coverTitle");
        if (state.pendingStart) {
          seal.textContent = "選回程";
          title.innerHTML = `${city.name}，<br />已選 ${fmtMD(state.pendingStart)} 出發`;
        } else if (r.level === "red") {
          seal.textContent = levelLabel(r);
          title.innerHTML = `${city.name}，<br />${mNames[mNum - 1]}月先避開`;
        } else if (r.level === "yellow") {
          seal.textContent = levelLabel(r);
          title.innerHTML = `${city.name}，<br />${mNames[mNum - 1]}月${priceShort(r.avgPrice)}`;
        } else {
          seal.textContent = levelLabel(r);
          title.innerHTML = r.avgPrice <= 1.15
            ? `${city.name}，<br />${mNames[mNum - 1]}月裡，這幾天最划算`
            : `${city.name}，<br />${mNames[mNum - 1]}月裡，這幾天比較划算`;
        }
        document.getElementById("coverKicker").textContent = state.pendingStart
          ? `2027 · ${city.en.toUpperCase()} · 已選 ${fmtMD(state.pendingStart)}，再點一天選回程`
          : `2027 · ${city.en.toUpperCase()} · ${fmtMD(state.startStr)} – ${fmtMD(state.endStr)}`;
        const priceSay = priceWord(r.avgPrice);
        const localHits = r.allHits.filter(h => h.country !== "TW");
        const twHits = r.allHits.filter(h => h.country === "TW");
        document.getElementById("coverLede").textContent = state.pendingStart
          ? `已選 ${fmtMD(state.pendingStart)} 出發，再點一天選回程，整段旅程的價錢就會算給你看。`
          : (localHits.length
            ? `這段時間撞上${localHits.map(h => h.name).join("、")}，人會很多，${priceSay}。${daysNightsText(r)}，${leaveText(state.startStr, state.endStr)}，${r.mid.low}–${r.mid.high}°C，下雨機率 ${r.mid.rainPct}%。`
            : (twHits.length
              ? `台灣這段放假（${twHits.map(h => h.name).join("、")}），機票會貴一點；當地沒撞上大連假，人潮正常，${priceSay}。${daysNightsText(r)}，${leaveText(state.startStr, state.endStr)}，${r.mid.low}–${r.mid.high}°C，下雨機率 ${r.mid.rainPct}%。`
              : `沒撞上當地連假，${priceSay}。${daysNightsText(r)}，${leaveText(state.startStr, state.endStr)}，${r.mid.low}–${r.mid.high}°C，下雨機率 ${r.mid.rainPct}%。`));
        document.getElementById("coverStatPrice").textContent = state.pendingStart ? "—" : `${r.avgPrice.toFixed(1)}×`;
        document.getElementById("coverStatRain").textContent = `${r.mid.rainPct}%`;
        document.getElementById("coverStatDays").textContent = state.pendingStart ? "待選" : `${r.dayInfos.length}天`;
        syncCoverGuide();
        syncCoverVideo();
      }

      const rangeText = state.pendingStart
        ? `${city.name}・已選 ${fmtMD(state.pendingStart)} 出發，再點一天選回程`
        : `${city.name}・${fmtMD(state.startStr)} – ${fmtMD(state.endStr)}（${daysNightsText(r)}）`;
      document.getElementById("rangeBadge").textContent = rangeText;

      const vDot = document.getElementById("verdictDot");
      const vTxt = document.getElementById("verdictText");
      if (state.pendingStart) {
        vDot.className = "verdict-dot dot-y";
        vTxt.textContent = `已選 ${fmtMD(state.pendingStart)} 出發，再點一天選回程`;
      } else if (r.level === "red") {
        vDot.className = "verdict-dot dot-r";
        vTxt.textContent = levelLabel(r) + (r.allHits.some(h => h.lvl === "red") ? "・撞上連假" : "・這時候房價高");
      } else if (r.level === "yellow") {
        vDot.className = "verdict-dot dot-y";
        const priceW = r.avgPrice > 1.15 ? `比平常${priceShort(r.avgPrice)}` : "跟平常差不多";
        vTxt.textContent = r.mid.rainPct >= 42 ? `${priceW}・小心下雨` : priceW;
      } else {
        vDot.className = "verdict-dot dot-g";
        vTxt.textContent = r.avgPrice <= 1.15 ? "這段時間去最划算" : `這段時間比較划算，房價${priceShort(r.avgPrice)}`;
      }

      const dH = document.getElementById("dotHoliday");
      const vH = document.getElementById("valHoliday");
      const localHits2 = r.allHits.filter(h => h.country !== "TW");
      const twHits2 = r.allHits.filter(h => h.country === "TW");
      if (localHits2.length) {
        dH.className = `check-dot ${localHits2.some(h => h.lvl === "red") ? "dot-r" : "dot-y"}`;
        vH.textContent = localHits2.map(h => h.name).join("；") + (twHits2.length ? `；台灣也放假：${twHits2.map(h => h.name).join("、")}（機票貴一點）` : "");
      } else if (twHits2.length) {
        dH.className = "check-dot dot-y";
        vH.textContent = `當地沒撞上大連假，人潮正常；台灣放假：${twHits2.map(h => h.name).join("、")}，貴的是機票`;
      } else {
        dH.className = "check-dot dot-g";
        vH.textContent = "沒撞上當地大連假，人潮正常";
      }

      const dP = document.getElementById("dotPrice");
      const vP = document.getElementById("valPrice");
      dP.className = `check-dot ${r.avgPrice <= 1.15 ? "dot-g" : (r.avgPrice <= 1.7 ? "dot-y" : "dot-r")}`;
      vP.textContent = state.pendingStart
        ? "選好回程就會算整段房價"
        : (r.avgPrice <= 1.15
          ? `${priceWord(r.avgPrice)}（約 ${r.avgPrice.toFixed(1)} 倍）`
          : (r.avgPrice < 2 ? priceWord(r.avgPrice).replace(/）$/, `，約 ${r.avgPrice.toFixed(1)} 倍）`) : priceWord(r.avgPrice)));

      const dL = document.getElementById("dotLeave");
      const vL = document.getElementById("valLeave");
      if (dL && vL) {
        if (state.pendingStart) {
          dL.className = "check-dot dot-y";
          vL.textContent = "選好回程就會算要請幾天假";
        } else {
          const lv = leaveDays(state.startStr, state.endStr);
          dL.className = `check-dot ${lv === 0 ? "dot-g" : (lv <= 2 ? "dot-y" : "dot-r")}`;
          vL.textContent = lv === 0
            ? "不用請假（都在週末和台灣連假裡）"
            : `要請 ${lv} 天假（週末和台灣連假已經扣掉）`;
        }
      }

      const dW = document.getElementById("dotWeather");
      const vW = document.getElementById("valWeather");
      dW.className = `check-dot ${r.mid.rainPct >= 42 || r.mid.high >= 33 ? "dot-y" : "dot-g"}`;
      vW.textContent = `${r.mid.low}–${r.mid.high}°C，穿${r.mid.wear}・下雨機率 ${r.mid.rainPct}%`;

      const total = r.total;
      if (state.pendingStart) {
        document.getElementById("budgetNum").textContent = "先選回程";
        document.getElementById("budgetSub").textContent = `已選 ${fmtMD(state.pendingStart)} 出發，再點一天選回程，機票加住宿才算得出來。`;
      } else {
        document.getElementById("budgetNum").textContent = `${fmtTWD(total)} ${state.pax > 1 ? `／ ${state.pax}人` : "／ 單人"}`;
        document.getElementById("budgetSub").textContent = r.nights === 0
          ? `當日來回，不用住宿。來回機票每人約 ${fmtTWD(r.estFlight)}${state.pax > 1 ? `，${state.pax} 人共 ${fmtTWD(total)}` : ""}。`
          : `來回機票每人約 ${fmtTWD(r.estFlight)}，住 ${r.nights} 晚、${r.rooms} 間房約 ${fmtTWD(r.estHotel)}（2 人住 1 房，4 人住 2 房）。`;
      }

      // Live FX local currency equivalent
      const isJP = city.country === "JP";
      const rate = isJP ? fxRates.JPY : fxRates.KRW;
      const localAmt = Math.round((total / rate) / 100) * 100;
      const sym = isJP ? "¥" : "₩";
      const curCode = isJP ? "JPY" : "KRW";
      document.getElementById("fxLocal").textContent = state.pendingStart ? "選好回程再算" : `約 ${sym}${localAmt.toLocaleString("en-US")}`;
      document.getElementById("fxRate").textContent = `${fxRates.live ? "即時" : "參考"} 1 ${curCode} ≈ ${rate} TWD`;

      document.getElementById("valBonus").textContent = r.mid.bonus;

      const baseAgoda = LINKS[city.id] || LINKS.tokyo;
      let agodaUrl = baseAgoda;
      try {
        const u = new URL(baseAgoda);
        u.searchParams.set("checkIn", state.startStr);
        // 晚數跟選的日期一致，不偷偷夾在 1–14 晚；當日來回不用住宿，不帶 los
        if (r.nights > 0) u.searchParams.set("los", String(r.nights));
        u.searchParams.set("adults", String(state.pax));
        u.searchParams.set("rooms", String(Math.ceil(state.pax / 2)));
        agodaUrl = u.toString();
      } catch {}
      document.getElementById("agodaBtn").href = agodaTrack(agodaUrl);

      const retStr = state.endStr;
      if (SITE_CONFIG.tripAllianceId) {
        const tripUrl = new URL("https://tw.trip.com/flights/taipei-to-" + city.id + "/tickets-tpe-" + city.iata.toLowerCase());
        tripUrl.searchParams.set("dcity", "tpe");
        tripUrl.searchParams.set("acity", city.iata.toLowerCase());
        tripUrl.searchParams.set("ddate", state.startStr);
        tripUrl.searchParams.set("rdate", retStr);
        tripUrl.searchParams.set("flighttype", "rt");
        tripUrl.searchParams.set("Allianceid", SITE_CONFIG.tripAllianceId);
        if (SITE_CONFIG.tripSid) tripUrl.searchParams.set("SID", SITE_CONFIG.tripSid);
        document.getElementById("flightBtn").href = tripUrl.toString();
      } else {
        document.getElementById("flightBtn").href = aviasalesSearchUrl(city.iata, state.startStr, retStr, state.pax);
      }

      document.getElementById("agodaBtn").textContent = state.pendingStart
        ? `選好回程後，看 Agoda ${city.name}房價 →`
        : (r.nights === 0
          ? `當日來回不用訂房，還是看 Agoda ${city.name}房價 →`
          : `Agoda 看${city.name}房價（${r.nights} 晚）→`);
      document.getElementById("flightBtn").textContent = SITE_CONFIG.tripAllianceId ? `Trip.com 看台北出發機票 →` : `Aviasales 看台北出發機票 →`;
      syncFavButtons();
      const sticky = document.getElementById("stickyBar");
      if (sticky) {
        sticky.textContent = state.pendingStart
          ? `${city.name}・已選 ${fmtMD(state.pendingStart)} 出發，再點一天選回程`
          : `${city.name} ${fmtMD(state.startStr)}–${fmtMD(state.endStr)}・${daysNightsText(r)}・${leaveText(state.startStr, state.endStr)}・約 ${fmtTWD(r.total)}／${state.pax}人　看結果 ↓`;
      }
      renderColumnTeaser(city);
      document.getElementById("esimLink").href = city.country === "KR" ? LINKS.esim_kr : LINKS.esim_jp;
      document.getElementById("simoptLink").href = city.country === "KR" ? LINKS.simopt_kr : LINKS.simopt_jp;
    }

    const COLUMN_BY_CITY = {
      tokyo: [["tokyo-june","東京 6 月 1.1 倍房價低點，順便看鎌倉紫陽花"],["kiyosumi-shirakawa","清澄白河 10 月住宿 1.3 倍，躲開人潮的那個下午"],["tokyo-december-lights","東京 12 月點燈 1.5 倍，1 月 1.1 倍撿便宜"]],
      osaka: [["osaka-february","大阪 2 月 1.0 倍，全年住宿價格低點"],["osaka-castle","大阪城公園 10 月住宿 1.3 倍，避開道頓堀人潮"],["japan-korea-off-season","日本／韓國淡季總表：哪幾個月住宿倍率最低"]],
      kyoto: [["ohara-sanzenin","大原三千院 5 月住宿 1.3 倍，避開 11 月賞楓高價"],["kyoto-october","京都 10 月住宿 1.4 倍，還沒進入賞楓高價"],["kyoto-maple","京都 11 月 2.2 倍全年最貴，10 月才是聰明選擇"]],
      fukuoka: [["fukuoka-winter","福岡 1–2 月住宿 1.0 倍，全站最甜的冬天"],["fukuoka-228","228 連假去福岡：太宰府梅花季＋屋台淡季組合"],["itoshima-coast","福岡隱藏版：糸島海岸一日"]],
      hokkaido: [["hokkaido-june","北海道 6 月，全日本唯一無梅雨季"],["hokkaido-snow","北海道 2 月雪祭最貴，3 月春雪才是聰明選擇"],["hokkaido-november","北海道 11 月住宿 1.1 倍，週末快閃划算嗎？"]],
      okinawa: [["okinawa-whale","沖繩 1 月賞鯨季，住宿 1.0 倍"],["okinawa-december","沖繩 12 月住宿 1.1 倍，90 分鐘直飛暖冬海島"],["japan-korea-off-season","日本／韓國淡季總表：哪幾個月住宿倍率最低"]],
      seoul: [["iksun-dong","益善洞韓屋街，早上 9 點前與下午是兩個地方"],["seoul-october","首爾 10 月住宿 1.5 倍，全年最晴朗但不便宜"],["korea-mid-autumn","中秋撞韓國中秋 9/14–9/16，出發前先看"]],
      busan: [["busan-winter","釜山 1–2 月 1.0 倍，淡季預約海岸膠囊列車"],["gamcheon-village","甘川洞文化村 5 月住宿 1.2 倍"],["busan-october","釜山 10 月住宿 1.4 倍，國際電影節＋天氣最穩"]]
    };
    function renderColumnTeaser(city) {
      const sec = document.getElementById("sec-column");
      if (!sec || sec.dataset.city === city.id) return;
      sec.dataset.city = city.id;
      const items = COLUMN_BY_CITY[city.id] || COLUMN_BY_CITY.tokyo;
      sec.innerHTML = `<div style="display:flex;align-items:baseline;justify-content:space-between;gap:16px;flex-wrap:wrap;">
        <h2 style="font-family:'Noto Serif TC',serif;font-size:1.35rem;margin:0;letter-spacing:0.05em;">${city.name}旅人專欄</h2>
        <a href="/column/" style="color:inherit;font-size:0.92rem;text-underline-offset:4px;display:inline-flex;align-items:center;min-height:44px;">看全部 32 篇 →</a></div>
      <p style="color:var(--ink-72);font-size:0.92rem;margin:8px 0 16px;max-width:680px;">先看${city.name}的文章，每篇都附月曆數字，幫你判斷這個時間去划不划算。</p>
      ${items.map(([slug, title]) => `<div style="padding:4px 0;border-top:1px solid var(--ink-12);"><a href="/column/${slug}/" style="color:inherit;text-decoration:none;font-weight:700;font-size:1rem;line-height:1.6;display:flex;align-items:center;min-height:44px;">${title}</a></div>`).join("")}`;
    }

    function renderCompare() {
      const range = state.startStr === state.endStr ? fmtMD(state.startStr) : `${fmtMD(state.startStr)} – ${fmtMD(state.endStr)}`;
      document.getElementById("compareTitle").textContent = state.pendingStart ? "先選好回程，再比 8 個城市" : `${range}，8 個城市比一比（依 ${state.pax} 人總價排序，便宜在前）`;

      const grid = document.getElementById("compareGrid");
      const fk = captureFocus(grid);
      grid.innerHTML = "";

      Object.values(CITIES)
        .map(c => ({ c, r: evalRange(c, state.startStr, state.endStr, state.pax) }))
        .sort((a, b) => a.r.total - b.r.total)
        .forEach(({ c, r }) => {
          const btn = document.createElement("button");
          btn.type = "button";
          btn.className = `cmp-card lvl-${r.level} ${c.id === state.cityId ? "is-current" : ""}`;
          btn.dataset.fk = `cmp-${c.id}`;
          if (c.id === state.cityId) btn.setAttribute("aria-current", "true");
          btn.onclick = () => {
            state.cityId = c.id;
            renderAll();
            window.scrollTo({ top: 0, behavior: "smooth" });
          };
          const lbl = levelLabel(r);
          btn.innerHTML = `
            <span class="cmp-city">${c.name}</span>
            <span class="cmp-meta">${state.pendingStart ? `${lbl} · ${r.avgPrice.toFixed(1)}x` : `約 ${fmtTWD(r.total)}／${state.pax}人 · ${lbl} · ${r.avgPrice.toFixed(1)}x`}</span>
          `;
          grid.appendChild(btn);
        });
      restoreFocus(grid, fk);
    }

    function pinAsPlanA() {
      if (pendingBlock()) return;
      planA = { cityId: state.cityId, startStr: state.startStr, endStr: state.endStr };
      renderPk();
      syncUrl();
      const sec = document.getElementById("pkSection");
      if (sec) sec.scrollIntoView({ behavior: "smooth" });
      showMsg("方案 A 定好了！回月曆點另一組日期，就能比哪組便宜。", 4000);
    }

    function clearPlanA() {
      planA = null;
      document.getElementById("pkSection").classList.remove("show");
      document.getElementById("pkPinBtn").textContent = "把這組定為方案 A，再選一組比價";
      syncUrl();
    }

    function renderPk() {
      const sec = document.getElementById("pkSection");
      const pinBtn = document.getElementById("pkPinBtn");
      if (!planA) {
        sec.classList.remove("show");
        pinBtn.textContent = "把這組定為方案 A，再選一組比價";
        return;
      }

      const cityA = CITIES[planA.cityId];
      const cityB = CITIES[state.cityId];
      const rA = evalRange(cityA, planA.startStr, planA.endStr, state.pax);
      const rB = evalRange(cityB, state.startStr, state.endStr, state.pax);

      const totA = rA.total;
      const totB = rB.total;
      const diff = totA - totB;
      const daysA = rA.dayInfos.length, daysB = rB.dayInfos.length;
      const dailyA = Math.round(rA.perPerson / daysA / 100) * 100;
      const dailyB = Math.round(rB.perPerson / daysB / 100) * 100;
      const sameDays = daysA === daysB;
      const sameSelection = !state.pendingStart && planA.cityId === state.cityId && planA.startStr === state.startStr && planA.endStr === state.endStr;

      pinBtn.textContent = `方案 A 定好了（${cityA.name} ${fmtMD(planA.startStr)}–${fmtMD(planA.endStr)}）｜點這裡換一組`;
      const pkHint = document.getElementById("pkHint");
      if (pkHint) {
        pkHint.innerHTML = state.pendingStart
          ? `方案 B 已選 ${fmtMD(state.pendingStart)} 出發，回月曆再點一天選回程，就會比給你看。<button type="button" class="pk-back-btn" onclick="document.getElementById('sec-calendar').scrollIntoView({behavior:'smooth'})">回月曆選回程 ↑</button>`
          : (sameSelection
            ? `方案 A 定好了。回月曆點另一組日期（就是方案 B），這裡就會比給你看。<button type="button" class="pk-back-btn" onclick="document.getElementById('sec-calendar').scrollIntoView({behavior:'smooth'})">回月曆選方案 B ↑</button>`
            : `比好了，結果在下面。想換一組比，回月曆再點另一組日期就好。<button type="button" class="pk-back-btn" onclick="document.getElementById('sec-calendar').scrollIntoView({behavior:'smooth'})">回月曆換日期 ↑</button>`);
      }

      const dotMap = { green: "dot-g", yellow: "dot-y", red: "dot-r" };
      const aWins = sameDays ? diff < 0 : dailyA < dailyB;
      const bWins = sameDays ? diff > 0 : dailyB < dailyA;

      const colA = document.getElementById("pkColA");
      const colB = document.getElementById("pkColB");
      colA.className = `pk-col ${!state.pendingStart && !sameSelection && aWins ? "is-winner" : ""}`;
      colB.className = `pk-col ${!state.pendingStart && !sameSelection && bWins ? "is-winner" : ""}`;

      colA.innerHTML = `
        <div class="pk-col-head"><span>方案 A（定好了）</span><span class="lg"><span class="dot ${dotMap[rA.level]}"></span>${levelLabel(rA)}</span></div>
        <div class="pk-col-city">${cityA.name}・${fmtMD(planA.startStr)} – ${fmtMD(planA.endStr)}</div>
        <div class="pk-col-price">${fmtTWD(totA)} ${state.pax > 1 ? `／ ${state.pax}人` : "／ 單人"}</div>
        <div class="pk-col-meta">${daysNightsText(rA)}・${leaveText(planA.startStr, planA.endStr)}・每人每天約 ${fmtTWD(dailyA)}<br />房價約平常的 ${rA.avgPrice.toFixed(1)} 倍（${priceShort(rA.avgPrice)}）・下雨機率 ${rA.mid.rainPct}%・${rA.allHits.length ? rA.allHits[0].tag : "沒撞連假"}</div>
      `;

      colB.innerHTML = state.pendingStart ? `
        <div class="pk-col-head"><span>方案 B（挑日期中）</span><span class="lg"><span class="dot dot-y"></span>選回程</span></div>
        <div class="pk-col-city">${cityB.name}・已選 ${fmtMD(state.pendingStart)} 出發</div>
        <div class="pk-col-price">先選回程</div>
        <div class="pk-col-meta">在月曆再點一天選回程，就會算出整段花費來跟方案 A 比價。</div>
      ` : `
        <div class="pk-col-head"><span>方案 B（現在選的）</span><span class="lg"><span class="dot ${dotMap[rB.level]}"></span>${levelLabel(rB)}</span></div>
        <div class="pk-col-city">${cityB.name}・${fmtMD(state.startStr)} – ${fmtMD(state.endStr)}</div>
        <div class="pk-col-price">${fmtTWD(totB)} ${state.pax > 1 ? `／ ${state.pax}人` : "／ 單人"}</div>
        <div class="pk-col-meta">${daysNightsText(rB)}・${leaveText(state.startStr, state.endStr)}・每人每天約 ${fmtTWD(dailyB)}<br />房價約平常的 ${rB.avgPrice.toFixed(1)} 倍（${priceShort(rB.avgPrice)}）・下雨機率 ${rB.mid.rainPct}%・${rB.allHits.length ? rB.allHits[0].tag : "沒撞連假"}</div>
      `;

      const warn = document.getElementById("pkWarn");
      if (warn) {
        warn.hidden = !!state.pendingStart || sameDays || sameSelection;
        warn.textContent = `天數不同（A ${daysA} 天、B ${daysB} 天），總價不能直接比，先看每人每天花多少。`;
      }
      const pill = document.getElementById("pkDiffPill");
      if (state.pendingStart) {
        pill.textContent = "先在月曆選好回程，就能比價";
      } else if (sameSelection) {
        pill.textContent = "再點一組日期，就能比價";
      } else if (!sameDays) {
        pill.textContent = dailyA === dailyB ? "每天花費差不多" : (dailyB < dailyA ? `B 每人每天便宜 ${fmtTWD(dailyA - dailyB)}` : `A 每人每天便宜 ${fmtTWD(dailyB - dailyA)}`);
      } else if (diff > 0) {
        pill.textContent = `選 B 省下 ${fmtTWD(diff)}（${state.pax} 人）`;
      } else if (diff < 0) {
        pill.textContent = `A 比較便宜，省 ${fmtTWD(Math.abs(diff))}（${state.pax} 人）`;
      } else {
        pill.textContent = "兩組花費差不多";
      }

      sec.classList.add("show");
    }

    async function copyPkShare(btn) {
      if (!planA || pendingBlock()) return;
      const cityA = CITIES[planA.cityId], cityB = CITIES[state.cityId];
      const rA = evalRange(cityA, planA.startStr, planA.endStr, state.pax);
      const rB = evalRange(cityB, state.startStr, state.endStr, state.pax);
      const totA = fmtTWD(rA.total), totB = fmtTWD(rB.total);
      const dailyA = fmtTWD(Math.round(rA.perPerson / rA.dayInfos.length / 100) * 100);
      const dailyB = fmtTWD(Math.round(rB.perPerson / rB.dayInfos.length / 100) * 100);
      const diffTxt = document.getElementById("pkDiffPill").textContent;
      const lines = [
        `【分享給旅伴一起看】哪組日期比較好？（${state.pax} 人，住宿 ${roomsFor(state.pax)} 間房）`,
        `A ${cityA.name}（${fmtMD(planA.startStr)}–${fmtMD(planA.endStr)}，${daysNightsText(rA)}，${leaveText(planA.startStr, planA.endStr)}）約 ${totA}，每人每天約 ${dailyA}`,
        `B ${cityB.name}（${fmtMD(state.startStr)}–${fmtMD(state.endStr)}，${daysNightsText(rB)}，${leaveText(state.startStr, state.endStr)}）約 ${totB}，每人每天約 ${dailyB}`
      ];
      if (rA.dayInfos.length !== rB.dayInfos.length) lines.push(`天數不同，總價不能直接比，先看每天花多少。`);
      lines.push(`👉 ${diffTxt}`, `點開看兩組差多少：${shareUrl()}`);
      await shareOrCopy(lines.join("\n"), "複製好了，貼給旅伴一起看吧。", "pkShareMsg", btn);
    }

    // =========================================================================
    // MY TRIP LIST — 本機收藏（localStorage，不用帳號、零後端）
    // 紅綠燈與預算每次 render 都用 evalRange 即時重算：站上倍率改了，舊收藏的燈號會跟著變。
    // =========================================================================
    const FAV_KEY = "twgojk_favs_v1";
    const FAV_MAX = 12;
    function loadFavs() {
      try {
        const raw = JSON.parse(localStorage.getItem(FAV_KEY) || "[]");
        if (!Array.isArray(raw)) return [];
        return raw.filter(f => f && CITIES[f.cityId] && validDateStr(f.startStr) && validDateStr(f.endStr) && f.endStr >= f.startStr)
          .map(f => ({ ...f, pax: [1, 2, 4].includes(f.pax) ? f.pax : 1 }));
      } catch { return []; }
    }
    function saveFavs(list) {
      try { localStorage.setItem(FAV_KEY, JSON.stringify(list)); return true; }
      catch { showMsg("這個瀏覽器不讓我們存東西，收藏存不起來（無痕模式常常這樣）。", 4000); return false; }
    }
    function favKey(cityId, startStr, endStr, pax) { return `${cityId}|${startStr}|${endStr}|${pax || 1}`; }
    function addCurrentFav() {
      if (pendingBlock()) return false;
      const list = loadFavs();
      const key = favKey(state.cityId, state.startStr, state.endStr, state.pax);
      if (list.some(f => favKey(f.cityId, f.startStr, f.endStr, f.pax) === key)) {
        showMsg("這組已經收藏過了。", 2500);
        return "dup";
      }
      if (list.length >= FAV_MAX) {
        showMsg(`最多收藏 ${FAV_MAX} 組，先刪掉用不到的。`, 3500);
        return false;
      }
      list.unshift({ id: `${Date.now().toString(36)}${Math.floor(Math.random() * 1296).toString(36)}`, cityId: state.cityId, startStr: state.startStr, endStr: state.endStr, pax: state.pax, savedAt: Date.now() });
      if (!saveFavs(list)) return false;
      renderFavs();
      syncFavButtons();
      showMsg("收藏好了，在下面「我收藏的日期」裡。", 2500);
      announce("收藏好了，在下面「我收藏的日期」裡。");
      return true;
    }
    function removeFav(id) {
      const before = loadFavs();
      const idx = before.findIndex(f => f.id === id);
      saveFavs(before.filter(f => f.id !== id));
      renderFavs();
      syncFavButtons();
      showMsg("刪掉了。", 2000);
      announce("這組收藏刪掉了。");
      // 焦點不要掉回頁首：移到下一組的刪除鈕，沒有就移到清單標題
      const dels = document.querySelectorAll("#favList .fav-del");
      const target = dels[Math.min(idx, dels.length - 1)] || document.getElementById("favTitle");
      if (target) target.focus({ preventScroll: true });
    }
    // 首屏引導列：收藏目前窗口 / 鎖定為方案 A 再選一組 PK（接既有邏輯，不另做一套）
    function syncCoverGuide() { syncFavButtons(); }
    function syncFavButtons() {
      const key = favKey(state.cityId, state.startStr, state.endStr, state.pax);
      const saved = !state.pendingStart && loadFavs().some(f => favKey(f.cityId, f.startStr, f.endStr, f.pax) === key);
      const coverBtn = document.getElementById("coverFavBtn");
      if (coverBtn) {
        coverBtn.textContent = saved ? "✓ 已收藏，去看我的清單" : "＋ 收藏這組日期";
        coverBtn.classList.toggle("is-saved", saved);
      }
      const addBtn = document.getElementById("favAddBtn");
      if (addBtn) {
        addBtn.textContent = saved ? "✓ 已收藏，去看我的清單" : "＋ 收藏這組日期";
        addBtn.classList.toggle("is-saved", saved);
      }
    }
    function favBtnClick() {
      if (pendingBlock()) return;
      const key = favKey(state.cityId, state.startStr, state.endStr, state.pax);
      if (loadFavs().some(f => favKey(f.cityId, f.startStr, f.endStr, f.pax) === key)) {
        document.getElementById("sec-fav").scrollIntoView({ behavior: "smooth" });
        return;
      }
      trackEvent("fav_add", { city: state.cityId, placement: "result" });
      addCurrentFav();
    }
    function coverFav() {
      if (pendingBlock()) return;
      const key = favKey(state.cityId, state.startStr, state.endStr, state.pax);
      if (loadFavs().some(f => favKey(f.cityId, f.startStr, f.endStr, f.pax) === key)) {
        document.getElementById("sec-fav").scrollIntoView({ behavior: "smooth" });
        return;
      }
      trackEvent("fav_add", { city: state.cityId, placement: "cover" });
      addCurrentFav();
      syncCoverGuide();
    }
    function coverPkGuide() {
      trackEvent("click_pk_guide", { city: state.cityId });
      pinAsPlanA();
    }
    function applyFav(id) {
      const f = loadFavs().find(x => x.id === id);
      if (!f) return;
      state.cityId = f.cityId;
      state.year = 2027;
      state.month = parseDate(f.startStr).getMonth();
      state.pendingStart = null;
      state.startStr = f.startStr;
      state.endStr = f.endStr;
      if (f.pax === 1 || f.pax === 2 || f.pax === 4) {
        state.pax = f.pax;
        document.querySelectorAll(".pax-btn").forEach(b => { const on = b.textContent === `${f.pax}人`; b.classList.toggle("active", on); b.setAttribute("aria-pressed", String(on)); });
      }
      renderAll();
      window.scrollTo({ top: 0, behavior: "smooth" });
      showMsg("好，就看這組。", 2500);
    }
    function renderFavs() {
      const box = document.getElementById("favList");
      if (!box) return;
      const fk = captureFocus(box);
      const list = loadFavs();
      const dotMap = { green: "dot-g", yellow: "dot-y", red: "dot-r" };
      if (!list.length) {
        box.innerHTML = `<p class="fav-empty">還沒收藏任何日期。先選城市和日期，再點「收藏這組日期」，下次打開就從這裡接著看。</p>`;
        return;
      }
      box.innerHTML = list.map(f => {
        const city = CITIES[f.cityId];
        const r = evalRange(city, f.startStr, f.endStr, f.pax || 1);
        const range = f.startStr === f.endStr
          ? `${f.startStr.replaceAll("-", "/")}（當日來回）`
          : `${fmtMD(f.startStr)}–${fmtMD(f.endStr)}（${daysNightsText(r)}）`;
        const total = r.total;
        const redHit = r.allHits.find(h => h.lvl === "red");
        const note = redHit ? redHit.tag : (r.allHits.length ? r.allHits[0].tag : "沒撞連假");
        return `<div class="fav-item">
          <span class="dot ${dotMap[r.level]}" style="flex:none;"></span>
          <div class="fav-info">
            <div class="fav-name">${city.name} ${range}</div>
            <div class="fav-meta">${levelLabel(r)} · 房價約平常的 ${r.avgPrice.toFixed(1)} 倍 · ${fmtTWD(total)}／${f.pax || 1}人 · ${leaveText(f.startStr, f.endStr)} · ${note}</div>
          </div>
          <button type="button" class="fav-btn fav-apply" data-fk="fav-apply-${f.id}" onclick="applyFav('${f.id}')">看這組</button>
          <button type="button" class="fav-btn fav-del" data-fk="fav-del-${f.id}" onclick="removeFav('${f.id}')" aria-label="刪除${city.name} ${range}這組收藏">刪除</button>
        </div>`;
      }).join("");
      restoreFocus(box, fk);
    }

    function downloadIcs() {
      if (pendingBlock()) return;
      const city = CITIES[state.cityId];
      const r = evalRange(city, state.startStr, state.endStr, state.pax);
      const sDt = parseDate(state.startStr);
      const eDt = parseDate(state.endStr);
      const endExclusive = new Date(eDt.getTime() + 86400000);
      const fmtIcsDate = (d) => `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, "0")}${String(d.getDate()).padStart(2, "0")}`;

      // Early-bird booking reminder: 90 days before departure (or tomorrow if < 90 days)
      const remDt = new Date(sDt.getTime() - 90 * 86400000);
      const tomorrow = new Date(Date.now() + 86400000);
      const finalRem = remDt > tomorrow ? remDt : tomorrow;
      const remEnd = new Date(finalRem.getTime() + 86400000);
      const sUrl = shareUrl();
      const stamp = new Date().toISOString().replace(/[-:]/g, "").split(".")[0] + "Z";

      const ics = [
        "BEGIN:VCALENDAR",
        "VERSION:2.0",
        "PRODID:-//FunGo365//Travel Timing Index//ZH-TW",
        "BEGIN:VEVENT",
        `UID:fungo365-trip-${city.id}-${state.startStr}@fungo365.com`,
        `DTSTAMP:${stamp}`,
        `DTSTART;VALUE=DATE:${fmtIcsDate(sDt)}`,
        `DTEND;VALUE=DATE:${fmtIcsDate(endExclusive)}`,
        `SUMMARY:${city.name}之旅（FunGo365：${document.getElementById("verdictText").textContent}）`,
        `DESCRIPTION:機票加住宿大概：${fmtTWD(r.total)}／${state.pax}人（住宿 ${r.rooms} 間房）\\n這個季節的亮點：${r.mid.bonus}\\n看房價和月曆：${sUrl}`,
        "END:VEVENT",
        "BEGIN:VEVENT",
        `UID:fungo365-remind-${city.id}-${state.startStr}@fungo365.com`,
        `DTSTAMP:${stamp}`,
        `DTSTART;VALUE=DATE:${fmtIcsDate(finalRem)}`,
        `DTEND;VALUE=DATE:${fmtIcsDate(remEnd)}`,
        `SUMMARY:【提醒】可以訂 ${city.name}（${fmtMD(state.startStr)}–${fmtMD(state.endStr)}）的機票和飯店了`,
        `DESCRIPTION:離出發還有約 90 天，這時候訂通常最便宜。\\n點這裡看房價和機票：${sUrl}`,
        "END:VEVENT",
        "END:VCALENDAR"
      ].join("\r\n");

      const blob = new Blob([ics], { type: "text/calendar;charset=utf-8" });
      const url = URL.createObjectURL(blob);
      if (isIOSDevice()) {
        const w = window.open(url, "_blank");
        if (w) showMsg("行事曆檔案在新分頁開好了，點一下就能加進去。", 5000);
        else {
          showMsg("新分頁被擋住了，下面有備援。", 5000);
          showSelectableFallback(sUrl, "行事曆檔案被瀏覽器擋住了。在 LINE 裡先點右上角「⋯」選「以預設瀏覽器開啟」，再點一次「加到行事曆」；或長按複製下面網址，貼到 Safari 開啟後再加。");
          const a = document.createElement("a");
          a.href = url; a.download = `FunGo365-${city.id}-${state.startStr}.ics`;
          a.textContent = "下載行事曆檔案（.ics）";
          a.style.cssText = "display:inline-flex;align-items:center;min-height:44px;text-decoration:underline;text-underline-offset:4px;";
          document.getElementById("fallbackBox").appendChild(a);
        }
      } else {
        const a = document.createElement("a");
        a.href = url;
        a.download = `FunGo365-${city.id}-${state.startStr}.ics`;
        document.body.appendChild(a);
        a.click();
        a.remove();
        showMsg("下載好了，點開就能加進行事曆（裡面有出發前 90 天的提醒）。", 5000);
      }
      setTimeout(() => URL.revokeObjectURL(url), 10000);
    }

    let urlSyncFirst = true;
    function syncUrl() {
      // 進頁第一次不同步網址：避免 GA 加強型評估把歷史變更誤記成多一次 page_view；使用者操作後才同步
      if (urlSyncFirst) { urlSyncFirst = false; return; }
      try {
        const params = { city: state.cityId, start: state.startStr, end: state.endStr, pax: String(state.pax) };
        if (state.pendingStart) params.pending = "1";
        if (planA) {
          params.pkCity = planA.cityId;
          params.pkStart = planA.startStr;
          params.pkEnd = planA.endStr;
        }
        const q = new URLSearchParams(params);
        const next = `?${q.toString()}`;
        // 網址沒變就不 replaceState：避免 GA 加強型評估把進頁的歷史變更誤記成多一次 page_view
        if (window.location.search !== next) window.history.replaceState(null, "", next);
      } catch {}
    }

    function renderAll() {
      renderCities();
      renderMonthStrip();
      renderCalendar();
      renderDetail();
      renderPk();
      renderGuide(CITIES[state.cityId], state.month);
      renderCompare();
      renderFavs();
      syncUrl();
    }

    function downloadCardPng() {
      if (pendingBlock()) return;
      const city = CITIES[state.cityId];
      const r = evalRange(city, state.startStr, state.endStr, state.pax);
      const verdict = document.getElementById("verdictText").textContent;
      const holText = document.getElementById("valHoliday").textContent;
      const priceText = document.getElementById("valPrice").textContent;
      const weatherText = document.getElementById("valWeather").textContent;
      const budgetText = document.getElementById("budgetNum").textContent;
      const budgetSub = document.getElementById("budgetSub").textContent;
      const range = state.startStr === state.endStr
        ? `${state.startStr.replaceAll("-", "/")}（當日來回）`
        : `${fmtMD(state.startStr)} – ${fmtMD(state.endStr)}（${daysNightsText(r)}）`;

      const W = 900, H = 1080;
      const canvas = document.createElement("canvas");
      canvas.width = W;
      canvas.height = H;
      const ctx = canvas.getContext("2d");

      // Background Warm Paper
      ctx.fillStyle = "#F5F2EB";
      ctx.fillRect(0, 0, W, H);

      // Inner Elevated Ivory Card
      ctx.fillStyle = "#FDFCF9";
      ctx.fillRect(48, 48, W - 96, H - 96);
      ctx.strokeStyle = "rgba(26,26,24,0.14)";
      ctx.lineWidth = 2;
      ctx.strokeRect(48, 48, W - 96, H - 96);

      // Top Eyebrow
      ctx.fillStyle = "rgba(26,26,24,0.62)";
      ctx.font = "500 18px 'DM Mono', monospace";
      ctx.fillText("FUNGO365 · EAST ASIA TRAVEL TIMING INDEX", 96, 118);

      // City & Date Range
      ctx.fillStyle = "#1A1A18";
      ctx.font = "700 54px 'Noto Serif TC', serif";
      ctx.fillText(`${city.name}`, 96, 198);

      ctx.fillStyle = "rgba(26,26,24,0.68)";
      ctx.font = "500 28px 'DM Mono', 'Noto Sans TC', sans-serif";
      ctx.fillText(range, 96, 248);

      // Status Pill
      const palette = r.level === "red"
        ? { bg: "#F6E3DF", ink: "#9E382A", dot: "#B84A39" }
        : (r.level === "yellow"
          ? { bg: "#F6EFE0", ink: "#7D5410", dot: "#C48B22" }
          : { bg: "#E5EFE8", ink: "#1D5233", dot: "#2A7A4B" });

      ctx.fillStyle = palette.bg;
      ctx.fillRect(96, 286, W - 192, 86);
      ctx.beginPath();
      ctx.arc(136, 329, 10, 0, Math.PI * 2);
      ctx.fillStyle = palette.dot;
      ctx.fill();

      ctx.fillStyle = palette.ink;
      ctx.font = "700 34px 'Noto Serif TC', serif";
      ctx.fillText(verdict, 164, 342, W - 280);

      // Divider
      ctx.strokeStyle = "rgba(26,26,24,0.12)";
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(96, 412);
      ctx.lineTo(W - 96, 412);
      ctx.stroke();

      // Helper for wrapped text
      function drawRow(y, label, val) {
        ctx.fillStyle = "rgba(26,26,24,0.62)";
        ctx.font = "400 20px 'Noto Sans TC', sans-serif";
        ctx.fillText(label, 96, y);
        ctx.fillStyle = "#1A1A18";
        ctx.font = "500 26px 'Noto Sans TC', sans-serif";
        const maxChars = 27;
        const text = val.length > maxChars ? val.slice(0, maxChars - 1) + "…" : val;
        ctx.fillText(text, 96, y + 38, W - 192);
      }

      drawRow(460, "會不會撞上連假", holText);
      drawRow(555, "房價貴不貴", priceText);
      drawRow(650, "天氣和穿什麼", weatherText);

      // Budget Box
      ctx.fillStyle = "#F5F2EB";
      ctx.fillRect(96, 730, W - 192, 138);
      ctx.strokeStyle = "rgba(26,26,24,0.12)";
      ctx.strokeRect(96, 730, W - 192, 138);

      ctx.fillStyle = "rgba(26,26,24,0.52)";
      ctx.font = "400 20px 'Noto Sans TC', sans-serif";
      ctx.fillText("機票＋住宿大概要花", 124, 770);

      ctx.fillStyle = "#1A1A18";
      ctx.font = "700 38px 'DM Mono', 'Noto Sans TC', sans-serif";
      ctx.fillText(budgetText, 124, 818, W - 248);

      ctx.fillStyle = "rgba(26,26,24,0.68)";
      ctx.font = "400 20px 'Noto Sans TC', sans-serif";
      ctx.fillText(budgetSub, 124, 852, W - 248);

      // Seasonal Highlight
      ctx.fillStyle = "rgba(26,26,24,0.65)";
      ctx.font = "400 22px 'Noto Sans TC', sans-serif";
      ctx.fillText(`這個季節的亮點：${r.mid.bonus}`, 96, 922, W - 192);

      // Footer Watermark
      ctx.strokeStyle = "rgba(26,26,24,0.14)";
      ctx.beginPath();
      ctx.moveTo(96, 956);
      ctx.lineTo(W - 96, 956);
      ctx.stroke();

      ctx.fillStyle = "rgba(26,26,24,0.55)";
      ctx.font = "500 20px 'DM Mono', monospace";
      const host = (window.location.host && !window.location.host.includes("localhost"))
        ? window.location.host
        : "fungo365.com";
      ctx.fillText(`日韓一整年月曆  →  ${host}`, 96, 998);

      const fileName = `FunGo365-${city.id}-${state.startStr}.png`;
      // iOS Safari 不吃 <a download>、data URL 又常被擋：改 blob URL 開新分頁長按存圖（同 ICS 做法）。
      canvas.toBlob((blob) => {
        if (!blob || !blob.size) { showMsg("圖卡做不出來，請截圖代替，或換個瀏覽器再試。", 4000); return; }
        const url = URL.createObjectURL(blob);
        if (isIOSDevice()) {
          const w = window.open(url, "_blank");
          if (w) showMsg("圖卡在新分頁開好了，長按圖片就能存下來。", 5000);
          else {
            showMsg("新分頁被擋住了，圖卡直接放在下面。", 5000);
            showSelectableFallback(shareUrl(), "圖卡在下面，長按圖片就能存下來。在 LINE 裡存不下來時，點右上角「⋯」選「以預設瀏覽器開啟」再試。");
            const img = document.createElement("img");
            img.src = url; img.alt = "旅程圖卡，長按存圖";
            img.style.cssText = "display:block;width:100%;max-width:420px;height:auto;margin-top:12px;";
            document.getElementById("fallbackBox").appendChild(img);
          }
        } else {
          const link = document.createElement("a");
          link.download = fileName;
          link.href = url;
          document.body.appendChild(link);
          link.click();
          link.remove();
          showMsg("圖卡下載好了，可以直接傳到 LINE。", 5000);
        }
        setTimeout(() => URL.revokeObjectURL(url), 10000);
      }, "image/png");
    }

    async function shareOrCopy(msg, okMsg, msgElId, btn) {
      const note = (text) => {
        showMsg(text, 4000);
        if (msgElId) {
          const el = document.getElementById(msgElId);
          if (el) { el.textContent = text; setTimeout(() => { el.textContent = ""; }, 5000); }
        }
      };
      if (navigator.share) {
        try { await navigator.share({ title: "FunGo365｜日韓旅期指數", text: msg }); note("分享好了。"); return; }
        catch (e) { if (e && e.name === "AbortError") return; }
      }
      if (await copyTextWithFallback(msg)) note(okMsg);
      else { note("複製被擋住了，下面可以直接選取。"); showSelectableFallback(msg); return; }
      // 分享面板關掉後焦點常掉回頁首，還給剛剛那顆按鈕
      if (btn && document.activeElement === document.body) btn.focus({ preventScroll: true });
    }

    async function copyShare(btn) {
      if (pendingBlock()) return;
      const city = CITIES[state.cityId];
      const verdict = document.getElementById("verdictText").textContent;
      const budget = document.getElementById("budgetNum").textContent;
      const range = state.startStr === state.endStr ? fmtMD(state.startStr) : `${fmtMD(state.startStr)}–${fmtMD(state.endStr)}`;
      const r = evalRange(city, state.startStr, state.endStr, state.pax);
      const msg = `【FunGo365】${city.name}（${range}，${daysNightsText(r)}，${leaveText(state.startStr, state.endStr)}，${state.pax} 人）\n這段時間：${verdict}\n機票加住宿大概：${budget}（住宿 ${r.rooms} 間房）\n看月曆：${shareUrl()}`;
      await shareOrCopy(msg, "複製好了，貼給旅伴看吧。", null, btn);
    }

    // 首屏氛圍影片（首頁限定、只在東京封面播）：poster 靜態圖先行，
    // 頁面 load 後 idle 才載入不拖 LCP；reduced-motion／省流量／慢速網路不載；
    // 切其他城市淡出暫停、滑出畫面或切分頁暫停。
    const coverVideoState = { loaded: false, want: false, visible: true };
    function coverVideoAllowed() {
      if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return false;
      const conn = navigator.connection;
      if (conn && (conn.saveData || /(^|-)2g$/.test(conn.effectiveType || ""))) return false;
      return true;
    }
    function syncCoverVideo() {
      const v = document.getElementById("coverVideo");
      if (!v) return;
      coverVideoState.want = state.cityId === "tokyo";
      if (!coverVideoState.want || !coverVideoAllowed()) {
        v.classList.remove("is-on");
        if (!v.paused) v.pause();
        return;
      }
      const start = () => {
        if (!coverVideoState.want || !coverVideoState.visible || document.hidden) return;
        if (!coverVideoState.loaded) { v.src = v.dataset.src; coverVideoState.loaded = true; }
        const p = v.play();
        if (p && p.catch) p.catch(() => {});
      };
      if (coverVideoState.loaded) { start(); return; }
      const idle = window.requestIdleCallback || ((cb) => setTimeout(cb, 600));
      if (document.readyState === "complete") idle(start, { timeout: 2500 });
      else window.addEventListener("load", () => idle(start, { timeout: 2500 }), { once: true });
    }
    function initCoverVideo() {
      const v = document.getElementById("coverVideo");
      if (!v) return;
      v.addEventListener("playing", () => { if (coverVideoState.want) v.classList.add("is-on"); });
      document.addEventListener("visibilitychange", () => {
        if (document.hidden) { if (!v.paused) v.pause(); }
        else syncCoverVideo();
      });
      if ("IntersectionObserver" in window) {
        const io = new IntersectionObserver((entries) => {
          for (const e of entries) {
            coverVideoState.visible = e.isIntersecting;
            if (!e.isIntersecting) { if (!v.paused) v.pause(); }
            else syncCoverVideo();
          }
        }, { threshold: 0.05 });
        io.observe(v.closest(".cover") || v);
      }
    }

    // 分類導覽 scroll-spy：滑到哪一段，導覽列就亮哪一顆。
    function initCatNav() {
      const chips = [...document.querySelectorAll("#catNav .cat-chip")];
      if (!chips.length || !("IntersectionObserver" in window)) return;
      const map = new Map(chips.map(c => [c.dataset.sec, c]));
      const io = new IntersectionObserver((entries) => {
        for (const e of entries) {
          if (!e.isIntersecting) continue;
          const chip = map.get(e.target.id);
          if (!chip) continue;
          chips.forEach(c => { c.classList.remove("active"); c.removeAttribute("aria-current"); });
          chip.classList.add("active");
          chip.setAttribute("aria-current", "true");
        }
      }, { rootMargin: "-40% 0px -55% 0px" });
      for (const id of map.keys()) {
        const el = document.getElementById(id);
        if (el) io.observe(el);
      }
    }

    // =========================================================================
    // 7. INIT
    // =========================================================================
    function initStickyBar() {
      const bar = document.getElementById("stickyBar");
      const result = document.getElementById("sec-result");
      if (!bar || !result || !("IntersectionObserver" in window)) return;
      const io = new IntersectionObserver((entries) => {
        for (const e of entries) bar.classList.toggle("is-hidden", e.isIntersecting);
      }, { threshold: 0.12 });
      io.observe(result);
    }

    function initCalendarKeys() {
      const grid = document.getElementById("calGrid");
      if (!grid) return;
      grid.addEventListener("keydown", (e) => {
        const cur = document.activeElement;
        if (!cur || !cur.dataset || !cur.dataset.date) return;
        const delta = { ArrowRight: 1, ArrowLeft: -1, ArrowDown: 7, ArrowUp: -7 }[e.key];
        if (delta === undefined && e.key !== "Home" && e.key !== "End") return;
        e.preventDefault();
        const cells = [...grid.querySelectorAll(".day-cell[data-date]")];
        const i = cells.indexOf(cur);
        let j = e.key === "Home" ? 0 : (e.key === "End" ? cells.length - 1 : i + delta);
        j = Math.max(0, Math.min(cells.length - 1, j));
        cells.forEach(c => { c.tabIndex = -1; });
        cells[j].tabIndex = 0;
        cells[j].focus();
      });
    }

    window.addEventListener("DOMContentLoaded", () => {
      initCatNav();
      initCalendarKeys();
      initCoverVideo();
      initStickyBar();
      renderLeaveBar();
      loadLiveFx();
      const q = new URLSearchParams(window.location.search);
      const reqCity = q.get("city") || window.__DEFAULT_CITY__;
      if (reqCity && CITIES[reqCity]) state.cityId = reqCity;
      const qp = Number(q.get("pax"));
      if ([1, 2, 4].includes(qp)) {
        state.pax = qp;
        document.querySelectorAll(".pax-btn").forEach(b => { const on = b.textContent === `${qp}人`; b.classList.toggle("active", on); b.setAttribute("aria-pressed", String(on)); });
      }
      let initMsg = "";
      // PK 方案 A：日期要真的存在（2/31 這種擋掉並提示），起訖反了自動交換
      const pkC = q.get("pkCity"), pkS = q.get("pkStart"), pkE = q.get("pkEnd");
      if (pkC || pkS || pkE) {
        if (pkC && CITIES[pkC] && validDateStr(pkS) && validDateStr(pkE)) {
          planA = { cityId: pkC, startStr: pkS <= pkE ? pkS : pkE, endStr: pkS <= pkE ? pkE : pkS };
        } else initMsg = "分享連結裡比價的日期怪怪的（可能是不存在的日期），先不比價，請重新選一組。";
      }
      const qs = q.get("start"), qe = q.get("end");
      const hasRange = validDateStr(qs) && validDateStr(qe);
      if ((qs || qe) && !hasRange) initMsg = "連結裡的日期怪怪的（可能是不存在的日期，像 2/31），先幫你選一組正常的，請重新挑日期。";
      if (hasRange) {
        const s = qs <= qe ? qs : qe, e = qs <= qe ? qe : qs;
        state.year = 2027;
        state.month = parseDate(s).getMonth();
        state.startStr = s;
        state.endStr = e;
        state.pendingStart = q.get("pending") === "1" ? s : null;
        if (state.pendingStart) { state.startStr = s; state.endStr = s; }
        renderAll();
      } else if (typeof window.__DEFAULT_MONTH__ === "number") {
        state.year = window.__DEFAULT_YEAR__ || 2027;
        state.month = window.__DEFAULT_MONTH__;
        selectBestWeekInMonth();
      } else {
        selectBestWeekInMonth();
      }
      if (q.get("save") === "1") {
        if (!hasRange || state.pendingStart) {
          initMsg = "這組日期存不起來（日期怪怪的），請在月曆重新選好再收藏。";
        } else {
          const res = addCurrentFav();
          syncFavButtons();
          urlSyncFirst = false;
          syncUrl();
          if (res === true || res === "dup") {
            setTimeout(() => {
              document.getElementById("sec-fav").scrollIntoView({ behavior: "smooth" });
              showMsg(res === "dup" ? "這組已經在你的清單裡了。" : "存好了，就在這裡「我收藏的日期」。", 4500);
            }, 350);
          }
          // 存失敗時 addCurrentFav 已講原因，這裡不覆寫成成功
        }
      } else if (planA && !initMsg) {
        setTimeout(() => {
          const sec = document.getElementById("pkSection");
          if (sec) sec.scrollIntoView({ behavior: "smooth" });
          showMsg("旅伴分享的兩組比價在這裡。", 4000);
        }, 350);
      }
      if (initMsg) setTimeout(() => showMsg(initMsg, 6000), 100);
    });
