import { buildStoryTerrain } from "./storyRegion1World";

const result = buildStoryTerrain((step) => postMessage(step));
postMessage(result, { transfer: [...new Set(result.chunks.map(chunk => chunk.quads))] });
