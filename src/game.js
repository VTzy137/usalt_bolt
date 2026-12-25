import * as THREE from 'three';
import {
  CURVE, INNER, LANES, LAP, OUTER, R, WALL_D,
  angleDiff, isCurve, laneD, paceScale, project, sample,
} from './track.js';
import { buildStadium } from './stadium.js';
import { createAthlete } from './athlete.js';
import { createEffects } from './effects.js';
import { Course } from './course.js';
import { Input } from './input.js';
import { Sound } from './audio.js';
import { Hud, drawScreen, fmtTime } from './hud.js';

// ---------- thông số cân bằng game (m, giây) ----------
const CRUISE = 7.2;
const SPRINT = 10.2;
const TIRED = 4.8;
const BOOST = 3;
const DRAIN = 14; // thể lực mất mỗi giây khi tăng tốc
const REGEN = 6.5; // hồi khi chạy đều
const REGEN_SLOW = 15; // hồi khi thả chạy
const JUMP_V = 2.75; // cả người lên cao khoảng 0,39 m, bay 0,56 giây; chân co lên mới là phần qua rào
const GRAVITY = 9.81;
const CLEAR_H = 0.08; // người đã nâng lên từng này thì tính là qua rào (khoảng thời gian qua được rào vẫn dài 0,5 giây)

const LEVELS = {
  easy: { min: 6.7, max: 7.7, miss: 0.14, kick: 1.03 },
  normal: { min: 7.4, max: 8.5, miss: 0.07, kick: 1.07 },
  hard: { min: 8.1, max: 9.2, miss: 0.02, kick: 1.1 },
};
const PACE = { 200: 1.08, 400: 1.025, 800: 1.015 }; // cự ly ngắn thì ai cũng chạy nhanh hơn

const RIVALS = [
  { key: 'marcus', name: 'Marcus', color: '#d5202f', trim: '#ffffff', shorts: '#15233f', pattern: 'panel', shoes: '#ff5a36' },
  { key: 'lan', name: 'Lan', color: '#e8447a', trim: '#ffffff', shorts: '#2a2230', pattern: 'sash', shoes: '#ff5fa2' },
  { key: 'andre', name: 'Andre', color: '#1f6fd0', trim: '#ffffff', shorts: '#15233f', pattern: 'band', shoes: '#ffffff' },
  { key: 'minh', name: 'Minh', color: '#c8201f', trim: '#ffd23f', shorts: '#c8201f', pattern: 'band', shoes: '#ffd23f' },
  { key: 'khoa', name: 'Khoa', color: '#15967a', trim: '#f4f1e8', shorts: '#14302b', pattern: 'sash', shoes: '#d9f53b' },
  { key: 'amara', name: 'Amara', color: '#8f5fd6', trim: '#ffd23f', shorts: '#241c3a', pattern: 'panel', shoes: '#d9f53b' },
  { key: 'diego', name: 'Diego', color: '#f08a24', trim: '#1b2a5a', shorts: '#1b2a5a', pattern: 'panel', shoes: '#35c4ff' },
];

export const CAST = ['player', ...RIVALS.map((r) => r.key)];

export const CAMERAS = ['Sau lưng', 'Từ xa', 'Góc nhìn thứ nhất', 'Truyền hình', 'Trên cao'];

const damp = (a, b, k, dt) => a + (b - a) * (1 - Math.exp(-k * dt));
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

function racer(info) {
  return {
    ...info, runner: null, progress: 0, d: 0, vd: 0, speed: 0, x: 0, z: 0, yaw: 0, y: 0, vy: 0, airborne: false,
    stun: 0, boost: 0, stamina: 100, tired: false, draft: false, coins: 0, finished: false, time: 0, sprint: false, mode: 'run',
  };
}

export class Game {
  constructor(canvas, store) {
    this.store = store;
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    this.renderer.shadowMap.enabled = true;
    this.renderer.toneMapping = THREE.NeutralToneMapping;
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(60, 1, 0.12, 900);
    this.scene.add(this.camera);
    this.stadium = buildStadium(this.scene);
    this.fx = createEffects(this.scene, this.camera);
    this.course = new Course(this.scene);
    this.input = new Input();
    this.sound = new Sound();
    this.hud = new Hud();
    this.ball = this.makeBall();

    this.state = 'menu';
    this.paused = false;
    this.camMode = 0;
    this.camYaw = 0;
    this.camPos = new THREE.Vector3();
    this.camLook = new THREE.Vector3();
    this.camSnap = true;
    this.orbit = { yaw: 0, zoom: 1 };
    this.excite = 0.2;
    this.shake = 0;
    this.clock = 0;
    this.racers = [];
    this.free = { dist: 0, laps: 0, lapAcc: 0, lapT: 0, best: 0 };
    this.screenT = 0;
    this.perf = { t: 0, n: 0, level: 0 };
    this.tmp = {};
    this.resize();
  }

  // ---------- khởi tạo ----------

