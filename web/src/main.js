import "maplibre-gl/dist/maplibre-gl.css";
import "./style.css";
import maplibregl from "maplibre-gl";
import { MapboxOverlay } from "@deck.gl/mapbox";
import { ScatterplotLayer, PathLayer } from "@deck.gl/layers";
import { api, getJSON } from "./seongsu.js";
import { initGlass } from "./glass.js";
import { runIntro } from "./intro.js";

// 집계 구간: 00~06, 06~11, 11~14, 14~17, 17~21, 21~24
const HOURS = [6, 5, 3, 3, 4, 3];
const MID = [3, 8.5, 12.5, 15.5, 19, 22.5];
const BAND_LABEL = ["00~06시", "06~11시", "11~14시", "14~17시", "17~21시", "21~24시"];
const EVE = 4, NIGHT = 5;
const T0 = 6, T1 = 30, START = 18; // 아침 6시 → 다음 날 6시, 처음엔 저녁 6시부터
const LOOP_SECONDS = 48;
const Q = 5; // 한 골목에서 이만큼 열면 '오늘 밤 여는 골목'이 된다
const COUPON = 10; // 평소 마감 뒤로 예약하면 붙는 할인(%)
const UNTIL = ["23:00", "24:00", "01:00", "02:00"];
const TIMES = [["21:00", "밤 9시"], ["22:00", "밤 10시"], ["23:00", "밤 11시"], ["24:00", "밤 12시"]];
// 사장님 앱의 가게(예시): 성수 연무장길의 한식집
const OWNER = { alley: "ss-ymj", shop: "연무장 국밥", place: "성수카페거리", label: "성수 카페거리", id: "3110131", ind: "CS100001" };
// 서울시 실시간 도시데이터 장소(대략의 중심점). 혼잡도는 서울시가 주는 4단계를 색 하나로 보여 준다.
const PLACE_LL = {
  "성수카페거리": [127.0534, 37.5426], "잠실새내역": [127.0863, 37.5115], "뚝섬역": [127.0474, 37.5474], "서울숲공원": [127.0374, 37.5444], "건대입구역": [127.0701, 37.5403],
  "홍대 관광특구": [126.9236, 37.5563], "강남역": [127.0276, 37.4979], "명동 관광특구": [126.9853, 37.5637], "이태원 관광특구": [126.9946, 37.5345], "잠실 관광특구": [127.1, 37.5133],
  "광화문·덕수궁": [126.9769, 37.57], "왕십리역": [127.0371, 37.5612], "연남동": [126.922, 37.566], "가로수길": [127.023, 37.5207], "사당역": [126.9816, 37.4765],
  "창동 신경제 중심지": [127.0477, 37.6532], "북촌한옥마을": [126.985, 37.5826], "신촌·이대역": [126.9368, 37.5568], "용리단길": [126.972, 37.53], "압구정로데오거리": [127.04, 37.5273], "익선동": [126.9893, 37.5741],
};
const CCLS = { "여유": "c1", "보통": "c2", "약간 붐빔": "c3", "붐빔": "c4" };
const dot = (c) => `<i class="cdot ${CCLS[c] || ""}"></i>`;
const CRANK = { "붐빔": 0, "약간 붐빔": 1, "보통": 2, "여유": 3 };
// 골목과 가게(예시 가게, data/alleys.json). 길 모양은 OpenStreetMap
let HOODS = [], ALLEYS = [];
const ALLEY = {};
// 오늘 이미 열기로 한 가게, 가고 싶어요, 예약(예시). 서버에 모인 실제 값이 그 위에 더해진다
const BASE = {
  open: {
    "ss-ymj": [["뚝섬 한식당", "24:00"], ["밤 카페 숲", "24:00"], ["성수 로스터리", "23:00"]],
    "ss-ymj3": [["공장 커피", "23:00"], ["낮술 포차", "01:00"]],
    "ss-ymj5": [["성수 닭한마리", "24:00"], ["하이볼 바 오후", "02:00"], ["그릇 파스타", "23:00"], ["연무장 떡볶이", "23:00"]],
    "ss-ymj7": [["연무장 타코", "24:00"], ["수제맥주 창고", "01:00"], ["성수 곱창", "01:00"], ["레코드 바", "02:00"], ["성수 솥밥", "23:00"]],
    "ss-ymj9": [["성수 막걸리", "24:00"]],
    "ss-ymj11": [["골목 와인", "01:00"], ["오뎅 바", "01:00"], ["성수 쌀국수", "23:00"]],
    "ss-ymj13": [["연무장 술집", "01:00"], ["칵테일 바 숲", "02:00"]],
    "ss-sie7": [["성수 갈비", "24:00"], ["동네 호프", "01:00"], ["이로 와인바", "01:00"], ["이로 커피", "23:00"], ["생선구이 집", "23:00"]],
    "ss-sil4": [["일로 양꼬치", "01:00"], ["일로 포차", "02:00"]],
    "ss-sf2": [["숲길 와인바", "01:00"], ["숲 앞 비스트로", "24:00"], ["숲길 이자카야", "01:00"]],
    "kd-dil20": [["건대 감자탕", "24:00"], ["화양 닭갈비", "24:00"], ["커먼 카페", "24:00"], ["달빛 포차", "02:00"], ["화양 맥주집", "01:00"]],
    "js-bj9": [["새내 순대국", "01:00"], ["먹자골목 고깃집", "01:00"], ["새내 카페", "24:00"], ["야구 끝 치킨", "01:00"], ["새내 호프", "01:00"]],
  },
  want: { "ss-ymj": 41, "ss-ymj3": 12, "ss-ymj5": 27, "ss-ymj7": 36, "ss-ymj9": 8, "ss-ymj11": 19, "ss-ymj13": 14, "ss-sie7": 22, "ss-sil4": 9, "ss-sf2": 17, "kd-dil20": 30, "js-bj9": 15 },
  resv: {
    "ss-ymj": [["연무장 국밥", "22:00", 2], ["연무장 국밥", "23:00", 3], ["밤 카페 숲", "22:00", 2], ["뚝섬 한식당", "23:00", 4]],
    "ss-ymj5": [["하이볼 바 오후", "24:00", 2]], "ss-ymj7": [["성수 곱창", "23:00", 4], ["레코드 바", "24:00", 2], ["수제맥주 창고", "22:00", 3]],
    "ss-sie7": [["성수 갈비", "22:00", 4], ["동네 호프", "24:00", 3]], "kd-dil20": [["건대 감자탕", "22:00", 2], ["달빛 포차", "24:00", 4]], "js-bj9": [["야구 끝 치킨", "23:00", 4]],
  },
};
// 가게 자리: 골목 길을 따라 고르게, 길 양쪽으로 번갈아
const along = (path, t) => {
  const seg = path.slice(1).map((p, i) => Math.hypot((p[0] - path[i][0]) * 88000, (p[1] - path[i][1]) * 111000)), tot = seg.reduce((a, b) => a + b, 0);
  let d = t * tot;
  for (let i = 0; i < seg.length; i++) { if (d <= seg[i] || i === seg.length - 1) { const k = seg[i] ? Math.min(1, d / seg[i]) : 0, a = path[i], b = path[i + 1]; return { p: [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k], dx: (b[0] - a[0]) * 88000 / (seg[i] || 1), dy: (b[1] - a[1]) * 111000 / (seg[i] || 1) }; } d -= seg[i]; }
  return { p: path[0], dx: 1, dy: 0 };
};
const shopLL = (a, i) => { const q = along(a.path, (i + 0.5) / a.shops.length), side = i % 2 ? 15 : -15; return [q.p[0] - (q.dy * side) / 88000, q.p[1] + (q.dx * side) / 111000]; };
const ALLEY_Z = 13.4, SHOP_Z = 15.1; // 이보다 가까이 보면 골목 이름, 더 가까이 보면 가게가 하나하나 뜬다
const kst = () => new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10);
const hm = (t) => { const [hh, mm] = t.split(":").map(Number); const k = hh % 24; return `${k === 0 ? "밤 12시" : k < 6 ? `새벽 ${k}시` : `밤 ${k > 12 ? k - 12 : k}시`}${mm ? ` ${mm}분` : ""}`; };
const tnum = (t) => { const [a, b] = String(t).split(":").map(Number); return (a < 6 ? a + 24 : a) + (b || 0) / 60; }; // "24:00" → 24, "01:00" → 25
const rnd = (s) => { let x = 2166136261; for (let i = 0; i < s.length; i++) { x ^= s.charCodeAt(i); x = Math.imul(x, 16777619); } return ((x >>> 0) % 10000) / 10000; };
const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
// ?app=owner · ?app=citizen: 휴대폰 앱 한 화면. ?mock=1: 서버에 보내지 않고 이 브라우저 안에서만 움직인다(사장님 탭과 시민 탭이 같이 본다)
const MOCK = new URLSearchParams(location.search).get("mock") === "1";
// 앱 화면의 지도는 지금 한국 시각을 따른다(아침 6시 ~ 다음 날 새벽 6시 축)
const realH = () => { const d = new Date(Date.now() + 9 * 3600e3); return d.getUTCHours() + d.getUTCMinutes() / 60 + d.getUTCSeconds() / 3600; };
// 시연(?mock=1): 언제 열어도 오늘 밤 9~10시 사이 시각으로 맞춰 밤 화면을 보여 주고, 그 뒤로는 실제 시간만큼 흐른다. ?t=21.5 처럼 주면 그 시각부터 흐른다
const T_SHIFT = (() => { if (!MOCK) return 0; const t = parseFloat(new URLSearchParams(location.search).get("t")), r = realH(); if (t >= 6 && t <= 30) return t - r; return 21 + ((r % 1) + 1) % 1 - r; })();
const shifted = () => MOCK && Math.abs(T_SHIFT) > 0.01;
const nowH = () => { let x = realH() + T_SHIFT; x = (((x - 6) % 24) + 24) % 24 + 6; return x; };
const MS = localStorage;
if (MOCK && new URLSearchParams(location.search).get("reset") === "1") ["gy-mock2", "gy-resv-mock2", "gy-cpn", "gy-want", "gy-board"].forEach((k) => MS.removeItem(k));
// 토스 미니앱(앱인토스) 빌드: npm run build:toss. 시민 앱으로 바로 연다
const TOSS = import.meta.env.VITE_TOSS === "1";
const APP = (() => { const a = new URLSearchParams(location.search).get("app"); return a === "owner" || a === "citizen" ? a : TOSS ? "citizen" : null; })();
const phone = () => innerWidth <= 1040 || !!APP;
if (APP) {
  document.documentElement.classList.add("app", `app-${APP}`);
  const bar = document.getElementById("appbar"); bar.hidden = false;
  bar.querySelector(".apptabs")?.remove(); bar.querySelector(".appabout")?.remove();
  const lg = bar.querySelector(".logo"); lg.removeAttribute("href"); lg.insertAdjacentHTML("beforeend", `<small class="appkind">${APP === "owner" ? "사장님" : "시민"}</small>`);
  document.title = APP === "owner" ? "골목예보 · 사장님 앱" : "골목예보 · 시민 앱";
  document.getElementById("clockTime").textContent = ""; document.getElementById("clockBand").textContent = ""; document.getElementById("clockWord").textContent = "";
  const ch = document.getElementById(APP === "owner" ? "owner" : "late");
  ch.classList.add("app-on");
  ch.querySelector("h2").innerHTML = APP === "owner" ? "사장님, 오늘 밤<br />한 시간 더 열어 볼까요?" : "오늘 밤<br />어디 갈까요?";
  ch.querySelector(".lead").innerHTML = APP === "owner"
    ? "우리 골목에 오겠다는 손님과 오늘 밤 예상 매출이에요. 같은 골목에서 5곳이 열면 골목이 지도에 켜져요."
    : "늦게까지 여는 골목과 가게예요. 평소 문 닫는 시간 뒤로 예약하면 10% 할인돼요.";
}

const $ = (id) => document.getElementById(id);
// 기기마다 무작위 id: 여러 명이 같은 와이파이로 들어와도 서버의 누르기 제한이 서로 섞이지 않게
const CID = (() => { try { let v = localStorage.getItem("gy-id"); if (!v) { v = Math.random().toString(36).slice(2, 12); localStorage.setItem("gy-id", v); } return v; } catch { return ""; } })();
const HDR = { "content-type": "application/json", "x-gy-id": CID };
const won = (v) => (v >= 1e12 ? `${(v / 1e12).toFixed(1)}조` : `${Math.round(v / 1e8).toLocaleString()}억`);
const pct = (x, d = 0) => `${(x * 100).toFixed(d)}%`;
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const store = (k, v) => { try { if (v === undefined) return JSON.parse(localStorage.getItem(k) || "null"); localStorage.setItem(k, JSON.stringify(v)); } catch { return null; } };

/** 구간 중앙값 사이를 부드럽게 이어, 임의의 시각 h의 시간당 값을 돌려준다. */
function rateAt(perHour, h) {
  h = ((h % 24) + 24) % 24;
  const hh = h < MID[0] ? h + 24 : h;
  for (let i = 0; i < 6; i++) {
    const a = MID[i], b = i === 5 ? MID[0] + 24 : MID[i + 1];
    if (hh >= a && hh <= b) {
      const t = (hh - a) / (b - a), e = t * t * (3 - 2 * t);
      return perHour[i] * (1 - e) + perHour[(i + 1) % 6] * e;
    }
  }
  return perHour[0];
}
const bandOf = (h) => { h %= 24; return h < 6 ? 0 : h < 11 ? 1 : h < 14 ? 2 : h < 17 ? 3 : h < 21 ? 4 : 5; };
const wordOf = (h) => { const x = h % 24; return x < 3 ? "심야" : x < 6 ? "새벽" : x < 11 ? "아침" : x < 17 ? "낮" : x < 21 ? "저녁" : "밤"; };
/** 낮의 정도 0~1: 지도 색과 글자색이 따라 바뀐다 */
const dayOf = (h) => { const x = h % 24, k = x < 5.5 ? 0 : x < 7.5 ? (x - 5.5) / 2 : x < 16.5 ? 1 : x < 19 ? 1 - (x - 16.5) / 2.5 : 0; return k * k * (3 - 2 * k); };
const hexRGB = (c) => [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16));
const mix = (a, b, t) => { const p = hexRGB(a), q = hexRGB(b); return `rgb(${p.map((v, i) => Math.round(v + (q[i] - v) * t)).join(",")})`; };

async function load() {
  const [districts, summary, moon, trend, al] = await Promise.all(
    ["districts.json", "summary.json", "moonlight.json", "trend.json", "alleys.json"].map((f) => fetch(`${import.meta.env.BASE_URL}data/${f}`).then((r) => r.json()).catch(() => null))
  );
  HOODS = al?.hoods || []; ALLEYS = al?.alleys || [];
  for (const a of ALLEYS) { ALLEY[a.id] = a; a.mid = along(a.path, 0.5).p; a.hoodLabel = HOODS.find((h) => h.id === a.hood)?.label || ""; }
  // 성수 밖 골목은 골목 id로 고정된 예시 값(새로고침해도 같다). 동네마다 한두 골목은 켜진다
  for (const a of ALLEYS) {
    if (BASE.open[a.id]) continue;
    let h = 7; for (const ch of a.id) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
    const r = () => ((h = (h * 1103515245 + 12345) >>> 0) / 4294967296);
    const lit = r() < 0.34, n = lit ? Math.min(a.shops.length, 5 + Math.floor(r() * 2)) : Math.floor(r() * 4);
    const pick = [...a.shops].sort(() => r() - 0.5).slice(0, n);
    BASE.open[a.id] = pick.map((x) => [x[0], ["23:00", "24:00", "24:00", "01:00", "02:00"][Math.floor(r() * 5)]]);
    BASE.want[a.id] = 4 + Math.floor(r() * (lit ? 34 : 18));
    BASE.resv[a.id] = Array.from({ length: Math.floor(r() * (lit ? 4 : 2)) }, () => [a.shops[Math.floor(r() * a.shops.length)][0], ["22:00", "23:00", "24:00"][Math.floor(r() * 3)], 2 + Math.floor(r() * 3)]);
  }
  const byId = new Map();
  for (const d of districts || []) {
    d.sr = d.s.map((v, i) => v / HOURS[i]);
    d.fr = d.f.map((v, i) => v / HOURS[i]);
    d.srMax = Math.max(...d.sr) || 1;
    d.frMax = Math.max(...d.fr) || 1;
    d.dens = d.srMax / Math.max(d.area, 20000);
    byId.set(d.id, d);
  }
  // 빈칸 후보: 외식 비중이 있는 골목·시장·상권 가운데 '잠자는 밤 매출'이 큰 곳
  const gaps = districts.filter((d) => d.ranked && d.foodShare >= 0.3 && d.sleepFood > 0 && d.type !== "관광특구").sort((a, b) => b.sleepFood - a.sleepFood).slice(0, 80);
  gaps.forEach((d, i) => { d.gapRank = i + 1; });
  const dens = districts.map((d) => d.dens).sort((a, b) => a - b);
  // 서울 골목상권: 오늘 밤 늦게 여는 가게가 얼마나 되나(예시). 밤에도 사람이 남는 골목일수록 밝고, 날마다 조금씩 다르다
  const day = kst();
  const golmok = districts.filter((d) => d.type === "골목상권").map((d) => {
    const keep = (d.fShare[NIGHT] / 3) / Math.max(1e-6, d.fShare[EVE] / 4);
    return { id: d.id, ll: [d.lon, d.lat], g: 0.55 * rnd(d.id + day) + 0.6 * clamp((keep - 0.55) * 1.6, 0, 1) };
  });
  // 순위로 바꿔 0~1로 고르게 편다. 위 12%가 '오늘 밤 여는 골목'
  [...golmok].sort((a, b) => a.g - b.g).forEach((x, i, L) => { x.g = i / (L.length - 1); });
  return { districts, summary, moon, trend, byId, gaps, golmok, maxSr: Math.max(...districts.map((d) => d.srMax)), maxFr: Math.max(...districts.map((d) => d.frMax)), maxDens: dens[Math.floor(dens.length * 0.995)] };
}

