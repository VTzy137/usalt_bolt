import * as THREE from 'three';
import { FONT, canvas } from './kit.js';

// Đồ đeo trên người: mũ, băng đô, kính, đồng hồ, đai gel. Mỗi món đo theo đúng thân người đang mặc rồi gắn cứng vào một khúc xương.
// Số đo vào tính bằng dm như trong mannequin.js.

const SLOPE = 0.16; // vành mũ thấp dần ra sau gáy, khớp với tools/build_mannequin.py
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

/** Bán kính ngoài cùng của một vòng điểm theo từng góc, đã làm mượt. */
function contour(points, bins) {
  const r = new Float32Array(bins);
  for (const [a, b] of points) {
    const k = Math.round((Math.atan2(a, b) / (Math.PI * 2)) * bins + bins) % bins;
    r[k] = Math.max(r[k], Math.hypot(a, b));
  }
  for (let n = 0; n < bins; n++) for (let i = 0; i < bins; i++) if (!r[i]) r[i] = (r[(i + 1) % bins] + r[(i + bins - 1) % bins]) / 2;
  return r.map((_, i) => Math.max(r[i], (r[(i + 1) % bins] + r[(i + bins - 1) % bins] + r[i]) / 3));
}

/** Dải băng ôm theo một vòng đo, dựng quanh gốc tọa độ, trục y dọc theo khúc thân. */
function band(radius, height, out, color, rough = 0.7) {
  const n = radius.length;
  const pos = [];
  const idx = [];
  for (let i = 0; i <= n; i++) {
    const a = ((i % n) / n) * Math.PI * 2;
    for (const [y, o] of [[-height / 2, 0], [-height / 2, out], [height / 2, out], [height / 2, 0]]) {
      const r = radius[i % n] + o;
      pos.push(Math.sin(a) * r, y, Math.cos(a) * r);
    }
    if (i < n) for (let k = 0; k < 3; k++) { const p = i * 4 + k; idx.push(p, p + 4, p + 1, p + 1, p + 4, p + 5); }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return new THREE.Mesh(g, new THREE.MeshStandardMaterial({ color, roughness: rough, side: THREE.DoubleSide }));
}

/** Tâm hai mắt và mặt trước con ngươi. */
function eyeline(eyes) {
  let [x, y, n, z] = [0, 0, 0, -Infinity];
  for (let i = 0; i < eyes.length; i += 3) { x += Math.abs(eyes[i]); y += eyes[i + 1]; n++; z = Math.max(z, eyes[i + 2]); }
  return { x: x / n, y: y / n, z };
}

/** Mũ lưỡi trai: phần chỏm đầu nới ra; vành trước là một tấm cong. Mũ nửa đầu và băng đô: dải băng ôm ngoài cả tóc. */
function hat(me, { P, N, cap, puff, J, size, locks }, eye) {
  const { head } = J;
  const y0 = eye.y + 0.4;
  const rim = (x, y, z) => y - (y0 + (z - eye.z) * SLOPE);
  const full = me.hat === 'luoitrai';
  const lift = 0.05 + Math.min(puff, 0.3) * 0.4;
  const skull = new Set(cap);
  const zc = [...skull].reduce((t, v) => t + P[v * 3 + 2], 0) / skull.size; // tâm hộp sọ
  const out = new THREE.Group();
  const near = [];
  for (const v of skull) if (Math.abs(rim(P[v * 3], P[v * 3 + 1], P[v * 3 + 2])) < 0.2) near.push([P[v * 3] + N[v * 3] * lift, P[v * 3 + 2] + N[v * 3 + 2] * lift - zc]);
  if (!full) for (let i = 0; i < locks.length; i += 3) if (Math.abs(rim(locks[i], locks[i + 1], locks[i + 2]) - 0.16) < 0.24) near.push([locks[i], locks[i + 2] - zc]);
  const r = contour(near, 48);
  for (let i = 0; i < 48; i++) r[i] += 0.015;

  if (full) {
    const map = new Map();
    const pos = [];
    const tall = [];
    const idx = Array.from(cap, (v) => {
      if (!map.has(v)) {
        map.set(v, map.size);
        const [x, y, z] = [0, 1, 2].map((c) => P[v * 3 + c] + N[v * 3 + c] * lift);
        pos.push((x - head.x) * size, (y - head.y) * size, (z - head.z) * size);
        tall.push(rim(P[v * 3], P[v * 3 + 1], P[v * 3 + 2]));
      }
      return map.get(v);
    });
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('aTall', new THREE.Float32BufferAttribute(tall, 1));
    g.setIndex(idx);
    g.computeVertexNormals();
    const mat = new THREE.MeshStandardMaterial({ color: me.hatColor, roughness: 0.85, side: THREE.DoubleSide });
    mat.onBeforeCompile = (sh) => {
      sh.uniforms.uMid = { value: (zc - head.z) * size };
      sh.vertexShader = `attribute float aTall;\nvarying float vTall;\nvarying vec3 vRest;\n${sh.vertexShader}`.replace('#include <begin_vertex>', '#include <begin_vertex>\nvTall = aTall;\nvRest = position;');
      sh.fragmentShader = `varying float vTall;\nvarying vec3 vRest;\nuniform float uMid;\n${sh.fragmentShader}`.replace('#include <map_fragment>', /* glsl */ `#include <map_fragment>
        if (vTall < 0.0) discard;
        float turn = atan(vRest.x, vRest.z - uMid) / 1.0472; // sáu múi vải
        float seam = abs(fract(turn) - 0.5) - 0.5;
        float wide = length(vec2(vRest.x, vRest.z - uMid));
        diffuseColor.rgb *= 1.0 - 0.28 * smoothstep(0.0012, 0.0004, -seam * 1.0472 * wide) - 0.16 * smoothstep(0.05, 0.04, abs(vTall - 0.09));`);
    };
    out.add(new THREE.Mesh(g, mat));
    const knob = new THREE.Mesh(new THREE.SphereGeometry(0.06 * size, 10, 6).scale(1, 0.5, 1), mat);
    const top = [...skull].reduce((a, v) => (P[v * 3 + 1] > P[a * 3 + 1] ? v : a));
    knob.position.set((P[top * 3] - head.x) * size, (P[top * 3 + 1] + lift - head.y) * size, (P[top * 3 + 2] - head.z) * size);
    knob.material = new THREE.MeshStandardMaterial({ color: me.hatColor, roughness: 0.85 });
    out.add(knob);
  } else {
    const b = band(r, 0.3, 0.03, me.hatColor, 0.85);
    b.scale.setScalar(size);
    b.position.set(-head.x * size, (y0 + (zc - eye.z) * SLOPE + 0.14 - head.y) * size, (zc - head.z) * size);
    b.rotation.x = -Math.atan(SLOPE);
    out.add(b);
  }

  if (me.hat !== 'bangdo') {
    const [ACROSS, OUT] = [24, 6];
    const p = [];
    const id = [];
    for (let i = 0; i <= ACROSS; i++) {
      const a = (i / ACROSS - 0.5) * 2 * 1.15;
      const k = (a / (Math.PI * 2)) * 48 + 48;
      const r0 = r[Math.floor(k) % 48] + (r[(Math.floor(k) + 1) % 48] - r[Math.floor(k) % 48]) * (k % 1);
      const long = 0.72 * Math.max(0, Math.cos(a * 1.36)) ** 0.5;
      for (let j = 0; j <= OUT; j++) {
        const t = j / OUT;
        const [x, z] = [Math.sin(a) * (r0 + long * t * 0.6), Math.cos(a) * r0 + long * t];
        p.push((x - head.x) * size, (y0 + (z + zc - eye.z) * SLOPE + 0.04 - t * t * 0.16 - x * x * 0.14 - head.y) * size, (z + zc - head.z) * size);
      }
    }
    for (let i = 0; i < ACROSS; i++) for (let j = 0; j < OUT; j++) { const q = i * (OUT + 1) + j; id.push(q, q + 1, q + OUT + 1, q + 1, q + OUT + 2, q + OUT + 1); }
    const b = new THREE.BufferGeometry();
    b.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
    b.setIndex(id);
    b.computeVertexNormals();
    out.add(new THREE.Mesh(b, new THREE.MeshStandardMaterial({ color: me.hatColor, roughness: 0.8, side: THREE.DoubleSide })));
  }
  return { mesh: out, y0 };
}

function glasses(me, { P, J, size, cap }, eye) {
  const head = J.head;
  let half = 0;
  for (const v of cap) half = Math.max(half, Math.abs(P[v * 3])); // bề ngang hộp sọ
  const W = half * 0.96;
  const pos = [];
  const idx = [];
  const N = 28;
  // mặt nhô ra tới đâu ở từng khoảng ngang, để tròng kính không lún vào má
  const face = new Float32Array(N + 1).fill(-Infinity);
  for (let i = 0; i < P.length; i += 3) {
    if (Math.abs(P[i + 1] - eye.y) > 0.24 || Math.abs(P[i]) > W) continue;
    const k = Math.round((P[i] / W + 1) * N / 2);
    for (const j of [k - 1, k, k + 1]) if (j >= 0 && j <= N && P[i + 2] < eye.z + 0.3) face[j] = Math.max(face[j], P[i + 2]);
  }
  const zs = Array.from(face, (f, i) => {
    const u = Math.abs((i / N) * 2 - 1);
    return Math.max(eye.z + 0.17 - 0.62 * u ** 2.4, u > 0.2 ? Math.max(f, face[N - i]) + 0.05 : -Infinity);
  });
  for (let n = 0; n < 6; n++) for (let i = 1; i < N; i++) zs[i] = Math.max(zs[i], (zs[i - 1] + zs[i + 1]) / 2); // cong đều, không gãy khúc
  for (let i = 0; i <= N; i++) {
    const u = (i / N) * 2 - 1;
    const x = u * W;
    const z = zs[i];
    const nose = Math.exp(-((u / 0.16) ** 2));
    const end = 1 - 0.45 * Math.abs(u) ** 6;
    for (const y of [eye.y + 0.17 * end, eye.y - 0.2 * end + 0.15 * nose]) pos.push((x - head.x) * size, (y - head.y) * size, (z - head.z) * size);
    if (i < N) idx.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  const out = new THREE.Group();
  out.add(new THREE.Mesh(g, new THREE.MeshStandardMaterial({ color: me.glassColor, metalness: 0.55, roughness: 0.18, side: THREE.DoubleSide })));
  const frame = new THREE.MeshStandardMaterial({ color: '#17191a', roughness: 0.5 });
  for (const s of [-1, 1]) {
    const arm = new THREE.Mesh(new THREE.BoxGeometry(0.03 * size, 0.06 * size, 1.05 * size), frame);
    arm.position.set((s * (W + 0.01) - head.x) * size, (eye.y + 0.05 - head.y) * size, (eye.z - 0.95 - head.z) * size);
    out.add(arm);
  }
  return out;
}

const strapOn = (g, turn, centre, J, size) => {
  g.name = 'watch';
  g.quaternion.setFromRotationMatrix(turn);
  g.position.copy(centre).sub(J.foreL).multiplyScalar(size);
  g.scale.setScalar(size);
};

const FIT_STRAP = { den: '#2b2d30', hong: '#ecc9c6', trang: '#f1f0ec', xam: '#8d9396' };
// mặt số mỗi màu dây: [nền trái trên, phải trên, phải dưới, trái dưới, màu số lớn]
const FIT_FACE = {
  den: ['#a9b4ea', '#c9b3ec', '#2f7be0', '#1f57b8', '#123f9b'],
  hong: ['#a8d58b', '#c4e39a', '#f3c3d2', '#8fc3e6', '#d3246f'],
  trang: ['#cfe3f5', '#e4d8f3', '#7fb0e8', '#4d84cf', '#1b3f86'],
  xam: ['#b9c4cb', '#d5dbdf', '#6f8796', '#465c6a', '#1f3340'],
};
/** Huawei Watch Fit 4: mặt chữ nhật bo góc 43 x 38 x 9,5 mm, viền nhôm, núm xoay và nút dẹt ở cạnh phải. */
function fit4(g, me, { r, turn, centre, J, size }) {
  const [LONG, WIDE, DEEP] = [0.43, 0.38, 0.095];
  const plate = (w, h, c) => {
    const [x, y] = [w / 2, h / 2];
    const s = new THREE.Shape();
    s.moveTo(-x + c, -y).lineTo(x - c, -y).quadraticCurveTo(x, -y, x, -y + c).lineTo(x, y - c).quadraticCurveTo(x, y, x - c, y).lineTo(-x + c, y).quadraticCurveTo(-x, y, -x, y - c).lineTo(-x, -y + c).quadraticCurveTo(-x, -y, -x + c, -y);
    return s;
  };
  const metal = new THREE.MeshStandardMaterial({ color: '#a9adb0', roughness: 0.32, metalness: 0.55 });
  const rubber = band(r, 0.24, 0.045, FIT_STRAP[me.fitTone], 0.82);
  // Trục y của nhóm dọc theo cẳng tay, z ra mu tay. Chiều dài mặt đồng hồ nằm ngang cổ tay.
  const z = r[0];
  const watch = new THREE.Group();
  const body = new THREE.Mesh(new THREE.ExtrudeGeometry(plate(WIDE - 0.03, LONG - 0.03, 0.09), { depth: DEEP - 0.03, bevelEnabled: true, bevelSize: 0.015, bevelThickness: 0.015, bevelSegments: 3, curveSegments: 8 }), metal);
  body.position.z = 0.015;
  const crown = new THREE.Mesh(new THREE.CylinderGeometry(0.038, 0.038, 0.035, 18).rotateZ(Math.PI / 2), metal);
  crown.position.set(WIDE / 2 + 0.014, 0.085, DEEP / 2);
  const key = new THREE.Mesh(new THREE.BoxGeometry(0.014, 0.13, 0.035), metal);
  key.position.set(WIDE / 2 + 0.003, -0.07, DEEP / 2);
  const rim = new THREE.Mesh(new THREE.ShapeGeometry(plate(WIDE - 0.02, LONG - 0.02, 0.085), 8), new THREE.MeshStandardMaterial({ color: '#08090a', roughness: 0.12, metalness: 0.2 }));
  rim.position.z = DEEP + 0.001;
  const [cw, ch] = [204, 240]; // tỉ lệ màn 408 x 480
  const cv = canvas(cw, ch, () => {});
  const glass = new THREE.ShapeGeometry(plate(WIDE - 0.05, LONG - 0.05, 0.07), 8);
  const P = glass.attributes.position;
  for (let i = 0; i < P.count; i++) glass.attributes.uv.setXY(i, P.getX(i) / (WIDE - 0.05) + 0.5, P.getY(i) / (LONG - 0.05) + 0.5);
  const face = new THREE.Mesh(glass, new THREE.MeshBasicMaterial({ map: cv, toneMapped: false }));
  face.position.z = DEEP + 0.003;
  watch.add(body, crown, key, rim, face);
  // hai đầu dây ôm từ cạnh máy xuống cổ tay
  for (const s of [1, -1]) {
    const lug = new THREE.Mesh(new THREE.BoxGeometry(0.25, 0.13, 0.05), rubber.material);
    lug.position.set(0, s * (LONG / 2 + 0.035), 0.012);
    lug.rotation.x = -s * 0.62;
    watch.add(lug);
  }
  watch.position.z = z + 0.012;
  watch.rotation.z = Math.PI / 2; // chữ đọc xuôi khi giơ tay lên xem
  g.add(rubber, watch);
  strapOn(g, turn, centre, J, size);
  const [c0, c1, c2, c3, ink] = FIT_FACE[me.fitTone];
  let shown = '';
  const show = (text) => {
    if (text === shown) return;
    shown = text;
    const x = cv.image.getContext('2d');
    const part = (color, ...pts) => { x.fillStyle = color; x.beginPath(); pts.forEach(([a, b], i) => x[i ? 'lineTo' : 'moveTo'](a, b)); x.fill(); };
    const [mx, my] = [cw * 0.52, ch * 0.5];
    part(c0, [0, 0], [cw, 0], [mx, my], [0, ch * 0.36]);
    part(c1, [cw, 0], [cw, ch * 0.62], [mx, my]);
    part(c2, [cw, ch * 0.62], [cw, ch], [cw * 0.3, ch], [mx, my]);
    part(c3, [cw * 0.3, ch], [0, ch], [0, ch * 0.36], [mx, my]);
    // hai dòng số cao và hẹp như mặt gốc: phút ở trên, giây ở dưới
    const [m, s] = text.split(':');
    x.textAlign = 'left';
    x.textBaseline = 'alphabetic';
    x.font = `800 128px ${FONT}`;
    x.fillStyle = ink;
    x.fillText(m.padStart(2, '0'), 26, 112, 118);
    x.fillStyle = '#ffffff';
    x.fillText(s ?? '00', 16, 222, 118);
    x.font = `700 23px ${FONT}`;
    x.fillText('phút', 150, 190);
    x.fillText('/km', 150, 214);
    cv.needsUpdate = true;
  };
  show('0:00');
  return { mesh: g, show };
}

function watch(me, { P, J, ring, size }) {
  const axis = J.handL.clone().sub(J.foreL).normalize();
  const centre = J.foreL.clone().lerp(J.handL, 0.885);
  const back = new THREE.Vector3(0.55, 1, -0.1).addScaledVector(axis, -new THREE.Vector3(0.55, 1, -0.1).dot(axis)).normalize(); // mu bàn tay
  const turn = new THREE.Matrix4().makeBasis(new THREE.Vector3().crossVectors(axis, back), axis, back);
  const inv = turn.clone().invert();
  const v = new THREE.Vector3();
  const pts = Array.from(ring, (i) => { v.set(P[i * 3], P[i * 3 + 1], P[i * 3 + 2]).sub(centre).applyMatrix4(inv); return [v.x, v.z]; });
  const r = contour(pts, 20);
  const g = new THREE.Group();
  if (me.watch === 'fit4') return fit4(g, me, { r, turn, centre, J, size });
  g.add(band(r, 0.2, 0.035, me.watchColor));
  const square = me.watch === 'vuong';
  const body = new THREE.Mesh(square ? new THREE.BoxGeometry(0.36, 0.42, 0.11) : new THREE.CylinderGeometry(0.225, 0.215, 0.12, 28).rotateX(Math.PI / 2), new THREE.MeshStandardMaterial({ color: '#23282a', roughness: 0.35, metalness: 0.5 }));
  body.position.z = r[0] + 0.055;
  g.add(body);
  const cv = canvas(128, 128, () => {});
  const face = new THREE.Mesh(square ? new THREE.PlaneGeometry(0.31, 0.37) : new THREE.CircleGeometry(0.19, 28), new THREE.MeshBasicMaterial({ map: cv, toneMapped: false }));
  face.position.z = r[0] + 0.12;
  face.rotation.z = Math.PI / 2; // chữ đọc xuôi khi giơ tay lên xem
  g.add(face);
  strapOn(g, turn, centre, J, size);
  let shown = '';
  const show = (text) => {
    if (text === shown) return;
    shown = text;
    const x = cv.image.getContext('2d');
    x.fillStyle = '#0c1412';
    x.fillRect(0, 0, 128, 128);
    x.textAlign = 'center';
    x.textBaseline = 'middle';
    x.fillStyle = '#d9f53b';
    x.font = `700 52px ${FONT}`;
    x.fillText(text, 64, 60);
    x.fillStyle = '#ffffff';
    x.font = `600 22px ${FONT}`;
    x.fillText('phút/km', 64, 98);
    cv.needsUpdate = true;
  };
  show('0:00');
  return { mesh: g, show };
}

const GEL_COLORS = ['#ff8a1f', '#e8336d', '#31b8c6', '#b7d334', '#8f5fd6', '#ffd23f'];
/** Đai chạy quanh hông với từng gói gel, gói ăn rồi thì mất. */
function belt(me, { C, cF, J, size }) {
  const at = 0.085; // chiều cao trên thân, 0 là hông, 1 là cổ
  const y = J.pelvis.y + (J.neck.y - J.pelvis.y) * at;
  let [z, n] = [0, 0];
  const near = [];
  for (let i = 0; i < C.length / 3; i++) if (Math.abs(cF[i * 4 + 1] - at) < 0.045 && Math.abs(cF[i * 4]) < 1.15) { near.push(i); z += C[i * 3 + 2]; n++; }
  z /= n;
  const r = contour(near.map((i) => [C[i * 3], C[i * 3 + 2] - z]), 40);
  const g = new THREE.Group();
  g.add(band(r, 0.3, 0.05, me.beltColor, 0.85));
  const packs = Array.from({ length: me.gels }, (_, i) => {
    const a = Math.PI + (i % 2 ? -1 : 1) * (0.24 + Math.floor(i / 2) * 0.5);
    const k = (a / (Math.PI * 2)) * 40;
    const d = r[Math.floor(k) % 40] + 0.1;
    const p = new THREE.Group();
    const color = GEL_COLORS[i % GEL_COLORS.length];
    p.add(new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.82, 0.1), new THREE.MeshStandardMaterial({ color, roughness: 0.4 })));
    const cap = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.12, 0.03), new THREE.MeshStandardMaterial({ color: '#f4f1e8', roughness: 0.5 }));
    cap.position.y = 0.45;
    p.add(cap);
    p.position.set(Math.sin(a) * d, 0.12, Math.cos(a) * d);
    p.rotation.y = a;
    g.add(p);
    return p;
  });
  g.position.set(0, (y - J.pelvis.y) * size, (z - J.pelvis.z) * size);
  g.scale.setScalar(size);
  return { mesh: g, left: (k) => packs.forEach((p, i) => { p.visible = i < k; }) };
}

