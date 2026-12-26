import * as THREE from 'three';
import { LAP, lengthScale, sample } from './track.js';

// Khán giả: mỗi người là một tấm ảnh dựng sẵn (tools/build_crowd.py) luôn quay về phía camera.
// Bảng ảnh: 12 người (hàng) x 5 tư thế x 3 góc nhìn (cột).

const BASE = `${import.meta.env.BASE_URL}crowd/`;
const ROWS = 12;
const COLS = 15;
const WIDE = 136 / 110; // cỡ một ô, mét
const TALL = 256 / 110;
const CHUNKS = 16;
const DENSITY = 0.74;

const tex = {};

export async function loadCrowd() {
  const loader = new THREE.TextureLoader();
  [tex.people, tex.mask] = await Promise.all(['people', 'mask'].map((n) => loader.loadAsync(`${BASE}${n}.webp`)));
  tex.people.colorSpace = THREE.SRGBColorSpace;
  tex.people.anisotropy = 2;
}

// Phần lớn mặc màu trầm; mỗi khu lại có một nhóm cổ động viên mặc cùng màu.
const PLAIN = ['#f1efe8', '#f1efe8', '#dfe2e2', '#2a2d33', '#23262b', '#2b3a55', '#5d6670', '#8d9499', '#6f7f63', '#7a4a38', '#a9c0d4', '#d8c7a6'];
const BRIGHT = ['#d3202a', '#f2b632', '#1f6fd0', '#1f8a6d', '#e8447a', '#f08a24', '#8f5fd6', '#d9f53b'];
const PANTS = ['#2f4460', '#2f4460', '#3d5a7e', '#22262c', '#22262c', '#6b6a63', '#b09a74', '#4a4f45', '#8a9aa8'];

const pick = (list) => list[(Math.random() * list.length) | 0];

const mats = new WeakMap();
function material(U) {
  if (mats.has(U)) return mats.get(U);
  const mat = new THREE.MeshLambertMaterial({ alphaToCoverage: true });
  mat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, U, { uPeople: { value: tex.people }, uMask: { value: tex.mask } });
    sh.vertexShader = /* glsl */ `
      attribute vec4 aPos, aSeed;
      attribute vec2 aDir;
      attribute vec3 aShirt, aPants;
      uniform float uTime, uExcite, uWave;
      varying vec2 vCell;
      varying vec3 vShirt, vPants;
      ${sh.vertexShader}`
      .replace('#include <beginnormal_vertex>', 'vec3 objectNormal = normalize(vec3(aDir.x * 0.4, 0.9, aDir.y * 0.4));')
      .replace('#include <begin_vertex>', /* glsl */ `
        vec2 toCam = normalize(cameraPosition.xz - aPos.xz);
        float ang = atan(dot(toCam, vec2(aDir.y, -aDir.x)), dot(toCam, aDir));
        float turn = abs(ang) + (aSeed.x - 0.5) * 0.12;
        float view = turn < 0.3 ? 0.0 : (turn < 0.93 ? 1.0 : 2.0);
        bool flip = view < 0.5 ? aSeed.x < 0.5 : ang < 0.0;

        // Càng cao trào càng nhiều người đứng dậy; sóng người chạy vòng quanh sân.
        float wave = pow(max(0.0, cos(aSeed.y - uTime * 0.6)), 60.0) * uWave;
        float rise = uExcite * 1.1 + wave * 1.2 - (0.1 + 0.95 * aSeed.z);
        float up = step(0.0, rise);
        float beat = uTime * (1.3 + aSeed.w) + aSeed.x * 7.0;
        float pose = sin(uTime * 0.4 + aSeed.x * 40.0) > 0.6 ? 1.0 : 0.0;
        if (up > 0.5) {
          float k = fract(beat);
          pose = rise > 0.12 ? (k < 0.3 ? 2.0 : (k > 0.5 && k < 0.8 ? 4.0 : 3.0)) : 4.0;
          if (aSeed.x < 0.5 && rise < 0.6) pose = 4.0; // nửa số người chỉ đứng vỗ tay
          if (wave > 0.35) pose = 2.0;
        }

        float part = up > 0.5 ? 1.0 : 0.64; // người ngồi chỉ cần phần dưới của ô ảnh
        float side = position.x * ${WIDE.toFixed(4)} * aPos.w;
        float high = (position.y * part * ${TALL.toFixed(4)} - 0.045) * aPos.w;
        high += up * (abs(sin(beat * 3.1416)) * uExcite * 0.16 - 0.3 * (1.0 - smoothstep(0.0, 0.05, rise)));
        vec3 transformed = vec3(aPos.x + toCam.y * side + aDir.x * 0.3 * up, aPos.y + high, aPos.z - toCam.x * side + aDir.y * 0.3 * up);

        float px = clamp(position.x + 0.5, 0.004, 0.996);
        vCell = vec2((pose * 3.0 + view + (flip ? 1.0 - px : px)) / ${COLS}.0, (${ROWS - 1}.0 - floor(aSeed.w * ${ROWS}.0) + clamp(position.y * part, 0.002, 0.998)) / ${ROWS}.0);
        vShirt = aShirt;
        vPants = aPants;`);
    sh.fragmentShader = `uniform sampler2D uPeople, uMask;\nvarying vec2 vCell;\nvarying vec3 vShirt, vPants;\n${sh.fragmentShader}`
      .replace('#include <map_fragment>', /* glsl */ `
        vec4 person = texture2D(uPeople, vCell);
        vec2 size = vec2(textureSize(uPeople, 0));
        vec2 gx = dFdx(vCell) * size, gy = dFdy(vCell) * size;
        // ảnh thu nhỏ làm nhoè độ trong suốt: bù lại để người ở xa không bị mỏng đi
        float cover = person.a * (1.0 + 0.25 * max(0.0, 0.5 * log2(max(dot(gx, gx), dot(gy, gy)))));
        cover = clamp((cover - 0.5) / max(fwidth(cover), 1e-4) + 0.5, 0.0, 1.0);
        if (cover <= 0.0) discard;
        vec2 dye = texture2D(uMask, vCell).rg;
        diffuseColor = vec4(person.rgb * mix(vec3(1.0), vShirt, dye.r) * mix(vec3(1.0), vPants, dye.g) * 1.4, cover);`);
  };
  mats.set(U, mat);
  return mat;
}

