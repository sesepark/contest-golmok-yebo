import "maplibre-gl/dist/maplibre-gl.css";
import "./style.css";
import maplibregl from "maplibre-gl";
import { MapboxOverlay } from "@deck.gl/mapbox";
import { ScatterplotLayer, PathLayer } from "@deck.gl/layers";
import { seongsuHTML, nightWindow, api, getJSON } from "./seongsu.js";
import { initGlass } from "./glass.js";
import { runIntro } from "./intro.js";

// 집계 구간: 00~06, 06~11, 11~14, 14~17, 17~21, 21~24
const HOURS = [6, 5, 3, 3, 4, 3];
const MID = [3, 8.5, 12.5, 15.5, 19, 22.5];
const BAND_LABEL = ["00~06시", "06~11시", "11~14시", "14~17시", "17~21시", "21~24시"];
const EVE = 4, NIGHT = 5;
const T0 = 6, T1 = 30, START = 18; // 아침 6시 → 다음 날 6시, 처음엔 저녁 6시부터
const LOOP_SECONDS = 48;
// 사장님이 고르는 골목: 서버의 장소 이름, 화면 이름, 상권 id
const OWNERS = [
  { area: "성수카페거리", label: "성수 카페거리", sub: "대회장 앞", id: "3110131", ll: [127.0534, 37.5426], anchor: "right" },
  { area: "건대입구역", label: "건대입구", sub: "달빛야장 1기", id: "3120053", ll: [127.0701, 37.5403], anchor: "left" },
  { area: "잠실새내역", label: "잠실새내", sub: "예선 1단계", id: "3120225", ll: [127.0826, 37.5105], anchor: "left" },
];
const UNTIL = ["23:00", "24:00", "01:00", "02:00"];
// 서울시 실시간 도시데이터 장소(대략의 중심점). 혼잡도는 서울시가 주는 4단계를 그대로 기호 하나로 보여 준다.
const PLACE_LL = {
  "성수카페거리": [127.0534, 37.5426], "잠실새내역": [127.0863, 37.5115], "뚝섬역": [127.0474, 37.5474], "서울숲공원": [127.0374, 37.5444], "건대입구역": [127.0701, 37.5403],
  "홍대 관광특구": [126.9236, 37.5563], "강남역": [127.0276, 37.4979], "명동 관광특구": [126.9853, 37.5637], "이태원 관광특구": [126.9946, 37.5345], "잠실 관광특구": [127.1, 37.5133],
  "광화문·덕수궁": [126.9769, 37.57], "왕십리역": [127.0371, 37.5612], "연남동": [126.922, 37.566], "가로수길": [127.023, 37.5207], "사당역": [126.9816, 37.4765],
  "창동 신경제 중심지": [127.0477, 37.6532], "북촌한옥마을": [126.985, 37.5826], "신촌·이대역": [126.9368, 37.5568], "용리단길": [126.972, 37.53], "압구정로데오거리": [127.04, 37.5273], "익선동": [126.9893, 37.5741],
};
const CONGEST = { "여유": "🟢", "보통": "🟡", "약간 붐빔": "🟠", "붐빔": "🔴" };
const CCLS = { "여유": "c1", "보통": "c2", "약간 붐빔": "c3", "붐빔": "c4" };
const dot = (c) => `<i class="cdot ${CCLS[c] || ""}"></i>`;
const CRANK = { "붐빔": 0, "약간 붐빔": 1, "보통": 2, "여유": 3 };
const COUPON = 10; // 골목이 확정되면 예약 손님에게 주는 할인(%)
// 시범 운영용 예시 가게(실제 가게가 아님). 골목에 약속이 n곳 모이면 앞에서부터 n곳이 '함께 열어요'가 된다
const SHOPS = {
  "성수카페거리": [["연무장 국밥", "한식", "21:00", [-90, 30]], ["뚝섬 한식당", "한식", "21:30", [60, 80]], ["밤 카페 숲", "카페", "22:00", [130, -20]], ["성수 로스터리", "카페", "21:00", [-30, -90]], ["성수 이자카야", "주점", "24:00", [-170, -40]], ["작은 와인바", "주점", "23:00", [20, 150]]],
  "건대입구역": [["건대 감자탕", "한식", "23:00", [-80, 40]], ["화양 닭갈비", "한식", "22:00", [70, 90]], ["커먼 카페", "카페", "22:00", [140, -10]], ["건대 디저트", "카페", "21:00", [-20, -100]], ["달빛 포차", "주점", "02:00", [-160, -50]], ["화양 맥주집", "주점", "24:00", [30, 160]]],
  "잠실새내역": [["새내 순대국", "한식", "22:00", [-80, 30]], ["먹자골목 고깃집", "한식", "23:00", [70, 80]], ["새내 카페", "카페", "21:00", [140, -30]], ["새내 디저트", "카페", "21:30", [-20, -100]], ["야구 끝 치킨", "주점", "24:00", [-160, -40]], ["새내 호프", "주점", "24:00", [30, 150]]],
};
// 가게 자리: 골목 길(OpenStreetMap, data/alleys.json)을 따라 고르게, 길 양쪽으로 번갈아. 길 자료가 없으면 중심에서 몇 m
const along = (path, t) => {
  const seg = path.slice(1).map((p, i) => Math.hypot((p[0] - path[i][0]) * 88000, (p[1] - path[i][1]) * 111000)), tot = seg.reduce((a, b) => a + b, 0);
  let d = t * tot;
  for (let i = 0; i < seg.length; i++) { if (d <= seg[i] || i === seg.length - 1) { const k = seg[i] ? Math.min(1, d / seg[i]) : 0, a = path[i], b = path[i + 1]; return { p: [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k], dx: (b[0] - a[0]) * 88000 / (seg[i] || 1), dy: (b[1] - a[1]) * 111000 / (seg[i] || 1) }; } d -= seg[i]; }
  return { p: path[0], dx: 1, dy: 0 };
};
const shopLL = (o, s) => {
  if (!o.path) return [o.ll[0] + (s[3][0] * 1.8) / 88000, o.ll[1] + (s[3][1] * 1.8) / 111000];
  const L = SHOPS[o.area], i = L.indexOf(s), q = along(o.path, (i + 0.5) / L.length), side = i % 2 ? 16 : -16;
  return [q.p[0] - (q.dy * side) / 88000, q.p[1] + (q.dx * side) / 111000];
};
const SHOP_Z = 14.6; // 이보다 가까이 보면 골목 대신 가게가 지도에 뜬다
const TIMES = [["21:00", "밤 9시"], ["22:00", "밤 10시"], ["23:00", "밤 11시"]];
const kst = () => new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10);
const hm = (t) => { const [hh, mm] = t.split(":").map(Number); const k = hh % 24; return `${k === 0 ? "밤 12시" : k < 6 ? `새벽 ${k}시` : `밤 ${k > 12 ? k - 12 : k}시`}${mm ? ` ${mm}분` : ""}`; };
const SEONGSU = "3110131"; // 성수동카페거리
const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
// 앱 화면의 지도는 지금 한국 시각을 따른다(아침 6시 ~ 다음 날 새벽 6시 축)
const nowH = () => { const d = new Date(Date.now() + 9 * 3600e3); const x = d.getUTCHours() + d.getUTCMinutes() / 60; return x < 6 ? x + 24 : x; };
// ?app=owner · ?app=citizen: 이야기 없이 휴대폰 앱 한 화면만 보여 준다
// ?mock=1: 발표·소개용 예시 화면. 서버에 아무것도 보내지 않고, 이 탭 안에서만 골목·예약·쿠폰이 움직인다
const MOCK = new URLSearchParams(location.search).get("mock") === "1";
const MS = localStorage; // 예시 화면 상태: 사장님 탭과 손님 탭이 같이 본다
if (MOCK && new URLSearchParams(location.search).get("reset") === "1") { MS.removeItem("gy-mock"); MS.removeItem("gy-resv-mock"); }
// 토스 미니앱(앱인토스) 빌드: npm run build:toss. 시민 앱으로 바로 열고, 소개 페이지와 시연용 버튼은 뺀다
const TOSS = import.meta.env.VITE_TOSS === "1";
const APP = (() => { const a = new URLSearchParams(location.search).get("app"); return a === "owner" || a === "citizen" ? a : TOSS ? "citizen" : null; })();
const phone = () => innerWidth <= 1040 || !!APP;
if (APP) {
  document.documentElement.classList.add("app", `app-${APP}`);
  const bar = document.getElementById("appbar"); bar.hidden = false;
  // 실제 앱처럼: 사장님 앱과 손님 앱은 서로 넘어가지 않는다(전환 탭·소개 링크 없음)
  bar.querySelector(".apptabs")?.remove(); bar.querySelector(".appabout")?.remove();
  const lg = bar.querySelector(".logo"); lg.removeAttribute("href"); lg.insertAdjacentHTML("beforeend", `<small class="appkind">${APP === "owner" ? "사장님" : ""}</small>`);
  document.title = APP === "owner" ? "골목예보 · 사장님 앱" : "골목예보 · 시민 앱";
  document.getElementById("clockTime").textContent = ""; document.getElementById("clockBand").textContent = ""; document.getElementById("clockWord").textContent = "";
  const ch = document.getElementById(APP === "owner" ? "owner" : "late");
  ch.classList.add("app-on");
  ch.querySelector("h2").innerHTML = APP === "owner" ? "사장님, 오늘 밤<br />한 시간 더 열어 볼까요?" : "오늘 밤<br />어디 갈까요?";
  ch.querySelector(".lead").innerHTML = APP === "owner"
    ? "같은 골목 가게 5곳이 모이면 함께 열어요. 안 모이면 평소대로 닫으면 돼요."
    : "늦게까지 여는 골목을 알려 드려요. 가게를 예약하면 10% 할인돼요.";
}

const $ = (id) => document.getElementById(id);
// 기기마다 무작위 id: 여러 명이 같은 와이파이로 들어와도 서버의 누르기 제한이 서로 섞이지 않게
const CID = (() => { try { let v = localStorage.getItem("gy-id"); if (!v) { v = Math.random().toString(36).slice(2, 12); localStorage.setItem("gy-id", v); } return v; } catch { return ""; } })();
const HDR = { "content-type": "application/json", "x-gy-id": CID };
const won = (v) => (v >= 1e12 ? `${(v / 1e12).toFixed(1)}조` : `${Math.round(v / 1e8).toLocaleString()}억`);
const pct = (x, d = 0) => `${(x * 100).toFixed(d)}%`;
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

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
  const [districts, summary, moon, trend, alleys] = await Promise.all(
    ["districts.json", "summary.json", "moonlight.json", "trend.json", "alleys.json"].map((f) => fetch(`${import.meta.env.BASE_URL}data/${f}`).then((r) => r.json()).catch(() => null))
  );
  for (const o of OWNERS) { const a = alleys?.[o.area]; if (a) { o.path = a.path; o.street = a.name; o.ll = along(a.path, 0.5).p; } }
  const byId = new Map();
  for (const d of districts) {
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
  return { districts, summary, moon, trend, byId, gaps, maxSr: Math.max(...districts.map((d) => d.srMax)), maxFr: Math.max(...districts.map((d) => d.frMax)), maxDens: dens[Math.floor(dens.length * 0.995)] };
}

