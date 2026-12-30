// Confirm a tree with natural proportions was actually drawn at each physical stem.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const [logPath, fieldPath] = process.argv.slice(2);
const log = readFileSync(logPath, "utf8");
const { key, count, obstacles } = JSON.parse(readFileSync(fieldPath, "utf8"));
assert.equal(key, "autumn-ridge/1/summer/day/yellow");
assert.equal(count, obstacles.length);
assert.ok(count > 0);
const samples = [...log.matchAll(/\[HQ_STAND\] scan=([^\r\n]+)/g)].map(([, row]) => {
  const values = row.split(",");
  const [x, z, sx, sy, sz, height] = values.map(Number);
  const name = values[6];
  assert.ok(name?.startsWith("Tree_") && [x, z, sx, sy, sz, height].every(Number.isFinite));
  assert.ok(Math.min(sx, sy, sz, height) > 0);
  return { x, z, height, name, aspect: Math.max(sx, sy, sz) / Math.min(sx, sy, sz) };
});
const species = new Set();
const failed = [];
for (const [x, z, h, radius, contact] of obstacles) {
  const near = samples.filter(tree => Math.hypot(tree.x - x, tree.z - z) < 0.05);
  const hit = near.find(t => t.aspect <= 1.0001 && Math.abs(t.height - h) < 0.01);
  if (!hit || !contact || !(radius > 0)) failed.push({ x, z, h, contact, near });
  else species.add(hit.name);
}
console.log(JSON.stringify({ count, species: [...species], failed: failed.length, examples: failed.slice(0, 3) }));
assert.equal(failed.length, 0, "Missing, distorted or noncolliding scan");
