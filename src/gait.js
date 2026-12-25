// Dáng chạy theo số liệu cơ sinh học: góc hông, gối, cổ chân (độ) trong một chu kỳ sải chân.
// Pha 0 = lúc bàn chân chạm đất. Có ba kiểu: đi bộ, chạy bền, nước rút; trộn theo tốc độ.

const GAITS = [
  {
    v: 1.4, stance: 0.62, cycle: 1.45,
    hip: [[0, 27], [0.12, 22], [0.3, 5], [0.5, -12], [0.62, -5], [0.75, 18], [0.87, 30]],
    knee: [[0, 4], [0.14, 18], [0.35, 6], [0.5, 10], [0.62, 38], [0.73, 62], [0.87, 25], [0.96, 3]],
    ankle: [[0, 0], [0.08, -6], [0.3, 6], [0.42, 9], [0.52, -2], [0.62, -20], [0.75, 0], [0.9, 2]],
    arm: [[0, -20], [0.5, 18]],
    elbow: [[0, 14], [0.5, 28]],
    lean: 2, yaw: 4, twist: 5, list: 3, tuck: 6, sweep: 0.97, ahead: 0.54,
    foot: [[0, 20], [0.12, 6], [0.24, 0], [0.55, -1], [0.78, -18], [1, -60]],
  },
  {
    v: 4.5, stance: 0.34, cycle: 2.85,
    hip: [[0, 32], [0.1, 25], [0.2, 8], [0.34, -18], [0.42, -15], [0.55, 10], [0.68, 40], [0.79, 50], [0.9, 43]],
    knee: [[0, 18], [0.13, 41], [0.24, 34], [0.34, 22], [0.45, 52], [0.58, 98], [0.68, 96], [0.8, 58], [0.92, 20]],
    ankle: [[0, 4], [0.16, 23], [0.26, 6], [0.35, -30], [0.5, -12], [0.7, 3], [0.9, 5]],
    arm: [[0.25, 26], [0.75, -48]],
    elbow: [[0.02, 88], [0.25, 104], [0.5, 84], [0.75, 90]],
    lean: 5, yaw: 6, twist: 11, list: 4, tuck: 15, sweep: 0.94, ahead: 0.46,
    foot: [[0, 7], [0.16, 0], [0.45, -1], [0.7, -16], [1, -63]],
  },
  {
    // nước rút: gối nhấc ngang hông đúng lúc chân kia rời đất, hai gối sát nhau lúc chạm đất
    v: 10.2, stance: 0.22, cycle: 4.6,
    hip: [[0, 27], [0.07, 17], [0.15, -3], [0.22, -23], [0.29, -27], [0.38, -14], [0.5, 15], [0.62, 60], [0.72, 80], [0.82, 72], [0.92, 47]],
    knee: [[0, 28], [0.08, 42], [0.16, 34], [0.22, 20], [0.31, 58], [0.41, 108], [0.5, 128], [0.6, 122], [0.71, 92], [0.82, 48], [0.92, 20]],
    ankle: [[0, -15], [0.1, 19], [0.16, 2], [0.23, -33], [0.34, -17], [0.52, 5], [0.75, 9], [0.92, -3]],
    arm: [[0.22, 42], [0.5, -14], [0.72, -76], [0.97, -18]],
    elbow: [[0.02, 84], [0.22, 112], [0.48, 76], [0.72, 96]],
    lean: 6, yaw: 8, twist: 14, list: 5, tuck: 17, sweep: 0.9, ahead: 0.41,
    foot: [[0, -8], [0.25, -5], [0.5, -10], [0.75, -32], [1, -68]],
  },
];

const N = 128;

/** Nội suy Hermite tính sẵn thành bảng. Mặc định tuần hoàn theo chu kỳ; open = chỉ một đoạn 0..1. */
function table(keys, open) {
  const n = keys.length;
  const at = (i) => {
    if (open) return keys[Math.max(0, Math.min(n - 1, i))];
    const w = Math.floor(i / n);
    const [t, v] = keys[i - w * n];
    return [t + w, v];
  };
  const slope = (i) => (at(i + 1)[1] - at(i - 1)[1]) / (at(i + 1)[0] - at(i - 1)[0]);
  const out = new Float32Array(N + 1);
  for (let k = 0; k <= N; k++) {
    let t = k / N;
    if (t < keys[0][0]) t += 1;
    let i = 0;
    while (at(i + 1)[0] <= t && !(open && i === n - 2)) i++;
    const [t0, a] = at(i);
    const [t1, b] = at(i + 1);
    const h = t1 - t0;
    const u = (t - t0) / h;
    const u2 = u * u;
    const u3 = u2 * u;
    out[k] = (2 * u3 - 3 * u2 + 1) * a + (u3 - 2 * u2 + u) * h * slope(i) + (3 * u2 - 2 * u3) * b + (u3 - u2) * h * slope(i + 1);
  }
  return out;
}

