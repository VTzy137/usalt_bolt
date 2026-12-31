// Thời tiết sáng ngày chạy: lấy dự báo thật hoặc tự chỉnh, rồi tính ra nhiệt độ, độ ẩm, mưa ở từng giờ.

import { adList } from './ads.js';
import { PRODUCTS, SHOP_ITEMS, linkOf } from './products.js';

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

export const RACE_DAY = '2027-01-10';
export const RACE_DAY_TEXT = '10/1/2027';
const PLACE = 'latitude=21.18&longitude=106.07'; // trung tâm Bắc Ninh

/** [mã, tên, mm mỗi giờ, mây che] cho lúc tự chỉnh. */
export const RAINS = [['khong', 'Không mưa', 0, 0.3], ['phun', 'Mưa phùn', 0.2, 0.95], ['nho', 'Mưa nhỏ', 1.2, 1], ['to', 'Mưa to', 8, 1]];
export const LIMITS = { temp: [4, 32, 1], hum: [40, 100, 1] };

// Sáng sớm mùa đông: gần như giữ nguyên tới 7 giờ rồi ấm dần. Độ lệch so với lúc 03:00, trung bình ngày 3 tới 17 tháng 1
// các năm 2006 tới 2026 (ERA5, lấy qua Open-Meteo). Cùng số liệu đó: lúc 3 giờ sáng thường 9 tới 19°C, giữa là 14°C.
const DRIFT = [[3, 0], [3.5, -0.1], [4, -0.2], [5, -0.3], [6, -0.4], [7, -0.3], [8, 0.7], [9, 1.8], [10, 2.9], [11, 3.8]];

/** Nội suy trong bảng [[x, y1, y2...], ...]; ngoài bảng thì lấy đầu mút. */
export function lerpRow(rows, x, i = 1) {
  if (x <= rows[0][0]) return rows[0][i];
  for (let k = 1; k < rows.length; k++) {
    const [a, b] = [rows[k - 1], rows[k]];
    if (x <= b[0]) return a[i] + ((b[i] - a[i]) * (x - a[0])) / (b[0] - a[0]);
  }
  return rows.at(-1)[i];
}

// điểm sương theo công thức Magnus và chiều ngược lại
const gamma = (t, rh) => Math.log(rh / 100) + (17.625 * t) / (243.04 + t);
export const dewPoint = (t, rh) => (243.04 * gamma(t, rh)) / (17.625 - gamma(t, rh));
const humidity = (t, dew) => clamp(100 * Math.exp((17.625 * dew) / (243.04 + dew) - (17.625 * t) / (243.04 + t)), 5, 100);

/** Trời lúc `hour` giờ: { temp, dew, hum, rain: mm/giờ, cloud: 0..1, wind: km/h hoặc null }. */
export function weatherAt(prep, hour) {
  if (prep.src === 'dubao' && prep.cast) {
    const [temp, hum, rain, cloud, wind] = [1, 2, 3, 4, 5].map((i) => lerpRow(prep.cast.hours, hour, i));
    return { temp, hum, dew: dewPoint(temp, hum), rain, cloud: cloud / 100, wind };
  }
  const [, , rain, cloud] = RAINS.find(([k]) => k === prep.rain);
  const dew = dewPoint(prep.temp, prep.hum);
  const temp = prep.temp + lerpRow(DRIFT, hour);
  // mưa lúc nặng lúc nhẹ
  return { temp, hum: humidity(temp, dew), dew: Math.min(dew, temp), rain: rain * (1 + 0.25 * Math.sin(hour * 5.3)), cloud, wind: null };
}

export const rainWord = (mm) => (mm < 0.05 ? 'không mưa' : mm < 0.5 ? 'mưa phùn' : mm < 2.5 ? 'mưa nhỏ' : mm < 6 ? 'mưa vừa' : 'mưa to');
export const degrees = (t) => `${Math.round(t)}°C`;

// Mưa không tính vào đây: nghiên cứu mới chỉ đo được mưa rất to (40 mm/giờ) ở 5°C làm tốn sức hơn, chưa có con số chậm đi nào ở trời mát.
// Nóng ẩm làm chậm bao nhiêu phần trăm, tra theo tổng nhiệt độ và điểm sương (°F). Bảng của huấn luyện viên Mark Hadley.
const HEAT = [[100, 0], [110, 0.5], [120, 1], [130, 2], [140, 3], [150, 4.5], [160, 6], [170, 8], [180, 10], [200, 14]];
const F = (c) => c * 1.8 + 32;
/** Phần trăm chậm đi so với trời khô mát. */
export const slowdown = ({ temp, dew }) => lerpRow(HEAT, F(temp) + F(dew));

