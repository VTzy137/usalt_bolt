"""Dựng dữ liệu cung đường Bắc Ninh Legacy Marathon từ bản đồ mở.

    python tools/bacninh_sources.py <thư mục chứa dữ liệu bản đồ>
    python tools/build_bacninh.py <thư mục chứa dữ liệu bản đồ> [--out public/bacninh.json] [--preview xem.png]

Đường sá, nhà, hồ, đèn giao thông (duong, khu, nha, den .json) lấy từ OpenStreetMap, thiếu file nào thì tự tải file đó.
Nhà mà OpenStreetMap chưa vẽ (nhamo.json), chiều cao nhà (cao.npz) và màu mái (mai.npz) do bacninh_sources.py tải về; không
có ba file này thì vẫn dựng được nhưng mặt phố thưa, chiều cao và màu mái chỉ là đoán. Hàng cây, dải phân cách, bãi đất, kiểu nhà từng đoạn ghi tay
trong bacninh_look.py. Cần Python với numpy, scipy và Pillow.

Lộ trình được dò theo tên phố trên bản đồ của giải, vì ban tổ chức không công bố file GPS. Điểm quay đầu phía Tây
được chỉnh cho tổng chiều dài vừa đúng cự ly marathon. Toạ độ: x hướng đông, z hướng nam, đơn vị mét.

Dữ liệu: © OpenStreetMap contributors, Overture Maps Foundation (ODbL 1.0); Google Open Buildings 2.5D Temporal (CC BY 4.0).
"""

import argparse, collections, gzip, heapq, json, math, random, urllib.parse, urllib.request
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw
from scipy.ndimage import gaussian_filter1d
from scipy.spatial import ConvexHull, cKDTree

import bacninh_look as look
from bacninh_ly_thai_to import add_scene as add_ly_thai_to

QUERY = {
    # đường sá
    "duong": '[out:json][timeout:60][bbox:21.135,105.995,21.240,106.100]; way[highway][highway!~"footway|path|steps|cycleway|track|construction|proposed"]; out tags geom;',
    # mặt nước, công viên, đồng ruộng
    "khu": '[out:json][timeout:60][bbox:21.120,105.985,21.245,106.125]; (way[natural=water];relation[natural=water];way[leisure~"park|pitch|stadium|garden|sports_centre"];way[landuse];way[waterway=river];node[historic];way[historic];way[tourism];node[tourism];node[amenity~"place_of_worship|clock|theatre|hospital|university|college|marketplace"];way[amenity~"place_of_worship|theatre|hospital|university|college|marketplace|school"];node[man_made];way[building][name];node[place~"square|suburb|village|quarter"];); out tags geom;',
    # nhà cửa
    "nha": "[out:json][timeout:60][bbox:21.135,105.995,21.240,106.100]; way[building]; out tags geom;",
    # đèn giao thông
    "den": "[out:json][timeout:60][bbox:21.135,105.995,21.240,106.100]; node[highway=traffic_signals]; out;",
}
args = argparse.ArgumentParser(description="Dựng public/bacninh.json từ OpenStreetMap")
args.add_argument("data", type=Path)
args.add_argument("--out", type=Path, default=Path(__file__).parent.parent / "public" / "bacninh.json")
args.add_argument("--preview", type=Path)
args = args.parse_args()


def load(name):
    f = args.data / (name + ".json")
    if not f.exists():
        print("tải", f)
        args.data.mkdir(parents=True, exist_ok=True)
        ask = urllib.request.Request(
            "https://overpass-api.de/api/interpreter",
            urllib.parse.urlencode({"data": QUERY[name]}).encode(),
            {"User-Agent": "map-build-script/1.0"},
        )
        with urllib.request.urlopen(ask, timeout=120) as r:
            got = r.read()
        if not json.loads(got).get("elements"):
            raise SystemExit("Overpass không trả về dữ liệu, thử lại sau ít phút")
        f.write_bytes(got)
    return json.loads(f.read_text(encoding="utf-8"))["elements"]


# ---------- mạng đường ----------
LAT0, LON0 = 21.182, 106.066
KX = 111320 * math.cos(math.radians(LAT0))
KY = 110700
xy = lambda la, lo: ((lo - LON0) * KX, -(la - LAT0) * KY)  # x đông, z nam
W = load("duong")
P = {}
G = collections.defaultdict(list)
names = collections.defaultdict(set)
for w in W:
    t = w["tags"]
    g = w["geometry"]
    n = [(p["lat"], p["lon"]) for p in g]
    for i, p in zip(n, g):
        P[i] = xy(p["lat"], p["lon"])
        names[t.get("name", "")].add(i)
    for a, b in zip(n, n[1:]):
        L = math.dist(P[a], P[b])
        G[a].append((b, L, w))
        G[b].append((a, L, w))


def big(w):
    return w["tags"]["highway"].split("_")[0] in ("primary", "secondary", "tertiary", "trunk")


def go(pts):
    """nối các điểm mốc: (x,z,[tên phố ưu tiên]) ; tôn trọng đường một chiều"""
    allp = list(P)
    snap = []
    for x, z, pref in pts:
        c = [i for q in pref for n in names if q in n and not n.startswith(("Ng", "Hẻm")) for i in names[n]] or allp
        snap.append(min(c, key=lambda i: math.dist(P[i], (x, z))))
    nodes = [snap[0]]
    ways = []
    for a, b, (x, z, pref) in zip(snap, snap[1:], pts[1:]):
        D = {a: 0}
        prev = {}
        h = [(0, a)]
        while h:
            d, u = heapq.heappop(h)
            if u == b:
                break
            if d > D[u]:
                continue
            for v, L, w in G[u]:
                t = w["tags"]
                g = w["geometry"]
                nm = t.get("name", "")
                c = L * (1 if any(q in nm for q in pref) and not nm.startswith(("Ngõ", "Ngách")) else 1.6 if big(w) else 4)
                if t.get("oneway") == "yes" or t.get("junction") == "roundabout":
                    ks = [(p["lat"], p["lon"]) for p in g]
                    if not any(ks[i] == u and ks[i + 1] == v for i in range(len(ks) - 1)):
                        c *= 30
                if d + c < D.get(v, 1e18):
                    D[v] = d + c
                    prev[v] = (u, w)
                    heapq.heappush(h, (d + c, v))
        o = [b]
        ws = []
        while o[-1] != a:
            u, w = prev[o[-1]]
            ws.append(w)
            o.append(u)
        nodes += o[::-1][1:]
        ways += ws[::-1]
    return nodes, ways


T1 = [
    (1205, -140, ["Lý Thái Tông"]),
    (842, 302, ["Lý Thái Tông"]),
    (699, 193, ["Cao Lỗ Vương"]),
    (1010, -190, ["Lý Thái Tổ"]),
    (1271, -482, ["Lý Thái Tổ"]),
]
UP = [
    (1230, -520, ["Kinh Dương Vương"]),
    (1034, -267, ["Lý Thái Tổ"]),
    (699, 193, ["Lý Thái Tổ"]),
    (557, 80, ["Cao Lỗ Vương"]),
    (1110, -617, ["Hai Bà Trưng"]),
]
# Ngã 6: rẽ ngay chứ không đi hết vòng xuyến
for w in W:
    if w["tags"].get("junction") == "roundabout":
        c = [P[(p["lat"], p["lon"])] for p in w["geometry"]]
        if math.dist((sum(p[0] for p in c) / len(c), sum(p[1] for p in c) / len(c)), (515, 425)) < 60:
            w["tags"]["junction"] = "x"
            w["tags"]["oneway"] = "no"
LAKE = [(993, 1839, ["zz"]), (706, 1916, ["zz"]), (240, 2084, ["zz"]), (140, 1993, ["zz"]), (-17, 1990, ["zz"])]
S1 = T1 + UP
S2 = (
    [
        (1768, -72, ["Kinh Dương Vương"]),
        (1337, 767, ["Đấu Mã"]),
        (610, 460, ["Trần Hưng Đạo"]),
        (545, 500, ["Nguyễn Đăng Đạo"]),
        (629, 705, ["Nguyễn Đăng Đạo"]),
    ]
    + LAKE
    + [(-68, 1852, ["Nguyễn Trãi"]), (427, 1661, ["Nguyễn Quyền"]), (-83, 827, ["Huyền Quang"]), (-1500, 1690, ["Lê Thái Tổ"])]
)

# ---------- tim đường chạy ----------
HALF = 5.4  # nửa bề rộng làn chạy


def width(w):
    t = w["tags"]
    n = int(t["lanes"]) if t.get("lanes", "").isdigit() else 0
    h = t["highway"].split("_")[0]
    one = t.get("oneway") == "yes" or t.get("junction") == "roundabout"
    if one:
        return max(11.4, 3.5 * n) if h in ("primary", "trunk", "secondary", "tertiary") else 7
    if t.get("name") == "Đường Lý Thái Tổ":
        return 28
    if n >= 4:
        return 23
    return {
        "primary": 14,
        "trunk": 14,
        "secondary": 12,
        "tertiary": 11.4,
        "residential": 7.5,
        "unclassified": 7,
        "living_street": 6,
        "pedestrian": 6,
    }.get(h, 5)


