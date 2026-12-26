import * as THREE from 'three';
import { bibTexture, clothMaterial, createAthlete, extraMaterial, limbSkin, textures } from './athlete.js';
import { dress } from './gear.js';
import { buildShoes, shoeMaterial as designMaterial } from './shoe.js';

// Người của người chơi: cộng các hướng biến đổi (gầy, đầy, cơ, cao, tuổi, nét mặt) vào khung gốc rồi may đồ lên người đó.
// Dữ liệu do tools/build_mannequin.py xuất ra. Đơn vị trong file là dm; ra khỏi đây thì mọi thứ tính bằng mét.

const BASE = `${import.meta.env.BASE_URL}me/`;
const files = new Map();
const images = new Map();
const TYPES = { f4: Float32Array, i2: Int16Array, u2: Uint16Array, u1: Uint8Array };

function file(name) {
  if (!files.has(name)) {
    files.set(name, fetch(`${BASE}${name}.bin`).then(async (res) => {
      if (!res.ok) throw new Error(`Không tải được ${name}`);
      const buf = await res.arrayBuffer();
      const n = new DataView(buf).getUint32(0, true);
      const info = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 4, n)));
      const out = { info };
      for (const [k, [at, len, type]] of Object.entries(info.data)) out[k] = new TYPES[type](buf, 4 + n + at, len);
      files.set(name, out);
      return out;
    }).catch((e) => { files.delete(name); throw e; }));
  }
  return files.get(name);
}

function image(name) {
  if (!images.has(name)) {
    images.set(name, new THREE.TextureLoader().loadAsync(`${BASE}${name}.webp`).then((t) => {
      t.colorSpace = THREE.SRGBColorSpace;
      t.flipY = false;
      t.anisotropy = 4;
      images.set(name, t);
      return t;
    }).catch((e) => { images.delete(name); throw e; }));
  }
  return images.get(name);
}

const skinOf = (me) => `${me.age >= 40 ? 'middleage' : 'young'}_asian_${me.sex === 'nu' ? 'female' : 'male'}`;
const meshHair = (me) => (me.hair === 'cua' ? 'short01' : me.hair); // đầu cua chỉ mượn vùng chân tóc

/** Tải những gì nhân vật này cần. Gọi lại với lựa chọn cũ thì xong ngay. */
export const prepare = (me) => Promise.all([
  file('body'), file(me.sex), file(`hair_${meshHair(me)}`), image(skinOf(me)),
  me.hair !== 'cua' && image(`hair_${me.hair}`), SHOES[me.shoes].mesh === 'shoes02' && image('shoes02'),
]);

// ---------- giày, đồ ----------

// stack: đế dày thêm bao nhiêu mét so với giày thường; wide: đế loe ra
export const SHOES = {
  tap: { mesh: 'shoes05', stack: 0.004, wide: 1.02 },
  carbon: { mesh: 'shoes05', stack: 0.017, wide: 1.07 },
  mong: { mesh: 'shoes05', stack: -0.005, wide: 0.98 },
  trail: { mesh: 'shoes02', stack: 0.006, wide: 1.05 },
  // có design: chỉ mượn phần tất của lưới có sẵn, còn giày dựng riêng trong shoe.js
  strides3: { mesh: 'shoes05', stack: 0.011, wide: 1, design: true },
  goyaplus: { mesh: 'shoes05', stack: 0.011, wide: 1, design: true },
};
// sleeve: tay áo dài tới đâu (1 là khuỷu, 2 là cổ tay, 0 là ba lỗ); fit: rộng thêm bao nhiêu dm ở thân, ở gấu tay
export const TOPS = {
  balo: { sleeve: 0, neck: [0.5, 0.25, 0.15], fit: [0.05, 0] },
  phong: { sleeve: 0.6, neck: [0.37, 0.16, 0.09], fit: [0.1, 0.2] },
  dai: { sleeve: 1.9, neck: [0.37, 0.14, 0.08], fit: [0.06, 0.03] },
};
// hem: quần dài tới đâu (1 là gối, 2 là cổ chân)
export const PANTS = {
  dui: { hem: 0.58, fit: 0.3 },
  lung: { hem: 0.84, fit: -0.02 },
  dai: { hem: 1.75, fit: -0.02 },
};

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

