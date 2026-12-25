import * as THREE from 'three';

// Bụi chân, pháo giấy và vệt gió khi tăng tốc.

export function createEffects(scene, camera) {
  // --- bụi ---
  const N = 80;
  const dust = Array.from({ length: N }, () => ({ life: 0 }));
  const dPos = new Float32Array(N * 3).fill(-99);
  const dGeo = new THREE.BufferGeometry();
  dGeo.setAttribute('position', new THREE.BufferAttribute(dPos, 3));
  const dot = document.createElement('canvas');
  dot.width = dot.height = 32;
  const dc = dot.getContext('2d');
  const grad = dc.createRadialGradient(16, 16, 0, 16, 16, 16);
  grad.addColorStop(0, 'rgba(255,255,255,.9)');
  grad.addColorStop(1, 'rgba(255,255,255,0)');
  dc.fillStyle = grad;
  dc.fillRect(0, 0, 32, 32);
  const dMesh = new THREE.Points(dGeo, new THREE.PointsMaterial({ color: '#e3a58c', map: new THREE.CanvasTexture(dot), size: 0.13, transparent: true, opacity: 0.55, depthWrite: false }));
  dMesh.frustumCulled = false;
  scene.add(dMesh);
  let di = 0;

  // --- pháo giấy ---
  const C = 420;
  const colors = ['#d9f53b', '#ffffff', '#ff6a4a', '#57b8ff', '#ffd23f'].map((c) => new THREE.Color(c));
  const conf = new THREE.InstancedMesh(
    new THREE.PlaneGeometry(0.11, 0.17),
    new THREE.MeshLambertMaterial({ side: THREE.DoubleSide }),
    C,
  );
  const bits = [];
  for (let i = 0; i < C; i++) {
    conf.setColorAt(i, colors[i % colors.length]);
    bits.push({ p: new THREE.Vector3(), v: new THREE.Vector3(), r: Math.random() * 6, w: 4 + Math.random() * 8 });
  }
  conf.visible = false;
  conf.frustumCulled = false;
  scene.add(conf);
  let confT = 0;
  const o = new THREE.Object3D();

  // --- vệt gió, gắn theo camera ---
  const W = 46;
  const wPos = new Float32Array(W * 6);
  const wind = Array.from({ length: W }, () => {
    const a = Math.random() * Math.PI * 2;
    const r = 1.6 + Math.random() * 2.6;
    return { x: Math.cos(a) * r * 1.5, y: Math.sin(a) * r, z: -Math.random() * 26 };
  });
  const wGeo = new THREE.BufferGeometry();
  wGeo.setAttribute('position', new THREE.BufferAttribute(wPos, 3));
  const wMat = new THREE.LineBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0, depthWrite: false, fog: false });
  const wMesh = new THREE.LineSegments(wGeo, wMat);
  wMesh.frustumCulled = false;
  camera.add(wMesh);

  return {
    puff(x, z, n = 2, color = null) {
      if (color) dMesh.material.color.set(color);
      for (let i = 0; i < n; i++) {
        const d = dust[di];
        d.life = 0.45;
        d.vx = (Math.random() - 0.5) * 0.9;
        d.vy = 0.5 + Math.random() * 0.8;
        d.vz = (Math.random() - 0.5) * 0.9;
        dPos.set([x + (Math.random() - 0.5) * 0.15, 0.05, z + (Math.random() - 0.5) * 0.15], di * 3);
        di = (di + 1) % N;
      }
    },
    confetti(x, y, z) {
      confT = 7;
      conf.visible = true;
      for (const b of bits) {
        b.p.set(x + (Math.random() - 0.5) * 3, y + Math.random(), z + (Math.random() - 0.5) * 11);
        b.v.set((Math.random() - 0.35) * 8, 1 + Math.random() * 6, (Math.random() - 0.5) * 6);
      }
    },
    clear() {
      confT = 0;
      conf.visible = false;
    },
    update(dt, rush, speed) {
      dust.forEach((d, i) => {
        if (d.life <= 0) return;
        d.life -= dt;
        const k = i * 3;
        if (d.life <= 0) dPos[k + 1] = -99;
        else {
          dPos[k] += d.vx * dt;
          dPos[k + 1] += d.vy * dt;
          dPos[k + 2] += d.vz * dt;
          d.vy -= 2.2 * dt;
        }
      });
      dGeo.attributes.position.needsUpdate = true;

      if (confT > 0) {
        confT -= dt;
        if (confT <= 0) conf.visible = false;
        bits.forEach((b, i) => {
          b.v.multiplyScalar(Math.exp(-dt * 1.3));
          b.v.y -= 3.2 * dt;
          b.p.addScaledVector(b.v, dt);
          if (b.p.y < 0.02) { b.p.y = 0.02; b.v.set(0, 0, 0); } else b.r += b.w * dt;
          o.position.copy(b.p);
          o.rotation.set(b.p.y <= 0.02 ? Math.PI / 2 : b.r, b.r * 0.7, 0);
          o.updateMatrix();
          conf.setMatrixAt(i, o.matrix);
        });
        conf.instanceMatrix.needsUpdate = true;
      }

      wMat.opacity += (rush * 0.32 - wMat.opacity) * Math.min(1, dt * 6);
      wMesh.visible = wMat.opacity > 0.01;
      if (wMesh.visible) {
        wind.forEach((w, i) => {
          w.z += (speed * 2 + 8) * dt;
          if (w.z > 0) w.z -= 26;
          wPos.set([w.x, w.y, w.z, w.x, w.y, w.z - 1.1 - rush], i * 6);
        });
        wGeo.attributes.position.needsUpdate = true;
      }
    },
  };
}
