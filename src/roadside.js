import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { Mesher, rgb, rnd, scatter } from './mesher.js';
import { unpack } from './road.js';
import { canvas, paintGeo } from './kit.js';
import { stakes } from './median.js';
import { BARK, DENSE, FROND, LIME, STEM, fit, leafCell, photo } from './photo.js';

// Những thứ đứng dọc đường: cây, tường rào, cột điện, đèn giao thông, cầu bắc ngang đầu.
// Chỗ đặt nằm trong public/bacninh.json, ở đây chỉ lo hình dáng.

// ---------- cây ----------

const tint = (g, k = 1) => {
  g.setAttribute('color', new THREE.Float32BufferAttribute(new Float32Array(g.attributes.position.count * 3).fill(k), 3));
  return g.index ? g.toNonIndexed() : g;
};

/** Thân cây bọc vỏ chụp thật: ghép từng khúc cho vân không bị kéo giãn; gốc quét vôi trắng như ngoài phố. */
function trunkGeo(h, r, { cell = BARK, lime = 1.15, sides = 7 } = {}) {
  const wide = (y) => r * (1.12 - 0.5 * (y / h) + 0.25 * Math.max(0, 1 - y / 0.5) ** 2);
  const parts = [];
  for (let y = 0, i = 0; y < h - 0.01; i++) {
    const to = y < lime ? lime : Math.min(h, y + 1.7);
    const g = fit(new THREE.CylinderGeometry(wide(to), wide(y), to - y, sides, 1, true), y < lime ? LIME : i % 2 ? cell : [cell[0], cell[3], cell[2], cell[1]]);
    parts.push(tint(g.translate(0, (y + to) / 2, 0)));
    y = to;
  }
  return parts;
}

/** Cành: nối từ thân tỏa ra tán, nhìn thấy qua kẽ lá. */
function limb(from, to, r) {
  const v = new THREE.Vector3(...to).sub(new THREE.Vector3(...from));
  const g = fit(new THREE.CylinderGeometry(r * 0.4, r, v.length(), 5, 1, true), BARK);
  g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), v.clone().normalize()));
  return tint(g.translate(from[0] + v.x / 2, from[1] + v.y / 2, from[2] + v.z / 2), 0.8);
}

/** Lá tụ ở đầu cành, chừa khoảng trống bên trong tán. Bụi chỉ có cành sát đất. */
function treeGeo({ trunk, spread, rise, branches, cards, size, stem = 0.12 }) {
  const parts = trunk ? trunkGeo(trunk + rise * 0.40, stem, { lime: Math.min(1, trunk * 0.4) }) : [];
  for (let i = 0; i < branches; i++) {
    const a = i * 2.39996;
    const reach = spread * (0.38 + rnd() * 0.64);
    const tip = [Math.cos(a) * reach, trunk + rise * (0.40 + 0.60 * rnd()), Math.sin(a) * reach];
    if (trunk) {
      const fork = [tip[0] * 0.46, tip[1] - rise * 0.27, tip[2] * 0.46];
      parts.push(limb([0, trunk * (0.78 + rnd() * 0.34), 0], fork, stem * 0.47));
      parts.push(limb(fork, tip, stem * 0.22));
    }
    for (let j = 0; j < cards; j++) {
      const width = size * (0.68 + rnd() * 0.62);
      const nx = Math.cos(a + j * 1.5);
      const nz = Math.sin(a + j * 1.5);
      const g = fit(new THREE.PlaneGeometry(width, width * 0.83), leafCell((i + j) % 4, 0)).rotateZ(rnd() * 6);
      g.lookAt(new THREE.Vector3(nx, 0.3 + rnd() * 0.95, nz));
      const y = Math.max(width * 0.41, tip[1] + (rnd() - 0.5) * size);
      g.translate(tip[0] + nx * width * 0.34, y, tip[2] + nz * width * 0.34);
      g.setAttribute('normal', new THREE.Float32BufferAttribute(Array.from({ length: 4 }, () => [nx * 0.75, 0.68, nz * 0.75]).flat(), 3));
      parts.push(tint(g, 0.85 + rnd() * 0.28));
    }
  }
  return mergeGeometries(parts);
}

