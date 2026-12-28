import * as THREE from 'three';
import { hurdle, legs, smooth } from './gait.js';

// Vận động viên: lưới người thật (dựng bằng tools/build_athletes.py) + xương + dáng chạy.

const RAD = Math.PI / 180;
const BASE = `${import.meta.env.BASE_URL}athletes/`;
const store = new Map();
export const textures = {};

// ---------- nạp dữ liệu ----------

function parse(buf) {
  const n = new DataView(buf).getUint32(0, true);
  const info = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 4, n)));
  const arr = (T, k) => new T(buf, 4 + n + info.data[k][0], info.data[k][1]);
  const geo = (k) => {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(arr(Float32Array, `${k}P`), 3));
    g.setAttribute('normal', new THREE.BufferAttribute(arr(Int8Array, `${k}N`), 4, true));
    g.setAttribute('skinIndex', new THREE.BufferAttribute(arr(Uint8Array, `${k}J`), 4));
    g.setAttribute('skinWeight', new THREE.BufferAttribute(arr(Uint8Array, `${k}W`), 4, true));
    g.setIndex(new THREE.BufferAttribute(arr(Uint16Array, `${k}I`), 1));
    g.setDrawRange(0, info.full[k]);
    return g;
  };
  const skin = geo('s');
  skin.setAttribute('uv', new THREE.BufferAttribute(arr(Float32Array, 'sU'), 2));
  skin.setAttribute('color', new THREE.BufferAttribute(arr(Uint8Array, 'sC'), 4, true));
  const cloth = geo('c');
  cloth.setAttribute('aFit', new THREE.BufferAttribute(arr(Float32Array, 'cF'), 4));
  const extra = geo('e');
  extra.setAttribute('uv', new THREE.BufferAttribute(arr(Float32Array, 'eU'), 2));
  extra.setAttribute('aKind', new THREE.BufferAttribute(arr(Uint8Array, 'eK'), 1));
  return { info, skin, cloth, extra };
}

export async function loadAthletes(names, onProgress = () => {}) {
  const loader = new THREE.TextureLoader();
  let done = 0;
  const step = (x) => { onProgress(++done / (names.length * 2 + 1)); return x; };
  const tex = (name) => (textures[name] ??= loader.loadAsync(`${BASE}${name}.webp`).then((t) => {
    t.colorSpace = THREE.SRGBColorSpace;
    t.flipY = false;
    t.anisotropy = 4;
    return (textures[name] = t);
  }));
  await Promise.all([
    Promise.resolve(tex('parts')).then(step),
    ...names.map(async (name) => {
      const res = await fetch(`${BASE}${name}.bin`);
      if (!res.ok) throw new Error(`Không tải được vận động viên ${name}`);
      const data = step(parse(await res.arrayBuffer()));
      store.set(name, data);
      step(await tex(data.info.skin));
    }),
  ]);
}

// ---------- vật liệu ----------

const FAR = 4.5; // mét
const PATTERNS = { split: 0, panel: 1, band: 2, sash: 3, plain: 4 };

const ARM = 'float sArm = length(vec2((fu - 1.16) / 0.47, (fv - 0.80) / 0.30)) - 1.0;';
const NECK = `float nF = 1.0 - length(vec2(fu / 0.50, (fv - 1.04) / 0.25));
        float nB = 1.0 - length(vec2(fu / 0.50, (fv - 1.06) / 0.15));`;
const LEG = 'float sLeg = (0.62 - vFit.w) * 1.2;';
const f2 = (x) => x.toFixed(3);
/** Đường cắt của bộ đồ người chơi chọn: tay dài tới đâu, cổ rộng cỡ nào, ống quần tới đâu. Xem TOPS, PANTS ở mannequin.js. */
const cutArm = ({ sleeve, hole: [y, w, h] }) => (sleeve ? `float sArm = (${f2(sleeve)} - vLimb.x) * 2.2;`
  : `float sArm = min(length(vec2((fu - 1.16) / ${f2(w)}, (fv - ${f2(y)}) / ${f2(h)})) - 1.0, (0.12 - vLimb.x) * 2.2);`);
const cutNeck = ({ neck: [r, f, b] }) => `float nu = fu - 0.5 * max(0.0, fv - 0.96);
        float nF = 1.0 - length(vec2(nu / ${f2(r)}, min(fv - 1.04, 0.0) / ${f2(f)}));
        float nB = 1.0 - length(vec2(nu / ${f2(r)}, min(fv - 1.06, 0.0) / ${f2(b)}));`;
const cutLeg = ({ hem }) => `float sLeg = (${f2(hem)} - vLimb.y) * 1.2;`;
const limbVertex = (src) => `attribute vec2 aLimb;\nvarying vec2 vLimb;\n${src}`.replace('#include <begin_vertex>', '#include <begin_vertex>\nvLimb = aLimb;');

