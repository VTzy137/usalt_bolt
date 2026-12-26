import * as THREE from 'three';
import { FONT, canvas } from './kit.js';

// Giày chạy dựng riêng theo mẫu bán thật: đế dày cong mũi, thân, cổ giày, dây buộc, quai gót; hoa văn vẽ bằng canvas theo ảnh sản phẩm.
// Khuôn tính bằng cm cho chiếc bên trái dài 28 cm: x ra phía ngoài, y lên trên, z từ gót (0) tới mũi (28).
// Trên thân và thành đế, mỗi điểm có thêm tọa độ trải phẳng: a là khoảng đi dọc viền từ gót (0) tới mũi (32), b là khoảng đi lên từ mép đế.

const LENGTH = 28;
const RIM = 32; // nửa chu vi, đã làm tròn để hai bên bằng nhau
const COLS = 96;
const [W, H] = [2048, 1280];
const [PA, PB, UP] = [W / 2 / RIM, 28, 560]; // điểm ảnh mỗi cm theo a, theo b; đáy vùng thân giày
const MID = [572, 792];
const OUT = [804, 880];
const CHIP = { lace: 0, lining: 1, tab: 2, tongue: 3 };
const TOP = { x: 0, y: 980, px: 50, z0: 10.4, wide: 3 }; // mảng trên mu bàn chân, nhìn thẳng từ trên xuống

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const mix = (a, b, t) => a + (b - a) * t;
const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const tri = (x) => Math.abs((x - Math.floor(x)) * 2 - 1); // sóng tam giác 0..1

/** Đường cong trơn qua các mốc [x, y]. */
function curve(marks) {
  return (x) => {
    let i = 1;
    while (i < marks.length - 1 && x > marks[i][0]) i++;
    const [[x0, y0], [x1, y1]] = [marks[i - 1], marks[i]];
    const slope = (k) => (k <= 0 || k >= marks.length - 1 ? 0 : (marks[k + 1][1] - marks[k - 1][1]) / (marks[k + 1][0] - marks[k - 1][0]));
    const h = x1 - x0;
    const t = clamp((x - x0) / h, 0, 1);
    const [m0, m1] = [slope(i - 1) * h, slope(i) * h];
    return y0 + t * (m0 + t * (3 * (y1 - y0) - 2 * m0 - m1 + t * (2 * (y0 - y1) + m0 + m1)));
  };
}

const deck = curve([[0, 4.9], [3, 4.3], [8, 3.7], [14, 3.3], [20, 3.05], [25, 3.15], [28, 3.6]]); // mép trên của đế
const floor = curve([[0, 1.4], [2, 0.5], [4.5, 0], [17, 0], [20, 0.12], [23, 0.45], [26, 1.15], [28, 1.95]]); // mặt chạm đất

const HALF = {
  out: [[0, 0], [2.1, 0.55], [3.1, 2], [3.45, 4.5], [3.35, 8], [3.6, 11.5], [4.4, 15.5], [4.95, 19], [4.8, 22], [4.05, 24.7], [2.6, 26.8], [0.9, 27.8], [-0.6, 28]],
  in: [[0, 0], [-2, 0.55], [-2.95, 2], [-3.2, 4.5], [-2.9, 8], [-2.9, 11.5], [-3.7, 15.5], [-4.5, 19], [-4.6, 22], [-4.2, 24.7], [-3.2, 26.8], [-1.9, 27.8], [-0.6, 28]],
};

/** Viền giày nhìn từ trên xuống: COLS + 1 điểm từ gót vòng phía ngoài tới mũi rồi vòng phía trong về gót. */
function outline() {
  const whole = [...HALF.out, ...HALF.in.slice(1, -1).reverse()].map(([x, z]) => new THREE.Vector3(x, 0, z));
  const ring = new THREE.CatmullRomCurve3(whole, true, 'centripetal');
  const n = whole.length;
  const toe = HALF.out.length - 1;
  const half = (from, to) => { // chia đều theo độ dài
    const fine = Array.from({ length: 401 }, (_, i) => ring.getPoint((mix(from, to, i / 400) / n) % 1));
    const run = [0];
    for (let i = 1; i < fine.length; i++) run.push(run[i - 1] + fine[i].distanceTo(fine[i - 1]));
    let k = 0;
    return Array.from({ length: COLS / 2 + 1 }, (_, i) => {
      const want = (run[400] * i) / (COLS / 2);
      while (k < 399 && run[k + 1] < want) k++;
      return fine[k].clone().lerp(fine[k + 1], clamp((want - run[k]) / (run[k + 1] - run[k]), 0, 1));
    });
  };
  const pts = [...half(0, toe), ...half(toe, n).slice(1)];
  return pts.map((p, i) => {
    const [q, r] = [pts[(i + COLS - 1) % COLS], pts[(i + 1) % COLS]];
    const d = new THREE.Vector2(r.x - q.x, r.z - q.z).normalize();
    return { x: p.x, z: p.z, nx: d.y, nz: -d.x, a: RIM - Math.abs(RIM - (i / (COLS / 2)) * RIM), inner: i > COLS / 2 };
  });
}