  makeBall() {
    const c = document.createElement('canvas');
    c.width = 256;
    c.height = 128;
    const x = c.getContext('2d');
    x.fillStyle = '#fff';
    x.fillRect(0, 0, 256, 128);
    x.fillStyle = '#14201d';
    for (let i = 0; i < 4; i++)
      for (let j = 0; j < 8; j++) {
        x.beginPath();
        x.arc(j * 32 + (i % 2) * 16, 16 + i * 32, 8, 0, 7);
        x.fill();
      }
    const map = new THREE.CanvasTexture(c);
    map.colorSpace = THREE.SRGBColorSpace;
    const mesh = new THREE.Mesh(new THREE.SphereGeometry(0.2, 20, 14), new THREE.MeshStandardMaterial({ map, roughness: 0.5 }));
    mesh.castShadow = true;
    mesh.visible = false;
    this.scene.add(mesh);
    return { mesh, x: 0, y: 0.2, z: 0, vx: 0, vy: 0, vz: 0, wait: 0 };
  }

  placeBall() {
    Object.assign(this.ball, { x: 0, y: 0.2, z: 0, vx: 0, vy: 0, vz: 0, wait: 0 });
  }

  setCast(withRivals) {
    for (const r of this.racers) r.runner.dispose();
    const me = racer({ name: 'Bạn', color: this.store.jersey, isPlayer: true });
    me.runner = createAthlete('player', { jersey: me.color, trim: '#17191a', shorts: '#17191a', pattern: 'split', shoes: me.color, number: 4, name: 'Chạy đi' });
    this.player = me;
    this.racers = [me];
    if (withRivals) {
      const lanes = [0, 1, 2, 4, 5, 6, 7];
      RIVALS.forEach((info, i) => {
        const r = racer(info);
        r.lane = lanes[i];
        r.runner = createAthlete(info.key, { ...info, jersey: info.color, number: r.lane + 1 });
        this.racers.push(r);
      });
    }
    for (const r of this.racers) this.scene.add(r.runner.root);
  }

  /** Đổi màu áo ngay trên màn hình chính, giữ nguyên chỗ đang chạy. */
  recolor() {
    const { progress, d, speed } = this.player;
    this.setCast(false);
    Object.assign(this.player, { progress, d, speed });
    this.placeOnTrack(this.player);
  }

  toMenu() {
    this.state = 'menu';
    this.paused = false;
    this.input.active = false;
    this.course.clear();
    this.fx.clear();
    this.ball.mesh.visible = false;
    this.setCast(false);
    Object.assign(this.player, { progress: 2 * CURVE, d: laneD(3), speed: 4.2 });
    this.s0 = 0;
    this.camSnap = true;
    this.stadium.setTime(this.store.time);
    this.hud.show('hud', false);
    this.hud.show('pause', false);
    this.hud.show('results', false);
    this.hud.show('menu', true);
    document.dispatchEvent(new Event('game:state'));
  }

  start() {
    this.sound.start();
    this.paused = false;
    this.sound.suspend(false);
    for (const id of ['menu', 'pause', 'results']) this.hud.show(id, false);
    this.hud.show('hud', true);
    this.hud.count('');
    document.activeElement?.blur();
    this.stadium.setTime(this.store.time);
    this.fx.clear();
    this.input.release();
    this.input.auto = false;
    this.input.active = true;
    this.orbit = { yaw: 0, zoom: 1 };
    this.time = 0;
    this.camSnap = true;
    this.lastRank = 0;
    this.rankT = 0;
    this.warned = 0;
    if (this.store.mode === 'free') this.startFree();
    else this.startRace(Number(this.store.mode));
    document.dispatchEvent(new Event('game:state'));
  }

  startRace(distance) {
    this.distance = distance;
    this.setCast(true);
    this.course.buildRace(distance);
    this.s0 = this.course.s0;
    this.ball.mesh.visible = false;
    const lv = LEVELS[this.store.level];
    const order = RIVALS.map((_, i) => i).sort(() => Math.random() - 0.5);
    this.racers.forEach((r, i) => {
      r.progress = -0.7;
      r.d = laneD(r.isPlayer ? 3 : r.lane);
      r.mode = 'marks';
      if (!r.isPlayer) {
        r.base = (lv.min + ((lv.max - lv.min) * order[i - 1]) / (RIVALS.length - 1)) * PACE[distance];
        r.wave = Math.random() * 6;
        r.react = 0.12 + Math.random() * 0.25;
        r.homeD = laneD(clamp(Math.floor(r.lane * 0.55), 0, 4)) + (Math.random() - 0.5) * 0.3;
        r.avoid = 0;
      }
    });
    this.state = 'countdown';
    this.cd = 3.3;
    this.cdShown = 4;
    this.excite = 0.35;
  }

  startFree() {
    this.distance = Infinity;
    this.setCast(false);
    this.course.buildFree();
    this.s0 = 0;
    const p = sample(LAP - 6, laneD(3));
    Object.assign(this.player, { x: p.x, z: p.z, yaw: p.yaw, mode: 'run' });
    this.free = { dist: 0, laps: 0, lapAcc: 0, lapT: 0, best: 0, s: LAP - 6 };
    this.ball.mesh.visible = true;
    this.placeBall();
    this.state = 'free';
    this.excite = 0.2;
    this.hud.toast('Chạy thoải mái. Giữa sân có quả bóng đấy!', '', 3);
  }

  // ---------- vòng lặp ----------

