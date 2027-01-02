import { getRegion2Chunks } from "./storyRegion2World";
import { prepareChunkSurfaces } from "./voxelChunkMesher";

const chunks = getRegion2Chunks();
const surfaces = prepareChunkSurfaces(chunks);
const transfer: Transferable[] = chunks.map(c => c.quads);
for (const s of surfaces) {
  transfer.push(s.positions.buffer, s.normals.buffer, s.colors.buffer, s.uv.buffer, s.index.buffer);
}
postMessage({ chunks, surfaces }, { transfer });
