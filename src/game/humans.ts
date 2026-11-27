// @ts-nocheck -- procedural character builder (three.js scene graph)
// Brand-new human models: sculpted lathe limbs, a painted anatomical face (iris, lids, lips, nose shading),
// strand-textured hair in several styles, hands with fingers, shoes, collars, belts, caps and dresses.
// Built facing +Z, feet on y = 0, ~1.78 m tall at scale 1.
import * as THREE from "three";

export type HairStyle = "short" | "side" | "long" | "ponytail" | "bun" | "bald" | "buzz" | "curly";
export interface HumanOpts {
  shirt: string; pants: string; hair: string;
  skin?: string; eyes?: string; shoes?: string;
  scale?: number; cap?: string; mustache?: boolean; beard?: boolean; glasses?: boolean;
  female?: boolean; child?: boolean; dress?: boolean; longSleeves?: boolean;
  hairStyle?: HairStyle; seed?: number; lite?: boolean;
}
export interface Human {
  root: THREE.Group; body: THREE.Group; torso: THREE.Group; head: THREE.Group;
  legs: THREE.Group[]; knees: THREE.Group[]; arms: THREE.Group[]; elbows: THREE.Group[];
}

const SKINS = ["#f1cfb3", "#e8bf9a", "#d9a982", "#c08a63", "#8d5a3b", "#f4d9c4"];
const lerp = THREE.MathUtils.lerp;

// ---------------------------------------------------------------- textures
const cache = new Map<string, THREE.CanvasTexture>();
function tex(key: string, w: number, h: number, draw: (g: CanvasRenderingContext2D, w: number, h: number) => void, repeat = false) {
  const hit = cache.get(key); if (hit) return hit;
  const c = document.createElement("canvas"); c.width = w; c.height = h;
  draw(c.getContext("2d")!, w, h);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  cache.set(key, t); return t;
}
function rng(seed: number) { let s = Math.floor(Math.abs(seed) * 2147483646) % 2147483646 + 1; return () => (s = (s * 16807) % 2147483647) / 2147483647; }

/** Grey woven-cloth map: multiplied by the material colour it gives believable fabric without tinting. */
function fabricTex(kind: "knit" | "denim" | "cotton") {
  return tex("fab" + kind, 128, 128, (g, w, h) => {
    g.fillStyle = "#e6e6e6"; g.fillRect(0, 0, w, h);
    const r = rng(kind.length * 0.137);
    if (kind === "denim") {
      for (let i = 0; i < w; i += 2) { g.fillStyle = `rgba(0,0,0,${0.05 + r() * 0.08})`; g.fillRect(i, 0, 1, h); }
      for (let i = 0; i < h; i += 3) { g.fillStyle = `rgba(255,255,255,${0.05 + r() * 0.08})`; g.fillRect(0, i, w, 1); }
    } else if (kind === "knit") {
      for (let y = 0; y < h; y += 4) for (let x = 0; x < w; x += 4) {
        g.fillStyle = (x / 4 + y / 4) % 2 ? "rgba(0,0,0,0.045)" : "rgba(255,255,255,0.06)";
        g.beginPath(); g.ellipse(x + 2, y + 2, 1.7, 2.3, 0, 0, 7); g.fill();
      }
    } else {
      for (let i = 0; i < 1800; i++) { g.fillStyle = r() < 0.5 ? "rgba(0,0,0,0.05)" : "rgba(255,255,255,0.1)"; g.fillRect(r() * w, r() * h, 2, 1); }
    }
  }, true);
}

/** Hair strands running from crown (v=1) down (v=0). */
function hairTex(col: string) {
  return tex("hair" + col, 256, 256, (g, w, h) => {
    const base = new THREE.Color(col);
    g.fillStyle = col; g.fillRect(0, 0, w, h);
    const r = rng(base.getHex() * 1e-7 + 0.3);
    for (let i = 0; i < 900; i++) {
      const l = r() < 0.5 ? 0.14 : -0.2;
      const c = base.clone().offsetHSL(0, 0, l * r());
      g.strokeStyle = `rgba(${c.r * 255 | 0},${c.g * 255 | 0},${c.b * 255 | 0},${0.35 + r() * 0.5})`;
      g.lineWidth = 0.8 + r() * 1.6;
      const x = r() * w; g.beginPath(); g.moveTo(x, 0); g.bezierCurveTo(x + (r() - 0.5) * 14, h * 0.35, x + (r() - 0.5) * 18, h * 0.7, x + (r() - 0.5) * 12, h); g.stroke();
    }
    const sh = g.createLinearGradient(0, 0, 0, h); sh.addColorStop(0, "rgba(255,255,255,0.12)"); sh.addColorStop(0.5, "rgba(0,0,0,0)"); sh.addColorStop(1, "rgba(0,0,0,0.3)");
    g.fillStyle = sh; g.fillRect(0, 0, w, h);
  }, true);
}

