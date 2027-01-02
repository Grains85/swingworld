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
  private readonly hidden = new THREE.MeshBasicMaterial({ visible: false });
  private target = -1;

  start(current: number): void {
    const next = (current + 1) % BOMB_LEVELS.length;
    if (this.target === next || typeof Worker === "undefined") return;
    this.cancel();
    try {
      const job = new Worker(new URL("./bombTerrain.worker.ts", import.meta.url), { type: "module" });
      this.job = job;
      this.target = next;
      job.onerror = job.onmessageerror = () => {
        if (this.job === job) this.cancel();
      };
      job.onmessage = ({ data }: MessageEvent<BombPreview>) => {
        if (this.job !== job) return;
        job.terminate();
        this.job = undefined;
        if (data.spec.stageIndex !== next) return this.cancel();
        const built = buildThreeChunkMeshes(data.spec.terrainChunks ?? [], data.surfaces);
        this.ready = { spec: data.spec, built };
      };
      job.postMessage(next);
    } catch {
      this.cancel();
    }
  }

  // Like the mine transition, upload one invisible geometry per rendered
  // frame. The actual materials, lights and collision set stay untouched.
  warm(scene: THREE.Scene): THREE.Mesh | undefined {
    const mesh = this.ready?.built.group.children[this.nextMesh];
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
    this.job?.terminate();
    this.job = undefined;
    if (this.ready) disposeObject3D(this.ready.built.group);
    this.ready = undefined;
    this.nextMesh = 0;
    this.target = -1;
  }
}