function captionFor(h, S) {
  const sr = S.salesShare.map((v, i) => v / HOURS[i]), fr = S.flowShare.map((v, i) => v / HOURS[i]);
  const keepS = Math.round((sr[NIGHT] / sr[EVE]) * 100), keepF = Math.round((fr[NIGHT] / fr[EVE]) * 100), dawnS = Math.round((sr[0] / sr[EVE]) * 100);
  const x = h % 24;
  if (x >= 6 && x < 11) return `아침. 가게가 하나둘 문을 엽니다.<small>주황 불은 가게 매출, 파란 빛은 거리의 사람</small>`;
  if (x >= 11 && x < 14) return `점심. 서울 가게 매출이 <em>가장 높은</em> 시간입니다.<small>주황 불은 가게 매출, 파란 빛은 거리의 사람</small>`;
  if (x >= 14 && x < 17) return `오후 4시면 골목예보가 사장님께 <em class="p">오늘 밤 예보</em>를 보냅니다.`;
  if (h < 20.2) return `저녁. 거리도 가게도 <em>붐비는</em> 시간입니다.<small>주황 불은 가게 매출, 파란 빛은 거리의 사람</small>`;
  if (h < 21.6) return `밤 9시 무렵. <em>가게 불</em>이 꺼지기 시작합니다.`;
  if (h < 24) return `밤 9시 이후 사람은 저녁의 <em class="p">${keepF}%</em>, 매출은 <em>${keepS}%</em>입니다.<small><em class="g">붉은 고리</em>는 사람에 비해 밤 매출이 적은 상권입니다</small>`;
  if (h % 24 < 3) return `자정. 불 켜진 곳은 <em>홍대, 강남, 건대, 이태원</em> 몇 곳뿐입니다.`;
  return `새벽. 서울 가게 매출은 저녁의 <em>${dawnS}%</em>입니다.`;
}

function cardHTML(d, S, wishCount) {
  const W = 286, H = 118, pad = 4, bw = (W - pad * 2) / 6;
  const max = Math.max(...d.sShare.map((v, i) => v / HOURS[i]), ...d.fShare.map((v, i) => v / HOURS[i]));
  const y = (v) => H - 18 - (v / max) * (H - 30);
  const bars = d.sShare.map((v, i) => { const r = v / HOURS[i]; return `<rect x="${pad + i * bw + 6}" y="${y(r)}" width="${bw - 12}" height="${Math.max(1, H - 18 - y(r))}" rx="4" fill="#f2910a" opacity="${i === NIGHT ? 1 : 0.38}"/>`; }).join("");
  const pts = d.fShare.map((v, i) => `${pad + i * bw + bw / 2},${y(v / HOURS[i])}`).join(" ");
  const labels = BAND_LABEL.map((b, i) => `<text x="${pad + i * bw + bw / 2}" y="${H - 4}" text-anchor="middle" font-size="9" font-weight="700" fill="#8a9099">${b.replace("시", "")}</text>`).join("");
  const note = d.sleep > 0
    ? `밤 9시 이후 이 골목의 사람 1명당 매출이 서울 상권의 중간 수준만 돼도, 한 해 <b class="c-gap">${won(d.sleep)} 원</b>의 매출이 더 생깁니다.`
    : `밤 9시 이후에도 저녁의 흐름이 이어지는 골목입니다. 서울 중간 수준(${Math.round(S.medianKeep * 100)}%)보다 밤 매출이 잘 버팁니다.`;
  return `
    <button class="close" aria-label="닫기">×</button>
    <h3>${d.name}</h3>
    <div class="meta">${d.gu} ${d.dong} · ${d.type}${d.gapRank ? ` · 빈칸 ${d.gapRank}위` : ""}</div>
    <div class="big">
      <div><span>밤 9시~자정 매출 비중</span><b>${pct(d.sShare[NIGHT], 1)}</b></div>
      <div><span>같은 시간 유동인구 비중</span><b class="c-people">${pct(d.fShare[NIGHT], 1)}</b></div>
      <div><span>연 매출 (2025)</span><b>${won(d.sales)}</b></div>
      <div class="sleep"><span>잠자는 밤 매출</span><b>${d.sleep > 0 ? won(d.sleep) : "0"}</b></div>
    </div>
    <svg viewBox="0 0 ${W} ${H}" role="img" aria-label="시간대별 매출과 유동인구">${bars}
      <polyline points="${pts}" fill="none" stroke="#2855f3" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"/>
      ${d.fShare.map((v, i) => `<circle cx="${pad + i * bw + bw / 2}" cy="${y(v / HOURS[i])}" r="3.2" fill="#2855f3"/>`).join("")}${labels}
    </svg>
    <div class="legend"><span><i style="background:#f2910a"></i>시간당 매출</span><span><i style="background:#2855f3"></i>시간당 유동인구</span></div>
    <p class="note">${note}</p>
    <button class="btn" data-wish="${d.id}">여기도 열어 주세요${wishCount ? ` · ${wishCount}표` : ""}</button>`;
}

function countUp(el) {
  const to = +el.dataset.to, dec = +(el.dataset.dec || 0), suf = el.dataset.suf || "";
  if (calm) { el.textContent = (dec ? to.toFixed(dec) : Math.round(to).toLocaleString()) + suf; return; }
  const t0 = performance.now();
  const tick = (now) => { const k = clamp((now - t0) / 900, 0, 1), e = 1 - Math.pow(1 - k, 3); el.textContent = (dec ? (to * e).toFixed(dec) : Math.round(to * e).toLocaleString()) + suf; if (k < 1) requestAnimationFrame(tick); };
  requestAnimationFrame(tick);
}

function buildStory(D) {
  const S = D.summary;
  const sr = S.salesShare.map((v, i) => v / HOURS[i]), fr = S.flowShare.map((v, i) => v / HOURS[i]);
  const set = (id, v) => { const el = $(id); if (el) el.textContent = v; };
  set("hKeepF", `${Math.round((fr[NIGHT] / fr[EVE]) * 100)}%`);
  set("hKeepS", `${Math.round((sr[NIGHT] / sr[EVE]) * 100)}%`);
  const ss = D.byId.get(OWNER.id), kd = D.byId.get("3120053");
  const rankedL = D.districts.filter((d) => d.ranked), rankedN = S.ranked || rankedL.length, gapN = rankedL.filter((d) => d.sleep > 0).length;
  if ($("stats")) $("stats").innerHTML = `
    <div class="stat reveal"><span>성수 카페거리(연무장길 일대) · 하루 매출 중 비중</span><b>${pct(ss.sShare[EVE], 1)}<i>→</i><em class="c-gap" data-to="${ss.sShare[NIGHT] * 100}" data-dec="1" data-suf="%">0%</em></b><small>저녁 5~9시(4시간)와 밤 9~12시(3시간)의 매출 비중이에요. 바로 옆 역 건대입구는 밤에도 ${pct(kd.sShare[NIGHT], 1)}예요.</small></div>
    <div class="stat reveal" style="--d:60ms"><span>사람에 비해 밤 매출이 낮은 상권이 서울 중간 수준이 되면</span><b>연 <em data-to="${Math.round(S.sleepTotal / 1e8)}" data-suf="억 원">0억 원</em></b><small>매출·인구 자료가 충분한 ${rankedN.toLocaleString()}곳 가운데 중간보다 낮은 ${gapN}곳의 밤 매출을 서울 중간 수준으로 올려 계산했어요(추정).</small></div>`;
  for (const em of document.querySelectorAll("#stats em")) em.style.fontStyle = "normal";
}

