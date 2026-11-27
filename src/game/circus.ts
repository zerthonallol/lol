// @ts-nocheck -- procedural scenery; instanced colour buffers are created on first setColorAt
import * as THREE from "three";
import { MAP, S, WALL_H, COLS, ROWS, BIG_TOP, DECOR } from "./circusMap";
import { buildCage } from "./props";

// ============================================================================
//  WILLOW CIRCUS — all scenery of the fairground, built from scratch.
//  Collisions live in the grid (circusMap.ts); everything here is visual.
// ============================================================================

const rnd = (a: number, b: number) => a + Math.random() * (b - a);
const GOLD = "#d8a83a", RED = "#a8283a", CREAM = "#ebdcc0", BLUE = "#1f4d9a", TEAL = "#1f8f8a";
const cx = (c: number) => (c + 0.5) * S;

function canvas(w: number, h: number) {
  const c = document.createElement("canvas");
  c.width = w; c.height = h;
  return [c, c.getContext("2d")!] as const;
}
function tex(c: HTMLCanvasElement, rx = 1, ry = 1) {
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(rx, ry);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}
function weather(g: CanvasRenderingContext2D, w: number, h: number, k = 1) {
  for (let i = 0; i < 600 * k; i++) {
    g.fillStyle = `rgba(30,12,6,${Math.random() * 0.12})`;
    g.fillRect(Math.random() * w, Math.random() * h, rnd(1, 3), rnd(4, 22));
  }
  const gr = g.createLinearGradient(0, h * 0.72, 0, h);
  gr.addColorStop(0, "rgba(25,10,4,0)"); gr.addColorStop(1, "rgba(25,10,4,0.65)");
  g.fillStyle = gr; g.fillRect(0, 0, w, h);
}

/** Circus canvas for fence blocks: wide stripes, gold scalloped valance with tassels, stitched seams, mud. */
export function tentWallTexture(a = RED, b = CREAM) {
  const [c, g] = canvas(512, 512);
  for (let i = 0; i < 6; i++) { g.fillStyle = i % 2 ? b : a; g.fillRect(i * 85.34, 0, 86, 512); }
  g.strokeStyle = "rgba(60,20,10,0.35)"; g.setLineDash([6, 6]); g.lineWidth = 2;
  for (let i = 0; i <= 6; i++) { g.beginPath(); g.moveTo(i * 85.34, 0); g.lineTo(i * 85.34, 512); g.stroke(); }
  g.setLineDash([]);
  g.fillStyle = GOLD; g.fillRect(0, 0, 512, 26);
  for (let i = 0; i < 12; i++) {
    g.beginPath(); g.arc(i * 42.67 + 21, 26, 21, 0, Math.PI); g.fill();
    g.fillRect(i * 42.67 + 20, 46, 2, 16); g.beginPath(); g.arc(i * 42.67 + 21, 66, 4.5, 0, Math.PI * 2); g.fill();
  }
  g.fillStyle = "rgba(0,0,0,0.35)"; g.fillRect(0, 22, 512, 4);
  g.fillStyle = "rgba(216,168,58,0.85)";
  for (let i = 1; i < 6; i += 2) for (const y of [210, 340]) {
    const x = i * 85.34 + 43; g.beginPath();
    for (let k = 0; k < 10; k++) { const r = k % 2 ? 7 : 16, an = (k / 10) * Math.PI * 2 - Math.PI / 2; g.lineTo(x + Math.cos(an) * r, y + Math.sin(an) * r); }
    g.fill();
  }
  weather(g, 512, 512);
  // peeling paint: patches of teal / mustard repaint and bare canvas
  for (let i = 0; i < 9; i++) { g.fillStyle = [TEAL, "#c79a2c", "#6a3c7a", "#7a2230"][i % 4]; g.globalAlpha = 0.55; g.fillRect(rnd(0, 480), rnd(90, 420), rnd(20, 70), rnd(14, 60)); }
  for (let i = 0; i < 14; i++) { g.fillStyle = "rgba(225,214,190,0.8)"; g.globalAlpha = 0.5; g.fillRect(rnd(0, 500), rnd(80, 460), rnd(6, 26), rnd(5, 18)); }
  g.globalAlpha = 1;
  // drifted snow along the bottom and a dusting on the valance
  g.fillStyle = "#e9f0fa"; g.beginPath(); g.moveTo(0, 512);
  for (let x = 0; x <= 512; x += 16) g.lineTo(x, 470 + Math.sin(x * 0.05) * 8 + rnd(-6, 6));
  g.lineTo(512, 512); g.closePath(); g.fill();
  g.fillStyle = "rgba(255,255,255,0.9)"; g.fillRect(0, 0, 512, 7);
  return tex(c);
}

function stripes(a: string, b: string, n: number, w = 1024, h = 256) {
  const [c, g] = canvas(w, h);
  for (let i = 0; i < n; i++) { g.fillStyle = i % 2 ? b : a; g.fillRect((i * w) / n, 0, w / n + 1, h); }
  weather(g, w, h, 0.4);
  return tex(c);
}
const stripeCache: Record<string, THREE.CanvasTexture> = {};
const radial = (a: string, b: string, n: number) => (stripeCache[a + b + n] ??= stripes(a, b, n));

/** Painted wooden sign board with a gold frame and lettering. */
function paintedSign(text: string, bg = "#6b0d12", fg = "#f4cf62", w = 1024, h = 256, fs = 120) {
  const [c, g] = canvas(w, h);
  g.fillStyle = bg; g.fillRect(0, 0, w, h);
  for (let i = 0; i < 1400; i++) { g.fillStyle = `rgba(0,0,0,${Math.random() * 0.12})`; g.fillRect(Math.random() * w, Math.random() * h, rnd(8, 60), 1); }
  g.strokeStyle = GOLD; g.lineWidth = 12; g.strokeRect(14, 14, w - 28, h - 28);
  g.lineWidth = 3; g.strokeRect(34, 34, w - 68, h - 68);
  g.fillStyle = fg; g.textAlign = "center"; g.textBaseline = "middle";
  g.font = `bold ${fs}px Georgia, 'Times New Roman', serif`;
  while (g.measureText(text).width > w - 130 && fs > 30) { fs -= 6; g.font = `bold ${fs}px Georgia, 'Times New Roman', serif`; }
  g.shadowColor = "rgba(0,0,0,0.7)"; g.shadowBlur = 8; g.shadowOffsetY = 4;
  g.fillText(text, w / 2, h / 2 + 6);
  g.shadowBlur = 0; g.shadowOffsetY = 0;
  for (const x of [70, w - 70]) { g.beginPath(); for (let k = 0; k < 10; k++) { const r = k % 2 ? 9 : 22, an = (k / 10) * Math.PI * 2 - Math.PI / 2; g.lineTo(x + Math.cos(an) * r, h / 2 + Math.sin(an) * r); } g.fill(); }
  weather(g, w, h, 0.5);
  const t = tex(c); t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping; return t;
}

