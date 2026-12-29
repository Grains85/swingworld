// Ball dynamics & forgiveness levels of the golf courses (src/modes/fantasy/course/ballDynamics.ts):
// what each level does to a launch, that the levels are ordered from raw to magnet, and that the
// magnet really brings a wayward ball to the flag while Pro leaves it alone.
import assert from "node:assert/strict";
import { registerHooks } from "node:module";

registerHooks({
  resolve(id, context, next) {
    return next(id.startsWith(".") && !/\.\w+$/.test(id) ? id + ".ts" : id, context);
  },
});

const D = await import("../src/modes/fantasy/course/ballDynamics.ts");

// ---- presets ----
assert.deepEqual([...D.GRAVITY_PRESETS], ["normal", "arcade", "moon", "heavy"]);
assert.equal(D.GRAVITY_SCALE.normal, 1);
assert.equal(D.GRAVITY_SCALE.arcade, 0.75);
assert.equal(D.GRAVITY_SCALE.moon, 0.45);
assert.equal(D.GRAVITY_SCALE.heavy, 1.2);
assert.deepEqual([...D.BOOST_STEPS], [100, 115, 130, 145, 160]);

// ---- the five levels run from raw to magnet ----
const P = D.ASSIST_LEVELS.map((l) => D.assistProfile(l));
assert.equal(P.length, 5);
assert.deepEqual([P[0].directionKeep, P[0].sidespinKeep, P[0].kidsRules, P[0].carryAssistMax, P[0].magnet], [1, 1, false, 1, 0], "Pro must be the raw shot");
for (let i = 1; i < 5; i++) {
  assert.ok(P[i].directionKeep < P[i - 1].directionKeep, `level ${i + 1} must straighten more than level ${i}`);
  assert.ok(P[i].sidespinKeep < P[i - 1].sidespinKeep);
  assert.ok(P[i].carryAssistMax >= P[i - 1].carryAssistMax && P[i].magnet >= P[i - 1].magnet);
}
assert.ok(!P[1].kidsRules && P[2].kidsRules && P[3].kidsRules && P[4].kidsRules, "the family rules start at level 3");
assert.ok(P[3].carryAssistMax > 1 && P[3].magnet === 0, "Super assist: extra carry, no magnet");
assert.ok(P[4].magnet > 0 && P[4].captureRadiusM > 2, "level 5 is the magnet");

// ---- what a level does to a launch ----
const slice = { ballSpeedMs: 40, launchAngle: 0.3, direction: 0.2, sidespinRpm: 1800 };
const pro = D.applyAssistToLaunch(slice, P[0], 100, 1, 150);
assert.deepEqual(pro, slice, "Pro at 100 % boost must not touch the launch");
const dirs = P.map((p) => D.applyAssistToLaunch(slice, p, 100, 1, 150).direction);
for (let i = 1; i < 5; i++) assert.ok(dirs[i] < dirs[i - 1], "each level sends the same slice straighter");
assert.ok(Math.abs(dirs[4] - 0.02) < 1e-9, "magnet keeps a tenth of the direction");
// the Barn profile has already straightened the shot to 58 %: level 3 then adds nothing, level 1 gives nothing back
const barn = { direction: 0.58, sidespin: 0.42 };
const barnShot = { ...slice, direction: 0.2 * 0.58, sidespinRpm: 1800 * 0.42 };
assert.ok(Math.abs(D.applyAssistToLaunch(barnShot, P[2], 100, 1, 150, barn).direction - 0.2 * 0.58) < 1e-9);
assert.ok(Math.abs(D.applyAssistToLaunch(barnShot, P[0], 100, 1, 150, barn).direction - 0.2 * 0.58) < 1e-9);
assert.ok(Math.abs(D.applyAssistToLaunch(barnShot, P[3], 100, 1, 150, barn).direction - 0.2 * 0.3) < 1e-9, "level 4 means 30 % of the raw direction whichever way the Barn switch stands");
// boost
assert.equal(D.applyAssistToLaunch(slice, P[0], 130, 1, 150).ballSpeedMs, 52);
assert.equal(D.applyAssistToLaunch(slice, P[0], 999, 1, 150).ballSpeedMs, 64, "boost is capped at 160 %");
// carry assist: a weak shot from 150 m is lifted on level 4 (up to +30 %), never on level 3, and a putt never
const weak = { ballSpeedMs: 22, launchAngle: 0.35, direction: 0, sidespinRpm: 0 };
assert.equal(D.applyAssistToLaunch(weak, P[2], 100, 1, 150).ballSpeedMs, 22);
const lifted = D.applyAssistToLaunch(weak, P[3], 100, 1, 150).ballSpeedMs;
assert.ok(lifted > 22 && lifted <= 22 * 1.3 + 1e-9, `Super assist lift out of range: ${lifted}`);
assert.equal(D.applyAssistToLaunch({ ...weak, ballSpeedMs: 3 }, P[3], 100, 1, 6).ballSpeedMs, 3, "a putt gets no carry assist");
const strong = { ballSpeedMs: 60, launchAngle: 0.35, direction: 0, sidespinRpm: 0 };
assert.equal(D.applyAssistToLaunch(strong, P[3], 100, 1, 150).ballSpeedMs, 60, "a shot that gets there is left alone");

