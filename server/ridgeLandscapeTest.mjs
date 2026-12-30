// The study changes the shared height field, never an independent visual displacement.
import assert from "node:assert/strict";
import { registerHooks } from "node:module";
registerHooks({
  resolve(id, context, next) {
    return next(id.startsWith(".") && !/\.\w+$/.test(id) ? id + ".ts" : id, context);
  },
});
const F = "../src/modes/fantasy/course/";
const { CourseField } = await import(F + "courseTerrain.ts");
const { AUTUMN_RIDGE_HOLES } = await import(F + "realCourses/autumnRidge.ts");
const [first, second] = AUTUMN_RIDGE_HOLES;
const original = structuredClone(first);
const before = new CourseField(first, "autumn-ridge");
const after = new CourseField(first, "autumn-ridge", true);
assert.deepEqual(first, original);
assert.deepEqual(after.hole.waterHazards, before.hole.waterHazards);
assert.deepEqual(after.hole.greenPos, before.hole.greenPos);
assert.deepEqual(after.forwardTees, before.forwardTees);
assert.equal(after.hole.bunkers.length, before.hole.bunkers.length);
assert.equal(after.hole.bunkers.filter((b, i) => b.rx !== before.hole.bunkers[i].rx).length, 1);
const ordinary = new CourseField(second, "autumn-ridge");
const excluded = new CourseField(second, "autumn-ridge", true);
assert.deepEqual(ordinary.hole, excluded.hole);
const counts = { near: 0, far: 0, trap: 0, unchanged: 0 };
for (let z = -610; z < 5; z++) {
  for (let x = -50; x <= 110; x++) {
    const a = before.sampleHeight(x, z), b = after.sampleHeight(x, z);
    assert.ok(Number.isFinite(b));
    if (z % 10 === 0 && x % 10 === 0)
      assert.equal(ordinary.sampleHeight(x, z), excluded.sampleHeight(x, z));
    if (a === b) { counts.unchanged++; continue; }
    assert.equal(a < before.waterLevel, b < after.waterLevel, 'water crossing at ' + [x, z]);
    if (z < -90 && z > -223) {
      counts[z > -150 ? "near" : "far"]++;
      assert.equal(after.sampleSurface(x, z), before.sampleSurface(x, z));
    } else {
      assert.ok(z > -590 && z < -510, 'outside study at ' + [x, z]);
      assert.notEqual(before.sampleSurface(x, z), "green");
      counts.trap++;
    }
  }
}
assert.ok(counts.near && counts.far && counts.trap);
console.log(counts);

const { naturalStand, scanFamily } = await import(F + "nativeStand.ts");
const input = [0.19, 0.23, 0.28, 0.34, 0.47].flatMap((ratio, x) =>
  [false, true].map(conifer => ({ x, z: -129, conifer, height: 22, crownRadius: ratio * 22 })));
const copy = structuredClone(input);
const adjusted = naturalStand(input);
assert.deepEqual(input, copy);
assert.equal(adjusted.length, input.length);
for (const [i, tree] of adjusted.entries()) {
  assert.equal(tree.x, input[i].x);
  assert.equal(tree.z, input[i].z);
  assert.ok(tree.height > 0 && tree.height <= input[i].height);
  assert.ok(tree.crownRadius > 0 && tree.crownRadius <= input[i].crownRadius + 1e-8);
  assert.equal(scanFamily(tree.crownRadius, tree.height, tree.conifer) === "spruce", tree.conifer);
}
