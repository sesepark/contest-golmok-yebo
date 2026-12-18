// 골목예보 서버: 서울 실시간 도시데이터 기록 + 작은 공개 API. 의존성 없음 (Node 20+).
//   - 5분마다 관심 장소의 실시간 인구·카드결제를 받아 data/live-YYYYMMDD.jsonl 에 쌓는다.
//   - GET  /api/live            가장 최근 기록 (장소별)
//   - GET  /api/history?area=   한 장소의 기록 (최근 36시간)
//   - GET  /api/wish            "여기 열어줘" 집계
//   - POST /api/wish            {id} 한 표 추가
//   - GET  /api/open            오늘 늦게 열기로 한 가게(골목별), 시민의 '가고 싶어요'와 예약
//   - POST /api/open            {area, shop, until} 사장님이 열기로 함 → {key}. {cancel: key} 취소. {area, shop, until, fill: 내 key} 는 시연용 이웃 가게(취소하면 함께 지워짐)
//   - POST /api/want            {area} 시민 '가고 싶어요' 한 번
//   - POST /api/resv            {area, shop, time, people} 예약 → {id}. {cancel: id} 취소
//   - GET  /api/events          오늘 열리는 서울 문화행사(OA-15486), 좌표와 끝나는 시각(추정)
// 서울시 API는 HTTP(8088)만 제공하므로 브라우저가 직접 부를 수 없어 서버가 대신 부른다.
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";

const KEY = (process.env.SEOUL_KEY || "").trim();
const PORT = +(process.env.PORT || 8790);
const DATA = process.env.DATA_DIR || path.join(import.meta.dirname, "data");
const WEB = path.resolve(process.env.WEB_DIR || path.join(import.meta.dirname, "web"));
const MIME = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".svg": "image/svg+xml", ".png": "image/png", ".jpg": "image/jpeg", ".webp": "image/webp", ".woff2": "font/woff2", ".ico": "image/x-icon", ".pbf": "application/x-protobuf", ".geojson": "application/json", ".txt": "text/plain; charset=utf-8" };
const EVERY_MS = 5 * 60 * 1000;
const AREAS = (process.env.AREAS ||
  "성수카페거리,잠실새내역,뚝섬역,서울숲공원,건대입구역,홍대 관광특구,강남역,명동 관광특구,이태원 관광특구,잠실 관광특구,광화문·덕수궁,왕십리역,연남동,가로수길,사당역,창동 신경제 중심지,북촌한옥마을,신촌·이대역,용리단길,압구정로데오거리,익선동"
).split(",").map((s) => s.trim()).filter(Boolean);

fs.mkdirSync(DATA, { recursive: true });
const latest = new Map(); // area -> record
const history = new Map(); // area -> [record]
const kst = (d = new Date()) => new Date(d.getTime() + 9 * 3600 * 1000).toISOString().replace("Z", "+09:00");
const dayFile = () => path.join(DATA, `live-${kst().slice(0, 10).replace(/-/g, "")}.jsonl`);
const num = (v) => (v === "" || v == null || isNaN(+v) ? null : +v);

function slim(c) {
  const p = (c.LIVE_PPLTN_STTS || [])[0] || {};
  const m = c.LIVE_CMRCL_STTS || {};
  return {
    at: kst(), area: c.AREA_NM, code: c.AREA_CD,
    pTime: p.PPLTN_TIME, congest: p.AREA_CONGEST_LVL, pMin: num(p.AREA_PPLTN_MIN), pMax: num(p.AREA_PPLTN_MAX),
    resident: num(p.RESNT_PPLTN_RATE), age: [0, 10, 20, 30, 40, 50, 60, 70].map((a) => num(p[`PPLTN_RATE_${a}`])),
    fcst: (p.FCST_PPLTN || []).map((f) => ({ t: f.FCST_TIME, lvl: f.FCST_CONGEST_LVL, min: num(f.FCST_PPLTN_MIN), max: num(f.FCST_PPLTN_MAX) })),
    cTime: m.CMRCL_TIME, cLvl: m.AREA_CMRCL_LVL, cCnt: num(m.AREA_SH_PAYMENT_CNT), cMin: num(m.AREA_SH_PAYMENT_AMT_MIN), cMax: num(m.AREA_SH_PAYMENT_AMT_MAX),
    rsb: Array.isArray(m.CMRCL_RSB)
      ? m.CMRCL_RSB.map((r) => ({ l: r.RSB_LRG_CTGR, m: r.RSB_MID_CTGR, lvl: r.RSB_PAYMENT_LVL, cnt: num(r.RSB_SH_PAYMENT_CNT), min: num(r.RSB_SH_PAYMENT_AMT_MIN), max: num(r.RSB_SH_PAYMENT_AMT_MAX), shops: num(r.RSB_MCT_CNT) }))
      : [],
    events: (c.EVENT_STTS || []).slice(0, 8).map((e) => ({ name: e.EVENT_NM, period: e.EVENT_PERIOD, place: e.EVENT_PLACE })),
    temp: num(((c.WEATHER_STTS || [])[0] || {}).TEMP),
  };
}

