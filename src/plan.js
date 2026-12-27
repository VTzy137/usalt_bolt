import { GOALS, subOf, subText } from './me.js';
import { RACES } from './races.js';
import { START_HOUR, clockText } from './times.js';
import { LIMITS, RAINS, cleanCast, degrees, rainWord, slowdown, weatherAt } from './weather.js';

// Kế hoạch chạy 42 km Bắc Ninh Legacy: từ mục tiêu, thời tiết và kiểu phân sức tính ra pace, giờ tới từng chỗ, lúc nào ăn gel, uống nước.
// Đây là ước tính để tham khảo. Các con số nằm hết trong file này và src/weather.js.

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const { km: KM, stations: WATER, cots: COTS } = RACES.bnwalk;
const STEP = 100; // mét
const N = Math.ceil((KM * 1000) / STEP);
const WALK = 40; // mét đi bộ ở mỗi trạm uống nước
const WALK_V = 1.6; // m/s
const CUP = 150; // ml mỗi lần uống
const MOST_GELS = 6;

/** curve: [km, hệ số pace so với mức trung bình], trên 1 là chậm hơn. */
export const STYLES = {
  deu: { name: 'Đều sức', curve: [[0, 1.03], [2, 1.004], [30, 1], [38, 1], [42.2, 0.98]], say: 'Hai km đầu chậm một chút cho ấm người và thoát chỗ đông, rồi giữ một mức gắng sức tới km 38.' },
  cuoi: { name: 'Chậm đầu, nhanh cuối', curve: [[0, 1.045], [5, 1.02], [15, 1.005], [30, 0.99], [42.2, 0.965]], say: 'Năm km đầu ghìm lại, từ km 30 còn sức thì nhanh dần.' },
  antoan: { name: 'An toàn, đi bộ qua trạm', curve: [[0, 1.02], [8, 1], [30, 0.995], [42.2, 1]], say: `Ở mỗi trạm có uống nước thì đi bộ khoảng ${WALK} m cho uống được hết cốc, nhịp tim cũng hạ bớt.` },
};
const AIMS = ['giu', 'troi'];
const SOURCES = ['tay', 'dubao'];

export const PREP = { style: 'goiy', aim: 'giu', src: 'tay', temp: 14, hum: 85, rain: 'khong', cast: null };

/** Lựa chọn đọc từ máy ra có thể cũ hoặc hỏng. */
export function cleanPrep(raw) {
  const p = { ...PREP, cast: cleanCast(raw?.cast) };
  if (STYLES[raw?.style]) p.style = raw.style;
  if (AIMS.includes(raw?.aim)) p.aim = raw.aim;
  if (RAINS.some(([k]) => k === raw?.rain)) p.rain = raw.rain;
  if (SOURCES.includes(raw?.src) && (raw.src !== 'dubao' || p.cast)) p.src = raw.src;
  for (const k in LIMITS) if (Number.isFinite(raw?.[k])) p[k] = clamp(Math.round(raw[k]), LIMITS[k][0], LIMITS[k][1]);
  return p;
}

/** Pace marathon ứng với mục tiêu đang đặt. Nhắm 10K, HM thì đổi sang 42 km theo công thức Riegel (số mũ 1,06). */
export const marathonPace = (me) => me.pace * (KM / GOALS[me.goal].km) ** 0.06;

function curveAt(curve, km) {
  for (let i = 1; i < curve.length; i++) {
    const [[a, p], [b, q]] = [curve[i - 1], curve[i]];
    if (km <= b) return p + ((q - p) * (km - a)) / (b - a);
  }
  return curve.at(-1)[1];
}

/** Nên phân sức kiểu nào, vì sao. */
function advise(pace, hard) {
  if (hard >= 3) return ['antoan', 'Trời này làm chậm đáng kể. Đi bộ ngắn qua trạm để uống đủ và giữ sức cho nửa sau.'];
  if (pace > 400) return ['antoan', 'Chạy hơn 4 tiếng rưỡi thì uống đủ và không hụt sức quan trọng hơn vài phút ở trạm.'];
  if (pace > 300) return ['cuoi', 'Lỗi hay gặp nhất là chạy hăng lúc đầu rồi đuối sau km 30. Ghìm lại đoạn đầu thì đỡ.'];
  return ['deu', 'Nhắm giờ nhanh thì chia đều sức là tiết kiệm nhất, chỉ chừa hai km đầu để vào nhịp.'];
}

