import * as THREE from 'three';

// Mưa quanh chỗ đang nhìn: vệt nước rơi và gợn nước bắn trên mặt đường, tính hết trên card đồ họa.

const DROPS = 4200;
const BOX = [26, 13, 26]; // mét
const RINGS = 260;
const PATCH = 17;

const rand = (n) => Float32Array.from({ length: n }, () => Math.random());

export function createRain(scene) {
  const uniforms = { uTime: { value: 0 }, uAmount: { value: 0 }, uHeavy: { value: 0 }, uColor: { value: new THREE.Color() }, uFocus: { value: new THREE.Vector3() } };
  const glow = { transparent: true, depthWrite: false, uniforms };

  const seed = new Float32Array(DROPS * 8);
  for (let i = 0; i < DROPS; i++) {
    const s = rand(4);
    seed.set([...s.subarray(0, 3), 0, ...s.subarray(0, 3), 1], i * 8);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(DROPS * 6), 3));
  g.setAttribute('seed', new THREE.BufferAttribute(seed, 4));
  const drops = new THREE.LineSegments(g, new THREE.ShaderMaterial({
    ...glow,
    vertexShader: /* glsl */ `
      attribute vec4 seed;
      uniform float uTime, uAmount, uHeavy;
      varying float vA;
      void main() {
        vec3 box = vec3(${BOX.map((v) => v.toFixed(1)).join(', ')});
        float speed = mix(3.2, 9.5, uHeavy) * (0.85 + seed.x * 0.3);
        vec3 fall = vec3(0.55, -1.0, 0.2) * vec3(mix(0.28, 0.12, uHeavy), 1.0, 0.1);
        vec3 p = seed.xyz * box + fall * speed * uTime;
        // cuộn lại quanh máy quay nên đi tới đâu cũng có mưa
        p = mod(p - cameraPosition, box) - box * vec3(0.5, 0.35, 0.5) + cameraPosition;
        p -= fall * seed.w * mix(0.08, 0.62, uHeavy);
        float keep = step(fract(seed.x * 7.13 + seed.z * 3.7), uAmount);
        vec4 v = viewMatrix * vec4(p, 1.0);
        vA = keep * mix(0.29, 0.49, uHeavy) * smoothstep(0.6, 2.2, -v.z) * (1.0 - smoothstep(6.0, 14.0, -v.z)) * (1.0 - seed.w * 0.8);
        gl_Position = keep < 0.5 || p.y < 0.0 ? vec4(2.0, 2.0, 2.0, 1.0) : projectionMatrix * v;
      }`,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor;
      varying float vA;
      void main() {
        gl_FragColor = vec4(uColor, vA);
        #include <colorspace_fragment>
      }`,
  }));

  const r = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
  const rg = new THREE.InstancedBufferGeometry();
  rg.index = r.index;
  Object.assign(rg.attributes, r.attributes);
  rg.instanceCount = RINGS;
  rg.setAttribute('seed', new THREE.InstancedBufferAttribute(rand(RINGS * 3), 3));
  const rings = new THREE.Mesh(rg, new THREE.ShaderMaterial({
    ...glow, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -16,
    vertexShader: /* glsl */ `
      attribute vec3 seed;
      uniform float uTime, uAmount, uHeavy;
      uniform vec3 uFocus;
      varying vec2 vUv;
      varying float vA;
      void main() {
        float t = uTime * 2.6 + seed.z * 40.0;
        float k = fract(t);
        vec2 at = fract(seed.xy + floor(t) * vec2(0.618, 0.382)) * ${PATCH.toFixed(1)};
        at = mod(at - uFocus.xz, ${PATCH.toFixed(1)}) - ${(PATCH / 2).toFixed(1)} + uFocus.xz;
        vUv = uv * 2.0 - 1.0;
        float size = mix(0.045, 0.13, uHeavy) * (0.4 + k);
        vA = step(seed.x, uAmount) * (1.0 - k) * mix(0.05, 0.25, uHeavy);
        vec3 p = vec3(at.x + position.x * size, 0.023, at.y + position.z * size);
        gl_Position = vA < 0.01 ? vec4(2.0, 2.0, 2.0, 1.0) : projectionMatrix * viewMatrix * vec4(p, 1.0);
      }`,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor;
      varying vec2 vUv;
      varying float vA;
      void main() {
        float d = length(vUv);
        gl_FragColor = vec4(uColor, vA * smoothstep(0.62, 0.8, d) * (1.0 - smoothstep(0.86, 1.0, d)));
        #include <colorspace_fragment>
      }`,
  }));
  const group = new THREE.Group();
  for (const m of [drops, rings]) {
    m.frustumCulled = false;
    m.renderOrder = 20;
    group.add(m);
  }
  group.visible = false;
  scene.add(group);

  return {
    /** mm: lượng mưa mỗi giờ; light: màu hạt mưa theo độ sáng của trời. */
    set(mm, light) {
      group.visible = mm >= 0.05;
      uniforms.uAmount.value = Math.min(1, 0.06 + Math.sqrt(mm) * 0.33);
      uniforms.uHeavy.value = Math.min(1, mm / 4);
      uniforms.uColor.value.copy(light);
      rings.visible = mm > 0.3;
    },
    update(dt, focus) {
      uniforms.uTime.value = (uniforms.uTime.value + dt) % 1000;
      uniforms.uFocus.value.set(focus.x, 0, focus.z);
    },
  };
}