/** Bụi cắt tròn: lõi lá kín, bên ngoài lởm chởm vài cụm lá cho khỏi nhẵn như quả bóng. */
function ballGeo() {
  const parts = [tint(fit(new THREE.SphereGeometry(0.56, 12, 8).translate(0, 0.56, 0), DENSE), 0.9)];
  for (let i = 0; i < 12; i++) {
    const y = 0.95 - (1.5 * (i + 0.5)) / 12;
    const a = i * 2.39996;
    const q = Math.sqrt(1 - y * y);
    const dir = new THREE.Vector3(Math.cos(a) * q, y, Math.sin(a) * q);
    const g = fit(new THREE.PlaneGeometry(0.8, 0.8), leafCell(i % 4, 0)).rotateZ(rnd() * 6);
    g.lookAt(dir);
    g.translate(dir.x * 0.55, 0.56 + dir.y * 0.55, dir.z * 0.55);
    g.setAttribute('normal', new THREE.Float32BufferAttribute(Array.from({ length: 4 }, () => [dir.x, dir.y * 0.8 + 0.35, dir.z]).flat(), 3));
    parts.push(tint(g, 0.8 + 0.25 * y));
  }
  return mergeGeometries(parts).scale(1, 0.58, 1);
}

/** Cau vua: thân nhẵn, chùm lá dài rủ xuống. */
function palmGeo() {
  const parts = trunkGeo(6.4, 0.2, { cell: STEM, lime: 0 });
  const neck = paintGeo(fit(new THREE.CylinderGeometry(0.1, 0.16, 1, 7).translate(0, 6.7, 0), STEM), '#a9d06a');
  parts.push(neck);
  const N = 10;
  for (let i = 0; i < N; i++) {
    const g = fit(new THREE.PlaneGeometry(1.35, 3.1, 1, 5).translate(0, 1.55, 0), FROND);
    const p = g.attributes.position;
    const lift = 0.5 + (i % 3) * 0.32;
    for (let j = 0; j < p.count; j++) { // uốn cong lá rủ ra ngoài
      const t = p.getY(j) / 3.1;
      p.setXYZ(j, p.getX(j), 7.1 + Math.sin(lift + 0.5) * 2.4 * t - 2.6 * t * t * (1.5 - lift * 0.5), Math.cos(lift) * 3 * t);
    }
    g.rotateY((i / N) * Math.PI * 2);
    g.setAttribute('normal', new THREE.Float32BufferAttribute(Array.from({ length: p.count * 3 }, (_, j) => (j % 3 === 1 ? 1 : 0)), 3));
    parts.push(tint(g));
  }
  return mergeGeometries(parts);
}

/** Bàng Đài Loan: tán xòe thành từng tầng ngang. */
function tierGeo() {
  const parts = trunkGeo(5.4, 0.075, { lime: 0 });
  [[2.1, 1.3], [2.9, 1.65], [3.7, 1.55], [4.45, 1.25], [5.2, 0.75]].forEach(([y, r], f) => {
    const n = r > 1.4 ? 5 : r > 1 ? 4 : 3;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * 6.283 + f * 0.7;
      const out = r * (0.5 + rnd() * 0.25);
      if (r > 1 && i % 2) parts.push(limb([0, y - 0.25, 0], [Math.cos(a) * r, y + 0.12, Math.sin(a) * r], 0.028));
      // cụm lá lệch cao thấp, nghiêng mỗi cụm một kiểu cho tầng không phẳng như cái đĩa
      const g = fit(new THREE.PlaneGeometry(1.26, 1.16), leafCell(i % 4, 0)).rotateZ(rnd() * 6).rotateX(-Math.PI / 2 - 0.35 + rnd() * 0.85).rotateY(Math.PI / 2 - a).translate(Math.cos(a) * out, y + (rnd() - 0.35) * 0.6, Math.sin(a) * out);
      g.setAttribute('normal', new THREE.Float32BufferAttribute([0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0], 3));
      parts.push(tint(g, 1.05));
    }
  });
  return mergeGeometries(parts);
}

