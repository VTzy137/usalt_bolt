import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import {
  CURVE, HALF, HOME, INNER, LANES, LANE_W, LAP, OUTER, R, STRAIGHT, WALL_D,
  isCurve, laneD, lengthScale, sample, sampleStraight,
} from './track.js';
import { buildCrowd } from './crowd.js';

const FONT = '"Barlow Condensed", "Arial Narrow", sans-serif';

// ---------- tiện ích hình học ----------

function sSteps(from, to, step = 2.6) {
  const marks = [];
  for (let lap = Math.floor(from / LAP) - 1; lap <= Math.floor(to / LAP) + 1; lap++) {
    for (const m of [0, CURVE, CURVE + STRAIGHT, 2 * CURVE + STRAIGHT]) {
      const v = lap * LAP + m;
      if (v > from + 1e-4 && v < to - 1e-4) marks.push(v);
    }
  }
  marks.push(to);
  const out = [from];
  let a = from;
  for (const b of marks) {
    const n = isCurve((a + b) / 2) ? Math.ceil((b - a) / step) : Math.max(1, Math.ceil((b - a) / 30));
    for (let i = 1; i <= n; i++) out.push(a + ((b - a) * i) / n);
    a = b;
  }
  return out;
}


/**
 * Kéo một mặt cắt [d0, y0, d1, y1] dọc theo sân vận động.
 * uTile: số mét cho một lần lặp texture theo chiều dọc; v chạy 0..1 trên mỗi cạnh.
 */
function sweep(edges, { from = 0, to = LAP, uTile = 1, fit = false, flipU = false } = {}) {
  const steps = sSteps(from, to);
  const pos = [];
  const nor = [];
  const uv = [];
  const idx = [];
  const p = {};
  for (const [d0, y0, d1, y1] of edges) {
    const len = Math.hypot(d1 - d0, y1 - y0) || 1;
    const nd = -(y1 - y0) / len;
    const ny = (d1 - d0) / len;
    const dm = (d0 + d1) / 2;
    let total = 0;
    const us = steps.map((s, i) => {
      if (i) total += (s - steps[i - 1]) * lengthScale((s + steps[i - 1]) / 2, dm);
      return total;
    });
    const tile = fit ? total / Math.max(1, Math.round(total / uTile)) : uTile;
    const base = pos.length / 3;
    steps.forEach((s, i) => {
      sample(s, d0, p);
      const ox = -Math.cos(p.yaw);
      const oz = Math.sin(p.yaw);
      pos.push(p.x, y0, p.z);
      sample(s, d1, p);
      pos.push(p.x, y1, p.z);
      nor.push(ox * nd, ny, oz * nd, ox * nd, ny, oz * nd);
      const u = ((flipU ? -1 : 1) * us[i]) / tile;
      uv.push(u, 0, u, 1);
      if (i) {
        const k = base + (i - 1) * 2;
        idx.push(k, k + 1, k + 2, k + 2, k + 1, k + 3);
      }
    });
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  return g;
}

/** Nối các điểm [d, y] thành danh sách cạnh. */
const chain = (...pts) => pts.slice(1).map((b, i) => [...pts[i], ...b]);

function canvasTex(w, h, draw, { repeat = false, aniso = 8 } = {}) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = aniso;
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}

function speckle(ctx, w, h, n, colors, size = 2) {
  for (let i = 0; i < n; i++) {
    ctx.fillStyle = colors[(Math.random() * colors.length) | 0];
    const r = 0.5 + Math.random() * size;
    ctx.fillRect(Math.random() * w, Math.random() * h, r, r);
  }
}

/** Đặt vật thể sao cho trục +z của nó hướng vào giữa sân. */
function facingInward(obj, s, d, y) {
  const p = sample(s, d);
  obj.position.set(p.x, y, p.z);
  obj.rotation.y = p.yaw + Math.PI / 2;
  return obj;
}

// ---------- bầu trời ----------

