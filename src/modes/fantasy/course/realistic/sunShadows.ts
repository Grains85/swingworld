import * as THREE from "three";
import { CSM } from "three/examples/jsm/csm/CSM.js";

// ============================================================================
// Cascaded shadow maps for the Realistic renderer.
// Three cascades: razor sharp for the first metres in front of the tee, a mid
// cascade for the landing area and a wide soft cascade out to the tree lines.
// Every lit material in the scene is patched (and restored on dispose) so that
// the three cascade lights behave as ONE sun.
// ============================================================================

type PatchRecord = {
  hadOwnCompile: boolean;
  prevCompile: THREE.Material["onBeforeCompile"] | null;
  hadOwnKey: boolean;
  prevKey: (() => string) | null;
};

const CASCADES = 3;

function isLitMaterial(mat: THREE.Material): boolean {
  const m = mat as unknown as Record<string, unknown>;
  return Boolean(
    m.isMeshStandardMaterial || m.isMeshPhysicalMaterial || m.isMeshLambertMaterial || m.isMeshPhongMaterial || m.isMeshToonMaterial,
  );
}

export type RealisticSunOptions = {
  maxFar?: number;
  nearSplitM?: number;
  midSplitM?: number;
};

export class RealisticSunShadows {
  readonly csm: CSM;
  private readonly camera: THREE.PerspectiveCamera;
  private readonly patched = new Map<THREE.Material, PatchRecord>();
  private readonly breaks: THREE.Vector2[] = [];
  private readonly nearUniform = { value: 0.25 };
  private readonly farUniform = { value: 300 };
  private lastFov = -1;
  private lastAspect = -1;
  private lastNear = -1;
  private scanTimer = 0;
  private frame = 0;
  private readonly scene: THREE.Scene;

  constructor(scene: THREE.Scene, camera: THREE.PerspectiveCamera, opts: RealisticSunOptions = {}) {
    this.scene = scene;
    this.camera = camera;
    const maxFar = opts.maxFar ?? 300;
    const nearSplit = opts.nearSplitM ?? 9;
    const midSplit = opts.midSplitM ?? 52;
    this.csm = new CSM({
      camera,
      parent: scene,
      cascades: CASCADES,
      maxFar,
      mode: "custom",
      customSplitsCallback: (_n: number, _near: number, far: number, target: number[]) => {
        target.push(nearSplit / far, midSplit / far, 1);
      },
      shadowMapSize: 2048,
      shadowBias: -0.00012,
      lightDirection: new THREE.Vector3(-0.5, -0.6, -0.4).normalize(),
      lightIntensity: 3,
      lightNear: 1,
      lightFar: 900,
      lightMargin: 260,
    });
    this.csm.fade = true;
    const normalBias = [0.012, 0.05, 0.22];
    const bias = [-0.00006, -0.00016, -0.0005];
    const radius = [1.6, 1.4, 1.8];
    this.csm.lights.forEach((light, i) => {
      light.shadow.normalBias = normalBias[i] ?? 0.1;
      light.shadow.bias = bias[i] ?? -0.0003;
      light.shadow.radius = radius[i] ?? 1.5;
      light.userData.realisticCascade = true;
    });
    this.csm.updateFrustums();
    this.refreshBreaks();
  }

  setSun(dirToSun: THREE.Vector3, color: THREE.Color, intensity: number): void {
    this.csm.lightDirection.copy(dirToSun).normalize().multiplyScalar(-1);
    for (const light of this.csm.lights) {
      light.color.copy(color);
      light.intensity = intensity;
    }
  }

  private refreshBreaks(): void {
    const b = this.csm.breaks;
    while (this.breaks.length < b.length) this.breaks.push(new THREE.Vector2());
    this.breaks.length = b.length;
    for (let i = 0; i < b.length; i++) {
      this.breaks[i].set(i > 0 ? b[i - 1] : 0, b[i]);
    }
    this.nearUniform.value = this.camera.near;
    this.farUniform.value = Math.min(this.camera.far, this.csm.maxFar);
  }

