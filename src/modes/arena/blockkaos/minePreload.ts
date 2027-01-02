import { installMineChunks } from "./storyRegion2World";
import * as THREE from "three";
import { disposeObject3D } from "../../shared/golfBallMesh";
import { buildThreeChunkMeshes, type ChunkSurface, type VoxelChunkData } from "./voxelChunkMesher";

type MineData = { chunks: VoxelChunkData[]; surfaces: ChunkSurface[] };

/** One upcoming Story map. Immediate jumps still use the synchronous builder. */
export class MinePreload {
  private worker?: Worker;
  private prepared?: { chunks: VoxelChunkData[]; built: ReturnType<typeof buildThreeChunkMeshes> };
  private next = 0;
  private readonly hidden = new THREE.MeshBasicMaterial({ visible: false });

  private stage = 3;

  realmChunks(stage: number) {
    return stage >= 6 && stage === this.stage ? this.prepared?.chunks : undefined;
  }

  start(stage = 3): void {
    if (this.stage !== stage) this.cancel();
    this.stage = stage;
    if (this.worker || this.prepared || typeof Worker === "undefined") return;
    try {
      const job = stage >= 6
        ? new Worker(new URL("./realmTerrain.worker.ts", import.meta.url), { type: "module" })
        : new Worker(new URL("./mineTerrain.worker.ts", import.meta.url), { type: "module" });
      this.worker = job;
      job.onerror = job.onmessageerror = () => {
        if (this.worker === job) this.cancel();
      };
      job.onmessage = ({ data }: MessageEvent<MineData>) => {
        if (this.worker !== job) return;
        this.cancel();
        const chunks = stage >= 6 ? data.chunks : installMineChunks(data.chunks);
        this.prepared = { chunks, built: buildThreeChunkMeshes(chunks, data.surfaces) };
      };
      if (stage >= 6) job.postMessage(stage);
    } catch (error) {
      this.cancel();
      console.warn("Story preload unavailable, using local builder", error);
    }
  }

  // Three uploads attributes before checking material visibility. Submit
  // one geometry per rendered frame, without drawing or casting shadows.
  // Never add the proxy to the playable world or its raycast targets.
  warm(scene: THREE.Scene): THREE.Mesh | undefined {
    const mesh = this.prepared?.built.group.children[this.next];
    if (!(mesh instanceof THREE.Mesh)) return;
    this.next++;
    const proxy = new THREE.Mesh(mesh.geometry, this.hidden);
    proxy.frustumCulled = false;
    scene.add(proxy);
    return proxy;
  }

  take(chunks: VoxelChunkData[]) {
    const data = this.prepared;
    if (data?.chunks === chunks) {
      this.prepared = undefined;
      this.next = 0;
      return data.built;
    }
    this.cancel();
    return undefined;
  }

  cancel(): void {
    this.worker?.terminate();
    this.worker = undefined;
    if (this.prepared) disposeObject3D(this.prepared.built.group);
    this.prepared = undefined;
    this.next = 0;
  }
}
