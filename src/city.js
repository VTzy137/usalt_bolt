import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { CELL, Mesher, bar, dashes, flat, pick, polygon, ribbon, rgb, rnd, scatter, speck } from './mesher.js';
import { buildBoards, buildHouses, facades, roofMaterial, shopTexture } from './houses.js';
import { buildLakeDetails, buildLights, buildPoles, buildSpans, buildTrees, buildWalls } from './roadside.js';
import { buildLakeRailings, granitePaving } from './lakeside.js';
import { HALF_W, MID, Road, unpack } from './road.js';
import { FONT, canvas, clothMaterial, nationalFlag, paintGeo } from './kit.js';
import { buildArch, buildMarks } from './landmarks.js';
import { crowdMesh } from './crowd.js';
import { Lamps } from './lamps.js';
import { ISLE, buildMedians } from './median.js';
import { buildBikes, buildCars } from './vehicles.js';
import { loadPhotos, photo } from './photo.js';
import { cover, loadAds } from './ads.js';
import { PRODUCTS } from './products.js';
import { locateLandmarks } from './navigation.js';

// Phố Bắc Ninh quanh cung đường marathon, đúng tỉ lệ 1:1.
// Đường, nhà, hồ lấy từ bản đồ mở; hàng cây, dải phân cách, bãi đất hai bên ghi tay theo ảnh vệ tinh (tools/build_bacninh.py,
// tools/bacninh_look.py). Nhà nằm ở houses.js, cây và cột đèn ở roadside.js, công trình tiêu biểu ở landmarks.js.

const RUN = 200; // chiều dài một khúc rào, cờ và khán giả
const FAR = 430; // xa hơn thế này đã chìm vào sương nên không vẽ
const RACE = 'BẮC NINH LEGACY MARATHON';

// ---------- mặt đất: các lớp phẳng nằm chồng lên nhau ----------
// Vẽ từ lớp trên cùng xuống. Điểm ảnh nào đã có lớp trên thì đánh dấu lại (stencil) để lớp dưới bỏ qua,
// nên mỗi điểm chỉ phải tô một lần dù có bốn năm lớp chồng nhau.
const ONCE = { stencilWrite: true, stencilFunc: THREE.EqualStencilFunc, stencilRef: 0, stencilZPass: THREE.IncrementStencilOp };
const TOP = 9;
const TAR = rgb('#858483');
const SIDEWALK = rgb('#afa7a1');
const ASPHALT_TILE = 3.2;
const PAVER_TILE = 1.4;

/**
 * Mặt đất bỏ qua đèn đường thật (đã có vệt sáng vẽ sẵn trong lamps.js) cho nhẹ máy.
 * Trời mưa thì sẫm lại và ánh lên màu trời khi nhìn chếch.
 * Ảnh lát được nhân với chính nó phóng to nhiều lần, để nhìn xa không lộ ra từng ô giống nhau.
 */
function ground(mat, U, soak, asphalt = false, water = false) {
  mat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, U);
    sh.fragmentShader = `uniform float uWet, uSunGlint, uFlow;\nuniform vec3 uSheen, uSkyTop, uSunDir;\n${sh.fragmentShader}`
      .replace('#include <lights_fragment_begin>', THREE.ShaderChunk.lights_fragment_begin.replaceAll('NUM_POINT_LIGHTS', '0'))
      .replace('#include <map_fragment>', `#include <map_fragment>
      float film = uWet;
      #ifdef USE_MAP
        float grain = texture2D(map, vMapUv.yx * 0.083).g;
        float broad = texture2D(map, vMapUv * 0.0191 + 0.37).g;
        ${asphalt ? `
          // Giữ hạt đá ở cự ly gần, làm dịu các vệt loang lớn trong ảnh vật liệu.
          vec3 localMean = texture2D(map, vMapUv, 5.0).rgb;
          vec3 aggregate = 0.72 * diffuseColor.rgb / max(localMean, vec3(0.30));
          diffuseColor.rgb = mix(vec3(0.72), aggregate, 0.62) * (0.93 + 0.10 * broad);
          if (uWet > 0.0) {
            // Chỗ nhựa thấp đọng trước, lớp nước dày dần và phủ các mảng khô khi mưa kéo dài.
            float basin = texture2D(map, vMapUv * vec2(0.37, 0.74) + 0.27).g * 0.58 + grain * 0.42;
            film = uWet * mix(0.29, 1.0, smoothstep(0.42, 0.76, basin + uWet * 0.18));
          }
        ` : 'diffuseColor.rgb *= (0.83 + 0.23 * grain) * (0.90 + 0.14 * broad);'}
      #endif`)
      .replace('#include <opaque_fragment>', `${water ? `
        vec2 waveUv = vMapUv * vec2(0.7, 2.5);
        float ripples = texture2D(map, waveUv + vec2(0.012, -0.017) * uFlow).g;
        float crossWave = texture2D(map, waveUv.yx * 0.36 + vec2(-0.013, 0.006) * uFlow).g;
        vec3 eye = normalize(vViewPosition);
        float surface = pow(1.0 - max(0.0, dot(eye, normal)), 3.0);
        outgoingLight = mix(outgoingLight, uSheen * 0.68, surface * 0.62);
        outgoingLight *= 0.78 + 0.17 * ripples + 0.12 * crossWave;
      ` : ''}if (film > 0.0) {
        vec3 toEye = normalize(vViewPosition);
        float cosEye = clamp(dot(toEye, normal), 0.0, 1.0);
        float fresnel = 0.025 + 0.975 * pow(1.0 - cosEye, 5.0);
        vec3 reflectedSky = mix(uSheen, uSkyTop, pow(cosEye, 0.48));
        ${asphalt ? `
          vec3 sunRay = transformDirection(uSunDir, viewMatrix);
          float alignment = max(0.0, dot(reflect(-toEye, normal), sunRay));
          reflectedSky += vec3(1.0, 0.80, 0.60) * pow(alignment, mix(24.0, 110.0, film)) * uSunGlint;
        ` : ''}
        outgoingLight = outgoingLight * (1.0 - film * ${soak.toFixed(2)}) + reflectedSky * fresnel * film * ${(soak * 2.7).toFixed(2)};
      }
      #include <opaque_fragment>`);
  };
  mat.customProgramCacheKey = () => `ground${soak}-${asphalt}-${water}`;
  return mat;
}

