import { BufferAttribute, BufferGeometry, DoubleSide, DynamicDrawUsage, Mesh, MeshBasicMaterial, Vector3 } from 'three';
import { km } from './races.js';
import { MID } from './road.js';
import { START_HOUR, clockText } from './times.js';
import { fmtTime } from './hud.js';
import { canvas } from './kit.js';
import { turnGuideAt } from './navigation.js';
import { skyText } from './plan.js';
import { strip } from './timeline.js';

// Xem trước đường: thanh kéo cả cung đường kèm pace và giờ tới theo kế hoạch, lướt tới từng địa danh, mở ảnh chụp thật của chỗ đang đứng.

const $ = (id) => document.getElementById(id);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const FAST = 120; // m/s, nhanh hơn thế này thì khỏi dựng bàn nước, biển km cho đỡ giật
const NEAR = 150; // mét, coi như đang ở địa danh đó
const GUIDE_STEP = 2;
const GUIDE_SAMPLES = 91;
const ARROW_SPACING = 12;
const LANDMARK_REACH = 80;
const PIN_HALF_WIDTH = 90; // Nửa max-width của nhãn trong CSS.
const PIN_HEIGHT = 30;
const pinPosition = new Vector3();

// gốc toạ độ của bản đồ, khớp với tools/build_bacninh.py
const LAT0 = 21.182;
const LON0 = 106.066;
const KY = 110700;

export class Tour {
  constructor(game) {
    this.game = game;
    this.on = false;
    this.v = 0;
    this.rate = 1;
    this.drag = null; // chỗ tay đang kéo tới
    this.goal = null; // đang lướt tới địa danh
    this.shown = {};
    this.pinObstacles = Array.from(document.querySelectorAll('#hud .tc, #hud .tr, #hudActions'));
    const layout = new ResizeObserver(() => { if (this.on) this.size(); });
    layout.observe($('tour'));
    for (const obstacle of this.pinObstacles) layout.observe(obstacle);
    const bar = $('tourBar');
    const rail = $('tourRail');
    bar.addEventListener('input', () => { this.goal = null; this.drag = +bar.value; this.held = true; this.tip(+bar.value); });
    for (const t of ['change', 'pointerup', 'pointercancel']) bar.addEventListener(t, () => { this.held = false; });
    rail.addEventListener('pointermove', (e) => this.tip(this.at(e)));
    rail.addEventListener('pointerleave', () => { if (!this.held) $('tourTip').hidden = true; });
    rail.addEventListener('wheel', (e) => { this.nudge(e.deltaY > 0 || e.deltaX > 0 ? 25 : -25); this.tip(this.drag); }, { passive: true });
    $('tourMarks').addEventListener('click', (e) => {
      const b = e.target.closest('button');
      if (b) { this.glide(+b.dataset.s); b.blur(); }
    });
    $('tourStops').onchange = (e) => {
      const select = e.currentTarget;
      if (select.value !== '') this.glide(Number(select.value));
      select.selectedIndex = 0;
    };
    $('tourPlay').onclick = () => this.setAuto(!game.input.auto);
    $('tourOverview').onclick = () => game.toggleOverview();
    $('tourLandmark').onclick = (e) => {
      const s = Number(e.currentTarget.dataset.s);
      const gap = Math.abs(s - game.player.progress);
      this.glide(s, Math.min(45, gap / 2));
    };
    $('tourRate').addEventListener('click', (e) => {
      const b = e.target.closest('button');
      if (!b) return;
      this.rate = +b.dataset.x;
      this.halt();
      this.setAuto(true);
      $('tourExtras').open = false;
      $('tourExtras').querySelector('summary').focus({ preventScroll: true });
    });
    $('tourSky').onclick = () => game.setSky(game.store.sky === 'gio' ? 'ngay' : 'gio');
    $('tourReal').addEventListener('click', () => { $('tourReal').href = this.real(); });
    $('tourHintDone').onclick = () => {
      game.store.tourHintSeen = true;
      game.store.save();
      $('tourHint').hidden = true;
      $('tourStops').focus({ preventScroll: true });
    };
  }

