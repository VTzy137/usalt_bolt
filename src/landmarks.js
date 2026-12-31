import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { FONT, canvas, clothMaterial, nationalFlag, paintGeo } from './kit.js';

// Các công trình tiêu biểu trên cung đường: vị trí và kích thước mặt bằng theo ảnh vệ tinh, hình khối, tỉ lệ và màu theo ảnh
// chụp từng công trình. Chỉ đúng khối, không có chi tiết trang trí; số đo chiều cao là ước lượng từ ảnh. Trục +z là mặt chính.

const TILE = '#a8452f';
const RIDGE = '#7d2f20';
const ROOF_RED = '#84483f';

/** Gom nhiều khối tô màu thành một lưới; y luôn tính từ đáy khối. */
class Block {
  constructor() { this.parts = []; }

  add(geo, color, x = 0, y = 0, z = 0, ry = 0) {
    if (ry) geo.rotateY(ry);
    geo.translate(x, y, z);
    geo.deleteAttribute('uv');
    this.parts.push(paintGeo(geo, color));
    return this;
  }

  box(w, h, d, color, x, y, z, ry) { return this.add(new THREE.BoxGeometry(w, h, d).translate(0, h / 2, 0), color, x, y, z, ry); }
  cyl(r0, r1, h, color, x, y, z, seg = 16) { return this.add(new THREE.CylinderGeometry(r1, r0, h, seg).translate(0, h / 2, 0), color, x, y, z); }
  ball(r, color, x, y, z) { return this.add(new THREE.SphereGeometry(r, 16, 12), color, x, y, z); }
  turn(pts, color, x, y, z, seg = 20) { return this.add(new THREE.LatheGeometry(pts.map(([a, b]) => new THREE.Vector2(a, b)), seg), color, x, y, z); }

  /** Thanh tròn nối hai điểm. */
  rod(a, b, r0, r1, color, seg = 10) {
    const A = new THREE.Vector3(...a);
    const v = new THREE.Vector3(...b).sub(A);
    const g = new THREE.CylinderGeometry(r1, r0, v.length(), seg).translate(0, v.length() / 2, 0);
    g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), v.clone().normalize()));
    return this.add(g, color, ...a);
  }

  /** Mái ngói cong: bốn góc hếch lên. top = [rộng, sâu] nếu chỉ là tầng mái dưới. */
  roof(w, d, h, { x = 0, y = 0, z = 0, top = null, lift = 0.6, color = TILE } = {}) {
    const W = w / 2;
    const D = d / 2;
    const [tw, td] = top ? [top[0] / 2, top[1] / 2] : [Math.max(0, W - D), 0];
    const N = 12;
    const M = 6;
    const at = (side, u, t) => {
      const c = u ** 4 * (1 - t) ** 2;
      const a = (W + (tw - W) * t) * (1 + 0.025 * c);
      const b = (D + (td - D) * t) * (1 + 0.025 * c);
      const yy = h * t ** 1.45 + lift * c;
      return [[a * u, yy, b], [a, yy, -b * u], [-a * u, yy, -b], [-a, yy, b * u]][side];
    };
    for (let side = 0; side < 4; side++) {
      const pos = [];
      const idx = [];
      for (let j = 0; j <= M; j++) for (let i = 0; i <= N; i++) pos.push(...at(side, (i / N) * 2 - 1, j / M));
      for (let j = 0; j < M; j++) for (let i = 0; i < N; i++) {
        const k = j * (N + 1) + i;
        idx.push(k, k + 1, k + N + 2, k, k + N + 2, k + N + 1);
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      g.setIndex(idx);
      g.computeVertexNormals();
      g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array((pos.length / 3) * 2), 2));
      this.add(g, color, x, y, z);
      // bờ nóc và bờ góc
      const r = Math.min(0.28, d * 0.02 + 0.05);
      for (let j = 0; j < M; j++) {
        const p = at(side, 1, j / M);
        const q = at(side, 1, (j + 1) / M);
        this.rod([x + p[0], y + p[1] + r * 0.4, z + p[2]], [x + q[0], y + q[1] + r * 0.4, z + q[2]], r, r, RIDGE, 6);
      }
    }
    if (!top && tw > 0.1) this.box(tw * 2 + 0.4, 0.45, 0.4, RIDGE, x, y + h - 0.1, z);
    return this;
  }

  steps(w, d, n, rise, run, color, x = 0, z = 0) {
    for (let i = 0; i < n; i++) this.box(w + (n - 1 - i) * run * 2, rise, d + (n - 1 - i) * run * 2, color, x, i * rise, z);
    return this;
  }

  mesh() {
    const m = new THREE.Mesh(mergeGeometries(this.parts), SOLID);
    m.castShadow = m.receiveShadow = true;
    return m;
  }
}
const SOLID = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide });

function sign(w, h, text, bg, fg, px = 150) {
  const map = canvas(1024, Math.round((1024 * h) / w), (x, W, H) => {
    x.fillStyle = bg;
    x.fillRect(0, 0, W, H);
    x.strokeStyle = fg;
    x.lineWidth = 8;
    x.strokeRect(12, 12, W - 24, H - 24);
    x.fillStyle = fg;
    x.font = `800 ${px}px ${FONT}`;
    x.textAlign = 'center';
    x.textBaseline = 'middle';
    x.fillText(text, W / 2, H / 2 + 6, W - 70);
  });
  return new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshLambertMaterial({ map }));
}

/** Bốn mặt giống nhau: gọi put với góc quay của từng mặt và hàm đổi (ngang, ra ngoài) thành tọa độ. */
const four = (put, n = 4) => { for (let k = 0; k < n; k++) { const a = (k * Math.PI * 2) / n; put(a, (u, o) => [Math.cos(a) * u + Math.sin(a) * o, -Math.sin(a) * u + Math.cos(a) * o], k); } };

function templeGate(g, { name, width, height, plaster, tile, second = false, wings = true }) {
  const b = new Block();
  const wood = '#754337';
  const positions = wings ? [-0.44, -0.18, 0.18, 0.44] : [-0.41, 0.41];
  b.steps(width + 0.7, 2.85, 2, 0.16, 0.32, '#aaa195');
  for (const x of positions) {
    b.box(0.78, height - 0.3, 1.5, plaster, x * width, 0.32, 0);
    b.box(0.95, 0.2, 1.65, '#9b8d80', x * width, 0.31, 0);
    b.box(0.14, height - 0.8, 0.05, wood, x * width, 0.77, 0.766);
  }
  b.box(width, 0.54, 1.62, wood, 0, height, 0);
  b.roof(width + 1.2, 3.72, 1.2, { y: height + 0.5, lift: 0.9, color: tile });
  if (second) {
    b.box(width * 0.42, 1.18, 1.57, plaster, 0, height + 1.3, 0);
    b.roof(width * 0.52, 2.85, 1.07, { y: height + 2.37, lift: 0.75, color: tile });
  }
  const signboard = sign(width * 0.39, 0.41, name, '#533931', '#e1d2a9', 80);
  signboard.position.set(0, height + 0.28, 0.836);
  g.add(b.mesh(), signboard);
}

function lakesideHall(g, { name, width, depth, posts, wall, tile, tiers = 1 }) {
  const b = new Block();
  b.steps(width + 0.7, depth + 0.7, 3, 0.16, 0.34, '#b7aca0');
  b.box(width - 0.35, 3.2, depth - 1.25, wall, 0, 0.48, -0.45);
  for (let i = 0; i <= posts; i++) {
    const x = width * (i / posts - 0.5) * 0.92;
    b.cyl(0.23, 0.2, 3.9, '#5a3931', x, 0.48, depth / 2 - 0.42);
    if (i === posts) continue;
    b.box(width / posts * 0.72, 2.2, 0.07, '#372e28', x + width * 0.46 / posts, 0.7, depth / 2 - 1.05);
  }
  b.box(width + 0.5, 0.36, depth + 0.3, '#614e3e', 0, 4.1, 0);
  if (tiers > 1) {
    b.roof(width + 2.2, depth + 2.4, 1.85, { y: 4.45, top: [width * 0.62, depth * 0.5], lift: 0.84, color: tile });
    b.box(width * 0.64, 1.36, depth * 0.52, wall, 0, 6.05, 0);
    b.roof(width * 0.8, depth * 0.66, 1.75, { y: 7.15, lift: 0.83, color: tile });
  } else b.roof(width + 2.2, depth + 2.4, 2.25, { y: 4.45, lift: 0.84, color: tile });
  const signboard = sign(Math.min(width * 0.43, 5.6), 0.62, name, '#55382e', '#efc57b', 108);
  signboard.position.set(0, 4.09, depth / 2 + 0.19);
  g.add(b.mesh(), signboard);
}

