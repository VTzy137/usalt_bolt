import { angleDiff } from './track.js';

const SAMPLE = 5;
const VISIT_GAP = 120;

/** Tìm các lượt qua địa danh. Mỗi ghim có thể giới hạn khoảng cách nhìn ở trường thứ sáu. */
export function locateLandmarks(road, marks) {
  const stops = [];
  const passes = [];
  for (const [id, name, x, z, , viewDistance = Infinity] of marks) {
    if (!name) continue;
    const distanceAt = (s) => Math.hypot(road.x[s] - x, road.z[s] - z);
    let closest = 0;
    let minimum = Infinity;
    for (let s = 0; s < road.n; s += SAMPLE) {
      const d = distanceAt(s);
      if (d < minimum) [closest, minimum] = [s, d];
    }
    if (minimum > viewDistance) continue;
    const stop = { id, name, x, z, s: closest };
    stops.push(stop);
    const limit = Math.min(viewDistance, Math.max(64, minimum + 40));
    let visit = null;
    const add = () => {
      if (!visit) return;
      let { s, dist } = visit;
      for (let k = Math.max(0, s - SAMPLE); k <= Math.min(road.n - 1, visit.s + SAMPLE); k++) {
        const d = distanceAt(k);
        if (d < dist) [s, dist] = [k, d];
      }
      passes.push({ ...stop, s, dist });
    };
    for (let s = 0; s < road.n; s += SAMPLE) {
      const dist = distanceAt(s);
      if (dist > limit) continue;
      if (!visit || s - visit.end > VISIT_GAP) {
        add();
        visit = { s, dist, end: s };
      }
      visit.end = s;
      if (dist < visit.dist) Object.assign(visit, { s, dist });
    }
    add();
  }
  return { stops: stops.sort((a, b) => a.s - b.s), passes: passes.sort((a, b) => a.s - b.s) };
}

/** Chỉ dẫn trên đúng lượt đường. Góc rẽ và tên phố đổi theo chiều người xem đang đi. */
export function turnGuideAt(turns, s, direction, street) {
  const isNear = (turn) => {
    const distance = (turn.s - s) * direction;
    return distance >= -2 && distance <= 180;
  };
  const next = direction > 0 ? turns.find(isNear) : turns.findLast(isNear);
  if (!next) return null;
  const distance = Math.round((next.s - s) * direction / 5) * 5;
  const gap = distance <= 5 ? 'Ngay đây' : `${distance} m`;
  if (next.kind === 'turn') return { kind: 'turn', text: `↶ ${gap} · Quay đầu` };
  const left = next.turn * direction > 0;
  const side = left ? 'trái' : 'phải';
  const streetAfter = street(next.s + 24 * direction);
  const changesStreet = streetAfter && streetAfter !== street(next.s - 24 * direction);
  const text = `${left ? '↰' : '↱'} ${gap} · ${changesStreet ? `Rẽ ${side} vào ${streetAfter}` : `Cua ${side}`}`;
  return { kind: 'corner', text };
}

/** Biển hoặc địa danh sắp tới, chọn theo chiều di chuyển trên đúng lượt đường. */
export function guideAt(markers, player) {
  let chosen = null;
  let score = Infinity;
  const direction = player.back ? -1 : 1;
  for (const marker of markers) {
    const gap = (marker.p - player.progress) * direction;
    if (gap < -10 || gap > 105) continue;
    const priority = { turn: 24, place: 12, cut: 12 }[marker.kind] ?? 0;
    const value = Math.abs(gap) - priority + (gap < 0 ? 7 : 0);
    if (value < score) {
      chosen = marker;
      score = value;
    }
  }
  if (!chosen) return null;
  const marker = chosen;
  const dx = (marker.target?.x ?? marker.x) - player.x;
  const dz = (marker.target?.z ?? marker.z) - player.z;
  const bearing = angleDiff(Math.atan2(dx, dz), player.head);
  const side = Math.abs(bearing) < 0.44 ? 'Phía trước' : Math.abs(bearing) > 2.58 ? 'Phía sau' : bearing > 0 ? 'Bên trái' : 'Bên phải';
  const distance = Math.hypot(dx, dz);
  const detail = distance < 5 ? 'Ngay tại đây' : `${side} · ${Math.max(5, Math.round(distance / 5) * 5)} m`;
  return { kind: marker.kind, name: marker.name, detail: marker.kind === 'cut' ? `${detail} · giờ chốt ${marker.close}` : detail };
}