/** Bộ đồ chạy: đường may, màu và số áo đều tính theo từng điểm ảnh nên mép luôn sắc nét. */
export function clothMaterial({ jersey, trim, shorts, pattern, bib, cut, hole }) {
  const mat = new THREE.MeshStandardMaterial({ roughness: 0.62, side: THREE.DoubleSide, alphaToCoverage: true });
  const u = {
    uA: { value: new THREE.Color(jersey) }, uB: { value: new THREE.Color(trim) }, uC: { value: new THREE.Color(shorts) },
    uBib: { value: bib }, uPat: { value: PATTERNS[pattern] ?? 1 },
  };
  mat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, u);
    sh.vertexShader = `attribute vec4 aFit;\nvarying vec4 vFit;\n${sh.vertexShader}`.replace('#include <begin_vertex>', '#include <begin_vertex>\nvFit = aFit;');
    sh.fragmentShader = `varying vec4 vFit;\nuniform vec3 uA, uB, uC;\nuniform sampler2D uBib;\nuniform int uPat;\nfloat aa(float d) { return clamp(d / max(fwidth(d), 1e-5) + 0.5, 0.0, 1.0); }\n${sh.fragmentShader}`
      .replace('#include <map_fragment>', /* glsl */ `
        float fu = abs(vFit.x), fv = vFit.y, fr = clamp(vFit.z * 0.5 + 0.5, 0.0, 1.0);
        ${ARM}
        ${NECK}
        float sNeck = -mix(nB, nF, fr);
        ${LEG}
        float seam = min(min(sArm, sNeck), sLeg);
        diffuseColor.a = aa(seam);
        if (diffuseColor.a <= 0.0) discard;
        vec3 dye = uA;
        if (uPat == 0) {
          float edge = vFit.x + 0.02 + 0.62 * smoothstep(0.60, 0.34, fv);
          dye = mix(uA, uB, aa(edge));
          dye = mix(dye, mix(uB, vec3(1.0), 0.14), aa(0.018 - abs(edge - 0.07)));
        } else if (uPat == 1) dye = mix(uA, uB, aa(fu - 0.74 + 0.16 * smoothstep(0.75, 0.3, fv)));
        else if (uPat == 2) dye = mix(uA, uB, aa(0.07 - abs(fv - 0.67)));
        else if (uPat == 3) dye = mix(uA, uB, aa(0.075 - abs(fv - 0.52 - vFit.x * 0.34)));
        float hem = fv - 0.13;
        // sọc bên hông quần
        float side = (uPat == 0 ? -vFit.x : fu) - 0.62;
        vec3 pants = mix(uC, uA, aa(min(0.78 - abs(vFit.z), side)));
        dye = mix(pants, dye, aa(hem));
        dye *= 1.0 - 0.45 * smoothstep(0.012, 0.0, abs(hem));
        float rim = min(sArm * 0.36, sNeck * 0.30);
        dye = mix(dye, uPat == 0 ? uA : uB, aa(0.018 - rim));
        dye *= 1.0 - 0.35 * smoothstep(0.006, 0.0, abs(rim - 0.018));
        if (sLeg < 0.03) dye *= 0.7;
        vec2 bp = vec2(vFit.x * (fr > 0.5 ? 1.0 : -1.0) / 1.24 + 0.5, (fv - (fr > 0.5 ? 0.30 : 0.44)) / 0.30);
        vec4 b = texture2D(uBib, bp);
        if (bp.x > 0.0 && bp.x < 1.0 && bp.y > 0.0 && bp.y < 1.0 && abs(vFit.z) > 0.35) dye = mix(dye, b.rgb, b.a);
        diffuseColor.rgb = dye;`);
    if (hole) sh.fragmentShader = sh.fragmentShader.replace(ARM, `float sArm = min(length(vec2((fu - 1.16) / ${f2(hole[1])}, (fv - ${f2(hole[0])}) / ${f2(hole[2])})) - 1.0, (1.04 - fu) * 2.0 + 4.0 * max(0.0, 0.5 - fv));`);
    if (!cut) return;
    sh.vertexShader = limbVertex(sh.vertexShader);
    sh.fragmentShader = `varying vec2 vLimb;\n${sh.fragmentShader}`.replace(ARM, cutArm(cut)).replace(NECK, cutNeck(cut)).replace(LEG, cutLeg(cut));
  };
  if (cut || hole) mat.customProgramCacheKey = () => `cloth ${JSON.stringify(cut ?? hole)}`; // mỗi kiểu may là một shader riêng
  return mat;
}

