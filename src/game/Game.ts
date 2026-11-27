// @ts-nocheck -- grid/array indexing is bounds-checked at runtime
import * as THREE from "three";
import { Sfx } from "./audio";
import { createNightSky, createSnow, Lightning, AdaptiveQuality } from "./atmosphere";
import { brickTexture, concreteTexture, stripeTexture, signTexture, fogTexture, rustTexture } from "./textures";
import { GFX, type Graphics, type GfxPreset } from "./settings";
import { animateBear } from "./bearAnim";
import { buildBear, buildGhost, buildLocker, buildTable, buildArcade, buildGenerator, buildItem, type Bear, type ItemKind, type SkinId } from "./models";
import { L } from "./i18n";
import { availableStoryChoice, canReleaseBear, hatchPowered, NOTES_TOTAL } from "./story-rules";
import { createCircusLights } from "./circusLights";
import { createPostFx } from "./postfx";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { CHOICES, TAPE } from "./story";
import { DIFFICULTY, pickSpread, pickWander, type Difficulty, type DifficultyPreset } from "./difficulty";
import { ArmRip } from "./ripScene";
import { createCircusFx } from "./circusFx";
import { buildCircus, tentWallTexture, groundTexture, groundRoughnessTexture, type Collider } from "./circus";
import { MAP, S, WALL_H, ROWS, COLS, START, GHOST, OP_ROOM, MAZE_CENTER, DECOYS, SIGNS, BUNTING, GARLANDS, BIG_TOP } from "./circusMap";
import { buildCabinet, buildCorpse, buildExhibit, plankTexture, tileTexture } from "./props";



export type InvId = "fuse" | "cog" | "key" | "tokens" | "mechkey" | "cutters" | "teddy" | "firecracker";
const SLOTS = 6;
export type TokenColor = "red" | "blue" | "yellow";
export const TOKEN_HEX: Record<TokenColor, string> = { red: "#e03030", blue: "#3070e0", yellow: "#e0c030" };
const TOKEN_NAMES: Record<TokenColor, [string, string]> = { red: ["КРАСНЫЙ", "RED"], blue: ["СИНИЙ", "BLUE"], yellow: ["ЖЁЛТЫЙ", "YELLOW"] };
export const TOKEN_RU = new Proxy({} as Record<TokenColor, string>, { get: (_, k: TokenColor) => L(...TOKEN_NAMES[k]) });
const INV_NAMES: Record<InvId, [string, string]> = { fuse: ["Предохранитель", "Fuse"], cog: ["Шестерня", "Cog"], key: ["Ключ операторской", "Operator room key"], tokens: ["Жетоны", "Tokens"], mechkey: ["Механический ключ", "Wind-up key"], cutters: ["Болторез", "Bolt cutters"], teddy: ["Мишка Томми", "Tommy's teddy"], firecracker: ["Хлопушка", "Firecracker"] };
const INV_LABEL = new Proxy({} as Record<InvId, string>, { get: (_, k: InvId) => L(...INV_NAMES[k]) });

export interface Note { title: string; text: string; tape?: boolean; voice?: string }
export interface Hud {
  notesTotal: number;
  battery: number;
  stamina: number;
  flashlight: boolean;
  slots: { id: InvId; label: string; count: number }[];
  tokens: TokenColor[];
  prompt: string;
  message: string;
  gens: number;
  hidden: boolean;
  chase: boolean;
  paused: boolean;
  notes: Note[];
}
/** The only three endings: die, save Tommy, or go down to Tommy. */
export type Ending = "death" | "save" | "tommy";
export interface EndStats { time: number; notes: number; notesTotal: number; gens: number }
export interface GameCallbacks {
  onHud: (h: Hud) => void;
  onNote: (n: Note) => void;
  onArcade: () => void;
  onInventory: () => void;
  onGhost: () => void;
  onEnd: (result: Ending, stats: EndStats) => void;
}

interface Interactable {
  pos: THREE.Vector3;
  label: () => string;
  use: () => void;
  alive: boolean;
  mesh?: THREE.Object3D;
  bob?: boolean;
  spin?: boolean;
}
interface Cabinet { hinge: THREE.Group; itemPos: THREE.Vector3; open: number; opening: boolean; loot?: Interactable }

function liteify(root: THREE.Object3D) {
  // Lambert without emissive maps compiles on every phone GPU; keep a strong self-glow so the bear stays visible.
  root.traverse((o) => {
    const mesh = o as THREE.Mesh;
    const m = mesh.material as THREE.MeshStandardMaterial | undefined;
    if (!mesh.isMesh || !m || !(m as THREE.MeshStandardMaterial).isMeshStandardMaterial) return;
    mesh.material = new THREE.MeshLambertMaterial({ map: m.map, color: m.color, emissive: m.emissive?.getHex() ? m.emissive : m.color.clone().multiplyScalar(0.25), emissiveIntensity: Math.max(0.45, m.emissiveIntensity), transparent: m.transparent, opacity: m.opacity });
    mesh.castShadow = false;
  });
}

const rand = (a: number, b: number) => a + Math.random() * (b - a);
const cx = (c: number) => (c + 0.5) * S;

export class Game {
  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera: THREE.PerspectiveCamera;
  private sfx: Sfx;
  private clock = new THREE.Clock();
  private raf = 0;
  private cb: GameCallbacks;
  private container: HTMLElement;
  readonly isTouch: boolean;

  // player
  private pos = new THREE.Vector3();
  private yaw = 0;
  private pitch = 0;
  private stamina = 100;
  private battery = 100;
  private flashOn = true;
  private flash!: THREE.SpotLight;
  private bobT = 0;
  private hidden: { prev: THREE.Vector3; at: THREE.Vector3 } | null = null;
  private keys = new Set<string>();
  touch = { mx: 0, my: 0, lookX: 0, lookY: 0, sprint: false };

  // world state
  private doorOpen = false;
  private gateOpen = false;
  private gens = 0;
  private doorMesh!: THREE.Mesh;
  private gateMeshes: THREE.Mesh[] = [];
  private interactables: Interactable[] = [];
  private slots: { id: InvId; count: number }[] = [];
  tokens: TokenColor[] = [];
  private tokenOrder: TokenColor[] = [];
  private arcadeSeq: TokenColor[] = [];
  private arcadeSolved = false;
  private arcadePos = new THREE.Vector3();
  private notes: Note[] = [];
  private message = "";
  private messageT = 0;
  private prompt = "";
  private focus: Interactable | null = null;
  modal = false;
  private state: "playing" | "caught" | "descending" | "ended" = "playing";
  private caughtT = 0;
  // struggle / shove / arm-rip
  private escapes = 0;
  private shoveMeter = 0;
  private struggleKick = 0;
  private rip: ArmRip | null = null;
  private frozenT = 0;
  private frozenAge = 0;
  private shoveTo = new THREE.Vector3();
  private graceT = 0;
  private camShake = 0;
  private lastHud = "";
  private hudT = 0;

  // monster
  private bear!: Bear;
  private m = {
    pos: new THREE.Vector3(),
    dir: 0,
    mode: "patrol" as "patrol" | "investigate" | "chase" | "search",
    target: new THREE.Vector3(),
    path: [] as [number, number][],
    pathT: 0,
    lostT: 0,
    searchT: 0,
    phase: 0,
    screechT: 8,
    knowsHide: false,
    idleT: 0,
    wanderT: 15,
  };
  private waypoints: [number, number][] = [];

  // fx
  private signs: { mat: THREE.MeshBasicMaterial; light: THREE.PointLight; base: number; t: number }[] = [];
  private bulbs!: THREE.InstancedMesh;
  private bulbColors: THREE.Color[] = [];
  private bulbT = 0;
  private fogPlanes: THREE.Mesh[] = [];
  private sparks!: THREE.Points;
  private sparkVel: THREE.Vector3[] = [];
  private sparkLife: number[] = [];
  private sparkLight!: THREE.PointLight;
  private sparkEmitters: THREE.Vector3[] = [];
  private sparkT = 2;
  private cubeCam!: THREE.CubeCamera;
  private cubeT = 0;
  private wheel!: THREE.Group;
  private genLamps: Record<string, THREE.MeshBasicMaterial> = {};
  private decoys: THREE.Group[] = [];

  private P: GfxPreset;
  private D: DifficultyPreset;
  private circus!: ReturnType<typeof buildCircus>;
  private fx: ReturnType<typeof createCircusFx> | null = null;
  private floorCells: [number, number][] = [];
  private releaseArmed = false;
  private lights!: ReturnType<typeof createCircusLights>;
  private post: ReturnType<typeof createPostFx> | null = null;
  private gfxLevel: Graphics = "medium";
  private descendT = 0;
  private descendFrom = new THREE.Vector3();
  private lureT = 6;
  private hatchPos = new THREE.Vector3();
  constructor(container: HTMLElement, cb: GameCallbacks, gfx: Graphics = "medium", private skin: SkinId = "classic", difficulty: Difficulty = "normal") {
    this.gfxLevel = gfx;
    this.D = DIFFICULTY[difficulty];
    this.P = GFX[gfx];
    this.container = container;
    this.cb = cb;
    this.isTouch = window.matchMedia("(pointer: coarse)").matches;
    this.renderer = new THREE.WebGLRenderer({ antialias: this.P.aa, powerPreference: "high-performance", stencil: false });
    this.quality = new AdaptiveQuality(this.renderer, Math.min(window.devicePixelRatio, this.P.dpr), Math.min(window.devicePixelRatio, this.P.minDpr));
    this.renderer.setSize(container.clientWidth, container.clientHeight);
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.08;
    this.renderer.shadowMap.enabled = this.P.shadows;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    container.appendChild(this.renderer.domElement);
    this.camera = new THREE.PerspectiveCamera(72, container.clientWidth / container.clientHeight, 0.05, this.P.drawDist);
    this.camera.rotation.order = "YXZ";
    this.scene.add(this.camera);
    this.sfx = new Sfx();

    this.buildWorld();
    if (!this.isTouch && gfx !== "low") this.post = createPostFx(this.renderer, this.scene, this.camera, { samples: gfx === "high" ? 4 : 0, bloom: gfx === "high" ? 0.5 : 0.4, w: container.clientWidth, h: container.clientHeight });
    this.placeItems();
    this.bindInput();
    this.sfx.startMusic();
    this.sfx.startRain();
    this.startT = performance.now();
    if (import.meta.env.DEV) (window as unknown as { __game: Game }).__game = this;
    this.flashMessage(L("Верните свет парку: запустите 3 электрощитка. Берегитесь Аниматроника. Призрак сторожа рядом — поговорите с ним.", "Bring the park's light back: repair 3 fuse boxes. Beware of the Animatronic. The watchman's ghost is nearby — talk to him."), 6);
    if (this.D.practice) this.flashMessage(L("РЕЖИМ ПРАКТИКИ: Аниматроник бродит по парку, не замечает и не ловит вас. Фонарик не садится.", "PRACTICE MODE: the Animatronic roams the park but never notices or catches you. The flashlight never drains."), 7);
    this.loop();
  }