function buildSky(scene) {
  const uniforms = {
    uTop: { value: new THREE.Color() },
    uHor: { value: new THREE.Color() },
    uSun: { value: new THREE.Color() },
    uDir: { value: new THREE.Vector3(0, 1, 0) },
    uCloud: { value: new THREE.Color() },
    uCover: { value: 0 },
    uStreet: { value: false },
    uDisk: { value: 0 },
    uHalo: { value: 0 },
    uDawnTint: { value: 0 },
    uStars: { value: 0 },
    uTime: { value: 0 },
  };
  const mat = new THREE.ShaderMaterial({
    uniforms,
    side: THREE.BackSide,
    depthWrite: false,
    vertexShader: /* glsl */ `
      varying vec3 vDir;
      void main() {
        vDir = position;
        vec4 p = projectionMatrix * vec4(mat3(viewMatrix) * position, 1.0);
        gl_Position = p.xyww;
        gl_Position.z *= 0.99999;
      }`,
    fragmentShader: /* glsl */ `
      varying vec3 vDir;
      uniform vec3 uTop, uHor, uSun, uDir, uCloud;
      uniform float uStars, uTime;
      uniform bool uStreet;
      uniform float uCover, uDisk, uHalo, uDawnTint;
      float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      float noise(vec2 p) {
        vec2 i = floor(p), f = fract(p);
        f = f * f * (3.0 - 2.0 * f);
        return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x),
                   mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
      }
      float fbm(vec2 p) {
        float a = 0.5, r = 0.0;
        for (int i = 0; i < 4; i++) { r += a * noise(p); p *= 2.03; a *= 0.5; }
        return r;
      }
      void main() {
        vec3 dir = normalize(vDir);
        float h = max(dir.y, 0.0);
        vec3 col = mix(uHor, uTop, pow(h, 0.55));
        float sd = max(dot(dir, uDir), 0.0);
        if (uStreet) {
          // Bình minh chỉ sáng về phía mặt trời. Quầng vẫn thấy khi đĩa còn dưới chân trời.
          vec3 horizonSun = normalize(vec3(uDir.x, 0.0, uDir.z));
          float east = pow(max(dot(dir, horizonSun), 0.0), 3.4) * exp(-h * 5.6);
          col += vec3(0.50, 0.17, 0.046) * east * uDawnTint;
          float disk = 1.0 - smoothstep(0.0038, 0.0060, length(dir - uDir));
          col += uSun * (disk * 8.0 * uDisk + (pow(sd, 38.0) * 0.33 + pow(sd, 5.0) * 0.075) * uHalo);
        } else {
          col += uSun * (pow(sd, 900.0) * 3.0 + pow(sd, 12.0) * 0.18);
        }
        if (dir.y > 0.02) {
          vec2 uv = dir.xz / (dir.y + 0.18) * 1.3 + vec2(0.006, 0.002) * uTime;
          float clouds = fbm(uv);
          float c = smoothstep(0.52, 0.86, clouds) * smoothstep(0.02, 0.3, dir.y);
          if (uStreet) {
            float threshold = mix(0.69, 0.19, uCover);
            c = smoothstep(threshold, threshold + 0.17, clouds) * smoothstep(0.02, 0.16, dir.y);
          }
          col = mix(col, uCloud, c * 0.87);
          vec2 g = dir.xz / (dir.y + 0.4) * 110.0;
          vec2 cell = floor(g);
          float star = step(0.993, hash(cell)) * (1.0 - smoothstep(0.0, 0.32, length(fract(g) - 0.5)));
          col += uStars * star * (0.3 + hash(cell + 3.0)) * smoothstep(0.05, 0.4, dir.y) * (1.0 - c);
        }
        gl_FragColor = vec4(col, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  const sky = new THREE.Mesh(new THREE.SphereGeometry(1, 32, 16), mat);
  sky.frustumCulled = false;
  sky.renderOrder = 10; // vẽ sau cùng để chỉ tốn công cho phần trời thật sự nhìn thấy
  scene.add(sky);
  return uniforms;
}

// ---------- mặt sân ----------

function buildGround(scene) {
  const ground = new THREE.Mesh(
    new THREE.CircleGeometry(420, 48).rotateX(-Math.PI / 2),
    new THREE.MeshLambertMaterial({ color: '#5d7355' }),
  );
  ground.position.y = -0.08;
  scene.add(ground);

  // Lòng sân: cỏ, sân bóng và hai khu nhảy cao, vẽ chung một texture.
  const worldW = 2 * (HALF + R + INNER);
  const worldH = 2 * (R + INNER);
  const tw = 4096;
  const th = Math.round((tw * worldH) / worldW);
  const infieldTex = canvasTex(tw, th, (ctx, w, h) => {
    const k = w / worldW;
    const X = (x) => (x + worldW / 2) * k;
    const Z = (z) => (z + worldH / 2) * k;
    ctx.fillStyle = '#5f9450';
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#558a47';
    for (let i = -10; i < 10; i += 2) ctx.fillRect(X(i * 5.25), 0, 5.25 * k, h);
    speckle(ctx, w, h, 150000, ['rgba(20,60,15,.2)', 'rgba(200,230,140,.16)', 'rgba(30,80,20,.18)'], 2.2);
    for (const side of [-1, 1]) {
      ctx.fillStyle = '#b5482f';
      ctx.beginPath();
      ctx.arc(X(side * HALF), Z(0), (R - 2.6) * k, side > 0 ? -1.05 : Math.PI - 1.05, side > 0 ? 1.05 : Math.PI + 1.05);
      ctx.closePath();
      ctx.save();
      ctx.clip();
      ctx.fillRect(side > 0 ? X(57.5) : 0, 0, side > 0 ? w : X(-57.5), h);
      ctx.restore();
    }
    ctx.strokeStyle = 'rgba(255,255,255,.92)';
    ctx.lineWidth = 0.14 * k;
    const rect = (x, z, a, b) => ctx.strokeRect(X(x), Z(z), a * k, b * k);
    rect(-52.5, -34, 105, 68);
    rect(-52.5, -20.16, 16.5, 40.32);
    rect(36, -20.16, 16.5, 40.32);
    rect(-52.5, -9.16, 5.5, 18.32);
    rect(47, -9.16, 5.5, 18.32);
    ctx.beginPath();
    ctx.moveTo(X(0), Z(-34));
    ctx.lineTo(X(0), Z(34));
    ctx.stroke();
    const arc = (x, r, a, b) => {
      ctx.beginPath();
      ctx.arc(X(x), Z(0), r * k, a, b);
      ctx.stroke();
    };
    arc(0, 9.15, 0, Math.PI * 2);
    arc(-41.5, 9.15, -0.925, 0.925);
    arc(41.5, 9.15, Math.PI - 0.925, Math.PI + 0.925);
    ctx.fillStyle = '#fff';
    for (const x of [0, -41.5, 41.5]) {
      ctx.beginPath();
      ctx.arc(X(x), Z(0), 0.25 * k, 0, 7);
      ctx.fill();
    }
  });
  const steps = sSteps(0, LAP);
  const pos = [0, 0, 0];
  const uv = [0.5, 0.5];
  const nor = [0, 1, 0];
  const idx = [];
  steps.forEach((s, i) => {
    const p = sample(s, INNER);
    pos.push(p.x, 0, p.z);
    uv.push(p.x / worldW + 0.5, 0.5 - p.z / worldH);
    nor.push(0, 1, 0);
    if (i) idx.push(0, i, i + 1);
  });
  const field = new THREE.BufferGeometry();
  field.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  field.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  field.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  field.setIndex(idx);
  const fieldMesh = new THREE.Mesh(field, new THREE.MeshLambertMaterial({ map: infieldTex }));
  fieldMesh.receiveShadow = true;
  scene.add(fieldMesh);

  // Mặt đường chạy: vạch chia làn nằm luôn trong texture nên không bị nháy hình ở xa.
  const width = OUTER - INNER;
  const rubber = (ctx, w, h) => {
    ctx.fillStyle = '#c2492e';
    ctx.fillRect(0, 0, w, h);
    speckle(ctx, w, h, (26000 * w * h) / 1024 ** 2, ['rgba(90,20,10,.28)', 'rgba(255,170,130,.18)', 'rgba(140,40,20,.3)'], 2.4);
  };
  const trackTex = canvasTex(1024, 1024, (ctx, w, h) => {
    rubber(ctx, w, h);
    ctx.fillStyle = 'rgba(255,255,255,.95)';
    const lw = (0.055 / width) * h;
    for (let i = 0; i <= LANES; i++) {
      const y = h - (i / LANES) * h;
      ctx.fillRect(0, Math.min(h - lw, Math.max(0, y - lw / 2)), w, lw);
    }
  }, { repeat: true, aniso: 16 });
  const track = new THREE.Mesh(
    sweep([[INNER, 0, OUTER, 0]], { uTile: width, fit: true }),
    new THREE.MeshLambertMaterial({ map: trackTex }),
  );
  track.receiveShadow = true;
  scene.add(track);

  const apron = new THREE.Mesh(
    sweep([[OUTER, -0.005, 17, -0.005]]),
    new THREE.MeshLambertMaterial({ color: '#3f6f86' }),
  );
  apron.receiveShadow = true;
  scene.add(apron);

  // Đoạn nối của đường 100 m: phần mặt sân lòi ra ngoài khúc cua.
  // Lấy đúng các đỉnh của mặt đường chạy để hai mảnh khít nhau, không hở nền xanh.
  const shape = { pos: [], uv: [], idx: [] };
  sSteps(CURVE + STRAIGHT, HOME).map((s) => sample(s, OUTER)).filter((p) => p.x > -HALF - 20 && p.z > 0).forEach((p, i) => {
    for (const z of [p.z, R + OUTER]) {
      shape.pos.push(p.x, 0, z);
      shape.uv.push((2 * p.x) / width, (2 * z) / width);
    }
    const k = i * 2;
    if (i) shape.idx.push(k - 2, k - 1, k, k, k - 1, k + 1);
  });
  const chuteGeo = new THREE.BufferGeometry();
  chuteGeo.setAttribute('position', new THREE.Float32BufferAttribute(shape.pos, 3));
  chuteGeo.setAttribute('normal', new THREE.Float32BufferAttribute(shape.pos.map((_, i) => (i % 3 === 1 ? 1 : 0)), 3));
  chuteGeo.setAttribute('uv', new THREE.Float32BufferAttribute(shape.uv, 2));
  chuteGeo.setIndex(shape.idx);
  const chute = new THREE.Mesh(chuteGeo, new THREE.MeshLambertMaterial({
    map: canvasTex(512, 512, rubber, { repeat: true }), polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1,
  }));
  chute.receiveShadow = true;
  scene.add(chute);

  const curb = new THREE.Mesh(
    sweep(chain([INNER + 0.05, 0], [INNER + 0.05, 0.06], [INNER - 0.05, 0.06], [INNER - 0.05, 0]).map(([a, b, c, d]) => [c, d, a, b])),
    new THREE.MeshLambertMaterial({ color: '#f4f1e8', side: THREE.DoubleSide }),
  );
  scene.add(curb);

  // Vạch, số làn và mốc cự ly.
  const decalMat = (map, extra) =>
    new THREE.MeshLambertMaterial({
      map, transparent: true, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3, ...extra,
    });
  const decal = (w, len, mat, s, d, path = sample) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, len).rotateX(-Math.PI / 2), mat);
    const p = path(s, d);
    m.position.set(p.x, 0.012, p.z);
    m.rotation.y = p.yaw + Math.PI;
    m.receiveShadow = true;
    scene.add(m);
  };
  const checker = canvasTex(1024, 128, (ctx, w, h) => {
    const c = h / 4;
    for (let y = 0; y < 4; y++)
      for (let x = 0; x < w / c; x++) {
        ctx.fillStyle = (x + y) % 2 ? '#f7f5ee' : '#14201d';
        ctx.fillRect(x * c, y * c, c, c);
      }
  });
  const mid = (INNER + OUTER) / 2;
  decal(width, 1.3, decalMat(checker), LAP - 0.65, mid);
  decal(width, 0.12, decalMat(null, { color: '#ffffff' }), 200, mid);
  // Vạch xuất phát và vạch chia làn của đường 100 m, vẽ đè lên khúc cua như sân thật.
  const lines = canvasTex(1024, 8, (ctx, w, h) => {
    ctx.fillStyle = '#000';
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#fff';
    const lw = (0.055 / width) * w;
    for (let i = 0; i <= LANES; i++) ctx.fillRect(Math.min(w - lw, Math.max(0, (i / LANES) * w - lw / 2)), 0, lw, h);
  }, { aniso: 16 });
  lines.colorSpace = THREE.NoColorSpace;
  const chuteLen = HOME - (LAP - 100) + 2.5;
  decal(width, chuteLen, decalMat(null, { alphaMap: lines }), HOME - chuteLen / 2, mid, sampleStraight);
  decal(width, 0.12, decalMat(null, { color: '#ffffff' }), LAP - 100, mid, sampleStraight);
  const label = (text, size = 190) =>
    canvasTex(256, 256, (ctx, w, h) => {
      ctx.fillStyle = '#fff';
      ctx.font = `italic 800 ${size}px ${FONT}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(text, w / 2, h / 2 + 10);
    });
  for (let i = 0; i < LANES; i++) {
    const mat = decalMat(label(String(i + 1)));
    decal(1, 1.7, mat, LAP - 4, laneD(i));
    decal(1, 1.7, mat, 203, laneD(i));
    decal(1, 1.7, mat, LAP - 97, laneD(i), sampleStraight);
  }
  for (const m of [100, 200, 300]) {
    const mat = decalMat(label(`${m}m`, 110));
    decal(2.4, 2.4, mat, m - 3, laneD(1) + 0.6);
    decal(2.4, 2.4, mat, m - 3, laneD(5) + 0.6);
  }
}

