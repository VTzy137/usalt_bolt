import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { LANES, LANE_W, LAP, laneD, sample, wrap } from './track.js';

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
    this.t = 0;
  }

  clear() {
    this.group.clear();
    this.items = [];
    this.hurdles = [];
    this.start = null;
  }

  addItem(kind, p, d, h = 0.85) {
    const { g, spin } = makeItem(kind);
    const pos = sample(this.s0 + p, d);
    g.position.set(pos.x, 0, pos.z);
    this.group.add(g);
    this.items.push({ kind, p, d, h, x: pos.x, z: pos.z, g, spin, taken: 0, phase: Math.random() * 6 });
  }

  addHurdles(p, from, count) {
    for (let i = from; i < from + count; i++) {
      const g = new THREE.Group();
      const legs = new THREE.Mesh(legGeo, legMat);
      const bar = new THREE.Mesh(barGeo, hurdleBarMat());
      legs.castShadow = bar.castShadow = true;
      g.add(legs, bar);
      const pos = sample(this.s0 + p, laneD(i));
      g.position.set(pos.x, 0, pos.z);
      g.rotation.y = pos.yaw;
      this.group.add(g);
      this.hurdles.push({ p, d: laneD(i), g, fall: 0, down: false });
    }
  }

  addStart() {
    this.start = new THREE.Group();
    for (let i = 0; i < LANES; i++) {
      const g = new THREE.Group();
      const pos = sample(this.s0, laneD(i));
      g.position.set(pos.x, 0, pos.z);
      g.rotation.y = pos.yaw;
      g.add(new THREE.Mesh(blockGeo, blockMat), new THREE.Mesh(signGeo, signMat(i + 1)));
      g.children.forEach((m) => { m.castShadow = true; });
      this.start.add(g);
    }
    this.group.add(this.start);
  }

  buildRace(distance) {
    this.clear();
    this.loop = false;
    this.s0 = wrap(-distance);
    this.addStart();
    let last = '';
    for (let p = 34; p < distance - 18; p += 15 + Math.random() * 7) {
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
      if (it.taken || !it.g.visible) continue;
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

  /** Rào vừa bị vượt qua giữa hai khung hình (nếu có) tại vị trí ngang d. */
  crossed(p0, p1, d) {
    return this.hurdles.find((h) => !h.down && h.p > p0 && h.p <= p1 && Math.abs(h.d - d) < LANE_W / 2 + 0.12);
  }

  nextHurdle(p, d, range) {
    return this.hurdles.find((h) => !h.down && h.p > p && h.p - p < range && Math.abs(h.d - d) < LANE_W / 2 + 0.25);
  }

  knock(h) {
    h.down = true;
  }

  update(dt, progress) {
    this.t += dt;
    if (this.start) this.start.visible = progress < 18;
    for (const it of this.items) {
      if (it.taken) it.taken = Math.max(0, it.taken - dt);
      it.g.visible = !it.taken && (this.loop || (it.p > progress - 8 && it.p < progress + 230));
      if (!it.g.visible) continue;
      it.spin.rotation.y = this.t * 2.6 + it.phase;
      it.spin.position.y = it.h + Math.sin(this.t * 2.4 + it.phase) * 0.06;
    }
    for (const h of this.hurdles) {
      h.g.visible = h.p > progress - 14 && h.p < progress + 230;
      if (h.down && h.fall < 1) {
        h.fall = Math.min(1, h.fall + dt * 4);
        h.g.rotation.order = 'YXZ';
        h.g.rotation.x = h.fall * 1.5;
      }
    }
  }
}
