// @ts-nocheck -- scenery builder, indexing checked at runtime
import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { brickTexture, stripeTexture, signTexture, fogTexture } from "./textures";

// The abandoned fairground shown behind Barney in the main menu:
// wet paving path → iron gate with a dying sign → big top, ferris wheel, carousel, lamps, dead trees, mist.

const V3 = THREE.Vector3;
const rnd = (a: number, b: number) => a + Math.random() * (b - a);

function canvas(w: number, h = w) {
  const c = document.createElement("canvas");
  c.width = w; c.height = h;
  return [c, c.getContext("2d")!] as const;
}
function blob(g: CanvasRenderingContext2D, s: number, n: number, color: string, maxR: number) {
  for (let i = 0; i < n; i++) {
    const x = rnd(0, s), y = rnd(0, s), r = rnd(maxR * 0.2, maxR);
    const gr = g.createRadialGradient(x, y, 0, x, y, r);
    gr.addColorStop(0, color); gr.addColorStop(1, "rgba(0,0,0,0)");
    g.fillStyle = gr; g.fillRect(x - r, y - r, r * 2, r * 2);
  }
}
function tex(c: HTMLCanvasElement, rx = 1, ry = 1, srgb = true) {
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(rx, ry);
  t.anisotropy = 4;
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function paverTexture() {
  const s = 512, [c, g] = canvas(s);
  g.fillStyle = "#15171a"; g.fillRect(0, 0, s, s);
  const n = 4, w = s / n;
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const v = rnd(0.7, 1.25), off = y % 2 ? w / 2 : 0;
    for (const dx of [0, -s]) {
      g.fillStyle = `rgb(${66 * v | 0},${68 * v | 0},${70 * v | 0})`;
      g.fillRect(x * w + off + dx + 3, y * w + 3, w - 6, w - 6);
    }
  }
  for (let i = 0; i < 24000; i++) { const v = rnd(0, 90) | 0; g.fillStyle = `rgba(${v},${v},${v},${rnd(0, 0.35)})`; g.fillRect(rnd(0, s), rnd(0, s), rnd(1, 3), rnd(1, 3)); }
  blob(g, s, 26, "rgba(8,10,12,0.5)", 90);
  blob(g, s, 16, "rgba(50,70,30,0.35)", 40); // moss
  g.strokeStyle = "rgba(6,6,6,0.8)";
  for (let i = 0; i < 12; i++) {
    let x = rnd(0, s), y = rnd(0, s); g.lineWidth = rnd(1, 2.4); g.beginPath(); g.moveTo(x, y);
    for (let k = 0; k < 9; k++) { x += rnd(-22, 22); y += rnd(-22, 22); g.lineTo(x, y); }
    g.stroke();
  }
  for (let i = 0; i < 90; i++) { // leaf litter / trash
    g.fillStyle = `rgba(${rnd(60, 110)},${rnd(40, 60)},20,${rnd(0.3, 0.8)})`;
    g.save(); g.translate(rnd(0, s), rnd(0, s)); g.rotate(rnd(0, 6)); g.fillRect(0, 0, rnd(3, 9), rnd(2, 5)); g.restore();
  }
  return tex(c, 3, 18);
}
function groundTexture() {
  const s = 512, [c, g] = canvas(s);
  g.fillStyle = "#0e130d"; g.fillRect(0, 0, s, s);
  blob(g, s, 90, "rgba(34,44,22,0.5)", 70);
  blob(g, s, 60, "rgba(8,6,4,0.6)", 60);
  for (let i = 0; i < 9000; i++) {
    const x = rnd(0, s), y = rnd(0, s), v = rnd(0.5, 1.4);
    g.strokeStyle = `rgba(${48 * v | 0},${60 * v | 0},${28 * v | 0},0.6)`;
    g.beginPath(); g.moveTo(x, y); g.lineTo(x + rnd(-3, 3), y - rnd(3, 9)); g.stroke();
  }
  return tex(c, 26, 26);
}
function glowTexture(color = "255,190,110") {
  const [c, g] = canvas(128);
  const gr = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  gr.addColorStop(0, `rgba(${color},1)`); gr.addColorStop(0.25, `rgba(${color},0.35)`); gr.addColorStop(1, `rgba(${color},0)`);
  g.fillStyle = gr; g.fillRect(0, 0, 128, 128);
  return tex(c, 1, 1);
}

// ---- tiny geometry merger so each prop is one draw call
class Merge {
  geos: THREE.BufferGeometry[] = [];
  private m = new THREE.Matrix4();
  add(geo: THREE.BufferGeometry, p: number[] = [0, 0, 0], r: number[] = [0, 0, 0], s: number[] = [1, 1, 1]) {
    this.m.compose(new V3(...p), new THREE.Quaternion().setFromEuler(new THREE.Euler(...r)), new V3(...s));
    const g = geo.clone();
    g.applyMatrix4(this.m);
    for (const k of Object.keys(g.attributes)) if (k !== "position" && k !== "normal" && k !== "uv") g.deleteAttribute(k);
    this.geos.push(g);
  }
  /** cylinder between two points */
  rod(a: number[], b: number[], r: number, seg = 5) {
    const A = new V3(...a), B = new V3(...b), len = A.distanceTo(B);
    const g = new THREE.CylinderGeometry(r, r, len, seg);
    const q = new THREE.Quaternion().setFromUnitVectors(new V3(0, 1, 0), B.clone().sub(A).normalize());
    const mid = A.clone().add(B).multiplyScalar(0.5);
    this.m.compose(mid, q, new V3(1, 1, 1));
    const gg = g.clone(); gg.applyMatrix4(this.m);
    for (const k of Object.keys(gg.attributes)) if (k !== "position" && k !== "normal" && k !== "uv") gg.deleteAttribute(k);
    this.geos.push(gg);
  }
  build(mat: THREE.Material) {
    const mesh = new THREE.Mesh(mergeGeometries(this.geos, false), mat);
    mesh.frustumCulled = false;
    return mesh;
  }
}

