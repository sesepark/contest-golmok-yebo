"""서울시 상권분석서비스 공개 파일 3종을 묶어 지도용 JSON을 만든다.

입력 (raw/): 추정매출-상권 2025년 CSV(OA-15572), 길단위인구-상권 CSV(OA-15568),
            영역-상권 SHP(OA-15560). 모두 서울 열린데이터광장에서 2026-12-18에 받았다.
출력 (../web/public/data/): districts.json, districts.geojson, summary.json
"""
import csv, json, statistics, collections, pathlib
import shapefile, pyproj
from shapely.geometry import shape, mapping
from shapely.ops import transform

HERE = pathlib.Path(__file__).parent
OUT = HERE.parent / "web" / "public" / "data"
OUT.mkdir(parents=True, exist_ok=True)
BANDS = ["00~06", "06~11", "11~14", "14~17", "17~21", "21~24"]
EVE, NIGHT, DAWN = 4, 5, 0
MIN_SALES = 2e9  # 연 매출 20억 원 미만 상권은 순위에서 뺀다 (값이 흔들림)


def rows(path):
    with open(path, encoding="cp949", newline="") as f:
        yield from csv.DictReader(f)


sales = collections.defaultdict(lambda: [0.0] * 6)
food = collections.defaultdict(lambda: [0.0] * 6)
quarters = set()
for r in rows(HERE / "raw/sales_2025.csv"):
    k = r["상권_코드"]
    quarters.add(r["기준_년분기_코드"])
    for i, b in enumerate(BANDS):
        v = float(r[f"시간대_{b}_매출_금액"] or 0)
        sales[k][i] += v
        if r["서비스_업종_코드"].startswith("CS1"):  # 외식업
            food[k][i] += v

flow = collections.defaultdict(lambda: [0.0] * 6)
for r in rows(HERE / "raw/flpop.csv"):
    if r["기준_년분기_코드"] in quarters:
        for i, b in enumerate(BANDS):
            flow[r["상권_코드"]][i] += float(r[f"시간대_{b.replace('~', '_')}_유동인구_수"] or 0)

rd = shapefile.Reader(str(HERE / "raw/area"), encoding="utf-8")
to_wgs = pyproj.Transformer.from_crs(pyproj.CRS.from_wkt((HERE / "raw/area.prj").read_text()), 4326, always_xy=True).transform


def keep_ratio(s, f):
    """저녁(17~21시)에 지나간 사람 1명당 매출 대비, 밤(21~24시)의 같은 값."""
    if s[EVE] <= 0 or f[EVE] <= 0 or f[NIGHT] <= 0:
        return None
    return (s[NIGHT] / f[NIGHT]) / (s[EVE] / f[EVE])


items, feats = [], []
for sr in rd.iterShapeRecords():
    a = sr.record.as_dict()
    k = a["TRDAR_CD"]
    if k not in sales or k not in flow:
        continue
    s, f, sf = sales[k], flow[k], food[k]
    geom = shape(sr.shape.__geo_interface__)
    c = transform(to_wgs, geom.centroid)
    items.append({
        "id": k, "name": a["TRDAR_CD_N"], "type": a["TRDAR_SE_1"], "gu": a["SIGNGU_CD_"], "dong": a["ADSTRD_CD_"],
        "lon": round(c.x, 5), "lat": round(c.y, 5), "area": a["RELM_AR"],
        "s": s, "f": f, "sf": sf,
    })
    g = transform(to_wgs, geom.simplify(4))
    m = mapping(g)

    def rnd(x):
        return [rnd(y) for y in x] if isinstance(x[0], (list, tuple)) else [round(x[0], 5), round(x[1], 5)]

    feats.append({"type": "Feature", "properties": {"id": k}, "geometry": {"type": m["type"], "coordinates": rnd(m["coordinates"])}})

ranked = [d for d in items if sum(d["s"]) >= MIN_SALES]
med_keep = statistics.median(x for x in (keep_ratio(d["s"], d["f"]) for d in ranked) if x is not None)
med_keep_food = statistics.median(x for x in (keep_ratio(d["sf"], d["f"]) for d in ranked if sum(d["sf"]) > 0) if x is not None)

for d in items:
    s, f, sf = d["s"], d["f"], d["sf"]
    ts, tf, tsf = sum(s), sum(f), sum(sf)
    d["sales"] = round(ts)
    d["nightSales"] = round(s[NIGHT])
    d["sShare"] = [round(x / ts, 4) if ts else 0 for x in s]
    d["fShare"] = [round(x / tf, 4) if tf else 0 for x in f]
    d["foodShare"] = round(tsf / ts, 3) if ts else 0
    d["foodNightShare"] = round(sf[NIGHT] / tsf, 4) if tsf else None
    d["nightFlowPerDay"] = round(f[NIGHT] / 365)
    k = keep_ratio(s, f)
    d["keep"] = round(k, 3) if k is not None else None
    # 잠자는 밤 매출: 저녁 매출이 밤 유동인구만큼만, 서울 중앙값 비율로 이어졌다면 생겼을 매출과 실제의 차이
    d["sleep"] = round(max(0.0, s[EVE] * (f[NIGHT] / f[EVE]) * med_keep - s[NIGHT])) if f[EVE] else 0
    d["sleepFood"] = round(max(0.0, sf[EVE] * (f[NIGHT] / f[EVE]) * med_keep_food - sf[NIGHT])) if f[EVE] else 0
    d["ranked"] = ts >= MIN_SALES
    for key in ("s", "f", "sf"):
        d[key] = [round(x) for x in d[key]]

tot_s = [sum(d["s"][i] for d in items) for i in range(6)]
tot_f = [sum(d["f"][i] for d in items) for i in range(6)]
by_type = {}
for t in sorted({d["type"] for d in items}):
    ds = [d for d in items if d["type"] == t]
    by_type[t] = {
        "n": len(ds),
        "nightSalesShare": round(sum(d["s"][NIGHT] for d in ds) / sum(sum(d["s"]) for d in ds), 4),
        "nightFlowShare": round(sum(d["f"][NIGHT] for d in ds) / sum(sum(d["f"]) for d in ds), 4),
    }
summary = {
    "source": "서울 열린데이터광장 상권분석서비스: 추정매출-상권(OA-15572) 2025년, 길단위인구-상권(OA-15568), 영역-상권(OA-15560)",
    "collected": "2026-12-18", "period": sorted(quarters), "bands": BANDS,
    "districts": len(items), "ranked": len(ranked),
    "salesShare": [round(x / sum(tot_s), 4) for x in tot_s],
    "flowShare": [round(x / sum(tot_f), 4) for x in tot_f],
    "medianKeep": round(med_keep, 3), "medianKeepFood": round(med_keep_food, 3),
    "sleepTotal": round(sum(d["sleep"] for d in ranked)),
    "sleepFoodTotal": round(sum(d["sleepFood"] for d in ranked)),
    "nightSalesTotal": round(tot_s[NIGHT]), "salesTotal": round(sum(tot_s)),
    "byType": by_type,
}
(OUT / "districts.json").write_text(json.dumps(items, ensure_ascii=False, separators=(",", ":")))
(OUT / "districts.geojson").write_text(json.dumps({"type": "FeatureCollection", "features": feats}, ensure_ascii=False, separators=(",", ":")))
(OUT / "summary.json").write_text(json.dumps(summary, ensure_ascii=False, indent=1))
print(json.dumps(summary, ensure_ascii=False, indent=1))
for name in ("districts.json", "districts.geojson"):
    print(name, round((OUT / name).stat().st_size / 1e6, 2), "MB")
