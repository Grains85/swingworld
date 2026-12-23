import * as THREE from "three";
import { DEFAULT_REALISTIC_FRAME, getRealisticPipeline, type RealisticFrameSettings } from "./renderPipeline";
import {
  createRealisticHdriDome,
  getRealisticSky,
  REALISTIC_HORIZON_COLOR,
  REALISTIC_SKY_GAIN,
  REALISTIC_SUN_COLOR,
  skyRotationForSunAzimuth,
  sunDirectionForRotation,
  type RealisticSkyDome,
} from "./sky";
import { RealisticSunShadows } from "./sunShadows";
import { realisticView, usePcfShadowType } from "./viewState";
import { REALISTIC_NO_REFLECT_LAYER } from "./water";

// ============================================================================
// One object that switches a scene between the stylised look and the photoreal
// renderer: HDRI sky + IBL, cascaded sun shadows, and the HDR post pipeline.
// ============================================================================

type SavedLight = { light: THREE.Light; visible: boolean };

export class RealisticSceneController {
  readonly sunDir = new THREE.Vector3(0.5, 0.6, 0.4).normalize();
  readonly frame: RealisticFrameSettings;
  private readonly scene: THREE.Scene;
  private readonly camera: THREE.PerspectiveCamera;
  private enabled = false;
  private shadows: RealisticSunShadows | null = null;
  private dome: RealisticSkyDome | null = null;
  private savedLights: SavedLight[] = [];
  private savedFog: THREE.Scene["fog"] = null;
  private savedEnvironment: THREE.Texture | null = null;
  private savedBackground: THREE.Scene["background"] = null;
  private rotationY = 0;
  private lastTime = 0;
  private dt = 1 / 60;
  private lastRenderer: THREE.WebGLRenderer | null = null;

  constructor(scene: THREE.Scene, camera: THREE.PerspectiveCamera) {
    this.scene = scene;
    this.camera = camera;
    this.frame = {
      ...DEFAULT_REALISTIC_FRAME,
      sunDir: this.sunDir,
      fogColor: REALISTIC_HORIZON_COLOR.clone().multiplyScalar(0.82),
      fogSunColor: new THREE.Color(1.25, 1.05, 0.78),
      whiteBalance: new THREE.Color(1, 1, 1),
    };
    if (typeof window !== "undefined" && new URLSearchParams(window.location.search).get("dev") === "1") {
      // dev-only handle for live tuning of the photoreal look from the console
      (window as unknown as Record<string, unknown>).__realistic = this;
    }
  }

  get isEnabled(): boolean {
    return this.enabled;
  }

  /** Switch the photoreal renderer on or off. `ownLights` are the stylised scene lights to mute. */
  setEnabled(enabled: boolean, ownLights: THREE.Light[]): void {
    if (enabled === this.enabled) {
      if (enabled) {
        // other code may have re-applied fog / light settings: keep our state authoritative
        this.scene.fog = null;
        for (const l of ownLights) l.visible = false;
      }
      return;
    }
    this.enabled = enabled;
    if (enabled) {
      if (realisticView.renderer) usePcfShadowType(realisticView.renderer);
      this.savedLights = ownLights.map((light) => ({ light, visible: light.visible }));
      for (const l of ownLights) l.visible = false;
      this.savedFog = this.scene.fog;
      this.savedEnvironment = this.scene.environment;
      this.savedBackground = this.scene.background;
      this.scene.fog = null;
      this.scene.background = null;
      this.shadows = new RealisticSunShadows(this.scene, this.camera);
      this.dome = createRealisticHdriDome();
      this.scene.add(this.dome.mesh);
      this.camera.layers.enable(REALISTIC_NO_REFLECT_LAYER);
      this.applySun();
    } else {
      for (const s of this.savedLights) s.light.visible = s.visible;
      this.savedLights = [];
      this.shadows?.dispose();
      this.shadows = null;
      if (this.dome) {
        this.scene.remove(this.dome.mesh);
        this.dome.dispose();
        this.dome = null;
      }
      this.scene.fog = this.savedFog;
      this.scene.environment = this.savedEnvironment;
      this.scene.background = this.savedBackground;
      this.scene.environmentRotation.set(0, 0, 0);
      this.scene.userData.__aaaSkyApplied = null;
    }
  }

