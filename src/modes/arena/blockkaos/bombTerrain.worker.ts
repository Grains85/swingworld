import { buildBombScene } from "./bombLevels";
import { prepareChunkSurfaces, terrainTransfers } from "./voxelChunkMesher";

self.onmessage = ({ data: index }: MessageEvent<number>) => {
  const spec = buildBombScene(index);
  const chunks = spec.terrainChunks ?? [];
  const surfaces = prepareChunkSurfaces(chunks);
  postMessage({ spec, surfaces }, { transfer: terrainTransfers(chunks, surfaces) });
};