function deadTree(mat: THREE.Material, seed: number) {
  const m = new Merge();
  const rec = (p: V3, d: V3, len: number, rad: number, depth: number) => {
    const e = p.clone().addScaledVector(d, len);
    m.rod([p.x, p.y, p.z], [e.x, e.y, e.z], rad, 5);
    if (depth <= 0) return;
    const n = depth > 2 ? 2 : 2 + (Math.random() < 0.5 ? 1 : 0);
    for (let i = 0; i < n; i++) {
      const nd = d.clone().add(new V3(rnd(-0.9, 0.9), rnd(0.1, 0.7), rnd(-0.9, 0.9))).normalize();
      rec(e, nd, len * rnd(0.62, 0.8), rad * 0.62, depth - 1);
    }
  };
  rec(new V3(0, 0, 0), new V3(rnd(-0.1, 0.1), 1, rnd(-0.1, 0.1)), rnd(3.5, 5), 0.28, 4);
  void seed;
  return m.build(mat);
}

// ------------------------------------------------------------------ wheel
function buildWheel(steel: THREE.Material) {
  const R = 14, H = R + 2.5;
  const root = new THREE.Group();
  root.position.y = H;
  const rotor = new THREE.Group();
  root.add(rotor);
  const m = new Merge();
  for (const z of [-1, 1]) {
    m.add(new THREE.TorusGeometry(R, 0.22, 6, 64), [0, 0, z * 0.9]);
    m.add(new THREE.TorusGeometry(R * 0.55, 0.12, 5, 40), [0, 0, z * 0.9]);
  }
  const N = 16;
  for (let i = 0; i < N; i++) {
    const a = (i / N) * Math.PI * 2, cx = Math.cos(a), cy = Math.sin(a);
    for (const z of [-1, 1]) m.rod([0, 0, z * 0.9], [cx * R, cy * R, z * 0.9], 0.07);
    m.rod([cx * R, cy * R, -0.9], [cx * R, cy * R, 0.9], 0.08);
  }
  m.add(new THREE.CylinderGeometry(1.1, 1.1, 2.6, 12), [0, 0, 0], [Math.PI / 2, 0, 0]);
  rotor.add(m.build(steel));
  const gondolas: THREE.Group[] = [];
  const cols = ["#6a2220", "#1f4452", "#7a6a24", "#30343a", "#5a2a50", "#2a5a38"];
  const cab = new Merge();
  cab.add(new THREE.BoxGeometry(1.7, 1.1, 1.5), [0, -1.35, 0]);
  cab.add(new THREE.ConeGeometry(1.25, 0.6, 4), [0, -0.5, 0], [0, Math.PI / 4, 0], [1, 1, 0.9]);
  cab.rod([-0.8, -0.1, 0], [0, 0.4, 0], 0.04);
  cab.rod([0.8, -0.1, 0], [0, 0.4, 0], 0.04);
  const cabGeo = mergeGeometries(cab.geos, false);
  for (let i = 0; i < N; i++) {
    const a = (i / N) * Math.PI * 2;
    const g = new THREE.Group();
    g.position.set(Math.cos(a) * R, Math.sin(a) * R, 0);
    const mat = new THREE.MeshStandardMaterial({ color: cols[i % cols.length], roughness: 0.8, metalness: 0.2, emissive: cols[i % cols.length], emissiveIntensity: 0.12 });
    const mesh = new THREE.Mesh(cabGeo, mat);
    mesh.frustumCulled = false;
    g.add(mesh);
    g.userData.lean = i === 5 ? 0.35 : 0; // one rotted gondola hangs crooked
    rotor.add(g);
    gondolas.push(g);
  }
  // A-frame supports
  const f = new Merge();
  for (const z of [-1, 1]) for (const sx of [-1, 1]) {
    f.rod([0, 0, z * 1.5], [sx * 7.5, -H, z * 3.2], 0.32, 6);
  }
  f.rod([0, 0, -1.5], [0, 0, 1.5], 0.4, 6);
  f.rod([-4.2, -H * 0.55, -2.4], [4.2, -H * 0.55, -2.4], 0.12);
  f.rod([-4.2, -H * 0.55, 2.4], [4.2, -H * 0.55, 2.4], 0.12);
  f.add(new THREE.BoxGeometry(18, 0.4, 7.6), [0, -H, 0]);
  root.add(f.build(steel));
  // bulbs
  const NB = 64;
  const bulbs = new THREE.InstancedMesh(new THREE.SphereGeometry(0.2, 6, 5), new THREE.MeshBasicMaterial({ toneMapped: false }), NB);
  const d = new THREE.Object3D();
  for (let i = 0; i < NB; i++) {
    const a = (i / NB) * Math.PI * 2;
    d.position.set(Math.cos(a) * (R + 0.4), Math.sin(a) * (R + 0.4), 1.05);
    d.updateMatrix();
    bulbs.setMatrixAt(i, d.matrix);
    bulbs.setColorAt(i, new THREE.Color("#000"));
  }
  bulbs.frustumCulled = false;
  rotor.add(bulbs);
  const alive = Array.from({ length: NB }, () => Math.random() < 0.34);
  const col = new THREE.Color();
  return {
    group: root,
    update(t: number) {
      rotor.rotation.z = -t * 0.035;
      for (const g of gondolas) g.rotation.z = rotor.rotation.z * -1 + g.userData.lean + Math.sin(t * 0.8 + g.position.x) * 0.02;
      for (let i = 0; i < NB; i++) {
        let v = 0;
        if (alive[i]) v = 0.35 + 0.65 * Math.max(0, Math.sin(t * 2.2 - i * 0.5));
        if (Math.random() < 0.004) alive[i] = !alive[i] && Math.random() < 0.7;
        col.set(i % 3 === 0 ? "#ff5a3a" : "#ffc766").multiplyScalar(v * 2.2);
        bulbs.setColorAt(i, col);
      }
      bulbs.instanceColor.needsUpdate = true;
    },
  };
}

