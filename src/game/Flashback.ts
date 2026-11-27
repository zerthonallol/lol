// @ts-nocheck -- level script written loosely (three.js scene graph + state machine)
// Playable flashback: 26 July 1987, Happy Hills. You are Yarik, ten years old. Photo -> carousel -> closing
// -> hiding from the watchman -> Barney's "secret show" -> the run to the gate. Lives in its own scene and is
// rendered by the Apartment's renderer; when it finishes the apartment is exactly as it was left.
import * as THREE from "three";
import { createRain, Lightning } from "./atmosphere";
import { buildHuman, animHuman, type Human } from "./humans";
import { movementDistance } from "./locomotion";
import { fbSubtitle } from "./flashbackStory";
import type { Sfx } from "./audio";

export interface FbHost {
  isTouch: boolean;
  sfx: Sfx;
  lang: "ru" | "en";
  say: (id: string, after?: () => void) => void;
  onFinish: () => void;
  renderer?: THREE.WebGLRenderer;
}
export interface FbHud { objective: string; prompt: string; waypoint: { x: number; y: number; distance: number; behind: boolean } | null; white: number; dark: number; chapter: string | null; film: boolean }

const EYE = 1.3, R = 0.3;
const CAROUSEL = new THREE.Vector3(-14, 0, 8);
const BOOTH = [10.4, 12.8, 13.6, 15.2];
const HIDE = new THREE.Vector3(14.6, 0, 14.2);
const STAGE_FRONT = new THREE.Vector3(0, 0, -22);
const BARNEY_SPOT = new THREE.Vector3(0, 1.2, -34);
const GATE_Z = 37;
const smooth = (a: number, b: number, x: number) => THREE.MathUtils.smoothstep(x, a, b);
const lerp = THREE.MathUtils.lerp;
const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

function canvasTex(w: number, h: number, draw: (g: CanvasRenderingContext2D) => void, repeat = false) {
  const c = document.createElement("canvas"); c.width = w; c.height = h;
  draw(c.getContext("2d")!);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}

