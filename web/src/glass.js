// 리퀴드 글래스.
// 바탕(어느 브라우저에서나): 흐림 + 채도 + 가장자리 하이라이트 + 포인터를 따라 움직이는 반사광. CSS의 .glass.
// 더하기(크로뮴): 유리 가장자리에서 뒤 화면이 렌즈처럼 휘어 보이는 굴절. 요소 크기에 맞춘 변위 지도를 그려
// SVG feDisplacementMap 으로 backdrop-filter 에 건다. 사파리·파이어폭스는 backdrop-filter 에 SVG 필터를
// 받지 않으므로 바탕만 쓴다.
const chromium = /Chrome\/\d+/.test(navigator.userAgent) && !/Mobile|Android/.test(navigator.userAgent);
const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
let svg, seq = 0;

/** 둥근 사각형 가장자리 b 픽셀 안쪽에서만 안쪽으로 당겨 보이게 하는 변위 지도 */
function lensMap(w, h, r, b) {
  const c = document.createElement("canvas"); c.width = w; c.height = h;
  const ctx = c.getContext("2d"), img = ctx.createImageData(w, h), px = img.data;
  r = Math.min(r, w / 2, h / 2);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const cx = Math.min(Math.max(x + 0.5, r), w - r), cy = Math.min(Math.max(y + 0.5, r), h - r);
    let nx = x + 0.5 - cx, ny = y + 0.5 - cy, d;
    const len = Math.hypot(nx, ny);
    if (len > 0) { nx /= len; ny /= len; d = r - len; }
    else { // 모서리가 아닌 곳: 가장 가까운 변의 바깥 방향
      const dl = x + 0.5, dr = w - x - 0.5, dt = y + 0.5, db = h - y - 0.5; d = Math.min(dl, dr, dt, db);
      nx = d === dl ? -1 : d === dr ? 1 : 0; ny = nx ? 0 : d === dt ? -1 : 1;
    }
    const t = d < 0 ? 0 : d >= b ? 0 : 1 - d / b, m = 1 - Math.sqrt(Math.max(0, 1 - t * t)); // 볼록한 단면
    const i = (y * w + x) * 4;
    px[i] = 128 - nx * m * 127; px[i + 1] = 128 - ny * m * 127; px[i + 2] = 128; px[i + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
  return c.toDataURL();
}

function refract(el) {
  const w = Math.round(el.offsetWidth), h = Math.round(el.offsetHeight);
  if (!w || !h || w * h > 420000) return;
  const r = parseFloat(getComputedStyle(el).borderTopLeftRadius) || 0, b = Math.min(22, Math.max(8, Math.min(w, h) * 0.32));
  const id = el.dataset.lg || (el.dataset.lg = `lg${++seq}`);
  let f = svg.querySelector(`#${id}`);
  if (!f) { f = document.createElementNS("http://www.w3.org/2000/svg", "filter"); f.id = id; f.setAttribute("color-interpolation-filters", "sRGB"); svg.appendChild(f); }
  f.setAttribute("filterUnits", "userSpaceOnUse"); f.setAttribute("x", 0); f.setAttribute("y", 0); f.setAttribute("width", w); f.setAttribute("height", h);
  f.innerHTML = `<feImage href="${lensMap(w, h, r, b)}" x="0" y="0" width="${w}" height="${h}" result="m"/><feDisplacementMap in="SourceGraphic" in2="m" scale="${el.dataset.bend || 46}" xChannelSelector="R" yChannelSelector="G"/>`;
  const rest = el.classList.contains("light") ? "blur(10px) saturate(180%)" : "blur(2.5px) saturate(175%) brightness(1.08)";
  el.style.backdropFilter = `url(#${id}) ${rest}`;
}

export function initGlass() {
  const els = [...document.querySelectorAll(".glass")];
  if (chromium) {
    svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    svg.setAttribute("width", 0); svg.setAttribute("height", 0); svg.style.position = "absolute"; svg.setAttribute("aria-hidden", "true");
    document.body.appendChild(svg);
    const ro = new ResizeObserver((es) => { for (const e of es) refract(e.target); });
    els.filter((el) => !el.dataset.flat).forEach((el) => ro.observe(el));
  }
  if (!calm) addEventListener("pointermove", (e) => {
    for (const el of document.querySelectorAll(".glass")) {
      const r = el.getBoundingClientRect();
      if (r.width) { el.style.setProperty("--gx", `${e.clientX - r.left}px`); el.style.setProperty("--gy", `${e.clientY - r.top}px`); }
    }
  }, { passive: true });
}
/** 나중에 생긴 유리(카드 등)에 굴절을 건다 */
export function glassify(el) { if (chromium && svg && !el.dataset.flat) requestAnimationFrame(() => refract(el)); }
