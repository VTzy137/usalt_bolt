"""Dựng các vận động viên từ dữ liệu MakeHuman (CC0) -> public/athletes/.

    python tools/build_athletes.py <thư mục assets>

Mỗi người = thân gốc + các "target" (chủng tộc, cơ bắp, nét mặt) rồi thêm giày, tóc, mắt,
bộ đồ chạy. 163 xương của MakeHuman được gộp còn 23. Phần da nằm dưới quần áo bị xoá hẳn
khỏi lưới lẫn texture. Kết quả là file .bin: JSON mô tả + các mảng số thô.
"""
import functools, json, os, re, struct, sys
sys.stdout.reconfigure(encoding='utf-8')
import numpy as np
from concurrent.futures import ProcessPoolExecutor
from PIL import Image, ImageDraw, ImageFilter

A = sys.argv[1] if len(sys.argv) > 1 else 'assets'
OUT = os.path.join(os.path.dirname(__file__), '..', 'public', 'athletes')
MH, PACK = os.path.join(A, 'mh'), os.path.join(A, 'pack')

M, F = 'male', 'female'
# race: tỉ lệ chủng tộc | mus/lean: cơ và độ nạc 0..1 | tall: vóc dáng người cao | height: chiều cao thật (m) | face: nét mặt riêng
ATHLETES = {
    'player': dict(sex=M, height=1.92, race={'african': 1}, mus=1.2, lean=.7, tall=.55, skin='young_african_male', brow='eyebrow012', tone=(1.3, 1.24, 1.18),
                   face={'head/head-oval': .5, 'chin/chin-width-incr': .25, 'mouth/mouth-scale-horiz-incr': .35, 'cheek/{s}-cheek-bones-incr': .5, 'chin/chin-jaw-drop-incr': .2}),
    'marcus': dict(sex=M, height=1.8, race={'african': 1}, mus=1.45, lean=.2, tall=.18, skin='young_african_male', brow='eyebrow010', tone=(1.05, 1, .97),
                   face={'head/head-square': .7, 'chin/chin-width-incr': .5, 'nose/nose-scale-horiz-incr': .35, 'neck/neck-scale-horiz-incr': .4, 'mouth/mouth-lowerlip-volume-incr': .3}),
    'andre': dict(sex=M, height=1.88, race={'african': .75, 'caucasian': .25}, mus=1.25, lean=.6, tall=.5, skin='young_african_male', brow='eyebrow001', tone=(1.75, 1.62, 1.5),
                  face={'head/head-diamond': .6, 'nose/nose-scale-vert-incr': .3, 'chin/chin-prominent-incr': .3, 'head/head-scale-vert-incr': .25}),
    'minh': dict(sex=M, height=1.74, race={'asian': 1}, mus=1.25, lean=.5, tall=.1, skin='young_asian_male', brow='eyebrow001', hair='short01', tone=(.86, .8, .74),
                 face={'head/head-oval': .4, 'chin/chin-height-decr': .2, 'nose/nose-hump-decr': .2}),
    'khoa': dict(sex=M, height=1.77, race={'asian': .9, 'caucasian': .1}, mus=1.4, lean=.2, tall=.15, skin='young_asian_male', brow='eyebrow012', hair='short02', tone=(.74, .66, .58),
                 face={'head/head-rectangular': .6, 'chin/chin-width-incr': .4, 'cheek/{s}-cheek-bones-incr': .4, 'nose/nose-scale-depth-incr': .2}),
    'diego': dict(sex=M, height=1.84, race={'caucasian': 1}, mus=1.35, lean=.35, tall=.25, skin='young_caucasian_male', brow='eyebrow010', hair='short01', tone=(.84, .74, .66),
                  face={'head/head-triangular': .4, 'chin/chin-cleft-incr': .4, 'nose/nose-hump-incr': .3, 'chin/chin-prominent-incr': .2}),
    'lan': dict(sex=F, height=1.67, race={'asian': 1}, mus=1.0, lean=.5, tall=.3, skin='young_asian_female', brow='eyebrow001', hair='ponytail01', tone=(.9, .82, .76),
                face={'head/head-oval': .5, 'chin/chin-width-decr': .3}),
    'amara': dict(sex=F, height=1.76, race={'african': 1}, mus=1.2, lean=.4, tall=.45, skin='young_african_female', brow='eyebrow001', hair='braid01', tone=(1.15, 1.1, 1.05),
                  face={'head/head-diamond': .4, 'cheek/{s}-cheek-bones-incr': .4, 'mouth/mouth-upperlip-volume-incr': .2}),
}

