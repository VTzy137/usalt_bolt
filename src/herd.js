import * as THREE from 'three';
import { clothMaterial, createAthlete, extraMaterial, modelData, skinMaterial } from './athlete.js';
import { FONT, canvas } from './kit.js';

// Cả đoàn người chạy, mỗi mẫu người chỉ tốn vài lệnh vẽ.
// Dáng chạy được ghi sẵn thành ma trận xương ở vài tốc độ, cất vào một tấm ảnh; phần uốn lưới do card đồ họa làm.

export const PACES = [0, 1.7, 2.7, 3.4, 4.2, 5.2]; // m/s; 0 là đứng yên
export const CAST_KEYS = ['minh', 'khoa', 'lan', 'minh', 'khoa', 'lan', 'minh', 'khoa', 'lan', 'amara', 'andre', 'diego'];
const FRAMES = 20;
const REACH = [6.5, 26, Infinity]; // mét: lưới kỹ, lưới vừa, lưới thô
const CAP = [6, 40, 80]; // số người tối đa mỗi mẫu ở từng mức
const CELLS = [null, [0.062, 0.055, 0.05], [0.082, 0.085, 0.066]]; // cỡ ô gộp đỉnh cho da, áo, tóc và giày
const GRID = 8;
const SHADE = 25; // mét: xa hơn thế này thì bóng đã ra ngoài vùng có bóng đổ

const NAMES = ['HÙNG', 'LINH', 'TUẤN', 'HÀ', 'NAM', 'TRANG', 'DŨNG', 'MAI', 'QUÂN', 'THẢO', 'SƠN', 'HƯƠNG', 'LONG', 'NGA', 'ĐỨC', 'YẾN', 'HẢI', 'THU', 'KIÊN', 'VÂN', 'PHÚC', 'LOAN', 'TÙNG', 'HẠNH', 'CƯỜNG', 'NGỌC', 'THÀNH', 'OANH', 'VIỆT', 'PHƯƠNG', 'BÌNH', 'HOA'];

function bibs() {
  return canvas(2048, 1536, (x) => {
    for (let i = 0; i < GRID * GRID; i++) {
      x.save();
      x.translate((i % GRID) * 256, Math.floor(i / GRID) * 192);
      x.fillStyle = '#fbfaf5';
      x.fillRect(0, 0, 256, 192);
      x.fillStyle = '#b3161c';
      x.fillRect(0, 14, 256, 28);
      x.textAlign = 'center';
      x.fillStyle = '#ffe9a8';
      x.font = `italic 700 24px ${FONT}`;
      x.fillText('BẮC NINH LEGACY', 128, 36);
      x.fillStyle = '#14201d';
      x.font = `700 54px ${FONT}`;
      x.fillText(NAMES[(i * 7) % NAMES.length], 128, 98, 230);
      x.font = `italic 800 76px ${FONT}`;
      x.fillText(String(1000 + ((i * 7919) % 8999)), 128, 168);
      x.restore();
    }
  });
}

/** Rút gọn lưới: các đỉnh gần nhau trên cùng một khúc xương gộp về một đỉnh. */
function coarse(geo, from, count, cell, head) {
  const pos = geo.attributes.position;
  const bone = geo.attributes.skinIndex;
  const weight = geo.attributes.skinWeight;
  const rep = new Map();
  const map = new Int32Array(pos.count).fill(-1);
  const of = (v) => {
    if (map[v] >= 0) return map[v];
    let b = 0;
    for (let k = 1; k < 4; k++) if (weight.getComponent(v, k) > weight.getComponent(v, b)) b = k;
    const [x, y, z] = [pos.getX(v), pos.getY(v), pos.getZ(v)];
    const c = y > 1.45 ? cell * head : cell; // giữ đầu và mặt kỹ hơn
    const key = `${bone.getComponent(v, b)},${Math.round(x / c)},${Math.round(y / c)},${Math.round(z / c)}`;
    if (!rep.has(key)) rep.set(key, v);
    return (map[v] = rep.get(key));
  };
  const out = [];
  const src = geo.index.array;
  for (let i = from; i < from + count; i += 3) {
    const [a, b, c] = [of(src[i]), of(src[i + 1]), of(src[i + 2])];
    if (a !== b && b !== c && a !== c) out.push(a, b, c);
  }
  return new THREE.BufferAttribute(new Uint16Array(out), 1);
}

