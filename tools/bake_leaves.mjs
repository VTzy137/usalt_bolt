// Chụp cụm lá từ mô hình cây quét ảnh thật (CC0, polyhaven.com) thành ảnh nền trong, để tools/build_photo.py ghép vào tấm tán lá.
//
//   npm i --no-save playwright-core
//   node tools/bake_leaves.mjs <thư mục ảnh gốc>
//
// Cần Chrome cài sẵn. Trong thư mục ảnh gốc phải có gl/island_tree_01/, gl/pachira_aquatica_01/ (bản glTF 1K) và
// src/island_leaves_alpha.png (độ trong của lá). Ảnh ra nằm trong bake/.

import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import path from 'node:path';

const { chromium } = createRequire(import.meta.url)('playwright-core');
if (!process.argv[2]) throw new Error('Thiếu đường dẫn thư mục ảnh gốc');
const tex = path.resolve(process.argv[2]);
const out = path.join(tex, 'bake');
const three = path.resolve(import.meta.dirname, '../node_modules/three');
const TYPE = { '.js': 'text/javascript', '.jpg': 'image/jpeg', '.png': 'image/png', '.gltf': 'application/json' };
const PAGE = '<script type="importmap">{"imports":{"three":"/three/build/three.module.js","three/addons/":"/three/examples/jsm/"}}</script>';

await mkdir(out, { recursive: true });
const browser = await chromium.launch({ channel: 'chrome', args: ['--enable-gpu'] });
const page = await browser.newPage();
page.on('pageerror', (e) => console.error(e.message));
await page.route('http://bake.local/**', async (route) => {
  const url = decodeURIComponent(new URL(route.request().url()).pathname);
  if (url === '/') return route.fulfill({ contentType: 'text/html', body: PAGE });
  const file = url.startsWith('/three/') ? path.join(three, url.slice(6)) : path.join(tex, url);
  try {
    return await route.fulfill({ contentType: TYPE[path.extname(file)] ?? 'application/octet-stream', body: await readFile(file) });
  } catch {
    return route.fulfill({ status: 404, body: '' });
  }
});
await page.goto('http://bake.local/');