/** Trampled night-time fairground grass with mud, straw and puddles. */
export function groundTexture() {
  const [c, g] = canvas(512, 512);
  g.fillStyle = "#dbe5f2"; g.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 38; i++) { const x = Math.random() * 512, y = Math.random() * 512, r = rnd(30, 90); const gr = g.createRadialGradient(x, y, 2, x, y, r); gr.addColorStop(0, `rgba(${rnd(150, 175)},${rnd(170, 195)},${rnd(205, 235)},0.5)`); gr.addColorStop(1, "rgba(200,215,235,0)"); g.fillStyle = gr; g.fillRect(x - r, y - r, r * 2, r * 2); }
  for (let i = 0; i < 16; i++) { const x = Math.random() * 512, y = Math.random() * 512, r = rnd(10, 34); const gr = g.createRadialGradient(x, y, 1, x, y, r); gr.addColorStop(0, "rgba(96,84,76,0.55)"); gr.addColorStop(1, "rgba(96,84,76,0)"); g.fillStyle = gr; g.fillRect(x - r, y - r, r * 2, r * 2); } // trampled slush
  for (let i = 0; i < 3000; i++) { g.fillStyle = `rgba(255,255,255,${rnd(0.2, 0.9)})`; g.fillRect(Math.random() * 512, Math.random() * 512, rnd(1, 3), rnd(1, 2)); }
  for (let i = 0; i < 900; i++) { g.fillStyle = `rgba(110,140,190,${rnd(0.08, 0.25)})`; g.fillRect(Math.random() * 512, Math.random() * 512, rnd(2, 6), rnd(1, 2)); }
  for (let i = 0; i < 140; i++) { g.fillStyle = ["#e0222c", "#f0c84a", "#2fb5b0", "#d04aa0"][i % 4]; g.globalAlpha = rnd(0.35, 0.8); g.fillRect(Math.random() * 512, Math.random() * 512, rnd(2, 5), rnd(1, 3)); } // old confetti under the snow
  g.globalAlpha = 1;
  return tex(c);
}
/** Roughness for the fairground ground: mostly damp earth, with glossy puddles that catch the bulbs. */
export function groundRoughnessTexture() {
  const [c, g] = canvas(512, 512);
  g.fillStyle = "#c8c8c8"; g.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 3000; i++) { const v = rnd(150, 235); g.fillStyle = `rgba(${v},${v},${v},0.5)`; g.fillRect(Math.random() * 512, Math.random() * 512, rnd(2, 6), rnd(2, 6)); }
  for (let i = 0; i < 22; i++) {
    const x = Math.random() * 512, y = Math.random() * 512, rx = rnd(14, 48), ry = rx * rnd(0.4, 0.9);
    const gr = g.createRadialGradient(x, y, 1, x, y, rx); gr.addColorStop(0, "rgba(92,92,92,1)"); gr.addColorStop(0.65, "rgba(105,105,105,0.95)"); gr.addColorStop(1, "rgba(105,105,105,0)");
    g.save(); g.translate(x, y); g.scale(1, ry / rx); g.translate(-x, -y); g.fillStyle = gr; g.beginPath(); g.arc(x, y, rx, 0, 7); g.fill(); g.restore();
  }
  const t = tex(c); t.colorSpace = THREE.NoColorSpace; return t;
}
function sawdustTexture(dark = false) {
  const [c, g] = canvas(256, 256);
  g.fillStyle = dark ? "#5a3d22" : "#9a7444"; g.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 4500; i++) { g.fillStyle = `hsla(${rnd(25, 40)},${rnd(35, 60)}%,${rnd(dark ? 20 : 32, dark ? 40 : 62)}%,0.65)`; g.fillRect(Math.random() * 256, Math.random() * 256, rnd(1, 3), rnd(1, 3)); }
  return tex(c);
}
function cobbleTexture() {
  const [c, g] = canvas(256, 256);
  g.fillStyle = "#1c1a18"; g.fillRect(0, 0, 256, 256);
  for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) {
    const v = rnd(52, 84); g.fillStyle = `rgb(${v + 8},${v},${v - 6})`;
    const ox = y % 2 ? 16 : 0; g.beginPath(); g.roundRect(x * 32 + ox + 1, y * 32 + 1, 30, 30, 6); g.fill();
  }
  weather(g, 256, 256, 0.2);
  return tex(c);
}
function woodTexture(base = "#4a2a16") {
  const [c, g] = canvas(256, 256);
  g.fillStyle = base; g.fillRect(0, 0, 256, 256);
  for (let y = 0; y < 256; y += 32) { g.fillStyle = "rgba(0,0,0,0.45)"; g.fillRect(0, y, 256, 2); for (let i = 0; i < 40; i++) { g.fillStyle = `rgba(255,220,170,${Math.random() * 0.06})`; g.fillRect(Math.random() * 256, y + Math.random() * 30, rnd(20, 90), 1); } }
  return tex(c);
}

const mat = (color: string, o = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.8, ...o });
const goldM = new THREE.MeshStandardMaterial({ color: GOLD, metalness: 0.75, roughness: 0.3 });
const ironM = new THREE.MeshStandardMaterial({ color: "#2a2624", metalness: 0.7, roughness: 0.5 });
const velvetM = new THREE.MeshStandardMaterial({ color: "#5a0610", roughness: 0.75 });

export interface Collider { x: number; z: number; ry: number; hx: number; hz: number; ox: number; oz: number; r?: number }
export interface CircusOpts { lite?: boolean; shadows?: boolean }

