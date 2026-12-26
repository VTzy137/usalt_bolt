"""Dựng khung người tùy chỉnh cho nhân vật của người chơi -> public/me/.

    pip install numpy pillow scipy
    python tools/build_mannequin.py <thư mục dữ liệu MakeHuman>

Khác với build_athletes.py (mỗi người một lưới cố định), ở đây xuất một khung chung rồi các "hướng biến đổi":
gầy, đầy, cơ bắp, chân dài, tuổi, từng kiểu mặt, mắt, mũi, miệng. Game cộng chúng lại theo lựa chọn của người chơi
(src/mannequin.js), nên chiều cao và cân nặng đổi tới đâu người thay đổi tới đó.

body.bin         phần chung cho nam và nữ: lưới da, vải, giày, mắt, lông mày, mũ, trọng số xương
nam.bin nu.bin   vị trí đỉnh, khớp xương của dáng gốc và độ lệch của từng hướng; bảng thể tích để đổi ra kg
hair_*.bin webp  từng kiểu tóc, chọn kiểu nào mới tải kiểu đó

Cần thêm những target sau từ https://github.com/makehumancommunity/makehuman (CC0): universal-*-young-minmuscle-*,
universal-*-young-averagemuscle-maxweight, universal-*-old-averagemuscle-averageweight, asian-*-old, height/ và proportions/
của averagemuscle-averageweight; tóc bob01, bob02, long01 và da middleage_asian_* từ gói makehuman_system_assets (CC0).
"""
import json, os, struct, sys
from concurrent.futures import ProcessPoolExecutor

import numpy as np
from PIL import Image
from scipy.spatial import cKDTree

import build_athletes as B
from build_athletes import BONES, MH, PACK, PARENT, coarse, deform, normals, read_mhclo, read_obj, tri

OUT = os.path.join(os.path.dirname(__file__), '..', 'public', 'me')
SEX = {'nam': 'male', 'nu': 'female'}
HAIR = ['short01', 'short02', 'short03', 'short04', 'ponytail01', 'braid01', 'bob01', 'bob02', 'long01']
LOOSE = ('ponytail01', 'braid01', 'long01')  # tóc dài đi theo cả cổ, lưng chứ không dính cứng vào đầu
BROWS = ['eyebrow010', 'eyebrow001', 'eyebrow012']
SHOES = ['shoes05', 'shoes02']


def base_of(s):
    return {f'macrodetails/asian-{s}-young': 1, f'macrodetails/universal-{s}-young-averagemuscle-averageweight': 1,
            f'macrodetails/proportions/{s}-young-averagemuscle-averageweight-idealproportions': .4, 'head/head-oval': .4}