/** Da của người chơi: chỗ có áo quần che thì cắt bỏ; tất cao và ống tay vẽ thẳng lên da. */
export function limbSkin(map, me, cut) {
  const mat = new THREE.MeshStandardMaterial({ map, roughness: 0.52, vertexColors: true, color: me.skin });
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.uSock = { value: new THREE.Color(me.sockColor) };
    sh.uniforms.uArm = { value: new THREE.Color(me.armColor) };
    sh.uniforms.uFrom = { value: new THREE.Vector2(me.arms === 'ong' ? 0.66 : 9, { thap: 1.91, co: 1.74, cao: 1.13 }[me.socks]) };
    sh.vertexShader = limbVertex(`attribute vec4 aFit;\nvarying vec4 vFit;\n${sh.vertexShader}`).replace('#include <begin_vertex>', '#include <begin_vertex>\nvFit = aFit;');
    sh.fragmentShader = `varying vec4 vFit;\nvarying vec2 vLimb;\nuniform vec3 uSock, uArm;\nuniform vec2 uFrom;\n${sh.fragmentShader}`.replace('#include <color_fragment>', /* glsl */ `#include <color_fragment>
      float fu = abs(vFit.x), fv = vFit.y, fr = clamp(vFit.z * 0.5 + 0.5, 0.0, 1.0);
      diffuseColor.rgb = mix(vec3(dot(diffuseColor.rgb, vec3(0.35, 0.45, 0.2))), diffuseColor.rgb, 0.86);
      ${cutArm(cut)}
      ${cutNeck(cut)}
      ${cutLeg(cut)}
      if (fv < (fu > 0.43 ? 1.16 : 1.07) && min(min(sArm, -mix(nB, nF, fr)), sLeg) > 0.10 + 0.15 * smoothstep(0.78, 0.88, fv)) discard;
      ${cut.bra ? 'if (fv > 0.44 && fv < 0.75 && vLimb.x < 0.12) diffuseColor.rgb = vec3(0.018, 0.02, 0.022); // áo lót thể thao' : ''}
      vec2 on = clamp((vec2(vLimb.x, vLimb.y) - uFrom) / max(fwidth(vLimb), 1e-5) + 0.5, 0.0, 1.0);
      on.x *= clamp((1.94 - vLimb.x) / max(fwidth(vLimb.x), 1e-5) + 0.5, 0.0, 1.0);
      vec2 hem = 1.0 - 0.3 * smoothstep(0.035, 0.02, abs(vLimb - uFrom - 0.02));
      diffuseColor.rgb = mix(mix(diffuseColor.rgb, uArm * hem.x, on.x), uSock * hem.y, on.y);`);
  };
  mat.customProgramCacheKey = () => `skin ${JSON.stringify(cut)}`;
  return mat;
}

export function extraMaterial({ hair, shoes, brow = 1 }) {
  const mat = new THREE.MeshStandardMaterial({ map: textures.parts, roughness: 0.55, alphaTest: 0.38, side: THREE.DoubleSide, alphaToCoverage: true });
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.uHair = { value: new THREE.Color(hair) };
    sh.uniforms.uShoe = { value: new THREE.Color(shoes) };
    sh.vertexShader = `attribute float aKind;\nvarying float vKind;\n${sh.vertexShader}`.replace('#include <begin_vertex>', '#include <begin_vertex>\nvKind = aKind;');
    sh.fragmentShader = `varying float vKind;\nuniform vec3 uHair, uShoe;\n${sh.fragmentShader}`.replace('#include <map_fragment>', /* glsl */ `#include <map_fragment>
      if (vKind > 3.5) diffuseColor.rgb = vec3(0.82);
      else if (vKind > 2.5) diffuseColor.rgb *= uHair * 5.0;
      else if (vKind > 1.5) diffuseColor *= vec4(vec3(0.35), ${brow.toFixed(1)});
      else if (vKind > 0.5) diffuseColor.rgb = diffuseColor.r * uShoe;
      else diffuseColor.rgb = mix(vec3(dot(diffuseColor.rgb, vec3(0.4, 0.4, 0.2))), diffuseColor.rgb, 0.45) * 0.85;`);
  };
  if (brow !== 1) mat.customProgramCacheKey = () => `extra ${brow}`;
  return mat;
}

export const modelData = (key) => store.get(key);
export const skinMaterial = (info) => new THREE.MeshStandardMaterial({ map: textures[info.skin], roughness: 0.52, vertexColors: true, color: new THREE.Color(...info.tone) });

