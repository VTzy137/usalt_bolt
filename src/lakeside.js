import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { canvas, paintGeo } from './kit.js';
import { scatter } from './mesher.js';
import { unpack } from './road.js';

const WHITE = '#deded7';
const GREEN = '#56806b';
const STONE = '#a69c8b';
const PANEL = 2.10;

function box(w, h, d, x, y, z, color) {
  return paintGeo(new THREE.BoxGeometry(w, h, d).translate(x, y, z), color);
}

function tube(points, radius, color) {
  const path = new THREE.CatmullRomCurve3(points.map((p) => new THREE.Vector3(...p)));
  return paintGeo(new THREE.TubeGeometry(path, (points.length - 1) * 2, radius, 6), color);
}

function steelPanel() {
  // Thanh ngang thấp nằm lui dưới tay vịn; trụ nghiêng ra phía mặt nước.
  const bars = [];
  for (let i = 0; i < 6; i++) {
    const y = 0.19 + 0.176 * i;
    const radius = i === 5 ? 0.036 : 0.0125;
    bars.push(paintGeo(new THREE.CylinderGeometry(radius, radius, PANEL + 0.016, 6, 1, true)
      .rotateZ(Math.PI / 2).translate(0, y, 0.21 * (y / 1.07) ** 1.6), WHITE));
  }
  return mergeGeometries(bars);
}

function steelPost() {
  const parts = [
    box(0.16, 0.024, 0.26, 0, 0.015, 0.035, WHITE),
    tube([[0, 0.023, 0.0], [0, 0.35, 0.043], [0, 0.72, 0.107], [0, 1.073, 0.21]], 0.025, WHITE),
  ];
  for (const x of [-0.058, 0.058]) for (const z of [-0.043, 0.107]) {
    parts.push(paintGeo(new THREE.CylinderGeometry(0.013, 0.014, 0.01, 6).translate(x, 0.03, z), '#85827b'));
  }
  return mergeGeometries(parts);
}

function lotusPanel() {
  const parts = [
    tube([[-1.053, 0.90, 0], [-0.72, 0.91, 0], [-0.36, 1.045, 0], [0, 1.11, 0], [0.36, 1.045, 0], [0.72, 0.91, 0], [1.053, 0.90, 0]], 0.025, GREEN),
    tube([[-1.053, 0.26, 0], [-0.68, 0.27, 0], [0, 0.21, 0], [0.68, 0.27, 0], [1.053, 0.26, 0]], 0.021, GREEN),
    paintGeo(new THREE.TorusGeometry(0.265, 0.017, 5, 20).scale(1, 1.37, 1).translate(0, 0.66, 0), GREEN),
    paintGeo(new THREE.TorusGeometry(0.062, 0.012, 5, 10).scale(1, 1.24, 1).translate(0, 0.12, 0), GREEN),
  ];
  const shadowCount = parts.reduce((total, g) => total + g.getAttribute('position').count, 0);
  for (const s of [-1, 1]) {
    parts.push(
      tube([[0, 0.21, 0], [0.44 * s, 0.36, 0], [0.66 * s, 0.61, 0], [0.77 * s, 0.91, 0]], 0.016, GREEN),
      tube([[0.97 * s, 0.895, 0], [0.86 * s, 0.64, 0], [0.59 * s, 0.54, 0], [0.47 * s, 0.65, 0], [0.40 * s, 1.032, 0]], 0.015, GREEN),
      tube([[0.26 * s, 0.68, 0], [0.46 * s, 0.73, 0], [0.62 * s, 0.944, 0]], 0.012, GREEN),
      box(0.028, 0.24, 0.024, 0.094 * s, 0.61, 0, GREEN),
    );
  }
  // Silhouette of Khuê Văn Các inside the central medallion.
  parts.push(
    tube([[-0.162, 0.708, 0], [-0.087, 0.732, 0], [0, 0.765, 0], [0.087, 0.732, 0], [0.162, 0.708, 0]], 0.017, GREEN),
    box(0.195, 0.031, 0.026, 0, 0.645, 0, GREEN),
    paintGeo(new THREE.TorusGeometry(0.052, 0.012, 6, 12).translate(0, 0.805, 0), GREEN),
  );
  const geometry = mergeGeometries(parts);
  geometry.userData.shade = shadowCount;
  return geometry;
}

function castPost() {
  const profile = [[0.071, 0], [0.073, 0.048], [0.048, 0.092], [0.047, 0.18],
    [0.064, 0.26], [0.046, 0.47], [0.03, 0.77], [0.048, 0.86], [0.031, 0.94], [0.046, 0.985]];
  return mergeGeometries([
    box(0.25, 0.09, 0.24, 0, 0.045, 0, STONE),
    paintGeo(new THREE.LatheGeometry(profile.map(([x, y]) => new THREE.Vector2(x, y)), 9).translate(0, 0.07, 0), GREEN),
    paintGeo(new THREE.SphereGeometry(0.066, 10, 7).translate(0, 1.112, 0), GREEN),
  ]);
}

