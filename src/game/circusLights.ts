// @ts-nocheck -- procedural scenery; instanced buffers are created lazily
import * as THREE from "three";
import { MAP, S, WALL_H, COLS, ROWS, BIG_TOP } from "./circusMap";
import { buildPopcornCart } from "./props";

// ============================================================================
//  WILLOW CIRCUS — lighting & set dressing.
//  * four power zones (west / east / south / centre): every fuse box you repair floods its zone with
//    warm or neon light; all three together set the big top ablaze and wake the arena hatch
//  * cheap "fake" light: additive floor pools, halos, volumetric cones, emissive lanterns (+ bloom in postfx)
//  * a handful of real point lights per zone for the shadows & colour spill
//  * lots of new props so no corner looks like another: fire barrels, snowmen, a New Year tree, benches,
//    a fortune-teller wagon, balloons, hay, crates, ice patches, pine forest, searchlights, mirror ball …
// ============================================================================

const cx = (c: number) => (c + 0.5) * S;
const ZC = ["#ffd27a", "#5fe6dc", "#ff5fae", "#ffb457"]; // zone colours: centre, west, east, south
export type Zone = 1 | 2 | 3;
export const zoneOf = (c: number, r: number) => (r >= 20 ? 3 : c <= 15 ? 1 : c >= 26 ? 2 : 0);