function leafMaterial(map) {
  const mat = new THREE.MeshLambertMaterial({ map, vertexColors: true, side: THREE.DoubleSide, alphaTest: 0.36, alphaToCoverage: true });
  mat.onBeforeCompile = (sh) => { // lá mỏng: hai mặt sáng như nhau; ở xa lá nhỏ hơn điểm ảnh thì bù cho tán khỏi trụi
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <normal_fragment_begin>', 'float faceDirection = 1.0;\nvec3 normal = normalize(vNormal);\nvec3 nonPerturbedNormal = normal;')
      .replace('#include <map_fragment>', '#include <map_fragment>\nvec2 px = fwidth(vMapUv * vec2(textureSize(map, 0)));\ndiffuseColor.a *= 1.0 + 0.28 * max(0.0, log2(max(px.x, px.y)));');
  };
  mat.customProgramCacheKey = () => 'leaf';
  return mat;
}

/** Loại cây khớp với tools/bacninh_look.py: tán lớn, vừa, nhỏ, cau vua, bàng Đài Loan, bụi cắt tròn, bụi dại. */
export function buildTrees(tiles, data, blocked) {
  const leaf = leafMaterial(photo.tree);
  const kinds = [
    [treeGeo({ trunk: 3.4, spread: 3.2, rise: 4.2, branches: 8, cards: 4, size: 2.3, stem: 0.23 }), leaf],
    [treeGeo({ trunk: 2.65, spread: 2.05, rise: 3.2, branches: 6, cards: 3, size: 1.6 }), leaf],
    [treeGeo({ trunk: 1.75, spread: 1.42, rise: 1.85, branches: 5, cards: 2, size: 1.15, stem: 0.07 }), leaf],
    [palmGeo(), leafMaterial(photo.palm)],
    [tierGeo(), leaf],
    [ballGeo(), leaf],
    [treeGeo({ trunk: 0, spread: 0.53, rise: 0.52, branches: 5, cards: 2, size: 0.49 }), leaf],
  ];
  const spots = kinds.map(() => []);
  const T = data.trees;
  for (let i = 0; i < T.length; i += 3) {
    const [x, z, k] = [T[i] / 10, T[i + 1] / 10, T[i + 2]];
    if (k >= 5 || !blocked(x, z)) spots[k].push([x, 0, z, rnd() * 6, 0.61 + rnd() * 0.64]);
  }
  // cây non trên dải phân cách và trong công viên: một phần còn cọc chống
  scatter(tiles, spots[2].filter((_, i) => i % 4 === 0), stakes(), new THREE.MeshLambertMaterial({ vertexColors: true }), { far: 110, shadow: false });
  spots.forEach((l, k) => l.length && scatter(tiles, l, ...kinds[k], { far: k > 4 ? 200 : undefined }));
}

