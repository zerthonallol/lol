import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { rustTexture } from "./textures";

// Barney — the rotting animatronic. Everything is procedural: displaced (lumpy) fur volumes,
// lathe-tapered limbs, a visible endoskeleton, jointed fingers, mechanical eye, wind-up key.
// Static meshes are merged per bone & material afterwards so the whole bear stays cheap to draw.

export interface Bear {
  root: THREE.Group;
  torso: THREE.Group;
  head: THREE.Group;
  jaw: THREE.Group;
  armL: THREE.Group;
  armR: THREE.Group;
  foreL: THREE.Group;
  foreR: THREE.Group;
  handL: THREE.Group;
  handR: THREE.Group;
  fingersL: THREE.Group[];
  fingersR: THREE.Group[];
  legL: THREE.Group;
  legR: THREE.Group;
  shinL: THREE.Group;
  shinR: THREE.Group;
  footL: THREE.Group;
  footR: THREE.Group;
  earL: THREE.Group;
  earR: THREE.Group;
  browL: THREE.Group;
  browR: THREE.Group;
  eyeGroupL: THREE.Group;
  eyeGroupR: THREE.Group;
  lensRing: THREE.Group;
  pupil: THREE.Mesh;
  core: THREE.Mesh;
  key: THREE.Group;
  hat: THREE.Group;
  wires: THREE.Group[];
  eyeLight: THREE.PointLight;
  eye: THREE.Mesh;
  /** Smoothed animation channels + event timers, owned by bearAnim.ts */
  anim: Record<string, number>;
}

export type SkinId = "classic" | "golden" | "shadow" | "polar" | "rose" | "toxic";
export const SKINS: Record<SkinId, { ru: string; en: string; fur: string; belly: string; eye: string; hat: string; metal: number }> = {
  classic: { ru: "Классика", en: "Classic", fur: "#8a5f3a", belly: "#d2b186", eye: "#ffb347", hat: "#c9ad62", metal: 0.8 },
  golden: { ru: "Золотой", en: "Golden", fur: "#e3a92f", belly: "#fff0b8", eye: "#ff3b2a", hat: "#3a2a10", metal: 0.95 },
  shadow: { ru: "Тень", en: "Shadow", fur: "#5c5766", belly: "#34313c", eye: "#b04bff", hat: "#1a161e", metal: 0.6 },
  polar: { ru: "Полярный", en: "Polar", fur: "#e6eaf6", belly: "#ffffff", eye: "#59d8ff", hat: "#9aa6b8", metal: 0.8 },
  rose: { ru: "Розовый", en: "Pink", fur: "#ee8db5", belly: "#ffd9e6", eye: "#ff4fa0", hat: "#c86b8e", metal: 0.7 },
  toxic: { ru: "Токсичный", en: "Toxic", fur: "#84cf56", belly: "#e3ffb0", eye: "#7dff3b", hat: "#3a5a20", metal: 0.85 },
};

const V3 = THREE.Vector3;
const rnd = (a: number, b: number) => a + Math.random() * (b - a);

// ---------------------------------------------------------------- textures
let furCache: { map: THREE.CanvasTexture; bump: THREE.CanvasTexture } | null = null;
function furTextures() {
  if (furCache) return furCache;
  const s = 512;
  const mk = () => { const c = document.createElement("canvas"); c.width = c.height = s; return c; };
  const cc = mk(), cb = mk();
  const g = cc.getContext("2d")!, gb = cb.getContext("2d")!;
  g.fillStyle = "#c4bfb6"; g.fillRect(0, 0, s, s);
  gb.fillStyle = "#808080"; gb.fillRect(0, 0, s, s);
  const blot = (color: string, n: number, maxR: number) => {
    for (let i = 0; i < n; i++) {
      const x = rnd(0, s), y = rnd(0, s), rad = rnd(maxR * 0.25, maxR);
      const gr = g.createRadialGradient(x, y, 0, x, y, rad);
      gr.addColorStop(0, color); gr.addColorStop(1, "rgba(0,0,0,0)");
      g.fillStyle = gr; g.fillRect(x - rad, y - rad, rad * 2, rad * 2);
    }
  };
  blot("rgba(255,250,240,0.22)", 50, 70); // matted lighter clumps
  blot("rgba(40,34,28,0.28)", 40, 80); // soft shadow clumps
  for (let i = 0; i < 38000; i++) {
    const x = rnd(0, s), y = rnd(0, s), a = Math.PI / 2 + rnd(-0.5, 0.5), l = rnd(4, 14);
    const v = rnd(105, 255) | 0;
    const ex = x + Math.cos(a) * l, ey = y + Math.sin(a) * l;
    const cx = (x + ex) / 2 + rnd(-2, 2), cy = (y + ey) / 2;
    g.strokeStyle = `rgba(${v},${v - 4},${v - 12},0.55)`;
    g.lineWidth = rnd(0.7, 1.7);
    g.beginPath(); g.moveTo(x, y); g.quadraticCurveTo(cx, cy, ex, ey); g.stroke();
    const b = rnd(70, 255) | 0;
    gb.strokeStyle = `rgba(${b},${b},${b},0.5)`;
    gb.lineWidth = 1.2;
    gb.beginPath(); gb.moveTo(x, y); gb.quadraticCurveTo(cx, cy, ex, ey); gb.stroke();
  }
  blot("rgba(24,16,10,0.4)", 36, 60); // grime
  blot("rgba(110,22,14,0.32)", 12, 38); // old stains
  blot("rgba(40,60,20,0.25)", 14, 50); // mold
  // stitched tears
  g.strokeStyle = "rgba(18,10,8,0.9)";
  for (let i = 0; i < 7; i++) {
    const x = rnd(0, s - 90), y = rnd(0, s), l = rnd(30, 80);
    g.lineWidth = 3; g.beginPath(); g.moveTo(x, y); g.lineTo(x + l, y + rnd(-8, 8)); g.stroke();
    g.lineWidth = 1.6;
    for (let k = 0; k < l; k += 8) { g.beginPath(); g.moveTo(x + k, y - 6); g.lineTo(x + k + 3, y + 6); g.stroke(); }
  }
  const map = new THREE.CanvasTexture(cc);
  const bump = new THREE.CanvasTexture(cb);
  for (const t of [map, bump]) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(2, 2); t.anisotropy = 4; }
  map.colorSpace = THREE.SRGBColorSpace;
  furCache = { map, bump };
  return furCache;
}

