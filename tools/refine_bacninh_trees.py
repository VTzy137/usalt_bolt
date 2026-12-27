"""Đối chiếu các điểm cây có sẵn với Esri World Imagery, chỉ xuất toạ độ và kiểu tán.

python3 tools/refine_bacninh_trees.py public/bacninh.json --cache /tmp/bacninh-imagery --out public/bacninh.json
"""

import argparse
from collections import Counter, defaultdict
from concurrent.futures import ThreadPoolExecutor
import io
import json
import math
from pathlib import Path
import urllib.parse
import urllib.request

import numpy as np
from PIL import Image


LAT, LON = 21.182, 106.066  # cùng gốc với build_bacninh.py
KX, KY = 111320 * math.cos(math.radians(LAT)), 110700
CELL, MARGIN, PIXELS = 512, 10, 880
BIG, MID, SMALL, PALM, TIER, BALL, WILD = range(7)
IMAGERY = "https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/export"


def mercator(x, z):
    lat = math.radians(LAT - z / KY)
    lon = math.radians(LON + x / KX)
    return 6378137 * lon, 6378137 * math.asinh(math.tan(lat))


def tile(cache, i, j):
    left, top = i * CELL - MARGIN, j * CELL - MARGIN
    span = CELL + 2 * MARGIN
    west, north = mercator(left, top)
    east, south = mercator(left + span, top + span)
    box = (LON + left / KX, LAT - (top + span) / KY, LON + (left + span) / KX, LAT - top / KY)
    file = cache / f"{i}_{j}.jpg"
    if not file.exists():
        query = urllib.parse.urlencode({
            "bbox": ",".join(f"{v:.7f}" for v in box), "bboxSR": 4326, "imageSR": 3857,
            "size": f"{PIXELS},{PIXELS}", "format": "jpg", "f": "image",
        })
        for attempt in range(3):
            try:
                request = urllib.request.Request(f"{IMAGERY}?{query}", headers={"User-Agent": "bacninh-route-map/1.0"})
                with urllib.request.urlopen(request, timeout=25) as response:
                    content = response.read()
                with Image.open(io.BytesIO(content)) as image:
                    image.verify()
            except (OSError, ValueError):
                if attempt == 2:
                    raise
            else:
                file.write_bytes(content)
                break
    with Image.open(file) as image:
        rgb = np.asarray(image.convert("RGB"), dtype=np.int16)
    # ArcGIS nới cạnh ngắn để khớp tỉ lệ ảnh vuông.
    scale = rgb.shape[0] / max(east - west, north - south)
    return rgb, scale, (west + east) / 2, (north + south) / 2


def inspect(cache, cell, trees):
    rgb, scale, center_x, center_y = tile(cache, *cell)
    red, green, blue = rgb.transpose(2, 0, 1)
    # Loại mái, nền lát và bóng trung tính. Lá xanh hoặc ô-liu sẫm cho biết vị trí có thể có tán.
    vegetation = (green > blue + 9) & (green >= red - 1) & (green < 169)
    crown = vegetation & (green > red + 2) & (green < 108)
    found = []
    for x, z, original in trees:
        east, north = mercator(x / 10, z / 10)
        px = round(rgb.shape[1] / 2 + (east - center_x) * scale - 0.5)
        py = round(rgb.shape[0] / 2 - (north - center_y) * scale - 0.5)
        green_center = vegetation[py-3:py+4, px-3:px+4].mean()
        crown_center = crown[py-3:py+4, px-3:px+4].mean()
        crown_around = crown[py-6:py+7, px-6:px+7].mean()
        if green_center < 0.32 or (crown_center < 0.15 and green_center < 0.65):
            continue
        if original in (BALL, WILD):
            kind = original
        elif original == PALM and crown_center >= 0.18:
            kind = PALM
        elif crown_center < 0.61 or crown_around < 0.39:
            kind = WILD
        elif original == BIG and crown_center >= 0.94 and crown_around >= 0.89:
            kind = BIG
        elif original == TIER:
            kind = TIER
        else:
            kind = MID if crown_around > 0.59 else SMALL
        found.append((x, z, kind, crown_center + green_center * 0.5))
    return found


def refine(trees, cache):
    cells = defaultdict(list)
    for x, z, kind in zip(*(iter(trees),) * 3):
        cells[x // (CELL * 10), z // (CELL * 10)].append((x, z, kind))
    with ThreadPoolExecutor(max_workers=4) as pool:
        found = [p for cell in pool.map(lambda key: inspect(cache, key, cells[key]), cells) for p in cell]
    occupied = defaultdict(list)
    result = []
    for x, z, kind, _ in sorted(found, key=lambda p: (p[2] <= TIER, p[3]), reverse=True):
        # Các điểm gốc rải trong cùng một tán chỉ để lại một thân. Bụi có thể gần nhau hơn.
        ix, iz = x // 60, z // 60
        spacing = 60 if kind <= TIER else 35
        if any((x - a) ** 2 + (z - b) ** 2 < spacing ** 2
               for i in range(ix - 1, ix + 2) for j in range(iz - 1, iz + 2) for a, b in occupied[i, j]):
            continue
        occupied[ix, iz].append((x, z))
        result.append((x, z, kind))
    return [v for row in sorted(result) for v in row]


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("map", type=Path)
    parser.add_argument("--cache", type=Path, required=True)
    parser.add_argument("--out", type=Path, required=True)
    args = parser.parse_args()
    data = json.loads(args.map.read_text(encoding="utf-8"))
    args.cache.mkdir(parents=True, exist_ok=True)
    before = Counter(data["trees"][2::3])
    data["trees"] = refine(data["trees"], args.cache)
    after = Counter(data["trees"][2::3])
    print(f"Cây và bụi: {before.total()} → {after.total()}; theo loại: {dict(sorted(after.items()))}")
    args.out.write_text(json.dumps(data, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")


if __name__ == "__main__":
    main()
