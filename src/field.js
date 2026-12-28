import * as THREE from 'three';
import { CAST_KEYS, Herd, PACES } from './herd.js';
import { MID, HALF_W } from './road.js';

// Đoàn chạy đông người trên phố: đa số là dân phong trào, từ sub 4:30 tới gần bằng vận động viên.
// Người chậm xuất phát trước theo đợt, nên trên đường lúc nào cũng có người để vượt.

const SLOW = 2.61; // m/s, 42,195 km trong 4 giờ 29
const FAST = 4.75; // khoảng 2 giờ 28
const SEE = 150; // mét
const EDGE = HALF_W - 0.5;
const VIEW = new THREE.Frustum();
const LOOK = new THREE.Matrix4();
const BODY = new THREE.Sphere(new THREE.Vector3(), 2); // rộng hơn người một chút vì camera còn nhích sau khi xếp hình

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const pick = (l) => l[(Math.random() * l.length) | 0];
const rgb = (hex) => new THREE.Color(hex).toArray();

// áo của giải (đỏ, vàng, xanh) và áo câu lạc bộ tự mặc
const TEES = [['#b3161c', '#ffd34a'], ['#b3161c', '#ffd34a'], ['#f2f0e8', '#b3161c'], ['#17694f', '#ffe9a8']];
const CLUBS = [['#f7cf1d', '#17191a'], ['#1f6fd0', '#ffffff'], ['#e8447a', '#ffffff'], ['#ff6a3d', '#ffffff'], ['#2a2d33', '#d9f53b'], ['#35b6c9', '#ffffff'], ['#8f5fd6', '#ffd23f'], ['#d9f53b', '#17191a'], ['#ffffff', '#2f8fe0']];
const SHORTS = ['#17191a', '#17191a', '#22283a', '#3a4048', '#4a2030', '#1f3a5a'].map(rgb);

function person() {
  const key = pick(CAST_KEYS);
  const [a, b] = (Math.random() < 0.55 ? pick(TEES) : pick(CLUBS)).map(rgb);
  return {
    key, colors: [a, b, pick(SHORTS)], pattern: (Math.random() * 4) | 0, bib: (Math.random() * 64) | 0,
    size: 0.94 + Math.random() * 0.09, girth: 1 + Math.random() ** 2 * 0.2, phase: Math.random(), seed: Math.random() * 100,
    x: 0, z: 0, yaw: 0, far: 0, lean: 0,
  };
}

/** Nhịp chạy ghi sẵn gần với tốc độ này nhất. */
function gaitOf(v) {
  if (v < 0.4) return 0;
  let best = 1;
  for (let i = 2; i < PACES.length; i++) if (Math.abs(PACES[i] - v) < Math.abs(PACES[best] - v)) best = i;
  return best;
}

export class Field {
  constructor(scene) {
    this.herd = new Herd(scene, CAST_KEYS);
    this.runners = [];
    this.others = [];
    this.near = [];
    this.t = 0;
  }

  /** event.field: số người; event.cruise: tốc độ mà người chơi giữ được, dùng để rải người chậm dọc đường. */
  reset(event, way, city) {
    Object.assign(this, { event, way, city, racing: false });
    const { field: count, distance, cruise, solo } = event;
    const T = distance / cruise;
    this.runners = Array.from({ length: count }, (_, i) => {
      const v = SLOW + (FAST - SLOW) * Math.random() ** 1.8;
      const corral = !solo && i < 46; // đứng chờ cùng đợt với người chơi
      const u = (i + Math.random()) / count;
      const p = solo ? u * distance : corral ? -6.8 - (i / 46) * 24 : 7 + u ** 0.92 * T * (cruise - v);
      return { ...person(), v, p, from: Math.max(0, p), corral, speed: corral ? 0 : v, home: MID + (Math.random() * 2 - 1) * EDGE, d: 0, push: 0, wait: Math.random() * 1.4 };
    });
    for (const r of this.runners) r.d = r.home;
    this.others = Array.from({ length: 26 }, () => ({ ...person(), v: 2.7 + Math.random() * 2, r: null, d: MID + (Math.random() * 2 - 1) * EDGE }));
    this.near = [];
    this.scatter = true;
    // Phố hẹp thì lượt đi và lượt về chung một lòng đường: chỉ chỗ hai làn tách hẳn nhau mới có người chạy ngược chiều.
    const { road, data } = city;
    this.opposite = (city.route ?? data).opp ?? [];
    this.apart = this.opposite.map((k, i) => {
      if (k < 0) return false;
      const [a, b] = [road.at(i * 20, MID, {}), road.at(k, MID, {})];
      return Math.hypot(a.x - b.x, a.z - b.z) > HALF_W * 2 - 0.3;
    });
  }

  /** Từ s0 tới s1 (theo cung đường) lúc nào cũng có làn ngược chiều nằm riêng. */
  split(s0, s1) {
    for (let i = Math.floor(Math.min(s0, s1) / 20); i <= Math.ceil(Math.max(s0, s1) / 20); i++) if (!this.apart[i]) return false;
    return true;
  }

  clear() {
    this.runners = [];
    this.others = [];
    this.near = [];
    this.herd.flush();
  }

  go() { this.racing = true; }
  /** Sang đoạn khác: rải lại người chạy ngược chiều. */
  hop() { this.scatter = true; }