/** Gom các mảng lưới; mỗi mảng là lưới ô vuông rows x cols điểm. */
class Pile {
  constructor() { Object.assign(this, { P: [], N: [], U: [], band: [], high: [], low: [] }); }

  /** at(i, j) trả về { p: [x, y, z], uv: [u, v] }. flat: mỗi ô một mặt phẳng riêng; band: vùng ảnh có hai chiều cho hai bên giày. */
  sheet(rows, cols, at, { flat = false, band = false, coarse = 2, flip = false } = {}) {
    const g = Array.from({ length: rows }, (_, i) => Array.from({ length: cols }, (__, j) => at(i, j)));
    const cross = (a, b, c) => new THREE.Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2]).cross(new THREE.Vector3(c[0] - a[0], c[1] - a[1], c[2] - a[2])).multiplyScalar(flip ? -1 : 1);
    const add = ({ p, uv }, n) => { this.P.push(...p); this.N.push(n.x, n.y, n.z); this.U.push(...uv); this.band.push(band); return this.P.length / 3 - 1; };
    const quad = (list, a, b, c, d) => (flip ? list.push(a, b, c, b, d, c) : list.push(a, c, b, b, c, d));
    if (flat) {
      for (let i = 0; i + 1 < rows; i++) for (let j = 0; j + 1 < cols; j++) {
        const q = [g[i][j], g[i][j + 1], g[i + 1][j], g[i + 1][j + 1]];
        for (const t of (i + j) % 2 ? [[0, 2, 1], [3, 1, 2]] : [[0, 2, 3], [0, 3, 1]]) {
          const n = cross(...t.map((k) => q[k].p)).normalize();
          const v = t.map((k) => add(q[k], n));
          this.high.push(...v);
          this.low.push(...v);
        }
      }
      return g;
    }
    const n = g.map((r) => r.map(() => new THREE.Vector3()));
    for (let i = 0; i + 1 < rows; i++) for (let j = 0; j + 1 < cols; j++) {
      const s = cross(g[i][j].p, g[i + 1][j].p, g[i][j + 1].p);
      const t = cross(g[i + 1][j + 1].p, g[i][j + 1].p, g[i + 1][j].p);
      n[i][j].add(s); n[i + 1][j].add(s).add(t); n[i][j + 1].add(s).add(t); n[i + 1][j + 1].add(t);
    }
    if (g[0][0].p.every((v, c) => Math.abs(v - g[0][cols - 1].p[c]) < 1e-6)) for (const r of n) { r[0].add(r[cols - 1]); r[cols - 1].copy(r[0]); } // mảng khép vòng
    const id = g.map((r, i) => r.map((x, j) => add(x, n[i][j].normalize())));
    const weave = (list, si, sj) => {
      for (let i = 0; i + 1 < rows; i += si) for (let j = 0; j + 1 < cols; j += sj) {
        const [i1, j1] = [Math.min(rows - 1, i + si), Math.min(cols - 1, j + sj)];
        quad(list, id[i][j], id[i][j1], id[i1][j], id[i1][j1]);
      }
    };
    weave(this.high, 1, 1);
    if (coarse) weave(this.low, coarse, coarse);
    return g;
  }

  /** Dải dẹt chạy theo các điểm; up: hướng mặt trên của dải tại từng điểm. */
  ribbon(points, ups, wide, thick, chip, keep = false) {
    const uv = chipUV(chip);
    const V = (a) => new THREE.Vector3(...a);
    this.sheet(points.length, 5, (i, j) => {
      const dir = V(points[Math.min(points.length - 1, i + 1)]).sub(V(points[Math.max(0, i - 1)])).normalize();
      const up = V(ups[i]).normalize();
      const across = new THREE.Vector3().crossVectors(up, dir).normalize();
      const k = (j - 2) / 2;
      const p = V(points[i]).addScaledVector(across, k * wide * 0.5).addScaledVector(up, thick * (1 - k * k));
      return { p: p.toArray(), uv };
    }, { coarse: keep ? 2 : 0 });
  }
}

const bandUV = (a, v, inner) => [(inner ? a * PA : W - a * PA) / W, v / H];
const chipUV = (name) => [(CHIP[name] * 120 + 50) / W, 930 / H];

/** Khối gọt trên thành đế: lồi lõm bao nhiêu cm ở chỗ a, r (0 mép trên, 1 sát đất). */
const CARVE = {
  strides3: () => 0, // các mặt gọt nằm hẳn trong lưới, xem FACET
  goyaplus: (a, r) => 0.5 * Math.min(1, 2.2 * tri((a + r * 5.5) / 4.6)) * mix(1, 0.55, smooth(15, 23, a)) - 0.34,
};

/** Strides 3: đế gọt thành những mặt tam giác lớn như đá, càng về mũi càng phẳng. Độ lồi (cm) của từng hàng ở cột chẵn, cột lẻ. */
const FACET = [[0.05, 0.05], [0.46, -0.1], [-0.12, 0.4], [0.12, 0.02]];