async function main() {
  const loading = load();
  const intro = runIntro(loading, document.getElementById("moon"));
  const D = await loading;
  buildStory(D);
  const stage = $("stage");
  const map = new maplibregl.Map({
    container: "map", style: "https://tiles.openfreemap.org/styles/dark",
    center: [126.99, 37.548], zoom: 10.4, pitch: 50, bearing: -10, minZoom: 9, maxZoom: 17.2, maxPitch: 70,
    attributionControl: false, scrollZoom: !!APP && !phone(), cooperativeGestures: phone() && !APP,
    locale: { "CooperativeGesturesHandler.MobileHelpText": "두 손가락으로 지도를 움직여요", "CooperativeGesturesHandler.WindowsHelpText": "Ctrl을 누른 채 스크롤하면 확대돼요", "CooperativeGesturesHandler.MacHelpText": "⌘을 누른 채 스크롤하면 확대돼요" }, maxBounds: [[126.4, 37.2], [127.6, 37.9]],
  });
  if (APP && innerWidth >= 960) map.scrollZoom.enable();
  // 지도 서버(OpenFreeMap)가 안 열리면 CARTO 지도로 바꾼다. 색은 아래 style.load에서 층 종류별로 다시 칠한다
  let fellBack = false, mapErr = 0;
  const fallBack = () => { if (fellBack) return; fellBack = true; map.setStyle("https://basemaps.cartocdn.com/gl/dark-matter-gl-style/style.json"); };
  map.on("error", () => { if (!fellBack && ++mapErr >= (map.isStyleLoaded() ? 8 : 1)) fallBack(); });
  setTimeout(() => { if (!map.isStyleLoaded()) fallBack(); }, 9000);
  map.once("idle", () => { mapErr = -1e9; });
  const paints = []; let dayNow = -1;
  map.on("style.load", () => {
    paints.length = 0;
    const P = (id, prop, night, day) => paints.push({ id, prop, night, day });
    for (const l of map.getStyle().layers) {
      try {
        const major = /motorway|trunk|primary|rail/.test(l.id);
        if (l.type === "background") P(l.id, "background-color", "#0b1e55", "#eef2f8");
        else if (l.type === "fill" && /water/.test(l.id)) P(l.id, "fill-color", "#071338", "#c3d5f2");
        else if (l.type === "fill" && /building/.test(l.id)) { if (APP) { P(l.id, "fill-color", "#18307a", "#dfe5ef"); P(l.id, "fill-opacity", 0.55, 0.9); map.setLayerZoomRange(l.id, 14.5, 24); } else map.setLayoutProperty(l.id, "visibility", "none"); }
        else if (l.type === "fill") { P(l.id, "fill-color", "#0d2362", "#e2e8f1"); P(l.id, "fill-opacity", 0.5, 0.7); }
        else if (l.type === "line") { P(l.id, "line-color", /water/.test(l.id) ? "#071338" : "#3a57ad", /water/.test(l.id) ? "#c3d5f2" : "#ffffff"); P(l.id, "line-opacity", major ? 0.3 : APP ? 0.2 : 0.1, major ? 1 : 0.85); }
        else if (l.type === "symbol") { const pl = /place|poi|transit|station/.test(l.id); P(l.id, "text-color", "#b7c7f6", "#4c5a74"); P(l.id, "text-halo-color", "#0b1e55", "#ffffff"); P(l.id, "text-opacity", pl ? 0.7 : APP ? 0.45 : 0.2, pl ? 0.9 : APP ? 0.75 : 0.5); }
      } catch {}
    }
    dayNow = -1; paintDay(dayOf(h));
  });
  function paintDay(k) {
    const q = Math.round(k * 20) / 20;
    if (q === dayNow) return; dayNow = q;
    for (const p of paints) { try { map.setPaintProperty(p.id, p.prop, typeof p.day === "number" ? p.night + (p.day - p.night) * q : mix(p.night, p.day, q)); } catch {} }
    stage.style.background = mix("#0c245e", "#eef2f8", q);
    stage.style.setProperty("--dk", q); stage.classList.toggle("day", q > 0.5);
  }
  const overlay = new MapboxOverlay({ interleaved: false, layers: [] });
  map.addControl(overlay);
  const additive = { depthWriteEnabled: false, blendColorOperation: "add", blendColorSrcFactor: "src-alpha", blendColorDstFactor: "one", blendAlphaSrcFactor: "one", blendAlphaDstFactor: "one" };

  let h = START, playing = !calm, mode = "night", selected = null, last = performance.now(), frameNo = 0;
  let torch = null, torchUntil = 0, hands = false, flying = false, wish = {}, pulseAt = {};
  let OM = null, events = [], live = null, until = "24:00", tween = null;
  let kindF = "all", lastSpread = null, hood = "seongsu", openAlley = null, sheet = null, lateSig = "", evMore = false;
  const F = { alleys: true, events: true, coupons: true, crowd: true }; // 지도에 무엇을 띄울지
  const ptr = { x: 0.5, y: 0.5 };
  const overviewZoom = () => clamp(Math.log2(stage.clientWidth / 760) + 10.75, 9.4, 11.4);

  // ── 오늘 밤 상태: 예시 기준값(BASE) 위에 서버(또는 ?mock=1 이면 이 브라우저)에 모인 값을 더한다
  let opens = { byArea: {}, want: {}, resv: [] };
  const mk = (MOCK && store("gy-mock2")) || { byArea: {}, want: {}, resv: [] };
  const saveMk = () => { if (MOCK) store("gy-mock2", mk); };
  let myKey = MOCK ? mk.myKey || null : (() => { try { return JSON.parse(sessionStorage.getItem("gy-key") || "null"); } catch { return null; } })();
  const saveKey = () => { if (MOCK) { mk.myKey = myKey; saveMk(); } else try { sessionStorage.setItem("gy-key", JSON.stringify(myKey)); } catch {} };
  const today = () => kst();
  const RKEY = MOCK ? "gy-resv-mock2" : "gy-resv2";
  const loadResv = () => { const j = store(RKEY); return j && j.date === today() ? j.list : []; };
  if (MOCK && !store(RKEY)) store(RKEY, { date: today(), list: [{ id: "demo1", area: "ss-ymj7", shop: "성수 곱창", time: "23:00", people: 2 }] });
  let myResv = loadResv();
  const saveResv = () => store(RKEY, { date: today(), list: myResv });
  const wantKey = "gy-want", myWant = new Set(((store(wantKey) || {}).date === today() && store(wantKey).ids) || []);
  const cpnKey = "gy-cpn", myCpn = new Set(((store(cpnKey) || {}).date === today() && store(cpnKey).ids) || []);
  const boardKey = "gy-board", board0 = { seat: "", note: "", sync: true, auto: false };
  let board = { ...board0, ...(store(boardKey) || {}) };
  const favKey = "gy-fav", myFav = new Set(store(favKey) || []); // 찜은 날짜와 상관없이 남긴다
  const KIND_G = { 밥: ["한식", "양식", "중식", "일식"], 술: ["주점", "와인바"], 카페: ["카페", "베이커리"] };
  const kindOk = (k) => kindF === "all" || KIND_G[kindF]?.includes(k);
  const won = (n) => (n >= 10000 ? `${(n / 10000).toFixed(n % 10000 ? 1 : 0)}만` : n % 1000 ? n.toLocaleString() : `${n / 1000}천`) + " 원";
  // 지금 자리: 시간과 좌석 수로 정한 예시(밤 8~10시가 가장 붐빈다)
  const seatNow = (inf, nm) => { const H = nowH(), peak = Math.max(0, 1 - Math.abs(H - 20.5) / 4), k = ((nm.charCodeAt(0) + nm.length * 7) % 10) / 10, v = peak * 0.8 + k * 0.35 - (inf?.seats || 20) / 120;
    return v > 0.75 ? ["거의 찼어요", "hi"] : v > 0.45 ? ["보통이에요", "mid"] : ["자리 여유", "lo"]; };
  const mapLinks = (area, nm) => { const a = ALLEY[area], i = a.shops.findIndex((x) => x[0] === nm), ll = shopLL(a, Math.max(0, i)), inf = a.shops[i]?.[3] || {};
    return { naver: `https://map.naver.com/p/search/${encodeURIComponent(inf.a || `${a.name} ${nm}`)}`, kakao: `https://map.kakao.com/link/to/${encodeURIComponent(nm)},${ll[1].toFixed(6)},${ll[0].toFixed(6)}` }; };
  const ST = {};
  function stOf(id) {
    if (ST[id]) return ST[id];
    const a = ALLEY[id], shops = {};
    for (const [nm, u] of BASE.open[id] || []) shops[nm] = u;
    for (const [nm, u] of Object.entries(opens.byArea?.[id]?.shops || {})) if (!shops[nm] || tnum(u) > tnum(shops[nm])) shops[nm] = u;
    if (myKey && id === OWNER.alley) shops[OWNER.shop] = myKey.until;
    const n = Object.keys(shops).length, latest = Object.values(shops).sort((x, y) => tnum(y) - tnum(x))[0] || null;
    const resv = [...(BASE.resv[id] || []), ...(opens.resv || []).filter((r) => r[0] === id).map((r) => r.slice(1))];
    return (ST[id] = { a, shops, n, ok: n >= Q, latest, want: (BASE.want[id] || 0) + (opens.want?.[id] || 0), resv, teams: resv.length, people: resv.reduce((s, r) => s + r[2], 0) });
  }
  let stSig = "";
  const restate = () => { for (const k in ST) delete ST[k]; stSig = ALLEYS.map((a) => `${stOf(a.id).n}${stOf(a.id).ok ? "!" : ""}`).join(","); };
  const shopOf = (area, nm) => ALLEY[area]?.shops.find((s) => s[0] === nm);
  const isLate = (area, nm, t) => tnum(t) >= tnum(shopOf(area, nm)?.[2] || "21:00");
  // 예약 상태: 영업시간 안이면 바로 확정. 마감 뒤라면 사장님이 그 시간까지 열기로 하면 확정, 저녁 7시까지 정하지 않으면 취소
  function rStat(r) {
    if (!isLate(r.area, r.shop, r.time)) return { k: "ok", late: false };
    const u = stOf(r.area).shops[r.shop];
    if (u && tnum(u) > tnum(r.time)) return { k: "ok", late: true };
    return { k: nowH() >= 19 ? "no" : "wait", late: true };
  }
  const hoodStat = (id) => { const L = ALLEYS.filter((a) => a.hood === id); return { lit: L.filter((a) => stOf(a.id).ok).length, all: L.length }; };

  /** 손전등: 포인터 근처 골목은 저녁의 불빛을 되찾는다. 0~1 */
  function lift(d) {
    if (!torch) return 0;
    const dx = (d.lon - torch.lng) * 88, dy = (d.lat - torch.lat) * 111, r = torch.r;
    const q = 1 - Math.sqrt(dx * dx + dy * dy) / r;
    return q <= 0 ? 0 : q * q * (3 - 2 * q);
  }
  const litOf = (d) => { const base = rateAt(d.sr, h) / d.srMax; const k = lift(d); return k ? base + (1 - base) * k : base; };
  const CRGB = { "여유": [31, 191, 106], "보통": [245, 196, 0], "약간 붐빔": [255, 138, 31], "붐빔": [240, 68, 82] };
  const liveOf = (area) => (live?.areas || []).find((x) => x.area === area);
  const crowd = () => (live?.areas || []).filter((x) => PLACE_LL[x.area] && CRGB[x.congest]).map((x) => ({ ...x, rgb: CRGB[x.congest] }));
  const NEAR = ["성수카페거리", "뚝섬역", "서울숲공원", "건대입구역", "왕십리역"];
  let trend = {};
  const nearData = () => NEAR.filter((a) => a !== OWNER.place).map((a) => liveOf(a)).filter((x) => x && PLACE_LL[x.area]).map((x) => { const d = trend[x.area]?.d; return { ...x, rgb: d == null ? CRGB[x.congest] || [150, 160, 175] : d >= 0.02 ? [49, 130, 246] : d <= -0.02 ? [240, 68, 82] : [150, 160, 175] }; });
  const mapMode = () => (APP === "citizen" ? "city" : APP === "owner" ? "owner" : mode === "late" || mode === "hood" ? "city" : "story");

  function render(now) {
    const pulse = (Math.sin(now / 380) + 1) / 2, pq = Math.round(pulse * 8) / 8;
    const nightBlue = h < 19.5 ? 0.25 : h < 22 ? 0.25 + 0.75 * ((h - 19.5) / 2.5) : 1;
    const nightK = h < 21 ? 0 : h < 21.8 ? (h - 21) / 0.8 : h < 24 ? 1 : Math.max(0.35, 1 - (h - 24) / 2);
    const z = map.getZoom(), far = clamp(1 - (z - 11.6) / 1.6, 0, 1);
    const tk = torch ? `${torch.lng.toFixed(4)},${torch.lat.toFixed(4)}` : "";
    const mm = mapMode(), story = mm === "story", city = mm === "city";
    const day = dayOf(h) > 0.5, blend = day ? { depthWriteEnabled: false } : additive;
    const wished = story && mode === "night" ? D.districts.filter((d) => wish[d.id]) : [];
    const gfar = clamp(1 - (z - 13.6) / 1.4, 0, 1);
    overlay.setProps({ layers: [
      new ScatterplotLayer({ id: day ? "spill-d" : "spill", data: story ? D.districts : [], parameters: blend, getPosition: (d) => [d.lon, d.lat],
        getRadius: (d) => 140 + 1100 * Math.sqrt(d.srMax / D.maxSr), getFillColor: (d) => day ? [242, 145, 10, 34 * far * Math.pow(litOf(d), 1.5)] : [255, 160, 60, 72 * far * Math.pow(litOf(d), 1.5)],
        radiusUnits: "meters", radiusMaxPixels: 46, updateTriggers: { getFillColor: [h, tk, far] } }),
      new ScatterplotLayer({ id: day ? "people-d" : "people", data: story ? D.districts : [], parameters: blend, getPosition: (d) => [d.lon, d.lat],
        getRadius: (d) => 90 + 900 * Math.sqrt(rateAt(d.fr, h) / D.maxFr), getFillColor: (d) => day ? [40, 85, 243, 34 * far * (rateAt(d.fr, h) / d.frMax)] : [120, 165, 255, (14 + 66 * nightBlue) * far * (rateAt(d.fr, h) / d.frMax)],
        radiusUnits: "meters", radiusMaxPixels: 40, updateTriggers: { getRadius: h, getFillColor: [h, far] } }),
      new ScatterplotLayer({ id: "sales", data: story ? D.districts : [], parameters: blend, pickable: true, getPosition: (d) => [d.lon, d.lat],
        getRadius: (d) => 60 + 260 * Math.sqrt(Math.min(1, d.dens / D.maxDens)), radiusUnits: "meters", radiusMinPixels: 1.6, radiusMaxPixels: 16,
        getFillColor: (d) => { const lit = Math.min(1, litOf(d));
          if (selected === d.id) return [255, 255, 255, 250];
          return day ? [235, 120 + 50 * lit, 20 + 30 * lit, 30 + 200 * lit * lit] : [255, 150 + 50 * lit, 50 + 60 * lit * lit, 20 + 235 * lit * lit]; },
        updateTriggers: { getFillColor: [h, tk, selected, day] }, onClick: ({ object }) => object && select(object.id) }),
      new ScatterplotLayer({ id: "gap", data: story && nightK > 0 ? D.gaps : [], parameters: additive, stroked: true, filled: true, getPosition: (d) => [d.lon, d.lat],
        getRadius: (d) => (240 + 520 * Math.sqrt(d.sleepFood / D.gaps[0].sleepFood)) * (0.75 + 0.5 * pulse),
        getFillColor: [255, 70, 100, 30 * nightK], getLineColor: [255, 107, 125, 255 * nightK * (1 - 0.6 * pulse)],
        lineWidthUnits: "pixels", getLineWidth: 2, radiusUnits: "meters", radiusMaxPixels: 54, pickable: true,
        updateTriggers: { getRadius: now, getFillColor: nightK, getLineColor: now }, onClick: ({ object }) => object && select(object.id) }),
      new ScatterplotLayer({ id: "wish", data: wished, parameters: additive, stroked: true, filled: true, getPosition: (d) => [d.lon, d.lat],
        getRadius: (d) => { const fresh = clamp(1 - (now - (pulseAt[d.id] || 0)) / 1600, 0, 1); return (160 + 130 * Math.sqrt(wish[d.id])) * (1 + 1.6 * fresh); },
        getFillColor: [200, 220, 255, 50], getLineColor: [255, 255, 255, 90], lineWidthUnits: "pixels", getLineWidth: 2, radiusUnits: "meters", radiusMinPixels: 5, radiusMaxPixels: 60, updateTriggers: { getRadius: now } }),
      // 서울 골목상권: 오늘 밤 늦게 여는 가게가 많을수록 밝게(예시). 가까이 보면 실제 골목 길이 대신 뜬다
      new ScatterplotLayer({ id: day ? "golmok-d" : "golmok", data: city && F.alleys && gfar > 0 ? D.golmok : [], parameters: blend, getPosition: (x) => x.ll,
        getRadius: (x) => (x.g > 0.88 ? 190 : 50 + 110 * x.g), radiusUnits: "meters", radiusMinPixels: 1.4, radiusMaxPixels: 11,
        getFillColor: (x) => { const lit = x.g > 0.88, a = gfar * (lit ? 170 + 80 * pq : 20 + 120 * x.g * x.g);
          return day ? (lit ? [240, 132, 20, a] : [120, 140, 190, a * 0.8]) : (lit ? [255, 178, 70, a] : [150, 175, 255, a * 0.7]); },
        updateTriggers: { getFillColor: [gfar.toFixed(2), day, pq] } }),
      new ScatterplotLayer({ id: "crowd", data: (APP === "citizen" && F.crowd && z < 14 ? crowd() : APP === "owner" ? nearData() : []), parameters: { depthWriteEnabled: false }, stroked: true, filled: true,
        getPosition: (x) => PLACE_LL[x.area], getRadius: (x) => (APP === "owner" ? 220 + 700 : 200 + 620) * Math.sqrt((x.pMax || 0) / 120000) + 120,
        getFillColor: (x) => [...x.rgb, day ? 46 : 60], getLineColor: (x) => [...x.rgb, 210], lineWidthUnits: "pixels", getLineWidth: 1.5,
        radiusUnits: "meters", radiusMinPixels: 8, radiusMaxPixels: 60, updateTriggers: { getFillColor: day } }),
      new ScatterplotLayer({ id: "events", data: city && F.events && z < ALLEY_Z ? events : [], parameters: { depthWriteEnabled: false }, stroked: true, getPosition: (e) => e.ll,
        getRadius: 90, radiusUnits: "meters", radiusMinPixels: 3, radiusMaxPixels: 6, getFillColor: [144, 175, 255, 235], getLineColor: [255, 255, 255, 220], lineWidthUnits: "pixels", getLineWidth: 1 }),
      // 골목 길: 오늘 밤 여는 골목(5곳 이상)은 주황으로 빛나고, 열기로 한 가게가 있는 골목은 파랑
      new PathLayer({ id: "alley-mine", data: APP === "owner" && !stOf(OWNER.alley).ok ? [ALLEY[OWNER.alley]] : [], parameters: { ...additive, depthCompare: "always" }, getPath: (a) => a.path, getColor: [80, 140, 255, 70],
        widthUnits: "meters", getWidth: 40, widthMinPixels: 10, capRounded: true, jointRounded: true }),
      new PathLayer({ id: "alley-glow", data: (APP || city) && F.alleys ? ALLEYS.filter((a) => stOf(a.id).ok) : [], parameters: { ...additive, depthCompare: "always" }, getPath: (a) => a.path, getColor: [255, 170, 70, 80 + 60 * pq],
        widthUnits: "meters", getWidth: 34, widthMinPixels: 8, capRounded: true, jointRounded: true, updateTriggers: { getColor: pq } }),
      new PathLayer({ id: "alley", data: (APP || city) && F.alleys ? ALLEYS : [], parameters: { depthWriteEnabled: false, depthCompare: "always" }, getPath: (a) => a.path,
        getColor: (a) => { const s = stOf(a.id); return s.ok ? [255, 190, 90, 255] : s.n >= 3 ? [70, 130, 255, 250] : s.n ? [120, 165, 255, 230] : [170, 185, 215, 200]; },
        widthUnits: "meters", getWidth: (a) => (APP === "owner" && a.id === OWNER.alley ? 16 : 10), widthMinPixels: 2.5, capRounded: true, jointRounded: true,
        pickable: APP === "citizen", onClick: ({ object }) => object && pickAlley(object.id), updateTriggers: { getColor: stSig } }),
      new ScatterplotLayer({ id: "open", data: city && F.alleys && z < 14.2 ? ALLEYS.filter((a) => stOf(a.id).ok) : [], parameters: additive, stroked: true, filled: true, getPosition: (a) => a.mid,
        getRadius: 170 * (1 + 0.35 * pulse), getFillColor: [255, 190, 90, 60], getLineColor: [255, 214, 140, 255 * (1 - 0.5 * pulse)],
        lineWidthUnits: "pixels", getLineWidth: 2, radiusUnits: "meters", radiusMinPixels: 8, radiusMaxPixels: 40, updateTriggers: { getRadius: pq, getLineColor: pq } }),
    ] });
  }

  function setRoll(el, text) { if (el.textContent === text) return; el.textContent = text; if (!calm) { el.classList.remove("turn"); void el.offsetWidth; el.classList.add("turn"); } }
  function hud() {
    const hh = h % 24;
    $("clockTime").textContent = `${String(Math.floor(hh)).padStart(2, "0")}:${String(APP ? Math.floor((hh % 1) * 60 + 1e-6) : Math.floor((hh % 1) * 6) * 10).padStart(2, "0")}`;
    setRoll($("clockWord"), wordOf(h));
    $("clockBand").textContent = APP ? (shifted() ? "시연 시각" : "지금") : `${BAND_LABEL[bandOf(h)]} 집계`;
    const sr = D.summary.salesShare.map((v, i) => v / HOURS[i]), fr = D.summary.flowShare.map((v, i) => v / HOURS[i]);
    const p = rateAt(fr, h) / fr[EVE], s = rateAt(sr, h) / sr[EVE];
    $("mPeople").textContent = `${Math.round(p * 100)}%`; $("mSales").textContent = `${Math.round(s * 100)}%`;
    $("barPeople").style.width = `${Math.min(100, p * 100)}%`; $("mPeople").closest(".meters")?.classList.toggle("dawn", !APP && hh >= 1 && hh < 6); $("barSales").style.width = `${Math.min(100, s * 100)}%`;
    const c = mapMode() === "city" ? cityCaption() : captionFor(h, D.summary);
    if ($("caption").dataset.c !== c) { $("caption").dataset.c = c; $("caption").innerHTML = c; }
    const dk = dayOf(h); paintDay(dk);
    const t = (h - T0) / (T1 - T0), sky = $("sky"), arcTop = phone() ? 10 : 16, arcH = phone() ? 54 : 84;
    const yv = (1 - t) * (1 - t) * 28 + 2 * (1 - t) * t * -18 + t * t * 28;
    $("moon").style.left = `${4 + 92 * t}%`; $("moon").style.top = `${arcTop + (yv / 30) * arcH}px`;
    sky.style.setProperty("--night", clamp((h - 18) / 3, 0, 1).toFixed(2)); sky.style.setProperty("--day", dk.toFixed(2));
    $("scrub").value = h;
  }
  const lit = () => D.golmok.filter((x) => x.g > 0.88).length;
  const cityCaption = () => mode === "hood"
    ? `성수 골목 ${hoodStat("seongsu").all}곳 가운데 <em>${hoodStat("seongsu").lit}곳</em>이 오늘 밤 늦게까지 열어요.<small>주황 길은 5곳 이상이 함께 여는 골목</small>`
    : `서울 골목상권 ${D.golmok.length.toLocaleString()}곳 가운데 <em>${lit()}곳</em>이 오늘 밤 늦게까지 열어요.<small>밝을수록 늦게 여는 가게가 많은 골목(예시)</small>`;

  function select(id) {
    selected = id;
    const card = $("card");
    stage.classList.toggle("has-card", !!id);
    if (!id) { card.hidden = true; return; }
    card.innerHTML = cardHTML(D.byId.get(id), D.summary, wish[id]);
    card.hidden = false;
    card.querySelector(".close").onclick = () => select(null);
    card.querySelector("[data-wish]").onclick = (e) => vote(id, e.currentTarget);
    if (mode === "night") setPlaying(false);
  }
  function setPlaying(v) { playing = v; $("play").textContent = playing ? "멈춤" : "재생"; }
  function fly(opts) { flying = true; hands = false; map.flyTo({ duration: calm ? 0 : 1600, ...opts }); map.once("moveend", () => { flying = false; }); }
  const fitAlley = (a, pad) => { const xs = a.path.map((p) => p[0]), ys = a.path.map((p) => p[1]); const cam = map.cameraForBounds([[Math.min(...xs), Math.min(...ys)], [Math.max(...xs), Math.max(...ys)]], { padding: pad || (innerWidth >= 960 ? 140 : 56), bearing: 0 }); return cam ? { center: cam.center, zoom: innerWidth >= 960 ? clamp(cam.zoom + 0.3, SHOP_Z + 0.4, 17) : clamp(cam.zoom, SHOP_Z + 0.1, 16.6) } : { center: a.mid, zoom: 16 }; };
  const toHood = (id) => { const H = HOODS.find((x) => x.id === id); if (H) fly({ center: H.ll, zoom: innerWidth < 960 ? 14.3 : 14.8, pitch: 40, bearing: 0 }); };
  function pickAlley(id) { const a = ALLEY[id]; hood = a.hood; openAlley = id; drawLate(); fly({ ...fitAlley(a), pitch: 38, bearing: 0 }); if (APP === "citizen" && innerWidth < 960) setTimeout(() => document.querySelector(`[data-alley="${id}"]`)?.scrollIntoView({ behavior: calm ? "auto" : "smooth", block: "start" }), 300); }

  // 여기도 열어 주세요(소개 지도의 상권)
  async function refreshWish() { try { const j = await getJSON(`${api()}/api/wish`, 5000); const now = performance.now(); for (const k in j.wish) if (j.wish[k] !== wish[k]) pulseAt[k] = now; wish = j.wish; } catch {} }
  async function vote(id, btn) {
    btn.disabled = true;
    try {
      const r = await fetch(`${api()}/api/wish`, { method: "POST", headers: HDR, body: JSON.stringify({ id }), signal: AbortSignal.timeout(6000) });
      const j = await r.json(); if (!r.ok) throw new Error(j.error);
      wish[id] = j.count; pulseAt[id] = performance.now();
      btn.textContent = `고마워요 · ${j.count}표`; btn.classList.add("pop");
    } catch { btn.textContent = "지금은 보낼 수 없어요"; }
    setTimeout(() => { btn.disabled = false; }, 1500);
  }

  // 서버의 오늘 상태. 응답이 늦게 와도 더 최근 요청의 결과를 덮어쓰지 않게 번호를 붙인다
  let reqNo = 0, offline = false;
  async function refreshOpens() {
    myResv = loadResv();
    if (MOCK) { const st = store("gy-mock2"); if (st) { Object.assign(mk, st); myKey = mk.myKey || null; } return setOpens(mk); }
    const no = ++reqNo;
    try { const j = await getJSON(`${api()}/api/open`, 5000); if (no === reqNo) { offline = false; setOpens(j); } }
    catch { if (no === reqNo && !offline) { offline = true; drawLate(); } }
  }
  let ownerSig = "";
  function setOpens(j) {
    opens = { byArea: j?.byArea || {}, want: j?.want || {}, resv: j?.resv || [] };
    const was = stOf(OWNER.alley).ok; restate();
    drawLate(); drawPins();
    const s = stOf(OWNER.alley), sig = JSON.stringify([s.n, s.teams, myKey]);
    if (APP === "owner" && sig !== ownerSig && !document.querySelector("#ownerBody button:disabled")) { ownerSig = sig; drawOwner(); }
    if (APP === "owner" && s.ok && !was && myKey) toast(`${s.n}곳이 열어요. ${ALLEY[OWNER.alley].name}이 지도에 켜졌어요`);
  }
  const qbar = (n) => `<span class="qbar"><i style="width:${Math.min(100, (n / Q) * 100).toFixed(0)}%"></i></span>`;
  const toast = (msg) => { document.querySelectorAll(".toast").forEach((o) => o.remove()); const t = document.createElement("div"); t.className = "toast"; t.textContent = msg; document.body.appendChild(t); setTimeout(() => t.classList.add("in"), 10); setTimeout(() => { t.classList.remove("in"); setTimeout(() => t.remove(), 300); }, 2400); };
  const evName = (e) => e.title.replace(/^\[[^\]]+\]\s*/, "").replace(/\s*\[[^\]]*\]\s*$/, "").slice(0, 22);
  const evEnd = (e) => (e.end ? `${e.end}${e.guess ? "쯤" : ""} 끝` : "");
  // 행사에서 가까운 골목: 여는 골목을 먼저
  const alleyNear = (ll) => ALLEYS.map((a) => ({ a, km: Math.hypot((a.mid[0] - ll[0]) * 88.2, (a.mid[1] - ll[1]) * 111), ok: stOf(a.id).ok })).sort((x, y) => (y.ok - x.ok) || x.km - y.km).find((x) => x.km < 3);

  // 오늘의 쿠폰(예시). 늦은 예약 할인은 예약하면 저절로 붙는다
  function coupons() {
    const litA = ALLEYS.filter((a) => a.hood === hood && stOf(a.id).ok)[0] || ALLEYS.find((a) => stOf(a.id).ok);
    return [
      { id: "late", tag: "늦은 예약", t: `마감 뒤 예약 ${COUPON}% 할인`, s: "평소 문 닫는 시간 뒤로 예약하면", c: "b" },
      litA && { id: `open-${litA.id}`, tag: "골목 개장", t: "생맥주 한 잔", s: `${litA.name} · 오늘 밤 여는 골목`, c: "a", area: litA.id },
      { id: "ticket", tag: "공연 티켓", t: `티켓 보여 주면 ${COUPON}%`, s: "공연 본 날, 여는 골목에서", c: "p" },
      { id: "first", tag: "첫 방문", t: "디저트 한 접시", s: "골목예보로 처음 예약하면", c: "g" },
    ].filter(Boolean);
  }

  // ── 시민 앱
  // 오늘 밤 놀기 좋은 곳: 골목이 켜졌는지·몇 시까지·지금 사람(서울시 실시간)·근처 공연이 끝나는 시각으로 고른다. 동네마다 한 곳
  function picks() {
    const H0 = nowH(), out = [];
    for (const a of ALLEYS) {
      const s = stOf(a.id); if (s.n < 3) continue;
      const Hd = HOODS.find((h) => h.id === a.hood), x = liveOf(Hd?.place), cg = x?.congest;
      const ev = events.filter((e) => e.end && e.ll && Math.hypot((e.ll[0] - a.mid[0]) * 88.2, (e.ll[1] - a.mid[1]) * 111) < 1.6 && tnum(e.end) >= Math.max(H0, 18)).sort((p, q) => tnum(p.end) - tnum(q.end))[0];
      const late = s.ok ? tnum(s.latest) : 0;
      const score = (s.ok ? 3 : 0) + Math.max(0, late - 22) * 0.7 + ({ "보통": 1.2, "약간 붐빔": 1, "여유": 0.6, "붐빔": -0.6 }[cg] || 0) + (ev ? 1.3 : 0) + Math.min(1.5, s.want / 25) + s.teams * 0.15;
      const theme = ev ? "공연 끝나고" : late >= 25 ? "늦게까지" : cg === "여유" || cg === "보통" ? "덜 붐벼요" : s.ok ? "골목이 켜졌어요" : "곧 켜져요";
      const why = [s.ok ? `${hm(s.latest)}까지 ${s.n}곳` : `${s.n}/${Q}곳 열기로`, cg && `지금 사람 ${cg}`, ev && `${evName(ev).slice(0, 14)} ${evEnd(ev)}`, s.ok && F.coupons && "쿠폰"].filter(Boolean);
      out.push({ a, s, score, theme, why, hood: a.hood });
    }
    out.sort((p, q) => q.score - p.score);
    const seen = new Set(); return out.filter((p) => !seen.has(p.hood) && seen.add(p.hood)).slice(0, 4);
  }
  function drawLate() {
    const el = $("lateBody"); if (!el || APP !== "citizen") return;
    const sig = JSON.stringify([stSig, opens.want, opens.resv.length, myResv, hood, openAlley, offline, events.length, evMore, kindF, [...myFav], (live?.areas || []).length, [...myWant], [...myCpn], Math.floor(nowH() >= 19)]);
    if (sig === lateSig) return; lateSig = sig;
    const H = HOODS.find((x) => x.id === hood);
    const list = ALLEYS.filter((a) => a.hood === hood).map((a) => ({ a, s: stOf(a.id) })).sort((x, y) => (y.s.ok - x.s.ok) || (y.s.n - x.s.n));
    const others = (live?.areas || []).filter((x) => PLACE_LL[x.area] && CCLS[x.congest]).sort((a, b) => CRANK[a.congest] - CRANK[b.congest]);
    const evs = events.filter((e) => e.hood === hood && e.end).sort((a, b) => tnum(a.end) - tnum(b.end)).slice(0, 3);
    const evRest = events.filter((e) => !evs.includes(e)).sort((a, b) => (b.end ? tnum(b.end) : 0) - (a.end ? tnum(a.end) : 0));
    const evRow = (e) => `<button type="button" data-ev="${events.indexOf(e)}"><b>${e.end ? evEnd(e) : "오늘"}</b><span>${evName(e)}</span><small>${[e.gu, e.place.slice(0, 16)].filter(Boolean).join(" · ")}</small></button>`;
    const ticket = (r) => { const st = rStat(r), S = { ok: ["확정", "ok"], wait: ["확인 중", "wait"], no: ["취소", "no"] }[st.k];
      return `<div class="ticket ${S[1]}"><div class="tk-top"><span class="tk-tag">${S[0]}</span><div><b>${r.shop}</b><small>오늘 ${hm(r.time)} · ${r.people}명</small></div>${st.late ? `<em>${COUPON}%</em>` : ""}</div>
        ${(() => { const bm = r.area === OWNER.alley && r.shop === OWNER.shop && st.k !== "no" && (store(boardKey) || {}).msg; return bm ? `<p class="tk-msg"><b>사장님</b>${bm.t}<small>${bm.at}</small></p>` : ""; })()}
        <p>${st.k === "ok" ? (st.late ? "평소보다 늦게 여는 날이라 10% 할인돼요. 가게에서 이 화면을 보여 주세요." : "가게에서 이 화면을 보여 주세요.") : st.k === "wait" ? "사장님이 열기로 하면 바로 확정돼요. 저녁 7시까지 정해지지 않으면 취소돼요." : "오늘은 늦게 열지 않기로 했어요."}</p>
        <div class="tk-row">${st.k === "no" ? `<button type="button" class="tk-go" data-nearok="${r.area}">근처 여는 골목 보기</button>` : `<button type="button" class="tk-go" data-way="${r.area}|${r.shop}">길찾기</button><button type="button" class="tk-go2" data-shop="${r.area}|${r.shop}">가게 정보</button>`}<button type="button" class="tk-x" data-unresv="${r.id}">예약 취소</button></div></div>`; };
    const cps = coupons();
    const mine = cps.filter((c) => myCpn.has(c.id));
    const favs = [...myFav].map((k) => { const [ar, nm] = k.split("|"), a = ALLEY[ar], sh = a?.shops.find((x) => x[0] === nm); return sh && { a, sh, u: stOf(ar).shops[nm] }; }).filter(Boolean);
    const pk = picks();
    el.innerHTML = `
      ${pk.length ? `<h4 class="t-sub">오늘 밤 놀기 좋은 곳<small>지금 사람·여는 시간·공연으로 골랐어요</small></h4>
      <div class="picks">${pk.map((p, i) => `<button type="button" class="pick ${p.s.ok ? "ok" : ""}" data-pick="${p.a.id}"><span class="pk-th">${i === 0 ? "추천 " : ""}${p.theme}</span><b>${p.a.hoodLabel} ${p.a.name}</b><span class="pk-why">${p.why.map((w) => `<i>${w}</i>`).join("")}</span></button>`).join("")}</div>` : ""}
      ${myResv.length || mine.length ? `<h4 class="t-sub">내 예약과 쿠폰</h4>${myResv.map(ticket).join("")}${mine.length ? `<div class="cbox">${mine.map((c) => `<div class="cpn-mini ${c.c}"><span>${c.tag}</span><b>${c.t}</b></div>`).join("")}</div>` : ""}` : ""}
      ${favs.length ? `<h4 class="t-sub">찜한 가게<small>${favs.length}곳</small></h4><div class="favs">${favs.map(({ a, sh, u }) => `<button type="button" data-shop="${a.id}|${sh[0]}"><b>${sh[0]}</b><small>${a.hoodLabel} · ${u ? `<i class="y">${hm(u)}까지</i>` : `${hm(sh[2])} 마감`}</small></button>`).join("")}</div>` : ""}
      <h4 class="t-sub">오늘의 쿠폰</h4>
      <div class="cpns">${cps.map((c) => `<div class="cpn ${c.c}"><i class="cp-line"></i><span class="cp-tag">${c.tag}</span><b>${c.t}</b><small>${c.s}</small><button type="button" data-cpn="${c.id}" ${myCpn.has(c.id) ? "disabled" : ""}>${myCpn.has(c.id) ? "받았어요" : "받기"}</button></div>`).join("")}</div>
      <h4 class="t-sub">오늘 밤 여는 골목</h4>
      <div class="hoods">${HOODS.map((x) => { const hs = hoodStat(x.id); return `<button type="button" data-hood="${x.id}" class="${x.id === hood ? "on" : ""}"><b>${x.label}</b><small>${hs.lit ? `${hs.lit}곳 열어요` : `골목 ${hs.all}곳`}</small></button>`; }).join("")}</div>
      <div class="kinds">${[["all", "전체"], ["밥", "밥"], ["술", "술"], ["카페", "카페·빵"]].map(([v, l]) => `<button type="button" data-kind="${v}" class="${kindF === v ? "on" : ""}">${l}</button>`).join("")}</div>
      <div class="alleys">${list.map(({ a, s }) => { const on = openAlley === a.id, wanted = myWant.has(a.id);
        return `<section class="alley ${s.ok ? "ok" : ""} ${on ? "on" : ""}" data-alley="${a.id}">
          <button type="button" class="al-head" data-al="${a.id}"><span class="al-t"><b>${a.name}</b><small>${s.ok ? `<i class="pill on">${hm(s.latest)}까지</i>${s.n}곳이 함께 열어요` : s.n ? `<i class="pill">${s.n}/${Q}곳</i>열기로 한 가게 ${s.n}곳` : `<i class="pill">0/${Q}곳</i>아직 정하는 중`}</small><small class="al-d">가고 싶어요 ${s.want + (wanted && MOCK ? 0 : 0)} · 예약 ${s.teams}팀</small></span><span class="al-go">${on ? "접기" : "가게 보기"}</span></button>
          ${on ? `<ul class="shops">${a.shops.filter((x) => kindOk(x[1])).map(([nm, kind, close, inf]) => { const u = s.shops[nm], booked = myResv.some((r) => r.shop === nm && r.area === a.id);
            return `<li><button type="button" class="sh-open" data-shop="${a.id}|${nm}"><span class="sh-av k-${KIND_G.술.includes(kind) ? "s" : KIND_G.카페.includes(kind) ? "c" : "b"}">${nm[0]}</span><span class="sh-t"><b>${nm}${myFav.has(`${a.id}|${nm}`) ? `<i class="fav-on" aria-label="찜"></i>` : ""}</b><small>${inf ? `<i class="star">★ ${inf.r}</i> · ` : ""}${u ? `<i class="y">${hm(u)}까지 열어요</i>` : `${hm(close)} 마감`}</small>${inf?.m ? `<small class="sh-menu">${inf.m[0][0]} ${won(inf.m[0][1])}${inf.m[1] ? ` · ${inf.m[1][0]}` : ""}</small>` : ""}</span></button>${booked ? `<span class="sh-done">예약됨</span>` : `<button type="button" class="sh-btn" data-resv="${a.id}|${nm}">예약</button>`}</li>`; }).join("") || `<li class="sh-none">이 골목엔 고른 종류의 가게가 없어요</li>`}</ul>
            <div class="al-act"><button type="button" class="want ${wanted ? "on" : ""}" data-want="${a.id}" ${wanted ? "disabled" : ""}>${wanted ? "가고 싶어요 보냈어요" : "이 골목 가고 싶어요"}</button><p>${s.ok ? "오늘 밤 여는 골목이에요. 마감 뒤 예약은 10% 할인돼요." : `가고 싶어요와 예약이 사장님께 전해져요. ${Q - s.n}곳 더 열면 골목이 지도에 켜져요.`}</p></div>` : ""}
        </section>`; }).join("")}</div>
      ${evs.length ? `<div class="evline"><h5>공연 끝나고 가기 좋아요 <i class="cp-mini">티켓 ${COUPON}%</i></h5>${evs.map(evRow).join("")}</div>` : ""}
      ${evRest.length ? `<h4 class="t-sub">오늘 밤 서울 공연·행사<small>${events.length}개</small></h4><div class="evline all">${evRest.slice(0, evMore ? 80 : 5).map(evRow).join("")}${evRest.length > 5 ? `<button type="button" class="ev-more" data-evmore>${evMore ? "접기" : `${evRest.length - 5}개 더 보기`}</button>` : ""}</div>` : ""}
      <h4 class="t-sub">지금 붐비는 곳</h4>
      <div class="crowd">${others.map((x) => `<button type="button" data-place="${x.area}">${dot(x.congest)}${x.area.replace(/ 관광특구| 신경제 중심지|거리$/g, "")}</button>`).join("")}</div>
      <p class="t-legend">${dot("여유")}여유 ${dot("보통")}보통 ${dot("약간 붐빔")}약간 붐빔 ${dot("붐빔")}붐빔</p>
      ${offline ? `<p class="t-fine">연결이 잠시 끊겼어요. 다시 연결되면 반영돼요.</p>` : ""}`;
    el.querySelectorAll("[data-hood]").forEach((b) => { b.onclick = () => { hood = b.dataset.hood; openAlley = null; drawLate(); toHood(hood); }; });
    el.querySelectorAll("[data-al]").forEach((b) => { b.onclick = () => { const id = b.dataset.al; if (openAlley === id) { openAlley = null; drawLate(); return; } pickAlley(id); }; });
    el.querySelectorAll("[data-place]").forEach((b) => { b.onclick = () => fly({ center: PLACE_LL[b.dataset.place], zoom: 13.6, pitch: 45 }); });
    el.querySelectorAll("[data-resv]").forEach((b) => { b.onclick = () => { const [ar, nm] = b.dataset.resv.split("|"); openSheet(ar, nm); }; });
    el.querySelectorAll("[data-shop]").forEach((b) => { b.onclick = () => { const [ar, nm] = b.dataset.shop.split("|"); shopInfo(ar, nm); }; });
    el.querySelectorAll("[data-pick]").forEach((b) => { b.onclick = () => pickAlley(b.dataset.pick); });
    el.querySelectorAll("[data-kind]").forEach((b) => { b.onclick = () => { kindF = b.dataset.kind; lateSig = ""; drawLate(); pinSig = ""; drawPins(); }; });
    el.querySelectorAll("[data-way]").forEach((b) => { b.onclick = () => { const [ar, nm] = b.dataset.way.split("|"); window.open(mapLinks(ar, nm).kakao, "_blank", "noopener"); }; });
    el.querySelectorAll("[data-unresv]").forEach((b) => { b.onclick = () => cancelResv(b.dataset.unresv); });
    el.querySelectorAll("[data-nearok]").forEach((b) => { b.onclick = () => { const a0 = ALLEY[b.dataset.nearok], n = alleyNear(a0.mid); if (n) pickAlley(n.a.id); }; });
    el.querySelectorAll("[data-want]").forEach((b) => { b.onclick = () => want(b.dataset.want); });
    el.querySelectorAll("[data-cpn]").forEach((b) => { b.onclick = () => { myCpn.add(b.dataset.cpn); store(cpnKey, { date: today(), ids: [...myCpn] }); toast("쿠폰함에 넣었어요"); drawLate(); }; });
    el.querySelectorAll("[data-ev]").forEach((b) => { b.onclick = () => openEvent(events[+b.dataset.ev]); });
    el.querySelector("[data-evmore]")?.addEventListener("click", () => { evMore = !evMore; lateSig = ""; drawLate(); });
  }
  async function want(id) {
    if (myWant.has(id)) return;
    if (MOCK) { mk.want[id] = (mk.want[id] || 0) + 1; saveMk(); setOpens(mk); }
    else try { const r = await fetch(`${api()}/api/want`, { method: "POST", headers: HDR, body: JSON.stringify({ area: id }), signal: AbortSignal.timeout(6000) }); if (!r.ok) throw 0; setOpens(await r.json()); }
    catch { toast("보내지 못했어요. 잠시 뒤 다시 눌러 주세요"); return; }
    myWant.add(id); store(wantKey, { date: today(), ids: [...myWant] });
    lateSig = ""; drawLate(); toast(`${ALLEY[id].name} 사장님들께 전했어요`);
  }
  async function cancelResv(id) {
    const r = myResv.find((x) => x.id === id);
    if (MOCK) { mk.resv = mk.resv.filter((x) => x[4] !== id); saveMk(); setOpens(mk); }
    else if (r?.sid) try { const q = await fetch(`${api()}/api/resv`, { method: "POST", headers: HDR, body: JSON.stringify({ cancel: r.sid }), signal: AbortSignal.timeout(6000) }); if (!q.ok) throw 0; setOpens(await q.json()); }
    catch { toast("취소하지 못했어요. 잠시 뒤 다시 눌러 주세요"); return; }
    myResv = myResv.filter((x) => x.id !== id); saveResv();
    lateSig = ""; drawLate(); toast("예약을 취소했어요");
  }
  // 지도 위 검색: 가게 이름, 대표 메뉴, 업종, 골목·동네 이름
  function initSearch() {
    if (APP !== "citizen" || $("mSearch")) return;
    const box = document.createElement("div"); box.className = "msearch"; box.id = "mSearch";
    box.innerHTML = `<input id="mSearchIn" type="search" placeholder="가게·메뉴·골목 검색" autocomplete="off" enterkeyhint="search" aria-label="가게, 메뉴, 골목 검색"><div class="ms-res" id="mSearchRes" role="listbox" hidden></div>`;
    stage.appendChild(box);
    const inp = box.querySelector("input"), res = box.querySelector(".ms-res");
    const norm = (t) => String(t || "").replace(/\s+/g, "").toLowerCase();
    const find = (q) => {
      const Q0 = norm(q); if (!Q0) return [];
      const out = [];
      for (const H of HOODS) if (norm(H.label).includes(Q0)) out.push({ k: 0, type: "hood", H });
      for (const a of ALLEYS) {
        if (norm(a.name).includes(Q0)) out.push({ k: 1, type: "alley", a });
        for (const sh of a.shops) { const [nm, kind, , inf = {}] = sh, mm = (inf.m || []).find((m) => norm(m[0]).includes(Q0));
          const k = norm(nm).startsWith(Q0) ? 0.5 : norm(nm).includes(Q0) ? 1.5 : mm ? 2 : norm(kind).includes(Q0) || (inf.t || []).some((t) => norm(t).includes(Q0)) ? 3 : norm(a.hoodLabel).includes(Q0) ? 4 : 9;
          if (k < 9) out.push({ k: k - (stOf(a.id).shops[nm] ? 0.3 : 0), type: "shop", a, sh, mm }); }
      }
      return out.sort((x, y) => x.k - y.k).slice(0, 8);
    };
    let hits = [];
    const go = (h) => { res.hidden = true; inp.blur(); if (!h) return;
      if (h.type === "hood") { hood = h.H.id; openAlley = null; lateSig = ""; drawLate(); toHood(h.H.id); }
      else if (h.type === "alley") pickAlley(h.a.id);
      else { pickAlley(h.a.id); setTimeout(() => shopInfo(h.a.id, h.sh[0]), 650); } };
    const paint = () => { hits = find(inp.value);
      res.innerHTML = hits.length ? hits.map((h, i) => h.type === "shop" ? (() => { const [nm, , close, inf = {}] = h.sh, u = stOf(h.a.id).shops[nm];
          return `<button type="button" data-i="${i}"><b>${nm}</b><small>${h.a.hoodLabel} ${h.a.name} · ${u ? `<i class="y">${hm(u)}까지</i>` : `${hm(close)} 마감`}</small>${h.mm ? `<small class="mm">${h.mm[0]} ${won(h.mm[1])}</small>` : inf.r ? `<small class="mm">★ ${inf.r} · ${inf.p}</small>` : ""}</button>`; })()
        : h.type === "alley" ? `<button type="button" data-i="${i}"><b>${h.a.name}</b><small>골목 · ${h.a.hoodLabel} · 가게 ${h.a.shops.length}곳</small></button>`
        : `<button type="button" data-i="${i}"><b>${h.H.label}</b><small>동네 · 골목 ${ALLEYS.filter((a) => a.hood === h.H.id).length}곳</small></button>`).join("")
        : inp.value.trim() ? `<p>‘${inp.value.trim().replace(/[<>&"]/g, "")}’에 맞는 가게가 없어요. 메뉴 이름(국밥, 와인, 소금빵)으로도 찾을 수 있어요.</p>` : "";
      res.hidden = !inp.value.trim();
      res.querySelectorAll("[data-i]").forEach((b) => { b.onclick = () => go(hits[+b.dataset.i]); }); };
    inp.addEventListener("input", paint);
    inp.addEventListener("focus", paint);
    inp.addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); go(hits[0]); } if (e.key === "Escape") { res.hidden = true; inp.blur(); } });
    document.addEventListener("pointerdown", (e) => { if (!box.contains(e.target)) res.hidden = true; });
  }
  function shopInfo(area, nm) {
    const a = ALLEY[area], S = shopOf(area, nm); if (!a || !S) return;
    sheet?.remove();
    const [, kind, close, inf = {}] = S, s0 = stOf(area), u = s0.shops[nm], decided = nowH() >= 19, key = `${area}|${nm}`, L = mapLinks(area, nm), seat = seatNow(inf, nm);
    const more = u ? Math.round(tnum(u) - tnum(close)) : 0, booked = myResv.find((r) => r.area === area && r.shop === nm), shut = nowH() >= 12 && nowH() >= tnum(u || close) - 0.25;
    if (area === OWNER.alley && nm === OWNER.shop) { board = { ...board0, ...(store(boardKey) || {}) }; const SB = { lo: "자리 여유", mid: "보통이에요", hi: "거의 찼어요", wait: "웨이팅 있어요" };
      if (board.seat) { seat[0] = SB[board.seat]; seat[1] = board.seat === "wait" ? "hi" : board.seat; } if (board.note) inf.d = board.note; }
    if (shut) { seat[0] = "영업 끝"; seat[1] = "off"; }
    const facts = [inf.pk && "주차 가능", inf.pet && "반려동물 함께", inf.kids && "아이 의자", ...(inf.t || [])].filter(Boolean);
    sheet = document.createElement("div"); sheet.className = "sheet-wrap";
    // 우리 것(오늘 늦게 여는지·예약·할인·사장님 한마디)만 직접 보여 주고, 메뉴·리뷰·주소 같은 가게 정보는 네이버 지도·카카오맵에 연결한다
    sheet.innerHTML = `<div class="sheet shop" role="dialog" aria-label="${nm}">
      <div class="sh-grab"></div>
      <div class="sp-head"><span class="sp-av">${nm[0]}</span><div><h3>${nm}</h3><p class="sh-sub">${kind} · ${a.hoodLabel} ${a.name}</p></div>
        <button type="button" class="sp-fav ${myFav.has(key) ? "on" : ""}" id="spFav" aria-label="찜하기" aria-pressed="${myFav.has(key)}"></button></div>
      <div class="sh-info">
        <div><span>오늘 영업</span><b>${hm(u || close)}${u ? "까지" : " 마감"}</b><small>${u ? (more > 0 ? `평소보다 ${more}시간 더` : "늦게까지") : decided ? "오늘은 평소대로" : "늦게 열지 정하는 중"}</small></div>
        <div><span>지금 자리</span><b class="seat ${seat[1]}">${seat[0]}</b><small>${shut ? "내일 다시 만나요" : inf.w ? `대기 ${inf.w}분쯤` : "사장님이 알려 줘요"}</small></div>
        <div><span>마감 뒤 예약</span><b class="b">${COUPON}% 할인</b><small>${hm(close)} 이후</small></div>
      </div>
      ${inf.d ? `<p class="sp-desc"><b>사장님 한마디</b>${inf.d}${u ? `. 오늘은 ${hm(u)}까지 열어요` : ""}</p>` : ""}
      <div class="sp-linked">
        <div class="spl-head"><b>가게 정보</b><span class="spl-src"><i class="nv">N</i>네이버 지도 연동</span></div>
        ${inf.r ? `<p class="sp-rate"><i class="star">★ ${inf.r}</i> 방문자 리뷰 ${inf.n.toLocaleString()} · ${inf.p}</p>` : ""}
        ${inf.m ? `<ul class="sp-menu">${inf.m.map(([m, w]) => `<li><span>${m}</span><b>${won(w)}</b></li>`).join("")}</ul>` : ""}
        ${facts.length ? `<div class="sp-tags">${facts.map((t) => `<span>${t}</span>`).join("")}</div>` : ""}
        ${inf.a ? `<button type="button" class="sp-addr" id="spAddr"><span>${inf.a}${inf.f ? ` · ${inf.f}` : ""}</span><small>복사</small></button>` : ""}
        <a class="spl-more" href="${L.naver}" target="_blank" rel="noopener">메뉴·리뷰·사진은 네이버 지도에서 보기</a>
      </div>
      <div class="sp-acts">
        <a class="sp-act nv" href="${L.naver}" target="_blank" rel="noopener"><i>N</i>네이버 지도</a>
        <a class="sp-act kk" href="${L.kakao}" target="_blank" rel="noopener"><i>K</i>카카오 길찾기</a>
        <button type="button" class="sp-act sh" id="spShare"><i>↗</i>공유</button>
      </div>
      ${booked ? `<button type="button" class="cta2 on" disabled>오늘 ${hm(booked.time)} ${booked.people}명 예약돼 있어요</button>` : shut ? `<button type="button" class="cta" disabled>오늘은 영업이 끝났어요</button>` : `<button type="button" class="cta" id="spResv">${u || !decided ? `예약하기 · 마감 뒤 ${COUPON}% 할인` : "예약하기"}</button>`}
      <button type="button" class="cta2" id="sheetX">닫기</button></div>`;
    const close_ = () => { sheet?.remove(); sheet = null; };
    sheet.querySelector("#sheetX").onclick = close_;
    sheet.onclick = (e) => { if (e.target === sheet) close_(); };
    sheet.querySelector("#spResv")?.addEventListener("click", () => openSheet(area, nm));
    sheet.querySelector("#spFav").onclick = (e) => { const on = !myFav.has(key); on ? myFav.add(key) : myFav.delete(key); store(favKey, [...myFav]);
      e.currentTarget.classList.toggle("on", on); e.currentTarget.setAttribute("aria-pressed", on); toast(on ? "찜했어요. 위쪽 '찜한 가게'에서 다시 볼 수 있어요" : "찜을 풀었어요"); lateSig = ""; drawLate(); };
    sheet.querySelector("#spAddr")?.addEventListener("click", async () => { try { await navigator.clipboard.writeText(inf.a); toast("주소를 복사했어요"); } catch { toast(inf.a); } });
    sheet.querySelector("#spShare").onclick = async () => {
      const url = `${location.origin}${location.pathname}?app=citizen${MOCK ? "&mock=1" : ""}&shop=${encodeURIComponent(key)}`, text = `${nm} · ${a.hoodLabel} ${a.name}${u ? ` · 오늘 ${hm(u)}까지` : ""}`;
      try { if (navigator.share) await navigator.share({ title: nm, text, url }); else { await navigator.clipboard.writeText(`${text}\n${url}`); toast("링크를 복사했어요"); } } catch {}
    };
    document.body.appendChild(sheet);
  }
  function openSheet(area, shop) {
    sheet?.remove();
    const a = ALLEY[area], S = shopOf(area, shop) || [shop, "", "21:00"], close = S[2];
    const s0 = stOf(area), u = s0.shops[shop], decided = nowH() >= 19;
    const can = (t) => (nowH() < 12 || tnum(t) >= nowH() - 0.25) && (tnum(t) < tnum(close) || (u ? tnum(t) < tnum(u) : !decided));
    const st = { time: TIMES.map((x) => x[0]).find((t) => can(t) && isLate(area, shop, t)) || TIMES.map((x) => x[0]).find(can) || "22:00", people: 2 };
    sheet = document.createElement("div"); sheet.className = "sheet-wrap";
    const paint = () => { const late = isLate(area, shop, st.time), more = u ? Math.round(tnum(u) - tnum(close)) : 0;
      sheet.innerHTML = `<div class="sheet" role="dialog" aria-label="${shop} 예약">
      <div class="sh-grab"></div><h3>${shop}</h3><p class="sh-sub">${S[1]} · ${a.hoodLabel} ${a.name}</p>
      <div class="sh-info">
        <div><span>오늘 영업</span><b>${hm(u || close)}${u ? "까지" : " 마감"}</b><small>${u ? (more > 0 ? `평소보다 ${more}시간 더` : "늦게까지") : decided ? "오늘은 평소대로" : "늦게 열지 정하는 중"}</small></div>
        <div><span>이 골목</span><b>${s0.ok ? "여는 골목" : `${s0.n}/${Q}곳`}</b><small>${s0.ok ? "지도에 켜졌어요" : "열기로 한 가게"}</small></div>
        <div><span>마감 뒤 예약</span><b class="b">${COUPON}% 할인</b><small>${hm(close)} 이후</small></div>
      </div>
      <h5>언제 갈까요?</h5><div class="chips">${TIMES.map(([v, l]) => `<button type="button" data-t="${v}" class="${st.time === v ? "on" : ""}" ${can(v) ? "" : "disabled"}>${l}${isLate(area, shop, v) ? `<i>${COUPON}%</i>` : ""}</button>`).join("")}</div>
      <h5>몇 명이에요?</h5><div class="chips">${[1, 2, 3, 4].map((n) => `<button type="button" data-p="${n}" class="${st.people === n ? "on" : ""}">${n === 4 ? "4명 이상" : `${n}명`}</button>`).join("")}</div>
      <button type="button" class="cta" id="sheetGo" ${can(st.time) ? "" : "disabled"}>${!can(st.time) ? "오늘은 예약이 마감됐어요" : late ? `${COUPON}% 할인받고 예약하기` : "예약하기"}</button>
      <p class="sh-note">${!can(st.time) ? `오늘은 ${hm(close)}에 닫아요. 지도에서 늦게 여는 가게를 찾아보세요.` : late && !u ? `${hm(close)} 뒤라 사장님 확인이 필요해요. 저녁 7시까지 확정이나 취소를 알려 드려요.` : late ? `사장님이 ${hm(u)}까지 열기로 해서 바로 확정돼요.` : "영업시간 안이라 바로 확정돼요."}</p>
      <button type="button" class="cta2" id="sheetX">닫기</button></div>`;
      sheet.querySelectorAll("[data-t]").forEach((b) => { b.onclick = () => { st.time = b.dataset.t; paint(); }; });
      sheet.querySelectorAll("[data-p]").forEach((b) => { b.onclick = () => { st.people = +b.dataset.p; paint(); }; });
      sheet.querySelector("#sheetX").onclick = () => { sheet.remove(); sheet = null; };
      sheet.querySelector("#sheetGo").onclick = async (e) => {
        e.currentTarget.disabled = true;
        const r = { id: Math.random().toString(36).slice(2, 8), area, shop, time: st.time, people: st.people };
        if (MOCK) { mk.resv.push([area, shop, st.time, st.people, r.id]); saveMk(); }
        else try { const q = await fetch(`${api()}/api/resv`, { method: "POST", headers: HDR, body: JSON.stringify({ area, shop, time: st.time, people: st.people }), signal: AbortSignal.timeout(6000) }); const j = await q.json(); if (!q.ok) throw 0; r.sid = j.id; opens = { byArea: j.byArea, want: j.want, resv: j.resv }; }
        catch { const b = e.target.closest("button") || $("sheetGo"); if (b) { b.disabled = false; b.textContent = "예약을 보내지 못했어요. 다시 눌러 주세요"; } return; }
        myResv.push(r); saveResv(); restate();
        sheet.remove(); sheet = null;
        if (MOCK) setOpens(mk);
        lateSig = ""; drawLate(); drawPins();
        const k = rStat(r).k; toast(k === "ok" ? "예약이 확정됐어요" : "예약했어요. 사장님이 정하면 바로 알려 드려요");
      };
    };
    sheet.onclick = (e) => { if (e.target === sheet) { sheet.remove(); sheet = null; } };
    paint(); document.body.appendChild(sheet);
  }
  function openEvent(e) {
    if (!e) return;
    sheet?.remove();
    const n = alleyNear(e.ll), s = n && stOf(n.a.id);
    const nearG = D.golmok.filter((x) => Math.hypot((x.ll[0] - e.ll[0]) * 88.2, (x.ll[1] - e.ll[1]) * 111) < 1.5), litNear = nearG.filter((x) => x.g > 0.6).length;
    sheet = document.createElement("div"); sheet.className = "sheet-wrap";
    sheet.innerHTML = `<div class="sheet" role="dialog" aria-label="${evName(e)}">
      <div class="sh-grab"></div><h3>${evName(e)}</h3><p class="sh-sub">${e.kind || "공연·행사"} · ${e.place}</p>${e.time ? `<p class="sh-time">${e.time}</p>` : ""}
      <div class="sh-info">
        <div><span>끝나는 시각</span><b>${e.end ? `${e.end}${e.guess ? "쯤" : ""}` : "—"}</b><small>${e.free ? "무료" : "오늘"}</small></div>
        <div><span>${n ? "가까운 골목" : "걸어서 20분 안"}</span><b>${n ? n.a.name : nearG.length ? `골목 ${nearG.length}곳` : "—"}</b><small>${n ? (s.ok ? `${hm(s.latest)}까지 열어요` : `${s.n}곳 열기로`) : nearG.length ? `늦게 여는 곳 ${litNear}곳` : "가까운 골목상권이 없어요"}</small></div>
        <div><span>공연 티켓</span><b class="b">${COUPON}% 할인</b><small>여는 골목에서</small></div>
      </div>
      <button type="button" class="cta" id="evGo">${n ? `${n.a.name} 가게 보기` : "지도에서 주변 골목 보기"}</button><button type="button" class="cta2" id="sheetX">닫기</button></div>`;
    sheet.querySelector("#sheetX").onclick = () => { sheet.remove(); sheet = null; };
    sheet.querySelector("#evGo").onclick = () => { sheet.remove(); sheet = null; if (n) pickAlley(n.a.id); else { hands = true; fly({ center: e.ll, zoom: 13, pitch: 30, bearing: 0 }); } };
    sheet.onclick = (ev) => { if (ev.target === sheet) { sheet.remove(); sheet = null; } };
    document.body.appendChild(sheet);
  }

  // 시연 시각으로 돌렸을 때: 우리 가게 주변 사람 수를 서버 기록의 '어젯밤 같은 시각'으로 바꾼다(예보도 어젯밤 실제 기록으로)
  async function shiftLive() {
    const dH = (((nowH() - realH()) % 24) + 24) % 24; if (dH < 0.05) return;
    const T = Date.now() - (24 - dH) * 3600e3, ymd = (t) => `${new Date(t + 9 * 3600e3).toISOString().slice(0, 13).replace("T", " ")}:00`;
    try {
      const rows = (await getJSON(`${api()}/api/history?area=${encodeURIComponent(OWNER.place)}`, 6000)).rows.filter((r) => r.pMax != null && r.at);
      const near = (t) => { let b = null; for (const r of rows) { const d = Math.abs(Date.parse(r.at) - t); if (d < 40 * 60e3 && (!b || d < b.d)) b = { d, r }; } return b?.r; };
      const r0 = near(T); if (!r0) return;
      const fcst = []; for (let k = 1; k <= 12; k++) { const t = T + k * 3600e3; if (t > Date.now()) break; const r = near(t); if (r) fcst.push({ t: ymd(t), lvl: r.congest, min: r.pMin, max: r.pMax }); }
      const i = live.areas.findIndex((x) => x.area === OWNER.place), rec = { ...(i >= 0 ? live.areas[i] : { area: OWNER.place }), pTime: ymd(T), pMin: r0.pMin, pMax: r0.pMax, congest: r0.congest, fcst };
      if (i >= 0) live.areas[i] = rec; else live.areas.push(rec);
    } catch {}
  }
  // ── 사장님 앱: 내 가게 주변 사람, 우리 골목 수요, 오늘 밤 예상 매출
  async function loadOwnerData() {
    const evP = getJSON(`${api()}/api/events`, 8000).catch(() => null);
    try { live = await getJSON(`${api()}/api/live`, 5000); }
    catch { try { const j = await getJSON(`${import.meta.env.BASE_URL}data/night-snapshot.json`); live = { areas: Object.entries(j.fcst || {}).map(([area, fcst]) => ({ area, fcst })) }; } catch { live = { areas: [] }; } }
    if (shifted() && live?.areas) await shiftLive();
    events = ((await evP)?.events || []).filter((e) => Array.isArray(e.ll));
    if (APP === "owner" && !OM) try { OM = await getJSON(`${import.meta.env.BASE_URL}data/owner.json`); } catch { OM = null; }
    if (APP === "owner") await loadTrend();
  }
  // 내 가게 주변 장소의 사람: 지난주 같은 요일 같은 시각과 비교한다(요일마다 흐름이 달라서)
  let LW = null;
  const ymdKST = (t) => new Date(t + 9 * 3600e3).toISOString().slice(0, 10).replace(/-/g, "");
  const lwDay = () => { if (!LW) return null; for (let k = 7; k <= 35; k += 7) { const d = ymdKST(Date.now() - k * 86400e3); if (LW.days[d]) return d; } return null; };
  async function loadTrend() {
    const pt = (r) => Date.parse(r.pTime.replace(" ", "T") + ":00+09:00");
    if (!LW) try { LW = await getJSON(`${import.meta.env.BASE_URL}data/lastwk.json`); } catch {}
    const day = lwDay(), H = Math.floor(nowH()) % 24, mid = (a, b) => (a + b) / 2;
    await Promise.all(NEAR.map(async (area) => { try {
      const x = liveOf(area), lw = day && LW.days[day][LW.dong[area]];
      let eve = 0, eveMax = 0;
      try { const rows = (await getJSON(`${api()}/api/history?area=${encodeURIComponent(area)}`, 6000)).rows.filter((r) => r.pMax != null && r.pTime);
        const tl = Math.max(...rows.map(pt)), ev = rows.filter((r) => pt(r) > tl - 12 * 3600e3 && +r.pTime.slice(11, 13) >= 17 && +r.pTime.slice(11, 13) <= 20);
        eve = Math.max(0, ...ev.map((r) => mid(r.pMin, r.pMax))); eveMax = Math.max(0, ...ev.map((r) => r.pMax)); } catch {}
      const fe = (x?.fcst || []).filter((f) => { const h2 = +String(f.t).slice(11, 13); return h2 >= 17 && h2 <= 20; }).map((f) => mid(f.min, f.max));
      const eveP = Math.max(eve, ...fe, 0), hNow = x?.pTime ? +x.pTime.slice(11, 13) : H;
      if (hNow >= 17 && hNow <= 20 && x?.pMax) eve = Math.max(eve, mid(x.pMin, x.pMax));
      const lwEve = lw ? Math.max(...lw.slice(17, 21)) : 0, E = Math.max(eve, eveP);
      const d = lw && E && lwEve && x?.pMax ? (mid(x.pMin, x.pMax) / E) / (lw[hNow] / lwEve) - 1 : null;
      trend[area] = { ...trend[area], d: d == null ? null : Math.max(-0.6, Math.min(0.6, d)), eve: eveMax || trend[area]?.eve, lwDate: day };
    } catch {} }));
  }
  // 우리 가게 비용(이 휴대폰에 저장): 아르바이트 인원·시급, 5인 이상(밤 10시부터 1.5배), 전기·가스 등 시간당, 재료비 비율
  const COST0 = { staff: 1, wage: 0, five: false, etc: 5000, food: 0.4 };
  let cost = (() => { try { return { ...COST0, ...JSON.parse(localStorage.getItem("gy-cost") || "{}") }; } catch { return { ...COST0 }; } })(), costOpen = false;
  function drawOwner() {
    if (APP !== "owner") return;
    const d = D.byId.get(OWNER.id), A = ALLEY[OWNER.alley], sA = stOf(OWNER.alley);
    const rec = liveOf(OWNER.place) || {}, fc = rec.fcst || [], tr = trend[OWNER.place] || {};
    const hr = (f) => +f.t.slice(11, 13);
    const f22 = fc.find((f) => hr(f) === 22) || fc.find((f) => hr(f) >= 21 || hr(f) < 3);
    const recH = rec.pTime ? +rec.pTime.slice(11, 13) : -1;
    const eve = Math.max(0, tr.eve || 0, ...fc.filter((f) => hr(f) >= 17 && hr(f) <= 20).map((f) => f.max), recH >= 17 && recH <= 20 ? rec.pMax || 0 : 0);
    const keep = f22 && eve ? f22.max / eve : null;
    const usualKeep = f22 ? rateAt(d.fr, hr(f22) < 6 ? hr(f22) + 24 : hr(f22)) / Math.max(...[17, 18, 19, 20].map((x) => rateAt(d.fr, x))) : null;
    const vsUsual = keep != null && usualKeep ? keep / usualKeep - 1 : null;
    const DOWN = ["일", "월", "화", "수", "목", "금", "토"], dw = new Date(Date.now() + 9 * 3600e3).getUTCDay(), di = (dw + 6) % 7;
    const om = OM?.areas[OWNER.place]?.inds || {}, m = om[OWNER.ind] || Object.values(om)[0], f = m ? m.dow[di] : 1, fDow = OM?.areas[OWNER.place]?.flowDow?.[di];
    const adj = vsUsual == null ? 1 : clamp(1 + vsUsual, 0.8, 1.25);
    const hourW = m ? Math.round(m.nightHour * f * adj) : null, MINW = OM?.wage || 10320, wage = cost.wage || MINW;
    const man = (v) => (v >= 1e4 ? `${(v / 1e4).toFixed(v >= 1e5 ? 0 : 1)}만 원` : `${Math.round(v / 1e3)}천 원`);
    const ppl = (a, b) => `${(a / 1e4).toFixed(1)}만~${(b / 1e4).toFixed(1)}만 명`;
    const sg = (x) => `${x >= 0 ? "+" : "−"}${Math.abs(Math.round(x * 100))}%`;
    const tone = (x) => (x == null ? "" : x >= 0.02 ? "up" : x <= -0.02 ? "down" : "flat");
    const me = shopOf(OWNER.alley, OWNER.shop), close = me[2], done = !!myKey;
    const mineR = sA.resv.filter((r) => r[0] === OWNER.shop), people = mineR.reduce((s2, r) => s2 + r[2], 0);
    // 몇 시까지 여느냐에 따라 시간마다 매출을 더한다(단순 모델): 서울시 인구 예보의 시간 모양 × 함께 여는 가게(한 곳마다 +4%) × 주변 사람(지난주 대비의 절반, ±10%)
    const closeH = tnum(close), untilH = tnum(until);
    const nH = Math.max(1, Math.round(untilH - closeH)), fAt = (H) => fc.find((x) => hr(x) === H % 24)?.max || null, ref = fAt(22) || f22?.max || null;
    const withN = Math.min(Q, sA.n + (done ? 0 : 1)), togetherM = 1 + 0.04 * withN;
    const nearDs = NEAR.filter((x) => x !== OWNER.place).map((x) => trend[x]?.d).filter((x) => x != null), nearD = nearDs.length ? nearDs.reduce((p2, c) => p2 + c, 0) / nearDs.length : null;
    const nearM = nearD == null ? 1 : clamp(1 + nearD / 2, 0.9, 1.1);
    const hours = hourW == null ? [] : Array.from({ length: nH }, (_, k) => { const H = Math.floor(closeH) + k, fa = fAt(H); const shape = fa && ref ? clamp(fa / ref, 0.4, 1.4) : Math.pow(0.85, Math.max(0, H - 22)); return { H, w: Math.round(hourW * shape * togetherM * nearM) }; });
    // 예약 손님: 그 시간 예약 팀 수 × 밤 결제 1건 평균(같은 상권·업종) × (1 − 할인). 평소 마감 뒤 시간이라 모두 할인 대상
    const ticket = m?.ticket || 0, rvAt = (H) => mineR.filter((r) => Math.floor(tnum(r[1])) === H).length;
    // 시간마다 남는 돈 = 걸어오는 손님 매출 + 예약 매출(할인 뒤) − 재료비(정가 기준) − 아르바이트(5인 이상이면 밤 10시부터 1.5배) − 전기·가스 등
    const labor = (H) => cost.staff * wage * (cost.five && H >= 22 ? 1.5 : 1);
    for (const x of hours) { x.rt = rvAt(x.H); const list = x.rt * ticket; x.rw = Math.round(list * (1 - COUPON / 100)); x.food = Math.round((x.w + list) * cost.food); x.lab = Math.round(labor(x.H)); x.net = x.w + x.rw - x.food - x.lab - cost.etc; }
    const sum = (k) => hours.reduce((p2, c) => p2 + c[k], 0);
    const rvT = sum("rt"), rvW = sum("rw"), totalW = sum("w") + rvW, foodW = sum("food"), labW = sum("lab"), etcW = cost.etc * hours.length, netW = sum("net");
    const worthT = hourW != null ? netW > 0 : true;
    const won0 = (v) => `${v < 0 ? "−" : "+"}${man(Math.abs(v))}`;
    const hLab = (H) => hm(`${H % 24}:00`);
    const ev = events.filter((e) => e.hood === A.hood && e.end && tnum(e.end) >= closeH - 1).sort((a, b) => a.km - b.km)[0];
    const today = `<div class="o-today">
        <div class="ot"><span>지금 ${OWNER.label}</span><b>${rec.pMax ? ppl(rec.pMin, rec.pMax) : "—"}</b><em class="${tone(tr.d)}">${tr.d != null ? `지난주 ${DOWN[dw]}요일 이 시간보다 ${sg(tr.d)}` : rec.congest ? `지금 ${rec.congest}` : ""}</em></div>
        <div class="ot"><span>오늘 ${f22 ? hm(`${hr(f22)}:00`) : "밤"} 예상</span><b>${f22 ? ppl(f22.min, f22.max) : "—"}</b>${vsUsual != null ? `<em class="${tone(vsUsual)}">평소 밤보다 ${sg(vsUsual)}</em>` : ""}</div>
        ${fDow ? `<div class="ot"><span>${DOWN[dw]}요일은</span><b>사람 ${sg(fDow - 1)} · 매출 ${sg(f - 1)}</b><em>다른 요일보다</em></div>` : ""}
        ${ev ? `<div class="ot"><span>근처 공연</span><b>${ev.end}${ev.guess ? "쯤" : ""} 끝</b><em>${evName(ev)}</em></div>` : ""}
      </div>`;
    const alleyBox = `<div class="o-alley ${sA.ok ? "ok" : ""}"><div class="oa-h"><b>우리 골목 · ${A.name}</b><span class="pill ${sA.ok ? "on" : ""}">${sA.ok ? "오늘 밤 여는 골목" : `${sA.n}/${Q}곳`}</span></div>
        <div class="oa-n"><div><b>${sA.want}</b><span>가고 싶어요</span></div><div><b>${sA.teams}팀</b><span>골목 예약</span></div><div><b>${sA.n}곳</b><span>열기로 한 가게</span></div></div>
        ${qbar(sA.n)}
        <p class="oa-shops">${A.shops.map(([nm]) => { const u = sA.shops[nm]; return `<span class="${u ? "on" : ""} ${nm === OWNER.shop ? "me" : ""}">${nm === OWNER.shop ? "내 가게" : nm}${u ? ` · ${hm(u).replace("밤 ", "").replace("새벽 ", "")}` : ""}</span>`; }).join("")}</p>
        <small>${sA.ok ? "시민 지도에 켜졌어요. 손님에게 깜짝 쿠폰이 붙어요." : `${Q - sA.n}곳 더 열면 우리 골목이 시민 지도에 켜지고 깜짝 쿠폰이 붙어요.`}</small></div>`;
    const resvBox = `<div class="o-resv"><h5>내 가게 오늘 밤 예약<b>${mineR.length ? `${mineR.length}팀 · ${people}명` : "아직 없어요"}</b></h5>${mineR.map((r) => { const late = tnum(r[1]) >= tnum(close); return `<p><b>${hm(r[1])}</b> ${r[2]}명${late ? ` · ${COUPON}% 할인` : ""}<i class="${late && !done ? "w" : "ok"}">${late && !done ? "열기 기다림" : "확정"}</i></p>`; }).join("")}</div>`;
    const boardBox = `<div class="o-board"><h5>손님에게 보이는 우리 가게<small>시민 앱 가게 화면에 바로 떠요</small></h5>
      <h6>지금 자리</h6><div class="chips">${[["lo", "여유"], ["mid", "보통"], ["hi", "거의 참"], ["wait", "웨이팅 있어요"]].map(([v, l]) => `<button type="button" data-seat="${v}" class="${board.seat === v ? "on" : ""}">${l}</button>`).join("")}</div>
      <h6>사장님 한마디</h6><div class="ob-note"><input id="boardNote" type="text" maxlength="40" placeholder="예: 오늘 수육 넉넉해요. 늦게 오셔도 돼요" value="${(board.note || "").replace(/"/g, "&quot;")}"><button type="button" id="boardNoteGo">올리기</button></div>
      ${mineR.length ? `<h6>예약 손님 ${mineR.length}팀에게 한 번에</h6><div class="chips">${["자리 준비됐어요", "10분쯤 늦어져요", "오늘 서비스 하나 드려요"].map((t) => `<button type="button" data-msg="${t}">${t}</button>`).join("")}</div>` : ""}
      <label class="oc-sw"><input type="checkbox" id="boardSync" ${board.sync ? "checked" : ""}><span class="sw"></span><b>네이버 지도·카카오맵 영업시간에도 반영<small>열기로 하면 오늘 마감 시각을 지도 앱에도 바꿔 둬요(연동 예정)</small></b></label>
      <label class="oc-sw"><input type="checkbox" id="boardAuto" ${board.auto ? "checked" : ""}><span class="sw"></span><b>금·토는 오늘처럼 자동으로 열기<small>저녁 5시에 한 번 더 물어보고 열어요</small></b></label>
    </div>`;
    $("ownerBody").innerHTML = `
      <div class="phone"><div class="screen">
        <div class="o-shop"><span class="sh-av">${OWNER.shop[0]}</span><div><b>${OWNER.shop}</b><small>${[A.name, m?.name, `평소 ${hm(close)} 마감`].filter(Boolean).join(" · ")}</small></div>${done ? `<span class="pill on">${hm(myKey.until)}까지</span>` : ""}</div>
        ${alleyBox}
        ${resvBox}
        <div class="noti ${done ? "done" : ""}">
          ${done ? `<div class="o-big"><b>오늘 ${hm(myKey.until)}까지 열어요</b></div>
            <p class="o-sub">${mineR.length ? `기다리던 예약 ${mineR.length}팀에게 확정 알림을 보냈어요.` : "새 예약이 오면 여기에 보여요."}</p>
            <button class="cta2" type="button" id="ownerCancel">열기 취소</button>`
          : `<div class="o-money ${worthT ? "go" : ""}"><small>오늘 ${hm(until)}까지 ${nH}시간 더 열면 남는 돈</small><b class="${netW < 0 ? "neg" : ""}">${m ? won0(netW) : "—"}</b><span><i class="pill ${worthT ? "go" : ""}">${worthT ? "열 만해요" : "쉬어도 돼요"}</i>매출 ${man(totalW)}에서 비용을 뺀 돈</span>
              ${hours.length ? `<div class="o-hours">${hours.map((x) => `<div><span>${hLab(x.H)}</span><i style="width:${Math.round(((x.w + x.rw) / Math.max(...hours.map((y) => y.w + y.rw))) * 100)}%"></i><b>${man(x.w + x.rw)}<small class="${x.net < 0 ? "neg" : ""}">${won0(x.net)}</small></b></div>`).join("")}</div>
              <div class="o-split"><span>재료 <b>${man(foodW)}</b></span><span>아르바이트 <b>${labW ? man(labW) : "0원"}</b></span><span>전기·가스 등 <b>${etcW ? man(etcW) : "0원"}</b></span></div>
              <p class="o-why">${rvT ? `<span>예약 ${rvT}팀 <b>+${man(rvW)}</b>(${COUPON}% 할인 반영)</span>` : ""}<span>${done ? "함께 여는 가게" : "나까지 열면"} ${withN}곳 <b>+${Math.round((togetherM - 1) * 100)}%</b></span>${nearD != null ? `<span>주변 사람 지난주보다 <b>${sg(nearD)}</b></span>` : ""}</p>` : ""}</div>
            <h5 class="o-q">몇 시까지 열까요?</h5>
            <div class="untl">${UNTIL.map((u) => `<button type="button" data-u="${u}" class="${u === until ? "on" : ""}">${hm(u)}</button>`).join("")}</div>
            <div class="o-cost ${costOpen ? "open" : ""}">
              <button type="button" class="oc-head" data-cost-toggle><span><b>우리 가게 비용</b><small>${cost.staff ? `아르바이트 ${cost.staff}명 · 시급 ${wage.toLocaleString()}원` : "아르바이트 없이"}${cost.five ? " · 5인 이상" : ""} · 재료비 ${Math.round(cost.food * 100)}%</small></span><em>${costOpen ? "닫기" : "바꾸기"}</em></button>
              ${costOpen ? `<div class="oc-body">
                <h6>밤에 함께 일할 아르바이트</h6><div class="chips">${[0, 1, 2, 3].map((n) => `<button type="button" data-staff="${n}" class="${cost.staff === n ? "on" : ""}">${n ? `${n}명` : "없어요"}</button>`).join("")}</div>
                ${cost.staff ? `<h6>시급</h6><div class="oc-wage"><button type="button" data-w="-500" aria-label="500원 내리기">−</button><label><input id="costWage" type="text" inputmode="numeric" value="${wage.toLocaleString()}" aria-label="시급" /><span>원</span></label><button type="button" data-w="500" aria-label="500원 올리기">+</button></div>
                <button type="button" class="oc-min ${wage === MINW ? "on" : ""}" data-minw>2026년 최저임금 ${MINW.toLocaleString()}원</button>
                <label class="oc-sw"><input type="checkbox" id="costFive" ${cost.five ? "checked" : ""} /><span class="sw"></span><span><b>직원이 5명 이상이에요</b><small>밤 10시부터 시급의 1.5배로 계산해요</small></span></label>` : ""}
                <h6>전기·가스 등 한 시간에</h6><div class="chips">${[[0, "없어요"], [3000, "3천 원"], [5000, "5천 원"], [10000, "1만 원"]].map(([v, l]) => `<button type="button" data-etc="${v}" class="${cost.etc === v ? "on" : ""}">${l}</button>`).join("")}</div>
                <h6>매출에서 재료비가 차지하는 비율</h6><div class="chips">${[0.3, 0.35, 0.4, 0.45].map((v) => `<button type="button" data-food="${v}" class="${cost.food === v ? "on" : ""}">${Math.round(v * 100)}%</button>`).join("")}</div>
                
              </div>` : ""}
            </div>
            <button class="cta" type="button" id="ownerOpen">${hm(until)}까지 열기</button>
            <p class="pledge-note">${mineR.some((r) => tnum(r[1]) >= tnum(close)) ? "열기로 하면 기다리던 예약 손님에게 바로 확정 알림이 가요." : "열기로 하면 시민 지도에 우리 가게가 늦게 여는 가게로 떠요."}</p>`}
        </div>
        ${today}
        ${boardBox}
      </div></div>`;
    const B = $("ownerBody");
    const setBoard = (c, msg) => { board = { ...board, ...c }; store(boardKey, board); drawOwner(); if (msg) toast(msg); };
    B.querySelectorAll("[data-seat]").forEach((b) => { b.onclick = () => setBoard({ seat: board.seat === b.dataset.seat ? "" : b.dataset.seat }, "손님 화면의 '지금 자리'를 바꿨어요"); });
    B.querySelector("#boardNoteGo")?.addEventListener("click", () => setBoard({ note: B.querySelector("#boardNote").value.replace(/[<>&"]/g, "").trim().slice(0, 40) }, B.querySelector("#boardNote").value.trim() ? "한마디를 올렸어요" : "한마디를 내렸어요"));
    B.querySelector("#boardNote")?.addEventListener("keydown", (e) => { if (e.key === "Enter") B.querySelector("#boardNoteGo").click(); });
    B.querySelectorAll("[data-msg]").forEach((b) => { b.onclick = () => setBoard({ msg: { t: b.dataset.msg, at: `${String(Math.floor(nowH()) % 24).padStart(2, "0")}:${String(Math.floor((nowH() % 1) * 60)).padStart(2, "0")}` } }, `예약 손님 ${mineR.length}팀에게 ‘${b.dataset.msg}’를 보냈어요`); });
    B.querySelector("#boardSync")?.addEventListener("change", (e) => setBoard({ sync: e.target.checked }));
    B.querySelector("#boardAuto")?.addEventListener("change", (e) => setBoard({ auto: e.target.checked }, e.target.checked ? "금·토 저녁 5시에 물어보고 열게요" : "자동 열기를 껐어요"));
    const setCost = (c) => { cost = { ...cost, ...c }; costOpen = true; try { localStorage.setItem("gy-cost", JSON.stringify(cost)); } catch {} drawOwner(); };
    B.querySelector("[data-cost-toggle]")?.addEventListener("click", () => { costOpen = !costOpen; drawOwner(); });
    B.querySelectorAll("[data-staff]").forEach((b) => { b.onclick = () => setCost({ staff: +b.dataset.staff }); });
    B.querySelectorAll("[data-w]").forEach((b) => { b.onclick = () => setCost({ wage: clamp(wage + +b.dataset.w, 5000, 50000) }); });
    B.querySelector("[data-minw]")?.addEventListener("click", () => setCost({ wage: 0 }));
    B.querySelector("#costWage")?.addEventListener("change", (e) => { const v = +e.target.value.replace(/[^0-9]/g, ""); setCost({ wage: v ? clamp(v, 5000, 50000) : 0 }); });
    B.querySelector("#costWage")?.addEventListener("keydown", (e) => { if (e.key === "Enter") e.target.blur(); });
    B.querySelector("#costFive")?.addEventListener("change", (e) => setCost({ five: e.target.checked }));
    B.querySelectorAll("[data-etc]").forEach((b) => { b.onclick = () => setCost({ etc: +b.dataset.etc }); });
    B.querySelectorAll("[data-food]").forEach((b) => { b.onclick = () => setCost({ food: +b.dataset.food }); });
    B.querySelectorAll(".untl button").forEach((b) => { b.onclick = () => { until = b.dataset.u; drawOwner(); }; });
    if ($("ownerOpen")) $("ownerOpen").onclick = (e) => openShop(e.currentTarget);
    if ($("ownerCancel")) $("ownerCancel").onclick = async () => {
      if (MOCK) { delete mk.byArea[OWNER.alley]; myKey = null; saveKey(); setOpens(mk); drawOwner(); return; }
      try { const r = await fetch(`${api()}/api/open`, { method: "POST", headers: HDR, body: JSON.stringify({ cancel: myKey.key }), signal: AbortSignal.timeout(6000) }); myKey = null; saveKey(); setOpens(await r.json()); } catch { myKey = null; saveKey(); }
      restate(); drawOwner(); drawPins();
    };
  }
  // 열기: 사장님 혼자 정한다. 시연에서는 이웃 한두 곳이 뒤따라 열어 골목이 켜지는 모습을 보여 준다(취소하면 함께 지워짐)
  async function openShop(btn) {
    btn.disabled = true; btn.textContent = "보내는 중…";
    const next = () => ALLEY[OWNER.alley].shops.map((s) => s[0]).find((nm) => nm !== OWNER.shop && !stOf(OWNER.alley).shops[nm]);
    if (MOCK) {
      (mk.byArea[OWNER.alley] ||= { shops: {} }).shops[OWNER.shop] = until; myKey = { key: "mock", until }; saveKey(); setOpens(mk); drawOwner();
      const join = () => { if (!myKey || stOf(OWNER.alley).ok) return; const nm = next(); if (!nm) return; mk.byArea[OWNER.alley].shops[nm] = until; saveMk(); setOpens(mk); toast(`${nm} 사장님도 열기로 했어요`); if (!stOf(OWNER.alley).ok) setTimeout(join, 2600); };
      setTimeout(join, 2400); return;
    }
    try {
      const r = await fetch(`${api()}/api/open`, { method: "POST", headers: HDR, body: JSON.stringify({ area: OWNER.alley, shop: OWNER.shop, until }), signal: AbortSignal.timeout(6000) });
      const j = await r.json(); if (!r.ok) throw new Error(j.error);
      myKey = { key: j.key, until }; saveKey(); setOpens(j); drawOwner();
      const join = async () => { if (!myKey || stOf(OWNER.alley).ok) return; const nm = next(); if (!nm) return;
        try { const q = await fetch(`${api()}/api/open`, { method: "POST", headers: HDR, body: JSON.stringify({ area: OWNER.alley, shop: nm, until: myKey.until, fill: myKey.key }), signal: AbortSignal.timeout(6000) }); if (q.ok) { setOpens(await q.json()); toast(`${nm} 사장님도 열기로 했어요`); } } catch {}
        if (!stOf(OWNER.alley).ok) setTimeout(join, 2600); };
      setTimeout(join, 2400);
    } catch { btn.disabled = false; btn.textContent = "보내지 못했어요. 다시 눌러 주세요"; }
  }
  function tweenTo(to, sec) { if (APP) return; tween = { from: h, to, t0: performance.now(), ms: calm ? 1 : sec * 1000 }; setPlaying(false); }
  function flyOwner() { const a = ALLEY[OWNER.alley]; fly({ ...fitAlley(a, innerWidth >= 960 ? { top: 150, bottom: 110, left: 120, right: 120 } : { top: 110, bottom: 70, left: 80, right: 80 }), pitch: 30, bearing: 0 }); }

  // ── 지도 위 표시
  const pins = [];
  let pinSig = "";
  const backBtn = () => { const b = $("mapBack"); if (b) b.hidden = !(APP === "citizen" && map.getZoom() > overviewZoom() + 1.1); };
  $("mapBack").onclick = () => { select(null); sheet?.remove(); sheet = null; openAlley = null; drawLate(); hands = true; fly({ center: [126.99, 37.552], zoom: overviewZoom() + 0.15, pitch: 35, bearing: 0 }); };
  map.on("moveend", () => { backBtn(); drawPins(); requestAnimationFrame(() => lastSpread?.()); });
  map.on("zoomend", drawPins);
  const sgn = (x) => `${x >= 0 ? "+" : "−"}${Math.abs(Math.round(x * 100))}%`;
  function drawChips() {
    const el = $("mapChips"); if (!el) return;
    const on = mapMode() === "city" && APP === "citizen";
    el.hidden = !on; if (!on) return;
    const L = [["alleys", "늦게 여는 골목"], ["events", "공연·행사"], ["coupons", "쿠폰"], ["crowd", "붐비는 정도"]];
    el.innerHTML = L.map(([k, l]) => `<button type="button" data-f="${k}" class="${F[k] ? "on" : ""} f-${k}"><i></i>${l}</button>`).join("");
    el.querySelectorAll("[data-f]").forEach((b) => { b.onclick = () => { F[b.dataset.f] = !F[b.dataset.f]; drawChips(); pinSig = ""; drawPins(); }; });
  }
  function drawPins() {
    const z = map.getZoom(), mm = mapMode(), lvl = z < ALLEY_Z ? 0 : z < SHOP_Z ? 1 : 2, c = map.getCenter();
    const sig = JSON.stringify([mode, mm, lvl, openAlley, [c.lng.toFixed(3), c.lat.toFixed(3), z.toFixed(1)], stSig, myKey, F, events.length, (live?.areas || []).map((x) => x.congest), Object.values(trend).map((t) => t.d), myResv.length]);
    if (sig === pinSig) return; pinSig = sig;
    const lg = $("mapLegend");
    lg.classList.toggle("on", APP === "owner"); lg.classList.toggle("mine", APP === "owner");
    if (APP === "owner") { const s = stOf(OWNER.alley); lg.innerHTML = `<i class="ln ${s.ok ? "lit" : ""}"></i><b>우리 골목 · ${ALLEY[OWNER.alley].name}</b><span>${s.ok ? `${s.n}곳이 함께 열어요` : `${s.n}곳 열기로 · ${Q - s.n}곳 더 열면 켜져요`}</span>`; }
    pins.splice(0).forEach((p) => p.remove());
    if (mm === "story") return;
    const B = map.getBounds(), inView = (ll) => B.contains(ll);
    const pin = (ll, html, cls, onclick, anchor = "center") => { const el = document.createElement("div"); el.className = `pin ${cls}`; el.innerHTML = html; if (onclick) el.onclick = (e) => { e.stopPropagation(); onclick(); }; pins.push(new maplibregl.Marker({ element: el, anchor }).setLngLat(ll).addTo(map)); };
    const shopPins = (a) => { const s = stOf(a.id); a.shops.forEach((sh, i) => { if (APP === "citizen" && !kindOk(sh[1])) return; const [nm, , close] = sh, u = s.shops[nm], me = APP === "owner" && a.id === OWNER.alley && nm === OWNER.shop;
      pin(shopLL(a, i), `<span class="sp-t"><b>${me ? "내 가게" : nm}</b><small>${u ? `${hm(u)}까지` : `${hm(close)} 마감`}</small></span>${u && F.coupons && APP !== "owner" ? `<em>${COUPON}%</em>` : ""}`, `shop ${u ? "on" : ""} ${me ? "mine" : ""}`,
        () => { if (APP === "owner") { if (!me) toast(`${nm} · ${u ? `${hm(u)}까지 열어요` : "아직 정하지 않았어요"}`); } else shopInfo(a.id, nm); }); }); };
    // 가게 이름표가 좁은 골목에 몰려 겹치면 위아래·옆으로 비켜 놓는다(쿠폰 배지 자리까지 포함)
    const hitR = (a, b, pad = 4) => !(a.right + pad < b.left || a.left - pad > b.right || a.bottom + pad < b.top || a.top - pad > b.bottom);
    const spreadShops = lastSpread = () => {
      // 지도 위 시계·필터 칩·전체 지도 버튼 자리는 비워 둔다
      const ui = [$("clockTime").parentElement, $("mapChips"), $("mapBack"), $("mSearchIn"), $("mapLegend")?.classList.contains("on") ? $("mapLegend") : null].filter((e) => e && e.offsetParent).map((e) => e.getBoundingClientRect()).filter((r) => r.width);
      const placed = [...ui];
      pins.forEach((m) => { m.setOffset([0, 0]); if (m.getElement().classList.contains("cnt")) m.getElement().style.display = ""; });
      for (const m of pins.filter((m) => /\b(shop|hood)\b/.test(m.getElement().className))) {
        const g = m.getElement().getBoundingClientRect(), r0 = { left: g.left, right: g.right + 9, top: g.top - 9, bottom: g.bottom }, w = r0.right - r0.left + 6, h = r0.bottom - r0.top + 4;
        // 동네 이름표는 실제 방향이 틀어지지 않게 아래·옆쪽부터 찾는다
        const C = m.getElement().classList.contains("hood") ? [[0, 0], [w / 2, h / 2], [0, h], [-w / 2, h / 2], [w * 0.6, 0], [-w * 0.6, 0], [w / 2, -h / 2], [0, -h]] : [[0, 0], [0, -h], [0, h], [w / 2, -h / 2], [-w / 2, -h / 2], [w / 2, h / 2], [-w / 2, h / 2], [w, 0], [-w, 0], [0, -2 * h], [0, 2 * h], [w / 2, -1.5 * h], [-w / 2, 1.5 * h]];
        const mr = map.getContainer().getBoundingClientRect(), M = 8;
        // 지도 가장자리에 잘리면 안쪽으로 당긴다
        const inX = r0.left < mr.left + M ? mr.left + M - r0.left : r0.right > mr.right - M ? mr.right - M - r0.right : 0;
        const inY = r0.top < mr.top + M ? mr.top + M - r0.top : r0.bottom > mr.bottom - M ? mr.bottom - M - r0.bottom : 0;
        C.forEach((q) => { q[0] += inX; q[1] += inY; });
        // 겹친 넓이 + 지도 밖으로 나간 넓이가 가장 작은 자리(0이면 앞쪽 후보 우선)
        const ov = (a, b) => Math.max(0, Math.min(a.right, b.right) - Math.max(a.left, b.left) + 4) * Math.max(0, Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) + 4);
        const cost = ([dx, dy]) => { const r = { left: r0.left + dx, right: r0.right + dx, top: r0.top + dy, bottom: r0.bottom + dy };
          const out = (r.right - r.left) * (r.bottom - r.top) - Math.max(0, Math.min(r.right, mr.right - M) - Math.max(r.left, mr.left + M)) * Math.max(0, Math.min(r.bottom, mr.bottom - M) - Math.max(r.top, mr.top + M));
          return placed.reduce((t, p) => t + ov(r, p), 0) + out * 1.5; };
        let pick = C[0], best = Infinity;
        for (const q of C) { const v = cost(q); if (v < best - 1) { best = v; pick = q; } if (v <= 0) break; }
        if (pick[0] || pick[1]) m.setOffset(pick);
        placed.push({ left: r0.left + pick[0], right: r0.right + pick[0], top: r0.top + pick[1], bottom: r0.bottom + pick[1] });
      }
      // 골목 숫자 배지가 가게·골목 이름표에 걸리면 배지를 뺀다(이름표가 더 중요)
      const big = [...ui, ...pins.filter((m) => /\b(shop|tag)\b/.test(m.getElement().className)).map((m) => m.getElement().getBoundingClientRect())];
      pins.filter((m) => m.getElement().classList.contains("cnt")).forEach((m) => { if (big.some((t) => hitR(m.getElement().getBoundingClientRect(), t, 2))) m.getElement().style.display = "none"; });
    };
    if (mm === "owner") {
      requestAnimationFrame(spreadShops);
      for (const area of NEAR) {
        const t = trend[area], x = liveOf(area);
        if (area === OWNER.place || !PLACE_LL[area] || !x) continue;
        const d = t?.d, cls = d == null ? "" : d >= 0.02 ? "up" : d <= -0.02 ? "down" : "";
        pin(PLACE_LL[area], `<b>${area}</b><small>${d != null ? `지난주보다 ${sgn(d)}` : `지금 ${x.congest || ""} · ${(x.pMax / 1e4).toFixed(1)}만 명`}</small>`, `near ${cls}`);
      }
      for (const a of ALLEYS) { const s = stOf(a.id); if (a.id === OWNER.alley) shopPins(a); else if (lvl >= 1 && inView(a.mid)) pin(along(a.path, 0.5).p, `${s.n}`, `cnt ${s.ok ? "lit" : s.n >= 3 ? "mid" : ""}`, () => toast(`${a.name} · ${s.ok ? `${s.n}곳이 함께 열어요` : `${s.n}곳 열기로 했어요`}`)); }
      return;
    }
    // 시민 지도(소개 페이지의 골목 장면도 같은 지도)
    if (lvl === 0 && F.alleys) for (const H of HOODS) { const hs = hoodStat(H.id);
      pin(H.ll, `<b>${H.label}</b><small>${hs.lit ? `여는 골목 ${hs.lit}곳` : `골목 ${hs.all}곳`}</small>${hs.lit && F.coupons ? `<em>쿠폰</em>` : ""}`, `tag hood ${hs.lit ? "lit" : ""}`, () => { hood = H.id; openAlley = null; drawLate(); toHood(H.id); }, { seongsu: "bottom-right", kondae: "top-left", jamsil: "left", yeonnam: "bottom", euljiro: "bottom", yongri: "top" }[H.id] || "center"); }
    // 가장 가까이 보면 한 골목의 가게만(고른 골목, 아니면 화면 가운데 골목), 나머지 골목은 이름표로
    const focus = lvl === 2 ? (openAlley && inView(ALLEY[openAlley].mid) ? ALLEY[openAlley] : ALLEYS.map((a) => ({ a, k: Math.hypot((a.mid[0] - c.lng) * 88, (a.mid[1] - c.lat) * 111) })).sort((x, y) => x.k - y.k)[0]?.a) : null;
    if (lvl >= 1 && F.alleys) for (const a of ALLEYS) { if (!inView(a.mid) || a === focus) continue; const s = stOf(a.id);
      // 여는 골목만 이름표, 나머지는 열기로 한 가게 수만 작은 동그라미로(골목이 촘촘해 이름표가 겹친다)
      if (s.ok && !focus) pin(a.mid, `<b>${a.name}</b><small>${s.n}곳 · ${hm(s.latest)}까지</small>${F.coupons ? `<em>쿠폰</em>` : ""}`, "tag al lit", () => pickAlley(a.id));
      else pin(along(a.path, 0.5 + (a.id.length % 2 ? 0.18 : -0.18)).p, `${s.n}`, `cnt ${s.ok ? "lit" : s.n >= 3 ? "mid" : ""}`, () => pickAlley(a.id)); }
    if (focus && F.alleys) shopPins(focus);
    {
      const L = !F.events ? [] : events.filter((e) => inView(e.ll)).sort((x, y) => (lvl ? Math.hypot((x.ll[0] - c.lng) * 88, (x.ll[1] - c.lat) * 111) - Math.hypot((y.ll[0] - c.lng) * 88, (y.ll[1] - c.lat) * 111) : (y.end ? tnum(y.end) : 0) - (x.end ? tnum(x.end) : 0)));
      const evPins = [];
      for (const e of L.slice(0, 30)) { pin(e.ll, `<b>${evName(e)}</b><small>${e.end ? evEnd(e) : e.place.slice(0, 12)}</small>`, "ev", () => openEvent(e), "left"); evPins.push(pins[pins.length - 1]); }
      // 실제로 그려진 자리를 보고, 다른 이름표와 겹치거나 지도 가장자리(시계·칩 자리 포함)에 걸린 행사 이름표는 뺀다. 늦게 끝나는 것부터 남긴다
      requestAnimationFrame(() => {
        spreadShops();
        const mr = map.getContainer().getBoundingClientRect(), pad = 6;
        const hit = (a, b) => !(a.right + pad < b.left || a.left - pad > b.right || a.bottom + pad < b.top || a.top - pad > b.bottom);
        const fixed = pins.filter((m) => !evPins.includes(m) && m.getElement().style.display !== "none").map((m) => m.getElement().getBoundingClientRect());
        const clock = $("clockTime").getBoundingClientRect(), chips = $("mapChips")?.getBoundingClientRect(), back = $("mapBack")?.getBoundingClientRect();
        for (const r of [clock, chips, back]) if (r && r.width) fixed.push(r);
        let k = 0;
        for (const m of evPins) {
          const r = m.getElement().getBoundingClientRect();
          const out = r.left < mr.left + 10 || r.right > mr.right - 10 || r.top < mr.top + 10 || r.bottom > mr.bottom - 10;
          if (out || k >= (lvl === 2 ? 6 : lvl ? 10 : 12) || fixed.some((f) => hit(r, f))) { m.remove(); continue; }
          fixed.push(r); k++;
        }
      });
    }
  }
  function setMode(m) {
    if (m === mode && m !== "night") return;
    mode = m; stage.dataset.mode = m; tween = null;
    select(null);
    if (m === "night") { setPlaying(!calm); fly({ center: [126.99, 37.548], zoom: overviewZoom(), pitch: 50, bearing: -10 }); drawPins(); return; }
    setPlaying(false); h = 23;
    if (m === "owner") { flyOwner(); drawOwner(); }
    if (m === "late") fly(APP ? { center: [innerWidth < 960 ? 127.02 : 126.99, 37.548], zoom: overviewZoom() + (innerWidth < 960 ? -0.1 : 0.15), pitch: 35, bearing: 0 } : { center: [127.0, 37.55], zoom: overviewZoom() + 0.35, pitch: 42, bearing: -6 });
    if (m === "hood") fly({ center: [127.0545, 37.5425], zoom: phone() ? 14.3 : 14.8, pitch: 40, bearing: -8 });
    drawChips(); drawPins();
  }

  // 갱신: 앱과 골목 장면에서만
  const live3 = () => APP || mode === "late" || mode === "hood";
  setInterval(() => { if (!document.hidden && mode === "night" && !APP) refreshWish(); }, 6000);
  setInterval(() => { if (!document.hidden && live3()) refreshOpens(); }, 4000);
  setInterval(() => { if (!document.hidden && live3()) loadOwnerData().then(() => { lateSig = ""; drawLate(); drawOwner(); pinSig = ""; drawPins(); }); }, 180000);
  restate();
  refreshOpens(); loadOwnerData().then(() => { lateSig = ""; drawLate(); drawOwner(); pinSig = ""; drawPins(); });
  if (!APP) refreshWish();
  addEventListener("storage", (e) => { if (MOCK && (e.key === "gy-mock2" || e.key === RKEY)) refreshOpens(); if (e.key === boardKey && APP === "citizen") { lateSig = ""; drawLate(); } });

  // 글이 넘어가면 장면이 바뀐다
  const chapters = [...document.querySelectorAll(".chapter[data-mode]")];
  const scene = new IntersectionObserver((es) => {
    for (const e of es) if (e.isIntersecting) {
      setMode(e.target.dataset.mode);
      document.querySelectorAll("#nav a").forEach((a) => a.classList.toggle("on", a.getAttribute("href") === `#${e.target.id}`));
    }
  }, { rootMargin: phone() ? "-62% 0px -30% 0px" : "-42% 0px -52% 0px" });
  if (!APP) chapters.forEach((c) => scene.observe(c));
  const rev = new IntersectionObserver((es) => { for (const e of es) if (e.isIntersecting) { e.target.classList.add("is-visible"); e.target.querySelectorAll("[data-to]").forEach(countUp); rev.unobserve(e.target); } }, { threshold: 0.2 });
  const watch = () => document.querySelectorAll(".reveal:not(.is-visible)").forEach((el) => rev.observe(el));
  watch();
  // 써 보기: 넓은 화면에서만 두 앱을 휴대폰 틀 안에 띄운다(가까이 왔을 때 불러온다)
  const tryEl = $("tryPhones");
  if (tryEl && !APP) {
    const io = new IntersectionObserver((es) => { if (!es.some((e) => e.isIntersecting)) return; io.disconnect();
      if (innerWidth >= 1100) tryEl.querySelectorAll("iframe[data-src]").forEach((f) => { f.src = f.dataset.src; }); else tryEl.classList.add("links"); }, { rootMargin: "600px 0px" });
    io.observe(tryEl);
  }

  // 한 골목: 나노 바나나 그림을 나눈 레이어. 스크롤에 따라 가게 불이 띠마다 꺼진다
  const alleyEl = $("alley"), lightsEl = $("alleyLights"), alleyView = $("alleyView");
  let bands = [];
  if (alleyEl && !APP) fetch(`${import.meta.env.BASE_URL}art2/layers.json`).then((r) => r.json()).then((L) => {
    bands = L.bands.map((b) => { const im = new Image(); im.src = `${import.meta.env.BASE_URL}art2/${b.src}`; im.alt = ""; Object.assign(im.style, { left: `${b.x * 100}%`, top: `${b.y * 100}%`, width: `${b.w * 100}%`, height: `${b.h * 100}%` }); lightsEl.appendChild(im); return { ...b, el: im }; });
    alleyAt(0);
  }).catch(() => {});
  let alleyK = -1;
  function alleyAt(k) {
    if (Math.abs(k - alleyK) < 0.002) return; alleyK = k;
    let litN = 0;
    for (const b of bands) { const t0 = 0.12 + 0.68 * b.off, o = 1 - clamp((k - t0) / 0.07, 0, 1); b.el.style.opacity = o.toFixed(3); litN += o; }
    const on = bands.length ? litN / bands.length : 1, open = Math.round(2 + 8 * on);
    if ($("alleyOpen").textContent !== String(open)) setRoll($("alleyOpen"), String(open));
    const mins = Math.round((20 + 3 * k) * 6) * 10, hh = Math.floor(mins / 60) % 24;
    $("alleyTime").textContent = `${String(hh).padStart(2, "0")}:${String(mins % 60).padStart(2, "0")}`;
    setRoll($("alleyWord"), hh >= 21 ? "밤" : "저녁");
    const cap = k < 0.2 ? "저녁 8시. 가게마다 불이 켜져 있어요." : k < 0.75 ? `${hh >= 21 ? "밤" : "저녁"} ${hh > 12 ? hh - 12 : hh}시. 셔터가 하나씩 내려가요.` : "밤 11시. 사람은 그대로인데 불 켜진 가게는 두 곳이에요.";
    if ($("alleyCap").textContent !== cap) $("alleyCap").textContent = cap;
    alleyView.style.setProperty("--k", k.toFixed(3));
    alleyView.style.setProperty("--on", on.toFixed(3));
  }
  const alleyProgress = () => { const r = alleyEl.getBoundingClientRect(), vh = innerHeight; return clamp((vh * 0.3 - r.top) / Math.max(1, r.height - vh * 0.9), 0, 1); };
  if (alleyEl && !APP) {
    addEventListener("scroll", () => { const r = alleyEl.getBoundingClientRect(); if (r.bottom > 0 && r.top < innerHeight) alleyAt(alleyProgress()); }, { passive: true });
    alleyView.addEventListener("pointermove", (e) => { const r = alleyView.getBoundingClientRect(); alleyView.style.setProperty("--px", ((e.clientX - r.left) / r.width - 0.5).toFixed(3)); alleyView.style.setProperty("--py", ((e.clientY - r.top) / r.height - 0.5).toFixed(3)); });
    alleyView.addEventListener("pointerleave", () => { alleyView.style.setProperty("--px", 0); alleyView.style.setProperty("--py", 0); });
  }

  // 스크롤로 시간을 돌리는 장(data-scrub="시작,끝")
  const scrubbers = [...document.querySelectorAll("[data-scrub]")];
  addEventListener("scroll", () => {
    if (mode !== "night" || APP) return;
    for (const c of scrubbers) {
      const r = c.getBoundingClientRect(), vh = innerHeight;
      if (r.top < vh * 0.55 && r.bottom > vh * 0.45) {
        const [a, b] = c.dataset.scrub.split(",").map(Number), k = c === alleyEl ? alleyProgress() : clamp((vh * 0.55 - r.top) / Math.max(1, r.height - vh * 0.35), 0, 1);
        h = a + (b - a) * k; setPlaying(false); return;
      }
    }
  }, { passive: true });

  // 달 끌기
  const sky = $("sky");
  const dragTo = (e) => { const r = sky.getBoundingClientRect(); const t = clamp((((e.clientX - r.left) / r.width) * 100 - 4) / 92, 0, 1); h = T0 + t * (T1 - T0); setPlaying(false); };
  sky.addEventListener("pointerdown", (e) => { if (APP) return; sky.setPointerCapture(e.pointerId); sky.dataset.drag = "1"; dragTo(e); e.preventDefault(); });
  sky.addEventListener("pointermove", (e) => { if (sky.dataset.drag) dragTo(e); });
  for (const ev of ["pointerup", "pointercancel"]) sky.addEventListener(ev, () => { delete sky.dataset.drag; });
  $("moon").addEventListener("keydown", (e) => { if (e.key === "ArrowRight" || e.key === "ArrowLeft") { h = clamp(h + (e.key === "ArrowRight" ? 0.5 : -0.5), T0, T1); setPlaying(false); } });
  $("scrub").oninput = (e) => { h = +e.target.value; setPlaying(false); };
  $("play").onclick = () => setPlaying(!playing);
  $("zoomIn").onclick = () => { hands = true; map.zoomIn(); }; $("zoomOut").onclick = () => { hands = true; map.zoomOut(); };

  // 손전등과 시차(소개 지도)
  const mapEl = $("map");
  const shine = (e) => {
    if (APP || mode !== "night") return;
    const r = stage.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top;
    stage.style.setProperty("--bx", `${x}px`); stage.style.setProperty("--by", `${y}px`); stage.classList.add("lit");
    const ll = map.unproject([x, y]);
    torch = { lng: ll.lng, lat: ll.lat, r: clamp(2.4 * Math.pow(2, 11 - map.getZoom()), 0.3, 3.2) };
    torchUntil = performance.now() + (e.pointerType === "touch" ? 2600 : 900);
  };
  mapEl.addEventListener("pointermove", shine); mapEl.addEventListener("pointerdown", shine);
  mapEl.addEventListener("pointerleave", () => { torchUntil = 0; });
  addEventListener("pointermove", (e) => { ptr.x = e.clientX / innerWidth; ptr.y = e.clientY / innerHeight; });
  map.on("dragstart", () => { hands = true; });

  let stageOn = true; new IntersectionObserver(([e]) => { stageOn = e.isIntersecting; }).observe(stage);
  function frame(now) {
    const dt = Math.min(0.1, (now - last) / 1000); last = now; frameNo++;
    if (APP) h = nowH();
    else if (tween) { const k = clamp((now - tween.t0) / tween.ms, 0, 1), e = 1 - Math.pow(1 - k, 3); h = tween.from + (tween.to - tween.from) * e; if (k >= 1) tween = null; }
    else if (playing) { h += (dt * (T1 - T0)) / LOOP_SECONDS; if (h > T1) h = T0; }
    if (torch && now > torchUntil) { torch = null; stage.classList.remove("lit"); }
    if (mode === "night" && !APP && !hands && !flying && !calm && !phone()) {
      const b = -10 + (ptr.x - 0.5) * 16 + Math.sin(now / 9000) * 3, p = 50 - (ptr.y - 0.5) * 9;
      map.jumpTo({ bearing: map.getBearing() + (b - map.getBearing()) * 0.04, pitch: map.getPitch() + (p - map.getPitch()) * 0.04 });
    }
    if (!document.hidden && stageOn && frameNo % (APP ? (phone() ? 4 : 2) : phone() ? 2 : 1) === 0) render(now);
    if (!document.hidden && frameNo % 2 === 0) hud();
    requestAnimationFrame(frame);
  }
  initGlass();
  map.on("load", () => { map.jumpTo({ zoom: overviewZoom() }); stage.dataset.mode = "night"; if (APP) { mode = ""; setMode(APP === "owner" ? "owner" : "late"); } initSearch(); const sq = new URLSearchParams(location.search).get("shop"); if (APP === "citizen" && sq) { const [ar, nm] = sq.split("|"); if (ALLEY[ar]) setTimeout(() => { pickAlley(ar); shopInfo(ar, nm); }, 900); } drawChips(); requestAnimationFrame(frame); });
  intro.then(() => { stage.classList.add("arrived"); });
  addEventListener("resize", () => { map.resize(); });
  window.__gy = { map, D, set: (v) => { h = v; setPlaying(false); }, select, setMode, watch, stOf, get h() { return h; } };
}
main();

// 소개: 손으로 내리다가 장 제목(01, 02 …)이 화면 위에 닿으면 한 번 멈춘다. 메뉴를 눌러 이동할 때는 멈추지 않는다
if (!APP) {
  const heads = [...document.querySelectorAll(".chapter:not(.appch) .eyebrow")].filter((e) => e.querySelector(".num"));
  const root = document.documentElement;
  let lastY = scrollY, lastInput = 0, holding = false;
  const mark = () => { lastInput = performance.now(); };
  ["wheel", "touchstart", "touchmove", "touchend", "keydown"].forEach((t) => addEventListener(t, mark, { passive: true }));
  addEventListener("scroll", () => {
    const y = scrollY;
    if (!holding && y > lastY + 1 && performance.now() - lastInput < 1500) {
      const o = (parseFloat(getComputedStyle(root).scrollPaddingTop) || 0) + 14;
      for (const h of heads) {
        const t = Math.round(h.getBoundingClientRect().top + y - o);
        if (lastY < t - 2 && y >= t - 2) {
          holding = true; root.style.overflow = "hidden"; scrollTo({ top: t, behavior: "instant" });
          setTimeout(() => { root.style.overflow = ""; holding = false; lastY = scrollY; }, 700);
          lastY = t; return;
        }
      }
    }
    if (!holding) lastY = y;
  }, { passive: true });
}