function buildFlats(tiles, data, road, U) {
  const mapped = !road;
  const layers = {};
  const layer = (name, order, map, extra = {}) => {
    const asphalt = name === 'road' || name === 'route';
    const soak = asphalt ? 0.52 : ['green', 'land', 'lawn', 'median', 'water'].includes(name) ? 0.12 : 0.26;
    const mat = ground(new THREE.MeshLambertMaterial({ map, vertexColors: true, ...ONCE, ...extra }), U, soak, asphalt, mapped && name === 'water');
    layers[name] = { cells: new Map(), order: TOP - order, mat };
  };
  layer('green', 1, photo.grass);
  layer('water', 2, canvas(256, 256, (x, w, h) => { x.fillStyle = '#f4f7f8'; x.fillRect(0, 0, w, h); speck(x, w, h, 900, ['rgba(255,255,255,.35)', 'rgba(30,60,80,.10)'], 6); }, true));
  layer('land', 1.5, photo.soil);
  layer('pave', 2.3, photo.pave);
  if (data.shorePaving?.length || data.shoreRepairs?.length) {
    layer('shore4', 2.55, granitePaving(false));
    layer('shore5', 2.55, granitePaving(true));
    // Ở nút ven hồ, mép hè đã rà phủ lên đầu đường nhựa vẽ từ tim OSM.
    if (data.shoreRepairs?.length) layer('shoreRepair', 5.2, layers.shore5.mat.map);
  }
  layer('lawn', 2.6, photo.grass);
  layer('walk', 3, photo.walk);
  layer('lane', 4, photo.beton);
  layer('road', 5, photo.road);
  layer('route', 6, photo.road);
  layer('kerb', 6.3, photo.beton);
  layer('median', 6.5, photo.grass);
  layer('paint', 7, photo.road);
  /** Lưới của một lớp ở ô chứa điểm [x, z]; chia ô để chỗ nào không nhìn thấy thì khỏi vẽ. */
  const at = (name, [x, z]) => {
    const { cells } = layers[name];
    const [i, j] = [Math.floor(x / CELL), Math.floor(z / CELL)];
    const k = `${i},${j}`;
    if (!cells.has(k)) cells.set(k, new Mesher((i + 0.5) * CELL, (j + 0.5) * CELL));
    return cells.get(k);
  };
  const mid = (p) => p[p.length >> 1];

  const GREEN = [null, rgb('#879860'), rgb('#a8ab66')];
  for (const g of data.green) {
    const p = unpack(g, 1);
    polygon(at('green', p[0]), p, g[0] === 1 ? 4 : 9, GREEN[g[0]]);
  }
  for (const w of data.water) {
    const p = unpack(w);
    polygon(at('water', p[0]), p, mapped ? 19 : 14, rgb(mapped ? '#67817b' : '#68817a'));
    if (!mapped) ribbon(at('walk', p[0]), [...p, p[0]], 1.1, 1.8, rgb('#d5cfc2'));
  }
  for (const w of data.islands ?? []) {
    const p = unpack(w);
    polygon(at('lawn', p[0]), p, 8, rgb('#9f9b7f'));
  }
  // đất hai bên đường: cỏ, ruộng, bãi hoang, đất trống, sân lát, vỉa hè gạch, sân thể thao, cát, ao
  const LAND = [null, ['land', 4, '#8a9a62'], ['land', 7, '#a3a95a'], ['land', 6, '#87905a'], ['land', 7, '#b39f7c'], ['pave', 3, '#cfc6b6'], ['pave', 2.4, '#b98d7a'], ['pave', 9, '#4f86a8'], ['land', 8, '#d8c69c'], ['water', 14, '#6d9382'], ['lawn', 4, '#8a9a62'], ['land', 5, '#b6aa9b']];
  for (const l of data.land) {
    const p = unpack(l, 1);
    const [name, tile, color] = LAND[l[0]];
    polygon(at(name, p[0]), p, tile, rgb(color));
  }
  const stone = rgb('#e3e0db');
  for (const row of data.walkways ?? []) {
    const points = unpack(row, 1);
    ribbon(at('walk', mid(points)), points, row[0] / 20, PAVER_TILE, SIDEWALK);
  }
  const shoreStrip = (row, layerName) => {
    const points = unpack(row, 1);
    let u = 0;
    for (let i = 2; i + 1 < points.length; i += 2) {
      const [a, b, c, d] = points.slice(i - 2, i + 2);
      const length = Math.hypot(c[0] - a[0], c[1] - a[1]);
      const width = (Math.hypot(b[0] - a[0], b[1] - a[1]) + Math.hypot(d[0] - c[0], d[1] - c[1])) * 0.5;
      const m = at(layerName, a);
      const xyz = ([x, z]) => [x, 0, z];
      if (length < 0.04) {
        if (Math.hypot(d[0] - b[0], d[1] - b[1]) < 0.04) continue;
        // Tam giác nhỏ giữa hai mép hè tại chỗ kè gấp.
        const landA = xyz(b), landB = xyz(d);
        const side = (b[0] - a[0]) * (d[1] - a[1]) - (b[1] - a[1]) * (d[0] - a[0]);
        const [left, right] = side >= 0 ? [landA, landB] : [landB, landA];
        m.tri(xyz(a), right, left, [0, 1, 0], stone);
        continue;
      }
      const next = u + length / 3.2;
      m.quad(xyz(a), xyz(c), xyz(d), xyz(b), [0, 1, 0], [u, 0, next, width / 3.2], stone);
      u = next;
    }
  };
  for (const row of data.shorePaving ?? []) shoreStrip(row, `shore${row[0]}`);
  for (const row of data.shoreRepairs ?? []) shoreStrip(row, 'shoreRepair');
  for (const l of data.medians) if (l[0] === ISLE) {
    const p = unpack(l, 1);
    polygon(at('median', p[0]), p, 4, rgb('#7c8f55'));
    ribbon(at('kerb', p[0]), [...p, p[0]], 0.28, 3, rgb('#d6d3ca'));
  }
  for (const l of data.fill) { // mặt nhựa giữa hai lượt đường, dải phân cách nằm trên đó
    const p = unpack(l, 1);
    ribbon(at('road', mid(p)), p, l[0] / 10, ASPHALT_TILE, TAR);
  }
  for (const row of data.carriageways ?? []) {
    const p = unpack(row);
    polygon(at('road', mid(p)), p, ASPHALT_TILE, TAR);
  }
  // trên phần đường chạy thì bỏ vạch sơn cũ cho đỡ rối, chỉ giữ vạch dẫn màu xanh
  const taken = new Set();
  const spot = (x, z, c) => `${Math.round(x / c)},${Math.round(z / c)}`;
  for (let s = 0; s < (road?.n ?? 0); s += 2) for (const d of [-5, -3.3, -1.6, 0, 1.6, 3.3, 5]) {
    const p = road.at(s, MID + d, tmp);
    taken.add(spot(p.x, p.z, 3));
  }
  for (const l of data.fill) { // tim đường cũ nay nằm dưới dải phân cách
    const p = unpack(l, 1);
    for (let i = 1; i < p.length; i++) for (let t = 0; t < 1; t += 0.08) for (const d of [-1.6, 0, 1.6]) {
      const [a, b] = [p[i - 1], p[i]];
      const n = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
      taken.add(spot(a[0] + (b[0] - a[0]) * t - ((b[1] - a[1]) / n) * d, a[1] + (b[1] - a[1]) * t + ((b[0] - a[0]) / n) * d, 3));
    }
  }
  const open = (x, z) => !taken.has(spot(x, z, 3));
  const white = rgb('#e5e2d9');
  const yellow = rgb('#d5af51');
  for (const row of data.lanePaint ?? []) {
    const p = unpack(row);
    dashes(at('paint', mid(p)), p, white, 0.12, 2, 5.5, () => true);
  }
  for (const r of data.roads) {
    const w = r[0] / 10;
    const p = unpack(r, 2);
    if (p.length < 2) continue;
    if (r[1] >= 2) {
      if (!mapped || r[1] === 3) ribbon(at('walk', mid(p)), p, w / 2 + (mapped ? 1.65 : 4.4), PAVER_TILE, SIDEWALK);
      ribbon(at('road', mid(p)), p, w / 2, ASPHALT_TILE, TAR);
      if (r[1] === 2 && w > 20) dashes(at('paint', mid(p)), p, yellow, 0.12, 6, 0, open);
      else if (w >= 11) dashes(at('paint', mid(p)), p, white, 0.12, 3, 5, open);
    } else {
      if (!mapped && w > 6) ribbon(at('walk', mid(p)), p, w / 2 + 1.2, PAVER_TILE, SIDEWALK);
      ribbon(at('lane', mid(p)), p, w / 2, 2.8, rgb(r[1] ? '#888681' : '#a19d95'));
    }
  }
  for (let from = 0; from < (road?.n ?? 0) - 1; from += 120) {
    const line = [];
    for (let s = from; s <= Math.min(road.n - 1, from + 120); s += 2) line.push([road.x[s], road.z[s]]);
    if (line.length < 2) continue;
    ribbon(at('walk', mid(line)), line, HALF_W + 3.8, PAVER_TILE, SIDEWALK);
    ribbon(at('route', mid(line)), line, HALF_W + 0.3, ASPHALT_TILE, TAR);
  }

  // vạch dẫn màu xanh dọc cung đường và vạch qua đường ở ngã rẽ
  const drawn = new Set();
  for (let s = 6; s < (road?.n ?? 0) - 6; s += 9) {
    const p = road.at(s, MID, tmp);
    const near = [-1, 0, 1].flatMap((i) => [-1, 0, 1].map((j) => `${Math.round(p.x / 5) + i},${Math.round(p.z / 5) + j}`));
    if (near.some((k) => drawn.has(k))) continue; // chỗ cung đường đi qua hai lần
    drawn.add(near[4]);
    stripe(at('paint', [p.x, p.z]), road, s, 2.6, 0, 0.10, rgb('#506b7a'));
  }
  for (const z of data.zebra ?? []) for (const o of [-9, 9]) {
    const p = road.at(z + o, MID, tmp);
    const m = at('paint', [p.x, p.z]);
    for (let d = -4.5; d <= 4.6; d += 1) stripe(m, road, z + o - 1.4, 2.8, d, 0.42, white);
  }
  for (const row of data.crosswalks ?? []) {
    const p = unpack(row);
    const [a, b] = [p[0], p.at(-1)];
    const [dx, dz] = [b[0] - a[0], b[1] - a[1]];
    const width = Math.hypot(dx, dz);
    if (width < 2) continue;
    const dir = [-dz / width, dx / width];
    const m = at('paint', mid(p));
    const stripes = Math.floor((width - 1.3) / 0.92);
    for (let i = 0; i < stripes; i++) {
      const t = 0.5 + (i - (stripes - 1) / 2) * 0.92 / width;
      bar(m, a[0] + dx * t, a[1] + dz * t, dir, 2.55, 0.44, white);
    }
  }

  const lay = (m, mat, order, y = 0) => {
    if (!m.n) return;
    const mesh = new THREE.Mesh(m.geometry(), mat);
    mesh.renderOrder = order;
    mesh.receiveShadow = true;
    mesh.position.set(m.ox, y, m.oz);
    const { center, radius } = mesh.geometry.boundingSphere;
    tiles.push({ x: m.ox + center.x, z: m.oz + center.z, r: radius, g: mesh });
  };
  for (const { cells, order, mat } of Object.values(layers)) for (const m of cells.values()) lay(m, mat, order);

  // nền: chỗ đông nhà là đất phố, chỗ trống là ruộng
  const { x, z, step, nx, nz } = data.ground;
  const field = new THREE.Color(mapped ? '#a7a17d' : '#93a95b');
  const town = new THREE.Color(mapped ? '#b6a99b' : '#9f9c86');
  const v = (i, j) => Number(data.ground.data[Math.min(nz - 1, Math.max(0, j)) * nx + Math.min(nx - 1, Math.max(0, i))]);
  const c = new THREE.Color();
  const tint = [];
  for (let j = 0; j <= nz; j++) for (let i = 0; i <= nx; i++) {
    const k = (v(i, j) + v(i - 1, j) + v(i, j - 1) + v(i - 1, j - 1)) / 4;
    c.copy(field).lerp(town, Math.min(1, k / 2.2)).multiplyScalar(0.94 + rnd() * 0.12);
    tint.push([c.r, c.g, c.b]);
  }
  const soil = ground(new THREE.MeshLambertMaterial({ map: photo.soil, vertexColors: true, ...ONCE }), U, 0.12);
  const N = 12;
  for (let j0 = 0; j0 < nz; j0 += N) for (let i0 = 0; i0 < nx; i0 += N) {
    const [w, h] = [Math.min(N, nx - i0), Math.min(N, nz - j0)];
    const m = new Mesher(x + (i0 + w / 2) * step, z + (j0 + h / 2) * step);
    for (let j = 0; j <= h; j++) for (let i = 0; i <= w; i++) flat(m, x + (i0 + i) * step, z + (j0 + j) * step, 8, tint[(j0 + j) * (nx + 1) + i0 + i]);
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
      const k = j * (w + 1) + i;
      m.idx.push(k, k + w + 1, k + 1, k + 1, k + w + 1, k + w + 2);
    }
    lay(m, soil, TOP, -0.12);
  }
}