  frame(elapsed) {
    const dt = Math.min(elapsed, 0.25);
    if (!this.paused) {
      // chia nhỏ bước để máy yếu vẫn tính va chạm và thời gian đúng
      const n = Math.max(1, Math.ceil(dt / (1 / 60) - 0.2));
      for (let i = 0; i < n; i++) this.step(dt / n);
      this.updateCamera(dt);
      this.updateHud(dt);
    }
    this.renderer.render(this.scene, this.camera);
    this.adapt(elapsed);
  }

  /** Tự hạ chất lượng nếu máy không giữ nổi khung hình. */
  adapt(elapsed) {
    const p = this.perf;
    if (elapsed > 0.2 || document.hidden) return;
    p.t += elapsed;
    p.n++;
    if (p.t < 2.5) return;
    const avg = p.t / p.n;
    p.t = p.n = 0;
    if (avg > (p.level < 2 ? 1 / 50 : 1 / 32) && p.level < 3) {
      p.level++;
      if (p.level === 1) this.resize();
      if (p.level === 2) this.stadium.setCrowdDensity(0.5);
      if (p.level === 3) this.renderer.shadowMap.enabled = false;
      if (p.level === 3) this.scene.traverse((o) => { if (o.material) [o.material].flat().forEach((m) => { m.needsUpdate = true; }); });
    }
  }

  resize() {
    const w = innerWidth;
    const h = innerHeight;
    this.renderer.setPixelRatio(this.perf.level ? Math.min(devicePixelRatio, 1.1) * 0.85 : Math.min(devicePixelRatio, 1.75));
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }

  step(dt) {
    this.clock += dt;
    const inp = this.input.read();
    const me = this.player;

    if (this.state === 'menu') {
      me.progress += 4.2 * dt * paceScale(me.progress, me.d);
      this.placeOnTrack(me);
    } else if (this.state === 'countdown') {
      this.stepCountdown(dt);
    } else if (this.state === 'race' || this.state === 'finish') {
      this.time += dt;
      this.stepRace(dt, inp);
    } else if (this.state === 'free') {
      this.time += dt;
      this.stepFree(dt, inp);
    }

    for (const r of this.racers) this.animate(r, dt);
    const rush = me.boost > 0 ? 1 : me.sprint && me.speed > 8.5 ? 0.45 : 0;
    this.fx.update(dt, this.state === 'menu' ? 0 : rush, me.speed);
    this.course.update(dt, this.state === 'free' ? 0 : me.progress);
    this.stadium.update(dt, me, this.excite);
  }

  stepCountdown(dt) {
    this.cd -= dt;
    const n = Math.ceil(this.cd);
    if (n !== this.cdShown && n >= 1 && n <= 3) {
      this.cdShown = n;
      this.hud.count(String(n));
      this.sound.beep(false);
    }
    for (const r of this.racers) {
      this.placeOnTrack(r);
      if (this.cd < 1.5) r.mode = 'set';
    }
    if (this.cd > 0) return;
    this.hud.count('Chạy!');
    this.sound.gun();
    this.sound.cheer();
    this.excite = 0.8;
    this.state = 'race';
    this.goAt = performance.now();
    this.startJudged = false;
    if (document.body.classList.contains('touch')) this.input.auto = true;
  }

  /** Nhấn chạy sát tiếng súng thì được đà; nhấn quá sớm thì mất đà. */
  judgeStart() {
    if (this.startJudged) return;
    const diff = (this.input.goPressedAt - this.goAt) / 1000;
    if (diff > -0.45 && diff < -0.02) {
      this.player.stun = 0.45;
      this.hud.toast('Nhấn sớm quá, mất đà!', 'bad');
    } else if (diff >= -0.02 && diff < 0.32) {
      this.player.boost = 0.7;
      this.sound.boost();
      this.hud.toast('Xuất phát hoàn hảo!', 'good');
    } else if (diff < 0.32 && this.time < 0.32) return; // còn trong cửa sổ, chờ tiếp
    this.startJudged = true;
  }

  // ---------- người chơi ----------

  updateEffort(p, inp, dt) {
    p.boost = Math.max(0, p.boost - dt);
    p.stun = Math.max(0, p.stun - dt);
    p.sprint = inp.sprint && !p.tired && p.stamina > 0;
    let target = 0;
    let rate = 0.8;
    if (inp.brake) rate = 2.6;
    else if (inp.throttle) {
      target = p.tired ? TIRED : p.sprint ? SPRINT : CRUISE;
      rate = 1.5;
    }
    if (p.draft && target) target *= 1.03;
    if (p.boost > 0 && !inp.brake) {
      target = Math.max(target, CRUISE) + BOOST;
      rate = 3.4;
    }
    if (p.stun > 0) {
      target = Math.min(target, 2.5);
      rate = 4;
    }
    p.speed = damp(p.speed, target, rate, dt);
    if (p.speed < 0.05 && !target) p.speed = 0;

    if (p.sprint && p.boost <= 0 && p.speed > 4) p.stamina -= DRAIN * (p.draft ? 0.5 : 1) * dt;
    else p.stamina += (inp.throttle ? REGEN : REGEN_SLOW) * dt;
    p.stamina = clamp(p.stamina, 0, 100);
    if (p.stamina <= 0 && !p.tired) {
      p.tired = true;
      this.hud.toast('Hụt hơi! Thả Tăng tốc để hồi sức', 'bad');
    }
    if (p.tired) {
      this.breathT = (this.breathT ?? 0) - dt;
      if (this.breathT <= 0) {
        this.sound.breath();
        this.breathT = 0.75;
      }
      if (p.stamina > 32) p.tired = false;
    }

    if (inp.jump && !p.airborne && p.stun <= 0) {
      this.launch(p);
      p.stamina = Math.max(0, p.stamina - 3);
      this.sound.jump();
    }
    this.fly(p, dt);
  }