function captionFor(h, S) {
  const sr = S.salesShare.map((v, i) => v / HOURS[i]), fr = S.flowShare.map((v, i) => v / HOURS[i]);
  const keepS = Math.round((sr[NIGHT] / sr[EVE]) * 100), keepF = Math.round((fr[NIGHT] / fr[EVE]) * 100), dawnS = Math.round((sr[0] / sr[EVE]) * 100);
  const x = h % 24;
  if (x >= 6 && x < 11) return `아침. 거리가 깨어나고 가게가 문을 엽니다.<small>기둥은 가게 매출, 푸른 빛은 거리의 사람</small>`;
  if (x >= 11 && x < 14) return `점심. 서울 가게 매출이 <em>가장 높은</em> 시간입니다.<small>기둥은 가게 매출, 푸른 빛은 거리의 사람</small>`;
  if (x >= 14 && x < 17) return `오후 4시. 골목예보가 사장님께 <em class="p">오늘 밤 예보</em>를 보냅니다.`;
  if (h < 20.2) return `저녁 7시. 거리도 가게도 <em>붐비는</em> 시간입니다.<small>기둥은 가게 매출, 푸른 빛은 거리의 사람</small>`;
  if (h < 21.6) return `밤 9시. <em>가게 불</em>이 꺼지기 시작합니다.`;
  if (h < 24) return `사람은 저녁의 <em class="p">${keepF}%</em>인데, 매출은 <em>${keepS}%</em>만 발생합니다.<small><em class="g">붉은 고리</em>가 서울 밤의 빈칸입니다</small>`;
  if (h % 24 < 3) return `자정. 불이 남은 곳은 <em>홍대, 강남, 건대, 이태원</em> 몇 곳뿐입니다.`;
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
  $("hKeepF").textContent = `${Math.round((fr[NIGHT] / fr[EVE]) * 100)}%`;
  $("hKeepS").textContent = `${Math.round((sr[NIGHT] / sr[EVE]) * 100)}%`;
  $("nDistricts").textContent = S.districts.toLocaleString();
  const mk = S.byType["전통시장"], ss = D.byId.get(SEONGSU), kd = D.byId.get("3120053");
  const sleeping = D.districts.filter((d) => d.ranked && d.sleep > 0).length;
  $("stats").innerHTML = `
    <div class="stat reveal"><span>전통시장 ${mk.n}곳 · 밤 9시 이후 매출 비중</span><b><em data-to="${mk.nightSalesShare * 100}" data-dec="1" data-suf="%">0%</em></b><small>같은 시간 유동인구 비중은 ${pct(mk.nightFlowShare, 1)}입니다. 달빛야장이 시장과 골목을 고르는 이유입니다.</small></div>
    <div class="stat reveal" style="--d:45ms"><span>성수동 카페거리 · 저녁 → 밤 9시 이후 매출 비중</span><b>${pct(ss.sShare[EVE], 1)}<i>→</i><em class="c-gap" data-to="${ss.sShare[NIGHT] * 100}" data-dec="1" data-suf="%">0%</em></b><small>두 정거장 옆 건대입구역은 밤 9시 이후에도 ${pct(kd.sShare[NIGHT], 1)}입니다.</small></div>
    <div class="stat reveal" style="--d:90ms"><span>서울 상권 ${sleeping}곳의 잠자는 밤 매출</span><b><em data-to="${Math.round(S.sleepTotal / 1e8)}" data-suf="억 원">0</em></b><small>저녁 매출이 밤 유동인구만큼, 서울 중간 수준으로만 이어져도 한 해에 생기는 매출입니다.</small></div>`;
  for (const em of document.querySelectorAll("#stats em")) em.style.fontStyle = "normal";

  // 5년 추세
  const ys = D.trend.years, W = 520, H = 170, bw = W / ys.length, mx = Math.max(...ys.map((v) => v.share[NIGHT]));
  const peak = ys.reduce((a, b) => (b.share[NIGHT] > a.share[NIGHT] ? b : a)), lastY = ys[ys.length - 1];
  $("trend").innerHTML = `
    <h4>밤 매출 비중이 ${lastY.year - peak.year}년째 줄고 있습니다</h4>
    <p>서울 상권의 밤 9시~자정 매출 비중. ${peak.year}년 ${pct(peak.share[NIGHT], 1)}까지 올랐다가 ${lastY.year}년 ${pct(lastY.share[NIGHT], 1)}로 내려왔습니다.</p>
    <svg viewBox="0 0 ${W} ${H}" role="img" aria-label="연도별 밤 매출 비중">
      ${ys.map((v, i) => { const hgt = (v.share[NIGHT] / mx) * (H - 54); const on = v.year === peak.year; return `<rect x="${i * bw + bw * 0.2}" y="${H - 26 - hgt}" width="${bw * 0.6}" height="${hgt}" rx="8" fill="${on ? "#2855f3" : "#e8efff"}"/><text x="${i * bw + bw / 2}" y="${H - 34 - hgt}" text-anchor="middle" font-size="15" font-weight="900" fill="${on ? "#2855f3" : "#20242b"}" letter-spacing="-0.5">${(v.share[NIGHT] * 100).toFixed(1)}%</text><text x="${i * bw + bw / 2}" y="${H - 6}" text-anchor="middle" font-size="12" font-weight="700" fill="#69717f">${v.year}</text>`; }).join("")}
    </svg>
    <p class="fine">2021년은 영업시간 제한이 있던 해입니다. 전통시장은 같은 기간 ${ys.map((v) => (v.byType["전통시장"] * 100).toFixed(1)).join(" → ")}%.</p>`;

  // 달빛야장 2기 후보: 1기와 같은 잣대로 비교해 후보가 왜 타당한지 보여 준다
  function pickCompare() {
    const E = NIGHT - 1, avgOf = (L, f) => L.reduce((t, d) => t + f(d), 0) / L.length;
    const one = D.moon.sites.map((m) => D.byId.get(m.district)), two = D.gaps.slice(0, 10);
    const rows = [["1기 6곳", one, "m"], ["2기 후보 10곳", two, "g"]].map(([name, L, c]) => ({ name, c,
      ppl: avgOf(L, (d) => d.fShare[NIGHT] / 3 / (d.fShare[E] / 4)), sal: avgOf(L, (d) => d.sShare[NIGHT] / 3 / (d.sShare[E] / 4)), room: avgOf(L, (d) => d.sleepFood) }));
    const bar = (v, cls) => `<span class="cbar ${cls}"><i style="width:${Math.min(100, v * 100).toFixed(0)}%"></i><b>${Math.round(v * 100)}%</b></span>`;
    return `<div class="compare glass light reveal">
      <h4>1기와 같은 잣대로 재 보면</h4>
      <div class="crow chead"><span></span><span>밤 사람<small>저녁 대비</small></span><span>밤 매출<small>저녁 대비</small></span><span>늘릴 수 있는 밤 외식 매출<small>한 곳 평균, 1년</small></span></div>
      ${rows.map((r) => `<div class="crow ${r.c}"><span class="cname">${r.name}</span>${bar(r.ppl, "p")}${bar(r.sal, "s")}<span class="croom">${(r.room / 1e8).toFixed(1)}억 원</span></div>`).join("")}
      <p>1기는 밤에도 매출이 저녁의 ${Math.round(rows[0].sal * 100)}%가 나오는 골목이라 더 늘릴 여지가 작습니다. 2기 후보는 사람은 비슷하게 있는데 매출은 ${Math.round(rows[1].sal * 100)}%에 그쳐, 늘릴 수 있는 매출이 한 곳에 ${Math.round(rows[1].room / rows[0].room)}배 큽니다.</p>
    </div>`;
  }
  // 달빛야장 2기 후보
  const avg = S.salesShare[NIGHT];
  $("pickLead").innerHTML = `1기 6곳은 대부분 이미 밤이 밝은 골목이었고, 시범 운영에서 매출이 건대 32%, 사당 20%, 신사 5% 늘었습니다. 서울 상권의 밤 9시 이후 매출 비중은 평균 <b>${pct(avg, 1)}</b>입니다. 2기 10곳은 밤에도 사람은 많은데 문 연 가게가 적은 골목에서 고르자는 제안입니다.`;
  const li = (d, i) => `<li data-id="${d.id}"><span class="n">${i + 1}</span><span><b>${d.name}</b><small>${d.gu} · 밤 9시 이후 매출 ${pct(d.sShare[NIGHT], 1)}</small></span><span class="v">${won(d.sleepFood)}<small>잠자는 밤 매출</small></span></li>`;
  const moonLi = D.moon.sites.map((m) => { const d = D.byId.get(m.district); return `<li class="m" data-id="${d.id}"><span class="n">☾</span><span><b>${m.name}</b><small>${m.gu}${m.match === "추정" ? " · 가장 가까운 상권 기준" : ""}${m.pilot ? ` · 시범 매출 ${m.pilot}` : ""}</small></span><span class="v">${pct(d.sShare[NIGHT], 1)}<small>밤 9시 이후 매출</small></span></li>`; }).join("");
  $("pickBody").innerHTML = `
    ${pickCompare()}
    <h4 class="sub">2기 후보 10곳 · 밤에도 사람은 많은데 외식 매출이 적은 골목</h4>
    <ol class="rank reveal">${D.gaps.slice(0, 10).map(li).join("")}</ol>
    <h4 class="sub">1기 달빛야장 6곳</h4>
    <ol class="rank reveal">${moonLi}</ol>`;

  $("bizBody").innerHTML = `
    <div class="bizgrid">
      <article class="bizcard glass light reveal"><span class="who">사장님</span><b>무료</b><p>오늘 밤 예상 매출, 골목 5곳 같이 열기, 오겠다는 손님 수. 예약 손님 10% 할인은 사장님 몫이지만, 재료비 약 41%를 빼면 할인 후에도 매출의 약 절반이 남습니다(추정).</p><small>유료 월 9,900원: 7일 예보, 재료 발주량과 아르바이트 시간 추천</small></article>
      <article class="bizcard glass light reveal" style="--d:60ms"><span class="who">구청 · 서울시</span><b>켜진 골목만큼 성과형</b><p>연장이 확정된 골목·시간만큼 냅니다. 효과는 연장한 날 카드 결제를 지난주 같은 요일과 비교해 다음 날 아침 보고합니다. 달빛야장 후보 고르기와 청결·안전 인력 배치도 함께.</p><small>기본 운영 화면 연 3,000만 원 + 확정 골목·시간 정산</small></article>
      <article class="bizcard glass light reveal" style="--d:120ms"><span class="who">공연장 · 구단 · 카드사</span><b>관객 연결 · 데이터</b><p>공연·경기가 끝나기 30분 전, 퇴장하는 관객에게 문 연 골목과 쿠폰을 보냅니다. 1천 명 이상 공연은 퇴장 분산이 필요해서, 그 인파가 골목 매출이 됩니다. 카드사는 캐시백을 직접 내지 않고, 결제 데이터와 앱 쿠폰 노출로 참여합니다.</p><small>구단 시즌 라이선스 1,000만 원, 쓰인 쿠폰당 정산. 할인은 원래 닫았을 시간에 파는 사장님 몫</small></article>
    </div>
    <h4 class="sub">PoC 일정</h4>
    <ol class="steps reveal">
      <li><b>2027년 2월</b><span>달빛야장 2기 공모에 맞춰 후보 지도와 근거를 서울시·자치구에 제공</span></li>
      <li><b>2027년 4월</b><span>잠실새내 먹자골목 30곳에서 4주. 프로야구 개막에 맞춰 경기 종료 예보부터</span></li>
      <li><b>2027년 하반기</b><span>달빛야장 2기 상권에 운영 화면. 효과는 실시간 카드 결제로 매주 확인</span></li>
    </ol>
    <p class="fine">요금과 일정은 예선 기획안의 가정입니다(2028년 매출 약 5,566만 원).</p>`;

  $("proofBody").innerHTML = `
    <table class="src reveal">
      <tr><th>자료</th><th>출처</th><th>여기서 쓴 곳</th></tr>
      <tr><td>상권별 시간대 매출</td><td>서울 열린데이터광장 추정매출-상권(OA-15572), 2021~2025년</td><td>가게 불빛, 밤 매출 비중, 5년 추세</td></tr>
      <tr><td>상권별 시간대 유동인구</td><td>길단위인구-상권(OA-15568)</td><td>거리의 사람, 빈칸 계산</td></tr>
      <tr><td>상권 경계 ${S.districts.toLocaleString()}곳</td><td>영역-상권(OA-15560)</td><td>지도</td></tr>
      <tr><td>사장님 예상 매출</td><td>추정매출(OA-15572) ÷ 점포-상권(OA-15577), 2025년 4분기</td><td>업종별 가게 한 곳의 하루 매출 = 분기 매출 ÷ 점포 수 ÷ 92일 × 요일 비중. 밤 한 시간 = 21~24시 매출 ÷ 점포 수 ÷ 92일 ÷ 3. 밤에 닫은 가게까지 나누므로 보수적인 값. 인건비는 2026년 최저임금 10,320원</td></tr>
      <tr><td>실시간 인구·카드 결제</td><td>실시간 도시데이터(OA-21285): KT 인구, 신한카드 결제</td><td>오늘 밤 성수, 사장님 예보. 5분마다 직접 기록</td></tr>
      <tr><td>한 골목 그림</td><td>Google Gemini(Nano Banana) 생성</td><td>설명용 예시 장면. 저녁 8시·밤 11시 두 장을 만들어 가게 불빛만 레이어로 분리</td></tr>
      <tr><td>1기 시범 성과</td><td>서울시 발표(2026-12-15)</td><td>운영 직전 같은 요일 대비 매출: 건대 +32%, 사당 +20%, 신사 +5%</td></tr>
      <tr><td>사장님이 일찍 닫는 이유</td><td>농식품부 2025 외식업체 경영실태조사, 한국경제(2026-07), 한경협 자영업자 조사(2025), 근로기준법 제56조</td><td>12시간 미만 영업 53.5%→68.6%. 숙박·음식점업 64.2%가 최저임금 부담. 5인 이상 사업장은 22시 이후 임금 50% 가산</td></tr>
      <tr><td>같이 열기(정족수)</td><td>Tabarrok(1998) 조건부 성사 계약, 런던 Night Time Enterprise Zone 평가(2024)</td><td>일정 수가 모여야 성사되는 약속은 혼자 먼저 나서는 위험을 없앱니다. 런던은 번화가 단위로 야간 영업을 지원해 가게 65곳이 함께 영업시간을 늘렸고, 저녁 6~9시 소비가 전년보다 최대 70% 늘었습니다(런던시청, 2024-02-28)</td></tr>
      <tr><td>시간대 할인 예약</td><td>Eatigo(동남아, The Edge Malaysia 2018·eatigo.com)</td><td>빈 시간 좌석에 할인 예약을 붙여 그 시간 매출이 평균 약 30% 늘었습니다. 식당 4,000곳 이상, 누적 500만 명 이상</td></tr>
      <tr><td>관객 연결·선결제</td><td>고양시 공연 쿠폰북(2025), 서울 달빛상품권(2026-10)</td><td>공연 관객 쿠폰에 업소 38곳 참여. 달빛상품권은 17~24시 결제, 10% 할인. 데모의 예약과 할인은 돈이 오가지 않는 약속입니다</td></tr>
      <tr><td>초기 유입</td><td>서울시 실시간 도시데이터 혼잡도 4단계, 토스 앱인토스(2026-08), 손목닥터9988 밤 산책 챌린지(2026-10), 달빛야장 6곳</td><td>가입자가 0명이어도 혼잡도 지도와 예상 매출은 공공데이터만으로 작동합니다. 사람은 이미 큰 서비스(토스 3,000만, 손목닥터 303만)와 상인회에서 빌려 옵니다</td></tr>
      <tr><td>할인 여력·카드사</td><td>2025 외식업체 경영실태조사(식재료비 40.7%), 금융위 우대수수료(2025-02, 영세 0.4%), 2014 송파구 티켓 할인</td><td>10% 할인해도 재료비를 빼면 매출의 약 절반이 남습니다(추정). 카드사는 우대수수료 구조상 캐시백을 직접 낼 이유가 약해 데이터·쿠폰 노출로만 참여합니다</td></tr>
      <tr><td>오늘의 공연·행사</td><td>문화행사 정보(OA-15486)</td><td>사장님 예보의 '근처 행사가 끝나는 시각'. 행사 시간은 글로 적혀 있어 끝나는 시각은 추정</td></tr>
      <tr><td>가게 열림·닫힘</td><td>골목 불빛 조사(직접 걸으며 기록)</td><td>영업시간은 공공데이터에 없어 직접 셉니다</td></tr>
      <tr><td>달빛야장 시범 결과</td><td>서울시 보도자료 2026-12-15</td><td>1기 6곳, 매출 최대 32% 증가</td></tr>
    </table>
    <div class="panel reveal"><h4>빈칸을 재는 방법</h4><p>잠자는 밤 매출 = 저녁 매출 × (밤 유동인구 ÷ 저녁 유동인구) × 서울 중간 유지율 ${S.medianKeep} − 실제 밤 매출. 0보다 작으면 0으로 둡니다. 저녁은 17~21시, 밤은 21~24시입니다.</p></div>
    <div class="panel reveal"><h4>알고 있는 한계</h4><ul class="limits">
      <li>유동인구에는 그 동네에 사는 사람도 들어 있습니다. 그래서 절대 인원수는 쓰지 않고 시간대 사이의 비율만 씁니다.</li>
      <li>추정매출은 카드 결제를 바탕으로 한 추정값이고 분기 단위입니다. 오늘의 상황은 실시간 도시데이터로 따로 봅니다.</li>
      <li>실시간 결제는 신한카드 내국인 결제 기준이라 전체 매출보다 작습니다. 그래서 금액 대신 저녁 대비 비율을 봅니다.</li>
      <li>상권 경계와 달빛야장 구역은 정확히 같지 않습니다. 후보 순위는 현장 조사와 주민 의견으로 다시 걸러야 합니다.</li>
    </ul></div>`;
}

async function main() {
  const loading = load();
  const intro = runIntro(loading, document.getElementById("moon"));
  const D = await loading;
  buildStory(D);
  const stage = $("stage");
  const map = new maplibregl.Map({
    container: "map", style: "https://tiles.openfreemap.org/styles/dark",
    center: [126.99, 37.548], zoom: 10.4, pitch: 50, bearing: -10, minZoom: 9, maxZoom: 16.5, maxPitch: 70,
    attributionControl: false, scrollZoom: false, cooperativeGestures: phone(),
    locale: { "CooperativeGesturesHandler.MobileHelpText": "두 손가락으로 지도를 움직여요", "CooperativeGesturesHandler.WindowsHelpText": "Ctrl을 누른 채 스크롤하면 확대돼요", "CooperativeGesturesHandler.MacHelpText": "⌘을 누른 채 스크롤하면 확대돼요" }, maxBounds: [[126.4, 37.2], [127.6, 37.9]],
  });
  const paints = []; let dayNow = -1;
  map.on("style.load", () => {
    const P = (id, prop, night, day) => paints.push({ id, prop, night, day });
    for (const l of map.getStyle().layers) {
      try {
        const major = /motorway|trunk|primary|rail/.test(l.id);
        if (l.type === "background") P(l.id, "background-color", "#0b1e55", "#eef2f8");
        else if (l.type === "fill" && /water/.test(l.id)) P(l.id, "fill-color", "#071338", "#c3d5f2");
        else if (l.type === "fill" && /building/.test(l.id)) map.setLayoutProperty(l.id, "visibility", "none");
        else if (l.type === "fill") { P(l.id, "fill-color", "#0d2362", "#e2e8f1"); P(l.id, "fill-opacity", 0.5, 0.7); }
        else if (l.type === "line") { P(l.id, "line-color", /water/.test(l.id) ? "#071338" : "#3a57ad", /water/.test(l.id) ? "#c3d5f2" : "#ffffff"); P(l.id, "line-opacity", major ? 0.26 : 0.1, major ? 1 : 0.75); }
        else if (l.type === "symbol") { P(l.id, "text-color", "#b7c7f6", "#4c5a74"); P(l.id, "text-halo-color", "#0b1e55", "#ffffff"); P(l.id, "text-opacity", l.id.includes("place") ? 0.6 : 0.2, l.id.includes("place") ? 0.85 : 0.5); }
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
  let torch = null, torchUntil = 0, hands = false, flying = false, wish = {}, wishTotal = 0, pulseAt = {}, opened = new Set();
  let OM = null, ind = "CS100001", ownerOk = false, ownerSig = "", opens = { Q: 5, total: 0, byArea: {}, go: {}, recent: [] }, events = [], ownerArea = OWNERS[0].area, until = "24:00", tween = null;
  const myKeys = MOCK ? (JSON.parse(MS.getItem("gy-mock") || "{}").keys || {}) : (() => { try { return JSON.parse(sessionStorage.getItem("gy-open") || "{}"); } catch { return {}; } })();
  const ptr = { x: 0.5, y: 0.5 };
  const overviewZoom = () => clamp(Math.log2(stage.clientWidth / 760) + 10.75, 9.4, 11.4);

  /** 손전등: 포인터 근처 골목은 저녁의 불빛을 되찾는다. 0~1 */
  function lift(d) {
    if (!torch) return 0;
    const dx = (d.lon - torch.lng) * 88, dy = (d.lat - torch.lat) * 111, r = torch.r;
    const q = 1 - Math.sqrt(dx * dx + dy * dy) / r;
    return q <= 0 ? 0 : q * q * (3 - 2 * q);
  }
  const litOf = (d) => { const base = rateAt(d.sr, h) / d.srMax; const k = lift(d); return k ? base + (1 - base) * k : base; };

  function render(now) {
    const pulse = (Math.sin(now / 380) + 1) / 2;
    const nightBlue = h < 19.5 ? 0.25 : h < 22 ? 0.25 + 0.75 * ((h - 19.5) / 2.5) : 1;
    const nightK = h < 21 ? 0 : h < 21.8 ? (h - 21) / 0.8 : h < 24 ? 1 : Math.max(0.35, 1 - (h - 24) / 2);
    const z = map.getZoom(), far = clamp(1 - (z - 11.6) / 1.6, 0, 1), elev = clamp(Math.pow(2, 11.4 - z), 0.1, 1);
    const tk = torch ? `${torch.lng.toFixed(4)},${torch.lat.toFixed(4)}` : "";
    const wished = !APP && (mode === "late" || mode === "night") ? D.districts.filter((d) => wish[d.id]) : [];
    const day = dayOf(h) > 0.5, blend = day ? { depthWriteEnabled: false } : additive;
    const openDs = OWNERS.filter((o) => opens.byArea[o.area]?.ok).map((o) => ({ ...o, n: opens.byArea[o.area].n }));
    overlay.setProps({ layers: [
      new ScatterplotLayer({ id: day ? "spill-d" : "spill", data: APP ? [] : D.districts, parameters: blend, getPosition: (d) => [d.lon, d.lat],
        getRadius: (d) => 140 + 1100 * Math.sqrt(d.srMax / D.maxSr), getFillColor: (d) => day ? [242, 145, 10, 34 * far * Math.pow(litOf(d), 1.5)] : [255, 160, 60, 72 * far * Math.pow(litOf(d), 1.5)],
        radiusUnits: "meters", radiusMaxPixels: 46, updateTriggers: { getFillColor: [h, tk, far] } }),
      new ScatterplotLayer({ id: day ? "people-d" : "people", data: APP ? [] : D.districts, parameters: blend, getPosition: (d) => [d.lon, d.lat],
        getRadius: (d) => 90 + 900 * Math.sqrt(rateAt(d.fr, h) / D.maxFr), getFillColor: (d) => day ? [40, 85, 243, 34 * far * (rateAt(d.fr, h) / d.frMax)] : [120, 165, 255, (14 + 66 * nightBlue) * far * (rateAt(d.fr, h) / d.frMax)],
        radiusUnits: "meters", radiusMaxPixels: 40, updateTriggers: { getRadius: h, getFillColor: [h, far] } }),
      // 상권마다 불빛 하나(면 대신 점): 크기는 매출 밀도, 밝기는 그 시각의 매출. 앱 화면에서는 골목만 남기고 뺀다
      new ScatterplotLayer({ id: "sales", data: APP ? [] : D.districts, parameters: blend, pickable: true, getPosition: (d) => [d.lon, d.lat],
        getRadius: (d) => 60 + 260 * Math.sqrt(Math.min(1, d.dens / D.maxDens)), radiusUnits: "meters", radiusMinPixels: 1.6, radiusMaxPixels: 16,
        getFillColor: (d) => { const lit = Math.min(1, litOf(d));
          if (selected === d.id) return [255, 255, 255, 250];
          if (opened.has(d.id)) return [255, 214, 120, 250 * (0.75 + 0.25 * pulse)];
          return day ? [235, 120 + 50 * lit, 20 + 30 * lit, 30 + 200 * lit * lit] : [255, 150 + 50 * lit, 50 + 60 * lit * lit, 20 + 235 * lit * lit]; },
        updateTriggers: { getFillColor: [h, tk, selected, opened.size, opened.size ? now : 0, day] },
        onClick: ({ object }) => object && select(object.id) }),
      new ScatterplotLayer({ id: "gap", data: nightK > 0 && mode !== "late" && mode !== "owner" ? D.gaps : [], parameters: additive, stroked: true, filled: true, getPosition: (d) => [d.lon, d.lat],
        getRadius: (d) => (240 + 520 * Math.sqrt(d.sleepFood / D.gaps[0].sleepFood)) * (0.75 + 0.5 * pulse),
        getFillColor: [255, 70, 100, 30 * nightK], getLineColor: [255, 107, 125, 255 * nightK * (1 - 0.6 * pulse)],
        lineWidthUnits: "pixels", getLineWidth: 2, radiusUnits: "meters", radiusMaxPixels: 54, pickable: true,
        updateTriggers: { getRadius: now, getFillColor: nightK, getLineColor: now }, onClick: ({ object }) => object && select(object.id) }),
      new ScatterplotLayer({ id: "wish", data: wished, parameters: additive, stroked: true, filled: true, getPosition: (d) => [d.lon, d.lat],
        getRadius: (d) => { const fresh = clamp(1 - (now - (pulseAt[d.id] || 0)) / 1600, 0, 1); return (160 + 130 * Math.sqrt(wish[d.id])) * (1 + 1.6 * fresh); },
        getFillColor: [200, 220, 255, mode === "late" ? 120 : 50], getLineColor: [255, 255, 255, mode === "late" ? 230 : 90],
        lineWidthUnits: "pixels", getLineWidth: 2, radiusUnits: "meters", radiusMinPixels: 5, radiusMaxPixels: 60,
        updateTriggers: { getRadius: now, getFillColor: mode, getLineColor: mode } }),
      // 시민: 서울 실시간 혼잡도 4단계를 장소마다 빛 번짐으로. 사장님: 주변 장소의 1시간 사이 흐름(파랑 늘어남, 빨강 줄어듦)
      new ScatterplotLayer({ id: "crowd", data: mode === "late" && APP && !shopZoom ? crowd() : mode === "owner" && APP ? nearData() : [], parameters: { depthWriteEnabled: false }, stroked: true, filled: true,
        getPosition: (x) => PLACE_LL[x.area], getRadius: (x) => (mode === "late" ? 450 + 1300 * Math.sqrt((x.pMax || 0) / 120000) : 220 + 700 * Math.sqrt((x.pMax || 0) / 120000)) * (x.area === ownerArea && mode === "owner" ? 0.6 : 1) * (0.94 + 0.06 * pulse),
        getFillColor: (x) => [...x.rgb, mode === "late" ? (day ? 110 : 140) : (day ? 70 : 95)], getLineColor: (x) => [...x.rgb, 230], lineWidthUnits: "pixels", getLineWidth: 1.5,
        radiusUnits: "meters", radiusMinPixels: mode === "late" ? 14 : 9, radiusMaxPixels: 110, updateTriggers: { getRadius: [now, mode], getFillColor: [day, mode] } }),
      // 골목예보 골목: 실제 길을 따라 선을 긋는다
      new PathLayer({ id: "alley-mine", data: APP === "owner" ? OWNERS.filter((o) => o.path && o.area === ownerArea && !opens.byArea[o.area]?.ok) : [], parameters: { ...additive, depthCompare: "always" }, getPath: (o) => o.path, getColor: [80, 140, 255, 70],
        widthUnits: "meters", getWidth: 46, widthMinPixels: 10, capRounded: true, jointRounded: true }),
      new PathLayer({ id: "alley-glow", data: APP ? OWNERS.filter((o) => o.path && opens.byArea[o.area]?.ok) : [], parameters: { ...additive, depthCompare: "always" }, getPath: (o) => o.path, getColor: [255, 180, 80, 90 + 50 * pulse],
        widthUnits: "meters", getWidth: 46, widthMinPixels: 10, capRounded: true, jointRounded: true, updateTriggers: { getColor: now } }),
      new PathLayer({ id: "alley", data: APP ? OWNERS.filter((o) => o.path) : [], parameters: { depthWriteEnabled: false, depthCompare: "always" }, getPath: (o) => o.path,
        getColor: (o) => { const a = opens.byArea[o.area]; return a?.ok ? [255, 190, 90, 255] : a?.n ? [49, 110, 246, 245] : [140, 205, 255, 220]; }, // 열림 주황 · 모으는 중 파랑 · 아직 하늘색
        widthUnits: "meters", getWidth: (o) => (mode === "owner" && o.area === ownerArea ? 18 : 12), widthMinPixels: 3, capRounded: true, jointRounded: true,
        pickable: true, onClick: ({ object }) => object && APP === "citizen" && (openAlley = object.area, drawLate(), fly({ center: object.ll, zoom: innerWidth < 960 ? 15.3 : 16, pitch: 35 })), updateTriggers: { getColor: [JSON.stringify(opens.byArea)], getWidth: [mode, ownerArea] } }),
      new ScatterplotLayer({ id: "open", data: mode === "late" || mode === "owner" || mode === "biz" ? openDs : [], parameters: additive, stroked: true, filled: true, getPosition: (o) => o.ll,
        getRadius: (o) => (260 + 120 * Math.sqrt(o.n)) * (1 + 0.35 * pulse), getFillColor: [255, 190, 90, 70], getLineColor: [255, 214, 140, 255 * (1 - 0.5 * pulse)],
        lineWidthUnits: "pixels", getLineWidth: 2.5, radiusUnits: "meters", radiusMinPixels: 10, radiusMaxPixels: 80, updateTriggers: { getRadius: now, getLineColor: now } }),
    ] });
  }

  const CRGB = { "여유": [31, 191, 106], "보통": [245, 196, 0], "약간 붐빔": [255, 138, 31], "붐빔": [240, 68, 82] };
  const crowd = () => (live?.areas || []).filter((x) => PLACE_LL[x.area] && CRGB[x.congest]).map((x) => ({ ...x, rgb: CRGB[x.congest] }));
  const nearData = () => NEAR.filter((a) => a !== ownerArea).map((a) => liveOf(a)).filter((x) => x && PLACE_LL[x.area]).map((x) => { const d = trend[x.area]?.d; return { ...x, rgb: d == null ? CRGB[x.congest] || [150, 160, 175] : d >= 0.02 ? [49, 130, 246] : d <= -0.02 ? [240, 68, 82] : [150, 160, 175] }; });
  function setRoll(el, text) { if (el.textContent === text) return; el.textContent = text; if (!calm) { el.classList.remove("turn"); void el.offsetWidth; el.classList.add("turn"); } }
  function hud() {
    const hh = h % 24;
    $("clockTime").textContent = `${String(Math.floor(hh)).padStart(2, "0")}:${String(APP ? Math.floor((hh % 1) * 60 + 1e-6) : Math.floor((hh % 1) * 6) * 10).padStart(2, "0")}`;
    setRoll($("clockWord"), wordOf(h));
    $("clockBand").textContent = APP ? "지금" : `${BAND_LABEL[bandOf(h)]} 집계`;
    const sr = D.summary.salesShare.map((v, i) => v / HOURS[i]), fr = D.summary.flowShare.map((v, i) => v / HOURS[i]);
    const p = rateAt(fr, h) / fr[EVE], s = rateAt(sr, h) / sr[EVE];
    $("mPeople").textContent = `${Math.round(p * 100)}%`; $("mSales").textContent = `${Math.round(s * 100)}%`;
    $("barPeople").style.width = `${Math.min(100, p * 100)}%`; $("barSales").style.width = `${Math.min(100, s * 100)}%`;
    const c = captionFor(h, D.summary);
    if ($("caption").dataset.c !== c) { $("caption").dataset.c = c; $("caption").innerHTML = c; }
    // 해와 달의 자리: 호 위를 아침 6시→다음 날 6시로 지난다
    const dk = dayOf(h); paintDay(dk);
    const t = (h - T0) / (T1 - T0), sky = $("sky"), arcTop = phone() ? 10 : 16, arcH = phone() ? 54 : 84;
    const yv = (1 - t) * (1 - t) * 28 + 2 * (1 - t) * t * -18 + t * t * 28;
    $("moon").style.left = `${4 + 92 * t}%`; $("moon").style.top = `${arcTop + (yv / 30) * arcH}px`;
    sky.style.setProperty("--night", clamp((h - 18) / 3, 0, 1).toFixed(2)); sky.style.setProperty("--day", dk.toFixed(2));
    $("scrub").value = h;
  }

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
    document.querySelectorAll(".rank li").forEach((el) => el.classList.toggle("on", el.dataset.id === id));
  }
  function setPlaying(v) { playing = v; $("play").textContent = playing ? "멈춤" : "재생"; }
  function fly(opts) { flying = true; hands = false; map.flyTo({ duration: calm ? 0 : 1700, ...opts }); map.once("moveend", () => { flying = false; }); }
  function goTo(id) { const d = D.byId.get(id); fly({ center: [d.lon, d.lat], zoom: 13.8, pitch: 58 }); select(id); }

  // 여기도 열어 주세요 · 오늘 늦게까지 여는 골목
  async function refreshWish() { try { const j = await getJSON(`${api()}/api/wish`, 5000); const now = performance.now(); for (const k in j.wish) if (j.wish[k] !== wish[k]) pulseAt[k] = now; wish = j.wish; wishTotal = j.total; drawLate(); } catch { drawLate(true); } }
  // 예시 화면용 가짜 집계(서버와 같은 모양으로 돌려준다)
  const mk = MOCK && JSON.parse(MS.getItem("gy-mock") || "null") || { list: { "건대입구역": [5, "24:00"], "성수카페거리": [3, "24:00"], "잠실새내역": [5, "01:00"] }, go: { "건대입구역": 23, "성수카페거리": 12, "잠실새내역": 8 } };
  const mockView = () => (MS.setItem("gy-mock", JSON.stringify({ ...mk, my: [...myGo], keys: myKeys })), { Q: 5, byArea: Object.fromEntries(Object.entries(mk.list).map(([a, [n, l]]) => [a, { n, demo: 0, latest: l, ok: n >= 5 }])), go: { ...mk.go }, recent: [] });
  async function refreshOpens() {
    resv = loadResv();
    if (MOCK) { try { const st = JSON.parse(MS.getItem("gy-mock") || "null"); if (st) { mk.list = st.list; mk.go = st.go; for (const k in myKeys) if (!st.keys?.[k]) delete myKeys[k]; Object.assign(myKeys, st.keys || {}); } } catch {} return setOpens(mockView()); }
    try { setOpens(await getJSON(`${api()}/api/open`, 5000)); } catch {}
  }
  function setOpens(j) {
    opens = { ...j, byArea: j?.byArea || {}, go: j?.go || {} }; opened = new Set(OWNERS.filter((o) => opens.byArea[o.area]?.ok).map((o) => o.id));
    const wasOk = ownerOk; ownerOk = !!opens.byArea[ownerArea]?.ok;
    drawLate(); if (mode === "late" || mode === "owner" || mode === "biz") drawPins();
    const sig = JSON.stringify([opens.byArea[ownerArea], opens.go?.[ownerArea]]), changed = sig !== ownerSig; ownerSig = sig;
    if (mode === "owner" && changed && !document.querySelector("#ownerBody button:disabled")) { drawOwner(); if (ownerOk && !wasOk && myKeys[ownerArea]) tweenTo(23.5, 2.6); }
  }
  const Qn = () => opens.Q || 5;
  const myGo = MOCK ? new Set(mk.my || ["건대입구역"]) : new Set((() => { try { return JSON.parse(sessionStorage.getItem("gy-go") || "[]"); } catch { return []; } })());
  const qbar = (n) => `<span class="qbar"><i style="width:${Math.min(100, (n / Qn()) * 100).toFixed(0)}%"></i></span>`;
  const liveOf = (area) => (live?.areas || []).find((x) => x.area === area);
  // 서비스 골목: 열리면 🌙, 모으는 중이면 ⏳(혼잡도 색과 헷갈리지 않게)
  const emo = (area) => (opens.byArea[area]?.ok ? "🌙" : OWNERS.some((o) => o.area === area) ? "⏳" : CONGEST[liveOf(area)?.congest] || "⚪");
  const RKEY = MOCK ? "gy-resv-mock" : "gy-resv";
  const loadResv = () => { try { const j = JSON.parse(localStorage.getItem(RKEY) || "null"); return j && j.date === kst() ? j.list : []; } catch { return []; } };
  if (MOCK && !localStorage.getItem(RKEY)) localStorage.setItem(RKEY, JSON.stringify({ date: kst(), list: [{ id: "demo1", area: "건대입구역", shop: "건대 감자탕", time: "22:00", people: 2 }] }));
  let resv = loadResv();
  let openAlley = null, lateSig = "", sheet = null;
  const saveResv = () => { try { localStorage.setItem(RKEY, JSON.stringify({ date: kst(), list: resv })); } catch {} };
  const ownerShopOf = (area) => { const k = OM?.areas[area]?.inds?.[ind]?.name || "한식"; return (SHOPS[area].find((x) => x[1] === k) || SHOPS[area][0])[0]; };
  // 약속한 가게: 사장님이 약속했으면 그 가게부터, 나머지는 목록 순서대로 n곳
  const joinedOf = (area) => {
    const n = opens.byArea[area]?.n || 0, mine = ownerShopOf(area), rest = SHOPS[area].map((x) => x[0]).filter((x) => x !== mine);
    // 사장님(연무장 국밥)이 약속했으면 그 가게부터, 아직이면 그 가게는 맨 뒤로 센다
    const order = myKeys[area] ? [mine, ...rest] : area === ownerArea ? [...rest, mine] : SHOPS[area].map((x) => x[0]);
    return new Set(order.slice(0, n)); };
  const toast = (msg) => { const t = document.createElement("div"); t.className = "toast"; t.textContent = msg; document.body.appendChild(t); setTimeout(() => t.classList.add("in"), 10); setTimeout(() => { t.classList.remove("in"); setTimeout(() => t.remove(), 300); }, 2200); };
  function drawLate(offline) {
    const el = $("lateBody"); if (!el) return;
    const sig = JSON.stringify([opens.byArea, opens.go, resv, openAlley, live?.areas?.length, events.length, offline, ind, myKeys]);
    if (sig === lateSig) return; lateSig = sig;
    const soon = events.filter((e) => e.end && OWNERS.some((o) => o.area === e.area)).sort((a, b) => a.end.localeCompare(b.end)).slice(0, 2);
    const others = (live?.areas || []).filter((x) => PLACE_LL[x.area] && !OWNERS.some((o) => o.area === x.area) && CONGEST[x.congest]).sort((a, b) => CRANK[a.congest] - CRANK[b.congest]);
    const left = (area) => Qn() - (opens.byArea[area]?.n || 0);
    const ticket = (r) => { const a = opens.byArea[r.area], ok = !!a?.ok;
      return `<div class="ticket ${ok ? "ok" : ""}"><div class="tk-top"><span class="tk-tag">${ok ? "확정" : "대기"}</span><div><b>${r.shop}</b><small>오늘 ${hm(r.time)} · ${r.people}명</small></div><em>${COUPON}%</em></div>
        <p>${ok ? `가게에서 이 화면을 보여 주세요.` : `가게 ${left(r.area)}곳이 더 모이면 확정돼요. 안 모이면 자동으로 취소돼요.`}</p>
        <button type="button" class="tk-x" data-unresv="${r.id}">예약 취소</button></div>`; };
    el.innerHTML = `
      ${resv.length ? `<h4 class="t-sub">내 예약</h4>${resv.map(ticket).join("")}` : ""}
      ${MOCK ? `<div class="lucky"><span class="lk-tag">깜짝 쿠폰</span><div><b>생맥주 1잔이 당첨됐어요</b><small>새로 열린 잠실새내 골목 · 오늘 새벽 1시까지</small></div></div>` : ""}
      <h4 class="t-sub">오늘 밤 골목</h4>
      <div class="alleys">${OWNERS.map((o) => { const a = opens.byArea[o.area], ok = !!a?.ok, g = opens.go?.[o.area] || 0, on = openAlley === o.area, J = joinedOf(o.area);
        return `<section class="alley ${ok ? "ok" : ""} ${on ? "on" : ""}">
          <button type="button" class="al-head" data-alley="${o.area}"><span class="al-t"><b>${o.label}</b><small>${ok ? `<i class="pill on">${hm(a.latest)}까지</i>` : `<i class="pill">${a?.n || 0}/${Qn()}곳</i>`}${ok ? "늦게까지 열어요" : `${left(o.area)}곳 더 모이면 열려요`}${g ? ` · 예약 ${g}명` : ""}</small></span><span class="al-go">${on ? "접기" : "가게 보기"}</span></button>
          ${on ? `<ul class="shops">${SHOPS[o.area].map(([nm, kind]) => { const j = J.has(nm), mine = resv.some((r) => r.shop === nm);
            return `<li><span class="sh-av">${nm[0]}</span><span class="sh-t"><b>${nm}</b><small>${kind} · ${j ? `<i class="y">${hm(a?.latest || until)}까지 열기로 했어요</i>` : "아직 안 정했어요"}</small></span>${mine ? `<span class="sh-done">예약됨</span>` : `<button type="button" class="sh-btn" data-resv="${o.area}|${nm}">예약</button>`}</li>`; }).join("")}</ul>
            <p class="al-note">${ok ? `함께 연 가게는 ${COUPON}% 할인돼요.` : `예약하면 사장님께 손님 수가 전해져요. 골목이 열리면 ${COUPON}% 할인이 확정돼요.`}</p>` : ""}
        </section>`; }).join("")}</div>
      ${soon.length ? `<div class="evline"><h5>공연 끝나고 가기 좋아요</h5>${soon.map((e) => { const o = OWNERS.find((x) => x.area === e.area); return `<p><b>${e.end}${e.guess ? "쯤" : ""}</b> ${e.title.replace(/^\[[^\]]+\]\s*/, "").slice(0, 18)} → ${o.label}</p>`; }).join("")}</div>` : ""}
      <h4 class="t-sub">지금 붐비는 곳 <small>서울시 실시간</small></h4>
      <div class="crowd">${others.map((x) => `<button type="button" data-place="${x.area}">${dot(x.congest)}${x.area.replace(/ 관광특구| 신경제 중심지|거리$/g, "")}</button>`).join("")}</div>
      <p class="t-legend">${dot("여유")}여유 ${dot("보통")}보통 ${dot("약간 붐빔")}약간 붐빔 ${dot("붐빔")}붐빔</p>
      ${offline ? `<p class="t-fine">지금은 집계 서버에 닿지 않아요. 다시 연결되면 반영돼요.</p>` : ""}
      ${TOSS ? `<p class="t-fine">가게 이름과 할인은 시범 운영을 위한 예시예요.</p>` : ""}
      ${APP ? "" : `<div class="qrcard glass light"><img src="${import.meta.env.BASE_URL}qr/owner.svg" alt="사장님 앱 QR 코드" width="112" height="112" /><div><b>사장님 앱</b><p>같이 열기 약속이 5곳 모이면 이 지도에 골목이 켜져요.</p></div></div>`}`;
    el.querySelectorAll("[data-alley]").forEach((b) => { b.onclick = () => { const ar = b.dataset.alley; openAlley = openAlley === ar ? null : ar; const o = OWNERS.find((x) => x.area === ar); if (openAlley) fly(APP ? { center: o.ll, zoom: innerWidth < 960 ? 15.3 : 16, pitch: 35 } : { center: o.ll, zoom: 14.2, pitch: 58 }); drawLate(); }; });
    el.querySelectorAll("[data-place]").forEach((b) => { b.onclick = () => fly({ center: PLACE_LL[b.dataset.place], zoom: 13.6, pitch: 50 }); });
    el.querySelectorAll("[data-resv]").forEach((b) => { b.onclick = () => { const [ar, nm] = b.dataset.resv.split("|"); openSheet(ar, nm); }; });
    el.querySelectorAll("[data-unresv]").forEach((b) => { b.onclick = () => { resv = resv.filter((r) => r.id !== b.dataset.unresv); saveResv(); drawLate(); if (mode === "owner") drawOwner(); toast("예약을 취소했어요"); }; });
  }
  function openSheet(area, shop) {
    sheet?.remove();
    const st = { time: "22:00", people: 2 }, a = opens.byArea[area], ok = !!a?.ok;
    const o = OWNERS.find((x) => x.area === area), S = SHOPS[area].find((x) => x[0] === shop) || [shop, "", "21:00"], j = joinedOf(area).has(shop), x = liveOf(area);
    const close = S[2], till = j ? a?.latest || until : close, more = j ? Math.round(((+till.slice(0, 2) || 24) + (till < "06" ? 24 : 0) - (+close.slice(0, 2) || 24) - (close < "06" ? 24 : 0))) : 0;
    sheet = document.createElement("div"); sheet.className = "sheet-wrap";
    const paint = () => { sheet.innerHTML = `<div class="sheet" role="dialog" aria-label="${shop} 예약">
      <div class="sh-grab"></div><h3>${shop}</h3><p class="sh-sub">${S[1]} · ${o.label}${o.street ? ` ${o.street}` : ""}</p>
      <div class="sh-info">
        <div><span>오늘 영업</span><b>${hm(till)}까지</b><small>${j ? (more > 0 ? `평소보다 ${more}시간 더` : "함께 열기") : ok ? "평소대로" : `${Qn() - (a?.n || 0)}곳 더 모이면 연장`}</small></div>
        <div><span>지금 골목</span><b>${x?.congest || "—"}</b><small>서울시 실시간</small></div>
        <div><span>예약 할인</span><b class="b">${COUPON}%</b><small>${ok ? "확정" : "골목이 열리면"}</small></div>
      </div>
      <h5>언제 갈까요?</h5><div class="chips">${TIMES.map(([v, l]) => `<button type="button" data-t="${v}" class="${st.time === v ? "on" : ""}">${l}</button>`).join("")}</div>
      <h5>몇 명이에요?</h5><div class="chips">${[1, 2, 3, 4].map((n) => `<button type="button" data-p="${n}" class="${st.people === n ? "on" : ""}">${n === 4 ? "4명 이상" : `${n}명`}</button>`).join("")}</div>
      <button type="button" class="cta" id="sheetGo">${COUPON}% 할인받고 예약하기</button><button type="button" class="cta2" id="sheetX">닫기</button></div>`;
      sheet.querySelectorAll("[data-t]").forEach((b) => { b.onclick = () => { st.time = b.dataset.t; paint(); }; });
      sheet.querySelectorAll("[data-p]").forEach((b) => { b.onclick = () => { st.people = +b.dataset.p; paint(); }; });
      sheet.querySelector("#sheetX").onclick = () => { sheet.remove(); sheet = null; };
      sheet.querySelector("#sheetGo").onclick = async (e) => {
        e.currentTarget.disabled = true;
        resv.push({ id: Math.random().toString(36).slice(2, 8), area, shop, time: st.time, people: st.people }); saveResv();
        sheet.remove(); sheet = null;
        if (!myGo.has(area)) await pledge(area, null);
        lateSig = ""; drawLate(); toast(opens.byArea[area]?.ok ? "예약했어요. 10% 할인이 확정됐어요" : "예약했어요. 골목이 열리면 확정돼요");
      };
    };
    sheet.onclick = (e) => { if (e.target === sheet) { sheet.remove(); sheet = null; } };
    paint(); document.body.appendChild(sheet);
  }
  async function pledge(area, btn) {
    btn = btn || {};
    btn.disabled = true;
    if (MOCK) { myGo.add(area); mk.go[area] = (mk.go[area] || 0) + 1; return setOpens(mockView()); }
    try {
      const r = await fetch(`${api()}/api/go`, { method: "POST", headers: HDR, body: JSON.stringify({ area }), signal: AbortSignal.timeout(6000) });
      const j = await r.json(); if (!r.ok) throw new Error(j.error);
      myGo.add(area); try { sessionStorage.setItem("gy-go", JSON.stringify([...myGo])); } catch {}
      setOpens(j);
    } catch { toast("지금은 연결이 안 돼요. 예약은 이 휴대폰에 저장했어요"); }
  }
  async function vote(id, btn) {
    btn.disabled = true;
    try {
      const r = await fetch(`${api()}/api/wish`, { method: "POST", headers: HDR, body: JSON.stringify({ id }), signal: AbortSignal.timeout(6000) });
      const j = await r.json(); if (!r.ok) throw new Error(j.error);
      wish[id] = j.count; wishTotal = j.total; pulseAt[id] = performance.now();
      btn.textContent = `고마워요 · ${j.count}표`; btn.classList.add("pop"); drawLate();
    } catch (e) { btn.textContent = "지금은 보낼 수 없어요"; }
    setTimeout(() => { btn.disabled = false; }, 1500);
  }

  // 사장님 예보
  let live = null;
  async function loadOwnerData() {
    try { live = await getJSON(`${api()}/api/live`, 5000); live.src = "서울시 실시간 도시데이터 예보"; }
    catch { try { const j = await getJSON(`${import.meta.env.BASE_URL}data/night-snapshot.json`); live = { areas: Object.entries(j.fcst || {}).map(([area, fcst]) => ({ area, fcst })), src: "저장해 둔 서울시 예보" }; } catch { live = { areas: [] }; } }
    try { events = (await getJSON(`${api()}/api/events`, 8000)).events || []; } catch { events = []; }
    try { OM = await getJSON(`${import.meta.env.BASE_URL}data/owner.json`); } catch { OM = null; }
    await loadTrend();
  }
  // 내 가게 주변 장소의 사람: 지난주 같은 요일 같은 시각과 비교한다(요일마다 흐름이 달라서).
  // 실시간 도시데이터는 과거 기록을 공개하지 않아, 서버가 5분마다 쌓은 기록에서 찾는다. 7일 치가 쌓이기 전에는 비교하지 않는다
  const NEAR = ["성수카페거리", "뚝섬역", "서울숲공원", "건대입구역", "왕십리역"];
  let trend = {};
  let LW = null;
  const ymdKST = (t) => new Date(t + 9 * 3600e3).toISOString().slice(0, 10).replace(/-/g, "");
  // 지난주 같은 요일: 7일 전 자료가 아직 공개 전이면(4일 늦게 공개) 가장 가까운 같은 요일
  const lwDay = () => { if (!LW) return null; for (let k = 7; k <= 35; k += 7) { const d = ymdKST(Date.now() - k * 86400e3); if (LW.days[d]) return d; } return null; };
  async function loadTrend() {
    const pt = (r) => Date.parse(r.pTime.replace(" ", "T") + ":00+09:00");
    if (!LW) try { LW = await getJSON(`${import.meta.env.BASE_URL}data/lastwk.json`); } catch {}
    const day = lwDay(), H = Math.floor(nowH()) % 24, mid = (a, b) => (a + b) / 2;
    await Promise.all(NEAR.map(async (area) => { try {
      const x = liveOf(area), lw = day && LW.days[day][LW.dong[area]];
      // 오늘 저녁(17~20시) 최고치: 서버 기록이 있으면 그것, 아직 저녁 전이면 서울시 예보
      let eve = 0, eveMax = 0;
      try { const rows = (await getJSON(`${api()}/api/history?area=${encodeURIComponent(area)}`, 6000)).rows.filter((r) => r.pMax != null && r.pTime);
        const tl = Math.max(...rows.map(pt)); eve = Math.max(0, ...rows.filter((r) => pt(r) > tl - 12 * 3600e3 && +r.pTime.slice(11, 13) >= 17 && +r.pTime.slice(11, 13) <= 20).map((r) => mid(r.pMin, r.pMax)));
        eveMax = Math.max(0, ...rows.filter((r) => pt(r) > tl - 12 * 3600e3 && +r.pTime.slice(11, 13) >= 17 && +r.pTime.slice(11, 13) <= 20).map((r) => r.pMax)); } catch {}
      const fe = (x?.fcst || []).filter((f) => { const h2 = +String(f.t).slice(11, 13); return h2 >= 17 && h2 <= 20; }).map((f) => mid(f.min, f.max));
      const eveP = Math.max(eve, ...fe, 0), hNow = x?.pTime ? +x.pTime.slice(11, 13) : H;
      if (hNow >= 17 && hNow <= 20 && x?.pMax) eve = Math.max(eve, mid(x.pMin, x.pMax));
      const lwEve = lw ? Math.max(...lw.slice(17, 21)) : 0, E = Math.max(eve, eveP);
      const d = lw && E && lwEve && x?.pMax ? (mid(x.pMin, x.pMax) / E) / (lw[hNow] / lwEve) - 1 : null;
      trend[area] = { ...trend[area], d: d == null ? null : Math.max(-0.6, Math.min(0.6, d)), eve: eveMax || trend[area]?.eve, lwDate: day, lwH: lw ? lw[hNow] : null, lw };
    } catch {} }));
  }
  // 사장님이 바꾸는 '열 만해요' 기준(이 휴대폰에 저장). wage 0이면 올해 최저임금
  let crit = (() => { try { return { wage: 0, mult: 2, keep: 0.5, ...JSON.parse(localStorage.getItem("gy-crit") || "{}") }; } catch { return { wage: 0, mult: 2, keep: 0.5 }; } })(), critOpen = false;
  function drawOwner() {
    const o = OWNERS.find((x) => x.area === ownerArea), d = D.byId.get(o.id);
    const rec = liveOf(o.area) || {}, fc = rec.fcst || [], tr = trend[o.area] || {};
    const hr = (f) => +f.t.slice(11, 13);
    const f22 = fc.find((f) => hr(f) === 22) || fc.find((f) => hr(f) >= 21 || hr(f) < 3), mx = Math.max(1, ...fc.map((f) => f.max));
    const recH = rec.pTime ? +rec.pTime.slice(11, 13) : -1;
    const eve = Math.max(0, tr.eve || 0, ...fc.filter((f) => hr(f) >= 17 && hr(f) <= 20).map((f) => f.max), recH >= 17 && recH <= 20 ? rec.pMax || 0 : 0);
    const keep = f22 && eve ? f22.max / eve : null, night = d.sShare[NIGHT], avg = D.summary.salesShare[NIGHT];
    // 평소: 같은 상권 길단위인구(분기 평균)에서 저녁 최고 대비 그 시각의 비율
    const usualKeep = f22 ? rateAt(d.fr, hr(f22) < 6 ? hr(f22) + 24 : hr(f22)) / Math.max(...[17, 18, 19, 20].map((x) => rateAt(d.fr, x))) : null;
    const vsUsual = keep != null && usualKeep ? keep / usualKeep - 1 : null;
    const DOWN = ["일", "월", "화", "수", "목", "금", "토"], dw = new Date(Date.now() + 9 * 3600e3).getUTCDay(), di = (dw + 6) % 7;
    const om = OM?.areas[o.area]?.inds || {}; if (!om[ind]) ind = Object.keys(om)[0] || ind;
    const m = om[ind], f = m ? m.dow[di] : 1, fDow = OM?.areas[o.area]?.flowDow?.[di];
    const adj = vsUsual == null ? 1 : clamp(1 + vsUsual, 0.8, 1.25);
    const baseW = m ? Math.round(m.nightHour * f) : null, hourW = m ? Math.round(m.nightHour * f * adj) : null, dayW = m ? Math.round(m.day * f) : null, wage = crit.wage || OM?.wage || 10320;
    const man = (v) => (v >= 1e4 ? `${(v / 1e4).toFixed(v >= 1e5 ? 0 : 1)}만 원` : `${Math.round(v / 1e3)}천 원`);
    const ppl = (a, b) => `${(a / 1e4).toFixed(1)}만~${(b / 1e4).toFixed(1)}만 명`;
    const sg = (x) => `${x >= 0 ? "+" : "−"}${Math.abs(Math.round(x * 100))}%`;
    const tone = (x) => (x == null ? "" : x >= 0.02 ? "up" : x <= -0.02 ? "down" : "flat");
    const worth = hourW != null ? hourW >= wage * crit.mult && (keep == null || keep >= crit.keep) : keep != null ? keep >= 0.5 && night < avg : night < avg;
    const ev = events.filter((e) => e.area === o.area && e.end).sort((a, b) => a.km - b.km).slice(0, 2);
    const key = myKeys[o.area], done = !!key, a = opens.byArea[o.area], n = a?.n || 0, g = opens.go?.[o.area] || 0, ok = !!a?.ok;
    const quorum = `<div class="quorum"><div class="qhead"><span>이웃 가게 <b>${n}곳</b>이 함께해요</span><b>${n}/${Qn()}</b></div>${qbar(n)}</div>`;
    const shop = ownerShopOf(o.area), me = SHOPS[o.area].find((x) => x[0] === shop), mineR = resv.filter((r) => r.shop === shop), people = mineR.reduce((s2, r) => s2 + r.people, 0);
    // 몇 시까지 여느냐에 따라 시간마다 매출을 더한다(단순 모델).
    //  - 시간별 모양: 서울시 인구 예보에서 그 시각 사람 ÷ 밤 22시 사람(예보가 없으면 시간마다 15%씩 줄어듦)
    //  - 함께 여는 가게: 골목에 함께 여는 가게가 한 곳 늘 때마다 골목으로 오는 사람이 4% 는다고 가정(5곳이면 +20%)
    //  - 주변 사람: 주변 장소가 지난주 같은 요일보다 늘거나 준 만큼의 절반을 반영(±10%까지)
    const closeH = +(me?.[2] || "21:00").slice(0, 2) || 24, untilH = (+until.slice(0, 2) || 24) + (until < "06" ? 24 : 0);
    const nH = Math.max(1, untilH - closeH), fAt = (H) => fc.find((f) => hr(f) === H % 24)?.max || null, ref = fAt(22) || f22?.max || null;
    const withN = Math.min(Qn(), (opens.byArea[o.area]?.n || 0) + (myKeys[o.area] ? 0 : 1)), togetherM = 1 + 0.04 * withN;
    const nearDs = NEAR.filter((x) => x !== o.area).map((x) => trend[x]?.d).filter((x) => x != null), nearD = nearDs.length ? nearDs.reduce((p2, c) => p2 + c, 0) / nearDs.length : null;
    const nearM = nearD == null ? 1 : clamp(1 + nearD / 2, 0.9, 1.1);
    const hours = hourW == null ? [] : Array.from({ length: nH }, (_, k) => { const H = closeH + k, fa = fAt(H); const shape = fa && ref ? clamp(fa / ref, 0.4, 1.4) : Math.pow(0.85, Math.max(0, H - 22)); return { H, w: Math.round(hourW * shape * togetherM * nearM) }; });
    const totalW = hours.reduce((p2, c) => p2 + c.w, 0), costW = wage * nH;
    const worthT = hourW != null ? totalW >= costW * crit.mult && (keep == null || keep >= crit.keep) : worth;
    const hLab = (H) => `${H % 24 === 0 ? "밤 12" : H % 24 < 6 ? `새벽 ${H % 24}` : `${H}`}시`;
    const today = `<div class="o-today">
        <div class="ot"><span>지금 ${o.label}</span><b>${rec.pMax ? ppl(rec.pMin, rec.pMax) : "—"}</b><em class="${tone(tr.d)}">${tr.d != null ? `지난주 ${DOWN[dw]}요일 이 시간보다 ${sg(tr.d)}` : "서울시 실시간 · 5분마다"}</em></div>
        <div class="ot"><span>오늘 밤 ${f22 ? `${hr(f22) % 24 || 12}시` : ""} 예상</span><b>${f22 ? ppl(f22.min, f22.max) : "—"}</b>${vsUsual != null ? `<em class="${tone(vsUsual)}">평소 밤보다 ${sg(vsUsual)}</em>` : ""}</div>
        ${fDow ? `<div class="ot"><span>평소 ${DOWN[dw]}요일</span><b>사람 ${sg(fDow - 1)} · 매출 ${sg(f - 1)}</b><em>요일 평균과 비교</em></div>` : ""}
      </div>`;
    const resvBox = `<div class="o-resv"><h5>오늘 밤 예약<b>${mineR.length ? `${mineR.length}팀 · ${people}명` : "0팀"}</b></h5>${mineR.length ? mineR.map((r) => `<p><b>${hm(r.time)}</b> ${r.people}명 · ${COUPON}% 할인</p>`).join("") : ""}<small>${g ? `골목 전체로는 ${g}명이 예약했어요` : "골목이 열리면 예약 손님이 여기에 보여요"}</small></div>`;
    $("ownerBody").innerHTML = `
      <div class="phone reveal is-visible"><div class="screen">
        <div class="o-shop"><span class="sh-av">${shop[0]}</span><div><b>${shop}</b><small>${[o.label, m?.name, `평소 ${hm(me?.[2] || "21:00")} 마감`].filter(Boolean).join(" · ")}</small></div>${done ? `<span class="pill ${ok ? "on" : ""}">${ok ? "확정" : "약속함"}</span>` : ""}</div>
        ${today}
        <div class="noti glass light ${done && ok ? "done" : ""}">
          ${done ? `<div class="o-big"><b>${ok ? `오늘 ${hm(a.latest)}까지<br />골목이 함께 열어요` : `${Qn() - n}곳만 더 모이면<br />함께 열어요`}</b></div>
            ${quorum}
            ${resvBox}
            ${ok || TOSS || APP ? "" : `<button class="btn ghost" type="button" id="ownerFill">이웃 가게 약속 채워 보기</button>`}
            ${APP ? "" : `<a class="cta" href="#late">시민 화면에서 보기</a>`}<button class="cta2" type="button" id="ownerCancel">약속 취소</button>`
          : `<div class="o-money ${worthT ? "go" : ""}"><small>오늘 ${hm(until)}까지 ${nH}시간 더 열면</small><b>${m ? `+${man(totalW)}` : "—"}</b><span><i class="pill ${worthT ? "go" : ""}">${worthT ? "열 만해요" : "쉬어도 돼요"}</i>아르바이트 ${nH}시간 ${man(costW)}</span>
              ${hours.length ? `<div class="o-hours">${hours.map((x) => `<div><span>${hLab(x.H)}</span><i style="width:${Math.round((x.w / Math.max(...hours.map((y) => y.w))) * 100)}%"></i><b>${man(x.w)}</b></div>`).join("")}</div>
              <p class="o-why"><span>이웃 ${withN}곳 함께 여는 효과 <b>+${Math.round((togetherM - 1) * 100)}%</b></span>${nearD != null ? `<span>주변 사람 지난주보다 <b>${sg(nearD)}</b></span>` : ""}</p>` : ""}</div>
            <h5 class="o-q">몇 시까지 열까요?</h5>
            <div class="untl">${UNTIL.map((u) => `<button type="button" data-u="${u}" class="${u === until ? "on" : ""}">${hm(u)}</button>`).join("")}</div>
            <details class="crit" ${critOpen ? "open" : ""}><summary>내 기준 · 시급 ${wage.toLocaleString()}원의 ${crit.mult}배 넘으면 열기</summary>
              <h6>아르바이트 시급</h6><div class="step"><button type="button" data-w="-500">−</button><b>${wage.toLocaleString()}원</b><button type="button" data-w="500">+</button></div>
              <h6>예상 매출이 시급의 몇 배를 넘으면 열까요?</h6><div class="chips">${[1.5, 2, 3].map((x) => `<button type="button" data-mult="${x}" class="${crit.mult === x ? "on" : ""}">${x}배</button>`).join("")}</div>
              <h6>밤 사람이 저녁보다 얼마나 남아 있어야 할까요?</h6><div class="chips">${[[0.3, "30%"], [0.5, "50%"], [0.7, "70%"]].map(([v, l]) => `<button type="button" data-keep="${v}" class="${crit.keep === v ? "on" : ""}">${l} 이상</button>`).join("")}</div>
              <button type="button" class="cta2" data-crit-reset>기본값으로</button>
            </details>
            ${resvBox}
            ${quorum}
            <button class="cta" type="button" id="ownerOpen">${hm(until)}까지 함께 열기</button>
            <p class="pledge-note">${Qn()}곳이 모여야 시작돼요. 시작되면 예약 손님에게 ${COUPON}% 할인이 적용돼요.</p>
            <details class="more"><summary>계산 근거 보기</summary>
              ${m ? `<div class="money"><div><span>평소 ${DOWN[dw]}요일 하루 매출</span><b>${man(dayW)}</b></div><div class="hl"><span>평소 밤 9시~자정 한 시간</span><b>${man(baseW)}</b></div><div><span>오늘 밤 사람 반영</span><b>${man(hourW)}</b></div></div>
              <p class="basis">${o.label} ${m.name} 가게 ${m.stores}곳의 ${OM.quarter} 평균이에요(서울시 상권분석 추정매출 ÷ 점포 수, ${DOWN[dw]}요일 보정). 밤에 닫은 가게까지 나눈 값이라 실제보다 낮게 잡혔어요. 오늘 밤 사람이 평소보다 많거나 적은 만큼 더하고 빼요(±25%까지). 여는 시간마다 서울시 인구 예보의 그 시각 사람 수 비율을 곱하고, 함께 여는 가게 한 곳마다 +4%(골목으로 오는 사람이 는다고 가정), 주변 장소가 지난주보다 늘거나 준 만큼의 절반(±10%까지)을 반영한 단순 추정이에요.</p>` : ""}
              <p>${f22 ? `오늘 밤 ${hr(f22)}시 ${o.label}에 <b class="c-people">${ppl(f22.min, f22.max)}</b>이 예상돼요(서울시 예보${keep != null ? `, 저녁의 ${Math.round(keep * 100)}%` : ""}). 평소에는 이 시각에 저녁의 ${usualKeep ? Math.round(usualKeep * 100) : "–"}%가 남아요(길단위인구). ` : ""}${tr.d != null ? `지난주 ${DOWN[dw]}요일(${+tr.lwDate.slice(4, 6)}/${+tr.lwDate.slice(6)})과 비교는 서울 생활인구(행정동, 4일 늦게 공개)로 해요. 두 자료는 재는 범위가 달라서, 오늘과 지난주를 각자 저녁(17~20시) 최고치에 맞춘 뒤 이 시간 사람 수를 견줘요. ` : ""}${fDow ? `${DOWN[dw]}요일 사람은 요일 평균의 ${Math.round(fDow * 100)}%예요(${OM.areas[o.area].flowQuarter}). ` : ""}이 골목 매출은 밤 9시 이후 <b class="c-gap">${pct(night, 1)}</b>뿐이에요(서울 평균 ${pct(avg, 1)}).</p>
              ${fc.length ? `<div class="bars">${fc.slice(0, 10).map((x) => `<i class="${f22 && x.t === f22.t ? "now" : ""}" data-h="${hr(x)}시" style="height:${Math.max(8, (x.max / mx) * 100)}%"></i>`).join("")}</div>` : ""}
              <div class="ev">${ev.length ? ev.map((e) => `<span><b>${e.end}${e.guess ? "쯤" : ""}</b> ${e.title.replace(/^\[[^\]]+\]\s*/, "").slice(0, 26)} 끝남 · ${e.place.slice(0, 14)}</span>`).join("") : `<span>오늘 근처에 등록된 공연·행사는 없어요</span>`}</div>
            </details>`}
        </div>
      </div></div>`;
    const B = $("ownerBody");
    const setCrit = (c) => { crit = { ...crit, ...c }; critOpen = true; try { localStorage.setItem("gy-crit", JSON.stringify(crit)); } catch {} drawOwner(); };
    B.querySelectorAll("[data-w]").forEach((b) => { b.onclick = () => setCrit({ wage: Math.max(5000, Math.min(30000, wage + +b.dataset.w)) }); });
    B.querySelectorAll("[data-mult]").forEach((b) => { b.onclick = () => setCrit({ mult: +b.dataset.mult }); });
    B.querySelectorAll("[data-keep]").forEach((b) => { b.onclick = () => setCrit({ keep: +b.dataset.keep }); });
    B.querySelector("[data-crit-reset]")?.addEventListener("click", () => setCrit({ wage: 0, mult: 2, keep: 0.5 }));
    B.querySelector("details.crit")?.addEventListener("toggle", (e) => { critOpen = e.target.open; });
    B.querySelectorAll(".untl button").forEach((b) => { b.onclick = () => { until = b.dataset.u; drawOwner(); }; });
    if ($("ownerOpen")) $("ownerOpen").onclick = (e) => openShop(o, e.currentTarget);
    if ($("ownerFill")) $("ownerFill").onclick = (e) => openShop(o, e.currentTarget, key.key);
    if ($("ownerCancel")) $("ownerCancel").onclick = async () => {
      if (MOCK) { mk.list[o.area] = [Math.max(0, (mk.list[o.area]?.[0] || 1) - 1), until]; delete myKeys[o.area]; setOpens(mockView()); drawOwner(); drawPins(); tweenTo(16, 1.2); return; }
      try { const r = await fetch(`${api()}/api/open`, { method: "POST", headers: HDR, body: JSON.stringify({ cancel: key.key }), signal: AbortSignal.timeout(6000) }); setOpens(await r.json()); } catch {}
      delete myKeys[o.area]; saveKeys(); drawOwner(); drawPins(); tweenTo(16, 1.2);
    };
  }
  const saveKeys = () => { if (MOCK) return; try { sessionStorage.setItem("gy-open", JSON.stringify(myKeys)); } catch {} };
  async function openShop(o, btn, fill) {
    btn.disabled = true; btn.textContent = "보내는 중…";
    if (MOCK) {
      const e = mk.list[o.area] || [0, until]; mk.list[o.area] = [fill ? 5 : Math.min(5, e[0] + 1), fill ? myKeys[o.area].until : until];
      if (!fill) myKeys[o.area] = { key: "mock", until };
      setOpens(mockView()); drawOwner(); if (mk.list[o.area][0] >= 5) { tweenTo(23.5, 2.6); return; }
      const join = () => {
        if (!myKeys[o.area]) return;
        const c = mk.list[o.area]; if (!c || c[0] >= 5) return;
        c[0] += 1; setOpens(mockView()); drawOwner();
        toast(`${[...joinedOf(o.area)].pop()} 사장님도 함께 열어요`);
        if (c[0] >= 5) { setTimeout(() => toast("5곳이 모였어요. 오늘 밤 골목이 함께 열려요"), 1400); tweenTo(23.5, 2.6); } else setTimeout(join, 2600);
      };
      setTimeout(join, 2200); return;
    }
    try {
      const u = fill ? myKeys[o.area].until : until;
      const r = await fetch(`${api()}/api/open`, { method: "POST", headers: HDR, body: JSON.stringify(fill ? { area: o.area, until: u, fill } : { area: o.area, until: u }), signal: AbortSignal.timeout(6000) });
      const j = await r.json(); if (!r.ok) throw new Error(j.error);
      if (!fill) myKeys[o.area] = { key: j.key, until: u };
      saveKeys(); setOpens(j); drawOwner();
      // 정족수가 차면 오후 4시 → 밤 11시 반: 그 골목에만 불이 남는다
      if (j.byArea[o.area]?.ok) tweenTo(23.5, 2.6);
    } catch (e) { btn.disabled = false; btn.textContent = "지금은 보낼 수 없어요. 다시 눌러 주세요"; }
  }
  function tweenTo(to, sec) { if (APP) return; tween = { from: h, to, t0: performance.now(), ms: calm ? 1 : sec * 1000 }; setPlaying(false); }
  function flyOwner() {
    const o = OWNERS.find((x) => x.area === ownerArea);
    if (o.path) {
      const xs = o.path.map((p) => p[0]), ys = o.path.map((p) => p[1]), wide = innerWidth >= 960;
      const cam = map.cameraForBounds([[Math.min(...xs), Math.min(...ys)], [Math.max(...xs), Math.max(...ys)]], { padding: wide ? { top: 150, bottom: 110, left: 130, right: 130 } : { top: 110, bottom: 60, left: 40, right: 40 }, bearing: 0 });
      if (cam) { fly({ center: cam.center, zoom: Math.min(16.2, cam.zoom), pitch: 30, bearing: 0 }); drawPins(); return; }
    }
    fly({ center: o.ll, zoom: innerWidth < 960 ? 15.6 : 15.9, pitch: 35, bearing: 0 }); drawPins();
  }

  // 장면
  const pins = [];
  let shopZoom = false;
  const backBtn = () => { const b = $("mapBack"); if (b) b.hidden = !(APP && mode === "late" && map.getZoom() > overviewZoom() + 1.1); };
  map.on("moveend", backBtn);
  $("mapBack").onclick = () => { select(null); sheet?.remove(); sheet = null; hands = true; fly({ center: [126.99, 37.552], zoom: overviewZoom() + 0.15, pitch: 35, bearing: 0 }); };
  map.on("zoom", () => { const z = map.getZoom() >= SHOP_Z; if (z !== shopZoom) { shopZoom = z; if (mode === "late" || mode === "owner") drawPins(); } });
  const sgn = (x) => `${x >= 0 ? "+" : "−"}${Math.abs(Math.round(x * 100))}%`;
  let pinSig = "";
  function drawPins() {
    const sig = JSON.stringify([mode, shopZoom, opens.byArea, myKeys, ownerArea, (live?.areas || []).map((x) => x.congest), trend, until]);
    if (sig === pinSig && pins.length) return; pinSig = sig;
    const lg = $("mapLegend"), lgOn = APP && ((mode === "late" && !shopZoom) || mode === "owner");
    lg.classList.toggle("on", !!lgOn);
    const oa = OWNERS.find((x) => x.area === ownerArea), aa = opens.byArea[ownerArea], n0 = aa?.n || 0;
    lg.classList.toggle("mine", mode === "owner");
    if (lgOn && mode === "owner") lg.innerHTML = `<i class="ln ${aa?.ok ? "lit" : ""}"></i><b>우리 골목 · ${oa?.street || oa?.label}</b><span>${aa?.ok ? `${hm(aa.latest)}까지 함께 열어요` : `이웃 ${n0}곳 함께 · ${Qn() - n0}곳 더 모이면 열려요`}</span>`;
    else if (lgOn) lg.innerHTML = mode === "late" ? `${dot("여유")}여유 ${dot("보통")}보통 ${dot("약간 붐빔")}약간 붐빔 ${dot("붐빔")}붐빔` : (Object.values(trend).some((t) => t.d != null) ? `<i class="cdot" style="background:#3182f6"></i>사람 늘어남 <i class="cdot c4"></i>줄어듦 · 지난주 같은 요일 대비` : "주변 장소의 지금 사람");
    pins.splice(0).forEach((p) => p.remove());
    const pin = (ll, html, cls, onclick, anchor = "center") => { const el = document.createElement("div"); el.className = `pin ${cls}`; el.innerHTML = html; if (onclick) el.onclick = (e) => { e.stopPropagation(); onclick(); }; pins.push(new maplibregl.Marker({ element: el, anchor }).setLngLat(ll).addTo(map)); };
    if (mode === "pick") {
      D.gaps.slice(0, 10).forEach((d, i) => pin([d.lon, d.lat], i + 1, "", () => goTo(d.id)));
      D.moon.sites.forEach((s) => { const d = D.byId.get(s.district); pin([d.lon, d.lat], "☾", "moonpin", () => goTo(d.id)); });
    }
    if (mode === "late" && !shopZoom) for (const x of live?.areas || []) {
      if (!PLACE_LL[x.area] || OWNERS.some((o) => o.area === x.area) || !CONGEST[x.congest]) continue;
      pin(PLACE_LL[x.area], "", `emo ${CCLS[x.congest]}`, () => { fly({ center: PLACE_LL[x.area], zoom: 13.6, pitch: 50 }); toast(`${x.area} · 지금 ${x.congest}${x.pMax ? ` · ${(x.pMin / 1e4).toFixed(1)}만~${(x.pMax / 1e4).toFixed(1)}만 명` : ""}`); });
    }
    // 사장님: 내 가게 주변 장소의 사람 흐름(1시간 전 대비)
    if (mode === "owner") for (const area of NEAR) {
      const t = trend[area], x = liveOf(area);
      if (area === ownerArea || !PLACE_LL[area] || !x) continue;
      const d = t?.d, cls = d == null ? "" : d >= 0.02 ? "up" : d <= -0.02 ? "down" : "";
      pin(PLACE_LL[area], `<b>${area}</b><small>${d != null ? `지난주보다 ${sgn(d)}` : `지금 ${x.congest || ""} · ${(x.pMax / 1e4).toFixed(1)}만 명`}</small>`, `near ${cls}`);
    }
    if (mode === "late" || mode === "owner" || mode === "biz") {
      for (const o of OWNERS) {
        const a = opens.byArea[o.area], J = joinedOf(o.area);
        if (mode === "owner" && o.area !== ownerArea && !a?.ok) continue;
        const mineShop = mode === "owner" && o.area === ownerArea ? ownerShopOf(o.area) : null;
        // 가까이 보면 가게가 하나하나 뜬다. 사장님 화면은 멀리서도 내 가게는 보인다
        if (APP && (shopZoom || mineShop)) {
          for (const s of SHOPS[o.area]) {
            const [nm, kind, close] = s, j = J.has(nm), me = nm === mineShop;
            if (!shopZoom && !me) continue;
            const till = j ? hm(a?.latest || until) : hm(close);
            pin(shopLL(o, s), `<span class="sp-t"><b>${me ? "내 가게" : nm}</b><small>${j ? `${till}까지` : `${till} 마감`}</small></span>${j && mode === "late" ? `<em>${COUPON}%</em>` : ""}`, `shop ${j ? "on" : ""} ${me ? "mine" : ""}`,
              () => { if (APP === "citizen") openSheet(o.area, nm); else if (!me) toast(`${nm} · ${j ? `${till}까지 함께 열어요` : "아직 안 정했어요"}`); });
          }
          continue;
        }
        pin(o.ll, `<b>${o.label}</b><small>${o.street && APP ? `${o.street} · ` : ""}${a?.ok ? `${hm(a.latest)}까지 열어요` : mode === "owner" && !a ? "오늘 밤 예보" : `${Qn() - (a?.n || 0)}곳 더 모이면 열려요`}</small>${a?.ok && mode === "late" ? `<em>${COUPON}%</em>` : ""}`, `tag ${a?.ok ? "lit" : ""}`, () => {
          if (APP === "citizen") { openAlley = o.area; drawLate(); return fly({ center: o.ll, zoom: innerWidth < 960 ? 15.3 : 16, pitch: 35 }); }
          if (APP) return fly({ center: o.ll, zoom: innerWidth < 960 ? 15.3 : 16, pitch: 35 });
          ownerArea = o.area; location.hash = "#owner"; }, APP ? o.anchor : "center");
      }
    }
  }
  function setMode(m) {
    if (m === mode && m !== "night") return;
    mode = m; stage.dataset.mode = m; tween = null;
    if (m !== "pick") select(null);
    if (m === "night") { pins.splice(0).forEach((p) => p.remove()); setPlaying(!calm); fly({ center: [126.99, 37.548], zoom: overviewZoom(), pitch: 50, bearing: -10 }); return; }
    setPlaying(false); h = 22.5;
    if (m === "seongsu") fly({ center: [127.056, 37.5435], zoom: phone() ? 13 : 13.9, pitch: 58, bearing: 18 });
    if (m === "owner") { h = 16; flyOwner(); loadOwnerData().then(() => { drawOwner(); drawPins(); }); drawOwner(); }
    if (m === "late") { h = 23; fly(APP ? { center: [126.99, 37.552], zoom: overviewZoom() + 0.15, pitch: 35, bearing: 0 } : { center: [127.068, 37.527], zoom: phone() ? 11.9 : 12.6, pitch: 48, bearing: -8 }); refreshWish(); refreshOpens(); }
    if (m === "biz") { h = 22.5; fly({ center: [127.03, 37.535], zoom: overviewZoom() + 0.6, pitch: 44, bearing: 0 }); }
    if (m === "pick") fly({ center: [126.99, 37.555], zoom: overviewZoom(), pitch: 40, bearing: 0 });
    drawPins();
  }
  document.querySelectorAll("#pickBody li").forEach((el) => { el.onclick = () => goTo(el.dataset.id); });

  // 오늘 밤 성수
  const title = nightWindow().title;
  $("seongsuTitle").textContent = title; $("navSeongsu").textContent = title;
  const drawSeongsu = () => seongsuHTML().then((html) => { $("seongsuBody").innerHTML = html; });
  drawSeongsu(); setInterval(() => { if (!document.hidden) drawSeongsu(); }, 120000);
  setInterval(() => { if (!document.hidden && (mode === "late" || mode === "night")) refreshWish(); }, 5000);
  setInterval(() => { if (!document.hidden && (mode === "late" || mode === "owner" || mode === "biz")) refreshOpens(); }, 4000);
  setInterval(() => { if (!document.hidden && (mode === "late" || mode === "owner")) loadOwnerData().then(() => { drawLate(); if (mode === "owner") drawOwner(); drawPins(); }); }, 180000);
  refreshWish(); refreshOpens(); loadOwnerData().then(() => { drawLate(); if (mode === "owner") drawOwner(); drawPins(); });
  drawOwner();

  // 글이 넘어가면 장면이 바뀐다
  const chapters = [...document.querySelectorAll(".chapter")];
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

  // 한 골목: 나노 바나나 그림을 나눈 레이어. 스크롤에 따라 가게 불이 띠마다 꺼지고, 사람 레이어는 깊이가 달라 따로 움직인다
  const alleyEl = $("alley"), lightsEl = $("alleyLights"), alleyView = $("alleyView");
  let bands = [];
  fetch(`${import.meta.env.BASE_URL}art2/layers.json`).then((r) => r.json()).then((L) => {
    bands = L.bands.map((b) => { const im = new Image(); im.src = `${import.meta.env.BASE_URL}art2/${b.src}`; im.alt = ""; Object.assign(im.style, { left: `${b.x * 100}%`, top: `${b.y * 100}%`, width: `${b.w * 100}%`, height: `${b.h * 100}%` }); lightsEl.appendChild(im); return { ...b, el: im }; });
    alleyAt(0);
  }).catch(() => {});
  let alleyK = -1;
  function alleyAt(k) {
    if (Math.abs(k - alleyK) < 0.002) return; alleyK = k;
    let lit = 0;
    for (const b of bands) { const t0 = 0.12 + 0.68 * b.off, o = 1 - clamp((k - t0) / 0.07, 0, 1); b.el.style.opacity = o.toFixed(3); lit += o; }
    const on = bands.length ? lit / bands.length : 1, open = Math.round(2 + 8 * on);
    if ($("alleyOpen").textContent !== String(open)) setRoll($("alleyOpen"), String(open));
    const mins = Math.round((20 + 3 * k) * 6) * 10, hh = Math.floor(mins / 60) % 24;
    $("alleyTime").textContent = `${String(hh).padStart(2, "0")}:${String(mins % 60).padStart(2, "0")}`;
    setRoll($("alleyWord"), hh >= 21 ? "밤" : "저녁");
    const cap = k < 0.2 ? "저녁 8시. 골목의 가게마다 불이 켜져 있습니다." : k < 0.75 ? `${hh >= 21 ? "밤" : "저녁"} ${hh > 12 ? hh - 12 : hh}시. 셔터가 하나씩 내려갑니다.` : "밤 11시. 사람은 그대로인데 불 켜진 가게는 두 곳뿐입니다.";
    if ($("alleyCap").textContent !== cap) $("alleyCap").textContent = cap;
    alleyView.style.setProperty("--k", k.toFixed(3));
    alleyView.style.setProperty("--on", on.toFixed(3));
  }
  const alleyProgress = () => { const r = alleyEl.getBoundingClientRect(), vh = innerHeight; return clamp((vh * 0.3 - r.top) / Math.max(1, r.height - vh * 0.9), 0, 1); };
  addEventListener("scroll", () => { const r = alleyEl.getBoundingClientRect(); if (r.bottom > 0 && r.top < innerHeight) alleyAt(alleyProgress()); }, { passive: true });
  alleyView.addEventListener("pointermove", (e) => { const r = alleyView.getBoundingClientRect(); alleyView.style.setProperty("--px", ((e.clientX - r.left) / r.width - 0.5).toFixed(3)); alleyView.style.setProperty("--py", ((e.clientY - r.top) / r.height - 0.5).toFixed(3)); });
  alleyView.addEventListener("pointerleave", () => { alleyView.style.setProperty("--px", 0); alleyView.style.setProperty("--py", 0); });

  // 스크롤로 시간을 돌리는 장(data-scrub="시작,끝")
  const scrubbers = [...document.querySelectorAll("[data-scrub]")];
  addEventListener("scroll", () => {
    if (mode !== "night") return;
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
  sky.addEventListener("pointerdown", (e) => { sky.setPointerCapture(e.pointerId); sky.dataset.drag = "1"; dragTo(e); e.preventDefault(); });
  sky.addEventListener("pointermove", (e) => { if (sky.dataset.drag) dragTo(e); });
  for (const ev of ["pointerup", "pointercancel"]) sky.addEventListener(ev, () => { delete sky.dataset.drag; });
  $("moon").addEventListener("keydown", (e) => { if (e.key === "ArrowRight" || e.key === "ArrowLeft") { h = clamp(h + (e.key === "ArrowRight" ? 0.5 : -0.5), T0, T1); setPlaying(false); } });
  $("scrub").oninput = (e) => { h = +e.target.value; setPlaying(false); };
  $("play").onclick = () => setPlaying(!playing);
  $("zoomIn").onclick = () => { hands = true; map.zoomIn(); }; $("zoomOut").onclick = () => { hands = true; map.zoomOut(); };

  // 손전등과 시차
  const mapEl = $("map");
  const shine = (e) => {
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

  function frame(now) {
    const dt = Math.min(0.1, (now - last) / 1000); last = now; frameNo++;
    if (APP) h = nowH();
    else if (tween) { const k = clamp((now - tween.t0) / tween.ms, 0, 1), e = 1 - Math.pow(1 - k, 3); h = tween.from + (tween.to - tween.from) * e; if (k >= 1) tween = null; }
    else if (playing) { h += (dt * (T1 - T0)) / LOOP_SECONDS; if (h > T1) h = T0; }
    if (torch && now > torchUntil) { torch = null; stage.classList.remove("lit"); }
    if (mode === "night" && !hands && !flying && !calm && !phone()) {
      const b = -10 + (ptr.x - 0.5) * 16 + Math.sin(now / 9000) * 3, p = 50 - (ptr.y - 0.5) * 9;
      map.jumpTo({ bearing: map.getBearing() + (b - map.getBearing()) * 0.04, pitch: map.getPitch() + (p - map.getPitch()) * 0.04 });
    }
    if (!document.hidden && (!phone() || frameNo % 2 === 0)) render(now);
    hud();
    requestAnimationFrame(frame);
  }
  initGlass();
  map.on("load", () => { map.jumpTo({ zoom: overviewZoom() }); stage.dataset.mode = "night"; if (APP) { mode = ""; setMode(APP === "owner" ? "owner" : "late"); } requestAnimationFrame(frame); });
  intro.then(() => { stage.classList.add("arrived"); });
  addEventListener("resize", () => { map.resize(); });
  window.__gy = { map, D, set: (v) => { h = v; setPlaying(false); }, select, setMode, watch, get h() { return h; } };
}
main();
