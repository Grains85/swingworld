// Run with the same game packet and --trace-stems capture log. A clear
// corridor alone cannot detect an omitted tree in the physics field.
import { readFileSync } from "node:fs";
import assert from "node:assert/strict";

const [, , packetFile, logFile] = process.argv;
const packet = readFileSync(packetFile);
assert.equal(packet.toString("ascii", 0, 4), "SWHQ");
const offset = 8 + packet.readUInt32LE(4);
const { key, rect, plants, plantFloats, blobs } = JSON.parse(packet.toString("utf8", 8, offset));
assert.match(key, /^autumn-ridge\/1\/autumn\//);
assert.equal(plantFloats, 12);
assert.equal(blobs.plants.count % plantFloats, 0);
const data = readFileSync(logFile, "utf8");
assert.ok(data.includes("Using game packet " + key));
const roots = [];
for (const [, x, z, height, mesh] of data.matchAll(/\[HQ_STAND\] root=([^,]+),([^,]+),([^,]+),([^\r\n]+)/g)) {
    if (mesh.startsWith("Tree_")) roots.push({ x: Number(x), z: Number(z), height: Number(height) });
}
assert.ok(roots.length, "No tree roots recorded. Capture with --trace-stems.");
const missing = [];
let checked = 0;
for (let i = 0; i < blobs.plants.count; i += plantFloats) {
    const value = j => packet.readFloatLE(offset + blobs.plants.at + (i + j) * 4);
    const kind = plants[value(0)], x = value(1), z = value(3);
    if (!["oak", "maple", "birch", "spruce", "palm"].includes(kind)) continue;
    if (x < rect.minX || x > rect.minX + rect.width || z < rect.minZ || z > rect.minZ + rect.depth) continue;
    checked++;
    if (!roots.some(r => Math.hypot(x - r.x, z - r.z) < 0.05)) missing.push({ kind, x, z });
}
assert.ok(checked > 0);
console.log(JSON.stringify({ key, checked, missing: missing.length, examples: missing.slice(0, 5) }));
assert.equal(missing.length, 0, "In-grid packet trees without a rendered root");
