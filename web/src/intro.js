// 첫 화면: 서울 상권 1,577곳의 실제 자리에 저녁 불빛을 켜고, 시계가 밤 11시로 가는 동안
// 실제 밤 매출 비율만큼 불을 끈다. 푸른 점(거리의 사람)은 실제 비율만큼 남는다. 끝나면 달 자리로 걷힌다.
const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;

export function shouldIntro() {
  const q = new URLSearchParams(location.search);
  if (q.get("intro") === "1") return true;
  if (q.get("intro") === "0" || calm) return false;
  try { return !sessionStorage.getItem("gy-intro"); } catch { return true; }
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
  const t0 = performance.now(), DUR = 3600;

  dataPromise.then((D) => {
    const ds = D.districts, lon = ds.map((d) => d.lon), lat = ds.map((d) => d.lat);
    const x0 = Math.min(...lon), x1 = Math.max(...lon), y0 = Math.min(...lat), y1 = Math.max(...lat);
    pts = ds.map((d) => {
      const eve = d.sr[4], night = d.sr[5], fe = d.fr[4], fn = d.fr[5];
      return { u: (d.lon - x0) / (x1 - x0), v: 1 - (d.lat - y0) / (y1 - y0), s: Math.sqrt(d.srMax / D.maxSr), keep: eve ? Math.min(1, night / eve) : 0, fkeep: fe ? Math.min(1, fn / fe) : 0, f: Math.sqrt(d.frMax / D.maxFr), r: Math.random() };
    });
  }).catch(() => {});

  const clock = document.getElementById("introClock");
  function draw(now) {
    if (done) return;
    const t = (now - t0) / DUR, W = cv.width, H = cv.height;
    ctx.clearRect(0, 0, W, H);
    // 20:00 → 23:00 (0.15 ~ 0.7 구간)
    const k = Math.min(1, Math.max(0, (t - 0.22) / 0.6)), e = k * k * (3 - 2 * k);
    const mins = 20 * 60 + Math.round(e * 180);
    clock.textContent = `${String(Math.floor(mins / 60)).padStart(2, "0")}:${String(mins % 60 - (mins % 10)).padStart(2, "0")}`;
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
        const lit = (1 - off) + off * p.keep;
        const a = (0.35 + 0.65 * p.s) * fadeIn * lit;
        if (a > 0.02) { ctx.fillStyle = `rgba(255,170,70,${a})`; ctx.beginPath(); ctx.arc(x, y, (1.8 + 5 * p.s) * dpr, 0, 6.283); ctx.fill(); }
      }
      ctx.globalCompositeOperation = "source-over";
    }
    if (t < 1) requestAnimationFrame(draw); else finish();
  }
  requestAnimationFrame(draw);

  let resolve;
  const p = new Promise((r) => { resolve = r; });
  function finish() {
    if (done) return; done = true;
    // 달 자리로 걷힌다
    const r = target?.getBoundingClientRect?.();
    const cx = r ? r.left + r.width / 2 : innerWidth / 2, cy = r ? r.top + r.height / 2 : 80;
    el.style.setProperty("--cx", `${cx}px`); el.style.setProperty("--cy", `${cy}px`);
    el.classList.add("out");
    document.documentElement.classList.remove("intro-on");
    setTimeout(() => { el.remove(); removeEventListener("resize", size); }, 900);
    resolve();
  }
  const skip = () => finish();
  document.getElementById("introSkip").onclick = skip;
  el.addEventListener("pointerdown", (e) => { if (e.target.id !== "introSkip") skip(); });
  addEventListener("keydown", function k(e) { if (["Escape", "Enter", " "].includes(e.key)) { skip(); removeEventListener("keydown", k); } });
  addEventListener("wheel", skip, { once: true, passive: true });
  return p;
}