const CURVES = ['hip', 'knee', 'ankle', 'arm', 'elbow'];
for (const g of GAITS) {
  for (const c of CURVES) g[c] = table(g[c]);
  g.foot = table(g.foot, true);
}

const look = (tab, p) => {
  const x = (p - Math.floor(p)) * N;
  const i = x | 0;
  return tab[i] + (tab[i + 1] - tab[i]) * (x - i);
};

/** Đổi pha p (chân trụ chiếm phần st) sang pha của một dáng có phần chân trụ là own. */
const warp = (p, st, own) => {
  const u = p - Math.floor(p);
  return u < st ? (u / st) * own : own + ((u - st) / (1 - st)) * (1 - own);
};

/**
 * Bộ trộn dáng cho một tốc độ. Hai dáng kề nhau được căn cho lúc chạm đất và rời đất trùng nhau
 * rồi mới trộn, nhờ vậy tốc độ nằm giữa vẫn ra một dáng chạy liền mạch.
 */
function gaitAt(speed) {
  const i = speed < GAITS[1].v ? 0 : 1;
  const a = GAITS[i];
  const b = GAITS[i + 1];
  const k = Math.max(0, Math.min(1.12, (speed - a.v) / (b.v - a.v)));
  const amp = Math.min(1, speed / 1.2); // dưới tốc độ đi bộ thì thu nhỏ dần về đứng yên
  const mix = (c) => a[c] + (b[c] - a[c]) * k;
  return {
    amp,
    cycle: mix('cycle') * (0.55 + 0.45 * Math.min(1, speed / GAITS[0].v)), sweep: mix('sweep'), ahead: mix('ahead'),
    lean: mix('lean') * amp, yaw: mix('yaw') * amp, twist: mix('twist') * amp, list: mix('list') * amp, tuck: mix('tuck'),
    /** Độ dốc bàn chân lúc chống, x = 0 chạm đất .. 1 rời đất. */
    foot: (x) => (look(a.foot, Math.min(x, 0.9999)) * (1 - k) + look(b.foot, Math.min(x, 0.9999)) * k) * amp,
    curve: (c, p, st) => {
      const x = look(a[c], warp(p, st, a.stance));
      return (x + (look(b[c], warp(p, st, b.stance)) - x) * k) * amp;
    },
  };
}

/**
 * Bước vượt rào, f = 0 rời đất .. 1 chạm đất. lead = chân lăng (qua rào trước, tiếp đất), trail = chân giậm.
 * Rào trong game thấp (0,72 m) nên hai chân chỉ co gọn dưới người, không mở đùi sang ngang như vượt rào cao.
 * Chân lăng: nhấc gối trước rồi mới duỗi cẳng, không duỗi hết. Chân giậm: rời đất xong thì co gót sát mông
 * rồi kéo gối thẳng lên trước. Tay bên chân giậm đưa ra trước, tay kia giữ sau.
 */
const HURDLE = {
  leadHip: [[0, 56], [0.15, 76], [0.32, 82], [0.5, 72], [0.7, 52], [0.87, 37], [1, 29]],
  leadKnee: [[0, 100], [0.15, 90], [0.32, 68], [0.5, 46], [0.7, 30], [0.87, 19], [1, 16]],
  leadAnkle: [[0, 4], [0.3, 8], [0.6, 2], [0.85, -8], [1, -6]],
  trailHip: [[0, -22], [0.15, -13], [0.35, 14], [0.55, 42], [0.75, 60], [0.9, 62], [1, 55]],
  trailKnee: [[0, 18], [0.15, 60], [0.35, 106], [0.55, 122], [0.75, 115], [0.9, 101], [1, 92]],
  trailAnkle: [[0, -30], [0.15, -14], [0.4, 6], [0.7, 10], [1, 4]],
  trailOut: [[0, 0], [0.35, 3], [0.55, 5], [0.75, 3], [1, 0]],
  reachArm: [[0, 32], [0.2, 50], [0.42, 54], [0.65, 34], [0.85, 0], [1, -20]],
  reachElbow: [[0, 86], [0.2, 72], [0.42, 64], [0.65, 72], [0.85, 82], [1, 86]],
  reachOut: [[0, 9], [0.42, 10], [0.65, 16], [0.85, 17], [1, 12]],
  backArm: [[0, -44], [0.2, -48], [0.42, -42], [0.65, -22], [0.85, 4], [1, 14]],
  backElbow: [[0, 92], [0.42, 86], [1, 92]],
  trunk: [[0, 10], [0.2, 17], [0.45, 23], [0.7, 19], [1, 12]],
  open: [[0, 0], [0.3, 0.7], [0.55, 1], [0.8, 0.4], [1, 0]], // khung chậu nâng bên chân giậm
  turn: [[0, 1], [0.4, 1], [0.75, 0], [1, -0.6]], // vai xoay theo tay với
};
for (const c in HURDLE) HURDLE[c] = table(HURDLE[c], true);
export const hurdle = (c, f) => look(HURDLE[c], Math.max(0, Math.min(0.9999, f)));

