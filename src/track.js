// Hình học đường chạy 400 m tiêu chuẩn.
//
// Mọi thứ trên sân dùng toạ độ (s, d):
//   s = quãng đường dọc theo vạch đo, tính từ vạch đích, chạy ngược chiều kim đồng hồ
//   d = khoảng cách ngang so với vạch đo, dương là ra phía khán đài
// Khán đài chính nằm ở phía +z, đoạn thẳng về đích chạy theo hướng +x.

export const LANES = 8;
export const LANE_W = 1.35;
export const R = 36.8;
export const STRAIGHT = 84.39;
export const HALF = STRAIGHT / 2;
export const INNER = -0.3;
export const OUTER = INNER + LANES * LANE_W;
export const CURVE = Math.PI * R;
export const LAP = 2 * (STRAIGHT + CURVE); // = 400 m
export const HOME = 2 * CURVE + STRAIGHT; // chỗ bắt đầu đoạn thẳng về đích
export const WALL_D = 15.5; // mép bảng quảng cáo, giới hạn chạy tự do

export const laneD = (i) => INNER + (i + 0.5) * LANE_W;
export const wrap = (s) => ((s % LAP) + LAP) % LAP;

export function isCurve(s) {
  const u = wrap(s);
  return u < CURVE || (u >= CURVE + STRAIGHT && u < 2 * CURVE + STRAIGHT);
}

/** (s, d) -> vị trí thế giới. yaw tăng liên tục qua từng vòng nên camera không bị giật. */
export function sample(s, d = 0, out = {}) {
  const lap = Math.floor(s / LAP);
  const u = s - lap * LAP;
  const r = R + d;
  let yaw;
  if (u < CURVE) {
    const th = u / R;
    yaw = Math.PI / 2 + th;
    out.x = HALF + Math.sin(th) * r;
    out.z = Math.cos(th) * r;
    out.curved = true;
  } else if (u < CURVE + STRAIGHT) {
    yaw = Math.PI * 1.5;
    out.x = HALF - (u - CURVE);
    out.z = -r;
    out.curved = false;
  } else if (u < 2 * CURVE + STRAIGHT) {
    const th = (u - CURVE - STRAIGHT) / R;
    yaw = Math.PI * 1.5 + th;
    out.x = -HALF - Math.sin(th) * r;
    out.z = -Math.cos(th) * r;
    out.curved = true;
  } else {
    yaw = Math.PI * 2.5;
    out.x = -HALF + (u - 2 * CURVE - STRAIGHT);
    out.z = r;
    out.curved = false;
  }
  out.yaw = yaw + lap * Math.PI * 2;
  return out;
}

/**
 * Đường chạy 100 m: đoạn thẳng về đích chỉ dài 84 m nên được kéo thẳng thêm ra phía sau, không vòng theo khúc cua.
 * Qua vạch đích thì lại theo đường chạy bình thường.
 */
export function sampleStraight(s, d = 0, out = {}) {
  sample(Math.max(s, HOME), d, out);
  out.x -= Math.max(0, HOME - s);
  return out;
}

/** Vị trí thế giới -> (s, d) gần nhất. */
export function project(x, z, out = {}) {
  if (x > HALF) {
    const dx = x - HALF;
    out.s = Math.atan2(dx, z) * R;
    out.d = Math.hypot(dx, z) - R;
  } else if (x < -HALF) {
    const dx = -(x + HALF);
    out.s = CURVE + STRAIGHT + Math.atan2(dx, -z) * R;
    out.d = Math.hypot(dx, z) - R;
  } else if (z < 0) {
    out.s = CURVE + (HALF - x);
    out.d = -z - R;
  } else {
    out.s = 2 * CURVE + STRAIGHT + (x + HALF);
    out.d = z - R;
  }
  return out;
}

/** Một mét theo s dài bao nhiêu mét thật ở chỗ cách mép trong d. */
export const lengthScale = (s, d) => (isCurve(s) ? (R + d) / R : 1);
/** Chạy ở làn ngoài trong khúc cua thì phải chạy xa hơn: hệ số quy đổi m thật -> m theo s. */
export const paceScale = (s, d) => (isCurve(s) ? R / (R + d) : 1);

/** Hiệu góc a - b, đưa về [-PI, PI]. */
export function angleDiff(a, b) {
  let x = (a - b) % (Math.PI * 2);
  if (x > Math.PI) x -= Math.PI * 2;
  if (x < -Math.PI) x += Math.PI * 2;
  return x;
}
