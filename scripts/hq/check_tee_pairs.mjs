// Check exported --game-tee packets against the same bilinear grid as FHqHole::HeightAt.
// Run with node scripts/hq/check_tee_pairs.mjs <packet-directory> [expected-count].
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import assert from "node:assert/strict";

const root = process.argv[2];
const files = readdirSync(root).filter(name => name.endsWith(".bin"));
assert.ok(files.length, "No game packets");
if (process.argv[3]) assert.equal(files.length, Number(process.argv[3]));
const keys = new Set();
const widths = new Map();
for (const file of files) {
  const path = join(root, file);
  const pose = JSON.parse(readFileSync(path + ".json", "utf8"));
  const bytes = readFileSync(path);
  const offset = 8 + bytes.readUInt32LE(4);
  const head = JSON.parse(bytes.subarray(8, offset));
  assert.equal(pose.key, head.key);
  assert.ok(!keys.has(head.key), "Duplicate " + head.key);
  keys.add(head.key);
  const tee = head.playerTees?.[0];
  assert.ok(tee, file);
  const { minX, minZ, width, depth } = head.rect;
  const { nx, nz } = head.grid;
  const base = offset + head.blobs.heights.at;
  const at = i => bytes.readFloatLE(base + i * 4);
  function height(x, z) {
    const u = (x - minX) / width * (nx - 1);
    const v = (z - minZ) / depth * (nz - 1);
    const i = Math.floor(u), j = Math.floor(v);
    assert.ok(i >= 0 && i < nx - 1 && j >= 0 && j < nz - 1, file);
    const row = k => at(k) * (1 - (u - i)) + at(k + 1) * (u - i);
    return row(j * nx + i) * (1 - (v - j)) + row((j + 1) * nx + i) * (v - j);
  }
  const sin = Math.sin(tee.heading), cos = Math.cos(tee.heading);
  const [x, , z] = pose.ball;
  assert.ok(Math.hypot(x - tee.x, z - tee.z) < .01, file);
  const aim = Math.atan2(pose.look[0] - pose.cam[0], pose.cam[2] - pose.look[2]);
  assert.ok(Math.cos(tee.heading - aim) > .9999, file);
  assert.equal(tee.ahead, .25, file);
  const center = height(x, z);
  const half = [2.15, 1.85, 1.55, 1.25].find(w => [-w, w].every(side => {
    const y = height(x + sin * tee.ahead + cos * side, z - cos * tee.ahead + sin * side);
    return y > head.waterLevel && Math.abs(y - center) <= .24;
  }));
  if (!half) {
    console.error("No supported pair", file, center, pose.ball[1]);
    process.exitCode = 1;
  }
  widths.set(half, (widths.get(half) ?? 0) + 1);
}
console.log(keys.size, "poses, half widths (m)", Object.fromEntries(widths));
