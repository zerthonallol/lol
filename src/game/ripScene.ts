import * as THREE from "three";
import type { Bear } from "./bearModel";

// First-person "arm rip" sequence (4th catch, after three successful escapes).
// Everything lives in world space: the player's right arm is two limb pieces (upper arm + forearm) that
//   0.0-1.5  stretch from the player's shoulder to Barney's paw as he pulls back,
//   1.5      tear off at the shoulder (blood, stump, camera jolt),
//   2.6-3.6  get pulled in two at the elbow by both paws,
//   3.6-5.3  and are stuffed into Barney's mouth and chest.
// Then the screen goes black.

const V = THREE.Vector3;
const SLEEVE = "#3d5a80", SKIN = "#d9a98a", FLESH = "#8f0f14", BONE = "#eee6d2";
const sm = (a: number, b: number, x: number) => { const k = Math.min(1, Math.max(0, (x - a) / (b - a))); return k * k * (3 - 2 * k); };
const lerpV = (a: THREE.Vector3, b: THREE.Vector3, k: number) => a.clone().lerp(b, k);

interface Piece { g: THREE.Group; len: number; capNear: THREE.Object3D; capFar: THREE.Object3D | null }

export interface RipHost { sfx: any; container: HTMLElement; shake: (k: number) => void }

function build(kind: "upper" | "fore"): Piece {
  const g = new THREE.Group();
  const sleeve = new THREE.MeshStandardMaterial({ color: SLEEVE, roughness: 0.95, emissive: "#101a28", emissiveIntensity: 0.6, side: THREE.DoubleSide });
  const skin = new THREE.MeshStandardMaterial({ color: SKIN, roughness: 0.7, emissive: "#3a2216", emissiveIntensity: 0.5 });
  const flesh = new THREE.MeshStandardMaterial({ color: FLESH, roughness: 0.4, emissive: "#3a0306", emissiveIntensity: 0.8, side: THREE.DoubleSide });
  const bone = new THREE.MeshStandardMaterial({ color: BONE, roughness: 0.6, emissive: "#3a3830", emissiveIntensity: 0.5 });
  const cyl = (r1: number, r2: number, len: number, z0: number, m: THREE.Material) => {
    const geo = new THREE.CylinderGeometry(r2, r1, len, 14, 1, true); geo.rotateX(-Math.PI / 2); geo.translate(0, 0, z0 - len / 2);
    const mesh = new THREE.Mesh(geo, m); g.add(mesh); return mesh;
  };
  const cap = (r: number, z: number, face: 1 | -1) => {
    const c = new THREE.Group(); c.position.z = z; c.visible = false;
    const d = new THREE.Mesh(new THREE.CircleGeometry(r, 14), flesh); if (face < 0) d.rotation.y = Math.PI; c.add(d);
    const b = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.28, r * 0.28, 0.07, 8), bone); b.rotation.x = Math.PI / 2; b.position.z = -face * 0.03; c.add(b);
    for (let i = 0; i < 7; i++) { const a = (i / 7) * 6.28; const t = new THREE.Mesh(new THREE.ConeGeometry(0.012, 0.035, 4), flesh); t.rotation.x = -Math.PI / 2 * face; t.position.set(Math.cos(a) * r * 0.9, Math.sin(a) * r * 0.9, -face * 0.012); c.add(t); }
    g.add(c); return c;
  };
  if (kind === "upper") {
    cyl(0.064, 0.052, 0.32, 0, sleeve);
    return { g, len: 0.32, capNear: cap(0.06, 0, 1), capFar: cap(0.05, -0.32, -1) };
  }
  cyl(0.052, 0.04, 0.26, 0, sleeve);
  cyl(0.04, 0.036, 0.06, -0.26, skin);
  const hand = new THREE.Mesh(new THREE.BoxGeometry(0.085, 0.032, 0.09), skin); hand.position.set(0, 0, -0.35); g.add(hand);
  for (let i = 0; i < 4; i++) { const f = new THREE.Mesh(new THREE.BoxGeometry(0.019, 0.02, 0.07), skin); f.position.set(-0.03 + i * 0.02, 0, -0.43); f.rotation.x = 0.25 + (i % 2) * 0.15; g.add(f); }
  const th = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.02, 0.055), skin); th.position.set(0.05, 0.012, -0.34); th.rotation.y = 0.7; g.add(th);
  return { g, len: 0.32, capNear: cap(0.045, 0, 1), capFar: null };
}

export class ArmRip {
  t = 0;
  done = false;
  private upper = build("upper");
  private fore = build("fore");
  private stump = new THREE.Group();
  private root = new THREE.Group();
  private blood: THREE.Points;
  private bVel: THREE.Vector3[] = [];
  private bLife: number[] = [];
  private red = document.createElement("div");
  private black = document.createElement("div");
  private torn = false; private split = false; private eaten1 = false; private eaten2 = false;
  private bleedT = 0;
  private shoulder = new V(0.3, -0.3, -0.14);