async function fetchArea(area) {
  const url = `http://openapi.seoul.go.kr:8088/${KEY}/json/citydata/1/5/${encodeURIComponent(area)}`;
  const r = await fetch(url, { signal: AbortSignal.timeout(25000) });
  const j = await r.json();
  if (!j.CITYDATA) throw new Error(JSON.stringify(j.RESULT || j).slice(0, 160));
  return slim(j.CITYDATA);
}

function remember(rec) {
  latest.set(rec.area, rec);
  const h = history.get(rec.area) || [];
  // 같은 관측 시각이면 덮어쓴다 (서울시 값은 5분마다 바뀐다)
  if (h.length && h[h.length - 1].pTime === rec.pTime && h[h.length - 1].cTime === rec.cTime) h[h.length - 1] = rec;
  else h.push(rec);
  while (h.length > 600) h.shift();
  history.set(rec.area, h);
}

async function poll() {
  if (!KEY) return console.error("SEOUL_KEY 없음: 기록하지 않는다");
  let ok = 0;
  const lines = [];
  for (const area of AREAS) {
    try {
      const rec = await fetchArea(area);
      const prev = latest.get(rec.area);
      if (!prev || prev.pTime !== rec.pTime || prev.cTime !== rec.cTime) lines.push(JSON.stringify(rec));
      remember(rec);
      ok++;
    } catch (e) {
      console.error(kst(), "실패", area, String(e.message || e).slice(0, 140));
    }
    await new Promise((r) => setTimeout(r, 350));
  }
  if (lines.length) fs.appendFileSync(dayFile(), lines.join("\n") + "\n");
  console.log(kst(), `수집 ${ok}/${AREAS.length}, 새 기록 ${lines.length}`);
}

// 재시작해도 오늘·어제 기록을 다시 읽는다
for (const f of fs.readdirSync(DATA).filter((f) => /^live-\d{8}\.jsonl$/.test(f)).sort().slice(-2)) {
  for (const line of fs.readFileSync(path.join(DATA, f), "utf8").split("\n")) {
    if (!line) continue;
    try { remember(JSON.parse(line)); } catch {}
  }
}

// 골목과 가게: 웹과 같은 data/alleys.json. 행사에서 가장 가까운 동네도 여기 중심점으로 잰다
const ALLEYS = {}, HOODS = {};
try {
  const j = JSON.parse(fs.readFileSync(path.join(WEB, "data", "alleys.json"), "utf8"));
  for (const h of j.hoods) HOODS[h.id] = h.ll;
  for (const a of j.alleys) ALLEYS[a.id] = new Set(a.shops.map((x) => x[0]));
} catch (e) { console.error("alleys.json 없음", e.message); }
const UNTIL = ["22:00", "23:00", "24:00", "01:00", "02:00"];
const TIMES = ["21:00", "22:00", "23:00", "24:00"];

