import "maplibre-gl/dist/maplibre-gl.css";
import "./style.css";
import maplibregl from "maplibre-gl";
import { MapboxOverlay } from "@deck.gl/mapbox";
import { GeoJsonLayer, ScatterplotLayer } from "@deck.gl/layers";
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
  { area: "성수카페거리", label: "성수 카페거리", sub: "대회장 앞", id: "3110131", ll: [127.0534, 37.5426] },
  { area: "건대입구역", label: "건대입구", sub: "달빛야장 1기", id: "3120053", ll: [127.0701, 37.5403] },
  { area: "잠실새내역", label: "잠실새내", sub: "예선 1단계", id: "3120225", ll: [127.0826, 37.5105] },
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
const CRANK = { "붐빔": 0, "약간 붐빔": 1, "보통": 2, "여유": 3 };
const COUPON = 10; // 골목이 확정되면 '갈게요' 손님에게 주는 할인(%)
const SEONGSU = "3110131"; // 성수동카페거리
const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
// ?app=owner · ?app=citizen: 이야기 없이 휴대폰 앱 한 화면만 보여 준다
// ?mock=1: 발표·소개용 예시 화면. 서버에 아무것도 보내지 않고, 이 탭 안에서만 골목·갈게요·쿠폰이 움직인다
const MOCK = new URLSearchParams(location.search).get("mock") === "1";
// 토스 미니앱(앱인토스) 빌드: npm run build:toss. 시민 앱으로 바로 열고, 소개 페이지와 시연용 버튼은 뺀다
const TOSS = import.meta.env.VITE_TOSS === "1";
const APP = (() => { const a = new URLSearchParams(location.search).get("app"); return a === "owner" || a === "citizen" ? a : TOSS ? "citizen" : null; })();
const phone = () => innerWidth <= 1040 || !!APP;
if (APP) {
  document.documentElement.classList.add("app", `app-${APP}`);
  const bar = document.getElementById("appbar"); bar.hidden = false;
  bar.querySelectorAll("[data-app]").forEach((a) => { a.classList.toggle("on", a.dataset.app === APP); if (MOCK) a.href += "&mock=1"; });
  if (MOCK) bar.insertAdjacentHTML("beforeend", `<span class="mockpill">예시 화면</span>`);
  document.title = APP === "owner" ? "골목예보 · 사장님 앱" : "골목예보 · 시민 앱";
  const ch = document.getElementById(APP === "owner" ? "owner" : "late");
  ch.classList.add("app-on");
  ch.querySelector("h2").innerHTML = APP === "owner" ? "오늘 밤 예보" : "오늘 늦게 여는 골목";
  ch.querySelector(".lead").innerHTML = APP === "owner"
    ? "오늘 밤 한 시간 더 열 때의 예상 매출이에요. 같은 골목 5곳이 모이면 같이 열고, 모이지 않으면 아무도 연장하지 않아요."
    : "불 켜진 골목은 오늘 늦게까지 열어요. 아직 모으는 골목은 <b>갈게요</b>를 누르면 열릴 가능성이 커져요.";
}