  launch(p) {
    p.airborne = true;
    p.vy = JUMP_V;
  }

  fly(p, dt) {
    if (!p.airborne) return;
    p.y += p.vy * dt;
    p.vy -= GRAVITY * dt;
    if (p.y <= 0) {
      p.y = 0;
      p.vy = 0;
      p.airborne = false;
      if (p.isPlayer) {
        this.sound.step(9);
        this.shake = 0.05;
        this.fx.puff(p.x, p.z, 5);
      }
    }
  }

  pickUp(p) {
    for (const kind of this.course.collect(p.x, p.y, p.z, p.progress)) {
      if (kind === 'coin') {
        p.coins++;
        p.stamina = Math.min(100, p.stamina + 2);
        this.sound.coin();
      } else if (kind === 'drink') {
        p.stamina = Math.min(100, p.stamina + 40);
        this.sound.drink();
        this.hud.toast('Nước tăng lực: +40 thể lực', 'good', 1.1);
      } else {
        p.boost = 2.6;
        this.sound.boost();
        this.hud.toast('Bứt tốc!', 'good', 1);
      }
    }
  }

  // ---------- đua ----------

  stepRace(dt, inp) {
    const me = this.player;
    if (this.state === 'race') this.judgeStart();

    if (me.finished) {
      me.speed = damp(me.speed, 0, 0.7, dt);
      me.boost = 0;
      me.sprint = false;
      this.fly(me, dt);
      me.vd = damp(me.vd, 0, 5, dt);
    } else {
      me.draft = this.racers.some((r) => {
        const gap = r.progress - me.progress;
        return r !== me && gap > 0.8 && gap < 5.5 && Math.abs(r.d - me.d) < 0.75;
      }) && me.speed > 5;
      this.updateEffort(me, inp, dt);
      const steer = inp.steer * (0.9 + Math.min(me.speed, 9) * 0.34);
      me.vd = damp(me.vd, me.airborne ? steer * 0.6 : steer, 9, dt);
    }
    this.advance(me, dt);
    if (!me.finished) this.pickUp(me);
    for (const r of this.racers) if (r !== me) this.stepRival(r, dt);
    this.separate(dt);
    for (const r of this.racers) this.placeOnTrack(r);

    this.order = this.ranking();
    this.commentary(dt);
    if (this.state === 'finish' && (this.endT -= dt) <= 0 && !this.shown) this.showRaceResults();
  }

  advance(r, dt) {
    const before = r.progress;
    r.d = clamp(r.d + r.vd * dt, INNER + 0.35, OUTER - 0.35);
    r.progress += r.speed * dt * paceScale(this.s0 + r.progress, r.d);
    const h = r.finished ? null : this.course.crossed(before, r.progress, r.d);
    if (h && r.y < CLEAR_H) {
      this.course.knock(h);
      r.speed *= 0.35;
      r.stun = 0.7;
      r.boost = 0;
      if (r.isPlayer) {
        this.shake = 0.16;
        this.sound.hit();
        this.hud.toast('Vấp rào! Nhấn Space để nhảy qua', 'bad');
      }
    }
    if (!r.finished && r.progress >= this.distance) {
      r.finished = true;
      // nội suy đúng khoảnh khắc chạm vạch
      r.time = this.time - (dt * (r.progress - this.distance)) / Math.max(1e-6, r.progress - before);
      if (r.isPlayer) this.playerFinish();
    }
  }

  stepRival(r, dt) {
    r.stun = Math.max(0, r.stun - dt);
    if (this.time < r.react) return;
    const lv = LEVELS[this.store.level];
    const left = this.distance - r.progress;
    let target = r.base * (1 + 0.045 * Math.sin(this.time * 0.35 + r.wave));
    if (left < 70) target *= lv.kick;
    // dây chun rất nhẹ để cuộc đua không bị xé lẻ quá sớm
    target *= clamp(1 - (r.progress - this.player.progress) * 0.0014, 0.95, 1.04);
    r.sprint = target > 8.6;
    if (r.finished) {
      target = 0;
      r.sprint = false;
    }
    if (r.stun > 0) target = 2.6;
    r.speed = damp(r.speed, target, r.stun > 0 ? 4 : r.finished ? 0.6 : 1.4, dt);

    // tránh người chạy chậm phía trước, xong thì về làn quen
    r.avoid -= dt;
    if (r.avoid <= 0) {
      r.goalD = r.progress > 25 ? r.homeD : laneD(r.lane);
      const block = this.racers.find((o) => o !== r && o.progress - r.progress > 0.2 && o.progress - r.progress < 4.2 && Math.abs(o.d - r.d) < 0.85 && o.speed < target + 0.15);
      if (block) {
        const free = (d) => d > INNER + 0.4 && d < OUTER - 0.4 && !this.racers.some((o) => o !== r && Math.abs(o.progress - r.progress - 1) < 3 && Math.abs(o.d - d) < 0.8);
        const side = [block.d + 1.25, block.d - 1.25].find(free);
        if (side !== undefined) r.goalD = side;
        r.avoid = 0.9;
      }
    }
    r.vd = damp(r.vd, clamp((r.goalD - r.d) * 1.5, -2, 2) * Math.min(1, r.speed / 5), 6, dt);

    const h = this.course.nextHurdle(r.progress, r.d, r.speed * 0.33); // giậm nhảy ở khoảng 60% quãng bay trước rào
    if (h && !r.airborne && r.judged !== h) {
      r.judged = h;
      if (Math.random() > lv.miss) this.launch(r);
    }
    this.fly(r, dt);
    this.advance(r, dt);
  }

