// Run with the same game packet and --trace-stems capture log. A clear
// corridor alone cannot detect an omitted tree in the physics field.
import { readFileSync } from "node:fs";
import assert from "node:assert/strict";

const [, , packetFile, logFile, fieldFile] = process.argv;
const packet = readFileSync(packetFile);
assert.equal(packet.toString("ascii", 0, 4), "SWHQ");
const offset = 8 + packet.readUInt32LE(4);
const { key, rect, plants, plantFloats, blobs, apron, collisionRadii } = JSON.parse(packet.toString("utf8", 8, offset));
assert.match(key, /^autumn-ridge\/1\/(?:autumn|summer)\//);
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
const packetTrees = [];
for (let i = 0; i < blobs.plants.count; i += plantFloats) {
    const value = j => packet.readFloatLE(offset + blobs.plants.at + (i + j) * 4);
    const kind = plants[value(0)], x = value(1), z = value(3);
    if (!["oak", "maple", "birch", "spruce", "palm"].includes(kind)) continue;
    packetTrees.push({ x, z, height: value(4), radius: collisionRadii?.[i / plantFloats] });
    if (x < rect.minX || x > rect.minX + rect.width || z < rect.minZ || z > rect.minZ + rect.depth) continue;
    checked++;
    if (!roots.some(r => Math.hypot(x - r.x, z - r.z) < 0.05)) missing.push({ kind, x, z });
}
assert.ok(checked > 0);
console.log(JSON.stringify({ key, checked, missing: missing.length, examples: missing.slice(0, 5) }));
assert.equal(missing.length, 0, "In-grid packet trees without a rendered root");
// Optional dump from the running game. Rows contain x, z and height
// in metres. Only the exact collision field can find missing packet rows.
if (fieldFile) {
    const { key: fieldKey, obstacles } = JSON.parse(readFileSync(fieldFile, "utf8"));
    assert.equal(fieldKey, key);
    assert.ok(obstacles.length > 0);
    const crowns = [];
    for (const [, x, z, radius] of data.matchAll(/\[HQ_STAND\] crown=([^,]+),([^,]+),([^\r\n]+)/g)) {
        crowns.push({ x: Number(x), z: Number(z), radius: Number(radius) });
    }
    for (const [x, z, height, radius] of obstacles) {
        const near = t => Math.hypot(x - t.x, z - t.z) < 0.05;
        assert.ok(packetTrees.some(t => near(t) && Math.abs(height - t.height) < 0.01), "Missing obstacle in game packet at " + [x, z]);
        if (typeof radius === "number") {
            const fits = t => near(t) && Math.abs(t.radius - radius) < 0.01;
            assert.ok(packetTrees.some(fits), "Incorrect collision radius in packet at " + [x, z]);
            assert.ok(crowns.some(fits), "Incorrect imported bounds radius at " + [x, z]);
        }
        assert.ok(roots.some(near), "Missing Unreal tree at " + [x, z]);
    }
    assert.equal(apron.measured, true);
    console.log("Matched physical obstacles against packet and rendered XY roots", obstacles.length);
}
