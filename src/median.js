import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { Mesher, rgb } from './mesher.js';
import { unpack } from './road.js';
import { canvas, paintGeo } from './kit.js';
import { photo } from './photo.js';

// Dải phân cách. Cả thành phố chỉ có ba cỡ, mỗi cỡ dựng kỹ một mẫu rồi lặp lại dọc đường:
// Dải hẹp có lan can, dải vừa và rộng có mặt cỏ. Cây và bụi trên dải dùng các điểm đã ghi trong bản đồ.

const NARROW = 0;
export const ISLE = 3; // đảo cây giữa hai lượt đường, vẽ phẳng trong city.js
export const THANH_NIEN_DIVIDER = 4; // chân đỏ trắng, lan can thấp trên đường Thanh Niên
const HALF = [0.35, 1.5, 2.3, 0, 0.19];
const LIP = 0.2; // bó vỉa cao hơn mặt đường
const STEP = 90; // mét cho một khúc lưới

/** Chia đều đường gấp khúc ra từng mét, kèm hướng đi. */
function walk(p) {
  const out = [];
  let left = 0;
  for (let i = 1; i < p.length; i++) {
    const [a, b] = [p[i - 1], p[i]];
    const l = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (l < 1e-3) continue;
    const u = [(b[0] - a[0]) / l, (b[1] - a[1]) / l];
    for (; left < l; left += 1) out.push({ x: a[0] + u[0] * left, z: a[1] + u[1] * left, u });
    left -= l;
  }
  return out;
}

/** Mặt cắt [[lệch ngang, cao, sáng]...] kéo dọc theo một mép; side: mép trái hay phải. */
function sweep(m, line, side, half, cut, color, alternate) {
  for (let i = 1; i < line.length; i++) {
    const [a, b] = [line[i - 1], line[i]];
    const at = (q, [o, y]) => [q.x - q.u[1] * (half - o) * side, y, q.z + q.u[0] * (half - o) * side];
    for (let j = 1; j < cut.length; j++) {
      const [e, f] = [cut[j - 1], cut[j]];
      const [dx, dy] = [f[0] - e[0], f[1] - e[1]];
      const l = Math.hypot(dx, dy);
      const n = [-a.u[1] * side * (dy / l), dx / l, a.u[0] * side * (dy / l)];
      const [p, q, r, s] = [at(a, e), at(b, e), at(b, f), at(a, f)];
      const tint = alternate && i % 2 ? alternate : color;
      const c = tint.map((v) => v * ((e[2] + f[2]) / 2));
      const uv = [i % 40, j * 0.2, (i % 40) + 1, j * 0.2 + l];
      m.quad(...(side > 0 ? [q, p, s, r] : [p, q, r, s]), n, side > 0 ? [uv[2], uv[1], uv[0], uv[3]] : uv, c);
    }
  }
}

/** Đầu dải bo tròn. */
function nose(m, q, k, half, h, wide, color, soil) {
  const N = 10;
  const at = (i, r, y) => {
    const a = (i / N) * Math.PI - Math.PI / 2;
    const [f, s] = [Math.cos(a) * r * k, Math.sin(a) * r];
    return [q.x + q.u[0] * f - q.u[1] * s, y, q.z + q.u[1] * f + q.u[0] * s];
  };
  for (let i = 0; i < N; i++) {
    const out = at(i + 0.5, 1, 0);
    const n = [out[0] - q.x, 0, out[2] - q.z];
    const turn = (l) => (k > 0 ? l.toReversed() : l);
    m.quad(...turn([at(i, half, 0), at(i + 1, half, 0), at(i + 1, half, h), at(i, half, h)]), n, [0, 0, 0.3, 0.2], color.map((v) => v * 0.8));
    m.quad(...turn([at(i, half, h), at(i + 1, half, h), at(i + 1, half - wide, h), at(i, half - wide, h)]), [0, 1, 0], [0, 0, 0.3, 0.2], color);
    if (soil) soil.quad(...turn([at(i, half - wide, h - 0.05), at(i + 1, half - wide, h - 0.05), [q.x, h - 0.05, q.z], [q.x, h - 0.05, q.z]]), [0, 1, 0], [0, 0, 0.4, 0.4], [0.2, 0.25, 0.1]);
  }
}