def morphs_of(s):
    u = lambda m, w: f'macrodetails/universal-{s}-young-{m}muscle-{w}weight'
    mid = {u('average', 'average'): -1}
    both = lambda k, w: {k.replace('*', x): w for x in 'lr'}
    face = {'head/head-oval': -.4}
    body = dict(
        thin1={u('average', 'min'): 1, **mid}, thin2={u('min', 'min'): 1, **mid}, fat1={u('average', 'max'): 1, **mid}, fat2={u('min', 'max'): 1, **mid},
        muscle={u('max', 'average'): 1, **mid},
        tall={f'macrodetails/height/{s}-young-averagemuscle-averageweight-maxheight': .5, f'macrodetails/height/{s}-young-averagemuscle-averageweight-minheight': -.5},
        old={f'macrodetails/asian-{s}-old': 1, f'macrodetails/asian-{s}-young': -1, f'macrodetails/universal-{s}-old-averagemuscle-averageweight': 1, **mid},
    )
    head = dict(
        face1={**face, 'head/head-round': .9, 'head/head-fat-incr': .35, 'chin/chin-height-decr': .25},  # tròn
        face2={**face, 'head/head-square': .8, 'chin/chin-width-incr': .5},  # vuông
        face3={**face, 'head/head-rectangular': .7, 'head/head-scale-vert-incr': .4},  # dài
        face4={**face, 'head/head-invertedtriangular': .7, 'chin/chin-width-decr': .5},  # cằm thon
        face5={**face, 'head/head-diamond': .7, **both('cheek/*-cheek-bones-incr', .7), 'chin/chin-prominent-incr': .2},  # gò má cao
        eye1={**both('eyes/*-eye-epicanthus-in', .9), **both('eyes/*-eye-height2-decr', .5)},  # một mí
        eye2={**both('eyes/*-eye-scale-incr', .5), **both('eyes/*-eye-height2-incr', .5), **both('eyes/*-eye-epicanthus-out', .4)},  # to tròn
        nose1={'nose/nose-scale-depth-incr': .5, 'nose/nose-width2-decr': .4, 'nose/nose-hump-incr': .2},  # cao
        nose2={'nose/nose-scale-horiz-incr': .5, 'nose/nose-flaring-incr': .3, 'nose/nose-scale-depth-decr': .3},  # bè
        mouth1={'mouth/mouth-upperlip-volume-decr': .6, 'mouth/mouth-lowerlip-volume-decr': .6},  # mỏng
        mouth2={'mouth/mouth-upperlip-volume-incr': .6, 'mouth/mouth-lowerlip-volume-incr': .6, 'mouth/mouth-scale-horiz-incr': .2},  # đầy
    )
    return body, head


def mix(*parts):
    out = {}
    for p, k in parts:
        for t, w in p.items(): out[t] = out.get(t, 0) + w * k
    return list(out.items())


# ---------- ghi file ----------

class Pack:
    def __init__(self): self.blobs, self.meta, self.off = [], {}, 0

    def put(self, k, arr, dt):
        b = np.ascontiguousarray(np.asarray(arr).astype(dt)).tobytes()
        self.meta[k] = [self.off, int(np.asarray(arr).size), dt]
        b += b'\0' * (-len(b) % 4); self.blobs.append(b); self.off += len(b)

    def shift(self, k, d, sparse):
        """Độ lệch lưu bằng số nguyên 16 bit; phần chỉ đụng tới khuôn mặt thì chỉ ghi những đỉnh có dịch."""
        q = float(np.abs(d).max() / 32767) or 1.0
        if sparse:
            i = np.where(np.abs(d).max(1) > 2e-3)[0]; self.put(k + '@', i, 'u2'); d = d[i]
        self.put(k, np.round(d / q), 'i2'); return q

    def save(self, name, **info):
        js = json.dumps(dict(**info, data=self.meta), separators=(',', ':')).encode(); js += b' ' * (-len(js) % 4)
        open(f'{OUT}/{name}.bin', 'wb').write(struct.pack('<I', len(js)) + js + b''.join(self.blobs))
        print(f'{name}.bin', round(os.path.getsize(f'{OUT}/{name}.bin') / 1024), 'KB')


def top4(w):
    i = np.argsort(-w, 1)[:, :4]; x = np.take_along_axis(w, i, 1); x /= x.sum(1, keepdims=True)
    q = np.round(x * 255); q[:, 0] += 255 - q.sum(1); return i, q


# ---------- tọa độ may đo, giống src/mannequin.js ----------

def fitting(P, N, J):
    hipY, neckY, shX = J['pelvis'][1], J['neck'][1], abs(J['armL'][0])
    leg = np.full(len(P), -1.)
    for sd in 'LR':
        h, k = J[f'thigh{sd}'], J[f'shin{sd}']; d = k - h
        leg = np.where((P[:, 0] > 0) == (sd == 'L'), ((P - h) @ d) / (d @ d), leg)
    v = (P[:, 1] - hipY) / (neckY - hipY); t = np.clip((v - .72) / .14, 0, 1); t = t * t * (3 - 2 * t)  # trên vai thì trước sau tính theo vị trí cho cổ áo tròn trịa
    return np.stack([P[:, 0] / shX, v, np.tanh(N[:, 2] * 3) * (1 - t) + np.tanh((P[:, 2] - J['armL'][2]) * 1.8) * t, leg], 1)