const WEST_LAKE = {
  'hotay-wheel'(g) {
    const b = new Block();
    const radius = 20.5;
    const cy = 26;
    const steel = '#d5d3c3';
    b.box(13, 0.7, 11, '#b9b4a5', 0, 0, 0);
    for (const side of [-1, 1]) {
      b.rod([side * 7.3, 0.7, 6.2], [0, cy, 1.55], 0.58, 0.5, '#87a8a4');
      b.rod([side * 7.3, 0.7, -6.2], [0, cy, -1.55], 0.58, 0.5, '#87a8a4');
      b.add(new THREE.TorusGeometry(radius, 0.16, 7, 72), steel, 0, cy, side * 1.25);
      b.add(new THREE.TorusGeometry(radius - 1.6, 0.12, 6, 72), steel, 0, cy, side * 1.25);
    }
    b.rod([0, cy, -2], [0, cy, 2], 0.66, 0.66, '#457f79');
    for (let i = 0; i < 18; i++) {
      const a = i * Math.PI / 9;
      const x = Math.sin(a) * radius;
      const y = cy + Math.cos(a) * radius;
      for (const z of [-1.25, 1.25]) b.rod([0, cy, z], [x, y, z], 0.09, 0.07, steel, 6);
      const color = ['#b34c3e', '#e9ac50', '#689891', '#7386ab'][i % 4];
      b.rod([x, y, -1.35], [x, y, 1.35], 0.14, 0.14, steel);
      b.box(1.54, 1.22, 1.33, color, x, y - 1.66, 0);
      b.box(1.44, 0.52, 1.26, '#56656a', x, y - 1.25, 0);
      b.box(1.68, 0.19, 1.46, color, x, y - 0.75, 0);
    }
    g.add(b.mesh());
  },
  'hotay-dragons'(g) {
    const b = new Block();
    const scales = ['#a9b961', '#bbc881', '#8d9f57', '#c6c594'];
    for (const side of [-1, 1]) {
      const centre = side * 14.8;
      b.box(16.1, 1.25, 2.45, '#a7664a', centre, -0.18, 0);
      b.box(16.8, 0.28, 2.8, '#aba797', centre, 1.03, 0);
      b.box(16.3, 0.17, 2.6, '#c9bc9d', centre, 1.28, 0);
      const nodes = Array.from({ length: 40 }, (_, i) => {
        const t = i / 39;
        const crest = Math.sin(t * Math.PI * 4) ** 2;
        return [centre + side * (7.2 - 13.7 * t), 1.73 + crest * (0.8 + 2.7 * t) + 4.8 * t ** 12, 0];
      });
      const curve = new THREE.CatmullRomCurve3(nodes.map((p) => new THREE.Vector3(...p)));
      b.add(new THREE.TubeGeometry(curve, 78, 0.36, 8), '#74884c');
      for (let i = 0; i < nodes.length; i++) {
        const [x, y, z] = nodes[i];
        b.ball(0.15, '#c7b788', x, y + 0.32, z);
        b.ball(0.21, scales[i % scales.length], x, y, z + 0.29);
        b.ball(0.21, scales[(i + 1) % scales.length], x, y, z - 0.29);
      }
      const [x, y, z] = nodes.at(-1);
      b.ball(0.57, '#8f9b57', x, y + 0.08, z);
      b.rod([x, y + 0.1, z], [x - side * 0.9, y + 0.87, z], 0.28, 0.12, '#a3a568');
      b.rod([x, y - 0.29, z], [x - side * 0.88, y - 0.17, z], 0.23, 0.09, '#848b53');
      b.ball(0.22, '#c4a65c', x - side * 0.65, y + 0.08, z);
      for (const dz of [-0.36, 0.36]) {
        b.ball(0.11, '#473528', x - side * 0.12, y + 0.3, z + dz);
        b.rod([x, y + 0.34, z + dz], [x + side * 0.52, y + 1.03, z + dz], 0.11, 0.024, '#c5ac70');
      }
    }
    g.add(b.mesh());
  },
  'hotay-taosach'(g) {
    const tile = '#a5533a';
    const gate = new THREE.Group();
    gate.position.set(-0.7, 0, 22);
    templeGate(gate, { name: 'CHÙA TẢO SÁCH', width: 8.8, height: 3.75, plaster: '#bdb7a7', tile, second: true });
    const enclosure = new Block();
    for (const x of [-12.8, 11.7]) {
      enclosure.box(14, 1.75, 0.25, '#b7822c', x, 0, 23.2);
      enclosure.box(14.15, 0.16, 0.38, '#6b4c39', x, 1.75, 23.2);
    }
    const plaque = sign(1.35, 1.15, 'CHÙA TẢO SÁCH', '#343331', '#c9b476', 88);
    plaque.position.set(4.8, 0.8, 23.42);
    const hall = new THREE.Group();
    hall.position.set(-0.2, 0, -5.6);
    lakesideHall(hall, { name: 'LINH SƠN TỰ', width: 15.2, depth: 11.8, posts: 5, wall: '#b29675', tile });
    const tower = new Block();
    const towerX = 0.3;
    const towerZ = -43.8;
    tower.steps(7.2, 7.2, 3, 0.14, 0.25, '#b5ad9c', towerX, towerZ);
    for (let i = 0; i < 3; i++) {
      const w = 6.2 - i * 1.05;
      if (i === 0) {
        for (const x of [-1, 1]) for (const z of [-1, 1]) {
          tower.box(0.4, 2.7, 0.4, '#aaa796', towerX + x * w * 0.35, 0.4, towerZ + z * w * 0.35);
        }
      } else {
        tower.box(w * 0.58, 1.85, w * 0.58, '#66574c', towerX, 0.9 + i * 2.65, towerZ);
      }
      tower.roof(w + 0.8, w + 0.8, 1.25, {
        x: towerX, y: 3.02 + i * 2.65, z: towerZ, lift: 0.72, color: tile,
      });
    }
    g.add(gate, enclosure.mesh(), plaque, hall, tower.mesh());
  },
  'hotay-thiennien'(g) {
    templeGate(g, { name: 'THIÊN NIÊN CỔ TỰ', width: 10, height: 3.7, plaster: '#bfb6a4', tile: '#68574e' });
  },
  'hotay-vongthi'(g) {
    templeGate(g, { name: 'CHÙA VÕNG THỊ', width: 9.3, height: 3.8, plaster: '#caaf8e', tile: '#785244', second: true });
  },
  'hotay-phutayho'(g) {
    lakesideHall(g, { name: 'PHỦ TÂY HỒ', width: 16.8, depth: 9.5, posts: 5, wall: '#caa787', tile: '#77504a', tiers: 2 });
  },
  'hotay-kimlien'(g) {
    lakesideHall(g, { name: 'KIM LIÊN TỰ', width: 12.75, depth: 8, posts: 3, wall: '#805347', tile: '#64574d', tiers: 2 });
  },
  'hotay-tranquoc'(g) {
    const b = new Block();
    const brick = '#ac5941';
    b.steps(6.1, 6.1, 3, 0.16, 0.36, '#b4a491');
    for (let i = 0; i < 11; i++) {
      const r = 2.36 - i * 0.149;
      const y = 0.48 + 1.31 * i;
      b.cyl(r, r * 0.95, 1.15, brick, 0, y, 0, 6);
      b.cyl(r * 1.1, r * 0.96, 0.19, '#7d4539', 0, y + 1.13, 0, 6);
      four((a, at) => {
        const [x, z] = at(0, r * 0.868);
        b.box(r * 0.33, 0.78, 0.04, '#593d34', x, y + 0.15, z, a);
        const [tx, tz] = at(0, r * 0.896);
        b.ball(0.115, '#e1dcd0', tx, y + 0.63, tz);
        b.box(0.24, 0.29, 0.035, '#e1dcd0', tx, y + 0.28, tz, a);
      }, 6);
    }
    b.turn([[0.46, 0], [0.65, 0.3], [0.26, 0.62], [0.18, 0.88], [0, 1.26]], '#aa8b6e', 0, 14.95, 0);
    g.add(b.mesh());
  },
  'hotay-quanthanh'(g) {
    templeGate(g, { name: 'ĐỀN QUÁN THÁNH', width: 10.9, height: 4.6, plaster: '#d1c6b2', tile: '#797367', second: true });
    const b = new Block();
    for (const x of [-7.15, 7.15]) {
      b.box(1, 0.47, 1, '#b8ab95', x, 0, 0.55);
      b.box(0.61, 5.6, 0.61, '#cfc1a8', x, 0.45, 0.55);
      b.box(0.83, 0.22, 0.83, '#aaa18d', x, 5.72, 0.55);
      b.turn([[0.26, 0], [0.46, 0.35], [0.13, 0.76], [0, 0.91]], '#9f8d72', x, 5.94, 0.55);
    }
    g.add(b.mesh());
  },
  'hotay-chuvanan'(g) {
    const b = new Block();
    const wall = '#dbc59c';
    b.steps(14.5, 10.5, 4, 0.18, 0.38, '#ada99d');
    for (const x of [-17.5, 0, 17.5]) {
      const middle = x === 0;
      const width = middle ? 14 : 21;
      const height = middle ? 11 : 8.8;
      const z = middle ? 1.2 : 0;
      b.box(width, height, 10.5, wall, x, 0, z);
      b.box(width + 0.65, 0.32, 11.05, '#e4ded0', x, height - 0.12, z);
      b.roof(width + 0.9, 11, middle ? 3.3 : 2.6, { x, y: height, z, lift: 0, color: '#94593e' });
      for (const y of [1.8, 4.45, 7.02]) {
        if (y > height - 2) continue;
        b.box(width, 0.13, 10.72, '#e4ded0', x, y - 0.36, z);
        for (let i = -2; i <= 2; i++) {
          const u = x + i * width / 5.4;
          b.box(1.38, 1.8, 0.1, '#d8ceba', u, y, z + 5.28);
          b.box(1.02, 1.54, 0.12, '#42544c', u, y + 0.12, z + 5.32);
          b.box(0.1, 1.53, 0.15, '#c5c4a9', u, y + 0.12, z + 5.34);
        }
      }
    }
    const plaque = sign(5.65, 0.61, 'TRƯỜNG CHU VĂN AN', '#7b4135', '#f2e4bf', 100);
    plaque.position.set(0, 8.8, 6.5);
    g.add(b.mesh(), plaque);
  },
};

