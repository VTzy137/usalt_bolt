import { km } from './races.js';
import { skyText } from './plan.js';
import { clockText } from './times.js';
import { HALF, INNER, OUTER, R, sample, LAP } from './track.js';

const $ = (id) => document.getElementById(id);
const DENSE = 400 / 280; // bản đồ nhỏ vẽ theo khung 280 x 150, canvas dày hơn cho nét

export function fmtTime(t, long) {
  if (long) {
    const s = Math.floor(t);
    const two = (x) => String(x).padStart(2, '0');
    const h = Math.floor(s / 3600);
    const m = Math.floor(s / 60) % 60;
    return h ? `${h}:${two(m)}:${two(s % 60)}` : `${m}:${two(s % 60)}`;
  }
  const m = Math.floor(t / 60);
  const s = t - m * 60;
  return `${m}:${s < 9.95 ? '0' : ''}${s.toFixed(1)}`;
}

/** Ghi textContent chỉ khi giá trị đổi để khỏi bắt trình duyệt tính lại layout mỗi khung hình. */
const cache = new Map();
function text(id, v) {
  if (cache.get(id) === v) return;
  cache.set(id, v);
  $(id).textContent = v;
}

export class Hud {
  constructor() {
    this.map = $('map').getContext('2d');
    this.toastT = 0;
    this.countT = 0;
    this.outline = [];
    for (let s = 0; s < LAP; s += 5) this.outline.push(sample(s, (INNER + OUTER) / 2));
  }

  show(id, on) {
    $(id).hidden = !on;
  }

  toast(msg, kind = '', dur = 1.5) {
    const el = $('toast');
    el.textContent = msg;
    el.className = `on ${kind}`;
    this.toastT = dur;
  }

  count(msg) {
    const el = $('count');
    el.textContent = msg;
    el.classList.remove('pop');
    void el.offsetWidth; // khởi động lại animation
    if (msg) el.classList.add('pop');
    this.countT = 0.75;
  }

  tick(dt) {
    if (this.toastT > 0 && (this.toastT -= dt) <= 0) $('toast').classList.remove('on');
    if (this.countT > 0 && (this.countT -= dt) <= 0) $('count').textContent = '';
  }

  /** Tấm che lúc dựng phố; bỏ trống là tắt. */
  wait(msg) {
    $('wait').hidden = !msg;
    $('wait').textContent = msg;
  }

  /** Chỉ ngoài phố mới có bản đồ lớn để mở. */
  mapButton(on) { $('mapBtn').disabled = !on; }

  note(msg) { $('record').textContent = msg; }

  /** Mốc trên cung đường và hướng từ chỗ người chạy. */
  place(guide) {
    const el = $('place');
    el.hidden = !guide;
    if (!guide) return;
    el.dataset.kind = guide.kind;
    text('placeName', guide.name);
    text('placeDetail', guide.detail);
  }

  /** Bản đồ cả cung đường hiện lúc chuyển đoạn: chấm vàng chạy từ chỗ vừa rời tới chỗ sắp chạy. */
  hop(h, city) {
    $('hop').hidden = !h;
    if (!h) return;
    text('hopKm', h.title);
    text('hopName', h.name);
    const { canvas, X, Z } = city.chart;
    const cv = $('hopMap');
    const c = cv.getContext('2d');
    const W = cv.width;
    const H = cv.height;
    const k = Math.min(W / canvas.width, H / canvas.height);
    const ox = (W - canvas.width * k) / 2;
    const oy = (H - canvas.height * k) / 2;
    c.clearRect(0, 0, W, H);
    c.drawImage(canvas, ox, oy, canvas.width * k, canvas.height * k);
    const { road } = city;
    const spot = (s) => [ox + X(road.mix(road.x, s)) * k, oy + Z(road.mix(road.z, s)) * k];
    const e = Math.min(1, h.t / 1.7);
    const at = h.a + (h.b - h.a) * e * e * (3 - 2 * e);
    c.beginPath();
    for (let s = h.a; s < at; s += 12) c.lineTo(...spot(s));
    c.lineTo(...spot(at));
    c.strokeStyle = '#14201d';
    c.lineWidth = 11;
    c.lineCap = c.lineJoin = 'round';
    c.stroke();
    c.strokeStyle = '#d9f53b';
    c.lineWidth = 6;
    c.stroke();
    c.beginPath();
    c.arc(...spot(at), 11, 0, 7);
    c.fillStyle = '#d9f53b';
    c.strokeStyle = '#14201d';
    c.lineWidth = 4;
    c.fill();
    c.stroke();
  }