# ---------- đọc dữ liệu ----------

def read_obj(path):
    v, vt, g, faces = [], [], None, {}
    for l in open(path, encoding='utf-8', errors='ignore'):
        if l.startswith('v '): v.append([float(x) for x in l.split()[1:4]])
        elif l.startswith('vt '): vt.append([float(x) for x in l.split()[1:3]])
        elif l.startswith('g '): g = l[2:].strip()
        elif l.startswith('f '):
            f = [tuple(int(a) - 1 if a else 0 for a in p.split('/')[:2]) for p in l.split()[1:]]
            faces.setdefault(g, []).append(f)
    return np.array(v), np.array(vt), faces

def tri(faces):
    """Tứ giác -> tam giác, mỗi góc là (đỉnh, uv)."""
    out = []
    for f in faces:
        for i in range(1, len(f) - 1): out.append((f[0], f[i], f[i + 1]))
    return np.array(out)

def read_target(name):
    rows = [l.split() for l in open(f'{MH}/targets/{name}.target', encoding='utf-8') if l[0] not in '#\n"']
    a = np.array(rows, dtype=float).reshape(-1, 4)
    return a[:, 0].astype(int), a[:, 1:4]

def read_mhclo(path):
    scale, refs, dele, mode = {}, [], set(), None
    for l in open(path, encoding='utf-8'):
        p = l.split()
        if not p or p[0].startswith('#'): continue
        if p[0] in ('x_scale', 'y_scale', 'z_scale'): scale[p[0][0]] = (int(p[1]), int(p[2]), float(p[3]))
        elif p[0] == 'verts': mode = 'v'
        elif p[0] == 'delete_verts': mode = 'd'
        elif mode == 'v' and re.match(r'^\d', p[0]):
            refs.append((int(p[0]), 0, 0, 1, 0, 0, 0, 0, 0) if len(p) == 1 else tuple(int(x) for x in p[:3]) + tuple(float(x) for x in p[3:9]))
        elif mode == 'd':
            k = 0
            while k < len(p):
                if k + 2 < len(p) and p[k + 1] == '-': dele.update(range(int(p[k]), int(p[k + 2]) + 1)); k += 3
                else: dele.add(int(p[k])); k += 1
    r = np.array(refs)
    return scale, r[:, :3].astype(int), r[:, 3:6], r[:, 6:9], dele

def fit(clo, V):
    scale, idx, w, off, _ = clo
    s = np.array([abs(V[a, i] - V[b, i]) / d for i, (a, b, d) in enumerate(scale[k] for k in 'xyz')])
    return (V[idx] * w[..., None]).sum(1) + off * s

# ---------- bộ xương rút gọn ----------

BONES = ['pelvis', 'spine', 'chest', 'neck', 'head'] + [b + s for s in 'LR' for b in ('clav', 'sh', 'arm', 'fore', 'hand')] + [b + s for s in 'LR' for b in ('thigh', 'shin', 'foot', 'toe')]
PARENT = dict(pelvis=None, spine='pelvis', chest='spine', neck='chest', head='neck')
for s in 'LR':
    PARENT.update({f'clav{s}': 'chest', f'sh{s}': f'clav{s}', f'arm{s}': f'clav{s}', f'fore{s}': f'arm{s}', f'hand{s}': f'fore{s}',
                   f'thigh{s}': 'pelvis', f'shin{s}': f'thigh{s}', f'foot{s}': f'shin{s}', f'toe{s}': f'foot{s}'})
HEADS = dict(spine='spine04', chest='spine02', neck='neck01', head='head')
for s in 'LR':
    HEADS.update({f'clav{s}': f'clavicle.{s}', f'sh{s}': f'upperarm01.{s}', f'arm{s}': f'upperarm01.{s}', f'fore{s}': f'lowerarm01.{s}', f'hand{s}': f'wrist.{s}',
                  f'thigh{s}': f'upperleg01.{s}', f'shin{s}': f'lowerleg01.{s}', f'foot{s}': f'foot.{s}', f'toe{s}': f'toe2-1.{s}'})