export function buildLakeDetails(tiles, data) {
  const solid = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide });
  const stone = (w, h, d, color, x, y, z, tilt = 0) =>
    paintGeo(new RoundedBoxGeometry(w, h, d, 1, 0.025).rotateX(tilt).translate(x, y, z), color);
  const seats = [[], []];
  for (let i = 0; i < data.seats.length; i += 3) {
    const variant = i % 9 === 0 ? 1 : 0;
    seats[variant].push([data.seats[i] / 10, 0, data.seats[i + 1] / 10, data.seats[i + 2] * Math.PI / 180]);
  }
  scatter(tiles, seats[0], mergeGeometries([
    stone(1.64, 0.085, 0.46, '#b5b1a7', 0, 0.47, 0),
    stone(1.59, 0.27, 0.074, '#bbb7ac', 0, 0.76, -0.205, -0.11),
    ...[-0.61, 0.61].flatMap((x) => [
      stone(0.15, 0.065, 0.38, '#8d8e85', x, 0.036, 0),
      stone(0.12, 0.40, 0.32, '#9c9b92', x, 0.24, 0, -0.06),
      stone(0.10, 0.37, 0.084, '#9b9a90', x, 0.65, -0.19, -0.11),
    ]),
  ]), solid, { far: 170 });
  scatter(tiles, seats[1], mergeGeometries([
    stone(1.58, 0.10, 0.47, '#a6a8a2', 0, 0.46, 0),
    ...[-0.56, 0.56].map((x) => stone(0.19, 0.42, 0.33, '#9a9e98', x, 0.21, 0)),
  ]), solid, { far: 170 });
  const leaves = [[], [], []];
  for (let i = 0; i < data.lotus.length; i += 2) {
    leaves[(i / 2) % 3].push([data.lotus[i] / 10, 0.06 + rnd() * 0.22, data.lotus[i + 1] / 10, rnd() * Math.PI * 2, 0.55 + rnd() * 1.05]);
  }
  for (const [i, color] of ['#537844', '#65884a', '#789448'].entries()) {
    const pad = new THREE.CircleGeometry(0.41, 11, 0.17, Math.PI * 1.87).rotateX(-Math.PI / 2 + i * 0.10);
    scatter(tiles, leaves[i], paintGeo(pad, color), solid, { far: 185, shadow: false });
  }
}

// ---------- tường rào ----------

export function buildWalls(tiles, data) {
  const bars = (color) => new THREE.MeshLambertMaterial({ side: THREE.DoubleSide, alphaTest: 0.4, map: canvas(256, 128, (x, w, h) => {
    x.clearRect(0, 0, w, h);
    x.fillStyle = color;
    for (let i = 0; i < 16; i++) x.fillRect(i * 16 + 5, 4, 5, h);
    x.fillRect(0, 18, w, 6);
    x.fillRect(0, h - 20, w, 6);
  }, true) });
  const metal = new Map();
  const rail = (color) => {
    if (!metal.has(color)) metal.set(color, bars(color));
    return metal.get(color);
  };
  const solidMat = new THREE.MeshLambertMaterial({ side: THREE.DoubleSide, vertexColors: true, map: photo.wall });
  const hoardingMat = data.walls.some(([kind]) => kind === 6)
    ? new THREE.MeshLambertMaterial({ side: THREE.DoubleSide, vertexColors: true, map: photo.tin }) : null;
  const LOOK = [
    { h: 0.62, c: rgb('#e9d6a4'), bars: '#4c5a52' }, { h: 2.3, c: rgb('#4f86a8') },
    { h: 2.1, c: rgb('#ddc894') }, { h: 0.08, c: rgb('#9a9a91'), bars: '#4c5a52' },
    { h: 0.055, c: rgb('#bdbab4') }, { h: 0.10, c: rgb('#a8a39a') },
    { h: 1.95, c: rgb('#c4cbd0') }, // Rào tôn công trường Quảng An
    { h: 0.12, c: rgb('#a5a19a'), bars: '#d6d8d5' }, // Lan can sân tròn Hồ Văn Miếu
  ];
  for (const w of data.walls) {
    const p = unpack(w, 1);
    if (p.length < 2) continue;
    const kind = w[0];
    const { h, c, bars: color } = LOOK[kind];
    const m = new Mesher(p[0][0], p[0][1]);
    const r = new Mesher(p[0][0], p[0][1]);
    const post = [];
    for (let i = 0; i < p.length - 1; i++) {
      const [a, b] = [p[i], p[i + 1]];
      const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
      const u = [(b[0] - a[0]) / l, (b[1] - a[1]) / l];
      const mid = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
      m.box(mid, u, [-u[1], u[0]], l + 0.05, h, kind === 1 || kind === 6 ? 0.06 : 0.22, c);
      if (kind === 0 || kind === 2) post.push([a[0], a[1], u]);
      if (color) r.quad([a[0], h, a[1]], [b[0], h, b[1]], [b[0], h + 1.15, b[1]], [a[0], h + 1.15, a[1]], [-u[1], 0, u[0]], [0, 0, l / 2.2, 1]);
    }
    for (const [x, z, u] of post) m.box([x, z], u, [-u[1], u[0]], 0.34, w[0] ? 2.3 : 1.95, 0.34, c.map((v) => v * 0.94));
    const g = new THREE.Group();
    g.add(new THREE.Mesh(m.geometry(), kind === 6 ? hoardingMat : solidMat));
    if (r.n) g.add(new THREE.Mesh(r.geometry(), rail(color)));
    g.children.forEach((k) => { k.position.set(m.ox, 0, m.oz); k.castShadow = k.receiveShadow = true; });
    const e = p.at(-1);
    tiles.push({ x: (p[0][0] + e[0]) / 2, z: (p[0][1] + e[1]) / 2, r: Math.hypot(e[0] - p[0][0], e[1] - p[0][1]) / 2, g, far: 210 });
  }
}

