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
const study = new CourseField(holes[0], "autumn-ridge", true);
assert.equal(study.hole.bunkers.length, original.hole.bunkers.length + 2);
assert.equal(new CourseField(holes[1], "autumn-ridge", true).ridgeStudy, false);
for (const b of ridgeTraps) {
  assert.equal(study.sampleSurface(b.x, b.z), "bunker");
  assert.ok(study.sampleHeight(b.x, b.z) > study.waterLevel);
  assert.ok(!original.hole.bunkers.includes(b));
}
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
console.log("Ridge study terrain, tee, pin, shore trees and sand checks passed");