const RAD = Math.PI / 180;
const TAU = Math.PI * 2;
export const smooth = (x) => x * x * (3 - 2 * x);

/**
 * Bước chạy cho một cơ thể cụ thể (độ dài đùi, cẳng chân, bàn chân...).
 *
 * Hông đi theo quỹ đạo vật lý: rơi tự do lúc cả hai chân rời đất, nén xuống như lò xo lúc chân trụ đỡ người.
 * Chân trụ ghim xuống mặt đường rồi gập gối theo hông; chân lăng đi theo góc khớp mẫu, nắn nhẹ hai đầu
 * cho khớp với lúc rời đất và lúc chạm đất.
 */
export function legs({ thigh, shin, ankleH, ball, hipX }) {
  const limb = thigh + shin;
  const stride = limb / 0.93; // người chân dài bước dài hơn

  /** Gập hông/gối để cổ chân tới đúng điểm (trước z, dưới y) tính từ hông. */
  const ik = (z, y) => {
    const d = Math.min(Math.hypot(z, y), limb * 0.998);
    const knee = Math.PI - Math.acos((thigh * thigh + shin * shin - d * d) / (2 * thigh * shin));
    const h = Math.atan2(z, y) + Math.acos((thigh * thigh + d * d - shin * shin) / (2 * thigh * d));
    return [h / RAD, knee / RAD];
  };

  /** Cổ chân khi bàn chân nằm trên đất: gót lăn xuống, nhấc gót quanh ụ ngón, cuối cùng lăn qua ngón chân. */
  const planted = (bz, pitch) => {
    const c = Math.cos(pitch * RAD);
    const s = Math.sin(pitch * RAD);
    if (pitch > 0) return [bz - ball - 0.05 + 0.05 * c - ankleH * s, ankleH * c + 0.05 * s];
    const q = Math.max(0, -pitch - 32) * RAD;
    const toe = ball * 0.42;
    return [bz - ball * c - ankleH * s + toe * (1 - Math.cos(q)), ankleH * c - ball * s + toe * Math.sin(q)];
  };

  /** Độ dài một chu kỳ (hai bước). Lúc xuất phát bước ngắn mà dồn dập, khoảng 4 bước mỗi giây. */
  const pace = (v, drive) => {
    const c = gaitAt(v).cycle * stride;
    return c + (Math.max(0.9, v / 2) - c) * drive;
  };

  /** landed = pha của chân vừa tiếp đất sau cú nhảy (bỏ trống nếu chạy thường): người lún thêm một nhịp rồi bật lên. */
  function stepper(v, drive, landed = -1) {
    const g = gaitAt(v + Math.max(0, 8.5 - v) * drive);
    const cycle = pace(v, drive);
    const st = Math.min(0.62 - 0.18 * drive, (g.sweep * limb) / cycle);
    const sweep = st * cycle * (v < 1.4 ? g.amp : 1);
    const start = sweep * g.ahead - (0.2 + 0.16 * Math.max(0, 1 - v / 4)) * drive;
    const angles = (t) => [g.curve('hip', t, st) + 2 - 9 * drive, g.curve('knee', t, st) * (1 - 0.2 * drive), g.curve('ankle', t, st)];
    const pitchAt = (t) => g.foot(t / st) - 14 * drive * (1 - t / st);

    // Độ nhún của hông, tính theo thời gian chân trụ (Tc) và thời gian bay (Tf) của mỗi bước.
    const T = Math.min(0.7, cycle / v);
    const Tc = st * T;
    const Tf = Math.max(0, 0.5 - st) * T;
    const dip = (9.8 * Tf * Tc) / TAU;
    const roll = 0.03 * limb * g.amp * Math.max(0, Math.min(1, (st - 0.5) / 0.1)); // đi bộ: cao nhất giữa lúc chống
    const rise = (t) => {
      const u = (t * 2 - Math.floor(t * 2)) / 2;
      if (roll) return (roll * (1 - Math.cos(2 * TAU * (u - st / 2 + 0.25)))) / 2;
      if (u < st) return -dip * Math.sin((Math.PI * u) / st);
      const f = (u - st) * T;
      return 4.9 * f * (Tf - f);
    };
    // Xoay và nghiêng khung chậu làm khớp hông xê dịch: [trước, lên], theo pha của chính chân đó.
    const shift = (t) => [hipX * Math.sin(g.yaw * RAD * Math.cos((t - 0.02) * TAU)), hipX * Math.sin(g.list * RAD * Math.sin((t + 0.03) * TAU))];

    // Chọn độ cao hông để gối lúc chạm đất đúng như mẫu, mà chân trụ vẫn luôn với tới đất.
    const low = (t, d) => {
      const [az, ay] = planted(start - (sweep * t) / st, pitchAt(t));
      const [oz, oy] = shift(t);
      return ay + Math.sqrt(Math.max(0.01, d * d - (az - oz) ** 2)) - oy - rise(t);
    };
    const bent = angles(0)[1] * RAD;
    let base = low(0, Math.sqrt(thigh * thigh + shin * shin + 2 * thigh * shin * Math.cos(bent)));
    for (let i = 1; i <= 12; i++) base = Math.min(base, low((st * i) / 12.001, 0.99 * limb));

    base -= (0.035 + 0.08 * Math.max(0, 1 - v / 4)) * limb * drive; // mới bật khỏi bàn đạp thì hông còn thấp, nâng dần theo từng bước

    const soak = (landed * T) / 0.05;
    const sink = landed >= 0 && landed < st ? 0.045 * soak * Math.exp(1 - soak) * (1 - landed / st) : 0;

    const stance = (t, low = 0) => {
      const [az, ay] = planted(start - (sweep * t) / st, pitchAt(t));
      const [oz, oy] = shift(t);
      const [h, k] = ik(az - oz, base + rise(t) - low + oy - ay);
      return [h, k, pitchAt(t) - h + k];
    };
    // Độ lệch góc khớp giữa chân ghim đất và mẫu ở hai đầu pha lăng: vị trí và vận tốc, cho hông, gối, cổ chân.
    const swing = 1 - st;
    const e = 0.003;
    const gap = [[st - 1e-4, st - 1e-4 - e], [0, e]].map(([t, t2], end) => {
      const [s0, s1, f0, f1] = [stance(t), stance(t2), angles(end ? 1 - 1e-6 : t), angles(end ? e : t2)];
      return [0, 1, 2].map((c) => [s0[c] - f0[c], ((s1[c] - s0[c] - f1[c] + f0[c]) / (t2 - t)) * swing * [[0.45, 0.12, 0.2], [1, 0.1, 0.2]][end][c]]);
    });

    return {
      g, cycle, st,
      height: (t) => base + rise(t) - sink,
      /** Góc [hông, gối, cổ chân] của một chân tại pha t. */
      leg(t) {
        const u = t - Math.floor(t);
        if (u < st) return stance(u, sink);
        const f = angles(u);
        const w = (u - st) / swing;
        const m = smooth(w);
        const q = f.map((x, c) => x + gap[0][c][0] * (1 - m) + gap[1][c][0] * m + gap[0][c][1] * w * (1 - w) ** 5 - gap[1][c][1] * (1 - w) * w ** 5);
        q[1] = Math.max(3, q[1]);
        // Chân lăng phải nhấc khỏi mặt đường: nếu mũi hay gót sắp quẹt đất thì co chân lên một chút.
        const pitch = q[0] - q[1] + q[2];
        const [s1, s2, p] = [q[0] * RAD, (q[0] - q[1]) * RAD, pitch * RAD];
        const down = thigh * Math.cos(s1) + shin * Math.cos(s2);
        const sole = base + rise(t) - sink + shift(u)[1] - down - ankleH * Math.cos(p) - Math.max(0.05 * Math.sin(p), -ball * Math.sin(p));
        const miss = 0.09 * w * (1 - w) - sole;
        if (miss <= 0) return q;
        const [h, k] = ik(thigh * Math.sin(s1) + shin * Math.sin(s2), down - (miss * miss) / (miss + 0.006));
        return [h, k, pitch - h + k];
      },
    };
  }

  return { ik, pace, stepper };
}