/**
 * Painted head texture. Equirectangular on a sphere: u = .25 is straight ahead (+Z); y/H = theta/PI.
 * Feature sizes are given in metres and converted so ovals stay round on the curved skull.
 */
function faceTex(o: { skin: string; hair: string; eyes: string; female: boolean; child: boolean; mustache: boolean; beard: boolean; seed: number }) {
  const key = `face${o.skin}${o.hair}${o.eyes}${o.female}${o.child}${o.mustache}${o.beard}${Math.floor(o.seed * 6)}`;
  return tex(key, 1024, 512, (g, W, H) => {
    const R = 0.105, r = rng(o.seed + 0.11);
    const skin = new THREE.Color(o.skin);
    const shade = (l: number, s = 0) => "#" + skin.clone().offsetHSL(0, s, l).getHexString();
    const X = (dx: number, th: number) => (0.25 + dx / (R * Math.max(0.35, Math.sin(th))) / (Math.PI * 2)) * W;
    const Y = (th: number) => (th / Math.PI) * H;
    const sw = (w: number, th: number) => (w / (R * Math.max(0.35, Math.sin(th))) / (Math.PI * 2)) * W;
    const sh = (h: number) => (h / R / Math.PI) * H;
    const oval = (dx: number, th: number, w: number, h: number, fill: string, rot = 0) => { g.fillStyle = fill; g.beginPath(); g.ellipse(X(dx, th), Y(th), sw(w, th) / 2, sh(h) / 2, rot, 0, 7); g.fill(); };
    const soft = (dx: number, th: number, w: number, h: number, rgba: string) => {
      const x = X(dx, th), y = Y(th), rx = sw(w, th) / 2, ry = sh(h) / 2;
      g.save(); g.translate(x, y); g.scale(1, ry / rx);
      const gr = g.createRadialGradient(0, 0, 0, 0, 0, rx); gr.addColorStop(0, rgba); gr.addColorStop(1, rgba.replace(/[\d.]+\)$/, "0)"));
      g.fillStyle = gr; g.beginPath(); g.arc(0, 0, rx, 0, 7); g.fill(); g.restore();
    };
    // base skin with soft vertical shading + faint mottling
    const base = g.createLinearGradient(0, 0, 0, H);
    base.addColorStop(0, shade(0.0)); base.addColorStop(0.55, shade(0.015)); base.addColorStop(1, shade(-0.12));
    g.fillStyle = base; g.fillRect(0, 0, W, H);
    for (let i = 0; i < 2200; i++) { g.fillStyle = r() < 0.5 ? "rgba(255,230,210,0.05)" : "rgba(120,60,40,0.05)"; g.fillRect(r() * W, r() * H, 3, 3); }
    const rosy = o.female || o.child ? 0.28 : 0.2;
    soft(-0.05, 0.6 * Math.PI, 0.05, 0.035, `rgba(220,100,95,${rosy})`); soft(0.05, 0.6 * Math.PI, 0.05, 0.035, `rgba(220,100,95,${rosy})`);
    soft(0, 0.44 * Math.PI, 0.09, 0.03, "rgba(255,255,255,0.07)");
    soft(-0.085, 0.58 * Math.PI, 0.04, 0.1, "rgba(70,30,20,0.18)"); soft(0.085, 0.58 * Math.PI, 0.04, 0.1, "rgba(70,30,20,0.18)");
    if (o.child || r() < 0.18) for (let i = 0; i < 26; i++) { const dx = (r() - 0.5) * 0.09, th = (0.55 + r() * 0.06) * Math.PI; if (Math.abs(dx) < 0.012) continue; oval(dx, th, 0.004, 0.004, "rgba(140,80,50,0.45)"); }
    // eyes
    const eyeTh = (o.child ? 0.545 : 0.52) * Math.PI, ex = o.child ? 0.037 : 0.034, ew = o.child ? 0.03 : 0.027, eh = o.child ? 0.021 : 0.0145;
    const aspect = sw(1, eyeTh) / sh(1);
    for (const s of [-1, 1]) {
      const x = s * ex;
      soft(x, eyeTh + 0.005, ew * 1.9, eh * 3.2, "rgba(90,40,50,0.22)");
      oval(x, eyeTh, ew, eh, "#f7f3ec");
      g.save(); g.beginPath(); g.ellipse(X(x, eyeTh), Y(eyeTh), sw(ew, eyeTh) / 2, sh(eh) / 2, 0, 0, 7); g.clip();
      const ix = X(x, eyeTh), iy = Y(eyeTh) + sh(eh) * 0.04, ir = sh(o.child ? 0.0125 : 0.0098);
      const ig = g.createRadialGradient(ix, iy, ir * 0.15, ix, iy, ir);
      ig.addColorStop(0, new THREE.Color(o.eyes).offsetHSL(0, 0, 0.12).getStyle()); ig.addColorStop(0.75, o.eyes); ig.addColorStop(1, "#14100c");
      g.fillStyle = ig; g.beginPath(); g.ellipse(ix, iy, ir * aspect, ir, 0, 0, 7); g.fill();
      g.fillStyle = "#050505"; g.beginPath(); g.ellipse(ix, iy, ir * 0.42 * aspect, ir * 0.42, 0, 0, 7); g.fill();
      g.fillStyle = "rgba(255,255,255,0.9)"; g.beginPath(); g.arc(ix + ir * 0.4, iy - ir * 0.42, ir * 0.22, 0, 7); g.fill();
      const lid = g.createLinearGradient(0, Y(eyeTh) - sh(eh) / 2, 0, Y(eyeTh) + sh(eh) * 0.1);
      lid.addColorStop(0, "rgba(60,30,25,0.55)"); lid.addColorStop(1, "rgba(60,30,25,0)");
      g.fillStyle = lid; g.fillRect(X(x, eyeTh) - sw(ew, eyeTh), Y(eyeTh) - sh(eh) / 2, sw(ew, eyeTh) * 2, sh(eh) * 0.6);
      g.restore();
      g.strokeStyle = o.female ? "#1a1010" : "rgba(40,22,18,0.85)"; g.lineWidth = o.female ? 3.2 : 2.2; g.lineCap = "round";
      g.beginPath(); g.ellipse(X(x, eyeTh), Y(eyeTh), sw(ew, eyeTh) / 2, sh(eh) / 2, 0, Math.PI * 1.05, Math.PI * 1.95); g.stroke();
      g.strokeStyle = "rgba(120,60,50,0.4)"; g.lineWidth = 1.4; g.beginPath(); g.ellipse(X(x, eyeTh), Y(eyeTh), sw(ew, eyeTh) / 2, sh(eh) / 2, 0, 0.1 * Math.PI, 0.9 * Math.PI); g.stroke();
      if (o.female || o.child) { g.strokeStyle = "rgba(20,10,10,0.9)"; g.lineWidth = 1.6; for (let k = 0; k < 4; k++) { const a = Math.PI * (1.2 + k * 0.2); const px = X(x, eyeTh) + Math.cos(a) * sw(ew, eyeTh) / 2, py = Y(eyeTh) + Math.sin(a) * sh(eh) / 2; g.beginPath(); g.moveTo(px, py); g.lineTo(px + s * 3.4, py - 5); g.stroke(); } }
      g.strokeStyle = "rgba(110,60,45,0.35)"; g.lineWidth = 1.6; g.beginPath(); g.ellipse(X(x, eyeTh), Y(eyeTh) - sh(0.006), sw(ew, eyeTh) * 0.5, sh(eh) * 0.55, 0, Math.PI * 1.1, Math.PI * 1.9); g.stroke();
      // brows
      const bt = eyeTh - Math.PI * (o.child ? 0.07 : 0.062), by = Y(bt), bx = X(x, bt), bw = sw(0.036, bt), bh = sh(o.female ? 0.0058 : 0.0085);
      g.fillStyle = o.hair === "#e8c070" || o.hair === "#caa060" ? "#7a5a30" : o.hair;
      g.beginPath();
      g.moveTo(bx - s * bw * 0.5, by + bh * 0.9);
      g.quadraticCurveTo(bx + s * bw * 0.05, by - bh * 1.5 - (o.female ? 3 : 0), bx + s * bw * 0.55, by + bh * 1.2);
      g.quadraticCurveTo(bx + s * bw * 0.05, by - bh * 0.3, bx - s * bw * 0.5, by + bh * 0.9);
      g.fill();
    }
    // nose
    const nt = 0.6 * Math.PI;
    for (const s of [-1, 1]) { soft(s * 0.014, 0.55 * Math.PI, 0.012, 0.05, "rgba(90,45,30,0.2)"); soft(s * 0.0175, nt + 0.02, 0.016, 0.014, "rgba(95,45,35,0.28)"); oval(s * 0.0095, nt + 0.052, 0.0075, 0.0042, "rgba(50,20,18,0.78)"); }
    soft(0, nt + 0.015, 0.012, 0.013, "rgba(255,240,230,0.22)");
    soft(0, nt + 0.08, 0.034, 0.014, "rgba(90,40,30,0.16)");
    // mouth
    const mt = 0.715 * Math.PI, mw = o.child ? 0.044 : 0.05, smile = o.child ? 0.0045 : 0.0025;
    const lip = o.female ? "#b83a4c" : o.child ? "#cf6f6a" : shade(-0.16, 0.05);
    const mx0 = X(-mw / 2, mt), mx1 = X(mw / 2, mt), my = Y(mt);
    g.fillStyle = o.female ? "#c54a5c" : shade(-0.1, 0.06);
    g.beginPath(); g.moveTo(mx0, my); g.quadraticCurveTo(X(0, mt), my + sh(0.017), mx1, my); g.quadraticCurveTo(X(0, mt), my + sh(0.002 - smile), mx0, my); g.fill();
    g.fillStyle = lip;
    g.beginPath(); g.moveTo(mx0, my); g.quadraticCurveTo(X(-0.011, mt), my - sh(0.009), X(0, mt), my - sh(0.006)); g.quadraticCurveTo(X(0.011, mt), my - sh(0.009), mx1, my); g.quadraticCurveTo(X(0, mt), my + sh(0.003 - smile), mx0, my); g.fill();
    g.strokeStyle = "rgba(60,20,20,0.85)"; g.lineWidth = 2.2; g.beginPath(); g.moveTo(mx0 - 3, my - sh(smile)); g.quadraticCurveTo(X(0, mt), my + sh(0.0035), mx1 + 3, my - sh(smile)); g.stroke();
    soft(0, mt + 0.075, 0.03, 0.01, "rgba(255,255,255,0.12)"); soft(0, mt - 0.05, 0.016, 0.014, "rgba(90,40,30,0.12)");
    // facial hair
    if (o.mustache || o.beard) {
      g.fillStyle = o.hair;
      if (o.mustache) { g.globalAlpha = 0.95; g.beginPath(); g.moveTo(X(-0.027, mt - 0.07), Y(mt - 0.05)); g.quadraticCurveTo(X(0, mt - 0.1), Y(mt - 0.085), X(0.027, mt - 0.07), Y(mt - 0.05)); g.quadraticCurveTo(X(0.02, mt - 0.02), Y(mt - 0.03), X(0, mt - 0.05), Y(mt - 0.045)); g.quadraticCurveTo(X(-0.02, mt - 0.02), Y(mt - 0.03), X(-0.027, mt - 0.07), Y(mt - 0.05)); g.fill(); g.globalAlpha = 1; }
      if (o.beard) for (let i = 0; i < 2600; i++) { const dx = (r() - 0.5) * 0.12, th = (0.64 + r() * 0.22) * Math.PI; if (Math.abs(dx) > 0.06 - (th / Math.PI - 0.64) * 0.1) continue; g.fillStyle = `rgba(${o.hair === "#8a8580" ? "130,128,124" : "40,28,20"},${0.25 + r() * 0.4})`; g.fillRect(X(dx, th), Y(th), 2, 2); }
    } else if (!o.female && !o.child) for (let i = 0; i < 700; i++) { const dx = (r() - 0.5) * 0.1, th = (0.66 + r() * 0.2) * Math.PI; if (Math.abs(dx) > 0.05) continue; g.fillStyle = "rgba(60,40,30,0.14)"; g.fillRect(X(dx, th), Y(th), 2, 2); }
    for (const s of [-1, 1]) soft(s * 0.105, 0.55 * Math.PI, 0.03, 0.05, "rgba(120,60,45,0.25)");
  });
}

