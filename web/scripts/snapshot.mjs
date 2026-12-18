// 기록 서버의 지금까지 기록을 public/data/night-snapshot.json 으로 저장한다 (서버에 닿지 않을 때의 예비 자료).
// 사용: node scripts/snapshot.mjs [서버 주소, 기본 http://127.0.0.1:8790]
import fs from "node:fs";
const base = process.argv[2] || "http://127.0.0.1:8790";
const areas = ["성수카페거리", "건대입구역"];
const j = (p) => fetch(base + p).then((r) => r.json());
const rows = {}, fcst = {};
for (const a of areas) rows[a] = (await j(`/api/history?area=${encodeURIComponent(a)}`)).rows.map(({ rsb, ...r }) => r);
for (const a of (await j("/api/live")).areas) if (areas.includes(a.area)) fcst[a.area] = a.fcst;
const surveys = (await j("/api/survey")).surveys;
const out = { savedAt: new Date().toISOString(), rows, fcst, surveys };
fs.writeFileSync(new URL("../public/data/night-snapshot.json", import.meta.url), JSON.stringify(out));
console.log("저장", Object.entries(rows).map(([k, v]) => `${k} ${v.length}건`).join(", "), `조사 ${surveys.length}건`);