  // ---------- grid helpers ----------
  private cell(x: number, z: number): [number, number] {
    return [Math.floor(x / S), Math.floor(z / S)];
  }
  private solid(c: number, r: number, forMonster = false) {
    if (c < 0 || r < 0 || c >= COLS || r >= ROWS) return true;
    const ch = MAP[r][c] ?? "#";
    if (ch === "D") return !this.doorOpen;
    if (ch === "X") return forMonster || !this.gateOpen;
    return "#%UQMHTA123BEKW".includes(ch);
  }
  private solidAt(x: number, z: number, forMonster = false) {
    const [c, r] = this.cell(x, z);
    return this.solid(c, r, forMonster);
  }
  /** Cells whose real footprint is smaller than the cell: tent ring, decorations, bodies, exhibits.
   *  For walking they are replaced by exact shapes (see `colliders` and the tent ring below). */
  private softCell(c: number, r: number) { return "UQKE".includes(MAP[r]?.[c] ?? "#"); }
  private solidMove(c: number, r: number, forMonster = false) {
    if (c >= 0 && r >= 0 && c < COLS && r < ROWS && this.softCell(c, r)) return false;
    return this.solid(c, r, forMonster);
  }
  private colliders: Collider[] = [];
  /** Exact circle-vs-shape tests: no more invisible walls around props and outside the big top. */
  private shapeBlocked(x: number, z: number, rad: number) {
    // the big top: solid ring between the barrier and the canvas wall, with four open doorways
    const TX = BIG_TOP.c * S, TZ = BIG_TOP.r * S, dx = x - TX, dz = z - TZ, d = Math.hypot(dx, dz);
    if (d + rad > 16.75 && d - rad < 19.25) {
      let door = false;
      for (let k = 0; k < 4 && !door; k++) {
        const ax = Math.sin(k * Math.PI / 2), az = Math.cos(k * Math.PI / 2);
        const f = dx * ax + dz * az, lat = dx * az - dz * ax;
        if (f > 0 && Math.abs(lat) + rad < 2.95) door = true;
      }
      if (!door) return true;
    }
    for (const c of this.colliders) {
      const ex = x - c.x, ez = z - c.z;
      if (c.r !== undefined) { if (ex * ex + ez * ez < (c.r + rad) * (c.r + rad)) return true; continue; }
      if (Math.abs(ex) > 6 || Math.abs(ez) > 6) continue;
      const cs = Math.cos(c.ry), sn = Math.sin(c.ry);
      const lx = ex * cs - ez * sn - c.ox, lz = ex * sn + ez * cs - c.oz;
      const qx = Math.max(-c.hx, Math.min(c.hx, lx)), qz = Math.max(-c.hz, Math.min(c.hz, lz));
      if ((lx - qx) ** 2 + (lz - qz) ** 2 < rad * rad) return true;
    }
    return false;
  }
  private blocked(x: number, z: number, rad: number, forMonster = false) {
    const sm = (px: number, pz: number) => { const [c, r] = this.cell(px, pz); return this.solidMove(c, r, forMonster); };
    return sm(x - rad, z - rad) || sm(x + rad, z - rad) || sm(x - rad, z + rad) || sm(x + rad, z + rad) || this.shapeBlocked(x, z, rad);
  }
  private los(ax: number, az: number, bx: number, bz: number) {
    const d = Math.hypot(bx - ax, bz - az);
    const n = Math.ceil(d / 0.3);
    for (let i = 1; i < n; i++) {
      const t = i / n;
      const ch = MAP[Math.floor((az + (bz - az) * t) / S)]?.[Math.floor((ax + (bx - ax) * t) / S)];
      if (ch === undefined || ch === "#" || ch === "%" || ch === "U" || ch === "M" || ch === "B" || (ch === "D" && !this.doorOpen)) return false;
    }
    return true;
  }
  private bfs(from: [number, number], to: [number, number]) {
    const key = (c: number, r: number) => r * COLS + c;
    const prev = new Map<number, number>();
    const q: [number, number][] = [from];
    prev.set(key(...from), -1);
    while (q.length) {
      const [c, r] = q.shift()!;
      if (c === to[0] && r === to[1]) break;
      for (const [dc, dr] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const nc = c + dc, nr = r + dr;
        const k = key(nc, nr);
        if (prev.has(k) || (this.solid(nc, nr, true) && !(nc === to[0] && nr === to[1]))) continue;
        prev.set(k, key(c, r));
        q.push([nc, nr]);
      }
    }
    const path: [number, number][] = [];
    let k = key(...to);
    if (!prev.has(k)) return path;
    while (k !== -1) {
      path.unshift([k % COLS, Math.floor(k / COLS)]);
      k = prev.get(k)!;
    }
    return path;
  }

  // ---------- world ----------
  private buildWorld() {
    const sc = this.scene;
    sc.fog = new THREE.FogExp2("#26304a", 0.03);
    sc.background = new THREE.Color("#0a0f1a");

    this.sky = createNightSky(220);
    this.sky.uniforms.uAurora.value = 1;
    sc.add(this.sky.mesh);
    this.rain = createSnow(this.P.rain);
    sc.add(this.rain.mesh);
    this.lightning.thunder = (d, v) => this.sfx.thunder(d, v);

    this.hemi = new THREE.HemisphereLight("#8aa0d0", "#7a86a4", 0.62);
    sc.add(this.hemi);
    // soft image-based light: gold, iron and wet ice finally reflect something
    try { const pm = new THREE.PMREMGenerator(this.renderer); sc.environment = pm.fromScene(new RoomEnvironment(), 0.04).texture; sc.environmentIntensity = 0.12; pm.dispose(); } catch { /* optional */ }
    const moonL = new THREE.DirectionalLight("#7f9fb5", 0.5);
    moonL.position.copy(this.sky.moonDir).multiplyScalar(60);
    sc.add(moonL);

    // floor
    const floorTex = groundTexture(), roughTex = groundRoughnessTexture();
    roughTex.wrapS = roughTex.wrapT = THREE.RepeatWrapping;
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(COLS * S + 200, ROWS * S + 200), new THREE.MeshStandardMaterial({ map: floorTex, roughness: 1, roughnessMap: roughTex, metalness: 0 }));
    floorTex.repeat.set((COLS * S + 200) / 7, (ROWS * S + 200) / 7); roughTex.repeat.copy(floorTex.repeat);
    floor.rotation.x = -Math.PI / 2;
    floor.position.set((COLS * S) / 2, 0, (ROWS * S) / 2);
    floor.receiveShadow = true;
    sc.add(floor);

    // walls (instanced per material)
    const brick = new THREE.MeshStandardMaterial({ map: tentWallTexture(), roughness: 0.9 });
    const stripe = new THREE.MeshStandardMaterial({ map: tentWallTexture("#1f4d9a", "#f0c84a"), roughness: 0.9 });
    const lintelMat = new THREE.MeshStandardMaterial({ map: brickTexture(), roughness: 0.95 });
    void stripeTexture;
    this.cubeCam = new THREE.CubeCamera(0.1, 60, new THREE.WebGLCubeRenderTarget(this.P.cube));
    this.cubeCam.position.set(cx(MAZE_CENTER.c), 1.7, cx(MAZE_CENTER.r));
    sc.add(this.cubeCam);
    const mirror = new THREE.MeshStandardMaterial({ color: "#b8c4c8", metalness: 1, roughness: 0.04, envMap: this.cubeCam.renderTarget.texture, envMapIntensity: 1.6 });
    const groups: Record<string, [number, number][]> = { brick: [], stripe: [], mirror: [], plank: [] };
    const special: Record<string, [number, number][]> = {};
    for (let r = 0; r < ROWS; r++)
      for (let c = 0; c < COLS; c++) {
        const ch = MAP[r][c] ?? "#";
        if (ch === "#") groups.brick.push([c, r]);
        else if (ch === "%") groups.stripe.push([c, r]);
        else if (ch === "M") groups.mirror.push([c, r]);
        else if (ch === "B") groups.plank.push([c, r]);
        else (special[ch] ??= []).push([c, r]);
      }
    const box = new THREE.BoxGeometry(S, WALL_H, S);
    const dummy = new THREE.Object3D();
    const plank = new THREE.MeshStandardMaterial({ map: tentWallTexture("#5a1a6a", "#e8c84a"), roughness: 0.9 });
    for (const [name, mat] of [["brick", brick], ["stripe", stripe], ["mirror", mirror], ["plank", plank]] as const) {
      const list = groups[name];
      const im = new THREE.InstancedMesh(box, mat, list.length);
      list.forEach(([c, r], i) => {
        dummy.position.set(cx(c), WALL_H / 2, cx(r));
        dummy.updateMatrix();
        im.setMatrixAt(i, dummy.matrix);
      });
      im.castShadow = name !== "mirror";
      im.receiveShadow = true;
      sc.add(im);
    }
    // rusty pipes along tops of walls for silhouette
    const rust = new THREE.MeshStandardMaterial({ map: rustTexture(), metalness: 0.7, roughness: 0.6 });

    // player start
    const [pc, pr] = special["P"][0];
    this.pos.set(cx(pc), 1.6, cx(pr));
    this.yaw = 0;

    // door
    const [dc, dr] = special["D"][0];
    this.doorMesh = new THREE.Mesh(new THREE.BoxGeometry(0.2, 3, S * 0.9), rust);
    this.doorMesh.position.set(cx(dc), 1.5, cx(dr));
    this.doorMesh.castShadow = true;
    sc.add(this.doorMesh);
    const lintel = new THREE.Mesh(new THREE.BoxGeometry(S, WALL_H - 3, S), lintelMat);
    lintel.position.set(cx(dc), 3 + (WALL_H - 3) / 2, cx(dr));
    sc.add(lintel);
    this.interactables.push({
      pos: new THREE.Vector3(cx(dc), 1.4, cx(dr)),
      alive: true,
      label: () => (this.has("key") ? L("Открыть операторскую (ключ)", "Open operator room (key)") : L("Операторская — заперто", "Operator room — locked")),
      use: () => {
        if (!this.has("key")) return this.flashMessage(L("Нужен ключ от операторской.", "You need the operator room key."));
        this.take("key");
        this.doorOpen = true;
        this.doorMesh.rotation.y = Math.PI / 2;
        this.doorMesh.position.z -= S * 0.45;
        this.sfx.door();
        this.noise(this.doorMesh.position, 12);
        this.flashMessage(L("Дверь со скрипом открылась.", "The door creaks open."));
        const it = this.interactables.find((i) => i.pos.equals(new THREE.Vector3(cx(dc), 1.4, cx(dr))));
        if (it) it.alive = false;
      },
    });

