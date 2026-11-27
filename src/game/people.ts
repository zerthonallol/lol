// Seated people for car interiors, built on the new humans.ts character builder.
// Browser-only (three.js). Built facing -Z (the car's forward direction).
import * as THREE from "three";
import { buildHuman, poseSeated, type HairStyle } from "./humans";

const TOPS = ["#2c3e5a", "#5a1e1e", "#2f4a34", "#3a3a3e", "#6b5434", "#40304a", "#1e2a2e"];
const HAIR = ["#1d1510", "#3a2416", "#6b4a2a", "#b08a52", "#8a8580", "#2a1a12"];

export function buildSeatedPerson(lite: boolean, seed = Math.random()) {
  const pick = <T,>(a: T[], k: number) => a[Math.floor(((seed * 9301 * (k + 1) + 49297) % 233280) / 233280 * a.length)] as T;
  const female = seed > 0.5;
  const styles: HairStyle[] = female ? ["long", "ponytail", "bun"] : ["short", "side", "buzz"];
  const h = buildHuman({
    shirt: pick(TOPS, 3), pants: "#2a3550", hair: pick(HAIR, 2), female, longSleeves: true,
    hairStyle: pick(styles, 5), seed, lite, scale: 0.9, glasses: !female && seed < 0.2,
  });
  poseSeated(h);
  const group = new THREE.Group();
  h.root.rotation.y = Math.PI;                  // humans face +Z, the car looks down -Z
  h.root.position.y = 0.09 - 0.92 * 0.9;        // hip pivot ≈ seat height
  h.root.position.z = 0.04;
  group.add(h.root);
  return { group, head: h.head };
}
