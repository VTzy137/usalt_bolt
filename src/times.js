import * as THREE from 'three';

// Ánh sáng theo thời điểm trong ngày. night: đèn đường, đèn nhà sáng tới đâu (0..1).

export const TIMES = {
  dawn: {
    top: '#6287c2', hor: '#ffc79e', cloud: '#ffd6c8', sun: '#ffd7ae', sunI: 3.1, dir: [0.86, 0.36, 0.36],
    sky: '#dce5f8', gnd: '#a08877', hemi: 2.4, fog: '#e6c9b8', near: 100, far: 420, stars: 0.12, lamp: '#fff3d8', glow: 0.4, night: 0.5,
  },
  day: {
    top: '#2a78cf', hor: '#bfe0f2', cloud: '#ffffff', sun: '#fff1d2', sunI: 3.0, dir: [0.42, 0.78, 0.46],
    sky: '#d8ecff', gnd: '#8a7560', hemi: 1.7, fog: '#c3dcea', near: 160, far: 520, stars: 0, lamp: '#dfe3df', glow: 0, night: 0,
  },
  sunset: {
    top: '#41508f', hor: '#ff9d63', cloud: '#ffc9a3', sun: '#ffb87c', sunI: 3.8, dir: [-0.8, 0.42, 0.44],
    sky: '#e6d3e6', gnd: '#a87a62', hemi: 2.1, fog: '#eba980', near: 130, far: 480, stars: 0.12, lamp: '#fff3d8', glow: 0.35, night: 0.35,
  },
  night: {
    top: '#040916', hor: '#16284a', cloud: '#1b2a45', sun: '#e6efff', sunI: 2.5, dir: [0.25, 0.9, 0.36],
    sky: '#b4c4ea', gnd: '#6a5a58', hemi: 1.7, fog: '#101c33', near: 120, far: 460, stars: 1, lamp: '#ffffff', glow: 0.95, night: 1,
  },
};
// tờ mờ sáng, mặt trời còn dưới chân trời
const DUSK = {
  top: '#16264f', hor: '#8b7c9c', cloud: '#545c82', sun: '#c9d2ef', sunI: 1.9, dir: [0.7, 0.62, 0.36],
  sky: '#bccaec', gnd: '#7c6c6a', hemi: 2, fog: '#5d6286', near: 105, far: 430, stars: 0.45, lamp: '#fff8ea', glow: 0.75, night: 0.85,
};

// Ngoài phố lúc 3:30: hết khán đài sáng đèn, ngoài đèn đường (lamps.js) còn ánh sáng thành phố hắt lên trời nên vẫn thấy lờ mờ.
const DEEP = {
  top: '#070d1c', hor: '#1f2a41', cloud: '#182135', sun: '#b7c7ee', sunI: 0.8, dir: [0.42, 0.86, 0.28],
  sky: '#7483ab', gnd: '#54463a', hemi: 1.05, fog: '#172033', near: 50, far: 360, stars: 0.8, lamp: '#ffffff', glow: 0.95, night: 1,
};
// chân trời hửng nhưng mặt đường vẫn phải nhờ đèn
const HINT = {
  top: '#0a1430', hor: '#474a68', cloud: '#1d2338', sun: '#b9c4e4', sunI: 1.0, dir: [0.42, 0.86, 0.28],
  sky: '#8593bd', gnd: '#54473f', hemi: 1.3, fog: '#2a334d', near: 65, far: 385, stars: 0.5, lamp: '#ffffff', glow: 0.9, night: 1,
};

// Màu ngoài phố. Ánh sáng hắt trên nhựa và bê tông ít xanh hơn bầu trời,
// còn vùng trời gần chân trời và sương xa chuyển cùng tông.
const STREET_DAY = {
  ...TIMES.day,
  top: '#4c81b4', hor: '#c4d5da', cloud: '#f3f0ea', sun: '#fff3e1',
  sky: '#e1e8ed', gnd: '#908577', hemi: 1.65, fog: '#becbd1',
};
const STREET_DAWN = {
  ...TIMES.dawn,
  top: '#637ea9', hor: '#e9beb0', cloud: '#e8c5bb', sun: '#ffdbb8',
  sky: '#e2e3ee', gnd: '#928278', hemi: 2.12, fog: '#c9b9b5',
};
const STREET_TWILIGHT = {
  ...DUSK,
  top: '#263552', hor: '#8e8390', cloud: '#63647d',
  sky: '#b9c3d6', gnd: '#7e766f', hemi: 2.04, fog: '#646b7e',
};
const STREET_NIGHT = {
  ...DEEP,
  top: '#101626', hor: '#272e3e', cloud: '#222734',
  sky: '#91a0bc', gnd: '#5d564f', hemi: 1.42, fog: '#242c3b',
};
const STREET_FIRST_LIGHT = {
  ...HINT,
  top: '#15203a', hor: '#505363', cloud: '#2e3447',
  sky: '#9da9c1', gnd: '#696057', hemi: 1.62, fog: '#393f51',
};

export const START_HOUR = 3.5; // giờ của sơ đồ 42 km đang mô phỏng
// Ở Bắc Ninh ngày 10/1: trời bắt đầu hửng khoảng 5:43, mặt trời mọc khoảng 6:35.
const DAY = [[5.35, TIMES.night], [5.95, DUSK], [6.5, TIMES.dawn], [7.7, TIMES.day]];
// Mặt trời thấp hơn chân trời 12 độ lúc 5:44, 6 độ lúc 6:11.
const STREET = [[5.6, STREET_NIGHT], [5.95, STREET_FIRST_LIGHT], [6.25, STREET_TWILIGHT], [6.62, STREET_DAWN], [7.8, STREET_DAY]];
const STREET_BY_ALTITUDE = [[-15, STREET_NIGHT], [-9, STREET_FIRST_LIGHT], [-4, STREET_TWILIGHT], [-0.83, STREET_DAWN], [16, STREET_DAY]];
const ZONE = 7;
const BAC_NINH = [21.182, 106.066, 10];