    // gate
    for (const [gc, gr] of special["X"]) {
      const bars = new THREE.Group();
      for (let i = 0; i < 7; i++) {
        const b = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 3.6, 6), rust);
        b.position.set(-S / 2 + 0.2 + i * (S / 7), 1.8, 0);
        bars.add(b);
      }
      const frame = new THREE.Mesh(new THREE.BoxGeometry(S, 0.15, 0.15), rust);
      frame.position.y = 3.2;
      bars.add(frame);
      const m = new THREE.Mesh(new THREE.BoxGeometry(S, 0.15, 0.15), rust);
      m.position.y = 0.4;
      bars.add(m);
      bars.position.set(cx(gc), 0, gr * S + 0.2);
      sc.add(bars);
      this.gateMeshes.push(bars as unknown as THREE.Mesh);
    }

    // lockers / tables / arcade / generators
    for (const ch of ["H", "T"]) for (const [c, r] of special[ch] ?? []) {
      const g = ch === "H" ? buildLocker() : buildTable();
      g.position.set(cx(c), 0, cx(r));
      // face toward an open neighbour
      const open = [[0, 1, 0], [0, -1, Math.PI], [1, 0, Math.PI / 2], [-1, 0, -Math.PI / 2]].find(([dc2, dr2]) => !this.solid(c + dc2, r + dr2));
      if (open) g.rotation.y = open[2];
      sc.add(g);
      const at = new THREE.Vector3(cx(c), ch === "H" ? 1.5 : 0.55, cx(r));
      this.interactables.push({
        pos: new THREE.Vector3(cx(c), 1.0, cx(r)),
        alive: true,
        label: () => (ch === "H" ? L("Спрятаться в шкафчике", "Hide in locker") : L("Спрятаться под столом", "Hide under table")),
        use: () => this.hide(at),
      });
    }
    const [ac, ar] = special["A"][0];
    const arc = buildArcade();
    arc.group.position.set(cx(ac), 0, cx(ar));
    sc.add(arc.group);
    this.arcadePos.set(cx(ac), 1.2, cx(ar));
    this.interactables.push({
      pos: this.arcadePos.clone(),
      alive: true,
      label: () => (this.arcadeSolved ? L("Автомат пуст", "Machine is empty") : L("Игровой автомат «Token Trial»", "\"Token Trial\" arcade machine")),
      use: () => {
        if (this.arcadeSolved) return this.flashMessage(L("Автомат уже выдал всё, что мог.", "The machine has nothing left to give."));
        if (this.tokens.length < 3) return this.flashMessage(L(`Нужно 3 жетона. У вас: ${this.tokens.length}.`, `Need 3 tokens. You have: ${this.tokens.length}.`));
        this.arcadeSeq = [];
        this.openModal();
        this.cb.onArcade();
      },
    });
    const neonL = new THREE.PointLight("#50ff90", 4, 6, 2);
    neonL.position.set(cx(ac), 1.8, cx(ar) + 1);
    sc.add(neonL);

    const needs: Record<string, InvId> = { "1": "fuse", "2": "cog", "3": "mechkey" };
    for (const id of ["1", "2", "3"]) {
      const [gc, gr] = special[id][0];
      const gen = buildGenerator();
      gen.group.position.set(cx(gc), 0, cx(gr));
      const open = [[0, 1, 0], [0, -1, Math.PI], [1, 0, Math.PI / 2], [-1, 0, -Math.PI / 2]].find(([a, b]) => !this.solid(gc + a, gr + b));
      if (open) gen.group.rotation.y = open[2];
      sc.add(gen.group);
      this.genLamps[id] = gen.lampMat;
      this.sparkEmitters.push(new THREE.Vector3(cx(gc), 1.6, cx(gr)));
      const it: Interactable = {
        pos: new THREE.Vector3(cx(gc), 1.2, cx(gr)),
        alive: true,
        label: () => L(`Электрощиток №${id} — нужен: ${INV_LABEL[needs[id]].toLowerCase()}`, `Fuse box #${id} — needs: ${INV_LABEL[needs[id]].toLowerCase()}`),
        use: () => {
          if (!this.has(needs[id])) return this.flashMessage(L(`Не хватает: ${INV_LABEL[needs[id]].toLowerCase()}.`, `Missing: ${INV_LABEL[needs[id]].toLowerCase()}.`));
          this.take(needs[id]);
          it.alive = false;
          this.gens++;
          gen.lampMat.color.set("#30ff60");
          this.sparkEmitters = this.sparkEmitters.filter((e) => !e.equals(new THREE.Vector3(cx(gc), 1.6, cx(gr))));
          this.sfx.generator();
          this.noise(it.pos, 30);
          this.lights.setZone(Number(id) as 1 | 2 | 3, true);
          if (this.gens >= 3) this.powerAll();
          else this.flashMessage(L(`Щиток №${id} запущен — часть парка залило светом. Осталось: ${3 - this.gens}. Гул разнёсся по парку…`, `Fuse box #${id} is running — part of the park floods with light. Left: ${3 - this.gens}. The hum echoes through the park…`));
        },
      };
      this.interactables.push(it);
    }
    this.sparkEmitters.push(new THREE.Vector3(BIG_TOP.c * S, 6.5, BIG_TOP.r * S - 4));

    // neon signs
    const addSign = (text: string, color: string, x: number, z: number, rotY: number, w = 5) => {
      const mat = new THREE.MeshBasicMaterial({ map: signTexture(text, color), toneMapped: false, fog: false });
      const sign = new THREE.Mesh(new THREE.PlaneGeometry(w, w / 4), mat);
      sign.position.set(x, WALL_H - 0.6, z);
      sign.rotation.y = rotY;
      sc.add(sign);
      const light = new THREE.PointLight(color, 10, 11, 2);
      light.position.set(x + Math.sin(rotY) * 1.2, WALL_H - 1, z + Math.cos(rotY) * 1.2);
      sc.add(light);
      this.signs.push({ mat, light, base: 10, t: Math.random() * 5 });
    };
    for (const d of SIGNS) addSign(d.text, d.color, d.x, d.z, d.ry, d.w);
    this.circus = buildCircus(sc, { lite: this.isTouch, shadows: this.P.shadows });
    this.colliders = [...this.circus.colliders];
    // set dressing + power-zone lighting
    this.lights = createCircusLights(sc, { lite: this.isTouch, level: this.gfxLevel });
    this.colliders.push(...this.lights.colliders);
    this.buildHatch();

    this.buildInteriors(special);

    // garlands
    const bulbPos: THREE.Vector3[] = [];
    const catenary = (a: THREE.Vector3, b: THREE.Vector3, n: number) => {
      for (let i = 0; i <= n; i++) {
        const t = i / n;
        const p = a.clone().lerp(b, t);
        p.y -= Math.sin(t * Math.PI) * 0.8;
        bulbPos.push(p);
      }
    };
    for (const [c1, r1, c2, r2, y] of GARLANDS) catenary(new THREE.Vector3(c1 * S, y, r1 * S), new THREE.Vector3(c2 * S, y, r2 * S), Math.max(8, Math.round(Math.hypot(c2 - c1, r2 - r1) * 1.6)));
    this.fx = createCircusFx(sc, bulbPos, { lite: this.isTouch });
    this.bulbs = new THREE.InstancedMesh(new THREE.SphereGeometry(0.07, 8, 6), new THREE.MeshBasicMaterial({ toneMapped: false }), bulbPos.length);
    const palette = ["#ffcf6b", "#ff4a4a", "#5ad8ff", "#7dff6a", "#ff7ad9"];
    bulbPos.forEach((p, i) => {
      dummy.position.copy(p);
      dummy.updateMatrix();
      this.bulbs.setMatrixAt(i, dummy.matrix);
      const c = new THREE.Color(palette[i % palette.length]).multiplyScalar(2);
      this.bulbColors.push(c);
      this.bulbs.setColorAt(i, c);
    });
    sc.add(this.bulbs);
    const wire = new THREE.LineBasicMaterial({ color: "#111" });
    sc.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(bulbPos), wire));

    // ground fog
    const fogTex = fogTexture();
    for (let i = 0; i < (this.P.fogPlanes ? 8 : 0); i++) {
      const fp = new THREE.Mesh(new THREE.PlaneGeometry(30, 30), new THREE.MeshBasicMaterial({ map: fogTex, transparent: true, opacity: 0.5, depthWrite: false, color: "#8aa0a8" }));
      fp.rotation.x = -Math.PI / 2;
      fp.position.set(rand(10, COLS * S - 10), rand(0.2, 0.7), rand(8, ROWS * S - 8));
      sc.add(fp);
      this.fogPlanes.push(fp);
    }

    // sparks
    const N = 120;
    const sg = new THREE.BufferGeometry();
    sg.setAttribute("position", new THREE.BufferAttribute(new Float32Array(N * 3).fill(-999), 3));
    this.sparks = new THREE.Points(sg, new THREE.PointsMaterial({ color: "#ffd27a", size: 0.07, toneMapped: false, transparent: true, blending: THREE.AdditiveBlending }));
    for (let i = 0; i < N; i++) {
      this.sparkVel.push(new THREE.Vector3());
      this.sparkLife.push(0);
    }
    sc.add(this.sparks);
    this.sparkLight = new THREE.PointLight("#ffc46a", 0, 8, 2);
    sc.add(this.sparkLight);

    // broken ferris wheel beyond the walls
    const wm = new THREE.MeshBasicMaterial({ color: "#0b0e10", fog: false });
    this.wheel = new THREE.Group();
    const ring = new THREE.Mesh(new THREE.TorusGeometry(18, 0.35, 6, 48), wm);
    this.wheel.add(ring);
    this.wheel.add(new THREE.Mesh(new THREE.TorusGeometry(16.8, 0.2, 6, 48), wm));
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * Math.PI * 2;
      const sp = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, 36, 4), wm);
      sp.rotation.z = a;
      this.wheel.add(sp);
      if (i !== 5 && i !== 11) {
        const gon = new THREE.Mesh(new THREE.BoxGeometry(1.8, 1.6, 1.8), wm);
        gon.position.set(Math.cos(a) * 18, Math.sin(a) * 18 - 1.2, 0);
        this.wheel.add(gon);
      }
    }
    const wheelBase = new THREE.Group();
    wheelBase.position.set(48, 22, -45);
    wheelBase.add(this.wheel);
    for (const s of [-1, 1]) {
      const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.7, 26, 5), wm);
      leg.position.set(s * 6, -11, 0);
      leg.rotation.z = s * 0.25;
      wheelBase.add(leg);
    }
    sc.add(wheelBase);
    // a broken roller coaster track silhouette
    const track = new THREE.Group();
    for (let i = 0; i < 24; i++) {
      const h = 6 + Math.sin(i * 0.5) * 5 + 5;
      const p = new THREE.Mesh(new THREE.BoxGeometry(0.3, h, 0.3), wm);
      p.position.set(-30 + i * 6, h / 2, 90);
      track.add(p);
      const beam = new THREE.Mesh(new THREE.BoxGeometry(6.2, 0.3, 0.6), wm);
      beam.position.set(-27 + i * 6, h, 90);
      beam.rotation.z = Math.cos(i * 0.5) * 0.4;
      track.add(beam);
    }
    sc.add(track);

    // flashlight
    this.flash = new THREE.SpotLight("#ffe6b8", 60, 30, 0.45, 0.55, 1.4);
    this.flash.position.set(0.25, -0.2, 0);
    this.flash.castShadow = this.P.shadows;
    this.flash.shadow.mapSize.set(this.P.shadowMap, this.P.shadowMap);
    this.flash.shadow.bias = -0.0005;
    this.camera.add(this.flash);
    this.flash.target.position.set(0, -0.1, -1);
    this.camera.add(this.flash.target);

    // monster
    this.bear = buildBear(this.skin);
    if (this.isTouch) liteify(this.bear.root);
    sc.add(this.bear.root);
    const ghost = buildGhost();
    ghost.root.position.set(cx(GHOST.c), 0, cx(GHOST.r));
    sc.add(ghost.root);
    this.interactables.push({
      pos: new THREE.Vector3(cx(GHOST.c), 1.6, cx(GHOST.r)), alive: true,
      label: () => L("Поговорить со сторожем Митчем", "Talk to Mitch, the watchman"),
      use: () => { this.openModal(); this.cb.onGhost(); },
    });
    // every walkable cell is a possible wander target; spawn far from the player
    for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) if (!this.solid(c, r, true)) this.waypoints.push([c, r]);
    const pc0 = this.cell(this.pos.x, this.pos.z);
    const spawnCell = pickWander(this.waypoints, pc0, 14);
    this.m.pos.copy(this.cellCenter(...spawnCell));
    this.bear.root.position.copy(this.m.pos);
    this.m.target.copy(this.cellCenter(...pickWander(this.waypoints, spawnCell, 8)));

    // mirror maze decoy reflections
    this.bear.root.traverse((o) => { o.frustumCulled = false; });
    for (const [c, r] of this.isTouch ? [] : DECOYS) {
      const d = buildBear(this.skin, { detail: 0 });
      d.eyeLight.removeFromParent(); // unused lights still cost every pixel shader
      d.root.traverse((o) => { o.castShadow = false; });
      d.root.scale.setScalar(0.95);
      d.root.position.set(cx(c), 0, cx(r));
      d.root.traverse((o) => {
        const mm = (o as THREE.Mesh).material as THREE.MeshStandardMaterial | undefined;
        if (mm && "transparent" in mm) {
          const cl = mm.clone();
          cl.transparent = true;
          cl.opacity = 0.35;
          (o as THREE.Mesh).material = cl;
        }
      });
      sc.add(d.root);
      this.decoys.push(d.root);
    }
    // Mobile GPUs fail to compile lit shaders when the scene has many point lights,
    // which made the animatronic render invisible. Keep only the bear's own lights there.
    if (this.isTouch) {
      const keep = new Set<THREE.Object3D>();
      this.bear.root.traverse((o) => keep.add(o));
      const drop: THREE.Object3D[] = [];
      sc.traverse((o) => { if ((o as THREE.PointLight).isPointLight && !keep.has(o)) drop.push(o); });
      for (const o of drop) o.removeFromParent();
      for (const d of this.decoys) d.traverse((o) => { if ((o as THREE.PointLight).isPointLight) o.removeFromParent(); });
    }
    void special;
  }

  private cabinets: Cabinet[] = [];
  private addCabinet(c: number, r: number, dir: number[]): Cabinet {
    const [dc, dr] = dir;
    const cab = buildCabinet();
    cab.group.position.set(cx(c) + dc * (S / 2 - 0.34), 0, cx(r) + dr * (S / 2 - 0.34));
    cab.group.rotation.y = Math.atan2(-dc, -dr);
    this.scene.add(cab.group);
    cab.group.updateMatrixWorld(true);
    const itemPos = cab.group.localToWorld(cab.inside.clone());
    const rec: Cabinet = { hinge: cab.hinge, itemPos, open: 0, opening: false };
    const front = cab.group.localToWorld(new THREE.Vector3(0, 1.0, 0.45));
    const it: Interactable = {
      pos: front, alive: true,
      label: () => L("Открыть сломанный шкафчик", "Open broken cabinet"),
      use: () => {
        it.alive = false;
        rec.opening = true;
        this.sfx.door();
        this.noise(front, 6);
        if (!rec.loot) this.flashMessage(L(["Пусто. Только паутина и ржавчина.", "Внутри лишь старый клоунский нос.", "Пусто… кто-то обыскал его раньше."][Math.floor(Math.random() * 3)], ["Empty. Just cobwebs and rust.", "Only an old clown nose inside.", "Empty… someone searched it before you."][Math.floor(Math.random() * 3)]), 2.5);
      },
    };
    this.interactables.push(it);
    this.cabinets.push(rec);
    return rec;
  }

  /** Roofed buildings, exhibits, corpses, trash and circus props. */
  private buildInteriors(special: Record<string, [number, number][]>) {
    const sc = this.scene;
    const inside: [number, number][] = [];
    for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) {
      const ch = MAP[r][c];
      const roofed = ",KEW".includes(ch) || ("TA123".includes(ch) && [[0, 1], [0, -1], [1, 0], [-1, 0]].some(([dc, dr]) => MAP[r + dr]?.[c + dc] === ","));
      if (roofed) inside.push([c, r]);
    }
    const dummy = new THREE.Object3D();
    const tiles = tileTexture();
    const floorIm = new THREE.InstancedMesh(new THREE.PlaneGeometry(S, S), new THREE.MeshStandardMaterial({ map: tiles, roughness: 0.8 }), inside.length);
    const roofIm = new THREE.InstancedMesh(new THREE.BoxGeometry(S, 0.3, S), new THREE.MeshStandardMaterial({ map: plankTexture(), color: "#6a5a4a", roughness: 1 }), inside.length);
    inside.forEach(([c, r], i) => {
      dummy.position.set(cx(c), 0.012, cx(r)); dummy.rotation.set(-Math.PI / 2, 0, 0); dummy.updateMatrix(); floorIm.setMatrixAt(i, dummy.matrix);
      dummy.position.set(cx(c), WALL_H + 0.15, cx(r)); dummy.rotation.set(0, 0, 0); dummy.updateMatrix(); roofIm.setMatrixAt(i, dummy.matrix);
    });
    floorIm.receiveShadow = true;
    sc.add(floorIm, roofIm);
    // bare hanging bulbs (emissive, no real lights — cheap on phones)
    const bulbMat = new THREE.MeshBasicMaterial({ color: "#ffd890", toneMapped: false });
    const wireMat = new THREE.LineBasicMaterial({ color: "#111" });
    inside.filter((_, i) => i % 6 === 0).forEach(([c, r]) => {
      const b = new THREE.Mesh(new THREE.SphereGeometry(0.09, 8, 6), bulbMat);
      b.position.set(cx(c), WALL_H - 0.9, cx(r));
      sc.add(b, new THREE.Line(new THREE.BufferGeometry().setFromPoints([b.position, b.position.clone().setY(WALL_H)]), wireMat));
    });
    if (!this.isTouch) for (const [c, r, col] of [[32, 4, "#ffb070"], [33, 16, "#ff6a50"], [6, 5, "#ff8a60"]] as const) {
      const l = new THREE.PointLight(col, 8, 14, 2);
      l.position.set(cx(c), WALL_H - 1, cx(r));
      sc.add(l);
      this.signs.push({ mat: bulbMat, light: l, base: 8, t: Math.random() * 4 });
    }
    // exhibits in glass cases
    (special["E"] ?? []).forEach(([c, r], i) => {
      const e = buildExhibit(i);
      e.position.set(cx(c), 0, cx(r));
      e.rotation.y = r < 3 ? 0 : Math.PI;
      sc.add(e);
      this.colliders.push({ x: cx(c), z: cx(r), ry: 0, hx: 0, hz: 0, ox: 0, oz: 0, r: 1.05 });
    });
    // bodies of the missing staff
    for (const [c, r] of special["K"] ?? []) {
      const k = buildCorpse();
      k.position.set(cx(c), 0, cx(r));
      sc.add(k);
      this.colliders.push({ x: cx(c), z: cx(r), ry: 0, hx: 0, hz: 0, ox: 0, oz: 0, r: 0.95 });
    }
    this.buildBunting();
    this.buildRadio(special);
  }

  /** Strings of circus pennant flags over the walkways (one instanced mesh). */
  private buildBunting() {
    const strands = BUNTING;
    const pts: { p: THREE.Vector3; ry: number }[] = [];
    for (const [c1, r1, c2, r2] of strands) {
      const a = new THREE.Vector3(c1 * S, WALL_H - 0.1, r1 * S), b = new THREE.Vector3(c2 * S, WALL_H - 0.1, r2 * S);
      const n = Math.floor(a.distanceTo(b) / 0.7);
      const ry = Math.atan2(b.x - a.x, b.z - a.z) + Math.PI / 2;
      for (let i = 0; i <= n; i++) { const t = i / n; const p = a.clone().lerp(b, t); p.y -= Math.sin(t * Math.PI) * 0.9; pts.push({ p, ry }); }
    }
    const g = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(-0.25, 0, 0), new THREE.Vector3(0.25, 0, 0), new THREE.Vector3(0, -0.5, 0)]);
    const im = new THREE.InstancedMesh(g, new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }), pts.length);
    const cols = ["#c8202a", "#f0c84a", "#1f4d9a", "#e8e0c8", "#2a8a4a"].map((c) => new THREE.Color(c).multiplyScalar(0.55));
    const d = new THREE.Object3D();
    pts.forEach(({ p, ry }, i) => { d.position.copy(p); d.rotation.set(0, ry, 0); d.updateMatrix(); im.setMatrixAt(i, d.matrix); im.setColorAt(i, cols[i % cols.length]); });
    this.scene.add(im);
  }

  /** Ringmaster's old radio: calls for rescue once enough fuse boxes run. */
  private buildRadio(special: Record<string, [number, number][]>) {
    const cell = special["W"]?.[0];
    if (!cell) return;
    const [c, r] = cell;
    const grp = new THREE.Group();
    const wood = new THREE.MeshStandardMaterial({ map: plankTexture(), color: "#7a4a2a", roughness: 0.9 });
    const desk = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.9, 1.4), wood); desk.position.y = 0.45; grp.add(desk);
    const radio = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.6, 0.6), new THREE.MeshStandardMaterial({ color: "#3a3428", metalness: 0.5, roughness: 0.6 }));
    radio.position.set(0, 1.2, 0); grp.add(radio);
    const dial = new THREE.Mesh(new THREE.PlaneGeometry(0.5, 0.2), new THREE.MeshBasicMaterial({ color: "#ffb040", toneMapped: false }));
    dial.position.set(0, 1.25, -0.31); dial.rotation.y = Math.PI; grp.add(dial);
    const ant = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 1.4), new THREE.MeshStandardMaterial({ color: "#888", metalness: 1 }));
    ant.position.set(0.4, 2.1, 0); ant.rotation.z = 0.3; grp.add(ant);
    grp.position.set(cx(c), 0, cx(r)); grp.rotation.y = Math.PI / 2;
    this.scene.add(grp);
    this.interactables.push({
      pos: new THREE.Vector3(cx(c) - 1.3, 1.2, cx(r)), alive: true,
      label: () => L("Послушать рацию шпрехшталмейстера", "Listen to the ringmaster's radio"),
      use: () => {
        this.sfx.tape();
        const notesOk = this.notes.length >= NOTES_TOTAL, teddy = this.has("teddy");
        const msg = this.gens < 3
          ? L(`Рация хрипит: «…свет… нужен свет во всём парке… запущено ${this.gens} из 3…»`, `The radio rasps: "…light… the whole park needs light… ${this.gens} of 3 running…"`)
          : !notesOk || !teddy
            ? L(`«…Томми не отпускал мишку… записей ${this.notes.length} из ${NOTES_TOTAL}…»`, `"…Tommy never let go of his teddy… records ${this.notes.length} of ${NOTES_TOTAL}…"`)
            : !this.has("cutters")
              ? L("«…в люке цепь… болторез где-то в шкафчиках…»", "\"…there's a chain on the hatch… bolt cutters are in a cabinet somewhere…\"")
              : L("«…всё готово. Отпусти его — или спустись к нему…»", "\"…everything is ready. Set him free — or go down to him…\"");
        this.flashMessage(msg, 5);
      },
    });
  }

  private cellCenter(c: number, r: number) {
    return new THREE.Vector3(cx(c), 0, cx(r));
  }

  private placeItems() {
    // reachable floor cells from start (door closed), shuffled → item spots
    const start = this.cell(this.pos.x, this.pos.z);
    const seen = new Set<number>([start[1] * COLS + start[0]]);
    const q = [start];
    const cells: [number, number][] = [];
    while (q.length) {
      const [c, r] = q.shift()!;
      cells.push([c, r]);
      for (const [dc, dr] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const nc = c + dc, nr = r + dr, k = nr * COLS + nc;
        if (seen.has(k) || this.solid(nc, nr)) continue;
        seen.add(k);
        q.push([nc, nr]);
      }
    }
    const nItems = 1 + 1 + 3 + this.D.batteries + NOTES_TOTAL + 1 + 1 + 3; // fuse, key, tokens, batteries, records, cutters, teddy, firecrackers
    // every item lives inside a broken cabinet standing against a wall
    const inOp = (c: number, r: number) => c >= OP_ROOM.c0 && c <= OP_ROOM.c1 && r >= OP_ROOM.r0 && r <= OP_ROOM.r1;
    const wallDir = (c: number, r: number) => [[0, -1], [0, 1], [-1, 0], [1, 0]].find(([dc, dr]) => "#%B".includes(MAP[r + dr]?.[c + dc] ?? "") && !this.solid(c - dc, r - dr));
    const ok = ([c, r]: [number, number]) => ".,K".includes(MAP[r][c]) && Math.abs(c - start[0]) + Math.abs(r - start[1]) > 3 && !(Math.abs(c - GHOST.c) + Math.abs(r - GHOST.r) < 3) && r < ROWS - 1 && !!wallDir(c, r);
    const cands = cells.filter(ok).filter(([c, r]) => !inOp(c, r));
    const indoor = cands.filter(([c, r]) => MAP[r][c] !== ".");
    const picked = pickSpread(indoor, 10, 3, [start]);
    const rest = pickSpread(cands.filter((x) => !picked.includes(x)), nItems + 4 - picked.length, 3, [start, ...picked]);
    const spots = [...picked, ...rest].sort(() => Math.random() - 0.5);
    const cabs = spots.map(([c, r]) => this.addCabinet(c, r, wallDir(c, r)!));
    let ci = 0;
    const next = () => cabs[ci++] ?? this.addCabinet(...spots[0], wallDir(...spots[0])!);
    // the cog lives in a cabinet inside the locked operator room
    const room: [number, number][] = [];
    for (let r = OP_ROOM.r0; r <= OP_ROOM.r1; r++) for (let c = OP_ROOM.c0; c <= OP_ROOM.c1; c++) if (",.".includes(MAP[r][c]) && wallDir(c, r)) room.push([c, r]);
    const cogCell = room[Math.floor(Math.random() * room.length)];
    const cogCab = this.addCabinet(cogCell[0], cogCell[1], wallDir(...cogCell)!);
    this.tokenOrder = (["red", "blue", "yellow"] as TokenColor[]).sort(() => Math.random() - 0.5);
    const spawn = (kind: ItemKind, cab: Cabinet, label: string, onPick: () => boolean, color?: string) => {
      const mesh = buildItem(kind, color);
      mesh.scale.setScalar(0.85);
      mesh.position.copy(cab.itemPos);
      mesh.visible = false;
      this.scene.add(mesh);
      const it: Interactable = {
        pos: cab.itemPos.clone(),
        mesh,
        alive: false,
        spin: true,
        label: () => label,
        use: () => {
          if (!onPick()) return;
          it.alive = false;
          this.scene.remove(mesh);
          this.sfx.pickup();
        },
      };
      cab.loot = it;
      this.interactables.push(it);
    };
    const inv = (id: InvId) => () => {
      if (!this.give(id)) {
        this.flashMessage(L("Инвентарь полон (6 слотов).", "Inventory full (6 slots)."));
        return false;
      }
      this.flashMessage(L(`Подобрано: ${INV_LABEL[id]}`, `Picked up: ${INV_LABEL[id]}`));
      return true;
    };
    const fc = next();
    spawn("fuse", fc, L("Подобрать предохранитель", "Pick up fuse"), inv("fuse"));
    spawn("cog", cogCab, L("Подобрать шестерню", "Pick up cog"), inv("cog"));
    const k = next();
    spawn("key", k, L("Подобрать ключ от операторской", "Pick up operator room key"), inv("key"));
    for (const col of this.tokenOrder) {
      const s = next();
      spawn("token", s, L(`Подобрать жетон (${TOKEN_RU[col].toLowerCase()})`, `Pick up token (${TOKEN_RU[col].toLowerCase()})`), () => {
        if (!this.give("tokens")) {
          this.flashMessage(L("Инвентарь полон (6 слотов).", "Inventory full (6 slots)."));
          return false;
        }
        this.tokens.push(col);
        this.flashMessage(L(`Жетон: ${TOKEN_RU[col].toLowerCase()} (${this.tokens.length}/3)`, `Token: ${TOKEN_RU[col].toLowerCase()} (${this.tokens.length}/3)`));
        return true;
      }, TOKEN_HEX[col]);
    }
    spawn("cutters", next(), L("Подобрать болторез", "Pick up bolt cutters"), inv("cutters"));
    spawn("teddy", next(), L("Подобрать плюшевого мишку", "Pick up teddy bear"), inv("teddy"));
    for (let i = 0; i < 3; i++) spawn("firecracker", next(), L("Подобрать хлопушку", "Pick up firecracker"), inv("firecracker"));
    for (let i = 0; i < this.D.batteries; i++) {
      const s = next();
      spawn("battery", s, L("Подобрать батарейку", "Pick up battery"), () => {
        if (this.battery > 95) {
          this.flashMessage(L("Фонарик заряжен полностью.", "Flashlight is fully charged."));
          return false;
        }
        this.battery = Math.min(100, this.battery + 45);
        this.flashMessage(L("Батарейка вставлена (+45%)", "Battery inserted (+45%)"));
        return true;
      });
    }
    const notes: [ItemKind, Note][] = [
      ["note", { title: L("Записка техника", "Technician's note"), text: L(`Этот чёртов «Token Trial» опять глючит. Жетоны принимает только строго по порядку:\n\n${this.tokenOrder.map((c) => TOKEN_RU[c]).join(" → ")}\n\nЕсли перепутать — орёт сиреной на весь парк. В лотке выдачи лежит механический ключ от щитка №3.`, `That damn Token Trial is acting up again. Insert tokens in this exact order:\n\n${this.tokenOrder.map((c) => TOKEN_RU[c]).join(" → ")}\n\nGet it wrong and the siren wakes the whole park. The prize tray holds the wind-up key for fuse box #3.`) }],
      ["note", { title: L("Приказ о закрытии, 1987", "Closure order, 1987"), text: L("Парк «Весёлые Горки» закрывается немедленно после инцидента с ростовым аниматроником «Аниматроник Барни». Демонтаж робота отложен: при отключении питания он продолжает двигаться. Всем сотрудникам — не входить на территорию после заката.", "Happy Hills is closed immediately following the incident involving Barney the Animatronic. Dismantling is postponed: the robot continues moving without power. All employees: do not enter after sunset.") }],
      ["tape", { title: L("Кассета: «Смена 14»", "Tape: Shift 14"), tape: true, voice: TAPE.id, text: L(TAPE.text.ru, TAPE.text.en) ?? L("…*шипение*… Он реагирует на свет. Если светишь прямо в глаз — идёт к тебе. И на шум тоже: когда запускаешь щиток, он слышит гул через весь парк. …Прячься в шкафчиках или под столом в операторской, пока не пройдёт мимо. Только не дай ему увидеть, куда ты залез… *щелчок*", "…*static*… He follows light. Shine in his eye and he comes for you. Noise too: a running fuse box can be heard across the park. Hide in lockers or under the operator room table until he passes. Don't let him see you hide… *click*") }],
      ["drawing", { title: L("Рисунок Томми", "Tommy's drawing"), text: L("Детский рисунок цветными карандашами: шатёр, золотая звезда на арене, а под звездой — маленькая комната. В комнате человечек и плюшевый мишка. Подпись кривыми буквами:\n\n«Здесь я прячусь, когда страшно. Люк открывается, только когда горит ВЕСЬ свет».", "A child's crayon drawing: a big top, a golden star in the arena, and a tiny room beneath the star. A little boy and a teddy bear sit inside. In crooked letters:\n\n\"This is where I hide when I'm scared. The hatch only opens when ALL the lights are on.\"") }],
      ["diary", { title: L("Дневник Митча", "Mitch's diary"), text: L("«…Барни — всего лишь костюм. Но Томми внутри не отпускал своего мишку ни на секунду. Если назвать мальчика по имени — в темноте, без света, когда мишка в руках — он вспомнит, кто он, и костюм отпустит.\n\nА ещё под ареной есть люк в его комнату. Цепь на нём я набросил сам, когда понял, что не смогу его вытащить. Болторез лежит где-то в шкафчиках. Если у кого-то хватит смелости — можно спуститься к нему…»", "\"…Barney is only a suit. But Tommy never let go of his teddy for a second. Say the boy's name — in the dark, with no light, the teddy in your hands — and he will remember who he is, and the suit will let go.\n\nThere's also a hatch to his room under the arena. I put the chain on it myself when I knew I couldn't pull him out. The bolt cutters are in some cabinet. If anyone is brave enough — you could go down to him…\"") }],
    ];
    this.notesTotal = notes.length;
    for (const [kind, note] of notes) {
      const s = next();
      spawn(kind, s, kind === "tape" ? L("Прослушать кассету", "Play tape") : kind === "drawing" ? L("Рассмотреть рисунок", "Look at the drawing") : kind === "diary" ? L("Прочитать дневник", "Read the diary") : L("Прочитать записку", "Read note"), () => {
        this.notes.push(note);
        if (note.tape) this.sfx.tape();
        this.openModal();
        this.cb.onNote(note);
        return true;
      });
    }
  }

  // ---------- inventory ----------
  private has(id: InvId) {
    return this.slots.some((s) => s.id === id && s.count > 0);
  }
  private give(id: InvId) {
    const s = this.slots.find((x) => x.id === id);
    if (s) {
      s.count++;
      return true;
    }
    if (this.slots.length >= SLOTS) return false;
    this.slots.push({ id, count: 1 });
    return true;
  }
  private take(id: InvId, n = 1) {
    const s = this.slots.find((x) => x.id === id);
    if (!s) return;
    s.count -= n;
    if (s.count <= 0) this.slots = this.slots.filter((x) => x !== s);
  }

  insertToken(col: TokenColor): "ok" | "wrong" | "solved" {
    this.sfx.click();
    this.arcadeSeq.push(col);
    const i = this.arcadeSeq.length - 1;
    if (this.tokenOrder[i] !== col) {
      this.arcadeSeq = [];
      this.sfx.buzzer();
      this.noise(this.arcadePos, 35);
      this.flashMessage(L("СИРЕНА! Автомат выплюнул жетоны обратно. Он услышал…", "SIREN! The machine spat the tokens back out. He heard it…"));
      return "wrong";
    }
    if (this.arcadeSeq.length === 3) {
      this.arcadeSolved = true;
      this.take("tokens", 3);
      this.tokens = [];
      this.give("mechkey") || this.flashMessage(L("Инвентарь полон — но ключ остался в лотке.", "Inventory full — the key stays in the tray."));
      this.sfx.jingle();
      this.noise(this.arcadePos, 20);
      this.flashMessage(L("Дзынь! Автомат выдал механический ключ.", "Ding! The machine dispensed a wind-up key."));
      return "solved";
    }
    return "ok";
  }

  /** All three fuse boxes run: the big top blazes and the arena hatch wakes up. The gate stays welded shut. */
  private powerAll() {
    this.lights.setFull(true);
    this.flashMessage(L("Весь свет загорелся! Под ареной что-то щёлкнуло… Люк под золотой звездой ожил.", "Every light is on! Something clicked under the arena… The hatch beneath the golden star has woken up."), 7);
    this.sfx.door();
    this.noise(this.pos, 100);
  }

  /** The service hatch under the golden star: the way down to Tommy's room. */
  private buildHatch() {
    this.hatchPos.set(BIG_TOP.c * S, 1.0, BIG_TOP.r * S);
    this.interactables.push({
      pos: this.hatchPos.clone(), alive: true,
      label: () => !hatchPowered(this.gens)
        ? L(`Люк под звездой — нет питания (щитки ${this.gens}/3)`, `Hatch under the star — no power (fuse boxes ${this.gens}/3)`)
        : this.has("cutters") ? L("Перекусить цепь и спуститься к Томми", "Cut the chain and go down to Tommy") : L("Люк закован в цепь — нужен болторез", "The hatch is chained — you need bolt cutters"),
      use: () => {
        if (!hatchPowered(this.gens)) return this.flashMessage(L("Механизм люка мёртв. Запустите все три щитка — пусть загорится весь свет.", "The hatch mechanism is dead. Run all three fuse boxes — let every light burn."), 4);
        if (!this.has("cutters")) return this.flashMessage(L("Толстая цепь с замком. Голыми руками её не порвать — где-то в парке должен быть болторез.", "A thick chain and padlock. Not with bare hands — there must be bolt cutters somewhere in the park."), 4);
        this.take("cutters");
        this.lights.hatch.cutChain(); this.lights.hatch.open();
        this.sfx.door(); this.sfx.spark(1); this.noise(this.pos, 100);
        this.state = "descending"; this.descendT = 0; this.descendFrom.copy(this.pos);
        this.keys.clear(); this.hidden = null; this.flash.intensity = 0;
        this.sfx.setHeart(0);
        this.flashMessage(L("Цепь лопнула. Из шахты тянет тёплым светом… и детской колыбельной.", "The chain snaps. Warm light drifts up the shaft… and a child's lullaby."), 5);
      },
    });
  }

  private updateDescend(dt: number) {
    this.descendT += dt;
    const k = Math.min(1, this.descendT / 3.4), e = k * k * (3 - 2 * k);
    const tx = BIG_TOP.c * S, tz = BIG_TOP.r * S;
    this.camera.position.set(THREE.MathUtils.lerp(this.descendFrom.x, tx, e * 0.85), 1.6 - e * 1.1, THREE.MathUtils.lerp(this.descendFrom.z, tz, e * 0.85));
    this.camera.lookAt(tx, 0.2 - e * 2, tz);
    this.flash.intensity = 0;
    if (this.descendT > 1.9) this.renderer.domElement.style.opacity = String(Math.max(0, 1 - (this.descendT - 1.9) / 1.4));
    if (this.descendT > 3.5) this.end("tommy");
  }

  /** Throw a firecracker far ahead: Barney runs to the bang. */
  useItem(id: InvId) {
    if (this.state !== "playing" || this.hidden) return;
    if (id === "firecracker") {
      if (!this.has("firecracker")) return this.flashMessage(L("Хлопушек нет.", "No firecrackers."));
      this.take("firecracker");
      const fwd = new THREE.Vector3(); this.camera.getWorldDirection(fwd);
      let tx = this.pos.x, tz = this.pos.z;
      for (let d = 1; d <= 16; d++) {
        const nx = this.pos.x + fwd.x * d, nz = this.pos.z + fwd.z * d;
        if (this.blocked(nx, nz, 0.2)) break;
        tx = nx; tz = nz;
      }
      const at = new THREE.Vector3(tx, 0.4, tz);
      this.burstSparks(at, 40);
      this.sfx.buzzer();
      const m = this.m;
      if (!this.D.practice && m.mode !== "chase" || (m.mode === "chase" && m.pos.distanceTo(new THREE.Vector3(this.pos.x, 0, this.pos.z)) > 9 && !this.los(m.pos.x, m.pos.z, this.pos.x, this.pos.z))) {
        m.mode = "investigate"; m.target.set(tx, 0, tz); m.pathT = 0; m.path = [];
      }
      this.flashMessage(L("БАХ! Хлопушка разорвалась вдали — Барни бросился на звук.", "BANG! The firecracker pops in the distance — Barney runs to the sound."), 3);
      return;
    }
  }

  // ---------- input ----------
  private onKeyDown = (e: KeyboardEvent) => {
    if (e.code === "Tab") {
      e.preventDefault();
      this.cb.onInventory();
      return;
    }
    if (this.state === "caught") {
      if (e.code === "KeyE" && !e.repeat) this.interact();
      return;
    }
    if (this.modal || this.state !== "playing") return;
    this.keys.add(e.code);
    if (e.code === "KeyE") this.interact();
    if (e.code === "KeyF") this.toggleFlash();
    if (e.code === "KeyQ" && !e.repeat) this.useItem("firecracker");
  };
  private onKeyUp = (e: KeyboardEvent) => this.keys.delete(e.code);
  private onMouseMove = (e: MouseEvent) => {
    if (document.pointerLockElement !== this.renderer.domElement) return;
    this.look(e.movementX, e.movementY, 0.0022);
  };
  private onMouseDown = () => {
    if (this.state === "caught" && !this.isTouch) { this.interact(); return; }
    if (this.isTouch || this.modal || this.state !== "playing") return;
    if (document.pointerLockElement !== this.renderer.domElement) this.lock();
    else this.interact();
  };
  private onResize = () => {
    const w = this.container.clientWidth, h = this.container.clientHeight;
    this.renderer.setSize(w, h);
    this.post?.setSize(w, h);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  };
  private bindInput() {
    window.addEventListener("keydown", this.onKeyDown);
    window.addEventListener("keyup", this.onKeyUp);
    window.addEventListener("mousemove", this.onMouseMove);
    window.addEventListener("resize", this.onResize);
    this.renderer.domElement.addEventListener("mousedown", this.onMouseDown);
  }
  lock() {
    if (this.isTouch) return;
    const p = this.renderer.domElement.requestPointerLock() as unknown as Promise<void> | undefined;
    p?.catch?.(() => {});
  }
  look(dx: number, dy: number, sens = 0.005) {
    this.yaw -= dx * sens;
    this.pitch = Math.max(-1.3, Math.min(1.3, this.pitch - dy * sens));
  }
  toggleFlash() {
    if (this.battery <= 0) return this.flashMessage(L("Батарейка села.", "Battery is dead."));
    this.flashOn = !this.flashOn;
    this.sfx.click();
  }
  /** Mash the interact button while Barney holds you: enough presses shove him off. */
  private struggle() {
    if (this.rip) return; // after three escapes the button simply does nothing
    this.shoveMeter += 0.2;
    this.struggleKick = 1;
    this.sfx.click();
  }
  interact() {
    if (this.state === "caught") return this.struggle();
    if (this.state !== "playing" || this.modal) return;
    const dist = this.m.pos.distanceTo(new THREE.Vector3(this.pos.x, 0, this.pos.z));
    if (canReleaseBear(this.releaseArmed, this.flashOn, dist, this.los(this.pos.x, this.pos.z, this.m.pos.x, this.m.pos.z))) return this.end("save");
    if (this.hidden) return this.unhide();
    this.focus?.use();
  }
  openModal() {
    this.modal = true;
    this.keys.clear();
    this.touch.mx = this.touch.my = this.touch.lookX = this.touch.lookY = 0;
    this.touch.sprint = false;
    if (document.pointerLockElement) document.exitPointerLock();
  }
  closeModal() {
    this.modal = false;
    this.lock();
  }
  completeStoryChoice(id: string) {
    const choice = CHOICES.find((c) => c.id === id);
    if (!choice || !availableStoryChoice(choice.when, this.notes.length, this.gens, this.has("teddy"))) return;
    if (choice.action === "release") {
      this.releaseArmed = true; this.lureT = 4;
      this.flashMessage(L("Выключи фонарь (F). Дождись, пока Барни подойдёт, и назови его имя: Томми.", "Turn off your light (F). Wait for Barney to come close and say his name: Tommy."), 8);
    }
  }

  private hide(at: THREE.Vector3) {
    const dist = this.m.pos.distanceTo(new THREE.Vector3(this.pos.x, 0, this.pos.z));
    this.m.knowsHide = this.m.mode === "chase" && dist < 9 && this.los(this.m.pos.x, this.m.pos.z, this.pos.x, this.pos.z);
    this.hidden = { prev: this.pos.clone(), at };
    this.sfx.door();
    this.flashMessage((this.isTouch ? L("Вы затаились. Нажмите кнопку руки, чтобы выйти.", "You are hiding. Tap the hand to get out.") : L("Вы затаились. Нажмите E, чтобы выйти.", "You are hiding. Press E to get out.")), 3);
  }
  private unhide() {
    if (!this.hidden) return;
    this.pos.copy(this.hidden.prev);
    this.hidden = null;
    this.sfx.door();
  }

  private noise(p: THREE.Vector3, radius: number) {
    if (this.D.practice || this.m.mode === "chase") return;
    if (this.m.pos.distanceTo(new THREE.Vector3(p.x, 0, p.z)) > radius) return;
    this.m.mode = "investigate";
    this.m.target.set(p.x, 0, p.z);
    this.m.pathT = 0;
    this.sfx.screech(0.6);
  }

  private flashMessage(t: string, dur = 3.5) {
    this.message = t;
    this.messageT = dur;
  }

  // ---------- update ----------
  private loop = () => {
    this.raf = requestAnimationFrame(this.loop);
    const dt = Math.min(this.clock.getDelta(), 0.05);
    if (!(dt > 0)) { this.renderer.render(this.scene, this.camera); return; }
    const paused = this.modal || (!this.isTouch && document.pointerLockElement !== this.renderer.domElement && this.state === "playing");
    if (!paused) this.update(dt);
    this.updateFx(dt);
    this.quality.tick(dt);
    const fl = this.lightning.update(dt);
    const t = this.clock.elapsedTime;
    this.sky.uniforms.uTime.value = t;
    this.sky.uniforms.uFlash.value = fl;
    this.sky.mesh.position.copy(this.camera.position);
    this.rain.uniforms.uTime.value = t;
    this.rain.uniforms.uFlash.value = fl * 0.4;
    this.rain.uniforms.uCenter.value.copy(this.camera.position);
    this.hemi.intensity = 0.58 + fl * 2.2;
    if (this.post) this.post.render(t); else this.renderer.render(this.scene, this.camera);
    if (!this.container.dataset.sceneReady) this.container.dataset.sceneReady = "1";
    this.hudT -= dt;
    if (this.hudT <= 0) {
      this.hudT = 0.1;
      this.emitHud(paused);
    }
  };

  private update(dt: number) {
    if (this.state === "caught") return this.updateCaught(dt);
    if (this.state === "descending") return this.updateDescend(dt);
    if (this.state !== "playing") return;

    // look via touch
    if (this.touch.lookX || this.touch.lookY) {
      this.look(this.touch.lookX, this.touch.lookY, 0.006);
      this.touch.lookX = this.touch.lookY = 0;
    }

    let moving = false;
    if (!this.hidden) {
      const k = this.keys;
      let mx = (k.has("KeyD") || k.has("ArrowRight") ? 1 : 0) - (k.has("KeyA") || k.has("ArrowLeft") ? 1 : 0) + this.touch.mx;
      let my = (k.has("KeyW") || k.has("ArrowUp") ? 1 : 0) - (k.has("KeyS") || k.has("ArrowDown") ? 1 : 0) + this.touch.my;
      const len = Math.hypot(mx, my);
      if (len > 1) { mx /= len; my /= len; }
      moving = len > 0.1;
      const wantRun = (k.has("ShiftLeft") || k.has("ShiftRight") || this.touch.sprint) && moving && my > 0;
      const running = wantRun && this.stamina > 2;
      this.stamina = Math.max(0, Math.min(100, this.stamina + (running ? -22 : 14) * dt));
      const speed = running ? 4.8 : 2.7;
      const fx = -Math.sin(this.yaw), fz = -Math.cos(this.yaw);
      const rx = Math.cos(this.yaw), rz = -Math.sin(this.yaw);
      const vx = (fx * my + rx * mx) * speed * dt;
      const vz = (fz * my + rz * mx) * speed * dt;
      if (!this.blocked(this.pos.x + vx, this.pos.z, 0.32)) this.pos.x += vx;
      if (!this.blocked(this.pos.x, this.pos.z + vz, 0.32)) this.pos.z += vz;
      if (moving) {
        const prev = this.bobT;
        this.bobT += dt * (running ? 13 : 8.5) * Math.min(1, len);
        if (Math.floor(prev / Math.PI) !== Math.floor(this.bobT / Math.PI)) this.sfx.step(running ? 0.9 : 0.5);
        if (running) this.noise(this.pos, 9);
      }
      this.camera.position.set(this.pos.x, 1.6 + (moving ? Math.sin(this.bobT * 2) * 0.05 : 0), this.pos.z);
    } else {
      this.stamina = Math.min(100, this.stamina + 14 * dt);
      this.camera.position.copy(this.hidden.at);
    }
    this.camera.rotation.set(this.pitch, this.yaw, 0);

    // flashlight
    if (this.flashOn) {
      this.battery = Math.max(0, this.battery - dt * 0.75 * this.D.drain);
      if (this.battery <= 0) {
        this.flashOn = false;
        this.flashMessage(L("Фонарик погас. Ищите батарейки.", "The flashlight died. Find batteries."));
      }
    }
    const flicker = this.battery < 20 ? (Math.random() < 0.08 ? 0.1 : 1) : Math.random() < 0.004 ? 0.3 : 1;
    this.flash.intensity = this.flashOn && !this.hidden ? 60 * flicker * (0.5 + Math.min(1, this.battery / 40) * 0.5) : 0;

    // focus
    this.focus = null;
    this.prompt = "";
    if (!this.hidden) {
      const fwd = new THREE.Vector3();
      this.camera.getWorldDirection(fwd);
      let best = 0.9;
      for (const it of this.interactables) {
        if (!it.alive) continue;
        const to = it.pos.clone().sub(this.camera.position);
        const d = to.length();
        if (d > 2.9) continue;
        const dot = to.normalize().dot(fwd);
        const score = dot + (2.9 - d) * 0.02;
        if (dot > 0.82 && score > best) {
          best = score;
          this.focus = it;
        }
      }
      if (this.focus) this.prompt = this.focus.label();
      if (canReleaseBear(this.releaseArmed, this.flashOn, this.m.pos.distanceTo(new THREE.Vector3(this.pos.x, 0, this.pos.z)), this.los(this.pos.x, this.pos.z, this.m.pos.x, this.m.pos.z))) this.prompt = L("Томми… ты свободен", "Tommy… you are free");
    } else this.prompt = L("Выйти из укрытия", "Leave hiding spot");

    if (this.messageT > 0) this.messageT -= dt;
    this.updateMonster(dt);
  }

  private updateMonster(dt: number) {
    const m = this.m;
    this.graceT = Math.max(0, this.graceT - dt);
    if (this.frozenT > 0) return this.updateFrozen(dt);
    const px = this.hidden ? this.hidden.at.x : this.pos.x;
    const pz = this.hidden ? this.hidden.at.z : this.pos.z;
    const dx = px - m.pos.x, dz = pz - m.pos.z;
    const dist = Math.hypot(dx, dz);
    const losOk = dist < 30 * this.D.sight && this.los(m.pos.x, m.pos.z, px, pz);
    const facing = Math.sin(m.dir) * dx / (dist || 1) + Math.cos(m.dir) * dz / (dist || 1);
    let sees = !this.hidden && losOk && ((dist < 16 * this.D.sight && facing > 0.3) || dist < 4);
    // flashlight beam in its face
    if (!this.hidden && this.flash.intensity > 5 && losOk && dist < 22) {
      const fwd = new THREE.Vector3();
      this.camera.getWorldDirection(fwd);
      const to = new THREE.Vector3(m.pos.x - px, 3 - 1.6, m.pos.z - pz).normalize();
      if (fwd.dot(to) > 0.96) sees = true;
    }
    if (this.hidden && m.knowsHide) {
      sees = true;
    }
    if (this.D.practice) sees = false;
    // Mitch's ritual: Barney is drawn to the voice of the one who knows his name
    if (this.releaseArmed && !this.hidden && m.mode !== "chase") {
      this.lureT -= dt;
      if (this.lureT <= 0) { this.lureT = 7; m.mode = "investigate"; m.target.set(this.pos.x, 0, this.pos.z); m.pathT = 0; m.path = []; }
    }

    if (sees) {
      if (m.mode !== "chase") this.sfx.screech(1);
      m.mode = "chase";
      m.lostT = 5;
      m.target.set(px, 0, pz);
    } else if (m.mode === "chase") {
      m.lostT -= dt;
      if (m.lostT <= 0) {
        m.mode = "search";
        m.searchT = 7;
      }
    }

    let speed = 1.5;
    if (m.mode === "chase") speed = 3.9;
    else if (m.mode === "investigate") speed = 2.4;
    else if (m.mode === "search") speed = 1.2;
    speed *= this.D.speed;
    // wandering: occasionally pick a new random spot even before arriving
    if (m.mode === "patrol") {
      m.wanderT -= dt;
      if (m.wanderT <= 0) {
        m.wanderT = rand(12, 22);
        m.target.copy(this.cellCenter(...pickWander(this.waypoints, this.cell(m.pos.x, m.pos.z), 7)));
        m.path = [];
      }
    }

    // choose goal
    const goal = m.target;
    const mc = this.cell(m.pos.x, m.pos.z);
    const gc = this.cell(goal.x, goal.z);
    let steer: THREE.Vector3;
    if (m.mode === "chase" && sees && dist < 10 && !this.hidden) {
      steer = new THREE.Vector3(dx, 0, dz);
    } else {
      m.pathT -= dt;
      if (m.pathT <= 0 || !m.path.length) {
        m.path = this.bfs(mc, gc);
        m.pathT = 0.5;
      }
      while (m.path.length && m.path[0][0] === mc[0] && m.path[0][1] === mc[1] && m.path.length > 1) m.path.shift();
      const nextCell = m.path[0] ?? gc;
      const tgt = m.path.length > 1 ? this.cellCenter(...nextCell) : goal.clone();
      steer = tgt.sub(m.pos).setY(0);
    }
    const sd = steer.length();
    const arrived = Math.hypot(goal.x - m.pos.x, goal.z - m.pos.z) < 1.0;
    if (arrived && m.mode !== "chase") {
      if (m.mode === "investigate") {
        m.mode = "search";
        m.searchT = 6;
      }
      if (m.mode === "search") {
        m.searchT -= dt;
        if (m.searchT <= 0) m.mode = "patrol";
        else {
          const [c, r] = this.waypoints[Math.floor(Math.random() * this.waypoints.length)];
          if (Math.abs(c - mc[0]) + Math.abs(r - mc[1]) < 6) m.target.copy(this.cellCenter(c, r));
        }
      }
      if (m.mode === "patrol" && m.idleT <= 0) {
        // pause and look around sometimes, then wander somewhere random
        if (Math.random() < 0.5) m.idleT = rand(1, 3.5);
        m.target.copy(this.cellCenter(...pickWander(this.waypoints, mc, 7)));
        m.wanderT = rand(12, 22);
        m.path = [];
      }
    }
    let moved = 0;
    if (m.mode === "patrol" && m.idleT > 0) {
      m.idleT -= dt;
      m.dir += Math.sin(this.clock.elapsedTime * 1.7) * dt * 1.2;
    } else if (sd > 0.05) {
      steer.multiplyScalar(1 / sd);
      const step = Math.min(sd, speed * dt);
      const nx = m.pos.x + steer.x * step, nz = m.pos.z + steer.z * step;
      if (!this.blocked(nx, m.pos.z, 0.5, true)) m.pos.x = nx;
      if (!this.blocked(m.pos.x, nz, 0.5, true)) m.pos.z = nz;
      moved = dt > 0 ? step / dt : 0;
      const want = Math.atan2(steer.x, steer.z);
      let diff = want - m.dir;
      diff = Math.atan2(Math.sin(diff), Math.cos(diff));
      m.dir += diff * Math.min(1, dt * 5);
    }

    // animate
    const b = this.bear;
    if (!Number.isFinite(m.phase)) m.phase = 0; // a NaN phase hides the bear: its matrix turns invalid
    const prevPhase = m.phase;
    m.phase += dt * (1.4 + moved * 1.1);
    const idleLook = m.mode === "patrol" && m.idleT > 0 ? Math.sin(this.clock.elapsedTime * 0.9) * 0.9 : 0;
    const { bob } = animateBear(b, { mode: m.mode === "chase" ? "chase" : "patrol", t: this.clock.elapsedTime, dt, phase: m.phase, speed: Math.min(1, moved / 2.2), look: { x: idleLook, y: 0 } });
    b.root.position.set(m.pos.x, bob, m.pos.z);
    b.root.rotation.set(0, m.dir, 0);
    b.eyeLight.intensity = 12 * (Math.random() < 0.05 ? 0.2 : 1);
    if (moved > 0.2 && Math.floor(prevPhase / Math.PI) !== Math.floor(m.phase / Math.PI)) {
      const vol = Math.pow(Math.max(0, 1 - dist / 32), 2);
      this.sfx.monsterStep(vol);
    }
    m.screechT -= dt;
    if (m.screechT <= 0) {
      m.screechT = rand(6, 13);
      this.sfx.screech(Math.pow(Math.max(0, 1 - dist / 35), 2));
    }
    this.sfx.setHeart(m.mode === "chase" ? 0.8 : dist < 12 ? 0.35 : 0);

    // catch
    if (!this.D.practice && this.graceT <= 0 && dist < 1.35 && (!this.hidden || m.knowsHide) && !canReleaseBear(this.releaseArmed, this.flashOn, dist, losOk)) {
      this.state = "caught";
      this.caughtT = 0;
      this.hidden = null;
      this.shoveMeter = 0; this.camShake = 0;
      this.sfx.scream();
      this.keys.clear();
      if (this.escapes >= 3) this.rip = new ArmRip(this.scene, this.camera, this.bear, { sfx: this.sfx, container: this.container, shake: (k) => { this.camShake = Math.max(this.camShake, k); } });
    }
  }

  private updateCaught(dt: number) {
    this.caughtT += dt;
    const head = new THREE.Vector3();
    this.bear.head.getWorldPosition(head);
    const fwd = new THREE.Vector3(this.pos.x - this.m.pos.x, 0, this.pos.z - this.m.pos.z).normalize();
    const rip = this.rip;
    const gap = 1.2 + (rip ? rip.pullBack() : this.struggleKick * 0.12);
    this.m.pos.lerp(new THREE.Vector3(this.pos.x - fwd.x * gap, 0, this.pos.z - fwd.z * gap), dt * 8);
    this.bear.root.position.set(this.m.pos.x, 0, this.m.pos.z);
    this.bear.root.rotation.set(0, Math.atan2(fwd.x, fwd.z), 0);
    this.struggleKick = Math.max(0, this.struggleKick - dt * 5);
    this.camShake = Math.max(0, this.camShake - dt * 0.6);
    this.flash.intensity = Math.random() < 0.5 ? 60 : 5;

    if (rip) {
      animateBear(this.bear, { mode: "rip", t: this.clock.elapsedTime, dt, phase: rip.t });
      this.bear.eyeLight.intensity = 12;
      rip.update(dt);
      const sag = THREE.MathUtils.smoothstep(rip.t, 2.0, 5.5);
      const sh = this.camShake;
      this.camera.position.set(this.pos.x + rand(-sh, sh) * 0.4, 1.6 - sag * 0.55 + rand(-sh, sh) * 0.4, this.pos.z + rand(-sh, sh) * 0.4);
      this.camera.lookAt(head.x, head.y + sag * 0.8, head.z);
      this.camera.rotateZ(sag * 0.35 + rand(-sh, sh) * 0.3);
      this.flash.intensity = Math.random() < 0.3 ? 40 : 14;
      this.message = ""; this.messageT = 0;
      if (rip.done) this.end("death");
      return;
    }

    // ---- struggle: mash the interact button fast to shove Barney away
    this.shoveMeter = Math.max(0, this.shoveMeter - dt * 0.5);
    animateBear(this.bear, { mode: "caught", t: this.caughtT, dt });
    const sh = 0.05 + this.struggleKick * 0.08 + this.shoveMeter * 0.05;
    this.camera.position.set(this.pos.x + rand(-sh, sh), 1.6 + rand(-sh, sh), this.pos.z);
    this.camera.lookAt(head);
    const n = Math.min(10, Math.round(this.shoveMeter * 10));
    this.flashMessage(L(`ЖМИТЕ «ДЕЙСТВИЕ» КАК МОЖНО БЫСТРЕЕ — ОТТОЛКНИТЕ ЕГО!  [${"█".repeat(n)}${"░".repeat(10 - n)}]`, `MASH INTERACT — SHOVE HIM OFF!  [${"█".repeat(n)}${"░".repeat(10 - n)}]`), 0.4);
    if (this.shoveMeter >= 1) return this.shove();
    if (this.caughtT > 3.2) this.end("death");
  }

  /** Player won the struggle: Barney is thrown back and freezes for a few seconds. */
  private shove() {
    this.escapes++;
    this.state = "playing";
    this.shoveMeter = 0;
    const m = this.m;
    const away = new THREE.Vector3(m.pos.x - this.pos.x, 0, m.pos.z - this.pos.z).normalize();
    this.shoveTo.copy(m.pos);
    for (let i = 1; i <= 8; i++) { // fly back as far as the walls allow
      const nx = m.pos.x + away.x * i * 0.35, nz = m.pos.z + away.z * i * 0.35;
      if (this.blocked(nx, nz, 0.5, true)) break;
      this.shoveTo.set(nx, 0, nz);
    }
    this.frozenT = 3.6; this.frozenAge = 0; this.graceT = 1.2;
    m.mode = "search"; m.searchT = 8; m.target.set(this.pos.x, 0, this.pos.z); m.path = [];
    this.yaw = Math.atan2(away.x, away.z); this.pitch = 0; // face the bear so the player sees what happened
    this.camShake = 0.25;
    this.sfx.screech(1);
    this.burstSparks(new THREE.Vector3(m.pos.x, 1.6, m.pos.z), 28);
    const left = 3 - this.escapes;
    this.flashMessage(left > 0
      ? L(`Вы оттолкнули Барни! Он завис на пару секунд — БЕГИТЕ! (побегов осталось: ${left})`, `You shoved Barney off! He's frozen for a few seconds — RUN! (escapes left: ${left})`)
      : L("Вы оттолкнули Барни... но в следующий раз руки уже не помогут.", "You shoved Barney off... but next time your hands won't help."), 4);
  }

  private burstSparks(at: THREE.Vector3, n: number) {
    const pos = this.sparks.geometry.getAttribute("position") as THREE.BufferAttribute;
    this.sparkLight.position.copy(at); this.sparkLight.intensity = 30;
    let c = 0;
    for (let i = 0; i < this.sparkLife.length && c < n; i++) {
      if (this.sparkLife[i] > 0) continue;
      this.sparkLife[i] = rand(0.4, 1); pos.setXYZ(i, at.x, at.y, at.z);
      this.sparkVel[i].set(rand(-3, 3), rand(0.5, 4), rand(-3, 3)); c++;
    }
    pos.needsUpdate = true;
    this.sfx.spark(0.9);
  }

  private updateFrozen(dt: number) {
    const m = this.m, b = this.bear;
    this.frozenT -= dt; this.frozenAge += dt;
    // slide back from the shove, easing out
    const k = 1 - Math.exp(-dt * 7);
    m.pos.x += (this.shoveTo.x - m.pos.x) * k; m.pos.z += (this.shoveTo.z - m.pos.z) * k;
    animateBear(b, { mode: "frozen", t: this.clock.elapsedTime, dt, phase: this.frozenAge });
    b.root.position.set(m.pos.x, 0, m.pos.z);
    b.root.rotation.set(0, m.dir, 0);
    const live = this.frozenAge < 2.3;
    b.eyeLight.intensity = live ? (Math.random() < 0.4 ? 14 : 0) : 12 * Math.min(1, (this.frozenAge - 2.3) / 1.2);
    if (live && Math.random() < dt * 9) this.burstSparks(new THREE.Vector3(m.pos.x + rand(-0.3, 0.3), rand(0.8, 2.2), m.pos.z + rand(-0.3, 0.3)), 5);
    if (this.frozenT <= 0) { this.graceT = 0.6; this.sfx.screech(0.8); }
  }

  private end(r: Ending) {
    if (this.state === "ended") return;
    this.state = "ended";
    if (document.pointerLockElement) document.exitPointerLock();
    this.sfx.setHeart(0);
    this.cb.onEnd(r, { time: (performance.now() - this.startT) / 1000, notes: this.notes.length, notesTotal: this.notesTotal, gens: this.gens });
  }

  private updateFx(dt: number) {
    const t = this.clock.elapsedTime;
    for (const s of this.signs) {
      s.t -= dt;
      let k = 1;
      if (s.t < 0) {
        k = Math.random() < 0.5 ? 0.15 : 1;
        if (s.t < -0.4) s.t = rand(1, 6);
      }
      s.mat.color.setScalar(k);
      s.light.intensity = s.base * k;
    }
    this.bulbT -= dt;
    if (this.bulbT <= 0) {
      this.bulbT = 0.12;
      for (let i = 0; i < this.bulbColors.length; i++) {
        const on = Math.random() > 0.12 && (i % 7 !== 3);
        this.bulbs.setColorAt(i, on ? this.bulbColors[i] : new THREE.Color("#100c08"));
      }
      this.bulbs.instanceColor!.needsUpdate = true;
    }
    this.fogPlanes.forEach((f, i) => {
      f.rotation.z = t * 0.02 * (i % 2 ? 1 : -1);
      (f.material as THREE.MeshBasicMaterial).opacity = 0.35 + Math.sin(t * 0.3 + i) * 0.12;
    });
    this.wheel.rotation.z = Math.sin(t * 0.05) * 0.08;
    this.circus.update(t, dt);
    this.lights.update(t, dt, this.pos);
    this.fx?.update(t, dt, this.pos);

    // sparks
    this.sparkT -= dt;
    const pos = this.sparks.geometry.getAttribute("position") as THREE.BufferAttribute;
    if (this.P.sparks && this.sparkT <= 0 && this.sparkEmitters.length) {
      this.sparkT = rand(1.5, 4.5);
      const e = this.sparkEmitters[Math.floor(Math.random() * this.sparkEmitters.length)];
      this.sparkLight.position.copy(e);
      this.sparkLight.intensity = 25;
      let n = 0;
      for (let i = 0; i < this.sparkLife.length && n < 30; i++) {
        if (this.sparkLife[i] > 0) continue;
        this.sparkLife[i] = rand(0.4, 1);
        pos.setXYZ(i, e.x, e.y, e.z);
        this.sparkVel[i].set(rand(-2, 2), rand(0, 3), rand(-2, 2));
        n++;
      }
      this.sparkEmitter = e;
      this.sfx.spark(Math.pow(Math.max(0, 1 - this.pos.distanceTo(e) / 25), 2));
    }
    this.sparkLight.intensity *= Math.exp(-dt * 8);
    for (let i = 0; i < this.sparkLife.length; i++) {
      if (this.sparkLife[i] <= 0) continue;
      this.sparkLife[i] -= dt;
      const v = this.sparkVel[i];
      v.y -= 9.8 * dt;
      let y = pos.getY(i) + v.y * dt;
      if (y < 0.02) { y = 0.02; v.y *= -0.3; }
      pos.setXYZ(i, pos.getX(i) + v.x * dt, y, pos.getZ(i) + v.z * dt);
      if (this.sparkLife[i] <= 0) pos.setXYZ(i, 0, -999, 0);
    }
    pos.needsUpdate = true;

    // items bob
    for (const it of this.interactables) if (it.bob && it.alive && it.mesh) {
      it.mesh.position.y = 0.55 + Math.sin(t * 2 + it.pos.x) * 0.06;
      it.mesh.rotation.y += dt * 1.2;
    }

    for (const it of this.interactables) if (it.spin && it.alive && it.mesh) it.mesh.rotation.y += dt * 1.5;
    for (const cb of this.cabinets) if (cb.opening && cb.open < 1) {
      cb.open = Math.min(1, cb.open + dt * 1.8);
      const e = 1 - Math.pow(1 - cb.open, 3);
      // creaky swing with a little bounce on the broken hinge
      cb.hinge.rotation.y = -e * 1.85 + Math.sin(cb.open * 14) * 0.06 * (1 - cb.open);
      if (cb.open >= 0.45 && cb.loot && !cb.loot.alive && cb.loot.mesh && !cb.loot.mesh.visible) { cb.loot.mesh.visible = true; cb.loot.alive = true; }
    }

    // mirror decoys vanish when approached
    for (const d of this.decoys) {
      const near = Math.hypot(d.position.x - this.pos.x, d.position.z - this.pos.z) < 5;
      d.visible = !near && Math.sin(t * 0.7 + d.position.x) > -0.2;
    }

    // refresh mirror reflections periodically
    this.cubeT -= dt;
    const nearMaze = Math.hypot(this.pos.x - cx(MAZE_CENTER.c), this.pos.z - cx(MAZE_CENTER.r)) < 26;
    if (this.cubeT <= 0 && nearMaze) {
      this.cubeT = this.P.cubeEvery;
      const flashI = this.flash.intensity;
      this.cubeCam.update(this.renderer, this.scene);
      this.flash.intensity = flashI;
    }

    if (this.gateOpen) for (const g of this.gateMeshes) g.position.y = Math.min(3.8, g.position.y + dt * 1.2);
  }
  private sparkEmitter: THREE.Vector3 | null = null;
  private sky!: ReturnType<typeof createNightSky>;
  private rain!: ReturnType<typeof createSnow>;
  private lightning = new Lightning();
  private hemi!: THREE.HemisphereLight;
  private quality!: AdaptiveQuality;
  private startT = 0;
  private notesTotal = NOTES_TOTAL;

  private emitHud(paused: boolean) {
    const h: Hud = {
      notesTotal: this.notesTotal,
      battery: Math.round(this.battery),
      stamina: Math.round(this.stamina),
      flashlight: this.flashOn,
      slots: this.slots.map((s) => ({ id: s.id, label: INV_LABEL[s.id], count: s.count })),
      tokens: [...this.tokens],
      prompt: this.prompt,
      message: this.messageT > 0 ? this.message : "",
      gens: this.gens,
      hidden: !!this.hidden,
      chase: this.m.mode === "chase",
      paused: paused && !this.modal && this.state === "playing",
      notes: this.notes,
    };
    const s = JSON.stringify(h);
    if (s !== this.lastHud) {
      this.lastHud = s;
      this.cb.onHud(h);
    }
  }

  dispose() {
    this.rip?.dispose(); this.rip = null;
    cancelAnimationFrame(this.raf);
    window.removeEventListener("keydown", this.onKeyDown);
    window.removeEventListener("keyup", this.onKeyUp);
    window.removeEventListener("mousemove", this.onMouseMove);
    window.removeEventListener("resize", this.onResize);
    if (document.pointerLockElement) document.exitPointerLock();
    this.sfx.dispose();
    this.post?.dispose();
    this.renderer.dispose();
    this.renderer.domElement.remove();
    this.scene.traverse((o) => {
      const m = o as THREE.Mesh;
      m.geometry?.dispose();
    });
  }
}
