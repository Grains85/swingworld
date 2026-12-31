import assert from "node:assert/strict";
import {registerHooks} from "node:module";
registerHooks({
  resolve(id, context, next) {
    return next(id.startsWith(".") && !/\.\w+$/.test(id) ? id + ".ts" : id, context);
  },
});
const root = "../src/modes/fantasy/course/";
const {CourseField} = await import(root + "courseTerrain.ts");
const {AUTUMN_RIDGE_HOLES: holes} = await import(root + "realCourses/autumnRidge.ts");
const {ridgeTraps, ridgeCanopy} = await import(root + "ridgeStudio.ts");
const original = new CourseField(holes[0], "autumn-ridge");
const study = new CourseField(holes[0], "autumn-ridge", "studio");
assert.equal(study.hole.bunkers.length, original.hole.bunkers.length + 2);
assert.equal(new CourseField(holes[1], "autumn-ridge", "studio").ridgeStudy, false);
for (const b of ridgeTraps) {
  assert.equal(study.sampleSurface(b.x, b.z), "bunker");
  assert.ok(study.sampleHeight(b.x, b.z) > study.waterLevel);
  assert.ok(!original.hole.bunkers.includes(b));
}
// The new peninsula is playable turf between two connected arms of sand.
const left = ridgeTraps[0];
function trapSample(u, v) {
  const x = u * left.rx, z = v * left.rz;
  const c = Math.cos(left.rot), s = Math.sin(left.rot);
  return study.sampleSurface(left.x + c*x - s*z, left.z + s*x + c*z);
}
assert.notEqual(trapSample(0.13, -0.55), "bunker");
assert.equal(trapSample(-0.49, -0.55), "bunker");
assert.equal(trapSample(0.61, -0.55), "bunker");
assert.equal(trapSample(0.13, 0.15), "bunker");
for (const t of ridgeCanopy) {
  assert.ok(study.sampleHeight(t.x,t.z) > study.waterLevel);
  assert.ok(Math.hypot(t.x-22.78833,t.z+98.1854) > t.crownRadius+10);
}
for (const [x,z] of [[22.78833,-98.1854], [0,-575.5], [0,0]]) {
  assert.equal(study.sampleHeight(x,z), original.sampleHeight(x,z));
}
for(let x=-30;x<=110;x+=1) for(let q=104;q<396;q+=1) {
  assert.ok(Number.isFinite(study.sampleHeight(x,-q)));
}
const right = ridgeTraps[1];
function rightLie(v) {
  const x = -0.17 * right.rx, z = v * right.rz;
  return study.sampleSurface(right.x + Math.cos(right.rot)*x - Math.sin(right.rot)*z,
                             right.z + Math.sin(right.rot)*x + Math.cos(right.rot)*z);
}
assert.equal(rightLie(0.55), "bunker");
assert.notEqual(rightLie(0.86), "bunker");
assert.equal(rightLie(-0.86), "bunker");
const {naturalStand} = await import(root + "nativeStand.ts");
const grove = [-177, -197, -209].map(z => ({x: 105, z, height: 32, crownRadius: 4, conifer: true}));
const changed = naturalStand(grove);
for (const [i, t] of changed.entries()) {
  assert.equal(t.conifer, false);
  assert.equal(t.x, grove[i].x);
  assert.equal(t.z, grove[i].z);
  assert.ok(t.crownRadius <= grove[i].crownRadius && t.height <= grove[i].height);
}
assert.ok(changed[2].height > changed[0].height);
assert.equal(naturalStand([{...grove[0],trunkRadius:0.23}])[0].conifer,true);
console.log("Ridge study terrain, tee, pin, shore trees and sand checks passed");
