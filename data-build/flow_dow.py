# 사장님 앱 '평소 같은 요일': 길단위인구-상권(OA-15568) 최신 분기의 요일별 유동인구를 평균 대비 비율로 owner.json 에 넣는다.
import csv, json
P = "../web/public/data/owner.json"
out = json.load(open(P))
ids = {a["id"]: name for name, a in out["areas"].items()}
best = {}
for r in csv.DictReader(open("raw/flpop.csv", encoding="cp949")):
    if r["상권_코드"] in ids and r["기준_년분기_코드"] > best.get(r["상권_코드"], ("",))[0]:
        best[r["상권_코드"]] = (r["기준_년분기_코드"], r)
DAYS = ["월", "화", "수", "목", "금", "토", "일"]
for cd, (q, r) in best.items():
    v = [float(r[f"{d}요일_유동인구_수"]) for d in DAYS]
    m = sum(v) / 7
    out["areas"][ids[cd]]["flowDow"] = [round(x / m, 3) for x in v]
    out["areas"][ids[cd]]["flowQuarter"] = f"{q[:4]}년 {q[4]}분기"
    print(ids[cd], q, out["areas"][ids[cd]]["flowDow"])
json.dump(out, open(P, "w"), ensure_ascii=False, indent=1)
