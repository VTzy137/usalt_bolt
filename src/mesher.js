import * as THREE from 'three';

// Đồ nghề dựng phố: gom hình thành lưới lớn, trải mặt phẳng dọc đường, rải vật giống nhau hàng loạt.

export const CELL = 300; // cạnh một ô nhà, mét

export const rnd = (() => { // cố định để lần nào vào phố cũng thấy như nhau
  let s = 20260308;
  return () => { s = (s * 16807) % 2147483647; return s / 2147483647; };
})();
export const pick = (l) => l[(rnd() * l.length) | 0];

export const speck = (x, w, h, n, colors, r = 2) => {
  for (let i = 0; i < n; i++) {
    x.fillStyle = pick(colors);
    x.fillRect(rnd() * w, rnd() * h, 0.6 + rnd() * r, 0.6 + rnd() * r);
  }
};

// ---------- gom hình ----------

export class Mesher {
  constructor(ox = 0, oz = 0) {
    Object.assign(this, { ox, oz, pos: [], nor: [], uv: [], col: [], idx: [] });
  }

  get n() { return this.pos.length / 3; }

  /** Bốn góc a b c d ngược chiều kim đồng hồ nhìn từ phía mặt; uv = [u0, v0, u1, v1]. */
  quad(a, b, c, d, n, uv = [0, 0, 1, 1], color = [1, 1, 1]) {
    const k = this.n;
    for (const p of [a, b, c, d]) {
      this.pos.push(p[0] - this.ox, p[1], p[2] - this.oz);
      this.nor.push(...n);
      this.col.push(...color);
    }
    this.uv.push(uv[0], uv[1], uv[2], uv[1], uv[2], uv[3], uv[0], uv[3]);
    this.idx.push(k, k + 1, k + 2, k, k + 2, k + 3);
  }

  tri(a, b, c, n, color = [1, 1, 1]) {
    const k = this.n;
    for (const p of [a, b, c]) {
      this.pos.push(p[0] - this.ox, p[1], p[2] - this.oz);
      this.nor.push(...n);
      this.col.push(...color);
      this.uv.push(p[0] / 3, p[2] / 3);
    }
    this.idx.push(k, k + 1, k + 2);
  }

  /** Hộp xoay theo khung (u, n): tâm đáy c, rộng w theo u, sâu d theo n. */
  box(c, u, n, w, h, d, color, y = 0) {
    const at = (a, b, t) => [c[0] + u[0] * a + n[0] * b, y + t, c[1] + u[1] * a + n[1] * b];
    const W = w / 2;
    const D = d / 2;
    const N = [n[0], 0, n[1]];
    const U = [u[0], 0, u[1]];
    const uv = [0, 0, w / 3, h / 3];
    this.quad(at(-W, D, 0), at(W, D, 0), at(W, D, h), at(-W, D, h), N, uv, color);
    this.quad(at(W, -D, 0), at(-W, -D, 0), at(-W, -D, h), at(W, -D, h), N.map((v) => -v), uv, color);
    this.quad(at(W, D, 0), at(W, -D, 0), at(W, -D, h), at(W, D, h), U, uv, color);
    this.quad(at(-W, -D, 0), at(-W, D, 0), at(-W, D, h), at(-W, -D, h), U.map((v) => -v), uv, color);
    this.quad(at(-W, D, h), at(W, D, h), at(W, -D, h), at(-W, -D, h), [0, 1, 0], uv, color);
  }

  geometry() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    g.setIndex(this.idx);
    g.computeBoundingSphere();
    return g;
  }
}

export const rgb = (hex) => { const c = new THREE.Color(hex); return [c.r, c.g, c.b]; };