  /** Bản đồ nhỏ trên phố: phần quanh người chơi, hướng bắc ở trên. */
  drawCity({ chart, road, stops, route }, racers, player, near, progress, stations) {
    const c = this.map;
    const W = 280;
    const H = 150;
    const s = Math.max(0, Math.min(road.length, progress));
    const dir = player.back ? -1 : 1;
    const ahead = Math.max(0, Math.min(road.length, s + dir * 75));
    const target = road.at(ahead);
    const direct = Math.hypot(target.x - road.mix(road.x, s), target.z - road.mix(road.z, s));
    const bend = Math.max(0, Math.abs(ahead - s) - direct) / 75;
    const z = 2.1 + 1.8 * bend;
    const [px, pz] = [chart.X(player.x), chart.Z(player.z)];
    const at = (r) => [W / 2 + (chart.X(r.x) - px) * z, H / 2 + (chart.Z(r.z) - pz) * z];
    const point = (s) => at(road.at(s));
    c.setTransform(DENSE, 0, 0, DENSE, 0, 0);
    c.fillStyle = '#f7f3e8';
    c.fillRect(0, 0, W, H);
    c.drawImage(chart.canvas, px - W / (2 * z), pz - H / (2 * z), W / z, H / z, 0, 0, W, H);

    c.lineCap = c.lineJoin = 'round';
    const trace = (from, to, color, width) => {
      c.beginPath();
      c.moveTo(...point(from));
      const sign = Math.sign(to - from);
      for (let k = from + sign * 2; (to - k) * sign > 0; k += sign * 2) c.lineTo(...point(k));
      c.lineTo(...point(to));
      c.strokeStyle = '#fff9eb';
      c.lineWidth = width + 2.5;
      c.stroke();
      c.strokeStyle = color;
      c.lineWidth = width;
      c.stroke();
    };
    const from = Math.max(0, Math.min(road.length, s - dir * 125));
    const to = Math.max(0, Math.min(road.length, s + dir * 225));
    trace(from, s, '#687677', 2.5);
    trace(s, to, '#b31d37', 3.2);

    // Mỗi mũi tên theo tim đoạn sắp chạy, kể cả khi hai lượt cùng nằm trên một phố.
    const arrows = [];
    for (let gap = 25; gap < Math.abs(to - s) - 4; gap += 32) {
      const k = s + dir * gap;
      const [x, y] = point(k);
      if (x < 6 || y < 6 || x > W - 6 || y > H - 6 || arrows.some(([a, b]) => Math.hypot(x - a, y - b) < 13)) continue;
      arrows.push([x, y]);
      const angle = road.mix(road.yaw, k) + (dir < 0 ? Math.PI : 0);
      c.save();
      c.translate(x, y);
      c.rotate(Math.PI - angle);
      c.beginPath();
      c.moveTo(-3.8, 2.4);
      c.lineTo(0, -2.4);
      c.lineTo(3.8, 2.4);
      c.strokeStyle = '#b31d37';
      c.lineWidth = 4.3;
      c.stroke();
      c.strokeStyle = '#fff9eb';
      c.lineWidth = 1.6;
      c.stroke();
      c.restore();
    }
    const dot = (distance, fill, radius) => {
      if (Math.abs(distance - s) > 190) return;
      c.beginPath();
      c.arc(...point(distance), radius, 0, 7);
      c.fillStyle = fill;
      c.fill();
      c.strokeStyle = '#fff9eb';
      c.lineWidth = 1.5;
      c.stroke();
    };
    for (const k of stations) dot(k * 1000, '#207bb7', 3.8);
    for (const [k, kind] of route?.features ?? []) if (kind === 'turn') dot(k, '#cb5211', 4.5);
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.font = '700 18px "Barlow Condensed", sans-serif';
    const rows = [];
    for (const s of stops) { // công trình ở gần
      const [a, b] = at(s);
      if (!s.name || a < 0 || b < 0 || a > W || b > H) continue;
      c.fillStyle = '#7c1015';
      c.beginPath();
      c.arc(a, b, 4, 0, 7);
      c.fill();
      const w = c.measureText(s.name).width;
      const x = Math.max(w / 2 + 4, Math.min(W - w / 2 - 4, a));
      const y = b < H / 2 ? Math.max(11, b - 14) : Math.min(H - 11, b + 15);
      if (Math.abs(y - H / 2) < 22 && Math.abs(x - W / 2) < w / 2 + 12) continue;
      if (rows.some(([p, q, r]) => Math.abs(q - y) < 18 && Math.abs(p - x) < (r + w) / 2 + 4)) continue;
      rows.push([x, y, w]);
      c.strokeStyle = '#f7f3e8';
      c.lineWidth = 4;
      c.strokeText(s.name, x, y);
      c.fillText(s.name, x, y);
    }
    c.fillStyle = 'rgba(20,32,29,.55)';
    for (const r of near) {
      const [a, b] = at(r);
      c.fillRect(a - 1.5, b - 1.5, 3, 3);
    }
    for (const r of racers) {
      if (r === player) continue;
      c.fillStyle = r.color;
      c.beginPath();
      c.arc(...at(r), 4.5, 0, 7);
      c.fill();
    }
    c.save();
    c.translate(W / 2, H / 2);
    c.rotate(Math.PI - player.head);
    c.beginPath();
    c.moveTo(0, -8);
    c.lineTo(5.5, 6.5);
    c.lineTo(0, 3.3);
    c.lineTo(-5.5, 6.5);
    c.closePath();
    c.fillStyle = '#d9f53b';
    c.strokeStyle = '#14201d';
    c.lineWidth = 2.5;
    c.fill();
    c.stroke();
    c.restore();
  }

