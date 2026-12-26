import { massRange } from './mannequin.js';

// Hồ sơ người chơi: những gì chỉnh được, giá trị mặc định, vài mẫu dựng sẵn và ảnh hưởng của đồ đang mang lên cách chạy.

/** [mã, tên hiển thị, chú thích] cho từng mục chọn. */
export const CHOICES = {
  sex: [['nam', 'Nam'], ['nu', 'Nữ']],
  face: [[0, 'Trái xoan'], [1, 'Tròn'], [2, 'Vuông'], [3, 'Dài'], [4, 'Cằm thon'], [5, 'Gò má cao']],
  eye: [[0, 'Hai mí'], [1, 'Một mí'], [2, 'To tròn']],
  nose: [[0, 'Vừa'], [1, 'Cao'], [2, 'Bè']],
  mouth: [[0, 'Vừa'], [1, 'Mỏng'], [2, 'Đầy']],
  brow: [[0, 'Tự nhiên'], [1, 'Mảnh'], [2, 'Rậm']],
  hair: [
    ['cua', 'Đầu cua'], ['short01', 'Ngắn tơi'], ['short02', 'Mái bằng'], ['short03', 'Mái lệch'], ['short04', 'Vuốt ngược'],
    ['ponytail01', 'Đuôi ngựa'], ['braid01', 'Tết bím'], ['bob02', 'Bob mảnh'], ['bob01', 'Bob dày'], ['long01', 'Dài xõa'],
  ],
  top: [['balo', 'Ba lỗ'], ['phong', 'Áo phông'], ['dai', 'Tay dài']],
  pants: [['dui', 'Quần đùi'], ['lung', 'Bó lửng'], ['dai', 'Bó dài']],
  pattern: [['plain', 'Trơn'], ['panel', 'Viền sườn'], ['band', 'Vạch ngang'], ['sash', 'Vạch chéo'], ['split', 'Hai nửa']],
  arms: [['khong', 'Không'], ['ong', 'Ống tay chống nắng']],
  hat: [['khong', 'Không'], ['luoitrai', 'Mũ lưỡi trai'], ['nua', 'Mũ nửa đầu'], ['bangdo', 'Băng đô']],
  glasses: [['khong', 'Không'], ['co', 'Kính thể thao']],
  shoes: [
    ['tap', 'Giày tập êm', 'Đỡ mỏi: tăng tốc tốn ít thể lực hơn 12%.'],
    ['carbon', 'Đế carbon', 'Đế dày, nảy: chạy đều nhanh hơn 2%, tăng tốc nhanh hơn 3%, nhưng tốn thể lực hơn 5%.'],
    ['mong', 'Mỏng nhẹ', 'Hợp cự ly ngắn: tăng tốc nhanh hơn 4%, tốn thể lực hơn 8%.'],
    ['trail', 'Đế gai', 'Bám chắc: vấp rào, cọc tiêu ít bị mất đà.'],
    ['strides3', 'Goya Strides 3', '250 g một chiếc, hãng ghi hợp chạy tập hằng ngày, cự ly 0–15 km. Trong game tính như giày tập êm.'],
    ['goyaplus', 'Goya Plus', 'Trong game tính như giày tập êm.'],
  ],
  plusTone: [['ngoc', 'Trắng ngọc'], ['den', 'Đen'], ['xam', 'Xám'], ['cam', 'Cam vàng'], ['la', 'Xanh lá vàng'], ['navy', 'Xanh navy']],
  socks: [['thap', 'Cổ thấp'], ['co', 'Cổ lửng'], ['cao', 'Tất bó bắp chân']],
  watch: [['khong', 'Không'], ['tron', 'Mặt tròn'], ['vuong', 'Mặt vuông'], ['fit4', 'Huawei Watch Fit 4']],
  fitTone: [['den', 'Dây đen'], ['hong', 'Dây hồng'], ['trang', 'Dây trắng'], ['xam', 'Dây xám']],
  goal: [['10k', '10K'], ['hm', 'Bán marathon'], ['fm', 'Marathon']],
};

