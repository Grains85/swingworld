import assert from "node:assert/strict";
import { registerHooks } from "node:module";

registerHooks({
  resolve(id, context, next) {
    return next(id.startsWith(".") && !/\.\w+$/.test(id) ? id + ".ts" : id, context);
  },
});

const {
  getPlayerProfile,
  setPlayerProfile,
  togglePlayerProfile,
  isKidsMode,
  onPlayerProfileChange,
  getProfileForgiveness,
  applyPlayerProfileToShot,
} = await import("../src/core/playerProfile.ts");

// 1. Default is "kids" (Barn-läge)
assert.equal(getPlayerProfile(), "kids", "Default player profile must be kids");
assert.equal(isKidsMode(), true);

// Adult forgiveness is 1:1
const adultForgive = getProfileForgiveness("adult");
assert.equal(adultForgive.isKids, false);
assert.equal(adultForgive.hitRadiusScale, 1.0);
assert.equal(adultForgive.directionScale, 1.0);
assert.equal(adultForgive.sidespinScale, 1.0);

// Adult mode returns shot event completely unchanged
const softKidShot = {
  speed: 0.16,
  direction: -0.35,
  loft: 0.08,
  source: "hardware",
  at: 100,
  side: "left",
  ballSpeedMs: 10,
  launchAngle: 0.03,
  totalDistance: 12,
  backspinRpm: 1800,
  sidespinRpm: -1600,
};
const adultOut = applyPlayerProfileToShot(softKidShot, "adult");
assert.deepEqual(adultOut, softKidShot, "Adult mode must not modify shot event");

// 2. Kids forgiveness & profile change notifications
const kidsForgive = getProfileForgiveness("kids");
assert.equal(kidsForgive.isKids, true);
assert.ok(kidsForgive.hitRadiusScale > 1.0, "Kids hitRadiusScale should be > 1.0");
assert.ok(kidsForgive.directionScale < 1.0, "Kids directionScale should soften direction");
assert.ok(kidsForgive.sidespinScale < 1.0, "Kids sidespinScale should soften sidespin");

const events = [];
const unsub = onPlayerProfileChange((p) => events.push(p));

// Setting same profile ("kids") does not fire duplicate notification
setPlayerProfile("kids");
assert.deepEqual(events, []);

// Switching to adult fires notification
setPlayerProfile("adult");
assert.equal(getPlayerProfile(), "adult");
assert.equal(isKidsMode(), false);
assert.deepEqual(events, ["adult"]);

// Switching back to kids fires notification
setPlayerProfile("kids");
assert.equal(getPlayerProfile(), "kids");
assert.equal(isKidsMode(), true);
assert.deepEqual(events, ["adult", "kids"]);

// 3. Kids shot scaling boosts soft ballSpeedMs, lifts topped launchAngle, softens direction & sidespin
const kidsOut = applyPlayerProfileToShot(softKidShot);
assert.ok(kidsOut.ballSpeedMs >= 16, "10 m/s kid shot should boost to >= 16 m/s, got " + kidsOut.ballSpeedMs);
assert.ok(kidsOut.speed > softKidShot.speed && kidsOut.speed >= 0.4, "Normalized speed should be boosted");
assert.ok(kidsOut.totalDistance > softKidShot.totalDistance, "totalDistance should scale proportionally");
assert.ok(kidsOut.launchAngle > softKidShot.launchAngle && kidsOut.launchAngle >= 0.1, "Topped launchAngle should be lifted");
assert.ok(kidsOut.loft >= 0.28, "Loft should be gently lifted");
assert.ok(Math.abs(kidsOut.direction) < Math.abs(softKidShot.direction), "Direction should be pulled closer to center");
assert.ok(Math.abs(kidsOut.sidespinRpm) < Math.abs(softKidShot.sidespinRpm), "Sidespin should be softened");

// Fast swing tapers smoothly and does not rocket out of bounds
const fastShot = { ...softKidShot, speed: 0.9, ballSpeedMs: 55, launchAngle: 0.22, loft: 0.45 };
const fastKidsOut = applyPlayerProfileToShot(fastShot, "kids");
assert.ok(fastKidsOut.ballSpeedMs >= 55 && fastKidsOut.ballSpeedMs <= 65, "Fast swing should taper smoothly near 1.05x");
assert.equal(fastKidsOut.launchAngle, fastShot.launchAngle, "Already-playable launchAngle should stay unchanged");

// Direction pulled into straight zone updates side consistently
const nearStraight = { ...softKidShot, direction: 0.08, side: "right" };
const straightOut = applyPlayerProfileToShot(nearStraight, "kids");
assert.equal(straightOut.side, "straight", "Side should become straight when direction scales inside deadzone");

// 4. Toggle to adult & unsubscribe
const toggled = togglePlayerProfile();
assert.equal(toggled, "adult");
assert.deepEqual(events, ["adult", "kids", "adult"]);
unsub();
setPlayerProfile("kids");
assert.deepEqual(events, ["adult", "kids", "adult"], "Unsubscribed listener must not fire");

console.log("playerProfileTest OK:", {
  defaultProfile: "kids",
  softBallSpeedBoost: `${softKidShot.ballSpeedMs} -> ${kidsOut.ballSpeedMs.toFixed(1)} m/s`,
  toppedLaunchLift: `${softKidShot.launchAngle} -> ${kidsOut.launchAngle.toFixed(3)} rad`,
  hitRadiusScale: kidsForgive.hitRadiusScale,
});