def limbs(P, WM, J):
    """Dọc tay: 0 ở thân, từ 0,14 ở đầu vai tới 1 ở khuỷu, 2 ở cổ tay. Dọc chân: 0 ở háng, 1 ở gối, 2 ở cổ chân."""
    arm, leg = np.zeros(len(P)), np.zeros(len(P))
    w = lambda *n: WM[:, [BONES.index(b + s) for b in n for s in 'LR']].sum(1)
    on = np.clip((w('sh', 'arm', 'fore', 'hand') - .25) / .4, 0, 1)
    for sd in 'LR':
        mine = (P[:, 0] > 0) == (sd == 'L')
        for out, a, b, c in ((arm, 'arm', 'fore', 'hand'), (leg, 'thigh', 'shin', 'foot')):
            p, q, r = J[a + sd], J[b + sd], J[c + sd]; u, v = q - p, r - q
            t, k = ((P - p) @ u) / (u @ u), ((P - q) @ v) / (v @ v)
            near = np.clip(t, 0, 1) * (.86 if a == 'arm' else 1) + (.14 if a == 'arm' else 0)
            out[mine] = np.where(t < 1, near, 1 + np.clip(k, 0, 1))[mine]
    return np.stack([arm * on, leg], 1)


def inside(fv, lim, hem, sleeve, neck, pad=0):
    u, v, z = np.abs(fv[:, 0]), fv[:, 1], fv[:, 2]
    arm = (sleeve - lim[:, 0]) * 2.2 if sleeve else np.minimum(np.hypot((u - 1.16) / .47, (v - .80) / .30) - 1, (.12 - lim[:, 0]) * 2.2)
    r, f, b = neck; u = u - .5 * np.maximum(0, v - .96)
    front = 1 - np.hypot(u / r, np.minimum(v - 1.04, 0) / f); back = 1 - np.hypot(u / r, np.minimum(v - 1.06, 0) / b)
    return np.minimum.reduce([arm, -(back + (front - back) * np.clip(z * .5 + .5, 0, 1)), (hem - lim[:, 1]) * 1.2]) - pad


SINGLET, TEE = (.50, .25, .15), (.37, .16, .09)


def wrap(V, WM, J, clo, NB, near):
    """Vải: chia nhỏ lưới một lần rồi đẩy ra ngoài da, như build() trong build_athletes.py nhưng phủ cả tay chân."""
    ids, inv = np.unique(clo, return_inverse=True); ct = inv.reshape(-1, 3)
    e = np.sort(ct[:, [[0, 1], [1, 2], [2, 0]]].reshape(-1, 2), 1); ue, ei = np.unique(e, axis=0, return_inverse=True); ei = ei.reshape(-1, 3) + len(ids)
    P, W = (np.concatenate([q[ids], q[ids][ue].mean(1)]) for q in (V, WM))
    ct = np.concatenate([np.stack(t, 1) for t in ((ct[:, 0], ei[:, 0], ei[:, 2]), (ei[:, 0], ct[:, 1], ei[:, 1]), (ei[:, 2], ei[:, 1], ct[:, 2]), (ei[:, 0], ei[:, 1], ei[:, 2]))])
    def spread(x):
        acc, cnt = np.zeros_like(x), np.zeros(len(x))
        for a, b in ((0, 1), (1, 2), (2, 0)):
            for p, q in ((a, b), (b, a)): np.add.at(acc, ct[:, p], x[ct[:, q]]); np.add.at(cnt, ct[:, p], 1)
        return acc, cnt
    tree = cKDTree(V[near])
    for _ in range(2):
        N = normals(P, ct); _, k = tree.query(P, 48); D = V[near][k] - P[:, None]
        h = np.einsum('ijk,ik->ij', D, N); lat = np.sqrt(np.maximum(0, (D ** 2).sum(-1) - h * h)); same = np.einsum('ijk,ik->ij', NB[near][k], N) > .35
        need = np.maximum(0, np.where((lat < .26) & (np.abs(h) < .5) & same, h - lat * .12, -1).max(1) + .06)
        acc, cnt = spread(need); P = P + N * np.maximum(need, (need + acc) / (1 + cnt))[:, None]
    f = fitting(P, normals(P, ct), J); flat = (np.abs(f[:, 0]) < .55) & (f[:, 1] > -.30) & (f[:, 1] < .10)
    for _ in range(14):
        acc, cnt = spread(P); P = np.where(flat[:, None], P * .4 + .6 * acc / np.maximum(1, cnt)[:, None], P)
    return P, W, ct