/** Dải phẳng chạy dọc theo đường gấp khúc. */
export function ribbon(m, p, half, tile, color) {
  const n = p.length;
  const L = [];
  for (let i = 0; i < n; i++) {
    const a = p[Math.max(0, i - 1)];
    const b = p[Math.min(n - 1, i + 1)];
    const q = p[i];
    let d1 = [q[0] - a[0], q[1] - a[1]];
    let d2 = [b[0] - q[0], b[1] - q[1]];
    if (!i) d1 = d2;
    if (i === n - 1) d2 = d1;
    const l1 = Math.hypot(...d1) || 1;
    const l2 = Math.hypot(...d2) || 1;
    const t = [d1[0] / l1 + d2[0] / l2, d1[1] / l1 + d2[1] / l2];
    const l = Math.hypot(...t) || 1;
    const cos = Math.max(0.5, l / 2);
    const r = [(-t[1] / l) * (half / cos), (t[0] / l) * (half / cos)];
    L.push([[q[0] - r[0], 0, q[1] - r[1]], [q[0] + r[0], 0, q[1] + r[1]]]);
    if (cos < 0.97 || !i || i === n - 1) disc(m, q, half, tile, color);
  }
  const base = m.n;
  for (const [a, b] of L) for (const v of [a, b]) flat(m, v[0], v[2], tile, color);
  for (let i = 0; i < n - 1; i++) {
    const k = base + i * 2;
    m.idx.push(k, k + 1, k + 2, k + 2, k + 1, k + 3);
  }
}
export function flat(m, x, z, tile, color) {
  m.pos.push(x - m.ox, 0, z - m.oz);
  m.nor.push(0, 1, 0);
  m.uv.push(x / tile, z / tile);
  m.col.push(...color);
}
export function disc(m, [x, z], r, tile, color, sides = 14) {
  const k = m.n;
  flat(m, x, z, tile, color);
  for (let i = 0; i < sides; i++) flat(m, x + Math.cos((i / sides) * Math.PI * 2) * r, z + Math.sin((i / sides) * Math.PI * 2) * r, tile, color);
  for (let i = 0; i < sides; i++) m.idx.push(k, k + 1 + ((i + 1) % sides), k + 1 + i);
}
export function polygon(m, p, tile, color) {
  const pts = p.map(([x, z]) => new THREE.Vector2(x, z));
  if (pts.length > 3 && pts[0].distanceTo(pts.at(-1)) < 0.2) pts.pop();
  if (pts.length < 3) return;
  const k = m.n;
  const cw = THREE.ShapeUtils.area(pts) < 0;
  if (cw) pts.reverse();
  for (const q of pts) flat(m, q.x, q.y, tile, color);
  for (const [a, b, c] of THREE.ShapeUtils.triangulateShape(pts, [])) m.idx.push(k + a, k + c, k + b);
}

/** Sơn vạch đứt dọc đường, chỉ ở chỗ open cho phép; off = 0 là vạch liền. */
export function dashes(m, p, color, w, on, off, open) {
  let at = 0;
  for (let i = 1; i < p.length; i++) {
    const a = p[i - 1];
    const b = p[i];
    const l = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (l < 0.1) continue;
    const t = [(b[0] - a[0]) / l, (b[1] - a[1]) / l];
    const put = (s0, s1) => {
      const [x, z] = [a[0] + (t[0] * (s0 + s1)) / 2, a[1] + (t[1] * (s0 + s1)) / 2];
      if (open(x, z)) bar(m, x, z, t, s1 - s0, w, color);
    };
    for (let s = -at; s < l; s += on + off) if (s + on > 0) put(Math.max(0, s), Math.min(l, s + on));
    at = (at + l) % (on + off);
  }
}
export function bar(m, x, z, t, len, w, color) {
  const k = m.n;
  for (const [a, b] of [[-1, -1], [-1, 1], [1, -1], [1, 1]]) flat(m, x + (t[0] * a * len) / 2 - (t[1] * b * w) / 2, z + (t[1] * a * len) / 2 + (t[0] * b * w) / 2, 1, color);
  m.idx.push(k, k + 1, k + 2, k + 2, k + 1, k + 3);
}

const ofs = new THREE.Object3D();
/** list: [x, y, z, yaw, scale]. Scale là số hoặc bộ [x, y, z]. */
export function scatter(tiles, list, geo, mat, { shadow = true, tint = null, size = CELL, far } = {}) {
  const cells = new Map();
  for (const p of list) {
    const k = `${Math.floor(p[0] / size)},${Math.floor(p[2] / size)}`;
    if (!cells.has(k)) cells.set(k, []);
    cells.get(k).push(p);
  }
  for (const [k, l] of cells) {
    const [i, j] = k.split(',').map(Number);
    const cx = (i + 0.5) * size;
    const cz = (j + 0.5) * size;
    const m = new THREE.InstancedMesh(geo, mat, l.length);
    m.position.set(cx, 0, cz);
    l.forEach(([x, y, z, yaw = 0, s = 1], n) => {
      ofs.position.set(x - cx, y, z - cz);
      ofs.rotation.set(0, yaw, 0);
      if (Array.isArray(s)) ofs.scale.set(...s);
      else ofs.scale.setScalar(s);
      ofs.updateMatrix();
      m.setMatrixAt(n, ofs.matrix);
      if (tint) m.setColorAt(n, tint(n, l[n]));
    });
    m.computeBoundingSphere();
    m.castShadow = shadow;
    if (geo.userData.shade) { // tán lá: bóng đổ chỉ cần phần đầu của lưới, đỡ một nửa công vẽ
      m.onBeforeShadow = () => geo.setDrawRange(0, geo.userData.shade);
      m.onAfterShadow = () => geo.setDrawRange(0, Infinity);
    }
    const { center, radius } = m.boundingSphere;
    tiles.push({ x: cx + center.x, z: cz + center.z, r: radius, g: m, far });
  }
}
