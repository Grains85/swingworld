import assert from "node:assert/strict";
import { registerHooks } from "node:module";

registerHooks({
  resolve(id, context, next) {
    return next(id.startsWith(".") && !/\.\w+$/.test(id) ? id + ".ts" : id, context);
  },
});

const { CrystalFrontMode } = await import("../src/modes/scifi/CrystalFrontMode.ts");
const {
  BASE_ELEVATION,
  HEART_ELEVATION,
  CRYSTAL_FRONT_BASES,
  getCrystalFrontMapHeight,
  isPlayableGround,
  LAKES,
} = await import("../src/modes/scifi/crystalFront/mapLayout.ts");
const { BUILD_COSTS } = await import("../src/modes/scifi/crystalFront/conquestSim.ts");

function makeStubAudio() {
  return new Proxy(
    {},
    {
      get() {
        return () => {};
      },
    },
  );
}

function makeStubCtx() {
  const hints = [];
  return {
    hints,
    assets: {},
    audio: makeStubAudio(),
    renderer: { domElement: null },
    overlay: {},
    setHint(text) {
      hints.push(text);
    },
    setChoice() {},
    showResults() {},
    showStats() {},
    switchMode() {},
    enterWorld() {},
    onPonyReward() {},
    onPonySelect() {},
    onTrainResults() {},
  };
}

function stepMode(mode, seconds, dt = 1 / 60) {
  const steps = Math.ceil(seconds / dt);
  for (let i = 0; i < steps; i++) mode.update(dt);
}

// 1. The crater: four mesas at the same height, the great crystal's hill in the middle, ramps one can drive, lakes one cannot
for (const id of ["south", "north", "west", "east"]) {
  const b = CRYSTAL_FRONT_BASES[id];
  assert(Math.abs(getCrystalFrontMapHeight(b.x, b.z) - BASE_ELEVATION) < 0.25, id + " stands on its mesa");
  const d = Math.hypot(b.x, b.z);
  const at = (out) => getCrystalFrontMapHeight(b.x * (1 - out / d), b.z * (1 - out / d));
  assert(at(30) > 0.8 && at(30) < 4.5, id + " has a ramp towards the middle");
  assert(at(48) < 0.9, id + "'s ramp reaches the crater floor");
}
assert(Math.abs(getCrystalFrontMapHeight(0, 0) - HEART_ELEVATION) < 0.25, "the great crystal stands on its hill");
for (const l of LAKES) {
  assert(getCrystalFrontMapHeight(l.x, l.z) < -2, "a lake is deep in its middle");
  assert.equal(isPlayableGround(l.x, l.z), false, "nobody drives into a lake");
}

// 2. Default mode is Conquest ("conquest") with 3 nests & units spread across the map
const ctx = makeStubCtx();
const mode = new CrystalFrontMode(ctx.audio, ctx);
assert.equal(mode.id, "crystal-front");
mode.start();

const s0 = mode.getStateSnapshot();
assert.equal(s0.playMode, "conquest", "Default Kristallfronten mode should be Conquest (Fälttåg)");
assert.equal(s0.phase, "ready");
assert.equal(s0.nestsLeft, 3, "Conquest starts with 3 enemy nests (west, east, north)");
assert(s0.crabsAlive >= 90, "packs of crabs should be spread across the entire Kristallfronten map");
assert.equal(s0.rangersAlive, 4, "Player starts with 4 explorers defending South ramp");
assert.equal(s0.shards, 100);
assert.equal(s0.glow, 25);
assert.equal(s0.rangeOverlayVisible, false, "Range distance signs should be hidden in Conquest");