def clip_parts(slot, path, kind, WM, solid):
    """Phụ kiện bám vào thân: mỗi đỉnh nhớ ba đỉnh thân, tỉ lệ và độ lệch, nên thân đổi thì nó đổi theo."""
    clo = read_mhclo(path + '.mhclo'); _, vt, g = read_obj(path + '.obj'); t = tri([f for q in g.values() for f in q])
    scale, idx, w, off, _ = clo
    wv = np.eye(len(BONES))[[BONES.index('head')] * len(idx)] if solid else (WM[idx] * w[..., None]).sum(1)
    wv = np.clip(wv, 0, None); wv /= wv.sum(1, keepdims=True)
    key, inv = np.unique(t.reshape(-1, 2), axis=0, return_inverse=True)
    return dict(idx=idx, w=w, off=off, scale=[scale[k] for k in 'xyz'], weld=key[:, 0], uv=vt[key[:, 1]], W=wv[key[:, 0]], index=inv.reshape(-1), slot=slot, kind=kind)


def place(c, V):
    s = np.array([abs(V[a, i] - V[b, i]) / d for i, (a, b, d) in enumerate(c['scale'])])
    return (V[c['idx']] * c['w'][..., None]).sum(1) + c['off'] * s


def put_part(pk, k, c, V, uv, cell, keep=None):
    n = len(c['idx']); P = place(c, V)[c['weld']]; N = normals(place(c, V), c['weld'][c['index'].reshape(-1, 3)])[c['weld']]
    low = coarse(P * .1, N, c['index'], cell, keep); i, q = top4(c['W'])
    pk.put(k + 'I', np.concatenate([c['index'], low.reshape(-1)]), 'u2'); pk.put(k + 'B', c['idx'], 'u2')
    pk.put(k + 'M', c['w'][:, :2], 'f4'); pk.put(k + 'O', c['off'], 'f4'); pk.put(k + 'S', c['weld'], 'u2'); pk.put(k + 'U', uv, 'f4'); pk.put(k + 'J', i, 'u1'); pk.put(k + 'W', q, 'u1')
    return dict(n=n, scale=[[int(a), int(b), float(d)] for a, b, d in c['scale']], full=len(c['index']))


def skin_image(name, uvs):
    B.OUT = OUT; B.build_skin(name, uvs)


def hair_image(k):
    """Ảnh tóc xám trung tính, để màu nhuộm nào cũng lên đúng."""
    im = np.asarray(Image.open([f'{PACK}/hair/{k}/{f}' for f in os.listdir(f'{PACK}/hair/{k}') if f.endswith('_diffuse.png')][0]).convert('RGBA').resize((768, 768), Image.LANCZOS)).astype(float)
    a = im[..., 3:] / 255; g = im[..., :3].mean(-1, keepdims=True); m = (g * a).sum() / max(1, a.sum()); g = np.clip(g * (105 / max(20, m)), 0, 255); m = (g * a).sum() / max(1, a.sum())
    im[..., :3] = g * a + m * (1 - a); Image.fromarray(im.astype('uint8'), 'RGBA').save(f'{OUT}/hair_{k}.webp', quality=82, method=6, exact=True)