/** Bảng ba mũi tên chỉ hướng rẽ, trắng trên nền cam. */
function arrows(right) {
  const map = canvas(512, 188, (x, w, h) => {
    x.fillStyle = '#e8501a';
    x.fillRect(0, 0, w, h);
    x.strokeStyle = '#ffffff';
    x.lineWidth = 34;
    x.lineJoin = 'miter';
    for (let i = 0; i < 3; i++) {
      const a = 96 + i * 150;
      const k = right ? 1 : -1;
      x.beginPath();
      x.moveTo(a - 28 * k, 30);
      x.lineTo(a + 34 * k, h / 2);
      x.lineTo(a - 28 * k, h - 30);
      x.stroke();
    }
  });
  return { map, emissiveMap: map };
}

const tmp = {};
function stripe(m, road, s, len, side, w, color) {
  const p = road.at(s + len / 2, MID + side, tmp);
  bar(m, p.x, p.z, [Math.sin(p.yaw), Math.cos(p.yaw)], len, w, color);
}

// ---------- rào chắn ----------

// Phần lớn rào để trơn. Bạt có chữ, cờ, phướn chỉ dồn ở khu xuất phát, về đích và một quãng ngắn sau mỗi cột km.
const GALA = 160; // mét tính từ vạch xuất phát, vạch đích
const gala = (s, n, reach = GALA) => s < reach || s > n - reach;
const dressed = (s, n, len) => gala(s, n) || (s >= 1000 && s % 1000 < len);