export function bibTexture(number, name, race = 'SVĐ 3D RUN') {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 384;
  const x = c.getContext('2d');
  x.fillStyle = '#fbfaf5';
  x.beginPath();
  x.roundRect(6, 6, 500, 372, 16);
  x.fill();
  x.fillStyle = '#1f8a6d';
  x.fillRect(6, 34, 500, 40);
  x.fillStyle = '#ffffff';
  x.textAlign = 'center';
  x.font = 'italic 700 34px "Barlow Condensed", sans-serif';
  x.fillText(race, 256, 66, 470);
  x.fillStyle = '#14201d';
  x.font = '700 128px "Barlow Condensed", sans-serif';
  x.fillText(name.toUpperCase(), 256, 204, 470);
  x.font = 'italic 800 150px "Barlow Condensed", sans-serif';
  x.fillText(number, 256, 338, 470);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

// ---------- dáng ----------

const X = new THREE.Vector3(1, 0, 0);
const Y = new THREE.Vector3(0, 1, 0);
const Z = new THREE.Vector3(0, 0, 1);
const rx = (q, a) => q.setFromAxisAngle(X, a * RAD);
const clamp01 = (x) => Math.max(0, Math.min(1, x));

const KEYS = ['yaw', 'list', 'tilt', 'lean', 'twist', 'bend', 'head', 'look', 'drop',
  ...['L', 'R'].flatMap((s) => ['hip', 'abd', 'knee', 'ank', 'arm', 'armOut', 'armIn', 'elb', 'clav'].map((k) => k + s))];

/** key: tên một vận động viên dựng sẵn, hoặc dữ liệu người chơi tự chỉnh do mannequin() trả về. */
export function createAthlete(key, look) {
  const data = typeof key === 'string' ? store.get(key) : key;
  const { info } = data;
  const root = new THREE.Group();
  const bones = info.bones.map((n) => Object.assign(new THREE.Bone(), { name: n }));
  const B = Object.fromEntries(bones.map((b) => [b.name, b]));
  const J = Object.fromEntries(info.bones.map((n, i) => [n, new THREE.Vector3(...info.joints[i])]));
  info.parent.forEach((p, i) => {
    if (p < 0) return;
    bones[p].add(bones[i]);
    bones[i].position.copy(J[info.bones[i]]).sub(J[info.bones[p]]);
  });
  root.add(B.pelvis);
  const inverse = info.bones.map((n) => new THREE.Matrix4().makeTranslation(-J[n].x, -J[n].y, -J[n].z));
  const skeleton = new THREE.Skeleton(bones, inverse);

  const bib = data.bib ?? bibTexture(String(look.number), look.name, look.race);
  const mats = data.mats ?? [
    skinMaterial(info),
    clothMaterial({ ...look, bib, hole: info.hole }),
    extraMaterial({ hair: look.hair ?? '#1a1411', shoes: look.shoes }),
  ];
  const geos = data.geos ?? [data.skin, data.cloth, data.extra];
  data.gear?.wear(B);
  const far = data.geos ? 18 : FAR; // người của người chơi thì giữ lưới kỹ lâu hơn
  geos.forEach((g, i) => {
    const m = new THREE.SkinnedMesh(g, mats[i]);
    m.bind(skeleton, new THREE.Matrix4());
    m.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 1, 0), 1.7);
    // Bóng đổ và người ở xa dùng nửa sau của bộ chỉ số: lưới rút gọn.
    const full = g.drawRange.count;
    const low = () => g.setDrawRange(full, g.index.count - full);
    const high = () => g.setDrawRange(0, full);
    m.onBeforeShadow = low;
    m.onAfterShadow = high;
    m.onBeforeRender = (_, __, camera) => { if (camera.position.distanceToSquared(root.position) > far * far) low(); };
    m.onAfterRender = high;
    m.castShadow = true;
    m.receiveShadow = i < 2;
    root.add(m);
  });

  const A = Object.fromEntries(Object.entries(info.align).map(([k, q]) => [k, new THREE.Quaternion(...q)]));
  const Ainv = Object.fromEntries(Object.entries(A).map(([k, q]) => [k, q.clone().invert()]));
  const thigh = J.thighL.distanceTo(J.shinL);
  const shin = J.shinL.distanceTo(J.footL);
  const ankleH = J.footL.y;
  const ball = Math.hypot(J.toeL.x - J.footL.x, J.toeL.z - J.footL.z);
  const hipX = J.thighL.x;
  /** Góc khép đùi để cổ chân cách đường giữa thân đúng `x` mét; gập gối nhiều thì chỉ khép vừa phải cho hai gối khỏi chạm nhau. */
  const inward = (hip, knee, x) => {
    const down = Math.max(0.2, thigh * Math.cos(hip * RAD) + shin * Math.cos((hip - knee) * RAD));
    return Math.max(-7.5, Math.asin(Math.max(-1, Math.min(1, (x - hipX) / down))) / RAD);
  };
  const { ik, pace, stepper } = legs({ thigh, shin, ankleH, ball, hipX });

  let phase = look.beat?.phase ?? Math.random();
  let clock = look.beat?.clock ?? Math.random() * 10;
  let state = '';
  let fade = 1;
  let held = 0; // số giây đã ở tư thế hiện tại
  let rise = false; // vừa bật khỏi bàn đạp
  let lead = 'L'; // chân lăng của cú nhảy
  let touch = 0; // pha lúc chân lăng sẽ chạm đất
  let landing = false; // đang ở bước đầu tiên sau khi tiếp đất
  let crouchH = 0; // độ cao hông khi hai tay chống vạch
  const from = {};
  const off = {}; // phần tư thế còn dư sau khi tiếp đất, tắt dần
  const cur = {};

  const blank = () => Object.fromEntries(KEYS.map((k) => [k, 0]));
  function stand(p, breath) {
    const y = thigh + shin - 0.012;
    for (const [s, z] of [['L', 0.03], ['R', -0.02]]) {
      const [h, k] = ik(z, y);
      Object.assign(p, { [`hip${s}`]: h, [`knee${s}`]: k, [`ank${s}`]: k - h, [`abd${s}`]: -1, [`arm${s}`]: 2 + breath, [`armOut${s}`]: 9 + breath, [`armIn${s}`]: 12, [`elb${s}`]: 16 });
    }
    p.drop = y + ankleH;
    p.lean = 1 + breath * 0.6;
  }

  function pose(st) {
    const p = blank();
    const v = st.speed;
    const breath = Math.sin(clock * (st.tired || st.mode === 'rest' ? 5 : 2));

    if (st.mode === 'marks' || st.mode === 'set') {
      // vào chỗ: gối sau chạm đất; sẵn sàng: nâng hông cao hơn vai, tay vẫn chống sau vạch
      const set = st.mode === 'set';
      const y = set ? crouchH : thigh + 0.05;
      const [hl, kl] = ik(-0.03, y - ankleH - 0.09);
      const [hr, kr] = ik(-0.4, y - ankleH - 0.05);
      return Object.assign(p, {
        drop: y, hipL: hl, kneeL: kl, ankL: kl - hl - 48, hipR: hr, kneeR: kr, ankR: kr - hr - 58, abdL: 1, abdR: 1,
        tilt: set ? 60 : 38, lean: set ? 38 : 30, bend: set ? 8 : 6, head: set ? -22 : -14 + breath * 2, armL: set ? 104 : 73, armR: set ? 104 : 73, armOutL: 6, armOutR: 6, elbL: 2, elbR: 2,
      });
    }
    if (st.airborne) {
      return leap(st);
    }

    stand(p, breath);
    if (v > 0.05) {
      const drive = st.drive ?? 0;
      const gait = stepper(v, drive, landing ? phase + (lead === 'L' ? 0 : 0.5) - Math.floor(phase + (lead === 'L' ? 0 : 0.5)) : -1);
      const { g, st: hold } = gait;
      const run = blank();
      for (const [s, o, side] of [['L', 0, 1], ['R', 0.5, -1]]) {
        const t = phase + o;
        [run[`hip${s}`], run[`knee${s}`], run[`ank${s}`]] = gait.leg(t);
        // Bàn chân đặt gần đường giữa thân, chỉ mấy bước đầu rời vạch mới rộng hơn chút; chân lăng đi sát gối chân trụ.
        const u = t - Math.floor(t);
        const pass = u < hold ? 0 : Math.sin((Math.PI * (u - hold)) / (1 - hold));
        const line = 0.03 + 0.025 * clamp01((4 - v) / 2.6) * (1 - drive) + 0.035 * drive ** 3;
        run[`abd${s}`] = inward(run[`hip${s}`], run[`knee${s}`], line + 0.025 * pass);
        const swing = g.curve('arm', t, hold);
        run[`arm${s}`] = swing * (1 + 0.25 * drive) + 12 * drive;
        run[`elb${s}`] = g.curve('elbow', t, hold);
        // khuỷu tay đánh ra sau thì mở sang bên, về trước thì khép vào giữa ngực
        run[`armOut${s}`] = 8 + v * 0.4 + Math.max(0, -swing) * 0.2;
        run[`armIn${s}`] = g.tuck * (0.55 + 0.45 * Math.cos((t - 0.25) * 2 * Math.PI));
        run[`clav${s}`] = Math.cos((t - 0.25) * 2 * Math.PI) * g.twist * 0.6;
        if (side > 0) {
          run.yaw = -Math.cos((t - 0.02) * 2 * Math.PI) * g.yaw;
          run.twist = Math.cos((t - 0.02) * 2 * Math.PI) * g.twist;
          run.list = Math.sin((t + 0.03) * 2 * Math.PI) * g.list;
        }
      }
      // Thân đổ về trước lúc lao ra rồi dựng dần lên khi đã đủ tốc độ.
      run.tilt = g.lean * 0.45 + 3 * g.amp + 24 * drive;
      run.lean = g.lean * 0.55 + (st.sprint ? 2 : 0) + 19 * drive;
      run.bend = g.lean * 0.2 + 5 * drive;
      run.head = -(run.tilt + run.lean + run.bend) * (0.85 - 0.4 * drive);
      run.drop = gait.height(phase);
      if (v > 1.2) rise = false;
      const w = rise ? 1 : smooth(Math.min(1, v / 1.1));
      for (const k of KEYS) p[k] += (run[k] - p[k]) * w;
    }
    if (st.tired) {
      p.lean += 10;
      p.bend += 9;
      p.head += 14 + breath * 4;
    }
    if (st.stun) {
      p.lean += 26;
      p.head -= 14;
      Object.assign(p, { armL: 70, armR: 38, armOutL: 48, armOutR: 58, elbL: 35, elbR: 40 });
    }
    if (st.mode === 'win') {
      // dang rộng hai tay chạy thêm một đoạn, rồi giơ nắm đấm
      const up = smooth(Math.max(0, Math.min(1, (held - 1.7) / 0.5)));
      const pump = Math.sin(clock * 8) * 9 * up;
      const mix = (a, b) => a + (b - a) * up;
      Object.assign(p, {
        armL: mix(-12, 158) + pump, armR: mix(-12, 158) - pump, armOutL: mix(68, -24), armOutR: mix(68, -24), armInL: 0, armInR: 0,
        elbL: mix(14, 24) - pump, elbR: mix(14, 24) + pump, clavL: 0, clavR: 0, lean: mix(-7, -4), bend: -4, head: mix(-4, -10),
      });
    }
    if (st.mode === 'rest' && v < 1.2) {
      const y = (thigh + shin) * 0.9;
      const [h, k] = ik(0.16, y);
      const w = smooth(1 - v / 1.2);
      const q = Object.assign(blank(), { drop: y + ankleH, hipL: h, hipR: h, kneeL: k, kneeR: k, ankL: k - h, ankR: k - h, abdL: 6, abdR: 6, tilt: 26, lean: 22 + breath * 2, bend: 12, head: -14 + breath * 3, armL: 40, armR: 40, armOutL: 13, armOutR: 13, armInL: 22, armInR: 22, elbL: 20, elbR: 20 });
      for (const n of KEYS) p[n] += (q[n] - p[n]) * w;
    }
    return p;
  }

  /** Trên không. Cuối cú nhảy hòa dần vào đúng dáng chạm đất của bước chạy, nên tiếp đất là chạy tiếp luôn. */
  function leap(st) {
    const f = st.air;
    const next = pose({ ...st, airborne: false, stun: false });
    const [a, b, side] = lead === 'L' ? ['L', 'R', 1] : ['R', 'L', -1];
    const h = (c) => hurdle(c, f);
    const trunk = h('trunk');
    const over = Object.assign(blank(), {
      [`hip${a}`]: h('leadHip'), [`knee${a}`]: h('leadKnee'), [`ank${a}`]: h('leadAnkle'), [`abd${a}`]: inward(h('leadHip'), h('leadKnee'), 0.05),
      [`hip${b}`]: h('trailHip'), [`knee${b}`]: h('trailKnee'), [`ank${b}`]: h('trailAnkle'), [`abd${b}`]: inward(h('trailHip'), h('trailKnee'), 0.055) + h('trailOut'),
      [`arm${b}`]: h('reachArm'), [`elb${b}`]: h('reachElbow'), [`armOut${b}`]: h('reachOut'), [`armIn${b}`]: 10,
      [`arm${a}`]: h('backArm'), [`elb${a}`]: h('backElbow'), [`armOut${a}`]: 14, [`armIn${a}`]: 8,
      tilt: trunk * 0.35, lean: trunk * 0.5, bend: trunk * 0.15, head: -trunk * 0.75,
      list: -side * 2 * h('open'), yaw: -side * 5 * h('turn'), twist: side * 7 * h('turn'), drop: next.drop,
    });
    // Đứng yên hay đi chậm thì chỉ bật thẳng lên bằng hai chân.
    const up = Math.sin(Math.PI * f);
    const hop = Object.assign(blank(), { tilt: 3 + 5 * up, lean: 4 + 5 * up, head: -8 * up, drop: next.drop });
    for (const s of ['L', 'R']) Object.assign(hop, { [`hip${s}`]: 6 + 34 * up, [`knee${s}`]: 12 + 60 * up, [`ank${s}`]: -24 + 26 * up, [`abd${s}`]: 0, [`arm${s}`]: 15 + 55 * up, [`armOut${s}`]: 14, [`armIn${s}`]: 10, [`elb${s}`]: 40 + 30 * up });
    const run = smooth(clamp01((st.speed - 1.2) / 2.8));
    const near = smooth(clamp01((f - 0.62) / 0.36));
    const planted = [`hip${a}`, `knee${a}`, `ank${a}`, `abd${a}`, 'yaw', 'list'];
    for (const k of KEYS) {
      const x = over[k] + (planted.includes(k) ? (next[k] - over[k]) * near : 0);
      const y = hop[k] + (next[k] - hop[k]) * near;
      over[k] = y + (x - y) * run;
    }
    return over;
  }

  /** Động tác tay và thân chồng lên dáng chạy; chân vẫn chạy bình thường. Tay phải ở phía khán đài và bàn nước. */
  function gesture(p, { kind, t, dur }) {
    const w = smooth(clamp01(Math.min(t / 0.14, kind === 'dip' ? 1 : (dur - t) / 0.18)));
    const swing = Math.sin(t * 13);
    const to = {
      wave: { armR: 168, armOutR: 4 + 16 * swing, armInR: 0, elbR: 26 - 14 * swing, clavR: 0, head: p.head - 5 },
      grab: { armR: 46, armOutR: 46, armInR: 0, elbR: 12, clavR: 0, twist: p.twist * 0.4 - 7 },
      drink: { armR: 60, armOutR: 10, armInR: 34, elbR: 132, clavR: 0, head: p.head - 13 },
      dip: { armL: -58, armR: -58, armOutL: 16, armOutR: 16, elbL: 24, elbR: 24, lean: p.lean + 34, bend: p.bend + 8, head: p.head - 14 },
    }[kind];
    for (const k in to) p[k] += (to[k] - p[k]) * w;
  }

  // Cốc nước hoặc gói gel cầm trong tay phải.
  const palm = J.handR.clone().sub(J.foreR).normalize().multiplyScalar(0.085);
  const held3d = {
    water: new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.027, 0.095, 12), new THREE.MeshStandardMaterial({ color: '#f4fbff', roughness: 0.5 })),
    gel: new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.1, 0.014), new THREE.MeshStandardMaterial({ color: '#ffb02e', roughness: 0.4 })),
    fruit: new THREE.Mesh(new THREE.TorusGeometry(0.07, 0.018, 8, 12, 1.7).translate(-0.05, -0.05, 0), new THREE.MeshStandardMaterial({ color: '#f5d33b', roughness: 0.6 })),
  };
  for (const m of Object.values(held3d)) {
    m.position.copy(palm);
    m.visible = false;
    B.handR.add(m);
  }

  const q1 = new THREE.Quaternion();
  const q2 = new THREE.Quaternion();
  const legQ = new THREE.Quaternion();
  const shinQ = new THREE.Quaternion();
  const footQ = new THREE.Quaternion();
  const pelvisInv = new THREE.Quaternion();
  const chestQ = new THREE.Quaternion();
  const spineQ = new THREE.Quaternion();
  const headQ = new THREE.Quaternion();
  const neckQ = new THREE.Quaternion();

  function apply(p) {
    B.pelvis.quaternion.setFromAxisAngle(Y, p.yaw * RAD).multiply(q1.setFromAxisAngle(Z, p.list * RAD)).multiply(rx(q2, p.tilt));
    pelvisInv.copy(B.pelvis.quaternion).invert();
    // Ngực và đầu tính theo hướng chạy chứ không cộng dồn từ hông, để vai luôn cân và mặt luôn nhìn thẳng
    // dù hông có nghiêng, xoay hay người đang đổ về trước. Cột sống và cổ chia đều phần chênh.
    const trunk = p.tilt + p.lean + p.bend;
    chestQ.setFromAxisAngle(Y, p.twist * 0.6 * RAD).multiply(q1.setFromAxisAngle(Z, p.list * 0.15 * RAD)).multiply(rx(q2, trunk)).multiply(q1.setFromAxisAngle(Y, p.twist * 0.4 * RAD));
    headQ.setFromAxisAngle(Y, p.look * RAD).multiply(rx(q2, trunk + p.head));
    spineQ.copy(B.pelvis.quaternion).slerp(chestQ, 0.5);
    neckQ.copy(chestQ).slerp(headQ, 0.45);
    B.spine.quaternion.copy(pelvisInv).multiply(spineQ);
    B.chest.quaternion.copy(spineQ).invert().multiply(chestQ);
    B.neck.quaternion.copy(chestQ).invert().multiply(neckQ);
    B.head.quaternion.copy(neckQ).invert().multiply(headQ);

    for (const [s, side] of [['L', 1], ['R', -1]]) {
      const pitch = p[`hip${s}`] - p[`knee${s}`] + p[`ank${s}`];
      // chân tính theo phương thẳng đứng thật, không phụ thuộc hông đang nghiêng
      const abd = q1.setFromAxisAngle(Z, side * p[`abd${s}`] * RAD);
      legQ.copy(abd).multiply(rx(q2, -p[`hip${s}`])).multiply(A[`thigh${s}`]);
      B[`thigh${s}`].quaternion.copy(pelvisInv).multiply(legQ);
      shinQ.copy(abd).multiply(rx(q2, p[`knee${s}`] - p[`hip${s}`])).multiply(A[`shin${s}`]);
      B[`shin${s}`].quaternion.copy(legQ.invert()).multiply(shinQ);
      // bình thường bàn chân song song mặt đất; chân mở hẳn sang bên thì bàn chân xoay theo cẳng
      footQ.setFromAxisAngle(Z, side * Math.max(0, p[`abd${s}`] - 8) * RAD).multiply(rx(q2, -pitch)).multiply(A[`foot${s}`]);
      B[`foot${s}`].quaternion.copy(shinQ.invert()).multiply(footQ);
      rx(B[`toe${s}`].quaternion, Math.max(0, Math.min(38, -pitch)) * -0.8);

      B[`clav${s}`].quaternion.setFromAxisAngle(Y, -side * p[`clav${s}`] * RAD);
      if (p[`arm${s}`] > 90) B[`clav${s}`].quaternion.multiply(q1.setFromAxisAngle(Z, side * (p[`arm${s}`] - 90) * 0.3 * RAD));
      const arm = B[`arm${s}`].quaternion;
      arm.setFromAxisAngle(Z, side * p[`armOut${s}`] * RAD).multiply(rx(q1, -p[`arm${s}`])).multiply(q2.setFromAxisAngle(Y, -side * p[`armIn${s}`] * RAD)).multiply(A[`arm${s}`]);
      B[`sh${s}`].quaternion.identity().slerp(arm, 0.5);
      B[`fore${s}`].quaternion.copy(Ainv[`arm${s}`]).multiply(rx(q1, -p[`elb${s}`])).multiply(A[`fore${s}`]);
    }
    B.pelvis.position.y = p.drop;
  }

  // Hạ người tới khi nắm tay chạm đất để biết hông phải cao bao nhiêu.
  crouchH = 1;
  apply(pose({ mode: 'set', speed: 0 }));
  root.updateMatrixWorld(true);
  const hand = new THREE.Vector3().setFromMatrixPosition(B.handL.matrixWorld);
  crouchH = 1 - hand.y + 0.05 * info.height;

  return {
    root,
    /** Độ cao mắt lúc này, dùng cho camera góc nhìn thứ nhất. */
    get eyeY() {
      B.head.updateWorldMatrix(true, false);
      return B.head.matrixWorld.elements[13] + (info.height - J.head.y) * 0.55;
    },
    eye: J.head.y + (info.height - J.head.y) * 0.55,
    height: info.height,
    gear: data.gear ?? null,
    /** Nhịp chân, nhịp thở lúc này; thay đồ xong thì chạy tiếp từ đúng nhịp đó. */
    get beat() { return { phase, clock }; },
    /** Trả về true đúng lúc một bàn chân chạm đất. */
    update(dt, st) {
      clock += dt;
      held += dt;
      let step = false;
      if (state === 'air' && !st.airborne) phase = touch;
      if (st.speed > 0.05 && !st.airborne) {
        const before = Math.floor(phase * 2);
        phase += (st.speed * dt) / pace(st.speed, st.drive ?? 0);
        step = Math.floor(phase * 2) !== before;
      }
      if (landing && (!(st.speed > 0.05) || (phase + (lead === 'L' ? 0 : 0.5)) % 1 > 0.5)) landing = false;
      const now = st.airborne ? 'air' : `${st.mode}${st.stun ? 1 : 0}${st.tired ? 1 : 0}`;
      if (now !== state) {
        if (state) {
          Object.assign(from, cur);
          fade = 0;
        }
        if (now === 'air') {
          // Chân đang chống (hoặc vừa chống xong) là chân giậm, chân kia lăng qua rào.
          lead = (phase + 0.95) % 1 < 0.5 ? 'R' : 'L';
          touch = Math.floor(phase) + (lead === 'L' ? 1 : 1.5);
        }
        landing = state === 'air' && !st.stun;
        if (landing) {
          fade = 1;
          const p = pose(st);
          for (const k of KEYS) off[k] = cur[k] - p[k];
        }
        // bật khỏi bàn đạp: chân trước (trái) đạp thẳng, chân sau lăng lên trước
        rise = state.startsWith('set');
        if (rise) phase = 0.1;
        state = now;
        held = 0;
      }
      if (st.airborne) {
        // Sắp chạm đất thì chân đã quét ngược về sau như một bước chạy thường, nên không bị khựng.
        const v = Math.max(0.5, st.speed);
        const drive = st.drive ?? 0;
        phase = touch - Math.min((st.left * v) / pace(v, drive), Math.max(0, 0.5 - stepper(v, drive).st) * 0.95);
      }
      const p = pose(st);
      if (fade < 1) {
        fade = Math.min(1, fade + dt / (st.airborne ? 0.24 : st.mode === 'set' ? 0.45 : rise ? 0.34 : 0.22));
        const w = smooth(fade);
        for (const k of KEYS) p[k] = from[k] + (p[k] - from[k]) * w;
      }
      if (landing) {
        const w = 1 - smooth(clamp01(held / 0.17));
        for (const k of KEYS) p[k] += off[k] * w;
      }
      Object.assign(cur, p);
      if (st.gesture) gesture(p, st.gesture);
      for (const k in held3d) held3d[k].visible = st.gesture?.item === k && (st.gesture.kind === 'drink' || st.gesture.t > 0.2);
      apply(p);
      return step;
    },
    /** Ghi ma trận xương của một vòng bước chạy ở từng tốc độ, để herd.js vẽ cả đoàn người một lượt. */
    record(speeds, frames) {
      const out = new Float32Array(speeds.length * frames * bones.length * 12);
      const m = new THREE.Matrix4();
      let k = 0;
      for (const speed of speeds)
        for (let i = 0; i < frames; i++) {
          phase = i / frames;
          clock = phase * Math.PI;
          apply(pose({ mode: 'run', speed }));
          root.updateMatrixWorld(true);
          bones.forEach((b, j) => {
            const e = m.multiplyMatrices(b.matrixWorld, inverse[j]).elements;
            for (let r = 0; r < 3; r++) for (let c = 0; c < 4; c++) out[k++] = e[c * 4 + r];
          });
        }
      return out;
    },
    stride: (v) => pace(v, 0),
    setFirstPerson(on) {
      B.head.scale.setScalar(on ? 0.001 : 1);
    },
    dispose() {
      root.removeFromParent();
      mats.forEach((m) => m.dispose());
      for (const m of Object.values(held3d)) { m.geometry.dispose(); m.material.dispose(); }
      bib.dispose();
      if (data.geos) { // lưới may riêng cho người này
        geos.forEach((g) => g.dispose());
        data.gear.dispose();
      }
      skeleton.dispose();
    },
  };
}
