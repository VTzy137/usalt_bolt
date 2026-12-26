import * as THREE from 'three';
import {
  CURVE, HOME, INNER, LANES, LAP, OUTER, R, WALL_D,
  angleDiff, isCurve, laneD, paceScale, project, sample, sampleStraight,
} from './track.js';
import { buildStadium } from './stadium.js';
import { createAthlete } from './athlete.js';
import { createMe } from './mannequin.js';
import { GOALS, feel, heart, kcal, subOf, subText, tuned } from './me.js';
import { START_HOUR, TIMES, lightAt, veil } from './times.js';
import { makePlan } from './plan.js';
import { createRain } from './rain.js';
import { createEffects } from './effects.js';
import { Course } from './course.js';
import { Input } from './input.js';
import { Sound } from './audio.js';
import { Hud, drawScreen, fmtTime } from './hud.js';
import { Interact } from './interact.js';
import { FREE, RACES, km } from './races.js';
import { Highlights, RAIL } from './road.js';
import { Atlas } from './atlas.js';
import { Tour } from './tour.js';

// ---------- thông số cân bằng game (m, giây) ----------
// tốc độ chạy từng cự ly nằm ở races.js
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
// cự ly dài: so với tốc độ chạy đều của người chơi
const LONG_LEVELS = {
  easy: { min: 0.93, max: 1.03, miss: 0.14, kick: 1.03 },
  normal: { min: 1.0, max: 1.1, miss: 0.07, kick: 1.05 },
  hard: { min: 1.06, max: 1.17, miss: 0.02, kick: 1.07 },
};
const HOP = 2.4; // giây chuyển cảnh giữa hai đoạn của cung đường rút gọn
const PLACES = [300, 200, 100, 50, 20, 10, 5, 3, 2, 1]; // đoàn đông thì chỉ báo khi vượt các mốc này
const DIP_ZONE = 8; // mét cuối cùng, phím nhảy đổi thành đánh ngực

const RIVALS = [
  { key: 'marcus', name: 'Marcus', color: '#d5202f', trim: '#ffffff', shorts: '#15233f', pattern: 'panel', shoes: '#ff5a36' },
  { key: 'lan', name: 'Lan', color: '#e8447a', trim: '#ffffff', shorts: '#2a2230', pattern: 'sash', shoes: '#ff5fa2' },
  { key: 'andre', name: 'Andre', color: '#1f6fd0', trim: '#ffffff', shorts: '#15233f', pattern: 'band', shoes: '#ffffff' },
  { key: 'minh', name: 'Minh', color: '#c8201f', trim: '#ffd23f', shorts: '#c8201f', pattern: 'band', shoes: '#ffd23f' },
  { key: 'khoa', name: 'Khoa', color: '#15967a', trim: '#f4f1e8', shorts: '#14302b', pattern: 'sash', shoes: '#d9f53b' },
  { key: 'amara', name: 'Amara', color: '#8f5fd6', trim: '#ffd23f', shorts: '#241c3a', pattern: 'panel', shoes: '#d9f53b' },
  { key: 'diego', name: 'Diego', color: '#f08a24', trim: '#1b2a5a', shorts: '#1b2a5a', pattern: 'panel', shoes: '#35c4ff' },
];

export const CAST = RIVALS.map((r) => r.key);

const HERD_DETAIL = [1, 0.72, 0.5, 0.4]; // theo mức tự hạ chất lượng: tầm vẽ kỹ của đoàn chạy
// Phòng thay đồ: mỗi trang nhìn gần vào phần đang chỉnh. span: khung hình cao bao nhiêu mét; at: nhìn vào đâu so với chiều cao người.
const VIEWS = {
  nguoi: { span: 2.15, at: 0.5, yaw: 0.35 }, mat: { span: 0.56, at: 0.925, yaw: 0.16 }, ao: { span: 1.5, at: 0.62, yaw: 0.35 },
  giay: { span: 0.66, at: 0.08, yaw: 0.95 }, gel: { span: 1.1, at: 0.56, yaw: 2.7 }, dongho: { span: 0.4, at: 0.47, yaw: 1.25, on: 'watch' }, dua: { span: 1.2, at: 0.62, yaw: 0.15 },
};

export const CAMERAS = ['Sau lưng', 'Từ xa', 'Góc nhìn thứ nhất', 'Truyền hình', 'Trên cao'];

const damp = (a, b, k, dt) => a + (b - a) * (1 - Math.exp(-k * dt));
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

function racer(info) {
  return {
    ...info, runner: null, progress: 0, d: 0, vd: 0, speed: 0, x: 0, z: 0, yaw: 0, y: 0, vy: 0, airborne: false,
    turn: 0, back: false, head: 0, stun: 0, boost: 0, stamina: 100, tired: false, draft: false, coins: 0, finished: false, time: 0, sprint: false, mode: 'run',
  };
}

const RAY = new THREE.Raycaster();
const POINT = new THREE.Vector2();