// ---------- cột điện và dây ----------

export function buildPoles(tiles, data) {
  const list = [];
  const wire = new THREE.LineBasicMaterial({ color: '#23262a', transparent: true, opacity: 0.7 });
  for (const run of data.poles) {
    const p = unpack(run);
    const pos = [];
    p.forEach(([x, z], i) => {
      const [a, b] = [p[Math.max(0, i - 1)], p[Math.min(p.length - 1, i + 1)]];
      list.push([x, 0, z, Math.atan2(b[0] - a[0], b[1] - a[1])]);
      if (!i) return;
      const [px, pz] = p[i - 1];
      const l = Math.hypot(x - px, z - pz) || 1;
      const side = [-(z - pz) / l, (x - px) / l];
      for (const [o, h, sag] of [[-0.75, 8.35, 0.5], [0, 8.75, 0.45], [0.75, 8.35, 0.55], [0.12, 7.1, 0.7], [0.12, 6.8, 0.9], [0.16, 6.55, 0.75]]) for (let k = 0; k < 8; k++) for (const t of [k / 8, (k + 1) / 8]) pos.push(px + (x - px) * t + side[0] * o - p[0][0], h - sag * 4 * t * (1 - t), pz + (z - pz) * t + side[1] * o - p[0][1]);
    });
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    const line = new THREE.LineSegments(g, wire);
    line.position.set(p[0][0], 0, p[0][1]);
    const e = p.at(-1);
    tiles.push({ x: (p[0][0] + e[0]) / 2, z: (p[0][1] + e[1]) / 2, r: Math.hypot(e[0] - p[0][0], e[1] - p[0][1]) / 2, g: line, far: 170 });
  }
  scatter(tiles, list, mergeGeometries([
    paintGeo(fit(new THREE.CylinderGeometry(0.11, 0.18, 9, 8).translate(0, 4.5, 0), [0, 0, 0.4, 4]), '#c4c0b7'), // cột bê tông
    paintGeo(new THREE.BoxGeometry(1.8, 0.1, 0.1).translate(0, 8.3, 0), '#7d8286'),
    paintGeo(new THREE.BoxGeometry(0.42, 0.55, 0.28).translate(0.28, 5.6, 0), '#c9ccc8'),
  ]), new THREE.MeshLambertMaterial({ vertexColors: true, map: photo.beton }));
}

// ---------- đèn giao thông ----------

