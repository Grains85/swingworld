// HQ putting green grid (hqPuttGrid.ts): camera-space near-plane clipping for the zoom camera,
// and calm slope beads (at most one per grid segment, fading with distance).
// Run: node --experimental-strip-types server/puttGridTest.mjs
import assert from "node:assert/strict";
import { registerHooks } from "node:module";

registerHooks({
  resolve(id, context, next) {
    return next(id.startsWith(".") && !/\.\w+$/.test(id) ? id + ".ts" : id, context);
  },
});

const G = await import("../src/modes/fantasy/course/hqPuttGrid.ts");
const { clipSegmentNear, beadsPerSegment, beadDistanceFade, lineDistanceFade, slopeColor, GRID_NEAR_M, FLAT_GRADE } = G;

let passed = 0;
const ok = (name, fn) => {
  fn();
  passed++;
  console.log("ok  " + name);
};

ok("near plane is 0.35 m in front of the eye", () => {
  assert.equal(GRID_NEAR_M, 0.35);
});

ok("a segment wholly in front is kept as is", () => {
  assert.deepEqual(clipSegmentNear(5, 9), [0, 1]);
});

ok("a segment wholly on or behind the near plane is skipped", () => {
  assert.equal(clipSegmentNear(-3, 0.2), null);
  assert.equal(clipSegmentNear(0.35, -1), null);
  assert.equal(clipSegmentNear(-10, -2), null);
});

ok("the end behind the near plane is clipped onto zCam = 0.35", () => {
  // A in front at 2.35, B behind at -1.65: plane is halfway
  const [t0, t1] = clipSegmentNear(2.35, -1.65);
  assert.equal(t0, 0);
  assert.ok(Math.abs(t1 - 0.5) < 1e-9, "clip at t=0.5, got " + t1);
  const z = 2.35 + (-1.65 - 2.35) * t1;
  assert.ok(Math.abs(z - 0.35) < 1e-9);
  // A behind, B in front
  const [u0, u1] = clipSegmentNear(-1.65, 2.35);
  assert.ok(Math.abs(u0 - 0.5) < 1e-9);
  assert.equal(u1, 1);
});

ok("clipped endpoints never sit behind the near plane, even across the camera", () => {
  for (let za = -20; za <= 20; za += 0.37) {
    for (let zb = -20; zb <= 20; zb += 0.41) {
      const c = clipSegmentNear(za, zb);
      if (!c) continue;
      for (const t of c) {
        const z = za + (zb - za) * t;
        assert.ok(z >= GRID_NEAR_M - 1e-9, `depth ${z} for ${za}..${zb}`);
      }
    }
  }
});

ok("at most one bead per grid segment, none on dead-flat ground (< 0.35 %)", () => {
  assert.equal(FLAT_GRADE, 0.0035);
  assert.equal(beadsPerSegment(0), 0);
  assert.equal(beadsPerSegment(0.003), 0);
  assert.equal(beadsPerSegment(-0.0034), 0);
  for (const g of [0.0036, 0.01, 0.03, 0.05, 0.08, 0.15, -0.06]) assert.equal(beadsPerSegment(g), 1, "grade " + g);
});

ok("beads fade smoothly with distance: full to 12 m, gone by ~17 m", () => {
  assert.equal(beadDistanceFade(3), 1);
  assert.equal(beadDistanceFade(12), 1);
  const mid = beadDistanceFade(14.5);
  assert.ok(mid > 0.3 && mid < 0.7, "mid fade " + mid);
  assert.ok(beadDistanceFade(16) < mid);
  assert.equal(beadDistanceFade(17), 0);
  assert.equal(beadDistanceFade(40), 0);
  let prev = 1;
  for (let d = 0; d < 25; d += 0.25) {
    const f = beadDistanceFade(d);
    assert.ok(f <= prev + 1e-12, "monotone");
    prev = f;
  }
});

ok("grid lines soften with distance but stay readable", () => {
  assert.equal(lineDistanceFade(5), 1);
  assert.ok(lineDistanceFade(25) < 1 && lineDistanceFade(25) >= 0.38);
  assert.ok(lineDistanceFade(200) >= 0.38);
});

ok("slope colours stay soft: pearl-white on gentle ground, warm coral (never neon red) when steep", () => {
  const flat = slopeColor(0.002);
  assert.ok(flat.every((c) => c > 0.85), "pearl " + flat);
  const steep = slopeColor(0.09);
  assert.ok(steep[1] > 0.4 && steep[2] > 0.3, "soft coral, not neon " + steep);
  for (const g of [0, 0.01, 0.02, 0.04, 0.06, 0.1]) for (const c of slopeColor(g)) assert.ok(c >= 0 && c <= 1);
});

console.log(`\n${passed} putt grid tests passed`);
