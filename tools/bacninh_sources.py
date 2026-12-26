"""Tải những thứ về nhà cửa mà OpenStreetMap còn thiếu, chỉ lấy phần nằm quanh cung đường.

    pip install numpy pillow duckdb pyproj tifffile imagecodecs
    python tools/bacninh_sources.py <thư mục chứa dữ liệu bản đồ>

nhamo.json  mái nhà nhận từ ảnh vệ tinh (Google Open Buildings, lấy qua Overture Maps), bỏ những nhà OpenStreetMap đã vẽ
cao.npz     chiều cao từng điểm 0,5 m (Google Open Buildings 2.5D Temporal, bản tháng 6/2023)
mai.npz     nhóm màu của từng ô đất 1 m nhìn từ trên xuống (đỏ, cam, nâu, xanh lá, xanh dương, trắng, xám, cây), để biết mái nhà nào
            màu gì. Xếp nhóm từ ảnh Esri World Imagery ngay lúc tải, chỉ giữ số thứ tự nhóm chứ không lưu ảnh.

Cung đường đọc từ public/bacninh.json có sẵn. File nào đã có thì bỏ qua, muốn tải lại thì xoá đi.

Giấy phép: Overture Maps ODbL 1.0; Open Buildings 2.5D Temporal CC BY 4.0. Ảnh Esri chỉ để nhận màu, không đi kèm game.
"""

import argparse, concurrent.futures as cf, io, json, math, re, threading, urllib.request
from pathlib import Path

import numpy as np

# khớp với build_bacninh.py
LAT0, LON0 = 21.182, 106.066
KX = 111320 * math.cos(math.radians(LAT0))
KY = 110700
REACH = 90  # mét quanh cung đường cần đo chiều cao
MARGIN = 0.0035  # độ, vùng lấy mái nhà rộng hơn cung đường chừng này
NONE = 65535  # chỗ không có nhà
HEIGHTS = "https://storage.googleapis.com/open-buildings-temporal-data/v1/manifests/31_EPSG_32648_2023_06_30.json"
PHOTO = "https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/18/{}/{}"
OVERTURE = "https://overturemaps-us-west-2.s3.amazonaws.com/?list-type=2&prefix=release/&delimiter=/"

args = argparse.ArgumentParser(description="Tải mái nhà và chiều cao nhà quanh cung đường Bắc Ninh")
args.add_argument("data", type=Path)
args.add_argument("--map", type=Path, default=Path(__file__).parent.parent / "public" / "bacninh.json")
args = args.parse_args()


def get(url, **headers):
    ask = urllib.request.Request(url, headers={"User-Agent": "map-build-script/1.0", **headers})
    with urllib.request.urlopen(ask, timeout=60) as r:
        return r.read()


def part(url, a, b):
    return get(url, Range=f"bytes={a}-{b - 1}")


class Web(io.RawIOBase):
    """Đọc từng khúc của một file trên mạng như file thường, để xem mục lục mà không phải tải cả file."""

    STEP = 1 << 18

    def __init__(self, url):
        self.url, self.pos, self.kept = url, 0, {}
        with urllib.request.urlopen(urllib.request.Request(url, method="HEAD"), timeout=60) as r:
            self.size = int(r.headers["Content-Length"])

    def seekable(self):
        return True

    def readable(self):
        return True

    def tell(self):
        return self.pos

    def seek(self, to, how=0):
        self.pos = to + (0, self.pos, self.size)[how]
        return self.pos

    def read(self, n=-1):
        end = self.size if n < 0 else min(self.size, self.pos + n)
        out = b""
        while self.pos < end:
            i, skip = divmod(self.pos, self.STEP)
            if i not in self.kept:
                self.kept[i] = part(self.url, i * self.STEP, min(self.size, (i + 1) * self.STEP))
            got = self.kept[i][skip : skip + end - self.pos]
            out += got
            self.pos += len(got)
        return out

    def readinto(self, b):
        got = self.read(len(b))
        b[: len(got)] = got
        return len(got)