const COLLAR = { z: 6.1, long: 4.4, wide: 3.1 };
/** Miệng giày cao bao nhiêu theo hướng nhìn từ cổ chân (0 là phía trước): gót và lưỡi gà cao hơn hai bên. */
const rim = (turn) => 8.9 + 2.7 * smooth(0.2, 1, Math.cos(turn)) + 2.3 * smooth(0.35, 1, -Math.cos(turn)) + 0.9 * smooth(0.45, 0.12, Math.abs(turn));

/** Khuôn của một mẫu giày, chỉ dựng một lần. */
function mould(name) {
  const pile = new Pile();
  const ring = outline();
  const edge = (i) => ring[i];

  // thành đế
  const carve = CARVE[name];
  const cut = name === 'strides3';
  const [ROWS, STEP] = cut ? [4, 4] : [7, 1];
  const wall = (j, r, bump) => {
    const e = edge(j);
    const flare = mix(0.42, 0.08, smooth(2, 9, e.z)) + 0.25 * smooth(13, 20, e.z) * (1 - smooth(24, 28, e.z));
    const o = 0.22 + r * flare + bump - (r === 1 ? 0.2 : 0);
    return [e.x + e.nx * o, mix(deck(e.z), floor(e.z), r), e.z + e.nz * o];
  };
  pile.sheet(ROWS, COLS / STEP + 1, (i, j) => {
    const e = edge(j * STEP);
    const r = i / (ROWS - 1);
    const bump = cut ? FACET[i][j % 2] * mix(1, 0.08, smooth(12, 20, e.a)) : Math.sin(r * Math.PI) * (0.2 + carve(e.a, r));
    return { p: wall(j * STEP, r, bump), uv: bandUV(e.a, mix(MID[0], MID[1], r), e.inner) };
  }, { flat: cut, band: true });

  // mặt đáy: nối phía ngoài với phía trong
  pile.sheet(COLS / 2 + 1, 7, (i, j) => {
    const [l, m] = [edge(i), edge((COLS - i) % (COLS + 1))];
    const t = j / 6;
    const [p, q] = [wall(i, 1, cut ? 0.1 : 0), wall((COLS - i) % (COLS + 1), 1, cut ? 0.1 : 0)];
    return { p: p.map((v, c) => mix(v, q[c], t)), uv: [((l.a / RIM) * W) / 2 / W, mix(OUT[0], OUT[1], t) / H] };
  }, { flip: true });

  // thân giày: từ mỗi điểm trên viền đi lên tới cổ giày
  const BOX = 6;
  const RISE = 15;
  const lines = ring.map((e) => {
    const [ox, oz] = [e.x - e.nx * 0.2, e.z - e.nz * 0.2];
    const turn = Math.atan2(ox * 1.25, oz - COLLAR.z); // 0 là phía trước cổ chân
    const front = Math.cos(turn);
    const side = Math.abs(turn);
    const cx = Math.sin(turn) * COLLAR.wide;
    const cz = COLLAR.z + front * COLLAR.long;
    const top = rim(turn);
    const y0 = deck(e.z) - 0.35;
    const far = Math.hypot(cx - ox, cz - oz);
    const steep = smooth(0.55, 1.15, side);
    const box = mix(2.35, (top - y0) * 0.72, steep);
    const reach = Math.min(1.7, far * 0.9);
    const at = (d) => y0 + box * (1 - (1 - Math.min(1, d / reach)) ** 2.3) ** (1 / 2.3) + (top - y0 - box) * (d / far) ** mix(1.55, 1, steep);
    const pts = [];
    for (let i = 0; i < RISE; i++) {
      const d = i <= BOX ? reach * (1 - Math.cos((i / BOX) * Math.PI * 0.5)) : mix(reach, far, (i - BOX) / (RISE - 1 - BOX));
      const pad = 0.28 * Math.sin(Math.PI * smooth(0.45, 1, (at(d) - y0) / (top - y0))) * steep; // mút đệm cổ giày
      pts.push([mix(ox, cx, d / far) + e.nx * pad, at(d), mix(oz, cz, d / far) + e.nz * pad]);
    }
    let b = 0;
    const run = pts.map((p, i) => (b += i ? Math.hypot(...p.map((v, c) => v - pts[i - 1][c])) : 0));
    return { pts, run, cx, cz, top, a: e.a, inner: e.inner };
  });
  const upper = pile.sheet(RISE, COLS + 1, (i, j) => { const l = lines[j]; return { p: l.pts[i], uv: bandUV(l.a, UP - l.run[i] * PB, l.inner) }; }, { band: true });
  // mép cổ cuộn vào trong rồi đi xuống
  pile.sheet(5, COLS + 1, (i, j) => {
    const { cx, cz, top } = lines[j];
    const [inward, dy] = [[0, 0], [0.07, 0.16], [0.2, 0.17], [0.32, 0], [0.42, -2.2]][i];
    const k = 1 - inward / Math.hypot(cx, cz - COLLAR.z);
    return { p: [cx * k, top + dy, COLLAR.z + (cz - COLLAR.z) * k], uv: chipUV('lining') };
  });

  /** Chiều cao mặt trên của thân giày tại (x, z). */
  const skin = (x, z) => {
    let y = 0;
    for (let i = BOX - 2; i + 1 < RISE; i++) for (let j = 16; j < COLS - 16; j++) {
      const q = [upper[i][j].p, upper[i][j + 1].p, upper[i + 1][j].p, upper[i + 1][j + 1].p];
      if (Math.min(q[0][2], q[1][2], q[2][2], q[3][2]) > z || Math.max(q[0][2], q[1][2], q[2][2], q[3][2]) < z) continue;
      for (const [A, B, C] of [[q[0], q[1], q[2]], [q[3], q[2], q[1]]]) {
        const d = (B[2] - C[2]) * (A[0] - C[0]) + (C[0] - B[0]) * (A[2] - C[2]);
        if (Math.abs(d) < 1e-9) continue;
        const u = ((B[2] - C[2]) * (x - C[0]) + (C[0] - B[0]) * (z - C[2])) / d;
        const v = ((C[2] - A[2]) * (x - C[0]) + (A[0] - C[0]) * (z - C[2])) / d;
        if (u > -1e-3 && v > -1e-3 && u + v < 1.001) y = Math.max(y, u * A[1] + v * B[1] + (1 - u - v) * C[1]);
      }
    }
    return y;
  };
  const axis = (z) => mix(0, -0.35, smooth(11, 22, z)); // sống mu bàn chân hơi lệch vào trong
  const [Z0, Z1] = [10.75, 21.2];
  const wide = (z) => mix(1.75, 2.75, smooth(Z0, 15, z)) * (1 - 0.35 * smooth(19.5, Z1, z));

  // nẹp xỏ dây và lưỡi gà: một mảng đặt sát lên thân
  pile.sheet(15, 9, (i, j) => {
    const z = mix(Z0, Z1, i / 14);
    const x = ((j - 4) / 4) * wide(z);
    const y = skin(axis(z) + x, z) + 0.07;
    return { p: [axis(z) + x, y, z], uv: [(TOP.x + (z - TOP.z0) * TOP.px) / W, (TOP.y + (x + TOP.wide) * TOP.px) / H] };
  }, { flip: true });

  // dây giày đan chéo
  const over = (x, z, lift) => [axis(z) + x, skin(axis(z) + x, z) + lift, z];
  const up = (x) => [x * 0.22, 1, 0.42];
  for (let k = 0; k < 5; k++) for (const s of [1, -1]) {
    const [z0, z1] = [12.3 + k * 1.55, 12.3 + (k + 1) * 1.55];
    const n = 7;
    const line = Array.from({ length: n }, (_, i) => { const t = i / (n - 1); return [s * mix(-1, 1, t) * (1.35 + k * 0.07), mix(z0, z1, t)]; });
    pile.ribbon(line.map(([x, z], i) => over(x, z, 0.12 + (s > 0 ? 0.13 : 0) * Math.sin((i / (n - 1)) * Math.PI))), line.map(([x]) => up(x)), 0.62, 0.17, 'lace');
  }
  // nơ
  const knot = over(0, 12, 0.35);
  for (const s of [1, -1]) {
    const loop = [[0, 0.1, 0], [1.1, 0.62, 0.35], [2.3, 0.3, 1.1], [2.9, -0.5, 1.75], [2.35, -0.45, 2.15], [1.2, 0.05, 1.35], [0, 0.05, 0.2]];
    const tail = [[0, 0.05, 0.1], [0.9, 0.15, 0.9], [1.6, -0.35, 2.2], [1.9, -0.95, 3.5]];
    for (const [shape, w] of [[loop, 0.5], [tail, 0.45]]) {
      const c = new THREE.CatmullRomCurve3(shape.map(([x, y, z]) => new THREE.Vector3(knot[0] + x * s, knot[1] + y, knot[2] + z)));
      const pts = c.getPoints(shape === loop ? 14 : 8).map((p) => { p.y = Math.max(p.y, skin(p.x, p.z) + 0.2); return p.toArray(); });
      pile.ribbon(pts, pts.map(() => [0.35 * s, 1, 0.3]), w, 0.12, 'lace');
    }
  }
  pile.ribbon([[-0.45, 0, 0], [0, 0.12, 0], [0.45, 0, 0]].map(([x, y, z]) => [knot[0] + x, knot[1] + y, knot[2] + z]), [[0, 1, 0.3], [0, 1, 0.3], [0, 1, 0.3]], 0.75, 0.25, 'lace', true);

  // quai gót
  const heel = lines[0];
  const back = heel.pts[RISE - 5];
  const arc = [[back[1], back[2] - 0.05], [heel.top - 0.3, heel.cz - 0.32], [heel.top + 0.85, heel.cz - 0.5], [heel.top + 1.15, heel.cz - 0.1], [heel.top + 0.8, heel.cz + 0.2], [heel.top - 0.4, heel.cz + 0.25]];
  const face = [[0, 0.1, -1], [0, 0.1, -1], [0, 0.45, -1], [0, 1, 0], [0, 0.3, 1], [0, 0, 1]];
  pile.ribbon(arc.map(([y, z]) => [0, y, z]), face, 1.25, 0.07, 'tab', true);
  return pile;
}