  /** Không cho hai người chạy xuyên qua nhau. */
  separate(dt) {
    const rs = this.racers;
    for (let i = 0; i < rs.length; i++)
      for (let j = i + 1; j < rs.length; j++) {
        const a = rs[i];
        const b = rs[j];
        if (Math.abs(a.progress - b.progress) > 0.85) continue;
        const dd = b.d - a.d;
        const over = 0.72 - Math.abs(dd);
        if (over <= 0) continue;
        const push = Math.sign(dd || 1) * Math.min(over / 2, 3.5 * dt);
        a.d = clamp(a.d - push, INNER + 0.35, OUTER - 0.35);
        b.d = clamp(b.d + push, INNER + 0.35, OUTER - 0.35);
      }
  }

  ranking() {
    return [...this.racers].sort((a, b) => {
      if (a.finished && b.finished) return a.time - b.time;
      if (a.finished !== b.finished) return a.finished ? -1 : 1;
      return b.progress - a.progress;
    });
  }

  commentary(dt) {
    const me = this.player;
    const rank = this.order.indexOf(me) + 1;
    this.rankT -= dt;
    if (!me.finished && this.time > 5 && this.lastRank && rank < this.lastRank && this.rankT <= 0) {
      this.hud.toast(rank === 1 ? 'Bạn đang dẫn đầu!' : `Vượt lên hạng ${rank}`, 'good', 1.2);
      this.rankT = 4;
      this.excite = Math.min(1, this.excite + 0.3);
    }
    if (this.rankT <= 0 || !this.lastRank) this.lastRank = rank;
    const left = this.distance - me.progress;
    if (this.distance > 400 && !this.warned && left < 400) {
      this.warned = 1;
      this.hud.toast('Vòng cuối!', 'good', 2);
      this.sound.beep(true);
    }
    if (this.warned < 2 && left < 100) {
      this.warned = 2;
      this.hud.toast('100 m cuối, bung hết sức!', 'good', 2);
      this.sound.cheer();
    }
    const base = me.finished ? 0.9 : left < 100 ? 0.95 : 0.28 + me.speed * 0.02;
    this.excite = damp(this.excite, base, 0.6, dt);
  }

  playerFinish() {
    const me = this.player;
    this.state = 'finish';
    this.shown = false;
    this.endT = 3.4;
    this.order = this.ranking();
    const rank = this.order.indexOf(me) + 1;
    me.mode = rank <= 3 ? 'win' : 'rest';
    me.tired = false;
    this.input.auto = false;
    this.orbit.yaw = 0;
    this.hud.toast(rank === 1 ? 'Về nhất!' : `Về đích hạng ${rank}`, 'good', 3);
    this.sound.fanfare(rank <= 3);
    this.sound.cheer();
    if (rank <= 3) this.fx.confetti(me.x + 6, 5.5, me.z);
  }

  showRaceResults() {
    this.shown = true;
    this.hud.show('hud', false);
    const me = this.player;
    // ai chưa về tới thì ước lượng theo tốc độ nền
    const rows = this.racers.map((r) => ({
      r, t: r.finished ? r.time : this.time + (this.distance - r.progress) / Math.max(4, r.base ?? 7),
    })).sort((a, b) => a.t - b.t);
    const rank = rows.findIndex((x) => x.r === me) + 1;
    const key = `${this.distance}-${this.store.level}`;
    const old = this.store.best[key];
    const isRecord = !old || me.time < old;
    if (isRecord) this.store.best[key] = me.time;
    this.store.coins += me.coins;
    this.store.save();
    this.hud.results({
      title: rank === 1 ? 'Về nhất!' : `Hạng ${rank}`,
      sub: `${this.distance} m trong ${fmtTime(me.time)}, nhặt được ${me.coins} xu.\n${
        isRecord ? (old ? `Kỷ lục mới, nhanh hơn ${(old - me.time).toFixed(1)} giây!` : 'Đã lưu làm kỷ lục đầu tiên.') : `Kỷ lục của bạn: ${fmtTime(old)}.`}`,
      rows: rows.map((x, i) => ({ pos: i + 1, name: x.r.name, value: fmtTime(x.t), me: x.r === me })),
    });
    this.input.active = false;
  }

  // ---------- chạy tự do ----------

