// @ts-nocheck -- typed arrays/dataset indexing checked at runtime
import * as THREE from "three";
import { buildBear, type SkinId } from "./models";
import { animateBear, GESTURE_LEN, type Gesture } from "./bearAnim";
import { buildMenuWorld } from "./menuWorld";
import { BEAR_LINES, voiceFile } from "./bearLines";
import { getLang } from "./i18n";
import { createNightSky, createSnow, Lightning, AdaptiveQuality } from "./atmosphere";

// Live 3D backdrop for the main menu: Barney at the gate of the dead fairground under a stormy night sky.
export class MenuScene {
  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera: THREE.PerspectiveCamera;
  private clock = new THREE.Timer();
  private raf = 0;
  private bear = buildBear();
  private sky = createNightSky(200);
  private rain = createSnow(3200, 30, 12);
  private lightning = new Lightning();
  private hemi = new THREE.HemisphereLight("#6f88b8", "#5a6680", 0.6);
  private rim: THREE.SpotLight;
  private quality: AdaptiveQuality;
  private mouse = new THREE.Vector2();
  private focus = 0; // 0 = idle, 1 = hovered "play" (bear leans in)
  private focusSm = 0;
  private world = buildMenuWorld();
  private gesture: { name: Gesture; t: number } | null = null;
  private nextGesture = 3.5;
  private lastGesture: Gesture | null = null;
  private scareKick = 0;
  private env: THREE.WebGLRenderTarget | null = null;

  constructor(private container: HTMLElement) {
    this.renderer = new THREE.WebGLRenderer({ antialias: false, powerPreference: "high-performance", stencil: false });
    this.quality = new AdaptiveQuality(this.renderer, Math.min(window.devicePixelRatio, 1.25), 0.6);
    this.renderer.setSize(container.clientWidth, container.clientHeight);
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.35;
    container.appendChild(this.renderer.domElement);

    this.camera = new THREE.PerspectiveCamera(42, container.clientWidth / container.clientHeight, 0.1, 250);
    this.scene.fog = new THREE.FogExp2("#1a2438", 0.022);
    this.sky.uniforms.uAurora.value = 1;
    this.scene.add(this.sky.mesh, this.rain.mesh, this.hemi, this.world.group);

    // storm-sky reflections for wet paving, puddles, metal and the balloon
    try {
      const envScene = new THREE.Scene();
      const envSky = createNightSky(200);
      envScene.add(envSky.mesh);
      const pm = new THREE.PMREMGenerator(this.renderer);
      this.env = pm.fromScene(envScene, 0.02);
      this.scene.environment = this.env.texture;
      this.scene.environmentIntensity = 0.45;
      pm.dispose();
    } catch { /* reflections are optional */ }

    // bear on the right third, half-lit from below and behind
    this.bear.root.position.set(2.5, 0, 0);
    this.bear.root.rotation.y = -0.48;
    this.scene.add(this.bear.root);
    this.rim = new THREE.SpotLight("#ff3b2a", 80, 18, 0.6, 0.6, 1.5);
    this.rim.position.set(4, 5, -4);
    this.rim.target = this.bear.root;
    this.scene.add(this.rim);
    const key = new THREE.SpotLight("#b8d9cc", 75, 20, 0.65, 0.8, 1.5);
    key.position.set(-3, 6, 6);
    key.target = this.bear.root;
    this.scene.add(key);
    const moon = new THREE.DirectionalLight("#7f9fb5", 0.45);
    moon.position.copy(this.sky.moonDir).multiplyScalar(50);
    this.scene.add(moon);

    window.addEventListener("pointermove", this.onMove);
    window.addEventListener("pointerdown", this.onDown);
    window.addEventListener("resize", this.onResize);
    this.clock.connect(document);
    this.loop();
  }

