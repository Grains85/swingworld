// Automated validator for the 100-Course Architecture & Hole-Uniqueness Rulebook.
// Run: node --experimental-strip-types server/courseArchitectureTest.mjs
import assert from "node:assert/strict";
import { registerHooks } from "node:module";

registerHooks({
  resolve(id, context, next) {
    const hasExt = id.endsWith(".ts") || id.endsWith(".mjs") || id.endsWith(".js");
    return next(id.startsWith(".") && !hasExt ? id + ".ts" : id, context);
  },
});

const { AUTUMN_RIDGE_HOLES } = await import("../src/modes/fantasy/course/realCourses/autumnRidge.ts");
const { CLIFF_COAST_HOLES } = await import("../src/modes/fantasy/course/realCourses/cliffCoast.ts");
const { OLD_HEATH_HOLES } = await import("../src/modes/fantasy/course/realCourses/oldHeath.ts");
const { validateCourseArchitecture } = await import("../src/modes/fantasy/course/courseArchitecture.ts");
const { CourseField } = await import("../src/modes/fantasy/course/courseTerrain.ts");

// 1. Validate Höstparken (autumn-ridge) against all 100-course uniqueness & architectural rules
const res = validateCourseArchitecture("autumn-ridge", AUTUMN_RIDGE_HOLES, { enforceAdventure: true });
if (!res.ok) {
  console.error("Architecture validation errors:", res.errors);
}
assert.equal(res.ok, true, "autumn-ridge must pass validateCourseArchitecture");
assert.ok(res.summary.distinctZones.length >= 4, "autumn-ridge spans >= 4 distinct zones");
assert.ok(res.summary.openVistaHoles >= 4, "autumn-ridge has >= 4 open-vista holes");
assert.ok(res.summary.framedHoles >= 4, "autumn-ridge has >= 4 framed holes");
assert.ok(res.summary.clubhouseHoles.includes(9) && res.summary.clubhouseHoles.includes(18), "clubhouse overlooks Holes 9 and 18");
assert.ok(res.summary.graniteHoles.length >= 5, "granite ridge outcrops on >= 5 holes");

// 2. Verify every putting green stays <= 5% slope
let worstSlope = 0;
let worstHole = 0;
for (const h of AUTUMN_RIDGE_HOLES) {
  const field = new CourseField(h, "autumn-ridge");
  const [gx, gz] = h.greenPos;
  const r = h.greenRadius * 0.92;
  for (let dx = -r; dx <= r; dx += 1.5) {
    for (let dz = -r; dz <= r; dz += 1.5) {
      if (dx * dx + dz * dz > r * r) continue;
      const x = gx + dx;
      const z = gz + dz;
      const hx = field.sampleHeight(x + 0.5, z) - field.sampleHeight(x - 0.5, z);
      const hz = field.sampleHeight(x, z + 0.5) - field.sampleHeight(x, z - 0.5);
      const slopePct = Math.hypot(hx, hz) * 100;
      if (slopePct > worstSlope) {
        worstSlope = slopePct;
        worstHole = h.holeNumber;
      }
      assert.ok(slopePct <= 5.2, "autumn-ridge H" + h.holeNumber + " green slope " + slopePct.toFixed(2) + "% exceeds 5.2%");
    }
  }
}

// 3. Negative tests: ensure rulebook catches duplicate consecutive zones/stories & 3 identical doglegs
const badDup = structuredClone(AUTUMN_RIDGE_HOLES);
badDup[1].arch = { ...badDup[0].arch };
const badDupRes = validateCourseArchitecture("bad-dup", badDup);
assert.equal(badDupRes.ok, false, "must reject consecutive identical (zone, elevationStory)");

const badDog = structuredClone(AUTUMN_RIDGE_HOLES);
badDog[0].waypoints = [[0, 0], [45, -200], [0, -500]];
badDog[1].waypoints = [[0, 0], [45, -200], [0, -430]];
badDog[2].waypoints = [[0, 0], [45, -180], [0, -360]];
const badDogRes = validateCourseArchitecture("bad-dog", badDog);
assert.equal(badDogRes.ok, false, "must reject 3 consecutive identical doglegs");

assert.ok(res.summary.elevatedDropHoles.length >= 3, "must have >= 3 elevated tee-drop holes");
assert.ok(res.summary.uphillClimbHoles.length >= 3, "must have >= 3 uphill climb holes");
assert.ok(res.summary.avgHillAmplitude >= 4.2, "avgHillAmplitude must be >= 4.2m");
assert.ok(res.summary.distinctFeatures.length >= 6, "must have >= 6 distinct SignatureFeatures");

// Negative test: pancake-flat course must be rejected
const badFlat = structuredClone(AUTUMN_RIDGE_HOLES).map((h) => ({ ...h, teeElevation: 5, greenElevation: 5, hillAmplitude: 1.5, mounds: [] }));
const badFlatRes = validateCourseArchitecture("bad-flat", badFlat);
assert.equal(badFlatRes.ok, false, "must reject pancake-flat course");

for (const [cid, list] of [["cliff-coast", CLIFF_COAST_HOLES], ["old-heath", OLD_HEATH_HOLES]]) {
  const cr = validateCourseArchitecture(cid, list, { enforceAdventure: true });
  if (!cr.ok) console.error(cid + " errors:", cr.errors);
  assert.equal(cr.ok, true, cid + " must pass validateCourseArchitecture with adventure rules");
  for (const h of list) {
    const field = new CourseField(h, cid);
    const [gx, gz] = h.greenPos;
    const r = h.greenRadius * 0.92;
    for (let dx = -r; dx <= r; dx += 1.5) {
      for (let dz = -r; dz <= r; dz += 1.5) {
        if (dx * dx + dz * dz > r * r) continue;
        const x = gx + dx, z = gz + dz;
        const slopePct = Math.hypot(field.sampleHeight(x + 0.5, z) - field.sampleHeight(x - 0.5, z), field.sampleHeight(x, z + 0.5) - field.sampleHeight(x, z - 0.5)) * 100;
        assert.ok(slopePct <= 5.2, cid + " H" + h.holeNumber + " green slope " + slopePct.toFixed(2) + "% exceeds 5.2%");
      }
    }
  }
  console.log(cid + " OK: " + cr.summary.crossWaterHoles.length + " cross-water, " + cr.summary.bridgeHoles.length + " bridges, " + cr.summary.strategicTreeHoles.length + " strategic trees, " + cr.summary.sharpDoglegHoles.length + " sharp doglegs, " + cr.summary.elevatedDropHoles.length + " drops, " + cr.summary.uphillClimbHoles.length + " climbs");
}
console.log(
  "courseArchitectureTest OK: autumn-ridge passes all 100-course uniqueness rules (" +
    res.summary.distinctZones.length + " zones: " + res.summary.distinctZones.join(", ") + "; " +
    res.summary.openVistaHoles + " open vistas, " + res.summary.framedHoles + " framed, clubhouse on H" +
    res.summary.clubhouseHoles.join("/H") + ", granite on " + res.summary.graniteHoles.length +
    " holes, max green slope " + worstSlope.toFixed(2) + "% on H" + worstHole + ")"
);
