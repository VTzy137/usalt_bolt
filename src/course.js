import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { INNER, LANES, LANE_W, LAP, OUTER, laneD, sample, sampleStraight, wrap } from './track.js';
import { km } from './races.js';
import { crowdMesh } from './crowd.js';
import { FONT, canvas, paintGeo } from './kit.js';

// Vật phẩm (xu, nước tăng lực, tia sét) và rào chắn trên đường chạy.

const std = (color, extra = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.4, ...extra });

const coinGeo = mergeGeometries([
  new THREE.CylinderGeometry(0.27, 0.27, 0.06, 24).rotateX(Math.PI / 2),
  new THREE.TorusGeometry(0.27, 0.035, 8, 28),
  new THREE.BoxGeometry(0.09, 0.26, 0.09),
]);
const coinMat = std('#ffc52e', { metalness: 0.35, roughness: 0.3, emissive: '#a85f00', emissiveIntensity: 0.55 });

const bottleGeo = new THREE.LatheGeometry(
  [[0, 0], [0.14, 0], [0.15, 0.05], [0.15, 0.2], [0.125, 0.25], [0.15, 0.3], [0.15, 0.42], [0.06, 0.52], [0.06, 0.56]].map(([a, b]) => new THREE.Vector2(a, b)), 18,
).translate(0, -0.3, 0);
const bottleMat = std('#25c3e8', { emissive: '#067a9c', emissiveIntensity: 0.6, roughness: 0.2 });
const capGeo = new THREE.CylinderGeometry(0.075, 0.075, 0.11, 14).translate(0, 0.31, 0);
const capMat = std('#ffffff');

const boltShape = new THREE.Shape([[0.08, 0.42], [-0.2, -0.04], [-0.02, -0.04], [-0.1, -0.42], [0.2, 0.08], [0.03, 0.08]].map(([a, b]) => new THREE.Vector2(a, b)));
const boltGeo = new THREE.ExtrudeGeometry(boltShape, { depth: 0.09, bevelEnabled: true, bevelSize: 0.02, bevelThickness: 0.02, bevelSegments: 1 }).translate(0, 0, -0.045);
const boltMat = std('#d9f53b', { emissive: '#8fb300', emissiveIntensity: 0.8 });

const ringGeo = new THREE.RingGeometry(0.34, 0.46, 28).rotateX(-Math.PI / 2);
const ringMats = {
  coin: new THREE.MeshBasicMaterial({ color: '#ffd35c', transparent: true, opacity: 0.45, depthWrite: false }),
  drink: new THREE.MeshBasicMaterial({ color: '#7be7ff', transparent: true, opacity: 0.7, depthWrite: false }),
  bolt: new THREE.MeshBasicMaterial({ color: '#e8ff5c', transparent: true, opacity: 0.8, depthWrite: false }),
};

const HURDLE_H = 0.72;
const SEE = 230; // nhìn trước bao nhiêu mét
const legGeo = mergeGeometries([-1, 1].flatMap((s) => [
  new THREE.BoxGeometry(0.05, HURDLE_H, 0.05).translate(s * (LANE_W / 2 - 0.1), HURDLE_H / 2, 0),
  new THREE.BoxGeometry(0.05, 0.04, 0.5).translate(s * (LANE_W / 2 - 0.1), 0.02, -0.2),
]));
const legMat = std('#2b3a38');
const barGeo = new THREE.BoxGeometry(LANE_W - 0.1, 0.15, 0.04).translate(0, HURDLE_H - 0.05, 0);
let barMat;
function hurdleBarMat() {
  if (barMat) return barMat;
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 32;
  const x = c.getContext('2d');
  x.fillStyle = '#f7f5ee';
  x.fillRect(0, 0, 256, 32);
  x.fillStyle = '#d5402b';
  for (let i = 0; i < 4; i++) x.fillRect(i * 64 + 16, 0, 32, 32);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return (barMat = std('#ffffff', { map: t }));
}

// ---------- trạm tiếp sức ----------
const TABLE_L = 2.6;
const TABLE_KINDS = { water: ['NƯỚC', '#1c7fc4', '#f4fbff'], fruit: ['HOA QUẢ', '#2f8f4e', '#ffffff'], gel: ['GEL', '#e8641b', '#ffd23f'] };
const NEXT = { water: 0, fruit: 8, gel: 17 }; // bàn sau cách bàn nước bao nhiêu mét, đủ để uống xong rồi với tiếp
const clothGeo = new THREE.BoxGeometry(0.75, 0.82, TABLE_L).translate(0, 0.41, 0);
const cupsGeo = mergeGeometries(Array.from({ length: 24 }, (_, i) =>
  new THREE.CylinderGeometry(0.042, 0.032, 0.11, 10).translate(((i % 3) - 1) * 0.2, 0.875, (Math.floor(i / 3) - 3.5) * 0.31)));