// ---- flight: gravity presets and the magnet ----
function fly(profile, gravityScale, launch, pin) {
  // the flight model of the courses in miniature: gravity, light drag, the magnet steer, flat ground
  const h = 1 / 240;
  const elev = Math.max(0.24, launch.launchAngle);
  const v = { x: Math.sin(launch.direction) * Math.cos(elev) * launch.ballSpeedMs, y: Math.sin(elev) * launch.ballSpeedMs, z: -Math.cos(launch.direction) * Math.cos(elev) * launch.ballSpeedMs };
  const p = { x: 0, y: 0.15, z: 0 };
  let carry = null, air = 0;
  for (let i = 0; i < 240 * 40; i++) {
    v.y -= 9.81 * gravityScale * h;
    const drag = Math.exp(-0.08 * h);
    v.x *= drag; v.z *= drag;
    D.steerTowardsPin(v, pin.x - p.x, pin.z - p.z, profile.magnet, h, p.y <= 0.35);
    p.x += v.x * h; p.y += v.y * h; p.z += v.z * h;
    if (p.y <= 0.15) {
      if (carry === null) { carry = Math.hypot(p.x, p.z); air = i * h; }
      p.y = 0.15; v.y = 0;
      const d = Math.exp(-1.35 * h);
      v.x *= d; v.z *= d;
      if (Math.hypot(v.x, v.z) < 0.3 && profile.magnet <= 0) break;
    }
    if (Math.hypot(pin.x - p.x, pin.z - p.z) < Math.max(0.48, profile.captureRadiusM) && p.y < 1.4 && Math.hypot(v.x, v.y, v.z) < 14) return { holed: true, carry, air, miss: 0 };
  }
  return { holed: false, carry, air, miss: Math.hypot(pin.x - p.x, pin.z - p.z) };
}
const straight = { ballSpeedMs: 40, launchAngle: 0.3, direction: 0, sidespinRpm: 0 };
const farPin = { x: 0, z: -2000 };
const carryAt = Object.fromEntries(D.GRAVITY_PRESETS.map((g) => [g, fly(P[0], D.GRAVITY_SCALE[g], straight, farPin)]));
assert.ok(carryAt.moon.carry > carryAt.arcade.carry && carryAt.arcade.carry > carryAt.normal.carry && carryAt.normal.carry > carryAt.heavy.carry, "lower gravity must carry further");
assert.ok(carryAt.moon.air > carryAt.normal.air * 1.8, "moon gravity: the ball hangs about twice as long");
assert.ok(Math.abs(carryAt.arcade.carry / carryAt.normal.carry - 1 / 0.75) < 0.06, "0.75 g carries about a third further");

