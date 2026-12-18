// 집계 서버 주소와 JSON 받기. 로컬 개발 서버에서는 vite 가 /api 를 넘겨 준다
export const api = () => (location.hostname === "localhost" || location.hostname === "127.0.0.1" ? "" : window.GOLMOK_API || "");

// 서버에 닿지 않으면(노트북이 잠들거나 와이파이가 바뀌면) 빌드에 넣어 둔 백업 기록으로 그린다. 한 번 실패하면 1분 동안은 바로 백업을 쓴다
let BK = null, down = 0;
const backup = () => (BK ||= fetch(`${import.meta.env.BASE_URL}data/live-backup.json`).then((r) => r.json()).catch(() => ({})));
async function fromBackup(k, e) { const b = await backup(), v = b[decodeURIComponent(k)]; if (v == null) throw e || new Error("no backup"); return v; }
export async function getJSON(url, ms = 6000) {
  const i = url.indexOf("/api/"), k = i >= 0 ? url.slice(i + 5) : null;
  if (k && Date.now() < down) return fromBackup(k);
  try {
    const r = await fetch(url, { signal: AbortSignal.timeout(k ? Math.min(ms, 4000) : ms) });
    if (!r.ok) throw new Error(r.status);
    return await r.json();
  } catch (e) { if (!k) throw e; down = Date.now() + 60000; return fromBackup(k, e); }
}