def short_bone(n):
    s = n[-1] if n[-2:] in ('.L', '.R') else ''
    b = n[:-2] if s else n
    if b in ('root', 'pelvis'): return 'pelvis'
    if b in ('spine05', 'spine04', 'spine03'): return 'spine'
    if b in ('spine02', 'spine01', 'breast'): return 'chest'
    if b.startswith('neck'): return 'neck'
    for k, r in (('clavicle', 'clav'), ('shoulder', 'sh'), ('upperarm', 'arm'), ('lowerarm', 'fore'), ('wrist', 'hand'), ('metacarpal', 'hand'), ('finger', 'hand'),
                 ('upperleg', 'thigh'), ('lowerleg', 'shin'), ('foot', 'foot'), ('toe', 'toe')):
        if b.startswith(k): return r + s
    return 'head'

def rot(axis, ang):
    x, y, z = axis / np.linalg.norm(axis)
    K = np.array([[0, -z, y], [z, 0, -x], [-y, x, 0]])
    return np.eye(3) + np.sin(ang) * K + (1 - np.cos(ang)) * K @ K

def quat(R):
    """Ma trận xoay -> (x, y, z, w)."""
    w = np.sqrt(max(0, 1 + np.trace(R))) / 2
    if w > 1e-3: q = np.array([R[2, 1] - R[1, 2], R[0, 2] - R[2, 0], R[1, 0] - R[0, 1], 4 * w * w]) / (4 * w)
    else:
        i = int(np.argmax(np.diag(R))); j, k = (i + 1) % 3, (i + 2) % 3
        t = np.sqrt(1 + R[i, i] - R[j, j] - R[k, k]); q = np.zeros(4)
        q[i] = t / 2; q[3] = (R[k, j] - R[j, k]) / (2 * t); q[j] = (R[j, i] + R[i, j]) / (2 * t); q[k] = (R[k, i] + R[i, k]) / (2 * t)
    return (q / np.linalg.norm(q)).round(6).tolist()

unit = lambda a: a / np.linalg.norm(a)
def frame(a, b):
    a = unit(a); b = unit(b - a * (a @ b))
    return np.stack([a, b, np.cross(a, b)], 1)

def normals(V, T):
    n = np.zeros_like(V)
    c = np.cross(V[T[:, 1]] - V[T[:, 0]], V[T[:, 2]] - V[T[:, 0]])
    for i in range(3): np.add.at(n, T[:, i], c)
    return n / np.maximum(1e-12, np.linalg.norm(n, axis=1, keepdims=True))

# ---------- atlas dùng chung cho tóc, giày, mắt, lông mày ----------

SLOT = {'short01': (0, 0, 1024), 'ponytail01': (1024, 0, 1024), 'braid01': (0, 1024, 1024), 'shoes05': (1024, 1024, 512), 'short02': (1536, 1024, 512),
        'eye': (1024, 1536, 256), 'eyebrow001': (1280, 1536, 256), 'eyebrow010': (1536, 1536, 256), 'eyebrow012': (1792, 1536, 256), 'eyelashes02': (1024, 1792, 256)}
SRC = {k: f'{PACK}/hair/{k}/{k}_diffuse.png' for k in ('short01', 'ponytail01', 'braid01', 'short02')}
SRC.update({k: f'{PACK}/eyebrows/{k}/{k}.png' for k in ('eyebrow001', 'eyebrow010', 'eyebrow012')})
SRC.update(shoes05=f'{PACK}/clothes/shoes05/shoes05_diffuse.png', eye=f'{MH}/eyes/materials/brown_eye.png', eyelashes02=f'{PACK}/eyelashes/eyelashes02/eyelashes02.png')
ASIZE = 2048

def build_atlas():
    atlas = Image.new('RGBA', (ASIZE, ASIZE))
    for k, (x, y, s) in SLOT.items():
        im = np.asarray(Image.open(SRC[k]).convert('RGBA').resize((s, s), Image.LANCZOS)).astype(float)
        a = im[..., 3:] / 255
        if k in ('shoes05', 'eye'): im[..., 3] = 255
        else:
            # tô màu trung bình vào vùng trong suốt để mép tóc không viền sáng; tóc đưa về xám để nhuộm sau
            g = im[..., :3].mean(-1, keepdims=True); m = (g * a).sum() / max(1, a.sum())
            g = np.clip(g * (105 / max(20, m)), 0, 255) if k in ('short01', 'short02', 'ponytail01', 'braid01') else g
            m = (g * a).sum() / max(1, a.sum()); im[..., :3] = g * a + m * (1 - a)
        if k == 'shoes05':
            g = im[..., :3].mean(-1, keepdims=True); im[..., :3] = np.clip((g / 255) ** .75 * 300, 26, 250)
        atlas.paste(Image.fromarray(im.astype('uint8'), 'RGBA'), (x, y))
    atlas.save(f'{OUT}/parts.webp', quality=86, method=6, exact=True)

