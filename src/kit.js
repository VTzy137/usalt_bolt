import * as THREE from 'three';

// Đồ nghề dùng chung khi dựng phố: vẽ ảnh bằng canvas, tô màu hình khối, vải bay.

export const FONT = '"Barlow Condensed", "Arial Narrow", sans-serif';

export function canvas(w, h, draw, repeat = false) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}

/** Tô cả khối một màu bằng màu ở đỉnh, để gộp nhiều khối vào một lệnh vẽ. */
export function paintGeo(g, hex) {
  const c = new THREE.Color(hex);
  const n = g.attributes.position.count;
  g.setAttribute('color', new THREE.Float32BufferAttribute(Array.from({ length: n * 3 }, (_, i) => [c.r, c.g, c.b][i % 3]), 3));
  return g.index ? g.toNonIndexed() : g;
}

/** Vải bay: đỉnh càng xa cán càng đong đưa. */
export function clothMaterial(map, time, extra = {}) {
  const mat = new THREE.MeshLambertMaterial({ map, side: THREE.DoubleSide, ...extra });
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.uTime = time;
    sh.vertexShader = `uniform float uTime;\n${sh.vertexShader}`.replace('#include <begin_vertex>', /* glsl */ `#include <begin_vertex>
      float seed = 0.0;
      #ifdef USE_INSTANCING
        seed = instanceMatrix[3][0] * 0.7 + instanceMatrix[3][2] * 0.9;
      #endif
      transformed.z += sin(uTime * 5.0 + seed - uv.x * 5.0 + uv.y * 1.5) * 0.11 * uv.x;`);
  };
  mat.customProgramCacheKey = () => 'cloth';
  return mat;
}

export function nationalFlag() {
  return canvas(256, 170, (x, w, h) => {
    x.fillStyle = '#d8201c';
    x.fillRect(0, 0, w, h);
    x.fillStyle = '#ffd91a';
    x.beginPath();
    for (let i = 0; i < 10; i++) {
      const a = (i * Math.PI) / 5 - Math.PI / 2;
      const r = i % 2 ? 20 : 52;
      x.lineTo(w / 2 + Math.cos(a) * r, h / 2 + Math.sin(a) * r);
    }
    x.fill();
  });
}
