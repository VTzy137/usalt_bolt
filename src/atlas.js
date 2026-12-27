import { MID, unpack } from './road.js';
import { km } from './races.js';

// Bản đồ lớn cả cung đường, mở từ bản đồ nhỏ ở góc: đang đứng ở đâu, đã chạy tới đâu, phía trước có gì.
// Mở ra thì cuộc chạy tạm dừng nên chỉ cần vẽ lại khi kéo, phóng to thu nhỏ.

const $ = (id) => document.getElementById(id);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const FONT = '"Barlow Condensed", "Arial Narrow", sans-serif';
const INK = '#14201d';
const PAPER = '#f7f3e8';
const MOST = 3; // điểm ảnh trên mỗi mét khi phóng to hết cỡ

export class Atlas {
  constructor(game) {
    this.game = game;
    this.on = false;
    this.hand = new Map(); // các ngón tay đang chạm
    const cv = $('atlasMap');
    this.cv = cv;
    $('mapBtn').onclick = () => game.setMap(true);
    $('atlasClose').onclick = () => game.setMap(false);
    $('atlasIn').onclick = () => this.zoom(1.6);
    $('atlasOut').onclick = () => this.zoom(1 / 1.6);
    $('atlasMe').onclick = () => this.focus();
    $('atlasAll').onclick = () => this.fit();
    $('atlasLake').onclick = () => this.fit(this.worldBox);
    $('atlasPick').addEventListener('click', (e) => {
      const b = e.target.closest('button');
      if (!b) return;
      game.setMap(false);
      game.tour.glide(+b.dataset.s, 0);
    });
    cv.addEventListener('pointerdown', (e) => {
      cv.setPointerCapture(e.pointerId);
      this.hand.set(e.pointerId, [e.clientX, e.clientY]);
      this.moved = this.hand.size > 1 ? Infinity : 0;
    });
    cv.addEventListener('pointermove', (e) => this.move(e));
    for (const t of ['pointerup', 'pointercancel']) cv.addEventListener(t, (e) => {
      if (!this.hand.delete(e.pointerId)) return;
      if (t === 'pointerup' && this.moved < 7) this.pick(e.clientX, e.clientY);
    });
    cv.addEventListener('wheel', (e) => { e.preventDefault(); this.zoom(Math.exp(-clamp(e.deltaY, -120, 120) * 0.0022), e.clientX, e.clientY); }, { passive: false });
    addEventListener('resize', () => { if (this.on) this.size(); });
  }

  open() {
    const { game } = this;
    const { city, way, event, player } = game;
    if (this.city !== city || this.road !== city.road) this.trace(city);
    this.on = true;
    this.picked = null;
    this.hand.clear();
    const s = clamp(way.here(player.progress), 0, city.road.n - 1);
    const at = (k) => way.real((k * 1000) / event.scale);
    const cots = (event.cots ?? []).filter(([k]) => way.progressAt(k * 1000) !== null).map(([k, t]) => [k * 1000, t]);
    Object.assign(this, { way, s, stations: event.stations.map(at), cots });
    this.aid = event.aid ?? {};
    this.turns = (event.features ?? []).filter(([, kind]) => kind === 'turn').map(([s]) => s);
    // bản rút gọn chỉ chạy vài đoạn, còn lại vẽ mờ
    const legs = way.legs?.map((g) => [g.from, g.from + g.length]) ?? [[0, city.road.n - 1]];
    this.faint = way.legs ? [[0, city.road.n - 1]] : [];
    const now = way.now ?? 0;
    this.done = [...legs.slice(0, now), [legs[now][0], s]];
    this.rest = [[s, legs[now][1]], ...legs.slice(now + 1)];
    const next = way.legs ? null : player.back ? city.passes.findLast((p) => p.s < s - 20) : city.passes.find((p) => p.s > s + 20);
    const left = next ? Math.abs(next.s - s) : 0;
    $('atlasKm').textContent = `Km ${km(s / 1000, 2)}`;
    $('atlasAt').textContent = [
      city.street(s),
      way.legs && `đoạn ${now + 1}/${legs.length}`,
      next && `${next.name} còn ${left > 950 ? `${km(left / 1000)} km` : `${Math.ceil(left / 50) * 50} m`}`,
    ].filter(Boolean).join(' · ');
    $('atlasTip').hidden = false;
    $('atlasTip').textContent = event.solo ? 'Bấm vào cung đường để tới chỗ đó' : 'Bấm vào cung đường để xem là km thứ mấy';
    $('atlasPick').hidden = true;
    $('atlasCot').hidden = !this.cots.length;
    $('atlasTurn').hidden = !this.turns.length;
    $('atlasSource').hidden = !event.map;
    $('atlasLake').hidden = event.map !== 'hotay';
    $('atlas').hidden = false;
    this.view = null;
    this.size();
    $('atlasClose').focus({ preventScroll: true });
  }

