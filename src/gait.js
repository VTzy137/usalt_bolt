// Dáng chạy theo số liệu cơ sinh học: góc hông, gối, cổ chân (độ) trong một chu kỳ sải chân.
// Pha 0 = lúc bàn chân chạm đất. Có ba kiểu: đi bộ, chạy bền, nước rút; trộn theo tốc độ.

const GAITS = [
  {
    v: 1.4, stance: 0.62, cycle: 1.45,
    hip: [[0, 27], [0.12, 22], [0.3, 5], [0.5, -12], [0.62, -5], [0.75, 18], [0.87, 30]],
    knee: [[0, 4], [0.14, 18], [0.35, 6], [0.5, 10], [0.62, 38], [0.73, 62], [0.87, 25], [0.96, 3]],
    ankle: [[0, 0], [0.08, -6], [0.3, 6], [0.47, 11], [0.62, -18], [0.75, 0], [0.9, 2]],
    arm: [[0, -20], [0.5, 18]],
    elbow: [[0, 14], [0.5, 28]],
    lean: 2, yaw: 4, twist: 5, list: 3, tuck: 6,
  },
  {
    v: 4.5, stance: 0.34, cycle: 2.9,
    hip: [[0, 32], [0.1, 25], [0.2, 8], [0.34, -18], [0.42, -15], [0.55, 10], [0.68, 40], [0.79, 50], [0.9, 43]],
    knee: [[0, 14], [0.13, 40], [0.24, 33], [0.34, 17], [0.45, 52], [0.58, 98], [0.68, 96], [0.8, 58], [0.92, 17]],
    ankle: [[0, 4], [0.16, 23], [0.27, 8], [0.35, -26], [0.5, -12], [0.7, 3], [0.9, 5]],
    arm: [[0.25, 26], [0.75, -48]],
    elbow: [[0.02, 88], [0.25, 104], [0.5, 84], [0.75, 90]],
    lean: 5, yaw: 6, twist: 11, list: 4, tuck: 15,
  },
  {
    // nước rút: gối nhấc ngang hông đúng lúc chân kia rời đất, hai gối sát nhau lúc chạm đất
    v: 10.2, stance: 0.22, cycle: 4.7,
    hip: [[0, 31], [0.07, 20], [0.15, -3], [0.22, -23], [0.29, -27], [0.38, -14], [0.5, 15], [0.62, 60], [0.72, 80], [0.82, 72], [0.92, 47]],
    knee: [[0, 18], [0.08, 35], [0.16, 28], [0.22, 17], [0.31, 58], [0.41, 108], [0.5, 128], [0.6, 122], [0.71, 90], [0.82, 45], [0.91, 17]],
    ankle: [[0, -4], [0.1, 20], [0.16, 5], [0.23, -31], [0.34, -15], [0.52, 5], [0.75, 9], [0.92, 2]],
    arm: [[0.22, 42], [0.5, -14], [0.72, -76], [0.97, -18]],
    elbow: [[0.02, 84], [0.22, 112], [0.48, 76], [0.72, 96]],
    lean: 6, yaw: 8, twist: 14, list: 5, tuck: 17,
  },
];

const N = 128;

/** Nội suy Hermite tuần hoàn, tính sẵn thành bảng. */
function table(keys) {
  const n = keys.length;
  const at = (i) => {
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
    while (at(i + 1)[0] <= t) i++;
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
for (const g of GAITS) for (const c of CURVES) g[c] = table(g[c]);

const look = (tab, p) => {
  const x = (p - Math.floor(p)) * N;
  const i = x | 0;
  return tab[i] + (tab[i + 1] - tab[i]) * (x - i);
};

/** Bộ trộn dáng cho một tốc độ: hàm lấy góc theo pha và các hằng số đi kèm. */
export function gaitAt(speed) {
  const i = speed < GAITS[1].v ? 0 : 1;
  const a = GAITS[i];
  const b = GAITS[i + 1];
  const k = Math.max(0, Math.min(1.12, (speed - a.v) / (b.v - a.v)));
  const amp = Math.min(1, speed / 1.2); // dưới tốc độ đi bộ thì thu nhỏ dần về đứng yên
  const mix = (c) => a[c] + (b[c] - a[c]) * k;
  return {
    amp,
    stance: mix('stance'), cycle: mix('cycle'), lean: mix('lean') * amp, yaw: mix('yaw') * amp, twist: mix('twist') * amp, list: mix('list') * amp, tuck: mix('tuck'),
    curve: (c, p) => (look(a[c], p) + (look(b[c], p) - look(a[c], p)) * k) * amp,
  };
}