export function makePlan(me, prep) {
  const sky = (hour) => weatherAt(prep, hour);
  const base = marathonPace(me);
  const plain = base * KM; // giây, nếu trời khô mát
  let hard = 0; // chậm đi trung bình bao nhiêu phần trăm
  for (let i = 0; i < 40; i++) hard += slowdown(sky(START_HOUR + (plain * (i + 0.5)) / 40 / 3600)) / 40;
  const [best, why] = advise(base, hard);
  const style = prep.style === 'goiy' ? best : prep.style;
  const { curve } = STYLES[style];
  const goal = prep.aim === 'troi' ? plain * (1 + hard / 100) : plain;

  // uống bao nhiêu một giờ: trời mát, người nhẹ thì ít
  const start = sky(START_HOUR);
  const fluid = Math.round(clamp(400 + (start.temp - 12) * 25 + (me.weight - 60) * 4, 400, 800) / 50) * 50;
  const gapT = (CUP / fluid) * 3600;
  const drinks = [];
  for (const k of WATER) if (k >= 3 && k < 40 && k * base - (drinks.at(-1) ?? -1e9) * base >= gapT * 0.85) drinks.push(k);
  const walks = style === 'antoan' ? drinks : [];
  const walkOffsets = new Map(walks.map((k) => {
    const s = Math.round(k * 1000);
    return [Math.floor(s / STEP), s % STEP];
  }));

  // tìm mức pace nền sao cho tổng giờ khớp mục tiêu; trời đổi theo giờ nên phải tính lặp vài lượt
  const t = new Float64Array(N + 1);
  const pace = new Float64Array(N);
  let level = base;
  for (let round = 0; round < 6; round++) {
    let rest = 0;
    for (let i = 0; i < N; i++) {
      const km = Math.min((i + 0.5) * STEP, KM * 1000 - 1) / 1000;
      const len = Math.min(STEP, KM * 1000 - i * STEP) / 1000;
      pace[i] = level * curveAt(curve, km) * (1 + (slowdown(sky(START_HOUR + t[i] / 3600)) - hard) / 100);
      const stop = walkOffsets.has(i) ? WALK / WALK_V - WALK * pace[i] / 1000 : 0;
      rest += stop;
      t[i + 1] = t[i] + pace[i] * len + stop;
    }
    level *= (goal - rest) / (t[N] - rest);
  }

  const total = t[N];
  const timeAt = (s) => {
    const metres = clamp(s, 0, KM * 1000);
    const i = Math.floor(metres / STEP);
    const offset = metres - i * STEP;
    const walked = clamp(offset - (walkOffsets.get(i) ?? Infinity), 0, WALK);
    return t[i] + (offset - walked) * pace[i] / 1000 + walked / WALK_V;
  };
  const hourAt = (s) => START_HOUR + timeAt(s) / 3600;
  const paceAt = (s) => pace[clamp(Math.floor(s / STEP), 0, N - 1)];
  const distanceAt = (sec) => {
    if (sec <= 0) return 0;
    if (sec >= total) return KM * 1000;
    let i = 0, end = N;
    while (end - i > 1) {
      const middle = Math.floor((i + end) / 2);
      if (t[middle] > sec) end = middle;
      else i = middle;
    }
    const elapsed = sec - t[i];
    const startWalk = walkOffsets.get(i) ?? Infinity;
    const speed = 1000 / pace[i];
    const untilWalk = startWalk / speed;
    if (elapsed <= untilWalk) return i * STEP + elapsed * speed;
    const after = elapsed - untilWalk;
    return i * STEP + startWalk + Math.min(WALK, after * WALK_V) + Math.max(0, after - WALK / WALK_V) * speed;
  };
  const kmAt = (sec) => distanceAt(sec) / 1000;
  const walking = (s) => {
    const i = Math.floor(s / STEP);
    const start = walkOffsets.get(i);
    return start !== undefined && s - i * STEP >= start && s - i * STEP < start + WALK;
  };

  // gel: gói đầu sau khoảng 40 phút, rồi cách nhau chừng đó, gói cuối trước đích ít nhất 25 phút; ăn ở trạm để có nước uống kèm
  const n = clamp(Math.round((total / 60 - 65) / 40) + 1, 1, MOST_GELS);
  const gels = Array.from({ length: n }, (_, i) => {
    const want = kmAt(60 * (40 + (n > 1 ? ((total / 60 - 65) * i) / (n - 1) : 0)));
    return WATER.reduce((a, k) => (Math.abs(k - want) < Math.abs(a - want) ? k : a));
  });

  const splits = [];
  for (let a = 0; a < KM; a += 5) {
    const b = Math.min(KM, a + 5);
    const run = timeAt(b * 1000) - timeAt(a * 1000);
    splits.push({ a, b, pace: run / (b - a), time: timeAt(b * 1000), hour: hourAt(b * 1000), sky: sky(hourAt(((a + b) / 2) * 1000)) });
  }
  const cuts = COTS.map(([km, close]) => {
    const [h, m] = close.split(':').map(Number);
    return { km, close, hour: hourAt(km * 1000), spare: Math.round((h + m / 60 - hourAt(km * 1000)) * 60) };
  });
  return {
    style, best, why, hard, goal, total, mean: total / KM, finish: START_HOUR + total / 3600, easy: plain * (1 + hard / 100), plain, fluid, drinks, walks, gels, splits, cuts,
    timeAt, distanceAt, hourAt, paceAt, kmAt, skyAt: (s) => sky(hourAt(s)), sky, walking,
    motionPaceAt: (s) => walking(s) ? 1000 / WALK_V : paceAt(s),
    tips: tips(me, { start, gels, kmAt, sky, total }),
  };
}