// ------------------------------------------------------------------ gate
function buildGate(iron: THREE.Material) {
  const root = new THREE.Group();
  const brickT = brickTexture(); brickT.repeat.set(2, 5);
  const brick = new THREE.MeshStandardMaterial({ map: brickT, roughness: 0.95, color: "#b9b2ac", emissive: "#2a1a14", emissiveIntensity: 0.18 });
  const W = 6.2, PH = 7.4;
  for (const s of [-1, 1]) {
    const p = new THREE.Mesh(new THREE.BoxGeometry(1.7, PH, 1.7), brick);
    p.position.set(s * W, PH / 2, 0); root.add(p);
    const cap = new THREE.Mesh(new THREE.BoxGeometry(2.1, 0.45, 2.1), brick);
    cap.position.set(s * W, PH + 0.2, 0); root.add(cap);
    const ball = new THREE.Mesh(new THREE.SphereGeometry(0.55, 10, 8), brick);
    ball.position.set(s * W, PH + 0.9, 0); root.add(ball);
  }
  // arch + bars + wings in one iron mesh
  const m = new Merge();
  m.add(new THREE.TorusGeometry(W, 0.16, 6, 28, Math.PI), [0, PH - 0.9, 0], [0, 0, 0], [1, 0.36, 1]);
  m.add(new THREE.TorusGeometry(W - 0.5, 0.08, 5, 28, Math.PI), [0, PH - 0.9, 0], [0, 0, 0], [1, 0.3, 1]);
  m.rod([-W, PH - 0.9, 0], [W, PH - 0.9, 0], 0.1);
  for (let i = -5; i <= 5; i++) m.rod([i * 1.0, PH - 0.9, 0], [i * 1.0, PH - 0.9 + 1.7 * Math.sqrt(Math.max(0, 1 - (i / W) ** 2)) * 0.9, 0], 0.045);
  // gate leaves: left half-open, right sagging off its hinge
  const leaf = (x0: number, dir: number, ang: number, rot: number) => {
    const g = new Merge();
    const w = W - 0.85;
    for (let i = 0; i <= 14; i++) {
      const x = (i / 14) * w;
      g.rod([x, 0.3, 0], [x, PH - 1.5, 0], 0.05);
      g.add(new THREE.ConeGeometry(0.09, 0.3, 4), [x, PH - 1.4, 0]);
    }
    g.rod([0, 0.5, 0], [w, 0.5, 0], 0.07); g.rod([0, PH - 1.8, 0], [w, PH - 1.8, 0], 0.07); g.rod([0, 3.2, 0], [w, 3.2, 0], 0.06);
    g.add(new THREE.TorusGeometry(0.9, 0.05, 5, 16), [w * 0.5, 4.8, 0]);
    const mesh = g.build(iron);
    const piv = new THREE.Group();
    piv.position.set(x0, 0, 0); piv.rotation.y = ang; piv.rotation.z = rot;
    mesh.scale.x = dir;
    piv.add(mesh); root.add(piv);
  };
  leaf(-W + 0.85, 1, -0.95, 0);
  leaf(W - 0.85, -1, 0.35, -0.1);
  // fence wings
  for (const s of [-1, 1]) {
    const x0 = s * (W + 1), L = 20;
    m.rod([x0, 3.4, 0], [x0 + s * L, 3.4, 0], 0.07); m.rod([x0, 0.5, 0], [x0 + s * L, 0.5, 0], 0.07);
    for (let i = 0; i < L / 0.42; i++) {
      if (Math.random() < 0.09) continue; // missing bars
      const x = x0 + s * i * 0.42, lean = Math.random() < 0.08 ? rnd(-0.5, 0.5) : 0;
      m.rod([x, 0, 0], [x + lean, 3.7 + rnd(-0.1, 0.2), 0], 0.04);
      m.add(new THREE.ConeGeometry(0.07, 0.24, 4), [x + lean, 3.8, 0]);
    }
    for (let i = 0; i < 4; i++) m.add(new THREE.BoxGeometry(0.28, 4.1, 0.28), [x0 + s * (i * 5.5), 2.0, 0]);
  }
  root.add(m.build(iron));
  // sign: dark plate + glowing lettering
  const plate = new THREE.Mesh(new THREE.BoxGeometry(9.2, 2.5, 0.25), iron);
  plate.position.set(0, PH - 0.1 + 1.0, -0.05); root.add(plate);
  const signMat = new THREE.MeshBasicMaterial({ map: signTexture("HAPPY HILLS", "#ff4a3a"), toneMapped: false });
  const sign = new THREE.Mesh(new THREE.PlaneGeometry(8.7, 2.18), signMat);
  sign.position.set(0, PH - 0.1 + 1.0, 0.1); root.add(sign);
  // bulbs along the arch
  const nb = 26;
  const bulbs = new THREE.InstancedMesh(new THREE.SphereGeometry(0.1, 6, 5), new THREE.MeshBasicMaterial({ toneMapped: false }), nb);
  const d = new THREE.Object3D();
  for (let i = 0; i < nb; i++) {
    const a = (i / (nb - 1)) * Math.PI;
    d.position.set(Math.cos(a) * (W + 0.05), PH - 0.9 + Math.sin(a) * W * 0.36 + 0.02, 0.2);
    d.updateMatrix(); bulbs.setMatrixAt(i, d.matrix); bulbs.setColorAt(i, new THREE.Color("#000"));
  }
  bulbs.frustumCulled = false;
  root.add(bulbs);
  const col = new THREE.Color();
  let sgn = 1, st = 0;
  return {
    group: root,
    update(t: number) {
      st -= 0.016;
      if (st < 0) { sgn = Math.random() < 0.5 ? 0.12 : 1; st = sgn < 1 ? rnd(0.04, 0.2) : rnd(0.6, 3.5); }
      const v = sgn * (0.75 + 0.25 * Math.sin(t * 40));
      signMat.color.setRGB(v, v * 0.9, v * 0.9);
      for (let i = 0; i < nb; i++) {
        const lit = (i * 7 + Math.floor(t * 1.5)) % 5 === 0 && Math.sin(t * 0.7 + i) > -0.3;
        col.set("#ffc766").multiplyScalar(lit ? 2 * (0.6 + 0.4 * Math.sin(t * 9 + i)) : 0);
        bulbs.setColorAt(i, col);
      }
      bulbs.instanceColor.needsUpdate = true;
    },
  };
}

