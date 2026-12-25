import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { createBallState, simulateCarry, stepBall } from "../src/physics/golfBall.ts";
import { angleFromPath, launchFromPath, launchFromShot } from "../src/physics/launch.ts";
import { parseRoundDocument } from "./gsproParse.ts";
import { readDirection } from "./direction.ts";

const driver = simulateCarry({
  ballSpeedMs: 72,
  launchAngle: (11 * Math.PI) / 180,
  backspinRpm: 2600,
});
assert.ok(driver.carry > 170 && driver.carry < 270, `driver carry ${driver.carry}`);
assert.ok(driver.apex > 18 && driver.apex < 45, `driver apex ${driver.apex}`);
assert.ok(driver.flightTime > 4.5 && driver.flightTime < 7.6, `driver time ${driver.flightTime}`);

const noSpin = simulateCarry({
  ballSpeedMs: 72,
  launchAngle: (11 * Math.PI) / 180,
  backspinRpm: 0,
});
assert.ok(driver.apex > noSpin.apex + 2, "backspin should lift the drive");
assert.ok(driver.carry > noSpin.carry, "backspin should carry the drive farther than a knuckleball");
assert.ok(noSpin.carry < 72 * 72 * Math.sin(2 * ((11 * Math.PI) / 180)) / 9.80665, "drag must shorten a no-spin drive");

const chip = simulateCarry({
  ballSpeedMs: 18,
  launchAngle: (24 * Math.PI) / 180,
  backspinRpm: 4200,
});
assert.ok(chip.carry < driver.carry * 0.45, `chip carry ${chip.carry}`);
assert.ok(chip.carry > 8, `chip carry ${chip.carry}`);

const proteeIron = simulateCarry({
  ballSpeedMs: 50.083,
  launchAngle: (13.9 * Math.PI) / 180,
  backspinRpm: 4115,
  sidespinRpm: -230,
});
assert.ok(proteeIron.carry > 140 && proteeIron.carry < 152, `ProTee 50.1 m/s carry ${proteeIron.carry}`);

const slow = simulateCarry({
  ballSpeedMs: 36,
  launchAngle: (14 * Math.PI) / 180,
  backspinRpm: 3500,
});
const fast = simulateCarry({
  ballSpeedMs: 54,
  launchAngle: (14 * Math.PI) / 180,
  backspinRpm: 3500,
});
assert.ok(fast.carry > slow.carry + 20, "higher ball speed must fly farther");

const left = simulateCarry({
  ballSpeedMs: 28,
  launchAngle: (16 * Math.PI) / 180,
  direction: -0.4,
  backspinRpm: 3000,
});
assert.ok(left.landing.x < -2, `left shot landed at x=${left.landing.x}`);

const putt = createBallState({ x: 0, y: 0.021335, z: 0 }, 4.2, 0.01, 0, 200, 0);
assert.equal(putt.airborne, false);
let puttTime = 0;
while (puttTime < 8) {
  const result = stepBall(putt, 1 / 60, 0.021335);
  puttTime += 1 / 60;
  assert.ok(putt.pos.y <= 0.03, "putt left the ground");
  if (result.stopped) break;
  assert.ok(putt.spin.x < 0, "rolling towards negative z requires forward rotation");
  assert.ok(Math.abs(putt.spin.x * 0.021335 - putt.vel.z) < 1e-6);
}
assert.ok(puttTime < 8, "putt never stopped");
assert.ok(Math.hypot(putt.pos.x, putt.pos.z) > 1.5, "putt barely moved");
assert.ok(Math.hypot(putt.pos.x, putt.pos.z) < 18, "putt rolled too far for 4.2 m/s on fairway");

const recorded = parseRoundDocument(await readFile("fixtures/recorded/short-left.json", "utf8"))?.at(-1);
assert.ok(recorded);
const reading = readDirection(recorded);
const launch = launchFromPath(recorded.path, recorded.ballSpeed ?? 0, reading.direction, {
  totalDistance: recorded.totalDistance,
});
assert.equal(launch.ballSpeedMs, 11.4);
assert.ok(launch.launchAngle > 0.02 && launch.launchAngle < 0.2, `path launch ${launch.launchAngle}`);
assert.ok((angleFromPath(recorded.path) ?? 0) > 0);

const mapped = launchFromShot({ speed: 0.16, direction: 0, loft: 0.02 });
assert.ok(mapped.ballSpeedMs < 16);
assert.ok(mapped.launchAngle < 0.08);

const parsedSpin = parseRoundDocument(
  JSON.stringify([
    {
      ShotID: "spin-1",
      BallSpeed: 41,
      TotalDistance: 88,
      VLA: 16.5,
      BackSpin: 5400,
      SideSpin: -420,
      StartingPOS: { x: 0, y: 0, z: 0 },
    },
  ]),
)?.[0];
assert.equal(parsedSpin?.launchAngleDeg, 16.5);
assert.equal(parsedSpin?.backspinRpm, 5400);
assert.equal(parsedSpin?.sidespinRpm, -420);

console.log(
  JSON.stringify(
    {
      driverCarryM: Number(driver.carry.toFixed(1)),
      driverApexM: Number(driver.apex.toFixed(1)),
      chipCarryM: Number(chip.carry.toFixed(1)),
      puttRollM: Number(Math.hypot(putt.pos.x, putt.pos.z).toFixed(1)),
      shortLeftLaunchDeg: Number(((launch.launchAngle * 180) / Math.PI).toFixed(1)),
    },
    null,
    2,
  ),
);
console.log("Golfbollsfysik OK");