// Gói miễn phí của Open-Meteo chỉ cho dùng phi thương mại, mà web có quảng cáo hay link bán hàng thì đã là thương mại.
// Lúc đó chuyển sang MET Norway (giấy phép CC BY 4.0, dùng cho việc gì cũng được), đổi lại chỉ báo trước khoảng 9 ngày.
// MET Norway cho trang ít khách gọi thẳng từ trình duyệt; đông khách thì họ yêu cầu gọi qua máy chủ của mình.
const EARNING = false; // kiếm tiền ở chỗ khác trên trang, ví dụ gắn AdSense, thì đổi thành true

export const SOURCES = { om: ['Open-Meteo', 'https://open-meteo.com/'], met: ['MET Norway', 'https://api.met.no/'] };

async function get(url, name) {
  const res = await fetch(url, { referrerPolicy: 'no-referrer' });
  if (!res.ok) throw new Error(`${name} trả về ${res.status}`);
  return res.json();
}

async function fromOpenMeteo() {
  const { hourly: h } = await get(`https://api.open-meteo.com/v1/forecast?${PLACE}&hourly=temperature_2m,relative_humidity_2m,precipitation,cloud_cover,wind_speed_10m&timezone=Asia%2FBangkok&start_date=${RACE_DAY}&end_date=${RACE_DAY}`, 'Open-Meteo');
  return h.time.map((t, i) => [+t.slice(11, 13), h.temperature_2m[i], h.relative_humidity_2m[i], h.precipitation[i], h.cloud_cover[i], h.wind_speed_10m[i]])
    .filter((r) => r[0] >= 3 && r[0] <= 13);
}

/** Mấy ngày đầu có từng giờ, xa hơn thì 6 tiếng một mốc: giữa hai mốc thì nội suy, mưa cộng dồn thì chia đều cho cả khoảng. */
export function readMet({ properties: { timeseries } }, day = RACE_DAY) {
  const start = Date.parse(`${day}T00:00:00+07:00`);
  const rows = timeseries.map(({ time, data }) => {
    const d = data.instant.details;
    const [next, span] = data.next_1_hours ? [data.next_1_hours, 1] : [data.next_6_hours, 6];
    return [(Date.parse(time) - start) / 3.6e6, d.air_temperature, d.relative_humidity, (next?.details?.precipitation_amount ?? 0) / span, d.cloud_area_fraction, d.wind_speed * 3.6];
  });
  if (rows.at(-1)[0] < 9 || rows[0][0] > 3) throw Object.assign(new Error('Dự báo chưa tới ngày chạy'), { far: true });
  return Array.from({ length: 11 }, (_, i) => i + 3).map((h) => [h, lerpRow(rows, h, 1), lerpRow(rows, h, 2), rows.findLast((r) => r[0] <= h)[3], lerpRow(rows, h, 4), lerpRow(rows, h, 5)]);
}

/** Dự báo từng giờ cho sáng ngày chạy. Chỉ gửi đi toạ độ thành phố và ngày. */
export async function fetchForecast() {
  const { rao, nha } = await adList();
  const from = EARNING || rao.length || nha.length || SHOP_ITEMS.length || Object.keys(PRODUCTS).some(linkOf) ? 'met' : 'om';
  const hours = from === 'met' ? readMet(await get('https://api.met.no/weatherapi/locationforecast/2.0/compact?lat=21.18&lon=106.07', 'MET Norway')) : await fromOpenMeteo();
  const cast = cleanCast({ at: Date.now(), from, hours });
  if (!cast) throw new Error('Dự báo thiếu số liệu');
  return cast;
}

export function cleanCast(c) {
  const ok = Number.isFinite(c?.at) && Array.isArray(c.hours) && c.hours.length > 6 && c.hours.every((r) => Array.isArray(r) && r.length === 6 && r.every(Number.isFinite));
  return ok ? { at: c.at, from: SOURCES[c.from] ? c.from : 'om', hours: c.hours } : null;
}