/** Tường hay mái cong quanh một tâm: mặt cắt [[bán kính, cao], ...] quét từ góc a0 đến a1, góc 0 là phía -z. */
const sweep = (b, pts, a0, a1, color, z, seg = 28) => {
  b.add(new THREE.LatheGeometry(pts.map(([r, y]) => new THREE.Vector2(r, y)), seg, Math.PI + a0, a1 - a0), color, 0, 0, z);
  for (const a of [a0, a1]) { // bịt hai đầu
    const sh = new THREE.ShapeGeometry(new THREE.Shape(pts.map(([r, y]) => new THREE.Vector2(r, y))));
    b.add(sh.rotateY(Math.PI / 2 - a - Math.PI * 2), color, 0, 0, z);
  }
};

/** Cau vua: thân xám nhẵn, chùm lá tỏa. */
function palm(b, x, z, h) {
  b.cyl(0.3, 0.2, h, '#b3ada0', x, 0, z, 7).cyl(0.2, 0.17, 1.1, '#6f8f3f', x, h, z, 7);
  for (let i = 0; i < 7; i++) {
    const a = (i / 7) * Math.PI * 2 + x;
    const [c, s] = [Math.cos(a), Math.sin(a)];
    b.rod([x, h + 1, z], [x + c * 1.4, h + 1.7, z + s * 1.4], 0.16, 0.3, '#4f7a34', 4).rod([x + c * 1.4, h + 1.7, z + s * 1.4], [x + c * 2.8, h + 0.7, z + s * 2.8], 0.3, 0.06, '#5a8539', 4);
  }
}

/** Mái nhiều cạnh đều nhau, góc hếch lên. */
function tent(b, sides, r, h, { y = 0, top = 0, lift = 0.5, color = TILE } = {}) {
  const [N, M] = [8, 5];
  for (let k = 0; k < sides; k++) {
    const [a0, a1] = [k, k + 1].map((i) => ((i - 0.5) / sides) * Math.PI * 2);
    const pos = [];
    const idx = [];
    for (let j = 0; j <= M; j++) for (let i = 0; i <= N; i++) {
      const [t, u] = [j / M, i / N];
      const c = Math.abs(u * 2 - 1) ** 4 * (1 - t) ** 2;
      const q = (r + (top - r) * t) * (1 + 0.06 * c);
      pos.push((Math.sin(a0) * (1 - u) + Math.sin(a1) * u) * q, h * t ** 1.4 + lift * c, (Math.cos(a0) * (1 - u) + Math.cos(a1) * u) * q);
    }
    for (let j = 0; j < M; j++) for (let i = 0; i < N; i++) { const n = j * (N + 1) + i; idx.push(n, n + 1, n + N + 2, n, n + N + 2, n + N + 1); }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setIndex(idx);
    g.computeVertexNormals();
    g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array((pos.length / 3) * 2), 2));
    b.add(g, color, 0, y, 0);
    const at = (t) => { const c = (1 - t) ** 2; const q = (r + (top - r) * t) * (1 + 0.06 * c); return [Math.sin(a1) * q, y + h * t ** 1.4 + lift * c + 0.08, Math.cos(a1) * q]; };
    for (let j = 0; j < M; j++) b.rod(at(j / M), at((j + 1) / M), 0.13, 0.13, '#e6ddcc', 5);
  }
}

/** Cổng tam quan: vòm cửa giữa cao, trên có gác mái, hai bên là cổng phụ thấp. */
function triple(b, { wall, tile, door, gap, side, z = 0 }) {
  const h = 4.6;
  for (const x of [-1, 1]) b.box(1, h, 1.3, wall, x * (gap / 2 + 0.5), 0, z).box(1.25, 0.35, 1.55, tile, x * (gap / 2 + 0.5), h, z);
  b.box(gap + 2, 1, 1.1, wall, 0, h - 0.9, z);
  b.roof(gap + 4, 3, 1, { y: h + 0.1, z, top: [gap + 1, 1.2], lift: 0.7, color: tile });
  b.box(3.4, 3, 1.3, wall, 0, h + 0.7, z).add(new THREE.CylinderGeometry(0.8, 0.8, 1.42, 20).rotateX(Math.PI / 2), '#e8e2cf', 0, h + 2.2, z).add(new THREE.CylinderGeometry(0.6, 0.6, 1.5, 20).rotateX(Math.PI / 2), '#5b564c', 0, h + 2.2, z);
  b.roof(4.9, 2.7, 0.7, { y: h + 3.6, z, top: [3.4, 1.2], lift: 0.55, color: tile }).box(2.9, 0.8, 1.1, wall, 0, h + 4.2, z).roof(4.3, 2.4, 0.9, { y: h + 5, z, lift: 0.5, color: tile });
  for (const x of [-1, 1]) {
    const c = x * (gap / 2 + 1 + side + 1.2);
    b.box(side, 2.7, 0.4, wall, x * (gap / 2 + 1 + side / 2), 0, z).box(side + 0.1, 0.25, 0.6, tile, x * (gap / 2 + 1 + side / 2), 2.7, z);
    for (const o of [-1, 1]) b.box(0.5, 3, 0.9, wall, c + o * 0.95, 0, z);
    b.box(2.4, 0.5, 0.9, wall, c, 2.6, z).roof(3.3, 2.2, 0.8, { x: c, y: 3.05, z, lift: 0.35, color: tile }).box(1.4, 2.5, 0.08, door, c, 0.1, z);
    b.box(1.5, 0.7, 0.7, wall, c, 3.7, z).roof(2.4, 1.6, 0.6, { x: c, y: 4.3, z, lift: 0.3, color: tile });
    b.add(new THREE.BoxGeometry(gap / 2 - 0.1, 3.5, 0.08).translate(x * (gap / 4), 1.75, 0), door, x * (gap / 4), 0, z - 0.9);
  }
}

