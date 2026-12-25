"""Vẽ sẵn khán giả thành ảnh -> public/crowd/.

    python tools/build_crowd.py <thư mục assets>

12 người, mỗi người một hàng: 5 tư thế x 3 góc nhìn. Thân người lấy từ build_athletes.py, mặc thêm
áo phông, quần, giày. people.webp là màu, mask.webp đánh dấu áo (đỏ) và quần (xanh lá) để game nhuộm.
"""
import os, sys
import numpy as np
from concurrent.futures import ProcessPoolExecutor
from PIL import Image
from build_athletes import BONES, PARENT, MH, PACK, M, F, align_mats, fit, load_base, normals, read_mhclo, read_obj, rot, shape, tri

OUT = os.path.join(os.path.dirname(__file__), '..', 'public', 'crowd')
CW, CH, SS = 136, 256, 3          # cỡ một ô ảnh và số lần phóng to khi vẽ
PPM, FLOOR = 110, 5               # điểm ảnh mỗi mét, khoảng chừa dưới chân
VIEWS = (0, 35, 72)               # độ, tính từ chính diện
WHITE = (.86, .86, .84)

DARK, BROWN, BLOND, GREY = (.035, .028, .025), (.10, .055, .03), (.27, .18, .085), (.32, .32, .33)
asian_m = dict(sex=M, race={'asian': 1}, skin='young_asian_male', tone=(.88, .81, .75))
asian_f = dict(sex=F, race={'asian': 1}, skin='young_asian_female', tone=(.92, .84, .78))
white_m = dict(sex=M, race={'caucasian': 1}, skin='young_caucasian_male', tone=(.92, .82, .74))
white_f = dict(sex=F, race={'caucasian': 1}, skin='young_asian_female', tone=(.98, .86, .80))
black_m = dict(sex=M, race={'african': 1}, skin='young_african_male', tone=(1.7, 1.6, 1.5))
black_f = dict(sex=F, race={'african': 1}, skin='young_african_female', tone=(1.4, 1.32, 1.25))
# sleeve/leg: tay áo và ống quần dài tới đâu (1 = khuỷu/gối, 2 = cổ tay/cổ chân) | one: chỉ giơ một tay
PEOPLE = [
    dict(asian_m, height=1.70, hair='short02', hue=DARK, sleeve=.62, leg=1.93),
    dict(asian_f, height=1.60, hair='ponytail01', hue=DARK, sleeve=.45, leg=1.9),
    dict(white_m, height=1.80, hair='short01', hue=BROWN, sleeve=.7, leg=.95, print='bands'),
    dict(black_f, height=1.67, hair='afro01', hue=DARK, sleeve=.5, leg=1.9),
    dict(asian_m, height=1.74, hair='short04', hue=DARK, sleeve=1.9, leg=1.93, one=1),
    dict(white_f, height=1.68, hair='braid01', hue=BLOND, sleeve=.5, leg=.62),
    dict(black_m, height=1.83, hair=None, hue=DARK, sleeve=.68, leg=1.93, print='chest'),
    dict(asian_f, height=1.57, hair='short03', hue=DARK, sleeve=1.85, leg=.7, print='bands'),
    dict(asian_m, height=1.67, hair='short01', hue=GREY, sleeve=.65, leg=1.93, print='collar'),
    dict(white_f, height=1.65, hair='ponytail01', hue=BROWN, sleeve=1.9, leg=1.9, one=1),
    dict(white_m, height=1.77, hair='short03', hue=BLOND, sleeve=.66, leg=1.93, print='chest'),
    dict(asian_f, height=1.62, hair='braid01', hue=DARK, sleeve=.42, leg=1.9, print='chest'),
]

lin = lambda c: np.where(c <= .04045, c / 12.92, ((c + .055) / 1.055) ** 2.4)
srgb = lambda c: np.where(c <= .0031308, c * 12.92, 1.055 * np.maximum(c, 1e-9) ** (1 / 2.4) - .055)
rx = lambda d: rot(np.array([1., 0, 0]), np.radians(d))
ry = lambda d: rot(np.array([0, 1., 0]), np.radians(d))
rz = lambda d: rot(np.array([0, 0, 1.]), np.radians(d))