const vi = (km) => String(Math.round(km * 10) / 10).replace('.', ',');

/** Những điều đáng nhớ, tùy trời và tùy người. */
function tips(me, { start, gels, kmAt, sky, total }) {
  const out = [];
  const rains = Array.from({ length: 9 }, (_, i) => sky(START_HOUR + (total * i) / 8 / 3600).rain);
  const wet = Math.max(...rains);
  const km = (hour) => kmAt((hour - START_HOUR) * 3600);
  if (me.goal !== 'fm') out.push(`Mục tiêu đang đặt là ${GOALS[me.goal].name} sub ${subText(subOf(me.goal, me.pace))}. Với 42 km, kế hoạch đổi sang mức tương đương. Muốn đặt thẳng thì kéo thanh "Về đích dưới".`);
  if (START_HOUR + total / 3600 > 5.75) out.push(`Trời tối hẳn tới khoảng 5:45, lúc đó đang ở km ${vi(km(5.75))}. Đoạn này nhìn kỹ gờ giảm tốc, chân rào, vũng nước.${START_HOUR + total / 3600 > 6.58 ? ` Mặt trời mọc khoảng 6:35, tới km ${vi(km(6.58))}.` : ''}`);
  else out.push('Về đích lúc trời còn tối. Nhìn kỹ gờ giảm tốc, chân rào, vũng nước.');
  if (start.temp < 12) out.push(`${degrees(start.temp)} lúc xuất phát là lạnh khi đứng chờ. Khoác áo mưa giấy hoặc áo cũ, chạy ấm người rồi bỏ.`);
  else if (start.temp >= 20) out.push('Trời nóng ẩm: uống từ trạm đầu, dội nước lên đầu, gáy. Chóng mặt hoặc nổi gai ốc thì dừng lại và báo y tế.');
  else out.push('Trời mát, hợp chạy. Mặc như lúc tập, ống tay là đủ cho đoạn chờ và mấy km đầu.');
  if (wet >= 2.5) out.push('Mưa to: bước ngắn ở chỗ cua, tránh vạch sơn và nắp cống. Bôi vaseline ở bàn chân, nách, bẹn; đội mũ lưỡi trai cho đỡ tạt mắt. Kế hoạch không trừ giờ vì mưa, nên chừa sẵn vài phút, nhất là khi trời lạnh.');
  else if (wet >= 0.05) out.push('Có mưa nhẹ: mũ lưỡi trai và vaseline ở chỗ dễ cọ xát. Vạch sơn, nắp cống trơn hơn mặt đường.');
  if (me.gels < gels.length) out.push(`Kế hoạch cần ${gels.length} gói gel, đang mang ${me.gels}.`);
  if (me.shoes === 'strides3') out.push('Goya Strides 3 được hãng ghi hợp cự ly 0 tới 15 km. Định mang chạy 42 km thì thử trước ở bài chạy dài.');
  out.push('Giày, gel, đồ mặc nào cũng nên dùng thử trong bài chạy dài trước, đừng để ngày chạy mới thử lần đầu.');
  return out;
}

/** "14°C, mưa nhỏ" */
export const skyText = (s) => s.label ?? `${degrees(s.temp)}, ${rainWord(s.rain)}`;

export function makeCoursePlan(me, event) {
  const mean = me.pace * (event.km / GOALS[me.goal].km) ** 0.06;
  return {
    mean, total: mean * event.km, timeAt: (s) => s * mean / 1000, paceAt: () => mean,
    splits: [], gels: [], walking: () => false, sky: () => ({ rain: 0, label: 'Ánh sáng theo giờ' }),
    solar: event.solar,
  };
}
/** Một dòng cho nút ở màn hình chính. */
export function planLine(plan) {
  return `Xuất phát ${clockText(START_HOUR)}, về đích ${clockText(plan.finish)} · ${skyText(plan.sky(START_HOUR))}`;
}