  setFocus(v: number) { this.focus = v; }
  /** Barney does a specific gesture right now (used by the easter egg / menu hooks). */
  play(name: Gesture) { this.gesture = { name, t: 0 }; if (name === "scare") this.scareKick = 1; this.speak(name); }
  private voice: HTMLAudioElement | null = null;
  private lastLine = "";
  /** Barney says something that fits the gesture (only after the player has interacted with the page). */
  private speak(name: Gesture) {
    const pool: Record<Gesture, string[]> = { wave: ["bear_1", "bear_8"], talk: ["bear_2", "bear_4", "bear_6", "bear_7"], scare: ["bear_3"], dance: ["bear_5"], look: [] };
    const ids = pool[name].filter((i) => i !== this.lastLine);
    if (!ids.length || !(navigator as Navigator & { userActivation?: { hasBeenActive: boolean } }).userActivation?.hasBeenActive) return;
    if (this.voice && !this.voice.ended && name !== "scare") return;
    const id = ids[Math.floor(Math.random() * ids.length)];
    const lang = getLang();
    const src = voiceFile(lang, id);
    if (!src) return;
    this.voice?.pause();
    this.lastLine = id;
    const a = new Audio(src);
    a.volume = 0.9;
    this.voice = a;
    const line = BEAR_LINES.find((l) => l.id === id);
    const say = (text: string | null) => window.dispatchEvent(new CustomEvent("bear-line", { detail: text }));
    a.onplay = () => say(line ? line[lang] : null);
    a.onended = a.onerror = () => say(null);
    a.play().catch(() => say(null));
  }
  setSkin(skin: SkinId) {
    const old = this.bear;
    this.bear = buildBear(skin);
    this.bear.root.position.copy(old.root.position);
    this.bear.root.rotation.copy(old.root.rotation);
    this.scene.remove(old.root);
    this.scene.add(this.bear.root);
    old.root.traverse((o) => { (o as THREE.Mesh).geometry?.dispose(); });
    this.rim.target = this.bear.root;
  }

  private onMove = (e: PointerEvent) => {
    this.mouse.set((e.clientX / window.innerWidth) * 2 - 1, (e.clientY / window.innerHeight) * 2 - 1);
  };
  private onDown = (e: PointerEvent) => {
    const el = e.target as Element | null;
    if (el?.closest("button, a, input, select")) return;
    if (e.clientX > window.innerWidth * 0.42 && !(this.gesture?.name === "scare")) this.play("scare");
  };
  private onResize = () => {
    const w = this.container.clientWidth, h = this.container.clientHeight;
    this.renderer.setSize(w, h);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  };

  private pickGesture() {
    const pool: [Gesture, number][] = [["wave", 3], ["look", 3], ["talk", 2], ["dance", 2], ["scare", 1]];
    const list = pool.filter(([n]) => n !== this.lastGesture);
    let r = Math.random() * list.reduce((s, [, w]) => s + w, 0);
    for (const [n, w] of list) { if ((r -= w) <= 0) return n; }
    return "look" as Gesture;
  }