// ---------- chiều cao, cân nặng ra hình thể ----------

const TALL = 0.4;
const OLD = 0.5;
const middle = (sex) => (sex === 'nu' ? 1.56 : 1.68);
const tallOf = (me) => clamp((me.height / 100 - middle(me.sex)) / 0.2, -1, 1);
const oldOf = (me) => clamp((me.age - 25) / 65, 0, 0.62);

/** Cân nặng (kg) của người có độ gầy béo t (-2..2), tính từ thể tích lưới với khối lượng riêng bằng nước. */
function mass(shape, me, t) {
  const v = shape.info.volume;
  const pos = [clamp((t + 2) * 4, 0, 16), clamp(me.muscle, 0, 1), tallOf(me) + 1, clamp(oldOf(me) / OLD, 0, 1)];
  const size = [17, 2, 3, 2];
  let sum = 0;
  for (let c = 0; c < 16; c++) {
    let w = 1;
    let i = 0;
    pos.forEach((p, k) => {
      const lo = Math.min(size[k] - 2, Math.floor(p));
      const up = (c >> k) & 1;
      w *= up ? p - lo : 1 - (p - lo);
      i = i * size[k] + lo + up;
    });
    sum += w * v[i];
  }
  return sum * (me.height / 100) ** 3 * 1000;
}

/** Khoảng cân nặng dựng được cho chiều cao và vóc dáng này. */
export function massRange(me) {
  const shape = files.get(me.sex);
  return shape?.info ? [Math.ceil(mass(shape, me, -1.9)), Math.floor(mass(shape, me, 1.75))] : [38, 110];
}

function weights(shape, me) {
  let [a, b] = [-2, 2];
  for (let i = 0; i < 24; i++) { const m = (a + b) / 2; if (mass(shape, me, m) < me.weight) a = m; else b = m; }
  const thin = Math.max(0, -a);
  const fat = Math.max(0, a);
  const w = {
    thin1: Math.min(thin, 2 - thin), thin2: Math.max(0, thin - 1), fat1: Math.min(fat, 2 - fat), fat2: Math.max(0, fat - 1),
    muscle: me.muscle, tall: tallOf(me) * TALL, old: oldOf(me),
  };
  for (const k of ['face', 'eye', 'nose', 'mouth']) if (me[k]) w[`${k}${me[k]}`] = 1;
  return w;
}

function blend(shape, w, name, suffix) {
  const out = Float32Array.from(shape[name]);
  for (const k in w) {
    const d = shape[k + suffix];
    if (!w[k] || !d) continue;
    const f = w[k] * shape.info.scale[k][suffix ? 1 : 0];
    const at = shape[`${k}@`];
    if (at) for (let i = 0; i < at.length; i++) for (let c = 0; c < 3; c++) out[at[i] * 3 + c] += d[i * 3 + c] * f;
    else for (let i = 0; i < d.length; i++) out[i] += d[i] * f;
  }
  return out;
}

function normals(P, I, n = P.length / 3, map = null) {
  const N = new Float32Array(n * 3);
  for (let i = 0; i < I.length; i += 3) {
    const [a, b, c] = map ? [map[I[i]] * 3, map[I[i + 1]] * 3, map[I[i + 2]] * 3] : [I[i] * 3, I[i + 1] * 3, I[i + 2] * 3];
    const [ux, uy, uz] = [P[b] - P[a], P[b + 1] - P[a + 1], P[b + 2] - P[a + 2]];
    const [vx, vy, vz] = [P[c] - P[a], P[c + 1] - P[a + 1], P[c + 2] - P[a + 2]];
    const [x, y, z] = [uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx];
    for (const k of [a, b, c]) { N[k] += x; N[k + 1] += y; N[k + 2] += z; }
  }
  for (let i = 0; i < N.length; i += 3) {
    const l = Math.hypot(N[i], N[i + 1], N[i + 2]) || 1;
    N[i] /= l; N[i + 1] /= l; N[i + 2] /= l;
  }
  return N;
}