const BUILD = {
  // Tượng đá cao 10,8 m cả bệ. Mặt chính nhìn dọc sân lát, tay phải đưa chiếu dời đô ra trước.
  statue(g) {
    const b = new Block();
    const stone = '#797d79';
    const edge = '#959993';
    const step = '#938f87';
    const paving = canvas(256, 256, (ctx) => {
      ctx.fillStyle = '#85817a';
      ctx.fillRect(0, 0, 256, 256);
      const slabs = ['#a19c92', '#a6a096', '#a49f96', '#99958e', '#a9a398'];
      for (let row = 0; row < 4; row++) for (let col = 0; col < 4; col++) {
        ctx.fillStyle = slabs[(row * 7 + col * 3) % slabs.length];
        ctx.fillRect(col * 64 + 1, row * 64 + 1, 62, 62);
      }
    }, true);
    paving.repeat.set(9, 20);
    const plaza = new THREE.Mesh(new THREE.PlaneGeometry(27, 62).rotateX(-Math.PI / 2), new THREE.MeshLambertMaterial({ map: paving }));
    plaza.position.set(0, 0.15, 10);
    plaza.receiveShadow = true;

    b.steps(17.2, 15.4, 5, 0.17, 0.36, step, 0, -1);
    for (const side of [-1, 1]) {
      for (let i = 0; i < 5; i++) {
        const x = side * (3.15 + i * 1.26);
        b.box(0.24, 0.73, 0.29, edge, x, 0.85, 6.32).box(0.34, 0.1, 0.41, stone, x, 1.56, 6.32);
        if (i === 4) continue;
        const middle = x + side * 0.63;
        b.box(1.27, 0.13, 0.2, edge, middle, 1.43, 6.32);
        b.box(1.27, 0.14, 0.28, stone, middle, 0.86, 6.32);
        for (const u of [-0.31, 0, 0.31]) b.box(0.11, 0.52, 0.12, edge, middle + u, 0.96, 6.32);
      }
      for (const z of [-6.7, 6.2]) {
        b.box(2.75, 0.2, 2.4, step, side * 10.1, 0, z);
        b.add(new THREE.SphereGeometry(0.91, 12, 7).scale(1.32, 0.48, 0.78), '#54754c', side * 10.1, 0.55, z);
      }
    }

    b.box(4.5, 0.28, 4.25, stone, 0, 0.85, -1).box(3.95, 0.33, 3.86, edge, 0, 1.13, -1);
    b.box(3.25, 3.1, 3.18, stone, 0, 1.46, -1).box(3.62, 0.12, 3.53, '#6b706d', 0, 4.56, -1);
    b.box(3.78, 0.33, 3.68, edge, 0, 4.68, -1);
    four((a, at) => {
      for (let i = -4; i <= 4; i++) {
        const [x, z] = at(i * 0.36, 1.84);
        b.add(new THREE.SphereGeometry(0.14, 8, 5).scale(0.9, 1, 0.38), '#8a8f86', x, 4.845, z - 1, a);
      }
    });
    const name = sign(2.05, 0.74, 'LÝ THÁI TỔ', '#484b47', '#d8c7a0', 148);
    name.position.set(0, 3.25, 0.597);

    const foot = 5.01;
    const robe = [[0, 0], [1.2, 0], [1.29, 0.25], [1.19, 1.48], [1.08, 2.65], [1.08, 3.2], [1.02, 3.9], [0.6, 4.34], [0.33, 4.48], [0.33, 4.68], [0, 4.68]];
    b.add(new THREE.LatheGeometry(robe.map(([r, y]) => new THREE.Vector2(r, y)), 22).scale(1, 1, 0.69), stone, 0, foot, -1);
    for (const x of [-0.36, 0.36]) b.box(0.49, 0.22, 0.44, '#717670', x, foot, -0.21);
    for (const x of [-0.68, -0.36, 0, 0.36, 0.68]) {
      b.rod([x, foot + 0.26, -0.19], [x * 0.84, foot + 2.47, -0.28], 0.025, 0.034, '#898d85', 6);
    }
    b.rod([0.84, foot + 4.04, -1.01], [1.24, foot + 2.24, -1.22], 0.26, 0.35, '#767a75', 10);
    b.rod([1.24, foot + 2.24, -1.22], [1.25, foot + 0.72, -1.04], 0.35, 0.25, '#767a75', 10);
    b.rod([-0.82, foot + 4.02, -0.96], [-1.22, foot + 3.08, -0.61], 0.34, 0.43, stone, 10);
    b.rod([-1.22, foot + 3.08, -0.61], [-1.02, foot + 3.33, -0.01], 0.43, 0.25, stone, 10);
    b.ball(0.22, edge, -1.04, foot + 3.35, 0.04);
    b.rod([-1.00, foot + 3.34, 0.02], [-1.9, foot + 3.82, 0.2], 0.105, 0.10, '#8e9087', 12);
    b.add(new THREE.SphereGeometry(0.37, 16, 12).scale(0.86, 1.22, 0.88), '#828681', 0, 9.84, -0.91);
    b.add(new THREE.SphereGeometry(0.115, 9, 6).scale(0.8, 1.24, 0.88), edge, 0, 9.87, -0.59);
    b.box(0.61, 0.51, 0.58, '#555b56', 0, 10.19, -0.99).box(0.82, 0.1, 0.83, '#717771', 0, 10.7, -0.83);
    g.add(plaza, b.mesh(), name);
  },

  // Hồ tròn lớn, giữa là vòm kính xanh hình vỏ sò; nửa sau là khán đài đá trắng bậc cong, trước có bốn trụ trắng
  pool(g, time) {
    const b = new Block();
    b.cyl(41, 41, 0.24, '#dcdad2', 0, 0, 0, 56).cyl(33.6, 33.6, 0.6, '#ebe9e2', 0, 0, 0, 56).cyl(32.8, 32.8, 0.66, '#4a7a66', 0, 0, 0, 56);
    for (let i = 0; i < 4; i++) sweep(b, [[19 + i * 5.2, 0], [19 + i * 5.2, 0.72 + i * 0.3], [41, 0.72 + i * 0.3], [41, 0]], -1.35, 1.35, i % 2 ? '#dfddd5' : '#efeee8', 0);
    b.cyl(11.4, 11.4, 0.9, '#d5d3ca', 0, 0, 0, 40);
    // vòm: nửa quả cầu dẹt, gân trắng chạy từ trước ra sau
    const R = 10.4;
    const P = (a, t) => { const v = (t - 0.5) * Math.PI; return [Math.sin(a) * R * 1.01 * Math.cos(v), 0.9 + Math.cos(a) * 7.27 * Math.cos(v), Math.sin(v) * R * 0.87]; };
    b.add(new THREE.SphereGeometry(1, 28, 14, 0, Math.PI * 2, 0, Math.PI / 2).scale(R, 7.2, R * 0.86), '#2f7fae', 0, 0.9, 0);
    for (let i = 0; i <= 8; i++) for (let j = 0; j < 10; j++) b.rod(P((i / 8 - 0.5) * 2.95, j / 10), P((i / 8 - 0.5) * 2.95, (j + 1) / 10), 0.13, 0.13, '#e8f1f4', 5);
    for (const x of [-25, -17, 17, 25]) b.box(1.1, 5.4, 1.1, '#f2f1ec', x, 0.2, 37).box(1.5, 0.4, 1.5, '#dcdad2', x, 5.6, 37);
    for (let i = 0; i < 28; i++) { // bồn hoa viền phía sau
      const a = Math.PI + (i / 27 - 0.5) * 3.5;
      b.add(new THREE.BoxGeometry(5.4, 0.4, 6), i % 2 ? '#6d8f48' : '#7a9a52', Math.sin(a) * 49, 0.2, Math.cos(a) * 49, a).ball(0.9, i % 3 ? '#55803a' : '#b8433f', Math.sin(a) * 49, 0.9, Math.cos(a) * 49);
    }
    for (const s of [-1, 1]) { // hai cụm cau vua phía trước
      b.box(22, 0.4, 13, '#6d8f48', s * 32, 0, 44).box(20, 1.1, 0.3, '#c4242a', s * 32, 0.3, 51);
      for (let i = 0; i < 7; i++) palm(b, s * 32 + (i % 4 - 1.5) * 5.4, 41 + (i >> 2) * 6, 8.5 + (i * 7 % 3));
    }
    for (let i = 0; i < 12; i++) { const a = Math.PI + (i / 11 - 0.5) * 2.9; palm(b, Math.sin(a) * 45, Math.cos(a) * 45, 8 + (i * 5 % 3)); }
    // bãi cỏ kẻ ô vuông giữa bãi xe và đường Kinh Dương Vương
    for (const s of [-1, 1]) {
      b.box(47, 0.1, 31, '#c3b48c', s * 28, 0, 110).box(47, 0.1, 31, '#c3b48c', s * 82, 0, 110);
      for (let i = 0; i < 16; i++) for (let j = 0; j < 5; j++) b.box(4.7, 0.14, 4.9, '#8a9c55', s * (7.4 + i * 5.8 + (i > 7 ? 7.4 : 0)), 0, 98 + j * 6);
    }
    b.cyl(0.14, 0.08, 20, '#e6e6e0', 0, 0, 62, 10);
    g.add(b.mesh(), jets(time, 21, 14, 0.8, 8, 4), jets(time, -21, 14, 0.8, 8, 4));
    const flag = new THREE.Mesh(new THREE.PlaneGeometry(1.5, 1, 14, 5).translate(0.76, 0, 0), clothMaterial(nationalFlag(), time));
    flag.scale.setScalar(4);
    flag.position.set(0, 17.8, 62);
    g.add(flag);
  },

  // Trung tâm Văn hóa Kinh Bắc: nhà hai tầng dài uốn vòng cung ôm lấy hồ tròn, mái đỏ hai lớp, khối giữa cao hơn hẳn
  // với một mái ngói lớn trên cùng. Gốc tọa độ là tâm hồ, nhà nằm phía -z.
  centre(g) {
    const b = new Block();
    const wall = '#ecdcb6';
    const E = 0.9;
    const Z = -112; // tâm khối giữa
    sweep(b, [[83, 0], [83, 0.8], [120, 0.8], [120, 0]], -E - 0.02, E + 0.02, '#cfc8ba', 0, 36);
    sweep(b, [[90, 0.8], [90, 8.6], [116, 8.6], [116, 0.8]], -E, E, wall, 0, 36);
    sweep(b, [[84, 8], [84, 8.5], [93, 11.2], [113, 11.2], [122, 8.5], [122, 8]], -E - 0.04, E + 0.04, ROOF_RED, 0, 36); // mái dưới
    sweep(b, [[93, 11.2], [93, 12.4], [113, 12.4], [113, 11.2]], -E + 0.05, E - 0.05, '#e9e2d2', 0, 36);
    sweep(b, [[90.5, 12.2], [90.5, 12.6], [103, 16], [115.5, 12.6], [115.5, 12.2]], -E + 0.02, E - 0.02, ROOF_RED, 0, 36); // mái trên
    for (let i = -22; i <= 22; i++) {
      const a = i * 0.04;
      b.box(0.85, 7.6, 0.85, '#f3e8cc', -Math.sin(a) * 86.5, 0.8, -Math.cos(a) * 86.5, a);
      if (i < 22) { const c = a + 0.02; b.box(2.8, 6.4, 0.2, '#6b6a5c', -Math.sin(c) * 89.8, 1.2, -Math.cos(c) * 89.8, c); }
    }
    // khối giữa cao vượt lên sau hai lớp mái cong, đội một mái ngói lớn
    b.box(56, 17, 40, wall, 0, 0.8, Z).box(57, 2.6, 41, '#8a3a32', 0, 15.4, Z).roof(70, 52, 9.6, { y: 18, z: Z, lift: 1.6, color: ROOF_RED });
    b.box(26, 0.8, 9, '#b63a2c', 0, 6.4, -81).box(24, 5.6, 0.3, '#5b4a3c', 0, 0.8, -84);
    for (const x of [-11, -3.7, 3.7, 11]) b.box(0.9, 5.8, 0.9, '#f3e8cc', x, 0.7, -77.4);
    b.box(29, 0.5, 14, '#cfc8ba', 0, 0, -80);
    g.add(b.mesh());
    const plate = sign(34, 2, 'TRUNG TÂM VĂN HÓA KINH BẮC', '#7b1f1c', '#ffdf8a', 64);
    plate.position.set(0, 16.7, Z + 20.7);
    g.add(plate);
  },

  // Nhà vuông tường kem hai bên trung tâm, mái đỏ bốn dốc rất rộng, chóp có một tầng nóc nhỏ
  pavilion(g) {
    const b = new Block();
    b.steps(40, 40, 2, 0.35, 0.8, '#cfc8ba').box(32, 7, 32, '#ecdcb6', 0, 0.7, 0);
    four((a, at) => {
      for (let i = -3; i <= 3; i++) { const [x, z] = at(i * 5.6, 18.4); b.box(0.8, 6.8, 0.8, '#f3e8cc', x, 0.7, z, a); }
      for (let i = -3; i < 3; i++) { const [x, z] = at((i + 0.5) * 5.2, 16.1); b.box(3.8, 4.8, 0.2, '#6b6a5c', x, 1.4, z, a); }
    });
    b.roof(43.5, 43.5, 6, { y: 7.6, top: [14, 14], lift: 1.1, color: ROOF_RED }).box(12.6, 1.5, 12.6, '#e9e2d2', 0, 13.4, 0).roof(17.5, 17.5, 5, { y: 14.7, lift: 0.8, color: ROOF_RED });
    g.add(b.mesh());
  },

  lakeShelter(g) {
    const b = new Block();
    b.cyl(4.4, 4.4, 0.25, '#c9c0af', 0, 0, 0, 8);
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      const x = Math.sin(a) * 3.25, z = Math.cos(a) * 3.25;
      b.cyl(0.17, 0.15, 2.9, '#d2c5ad', x, 0.25, z, 8);
    }
    b.cyl(4.25, 4.25, 0.18, '#b16b4b', 0, 3.1, 0, 8);
    b.cyl(4.25, 0.65, 1.65, '#a95437', 0, 3.28, 0, 8);
    g.add(b.mesh());
  },

  // Đảo hoa giữa ngã sáu: thảm cỏ lớn, tám bồn hoa xếp hình cánh, cây nhỏ viền quanh
  six(g) {
    const b = new Block();
    b.cyl(39, 38.8, 0.32, '#d8d4c9', 0, 0, 0, 64).cyl(38.3, 38, 0.46, '#7c9a4c', 0, 0, 0, 64);
    b.cyl(9.6, 9.4, 0.62, '#59663f', 0, 0, 0, 8);
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      const [x, z] = [Math.sin(a), Math.cos(a)];
      const c = i % 4 === 2 ? '#c9b52f' : '#6f5140';
      b.add(new THREE.CylinderGeometry(1, 1, 0.7, 28).scale(5.6, 1, 9.4).rotateY(a).translate(x * 20.5, 0.35, z * 20.5), c);
      b.add(new THREE.CylinderGeometry(1, 1, 0.9, 20).scale(3.1, 1, 5).rotateY(a).translate(x * 21, 0.45, z * 21), i % 2 ? '#5f7a3c' : '#4c5c34');
      b.ball(1.9, '#3f5f2c', x * 25.4, 1.9, z * 25.4).cyl(0.16, 0.13, 1.4, '#6d5a48', x * 25.4, 0.3, z * 25.4, 6);
      b.rod([x * 1.2, 0.5, z * 1.2], [x * 9, 0.62, z * 9], 0.5, 0.3, '#cfd2c4', 6); // cánh trắng ở tâm
      for (const o of [-0.2, 0.2]) b.ball(1.5, '#3f6d30', Math.sin(a + o) * 33.5, 1.5, Math.cos(a + o) * 33.5).cyl(0.12, 0.1, 1, '#6d5a48', Math.sin(a + o) * 33.5, 0.3, Math.cos(a + o) * 33.5, 6);
    }
    g.add(b.mesh());
  },

  // Tượng đài Nguyễn Văn Cừ: tượng đá xám mặc com-lê đứng trên bệ, sau lưng là bức phù điêu đá dài, trước mặt là quảng trường lát
  // đá trắng dài gần tám chục mét
  cu(g) {
    const b = new Block();
    const s = '#a3a6a5';
    b.box(46, 0.16, 82, '#a9aaa8', 0, 0, 26).box(23, 0.2, 82, '#eceae4', 0, 0, 26).box(24, 0.24, 17, '#56705f', 0, 0, 57).box(21, 0.28, 14, '#7e9a86', 0, 0, 57);
    for (const x of [-1, 1]) for (let i = 0; i < 9; i++) b.box(1.2, 0.6, 5, '#b7b2a6', x * 24.5, 0, -8 + i * 8.4).box(1.7, 1.2, 4.6, '#55803a', x * 24.5, 0.4, -8 + i * 8.4);
    // hai bãi cỏ kẻ ô hai bên
    for (const x of [-1, 1]) {
      b.box(48, 0.12, 48, '#c9c2b4', x * 47, 0, 37);
      for (let i = 0; i < 8; i++) for (let j = 0; j < 8; j++) b.box(5, 0.16, 5, '#7d9a52', x * 47 + (i - 3.5) * 5.8, 0, 37 + (j - 3.5) * 5.8);
    }
    // bức phù điêu: năm mảng, giữa cao hơn, mép trên bậc xiên
    b.box(31, 0.8, 3, '#6f7471', 0, 0.1, -7);
    for (const [x, w, h] of [[-11.8, 7, 4.3], [-6.2, 4.2, 4.9], [0, 8.2, 5.4], [6.2, 4.2, 5.1], [11.8, 7, 4.3]]) b.box(w + 0.02, h, 1.1, '#b1b4b2', x, 0.9, -7).box(w - 0.6, h - 1.1, 0.24, '#a1a5a3', x, 1.4, -6.4);
    b.box(8, 0.5, 7, '#9a9d9b', 0, 0.16, -3.6).box(4.5, 5.3, 3.8, '#aeb1af', 0, 0.6, -3.9).box(5, 0.35, 4.2, '#9a9d9b', 0, 5.8, -3.9);
    const y = 6.15;
    const z = -3.9;
    for (const x of [-1, 1]) b.rod([x * 0.62, y, z + 0.1], [x * 0.5, y + 3.6, z], 0.46, 0.62, s, 12).box(0.8, 0.3, 1.5, s, x * 0.64, y, z + 0.3); // ống quần, giày
    b.add(new THREE.CylinderGeometry(1.24, 1.16, 2.9, 14).scale(1, 1, 0.66).translate(0, 1.45, 0), s, 0, y + 3.05, z); // áo vest
    b.add(new THREE.SphereGeometry(1.24, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2).scale(1, 0.55, 0.66), s, 0, y + 5.95, z);
    b.box(0.6, 1.6, 0.12, '#c4c7c5', 0, y + 4.7, z + 0.78).cyl(0.36, 0.32, 0.5, s, 0, y + 6.4, z, 10); // ngực áo sơ mi, cổ
    b.add(new THREE.SphereGeometry(0.62, 16, 12).scale(0.86, 1.08, 0.94), s, 0, y + 7.3, z + 0.03).add(new THREE.SphereGeometry(0.64, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2).scale(0.9, 0.9, 1), '#8d908f', 0, y + 7.42, z - 0.05);
    b.rod([1.25, y + 6, z], [1.5, y + 4.4, z], 0.42, 0.38, s).rod([1.5, y + 4.4, z], [1.45, y + 2.9, z + 0.25], 0.38, 0.28, s).box(0.7, 0.9, 0.2, s, 1.5, y + 2.3, z + 0.3); // tay buông cầm sách
    b.rod([-1.25, y + 6, z], [-1.6, y + 4.6, z + 0.1], 0.42, 0.38, s).rod([-1.6, y + 4.6, z + 0.1], [-1.15, y + 5, z + 1.35], 0.38, 0.26, s).ball(0.3, s, -1.1, y + 5.1, z + 1.5); // tay đưa ra trước
    g.add(b.mesh());
    const plate = sign(3.4, 1.1, 'NGUYỄN VĂN CỪ', '#aeb1af', '#54585a', 120);
    plate.position.set(0, 3.9, -1.96);
    g.add(plate);
  },

  // Đền thờ trên hồ sen, mặt chính quay về sân Kết đoàn và trục đài tưởng niệm.
  'bac-ho'(g) {
    const b = new Block();
    b.steps(14.2, 14.2, 3, 0.23, 0.45, '#cbc7bc');
    b.box(12.9, 3.5, 12.9, '#763b2a', 0, 0.69, 0);
    for (const x of [-5.9, -3.5, -1.2, 1.2, 3.5, 5.9]) {
      b.cyl(0.17, 0.17, 3.4, '#503025', x, 0.79, 6.57, 8);
    }
    b.roof(16.4, 15.9, 1.8, { y: 4.1, top: [8.9, 8.5], lift: 0.7 });
    b.box(8.8, 1.28, 8.4, '#75392b', 0, 5.62, 0);
    b.roof(10.5, 10.2, 1.85, { y: 6.9, lift: 0.65 });
    b.box(3.8, 0.36, 14, '#c9c5ba', 0, 0, 15);
    g.add(b.mesh());
  },

  'van-mieu-memorial'(g) {
    const b = new Block();
    b.cyl(13.5, 13.1, 0.48, '#cccac4', 0, 0, 0, 32);
    b.cyl(10.2, 9.7, 1.1, '#afaca6', 0, 0.48, 0, 24);
    b.steps(8, 7, 5, 0.24, 0.37, '#c9c7c0', 0, 5.4);
    b.box(5.4, 1.7, 4.3, '#e1dfd8', 0, 1.58, 0);
    for (const [x, height, z] of [[-1.3, 9.8, 0.4], [0, 12.8, -0.25], [1.3, 10.5, 0.45]]) {
      b.cyl(1.65, 0.42, height, '#e4e2d9', x, 3.28, z, 4);
    }
    g.add(b.mesh());
  },

  // Tháp đồng hồ: trụ đá vuông thon, đầu tháp phình ra mang mặt đồng hồ bốn phía
  clock(g) {
    const b = new Block();
    const c = '#b79a72';
    b.cyl(13.8, 13.6, 0.32, '#d8d4c9', 0, 0, 0, 44).cyl(13.2, 13, 0.46, '#6d9b48', 0, 0, 0, 44).steps(4.6, 4.6, 3, 0.35, 0.5, '#cbb893');
    b.box(2.5, 9.4, 2.5, c, 0, 1, 0);
    for (let i = 0; i < 7; i++) b.box(2.62, 0.08, 2.62, '#9c8059', 0, 2.1 + i * 1.2, 0);
    b.box(3, 0.5, 3, '#a78a62', 0, 10.2, 0).box(3.7, 4.2, 3.7, c, 0, 10.7, 0).box(4.3, 0.45, 4.3, '#a78a62', 0, 14.9, 0).box(3.4, 0.7, 3.4, c, 0, 15.35, 0).box(3.9, 0.3, 3.9, '#8f744f', 0, 16.05, 0);
    for (let i = 0; i < 18; i++) b.ball(0.6, i % 3 ? '#4f7f38' : '#c9342f', Math.cos(i * 0.349) * 10.6, 0.8, Math.sin(i * 0.349) * 10.6);
    g.add(b.mesh(), ...dials(2.9, 12.8, 1.87));
  },

  // Lầu Sao Khuê: bốn trụ đá xám kề nhau chừa khe ở giữa, mỗi mặt treo một ô vuông vàng có hình mặt trời tỏa tia, chân trụ có
  // tượng vàng, trên cùng là khối mái vàng vát cạnh, bốn cánh mái chìa ra rồi hếch lên, nóc là hộp vuông
  wings(g) {
    const b = new Block();
    const gold = '#cf9a2c';
    const dark = '#a87716';
    const stone = '#a5abb0';
    b.cyl(19.2, 19, 0.32, '#d8d4c9', 0, 0, 0, 52).cyl(18.6, 18.3, 0.46, '#6d9b48', 0, 0, 0, 52);
    b.box(13, 0.7, 13, '#8d4f48', 0, 0.3, 0).box(9.4, 0.8, 9.4, '#b9b4b0', 0, 1, 0).box(7, 0.5, 7, '#c4c1bd', 0, 1.8, 0);
    // hai bồn phun cong hai bên, luống hoa đỏ viền ngoài
    for (const s of [0, Math.PI]) {
      for (const [r0, r1, h, c] of [[11.2, 14.6, 0.9, '#d9dcd6'], [11.8, 14, 0.96, '#6fae9c'], [15.2, 16.6, 0.8, '#8f2f3c'], [16.8, 17.8, 0.95, '#a8b83c']]) sweep(b, [[r0, 0], [r0, h], [r1, h], [r1, 0]], s - 0.72, s + 0.72, c, 0, 14);
    }
    const y = 2.3;
    for (const x of [-1, 1]) for (const z of [-1, 1]) {
      b.box(1.45, 9.6, 1.45, stone, x * 1.35, y, z * 1.35).box(1.62, 0.25, 1.62, '#8e959a', x * 1.35, y + 9.6, z * 1.35);
      b.box(1, 2.2, 1, gold, x * 1.35, y + 9.8, z * 1.35).box(1.35, 0.4, 1.35, dark, x * 1.35, y + 9.8, z * 1.35); // cổ trụ mạ vàng
    }
    b.box(1.1, 9.6, 1.1, '#7f868b', 0, y, 0);
    four((a, at) => {
      const put = (w, h, d, c, u, v, o) => { const [x, z] = at(u, o); b.box(w, h, d, c, x, v, z, a); };
      put(2.9, 2.9, 0.28, gold, 0, y + 4.9, 2.2);
      put(2.3, 2.3, 0.1, '#6b5320', 0, y + 5.2, 2.34);
      const [cx, cz] = at(0, 2.42);
      for (let i = 0; i < 6; i++) b.add(new THREE.BoxGeometry(0.14, 2.2, 0.08).rotateZ((i * Math.PI) / 6).rotateY(a), gold, cx, y + 6.35, cz);
      b.add(new THREE.CylinderGeometry(0.5, 0.5, 0.16, 18).rotateX(Math.PI / 2).rotateY(a), gold, cx, y + 6.35, cz);
      // tượng liền anh liền chị cách điệu đứng dưới chân
      const [fx, fz] = at(0, 2.75);
      b.add(new THREE.CylinderGeometry(0.42, 0.75, 2.6, 6).translate(0, 1.3, 0), gold, fx, y - 0.1, fz, a).add(new THREE.CylinderGeometry(0.7, 0.45, 0.45, 6), dark, fx, y + 2.6, fz, a).ball(0.34, gold, fx, y + 3, fz);
      // cánh mái: đi ra hơi hạ xuống rồi hếch đầu lên
      const w0 = 2.5;
      const prof = [[1.1, 13.5, w0], [3.2, 12.2, w0 * 0.95], [4.9, 12.5, w0 * 0.72], [5.9, 13.3, w0 * 0.5]];
      for (let i = 0; i < 3; i++) {
        const [[o0, y0, k0], [o1, y1, k1]] = [prof[i], prof[i + 1]];
        const v = [];
        for (const [o, h, k] of [[o0, y0, k0], [o1, y1, k1]]) for (const [u, t] of [[-k, 0], [k, 0], [k, -0.75], [-k, -0.75]]) { const [x, z] = at(u, o); v.push([x, h + t, z]); }
        const pos = [];
        for (const f of [[0, 4, 5, 1], [3, 2, 6, 7], [1, 5, 6, 2], [0, 3, 7, 4], [4, 7, 6, 5], [0, 1, 2, 3]]) for (const n of [f[0], f[1], f[2], f[0], f[2], f[3]]) pos.push(...v[n]);
        const geo = new THREE.BufferGeometry();
        geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
        geo.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array((pos.length / 3) * 2), 2));
        geo.computeVertexNormals();
        b.add(geo, i === 1 ? '#c28d22' : gold, 0, y, 0);
      }
    });
    b.box(4.6, 1, 4.6, dark, 0, y + 12, 0).add(new THREE.CylinderGeometry(2.1, 3.5, 1.7, 4).rotateY(Math.PI / 4).translate(0, 0.85, 0), gold, 0, y + 12.8, 0).box(2.9, 1.5, 2.9, gold, 0, y + 14.4, 0).box(3.1, 0.25, 3.1, dark, 0, y + 15.9, 0);
    for (let i = 0; i < 14; i++) { const a = (i / 14) * Math.PI * 2; b.cyl(0.04, 0.04, 2.6, '#e8e8e4', Math.cos(a) * 18, 0.4, Math.sin(a) * 18, 5).box(0.75, 0.5, 0.04, '#d8201c', Math.cos(a) * 18 + 0.4, 2.4, Math.sin(a) * 18); }
    g.add(b.mesh());
  },

  // Thủy đình nhỏ tám cạnh, mái ngói cam, đứng giữa ao sát đường vào Đền Cùng; cầu đá nối ra bờ
  water(g) {
    const b = new Block();
    b.cyl(3.6, 3.6, 0.7, '#cfc9bb', 0, 0.35, 0, 8).box(1.4, 0.3, 8, '#cfc9bb', 0, 0.75, 6.4);
    for (const x of [-0.75, 0.75]) b.box(0.12, 0.6, 7.4, '#dedacd', x, 1.05, 6.6);
    for (let i = 0; i < 8; i++) {
      const a = ((i + 0.5) / 8) * Math.PI * 2;
      b.cyl(0.17, 0.17, 3, '#8c4a34', Math.sin(a) * 2.9, 1.05, Math.cos(a) * 2.9, 8).cyl(0.14, 0.14, 1.2, '#cfc9bb', Math.sin(a) * 3.1, -0.4, Math.cos(a) * 3.1, 8);
    }
    tent(b, 8, 4.3, 1.5, { y: 3.9, top: 1.9, lift: 0.6, color: '#c8623c' });
    b.cyl(1.75, 1.75, 0.8, '#e6dcc4', 0, 5.2, 0, 8);
    tent(b, 8, 2.9, 1.9, { y: 5.9, lift: 0.5, color: '#c8623c' });
    b.ball(0.22, '#e6ddcc', 0, 7.95, 0);
    g.add(b.mesh());
  },

  // Nhà hát Dân ca Quan họ: mái xanh vuông võng như tấm vải căng bốn góc, giữa khoét giếng trời tròn; dưới mái là vách lưới màu
  // gạch nung uốn theo mái, một tầng hiên xám hếch góc, rồi hàng cột tròn và vách kính tầng trệt
  theatre(g) {
    const b = new Block();
    g.scale.set(0.945, 1, 0.945); // cạnh mái đo trên ảnh vệ tinh là 63 m
    const W = 33.5; // nửa cạnh mái
    const sag = (u, r) => 4.4 * u ** 2 * r ** 2; // góc cao hơn giữa cạnh bao nhiêu
    /** Mặt trải từ vành trong ra vành ngoài, theo từng mặt nhà. f(u, t) trả về [ngang, cao, ra ngoài]. */
    const skin = (f, color, N = 20, M = 6) => four((a, at) => {
      const pos = [];
      const idx = [];
      for (let j = 0; j <= M; j++) for (let i = 0; i <= N; i++) { const [p, h, o] = f((i / N) * 2 - 1, j / M); const [x, z] = at(p, o); pos.push(x, h, z); }
      for (let j = 0; j < M; j++) for (let i = 0; i < N; i++) { const n = j * (N + 1) + i; idx.push(n, n + N + 2, n + 1, n, n + N + 1, n + N + 2); }
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      geo.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array((pos.length / 3) * 2), 2));
      geo.setIndex(idx);
      geo.computeVertexNormals();
      b.add(geo, color);
    });
    const R = 12.4; // giếng trời
    const top = (u, t, dy = 0) => {
      const a = (u * Math.PI) / 4;
      const p0 = [Math.sin(a) * R, Math.cos(a) * R];
      const p = [p0[0] + (u * W - p0[0]) * t, p0[1] + (W - p0[1]) * t];
      return [p[0], 20.4 + 1.4 * t * t + sag(u, t) + dy, p[1]];
    };
    skin((u, t) => top(u, t), '#3f79bd');
    skin((u, t) => top(u, t, -1.1 * t - 0.2), '#7d8184');
    skin((u, t) => { const [x, h] = top(u, 1); return [x * (1 + t * 0.006), h + 0.25 - t * 1.6, W * (1 + t * 0.006)]; }, '#c3c8ca', 20, 1); // diềm mái
    skin((u, t) => { const a = (u * Math.PI) / 4; return [Math.sin(a) * R, 20.7 - t * 9, Math.cos(a) * R]; }, '#d9cdb0', 12, 1);
    b.cyl(R, R, 0.3, '#cbb98f', 0, 11.5, 0, 40);
    // vách kính lùi vào dưới mái, rồi vách lưới
    skin((u, t) => [u * 28.6, 10 + t * (10.4 + sag(u, 0.85)), 28.6], '#4c5a60', 12, 1);
    const S = 30.6;
    skin((u, t) => [u * S, 9.9 + sag(u, 0.86) * 0.9 + t * 8.6, S], '#a5694b', 20, 1);
    four((a, at) => {
      for (let i = -8; i <= 8; i++) { const u = i / 8; const [x, z] = at(u * S, S + 0.12); b.box(0.3, 8.6, 0.12, '#8b5239', x, 9.9 + sag(u, 0.86) * 0.9, z, a); }
      for (let i = -9; i <= 9; i++) { const u = i / 9; const [x, z] = at(u * S, S - 0.4); b.box(0.16, 3, 0.16, '#5d6468', x, 18.3 + sag(u, 0.86) * 0.9, z, a); }
    });
    // hoa văn của vách lưới: hàng ô tròn sẫm
    four((a, at) => { for (let i = -17; i <= 17; i++) for (let j = 0; j < 4; j++) { const u = i / 17.8; const [x, z] = at(u * S, S + 0.06); b.add(new THREE.CircleGeometry(0.66, 8).rotateY(a), '#7c4630', x, 11.1 + sag(u, 0.86) * 0.9 + j * 2.05, z); } });
    // hiên dưới: mặt trên xám, gầm gỗ sẫm, góc hếch
    const eave = (u, t, dy = 0) => { const o = 27 + t * 6.2; return [u * o, 8.6 - t * 0.5 + 4 * u ** 2 * t ** 2 + dy, o]; };
    skin((u, t) => eave(u, t), '#8f979c');
    skin((u, t) => eave(u, t, -0.9), '#4a2a20');
    skin((u, t) => { const [x, h, o] = eave(u, 1); return [x, h - t * 0.95, o + 0.02]; }, '#c3c8ca', 20, 1);
    // tầng trệt
    b.box(66, 1.6, 66, '#8a5a47', 0, 0, 0).box(46, 8, 46, '#35444b', 0, 1.6, 0);
    four((a, at) => { for (let i = -9; i <= 9; i++) { const [x, z] = at(i * 2.75, 25.6); b.cyl(0.55, 0.55, 8.6 + (Math.abs(i) > 7 ? 1 : 0), '#8f5742', x, 1.6, z, 12); } });
    // hai sảnh vào: bậc đá đen rộng, giàn gỗ trên bốn trụ
    for (const a of [0, Math.PI / 2]) {
      const at = (u, o) => [Math.cos(a) * u + Math.sin(a) * o, -Math.sin(a) * u + Math.cos(a) * o];
      const put = (w, h, d, c, u, v, o) => { const [x, z] = at(u, o); b.box(w, h, d, c, x, v, z, a); };
      for (let i = 0; i < 5; i++) put(28 - i * 2.2, 0.33 * (i + 1), 9 - i * 1.6, '#2b2f30', 0, 0, 36.5 - i * 0.8);
      for (const u of [-6.4, -2.2, 2.2, 6.4]) put(0.9, 5.4, 0.9, '#8f5742', u, 1.5, 36);
      for (let i = 0; i < 3; i++) put(13 + i * 3, 0.5, 6 + i * 1.6, i % 2 ? '#8a4f36' : '#a4623f', 0, 6.7 + i * 0.6, 35.4);
    }
    g.add(b.mesh());
    const plate = sign(17, 1.7, 'NHÀ HÁT DÂN CA QUAN HỌ BẮC NINH', '#c9201c', '#ffe25a', 62);
    plate.position.set(0, 6.9, 39.9);
    g.add(plate);
  },

  // Cổng ngoài Đền Cùng - Giếng Ngọc: ba lối, xây gạch trát vữa vàng ngả xám, gác giữa có ô cửa tròn và hai tầng mái
  gate(g) {
    const b = new Block();
    triple(b, { wall: '#a8956c', tile: '#6a4a3e', door: '#3c3f3a', gap: 4.4, side: 1.9 });
    g.add(b.mesh());
    const red = sign(4.2, 0.8, 'ĐỀN CÙNG - GIẾNG NGỌC', '#b3161c', '#ffe08a', 80);
    red.position.set(0, 4.25, 0.7);
    g.add(red);
  },

  // Đảo tròn đầu đường Nguyễn Văn Cừ: bãi cỏ, giữa là cột đèn pha cao
  mast(g) {
    const b = new Block();
    b.cyl(15, 14.8, 0.32, '#d8d4c9', 0, 0, 0, 44).cyl(14.4, 14.2, 0.46, '#6d9b48', 0, 0, 0, 44).cyl(3, 2.8, 0.7, '#55803a', 0, 0, 0, 20);
    for (let i = 0; i < 12; i++) { const a = (i / 12) * Math.PI * 2; b.box(0.5, 0.52, 8, '#8f7a45', Math.sin(a) * 8, 0, Math.cos(a) * 8, a); }
    b.cyl(0.28, 0.14, 21, '#a7adb0', 0, 0, 0, 10).cyl(1.3, 1.3, 0.4, '#4a5054', 0, 20.6, 0, 14);
    g.add(b.mesh());
  },

  // Vincom Plaza: đế ba tầng ốc sọc trắng xám, góc vát nhìn ra vòng xuyến, dải kính và băng sẫm trên đầu; hai tháp căn hộ
  // trắng ba chục tầng có sọc xám. Tọa độ khối lấy theo ảnh vệ tinh, gốc ở giữa khối nhà.
  vincom(g) {
    const b = new Block();
    const at = (x, z) => [x - 672, z - 400]; // tọa độ bản đồ sang tọa độ khối
    const base = [[617, 391], [679, 312], [720, 344], [672, 405], [709, 434], [691, 456], [656, 429], [620, 432]].map(([x, z]) => at(x, z));
    const [mx, mz] = at(660, 392);
    const slab = (pts, y0, y1, color, grow = 0) => {
      const sh = new THREE.Shape(pts.map(([x, z]) => { const l = Math.hypot(x - mx, z - mz); return new THREE.Vector2(x + ((x - mx) / l) * grow, -(z + ((z - mz) / l) * grow)); }));
      b.add(new THREE.ExtrudeGeometry(sh, { depth: y1 - y0, bevelEnabled: false }).rotateX(-Math.PI / 2), color, 0, y0, 0);
    };
    slab(base, 0, 4.6, '#3a434a', -0.6);
    slab(base, 4.6, 9.4, '#ecebe6');
    slab(base, 9.4, 13, '#55738a', -0.3);
    slab(base, 13, 17.4, '#3b3a42', 0.4);
    slab(base, 17.4, 17.7, '#9a9c98', 0.2);
    base.forEach((p, i) => { // sọc xám trên dải trắng
      const q = base[(i + 1) % base.length];
      const l = Math.hypot(q[0] - p[0], q[1] - p[1]);
      const a = Math.atan2(q[0] - p[0], q[1] - p[1]) + Math.PI / 2;
      for (let s = 1.5; s < l; s += 2.4) b.box(1.1, 4.8, 0.3, '#8a8f94', p[0] + ((q[0] - p[0]) * s) / l, 4.6, p[1] + ((q[1] - p[1]) * s) / l, a);
    });
    g.add(b.mesh());
    const ns = [[699, 341], [683, 431]]; // tâm hai tháp
    for (const [x, z] of ns) {
      const t = new Block();
      const [p, q] = at(x, z);
      const H = 98;
      const yaw = -0.68;
      const u = [Math.cos(yaw), -Math.sin(yaw)];
      const v = [Math.sin(yaw), Math.cos(yaw)];
      const put = (w, h, d, c, i, y0, j) => t.box(w, h, d, c, p + u[0] * i + v[0] * j, y0, q + u[1] * i + v[1] * j, yaw);
      put(46, H, 21, '#eceae4', 0, 13, 0);
      for (const i of [-23.2, 23.2]) put(0.5, H, 9, '#6f767c', i, 13, 0);
      for (const j of [-1, 1]) {
        for (const i of [-15, -5, 5, 15]) { put(4.6, H, 1.2, '#7b838a', i, 13, j * 10.6); put(2, H + 3, 1.6, '#f6f5f1', i + 5, 13, j * 10.8); }
        for (let f = 0; f < 30; f++) put(43, 0.7, 0.5, '#c9ccca', 0, 14.4 + f * 3.25, j * 10.9);
      }
      put(30, 4, 14, '#d9d6cd', 0, 13 + H, 0);
      g.add(t.mesh());
    }
  },

  // Khách sạn Vinpearl: tháp kính xanh hơn ba chục tầng, dải trắng chạy dọc hai mép, đế trắng ba tầng
  vinpearl(g) {
    const b = new Block();
    b.box(50, 13, 44, '#e9e8e2', 0, 0, 0).box(50.4, 2.4, 44.4, '#5d7d92', 0, 4.6, 0).box(50.4, 2.4, 44.4, '#5d7d92', 0, 9, 0);
    const H = 112;
    b.box(34, H, 20, '#3f688c', 0, 13, -4);
    for (const x of [-1, 1]) b.box(3, H, 20.6, '#eceae4', x * 15.8, 13, -4).box(1.4, H + 5, 21, '#eceae4', x * 5, 13, -4);
    for (let i = 0; i < 32; i++) b.box(34.3, 0.5, 20.3, '#8fb0c6', 0, 15.6 + i * 3.4, -4);
    b.box(34.6, 30, 20.7, '#dcdcd6', 0, 13 + H - 34, -4).box(20, 6, 14, '#cfd2cf', 0, 13 + H, -4);
    for (let i = 0; i < 9; i++) b.box(34.9, 1.5, 21, '#48606f', 0, 13 + H - 32 + i * 3.4, -4);
    g.add(b.mesh());
  },

  // Trung tâm Đối ngoại Quốc tế Phoenix: nhà tròn mái trắng có vòm kính xanh ở giữa, một dải nhà cong kéo ra phía sau.
  // Hình mặt bằng theo ảnh vệ tinh, mặt đứng chưa có ảnh nên để trơn.
  drum(g) {
    const b = new Block();
    for (let i = 0; i < 7; i++) b.cyl(26, 26, 2.1, '#6f8c9c', 0, 0.3 + i * 3.4, 0, 48).cyl(26.8, 26.8, 1.3, '#eceae4', 0, 2.4 + i * 3.4, 0, 48);
    b.cyl(27.6, 27.6, 1, '#f1f0ec', 0, 24, 0, 48).cyl(23, 21, 1.4, '#f6f5f2', 0, 25, 0, 48).cyl(9.6, 9.6, 1.2, '#dfe3e4', 0, 26, 0, 32);
    b.add(new THREE.SphereGeometry(9.2, 24, 8, 0, Math.PI * 2, 0, Math.PI / 2).scale(1, 0.32, 1), '#7fa9d6', 0, 27.2, 0);
    b.box(25, 11, 22, '#e4e2da', 30, 0, 46, -0.62).box(25.4, 1.8, 22.4, '#6f8c9c', 30, 3.2, 46, -0.62).box(25.4, 1.8, 22.4, '#6f8c9c', 30, 7.2, 46, -0.62).box(23, 0.3, 20, '#7fb08c', 30, 11, 46, -0.62);
    for (let i = 0; i < 16; i++) { const a = -1.9 + i * 0.19; b.box(3.2, 5.5, 5.2, '#efeeea', 43 + Math.cos(a) * 23, 0, 33 + Math.sin(a) * 23, -a); } // dải nhà cong
    g.add(b.mesh());
  },

  lake(g, time) { g.add(jets(time, 0, 0, 0, 12, 9), jets(time, 24, 10, 0, 8, 6)); },
  twin(g, time) { g.add(jets(time, 0, 0, 0, 12, 8)); },
};