def texture(path, size=1024):
    return np.asarray(Image.open(path).convert('RGBA').resize((size, size), Image.LANCZOS)).astype(np.float32) / 255


def look(tex, uv):
    n = tex.shape[0]
    return tex[np.clip(((1 - uv[:, 1]) * n).astype(int), 0, n - 1), np.clip((uv[:, 0] * n).astype(int), 0, n - 1)]


def dots(P, T, scale):
    """Rải điểm kín bề mặt: (tam giác, toạ độ trọng tâm), cách nhau dưới một điểm ảnh."""
    p = P[T] * scale
    L = np.linalg.norm(p - p[:, [1, 2, 0]], axis=2).max(1); n = np.clip(np.ceil(L / .8), 1, 60).astype(int)
    ti, bc = [], []
    for k in np.unique(n):
        f = np.where(n == k)[0]; i, j = np.meshgrid(np.arange(k + 1), np.arange(k + 1), indexing='ij'); ok = i + j <= k
        b = np.stack([i[ok], j[ok], k - i[ok] - j[ok]], 1) / k
        ti.append(np.repeat(f, len(b))); bc.append(np.tile(b, (len(f), 1)))
    return np.concatenate(ti), np.concatenate(bc).astype(np.float32)


def poses(a, rng):
    """Góc khớp (độ) của năm tư thế: ngồi xem, ngồi vỗ tay, giơ tay cao, tay ngang mặt, đứng vỗ tay."""
    j = lambda k: rng.uniform(-k, k)
    base = dict(hip=0, knee=0, abd=4, tilt=0, lean=2 + j(3), look=j(14), nod=j(5))
    sit = dict(base, hip=84, knee=84 + j(8), abd=7 + abs(j(7)), tilt=-6, lean=12 + j(8), nod=-6 + j(5))
    clap = dict(arm=(46, 46), elb=(82, 82), out=(4, 4), inn=(42, 42))
    up, mid = dict(arm=(160 + j(8), 160 + j(8)), elb=(10, 16), out=(-33 + j(5), -33 + j(5)), inn=(0, 0)), dict(arm=(122, 122), elb=(84, 84), out=(-34, -34), inn=(-14, -14))
    if a.get('one'):
        for q in (up, mid): q.update({k: (q[k][0], v) for k, v in dict(arm=32, elb=88, out=12, inn=28).items()})
    return [dict(sit, arm=(24 + j(6), 24 + j(6)), elb=(62, 58), out=(9, 9), inn=(22, 22)), dict(sit, **clap),
            dict(base, **up, nod=-9), dict(base, **mid, nod=-5), dict(base, **clap)]


def skeleton(p, A):
    """Hướng xoay trong không gian thật của từng xương."""
    R = {'pelvis': rx(p['tilt'])}
    R['spine'] = R['pelvis'] @ rx(p['lean'] * .5); R['chest'] = R['spine'] @ rx(p['lean'] * .5)
    back = p['tilt'] + p['lean']
    R['neck'] = R['chest'] @ ry(p['look'] * .4) @ rx((p['nod'] - back) * .5); R['head'] = R['chest'] @ ry(p['look']) @ rx(p['nod'] - back)
    for i, (s, side) in enumerate((('L', 1), ('R', -1))):
        lift = max(0, p['arm'][i] - 90) * .3
        c = R['chest'] @ rz(side * lift); arm = rz(side * p['out'][i]) @ rx(-p['arm'][i]) @ ry(-side * p['inn'][i])
        full = arm @ A[f'arm{s}']; ang = np.arccos(np.clip((np.trace(full) - 1) / 2, -1, 1))
        ax = np.array([full[2, 1] - full[1, 2], full[0, 2] - full[2, 0], full[1, 0] - full[0, 1]])
        R[f'clav{s}'] = c; R[f'sh{s}'] = c @ rot(ax, ang / 2); R[f'arm{s}'] = c @ full
        R[f'fore{s}'] = R[f'hand{s}'] = c @ arm @ rx(-p['elb'][i]) @ A[f'fore{s}']
        z = rz(side * p['abd'])
        R[f'thigh{s}'] = z @ rx(-p['hip']) @ A[f'thigh{s}']; R[f'shin{s}'] = z @ rx(p['knee'] - p['hip']) @ A[f'shin{s}']
        R[f'foot{s}'] = R[f'toe{s}'] = ry(side * 6) @ A[f'foot{s}']
    return R


