// "오늘 밤 성수": 서울 실시간 도시데이터(인구·신한카드 결제)를 5분마다 기록한 것을 그린다.
// 서버에 닿지 않으면 배포 때 함께 넣은 data/night-snapshot.json 으로 그린다.
const API = () => (location.hostname === "localhost" || location.hostname === "127.0.0.1" ? "" : window.GOLMOK_API || "");
const PLACES = [
  { area: "성수카페거리", label: "성수 카페거리", color: "#ff4d5e" },
  { area: "건대입구역", label: "건대입구역", color: "#f6e7a8" },
];
const KST = 9 * 3600e3;
const kstNow = () => new Date(Date.now() + KST); // UTC 메서드로 읽으면 한국 시각
const parseP = (s) => (s ? Date.parse(s.replace(" ", "T") + ":00+09:00") : NaN); // "2026-12-18 16:30"
const parseC = (s) => (s ? Date.parse(`${s.slice(0, 4)}-${s.slice(4, 6)}-${s.slice(6, 8)}T${s.slice(9, 11)}:${s.slice(11, 13)}:00+09:00`) : NaN); // "20261218 1640"
const hm = (t) => { const d = new Date(t + KST); return `${String(d.getUTCHours()).padStart(2, "0")}:${String(d.getUTCMinutes()).padStart(2, "0")}`; };

/** 지금 보여 줄 밤(17시~다음 날 06시)의 시작·끝과 제목. 낮에는 지난밤을 보여 준다. */
export function nightWindow() {
  const n = kstNow(), h = n.getUTCHours();
  const day0 = Date.UTC(n.getUTCFullYear(), n.getUTCMonth(), n.getUTCDate()) - KST; // 오늘 00:00 KST
  const start = h >= 17 ? day0 + 17 * 3600e3 : day0 - 7 * 3600e3;
  return { start, end: start + 13 * 3600e3, live: h >= 17 || h < 6, title: h >= 6 && h < 17 ? "어젯밤 성수" : "오늘 밤 성수" };
}

async function getJSON(url, ms = 6000) {
  const r = await fetch(url, { signal: AbortSignal.timeout(ms) });
  if (!r.ok) throw new Error(r.status);
  return r.json();
}

async function loadNight() {
  try {
    const [hist, live, survey] = await Promise.all([
      Promise.all(PLACES.map((p) => getJSON(`${API()}/api/history?area=${encodeURIComponent(p.area)}`))),
      getJSON(`${API()}/api/live`),
      getJSON(`${API()}/api/survey`).catch(() => ({ surveys: [] })),
    ]);
    const fc = {};
    for (const a of live.areas) if (PLACES.some((p) => p.area === a.area)) fc[a.area] = a.fcst;
    return { source: "live", rows: Object.fromEntries(hist.map((h) => [h.area, h.rows])), fcst: fc, surveys: survey.surveys };
  } catch {
    const snap = await getJSON(`${import.meta.env.BASE_URL}data/night-snapshot.json`);
    return { ...snap, source: "snapshot" };
  }
}

function series(rows, win) {
  const people = [], pay = [];
  const seenP = new Set(), seenC = new Set();
  for (const r of rows || []) {
    const tp = parseP(r.pTime), tc = parseC(r.cTime);
    if (tp >= win.start - 3600e3 && tp <= win.end && r.pMin != null && !seenP.has(tp)) { seenP.add(tp); people.push({ t: tp, v: (r.pMin + r.pMax) / 2, min: r.pMin, max: r.pMax }); }
    if (tc >= win.start - 3600e3 && tc <= win.end && r.cCnt != null && !seenC.has(tc)) { seenC.add(tc); pay.push({ t: tc, v: r.cCnt, amt: ((r.cMin || 0) + (r.cMax || 0)) / 2 }); }
  }
  people.sort((a, b) => a.t - b.t); pay.sort((a, b) => a.t - b.t);
  // 결제 건수는 10분 단위라 들쭉날쭉해서 앞뒤 30분 평균으로 본다
  const smooth = pay.map((p) => { const near = pay.filter((q) => Math.abs(q.t - p.t) <= 15 * 60e3); return { ...p, v: near.reduce((a, q) => a + q.v, 0) / near.length }; });
  // 기준(100): 17~20시 사이 평균. 아직 그 구간이 없으면 지금까지의 평균
  const base = (arr) => { const e = arr.filter((x) => x.t >= win.start && x.t < win.start + 3 * 3600e3); const s = e.length ? e : arr; return s.length ? s.reduce((a, x) => a + x.v, 0) / s.length : 1; };
  return { people, pay: smooth, bp: base(people), bc: base(smooth) };
}

