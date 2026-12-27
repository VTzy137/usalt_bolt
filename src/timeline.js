import * as THREE from 'three';
import { lightAt } from './times.js';

// Dải thời gian của kế hoạch: nền là màu trời lúc chạy tới từng km, đường vẽ là pace (cao hơn là nhanh hơn).

const W = 1000;

/** Màu trời lúc `hour`, làm tối bớt để chữ và đường vẽ nổi lên trên. */
function tint(hour, solar) {
  const t = lightAt(hour, true, solar);
  const c = new THREE.Color(t.hor).lerp(new THREE.Color(t.top), 0.4);
  const l = 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b;
  return `#${c.multiplyScalar(Math.min(1, 0.13 / Math.max(l, 0.001))).getHexString()}`;
}

/** Chuỗi SVG kéo giãn theo khung chứa; end: mét cuối; h: chiều cao vẽ; foot: chừa bao nhiêu ở dưới cho chữ. id khác nhau nếu trang có hai dải. */
export function strip(plan, end, h, id, foot = 0) {
  const stops = Array.from({ length: 22 }, (_, i) => `<stop offset="${((i / 21) * 100).toFixed(1)}%" stop-color="${tint(plan.hourAt((end * i) / 21), plan.solar)}"/>`).join('');
  const pts = Array.from({ length: 141 }, (_, i) => [(W * i) / 140, plan.paceAt(Math.min(end - 1, (end * i) / 140))]);
  const all = pts.map((p) => p[1]);
  const mid = (Math.min(...all) + Math.max(...all)) / 2;
  const half = Math.max(12, (Math.max(...all) - Math.min(...all)) / 2); // chênh ít thì đừng phóng đại lên
  const y = (v) => ((h - foot) / 2 + ((v - mid) / half) * ((h - foot) / 2 - 5)).toFixed(1);
  const line = pts.map(([x, v]) => `${x.toFixed(1)},${y(v)}`).join(' ');
  return `<svg viewBox="0 0 ${W} ${h}" preserveAspectRatio="none" aria-hidden="true"><defs><linearGradient id="${id}">${stops}</linearGradient></defs><rect width="${W}" height="${h}" fill="url(#${id})"/><polyline points="${line}" class="under"/><polyline points="${line}" class="pace"/></svg>`;
}