// ---------- hoa văn ----------

/** Vẽ cả hai bên giày; mỗi bên một lần, chữ luôn đọc xuôi. */
function bothSides(x, draw) {
  for (const flip of [false, true]) {
    const X = (a) => (flip ? W - a * PA : a * PA);
    const Y = (b) => UP - b * PB;
    const path = (pts, close) => { x.beginPath(); pts.forEach(([a, b], i) => x[i ? 'lineTo' : 'moveTo'](X(a), Y(b))); if (close) x.closePath(); };
    x.save();
    x.beginPath();
    x.rect(flip ? W / 2 : 0, 0, W / 2, UP + 8);
    x.clip();
    draw({
      X,
      Y,
      fill(pts, color) { path(pts, true); x.fillStyle = color; x.fill(); },
      line(pts, color, w, close = false) { path(pts, close); // nét thẳng
        x.strokeStyle = color; x.lineWidth = w * PB; x.lineJoin = 'round'; x.lineCap = 'round'; x.stroke(); },
      /** Nét lượn: bo tròn ở mỗi mốc. */
      bend(pts, color, w) {
        x.beginPath();
        x.moveTo(X(pts[0][0]), Y(pts[0][1]));
        for (let i = 1; i < pts.length; i++) {
          const [p, q] = [pts[i], pts[i + 1] ?? pts[i]];
          x.quadraticCurveTo(X(p[0]), Y(p[1]), X((p[0] + q[0]) / 2), Y((p[1] + q[1]) / 2));
        }
        x.strokeStyle = color;
        x.lineWidth = w * PB;
        x.lineCap = 'round';
        x.stroke();
      },
      /** Chữ nằm trên đoạn từ p tới q, cao `size` cm. */
      text(str, p, q, size, color, weight = 'italic 800') {
        const [l, r] = X(p[0]) < X(q[0]) ? [p, q] : [q, p];
        const [x0, y0, x1, y1] = [X(l[0]), Y(l[1]), X(r[0]), Y(r[1])];
        x.save();
        x.translate((x0 + x1) / 2, (y0 + y1) / 2);
        x.rotate(Math.atan2(y1 - y0, x1 - x0));
        x.font = `${weight} ${size * PB * 1.35}px ${FONT}`;
        x.textAlign = 'center';
        x.textBaseline = 'middle';
        x.fillStyle = color;
        x.scale(Math.hypot(x1 - x0, y1 - y0) / x.measureText(str).width, 1);
        x.fillText(str, 0, 0);
        x.restore();
      },
    });
    x.restore();
  }
}