// ------------------------------------------------------------------ big top
function buildBigTop() {
  const root = new THREE.Group();
  const st = stripeTexture(); st.repeat.set(5, 1);
  const wall = new THREE.MeshStandardMaterial({ map: st, roughness: 1, side: THREE.DoubleSide, emissive: "#3a1a14", emissiveIntensity: 0.25 });
  const st2 = stripeTexture(); st2.repeat.set(8, 1);
  const roofM = new THREE.MeshStandardMaterial({ map: st2, roughness: 1, side: THREE.DoubleSide, emissive: "#3a1a14", emissiveIntensity: 0.25 });
  const w = new THREE.Mesh(new THREE.CylinderGeometry(9, 9.2, 4.6, 28, 1, true), wall); w.position.y = 2.3; root.add(w);
  const r = new THREE.Mesh(new THREE.ConeGeometry(9.6, 7, 28, 1, true), roofM); r.position.y = 4.6 + 3.5; root.add(r);
  const dark = new THREE.MeshStandardMaterial({ color: "#14100e", roughness: 0.8 });
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.14, 4, 6), dark); pole.position.y = 11.6 + 1.6; root.add(pole);
  const flag = new THREE.Mesh(new THREE.PlaneGeometry(2.2, 1.1, 8, 1), new THREE.MeshStandardMaterial({ color: "#8a1c1c", side: THREE.DoubleSide, roughness: 1, emissive: "#300808", emissiveIntensity: 0.6 }));
  flag.position.set(1.1, 14.3, 0); root.add(flag);
  // entrance glow
  const door = new THREE.Mesh(new THREE.PlaneGeometry(3.2, 3.8), new THREE.MeshBasicMaterial({ map: glowTexture("255,170,90"), transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false }));
  door.position.set(0, 1.9, 9.05); root.add(door);
  const slit = new THREE.Mesh(new THREE.PlaneGeometry(1.4, 3.2), new THREE.MeshBasicMaterial({ color: "#ffb870", toneMapped: false }));
  slit.position.set(0, 1.7, 9.02); root.add(slit);
  const fp = flag.geometry.attributes.position;
  const base = Float32Array.from(fp.array);
  return {
    group: root,
    update(t: number) {
      for (let i = 0; i < fp.count; i++) fp.setZ(i, Math.sin(t * 4 + base[i * 3] * 3) * 0.12 * (base[i * 3] + 1.1) / 2.2);
      fp.needsUpdate = true;
      slit.material.color.setScalar(0.7 + 0.3 * Math.sin(t * 13) * Math.sin(t * 4.1));
    },
  };
}