  open(event, city) {
    Object.assign(this, { on: true, city, event, end: event.distance, rate: 1, drag: null, goal: null, held: false, v: 0, stale: false, manual: false });
    const turns = (event.features ?? []).filter(([, kind]) => kind === 'turn')
      .map(([s, kind]) => ({ s, kind, name: 'Điểm quay đầu', ...city.road.at(s) }));
    this.overviewStops = [...city.passes, ...turns].sort((a, b) => a.s - b.s);
    const corners = city.corners().filter(({ s, turn }) =>
      Math.abs(turn) >= 0.85 && !turns.some((point) => Math.abs(point.s - s) < 35));
    this.overviewTurns = [...corners, ...turns].sort((a, b) => a.s - b.s);
    this.overviewSpan = null;
    $('tourLandmark').hidden = true;
    const bar = $('tourBar');
    bar.max = String(Math.floor(this.end));
    const put = this.put;
    $('tourMarks').innerHTML = city.passes.map((p) => `<button type="button" tabindex="-1" ${put(p.s)} data-s="${p.s}" aria-label="Tới ${p.name}, km ${km(p.s / 1000)}"></button>`).join('');
    $('tourStops').replaceChildren(new Option('Tới địa danh', ''), ...city.passes.map((p) => new Option(`Km ${km(p.s / 1000, 2)} · ${p.name}`, String(p.s))));
    $('tour').hidden = false;
    $('tourHint').hidden = !!this.game.store.tourHintSeen;
    $('tourExtras').open = false;
    $('tourPlanBtn').hidden = !event.followPlan;
    $('tourPlan').hidden = !event.followPlan;
    $('tourControl').hidden = !event.followPlan;
    for (const b of $('tourRate').children) if (b.dataset.x > 1) b.title = `Cả cung đường mất khoảng ${Math.round(event.distance / event.cruise / b.dataset.x / 60)} phút`;
    this.shown = {};
    this.paint();
  }

  put = (s) => `style="--f:${(s / this.end).toFixed(5)}"`;

  elapsedAt(s) {
    const { plan } = this.game;
    return plan.timeAt(clamp(s, 0, this.end));
  }

  hourAt(s) { return (this.event.startHour ?? START_HOUR) + this.elapsedAt(s) / 3600; }

  /** Phần đi theo kế hoạch: màu trời, đường pace, giờ tới từng mốc 5 km, chỗ ăn gel. */
  paint() {
    const { event, end, put } = this;
    const { plan } = this.game;
    if (event.followPlan) {
      $('tourPlan').innerHTML = strip({ ...plan, hourAt: (s) => this.hourAt(s) }, end, 46, 'tourSkyFill', 17) + plan.splits.map((x) => `<b ${put(((x.a + x.b) / 2) * 1000)}>${fmtTime(Math.round(x.pace), true)}</b>`).join('');
    }
    const mark = (s, t) => `<b ${put(s)}>${t}<small>${clockText(this.hourAt(s))}</small></b>`;
    const spacing = event.km <= 5 ? 1 : event.km <= 15 ? 3 : 5;
    const tickCount = Math.ceil(event.km / spacing);
    const ticks = $('tourTicks');
    ticks.classList.toggle('tight-end', (end - (tickCount - 1) * spacing * 1000) / end < 0.1);
    ticks.innerHTML = [
      ...Array.from({ length: tickCount }, (_, i) => mark(i * spacing * 1000, i * spacing)),
      mark(end, event.km % 1 ? km(event.km, 1) : event.km),
      ...event.stations.map((k) => `<i ${put(k * 1000)}></i>`), ...event.cots.map(([k]) => `<i class="cot" ${put(k * 1000)}></i>`),
      ...plan.gels.map((k) => `<i class="gel" ${put(k * 1000)}></i>`),
    ].join('');
    this.size();
  }

  /** Bảng bên dưới cao bao nhiêu, để camera nhấc cảnh lên cho khỏi bị che. */
  size() {
    this.tall = $('tour').offsetHeight;
    this.pinBounds = this.pinObstacles.map(el => el.getBoundingClientRect())
      .filter(rect => rect.width && rect.height);
    $('touch').style.setProperty('--tour-height', `${this.tall}px`);
  }