  constructor(private scene: THREE.Scene, private camera: THREE.PerspectiveCamera, private bear: Bear, private host: RipHost) {
    scene.add(this.root);
    this.root.add(this.upper.g, this.fore.g);
    const N = 160;
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(new Float32Array(N * 3).fill(-999), 3));
    this.blood = new THREE.Points(geo, new THREE.PointsMaterial({ color: "#c0141c", size: 0.045, transparent: true, depthWrite: false, toneMapped: false }));
    this.blood.frustumCulled = false; this.root.add(this.blood);
    for (let i = 0; i < N; i++) { this.bVel.push(new V()); this.bLife.push(0); }
    // shoulder stump (camera space): torn sleeve + flesh
    const sl = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.07, 0.1, 12, 1, true), new THREE.MeshStandardMaterial({ color: SLEEVE, roughness: 1, side: THREE.DoubleSide }));
    sl.rotation.x = Math.PI / 2; sl.position.z = -0.05; this.stump.add(sl);
    const fl = new THREE.Mesh(new THREE.CircleGeometry(0.062, 12), new THREE.MeshStandardMaterial({ color: FLESH, emissive: "#4a0408", emissiveIntensity: 1, side: THREE.DoubleSide }));
    fl.position.z = -0.1; fl.rotation.y = Math.PI; this.stump.add(fl);
    const bn = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, 0.05, 8), new THREE.MeshStandardMaterial({ color: BONE }));
    bn.rotation.x = Math.PI / 2; bn.position.z = -0.12; this.stump.add(bn);
    this.stump.position.copy(this.shoulder); this.stump.rotation.x = 0.5; this.stump.visible = false;
    camera.add(this.stump);
    for (const [el, bg, z] of [[this.red, "radial-gradient(ellipse at center, rgba(120,0,0,0) 30%, rgba(130,0,0,0.9) 100%)", 5], [this.black, "#000", 6]] as const) {
      Object.assign(el.style, { position: "absolute", inset: "0", pointerEvents: "none", background: bg, opacity: "0", zIndex: String(z) });
      host.container.appendChild(el);
    }
  }

  private place(p: Piece, a: THREE.Vector3, b: THREE.Vector3) {
    const d = b.clone().sub(a); const l = Math.max(0.001, d.length());
    p.g.position.copy(a); p.g.quaternion.setFromUnitVectors(new V(0, 0, -1), d.divideScalar(l)); p.g.scale.set(1, 1, l / p.len);
  }
  private emit(at: THREE.Vector3, dir: THREE.Vector3, n: number, spread = 1.2, speed = 2.2) {
    const pos = this.blood.geometry.getAttribute("position") as THREE.BufferAttribute;
    let c = 0;
    for (let i = 0; i < this.bLife.length && c < n; i++) {
      if (this.bLife[i] > 0) continue;
      this.bLife[i] = 0.6 + Math.random() * 0.9; pos.setXYZ(i, at.x, at.y, at.z);
      this.bVel[i].set(dir.x + (Math.random() - 0.5) * spread, dir.y + (Math.random() - 0.3) * spread, dir.z + (Math.random() - 0.5) * spread).multiplyScalar(speed * (0.4 + Math.random()));
      c++;
    }
  }
  private world(o: THREE.Object3D, off = new V()) { return o.localToWorld(off.clone()); }
  private snd(fn: string, ...a: unknown[]) { try { this.host.sfx[fn]?.(...a); } catch { /* audio is optional */ } }

  /** Extra distance Barney stands from the player, used by Game for the pull-back. */
  pullBack() { return sm(0.2, 1.4, this.t) * (1 - sm(1.45, 1.6, this.t)) + sm(1.6, 2.2, this.t) * 0.15; }

  update(dt: number) {
    this.t += dt;
    const t = this.t, cam = this.camera, b = this.bear;
    cam.updateMatrixWorld(true); b.root.updateMatrixWorld(true);
    const S = cam.localToWorld(this.shoulder.clone());
    const handL = this.world(b.handL), handR = this.world(b.handR);
    const jaw = this.world(b.jaw, new V(0, 0, 0.3));
    const chest = this.world(b.torso, new V(0, 0.9, 0.5));
    const down = new V(0, -1, 0);
    const sw = (k: number) => Math.sin(t * k);

    // ---- 0 - 1.5 : arm stretched between the shoulder and the paw
    if (t < 1.5) {
      const D = handL.clone().sub(S); const L = Math.max(0.05, D.length()); const dn = D.clone().divideScalar(L);
      const a = 0.32, c = 0.3, reach = a + c;
      const hint = new V(0.4, -1, 0.3).transformDirection(cam.matrixWorld);
      let E: THREE.Vector3;
      if (L >= reach) E = S.clone().add(dn.clone().multiplyScalar(a * L / reach));
      else {
        const x = (a * a - c * c + L * L) / (2 * L), h = Math.sqrt(Math.max(0, a * a - x * x));
        const perp = hint.clone().sub(dn.clone().multiplyScalar(hint.dot(dn))).normalize();
        E = S.clone().add(dn.clone().multiplyScalar(x)).add(perp.multiplyScalar(h));
      }
      this.place(this.upper, S, E); this.place(this.fore, E, handL);
      this.host.shake(0.012 + sm(0.2, 1.4, t) * 0.03);
    }

    // ---- 1.5 : the shoulder gives way
    if (t >= 1.5 && !this.torn) {
      this.torn = true;
      this.stump.visible = true; this.upper.capNear.visible = true; this.fore.capNear.visible = false;
      this.host.shake(0.35);
      this.snd("scream"); this.snd("noise", 0.5, 500, 2, 0.9, "lowpass"); this.snd("tone", 55, 0.8, 0.6, "sawtooth", 25); this.snd("noise", 0.15, 2500, 1, 0.8, "highpass");
      this.emit(S, new V(0, 0.5, 0), 70, 2.4, 2.6);
      this.emit(handL, new V(0, 0.2, 0), 25, 1.6, 1.6);
    }
    if (t >= 1.5) {
      this.bleedT -= dt;
      if (this.bleedT <= 0 && t < 5.8) {
        this.bleedT = 0.07;
        this.emit(S, new V(0.2, -0.5, 0.1).transformDirection(cam.matrixWorld), 3, 0.7, 1.2);
      }
    }

    // ---- 1.5 - 5.3 : Barney holds the arm up, pulls it in two and eats it
    if (t >= 1.5) {
      const sway = new V(sw(7) * 0.25, 0, sw(5.3) * 0.2);
      const R = handL.clone();
      const u1 = down.clone().add(sway).normalize(), u2 = down.clone().add(new V(-sway.x * 1.4, 0.15, sway.z * 1.2)).normalize();
      const E = R.clone().add(u1.multiplyScalar(0.32)), F = E.clone().add(u2.multiplyScalar(0.34));
      let upA = R.clone().add(new V(0, 0.04, 0)), upB = E.clone(), foA = E.clone(), foB = F.clone();
      const s = sm(2.6, 3.5, t);
      if (s > 0) {
        if (!this.split) {
          this.split = true; this.upper.capFar!.visible = true; this.fore.capNear.visible = true;
          this.host.shake(0.2);
          this.snd("noise", 0.4, 800, 2, 0.8, "bandpass", 500); this.snd("tone", 90, 0.4, 0.5, "square", 40);
          this.emit(E, new V(0, 0, 0), 60, 2.2, 2.2);
        }
        upA = lerpV(upA, handL.clone().add(new V(0, 0.14, 0)), s); upB = lerpV(upB, handL.clone().add(new V(sw(9) * 0.03, -0.19, 0)), s);
        foA = lerpV(foA, handR.clone().add(new V(0, 0.12, 0)), s); foB = lerpV(foB, handR.clone().add(new V(sw(11) * 0.03, -0.24, 0)), s);
        if (t < 3.7 && Math.random() < 0.5) { this.emit(upB, down, 2, 0.6, 0.8); this.emit(foA, down, 2, 0.6, 0.8); }
      }
      const e1 = sm(3.7, 4.6, t), e2 = sm(4.4, 5.3, t);
      if (e1 > 0) { foA = lerpV(foA, jaw, e1); foB = lerpV(foB, jaw.clone().add(new V(0, 0.12, 0)), e1); }
      if (e2 > 0) { upA = lerpV(upA, chest, e2); upB = lerpV(upB, chest.clone().add(new V(0, -0.1, 0)), e2); }
      this.place(this.upper, upA, upB); this.place(this.fore, foA, foB);
      if (e1 > 0.88 && !this.eaten1) { this.eaten1 = true; this.fore.g.visible = false; this.emit(jaw, new V(0, -0.5, 0.6), 50, 1.6, 1.6); this.snd("noise", 0.5, 700, 2, 0.8, "lowpass"); }
      if (e2 > 0.88 && !this.eaten2) { this.eaten2 = true; this.upper.g.visible = false; this.emit(chest, new V(0, 0, 1), 45, 1.6, 1.4); this.snd("noise", 0.5, 300, 2, 0.9, "lowpass"); }
    }

    // ---- blood particles + overlays
    const pos = this.blood.geometry.getAttribute("position") as THREE.BufferAttribute;
    for (let i = 0; i < this.bLife.length; i++) {
      if (this.bLife[i] <= 0) continue;
      this.bLife[i] -= dt; const v = this.bVel[i]; v.y -= 7 * dt;
      pos.setXYZ(i, pos.getX(i) + v.x * dt, Math.max(0.02, pos.getY(i) + v.y * dt), pos.getZ(i) + v.z * dt);
      if (this.bLife[i] <= 0) pos.setXYZ(i, 0, -999, 0);
    }
    pos.needsUpdate = true;
    const redK = t < 1.5 ? sm(0.4, 1.5, t) * 0.25 : 0.55 + Math.sin(t * 3) * 0.1;
    this.red.style.opacity = String(Math.min(1, redK + (t > 1.5 && t < 1.9 ? 0.4 : 0)));
    this.black.style.opacity = String(sm(5.6, 6.7, t));
    if (t > 7.2) this.done = true;
  }

  dispose() {
    this.scene.remove(this.root); this.camera.remove(this.stump);
    this.root.traverse((o) => { (o as THREE.Mesh).geometry?.dispose?.(); });
    this.red.remove(); this.black.remove();
  }
}
