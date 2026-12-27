import * as THREE from 'three';
import { photo } from './photo.js';

// Đèn đường ngoài phố lúc trời tối. Cả thành phố có mấy trăm cột đèn mà mỗi đèn thật lại tốn sức máy, nên chia ra:
//   mấy đèn gần người chạy nhất là đèn thật, rọi lên người, cây, rào, nhà;
//   mọi đèn có quầng sáng ở bóng đèn, vệt sáng trên mặt đường, và bóng phản chiếu khi đường ướt.

const REAL = 5;
const HEAD = 8; // mét
const POWER = 210;
const COLOR = '#ffd6a0';
const FADE = /* glsl */ `
  float fade(vec3 p) { return exp(-distance(p, cameraPosition) / 130.0); }`;

function soft(inner) {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const x = c.getContext('2d');
  const g = x.createRadialGradient(64, 64, 0, 64, 64, 64);
  for (const [at, a] of inner) g.addColorStop(at, `rgba(255,255,255,${a})`);
  x.fillStyle = g;
  x.fillRect(0, 0, 128, 128);
  return new THREE.CanvasTexture(c);
}

export class Lamps {
  /** list: [x, y, z, yaw], bóng đèn nằm phía trước cột 2,3 m. */
  constructor(root, list) {
    this.heads = list.map(([x, , z, yaw]) => [x + Math.sin(yaw) * 2.3, z + Math.cos(yaw) * 2.3]);
    this.on = 0;
    this.group = new THREE.Group();
    root.add(this.group);
    this.real = Array.from({ length: REAL }, () => {
      const l = new THREE.PointLight(COLOR, 0, 36, 2);
      l.position.set(0, HEAD, 0);
      this.group.add(l);
      return l;
    });

    const n = this.heads.length;
    const uniforms = { uOn: { value: 0 }, uWet: { value: 0 }, uColor: { value: new THREE.Color(COLOR).convertLinearToSRGB() } }; // cộng thẳng vào màu trên màn hình cho quầng sáng tan đều
    this.uniforms = uniforms;
    const glow = { transparent: true, depthWrite: false, blending: THREE.AdditiveBlending };
    const add = (mesh, order) => {
      mesh.frustumCulled = false;
      mesh.renderOrder = order;
      this.group.add(mesh);
      return mesh;
    };
    const place = (geo) => {
      const g = new THREE.InstancedBufferGeometry();
      g.index = geo.index;
      Object.assign(g.attributes, geo.attributes);
      g.instanceCount = n;
      g.setAttribute('head', new THREE.InstancedBufferAttribute(new Float32Array(this.heads.flat()), 2));
      return g;
    };
    const flat = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);

    // vệt sáng tròn dưới chân đèn
    add(new THREE.Mesh(place(flat), new THREE.ShaderMaterial({
      ...glow, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -8,
      uniforms: { ...uniforms, uMap: { value: soft([[0, 1], [0.25, 0.78], [0.5, 0.4], [0.75, 0.12], [1, 0]]) } },
      vertexShader: /* glsl */ `
        attribute vec2 head;
        uniform float uOn, uWet;
        varying vec2 vUv;
        varying float vA;
        ${FADE}
        void main() {
          vUv = uv;
          vec3 p = vec3(head.x + position.x * 34.0, 0.03, head.y + position.z * 34.0);
          vA = uOn * fade(vec3(head.x, 0.0, head.y)) * (1.0 - 0.35 * uWet);
          gl_Position = vA < 0.004 ? vec4(2.0, 2.0, 2.0, 1.0) : projectionMatrix * viewMatrix * vec4(p, 1.0);
        }`,
      fragmentShader: /* glsl */ `
        uniform sampler2D uMap;
        uniform vec3 uColor;
        varying vec2 vUv;
        varying float vA;
        void main() {
          gl_FragColor = vec4(uColor * 0.46 * vA * texture2D(uMap, vUv).a, 1.0);
        }`,
    })), 11);