  /** Thôi lướt, thôi kéo: người chạy tự đi tiếp. */
  halt() { this.goal = this.drag = null; }

  get followsPlan() { return this.on && this.event.followPlan; }

  get following() { return this.followsPlan && this.game.input.auto; }

  setAuto(on) {
    this.game.input.auto = on;
    this.manual = false;
    if (on && this.followsPlan && this.game.player.progress >= this.end) this.drag = 0;
  }

  takeControl(input) {
    if (!this.followsPlan || !input.manual) return;
    this.halt();
    this.manual = true;
    this.rate = 1;
    this.game.input.auto = false;
    input.throttle = input.drive && !input.brake ? 1 : 0;
  }

  close() {
    $('tourOverviewPins').hidden = true;
    if (this.overviewGuide) this.overviewGuide.visible = false;
    this.on = false;
    this.manual = false;
    this.v = 0;
    $('tour').hidden = true;
    $('tourExtras').open = false;
    $('tourTip').hidden = true;
  }

  at(e) {
    const r = $('tourBar').getBoundingClientRect();
    return clamp((e.clientX - r.left - 9) / (r.width - 18), 0, 1) * this.end;
  }

  near(s, reach) {
    let best = null;
    for (const p of this.city.passes) if (Math.abs(p.s - s) < (best ? Math.abs(best.s - s) : reach)) best = p;
    return best;
  }

  turnNear(s, reach) {
    return this.event.features?.find(([at, label]) => label === 'turn' && Math.abs(at - s) < reach);
  }

  /** Nhãn chỗ con trỏ đang chỉ trên thanh. */
  tip(s) {
    if (!this.on) return;
    const el = $('tourTip');
    const reach = (this.end / $('tourBar').clientWidth) * 7;
    const { stations, cots } = this.event;
    const { plan } = this.game;
    const cot = cots.find(([k]) => Math.abs(k * 1000 - s) < reach);
    let aid = stations.find((k) => Math.abs(k * 1000 - s) < reach);
    let turn = this.turnNear(s, reach);
    if (aid !== undefined && turn && Math.abs(aid * 1000 - turn[0]) > 8) {
      if (Math.abs(aid * 1000 - s) <= Math.abs(turn[0] - s)) turn = undefined;
      else aid = undefined;
    }
    const facilities = this.event.services?.find(([at]) => Math.abs(at - s) < reach)?.[1];
    const station = aid === undefined ? null : [this.event.aid?.[aid], 'Trạm nước, hoa quả'].filter(Boolean).join(' · ');
    const what = [this.near(s, Math.max(reach, NEAR))?.name, cot && `Chốt cắt giờ ${cot[1]}`, station, facilities, turn && 'Quay đầu', plan.gels.some((k) => Math.abs(k * 1000 - s) < reach) && 'Ăn gel'].filter(Boolean);
    el.innerHTML = '<b></b><em></em><span></span>';
    const hour = this.hourAt(s);
    const pace = this.paceAt(s);
    el.children[1].textContent = `Tới lúc ${clockText(hour)}, đã chạy ${fmtTime(this.elapsedAt(s), true)} · pace ${fmtTime(Math.round(pace), true)} · ${skyText(plan.sky(hour))}`;
    el.firstChild.textContent = `Km ${km(s / 1000, 1)}, ${this.city.street(s)}`;
    el.lastChild.textContent = what.join(' · ');
    el.style.setProperty('--f', String(clamp(s / this.end, 0, 1)));
    el.hidden = false;
  }

  nudge(ds) {
    if (!this.on) return;
    this.goal = null;
    this.drag = clamp((this.drag ?? this.game.player.progress) + ds, 0, this.end);
  }

  /** Lướt dọc phố tới một chỗ, không nhảy cóc. */
  glide(s, lead = 45) {
    const from = this.game.player.progress;
    const to = clamp(s - lead * this.direction, 0, this.end);
    this.drag = null;
    this.goal = { from, to, k: 0, T: clamp(Math.abs(to - from) / 130, 1.2, 9) };
  }

