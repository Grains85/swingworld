import { getRegion2Chunks } from "./storyRegion2World";
import { prepareChunkSurfaces, terrainTransfers } from "./voxelChunkMesher";

const chunks = getRegion2Chunks();
const surfaces = prepareChunkSurfaces(chunks);
postMessage({ chunks, surfaces }, { transfer: terrainTransfers(chunks, surfaces) });