const CLOTH = ['#f7cf1d', '#ff6a3d', '#d5202f', '#e84a78', '#8f5fd6', '#2f8fe0', '#17a38a', '#d9f53b', '#f6f3ea', '#17191a'];
export const COLORS = {
  skin: ['#fff6ee', '#f8e2cf', '#ecc9ab', '#d9ad88', '#bd8d68'],
  hairColor: ['#17120f', '#2a1a12', '#4a2c1b', '#7a4a2a', '#8f8a84'],
  color: CLOTH, trim: CLOTH, armColor: CLOTH, shoeColor: CLOTH, hatColor: CLOTH, beltColor: CLOTH,
  pantsColor: ['#17191a', '#22283a', '#3a4048', '#1f3a5a', '#17694f', '#b3161c', '#6b3fa0', '#f6f3ea'],
  soleColor: ['#f6f3ea', '#17191a', '#d9f53b', '#ff6a3d', '#57c3f0', '#e84a78'],
  sockColor: ['#f6f3ea', '#17191a', '#d5202f', '#2f8fe0', '#d9f53b', '#e84a78'],
  glassColor: ['#17191a', '#2f6fd0', '#d8661f', '#1f9a72', '#9aa3a8'],
  watchColor: ['#17191a', '#f6f3ea', '#d5202f', '#2f8fe0', '#ff6a3d', '#17a38a'],
};

/** Khoảng kéo: [nhỏ nhất, lớn nhất, bước]. Cân nặng còn tùy chiều cao, xem fit(). */
export const RANGES = { age: [18, 75, 1], height: [145, 192, 1], weight: [35, 120, 1], muscle: [0, 1, 0.01], pace: [180, 540, 1], gels: [0, 6, 1] };

// Dáng trung bình của người Việt hiện nay: nam cao khoảng 1m68, nữ khoảng 1m57.
export const DEFAULT = {
  name: '', bib: '2027', sex: 'nam', age: 30, height: 168, weight: 62, muscle: 0.25, pace: 330,
  skin: '#f8e2cf', face: 0, eye: 0, nose: 0, mouth: 0, brow: 0, hair: 'short01', hairColor: '#17120f',
  top: 'balo', color: '#f7cf1d', trim: '#17191a', pattern: 'panel', pants: 'dui', pantsColor: '#17191a', arms: 'khong', armColor: '#f6f3ea',
  hat: 'khong', hatColor: '#f6f3ea', glasses: 'khong', glassColor: '#17191a',
  goal: 'fm', shoes: 'tap', plusTone: 'ngoc', shoeColor: '#d9f53b', soleColor: '#f6f3ea', socks: 'co', sockColor: '#f6f3ea',
  watch: 'tron', fitTone: 'den', watchColor: '#17191a', gels: 3, beltColor: '#17191a',
};