function rng(seed: number) { return () => { seed |= 0; seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
function cv(w: number, h: number) { const c = document.createElement("canvas"); c.width = w; c.height = h; return [c, c.getContext("2d")!] as const; }
function ct(c: HTMLCanvasElement) { const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t; }
function glowTex() {
  const [c, g] = cv(128, 128), gr = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  gr.addColorStop(0, "rgba(255,255,255,1)"); gr.addColorStop(0.18, "rgba(255,255,255,0.55)"); gr.addColorStop(0.5, "rgba(255,255,255,0.12)"); gr.addColorStop(1, "rgba(255,255,255,0)");
  g.fillStyle = gr; g.fillRect(0, 0, 128, 128); return ct(c);
}
function poolTex() {
  const [c, g] = cv(128, 128), gr = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  gr.addColorStop(0, "rgba(255,255,255,0.95)"); gr.addColorStop(0.35, "rgba(255,255,255,0.45)"); gr.addColorStop(0.7, "rgba(255,255,255,0.12)"); gr.addColorStop(1, "rgba(255,255,255,0)");
  g.fillStyle = gr; g.fillRect(0, 0, 128, 128); return ct(c);
}
function beamTex() {
  const [c, g] = cv(8, 128), gr = g.createLinearGradient(0, 0, 0, 128);
  gr.addColorStop(0, "#ffffff"); gr.addColorStop(0.35, "#777"); gr.addColorStop(1, "#000");
  g.fillStyle = gr; g.fillRect(0, 0, 8, 128); const t = new THREE.CanvasTexture(c); return t;
}
function flameTex() {
  const [c, g] = cv(64, 128);
  const gr = g.createRadialGradient(32, 92, 2, 32, 82, 56);
  gr.addColorStop(0, "rgba(255,250,200,1)"); gr.addColorStop(0.3, "rgba(255,180,50,0.9)"); gr.addColorStop(0.7, "rgba(230,70,10,0.35)"); gr.addColorStop(1, "rgba(120,20,0,0)");
  g.fillStyle = gr; g.beginPath(); g.moveTo(32, 2); g.bezierCurveTo(60, 50, 64, 90, 32, 124); g.bezierCurveTo(0, 90, 4, 50, 32, 2); g.fill();
  return ct(c);
}
function woodTex(base = "#5a3a22") {
  const [c, g] = cv(128, 128); g.fillStyle = base; g.fillRect(0, 0, 128, 128);
  for (let y = 0; y < 128; y += 16) { g.fillStyle = "rgba(0,0,0,0.5)"; g.fillRect(0, y, 128, 1.5); for (let i = 0; i < 26; i++) { g.fillStyle = `rgba(255,220,170,${Math.random() * 0.08})`; g.fillRect(Math.random() * 128, y + Math.random() * 15, 10 + Math.random() * 40, 1); } }
  const t = ct(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; return t;
}
const std = (color: string, o = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.8, ...o });

export interface LightsOpts { lite: boolean; level: "low" | "medium" | "high" }

export function createCircusLights(scene: THREE.Scene, o: LightsOpts) {
  const R = rng(1987);
  const root = new THREE.Group(); scene.add(root);
  const anim: ((t: number, dt: number, p: THREE.Vector3) => void)[] = [];
  const colliders: any[] = [];
  const free = (c: number, r: number) => MAP[r]?.[c] === ".";
  const circle = (x: number, z: number, r: number) => colliders.push({ x, z, ry: 0, hx: 0, hz: 0, ox: 0, oz: 0, r });
  const glow = glowTex(), pool = poolTex(), beam = beamTex();
  const dummy = new THREE.Object3D();

  // ---------------------------------------------------------------- zone state
  const lvl = [0.5, 0.16, 0.16, 0.16], on = [false, false, false, false], surge = [0, 0, 0, 0];
  let full = false;
  const poolsZ: [number, number, number][][] = [[], [], [], []];
  const halosZ: THREE.Vector3[][] = [[], [], [], []];
  const bulbsZ: THREE.Vector3[][] = [[], [], [], []];
  const beamsZ: [number, number, number, number][][] = [[], [], [], []];
  const lightsZ: { l: THREE.PointLight; base: number }[][] = [[], [], [], []];
  const cores = ZC.map((c) => new THREE.MeshBasicMaterial({ color: c, toneMapped: false }));
  const addLamp = (z: number, x: number, y: number, zz: number, p: { pool?: number; halo?: boolean; beam?: number; bulb?: boolean } = {}) => {
    if (p.pool) poolsZ[z].push([x, zz, p.pool]);
    if (p.halo !== false) halosZ[z].push(new THREE.Vector3(x, y, zz));
    if (p.beam) beamsZ[z].push([x, y, zz, p.beam]);
    if (p.bulb) bulbsZ[z].push(new THREE.Vector3(x, y, zz));
  };
  const addLight = (z: number, x: number, y: number, zz: number, base: number, dist = 18, col?: string) => {
    if (o.lite || o.level === "low") return;
    const l = new THREE.PointLight(col ?? ZC[z], 0, dist, 1.7); l.position.set(x, y, zz); root.add(l); lightsZ[z].push({ l, base });
  };

  // ---------------------------------------------------------------- 1. wall lanterns on every fence / facade
  const DIRS = [[0, 1], [0, -1], [1, 0], [-1, 0]];
  const lanternPos: { p: THREE.Vector3; ry: number }[] = [];
  const drifts: THREE.Matrix4[] = [];
  for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) {
    if (!"#%B".includes(MAP[r][c])) continue;
    for (const [dc, dr] of DIRS) {
      const n = MAP[r + dr]?.[c + dc];
      if (n !== "." && n !== ",") continue;
      const outdoor = n === ".";
      const h = (c * 7 + r * 13 + dc * 3 + dr * 5) & 7;
      const lamp = outdoor ? h % 4 === 0 : h % 3 === 0;
      const zn = zoneOf(c + dc, r + dr);
      if (lamp) {
        const x = cx(c) + dc * (S / 2 + 0.13), z = cx(r) + dr * (S / 2 + 0.13);
        lanternPos.push({ p: new THREE.Vector3(x, 2.7, z), ry: Math.atan2(dc, dr) });
        addLamp(zn, x, 2.7, z, { pool: outdoor ? 4.2 : 3.2, bulb: false });
      } else if (outdoor && h === 5 && R() < 0.8) {
        dummy.position.set(cx(c) + dc * (S / 2 + 0.1) + (R() - 0.5) * 1.4 * Math.abs(dr), 0.12, cx(r) + dr * (S / 2 + 0.1) + (R() - 0.5) * 1.4 * Math.abs(dc));
        dummy.scale.set(1.2 + R(), 0.35 + R() * 0.3, 0.8 + R() * 0.5); dummy.rotation.set(0, R() * 3, 0); dummy.updateMatrix(); drifts.push(dummy.matrix.clone());
      }
      break;
    }
  }
  dummy.scale.set(1, 1, 1); dummy.rotation.set(0, 0, 0);
  {
    const body = new THREE.InstancedMesh(new THREE.BoxGeometry(0.2, 0.34, 0.2), std("#1c1816", { metalness: 0.7, roughness: 0.5 }), lanternPos.length);
    const arm = new THREE.InstancedMesh(new THREE.BoxGeometry(0.05, 0.05, 0.26), std("#1c1816", { metalness: 0.7 }), lanternPos.length);
    const capM = new THREE.InstancedMesh(new THREE.ConeGeometry(0.17, 0.12, 4), std("#2a2220", { metalness: 0.6 }), lanternPos.length);
    lanternPos.forEach(({ p, ry }, i) => {
      dummy.position.copy(p); dummy.rotation.set(0, ry, 0); dummy.updateMatrix(); body.setMatrixAt(i, dummy.matrix);
      dummy.position.set(p.x - Math.sin(ry) * 0.12, p.y + 0.02, p.z - Math.cos(ry) * 0.12); dummy.updateMatrix(); arm.setMatrixAt(i, dummy.matrix);
      dummy.position.copy(p).y += 0.22; dummy.rotation.set(0, ry + Math.PI / 4, 0); dummy.updateMatrix(); capM.setMatrixAt(i, dummy.matrix);
    });
    root.add(body, arm, capM);
    // bulbs per zone (colour changes with power)
    const perZone: THREE.Vector3[][] = [[], [], [], []];
    lanternPos.forEach(({ p }) => perZone[zoneOf(Math.floor(p.x / S), Math.floor(p.z / S))].push(p));
    perZone.forEach((arr, z) => arr.forEach((p) => bulbsZ[z].push(p.clone())));
    const dm = new THREE.InstancedMesh(new THREE.SphereGeometry(0.1, 8, 6), std("#1a1a1a", { roughness: 1 }), drifts.length);
    dm.material = std("#e8eef8", { roughness: 0.95, emissive: "#1a2438", emissiveIntensity: 0.6 });
    drifts.forEach((m, i) => dm.setMatrixAt(i, m)); dm.scale.setScalar(1); root.add(dm);
    dm.geometry.scale(4, 4, 4);
  }

  // ---------------------------------------------------------------- 2. victorian lamp posts
  const ironM = std("#1f1c1b", { metalness: 0.8, roughness: 0.45 });
  const postSpots: [number, number][] = [[17, 22], [22, 22], [17, 26], [22, 26], [10, 23], [30, 23], [5, 9], [10, 9], [30, 9], [35, 9], [13, 5], [5, 20], [34, 20], [9, 28], [31, 28]];
  const postWorld: [number, number][] = [[12, 27.35], [27, 27.35], [92, 27.35], [106, 27.35], [30, 86.65], [45, 86.65], [75, 86.65], [90, 86.65], [116.65, 66], [116.65, 80], [3.35, 72], [66, 3.35], [75, 3.35]];
  const lampPost = (x: number, z: number, withModel: boolean) => {
    const zn = zoneOf(Math.floor(x / S), Math.floor(z / S));
    if (withModel) {
      const g = new THREE.Group(); g.position.set(x, 0, z); root.add(g);
      const base = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.28, 0.5, 10), ironM); base.position.y = 0.25; g.add(base);
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.085, 3.6, 8), ironM); pole.position.y = 2.1; g.add(pole);
      const collar = new THREE.Mesh(new THREE.TorusGeometry(0.09, 0.025, 6, 12), ironM); collar.rotation.x = Math.PI / 2; collar.position.y = 1.2; g.add(collar);
      const cage = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.2, 0.5, 6, 1, true), new THREE.MeshStandardMaterial({ color: "#fff2d0", transparent: true, opacity: 0.25, roughness: 0.1, side: THREE.DoubleSide })); cage.position.y = 4.1; g.add(cage);
      const core = new THREE.Mesh(new THREE.SphereGeometry(0.15, 10, 8), cores[zn]); core.position.y = 4.1; g.add(core);
      const hat = new THREE.Mesh(new THREE.ConeGeometry(0.4, 0.3, 6), ironM); hat.position.y = 4.5; g.add(hat);
      const fin = new THREE.Mesh(new THREE.SphereGeometry(0.05, 6, 6), ironM); fin.position.y = 4.72; g.add(fin);
      circle(x, z, 0.3);
    }
    addLamp(zn, x, 4.1, z, { pool: 7.5, beam: 3.8 });
  };
  for (const [c, r] of postSpots) if (free(c, r)) lampPost(cx(c), cx(r), true);
  for (const [x, z] of postWorld) lampPost(x, z, false);

  // ---------------------------------------------------------------- 3. glowing set pieces (always lit)
  const flameT = flameTex();
  const flameMat = new THREE.MeshBasicMaterial({ map: flameT, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, toneMapped: false });
  const fires: { g: THREE.Group; l: THREE.PointLight | null; planes: THREE.Mesh[]; seed: number }[] = [];
  const fireBarrel = (c: number, r: number, withLight: boolean) => {
    if (!free(c, r)) return;
    const x = cx(c), z = cx(r), g = new THREE.Group(); g.position.set(x, 0, z); root.add(g);
    const tex = woodTex("#3a2a22");
    const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.36, 0.95, 16, 1, true), std("#4a4440", { map: tex, metalness: 0.75, roughness: 0.55, side: THREE.DoubleSide })); barrel.position.y = 0.48; g.add(barrel);
    for (const y of [0.18, 0.5, 0.82]) { const ring = new THREE.Mesh(new THREE.TorusGeometry(0.4 - (y < 0.3 ? 0.04 : 0), 0.02, 6, 16), ironM); ring.rotation.x = Math.PI / 2; ring.position.y = y; g.add(ring); }
    const coals = new THREE.Mesh(new THREE.CircleGeometry(0.38, 14), new THREE.MeshBasicMaterial({ color: "#ff6a1a", toneMapped: false })); coals.rotation.x = -Math.PI / 2; coals.position.y = 0.82; g.add(coals);
    const planes: THREE.Mesh[] = [];
    for (let i = 0; i < 3; i++) { const p = new THREE.Mesh(new THREE.PlaneGeometry(0.9, 1.5), flameMat); p.position.y = 1.4; p.rotation.y = (i / 3) * Math.PI; g.add(p); planes.push(p); }
    let l = null;
    if (withLight && !o.lite && o.level !== "low") { l = new THREE.PointLight("#ff8a3a", 18, 16, 1.6); l.position.set(0, 1.5, 0); g.add(l); }
    circle(x, z, 0.6);
    poolsZ[0].push([x, z, 6.5]); halosZ[0].push(new THREE.Vector3(x, 1.5, z));
    fires.push({ g, l, planes, seed: R() * 9 });
  };
  fireBarrel(17, 28, true); fireBarrel(24, 28, true);
  fireBarrel(8, 20, false); fireBarrel(31, 20, false); fireBarrel(36, 10, false); fireBarrel(3, 9, false);
  // embers
  const EM = 90, emg = new THREE.BufferGeometry(), emBase = [] as number[];
  const emPos = new Float32Array(EM * 3);
  for (let i = 0; i < EM; i++) emBase.push(R() * fires.length | 0, R(), 0.4 + R() * 0.8, R() * 6.28);
  emg.setAttribute("position", new THREE.BufferAttribute(emPos, 3));
  const embers = new THREE.Points(emg, new THREE.PointsMaterial({ map: glow, size: 0.14, color: "#ff9a40", transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false }));
  embers.frustumCulled = false; root.add(embers);

  // snowmen
  const snowM = std("#f0f4fa", { roughness: 0.95, emissive: "#1c2640", emissiveIntensity: 0.5 });
  const snowman = (c: number, r: number, ry: number) => {
    if (!free(c, r)) return;
    const g = new THREE.Group(); g.position.set(cx(c), 0, cx(r)); g.rotation.y = ry; root.add(g);
    for (const [rad, y] of [[0.55, 0.5], [0.4, 1.28], [0.28, 1.84]]) { const s = new THREE.Mesh(new THREE.SphereGeometry(rad, 16, 12), snowM); s.position.y = y; g.add(s); }
    const coal = std("#0a0a0a"); for (const sx of [-1, 1]) { const e = new THREE.Mesh(new THREE.SphereGeometry(0.035, 6, 6), coal); e.position.set(sx * 0.09, 1.9, 0.25); g.add(e); }
    for (let i = 0; i < 4; i++) { const b = new THREE.Mesh(new THREE.SphereGeometry(0.03, 6, 6), coal); b.position.set(0, 1.4 - i * 0.14, 0.38); g.add(b); }
    const nose = new THREE.Mesh(new THREE.ConeGeometry(0.04, 0.3, 8), std("#e87a1c")); nose.rotation.x = Math.PI / 2; nose.position.set(0, 1.84, 0.34); g.add(nose);
    const brim = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.3, 0.03, 14), coal); brim.position.y = 2.06; g.add(brim);
    const top = new THREE.Mesh(new THREE.CylinderGeometry(0.19, 0.19, 0.3, 14), coal); top.position.y = 2.21; g.add(top);
    const band = new THREE.Mesh(new THREE.CylinderGeometry(0.195, 0.195, 0.06, 14), std("#a01828")); band.position.y = 2.12; g.add(band);
    const scarf = new THREE.Mesh(new THREE.TorusGeometry(0.27, 0.07, 8, 16), std("#c01a2a", { roughness: 1 })); scarf.rotation.x = Math.PI / 2 + 0.2; scarf.position.y = 1.62; g.add(scarf);
    for (const sx of [-1, 1]) { const arm = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.02, 0.8, 5), std("#3a2a1a")); arm.position.set(sx * 0.55, 1.4, 0); arm.rotation.z = -sx * 1.0; g.add(arm); }
    circle(cx(c), cx(r), 0.6);
    // someone has given it a second, wrong smile
    const grin = new THREE.Mesh(new THREE.TorusGeometry(0.08, 0.012, 4, 10, Math.PI), coal); grin.rotation.z = Math.PI; grin.position.set(0, 1.76, 0.26); g.add(grin);
  };
  snowman(25, 27, 3.4); snowman(14, 26, 0.5); snowman(3, 21, 1.2); snowman(36, 21, -0.8);

  // New Year tree with colour-cycling lights
  {
    const c = 25, r = 24;
    if (free(c, r)) {
      const x = cx(c), z = cx(r), g = new THREE.Group(); g.position.set(x, 0, z); root.add(g);
      const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.3, 1, 8), std("#3a2412")); trunk.position.y = 0.5; g.add(trunk);
      const leaf = std("#0f3a22", { roughness: 1, emissive: "#041a0c", emissiveIntensity: 0.6 }), snow = std("#e6eef8", { roughness: 1, emissive: "#202c48", emissiveIntensity: 0.5 });
      for (let i = 0; i < 5; i++) {
        const rad = 1.7 - i * 0.28, h = 1.4, y = 1.1 + i * 0.95;
        const cone = new THREE.Mesh(new THREE.ConeGeometry(rad, h, 12), leaf); cone.position.y = y + h / 2; g.add(cone);
        const cap = new THREE.Mesh(new THREE.ConeGeometry(rad * 0.62, h * 0.4, 12), snow); cap.position.y = y + h * 0.86; g.add(cap);
      }
      const star = new THREE.Mesh(new THREE.OctahedronGeometry(0.28), new THREE.MeshBasicMaterial({ color: "#ffe28a", toneMapped: false })); star.position.y = 6.2; g.add(star);
      const orn = new THREE.InstancedMesh(new THREE.SphereGeometry(0.1, 8, 6), new THREE.MeshBasicMaterial({ toneMapped: false }), 46);
      const pal = ["#ff3a4a", "#ffd23a", "#4ab0ff", "#7dff6a", "#ff7ad9"].map((q) => new THREE.Color(q).multiplyScalar(2));
      const op: THREE.Vector3[] = [];
      for (let i = 0; i < 46; i++) {
        const t = i / 46, y = 1.4 + t * 4.2, rad = (1.6 - t * 1.35) * 0.92, a = t * 24;
        dummy.position.set(Math.cos(a) * rad, y, Math.sin(a) * rad); dummy.updateMatrix(); orn.setMatrixAt(i, dummy.matrix); orn.setColorAt(i, pal[i % 5]); op.push(dummy.position.clone());
      }
      g.add(orn);
      const tl = (!o.lite && o.level !== "low") ? new THREE.PointLight("#ff4a4a", 16, 14, 1.6) : null; if (tl) { tl.position.set(0, 3, 0); g.add(tl); }
      poolsZ[0].push([x, z, 6]); halosZ[0].push(new THREE.Vector3(x, 6.2, z), ...op.filter((_, i) => i % 3 === 0).map((p) => new THREE.Vector3(x + p.x, p.y, z + p.z)));
      circle(x, z, 1.2);
      let k = 0;
      anim.push((t) => {
        if (tl) { tl.color.set(pal[Math.floor(t * 0.7) % 5]).multiplyScalar(0.5); tl.intensity = 14 + Math.sin(t * 3) * 3; }
        const f = Math.floor(t * 3); if (f === k) return; k = f;
        for (let i = 0; i < 46; i++) orn.setColorAt(i, pal[(i + f) % 5]); orn.instanceColor.needsUpdate = true;
        star.rotation.y = t;
      });
    }
  }

  // benches, crates, hay, popcorn cart
  const wood = std("#ffffff", { map: woodTex("#7a5634"), roughness: 0.9 });
  const bench = (c: number, r: number, ry: number) => {
    if (!free(c, r)) return;
    const g = new THREE.Group(); g.position.set(cx(c), 0, cx(r)); g.rotation.y = ry; root.add(g);
    const seat = new THREE.Mesh(new THREE.BoxGeometry(1.7, 0.08, 0.5), wood); seat.position.y = 0.5; g.add(seat);
    const back = new THREE.Mesh(new THREE.BoxGeometry(1.7, 0.4, 0.07), wood); back.position.set(0, 0.85, -0.22); back.rotation.x = -0.15; g.add(back);
    for (const sx of [-0.75, 0.75]) { const leg = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.5, 0.5), ironM); leg.position.set(sx, 0.25, 0); g.add(leg); }
    const sn = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.06, 0.4), snowM); sn.position.set(0, 0.57, 0.02); g.add(sn);
    circle(cx(c), cx(r), 0.9);
  };
  bench(15, 24, 0); bench(23, 21, Math.PI); bench(10, 27, 0.2); bench(30, 21, -0.4); bench(6, 22, 3.14);
  const crateStack = (c: number, r: number, ry: number) => {
    if (!free(c, r)) return;
    const g = new THREE.Group(); g.position.set(cx(c), 0, cx(r)); g.rotation.y = ry; root.add(g);
    const crateM = std("#ffffff", { map: woodTex("#8a6638"), roughness: 0.95 });
    for (const [x, y, z, s] of [[0, 0.35, 0, 0.7], [0.8, 0.3, 0.1, 0.6], [0.1, 1.0, 0.0, 0.6], [-0.7, 0.3, 0.3, 0.6]]) { const b = new THREE.Mesh(new THREE.BoxGeometry(s, s, s), crateM); b.position.set(x, y, z); b.rotation.y = R() * 0.5; g.add(b); }
    const sn = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.07, 0.7), snowM); sn.position.set(0.1, 1.33, 0); g.add(sn);
    circle(cx(c), cx(r), 1.2);
  };
  crateStack(3, 23, 0.4); crateStack(36, 28, -0.3); crateStack(26, 28, 0.2); crateStack(12, 21, 1.0);
  const hay = (c: number, r: number) => {
    if (!free(c, r)) return;
    const g = new THREE.Group(); g.position.set(cx(c), 0, cx(r)); root.add(g);
    const [hc, hx] = cv(64, 64); hx.fillStyle = "#b8923c"; hx.fillRect(0, 0, 64, 64);
    for (let i = 0; i < 400; i++) { hx.fillStyle = `hsl(${40 + R() * 12},${50 + R() * 20}%,${35 + R() * 30}%)`; hx.fillRect(R() * 64, R() * 64, 1 + R() * 8, 1); }
    const ht = ct(hc); ht.wrapS = ht.wrapT = THREE.RepeatWrapping;
    const m = std("#c0a050", { map: ht, roughness: 1 });
    for (const [x, y, z, ry] of [[0, 0.45, 0, 0.3], [1.0, 0.45, 0.2, -0.2], [0.4, 1.3, 0.1, 0.1]]) { const b = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.5, 0.9, 14), m); b.rotation.z = Math.PI / 2; b.rotation.y = ry; b.position.set(x, y, z); g.add(b); }
    const sn = new THREE.Mesh(new THREE.BoxGeometry(0.8, 0.05, 0.8), snowM); sn.position.set(0.4, 1.8, 0.1); sn.scale.set(1, 1, 0.5); g.add(sn);
    circle(cx(c), cx(r), 1.1);
  };
  hay(5, 28); hay(10, 24); hay(34, 24);
  if (free(27, 26)) { const pc = buildPopcornCart(); pc.position.set(cx(27), 0, cx(26)); pc.rotation.y = 2.4; root.add(pc); circle(cx(27), cx(26), 0.9); addLamp(3, cx(27), 1.7, cx(26), { pool: 4 }); }
  if (free(13, 28)) { const pc = buildPopcornCart(); pc.position.set(cx(13), 0, cx(28)); pc.rotation.y = -0.3; root.add(pc); circle(cx(13), cx(28), 0.9); addLamp(3, cx(13), 1.7, cx(28), { pool: 4 }); }

  // fortune-teller wagon
  {
    const c = 14, r = 22;
    if (free(c, r)) {
      const g = new THREE.Group(); g.position.set(cx(c), 0, cx(r)); g.rotation.y = -0.5; root.add(g);
      const [sc, sg] = cv(512, 128); sg.fillStyle = "#2a0d4a"; sg.fillRect(0, 0, 512, 128); sg.strokeStyle = "#e0b040"; sg.lineWidth = 8; sg.strokeRect(10, 10, 492, 108);
      sg.fillStyle = "#f0cc60"; sg.font = "bold 62px Georgia, serif"; sg.textAlign = "center"; sg.textBaseline = "middle"; sg.fillText("MADAME ZORA", 256, 68);
      const st = ct(sc);
      const body = new THREE.Mesh(new THREE.BoxGeometry(2.4, 1.9, 1.7), std("#3a1060", { roughness: 0.7 })); body.position.y = 1.35; g.add(body);
      const roofM = new THREE.Mesh(new THREE.CylinderGeometry(1.0, 1.0, 2.6, 16, 1, false, 0, Math.PI), std("#5a1a8a", { roughness: 0.6 })); roofM.rotation.z = Math.PI / 2; roofM.rotation.y = Math.PI / 2; roofM.position.y = 2.3; roofM.scale.set(1, 1, 0.85); g.add(roofM);
      const sign = new THREE.Mesh(new THREE.PlaneGeometry(1.9, 0.48), new THREE.MeshBasicMaterial({ map: st, toneMapped: false })); sign.position.set(0, 2.55, 0.87); g.add(sign);
      const win = new THREE.Mesh(new THREE.PlaneGeometry(1.1, 0.8), new THREE.MeshBasicMaterial({ color: "#8a50ff", toneMapped: false })); win.position.set(0, 1.5, 0.86); g.add(win);
      const ball = new THREE.Mesh(new THREE.SphereGeometry(0.2, 16, 12), new THREE.MeshBasicMaterial({ color: "#d8c0ff", toneMapped: false })); ball.position.set(0, 1.2, 1.2); g.add(ball);
      const stand = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.17, 0.16, 10), std("#c8a040", { metalness: 0.8, roughness: 0.3 })); stand.position.set(0, 1.0, 1.2); g.add(stand);
      const table = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.08, 0.6), wood); table.position.set(0, 0.95, 1.2); g.add(table);
      for (const sx of [-1, 1]) { const w = new THREE.Mesh(new THREE.TorusGeometry(0.45, 0.06, 6, 14), std("#6a4a20")); w.position.set(sx * 1.2, 0.5, 0); w.rotation.y = Math.PI / 2; g.add(w); }
      const wp = new THREE.Vector3(cx(c) + Math.sin(-0.5) * 1.2, 1.2, cx(r) + Math.cos(-0.5) * 1.2);
      poolsZ[0].push([wp.x, wp.z, 5]); halosZ[0].push(wp.clone(), new THREE.Vector3(cx(c), 1.5, cx(r)));
      if (!o.lite && o.level !== "low") { const l = new THREE.PointLight("#9a60ff", 10, 10, 1.7); l.position.set(wp.x, 1.5, wp.z); root.add(l); anim.push((t) => { l.intensity = 9 + Math.sin(t * 2.3) * 2 + (Math.random() < 0.02 ? -6 : 0); }); }
      circle(cx(c), cx(r), 1.4);
    }
  }

  // tethered balloons
  {
    const balloons: THREE.Vector3[] = [], base: THREE.Vector3[] = [];
    const colors = ["#e8283a", "#f0c030", "#2a6ae0", "#30b050", "#e050c0", "#f0f0f0"];
    for (const [c, r] of [[12, 21], [26, 21], [3, 26], [36, 25], [20, 20]] as const) {
      const b = new THREE.Vector3(cx(c), 0.9, cx(r)); for (let i = 0; i < 9; i++) { balloons.push(new THREE.Vector3(b.x + (R() - 0.5) * 1.2, 3.0 + R() * 1.8, b.z + (R() - 0.5) * 1.2)); base.push(b); }
    }
    const bm = new THREE.InstancedMesh(new THREE.SphereGeometry(0.3, 14, 12), std("#fff", { roughness: 0.25, metalness: 0.1, emissive: "#222", emissiveIntensity: 0.4 }), balloons.length);
    balloons.forEach((p, i) => bm.setColorAt(i, new THREE.Color(colors[i % 6])));
    root.add(bm);
    const strings = new THREE.LineSegments(new THREE.BufferGeometry(), new THREE.LineBasicMaterial({ color: "#c8c8d0", transparent: true, opacity: 0.6 })); root.add(strings);
    const sp = new Float32Array(balloons.length * 6); strings.geometry.setAttribute("position", new THREE.BufferAttribute(sp, 3));
    strings.frustumCulled = false; bm.frustumCulled = false;
    anim.push((t) => {
      balloons.forEach((p, i) => {
        const y = p.y + Math.sin(t * 0.8 + i) * 0.18, x = p.x + Math.sin(t * 0.5 + i * 2) * 0.22, z = p.z + Math.cos(t * 0.45 + i) * 0.22;
        dummy.position.set(x, y, z); dummy.scale.set(1, 1.2, 1); dummy.updateMatrix(); bm.setMatrixAt(i, dummy.matrix);
        sp.set([base[i].x, base[i].y, base[i].z, x, y - 0.35, z], i * 6);
      });
      dummy.scale.set(1, 1, 1); bm.instanceMatrix.needsUpdate = true; strings.geometry.attributes.position.needsUpdate = true;
    });
  }

  // paper-lantern strings over the plaza
  {
    const pts: THREE.Vector3[] = [];
    const strand = (x1: number, z1: number, x2: number, z2: number, y: number) => { const n = Math.round(Math.hypot(x2 - x1, z2 - z1) / 1.3); for (let i = 0; i <= n; i++) { const t = i / n; pts.push(new THREE.Vector3(x1 + (x2 - x1) * t, y - Math.sin(t * Math.PI) * 0.7, z1 + (z2 - z1) * t)); } };
    strand(cx(2), cx(24.6), cx(15), cx(24.6), 3.6); strand(cx(24), cx(24.6), cx(37), cx(24.6), 3.6); strand(cx(2), cx(19.6), cx(14), cx(19.6), 3.4); strand(cx(25), cx(19.6), cx(37), cx(19.6), 3.4);
    const lm = new THREE.InstancedMesh(new THREE.SphereGeometry(0.2, 10, 8), new THREE.MeshBasicMaterial({ toneMapped: false }), pts.length);
    const pal = ["#ff5a3a", "#ffd04a", "#ff8a2a", "#ff4a7a", "#ffe08a"].map((q) => new THREE.Color(q).multiplyScalar(1.7));
    pts.forEach((p, i) => { dummy.position.copy(p); dummy.scale.set(1, 1.25, 1); dummy.updateMatrix(); lm.setMatrixAt(i, dummy.matrix); lm.setColorAt(i, pal[i % 5]); });
    dummy.scale.set(1, 1, 1); root.add(lm);
    for (let i = 0; i < pts.length; i += 2) halosZ[zoneOf(Math.floor(pts[i].x / S), Math.floor(pts[i].z / S))].push(pts[i]);
    for (let i = 0; i < pts.length; i += 5) poolsZ[3].push([pts[i].x, pts[i].z, 3.2]);
  }

  // ice patches that mirror the lamps
  {
    const cells: [number, number][] = [];
    for (let r = 20; r < 29; r++) for (let c = 1; c < 39; c++) if (free(c, r)) cells.push([c, r]);
    const m = new THREE.MeshStandardMaterial({ color: "#a8c4e8", roughness: 0.04, metalness: 0.2, transparent: true, opacity: 0.55, polygonOffset: true, polygonOffsetFactor: -6, polygonOffsetUnits: -6, envMapIntensity: 1.5 });
    for (let i = 0; i < 16 && cells.length; i++) {
      const [c, r] = cells.splice((R() * cells.length) | 0, 1)[0];
      const p = new THREE.Mesh(new THREE.CircleGeometry(1 + R() * 1.6, 20), m);
      p.rotation.x = -Math.PI / 2; p.rotation.z = R() * 3; p.scale.set(1, 0.6 + R() * 0.5, 1); p.position.set(cx(c) + (R() - 0.5) * 2, 0.04, cx(r) + (R() - 0.5) * 2); root.add(p);
    }
  }

  // ---------------------------------------------------------------- 4. pine forest beyond the fence
  {
    const W = COLS * S, D = ROWS * S, spots: [number, number, number][] = [];
    let tries = 0;
    while (spots.length < 90 && tries++ < 900) {
      const x = -34 + R() * (W + 68), z = -34 + R() * (D + 68);
      if (x > -7 && x < W + 7 && z > -7 && z < D + 7) continue;
      if (spots.some(([a, b]) => Math.hypot(a - x, b - z) < 4.2)) continue;
      spots.push([x, z, 0.8 + R() * 0.9]);
    }
    const mkIm = (geo: THREE.BufferGeometry, mat: THREE.Material) => new THREE.InstancedMesh(geo, mat, spots.length);
    const leafM = std("#0c2a1c", { roughness: 1, emissive: "#03100a", emissiveIntensity: 0.8 }), capM = std("#dfe8f6", { roughness: 1, emissive: "#1a2540", emissiveIntensity: 0.6 });
    const trunk = mkIm(new THREE.CylinderGeometry(0.25, 0.38, 3, 6), std("#2a1a10"));
    const layers = [[3.2, 3.4, 2.6], [2.5, 2.8, 4.6], [1.8, 2.4, 6.4], [1.1, 2.0, 8.0]].map(([rad, h, y]) => [mkIm(new THREE.ConeGeometry(rad, h, 8), leafM), mkIm(new THREE.ConeGeometry(rad * 0.7, h * 0.55, 8), capM), rad, h, y] as const);
    spots.forEach(([x, z, s], i) => {
      dummy.rotation.set(0, R() * 6, 0); dummy.scale.setScalar(s); dummy.position.set(x, 1.5 * s, z); dummy.updateMatrix(); trunk.setMatrixAt(i, dummy.matrix);
      for (const [lm, cm, , h, y] of layers) {
        dummy.position.set(x, (y + h / 2 - 0.4) * s, z); dummy.updateMatrix(); lm.setMatrixAt(i, dummy.matrix);
        dummy.position.set(x, (y + h * 0.75 - 0.4) * s, z); dummy.updateMatrix(); cm.setMatrixAt(i, dummy.matrix);
      }
    });
    dummy.scale.setScalar(1); dummy.rotation.set(0, 0, 0);
    root.add(trunk); for (const [a, b] of layers) root.add(a, b);
  }

  // ---------------------------------------------------------------- 5. searchlights sweeping the sky
  const beamMats: THREE.MeshBasicMaterial[] = [];
  const searchlights: THREE.Group[] = [];
  for (const [x, z, col] of [[-16, 38, "#9fd8ff"], [136, 54, "#ffd8a0"], [60, 106, "#ffa0d8"]] as const) {
    const g = new THREE.Group(); g.position.set(x, 0, z); root.add(g);
    const geo = new THREE.ConeGeometry(11, 150, 24, 1, true); geo.translate(0, -75, 0);
    const mat = new THREE.MeshBasicMaterial({ map: beam, color: col, transparent: true, opacity: 0.05, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: false, toneMapped: false });
    const m = new THREE.Mesh(geo, mat); m.rotation.x = Math.PI; g.add(m); beamMats.push(mat); searchlights.push(g);
    const lamp = new THREE.Mesh(new THREE.CylinderGeometry(0.8, 1.1, 1.4, 12), ironM); lamp.position.y = 0.7; g.add(lamp);
  }

  // ---------------------------------------------------------------- 6. the arena: rig, spot cans, mirror ball, hatch
  const TC = new THREE.Vector3(BIG_TOP.c * S, 0, BIG_TOP.r * S);
  const T = new THREE.Group(); T.position.copy(TC); root.add(T);
  const rigY = 10.2;
  const ring = new THREE.Mesh(new THREE.TorusGeometry(9, 0.12, 8, 48), ironM); ring.rotation.x = Math.PI / 2; ring.position.y = rigY; T.add(ring);
  const cans: { lens: THREE.MeshBasicMaterial; cone: THREE.Mesh; col: THREE.Color }[] = [];
  const canCols = ["#fff0d0", "#ff4a6a", "#4ac8ff", "#ffd05a", "#b06aff", "#fff0d0", "#5aff9a", "#ff8a3a"];
  const hang: THREE.Vector3[] = [];
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2, px = Math.sin(a) * 9, pz = Math.cos(a) * 9;
    const can = new THREE.Group(); can.position.set(px, rigY - 0.35, pz); T.add(can);
    const body = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.2, 0.6, 10), std("#1a1a1c", { metalness: 0.8, roughness: 0.4 })); can.add(body);
    const lens = new THREE.MeshBasicMaterial({ color: canCols[i], toneMapped: false });
    const lm = new THREE.Mesh(new THREE.CircleGeometry(0.24, 12), lens); lm.rotation.x = Math.PI / 2; lm.position.y = -0.31; can.add(lm);
    const target = new THREE.Vector3(Math.sin(a + 0.35) * 3.5, 0.1, Math.cos(a + 0.35) * 3.5), from = can.position.clone().setY(rigY - 0.6), len = from.distanceTo(target);
    const geo = new THREE.ConeGeometry(2.0, len, 20, 1, true); geo.translate(0, -len / 2, 0);
    const cone = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ map: beam, color: canCols[i], transparent: true, opacity: 0.0, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, toneMapped: false }));
    cone.position.copy(from); cone.quaternion.setFromUnitVectors(new THREE.Vector3(0, -1, 0), target.clone().sub(from).normalize());
    T.add(cone); cans.push({ lens, cone, col: new THREE.Color(canCols[i]) });
    hang.push(new THREE.Vector3(px, rigY, pz), new THREE.Vector3(px * 0.2, rigY + 3.4, pz * 0.2));
  }
  T.add(new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(hang), new THREE.LineBasicMaterial({ color: "#6a5a48" })));
  // mirror ball
  const ball = new THREE.Mesh(new THREE.IcosahedronGeometry(0.85, 2), new THREE.MeshStandardMaterial({ color: "#d8e0e8", metalness: 1, roughness: 0.08, flatShading: true, envMapIntensity: 2.2 }));
  ball.position.y = 8.2; T.add(ball);
  const cord = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 3, 4), ironM); cord.position.y = 9.9; T.add(cord);
  const sparkN = 160, sg = new THREE.BufferGeometry(); const spos = new Float32Array(sparkN * 3); sg.setAttribute("position", new THREE.BufferAttribute(spos, 3));
  const sparkles = new THREE.Points(sg, new THREE.PointsMaterial({ map: glow, size: 0.5, color: "#ffffff", transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false, vertexColors: false }));
  sparkles.frustumCulled = false; T.add(sparkles);
  const sparkSeed = Array.from({ length: sparkN }, () => [R() * 6.28, 0.4 + R() * 3.6, 8 + R() * 8.6, R() * 6.28]);
  // arena key light
  const arenaLights: { l: THREE.PointLight; base: number }[] = [];
  if (!o.lite && o.level !== "low") { const l = new THREE.PointLight("#ffd9a0", 0, 34, 1.5); l.position.set(TC.x, 6.5, TC.z); root.add(l); arenaLights.push({ l, base: 70 }); }

  // the hatch under the golden star
  const hatch = (() => {
    const g = new THREE.Group(); g.position.set(TC.x, 0.04, TC.z); root.add(g);
    const steel = new THREE.MeshStandardMaterial({ color: "#6a7076", metalness: 0.9, roughness: 0.38, map: woodTex("#555a60") });
    const shaft = new THREE.Mesh(new THREE.CircleGeometry(1.35, 32), new THREE.MeshBasicMaterial({ color: "#020101" })); shaft.rotation.x = -Math.PI / 2; shaft.position.y = 0.012; g.add(shaft);
    const light = new THREE.Mesh(new THREE.CircleGeometry(1.2, 32), new THREE.MeshBasicMaterial({ color: "#ffb860", transparent: true, opacity: 0, toneMapped: false, depthWrite: false, blending: THREE.AdditiveBlending })); light.rotation.x = -Math.PI / 2; light.position.y = 0.03; g.add(light);
    const doors: THREE.Mesh[] = [];
    for (const s of [-1, 1]) {
      const d = new THREE.Mesh(new THREE.CylinderGeometry(1.5, 1.5, 0.12, 32, 1, false, s > 0 ? 0 : Math.PI, Math.PI), steel); d.position.y = 0.07; g.add(d); doors.push(d);
      for (let i = 0; i < 4; i++) { const rv = new THREE.Mesh(new THREE.SphereGeometry(0.045, 6, 4), ironM); rv.position.set(s * 0.5 + (i - 1.5) * 0.02, 0.14, (i - 1.5) * 0.55); d.add(rv); }
    }
    const rim = new THREE.Mesh(new THREE.TorusGeometry(1.52, 0.1, 8, 40), std("#3a3a3e", { metalness: 0.8, roughness: 0.4 })); rim.rotation.x = Math.PI / 2; rim.position.y = 0.1; g.add(rim);
    const lampMat = new THREE.MeshBasicMaterial({ color: "#ff2010", toneMapped: false });
    const lamps = new THREE.InstancedMesh(new THREE.SphereGeometry(0.07, 8, 6), lampMat, 12);
    for (let i = 0; i < 12; i++) { const a = (i / 12) * Math.PI * 2; dummy.position.set(Math.sin(a) * 1.7, 0.08, Math.cos(a) * 1.7); dummy.updateMatrix(); lamps.setMatrixAt(i, dummy.matrix); }
    g.add(lamps);
    // chain & padlock
    const chainG = new THREE.Group(); g.add(chainG);
    const linkM = std("#7a7a80", { metalness: 1, roughness: 0.35 });
    for (let k = 0; k < 2; k++) for (let i = 0; i < 12; i++) { const l = new THREE.Mesh(new THREE.TorusGeometry(0.085, 0.022, 6, 10), linkM); const t = -1.7 + i * 0.31; l.position.set(k ? t : 0.0, 0.2, k ? 0 : t); l.rotation.set(i % 2 ? Math.PI / 2 : 0, k ? 0 : Math.PI / 2, 0); chainG.add(l); }
    const lock = new THREE.Group(); lock.position.set(0, 0.28, 0);
    const lb = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.3, 0.16), std("#b89a3a", { metalness: 1, roughness: 0.3 })); lock.add(lb);
    const sh = new THREE.Mesh(new THREE.TorusGeometry(0.1, 0.03, 6, 12, Math.PI), linkM); sh.position.y = 0.15; lock.add(sh);
    chainG.add(lock);
    let open = 0, opening = false, powered = false, cut = false;
    anim.push((t, dt) => {
      lampMat.color.set(powered ? (Math.sin(t * 6) > 0 ? "#40ff80" : "#103a20") : (Math.sin(t * 2.2) > 0.6 ? "#ff2010" : "#2a0604")).multiplyScalar(powered ? 2.4 : 1.6);
      if (opening && open < 1) open = Math.min(1, open + dt * 0.45);
      const e = 1 - Math.pow(1 - open, 3);
      doors[0].position.z = -e * 1.6; doors[1].position.z = e * 1.6;
      light.material.opacity = e * (0.55 + Math.sin(t * 5) * 0.08);
      if (cut) { chainG.position.y -= dt * 2; chainG.rotation.z += dt; if (chainG.position.y < -1) chainG.visible = false; }
    });
    // shaft light
    const colGeo = new THREE.ConeGeometry(1.3, 9, 20, 1, true); colGeo.translate(0, -4.5, 0);
    const col = new THREE.Mesh(colGeo, new THREE.MeshBasicMaterial({ map: beam, color: "#ffc070", transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, toneMapped: false }));
    col.rotation.x = Math.PI; g.add(col);
    anim.push((t) => { col.material.opacity = (open >= 0.3 ? 0.14 : 0) * (0.85 + Math.sin(t * 7) * 0.1) * open; });
    return {
      group: g,
      setPowered(v: boolean) { powered = v; },
      cutChain() { cut = true; },
      open() { opening = true; },
    };
  })();

  // ---------------------------------------------------------------- 7. interior colour: zone key lights
  addLight(1, cx(8), 3.4, cx(9.4), 16); addLight(1, cx(6), 3.2, cx(4), 14, 16, "#ffb070");
  addLight(2, cx(33), 3.4, cx(9.5), 16); addLight(2, cx(33), 3.0, cx(15), 14, 16, "#ff70e0");
  addLight(3, cx(10), 3.6, cx(23), 16); addLight(3, cx(30), 3.6, cx(23), 16); addLight(3, cx(7), 3.0, cx(27.2), 12, 14, "#8aff7a");
  addLight(0, cx(20), 3.6, cx(9), 12, 20);

  // ---------------------------------------------------------------- build instanced decals per zone
  const poolMats: THREE.MeshBasicMaterial[] = [], haloMats: THREE.PointsMaterial[] = [], beamM: THREE.MeshBasicMaterial[] = [], bulbIm: THREE.InstancedMesh[] = [];
  const poolGeo = new THREE.PlaneGeometry(1, 1); poolGeo.rotateX(-Math.PI / 2);
  const beamGeo = (len: number) => { const g = new THREE.ConeGeometry(1, len, 14, 1, true); g.translate(0, -len / 2, 0); return g; };
  for (let z = 0; z < 4; z++) {
    const col = new THREE.Color(ZC[z]);
    const pm = new THREE.MeshBasicMaterial({ map: pool, color: col, transparent: true, opacity: 0.2, depthWrite: false, blending: THREE.AdditiveBlending, polygonOffset: true, polygonOffsetFactor: -8, polygonOffsetUnits: -8, toneMapped: false }); poolMats.push(pm);
    const im = new THREE.InstancedMesh(poolGeo, pm, Math.max(1, poolsZ[z].length)); im.count = poolsZ[z].length; im.frustumCulled = false;
    poolsZ[z].forEach(([x, zz, r], i) => { dummy.position.set(x, 0.05, zz); dummy.scale.set(r * 2, 1, r * 2); dummy.updateMatrix(); im.setMatrixAt(i, dummy.matrix); });
    root.add(im);
    const hm = new THREE.PointsMaterial({ map: glow, color: col, size: 2.0, transparent: true, opacity: 0.4, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false }); haloMats.push(hm);
    const hp = new THREE.Points(new THREE.BufferGeometry().setFromPoints(halosZ[z]), hm); hp.frustumCulled = false; root.add(hp);
    const bmat = new THREE.MeshBasicMaterial({ map: beam, color: col, transparent: true, opacity: 0.03, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, toneMapped: false }); beamM.push(bmat);
    for (const [x, y, zz, rad] of beamsZ[z]) { const m = new THREE.Mesh(beamGeo(y - 0.1), bmat); m.scale.set(rad * 0.45, 1, rad * 0.45); m.position.set(x, y, zz); m.renderOrder = 2; root.add(m); }
    const bi = new THREE.InstancedMesh(new THREE.SphereGeometry(0.09, 8, 6), cores[z], Math.max(1, bulbsZ[z].length)); bi.count = bulbsZ[z].length; bi.frustumCulled = false;
    bulbsZ[z].forEach((p, i) => { dummy.position.copy(p); dummy.scale.setScalar(1); dummy.updateMatrix(); bi.setMatrixAt(i, dummy.matrix); });
    root.add(bi); bulbIm.push(bi);
  }
  dummy.scale.setScalar(1);

  // ---------------------------------------------------------------- per-frame
  const tmp = new THREE.Color();
  let sparkT = 0;
  function update(t: number, dt: number, player: THREE.Vector3) {
    for (let z = 0; z < 4; z++) {
      const target = z === 0 ? (full ? 1 : 0.42) : on[z] ? 1 : 0.16;
      lvl[z] += (target - lvl[z]) * Math.min(1, dt * 1.6);
      surge[z] *= Math.exp(-dt * 1.8);
      const dimFlick = !on[z] && z !== 0 ? (Math.sin(t * 13 + z * 3) * Math.sin(t * 5.3 + z) > 0.55 ? 0.25 : 1) : 1;
      const f = Math.max(0.05, dimFlick * (1 - surge[z] * (Math.random() < 0.5 ? 0.8 : 0)));
      const L = lvl[z] * f;
      poolMats[z].opacity = (0.1 + 0.55 * L);
      haloMats[z].opacity = 0.18 + 0.55 * L;
      beamM[z].opacity = 0.012 + 0.07 * L;
      cores[z].color.set(ZC[z]).multiplyScalar(0.55 + 2.4 * L);
      for (const { l, base } of lightsZ[z]) l.intensity = base * L * (on[z] ? 1.4 : 0.8);
    }
    const fz = lvl[0];
    for (const { l, base } of arenaLights) l.intensity = base * (fz - 0.42) / 0.58 * (0.95 + Math.sin(t * 9) * 0.03);
    const arenaK = Math.max(0, (fz - 0.42) / 0.58);
    cans.forEach((c, i) => {
      const lit = 0.04 + arenaK * 0.17, flick = Math.random() < 0.01 ? 0.3 : 1;
      c.cone.material.opacity = lit * flick;
      c.lens.color.copy(c.col).multiplyScalar(0.3 + arenaK * 2.6 * flick);
    });
    ball.rotation.y = t * 0.5;
    (sparkles.material as THREE.PointsMaterial).opacity = arenaK * 0.8;
    if (arenaK > 0.02) {
      sparkT += dt; const pp = sg.attributes.position;
      for (let i = 0; i < sparkN; i++) { const [a, y, rad, ph] = sparkSeed[i]; const aa = a + t * 0.35; pp.setXYZ(i, Math.sin(aa) * rad, y + Math.sin(t * 1.3 + ph) * 0.3, Math.cos(aa) * rad); }
      pp.needsUpdate = true;
    }
    // fire
    for (const f of fires) {
      f.planes.forEach((p, i) => { const s = 0.85 + Math.sin(t * 11 + f.seed + i * 2) * 0.12 + Math.random() * 0.1; p.scale.set(s, s * (1 + Math.sin(t * 7 + f.seed) * 0.15), 1); });
      if (f.l) f.l.intensity = 17 + Math.sin(t * 13 + f.seed) * 3 + Math.random() * 4;
      f.g.children[0].rotation.y = 0;
    }
    const ep = emg.attributes.position;
    for (let i = 0; i < EM; i++) {
      const fi = emBase[i * 4] | 0, f = fires[fi]; if (!f) continue;
      const life = (t * emBase[i * 4 + 2] * 0.5 + emBase[i * 4 + 1]) % 1;
      ep.setXYZ(i, f.g.position.x + Math.sin(emBase[i * 4 + 3] + t * 2) * 0.3 * life, 1 + life * 3.5, f.g.position.z + Math.cos(emBase[i * 4 + 3] + t * 1.7) * 0.3 * life);
    }
    ep.needsUpdate = true;
    // searchlights
    const kBeam = 0.35 + 0.65 * (on[1] + on[2] + on[3] + (full ? 1 : 0)) / 4;
    searchlights.forEach((g, i) => {
      g.rotation.x = Math.sin(t * 0.22 + i * 2.1) * 0.5; g.rotation.z = Math.cos(t * 0.17 + i * 1.3) * 0.5;
      beamMats[i].opacity = 0.03 + 0.035 * kBeam;
    });
    for (const fn of anim) fn(t, dt, player);
  }

  return {
    colliders, hatch, update,
    /** A fuse box was repaired: its zone floods with light. */
    setZone(z: Zone, v = true) { on[z] = v; surge[z] = 1; },
    /** All three running: arena rig, spots and mirror ball come alive; the hatch wakes. */
    setFull(v = true) { full = v; hatch.setPowered(v); surge[0] = 1; },
    zoneLevel: (z: number) => lvl[z],
  };
}