  /**
   * Place the sun relative to the direction of play.
   * @param heading tee heading (radians, 0 = towards -Z, positive towards +X)
   * @param offAxis angle between the view direction and the sun (0 = straight ahead, PI = behind the player).
   *   The default puts the low sun behind the player's shoulder: the hole is front-lit and the tree
   *   shadows rake across the fairway instead of burying the whole corridor in shade.
   */
  setSunFromHeading(heading: number, offAxis = 2.5): void {
    const vx = Math.sin(heading);
    const vz = -Math.cos(heading);
    const rx = Math.cos(heading);
    const rz = Math.sin(heading);
    const sx = vx * Math.cos(offAxis) + rx * Math.sin(offAxis);
    const sz = vz * Math.cos(offAxis) + rz * Math.sin(offAxis);
    this.rotationY = skyRotationForSunAzimuth(Math.atan2(sz, sx));
    sunDirectionForRotation(this.rotationY, this.sunDir);
    this.applySun();
  }

  private applySun(): void {
    realisticView.sunDir.copy(this.sunDir);
    // a touch more sun against a touch less sky fill gives the crisp light of a clear autumn day
    this.shadows?.setSun(this.sunDir, REALISTIC_SUN_COLOR, 1.15);
    this.scene.environmentRotation.set(0, this.rotationY, 0);
  }

  render(renderer: THREE.WebGLRenderer): void {
    const now = typeof performance !== "undefined" ? performance.now() : Date.now();
    this.dt = this.lastTime > 0 ? Math.min(0.1, Math.max(0.001, (now - this.lastTime) / 1000)) : 1 / 60;
    this.lastTime = now;
    if (!this.enabled) {
      renderer.render(this.scene, this.camera);
      return;
    }
    this.lastRenderer = renderer;
    realisticView.renderer = renderer;
    usePcfShadowType(renderer);
    const sky = getRealisticSky(renderer);
    if (sky.envMap && this.scene.environment !== sky.envMap) {
      this.scene.environment = sky.envMap;
      this.scene.userData.__aaaSkyApplied = "realistic-hdri";
    }
    // a little above the measured sky: stands in for sunlit turf bouncing light into the shade
    this.scene.environmentIntensity = 1.2 * REALISTIC_SKY_GAIN;
    this.scene.environmentRotation.set(0, this.rotationY, 0);
    this.scene.fog = null;
    this.camera.updateMatrixWorld();
    realisticView.position.setFromMatrixPosition(this.camera.matrixWorld);
    this.camera.getWorldDirection(realisticView.forward);
    realisticView.forward.y = 0;
    if (realisticView.forward.lengthSq() < 1e-6) realisticView.forward.set(0, 0, -1);
    realisticView.forward.normalize();
    this.dome?.update(renderer, this.camera, this.rotationY);
    this.shadows?.update(this.dt);
    this.frame.fogBaseY = realisticView.position.y - 6;
    getRealisticPipeline(renderer).render(this.scene, this.camera, this.frame, this.dt);
  }

  /** Dev helper: average cost of one full frame in milliseconds (CPU + GPU, waits for the GPU). */
  benchmark(frames = 40): number {
    const renderer = this.lastRenderer;
    if (!renderer || !this.enabled) return -1;
    const gl = renderer.getContext();
    const px = new Uint8Array(4);
    this.render(renderer);
    gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
    const t0 = performance.now();
    for (let i = 0; i < frames; i++) {
      this.render(renderer);
      // a read-back forces the GPU to finish the frame before the next one is queued
      gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
    }
    return (performance.now() - t0) / frames;
  }

  dispose(): void {
    if (this.enabled) this.setEnabled(false, []);
  }
}