// 오늘 늦게 여는 가게, 가고 싶어요, 예약. 날짜가 바뀌면 새 파일로 시작한다.
// 사장님은 각자 정하고, 한 골목에서 Q곳 이상 열면 그 골목이 '오늘 밤 여는 골목'이 된다(화면에서 판단)
let opens = { date: "", list: [], want: {}, resv: [] };
const Q = 5;
const openFile = () => path.join(DATA, `open-${kst().slice(0, 10).replace(/-/g, "")}.json`);
function todayOpens() {
  const d = kst().slice(0, 10);
  if (opens.date !== d) { opens = { date: d, list: [], want: {}, resv: [] }; try { const j = JSON.parse(fs.readFileSync(openFile(), "utf8")); opens.list = (j.list || []).filter((x) => x.shop); opens.want = j.want || {}; opens.resv = j.resv || []; } catch {} }
  return opens;
}
// 파일 쓰기는 한곳에서 몰아서: 동시에 눌러도 겹쳐 쓰지 않고, 임시 파일에 쓴 뒤 바꿔 끼운다
let openDirty = false;
const touch = () => { openDirty = true; };
setInterval(() => { if (!openDirty) return; openDirty = false; const f = openFile(), tmp = f + ".tmp"; try { fs.writeFileSync(tmp, JSON.stringify(opens)); fs.renameSync(tmp, f); } catch (e) { console.error("open 저장", e.message); } }, 1500);
let viewCache = null;
const openView = () => { if (viewCache && viewCache.date === kst().slice(0, 10)) return viewCache;
  const o = todayOpens(), byArea = {};
  for (const x of o.list) { const a = (byArea[x.area] ||= { shops: {}, latest: "" }); if (UNTIL.indexOf(x.until) > UNTIL.indexOf(a.shops[x.shop] || "")) a.shops[x.shop] = x.until; if (UNTIL.indexOf(x.until) > UNTIL.indexOf(a.latest)) a.latest = x.until; }
  return (viewCache = { date: o.date, Q, byArea, want: o.want, resv: o.resv.map((r) => [r.area, r.shop, r.time, r.people]) }); };
const changed = () => { viewCache = null; touch(); };

// 오늘 시작하는 문화행사. PRO_TIME 이 자유 글이라 끝나는 시각은 추정한다.
let events = { at: 0, list: [] }, eventsJob = null;
function endOf(t) {
  t = String(t || "");
  const md = kst().slice(5, 10).split("-").map(Number), today = new RegExp(`(^|\\D)0?${md[0]}\\s*[./월]\\s*0?${md[1]}(\\D|$)`);
  const wd = "일월화수목금토"[new Date(Date.now() + 9 * 3600 * 1000).getUTCDay()], parts = t.split(/[\/\n,]/);
  const seg = parts.find((x) => today.test(x)) || parts.find((x) => x.includes(wd) && /\d:\d\d/.test(x)) || t;
  const ranges = [...seg.matchAll(/(\d{1,2}):(\d{2})\s*[~∼-]\s*(\d{1,2}):(\d{2})/g)];
  if (ranges.length) { const r = ranges[ranges.length - 1]; return { end: `${r[3].padStart(2, "0")}:${r[4]}`, guess: false }; }
  const one = seg.match(/(\d{1,2}):(\d{2})/);
  if (one) { const hh = (+one[1] + 2) % 24; return { end: `${String(hh).padStart(2, "0")}:${one[2]}`, guess: true }; }
  return null;
}
function refreshEvents() {
  if (!KEY || Date.now() - events.at < 3600_000) return Promise.resolve();
  // 캐시가 비었을 때 여러 명이 한꺼번에 와도 서울시 API는 한 번만 부른다
  return (eventsJob ||= loadEvents().finally(() => { eventsJob = null; }));
}
// 서울시 문화행사(OA-15486): DATE 조건은 '그날 시작하는' 행사만 주므로, 최근 등록순 목록을 받아 오늘 진행 중인 것을 고른다.
// 밤 상권에 영향을 주는 것만: 공연·영화·축제, 또는 저녁(17시 이후)에 시작하거나 19시 30분 넘어 끝나는 행사
const NIGHT_KIND = /^(연극|콘서트|클래식|뮤지컬|오페라|무용|국악|영화|축제|독주|독창)/;
const ll0 = (x) => { const m = String(x || "").match(/\d+\.\d+/); return m ? +m[0] : 0; };
function nightish(e) {
  const title = String(e.TITLE || ""), place = String(e.PLACE || ""), t = String(e.PRO_TIME || "");
  if (/온라인|안내|모집|공모|접수|신청/.test(title) || /온라인|전역|비대면/.test(place)) return false;
  // 끝나는 시각을 알 수 있으면 밤 7시 30분 이후에 끝나는 것만
  const en = endOf(t);
  if (en) { const [hh, mm] = en.end.split(":").map(Number), x = (hh < 6 ? hh + 24 : hh) + mm / 60; return x >= 19.5; }
  return NIGHT_KIND.test(String(e.CODENAME || "")) && !/^\s*$/.test(t);
}
async function loadEvents() {
  try {
    const d = kst().slice(0, 10), old = new Date(Date.parse(d) - 400 * 86400e3).toISOString().slice(0, 10);
    let rows = [], total = 0;
    for (let p = 0; p < 8; p++) {
      const r = await fetch(`http://openapi.seoul.go.kr:8088/${KEY}/json/culturalEventInfo/${p * 1000 + 1}/${p * 1000 + 1000}`, { signal: AbortSignal.timeout(25000) });
      const j = (await r.json()).culturalEventInfo || {}, part = j.row || [];
      total = j.list_total_count || total; rows = rows.concat(part);
      if (part.length < 1000 || part.every((e) => String(e.STRTDATE).slice(0, 10) < old)) break;
    }
    const list = [];
    for (const e of rows) {
      if (!(String(e.STRTDATE).slice(0, 10) <= d && d <= String(e.END_DATE).slice(0, 10)) || !nightish(e)) continue;
      const lat = ll0(e.LAT), lon = ll0(e.LOT); if (!lat || !lon) continue;
      if (lat < 37.4 || lat > 37.72 || lon < 126.75 || lon > 127.2) continue;
      let best = null;
      for (const [hood, [x, y]] of Object.entries(HOODS)) { const km = Math.hypot((lon - x) * 88.2, (lat - y) * 111); if (km <= 2.5 && (!best || km < best.km)) best = { hood, km }; }
      list.push({ hood: best?.hood || null, km: best ? +best.km.toFixed(1) : null, ll: [+lon.toFixed(5), +lat.toFixed(5)], title: String(e.TITLE).slice(0, 60), place: String(e.PLACE).slice(0, 40), gu: e.GUNAME || "", kind: e.CODENAME, free: e.IS_FREE === "무료", time: String(e.PRO_TIME || "").slice(0, 80), ...(endOf(e.PRO_TIME) || {}) });
      if (list.length >= 400) break;
    }
    events = { at: Date.now(), date: d, total, list };
    console.log(kst(), `행사 ${rows.length}건 중 오늘 밤 ${list.length}건`);
  } catch (e) { console.log(kst(), "events", e.message); }
}

