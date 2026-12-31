// Đường chạy theo một tuyến phố bất kỳ, dùng cùng kiểu toạ độ (s, d) với sân vận động:
//   s = số mét dọc theo cung đường, d = lệch ngang so với mép trái làn chạy, dương là sang phải.

import { INNER, OUTER } from './track.js';

export const MID = (INNER + OUTER) / 2;
export const HALF_W = (OUTER - INNER) / 2;
export const RAIL = -0.03; // ngoài phố được chạy lấn qua mép làn chừng này để áp sát rào (rào cách mép làn 0,35 m)

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

/** Giải nén chuỗi toạ độ lưu dạng chênh lệch, đơn vị dm. */
export function unpack(list, from = 0) {
  const out = [];
  let x = 0;
  let z = 0;
  for (let i = from; i < list.length; i += 2) {
    x += list[i];
    z += list[i + 1];
    out.push([x / 10, z / 10]);
  }
  return out;
}

export class Road {
  /** Bản đồ lưu cứ 3 m một điểm. Rào, tên phố, vạch sang đường đều ghi theo số mét đó nên không được đo lại chiều dài. */
  constructor(packed, length, widths = null) {
    let p = unpack(packed);
    this.widths = widths ? Float32Array.from(widths, (v) => (v.charCodeAt(0) - 48) / 10) : null;
    const at = p.map((_, i) => Math.min(i * 3, length));
    for (let k = 0; k < 2; k++) p = p.map((q, i) => {
      if (!i || i === p.length - 1) return q;
      // Đoạn cuối có thể ngắn hơn 3 m, nên nội suy theo khoảng cách thật trước khi làm mượt.
      const ratio = (at[i] - at[i - 1]) / (at[i + 1] - at[i - 1]);
      return q.map((v, axis) => (v + p[i - 1][axis] * (1 - ratio) + p[i + 1][axis] * ratio) / 2);
    });
    this.length = length;

    // chia nhỏ ra từng mét
    const n = length + 1;
    this.n = n;
    this.x = new Float32Array(n);
    this.z = new Float32Array(n);
    this.yaw = new Float32Array(n);
    this.kappa = new Float32Array(n);
    for (let i = 0, k = 0; i < n; i++) {
      while (k < at.length - 2 && at[k + 1] < i) k++;
      const t = clamp((i - at[k]) / (at[k + 1] - at[k]), 0, 1);
      this.x[i] = p[k][0] + (p[k + 1][0] - p[k][0]) * t;
      this.z[i] = p[k][1] + (p[k + 1][1] - p[k][1]) * t;
    }
    for (let i = 0; i < n; i++) {
      const a = Math.max(0, i - 1);
      const b = Math.min(n - 1, i + 1);
      let y = Math.atan2(this.x[b] - this.x[a], this.z[b] - this.z[a]);
      if (i) y += Math.round((this.yaw[i - 1] - y) / (Math.PI * 2)) * Math.PI * 2;
      this.yaw[i] = y;
    }
    for (let i = 0; i < n; i++) {
      const a = Math.max(0, i - 2);
      const b = Math.min(n - 1, i + 2);
      this.kappa[i] = (this.yaw[b] - this.yaw[a]) / (b - a);
    }
  }

  mix(list, s) {
    const u = clamp(s, 0, this.n - 1);
    const i = Math.min(this.n - 2, Math.floor(u));
    return list[i] + (list[i + 1] - list[i]) * (u - i);
  }

  /** (s, d) -> vị trí. Trước vạch xuất phát và sau vạch đích thì kéo thẳng thêm. */
  at(s, d = MID, out = {}) {
    const yaw = this.mix(this.yaw, s);
    const over = s < 0 ? s : Math.max(0, s - (this.n - 1));
    const lane = d - MID;
    const edge = clamp(lane, -HALF_W, HALF_W);
    const side = edge * this.lateral(s) + (lane - edge);
    out.x = this.mix(this.x, s) + Math.sin(yaw) * over - Math.cos(yaw) * side;
    out.z = this.mix(this.z, s) + Math.cos(yaw) * over + Math.sin(yaw) * side;
    out.yaw = yaw;
    return out;
  }

  // cùng cách gọi với bản rút gọn bên dưới
  place(s, d, out) { return this.at(s, d, out); }
  here(s) { return s; }
  real(s) { return s; }
  progressAt(s) { return s >= 0 && s <= this.length ? s : null; }

  lateral(s) {
    if (!this.widths) return 1;
    const u = clamp(s, 0, this.length) / 3;
    const i = Math.floor(u);
    const a = this.widths[i];
    return (a + ((this.widths[i + 1] ?? a) - a) * (u - i)) / HALF_W;
  }

  /** Độ cong, dương là đang rẽ trái. */
  bend(s) {
    return s < 0 || s > this.n - 1 ? 0 : this.mix(this.kappa, s);
  }

  /** Ôm cua phía trong thì tiến nhanh hơn, chạy vòng ngoài thì xa hơn. */
  pace(s, d) {
    return clamp(1 / Math.max(0.3, 1 + this.bend(s) * (d - MID) * this.lateral(s)), 0.5, 2);
  }
}

/**
 * Bản rút gọn: chỉ chạy những đoạn chọn sẵn, đúng tỉ lệ thật; giữa hai đoạn thì chuyển cảnh.
 * legs = [[từ mét thứ mấy của cung đường, dài bao nhiêu mét, tên], ...]
 */
export class Highlights {
  constructor(road, legs) {
    this.road = road;
    this.legs = [];
    let p = 0;
    for (const [from, length, name] of legs) {
      this.legs.push({ p, from: from < 0 ? road.length + from : from, length, name });
      p += length;
    }
    this.length = p;
    this.now = 0;
  }

  leg(p) {
    let i = 0;
    while (i < this.legs.length - 1 && p >= this.legs[i + 1].p) i++;
    return i;
  }

  /** Số mét đã chạy -> vị trí thật trên cung đường. */
  real(p) {
    const g = this.legs[this.leg(p)];
    return g.from + p - g.p;
  }

  /** Vị trí thật -> tiến độ trong bản rút gọn, hoặc null nếu đoạn đó không được chạy. */
  progressAt(s) {
    const g = this.legs.find(({ from, length }) => s >= from && s < from + length);
    return g ? g.p + s - g.from : null;
  }

  /** Như real, nhưng coi như đoạn đang chạy kéo dài mãi: người ở trước và sau chỗ chuyển cảnh vẫn hiện liền mạch. */
  here(p) {
    const g = this.legs[this.now];
    return g.from + p - g.p;
  }

  at(p, d, out) { return this.road.at(this.here(p), d, out); }
  place(p, d, out) { return this.road.at(this.real(p), d, out); }
  bend(p) { return this.road.bend(this.here(p)); }
  pace(p, d) { return this.road.pace(this.here(p), d); }
}