const HEAD = /* glsl */ `
  attribute vec4 skinIndex, skinWeight, aRoot, aAnim;
  uniform highp sampler2D uBones;
  mat4 boneAt(int row, float b) {
    int x = int(b + 0.5) * 3;
    return transpose(mat4(texelFetch(uBones, ivec2(x, row), 0), texelFetch(uBones, ivec2(x + 1, row), 0), texelFetch(uBones, ivec2(x + 2, row), 0), vec4(0.0, 0.0, 0.0, 1.0)));
  }
  mat4 skinAt(int row) {
    return boneAt(row, skinIndex.x) * skinWeight.x + boneAt(row, skinIndex.y) * skinWeight.y + boneAt(row, skinIndex.z) * skinWeight.z + boneAt(row, skinIndex.w) * skinWeight.w;
  }
`;
const BODY = /* glsl */ `
  float frame = fract(aAnim.y) * ${FRAMES}.0;
  int f0 = int(frame);
  int row = int(aAnim.x + 0.5) * ${FRAMES};
  mat4 pose = skinAt(row + f0) * (1.0 - fract(frame)) + skinAt(row + (f0 + 1) % ${FRAMES}) * fract(frame);
  float cy = cos(aRoot.z), sy = sin(aRoot.z);
  mat3 face = mat3(cy, 0.0, -sy, 0.0, 1.0, 0.0, sy, 0.0, cy);
`;
const MOVE = /* glsl */ `
  transformed = (pose * vec4(transformed, 1.0)).xyz * aRoot.w;
  transformed.xz *= aAnim.z;
  transformed.x += transformed.y * aAnim.w;
  transformed = face * transformed + vec3(aRoot.x, 0.0, aRoot.y);
`;

function herdify(mat, bones, kind) {
  const base = mat.onBeforeCompile;
  mat.onBeforeCompile = (sh, renderer) => {
    base?.call(mat, sh, renderer);
    sh.uniforms.uBones = { value: bones };
    let head = HEAD;
    let body = BODY;
    if (kind.startsWith('cloth')) {
      head += 'attribute vec3 aA, aB, aC;\nattribute vec3 aLook;\nvarying vec3 uA, uB, uC;\nflat varying int uPat;\nflat varying vec2 uCell;\n';
      body += 'uA = aA; uB = aB; uC = aC; uPat = int(aLook.x + 0.5); uCell = aLook.yz;\n';
      sh.fragmentShader = sh.fragmentShader.replace('uniform vec3 uA, uB, uC;', 'varying vec3 uA, uB, uC;\nflat varying vec2 uCell;')
        .replace('uniform int uPat;', 'flat varying int uPat;').replace('texture2D(uBib, bp)', `texture2D(uBib, (uCell + clamp(bp, 0.02, 0.98)) / ${GRID}.0)`);
    }
    if (kind === 'extra') {
      head += 'attribute vec3 aB;\nvarying vec3 uShoe;\n';
      body += 'uShoe = aB;\n';
      sh.fragmentShader = sh.fragmentShader.replace('uniform vec3 uHair, uShoe;', 'uniform vec3 uHair;\nvarying vec3 uShoe;');
    }
    sh.vertexShader = head + sh.vertexShader
      .replace('#include <skinbase_vertex>', body)
      .replace('#include <skinnormal_vertex>', 'objectNormal = face * (mat3(pose) * objectNormal);')
      .replace('#include <skinning_vertex>', MOVE);
  };
  mat.customProgramCacheKey = () => `herd-${kind}`;
  return mat;
}

const SIZES = { aRoot: 4, aAnim: 4, aA: 3, aB: 3, aC: 3, aLook: 3 };