export function buildLights(tiles, data) {
  const list = [];
  for (let i = 0; i < data.lights.length; i += 3) list.push([data.lights[i] / 10, 0, data.lights[i + 1] / 10, (data.lights[i + 2] * Math.PI) / 180]);
  if (!list.length) return;
  const head = (x, y) => [paintGeo(new THREE.BoxGeometry(0.4, 1.12, 0.24).translate(x, y, 0), '#1b1d1f'),
    ...[['#ff3b2f', 0.35], ['#6b5a1a', 0], ['#1d4a2c', -0.35]].map(([c, o]) => paintGeo(new THREE.CircleGeometry(0.13, 14).translate(x, y + o, 0.13), c))];
  scatter(tiles, list, mergeGeometries([
    paintGeo(new THREE.CylinderGeometry(0.08, 0.12, 6.2, 8).translate(0, 3.1, 0), '#8f999c'),
    paintGeo(new THREE.CylinderGeometry(0.05, 0.07, 5, 7).rotateZ(Math.PI / 2).translate(-2.5, 6, 0), '#8f999c'),
    ...head(-4.7, 5.8), ...head(0.24, 3.1),
  ]), new THREE.MeshLambertMaterial({ vertexColors: true }));
}

// ---------- cầu bắc ngang đường ----------