const GAPS = 10; // ba trạm cùng thấy một lúc, mỗi trạm ba bàn
const AD = [1374, 2030, 22, 150]; // ô quảng cáo trên tấm ảnh rào 2048 x 192: trái, phải, trên, dưới
/** banner: có căng bạt không; ad: quảng cáo in trên tấm bạt thứ hai. */
function fenceMaterial(gaps, banner, ad) {
  const map = !banner ? photo.fence : canvas(3072, 256, (x) => {
    const [w, h] = [2048, 192];
    x.scale(1.5, 4 / 3);
    for (let i = 0; i < 6; i++) x.drawImage(photo.fence.image, (i * w) / 6, 0, w / 6, h);
    const cloth = (a, b, bg, fg, text, img) => {
      x.fillStyle = bg;
      x.fillRect(a, 22, b - a, 128);
      x.fillStyle = fg;
      x.font = `italic 800 86px ${FONT}`;
      x.textAlign = 'center';
      x.textBaseline = 'middle';
      if (img) cover(x, img, a, 22, b - a, 128); else x.fillText(text, (a + b) / 2, 90, b - a - 40);
      for (let p = a; p < b;) { // nếp vải: căng ở chỗ buộc, chùng ở giữa
        const l = Math.min(b - p, 26 + rnd() * 70);
        const g = x.createLinearGradient(p, 0, p + l, 18);
        const k = 0.05 + rnd() * 0.13;
        g.addColorStop(0, `rgba(0,0,0,${k})`);
        g.addColorStop(0.45, `rgba(255,255,255,${k * 0.8})`);
        g.addColorStop(1, `rgba(0,0,0,${k})`);
        x.fillStyle = g;
        x.fillRect(p, 22, l, 128);
        p += l;
      }
    };
    cloth(10, 1012, '#b3161c', '#ffe9a8', RACE);
    cloth(AD[0], AD[1], '#f4ead2', '#b3161c', 'DẤU CHÂN MIỀN QUAN HỌ', ad?.img);
  });
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.ClampToEdgeWrapping;
  const mat = new THREE.MeshLambertMaterial({ map, side: THREE.DoubleSide, alphaTest: 0.4, alphaToCoverage: true });
  mat.onBeforeCompile = (sh) => { // chừa một ô ở chỗ đặt bàn nước để còn với tay lấy
    sh.uniforms.uGaps = gaps;
    sh.vertexShader = `varying highp vec2 vGround;\nvarying float vSide;\n${sh.vertexShader}`.replace('#include <project_vertex>', `#include <project_vertex>
      vGround = (modelMatrix * vec4(transformed, 1.0)).xz;
      vSide = dot(normal.xz, cameraPosition.xz - vGround);`);
    sh.fragmentShader = `varying highp vec2 vGround;\nvarying float vSide;\nuniform highp vec3 uGaps[${GAPS}];\n${sh.fragmentShader}`
      .replace('#include <map_fragment>', `for (int i = 0; i < ${GAPS}; i++) if (distance(vGround, uGaps[i].xy) < uGaps[i].z) discard;\ndiffuseColor *= texture2D(map, vec2(vSide > 0.0 ? vMapUv.x : -vMapUv.x, vMapUv.y));
vec2 step2 = fwidth(vMapUv * vec2(textureSize(map, 0)));
diffuseColor.a *= 1.0 + 0.55 * max(0.0, log2(max(step2.x, step2.y))); // ở xa song rào mảnh hơn một điểm ảnh, bù lại cho khỏi biến mất`); // nhìn từ mặt sau thì lật lại cho đọc được
  };
  return mat;
}
const FENCE_TILE = 14; // mét cho một lần lặp

function buildFences(tiles, data, road, gaps, ads) {
  const mats = [fenceMaterial(gaps, false), ...(ads.length ? ads : [null]).map((ad) => fenceMaterial(gaps, true, ad))];
  const a = {};
  const b = {};
  for (let from = 0; from < road.n - 1; from += RUN) {
    const o = road.at(from + RUN / 2, MID, {});
    const kinds = mats.map(() => new Mesher(o.x, o.z));
    data.fence.forEach((on, side) => {
      const k = side ? -1 : 1;
      for (let s = from; s < Math.min(road.n - 1, from + RUN); s += 2) {
        if (on[s / 2] !== '1' || on[s / 2 + 1] !== '1') continue;
        road.at(s, MID + k * (HALF_W + 0.35), a);
        road.at(s + 2, MID + k * (HALF_W + 0.35), b);
        // chữ trên bạt đọc được từ phía trong đường chạy
        const banner = dressed(s, road.n, FENCE_TILE * 2) ? 1 + (Math.floor(s / 1000) % (mats.length - 1)) : 0;
        const tile = banner ? FENCE_TILE : FENCE_TILE / 6;
        const u0 = (-k * s) / tile;
        kinds[banner].quad([a.x, 0, a.z], [b.x, 0, b.z], [b.x, 1.12, b.z], [a.x, 1.12, a.z], [Math.cos(a.yaw) * k, 0.35, -Math.sin(a.yaw) * k], [u0, 0, u0 - (k * 2) / tile, 1]);
      }
    });
    kinds.forEach((m, i) => {
      if (!m.n) return;
      const mesh = new THREE.Mesh(m.geometry(), mats[i]);
      mesh.position.set(o.x, 0, o.z);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      if (i) mesh.userData = { ad: ads[i - 1], strip: true };
      tiles.push({ x: o.x, z: o.z, r: RUN * 0.6, g: mesh, far: 190 });
    });
  }
}

// Các tấm bạt nằm trên những nhịp rào đã có. Chừa lối sang đường và rải thưa qua các phố khác nhau.
const PRODUCT_REACH = 55;
const FENCE_PRODUCTS = [
  [1420, 0, 'fit4'],
  [2080, 1, 'goyaplus'],
  [3116, 0, 'strides3'],
  [5920, 0, 'luoitrai'],
  [9240, 0, 'gel'],
  [32600, 0, 'socks'],
  [35390, 1, 'belt'],
];