def remap(uv, k):
    x, y, s = SLOT[k]
    u = np.clip(uv, 0, 1)
    return np.stack([(x + u[:, 0] * s) / ASIZE, (y + (1 - u[:, 1]) * s) / ASIZE], 1)

# ---------- dựng một người ----------

@functools.lru_cache
def load_base():
    V, VT, G = read_obj(f'{MH}/3dobjs/base.obj')
    skel = json.load(open(f'{MH}/rigs/default.mhskel'))
    W = json.load(open(f'{MH}/rigs/default_weights.mhw'))['weights']
    return V, VT, G, skel, W

def islands(n, tri):
    """Nhãn thành phần liên thông của lưới (mỗi mảng UV là một thành phần)."""
    lab = np.arange(n); e = np.concatenate([tri[:, [0, 1]], tri[:, [1, 2]]])
    while True:
        m = np.minimum(lab[e[:, 0]], lab[e[:, 1]]); new = lab.copy()
        np.minimum.at(new, e[:, 0], m); np.minimum.at(new, e[:, 1], m); new = new[new]
        if (new == lab).all(): return lab
        lab = new


def coarse(P, N, idx, cell, keep=None):
    """Lưới rút gọn: gộp các đỉnh cùng ô vào một đỉnh có sẵn, chỉ sinh thêm chỉ số."""
    tri = np.asarray(idx).reshape(-1, 3); P = np.asarray(P)
    # hướng pháp tuyến nằm trong khóa để môi, mí mắt không bị gộp với mặt trong
    axis = np.abs(N).argmax(1); face = axis * 2 + (N[np.arange(len(N)), axis] > 0); c = np.broadcast_to(cell, len(P))
    key = np.column_stack([np.floor(P / c[:, None]).astype(int), islands(len(P), tri), np.where(c < .015, face, 0)])
    _, inv = np.unique(key, axis=0, return_inverse=True); inv = inv.reshape(-1)
    mid = np.zeros((inv.max() + 1, 3)); np.add.at(mid, inv, P); mid /= np.bincount(inv)[:, None]
    order = np.lexsort((((P - mid[inv]) ** 2).sum(1), inv)); rep = order[np.unique(inv[order], return_index=True)[1]]
    m = rep[inv]
    if keep is not None: m = np.where(keep, np.arange(len(P)), m)
    t = m[tri]; t = t[(t[:, 0] != t[:, 1]) & (t[:, 1] != t[:, 2]) & (t[:, 0] != t[:, 2])]
    return np.unique(t, axis=0) if len(t) else t


def shape(a):
    """Thân người theo mô tả a -> như deform()."""
    s, m, l = a['sex'], a['mus'], a['lean']
    mw = {'maxmuscle': (m - .5) * 2, 'averagemuscle': 2 - 2 * m}
    ww = {'minweight': l, 'averageweight': 1 - l}
    T = [(f'macrodetails/{r}-{s}-young', w) for r, w in a['race'].items()]
    T += [(f'macrodetails/universal-{s}-young-{x}-{y}', p * q) for x, p in mw.items() for y, q in ww.items()]
    T += [(f'macrodetails/height/{s}-young-maxmuscle-{y}-maxheight', a['tall'] * q) for y, q in ww.items()]
    T += [(f'macrodetails/proportions/{s}-young-maxmuscle-{y}-idealproportions', .8 * q) for y, q in ww.items()]
    for k, w in a['face'].items(): T += [(k.replace('{s}', x), w) for x in ('lr' if '{s}' in k else 'l')]
    return deform([(t, w) for t, w in T if w > 1e-3], a.get('curl', 1))