/** Đeo những món đã chọn. plane: mặt phẳng vành mũ (mét) để cắt phần tóc nằm trong mũ. */
export function dress(me, body) {
  const eye = eyeline(body.eyes);
  const on = []; // [xương, vật]
  const out = { plane: null, gels() {}, pace() {} };
  if (me.hat !== 'khong') {
    const { mesh, y0 } = hat(me, body, eye);
    on.push(['head', mesh]);
    if (me.hat === 'luoitrai') {
      const o = body.metre({ x: 0, y: y0 + 0.02, z: eye.z });
      out.plane = new THREE.Vector4(0, 1, -SLOPE, -(o.y - SLOPE * o.z));
    }
  }
  if (me.glasses !== 'khong') on.push(['head', glasses(me, body, eye)]);
  if (me.watch !== 'khong') {
    const w = watch(me, body);
    on.push(['foreL', w.mesh]);
    out.pace = w.show;
  }
  if (me.gels > 0) {
    const b = belt(me, body);
    on.push(['pelvis', b.mesh]);
    out.gels = (n) => b.left(clamp(n, 0, me.gels));
  }
  out.wear = (bones) => {
    for (const [k, mesh] of on) {
      bones[k].add(mesh);
      mesh.traverse((o) => { o.castShadow = o.isMesh; });
    }
  };
  out.dispose = () => on.forEach(([, mesh]) => mesh.traverse((o) => { o.geometry?.dispose(); o.material?.map?.dispose(); o.material?.dispose(); }));
  return out;
}