function buildProductSigns(tiles, data, road) {
  const width = 5.4;
  const height = 0.74;
  const geometry = new THREE.PlaneGeometry(width, height);
  for (const [s, side, key] of FENCE_PRODUCTS) {
    const item = PRODUCTS[key];
    if (!item?.link || data.fence[side].slice(s / 2 - 2, s / 2 + 3) !== '11111') continue;
    const lane = MID + (side ? -1 : 1) * (HALF_W + 0.35);
    const a = road.at(s - width / 2, lane);
    const b = road.at(s + width / 2, lane);
    const x = (a.x + b.x) / 2;
    const z = (a.z + b.z) / 2;
    const yaw = Math.atan2(a.z - b.z, b.x - a.x);
    const map = canvas(640, 96, (ctx, w, h) => {
      ctx.fillStyle = '#f5e9d9';
      ctx.fillRect(0, 0, w, h);
      ctx.fillStyle = '#9c341e';
      ctx.fillRect(0, 0, 119, h);
      ctx.font = `700 31px ${FONT}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = '#ffffff';
      ctx.fillText('Shopee', 59, h / 2);
      ctx.font = `700 43px ${FONT}`;
      ctx.fillStyle = '#29241e';
      ctx.fillText(item.name, (w + 119) / 2, h / 2, w - 151);
      ctx.strokeStyle = '#ac8b6f';
      ctx.strokeRect(1, 1, w - 2, h - 2);
    });
    const material = new THREE.MeshLambertMaterial({ map, emissiveMap: map, emissive: '#ffffff', emissiveIntensity: 0.14 });
    for (const facing of [yaw, yaw + Math.PI]) {
      const mesh = new THREE.Mesh(geometry, material);
      mesh.position.set(x + Math.sin(facing) * 0.065, 0.65, z + Math.cos(facing) * 0.065);
      mesh.rotation.y = facing;
      mesh.userData.ad = { ten: item.name, link: item.link, marketplace: true };
      tiles.push({ x, z, r: width / 2, g: mesh, far: 86 });
    }
  }
}

// ---------- cả thành phố ----------

export class City {
  static async load(scene, map) {
    const file = map === 'hotay' ? 'hotay/map.json' : 'bacninh.json';
    const base = import.meta.env.BASE_URL;
    const [res, ads, frontage] = await Promise.all([
      fetch(base + file),
      map === 'hotay' ? {} : loadAds(),
      map === 'hotay' ? fetch(base + 'hotay/frontages.json').then((r) => r.ok ? r.json() : null) : null,
      loadPhotos(),
    ]);
    if (!res.ok) throw new Error('Không tải được bản đồ');
    const data = await res.json();
    if (frontage) {
      for (const key of ['blocks', 'land', 'walls', 'trees', 'carriageways', 'medians', 'crosswalks', 'shoreRepairs', 'walkways']) {
        if (frontage[key]?.length) (data[key] ??= []).push(...frontage[key]);
      }
      if (frontage.removedBlocks?.length) {
        const cleared = new Set(frontage.removedBlocks.map(([x, z]) => `${x},${z}`));
        data.blocks = data.blocks.filter((row) => !cleared.has(`${row[4]},${row[5]}`));
      }
    }
    return new City(scene, data, ads);
  }

  constructor(scene, data, ads) {
    this.data = data;
    this.root = new THREE.Group();
    this.scene = scene;
    scene.add(this.root);
    this.road = data.route ? new Road(data.route, data.length) : null;
    if (this.road) Object.assign(this, locateLandmarks(this.road, data.marks));
    this.routes = new Map();
    this.tiles = [];
    this.U = { uTime: { value: 0 }, uExcite: { value: 0.4 }, uWave: { value: 0 } };
    this.sight = 0;
    const { road, tiles } = this;

    this.wet = {
      uWet: { value: 0 }, uSheen: { value: new THREE.Color() }, uSkyTop: { value: new THREE.Color() },
      uSunDir: { value: new THREE.Vector3() }, uSunGlint: { value: 0 },
      uFlow: this.U.uTime,
    };
    buildFlats(tiles, data, road, this.wet);
    this.fronts = facades();
    this.shop = new THREE.MeshLambertMaterial({ map: shopTexture(false), emissiveMap: shopTexture(true), emissive: '#ffffff', emissiveIntensity: 0 });
    const homes = buildHouses(tiles, data, {
      plain: new THREE.MeshLambertMaterial({ color: new THREE.Color(1.22, 1.22, 1.22), map: photo.wall, vertexColors: true, side: THREE.DoubleSide }), roof: roofMaterial('tile'), tin: roofMaterial('tin'), shop: this.shop,
      ...Object.fromEntries(this.fronts.map((m, i) => [`f${i}`, m])),
    });
    this.boards = buildBoards(tiles, data, ads.nha ?? []);
    buildTrees(tiles, data, road ? this.sightlines() : () => false);
    buildMedians(tiles, data);
    buildWalls(tiles, data);
    if (data.lotus) {
      buildLakeRailings(tiles, data.walls);
      buildLakeDetails(tiles, data);
    }
    buildPoles(tiles, data);
    buildLights(tiles, data);
    if (road) buildSpans(tiles, data, road);
    this.buildStreet(homes);
    this.gaps = { value: Array.from({ length: GAPS }, () => new THREE.Vector3(0, 0, 0)) };
    if (road) {
      buildFences(tiles, data, road, this.gaps, ads.rao);
      buildProductSigns(tiles, data, road);
      this.buildCrowd();
    }
    this.marks = buildMarks(data.marks, this.U.uTime);
    for (const m of this.marks) tiles.push({ x: m.position.x, z: m.position.z, r: 60, g: m, landmark: true });
    for (const t of tiles) {
      t.g.visible = false;
      this.root.add(t.g);
    }
    this.linked = tiles.map(({ g }) => g).filter((mesh) => mesh.userData.ad?.link);
    if (road) {
      this.chart = this.drawChart();
      this.baseCourse = { road, chart: this.chart, stops: this.stops, passes: this.passes };
    }
  }

  arch(s, front, back, colors = ['#b3161c', '#ffe08a']) {
    const p = this.road.at(s);
    const arch = buildArch(front, back, HALF_W * 2 * this.road.lateral(s) + 2.6, colors, this.data.origin ? 'TÂY HỒ HALF MARATHON' : undefined);
    arch.position.set(p.x, 0, p.z);
    arch.rotation.y = p.yaw;
    return arch;
  }

  /** Thay cung đường, dùng lại cùng hồ, phố, nhà và địa danh. */
  async selectRoute(event) {
    const { routeId: id, map, colors } = event;
    if (id === this.routeId) return;
    if (!id) {
      Object.assign(this, this.baseCourse, { route: null, routeId: undefined });
      return;
    }
    let route = this.routes.get(id);
    if (!route) {
      const res = await fetch(`${import.meta.env.BASE_URL}${map}/${id}.json`);
      if (!res.ok) throw new Error('Không tải được cung đường');
      route = await res.json();
      route.road = new Road(route.route, route.length, route.widths);
      const landmarks = locateLandmarks(route.road, this.data.marks);
      route.passes = landmarks.passes.filter((p) => p.dist < (p.id === 'hotay-wheel' ? 320 : 235));
      route.stops = landmarks.stops;
      this.routes.set(id, route);
    }
    this.gate?.traverse((mesh) => {
      if (!mesh.isMesh) return;
      mesh.geometry.dispose();
      if (mesh.material.map) {
        mesh.material.map.dispose();
        mesh.material.dispose();
      }
    });
    this.gate?.removeFromParent();
    Object.assign(this, { routeId: id, route, road: route.road, passes: route.passes, stops: route.stops });
    this.gate = this.arch(0, 'XUẤT PHÁT', 'VỀ ĐÍCH', colors);
    this.root.add(this.gate);
    this.chart = this.drawChart();
  }

  /** Nhả bộ đệm đồ họa của phố đang cất. Giữ dữ liệu để mở lại nhanh. */
  suspendGpu() {
    const meshes = new Set();
    const materials = new Set();
    const textures = new Set();
    const shared = new Set(Object.values(photo));
    for (const root of [this.root, this.lamps.group]) root.traverse((o) => {
      if (o.geometry) meshes.add(o.geometry);
      if (o.material) for (const material of [o.material].flat()) materials.add(material);
    });
    for (const material of materials) {
      for (const value of Object.values(material)) if (value?.isTexture && !shared.has(value)) textures.add(value);
      for (const { value } of Object.values(material.uniforms ?? {})) if (value?.isTexture && !shared.has(value)) textures.add(value);
      material.dispose();
    }
    for (const mesh of meshes) mesh.dispose();
    for (const texture of textures) texture.dispose();
  }

  /** Cây nào đứng giữa đường chạy và một công trình thì bỏ, để người chạy nhìn thấy công trình. */
  sightlines() {
    const { road, passes } = this;
    const rays = [];
    for (const { id, x, z, s, dist } of passes) {
      if (!id || dist < 5) continue;
      for (const offset of [-16, 0, 16]) {
        const a = road.at(s + offset);
        const dx = x - a.x;
        const dz = z - a.z;
        rays.push([a.x, a.z, dx, dz, Math.hypot(dx, dz)]);
      }
    }
    return (x, z) => rays.some(([a, b, dx, dz, l]) => {
      const t = ((x - a) * dx + (z - b) * dz) / (l * l);
      return t > 0 && t < 1.15 && Math.abs((x - a) * dz - (z - b) * dx) / l < 3;
    });
  }

  /** Đèn đường kèm cờ phướn, cờ Tổ quốc, cờ hội, xe đậu, biển tên phố, dây cờ. */
  buildStreet(homes) {
    const { data, tiles, road } = this;
    const time = this.U.uTime;
    const solid = new THREE.MeshLambertMaterial({ vertexColors: true });
    const lamps = [];
    for (let i = 0; i < data.lamps.length; i += 3) lamps.push([data.lamps[i] / 10, 0, data.lamps[i + 1] / 10, (data.lamps[i + 2] * Math.PI) / 180]);
    scatter(tiles, lamps, mergeGeometries([
      paintGeo(new THREE.CylinderGeometry(0.06, 0.11, 8, 7).translate(0, 4, 0), '#8f999c'),
      paintGeo(new THREE.CylinderGeometry(0.04, 0.05, 2.2, 6).rotateX(Math.PI / 2 - 0.12).translate(0, 8.05, 1.05), '#8f999c'),
      paintGeo(new THREE.BoxGeometry(0.28, 0.1, 0.7).translate(0, 8.12, 2.3), '#5c6568'),
      paintGeo(new THREE.CylinderGeometry(0.02, 0.02, 0.85, 5).rotateZ(Math.PI / 2).translate(0.45, 5.4, 0), '#8f999c'),
    ]), solid);
    this.lampMat = new THREE.MeshBasicMaterial({ color: '#dfe3df', toneMapped: false });
    scatter(tiles, lamps, new THREE.BoxGeometry(0.22, 0.03, 0.6).translate(0, 8.06, 2.3), this.lampMat, { shadow: false });
    this.lamps = new Lamps(this.scene, lamps);
    this.streetSigns(solid);
    if (!road) return;
    const phuon = (bg, fg) => canvas(128, 384, (x, w, h) => {
      x.fillStyle = bg;
      x.fillRect(0, 0, w, h);
      x.strokeStyle = fg;
      x.lineWidth = 5;
      x.strokeRect(9, 9, w - 18, h - 18);
      x.fillStyle = fg;
      x.translate(w / 2, h / 2);
      x.rotate(-Math.PI / 2);
      x.textAlign = 'center';
      x.textBaseline = 'middle';
      x.font = `italic 800 64px ${FONT}`;
      x.fillText('BẮC NINH LEGACY', 0, -20, 340);
      x.font = `700 34px ${FONT}`;
      x.fillText('DẤU CHÂN MIỀN QUAN HỌ', 0, 30, 340);
    });
    const hang = new THREE.PlaneGeometry(0.78, 2.3, 4, 6).translate(0.45, 4.2, 0);
    const hung = lamps.filter(([x, , z], i) => i % 30 === 7 || Math.hypot(x - road.x[0], z - road.z[0]) < 200);
    [['#b3161c', '#ffe08a'], ['#f2b632', '#8a1418'], ['#17694f', '#ffe9a8']].forEach(([bg, fg], k) =>
      scatter(tiles, hung.filter((_, i) => i % 3 === k), hang, clothMaterial(phuon(bg, fg), time)));

    // cờ cắm ngoài rào
    const pole = paintGeo(new THREE.CylinderGeometry(0.025, 0.03, 4.4, 6).translate(0, 2.2, 0), '#e4e4de');
    const flag = new THREE.PlaneGeometry(1.5, 1, 8, 4).translate(0.77, 3.85, 0);
    const festival = canvas(256, 256, (x) => {
      ['#1f6fd0', '#f2c81e', '#ffffff', '#1f8a4a', '#d8201c'].forEach((c, i) => { x.fillStyle = c; x.fillRect(i * 25, i * 25, 256 - i * 50, 256 - i * 50); });
    });
    const spots = [[], []];
    const p = {};
    data.fence.forEach((on, side) => {
      const k = side ? -1 : 1;
      for (let s = 8 + side * 6; s < road.n - 8; s += 12) {
        if (on[s / 2] !== '1' || !dressed(s, road.n, 24) || this.edge(s, side) > 9) continue;
        road.at(s, MID + k * (HALF_W + 0.75), p);
        spots[(s / 12) & 1].push([p.x, 0, p.z, p.yaw + Math.PI / 2 + (rnd() - 0.5) * 0.5]);
      }
    });
    scatter(tiles, spots.flat(), pole, solid);
    const red = clothMaterial(nationalFlag(), time);
    scatter(tiles, spots[0], flag, red);
    scatter(tiles, spots[1], new THREE.PlaneGeometry(1.15, 1.15, 8, 4).translate(0.6, 3.75, 0), clothMaterial(festival, time));
    // cờ treo trước cửa nhà: cán chếch ra đường
    scatter(tiles, homes, new THREE.PlaneGeometry(1.2, 0.8, 6, 3).rotateX(0.15).translate(0.6, 0.5, 0.25).rotateY(-Math.PI / 2).translate(0, 0, 0.1), red);

    // xe đậu
    buildCars(tiles, data);
    buildBikes(tiles, homes.doors, road);

    // dây cờ đuôi nheo căng ngang phố: khu xuất phát, còn lại lác đác
    const colors = ['#d8201c', '#f2c81e', '#1f6fd0', '#1f8a4a', '#ffffff', '#e8447a'].map(rgb);
    for (let s = 20; s < road.n - 20; s += 40) {
      if (this.edge(s, 0) > 8 || this.edge(s, 1) > 8 || this.edge(s, 0) < 5 || (!gala(s, road.n, 200) && rnd() > 0.05)) continue;
      const a = road.at(s, MID - HALF_W - 2.6, {});
      const b = road.at(s, MID + HALF_W + 2.6, {});
      const m = new Mesher(a.x, a.z);
      const f = [Math.sin(a.yaw), 0, Math.cos(a.yaw)];
      const at = (t, y) => [a.x + (b.x - a.x) * t, 6.6 - Math.sin(t * Math.PI) * 0.9 + y, a.z + (b.z - a.z) * t];
      const N = 26;
      for (let i = 0; i < N; i++) {
        const t = (i + 0.5) / N;
        m.tri(at(t - 0.014, 0), at(t + 0.014, 0), at(t, -0.42), f, colors[i % colors.length]);
      }
      m.quad(at(0, 0), at(0.5, 0), at(0.5, 0.02), at(0, 0.02), f);
      m.quad(at(0.5, 0), at(1, 0), at(1, 0.02), at(0.5, 0.02), f);
      const mesh = new THREE.Mesh(m.geometry(), (this.buntMat ??= new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide })));
      mesh.position.set(a.x, 0, a.z);
      tiles.push({ x: a.x, z: a.z, r: 10, g: mesh, far: 220 });
    }
  }

  /** Biển tên phố, chung một tấm ảnh. */
  streetSigns(solid) {
    const { data, tiles } = this;
    if (!data.signs.length) return;
    const names = [...new Set(data.signs.map((s) => s[3]))];
    const plate = canvas(1024, 2048, (x) => {
      names.forEach((n, i) => {
        const a = (i % 4) * 256;
        const b = Math.floor(i / 4) * 64;
        x.fillStyle = '#0f4fa8';
        x.fillRect(a, b, 256, 64);
        x.strokeStyle = '#fff';
        x.lineWidth = 3;
        x.strokeRect(a + 5, b + 5, 246, 54);
        x.fillStyle = '#fff';
        x.textAlign = 'center';
        x.textBaseline = 'middle';
        x.font = `700 36px ${FONT}`;
        x.fillText(n.toUpperCase(), a + 128, b + 34, 226);
      });
    });
    const plates = new Mesher();
    const posts = [];
    for (const [x, z, deg, n] of data.signs) {
      const i = names.indexOf(n);
      const a = (deg * Math.PI) / 180;
      const [f, r] = [[Math.sin(a), Math.cos(a)], [Math.cos(a), -Math.sin(a)]];
      const at = (s, y, o) => [x / 10 + r[0] * s + f[0] * o, y, z / 10 + r[1] * s + f[1] * o];
      const uv = [(i % 4) / 4, 1 - (Math.floor(i / 4) + 1) / 32, (i % 4) / 4 + 0.25, 1 - Math.floor(i / 4) / 32];
      plates.quad(at(-0.62, 2.7, 0.04), at(0.62, 2.7, 0.04), at(0.62, 3.03, 0.04), at(-0.62, 3.03, 0.04), [f[0], 0, f[1]], uv);
      plates.quad(at(0.62, 2.7, -0.04), at(-0.62, 2.7, -0.04), at(-0.62, 3.03, -0.04), at(0.62, 3.03, -0.04), [-f[0], 0, -f[1]], uv);
      posts.push([x / 10, 0, z / 10]);
    }
    this.root.add(new THREE.Mesh(plates.geometry(), new THREE.MeshLambertMaterial({ map: plate })));
    scatter(tiles, posts, mergeGeometries(Array.from({ length: 8 }, (_, i) => paintGeo(new THREE.CylinderGeometry(0.045, 0.045, 0.39, 8).translate(0, 0.195 + i * 0.39, 0), i % 2 ? '#f2f0ea' : '#c4262a'))), solid);

  }

  /** Từ giữa làn chạy tới mép đường, side 0 là bên phải. */
  edge(s, side) {
    if (this.route) return this.road.lateral(s) * HALF_W;
    const row = this.data.edges[side];
    return (row.charCodeAt(Math.min(row.length - 1, Math.max(0, Math.round(s / 4)))) - 48) / 2;
  }

  /** Những khúc rẽ gắt, chỗ cần người đứng chỉ đường: { s, turn: góc rẽ, dương là rẽ trái }. */
  corners() {
    const { road } = this;
    const out = [];
    const W = 30; // xét hướng chạy đổi bao nhiêu trong từng này mét
    for (let s = W; s < road.n - W; s += 3) {
      const turn = road.yaw[Math.min(road.n - 1, s + W / 2)] - road.yaw[s - W / 2];
      if (Math.abs(turn) < 0.6) continue;
      const last = out.at(-1);
      if (last && s - last.s < 45) { if (Math.abs(turn) > Math.abs(last.turn)) Object.assign(last, { s, turn }); } else out.push({ s, turn });
    }
    return out;
  }

  /** Người đứng ngoài rào chỉ có ở khúc rẽ (chỉ đường) và một nhóm nhỏ ở vạch xuất phát, đích. Ở trạm nước có tình nguyện viên, xem course.js. */
  buildCrowd() {
    const { road, data, tiles } = this;
    const p = {};
    const stand = (s, side, out, extra) => {
      const k = side ? -1 : 1;
      road.at(s, MID + k * (HALF_W + out), p);
      return { x: p.x, y: 0, z: p.z, dx: Math.cos(p.yaw) * k, dz: -Math.sin(p.yaw) * k, turn: rnd() * 6, club: 1, ...extra };
    };
    const open = (s, side) => { const e = this.edge(s, side); return e >= 5 && e <= 9 && data.fence[side][Math.floor(s / 2)] === '1'; };
    const put = (list, s, r, far) => {
      if (!list.length) return;
      road.at(s, MID, p);
      tiles.push({ x: p.x, z: p.z, r, g: crowdMesh(list, this.U), far });
    };
    const signs = [[], []];
    const supports = [];
    this.turns = this.corners();
    for (const { s, turn } of this.turns) {
      const side = turn > 0 ? 0 : 1; // đứng phía ngoài khúc rẽ, ngay trước mặt người chạy tới
      const list = [];
      for (const [ds, out] of [[-9, 0.95], [2, 0.95], [11, 1.05]]) if (open(s + ds, side)) list.push(stand(s + ds + rnd() * 2, side, out, { keen: -0.05, fan: '#ff6a1f' }));
      if (!open(s - 9, side) && open(s - 9, 1 - side)) list.push(stand(s - 9, 1 - side, 0.95, { keen: -0.05, fan: '#ff6a1f' }));
      put(list, s, 24, 240);
      road.at(s + 4, MID + (side ? -1 : 1) * (HALF_W + 1.5), p);
      const { x, z } = p;
      road.at(s - 14, MID, p);
      const front = [x, 0, z, Math.atan2(p.x - x, p.z - z)];
      signs[side].push(front);
      supports.push(front);
      // Mặt ngược chiều cần nhìn từ sau khúc cua và chỉ hướng trái/phải ngược lại.
      road.at(s + 14, MID, p);
      signs[1 - side].push([x, 0, z, Math.atan2(p.x - x, p.z - z)]);
    }
    // bảng mũi tên ở khúc rẽ, quay mặt về phía người đang chạy tới
    const board = new THREE.PlaneGeometry(1.7, 0.62).translate(0, 1.75, 0.03);
    const legs = mergeGeometries([-0.7, 0.7].map((x) => paintGeo(new THREE.CylinderGeometry(0.03, 0.03, 2.05, 6).translate(x, 1.02, 0), '#d9d9d4')));
    signs.forEach((list, right) => {
      if (!list.length) return;
      scatter(tiles, list, board, new THREE.MeshLambertMaterial({ emissive: '#ffffff', emissiveIntensity: 0.22, ...arrows(!!right) }), { far: 260 });
    });
    scatter(tiles, supports, legs, new THREE.MeshLambertMaterial({ vertexColors: true }), { far: 200 });
    for (const s of [0, road.n - 1]) {
      const list = [];
      for (let i = 0; i < 16; i++) {
        const at = s ? s - 4 - rnd() * 32 : 6 + rnd() * 26;
        const side = i & 1;
        if (open(at, side)) list.push(stand(at, side, 0.9 + rnd() * 0.9, { keen: -0.16 - rnd() * 0.16, fan: pick(['#d3202a', '#f2b632', '#1f6fd0']), club: rnd() < 0.4 }));
      }
      put(list, s, 40, 260);
    }
  }

  /** t: kết quả của lightAt(); lit: cửa sổ, biển hiệu còn sáng đèn bao nhiêu; wet: đường ướt 0..1. */
  setTime(t, lit = 1, wet = 0) {
    const { night } = t;
    for (const m of this.fronts) m.emissiveIntensity = night * 0.9 * lit;
    this.shop.emissiveIntensity = night * 0.95 * lit;
    for (const m of this.boards) m.emissiveIntensity = night * 0.8 * lit;
    this.lampMat.color.set(night > 0.2 ? '#fff0cf' : '#dfe3df');
    // trời hửng thì vệt đèn chìm dần vào ánh sáng chung
    this.lamps.set(night * Math.min(1, 0.9 / Math.max(0.6, t.hemi + t.sunI * 0.4)), wet);
    this.wet.uWet.value = wet;
    this.wet.uSheen.value.set(t.hor);
    this.wet.uSkyTop.value.set(t.top);
    this.wet.uSunDir.value.set(...t.dir);
    this.wet.uSunGlint.value = t.sunI * 0.25;
  }

  street(s) {
    let name = '';
    for (const [from, n] of this.route?.streets ?? this.data.streets) {
      if (from > s) break;
      name = n;
    }
    return name;
  }

  /** Chừa rào ở những bàn nước này. */
  setGaps(list) {
    this.gaps.value.forEach((v, i) => (list[i] ? v.set(list[i].x, list[i].z, 1.75) : v.set(0, 0, 0)));
  }

  /** Quảng cáo có link nằm trên tia nhìn này, không có thì null. */
  adAt(ray) {
    const linked = this.linked.filter((mesh) => mesh.visible);
    ray.far = 120;
    for (const { object, uv, face, distance } of ray.intersectObjects(linked, false)) {
      if (object.userData.ad.marketplace && distance > PRODUCT_REACH) continue;
      if (!object.userData.strip) return object.userData.ad;
      // tấm rào dài có cả tên giải lẫn song sắt: chỉ tính khi trúng ô quảng cáo; nhìn từ mặt sau thì ảnh lật lại
      const { normal } = object.geometry.attributes;
      const front = normal.getX(face.a) * ray.ray.direction.x + normal.getZ(face.a) * ray.ray.direction.z < 0;
      const u = front ? uv.x : -uv.x;
      const [x, y] = [(u - Math.floor(u)) * 2048, (1 - uv.y) * 192];
      if (x > AD[0] && x < AD[1] && y > AD[2] && y < AD[3]) return object.userData.ad;
    }
    return null;
  }

  /** Vùng chạm quanh tâm bảng, kể cả khi bảng nhìn xiên và chỉ cao vài điểm ảnh. */
  productNear(x, y, camera) {
    const screen = new THREE.Vector3();
    let nearest = null;
    let radius = 20;
    for (const mesh of this.linked) {
      const { ad } = mesh.userData;
      if (!mesh.visible || !ad.marketplace || mesh.position.distanceTo(camera.position) > PRODUCT_REACH) continue;
      screen.copy(mesh.position).project(camera);
      if (screen.z < -1 || screen.z > 1 || Math.abs(screen.x) > 1 || Math.abs(screen.y) > 1) continue;
      const distance = Math.hypot((screen.x + 1) * innerWidth / 2 - x, (1 - screen.y) * innerHeight / 2 - y);
      if (distance < radius) {
        nearest = ad;
        radius = distance;
      }
    }
    return nearest;
  }

  /** Máy yếu thì bớt người xem và nhìn gần lại. */
  setQuality(k) {
    this.reach = k;
    this.sight = 0;
    for (const t of this.tiles) {
      if (t.g.userData.full) t.g.geometry.instanceCount = Math.floor(t.g.userData.full * k);
      if (t.g.isMesh) {
        t.casts ??= t.g.castShadow;
        t.g.castShadow = t.casts && k > 0.6;
      }
    }
  }

  update(dt, focus, excite, now = false) {
    this.lamps.update(focus);
    this.U.uTime.value += dt;
    this.U.uExcite.value += (excite - this.U.uExcite.value) * Math.min(1, dt * 2);
    if ((this.sight -= dt) > 0 && !now) return;
    this.sight = 0.25;
    const reach = this.reach ?? 1;
    const terrain = Math.max(0.8, reach);
    for (const t of this.tiles) {
      const dx = t.x - focus.x;
      const dz = t.z - focus.z;
      const limit = (t.far ?? FAR) * (t.landmark ? 1 : t.far ? reach : terrain) + t.r;
      t.g.visible = dx * dx + dz * dz < limit * limit;
    }
  }

  // ---------- bản đồ ----------

  /** Vẽ sẵn cả thành phố để làm bản đồ nhỏ và cảnh chuyển đoạn. */
  drawChart() {
    const { x, z, step, nx, nz } = this.data.ground;
    const k = 0.3;
    const c = document.createElement('canvas');
    c.width = nx * step * k;
    c.height = nz * step * k;
    const g = c.getContext('2d');
    const X = (v) => (v - x) * k;
    const Z = (v) => (v - z) * k;
    const line = (p) => { g.beginPath(); p.forEach(([a, b], i) => (i ? g.lineTo(X(a), Z(b)) : g.moveTo(X(a), Z(b)))); };
    g.fillStyle = '#f7f3e8';
    g.fillRect(0, 0, c.width, c.height);
    for (const v of this.data.green) { line(unpack(v, 1)); g.fillStyle = v[0] === 1 ? '#cfe0b4' : '#e6e6bd'; g.fill(); }
    for (const v of this.data.water) { line(unpack(v)); g.fillStyle = '#a9d3e0'; g.fill(); }
    for (const v of this.data.islands ?? []) { line(unpack(v)); g.fillStyle = '#d6d5bc'; g.fill(); }
    g.lineCap = g.lineJoin = 'round';
    for (const pass of [0, 1]) for (const r of this.data.roads) {
      if ((r[1] >= 2) !== !!pass) continue;
      line(unpack(r, 2));
      g.strokeStyle = pass ? '#c5bfae' : '#ddd7c8';
      g.lineWidth = Math.max(1.2, (r[0] / 10) * k);
      g.stroke();
    }
    const route = [];
    for (let s = 0; s < this.road.n; s += 4) route.push([this.road.x[s], this.road.z[s]]);
    line(route);
    g.strokeStyle = '#c49e9e';
    g.lineWidth = 1.65;
    g.stroke();
    return { canvas: c, X, Z, k };
  }
}
