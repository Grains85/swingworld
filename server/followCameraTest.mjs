import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import {
  FOLLOW_PRESETS,
  FollowTracker,
  computeFollowBlend,
  smoothstep,
} from "../src/core/followCamera.ts";

let passed = 0;
function test(name, fn) {
  fn();
  passed += 1;
  console.log("  OK  " + name);
}

console.log("Follow Camera Tests:");

test("smoothstep boundary and midpoint values", () => {
  assert.equal(smoothstep(0, 1, -0.5), 0);
  assert.equal(smoothstep(0, 1, 0), 0);
  assert.equal(smoothstep(0, 1, 0.5), 0.5);
  assert.equal(smoothstep(0, 1, 1), 1);
  assert.equal(smoothstep(0, 1, 2), 1);
});

test("all presets have valid calm hold and distance ranges", () => {
  for (const [name, cfg] of Object.entries(FOLLOW_PRESETS)) {
    assert.ok(cfg.holdSeconds >= 0.45, name + " holdSeconds >= 0.45");
    assert.ok(cfg.rampSeconds >= 0.6, name + " rampSeconds >= 0.6");
    assert.ok(cfg.minDistance > 0, name + " minDistance > 0");
    assert.ok(cfg.fullFollowDistance > cfg.minDistance, name + " fullFollowDistance > minDistance");
  }
});

test("stays strictly 0 during tee hold even on a fast 60 m/s drive", () => {
  const cfg = FOLLOW_PRESETS.longRange;
  assert.equal(computeFollowBlend(0, 0, cfg), 0);
  assert.equal(computeFollowBlend(0.3, 18, cfg), 0);
  assert.equal(computeFollowBlend(0.6, 36, cfg), 0);
  assert.equal(computeFollowBlend(cfg.holdSeconds, 60, cfg), 0);
});

test("stays strictly 0 on short chips/putts under minDistance even after 5 seconds", () => {
  const cfg = FOLLOW_PRESETS.longRange;
  assert.equal(computeFollowBlend(5.0, 0, cfg), 0);
  assert.equal(computeFollowBlend(5.0, 8, cfg), 0);
  assert.equal(computeFollowBlend(5.0, cfg.minDistance, cfg), 0);
});

test("medium chip gently drifts without snapping to full chase", () => {
  const cfg = FOLLOW_PRESETS.longRange;
  const chipBlend = computeFollowBlend(3.0, 25, cfg);
  assert.ok(chipBlend > 0.05 && chipBlend < 0.25, "expected gentle drift, got " + chipBlend);
});

test("ramps smoothly from 0 to 1 at 60 Hz with no sudden jumps across all presets", () => {
  const dt = 1 / 60;
  for (const [name, cfg] of Object.entries(FOLLOW_PRESETS)) {
    let prev = 0;
    let maxDelta = 0;
    for (let i = 1; i <= 240; i++) {
      const t = i * dt;
      const dist = t * 35; // 35 m/s ball
      const b = computeFollowBlend(t, dist, cfg);
      assert.ok(b >= prev - 1e-12, name + " monotonic");
      assert.ok(b >= 0 && b <= 1, name + " in [0,1]");
      const d = b - prev;
      if (d > maxDelta) maxDelta = d;
      prev = b;
    }
    assert.equal(prev, 1, name + " reaches full follow");
    assert.ok(maxDelta < 0.05, name + " smooth per-frame delta (" + maxDelta.toFixed(4) + " < 0.05)");
  }
});

test("FollowTracker prevents camera yank-back on wall rebound and resets cleanly", () => {
  const tracker = new FollowTracker(FOLLOW_PRESETS.longRange);
  let b = 0;
  // Fly out to 60m over 2.0s
  for (let i = 0; i < 120; i++) {
    b = tracker.step(1 / 60, (i + 1) * 0.5);
  }
  assert.ok(b > 0.9, "reached near full follow: " + b);
  const peak = b;

  // Ball rebounds off stone wall back toward tee (distance drops to 10m)
  const afterRebound = tracker.step(1 / 60, 10);
  assert.ok(afterRebound >= peak, "blend must not drop on rebound");

  // Reset for next shot
  tracker.reset();
  assert.equal(tracker.blend, 0);
  assert.equal(tracker.flightTime, 0);
  assert.equal(tracker.step(0.2, 12), 0);
});

test("after the hole is finished (gimme / holed) the camera stays at the green, not back at the shot origin", async () => {
  const src = await readFile(new URL("../src/modes/fantasy/course/courseEngine.ts", import.meta.url), "utf8");
  const holed = src.slice(src.indexOf("private handleHoled("), src.indexOf("private holdCameraAtFinish("));
  const allHoledBranch = holed.slice(holed.indexOf("if (allHoled)"), holed.indexOf("} else {", holed.indexOf("if (allHoled)")));
  assert.ok(allHoledBranch.includes("this.holdCameraAtFinish()"), "handleHoled holds the camera at the finish when everyone has holed");
  const hold = src.slice(src.indexOf("private holdCameraAtFinish("));
  const body = hold.slice(0, hold.indexOf("\n  }"));
  assert.ok(body.includes("this.camTargetPos.copy(this.camera.position)"), "camera target becomes where the camera is now (the landing view)");
  assert.ok(body.includes("this.field.pinPos"), "the held view looks at the cup");
  assert.ok(!body.includes("shotStartPos"), "never targets the shot origin");
});


console.log("\nAll " + passed + " follow camera tests passed.");
