"""나노 바나나 디오라마(밤 8시·11시 한 쌍)를 레이어로 나눈다.
base.webp  : 11시 디오라마, 배경을 투명하게(그림자는 반투명으로 남김)
shop-N.webp: 8시에만 켜져 있던 가게 불빛 하나하나(연결 성분), 꺼지는 순서 off
우하단 Gemini 표시는 배경색으로 덮는다."""
import sys, json, pathlib
import numpy as np
from PIL import Image
from scipy import ndimage as ndi
src, out = pathlib.Path(sys.argv[1]), pathlib.Path(sys.argv[2]); out.mkdir(parents=True, exist_ok=True)
for f in out.glob('*'): f.unlink()
lit = np.asarray(Image.open(src/'lit.png').convert('RGB')).astype(np.float32)
dark = np.asarray(Image.open(src/'dark.png').convert('RGB')).astype(np.float32)
H, W, _ = lit.shape
bg = np.median(dark[:30, :30].reshape(-1, 3), 0)
# Gemini 표시 지우기: 우하단 상자를 배경색으로
for a in (lit, dark): a[H-110:, W-130:] = bg
# 바탕: 11시 그림 전체(배경색은 페이지에서 같은 색으로 이어 붙인다)
Image.fromarray(dark.astype(np.uint8)).save(out/'base.webp', quality=90)
x0, y0, x1, y1 = 0, 0, W, H
print('bg', bg.round())
cw, ch = x1-x0, y1-y0
# 불빛: 8시 - 11시 (밝아진 것만)
diff = np.clip(lit - dark, 0, 255)
lum = diff.max(2)
mask = lum > 28
mask = ndi.binary_opening(mask, iterations=1)
mask = ndi.binary_dilation(mask, iterations=6)
lab, n = ndi.label(mask)
sizes = ndi.sum(np.ones_like(lab), lab, range(1, n+1))
keep = [i+1 for i, s in enumerate(sizes) if s > 600]
bands = []
glow = ndi.gaussian_filter(lum, 1.2)
for k, i in enumerate(sorted(keep, key=lambda i: ndi.center_of_mass(lab == i)[1])):
    sl = ndi.find_objects((lab == i).astype(int))[0]
    m = ndi.gaussian_filter((lab == i).astype(np.float32), 3)
    a = np.clip(glow / 90, 0, 1) * m
    rgbL = lit.copy()
    rgba = np.dstack([rgbL, a*255]).astype(np.uint8)
    by0, by1, bx0, bx1 = sl[0].start, sl[0].stop, sl[1].start, sl[1].stop
    fn = f'shop-{k}.webp'
    Image.fromarray(rgba[by0:by1, bx0:bx1]).save(out/fn, quality=88)
    bands.append(dict(src=fn, x=(bx0-x0)/cw, y=(by0-y0)/ch, w=(bx1-bx0)/cw, h=(by1-by0)/ch, cx=float(ndi.center_of_mass(lab == i)[1]), area=int(sizes[i-1])))
# 꺼지는 순서: 무작위가 아니라 골목 안쪽(위)부터 바깥쪽으로
order = sorted(range(len(bands)), key=lambda j: bands[j]['y'])
for r, j in enumerate(order): bands[j]['off'] = round(r / max(1, len(bands)-1), 3)
json.dump(dict(w=int(cw), h=int(ch), bands=bands), open(out/'layers.json', 'w'), ensure_ascii=False)
print(cw, ch, len(bands), [b['area'] for b in bands])
