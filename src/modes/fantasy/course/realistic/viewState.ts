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
  /** Irradiance of the current sky's sun on a surface facing it (scene-linear), set by the scene controller. */
  sunColor: new THREE.Color(10.4, 10.0, 8.84),
  /** Irradiance of the current sky on level ground, its gain included (scene-linear), set by the scene controller. */
  skyLight: new THREE.Vector3(0.727, 1.138, 2.207),
  /** Global wind strength 0..1 used by foliage and grass. */
  wind: 0.5,
  windDir: new THREE.Vector2(0.8, 0.6),
  /** World position of the ball (far away when there is none); the bunker lips part around it. */
  ball: new THREE.Vector3(0, -1e4, 0),
  /**
   * Scale on the tree LOD distances, 1 = as authored. The scene controller lowers it step by step if
   * the displayed frame time stays above budget, so a slower GPU loses distant tree detail, not frames.
   */
  lodScale: 1,
};

/**
 * three r188 has no soft PCF any more: the renderer quietly turns `PCFSoftShadowMap` into
 * `PCFShadowMap` during its first shadow pass. Anything compiled before that pass (an impostor
 * bake or a reflection pre-pass on the first frame of a mode) would get a plain depth sampler
 * while the cascades are comparison textures; the GPU then rejects every draw with that program
 * and the ground simply disappears. Call this before rendering outside the normal frame.
 */
export function usePcfShadowType(renderer: THREE.WebGLRenderer): void {
  if (renderer.shadowMap.type !== THREE.PCFShadowMap) renderer.shadowMap.type = THREE.PCFShadowMap;
}