  /** Bảng số liệu của đồng hồ đeo tay; bỏ trống là tắt. */
  watch(w) {
    $('watch').hidden = !w;
    if (!w) return;
    text('wNow', w.now);
    text('wMean', w.mean);
    text('wGoal', w.goal);
    text('wGoalL', w.gap === undefined ? 'Mục tiêu' : 'Kế hoạch');
    if (w.gap !== undefined) { // ngoài phố: so với giờ kế hoạch ở đúng chỗ này
      const late = Math.round(w.gap ?? 0);
      text('wOff', w.gap === null ? '--' : Math.abs(late) < 3 ? 'đúng giờ' : `${late > 0 ? 'trễ' : 'sớm'} ${fmtTime(Math.abs(late), true)}`);
      $('wOff').className = late > 20 ? 'slow' : 'ok';
    } else text('wOff', w.off === null ? '--' : w.off ? `${w.off > 0 ? '+' : '−'}${Math.abs(w.off)} giây` : 'đúng pace');
    if (w.gap === undefined) $('wOff').className = w.off > 3 ? 'slow' : 'ok';
    text('wEnd', w.finish);
    text('wPulse', String(w.pulse));
    $('wHourRow').hidden = w.hour === null;
    if (w.hour !== null) text('wHour', clockText(w.hour));
  }

  /** Thanh báo đang chạy ngược chiều; bỏ trống là tắt. */
  wrong(msg) {
    $('wrong').hidden = !msg;
    if (msg) text('wrong', msg);
  }