// ---------------------------------------------------------------- geometry helpers
const noise3 = (x: number, y: number, z: number, s: number) =>
  Math.sin(x * 9.1 + s) * Math.sin(y * 7.7 + s * 1.7) * Math.sin(z * 8.5 + s * 0.6) +
  0.5 * Math.sin(x * 17.3 + y * 13.1 + s * 2) * Math.cos(z * 15.7 - y * 11.3 + s);

/** push vertices along their normals with smooth noise → organic, lumpy fur volume */
function lumpy<T extends THREE.BufferGeometry>(geo: T, amp: number, seed = 0): T {
  const p = geo.attributes.position, n = geo.attributes.normal;
  for (let i = 0; i < p.count; i++) {
    const d = amp * noise3(p.getX(i), p.getY(i), p.getZ(i), seed);
    p.setXYZ(i, p.getX(i) + n.getX(i) * d, p.getY(i) + n.getY(i) * d, p.getZ(i) + n.getZ(i) * d);
  }
  geo.computeVertexNormals();
  return geo;
}

/** tapered rounded limb segment hanging down from the origin (length = len, plus rounded caps) */
function taper(rs: number[], len: number, seg = 14) {
  const pts: THREE.Vector2[] = [];
  const r0 = rs[0], r1 = rs[rs.length - 1];
  pts.push(new THREE.Vector2(0.001, r0 * 0.8), new THREE.Vector2(r0 * 0.6, r0 * 0.66), new THREE.Vector2(r0 * 0.92, r0 * 0.3));
  const n = 8;
  for (let i = 0; i <= n; i++) {
    const t = i / n, pos = t * (rs.length - 1), i0 = Math.floor(pos), f = pos - i0;
    const r = THREE.MathUtils.lerp(rs[i0], rs[Math.min(i0 + 1, rs.length - 1)], f);
    pts.push(new THREE.Vector2(r, -len * t));
  }
  pts.push(new THREE.Vector2(r1 * 0.92, -len - r1 * 0.3), new THREE.Vector2(r1 * 0.6, -len - r1 * 0.66), new THREE.Vector2(0.001, -len - r1 * 0.8));
  return new THREE.LatheGeometry(pts, seg);
}

type V = [number, number, number];

/** merge static meshes of every group by material to cut draw calls */
function bake(g: THREE.Object3D) {
  for (const c of [...g.children]) if (c.children.length && !(c as THREE.Mesh).isMesh) bake(c);
  const byMat = new Map<THREE.Material, THREE.Mesh[]>();
  for (const c of g.children) {
    const m = c as THREE.Mesh;
    if (!m.isMesh || (m as THREE.InstancedMesh).isInstancedMesh || m.userData.keep || Array.isArray(m.material) || m.children.length) continue;
    const arr = byMat.get(m.material as THREE.Material) ?? [];
    arr.push(m);
    byMat.set(m.material as THREE.Material, arr);
  }
  for (const [mat, meshes] of byMat) {
    if (meshes.length < 2) continue;
    const geos = meshes.map((m) => {
      m.updateMatrix();
      const geo = m.geometry.clone();
      geo.applyMatrix4(m.matrix);
      for (const k of Object.keys(geo.attributes)) if (k !== "position" && k !== "normal" && k !== "uv") geo.deleteAttribute(k);
      return geo;
    });
    try {
      const merged = mergeGeometries(geos, false);
      if (!merged) continue;
      const out = new THREE.Mesh(merged, mat);
      out.castShadow = true; out.frustumCulled = false;
      for (const m of meshes) { g.remove(m); m.geometry.dispose(); }
      g.add(out);
    } catch { /* keep unmerged */ }
  }
}