// 2b. Conquest lines the rover up by itself: the aim sits on something to hit, in reach, and is not a manual aim
assert.equal(s0.manualAim, false, "Conquest should start lined up automatically");
assert(s0.aimDistM >= 20 && s0.aimDistM <= 235, "Auto line-up should pick a target in reach (got " + s0.aimDistM + ")");
assert.equal(mode.sim.isAreaCleared(s0.aimX, s0.aimZ, 16), false, "Auto line-up should aim at something to hit");
// A spot the player picks is a manual aim; once that spot is empty the rover lines itself up again after the shot
const emptySpot = mode.aimAtWorldPoint(60, 60);
assert.equal(mode.getStateSnapshot().manualAim, true);
if (mode.sim.isAreaCleared(60, 60, 16)) {
  mode.fireDebugShotToDistance(emptySpot.distanceM);
  for (let i = 0; i < 900 && mode.getStateSnapshot().phase !== "ready"; i++) mode.update(1 / 60);
  const relined = mode.getStateSnapshot();
  assert.equal(relined.manualAim, false, "After a shot at an empty spot the rover should line itself up again");
  assert.equal(mode.sim.isAreaCleared(relined.aimX, relined.aimZ, 16), false, "Re-line-up should aim at something to hit");
}
// 2c. Between shots the aim follows what it is lined up on: move the pack and the aim (and with it
// the camera) goes with it; the distance to the nearest enemy is reported and changes as it moves.
{
  for (let i = 0; i < 30; i++) mode.update(1 / 60);
  const before = mode.getStateSnapshot();
  assert.equal(before.manualAim, false);
  assert(typeof before.nearestEnemyM === "number" && before.nearestEnemyM > 0, "the nearest enemy's distance is reported");
  const pack = mode.sim.enemies.filter((u) => u.alive && Math.hypot(u.x - before.aimX, u.z - before.aimZ) < 12);
  assert(pack.length > 0, "the aim sits on a pack");
  // (the simulation moves units about; hold them at their new place while the aim catches up)
  const moved = pack.map((u) => ({ u, x: u.x + 22, z: u.z }));
  for (let i = 0; i < 120; i++) {
    for (const m of moved) { m.u.x = m.x; m.u.z = m.z; }
    mode.update(1 / 60);
  }
  const after = mode.getStateSnapshot();
  const cx = moved.reduce((t, m) => t + m.x, 0) / moved.length;
  const cz = moved.reduce((t, m) => t + m.z, 0) / moved.length;
  assert(Math.hypot(after.aimX - cx, after.aimZ - cz) < 12, "the aim follows the pack it is lined up on (off by " + Math.hypot(after.aimX - cx, after.aimZ - cz).toFixed(1) + " m)");
  assert(Math.hypot(after.aimX - before.aimX, after.aimZ - before.aimZ) > 8, "the aim has moved with the pack");
  // the nearest enemy moves away: the reported distance grows
  const d0 = mode.nearestEnemyDistance();
  const near = mode.sim.enemies.filter((u) => u.alive).sort((a, b) => Math.hypot(a.x - before.playerX, a.z - before.playerZ) - Math.hypot(b.x - before.playerX, b.z - before.playerZ))[0];
  const keep = { x: near.x, z: near.z };
  near.x += 400; near.z += 400;
  assert(mode.nearestEnemyDistance() > d0, "the nearest-enemy distance follows the enemy");
  near.x = keep.x; near.z = keep.z;
}
mode.restart();
assert.equal(mode.getStateSnapshot().totalShots, 0);

// 3. Click-to-aim aims WITHOUT firing
const aimedNat = mode.aimAtWorldPoint(0, 50);
assert(aimedNat.distanceM > 48 && aimedNat.distanceM < 56, "the first pack should be ~52m from South base");
assert.equal(mode.getStateSnapshot().phase, "ready");
assert.equal(mode.getStateSnapshot().totalShots, 0);

// 4. Firing a shot kills crabs, creates crystal dust, and awards shards
mode.fireDebugShotToDistance(aimedNat.distanceM);
assert.equal(mode.getStateSnapshot().phase, "flying");
stepMode(mode, 7.5);
const sAfter1 = mode.getStateSnapshot();
assert.equal(sAfter1.totalShots, 1);
assert(sAfter1.totalKills >= 3, "Precision artillery into the first pack pack should score kills");
assert(sAfter1.shards > 100, "Killing crabs should earn shards");
assert(sAfter1.dustCount > 0, "Killing crabs should create crystal dust");
assert.equal(sAfter1.phase, "ready");

// 5. What one can call for: explorers, a dome, a rover of one's own, a shooting star
const beforeRangers = mode.getStateSnapshot().shards;
assert.equal(mode.buildOption("rangers"), true, "Building explorers should succeed with >= 50 shards");
assert.equal(mode.getStateSnapshot().shards, beforeRangers - BUILD_COSTS.rangers.shards);
assert(mode.getStateSnapshot().rangersAlive >= 4, "explorers should spawn");