export function buildCircus(scene: THREE.Scene, o: CircusOpts = {}) {
  const anim: ((t: number, dt: number) => void)[] = [];
  const dummy = new THREE.Object3D();
  const root = new THREE.Group();
  scene.add(root);
  const bulbSpots: THREE.Vector3[] = [];
  const bulb = (x: number, y: number, z: number) => bulbSpots.push(new THREE.Vector3(x, y, z));
  const shadow = (m: THREE.Object3D) => { if (o.shadows) m.traverse((k) => { if (k.isMesh) { k.castShadow = true; k.receiveShadow = true; } }); return m; };
  const add = (g: THREE.Object3D, x: number, z: number, ry = 0, y = 0) => { g.position.set(x, y, z); g.rotation.y = ry; root.add(g); g.updateMatrixWorld(true); return g; };
  const free = (c: number, r: number) => { const ch = MAP[r]?.[c]; return ch === "." || ch === "," || ch === "P"; };
  /** Rotation so the model's +z front looks at the open neighbour closest to `toward`. */
  const faceOf = (c: number, r: number, toward = [BIG_TOP.c * S, 78]) => {
    let best = 0, score = -9;
    for (const [dc, dr] of [[0, 1], [0, -1], [1, 0], [-1, 0]]) {
      if (!free(c + dc, r + dr)) continue;
      const s = dc * (toward[0] - cx(c)) + dr * (toward[1] - cx(r));
      if (s > score) { score = s; best = Math.atan2(dc, dr); }
    }
    return best;
  };
  const signMat = (t: THREE.Texture) => new THREE.MeshStandardMaterial({ map: t, roughness: 0.7, emissive: "#ffffff", emissiveMap: t, emissiveIntensity: 0.4 });
  const sign = (text: string, w: number, h: number, bg?: string, fg?: string) =>
    new THREE.Mesh(new THREE.PlaneGeometry(w, h), signMat(paintedSign(text, bg, fg, 1024, Math.round(1024 * h / w), 120)));

  // ------------------------------------------------------------------ ground: paths, plaza, yards
  const pathLayer = (x0: number, z0: number, x1: number, z1: number, kind: "dust" | "cobble" | "straw" = "dust") => {
    const w = x1 - x0, d = z1 - z0;
    const t = kind === "cobble" ? cobbleTexture() : sawdustTexture(kind === "straw");
    t.repeat.set(w / 4, d / 4);
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, d), new THREE.MeshStandardMaterial({ map: t, color: "#a9b6cc", roughness: 0.9, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }));
    m.rotation.x = -Math.PI / 2; m.position.set((x0 + x1) / 2, 0.012, (z0 + z1) / 2); m.receiveShadow = true;
    root.add(m); return m;
  };
  const TC = new THREE.Vector3(BIG_TOP.c * S, 0, BIG_TOP.r * S);
  const TR = BIG_TOP.R * S;
  pathLayer(3, 27, COLS * S - 3, 30, "dust");                 // main street
  pathLayer(39.3, 3, 41.7, 27, "dust");                        // backstage alley
  pathLayer(57, TC.z + TR - 3, 63, ROWS * S - 3, "cobble");   // grand promenade to the gate
  pathLayer(3, 69, 39, 87, "straw");                          // menagerie yard
  pathLayer(84, 60, COLS * S - 3, 87, "dust");                // midway
  const disc = (r: number, x: number, z: number, t: THREE.Texture, y = 0.014) => {
    const m = new THREE.Mesh(new THREE.CircleGeometry(r, 64), new THREE.MeshStandardMaterial({ map: t, color: "#b4c0d4", roughness: 0.9, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 }));
    m.rotation.x = -Math.PI / 2; m.position.set(x, y, z); m.receiveShadow = true; root.add(m); return m;
  };
  const apron = sawdustTexture(true); apron.repeat.set(10, 10);
  disc(TR + 7, TC.x, TC.z, apron);
  const plazaT = cobbleTexture(); plazaT.repeat.set(6, 6);
  disc(10, 60, 79, plazaT);

  // gold trim along the top of the outer fence
  for (const [x, z, w, d] of [[COLS * S / 2, 0.02, COLS * S, 0.5], [COLS * S / 2, ROWS * S - 0.02, COLS * S, 0.5], [0.02, ROWS * S / 2, 0.5, ROWS * S], [COLS * S - 0.02, ROWS * S / 2, 0.5, ROWS * S]]) {
    const trim = new THREE.Mesh(new THREE.BoxGeometry(w, 0.28, d), goldM); trim.position.set(x, WALL_H + 0.02, z); root.add(trim);
  }

  // ------------------------------------------------------------------ THE GRAND BIG TOP
  const T = new THREE.Group(); T.position.copy(TC); root.add(T); T.updateMatrixWorld(true);
  const wallTop = WALL_H + 1.4, peak = 19, gap = 0.2, dirOf = (k: number) => new THREE.Vector3(Math.sin(k * Math.PI / 2), 0, Math.cos(k * Math.PI / 2));
  const roofY = (rho: number) => wallTop + (peak - wallTop) * (1 - rho) - 1.2 * Math.sin(Math.PI * rho);

  // canvas wall with four doorways
  const wallTex = tentWallTexture(); wallTex.repeat.set(3, 1);
  const wallMat = new THREE.MeshStandardMaterial({ map: wallTex, side: THREE.DoubleSide, roughness: 0.92 });
  for (let k = 0; k < 4; k++) {
    const seg = new THREE.Mesh(new THREE.CylinderGeometry(TR, TR, wallTop, 28, 1, true, k * Math.PI / 2 + gap, Math.PI / 2 - gap * 2), wallMat);
    seg.position.y = wallTop / 2; T.add(seg);
  }
  // doorways: gold posts, drawn-back velvet, marquee with chasing bulbs
  const marquee = ["BIG TOP", "THE GREATEST SHOW", "GRAND ARENA", "STAGE DOOR"];
  const halfW = TR * Math.sin(gap);
  for (let k = 0; k < 4; k++) {
    const door = new THREE.Group(); door.position.copy(dirOf(k).multiplyScalar(TR)); door.rotation.y = k * Math.PI / 2; T.add(door); door.updateMatrixWorld(true);
    const above = new THREE.Mesh(new THREE.BoxGeometry(halfW * 2 + 0.3, wallTop - 4.5, 0.18), wallMat); above.position.y = (wallTop + 4.5) / 2; door.add(above);
    const lintel = new THREE.Mesh(new THREE.BoxGeometry(halfW * 2 + 0.7, 0.35, 0.5), goldM); lintel.position.y = 4.5; door.add(lintel);
    for (const s of [-1, 1]) {
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.22, wallTop, 10), goldM); post.position.set(s * (halfW + 0.15), wallTop / 2, 0); door.add(post);
      const cur = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.75, 4.2, 10), velvetM); cur.position.set(s * (halfW - 0.55), 2.1, 0.1); door.add(cur);
      const tie = new THREE.Mesh(new THREE.TorusGeometry(0.42, 0.05, 6, 14), goldM); tie.rotation.x = Math.PI / 2; tie.position.set(s * (halfW - 0.55), 1.6, 0.1); door.add(tie);
    }
    const board = sign(marquee[k], 6.4, 1.3); board.position.set(0, 5.0, 0.32); door.add(board);
    const back = board.clone(); back.rotation.y = Math.PI; back.position.z = -0.32; door.add(back);
    for (let i = 0; i <= 12; i++) { const x = -3.4 + i * (6.8 / 12); bulb(...door.localToWorld(new THREE.Vector3(x, 5.75, 0.4)).toArray()); if (i % 3 === 0) bulb(...door.localToWorld(new THREE.Vector3(x, 4.25, 0.4)).toArray()); }
    // sloping striped awning over the doorway
    const aw = new THREE.Mesh(new THREE.PlaneGeometry(halfW * 2 + 1.2, 3.2, 1, 1), new THREE.MeshStandardMaterial({ map: radial(k % 2 ? TEAL : RED, CREAM, 14), side: THREE.DoubleSide, roughness: 0.85 }));
    aw.rotation.x = -Math.PI / 2 + 0.38; aw.position.set(0, 4.2, 1.6); door.add(aw);
    const scal = new THREE.InstancedMesh(new THREE.CircleGeometry(0.34, 10, 0, Math.PI), new THREE.MeshStandardMaterial({ color: GOLD, side: THREE.DoubleSide, metalness: 0.4, roughness: 0.5 }), 12);
    for (let i = 0; i < 12; i++) { dummy.position.set(-halfW - 0.2 + i * ((halfW * 2 + 0.4) / 11), 3.35, 3.05); dummy.rotation.set(Math.PI, 0, 0); dummy.updateMatrix(); scal.setMatrixAt(i, dummy.matrix); }
    door.add(scal); dummy.rotation.set(0, 0, 0);
    // red carpet runway
    const carpet = new THREE.Mesh(new THREE.PlaneGeometry(2.6, 7), new THREE.MeshStandardMaterial({ color: "#6a0c14", roughness: 1, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 }));
    carpet.rotation.x = -Math.PI / 2; carpet.position.set(0, 0.03, 2.5); door.add(carpet);
  }

  // canopy: concave lathe roof with stripes, gold rim, valance and ribs
  const prof: THREE.Vector2[] = [new THREE.Vector2(TR + 0.8, wallTop - 0.5)];
  for (let i = 0; i <= 16; i++) { const rho = 1 - (i / 16) * 0.97; prof.push(new THREE.Vector2(rho * TR + 0.35 * (1 - rho) + (rho > 0.99 ? 0.6 : 0), roofY(Math.min(rho, 1)))); }
  const roof = new THREE.Mesh(new THREE.LatheGeometry(prof, 64), new THREE.MeshStandardMaterial({ map: radial("#a3121b", "#efdfb6", 32), side: THREE.DoubleSide, roughness: 0.85 }));
  T.add(roof);
  {
    const [sc2, sg] = canvas(256, 128);
    sg.clearRect(0, 0, 256, 128);
    for (let i = 0; i < 260; i++) { const x = rnd(0, 256), y = rnd(0, 128), r = rnd(6, 22); const gr = sg.createRadialGradient(x, y, 0, x, y, r); gr.addColorStop(0, "rgba(240,246,255,1)"); gr.addColorStop(1, "rgba(240,246,255,0)"); sg.fillStyle = gr; sg.fillRect(x - r, y - r, r * 2, r * 2); }
    const snowT = tex(sc2, 6, 2);
    const cap = new THREE.Mesh(new THREE.LatheGeometry(prof.map((p) => new THREE.Vector2(p.x, p.y + 0.12)), 64), new THREE.MeshStandardMaterial({ map: snowT, transparent: true, alphaTest: 0.45, roughness: 1, side: THREE.DoubleSide, emissive: "#8fa0c0", emissiveIntensity: 0.25 }));
    T.add(cap);
  }
  const rim = new THREE.Mesh(new THREE.TorusGeometry(TR + 0.15, 0.14, 8, 96), goldM); rim.rotation.x = Math.PI / 2; rim.position.y = wallTop; T.add(rim);
  const valance = new THREE.InstancedMesh(new THREE.CircleGeometry(0.62, 10, 0, Math.PI), new THREE.MeshStandardMaterial({ color: GOLD, side: THREE.DoubleSide, metalness: 0.4, roughness: 0.5 }), 72);
  for (let i = 0; i < 72; i++) { const a = (i / 72) * Math.PI * 2; dummy.position.set(Math.sin(a) * (TR + 0.7), wallTop - 0.1, Math.cos(a) * (TR + 0.7)); dummy.rotation.set(Math.PI, a, 0); dummy.updateMatrix(); valance.setMatrixAt(i, dummy.matrix); }
  T.add(valance); dummy.rotation.set(0, 0, 0);
  const ribs: THREE.Vector3[] = [];
  for (let i = 0; i < 32; i++) { const a = (i / 32) * Math.PI * 2; let prev = null; for (let j = 0; j <= 10; j++) { const rho = 1 - j / 10 * 0.97; const p = new THREE.Vector3(Math.sin(a) * rho * TR, roofY(rho) - 0.05, Math.cos(a) * rho * TR); if (prev) ribs.push(prev, p); prev = p; } }
  T.add(new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(ribs), new THREE.LineBasicMaterial({ color: "#2a1a10" })));
  const finial = new THREE.Mesh(new THREE.SphereGeometry(0.65, 16, 12), goldM); finial.position.y = peak + 0.3; T.add(finial);
  const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.1, 5, 6), goldM); mast.position.y = peak + 2.5; T.add(mast);
  const flag = new THREE.Mesh(new THREE.PlaneGeometry(3.2, 1.6, 10, 1), new THREE.MeshStandardMaterial({ color: "#e0222c", side: THREE.DoubleSide, emissive: "#400408" }));
  flag.position.set(1.7, peak + 4.4, 0); T.add(flag);
  const fp = flag.geometry.attributes.position, fb = Float32Array.from(fp.array);
  anim.push((t) => { for (let i = 0; i < fp.count; i++) { const x = fb[i * 3]; fp.setZ(i, Math.sin(t * 5 + x * 2.6) * 0.3 * (x + 1.6) / 3.2); } fp.needsUpdate = true; });
  // pennants around the rim
  const pg = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(-0.3, 0, 0), new THREE.Vector3(0.3, 0, 0), new THREE.Vector3(0, -0.8, 0)]);
  const pen = new THREE.InstancedMesh(pg, new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }), 72);
  const pal = [RED, "#f0c84a", BLUE, "#efe4c8", "#2a8a4a"].map((c) => new THREE.Color(c).multiplyScalar(0.7));
  for (let i = 0; i < 72; i++) { const a = (i / 72) * Math.PI * 2; dummy.position.set(Math.sin(a) * (TR + 0.7), wallTop - 0.55, Math.cos(a) * (TR + 0.7)); dummy.rotation.set(0, a, 0); dummy.updateMatrix(); pen.setMatrixAt(i, dummy.matrix); pen.setColorAt(i, pal[i % 5]); }
  T.add(pen); dummy.rotation.set(0, 0, 0);
  // guy ropes + stakes
  const ropes: THREE.Vector3[] = [];
  for (let i = 0; i < 28; i++) { const a = (i / 28) * Math.PI * 2 + 0.09; ropes.push(new THREE.Vector3(Math.sin(a) * (TR + 0.9), wallTop - 0.3, Math.cos(a) * (TR + 0.9)), new THREE.Vector3(Math.sin(a) * (TR + 6), 0.1, Math.cos(a) * (TR + 6))); }
  T.add(new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(ropes), new THREE.LineBasicMaterial({ color: "#4a3a2a" })));

  // arena: carpet, sawdust ring with painted curb and star
  const ringR = 11;
  const arena = new THREE.Mesh(new THREE.RingGeometry(ringR, 16.8, 64), new THREE.MeshStandardMaterial({ color: "#3a1210", roughness: 1 }));
  arena.rotation.x = -Math.PI / 2; arena.position.y = 0.02; arena.receiveShadow = true; T.add(arena);
  const sd = sawdustTexture(); sd.repeat.set(5, 5);
  const ring = new THREE.Mesh(new THREE.CircleGeometry(ringR, 64), new THREE.MeshStandardMaterial({ map: sd, roughness: 1 }));
  ring.rotation.x = -Math.PI / 2; ring.position.y = 0.025; ring.receiveShadow = true; T.add(ring);
  const curb = new THREE.Mesh(new THREE.TorusGeometry(ringR, 0.26, 10, 96), new THREE.MeshStandardMaterial({ map: radial("#c0141e", "#f4e6c4", 48), roughness: 0.55 }));
  curb.rotation.x = Math.PI / 2; curb.position.y = 0.15; T.add(curb);
  const star = new THREE.Shape();
  for (let k = 0; k < 10; k++) { const r = k % 2 ? 1.5 : 3.8, a = (k / 10) * Math.PI * 2; const f = k ? star.lineTo.bind(star) : star.moveTo.bind(star); f(Math.sin(a) * r, Math.cos(a) * r); }
  const starM = new THREE.Mesh(new THREE.ShapeGeometry(star), new THREE.MeshStandardMaterial({ color: GOLD, roughness: 0.6, metalness: 0.3, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }));
  starM.rotation.x = -Math.PI / 2; starM.position.y = 0.035; T.add(starM);

  // bleachers + red velvet barrier in the four quarters (the grid's "U" band is solid behind them)
  const seatCols = ["#8e1018", "#1f4d9a", "#8e1018", "#1f4d9a"];
  const riser = new THREE.MeshStandardMaterial({ color: "#1a0d08", roughness: 1, side: THREE.DoubleSide });
  const woodSeat = new THREE.MeshStandardMaterial({ map: woodTexture(), roughness: 0.9 });
  for (let k = 0; k < 4; k++) {
    const a0 = k * Math.PI / 2 + gap + 0.05, len = Math.PI / 2 - gap * 2 - 0.1;
    for (let tier = 0; tier < 4; tier++) {
      const r0 = 16.9 + tier * 0.5, h = 0.4 + tier * 0.45;
      const rs = new THREE.Mesh(new THREE.CylinderGeometry(r0 + 0.5, r0 + 0.5, h, 28, 1, true, a0, len), riser); rs.position.y = h / 2; T.add(rs);
      const seat = new THREE.Mesh(new THREE.RingGeometry(r0, r0 + 0.5, 28, 1, a0 - Math.PI / 2, len), tier % 2 ? woodSeat : mat(seatCols[k], { roughness: 0.7 }));
      seat.rotation.x = -Math.PI / 2; seat.position.y = h + 0.005; T.add(seat);
    }
    const skirt = new THREE.Mesh(new THREE.CylinderGeometry(16.7, 16.7, 1.0, 28, 1, true, a0, len), new THREE.MeshStandardMaterial({ map: radial("#7a0a12", "#4e050c", 40), side: THREE.DoubleSide }));
    skirt.position.y = 0.5; T.add(skirt);
    const topRail = new THREE.Mesh(new THREE.TorusGeometry(16.7, 0.07, 6, 48, len), goldM); topRail.rotation.set(Math.PI / 2, 0, Math.PI / 2 - a0 - len); topRail.position.y = 1.02; T.add(topRail);
  }
  // forgotten popcorn tubs and crushed cups in the stands
  const tubs = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.13, 0.1, 0.3, 10), new THREE.MeshStandardMaterial({ map: radial("#d81f26", "#ffffff", 8) }), 22);
  for (let i = 0; i < 22; i++) {
    const k = i % 4, a = k * Math.PI / 2 + gap + 0.15 + Math.random() * (Math.PI / 2 - gap * 2 - 0.3), tier = Math.floor(Math.random() * 4);
    dummy.position.set(Math.sin(a) * (17.15 + tier * 0.5), 0.4 + tier * 0.45 + 0.15, Math.cos(a) * (17.15 + tier * 0.5)); dummy.rotation.set(Math.random() > 0.7 ? 1.5 : 0, Math.random() * 6, 0); dummy.updateMatrix(); tubs.setMatrixAt(i, dummy.matrix);
  }
  T.add(tubs); dummy.rotation.set(0, 0, 0);

  // king poles with rigging (positions come from the map's pole cells)
  const poles = DECOR.filter((d) => d.kind === "pole").map((d) => new THREE.Vector3(cx(d.c) - TC.x, 0, cx(d.r) - TC.z));
  const poleTex = radial(RED, CREAM, 6); const poleMat = new THREE.MeshStandardMaterial({ map: poleTex, roughness: 0.5 });
  const lamps = [];
  for (const p of poles) {
    const rho = Math.hypot(p.x, p.z) / TR, h = roofY(rho) - 0.1;
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.3, h, 14), poleMat); pole.position.set(p.x, h / 2, p.z); T.add(pole);
    const drum = new THREE.Mesh(new THREE.CylinderGeometry(1.0, 1.1, 0.9, 20), new THREE.MeshStandardMaterial({ map: radial(BLUE, "#f0c84a", 12), roughness: 0.6 })); drum.position.set(p.x, 0.45, p.z); T.add(drum);
    const cap = new THREE.Mesh(new THREE.CylinderGeometry(1.05, 1.05, 0.08, 20), goldM); cap.position.set(p.x, 0.93, p.z); T.add(cap);
    const plat = new THREE.Mesh(new THREE.CylinderGeometry(0.85, 0.85, 0.12, 16), ironM); plat.position.set(p.x, 7, p.z); T.add(plat);
    const rail = new THREE.Mesh(new THREE.TorusGeometry(0.85, 0.03, 4, 24), goldM); rail.rotation.x = Math.PI / 2; rail.position.set(p.x, 7.8, p.z); T.add(rail);
    // stays from the pole top to the rim
    const st = []; for (let i = 0; i < 6; i++) { const a = (i / 6) * Math.PI * 2; st.push(new THREE.Vector3(p.x, h - 0.3, p.z), new THREE.Vector3(p.x + Math.sin(a) * 6, h - 3.2, p.z + Math.cos(a) * 6)); }
    T.add(new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(st), new THREE.LineBasicMaterial({ color: "#c8b890" })));
  }
  if (poles.length >= 2) {
    const [a, b] = poles, mid = a.clone().add(b).multiplyScalar(0.5);
    T.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(a.x, 7.1, a.z), new THREE.Vector3(mid.x, 6.8, mid.z), new THREE.Vector3(b.x, 7.1, b.z)]), new THREE.LineBasicMaterial({ color: "#d8c8a0" })));
    const dirv = b.clone().sub(a).setY(0).normalize(), side = new THREE.Vector3(-dirv.z, 0, dirv.x);
    const tz = new THREE.Group(); tz.position.copy(mid).add(side.clone().multiplyScalar(2)).setY(11); tz.rotation.y = Math.atan2(dirv.x, dirv.z);
    const rgeo = new THREE.CylinderGeometry(0.02, 0.02, 4, 4);
    for (const s of [-0.65, 0.65]) { const rp = new THREE.Mesh(rgeo, mat("#d8c8a0")); rp.position.set(s, -2, 0); tz.add(rp); }
    const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 1.4, 6), goldM); bar.rotation.z = Math.PI / 2; bar.position.y = -4; tz.add(bar);
    T.add(tz);
    // the trapeze swings by itself, slightly too long after the lights go out
    anim.push((t) => { tz.rotation.x = Math.sin(t * 0.9) * 0.5; });
    const span = a.distanceTo(b);
    const net = new THREE.Mesh(new THREE.PlaneGeometry(span + 3, 5, 16, 7), new THREE.MeshBasicMaterial({ color: "#6a5a48", wireframe: true, transparent: true, opacity: 0.55 }));
    const np = net.geometry.attributes.position; for (let i = 0; i < np.count; i++) np.setZ(i, -Math.cos((np.getX(i) / ((span + 3) / 2)) * Math.PI / 2) * 0.7);
    net.rotation.x = -Math.PI / 2;
    const netG = new THREE.Group(); netG.add(net); netG.position.set(mid.x, 3.4, mid.z); netG.rotation.y = Math.atan2(-dirv.z, dirv.x); T.add(netG);
  }

  // roof bulbs: spokes from the peak to the rim, chasing in red and warm white
  const tentBulbs: THREE.Vector3[] = [];
  for (let i = 0; i < 16; i++) { const a = (i / 16) * Math.PI * 2; for (let j = 1; j <= 14; j++) { const rho = 1 - (j / 14) * 0.9; tentBulbs.push(new THREE.Vector3(Math.sin(a) * rho * TR, roofY(rho) - 0.35, Math.cos(a) * rho * TR)); } }
  for (let i = 0; i < 96; i++) { const a = (i / 96) * Math.PI * 2; tentBulbs.push(new THREE.Vector3(Math.sin(a) * (TR + 0.9), wallTop - 0.9, Math.cos(a) * (TR + 0.9))); }
  const tb = new THREE.InstancedMesh(new THREE.SphereGeometry(0.1, 6, 4), new THREE.MeshBasicMaterial({ toneMapped: false }), tentBulbs.length);
  const warm = new THREE.Color("#ffcd70").multiplyScalar(2.4), red = new THREE.Color("#ff4a3a").multiplyScalar(2), off = new THREE.Color("#160c06");
  tentBulbs.forEach((p, i) => { dummy.position.copy(p); dummy.updateMatrix(); tb.setMatrixAt(i, dummy.matrix); tb.setColorAt(i, warm); });
  T.add(tb);
  let chase = 0, lastChase = -1;
  anim.push((_, dt) => {
    chase += dt * 6; const f = Math.floor(chase); if (f === lastChase) return; lastChase = f;
    for (let i = 0; i < tentBulbs.length; i++) tb.setColorAt(i, (i + f) % 5 === 0 ? (Math.random() < 0.1 ? off : red) : Math.random() < 0.004 ? off : warm);
    tb.instanceColor.needsUpdate = true;
  });

  // lights: warm wash + sweeping follow spots with visible cones
  const wash = new THREE.PointLight("#ffb070", o.lite ? 0 : 38, TR * 1.5, 1.6); wash.position.set(0, 11, 0); T.add(wash);
  if (!o.lite) {
    const cols = ["#fff1d0", "#ff5a6a", "#6ac8ff"].slice(0, 2);
    const spots = cols.map((col, i) => {
      const s = new THREE.SpotLight(col, 130, 40, 0.18, 0.5, 1.2);
      const a = i * Math.PI * 1.2; s.position.set(Math.sin(a) * (TR - 3), 14, Math.cos(a) * (TR - 3)); T.add(s, s.target); return s;
    });
    const cones = spots.map((s) => { const c = new THREE.Mesh(new THREE.ConeGeometry(2.4, 14, 20, 1, true), new THREE.MeshBasicMaterial({ color: s.color, transparent: true, opacity: 0.055, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending })); T.add(c); return c; });
    anim.push((t) => {
      spots.forEach((s, i) => {
        const a = t * (0.28 + i * 0.08) + i * 2.1;
        s.target.position.set(Math.sin(a) * (4 + Math.sin(t * 0.3 + i) * 3), 0, Math.cos(a * 1.3) * (4 + Math.cos(t * 0.4) * 2.5));
        s.intensity = Math.random() < 0.012 ? 8 : 130;
        const c = cones[i], mid = s.position.clone().lerp(s.target.position, 0.5);
        c.position.copy(mid); c.lookAt(s.target.position); c.rotateX(Math.PI / 2); c.scale.set(1, s.position.distanceTo(s.target.position) / 14, 1);
      });
    });
  }

  // ------------------------------------------------------------------ fairground set pieces
  const stripedTex = (a: string, b: string, n = 8) => radial(a, b, n);
  const wheel = (r: number) => {
    const g = new THREE.Group();
    const rim = new THREE.Mesh(new THREE.TorusGeometry(r, 0.06, 6, 16), mat("#7a1010")); g.add(rim);
    for (let i = 0; i < 4; i++) { const sp = new THREE.Mesh(new THREE.BoxGeometry(r * 2, 0.05, 0.05), goldM); sp.rotation.z = (i / 4) * Math.PI; g.add(sp); }
    g.rotation.y = Math.PI / 2; return g;
  };

  const booth = (label: string) => {
    const g = new THREE.Group();
    const pal = [[RED, CREAM], [BLUE, "#f0c84a"], ["#2f7a3a", CREAM], ["#5a1f7a", "#f0c84a"]][Math.abs(label.length) % 4];
    const wood = new THREE.MeshStandardMaterial({ map: woodTexture("#5a3320"), roughness: 0.9 });
    const back = new THREE.Mesh(new THREE.BoxGeometry(2.5, 2.7, 0.1), new THREE.MeshStandardMaterial({ map: stripedTex(pal[0], pal[1], 6), roughness: 0.9 })); back.position.set(0, 1.35, -0.95); g.add(back);
    for (const s of [-1, 1]) { const side = new THREE.Mesh(new THREE.BoxGeometry(0.1, 2.7, 1.9), new THREE.MeshStandardMaterial({ map: stripedTex(pal[0], pal[1], 4), roughness: 0.9 })); side.position.set(s * 1.2, 1.35, 0); g.add(side); }
    const counter = new THREE.Mesh(new THREE.BoxGeometry(2.5, 0.95, 0.55), wood); counter.position.set(0, 0.475, 0.7); g.add(counter);
    const top = new THREE.Mesh(new THREE.BoxGeometry(2.7, 0.08, 0.8), mat("#2a1a10")); top.position.set(0, 0.99, 0.72); g.add(top);
    for (const s of [-1, 1]) { const post = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 2.9, 8), goldM); post.position.set(s * 1.25, 1.45, 1.05); g.add(post); }
    const aw = new THREE.Mesh(new THREE.PlaneGeometry(2.9, 1.7), new THREE.MeshStandardMaterial({ map: stripedTex(pal[0], pal[1], 10), side: THREE.DoubleSide, roughness: 0.85 }));
    aw.rotation.x = -Math.PI / 2 + 0.42; aw.position.set(0, 2.75, 0.2); g.add(aw);
    const fr = new THREE.InstancedMesh(new THREE.CircleGeometry(0.15, 8, 0, Math.PI), new THREE.MeshStandardMaterial({ color: pal[1], side: THREE.DoubleSide }), 10);
    for (let i = 0; i < 10; i++) { dummy.position.set(-1.3 + i * 0.29, 2.42, 1.02); dummy.rotation.set(Math.PI, 0, 0); dummy.updateMatrix(); fr.setMatrixAt(i, dummy.matrix); }
    g.add(fr); dummy.rotation.set(0, 0, 0);
    const sb = sign(label, 2.3, 0.55); sb.position.set(0, 3.15, 0.95); sb.rotation.x = -0.05; g.add(sb);
    // prizes on a shelf: sad plush heads
    const pc = ["#d03a3a", "#e0b030", "#3a7ad0", "#c060c0", "#50b060"];
    for (let i = 0; i < 6; i++) { const pz = new THREE.Mesh(new THREE.SphereGeometry(0.17, 10, 8), mat(pc[i % 5], { roughness: 1 })); pz.position.set(-1 + i * 0.4, 1.2, -0.7); g.add(pz); }
    const shelf = new THREE.Mesh(new THREE.BoxGeometry(2.3, 0.05, 0.4), wood); shelf.position.set(0, 1.0 + 0.17, -0.72); shelf.position.y = 1.0; g.add(shelf);
    g.userData.b = Array.from({ length: 6 }, (_, i) => new THREE.Vector3(-1.2 + i * 0.48, 2.38, 1.05));
    return g;
  };
  const ticket = (label: string) => {
    const g = new THREE.Group();
    const wall = new THREE.MeshStandardMaterial({ map: stripedTex("#e8d9b0", "#8a1a22", 8), roughness: 0.9 });
    const hut = new THREE.Mesh(new THREE.BoxGeometry(2.1, 2.7, 1.9), wall); hut.position.y = 1.35; g.add(hut);
    const win = new THREE.Mesh(new THREE.PlaneGeometry(1.3, 0.9), new THREE.MeshStandardMaterial({ color: "#10151a", emissive: "#ffb050", emissiveIntensity: 0.25, roughness: 0.2, metalness: 0.4 })); win.position.set(0, 1.55, 0.96); g.add(win);
    const ledge = new THREE.Mesh(new THREE.BoxGeometry(1.7, 0.1, 0.5), mat("#3a2418")); ledge.position.set(0, 1.05, 1.15); g.add(ledge);
    const roofM = new THREE.Mesh(new THREE.ConeGeometry(1.9, 1.3, 4, 1, false), new THREE.MeshStandardMaterial({ map: stripedTex(RED, CREAM, 8), roughness: 0.8 })); roofM.rotation.y = Math.PI / 4; roofM.position.y = 3.3; g.add(roofM);
    const tip = new THREE.Mesh(new THREE.SphereGeometry(0.12, 8, 6), goldM); tip.position.y = 4.0; g.add(tip);
    const sb = sign(label, 1.9, 0.48); sb.position.set(0, 2.5, 0.97); g.add(sb);
    g.userData.b = Array.from({ length: 5 }, (_, i) => new THREE.Vector3(-0.8 + i * 0.4, 2.2, 1.0));
    return g;
  };
  const archPillar = () => {
    const g = new THREE.Group();
    const p = new THREE.Mesh(new THREE.CylinderGeometry(0.34, 0.42, 6.4, 14), new THREE.MeshStandardMaterial({ map: stripedTex(RED, CREAM, 6), roughness: 0.6 })); p.position.y = 3.2; g.add(p);
    const base = new THREE.Mesh(new THREE.CylinderGeometry(0.75, 0.85, 0.7, 14), mat("#2a1a14")); base.position.y = 0.35; g.add(base);
    const ball = new THREE.Mesh(new THREE.SphereGeometry(0.5, 14, 10), goldM); ball.position.y = 6.7; g.add(ball);
    return g;
  };
  const wagonTexture = (name: string) => {
    const [c, g] = canvas(512, 256);
    g.fillStyle = "#7a0f14"; g.fillRect(0, 0, 512, 256);
    g.strokeStyle = GOLD; g.lineWidth = 10; g.strokeRect(14, 14, 484, 228); g.lineWidth = 3; g.strokeRect(30, 30, 452, 196);
    g.fillStyle = GOLD; g.font = "bold 66px Georgia, serif"; g.textAlign = "center"; g.textBaseline = "middle"; g.fillText(name, 256, 128);
    for (const [x, y] of [[50, 50], [462, 50], [50, 206], [462, 206]]) { g.beginPath(); g.arc(x, y, 12, 0, Math.PI * 2); g.fill(); }
    weather(g, 512, 256); const t = tex(c); t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping; return t;
  };
  const eyeMat = new THREE.MeshBasicMaterial({ color: "#ffc030", toneMapped: false });
  const eyes: THREE.Mesh[] = [];
  const wagon = (label: string) => {
    const g = new THREE.Group();
    const body = new THREE.Mesh(new THREE.BoxGeometry(2.9, 0.22, 1.7), mat("#3a1a10")); body.position.y = 0.78; g.add(body);
    const back = new THREE.Mesh(new THREE.BoxGeometry(2.9, 1.7, 0.1), new THREE.MeshStandardMaterial({ map: wagonTexture(label), roughness: 0.8 })); back.position.set(0, 1.7, -0.8); g.add(back);
    for (const s of [-1, 1]) { const end = new THREE.Mesh(new THREE.BoxGeometry(0.1, 1.7, 1.7), new THREE.MeshStandardMaterial({ color: "#7a0f14", roughness: 0.8 })); end.position.set(s * 1.4, 1.7, 0); g.add(end); }
    const inner = new THREE.Mesh(new THREE.BoxGeometry(2.7, 1.6, 1.5), new THREE.MeshBasicMaterial({ color: "#050304", side: THREE.BackSide })); inner.position.set(0, 1.7, 0); g.add(inner);
    const roof = new THREE.Mesh(new THREE.CylinderGeometry(0.95, 0.95, 2.95, 18, 1, true, 0, Math.PI), new THREE.MeshStandardMaterial({ map: stripedTex(RED, CREAM, 14), side: THREE.DoubleSide, roughness: 0.8 }));
    roof.rotation.z = Math.PI / 2; roof.position.y = 2.55; roof.scale.z = 0.9; g.add(roof);
    for (let i = 0; i < 15; i++) { const b = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 1.65, 5), ironM); b.position.set(-1.3 + i * 0.186, 1.7, 0.8); if (label === "BEARS" && (i === 7 || i === 8)) b.rotation.z = i === 7 ? -0.45 : 0.45; g.add(b); }
    for (const y of [0.88, 2.52]) { const rail = new THREE.Mesh(new THREE.BoxGeometry(2.9, 0.06, 0.06), ironM); rail.position.set(0, y, 0.8); g.add(rail); }
    const sb = sign(label, 1.6, 0.4); sb.position.set(0, 2.46, 0.85); sb.scale.setScalar(0.85); g.add(sb);
    for (const [x, z] of [[-0.9, 0.85], [0.9, 0.85], [-0.9, -0.85], [0.9, -0.85]]) { const w = wheel(0.4); w.position.set(x, 0.42, z); g.add(w); }
    const pair = [-0.25, 0.25].map((x) => { const e = new THREE.Mesh(new THREE.SphereGeometry(0.045, 8, 6), eyeMat); e.position.set(x + rnd(-0.5, 0.5), 1.5, -0.1); g.add(e); eyes.push(e); return e; });
    void pair;
    return g;
  };
  const carousel = () => {
    const g = new THREE.Group();
    const R = 4.1;
    const base = new THREE.Mesh(new THREE.CylinderGeometry(R, R + 0.2, 0.4, 32), new THREE.MeshStandardMaterial({ map: woodTexture("#5a2a14"), roughness: 0.8 })); base.position.y = 0.2; g.add(base);
    const rimB = new THREE.Mesh(new THREE.TorusGeometry(R + 0.1, 0.1, 6, 40), goldM); rimB.rotation.x = Math.PI / 2; rimB.position.y = 0.42; g.add(rimB);
    const spin = new THREE.Group(); g.add(spin);
    const col = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.65, 5.2, 14), new THREE.MeshStandardMaterial({ map: stripedTex("#d8a83a", "#7a0f14", 10), metalness: 0.4, roughness: 0.5 })); col.position.y = 2.8; spin.add(col);
    const cone = new THREE.Mesh(new THREE.ConeGeometry(R + 0.6, 2.2, 32, 1, true), new THREE.MeshStandardMaterial({ map: stripedTex(RED, CREAM, 24), side: THREE.DoubleSide, roughness: 0.8 })); cone.position.y = 6.7; spin.add(cone);
    const ceil = new THREE.Mesh(new THREE.CylinderGeometry(R + 0.4, R + 0.4, 0.3, 32), new THREE.MeshStandardMaterial({ color: "#3a1210" })); ceil.position.y = 5.6; spin.add(ceil);
    const tipC = new THREE.Mesh(new THREE.SphereGeometry(0.28, 10, 8), goldM); tipC.position.y = 7.9; spin.add(tipC);
    const horses: THREE.Group[] = [];
    const coat = ["#efe4c8", "#9a5a2a", "#2a2a30", "#efe4c8", "#b04a3a", "#d8c8a0", "#2a2a30", "#9a5a2a"];
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2, hg = new THREE.Group();
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 5.2, 6), goldM); pole.position.y = 0; hg.add(pole);
      const horse = new THREE.Group();
      const bodyM = mat(coat[i], { roughness: 0.55 });
      const bd = new THREE.Mesh(new THREE.CapsuleGeometry(0.22, 0.75, 4, 8), bodyM); bd.rotation.z = Math.PI / 2; horse.add(bd);
      const nk = new THREE.Mesh(new THREE.CapsuleGeometry(0.11, 0.4, 4, 6), bodyM); nk.position.set(0.5, 0.3, 0); nk.rotation.z = -0.6; horse.add(nk);
      const hd = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.2, 0.18), bodyM); hd.position.set(0.8, 0.52, 0); hd.rotation.z = -0.45; horse.add(hd);
      const mane = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.5, 0.05), goldM); mane.position.set(0.4, 0.42, 0); mane.rotation.z = -0.6; horse.add(mane);
      for (const [lx, lz] of [[-0.4, 0.1], [-0.4, -0.1], [0.35, 0.1], [0.35, -0.1]]) { const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.03, 0.55, 5), bodyM); leg.position.set(lx, -0.35, lz); leg.rotation.z = lx > 0 ? 0.25 : -0.2; horse.add(leg); }
      const saddle = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.08, 0.34), velvetM); saddle.position.set(0, 0.24, 0); horse.add(saddle);
      horse.position.y = 1.5; hg.add(horse); hg.position.set(Math.sin(a) * (R - 0.9), 2.6, Math.cos(a) * (R - 0.9));
      hg.rotation.y = a + Math.PI / 2; hg.children[0].position.y = 0.4; spin.add(hg); horses.push(hg);
    }
    g.userData.rim = Array.from({ length: 24 }, (_, i) => { const a = (i / 24) * Math.PI * 2; return new THREE.Vector3(Math.sin(a) * (R + 0.5), 5.5, Math.cos(a) * (R + 0.5)); });
    anim.push((t, dt) => { spin.rotation.y += dt * 0.16; horses.forEach((h, i) => { h.position.y = 2.6 + Math.sin(t * 1.6 + i * 1.3) * 0.28; }); });
    return g;
  };
  const cannon = () => {
    const g = new THREE.Group();
    const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.48, 0.56, 2.9, 16), new THREE.MeshStandardMaterial({ map: stripedTex(RED, "#efe4c8", 6), metalness: 0.3, roughness: 0.5 }));
    barrel.rotation.z = Math.PI / 2 - 0.62; barrel.position.set(0.3, 1.5, 0); g.add(barrel);
    for (const d of [-0.7, 0.4]) { const band = new THREE.Mesh(new THREE.TorusGeometry(0.52, 0.06, 6, 16), goldM); band.position.set(0.3 + d * Math.cos(0.62), 1.5 + d * Math.sin(0.62), 0); band.rotation.y = Math.PI / 2; band.rotation.x = 0.62; g.add(band); }
    const car = new THREE.Mesh(new THREE.BoxGeometry(1.8, 0.35, 1.0), mat("#3a1a10")); car.position.y = 0.95; g.add(car);
    for (const z of [-0.65, 0.65]) { const w = new THREE.Mesh(new THREE.TorusGeometry(0.65, 0.08, 8, 20), mat("#7a1010")); w.position.set(0, 0.68, z); g.add(w); for (let i = 0; i < 4; i++) { const sp = new THREE.Mesh(new THREE.BoxGeometry(1.3, 0.06, 0.06), goldM); sp.position.set(0, 0.68, z); sp.rotation.z = (i / 4) * Math.PI; g.add(sp); } }
    return g;
  };

  // place the decorations the map reserved cells for
  const archs = DECOR.filter((d) => d.kind === "archpillar");
  /** Walking colliders that match the visible silhouettes (the grid cells are only a coarse upper bound). */
  const colliders: Collider[] = [];
  const rect = (x: number, z: number, ry: number, hx: number, hz: number, ox = 0, oz = 0) => colliders.push({ x, z, ry, hx, hz, ox, oz });
  const circle = (x: number, z: number, r: number) => colliders.push({ x, z, ry: 0, hx: 0, hz: 0, ox: 0, oz: 0, r });
  for (const d of DECOR) {
    const x = cx(d.c), z = cx(d.r);
    if (d.kind === "booth") { const ry = faceOf(d.c, d.r); const b = shadow(booth(d.label)); add(b, x, z, ry); rect(x, z, ry, 1.4, 1.12, 0, 0.03); (b.userData.b || []).forEach((p) => { const w = b.localToWorld(p.clone()); bulb(w.x, w.y, w.z); }); }
    else if (d.kind === "ticket") { const ry = faceOf(d.c, d.r, [60, cx(25)]); const b = shadow(ticket(d.label)); add(b, x, z, ry); rect(x, z, ry, 1.1, 1.2, 0, 0.2); (b.userData.b || []).forEach((p) => { const w = b.localToWorld(p.clone()); bulb(w.x, w.y, w.z); }); }
    else if (d.kind === "archpillar") { add(shadow(archPillar()), x, z); circle(x, z, 0.85); }
    else if (d.kind === "wagon") { const ry = faceOf(d.c, d.r, [x, 78]); add(shadow(wagon(d.label)), x, z, ry); rect(x, z, ry, 1.55, 1.15); }
    else if (d.kind === "cage") { const ry = d.c < 6 ? 0.3 : -0.3; const c = shadow(buildCage()); add(c, x, z, ry); rect(x, z, ry, 1.3, 0.9); }
    else if (d.kind === "carousel") { const c = carousel(); add(c, x, z); circle(x, z, 4.3); (c.userData.rim || []).forEach((p) => { const w = c.localToWorld(p.clone()); bulb(w.x, w.y, w.z); }); }
    else if (d.kind === "cannon") { add(shadow(cannon()), x, z, 0.5); rect(x, z, 0.5, 1.4, 0.95, 0.2, 0); }
    else if (d.kind === "pole") circle(x, z, 1.15);
  }
  // the great entrance arch between the two pillars
  if (archs.length === 2) {
    const [a, b] = archs, x0 = cx(a.c), x1 = cx(b.c), zc = cx(a.r), w = x1 - x0;
    const beam = new THREE.Mesh(new THREE.BoxGeometry(w + 1, 0.55, 0.6), goldM); beam.position.set((x0 + x1) / 2, 5.9, zc); root.add(beam);
    for (const dz of [1, -1]) { const sb = sign("WILLOW CIRCUS", w - 0.4, 1.5, "#4a080e"); sb.position.set((x0 + x1) / 2, 7.0, zc + dz * 0.34); if (dz < 0) sb.rotation.y = Math.PI; root.add(sb); }
    for (let i = 0; i <= 22; i++) { const x = x0 - 0.2 + i * ((w + 0.4) / 22); bulb(x, 5.5, zc + 0.5); bulb(x, 6.3, zc + 0.5); }
    for (let i = 0; i < 9; i++) { const x = x0 + 0.4 + i * ((w - 0.8) / 8); const ta = new THREE.Mesh(new THREE.CylinderGeometry(0.01, 0.07, 0.6, 5), goldM); ta.position.set(x, 5.3, zc + 0.3); root.add(ta); }
  }

  // lamp posts and clown cut-outs hugging the fence (kept clear of the walkable cells)
  const lampM = new THREE.MeshBasicMaterial({ color: "#ffd890", toneMapped: false });
  const lampSpots = [[12, 27.35], [27, 27.35], [92, 27.35], [106, 27.35], [30, 86.65], [45, 86.65], [75, 86.65], [90, 86.65], [116.65, 66], [116.65, 80], [3.35, 72], [66, 3.35], [75, 3.35]];
  for (const [x, z] of lampSpots) {
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.08, 3.8, 6), ironM); pole.position.set(x, 1.9, z); root.add(pole);
    const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.22, 10, 8), lampM); lamp.position.set(x, 3.95, z); root.add(lamp);
    const hat = new THREE.Mesh(new THREE.ConeGeometry(0.34, 0.25, 8), ironM); hat.position.set(x, 4.2, z); root.add(hat);
  }
  for (const [x, z, ry] of [[36, 86.5, Math.PI], [86, 86.5, Math.PI], [116.5, 72, -Math.PI / 2], [3.55, 74, Math.PI / 2], [68, 3.5, 0], [100, 86.5, Math.PI]]) add(buildCutoutLite(), x, z, ry);
  function buildCutoutLite() {
    const g = new THREE.Group();
    const [c, ctx] = canvas(256, 384);
    ctx.fillStyle = "#1a1030"; ctx.fillRect(0, 0, 256, 384);
    for (let i = 0; i < 8; i++) { ctx.fillStyle = i % 2 ? "#c8161e" : "#f0e2c0"; ctx.fillRect(i * 32, 200, 32, 184); }
    ctx.fillStyle = "#f2d36b"; ctx.beginPath(); ctx.arc(128, 120, 80, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = "#efe6d6"; ctx.beginPath(); ctx.arc(128, 125, 60, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = "#d02020"; ctx.beginPath(); ctx.arc(128, 130, 12, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = "#111"; for (const x of [100, 156]) { ctx.beginPath(); ctx.arc(x, 105, 9, 0, Math.PI * 2); ctx.fill(); }
    ctx.strokeStyle = "#111"; ctx.lineWidth = 6; ctx.beginPath(); ctx.arc(128, 150, 34, 0.15 * Math.PI, 0.85 * Math.PI); ctx.stroke();
    weather(ctx, 256, 384, 0.6);
    const t = tex(c); t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
    const m = new THREE.Mesh(new THREE.PlaneGeometry(1.5, 2.25), new THREE.MeshStandardMaterial({ map: t, side: THREE.DoubleSide, roughness: 1 })); m.position.y = 1.2; g.add(m);
    return g;
  }

  // ------------------------------------------------------------------ all decorative bulbs, one instanced mesh
  const sb = new THREE.InstancedMesh(new THREE.SphereGeometry(0.07, 6, 4), new THREE.MeshBasicMaterial({ toneMapped: false }), bulbSpots.length);
  const palette = ["#ffcd70", "#ff4a3a", "#ffcd70", "#70d8ff", "#ffcd70"].map((c) => new THREE.Color(c).multiplyScalar(2.2));
  bulbSpots.forEach((p, i) => { dummy.position.copy(p); dummy.updateMatrix(); sb.setMatrixAt(i, dummy.matrix); sb.setColorAt(i, palette[i % palette.length]); });
  root.add(sb);
  let bt = 0;
  anim.push((_, dt) => {
    bt += dt; if (bt < 0.25) return; bt = 0;
    const k = Math.floor(performance.now() / 250);
    for (let i = 0; i < bulbSpots.length; i++) sb.setColorAt(i, Math.random() < 0.012 ? off : palette[(i + k) % palette.length]);
    sb.instanceColor.needsUpdate = true;
  });
  // the animals are still in there
  let blink = 0;
  anim.push((_, dt) => { blink -= dt; if (blink > 0) return; blink = rnd(0.4, 2.2); eyes.forEach((e) => { e.visible = Math.random() > 0.35; }); });

  // ------------------------------------------------------------------ silhouettes beyond the fence
  const far = new THREE.MeshStandardMaterial({ color: "#0b0e10" });
  const sideTent = (x: number, z: number, r: number, h: number, a: string, b: string) => {
    const g = new THREE.Group(); g.position.set(x, 0, z);
    const m = new THREE.MeshStandardMaterial({ map: radial(a, b, 16), side: THREE.DoubleSide, roughness: 1, color: "#8a8a8a" });
    const wall = new THREE.Mesh(new THREE.CylinderGeometry(r, r, h, 16, 1, true), m); wall.position.y = h / 2;
    const roofM = new THREE.Mesh(new THREE.ConeGeometry(r * 1.12, h * 0.95, 16, 1, true), m); roofM.position.y = h * 1.45;
    const tip = new THREE.Mesh(new THREE.SphereGeometry(r * 0.07, 8, 6), goldM); tip.position.y = h * 1.95 + 0.2;
    g.add(wall, roofM, tip); root.add(g);
  };
  const W = COLS * S, D = ROWS * S;
  sideTent(-16, D * 0.3, 7, 5, BLUE, CREAM); sideTent(-18, D * 0.78, 8, 6, RED, "#f0c84a");
  sideTent(W + 15, D * 0.35, 7, 5, "#2f7a3a", CREAM); sideTent(W + 17, D * 0.8, 8, 6, "#5a1f7a", "#f0c84a");
  sideTent(W * 0.28, -17, 9, 6, RED, CREAM); sideTent(W * 0.78, -19, 8, 5.5, BLUE, "#f0c84a");
  sideTent(W * 0.4, D + 17, 8, 5.5, RED, CREAM); sideTent(W * 0.85, D + 16, 6, 4.5, "#5a1f7a", "#f0c84a");
  for (let i = 0; i < 10; i++) { // dead trees
    const a = (i / 10) * Math.PI * 2 + 0.3, tx = W / 2 + Math.cos(a) * (W * 0.62), tz = D / 2 + Math.sin(a) * (D * 0.75);
    const tr = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.45, 9, 6), far); tr.position.set(tx, 4.5, tz); root.add(tr);
    for (let k = 0; k < 3; k++) { const br = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.14, 4, 5), far); br.position.set(tx + rnd(-1, 1), 7 + k, tz + rnd(-1, 1)); br.rotation.set(rnd(-1, 1), 0, rnd(-1.1, 1.1)); root.add(br); }
  }

  return { colliders, update: (t: number, dt: number) => { for (const f of anim) f(t, dt); } };
}