  private camPos = new THREE.Vector3(0, 2.6, 8);
  private look = new THREE.Vector3(0.6, 2.4, 0);
  private loop = () => {
    this.raf = requestAnimationFrame(this.loop);
    this.clock.update();
    const dt = Math.min(this.clock.getDelta(), 0.05);
    const t = this.clock.getElapsed();
    this.quality.tick(dt);

    // --- gesture scheduler: wave / look / talk / dance / occasional jump-scare
    if (this.gesture) {
      this.gesture.t += dt;
      if (this.gesture.t >= GESTURE_LEN[this.gesture.name]) {
        this.lastGesture = this.gesture.name;
        this.gesture = null;
        this.nextGesture = 3 + Math.random() * 5;
      }
    } else if (this.focus < 0.5) {
      this.nextGesture -= dt;
      if (this.nextGesture <= 0) { const n = this.pickGesture(); this.play(n); }
    }
    if (this.focus > 0.5 && this.gesture && this.gesture.name !== "scare") this.gesture.t = Math.max(this.gesture.t, GESTURE_LEN[this.gesture.name] - 0.45);
    this.focusSm += (this.focus - this.focusSm) * (1 - Math.exp(-dt * 5));
    const scaring = this.gesture?.name === "scare" ? Math.sin(Math.min(1, this.gesture.t / GESTURE_LEN.scare) * Math.PI) : 0;
    this.scareKick *= Math.exp(-dt * 2.2);

    // --- camera: slow drift + mouse parallax + a punch-in on the scare
    const narrow = this.camera.aspect < 1;
    const target = new THREE.Vector3(
      this.mouse.x * 0.28 + (narrow ? 0.9 : 0) + Math.sin(t * 0.21) * 0.1,
      2.45 - this.mouse.y * 0.15 + Math.sin(t * 0.33) * 0.04,
      (narrow ? 12 : 8.8) - this.focusSm * 0.7 - scaring * 1.6,
    );
    this.camPos.lerp(target, 1 - Math.exp(-dt * 3));
    this.camera.position.copy(this.camPos);
    if (scaring > 0.05) this.camera.position.add(new THREE.Vector3((Math.random() - 0.5) * 0.12, (Math.random() - 0.5) * 0.12, 0).multiplyScalar(scaring));
    this.camera.lookAt(this.look.set(narrow ? 1.4 : 0.7, 2.15 + scaring * 0.2, 0));

    // --- bear
    const b = this.bear;
    const { bob } = animateBear(b, {
      mode: "menu", t, dt,
      look: { x: this.mouse.x, y: this.mouse.y }, yawBias: 0.3,
      focus: this.focusSm, gesture: this.gesture,
    });
    // body turns to face the viewer during gestures / hover
    const faceYaw = -0.48 + (this.gesture?.name === "dance" ? Math.sin(t * 2.2) * 0.12 : 0) + this.focusSm * 0.14 + (this.gesture?.name === "scare" ? 0.3 * scaring : 0);
    b.root.rotation.y += (faceYaw - b.root.rotation.y) * (1 - Math.exp(-dt * 3));
    b.root.position.y = bob;
    b.root.position.z = scaring * 1.1 + this.focusSm * 0.25;
    const flick = Math.random() < 0.04 ? 0.2 : 1;
    b.eyeLight.intensity = (8 + this.focusSm * 10 + scaring * 24) * flick;

    // --- world
    const fl = this.lightning.update(dt);
    this.world.update(t, dt, fl);
    this.sky.uniforms.uTime.value = t;
    this.sky.uniforms.uFlash.value = fl;
    this.sky.mesh.position.copy(this.camera.position);
    this.rain.uniforms.uTime.value = t;
    this.rain.uniforms.uFlash.value = fl * 0.4;
    this.rain.uniforms.uCenter.value.copy(this.camera.position);
    this.hemi.intensity = 0.35 + fl * 2.5 + scaring * 0.25 * Math.random();
    this.scene.environmentIntensity = 0.45 + fl * 1.6;
    this.rim.intensity = (80 + scaring * 160) * (Math.random() < 0.02 ? 0.3 : 1);

    this.renderer.render(this.scene, this.camera);
    if (!this.container.dataset.sceneReady) this.container.dataset.sceneReady = "1";
  };

  dispose() {
    this.voice?.pause();
    window.dispatchEvent(new CustomEvent("bear-line", { detail: null }));
    cancelAnimationFrame(this.raf);
    window.removeEventListener("pointermove", this.onMove);
    window.removeEventListener("pointerdown", this.onDown);
    window.removeEventListener("resize", this.onResize);
    this.renderer.dispose();
    this.clock.dispose();
    this.env?.dispose();
    this.renderer.domElement.remove();
    this.scene.traverse((o) => (o as THREE.Mesh).geometry?.dispose());
  }
}
