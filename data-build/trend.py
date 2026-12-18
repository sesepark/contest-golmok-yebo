"""2021~2025년 추정매출-상권(OA-15572)에서 시간대별 매출 비중의 추세를 뽑는다. 출력: ../web/public/data/trend.json"""
import csv, json, collections, pathlib
HERE = pathlib.Path(__file__).parent
BANDS = ["00~06", "06~11", "11~14", "14~17", "17~21", "21~24"]
out = {"bands": BANDS, "years": [], "quarters": []}
for y in range(2021, 2026):
    tot = collections.defaultdict(lambda: [0.0] * 6); food = collections.defaultdict(lambda: [0.0] * 6)
    typ = collections.defaultdict(lambda: [0.0] * 6)
    with open(HERE / f"raw/sales_{y}.csv", encoding="cp949", newline="") as f:
        for r in csv.DictReader(f):
            q = r["기준_년분기_코드"]
            for i, b in enumerate(BANDS):
                v = float(r[f"시간대_{b}_매출_금액"] or 0)
                tot[q][i] += v
                if r["서비스_업종_코드"].startswith("CS1"): food[q][i] += v
                if q[:4] == str(y): typ[r["상권_구분_코드_명"]][i] += v
    ys = [sum(tot[q][i] for q in tot) for i in range(6)]; yf = [sum(food[q][i] for q in food) for i in range(6)]
    out["years"].append({"year": y, "sales": round(sum(ys)), "share": [round(x / sum(ys), 4) for x in ys],
                         "foodShare": [round(x / sum(yf), 4) for x in yf], "foodNight": round(yf[5] + yf[0]),
                         "byType": {t: round(v[5] / sum(v), 4) for t, v in typ.items()}})
    for q in sorted(tot):
        out["quarters"].append({"q": q, "night": round(tot[q][5] / sum(tot[q]), 4), "dawn": round(tot[q][0] / sum(tot[q]), 4), "foodNight": round(food[q][5] / sum(food[q]), 4), "foodDawn": round(food[q][0] / sum(food[q]), 4)})
(HERE.parent / "web/public/data/trend.json").write_text(json.dumps(out, ensure_ascii=False))
for yv in out["years"]:
    print(yv["year"], "매출", round(yv["sales"] / 1e12, 1), "조 | 21~24시", f'{yv["share"][5]*100:.2f}%', "00~06시", f'{yv["share"][0]*100:.2f}%', "| 외식 21~24", f'{yv["foodShare"][5]*100:.2f}%', "외식 00~06", f'{yv["foodShare"][0]*100:.2f}%', "| 전통시장", f'{yv["byType"].get("전통시장",0)*100:.2f}%')