// ---------- khán đài ----------

const LOWER = { d: 17, y: 1.7, rows: 18, depth: 0.95, rise: 0.48 };
const UPPER = { d: 33.2, y: 14.2, rows: 14, depth: 0.92, rise: 0.68 };
const LONG_SIDES = [
  [2 * CURVE + STRAIGHT - 18, LAP + 18],
  [CURVE - 18, CURVE + STRAIGHT + 18],
];

function tierEdges(t) {
  const risers = [];
  const treads = [];
  for (let i = 0; i < t.rows; i++) {
    const d = t.d + i * t.depth;
    const y = t.y + i * t.rise;
    risers.push([d, y, d, y + t.rise]);
    treads.push([d, y + t.rise, d + t.depth, y + t.rise]);
  }
  return { risers, treads, endD: t.d + t.rows * t.depth, endY: t.y + t.rows * t.rise };
}

function seatTexture(base, accent) {
  return canvasTex(512, 64, (ctx, w, h) => {
    ctx.fillStyle = '#9aa3a3';
    ctx.fillRect(0, 0, w, h);
    const n = 8;
    for (let i = 0; i < n; i++) {
      const x = (i * w) / n;
      ctx.fillStyle = i === n - 1 ? accent : base;
      ctx.beginPath();
      ctx.roundRect(x + 6, 6, w / n - 12, h - 10, 10);
      ctx.fill();
    }
  }, { repeat: true });
}