// ------------------------------------------------------------------ carousel
function buildCarousel(iron: THREE.Material) {
  const root = new THREE.Group();
  const rotor = new THREE.Group();
  root.add(rotor);
  const m = new Merge();
  m.add(new THREE.CylinderGeometry(4.2, 4.4, 0.4, 24), [0, 0.5, 0]);
  m.rod([0, 0.5, 0], [0, 5.2, 0], 0.25);
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2, x = Math.cos(a) * 3.2, z = Math.sin(a) * 3.2;
    m.rod([x, 0.6, z], [x, 4.8, z], 0.05);
  }
  m.add(new THREE.CylinderGeometry(4.6, 4.6, 0.3, 24), [0, 4.9, 0]);
  rotor.add(m.build(iron));
  const st = stripeTexture(); st.repeat.set(4, 1);
  const roof = new THREE.Mesh(new THREE.ConeGeometry(5.2, 2.2, 16, 1, true), new THREE.MeshStandardMaterial({ map: st, roughness: 1, side: THREE.DoubleSide, emissive: "#3a1a14", emissiveIntensity: 0.25 }));
  roof.position.y = 6.2; rotor.add(roof);
  const horseM = new THREE.MeshStandardMaterial({ color: "#8a8478", roughness: 0.8, emissive: "#2a2824", emissiveIntensity: 0.25 });
  const hg = new Merge();
  hg.add(new THREE.BoxGeometry(0.5, 0.55, 1.4), [0, 0, 0]);
  hg.add(new THREE.BoxGeometry(0.3, 0.8, 0.35), [0, 0.5, 0.65], [0.5, 0, 0]);
  hg.add(new THREE.BoxGeometry(0.28, 0.3, 0.6), [0, 0.8, 0.95], [0.3, 0, 0]);
  hg.add(new THREE.BoxGeometry(0.4, 0.9, 0.25), [0, -0.5, -0.4], [0.3, 0, 0]);
  const hgeo = mergeGeometries(hg.geos, false);
  const horses = [];
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    const h = new THREE.Mesh(hgeo, horseM);
    h.position.set(Math.cos(a) * 3.2, 2.2, Math.sin(a) * 3.2);
    h.rotation.y = -a;
    if (i === 3) h.rotation.z = 0.5;
    h.frustumCulled = false;
    rotor.add(h); horses.push(h);
  }
  const nb = 24;
  const bulbs = new THREE.InstancedMesh(new THREE.SphereGeometry(0.1, 6, 5), new THREE.MeshBasicMaterial({ toneMapped: false }), nb);
  const d = new THREE.Object3D();
  for (let i = 0; i < nb; i++) {
    const a = (i / nb) * Math.PI * 2;
    d.position.set(Math.cos(a) * 4.55, 4.7, Math.sin(a) * 4.55); d.updateMatrix(); bulbs.setMatrixAt(i, d.matrix); bulbs.setColorAt(i, new THREE.Color("#000"));
  }
  bulbs.frustumCulled = false;
  rotor.add(bulbs);
  const col = new THREE.Color();
  return {
    group: root,
    update(t: number) {
      rotor.rotation.y = t * 0.12;
      horses.forEach((h, i) => { if (i !== 3) h.position.y = 2.2 + Math.sin(t * 1.4 + i * 0.8) * 0.35; });
      for (let i = 0; i < nb; i++) {
        const lit = Math.sin(t * 1.3 - i * 0.7) > 0.88 && i % 2 === 0;
        col.set(i % 4 === 0 ? "#5ad8ff" : "#ffc766").multiplyScalar(lit ? 2 : 0);
        bulbs.setColorAt(i, col);
      }
      bulbs.instanceColor.needsUpdate = true;
    },
  };
}

// ------------------------------------------------------------------ lamp posts
const coneVert = /* glsl */ `varying float vY; varying vec3 vN; varying vec3 vV;
void main(){ vY = position.y; vN = normalize(normalMatrix * normal); vec4 mv = modelViewMatrix * vec4(position, 1.0); vV = normalize(-mv.xyz); gl_Position = projectionMatrix * mv; }`;
const coneFrag = /* glsl */ `uniform float uH; uniform float uK; uniform vec3 uColor; varying float vY; varying vec3 vN; varying vec3 vV;
void main(){ float f = pow(abs(dot(normalize(vN), normalize(vV))), 1.6); float h = clamp(1.0 + vY / uH, 0.0, 1.0); gl_FragColor = vec4(uColor, f * (0.15 + 0.85 * h) * 0.17 * uK); }`;