export class Game {
  constructor(canvas, store) {
    this.store = store;
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, stencil: true, powerPreference: 'high-performance' });
    this.renderer.shadowMap.enabled = true;
    this.renderer.toneMapping = THREE.NeutralToneMapping;
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(60, 1, 0.12, 900);
    this.scene.add(this.camera);
    this.stadium = buildStadium(this.scene);
    this.fx = createEffects(this.scene, this.camera);
    this.rain = createRain(this.scene);
    this.plan = null; // kế hoạch chạy 42 km, chỉ có khi ra phố
    this.course = new Course(this.scene);
    this.input = new Input();
    this.sound = new Sound();
    this.hud = new Hud();
    this.ball = this.makeBall();
    this.event = FREE;
    this.interact = new Interact(this);
    this.tour = new Tour(this);
    this.atlas = new Atlas(this);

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
    this.trash = []; // người cũ vừa thay, dọn sau khi vẽ xong để card đồ họa khỏi phải dịch lại shader
    this.studio = null; // đang ở phòng thay đồ: { view, yaw, zoom, run }
    this.lightT = 0;
    this.free = { dist: 0, laps: 0, lapAcc: 0, lapT: 0, best: 0 };
    this.city = null; // phố Bắc Ninh, chỉ dựng khi chọn chạy ngoài phố
    this.way = null; // cung đường đang chạy ngoài phố; null là đang ở trong sân
    this.hop = null;
    this.screenT = 0;
    this.perf = { t: 0, n: 0, level: 0 };
    this.warmed = [];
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
    for (const r of this.racers) {
      r.runner.root.removeFromParent();
      this.trash.push(r.runner);
    }
    const who = this.store.me;
    const me = racer({ name: who.name || 'Bạn', color: who.color, isPlayer: true });
    me.runner = createMe(who, this.way ? 'BẮC NINH LEGACY' : undefined, this.player?.runner.beat);
    this.player = me;
    this.racers = [me];
    if (withRivals) {
      const lanes = [0, 1, 2, 4, 5, 6, 7];
      RIVALS.forEach((info, i) => {
        const r = racer(info);
        r.lane = lanes[i];
        r.runner = createAthlete(info.key, { ...info, jersey: info.color, number: r.lane + 1, race: this.way ? 'BẮC NINH LEGACY' : undefined });
        this.racers.push(r);
      });
    }
    for (const r of this.racers) this.scene.add(r.runner.root);
  }

  /** Thay đồ, đổi dáng ngay trên màn hình chính, giữ nguyên chỗ đang chạy. */
  redress() {
    const { progress, d, speed } = this.player;
    this.setCast(false);
    Object.assign(this.player, { progress, d, speed });
    this.placeOnTrack(this.player);
  }

  /** Vào, ra phòng thay đồ; view là trang đang mở. */
  setStudio(view) {
    const was = this.studio;
    this.studio = view ? { zoom: 1, run: was?.run ?? false, view, yaw: VIEWS[view].yaw } : null;
    if (!view) this.camSnap = true;
    if (!was || !view) this.relight();
  }

  /** Giờ trong ngày lúc này, tính từ 3:30 sáng. Xem đường thì là giờ chạy tới chỗ đang đứng nếu theo đúng kế hoạch. */
  get hour() {
    if (this.event.solo) return this.plan.hourAt(Math.max(0, this.player.progress));
    return START_HOUR + (this.time * this.event.scale) / 3600;
  }

  /** Phòng thay đồ thì đèn rọi từ phía trước mặt, nhìn rõ mặt mũi và màu đồ. */
  studioLight() {
    const a = this.player.trackYaw + 0.55;
    return { ...TIMES.day, dir: [Math.sin(a) * 0.72, 0.62, Math.cos(a) * 0.72], sunI: 2.6, hemi: 2 };
  }

  relight() {
    const { time, sky } = this.store;
    const street = !!this.way;
    this.live = (street ? sky : time) === 'gio' && this.event.long && this.state !== 'menu';
    let t = this.studio ? this.studioLight() : street && !this.live ? TIMES.day : this.live ? lightAt(this.hour, street) : TIMES[time] ?? TIMES.dawn;
    let mm = 0;
    if (street && this.live) {
      const { hour } = this;
      const air = this.plan.sky(hour);
      mm = air.rain;
      t = veil(t, air);
      const soaked = clamp(Math.max(mm, this.plan.sky(hour - 0.5).rain) * 1.6, 0, 1); // tạnh rồi đường còn ướt một lúc
      this.city.setTime(t, 0.35 + 0.5 * clamp((hour - 4.6) / 1.2, 0, 1), soaked);
    } else if (street) this.city.setTime(t);
    this.stadium.setTime(t, street);
    this.rain.set(mm, new THREE.Color('#c3cfdd').lerp(new THREE.Color('#8f8c88'), t.night));
    this.sound.rain(mm);
    this.lightT = 0.4;
  }

  /** Dựng phố ở lần đầu chọn chạy ngoài phố; tách riêng để ai chỉ chạy trong sân khỏi phải tải. */
  async loadCity() {
    if (this.city) return;
    this.hud.wait('Đang dựng phố Bắc Ninh…');
    try {
      const [{ City }, { Field }] = await Promise.all([import('./city.js'), import('./field.js')]);
      await new Promise((r) => { setTimeout(r, 30); }); // cho trình duyệt kịp hiện dòng chờ
      this.city = await City.load(this.scene);
      this.field = new Field(this.scene);
      this.city.lamps.show(this.store.sky === 'gio');
      this.leaveCity();
      if (this.perf.level > 1) this.city.setQuality(0.6);
      this.field.herd.detail = HERD_DETAIL[this.perf.level];
    } finally {
      this.hud.wait('');
    }
  }

  enterCity(event) {
    const { road } = this.city;
    this.way = event.legs ? new Highlights(road, event.legs) : road;
    this.city.root.visible = true;
    this.city.lamps.show(this.store.sky === 'gio');
    this.stadium.root.visible = false;
    this.city.setGaps([]);
    this.field.reset(event, this.way, this.city);
    this.seen = new Set();
    this.lookT = 0;
    this.hud.place('');
    if (event.solo) this.tour.open(event, this.city);
    this.hud.mapButton(true);
  }

  leaveCity() {
    this.way = null;
    this.tour.close();
    this.atlas.close();
    this.hud.mapButton(false);
    this.endHop();
    this.stadium.root.visible = true;
    if (!this.city) return;
    this.city.root.visible = false;
    this.city.lamps.show(false);
    this.field.clear();
  }

  toMenu() {
    this.leaveCity();
    this.state = 'menu';
    this.paused = false;
    this.event = FREE;
    this.interact.reset(null);
    this.input.active = false;
    this.course.clear();
    this.fx.clear();
    this.ball.mesh.visible = false;
    this.setCast(false);
    Object.assign(this.player, { progress: 2 * CURVE, d: laneD(3), speed: 4.2 });
    this.s0 = 0;
    this.camSnap = true;
    this.studio = null;
    this.relight();
    this.hud.show('hud', false);
    this.hud.show('pause', false);
    this.hud.show('results', false);
    this.hud.show('menu', true);
    document.dispatchEvent(new Event('game:state'));
  }

  async start() {
    if (this.loading) return;
    this.sound.start();
    const base = RACES[this.store.mode];
    const plan = base?.city ? makePlan(this.store.me, this.store.prep) : null;
    const event = base ? tuned(base, plan ? { ...this.store.me, pace: plan.mean } : this.store.me) : FREE;
    this.studio = null;
    if (event.city && !this.city) {
      this.loading = true;
      try {
        await this.loadCity();
      } catch (e) {
        console.error(e);
        this.hud.note('Không tải được bản đồ Bắc Ninh. Kiểm tra mạng rồi thử lại.');
        return;
      } finally {
        this.loading = false;
      }
    }
    this.leaveCity();
    this.plan = plan;
    this.paused = false;
    this.sound.suspend(false);
    for (const id of ['menu', 'pause', 'results']) this.hud.show(id, false);
    this.hud.show('hud', true);
    this.hud.count('');
    document.activeElement?.blur();
    if (event.city) this.enterCity(event);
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
    if (event === FREE) this.startFree();
    else this.startRace(event);
    this.relight();
    document.dispatchEvent(new Event('game:state'));
    if (event.city) await this.ready('Đang dựng phố Bắc Ninh…');
  }

  /**
   * Dịch sẵn mọi shader và đưa ảnh vào card đồ họa trong lúc che màn hình, để ra phố không bị khựng.
   * Shader phụ thuộc số đèn trong cảnh, nên trời tối và trời sáng mỗi kiểu phải làm một lần.
   */
  async ready(msg) {
    const { renderer, scene, camera, city } = this;
    const seen = (this.warmed[+(this.store.sky === 'gio')] ??= new Set());
    const cast = this.event.solo ? 'một mình' : 'có đối thủ';
    if (seen.has(cast)) return;
    this.loading = true; // lúc này vòng lặp đứng yên, xem frame()
    this.hud.wait(msg);
    const undo = [];
    const set = (o, props) => {
      undo.push([o, Object.fromEntries(Object.keys(props).map((k) => [k, o[k]]))]);
      Object.assign(o, props);
    };
    try {
      this.course.sample();
      this.stadium.root.removeFromParent(); // sân vận động đang cất, khỏi dịch
      const wait = renderer.compileAsync(scene, camera); // card đồ họa dịch song song, trang không đứng hình
      scene.add(this.stadium.root);
      await wait;
      // Shader bóng đổ và ảnh thì phải vẽ thử mới có: mỗi loại vật liệu một món, vài món một lượt.
      for (const t of city.tiles) set(t.g, { visible: true });
      const all = [];
      (function walk(o) {
        if (!o.visible && !o.isMesh) {
          if (o.getObjectByProperty('isLight', true)) return; // bật thêm đèn là phải dịch lại hết
          set(o, { visible: true });
        }
        if (o.isMesh || o.isPoints || o.isLine) all.push(o);
        o.children.forEach(walk);
      })(scene);
      const first = all.filter((o) => {
        const kind = [[o.material].flat().map((m) => m.uuid), o.isInstancedMesh, !!o.instanceColor, o.castShadow].join();
        return !seen.has(kind) && seen.add(kind);
      });
      for (const o of all) set(o, { visible: false, frustumCulled: false });
      for (let i = 0; i < first.length; i += 3) {
        const some = first.slice(i, i + 3);
        for (const o of some) o.visible = true;
        renderer.render(scene, camera);
        for (const o of some) o.visible = false;
        await new Promise((r) => { setTimeout(r); });
      }
      seen.add(cast);
    } catch (e) {
      console.error(e); // không dịch sẵn được thì vẫn chạy, chỉ khựng ở vài chỗ
    } finally {
      for (const [o, was] of undo.reverse()) Object.assign(o, was);
      this.loading = false;
      this.hud.wait('');
    }
  }

  startRace(event) {
    const { distance } = event;
    this.event = event;
    this.interact.reset(event);
    this.distance = distance;
    this.split = 0;
    this.setCast(!event.solo);
    this.course.buildRace(event, this.way, this.city);
    this.s0 = this.course.s0;
    this.ball.mesh.visible = false;
    const lv = this.level;
    const order = RIVALS.map((_, i) => i).sort(() => Math.random() - 0.5);
    this.racers.forEach((r, i) => {
      r.progress = -0.7;
      r.d = laneD(r.isPlayer ? 3 : r.lane);
      r.mode = event.long ? 'run' : 'marks'; // cự ly dài thì đứng xuất phát, không dùng bàn đạp
      if (!r.isPlayer) {
        r.base = (lv.min + ((lv.max - lv.min) * order[i - 1]) / (RIVALS.length - 1)) * (event.long ? event.cruise : event.pace);
        r.wave = Math.random() * 6;
        r.react = 0.12 + Math.random() * 0.25;
        r.homeD = event.straight ? laneD(r.lane) : laneD(clamp(Math.floor(r.lane * 0.55), 0, 4)) + (Math.random() - 0.5) * 0.3;
        r.avoid = 0;
      }
    });
    this.state = 'countdown';
    this.cd = 3.3;
    this.cdShown = 4;
    this.excite = 0.35;
    if (!this.way) return;
    this.order = this.ranking();
    if (event.solo) {
      this.cd = 0.01;
      this.hud.toast('Kéo thanh bên dưới để xem bất kỳ đoạn nào', '', 3);
    } else this.hud.toast('Nhóm phong trào đã xuất phát trước, đuổi theo nào!', '', 3);
  }

  get level() {
    return (this.event.long ? LONG_LEVELS : LEVELS)[this.store.level];
  }

  /** Đang ở đoạn nối của đường 100 m, tức là chạy thẳng dù nằm cạnh khúc cua. */
  onChute(r) {
    return this.event.straight && this.s0 + r.progress < HOME;
  }

  /** Giờ thi đấu để hiển thị: cự ly dài thì đồng hồ chạy nhanh đúng bằng số lần rút gọn. */
  raceTime(t) {
    return fmtTime(t * this.event.scale, this.event.long);
  }

  startFree() {
    this.event = FREE;
    this.interact.reset(null);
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
    if (this.loading) return;
    const dt = Math.min(elapsed, 0.25);
    if (!this.paused) {
      // chia nhỏ bước để máy yếu vẫn tính va chạm và thời gian đúng
      const n = Math.max(1, Math.ceil(dt / (1 / 60) - 0.2));
      for (let i = 1; i <= n; i++) this.step(dt / n, i === n);
      this.updateCamera(dt);
      this.updateHud(dt);
    }
    this.renderer.render(this.scene, this.camera);
    while (this.trash.length) this.trash.pop().dispose();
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
      if (this.field) this.field.herd.detail = HERD_DETAIL[p.level];
      if (p.level === 2) this.stadium.setCrowdDensity(0.5);
      if (p.level === 2) this.city?.setQuality(0.6);
      if (p.level === 3) this.dropShadows();
    }
  }

  /** Chỉ còn người chạy đổ bóng. Không tắt hẳn bóng đổ, vì tắt thì mọi vật liệu phải dịch lại, khựng vài giây. */
  dropShadows() {
    const keep = new Set();
    for (const r of this.racers) r.runner?.root?.traverse((o) => keep.add(o));
    this.scene.traverse((o) => { if (o.castShadow && !o.isLight && !keep.has(o)) o.castShadow = false; });
  }

  resize() {
    const w = innerWidth;
    const h = innerHeight;
    // đặt cỡ và độ nét một lần: gọi riêng từng cái thì màn vẽ bị cấp lại hai lượt, khựng nửa giây
    this.renderer.setDrawingBufferSize(w, h, this.perf.level ? Math.min(devicePixelRatio, 1.1) * 0.85 : Math.min(devicePixelRatio, 1.75));
    if (this.tour.on) this.tour.size();
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }

  /** Bản rút gọn: hết một đoạn thì sang đoạn sau, đồng hồ đứng lại trong lúc chuyển cảnh. */
  startHop() {
    const { way, city } = this;
    const from = way.road.at(way.here(this.player.progress), undefined, {});
    const was = way.now;
    way.now = way.leg(Math.max(0, this.player.progress)); // chạy ngược thì lùi về đoạn trước
    const leg = way.legs[way.now];
    const to = way.road.at(way.here(this.player.progress), undefined, {});
    const [a, b] = way.now > was ? [way.legs[was].from + way.legs[was].length, leg.from] : [way.legs[was].from, leg.from + leg.length];
    this.hop = { t: 0, from, to, a, b, title: `Km ${km((this.player.progress * this.event.scale) / 1000)}`, name: leg.name };
    this.field.hop();
    for (const r of this.racers) this.placeOnTrack(r);
    this.camSnap = true;
    this.orbit = { yaw: 0, zoom: this.orbit.zoom };
    this.seen.clear();
    this.hud.place('');
    this.hud.hop(this.hop, city);
  }

  endHop() {
    if (!this.hop) return;
    this.hop = null;
    this.hud.hop(null);
  }

  /** Báo tên địa danh khi chạy tới gần. */
  lookAround(dt) {
    if ((this.lookT -= dt) > 0) return;
    this.lookT = 0.4;
    const me = this.player;
    for (const s of this.city.stops) {
      const far = Math.hypot(s.x - me.x, s.z - me.z);
      if (far > s.reach * 1.6 && this.seen.delete(s.name)) this.hud.leave(s.name); // quay lại thì báo tiếp
      if (!s.name || this.seen.has(s.name) || far > s.reach || this.tour.rushing) continue;
      this.seen.add(s.name);
      this.hud.place(s.name);
    }
  }

  /** last: bước cuối của khung hình này. */
  step(dt, last = true) {
    this.clock += dt;
    const inp = this.input.read();
    const me = this.player;

    if (this.state === 'menu') {
      if (this.studio) me.speed = this.studio.run ? 1000 / this.store.me.pace : 0;
      else me.speed = 4.2;
      me.progress += me.speed * dt * paceScale(me.progress, me.d);
      this.placeOnTrack(me);
    } else if (this.state === 'countdown') {
      this.stepCountdown(dt);
    } else if (this.state === 'race' || this.state === 'finish') {
      if (this.hop) {
        if ((this.hop.t += dt) >= HOP) this.endHop();
        else this.hud.hop(this.hop, this.city);
      } else {
        this.time += dt;
        this.stepRace(dt, inp);
      }
    } else if (this.state === 'free') {
      this.time += dt;
      this.stepFree(dt, inp);
    }

    if (this.live && (this.lightT -= dt) <= 0) this.relight();
    if (!this.hop) for (const r of this.racers) this.animate(r, dt);
    const rush = me.boost > 0 ? 1 : me.sprint && me.speed > this.event.sprint * 0.83 ? 0.45 : 0;
    this.fx.update(dt, this.state === 'menu' ? 0 : rush, me.speed);
    if (!this.tour.rushing) this.course.update(dt, this.state === 'free' ? 0 : me.progress, me.back);
    this.stadium.update(dt, me, this.excite);
    this.rain.update(dt, this.camLook);
    if (this.way) {
      this.city.update(dt, me, this.excite, this.camSnap || this.tour.v > 30);
      this.field.draw(this.hop ? 0 : dt, this.camera, me, last);
    }
  }

  stepCountdown(dt) {
    this.cd -= dt;
    if (this.way) this.field.step(dt, this.player);
    const n = Math.ceil(this.cd);
    if (n !== this.cdShown && n >= 1 && n <= 3) {
      this.cdShown = n;
      this.hud.count(String(n));
      this.sound.beep(false);
    }
    for (const r of this.racers) {
      this.placeOnTrack(r);
      if (this.cd < 1.5 && !this.event.long) r.mode = 'set';
    }
    if (this.cd > 0) return;
    if (this.way) this.field.go();
    if (!this.event.solo) {
      this.hud.count('Chạy!');
      this.sound.gun();
      this.sound.cheer();
    }
    this.excite = 0.8;
    this.state = 'race';
    this.goAt = performance.now();
    this.startJudged = !!this.event.solo;
    if (this.event.long || document.body.classList.contains('touch')) this.input.auto = true;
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

  /** Kế hoạch ở chỗ này nhanh hay chậm hơn mức trung bình. */
  get tempo() {
    const { plan, event, player } = this;
    return plan ? plan.mean / plan.paceAt(Math.max(0, player.progress) * event.scale) : 1;
  }

  /** Quay đầu chạy ngược hoặc xuôi trở lại. Không cấm, chỉ nhắc. */
  turnBack() {
    const p = this.player;
    if (this.paused || p.airborne || p.finished) return;
    if (this.state === 'free') p.yaw += Math.PI;
    if (this.state !== 'race' || this.hop) return;
    p.back = !p.back;
    this.tour.halt();
    if (p.back && !this.event.solo) {
      this.sound.beep(false);
      this.hud.toast('Coi chừng người chạy tới!', 'bad', 2);
    }
  }

  updateEffort(p, inp, dt) {
    p.boost = Math.max(0, p.boost - dt);
    p.stun = Math.max(0, p.stun - dt);
    p.sprint = inp.sprint && !p.tired && p.stamina > 0;
    let target = 0;
    let rate = 0.8;
    if (inp.brake) rate = 2.6;
    else if (inp.throttle) {
      target = (p.tired ? this.event.tired : p.sprint ? this.event.sprint : this.event.cruise) * this.tempo;
      if (!p.sprint && !p.back && this.plan?.walking(p.progress * this.event.scale) && !(this.tour.rate > 1)) target = Math.min(target, 1.6); // kế hoạch cho đi bộ uống nước
      rate = 1.5;
    }
    if (p.draft && target) target *= 1.03;
    if (p.boost > 0 && !inp.brake) {
      target = Math.max(target, this.event.cruise) + this.event.boost;
      rate = 3.4;
    }
    target *= this.interact.paceFactor;
    if (Math.abs(p.turn - (p.back ? Math.PI : 0)) > 0.3) { // đang xoay người
      target = Math.min(target, 1.2);
      rate = 5;
    }
    if (p.stun > 0) {
      target = Math.min(target, 2.5);
      rate = 4;
    }
    p.speed = damp(p.speed, target, rate, dt);
    if (p.speed < 0.05 && !target) p.speed = 0;

    if (p.sprint && p.boost <= 0 && p.speed > Math.min(4, this.event.cruise * 0.8)) p.stamina -= DRAIN * (p.draft ? 0.5 : 1) * this.interact.drainFactor * feel(this.store.me).drain * (1 + (this.plan?.hard ?? 0) * 0.04) * dt;
    else p.stamina += (inp.throttle ? REGEN : REGEN_SLOW) * this.interact.regenFactor * dt;
    p.stamina = this.event.solo ? 100 : clamp(p.stamina, 0, 100); // dạo phố thì khỏi lo mệt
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

    if (inp.jump && this.state === 'race' && !p.back && this.distance - p.progress < DIP_ZONE) this.interact.dip();
    else if (inp.jump && !p.airborne && p.stun <= 0) {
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
      }) && me.speed > this.event.cruise * 0.7;
      this.updateEffort(me, inp, dt);
      const to = me.back ? Math.PI : 0;
      me.turn += clamp(to - me.turn, -5.5 * dt, 5.5 * dt);
      const steer = inp.steer * Math.cos(me.turn) * (0.9 + Math.min(me.speed, 9) * 0.34); // quay lưng lại thì tay phải nằm bên trái đường
      me.vd = damp(me.vd, me.airborne ? steer * 0.6 : steer, 9, dt);
    }
    this.interact.step(dt, this.state === 'race');
    const before = me.progress;
    this.advance(me, dt);
    if (this.tour.on) this.tour.step(dt, before);
    if (!me.finished) this.pickUp(me);
    for (const r of this.racers) if (r !== me) this.stepRival(r, dt);
    this.separate(dt);
    if (this.way) {
      this.field.step(dt, me);
      this.field.separate(this.racers, dt);
      this.lookAround(dt);
    }
    for (const r of this.racers) this.placeOnTrack(r);
    if (this.way?.legs && !me.finished && this.way.leg(Math.max(0, me.progress)) !== this.way.now) this.startHop();

    this.order = this.ranking();
    this.commentary(dt);
    if (this.state === 'finish' && (this.endT -= dt) <= 0 && !this.shown) this.showRaceResults();
  }

  /** Được chạy sát mép làn tới đâu. */
  get rim() { return this.way ? RAIL : 0.35; }

  advance(r, dt) {
    const before = r.progress;
    r.d = clamp(r.d + r.vd * dt, INNER + this.rim, OUTER - this.rim);
    r.progress += Math.cos(r.turn) * r.speed * dt * (this.way ? this.way.pace(r.progress, r.d) : this.onChute(r) ? 1 : paceScale(this.s0 + r.progress, r.d));
    if (r.isPlayer) r.progress = Math.max(r.progress, -26); // sau vạch xuất phát là hết đường
    const h = r.finished ? null : this.course.crossed(before, r.progress, r.d);
    if (h && r.y < CLEAR_H && !(this.way && !r.isPlayer && Math.abs(r.progress - this.player.progress) > 60)) {
      this.course.knock(h);
      r.speed *= r.isPlayer ? feel(this.store.me).sure : 0.35;
      r.stun = 0.7;
      r.boost = 0;
      if (r.isPlayer) {
        this.shake = 0.16;
        this.sound.hit();
        this.hud.toast(`${this.way ? 'Vấp cọc tiêu' : 'Vấp rào'}! Nhấn Space để nhảy qua`, 'bad');
      }
    }
    const chest = r.progress + (r.isPlayer ? this.interact.lunge : 0); // tính giờ theo thân người, không theo bàn chân
    if (!r.finished && chest >= this.distance && !this.event.solo) {
      r.finished = true;
      // nội suy đúng khoảnh khắc chạm vạch
      r.time = this.time - (dt * (chest - this.distance)) / Math.max(1e-6, chest - (r.chest ?? before));
      if (r.isPlayer) this.playerFinish();
    }
    r.chest = chest;
  }

  stepRival(r, dt) {
    r.stun = Math.max(0, r.stun - dt);
    if (this.time < r.react) return;
    const lv = this.level;
    const left = this.distance - r.progress;
    let target = r.base * (1 + 0.045 * Math.sin(this.time * 0.35 + r.wave));
    if (left < 70) target *= lv.kick;
    // dây chun rất nhẹ để cuộc đua không bị xé lẻ quá sớm
    target *= clamp(1 - (r.progress - this.player.progress) * 0.0014, this.event.long ? 0.9 : 0.95, this.event.long ? 1.08 : 1.04);
    r.sprint = target > this.event.cruise * 1.19;
    if (r.finished) {
      target = 0;
      r.sprint = false;
    }
    if (r.stun > 0) target = Math.min(2.6, target);
    r.speed = damp(r.speed, target, r.stun > 0 ? 4 : r.finished ? 0.6 : 1.4, dt);

    // tránh người chạy chậm phía trước, xong thì về làn quen
    r.avoid -= dt;
    if (r.avoid <= 0) {
      r.goalD = r.progress > 25 ? r.homeD : laneD(r.lane);
      const block = this.racers.find((o) => o !== r && o.progress - r.progress > 0.2 && o.progress - r.progress < 4.2 && Math.abs(o.d - r.d) < 0.85 && o.speed < target + 0.15)
        ?? (this.way && this.field.near.find((o) => o.p - r.progress > 0.2 && o.p - r.progress < 5 && Math.abs(o.d - r.d) < 0.8));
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
        a.d = clamp(a.d - push, INNER + this.rim, OUTER - this.rim);
        b.d = clamp(b.d + push, INNER + this.rim, OUTER - this.rim);
      }
  }

  /** Hạng của người chơi trong cả đoàn, tính theo vị trí trên đường. */
  get rank() {
    return this.order.indexOf(this.player) + 1 + (this.way ? this.field.ahead(this.player) : 0);
  }

  get total() {
    return this.racers.length + (this.way ? this.field.runners.length : 0);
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
    const rank = this.rank;
    const passed = !this.way || PLACES.some((n) => rank <= n && this.lastRank > n);
    this.rankT -= dt;
    if (!me.finished && !this.event.solo && this.time > 5 && this.lastRank && rank < this.lastRank && this.rankT <= 0 && passed) {
      this.hud.toast(rank === 1 ? 'Bạn đang dẫn đầu!' : `Vượt lên hạng ${rank}`, 'good', 1.2);
      this.rankT = 4;
      this.excite = Math.min(1, this.excite + 0.3);
    }
    if (this.rankT <= 0 || !this.lastRank) this.lastRank = rank;
    const left = this.distance - me.progress;
    const { split, scale, km: total } = this.event;
    if (split && !me.finished) {
      const n = Math.floor((me.progress * scale) / 1000 / split);
      if (n > this.split && n * split < total) {
        this.split = n;
        this.hud.toast(`Km ${n * split}: ${this.raceTime(this.time)}`, '', 2);
        this.sound.beep(true);
      }
    }
    if (!this.way && this.distance > 400 && !this.warned && left < 400) {
      this.warned = 1;
      this.hud.toast('Vòng cuối!', 'good', 2);
      this.sound.beep(true);
    }
    if (this.distance > 100 && this.warned < 2 && left < 100 && !this.event.solo) {
      this.warned = 2;
      this.hud.toast(this.event.long ? 'Thấy đích rồi, bung hết sức!' : '100 m cuối, bung hết sức!', 'good', 2);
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
    const rank = this.way ? this.chipRank() : this.rank;
    me.mode = rank <= 3 ? 'win' : 'rest';
    me.tired = false;
    this.input.auto = false;
    this.orbit.yaw = 0;
    const dipped = this.interact.lunge > 0.1 ? 'Đánh ngực đúng lúc! ' : '';
    this.hud.toast(dipped + (rank === 1 ? 'Về nhất!' : `Về đích hạng ${rank}`), 'good', 3);
    this.sound.fanfare(rank <= 3);
    this.sound.cheer();
    if (rank <= 3) this.fx.confetti(me.x + 6, 5.5, me.z);
  }

  /** Thứ hạng theo giờ chip: ai cũng tính giờ từ lúc chính mình qua vạch xuất phát. */
  chipRank() {
    const { time } = this.player;
    return 1 + this.racers.filter((r) => r !== this.player && r.finished && r.time < time).length + this.field.times().filter((x) => x.t < time).length;
  }

  showRaceResults() {
    this.shown = true;
    this.hud.show('hud', false);
    const me = this.player;
    // ai chưa về tới thì ước lượng theo tốc độ nền
    const rows = this.racers.map((r) => ({
      r, t: r.finished ? r.time : this.time + Math.max(0.1, this.distance - r.progress) / Math.max(this.event.tired, r.base ?? 0),
    }));
    if (this.way) for (const { t } of this.field.times()) rows.push({ r: { name: 'Người chạy phong trào' }, t });
    rows.sort((a, b) => a.t - b.t);
    const rank = rows.findIndex((x) => x.r === me) + 1;
    const key = `${this.store.mode}-${this.store.level}`;
    const old = this.store.best[key];
    const mine = me.time * this.event.scale;
    const isRecord = !old || mine < old;
    if (isRecord) this.store.best[key] = mine;
    const { long, km, goal } = this.event;
    const pace = long ? ` (${fmtTime(mine / km, true)}/km)` : '';
    const off = long ? Math.round(mine / km - goal) : 0;
    const late = this.plan ? Math.round(mine - this.plan.total) : 0;
    const burnt = long ? `${this.plan ? (Math.abs(late) < 5 ? 'Đúng kế hoạch' : `${late < 0 ? 'Sớm' : 'Trễ'} hơn kế hoạch ${fmtTime(Math.abs(late), true)}`) : off ? `${off < 0 ? 'Nhanh' : 'Chậm'} hơn pace mục tiêu ${Math.abs(off)} giây mỗi km` : 'Đúng pace mục tiêu'}, đốt khoảng ${kcal(this.store.me, km * 1000)} kcal.\n` : '';
    // chạy đúng cự ly đang nhắm tới thì chấm luôn mục tiêu sub
    const { goal: aim, pace: want } = this.store.me;
    const sub = long && Math.abs(GOALS[aim].km - km) < 0.01 ? subOf(aim, want) : 0;
    const miss = mine - sub * 60;
    const verdict = !sub ? '' : miss < 0 ? `Đạt sub ${subText(sub)}, dư ${fmtTime(-miss, true)}!\n` : `Lỡ sub ${subText(sub)} mất ${fmtTime(miss, true)}.\n`;
    this.store.coins += me.coins;
    this.store.save();
    // đoàn mấy trăm người thì chỉ liệt kê tốp đầu và quanh mình
    const list = rows.map((x, i) => ({ pos: i + 1, name: x.r.name, value: this.raceTime(x.t), me: x.r === me })).filter((x) => rows.length < 20 || x.pos <= (rank > 8 ? 4 : 8) || Math.abs(x.pos - rank) < 2);
    this.hud.results({
      title: rank === 1 ? 'Về nhất!' : `Hạng ${rank}${this.way ? `/${rows.length}` : ''}`,
      sub: `${this.event.label} trong ${fmtTime(mine, long)}${pace}, kiếm được ${me.coins} xu.\n${verdict}${burnt}${
        isRecord ? (old ? `Kỷ lục mới, nhanh hơn ${(old - mine).toFixed(long ? 0 : 1)} giây!` : 'Đã lưu làm kỷ lục đầu tiên.') : `Kỷ lục của bạn: ${fmtTime(old, long)}.`}${this.way ? '\nXếp hạng theo giờ chip, tính từ lúc mỗi người qua vạch xuất phát.' : ''}`,
      rows: list,
    });
    this.input.active = false;
  }

  // ---------- chạy tự do ----------

  stepFree(dt, inp) {
    const p = this.player;
    const f = this.free;
    this.updateEffort(p, inp, dt);
    this.interact.step(dt, false);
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
    const p = this.way ? this.way.at(r.progress, r.d, this.tmp) : (this.event.straight ? sampleStraight : sample)(this.s0 + r.progress, r.d, this.tmp);
    r.x = p.x;
    r.z = p.z;
    r.trackYaw = p.yaw;
    r.head = p.yaw - r.turn;
    r.yaw = r.head - Math.atan2(r.vd, Math.max(r.speed, 3)) * (Math.cos(r.turn) < 0 ? -1 : 1);
  }

  animate(r, dt) {
    const root = r.runner.root;
    root.position.set(r.x, r.y, r.z);
    const pr = this.way ? { d: r.d } : project(r.x, r.z, this.tmp);
    // nghiêng vào phía trong khúc cua; chạy ngược chiều thì phía trong nằm bên kia
    const way = this.way ? 1 : Math.cos(angleDiff(sample(pr.s, pr.d, {}).yaw, r.yaw));
    const lean = this.way ? clamp((r.speed * r.speed * this.way.bend(r.progress) * Math.cos(r.turn)) / 11, -0.16, 0.16) : isCurve(pr.s) && pr.d > INNER - 1 && !this.onChute(r) ? way * Math.min(0.16, (r.speed * r.speed) / (R * 11)) : 0;
    r.lean = damp(r.lean ?? 0, lean, 4, dt);
    root.rotation.order = 'YXZ';
    root.rotation.y = r.yaw;
    root.rotation.z = -r.lean;
    if (r.mode === 'set' && r.speed > 0.05 && this.state !== 'countdown') r.mode = 'run'; // ai phản xạ xong mới rời vạch
    const stepped = r.runner.update(dt, {
      speed: r.speed, airborne: r.airborne, air: r.airborne ? clamp((JUMP_V - r.vy) / (2 * JUMP_V), 0, 1) : 0,
      left: r.airborne ? (r.vy + Math.sqrt(r.vy * r.vy + 2 * GRAVITY * r.y)) / GRAVITY : 0, stun: r.stun > 0, sprint: r.sprint, tired: r.tired, mode: r.mode,
      gesture: r.isPlayer ? this.interact.gesture : null,
      drive: this.state === 'race' && !r.finished && !this.event.long ? clamp(1 - (r.progress + 0.7) / 30, 0, 1) : 0,
    });
    if (stepped && r.isPlayer && this.state !== 'menu') {
      this.sound.step(r.speed);
      const grass = pr.d < INNER;
      if (r.speed > 6) this.fx.puff(r.x, r.z, r.boost > 0 ? 4 : 2, this.way ? '#b9b4aa' : grass ? '#a9d182' : '#e3a58c');
    }
  }

  updateCamera(dt) {
    const p = this.player;
    const cam = this.camera;
    const yaw = this.state === 'free' ? p.yaw : p.head;
    const pos = new THREE.Vector3();
    const look = new THREE.Vector3();
    let fov = 58;
    let kPos = 14;
    const at = (v, a, fwd, side, h) => v.set(p.x + Math.sin(a) * fwd - Math.cos(a) * side, h, p.z + Math.cos(a) * fwd + Math.sin(a) * side);
    const tall = cam.aspect < 0.9;
    let firstPerson = false;

    if (this.camSnap) this.camYaw = yaw;
    this.camYaw += angleDiff(yaw, this.camYaw) * (1 - Math.exp(-(7 + this.tour.v * 0.3) * dt)); // tua nhanh thì camera bẻ lái nhanh theo

    const H = p.runner.height;
    const view = VIEWS[this.studio?.view];
    const room = tall ? 0.42 : 1; // điện thoại dựng đứng thì bảng chỉnh che phần dưới
    if (view) {
      fov = 30;
      const far = (view.span * this.studio.zoom) / room / (2 * Math.tan((fov * Math.PI) / 360));
      at(pos, yaw + this.studio.yaw, far, 0, H * view.at + far * 0.05);
      at(look, yaw, 0, 0, H * view.at);
      const item = view.on && p.runner.root.getObjectByName(view.on);
      if (item) { // nhìn thẳng vào món đồ chứ không phải giữa người
        pos.sub(look);
        item.getWorldPosition(look);
        pos.add(look);
      }
    } else if (this.state === 'menu') {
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
    if (view) cam.setViewOffset(innerWidth, innerHeight, tall ? 0 : -Math.min(460, innerWidth * 0.5) / 2, tall ? innerHeight * 0.29 : 0, innerWidth, innerHeight);
    else if (this.state === 'menu' && !tall) cam.setViewOffset(innerWidth, innerHeight, -innerWidth * 0.19, 0, innerWidth, innerHeight);
    else if (this.tour.on) cam.setViewOffset(innerWidth, innerHeight, 0, this.tour.tall * 0.42, innerWidth, innerHeight);
    else if (cam.view?.enabled) cam.clearViewOffset();
    cam.updateProjectionMatrix();
    p.runner.setFirstPerson(firstPerson);
  }

  /** Chỗ đang đứng theo kế hoạch: giờ, đã chạy bao lâu, pace, trời. */
  get now() {
    const s = clamp(this.player.progress * this.event.scale, 0, this.event.km * 1000);
    const { hour, plan } = this;
    return { hour, spent: plan.timeAt(s), pace: plan.paceAt(s), sky: plan.sky(hour) };
  }

  /** Đổi mục tiêu, thời tiết hay chiến thuật lúc đang xem đường: tính lại ngay tại chỗ. */
  replan() {
    if (!this.way || !this.event.solo) return;
    const { me, prep } = this.store;
    this.plan = makePlan(me, prep);
    Object.assign(this.event, tuned(RACES[this.store.mode], { ...me, pace: this.plan.mean }));
    this.tour.paint();
    this.relight();
  }

  /** Xem đường: đổi qua lại giữa trời đúng giờ chạy và trời sáng cho dễ nhìn. */
  setSky(sky) {
    if (this.loading) return;
    this.store.sky = sky;
    this.store.save();
    if (this.way) this.city.lamps.show(sky === 'gio');
    this.relight();
    if (this.way) this.ready(sky === 'gio' ? 'Đang chuyển sang trời đúng giờ chạy…' : 'Đang chuyển sang ban ngày…');
  }

  /** Quảng cáo có link ở điểm x, y trên màn hình. */
  adAt(x, y) {
    if (!this.way || this.loading) return null;
    POINT.set((x / innerWidth) * 2 - 1, 1 - (y / innerHeight) * 2);
    RAY.setFromCamera(POINT, this.camera);
    return this.city.adAt(RAY);
  }

  updateHud(dt) {
    this.hud.tick(dt);
    this.sound.crowd(this.excite);
    this.screenT -= dt;
    const race = this.state === 'countdown' || this.state === 'race' || this.state === 'finish';
    const order = race ? (this.order = this.ranking()) : this.racers;
    if (this.state !== 'menu') {
      this.player.auto = this.input.auto;
      this.wrist(dt);
      this.hud.update({ race, player: this.player, order, time: this.player.finished ? this.player.time : this.time, event: this.event, free: this.free, now: this.plan && this.now, burnt: kcal(this.store.me, this.free.dist),
        rank: race ? this.rank : 1, total: this.total, street: this.way ? this.city.street(this.way.here(this.player.progress)) : '' });
      this.hud.actions(this.tour.v > 20 ? null : this.interact.view());
      this.tour.draw();
      const { player: me } = this;
      this.hud.wrong(this.state === 'race' && me.back && !me.finished ? (this.event.solo ? 'Đang đi ngược cung đường' : 'Đang chạy ngược chiều!') : '');
      if (this.way) this.hud.drawCity(this.city, this.racers, this.player, this.field.near);
      else this.hud.drawMap(this.racers, this.player, this.state === 'free' ? this.ball : null);
    }
    if (this.screenT <= 0 && !this.way) {
      this.screenT = 0.25;
      if (race) {
        drawScreen(this.stadium.screen, {
          heading: this.event.label.toUpperCase(), clock: this.raceTime(this.time),
          lines: order.map((r, i) => [`${i + 1}. ${r.name}`, r.finished ? this.raceTime(r.time) : `${(r.speed * 3.6).toFixed(0)} km/h`, r.color]),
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
        // bảng chỉ đủ năm dòng: ưu tiên cự ly đã có kỷ lục
        const all = Object.keys(RACES).filter((k) => !RACES[k].city);
        const rows = [...all].sort((x, y) => Number.isFinite(rec(y)) - Number.isFinite(rec(x))).slice(0, 5).sort((x, y) => all.indexOf(x) - all.indexOf(y));
        drawScreen(this.stadium.screen, {
          heading: 'KỶ LỤC CỦA BẠN', clock: '',
          lines: rows.map((d, i) => [RACES[d].label, Number.isFinite(rec(d)) ? fmtTime(rec(d), RACES[d].long) : 'chưa có', ['#d9f53b', '#57c3f0', '#e2593c', '#f2b632', '#8f5fd6'][i]]),
        });
      }
    }
  }

  /** Đồng hồ đeo tay: mặt đồng hồ trên tay nhân vật và bảng số liệu ở góc màn hình. */
  wrist(dt) {
    const { me } = this.store;
    const { player: p, event } = this;
    if (me.watch === 'khong') return this.hud.watch(null);
    if (this.state === 'countdown') Object.assign(this, { paceV: 0, pulse: heart(me, 0.15), wristT: 0 });
    this.paceV = damp(this.paceV ?? 0, p.speed, 1.6, dt);
    this.pulse = damp(this.pulse ?? 90, heart(me, p.speed / event.cruise + (100 - p.stamina) * 0.0022), 0.22, dt);
    if ((this.wristT = (this.wristT ?? 0) - dt) > 0) return;
    this.wristT = 0.5;
    const now = this.paceV > 0.8 ? fmtTime(1000 / this.paceV, true) : '--:--';
    p.runner.gear.pace(now);
    if (!event.long || event.solo) return this.hud.watch(null);
    const time = p.finished ? p.time : this.time;
    const mean = p.progress > 25 ? (time / p.progress) * 1000 : 0; // giây mỗi km
    const total = mean * event.km;
    if (this.plan) {
      const s = clamp(p.progress * event.scale, 0, event.km * 1000);
      const gap = time * event.scale - this.plan.timeAt(s); // trễ bao nhiêu giây so với kế hoạch
      return this.hud.watch({
        now, pulse: Math.round(this.pulse), mean: mean ? fmtTime(mean, true) : '--:--', goal: fmtTime(this.plan.paceAt(s), true),
        gap: s > 400 ? gap : null, finish: fmtTime(this.plan.total + gap, true), hour: this.hour,
      });
    }
    this.hud.watch({
      now, pulse: Math.round(this.pulse), mean: mean ? fmtTime(mean, true) : '--:--', goal: fmtTime(event.goal, true),
      off: mean ? Math.round(mean - event.goal) : null, finish: mean ? fmtTime(total, true) : '--:--', hour: null,
    });
  }

  // ---------- lệnh từ giao diện ----------

  setPaused(on) {
    if (this.loading || on === this.paused || !['race', 'free', 'countdown'].includes(this.state)) return;
    this.paused = on;
    this.input.release();
    this.input.active = !on;
    this.hud.show('pause', on);
    this.sound.suspend(on);
    if (on) document.querySelector('#pause .go').focus();
    else document.activeElement?.blur();
  }

  /** Mở, đóng bản đồ lớn. Đang mở thì cuộc chạy đứng yên. */
  setMap(on) {
    if (on === this.atlas.on || (on && (!this.way || this.hop || this.paused || !['race', 'countdown'].includes(this.state)))) return;
    this.paused = on;
    this.input.release();
    this.input.active = !on;
    this.sound.suspend(on);
    if (on) this.atlas.open();
    else {
      this.atlas.close();
      document.activeElement?.blur();
    }
  }

  nextCamera() {
    this.camMode = (this.camMode + 1) % CAMERAS.length;
    this.orbit = { yaw: 0, zoom: 1 };
    this.hud.toast(CAMERAS[this.camMode], '', 1);
  }

  /** Phím hoặc nút tương tác: 'breath', 'grab', 'gel', 'wave', 'jump', 'J', 'K', 'L'. */
  act(what) {
    if (this.paused) return;
    if (what === 'jump') this.input.press('jump');
    else this.interact.act(what);
    this.input.held.delete('jump');
  }

  toggleAuto() {
    this.input.auto = !this.input.auto;
  }

  drag(dx) {
    if (this.studio) this.studio.yaw -= dx * 0.009;
    if (this.state === 'race' || this.state === 'free') this.orbit.yaw = clamp(this.orbit.yaw - dx * 0.005, -Math.PI, Math.PI);
  }

  zoom(dir) {
    if (this.studio) this.studio.zoom = clamp(this.studio.zoom * (dir > 0 ? 1.1 : 0.9), 0.55, 1.6);
    this.orbit.zoom = clamp(this.orbit.zoom * (dir > 0 ? 1.1 : 0.9), 0.6, 2);
  }
}