export function buildBear(skin: SkinId = "classic", opts: { detail?: number } = {}): Bear {
  const hi = (opts.detail ?? 1) > 0;
  const sk = SKINS[skin] ?? SKINS.classic;
  const fur = furTextures();
  // faint emissive so the dark fur never vanishes into the night
  const plush = new THREE.MeshStandardMaterial({ map: fur.map, bumpMap: fur.bump, bumpScale: 2.2, color: sk.fur, roughness: 1, emissive: sk.fur, emissiveMap: fur.map, emissiveIntensity: 0.22 });
  const plushLight = new THREE.MeshStandardMaterial({ map: fur.map, bumpMap: fur.bump, bumpScale: 2.2, color: sk.belly, roughness: 1, emissive: sk.belly, emissiveMap: fur.map, emissiveIntensity: 0.2 });
  const earIn = new THREE.MeshStandardMaterial({ map: fur.map, color: "#5a2c30", roughness: 1, emissive: "#3a1216", emissiveIntensity: 0.4 });
  const metal = new THREE.MeshStandardMaterial({ map: rustTexture(), color: "#d8d2c8", metalness: sk.metal * 0.85, roughness: 0.48, emissive: "#2a1a10", emissiveIntensity: 0.35 });
  const brass = new THREE.MeshStandardMaterial({ color: "#c79a3a", metalness: 0.9, roughness: 0.35, emissive: "#3a2808", emissiveIntensity: 0.5 });
  const dark = new THREE.MeshStandardMaterial({ color: "#0a0705", roughness: 0.7 });
  const gloss = new THREE.MeshStandardMaterial({ color: "#0b0909", roughness: 0.18, metalness: 0.3 });
  const teethM = new THREE.MeshStandardMaterial({ color: "#d9cfa8", roughness: 0.4, emissive: "#3a3418", emissiveIntensity: 0.3 });
  const claw = new THREE.MeshStandardMaterial({ color: "#c9c2b0", metalness: 0.6, roughness: 0.35, emissive: "#2a2418", emissiveIntensity: 0.35 });
  const red = new THREE.MeshStandardMaterial({ color: "#8a1214", roughness: 0.85, emissive: "#3a0606", emissiveIntensity: 0.5 });
  const tongueM = new THREE.MeshStandardMaterial({ color: "#7a2230", roughness: 0.6, emissive: "#2a0a10", emissiveIntensity: 0.5 });
  const mouthIn = new THREE.MeshStandardMaterial({ color: "#2a0608", roughness: 0.9 });
  const cloth = new THREE.MeshStandardMaterial({ color: "#6b5a46", roughness: 1, emissive: "#2a2016", emissiveIntensity: 0.35 });
  const santaRed = new THREE.MeshStandardMaterial({ map: fur.map, color: "#c4151c", roughness: 1, emissive: "#5a0609", emissiveIntensity: 0.5 });
  const santaWhite = new THREE.MeshStandardMaterial({ map: fur.map, bumpMap: fur.bump, bumpScale: 2, color: "#f3f1ea", roughness: 1, emissive: "#8a8a84", emissiveIntensity: 0.4 });
  const wireBlack = new THREE.MeshStandardMaterial({ color: "#121212", roughness: 0.5 });
  const wireRed = new THREE.MeshStandardMaterial({ color: "#a01818", roughness: 0.5, emissive: "#300404", emissiveIntensity: 0.6 });
  const wireYel = new THREE.MeshStandardMaterial({ color: "#c9a21a", roughness: 0.5, emissive: "#3a2c04", emissiveIntensity: 0.6 });
  const eyeMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(sk.eye).multiplyScalar(0.85), toneMapped: false });
  const lensMat = new THREE.MeshBasicMaterial({ color: "#ff2410", toneMapped: false });
  const coreMat = new THREE.MeshBasicMaterial({ color: "#ff6a1f", toneMapped: false });

  const root = new THREE.Group();
  const add = (parent: THREE.Object3D, geo: THREE.BufferGeometry, mat: THREE.Material, p: V, s?: V, rot?: V, keep = false) => {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(...p);
    if (s) m.scale.set(...s);
    if (rot) m.rotation.set(...rot);
    m.castShadow = true;
    m.frustumCulled = false;
    if (keep) m.userData.keep = true;
    parent.add(m);
    return m;
  };
  const grp = (parent: THREE.Object3D, p: V, rot?: V) => {
    const g = new THREE.Group();
    g.position.set(...p);
    if (rot) g.rotation.set(...rot);
    parent.add(g);
    return g;
  };
  const sph = (r: number, w = 18, h = 14) => new THREE.SphereGeometry(r, w, h);
  const fluff = (r: number, amp: number, seed: number, w = 22, h = 16) => lumpy(new THREE.SphereGeometry(r, w, h), amp, seed);
  const rod = (parent: THREE.Object3D, a: V, b: V, r: number, mat: THREE.Material, r2 = r) => {
    const A = new V3(...a), B = new V3(...b);
    const m = new THREE.Mesh(new THREE.CylinderGeometry(r2, r, A.distanceTo(B), 8), mat);
    m.position.copy(A).add(B).multiplyScalar(0.5);
    m.quaternion.setFromUnitVectors(new V3(0, 1, 0), B.sub(A).normalize());
    m.castShadow = true; m.frustumCulled = false;
    parent.add(m);
    return m;
  };
  const tube = (pts: V[], r: number, mat: THREE.Material, seg = 14) =>
    new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map((p) => new V3(...p))), seg, r, 5), mat);
  const wires: THREE.Group[] = [];
  /** a dangling cable on a swaying pivot */
  const wire = (parent: THREE.Object3D, p: V, drop: number, mat: THREE.Material, sway = 0) => {
    const g = grp(parent, p);
    const dx = rnd(-0.05, 0.05);
    const t = tube([[0, 0, 0], [dx, -drop * 0.35, 0.03], [-dx * 1.5, -drop * 0.7, 0.01], [dx, -drop, 0.04]], 0.012, mat);
    t.frustumCulled = false;
    g.add(t);
    const tip = add(g, sph(0.022, 6, 5), brass, [dx, -drop, 0.04]);
    tip.castShadow = false;
    g.userData.sway = sway || rnd(0.8, 1.6);
    wires.push(g);
    return g;
  };
  /** ellipsoid helpers for tufts + stitch placement */
  const tufts = (parent: THREE.Object3D, mat: THREE.Material, n: number, c: V, e: V, o: { len: number; ymin?: number; ymax?: number; zmin?: number }) => {
    const geo = new THREE.ConeGeometry(0.034, 1, 5, 1);
    geo.translate(0, 0.5, 0);
    const im = new THREE.InstancedMesh(geo, mat, n);
    const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), pos = new V3(), sc = new V3(), nrm = new V3(), dir = new V3(), up = new V3(0, 1, 0), d = new V3();
    let k = 0;
    for (let tries = 0; k < n && tries < n * 30; tries++) {
      const u = Math.random() * 2 - 1, th = Math.random() * Math.PI * 2, s = Math.sqrt(1 - u * u);
      d.set(s * Math.cos(th), u, s * Math.sin(th));
      if (d.y < (o.ymin ?? -1) || d.y > (o.ymax ?? 1)) continue;
      if (o.zmin !== undefined && d.z < o.zmin) continue;
      pos.set(c[0] + d.x * e[0], c[1] + d.y * e[1], c[2] + d.z * e[2]);
      nrm.set(d.x / e[0], d.y / e[1], d.z / e[2]).normalize();
      dir.copy(nrm).add(new V3(0, -0.95, 0)).normalize();
      q.setFromUnitVectors(up, dir);
      sc.set(rnd(0.8, 1.4), o.len * rnd(0.6, 1.2), rnd(0.8, 1.4));
      m4.compose(pos.addScaledVector(nrm, -0.025), q, sc);
      im.setMatrixAt(k++, m4);
    }
    im.count = k;
    im.instanceMatrix.needsUpdate = true;
    im.frustumCulled = false;
    parent.add(im);
  };
  const stitchLine = (parent: THREE.Object3D, c: V, e: V, a: [number, number], b: [number, number], n: number) => {
    for (let i = 0; i <= n; i++) {
      const t = i / n, x = a[0] + (b[0] - a[0]) * t, y = a[1] + (b[1] - a[1]) * t;
      const k = 1 - ((x - c[0]) / e[0]) ** 2 - ((y - c[1]) / e[1]) ** 2;
      if (k <= 0.02) continue;
      const z = c[2] + e[2] * Math.sqrt(k);
      const ang = Math.atan2(b[1] - a[1], b[0] - a[0]);
      add(parent, new THREE.BoxGeometry(0.014, 0.07, 0.012), dark, [x, y, z + 0.004], undefined, [0, 0, ang + 0.4]);
    }
    // seam line
    const mid = new V3((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, 0);
    const zk = 1 - ((mid.x - c[0]) / e[0]) ** 2 - ((mid.y - c[1]) / e[1]) ** 2;
    if (zk > 0.02) {
      const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
      add(parent, new THREE.BoxGeometry(len, 0.012, 0.01), dark, [mid.x, mid.y, c[2] + e[2] * Math.sqrt(zk) + 0.002], undefined, [0, 0, Math.atan2(b[1] - a[1], b[0] - a[0])]);
    }
  };
  const patch = (parent: THREE.Object3D, p: V, w: number, h: number, rotZ: number, rot: V = [0, 0, 0]) => {
    const g = grp(parent, p, [rot[0], rot[1], rotZ]);
    add(g, new THREE.BoxGeometry(w, h, 0.03), cloth, [0, 0, 0]);
    for (const sx of [-1, 1]) for (let i = 0; i < 4; i++) {
      add(g, new THREE.BoxGeometry(0.012, 0.03, 0.01), dark, [sx * (w / 2 - 0.012), -h / 2 + (i + 0.5) * (h / 4), 0.018]);
      add(g, new THREE.BoxGeometry(0.03, 0.012, 0.01), dark, [-w / 2 + (i + 0.5) * (w / 4), sx * (h / 2 - 0.012), 0.018]);
    }
  };

  // =============================================================== TORSO
  const torso = grp(root, [0, 1.5, 0]);
  add(torso, fluff(0.68, 0.035, 1), plush, [0, 0.3, 0.04], [1.0, 0.95, 0.92]); // belly
  add(torso, fluff(0.7, 0.035, 2), plush, [0, 0.92, 0], [1.12, 0.82, 0.84]); // chest
  add(torso, fluff(0.55, 0.03, 3), plush, [0, -0.15, 0], [1.02, 0.7, 0.86]); // pelvis
  add(torso, fluff(0.48, 0.025, 4), plushLight, [0, 0.45, 0.44], [0.95, 1.15, 0.5]); // belly patch
  add(torso, new THREE.TorusGeometry(0.36, 0.13, 10, 22), plushLight, [0, 1.42, 0.04], [1, 1, 0.8], [Math.PI / 2, 0, 0]); // neck ruff
  add(torso, new THREE.CylinderGeometry(0.1, 0.13, 0.4, 10), metal, [0, 1.5, -0.02]); // neck piston
  for (let i = 0; i < 3; i++) add(torso, new THREE.TorusGeometry(0.115, 0.016, 5, 12), brass, [0, 1.42 + i * 0.07, -0.02], undefined, [Math.PI / 2, 0, 0]);

  // bow tie
  const bow = grp(torso, [0, 1.17, 0.47], [0.15, 0, 0.08]);
  add(bow, new THREE.ConeGeometry(0.15, 0.3, 4), red, [-0.16, 0, 0], [1, 1, 0.45], [0, 0, Math.PI / 2]);
  add(bow, new THREE.ConeGeometry(0.15, 0.3, 4), red, [0.16, -0.01, 0], [1, 1, 0.45], [0, 0, -Math.PI / 2]);
  add(bow, new THREE.BoxGeometry(0.1, 0.12, 0.09), red, [0, 0, 0.02]);
  add(bow, new THREE.ConeGeometry(0.02, 0.2, 3), red, [0.05, -0.15, 0], [1, 1, 0.5], [0, 0, 0.2]);

  // torn chest cavity (endoskeleton + furnace core)
  const cav = grp(torso, [0.3, 0.88, 0.49], [0, 0.4, 0]);
  add(cav, new THREE.CircleGeometry(0.27, 16), dark, [0, 0, 0.08]);
  add(cav, sph(0.25, 12, 8), mouthIn, [0, 0, -0.02], [1, 1, 0.5]);
  const core = add(cav, sph(0.075, 12, 10), coreMat, [-0.02, -0.02, 0.05], undefined, undefined, true);
  if (hi) {
    for (let i = 0; i < 5; i++) {
      const y = -0.17 + i * 0.085;
      const rr = 0.22 - Math.abs(y) * 0.35;
      add(cav, new THREE.TorusGeometry(rr, 0.017, 5, 14, Math.PI * 0.82), metal, [0, y, 0.06], undefined, [0, 0, Math.PI * 0.59]);
    }
    for (let i = 0; i < 6; i++) add(cav, new THREE.CylinderGeometry(0.045, 0.045, 0.025, 8), metal, [0.1, -0.2 + i * 0.075, 0.0], undefined, [Math.PI / 2, 0, 0]);
    rod(cav, [0.1, -0.24, 0], [0.1, 0.25, 0], 0.022, metal);
    for (let i = 0; i < 11; i++) {
      const a = (i / 11) * Math.PI * 2 + 0.2;
      add(cav, new THREE.ConeGeometry(0.045, 0.2, 4), plush, [Math.cos(a) * 0.27, Math.sin(a) * 0.27, 0.07], [1, 1, 0.4], [0.5 * Math.cos(a) * 0 + 0.2, 0, a - Math.PI / 2]);
    }
    wire(cav, [-0.08, -0.22, 0.07], 0.55, wireRed);
    wire(cav, [0.02, -0.23, 0.06], 0.4, wireYel);
    wire(cav, [0.12, -0.2, 0.05], 0.62, wireBlack);
  }

  // wind-up key on the back
  const key = grp(torso, [0, 0.85, -0.64], [Math.PI / 2, 0, 0]);
  key.rotation.set(0, 0, 0);
  add(key, new THREE.CylinderGeometry(0.035, 0.035, 0.22, 8), brass, [0, 0, -0.11], undefined, [Math.PI / 2, 0, 0]);
  add(key, new THREE.BoxGeometry(0.5, 0.07, 0.04), brass, [0, 0, -0.24]);
  add(key, new THREE.TorusGeometry(0.1, 0.03, 6, 14), brass, [0.25, 0, -0.24]);
  add(key, new THREE.TorusGeometry(0.1, 0.03, 6, 14), brass, [-0.25, 0, -0.24]);
  add(torso, fluff(0.22, 0.01, 5, 10, 8), dark, [0, 0.85, -0.62], [1, 1, 0.5]); // key hole socket

  if (hi) {
    tufts(torso, plush, 320, [0, 0.62, 0], [0.78, 1.1, 0.66], { len: 0.085 });
    // belly seam + patches
    stitchLine(torso, [0, 0.45, 0.44], [0.95 * 0.48, 1.15 * 0.48, 0.5 * 0.48], [-0.2, 0.7], [-0.14, 0.02], 7);
    patch(torso, [-0.38, 0.1, 0.56], 0.2, 0.17, 0.25, [0, -0.45, 0]);
    patch(torso, [-0.46, 1.0, 0.4], 0.14, 0.12, -0.3, [0, -0.7, 0]);
  }

  // =============================================================== HEAD
  const head = grp(torso, [0, 1.75, 0.05]);
  add(head, fluff(0.56, 0.03, 6, 26, 18), plush, [0, 0, 0], [1.04, 0.95, 0.97]);
  add(head, fluff(0.31, 0.02, 7), plushLight, [0, -0.16, 0.42], [0.95, 0.72, 1.0]); // muzzle
  for (const sx of [-1, 1]) add(head, fluff(0.2, 0.015, 8 + sx, 12, 10), plush, [sx * 0.3, -0.13, 0.3], [1, 0.9, 0.9]); // cheeks
  add(head, new THREE.CylinderGeometry(0.17, 0.2, 0.2, 14), mouthIn, [0, -0.28, 0.32], [1, 1, 1.1]); // mouth cavity
  add(head, sph(0.088, 14, 10), gloss, [0, -0.02, 0.7], [1.55, 1.0, 1.1]); // nose
  add(head, sph(0.02, 6, 5), new THREE.MeshBasicMaterial({ color: "#6a6a72" }), [-0.03, 0.02, 0.77]);
  add(head, new THREE.BoxGeometry(0.012, 0.15, 0.02), dark, [0, -0.17, 0.72]); // philtrum
  for (const sx of [-1, 1]) add(head, new THREE.TorusGeometry(0.17, 0.01, 4, 14, Math.PI * 0.55), dark, [sx * 0.15, -0.28, 0.54], undefined, [Math.PI / 2, 0, sx > 0 ? Math.PI * 0.95 : -Math.PI * 0.5]);

  // upper teeth + fangs
  for (let i = 0; i < 9; i++) {
    const x = -0.16 + i * 0.04;
    const z = 0.43 + 0.2 * Math.sqrt(Math.max(0, 1 - (x / 0.2) ** 2));
    add(head, new THREE.ConeGeometry(0.019, 0.075, 5), i % 4 === 2 ? claw : teethM, [x, -0.285, z], undefined, [Math.PI + rnd(-0.08, 0.08), 0, rnd(-0.1, 0.1)]);
  }
  for (const sx of [-1, 1]) add(head, new THREE.ConeGeometry(0.026, 0.16, 5), teethM, [sx * 0.19, -0.29, 0.5], undefined, [Math.PI, 0, 0]);

  // jaw (hinge near the cheeks)
  const jaw = grp(head, [0, -0.3, 0.16]);
  add(jaw, fluff(0.24, 0.015, 11, 16, 10), plushLight, [0, -0.07, 0.25], [0.95, 0.48, 1.08]);
  add(jaw, sph(0.1, 10, 8), tongueM, [0, 0.0, 0.2], [1.1, 0.3, 1.4]);
  for (let i = 0; i < 8; i++) {
    const x = -0.14 + i * 0.04;
    const z = 0.18 + 0.2 * Math.sqrt(Math.max(0, 1 - (x / 0.2) ** 2));
    add(jaw, new THREE.ConeGeometry(0.017, 0.06, 5), teethM, [x, 0.02, z], undefined, [rnd(-0.1, 0.1), 0, rnd(-0.12, 0.12)]);
  }
  for (const sx of [-1, 1]) add(jaw, new THREE.ConeGeometry(0.02, 0.1, 5), teethM, [sx * 0.15, 0.03, 0.34], undefined, [0, 0, 0]);

  // ears
  const earL = grp(head, [-0.42, 0.4, -0.06]);
  add(earL, fluff(0.21, 0.015, 12, 14, 10), plush, [-0.05, 0.12, 0], [1, 1, 0.55]);
  add(earL, fluff(0.13, 0.01, 13, 12, 8), earIn, [-0.05, 0.12, 0.07], [1, 1, 0.4]);
  const earR = grp(head, [0.42, 0.4, -0.06]);
  add(earR, new THREE.SphereGeometry(0.21, 14, 10, 0, Math.PI * 2, Math.PI * 0.46, Math.PI * 0.54), plush, [0.05, 0.12, 0], [1, 1, 0.55]); // half-eaten shell
  add(earR, new THREE.TorusGeometry(0.17, 0.022, 6, 16), metal, [0.05, 0.14, 0.0]);
  add(earR, new THREE.CylinderGeometry(0.012, 0.012, 0.34, 5), metal, [0.05, 0.14, 0], undefined, [0, 0, 0.3]);
  add(earR, new THREE.CylinderGeometry(0.012, 0.012, 0.34, 5), metal, [0.05, 0.14, 0], undefined, [0, 0, -0.9]);
  if (hi) wire(earR, [0.2, 0.2, 0.02], 0.45, wireRed, 2);

  // eyes
  const eyeL = grp(head, [-0.21, 0.13, 0.43]);
  add(eyeL, sph(0.13, 14, 10), dark, [0, 0, 0], [1, 1.05, 0.7]);
  const eye = add(eyeL, sph(0.095, 16, 12), eyeMat, [0, 0, 0.035], undefined, undefined, true);
  const pupil = add(eyeL, sph(0.055, 10, 8), dark, [0, 0, 0.125], [1, 1.5, 0.6], undefined, true);
  add(eyeL, new THREE.SphereGeometry(0.128, 14, 8, 0, Math.PI * 2, 0, Math.PI * 0.5), plush, [0, 0.0, 0.03], undefined, [0.3, 0, -0.32]);
  const eyeR = grp(head, [0.21, 0.13, 0.43]);
  add(eyeR, sph(0.13, 14, 10), dark, [0, 0, 0], [1, 1.05, 0.7]);
  add(eyeR, new THREE.TorusGeometry(0.098, 0.022, 6, 16), metal, [0, 0, 0.05]);
  const lensRing = grp(eyeR, [0, 0, 0.06]);
  for (let i = 0; i < 3; i++) add(lensRing, new THREE.BoxGeometry(0.02, 0.085, 0.015), metal, [0, 0, 0], undefined, [0, 0, (i * Math.PI) / 3]);
  add(eyeR, sph(0.07, 14, 10), lensMat, [0, 0, 0.03], undefined, undefined, true);
  add(eyeR, sph(0.032, 10, 8), dark, [0, 0, 0.088], [1, 1, 0.6]);
  add(eyeR, new THREE.SphereGeometry(0.128, 14, 8, 0, Math.PI * 2, 0, Math.PI * 0.5), plush, [0, 0.0, 0.03], undefined, [0.3, 0, 0.32]);
  const eyeLight = new THREE.PointLight(sk.eye, 6, 9, 1.8);
  eyeLight.position.set(-0.2, 0.12, 0.8);
  head.add(eyeLight);

  // heavy brows
  const mkBrow = (side: number) => {
    const g = grp(head, [side * 0.21, 0.3, 0.46]);
    add(g, fluff(0.075, 0.01, 14 + side, 10, 8), plush, [0, 0, 0], [2.0, 0.85, 0.9], [0, 0, side * 0.0], false);
    g.rotation.z = side * 0.33;
    return g;
  };
  const browL = mkBrow(-1), browR = mkBrow(1);
  // scar stitched across the forehead
  if (hi) {
    stitchLine(head, [0, 0, 0], [0.56 * 1.04, 0.56 * 0.95, 0.56 * 0.97], [0.05, 0.43], [0.34, 0.28], 6);
    tufts(head, plush, 110, [0, 0, 0], [0.58, 0.54, 0.54], { len: 0.07, ymin: 0.1, zmin: -0.5 });
  }

  // New Year update: a floppy, slightly moth-eaten Santa hat instead of the barker's boater
  const hat = grp(head, [0.02, 0.37, -0.03], [-0.08, 0.1, -0.2]);
  add(hat, new THREE.TorusGeometry(0.43, 0.085, 10, 28), santaWhite, [0, 0.0, 0], [1.0, 1.0, 0.94], [Math.PI / 2, 0, 0]);
  for (let i = 0; i < (hi ? 22 : 10); i++) {
    const a = (i / (hi ? 22 : 10)) * Math.PI * 2;
    add(hat, sph(0.062, 8, 6), santaWhite, [Math.cos(a) * 0.43, rnd(-0.03, 0.03) + 0.0, Math.sin(a) * 0.4], [1, 0.9, 1]);
  }
  const bend: [number, number, number, number][] = [
    [0, 0.04, 0, 0.4], [0.0, 0.26, -0.02, 0.35], [0.0, 0.47, -0.09, 0.27], [0.03, 0.64, -0.22, 0.19], [0.1, 0.72, -0.38, 0.12], [0.2, 0.68, -0.52, 0.085],
  ];
  for (let i = 0; i < bend.length - 1; i++) {
    const A = bend[i], B = bend[i + 1];
    rod(hat, [A[0], A[1], A[2]], [B[0], B[1], B[2]], A[3], santaRed, B[3]);
    add(hat, sph(B[3], 10, 8), santaRed, [B[0], B[1], B[2]]);
  }
  const tip = bend[bend.length - 1];
  add(hat, fluff(0.115, 0.012, 21, 12, 9), santaWhite, [tip[0] + 0.08, tip[1] - 0.12, tip[2] - 0.06]);
  if (hi) {
    // a few tiny golden bells/stitches of old tinsel along the cone
    add(hat, sph(0.03, 8, 6), brass, [0.13, 0.3, 0.33]);
    add(hat, sph(0.022, 8, 6), brass, [-0.11, 0.5, 0.2]);
    add(hat, sph(0.025, 8, 6), brass, [0.02, 0.62, 0.12]);
  }

  // =============================================================== ARMS
  const finger = (parent: THREE.Object3D, x: number, y: number, z: number, len: number, metalHand: boolean, clawLen: number) => {
    const f = grp(parent, [x, y, z]);
    if (metalHand) {
      add(f, new THREE.BoxGeometry(0.034, len, 0.034), metal, [0, -len / 2, 0]);
      add(f, sph(0.026, 8, 6), brass, [0, 0, 0]);
      const f2 = grp(f, [0, -len, 0]);
      add(f2, sph(0.022, 8, 6), brass, [0, 0, 0]);
      add(f2, new THREE.BoxGeometry(0.028, len * 0.9, 0.028), metal, [0, -len * 0.45, 0]);
      add(f2, new THREE.ConeGeometry(0.02, clawLen, 5), claw, [0, -len * 0.9 - clawLen / 2, 0.01], undefined, [Math.PI + 0.35, 0, 0]);
      f.userData.seg2 = f2;
    } else {
      add(f, new THREE.CapsuleGeometry(0.036, len, 4, 8), plush, [0, -len / 2, 0]);
      add(f, new THREE.ConeGeometry(0.02, clawLen, 5), claw, [0, -len - clawLen / 2 + 0.01, 0.015], undefined, [Math.PI + 0.45, 0, 0]);
    }
    return f;
  };

  const mkArm = (side: number, exposed: boolean) => {
    const sh = grp(torso, [side * 0.88, 1.05, 0]);
    add(sh, fluff(0.26, 0.02, 20 + side, 14, 10), plush, [0, 0, 0]);
    add(sh, fluff(0.2, 0.02, 22 + side), plush, [0, -0.36, 0], [1, 1.9, 1]);
    add(sh, taper([0.22, 0.2, 0.18], 0.55, 14), plush, [0, -0.1, 0]);
    const fore = grp(sh, [0, -0.78, 0]);
    const hand = grp(fore, [0, -0.8, 0]);
    const fingers: THREE.Group[] = [];
    if (!exposed) {
      add(fore, fluff(0.18, 0.015, 24, 12, 10), plush, [0, 0, 0]);
      add(fore, taper([0.18, 0.16, 0.135], 0.62, 14), plush, [0, -0.04, 0]);
      add(hand, fluff(0.16, 0.012, 26, 12, 10), plush, [0, -0.1, 0], [1.05, 1.05, 0.78]);
      add(hand, sph(0.075, 10, 8), dark, [0, -0.1, 0.1], [1.3, 1.0, 0.45]); // paw pad
      for (let i = 0; i < 4; i++) fingers.push(finger(hand, -0.085 + i * 0.057, -0.2, 0.03, 0.1, false, 0.15));
      const th = finger(hand, side * -0.16, -0.12, 0.04, 0.08, false, 0.12);
      th.rotation.z = side * 0.9;
      fingers.push(th);
      if (hi) {
        patch(fore, [0, -0.05, 0.18], 0.17, 0.15, 0.15);
        tufts(sh, plush, 55, [0, -0.4, 0], [0.22, 0.52, 0.22], { len: 0.075 });
        tufts(fore, plush, 40, [0, -0.38, 0], [0.19, 0.46, 0.19], { len: 0.07 });
      }
    } else {
      // torn sleeve → bare endoskeleton arm
      add(fore, sph(0.14, 12, 10), metal, [0, 0, 0]);
      add(fore, new THREE.CylinderGeometry(0.06, 0.06, 0.36, 8), brass, [0, 0, 0], undefined, [0, 0, Math.PI / 2]);
      add(fore, taper([0.19, 0.17], 0.16, 12), plush, [0, 0.06, 0]);
      for (let i = 0; i < 9; i++) {
        const a = (i / 9) * Math.PI * 2;
        add(fore, new THREE.ConeGeometry(0.04, rnd(0.1, 0.22), 4), plush, [Math.cos(a) * 0.17, -0.1, Math.sin(a) * 0.17], undefined, [Math.cos(a) * -0.15, 0, Math.sin(a) * 0.15]);
      }
      rod(fore, [0, -0.1, -0.05], [0, -0.8, -0.04], 0.048, metal);
      rod(fore, [0.06, -0.1, 0.03], [0.045, -0.78, 0.03], 0.034, metal);
      rod(fore, [-0.07, -0.16, 0.05], [-0.07, -0.5, 0.05], 0.065, brass, 0.065); // piston sleeve
      rod(fore, [-0.07, -0.44, 0.05], [-0.07, -0.74, 0.05], 0.03, metal);
      for (let i = 0; i < 6; i++) add(fore, new THREE.TorusGeometry(0.052, 0.011, 5, 10), metal, [0.1, -0.3 - i * 0.045, 0.06], undefined, [Math.PI / 2, 0, 0]);
      if (hi) {
        wire(fore, [0.02, -0.15, 0.09], 0.5, wireRed);
        wire(fore, [-0.03, -0.2, 0.08], 0.45, wireYel);
      }
      add(hand, new THREE.BoxGeometry(0.2, 0.2, 0.1), metal, [0, -0.1, 0]);
      add(hand, sph(0.045, 8, 6), brass, [0, -0.1, 0.06]);
      for (let i = 0; i < 4; i++) fingers.push(finger(hand, -0.075 + i * 0.05, -0.2, 0, 0.12, true, 0.17));
      const th = finger(hand, side * -0.12, -0.1, 0.02, 0.1, true, 0.15);
      th.rotation.z = side * 1.0;
      fingers.push(th);
      if (hi) tufts(sh, plush, 55, [0, -0.4, 0], [0.22, 0.52, 0.22], { len: 0.075 });
    }
    return { sh, fore, hand, fingers };
  };
  const aL = mkArm(-1, false), aR = mkArm(1, true);

  // =============================================================== LEGS
  const mkLeg = (side: number, exposed: boolean) => {
    const hip = grp(root, [side * 0.38, 1.2, 0]);
    add(hip, fluff(0.27, 0.02, 30 + side, 14, 10), plush, [0, 0, 0]);
    add(hip, taper([0.28, 0.24, 0.2], 0.5, 14), plush, [0, -0.08, 0]);
    const shin = grp(hip, [0, -0.58, 0]);
    const foot = grp(shin, [0, -0.52, 0]);
    if (!exposed) {
      add(shin, fluff(0.2, 0.015, 32, 12, 10), plush, [0, 0, 0]);
      add(shin, taper([0.2, 0.17, 0.15], 0.42, 14), plush, [0, -0.04, 0]);
      if (hi) {
        patch(shin, [0, -0.02, 0.19], 0.18, 0.16, -0.2);
        tufts(hip, plush, 40, [0, -0.28, 0], [0.26, 0.5, 0.26], { len: 0.075 });
      }
    } else {
      add(shin, sph(0.15, 12, 10), metal, [0, 0, 0]);
      add(shin, new THREE.CylinderGeometry(0.06, 0.06, 0.34, 8), brass, [0, 0, 0], undefined, [0, 0, Math.PI / 2]);
      add(shin, taper([0.22, 0.19], 0.14, 12), plush, [0, 0.06, 0]);
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * Math.PI * 2;
        add(shin, new THREE.ConeGeometry(0.04, rnd(0.1, 0.2), 4), plush, [Math.cos(a) * 0.19, -0.08, Math.sin(a) * 0.19], undefined, [Math.cos(a) * -0.15, 0, Math.sin(a) * 0.15]);
      }
      rod(shin, [0, -0.08, -0.06], [0, -0.5, -0.04], 0.055, metal);
      rod(shin, [0.07, -0.1, 0.05], [0.07, -0.5, 0.04], 0.04, metal);
      rod(shin, [-0.08, -0.14, 0.06], [-0.08, -0.32, 0.06], 0.07, brass, 0.07);
      rod(shin, [-0.08, -0.3, 0.06], [-0.08, -0.5, 0.06], 0.032, metal);
      for (let i = 0; i < 5; i++) add(shin, new THREE.TorusGeometry(0.058, 0.012, 5, 10), metal, [0.1, -0.2 - i * 0.05, 0.08], undefined, [Math.PI / 2, 0, 0]);
      if (hi) wire(shin, [0.0, -0.12, 0.1], 0.38, wireRed);
      if (hi) tufts(hip, plush, 40, [0, -0.28, 0], [0.26, 0.5, 0.26], { len: 0.075 });
    }
    // paw
    add(foot, sph(0.1, 8, 6), metal, [0, 0.0, 0]);
    add(foot, fluff(0.2, 0.012, 34 + side, 14, 10), plush, [0, 0.0, 0.14], [1.05, 0.5, 1.5]);
    for (let i = -1; i <= 1; i++) {
      add(foot, fluff(0.075, 0.008, 36 + i, 8, 6), plush, [i * 0.12, -0.01, 0.4 - Math.abs(i) * 0.04]);
      add(foot, new THREE.ConeGeometry(0.025, 0.14, 5), claw, [i * 0.12, -0.02, 0.5 - Math.abs(i) * 0.04], undefined, [Math.PI / 2 + 0.2, 0, 0]);
    }
    add(foot, sph(0.1, 8, 6), dark, [0, -0.07, 0.15], [1.3, 0.2, 1.3]);
    return { hip, shin, foot };
  };
  const lL = mkLeg(-1, false), lR = mkLeg(1, true);

  // soft fill so the silhouette reads even in the dark
  const fill = new THREE.PointLight(sk.fur === "#e6eaf6" ? "#dfe8ff" : "#ffcf9a", 1.6, 4, 2);
  fill.position.set(0, 2.4, 1.4);
  root.add(fill);

  bake(root);
  root.traverse((o) => { o.frustumCulled = false; });
  return {
    root, torso, head, jaw,
    armL: aL.sh, armR: aR.sh, foreL: aL.fore, foreR: aR.fore, handL: aL.hand, handR: aR.hand, fingersL: aL.fingers, fingersR: aR.fingers,
    legL: lL.hip, legR: lR.hip, shinL: lL.shin, shinR: lR.shin, footL: lL.foot, footR: lR.foot,
    earL, earR, browL, browR, eyeGroupL: eyeL, eyeGroupR: eyeR, lensRing, pupil, core, key, hat, wires,
    eyeLight, eye, anim: {},
  };
}