  /** now: { hour, spent, pace, sky } theo kế hoạch, chỉ có khi ra phố. */
  update({ race, player, order, time, event, free, rank, total, street, now, burnt }) {
    const { distance, scale, long } = event;
    text('clock', event.solo ? `Km ${km(player.progress / 1000, 2)}` : fmtTime(Math.max(0, time) * scale, long));
    text('speed', String(Math.round((player.groundSpeed ?? player.speed) * 3.6)));
    text('coins', `${player.coins} xu`);
    $('stamina').style.transform = `scaleX(${(player.stamina / 100).toFixed(3)})`;
    const cls = `bar ${player.tired ? 'tired' : player.stamina < 30 ? 'low' : ''}`;
    if ($('stBar').className !== cls) $('stBar').className = cls;

    const tags = [];
    if (player.boost > 0) tags.push(['boost', 'Bứt tốc']);
    if (player.draft) tags.push(['draft', 'Núp gió']);
    if (player.tired) tags.push(['tired', 'Hụt hơi']);
    if (this.mood?.flow) tags.push(['boost', 'Vào guồng']);
    if (this.mood?.wall) tags.push(['tired', 'Hết năng lượng']);
    if (this.mood?.limp) tags.push(['tired', 'Tập tễnh']);
    if (player.auto) tags.push(['', 'Tự giữ chạy']);
    const html = tags.map(([c, t]) => `<span class="${c}">${t}</span>`).join('');
    if (cache.get('tags') !== html) {
      cache.set('tags', html);
      $('tags').innerHTML = html;
    }

    $('rankBox').hidden = !race || event.solo;
    $('board').hidden = !race || event.solo;
    $('rankBox').classList.toggle('many', total > 99);
    $('hud').classList.toggle('solo', !!event.solo);
    $('btnPause').textContent = event.solo ? 'Menu' : 'Dừng';
    $('street').hidden = !street;
    if (street) text('street', street);
    $('air').hidden = !now;
    if (now) {
      const speed = player.groundSpeed ?? player.speed;
      const spent = `${event.followPlan ? 'Theo lịch' : 'Đã chạy'} ${fmtTime(now.spent, true)}`;
      const detail = now.manual ? (speed > 0.8 ? `Pace tay ${fmtTime(1000 / speed, true)}/km` : 'Đang đứng') : skyText(now.sky);
      text('air', `${event.solo ? spent : clockText(now.hour)}\u00a0· ${detail}`);
    }
    if (race) {
      text('rank', String(rank));
      text('rankOf', `/${total}`);
      const leftM = Math.min(distance, Math.max(0, distance - player.progress));
      const pace = player.speed > 1.5 && !event.solo ? ` · ${fmtTime(1000 / player.speed, true)}/km` : '';
      if (event.solo) text('left', `Tới đây lúc ${clockText(now.hour)}\u00a0· pace ${fmtTime(now.pace, true)}`);
      else text('left', !leftM ? 'Về đích' : long ? `còn ${km((leftM * scale) / 1000)} km${pace}` : `còn ${Math.ceil(leftM)} m`);
      $('prog').style.transform = `scaleX(${Math.min(1, Math.max(0, player.progress / distance)).toFixed(4)})`;
      const rows = order.map((r) => {
        const gap = r.progress - player.progress;
        const g = r === player ? '' : r.finished ? fmtTime(r.time * scale, long) : long ? `${gap > 0 ? '+' : '−'}${fmtTime((Math.abs(gap) * scale) / event.cruise, true)}` : `${Math.abs(gap) < 0.5 ? '' : gap > 0 ? '+' : '−'}${Math.abs(gap).toFixed(0)} m`;
        return `<li class="${r === player ? 'me' : ''}" style="--c:${r.color}">${r.name}<span>${g}</span></li>`;
      }).join('');
      if (cache.get('board') !== rows) {
        cache.set('board', rows);
        $('board').innerHTML = rows;
      }
    } else {
      text('left', `${Math.floor(free.dist)} m\u00a0· ${free.laps} vòng\u00a0· ${burnt} kcal`);
      $('prog').style.transform = `scaleX(${Math.min(1, Math.abs(free.lapAcc) / LAP).toFixed(4)})`;
    }
  }

  /** Các lời nhắc tương tác. v = null thì ẩn hết. */
  actions(v) {
    const { prompt = null, breath = null, trouble = null, energy = null, gels = null } = v ?? {};
    $('gelBtn').hidden = $('tGel').hidden = !gels;
    if (gels) { text('gelN', String(gels)); text('tGelN', String(gels)); }
    $('prompt').hidden = !prompt;
    if (prompt) {
      $('promptKey').hidden = !prompt.key;
      text('promptKey', prompt.key ?? '');
      text('promptText', prompt.text);
      $('prompt').dataset.act = prompt.act ?? '';
      $('promptBar').hidden = prompt.at === null;
      if (prompt.at !== null) $('promptMark').style.left = `${(prompt.at * 100).toFixed(1)}%`;
    }

    $('breath').hidden = !breath;
    if (breath) {
      $('breathRing').style.transform = `scale(${(1 + Math.max(-0.25, breath.near) * 1.1).toFixed(3)})`;
      const dots = Array.from({ length: breath.total }, (_, i) => `<i class="s${breath.marks[i] ?? ''}"></i>`).join('');
      if (cache.get('dots') !== dots) {
        cache.set('dots', dots);
        $('breathDots').innerHTML = dots;
      }
    }

    $('trouble').hidden = !trouble;
    if (trouble) {
      text('troubleTitle', trouble.title);
      text('troubleHint', trouble.hint);
      const keys = trouble.keys.map((k, i) => `<b class="${i < trouble.i ? 'done' : i === trouble.i ? 'now' : ''}">${k}</b>`).join('');
      if (cache.get('keys') !== keys) {
        cache.set('keys', keys);
        $('troubleKeys').innerHTML = keys;
      }
      $('troubleTime').style.transform = `scaleX(${Math.max(0, trouble.left / trouble.total).toFixed(3)})`;
    }

    $('energyRow').hidden = energy === null;
    if (energy !== null) {
      $('energy').style.transform = `scaleX(${(energy / 100).toFixed(3)})`;
      const cls = `bar fuel ${v.wall ? 'tired' : energy < 25 ? 'low' : ''}`;
      if ($('energyBar').className !== cls) $('energyBar').className = cls;
    }
    this.mood = v;
    $('tWave').classList.toggle('rest', !v?.wave);
  }

