// Range turf: carry stays with the launch-monitor flight, and the ball stops
// after a GSPro-like run instead of rolling on like the old minigame ball.
import assert from "node:assert/strict";
import { registerHooks } from "node:module";

registerHooks({
  resolve(id, context, next) {
    return next(id.startsWith(".") && !/\.\w+$/.test(id) ? id + ".ts" : id, context);
  },
});

const { simulateRangeShot } = await import("../src/physics/rangeFlight.ts");
const { simulateCarry } = await import("../src/physics/golfBall.ts");

const iron = simulateRangeShot({
  ballSpeedMs: 50.083,
  launchAngle: (13.9 * Math.PI) / 180,
  direction: (-2.2 * Math.PI) / 180,
  backspinRpm: 4115,
  sidespinRpm: -230,
});
const ironCarry = simulateCarry({
  ballSpeedMs: 50.083,
  launchAngle: (13.9 * Math.PI) / 180,
  backspinRpm: 4115,
  sidespinRpm: -230,
});
assert.ok(Math.abs(iron.carry - 146.6) < 4, `ProTee iron carry ${iron.carry.toFixed(1)} m`);
assert.ok(Math.abs(iron.carry - ironCarry.carry) < 3, `range carry ${iron.carry.toFixed(1)} vs flight ${ironCarry.carry.toFixed(1)}`);
assert.ok(iron.total - iron.carry > 4 && iron.total - iron.carry < 28, `iron run ${(iron.total - iron.carry).toFixed(1)} m`);
assert.ok(iron.total < 175, `iron total ${iron.total.toFixed(1)} m, the old range ball ran past 190`);
assert.ok(iron.flightTime < 12, `iron stopped in ${iron.flightTime.toFixed(1)} s`);

const low = simulateRangeShot({
  ballSpeedMs: 46.8,
  launchAngle: (6.3 * Math.PI) / 180,
  direction: (10.7 * Math.PI) / 180,
  backspinRpm: 2607,
  sidespinRpm: 6789 * 0.42,
});
assert.ok(low.carry > 70 && low.carry < 85, `low shot carry ${low.carry.toFixed(1)} m`);
assert.ok(low.total < 175, `low shot total ${low.total.toFixed(1)} m`);
assert.ok(low.flightTime < 14, `low shot stopped in ${low.flightTime.toFixed(1)} s`);

const wedge = simulateRangeShot({
  ballSpeedMs: 32,
  launchAngle: (28 * Math.PI) / 180,
  backspinRpm: 8000,
});
assert.ok(Math.abs(wedge.total - wedge.carry) < 8, `wedge run ${(wedge.total - wedge.carry).toFixed(1)} m`);

console.log(
  JSON.stringify(
    {
      ironCarryM: Number(iron.carry.toFixed(1)),
      ironTotalM: Number(iron.total.toFixed(1)),
      lowCarryM: Number(low.carry.toFixed(1)),
      lowTotalM: Number(low.total.toFixed(1)),
      wedgeRunM: Number((wedge.total - wedge.carry).toFixed(1)),
    },
    null,
    2,
  ),
);
console.log("rangeFlightTest PASS");