  stepFree(dt, inp) {
    const p = this.player;
    const f = this.free;
    this.updateEffort(p, inp, dt);
    const pr = project(p.x, p.z, this.tmp);
    const onTrack = pr.d > INNER - 1 && pr.d < OUTER + 1.5;
    if (Math.abs(inp.steer) > 0.05) {
      p.yaw -= inp.steer * (p.airborne ? 0.8 : 2.5 - Math.min(p.speed, 12) * 0.09) * dt;
    } else if (onTrack && p.speed > 1) {
      // thả tay lái thì tự ôm theo đường chạy, chạy ngược chiều cũng được
      const tan = sample(pr.s, pr.d).yaw;
      let diff = angleDiff(tan, p.yaw);
      let dirSign = 1;
      if (Math.abs(diff) > Math.PI / 2) {
        diff = angleDiff(tan + Math.PI, p.yaw);
        dirSign = -1;
      }
      if (Math.abs(diff) < 0.7) {
        p.yaw += diff * (1 - Math.exp(-3.5 * dt));
        if (isCurve(pr.s)) p.yaw += (dirSign * p.speed * dt) / (R + pr.d);
      }
    }
    p.x += Math.sin(p.yaw) * p.speed * dt;
    p.z += Math.cos(p.yaw) * p.speed * dt;
    project(p.x, p.z, pr);
    if (pr.d > WALL_D - 0.6) {
      const q = sample(pr.s, WALL_D - 0.6);
      p.x = q.x;
      p.z = q.z;
      p.speed = Math.min(p.speed, 5);
    }
    this.pickUp(p);

    f.dist += p.speed * dt;
    let ds = pr.s - f.s;
    if (ds > LAP / 2) ds -= LAP;
    if (ds < -LAP / 2) ds += LAP;
    f.s = pr.s;
    f.lapT += dt;
    if (pr.d > INNER - 3 && pr.d < WALL_D) f.lapAcc += ds;
    if (Math.abs(f.lapAcc) >= LAP) {
      f.lapAcc -= Math.sign(f.lapAcc) * LAP;
      f.laps++;
      const better = !f.best || f.lapT < f.best;
      if (better) f.best = f.lapT;
      this.hud.toast(`Vòng ${f.laps}: ${fmtTime(f.lapT)}${better && f.laps > 1 ? ', nhanh nhất!' : ''}`, 'good', 2.5);
      this.sound.fanfare(false);
      this.excite = 0.9;
      f.lapT = 0;
    }
    this.stepBall(dt);
    this.excite = damp(this.excite, 0.18 + p.speed * 0.012, 0.35, dt);
    this.order = this.racers;
  }

  stepBall(dt) {
    const b = this.ball;
    const p = this.player;
    if (b.wait > 0 && (b.wait -= dt) <= 0) this.placeBall();
    const dx = b.x - p.x;
    const dz = b.z - p.z;
    const dist = Math.hypot(dx, dz);
    if (dist < 0.55 && b.y - p.y < 1 && p.speed > 0.5) {
      const nx = dist > 0.01 ? dx / dist : Math.sin(p.yaw);
      const nz = dist > 0.01 ? dz / dist : Math.cos(p.yaw);
      const pow = 3 + p.speed * 1.55;
      // trộn hướng chạm bóng với hướng chạy để sút dễ trúng ý hơn
      b.vx = (nx * 0.35 + Math.sin(p.yaw) * 0.65) * pow;
      b.vz = (nz * 0.35 + Math.cos(p.yaw) * 0.65) * pow;
      b.vy = p.sprint || p.boost > 0 ? 4.2 : 1.6;
      b.x = p.x + nx * 0.58;
      b.z = p.z + nz * 0.58;
      this.sound.kick();
    }
    const px = b.x;
    b.vy -= 9.8 * dt;
    b.x += b.vx * dt;
    b.y += b.vy * dt;
    b.z += b.vz * dt;
    if (b.y < 0.2) {
      b.y = 0.2;
      b.vy = b.vy < -1 ? -b.vy * 0.55 : 0;
    }
    const drag = Math.exp(-dt * (b.y > 0.25 ? 0.15 : 0.75));
    b.vx *= drag;
    b.vz *= drag;
    for (const side of [-1, 1]) {
      const line = side * 52.5;
      if (!b.wait && (px - line) * side <= 0 && (b.x - line) * side > 0 && Math.abs(b.z) < 3.6 && b.y < 2.4) {
        this.hud.toast('VÀO!!!', 'good', 2.4);
        this.sound.cheer();
        this.sound.fanfare(true);
        this.excite = 1;
        this.fx.confetti(line - side * 3, 4, 0);
        b.wait = 2.5;
      }
      if (b.wait && Math.abs(b.x) > 54.3) {
        b.vx *= -0.1;
        b.x = Math.sign(b.x) * 54.3;
      }
    }
    const pr = project(b.x, b.z);
    if (pr.d > WALL_D - 0.3) {
      const q = sample(pr.s, WALL_D - 0.3);
      const nx = -Math.cos(q.yaw);
      const nz = Math.sin(q.yaw);
      const vn = b.vx * nx + b.vz * nz;
      if (vn > 0) {
        b.vx -= 1.6 * vn * nx;
        b.vz -= 1.6 * vn * nz;
      }
      b.x = q.x;
      b.z = q.z;
    }
    b.mesh.position.set(b.x, b.y, b.z);
    const v = Math.hypot(b.vx, b.vz);
    if (v > 0.05) {
      const axis = new THREE.Vector3(b.vz / v, 0, -b.vx / v);
      b.mesh.quaternion.premultiply(new THREE.Quaternion().setFromAxisAngle(axis, (v * dt) / 0.2));
    }
  }