    // bóng đèn kéo dài trên đường ướt: nằm giữa chân đèn và mắt nhìn, đúng chỗ tia sáng phản chiếu
    this.streak = add(new THREE.Mesh(place(flat), new THREE.ShaderMaterial({
      ...glow, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -12,
      uniforms: { ...uniforms, uRoad: { value: photo.road }, uMap: { value: soft([[0, 1], [0.3, 0.5], [0.7, 0.1], [1, 0]]) } },
      vertexShader: /* glsl */ `
        attribute vec2 head;
        uniform float uOn, uWet;
        varying vec2 vUv;
        varying vec2 vGround;
        varying float vA;
        ${FADE}
        void main() {
          vUv = uv;
          vec2 to = cameraPosition.xz - head;
          float far = max(length(to), 0.01);
          vec2 f = to / far;
          vec2 c = head + to * ${HEAD.toFixed(1)} / (${HEAD.toFixed(1)} + cameraPosition.y);
          float reach = min(far * 0.55, 26.0);
          vec2 q = c + f * position.z * reach + vec2(-f.y, f.x) * position.x * (0.8 + far * 0.012);
          vGround = q;
          vA = uOn * uWet * fade(vec3(head.x, 0.0, head.y));
          gl_Position = vA < 0.004 ? vec4(2.0, 2.0, 2.0, 1.0) : projectionMatrix * viewMatrix * vec4(q.x, 0.045, q.y, 1.0);
        }`,
      fragmentShader: /* glsl */ `
        uniform sampler2D uMap, uRoad;
        uniform float uWet;
        uniform vec3 uColor;
        varying vec2 vUv;
        varying vec2 vGround;
        varying float vA;
        void main() {
          float coarse = texture2D(uRoad, vGround * vec2(0.074, 0.148) + 0.27).g;
          float broad = texture2D(uRoad, vGround.yx * 0.0166).g;
          float film = mix(0.14, 1.0, smoothstep(0.42, 0.76, coarse * 0.58 + broad * 0.42 + uWet * 0.18));
          gl_FragColor = vec4(uColor * 0.77 * vA * film * texture2D(uMap, vUv).a, 1.0);
        }`,
    })), 12);

    // quầng sáng ở bóng đèn
    const dots = new THREE.BufferGeometry();
    dots.setAttribute('position', new THREE.Float32BufferAttribute(this.heads.flatMap(([x, z]) => [x, HEAD, z]), 3));
    add(new THREE.Points(dots, new THREE.ShaderMaterial({
      ...glow, uniforms: { ...uniforms, uMap: { value: soft([[0, 1], [0.1, 0.9], [0.18, 0.42], [0.45, 0.12], [1, 0]]) } },
      vertexShader: /* glsl */ `
        uniform float uOn, uWet;
        varying float vA;
        ${FADE}
        void main() {
          vec4 p = viewMatrix * vec4(position, 1.0);
          vA = uOn * sqrt(fade(position)); // đèn ở xa vẫn thấy thành một dãy chấm sáng
          gl_Position = vA < 0.004 ? vec4(2.0, 2.0, 2.0, 1.0) : projectionMatrix * p;
          gl_PointSize = clamp((2.0 + uWet * 1.4) * projectionMatrix[1][1] * 420.0 / -p.z, 7.0, 220.0);
        }`,
      fragmentShader: /* glsl */ `
        uniform sampler2D uMap;
        uniform vec3 uColor;
        varying float vA;
        void main() {
          gl_FragColor = vec4(mix(uColor, vec3(1.0), 0.3) * vA * texture2D(uMap, gl_PointCoord).a, 1.0);
        }`,
    })), 13);
  }

  /** Ban ngày thì cất cả đèn; bật tắt làm đổi số đèn trong cảnh nên phải dịch lại shader, xem Game.ready(). */
  show(on) { this.group.visible = on; }

  set(on, wet) {
    this.on = on;
    this.uniforms.uOn.value = on;
    this.uniforms.uWet.value = wet;
    this.streak.visible = wet > 0.05;
  }

  /** Dời mấy đèn thật tới các cột gần nhất. Cột nào sắp ra khỏi nhóm gần nhất thì mờ dần, khỏi thấy đèn nhảy. */
  update({ x, z }) {
    if (!this.on) {
      for (const l of this.real) l.intensity = 0;
      return;
    }
    const near = [];
    for (const h of this.heads) {
      const d = Math.hypot(h[0] - x, h[1] - z);
      if (d > 60) continue;
      let i = near.length;
      while (i && near[i - 1][0] > d) i--;
      if (i > REAL) continue;
      near.splice(i, 0, [d, h]);
      if (near.length > REAL + 1) near.pop();
    }
    const edge = near[REAL]?.[0] ?? 60;
    this.real.forEach((l, i) => {
      const n = near[i];
      l.intensity = n ? POWER * this.on * Math.min(1, (edge - n[0]) / 10, (60 - n[0]) / 15) : 0;
      if (n) l.position.set(n[1][0], HEAD, n[1][1]);
    });
  }
}