/** Tia sét trong khung vuông 0..1, mũi nhọn chĩa xuống phía mũi giày. */
const BOLT = [[0, 1], [0.36, 0.97], [0.5, 0.6], [0.7, 0.67], [1, 0], [0.55, 0.42], [0.33, 0.35]];
const bolt = (a, b, w, h) => BOLT.map(([u, v]) => [a + u * w, b + v * h]);

function chips(x, colors) {
  for (const [k, i] of Object.entries(CHIP)) { x.fillStyle = colors[k]; x.fillRect(i * 120, 890, 110, 80); }
}

/** Tô thành đế: màu theo chỗ, cộng sáng tối của các mặt gọt. */
function midsole(x, name, color) {
  const [w, h] = [512, 48];
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const y = c.getContext('2d');
  const im = y.createImageData(w, h);
  const carve = CARVE[name];
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
    const a = ((i + 0.5) / w) * RIM;
    const r = (j + 0.5) / h;
    const lit = clamp(1 + (carve(a, r - 0.03) - carve(a, r + 0.03)) * 0.9 + (carve(a, r) - 0.05) * 0.32, 0.62, 1.2);
    color(a, r).forEach((v, k) => { im.data[(j * w + i) * 4 + k] = clamp(v * lit, 0, 255); });
    im.data[(j * w + i) * 4 + 3] = 255;
  }
  y.putImageData(im, 0, 0);
  x.drawImage(c, 0, MID[0] - 4, W / 2, MID[1] - MID[0] + 8);
  x.save();
  x.translate(W, 0);
  x.scale(-1, 1);
  x.drawImage(c, 0, MID[0] - 4, W / 2, MID[1] - MID[0] + 8);
  x.restore();
}

const rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
const blend = (a, b, t) => a.map((v, i) => mix(v, b[i], t));

/** Mặt đáy: gân cao su cắt ngang. */
function outsole(x, color, groove) {
  x.fillStyle = color;
  x.fillRect(0, OUT[0] - 4, W, OUT[1] - OUT[0] + 8);
  x.fillStyle = groove;
  for (let a = 1; a < RIM; a += 1.1) x.fillRect(a * PA, OUT[0] - 4, 8, OUT[1] - OUT[0] + 8);
}