def deform(T, curl=1):
    """Thân gốc cộng các target [(tên, tỉ lệ)] -> đỉnh (tay đã nắm hờ), trọng số 23 xương, vị trí khớp."""
    V, VT, G, skel, W = load_base()
    V = V.copy()
    for t, w in T:
        if w:
            i, d = read_target(t); V[i] += d * w

    joints = {k: V[i].mean(0) for k, i in skel['joints'].items()}
    head = lambda b: joints[skel['bones'][b]['head']]
    tail = lambda b: joints[skel['bones'][b]['tail']]

    # --- nắm hờ bàn tay: cong các đốt ngón ngay trong dáng gốc ---
    P = V.copy()
    for side in 'LR':
        for f in range(1, 6):
            b = [f'finger{f}-{k}.{side}' for k in (1, 2, 3)]
            d1, d3 = unit(tail(b[0]) - head(b[0])), unit(tail(b[2]) - head(b[2]))
            ax = np.cross(d1, d3)
            if f == 1: ax, ang = ax, (8, 22, 25)
            else: ang = [k * curl for k in (42, 52, 34)]
            R, t = np.eye(3), np.zeros(3)
            for bn, an in zip(b, ang):
                p = head(bn); r = rot(ax, np.radians(an)); t = R @ (p - r @ p) + t; R = R @ r
                for i, w in W.get(bn, []): P[i] += w * ((R @ V[i] + t) - V[i])
    V = P

    # --- gộp trọng số xương ---
    WM = np.zeros((len(V), len(BONES)))
    for b, lst in W.items():
        c = BONES.index(short_bone(b))
        for i, w in lst: WM[i, c] += w
    WM /= WM.sum(1, keepdims=True)

    J = {b: head(HEADS[b]) for b in BONES if b != 'pelvis'}
    J['pelvis'] = (J['thighL'] + J['thighR']) / 2
    return V, WM, J


def align_mats(J):
    """Phép xoay đưa tay chân ở dáng gốc về thẳng đứng, để góc khớp nào cũng tính từ một mốc."""
    out = {}
    for sd in 'LR':
        ua, fa = J[f'fore{sd}'] - J[f'arm{sd}'], J[f'hand{sd}'] - J[f'fore{sd}']
        h = np.cross(ua, fa); C = frame(np.array([0, -1., 0]), np.array([-1., 0, 0]))
        out[f'arm{sd}'] = C @ frame(ua, h).T; out[f'fore{sd}'] = C @ frame(fa, h).T
        X = np.array([1., 0, 0]); L = frame(np.array([0, -1., 0]), X)
        out[f'thigh{sd}'] = L @ frame(J[f'shin{sd}'] - J[f'thigh{sd}'], X).T; out[f'shin{sd}'] = L @ frame(J[f'foot{sd}'] - J[f'shin{sd}'], X).T
        d = J[f'toe{sd}'] - J[f'foot{sd}']; out[f'foot{sd}'] = rot(np.array([0, 1., 0]), -np.arctan2(d[0], d[2]) * .8)
    return out