class Model {
  constructor(scene, key, bibMap) {
    const data = modelData(key);
    const pose = createAthlete(key, { jersey: '#fff', trim: '#fff', shorts: '#fff', shoes: '#fff', pattern: 'panel', number: 1, name: '' });
    const n = data.info.bones.length;
    this.strides = PACES.map((v) => (v ? pose.stride(v) : 1));
    const bones = new THREE.DataTexture(pose.record(PACES, FRAMES), n * 3, PACES.length * FRAMES, THREE.RGBAFormat, THREE.FloatType);
    bones.needsUpdate = true;
    pose.dispose();

    const mats = [
      herdify(skinMaterial(data.info), bones, 'skin'),
      herdify(clothMaterial({ jersey: '#fff', trim: '#fff', shorts: '#fff', pattern: 'panel', bib: bibMap, hole: data.info.hole }), bones, data.info.hole ? 'cloth-nu' : 'cloth'),
      herdify(extraMaterial({ hair: '#1a1411', shoes: '#fff' }), bones, 'extra'),
    ];
    const depth = herdify(new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking }), bones, 'depth');
    this.lods = CAP.map((cap, lod) => {
      const buf = Object.fromEntries(Object.entries(SIZES).map(([k, s]) => {
        const a = new THREE.InstancedBufferAttribute(new Float32Array((cap + CAP[0]) * s), s);
        a.setUsage(THREE.DynamicDrawUsage);
        return [k, a];
      }));
      const count = { n: 0, shade: 0 };
      const meshes = [data.skin, data.cloth, data.extra].map((src, i) => {
        const g = new THREE.InstancedBufferGeometry();
        for (const [k, a] of Object.entries(src.attributes)) g.setAttribute(k, a);
        const full = data.info.full['sce'[i]];
        const low = src.index.count - full;
        if (lod) g.setIndex(coarse(src, full, low, CELLS[lod][i], lod === 1 ? 0.36 : 0.62));
        else {
          g.setIndex(src.index);
          g.setDrawRange(full, low);
        }
        // Lưới vừa kèm luôn lưới thô ở nửa sau bộ chỉ số: bóng đổ chỉ cần lưới thô.
        const part = lod === 1 && [g.index.array, coarse(src, full, low, CELLS[2][i], 0.62).array];
        if (part) {
          g.setIndex(new THREE.BufferAttribute(new Uint16Array([...part[0], ...part[1]]), 1));
          g.setDrawRange(0, part[0].length);
        }
        for (const k in buf) if (k === 'aRoot' || k === 'aAnim' || (i === 1 && k !== 'aRoot') || (i === 2 && k === 'aB')) g.setAttribute(k, buf[k]);
        const m = new THREE.Mesh(g, mats[i]);
        m.customDepthMaterial = depth;
        // Mọi bóng đều do mức này vẽ: người chỉ góp bóng xếp ở cuối danh sách, lượt vẽ hình không tính tới.
        m.castShadow = lod === 1;
        m.receiveShadow = i < 2;
        m.frustumCulled = false;
        m.visible = false;
        m.onBeforeShadow = () => {
          g.instanceCount = count.shade;
          if (part) g.setDrawRange(part[0].length, part[1].length);
        };
        m.onAfterShadow = () => {
          g.instanceCount = count.n;
          if (part) g.setDrawRange(0, part[0].length);
        };
        scene.add(m);
        return m;
      });
      return { cap, buf, meshes, count };
    });
    this.list = [];
  }

  flush(detail) {
    this.list.sort((a, b) => a.far - b.far);
    const seen = this.list.filter((r) => r.seen);
    let from = 0;
    this.lods.forEach(({ cap, buf, meshes, count }, lod) => {
      let to = from;
      while (to < seen.length && to - from < cap && seen[to].far < REACH[lod] * detail) to++;
      const part = seen.slice(from, to);
      from = to;
      let all = part;
      if (lod === 1) {
        const drawn = new Set(part);
        all = [...part, ...this.list.filter((r) => r.far < SHADE && !drawn.has(r))].slice(0, cap + CAP[0]);
      }
      count.n = part.length;
      count.shade = all.length;
      all.forEach((r, i) => {
        buf.aRoot.array.set([r.x, r.z, r.yaw, r.size], i * 4);
        buf.aAnim.array.set([r.gait, r.phase, r.girth, r.lean ?? 0], i * 4);
        buf.aA.array.set(r.colors[0], i * 3);
        buf.aB.array.set(r.colors[1], i * 3);
        buf.aC.array.set(r.colors[2], i * 3);
        buf.aLook.array.set([r.pattern, r.bib % GRID, Math.floor(r.bib / GRID)], i * 3);
      });
      if (all.length) for (const k in buf) buf[k].needsUpdate = true;
      for (const m of meshes) {
        m.visible = all.length > 0;
        m.geometry.instanceCount = part.length;
      }
    });
    this.list = [];
  }
}

export class Herd {
  constructor(scene, keys) {
    this.detail = 1; // máy yếu thì giảm xuống: người ở gần hơn đã chuyển sang lưới đơn giản
    const map = bibs();
    this.models = Object.fromEntries([...new Set(keys)].map((k) => [k, new Model(scene, k, map)]));
  }

  /** Quãng đường một vòng bước chạy của mẫu người này. */
  stride(key, gait) { return this.models[key].strides[gait]; }

  /** r cần có x, z, yaw, size, gait, phase, girth, colors, pattern, bib, far (cách camera bao xa) và seen (có trong khung hình không). */
  add(r) { this.models[r.key].list.push(r); }

  flush() { for (const m of Object.values(this.models)) m.flush(this.detail); }
}
