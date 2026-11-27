import * as THREE from "three";
import type { Bear } from "./bearModel";

// Procedural animation for Barney. One function drives every bone from a set of damped
// "channels", so switching walk → chase → caught (or menu gestures) blends instead of snapping.

export type BearMode = "idle" | "patrol" | "chase" | "caught" | "menu" | "frozen" | "rip";
export type Gesture = "wave" | "talk" | "dance" | "scare" | "look";
export const GESTURE_LEN: Record<Gesture, number> = { wave: 3.6, talk: 4.2, dance: 6.5, scare: 1.5, look: 3.8 };

export interface BearPose {
  mode: BearMode;
  t: number; // global time (s)
  dt: number;
  phase?: number; // walk-cycle phase (rad)
  speed?: number; // 0..1 how fast it moves
  look?: { x: number; y: number }; // -1..1 where the head wants to look
  yawBias?: number; // constant head yaw (menu: counter the body's turn)
  focus?: number; // 0..1 menu "play" hover
  gesture?: { name: Gesture; t: number } | null;
}

const CH = [
  "torsoX", "torsoY", "torsoZ", "headX", "headY", "headZ", "jaw", "dip",
  "shL", "abL", "elL", "fzL", "shR", "abR", "elR", "fzR", "curlL", "curlR",
  "hipL", "kneeL", "ankL", "hipR", "kneeR", "ankR",
  "earL", "earR", "brow", "pupil", "eyeS", "shake", "splay",
] as const;
type Ch = (typeof CH)[number];
type Targets = Record<Ch, number>;

const lerp = THREE.MathUtils.lerp;
const clamp = THREE.MathUtils.clamp;
const smooth = (a: number, b: number, x: number) => { const k = clamp((x - a) / (b - a), 0, 1); return k * k * (3 - 2 * k); };