const SKY_V = `varying vec3 vDir; void main(){ vDir = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`;
const SKY_F = `uniform vec3 uTop; uniform vec3 uBot; uniform vec3 uSun; uniform vec3 uSunDir; uniform float uFlash; uniform float uTime; uniform float uK; varying vec3 vDir;
float h21(vec2 p){ return fract(sin(dot(p, vec2(127.1,311.7)))*43758.5453); }
float n2(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.0-2.0*f); return mix(mix(h21(i),h21(i+vec2(1,0)),f.x), mix(h21(i+vec2(0,1)),h21(i+vec2(1,1)),f.x), f.y); }
float fbm(vec2 p){ float v=0.0, a=0.5; for(int i=0;i<5;i++){ v+=a*n2(p); p=p*2.02+vec2(17.3,9.1); a*=0.5; } return v; }
float h31(vec3 p){ p=fract(p*0.3183099+0.1); p*=17.0; return fract(p.x*p.y*p.z*(p.x+p.y+p.z)); }
void main(){
  vec3 d = normalize(vDir);
  float h = clamp(d.y,0.0,1.0);
  float sd = max(dot(d,uSunDir),0.0);
  vec3 c = mix(uBot,uTop,pow(h,0.5));
  c += uSun*pow(sd,4.0)*0.22*(1.0-h*0.6);
  c = mix(c, uBot*1.05, exp(-h*9.0)*0.5);
  float night = smoothstep(0.55,0.95,uK);
  if (night>0.01 && d.y>0.0){
    vec3 sp=d*220.0; vec3 cell=floor(sp); float s=h31(cell);
    float star=step(0.988,s)*smoothstep(0.55,0.0,length(fract(sp)-0.5));
    c += vec3(0.8,0.85,1.0)*star*(0.6+0.4*sin(uTime*(1.0+s*4.0)+s*40.0))*night*smoothstep(0.03,0.3,d.y);
    vec3 md=normalize(vec3(-0.45,0.5,-0.7)); float m=dot(d,md);
    c = mix(c, vec3(0.9,0.92,0.98), smoothstep(0.9990,0.9994,m)*night);
    c += vec3(0.25,0.3,0.45)*pow(max(m,0.0),180.0)*0.5*night;
  }
  c += uSun*(smoothstep(0.9992,0.9996,sd)*4.0 + pow(sd,120.0)*1.2 + pow(sd,12.0)*0.35);
  vec2 uv = d.xz/(h+0.18);
  float cov = mix(0.44, 0.3, smoothstep(0.0,1.0,uK));
  float t = uTime*0.01;
  float c1 = fbm(uv*0.55+vec2(t,t*0.3));
  float c2 = fbm(uv*1.3+vec2(-t*1.6,t*0.5)+5.0);
  float dens = smoothstep(cov, cov+0.28, c1*0.75+c2*0.35);
  float lit = fbm(uv*0.55+vec2(t,t*0.3)+uSunDir.xz*0.25);
  float shade = clamp((c1-lit)*3.0+0.55,0.0,1.0);
  vec3 lightC = mix(vec3(1.0,0.97,0.92), uSun*1.1+vec3(0.25), smoothstep(0.0,0.8,uK*1.6));
  vec3 darkC = mix(vec3(0.58,0.64,0.74), vec3(0.28,0.2,0.3), smoothstep(0.2,0.7,uK));
  darkC = mix(darkC, vec3(0.035,0.04,0.055), smoothstep(0.6,1.0,uK));
  lightC = mix(lightC, vec3(0.07,0.075,0.1), smoothstep(0.6,1.0,uK));
  vec3 cc = mix(darkC, lightC, shade);
  cc += uSun*pow(sd,6.0)*0.5*(1.0-dens*0.5);
  cc += vec3(0.55,0.62,0.85)*uFlash;
  c = mix(c, cc, dens*smoothstep(0.0,0.14,d.y)*0.92);
  c += vec3(uFlash*0.45)*(1.0-dens*0.5);
  gl_FragColor = vec4(c,1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

// MIDI notes for the music-box waltz that plays from the carousel (and, later, from Barney).
const MEL = [79, 83, 86, 84, 81, 76, 79, 83, 86, 88, 86, 83, 84, 88, 91, 90, 86, 81, 83, 86, 88, 86, 0, 79];
const BASS = [43, 45, 43, 40, 48, 50, 43, 50];
const CHORD = [[55, 59], [57, 60], [55, 59], [52, 55], [55, 60], [57, 62], [55, 59], [57, 62]];

type Stage = "photo" | "carousel" | "ride" | "closing" | "hide" | "hiding" | "night" | "show" | "run" | "caught" | "escape";

export class Flashback {
  scene = new THREE.Scene();
  camera: THREE.PerspectiveCamera;
  active = true;
  white = 1;
  dark = 0;
  prompt = "";
  private disposed = false;
  private stage: Stage = "photo";
  private st = 0;
  private step = 0;
  private time = 0;
  private k = 0; private kTarget = 0;           // time of day: 0 afternoon, .5 dusk, 1 stormy night
  private whiteBase = 1;
  private flashT = 0;
  private chapter: string | null = null; private chapterT = 0;
  private objective = "";
  private waypoint: THREE.Vector3 | null = null;
  private pos = new THREE.Vector3(1.3, 0, 0);
  private yaw = Math.PI; private pitch = 0;
  private locked = true; private lookLocked = false;
  private autoWalk: THREE.Vector3 | null = null;
  private focusAt: THREE.Vector3 | null = null;
  private crouch = 0;
  private stepT = 0;
  private shake = 0;
  private obstacles: number[][] = [];
  private lightning = new Lightning();
  private rain = createRain(3500, 36, 14);
  private sky: { mesh: THREE.Mesh; u: Record<string, { value: unknown }> };
  private sun = new THREE.DirectionalLight("#ffd9a0", 2.4);
  private hemi = new THREE.HemisphereLight("#9bbbe0", "#6a5a3a", 0.9);
  private moon = new THREE.DirectionalLight("#8aa4d8", 0);
  private bulbs: THREE.MeshBasicMaterial[] = [];
  private lampLights: THREE.PointLight[] = [];
  private fog = new THREE.Fog("#e8d2a8", 30, 240);
  // actors
  private barney!: ReturnType<Flashback["makeBear"]>;
  private tommy!: Human;
  private mitch!: Human;
  private balloon = new THREE.Group();
  private lantern = new THREE.Group();
  private lanternLight = new THREE.PointLight("#ffcf70", 0, 16, 2);
  private guests: { p: Human; tx: number; tz: number; leaving: boolean; ph: number; sp: number }[] = [];
  private carousel = new THREE.Group();
  private carAngle = 0; private carSpeed = 0.35;
  private carHorses: THREE.Object3D[] = [];
  private ferris = new THREE.Group();
  private gondolas: THREE.Object3D[] = [];
  private curtains: THREE.Object3D[] = [];
  private curtainOpen = 0; private curtainTarget = 0;
  private stageSpot = new THREE.SpotLight("#fff1cf", 0, 40, 0.55, 0.6, 2);
  private carLight = new THREE.PointLight("#ffcf8a", 30, 14, 2);
  private tommyMode: "follow" | "lead" | "stay" | "goto" | "ride" | "hidden" = "follow";
  private tommyRoute: THREE.Vector3[] = [];
  private tommyPhase = 0;
  private mitchGo: THREE.Vector3 | null = null; private mitchSpeed = 1.6; private mitchPhase = 0;
  private bearPhase = 0; private bearTarget: THREE.Vector3 | null = null; private bearSpeed = 0; private chasing = false;
  private bearMad = 0; private bearHug = 0; private bearWave = 0; private chestOpen = 0; private chestTarget = 0;
  private mitchArrived = false; private mitch3Done = false;
  private rideA = 0; private rideT = 0;
  private musicGain: GainNode; private musicTimer = 0; private musicStep = 0; private mood = 0;
  private musicAt = CAROUSEL.clone();
  private ambT = 1; private flap = 0;
  private flicker = 0;

  constructor(private host: FbHost, private aspect: number) {
    const ctx = host.sfx.ctx;
    this.musicGain = ctx.createGain(); this.musicGain.gain.value = 0;
    this.musicGain.connect(host.sfx.master);
    this.camera = new THREE.PerspectiveCamera(72, aspect, 0.05, 400);
    this.camera.rotation.order = "YXZ";
    this.scene.add(this.camera, this.rain.mesh);
    this.scene.fog = this.fog;
    this.scene.background = new THREE.Color("#e8d2a8");

    const u = { uTop: { value: new THREE.Color() }, uBot: { value: new THREE.Color() }, uSun: { value: new THREE.Color() }, uSunDir: { value: new THREE.Vector3(0.5, 0.28, -0.8).normalize() }, uFlash: { value: 0 }, uTime: { value: 0 }, uK: { value: 0 } };
    const skyMesh = new THREE.Mesh(new THREE.SphereGeometry(300, 48, 24), new THREE.ShaderMaterial({ uniforms: u, vertexShader: SKY_V, fragmentShader: SKY_F, side: THREE.BackSide, depthWrite: false, fog: false }));
    skyMesh.frustumCulled = false; skyMesh.renderOrder = -1;
    this.scene.add(skyMesh);
    this.sky = { mesh: skyMesh, u };

    this.sun.position.set(25, 18, -40);
    this.scene.add(this.sun, this.hemi, this.moon);
    this.moon.position.set(-20, 40, -10);
    this.scene.add(this.stageSpot, this.stageSpot.target);
    this.lightning.thunder = (d, v) => host.sfx.thunder(d, v);

    this.sun.target.position.set(0, 0, 0); this.scene.add(this.sun.target);
    this.build();
    this.buildHorizon(); this.buildMotes();
    this.setupShadows();
    this.applyTime();
    this.enterPhoto();
    this.musicTick();
  }

  // ------------------------------------------------------------------ materials & helpers
  private M(color: string, o: Record<string, unknown> = {}) {
    return this.host.isTouch ? new THREE.MeshLambertMaterial({ color, ...o }) : new THREE.MeshStandardMaterial({ color, roughness: 0.85, ...o });
  }
  private mesh(geo: THREE.BufferGeometry, mat: THREE.Material, x = 0, y = 0, z = 0, parent: THREE.Object3D = this.scene) {
    const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); parent.add(m); return m;
  }
  private box(w: number, h: number, d: number, color: string | THREE.Material, x: number, y: number, z: number, parent: THREE.Object3D = this.scene) {
    return this.mesh(new THREE.BoxGeometry(w, h, d), typeof color === "string" ? this.M(color) : color, x, y + h / 2, z, parent);
  }
  private cyl(rt: number, rb: number, h: number, color: string | THREE.Material, x: number, y: number, z: number, parent: THREE.Object3D = this.scene, seg = 16) {
    return this.mesh(new THREE.CylinderGeometry(rt, rb, h, seg), typeof color === "string" ? this.M(color) : color, x, y + h / 2, z, parent);
  }
  private bulb(x: number, y: number, z: number, parent: THREE.Object3D, r = 0.08) {
    const mat = new THREE.MeshBasicMaterial({ color: "#8a8068", toneMapped: false });
    this.bulbs.push(mat);
    return this.mesh(new THREE.SphereGeometry(r, 8, 6), mat, x, y, z, parent);
  }
  private sign(text: string, w: number, h: number, bg: string, fg: string, x: number, y: number, z: number, parent: THREE.Object3D = this.scene, ry = 0) {
    const tex = canvasTex(512, Math.round(512 * h / w), (g) => {
      const cw = 512, ch = Math.round(512 * h / w);
      g.fillStyle = bg; g.fillRect(0, 0, cw, ch);
      g.strokeStyle = fg; g.lineWidth = 8; g.strokeRect(10, 10, cw - 20, ch - 20);
      g.fillStyle = fg; g.textAlign = "center"; g.textBaseline = "middle";
      const lines = text.split("\n"); const size = Math.min(ch / (lines.length + 0.6), 74);
      g.font = `bold ${size}px Oswald, Impact, sans-serif`;
      lines.forEach((l, i) => g.fillText(l, cw / 2, ch / 2 + (i - (lines.length - 1) / 2) * size * 1.05, cw - 50));
    });
    const m = this.mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map: tex, toneMapped: false, side: THREE.DoubleSide }), x, y, z, parent);
    m.material.color.setScalar(1); m.rotation.y = ry; m.userData.sign = true; this.signs.push(m); return m;
  }
  private signs: THREE.Mesh[] = [];
  private L(ru: string, en: string) { return this.host.lang === "ru" ? ru : en; }
  private speak(id: string, after?: () => void) { this.host.say(id, () => { if (!this.disposed) after?.(); }); }
  private go(stage: Stage) { this.stage = stage; this.st = 0; this.step = 0; }
  private showChapter(text: string) { this.chapter = text; this.chapterT = 5; }
  private blocked(x: number, z: number) {
    if (x < -29 || x > 29 || z < -40 || z > 42) return true;
    if (z > 39.2 && Math.abs(x) > 5.6) return true;
    if (z < -30.2 && z > -39 && Math.abs(x) < 7.6) return true;
    if (this.stage !== "ride" && Math.hypot(x - CAROUSEL.x, z - CAROUSEL.z) < 4.9) return true;
    for (const [a, b, c, d] of this.obstacles) if (x > a - R && x < c + R && z > b - R && z < d + R) return true;
    return false;
  }

  // ------------------------------------------------------------------ world
  private build() {
    const S = this.scene;
    // ground: grass everywhere, tiled plaza in the middle, a path out through the gate
    const grass = canvasTex(512, 512, (g) => {
      g.fillStyle = "#5f8a3c"; g.fillRect(0, 0, 512, 512);
      for (let i = 0; i < 40; i++) { const x = Math.random() * 512, y = Math.random() * 512, r = 30 + Math.random() * 70, gr = g.createRadialGradient(x, y, 2, x, y, r); const l = Math.random() < 0.5; gr.addColorStop(0, l ? "rgba(140,170,60,0.35)" : "rgba(30,70,30,0.35)"); gr.addColorStop(1, "rgba(0,0,0,0)"); g.fillStyle = gr; g.fillRect(x - r, y - r, r * 2, r * 2); }
      for (let i = 0; i < 9000; i++) { const h = 70 + Math.random() * 40; g.strokeStyle = `hsla(${h},${40 + Math.random() * 30}%,${22 + Math.random() * 28}%,0.55)`; g.lineWidth = 1; const x = Math.random() * 512, y = Math.random() * 512; g.beginPath(); g.moveTo(x, y); g.lineTo(x + (Math.random() - 0.5) * 3, y - 3 - Math.random() * 6); g.stroke(); }
      for (let i = 0; i < 120; i++) { g.fillStyle = ["#fff4d8", "#f0d040", "#e8a0c0"][i % 3]; g.beginPath(); g.arc(Math.random() * 512, Math.random() * 512, 1.3, 0, 7); g.fill(); }
    }, true); grass.repeat.set(40, 40);
    this.mesh(new THREE.PlaneGeometry(500, 500), this.M("#ffffff", { map: grass }), 0, -0.02, 0, S).rotation.x = -Math.PI / 2;
    const paving = canvasTex(256, 256, (g) => {
      g.fillStyle = "#cdb892"; g.fillRect(0, 0, 256, 256);
      for (let y = 0; y < 4; y++) for (let x = 0; x < 4; x++) { const l = (Math.random() - 0.5) * 18; g.fillStyle = `rgb(${205 + l | 0},${184 + l | 0},${146 + l | 0})`; g.fillRect(x * 64 + 2, y * 64 + 2, 60, 60); }
      for (let i = 0; i < 3500; i++) { g.fillStyle = `rgba(90,70,40,${Math.random() * 0.09})`; g.fillRect(Math.random() * 256, Math.random() * 256, 2 + Math.random() * 3, 2); }
      g.strokeStyle = "rgba(90,70,40,0.4)"; g.lineWidth = 3;
      for (let i = 0; i <= 256; i += 64) { g.beginPath(); g.moveTo(i, 0); g.lineTo(i, 256); g.stroke(); g.beginPath(); g.moveTo(0, i); g.lineTo(256, i); g.stroke(); }
    }, true); paving.repeat.set(30, 40);
    const plaza = this.mesh(new THREE.PlaneGeometry(60, 80), this.M("#ffffff", { map: paving }), 0, 0, 1, S); plaza.rotation.x = -Math.PI / 2;
    const road = this.mesh(new THREE.PlaneGeometry(10, 60), this.M("#ffffff", { map: paving }), 0, -0.01, 70, S); road.rotation.x = -Math.PI / 2;

    this.buildGate(); this.buildFence(); this.buildTrees(); this.buildLamps();
    this.buildCarousel(); this.buildFerris(); this.buildBooth(); this.buildFlowers(); this.buildStage();
    this.buildActors(); this.buildGuests();
    this.buildBigTop();
  }

  // ------------------------------------------------------------------ graphics upgrades
  private shadowsOn = false;
  private sunOffset = new THREE.Vector3(30, 18, -40);
  private setupShadows() {
    const r = this.host.renderer;
    if (!r || this.host.isTouch) return;
    this.shadowsOn = true;
    r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFShadowMap;
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(2048, 2048);
    const c = this.sun.shadow.camera; c.left = -36; c.right = 36; c.top = 36; c.bottom = -36; c.near = 1; c.far = 160; c.updateProjectionMatrix();
    this.sun.shadow.bias = -0.0004; this.sun.shadow.normalBias = 0.05; this.sun.shadow.radius = 3;
    this.scene.traverse((o) => {
      const m = o as THREE.Mesh;
      if (!m.isMesh || m === this.sky.mesh) return;
      const mat = m.material as THREE.Material;
      if (mat.type === "MeshBasicMaterial" || mat.type === "ShaderMaterial") return;
      const flat = m.geometry.type === "PlaneGeometry" || m.geometry.type === "CircleGeometry";
      if (!flat) m.castShadow = true;
      m.receiveShadow = true;
    });
  }
  /** Rolling hills + a far tree line that melt into the fog, so the park no longer ends in a flat void. */
  private buildHorizon() {
    const layers = [{ r: 170, h: 16, col: "#4f7a52", seed: 3 }, { r: 210, h: 30, col: "#56806a", seed: 9 }];
    for (const L of layers) {
      const seg = 160, g = new THREE.CylinderGeometry(L.r, L.r, 1, seg, 1, true), p = g.attributes.position;
      for (let i = 0; i < p.count; i++) {
        const a = Math.atan2(p.getX(i), p.getZ(i));
        const n = Math.sin(a * 3 + L.seed) * 0.5 + Math.sin(a * 7.3 + L.seed * 2) * 0.3 + Math.sin(a * 17 + L.seed * 5) * 0.12 + Math.sin(a * 41) * 0.05;
        p.setY(i, p.getY(i) > 0 ? (0.55 + n * 0.45) * L.h : -4);
      }
      g.computeVertexNormals();
      const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ color: L.col, side: THREE.BackSide, fog: true }));
      m.position.y = 0; this.scene.add(m); this.hills.push(m);
    }
    // tree line silhouettes on the nearer hills
    const cnt = 260, im = new THREE.InstancedMesh(new THREE.ConeGeometry(2.4, 11, 6), new THREE.MeshBasicMaterial({ color: "#2f5a38", fog: true }), cnt), mm = new THREE.Matrix4();
    for (let i = 0; i < cnt; i++) { const a = (i / cnt) * Math.PI * 2 + Math.sin(i * 12.9) * 0.02, r = 118 + Math.abs(Math.sin(i * 4.1)) * 42, sc = 0.8 + Math.abs(Math.sin(i * 7.7)) * 1.1; mm.makeScale(sc, sc, sc); mm.setPosition(Math.sin(a) * r, 5 * sc, Math.cos(a) * r); im.setMatrixAt(i, mm); }
    this.scene.add(im); this.hills.push(im);
  }
  private hills: THREE.Object3D[] = [];
  /** Floating pollen/dust (day), fireflies-like sparks at dusk, nothing in the storm. */
  private motes!: THREE.Points; private moteBase!: Float32Array;
  private buildMotes() {
    const n = 380; this.moteBase = new Float32Array(n * 4);
    for (let i = 0; i < n; i++) this.moteBase.set([Math.random() * 40, Math.random() * 8 + 0.2, Math.random() * 40, Math.random() * 6.28], i * 4);
    const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.BufferAttribute(new Float32Array(n * 3), 3));
    const c = document.createElement("canvas"); c.width = c.height = 32; const x = c.getContext("2d")!;
    const gr = x.createRadialGradient(16, 16, 0, 16, 16, 16); gr.addColorStop(0, "rgba(255,255,255,1)"); gr.addColorStop(1, "rgba(255,255,255,0)"); x.fillStyle = gr; x.fillRect(0, 0, 32, 32);
    this.motes = new THREE.Points(g, new THREE.PointsMaterial({ size: 0.09, map: new THREE.CanvasTexture(c), transparent: true, depthWrite: false, opacity: 0.6, color: "#fff1c8", fog: false }));
    this.motes.frustumCulled = false; this.scene.add(this.motes);
  }
  private updateMotes(t: number) {
    const cam = this.camera.position, pos = this.motes.geometry.attributes.position, b = this.moteBase, n = pos.count;
    for (let i = 0; i < n; i++) {
      const bx = b[i * 4], by = b[i * 4 + 1], bz = b[i * 4 + 2], ph = b[i * 4 + 3];
      const x = ((bx + t * 0.25 + Math.sin(t * 0.6 + ph) * 0.8 - cam.x + 20) % 40 + 40) % 40 - 20 + cam.x;
      const z = ((bz + t * 0.1 + Math.cos(t * 0.5 + ph) * 0.8 - cam.z + 20) % 40 + 40) % 40 - 20 + cam.z;
      pos.setXYZ(i, x, by + Math.sin(t * 0.8 + ph) * 0.4, z);
    }
    pos.needsUpdate = true;
    const k = this.k, m = this.motes.material as THREE.PointsMaterial;
    m.opacity = 0.55 * (1 - smooth(0.55, 0.85, k)) + 0.35 * smooth(0.3, 0.5, k) * (1 - smooth(0.6, 0.8, k));
    m.color.set(k < 0.35 ? "#fff1c8" : "#ffc060"); m.size = k < 0.35 ? 0.07 : 0.12;
    this.motes.visible = m.opacity > 0.03;
  }

  private buildGate() {
    const g = new THREE.Group(); g.position.z = 40; this.scene.add(g);
    for (const sx of [-1, 1]) {
      this.box(1.5, 5.2, 1.5, "#c8352b", sx * 6.7, 0, 0, g);
      this.box(1.9, 0.4, 1.9, "#f0e4c0", sx * 6.7, 5.2, 0, g);
      this.obstacles.push([sx * 6.7 - 0.75, 39.25, sx * 6.7 + 0.75, 40.75]);
    }
    this.box(15, 0.9, 0.6, "#f0e4c0", 0, 4.6, 0, g);
    this.sign(this.L("ВЕСЁЛЫЕ ГОРКИ", "HAPPY HILLS"), 7.4, 0.8, "#f0e4c0", "#c8352b", 0, 5.05, 0.32, g);
    this.sign(this.L("ВЕСЁЛЫЕ ГОРКИ", "HAPPY HILLS"), 7.4, 0.8, "#f0e4c0", "#c8352b", 0, 5.05, -0.32, g, Math.PI);
    for (let i = -6; i <= 6; i++) this.bulb(i * 0.55, 4.25, 0.34, g, 0.07);
  }
  private buildFence() {
    const pickets = new THREE.InstancedMesh(new THREE.BoxGeometry(0.12, 1.3, 0.05), this.M("#f2ead6"), 600);
    const m = new THREE.Matrix4(); let n = 0;
    const run = (x0: number, z0: number, x1: number, z1: number) => {
      const len = Math.hypot(x1 - x0, z1 - z0), cnt = Math.floor(len / 0.45), ang = Math.atan2(x1 - x0, z1 - z0);
      for (let i = 0; i <= cnt && n < 600; i++) {
        const t = i / cnt; m.makeRotationY(ang + Math.PI / 2); m.setPosition(lerp(x0, x1, t), 0.65, lerp(z0, z1, t)); pickets.setMatrixAt(n++, m);
      }
      const rail = this.mesh(new THREE.BoxGeometry(len, 0.08, 0.06), this.M("#d8ccb0"), (x0 + x1) / 2, 0.95, (z0 + z1) / 2); rail.rotation.y = ang - Math.PI / 2;
      const rail2 = rail.clone(); rail2.position.y = 0.4; this.scene.add(rail2);
    };
    run(-29.5, -40, 29.5, -40); run(-29.5, -40, -29.5, 40); run(29.5, -40, 29.5, 40);
    run(-29.5, 40, -7.5, 40); run(7.5, 40, 29.5, 40);
    pickets.count = n; this.scene.add(pickets);
  }
  private buildTrees() {
    const cnt = 120;
    const trunk = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.28, 0.5, 4.4, 7), this.M("#5a3d26", { map: canvasTex(64, 128, (g) => { g.fillStyle = "#cfcfcf"; g.fillRect(0, 0, 64, 128); for (let i = 0; i < 90; i++) { g.fillStyle = `rgba(0,0,0,${Math.random() * 0.25})`; g.fillRect(Math.random() * 64, 0, 1 + Math.random() * 2, 128); } }, true) }), cnt);
    const cg = new THREE.IcosahedronGeometry(3, 2), cp = cg.attributes.position;
    const hsh = (x: number, y: number, z: number) => { const v = Math.sin(Math.round(x * 20) * 12.9898 + Math.round(y * 20) * 78.233 + Math.round(z * 20) * 37.719) * 43758.5453; return v - Math.floor(v); };
    for (let i = 0; i < cp.count; i++) { const x = cp.getX(i), y = cp.getY(i), z = cp.getZ(i), k = 1 + (hsh(x, y, z) - 0.5) * 0.34; cp.setXYZ(i, x * k, y * k * 0.9, z * k); }
    cg.computeVertexNormals();
    const crown = new THREE.InstancedMesh(cg, this.M("#ffffff", { flatShading: true }), cnt * 3);
    const m = new THREE.Matrix4(), c = new THREE.Color(); let rs = 7;
    const rnd = () => { rs = (rs * 16807) % 2147483647; return rs / 2147483647; };
    for (let i = 0; i < cnt; i++) {
      let x = 0, z = 0;
      do { x = (rnd() - 0.5) * 150; z = (rnd() - 0.5) * 190; } while (Math.abs(x) < 33 && z > -45 && z < 45 || (Math.abs(x) < 8 && z > 40));
      const s = 0.8 + rnd() * 0.9;
      m.makeScale(s, s * (0.9 + rnd() * 0.3), s); m.setPosition(x, 2.2 * s, z); trunk.setMatrixAt(i, m);
      const hue = 0.24 + rnd() * 0.08, sat = 0.4 + rnd() * 0.2;
      for (let j = 0; j < 3; j++) {
        const cs = s * (0.62 + rnd() * 0.3) * (j === 0 ? 1.15 : 1);
        m.makeScale(cs * (0.9 + rnd() * 0.3), cs, cs * (0.9 + rnd() * 0.3));
        m.setPosition(x + (j ? (rnd() - 0.5) * 3.2 * s : 0), (4.6 + j * 0.9 + (j === 0 ? -0.4 : rnd())) * s, z + (j ? (rnd() - 0.5) * 3.2 * s : 0));
        crown.setMatrixAt(i * 3 + j, m); crown.setColorAt(i * 3 + j, c.setHSL(hue, sat, 0.2 + rnd() * 0.12 + j * 0.03));
      }
    }
    this.scene.add(trunk, crown);
  }
  private buildLamps() {
    const spots: [number, number][] = [[5.5, 33], [-5.5, 33], [5.5, 18], [-5.5, 18], [5.5, 4], [-5.5, 4], [5.5, -10], [-5.5, -10], [5.5, -22], [-5.5, -22]];
    spots.forEach(([x, z], i) => {
      const g = new THREE.Group(); g.position.set(x, 0, z); this.scene.add(g);
      this.cyl(0.07, 0.1, 4.2, "#1c2128", 0, 0, 0, g, 8);
      this.cyl(0.18, 0.18, 0.2, "#1c2128", 0, 4.1, 0, g, 8);
      this.bulb(0, 4.45, 0, g, 0.24);
      this.obstacles.push([x - 0.2, z - 0.2, x + 0.2, z + 0.2]);
      if ([4, 5, 2, 7].includes(i)) { const l = new THREE.PointLight("#ffd79a", 0, 20, 2); l.position.set(x, 4.2, z); this.scene.add(l); this.lampLights.push(l); }
    });
    // blue banner on the lamp next to the photo spot
    this.sign(this.L("ВЕСЁЛЫЕ\nГОРКИ", "HAPPY\nHILLS"), 1.1, 2.0, "#1c2a73", "#f4ecd0", 5.5, 3.0, 4.35, this.scene, Math.PI);
  }
  private buildCarousel() {
    const c = CAROUSEL;
    this.cyl(5.2, 5.4, 0.3, "#7a6a55", c.x, 0, c.z);
    const rot = this.carousel; rot.position.copy(c); this.scene.add(rot);
    this.cyl(5, 5, 0.12, "#d9c9a2", 0, 0.3, 0, rot, 32);
    this.cyl(1, 1.1, 3.8, "#e8d8b0", 0, 0.3, 0, rot, 20);
    for (let i = 0; i < 6; i++) { const a = i / 6 * Math.PI * 2; this.box(0.2, 3.2, 0.2, "#c8352b", Math.cos(a) * 1.0, 0.5, Math.sin(a) * 1.0, rot); }
    const stripes = canvasTex(512, 64, (g) => { for (let i = 0; i < 16; i++) { g.fillStyle = i % 2 ? "#f2e8cc" : "#c8352b"; g.fillRect(i * 32, 0, 32, 64); } }, true);
    this.cyl(0.25, 5.4, 1.7, new THREE.MeshStandardMaterial({ map: stripes, roughness: 0.8, side: THREE.DoubleSide }), 0, 4.1, 0, rot, 32);
    this.mesh(new THREE.ConeGeometry(0.3, 0.7, 12), this.M("#e8c050"), 0, 6.15, 0, rot);
    this.cyl(5.4, 5.4, 0.3, "#e8c050", 0, 3.9, 0, rot, 32);
    for (let i = 0; i < 24; i++) { const a = i / 24 * Math.PI * 2; this.bulb(Math.cos(a) * 5.35, 3.75, Math.sin(a) * 5.35, rot, 0.1); }
    const colors = ["#f2ead6", "#b66a3c", "#222222", "#f2ead6", "#c8352b", "#b66a3c", "#444444", "#f2ead6"];
    for (let i = 0; i < 8; i++) {
      const a = i / 8 * Math.PI * 2, r = i % 2 ? 3.1 : 3.9;
      const h = new THREE.Group(); h.position.set(Math.cos(a) * r, 0, -Math.sin(a) * r); h.rotation.y = a + Math.PI; rot.add(h);
      this.cyl(0.04, 0.04, 3.4, "#e8c050", 0, 0.3, 0, h, 6);
      const body = this.mesh(new THREE.CapsuleGeometry(0.28, 0.9, 6, 10), this.M(colors[i]), 0, 1.4, 0, h); body.rotation.x = Math.PI / 2;
      this.mesh(new THREE.CapsuleGeometry(0.15, 0.45, 5, 8), this.M(colors[i]), 0, 1.9, 0.6, h).rotation.x = -0.5;
      this.box(0.3, 0.1, 0.5, "#8a1c18", 0, 1.68, 0, h);
      h.userData.base = 0; h.userData.i = i; this.carHorses.push(h);
    }
    this.carLight.position.set(c.x, 3.2, c.z); this.scene.add(this.carLight);
    this.obstacles.push();
  }
  private buildFerris() {
    const base = new THREE.Vector3(24, 0, -20), cy = 11.5, rad = 9.5;
    for (const sx of [-1, 1]) {
      const leg = this.box(0.5, cy + 1, 0.5, "#e8e0c8", base.x + sx * 3.2, 0, base.z - 1.2);
      leg.rotation.z = sx * -0.28; leg.position.y = (cy + 1) / 2 - 0.2;
      const leg2 = leg.clone(); leg2.position.z = base.z + 1.2; this.scene.add(leg2);
    }
    this.obstacles.push([base.x - 4.5, base.z - 2.2, base.x + 4.5, base.z + 2.2]);
    const w = this.ferris; w.position.set(base.x, cy, base.z); this.scene.add(w);
    const rimMat = this.M("#f2ead6");
    for (const z of [-0.6, 0.6]) this.mesh(new THREE.TorusGeometry(rad, 0.14, 8, 48), rimMat, 0, 0, z, w);
    this.mesh(new THREE.TorusGeometry(rad * 0.55, 0.1, 6, 36), rimMat, 0, 0, 0, w);
    for (let i = 0; i < 16; i++) {
      const a = i / 16 * Math.PI * 2;
      const sp = this.mesh(new THREE.BoxGeometry(0.1, rad, 0.1), rimMat, Math.sin(a) * rad / 2, Math.cos(a) * rad / 2, 0, w); sp.rotation.z = -a;
      this.bulb(Math.sin(a) * rad, Math.cos(a) * rad, 0.7, w, 0.14);
      const gx = Math.sin(a) * rad, gy = Math.cos(a) * rad;
      if (i % 2 === 0) {
        const gd = new THREE.Group(); gd.position.set(gx, gy, 0); w.add(gd); this.gondolas.push(gd);
        this.cyl(0.03, 0.03, 0.8, "#999", 0, -0.8, 0, gd, 4);
        const col = ["#e8503a", "#f0b030", "#3a8fd8", "#e8503a"][i / 2 % 4];
        this.box(1.5, 0.12, 1.1, col, 0, -1.4, 0, gd); this.box(1.5, 0.5, 0.08, col, 0, -1.28, 0.5, gd); this.box(1.5, 0.5, 0.08, col, 0, -1.28, -0.5, gd);
        this.cyl(0.9, 0.9, 0.05, col, 0, -0.55, 0, gd, 12);
      }
    }
    // the smiling sun in the hub, like in the photo
    const face = canvasTex(128, 128, (g) => {
      g.fillStyle = "#f4c430"; g.beginPath(); g.arc(64, 64, 60, 0, 7); g.fill();
      g.fillStyle = "#6a3a10"; g.beginPath(); g.arc(44, 52, 6, 0, 7); g.arc(84, 52, 6, 0, 7); g.fill();
      g.strokeStyle = "#6a3a10"; g.lineWidth = 6; g.beginPath(); g.arc(64, 70, 28, 0.2, Math.PI - 0.2); g.stroke();
    });
    const hub = this.mesh(new THREE.CircleGeometry(1.5, 24), new THREE.MeshBasicMaterial({ map: face, toneMapped: false }), 0, 0, 0.8, w);
    this.signs.push(hub);
  }
  private buildBooth() {
    const [a, b, c, d] = BOOTH; const x = (a + c) / 2, z = (b + d) / 2;
    this.box(3.2, 2.5, 2.4, "#f0e4c0", x, 0, z); this.obstacles.push(BOOTH);
    this.box(3.6, 0.2, 2.8, "#c8352b", x, 2.5, z);
    const aw = canvasTex(256, 32, (g) => { for (let i = 0; i < 8; i++) { g.fillStyle = i % 2 ? "#f2e8cc" : "#c8352b"; g.fillRect(i * 32, 0, 32, 32); } });
    this.box(3.6, 0.45, 0.8, new THREE.MeshStandardMaterial({ map: aw }), x, 1.95, d + 0.3);
    this.sign(this.L("БИЛЕТЫ", "TICKETS"), 1.9, 0.5, "#c8352b", "#f4ecd0", x, 2.95, d + 0.06);
    this.box(0.9, 0.9, 0.05, "#2a2218", x, 0.9, d + 0.02);
    // a popcorn cart beside it
    this.box(1.4, 0.9, 0.9, "#e8d9a8", x + 4, 0, z + 1); this.mesh(new THREE.SphereGeometry(0.7, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2), this.M("#c8352b"), x + 4, 1.9, z + 1);
    this.cyl(0.04, 0.04, 1, "#555", x + 3.6, 0.9, z + 1, this.scene, 6); this.obstacles.push([x + 3.2, z + 0.4, x + 4.8, z + 1.6]);
  }
  private buildFlowers() {
    this.box(5.6, 0.5, 1.5, "#a8643c", 7.5, 0, -4);
    this.box(5.2, 0.1, 1.2, "#3a2a18", 7.5, 0.5, -4);
    const fl = new THREE.InstancedMesh(new THREE.SphereGeometry(0.11, 6, 5), this.M("#ffffff"), 110);
    const m = new THREE.Matrix4(), c = new THREE.Color(); const pal = ["#f0c830", "#e8503a", "#f4a030", "#d8508a", "#fff4d8"];
    for (let i = 0; i < 110; i++) { m.setPosition(7.5 + (Math.random() - 0.5) * 5, 0.72 + Math.random() * 0.2, -4 + (Math.random() - 0.5) * 1.1); fl.setMatrixAt(i, m); fl.setColorAt(i, c.set(pal[i % 5])); }
    this.scene.add(fl); this.obstacles.push([4.6, -4.9, 10.4, -3.1]);
  }
  private buildStage() {
    const st = new THREE.Group(); st.position.set(0, 0, -34); this.scene.add(st);
    this.box(15, 1.2, 8, "#6a4a2e", 0, 0, 0, st);
    for (let i = 0; i < 3; i++) this.box(4, 0.4, 0.8, "#6a4a2e", 0, i * 0.4, 4.4 - i * 0.4 - 0.4 + 0.4, st);
    this.box(15, 7, 0.4, "#2a1a26", 0, 1.2, -3.8, st);
    this.box(0.7, 7.6, 0.7, "#c8352b", -7.2, 0, 3.4, st); this.box(0.7, 7.6, 0.7, "#c8352b", 7.2, 0, 3.4, st);
    this.box(15.4, 1.4, 0.8, "#c8352b", 0, 7.4, 3.4, st);
    this.sign(this.L("ШОУ БАРНИ", "BARNEY'S SHOW"), 8, 1.1, "#f4ecd0", "#c8352b", 0, 8.1, 3.82, st);
    for (let i = -7; i <= 7; i++) this.bulb(i, 7.0, 3.85, st, 0.1);
    for (const sx of [-1, 1]) {
      const cu = this.box(3.6, 6.4, 0.3, "#8a1424", sx * 5.1, 1.2, 3, st); cu.userData.sx = sx; this.curtains.push(cu);
    }
  }
  private buildBigTop() {
    const stripes = canvasTex(512, 64, (g) => { for (let i = 0; i < 16; i++) { g.fillStyle = i % 2 ? "#f2e8cc" : "#c8352b"; g.fillRect(i * 32, 0, 32, 64); } }, true);
    const t = this.mesh(new THREE.ConeGeometry(18, 13, 32, 1, true), new THREE.MeshStandardMaterial({ map: stripes, side: THREE.DoubleSide, roughness: 0.9 }), -12, 12.5, -66, this.scene);
    this.cyl(18, 18, 6, new THREE.MeshStandardMaterial({ map: stripes, side: THREE.DoubleSide, roughness: 0.9 }), -12, 0, -66, this.scene, 32);
    t.rotation.y = 0.3;
  }

  // ------------------------------------------------------------------ characters
  private buildActors() {
    this.barney = this.makeBear();
    this.scene.add(this.barney.root);
    this.tommy = makePerson(this, { shirt: "#2f5fa8", pants: "#4a5a78", hair: "#e8c070", scale: 0.68, child: true, hairStyle: "side", seed: 0.37 });
    this.scene.add(this.tommy.root);
    // red balloon in Tommy's hand
    const b = new THREE.Mesh(new THREE.SphereGeometry(0.2, 12, 10), new THREE.MeshStandardMaterial({ color: "#d8281e", roughness: 0.25, metalness: 0.1 }));
    b.scale.y = 1.2; b.position.set(0, 1.0, 0); this.balloon.add(b);
    const s = new THREE.Mesh(new THREE.CylinderGeometry(0.004, 0.004, 0.9, 3), new THREE.MeshBasicMaterial({ color: "#eee" })); s.position.y = 0.5; this.balloon.add(s);
    this.balloon.position.set(0.28, 0.9, 0.05); this.tommy.root.add(this.balloon);
    this.mitch = makePerson(this, { shirt: "#3e4a3a", pants: "#2a3028", hair: "#8a8580", scale: 1.0, cap: "#2a3028", mustache: true, longSleeves: true, seed: 0.58 });
    this.scene.add(this.mitch.root);
    // lantern
    const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.1, 8, 6), new THREE.MeshBasicMaterial({ color: "#ffd890", toneMapped: false }));
    this.lantern.add(lamp, this.lanternLight);
    this.lantern.position.set(0.3, 0.82, 0.22); this.mitch.root.add(this.lantern);
    this.lanternLight.position.set(0, 0, 0);
  }
  private makeBear() {
    const root = new THREE.Group();
    const fur = this.M("#8b5a2b"), tan = this.M("#d9a868"), dark = this.M("#1c120c"), red = this.M("#c8281e"), straw = this.M("#e8cc88");
    const body = new THREE.Group(); body.position.y = 1.1; root.add(body);
    this.mesh(new THREE.SphereGeometry(0.6, 20, 16), fur, 0, 0, 0, body).scale.set(1, 1.1, 0.85);
    // belly = two doors, hinged at the outer edges
    const flaps = [-1, 1].map((sx) => {
      const hinge = new THREE.Group(); hinge.position.set(sx * 0.34, -0.1, 0.4); body.add(hinge);
      const f = this.mesh(new THREE.SphereGeometry(0.3, 14, 10), tan, -sx * 0.17, 0, 0, hinge); f.scale.set(0.6, 1.4, 0.5);
      return hinge;
    });
    const cavity = this.mesh(new THREE.SphereGeometry(0.3, 12, 10), new THREE.MeshStandardMaterial({ color: "#050202", emissive: "#ff5a10", emissiveIntensity: 0.4 }), 0, -0.1, 0.46, body);
    cavity.scale.set(0.9, 1.3, 0.3); cavity.visible = false;
    // bow tie
    const tie = new THREE.Group(); tie.position.set(0, 0.62, 0.36); body.add(tie);
    for (const sx of [-1, 1]) { const w = this.mesh(new THREE.ConeGeometry(0.13, 0.22, 4), red, sx * 0.13, 0, 0, tie); w.rotation.z = sx * -Math.PI / 2; }
    this.mesh(new THREE.SphereGeometry(0.06, 8, 6), red, 0, 0, 0.01, tie);
    // head
    const head = new THREE.Group(); head.position.set(0, 0.98, 0.04); body.add(head);
    this.mesh(new THREE.SphereGeometry(0.43, 20, 16), fur, 0, 0, 0, head);
    const muzzle = this.mesh(new THREE.SphereGeometry(0.2, 14, 10), tan, 0, -0.1, 0.34, head); muzzle.scale.set(1.1, 0.85, 1);
    this.mesh(new THREE.SphereGeometry(0.06, 8, 6), dark, 0, -0.01, 0.52, head).scale.set(1.2, 0.85, 1);
    const smile = this.mesh(new THREE.TorusGeometry(0.1, 0.012, 6, 14, Math.PI), dark, 0, -0.12, 0.5, head); smile.rotation.z = Math.PI;
    const eyes = [-1, 1].map((sx) => {
      const eg = new THREE.Group(); eg.position.set(sx * 0.15, 0.13, 0.36); head.add(eg);
      this.mesh(new THREE.SphereGeometry(0.09, 12, 10), this.M("#fffdf4"), 0, 0, 0, eg);
      const p = this.mesh(new THREE.SphereGeometry(0.045, 8, 6), new THREE.MeshStandardMaterial({ color: "#111", emissive: "#000" }), 0, 0, 0.07, eg);
      const brow = this.mesh(new THREE.BoxGeometry(0.15, 0.025, 0.03), dark, 0, 0.13, 0.04, eg); brow.rotation.z = sx * 0.2;
      return { g: eg, pupil: p, brow };
    });
    for (const sx of [-1, 1]) { this.mesh(new THREE.SphereGeometry(0.14, 10, 8), fur, sx * 0.33, 0.33, -0.02, head); this.mesh(new THREE.SphereGeometry(0.08, 8, 6), tan, sx * 0.33, 0.33, 0.07, head); }
    this.cyl(0.46, 0.46, 0.035, straw, 0, 0.4, 0, head, 24);
    this.cyl(0.27, 0.29, 0.22, straw, 0, 0.42, 0, head, 20);
    this.cyl(0.285, 0.295, 0.06, red, 0, 0.44, 0, head, 20);
    const eyeLight = new THREE.PointLight("#ff7a1a", 0, 12, 2); eyeLight.position.set(0.15, 0.13, 0.5); head.add(eyeLight);
    // limbs
    const arms = [-1, 1].map((sx) => {
      const sh = new THREE.Group(); sh.position.set(sx * 0.62, 0.38, 0); body.add(sh);
      const a = this.mesh(new THREE.CapsuleGeometry(0.16, 0.6, 6, 10), fur, 0, -0.38, 0, sh);
      this.mesh(new THREE.SphereGeometry(0.17, 10, 8), tan, 0, -0.85, 0.02, sh); void a; return sh;
    });
    const legs = [-1, 1].map((sx) => {
      const hp = new THREE.Group(); hp.position.set(sx * 0.27, 0.62, 0); root.add(hp);
      this.mesh(new THREE.CapsuleGeometry(0.2, 0.3, 6, 10), fur, 0, -0.3, 0, hp);
      const foot = this.mesh(new THREE.SphereGeometry(0.2, 10, 8), tan, 0, -0.58, 0.1, hp); foot.scale.set(1, 0.55, 1.5); return hp;
    });
    root.scale.setScalar(0.88);
    return { root, body, head, eyes, eyeLight, arms, legs, flaps, cavity, smile };
  }
  private buildGuests() {
    const shirts = ["#d8503a", "#3a8fd8", "#f0c030", "#4aa860", "#e8e0d0", "#a050b0", "#f08a3a"];
    for (let i = 0; i < 11; i++) {
      const fem = i % 3 === 1, kid = i % 4 === 3;
      const p = makePerson(this, { shirt: shirts[i % shirts.length], pants: ["#3a4a6a", "#6a5a48", "#2a2a30"][i % 3], hair: ["#2a1a10", "#6a4a2a", "#caa060", "#555", "#8a3a1a"][i % 5], scale: kid ? 0.7 : 0.92 + (i % 3) * 0.05, female: fem, dress: fem && i % 2 === 0, child: kid, seed: (i * 0.137 + 0.05) % 1, hairStyle: kid ? (fem ? "ponytail" : "short") : fem ? ["long", "bun", "ponytail"][i % 3] : ["short", "side", "curly", "buzz", "short"][i % 5], glasses: i === 6, beard: i === 8, cap: i === 9 ? "#c8352b" : undefined });
      const x = (Math.random() - 0.5) * 36, z = (Math.random() - 0.5) * 50 + 8;
      if (Math.hypot(x - CAROUSEL.x, z - CAROUSEL.z) < 6 || Math.abs(x) < 4 && Math.abs(z) < 5) { p.root.position.set(x + 12, 0, z); } else p.root.position.set(x, 0, z);
      this.scene.add(p.root);
      this.guests.push({ p, tx: p.root.position.x, tz: p.root.position.z, leaving: false, ph: Math.random() * 6, sp: 0.8 + Math.random() * 0.5 });
    }
  }

  // ------------------------------------------------------------------ scripted beats
  private enterPhoto() {
    this.pos.set(2.7, 0, 0.3); this.yaw = Math.PI / 2; this.pitch = 0.1; this.lookLocked = true; this.focusAt = new THREE.Vector3(0, 1.45, 0);
    this.barney.root.position.set(0, 0, 0); this.barney.root.rotation.y = 0;
    this.tommy.root.position.set(0.25, 0, -1.35); this.tommy.root.rotation.y = Math.PI / 2; this.tommyMode = "stay";
    this.mitch.root.position.set(1.6, 0, 6.5); this.mitch.root.rotation.y = Math.PI; this.lanternLight.intensity = 0; this.lantern.visible = false;
    this.locked = true; this.musicAt.copy(CAROUSEL);
    this.objective = "";
    this.go("photo");
    this.speak("f_bear0", () => { this.focusAt = new THREE.Vector3(1.6, 1.55, 6.5); this.speak("f_mitch1", () => {
      this.focusAt = null; this.lookLocked = false;
      this.flashT = 1; this.host.sfx.click(); this.host.sfx.tone(2600, 0.6, 0.05, "sine");
      this.showChapter(this.L("26 июля 1987", "July 26, 1987"));
      setTimeout(() => this.speak("f_narr1", () => {
        this.go("carousel"); this.locked = false; this.tommyMode = "follow";
        this.objective = this.L("Пойти на карусель вместе с Томми", "Head to the carousel with Tommy");
        this.waypoint = new THREE.Vector3(CAROUSEL.x + 5.8, 1.2, CAROUSEL.z);
        this.speak("f_tommy1");
      }), 900);
    }); });
    this.bearWave = 1;
  }
  private startRide() {
    this.go("ride"); this.locked = true; this.lookLocked = false; this.objective = ""; this.waypoint = null; this.rideA = 0; this.rideT = 0;
    this.carSpeed = 1.1; this.tommyMode = "ride"; this.prompt = ""; this.yaw = this.carAngle + Math.PI / 4;
    this.speak("f_tommy2");
  }
  private endRide() {
    this.carSpeed = 0.35; this.pos.set(CAROUSEL.x + 5.9, 0, CAROUSEL.z + 0.4); this.yaw = Math.PI / 2; this.tommyMode = "follow"; this.locked = false;
    this.go("closing"); this.objective = this.L("Послушать громкоговоритель…", "Listen to the loudspeaker…");
    this.kTarget = 0.5; this.mood = 0.15;
    this.speak("f_pa1", () => this.speak("f_tommy3", () => this.speak("f_narr2", () => this.startHide())));
  }
  private startHide() {
    this.go("hide"); this.tommyMode = "goto"; this.tommyRoute = [HIDE.clone().add(new THREE.Vector3(0.9, 0, 0.8))];
    this.objective = this.L("Спрятаться за кассой!", "Hide behind the ticket booth!");
    this.waypoint = HIDE.clone().setY(1.2); this.kTarget = 0.72; this.mood = 0.3;
    this.showChapter(this.L("Последний сеанс", "After Closing"));
    this.mitch.root.position.set(0, 0, 40); this.mitchGo = new THREE.Vector3(2.5, 0, 17); this.mitchSpeed = 1.7; this.lantern.visible = true;
    this.speak("f_tommy4");
  }
  private startNight() {
    this.go("night"); this.locked = false; this.kTarget = 1; this.mood = 0.55;
    this.speak("f_narr3", () => {
      this.tommyMode = "lead"; this.tommyRoute = [new THREE.Vector3(4, 0, 4), new THREE.Vector3(0, 0, -6), new THREE.Vector3(0, 0, -20), new THREE.Vector3(0, 0, -28.5)];
      this.objective = this.L("Идти за Томми к сцене", "Follow Tommy to the stage");
      this.waypoint = new THREE.Vector3(0, 1.4, -26); this.curtainTarget = 0;
      this.stageSpot.intensity = 0; this.lightLit = true;
      this.speak("f_tommy5");
    });
  }
  private lightLit = false;
  private startShow() {
    this.go("show"); this.locked = true; this.lookLocked = true; this.objective = ""; this.waypoint = null; this.prompt = "";
    this.autoWalk = STAGE_FRONT.clone(); this.focusAt = new THREE.Vector3(0, 2.2, -33.5);
    this.curtainTarget = 1; this.mood = 0.8; this.musicAt.set(0, 1.5, -34); this.bearWave = 0.6;
    this.host.sfx.generator();
    this.tommyMode = "stay";
    this.speak("f_bear1", () => {
      this.step = 1; this.tommyMode = "goto"; this.tommyRoute = [new THREE.Vector3(0, 0, -31.2)];
      this.speak("f_tommy6", () => {
        this.step = 2; this.bearWave = 0; this.bearHug = 1; this.chestTarget = 1; this.host.sfx.door();
        this.speak("f_bear2", () => {
          this.step = 3; this.tommyMode = "goto"; this.tommyRoute = [new THREE.Vector3(0, 1.2, -33.2)];
        });
      });
    });
  }
  private swallowDone = false;
  private afterSwallow() {
    if (this.swallowDone) return; this.swallowDone = true;
    this.tommyMode = "hidden"; this.tommy.root.visible = false; this.chestTarget = 0; this.bearHug = 0.3;
    this.host.sfx.clunk(); this.host.sfx.scream(); this.shake = 1; this.bearMad = 1; this.mood = 1;
    setTimeout(() => this.host.sfx.thunder(0, 1), 150); this.lightning.flash = 1;
    this.speak("f_tommy7", () => this.speak("f_narr4", () => this.startMitch()));
  }
  private startMitch() {
    this.step = 4; this.focusAt = null;
    this.mitch.root.position.set(0, 0, 40); this.mitchGo = new THREE.Vector3(3, 0, -16.5); this.mitchSpeed = 6.4; this.mitchArrived = false; this.mitch3Done = false;
    this.lantern.visible = true; this.lanternLight.intensity = 26; this.bearTarget = null;
    this.objective = "";
    this.speak("f_mitch3", () => { this.mitch3Done = true; });
  }
  private startRun(retry = false) {
    this.go("run"); this.locked = false; this.lookLocked = false; this.focusAt = null; this.autoWalk = null; this.crouch = 0;
    this.objective = this.L("Бежать к воротам! (Shift — бег)", "Run for the gate! (Shift — sprint)");
    this.waypoint = new THREE.Vector3(0, 2.5, GATE_Z + 2);
    this.chasing = false; this.musicAt.set(0, 1.5, -34);
    if (retry) this.resetRunState();
    this.mitchGo = null; this.bearMad = 1; this.bearTarget = new THREE.Vector3(3, 0, -17); this.bearSpeed = 1.35;
    this.showChapter(this.L("Беги!", "Run!"));
    this.speak("f_mitch4");
    this.runT = 0; this.mitchTaken = false;
  }
  private runT = 0; private mitchTaken = false;

  interact() {
    if (this.stage === "carousel" && this.nearCarousel()) this.startRide();
    else if (this.stage === "hide" && this.pos.distanceTo(HIDE) < 2.4) {
      this.go("hiding"); this.locked = true; this.pos.copy(HIDE); this.yaw = -2.3; this.objective = ""; this.waypoint = null; this.prompt = "";
      this.tommyMode = "stay"; this.host.sfx.step(0.4);
    }
  }
  private nearCarousel() { return Math.hypot(this.pos.x - CAROUSEL.x, this.pos.z - CAROUSEL.z) < 7.2; }

  look(dx: number, dy: number, k: number) {
    if (this.lookLocked) return;
    this.yaw -= dx * k; this.pitch = THREE.MathUtils.clamp(this.pitch - dy * k, -1.2, 1.2);
  }
  resize(aspect: number) { this.camera.aspect = aspect; this.camera.updateProjectionMatrix(); }

  // ------------------------------------------------------------------ simulation
  update(dt: number, mx: number, my: number, sprint: boolean) {
    if (this.disposed) return;
    this.time += dt; this.st += dt;
    this.updateTime(dt);
    this.updateStage(dt);
    this.movePlayer(dt, mx, my, sprint);
    this.updateActors(dt);
    this.updateWorld(dt);
    this.updateCamera(dt);
    // fades
    this.flashT = Math.max(0, this.flashT - dt * 2.2);
    if (this.stage !== "hiding") this.crouch = Math.max(0, this.crouch - dt * 2);
    if (this.stage !== "caught") this.dark = Math.max(0, this.dark - dt * 1.2);
    if (this.stage === "photo") this.whiteBase = Math.max(0, 1 - this.time / 2.4);
    else if (this.stage !== "escape") this.whiteBase = Math.max(0, this.whiteBase - dt * 0.6);
    this.white = Math.max(this.whiteBase, this.flashT);
    if (this.chapterT > 0) { this.chapterT -= dt; if (this.chapterT <= 0) this.chapter = null; }
    this.prompt = this.promptText();
  }
  private promptText() {
    if (this.locked) return "";
    if (this.stage === "carousel" && this.nearCarousel()) return this.L("Прокатиться на карусели", "Ride the carousel");
    if (this.stage === "hide" && this.pos.distanceTo(HIDE) < 2.4) return this.L("Присесть и спрятаться", "Crouch and hide");
    return "";
  }

  private updateStage(dt: number) {
    const sfx = this.host.sfx;
    switch (this.stage) {
      case "ride": {
        this.rideT += dt;
        if (this.rideT > 10.5) this.endRide();
        break;
      }
      case "hide": {
        // Mitch walks in and waits for you to disappear
        break;
      }
      case "hiding": {
        this.crouch = Math.min(1, this.crouch + dt * 3);
        if (this.step === 0 && this.st > 1.2) { this.step = 1; this.mitchGo = new THREE.Vector3(8.5, 0, 14.5); this.mitchSpeed = 1.5; }
        if (this.step === 1 && this.mitch.root.position.distanceTo(new THREE.Vector3(8.5, 0, 14.5)) < 0.5) {
          this.step = 2; this.speak("f_mitch2", () => { this.step = 3; this.mitchGo = new THREE.Vector3(0, 0, 44); this.mitchSpeed = 1.9; });
        }
        if (this.step === 3 && this.mitch.root.position.z > 36) { this.step = 4; this.mitch.root.position.set(0, 0, 60); this.mitchGo = null; this.lantern.visible = false; this.startNight(); }
        break;
      }
      case "night": {
        if (this.tommyMode === "lead" && this.pos.distanceTo(STAGE_FRONT) < 15 && this.step === 0) { this.step = 1; this.startShow(); }
        break;
      }
      case "show": {
        if (this.step === 3 && !this.swallowDone && this.tommy.root.position.distanceTo(new THREE.Vector3(0, 1.2, -33.2)) < 0.25) this.afterSwallow();
        break;
      }
      case "run": {
        this.runT += dt;
        const bp = this.barney.root.position, mp = this.mitch.root.position;
        if (this.step === 0 && this.runT > 0.5) this.step = 1;
        if (!this.mitchTaken && !this.chasing && bp.distanceTo(mp) < 2.4) {
          this.mitchTaken = true; this.lanternLight.intensity = 0; this.lantern.visible = false;
          sfx.scream(); sfx.clunk(); this.lightning.flash = 1; setTimeout(() => sfx.thunder(0, 1), 100); this.shake = 0.8;
          setTimeout(() => { this.mitch.root.visible = false; }, 500);
          this.speak("f_narr5");
          this.bearTarget = null; this.chasing = true; this.bearSpeed = 3.45; this.mood = 1;
        }
        const d = Math.hypot(bp.x - this.pos.x, bp.z - this.pos.z);
        if ((this.chasing && d < 1.5) || (!this.chasing && d < 3.4)) { this.catchPlayer(); break; }
        if (this.pos.z > GATE_Z) { this.go("escape"); this.locked = true; this.objective = ""; this.waypoint = null; this.chasing = false; this.bearSpeed = 0; this.speak("f_narr6", () => setTimeout(() => this.finish(), 1200)); }
        break;
      }
      case "caught": {
        this.dark = this.step === 0 ? Math.min(1, this.st) : Math.max(0, 1 - (this.st - 1.3) * 0.9);
        if (this.step === 0 && this.st > 1.3) { this.step = 1; this.resetRunState(); this.speak("f_retry", () => this.startRun(true)); }
        break;
      }
      case "escape": {
        this.whiteBase = Math.min(1, this.whiteBase + dt * 0.2);
        this.pos.z += 0.5 * dt;
        break;
      }
    }
    if (this.stage === "hide" && this.mitchGo && this.mitch.root.position.distanceTo(this.mitchGo) < 0.4) {
      // keep looking around while waiting
      this.mitch.root.rotation.y += Math.sin(this.time * 1.4) * 0.01;
    }
  }
  private catchPlayer() {
    this.go("caught"); this.locked = true; this.waypoint = null; this.shake = 1; this.host.sfx.scream(); this.chasing = false; this.bearSpeed = 0;
  }
  private resetRunState() {
    this.pos.set(0, 0, -21.5); this.yaw = Math.PI; this.pitch = 0; this.crouch = 0;
    this.barney.root.position.set(0, 0, -30); this.barney.root.rotation.y = 0;
    this.mitch.root.position.set(3, 0, -16.5); this.mitch.root.rotation.y = 0; this.mitch.root.visible = true;
    this.lantern.visible = true; this.lanternLight.intensity = 26; this.bearTarget = null; this.chasing = false; this.mitchTaken = false; this.mitchGo = null;
  }
  private finish() { if (this.disposed) return; this.active = false; this.host.onFinish(); }

  private movePlayer(dt: number, mx: number, my: number, sprint: boolean) {
    if (this.stage === "ride") {
      // sit on a horse and go round with the carousel
      const dA = this.carSpeed * dt;
      this.rideA += dA; this.yaw += dA; // carousel group rotates with +angle
      const r = 3.1, a = this.carAngle + Math.PI / 4;
      this.pos.set(CAROUSEL.x + Math.cos(a) * r, 0, CAROUSEL.z - Math.sin(a) * r);
      const h = this.carHorses[1]; const y = h ? h.position.y : 0;
      this.pos.y = 0.3 + y + 0.15;
      return;
    }
    let moving = false;
    if (this.autoWalk) {
      const d = new THREE.Vector3().subVectors(this.autoWalk, this.pos); d.y = 0;
      if (d.length() > 0.3) { d.normalize().multiplyScalar(1.15 * dt); this.pos.add(d); moving = true; }
    } else if (!this.locked) {
      const k = Math.hypot(mx, my) > 1 ? 1 / Math.hypot(mx, my) : 1; mx *= k; my *= k;
      const sp = movementDistance(dt, sprint);
      const fx = -Math.sin(this.yaw), fz = -Math.cos(this.yaw), rx = Math.cos(this.yaw), rz = -Math.sin(this.yaw);
      const nx = this.pos.x + (fx * my + rx * mx) * sp, nz = this.pos.z + (fz * my + rz * mx) * sp;
      const ox = this.pos.x, oz = this.pos.z;
      if (!this.blocked(nx, this.pos.z)) this.pos.x = nx;
      if (!this.blocked(this.pos.x, nz)) this.pos.z = nz;
      moving = Math.hypot(this.pos.x - ox, this.pos.z - oz) > 0.0005;
    }
    this.pos.y = 0;
    this.moving = moving; this.sprinting = sprint;
    if (moving) {
      this.stepT -= dt * (sprint ? 1.5 : 1);
      if (this.stepT <= 0) { this.stepT = 0.46; this.host.sfx.step(this.k > 0.6 ? 0.55 : 0.45); }
    }
  }
  private moving = false; private sprinting = false;

  private updateCamera(dt: number) {
    const cam = this.camera;
    if (this.focusAt) {
      const to = new THREE.Vector3().subVectors(this.focusAt, new THREE.Vector3(this.pos.x, EYE, this.pos.z));
      const wantYaw = Math.atan2(-to.x, -to.z), wantPitch = Math.atan2(to.y, Math.hypot(to.x, to.z));
      this.yaw += wrap(wantYaw - this.yaw) * Math.min(1, dt * 2.2); this.pitch += (wantPitch - this.pitch) * Math.min(1, dt * 2.2);
    }
    const bob = this.moving ? Math.sin(this.time * (this.sprinting ? 13 : 9)) * (this.sprinting ? 0.045 : 0.025) : 0;
    const eye = lerp(EYE, 0.7, this.crouch);
    const y = this.stage === "ride" ? this.pos.y + 1.15 : this.pos.y + eye + bob;
    this.shake = Math.max(0, this.shake - dt * 1.3);
    const sh = this.shake * 0.06;
    cam.position.set(this.pos.x + (Math.random() - 0.5) * sh, y + (Math.random() - 0.5) * sh, this.pos.z + (Math.random() - 0.5) * sh);
    cam.rotation.set(this.pitch, this.yaw, 0);
  }

  private walkPerson(p: Human, target: THREE.Vector3, speed: number, dt: number, phaseKey: "tommyPhase" | "mitchPhase") {
    const r = p.root.position, dx = target.x - r.x, dz = target.z - r.z, d = Math.hypot(dx, dz);
    if (d > 0.12) {
      const st = Math.min(d, speed * dt); r.x += dx / d * st; r.z += dz / d * st;
      const want = Math.atan2(dx, dz); p.root.rotation.y += wrap(want - p.root.rotation.y) * Math.min(1, dt * 9);
      this[phaseKey] += dt * speed * 4.2; animPerson(p, this[phaseKey], Math.min(1, speed / 1.8));
    } else animPerson(p, this[phaseKey], 0);
    return d;
  }

  private updateActors(dt: number) {
    const T = this.tommy, bar = this.barney;
    // ---- Tommy
    const tp = T.root.position;
    if (this.tommyMode === "follow") {
      const side = new THREE.Vector3(Math.cos(this.yaw), 0, -Math.sin(this.yaw)).multiplyScalar(0.9);
      const back = new THREE.Vector3(Math.sin(this.yaw), 0, Math.cos(this.yaw)).multiplyScalar(0.9);
      const target = new THREE.Vector3(this.pos.x, 0, this.pos.z).add(side).add(back);
      const d = Math.hypot(target.x - tp.x, target.z - tp.z);
      this.walkPerson(T, target, d > 4 ? 3.4 : d > 1.2 ? 2.2 : 0, dt, "tommyPhase");
      if (d <= 1.2) { const want = Math.atan2(this.pos.x - tp.x, this.pos.z - tp.z); T.root.rotation.y += wrap(want - T.root.rotation.y) * Math.min(1, dt * 4); }
    } else if (this.tommyMode === "lead" || this.tommyMode === "goto") {
      const wp = this.tommyRoute[0];
      if (wp) {
        const far = this.tommyMode === "lead" && Math.hypot(this.pos.x - tp.x, this.pos.z - tp.z) > 8;
        const d = far ? (animPerson(T, this.tommyPhase, 0), 9) : this.walkPerson(T, wp, this.tommyMode === "goto" ? 3.2 : 2.6, dt, "tommyPhase");
        if (d < 0.2 && this.tommyRoute.length > 1) this.tommyRoute.shift();
        if (this.tommyMode === "goto" || this.tommyRoute.length === 1) { const stageY = tp.z < -30 ? Math.min(1.2, (-30 - tp.z) * 0.6) : 0; tp.y = Math.max(tp.y - dt * 2, stageY); if (stageY > tp.y) tp.y = stageY; }
        if (this.tommyMode === "goto" && d < 0.2 && this.step === 3 && tp.y < 1.19) tp.y = 1.2;
      }
    } else if (this.tommyMode === "ride") {
      const a = this.carAngle + Math.PI / 2, r = 3.9, h = this.carHorses[2];
      tp.set(CAROUSEL.x + Math.cos(a) * r, 0.3 + (h ? h.position.y : 0), CAROUSEL.z - Math.sin(a) * r);
      T.root.rotation.y = a + Math.PI; animPerson(T, 0, 0);
    } else if (this.tommyMode === "stay") {
      animPerson(T, this.tommyPhase, 0);
      if (this.stage === "hiding") tp.set(HIDE.x + 0.9, 0, HIDE.z + 0.8);
      const want = this.stage === "photo" ? Math.PI / 2 : Math.atan2(this.pos.x - tp.x, this.pos.z - tp.z);
      if (this.stage !== "photo") T.root.rotation.y += wrap(want - T.root.rotation.y) * Math.min(1, dt * 4);
    }
    if (this.tommyMode === "goto" && this.step === 3) { // being swallowed: shrink toward Barney's chest
      const k = Math.max(0, 1 - tp.distanceTo(new THREE.Vector3(0, 1.2, -33.2)) * 0.6); T.root.scale.setScalar(lerp(0.68, 0.68 * 0.55, k));
    }
    T.root.position.y = this.tommyMode === "ride" ? tp.y : tp.y;
    this.balloon.rotation.z = Math.sin(this.time * 1.6) * 0.08;

    // ---- Mitch
    if (this.mitchGo) {
      const d = this.walkPerson(this.mitch, this.mitchGo, this.mitchSpeed, dt, "mitchPhase");
      if (d < 0.2) {
        if (this.stage === "show" && this.step === 4) {
          this.mitchArrived = true;
          const want = Math.atan2(bar.root.position.x - this.mitch.root.position.x, bar.root.position.z - this.mitch.root.position.z);
          this.mitch.root.rotation.y += wrap(want - this.mitch.root.rotation.y) * Math.min(1, dt * 6);
        }
      }
    } else animPerson(this.mitch, this.mitchPhase, 0);
    if (this.lantern.visible) { this.lantern.rotation.z = Math.sin(this.mitchPhase * 0.5) * 0.15; this.lanternLight.intensity = (this.mitchTaken ? 0 : this.k > 0.4 ? 26 * (Math.random() < 0.02 ? 0.5 : 1) : 4); }
    if (this.stage === "show" && this.step === 4 && this.mitchArrived && this.mitch3Done) {
      this.step = 5; this.startRun();
    }

    // ---- Barney
    const bp = bar.root.position;
    let walking = 0;
    if (this.bearTarget) {
      const d = Math.hypot(this.bearTarget.x - bp.x, this.bearTarget.z - bp.z);
      if (d > 1.0 && (this.stage === "show" ? this.step >= 4 : this.stage === "run")) {
        const st = Math.min(d, this.bearSpeed * dt);
        bp.x += (this.bearTarget.x - bp.x) / d * st; bp.z += (this.bearTarget.z - bp.z) / d * st; walking = 1;
        const want = Math.atan2(this.bearTarget.x - bp.x, this.bearTarget.z - bp.z); bar.root.rotation.y += wrap(want - bar.root.rotation.y) * Math.min(1, dt * 3);
        bp.y = Math.max(0, bp.y - dt * 3);
      }
    }
    if (this.chasing) {
      const dx = this.pos.x - bp.x, dz = this.pos.z - bp.z, d = Math.hypot(dx, dz);
      if (d > 0.5 && this.stage === "run" && this.pos.z < GATE_Z + 1) {
        const st = this.bearSpeed * dt; bp.x += dx / d * st; bp.z += dz / d * st; walking = 1.6;
        bar.root.rotation.y += wrap(Math.atan2(dx, dz) - bar.root.rotation.y) * Math.min(1, dt * 6);
      }
    }
    if (walking) {
      this.bearPhase += dt * (this.chasing ? 7.5 : 4.4);
      this.bearStepT -= dt; if (this.bearStepT <= 0) { this.bearStepT = this.chasing ? 0.36 : 0.62; const dist = bp.distanceTo(new THREE.Vector3(this.pos.x, 0, this.pos.z)); this.host.sfx.monsterStep(Math.max(0.05, 0.9 - dist * 0.03)); }
    }
    this.animBear(dt, walking);
  }
  private bearStepT = 0;

  private animBear(dt: number, walking: number) {
    const b = this.barney, t = this.time;
    this.chestOpen = lerp(this.chestOpen, this.chestTarget, Math.min(1, dt * 3));
    b.flaps[0].rotation.y = -this.chestOpen * 1.7; b.flaps[1].rotation.y = this.chestOpen * 1.7;
    b.cavity.visible = this.chestOpen > 0.05;
    const mad = this.bearMad;
    // eyes: the right one goes orange
    const e = b.eyes[1];
    e.pupil.material.emissive.set(mad > 0.2 ? "#ff7a1a" : "#000000"); e.pupil.material.emissiveIntensity = 2.5 * mad;
    e.pupil.material.color.set(mad > 0.2 ? "#ffb060" : "#111111"); e.pupil.scale.setScalar(mad > 0.2 ? 1.5 : 1);
    b.eyes[0].pupil.scale.setScalar(1 - mad * 0.4);
    b.eyes.forEach((ey, i) => { ey.brow.rotation.z = (i ? 1 : -1) * (0.2 + mad * 0.45); });
    b.eyeLight.intensity = mad * (10 + (Math.random() < 0.05 ? -6 : 0));
    // pose
    const sway = Math.sin(t * 1.6) * 0.02;
    b.body.rotation.z = sway + (walking ? Math.sin(this.bearPhase) * 0.05 : 0);
    b.body.rotation.x = walking ? 0.08 + (this.chasing ? 0.18 : 0) : 0.03 + this.bearHug * 0.18;
    const target = this.stage === "show" && this.step < 4 ? new THREE.Vector3(this.pos.x, 1.3, this.pos.z) : this.lantern.visible && this.stage === "show" ? this.mitch.root.position : new THREE.Vector3(this.pos.x, 1.3, this.pos.z);
    if (this.stage === "photo" || this.stage === "carousel" || this.stage === "ride" || this.stage === "closing" || this.stage === "hide" || this.stage === "hiding" || this.stage === "night") { b.head.rotation.y = Math.sin(t * 0.7) * 0.25; b.head.rotation.x = 0; }
    else {
      const dx = target.x - b.root.position.x, dz = target.z - b.root.position.z;
      const rel = wrap(Math.atan2(dx, dz) - b.root.rotation.y);
      b.head.rotation.y += (THREE.MathUtils.clamp(rel, -1, 1) - b.head.rotation.y) * Math.min(1, dt * 5) + (mad > 0.5 && Math.random() < 0.04 ? (Math.random() - 0.5) * 0.5 : 0);
    }
    const wave = this.bearWave;
    for (let i = 0; i < 2; i++) {
      const sx = i ? 1 : -1; const arm = b.arms[i];
      let rx = 0, rz = sx * 0.22;
      if (walking) { rx = Math.sin(this.bearPhase + (i ? 0 : Math.PI)) * (this.chasing ? 0.35 : 0.5); if (this.chasing) rx -= 1.0; }
      if (this.bearHug > 0) { rx = lerp(rx, -1.35, this.bearHug); rz = lerp(rz, sx * 0.1, this.bearHug); }
      if (wave > 0 && i === 1) { rz = lerp(rz, 2.5 + Math.sin(t * 8) * 0.25, wave); rx = lerp(rx, 0, wave); }
      arm.rotation.x += (rx - arm.rotation.x) * Math.min(1, dt * 8); arm.rotation.z += (rz - arm.rotation.z) * Math.min(1, dt * 8);
    }
    for (let i = 0; i < 2; i++) b.legs[i].rotation.x = walking ? Math.sin(this.bearPhase + (i ? Math.PI : 0)) * 0.6 : 0;
    b.root.position.y = this.stage === "show" && this.step < 4 ? (this.barney.root.position.y) : b.root.position.y;
    if (this.stage === "show" || this.stage === "night") { if (b.root.position.z < -30.5 && this.step < 4) { b.root.position.set(0, 1.2, -34); } }
    if (this.stage === "photo" || this.stage === "carousel" || this.stage === "ride" || this.stage === "closing" || this.stage === "hide" || this.stage === "hiding") {
      // before the show Barney is away from the stage; he's only here for the photo, then he's put on stage
    }
    b.body.position.y = 1.1 + (walking ? Math.abs(Math.sin(this.bearPhase)) * 0.04 : Math.sin(t * 1.7) * 0.01);
  }

  private updateTime(dt: number) {
    this.k += (this.kTarget - this.k) * Math.min(1, dt * 0.12);
    this.applyTime();
    // Barney leaves the photo spot once the walk to the carousel begins
    if (this.stage !== "photo" && !this.barneyMoved && Math.hypot(this.pos.x, this.pos.z) > 15) {
      // Barney goes back on his stage while nobody is looking
      this.barneyMoved = true; this.barney.root.position.set(0, 1.2, -34); this.barney.root.rotation.y = 0; this.bearWave = 0;
    }
  }
  private barneyMoved = false;

  private updateWorld(dt: number) {
    const sfx = this.host.sfx, t = this.time, k = this.k;
    // carousel + wheel
    this.carAngle += this.carSpeed * dt;
    this.carousel.rotation.y = this.carAngle;
    this.carHorses.forEach((h, i) => { h.position.y = Math.sin(this.carAngle * 5 + i * 1.3) * 0.28 + 0.28; });
    this.ferris.rotation.z -= 0.06 * dt;
    this.gondolas.forEach((g) => { g.rotation.z = -this.ferris.rotation.z; });
    // curtains
    this.curtainOpen += (this.curtainTarget - this.curtainOpen) * Math.min(1, dt * 0.9);
    this.curtains.forEach((c) => { const sx = c.userData.sx; c.scale.x = 1 - this.curtainOpen * 0.78; c.position.x = sx * (5.1 + (1 - c.scale.x) * 1.8 + 0); });
    // spot + lamp state
    const lampOn = smooth(0.32, 0.62, k);
    const dim = new THREE.Color("#8a8068"), bright = new THREE.Color("#ffe3a0");
    this.bulbs.forEach((b, i) => { const f = lampOn * (this.k > 0.9 && i % 17 === 3 && Math.random() < 0.05 ? 0.2 : 1); b.color.copy(dim).lerp(bright, f); });
    this.lampLights.forEach((l, i) => { l.intensity = 28 * lampOn * (k > 0.8 && i === 1 && Math.random() < 0.03 ? 0.3 : 1); });
    this.carLight.intensity = 22 + 20 * lampOn;
    this.stageSpot.position.set(0, 9, -26); this.stageSpot.target.position.set(0, 1.4, -34);
    const spotWant = this.lightLit ? (this.curtainTarget ? 220 : 90) : 0;
    this.stageSpot.intensity += (spotWant * (Math.random() < 0.01 && this.k > 0.9 ? 0.4 : 1) - this.stageSpot.intensity) * Math.min(1, dt * 2);
    this.signs.forEach((s) => s.material.color.setScalar(lerp(1, 0.78, k * 0.4) + (k > 0.5 ? 0.0 : 0)));
    // weather
    const rainK = smooth(0.7, 1, k);
    this.rain.mesh.visible = rainK > 0.02; this.rain.uniforms.uTime.value = t; this.rain.uniforms.uCenter.value.copy(this.camera.position);
    const fl = this.lightning.update(dt) * rainK;
    this.rain.uniforms.uFlash.value = fl * 0.4; this.sky.u.uFlash.value = fl;
    this.sky.u.uTime.value = t; this.sky.u.uK.value = k; this.sky.mesh.position.copy(this.camera.position);
    this.hills.forEach((h) => h.position.set(this.camera.position.x * 0.9, 0, this.camera.position.z * 0.9));
    this.updateMotes(t);
    { const cp = this.camera.position; this.sun.target.position.set(Math.round(cp.x), 0, Math.round(cp.z)); this.sun.position.copy(this.sun.target.position).add(this.sunOffset); this.sun.target.updateMatrixWorld(); }
    this.hemi.intensity = lerp(0.9, 0.34, smooth(0.2, 1, k)) + fl * 2.2;
    sfx.setRain(0.28 * rainK); sfx.setWind(0.05 + 0.1 * k);
    // guests
    const gate = new THREE.Vector3(0, 0, 41);
    this.guests.forEach((g) => {
      if (!g.p.root.visible) return;
      if (k > 0.33 && !g.leaving) { g.leaving = true; g.tx = (Math.random() - 0.5) * 4; g.tz = 41; }
      const pos = g.p.root.position;
      let d = Math.hypot(g.tx - pos.x, g.tz - pos.z);
      if (d < 0.5 && !g.leaving) { g.tx = (Math.random() - 0.5) * 40; g.tz = (Math.random() - 0.5) * 55 + 5; if (Math.hypot(g.tx - CAROUSEL.x, g.tz - CAROUSEL.z) < 6) g.tx += 12; d = 99; }
      if (g.leaving && pos.z > 38 + Math.random() * 2) { g.p.root.visible = false; return; }
      const sp = g.leaving ? 1.9 : g.sp, dx = g.tx - pos.x, dz = g.tz - pos.z, dd = Math.max(0.01, Math.hypot(dx, dz));
      const nx = pos.x + dx / dd * sp * dt, nz = pos.z + dz / dd * sp * dt;
      if (Math.hypot(nx - CAROUSEL.x, nz - CAROUSEL.z) > 5.2) { pos.x = nx; pos.z = nz; } else { g.tx = pos.x + 8; g.tz = pos.z + 3; }
      g.p.root.rotation.y += wrap(Math.atan2(dx, dz) - g.p.root.rotation.y) * Math.min(1, dt * 5);
      g.ph += dt * sp * 4.5; animPerson(g.p, g.ph, 0.7);
    });
    void gate;
    // ambience
    this.ambT -= dt;
    if (this.ambT <= 0) {
      if (k < 0.45) {
        this.ambT = 0.7 + Math.random() * 1.8;
        if (Math.random() < 0.55) { const f = 2400 + Math.random() * 1600; sfx.tone(f, 0.09, 0.025, "sine", f * 1.4); sfx.tone(f * 1.25, 0.08, 0.02, "sine", f * 0.9, sfx.master, 0.12); }
        else sfx.noise(1.8, 520, 0.4, 0.012 * (1 - k * 2), "bandpass");
      } else if (k < 0.85) { this.ambT = 0.18 + Math.random() * 0.2; sfx.tone(4300 + Math.random() * 200, 0.07, 0.01, "sine"); }
      else { this.ambT = 2.5 + Math.random() * 3; if (Math.random() < 0.3) sfx.creak(0.03); }
    }
    // music: loud near its source, distant otherwise
    const d = Math.hypot(this.camera.position.x - this.musicAt.x, this.camera.position.z - this.musicAt.z);
    const base = this.stage === "ride" ? 0.55 : 0.34;
    this.musicGain.gain.setTargetAtTime(this.stage === "escape" || this.stage === "photo" ? 0.05 : base * THREE.MathUtils.clamp(1.15 - d / 55, 0.1, 1), sfx.ctx.currentTime, 0.25);
    // sun light
    void t;
  }

  private applyTime() {
    const k = this.k;
    const c3 = (a: string, b: string, c: string, out: THREE.Color) => { const A = new THREE.Color(a), B = new THREE.Color(b), C = new THREE.Color(c); return k < 0.5 ? out.copy(A).lerp(B, k / 0.5) : out.copy(B).lerp(C, (k - 0.5) / 0.5); };
    const u = this.sky.u;
    c3("#2f78d6", "#2a3470", "#05070d", u.uTop.value); c3("#cfe0f0", "#f08a52", "#161e2a", u.uBot.value); c3("#ffd9a0", "#ff8a40", "#000000", u.uSun.value);
    const sunY = lerp(0.3, 0.05, Math.min(1, k * 1.6));
    u.uSunDir.value.set(0.5, sunY, -0.8).normalize();
    this.sunOffset.copy(u.uSunDir.value); this.sunOffset.y = Math.max(this.sunOffset.y, 0.38); this.sunOffset.normalize().multiplyScalar(70);
    c3("#ffdca0", "#ff8c50", "#000000", this.sun.color);
    this.sun.intensity = lerp(2.5, 0.0, smooth(0.45, 0.85, k)) + (k < 0.45 ? lerp(0, -0.8, k / 0.45) : 0);
    c3("#9bbbe0", "#6a6aa0", "#4a5f86", this.hemi.color); c3("#6a5a3a", "#3a2a30", "#1a1a22", this.hemi.groundColor);
    this.moon.intensity = 0.7 * smooth(0.6, 1, k);
    const fogC = c3("#eed6aa", "#a8645a", "#141a26", new THREE.Color()); this.fog.color.copy(fogC); this.scene.background = fogC;
    this.fog.far = lerp(240, 95, smooth(0.4, 1, k)); this.fog.near = lerp(40, 12, smooth(0.4, 1, k));
  }

  // ------------------------------------------------------------------ music box
  private musicTick = () => {
    if (this.disposed) return;
    const sfx = this.host.sfx, mood = this.mood, i = this.musicStep++, bar = Math.floor(i / 3) % 8, beat = i % 3;
    const warp = 1 - mood * 0.05 + Math.sin(sfx.ctx.currentTime * 0.5) * 0.012 * mood * 3;
    if (sfx.ctx.state === "running") {
      const n = MEL[i % 24];
      if (n && !(mood > 0.6 && Math.random() < 0.1)) {
        let f = 440 * Math.pow(2, (n - 69) / 12) * warp; if (mood > 0.6 && Math.random() < 0.14) f *= 1.0595;
        sfx.tone(f, 1.2, 0.5, "sine", undefined, this.musicGain); sfx.tone(f * 2.76, 0.3, 0.1, "sine", undefined, this.musicGain); sfx.tone(f * 5.4, 0.12, 0.04, "sine", undefined, this.musicGain);
      }
      if (beat === 0) sfx.tone(440 * Math.pow(2, (BASS[bar] - 69) / 12) * warp, 0.6, 0.35, "triangle", undefined, this.musicGain);
      else CHORD[bar].forEach((c, j) => sfx.tone(440 * Math.pow(2, (c - 69) / 12) * warp, 0.35, 0.08, "sine", undefined, this.musicGain, j * 0.012));
    }
    this.musicTimer = window.setTimeout(this.musicTick, (0.27 + mood * 0.22 + (mood > 0.6 ? Math.random() * 0.05 : 0)) * 1000);
  };

  // ------------------------------------------------------------------ HUD
  hud(): FbHud {
    let waypoint = null;
    this.camera.updateMatrixWorld();
    if (this.waypoint && !this.locked) {
      const v = this.waypoint.clone().project(this.camera);
      const behind = v.z > 1;
      let x = (v.x + 1) / 2, y = (1 - v.y) / 2;
      if (behind) { x = v.x > 0 ? 0.1 : 0.9; y = 0.5; }
      waypoint = { x: THREE.MathUtils.clamp(x, 0.08, 0.92), y: THREE.MathUtils.clamp(y, 0.12, 0.86), distance: Math.round(Math.hypot(this.waypoint.x - this.pos.x, this.waypoint.z - this.pos.z)), behind };
    }
    return { objective: this.objective, prompt: this.prompt, waypoint, white: this.white, dark: this.dark, chapter: this.chapter, film: true };
  }

  dispose() {
    this.disposed = true; this.active = false;
    clearTimeout(this.musicTimer);
    try { this.musicGain.disconnect(); } catch { /* ignore */ }
    this.host.sfx.setRain(0.22);
    if (this.shadowsOn && this.host.renderer) this.host.renderer.shadowMap.enabled = false;
    this.scene.traverse((o) => {
      const m = o as THREE.Mesh; m.geometry?.dispose?.();
      const mats = Array.isArray(m.material) ? m.material : m.material ? [m.material] : [];
      for (const mt of mats) { mt.map?.dispose?.(); mt.dispose?.(); }
    });
  }
}

// ---------------------------------------------------------------------- people
function makePerson(fb: Flashback, o: { shirt: string; pants: string; hair: string; scale?: number; cap?: string; mustache?: boolean; child?: boolean; female?: boolean; dress?: boolean; hairStyle?: string; longSleeves?: boolean; seed?: number; glasses?: boolean; beard?: boolean }) {
  return buildHuman({ ...o, lite: fb["host"].isTouch } as any);
}
function animPerson(p: Human, phase: number, amt: number) { animHuman(p, phase, amt, performance.now() / 1000); }