def blur(z, r):
    for ax in (0, 1):
        c = np.cumsum(np.pad(z, [(r + 1, r) if k == ax else (0, 0) for k in (0, 1)], mode='edge'), axis=ax)
        n = z.shape[ax]; z = (np.take(c, range(2 * r + 1, 2 * r + 1 + n), ax) - np.take(c, range(n), ax)) / (2 * r + 1)
    return z


def person(k):
    a = dict(mus=.62 if PEOPLE[k]['sex'] == M else .55, lean=.35, tall=.2, curl=.45, face={}, **PEOPLE[k])
    rng = np.random.default_rng(40 + k)
    shapes = ['head/head-oval', 'head/head-square', 'head/head-diamond', 'head/head-rectangular', 'head/head-triangular']
    a['face'] = {shapes[k % 5]: .6, 'chin/chin-width-incr' if k % 2 else 'chin/chin-width-decr': .3}
    _, VT, G, *_ = load_base(); V, WM, J = shape(a); A = align_mats(J)
    body, tight = tri(G['body']), tri(G['helper-tights'])

    def place(P, W):
        """Toạ độ may đo: ngang, dọc thân, dọc tay (0 vai, 1 khuỷu, 2 cổ tay), dọc chân (0 hông, 1 gối, 2 cổ chân)."""
        hy, ny = J['pelvis'][1], J['neck'][1]; q = {}
        for chain in (('arm', 'fore', 'hand'), ('thigh', 'shin', 'foot')):
            best = np.full(len(P), -1.)
            for s in 'LR':
                b, m, e = (J[c + s] for c in chain); mine = (P[:, 0] > 0) == (s == 'L')
                t1 = ((P - b) @ (m - b)) / ((m - b) @ (m - b)); t2 = 1 + ((P - m) @ (e - m)) / ((e - m) @ (e - m))
                best = np.where(mine, np.where(t1 < 1, t1, np.maximum(1, t2)), best)
            on = W[:, [BONES.index(c + s) for c in chain for s in 'LR']].sum(1)
            q[chain[0]] = np.where(on > .35, best, -1)
        return np.stack([P[:, 0] / abs(J['armL'][0]), (P[:, 1] - hy) / (ny - hy), q['arm'], q['thigh']], 1)

    HEM = -.03
    def shirt(f, z, pad=0):
        collar = 1 - np.hypot(f[:, 0] / .36, (f[:, 1] - 1.10) / np.where(z > 0, .17, .10))
        return ((f[:, 1] > HEM + pad) & (f[:, 1] < 1.06) | (f[:, 2] >= 0)) & (f[:, 2] < a['sleeve'] - pad) & (collar < -pad)
    def pants(f, pad=0): return (f[:, 2] < .2) & (f[:, 1] < HEM + .12) & (f[:, 3] < a['leg'] - pad)

    # vải: lấy lớp ôm sát, chia nhỏ, là phẳng rồi phồng ra cho rộng
    ids, inv = np.unique(tight[..., 0], return_inverse=True); t = inv.reshape(-1, 3); cP, cW = V[ids], WM[ids]
    e = np.sort(t[:, [[0, 1], [1, 2], [2, 0]]].reshape(-1, 2), 1); ue, ei = np.unique(e, axis=0, return_inverse=True); ei = ei.reshape(-1, 3) + len(ids)
    cP, cW = (np.concatenate([q, q[ue].mean(1)]) for q in (cP, cW)); fc = place(cP, cW)
    t = np.concatenate([np.stack(c, 1) for c in ((t[:, 0], ei[:, 0], ei[:, 2]), (ei[:, 0], t[:, 1], ei[:, 1]), (ei[:, 2], ei[:, 1], t[:, 2]), (ei[:, 0], ei[:, 1], ei[:, 2]))])
    def loosen(P, n, puff):
        ed = np.concatenate([t[:, [0, 1]], t[:, [1, 2]], t[:, [2, 0]]]); ed = np.concatenate([ed, ed[:, ::-1]]); cnt = np.maximum(1, np.bincount(ed[:, 0], minlength=len(P)))[:, None]
        for _ in range(n):
            acc = np.stack([np.bincount(ed[:, 0], P[ed[:, 1], c], len(P)) for c in range(3)], 1); P = P * .45 + .55 * acc / cnt
        return P + normals(P, t) * puff[:, None]
    drop = np.clip((.7 - fc[:, 1]) / .8, 0, 1)
    shirtP = loosen(cP, 14, .13 + .16 * drop + .10 * np.clip(fc[:, 2], 0, 1)); pantsP = loosen(cP, 6, .07 + .11 * np.clip(fc[:, 3] - .3, 0, 1.5))

    # (đỉnh, trọng số, tam giác, uv, ảnh, loại)
    eye1 = np.eye(len(BONES))[[4]]
    meshes = [('skin', V, WM, body[..., 0], VT[body[..., 1]], texture(f"{PACK}/skins/{a['skin']}/" + [f for f in os.listdir(f"{PACK}/skins/{a['skin']}") if f.endswith('.png')][0])),
              ('shirt', shirtP, cW, t, None, None), ('pants', pantsP, cW, t, None, None)]
    parts = [('shoe', f'{PACK}/clothes/shoes05/shoes05', f'{PACK}/clothes/shoes05/shoes05_diffuse.png'), ('eye', f'{MH}/eyes/low-poly/low-poly', f'{MH}/eyes/materials/brown_eye.png'),
             ('brow', f'{PACK}/eyebrows/eyebrow001/eyebrow001', f'{PACK}/eyebrows/eyebrow001/eyebrow001.png')]
    if a['hair']: h = f"{PACK}/hair/{a['hair']}/{a['hair']}"; parts.append(('hair', h, next(f'{PACK}/hair/{a["hair"]}/{f}' for f in sorted(os.listdir(os.path.dirname(h))) if 'diffuse' in f.lower() and f.endswith('.png'))))
    dele = set()
    for kind, path, img in parts:
        c = read_mhclo(path + '.mhclo'); _, vt, g = read_obj(path + '.obj'); ft = tri([f for x in g.values() for f in x]); P = fit(c, V)
        w = np.clip((WM[c[1]] * c[2][..., None]).sum(1), 0, None); w /= w.sum(1, keepdims=True)
        if kind == 'shoe': dele = c[4]; ground = P[:, 1].min()
        elif not (kind == 'hair' and a['hair'] in ('ponytail01', 'braid01')): w = np.repeat(eye1, len(P), 0)
        meshes.append((kind, P, w, ft[..., 0], vt[ft[..., 1]], texture(img)))
    size = a['height'] / (V[np.unique(body[..., 0]), 1].max() - ground); px = size * PPM * SS

    # mọi thứ không đổi theo tư thế: vị trí điểm rải, màu, mặt nạ
    cloud = []
    for kind, P, W, T, uv, tex in meshes:
        if kind == 'skin':
            bad = np.zeros(len(V), bool); bad[[i for i in dele if i < len(V)]] = True; keep = ~bad[T].all(1); T, uv = T[keep], uv[keep]
        ti, bc = dots(P, T, px); at = lambda q: np.einsum('ij,ijk->ik', bc, q[T[ti]])
        col = np.ones((len(ti), 3), np.float32); mask = np.zeros((len(ti), 2), np.float32); ok = np.ones(len(ti), bool)
        if tex is not None:
            c = look(tex, np.einsum('ij,ijk->ik', bc, uv[ti])); col = lin(c[:, :3])
        z0 = at(normals(P, T))[:, 2] if kind in ('skin', 'shirt', 'pants') else None
        if kind == 'skin':
            f = at(place(P, W)); ok = ~(shirt(f, z0, .05) | pants(f, .05)); col = col * np.array(a['tone'])
        elif kind == 'shirt':
            f = at(fc); ok = shirt(f, z0); col[:] = .8; mask[:, 0] = 1; how = a.get('print'); ink = np.zeros(len(ti), bool)
            if how == 'bands': ink = (f[:, 2] < 0) & (np.modf(f[:, 1] * 5 + 9)[0] < .34)
            elif how == 'chest': ink = (np.abs(f[:, 0]) < .42) & (np.abs(f[:, 1] - .66) < .085) & (z0 > .2)
            elif how == 'collar': ink = (f[:, 2] > a['sleeve'] - .1) | (np.hypot(f[:, 0] / .36, (f[:, 1] - 1.1) / .17) < 1.18)
            mask[ink, 0] = 0; col[ink] = WHITE
        elif kind == 'pants': f = at(fc); ok = pants(f); col[:] = .8; mask[:, 1] = 1
        elif kind == 'shoe': col = np.repeat(np.clip(col.mean(1, keepdims=True) * 3 + .08, .05, .75), 3, 1) * ((1, 1, 1), (.09, .09, .10), (.30, .19, .12), (.16, .20, .32))[k % 4]
        elif kind == 'brow': ok = c[:, 3] > .4; col = np.repeat(np.array([a['hue']]), len(ti), 0) * .6
        elif kind == 'hair':
            g = c[:, :3].mean(1); m = g[c[:, 3] > .5].mean(); ok = c[:, 3] > .45; col = np.array(a['hue']) * np.clip(g / m, .35, 1.9)[:, None]
        cloud.append((P, W, T, ti[ok], bc[ok], col[ok].astype(np.float32), mask[ok], kind in ('hair', 'brow')))

    row = np.zeros((CH, CW * len(VIEWS) * 5, 4), np.float32); mrow = np.zeros((CH, CW * len(VIEWS) * 5, 2), np.float32)
    H, Wd = CH * SS, CW * SS
    for pi, p in enumerate(poses(a, rng)):
        R = skeleton(p, A); pos = {'pelvis': np.zeros(3)}
        for b in BONES[1:]: pos[b] = pos[PARENT[b]] + R[PARENT[b]] @ (J[b] - J[PARENT[b]])
        Q, N, C, K, D = [], [], [], [], []
        for P, W, T, ti, bc, col, mask, both in cloud:
            S = np.zeros_like(P)
            for bi, b in enumerate(BONES):
                w = W[:, bi]; on = w > 0
                if on.any(): S[on] += w[on, None] * ((P[on] - J[b]) @ R[b].T + pos[b])
            nv = normals(S, T).astype(np.float32); S = S.astype(np.float32); idx = T[ti]
            Q.append(np.einsum('ij,ijk->ik', bc, S[idx])); N.append(np.einsum('ij,ijk->ik', bc, nv[idx])); C.append(col); K.append(mask); D.append(np.full(len(ti), both))
        Q, N, C, K, D = (np.concatenate(x) for x in (Q, N, C, K, D))
        Q[:, 1] -= Q[:, 1].min(); Q *= px; Q[:, 0] -= 0; mid = np.median(Q[:, 2])
        for vi, ang in enumerate(VIEWS):
            c, s = np.cos(np.radians(ang)), np.sin(np.radians(ang))
            x, y, z = Q[:, 0] * c - (Q[:, 2] - mid * .5) * s, Q[:, 1], Q[:, 0] * s + Q[:, 2] * c
            nz = N[:, 0] * s + N[:, 2] * c; vis = D | (nz > -.05)
            ix, iy = (x + Wd / 2).astype(int), (H - 1 - FLOOR * SS - y).astype(int); vis &= (ix >= 0) & (ix < Wd) & (iy >= 0) & (iy < H)
            w = np.where(vis)[0]; w = w[np.argsort(z[w], kind='stable')]; win = np.full(H * Wd, -1); win[iy[w] * Wd + ix[w]] = w
            win = win.reshape(H, Wd)
            for _ in range(2):  # vá lỗ kim
                near = np.stack([np.roll(win, d, ax) for d, ax in ((1, 0), (-1, 0), (1, 1), (-1, 1))]); hole = (win < 0) & ((near >= 0).sum(0) >= 3); win = np.where(hole, near.max(0), win)
            on = win >= 0; i = win[on]; n = N[i] / np.maximum(1e-6, np.linalg.norm(N[i], axis=1, keepdims=True))
            vx, vy, vz = n[:, 0] * c - n[:, 2] * s, n[:, 1], np.abs(n[:, 0] * s + n[:, 2] * c)
            light = .40 + .26 * (vy * .5 + .5) + .42 * np.clip(vx * .12 + vy * .62 + vz * .70, 0, 1)
            zz = np.zeros((H, Wd)); zz[on] = z[i]; far = z[i].min(); zz[~on] = far; occ = np.zeros((H, Wd)); f = on.astype(float)
            for rad, amp in ((5, 1.0), (16, .8)):
                m = np.maximum(blur(f, rad), 1e-3); avg = blur(np.where(on, zz, 0), rad) / m; occ += amp * np.clip((avg - zz) / (rad * 2.2), 0, 1)
            light = light * (1 - .55 * np.clip(occ[on], 0, 1))
            rgb = np.zeros((H, Wd, 3)); rgb[on] = C[i] * light[:, None]; mk = np.zeros((H, Wd, 2)); mk[on] = K[i]
            small = lambda q: q.reshape(CH, SS, CW, SS, -1).mean((1, 3))
            al = small(f); cx = (pi * len(VIEWS) + vi) * CW
            rgb, mk = small(rgb), small(mk)
            # lan màu ra vùng trong suốt để mép không viền đen
            fill, fm, fa = rgb.copy(), mk.copy(), al.copy()
            for rad in (1, 2, 4, 8, 16):
                b3 = np.stack([blur(rgb[..., q], rad) for q in range(3)], -1); b2 = np.stack([blur(mk[..., q], rad) for q in range(2)], -1); ba = blur(al[..., 0], rad)[..., None]
                need = (fa < 1e-3) & (ba > 1e-3); fill, fm, fa = np.where(need, b3, fill), np.where(need, b2, fm), np.where(need, ba, fa)
            fa = np.maximum(fa, 1e-3); row[:, cx:cx + CW, :3] = srgb(np.clip(fill / fa, 0, 1)); row[:, cx:cx + CW, 3:] = al; mrow[:, cx:cx + CW] = fm / fa
    return row, mrow