const $ = (id) => document.getElementById(id);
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
  const [districts, geo, summary, moon, trend] = await Promise.all(
    ["districts.json", "districts.geojson", "summary.json", "moonlight.json", "trend.json"].map((f) => fetch(`${import.meta.env.BASE_URL}data/${f}`).then((r) => r.json()))
  );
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
  return { districts, geo, summary, moon, trend, byId, gaps, maxSr: Math.max(...districts.map((d) => d.srMax)), maxFr: Math.max(...districts.map((d) => d.frMax)), maxDens: dens[Math.floor(dens.length * 0.995)] };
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
    <button class="btn" data-wish="${d.id}">여기 열어줘${wishCount ? ` · ${wishCount}표` : ""}</button>`;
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
      <article class="bizcard glass light reveal"><span class="who">사장님</span><b>무료</b><p>오늘 밤 예상 매출, 골목 5곳 같이 열기, 오겠다는 손님 수. 갈게요 손님 10% 할인은 사장님 몫이지만, 재료비 약 41%를 빼면 할인 후에도 매출의 약 절반이 남습니다(추정).</p><small>유료 월 9,900원: 7일 예보, 재료 발주량과 아르바이트 시간 추천</small></article>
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
      <tr><td>같이 열기(정족수)</td><td>Tabarrok(1998) 조건부 성사 계약, 런던 Night Time Enterprise Zone 평가(2024)</td><td>일정 수가 모여야 성사되는 약속은 혼자 먼저 나서는 위험을 없앱니다. 런던은 거리 단위로 야간 영업을 지원해 시범 지역 유동인구가 22% 늘었습니다</td></tr>
      <tr><td>관객 연결·선결제</td><td>고양시 공연 쿠폰북(2025), 서울 달빛상품권(2026-10)</td><td>공연 관객 쿠폰에 업소 38곳 참여. 달빛상품권은 17~24시 결제, 10% 할인. 데모의 '갈게요'는 돈이 오가지 않는 약속 수입니다</td></tr>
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
    attributionControl: false, scrollZoom: false, cooperativeGestures: phone(), maxBounds: [[126.4, 37.2], [127.6, 37.9]],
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
  const myKeys = MOCK ? (JSON.parse(sessionStorage.getItem("gy-mock") || "{}").keys || {}) : (() => { try { return JSON.parse(sessionStorage.getItem("gy-open") || "{}"); } catch { return {}; } })();
  const ptr = { x: 0.5, y: 0.5 };
  const feats = D.geo.features.filter((f) => D.byId.has(f.properties.id));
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
    const wished = mode === "late" || mode === "night" ? D.districts.filter((d) => wish[d.id]) : [];
    const day = dayOf(h) > 0.5, blend = day ? { depthWriteEnabled: false } : additive;
    const openDs = OWNERS.filter((o) => opens.byArea[o.area]?.ok).map((o) => ({ ...o, n: opens.byArea[o.area].n }));
    overlay.setProps({ layers: [
      new ScatterplotLayer({ id: day ? "spill-d" : "spill", data: D.districts, parameters: blend, getPosition: (d) => [d.lon, d.lat],
        getRadius: (d) => 140 + 1100 * Math.sqrt(d.srMax / D.maxSr), getFillColor: (d) => day ? [242, 145, 10, 34 * far * Math.pow(litOf(d), 1.5)] : [255, 160, 60, 72 * far * Math.pow(litOf(d), 1.5)],
        radiusUnits: "meters", radiusMaxPixels: 46, updateTriggers: { getFillColor: [h, tk, far] } }),
      new ScatterplotLayer({ id: day ? "people-d" : "people", data: D.districts, parameters: blend, getPosition: (d) => [d.lon, d.lat],
        getRadius: (d) => 90 + 900 * Math.sqrt(rateAt(d.fr, h) / D.maxFr), getFillColor: (d) => day ? [40, 85, 243, 34 * far * (rateAt(d.fr, h) / d.frMax)] : [120, 165, 255, (14 + 66 * nightBlue) * far * (rateAt(d.fr, h) / d.frMax)],
        radiusUnits: "meters", radiusMaxPixels: 40, updateTriggers: { getRadius: h, getFillColor: [h, far] } }),
      new GeoJsonLayer({ id: "sales", data: feats, extruded: true, pickable: true, material: { ambient: 0.5, diffuse: 0.55, shininess: 4, specularColor: [60, 40, 20] },
        getElevation: (f) => { const d = D.byId.get(f.properties.id); return (25 + 1500 * Math.sqrt(Math.min(1, d.dens / D.maxDens)) * litOf(d)) * elev; },
        getFillColor: (f) => { const d = D.byId.get(f.properties.id); const lit = Math.min(1, litOf(d));
          if (selected === d.id) return [255, 255, 255, 240];
          if (opened.has(d.id)) return [255, 214, 120, 250 * (0.75 + 0.25 * pulse)];
          return day ? [245, 140 + 40 * lit, 30 + 30 * lit, 10 + 120 * lit * lit] : [255, 128 + 52 * lit, 28 + 50 * lit * lit, 16 + 214 * lit * lit]; },
        updateTriggers: { getElevation: [h, tk, elev], getFillColor: [h, tk, selected, opened.size, opened.size ? now : 0, day] },
        onClick: ({ object }) => object && select(object.properties.id) }),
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
      new ScatterplotLayer({ id: "open", data: mode === "late" || mode === "owner" || mode === "biz" ? openDs : [], parameters: additive, stroked: true, filled: true, getPosition: (o) => o.ll,
        getRadius: (o) => (260 + 120 * Math.sqrt(o.n)) * (1 + 0.35 * pulse), getFillColor: [255, 190, 90, 70], getLineColor: [255, 214, 140, 255 * (1 - 0.5 * pulse)],
        lineWidthUnits: "pixels", getLineWidth: 2.5, radiusUnits: "meters", radiusMinPixels: 10, radiusMaxPixels: 80, updateTriggers: { getRadius: now, getLineColor: now } }),
    ] });
  }

  function setRoll(el, text) { if (el.textContent === text) return; el.textContent = text; if (!calm) { el.classList.remove("turn"); void el.offsetWidth; el.classList.add("turn"); } }
  function hud() {
    const hh = h % 24;
    $("clockTime").textContent = `${String(Math.floor(hh)).padStart(2, "0")}:${String(Math.floor((hh % 1) * 6) * 10).padStart(2, "0")}`;
    setRoll($("clockWord"), wordOf(h));
    $("clockBand").textContent = `${BAND_LABEL[bandOf(h)]} 집계`;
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

  // 여기 열어줘 · 오늘 늦게까지 여는 골목
  async function refreshWish() { try { const j = await getJSON(`${api()}/api/wish`, 5000); const now = performance.now(); for (const k in j.wish) if (j.wish[k] !== wish[k]) pulseAt[k] = now; wish = j.wish; wishTotal = j.total; drawLate(); } catch { drawLate(true); } }
  // 예시 화면용 가짜 집계(서버와 같은 모양으로 돌려준다)
  const mk = MOCK && JSON.parse(sessionStorage.getItem("gy-mock") || "null") || { list: { "건대입구역": [5, "24:00"], "성수카페거리": [3, "24:00"], "잠실새내역": [5, "01:00"] }, go: { "건대입구역": 23, "성수카페거리": 12, "잠실새내역": 8 } };
  const mockView = () => (sessionStorage.setItem("gy-mock", JSON.stringify({ ...mk, my: [...myGo], keys: myKeys })), { Q: 5, byArea: Object.fromEntries(Object.entries(mk.list).map(([a, [n, l]]) => [a, { n, demo: 0, latest: l, ok: n >= 5 }])), go: { ...mk.go }, recent: [] });
  async function refreshOpens() {
    if (MOCK) return setOpens(mockView());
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
  const emo = (area) => (opens.byArea[area]?.ok ? "🌙" : CONGEST[liveOf(area)?.congest] || "⚪");
  function drawLate(offline) {
    const el = $("lateBody"); if (!el) return;
    const top = Object.entries(wish).sort((a, b) => b[1] - a[1]).slice(0, 5).filter(([k]) => D.byId.has(k));
    const okN = OWNERS.filter((o) => opens.byArea[o.area]?.ok).length;
    const soon = events.filter((e) => e.end && OWNERS.some((o) => o.area === e.area)).sort((a, b) => a.end.localeCompare(b.end)).slice(0, 3);
    const others = (live?.areas || []).filter((x) => PLACE_LL[x.area] && !OWNERS.some((o) => o.area === x.area) && CONGEST[x.congest]).sort((a, b) => CRANK[a.congest] - CRANK[b.congest]);
    const coupons = OWNERS.filter((o) => opens.byArea[o.area]?.ok && myGo.has(o.area));
    const at = (live?.areas?.[0]?.at || "").slice(11, 16);
    el.innerHTML = `
      ${MOCK ? `<div class="coupon lucky"><span>🎲</span><div><b>오늘의 깜짝 쿠폰 · 잠실새내 생맥주 1잔</b><small>새로 열린 골목 기념 · 선착순 30명 중 당첨 · 오늘 01:00까지</small></div></div>` : ""}
      ${coupons.map((o) => `<div class="coupon"><span>🎟</span><div><b>${o.label} ${COUPON}% 할인 예약</b><small>오늘 ${opens.byArea[o.area].latest}까지 · 골목의 같이 연 가게에서 이 화면을 보여 주세요</small></div></div>`).join("")}
      <div class="tonight glass light">
        <div class="tn-head"><b>오늘 밤 지도</b><span>${at ? `${at} 기준 · ` : ""}${live?.src || "서울시 실시간 도시데이터"}</span></div>
        <div class="legend"><span>🌙 늦게까지 열어요</span><span>🟢 여유</span><span>🟡 보통</span><span>🟠 약간 붐빔</span><span>🔴 붐빔</span></div>
        <ul class="tn-list">${OWNERS.map((o) => { const a = opens.byArea[o.area], g = opens.go?.[o.area] || 0, n = a?.n || 0, mine = myGo.has(o.area);
          return `<li data-area="${o.area}" class="svc ${a?.ok ? "on" : ""}"><span class="e">${emo(o.area)}</span><span class="t"><b>${o.label}</b><small>${a?.ok ? `${a.latest}까지 열어요 · 갈게요 누르면 ${COUPON}% 할인` : `가게 ${Qn() - n}곳 더 모이면 열려요`}${g ? ` · ${g}명 갈게요` : ""}${a?.demo ? ` · 시연 ${a.demo}곳 포함` : ""}</small></span><button type="button" class="gobtn" data-go="${o.area}" ${mine ? "disabled" : ""}>${mine ? "갈게요 ✓" : "갈게요"}</button></li>`; }).join("")}
          ${others.map((x) => `<li data-place="${x.area}"><span class="e">${CONGEST[x.congest]}</span><span class="t"><b>${x.area}</b></span><span class="w">${x.congest}</span></li>`).join("")}</ul>
        ${offline ? `<p class="fine">지금은 집계 서버에 닿지 않아요. 다시 연결되면 반영돼요.</p>` : ""}
      </div>
      ${soon.length ? `<div class="evbox glass light"><h4>🎭 공연이 끝나면</h4><ul>${soon.map((e) => { const o = OWNERS.find((x) => x.area === e.area); return `<li><b>${e.end}${e.guess ? "쯤" : ""}</b><span>${e.title.replace(/^\[[^\]]+\]\s*/, "").slice(0, 22)}<small>끝나고 → ${emo(e.area)} ${o.label}</small></span></li>`; }).join("")}</ul></div>` : ""}
      <div class="perks glass light"><h4>오늘 밤 혜택</h4>
        <p>🎟 <b>갈게요 할인</b> · 골목이 열리면 갈게요를 누른 분께 ${COUPON}% 할인 쿠폰</p>
        <p>🌙 <b>달빛상품권</b> · 달빛야장 상권(건대입구 등)에서 17~24시 10% 할인</p>
        <p>👟 <b>손목닥터9988 밤 산책</b> · 열린 골목을 인증 장소로 넣자고 서울시에 제안하고 있어요</p></div>
      ${top.length && !APP ? `<h4 class="sub">가장 많이 불린 골목</h4><ol class="rank">${top.map(([k, v], i) => { const d = D.byId.get(k); return `<li data-id="${k}"><span class="n">${i + 1}</span><span><b>${d.name}</b><small>${d.gu} · 밤 9시 이후 매출 ${pct(d.sShare[NIGHT], 1)}</small></span><span class="v">${v}<small>표</small></span></li>`; }).join("")}</ol>` : ""}
      <div class="qrcard glass light"><img src="${import.meta.env.BASE_URL}qr/owner.svg" alt="사장님 앱 QR 코드" width="112" height="112" /><div><b>사장님 앱</b><p>같이 열기 약속이 5곳 모이면 이 지도에 골목이 켜져요.</p></div></div>`;
    el.querySelectorAll("li[data-id]").forEach((li) => { li.onclick = () => goTo(li.dataset.id); });
    el.querySelectorAll("li[data-area]").forEach((li) => { li.onclick = () => { const o = OWNERS.find((x) => x.area === li.dataset.area); fly({ center: o.ll, zoom: 14.2, pitch: 58 }); }; });
    el.querySelectorAll("li[data-place]").forEach((li) => { li.onclick = () => fly({ center: PLACE_LL[li.dataset.place], zoom: 13.6, pitch: 50 }); });
    el.querySelectorAll("[data-go]").forEach((b) => { b.onclick = (e) => { e.stopPropagation(); pledge(b.dataset.go, b); }; });
  }
  async function pledge(area, btn) {
    btn.disabled = true;
    if (MOCK) { myGo.add(area); mk.go[area] = (mk.go[area] || 0) + 1; return setOpens(mockView()); }
    try {
      const r = await fetch(`${api()}/api/go`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ area }), signal: AbortSignal.timeout(6000) });
      const j = await r.json(); if (!r.ok) throw new Error(j.error);
      myGo.add(area); try { sessionStorage.setItem("gy-go", JSON.stringify([...myGo])); } catch {}
      setOpens(j); const nb = document.querySelector(`[data-go="${area}"]`); if (nb) nb.classList.add("pop");
    } catch { btn.textContent = "다시 눌러 주세요"; btn.disabled = false; }
  }
  async function vote(id, btn) {
    btn.disabled = true;
    try {
      const r = await fetch(`${api()}/api/wish`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ id }), signal: AbortSignal.timeout(6000) });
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
  }
  function drawOwner() {
    const o = OWNERS.find((x) => x.area === ownerArea), d = D.byId.get(o.id);
    const rec = (live?.areas || []).find((a) => a.area === o.area) || {}, fc = rec.fcst || [];
    const hr = (f) => +f.t.slice(11, 13);
    const f22 = fc.find((f) => hr(f) === 22) || fc.find((f) => hr(f) >= 21 || hr(f) < 3), mx = Math.max(1, ...fc.map((f) => f.max));
    const eve = Math.max(0, ...fc.filter((f) => hr(f) >= 17 && hr(f) <= 20).map((f) => f.max), hr({ t: rec.pTime || "0000-00-00 00" }) >= 17 && hr({ t: rec.pTime || "0000-00-00 00" }) <= 20 ? rec.pMax || 0 : 0);
    const keep = f22 && eve ? f22.max / eve : null, night = d.sShare[NIGHT], avg = D.summary.salesShare[NIGHT];
    const DOWN = ["일", "월", "화", "수", "목", "금", "토"], dw = new Date(Date.now() + 9 * 3600e3).getUTCDay();
    const om = OM?.areas[o.area]?.inds || {}; if (!om[ind]) ind = Object.keys(om)[0] || ind;
    const m = om[ind], f = m ? m.dow[(dw + 6) % 7] : 1, hourW = m ? Math.round(m.nightHour * f) : null, dayW = m ? Math.round(m.day * f) : null, wage = OM?.wage || 10320;
    const man = (v) => (v >= 1e4 ? `${(v / 1e4).toFixed(v >= 1e5 ? 0 : 1)}만 원` : `${Math.round(v / 1e3)}천 원`);
    const worth = hourW != null ? hourW >= wage * 2 && (keep == null || keep >= 0.5) : keep != null ? keep >= 0.5 && night < avg : night < avg;
    const head = f22 ? `오늘 밤 ${hr(f22)}시, ${o.label}에 <span class="c-people">${(f22.min / 1e4).toFixed(1)}만~${(f22.max / 1e4).toFixed(1)}만 명</span>이 예상돼요` : `오늘 밤에도 ${o.label}에는 사람이 많을 것으로 예상돼요`;
    const ev = events.filter((e) => e.area === o.area && e.end).sort((a, b) => a.km - b.km).slice(0, 2);
    const key = myKeys[o.area], done = !!key, a = opens.byArea[o.area], n = a?.n || 0, g = opens.go?.[o.area] || 0, ok = !!a?.ok;
    const quorum = `<div class="quorum"><div class="qhead"><span>같이 열기 ${n}/${Qn()}곳 · 오겠다는 손님 <b class="g">${g}명</b></span><b>${n}/${Qn()}</b></div>${qbar(n)}${a?.demo ? `<small>시연 이웃 ${a.demo}곳 포함</small>` : ""}</div>`;
    $("ownerBody").innerHTML = `
      <div class="phone reveal is-visible"><div class="screen">
        <div class="status"><span>오후 4:00</span><span>${o.label} 사장님</span></div>
        <div class="seg">${OWNERS.map((x) => `<button type="button" data-area="${x.area}" class="${x.area === o.area ? "on" : ""}">${x.label}<small>${x.sub}</small></button>`).join("")}</div>
        <div class="noti glass light ${done && ok ? "done" : ""}">
          <div class="from"><span class="lamp"></span>골목예보 · 오늘 밤 예보</div>
          ${done ? `<h5>${ok ? `🌙 골목 연장 확정 · 오늘 ${a.latest}까지` : `약속했어요 · ${n}/${Qn()}곳`}</h5>
            <p>${ok ? `${o.label} 가게 ${n}곳이 같이 열어요. 시민 앱 지도에 켜졌고, 갈게요를 누른 손님 <b>${g}명</b>에게 ${COUPON}% 할인 쿠폰이 나갔어요.`
              : `저녁 7시까지 ${Qn()}곳이 모이면 골목 연장이 확정되고 시민 앱에 켜져요. 모이지 않으면 평소대로 닫으시면 돼요.`}</p>
            ${quorum}
            ${ok || TOSS ? "" : `<button class="btn ghost" type="button" id="ownerFill">시연: 이웃 가게 약속 채우기</button>`}<div class="row"><a class="btn" href="${APP ? `?app=citizen${MOCK ? "&mock=1" : ""}` : "#late"}">시민 앱에서 보기</a><button class="btn secondary" type="button" id="ownerCancel">취소</button></div>`
          : `<div class="inds">${Object.entries(om).map(([c, x]) => `<button type="button" data-ind="${c}" class="${c === ind ? "on" : ""}">${x.name}</button>`).join("")}</div>
            <div class="call ${worth ? "go" : ""}"><span class="e">${worth ? "🟢" : "⚪"}</span><div><b>${worth ? "오늘은 열 만해요" : "오늘은 평소대로 닫아도 돼요"}</b>${m ? `<small>한 시간 더 열면 매출 <em>+${man(hourW)}</em> · 아르바이트 ${man(wage)}</small>` : `<small>${head}</small>`}</div></div>
            ${quorum}
            <div class="untl"><span>오늘 마감</span>${UNTIL.map((u) => `<button type="button" data-u="${u}" class="${u === until ? "on" : ""}">${u}</button>`).join("")}</div>
            <button class="btn" type="button" id="ownerOpen">${Qn()}곳이 모이면 같이 한 시간 더 열기</button>
            <p class="pledge-note">${Qn()}곳이 모이지 않으면 아무도 연장하지 않아요. 확정되면 갈게요 손님에게 ${COUPON}% 할인이 나가요.</p>
            <details class="more"><summary>근거 보기</summary>
              ${m ? `<div class="money"><div><span>평소 ${DOWN[dw]}요일 하루 매출</span><b>${man(dayW)}</b></div><div class="hl"><span>밤 9시~자정 한 시간</span><b>${man(hourW)}</b></div><div><span>아르바이트 1명 한 시간</span><b>${man(wage)}</b></div></div>
              <p class="basis">${o.label} ${m.name} 가게 ${m.stores}곳의 ${OM.quarter} 평균이에요(서울시 상권분석 추정매출 ÷ 점포 수, ${DOWN[dw]}요일 보정). 밤에 닫은 가게까지 나눈 값이라 실제보다 낮게 잡혔어요. 예상 매출이 인건비의 2배를 넘으면 '열 만한 밤'으로 봐요.</p>` : ""}
              <p>${f22 ? `오늘 밤 ${hr(f22)}시 ${o.label}에 <b class="c-people">${(f22.min / 1e4).toFixed(1)}만~${(f22.max / 1e4).toFixed(1)}만 명</b>이 예상돼요${keep != null ? `(저녁의 ${Math.round(keep * 100)}%)` : ""}. ` : ""}이 골목 매출은 밤 9시 이후 <b class="c-gap">${pct(night, 1)}</b>뿐이에요(서울 평균 ${pct(avg, 1)}).</p>
              ${fc.length ? `<div class="bars">${fc.slice(0, 10).map((f) => `<i class="${f22 && f.t === f22.t ? "now" : ""}" data-h="${hr(f)}시" style="height:${Math.max(8, (f.max / mx) * 100)}%"></i>`).join("")}</div>` : ""}
              <div class="ev">${ev.length ? ev.map((e) => `<span><b>${e.end}${e.guess ? "쯤" : ""}</b> ${e.title.replace(/^\[[^\]]+\]\s*/, "").slice(0, 26)} 끝남 · ${e.place.slice(0, 14)}</span>`).join("") : `<span>오늘 근처에 등록된 공연·행사는 없어요</span>`}</div>
            </details>`}
        </div>
        ${TOSS ? "" : `<p class="fine">시연 화면입니다. 실제로는 상인회 단위로 알림이 갑니다.</p>`}
      </div></div>`;
    const B = $("ownerBody");
    B.querySelectorAll(".seg button").forEach((b) => { b.onclick = () => { ownerArea = b.dataset.area; drawOwner(); flyOwner(); }; });
    B.querySelectorAll(".inds button").forEach((b) => { b.onclick = () => { ind = b.dataset.ind; drawOwner(); }; });
    B.querySelectorAll(".untl button").forEach((b) => { b.onclick = () => { until = b.dataset.u; drawOwner(); }; });
    if ($("ownerOpen")) $("ownerOpen").onclick = (e) => openShop(o, e.currentTarget);
    if ($("ownerFill")) $("ownerFill").onclick = (e) => openShop(o, e.currentTarget, key.key);
    if ($("ownerCancel")) $("ownerCancel").onclick = async () => {
      try { const r = await fetch(`${api()}/api/open`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ cancel: key.key }), signal: AbortSignal.timeout(6000) }); setOpens(await r.json()); } catch {}
      delete myKeys[o.area]; saveKeys(); drawOwner(); tweenTo(16, 1.2);
    };
  }
  const saveKeys = () => { if (MOCK) return; try { sessionStorage.setItem("gy-open", JSON.stringify(myKeys)); } catch {} };
  async function openShop(o, btn, fill) {
    btn.disabled = true; btn.textContent = "보내는 중…";
    if (MOCK) {
      const e = mk.list[o.area] || [0, until]; mk.list[o.area] = [fill ? 5 : Math.min(5, e[0] + 1), fill ? myKeys[o.area].until : until];
      if (!fill) myKeys[o.area] = { key: "mock", until };
      setOpens(mockView()); drawOwner(); if (mk.list[o.area][0] >= 5) tweenTo(23.5, 2.6); return;
    }
    try {
      const u = fill ? myKeys[o.area].until : until;
      const r = await fetch(`${api()}/api/open`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(fill ? { area: o.area, until: u, fill } : { area: o.area, until: u }), signal: AbortSignal.timeout(6000) });
      const j = await r.json(); if (!r.ok) throw new Error(j.error);
      if (!fill) myKeys[o.area] = { key: j.key, until: u };
      saveKeys(); setOpens(j); drawOwner();
      // 정족수가 차면 오후 4시 → 밤 11시 반: 그 골목에만 불이 남는다
      if (j.byArea[o.area]?.ok) tweenTo(23.5, 2.6);
    } catch (e) { btn.disabled = false; btn.textContent = "지금은 보낼 수 없어요. 다시 눌러 주세요"; }
  }
  function tweenTo(to, sec) { tween = { from: h, to, t0: performance.now(), ms: calm ? 1 : sec * 1000 }; setPlaying(false); }
  function flyOwner() { const o = OWNERS.find((x) => x.area === ownerArea); fly({ center: o.ll, zoom: phone() ? 13.6 : 14.4, pitch: 60, bearing: -20 }); drawPins(); }

  // 장면
  const pins = [];
  function drawPins() {
    pins.splice(0).forEach((p) => p.remove());
    const pin = (ll, html, cls, onclick) => { const el = document.createElement("div"); el.className = `pin ${cls}`; el.innerHTML = html; if (onclick) el.onclick = onclick; pins.push(new maplibregl.Marker({ element: el }).setLngLat(ll).addTo(map)); };
    if (mode === "pick") {
      D.gaps.slice(0, 10).forEach((d, i) => pin([d.lon, d.lat], i + 1, "", () => goTo(d.id)));
      D.moon.sites.forEach((s) => { const d = D.byId.get(s.district); pin([d.lon, d.lat], "☾", "moonpin", () => goTo(d.id)); });
    }
    if (mode === "late") for (const x of live?.areas || []) {
      if (!PLACE_LL[x.area] || OWNERS.some((o) => o.area === x.area) || !CONGEST[x.congest]) continue;
      pin(PLACE_LL[x.area], CONGEST[x.congest], "emo", () => fly({ center: PLACE_LL[x.area], zoom: 13.6, pitch: 50 }));
    }
    if (mode === "late" || mode === "owner" || mode === "biz") {
      for (const o of OWNERS) {
        const a = opens.byArea[o.area];
        if (mode === "owner" && o.area !== ownerArea && !a?.ok) continue;
        pin(o.ll, `<b>${mode === "late" ? `${emo(o.area)} ` : ""}${o.label}</b><small>${a?.ok ? `${a.latest}까지 열어요` : mode === "owner" && !a ? "오늘 밤 예보" : `${Qn() - (a?.n || 0)}곳 더 모이면 열려요`}</small>`, `tag ${a?.ok ? "lit" : ""}`, () => { if (APP === "citizen") return fly({ center: o.ll, zoom: 14.2, pitch: 58 }); ownerArea = o.area; if (APP) { drawOwner(); flyOwner(); } else location.hash = "#owner"; });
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
    if (m === "owner") { h = 16; flyOwner(); loadOwnerData().then(drawOwner); drawOwner(); }
    if (m === "late") { h = 23; fly(APP ? { center: [127.067, 37.528], zoom: 12.35, pitch: 40, bearing: -8 } : { center: [127.068, 37.527], zoom: phone() ? 11.9 : 12.6, pitch: 48, bearing: -8 }); refreshWish(); refreshOpens(); }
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
  setInterval(() => { if (!document.hidden && (mode === "late" || mode === "owner")) loadOwnerData().then(() => { drawLate(); if (mode === "late") drawPins(); }); }, 180000);
  refreshWish(); refreshOpens(); loadOwnerData().then(() => { drawLate(); if (mode === "owner") drawOwner(); if (mode === "late") drawPins(); });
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
    if (tween) { const k = clamp((now - tween.t0) / tween.ms, 0, 1), e = 1 - Math.pow(1 - k, 3); h = tween.from + (tween.to - tween.from) * e; if (k >= 1) tween = null; }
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