let links = null;
/** Danh sách đỉnh kề của lưới vải, tính một lần: của đỉnh i nằm ở list[at[i]] tới list[at[i + 1]]. */
function neighbours(I, n) {
  if (links) return links;
  const sets = Array.from({ length: n }, () => new Set());
  for (let i = 0; i < I.length; i += 3) for (const [a, b] of [[0, 1], [1, 2], [2, 0]]) { sets[I[i + a]].add(I[i + b]); sets[I[i + b]].add(I[i + a]); }
  const at = new Uint32Array(n + 1);
  sets.forEach((x, i) => { at[i + 1] = at[i] + x.size; });
  return (links = { at, list: Uint16Array.from(sets.flatMap((x) => [...x])) });
}

/** Trung bình các đỉnh kề, dùng để làm mịn pháp tuyến và căng vải. */
function around(A, { at, list }, out) {
  for (let i = 0; i < at.length - 1; i++) {
    let [x, y, z] = [0, 0, 0];
    const n = at[i + 1] - at[i];
    if (!n) { for (let k = 0; k < 3; k++) out[i * 3 + k] = A[i * 3 + k]; continue; }
    for (let j = at[i]; j < at[i + 1]; j++) { const q = list[j] * 3; x += A[q]; y += A[q + 1]; z += A[q + 2]; }
    out[i * 3] = x / n; out[i * 3 + 1] = y / n; out[i * 3 + 2] = z / n;
  }
  return out;
}

const pick = (A, map, s = 3) => { const out = new Float32Array(map.length * s); for (let i = 0; i < map.length; i++) for (let c = 0; c < s; c++) out[i * s + c] = A[map[i] * s + c]; return out; };

/** Tọa độ may đo của từng đỉnh, cùng công thức với fitting() trong tools/build_mannequin.py. */
function fitting(P, N, J) {
  const n = P.length / 3;
  const out = new Float32Array(n * 4);
  const [hip, neck, wide] = [J.pelvis.y, J.neck.y, Math.abs(J.armL.x)];
  const legs = ['L', 'R'].map((s) => { const h = J[`thigh${s}`]; const d = J[`shin${s}`].clone().sub(h); return [h, d, d.lengthSq()]; });
  for (let i = 0; i < n; i++) {
    const [x, y, z] = [P[i * 3], P[i * 3 + 1], P[i * 3 + 2]];
    const [h, d, q] = legs[x > 0 ? 0 : 1];
    out[i * 4] = x / wide;
    out[i * 4 + 1] = (y - hip) / (neck - hip);
    const up = smooth(0.72, 0.86, out[i * 4 + 1]);
    out[i * 4 + 2] = Math.tanh(N[i * 3 + 2] * 3) * (1 - up) + Math.tanh((z - J.armL.z) * 1.8) * up;
    out[i * 4 + 3] = ((x - h.x) * d.x + (y - h.y) * d.y + (z - h.z) * d.z) / q;
  }
  return out;
}

/** Lớn hơn 0 là nằm trong bộ đồ; cùng công thức với shader ở athlete.js. */
function inside(F, L, i, { sleeve, hem, neck, hole: [hy, hw, hh] }, top = 0) {
  const u = Math.abs(F[i * 4]);
  top ||= u > 0.43 ? 1.16 : 1.07; // từ đây trở lên là cổ và cằm, không có vải
  const v = F[i * 4 + 1];
  const [r, f, b] = neck;
  const arm = sleeve ? (sleeve - L[i * 2]) * 2.2 : Math.min(Math.hypot((u - 1.16) / hw, (v - hy) / hh) - 1, (0.12 - L[i * 2]) * 2.2);
  const nu = u - 0.5 * Math.max(0, v - 0.96); // cổ áo xiên theo dốc vai
  const front = 1 - Math.hypot(nu / r, Math.min(v - 1.04, 0) / f);
  const back = 1 - Math.hypot(nu / r, Math.min(v - 1.06, 0) / b);
  return Math.min(arm, (top - v) * 2, -(back + (front - back) * clamp(F[i * 4 + 2] * 0.5 + 0.5, 0, 1)), (hem - L[i * 2 + 1]) * 1.2);
}