  // ---------- hình ảnh ----------

  placeOnTrack(r) {
    const p = sample(this.s0 + r.progress, r.d, this.tmp);
    r.x = p.x;
    r.z = p.z;
    r.trackYaw = p.yaw;
    r.yaw = p.yaw - Math.atan2(r.vd, Math.max(r.speed, 3));
  }

  animate(r, dt) {
    const root = r.runner.root;
    root.position.set(r.x, r.y, r.z);
    const pr = project(r.x, r.z, this.tmp);
    // nghiêng vào phía trong khúc cua; chạy ngược chiều thì phía trong nằm bên kia
    const way = Math.cos(angleDiff(sample(pr.s, pr.d, {}).yaw, r.yaw));
    const lean = isCurve(pr.s) && pr.d > INNER - 1 ? way * Math.min(0.16, (r.speed * r.speed) / (R * 11)) : 0;
    r.lean = damp(r.lean ?? 0, lean, 4, dt);
    root.rotation.order = 'YXZ';
    root.rotation.y = r.yaw;
    root.rotation.z = -r.lean;
    if (r.mode === 'set' && r.speed > 0.05 && this.state !== 'countdown') r.mode = 'run'; // ai phản xạ xong mới rời vạch
    const stepped = r.runner.update(dt, {
      speed: r.speed, airborne: r.airborne, air: r.airborne ? clamp((JUMP_V - r.vy) / (2 * JUMP_V), 0, 1) : 0,
      left: r.airborne ? (r.vy + Math.sqrt(r.vy * r.vy + 2 * GRAVITY * r.y)) / GRAVITY : 0, stun: r.stun > 0, sprint: r.sprint, tired: r.tired, mode: r.mode,
      drive: this.state === 'race' && !r.finished ? clamp(1 - (r.progress + 0.7) / 30, 0, 1) : 0,
    });
    if (stepped && r.isPlayer && this.state !== 'menu') {
      this.sound.step(r.speed);
      const grass = pr.d < INNER;
      if (r.speed > 6) this.fx.puff(r.x, r.z, r.boost > 0 ? 4 : 2, grass ? '#a9d182' : '#e3a58c');
    }
  }

  updateCamera(dt) {
    const p = this.player;
    const cam = this.camera;
    const yaw = this.state === 'free' ? p.yaw : p.trackYaw;
    const pos = new THREE.Vector3();
    const look = new THREE.Vector3();
    let fov = 58;
    let kPos = 14;
    const at = (v, a, fwd, side, h) => v.set(p.x + Math.sin(a) * fwd - Math.cos(a) * side, h, p.z + Math.cos(a) * fwd + Math.sin(a) * side);
    const tall = cam.aspect < 0.9;
    let firstPerson = false;

    if (this.camSnap) this.camYaw = yaw;
    this.camYaw += angleDiff(yaw, this.camYaw) * (1 - Math.exp(-7 * dt));

    if (this.state === 'menu') {
      at(pos, yaw, 3.5, -1.15, 1.25);
      at(look, yaw, 0, 0, tall ? 0.45 : 1.02);
      fov = tall ? 62 : 46;
    } else if (this.state === 'countdown') {
      const t = clamp(1 - this.cd / 3.3, 0, 1);
      const e = t * t * (3 - 2 * t);
      const a = yaw + (1 - e) * 2.5;
      at(pos, a, -(4.2 + e * 1.4), 0, 1.3 + e * 1.2);
      at(look, yaw, e * 4, 0, 0.75 + e * 0.4);
      kPos = 60;
    } else if (this.state === 'finish') {
      const a = yaw + Math.PI - 0.55;
      at(pos, a, -4.6, tall ? 0 : 0.4, 1.7);
      at(look, a, 0, tall ? 0 : 1.1, tall ? 0.4 : 1.15);
      kPos = 3.2;
      fov = 52;
    } else {
      const z = this.orbit.zoom;
      const a = this.camYaw + this.orbit.yaw;
      fov = 60 + clamp((p.speed - 6) * 2.4, 0, 9) + (p.boost > 0 ? 7 : 0);
      if (this.camMode === 0) {
        at(pos, a, -4.9 * z, 0, 2.35 * z + p.y * 0.4);
        at(look, a, 4, 0, 1.15);
      } else if (this.camMode === 1) {
        at(pos, a, -9.5 * z, 0, 5 * z);
        at(look, a, 5, 0, 0.8);
      } else if (this.camMode === 2) {
        const bob = Math.sin(this.clock * 20) * 0.012 * Math.min(1, p.speed / 5);
        this.eyeY = damp(this.eyeY ?? p.runner.eyeY, p.runner.eyeY, 14, dt);
        at(pos, a, 0.16, 0, this.eyeY + bob);
        at(look, a, 10, 0, 1.3 + p.y * 0.6);
        kPos = 200;
        firstPerson = true;
        fov += 10;
      } else if (this.camMode === 3) {
        // ôm mép trong sân, quay ngang như máy quay truyền hình
        at(pos, a, 3.4, -8.5 * z, 1.9);
        at(look, a, 0.8, 0, 1.0);
        fov = 42;
      } else {
        at(pos, a, -11 * z, 0, 19 * z);
        at(look, a, 7, 0, 0);
        fov = 52;
      }
    }

    // bám theo người chạy trước rồi mới làm mượt, nhờ vậy chạy nhanh camera không tụt lại
    if (this.camSnap) {
      this.camPos.copy(pos);
      this.camLook.copy(look);
      this.camSnap = false;
    } else {
      const dx = p.x - this.camPX;
      const dz = p.z - this.camPZ;
      this.camPos.x += dx;
      this.camPos.z += dz;
      this.camLook.x += dx;
      this.camLook.z += dz;
      const k = 1 - Math.exp(-kPos * dt);
      this.camPos.lerp(pos, k);
      this.camLook.lerp(look, k);
    }
    this.camPX = p.x;
    this.camPZ = p.z;
    cam.position.copy(this.camPos);
    this.shake = Math.max(0, this.shake - dt * 0.35);
    const sh = this.shake + (p.boost > 0 ? 0.012 : 0);
    if (sh > 0) {
      cam.position.x += (Math.random() - 0.5) * sh;
      cam.position.y += (Math.random() - 0.5) * sh;
    }
    cam.lookAt(this.camLook);
    cam.fov = damp(cam.fov, fov, 4, dt);
    // ở màn hình chính, đẩy nhân vật sang bên phải bảng chọn
    if (this.state === 'menu' && !tall) cam.setViewOffset(innerWidth, innerHeight, -innerWidth * 0.19, 0, innerWidth, innerHeight);
    else if (cam.view?.enabled) cam.clearViewOffset();
    cam.updateProjectionMatrix();
    p.runner.setFirstPerson(firstPerson);
  }

