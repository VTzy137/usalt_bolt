"""Ghép ảnh chụp thật (đều là CC0) thành bộ ảnh dùng cho đường phố: public/photo/*.webp.

    python tools/build_photo.py <thư mục ảnh gốc> [thư mục ra]

Ảnh gốc (jpg 1K, đặt tên <tên>_diff.jpg, <tên>_ao.jpg) lấy ở polyhaven.com, xem TILES bên dưới.
Cụm lá nướng từ mô hình cây quét ảnh thật bằng tools/bake_leaves.mjs, để trong <thư mục ảnh gốc>/bake.
Lá dài để ghép tàu cau: Foliage008 ở ambientcg.com, để trong <thư mục ảnh gốc>/foliage.

Ảnh lát được chia cho màu trung bình của chính nó, nên trong game màu vẫn do bản đồ vệ tinh quyết định,
ảnh chỉ góp vân, hạt, kẽ gạch.
"""
import math
import random
import sys
from pathlib import Path

import numpy as np
from PIL import Image

# tên ảnh ra: (ảnh gốc, cạnh, giữ mấy phần loang lổ lớn, giữ mấy phần sắc màu, độ tương phản)
TILES = {
    'road': ('asphalt_04', 1024, 0.45, 0.25, 1.35),
    'walk': ('concrete_pavers', 1024, 0.6, 0.6, 1.0),
    'pave': ('rectangular_paving', 1024, 0.7, 0.6, 1.3),
    'grass': ('leafy_grass', 1024, 0.35, 0.75, 1.0),
    'soil': ('grass_ground', 1024, 0.5, 0.7, 1.15),
    'tile': ('clay_roof_tiles_02', 1024, 0.6, 0.35, 0.9),
    'tin': ('tin_diff', 512, 0.4, 0.3, 1.0),
    'wall': ('painted_plaster_wall', 512, 0.8, 0.5, 1.5),
    'beton': ('concrete_wall_006', 512, 0.7, 0.45, 1.0),
}
MEAN = 0.72  # độ sáng trung bình (tuyến tính) của ảnh lát sau khi chia màu

lin = lambda v: np.where(v <= 0.04045, v / 12.92, ((v + 0.055) / 1.055) ** 2.4)
srgb = lambda v: np.where(v <= 0.0031308, v * 12.92, 1.055 * np.clip(v, 0.0031308, None) ** (1 / 2.4) - 0.055)
to8 = lambda v: (np.clip(v, 0, 1) * 255 + 0.5).astype(np.uint8)


def read(p, size=None):
    im = Image.open(p).convert('RGB')
    if size:
        im = im.resize((size, size), Image.LANCZOS)
    return lin(np.asarray(im, np.float32) / 255)


def blur(a, r):
    """Làm mờ Gauss bằng Fourier, mép này nối sang mép kia."""
    h, w = a.shape[:2]
    k = np.exp(-2 * (np.pi * r) ** 2 * (np.fft.fftfreq(h)[:, None] ** 2 + np.fft.rfftfreq(w)[None] ** 2))
    return np.fft.irfft2(np.fft.rfft2(a, axes=(0, 1)) * k[..., None], s=(h, w), axes=(0, 1))


def tile(src, name, size, macro, chroma, gain):
    p = src / f'{name}_diff.jpg' if not name.endswith('_diff') else src / f'{name}.jpg'
    a = read(p, size)
    ao = src / f'{name}_ao.jpg'
    if ao.exists():
        a = a * (0.35 + 0.65 * read(ao, size)[..., :1] / 1.0)
    low = blur(a, size / 9)
    a = a / (low ** (1 - macro) * a.mean((0, 1)) ** macro)
    g = (a * [0.2126, 0.7152, 0.0722]).sum(-1, keepdims=True)
    a = g + (a - g) * chroma
    a = np.clip(a, 0.02, None) ** gain
    return to8(srgb(np.clip(a / a.mean() * MEAN, 0, 1)))


def rgba(p, size=None):
    im = Image.open(p).convert('RGBA')
    a = np.asarray(im, np.float32) / 255
    a[..., :3] = lin(a[..., :3]) * a[..., 3:]  # nhân sẵn alpha để thu nhỏ không bị viền
    if size:
        a = np.stack([np.asarray(Image.fromarray(a[..., i].astype(np.float32), 'F').resize(size, Image.BOX if a.shape[0] % size[1] == 0 else Image.LANCZOS)) for i in range(4)], -1)
    return np.clip(a, 0, 1)


def over(top, under):
    return top + under * (1 - top[..., 3:])