// "여기 열어줘"
const wishFile = path.join(DATA, "wish.json");
let wish = {};
try { wish = JSON.parse(fs.readFileSync(wishFile, "utf8")); } catch {}
let wishDirty = false;
setInterval(() => { if (wishDirty) { wishDirty = false; fs.writeFile(wishFile, JSON.stringify(wish), () => {}); } }, 2000);
const hits = new Map(); // ip -> [timestamps]
let lastWeek = { f: "", at: 0, rows: new Map() };
function allowed(ip, max, perMs) {
  const now = Date.now();
  const a = (hits.get(ip) || []).filter((t) => now - t < perMs);
  if (a.length >= max) { hits.set(ip, a); return false; }
  a.push(now); hits.set(ip, a);
  return true;
}
setInterval(() => { const now = Date.now(); for (const [k, v] of hits) if (!v.some((t) => now - t < 600000)) hits.delete(k); }, 60000);

// 발표 때 QR로 여러 명이 한꺼번에 들어와도 버티게: 응답은 gzip, 정적 파일은 메모리에 압축해 두고 캐시한다
const gz = (req) => /\bgzip\b/.test(req?.headers?.["accept-encoding"] || "");
function send(res, code, body) {
  let s = Buffer.from(JSON.stringify(body));
  const h = {
    "content-type": "application/json; charset=utf-8", "cache-control": "no-store", vary: "accept-encoding",
    "access-control-allow-origin": "*", "access-control-allow-methods": "GET,POST,OPTIONS", "access-control-allow-headers": "content-type,x-gy-id",
  };
  if (s.length > 1024 && gz(res.req)) { s = zlib.gzipSync(s, { level: 5 }); h["content-encoding"] = "gzip"; }
  res.writeHead(code, h);
  res.end(s);
}
const files = new Map(); // 경로 -> { mtime, raw, gz, etag }
function fileEntry(f) {
  const st = fs.statSync(f), c = files.get(f);
  if (c && c.mtime === st.mtimeMs) return c;
  const raw = fs.readFileSync(f), zip = /\.(html|js|css|json|geojson|svg|txt)$/.test(f) ? zlib.gzipSync(raw, { level: 9 }) : null;
  const e = { mtime: st.mtimeMs, raw, gz: zip, etag: `"${st.size.toString(36)}-${Math.round(st.mtimeMs).toString(36)}"` };
  files.set(f, e); return e;
}
function body(req, limit = 400_000) {
  return new Promise((resolve, reject) => {
    let n = 0; const chunks = [];
    req.on("data", (c) => { n += c.length; if (n > limit) { reject(new Error("too large")); req.destroy(); } else chunks.push(c); });
    req.on("end", () => { try { resolve(JSON.parse(Buffer.concat(chunks).toString("utf8") || "{}")); } catch (e) { reject(e); } });
    req.on("error", reject);
  });
}

