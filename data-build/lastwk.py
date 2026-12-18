"""지난주 같은 요일 비교용: 서울 생활인구(250m, 행정동, OA-23016 Spop250mLocalResdDong)를 받아
관심 장소가 있는 행정동의 시간대별 생활인구만 남긴다. 4일 늦게 공개되므로 최근 7일 치(공개된 날까지)를 받는다.
usage: python3 lastwk.py  (키는 ../../.seoul_key)"""
import json, pathlib, urllib.request, datetime as dt
ROOT = pathlib.Path(__file__).resolve().parents[1]
KEY = (ROOT.parent / ".seoul_key").read_text().strip()
dong = json.loads((ROOT / "web/public/data/dong.json").read_text())
want = set(dong.values())
def get(url):
    return json.load(urllib.request.urlopen(url, timeout=40))
out = {"src": "서울 생활인구(250m) 행정동별 내국인 · 서울시·KT", "dong": dong, "days": {}}
today = dt.date.today()
for k in range(4, 15):
    d = (today - dt.timedelta(days=k)).strftime("%Y%m%d")
    if len(out["days"]) >= 7: break
    rows, s = [], 1
    while True:
        j = get(f"http://openapi.seoul.go.kr:8088/{KEY}/json/Spop250mLocalResdDong/{s}/{s+999}/{d}")
        v = j.get("Spop250mLocalResdDong")
        if not v: break
        rows += v["row"]
        if s + 999 >= v["list_total_count"]: break
        s += 1000
    if not rows: print(d, "없음"); continue
    byc = {}
    for r in rows:
        c = r["H_DNG_CD"].strip()
        if c in want: byc.setdefault(c, [0] * 24)[int(r["TT"])] = round(float(r["SPOP"]))
    out["days"][d] = byc
    print(d, len(rows), "행 →", len(byc), "동")
(ROOT / "web/public/data/lastwk.json").write_text(json.dumps(out, ensure_ascii=False, separators=(",", ":")))