/** Mặt đồng hồ, chỉ đúng giờ thật lúc vào phố. */
function dials(size, y, out, sides = 4) {
  const map = canvas(256, 256, (x) => {
    x.fillStyle = '#fbfaf2';
    x.beginPath();
    x.arc(128, 128, 126, 0, 7);
    x.fill();
    x.strokeStyle = '#2b2b2b';
    x.lineWidth = 9;
    x.stroke();
    x.translate(128, 128);
    for (let i = 0; i < 12; i++) {
      x.fillStyle = '#2b2b2b';
      x.fillRect(-4, -110, 8, i % 3 ? 14 : 26);
      x.rotate(Math.PI / 6);
    }
    const t = new Date();
    for (const [a, l, w] of [[(t.getHours() % 12) / 6 + t.getMinutes() / 360, 58, 13], [t.getMinutes() / 30, 88, 8]]) {
      x.save();
      x.rotate(a * Math.PI);
      x.fillRect(-w / 2, -l, w, l + 12);
      x.restore();
    }
  });
  const mat = new THREE.MeshLambertMaterial({ map, transparent: true, emissive: '#ffffff', emissiveMap: map, emissiveIntensity: 0.25 });
  return Array.from({ length: sides }, (_, i) => {
    const a = (i * Math.PI * 2) / sides;
    const m = new THREE.Mesh(new THREE.PlaneGeometry(size, size), mat);
    m.position.set(Math.sin(a) * out, y, Math.cos(a) * out);
    m.rotation.y = a;
    return m;
  });
}

