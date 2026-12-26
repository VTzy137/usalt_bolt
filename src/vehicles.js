import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { pick, rnd, scatter } from './mesher.js';
import { paintGeo } from './kit.js';
import { MID } from './road.js';

// Xe đậu ven đường. Dựng kỹ vài mẫu (sedan, xe gầm cao, xe máy số) rồi dùng lại khắp phố, chỉ đổi màu sơn.
// Mỗi mẫu tách hai phần: phần sơn đổi màu theo từng chiếc, phần còn lại (kính, lốp, đèn) giữ nguyên màu.

const flat = (g) => (g.index ? g.toNonIndexed() : g);
const lerp = (a, b, t) => a + (b - a) * t;

/** Vỏ xe nối qua các mặt cắt dọc thân. rows: mỗi mặt cắt là danh sách điểm [x, y, z] từ giữa gầm lên giữa nóc, nửa bên phải. */
function shell(rows) {
  const pos = [];
  const idx = [];
  const n = rows[0].length;
  for (const side of [1, -1]) {
    const base = pos.length / 3;
    for (const r of rows) for (const [x, y, z] of r) pos.push(x * side, y, z);
    for (let i = 0; i < rows.length - 1; i++) for (let j = 0; j < n - 1; j++) {
      const [a, b, c, d] = [base + i * n + j, base + (i + 1) * n + j, base + (i + 1) * n + j + 1, base + i * n + j + 1];
      if (side > 0) idx.push(a, b, c, a, c, d); else idx.push(a, c, b, a, d, c);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array((pos.length / 3) * 2), 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

/** Đọc bảng [[z, v1, v2...]...] tại z bất kỳ. */
function table(rows, z) {
  let i = 0;
  while (i < rows.length - 2 && rows[i + 1][0] > z) i++;
  const [a, b] = [rows[i], rows[i + 1]];
  const t = Math.min(1, Math.max(0, (a[0] - z) / (a[0] - b[0])));
  return a.slice(1).map((v, k) => lerp(v, b[k + 1], t));
}

/** Dáng xe: thân [z, nửa rộng, đáy, vai], nóc [z, cao, nửa rộng], trục trước và sau. z dương là đầu xe. */
const SEDAN = {
  body: [[2.42, 0.62, 0.34, 0.62], [2.34, 0.8, 0.26, 0.72], [2.0, 0.89, 0.2, 0.82], [1.4, 0.91, 0.2, 0.9], [0.85, 0.91, 0.2, 0.95], [-0.4, 0.92, 0.2, 0.97], [-1.5, 0.91, 0.2, 1.0], [-2.1, 0.88, 0.22, 1.0], [-2.38, 0.79, 0.3, 0.95], [-2.45, 0.66, 0.42, 0.86]],
  roof: [[0.98, 0.94, 0.78], [0.2, 1.38, 0.6], [-0.1, 1.45, 0.58], [-0.8, 1.44, 0.58], [-1.15, 1.37, 0.58], [-1.95, 0.99, 0.72]],
  glass: [0.2, -1.15], pillar: [-0.42], axle: [1.42, -1.38], r: 0.33,
};
const TALL = {
  body: [[2.2, 0.66, 0.42, 0.78], [2.12, 0.82, 0.34, 0.9], [1.8, 0.9, 0.27, 0.99], [1.2, 0.92, 0.27, 1.06], [0.7, 0.92, 0.27, 1.09], [-0.5, 0.92, 0.27, 1.11], [-1.5, 0.92, 0.27, 1.13], [-2.0, 0.89, 0.3, 1.13], [-2.16, 0.82, 0.38, 1.08], [-2.22, 0.7, 0.5, 0.96]],
  roof: [[0.92, 1.08, 0.8], [0.18, 1.58, 0.63], [-0.2, 1.66, 0.62], [-1.3, 1.65, 0.62], [-1.72, 1.58, 0.63], [-2.06, 1.12, 0.76]],
  glass: [0.18, -1.72], pillar: [-0.42, -1.24], axle: [1.3, -1.34], r: 0.36,
};

function car({ body, roof, glass, pillar, axle, r }) {
  const paint = [];
  const rest = [];
  const [front, back] = [body[0][0], body.at(-1)[0]];
  const cut = (z) => { // tấm hông hơi phồng, vai xe bo tròn
    const [w, lo, hi] = table(body, z);
    return [[0, lo, z], [w * 0.86, lo, z], [w * 0.97, lo + 0.1, z], [w, lerp(lo, hi, 0.5), z], [w * 0.985, lerp(lo, hi, 0.82), z], [w * 0.93, hi - 0.02, z], [w * 0.8, hi + 0.012, z], [0, hi + 0.035, z]];
  };
  const zs = [...new Set([...body.map((b) => b[0]), ...Array.from({ length: 13 }, (_, i) => lerp(front, back, (i + 0.5) / 13))])].sort((a, b) => b - a);
  paint.push(paintGeo(shell(zs.map(cut)), '#ffffff'));
  for (const [z, k] of [[front, 1], [back, -1]]) { // bịt đầu và đuôi
    const [w, lo, hi] = table(body, z);
    const g = new THREE.PlaneGeometry(w * 1.9, hi - lo);
    if (k < 0) g.rotateY(Math.PI);
    paint.push(paintGeo(g.translate(0, (hi + lo) / 2, z), '#ffffff'));
  }
  // khoang kính: kính chắn gió, kính hậu và hai hông màu tối, nóc cùng màu sơn
  const top = (z) => { const [y, w] = table(roof, z); return { y, w }; };
  const foot = (z) => { const [w, , hi] = table(body, z); return { w: w * 0.84, y: hi }; };
  const span = (a, b, n) => Array.from({ length: n + 1 }, (_, i) => lerp(a, b, i / n));
  const [z0, z1] = [roof[0][0], roof.at(-1)[0]];
  const lid = (a, b, n) => shell(span(a, b, n).map((z) => { const t = top(z); return [[t.w, t.y - 0.03, z], [t.w * 0.8, t.y + 0.005, z], [0, t.y + 0.03, z]]; }));
  paint.push(paintGeo(lid(glass[0], glass[1], 6), '#ffffff'));
  rest.push(paintGeo(lid(z0, glass[0], 3), '#1b2327'), paintGeo(lid(glass[1], z1, 3), '#1b2327'));
  const side = (a, b, n, out) => shell(span(a, b, n).map((z) => { const [t, f] = [top(z), foot(z)]; const y = Math.min(f.y, t.y); return [[f.w + out, y, z], [lerp(f.w, t.w, 0.5) + 0.02 + out, lerp(y, t.y - 0.03, 0.5), z], [t.w + out, t.y - 0.03, z]]; }));
  rest.push(paintGeo(side(z0, z1, 12, 0), '#1d262b'));
  for (const z of pillar) paint.push(paintGeo(side(z + 0.045, z - 0.045, 1, 0.008), '#ffffff'));
  paint.push(paintGeo(side(z0, glass[0] - 0.02, 3, 0.01), '#ffffff'), paintGeo(side(glass[1] + 0.05, z1, 3, 0.01), '#ffffff'));

  const box = (w, h, d, x, y, z, c, list = rest) => list.push(paintGeo(new THREE.BoxGeometry(w, h, d).translate(x, y, z), c));
  const [fw, flo, fhi] = table(body, front - 0.05);
  const [bw, blo, bhi] = table(body, back + 0.05);
  box(fw * 1.1, 0.13, 0.04, 0, lerp(flo, fhi, 0.55), front + 0.005, '#15181a'); // ca lăng
  box(fw * 1.7, 0.1, 0.06, 0, flo + 0.03, front - 0.02, '#1b1e20');
  box(bw * 1.7, 0.14, 0.05, 0, blo + 0.05, back + 0.02, '#1f2224');
  box(0.46, 0.13, 0.02, 0, lerp(flo, fhi, 0.2), front + 0.02, '#eceae2'); // biển số
  box(0.46, 0.13, 0.02, 0, lerp(blo, bhi, 0.5), back - 0.015, '#eceae2');
  for (const s of [1, -1]) {
    const lamp = (z, y, c, k) => { const [w] = table(body, z); rest.push(paintGeo(new THREE.SphereGeometry(1, 8, 6).scale(0.17, 0.06, 0.1).rotateY(s * k * 0.5).translate(s * (w - 0.19), y, z), c)); };
    lamp(front - 0.13, fhi - 0.05, '#f1f4f2', 1);
    lamp(back + 0.09, bhi - 0.06, '#b3161c', -1);
    const [mw] = table(body, z0 - 0.25);
    paint.push(paintGeo(new THREE.SphereGeometry(1, 7, 5).scale(0.11, 0.075, 0.06).translate(s * (mw + 0.07), foot(z0).y + 0.1, z0 - 0.22), '#ffffff'));
    for (const z of pillar) box(0.02, 0.03, 0.16, s * (table(body, z + 0.2)[0] * 0.985), foot(z).y - 0.13, z + 0.16, '#c9cdcf'); // tay nắm cửa
    for (const z of [z0 - 0.12, pillar[0], pillar[1] ?? axle[1] + 0.42]) { // khe cửa
      const [w, lo, hi] = table(body, z);
      box(0.012, (hi - lo) * 0.62, 0.014, s * w * 0.995, lerp(lo, hi, 0.55), z, '#2a2d2f');
    }
    box(0.02, 0.1, axle[0] - axle[1] - 0.8, s * table(body, 0)[0] * 0.97, table(body, 0)[1] + 0.04, (axle[0] + axle[1]) / 2, '#24272a'); // ốp sườn
    for (const z of axle) {
      const [w] = table(body, z);
      const put = (g, x, c) => rest.push(paintGeo(g.rotateY((s * Math.PI) / 2).translate(s * x, r, z), c));
      put(new THREE.CircleGeometry(r + 0.075, 18), w + 0.004, '#0e1011'); // hốc bánh
      rest.push(paintGeo(new THREE.CylinderGeometry(r, r, 0.2, 18).rotateZ(Math.PI / 2).translate(s * (w - 0.075), r, z), '#1a1b1c'));
      put(new THREE.CircleGeometry(r * 0.68, 16), w + 0.028, '#3a3e41');
      for (let i = 0; i < 5; i++) put(new THREE.PlaneGeometry(0.055, r * 0.62).translate(0, r * 0.33, 0).rotateZ(i * 1.2566), w + 0.032, '#c3c8ca');
      put(new THREE.CircleGeometry(0.05, 8), w + 0.035, '#dfe3e4');
    }
  }
  return [mergeGeometries(paint.map(flat)), mergeGeometries(rest.map(flat))];
}

/** Xe số phổ thông: yếm trước, yên dài, bánh nan hoa. */
function bike() {
  const paint = [];
  const rest = [];
  const add = (list, g, c) => list.push(paintGeo(flat(g), c));
  const tube = (a, b, r, c, list = rest) => {
    const v = new THREE.Vector3(...b).sub(new THREE.Vector3(...a));
    const g = new THREE.CylinderGeometry(r, r, v.length(), 7).applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), v.clone().normalize()));
    add(list, g.translate((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2), c);
  };
  const blob = (x, y, z, w, h, d, tilt, c, list) => add(list, new THREE.SphereGeometry(1, 10, 7).scale(w, h, d).rotateX(tilt).translate(x, y, z), c);
  for (const z of [0.62, -0.6]) {
    add(rest, new THREE.TorusGeometry(0.255, 0.036, 6, 20).rotateY(Math.PI / 2).translate(0, 0.29, z), '#17181a');
    add(rest, new THREE.TorusGeometry(0.21, 0.014, 5, 18).rotateY(Math.PI / 2).translate(0, 0.29, z), '#c9cdcf');
    for (let i = 0; i < 6; i++) add(rest, new THREE.CylinderGeometry(0.005, 0.005, 0.42, 4).rotateX((i * Math.PI) / 6).translate(0, 0.29, z), '#b9bec0');
    add(rest, new THREE.CylinderGeometry(0.05, 0.05, 0.13, 9).rotateZ(Math.PI / 2).translate(0, 0.29, z), '#8f9598');
    add(z > 0 ? paint : rest, new THREE.TorusGeometry(0.3, 0.05, 4, 9, 1.7).rotateY(Math.PI / 2).rotateX(z > 0 ? -0.55 : -0.95).translate(0, 0.29, z), z > 0 ? '#ffffff' : '#202225');
  }
  for (const x of [-0.075, 0.075]) tube([x, 0.29, 0.62], [x * 0.8, 0.82, 0.42], 0.018, '#aeb4b7');
  blob(0, 0.62, 0.36, 0.17, 0.31, 0.06, -0.33, '#ffffff', paint); // yếm
  blob(0, 0.5, 0.05, 0.075, 0.09, 0.42, -0.12, '#ffffff', paint); // sườn giữa
  blob(0, 0.62, -0.42, 0.12, 0.11, 0.42, 0.14, '#ffffff', paint); // ốp đuôi
  blob(0, 0.745, -0.3, 0.125, 0.055, 0.42, 0.05, '#1b1c1e', rest); // yên
  blob(0, 0.36, 0.02, 0.12, 0.11, 0.19, 0, '#7c8285', rest); // máy
  blob(0, 0.95, 0.4, 0.12, 0.09, 0.1, 0, '#ffffff', paint); // đầu đèn
  add(rest, new THREE.CircleGeometry(0.062, 12).translate(0, 0.95, 0.505), '#eef1ee');
  tube([-0.31, 0.99, 0.3], [0.31, 0.99, 0.3], 0.013, '#8f9598');
  for (const s of [-1, 1]) {
    tube([s * 0.2, 0.99, 0.3], [s * 0.32, 0.99, 0.29], 0.02, '#17181a');
    tube([s * 0.2, 0.99, 0.31], [s * 0.28, 1.17, 0.3], 0.006, '#26282a');
    blob(s * 0.29, 1.19, 0.3, 0.055, 0.035, 0.01, 0, '#2b2e30', rest);
  }
  tube([0.12, 0.26, 0.1], [0.14, 0.33, -0.72], 0.036, '#a6acaf'); // ống xả
  tube([-0.02, 0.4, -0.02], [-0.26, 0, -0.06], 0.012, '#55595b'); // chân chống
  add(rest, new THREE.BoxGeometry(0.12, 0.06, 0.03).translate(0, 0.68, -0.83), '#b3161c');
  add(rest, new THREE.BoxGeometry(0.17, 0.13, 0.012).rotateX(0.35).translate(0, 0.53, -0.88), '#eceae2');
  return [mergeGeometries(paint), mergeGeometries(rest)].map((g) => g.rotateZ(0.09)); // nghiêng về bên chân chống
}

const gloss = () => new THREE.MeshPhongMaterial({ vertexColors: true, side: THREE.DoubleSide, specular: '#5a6066', shininess: 70 });

function park(tiles, list, [paint, rest], colors, mat, opt) {
  if (!list.length) return;
  const own = new Map(list.map((p) => [p, new THREE.Color(pick(colors))]));
  scatter(tiles, list, paint, mat, { ...opt, tint: (n, p) => own.get(p) });
  scatter(tiles, list, rest, mat, opt);
}

export function buildCars(tiles, data) {
  const lots = [[], []];
  for (let i = 0; i < data.cars.length; i += 3) lots[i % 2].push([data.cars[i] / 10, 0, data.cars[i + 1] / 10, (data.cars[i + 2] * Math.PI) / 180]);
  const mat = gloss();
  lots.forEach((l, i) => park(tiles, l, car(i ? TALL : SEDAN), ['#eceeec', '#eceeec', '#23262a', '#8f979c', '#8e1c20', '#22406b', '#c9c3b4'], mat, { far: 260 }));
}

/** Xe máy dựng thành hàng trước cửa vài nhà. doors: [x, y, z, hướng mặt tiền]. */
export function buildBikes(tiles, doors, road) {
  const list = [];
  const lane = new Set(); // ô 2 m nằm trong hoặc sát làn chạy
  for (let s = 0; s < road.n; s += 2) for (let d = -7; d <= 7; d += 2) {
    const q = road.at(s, MID + d, {});
    lane.add(`${Math.round(q.x / 2)},${Math.round(q.z / 2)}`);
  }
  for (const [x, , z, yaw] of doors) {
    const n = 1 + ((rnd() * 3) | 0);
    for (let i = 0; i < n; i++) {
      const [a, b] = [1.25 + rnd() * 0.2, (i - (n - 1) / 2) * 0.72];
      const [px, pz] = [x + Math.sin(yaw) * a + Math.cos(yaw) * b, z + Math.cos(yaw) * a - Math.sin(yaw) * b];
      if (lane.has(`${Math.round(px / 2)},${Math.round(pz / 2)}`)) continue;
      list.push([px, 0, pz, yaw + (rnd() > 0.5 ? Math.PI : 0) + (rnd() - 0.5) * 0.25]);
    }
  }
  park(tiles, list, bike(), ['#b3161c', '#1d2023', '#1c4a9c', '#e9ebe8', '#7a1216', '#5b6166'], gloss(), { far: 120, size: 150 });
}