  private patchMaterial(mat: THREE.Material): void {
    if (this.patched.has(mat) || !isLitMaterial(mat)) return;
    const hadOwnCompile = Object.prototype.hasOwnProperty.call(mat, "onBeforeCompile");
    const prevCompile = hadOwnCompile ? mat.onBeforeCompile : null;
    const hadOwnKey = Object.prototype.hasOwnProperty.call(mat, "customProgramCacheKey");
    const prevKey = hadOwnKey ? (mat.customProgramCacheKey as () => string) : null;
    this.patched.set(mat, { hadOwnCompile, prevCompile, hadOwnKey, prevKey });
    mat.defines = mat.defines ?? {};
    mat.defines.USE_CSM = 1;
    mat.defines.CSM_CASCADES = CASCADES;
    mat.defines.CSM_FADE = "";
    const breaks = this.breaks;
    const nearUniform = this.nearUniform;
    const farUniform = this.farUniform;
    mat.onBeforeCompile = function (this: THREE.Material, shader, renderer) {
      if (prevCompile) prevCompile.call(this, shader, renderer);
      shader.uniforms.CSM_cascades = { value: breaks };
      shader.uniforms.cameraNear = nearUniform;
      shader.uniforms.shadowFar = farUniform;
    };
    const compileSrc = prevCompile ? prevCompile.toString() : "";
    mat.customProgramCacheKey = function (this: THREE.Material) {
      return "csm3|" + (prevKey ? prevKey.call(this) : "") + "|" + compileSrc;
    };
    mat.needsUpdate = true;
  }

  /** Patch every lit material currently reachable from the scene. Cheap; safe to call often. */
  patchScene(): void {
    this.scene.traverse((obj) => {
      const m = (obj as THREE.Mesh).material as THREE.Material | THREE.Material[] | undefined;
      if (!m) return;
      if (Array.isArray(m)) for (const x of m) this.patchMaterial(x);
      else this.patchMaterial(m);
    });
  }

  update(dt: number): void {
    const cam = this.camera;
    if (cam.fov !== this.lastFov || cam.aspect !== this.lastAspect || cam.near !== this.lastNear) {
      this.lastFov = cam.fov;
      this.lastAspect = cam.aspect;
      this.lastNear = cam.near;
      this.csm.updateFrustums();
      this.refreshBreaks();
    }
    this.scanTimer -= dt;
    if (this.scanTimer <= 0) {
      this.scanTimer = 0.5;
      this.patchScene();
    }
    cam.updateMatrixWorld();
    // the wide soft cascade only needs a fresh map every fourth frame (static trees, far away)
    this.frame++;
    const far = this.csm.lights[CASCADES - 1];
    far.shadow.autoUpdate = this.frame % 4 === 0 || this.frame < 4;
    // the mid cascade alternates frames; only the razor-sharp near cascade is refreshed every frame
    this.csm.lights[1].shadow.autoUpdate = this.frame % 2 === 1 || this.frame < 4;
    this.csm.update();
  }

  dispose(): void {
    for (const [mat, rec] of this.patched) {
      if (rec.hadOwnCompile && rec.prevCompile) mat.onBeforeCompile = rec.prevCompile;
      else delete (mat as unknown as Record<string, unknown>).onBeforeCompile;
      if (rec.hadOwnKey && rec.prevKey) mat.customProgramCacheKey = rec.prevKey;
      else delete (mat as unknown as Record<string, unknown>).customProgramCacheKey;
      if (mat.defines) {
        delete mat.defines.USE_CSM;
        delete mat.defines.CSM_CASCADES;
        delete mat.defines.CSM_FADE;
      }
      mat.needsUpdate = true;
    }
    this.patched.clear();
    this.csm.remove();
    for (const light of this.csm.lights) {
      light.shadow.map?.dispose();
      light.dispose();
    }
  }
}
