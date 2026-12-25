import { HALF, INNER, LANES, OUTER, R, sample, LAP } from './track.js';

const $ = (id) => document.getElementById(id);

export function fmtTime(t) {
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

  update({ race, player, order, time, distance, free }) {
    text('clock', fmtTime(Math.max(0, time)));
    text('speed', String(Math.round(player.speed * 3.6)));
    text('coins', `${player.coins} xu`);
    $('stamina').style.transform = `scaleX(${(player.stamina / 100).toFixed(3)})`;
    const cls = `bar ${player.tired ? 'tired' : player.stamina < 30 ? 'low' : ''}`;
    if ($('stBar').className !== cls) $('stBar').className = cls;

    const tags = [];
    if (player.boost > 0) tags.push(['boost', 'Bứt tốc']);
    if (player.draft) tags.push(['draft', 'Núp gió']);
    if (player.tired) tags.push(['tired', 'Hụt hơi']);
    if (player.auto) tags.push(['', 'Tự giữ chạy']);
    const html = tags.map(([c, t]) => `<span class="${c}">${t}</span>`).join('');
    if (cache.get('tags') !== html) {
      cache.set('tags', html);
      $('tags').innerHTML = html;
    }

    $('rankBox').hidden = !race;
    $('board').hidden = !race;
    if (race) {
      text('rank', String(order.indexOf(player) + 1));
      text('rankOf', `/${LANES}`);
      const leftM = Math.max(0, distance - player.progress);
      text('left', leftM > 0 ? `còn ${Math.ceil(leftM)} m` : 'Về đích');
      $('prog').style.transform = `scaleX(${Math.min(1, Math.max(0, player.progress / distance)).toFixed(4)})`;
      const rows = order.map((r) => {
        const gap = r.progress - player.progress;
        const g = r === player ? '' : r.finished ? fmtTime(r.time) : `${Math.abs(gap) < 0.5 ? '' : gap > 0 ? '+' : '−'}${Math.abs(gap).toFixed(0)} m`;
        return `<li class="${r === player ? 'me' : ''}" style="--c:${r.color}">${r.name}<span>${g}</span></li>`;
      }).join('');
      if (cache.get('board') !== rows) {
        cache.set('board', rows);
        $('board').innerHTML = rows;
      }
    } else {
      text('left', `${Math.floor(free.dist)} m · ${free.laps} vòng · ${Math.round(free.dist * 0.065)} kcal`);
      $('prog').style.transform = `scaleX(${Math.min(1, Math.abs(free.lapAcc) / LAP).toFixed(4)})`;
    }
  }

  drawMap(racers, player, ball) {
    const c = this.map;
    const W = 280;
    const H = 150;
    const k = Math.min(W / (2 * (HALF + R + OUTER + 5)), H / (2 * (R + OUTER + 5)));
    const X = (x) => W / 2 + x * k;
    const Y = (z) => H / 2 + z * k;
    c.clearRect(0, 0, W, H);
    c.beginPath();
    this.outline.forEach((p, i) => (i ? c.lineTo(X(p.x), Y(p.z)) : c.moveTo(X(p.x), Y(p.z))));
    c.closePath();
    c.fillStyle = 'rgba(94,166,70,.55)';
    c.fill();
    c.strokeStyle = '#c2492e';
    c.lineWidth = 11;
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