/** Tia nước: các hạt bay theo đường ném xiên rồi lặp lại. */
function jets(time, x, z, y, streams, h) {
  const per = 34;
  const pos = [];
  const seed = [];
  for (let i = 0; i < streams; i++) for (let j = 0; j < per; j++) {
    const a = (i / streams) * Math.PI * 2;
    pos.push(Math.cos(a), 0, Math.sin(a));
    seed.push(j / per + Math.random() * 0.02, 0.9 + Math.random() * 0.2);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('aSeed', new THREE.Float32BufferAttribute(seed, 2));
  g.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, h / 2, 0), h * 1.6);
  const mat = new THREE.PointsMaterial({ color: '#eefaff', size: 0.34, transparent: true, opacity: 0.6, depthWrite: false });
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.uTime = time;
    sh.uniforms.uHigh = { value: h };
    sh.vertexShader = `attribute vec2 aSeed;\nuniform float uTime, uHigh;\n${sh.vertexShader}`.replace('#include <begin_vertex>', /* glsl */ `
      float k = fract(aSeed.x + uTime * 0.55);
      vec3 transformed = vec3(position.x * k * uHigh * 0.55, 4.0 * k * (1.0 - k) * uHigh * aSeed.y, position.z * k * uHigh * 0.55);`);
  };
  const m = new THREE.Points(g, mat);
  m.position.set(x, y, z);
  return m;
}

