// @ts-nocheck -- three.js examples are loosely typed
import * as THREE from "three";
import { EffectComposer } from "three/examples/jsm/postprocessing/EffectComposer.js";
import { RenderPass } from "three/examples/jsm/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/examples/jsm/postprocessing/UnrealBloomPass.js";
import { ShaderPass } from "three/examples/jsm/postprocessing/ShaderPass.js";
import { OutputPass } from "three/examples/jsm/postprocessing/OutputPass.js";

/** Cinematic grade: soft vignette, fine film grain and a hint of chromatic fringe at the edges. */
const GradeShader = {
  uniforms: { tDiffuse: { value: null }, uTime: { value: 0 }, uVig: { value: 0.42 }, uGrain: { value: 0.02 } },
  vertexShader: /* glsl */ `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse; uniform float uTime, uVig, uGrain; varying vec2 vUv;
    float h(vec2 p){ return fract(sin(dot(p, vec2(12.9898,78.233)) + uTime) * 43758.5453); }
    void main(){
      vec2 c = vUv - 0.5; float d = dot(c, c);
      vec2 off = c * d * 0.006;
      vec3 col = vec3(texture2D(tDiffuse, vUv + off).r, texture2D(tDiffuse, vUv).g, texture2D(tDiffuse, vUv - off).b);
      col *= 1.0 - smoothstep(0.1, 0.62, d) * uVig;
      // gentle teal shadows / warm highlights
      float l = dot(col, vec3(0.299, 0.587, 0.114));
      col = mix(col, col * vec3(0.92, 1.0, 1.08), (1.0 - smoothstep(0.0, 0.4, l)) * 0.5);
      col = mix(col, col * vec3(1.06, 1.0, 0.92), smoothstep(0.5, 1.6, l) * 0.5);
      col += (h(vUv * 1000.0) - 0.5) * uGrain;
      gl_FragColor = vec4(col, 1.0);
    }`,
};

export function createPostFx(renderer: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.Camera, o: { samples: number; bloom: number; w: number; h: number }) {
  const rt = new THREE.WebGLRenderTarget(o.w, o.h, { type: THREE.HalfFloatType, samples: o.samples });
  const composer = new EffectComposer(renderer, rt);
  composer.addPass(new RenderPass(scene, camera));
  const bloom = new UnrealBloomPass(new THREE.Vector2(o.w, o.h), o.bloom, 0.6, 0.9);
  composer.addPass(bloom);
  const grade = new ShaderPass(GradeShader);
  composer.addPass(grade);
  composer.addPass(new OutputPass());
  let pr = renderer.getPixelRatio();
  composer.setPixelRatio(pr);
  composer.setSize(o.w, o.h);
  return {
    bloom,
    render(t: number) {
      const cur = renderer.getPixelRatio();
      if (cur !== pr) { pr = cur; composer.setPixelRatio(cur); }
      grade.uniforms.uTime.value = t % 10;
      composer.render();
    },
    setSize(w: number, h: number) { composer.setSize(w, h); },
    dispose() { composer.dispose?.(); rt.dispose(); },
  };
}