const quad = new THREE.PlaneGeometry(1, 1).translate(0, 0.5, 0);
const buf = { aPos: 4, aSeed: 4, aDir: 2, aShirt: 3, aPants: 3 };

/**
 * Một khối khán giả, một lệnh vẽ. Mỗi người: vị trí x y z, hướng nhìn dx dz, turn = góc quanh sân (để làm sóng người),
 * keen = dễ đứng dậy tới đâu (0 dễ nhất; âm là luôn đứng), fan = màu áo cổ động, club = cả nhóm mặc cùng màu.
 */
export function crowdMesh(list, U) {
  // Xáo trộn để khi giảm chất lượng (vẽ ít người hơn) khán giả thưa đều.
  for (let i = list.length - 1; i > 0; i--) {
    const j = (Math.random() * (i + 1)) | 0;
    [list[i], list[j]] = [list[j], list[i]];
  }
  const g = new THREE.InstancedBufferGeometry();
  g.index = quad.index;
  g.setAttribute('position', quad.attributes.position);
  for (const [k, n] of Object.entries(buf)) g.setAttribute(k, new THREE.InstancedBufferAttribute(new Float32Array(list.length * n), n));
  const put = (k, i, ...x) => g.attributes[k].array.set(x, i * buf[k]);
  const col = new THREE.Color();
  const v = new THREE.Vector3();
  const box = new THREE.Box3();
  list.forEach(({ x, y, z, dx, dz, turn, keen = Math.random(), fan, club }, i) => {
    put('aPos', i, x, y, z, 0.94 + Math.random() * 0.1);
    put('aDir', i, dx, dz);
    put('aSeed', i, Math.random(), turn, keen, Math.random() * 0.9999);
    col.set(Math.random() < (club === true ? 0.55 : club || 0.08) ? fan : Math.random() < 0.8 ? pick(PLAIN) : pick(BRIGHT));
    put('aShirt', i, col.r, col.g, col.b);
    col.set(pick(PANTS));
    put('aPants', i, col.r, col.g, col.b);
    box.expandByPoint(v.set(x, y + 1, z));
  });
  g.instanceCount = list.length;
  g.boundingSphere = box.getBoundingSphere(new THREE.Sphere());
  g.boundingSphere.radius += 2;
  const mesh = new THREE.Mesh(g, material(U));
  mesh.userData.full = list.length;
  return mesh;
}

/** stands: danh sách [khán đài, từ s, đến s]. Trả về các khối khán giả, mỗi khối một lệnh vẽ. */
export function buildCrowd(scene, U, stands) {
  const chunks = Array.from({ length: CHUNKS }, () => []);
  const fans = Array.from({ length: 40 }, () => pick(BRIGHT));
  for (const [tier, from, to] of stands) {
    for (let r = 0; r < tier.rows; r++) {
      // ngồi ngay trước bậc phía sau, bậc đó chính là mặt ghế
      const d = tier.d + (r + 1) * tier.depth - 0.13;
      const y = tier.y + (r + 1) * tier.rise;
      let s = from;
      while (s < to) {
        // cứ khoảng 15 m chừa một lối đi
        if ((s - from) % 15 > 1.3 && Math.random() < DENSITY) {
          const u = ((s % LAP) + LAP) % LAP;
          const block = Math.floor((s - from) / 15);
          chunks[Math.min(CHUNKS - 1, Math.floor((u / LAP) * CHUNKS))].push([s, d, y, fans[(block * 7 + (tier.y > 5 ? 3 : 0)) % fans.length], block % 3 === 1]);
        }
        s += 0.72 / lengthScale(s, d);
      }
    }
  }

  return chunks.map((list) => {
    const mesh = crowdMesh(list.map(([s, d, y, fan, club]) => {
      const p = sample(s + (Math.random() - 0.5) * 0.12, d);
      const f = sample(s, d - 1);
      const n = Math.hypot(f.x - p.x, f.z - p.z);
      return { x: p.x, y, z: p.z, dx: (f.x - p.x) / n, dz: (f.z - p.z) / n, turn: (s / LAP) * Math.PI * 2, fan, club };
    }), U);
    scene.add(mesh);
    return mesh;
  });
}
