import { fmtTime } from './hud.js';
import { GOALS } from './me.js';
import { RACE_DAY } from './weather.js';

const DISTANCES = {
  '5k': { km: 5, weekly: 7, long: 3, shortBlock: 2, peak: 8, taper: [0.5] },
  '10k': { km: 10, weekly: 13, long: 5, shortBlock: 3, peak: 13, taper: [0.48] },
  hm: { km: 21.0975, weekly: 23, long: 9, shortBlock: 5, peak: 20, taper: [0.42, 0.67] },
  fm: { km: 42.195, weekly: 35, long: 15, shortBlock: 9, peak: 30, taper: [0.40, 0.58, 0.76] },
};
const RUN_DAYS = { 3: [1, 3, 6], 4: [0, 2, 4, 6], 5: [0, 1, 3, 4, 6] };
const WEEKS = [4, 8, 12, 16];
const DEFAULTS = { weeks: 12, distance: 'fm', date: RACE_DAY, weekly: null, long: null, days: 4 };
const roundHalf = (km) => Math.floor(km * 2 + 1e-6) / 2;
const vi = new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 1 });
const dates = new Intl.DateTimeFormat('vi-VN', { day: 'numeric', month: 'numeric', timeZone: 'UTC' });
const days = new Intl.DateTimeFormat('vi-VN', { weekday: 'long', day: 'numeric', month: 'numeric', timeZone: 'UTC' });
const plusDays = (date, n) => new Date(date.getTime() + n * 86400000);
const kmText = (km) => `${vi.format(km)} km`;

function dayOf(value) {
  if (!/^\d{4}-\d\d-\d\d$/.test(value)) return null;
  const at = new Date(`${value}T00:00:00Z`);
  return Number.isFinite(at.getTime()) && at.toISOString().slice(0, 10) === value ? at : null;
}

/** Khung gợi ý tính từ khối lượng người dùng đã duy trì và ngày họ chọn. */
export function buildTraining(input, me) {
  const target = Object.hasOwn(DISTANCES, input.distance) ? DISTANCES[input.distance] : null;
  const race = dayOf(input.date);
  if (!target || !race || !WEEKS.includes(input.weeks) || !Object.hasOwn(RUN_DAYS, input.days)) return null;
  const { weekly, long, weeks } = input;
  if (![weekly, long].every(Number.isFinite) || weekly < 0 || long < 0 || weekly > 200 || long > Math.min(60, weekly)) return null;
  const shorter = Math.max(0, (12 - weeks) / 8);
  const base = { weekly: Math.ceil(target.weekly + 1.7 * target.shortBlock * shorter), long: Math.ceil(target.long + target.shortBlock * shorter) };
  const raceReady = weekly >= base.weekly && long >= base.long;
  const walkRun = weekly < 4 || long < 1.5;
  const slots = RUN_DAYS[walkRun ? 3 : input.days];
  const pace = Math.round(me.pace * (target.km / GOALS[me.goal].km) ** 0.06);
  const start = plusDays(race, 1 - weeks * 7);
  const rows = [];
  let peak = 0, peakLong = 0;

  for (let i = 0; i < weeks; i++) {
    const left = weeks - 1 - i;
    const taper = raceReady ? target.taper[left] : undefined;
    const build = 1 + Math.min(raceReady ? 0.24 : 0.12, i * 0.022);
    const lighten = i % 4 === 3 && left > target.taper.length;
    const volume = roundHalf(taper === undefined ? weekly * build * (lighten ? 0.84 : 1) : peak * taper);
    const raceWeek = left === 0 && raceReady;
    const longest = raceWeek ? 0 : roundHalf(Math.min(
      target.peak, volume * 0.48, taper === undefined ? long * (build + Math.min(0.08, i * 0.01)) : peakLong * taper,
    ));
    if (taper === undefined) {
      peak = Math.max(peak, volume);
      peakLong = Math.max(peakLong, longest);
    }
    const other = slots.length - 1;
    const share = (volume - longest) / other;
    const sessions = [];
    const first = plusDays(start, i * 7);
    for (let day = 0; day < 7; day++) {
      const at = plusDays(first, day);
      if (day === 6 && raceWeek) {
        sessions.push({ at, kind: 'race', label: 'Ngày giải', km: target.km, detail: `Pace tham khảo ${fmtTime(pace, true)}/km. Giữ nhịp theo sức và điều kiện ngày chạy.` });
      } else if (!slots.includes(day)) {
        sessions.push({ at, kind: 'rest', label: 'Nghỉ', km: 0, detail: '' });
      } else if (walkRun) {
        sessions.push({ at, kind: 'base', label: 'Đi bộ xen chạy nhẹ', km: 0, detail: '15–20 phút thoải mái. Chạy đoạn ngắn khi còn nói chuyện dễ, chuyển sang đi bộ khi cần.' });
      } else if (day === 6) {
        sessions.push({ at, kind: 'long', label: 'Chạy dài nhẹ', km: longest, detail: 'Giữ sức đủ để nói được câu trọn vẹn.' });
      } else {
        const index = slots.indexOf(day);
        const today = roundHalf((index + 1) * share) - roundHalf(index * share);
        const atPace = !lighten && raceReady && index === 1 && today >= 4 ? Math.min(roundHalf(today / 3), taper === undefined ? 4 : 2) : 0;
        sessions.push({
          at, kind: atPace ? 'pace' : 'easy', label: atPace ? 'Tập nhịp mục tiêu' : 'Chạy nhẹ', km: today,
          detail: atPace ? `Trong ${kmText(today)} có ${kmText(atPace)} ở pace ${fmtTime(pace, true)}/km khi thấy vừa sức. Phần còn lại chạy nhẹ.` : '',
        });
      }
    }
    const phase = !raceReady ? 'Xây nền' : raceWeek ? 'Tuần giải' : taper !== undefined ? 'Giảm tải' : lighten ? 'Tuần nhẹ' : 'Duy trì và làm quen pace';
    const total = sessions.reduce((sum, item) => sum + (item.kind === 'race' ? 0 : item.km), 0);
    rows.push({ first, last: plusDays(first, 6), phase, total, longest: walkRun ? 0 : longest, sessions });
  }
  return { start, race, raceReady, walkRun, base, target, pace, rows };
}

