import assert from "node:assert/strict";
import { registerHooks } from "node:module";

registerHooks({
  resolve(id, context, next) {
    return next(id.startsWith(".") && !/\.\w+$/.test(id) ? id + ".ts" : id, context);
  },
});

const { distanceToSegment2D, formatPinBeacon, resolvePointerFallback } = await import("../src/modes/fantasy/course/pointerTarget.ts");
const { CourseField } = await import("../src/modes/fantasy/course/courseTerrain.ts");
const { AUTUMN_RIDGE_HOLES } = await import("../src/modes/fantasy/AutumnRidgeMode.ts");
const { buildHqHole } = await import("../src/modes/fantasy/course/hq/hqHole.ts");

// 1. Flagstick 2D segment distance
assert.equal(distanceToSegment2D(500, 300, 500, 340, 500, 260), 0);
assert.ok(distanceToSegment2D(515, 290, 500, 340, 500, 260) <= 32, 'click near flag should snap');
assert.ok(distanceToSegment2D(620, 290, 500, 340, 500, 260) > 32, 'click far from flag should not snap');

// 2. Horizon / upward ray fallback never returns null and stays within hole distance
const ball = { x: 0, y: 2, z: 0 };
const cam = { x: 0, y: 3.8, z: 5 };
const flat = () => 2;
const upward = resolvePointerFallback(cam, { x: 0, y: 0.08, z: -1 }, ball, 234, flat);
assert.ok(upward, 'upward ray into sky/trees must produce a fallback target');
assert.ok(Math.abs(Math.hypot(upward.x - ball.x, upward.z - ball.z) - 234) < 1, 'fallback along horizon should use pin distance');

// Shallow grazing ray that would hit plane 1800 m away must be clamped
const grazing = resolvePointerFallback(cam, { x: 0, y: -0.001, z: -1 }, ball, 180, flat);
assert.ok(grazing, 'grazing ray must produce a target');
assert.ok(Math.hypot(grazing.x - ball.x, grazing.z - ball.z) <= 260, 'grazing ray must not overshoot to 1800 m');

// Normal downward click hits exact plane point
const normal = resolvePointerFallback(cam, { x: 0, y: -0.04, z: -1 }, ball, 200, flat);
assert.ok(normal, 'normal downward ray must hit plane');
const normalDist = Math.hypot(normal.x - ball.x, normal.z - ball.z);
assert.ok(normalDist > 30 && normalDist < 60, `expected ~40 m hit, got ${normalDist}`);

// 3. Pin beacon formatting (coarse vs fine < 20 m)
assert.deepEqual(formatPinBeacon(234.4, 6.8, true), { distText: "234m", elevDir: 1, elevText: "7m" });
assert.deepEqual(formatPinBeacon(142.2, -3.1, false), { distText: "142m", elevDir: -1, elevText: "3m" });
assert.deepEqual(formatPinBeacon(6.94, 0.14, true), { distText: "6,9m", elevDir: 1, elevText: "14cm" });
assert.deepEqual(formatPinBeacon(6.94, -0.14, false), { distText: "6.9m", elevDir: -1, elevText: "14cm" });

// 4. buildHqHole includes forward tees + extra active Orange tee
const field = new CourseField(AUTUMN_RIDGE_HOLES[14], "autumn-ridge");
const buf = buildHqHole(field, 'autumn-ridge/15/autumn/day/orange', {
  autumn: true,
  timeOfDay: 'day',
  sun: { x: 0.4, y: 0.6, z: 0.4 },
  extraTees: [{ id: 'orange', x: 10, y: field.sampleHeight(10, -200), z: -200, heading: 0, ahead: 0 }],
});
const jsonLen = new DataView(buf).getUint32(4, true);
const head = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 8, jsonLen)));
assert.ok(Array.isArray(head.tees) && head.tees.length >= 1, 'SWHQ packet must include forward/active tees');
assert.ok(head.tees.some((t) => t.id === 'orange'), 'SWHQ packet must include extra Orange tee');
console.log("pointerTargetTest: ALL PASS (" + head.tees.length + " tees in Hole 15 SWHQ packet)");