// khay hoa quả: chuối cắt đôi, cam bổ múi, dưa hấu cắt miếng
const fruitGeo = mergeGeometries([
  ...[-0.86, 0, 0.86].map((z) => paintGeo(new THREE.BoxGeometry(0.62, 0.03, 0.74).translate(0, 0.835, z), '#f2f0ea')),
  ...Array.from({ length: 12 }, (_, i) => paintGeo(new THREE.TorusGeometry(0.09, 0.022, 6, 8, 1.5).rotateX(-Math.PI / 2).translate(-0.2 + (i % 3) * 0.19, 0.875, -1.05 + Math.floor(i / 3) * 0.16), i % 4 ? '#f3cf35' : '#e6bd2a')),
  ...Array.from({ length: 15 }, (_, i) => paintGeo(new THREE.SphereGeometry(0.05, 10, 6, 0, Math.PI).rotateX(-Math.PI / 2).rotateY(i * 1.3).translate(-0.2 + (i % 3) * 0.2, 0.855, -0.26 + Math.floor(i / 3) * 0.13), i % 2 ? '#f58a1f' : '#ffa53a')),
  ...Array.from({ length: 8 }, (_, i) => {
    const at = (g) => g.rotateX(-0.5).translate(-0.15 + (i % 2) * 0.3, 0.86, 0.6 + Math.floor(i / 2) * 0.17);
    return [paintGeo(at(new THREE.CylinderGeometry(0.11, 0.11, 0.035, 10, 1, false, 0, Math.PI).rotateX(Math.PI / 2).rotateZ(-Math.PI / 2)), '#d8323a'), paintGeo(at(new THREE.CylinderGeometry(0.128, 0.128, 0.03, 10, 1, false, 0, Math.PI).rotateX(Math.PI / 2).rotateZ(-Math.PI / 2)), '#2f7d3c')];
  }).flat(),
]);
const fruitMat = std('#ffffff', { vertexColors: true, roughness: 0.6 });
const poleGeo = mergeGeometries([-1, 1].map((s) => new THREE.CylinderGeometry(0.03, 0.03, 2.75, 8).translate(-0.55 + s * 0.62, 1.375, 0)));
const boardGeo = new THREE.PlaneGeometry(1.5, 0.75).rotateY(Math.PI).translate(-0.55, 2.4, -0.04);
const boardBack = new THREE.PlaneGeometry(1.5, 0.75).translate(-0.55, 2.4, 0.04);
const poleMat = std('#e9ecea');
const tableMats = {};
function tableMat(kind) {
  const [, cloth, cup] = TABLE_KINDS[kind];
  return (tableMats[kind] ??= { cloth: std(cloth, { roughness: 0.8 }), cup: std(cup) });
}
function boardMat(kind, at, code, services) {
  const [word, color] = TABLE_KINDS[kind];
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 256;
  const x = c.getContext('2d');
  x.fillStyle = color;
  x.fillRect(0, 0, 512, 256);
  x.fillStyle = '#ffffff';
  x.textAlign = 'center';
  x.font = 'italic 800 150px "Barlow Condensed", sans-serif';
  x.fillText(word, 256, 142, 480);
  x.font = '700 72px "Barlow Condensed", sans-serif';
  x.fillText(`${code ? `${code} · ` : ''}KM ${km(at, at % 1 ? 1 : 0)}`, 256, 222, 480);
  if (services && kind === 'water') {
    x.font = '700 35px "Barlow Condensed", sans-serif';
    x.fillText(services.toUpperCase(), 256, 173, 480);
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return new THREE.MeshBasicMaterial({ map: t, toneMapped: false });
}

// Trên phố không có rào điền kinh, chướng ngại là hàng cọc tiêu.
const coneGeo = mergeGeometries([-0.42, 0, 0.42].flatMap((x) => [
  new THREE.BoxGeometry(0.36, 0.04, 0.36).translate(x, 0.02, 0),
  new THREE.CylinderGeometry(0.035, 0.14, 0.62, 12).translate(x, 0.35, 0),
]));
const coneBandGeo = mergeGeometries([-0.42, 0, 0.42].map((x) => new THREE.CylinderGeometry(0.075, 0.105, 0.15, 12).translate(x, 0.4, 0)));
const coneMat = std('#f0591c', { roughness: 0.7 });

const markerPole = new THREE.CylinderGeometry(0.044, 0.044, 3.35, 8).translate(0, 1.675, 0);
const faces = (w, h) => [
  new THREE.PlaneGeometry(w, h).rotateY(Math.PI).translate(0, 2.85, -0.055),
  new THREE.PlaneGeometry(w, h).translate(0, 2.85, 0.055),
];
const KM_FACES = faces(1.42, 1.63);
const WIDE_FACES = faces(2.8, 1.40);

function guideMaterial(t) {
  const kilometre = t.kind === 'km';
  const [header, color] = kilometre ? ['KM', '#a61323'] : t.kind === 'cut' ? ['CHỐT GIỜ', '#794214'] : t.kind === 'turn' ? ['HƯỚNG CHẠY', '#814214'] : ['ĐỊA DANH', '#1b5144'];
  const map = canvas(kilometre ? 256 : 512, 256, (x, w, h) => {
    x.fillStyle = color;
    x.fillRect(0, 0, w, h);
    x.fillStyle = '#f4e3a0';
    x.fillRect(0, 0, w, 58);
    x.fillStyle = '#172923';
    x.textAlign = 'center';
    x.textBaseline = 'middle';
    x.font = `800 47px ${FONT}`;
    x.fillText(header, w / 2, 31);
    x.fillStyle = '#fffaf0';
    if (kilometre) {
      x.font = `italic 800 163px ${FONT}`;
      x.fillText(String(t.km), w / 2, 164, w - 20);
      return;
    }
    const title = t.kind === 'cut' ? t.close : t.name;
    const words = title.split(' ');
    const middle = Math.ceil(words.length / 2);
    const lines = title.length > 21 ? [words.slice(0, middle).join(' '), words.slice(middle).join(' ')] : [title];
    x.font = `italic 800 ${t.kind === 'cut' ? 94 : 63}px ${FONT}`;
    lines.forEach((line, i) => x.fillText(line, w / 2, lines.length === 1 ? 135 : 108 + i * 62, w - 24));
    x.font = `700 37px ${FONT}`;
    x.fillText(`Km ${km(t.km, 2)}`, w / 2, 230);
  });
  return new THREE.MeshBasicMaterial({ map, toneMapped: false });
}

function makeItem(kind) {
  const g = new THREE.Group();
  const spin = new THREE.Group();
  if (kind === 'coin') spin.add(new THREE.Mesh(coinGeo, coinMat));
  if (kind === 'drink') spin.add(new THREE.Mesh(bottleGeo, bottleMat), new THREE.Mesh(capGeo, capMat));
  if (kind === 'bolt') spin.add(new THREE.Mesh(boltGeo, boltMat));
  spin.traverse((o) => { o.castShadow = o.isMesh; });
  const ring = new THREE.Mesh(ringGeo, ringMats[kind]);
  ring.position.y = 0.025;
  g.add(spin, ring);
  return { g, spin };
}

// Bàn đạp xuất phát và biển số làn, đặt sau vạch; cất đi khi mọi người đã chạy khỏi.
const blockGeo = mergeGeometries([
  new THREE.BoxGeometry(0.07, 0.03, 0.72).translate(0, 0.015, -1.12),
  ...[[0.11, -0.88], [-0.11, -1.24]].map(([x, z]) => new THREE.BoxGeometry(0.13, 0.03, 0.2).rotateX(0.95).translate(x, 0.1, z)),
]);
const blockMat = std('#d9dee0', { metalness: 0.3 });
const signGeo = new THREE.BoxGeometry(0.28, 0.4, 0.2).translate(-0.48, 0.2, -1.75);
const signMats = [];
function signMat(n) {
  if (signMats[n]) return signMats[n];
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const x = c.getContext('2d');
  x.fillStyle = '#f7cf1d';
  x.fillRect(0, 0, 128, 128);
  x.fillStyle = '#14201d';
  x.font = 'italic 800 112px "Barlow Condensed", sans-serif';
  x.textAlign = 'center';
  x.fillText(n, 60, 104);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return (signMats[n] = std('#ffffff', { map: t, roughness: 0.6 }));
}

export class Course {
  constructor(scene) {
    this.group = new THREE.Group();
    scene.add(this.group);
    this.items = [];
    this.hurdles = [];
    this.tables = [];
    this.guides = [];
    this.far = []; // bàn nước và biển km: tới gần mới dựng
    this.t = 0;
  }

  clear() {
    for (const t of this.far) this.drop(t);
    this.far = [];
    this.group.clear();
    this.tables = [];
    this.guides = [];
    this.items = [];
    this.hurdles = [];
    this.start = null;
  }

  addItem(kind, p, d, h = 0.85) {
    const pos = this.path(p, d);
    this.items.push({ kind, p, d, h, x: pos.x, z: pos.z, g: null, spin: null, taken: 0, phase: Math.random() * 6 });
  }

  /** Chỉ dựng hình khi sắp chạy tới, qua rồi thì bỏ: cung đường 42 km có hàng nghìn món. */
  showItem(it, on) {
    if (on === !!it.g) return;
    if (on) {
      Object.assign(it, makeItem(it.kind));
      it.g.position.set(it.x, 0, it.z);
      this.group.add(it.g);
    } else {
      this.group.remove(it.g);
      it.g = it.spin = null;
    }
  }

  addHurdles(p, from, count) {
    for (let i = from; i < from + count; i++) {
      this.hurdles.push({ p, d: laneD(i), g: null, fall: 0, down: false });
    }
  }

  showHurdle(h, on) {
    if (on === !!h.g) return;
    if (!on) {
      this.group.remove(h.g);
      h.g = null;
      return;
    }
    h.g = new THREE.Group();
    const legs = new THREE.Mesh(this.city ? coneGeo : legGeo, this.city ? coneMat : legMat);
    const bar = new THREE.Mesh(this.city ? coneBandGeo : barGeo, this.city ? poleMat : hurdleBarMat());
    legs.castShadow = bar.castShadow = true;
    h.g.add(legs, bar);
    const pos = this.path(h.p, h.d);
    h.g.position.set(pos.x, 0, pos.z);
    h.g.rotation.order = 'YXZ';
    h.g.rotation.set(h.fall * 1.5, pos.yaw, 0);
    this.group.add(h.g);
  }

  /** Một trạm có bàn nước, bàn hoa quả rồi có thể tới bàn gel, đặt sát mép ngoài đường chạy. */
  addStation(at, scale, gel = true, way = null, code = null, services = null) {
    const anchor = (at * 1000) / scale;
    const atKm = way ? way.real(anchor) / 1000 : at;
    (gel ? ['water', 'fruit', 'gel'] : ['water', 'fruit']).forEach((kind) => {
      const p = anchor + NEXT[kind];
      const pos = this.path(p, OUTER + 0.55, {});
      const name = [code, 'Trạm tiếp sức', services].filter(Boolean).join(' · ');
      const t = { kind, p, km: atKm, code, services, name, x: pos.x, z: pos.z, yaw: pos.yaw, g: null, board: null, used: false };
      this.tables.push(t);
      this.far.push(t);
      if (way && kind === 'water') this.guides.push(t);
    });
  }

  addGuide(way, s, kind, name, target = null, close = null) {
    const p = way.progressAt(s);
    if (p === null) return;
    const mid = this.path(p, (INNER + OUTER) / 2);
    const onRight = target && (target.z - mid.z) * Math.sin(mid.yaw) > (target.x - mid.x) * Math.cos(mid.yaw);
    let side = onRight ? 1 : -1;
    if (this.guides.some((t) => Math.abs(t.p - p) < 7 && (t.side ?? 1) === side)) side *= -1;
    const { x, z, yaw } = this.path(p, side > 0 ? OUTER + 0.85 : INNER - 0.85);
    const t = { kind, p, km: s / 1000, name, target, close, side, x, z, yaw, g: null, board: null };
    this.far.push(t);
    this.guides.push(t);
  }

  /** Dựng bàn tiếp sức (trên phố thì thêm mấy tình nguyện viên) hoặc biển km. */
  raise(t) {
    const g = (t.g = new THREE.Group());
    const table = Object.hasOwn(TABLE_KINDS, t.kind);
    if (!table) {
      t.board = guideMaterial(t);
      const pole = new THREE.Mesh(markerPole, poleMat);
      pole.castShadow = true;
      g.add(pole, ...(t.kind === 'km' ? KM_FACES : WIDE_FACES).map((face) => new THREE.Mesh(face, t.board)));
    } else {
      t.board = boardMat(t.kind, t.km, t.code, t.services);
      const { cloth, cup } = tableMat(t.kind);
      g.add(new THREE.Mesh(clothGeo, cloth), t.kind === 'fruit' ? new THREE.Mesh(fruitGeo, fruitMat) : new THREE.Mesh(cupsGeo, cup), new THREE.Mesh(poleGeo, poleMat), new THREE.Mesh(boardGeo, t.board), new THREE.Mesh(boardBack, t.board));
      g.children.slice(0, 3).forEach((m) => { m.castShadow = true; });
    }
    g.position.set(t.x, 0, t.z);
    g.rotation.y = t.yaw;
    this.group.add(g);
    if (this.city && table) {
      const [rx, rz] = [-Math.cos(t.yaw), Math.sin(t.yaw)];
      const [fx, fz] = [Math.sin(t.yaw), Math.cos(t.yaw)];
      t.crew = crowdMesh([-1.9, -0.95, -0.1, 0.8, 1.8].map((a, i) => ({
        x: t.x + rx * (0.85 + (i % 2) * 0.35) + fx * a, y: 0, z: t.z + rz * (0.85 + (i % 2) * 0.35) + fz * a,
        dx: -rx, dz: -rz, turn: i, keen: -0.2, fan: { water: '#1f8fd6', fruit: '#2f8f4e', gel: '#f08a24' }[t.kind], club: 1,
      })), this.city.U);
      this.group.add(t.crew);
    }
  }

  drop(t) {
    if (!t.g) return;
    this.group.remove(t.g);
    t.board.map.dispose();
    t.board.dispose();
    if (t.crew) {
      this.group.remove(t.crew);
      t.crew.geometry.dispose();
      t.crew = null;
    }
    t.g = t.board = null;
  }

  addStart() {
    this.start = new THREE.Group();
    for (let i = 0; i < LANES; i++) {
      const g = new THREE.Group();
      const pos = this.path(0, laneD(i));
      g.position.set(pos.x, 0, pos.z);
      g.rotation.y = pos.yaw;
      g.add(new THREE.Mesh(blockGeo, blockMat), new THREE.Mesh(signGeo, signMat(i + 1)));
      g.children.forEach((m) => { m.castShadow = true; });
      this.start.add(g);
    }
    this.group.add(this.start);
  }

  /** way và city chỉ có khi chạy ngoài phố. */
  buildRace({ distance, scale, long, straight, solo, stations, gelEvery, cots = [], aid = {}, features = [], services = [] }, way = null, city = null) {
    this.clear();
    this.city = city;
    this.loop = false;
    this.s0 = way ? 0 : wrap(-distance);
    const line = straight ? sampleStraight : sample;
    this.path = way ? (p, d, out) => way.place(p, d, out) : (p, d, out) => line(this.s0 + p, d, out);
    if (!long) this.addStart();
    for (const at of stations) {
      const facilities = services.find(([s]) => Math.abs(s - at * 1000) <= 8)?.[1];
      this.addStation(at, scale, gelEvery !== Infinity && (!gelEvery || !(at % gelEvery)), way, aid[at], facilities);
    }
    if (city) {
      for (let s = 1000; s < city.road.length; s += 1000) this.addGuide(way, s, 'km', `Cột km ${s / 1000}`);
      for (const [at, close] of cots) this.addGuide(way, at * 1000, 'cut', 'Chốt cắt giờ', null, close);
      for (const at of city.passes) this.addGuide(way, at.s, 'place', at.name, at);
      for (const [s, kind] of features) if (kind === 'turn') this.addGuide(way, s, 'turn', 'Quay đầu');
    }
    if (solo) return;
    const gap = long ? 24 : 15; // chạy dài thì vật phẩm thưa hơn
    let last = '';
    for (let p = 34; p < distance - 18; p += gap + Math.random() * 7) {
      if (this.tables.some((t) => p > t.p - 22 && p < t.p + 8)) continue; // chừa chỗ trước trạm
      if (way?.legs?.some((g) => p > g.p - 12 && p < g.p + 14)) continue; // và chỗ chuyển cảnh
      const lane = (Math.random() * 6) | 0;
      const x = Math.random();
      let kind = x < 0.36 ? 'coin' : x < 0.58 ? 'drink' : x < 0.72 ? 'bolt' : 'hurdle';
      if (kind === last && kind !== 'coin') kind = 'coin';
      last = kind;
      if (kind === 'coin') for (let i = 0; i < 5; i++) this.addItem('coin', p + i * 1.9, laneD(lane));
      else if (kind === 'hurdle') {
        const n = 3 + ((Math.random() * 3) | 0);
        const from = (Math.random() * (LANES - n)) | 0;
        this.addHurdles(p, from, n);
        // xu treo trên rào, thưởng cho ai dám nhảy
        this.addItem('coin', p, laneD(from + ((Math.random() * n) | 0)), 1.55);
      } else this.addItem(kind, p, laneD(lane));
    }
  }

  buildFree() {
    this.clear();
    this.path = sample;
    this.city = null;
    this.loop = true;
    this.s0 = 0;
    for (let p = 14; p < LAP - 10; p += 19) {
      const lane = (Math.random() * LANES) | 0;
      const x = Math.random();
      if (x < 0.6) {
        const high = Math.random() < 0.3;
        for (let i = 0; i < 5; i++) this.addItem('coin', p + i * 1.9, laneD(lane), high ? 1.0 + Math.sin((i / 4) * Math.PI) * 0.7 : 0.85);
      } else this.addItem(x < 0.82 ? 'drink' : 'bolt', p, laneD(lane));
    }
  }

  /** Nhặt đồ theo khoảng cách thật; trả về danh sách loại vừa nhặt. */
  collect(x, y, z, progress) {
    const got = [];
    for (const it of this.items) {
      if (it.taken || !it.g) continue;
      if (!this.loop && Math.abs(it.p - progress) > 4) continue;
      const dx = it.x - x;
      const dz = it.z - z;
      if (dx * dx + dz * dz < 0.72 && Math.abs(y + 0.95 - it.h) < 0.85) {
        it.taken = this.loop ? 18 : Infinity;
        got.push(it.kind);
      }
    }
    return got;
  }

  /** Rào vừa bị vượt qua giữa hai khung hình (nếu có) tại vị trí ngang d; chạy xuôi hay ngược đều tính. */
  crossed(from, to, d) {
    const [p0, p1] = from < to ? [from, to] : [to, from];
    return this.hurdles.find((h) => !h.down && h.p > p0 && h.p <= p1 && Math.abs(h.d - d) < LANE_W / 2 + 0.12);
  }

  nextHurdle(p, d, range) {
    return this.hurdles.find((h) => !h.down && h.p > p && h.p - p < range && Math.abs(h.d - d) < LANE_W / 2 + 0.25);
  }

  knock(h) {
    h.down = true;
  }

  /** Dựng thử mỗi loại một món để dịch shader trước. Món nào còn ở xa thì lần update kế tiếp tự cất. */
  sample() {
    const one = (list) => list.filter((q, i) => list.findIndex((o) => o.kind === q.kind) === i);
    for (const it of one(this.items)) this.showItem(it, true);
    for (const h of this.hurdles.slice(0, 1)) this.showHurdle(h, true);
    for (const t of one(this.far)) if (!t.g) this.raise(t);
  }

  /** Ngoài phố giữ cả các biển sát phía sau để người chơi xoay hướng vẫn nhìn thấy. */
  update(dt, progress, facing = 1) {
    this.t += dt;
    const nearby = this.city ? 90 : 12;
    const lo = progress - (facing < 0.32 ? SEE : nearby);
    const hi = progress + (facing > -0.32 ? SEE : nearby);
    if (this.start) this.start.visible = progress < 18;
    for (const it of this.items) {
      if (it.taken) it.taken = Math.max(0, it.taken - dt);
      this.showItem(it, !it.taken && (this.loop || (it.p > lo && it.p < hi)));
      if (!it.g) continue;
      it.spin.rotation.y = this.t * 2.6 + it.phase;
      it.spin.position.y = it.h + Math.sin(this.t * 2.4 + it.phase) * 0.06;
    }
    let changed = false;
    for (const t of this.far) {
      const on = t.p > lo - 12 && t.p < hi + 12;
      if (on === !!t.g) continue;
      if (on) this.raise(t);
      else this.drop(t);
      changed = true;
    }
    if (changed && this.city) this.city.setGaps(this.tables.filter((t) => t.g));
    for (const h of this.hurdles) {
      this.showHurdle(h, h.p > lo - 6 && h.p < hi);
      if (h.down && h.fall < 1) {
        h.fall = Math.min(1, h.fall + dt * 4);
        if (h.g) h.g.rotation.x = h.fall * 1.5;
      }
    }
  }
}
