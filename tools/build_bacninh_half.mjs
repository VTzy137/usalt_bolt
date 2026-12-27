import { readFileSync, mkdirSync, writeFileSync } from 'node:fs';
import { Road } from '../src/road.js';

const data = JSON.parse(readFileSync(new URL('../public/bacninh.json', import.meta.url)));
const road = new Road(data.route, data.length);
const length = 21098;
const point = (s) => [road.x[s], road.z[s]];
const meters = (from, to) => Array.from({ length: to - from + 1 }, (_, i) => point(from + i));
const turnIn = 10403;
const turnOut = 20512;
const mergeIn = 27286;
const mergeOut = 38493;
const a = point(turnIn);
const b = point(turnOut);
const offset = (p, yaw, metres) => [p[0] + Math.sin(yaw) * metres, p[1] + Math.cos(yaw) * metres];

// Qua phần mở ở nút giao Văn Miếu. Hai đầu bám đúng hai chiều của Huyền Quang.
const c = offset(a, road.yaw[turnIn], 10);
const d = offset(b, road.yaw[turnOut], -10);
const loop = Array.from({ length: 23 }, (_, i) => {
  const t = (i + 1) / 24;
  const u = 1 - t;
  return a.map((x, j) => u ** 3 * x + 3 * u * u * t * c[j] + 3 * u * t * t * d[j] + t ** 3 * b[j]);
});
const points = [...meters(0, turnIn), ...loop, ...meters(turnOut, mergeIn), ...meters(mergeOut, data.length)];
const cumulative = [0];
for (let i = 1; i < points.length; i++) {
  cumulative.push(cumulative[i - 1] + Math.hypot(points[i][0] - points[i - 1][0], points[i][1] - points[i - 1][1]));
}
const measured = cumulative.at(-1);
const scale = length / measured;
const rawTurn = turnIn + Math.floor(loop.length / 2) + 1;
const returnStart = turnIn + loop.length + 1;
const lastStart = returnStart + mergeIn - turnOut + 1;
const turn = Math.round(cumulative[rawTurn] * scale);
const samples = Array.from({ length: Math.ceil(length / 3) + 1 }, (_, i) => Math.min(length, i * 3));
const route = [];
let prev = [0, 0];
let at = 0;
for (const sample of samples) {
  const s = sample / scale;
  while (at < points.length - 2 && cumulative[at + 1] < s) at++;
  const t = (s - cumulative[at]) / (cumulative[at + 1] - cumulative[at]);
  const next = points[at].map((x, j) => Math.round((x + (points[at + 1][j] - x) * t) * 10));
  route.push(next[0] - prev[0], next[1] - prev[1]);
  prev = next;
}

const streetAt = (s) => data.streets.findLast(([at]) => at <= s)[1];
const streets = [];
for (const [from, to, raw] of [[0, turnIn, 0], [turnOut, mergeIn, returnStart], [mergeOut, data.length, lastStart]]) {
  const rows = [[from, streetAt(from)], ...data.streets.filter(([s]) => s > from && s <= to)];
  for (const [s, name] of rows) {
    if (streets.at(-1)?.[1] !== name) streets.push([Math.round(cumulative[raw + s - from] * scale), name]);
  }
}

const stations = [1, 3, 4.5, 6, 7.5, 9, 10.3, 10.8, 12.1, 13.6, 15.1, 16.6, 18.1, 21.1];
const both = [0, 4.5, 7.5, 10.3, 10.8, 13.6, 16.6, 21.0975];
const services = [...both.map((km) => [km * 1000, 'Y tế · WC']), [3000, 'Y tế'], [18100, 'Y tế']].sort((a, b) => a[0] - b[0]);
const result = { distance: 21097.5, length, measured: Math.round(measured), route, streets, stations, services, features: [[turn, 'turn']] };
const target = new URL('../public/bacninh/', import.meta.url);
mkdirSync(target, { recursive: true });
writeFileSync(new URL('hm.json', target), JSON.stringify(result) + '\n');
console.log(`Bắc Ninh 21 km · tim đường ${measured.toFixed(1)} m · quay đầu km ${(turn / 1000).toFixed(3)}`);