def offs(w):
    t = w["tags"]
    W_ = width(w)
    return 0 if t.get("oneway") == "yes" or t.get("junction") in ("roundabout", "x") or W_ < 20 else W_ / 2 - HALF - 0.6


def poly(pts):
    n, w = go(pts)
    i = 1
    while i < len(n) - 1:  # bỏ các nhánh cụt đi ra rồi quay lại đúng chỗ cũ
        if n[i - 1] == n[i + 1]:
            del n[i : i + 2]
            del w[i - 1 : i + 1]
            i = max(1, i - 1)
        else:
            i += 1
    labels = []
    for way in w:
        name = way["tags"].get("name", "").replace("Đường ", "")
        if not name and way["id"] == 480692632:
            name = "Ven hồ Văn Miếu"
        labels.append((offs(way), name))
    return [P[i] for i in n], labels


S2b = [p for p in S2 if p[:2] != (-1500, 1690)]
OUT = S1 + S2b + [(-4700, 4000, ["Hai Bà Trưng"])]
B1 = (
    [
        (-4700, 4000, ["Hai Bà Trưng"]),
        (-83, 827, ["Lý Thái Tổ", "Lê Thái Tổ"]),
        (427, 1661, ["Huyền Quang"]),
        (-68, 1852, ["Nguyễn Quyền"]),
        (-17, 1990, ["Nguyễn Trãi"]),
    ]
    + LAKE[::-1][1:]
    + [
        (629, 705, ["Nguyễn Đăng Đạo"]),
        (545, 500, ["Nguyễn Đăng Đạo"]),
        (1337, 767, ["Trần Hưng Đạo"]),
        (1768, -72, ["Đấu Mã"]),
        (929, -859, ["Kinh Dương Vương"]),
        (28, -1711, ["Lạc Long Quân"]),
        (-162, -1507, ["Tô Hiến Thành"]),
        (-950, -2530, ["Âu Cơ"]),
    ]
)
gn = min(((math.dist(P[i], P[j]), i) for i in names["Đường Vua Bà"] for j in names["Đường Giếng Ngọc"]))[1]
VB = [(*P[gn], ["Vua Bà"])]
B2 = VB + [
    (-950, -2530, ["Âu Cơ"]),
    (-162, -1507, ["Âu Cơ"]),
    (28, -1711, ["Tô Hiến Thành"]),
    (929, -859, ["Lạc Long Quân"]),
    (1755, -85, ["Kinh Dương Vương"]),
]
B3 = [
    (1755, -85, ["Kinh Dương Vương"]),
    (1110, -617, ["Kinh Dương Vương"]),
    (557, 80, ["Hai Bà Trưng"]),
    (699, 193, ["Cao Lỗ Vương"]),
    (1010, -190, ["Lý Thái Tổ"]),
    (1271, -482, ["Lý Thái Tổ"]),
    (1230, -520, ["Kinh Dương Vương"]),
    (1034, -267, ["Lý Thái Tổ"]),
    (699, 193, ["Lý Thái Tổ"]),
    (842, 302, ["Cao Lỗ Vương"]),
    (1205, -140, ["Lý Thái Tông"]),
]


def cut(p, e, x, back=False):
    """cắt đường tại điểm gần x nhất trên đoạn Nguyễn Văn Cừ/Hai Bà Trưng"""
    best = (1e9,)
    for i in range(len(p) - 1):
        if e[i][1] not in ("Nguyễn Văn Cừ", "Hai Bà Trưng") or p[i][0] > -2100:
            continue
        a, b = np.array(p[i]), np.array(p[i + 1])
        d = b - a
        t = np.clip(np.dot(np.array(x) - a, d) / max(1e-9, d @ d), 0, 1)
        q = a + t * d
        m = math.dist(q, x)
        if m < best[0]:
            best = (m, i, tuple(q))
    _, i, q = best
    return ([q] + p[i + 1 :], e[i:]) if back else (p[: i + 1] + [q], e[: i + 1])


def offset(p, e):
    """dịch đường sang phải theo từng đoạn"""
    q = []
    l = []
    P0 = [p[0]]
    E0 = []
    for a, k in zip(p[1:], e):
        if math.dist(a, P0[-1]) < 1.5:
            continue
        P0.append(a)
        E0.append(k)
    P0 = np.array(P0)
    D = np.diff(P0, axis=0)
    D /= np.linalg.norm(D, axis=1)[:, None]
    R = np.c_[-D[:, 1], D[:, 0]]
    for i in range(len(P0)):
        if i == 0:
            x = P0[0] + R[0] * E0[0][0]
        elif i == len(P0) - 1:
            x = P0[-1] + R[-1] * E0[-1][0]
        else:
            o1, o2 = E0[i - 1][0], E0[i][0]
            c = D[i - 1] @ D[i]
            s = D[i - 1][0] * D[i][1] - D[i - 1][1] * D[i][0]
            if abs(s) > 0.3:
                A = P0[i] + R[i - 1] * o1
                Bp = P0[i] + R[i] * o2
                w = Bp - A
                t = (w[0] * D[i][1] - w[1] * D[i][0]) / s
                x = A + D[i - 1] * t
            else:
                r = R[i - 1] + R[i]
                r /= np.linalg.norm(r)
                x = P0[i] + r * (o1 + o2) / 2
        q.append(x)
        l.append(E0[min(i, len(E0) - 1)][1])
    return q, l


def bulb(p, R=10):
    a, b = np.array(p[-2]), np.array(p[-1])
    u = (b - a) / np.linalg.norm(b - a)
    r = np.array([-u[1], u[0]])
    return [b + R * (math.cos(t) * u + math.sin(t) * r) for t in np.radians(np.arange(135, -136, -15))]


def resample(q, step=1.0):
    q = np.array(q)
    s = np.r_[0, np.cumsum(np.linalg.norm(np.diff(q, axis=0), axis=1))]
    keep = np.r_[True, np.diff(s) > 1e-6]
    q, s = q[keep], s[keep]
    n = int(round(s[-1] / step))
    t = np.linspace(0, s[-1], n + 1)
    return np.c_[np.interp(t, s, q[:, 0]), np.interp(t, s, q[:, 1])], s


PO, PB, PC, PD = [poly(x) for x in (OUT, B1 + [VB[0]], B2, B3)]
CENTRES = []


def build(U):
    o, oe = cut(*PO, U)
    b, be = cut(*PB, U, True)
    c, ce = PC
    d, de = PD
    oq, ol = offset(o, oe)
    bq, bl = offset(b, be)
    cq, cl = offset(c, ce)
    dq, dl = offset(d, de)
    blb = bulb(b)
    b_end = np.array(b[-1])
    k = len(bq) - 1
    while math.dist(bq[k], b[-1]) < 16:
        k -= 1
    m = 0
    while math.dist(cq[m], b[-1]) < 16:
        m += 1

    def turn(p, pl, q, ql, R=11):
        """quay đầu trên đường đôi: vòng rộng ra một chút cho dễ ôm"""
        p1, p2 = np.array(p[-1]), np.array(q[0])
        u = p1 - np.array(p[-2])
        u /= np.linalg.norm(u)
        r_ = np.array([-u[1], u[0]])
        c = (p1 + p2) / 2 - u * 6
        while len(p) > 2 and (np.array(p[-1]) - c) @ u > -13:
            p = p[:-1]
            pl = pl[:-1]
        while len(q) > 2 and (np.array(q[0]) - c) @ u > -13:
            q = q[1:]
            ql = ql[1:]
        CENTRES.append(c)
        arc = [c + R * (math.cos(t) * u + math.sin(t) * r_) for t in np.radians(np.arange(110, -111, -20))]
        return p + arc + q, pl + [pl[-1]] * len(arc) + ql

    h1, l1 = turn(oq, ol, bq[: k + 1], bl[: k + 1])
    h2, l2 = turn(cq[m:], cl[m:], dq, dl)
    raw = [np.array(p) for p in h1 + blb + h2]
    lab = l1 + ["Vua Bà"] * len(blb) + l2
    i = 1
    while i < len(raw) - 1:  # bỏ các điểm làm đường giật lùi ở chỗ nhập vào vòng xuyến
        a, b = raw[i] - raw[i - 1], raw[i + 1] - raw[i]
        la, lb = np.linalg.norm(a), np.linalg.norm(b)
        if la < 1e-6 or lb < 1e-6 or (a @ b / (la * lb) < -0.1 and min(la, lb) < 15):
            del raw[i]
            del lab[i]
            i = max(1, i - 1)
        else:
            i += 1
    g, s = resample(raw)
    soft = gaussian_filter1d(g, 11, axis=0, mode="nearest")
    tight = gaussian_filter1d(g, 5, axis=0, mode="nearest")
    w = np.zeros(len(g))
    for c in CENTRES[-2:] + [b_end]:
        w = np.maximum(w, np.clip((44 - np.linalg.norm(g - c, axis=1)) / 18, 0, 1))
    y = np.unwrap(np.arctan2(*np.diff(g, axis=0).T))
    near = np.abs(np.r_[y[24:], [y[-1]] * 24] - np.r_[[y[0]] * 24, y[:-24]])  # chỉ siết ở chỗ thật sự quay đầu
    near = np.r_[near, near[-1]]
    turnish = np.convolve((near > 2.6).astype(float), np.ones(61), "same")[: len(g)] > 0
    w = w * gaussian_filter1d(turnish.astype(float), 8)
    w = (w * w * (3 - 2 * w))[:, None]
    f, _ = resample(soft * (1 - w) + tight * w)
    return raw, lab, f