  next(dir = 1) {
    if (!this.on) return;
    const s = (this.goal?.to ?? this.game.player.progress) + 45 * this.direction;
    const l = this.city.passes;
    const along = dir * this.direction;
    const margin = dir > 0 ? 12 : 70;
    const p = along > 0 ? l.find((q) => q.s > s + margin) ?? l[0] : l.findLast((q) => q.s < s - margin) ?? l.at(-1);
    if (p) this.glide(p.s);
  }

  /** Gọi sau khi người chạy đã tiến một bước; before là chỗ đứng trước bước đó. */
  step(dt, before) {
    const { game } = this;
    const me = game.player;
    if (this.following) {
      me.turn = 0;
      me.back = false;
      me.d += (MID - me.d) * Math.min(1, dt * 3);
      me.sprint = me.draft = false;
      me.boost = 0;
    }
    if (this.goal) {
      const g = this.goal;
      g.k = Math.min(1, g.k + dt / g.T);
      me.progress = g.from + (g.to - g.from) * g.k * g.k * (3 - 2 * g.k);
      if (g.k >= 1) this.goal = null;
    } else if (this.drag !== null) {
      const gap = this.drag - before;
      if (Math.abs(gap) > 900) {
        me.progress = this.drag;
        game.camSnap = true;
      } else me.progress = before + gap * (1 - Math.exp(-16 * dt));
      if (Math.abs(gap) < 0.5 && !this.held) this.drag = null;
    } else if (this.following) {
      const { plan } = game;
      me.progress = plan.distanceAt(plan.timeAt(before) + dt * this.rate);
      me.groundSpeed = me.speed = (me.progress - Math.max(0, before)) / (dt * this.rate || 1);
    } else if (this.idle()) { // bấm Dừng thì đứng hẳn, khỏi trôi theo đà
      me.speed *= Math.exp(-9 * dt);
      me.progress = before + (me.progress - before) * Math.exp(-9 * dt);
    } else if (this.rate > 1) me.progress += (me.progress - before) * (this.rate - 1);
    me.progress = clamp(me.progress, 0, this.end);
    if (me.progress >= this.end && !me.back && game.input.auto && this.drag === null && !this.goal) {
      game.input.auto = false;
      game.hud.toast(this.followsPlan ? 'Đã tới vạch đích theo kế hoạch' : 'Đã tới vạch đích', 'good', 3);
    }
    if (me.progress <= 0 && me.back && game.input.auto) {
      game.input.auto = false;
      game.hud.toast('Đã tới km 0. Xoay hướng rồi chạy tiếp', 'good', 3);
    }
    this.v = dt ? Math.abs(me.progress - before) / dt : 0;
    if (this.v > 60) this.stale = true;
    else if (this.stale) { // vừa dừng sau một quãng lướt nhanh
      this.stale = false;
      game.field.hop();
    }
  }

  idle() {
    const { input } = this.game;
    return !input.auto && !input.held.size && !input.stick.on && !input.touchSprint;
  }

  get rushing() { return this.on && this.v > FAST; }

  get direction() { return this.game.player.back ? -1 : 1; }

  paceAt(s) {
    const { plan } = this.game;
    return this.followsPlan ? plan.motionPaceAt(s) : plan.paceAt(s);
  }

  /** Trang ảnh mặt phố của Google ở đúng chỗ và đúng hướng đang nhìn. */
  real() {
    const { player: p, camYaw, orbit } = this.game;
    const a = camYaw + orbit.yaw;
    const heading = Math.round(((Math.atan2(Math.sin(a), -Math.cos(a)) * 180) / Math.PI + 360) % 360);
    const c = this.city.road.at(p.progress, undefined, {});
    const [lat, lon] = this.city.data.origin ?? [LAT0, LON0];
    const kx = 111320 * Math.cos((lat * Math.PI) / 180);
    return `https://www.google.com/maps/@?api=1&map_action=pano&viewpoint=${(lat - c.z / KY).toFixed(6)},${(lon + c.x / kx).toFixed(6)}&heading=${heading}&pitch=0&fov=90`;
  }