/** Chia nhịp theo độ dài dọc bờ. Giữ nguyên các góc gấp của kè. */
function splitPanels(points) {
  const sections = [];
  let piece = [points[0]];
  for (let i = 1; i < points.length - 1; i++) {
    const [a, b, c] = [points[i - 1], points[i], points[i + 1]];
    const dx = b[0] - a[0], dz = b[1] - a[1];
    const ex = c[0] - b[0], ez = c[1] - b[1];
    piece.push(b);
    if (dx * ex + dz * ez < 0.88 * Math.hypot(dx, dz) * Math.hypot(ex, ez)) {
      sections.push(piece);
      piece = [b];
    }
  }
  sections.push([...piece, points.at(-1)]);
  const result = [];
  for (const line of sections) {
    const walk = [0];
    for (let i = 1; i < line.length; i++) walk.push(walk.at(-1) + Math.hypot(line[i][0] - line[i - 1][0], line[i][1] - line[i - 1][1]));
    const length = walk.at(-1);
    if (length < 0.12) continue;
    const count = Math.max(1, Math.round(length / PANEL));
    let k = 1;
    let from = line[0];
    for (let i = 1; i <= count; i++) {
      const s = length * i / count;
      while (k < line.length - 1 && walk[k] < s) k++;
      const t = (s - walk[k - 1]) / (walk[k] - walk[k - 1] || 1);
      const to = line[k - 1].map((v, n) => v + (line[k][n] - v) * t);
      result.push([from, to]);
      from = to;
    }
  }
  return result;
}

export function buildLakeRailings(tiles, walls) {
  const material = new THREE.MeshLambertMaterial({ vertexColors: true });
  const styles = new Map();
  for (const w of walls) {
    const type = w[0];
    if (type !== 4 && type !== 5) continue;
    const points = unpack(w, 1);
    if (points.length < 2) continue;
    if (!styles.has(type)) styles.set(type, { panels: [], posts: new Map() });
    const { panels, posts } = styles.get(type);
    for (const [a, b] of splitPanels(points)) {
      const dx = b[0] - a[0], dz = b[1] - a[1];
      const length = Math.hypot(dx, dz);
      if (length < 0.12) continue;
      const yaw = Math.atan2(-dz, dx);
      panels.push([(a[0] + b[0]) * 0.5, 0.055, (a[1] + b[1]) * 0.5, yaw, [length / PANEL, 1, 1]]);
      for (const [x, z] of [a, b]) {
        const key = `${Math.round(x * 10)},${Math.round(z * 10)}`;
        if (!posts.has(key)) posts.set(key, [x, 0.055, z, yaw]);
      }
    }
  }
  for (const [type, { panels, posts }] of styles) {
    const white = type === 4;
    scatter(tiles, panels, white ? steelPanel() : lotusPanel(), material, { size: 42, far: 275 });
    scatter(tiles, [...posts.values()], white ? steelPost() : castPost(), material, { size: 42, far: 230 });
  }
}

export function granitePaving(checker) {
  return canvas(512, 512, (x) => {
    const colors = checker ? [162, 137, 180, 152, 174, 127, 164, 149] : [174, 177, 183, 188, 171, 184, 176, 181];
    x.fillStyle = checker ? '#676661' : '#82837f';
    x.fillRect(0, 0, 512, 512);
    for (let row = 0; row < 8; row++) for (let col = 0; col < 6; col++) {
      const top = row * 64 + 1;
      const left = Math.floor(col * 512 / 6) + 1;
      const width = Math.floor((col + 1) * 512 / 6) - left - 1;
      const tone = colors[(row * 5 + col * 3 + Math.floor(row / 2)) % colors.length];
      const tile = x.createLinearGradient(left, top, left + width, top + 62);
      tile.addColorStop(0, `rgb(${tone + 5} ${tone + 6} ${tone + 6})`);
      tile.addColorStop(1, `rgb(${tone - 4} ${tone - 3} ${tone - 2})`);
      x.fillStyle = tile;
      x.fillRect(left, top, width, 62);
      x.fillStyle = '#ffffff22';
      x.fillRect(left + 1, top, width - 2, 1);
      x.fillStyle = '#33393229';
      x.fillRect(left + 1, top + 61, width - 2, 1);
    }
    // Hạt khoáng nhỏ, lặp theo cùng chu kỳ với viên đá.
    let seed = 86172;
    const sample = () => ((seed = seed * 48271 % 2147483647) / 2147483647);
    for (let i = 0; i < 12500; i++) {
      x.fillStyle = i % 3 === 0 ? '#33352d23' : '#f5efe238';
      x.fillRect(sample() * 512, sample() * 512, 0.6 + sample() * 1.5, 0.65 + sample() * 0.8);
    }
  }, true);
}