  step(dt, me) {
    this.t += dt;
    const { distance, solo } = this.event;
    this.near.length = 0;
    for (const r of this.runners) {
      if (r.corral && (!this.racing || (r.wait -= dt) > 0)) {
        if (Math.abs(r.p - me.progress) < 60) this.near.push(r);
        continue;
      }
      const want = r.p > distance ? 0.8 : r.v * (1 + 0.05 * Math.sin(this.t * 0.21 + r.seed));
      r.speed += (want - r.speed) * Math.min(1, dt * 1.2);
      r.p += r.speed * dt;
      if (solo && r.p > distance) r.p -= distance;
      if (Math.abs(r.p - me.progress) < 60) this.near.push(r);
    }
    // người nhanh hơn thì lách sang bên người chậm
    this.near.sort((a, b) => a.p - b.p);
    this.near.forEach((a, i) => {
      for (let j = i + 1; j < this.near.length; j++) {
        const b = this.near[j];
        if (b.p - a.p > 2.4) break;
        const gap = a.d - b.d;
        if (Math.abs(gap) < 0.72) a.push += Math.sign(gap || a.seed - 50) * dt * 1.3;
      }
      a.push *= Math.exp(-dt * 0.35);
      const old = a.d;
      a.d = clamp(a.d + (a.home + a.push + 0.35 * Math.sin(this.t * 0.13 + a.seed) - a.d) * Math.min(1, dt * 1.6), MID - EDGE, MID + EDGE);
      a.veer = dt ? (a.d - old) / dt : 0;
    });
  }

  /** Không cho người chơi và đối thủ chạy xuyên qua người trong đoàn. */
  separate(racers, dt) {
    for (const r of racers) for (const o of this.near) {
      if (Math.abs(o.p - r.progress) > 0.8) continue;
      const over = 0.66 - Math.abs(o.d - r.d);
      if (over <= 0) continue;
      const side = Math.sign(o.d - r.d || 1);
      const push = Math.min(over, 3.2 * dt);
      o.push += side * push;
      o.d = clamp(o.d + side * push * 0.7, MID - EDGE, MID + EDGE);
      r.d = clamp(r.d - side * push * 0.5, MID - HALF_W + 0.35, MID + HALF_W - 0.35);
    }
  }

  ahead(me) {
    let n = 0;
    for (const r of this.runners) if (r.p > me.progress) n++;
    return n;
  }

  /** Giờ của từng người tính từ lúc chính họ qua vạch xuất phát. */
  times() {
    return this.runners.map((r) => ({ r, t: this.event.distance / r.v }));
  }

  /** last: bước cuối trước khi vẽ. Một khung hình có thể chia vài bước, chỉ bước cuối mới cần gửi hình cho card đồ họa. */
  draw(dt, camera, me, last = true) {
    const { way, herd } = this;
    if (last) {
      camera.updateMatrixWorld();
      VIEW.setFromProjectionMatrix(LOOK.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
    }
    const put = (r, speed) => {
      r.gait = gaitOf(speed);
      r.phase = (r.phase + (r.gait ? speed * dt : 0.35 * dt) / (herd.stride(r.key, r.gait) * r.size)) % 1;
      if (!last) return;
      const dx = r.x - camera.position.x;
      const dz = r.z - camera.position.z;
      const square = dx * dx + dz * dz;
      if (square >= SEE * SEE) return;
      r.far = Math.sqrt(square);
      BODY.center.set(r.x, 0.9, r.z);
      r.seen = VIEW.intersectsSphere(BODY);
      herd.add(r);
    };
    for (const r of this.runners) {
      if (Math.abs(r.p - me.progress) > SEE || r.p > this.event.distance + 14 || (r.p < -31 && !r.corral)) continue; // đợt sau chưa ra tới vạch thì chưa thấy
      const { yaw } = way.at(r.p, r.d, r);
      r.yaw = yaw - Math.atan2(r.veer ?? 0, Math.max(r.speed, 2.5));
      r.lean = clamp((r.speed * r.speed * way.bend(r.p)) / 11, -0.14, 0.14);
      put(r, r.speed);
    }
    // làn bên kia: người cùng giải đang ở chỗ khác của cung đường, chạy ngược lại phía mình
    const { road } = this.city;
    const here = way.here(me.progress);
    for (const o of this.others) {
      if (o.r !== null && !this.scatter) {
        o.r += o.v * dt;
        road.at(o.r, o.d, o);
        if (Math.hypot(o.x - me.x, o.z - me.z) > 165 || !this.split(o.r, o.r)) o.r = null;
      }
      if (o.r === null || this.scatter) {
        o.r = null;
        const s = here + (this.scatter ? -30 + Math.random() * 180 : 105 + Math.random() * 45);
        const k = this.opposite[Math.round(s / 20)] ?? -1;
        if (k < 0 || !this.split(here, s) || Math.random() > 0.5) continue;
        // làn bên kia cũng phải liền tới tận sau lưng mình, không thì người đó biến mất giữa đường
        const mine = this.opposite[Math.round(here / 20)] ?? -1;
        if (mine < 0 || !this.split(k, mine + 40)) continue;
        o.r = k + Math.random() * 20;
        road.at(o.r, o.d, o);
      }
      put(o, o.v);
    }
    this.scatter = false;
    if (last) herd.flush();
  }
}