/** Mẫu dựng sẵn. Chọn mẫu thì tên và số bib của người chơi vẫn giữ nguyên. */
export const PRESETS = [
  ['Sinh viên', { age: 20, height: 171, weight: 58, muscle: 0.15, pace: 330, hair: 'short01', face: 4, skin: '#f8e2cf', color: '#2f8fe0', trim: '#f6f3ea', pattern: 'sash', shoeColor: '#ff6a3d', watch: 'vuong', gels: 2 }],
  ['Nữ sinh viên', { sex: 'nu', age: 21, height: 159, weight: 48, muscle: 0.1, pace: 390, hair: 'ponytail01', eye: 2, skin: '#fff6ee', top: 'phong', color: '#f6f3ea', trim: '#e84a78', pattern: 'band', pantsColor: '#22283a', shoeColor: '#e84a78', gels: 2 }],
  ['Anh văn phòng', { age: 34, height: 168, weight: 69, muscle: 0.1, pace: 375, hair: 'short04', face: 1, glasses: 'co', top: 'phong', color: '#d5202f', trim: '#f7cf1d', pattern: 'panel', shoeColor: '#2f8fe0', gels: 3 }],
  ['Chị văn phòng', { sex: 'nu', age: 33, height: 157, weight: 52, muscle: 0.15, pace: 420, hair: 'bob02', face: 0, hat: 'nua', hatColor: '#f6f3ea', color: '#e84a78', trim: '#f6f3ea', pattern: 'panel', pants: 'lung', arms: 'ong', shoeColor: '#8f5fd6', gels: 3 }],
  ['Dân gym', { age: 28, height: 174, weight: 77, muscle: 1, pace: 345, hair: 'cua', face: 2, brow: 2, skin: '#ecc9ab', color: '#17191a', trim: '#d9f53b', pattern: 'band', pants: 'lung', shoeColor: '#f6f3ea', gels: 2 }],
  ['Runner sub 3', { age: 27, height: 169, weight: 56, muscle: 0.35, pace: 250, hair: 'short01', face: 5, skin: '#d9ad88', glasses: 'co', color: '#ff6a3d', trim: '#17191a', pattern: 'split', shoes: 'carbon', shoeColor: '#d9f53b', socks: 'co', gels: 5 }],
  ['Nữ sub 3:30', { sex: 'nu', age: 29, height: 160, weight: 48, muscle: 0.4, pace: 295, hair: 'braid01', face: 5, skin: '#ecc9ab', hat: 'luoitrai', hatColor: '#17a38a', color: '#17a38a', trim: '#d9f53b', pattern: 'sash', shoes: 'carbon', shoeColor: '#ff6a3d', gels: 5 }],
  ['Chú trung niên', { age: 57, height: 164, weight: 63, muscle: 0.2, pace: 390, hair: 'short04', hairColor: '#8f8a84', face: 3, skin: '#ecc9ab', hat: 'luoitrai', hatColor: '#17191a', top: 'phong', color: '#17a38a', trim: '#f7cf1d', pattern: 'band', socks: 'cao', sockColor: '#17191a', shoeColor: '#2f8fe0', gels: 4 }],
  ['Cô trung niên', { sex: 'nu', age: 52, height: 154, weight: 53, muscle: 0.1, pace: 435, hair: 'bob01', hairColor: '#2a1a12', face: 1, skin: '#f8e2cf', hat: 'nua', hatColor: '#e84a78', top: 'dai', color: '#8f5fd6', trim: '#f7cf1d', pattern: 'panel', pants: 'dai', shoeColor: '#e84a78', gels: 3 }],
  ['Mới tập chạy', { age: 36, height: 167, weight: 82, muscle: 0, pace: 465, hair: 'short02', face: 1, nose: 2, top: 'phong', color: '#f7cf1d', trim: '#17191a', pattern: 'plain', shoeColor: '#17a38a', gels: 2 }],
];

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

// ---------- mục tiêu "sub" ----------

/** Mỗi cự ly: số km và các mốc sub hay được nhắm tới (phút). */
export const GOALS = {
  '10k': { km: 10, name: '10K', subs: [40, 45, 50, 55, 60, 70] },
  hm: { km: 21.0975, name: 'HM', subs: [90, 105, 120, 135, 150, 165] },
  fm: { km: 42.195, name: 'FM', subs: [180, 210, 240, 270, 300, 360] },
};
/** Pace chậm nhất (giây chẵn) mà vẫn về dưới ngần ấy phút. */
export const subPace = (goal, minutes) => clamp(Math.ceil((minutes * 60) / GOALS[goal].km - 1e-9) - 1, RANGES.pace[0], RANGES.pace[1]);
/** Giữ pace này thì về dưới bao nhiêu phút. */
export const subOf = (goal, pace) => Math.floor((pace * GOALS[goal].km) / 60 + 1e-9) + 1;
export const subText = (minutes) => (minutes < 60 ? `${minutes} phút` : `${Math.floor(minutes / 60)}:${String(minutes % 60).padStart(2, '0')}`);
const pick = (l) => l[(Math.random() * l.length) | 0];

/** Giữ cân nặng trong khoảng mà dáng người này dựng được. Cần prepare() xong mới biết chính xác. */
export function fit(me) {
  const [a, b] = massRange(me);
  me.weight = clamp(Math.round(me.weight), a, b);
  return me;
}

