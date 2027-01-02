import { BOMB_LEVELS } from "./bombLevels";
import * as THREE from "three";
import { disposeObject3D } from "../../shared/golfBallMesh";
import { buildThreeChunkMeshes, type ChunkSurface } from "./voxelChunkMesher";
import type { VoxelSceneSpec } from "./palette";

type BombPreview = { spec: VoxelSceneSpec; surfaces: ChunkSurface[] };

/** One upcoming map, never a cache of mutable damage states. */
export class BombPreload {
  private job?: Worker;
  private ready?: { spec: VoxelSceneSpec; built: ReturnType<typeof buildThreeChunkMeshes> };
  private nextMesh = 0;
  private uploads: THREE.Object3D[] = [];
  private readonly hidden = new THREE.MeshBasicMaterial({ visible: false });
  private target = -1;

  private waiting?: () => void;
  private timeout?: ReturnType<typeof setTimeout>;

  get switching(): boolean { return !!this.waiting; }

  // A menu jump can miss the normal next-level preload. Keep drawing the
  // current world while the worker builds the requested one instead.
  request(index: number, commit: () => void): void {
    this.start(index - 1);
    // A repeat tap during upload must not cancel the geometry being warmed.
    if (this.waiting) {
      this.waiting = commit;
      return;
    }
    if (this.ready || !this.job) return commit();
    this.waiting = commit;
    this.timeout ??= setTimeout(() => this.ready ? this.finish() : this.fail(), 5000);
  }

  private finish(): void {
    const commit = this.waiting;
    this.waiting = undefined;
    clearTimeout(this.timeout);
    this.timeout = undefined;
    commit?.();
  }

  private fail(): void {
    const commit = this.waiting;
    this.cancel();
    // Fall back to the synchronous builder on worker failure only.
    commit?.();
  }

  start(current: number): void {
    const next = ((current + 1) % BOMB_LEVELS.length + BOMB_LEVELS.length) % BOMB_LEVELS.length;
    if (this.target === next || typeof Worker === "undefined") return;
    this.cancel();
    try {
      const job = new Worker(new URL("./bombTerrain.worker.ts", import.meta.url), { type: "module" });
      this.job = job;
      this.target = next;
      job.onerror = job.onmessageerror = () => {
        if (this.job === job) this.fail();
      };
      job.onmessage = ({ data }: MessageEvent<BombPreview>) => {
        if (this.job !== job) return;
        job.terminate();
        this.job = undefined;
        if (data?.spec?.stageIndex !== next) return this.fail();
        try {
          const built = buildThreeChunkMeshes(data.spec.terrainChunks ?? [], data.surfaces);
          this.ready = { spec: data.spec, built };
          // Upload the biggest terrain buffers first without changing draw order.
          const vertices = (mesh: THREE.Object3D) => mesh instanceof THREE.Mesh
            ? mesh.geometry.getAttribute("position").count : 0;
          this.uploads = [...built.group.children].sort((a, b) => vertices(b) - vertices(a));
        } catch {
          return this.fail();
        }
        // Give a cold jump a few draws to upload chunks before the first
        // visible frame. A new request or stop invalidates this exact preview.
        if (!this.waiting || typeof requestAnimationFrame === "undefined") return this.finish();
        const preview = this.ready;
        let frames = 1 + data.surfaces.filter(surface => surface.positions.byteLength > 2_500_000).length;
        const step = () => {
          if (this.ready !== preview) return;
          if (--frames > 0) requestAnimationFrame(step);
          else this.finish();
        };
        requestAnimationFrame(step);
      };
      job.postMessage(next);
    } catch {
      this.cancel();
    }
  }

  // Like the mine transition, upload one invisible geometry per rendered
  // frame. The actual materials, lights and collision set stay untouched.
  warm(scene: THREE.Scene): THREE.Mesh | undefined {
    const mesh = this.uploads[this.nextMesh];
    if (!(mesh instanceof THREE.Mesh)) return;
    this.nextMesh++;
    const proxy = new THREE.Mesh(mesh.geometry, this.hidden);
    proxy.frustumCulled = false;
    scene.add(proxy);
    return proxy;
  }

  take(index: number) {
    if (this.target !== ((index % BOMB_LEVELS.length) + BOMB_LEVELS.length) % BOMB_LEVELS.length) return;
    const result = this.ready;
    this.ready = undefined;
    this.cancel();
    return result;
  }

  cancel(): void {
    this.waiting = undefined;
    clearTimeout(this.timeout);
    this.timeout = undefined;
    this.job?.terminate();
    this.job = undefined;
    if (this.ready) disposeObject3D(this.ready.built.group);
    this.ready = undefined;
    this.uploads = [];
    this.nextMesh = 0;
    this.target = -1;
  }
}
