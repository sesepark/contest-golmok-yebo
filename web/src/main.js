import "maplibre-gl/dist/maplibre-gl.css";
import "./style.css";
import maplibregl from "maplibre-gl";
import { MapboxOverlay } from "@deck.gl/mapbox";
import { GeoJsonLayer, ScatterplotLayer } from "@deck.gl/layers";
import { seongsuHTML, nightWindow, api, getJSON } from "./seongsu.js";
import { initGlass } from "./glass.js";

// 집계 구간: 00~06, 06~11, 11~14, 14~17, 17~21, 21~24
const HOURS = [6, 5, 3, 3, 4, 3];
const MID = [3, 8.5, 12.5, 15.5, 19, 22.5];
const BAND_LABEL = ["00~06시", "06~11시", "11~14시", "14~17시", "17~21시", "21~24시"];
const EVE = 4, NIGHT = 5;
const T0 = 17, T1 = 30; // 17시 → 다음 날 06시
const LOOP_SECONDS = 28;
const SEONGSU = "3110131"; // 성수동카페거리
const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
const phone = () => innerWidth <= 1040;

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
const wordOf = (h) => { const x = h % 24; return x >= 17 && x < 21 ? "저녁" : x >= 21 ? "밤" : x < 3 ? "심야" : "새벽"; };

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
  if (h < 20.2) return `저녁 7시, 서울의 가게가 <em>가장 밝은</em> 시간입니다.<small>기둥은 가게 매출, 푸른 빛은 거리의 사람</small>`;
  if (h < 21.6) return `밤 9시. <em>가게 불</em>이 꺼지기 시작합니다.`;
  if (h < 24) return `사람은 저녁의 <em class="p">${keepF}%</em>가 남았는데, 매출은 <em>${keepS}%</em>만 남았습니다.<small><em class="g">붉은 고리</em>가 서울 밤의 빈칸입니다</small>`;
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
    ? `밤 9시 이후 이 골목을 지나는 사람이 서울 중간 수준만큼만 써도 한 해 <b class="c-gap">${won(d.sleep)} 원</b>의 매출이 더 생깁니다.`
    : `밤 9시 이후에도 저녁의 흐름이 이어지는 골목입니다. 서울 중간 수준(${Math.round(S.medianKeep * 100)}%)보다 밤 매출이 잘 버팁니다.`;
  return `
    <button class="close" aria-label="닫기">×</button>
    <h3>${d.name}</h3>
    <div class="meta">${d.gu} ${d.dong} · ${d.type}${d.gapRank ? ` · 빈칸 ${d.gapRank}위` : ""}</div>
    <div class="big">
      <div><span>밤 9~12시 매출 비중</span><b>${pct(d.sShare[NIGHT], 1)}</b></div>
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
    <h4>돌아오던 밤이 ${lastY.year - peak.year}년째 식고 있습니다</h4>
    <p>서울 상권의 밤 9시~자정 매출 비중. ${peak.year}년 ${pct(peak.share[NIGHT], 1)}까지 올랐다가 ${lastY.year}년 ${pct(lastY.share[NIGHT], 1)}로 내려왔습니다.</p>
    <svg viewBox="0 0 ${W} ${H}" role="img" aria-label="연도별 밤 매출 비중">
      ${ys.map((v, i) => { const hgt = (v.share[NIGHT] / mx) * (H - 54); const on = v.year === peak.year; return `<rect x="${i * bw + bw * 0.2}" y="${H - 26 - hgt}" width="${bw * 0.6}" height="${hgt}" rx="8" fill="${on ? "#2855f3" : "#e8efff"}"/><text x="${i * bw + bw / 2}" y="${H - 34 - hgt}" text-anchor="middle" font-size="15" font-weight="900" fill="${on ? "#2855f3" : "#20242b"}" letter-spacing="-0.5">${(v.share[NIGHT] * 100).toFixed(1)}%</text><text x="${i * bw + bw / 2}" y="${H - 6}" text-anchor="middle" font-size="12" font-weight="700" fill="#69717f">${v.year}</text>`; }).join("")}
    </svg>
    <p class="fine">2021년은 영업시간 제한이 있던 해입니다. 전통시장은 같은 기간 ${ys.map((v) => (v.byType["전통시장"] * 100).toFixed(1)).join(" → ")}%.</p>`;

  // 달빛야장 2기 후보
  const avg = S.salesShare[NIGHT];
  $("pickLead").innerHTML = `1기 6곳은 대부분 이미 밤이 밝은 골목이었고, 시범 운영에서 매출이 최대 32% 늘었습니다(서울시, 2026-12-15). 효과는 확인됐습니다. 서울 상권의 밤 9시 이후 매출 비중은 평균 <b>${pct(avg, 1)}</b>입니다. 2기 10곳은 저녁엔 붐비는데 밤이면 비는 골목에서 고르자는 제안입니다.`;
  const li = (d, i) => `<li data-id="${d.id}"><span class="n">${i + 1}</span><span><b>${d.name}</b><small>${d.gu} · 밤 9시 이후 매출 ${pct(d.sShare[NIGHT], 1)}</small></span><span class="v">${won(d.sleepFood)}<small>잠자는 밤 매출</small></span></li>`;
  const moonLi = D.moon.sites.map((m) => { const d = D.byId.get(m.district); return `<li class="m" data-id="${d.id}"><span class="n">☾</span><span><b>${m.name}</b><small>${m.gu}${m.match === "추정" ? " · 가장 가까운 상권 기준" : ""}${m.pilot ? ` · 시범 매출 ${m.pilot}` : ""}</small></span><span class="v">${pct(d.sShare[NIGHT], 1)}<small>밤 9시 이후 매출</small></span></li>`; }).join("");
  $("pickBody").innerHTML = `
    <h4 class="sub">2기 후보 10곳 · 저녁엔 붐비고 밤엔 비는 외식 골목</h4>
    <ol class="rank reveal">${D.gaps.slice(0, 10).map(li).join("")}</ol>
    <h4 class="sub">1기 달빛야장 6곳</h4>
    <ol class="rank reveal">${moonLi}</ol>
    <p class="fine">잠자는 밤 매출: 저녁(17~21시) 외식 매출이 밤 유동인구만큼, 서울 중간 수준 비율로 이어졌을 때의 매출에서 실제 밤(21~24시) 외식 매출을 뺀 값입니다. 2025년 한 해 추정이며, 야장 구역과 상권 경계는 정확히 같지 않습니다.</p>`;

  $("proofBody").innerHTML = `
    <table class="src reveal">
      <tr><th>자료</th><th>출처</th><th>여기서 쓴 곳</th></tr>
      <tr><td>상권별 시간대 매출</td><td>서울 열린데이터광장 추정매출-상권(OA-15572), 2021~2025년</td><td>가게 불빛, 밤 매출 비중, 5년 추세</td></tr>
      <tr><td>상권별 시간대 유동인구</td><td>길단위인구-상권(OA-15568)</td><td>거리의 사람, 빈칸 계산</td></tr>
      <tr><td>상권 경계 ${S.districts.toLocaleString()}곳</td><td>영역-상권(OA-15560)</td><td>지도</td></tr>
      <tr><td>실시간 인구·카드 결제</td><td>실시간 도시데이터(OA-21285): KT 인구, 신한카드 결제</td><td>오늘 밤 성수, 사장님 예보. 5분마다 직접 기록</td></tr>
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
  const D = await load();
  buildStory(D);
  const stage = $("stage");
  const map = new maplibregl.Map({
    container: "map", style: "https://tiles.openfreemap.org/styles/dark",
    center: [126.99, 37.548], zoom: 10.4, pitch: 50, bearing: -10, minZoom: 9, maxZoom: 16.5, maxPitch: 70,
    attributionControl: false, scrollZoom: false, cooperativeGestures: phone(), maxBounds: [[126.4, 37.2], [127.6, 37.9]],
  });
  map.on("style.load", () => {
    for (const l of map.getStyle().layers) {
      try {
        if (l.type === "background") map.setPaintProperty(l.id, "background-color", "#0b1e55");
        else if (l.type === "fill" && /water/.test(l.id)) map.setPaintProperty(l.id, "fill-color", "#071338");
        else if (l.type === "fill" && /building/.test(l.id)) map.setLayoutProperty(l.id, "visibility", "none");
        else if (l.type === "fill") { map.setPaintProperty(l.id, "fill-color", "#0d2362"); map.setPaintProperty(l.id, "fill-opacity", 0.5); }
        else if (l.type === "line") { map.setPaintProperty(l.id, "line-color", /water/.test(l.id) ? "#071338" : "#3a57ad"); map.setPaintProperty(l.id, "line-opacity", /motorway|trunk|primary|rail/.test(l.id) ? 0.26 : 0.1); }
        else if (l.type === "symbol") { map.setPaintProperty(l.id, "text-color", "#b7c7f6"); map.setPaintProperty(l.id, "text-halo-color", "#0b1e55"); map.setPaintProperty(l.id, "text-opacity", l.id.includes("place") ? 0.6 : 0.2); }
      } catch {}
    }
  });
  const overlay = new MapboxOverlay({ interleaved: false, layers: [] });
  map.addControl(overlay);
  const additive = { depthWriteEnabled: false, blendColorOperation: "add", blendColorSrcFactor: "src-alpha", blendColorDstFactor: "one", blendAlphaSrcFactor: "one", blendAlphaDstFactor: "one" };

  let h = T0, playing = !calm, mode = "night", selected = null, last = performance.now(), frameNo = 0;
  let torch = null, torchUntil = 0, hands = false, flying = false, wish = {}, wishTotal = 0, pulseAt = {}, opened = new Set();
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
    const wished = mode === "wish" || mode === "night" ? D.districts.filter((d) => wish[d.id]) : [];
    overlay.setProps({ layers: [
      new ScatterplotLayer({ id: "spill", data: D.districts, parameters: additive, getPosition: (d) => [d.lon, d.lat],
        getRadius: (d) => 140 + 1100 * Math.sqrt(d.srMax / D.maxSr), getFillColor: (d) => [255, 160, 60, 72 * far * Math.pow(litOf(d), 1.5)],
        radiusUnits: "meters", radiusMaxPixels: 46, updateTriggers: { getFillColor: [h, tk, far] } }),
      new ScatterplotLayer({ id: "people", data: D.districts, parameters: additive, getPosition: (d) => [d.lon, d.lat],
        getRadius: (d) => 90 + 900 * Math.sqrt(rateAt(d.fr, h) / D.maxFr), getFillColor: (d) => [120, 165, 255, (14 + 66 * nightBlue) * far * (rateAt(d.fr, h) / d.frMax)],
        radiusUnits: "meters", radiusMaxPixels: 40, updateTriggers: { getRadius: h, getFillColor: [h, far] } }),
      new GeoJsonLayer({ id: "sales", data: feats, extruded: true, pickable: true, material: { ambient: 0.5, diffuse: 0.55, shininess: 4, specularColor: [60, 40, 20] },
        getElevation: (f) => { const d = D.byId.get(f.properties.id); return (25 + 1500 * Math.sqrt(Math.min(1, d.dens / D.maxDens)) * litOf(d)) * elev; },
        getFillColor: (f) => { const d = D.byId.get(f.properties.id); const lit = Math.min(1, litOf(d));
          if (selected === d.id) return [255, 255, 255, 240];
          if (opened.has(d.id)) return [255, 214, 120, 250];
          return [255, 128 + 52 * lit, 28 + 50 * lit * lit, 16 + 214 * lit * lit]; },
        updateTriggers: { getElevation: [h, tk, elev], getFillColor: [h, tk, selected, opened.size] },
        onClick: ({ object }) => object && select(object.properties.id) }),
      new ScatterplotLayer({ id: "gap", data: nightK > 0 && mode !== "wish" ? D.gaps : [], parameters: additive, stroked: true, filled: true, getPosition: (d) => [d.lon, d.lat],
        getRadius: (d) => (240 + 520 * Math.sqrt(d.sleepFood / D.gaps[0].sleepFood)) * (0.75 + 0.5 * pulse),
        getFillColor: [255, 70, 100, 30 * nightK], getLineColor: [255, 107, 125, 255 * nightK * (1 - 0.6 * pulse)],
        lineWidthUnits: "pixels", getLineWidth: 2, radiusUnits: "meters", radiusMaxPixels: 54, pickable: true,
        updateTriggers: { getRadius: now, getFillColor: nightK, getLineColor: now }, onClick: ({ object }) => object && select(object.id) }),
      new ScatterplotLayer({ id: "wish", data: wished, parameters: additive, stroked: true, filled: true, getPosition: (d) => [d.lon, d.lat],
        getRadius: (d) => { const fresh = clamp(1 - (now - (pulseAt[d.id] || 0)) / 1600, 0, 1); return (160 + 130 * Math.sqrt(wish[d.id])) * (1 + 1.6 * fresh); },
        getFillColor: [200, 220, 255, mode === "wish" ? 120 : 50], getLineColor: [255, 255, 255, mode === "wish" ? 230 : 90],
        lineWidthUnits: "pixels", getLineWidth: 2, radiusUnits: "meters", radiusMinPixels: 5, radiusMaxPixels: 60,
        updateTriggers: { getRadius: now, getFillColor: mode, getLineColor: mode } }),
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
    // 달의 자리: 호 위를 17시→06시로 지난다
    const t = (h - T0) / (T1 - T0), sky = $("sky"), arcTop = phone() ? 10 : 16, arcH = phone() ? 54 : 84;
    const yv = (1 - t) * (1 - t) * 28 + 2 * (1 - t) * t * -18 + t * t * 28;
    $("moon").style.left = `${4 + 92 * t}%`; $("moon").style.top = `${arcTop + (yv / 30) * arcH}px`;
    sky.style.setProperty("--night", clamp((h - 18) / 3, 0, 1).toFixed(2));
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

  // 여기 열어줘
  async function refreshWish() { try { const j = await getJSON(`${api()}/api/wish`, 5000); const now = performance.now(); for (const k in j.wish) if (j.wish[k] !== wish[k]) pulseAt[k] = now; wish = j.wish; wishTotal = j.total; drawWish(); } catch { drawWish(true); } }
  function drawWish(offline) {
    const top = Object.entries(wish).sort((a, b) => b[1] - a[1]).slice(0, 5).filter(([k]) => D.byId.has(k));
    $("wishBody").innerHTML = `
      <div class="wishbox reveal is-visible"><div class="total" id="wishTotal">${wishTotal.toLocaleString()}<small>명이 열어 달라고 했어요</small></div>
      <p>${offline ? "지금은 집계 서버에 닿지 않습니다. 표는 다시 연결되면 반영됩니다." : "왼쪽 밤 지도에서 골목을 누른 뒤 <b>여기 열어줘</b>를 눌러 보세요. 모두가 같은 지도를 봅니다."}</p></div>
      ${top.length ? `<h4 class="sub">지금 가장 많이 불린 골목</h4><ol class="rank">${top.map(([k, v], i) => { const d = D.byId.get(k); return `<li data-id="${k}"><span class="n">${i + 1}</span><span><b>${d.name}</b><small>${d.gu} · 밤 9시 이후 매출 ${pct(d.sShare[NIGHT], 1)}</small></span><span class="v">${v}<small>표</small></span></li>`; }).join("")}</ol>` : ""}`;
    $("wishBody").querySelectorAll("li").forEach((el) => { el.onclick = () => goTo(el.dataset.id); });
  }
  async function vote(id, btn) {
    btn.disabled = true;
    try {
      const r = await fetch(`${api()}/api/wish`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ id }), signal: AbortSignal.timeout(6000) });
      const j = await r.json(); if (!r.ok) throw new Error(j.error);
      wish[id] = j.count; wishTotal = j.total; pulseAt[id] = performance.now();
      btn.textContent = `고마워요 · ${j.count}표`; btn.classList.add("pop"); drawWish();
    } catch (e) { btn.textContent = "지금은 보낼 수 없어요"; }
    setTimeout(() => { btn.disabled = false; }, 1500);
  }

  // 사장님 예보
  async function drawOwner() {
    const d = D.byId.get(SEONGSU);
    let fc = [], src = "";
    try { const j = await getJSON(`${api()}/api/live`, 5000); fc = (j.areas.find((a) => a.area === "성수카페거리") || {}).fcst || []; src = "서울시 실시간 도시데이터 예보"; }
    catch { try { const j = await getJSON(`${import.meta.env.BASE_URL}data/night-snapshot.json`); fc = j.fcst["성수카페거리"] || []; src = "저장해 둔 서울시 예보"; } catch {} }
    const at = (hr) => fc.find((f) => +f.t.slice(11, 13) === hr);
    const f22 = at(22) || fc[Math.min(4, fc.length - 1)], mx = Math.max(1, ...fc.map((f) => f.max));
    const head = f22 ? `오늘 밤 ${+f22.t.slice(11, 13)}시, 성수 카페거리에 <span class="c-people">${(f22.min / 1e4).toFixed(1)}만~${(f22.max / 1e4).toFixed(1)}만 명</span>이 남습니다` : `오늘 밤에도 성수 카페거리에는 사람이 남습니다`;
    const isOpen = opened.has(SEONGSU);
    $("ownerBody").innerHTML = `
      <div class="phone reveal is-visible"><div class="screen">
        <div class="status"><span>오후 4:00</span><span>성수동 카페거리 사장님</span></div>
        <div class="noti ${isOpen ? "done" : ""}">
          <div class="from"><span class="lamp"></span>골목예보 · 오늘 밤 예보</div>
          <h5>${isOpen ? "오늘 한 시간 더 엽니다" : head}</h5>
          <p>${isOpen ? "시민 지도에 '오늘 늦게까지 여는 골목'으로 불이 켜졌습니다. 내일 아침에 어젯밤 결과를 알려 드릴게요." : `이 골목 가게들은 저녁에 하루 매출의 ${pct(d.sShare[EVE])}를 올리지만 밤 9시 이후에는 <b class="c-gap">${pct(d.sShare[NIGHT], 1)}</b>뿐입니다. 사람은 남는데 불이 먼저 꺼지는 시간입니다.`}</p>
          ${fc.length ? `<div class="bars">${fc.slice(0, 9).map((f) => `<i class="${f22 && f.t === f22.t ? "now" : ""}" data-h="${+f.t.slice(11, 13)}시" style="height:${Math.max(8, (f.max / mx) * 100)}%"></i>`).join("")}</div>` : ""}
          <button class="btn" id="ownerOpen">${isOpen ? "취소하기" : "오늘 한 시간 더 열기"}</button>
        </div>
        <p class="fine">${src ? `${src} 기준. ` : ""}시연 화면입니다. 실제 서비스에서는 상인회 단위로 알림이 갑니다.</p>
      </div></div>`;
    $("ownerOpen").onclick = () => { opened.has(SEONGSU) ? opened.delete(SEONGSU) : opened.add(SEONGSU); drawOwner(); };
  }

  // 장면
  const pins = [];
  function setMode(m) {
    if (m === mode && m !== "night") return;
    mode = m; stage.dataset.mode = m; pins.splice(0).forEach((p) => p.remove());
    if (m !== "pick") select(null);
    if (m === "night") { setPlaying(!calm); fly({ center: [126.99, 37.548], zoom: overviewZoom(), pitch: 50, bearing: -10 }); return; }
    setPlaying(false); h = 22.5;
    if (m === "seongsu") fly({ center: [127.056, 37.5435], zoom: phone() ? 13 : 13.9, pitch: 58, bearing: 18 });
    if (m === "owner") { fly({ center: [127.0555, 37.5425], zoom: phone() ? 13.6 : 14.6, pitch: 60, bearing: -20 }); drawOwner(); }
    if (m === "wish") { fly({ center: [126.99, 37.548], zoom: overviewZoom() + 0.2, pitch: 42, bearing: 0 }); refreshWish(); }
    if (m === "pick") {
      fly({ center: [126.99, 37.555], zoom: overviewZoom(), pitch: 40, bearing: 0 });
      const pin = (d, label, cls) => { const el = document.createElement("div"); el.className = `pin ${cls}`; el.textContent = label; el.onclick = () => goTo(d.id); pins.push(new maplibregl.Marker({ element: el }).setLngLat([d.lon, d.lat]).addTo(map)); };
      D.gaps.slice(0, 10).forEach((d, i) => pin(d, i + 1, ""));
      D.moon.sites.forEach((s) => pin(D.byId.get(s.district), "☾", "moonpin"));
    }
  }
  document.querySelectorAll("#pickBody li").forEach((el) => { el.onclick = () => goTo(el.dataset.id); });

  // 오늘 밤 성수
  const title = nightWindow().title;
  $("seongsuTitle").textContent = title; $("navSeongsu").textContent = title; $("heroSeongsu").textContent = `${title} 보기`;
  const drawSeongsu = () => seongsuHTML().then((html) => { $("seongsuBody").innerHTML = html; });
  drawSeongsu(); setInterval(() => { if (!document.hidden) drawSeongsu(); }, 120000);
  setInterval(() => { if (!document.hidden && (mode === "wish" || mode === "night")) refreshWish(); }, 5000);
  refreshWish();

  // 글이 넘어가면 장면이 바뀐다
  const chapters = [...document.querySelectorAll(".chapter")];
  const scene = new IntersectionObserver((es) => {
    for (const e of es) if (e.isIntersecting) {
      setMode(e.target.dataset.mode);
      document.querySelectorAll("#nav a").forEach((a) => a.classList.toggle("on", a.getAttribute("href") === `#${e.target.id}`));
    }
  }, { rootMargin: phone() ? "-62% 0px -30% 0px" : "-42% 0px -52% 0px" });
  chapters.forEach((c) => scene.observe(c));
  const rev = new IntersectionObserver((es) => { for (const e of es) if (e.isIntersecting) { e.target.classList.add("is-visible"); e.target.querySelectorAll("[data-to]").forEach(countUp); rev.unobserve(e.target); } }, { threshold: 0.2 });
  const watch = () => document.querySelectorAll(".reveal:not(.is-visible)").forEach((el) => rev.observe(el));
  watch();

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
    if (playing) { h += (dt * (T1 - T0)) / LOOP_SECONDS; if (h > T1) h = T0; }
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
  map.on("load", () => { map.jumpTo({ zoom: overviewZoom() }); stage.dataset.mode = "night"; requestAnimationFrame(frame); });
  addEventListener("resize", () => { map.resize(); });
  window.__gy = { map, D, set: (v) => { h = v; setPlaying(false); }, select, setMode, watch };
}
main();