def fit():
    """dời điểm quay đầu phía Tây dọc đường tới khi đủ 42,195 km"""
    lo, hi = (-3300, 2960), (-4100, 3680)
    a, b = 0.0, 1.0
    for _ in range(14):
        t = (a + b) / 2
        U = tuple(lo[k] + (hi[k] - lo[k]) * t for k in (0, 1))
        got = build(U)
        a, b = (t, b) if len(got[2]) - 1 < 42195 else (a, t)
    return got


# ---------- cảnh quanh đường ----------
def ring(e):
    if e["type"] == "way" and e.get("geometry"):
        return [[xy(p["lat"], p["lon"]) for p in e["geometry"] if p]]
    if e["type"] == "relation":
        return [[xy(p["lat"], p["lon"]) for p in m["geometry"] if p] for m in e.get("members") or [] if m.get("geometry")]
    return []


random.seed(7)
rng = np.random.default_rng(7)
raw, LAB, F = fit()


def kappa(f):
    y = np.unwrap(np.arctan2(np.diff(f[:, 0]), np.diff(f[:, 1])))
    return np.abs(np.r_[0, np.diff(y), 0])


F, _ = resample(F)
L = len(F) - 1
print("dài", L, "R nhỏ nhất", round(1 / kappa(F).max(), 1), "")
D = np.gradient(F, axis=0)
D /= np.linalg.norm(D, axis=1)[:, None]
Rt = np.c_[-D[:, 1], D[:, 0]]
# tên phố theo km: lấy đường có tên gần nhất mà cùng hướng
raw = np.array(raw)
rs = np.r_[0, np.cumsum(np.linalg.norm(np.diff(raw, axis=0), axis=1))] * L / np.sum(np.linalg.norm(np.diff(raw, axis=0), axis=1))
streets = []
last = ""
for s, n in zip(rs, LAB):
    if n and n != last:
        streets.append([int(s), n])
        last = n
X0, Z0 = -4700, -4350
NX, NZ = 7300, 8500
T = cKDTree(F)
new = lambda: Image.new("L", (NX, NZ), 0)


def px(g):
    return [(p[0] - X0, p[1] - Z0) for p in g]


def stroke(im, g, w, v=1):
    d = ImageDraw.Draw(im)
    q = px(g)
    d.line(q, fill=v, width=max(1, int(round(w))))
    for x, z in q:
        d.ellipse([x - w / 2, z - w / 2, x + w / 2, z + w / 2], fill=v)


road, lane, minor = new(), new(), new()
roads = []
KIND = {"motorway": 3, "trunk": 2, "primary": 2, "secondary": 2, "tertiary": 2}
for w in W:
    g = np.array([P[(p["lat"], p["lon"])] for p in w["geometry"]])
    dd = T.query(g)[0]
    if dd.min() > 260:
        continue
    keep = dd < 300
    h = w["tags"]["highway"].split("_")[0]
    wd = width(w)
    i = 0
    while i < len(g):  # cắt phần nằm xa cung đường
        if not keep[i]:
            i += 1
            continue
        j = i
        while j + 1 < len(g) and keep[j + 1]:
            j += 1
        q = g[max(0, i - 1) : j + 2]
        if len(q) > 1:
            kd = KIND.get(h, 1 if h in ("residential", "unclassified", "living_street", "pedestrian") else 0)
            if w["tags"].get("bridge") == "yes" and kd == 3:
                kd = 4  # cầu vượt: dựng riêng, không trải xuống đất
            roads.append((wd, kd, q, w["tags"].get("name", ""), w["tags"]))
        i = j + 1
    if w["tags"].get("bridge") == "yes" and h == "motorway":
        continue
    stroke(road if h in KIND else minor, g, wd)