function buildLamp(iron: THREE.Material, lit: boolean) {
  const g = new THREE.Group();
  const m = new Merge();
  m.rod([0, 0, 0], [0, 5.4, 0], 0.09, 6);
  m.add(new THREE.CylinderGeometry(0.2, 0.28, 0.5, 6), [0, 0.25, 0]);
  m.rod([0, 5.4, 0], [0.6, 5.75, 0], 0.06);
  m.add(new THREE.ConeGeometry(0.55, 0.3, 8, 1, true), [0.9, 5.7, 0]);
  g.add(m.build(iron));
  const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.15, 8, 6), new THREE.MeshBasicMaterial({ color: lit ? "#ffd9a0" : "#1a1612", toneMapped: false }));
  bulb.position.set(0.9, 5.5, 0); g.add(bulb);
  let light = null, cone = null, halo = null;
  if (lit) {
    light = new THREE.PointLight("#ffb35a", 130, 22, 2);
    light.position.set(0.9, 5.3, 0); g.add(light);
    const H = 5.4;
    cone = new THREE.Mesh(new THREE.ConeGeometry(2.8, H, 28, 1, true), new THREE.ShaderMaterial({
      uniforms: { uH: { value: H }, uK: { value: 1 }, uColor: { value: new THREE.Color("#ffc47a") } },
      vertexShader: coneVert, fragmentShader: coneFrag, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: false,
    }));
    cone.geometry.translate(0, -H / 2, 0);
    cone.position.set(0.9, 5.4, 0); g.add(cone);
    halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTexture("255,190,110"), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, opacity: 0.8 }));
    halo.scale.setScalar(3.2); halo.position.set(0.9, 5.5, 0); g.add(halo);
  }
  let fl = 1, ft = 0;
  return {
    group: g, light,
    update(t: number, dt: number) {
      if (!lit) return;
      ft -= dt;
      if (ft < 0) { fl = Math.random() < 0.18 ? rnd(0.1, 0.5) : 1; ft = fl < 1 ? rnd(0.03, 0.12) : rnd(0.3, 2.5); }
      const k = fl * (0.94 + 0.06 * Math.sin(t * 31));
      light.intensity = 130 * k; cone.material.uniforms.uK.value = k; halo.material.opacity = 0.8 * k;
      bulb.material.color.setScalar(k).multiply(new THREE.Color("#ffd9a0"));
    },
  };
}