  close() {
    this.on = false;
    $('atlas').hidden = true;
  }

  key(code) {
    const pan = { ArrowLeft: [-1, 0], KeyA: [-1, 0], ArrowRight: [1, 0], KeyD: [1, 0], ArrowUp: [0, -1], KeyW: [0, -1], ArrowDown: [0, 1], KeyS: [0, 1] }[code];
    if (code === 'Escape' || code === 'KeyV') this.game.setMap(false);
    else if (code === 'Equal' || code === 'NumpadAdd') this.zoom(1.6);
    else if (code === 'Minus' || code === 'NumpadSubtract') this.zoom(1 / 1.6);
    else if (pan) this.shift(-pan[0] * 120, -pan[1] * 120);
  }

  // ---------- góc nhìn ----------

  size() {
    const { cv } = this;
    this.W = innerWidth;
    this.H = innerHeight;
    this.dpr = Math.min(devicePixelRatio, 2);
    $('atlas').style.setProperty('--top', `${$('atlasTop').offsetHeight}px`);
    cv.width = Math.round(this.W * this.dpr);
    cv.height = Math.round(this.H * this.dpr);
    if (this.view) this.draw(); else this.fit();
  }

  /** Vừa khít cả cung đường, chừa chỗ cho khung chữ ở trên và dưới. */
  fit(bounds = this.box) {
    const [x0, z0, x1, z1] = bounds;
    const wide = this.W > 760 || this.W > innerHeight; // màn hẹp thì dãy nút phóng to nằm ngang, ngay dưới khung trên
    const [top, foot, side] = [$('atlasTop').offsetHeight + (wide ? 34 : $('atlasZoom').offsetHeight + 44), $('atlasFoot').offsetHeight + 34, wide ? 120 : 34];
    const k = Math.min((this.W - side * 2) / (x1 - x0), Math.max(80, this.H - top - foot) / (z1 - z0));
    this.least = k * 0.8;
    this.view = { x: (x0 + x1) / 2, z: (z0 + z1) / 2 + (foot - top) / 2 / k, k };
    this.draw();
  }

  focus() {
    const { x, z } = this.game.player;
    this.view = { x, z, k: Math.max(0.75, this.view.k) };
    this.draw();
  }

  /** Phóng quanh một điểm trên màn hình; bỏ trống là quanh tâm. */
  zoom(f, px = this.W / 2, py = this.H / 2) {
    const v = this.view;
    const k = clamp(v.k * f, this.least, MOST);
    v.x += (px - this.W / 2) * (1 / v.k - 1 / k);
    v.z += (py - this.H / 2) * (1 / v.k - 1 / k);
    v.k = k;
    this.shift(0, 0);
  }

  shift(dx, dy) {
    const v = this.view;
    const [x0, z0, x1, z1] = this.worldBox;
    v.x = clamp(v.x - dx / v.k, x0 - 200, x1 + 200);
    v.z = clamp(v.z - dy / v.k, z0 - 200, z1 + 200);
    if (this.due) return;
    this.due = true;
    requestAnimationFrame(() => { this.due = false; if (this.on) this.draw(); });
  }