/** Vị trí mặt trời ngày 10/1/2027 theo NOAA. Bản đồ dùng x về đông, z về nam. */
export function streetSun(hour, [latitude, longitude, day] = BAC_NINH) {
  const lat = THREE.MathUtils.degToRad(latitude);
  const g = (2 * Math.PI / 365) * (day - 1 + (hour - 12) / 24);
  const time = 229.18 * (0.000075 + 0.001868 * Math.cos(g) - 0.032077 * Math.sin(g)
    - 0.014615 * Math.cos(2 * g) - 0.040849 * Math.sin(2 * g));
  const dec = 0.006918 - 0.399912 * Math.cos(g) + 0.070257 * Math.sin(g)
    - 0.006758 * Math.cos(2 * g) + 0.000907 * Math.sin(2 * g)
    - 0.002697 * Math.cos(3 * g) + 0.00148 * Math.sin(3 * g);
  const angle = THREE.MathUtils.degToRad(hour * 15 + time / 4 + longitude - ZONE * 15 - 180);
  const equator = Math.cos(dec) * Math.cos(angle);
  return [
    -Math.cos(dec) * Math.sin(angle),
    Math.sin(lat) * Math.sin(dec) + Math.cos(lat) * equator,
    Math.sin(lat) * equator - Math.cos(lat) * Math.sin(dec),
  ];
}

const mix = (a, b, k) => {
  if (typeof a === 'string') return new THREE.Color(a).lerp(new THREE.Color(b), k);
  if (Array.isArray(a)) return a.map((x, i) => x + (b[i] - x) * k);
  return a + (b - a) * k;
};

function blendLight(hour, list) {
  const i = list.findIndex(([h]) => h > hour);
  if (i === 0) return list[0][1];
  if (i < 0) return list.at(-1)[1];
  const [[h0, a], [h1, b]] = [list[i - 1], list[i]];
  const k = (hour - h0) / (h1 - h0);
  return Object.fromEntries(Object.keys(a).map((key) => [key, mix(a[key], b[key], k)]));
}

/** Ánh sáng lúc `hour` giờ sáng (số thập phân); street là ngoài phố, tối hơn trong sân. */
export function lightAt(hour, street = false, solar) {
  if (!street) return blendLight(hour, DAY);
  const dir = streetSun(hour, solar);
  const h = THREE.MathUtils.radToDeg(Math.asin(dir[1]));
  const t = solar ? blendLight(h, STREET_BY_ALTITUDE) : blendLight(hour, STREET);
  const { smoothstep } = THREE.MathUtils;
  // Khúc xạ nâng đĩa mặt trời gần chân trời, gần 0,57° khi vừa mọc.
  const refraction = 0.57 * smoothstep(h, -2, -0.83) * (1 - smoothstep(h, 0, 12));
  const shown = THREE.MathUtils.degToRad(h + refraction);
  const horizontal = Math.cos(shown) / Math.cos(THREE.MathUtils.degToRad(h));
  return {
    ...t, dir,
    skyDir: [dir[0] * horizontal, Math.sin(shown), dir[2] * horizontal],
    sunI: t.sunI * smoothstep(h, 0, 11),
    disk: smoothstep(h + refraction, -0.28, 0.65),
    halo: smoothstep(h, -16, -2),
    dawnTint: smoothstep(h, -18, -4) * (1 - smoothstep(h, 2, 14)),
  };
}

/** Mây và mưa phủ lên ánh sáng: trời xám lại, nắng tắt, sương gần hơn. */
export function veil(t, { cloud, rain, temp, dew, wind }) {
  const c = Math.min(1, cloud * 0.72 + Math.min(rain, 4) * 0.07);
  const mist = (1 - THREE.MathUtils.smoothstep(temp - dew, 0.3, 3.2))
    * (1 - THREE.MathUtils.smoothstep(wind ?? 5, 3, 19)) * (0.25 + 0.75 * t.night);
  const distance = (1 - Math.min(rain, 8) * 0.052) * (1 - mist * 0.46);
  const [top, hor] = [new THREE.Color(t.top), new THREE.Color(t.hor)];
  const l = (hor.r + hor.g + hor.b + top.r + top.g + top.b) / 6;
  const grey = new THREE.Color(l * 0.93, l, l * 1.08);
  const wash = (a, k) => new THREE.Color(a).lerp(grey, c * k);
  return {
    ...t, top: wash(t.top, 0.85), hor: wash(t.hor, 0.8), cloud: wash(t.cloud, 0.85).multiplyScalar(0.92), fog: wash(t.fog, 0.8),
    sunI: t.sunI * (1 - 0.9 * c), hemi: t.hemi * (1 - 0.1 * c), stars: t.stars * (1 - c) ** 2,
    disk: t.disk * (1 - c) ** 2, halo: t.halo * (1 - c * 0.82), dawnTint: t.dawnTint * (1 - c * 0.82),
    cloudCover: cloud, near: t.near * distance, far: t.far * distance,
  };
}

/** 5.2 -> "5:12". */
export const clockText = (hour) => {
  const m = Math.floor(hour * 60 + 1e-6);
  return `${Math.floor(m / 60) % 24}:${String(m % 60).padStart(2, '0')}`;
};
