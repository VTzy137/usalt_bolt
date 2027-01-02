"""Pack the organiser's four 2027 GPX tracks and label them with OSM street names."""

import argparse
from bisect import bisect_right
from collections import Counter, defaultdict
from itertools import pairwise
import json
from math import ceil, cos, dist, floor, hypot, radians
from pathlib import Path
import xml.etree.ElementTree as ET


ORIGIN = (21.182, 106.066)
KX = 111320 * cos(radians(ORIGIN[0]))
KY = 110700
GRID = 60
VAN_MIEU_STREET = 'Ven hồ Văn Miếu'
# OSM 480692632 is unnamed and is absent from the named-street extract.
# Match the reviewed south-shore stretch before choosing the intersecting streets.
VAN_MIEU_SOUTH = (
    (21.1641844, 106.0713156), (21.1646183, 106.0725347), (21.1646872, 106.0727569),
    (21.1646934, 106.0727983), (21.1646935, 106.0728442), (21.1646865, 106.0728854),
    (21.1646817, 106.0729163), (21.1646821, 106.0729397), (21.1648387, 106.0734696),
    (21.1649187, 106.0737589),
)
# Reversal points on the GPX tracks, checked against the U-turn symbols on the course diagrams.
COURSES = {
    5: ('5k', 5000, [2502]),
    10: ('10k', 10000, [4998]),
    21: ('hm', 21097.5, [10539]),
    42: ('fm', 42195, [5584, 19999, 31643]),
}


def xy(lat, lon):
    return (lon - ORIGIN[1]) * KX, (ORIGIN[0] - lat) * KY


def track(path):
    points = []
    metres = []
    segments = ET.parse(path).findall('.//{*}trkseg')
    if len(segments) != 1:
        raise ValueError(f'{path} must contain one continuous track')
    for node in segments[0].findall('{*}trkpt'):
        point = xy(float(node.attrib['lat']), float(node.attrib['lon']))
        if not points:
            metres.append(0)
        elif point != points[-1]:
            metres.append(metres[-1] + dist(point, points[-1]))
        else:
            continue
        points.append(point)
    return points, metres


def sample(points, metres, at):
    i = min(bisect_right(metres, at) - 1, len(points) - 2)
    t = (at - metres[i]) / (metres[i + 1] - metres[i])
    return tuple(a + t * (b - a) for a, b in zip(points[i], points[i + 1]))


def street_grid(elements):
    grid = defaultdict(list)
    van_mieu = {
        'tags': {'name': VAN_MIEU_STREET},
        'geometry': [{'lat': lat, 'lon': lon} for lat, lon in VAN_MIEU_SOUTH],
    }
    for way in (*elements, van_mieu):
        name = way['tags'].get('name', '').removeprefix('Đường ').strip()
        if not name or not way.get('geometry'):
            continue
        points = [xy(p['lat'], p['lon']) for p in way['geometry']]
        for (x, z), (a, b) in pairwise(points):
            dx, dz = a - x, b - z
            length = hypot(dx, dz)
            if not length:
                continue
            row = (name, x, z, dx, dz, length)
            for i in range(floor((min(x, a) - 36) / GRID), floor((max(x, a) + 36) / GRID) + 1):
                for j in range(floor((min(z, b) - 36) / GRID), floor((max(z, b) + 36) / GRID) + 1):
                    grid[i, j].append(row)
    return grid


def streets_along(grid, points, metres, length):
    rows = []
    for s in range(0, length, 10):
        at = s * metres[-1] / length
        x, z = sample(points, metres, at)
        a, b = sample(points, metres, max(0, at - 5))
        c, d = sample(points, metres, min(at + 5, metres[-1]))
        dx, dz = c - a, d - b
        heading_len = hypot(dx, dz)
        best = 32
        name = VAN_MIEU_STREET if -30 < x < 1060 and 1820 < z < 2135 else ''
        for street, u, v, sx, sz, size in grid[floor(x / GRID), floor(z / GRID)]:
            t = max(0, min(1, ((x - u) * sx + (z - v) * sz) / size ** 2))
            direction = abs((dx * sx + dz * sz) / (heading_len * size)) if heading_len else 1
            score = hypot(x - u - t * sx, z - v - t * sz) + 18 * (1 - direction)
            if score < best:
                best, name = score, street
        rows.append(name)
    result = []
    for i, _ in enumerate(rows):
        window = rows[max(0, i - 2):i + 3]
        name, _ = Counter(window).most_common(1)[0]
        if not result or result[-1][1] != name:
            result.append([i * 10, name])
    return result


def build(folder, osm, target):
    grid = street_grid(osm['elements'])
    target.mkdir(parents=True, exist_ok=True)
    for km, (route_id, distance, turns) in COURSES.items():
        points, metres = track(folder / f'{km}.gpx')
        length = floor(distance + 0.5)
        packed = []
        previous = (0, 0)
        for s in range(0, length + 3, 3):
            x, z = sample(points, metres, min(s, length) * metres[-1] / length)
            point = round(x * 10), round(z * 10)
            packed.extend(a - b for a, b in zip(point, previous))
            previous = point
        result = dict(distance=distance, length=length, measured=round(metres[-1]), route=packed,
                      streets=streets_along(grid, points, metres, length),
                      features=[[s, 'turn'] for s in turns])
        (target / f'{route_id}.json').write_text(
            json.dumps(result, ensure_ascii=False, separators=(',', ':')) + '\n', encoding='utf-8')
        print(f'{km} km · {len(points)} GPX points · {metres[-1]:.1f} m measured')


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('folder', type=Path, help='directory with 5.gpx, 10.gpx, 21.gpx and 42.gpx')
    parser.add_argument('streets', type=Path, help='Overpass JSON with tags and geometry for named streets')
    args = parser.parse_args()
    build(args.folder, json.loads(args.streets.read_text(encoding='utf-8', errors='replace')),
          Path(__file__).resolve().parents[1] / 'public' / 'bacninh')