  draw() {
    if (!this.on) return;
    const { player, input } = this.game;
    const s = player.progress;
    const set = (k, v, f) => { if (this.shown[k] !== v) { this.shown[k] = v; f(v); } };
    const overview = this.game.overview;
    set('overview', overview, (v) => $('tourOverview').setAttribute('aria-pressed', String(v)));
    this.drawOverviewGuide(s, overview);
    this.drawOverviewPins(s, overview);
    const direction = this.direction;
    const closeAhead = (p) => (p.s - s) * direction > 10 && (p.dist ?? 0) <= LANDMARK_REACH;
    const next = overview && (direction > 0
      ? this.overviewStops.find(closeAhead)
      : this.overviewStops.findLast(closeAhead));
    const landmark = $('tourLandmark');
    set('nextStop', next?.s, (v) => {
      landmark.hidden = v === undefined;
      if (next) landmark.dataset.s = String(v);
    });
    if (next) {
      const distance = Math.round(Math.abs(next.s - s) / 10) * 10;
      const gap = distance < 1000 ? `${distance} m` : `${km(distance / 1000)} km`;
      set('landmark', `Tới ${next.name} · ${gap}`, (v) => { landmark.textContent = v; });
    }
    if (!this.held) set('bar', String(Math.round(s)), (v) => { $('tourBar').value = v; });
    set('fill', (s / this.end).toFixed(4), (v) => $('tourRail').style.setProperty('--p', v));
    const play = input.auto ? 'Tạm dừng' : this.manual ? 'Tự chạy lại' : 'Tiếp tục';
    set('play', play, (v) => { $('tourPlay').textContent = v; });
    const control = this.manual ? 'Điều khiển tay' : input.auto ? 'Theo pace kế hoạch' : 'Đang dừng';
    set('control', control, (v) => { $('tourControl').textContent = v; });
    set('rate', this.rate, (v) => $('tourRate').querySelectorAll('button').forEach((b) => b.setAttribute('aria-pressed', String(+b.dataset.x === v))));
    set('sky', this.game.store.sky, (v) => { $('tourSky').textContent = v === 'gio' ? 'Xem ban ngày' : 'Trời giờ chạy'; });
    const at = this.turnNear(s, 12) ? 'Quay đầu' : this.near(s + 20 * direction, NEAR)?.name;
    const turn = overview ? turnGuideAt(this.overviewTurns, s, direction, (p) => this.city.street(p)) : null;
    set('turnKind', turn?.kind ?? '', (v) => {
      if (v) $('tourAt').dataset.turn = v;
      else delete $('tourAt').dataset.turn;
    });
    set('at', turn?.text ?? at ?? this.after(s), (v) => { $('tourAt').textContent = v; });
  }