/** Mảng trên mu: gọi draw với tọa độ (z, x) tính bằng cm. */
function instep(x, draw) {
  x.save();
  x.beginPath();
  x.rect(TOP.x, TOP.y, 600, TOP.wide * 2 * TOP.px);
  x.clip();
  x.translate(TOP.x - TOP.z0 * TOP.px, TOP.y + TOP.wide * TOP.px);
  x.scale(TOP.px, TOP.px);
  draw();
  x.restore();
}

function eyelets(x, color) {
  x.fillStyle = color;
  for (let k = 0; k < 6; k++) for (const s of [1, -1]) { x.beginPath(); x.arc(12.3 + k * 1.55, s * (1.5 + k * 0.07), 0.17, 0, 7); x.fill(); }
}

function strides3(x) {
  const [ORANGE, INK] = ['#e8591c', '#15171a'];
  x.fillStyle = INK;
  x.fillRect(0, 0, W, UP + 8);
  x.fillStyle = 'rgb(255 255 255 / 0.035)';
  for (let y = 0; y < UP; y += 5) x.fillRect(0, y, W, 2);
  bothSides(x, ({ X, Y, fill, line, text }) => {
    // lỗ lưới sáng màu ở mũi và thân
    for (let r = 0; r < 26; r++) for (let c = 0; c < 26; c++) {
      const [a, b] = [13.6 + c * 0.72 + (r % 2) * 0.36, 1.3 + r * 0.36];
      const show = smooth(13.5, 16.5, a) * (1 - smooth(28.5, 31, a)) * (1 - smooth(5, 9.5, b));
      if (show < 0.05) continue;
      x.fillStyle = `rgb(158 171 174 / ${0.78 * show})`;
      x.beginPath();
      x.ellipse(X(a), Y(b), 0.24 * PA, 0.11 * PB, 0, 0, 7);
      x.fill();
    }
    fill([[24, 0], [32, 0], [32, 1.5], [26, 1.25]], '#0b0c0e');
    // vệt tốc độ rồi tia sét lớn
    for (let k = 0; k < 6; k++) { x.globalAlpha = 0.8 - k * 0.12; line(bolt(11.5 + k * 0.24, 0.2, 5.8, 5.2), ORANGE, 0.06, true); }
    x.globalAlpha = 1;
    fill(bolt(11.2, 0.2, 5.8, 5.2), ORANGE);
    line([[9.3, 5.5], [10.8, 3.4], [8.7, 3.8], [13, 0.2]], '#f4f6f5', 0.17);
    line([[8.7, 5.3], [9.8, 3.9], [7.8, 4.2]], '#f4f6f5', 0.09);
    line([[11.6, 0.35], [8.2, 0.95], [1.2, 2.7]], ORANGE, 0.07);
    text('GOYA STRIDES 3', [8, 1.75], [1.3, 3.45], 0.8, ORANGE);
    text('STRIDE LIFE', [29.6, 0.75], [25.4, 0.72], 0.62, ORANGE);
  });
  const [orange, dark, black] = [rgb('#f2661b'), rgb('#36393e'), rgb('#1d1f23')];
  midsole(x, 'strides3', (a, r) => {
    const front = smooth(8, 17, a);
    const body = blend(dark, orange, front * smooth(mix(0.75, 0.05, smooth(10, 20, a)), mix(1.1, 0.5, smooth(10, 20, a)), r));
    return blend(body, black, Math.max(smooth(29.5, 31.5, a) * smooth(0.9, 0.3, r), smooth(0.93, 1, r) * 0.7));
  });
  for (const s of [1, -1]) { // chữ trên thành đế
    x.save();
    x.translate(s > 0 ? 14.2 * PA : W - 14.2 * PA, MID[0] + 120);
    x.font = `italic 800 46px ${FONT}`;
    x.textAlign = 'center';
    x.fillStyle = '#0f1012';
    x.fillText('StrideMAX', 0, 0, 150);
    x.restore();
  }
  outsole(x, '#1b1d20', '#0c0d0f');
  chips(x, { lace: '#31353b', lining: '#1d1f23', tab: '#17191c', tongue: INK });
  instep(x, () => {
    x.fillStyle = INK;
    x.fillRect(10, -3, 13, 6);
    for (const s of [1, -1]) { x.fillStyle = ORANGE; x.fillRect(11.4, s > 0 ? 1.05 : -2.1, 2.9, 1.05); }
    x.strokeStyle = ORANGE;
    x.lineWidth = 0.07;
    for (let k = 2; k < 6; k++) for (const s of [1, -1]) x.strokeRect(11.95 + k * 1.55, s > 0 ? 1.25 + k * 0.05 : -2 - k * 0.05, 0.8, 0.75);
    x.fillStyle = '#26292d';
    x.fillRect(10.4, -1, 9.6, 2);
    x.fillStyle = '#aeb8b7';
    x.fillRect(20.35, -3, 1.2, 6); // dải phản quang trước dây
    eyelets(x, '#050506');
    x.fillStyle = ORANGE;
    x.fill(new Path2D('M10.7 -0.35 L11.5 0.1 L11.2 0.1 L11.9 0.5 L11.05 0 L11.35 0 Z'));
  });
}