// Let passive income & skirmishes tick to test dome, Rover & shooting star
stepMode(mode, 18.0);
const beforeDome = mode.getStateSnapshot().shards;
if (beforeDome >= BUILD_COSTS.dome.shards) {
  assert.equal(mode.buildOption("dome"), true, "Building dome should succeed");
  assert.equal(mode.getStateSnapshot().domesAlive, 1);
}

// Clear the great crystal & verify front-line advance + crystal capture
for (let i = 0; i < 3 && mode.getStateSnapshot().heartOwner !== "ours"; i++) {
  const aimC = mode.aimAtWorldPoint(0, 0);
  mode.fireDebugShotToDistance(aimC.distanceM);
  stepMode(mode, 7.5);
}
const sAfterHeart = mode.getStateSnapshot();
assert.equal(sAfterHeart.heartOwner, "ours", "Clearing the great crystal should capture it for the expedition");
assert(sAfterHeart.controlledBases.includes("center"), "the great crystal should become a controlled base");

// Reposition to the great crystal to attack West, East, and the north nest!
assert.equal(mode.repositionToBase("center"), true, "Player can reposition rover to captured the great crystal");
assert(Math.abs(mode.getStateSnapshot().playerZ) < 1, "Rover should reposition to the great crystal (0, 0)");

// Accumulate enough resources for rover & shooting star, then test both!
stepMode(mode, 45.0);
assert.equal(mode.buildOption("rover"), true, "Building allied rover should succeed");
assert(mode.getStateSnapshot().alliedRoversAlive >= 1);

stepMode(mode, 45.0);
assert.equal(mode.buildOption("star"), true, "Arming shooting star should succeed");
assert.equal(mode.getStateSnapshot().starArmed, true);

// Drop the shooting star on West crabs Base !
const aimWest = mode.aimAtWorldPoint(CRYSTAL_FRONT_BASES.west.x, CRYSTAL_FRONT_BASES.west.z);
mode.fireDebugShotToDistance(aimWest.distanceM);
stepMode(mode, 8.5);
const sAfterStar = mode.getStateSnapshot();
assert.equal(sAfterStar.starArmed, false, "shooting star should be consumed on shot");
assert(sAfterStar.nestsLeft <= 2, "shooting star + allied rover volley should destroy the west nest");

// Destroy East Base  and the north nest  to verify Conquest Victory!
for (const base of [CRYSTAL_FRONT_BASES.east, CRYSTAL_FRONT_BASES.north]) {
  for (let shot = 0; shot < 4 && mode.getStateSnapshot().phase !== "victory"; shot++) {
    if (mode.getStateSnapshot().phase === "ready") {
      const aimB = mode.aimAtWorldPoint(base.x, base.z);
      mode.fireDebugShotToDistance(aimB.distanceM);
    }
    stepMode(mode, 8.5);
  }
}
const sVictory = mode.getStateSnapshot();
assert.equal(sVictory.nestsLeft, 0, "All 3 nests should be destroyed");
assert.equal(sVictory.phase, "victory", "Destroying all 3 nests triggers Conquest Victory");

// 6. Switch to single polished Kristallfronten Range mode
mode.setPlayMode("range");
const sRange0 = mode.getStateSnapshot();
assert.equal(sRange0.playMode, "range");
assert.equal(sRange0.phase, "ready");
assert.equal(sRange0.rangeOverlayVisible, true, "Range distance markers (50/100/150/200m) must be visible in Range mode");
assert(sRange0.crabsAlive >= 60, "Range mode should spawn dense crab swarms across 50-200m");

const aim100 = mode.aimAtWorldPoint(0, 2);
mode.fireDebugShotToDistance(aim100.distanceM);
stepMode(mode, 7.5);
const sRange1 = mode.getStateSnapshot();
assert.equal(sRange1.phase, "ready", "Range mode smoothly returns to ready after every shot");
assert(sRange1.totalKills >= 1, "Range artillery shot should kill crabs at 100m");
assert(sRange1.dustCount > 0, "Range kills should leave crystal dust");

// 7. Restart & clean dispose
mode.restart();
assert.equal(mode.getStateSnapshot().totalShots, 0);
mode.dispose();

console.log("Kristallfronten: expedition, call-ins, chart, shooting star, victory and practice range OK");