export function animateBear(b: Bear, p: BearPose): { bob: number } {
  const a = b.anim;
  if (a.init !== 1) {
    for (const c of CH) a[c] = 0;
    a.pupil = 1; a.eyeS = 1;
    Object.assign(a, { init: 1, blinkT: 1.5, blinkP: 1, twT: 1.2, twX: 0, twY: 0, twZ: 0, twE: 0, twS: 1, ring: 0, keyA: 0, fT: 0.5, fV: 0 });
  }
  const { t, dt, mode } = p;
  const sp = clamp(p.speed ?? 0, 0, 1);
  const ph = p.phase ?? 0;
  const look = p.look ?? { x: 0, y: 0 };
  const focus = p.focus ?? 0;
  const chase = mode === "chase";
  const g = {} as Targets;
  for (const c of CH) g[c] = 0;
  g.pupil = 1; g.eyeS = 1;

  // ------------------------------------------------ idle baseline (weight shift, breathing, sway)
  const breath = Math.sin(t * 1.7);
  g.torsoX = 0.03 + breath * 0.012;
  g.torsoZ = Math.sin(t * 0.55) * 0.02;
  g.headX = 0.06 + look.y * 0.3;
  g.headY = look.x * 0.55 + (p.yawBias ?? 0);
  g.headZ = Math.sin(t * 0.8) * 0.06;
  g.jaw = 0.05 + (breath * 0.5 + 0.5) * 0.015;
  g.shL = 0.05 + Math.sin(t * 1.1) * 0.04;
  g.shR = 0.05 + Math.sin(t * 1.1 + 1.3) * 0.04;
  g.abL = 0.1 + breath * 0.012;
  g.abR = 0.12 + breath * 0.012;
  g.elL = -0.18;
  g.elR = -0.26;
  g.curlL = 0.38; g.curlR = 0.5;
  g.kneeL = 0.06; g.kneeR = 0.09;
  g.hipL = -0.02 + Math.sin(t * 0.55) * 0.015; g.hipR = 0.02 - Math.sin(t * 0.55) * 0.015;
  g.earL = 0.04 + Math.sin(t * 0.7) * 0.03; g.earR = 0.06 + Math.sin(t * 0.9 + 1) * 0.03;
  g.brow = 0.02;
  let bob = Math.sin(t * 1.7) * 0.008;

  // ------------------------------------------------ walking (hips swing, knees bend on the forward swing)
  if (sp > 0.02 && (mode === "patrol" || chase || mode === "idle")) {
    const k = sp;
    const sA = Math.sin(ph), sB = Math.sin(ph + Math.PI);
    const cA = Math.cos(ph), cB = Math.cos(ph + Math.PI);
    const stride = chase ? 0.78 : 0.62;
    g.hipL = -sA * stride * k;
    g.hipR = -sB * stride * k;
    g.kneeL = 0.08 + Math.max(0, cA) * (chase ? 1.25 : 0.95) * k;
    g.kneeR = 0.1 + Math.max(0, cB) * (chase ? 1.25 : 0.95) * k;
    g.ankL = -(g.hipL + g.kneeL) * 0.65;
    g.ankR = -(g.hipR + g.kneeR) * 0.65;
    g.torsoY = sA * 0.16 * k;
    g.torsoZ = sA * 0.05 * k;
    g.torsoX += (chase ? 0.3 : 0.08) * k;
    g.headY -= g.torsoY * 0.8; // head stays on target
    g.shL = sA * 0.55 * k + 0.05;
    g.shR = sB * 0.55 * k + 0.05;
    g.elL = -(0.2 + 0.55 * k * Math.max(0, -sA));
    g.elR = -(0.26 + 0.55 * k * Math.max(0, -sB));
    bob = Math.abs(cA) * (chase ? 0.13 : 0.09) * k - 0.02 * k;
  }

  if (chase) {
    // predator lunge: low, clawing, jaws snapping
    const k = Math.max(0.35, sp);
    g.torsoX += 0.12;
    g.headX = -0.1 + look.y * 0.2;
    g.headZ += Math.sin(t * 6) * 0.08;
    g.jaw = 0.5 + Math.abs(Math.sin(t * 13)) * 0.32;
    g.shL = -1.0 + Math.sin(ph) * 0.55 * k;
    g.shR = -1.15 - Math.sin(ph) * 0.55 * k;
    g.abL = 0.25; g.abR = 0.3;
    g.elL = -0.35; g.elR = -0.3;
    g.curlL = 0.12 + Math.abs(Math.sin(t * 9)) * 0.3; g.curlR = 0.1 + Math.abs(Math.cos(t * 9)) * 0.3;
    g.earL = 0.55; g.earR = 0.6;
    g.brow = 0.4; g.pupil = 0.5; g.eyeS = 1.2; g.shake = 0.35;
  }

  if (mode === "caught") {
    const ct = t;
    g.torsoX = 0.5 + Math.sin(ct * 20) * 0.03;
    g.headX = -0.25 + Math.sin(ct * 31) * 0.05;
    g.headZ = Math.sin(ct * 23) * 0.12;
    g.jaw = 0.85 + Math.sin(ct * 40) * 0.1;
    g.shL = -1.6; g.shR = -1.7; g.abL = 0.65; g.abR = 0.7;
    g.elL = -0.25; g.elR = -0.2;
    g.curlL = 0.05; g.curlR = 0.0;
    g.kneeL = 0.5; g.kneeR = 0.5; g.hipL = -0.3; g.hipR = -0.3;
    g.earL = 0.65; g.earR = 0.7; g.brow = 0.5; g.pupil = 0.35; g.eyeS = 1.35; g.shake = 1;
    bob = Math.abs(Math.sin(ct * 14)) * 0.05;
  }

  // shoved by the player: electrical seizure, stiff splayed arms, then a slow reboot
  if (mode === "frozen") {
    const ft = p.phase ?? 0;
    const hit = Math.exp(-ft * 5), reboot = smooth(2.2, 3.2, ft), live = 1 - reboot;
    const jit = (Math.sin(ft * 47) * 0.5 + Math.sin(ft * 31)) * live;
    g.torsoX = -0.3 * (1 - reboot * 0.8) + jit * 0.03;
    g.torsoZ = Math.sin(ft * 60) * 0.04 * hit + 0.05 * live;
    g.headX = -0.35 * live + jit * 0.07; g.headZ = 0.25 * live + Math.sin(ft * 37) * 0.08 * live; g.headY = Math.sin(ft * 25) * 0.15 * live;
    g.jaw = 0.1 + 0.45 * live + Math.sin(ft * 34) * 0.12 * live;
    g.shL = -0.4 * live; g.shR = -0.35 * live; g.abL = 1.0 * live + 0.1; g.abR = 1.05 * live + 0.1; g.elL = -0.2; g.elR = -0.15;
    g.curlL = 0; g.curlR = 0; g.splay = live;
    g.kneeL = 0.2 * live; g.kneeR = 0.15 * live; g.hipL = -0.15 * live; g.hipR = -0.1 * live; g.dip = -0.04 * live;
    g.earL = 0.8 * live; g.earR = 0.8 * live; g.brow = 0.6 * live;
    g.pupil = 0.1 + reboot * 0.5 + (Math.random() < 0.15 * live ? 0.6 : 0); g.eyeS = 0.3 + reboot * 0.7; g.shake = live;
    bob = 0;
  }

  // 4th catch: grabs the arm, rips it off, pulls it in two, stuffs the halves into itself
  if (mode === "rip") {
    const rt = p.phase ?? 0;
    const pull = smooth(0.2, 1.4, rt) * (1 - smooth(1.4, 1.6, rt));
    const tear = smooth(1.5, 1.9, rt), split = smooth(2.6, 3.5, rt), eat = smooth(3.6, 4.5, rt), eatL = smooth(4.4, 5.3, rt);
    const chomp = Math.abs(Math.sin(rt * 14));
    g.torsoX = 0.5 - pull * 0.45 - tear * 0.4 + eat * 0.05 + Math.sin(rt * 22) * 0.025 * (1 - split);
    g.torsoZ = Math.sin(rt * 9) * 0.05 * (1 - eat);
    g.headX = -0.25 - eat * 0.6 * (1 - eatL * 0.7) + Math.sin(rt * 28) * 0.04;
    g.headZ = Math.sin(rt * 23) * 0.12 * (1 - split);
    g.jaw = rt < 3.5 ? 0.85 + Math.sin(rt * 40) * 0.1 : 0.9 - chomp * 0.55 * (1 - eatL * 0.5);
    // left paw (the one that holds the arm) hangs it in front of the face, then pulls sideways
    g.shL = -1.6 + tear * 0.3 + split * 0.5 + eatL * 0.3; g.abL = 0.65 + split * 0.55 - eatL * 0.8; g.elL = -0.25 - tear * 0.5 - split * 0.4 - eatL * 0.9;
    g.shR = -1.7 + tear * 0.5 + split * 0.5 - eat * 1.0; g.abR = 0.7 + split * 0.55 - eat * 0.9; g.elR = -0.2 - tear * 0.5 - split * 0.4 - eat * 1.2;
    g.curlL = 0.9; g.curlR = 0.9;
    g.kneeL = 0.4; g.kneeR = 0.4; g.hipL = -0.25; g.hipR = -0.25;
    g.earL = 0.65; g.earR = 0.7; g.brow = 0.5; g.pupil = 0.35; g.eyeS = 1.35; g.shake = 0.8;
    bob = Math.abs(Math.sin(rt * 10)) * 0.04;
  }

  // ------------------------------------------------ menu gestures
  if (mode === "menu" && p.gesture) {
    const gt = p.gesture.t;
    const dur = GESTURE_LEN[p.gesture.name];
    const w = smooth(0, 0.35, gt) * (1 - smooth(dur - 0.5, dur, gt));
    const o: Partial<Targets> = {};
    switch (p.gesture.name) {
      case "wave":
        Object.assign(o, { abL: 2.3, shL: -0.15, elL: -0.45, fzL: Math.sin(gt * 8) * 0.6, curlL: 0.0, headZ: 0.14, headX: 0.02, jaw: 0.22 + Math.max(0, Math.sin(gt * 3)) * 0.1, torsoZ: -0.06, brow: -0.12, earL: 0.0, earR: 0.0 });
        break;
      case "talk":
        Object.assign(o, {
          jaw: 0.14 + Math.abs(Math.sin(gt * 9.3) * Math.sin(gt * 4.1 + 1)) * 0.38,
          headX: 0.02 + Math.sin(gt * 3.3) * 0.08, headZ: Math.sin(gt * 1.7) * 0.12,
          shR: -0.55 + Math.sin(gt * 2.2) * 0.22, elR: -1.0, abR: 0.35, curlR: 0.1,
          shL: -0.35 + Math.sin(gt * 2.9) * 0.15, elL: -0.8, abL: 0.25, curlL: 0.15, brow: 0.08, eyeS: 1.1,
        });
        break;
      case "dance": {
        const bt = gt * 4.4, s2 = Math.sin(bt / 2);
        Object.assign(o, {
          torsoZ: s2 * 0.15, torsoY: s2 * 0.22, torsoX: 0.05 + Math.abs(Math.sin(bt)) * 0.06,
          dip: -(0.5 + 0.5 * Math.cos(bt * 2 - 0.4)) * 0.1,
          hipL: s2 * 0.3 - 0.08, hipR: -s2 * 0.3 - 0.08,
          kneeL: 0.3 + Math.max(0, s2) * 0.5, kneeR: 0.3 + Math.max(0, -s2) * 0.5,
          ankL: -0.2, ankR: -0.2,
          shL: -1.1 + s2 * 0.7, shR: -1.1 - s2 * 0.7, abL: 0.55, abR: 0.55, elL: -0.7 - s2 * 0.2, elR: -0.7 + s2 * 0.2,
          curlL: 0.1, curlR: 0.1, headZ: s2 * 0.26, headX: Math.sin(bt) * 0.08, jaw: 0.28 + Math.abs(Math.sin(bt * 0.5)) * 0.2,
          earL: Math.sin(bt) * 0.25 + 0.1, earR: -Math.sin(bt) * 0.25 + 0.1, brow: -0.1,
        });
        break;
      }
      case "scare":
        Object.assign(o, {
          torsoX: 0.5, headX: -0.28, jaw: 0.85 + Math.sin(gt * 45) * 0.08, headZ: Math.sin(gt * 33) * 0.1,
          shL: -1.5, shR: -1.65, abL: 0.6, abR: 0.65, elL: -0.3, elR: -0.25, curlL: 0.05, curlR: 0.0,
          kneeL: 0.3, kneeR: 0.3, earL: 0.6, earR: 0.65, brow: 0.4, pupil: 0.35, eyeS: 1.4, shake: 1, dip: -0.05,
        });
        break;
      case "look": {
        const turn = smooth(0.0, 0.25, gt / dur) * (1 - smooth(0.42, 0.5, gt / dur));
        const snap = smooth(0.5, 0.54, gt / dur);
        Object.assign(o, {
          headY: -0.95 * turn + look.x * 0.55 * snap + (p.yawBias ?? 0) * snap,
          headX: -0.1 * turn + 0.05 * snap, headZ: 0.22 * snap - 0.1 * turn,
          jaw: 0.04 + snap * 0.16, brow: 0.3 * snap, pupil: 1 - snap * 0.5, eyeS: 1 + snap * 0.35, shake: snap * 0.2,
        });
        break;
      }
    }
    for (const c of CH) if (o[c] !== undefined) g[c] = lerp(g[c], o[c] as number, w);
  }

  // "play" hovered: Barney leans in, grins and beckons with the metal claw
  if (mode === "menu" && focus > 0.01) {
    const f = focus;
    g.torsoX += 0.1 * f;
    g.headX = lerp(g.headX, 0.12 + look.y * 0.2, f);
    g.jaw = lerp(g.jaw, 0.32 + Math.abs(Math.sin(t * 22)) * 0.05, f);
    g.shR = lerp(g.shR, -0.95, f); g.elR = lerp(g.elR, -0.75, f); g.abR = lerp(g.abR, 0.18, f);
    g.curlR = lerp(g.curlR, 0.5 + Math.sin(t * 6.5) * 0.45, f);
    g.brow = lerp(g.brow, 0.2, f); g.eyeS = lerp(g.eyeS, 1.25, f); g.pupil = lerp(g.pupil, 0.7, f);
  }

  // ------------------------------------------------ damp channels toward targets
  const rate = mode === "caught" || mode === "frozen" ? 24 : mode === "rip" ? 16 : chase ? 14 : mode === "menu" ? (p.gesture?.name === "scare" ? 18 : 6) : 11;
  const kd = 1 - Math.exp(-dt * rate);
  for (const c of CH) a[c] += (g[c] - a[c]) * kd;

  // ------------------------------------------------ events: twitches + blinks (not damped → mechanical snaps)
  a.twT -= dt;
  if (a.twT <= 0) {
    a.twT = rnd(1.2, 4.5) / (chase ? 3 : 1);
    a.twX = rnd(-1, 1) * 0.28; a.twY = rnd(-1, 1) * 0.4; a.twZ = rnd(-1, 1) * 0.3;
    a.twE = (Math.random() < 0.5 ? -1 : 1) * rnd(0.5, 1);
    a.fV = rnd(0.2, 0.6);
  }
  const dec = Math.exp(-dt * 7);
  a.twX *= dec; a.twY *= dec; a.twZ *= dec; a.twE *= Math.exp(-dt * 5); a.fV *= Math.exp(-dt * 4);
  a.blinkT -= dt;
  if (a.blinkT <= 0 && a.blinkP >= 1) { a.blinkP = 0; a.blinkT = rnd(1.5, 5.5); }
  if (a.blinkP < 1) a.blinkP += dt * 8;
  const blink = 1 - Math.sin(Math.min(1, a.blinkP) * Math.PI) * 0.92;
  const shake = a.shake;
  const jx = shake ? (Math.random() - 0.5) * 0.05 * shake : 0;
  const jy = shake ? (Math.random() - 0.5) * 0.05 * shake : 0;

  // ------------------------------------------------ apply to bones
  b.torso.position.y = 1.5 + a.dip * 0.4;
  b.torso.rotation.set(a.torsoX + jx, a.torsoY + jy, a.torsoZ);
  b.head.rotation.set(a.headX + a.twX + jy * 1.4, a.headY + a.twY + jx * 1.4, a.headZ + a.twZ);
  b.jaw.rotation.x = a.jaw;
  b.armL.rotation.set(a.shL, 0, -a.abL);
  b.armR.rotation.set(a.shR, 0, a.abR);
  b.foreL.rotation.set(a.elL, 0, -a.fzL);
  b.foreR.rotation.set(a.elR, 0, a.fzR);
  b.legL.rotation.set(a.hipL, 0, a.splay * -1);
  b.legR.rotation.set(a.hipR, 0, a.splay);
  b.shinL.rotation.x = a.kneeL;
  b.shinR.rotation.x = a.kneeR;
  b.footL.rotation.x = a.ankL;
  b.footR.rotation.x = a.ankR;
  b.earL.rotation.z = -a.earL + (a.twE < 0 ? a.twE * 0.45 : 0);
  b.earR.rotation.z = a.earR + (a.twE > 0 ? a.twE * 0.45 : 0);
  b.browL.rotation.z = -0.33 - a.brow;
  b.browR.rotation.z = 0.33 + a.brow;
  b.browL.position.y = 0.3 - a.brow * 0.04; b.browR.position.y = 0.3 - a.brow * 0.04;
  b.eyeGroupL.scale.set(a.eyeS, blink * a.eyeS, a.eyeS);
  b.eyeGroupR.scale.set(a.eyeS, blink * a.eyeS, a.eyeS);
  b.pupil.scale.set(a.pupil * 1.1, 1.5, 0.6);
  b.pupil.position.set(clamp(look.x * 0.025, -0.03, 0.03), clamp(-look.y * 0.02, -0.02, 0.02), 0.125);
  a.ring += dt * (chase ? 7 : mode === "caught" ? 14 : 1.4);
  b.lensRing.rotation.z = a.ring + Math.sin(a.ring * 3) * 0.2;
  b.core.scale.setScalar(clamp(1 + Math.sin(t * 9) * 0.2 + (Math.random() < 0.08 ? 0.5 : 0), 0.6, 1.8));
  a.keyA += dt * (0.7 + 5 * sp + (chase ? 3 : 0));
  b.key.rotation.z = -(a.keyA + Math.sin(a.keyA * 2.4) * 0.35);
  b.wires.forEach((w, i) => {
    const s = (w.userData.sway as number) || 1;
    w.rotation.z = Math.sin(t * s * 1.6 + i * 1.9) * 0.14 + Math.sin(ph + i) * 0.22 * sp;
    w.rotation.x = Math.cos(t * s * 1.3 + i) * 0.08;
  });
  b.hat.rotation.set(-0.08 - (chase ? 0.14 : 0) * Math.max(0.4, sp) + a.twX * 0.2, 0.1, -0.2 + a.twZ * 0.3 + Math.sin(ph * 2) * 0.03 * sp);
  const curlF = (curl: number, i: number, tw: number) => curl + Math.sin(t * 2.3 + i * 1.7) * 0.04 + (i % 2 ? tw : 0) + i * 0.025;
  b.fingersL.forEach((f, i) => { f.rotation.x = -curlF(a.curlL, i, a.fV); });
  b.fingersR.forEach((f, i) => {
    f.rotation.x = -curlF(a.curlR, i, a.fV);
    const s2 = f.userData.seg2 as THREE.Object3D | undefined;
    if (s2) s2.rotation.x = -curlF(a.curlR, i, a.fV) * 1.1;
  });

  return { bob: bob + a.dip };
}

function rnd(a: number, b: number) { return a + Math.random() * (b - a); }