/** Sáu phối màu của Goya Plus, lấy theo ảnh sản phẩm. */
const PLUS = {
  ngoc: { toe: '#f3f6f4', heel: '#37b5a5', sole: '#18a596', line: '#17191c', bolt: '#1f3f77', slash: '#17191c', lace: '#f7f8f6', lining: '#e3ebe7', tongue: '#21877f', out: '#143038' },
  den: { toe: '#1f2225', heel: '#1b1d20', sole: '#1a1c1f', line: '#8b7a6c', bolt: '#3aa9bd', slash: '#4f8f9b', lace: '#1f2225', lining: '#25282c', tongue: '#141619', out: '#0e0f11' },
  xam: { toe: '#b3b9ba', heel: '#8f989a', sole: '#dfe6f3', line: '#4b555a', bolt: '#3fa9b8', slash: '#30383c', lace: '#d3d8d8', lining: '#a9b0b1', tongue: '#7d8789', out: '#37424a' },
  cam: { toe: '#ffc928', heel: '#ee3f1e', sole: '#f3f5fa', line: '#4a5a66', bolt: '#3f9fb0', slash: '#3a2a22', lace: '#d9dedd', lining: '#f0572a', tongue: '#e24a22', out: '#dfe4ea' },
  la: { toe: '#e9dd50', heel: '#557c60', sole: '#eef1f6', line: '#3d5a68', bolt: '#3dbdb4', slash: '#2f3b33', lace: '#dfe4e0', lining: '#5f8468', tongue: '#4a6f58', out: '#c9d3d2' },
  navy: { toe: '#1e5a7a', heel: '#184b66', sole: '#eef2f8', line: '#c4b59a', bolt: '#63c4d3', slash: '#0f2c3d', lace: '#d9e0df', lining: '#1c5370', tongue: '#143f56', out: '#c5d0d8' },
};

function goyaplus(x, tone) {
  const t = PLUS[tone];
  bothSides(x, ({ X, Y, fill, line, bend, text }) => {
    const g = x.createLinearGradient(X(5), 0, X(23), 0);
    g.addColorStop(0, t.heel);
    g.addColorStop(1, t.toe);
    x.fillStyle = g;
    x.fillRect(Math.min(X(0), X(RIM)), 0, W / 2, UP + 8);
    // lưới thoáng khí
    for (let r = 0; r < 60; r++) for (let c = 0; c < 80; c++) {
      const [a, b] = [c * 0.4 + (r % 2) * 0.2, 0.3 + r * 0.3];
      x.fillStyle = r % 2 ? 'rgb(255 255 255 / 0.13)' : 'rgb(0 18 24 / 0.17)';
      x.beginPath();
      x.ellipse(X(a), Y(b), 0.11 * PA, 0.09 * PB, 0, 0, 7);
      x.fill();
    }
    // đường viền chạy từ má giày vòng lên gót, tên hãng nằm giữa
    bend([[18.2, 0.2], [17, 2.2], [16, 3.2], [13.7, 3.5]], t.line, 0.17);
    bend([[9.6, 4], [6.4, 4.3], [4.4, 5.6], [2.4, 6.3], [1.8, 4.6], [2.6, 2.4]], t.line, 0.17);
    text('GOYA', [13.4, 3.52], [9.9, 3.98], 1, t.line);
    line(bolt(9.9, 0.35, 6, 2.5), t.bolt, 0.13, true);
    for (let k = 0; k < 5; k++) {
      const a = 19.4 + k * 1.05;
      const h = 2.6 - k * 0.32;
      x.globalAlpha = 0.95 - k * 0.12;
      fill([[a, 0.7], [a + 0.55, 0.7], [a - 0.25, 0.7 + h], [a - 0.8, 0.7 + h]], t.slash);
    }
    x.globalAlpha = 1;
  });
  const [sole, out] = [rgb(t.sole), rgb(t.out)];
  midsole(x, 'goyaplus', (a, r) => blend(sole, out, Math.max(smooth(29.6, 31, a) * smooth(0.35, 0.7, r), smooth(0.94, 1, r) * 0.6)));
  outsole(x, t.out, 'rgb(0 0 0 / 0.35)');
  chips(x, { lace: t.lace, lining: t.lining, tab: t.heel, tongue: t.tongue });
  instep(x, () => {
    x.fillStyle = t.lace; // nẹp xỏ dây răng cưa
    for (const s of [1, -1]) {
      x.beginPath();
      x.moveTo(10, 0);
      x.lineTo(10, s * 2.6);
      for (let k = 0; k < 7; k++) { x.lineTo(11.5 + k * 1.35, s * 2.75); x.lineTo(12.3 + k * 1.35, s * 1.95); }
      x.lineTo(20.9, 0);
      x.fill();
    }
    x.fillStyle = t.tongue;
    x.fillRect(10.4, -1.05, 9.5, 2.1);
    x.fillStyle = t.lace;
    x.fillRect(10.75, -0.62, 1.05, 1.24);
    x.save();
    x.translate(11.28, 0);
    x.rotate(-Math.PI / 2);
    x.scale(0.01, 0.01);
    x.font = `italic 800 52px ${FONT}`;
    x.textAlign = 'center';
    x.textBaseline = 'middle';
    x.fillStyle = t.bolt;
    x.fillText('GOYA', 0, 0, 100);
    x.restore();
    eyelets(x, '#16191c');
  });
}