/** Bỏ những tam giác không bao giờ thấy, ở cả lưới kỹ lẫn lưới thô. */
function trim(I, full, keep) {
  const out = [];
  let cut = 0;
  for (let i = 0; i < I.length; i += 3) {
    if (i === full) cut = out.length;
    if (keep(I[i], I[i + 1], I[i + 2])) out.push(I[i], I[i + 1], I[i + 2]);
  }
  return [new Uint16Array(out), cut];
}

function geometry({ P, N, J, W, I, full, uv, color, extra = {} }, mm) {
  const g = new THREE.BufferGeometry();
  const Q = new Float32Array(P.length);
  for (let i = 0; i < P.length; i += 3) mm(P, i, Q);
  const M = new Int8Array((P.length / 3) * 4);
  for (let i = 0; i < P.length / 3; i++) for (let c = 0; c < 3; c++) M[i * 4 + c] = Math.round(N[i * 3 + c] * 127);
  g.setAttribute('position', new THREE.BufferAttribute(Q, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(M, 4, true));
  g.setAttribute('skinIndex', new THREE.BufferAttribute(J, 4));
  g.setAttribute('skinWeight', new THREE.BufferAttribute(W, 4, true));
  if (uv) g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  if (color) g.setAttribute('color', new THREE.BufferAttribute(color, 4, true));
  for (const [k, [a, s]] of Object.entries(extra)) g.setAttribute(k, new THREE.BufferAttribute(a, s));
  g.setIndex(new THREE.BufferAttribute(I, 1));
  g.setDrawRange(0, full);
  return g;
}

/** Phụ kiện bám theo thân: mỗi đỉnh tính từ ba đỉnh thân. */
function cling(src, k, part, P) {
  const s = part.scale.map(([a, b, d], c) => Math.abs(P[a * 3 + c] - P[b * 3 + c]) / d);
  const [ref, mix, off] = [src[`${k}B`], src[`${k}M`], src[`${k}O`]];
  const out = new Float32Array(part.n * 3);
  for (let i = 0; i < part.n; i++) {
    const [a, b] = [mix[i * 2], mix[i * 2 + 1]];
    const w = [a, b, 1 - a - b];
    for (let c = 0; c < 3; c++) {
      let v = off[i * 3 + c] * s[c];
      for (let j = 0; j < 3; j++) v += w[j] * P[ref[i * 3 + j] * 3 + c];
      out[i * 3 + c] = v;
    }
  }
  return out;
}

const X = new THREE.Vector3(1, 0, 0);
const DOWN = new THREE.Vector3(0, -1, 0);
/** Hệ trục có trục đầu theo a, trục hai nằm trong mặt phẳng (a, b). */
function frame(a, b) {
  const x = a.clone().normalize();
  const y = b.clone().addScaledVector(x, -b.dot(x)).normalize();
  return new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, y, new THREE.Vector3().crossVectors(x, y)));
}

