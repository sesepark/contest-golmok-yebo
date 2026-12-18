// 첫 화면: 서울 상권 1,577곳의 실제 자리에 저녁 불빛을 켜고, 시계가 밤 11시로 가는 동안
// 실제 밤 매출 비율만큼 불을 끈다. 푸른 점(거리의 사람)은 실제 비율만큼 남는다. 끝나면 달 자리로 걷힌다.
const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;

export function shouldIntro() {
  // index.html 머리의 스크립트가 첫 화면 전에 정해 둔다
  return document.documentElement.classList.contains("intro-show");
}

/** dataPromise 는 load() 결과(D). 연출은 데이터가 늦어도 글자부터 시작한다. */
export function runIntro(dataPromise, target) {
  const el = document.getElementById("intro");
  if (!shouldIntro()) { el.remove(); return Promise.resolve(); }
  try { sessionStorage.setItem("gy-intro", "1"); } catch {}
  el.hidden = false;
  document.documentElement.classList.add("intro-on");
  const cv = document.getElementById("introCity"), ctx = cv.getContext("2d");
  const dpr = Math.min(2, devicePixelRatio || 1);
  const size = () => { cv.width = innerWidth * dpr; cv.height = innerHeight * dpr; };
  size(); addEventListener("resize", size);
  let pts = null, done = false;
  // 시간은 화면이 실제로 그려진 만큼만 흐른다: 데이터가 오기 전에는 멈춰 있고(최대 6초),
  // 지도·데이터 준비로 화면이 잠깐 멈춰도 그 사이를 건너뛰지 않는다(한 번에 최대 50ms)
  const DUR = 6400, tStart = performance.now();
  let acc = 0, last = null;
  const keyP = document.getElementById("keyP"), keyS = document.getElementById("keyS");
  let aP = null, aS = null;

  dataPromise.then((D) => {
    const ds = D.districts, lon = ds.map((d) => d.lon), lat = ds.map((d) => d.lat);
    const x0 = Math.min(...lon), x1 = Math.max(...lon), y0 = Math.min(...lat), y1 = Math.max(...lat);
    pts = ds.map((d) => {
      const eve = d.sr[4], night = d.sr[5], fe = d.fr[4], fn = d.fr[5];
      return { u: (d.lon - x0) / (x1 - x0), v: 1 - (d.lat - y0) / (y1 - y0), s: Math.sqrt(d.srMax / D.maxSr), keep: eve ? Math.min(1, night / eve) : 0, fkeep: fe ? Math.min(1, fn / fe) : 0, f: Math.sqrt(d.frMax / D.maxFr), r: Math.random() };
    });
    // 설명 화살표를 붙일 점: 왼쪽에서 매출이 가장 큰 곳, 오른쪽에서 사람이 가장 많은 곳
    const best = (f, ok) => pts.reduce((b, q) => (ok(q) && (!b || f(q) > f(b)) ? q : b), null);
    aS = best((q) => q.s, (q) => q.u > 0.08 && q.u < 0.3 && q.v > 0.62 && q.v < 0.85);
    aP = best((q) => q.f, (q) => q.u > 0.84 && q.u < 0.97 && q.v > 0.35 && q.v < 0.62);
  }).catch(() => {});

  const clock = document.getElementById("introClock");
  function draw(now) {
    if (done) return;
    const dt = last == null ? 0 : Math.min(50, now - last); last = now;
    if (pts || now - tStart > 6000) acc += dt;
    const t = acc / DUR, W = cv.width, H = cv.height;
    ctx.clearRect(0, 0, W, H);
    // 20:00 → 23:00. 처음 1초는 색 설명을 읽을 시간
    const k = Math.min(1, Math.max(0, (t - 0.25) / 0.45)), e = k * k * (3 - 2 * k);
    // 마지막: 골목 몇 곳이 한 시간 더 불을 켠다
    const k2 = Math.min(1, Math.max(0, (t - 0.74) / 0.14)), back = k2 * k2 * (3 - 2 * k2);
    const mins = 20 * 60 + Math.round(e * 180);
    const txt = back > 0 ? "24:00" : `${String(Math.floor(mins / 60)).padStart(2, "0")}:${String(mins % 60 - (mins % 10)).padStart(2, "0")}`;
    if (clock.textContent !== txt) clock.textContent = txt;
    el.classList.toggle("plus", back > 0.3);
    if (pts) {
      const s = Math.min(W / 1.25, H / 0.95) * 0.9, ox = (W - s * 1.2) / 2, oy = (H - s * 0.86) / 2 + H * 0.02;
      const fadeIn = Math.min(1, t / 0.12);
      ctx.globalCompositeOperation = "lighter";
      for (const p of pts) {
        const x = ox + p.u * s * 1.2, y = oy + p.v * s * 0.86;
        // 사람: 밤에도 거의 남는다
        const pa = (0.06 + 0.2 * p.f) * fadeIn * (1 - e + e * p.fkeep);
        ctx.fillStyle = `rgba(120,165,255,${pa})`;
        ctx.beginPath(); ctx.arc(x, y, (2 + 9 * p.f) * dpr, 0, 6.283); ctx.fill();
        // 가게 불: 각자 실제 밤 비율까지 꺼진다(먼저 꺼지는 곳부터)
        const off = Math.min(1, Math.max(0, (e - p.r * 0.35) / 0.65));
        let lit = (1 - off) + off * p.keep;
        if (p.r < 0.16) lit += (1 - lit) * back;
        const a = (0.35 + 0.65 * p.s) * fadeIn * lit;
        if (a > 0.02) { ctx.fillStyle = `rgba(255,170,70,${a})`; ctx.beginPath(); ctx.arc(x, y, (1.8 + 5 * p.s) * dpr, 0, 6.283); ctx.fill(); }
        if (back > 0 && p.r < 0.16) { ctx.fillStyle = `rgba(255,190,90,${0.35 * back * fadeIn})`; ctx.beginPath(); ctx.arc(x, y, (5 + 9 * p.s) * dpr, 0, 6.283); ctx.fill(); }
      }
      ctx.globalCompositeOperation = "source-over";
      // 색 설명: 글자 칩에서 실제 점까지 화살표
      const ka = Math.min(1, Math.max(0, (t - 0.06) / 0.1)) * (1 - Math.min(1, Math.max(0, (t - 0.88) / 0.08)));
      for (const [q, chip, dir] of [[aS, keyS, -1], [aP, keyP, 1]]) {
        if (!q) continue;
        const x = ox + q.u * s * 1.2, y = oy + q.v * s * 0.86;
        const cx = x / dpr + dir * 130, cy = y / dpr + (dir < 0 ? 70 : -70);
        chip.style.opacity = ka; chip.style.transform = `translate(${cx}px, ${cy}px) translate(${dir < 0 ? "-100%" : "0"}, -50%)`;
        const sx = cx * dpr, sy = (cy + (dir < 0 ? -16 : 16)) * dpr, ex = x - dir * 10 * dpr, ey = y - 12 * dpr;
        ctx.strokeStyle = `rgba(255,255,255,${0.85 * ka})`; ctx.lineWidth = 2 * dpr; ctx.lineCap = "round";
        ctx.beginPath(); ctx.moveTo(sx, sy); ctx.quadraticCurveTo(sx, ey, ex, ey); ctx.stroke();
        const ang = Math.atan2(ey - ey, ex - sx), hl = 9 * dpr;
        ctx.beginPath(); ctx.moveTo(ex, ey); ctx.lineTo(ex - Math.cos(ang - 0.5) * hl, ey - Math.sin(ang - 0.5) * hl);
        ctx.moveTo(ex, ey); ctx.lineTo(ex - Math.cos(ang + 0.5) * hl, ey - Math.sin(ang + 0.5) * hl); ctx.stroke();
        ctx.strokeStyle = `rgba(255,255,255,${0.9 * ka})`; ctx.beginPath(); ctx.arc(x, y, (10 + 4 * Math.sin(now / 160)) * dpr, 0, 6.283); ctx.stroke();
      }
    }
    if (t < 1) requestAnimationFrame(draw); else finish();
  }
  requestAnimationFrame(draw);

  let resolve;
  const p = new Promise((r) => { resolve = r; });
  function finish() {
    if (done) return; done = true;
    // 달 자리로 걷힌다
    const r0 = target?.getBoundingClientRect?.(), r = r0 && r0.width ? r0 : null;
    const cx = r ? r.left + r.width / 2 : innerWidth / 2, cy = r ? r.top + r.height / 2 : 80;
    el.style.setProperty("--cx", `${cx}px`); el.style.setProperty("--cy", `${cy}px`);
    el.classList.add("out");
    document.documentElement.classList.remove("intro-on");
    setTimeout(() => { el.remove(); removeEventListener("resize", size); }, 900);
    resolve();
  }
  const skip = () => finish();
  document.getElementById("introSkip").onclick = skip;
  // 실수로 닿은 것에는 넘어가지 않는다: 1.2초가 지난 뒤의 탭이나 분명한 스크롤만
  const ready = () => performance.now() - tStart > 1200;
  let wsum = 0;
  const onKey = (e) => { if (["Escape", "Enter", " "].includes(e.key)) skip(); };
  const onWheel = (e) => { if (!ready()) return; wsum += Math.abs(e.deltaY); if (wsum > 160) skip(); };
  el.addEventListener("pointerdown", (e) => { if (e.target.id !== "introSkip" && ready()) skip(); });
  addEventListener("keydown", onKey);
  addEventListener("wheel", onWheel, { passive: true });
  p.then(() => { removeEventListener("keydown", onKey); removeEventListener("wheel", onWheel); });
  return p;
}