stroke(road, F, 2 * HALF + 1.2)
stroke(lane, F, 2 * HALF + 1.6)
water, green, field = new(), new(), new()
waters = []
greens = []
for e in load("khu"):
    t = e["tags"]
    lu = t.get("landuse")
    wt = t.get("natural") == "water"
    if wt and e["id"] == 1333114537:
        continue  # Kênh nối là phần có phủ mặt trên ảnh Esri, qua dưới đường ven hồ và đường gom.
    gr = t.get("leisure") in ("park", "garden", "pitch") or lu in ("grass", "forest", "recreation_ground", "cemetery", "flowerbed")
    fd = lu in ("farmland", "allotments", "plant_nursery")
    if not (wt or gr or fd):
        continue
    for r in ring(e):
        if len(r) < 4 or math.dist(r[0], r[-1]) > 1:
            continue
        if T.query(np.array(r))[0].min() > 260:
            continue
        ImageDraw.Draw(water if wt else green if gr else field).polygon(px(r), fill=1)
        c = np.array(r)
        if len(c) > 300:
            c = c[:: len(c) // 300 + 1]
        (waters if wt else greens).append((0 if wt else 1 if gr else 2, c))
for q in look.PONDS:
    waters.append((0, np.array(q + q[:1], float)))
    ImageDraw.Draw(water).polygon(px(q), fill=1)
road, lane, minor, water, green, field = [np.array(i, bool) for i in (road, lane, minor, water, green, field)]
at = lambda m, p: bool(m[int(np.clip(p[1] - Z0, 0, NZ - 1)), int(np.clip(p[0] - X0, 0, NX - 1))])

# Bảng ghi tay hai bên đường dùng số mét của lượt đi; lượt về chạy lại đúng những phố đó.
out_ = np.concatenate([np.arange(a_, b_) for a_, b_ in look.ONCE])
TO = cKDTree(F[out_])


def where(p):
    """điểm -> (mét thứ mấy của lượt đi, lệch ngang bao nhiêu mét; dương là bên phải)"""
    k = out_[TO.query(p)[1]]
    return int(k), float((np.asarray(p) - F[k]) @ Rt[k])


def spot(s, d):
    """d đo từ tim đường trên bản đồ, chưa kể phần dịch theo dải phân cách"""
    k = int(np.clip(round(s), 0, L))
    return F0[k] + Rt0[k] * d


def strip(s0, s1, d0, d1, step=6):
    """mảnh đất chạy dọc đường, giữa hai khoảng cách d0 và d1"""
    n = max(1, int(round((s1 - s0) / step)))
    s = [s0 + (s1 - s0) * i / n for i in range(n + 1)]
    return np.array([spot(v, d0) for v in s] + [spot(v, d1) for v in s[::-1]])


F0, Rt0 = F, Rt


# ---------- địa danh ----------
# Vị trí và hướng đo trên bản đồ và ảnh vệ tinh, đã trừ phần nhà cao bị nghiêng trên ảnh. Mục không có tên thì không báo khi chạy qua.
AXIS = -0.66  # trục đại lộ: nhà văn hóa, hồ tròn và tượng đài thẳng một hàng
MARK = [  # loại, tên, tâm, hướng mặt trước, chỗ chiếm: vòng tròn (x, z, bán kính) hoặc đa giác
    ("statue", "Tượng đài Lý Thái Tổ", (1079, -285), AXIS, [(1079, -285, 15)]),
    ("pool", "Trung tâm Văn hóa Kinh Bắc", (1342, -625), AXIS, [(1342, -625, 54), (1348, -565, 14), (1296, -606, 14)]),
    ("centre", "", (1344, -621), AXIS, [(1417, -710, 42), (1340, -724, 24), (1375, -735, 24), (1450, -665, 24), (1448, -625, 22)]),
    ("pavilion", "", (1254, -672), -0.685, [(1254, -672, 25)]),
    ("pavilion", "", (1417, -541), -0.664, [(1417, -541, 25)]),
    ("six", "Ngã 6", look.ISLANDS[0][:2], 0.786, [look.ISLANDS[0]]),
    ("vincom", "Vincom Plaza", (672, 400), 0, [[(617, 391), (679, 312), (720, 344), (672, 405), (709, 434), (691, 456), (656, 429), (620, 432)]]),
    ("vinpearl", "Khách sạn Vinpearl", (847, 503), -0.49, [(847, 503, 28)]),
    ("", "Trường Cao đẳng Sư phạm Bắc Ninh", xy(21.1744, 106.07308), 0, []),  # Trong ranh OSM 579345020
    ("drum", "Trung tâm Phoenix", (1520, -195), 0, [(1520, -195, 29), (1550, -150, 18), (1572, -160, 20)]),
    ("cu", "Tượng đài Nguyễn Văn Cừ", (511, 1505), -1.2, [(511, 1505, 30), (475, 1520, 26)]),
    ("clock", "Tháp đồng hồ", look.ISLANDS[1][:2], -2.612, [look.ISLANDS[1]]),
    ("wings", "Lầu Sao Khuê", look.ISLANDS[2][:2], -2.338, [look.ISLANDS[2]]),
    ("mast", "", look.ISLANDS[3][:2], 0, [look.ISLANDS[3]]),
    ("theatre", "Nhà hát Dân ca Quan họ", (-1450, -3512), 1.083, [(-1450, -3512, 48)]),
    ("water", "Thủy đình Đền Cùng", (-1644, -3424.7), 1.95, [(-1644, -3424.7, 6)]),
    ("gate", "Đền Cùng - Giếng Ngọc", (-1654.5, -3442), -2.306, [(-1654.5, -3442, 8)]),
    ("lake", "Hồ Văn Miếu", (365, 1852), 0, []),
    ("twin", "Hồ Đôi", (1157, -214), 0, []),
]
for point in look.VAN_MIEU_SHELTERS:
    x, z = xy(*point)
    MARK.append(("lakeShelter", "", (x, z), 0, [(x, z, 4.4)]))
bm = Image.new("L", (NX, NZ), 0)
bd = ImageDraw.Draw(bm)
marks = []
for i, n, p, yaw, room in MARK:
    dist, k = T.query(p)
    marks.append([i, n, round(float(p[0]), 1), round(float(p[1]), 1), yaw])
    print(n or i, "cách đường", round(dist), "m, km", round(k / 1000, 1))
    for a_ in room:
        if isinstance(a_, list):
            bd.polygon(px(a_), fill=1)
        else:
            x, z, r = a_
            bd.ellipse([x - X0 - r, z - Z0 - r, x - X0 + r, z - Z0 + r], fill=1)
# ---------- cầu bắc qua đường: cầu vượt quốc lộ 18 và hai cầu đường sắt ----------
spans = []
for wd, kd, q, nm, t in roads:
    if kd == 4:
        spans.append([0, round(wd * 10)] + [int(round(v * 10)) for p in np.array(resample(q, 12)[0]) if T.query(p)[0] < 240 for v in p])
for a_, b_ in look.RAILS:
    a_, b_ = spot(*a_), spot(*b_)
    spans.append([1, 55] + [int(round(v * 10)) for v in (*a_, *b_)])
    u = (b_ - a_) / np.linalg.norm(b_ - a_)
    bd.line(px([a_ - u * 75, a_]), fill=1, width=14)
    bd.line(px([b_, b_ + u * 75]), fill=1, width=14)


# ---------- nhà ----------
def mbr(g):
    h = g[ConvexHull(g).vertices]
    best = None
    for i in range(len(h)):
        e = h[(i + 1) % len(h)] - h[i]
        a_ = math.atan2(e[1], e[0])
        c, s = math.cos(a_), math.sin(a_)
        r = h @ np.array([[c, -s], [s, c]])
        lo, hi = r.min(0), r.max(0)
        A = np.prod(hi - lo)
        if best is None or A < best[0]:
            m = (lo + hi) / 2
            best = (A, np.array([m[0] * c - m[1] * s, m[0] * s + m[1] * c]), hi - lo, a_)
    return best


def corners(c, w, d, a_):
    u = np.array([math.cos(a_), math.sin(a_)])
    v = np.array([-u[1], u[0]])
    return np.array([c + u * w / 2 + v * d / 2, c - u * w / 2 + v * d / 2, c - u * w / 2 - v * d / 2, c + u * w / 2 - v * d / 2])


def window(q, x0=X0, z0=Z0):
    """ô chữ nhật quanh một hình và mặt nạ của hình trong ô đó"""
    lo = np.floor(q.min(0)).astype(int) - 1
    hi = np.ceil(q.max(0)).astype(int) + 2
    im = Image.new("L", tuple(int(v) for v in hi - lo), 0)
    ImageDraw.Draw(im).polygon([tuple(p - lo) for p in q], fill=1)
    return np.s_[lo[1] - z0 : hi[1] - z0, lo[0] - x0 : hi[0] - x0], np.array(im, bool)


def cover(m, q):
    box, k = window(q)
    if box[0].start < 0 or box[1].start < 0 or box[0].stop >= NZ or box[1].stop >= NX:
        return 1
    return (m[box] & k).sum() / max(1, k.sum())


def mark(m, q):
    box, k = window(q)
    m[box] |= k


tall = dict(np.load(args.data / "cao.npz")) if (args.data / "cao.npz").exists() else None  # dict để chỉ giải nén một lần
if tall is None:
    print("không có cao.npz: chiều cao nhà chỉ là đoán. Chạy tools/bacninh_sources.py để tải số đo từ ảnh vệ tinh")


def floors(t, g, area):
    """số tầng: ghi trên bản đồ thì theo bản đồ, không thì đo từ mô hình chiều cao chụp năm 2023"""
    lv = t.get("building:levels", "")
    if lv.isdigit():
        return min(40, int(lv))
    if tall is not None:
        q = np.c_[g, np.ones(len(g))] @ tall["to"].T
        box, k = window(q, 0, 0)
        if box[0].start > 0 and box[1].start > 0 and box[0].stop < tall["h"].shape[0] and box[1].stop < tall["h"].shape[1]:
            h = tall["h"][box][k]
            h = h[h < 65535] / 10  # đề-xi-mét, 65535 là chỗ không có nhà
            if len(h) > 8:
                # nhà nhỏ đứng sát nhà cao thì số đo bị lẫn, chân bé không thể cao mãi
                return int(np.clip(round(float(np.percentile(h, 75)) / 3.6), 1, min(40, max(4, round(0.7 * math.sqrt(area))))))
    if t.get("building") == "apartments":
        return 15
    return 1 if area < 30 else 2 if area > 1500 else int(rng.choice([1, 2, 3, 4, 5], p=[0.12, 0.25, 0.33, 0.2, 0.1]))


skin = dict(np.load(args.data / "mai.npz")) if (args.data / "mai.npz").exists() else None
if skin is None:
    print("không có mai.npz: màu mái chỉ là đoán. Chạy tools/bacninh_sources.py để lấy")


def votes(q, lean, h):
    """đếm nhóm màu trong hình; nóc nhà trên ảnh chụp xiên nằm lệch khỏi chân nhà một đoạn tỉ lệ với chiều cao"""
    c = q.mean(0)
    q = c + (q - c) * 0.8 + np.array(lean) * h
    x0, z0 = skin["at"].astype(int)
    lo, hi = q.min(0), q.max(0)
    if lo[0] < x0 + 2 or lo[1] < z0 + 2 or hi[0] > x0 + skin["kind"].shape[1] - 3 or hi[1] > z0 + skin["kind"].shape[0] - 3:
        return np.zeros(10, int)
    box, k = window(q, x0, z0)
    return np.bincount(skin["kind"][box][k], minlength=10)


def tilt(items):
    """ảnh ghép từ nhiều lần chụp nên mỗi khu nghiêng một kiểu: thử các độ nghiêng, lấy độ nghiêng làm mái thuần màu nhất"""
    best = {}
    for key in {k for k, _, _ in items}:
        mine = [(q, h) for k, q, h in items if k == key]
        score = {}
        for dz in np.arange(0, 0.71, 0.1):
            for dx in (-0.12, 0, 0.12):
                v = [votes(q, (dx, dz), h) for q, h in mine]
                score[(dx, float(dz))] = sum(a[1:8].max() - a[9] - a[0] for a in v) - 0.004 * abs(dx) * sum(a.sum() for a in v)
        best[key] = max(score, key=score.get)
    return best


zone = lambda c: (int(c[0] // 400), int(c[1] // 400))


def topping(q, lv):
    """màu mái: 0 là không rõ (bị cây hoặc bóng che)"""
    if skin is None:
        return 0
    c = q.mean(0)
    v = votes(q, LEAN.get(zone(c), (0, 0.35)), lv * 3.5)
    return int(v[1:8].argmax()) + 1 if v[1:8].sum() > 0.35 * max(1, v.sum()) else 0


def style(s, side, area, lv):
    for s0, s1, sd, k in look.STYLE:
        if s0 <= s < s1 and sd in (0, side):
            return look.TUBE if k == look.OFFICE and area < 110 else k
    return look.SHED if area > 700 and lv <= 2 else look.OFFICE if area > 320 else look.TUBE


def grown(k, lv):
    """nhà cao thì là chung cư hay khách sạn chứ không còn là nhà ống, trụ sở"""
    return k if k in (look.GLASS, look.STRIP, look.CLASSIC, look.MANSARD) or lv < 7 else look.FLATS if lv > 13 else look.HOTEL


def near_to(c, table, reach=10):
    """dòng trong bảng ghi tay ứng với tòa nhà có tâm c"""
    got = min(table, key=lambda t: math.dist(t[:2], c))
    return got if math.dist(got[:2], c) < reach else None


def front(c, w, d, a_, to):
    """cạnh nào nhìn ra cung đường: trả về góc, bề rộng và chiều sâu tính theo cạnh đó"""
    best = None
    for k in range(4):
        t = a_ + k * math.pi / 2
        n = np.array([-math.sin(t), math.cos(t)])
        sc = n @ to
        if best is None or sc > best[0]:
            best = (sc, t, (w, d) if k % 2 == 0 else (d, w))
    return best[1:]


found = [(np.array([xy(p["lat"], p["lon"]) for p in e["geometry"]])[:-1], e["tags"]) for e in load("nha")]
more = args.data / "nhamo.json"
if more.exists():  # dấu chân nhà nhận từ ảnh vệ tinh, chỉ gồm những nhà OpenStreetMap chưa có
    found += [(np.array([xy(la, lo) for lo, la in q])[:-1], {}) for q in json.loads(more.read_text(encoding="utf-8"))]
else:
    print("không có nhamo.json: thiếu các nhà chưa vẽ trên OpenStreetMap. Chạy tools/bacninh_sources.py để tải")
placed = np.array(bm, bool)
built = placed.copy()
houses = []  # x, z, rộng, sâu, góc, tầng, có cửa hàng, kiểu, màu tường, màu mái
blocks = []  # nhà có hình phức tạp: tầng, kiểu, màu tường, màu mái, hình
for x, z, w, dp, g, lv, k, wall, top in look.ADD:
    mark(placed, corners(np.array([x, z]), w, dp, math.radians(g)))
    houses.append((x, z, w, dp, math.radians(g), lv, 0, k, wall, top))
if skin is not None:
    LEAN = []
    for g, tag in found:
        if len(g) > 3 and T.query(g.mean(0))[0] < 70:
            x, z = g[:, 0], g[:, 1]
            ar = abs(np.dot(x, np.roll(z, -1)) - np.dot(z, np.roll(x, -1))) / 2
            lv = floors(tag, g, ar) if ar > 50 else 0
            if 2 <= lv <= 9:
                LEAN.append((zone(g.mean(0)), g, lv * 3.5))
    LEAN = tilt(LEAN)
    print("độ nghiêng của ảnh", sorted(collections.Counter(LEAN.values()).items(), key=lambda q: -q[1])[:6])
centres = []
stat = collections.Counter()
for g, tag in found:
    if len(g) < 3:
        continue
    c0 = g.mean(0)
    if T.query(c0)[0] > 230:
        continue
    x, z = g[:, 0], g[:, 1]
    ar = abs(np.dot(x, np.roll(z, -1)) - np.dot(z, np.roll(x, -1))) / 2
    if ar < 14:
        continue
    A, c, wd, a_ = mbr(g)
    if near_to(c0, look.SKIP) or near_to(c, look.SKIP):
        stat["không phải một tòa nhà, bỏ"] += 1
        continue
    edge_ = np.concatenate([g, (g + np.roll(g, -1, 0)) / 2])
    near = float(T.query(edge_)[0].min())
    mark(built, g)
    centres.append(c0)
    lv = floors(tag, g, ar)
    fix = near_to(c0, look.FIX) or near_to(c, look.FIX)
    lv = fix[2] if fix and fix[2] else lv
    if near > (40 if lv < 9 else 135):
        stat["xa quá, bỏ"] += 1
        continue
    if ar < 26 and lv < 3:
        stat["lều nhỏ, bỏ"] += 1
        continue
    isrect = ar / A > 0.8 or ar < 200
    shape = corners(c, *wd, a_) if isrect else g
    s, d = where(c)
    side = 1 if d > 0 else -1
    n = F[T.query(c)[1]] - c
    n /= max(1e-6, np.linalg.norm(n))
    for st in np.arange(0, 4.1, 0.5):  # lệch nhau vài mét giữa hai nguồn thì nhích nhà ra khỏi lòng đường
        q = shape - n * st
        if cover(lane, q) == 0 and cover(road, q) < 0.12 and cover(placed, q) < 0.3:
            break
    else:
        stat["vướng đường, bỏ"] += 1
        continue
    stat["phải nhích"] += st > 0
    shape = q
    c = c - n * st
    mark(placed, shape)
    k, wall, top = fix[3:] if fix else (grown(style(s, side, ar, lv), lv), 0, topping(shape, lv))
    stat["rõ màu mái"] += top > 0
    if not isrect:
        blocks.append((lv, k, wall, top, shape))
        continue
    a_, (w, dp) = front(c, wd[0], wd[1], a_, n)
    v = np.array([-math.sin(a_), math.cos(a_)])
    gap = next((r for r in range(0, 14) if at(road, c + v * (dp / 2 + r)) or at(lane, c + v * (dp / 2 + r))), 99)
    shop = 1 if gap < 12 and k == look.TUBE and lv < 7 else 0
    if shop and w > 8:  # ảnh vệ tinh hay gộp cả dãy nhà ống vào một hình
        m = int(round(w / 4.8))
        u = np.array([math.cos(a_), math.sin(a_)])
        for i in range(m):
            p = c + u * w * ((i + 0.5) / m - 0.5)
            q = corners(p, w / m, dp, a_)
            n_ = min(7, floors({}, q, w * dp)) if tall is not None else lv
            houses.append((*p, w / m, dp, a_, n_, 1, k, wall, topping(q, n_)))
    else:
        houses.append((*c, w, dp, a_, lv, shop, k, wall, top))
print("nhà theo bản đồ", len(houses), "khối phức tạp", len(blocks), dict(stat))
real = len(houses)
C = cKDTree(np.array(centres))


# ---------- mép đường hai bên ----------
def edge(i, side):
    for t in np.arange(HALF + 0.2, 40, 0.5):
        if not at(road, F[i] + Rt[i] * side * t):
            return t
    return 99


E_ = np.array([[edge(i, s) for i in range(0, L + 1, 2)] for s in (1, -1)])
dens = np.array([len(q) for q in C.query_ball_point(F[::20], 130)])
dens = np.interp(np.arange(L + 1), np.arange(0, L + 1, 20)[: len(dens)], dens)
# ---------- mặt phố kín nhà mà không nguồn nào vẽ ----------
lead = collections.defaultdict(list)  # mặt tiền nhà thật cách làn chạy bao nhiêu
for h in houses:
    if h[6]:
        s, d = where(h[:2])
        lead[(1 if d > 0 else -1, s // 60)].append(abs(d) - h[3] / 2)
for s0, s1, side in look.PACKED:
    i = float(s0)
    while i < s1:
        w = random.uniform(4.1, 5.6)
        dp = random.uniform(11, 16)
        got = [v for o in (-1, 0, 1) for v in lead[(side, int(i) // 60 + o)] if v < 26]
        t = max(E_[0 if side > 0 else 1][int(i) // 2] + 2.5, float(np.median(got)) if len(got) > 2 else E_[0 if side > 0 else 1][int(i) // 2] + 4)
        k = int(i + w / 2)
        c = spot(k, side * (t + dp / 2))
        a_ = math.atan2(D[k][1], D[k][0]) + (math.pi if side > 0 else 0)
        q = corners(c, w, dp, a_)
        if t < 24 and not any(cover(m, q) > v for m, v in ((lane, 0), (road, 0.03), (minor, 0.04), (placed, 0.04), (water, 0))):
            mark(placed, q)
            mark(built, q)
            houses.append((*c, w, dp, a_, int(rng.choice([1, 2, 3, 4, 5], p=[0.14, 0.26, 0.32, 0.2, 0.08])), 1, look.TUBE, 0, 0))
            i += w
        else:
            i += 1.5
for s_, d, w, dp, lv, k in look.EXTRA:
    c = spot(s_, d)
    a_ = math.atan2(D[s_][1], D[s_][0]) + (math.pi if d > 0 else 0)
    if cover(placed, corners(c, w, dp, a_)) < 0.2:
        mark(placed, corners(c, w, dp, a_))
        houses.append((*c, w, dp, a_, lv, 0, k, 0, topping(corners(c, w, dp, a_), lv)))
print("nhà tự xếp cho kín phố", len(houses) - real)

# ---------- chỗ gắn biển quảng cáo trên nhà bên đường ----------
# Lấy những nhà có kinh doanh (khách sạn, cửa hàng, cao ốc) trên bản đồ. Chỉ giữ vị trí, không ghi tên quán; cơ quan, trường, viện, đền chùa thì chừa ra.
PUBLIC = ("UBND", "Ủy ban", "Đảng ủy", "Sở ", "Chi ", "Chi Cục", "Thành đoàn", "Trụ sở", "Trung tâm", "Trung Tâm", "Bệnh viện", "Phòng khám", "Đền", "Đình", "Chùa", "Lăng", "Chung cư", "Trường", "Chợ")
boards = []
seen_ = set()
taken = set()
box_ = [(h[0], h[1], h[2], h[3], h[4], h[5]) for h in houses if h[2] * h[3] > 90]
for lv, k, _, _, q in blocks:
    A, c, wd, a_ = mbr(q)
    n = F[T.query(c)[1]] - c
    a_, (w, dp) = front(c, wd[0], wd[1], a_, n / max(1e-6, np.linalg.norm(n)))
    box_.append((*c, w, dp, a_, lv))
CB = cKDTree(np.array([b[:2] for b in box_]))
for e in load("khu") + load("nha"):
    t = e["tags"]
    n = t.get("name:vi") or t.get("name", "")
    n = " ".join("".join(ch if ch < "\u0250" or "\u1e00" <= ch <= "\u1eff" else " " for ch in n).split()).strip("()- ")
    if (
        len(n) < 4
        or len(n) > 44
        or not (t.get("building") or t.get("tourism") or t.get("amenity") or t.get("shop"))
        or t.get("amenity") in ("clock", "parking", "place_of_worship", "hospital", "clinic", "school", "townhall")
        or n.startswith(PUBLIC)
    ):
        continue
    g = ring(e)
    p = np.array(g[0]).mean(0) if g else np.array(xy(e["lat"], e["lon"])) if "lat" in e else None
    if p is None or T.query(p)[0] > 75:
        continue
    d, k = CB.query(p)
    if d > 16 or k in taken or n in seen_:
        continue
    taken.add(k)
    seen_.add(n)
    x, z, w, dp, a_, lv = box_[k]
    v = np.array([-math.sin(a_), math.cos(a_)])
    boards.append((*(np.array([x, z]) + v * (dp / 2 + 0.25)), a_, w, lv))
print("chỗ gắn biển quảng cáo", len(boards))

# ---------- kéo hai lượt đường lại sát dải phân cách ----------
# Bản đồ mở vẽ hai chiều đường cách nhau 11 tới 26 m, trong khi dải cây ngoài đời chỉ rộng vài mét. Nhà cửa đã đặt xong theo bản đồ;
# giờ dịch ngang làn chạy và mặt đường cho vừa đúng bề rộng dải, số mét dọc đường giữ nguyên.
RIM = HALF + 0.35 + 0.3  # tim làn chạy -> hàng rào -> bó vỉa
F0, Rt0 = F.copy(), Rt.copy()


def across(k, f=F0, reach=34):
    """điểm của lượt ngược chiều nằm ngang chỗ k"""
    c = [j for j in T0.query_ball_point(F0[k], reach) if D0[j] @ D0[k] < -0.8 and abs((F0[j] - F0[k]) @ D0[k]) < 2]
    return min(c, key=lambda j: np.linalg.norm(F0[j] - F0[k])) if c else None


T0, D0 = T, D
pairs = []  # (vị trí cũ, hướng chạy, dịch bao nhiêu)
runs = []  # các dải cách nhau vài chục mét (chỗ mở cho xe quay đầu) tính liền một mạch
for m in sorted((m for m in look.MEDIANS if m[2] != look.DAO and m[3] != look.LE_PHAI), key=lambda m: m[0]):
    if runs and m[0] - runs[-1][-1][1] < 90 and across((m[0] + runs[-1][-1][1]) // 2) is not None:
        runs[-1].append(m)
    else:
        runs.append([m])
for run in runs:
    a_, b_ = run[0][0], run[-1][1]
    known = {}
    for k in range(a_, b_ + 1, 2):
        j = across(k)
        if j is None:
            continue
        m = min(run, key=lambda m: max(m[0] - k, k - m[1], 0))
        g = float(np.linalg.norm(F0[j] - F0[k]))
        S = 2 * RIM + look.WIDTH[m[2]]
        c = m[3] if m[3] is not None else -g / 2
        ease = np.clip(min(k - a_, b_ - k) / 45, 0, 1)
        ease = ease * ease * (3 - 2 * ease)
        for i, v, w in ((k, D0[k], (c + S / 2) * ease), (j, D0[j], -(g + c - S / 2) * ease)):
            pairs.append((*F0[i], *v, *(Rt0[k] * w if i == k else -Rt0[k] * w)))
pairs = np.array(pairs)
near = cKDTree(pairs[:, :2])


def shift(p, v, r=3.0):
    """chỗ p đang đi theo hướng v thì phải dịch bao nhiêu"""
    c = [i for i in near.query_ball_point(p, r) if pairs[i, 2:4] @ v > 0.8]
    if not c:
        return np.zeros(2)
    w = 1 / (0.3 + np.linalg.norm(pairs[c, :2] - p, axis=1))
    return (pairs[c, 4:] * w[:, None]).sum(0) / w.sum()


F = F0 + gaussian_filter1d(np.array([shift(F0[i], D0[i]) for i in range(L + 1)]), 9, axis=0)
D = np.gradient(F, axis=0)
D /= np.linalg.norm(D, axis=1)[:, None]
Rt = np.c_[-D[:, 1], D[:, 0]]
T = cKDTree(F)
print("dịch nhiều nhất", round(float(np.linalg.norm(F - F0, axis=1).max()), 1), "R nhỏ nhất", round(1 / kappa(F).max(), 1), "dài thật", round(float(np.linalg.norm(np.diff(F, axis=0), axis=1).sum())))
more = new()
for n, (wd, kd, q, nm, t) in enumerate(roads):  # mặt đường của bản đồ đi theo
    if kd != 2 or near.query(np.array(resample(q, 6)[0]))[0].min() > 3:
        continue
    q = np.array(resample(q, 6)[0])
    v = np.gradient(q, axis=0)
    v /= np.maximum(1e-6, np.linalg.norm(v, axis=1))[:, None]
    mv = np.array([max((shift(p, u), shift(p, -u)), key=np.linalg.norm) for p, u in zip(q, v)])
    q = q + gaussian_filter1d(mv, 1.5, axis=0, mode="nearest")
    roads[n] = (wd, kd, q, nm, t)
    stroke(more, q, wd)


def opposite(k):
    """như across nhưng trên đường đã dịch: khoảng cách sang làn ngược chiều"""
    c = [j for j in T.query_ball_point(F[k], 34) if D[j] @ D[k] < -0.8 and abs((F[j] - F[k]) @ D[k]) < 2]
    return min((abs(float((F[j] - F[k]) @ Rt[k])) for j in c), default=None)


medians = []  # [cỡ, đường tim]; đảo cây là đa giác
medians.append((look.DAO, [xy(*point) for point in look.HUYEN_QUANG_BINH_THAN_ISLAND]))
fill = []  # nhựa đường giữa hai lượt: [nửa bề rộng, đường tim]
beds = []  # chỗ trồng cây trên dải
for s0, s1, size, c, kind, gap in look.MEDIANS:
    if size == look.DAO:
        g = [(k, opposite(k)) for k in range(s0, s1 + 1, 4)]
        g = [(k, -RIM - 0.4, -min(v - RIM - 0.4 if v else 14, 24)) for k, v in g]
        medians.append((size, np.array([F[k] + Rt[k] * a for k, a, _ in g] + [F[k] + Rt[k] * b for k, _, b in g[::-1]])))
        beds += [(F[k] + Rt[k] * d, kind) for k, a, b in g[1:-1] for d in np.arange(a - 2.5, b + 2, -gap) if k % 8 == g[0][0] % 8]
        continue
    line = []
    for k in range(s0, s1 + 1, 3):
        g = opposite(k)
        if c == look.LE_PHAI:
            line.append(F[k] + Rt[k] * (RIM + 0.3 + look.WIDTH[size] / 2))
        elif g and g - 2 * RIM > look.WIDTH[size] - 0.3:
            line.append(F[k] - Rt[k] * g / 2)
    if len(line) < 5:
        print("bỏ dải", s0, s1)
        continue
    medians.append((size, np.array(line)))
    if kind is not None:
        q = np.array(resample(line, 1)[0])
        beds += [(q[i], kind) for i in np.arange(3, len(q) - 2, gap).astype(int)]
for run in runs:
    a_, b_ = run[0][0], run[-1][1]
    for u in range(a_, b_, 120):
        g = [(k, opposite(k)) for k in range(u, min(u + 120, b_) + 1, 4)]
        g = [(k, v) for k, v in g if v]
        if len(g) > 1:
            line = np.array([F[k] - Rt[k] * v / 2 for k, v in g])
            fill.append((max(v for _, v in g) / 2, line))
            stroke(more, line, 2 * fill[-1][0])
covered = cKDTree(np.array([p for _, q in fill for p in resample(q, 2)[0]]))
run = []
for k in range(0, L + 1, 4):  # ngã tư giữa hai lượt đường: không có dải nhưng vẫn là mặt nhựa
    g = opposite(k)
    p = F[k] - Rt[k] * g / 2 if g else None
    if g and 11.4 < g < 24 and covered.query(p)[0] > 2 and "Vua Bà" not in [n for s, n in streets if s <= k][-1:]:
        run.append((g, p))
        continue
    if len(run) > 2:
        fill.append((max(v for v, _ in run) / 2, np.array([q for _, q in run])))
        stroke(more, fill[-1][1], 2 * fill[-1][0])
        covered = cKDTree(np.array([p for _, q in fill for p in resample(q, 2)[0]]))
    run = []
stroke(more, F, 2 * HALF + 1.2)
lane = new()
stroke(lane, F, 2 * HALF + 1.6)
road |= np.array(more, bool)
lane = np.array(lane, bool)
touch = lambda f, r: {k for k in range(0, L, 5) if any(at(placed, f[k] + r[k] * d) for d in (-HALF, 0, HALF))}
print("dải phân cách", len(medians), "dịch xong thì vướng nhà ở", sorted(touch(F, Rt) - touch(F0, Rt0)))
E_ = np.array([[edge(i, s) for i in range(0, L + 1, 2)] for s in (1, -1)])
lone = []  # đường đôi mà chưa có dải: ghi thêm vào look.MEDIANS
for k in range(0, L, 20):
    g = opposite(k)
    if g and 13.5 < g < 30 and near.query(F0[k])[0] > 40:
        if lone and k - lone[-1][1] < 100:
            lone[-1][1:] = [k, max(g, lone[-1][2])]
        else:
            lone.append([k, k, g])
print("hai lượt xa nhau mà chưa có dải", [(a_, b_, round(g)) for a_, b_, g in lone])

# ---------- cây, đèn, xe, biển phố ----------
trees = []
lamps = []
cars = []
used = np.zeros((NZ, NX), bool)


def free(p, r, m=(road, minor, placed, water)):
    a_, b_ = int(p[0] - X0), int(p[1] - Z0)
    r = int(r)
    s = np.s_[b_ - r : b_ + r + 1, a_ - r : a_ + r + 1]
    return not used[s].any() and not any(x[b_, a_] for x in m)


def use(p, r):
    a_, b_ = int(p[0] - X0), int(p[1] - Z0)
    used[b_ - r : b_ + r + 1, a_ - r : a_ + r + 1] = 1


signs = []
zebra = []
crosswalks, junctions = [], []
for crossings in (look.VAN_MIEU_CROSSWALKS, look.HO_DOI_CROSSWALKS, look.LE_VAN_THINH_CROSSWALKS,
                  look.BINH_THAN_CROSSWALKS, look.NGUYEN_QUYEN_CROSSWALKS, look.VAN_MIEU_APPROACH_CROSSWALKS,
                  look.FRIENDSHIP_CROSSWALKS, look.HUYEN_QUANG_CROSSWALKS, look.VAN_MIEU_NGUYEN_TRAI_CROSSWALKS):
    lines = [[xy(*end) for end in crossing] for crossing in crossings]
    centre = np.mean(lines, axis=(0, 1))
    opening = max(np.linalg.norm(point - centre) for line in lines for point in line) + 1
    crosswalks.extend(lines)
    junctions.append((centre, opening))
isolated_crossings = []
for crossing in [*look.NGA_SAU_CROSSWALKS, look.HUYEN_QUANG_HOSPITAL_CROSSING, *look.HUYEN_QUANG_BRANCH_CROSSWALKS]:
    a, b = (np.array(xy(*end)) for end in crossing)
    centre = (a + b) / 2
    crosswalks.append([a, b])
    junctions.append((centre, np.linalg.norm(b - a) / 2 + 1))
    isolated_crossings.append(centre)
# Các miệng nhánh này cần khoảng hở, ảnh chưa đủ để đặt vạch ngang đường chính.
junctions.extend((np.array(xy(lat, lon)), radius) for lat, lon, radius in
                 look.LY_THAI_TONG_OPENINGS + look.NGUYEN_DANG_DAO_OPENINGS + look.DAI_TRANG_OPENINGS
                 + look.VAN_MIEU_SOUTH_OPENINGS + look.VAN_MIEU_NORTH_OPENINGS + look.HUYEN_QUANG_BRANCH_OPENINGS
                 + [look.PHAM_NGOC_THACH_OPENING, look.VAN_MIEU_WEST_CORNER_OPENING])
seen = set()
for wd, kd, q, nm, t in roads:
    if kd < 1 or kd > 2 or not nm or nm.startswith(("Ng", "Hẻm")):
        continue
    q = np.array(resample(q, 4)[0]) if len(q) > 1 else q
    dd, kk = T.query(q)
    j = int(dd.argmin())
    if dd[j] > 7:
        continue
    k = int(kk[j])
    d2 = q[min(len(q) - 1, j + 1)] - q[max(0, j - 1)]
    d2 = d2 / max(1e-6, np.linalg.norm(d2))
    if abs(d2 @ D[k]) > 0.75:
        continue
    key = (nm, int(F[k][0] // 60), int(F[k][1] // 60))
    if key in seen:
        continue
    seen.add(key)
    if all(np.linalg.norm(F[k] - centre) > 18 for centre, _opening in junctions) and all(
        np.linalg.norm(F[k] - centre) > 27 for centre in isolated_crossings
    ):
        zebra.append(k)
    for off in (-1, 1):
        i = int(np.clip(k + off * (wd / 2 + 4), 0, L))
        p = F[i] + Rt[i] * (E_[0][i // 2] + 0.9)
        if E_[0][i // 2] < 34 and free(p, 1):
            signs.append((p[0], p[1], math.atan2(-D[i][0], -D[i][1]), nm))
            use(p, 1)
            break
# đèn giao thông: đứng bên phải, trước ngã tư
lights = []
for e in load("den"):
    dist, k = T.query(xy(e["lat"], e["lon"]))
    for i in [k] + [j for j in T.query_ball_point(F[k], 9) if abs(j - k) > 200]:
        i = max(4, i - 9)
        if dist > 26 or E_[0][i // 2] > 34 or any(abs(i - j) < 45 for _, _, _, j in lights):
            continue
        p = F[i] + Rt[i] * (E_[0][i // 2] + 0.7)
        if T.query(p)[0] > HALF + 0.6 and not at(placed, p):
            lights.append((p[0], p[1], math.atan2(-D[i][0], -D[i][1]), i))
            use(p, 1)
# cột điện
poles = []
for s0, s1, d in look.POLES:
    run = []
    for s in np.arange(s0, s1, 34):
        p = next((q for q in (spot(s + o, d + math.copysign(e, d)) for e in (0, 0.6, 1.2, 1.8) for o in (0, 5, -5)) if free(q, 1) and not at(lane, q)), None)
        if p is None:
            if len(run) > 1:
                poles.append(run)
            run = []
            continue
        use(p, 1)
        run.append(p)
    if len(run) > 1:
        poles.append(run)


def verge(p, out):
    """mép đường ở đây chỉ là khe giữa hai mặt đường, không phải vỉa hè"""
    return any(at(road, p + out * t) for t in (3, 6, 9))


def plant(p, kind, out=None, gap=1, median=False):
    """trồng một cây; vướng lòng đường thì lùi dần ra ngoài"""
    for e in np.arange(0, 4.1, 0.5) if out is not None else (0,):
        q = p if out is None else p + out * e
        if T.query(q)[0] < HALF + 0.9:
            continue
        if free(q, gap, (placed, water) if median else (road, minor, placed, water)):
            trees.append((q[0], q[1], kind))
            use(q, 1)
            return


for p, kind in beds:
    plant(p, kind, None, 1, True)
for s0, s1, d, kind, gap in look.ROWS:
    for s in np.arange(s0, s1, gap):
        v = s + random.uniform(-0.5, 0.5)
        plant(spot(v, d + random.uniform(-0.25, 0.25)), kind, Rt[int(min(v, L))] * math.copysign(1, d))
for s0, s1, d0, d1, kind, gap in look.GROVES:
    for s in np.arange(s0, s1, gap):
        for d in np.arange(d0, d1, gap):
            plant(spot(s + random.uniform(0, gap), d + random.uniform(0, min(gap, d1 - d0))), kind, None, 1)
lit = np.zeros((NZ // 14 + 2, NX // 14 + 2), bool)
for si, side in enumerate((1, -1)):
    for i in range(10, L, 2):
        t = E_[si][i // 2]
        if t > 34:
            continue
        out = Rt[i] * side
        p = F[i] + out * (t + 0.8)
        if verge(p, out):
            continue
        if i % 34 == 10 and not at(placed, p) and not at(minor, p) and T.query(p)[0] > HALF + 0.6 and not lit[int(p[1] - Z0) // 14, int(p[0] - X0) // 14]:
            lamps.append((p[0], p[1], math.atan2(-out[0], -out[1])))
            a_, b_ = int(p[0] - X0) // 14, int(p[1] - Z0) // 14
            lit[b_ - 1 : b_ + 2, a_ - 1 : a_ + 2] = 1  # lượt về đi lại chỗ này thì không dựng thêm cột nữa
    for i in range(4, L, 2):
        t = E_[si][i // 2]
        if t < 34 and dens[i] > 16 and i % 6 == 2 and random.random() < 0.09:
            p = F[i] + Rt[i] * side * (t + 2.6)
            if not verge(p, Rt[i] * side) and free(p, 3) and cover(placed, corners(p, 2.2, 5, math.atan2(-D[i][0], D[i][1]))) == 0:
                cars.append((p[0], p[1], math.atan2(D[i][0], D[i][1]) + random.choice((0, math.pi))))
                use(p, 3)
dd, _ = cKDTree(np.array(lamps)[:, :2]).query(np.array(lamps)[:, :2], k=2)
print(
    "cây",
    len(trees),
    "đèn",
    len(lamps),
    "gần nhau nhất",
    round(float(dd[:, 1].min()), 1),
    "xe",
    len(cars),
    "biển phố",
    len(signs),
    "ngã rẽ",
    len(zebra),
    "đèn giao thông",
    len(lights),
    "cột điện",
    sum(map(len, poles)),
)

# ---------- đất hai bên, dải phân cách, tường rào ----------
land = []
for i, (s0, s1, d0, d1, kind) in enumerate(look.LAND):
    if kind == look.LAWN and any(k == look.PAVE and a_ < s1 and s0 < b_ and d0 < e1 and e0 < d1 for a_, b_, e0, e1, k in look.LAND[:i]):
        kind = 10  # bãi cỏ nằm giữa sân lát gạch
    land.append((kind, strip(s0, s1, d0, d1)))
for pad in [*look.VAN_MIEU_SOUTH_PAVING, look.VAN_MIEU_PLAZA, *look.LY_THAI_TONG_PAVING, *look.NGUYEN_DANG_DAO_PAVING, *look.FRIENDSHIP_PLAZAS]:
    land.append((look.PAVE, [xy(*point) for point in pad]))
land.append((look.FIELD, [xy(*point) for point in look.VAN_MIEU_SOUTH_GARDEN]))
walls = []
for s0, s1, d, kind in look.WALLS:
    run = []
    for j, s in enumerate(np.arange(s0, s1 + 0.1, 3)):
        p = spot(s, d)
        if j % 19 in (9, 10) or at(road, p) or at(minor, p) or at(placed, p):  # chừa cổng và ngõ
            if len(run) > 1:
                walls.append((kind, run))
            run = []
        else:
            run.append(p)
    if len(run) > 1:
        walls.append((kind, run))
walls.append((7, [xy(*point) for point in look.VAN_MIEU_PLAZA_RAIL]))
def in_outline(point, outline):
    x, z = point[:2]
    inside = False
    for i, (ax, az) in enumerate(outline):
        bx, bz = outline[i - 1]
        if (az > z) != (bz > z) and x < (bx - ax) * (z - az) / (bz - az) + ax:
            inside = not inside
    return inside


field_outline = [xy(*point) for point in look.HUYEN_QUANG_FIELD]
trees = [tree for tree in trees if not in_outline(tree, field_outline)]
for lat, lon, kind in (look.VAN_MIEU_PARK_TREES + look.VAN_MIEU_SOUTH_CORNER_TREES
                       + look.FRIENDSHIP_TREES + look.HUYEN_QUANG_EDGE_TREES):
    x, z = xy(lat, lon)
    trees.append((x, z, kind))
# ---------- rào hai bên, làn ngược chiều ----------
fence = []
seenf = {}
for side in (1, -1):
    o = []
    for i in range(0, L + 1, 2):
        p = F[i] + Rt[i] * side * (HALF + 0.35)
        # Chừa các lối qua đường và miệng phố nhánh đã đối chiếu.
        if any(np.linalg.norm(p - centre) < opening for centre, opening in junctions):
            o.append("0")
            continue
        hit = T.query_ball_point(p, HALF + 0.15)
        ok = not any(abs(k - i) > 26 for k in hit)
        if ok:
            c = (round(p[0]), round(p[1]))
            ok = not any(math.dist(p, q) < 0.9 and abs(j - i) > 60 for dx in (-1, 0, 1) for dz in (-1, 0, 1) for q, j in seenf.get((c[0] + dx, c[1] + dz), ()))
        if ok:
            seenf.setdefault(c, []).append((p, i))
        o.append("1" if ok else "0")
    fence.append("".join(o))
opp = []
for i in range(0, L + 1, 20):
    c = [k for k in T.query_ball_point(F[i], 34) if D[k] @ D[i] < -0.8]
    opp.append(min(c, key=lambda k: np.linalg.norm(F[k] - F[i])) if c else -1)
print("rào", [round(f.count("1") / len(f), 2) for f in fence], "đoạn hai chiều", round(sum(o >= 0 for o in opp) / len(opp), 2))
# ---------- nền đất ----------
ST = 40
gx, gz = NX // ST, NZ // ST
ground = ""
for b in range(gz):
    for a_ in range(gx):
        s = np.s_[b * ST : (b + 1) * ST, a_ * ST : (a_ + 1) * ST]
        u = built[s].mean() + 0.5 * road[s].mean() + 0.6 * minor[s].mean()
        ground += str(min(9, int(u * 22)))
r1 = lambda v: int(round(float(v) * 10))


def pack(q, tol=0.6):
    q = [tuple(p) for p in q]
    keep = [q[0]]
    for i in range(1, len(q) - 1):
        a_, b_, c = np.array(keep[-1]), np.array(q[i]), np.array(q[i + 1])
        d = c - a_
        l = np.linalg.norm(d)
        if l < 1e-6 or abs(d[0] * (b_ - a_)[1] - d[1] * (b_ - a_)[0]) / l > tol or np.linalg.norm(b_ - a_) > 150:
            keep.append(q[i])
    keep.append(q[-1])
    o = [r1(keep[0][0]), r1(keep[0][1])]
    px_, pz_ = o
    for x, z in keep[1:]:
        x, z = r1(x), r1(z)
        o += [x - px_, z - pz_]
        px_, pz_ = x, z
    return o


fl = []
px_ = pz_ = 0
for i in list(range(0, L, 3)) + [L]:
    x, z = r1(F[i][0]), r1(F[i][1])
    fl += [x - px_, z - pz_]
    px_, pz_ = x, z
deg = lambda v: int(round(math.degrees(v))) % 360
out = dict(
    source="© OpenStreetMap contributors, Overture Maps Foundation, Google Open Buildings; ODbL 1.0",
    length=L,
    route=fl,
    streets=streets,
    fence=fence,
    opp=opp,
    edges=["".join(chr(48 + min(75, int(round(v * 2)))) for v in E_[k][::2]) for k in (0, 1)],
    roads=[[r1(wd), kd] + pack(q) for wd, kd, q, nm, t in roads],
    houses=[v for h in houses for v in (r1(h[0]), r1(h[1]), r1(h[2]), r1(h[3]), deg(h[4]), int(h[5]), *h[6:])],
    blocks=[[lv, k, wall, top] + pack(q) for lv, k, wall, top, q in blocks] + [
        [lv, look.OFFICE, 1, 1] + pack([xy(*point) for point in outline])
        for lv, outline in [*look.HUYEN_QUANG_HOSPITAL, (2, look.HUYEN_QUANG_TILE_BLOCK)]
    ],
    boards=[[r1(b[0]), r1(b[1]), deg(b[2]), r1(b[3]), int(b[4])] for b in boards],
    land=[[k] + pack(q) for k, q in land],
    medians=[[k] + pack(q, 0.08) for k, q in medians],
    fill=[[r1(w)] + pack(q, 0.2) for w, q in fill],
    walls=[[k] + pack(q, 0.2) for k, q in walls],
    walkways=[
        [round(width * 10)] + pack([xy(*point) for point in path])
        for width, path in look.VAN_MIEU_SOUTH_WALKS + look.VAN_MIEU_NORTH_WALKS + look.HO_DOI_WALKS + look.NGA_SAU_WALKS
        + look.FRIENDSHIP_WALKS + look.HUYEN_QUANG_BRANCH_WALKS + look.PHAM_NGOC_THACH_WALKS
        + look.HUYEN_QUANG_BINH_THAN_WALKS + look.FRIENDSHIP_NGUYEN_QUYEN_WALKS
        + look.VAN_MIEU_NGUYEN_TRAI_WALKS + [look.VAN_MIEU_WEST_CORNER_WALK] + look.VAN_MIEU_CURVE_TRAILS
        + look.VAN_MIEU_SHELTER_WALKS
    ],
    poles=[pack(q, 0) for q in poles],
    lights=[v for t in lights for v in (r1(t[0]), r1(t[1]), deg(t[2]))],
    spans=spans,
    water=[pack(q) for _k, q in waters],
    green=[[k] + pack(q, 1.2) for k, q in greens],
    ground=dict(x=X0, z=Z0, step=ST, nx=gx, nz=gz, data=ground),
    trees=[v for t in trees for v in (r1(t[0]), r1(t[1]), t[2])],
    lamps=[v for t in lamps for v in (r1(t[0]), r1(t[1]), deg(t[2]))],
    cars=[v for t in cars for v in (r1(t[0]), r1(t[1]), deg(t[2]))],
    signs=[[r1(s[0]), r1(s[1]), deg(s[2]), s[3].replace("Đường ", "")] for s in signs],
    zebra=sorted(zebra),
    crosswalks=[pack(line) for line in crosswalks],
    marks=marks + [["", n, *(round(float(v), 1) for v in spot(k, d)), 0] for n, k, d in look.SPOTS]
    + [["", "Công viên Hữu nghị Quốc tế", *(round(v, 1) for v in xy(*look.FRIENDSHIP_MARK)), 0, 90],
       ["", "Bệnh viện Sản – Nhi Bắc Ninh số 2", *(round(v, 1) for v in xy(*look.HUYEN_QUANG_HOSPITAL_MARK)), 0, 95]],
)
add_ly_thai_to(out, pack)
for outline in (look.HUYEN_QUANG_JUNCTION, look.VAN_MIEU_WEST_CORNER_ROAD, look.VAN_MIEU_SOUTH_JUNCTION):
    out["carriageways"].append(pack([xy(*point) for point in outline]))
text = json.dumps(out, ensure_ascii=False, separators=(",", ":"))
args.out.write_text(text, encoding="utf-8", newline="\n")
print(args.out, len(text.encode()) // 1024, "KB, nén gzip", len(gzip.compress(text.encode())) // 1024, "KB")
if args.preview:
    im = np.full((NZ, NX, 3), (196, 190, 176), np.uint8)
    for m, c in (
        (green, (150, 185, 120)),
        (field, (200, 205, 130)),
        (water, (110, 160, 200)),
        (minor, (150, 150, 150)),
        (road, (90, 90, 95)),
        (placed, (190, 90, 70)),
    ):
        im[m] = c
    im = Image.fromarray(im)
    ImageDraw.Draw(im).line(px(F), fill=(230, 0, 40), width=8)
    im.resize((NX // 3, NZ // 3)).save(args.preview)