const AD_TEXT = ['CHẠY ĐI!', 'VOLT · NƯỚC TĂNG LỰC', 'ĐÔI CHÂN KHÔNG MỎI', '400 M MỖI NGÀY', 'SVĐ 3D RUN', 'CỐ LÊN!', 'THỞ ĐỀU · SẢI DÀI', 'GIÀY NHANH'];
const AD_COLORS = [['#d9f53b', '#14201d'], ['#14201d', '#d9f53b'], ['#f4f1e8', '#c2492e'], ['#1e6fb8', '#ffffff'], ['#c2492e', '#ffffff'], ['#14201d', '#ffffff'], ['#0f8a6a', '#ffffff'], ['#f2b632', '#14201d']];

function adTexture() {
  return canvasTex(4096, 88, (ctx, w, h) => {
    const cell = w / AD_TEXT.length;
    AD_TEXT.forEach((t, i) => {
      const [bg, fg] = AD_COLORS[i];
      ctx.fillStyle = bg;
      ctx.fillRect(i * cell, 0, cell + 1, h);
      ctx.fillStyle = fg;
      ctx.font = `italic 800 66px ${FONT}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(t, (i + 0.5) * cell, h / 2 + 4, cell - 40);
    });
  }, { repeat: true });
}

function buildStands(scene, anim) {
  const concrete = new THREE.MeshLambertMaterial({ color: '#aeb3ae' });
  const wallMat = new THREE.MeshLambertMaterial({ color: '#d9d8cf', side: THREE.DoubleSide });
  const darkMat = new THREE.MeshLambertMaterial({ color: '#24423d', side: THREE.DoubleSide });
  const add = (geo, mat) => {
    const m = new THREE.Mesh(geo, mat);
    scene.add(m);
    return m;
  };

  const lower = tierEdges(LOWER);
  const upper = tierEdges(UPPER);
  const seatLow = new THREE.MeshLambertMaterial({ map: seatTexture('#1f7a68', '#d9f53b') });
  const seatHigh = new THREE.MeshLambertMaterial({ map: seatTexture('#c2492e', '#f4f1e8') });

  add(sweep([[LOWER.d, 0, LOWER.d, LOWER.y]]), darkMat);
  add(sweep(lower.risers, { uTile: 6 }), seatLow);
  add(sweep(lower.treads), concrete);
  add(sweep(chain([lower.endD, lower.endY], [lower.endD, lower.endY + 1.3], [lower.endD + 0.4, lower.endY + 1.3], [lower.endD + 0.4, 0])), wallMat);

  for (const [from, to] of LONG_SIDES) {
    add(sweep([[UPPER.d, 12.4, UPPER.d, UPPER.y]], { from, to }), wallMat);
    add(sweep([[UPPER.d, 12.4, upper.endD, 12.4]], { from, to }), darkMat);
    add(sweep(upper.risers, { from, to, uTile: 6 }), seatHigh);
    add(sweep(upper.treads, { from, to }), concrete);
    add(sweep([[upper.endD, 0, upper.endD, 29]], { from, to }), wallMat);
  }

  // Bảng LED quanh sân.
  const ads = adTexture();
  const adMat = new THREE.MeshBasicMaterial({ map: ads, toneMapped: false, color: '#d8d8d8' });
  add(sweep([[WALL_D, 0, WALL_D, 1]], { uTile: 46, fit: true, flipU: true }), adMat);
  add(sweep([[WALL_D, 1, WALL_D + 0.25, 1], [WALL_D + 0.25, 1, WALL_D + 0.25, 0]]), darkMat);
  for (const [from, to] of LONG_SIDES) {
    add(sweep([[UPPER.d - 0.05, 12.5, UPPER.d - 0.05, 14.1]], { from, to, uTile: 74, flipU: true }), adMat);
  }
  anim.push((dt) => { ads.offset.x = (ads.offset.x + dt * 0.006) % 1; });

  // Mái che và khung đỡ.
  const roofMat = new THREE.MeshStandardMaterial({ color: '#f1efe6', side: THREE.DoubleSide, roughness: 0.6 });
  const beams = [];
  const lampBoxes = [];
  for (const [from, to] of LONG_SIDES) {
    add(sweep(chain([26, 31.2], [upper.endD + 1.5, 28.4], [upper.endD + 1.5, 29], [26, 31.8], [26, 31.2]), { from, to }), roofMat);
    for (let s = from; s <= to + 0.1; s += (to - from) / 9) {
      const len = upper.endD + 1.5 - 26;
      const beam = new THREE.Object3D();
      facingInward(beam, s, 26 + len / 2, 29.3);
      beam.rotation.order = 'YXZ';
      beam.rotation.x = -Math.atan2(2.8, len);
      beam.updateMatrix();
      beams.push(new THREE.BoxGeometry(0.35, 0.8, len).applyMatrix4(beam.matrix));
    }
    for (let s = from + 4; s < to; s += 6) {
      const lamp = facingInward(new THREE.Object3D(), s, 26.4, 31);
      lamp.updateMatrix();
      lampBoxes.push(new THREE.BoxGeometry(3.6, 0.3, 0.7).applyMatrix4(lamp.matrix));
    }
  }
  add(mergeGeometries(beams), new THREE.MeshLambertMaterial({ color: '#5a6b69' }));

  // Bốn cột đèn ở bốn góc cua.
  const poles = [];
  const glowPos = [];
  for (const s of [CURVE * 0.24, CURVE * 0.76, CURVE + STRAIGHT + CURVE * 0.24, CURVE + STRAIGHT + CURVE * 0.76]) {
    const o = facingInward(new THREE.Object3D(), s, 41, 0);
    o.updateMatrix();
    poles.push(new THREE.CylinderGeometry(0.5, 0.9, 40, 8).translate(0, 20, 0).applyMatrix4(o.matrix));
    poles.push(new THREE.BoxGeometry(9.4, 6, 0.4).rotateX(0.35).translate(0, 42, 0).applyMatrix4(o.matrix));
    for (let i = 0; i < 5; i++)
      for (let j = 0; j < 3; j++)
        lampBoxes.push(new THREE.BoxGeometry(1.45, 1.45, 0.3).translate((i - 2) * 1.8, (j - 1) * 1.8, 0.3).rotateX(0.35).translate(0, 42, 0).applyMatrix4(o.matrix));
    glowPos.push(new THREE.Vector3(0, 42, 1).applyMatrix4(o.matrix));
  }
  add(mergeGeometries(poles), new THREE.MeshLambertMaterial({ color: '#7d8a88' }));
  const lampMat = new THREE.MeshBasicMaterial({ color: '#ffffff', toneMapped: false });
  add(mergeGeometries(lampBoxes), lampMat);
  const glowTex = canvasTex(128, 128, (ctx) => {
    const g = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
    g.addColorStop(0, 'rgba(255,255,245,1)');
    g.addColorStop(0.2, 'rgba(235,242,255,.45)');
    g.addColorStop(1, 'rgba(200,220,255,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 128, 128);
  });
  const glows = glowPos.map((p) => {
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, fog: false }));
    sp.position.copy(p);
    sp.scale.setScalar(34);
    scene.add(sp);
    return sp;
  });
  return { lampMat, glows, adMat };
}

// ---------- cổng đích, màn hình lớn, khung thành ----------

function buildProps(scene) {
  const steel = new THREE.MeshStandardMaterial({ color: '#e9e6dc', roughness: 0.5, metalness: 0.1 });
  const dark = new THREE.MeshStandardMaterial({ color: '#14201d', roughness: 0.7 });

  const gantry = new THREE.Group();
  const p = sample(LAP - 0.65, (INNER + OUTER) / 2);
  gantry.position.set(p.x, 0, p.z);
  gantry.rotation.y = p.yaw + Math.PI;
  const span = OUTER - INNER + 2.4;
  for (const side of [-1, 1]) {
    const leg = new THREE.Mesh(new THREE.BoxGeometry(0.5, 6.4, 0.7), dark);
    leg.position.set((side * span) / 2, 3.2, 0);
    leg.castShadow = true;
    gantry.add(leg);
  }
  const banner = canvasTex(2048, 300, (ctx, w, h) => {
    ctx.fillStyle = '#d9f53b';
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#14201d';
    for (const x0 of [0, w - 380])
      for (let i = 0; i < 10; i++)
        for (let j = 0; j < 8; j++) if ((i + j) % 2) ctx.fillRect(x0 + i * 38, j * 38, 38, 38);
    ctx.font = `italic 800 270px ${FONT}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('VỀ ĐÍCH', w / 2, h / 2 + 22);
  });
  const face = new THREE.MeshBasicMaterial({ map: banner, toneMapped: false, color: '#e6e6e6' });
  const beam = new THREE.Mesh(new THREE.BoxGeometry(span + 0.5, 1.75, 0.7), [dark, dark, dark, dark, face, face]);
  beam.position.y = 5.7;
  beam.castShadow = true;
  gantry.add(beam);
  scene.add(gantry);

  // Màn hình lớn hai đầu sân.
  const screenCanvas = document.createElement('canvas');
  screenCanvas.width = 1024;
  screenCanvas.height = 512;
  const screenTex = new THREE.CanvasTexture(screenCanvas);
  screenTex.colorSpace = THREE.SRGBColorSpace;
  const screenMat = new THREE.MeshBasicMaterial({ map: screenTex, toneMapped: false });
  for (const s of [CURVE / 2, CURVE + STRAIGHT + CURVE / 2]) {
    const g = facingInward(new THREE.Group(), s, 37, 0);
    const box = new THREE.Mesh(new THREE.BoxGeometry(27, 14, 1.2), dark);
    box.position.y = 21;
    const scr = new THREE.Mesh(new THREE.PlaneGeometry(26, 13), screenMat);
    scr.position.set(0, 21, 0.62);
    g.add(box, scr);
    for (const x of [-9, 9]) {
      const post = new THREE.Mesh(new THREE.BoxGeometry(1, 15, 1), steel);
      post.position.set(x, 7.5, -0.3);
      g.add(post);
    }
    scene.add(g);
  }

  // Khung thành.
  const net = new THREE.MeshBasicMaterial({
    map: canvasTex(64, 64, (ctx) => {
      ctx.strokeStyle = 'rgba(255,255,255,.85)';
      ctx.lineWidth = 4;
      ctx.strokeRect(0, 0, 64, 64);
    }, { repeat: true }),
    transparent: true, side: THREE.DoubleSide, depthWrite: false,
  });
  const netPlane = (w, h) => {
    const g = new THREE.PlaneGeometry(w, h);
    const uv = g.attributes.uv;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * w * 4, uv.getY(i) * h * 4);
    return g;
  };
  for (const side of [-1, 1]) {
    const goal = new THREE.Group();
    const bar = (len, x, y, z, axis) => {
      const m = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, len, 8), steel);
      if (axis === 'z') m.rotation.x = Math.PI / 2;
      if (axis === 'x') m.rotation.z = Math.PI / 2;
      m.position.set(x, y, z);
      m.castShadow = true;
      goal.add(m);
    };
    bar(2.44, 0, 1.22, -3.66);
    bar(2.44, 0, 1.22, 3.66);
    bar(7.4, 0, 2.44, 0, 'z');
    const back = new THREE.Mesh(netPlane(7.32, 2.44), net);
    back.rotation.y = Math.PI / 2;
    back.position.set(side * 2, 1.22, 0);
    goal.add(back);
    for (const z of [-3.66, 3.66]) {
      const sidePanel = new THREE.Mesh(netPlane(2, 2.44), net);
      sidePanel.position.set(side, 1.22, z);
      goal.add(sidePanel);
    }
    const roof = new THREE.Mesh(netPlane(2, 7.32), net);
    roof.rotation.x = Math.PI / 2;
    roof.position.set(side, 2.44, 0);
    goal.add(roof);
    goal.position.x = side * 52.5;
    scene.add(goal);
  }

  // Cây xanh bên ngoài, chỉ thấy khi nhìn từ trên cao.
  const tree = mergeGeometries([
    new THREE.CylinderGeometry(0.4, 0.6, 3, 5).translate(0, 1.5, 0),
    new THREE.IcosahedronGeometry(3.4, 0).translate(0, 5.4, 0),
  ].map((g) => (g.index ? g.toNonIndexed() : g)));
  const trees = new THREE.InstancedMesh(tree, new THREE.MeshLambertMaterial({ color: '#4c7f45', flatShading: true }), 260);
  const o = new THREE.Object3D();
  for (let i = 0; i < 260; i++) {
    const q = sample(Math.random() * LAP, 62 + Math.random() * 110);
    o.position.set(q.x, 0, q.z);
    o.scale.setScalar(0.8 + Math.random() * 1.1);
    o.rotation.y = Math.random() * 6;
    o.updateMatrix();
    trees.setMatrixAt(i, o.matrix);
  }
  scene.add(trees);

  return { screenCanvas, screenTex };
}

