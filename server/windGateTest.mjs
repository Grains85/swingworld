import assert from "node:assert/strict";
import { registerHooks } from "node:module";
registerHooks({
  resolve(id, context, next) {
    return next(id.startsWith(".") && !/\.\w+$/.test(id) ? id + ".ts" : id, context);
  },
});
const { SKY_HOLES, shelfSupports } = await import("../src/modes/fantasy/course/skyIslands.ts");
const { CourseField } = await import("../src/modes/fantasy/course/courseTerrain.ts");
const { teeSpot, TEE_IDS } = await import("../src/modes/fantasy/course/courseTees.ts");
const field = new CourseField(SKY_HOLES[0], "magic-golf");
for (const id of TEE_IDS) {
  const {x,z} = teeSpot(field, id);
  console.log(id, x,z,field.sampleHeight(x,z),field.sampleSurface(x,z));
  assert.ok(field.sampleHeight(x,z)>48);
  assert.notEqual(field.sampleSurface(x,z),"water");
}
for (const [x,z] of [[-24,-150],[68,-195],[0,-300]]) {
  console.log(x,z,field.sampleSurface(x,z),field.sampleHeight(x,z));
  assert.notEqual(field.sampleSurface(x,z),"water");
}
for (const [x,z] of [[0,-54],[0,-84],[0,-223]]) {
  assert.equal(field.sampleSurface(x,z),"water");
  assert.ok(field.sampleHeight(x,z)<0);
}
assert.equal(field.sampleSurface(0,-300),"green");
assert.equal(field.sampleSurface(68,-195),"fairway");
for (let z=field.bounds.minZ; z<=field.bounds.maxZ; z++) {
  for (const x of [field.bounds.minX,field.bounds.maxX])
    assert.ok(field.sampleHeight(x,z)<0, "an island intersects the outer skirt");
}
for (let z = -41; z >= -195; z--) assert.equal(shelfSupports(-(68/195)*z,z), false);