def tone(a, mean, chroma=1.0):
    """Đưa màu trung bình về `mean` (sRGB 0..255) mà giữ chênh lệch giữa các lá."""
    m = a[..., :3].sum((0, 1)) / a[..., 3].sum()
    want = lin(np.array(mean, np.float32) / 255)
    g = (a[..., :3] * [0.2126, 0.7152, 0.0722]).sum(-1, keepdims=True)
    gm = float((m * [0.2126, 0.7152, 0.0722]).sum())
    out = a.copy()
    out[..., :3] = np.clip((a[..., :3] / m * chroma + g / gm * (1 - chroma)) * want, 0, a[..., 3:])
    return out


def bleed(a):
    """Tô màu lá lan ra chỗ trong suốt để thu nhỏ không bị viền đen, rồi trả về ảnh 8 bit."""
    rgb, al = a[..., :3], a[..., 3:]
    fill, w = rgb.copy(), al.copy()
    for r in (2, 6, 18, 60):
        f = np.clip(blur(np.concatenate([rgb, al], -1), r), 0, 1)
        fill = fill + f[..., :3] * (1 - np.clip(w, 0, 1)) * 1.0
        w = w + f[..., 3:] * (1 - np.clip(w, 0, 1))
    col = fill / np.clip(w, 1e-4, None)
    return np.concatenate([to8(srgb(col)), to8(al)], -1)


def turn(a, deg, flip=False):
    if flip:
        a = a[:, ::-1]
    return np.stack([np.asarray(Image.fromarray(a[..., i].astype(np.float32), 'F').rotate(deg, Image.BILINEAR)) for i in range(4)], -1)


def dim(a, k):
    a = a.copy()
    a[..., :3] *= k
    return a