  updateHud(dt) {
    this.hud.tick(dt);
    this.sound.crowd(this.excite);
    this.screenT -= dt;
    const race = this.state === 'countdown' || this.state === 'race' || this.state === 'finish';
    const order = race ? (this.order = this.ranking()) : this.racers;
    if (this.state !== 'menu') {
      this.player.auto = this.input.auto;
      this.hud.update({ race, player: this.player, order, time: this.player.finished ? this.player.time : this.time, distance: this.distance, free: this.free });
      this.hud.drawMap(this.racers, this.player, this.state === 'free' ? this.ball : null);
    }
    if (this.screenT <= 0) {
      this.screenT = 0.25;
      if (race) {
        drawScreen(this.stadium.screen, {
          heading: `${this.distance} M`, clock: fmtTime(this.time),
          lines: order.map((r, i) => [`${i + 1}. ${r.name}`, r.finished ? fmtTime(r.time) : `${(r.speed * 3.6).toFixed(0)} km/h`, r.color]),
        });
      } else if (this.state === 'free') {
        drawScreen(this.stadium.screen, {
          heading: 'CHẠY TỰ DO', clock: fmtTime(this.time),
          lines: [
            ['Quãng đường', `${Math.floor(this.free.dist)} m`, '#d9f53b'],
            ['Số vòng', String(this.free.laps), '#57c3f0'],
            ['Vòng nhanh nhất', this.free.best ? fmtTime(this.free.best) : 'chưa có', '#e2593c'],
            ['Tốc độ', `${Math.round(this.player.speed * 3.6)} km/h`, '#f2b632'],
          ],
        });
      } else {
        const b = this.store.best;
        const rec = (d) => Math.min(...['easy', 'normal', 'hard'].map((l) => b[`${d}-${l}`] ?? Infinity));
        drawScreen(this.stadium.screen, {
          heading: 'KỶ LỤC CỦA BẠN', clock: '',
          lines: [200, 400, 800].map((d, i) => [`${d} m`, Number.isFinite(rec(d)) ? fmtTime(rec(d)) : 'chưa có', ['#d9f53b', '#57c3f0', '#e2593c'][i]]),
        });
      }
    }
  }

  // ---------- lệnh từ giao diện ----------

  setPaused(on) {
    if (on === this.paused || !['race', 'free', 'countdown'].includes(this.state)) return;
    this.paused = on;
    this.input.release();
    this.input.active = !on;
    this.hud.show('pause', on);
    this.sound.suspend(on);
    if (on) document.querySelector('#pause .go').focus();
    else document.activeElement?.blur();
  }

  nextCamera() {
    this.camMode = (this.camMode + 1) % CAMERAS.length;
    this.orbit = { yaw: 0, zoom: 1 };
    this.hud.toast(CAMERAS[this.camMode], '', 1);
  }

  toggleAuto() {
    this.input.auto = !this.input.auto;
  }

  drag(dx) {
    if (this.state === 'race' || this.state === 'free') this.orbit.yaw = clamp(this.orbit.yaw - dx * 0.005, -Math.PI, Math.PI);
  }

  zoom(dir) {
    this.orbit.zoom = clamp(this.orbit.zoom * (dir > 0 ? 1.1 : 0.9), 0.6, 2);
  }
}