  drawMap(racers, player, ball) {
    const c = this.map;
    const W = 280;
    const H = 150;
    const k = Math.min(W / (2 * (HALF + R + OUTER + 5)), H / (2 * (R + OUTER + 5)));
    const X = (x) => W / 2 + x * k;
    const Y = (z) => H / 2 + z * k;
    c.setTransform(DENSE, 0, 0, DENSE, 0, 0);
    c.clearRect(0, 0, W, H);
    c.beginPath();
    this.outline.forEach((p, i) => (i ? c.lineTo(X(p.x), Y(p.z)) : c.moveTo(X(p.x), Y(p.z))));
    c.closePath();
    c.fillStyle = 'rgba(94,166,70,.55)';
    c.fill();
    c.strokeStyle = '#c2492e';
    c.lineWidth = 11;
    c.moveTo(X(-HALF - 18), Y(R + (INNER + OUTER) / 2)); // đoạn nối của đường 100 m
    c.lineTo(X(-HALF), Y(R + (INNER + OUTER) / 2));
    c.stroke();
    c.fillStyle = '#fff';
    c.fillRect(X(HALF) - 1.5, Y(R + INNER), 3, 13);
    if (ball) {
      c.beginPath();
      c.arc(X(ball.x), Y(ball.z), 3.5, 0, 7);
      c.fill();
    }
    for (const r of racers) {
      if (r === player) continue;
      c.fillStyle = r.color;
      c.beginPath();
      c.arc(X(r.x), Y(r.z), 4.5, 0, 7);
      c.fill();
    }
    c.fillStyle = '#d9f53b';
    c.strokeStyle = '#14201d';
    c.lineWidth = 2.5;
    c.beginPath();
    c.arc(X(player.x), Y(player.z), 7, 0, 7);
    c.fill();
    c.stroke();
  }

  results({ title, sub, rows }) {
    $('resTitle').textContent = title;
    $('resSub').textContent = sub;
    $('resRows').innerHTML = rows
      .map((r) => `<tr class="${r.me ? 'me' : ''}"><td>${r.pos}</td><td>${r.name}</td><td>${r.value}</td></tr>`)
      .join('');
    this.show('results', true);
  }
}

/** Màn hình lớn hai đầu sân. */
export function drawScreen({ screenCanvas: cv, screenTex }, { heading, clock, lines }) {
  const c = cv.getContext('2d');
  const F = '"Barlow Condensed", sans-serif';
  c.fillStyle = '#0c1614';
  c.fillRect(0, 0, 1024, 512);
  c.fillStyle = '#d9f53b';
  c.fillRect(0, 0, 1024, 92);
  c.fillStyle = '#14201d';
  c.textBaseline = 'middle';
  c.textAlign = 'left';
  c.font = `italic 800 68px ${F}`;
  c.fillText(heading, 34, 50, 640);
  c.textAlign = 'right';
  c.fillText(clock, 990, 50);
  lines.slice(0, 5).forEach(([a, b, color], i) => {
    const y = 140 + i * 80;
    c.fillStyle = color;
    c.fillRect(34, y - 27, 14, 54);
    c.fillStyle = '#f6f3ea';
    c.textAlign = 'left';
    c.font = `700 58px ${F}`;
    c.fillText(a, 70, y + 3, 620);
    c.textAlign = 'right';
    c.fillText(b, 990, y + 3);
  });
  screenTex.needsUpdate = true;
}
