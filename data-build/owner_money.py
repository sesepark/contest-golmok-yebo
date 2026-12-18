"""사장님 화면의 '원' 단위 예보 근거.
가게 한 곳의 평소 매출 = 상권 추정매출(OA-15572, 2025년 4분기) ÷ 같은 업종 점포 수(OA-15577) ÷ 일수.
요일 보정은 같은 업종의 요일별 매출 비중, 밤 시간당 매출은 21~24시 매출 ÷ 3시간.
예약 한 팀의 매출은 21~24시 카드 결제 1건 평균(매출 금액 ÷ 매출 건수)으로 잡는다.
밤에 닫은 가게까지 점포 수에 들어가므로, 연 가게의 실제 밤 매출보다 낮게 나오는 보수적인 값이다.
"""
import csv, json, urllib.request, pathlib
Q, DAYS = "20254", 92
AREAS = {"성수카페거리": "3110131", "건대입구역": "3120053", "잠실새내역": "3120225"}
INDS = {"CS100001": "한식", "CS100010": "카페", "CS100009": "주점"}
DOW = ["월요일", "화요일", "수요일", "목요일", "금요일", "토요일", "일요일"]
K = (pathlib.Path(__file__).resolve().parents[2] / ".seoul_key").read_text().strip()
sales = {(r["상권_코드"], r["서비스_업종_코드"]): r for r in csv.DictReader(open("raw/sales_2025.csv", encoding="cp949")) if r["기준_년분기_코드"] == Q}
out = {"quarter": "2025년 4분기", "wage": 10320, "areas": {}}
for area, cd in AREAS.items():
    j = json.load(urllib.request.urlopen(f"http://openapi.seoul.go.kr:8088/{K}/json/VwsmTrdarStorQq/1/100/{Q}/{cd}", timeout=30))
    stores = {r["SVC_INDUTY_CD"]: int(r["SIMILR_INDUTY_STOR_CO"]) for r in j["VwsmTrdarStorQq"]["row"]}
    inds = {}
    for code, name in INDS.items():
        r, n = sales.get((cd, code)), stores.get(code, 0)
        if not r or n < 3: continue
        tot, night = int(r["당월_매출_금액"]), int(r["시간대_21~24_매출_금액"])
        dow = [int(r[f"{d}_매출_금액"]) * 7 / tot for d in DOW]  # 평균 요일 = 1
        ticket = round(night / max(1, int(r["시간대_건수~24_매출_건수"])))
        inds[code] = {"name": name, "stores": n, "day": round(tot / n / DAYS), "nightHour": round(night / n / DAYS / 3), "ticket": ticket, "dow": [round(x, 3) for x in dow]}
    out["areas"][area] = {"id": cd, "inds": inds}
json.dump(out, open("../web/public/data/owner.json", "w"), ensure_ascii=False, indent=1)
for a, v in out["areas"].items():
    for c, x in v["inds"].items(): print(a, x["name"], x["stores"], "하루", x["day"] // 10000, "만", "밤 시간당", x["nightHour"] // 1000, "천", "금", x["dow"][4], "토", x["dow"][5])