const shots = await page.evaluate(async () => {
  const T = await import('three');
  const { GLTFLoader } = await import('three/addons/loaders/GLTFLoader.js');
  const SIZE = 1536;
  const renderer = new T.WebGLRenderer({ alpha: true, antialias: true, preserveDrawingBuffer: true, premultipliedAlpha: false });
  renderer.setSize(SIZE, SIZE);
  renderer.setClearColor(0, 0);
  const shot = {};

  /** Ảnh gốc giữ nguyên màu, chỉ tối dần về phía sau cho cụm lá có chiều sâu. */
  const material = (map, alphaMap = null) => {
    if (alphaMap) alphaMap.flipY = false;
    const m = new T.MeshBasicMaterial({ map, alphaMap, side: T.DoubleSide, alphaTest: alphaMap ? 0.45 : 0 });
    m.userData.depth = { value: new T.Vector2() };
    m.onBeforeCompile = (sh) => {
      sh.uniforms.uDepth = m.userData.depth;
      sh.vertexShader = `varying float vZ;\n${sh.vertexShader}`.replace('#include <project_vertex>', '#include <project_vertex>\nvZ = -mvPosition.z;');
      sh.fragmentShader = `varying float vZ;\nuniform vec2 uDepth;\n${sh.fragmentShader}`.replace('#include <map_fragment>', `#include <map_fragment>
        diffuseColor.rgb *= mix(1.0, 0.34, smoothstep(uDepth.x, uDepth.y, vZ));
        if (!gl_FrontFacing) diffuseColor.rgb *= 0.9;`);
    };
    return m;
  };
  /** Giữ lại những tam giác thỏa điều kiện, dùng chung đỉnh với lưới gốc. */
  const cut = (g, keep) => {
    const k = new T.BufferGeometry();
    for (const name of ['position', 'uv', 'normal']) k.setAttribute(name, g.attributes[name]);
    const idx = [];
    const I = g.index.array;
    for (let i = 0; i < I.length; i += 3) if (keep(I[i])) idx.push(I[i], I[i + 1], I[i + 2]);
    k.setIndex(idx);
    return k;
  };
  /** Gom tam giác dính nhau thành từng chiếc lá: đỉnh -> tâm chiếc lá chứa nó. */
  const leaves = (g) => {
    const n = g.attributes.position.count;
    const P = g.attributes.position.array;
    const I = g.index.array;
    const up = Int32Array.from({ length: n }, (_, i) => i);
    const root = (a) => { while (up[a] !== a) { up[a] = up[up[a]]; a = up[a]; } return a; };
    for (let i = 0; i < I.length; i += 3) { const a = root(I[i]); up[root(I[i + 1])] = a; up[root(I[i + 2])] = a; }
    const mid = new Map();
    for (let i = 0; i < n; i++) {
      const r = root(i);
      if (!mid.has(r)) mid.set(r, [0, 0, 0, 0]);
      const e = mid.get(r);
      for (let k = 0; k < 3; k++) e[k] += P[i * 3 + k];
      e[3]++;
    }
    for (const e of mid.values()) for (let k = 0; k < 3; k++) e[k] /= e[3];
    return { of: (v) => mid.get(root(v)), all: [...mid.values()] };
  };
  const far = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
  const shoot = (name, meshes, c, r, dir) => {
    const scene = new T.Scene();
    scene.add(...meshes);
    const cam = new T.OrthographicCamera(-r, r, r, -r, 0.01, r * 8);
    cam.position.set(...c).addScaledVector(new T.Vector3(...dir).normalize(), r * 3);
    cam.lookAt(...c);
    for (const m of meshes) m.material.userData.depth.value.set(r * 2.2, r * 3.9);
    renderer.render(scene, cam);
    shot[name] = renderer.domElement.toDataURL('image/png').split(',')[1];
  };
  const open = async (id) => {
    const { scene } = await new GLTFLoader().loadAsync(`/gl/${id}/${id}.gltf`);
    scene.updateMatrixWorld(true);
    const list = [];
    scene.traverse((o) => o.isMesh && list.push(o));
    return list;
  };

  // cây lá nhỏ: chọn năm chỗ lá dày nhất, cắt ra năm cụm viền lượn sóng
  {
    const list = await open('island_tree_01');
    const leaf = list.find((m) => /leaves/.test(m.material.name));
    const twig = list.find((m) => /branches/.test(m.material.name));
    const { of, all } = leaves(leaf.geometry);
    let seed = 7;
    const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    const best = Array.from({ length: 160 }, () => all[(rnd() * all.length) | 0])
      .map((e) => [all.reduce((n, q) => n + (far(q, e) < 0.6), 0), e]).sort((a, b) => b[0] - a[0]);
    const picks = [];
    for (const [, e] of best) if (picks.length < 5 && picks.every((q) => far(q, e) > 0.9)) picks.push(e);
    const lm = material(leaf.material.map, await new T.TextureLoader().loadAsync('/src/island_leaves_alpha.png'));
    const tm = material(twig.material.map);
    const P = twig.geometry.attributes.position;
    picks.forEach((c, i) => {
      const r = 0.82;
      const lobe = (v) => {
        const e = of(v);
        const a = Math.atan2(e[1] - c[1], e[0] - c[0]);
        return Math.hypot(e[0] - c[0], (e[1] - c[1]) * 1.1, e[2] - c[2]) < r * (0.86 + 0.1 * Math.sin(a * 3 + i * 2));
      };
      const wood = cut(twig.geometry, (v) => far([P.getX(v), P.getY(v), P.getZ(v)], c) < r * 0.74);
      shoot(`dao${i}`, [new T.Mesh(wood, tm), new T.Mesh(cut(leaf.geometry, lobe), lm)], c, r * 1.06, [Math.sin(i * 1.7), 0.25, Math.cos(i * 1.7)]);
    });
    shoot('day', [new T.Mesh(twig.geometry, tm), new T.Mesh(leaf.geometry, lm)], picks[0].slice(0, 3), 0.62, [0.3, 0.5, 1]); // lá kín
  }

  // cây lá to bản
  {
    const list = await open('pachira_aquatica_01');
    ['c', 'd'].forEach((k, i) => {
      const part = (name) => {
        const m = list.find((o) => o.name.includes(`${name}_${k}`));
        const q = new T.Mesh(m.geometry, material(m.material.map));
        q.applyMatrix4(m.matrixWorld);
        return q;
      };
      const leaf = part('leaves');
      const box = new T.Box3().setFromObject(leaf);
      const r = (Math.max(...box.getSize(new T.Vector3()).toArray()) / 2) * 1.04;
      shoot(`pac${i}`, [leaf, part('bark')], box.getCenter(new T.Vector3()).toArray(), r, [0.4, i ? 0.4 : 1.2, 1]);
    });
  }
  return shot;
});
for (const [name, data] of Object.entries(shots)) await writeFile(path.join(out, `${name}.png`), Buffer.from(data, 'base64'));
await browser.close();
console.log('xong', Object.keys(shots).join(' '), '->', out);
