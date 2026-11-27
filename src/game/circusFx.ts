// @ts-nocheck -- particle buffers
import * as THREE from "three";

// Extra atmosphere for the fairground: warm glow halos around the bulbs, drifting confetti left from the last show,
// moths circling the lamps and a thin layer of rain-mist. Everything is a handful of Points draw calls.

function glowTexture() {
  const c = document.createElement("canvas"); c.width = c.height = 64;
  const g = c.getContext("2d")!, gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  gr.addColorStop(0, "rgba(255,255,255,1)"); gr.addColorStop(0.25, "rgba(255,255,255,0.35)"); gr.addColorStop(1, "rgba(255,255,255,0)");
  g.fillStyle = gr; g.fillRect(0, 0, 64, 64);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}

export function createCircusFx(scene: THREE.Scene, bulbs: THREE.Vector3[], opts: { lite: boolean }) {
  const glowTex = glowTexture();
  // ---- bulb halos (additive, fog-aware, depth-tested so walls hide them)
  const sub = bulbs.filter((_, i) => i % (opts.lite ? 4 : 2) === 0);
  const hg = new THREE.BufferGeometry().setFromPoints(sub);
  const halos = new THREE.Points(hg, new THREE.PointsMaterial({ map: glowTex, size: 1.5, color: "#ffb865", transparent: true, opacity: 0.38, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false }));
  halos.frustumCulled = false; scene.add(halos);

  // ---- confetti + dust around the player
  const N = opts.lite ? 90 : 220, base = new Float32Array(N * 5);
  const cols = ["#e0222c", "#f0c84a", "#2a62c8", "#f4ead0", "#2f9a4a", "#d04aa0"];
  const colAttr = new Float32Array(N * 3), tmp = new THREE.Color();
  for (let i = 0; i < N; i++) {
    base.set([Math.random() * 30, Math.random() * 7, Math.random() * 30, Math.random() * 6.28, 0.25 + Math.random() * 0.5], i * 5);
    tmp.set(cols[i % cols.length]).multiplyScalar(0.9); colAttr.set([tmp.r, tmp.g, tmp.b], i * 3);
  }
  const cg = new THREE.BufferGeometry(); cg.setAttribute("position", new THREE.BufferAttribute(new Float32Array(N * 3), 3)); cg.setAttribute("color", new THREE.BufferAttribute(colAttr, 3));
  const confetti = new THREE.Points(cg, new THREE.PointsMaterial({ size: 0.07, vertexColors: true, transparent: true, opacity: 0.85, depthWrite: false }));
  confetti.frustumCulled = false; scene.add(confetti);

  // ---- moths / fireflies near warm light
  const M = 40, mg = new THREE.BufferGeometry(); mg.setAttribute("position", new THREE.BufferAttribute(new Float32Array(M * 3), 3));
  const moths = new THREE.Points(mg, new THREE.PointsMaterial({ map: glowTex, size: 0.16, color: "#ffe9a8", transparent: true, opacity: 0.8, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false }));
  moths.frustumCulled = false; scene.add(moths);
  const mothHome = Array.from({ length: M }, (_, i) => sub[(i * 13) % Math.max(1, sub.length)]?.clone() ?? new THREE.Vector3());
  const ph = Array.from({ length: M }, () => Math.random() * 6.28);

  return {
    update(t: number, dt: number, p: THREE.Vector3) {
      halos.material.opacity = 0.34 + Math.sin(t * 9) * 0.015 + (Math.random() < 0.03 ? -0.12 : 0);
      const pos = cg.attributes.position;
      for (let i = 0; i < N; i++) {
        const o = i * 5, sp = base[o + 4];
        base[o + 1] -= dt * sp * 0.5; if (base[o + 1] < 0) base[o + 1] += 7;
        const x = ((base[o] + Math.sin(t * 0.5 + base[o + 3]) * 0.9 + t * 0.12 - p.x + 15) % 30 + 30) % 30 - 15 + p.x;
        const z = ((base[o + 2] + Math.cos(t * 0.4 + base[o + 3]) * 0.9 - p.z + 15) % 30 + 30) % 30 - 15 + p.z;
        pos.setXYZ(i, x, base[o + 1], z);
      }
      pos.needsUpdate = true;
      const mp = mg.attributes.position;
      for (let i = 0; i < M; i++) {
        const h = mothHome[i], a = t * (0.8 + (i % 5) * 0.25) + ph[i];
        mp.setXYZ(i, h.x + Math.cos(a) * 0.6 + Math.sin(a * 2.3) * 0.2, h.y - 0.3 + Math.sin(a * 1.7) * 0.4, h.z + Math.sin(a) * 0.6);
      }
      mp.needsUpdate = true;
      (moths.material as THREE.PointsMaterial).opacity = 0.55 + Math.sin(t * 20) * 0.1;
    },
  };
}
