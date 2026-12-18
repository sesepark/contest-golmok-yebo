import "maplibre-gl/dist/maplibre-gl.css";
import "./style.css";
import maplibregl from "maplibre-gl";
import { MapboxOverlay } from "@deck.gl/mapbox";
import { GeoJsonLayer, ScatterplotLayer } from "@deck.gl/layers";
import { seongsuHTML, nightWindow } from "./seongsu.js";

// 집계 구간: 00~06, 06~11, 11~14, 14~17, 17~21, 21~24
const HOURS = [6, 5, 3, 3, 4, 3];
const MID = [3, 8.5, 12.5, 15.5, 19, 22.5];
const BAND_LABEL = ["00~06시", "06~11시", "11~14시", "14~17시", "17~21시", "21~24시"];
const EVE = 4;
const T0 = 17, T1 = 30; // 17시 → 다음 날 06시
const LOOP_SECONDS = 26;

const $ = (id) => document.getElementById(id);
const fmt억 = (won) => (won >= 1e12 ? `${(won / 1e12).toFixed(1)}조` : `${Math.round(won / 1e8).toLocaleString()}억`);
const pct = (x, d = 0) => `${(x * 100).toFixed(d)}%`;

/** 구간 중앙값 사이를 이어서, 임의의 시각 h(0~24)의 시간당 값을 돌려준다. */
function rateAt(perHour, h) {
  h = ((h % 24) + 24) % 24;
  for (let i = 0; i < 6; i++) {
    const a = MID[i], b = i === 5 ? MID[0] + 24 : MID[i + 1];
    const hh = h < MID[0] ? h + 24 : h;
    if (hh >= a && hh <= b) {
      const t = (hh - a) / (b - a);
      const e = t * t * (3 - 2 * t);
      return perHour[i] * (1 - e) + perHour[(i + 1) % 6] * e;
    }
  }
  return perHour[0];
}
const bandOf = (h) => { h %= 24; return h < 6 ? 0 : h < 11 ? 1 : h < 14 ? 2 : h < 17 ? 3 : h < 21 ? 4 : 5; };

async function load() {
  const [districts, geo, summary, moon] = await Promise.all(
    ["districts.json", "districts.geojson", "summary.json", "moonlight.json"].map((f) => fetch(`${import.meta.env.BASE_URL}data/${f}`).then((r) => r.json()))
  );
  const byId = new Map();
  for (const d of districts) {
    d.sr = d.s.map((v, i) => v / HOURS[i]); // 시간당 매출
    d.fr = d.f.map((v, i) => v / HOURS[i]); // 시간당 유동인구
    d.srMax = Math.max(...d.sr) || 1;
    d.dens = d.srMax / Math.max(d.area, 20000); // 면적당 시간당 매출의 하루 최고값
    d.frMax = Math.max(...d.fr) || 1;
    byId.set(d.id, d);
  }
  // 빈칸: 외식 비중이 있는 골목·시장 가운데 '잠자는 밤 매출'이 큰 곳
  const gaps = districts
    .filter((d) => d.ranked && d.foodShare >= 0.3 && d.sleepFood > 0 && d.type !== "관광특구")
    .sort((a, b) => b.sleepFood - a.sleepFood)
    .slice(0, 80);
  gaps.forEach((d, i) => { d.gapRank = i + 1; });
  const maxSr = Math.max(...districts.map((d) => d.srMax));
  const dens = districts.map((d) => d.dens).sort((a, b) => a - b);
  const maxDens = dens[Math.floor(dens.length * 0.995)];
  const maxFr = Math.max(...districts.map((d) => d.frMax));
  return { districts, geo, summary, byId, gaps, maxSr, maxFr, maxDens, moon };
}