// ------------------------------------------------------------------ main builder
export function buildMenuWorld() {
  const group = new THREE.Group();
  const updaters: ((t: number, dt: number, flash: number) => void)[] = [];

  const iron = new THREE.MeshStandardMaterial({ color: "#1b2229", roughness: 0.55, metalness: 0.65, emissive: "#080c10", emissiveIntensity: 0.6 });

  // ground
  const grass = new THREE.Mesh(new THREE.CircleGeometry(110, 40), new THREE.MeshStandardMaterial({ map: groundTexture(), roughness: 0.95, color: "#e4ecfa" }));
  grass.rotation.x = -Math.PI / 2; group.add(grass);

  // paving path leading to the gate (slightly diagonal)
  const pathG = new THREE.Group();
  pathG.position.set(4.8, 0.012, -6);
  pathG.rotation.y = -0.095;
  const pave = new THREE.Mesh(new THREE.PlaneGeometry(6.4, 40), new THREE.MeshStandardMaterial({ map: paverTexture(), roughness: 0.6, metalness: 0.05, color: "#b4c0d6", envMapIntensity: 0.4 }));
  pave.rotation.x = -Math.PI / 2; pathG.add(pave);
  // puddles reflecting the stormy sky
  const puddleM = new THREE.MeshStandardMaterial({ color: "#8fb4d6", emissive: "#16283a", emissiveIntensity: 0.9, roughness: 0.05, metalness: 0.6, envMapIntensity: 3.2, transparent: true, opacity: 0.55, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 });
  for (const [x, z, s] of [[-1.2, 5, 1.6], [1.4, 2.2, 1.1], [-0.4, -2.5, 2.1], [1.6, -7, 1.4], [-1.5, -11, 1.8], [0.8, -16, 2], [-0.6, 9, 1.2], [1.1, 7.2, 0.8]]) {
    const p = new THREE.Mesh(new THREE.CircleGeometry(1, 20), puddleM);
    p.rotation.x = -Math.PI / 2; p.scale.set(s * 1.25, s * 0.8, 1); p.position.set(x, 0.012, z); pathG.add(p);
  }
  group.add(pathG);

  // dead grass blades
  const blade = new THREE.ConeGeometry(0.035, 0.7, 3); blade.translate(0, 0.35, 0);
  const NG = 3200;
  const grassI = new THREE.InstancedMesh(blade, new THREE.MeshStandardMaterial({ color: "#9aa8a0", roughness: 1, emissive: "#101418", emissiveIntensity: 0.4 }), NG);
  const d = new THREE.Object3D();
  let gi = 0;
  while (gi < NG) {
    const x = rnd(-34, 34), z = rnd(-30, 14);
    if (Math.abs(x - (4.8 - (z + 6) * 0.095)) < 3.6) continue;
    if (Math.hypot(x - 2.5, z) < 1.4) continue;
    d.position.set(x, 0, z); d.rotation.set(rnd(-0.3, 0.3), rnd(0, 6), rnd(-0.4, 0.4)); d.scale.set(1, rnd(0.5, 1.8), 1); d.updateMatrix();
    grassI.setMatrixAt(gi++, d.matrix);
  }
  grassI.frustumCulled = false;
  group.add(grassI);

  // gate (behind Barney), big top, wheel, carousel
  const gate = buildGate(iron); gate.group.position.set(6.8, 0, -24); gate.group.rotation.y = -0.05; group.add(gate.group); updaters.push(gate.update);
  const top = buildBigTop(); top.group.position.set(19, 0, -40); top.group.rotation.y = -0.35; group.add(top.group); updaters.push(top.update);
  const wheel = buildWheel(iron); wheel.group.position.set(-15, 0, -40); wheel.group.scale.setScalar(1.05); group.add(wheel.group); updaters.push(wheel.update);
  const car = buildCarousel(iron); car.group.position.set(-6, 0, -21); group.add(car.group); updaters.push(car.update);

  // lamps — one alive and flickering next to the bear
  const lampA = buildLamp(iron, false); lampA.group.position.set(-4.2, 0, -5); lampA.group.rotation.y = Math.PI; lampA.group.rotation.z = 0.04; group.add(lampA.group);
  const lampB = buildLamp(iron, true); lampB.group.position.set(7.4, 0, -4.5); lampB.group.rotation.y = Math.PI; group.add(lampB.group); updaters.push(lampB.update);
  const lampC = buildLamp(iron, false); lampC.group.position.set(-9, 0, -14); group.add(lampC.group);
  const lampD = buildLamp(iron, false); lampD.group.position.set(14.5, 0, -15); lampD.group.rotation.z = -0.05; group.add(lampD.group);

  // string of party bulbs between the lamps
  {
    const a = new V3(-4.2 - 0.9, 5.6, -5), b = new V3(7.4 - 0.9, 5.6, -4.5);
    const pts = [];
    for (let i = 0; i <= 20; i++) { const t = i / 20; pts.push(new V3().lerpVectors(a, b, t).setY(5.6 - Math.sin(t * Math.PI) * 1.3)); }
    const wireM = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 40, 0.012, 4), new THREE.MeshBasicMaterial({ color: "#050607" }));
    group.add(wireM);
    const n = 26;
    const bulbs = new THREE.InstancedMesh(new THREE.SphereGeometry(0.09, 6, 4), new THREE.MeshBasicMaterial({ toneMapped: false }), n);
    const palette = ["#ffcf6b", "#ff4a4a", "#5ad8ff"];
    for (let i = 0; i < n; i++) {
      const t = (i + 0.5) / n;
      d.position.lerpVectors(a, b, t); d.position.y = 5.6 - Math.sin(t * Math.PI) * 1.3 - 0.1; d.rotation.set(0, 0, 0); d.scale.setScalar(1); d.updateMatrix();
      bulbs.setMatrixAt(i, d.matrix); bulbs.setColorAt(i, new THREE.Color(palette[i % 3]).multiplyScalar(2));
    }
    group.add(bulbs);
    const c = new THREE.Color();
    updaters.push(() => {
      if (Math.random() < 0.15) {
        const i = Math.floor(Math.random() * n);
        bulbs.setColorAt(i, Math.random() < 0.3 ? c.set("#100c08") : c.set(palette[i % 3]).multiplyScalar(2));
        bulbs.instanceColor.needsUpdate = true;
      }
    });
  }

  // dead trees
  const bark = new THREE.MeshStandardMaterial({ color: "#0b0d0e", roughness: 1, emissive: "#05070a", emissiveIntensity: 0.5 });
  for (const [x, z, s] of [[-11, -9, 1.0], [13, -12, 1.2], [-20, -26, 1.5], [26, -22, 1.3], [-27, -14, 1.2], [10, -31, 1.4], [-3, -32, 1.2], [31, -34, 1.5]]) {
    const t = deadTree(bark); t.position.set(x, 0, z); t.scale.setScalar(s); t.rotation.y = rnd(0, 6); group.add(t);
  }

  // props: benches, bins, popcorn cart, ticket booth
  {
    const wood = new THREE.MeshStandardMaterial({ color: "#2a2018", roughness: 1, emissive: "#0c0804", emissiveIntensity: 0.5 });
    const bench = new Merge();
    bench.add(new THREE.BoxGeometry(2.2, 0.1, 0.5), [0, 0.55, 0]);
    bench.add(new THREE.BoxGeometry(2.2, 0.5, 0.08), [0, 0.95, -0.25], [-0.15, 0, 0]);
    bench.add(new THREE.BoxGeometry(0.08, 0.55, 0.5), [-1, 0.27, 0]); bench.add(new THREE.BoxGeometry(0.08, 0.55, 0.5), [1, 0.27, 0]);
    const bg = mergeGeometries(bench.geos, false);
    const b1 = new THREE.Mesh(bg, wood); b1.position.set(-2.6, 0, -2.2); b1.rotation.y = 0.5; group.add(b1);
    const b2 = new THREE.Mesh(bg, wood); b2.position.set(10.8, 0.5, -1.5); b2.rotation.set(0, -0.6, 1.2); group.add(b2); // tipped over
    const bin = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.28, 0.9, 10), iron); bin.position.set(8.9, 0.45, -3.4); group.add(bin);
    const bin2 = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.28, 0.9, 10), iron); bin2.position.set(-3.1, 0.2, -3.5); bin2.rotation.z = 1.4; group.add(bin2);

    // popcorn cart
    const cart = new THREE.Group(); cart.position.set(12.6, 0, -6.5); cart.rotation.y = -0.5;
    const cm = new Merge();
    cm.add(new THREE.BoxGeometry(1.5, 1.0, 1.0), [0, 1.0, 0]);
    cm.add(new THREE.BoxGeometry(1.4, 1.1, 0.9), [0, 2.0, 0]);
    cm.rod([-0.7, 2.6, -0.4], [-0.7, 3.4, -0.4], 0.04); cm.rod([0.7, 2.6, -0.4], [0.7, 3.4, -0.4], 0.04);
    cart.add(cm.build(new THREE.MeshStandardMaterial({ color: "#5a2420", roughness: 0.7, emissive: "#240808", emissiveIntensity: 0.4 })));
    const cst = stripeTexture(); cst.repeat.set(2, 1);
    const awn = new THREE.Mesh(new THREE.ConeGeometry(1.3, 0.6, 4, 1, true), new THREE.MeshStandardMaterial({ map: cst, side: THREE.DoubleSide, roughness: 1, emissive: "#3a1a14", emissiveIntensity: 0.25 }));
    awn.position.y = 3.6; awn.rotation.y = Math.PI / 4; cart.add(awn);
    for (const s of [-1, 1]) { const w = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.5, 0.12, 12), iron); w.rotation.x = Math.PI / 2; w.position.set(0, 0.5, s * 0.6); cart.add(w); }
    group.add(cart);
  }

  // red balloon bobbing above the lamp-lit path
  const balloon = new THREE.Group();
  {
    const bm = new THREE.MeshStandardMaterial({ color: "#b0141a", roughness: 0.25, metalness: 0.1, emissive: "#4a0306", emissiveIntensity: 0.7, envMapIntensity: 1.6 });
    const bl = new THREE.Mesh(new THREE.SphereGeometry(0.46, 18, 14), bm); bl.scale.set(1, 1.18, 1); balloon.add(bl);
    const knot = new THREE.Mesh(new THREE.ConeGeometry(0.07, 0.14, 6), bm); knot.position.y = -0.58; knot.rotation.x = Math.PI; balloon.add(knot);
    const pts = []; for (let i = 0; i <= 8; i++) pts.push(new V3(Math.sin(i * 1.1) * 0.12, -0.65 - i * 0.62, Math.cos(i * 0.9) * 0.1));
    balloon.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 24, 0.008, 3), new THREE.MeshBasicMaterial({ color: "#c9c2b0" })));
    balloon.position.set(5.6, 4.7, -1.2); group.add(balloon);
    updaters.push((t) => { balloon.position.y = 4.7 + Math.sin(t * 0.9) * 0.18; balloon.rotation.z = Math.sin(t * 0.7) * 0.07; balloon.rotation.x = Math.sin(t * 0.5) * 0.04; });
  }

  // eyes in the dark grass
  {
    const em = new THREE.MeshBasicMaterial({ color: "#d8ff5a", toneMapped: false });
    const eyes = new THREE.Group(); eyes.position.set(-6.5, 0.38, -2.2);
    for (const s of [-1, 1]) { const e = new THREE.Mesh(new THREE.SphereGeometry(0.035, 6, 5), em); e.scale.set(1.5, 0.8, 1); e.position.x = s * 0.1; eyes.add(e); }
    eyes.visible = false; group.add(eyes);
    let on = 0, nxt = 6;
    updaters.push((t, dt) => {
      nxt -= dt;
      if (nxt < 0) { on = rnd(1.2, 3); nxt = rnd(9, 18); eyes.position.x = rnd(-9, -5.5); eyes.position.z = rnd(-4, -1.5); }
      on -= dt; eyes.visible = on > 0 && !(on < 0.3 && Math.random() < 0.5) && Math.sin(t * 9) > -0.97;
    });
  }

  // drifting ground mist (layered, additive-ish, scrolls slowly)
  const mists = [];
  for (let i = 0; i < 4; i++) {
    const ft = fogTexture(); ft.repeat.set(3, 3);
    const m = new THREE.Mesh(new THREE.PlaneGeometry(80, 80), new THREE.MeshBasicMaterial({ map: ft, transparent: true, opacity: 0.42 - i * 0.07, depthWrite: false, color: "#b8c8e0" }));
    m.rotation.x = -Math.PI / 2; m.position.set(0, 0.1 + i * 0.32, -12); group.add(m); mists.push(ft);
  }
  updaters.push((t) => mists.forEach((ft, i) => ft.offset.set(t * 0.006 * (i + 1), t * 0.003 * (i % 2 ? 1 : -1))));

  // floating dust / ash lit by the lamp
  {
    const n = 220, pos = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) pos.set([rnd(-14, 16), rnd(0.3, 8), rnd(-10, 8)], i * 3);
    const geo = new THREE.BufferGeometry(); geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    const pts = new THREE.Points(geo, new THREE.PointsMaterial({ color: "#cfe0ff", size: 0.05, transparent: true, opacity: 0.55, depthWrite: false, sizeAttenuation: true }));
    pts.frustumCulled = false; group.add(pts);
    updaters.push((t, dt) => {
      for (let i = 0; i < n; i++) {
        pos[i * 3] += Math.sin(t * 0.5 + i) * dt * 0.25 + dt * 0.25;
        pos[i * 3 + 1] -= dt * (0.12 + (i % 5) * 0.03);
        if (pos[i * 3 + 1] < 0.1) pos[i * 3 + 1] = 8;
        if (pos[i * 3] > 16) pos[i * 3] = -14;
      }
      geo.attributes.position.needsUpdate = true;
    });
  }

  return {
    group,
    lamp: lampB.light,
    update(t: number, dt: number, flash: number) { for (const u of updaters) u(t, dt, flash); },
  };
}