/** marks: [[id, tên, x, z, hướng nhìn ra đường], ...] */
export function buildMarks(marks, time) {
  return marks.map(([id, name, x, z, yaw]) => {
    const g = new THREE.Group();
    (BUILD[id] ?? WEST_LAKE[id])?.(g, time);
    g.position.set(x, 0, z);
    g.rotation.y = yaw;
    g.userData.name = name;
    return g;
  });
}

/** Cổng bắc ngang đường: chạy tới theo hướng +z thì thấy chữ front, theo hướng ngược lại thì thấy chữ back. */
export function buildArch(front, back, span, colors, event = 'BẮC NINH LEGACY MARATHON') {
  const g = new THREE.Group();
  const b = new Block();
  for (const s of [-1, 1]) {
    b.box(1.1, 7.4, 1.1, colors[0], (s * span) / 2, 0, 0).box(1.7, 0.5, 1.7, '#2a2a2a', (s * span) / 2, 0, 0);
    for (let i = 0; i < 4; i++) b.box(1.16, 0.35, 1.16, colors[1], (s * span) / 2, 1.4 + i * 1.5, 0);
  }
  b.box(span + 1.1, 2.3, 1, colors[0], 0, 5.6, 0);
  g.add(b.mesh());
  const face = (title) => new THREE.MeshBasicMaterial({ toneMapped: false, color: '#e4e4e4', map: canvas(2048, 360, (x, w, h) => {
    x.fillStyle = colors[0];
    x.fillRect(0, 0, w, h);
    x.fillStyle = colors[1];
    x.fillRect(0, h - 26, w, 26);
    x.textAlign = 'center';
    x.textBaseline = 'middle';
    x.font = `italic 800 190px ${FONT}`;
    x.fillText(title, w / 2, 118);
    x.fillStyle = '#ffffff';
    x.font = `italic 800 92px ${FONT}`;
    x.fillText(event, w / 2, 262, w - 75);
  }) });
  for (const s of [1, -1]) {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(span + 1, 2.2), face(s > 0 ? back : front));
    m.position.set(0, 6.75, s * 0.52);
    m.rotation.y = s > 0 ? 0 : Math.PI;
    g.add(m);
  }
  return g;
}