  /** Vẽ tim đoạn sắp chạy lên mặt đường, trong tầm nhìn của camera trên cao. */
  drawOverviewGuide(s, overview) {
    if (!overview) {
      if (this.overviewGuide) this.overviewGuide.visible = false;
      return;
    }
    if (!this.overviewGuide) {
      const geometry = new BufferGeometry();
      const position = new BufferAttribute(new Float32Array(GUIDE_SAMPLES * 2 * 3), 3);
      geometry.setAttribute('position', position.setUsage(DynamicDrawUsage));
      const uv = new BufferAttribute(new Float32Array(GUIDE_SAMPLES * 2 * 2), 2);
      geometry.setAttribute('uv', uv.setUsage(DynamicDrawUsage));
      const indices = [];
      for (let i = 0; i < (GUIDE_SAMPLES - 1) * 2; i += 2) {
        indices.push(i, i + 1, i + 2, i + 1, i + 3, i + 2);
      }
      geometry.setIndex(indices);
      const map = canvas(64, 128, (ctx, w, h) => {
        ctx.fillStyle = '#d9f53b';
        ctx.fillRect(0, 0, w, h);
        ctx.strokeStyle = '#25331e';
        ctx.lineWidth = 7;
        ctx.lineCap = ctx.lineJoin = 'round';
        ctx.beginPath();
        ctx.moveTo(12, 73);
        ctx.lineTo(32, 53);
        ctx.lineTo(52, 73);
        ctx.stroke();
      }, true);
      const material = new MeshBasicMaterial({ map, side: DoubleSide, transparent: true, opacity: 0.84, depthWrite: false });
      this.overviewGuide = new Mesh(geometry, material);
      this.overviewGuide.frustumCulled = false;
      this.game.scene.add(this.overviewGuide);
    }
    const mesh = this.overviewGuide;
    mesh.visible = true;
    const { road } = this.city;
    const direction = this.direction;
    const from = clamp(Math.round(s / GUIDE_STEP) * GUIDE_STEP, 0, road.length);
    if (this.overviewSpan?.from === from && this.overviewSpan.direction === direction) return;
    this.overviewSpan = { from, direction };
    const turn = direction > 0
      ? this.overviewStops.find((p) => p.kind === 'turn' && p.s > from)
      : this.overviewStops.findLast((p) => p.kind === 'turn' && p.s < from);
    const end = turn?.s ?? (direction > 0 ? road.length : 0);
    const reach = Math.abs(end - from);
    const count = Math.min(GUIDE_SAMPLES, Math.ceil(reach / GUIDE_STEP) + 1);
    const position = mesh.geometry.getAttribute('position');
    const uv = mesh.geometry.getAttribute('uv');
    const p = {};
    for (let i = 0; i < count; i++) {
      const at = from + direction * Math.min(reach, i * GUIDE_STEP);
      road.at(at, MID, p);
      const x = Math.cos(p.yaw) * 0.56;
      const z = Math.sin(p.yaw) * 0.56;
      position.setXYZ(i * 2, p.x - x, 0.09, p.z + z);
      position.setXYZ(i * 2 + 1, p.x + x, 0.09, p.z - z);
      const offset = (at * direction) / ARROW_SPACING;
      uv.setXY(i * 2, 0, offset);
      uv.setXY(i * 2 + 1, 1, offset);
    }
    position.needsUpdate = true;
    uv.needsUpdate = true;
    mesh.geometry.setDrawRange(0, (count - 1) * 6);
  }

  /** Ghim vào vị trí thật trên cảnh. Mỗi lượt chỉ để ba tên để khỏi che mặt đường. */
  drawOverviewPins(s, overview) {
    const pins = $('tourOverviewPins');
    if (!overview) {
      if (!pins.hidden) pins.hidden = true;
      return;
    }
    const width = innerWidth;
    const height = innerHeight;
    const top = height < 510 ? 36 : 82;
    const direction = this.direction;
    const { camera } = this.game;
    const placed = [];
    for (const mark of this.overviewStops) {
      const gap = (mark.s - s) * direction;
      if (gap < -22 || gap > 280) continue;
      pinPosition.set(mark.x, 4, mark.z).project(camera);
      if (pinPosition.z < -1 || pinPosition.z > 1) continue;
      const x = (pinPosition.x + 1) * width / 2;
      const y = (1 - pinPosition.y) * height / 2;
      if (x < 56 || x > width - 56 || y < top || y > height - this.tall - 16) continue;
      if (this.pinBounds.some(rect =>
        x + PIN_HALF_WIDTH > rect.left && x - PIN_HALF_WIDTH < rect.right &&
        y > rect.top && y - PIN_HEIGHT < rect.bottom)) continue;
      if (placed.some((p) => p.name === mark.name || (Math.abs(p.x - x) < 132 && Math.abs(p.y - y) < 30))) continue;
      placed.push({ x, y, name: mark.name });
      if (placed.length === pins.children.length) break;
    }
    pins.hidden = !placed.length;
    for (const [i, pin] of Array.from(pins.children).entries()) {
      const mark = placed[i];
      pin.hidden = !mark;
      if (!mark) continue;
      if (pin.textContent !== mark.name) pin.textContent = mark.name;
      pin.style.left = `${mark.x}px`;
      pin.style.top = `${mark.y}px`;
    }
  }

  /** Địa danh sắp tới và còn bao xa. */
  after(s) {
    const p = this.direction > 0 ? this.city.passes.find((q) => q.s > s) : this.city.passes.findLast((q) => q.s < s);
    if (!p) return this.direction > 0 ? 'Sắp về đích' : 'Sắp tới km 0';
    const left = Math.abs(p.s - s);
    return `${p.name} còn ${left > 950 ? `${km(left / 1000)} km` : `${Math.ceil(left / 50) * 50} m`}`;
  }
}