function captionFor(h, S) {
  const hh = h % 24;
  const sr = S.salesShare.map((v, i) => v / HOURS[i]);
  const fr = S.flowShare.map((v, i) => v / HOURS[i]);
  const keepS = Math.round((sr[5] / sr[EVE]) * 100), keepF = Math.round((fr[5] / fr[EVE]) * 100);
  const dawnS = Math.round((sr[0] / sr[EVE]) * 100);
  if (h < 20.2) return `저녁 7시, 서울의 가게가 <em>가장 밝은</em> 시간입니다.<small>기둥 높이와 밝기는 가게 매출, 파란 빛은 거리의 사람</small>`;
  if (h < 21.6) return `밤 9시. <em>가게 불</em>이 꺼지기 시작합니다.`;
  if (h < 24) return `거리의 사람은 저녁의 <em class="p">${keepF}%</em>가 남았는데,<br/>매출은 <em>${keepS}%</em>만 남았습니다.<small><em class="g">빨간 고리</em>는 사람은 있는데 매출이 사라진 골목, 서울 밤의 빈칸입니다</small>`;
  if (hh < 3) return `자정. 불이 남은 곳은 <em>홍대, 강남, 건대, 이태원</em> 몇 곳뿐입니다.`;
  return `새벽. 서울 가게 매출은 저녁의 <em>${dawnS}%</em>입니다.<small>골목을 누르면 그 골목의 하루를 볼 수 있어요</small>`;
}

function cardHTML(d, S) {
  const W = 294, H = 120, pad = 6, bw = (W - pad * 2) / 6;
  const max = Math.max(...d.sShare.map((v, i) => v / HOURS[i]), ...d.fShare.map((v, i) => v / HOURS[i]));
  const y = (v) => H - 18 - (v / max) * (H - 30);
  const bars = d.sShare.map((v, i) => {
    const r = v / HOURS[i];
    return `<rect x="${pad + i * bw + 6}" y="${y(r)}" width="${bw - 12}" height="${H - 18 - y(r)}" rx="3" fill="#ffb454" opacity="${i === 5 ? 1 : 0.55}"/>`;
  }).join("");
  const pts = d.fShare.map((v, i) => `${pad + i * bw + bw / 2},${y(v / HOURS[i])}`).join(" ");
  const labels = BAND_LABEL.map((b, i) => `<text x="${pad + i * bw + bw / 2}" y="${H - 4}" text-anchor="middle" font-size="9" fill="#8b94a8">${b.replace("시", "")}</text>`).join("");
  const keep = d.keep == null ? "–" : `${Math.round(d.keep * 100)}%`;
  const note = d.sleep > 0
    ? `밤 9시 이후 이 골목을 지나는 사람이 서울 중간 수준만큼만 소비해도 한 해 <b style="color:#ff4d5e">${fmt억(d.sleep)} 원</b>의 매출이 더 생깁니다.`
    : `밤 9시 이후에도 저녁의 흐름이 이어지는 골목입니다. 서울 중간 수준(${Math.round(S.medianKeep * 100)}%)보다 밤 매출이 잘 버팁니다.`;
  return `
    <button class="close" aria-label="닫기">×</button>
    <h2>${d.name}</h2>
    <div class="meta">${d.gu} ${d.dong} · ${d.type}${d.gapRank ? ` · 빈칸 ${d.gapRank}위` : ""}</div>
    <div class="big">
      <div><span>밤 9~12시 매출 비중</span><b>${pct(d.sShare[5], 1)}</b></div>
      <div><span>같은 시간 유동인구 비중</span><b style="color:#5aa9ff">${pct(d.fShare[5], 1)}</b></div>
      <div><span>연 매출 (2025)</span><b>${fmt억(d.sales)}</b></div>
      <div class="sleep"><span>잠자는 밤 매출</span><b>${d.sleep > 0 ? fmt억(d.sleep) : "0"}</b></div>
    </div>
    <svg viewBox="0 0 ${W} ${H}" role="img" aria-label="시간대별 매출과 유동인구">
      ${bars}
      <polyline points="${pts}" fill="none" stroke="#5aa9ff" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"/>
      ${d.fShare.map((v, i) => `<circle cx="${pad + i * bw + bw / 2}" cy="${y(v / HOURS[i])}" r="3" fill="#5aa9ff"/>`).join("")}
      ${labels}
    </svg>
    <div class="legend"><span><i style="background:#ffb454"></i>시간당 매출</span><span><i style="background:#5aa9ff"></i>시간당 유동인구</span><span>밤 유지율 ${keep}</span></div>
    <p class="note">${note}</p>`;
}