def bark(src, name, w, h, mean, lime=False, at=0.0):
    a = read(src / f'{name}_diff.jpg') * (0.4 + 0.6 * read(src / f'{name}_ao.jpg')[..., :1])
    x0 = int(a.shape[1] * at)
    a = a[:, x0:x0 + a.shape[0] * w // h]
    a = np.stack([np.asarray(Image.fromarray(a[..., i].astype(np.float32), 'F').resize((w, h), Image.LANCZOS)) for i in range(3)], -1)
    g = a.mean(-1, keepdims=True)
    k = g / g.mean()
    want = lin(np.array(mean, np.float32) / 255)
    out = want * (0.78 + 0.22 * k) if lime else (a / a.mean((0, 1)) * 0.6 + k * 0.4) * want
    return np.concatenate([np.clip(out, 0, 1), np.ones((h, w, 1))], -1)


def trees(src):
    """Tấm lá 2048x1024, tám ô 512: bốn cụm lá nhỏ, hai cụm lá to, một ô lá kín, một ô vỏ cây (trái) và gốc quét vôi (phải)."""
    N = 512
    b = src / 'bake'
    leaf = (74, 97, 45)
    d = [tone(rgba(b / f'dao{i}.png', (N, N)), leaf, 0.9) for i in (0, 1, 2, 4)]
    sheet = np.zeros((2 * N, 4 * N, 4))
    for i in range(4):  # mỗi tấm ba lớp cành chồng nhau, lớp sau tối hơn
        a = over(d[i], over(dim(turn(d[(i + 1) % 4], 110 + 40 * i), 0.62), dim(turn(d[(i + 2) % 4], 200 + 30 * i, True), 0.4)))
        sheet[:N, i * N:(i + 1) * N] = a
    for i in range(2):
        a = tone(rgba(b / f'pac{i}.png', (N, N)), (58, 92, 40), 0.9)
        sheet[N:, i * N:(i + 1) * N] = over(a, dim(turn(a, 150, True), 0.5))
    a = tone(rgba(b / 'day.png', (N, N)), leaf, 0.9)
    under = over(dim(turn(a, 90), 0.6), over(dim(turn(a, 180, True), 0.4), np.concatenate([np.full((N, N, 3), lin(np.array([24, 32, 14]) / 255)), np.ones((N, N, 1))], -1)))
    sheet[N:, 2 * N:3 * N] = over(a, under)
    edge = np.zeros((N, N, 1))
    edge[6:-6, 6:-6] = 1  # chừa mép cho các ô không lem sang nhau
    for j in range(2):
        for i in range(4 if j == 0 else 2):
            sheet[j * N:(j + 1) * N, i * N:(i + 1) * N] *= edge
    out = bleed(sheet)
    trunk = np.concatenate([bark(src, 'japanese_camphor_bark', N // 2, N, (112, 98, 82)), bark(src, 'japanese_camphor_bark', N // 2, N, (226, 224, 214), True)], 1)
    out[N:, 3 * N:] = np.concatenate([to8(srgb(trunk[..., :3])), np.full((N, N, 1), 255, np.uint8)], -1)
    return Image.fromarray(out, 'RGBA')


def palm(src):
    """Tấm cau vua 512x512: nửa trái là tàu lá ghép từ lá dài chụp thật, nửa phải là thân cau."""
    f = src / 'foliage'
    c = Image.open(f / 'Foliage008_1K-JPG_Color.jpg').convert('RGB')
    c.putalpha(Image.open(f / 'Foliage008_1K-JPG_Opacity.jpg').convert('L'))
    al = np.asarray(c)[..., 3] > 60
    rows, straps, y = al.any(1), [], 0
    while y < len(rows):  # mỗi dải hàng liền nhau là một lá
        if not rows[y]:
            y += 1
            continue
        e = y
        while e < len(rows) and rows[e]:
            e += 1
        if e - y > 20:
            xs = np.where(al[y:e].any(0))[0]
            straps.append(c.crop((int(xs[0] + (xs[-1] - xs[0]) * 0.12), y, int(xs[-1]), e)))
        y = e
    rnd = random.Random(4)
    W, H = 768, 1536
    im = Image.new('RGBA', (W, H))
    for i in range(62):
        t = i / 61  # 0 ở gốc tàu, 1 ở ngọn
        y = H - 40 - t * (H - 170)
        size = (W / 2 - 14) * math.sin(min(1, (t * 1.25 + 0.2)) * 1.57) * (1 - t ** 4 * 0.6) * 1.12
        for s in (-1, 1):
            q = rnd.choice(straps)
            q = q.resize((max(20, int(size * rnd.uniform(0.9, 1.05))), max(12, int(17 + 10 * (1 - t)))), Image.LANCZOS)
            k = rnd.uniform(0.62, 1.08)
            q = Image.merge('RGBA', [x.point(lambda v, k=k: min(255, int(v * k))) for x in q.split()[:3]] + [q.split()[3]])
            hold = Image.new('RGBA', (q.width * 2, q.width * 2))
            hold.alpha_composite(q, (q.width, q.width - q.height // 2))
            hold = hold.rotate((26 + 34 * t + rnd.uniform(-6, 6)), Image.BICUBIC)
            if s < 0:
                hold = hold.transpose(Image.FLIP_LEFT_RIGHT)
            im.paste(hold, (int(W / 2 - q.width), int(y - q.width)), hold)
    a = np.asarray(im, np.float32) / 255
    yy, xx = np.mgrid[0:H, 0:W]
    rib = np.clip(1 - np.abs(xx - W / 2) / (5 + 7 * yy / H), 0, 1) * (yy > 90)
    a = a.copy()
    a[..., :3] = a[..., :3] * (1 - (rib > 0)[..., None]) + (rib > 0)[..., None] * np.array([0.52, 0.6, 0.3]) * (0.55 + 0.45 * rib[..., None])
    a[..., 3] = np.maximum(a[..., 3], rib > 0)
    a[..., :3] = lin(a[..., :3]) * a[..., 3:]
    a = np.stack([np.asarray(Image.fromarray(a[..., i].astype(np.float32), 'F').resize((256, 512), Image.BOX)) for i in range(4)], -1)
    a[:4] = a[-4:] = 0
    a[:, :3] = a[:, -3:] = 0
    leaf = bleed(tone(np.clip(a, 0, 1), (82, 104, 52), 0.85))
    stem = bark(src, 'palm_tree_bark', 256, 512, (158, 152, 140), at=0.48)
    return Image.fromarray(np.concatenate([leaf, np.concatenate([to8(srgb(stem[..., :3])), np.full((512, 256, 1), 255, np.uint8)], -1)], 1), 'RGBA')


def fence(src):
    """Một tấm rào sắt mạ kẽm 2,33 x 1,12 m: ống tròn có bóng sáng tối, hạt kẽm lấy từ ảnh chụp, gỉ ở mối hàn và chân."""
    W, H = 2048, 1024
    yy, xx = np.mgrid[0:H, 0:W].astype(np.float32)
    px = W / 2.333
    depth, light, alpha = np.full((H, W), -9.0), np.zeros((H, W)), np.zeros((H, W))

    def tube(x0, y0, x1, y1, r, z):
        nonlocal depth, light, alpha
        d = np.array([x1 - x0, y1 - y0], float)
        n = np.hypot(*d) or 1
        d /= n
        t = np.clip((xx - x0) * d[0] + (yy - y0) * d[1], 0, n)
        ox, oy = xx - x0 - t * d[0], yy - y0 - t * d[1]
        dist = np.hypot(ox, oy)
        q = np.clip(dist / r, 0, 1)
        nz = np.sqrt(1 - q * q)
        nx, ny = np.where(dist > 0, ox / r, 0), np.where(dist > 0, oy / r, 0)
        lam = np.clip(-0.45 * nx - 0.62 * ny + 0.64 * nz, 0, 1)
        shine = np.clip(-0.35 * nx - 0.5 * ny + 0.8 * nz, 0, 1) ** 18
        v = 0.2 + 0.62 * lam + 0.4 * shine
        dep = z + nz * r / px
        hit = (dist < r) & (dep > depth)
        depth, light = np.where(hit, dep, depth), np.where(hit, v, light)
        alpha = np.maximum(alpha, np.clip((r - dist) / 1.6, 0, 1))

    R, r = 0.019 * px, 0.0085 * px
    top, low, a, b = 0.05 * H, 0.83 * H, 0.03 * W, 0.97 * W
    k = 0.055 * px
    for i in range(1, 20):
        x = a + (b - a) * i / 20
        tube(x, top, x, low, r, 0)
    for x in (a, b):
        tube(x, top + k, x, low - k, R, 0.01)
    for y in (top, low):
        tube(a + k, y, b - k, y, R, 0.01)
    for cx, cy, s in ((a + k, top + k, 180), (b - k, top + k, 270), (b - k, low - k, 0), (a + k, low - k, 90)):
        p = [(cx + k * math.cos(math.radians(s + j * 15)), cy + k * math.sin(math.radians(s + j * 15))) for j in range(7)]
        for u, v in zip(p, p[1:]):
            tube(*u, *v, R, 0.01)
    for x in (a + 0.12 * W, b - 0.12 * W):
        tube(x, low, x, H - R * 1.2, R * 0.95, 0.012)
        tube(x - 0.035 * W, H - R * 1.2, x + 0.035 * W, H - R * 1.2, R * 0.9, 0.02)
    zinc = read(src / 'concrete_floor_worn_001_diff.jpg').mean(-1)
    zinc = np.tile(zinc / zinc.mean(), (1, 2))
    col = np.array([0.60, 0.63, 0.65]) * (light * zinc ** 0.9)[..., None]
    grit = read(src / 'grey_plaster_02_diff.jpg').mean(-1)
    grit = np.tile(grit / grit.mean(), (1, 2))
    rust = np.clip((grit - 0.95) * 1.8, 0, 1) * np.clip(np.exp(-np.abs(yy - low) / 26) + np.exp(-np.abs(yy - top) / 14) * 0.5 + (yy > low) * 0.8, 0, 1)
    col = col * (1 - 0.7 * rust[..., None]) + np.array([0.23, 0.10, 0.045]) * (light * rust)[..., None]
    im = np.concatenate([col * alpha[..., None], alpha[..., None]], -1)
    im = np.stack([np.asarray(Image.fromarray(im[..., i].astype(np.float32), 'F').resize((1024, 512), Image.BOX)) for i in range(4)], -1)
    return Image.fromarray(bleed(np.clip(im, 0, 1)), 'RGBA')


def main():
    src = Path(sys.argv[1])
    out = Path(sys.argv[2]) if len(sys.argv) > 2 else Path(__file__).parent.parent / 'public' / 'photo'
    out.mkdir(parents=True, exist_ok=True)
    for name, (a, *rest) in TILES.items():
        im = tile(src, a, *rest)
        if name == 'tin':  # tôn sóng: mười sáu sóng một tấm
            wave = np.cos(np.arange(im.shape[1]) / im.shape[1] * 16 * 2 * np.pi)
            im = to8(im / 255 * (0.86 + 0.14 * wave)[None, :, None])
        Image.fromarray(im).save(out / f'{name}.webp', quality=78, method=6)
    trees(src).save(out / 'tree.webp', quality=80, alpha_quality=90, method=6)
    palm(src).save(out / 'palm.webp', quality=82, alpha_quality=90, method=6)
    fence(src).save(out / 'fence.webp', quality=84, alpha_quality=95, method=6)
    for p in sorted(out.glob('*.webp')):
        print(p.name, Image.open(p).size, f'{p.stat().st_size / 1024:.0f} KB')


if __name__ == '__main__':
    main()