def roofs(out, lon, lat):
    import duckdb

    release = sorted(re.findall(r"<Prefix>(release/[^<]+)</Prefix>", get(OVERTURE).decode()))[-1]
    print("mái nhà: Overture", release, flush=True)
    db = duckdb.connect()
    db.execute("install httpfs; load httpfs; install spatial; load spatial; set s3_region='us-west-2'; set threads=32")  # chủ yếu chờ mạng nên mở nhiều luồng
    rows = db.execute(
        f"""select ST_AsGeoJSON(geometry) from read_parquet('s3://overturemaps-us-west-2/{release}theme=buildings/type=building/*', hive_partitioning=1)
        where bbox.xmin > ? and bbox.xmax < ? and bbox.ymin > ? and bbox.ymax < ? and sources[1].dataset = 'Google Open Buildings' order by id""",
        [lon.min() - MARGIN, lon.max() + MARGIN, lat.min() - MARGIN, lat.max() + MARGIN],
    ).fetchall()
    rings = []
    for (g,) in rows:
        g = json.loads(g)
        for poly in [g["coordinates"]] if g["type"] == "Polygon" else g["coordinates"]:
            rings.append([[round(a, 6), round(b, 6)] for a, b in poly[0]])
    if not rings:
        raise SystemExit("Overture không trả về nhà nào, thử lại sau")
    out.write_text(json.dumps(rings, separators=(",", ":")), encoding="utf-8")
    print(len(rings), "mái nhà")


