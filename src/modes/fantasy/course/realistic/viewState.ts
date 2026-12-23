import * as THREE from "three";

/** Camera position of the Realistic view, shared with LOD systems (forest, grass). */
export const realisticView = {
  /** Renderer of the Realistic view (set every frame; used for one-off bakes such as tree impostors). */
  renderer: null as THREE.WebGLRenderer | null,
  position: new THREE.Vector3(0, 2, 0),
  /** Horizontal view direction (unit length in XZ). */
  forward: new THREE.Vector3(0, 0, -1),
  /** World-space direction towards the sun. */
  sunDir: new THREE.Vector3(0.5, 0.6, 0.4).normalize(),
  /** Global wind strength 0..1 used by foliage and grass. */
  wind: 0.5,
  windDir: new THREE.Vector2(0.8, 0.6),
};