export function buildMedians(tiles, data) {
  const stone = new THREE.MeshLambertMaterial({ map: photo.beton, vertexColors: true });
  const turf = new THREE.MeshLambertMaterial({ map: photo.grass, vertexColors: true });
  const steel = new THREE.MeshLambertMaterial({ side: THREE.DoubleSide, alphaTest: 0.35, alphaToCoverage: true, map: canvas(256, 128, (x, w, h) => {
    x.clearRect(0, 0, w, h);
    const tube = (a, b, c, d, up) => {
      const g = up ? x.createLinearGradient(a, 0, a + c, 0) : x.createLinearGradient(0, b, 0, b + d);
      g.addColorStop(0, '#8d9599'); g.addColorStop(0.4, '#f1f3f1'); g.addColorStop(1, '#7c8489');
      x.fillStyle = g;
      x.fillRect(a, b, c, d);
    };
    for (let i = 0; i < 12; i++) tube((i + 0.5) * (w / 12) - 3, 14, 6, h - 14, true);
    tube(0, 6, w, 11);
    tube(0, h - 24, w, 9);
    tube(0, 0, 13, h, true);
  }, true) });
  const [grey, pale, green] = ['#c9c5ba', '#d9d2bf', '#8a9a62'].map(rgb);
  const red = rgb('#a84138');

  for (const l of data.medians) {
    const kind = l[0];
    if (kind === ISLE) continue;
    const half = HALF[kind];
    const all = walk(unpack(l, 1));
    for (let from = 0; from < all.length - 2; from += STEP) {
      const line = all.slice(from, from + STEP + 1);
      if (line.length < 2) continue;
      const c = line[line.length >> 1];
      const m = new Mesher(c.x, c.z);
      const top = new Mesher(c.x, c.z);
      const bars = new Mesher(c.x, c.z);
      const ends = [from ? null : [line[0], -1], from + STEP + 1 >= all.length ? [line.at(-1), 1] : null].filter(Boolean);
      if (kind === NARROW || kind === THANH_NIEN_DIVIDER) {
        const painted = kind === THANH_NIEN_DIVIDER;
        const h = painted ? 0.21 : 0.34;
        const cut = [[0, 0, 0.6], [0.04, 0.12, 0.9], [painted ? 0.07 : 0.16, h, 1], [half, h, 1]];
        for (const side of [-1, 1]) sweep(m, line, side, half, cut, pale, painted ? red : undefined);
        const cap = painted ? half : half - 0.12;
        for (const [q, k] of ends) nose(m, q, k, cap, h, cap, pale);
        for (let i = 2; i < line.length; i += 2) {
          const [a, b] = [line[i - 2], line[i]];
          const top = painted ? 0.66 : 1.12;
          bars.quad([a.x, h - 0.02, a.z], [b.x, h - 0.02, b.z], [b.x, top, b.z], [a.x, top, a.z], [-a.u[1], 0.3, a.u[0]]);
        }
      } else {
        const cut = [[0, 0, 0.55], [0, LIP - 0.03, 0.85], [0.03, LIP, 1.05], [0.17, LIP, 1], [0.17, LIP - 0.06, 0.6]];
        for (const side of [-1, 1]) sweep(m, line, side, half, cut, grey);
        for (const [q, k] of ends) nose(m, q, k, half, LIP, 0.17, grey, top);
        for (let i = 1; i < line.length; i++) {
          const [a, b] = [line[i - 1], line[i]];
          const at = (q, s) => [q.x - q.u[1] * (half - 0.17) * s, LIP - 0.05, q.z + q.u[0] * (half - 0.17) * s];
          const k = top.n;
          top.quad(at(a, 1), at(b, 1), at(b, -1), at(a, -1), [0, 1, 0], [0, 0, 1, 1], green);
          for (let j = 0; j < 4; j++) { top.uv[(k + j) * 2] = (top.pos[(k + j) * 3] + c.x) / 3; top.uv[(k + j) * 2 + 1] = (top.pos[(k + j) * 3 + 2] + c.z) / 3; }
        }
      }
      const g = new THREE.Group();
      for (const [mesh, mat, cast] of [[m, stone, true], [top, turf, false], [bars, steel, true]]) {
        if (!mesh.n) continue;
        const o = new THREE.Mesh(mesh.geometry(), mat);
        o.position.set(c.x, 0, c.z);
        o.castShadow = cast;
        o.receiveShadow = true;
        g.add(o);
      }
      tiles.push({ x: c.x, z: c.z, r: STEP * 0.6, g, far: 280 });
    }
  }
}

/** Ba cọc chống quanh cây mới trồng, buộc vào một khung gỗ ngang thân. */
export function stakes() {
  const wood = '#8a6a4c';
  const parts = [];
  const pole = (a, b, r) => {
    const v = new THREE.Vector3(...b).sub(new THREE.Vector3(...a));
    const g = new THREE.CylinderGeometry(r, r, v.length(), 6).applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), v.clone().normalize()));
    parts.push(paintGeo(g.translate((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2), wood));
  };
  const ring = [0, 1, 2].map((i) => { const a = i * 2.094 + 0.3; return [Math.cos(a), Math.sin(a)]; });
  ring.forEach(([c, s], i) => {
    pole([c * 0.78, 0, s * 0.78], [c * 0.13, 1.75, s * 0.13], 0.032);
    const [e, f] = ring[(i + 1) % 3];
    pole([c * 0.4, 1.22, s * 0.4], [e * 0.4, 1.22, f * 0.4], 0.026);
  });
  return mergeGeometries(parts);
}