/** Phép xoay đưa tay chân ở dáng gốc về thẳng đứng, như align_mats() trong tools/build_athletes.py. */
function align(J) {
  const out = {};
  const put = (k, to, a, b) => { out[k] = to.clone().multiply(frame(a, b).invert()).toArray(); };
  for (const s of ['L', 'R']) {
    const ua = J[`fore${s}`].clone().sub(J[`arm${s}`]);
    const fa = J[`hand${s}`].clone().sub(J[`fore${s}`]);
    const hinge = new THREE.Vector3().crossVectors(ua, fa);
    const arm = frame(DOWN, new THREE.Vector3(-1, 0, 0));
    const leg = frame(DOWN, X);
    put(`arm${s}`, arm, ua, hinge);
    put(`fore${s}`, arm, fa, hinge);
    put(`thigh${s}`, leg, J[`shin${s}`].clone().sub(J[`thigh${s}`]), X);
    put(`shin${s}`, leg, J[`foot${s}`].clone().sub(J[`shin${s}`]), X);
    const d = J[`toe${s}`].clone().sub(J[`foot${s}`]);
    out[`foot${s}`] = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), -Math.atan2(d.x, d.z) * 0.8).toArray();
  }
  return out;
}

// ---------- vật liệu riêng ----------

function shoeMaterial(map, { shoe, sole, sock, low }) {
  const mat = new THREE.MeshStandardMaterial({ map, roughness: 0.6, side: THREE.DoubleSide });
  mat.customProgramCacheKey = () => `shoe ${low}`;
  mat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, { uShoe: { value: new THREE.Color(shoe) }, uSole: { value: new THREE.Color(sole) }, uSock: { value: new THREE.Color(sock) } });
    sh.vertexShader = `attribute vec2 aSole;\nvarying vec2 vSole;\n${sh.vertexShader}`.replace('#include <begin_vertex>', '#include <begin_vertex>\nvSole = aSole;');
    sh.fragmentShader = `varying vec2 vSole;\nuniform vec3 uShoe, uSole, uSock;\n${sh.fragmentShader}`.replace('#include <map_fragment>', /* glsl */ `#include <map_fragment>
      if (vSole.y > 0.5 && vSole.x > ${low ? '0.62' : '9.0'}) discard; // tất cổ thấp
      float edge = clamp(vSole.x / max(fwidth(vSole.x), 1e-5) + 0.5, 0.0, 1.0);
      vec3 upper = min(1.0, 0.42 + diffuseColor.r * 0.72) * uShoe;
      diffuseColor.rgb = vSole.y > 0.5 ? uSock * 0.9 : mix(uSole * (0.72 + 0.28 * diffuseColor.r), upper, edge);`);
  };
  return mat;
}

function hairMaterial(map, color, plane) {
  const mat = new THREE.MeshStandardMaterial({ map, roughness: 0.5, alphaTest: 0.38, side: THREE.DoubleSide, alphaToCoverage: true });
  mat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, { uHair: { value: new THREE.Color(color) }, uPlane: { value: plane ?? new THREE.Vector4(0, 0, 0, -1) } });
    sh.vertexShader = `varying vec3 vRest;\n${sh.vertexShader}`.replace('#include <begin_vertex>', '#include <begin_vertex>\nvRest = position;');
    sh.fragmentShader = `varying vec3 vRest;\nuniform vec3 uHair;\nuniform vec4 uPlane;\n${sh.fragmentShader}`.replace('#include <map_fragment>', /* glsl */ `
      if (dot(uPlane.xyz, vRest) + uPlane.w > 0.0) discard; // phần tóc nằm trong mũ
      #include <map_fragment>
      diffuseColor.rgb *= uHair * 5.0;`);
  };
  return mat;
}

// ---------- dựng ----------

/** Người chơi đã mặc đồ, sẵn sàng chạy. Phải gọi prepare() với cùng lựa chọn trước. */
export const createMe = (me, race, beat) => createAthlete(mannequin(me, bibTexture(me.bib, me.name || 'Chạy đi', race)), { ...me, beat });