async function main() {
  const D = await load();
  const map = new maplibregl.Map({
    container: "map",
    style: "https://tiles.openfreemap.org/styles/dark",
    center: [126.99, 37.535], zoom: innerWidth < 760 ? 9.9 : 11.15, pitch: 54, bearing: -12,
    minZoom: 9.5, maxZoom: 16, maxPitch: 70, attributionControl: false,
    maxBounds: [[126.55, 37.3], [127.45, 37.82]],
  });
  const phone = innerWidth < 760;
  if (phone) map.setPadding({ top: 150, bottom: 250, left: 0, right: 0 });
  map.on("style.load", () => {
    for (const l of map.getStyle().layers) {
      if (l.type === "background") map.setPaintProperty(l.id, "background-color", "#05070c");
      if (l.type === "symbol") map.setPaintProperty(l.id, "text-opacity", l.id.includes("place") ? 0.55 : 0.18);
      if (l.id.includes("water") && l.type === "fill") map.setPaintProperty(l.id, "fill-color", "#0b1526");
      if (l.type === "line") map.setPaintProperty(l.id, "line-opacity", 0.35);
    }
  });

  const overlay = new MapboxOverlay({ interleaved: false, layers: [] });
  map.addControl(overlay);
  const additive = { depthWriteEnabled: false, blendColorOperation: "add", blendColorSrcFactor: "src-alpha", blendColorDstFactor: "one", blendAlphaSrcFactor: "one", blendAlphaDstFactor: "one" };

  let h = T0, playing = true, selected = null, last = performance.now();
  const feats = D.geo.features.filter((f) => D.byId.has(f.properties.id));

  function render(now) {
    const pulse = (Math.sin(now / 380) + 1) / 2;
    const nightBlue = h < 19.5 ? 0.25 : h < 22 ? 0.25 + 0.75 * ((h - 19.5) / 2.5) : 1;
    const nightK = h < 21 ? 0 : h < 21.8 ? (h - 21) / 0.8 : h < 24 ? 1 : Math.max(0.35, 1 - (h - 24) / 2);
    overlay.setProps({
      layers: [
        new ScatterplotLayer({
          id: "spill", data: D.districts, parameters: additive,
          getPosition: (d) => [d.lon, d.lat],
          getRadius: (d) => 140 + 1100 * Math.sqrt(d.srMax / D.maxSr),
          getFillColor: (d) => [255, 160, 60, 70 * Math.pow(rateAt(d.sr, h) / d.srMax, 1.5)],
          radiusUnits: "meters", radiusMaxPixels: 46, updateTriggers: { getFillColor: h },
        }),
        new ScatterplotLayer({
          id: "people", data: D.districts, parameters: additive,
          getPosition: (d) => [d.lon, d.lat],
          getRadius: (d) => 90 + 900 * Math.sqrt(rateAt(d.fr, h) / D.maxFr),
          getFillColor: (d) => [70, 150, 255, (14 + 62 * nightBlue) * (rateAt(d.fr, h) / d.frMax)],
          radiusUnits: "meters", radiusMaxPixels: 40, updateTriggers: { getRadius: h, getFillColor: h },
        }),
        new GeoJsonLayer({
          id: "sales", data: feats, extruded: true, pickable: true, material: { ambient: 0.5, diffuse: 0.55, shininess: 4, specularColor: [60, 40, 20] },
          getElevation: (f) => { const d = D.byId.get(f.properties.id); return 25 + 1500 * Math.sqrt(Math.min(1, d.dens / D.maxDens)) * (rateAt(d.sr, h) / d.srMax); },
          getFillColor: (f) => {
            const d = D.byId.get(f.properties.id);
            const lit = Math.min(1, rateAt(d.sr, h) / d.srMax);
            const sel = selected === d.id;
            return sel ? [255, 255, 255, 240] : [255, 128 + 52 * lit, 28 + 50 * lit * lit, 16 + 214 * lit * lit];
          },
          updateTriggers: { getElevation: h, getFillColor: [h, selected] },
          onClick: ({ object }) => object && select(object.properties.id),
        }),
        new ScatterplotLayer({
          id: "gap", data: nightK > 0 ? D.gaps : [], parameters: additive, stroked: true, filled: true,
          getPosition: (d) => [d.lon, d.lat],
          getRadius: (d) => (240 + 520 * Math.sqrt(d.sleepFood / D.gaps[0].sleepFood)) * (0.75 + 0.5 * pulse),
          getFillColor: [255, 60, 80, 34 * nightK], getLineColor: [255, 77, 94, 255 * nightK * (1 - 0.6 * pulse)],
          lineWidthUnits: "pixels", getLineWidth: 2, radiusUnits: "meters", radiusMaxPixels: 54, pickable: true,
          updateTriggers: { getRadius: now, getFillColor: nightK, getLineColor: now },
          onClick: ({ object }) => object && select(object.id),
        }),
      ],
    });
  }

  function hud() {
    const hh = h % 24;
    $("clockTime").textContent = `${String(Math.floor(hh)).padStart(2, "0")}:${String(Math.floor((hh % 1) * 6) * 10).padStart(2, "0")}`;
    $("clockBand").textContent = `${BAND_LABEL[bandOf(h)]} 집계 구간`;
    const sr = D.summary.salesShare.map((v, i) => v / HOURS[i]), fr = D.summary.flowShare.map((v, i) => v / HOURS[i]);
    const p = Math.min(1.2, rateAt(fr, h) / fr[EVE]), s = Math.min(1.2, rateAt(sr, h) / sr[EVE]);
    $("mPeople").textContent = `${Math.round(p * 100)}%`; $("mSales").textContent = `${Math.round(s * 100)}%`;
    $("barPeople").style.width = `${Math.min(100, p * 100)}%`; $("barSales").style.width = `${Math.min(100, s * 100)}%`;
    const c = captionFor(h, D.summary);
    if ($("caption").dataset.c !== c) { $("caption").dataset.c = c; $("caption").innerHTML = c; }
    $("scrub").value = h;
  }

  function select(id) {
    selected = id;
    const card = $("card");
    if (!id) { card.hidden = true; return; }
    card.innerHTML = cardHTML(D.byId.get(id), D.summary);
    card.hidden = false;
    card.querySelector(".close").onclick = () => select(null);
    playing = false; $("play").textContent = "▶";
  }

  function frame(now) {
    const dt = Math.min(0.1, (now - last) / 1000); last = now;
    if (playing) { h += (dt * (T1 - T0)) / LOOP_SECONDS; if (h > T1) h = T0; }
    render(now); hud();
    requestAnimationFrame(frame);
  }
  // 달빛야장 2기 후보 화면
  const pins = [];
  function panelHTML() {
    const top = D.gaps.slice(0, 10);
    const avg = D.summary.salesShare[5];
    const li = (d, i) => `<li data-id="${d.id}"><span class="n">${i + 1}</span><span><b>${d.name}</b><small>${d.gu} · 밤 9시 이후 매출 ${pct(d.sShare[5], 1)}</small></span><span class="v">${fmt억(d.sleepFood)}<small>잠자는 밤 매출</small></span></li>`;
    const moon = D.moon.sites.map((m) => {
      const d = D.byId.get(m.district);
      return `<li class="moon" data-id="${d.id}"><span class="n">☾</span><span><b>${m.name}</b><small>${m.gu}${m.match === "추정" ? " · 가까운 상권 기준" : ""}</small></span><span class="v">${pct(d.sShare[5], 1)}<small>밤 9시 이후 매출</small></span></li>`;
    }).join("");
    return `
      <h2>다음 달빛야장은<br/>빈칸에 열어야 합니다</h2>
      <p class="lead">1기 6곳은 이미 밤이 밝은 골목이었습니다. 서울 상권의 밤 9시 이후 매출 비중은 평균 ${pct(avg, 1)}입니다. 2기 10곳은 사람이 남아 있는데 불이 꺼지는 골목에서 고르자는 제안입니다.</p>
      <h3>2기 후보 10곳 · 저녁엔 붐비고 밤엔 비는 외식 골목</h3>
      <ol>${top.map(li).join("")}</ol>
      <h3>1기 달빛야장 6곳</h3>
      <ol>${moon}</ol>
      <p class="foot">잠자는 밤 매출: 저녁(17~21시) 외식 매출이 밤 유동인구만큼, 서울 중간 수준 비율로 이어졌을 때의 매출에서 실제 밤(21~24시) 외식 매출을 뺀 값. 2025년 한 해 기준 추정이며 야장 구역과 상권 경계는 정확히 같지 않습니다.</p>`;
  }
  function setMode(mode) {
    document.body.classList.toggle("pick", mode === "pick");
    for (const b of $("tabs").children) b.classList.toggle("on", b.dataset.mode === mode);
    pins.splice(0).forEach((m) => m.remove());
    const panel = $("panel");
    document.body.classList.toggle("side", mode !== "night");
    if (mode === "night") { panel.hidden = true; playing = true; $("play").textContent = "❚❚"; return; }
    if (mode === "seongsu") {
      h = 22.5; playing = false; $("play").textContent = "▶"; select(null);
      panel.innerHTML = `<h2>${nightWindow().title}</h2><p class="lead">기록을 불러오는 중…</p>`; panel.hidden = false;
      map.flyTo({ center: [127.056, 37.5435], zoom: innerWidth < 760 ? 13.2 : 14.2, pitch: 58, bearing: 18, duration: 1800 });
      seongsuHTML().then((html) => { if (document.body.classList.contains("side") && !document.body.classList.contains("pick")) panel.innerHTML = html; });
      return;
    }
    h = 22.5; playing = false; $("play").textContent = "▶";
    panel.innerHTML = panelHTML(); panel.hidden = false;
    const go = (id) => {
      const d = D.byId.get(id);
      map.flyTo({ center: [d.lon, d.lat], zoom: 13.6, pitch: 58, duration: 1600 });
      select(id);
      panel.querySelectorAll("li").forEach((el) => el.classList.toggle("on", el.dataset.id === id));
    };
    panel.querySelectorAll("li").forEach((el) => { el.onclick = () => go(el.dataset.id); });
    const pin = (d, label, cls) => {
      const el = document.createElement("div"); el.className = `pin ${cls}`; el.textContent = label; el.onclick = () => go(d.id);
      pins.push(new maplibregl.Marker({ element: el }).setLngLat([d.lon, d.lat]).addTo(map));
    };
    D.gaps.slice(0, 10).forEach((d, i) => pin(d, i + 1, ""));
    D.moon.sites.forEach((m) => pin(D.byId.get(m.district), "☾", "moon"));
    map.flyTo({ center: [127.0, 37.55], zoom: innerWidth < 760 ? 9.8 : 10.9, pitch: 45, bearing: 0, duration: 1400 });
  }
  for (const b of $("tabs").children) b.onclick = () => setMode(b.dataset.mode);
  $("tabSeongsu").textContent = nightWindow().title;

  $("play").onclick = () => { playing = !playing; $("play").textContent = playing ? "❚❚" : "▶"; };
  $("scrub").oninput = (e) => { h = +e.target.value; playing = false; $("play").textContent = "▶"; };
  map.on("load", () => {
    requestAnimationFrame(frame);
    map.easeTo({ bearing: 8, zoom: map.getZoom() + 0.25, duration: 24000, easing: (t) => t });
  });
  { const m = new URLSearchParams(location.search).get("m"); if (m === "pick" || m === "seongsu") map.once("load", () => setMode(m)); }
  window.__gy = { map, D, set: (v) => { h = v; playing = false; }, select, setMode };
}
main();