def heights(out, lon, lat):
    import tifffile
    from pyproj import Transformer

    plan = json.loads(get(HEIGHTS))
    base = plan["uriPrefix"].replace("gs://", "https://storage.googleapis.com/")
    to_utm = Transformer.from_crs(4326, 32648, always_xy=True)
    e, n = to_utm.transform(lon, lat)
    # khung chung, mỗi điểm 0,5 m, hàng đầu ở phía bắc
    e0, n1 = math.floor(e.min()) - 2 * REACH, math.ceil(n.max()) + 2 * REACH
    wide, tall = int((e.max() + 2 * REACH - e0) * 2), int((n1 - n.min() + 2 * REACH) * 2)
    grid = np.full((tall, wide), NONE, np.uint16)
    lock = threading.Lock()
    around = [(e + a, n + b) for a in (-REACH, 0, REACH) for b in (-REACH, 0, REACH)]
    for src in (s for t in plan["tilesets"] for s in t["sources"]):
        at, size = src["affineTransform"], src["dimensions"]
        left, top = at["translateX"], at["translateY"]
        cells = set()
        for a, b in around:
            px, py = (a - left) * 2, (top - b) * 2
            ok = (px >= 0) & (py >= 0) & (px < size["width"]) & (py < size["height"])
            cells |= set(zip((py[ok] // 512).astype(int).tolist(), (px[ok] // 512).astype(int).tolist()))
        if not cells:
            continue
        url = base + src["uris"][0]
        page = tifffile.TiffFile(Web(url)).pages[0]
        if page.tilewidth != 512 or page.planarconfig != 2:
            raise SystemExit("Google đổi cách chia ô ảnh chiều cao, cần sửa script")
        across, down = math.ceil(size["width"] / 512), math.ceil(size["height"] / 512)
        print("chiều cao:", src["uris"][0], len(cells), "ô")

        def tile(band, r, c):
            i = (band * down + r) * across + c
            at_, much = page.dataoffsets[i], page.databytecounts[i]
            return np.asarray(page.decode(part(url, at_, at_ + much), i)[0]).squeeze() if much else None

        def fill(cell):
            h, seen = tile(1, *cell), tile(2, *cell)  # lớp 1: chiều cao, lớp 2: độ chắc là có nhà
            if h is None or seen is None:
                return
            v = np.where(seen > 0.3, np.clip(np.nan_to_num(h) * 10, 0, NONE - 1), NONE).astype(np.uint16)
            y, x = round((n1 - top) * 2) + cell[0] * 512, round((left - e0) * 2) + cell[1] * 512
            y0, x0 = max(0, y), max(0, x)
            y1, x1 = min(tall, y + v.shape[0]), min(wide, x + v.shape[1])
            if y1 > y0 and x1 > x0:
                old, new = grid[y0:y1, x0:x1], v[y0 - y : y1 - y, x0 - x : x1 - x]
                with lock:  # hai tấm ảnh chồng mép nhau, phần mép của mỗi tấm bỏ trống nên chỉ lấp chỗ chưa có
                    np.copyto(old, new, where=old == NONE)

        with cf.ThreadPoolExecutor(6) as pool:
            list(pool.map(fill, sorted(cells)))
    if (grid < NONE).sum() < 1000:
        raise SystemExit("ảnh chiều cao trống, thử lại sau")
    # phép đổi từ toạ độ game (x, z) sang điểm ảnh (cột, hàng)
    x, z = np.meshgrid(np.linspace(-4500, 2500, 15), np.linspace(-4300, 4100, 15))
    x, z = x.ravel(), z.ravel()
    a, b = to_utm.transform(LON0 + x / KX, LAT0 - z / KY)
    m = np.linalg.lstsq(np.c_[x, z, np.ones(len(x))], np.c_[(a - e0) * 2, (n1 - b) * 2], rcond=None)[0].T
    np.savez_compressed(out, h=grid, to=m)
    seen = grid[grid < NONE] / 10
    print("xong, chiều cao giữa", np.median(seen).round(1), "m, cao nhất", seen.max().round(1), "m")


def colours(out, lon, lat):
    from PIL import Image

    size = 256 * 2**18  # số điểm ảnh của cả thế giới ở mức 18
    ix = lambda lo: (lo + 180) / 360 * size
    iy = lambda la: (1 - np.arcsinh(np.tan(np.radians(la))) / math.pi) / 2 * size
    x0, z0 = np.floor(route.min(0)) - REACH
    wide, tall = (np.ptp(route, 0) + 2 * REACH + 1).astype(int)
    grid = np.zeros((tall, wide), np.uint8)
    cells = {(int(ix(a + p / KX) // 256), int(iy(b + q / KY) // 256)) for a, b in zip(lon[::3], lat[::3]) for p in (-REACH, 0, REACH) for q in (-REACH, 0, REACH)}
    print("màu mái:", len(cells), "ô ảnh", flush=True)

    def fill(cell):
        im = np.asarray(Image.open(io.BytesIO(get(PHOTO.format(cell[1], cell[0])))).convert("RGB"), float) / 255
        # những ô đất 1 m nằm trong tấm ảnh này
        a0, a1 = [((cell[0] + k) * 256 / size * 360 - 180 - LON0) * KX - x0 for k in (0, 1)]
        b0, b1 = [-(math.degrees(math.atan(math.sinh(math.pi * (1 - 2 * (cell[1] + k) * 256 / size)))) - LAT0) * KY - z0 for k in (0, 1)]
        col, row = np.arange(max(0, math.ceil(a0)), min(wide, math.ceil(a1))), np.arange(max(0, math.ceil(b0)), min(tall, math.ceil(b1)))
        if not len(col) or not len(row):
            return
        px = np.clip((ix(LON0 + (col + x0) / KX) - cell[0] * 256).astype(int), 0, 255)
        py = np.clip((iy(LAT0 - (row + z0) / KY) - cell[1] * 256).astype(int), 0, 255)
        p = im[py][:, px]
        hi, lo = p.max(2), p.min(2)
        c = np.where(hi - lo < 1e-6, 1, hi - lo)
        r, g, b = p[..., 0], p[..., 1], p[..., 2]
        hue = np.where(hi == r, (g - b) / c % 6, np.where(hi == g, (b - r) / c + 2, (r - g) / c + 4)) * 60
        sat = (hi - lo) / np.maximum(hi, 1e-6)
        warm = (hue < 45) | (hue > 335)
        kind = np.full(p.shape[:2], 7)  # xám
        kind[(sat < 0.2) & (hi > 0.72)] = 6  # trắng
        kind[warm & (sat > 0.26)] = 1  # đỏ
        kind[warm & (sat > 0.26) & (hue > 15) & (hue < 45) & (hi > 0.62)] = 2  # cam
        kind[warm & (sat > 0.2) & (hi < 0.44)] = 3  # nâu
        kind[(hue > 125) & (hue < 190) & (sat > 0.13) & (hi > 0.3)] = 4  # xanh lá, xanh ngọc
        kind[(hue >= 190) & (hue < 260) & (sat > 0.2) & (hi > 0.36)] = 5  # xanh dương
        kind[(hue > 60) & (hue < 150) & (sat > 0.16) & (hi < 0.55)] = 9  # cây cối
        kind[(hue > 70) & (hue < 170) & (sat > 0.1) & (hi >= 0.62)] = 4
        kind[hi < 0.2] = 0  # bóng đổ, không biết
        grid[row[0] : row[-1] + 1, col[0] : col[-1] + 1] = kind

    with cf.ThreadPoolExecutor(6) as pool:
        list(pool.map(fill, sorted(cells)))
    np.savez_compressed(out, kind=grid, at=np.array([x0, z0]))
    print("xong, tỉ lệ từng nhóm", (np.bincount(grid[grid > 0], minlength=10) / (grid > 0).sum()).round(2).tolist())


route = np.array(json.loads(args.map.read_text(encoding="utf-8"))["route"]).reshape(-1, 2).cumsum(0) / 10
lon, lat = LON0 + route[:, 0] / KX, LAT0 - route[:, 1] / KY
args.data.mkdir(parents=True, exist_ok=True)
for name, job in (("nhamo.json", roofs), ("cao.npz", heights), ("mai.npz", colours)):
    if (args.data / name).exists():
        print("đã có", name)
    else:
        job(args.data / name, lon, lat)