function mannequin(me, bib) {
  const body = files.get('body');
  const shape = files.get(me.sex);
  const hair = files.get(`hair_${meshHair(me)}`);
  const w = weights(shape, me);
  const P = blend(shape, w, 'P', '');
  const { bones, parent, parts, full, top, sole } = body.info;
  const J = {};
  bones.forEach((b, i) => {
    J[b] = new THREE.Vector3(...shape.info.joints[i]);
    for (const k in w) if (w[k]) J[b].addScaledVector(new THREE.Vector3(...shape.info.jointShift[k][i]), w[k]);
  });
  // lỗ nách áo ba lỗ [cao, rộng, sâu]; đồ nữ khoét nhỏ hơn và luôn có áo lót thể thao bên trong
  const cut = { ...TOPS[me.top], hem: PANTS[me.pants].hem, hole: me.sex === 'nu' ? [0.87, 0.42, 0.17] : [0.8, 0.47, 0.3], bra: me.sex === 'nu' };
  const size = me.height / 100 / (P[top * 3 + 1] - P[sole * 3 + 1]);

  // giày: phần đế kéo xuống cho dày thêm rồi nâng cả người lên theo
  const model = SHOES[me.shoes];
  const shoe = parts[model.mesh];
  const S = cling(body, model.mesh, shoe, P);
  let low = Infinity;
  for (let i = 1; i < S.length; i += 3) low = Math.min(low, S[i]);
  const line = low + 0.24;
  const rest = new Float32Array(S.length / 3);
  const stack = model.stack / size;
  for (let i = 0; i < S.length; i += 3) {
    const h = S[i + 1] - line;
    rest[i / 3] = h;
    const k = clamp(-h / 0.24, 0, 1);
    const toe = J[S[i] > 0 ? 'toeL' : 'toeR'];
    const mid = J[S[i] > 0 ? 'footL' : 'footR'].x * 0.5 + toe.x * 0.5;
    S[i] = mid + (S[i] - mid) * (1 + (model.wide - 1) * smooth(0, 0.5, k));
    S[i + 1] -= stack * smooth(0, 0.7, k) - (model.stack > 0.01 ? 0.09 * smooth(0.25, 1.1, S[i + 2] - toe.z) * k : 0);
  }
  const ground = low - Math.max(0, stack) + Math.min(0, -stack);
  const mm = (A, i, out) => { out[i] = A[i] * size; out[i + 1] = (A[i + 1] - ground) * size; out[i + 2] = A[i + 2] * size; };
  const metre = (v) => new THREE.Vector3(v.x * size, (v.y - ground) * size, v.z * size);

  // da: cắt bỏ chỗ đã có vải che
  const N = normals(P, body.sI.subarray(0, full.s), P.length / 3, body.sS);
  const sP = pick(P, body.sS);
  const sN = pick(N, body.sS);
  const sF = fitting(sP, sN, J);
  const [sI, sFull] = trim(body.sI, full.s, (...v) => v.some((i) => inside(sF, body.sL, i, cut) < 0.12 + 0.15 * smooth(0.78, 0.88, sF[i * 4 + 1])));
  const color = new Uint8Array((sP.length / 3) * 4).fill(255);
  const root = new THREE.Color(me.hairColor);
  const tint = [root.r, root.g, root.b].map((v, i) => clamp(Math.max(v * 1.3, 0.026) / [0.62, 0.34, 0.23][i], 0, 0.95)); // chia cho màu da để ra đúng màu tóc
  const dark = new Float32Array(P.length / 3);
  hair.scalp.forEach((v, i) => { dark[v] = (hair.dark[i] / 255) * (me.hair === 'cua' ? 0.93 : 1); });
  body.sS.forEach((v, i) => { if (dark[v]) tint.forEach((t, c) => { color[i * 4 + c] = Math.round(255 * (1 - dark[v] * (1 - t))); }); });

  // vải: nới ra khỏi người tùy kiểu đồ
  const C = blend(shape, w, 'C', 'C');
  const cloth = body.cI.subarray(0, full.c);
  let cN = normals(C, cloth);
  let cF = fitting(C, cN, J);
  const [wide, flare] = TOPS[me.top].fit;
  const legs = PANTS[me.pants].fit;
  for (let i = 0; i < C.length / 3; i++) {
    const [arm, leg] = [body.cL[i * 2], body.cL[i * 2 + 1]];
    const v = cF[i * 4 + 1];
    const side = clamp(Math.sign(C[i * 3]) * cN[i * 3] * 1.4 + 0.55, 0.12, 1); // mặt trong đùi thì không phồng để hai ống khỏi đâm nhau
    const shirt = arm > 0.12 ? wide * 0.4 + flare * smooth(0.12, cut.sleeve || 1, arm) : wide * smooth(1.05, 0.8, v);
    const trousers = legs > 0 ? 0.05 + (legs - 0.05) * side * smooth(0.05, cut.hem, leg) : legs;
    const strap = arm > 0.12 ? 0 : 0.03 * smooth(0.84, 0.94, v); // quai áo nằm hẳn trên vai, không để da lòi lên
    const push = strap + (arm > 0.12 ? shirt : trousers + (shirt - trousers) * smooth(0.1, 0.16, v));
    for (let c = 0; c < 3; c++) C[i * 3 + c] += cN[i * 3 + c] * push;
  }
  // vải căng qua chỗ lõm chứ không ôm sát theo từng nếp cơ thể
  const near = neighbours(cloth, C.length / 3);
  const mid = new Float32Array(C.length);
  for (let n = 0; n < 24; n++) {
    around(C, near, mid);
    for (let i = 0; i < C.length / 3; i++) {
      const v = cF[i * 4 + 1];
      if (body.cL[i * 2] > 0.12 || v < 0.16 || v > 0.9) continue;
      const [x, z] = [C[i * 3], C[i * 3 + 2] - J.chest.z]; // chỉ kéo ra xa trục thân, không ép vào người
      if ((mid[i * 3] - x) * x + (mid[i * 3 + 2] - C[i * 3 + 2]) * z > 0) for (let c = 0; c < 3; c++) C[i * 3 + c] = mid[i * 3 + c];
    }
  }
  cN = normals(C, cloth);
  let even = cN;
  for (let n = 0; n < 14; n++) even = around(even, near, new Float32Array(C.length));
  cF = fitting(C, even, J);
  const [cI, cFull] = trim(body.cI, full.c, (...v) => v.some((i) => inside(cF, body.cL, i, cut, 9) > -0.08));

  // mắt, lông mi, lông mày gộp một lưới
  const bits = ['eye', 'eyelashes02', ['eyebrow010', 'eyebrow001', 'eyebrow012'][me.brow]];
  const eyes = cling(body, 'eye', parts.eye, P);
  const eyeX = eyes.reduce((t, v, i) => (i % 3 ? t : t + Math.abs(v)), 0) / (eyes.length / 3);
  const join = { P: [], N: [], J: [], W: [], U: [], K: [], high: [], low: [] };
  let from = 0;
  for (const k of bits) {
    const p = parts[k];
    const V = k === 'eye' ? eyes : cling(body, k, p, P);
    const [I, weld] = [body[`${k}I`], body[`${k}S`]];
    const vn = normals(V, I.subarray(0, p.full), p.n, weld);
    if (k.startsWith('eyebrow')) for (let i = 0; i < V.length; i += 3) {
      for (let c = 0; c < 3; c++) V[i + c] += vn[i + c] * 0.025; // nhấc khỏi da để không bị trán che
      V[i + 1] += 0.03 + Math.max(0, eyeX - Math.abs(V[i])) * 0.14; // đầu lông mày hơi nhướng cho mặt đỡ cau có
    }
    join.P.push(...pick(V, weld));
    join.N.push(...pick(vn, weld));
    for (const [a, b] of [['J', 'J'], ['W', 'W'], ['U', 'U']]) join[a].push(...body[k + b]);
    for (let i = 0; i < weld.length; i++) join.K.push(k === 'eye' ? 0 : 2);
    I.forEach((v, i) => join[i < p.full ? 'high' : 'low'].push(v + from));
    from += weld.length;
  }

  const layer = (src, k, p, V, extra, only) => {
    const weld = src[`${k}S`];
    const [I, high] = only ? trim(src[`${k}I`], p.full, only) : [src[`${k}I`], p.full];
    return geometry({ P: pick(V, weld), N: pick(normals(V, src[`${k}I`].subarray(0, p.full), p.n, weld), weld), J: src[`${k}J`], W: src[`${k}W`], I, full: high, uv: src[`${k}U`], extra }, mm);
  };
  const soles = new Float32Array(body[`${model.mesh}S`].length * 2);
  body[`${model.mesh}S`].forEach((v, i) => { soles[i * 2] = rest[v]; soles[i * 2 + 1] = body[`${model.mesh}K`][i]; });

  const worn = { P, N, C, cN, cF, eyes, J, metre, size, puff: me.hair === 'cua' ? 0.02 : hair.info.puff, cap: body.capI, ring: body.ring };
  const locks = me.hair !== 'cua' && cling(hair, 'h', hair.info.part, P);
  const gear = dress(me, { ...worn, locks: locks || [] });
  const geos = [
    geometry({ P: sP, N: sN, J: body.sJ, W: body.sW, I: sI, full: sFull, uv: body.sU, color, extra: { aFit: [sF, 4], aLimb: [body.sL, 2] } }, mm),
    geometry({ P: C, N: cN, J: body.cJ, W: body.cW, I: cI, full: cFull, extra: { aFit: [cF, 4], aLimb: [body.cL, 2] } }, mm),
    geometry({ P: new Float32Array(join.P), N: new Float32Array(join.N), J: new Uint8Array(join.J), W: new Uint8Array(join.W), I: new Uint16Array([...join.high, ...join.low]), full: join.high.length, uv: new Float32Array(join.U), extra: { aKind: [new Uint8Array(join.K), 1] } }, mm),
    layer(body, model.mesh, shoe, S, { aSole: [soles, 2] }, model.design && ((a) => soles[a * 2 + 1] > 0.5)),
  ];
  const mats = [
    limbSkin(images.get(skinOf(me)), me, cut),
    clothMaterial({ jersey: me.color, trim: me.trim, shorts: me.pantsColor, pattern: me.pattern, bib, cut }),
    extraMaterial({ hair: me.hairColor, shoes: me.shoeColor, brow: me.brow === 1 ? 1.4 : 1.8 }),
    shoeMaterial(model.mesh === 'shoes02' ? images.get('shoes02') : textures.parts, { shoe: me.shoeColor, sole: me.soleColor, sock: me.sockColor, low: me.socks === 'thap' }),
  ];
  if (model.design) {
    const feet = ['L', 'R'].map((c) => {
      const s = c === 'L' ? 1 : -1;
      const o = { s, x0: Infinity, x1: -Infinity, z0: Infinity, z1: -Infinity, leg: [] };
      body[`${model.mesh}S`].forEach((v, i) => {
        const [x, y, z] = [S[v * 3], S[v * 3 + 1] - ground, S[v * 3 + 2]];
        if (x * s < 0) return;
        if (soles[i * 2 + 1] > 0.5) o.leg.push([x, y, z]);
        else Object.assign(o, { x0: Math.min(o.x0, x), x1: Math.max(o.x1, x), z0: Math.min(o.z0, z), z1: Math.max(o.z1, z) });
      });
      return { ...o, foot: bones.indexOf(`foot${c}`), toe: bones.indexOf(`toe${c}`), shin: bones.indexOf(`shin${c}`) };
    });
    geos.push(geometry(buildShoes(me.shoes, feet, ground), mm));
    mats.push(designMaterial(me.shoes, me.plusTone));
  }
  if (me.hair !== 'cua') {
    geos.push(layer(hair, 'h', hair.info.part, locks));
    mats.push(hairMaterial(images.get(`hair_${me.hair}`), me.hairColor, gear.plane));
  }
  const at = Object.fromEntries(bones.map((b) => [b, metre(J[b])]));
  return {
    geos, mats, gear, bib,
    info: { name: 'me', sex: me.sex, bones, parent, joints: bones.map((b) => at[b].toArray()), align: align(J), height: (P[top * 3 + 1] - ground) * size },
  };
}
