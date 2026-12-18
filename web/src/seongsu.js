// 집계 서버 주소와 JSON 받기. 로컬 개발 서버에서는 vite 가 /api 를 넘겨 준다
export const api = () => (location.hostname === "localhost" || location.hostname === "127.0.0.1" ? "" : window.GOLMOK_API || "");

export async function getJSON(url, ms = 6000) {
  const r = await fetch(url, { signal: AbortSignal.timeout(ms) });
  if (!r.ok) throw new Error(r.status);
  return r.json();
}