// ---------- ánh sáng theo thời điểm ----------

export function buildStadium(scene) {
  const anim = [];
  const U = { uTime: { value: 0 }, uExcite: { value: 0.2 }, uWave: { value: 1 } };
  const sky = buildSky(scene);
  const root = new THREE.Group(); // ra phố thì ẩn cả sân, chỉ giữ trời và nắng
  scene.add(root);
  buildGround(root);
  const stands = buildStands(root, anim);
  const crowd = buildCrowd(root, U, [[LOWER, 0, LAP], ...LONG_SIDES.map(([a, b]) => [UPPER, a, b])]);
  const props = buildProps(root);

  const hemi = new THREE.HemisphereLight();
  const sun = new THREE.DirectionalLight();
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  Object.assign(sun.shadow.camera, { left: -24, right: 24, top: 24, bottom: -24, near: 10, far: 130 });
  sun.shadow.bias = -0.0004;
  sun.shadow.normalBias = 0.03;
  scene.add(hemi, sun, sun.target);
  scene.fog = new THREE.Fog('#ffffff', 100, 500);
  const dir = new THREE.Vector3();

  return {
    root,
    crowd,
    screen: props,
    /** t: một mục trong TIMES hoặc kết quả của lightAt(), xem times.js. */
    setTime(t, city = false) {
      sky.uTop.value.set(t.top);
      sky.uHor.value.set(t.hor);
      sky.uCloud.value.set(t.cloud);
      sky.uSun.value.set(t.sun);
      sky.uDir.value.set(...(t.skyDir ?? t.dir)).normalize();
      sky.uStars.value = t.stars;
      sky.uStreet.value = city;
      sky.uCover.value = t.cloudCover ?? 0.2;
      sky.uDisk.value = t.disk ?? 0;
      sky.uHalo.value = t.halo ?? 0;
      sky.uDawnTint.value = t.dawnTint ?? 0;
      sun.color.set(t.sun);
      sun.intensity = t.sunI;
      sun.shadow.autoUpdate = t.sunI > 0;
      hemi.color.set(t.sky);
      hemi.groundColor.set(t.gnd);
      hemi.intensity = t.hemi;
      scene.fog.color.set(t.fog);
      scene.fog.near = city ? t.near * 0.55 : t.near;
      scene.fog.far = city ? Math.min(400, t.far) : t.far;
      stands.lampMat.color.set(t.lamp);
      stands.glows.forEach((g) => { g.material.opacity = t.glow; g.visible = t.glow > 0; });
      dir.set(...t.dir).normalize();
    },
    /** excite 0..1: khán giả càng cao trào càng nhảy mạnh. */
    update(dt, focus, excite) {
      U.uTime.value += dt;
      sky.uTime.value += dt;
      U.uExcite.value += (excite - U.uExcite.value) * Math.min(1, dt * 2);
      for (const f of anim) f(dt);
      sun.target.position.set(focus.x, 0, focus.z);
      sun.position.copy(sun.target.position).addScaledVector(dir, 70);
    },
    setCrowdDensity(k) {
      for (const m of crowd) m.geometry.instanceCount = Math.floor(m.userData.full * k);
    },
    setShadowSize(size) {
      if (sun.shadow.mapSize.x === size) return;
      sun.shadow.mapSize.set(size, size);
      sun.shadow.map?.dispose();
      sun.shadow.map = null;
      sun.shadow.needsUpdate = true;
    },
  };
}
