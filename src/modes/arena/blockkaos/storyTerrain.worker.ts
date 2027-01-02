import { buildStoryTerrain, valleyQuestChunks } from "./storyRegion1World";
import { prepareChunkSurfaces, terrainTransfers } from "./voxelChunkMesher";

self.onmessage = ({ data: repaired }: MessageEvent<boolean>) => {
  const result = buildStoryTerrain(step => postMessage(step));
  const surfaces = prepareChunkSurfaces(valleyQuestChunks(result.chunks, repaired));
  postMessage({ ...result, surfaces, repaired }, { transfer: terrainTransfers(result.chunks, surfaces) });
};