  move(e) {
    const old = this.hand.get(e.pointerId);
    if (!old) return;
    const now = [e.clientX, e.clientY];
    const other = [...this.hand].find(([id]) => id !== e.pointerId)?.[1];
    this.hand.set(e.pointerId, now);
    if (other) { // hai ngón: chụm lại, xòe ra
      const gap = (p) => Math.max(20, Math.hypot(p[0] - other[0], p[1] - other[1]));
      this.shift((now[0] - old[0]) / 2, (now[1] - old[1]) / 2);
      this.zoom(gap(now) / gap(old), (now[0] + other[0]) / 2, (now[1] + other[1]) / 2);
      return;
    }
    this.moved += Math.hypot(now[0] - old[0], now[1] - old[1]);
    if (this.moved >= 7) this.shift(now[0] - old[0], now[1] - old[1]);
  }

  /** Bấm vào cung đường: báo km. Chỗ nào chạy qua nhiều lần thì kể đủ từng lần. */
  pick(px, py) {
    const { road } = this.city;
    const v = this.view;
    const x = v.x + (px - this.W / 2) / v.k;
    const z = v.z + (py - this.H / 2) / v.k;
    const found = [];
    let least = 26 / v.k;
    for (let s = 0; s < road.n; s += 3) {
      const l = Math.hypot(road.x[s] - x, road.z[s] - z);
      if (l > 26 / v.k) continue;
      least = Math.min(least, l);
      const last = found.at(-1);
      if (last && s - last.end < 60) { last.end = s; if (l < last.l) Object.assign(last, { s, l }); } else found.push({ s, l, end: s });
    }
    const near = found.filter((f) => f.l < Math.max(least + 9 / v.k, 24)).slice(0, 4);
    this.picked = near.length ? near : null;
    const box = $('atlasPick');
    box.hidden = !near.length;
    $('atlasTip').hidden = !!near.length;
    const solo = this.game.event.solo;
    box.innerHTML = near.map(({ s }) => (solo ? `<button type="button" data-s="${s}">Tới km ${km(s / 1000)}</button>` : `<b>Km ${km(s / 1000)}</b>`)).join('');
    if (near.length) {
      const el = document.createElement('span');
      const far = near[0].s - this.s;
      el.textContent = [this.city.street(near[0].s), near.length > 1 ? `chạy qua ${near.length} lần` : Math.abs(far) > 30 && `${far > 0 ? 'còn' : 'đã qua'} ${km(Math.abs(far) / 1000)} km`].filter(Boolean).join(', ');
      box.prepend(el);
    }
    this.draw();
  }

  // ---------- vẽ ----------

  /** Gom sẵn các nét của cả thành phố theo đơn vị mét, phóng to bao nhiêu cũng nét. */
  trace(city) {
    this.city = city;
    const { data, road } = city;
    const add = (path, p, shut) => { p.forEach(([a, b], i) => (i ? path.lineTo(a, b) : path.moveTo(a, b))); if (shut) path.closePath(); };
    this.park = new Path2D();
    this.field = new Path2D();
    for (const v of data.green) add(v[0] === 1 ? this.park : this.field, unpack(v, 1), true);
    this.road = road;
    this.water = new Path2D();
    for (const v of data.water) add(this.water, unpack(v), true);
    this.islands = new Path2D();
    for (const v of data.islands ?? []) add(this.islands, unpack(v), true);
    this.roads = new Map(); // cấp đường và bề rộng -> nét
    for (const r of data.roads) {
      const id = `${r[1] >= 2 ? 1 : 0}|${Math.max(4, Math.round(r[0] / 40) * 4)}`;
      if (!this.roads.has(id)) this.roads.set(id, new Path2D());
      add(this.roads.get(id), unpack(r, 2));
    }
    this.homes = new Path2D();
    const H = data.houses;
    for (let i = 0; i < H.length; i += 10) {
      const [x, z, w, d] = [H[i] / 10, H[i + 1] / 10, H[i + 2] / 20, H[i + 3] / 20];
      const a = (H[i + 4] * Math.PI) / 180;
      const [c, s] = [Math.cos(a), Math.sin(a)];
      add(this.homes, [[-w, -d], [w, -d], [w, d], [-w, d]].map(([p, q]) => [x + c * p + s * q, z - s * p + c * q]), true);
    }
    for (const b of data.blocks) add(this.homes, unpack(b, 4), true);
    this.box = [Infinity, Infinity, -Infinity, -Infinity];
    for (let s = 0; s < road.n; s += 20) {
      this.box = [Math.min(this.box[0], road.x[s]), Math.min(this.box[1], road.z[s]), Math.max(this.box[2], road.x[s]), Math.max(this.box[3], road.z[s])];
    }
    const { x, z, step, nx, nz } = data.ground;
    this.worldBox = data.origin ? [x, z, x + step * nx, z + step * nz] : this.box;
  }

