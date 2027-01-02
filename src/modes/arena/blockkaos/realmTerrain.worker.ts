import { storyRealm } from "./storyRealms";
import { prepareChunkSurfaces, terrainTransfers } from "./voxelChunkMesher";

self.onmessage = ({ data }: MessageEvent<number>) => {
  const chunks = storyRealm(data);
  const surfaces = prepareChunkSurfaces(chunks);
  postMessage({ chunks, surfaces }, { transfer: terrainTransfers(chunks, surfaces) });
};