http.createServer(async (req, res) => {
  const u = new URL(req.url, "http://x");
  const ip0 = (req.headers["x-forwarded-for"] || req.socket.remoteAddress || "").toString().split(",").pop().trim();
  const ip = `${ip0}|${String(req.headers["x-gy-id"] || "").slice(0, 24)}`;
  try {
    if (req.method === "OPTIONS") return send(res, 204, {});
    if (u.pathname === "/api/health") return send(res, 200, { ok: true, at: kst(), areas: latest.size });
    if (u.pathname === "/api/live") return send(res, 200, { at: kst(), areas: [...latest.values()] });
    if (u.pathname === "/api/history") {
      const h = history.get(u.searchParams.get("area") || "") || [];
      return send(res, 200, { area: u.searchParams.get("area"), rows: h.map((r) => ({ at: r.at, pTime: r.pTime, pMin: r.pMin, pMax: r.pMax, congest: r.congest, cTime: r.cTime, cCnt: r.cCnt, cMin: r.cMin, cMax: r.cMax, cLvl: r.cLvl })) });
    }
    // 지난주 같은 요일 같은 시각: 실시간 도시데이터는 과거 기록을 공개하지 않아 이 서버가 쌓은 기록에서 찾는다
    if (u.pathname === "/api/lastweek") {
      const area = u.searchParams.get("area") || "", t = Date.now() - 7 * 86400e3;
      const f = path.join(DATA, `live-${kst(new Date(t)).slice(0, 10).replace(/-/g, "")}.jsonl`);
      if (lastWeek.f !== f || Date.now() - lastWeek.at > 600000) {
        const rows = new Map();
        if (fs.existsSync(f)) for (const line of fs.readFileSync(f, "utf8").split("\n")) { try { const r = JSON.parse(line); if (r.pMax == null) continue; if (!rows.has(r.area)) rows.set(r.area, []); rows.get(r.area).push({ t: Date.parse(r.at), at: r.at, pTime: r.pTime, pMin: r.pMin, pMax: r.pMax }); } catch {} }
        lastWeek = { f, at: Date.now(), rows };
      }
      let best = null;
      for (const r of lastWeek.rows.get(area) || []) { const dt = Math.abs(r.t - t); if (dt < 20 * 60e3 && (!best || dt < best.dt)) best = { dt, at: r.at, pTime: r.pTime, pMin: r.pMin, pMax: r.pMax }; }
      const days = fs.readdirSync(DATA).filter((x) => /^live-\d{8}\.jsonl$/.test(x)).sort();
      return send(res, 200, { area, row: best, since: days[0]?.slice(5, 13) || null });
    }
    if (u.pathname === "/api/wish" && req.method === "GET") return send(res, 200, { total: Object.values(wish).reduce((a, b) => a + b, 0), wish });
    if (u.pathname === "/api/wish" && req.method === "POST") {
      if (!allowed(ip, 30, 60000) || !allowed("W" + ip0, 900, 60000)) return send(res, 429, { error: "잠시 뒤에 다시 눌러 주세요" });
      const { id } = await body(req, 2000);
      if (!/^\d{7}$/.test(String(id))) return send(res, 400, { error: "bad id" });
      wish[id] = (wish[id] || 0) + 1; wishDirty = true;
      return send(res, 200, { id, count: wish[id], total: Object.values(wish).reduce((a, b) => a + b, 0) });
    }
    if (u.pathname === "/api/want" && req.method === "POST") {
      if (!allowed("g" + ip, 20, 60000) || !allowed("G" + ip0, 600, 60000)) return send(res, 429, { error: "잠시 뒤에 다시 눌러 주세요" });
      const b = await body(req, 2000), o = todayOpens();
      if (!ALLEYS[b.area]) return send(res, 400, { error: "bad area" });
      o.want[b.area] = (o.want[b.area] || 0) + 1; changed();
      return send(res, 200, openView());
    }
    if (u.pathname === "/api/resv" && req.method === "POST") {
      if (!allowed("r" + ip, 20, 60000) || !allowed("R" + ip0, 600, 60000)) return send(res, 429, { error: "잠시 뒤에 다시 눌러 주세요" });
      const b = await body(req, 2000), o = todayOpens();
      if (b.cancel) { o.resv = o.resv.filter((r) => r.id !== String(b.cancel)); changed(); return send(res, 200, openView()); }
      if (!ALLEYS[b.area]?.has(b.shop) || !TIMES.includes(b.time) || !(b.people >= 1 && b.people <= 8)) return send(res, 400, { error: "bad reservation" });
      if (o.resv.length >= 3000) return send(res, 429, { error: "full" });
      const id = Math.random().toString(36).slice(2, 10);
      o.resv.push({ id, area: b.area, shop: b.shop, time: b.time, people: Math.round(b.people), at: kst().slice(11, 16) }); changed();
      return send(res, 200, { id, ...openView() });
    }
    if (u.pathname === "/api/open" && req.method === "GET") return send(res, 200, openView());
    if (u.pathname === "/api/open" && req.method === "POST") {
      if (!allowed("o" + ip, 12, 60000) || !allowed("O" + ip0, 600, 60000)) return send(res, 429, { error: "잠시 뒤에 다시 눌러 주세요" });
      const b = await body(req, 2000), o = todayOpens();
      if (b.cancel) { o.list = o.list.filter((x) => x.key !== String(b.cancel)); }
      else {
        if (!ALLEYS[b.area]?.has(b.shop) || !UNTIL.includes(b.until)) return send(res, 400, { error: "bad area or time" });
        if (o.list.length >= 3000) return send(res, 429, { error: "full" });
        var key = b.fill ? String(b.fill).slice(0, 12) : Math.random().toString(36).slice(2, 10), at = kst().slice(11, 16);
        o.list.push({ key, area: b.area, shop: b.shop, until: b.until, at, ...(b.fill ? { demo: 1 } : {}) });
      }
      changed();
      return send(res, 200, { key, ...openView() });
    }
    if (u.pathname === "/api/events") { await refreshEvents(); return send(res, 200, { date: events.date, total: events.total, events: events.list }); }
    // 웹 화면: /owner = 사장님 앱, /citizen = 시민 앱, 나머지는 소개 페이지와 정적 파일
    if (req.method === "GET" && !u.pathname.startsWith("/api/")) {
      if (u.pathname === "/owner" || u.pathname === "/citizen") { res.writeHead(302, { location: `/?app=${u.pathname.slice(1)}` }); return res.end(); }
      let p = decodeURIComponent(u.pathname); if (p.endsWith("/")) p += "index.html";
      const f = path.resolve(WEB, "." + path.posix.normalize(p));
      if (f.startsWith(WEB + path.sep) && fs.existsSync(f) && fs.statSync(f).isFile()) {
        const e = fileEntry(f), useGz = e.gz && gz(req);
        const cc = f.endsWith(".html") ? "no-cache" : /[\\/]assets[\\/]/.test(f) ? "public, max-age=31536000, immutable" : "public, max-age=600";
        if (req.headers["if-none-match"] === e.etag) { res.writeHead(304, { etag: e.etag, "cache-control": cc }); return res.end(); }
        res.writeHead(200, { "content-type": MIME[path.extname(f)] || "application/octet-stream", "cache-control": cc, etag: e.etag, vary: "accept-encoding", ...(useGz ? { "content-encoding": "gzip" } : {}) });
        return res.end(useGz ? e.gz : e.raw);
      }
    }
    send(res, 404, { error: "not found" });
  } catch (e) {
    send(res, 400, { error: String(e.message || e).slice(0, 120) });
  }
}).listen(PORT, process.env.HOST || "127.0.0.1", () => console.log(kst(), `골목예보 서버 ${PORT}, 장소 ${AREAS.length}곳, 기록 폴더 ${DATA}`));

// 수집이 늦어져도 겹치지 않게: 한 바퀴가 끝난 뒤 다음 바퀴를 잡는다
(async function loop() { const t = Date.now(); try { await poll(); } catch (e) { console.error(e); } setTimeout(loop, Math.max(30_000, EVERY_MS - (Date.now() - t))); })();
refreshEvents();