  /** Nét của mấy đoạn trên cung đường. Nhìn từ xa thì chiều đi, chiều về dính làm một nên đẩy mỗi chiều sang bên phải một chút. */
  stretch(list, k) {
    const { road } = this.city;
    const path = new Path2D();
    const d = MID + Math.max(0, 2.6 / k - 6);
    const step = clamp(2 / k, 3, 24);
    const p = {};
    for (const [a, b] of list) {
      if (b <= a) continue;
      road.at(a, d, p);
      path.moveTo(p.x, p.z);
      for (let s = a + step; s < b; s += step) { road.at(s, d, p); path.lineTo(p.x, p.z); }
      road.at(b, d, p);
      path.lineTo(p.x, p.z);
    }
    return path;
  }

  draw() {
    const c = this.cv.getContext('2d');
    const { W, H, dpr, city } = this;
    const { x, z, k } = this.view;
    const { road } = city;
    c.setTransform(dpr, 0, 0, dpr, 0, 0);
    c.fillStyle = PAPER;
    c.fillRect(0, 0, W, H);
    c.setTransform(dpr * k, 0, 0, dpr * k, dpr * (W / 2 - x * k), dpr * (H / 2 - z * k));
    const fill = (p, color) => { c.fillStyle = color; c.fill(p); };
    const ink = (p, color, w) => { c.strokeStyle = color; c.lineWidth = w; c.stroke(p); };
    fill(this.field, '#e9e8c6');
    fill(this.park, '#cfe0b4');
    fill(this.water, '#a9d3e0');
    fill(this.islands, '#e9e5d7');
    c.lineCap = c.lineJoin = 'round';
    for (const big of ['0', '1']) for (const [id, p] of this.roads) {
      const [kind, w] = id.split('|');
      if (kind === big) ink(p, big === '1' ? '#c9c3b2' : '#dfd9ca', Math.max(+w, (big === '1' ? 1.4 : 0.8) / k));
    }
    if (k > 0.22) fill(this.homes, '#d3c6ae');
    const w = clamp(9, 3.6 / k, 12 / k);
    const [faint, done, rest] = [this.faint, this.done, this.rest].map((l) => this.stretch(l, k));
    ink(faint, '#e3a9a4', w * 0.6);
    ink(rest, '#7c1015', w + 2.4 / k);
    ink(done, '#52605b', w + 2.4 / k);
    ink(done, '#93a19b', w);
    ink(rest, '#d8323a', w);

    // từ đây vẽ theo điểm ảnh màn hình
    c.setTransform(dpr, 0, 0, dpr, 0, 0);
    const X = (v) => W / 2 + (v - x) * k;
    const Y = (v) => H / 2 + (v - z) * k;
    const spot = (s, off = 0) => { const p = road.at(s, MID + off / k, {}); return [X(p.x), Y(p.z), p.yaw]; };
    const seen = ([a, b]) => a > -40 && b > -40 && a < W + 40 && b < H + 40;
    const taken = [];
    const free = (a, b, w2, h2) => {
      const r = [a - w2 / 2 - 3, b - h2 / 2 - 2, a + w2 / 2 + 3, b + h2 / 2 + 2];
      if (r[0] < 4 || r[2] > W - 4 || taken.some((q) => r[0] < q[2] && r[2] > q[0] && r[1] < q[3] && r[3] > q[1])) return false;
      taken.push(r);
      return true;
    };
    const word = (t, a, b, color) => { c.strokeStyle = PAPER; c.lineWidth = 4; c.strokeText(t, a, b); c.fillStyle = color; c.fillText(t, a, b); };
    c.textAlign = 'center';
    c.textBaseline = 'middle';

    if (k > 0.3) { // mũi tên chỉ chiều chạy
      c.strokeStyle = '#fff';
      c.lineWidth = 2;
      for (let s = 30; s < road.n; s += 90 / k) {
        const p = spot(s);
        if (!seen(p)) continue;
        c.save();
        c.translate(p[0], p[1]);
        c.rotate(Math.PI - p[2]);
        c.beginPath();
        c.moveTo(-3.4, 2);
        c.lineTo(0, -2.4);
        c.lineTo(3.4, 2);
        c.stroke();
        c.restore();
      }
    }

    const { player } = this.game;
    const [mx, my] = [X(player.x), Y(player.z)];
    taken.push([mx - 20, my - 20, mx + 20, my + 20]);
    const small = W < 700;
    c.font = `700 ${small ? 15 : 17}px ${FONT}`;
    const here = 'Bạn đang ở đây';
    const hw = c.measureText(here).width + 18;
    const hx = clamp(mx, hw / 2 + 6, W - hw / 2 - 6);
    const hy = my - 34;
    taken.push([hx - hw / 2, hy - 14, hx + hw / 2, hy + 14]);

    // vạch xuất phát và đích ở cùng một cổng
    const gate = spot(0);
    if (seen(gate)) {
      c.fillStyle = INK;
      c.fillRect(gate[0] - 6, gate[1] - 6, 12, 12);
      c.fillStyle = '#fff';
      c.fillRect(gate[0] - 3, gate[1] - 3, 3, 3);
      c.fillRect(gate[0], gate[1], 3, 3);
      const t = 'Xuất phát, về đích';
      const tw = c.measureText(t).width;
      for (const [dx, dy] of [[tw / 2 + 14, 0], [-tw / 2 - 14, 0], [0, 20], [0, -20]]) if (free(gate[0] + dx, gate[1] + dy, tw, 18)) { word(t, gate[0] + dx, gate[1] + dy, INK); break; }
    }

    // trạm nước
    c.font = `700 14px ${FONT}`;
    for (const s of this.stations) {
      const p = spot(s, 10);
      if (!seen(p)) continue;
      c.beginPath();
      c.arc(p[0], p[1], k > 0.3 ? 5.5 : 3, 0, 7);
      c.fillStyle = '#1f7fd0';
      c.fill();
      c.strokeStyle = '#fff';
      c.lineWidth = 1.5;
      c.stroke();
      const code = this.aid[s / 1000];
      if (code && k > 0.24 && free(p[0], p[1] - 13, c.measureText(code).width, 12)) word(code, p[0], p[1] - 13, '#075b9a');
    }
    for (const s of this.turns) {
      const p = spot(s);
      if (!seen(p)) continue;
      c.beginPath();
      c.arc(p[0], p[1], 6, 0, 7);
      c.fillStyle = '#db681c';
      c.fill();
      c.strokeStyle = '#fff';
      c.lineWidth = 2;
      c.stroke();
    }
    // số km: chiều đi và chiều về nằm hai bên đường
    const count = (step) => {
      for (let i = step; i * 1000 < road.n; i += step) {
        if (step === 1 && i % 5 === 0) continue;
        const p = spot(i * 1000, step === 5 ? 20 : 17);
        const r = step === 5 ? 11 : 9;
        if (!seen(p) || !free(p[0], p[1], r * 2 - 2, r * 2 - 2)) continue;
        c.beginPath();
        c.arc(p[0], p[1], r, 0, 7);
        c.fillStyle = i * 1000 < this.s ? '#6d7b75' : INK;
        c.fill();
        c.fillStyle = '#fff';
        c.font = `700 ${step === 5 ? 14 : 12}px ${FONT}`;
        c.fillText(i, p[0], p[1] + 1);
      }
    };
    const stops = city.stops.filter((t) => t.name).map((t) => ({ name: t.name, p: [X(t.x), Y(t.z)] })).filter((t) => seen(t.p));
    for (const { p } of stops) taken.push([p[0] - 4, p[1] - 4, p[0] + 4, p[1] + 4]);
    count(5);
    c.font = `700 14px ${FONT}`;
    for (const [s, t] of this.cots) {
      const p = spot(s, 24);
      if (!seen(p) || !free(p[0], p[1], 38, 18)) continue;
      c.fillStyle = '#e07b16';
      c.fillRect(p[0] - 19, p[1] - 9, 38, 18);
      c.fillStyle = '#fff';
      c.fillText(t, p[0], p[1] + 1);
    }
    c.font = `700 ${small ? 15 : 17}px ${FONT}`;

    for (const { p } of stops) {
      c.beginPath();
      c.arc(p[0], p[1], 5, 0, 7);
      c.fillStyle = '#7c1015';
      c.fill();
      c.strokeStyle = PAPER;
      c.lineWidth = 2;
      c.stroke();
    }
    for (const { name, p } of stops) {
      const tw = c.measureText(name).width;
      const place = [[tw / 2 + 10, 0], [-tw / 2 - 10, 0], [0, 17], [0, -17], [tw / 2 + 8, 15], [-tw / 2 - 8, 15], [tw / 2 + 8, -15], [-tw / 2 - 8, -15]].find(([dx, dy]) => free(p[0] + dx, p[1] + dy, tw, 16));
      if (place) word(name, p[0] + place[0], p[1] + place[1], '#7c1015');
    }

    if (k > 0.24) count(1);

    c.font = `600 ${small ? 14 : 15}px ${FONT}`;
    const streets = city.route?.streets ?? city.data.streets;
    streets.forEach(([from, name], i) => {
      const to = streets[i + 1]?.[0] ?? road.n;
      const tw = c.measureText(name).width;
      if ((to - from) * k < tw * 1.5) return;
      const p = spot((from + to) / 2, 22);
      const a = Math.PI / 2 - p[2];
      if (!seen(p) || !free(p[0], p[1], Math.abs(Math.cos(a)) * tw + 14, Math.abs(Math.sin(a)) * tw + 14)) return;
      c.save();
      c.translate(p[0], p[1]);
      c.rotate(Math.cos(a) < 0 ? a + Math.PI : a);
      word(name, 0, 0, '#5b564a');
      c.restore();
    });

    for (const f of this.picked ?? []) {
      const p = spot(f.s);
      c.beginPath();
      c.arc(p[0], p[1], 8, 0, 7);
      c.strokeStyle = INK;
      c.lineWidth = 3;
      c.stroke();
    }

    // chỗ người chơi
    c.beginPath();
    c.arc(mx, my, 19, 0, 7);
    c.fillStyle = 'rgba(20,32,29,.2)';
    c.fill();
    c.save();
    c.translate(mx, my);
    c.rotate(Math.PI - player.head);
    c.beginPath();
    c.moveTo(0, -15);
    c.lineTo(11, 12);
    c.lineTo(0, 6);
    c.lineTo(-11, 12);
    c.closePath();
    c.fillStyle = '#d9f53b';
    c.strokeStyle = INK;
    c.lineWidth = 3;
    c.stroke();
    c.fill();
    c.restore();
    c.font = `700 ${small ? 15 : 17}px ${FONT}`;
    c.fillStyle = INK;
    c.fillRect(hx - hw / 2, hy - 13, hw, 25);
    c.fillStyle = '#d9f53b';
    c.fillText(here, hx, hy);
  }
}
