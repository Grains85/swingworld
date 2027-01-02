// Tee-shot preview in Round Settings (teeShotPreview.ts): the badge facts (par, tee distance,
// landscape zone) and the tee camera pose for every hole of every course, from every tee.
// Run: node --experimental-strip-types server/roundSettingsPreviewTest.mjs
import assert from "node:assert/strict";
import { registerHooks } from "node:module";

registerHooks({
  resolve(id, context, next) {
    return next(id.startsWith(".") && !/\.\w+$/.test(id) ? id + ".ts" : id, context);
  },
});

const P = await import("../src/ui/teeShotPreview.ts");
const { setRoundSetup } = await import("../src/modes/fantasy/course/roundSetup.ts");
const { teeSpot } = await import("../src/modes/fantasy/course/courseTees.ts");
const { smartAimHeading } = await import("../src/modes/fantasy/course/smartAim.ts");

const courses = [
  "autumn-ridge", "cliff-coast", "old-heath", "wind-gate", "block-kingdom", "magic-golf", "dino-safari", "pirate-island",
  "block-valley", "zombie-garden", "giant-garden", "horse-golf", "robot-golf", "space-hop", "candy-land",
];

let checked = 0;
const zonesSeen = new Set();
for (const id of courses) {
  const holes = P.previewCourseHoles(id);
  assert.ok(holes && holes.length > 0, `${id}: holes known`);
  for (const tee of ["white", "yellow", "blue", "red"]) {
    setRoundSetup({ tee });
    for (let n = 1; n <= holes.length; n++) {
      const m = P.teePreviewMeta(id, n);
      assert.ok(m, `${id} hole ${n}: meta`);
      assert.equal(m.holeNumber, n);
      assert.equal(m.holeCount, holes.length);
      assert.ok([3, 4, 5].includes(m.par), `${id} ${n}: par ${m.par}`);
      assert.equal(m.teeId, tee, `${id} ${n}: tee follows the round setting`);
      const field = P.previewField(id, n);
      const spot = teeSpot(field, tee);
      assert.equal(m.lengthM, Math.round(spot.lengthM), `${id} ${n} ${tee}: distance from the chosen tee`);
      assert.ok(m.lengthM > 20 && m.lengthM < 800, `${id} ${n}: sane length ${m.lengthM}`);
      assert.ok(Math.abs(m.tee.x - spot.x) < 1e-6 && Math.abs(m.tee.z - spot.z) < 1e-6);
      assert.ok(Math.abs(m.heading - smartAimHeading(field, spot.x, spot.z, field.hole.par)) < 1e-9, "smart aim heading");
      assert.ok(m.zoneSv && m.zoneEn, "zone label");
      if (id === "autumn-ridge") zonesSeen.add(m.zone);

      for (const aspect of [16 / 9, 4 / 3]) {
        const pose = P.teeCameraPose(field, m.tee.x, m.tee.z, aspect);
        for (const v of [...pose.cam, ...pose.look, ...pose.ball]) assert.ok(Number.isFinite(v), `${id} ${n}: finite pose`);
        const back = Math.hypot(pose.cam[0] - m.tee.x, pose.cam[2] - m.tee.z);
        assert.ok(back >= 2.5 && back <= 7, `${id} ${n}: camera ${back.toFixed(2)} m behind the tee`);
        // behind the ball: opposite the aim direction
        const bx = pose.cam[0] - m.tee.x, bz = pose.cam[2] - m.tee.z;
        const dot = bx * Math.sin(pose.heading) + bz * -Math.cos(pose.heading);
        assert.ok(dot < 0, `${id} ${n}: camera stands behind the tee`);
        const groundCam = field.sampleHeight(pose.cam[0], pose.cam[2]);
        assert.ok(pose.cam[1] >= Math.min(groundCam, field.waterLevel) + 1.0 || pose.cam[1] >= groundCam + 1.0, `${id} ${n}: camera above ground`);
        assert.ok(pose.cam[1] > pose.ball[1] + 0.8, `${id} ${n}: eye over the ball`);
        // looks ahead of the ball
        const lx = pose.look[0] - m.tee.x, lz = pose.look[2] - m.tee.z;
        assert.ok(lx * Math.sin(pose.heading) + lz * -Math.cos(pose.heading) > 5, `${id} ${n}: looks down the hole`);
      }
      checked++;
    }
  }
  assert.equal(P.teePreviewMeta(id, 0), null);
  assert.equal(P.teePreviewMeta(id, holes.length + 1), null);
}
assert.equal(P.previewCourseHoles("driving-range"), null);
assert.ok(zonesSeen.size >= 3, `Höstparken shows several landscape zones (${[...zonesSeen].join(", ")})`);

// forward tees are shorter than the back tee
setRoundSetup({ tee: "white" });
const white = P.teePreviewMeta("autumn-ridge", 6).lengthM;
setRoundSetup({ tee: "red" });
const red = P.teePreviewMeta("autumn-ridge", 6).lengthM;
assert.ok(red < white, `red tee shorter (${red} < ${white})`);

console.log(`roundSettingsPreviewTest: ${checked} hole/tee combinations across ${courses.length} courses OK; Höstparken zones: ${[...zonesSeen].join(", ")}`);