function chart(place, s, fcst, win) {
  const W = 340, H = 170, L = 8, R = 8, T = 14, B = 24;
  const x = (t) => L + ((t - win.start) / (win.end - win.start)) * (W - L - R);
  const y = (v) => T + (1 - Math.min(1.25, v) / 1.25) * (H - T - B);
  const line = (arr, b) => arr.filter((p) => p.t >= win.start).map((p) => `${x(p.t).toFixed(1)},${y(p.v / b).toFixed(1)}`).join(" ");
  const lastP = s.people[s.people.length - 1];
  const fc = (fcst || []).map((f) => ({ t: parseP(f.t), v: (f.min + f.max) / 2 })).filter((f) => f.t <= win.end && (!lastP || f.t > lastP.t));
  const fcPts = (lastP ? [lastP, ...fc] : fc).map((p) => `${x(p.t).toFixed(1)},${y(p.v / s.bp).toFixed(1)}`).join(" ");
  const hours = [17, 19, 21, 23, 25, 27, 29].map((h) => `<text x="${x(win.start + (h - 17) * 3600e3)}" y="${H - 6}" text-anchor="middle" font-size="9.5" fill="#8b94a8">${h % 24}시</text>`).join("");
  const nine = x(win.start + 4 * 3600e3);
  return `
  <svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${place.label} 시간별 사람과 카드 결제">
    <rect x="${nine}" y="${T}" width="${W - R - nine}" height="${H - T - B}" fill="rgba(255,77,94,0.06)"/>
    <line x1="${L}" x2="${W - R}" y1="${y(1)}" y2="${y(1)}" stroke="rgba(255,255,255,0.14)" stroke-dasharray="2 4"/>
    <text x="${W - R}" y="${y(1) - 4}" text-anchor="end" font-size="9" fill="#667086">저녁 수준 100</text>
    <text x="${nine + 4}" y="${T + 10}" font-size="9" fill="#ff8a95">밤 9시 이후</text>
    <polyline points="${line(s.pay, s.bc)}" fill="none" stroke="#ffb454" stroke-width="2.4" stroke-linejoin="round" stroke-linecap="round"/>
    <polyline points="${line(s.people, s.bp)}" fill="none" stroke="#5aa9ff" stroke-width="2.4" stroke-linejoin="round" stroke-linecap="round"/>
    <polyline points="${fcPts}" fill="none" stroke="#5aa9ff" stroke-width="2" stroke-dasharray="3 5" opacity="0.75"/>
    ${hours}
  </svg>`;
}

function summaryLine(s) {
  const p = s.people[s.people.length - 1], c = s.pay[s.pay.length - 1];
  if (!p || !c) return { people: "–", pay: "–", pk: null, ck: null };
  return { people: `${(p.min / 1e4).toFixed(1)}만~${(p.max / 1e4).toFixed(1)}만 명`, pay: `${Math.round(c.v)}건`, pk: Math.round((p.v / s.bp) * 100), ck: Math.round((c.v / s.bc) * 100), at: hm(p.t) };
}

export async function seongsuHTML() {
  const win = nightWindow();
  const N = await loadNight();
  const blocks = PLACES.map((pl) => {
    const s = series(N.rows[pl.area], win);
    const m = summaryLine(s);
    return `
      <div class="place">
        <div class="ptitle"><i style="background:${pl.color}"></i>${pl.label}<small>${m.at ? `${m.at} 기준` : "기록 대기"}</small></div>
        <div class="pnums">
          <div><span>사람</span><b class="p">${m.pk ?? "–"}<em>%</em></b><small>${m.people}</small></div>
          <div><span>카드 결제</span><b class="s">${m.ck ?? "–"}<em>%</em></b><small>10분에 ${m.pay}</small></div>
        </div>
        ${chart(pl, s, N.fcst[pl.area], win)}
      </div>`;
  }).join("");
  const sv = (N.surveys || []).filter((v) => v.total >= 5).sort((a, b) => (a.startedAt || "").localeCompare(b.startedAt || ""));
  const survey = sv.length
    ? `<h3>직접 걸어서 센 골목 불빛</h3><div class="walks">${sv.map((v) => `<div><b>${Math.round((v.open / v.total) * 100)}%</b><span>${hm(Date.parse(v.startedAt))} · ${v.alley || "골목"}</span><small>가게 ${v.total}곳 중 ${v.open}곳 열림</small></div>`).join("")}</div>`
    : `<h3>직접 걸어서 센 골목 불빛</h3><p class="lead">오늘 밤 연무장길을 두 번 걸으며 가게마다 열림·닫힘을 기록합니다. 결과가 들어오면 여기에 표시됩니다.</p>`;
  return `
    <h2>${win.title}</h2>
    <p class="lead">대회가 열린 성수에서 ${win.live ? "지금" : "지난밤"} 벌어진 일입니다. 저녁(17~20시) 평균을 100으로 놓고, <b style="color:#5aa9ff">거리의 사람</b>과 <b style="color:#ffb454">카드 결제 건수</b>가 밤에 얼마나 남는지 봅니다. 점선은 서울시의 인구 예보입니다.</p>
    ${blocks}
    ${survey}
    <p class="foot">자료: 서울 실시간 도시데이터(OA-21285)의 실시간 인구(KT)와 실시간 상권(신한카드 결제), 5분 간격으로 기록. 결제 건수는 앞뒤 30분 평균. ${N.source === "snapshot" ? "지금은 서버에 닿지 않아 저장해 둔 기록을 보여 줍니다." : "실시간 연결됨."}</p>`;
}