/** Hồ sơ đọc từ máy ra có thể cũ hoặc hỏng: thiếu gì, sai gì thì lấy mặc định. */
export function clean(raw) {
  const me = { ...DEFAULT };
  for (const k in DEFAULT) {
    const v = raw?.[k];
    if (v === undefined) continue;
    if (CHOICES[k]) { if (CHOICES[k].some(([x]) => x === v)) me[k] = v; }
    else if (COLORS[k]) { if (/^#[0-9a-f]{6}$/i.test(v)) me[k] = v; }
    else if (RANGES[k]) { if (Number.isFinite(v)) me[k] = clamp(v, RANGES[k][0], RANGES[k][1]); }
  }
  me.gels = Math.round(me.gels);
  me.name = cleanName(raw?.name);
  me.bib = cleanBib(raw?.bib) || DEFAULT.bib;
  return me;
}

export const cleanName = (v) => String(v ?? '').replace(/[<>&"'`\p{C}]/gu, '').slice(0, 16);
export const cleanBib = (v) => String(v ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 5);

/** Mặc theo mẫu nhưng giữ tên và số bib. */
export const wearPreset = (me, i) => ({ ...DEFAULT, ...PRESETS[i][1], name: me.name, bib: me.bib, goal: me.goal });

/** Ngẫu nhiên một người Việt: chiều cao, cân nặng dao động quanh mức thường gặp. */
export function shuffle(me) {
  const out = { ...me };
  for (const k in CHOICES) out[k] = pick(CHOICES[k])[0];
  for (const k in COLORS) out[k] = pick(COLORS[k]);
  const bell = () => (Math.random() + Math.random() + Math.random()) / 1.5 - 1; // -1..1, dồn về giữa
  const nu = out.sex === 'nu';
  out.age = Math.round(38 + bell() * 20);
  out.height = Math.round((nu ? 157 : 168) + bell() * 12);
  out.weight = Math.round((out.height / 100) ** 2 * ((nu ? 20.5 : 22) + bell() * 4.5));
  out.muscle = Math.round(Math.random() ** 2 * 20) / 20;
  out.goal = me.goal;
  out.pace = subPace(me.goal, subOf(me.goal, 375 + bell() * 110));
  out.gels = (Math.random() * 6) | 0;
  // tóc hợp với giới cho đa số trường hợp; tóc bạc chỉ khi đã có tuổi; áo khác màu viền
  if (Math.random() < 0.92) out.hair = pick(nu ? CHOICES.hair.slice(5) : CHOICES.hair.slice(0, 5))[0];
  if (out.age < 45 && out.hairColor === '#8f8a84') out.hairColor = '#17120f';
  if (out.trim === out.color) out.trim = out.color === '#17191a' ? '#f6f3ea' : '#17191a';
  return out;
}

// ---------- ảnh hưởng lên cách chạy ----------

const FEEL = { // run: chạy đều, kick: tăng tốc, drain: tốn thể lực, sure: vấp thì giữ lại được bao nhiêu tốc độ
  tap: { run: 1, kick: 1, drain: 0.88, sure: 0.35 },
  carbon: { run: 1.02, kick: 1.03, drain: 1.05, sure: 0.35 },
  mong: { run: 1, kick: 1.04, drain: 1.08, sure: 0.35 },
  trail: { run: 1, kick: 1, drain: 1, sure: 0.65 },
};
FEEL.strides3 = FEEL.goyaplus = FEEL.tap; // giày bán thật: chưa có số đo nào để nói đôi này hơn đôi kia
export const feel = (me) => FEEL[me.shoes];

/** Nội dung thi đấu tính theo người chơi: cự ly dài thì chạy đều đúng bằng pace mục tiêu. Ngoài phố chạy theo kế hoạch (plan.js) nên giày không cộng thêm tốc độ. */
export function tuned(event, me) {
  const { run, kick } = feel(me);
  if (!event.long) return { ...event, cruise: event.cruise * run, sprint: event.sprint * kick };
  const v = 1000 / me.pace;
  const k = v / event.cruise;
  const scale = event.city ? event.scale : event.scale / k; // trong sân: pace chậm thì rút gọn thêm để một lượt chơi vẫn dài như cũ
  return { ...event, cruise: event.city ? v : v * run, sprint: event.sprint * k * kick, tired: event.tired * k, boost: event.boost * Math.sqrt(k), scale, distance: (event.km * 1000) / scale, goal: me.pace };
}

/** Nhịp tim ước tính: nhịp tối đa theo tuổi (208 - 0,7 x tuổi), rồi theo mức gắng sức so với pace chạy đều. */
export function heart(me, effort) {
  const top = 208 - 0.7 * me.age;
  return Math.round(clamp(top * (0.5 + 0.34 * effort), 62, top));
}

/** Năng lượng đốt khi chạy: khoảng 1 kcal cho mỗi kg mỗi km. */
export const kcal = (me, metres) => Math.round((metres / 1000) * me.weight * 1.036);
