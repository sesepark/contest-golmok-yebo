"""나노 바나나로 만든 골목 그림을 스크롤용 레이어로 자른다.

입력(art-raw/): alley_lit.png(저녁 8시), alley_dark.png(밤 11시, 같은 구도), people_green.png(사람만, 초록 바탕), plate_dark.png(밤 11시, 사람 지운 빈 거리)
출력(web/public/art/): plate.webp, people.webp(투명), light-0..N.webp(가게 불빛만, 밴드별 투명), layers.json
불빛 = 저녁 그림 − 밤 그림(밝아진 만큼만). 사람은 두 그림에서 같은 자리라 거의 0이 된다.
"""
import json, sys
from pathlib import Path
import numpy as np
from PIL import Image, ImageFilter

raw, out = Path(sys.argv[1]), Path(sys.argv[2])
out.mkdir(parents=True, exist_ok=True)
crop = lambda im: im.crop((0, 0, im.width, int(im.height * 0.93)))  # 오른쪽 아래 생성 표식을 잘라 낸다
lit = np.asarray(crop(Image.open(raw / "alley_lit.png").convert("RGB")), dtype=np.float32)
dark = np.asarray(crop(Image.open(raw / "alley_dark.png").convert("RGB")), dtype=np.float32)
plate_path = raw / "plate_dark.png"
plate = crop(Image.open(plate_path).convert("RGB")) if plate_path.exists() else Image.fromarray(dark.astype(np.uint8))
H, W = lit.shape[:2]
plate.resize((W, H)).save(out / "plate.webp", quality=86)

# 사람: 초록을 투명으로
pg = np.asarray(crop(Image.open(raw / "people_green.png").convert("RGB")).resize((W, H)), dtype=np.float32)
r, g, b = pg[..., 0], pg[..., 1], pg[..., 2]
green = (g - np.maximum(r, b))  # 초록이 다른 채널보다 얼마나 센가
alpha = np.clip(1 - (green - 40) / 80, 0, 1)
alpha = np.asarray(Image.fromarray((alpha * 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(0.8)), dtype=np.float32) / 255
rgb = pg.copy(); rgb[..., 1] = np.minimum(g, np.maximum(r, b) + 8)  # 가장자리 초록 번짐 제거
Image.fromarray(np.dstack([rgb, alpha * 255]).astype(np.uint8), "RGBA").save(out / "people.webp", quality=90)

# 불빛: 저녁이 밤보다 밝은 만큼만
diff = np.clip(lit - dark, 0, 255)
lum = diff.mean(axis=2)
mask = np.clip((lum - 14) / 40, 0, 1)
yy = np.linspace(0, 1, H)[:, None]
mask = mask * np.clip((yy - 0.3) / 0.12, 0, 1)  # 하늘·전구 줄은 빼고 가게 앞만
light = np.dstack([diff / np.maximum(mask[..., None], 0.05) * 0.9, mask * 255]).clip(0, 255)
# 가게마다 꺼지는 때가 다르도록 가로 띠로 나눈다(한 점 투시라 왼쪽·오른쪽 가게가 띠마다 나뉜다)
edges = [0, 0.14, 0.26, 0.36, 0.44, 0.5, 0.56, 0.64, 0.74, 0.86, 1.0]
order = [0, 6, 2, 8, 4, 1, 9, 3, 7, 5]  # 끄는 순서(먼저 꺼지는 띠부터)
bands = []
for i in range(len(edges) - 1):
    x0, x1 = int(edges[i] * W), int(edges[i + 1] * W)
    xx = np.arange(W)[None, :]; fe = 0.025 * W
    wgt = np.clip((xx - x0 + fe) / (2 * fe), 0, 1) * np.clip((x1 + fe - xx) / (2 * fe), 0, 1)  # 띠 경계를 부드럽게
    sub = light.copy(); sub[..., 3] = light[..., 3] * wgt
    a = sub[..., 3]
    if a.max() < 10: continue
    ys, xs = np.nonzero(a > 10)
    bx0, by0, bx1, by1 = max(0, xs.min() - 4), max(0, ys.min() - 4), min(W, xs.max() + 5), min(H, ys.max() + 5)
    name = f"light-{i}.webp"
    Image.fromarray(sub[by0:by1, bx0:bx1].astype(np.uint8), "RGBA").save(out / name, quality=88)
    bands.append({"src": name, "x": bx0 / W, "y": by0 / H, "w": (bx1 - bx0) / W, "h": (by1 - by0) / H, "off": order[i] / (len(edges) - 1)})
json.dump({"w": W, "h": H, "bands": bands}, open(out / "layers.json", "w"), ensure_ascii=False, indent=1)
print(W, H, len(bands), "bands")
