import { km } from './races.js';
import { clockText } from './times.js';
import { fmtTime } from './hud.js';
import { skyText } from './plan.js';
import { strip } from './timeline.js';

// Xem trước đường: thanh kéo cả cung đường kèm pace và giờ tới theo kế hoạch, lướt tới từng địa danh, mở ảnh chụp thật của chỗ đang đứng.

const $ = (id) => document.getElementById(id);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const FAST = 120; // m/s, nhanh hơn thế này thì khỏi dựng bàn nước, biển km cho đỡ giật
const NEAR = 150; // mét, coi như đang ở địa danh đó

// gốc toạ độ của bản đồ, khớp với tools/build_bacninh.py
const LAT0 = 21.182;
const LON0 = 106.066;
const KX = 111320 * Math.cos((LAT0 * Math.PI) / 180);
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
    const bar = $('tourBar');
    const rail = $('tourRail');
    bar.addEventListener('input', () => { this.goal = null; this.drag = +bar.value; this.held = true; this.tip(+bar.value); });
    for (const t of ['change', 'pointerup', 'pointercancel']) bar.addEventListener(t, () => { this.held = false; bar.blur(); });
    rail.addEventListener('pointermove', (e) => this.tip(this.at(e)));
    rail.addEventListener('pointerleave', () => { if (!this.held) $('tourTip').hidden = true; });
    rail.addEventListener('wheel', (e) => { this.nudge(e.deltaY > 0 || e.deltaX > 0 ? 25 : -25); this.tip(this.drag); }, { passive: true });
    $('tourMarks').addEventListener('click', (e) => {
      const b = e.target.closest('button');
      if (b) { this.glide(+b.dataset.s); b.blur(); }
    });
    $('tourPlay').onclick = (e) => { game.input.auto = !game.input.auto; e.currentTarget.blur(); };
    $('tourRate').addEventListener('click', (e) => {
      const b = e.target.closest('button');
      if (!b) return;
      this.rate = +b.dataset.x;
      this.goal = this.drag = null;
      game.input.auto = true;
      b.blur();
    });
    $('tourTurn').onclick = (e) => { game.turnBack(); e.currentTarget.blur(); };
    $('tourSky').onclick = (e) => { game.setSky(game.store.sky === 'gio' ? 'ngay' : 'gio'); e.currentTarget.blur(); };
    $('tourReal').addEventListener('click', () => { $('tourReal').href = this.real(); });
  }

  open(event, city) {
    Object.assign(this, { on: true, city, event, end: event.distance - 1, rate: 1, drag: null, goal: null, held: false, v: 0, stale: false });
    const bar = $('tourBar');
    bar.max = String(Math.floor(this.end));
    const put = this.put;
    $('tourMarks').innerHTML = city.passes.map((p) => `<button type="button" tabindex="-1" ${put(p.s)} data-s="${p.s}" aria-label="Tới ${p.name}, km ${km(p.s / 1000)}"></button>`).join('');
    $('tour').hidden = false;
    for (const b of $('tourRate').children) if (b.dataset.x > 1) b.title = `Cả cung đường mất khoảng ${Math.round(event.distance / event.cruise / b.dataset.x / 60)} phút`;
    this.shown = {};
    this.paint();
  }

  put = (s) => `style="--f:${(s / this.end).toFixed(5)}"`;

  /** Phần đi theo kế hoạch: màu trời, đường pace, giờ tới từng mốc 5 km, chỗ ăn gel. */
  paint() {
    const { event, end, put } = this;
    const { plan } = this.game;
    $('tourPlan').innerHTML = strip(plan, end, 46, 'tourSkyFill', 17) + plan.splits.map((x) => `<b ${put(((x.a + x.b) / 2) * 1000)}>${fmtTime(Math.round(x.pace), true)}</b>`).join('');
    const mark = (s, t) => `<b ${put(s)}>${t}<small>${clockText(plan.hourAt(s))}</small></b>`;
    $('tourTicks').innerHTML = [
      ...Array.from({ length: 9 }, (_, i) => mark(i * 5000, i * 5)), mark(end, '42,2'),
      ...event.stations.map((k) => `<i ${put(k * 1000)}></i>`), ...event.cots.map(([k]) => `<i class="cot" ${put(k * 1000)}></i>`),
      ...plan.gels.map((k) => `<i class="gel" ${put(k * 1000)}></i>`),
    ].join('');
    this.size();
  }

  /** Bảng bên dưới cao bao nhiêu, để camera nhấc cảnh lên cho khỏi bị che. */
  size() { this.tall = $('tour').offsetHeight; }

  /** Thôi lướt, thôi kéo: người chạy tự đi tiếp. */
  halt() { this.goal = this.drag = null; }

  close() {
    this.on = false;
    this.v = 0;
    $('tour').hidden = true;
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

  /** Nhãn chỗ con trỏ đang chỉ trên thanh. */
  tip(s) {
    if (!this.on) return;
    const el = $('tourTip');
    const reach = (this.end / $('tourBar').clientWidth) * 7;
    const { stations, cots } = this.event;
    const { plan } = this.game;
    const cot = cots.find(([k]) => Math.abs(k * 1000 - s) < reach);
    const what = [this.near(s, Math.max(reach, NEAR))?.name, cot && `Chốt cắt giờ ${cot[1]}`, stations.some((k) => Math.abs(k * 1000 - s) < reach) && 'Trạm nước, hoa quả', plan.gels.some((k) => Math.abs(k * 1000 - s) < reach) && 'Ăn gel'].filter(Boolean);
    el.innerHTML = '<b></b><em></em><span></span>';
    el.children[1].textContent = `Tới lúc ${clockText(plan.hourAt(s))}, đã chạy ${fmtTime(plan.timeAt(s), true)} · pace ${fmtTime(Math.round(plan.paceAt(s)), true)} · ${skyText(plan.skyAt(s))}`;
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
  glide(s) {
    const from = this.game.player.progress;
    const to = clamp(s - 45, 0, this.end);
    this.drag = null;
    this.goal = { from, to, k: 0, T: clamp(Math.abs(to - from) / 130, 1.2, 9) };
  }

  next(dir = 1) {
    if (!this.on) return;
    const s = (this.goal?.to ?? this.game.player.progress) + 45;
    const l = this.city.passes;
    const p = dir > 0 ? l.find((q) => q.s > s + 12) ?? l[0] : l.findLast((q) => q.s < s - 70) ?? l.at(-1);
    this.glide(p.s);
  }

  /** Gọi sau khi người chạy đã tiến một bước; before là chỗ đứng trước bước đó. */
  step(dt, before) {
    const { game } = this;
    const me = game.player;
    if (this.goal) {
      const g = this.goal;
      g.k = Math.min(1, g.k + dt / g.T);
      me.progress = g.from + (g.to - g.from) * g.k * g.k * (3 - 2 * g.k);
      if (g.k >= 1) this.goal = null;
    } else if (this.drag !== null) {
      const gap = this.drag - before;
      me.progress = Math.abs(gap) > 900 ? this.drag : before + gap * (1 - Math.exp(-16 * dt));
      if (Math.abs(gap) < 0.5 && !this.held) this.drag = null;
    } else if (this.idle()) { // bấm Dừng thì đứng hẳn, khỏi trôi theo đà
      me.speed *= Math.exp(-9 * dt);
      me.progress = before + (me.progress - before) * Math.exp(-9 * dt);
    } else if (this.rate > 1) me.progress += (me.progress - before) * (this.rate - 1);
    me.progress = clamp(me.progress, 0, this.end);
    if (me.progress >= this.end && game.input.auto && this.drag === null && !this.goal) {
      game.input.auto = false;
      game.hud.toast('Hết cung đường 42 km. Kéo thanh về đầu để xem lại', 'good', 3);
    }
    if (me.progress <= 0 && me.back && game.input.auto) {
      game.input.auto = false;
      game.hud.toast('Về tới vạch xuất phát. Bấm Quay đầu để chạy xuôi', 'good', 3);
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

  /** Trang ảnh mặt phố của Google ở đúng chỗ và đúng hướng đang nhìn. */
  real() {
    const { player: p, camYaw, orbit } = this.game;
    const a = camYaw + orbit.yaw;
    const heading = Math.round(((Math.atan2(Math.sin(a), -Math.cos(a)) * 180) / Math.PI + 360) % 360);
    const c = this.city.road.at(p.progress, undefined, {});
    return `https://www.google.com/maps/@?api=1&map_action=pano&viewpoint=${(LAT0 - c.z / KY).toFixed(6)},${(LON0 + c.x / KX).toFixed(6)}&heading=${heading}&pitch=0&fov=90`;
  }

  draw() {
    if (!this.on) return;
    const { player, input } = this.game;
    const s = player.progress;
    const set = (k, v, f) => { if (this.shown[k] !== v) { this.shown[k] = v; f(v); } };
    if (!this.held) set('bar', String(Math.round(s)), (v) => { $('tourBar').value = v; });
    set('fill', (s / this.end).toFixed(4), (v) => $('tourRail').style.setProperty('--p', v));
    set('play', input.auto ? 'Dừng' : 'Chạy', (v) => { $('tourPlay').textContent = v; });
    set('rate', this.rate, (v) => $('tourRate').querySelectorAll('button').forEach((b) => b.setAttribute('aria-pressed', String(+b.dataset.x === v))));
    set('sky', this.game.store.sky, (v) => { $('tourSky').textContent = v === 'gio' ? 'Xem lúc sáng' : 'Trời đúng giờ'; });
    const at = this.near(s + 20, NEAR)?.name;
    set('at', at ?? this.after(s), (v) => { $('tourAt').textContent = v; });
  }

  /** Địa danh sắp tới và còn bao xa. */
  after(s) {
    const p = this.city.passes.find((q) => q.s > s);
    return p ? `${p.name} còn ${p.s - s > 950 ? `${km((p.s - s) / 1000)} km` : `${Math.ceil((p.s - s) / 50) * 50} m`}` : 'Sắp về đích';
  }
}