def build(name):
    a = ATHLETES[name]; s = a['sex']
    _, VT, G, *_ = load_base()
    V, WM, J = shape(a)

    # --- toạ độ may đo: (ngang, dọc, trước/sau, dọc đùi) không phụ thuộc cỡ người ---
    tG = {k: tri(G[k]) for k in ('body', 'helper-tights')}
    NB, NC = normals(V, tG['body'][..., 0]), normals(V, tG['helper-tights'][..., 0])
    hipY, neckY, shX = J['pelvis'][1], J['neck'][1], abs(J['armL'][0])
    def fitting(P, N, w):
        u, v = P[:, 0] / shX, (P[:, 1] - hipY) / (neckY - hipY)
        leg = np.full(len(P), -1.)
        for sd in 'LR':
            h, k = J[f'thigh{sd}'], J[f'shin{sd}']; d = k - h
            q = ((P - h) @ d) / (d @ d); mine = (P[:, 0] > 0) == (sd == 'L'); leg = np.where(mine, q, leg)
        return np.stack([u, v, np.tanh(N[:, 2] * 3), leg], 1)
    ia = [BONES.index(b + x) for b in ('arm', 'fore', 'hand') for x in 'LR']; il = [BONES.index(b + x) for b in ('shin', 'foot', 'toe') for x in 'LR']; ih = [BONES.index('head')]
    hole = (.87, .42, .17) if s == F else (.80, .47, .30)
    def inside(fv, w, pad):
        """> 0 là nằm trong bộ đồ, giống hệt công thức trong shader (src/athlete.js). Áo nữ khoét nách nông hơn."""
        u, v, z = np.abs(fv[:, 0]), fv[:, 1], fv[:, 2]
        arm = np.hypot((u - 1.16) / hole[1], (v - hole[0]) / hole[2]) - 1
        if s == F: arm = np.minimum(arm, (1.04 - u) * 2 + 4 * np.maximum(0, .5 - v))
        front = 1 - np.hypot(u / .50, (v - 1.04) / .25); back = 1 - np.hypot(u / .50, (v - 1.06) / .15)
        neck = -(back + (front - back) * np.clip(z * .5 + .5, 0, 1))
        return np.minimum.reduce([arm, neck, (.62 - fv[:, 3]) * 1.2]) - pad

    fb = fitting(V, NB, WM); fc = fitting(V, NC, WM)
    body = tG['body']; clo = tG['helper-tights']
    limb = WM[:, ia].sum(1) > .55; far = (WM[:, il].sum(1) > .5) | (WM[:, ih].sum(1) > .2)
    # da: bỏ phần khuất dưới đồ và trong giày
    shoe = read_mhclo(f'{PACK}/clothes/shoes05/shoes05.mhclo')
    hidden = (inside(fb, WM, .035) > 0) & ~limb & ~far
    hidden[[i for i in shoe[4] if i < len(V)]] = True
    body = body[~hidden[body[..., 0]].all(1)]
    # vải: giữ các mặt có ít nhất một đỉnh trong vùng may
    keep = (inside(fc, WM, -.12) > 0) & ~(WM[:, ia].sum(1) > .8) & ~far
    clo = clo[keep[clo[..., 0]].any(1) & ~far[clo[..., 0]].any(1)]

    # chia nhỏ lưới vải một lần rồi đẩy ra ngoài da, để cơ bắp không đâm thủng áo
    ids, inv = np.unique(clo[..., 0], return_inverse=True); ct = inv.reshape(-1, 3)
    cP, cW, cF = V[ids], WM[ids], fc[ids]
    e = np.sort(ct[:, [[0, 1], [1, 2], [2, 0]]].reshape(-1, 2), 1); ue, ei = np.unique(e, axis=0, return_inverse=True); ei = ei.reshape(-1, 3) + len(ids)
    cP, cW, cF = (np.concatenate([q, q[ue].mean(1)]) for q in (cP, cW, cF))
    ct = np.concatenate([np.stack(t, 1) for t in ((ct[:, 0], ei[:, 0], ei[:, 2]), (ei[:, 0], ct[:, 1], ei[:, 1]), (ei[:, 2], ei[:, 1], ct[:, 2]), (ei[:, 0], ei[:, 1], ei[:, 2]))])
    near = np.unique(tG['body'][..., 0]); crotch = (np.abs(fb[:, 0]) < .62) & (fb[:, 1] > -.34) & (fb[:, 1] < .08)
    near = near[~(far[near] | crotch[near] | limb[near] & (np.abs(V[near, 0]) > shX * 1.4))]; B = V[near]
    for _ in range(2):
        cN = normals(cP, ct); push = np.zeros(len(cP))
        for k in range(0, len(cP), 400):
            D = B[None] - cP[k:k + 400, None]; h = np.einsum('ijk,ik->ij', D, cN[k:k + 400]); lat = np.sqrt(np.maximum(0, (D ** 2).sum(-1) - h * h))
            same = cN[k:k + 400] @ NB[near].T > .35  # bỏ qua da quay hướng khác, như đùi bên kia
            push[k:k + 400] = np.where((lat < .26) & (np.abs(h) < .5) & same, h - lat * .12, -1).max(1)
        # trải đều độ đẩy sang các đỉnh kề cho mặt vải phẳng
        need = np.maximum(0, push + .06); acc, cnt = need.copy(), np.ones(len(cP))
        for a0, b0 in ((0, 1), (1, 2), (2, 0)):
            for p_, q_ in ((a0, b0), (b0, a0)): np.add.at(acc, ct[:, p_], need[ct[:, q_]]); np.add.at(cnt, ct[:, p_], 1)
        cP = cP + cN * np.maximum(need, acc / cnt)[:, None]
    # là phẳng vải ở vùng hông trước
    flat = (np.abs(cF[:, 0]) < .55) & (cF[:, 1] > -.30) & (cF[:, 1] < .10)
    for _ in range(14):
        acc, cnt = np.zeros_like(cP), np.zeros(len(cP))
        for a0, b0 in ((0, 1), (1, 2), (2, 0)):
            for p_, q_ in ((a0, b0), (b0, a0)): np.add.at(acc, ct[:, p_], cP[ct[:, q_]]); np.add.at(cnt, ct[:, p_], 1)
        cP = np.where(flat[:, None], cP * .4 + .6 * acc / np.maximum(1, cnt)[:, None], cP)
    cN = normals(cP, ct); cF = np.where(np.arange(4) == 2, np.tanh(cN[:, 2:3] * 3), cF)

    # --- phụ kiện ---
    parts = [('shoes05', f'{PACK}/clothes/shoes05/shoes05', 1), ('eye', f'{MH}/eyes/low-poly/low-poly', 0), (a['brow'], f"{PACK}/eyebrows/{a['brow']}/{a['brow']}", 2), ('eyelashes02', f'{PACK}/eyelashes/eyelashes02/eyelashes02', 2)]
    if a.get('hair'): parts.append((a['hair'], f"{PACK}/hair/{a['hair']}/{a['hair']}", 3))
    EP, EN, EU, EW, EK, EI = [], [], [], [], [], []; base = 0
    for slot, path, kind in parts:
        c = read_mhclo(path + '.mhclo'); _, vt, fc_ = read_obj(path + '.obj'); t = tri([f for g in fc_.values() for f in g])
        pv = fit(c, V); wv = (WM[c[1]] * c[2][..., None]).sum(1); wv = np.clip(wv, 0, None); wv /= wv.sum(1, keepdims=True)
        if kind: wv = wv if kind == 1 else np.eye(len(BONES))[[4] * len(pv)] if slot not in ('ponytail01', 'braid01') else wv
        if kind == 0: wv = np.eye(len(BONES))[[4] * len(pv)]
        nv = normals(pv, t[..., 0])
        key, inv = np.unique(t.reshape(-1, 2), axis=0, return_inverse=True)
        EP.append(pv[key[:, 0]]); EN.append(nv[key[:, 0]]); EU.append(remap(vt[key[:, 1]], slot)); EW.append(wv[key[:, 0]]); sock = (vt[key[:, 1], 0] > .72) & (vt[key[:, 1], 1] < .17); EK.append(np.where((kind == 1) & sock, 4, kind)); EI.append(inv.reshape(-1) + base); base += len(key)
    ground = EP[0][:, 1].min()
    # da đầu dưới chân tóc nhuộm tối để không lộ da qua kẽ tóc
    scalp = np.ones((len(V), 4))
    if a.get('hair'):
        hv = EP[-1]; hi = np.where((WM[:, ih].sum(1) > .5) & (np.arange(len(V)) < 13380) & (V[:, 1] > J['head'][1] + .55))[0]
        d = np.array([np.sqrt(((hv - V[i]) ** 2).sum(1).min()) for i in hi]); k = np.clip((.30 - d) / .16, 0, 1)[:, None]
        # chừa vùng trán: mặt hướng ra trước và thấp hơn chân tóc
        top = V[hi, 1].max(); face = np.clip((NB[hi, 2] - .15) / .3, 0, 1) * np.clip((top - .38 - V[hi, 1]) / .12, 0, 1)
        k = k * (1 - face)[:, None]
        scalp[hi, :3] = 1 - k * (1 - np.array([.10, .085, .08]))

    # áo lót thể thao của nữ: sơn thẳng lên da, để nhìn từ bên hông hay lúc vung tay cũng kín
    if s == F: scalp[(fb[:, 1] > .42) & (fb[:, 1] < .76) & ~limb & ~far & (WM[:, ih].sum(1) < .05), :3] = .03

    def pack(t, uv, N):
        key, inv = np.unique(t.reshape(-1, 2), axis=0, return_inverse=True)
        return V[key[:, 0]], N[key[:, 0]], uv[key[:, 1]], WM[key[:, 0]], inv.reshape(-1), key[:, 0]
    bp, bn, bu, bw, bi, bk = pack(body, VT, NB)
    bu = np.stack([bu[:, 0], 1 - bu[:, 1]], 1)

    # --- hướng chuẩn: tay buông thẳng, chân thẳng đứng ---
    align = {k: quat(R) for k, R in align_mats(J).items()}

    # --- ghi file ---
    top = V[tG['body'][..., 0]].reshape(-1, 3)[:, 1].max()
    org = np.array([0, ground, 0]); size = a['height'] / (top - ground); mm = lambda p: (p - org) * size
    blobs, meta = [], {}; off = 0
    def put(k, arr, dt):
        nonlocal off
        b = np.ascontiguousarray(arr.astype(dt)).tobytes(); b += b'\0' * (-len(b) % 4); meta[k] = [off, int(arr.size)]; blobs.append(b); off += len(b)
    def top4(w):
        i = np.argsort(-w, 1)[:, :4]; x = np.take_along_axis(w, i, 1); x /= x.sum(1, keepdims=True); q = np.round(x * 255); q[:, 0] += 255 - q.sum(1); return i, q
    full = {}; low = {}  # mỗi nhóm có hai bộ chỉ số nối nhau: đủ chi tiết, rồi rút gọn
    def group(k, p, n, w, idx, cell, keep=None, **extra):
        far = coarse(mm(p), n, idx, cell, keep); full[k] = len(idx); low[k] = far.size; idx = np.concatenate([idx, far.reshape(-1)])
        put(k + 'P', mm(p), 'f4'); put(k + 'N', np.pad(np.round(n * 127), ((0, 0), (0, 1))), 'i1')
        i, q = top4(w); put(k + 'J', i, 'u1'); put(k + 'W', q, 'u1'); put(k + 'I', idx, 'u2')
        for e, (arr, dt) in extra.items(): put(k + e, arr, dt)
    group('s', bp, bn, bw, bi, np.where(bw[:, ih].sum(1) > .5, .0085, .024), U=(bu, 'f4'), C=(np.round(scalp[bk] * 255), 'u1'))
    group('c', cP, cN, cW, ct.reshape(-1), .028, F=(cF, 'f4'))
    group('e', np.concatenate(EP), np.concatenate(EN), np.concatenate(EW), np.concatenate(EI), .02, ~np.isin(np.concatenate(EK), (1, 4)), U=(np.concatenate(EU), 'f4'), K=(np.concatenate(EK), 'u1'))
    info = dict(name=name, skin=a['skin'], tone=a.get('tone', (1, 1, 1)), hair=a.get('hair'), sex=s, height=a['height'], bones=BONES,
                parent=[BONES.index(PARENT[b]) if PARENT[b] else -1 for b in BONES], joints=[mm(J[b]).round(5).tolist() for b in BONES], align=align, full=full, **(dict(hole=hole) if s == F else {}), data=meta)
    js = json.dumps(info, separators=(',', ':')).encode(); js += b' ' * (-len(js) % 4)
    open(f'{OUT}/{name}.bin', 'wb').write(struct.pack('<I', len(js)) + js + b''.join(blobs))
    return name, info['height'], a['skin'], len(bi) // 3, len(ct), sum(map(len, EI)) // 3, sum(low.values()) // 3, VT[body.reshape(-1, 2)[:, 1]].reshape(-1, 3, 2), align['armL']