if __name__ == '__main__':
    # --thu 0,3 ảnh.png: chỉ vẽ thử vài người ra một ảnh, không đụng tới public/
    ONLY = [int(x) for x in sys.argv[3].split(',')] if '--thu' in sys.argv else None
    os.makedirs(OUT, exist_ok=True)
    with ProcessPoolExecutor(6) as ex: rows = list(ex.map(person, ONLY or range(len(PEOPLE))))
    img = np.concatenate([r for r, _ in rows]); mk = np.concatenate([m for _, m in rows])
    to8 = lambda q: np.round(np.clip(q, 0, 1) * 255).astype('uint8')
    im = Image.fromarray(to8(img), 'RGBA'); ONLY or im.save(f'{OUT}/people.webp', quality=82, method=6, exact=True, alpha_quality=90)
    if ONLY: Image.fromarray(to8(img), 'RGBA').save(sys.argv[4]); sys.exit()
    m3 = Image.fromarray(to8(np.concatenate([mk, np.zeros_like(mk[..., :1])], -1)), 'RGB'); m3.resize((m3.width // 2, m3.height // 2), Image.BOX).save(f'{OUT}/mask.webp', quality=80, method=6)
    for f in sorted(os.listdir(OUT)): print(f, Image.open(f'{OUT}/{f}').size, os.path.getsize(f'{OUT}/{f}') // 1024, 'KB')