export function buildSpans(tiles, data, road) {
  const mat = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide, map: photo.beton });
  const lanes = [];
  for (let s = 0; s < road.n; s += 3) lanes.push([road.x[s], road.z[s]]);
  const clear = (x, z, r) => !lanes.some(([a, b]) => Math.abs(a - x) < r && Math.abs(b - z) < r && Math.hypot(a - x, b - z) < r);
  const [grey, dark, steel] = ['#b9b5ac', '#8f8b83', '#8f9aa0'].map(rgb);
  for (const span of data.spans) {
    const p = [];
    for (let i = 2; i < span.length; i += 2) p.push([span[i] / 10, span[i + 1] / 10]);
    if (p.length < 2) continue;
    const wide = span[1] / 10;
    const c = p[p.length >> 1];
    const m = new Mesher(c[0], c[1]);
    const seg = (a, b, w, h, d, y, color, o = 0) => { // thanh dài nối a với b, lệch ngang o mét
      const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
      const u = [(b[0] - a[0]) / l, (b[1] - a[1]) / l];
      const n = [-u[1], u[0]];
      m.box([(a[0] + b[0]) / 2 + n[0] * o, (a[1] + b[1]) / 2 + n[1] * o], u, n, l + w, h, d, color, y);
      return { u, n, l };
    };
    if (span[0] === 0) { // cầu vượt bê tông
      for (let i = 1; i < p.length; i++) {
        const { u, n } = seg(p[i - 1], p[i], 0.05, 1.3, wide, 6.2, grey);
        for (const s of [-1, 1]) seg(p[i - 1], p[i], 0.05, 0.95, 0.3, 7.5, [0.82, 0.81, 0.77], (s * wide) / 2);
        if (i % 3) continue;
        for (const o of [-0.28, 0.28]) {
          const q = [p[i][0] + n[0] * wide * o, p[i][1] + n[1] * wide * o];
          if (clear(...q, 8.5)) m.box(q, u, n, 1.5, 6, 1.5, dark);
        }
        const q = p[i];
        if (clear(...q, 8.5)) m.box(q, u, n, 1.7, 0.9, wide * 0.8, dark, 5.3);
      }
    } else { // cầu sắt đường tàu: dàn thép hai bên, hai đầu là nền đất cao
      const [a, b] = p;
      const { u, n, l } = seg(a, b, 0, 0.7, wide, 5.4, dark);
      const at = (t, o, y) => [a[0] + u[0] * t + n[0] * o, y, a[1] + u[1] * t + n[1] * o];
      const bar = (s, e) => { // thanh dàn: hộp mỏng theo hướng bất kỳ trong mặt phẳng đứng
        const v = [e[0] - s[0], e[1] - s[1], e[2] - s[2]];
        const w = 0.14;
        const len = Math.hypot(...v);
        const k = [-(v[1] / len) * u[0] * w, ((v[0] * u[0] + v[2] * u[1]) / len) * w, -(v[1] / len) * u[1] * w];
        for (const o of [-0.12, 0.12]) m.quad([s[0] - k[0] + n[0] * o, s[1] - k[1], s[2] - k[2] + n[1] * o], [e[0] - k[0] + n[0] * o, e[1] - k[1], e[2] - k[2] + n[1] * o], [e[0] + k[0] + n[0] * o, e[1] + k[1], e[2] + k[2] + n[1] * o], [s[0] + k[0] + n[0] * o, s[1] + k[1], s[2] + k[2] + n[1] * o], [n[0] * Math.sign(o), 0, n[1] * Math.sign(o)], [0, 0, 1, 1], steel);
      };
      const N = Math.max(4, Math.round(l / 5));
      for (const s of [-1, 1]) {
        const o = (s * wide) / 2;
        for (let i = 0; i < N; i++) {
          const [t0, t1] = [(l * i) / N, (l * (i + 1)) / N];
          const top = (t) => 6.1 + 4.6 * Math.min(1, Math.min(t, l - t) / (l / N));
          bar(at(t0, o, 6.1), at(t1, o, 6.1));
          bar(at(t0, o, top(t0)), at(t1, o, top(t1)));
          bar(at(t0, o, i % 2 ? top(t0) : 6.1), at(t1, o, i % 2 ? 6.1 : top(t1)));
          if (i) bar(at(t0, o, 6.1), at(t0, o, top(t0)));
        }
      }
      for (const [q, k] of [[a, -1], [b, 1]]) {
        m.box([q[0] + u[0] * k * 0.8, q[1] + u[1] * k * 0.8], u, n, 1.6, 5.4, wide + 1.6, grey);
        const far = 74;
        const v = (t, o, y) => [q[0] + u[0] * k * t + n[0] * o, y, q[1] + u[1] * k * t + n[1] * o];
        const soil = rgb('#7f8f4c');
        const slope = wide / 2 + 6.5;
        const face = (pts, nor, color) => { // xếp đỉnh theo đúng chiều pháp tuyến, không thì mặt bị tối
          const [e, g, h] = pts;
          const [i, j] = [g.map((w, x) => w - e[x]), h.map((w, x) => w - e[x])];
          const turn = (i[1] * j[2] - i[2] * j[1]) * nor[0] + (i[2] * j[0] - i[0] * j[2]) * nor[1] + (i[0] * j[1] - i[1] * j[0]) * nor[2];
          m.quad(...(turn < 0 ? pts.toReversed() : pts), nor, [0, 0, 1, 1], color);
        };
        for (const s of [-1, 1]) face([v(1.4, s * slope, 0), v(far, s * slope, 0), v(far, (s * wide) / 2, 5.4), v(1.4, (s * wide) / 2, 5.4)], [n[0] * s * 0.7, 0.7, n[1] * s * 0.7], soil);
        face([v(1.4, -wide / 2, 5.4), v(far, -wide / 2, 5.4), v(far, wide / 2, 5.4), v(1.4, wide / 2, 5.4)], [0, 1, 0], rgb('#8c8578'));
        face([v(1.4, -slope, 0), v(1.4, slope, 0), v(1.4, wide / 2, 5.4), v(1.4, -wide / 2, 5.4)], [-u[0] * k, 0, -u[1] * k], rgb('#b0aa9e'));
      }
    }
    const mesh = new THREE.Mesh(m.geometry(), mat);
    mesh.position.set(c[0], 0, c[1]);
    mesh.castShadow = mesh.receiveShadow = true;
    const e = p.at(-1);
    tiles.push({ x: c[0], z: c[1], r: Math.hypot(e[0] - p[0][0], e[1] - p[0][1]) / 2 + 60, g: mesh });
  }
}
