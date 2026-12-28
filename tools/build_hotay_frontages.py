import argparse
import collections
import json
import math
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1] / "public" / "hotay"

# Giữ các dạng đất đã được ghi nhận gần đường chạy. Sân lát và sân thể thao có
# vật liệu riêng. Các khu dân cư vẫn là đất đô thị, có nhà theo mặt bằng riêng.
LAND = {
    "residential": 11, "commercial": 11, "retail": 11,
    "farmland": 2, "allotments": 2, "orchard": 1, "greenfield": 3,
    "flowerbed": 10, "grass": 10, "meadow": 10,
}
BARRIERS = {"wall": 2, "fence": 3, "railing": 3}
SIZE = 24


def packed(coords):
    points = []
    previous = 0, 0
    for x, z in coords:
        xy = round(x * 10), round(z * 10)
        points.extend((xy[0] - previous[0], xy[1] - previous[1]))
        previous = xy
    return points


def points(row, offset=0):
    x = z = 0
    out = []
    for i in range(offset, len(row), 2):
        x += row[i]
        z += row[i + 1]
        out.append((x / 10, z / 10))
    return out


def cells(poly, margin=0):
    xs, zs = zip(*poly)
    for i in range(math.floor((min(xs) - margin) / SIZE), math.floor((max(xs) + margin) / SIZE) + 1):
        for j in range(math.floor((min(zs) - margin) / SIZE), math.floor((max(zs) + margin) / SIZE) + 1):
            yield i, j


def inside(point, poly):
    x, z = point
    hit = False
    for (a, b), (c, d) in zip(poly, (*poly[1:], poly[0])):
        if (b > z) != (d > z) and x < a + (c - a) * (z - b) / (d - b):
            hit = not hit
    return hit


def center(poly):
    return tuple(sum(values) / len(poly) for values in zip(*poly))


def distance(point, a, b):
    dx, dz = b[0] - a[0], b[1] - a[1]
    d = dx * dx + dz * dz
    t = min(1, max(0, ((point[0] - a[0]) * dx + (point[1] - a[1]) * dz) / d)) if d else 0
    return math.dist(point, (a[0] + t * dx, a[1] + t * dz))


def area(poly):
    return abs(sum(a * d - b * c for (a, b), (c, d) in zip(poly, (*poly[1:], poly[0])))) * 0.5


def elements(path):
    return sorted(json.loads(path.read_text())["elements"], key=lambda e: e["id"])


def main():
    parser = argparse.ArgumentParser(description="Bổ sung đất, nhà và rào Hồ Tây từ trích xuất Overpass.")
    parser.add_argument("source", type=Path)
    parser.add_argument("--map-dir", type=Path, default=ROOT)
    args = parser.parse_args()
    base = json.loads((args.map_dir / "map.json").read_text())
    lat, lon = base["origin"]
    kx = 111320 * math.cos(math.radians(lat))

    def geometry(item):
        return [((p["lon"] - lon) * kx, (lat - p["lat"]) * 110700) for p in item.get("geometry", [])]

    route_samples = collections.defaultdict(set)
    centerlines = collections.defaultdict(list)
    for name in ("5k", "15k", "hm"):
        route = points(json.loads((args.map_dir / f"{name}.json").read_text())["route"])
        for p in route[::3]:
            route_samples[next(cells([p]))].add(p)
        for a, b in zip(route, route[1:]):
            for cell in cells([a, b], 18):
                centerlines[cell].append((a, b))

    def near(poly, reach, closed=True):
        edges = list(zip(poly, poly[1:]))
        if closed:
            edges.append((poly[-1], poly[0]))
        return any(
            (closed and inside(p, poly)) or any(distance(p, a, b) <= reach for a, b in edges)
            for cell in cells(poly, reach) for p in route_samples.get(cell, ())
        )

    land = []
    for item in elements(args.source / "hotay-land.json"):
        poly = geometry(item)
        tags = item["tags"]
        kind = 7 if tags.get("leisure") == "pitch" else 5 if tags.get("highway") == "pedestrian" else LAND.get(tags.get("landuse"))
        if kind and len(poly) > 3 and poly[0] == poly[-1] and near(poly[:-1], 135 if kind in (1, 2, 3) else 65):
            land.append([kind, *packed(poly[:-1])])

    water = [points(row) for row in base["water"]]
    existing = collections.defaultdict(list)
    for row in base["blocks"]:
        poly = points(row, 4)
        if poly:
            for cell in cells(poly):
                existing[cell].append(poly)
    blocks = []

    def add_building(poly, levels, apartment, variant, tight):
        mid = center(poly)
        if area(poly) < 9 or not near(poly, 48) or any(inside(mid, lake) for lake in water):
            return
        if tight:
            lines = centerlines[next(cells([mid]))]
            closest = min((distance(mid, a, b) for a, b in lines), default=math.inf)
            if not 2.5 <= closest <= 16 or any(inside(a, poly) or inside(b, poly) for a, b in lines):
                return
        old_polys = [old for cell in cells(poly) for old in existing[cell]]
        if any(inside(mid, old) or inside(center(old), poly) or sum(inside(p, old) for p in poly) > len(poly) / 2 for old in old_polys):
            return
        levels = max(1, min(42, levels)) if levels is not None else 2 if area(poly) < 48 else 3
        style = 7 if apartment or levels >= 6 else 0
        blocks.append([levels, style, [1, 2, 3, 7][variant % 4], 7, *packed(poly)])
        for cell in cells(poly):
            existing[cell].append(poly)

    for item in elements(args.source / "hotay-buildings.json"):
        ring = geometry(item)
        tags = item["tags"]
        if len(ring) < 4 or ring[0] != ring[-1] or tags.get("building") in ("roof", "construction", "greenhouse"):
            continue
        value = tags.get("building:levels", "")
        add_building(ring[:-1], int(value) if value.isdigit() else None, tags.get("building") == "apartments", item["id"], False)

    overture = args.source / "hotay-overture.json"
    original_count = len(blocks)
    if overture.exists():
        for index, (_, floors, height, ring) in enumerate(json.loads(overture.read_text())):
            if len(ring) < 4 or ring[0] != ring[-1]:
                continue
            poly = [((x - lon) * kx, (lat - z) * 110700) for x, z in ring[:-1]]
            levels = int(floors) if floors else round(height / 3) if height else None
            add_building(poly, levels, False, index, True)

    walls = []
    old_walls = [points(row, 1) for row in base["walls"]]
    source = args.source / "hotay-walls.json"
    if source.exists():
        for item in elements(source):
            line = geometry(item)
            kind = BARRIERS[item["tags"]["barrier"]]
            if len(line) < 2 or not near(line, 28, closed=False):
                continue
            probe = [line[0], line[-1], line[len(line) // 2]]
            if all(any(distance(p, a, b) < 1.2 for old in old_walls for a, b in zip(old, old[1:])) for p in probe):
                continue
            walls.append([kind, *packed(line)])
            old_walls.append(line)

    source = "© OpenStreetMap contributors (ODbL)"
    if len(blocks) > original_count:
        source += " · Overture Maps Foundation 2026-12-16.0 (ODbL)"
    out = {"source": source, "land": land, "blocks": blocks, "walls": walls}
    (args.map_dir / "frontages.json").write_text(json.dumps(out, ensure_ascii=False, separators=(",", ":")) + "\n", encoding="utf-8")
    print(f"{len(land)} vùng mặt đất, {len(blocks)} mặt bằng nhà mới, {len(walls)} đoạn tường/rào mới")


if __name__ == "__main__":
    main()
