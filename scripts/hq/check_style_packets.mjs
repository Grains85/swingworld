// Verify the exact binary packets used for the 14 × 18 × 2 Unreal render sweep.
// Read one at a time: a full set can exceed four GiB.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const root = process.argv[2];
assert(root, "Pass the directory of live Block and Cartoon packets");
const courses = [
  "autumn-ridge", "block-kingdom", "block-valley", "candy-land", "cliff-coast",
  "dino-safari", "giant-garden", "horse-golf", "magic-golf", "old-heath",
  "pirate-island", "robot-golf", "space-hop", "zombie-garden",
];
let checked = 0;
for (const course of courses) {
  for (let hole = 1; hole <= 18; hole++) {
    let layout;
    for (const style of ["block", "cartoon"]) {
      const file = join(root, course + (hole === 1 ? "" : "-h" + hole) + "-" + style + ".bin");
      const data = readFileSync(file);
      assert.equal(data.toString("ascii", 0, 4), "SWHQ", file);
      const start = 8 + data.readUInt32LE(4);
      const h = JSON.parse(data.toString("utf8", 8, start));
      assert.equal(h.key, [course, hole, style, "day", "yellow"].join("/"), file);
      assert.equal(h.course, course, file);
      assert.equal(h.hole, hole, file);
      assert.equal(!!h.cartoon, style === "cartoon", file);
      assert.equal(!!h.block, style === "block", file);
      assert(!h.seasonDesign && !h.autumn, file);
      // hqHole omits extra markers on the main deck. Match makeViews.
      const yellow = h.tees.find(t => t.id === "yellow");
      const tee = yellow ? [yellow.x, yellow.y, yellow.z] : h.tee;
      assert(tee.length === 3 && tee.every(Number.isFinite) && tee[1] > h.waterLevel, file);
      assert.equal(h.surface.res, 1024, file);
      for (const name of ["surfaceA", "surfaceB"]) {
        assert.equal(h.blobs[name].count, 4 * h.surface.res ** 2, file);
      }
      let offset = start;
      for (const blob of Object.values(h.blobs)) {
        assert.equal(start + blob.at, offset, file);
        offset += blob.count * (blob.type === "f32" ? 4 : 1);
      }
      assert.equal(offset, data.length, file);
      const geometry = [h.tee, h.pin, h.tees, h.par, h.waterLevel];
      if (layout) assert.deepEqual(geometry, layout, file);
      layout = geometry;
      checked++;
    }
  }
  console.log(course, "36 packets OK");
}
assert.equal(checked, 504);
