import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { Mesher, rgb, rnd, scatter } from './mesher.js';
import { unpack } from './road.js';
import { canvas, paintGeo } from './kit.js';
import { DENSE, fit, leafCell, photo } from './photo.js';

// Dải phân cách. Cả thành phố chỉ có ba cỡ, mỗi cỡ dựng kỹ một mẫu rồi lặp lại dọc đường:
//   hẹp 0,7 m: gờ bê tông có lan can; vừa 3 m: một hàng cây giữa hai viền cây cắt thấp; rộng 4,6 m: bãi cỏ, luống hoa, cau hoặc bụi tròn.
// Cây to trên dải nằm chung với cây dọc đường (roadside.js). Vị trí từng dải ghi trong public/bacninh.json.

const [NARROW, MIDDLE] = [0, 1];
export const ISLE = 3; // đảo cây giữa hai lượt đường, vẽ phẳng trong city.js
const HALF = [0.35, 1.5, 2.3];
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
function sweep(m, line, side, half, cut, color) {
  for (let i = 1; i < line.length; i++) {
    const [a, b] = [line[i - 1], line[i]];
    const at = (q, [o, y]) => [q.x - q.u[1] * (half - o) * side, y, q.z + q.u[0] * (half - o) * side];
    for (let j = 1; j < cut.length; j++) {
      const [e, f] = [cut[j - 1], cut[j]];
      const [dx, dy] = [f[0] - e[0], f[1] - e[1]];
      const l = Math.hypot(dx, dy);
      const n = [-a.u[1] * side * (dy / l), dx / l, a.u[0] * side * (dy / l)];
      const [p, q, r, s] = [at(a, e), at(b, e), at(b, f), at(a, f)];
      const c = color.map((v) => v * ((e[2] + f[2]) / 2));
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

const lerp = (a, b, t) => a + (b - a) * t;
const card = (w, h, i) => fit(new THREE.PlaneGeometry(w, h), leafCell(i % 4, 0));
const lit = (g, n, k = 1) => { // lá mỏng: cho mọi đỉnh cùng một hướng sáng
  const c = g.attributes.position.count;
  g.setAttribute('normal', new THREE.Float32BufferAttribute(Array.from({ length: c }, () => n).flat(), 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(new Float32Array(c * 3).fill(k), 3));
  return g.index ? g.toNonIndexed() : g;
};

/** Khối cây cắt tỉa: lõi lá kín, mép trên lởm chởm lá non. len theo trục z. */
function clipped(len, w, h, tufts, size) {
  const parts = [];
  const [u0, v0, u1, v1] = DENSE;
  const put = (g, n, k) => { // cắt đúng tỉ lệ từng mặt khỏi ảnh lá kín (ứng với 1,1 m), không để vân bị kéo dài
    const { width, height } = g.parameters;
    const [a, b] = [Math.min(1, width / 1.1), Math.min(1, height / 1.1)];
    const [x, y] = [rnd() * (1 - a), rnd() * (1 - b)];
    parts.push(lit(fit(g, [lerp(u0, u1, x), lerp(v0, v1, y), lerp(u0, u1, x + a), lerp(v0, v1, y + b)]), n, k));
  };
  put(new THREE.PlaneGeometry(len, h).rotateY(Math.PI / 2).translate(w / 2, h / 2, 0), [0.85, 0.5, 0], 0.72);
  put(new THREE.PlaneGeometry(len, h).rotateY(-Math.PI / 2).translate(-w / 2, h / 2, 0), [-0.85, 0.5, 0], 0.72);
  put(new THREE.PlaneGeometry(w, h).translate(0, h / 2, len / 2), [0, 0.5, 0.85], 0.72);
  put(new THREE.PlaneGeometry(w, h).rotateY(Math.PI).translate(0, h / 2, -len / 2), [0, 0.5, -0.85], 0.72);
  put(new THREE.PlaneGeometry(w, len).rotateX(-Math.PI / 2).translate(0, h, 0), [0, 1, 0], 1);
  for (let i = 0; i < tufts; i++) {
    const x = ((i % 3) - 1) * w * 0.42 + (rnd() - 0.5) * 0.08;
    const g = card(size, size, i).rotateZ(rnd() * 6).rotateX(-0.9 + (rnd() - 0.5) * 0.9).rotateY(rnd() * 6);
    parts.push(lit(g.translate(x, h * (0.86 + rnd() * 0.16), ((i + 0.5) / tufts - 0.5) * len), [x * 0.8, 1, 0], 0.95 + rnd() * 0.25));
  }
  return mergeGeometries(parts);
}

function leaves() {
  const mat = new THREE.MeshLambertMaterial({ map: photo.tree, vertexColors: true, side: THREE.DoubleSide, alphaTest: 0.36, alphaToCoverage: true });
  mat.onBeforeCompile = (sh) => {
    sh.fragmentShader = sh.fragmentShader.replace('#include <normal_fragment_begin>', 'float faceDirection = 1.0;\nvec3 normal = normalize(vNormal);\nvec3 nonPerturbedNormal = normal;');
  };
  mat.customProgramCacheKey = () => 'hedge';
  return mat;
}

// màu nhân với ảnh lá xanh
const RUST = [2.1, 0.42, 1.1]; // cây lá màu nâu đỏ
const BLOOM = [[3.4, 0.5, 0.9], [2.5, 1.35, 0.4], [2.9, 0.95, 2.4]]; // hoa đỏ, vàng, hồng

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
  const edge = []; // viền cây cắt thấp
  const beds = [];
  const flowers = [];
  const shades = [];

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
      if (kind === NARROW) {
        const cut = [[0, 0, 0.6], [0.04, 0.12, 0.9], [0.16, 0.34, 1], [half, 0.34, 1]];
        for (const side of [-1, 1]) sweep(m, line, side, half, cut, pale);
        for (const [q, k] of ends) nose(m, q, k, half - 0.12, 0.34, half - 0.12, pale);
        for (let i = 2; i < line.length; i += 2) {
          const [a, b] = [line[i - 2], line[i]];
          bars.quad([a.x, 0.32, a.z], [b.x, 0.32, b.z], [b.x, 1.12, b.z], [a.x, 1.12, a.z], [-a.u[1], 0.3, a.u[0]]);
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
    if (kind === NARROW) continue;
    const put = (list, q, d, s = 1) => list.push([q.x - q.u[1] * d, LIP - 0.06, q.z + q.u[0] * d, Math.atan2(q.u[0], q.u[1]), s]);
    for (let i = 0; i < all.length - 1; i++) for (const side of [-1, 1]) put(edge, all[i], side * (half - 0.4), 0.95 + rnd() * 0.12);
    if (kind === MIDDLE) {
      // cứ một luống lá đỏ lại một quãng để đất phủ cỏ, như dải ở Lạc Long Quân
      for (let i = 5; i < all.length - 4; i += 1) if (Math.floor(i / 7) % 2) put(beds, all[i], 0, 0.95 + rnd() * 0.15);
    } else {
      for (let i = 6; i < all.length - 6; i += 1) {
        const n = Math.floor(i / 9);
        if (n % 3 !== 1) continue;
        for (const side of [-1, 1]) { put(flowers, all[i], side * 1.15, 0.9 + rnd() * 0.2); shades.push(BLOOM[(n / 3) % 3 | 0]); }
      }
    }
  }

  const leaf = leaves();
  const opt = { size: 100, far: 150, shadow: false };
  scatter(tiles, edge, clipped(1.06, 0.36, 0.36, 5, 0.42), leaf, opt);
  scatter(tiles, beds, clipped(1.04, 1.05, 0.4, 9, 0.5), leaf, { ...opt, tint: () => { const k = 0.8 + rnd() * 0.4; return new THREE.Color(...RUST.map((v) => v * k)); } });
  for (const [i, c] of BLOOM.entries()) scatter(tiles, flowers.filter((_, n) => shades[n] === c), clipped(1.04, 0.6, 0.26, 7, 0.36), leaf, { ...opt, tint: () => { const k = 0.85 + rnd() * 0.3; return new THREE.Color(...BLOOM[i].map((v) => v * k)); } });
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