// ---------------------------------------------------------------- geometry helpers
/** Tapered limb: rounded cap at the joint (y=0 .. +r0) running down `len` to a rounded end. */
function limbGeo(r0: number, r1: number, len: number, bulge = 0.1, seg = 14) {
  const pts: THREE.Vector2[] = [], capN = 5, n = 8;
  for (let i = 0; i <= capN; i++) { const a = (i / capN) * Math.PI / 2; pts.push(new THREE.Vector2(Math.max(0.0001, Math.sin(a) * r0), Math.cos(a) * r0)); }
  for (let i = 1; i < n; i++) { const t = i / n; pts.push(new THREE.Vector2(lerp(r0, r1, t) * (1 + bulge * Math.sin(Math.PI * t)), -t * len)); }
  for (let i = 0; i <= capN; i++) { const a = (i / capN) * Math.PI / 2; pts.push(new THREE.Vector2(Math.max(0.0001, Math.cos(a) * r1), -len - Math.sin(a) * r1)); }
  return new THREE.LatheGeometry(pts.reverse(), seg);
}
function lathe(profile: [number, number][], seg = 20) {
  return new THREE.LatheGeometry(profile.map(([r, y]) => new THREE.Vector2(Math.max(0.0001, r), y)), seg);
}
/** Skull: sphere tapered toward the chin with a slightly forward jaw. */
function headGeo(R: number, child: boolean) {
  const g = new THREE.SphereGeometry(R, 40, 32), p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    let x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    const t = y / R;
    if (t < 0) { const k = Math.pow(-t, 1.6); const tp = child ? 0.2 : 0.3; x *= 1 - tp * k; z *= 1 - tp * 0.7 * k; if (z > 0) z += k * R * 0.05; }
    else { z *= 1 + 0.05 * t; }
    x *= 0.9; y *= child ? 1.05 : 1.12; z *= 1.02;
    p.setXYZ(i, x, y, z);
  }
  g.computeVertexNormals();
  return g;
}
/** Hair cap with a per-direction hairline. */
function hairCap(R: number, front: number, side: number, back: number, lift = 0, seed = 1) {
  const U = 40, V = 14, pos: number[] = [], uv: number[] = [], idx: number[] = [], r = rng(seed);
  const wob = Array.from({ length: U + 1 }, () => 1 + (r() - 0.5) * 0.03);
  for (let i = 0; i <= U; i++) {
    const phi = (i / U) * Math.PI * 2;
    const fwd = Math.sin(phi);                                          // +1 front, -1 back
    const tMax = fwd > 0 ? lerp(side, front, Math.pow(fwd, 1.4)) : lerp(side, back, Math.pow(-fwd, 1.1));
    for (let j = 0; j <= V; j++) {
      const th = (j / V) * tMax * Math.PI, rr = R * (1 + 0.05 * Math.pow(j / V, 0.5)) * wob[i];
      pos.push(-Math.cos(phi) * Math.sin(th) * rr * 0.9, Math.cos(th) * rr * 1.12 + lift, Math.sin(phi) * Math.sin(th) * rr * 1.03);
      uv.push(i / U * 3, 1 - j / V);
    }
  }
  for (let i = 0; i < U; i++) for (let j = 0; j < V; j++) { const a = i * (V + 1) + j, b = a + V + 1; idx.push(a, a + 1, b, b, a + 1, b + 1); }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

// ---------------------------------------------------------------- builder
export function buildHuman(o: HumanOpts): Human {
  const seed = o.seed ?? Math.random();
  const female = !!o.female, child = !!o.child, lite = !!o.lite;
  const skinC = o.skin ?? SKINS[Math.floor(seed * 97) % SKINS.length];
  const eyeC = o.eyes ?? ["#4a6a8a", "#5a3a22", "#4a7a52", "#6a4a2a", "#3a5a7a"][Math.floor(seed * 53) % 5];
  const hairStyle: HairStyle = o.hairStyle ?? (female ? "long" : "short");
  const M = (color: string, p: { map?: THREE.Texture | null; rough?: number; metal?: number; side?: number } = {}) =>
    lite
      ? new THREE.MeshLambertMaterial({ color, map: p.map ?? null, side: p.side ?? THREE.FrontSide })
      : new THREE.MeshStandardMaterial({ color, map: p.map ?? null, roughness: p.rough ?? 0.85, metalness: p.metal ?? 0, side: p.side ?? THREE.FrontSide });
  const skinM = M(skinC, { rough: 0.55 });
  const shirtM = M(o.shirt, { map: fabricTex(o.longSleeves ? "cotton" : "knit"), rough: 0.9 });
  const pantsM = M(o.pants, { map: fabricTex("denim"), rough: 0.88 });
  const shoeM = M(o.shoes ?? "#1b1815", { rough: 0.45 });
  const soleM = M("#e8e2d6", { rough: 0.7 });
  const darkM = M("#15120f", { rough: 0.5 });
  const hairM = M("#ffffff", { map: hairTex(o.hair), rough: 0.6, side: THREE.DoubleSide });
  const segs = lite ? 9 : 14;

  const root = new THREE.Group(), body = new THREE.Group(); root.add(body);
  const add = (geo: THREE.BufferGeometry, m: THREE.Material, x: number, y: number, z: number, parent: THREE.Object3D = body) => { const me = new THREE.Mesh(geo, m); me.position.set(x, y, z); parent.add(me); return me; };

  const HIP = 0.92;
  const torso = new THREE.Group(); torso.position.set(0, HIP, 0); body.add(torso);
  const waistR = female ? 0.118 : 0.138, hipR = female ? 0.178 : 0.158, chestR = female ? 0.168 : 0.185, shR = female ? 0.168 : 0.2;
  const depth = female ? 0.66 : 0.7;
  const prof: [number, number][] = [[0.001, -0.07], [hipR * 0.75, -0.06], [hipR, -0.015], [hipR * 0.96, 0.05], [waistR, 0.15], [lerp(waistR, chestR, 0.45), 0.26], [chestR, 0.37], [shR, 0.47], [shR * 0.85, 0.53], [0.075, 0.57], [0.058, 0.6], [0.001, 0.6]];
  const trunk = add(lathe(prof, lite ? 14 : 24), shirtM, 0, 0, 0, torso); trunk.scale.set(1.18, 1, depth);
  if (female && !o.dress) { [-1, 1].forEach((s) => add(new THREE.SphereGeometry(0.056, 12, 10), shirtM, s * 0.06, 0.36, 0.085, torso).scale.set(1, 0.9, 0.85)); }
  add(new THREE.CylinderGeometry(0.05, 0.058, 0.14, segs), skinM, 0, 0.62, 0.006, torso);
  const collar = add(new THREE.TorusGeometry(0.068, 0.017, 8, 20), shirtM, 0, 0.585, 0.004, torso); collar.rotation.x = Math.PI / 2; collar.scale.set(1.15, 1, 1.0);
  if (!o.longSleeves && !o.dress && !child) { const vneck = add(new THREE.ConeGeometry(0.05, 0.1, 3), skinM, 0, 0.555, 0.062, torso); vneck.rotation.set(Math.PI, 0, 0); vneck.scale.set(1, 1, 0.3); }
  if (!o.dress) {
    const bm = M("#15120f", { rough: 0.5, side: THREE.DoubleSide });
    const belt = add(new THREE.CylinderGeometry(hipR * 0.93, hipR * 0.96, 0.035, 22, 1, true), bm, 0, 0.08, 0, torso); belt.scale.set(1.18, 1, depth);
    add(new THREE.BoxGeometry(0.04, 0.032, 0.012), M("#c9a64a", { metal: 0.6, rough: 0.35 }), 0, 0.08, hipR * depth * 0.96 + 0.002, torso);
  }
  const pelvis = add(new THREE.SphereGeometry(hipR * 1.02, 16, 12), o.dress ? shirtM : pantsM, 0, -0.04, 0, torso); pelvis.scale.set(1.18, 0.62, depth + 0.04);
  if (o.dress) {
    const skirt = add(lathe([[hipR * 1.1, 0.06], [hipR * 1.3, -0.1], [hipR * 1.6, -0.3], [hipR * 1.85, -0.5], [hipR * 1.87, -0.52], [hipR * 1.7, -0.5], [hipR * 1.1, 0.04]], 26), M(o.shirt, { map: fabricTex("cotton"), side: THREE.DoubleSide }), 0, 0, 0, torso);
    skirt.scale.set(1.1, 1, 0.9);
    const hem = add(new THREE.TorusGeometry(hipR * 1.85, 0.012, 6, 28), M("#f4eadc"), 0, -0.51, 0, torso); hem.rotation.x = Math.PI / 2; hem.scale.set(1.1, 0.9, 1);
  }

  // ---- head
  const head = new THREE.Group(); torso.add(head);
  const HR = 0.105, hs = child ? 1.2 : 1;
  head.scale.setScalar(hs); head.position.set(0, child ? 0.69 : 0.665, 0.012);
  const faceM = M("#ffffff", { map: faceTex({ skin: skinC, hair: o.hair, eyes: eyeC, female, child, mustache: !!o.mustache, beard: !!o.beard, seed }), rough: 0.55 });
  add(headGeo(HR, child), faceM, 0, 0.09, 0, head);
  const nose = add(new THREE.SphereGeometry(0.012, 10, 8), skinM, 0, 0.067, HR * 1.0 + 0.002, head); nose.scale.set(0.8, 1.3, 1.0); nose.rotation.x = 0.35;
  for (const s of [-1, 1]) { const ear = add(new THREE.SphereGeometry(0.026, 10, 8), skinM, s * HR * 0.88, 0.085, -0.004, head); ear.scale.set(0.38, 1.0, 0.72); ear.rotation.z = s * -0.12; }
  if (hairStyle !== "bald") {
    const buzz = hairStyle === "buzz";
    const front = buzz ? 0.3 : hairStyle === "side" ? 0.4 : 0.37, side = buzz ? 0.42 : 0.5, back = buzz ? 0.52 : hairStyle === "long" ? 0.72 : 0.64;
    add(hairCap(HR * (buzz ? 1.012 : 1.045), front, side, back, 0.09, seed), buzz ? M(o.hair, { rough: 0.9 }) : hairM, 0, 0, 0, head);
    if (hairStyle === "long") {
      const sheet = add(new THREE.CylinderGeometry(HR * 1.06, HR * 0.78, 0.36, 24, 6, true, Math.PI * 0.32, Math.PI * 1.36), hairM, 0, -0.07, -0.014, head);
      sheet.scale.set(0.92, 1, 1.04);
      for (const s of [-1, 1]) { const lock = add(limbGeo(0.026, 0.018, 0.17, 0.15, 8), hairM, s * HR * 0.92, 0.04, 0.02, head); lock.rotation.z = s * 0.06; }
    }
    if (hairStyle === "ponytail") {
      const tail = add(limbGeo(0.032, 0.016, 0.24, 0.25, 10), hairM, 0, 0.17, -HR * 1.0, head); tail.rotation.x = -0.55;
      add(new THREE.TorusGeometry(0.03, 0.01, 6, 12), M("#d84a6a"), 0, 0.17, -HR * 0.98, head).rotation.x = Math.PI / 2 + 0.35;
    }
    if (hairStyle === "bun") add(new THREE.SphereGeometry(0.06, 14, 10), hairM, 0, 0.27, -0.05, head);
    if (hairStyle === "curly") {
      const rr = rng(seed * 7 + 2), sg = new THREE.SphereGeometry(0.03, 8, 6);
      for (let i = 0; i < 46; i++) { const a = rr() * Math.PI * 2, b = rr() * 0.85 * Math.PI * 0.5; const x = Math.cos(a) * Math.sin(b) * HR * 1.08, y = 0.09 + Math.cos(b) * HR * 1.15, z = Math.sin(a) * Math.sin(b) * HR * 1.05; if (z > 0.04 && b > 0.9) continue; add(sg, hairM, x * 0.92, y, z, head); }
    }
  }
  if (o.glasses) {
    for (const s of [-1, 1]) add(new THREE.TorusGeometry(0.026, 0.0035, 6, 18), darkM, s * 0.036, 0.098, HR * 1.0 + 0.004, head);
    add(new THREE.BoxGeometry(0.02, 0.004, 0.004), darkM, 0, 0.1, HR * 1.0 + 0.004, head);
    for (const s of [-1, 1]) add(new THREE.BoxGeometry(0.003, 0.003, 0.1), darkM, s * 0.062, 0.098, HR * 0.55, head);
  }
  if (o.cap) {
    const capM = M(o.cap, { map: fabricTex("cotton"), rough: 0.8 });
    const crown = add(new THREE.SphereGeometry(HR * 1.1, 24, 12, 0, Math.PI * 2, 0, Math.PI * 0.5), capM, 0, 0.185, -0.005, head); crown.scale.set(0.98, 0.82, 1.08);
    add(new THREE.CylinderGeometry(HR * 1.1, HR * 1.12, 0.035, 24, 1, true), M("#12100e", { rough: 0.6, side: THREE.DoubleSide }), 0, 0.172, -0.003, head).scale.set(0.97, 1, 1.07);
    const visor = add(new THREE.CircleGeometry(0.1, 20, 0, Math.PI), M("#15120f", { rough: 0.5, side: THREE.DoubleSide }), 0, 0.17, HR * 1.0 + 0.012, head); visor.rotation.x = -Math.PI / 2 + 0.2; visor.rotation.z = Math.PI; visor.scale.set(1, 0.7, 1);
    add(new THREE.CircleGeometry(0.012, 10), M("#d8b84a", { metal: 0.7, rough: 0.3 }), 0, 0.225, HR * 1.05, head).rotation.x = -0.35;
  }

  // ---- arms (pivot at shoulder). Short sleeves end at the elbow; long sleeves cover the forearm too.
  const arms: THREE.Group[] = [], elbows: THREE.Group[] = [];
  const armR = female ? 0.04 : 0.05, longS = !!o.longSleeves;
  for (const s of [-1, 1]) {
    const sh = new THREE.Group(); sh.position.set(s * (female ? 0.19 : 0.225), 0.475, 0); torso.add(sh); arms.push(sh);
    add(new THREE.SphereGeometry(armR * 1.06, 12, 10), shirtM, 0, 0, 0, sh);
    add(limbGeo(armR * 1.08, armR * 0.88, 0.27, 0.06, segs), shirtM, 0, 0, 0, sh);
    const el = new THREE.Group(); el.position.set(0, -0.28, 0); sh.add(el); elbows.push(el);
    add(new THREE.SphereGeometry(armR * 0.9, 10, 8), longS ? shirtM : skinM, 0, 0, 0, el);
    add(limbGeo(armR * 0.88, armR * 0.62, 0.25, 0.1, segs), longS ? shirtM : skinM, 0, 0, 0, el);
    if (longS) add(new THREE.CylinderGeometry(armR * 0.66, armR * 0.66, 0.025, 12), M("#f1ead8"), 0, -0.245, 0, el);
    const hand = new THREE.Group(); hand.position.set(0, -0.265, 0); el.add(hand);
    add(new THREE.SphereGeometry(0.036, 10, 8), skinM, 0, -0.04, 0, hand).scale.set(0.95, 1.15, 0.55);
    const fing = add(limbGeo(0.0165, 0.012, 0.045, 0.1, 8), skinM, 0, -0.065, 0, hand); fing.scale.set(1.55, 1, 0.7); fing.rotation.x = -0.15;
    const th = add(limbGeo(0.012, 0.009, 0.035, 0.1, 6), skinM, -s * 0.03, -0.035, 0.012, hand); th.rotation.set(-0.3, 0, -s * 0.5);
  }

  // ---- legs (pivot at hip, parented to body so they don't follow torso lean)
  const legs: THREE.Group[] = [], knees: THREE.Group[] = [];
  const legM = o.dress ? skinM : pantsM;
  for (const s of [-1, 1]) {
    const hp = new THREE.Group(); hp.position.set(s * (female ? 0.088 : 0.085), HIP, 0); body.add(hp); legs.push(hp);
    add(limbGeo(female ? 0.077 : 0.082, 0.056, 0.43, 0.08, segs), legM, 0, 0, 0, hp);
    const kn = new THREE.Group(); kn.position.set(0, -0.44, 0); hp.add(kn); knees.push(kn);
    add(new THREE.SphereGeometry(0.056, 10, 8), legM, 0, 0, 0, kn);
    add(limbGeo(0.055, 0.04, 0.4, 0.14, segs), legM, 0, 0, 0, kn);
    if (!o.dress) add(new THREE.CylinderGeometry(0.045, 0.047, 0.03, 12), pantsM, 0, -0.4, 0, kn);
    else add(new THREE.CylinderGeometry(0.043, 0.045, 0.1, 12), M("#f2eee6", { map: fabricTex("knit") }), 0, -0.37, 0, kn);
    const foot = new THREE.Group(); foot.position.set(0, -0.455, 0.008); kn.add(foot);
    add(new THREE.SphereGeometry(0.052, 14, 10), shoeM, 0, 0.0, 0.035, foot).scale.set(0.98, 0.78, 2.15);
    add(new THREE.SphereGeometry(0.047, 10, 8), shoeM, 0, 0.012, -0.03, foot).scale.set(0.95, 0.9, 1);
    add(new THREE.BoxGeometry(0.098, 0.02, 0.255), soleM, 0, -0.033, 0.045, foot);
  }
  root.scale.setScalar(o.scale ?? 1);
  root.traverse((m) => { if (m.isMesh) m.castShadow = !lite; });
  const h: Human = { root, body, torso, head, legs, knees, arms, elbows };
  animHuman(h, 0, 0, 0);
  return h;
}

/** Walk cycle with knee/elbow bend, torso counter-twist and bob. amt 0 = idle. */
export function animHuman(p: Human, phase: number, amt: number, t = 0) {
  const s = Math.sin(phase), c = Math.cos(phase);
  p.legs[0].rotation.x = s * 0.62 * amt; p.legs[1].rotation.x = -s * 0.62 * amt;
  p.knees[0].rotation.x = Math.max(0, -c) * 0.95 * amt + 0.03; p.knees[1].rotation.x = Math.max(0, c) * 0.95 * amt + 0.03;
  p.arms[0].rotation.x = -s * 0.55 * amt + Math.sin(t * 1.3) * 0.02; p.arms[1].rotation.x = s * 0.55 * amt - Math.sin(t * 1.3) * 0.02;
  p.arms[0].rotation.z = 0.06; p.arms[1].rotation.z = -0.06;
  p.elbows[0].rotation.x = -0.12 - Math.max(0, s) * 0.5 * amt; p.elbows[1].rotation.x = -0.12 - Math.max(0, -s) * 0.5 * amt;
  p.torso.rotation.y = s * 0.09 * amt; p.torso.rotation.x = 0.03 * amt;
  p.body.position.y = Math.abs(c) * 0.025 * amt;
  p.head.rotation.y = -s * 0.05 * amt;
}

/** Sitting behind a wheel (hands forward, thighs level). Call once. */
export function poseSeated(p: Human, reach = 1) {
  p.legs.forEach((l) => (l.rotation.x = -1.45)); p.knees.forEach((k) => (k.rotation.x = 0.42));
  p.arms.forEach((a, i) => { a.rotation.x = -0.95 * reach; a.rotation.z = (i ? -1 : 1) * 0.12; });
  p.elbows.forEach((e) => (e.rotation.x = -0.75 * reach));
  p.torso.rotation.x = -0.08;
}