def build_skin(skin, uvs):
    """Chỉ giữ vùng da còn lộ ra; mọi chỗ khác tô phẳng bằng màu da trung bình."""
    import glob
    im = Image.open(glob.glob(f'{PACK}/skins/{skin}/*.png')[0]).convert('RGB'); S = im.size[0]
    mask = Image.new('L', (S, S)); d = ImageDraw.Draw(mask)
    for t in uvs: d.polygon([(x * S, (1 - y) * S) for x, y in t], fill=255)
    mask = mask.filter(ImageFilter.MaxFilter(13)); px = np.asarray(im)[np.asarray(mask) > 0]
    flat = Image.new('RGB', (S, S), tuple(int(c) for c in np.median(px, 0)))
    flat.paste(im, mask=mask)
    flat.save(f'{OUT}/{skin}.webp', quality=84, method=6)

if __name__ == '__main__':
    os.makedirs(OUT, exist_ok=True)
    with ProcessPoolExecutor(6) as ex:
        # --mesh: chỉ dựng lại lưới (nhanh), giữ nguyên texture đã có
        mesh_only = '--mesh' in sys.argv
        at = None if mesh_only else ex.submit(build_atlas); skins = {}
        # có ghi tên thì chỉ dựng lại những người đó, ví dụ: --mesh lan amara
        for name, h, skin, ns, nc, ne, nl, uvs, al in ex.map(build, [n for n in ATHLETES if n in sys.argv[2:]] or ATHLETES):
            skins.setdefault(skin, []).append(uvs); print(f'{name:8s} cao {h:.2f} m  tam giác: da {ns}, đồ {nc}, phụ kiện {ne}; bản rút gọn {nl}')
        if not mesh_only:
            for f in [ex.submit(build_skin, k, np.concatenate(u)) for k, u in skins.items()]: f.result()
            at.result()
    print('tổng', round(sum(os.path.getsize(f'{OUT}/{f}') for f in os.listdir(OUT)) / 1e6, 1), 'MB')