const DESIGNS = { strides3, goyaplus };
const moulds = new Map();
let skin = { key: '', map: null }; // chỉ giữ ảnh của đôi đang mang

function paint(name, tone) {
  const key = `${name} ${name === 'goyaplus' ? tone : ''}`;
  if (skin.key !== key) {
    skin.map?.dispose();
    const map = canvas(W, H, (x) => DESIGNS[name](x, tone));
    map.flipY = false;
    skin = { key, map };
  }
  return skin.map;
}

export const shoeMaterial = (name, tone) => new THREE.MeshStandardMaterial({ map: paint(name, tone), roughness: 0.66, side: THREE.DoubleSide, alphaTest: 0.5 });

/**
 * Xỏ đôi giày vào chân. feet: chiếc trái rồi chiếc phải { s: 1 trái | -1 phải, x0, x1, z0, z1 viền bàn chân, leg: các điểm [x, y, z] trên cổ chân (y tính từ mặt đất), foot, toe, shin: số thứ tự xương };
 * ground: mặt đất. Tất cả tính bằng dm như trong mannequin.js.
 */
export function buildShoes(name, feet, ground) {
  if (!moulds.has(name)) moulds.set(name, mould(name));
  const m = moulds.get(name);
  const n = m.P.length / 3;
  const P = new Float32Array(n * 6);
  const N = new Float32Array(n * 6);
  const uv = new Float32Array(n * 4);
  const J = new Uint8Array(n * 8);
  const Q = new Uint8Array(n * 8);
  feet.forEach(({ s, x0, x1, z0, z1, leg, foot, toe, shin }, f) => {
    const k = (z1 - z0 + 0.16) / LENGTH;
    const cx = (x0 + x1) / 2 - s * 0.17 * k;
    // miệng giày nới theo cổ chân người mang: hình bầu dục nhỏ nhất ôm hết các điểm ở ngang mép giày
    const near = leg.map(([x, y, z]) => [((x - cx) / k) * s, y / k, (z - z0 + 0.08) / k]).filter(([x, y, z]) => Math.abs(y - rim(Math.atan2(x * 1.4, z - COLLAR.z))) < 0.9);
    const span = (c) => { const v = near.map((p) => p[c]); return [Math.min(...v), Math.max(...v)]; };
    const [[l, r], [back, front]] = [span(0), span(2)];
    const [slide, mid] = [(l + r) / 2, (back + front) / 2];
    const grow = Math.sqrt(Math.max(...near.map(([x, , z]) => ((x - slide) / (r - l)) ** 2 + ((z - mid) / (front - back)) ** 2)) * 4);
    const wide = (((r - l) / 2) * grow + 0.28) / COLLAR.wide;
    const long = (((front - back) / 2) * grow + 0.28) / COLLAR.long;
    for (let i = 0; i < n; i++) {
      let [x, y, z] = [m.P[i * 3], m.P[i * 3 + 1], m.P[i * 3 + 2]];
      const g = smooth(4.8, 8.6, y) * (1 - smooth(11.5, 18, z));
      const dz = clamp(z - COLLAR.z, -COLLAR.long, COLLAR.long);
      z += g * (mid + dz * long - COLLAR.z - dz);
      x += g * (x * wide + slide - x);
      const o = f * n + i;
      P.set([cx + s * x * k, ground + y * k, z0 - 0.08 + z * k], o * 3);
      N.set([s * m.N[i * 3], m.N[i * 3 + 1], m.N[i * 3 + 2]], o * 3);
      const u = m.U[i * 2];
      uv.set([s < 0 && m.band[i] ? 1 - u : u, m.U[i * 2 + 1]], o * 2);
      const bend = Math.round(255 * smooth(16.5, 23.5, z));
      const lean = Math.round((255 - bend) * 0.4 * smooth(7, 11.5, y));
      J.set([foot, toe, shin, 0], o * 4);
      Q.set([255 - bend - lean, bend, lean, 0], o * 4);
    }
  });
  const both = (list) => [...list, ...list.map((_, i) => list[i - (i % 3) + [0, 2, 1][i % 3]] + n)]; // chiếc phải soi gương nên đảo chiều mặt
  const high = both(m.high);
  return { P, N, J, W: Q, uv, I: new Uint16Array([...high, ...both(m.low)]), full: high.length };
}