// a badly sliced shot at a flag 120 m away
const pin = { x: 0, z: -120 };
const wild = { ballSpeedMs: 38, launchAngle: 0.32, direction: 0.35, sidespinRpm: 2500 };
const res = P.map((p) => fly(p, 1, D.applyAssistToLaunch(wild, p, 100, 1, 120), pin));
assert.ok(!res[0].holed && res[0].miss > 25, `Pro must leave a 20 degree slice well wide (missed by ${res[0].miss.toFixed(1)} m)`);
assert.ok(res[1].miss < res[0].miss && res[2].miss < res[1].miss && res[3].miss < res[2].miss, "each level finishes nearer the flag");
assert.ok(res[4].holed, "the magnet must hole the same slice");
// ... and from every direction and a range of speeds
let holed = 0, tries = 0;
for (const dir of [-0.5, -0.25, 0, 0.25, 0.5]) for (const sp of [26, 32, 38, 46]) {
  tries++;
  if (fly(P[4], 1, D.applyAssistToLaunch({ ballSpeedMs: sp, launchAngle: 0.32, direction: dir, sidespinRpm: 0 }, P[4], 100, 1, 120), pin).holed) holed++;
}
assert.equal(holed, tries, `magnet holed only ${holed} of ${tries} shots`);
// in the air the steer adds no energy; on the ground it draws a stopped ball towards the flag
const v0 = { x: 20, y: 0, z: -10 };
const before = Math.hypot(v0.x, v0.z);
D.steerTowardsPin(v0, -300, -400, 1, 1 / 60, false);
assert.ok(Math.hypot(v0.x, v0.z) <= before + 1e-9, "in the air the magnet may turn and slow the ball, never speed it up");
const v1 = { x: 0, y: 0, z: 0 };
for (let i = 0; i < 120; i++) D.steerTowardsPin(v1, 30, -40, 1, 1 / 60, true);
assert.ok(v1.x > 3 && v1.z < -4 && Math.hypot(v1.x, v1.z) <= 12 + 1e-9, "a ball lying short must be drawn towards the flag at up to 12 m/s");
const v2 = { x: 0, y: 0, z: 0 };
D.steerTowardsPin(v2, 30, -40, 0, 1 / 60, true);
assert.deepEqual(v2, { x: 0, y: 0, z: 0 }, "no magnet, no pull");

// ---- round setup: per-player levels, names, stroke cap (Round Settings screen) ----
const R = await import("../src/modes/fantasy/course/roundSetup.ts");
assert.equal(R.getRoundSetup().players.length, 4);
assert.equal(R.getRoundSetup().mulligans, true);
assert.equal(R.getRoundSetup().characters, true);
assert.equal(R.getRoundSetup().timeOfDay, "day", "daytime is the default time of day");
assert.equal(R.playerName(0), null, "an empty name keeps the default Spelare 1");
D.setBallDynamics({ assist: 2 });
assert.equal(R.playerAssistLevel(0), 2, "a player without a level of their own follows the level set for everyone");
R.setRoundPlayer(0, { name: "  Pappa ", assist: 1 });
R.setRoundPlayer(1, { name: "Ella", assist: 5 });
assert.equal(R.playerName(0), "Pappa");
assert.deepEqual([R.playerAssistLevel(0), R.playerAssistLevel(1), R.playerAssistLevel(2)], [1, 5, 2], "dad on Pro, Ella on Magnet, the third on the common level");
assert.ok(!D.assistProfile(R.playerAssistLevel(0)).kidsRules && D.assistProfile(R.playerAssistLevel(1)).kidsRules);
assert.equal(R.strokeCapOverPar(true), 4);
assert.equal(R.strokeCapOverPar(false), 5);
R.setRoundSetup({ strokeCap: 3, mulligans: false, characters: false, timeOfDay: "morning", timeOfDayPicked: true });
assert.equal(R.strokeCapOverPar(false), 3);
assert.deepEqual([R.getRoundSetup().mulligans, R.getRoundSetup().characters, R.getRoundSetup().timeOfDay], [false, false, "day"], "retired morning setting falls back to midday");
for (const timeOfDay of ["day", "afternoon", "soft"]) {
  R.setRoundSetup({ timeOfDay, timeOfDayPicked: true });
  assert.equal(R.getRoundSetup().timeOfDay, timeOfDay);
}
R.setRoundSetup({ strokeCap: 99, timeOfDay: "midnight" });
assert.equal(R.getRoundSetup().strokeCap, "auto", "an unknown stroke cap falls back to auto");
assert.equal(R.getRoundSetup().timeOfDay, "day", "a time of day that does not exist falls back to the default");
R.setRoundPlayer(2, { name: "x".repeat(40), color: "red" });
assert.equal(R.getRoundSetup().players[2].name.length, 16, "names are capped at 16 characters");
assert.match(R.getRoundSetup().players[2].color, /^#[0-9a-f]{6}$/i, "a colour that is not #rrggbb is refused");

console.log(
  `ballDynamicsTest OK: 4 gravity presets (carry ${D.GRAVITY_PRESETS.map((g) => g + " " + carryAt[g].carry.toFixed(0) + " m").join(", ")}), 5 forgiveness levels ` +
    `(a 20 degree slice at a flag 120 m away finishes ${res.map((r, i) => `L${i + 1} ${r.holed ? "in the hole" : r.miss.toFixed(0) + " m off"}`).join(", ")}), boost 100-160 %, magnet holed ${holed}/${tries} shots from all directions`,
);