def shoe_image():
    im = np.asarray(Image.open(f'{PACK}/clothes/shoes02/shoes02_diffuse.png').convert('RGB').resize((512, 512), Image.LANCZOS)).astype(float).mean(-1, keepdims=True)
    Image.fromarray(np.repeat(np.clip((im / 255) ** .7 * 330, 26, 250), 3, 2).astype('uint8')).save(f'{OUT}/shoes02.webp', quality=82, method=6)


def main():
    os.makedirs(OUT, exist_ok=True)
    _, VT, G, *_ = B.load_base()
    body, clo = tri(G['body']), tri(G['helper-tights'])[..., 0]
    ref = {k: deform(mix((base_of(s), 1))) for k, s in SEX.items()}
    WM = ref['nam'][1]; w = lambda *n: WM[:, [BONES.index(b) for b in n]].sum(1)
    head, foot, hand = w('head'), w('footL', 'footR', 'toeL', 'toeR'), w('handL', 'handR')

    # --- da: bỏ hẳn chỗ mặc gì cũng che và phần nằm trong giày ---
    hidden = np.ones(len(WM), bool)
    for V, _, J in ref.values():
        N = normals(V, body[..., 0]); hidden &= (inside(fitting(V, N, J), limbs(V, WM, J), .46, 0, SINGLET, .13) > .15 * np.clip((fitting(V, N, J)[:, 1] - .78) / .1, 0, 1)) & (head < .2)
    parts = [clip_parts(k, f'{PACK}/clothes/{k}/{k}', 1, WM, False) for k in SHOES]
    parts += [clip_parts('eye', f'{MH}/eyes/low-poly/low-poly', 0, WM, True), clip_parts('eyelashes02', f'{PACK}/eyelashes/eyelashes02/eyelashes02', 2, WM, True)]
    parts += [clip_parts(k, f'{PACK}/eyebrows/{k}/{k}', 2, WM, True) for k in BROWS]
    hairs = {k: clip_parts(k, f'{PACK}/hair/{k}/{k}', 3, WM, k not in LOOSE) for k in HAIR}
    shod = set.intersection(*[set(read_mhclo(f'{PACK}/clothes/{k}/{k}.mhclo')[4]) for k in SHOES])
    low = ref['nam'][0][np.unique(body[..., 0]), 1].min()
    hidden[[i for i in shod if i < len(hidden) and ref['nam'][0][i, 1] < low + .80]] = True  # cổ chân thì giữ lại cho tất cổ thấp
    skin = body[~hidden[body[..., 0]].all(1)]
    key, inv = np.unique(skin.reshape(-1, 2), axis=0, return_inverse=True); inv = inv.reshape(-1)

    # --- mũ: phần chỏm đầu phía trên một mặt phẳng nghiêng ra sau ---
    V, _, J = ref['nam']; N = normals(V, body[..., 0]); eye = place(parts[2], V); ey, ez = eye[:, 1].mean(), eye[:, 2].max()
    rim = lambda P, y, z: P[..., 1] - (y + .40 + (P[..., 2] - z) * .16)  # > 0 là trên vành
    cap = body[..., 0][(rim(V[body[..., 0]], ey, ez) > -.12).all(1) & (head[body[..., 0]] > .9).all(1)]

    # --- những đỉnh thân cần mang theo ---
    ring = np.where((limbs(V, WM, J)[:, 0] > 1.80) & (limbs(V, WM, J)[:, 0] < 1.96) & (V[:, 0] > 0) & np.isin(np.arange(len(V)), body[..., 0]))[0]
    all_body = np.unique(body[..., 0]); top, sole = all_body[V[all_body, 1].argmax()], all_body[V[all_body, 1].argmin()]
    need = [key[:, 0], cap.reshape(-1), ring, [top, sole]]
    for c in [*parts, *hairs.values()]: need += [c['idx'][np.abs(c['w']) > 0], c['idx'].reshape(-1), np.array([[a, b] for a, b, _ in c['scale']]).reshape(-1)]
    ids = np.unique(np.concatenate([np.asarray(x).reshape(-1) for x in need])); local = np.full(len(WM), 0); local[ids] = np.arange(len(ids))

    # --- vải ---
    keep = (head < .2) & (hand < .5) & (foot < .5)
    okay = np.zeros(len(WM), bool)
    for V, _, J in ref.values(): okay |= inside(fitting(V, normals(V, clo), J), limbs(V, WM, J), 1.98, 1.97, TEE, -.10) > 0
    clo = clo[okay[clo].any(1) & keep[clo].all(1)]
    near = all_body[(head[all_body] < .5) & (hand[all_body] < .6) & (foot[all_body] < .6)]

    pk = Pack(); V, _, J = ref['nam']; N = normals(V, body[..., 0]); i, q = top4(WM[key[:, 0]])
    seam = np.bincount(key[:, 0])[key[:, 0]] > 1  # đỉnh ở đường nối ảnh da phải giữ nguyên kẻo hở
    far = coarse(V[key[:, 0]] * .1, N[key[:, 0]], inv, np.where(head[key[:, 0]] > .5, .007, .016), seam)
    pk.put('sI', np.concatenate([inv, far.reshape(-1)]), 'u2'); pk.put('sS', local[key[:, 0]], 'u2'); pk.put('sU', np.stack([VT[key[:, 1], 0], 1 - VT[key[:, 1], 1]], 1), 'f4')
    pk.put('sJ', i, 'u1'); pk.put('sW', q, 'u1'); pk.put('sL', limbs(V, WM, J)[key[:, 0]], 'f4')
    cP, cW, ct = wrap(V, WM, J, clo, N, near); i, q = top4(cW); far = coarse(cP * .1, normals(cP, ct), ct.reshape(-1), .018)
    pk.put('cI', np.concatenate([ct.reshape(-1), far.reshape(-1)]), 'u2'); pk.put('cJ', i, 'u1'); pk.put('cW', q, 'u1'); pk.put('cL', limbs(cP, cW, J), 'f4')
    pk.put('capI', local[cap], 'u2'); pk.put('ring', local[ring], 'u2')
    info = {}
    for c in parts:
        solid = c['kind'] != 1; sock = (c['uv'][:, 0] > .72) & (c['uv'][:, 1] < .17) & (c['kind'] == 1)
        c['idx'] = local[c['idx']]; c['scale'] = [(local[a], local[b], d) for a, b, d in c['scale']]
        uv = np.stack([c['uv'][:, 0], 1 - c['uv'][:, 1]], 1) if c['slot'] == 'shoes02' else B.remap(c['uv'], c['slot'])
        info[c['slot']] = put_part(pk, c['slot'], c, V[ids], uv, .012, np.full(len(c['weld']), solid) if solid else None)
        if not solid: pk.put(c['slot'] + 'K', sock, 'u1')
    for c in hairs.values(): c['idx'] = local[c['idx']]; c['scale'] = [(local[a], local[b], d) for a, b, d in c['scale']]
    pk.save('body', bones=BONES, parent=[BONES.index(PARENT[b]) if PARENT[b] else -1 for b in BONES], parts=info, full=dict(s=len(inv), c=int(ct.size)), top=int(local[top]), sole=int(local[sole]))

    # --- từng kiểu tóc: lưới, và chỗ da đầu cần nhuộm tối dưới chân tóc ---
    scalp = np.where((head > .5) & np.isin(np.arange(len(V)), key[:, 0]) & (V[:, 1] > J['head'][1] + .55))[0]
    for k, c in hairs.items():
        hv = place(c, V[ids]); d = cKDTree(hv).query(V[scalp])[0]; dark = np.clip((.30 - d) / .16, 0, 1)
        t = V[scalp, 1].max(); dark *= 1 - np.clip((N[scalp, 2] - .15) / .3, 0, 1) * np.clip((t - .38 - V[scalp, 1]) / .12, 0, 1)
        # tóc phồng bao nhiêu ở vành mũ: mũ, băng đô phải ôm ra ngoài chừng đó
        at = np.abs(rim(hv, ey, ez)) < .25; puff = float(np.percentile(cKDTree(V[scalp]).query(hv[at])[0], 75)) if at.sum() > 5 else 0
        hp = Pack(); hp.put('scalp', local[scalp], 'u2'); hp.put('dark', np.round(dark * 255), 'u1')
        meta = put_part(hp, 'h', c, V[ids], np.stack([c['uv'][:, 0], 1 - c['uv'][:, 1]], 1), .012); hp.save(f'hair_{k}', part=meta, puff=round(puff, 3))

    # --- vị trí của từng giới, cùng độ lệch theo từng hướng ---
    grid_t, grid_m, grid_h, grid_o = np.linspace(-2, 2, 17), (0, 1), (-1, 0, 1), (0, 1)
    for name, s in SEX.items():
        V0, _, J0 = ref[name]; pk = Pack(); bodym, headm = morphs_of(s); base = base_of(s); faces = body[..., 0]
        wear = lambda V, J: wrap(V, WM, J, clo, normals(V, faces), near)[0]
        c0 = wear(V0, J0); pk.put('P', V0[ids], 'f4'); pk.put('C', c0, 'f4'); q, jm, D = {}, {}, {}
        for k, m in {**bodym, **headm}.items():
            V, _, J = deform(mix((base, 1), (m, 1))); D[k] = V - V0; sparse = k in headm
            q[k] = [pk.shift(k, D[k][ids], sparse)] + ([] if sparse else [pk.shift(k + 'C', wear(V, J) - c0, False)])
            jm[k] = np.round([J[b] - J0[b] for b in BONES], 4).tolist()
        # thể tích ứng với chiều cao 1: nhân với (cao)^3 và khối lượng riêng của người thì ra kg
        table = []
        for t in grid_t:
            thin, fat = max(0, -t), max(0, t)
            X = V0 + sum(D[k] * v for k, v in dict(thin1=min(thin, 2 - thin), thin2=max(0, thin - 1), fat1=min(fat, 2 - fat), fat2=max(0, fat - 1)).items())
            for m in grid_m:
                for h in grid_h:
                    for o in grid_o:
                        Y = X + D['muscle'] * m + D['tall'] * h * .4 + D['old'] * o * .5; a, b, c = (Y[faces[:, n]] for n in range(3))
                        table.append(round(float((a * np.cross(b, c)).sum() / 6 / (Y[top, 1] - Y[sole, 1]) ** 3), 6))
        pk.save(name, scale=q, joints=np.round([J0[b] for b in BONES], 4).tolist(), jointShift=jm, volume=table)

    # --- ảnh: da trẻ và trung niên, tóc, giày thứ hai ---
    uvs = VT[skin.reshape(-1, 2)[:, 1]].reshape(-1, 3, 2)
    if '--mesh' in sys.argv: return
    with ProcessPoolExecutor(4) as ex:
        jobs = [ex.submit(skin_image, f'{age}_asian_{s}', uvs) for s in SEX.values() for age in ('young', 'middleage')]
        for j in jobs + [ex.submit(hair_image, k) for k in HAIR] + [ex.submit(shoe_image)]: j.result()
    print('tổng', round(sum(os.path.getsize(f'{OUT}/{f}') for f in os.listdir(OUT)) / 1e6, 1), 'MB')


if __name__ == '__main__':
    main()