export function bindTraining(store) {
  const form = document.getElementById('trainingForm');
  const output = document.getElementById('trainingResult');
  const summary = document.getElementById('trainingSummary');
  const saved = { ...DEFAULTS, ...store.training };
  for (const [name, value] of Object.entries(saved)) if (form.elements.namedItem(name)) form.elements.namedItem(name).value = value ?? '';

  const show = (plan) => {
    summary.textContent = plan.raceReady
      ? `Pace giải tham khảo ${fmtTime(plan.pace, true)}/km theo hồ sơ chạy. Tổng km tuần bên dưới là phần tập, tách riêng cự ly ngày giải.`
      : `Lịch xây nền tới ngày ${dates.format(plan.race)}. Khung chuẩn bị giải này giả định bạn đã duy trì khoảng ${plan.base.weekly} km/tuần và chạy dài ${plan.base.long} km. Các tuần bên dưới tính từ khối lượng bạn đang chạy.`;
    output.innerHTML = plan.rows.map((week, i) => `
      <details ${i === 0 ? 'open' : ''}>
        <summary><b>Tuần ${i + 1} · ${dates.formatRange(week.first, week.last)}</b>
          <span>${week.phase} · ${plan.walkRun ? '3 buổi đi bộ xen chạy' : kmText(week.total)}${week.longest ? ` · Dài ${kmText(week.longest)}` : ''}</span></summary>
        <ul>${week.sessions.map((s) => `<li data-kind="${s.kind}"><time datetime="${s.at.toISOString().slice(0, 10)}">${days.format(s.at)}</time>
          <div><strong>${s.label}${s.km ? ` · ${s.kind === 'race' ? kmText(plan.target.km) : kmText(s.km)}` : ''}</strong>${s.detail ? `<p>${s.detail}</p>` : ''}</div></li>`).join('')}</ul>
      </details>`).join('');
    output.hidden = false;
  };
  const render = () => {
    if (!store.training) return;
    const plan = buildTraining(store.training, store.me);
    if (plan) show(plan);
  };
  form.addEventListener('input', () => { form.elements.long.setCustomValidity(''); });
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    const { weeks, distance, date, weekly, long, days } = Object.fromEntries(new FormData(form));
    const input = { weeks: +weeks, distance, date, weekly: +weekly, long: +long, days: +days };
    const plan = buildTraining(input, store.me);
    if (!plan) {
      form.elements.long.setCustomValidity('Buổi dài nhất cần nằm trong tổng km bạn chạy trong tuần.');
      form.elements.long.reportValidity();
      return;
    }
    store.training = input;
    store.save();
    show(plan);
    summary.focus();
  });
  return render;
}
