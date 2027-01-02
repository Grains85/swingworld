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
const { setPlayerProfile } = await import("../src/core/playerProfile.ts");
// A software session must never replace the hardware model in the shared cache.
const { makeFigure } = await import("../src/modes/scifi/crystalFront/figures.ts");
function skitterDetail(coarse) {
  const parts = [];
  let triangles = 0;
  makeFigure("skitter", coarse).traverse(mesh => {
    if (!mesh.isMesh) return;
    parts.push(mesh.material.color.getHex());
    triangles += (mesh.geometry.index?.count ?? mesh.geometry.attributes.position.count) / 3;
  });
  return { parts, triangles };
}
const softwareModel = skitterDetail(true);
const hardwareModel = skitterDetail(false);
assert.deepEqual(softwareModel.parts, hardwareModel.parts);
assert(softwareModel.triangles < hardwareModel.triangles);
assert.deepEqual(skitterDetail(true), softwareModel);
assert.deepEqual(skitterDetail(), hardwareModel);

// Both legacy profile values must load the full expedition.
setPlayerProfile("adult");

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
  // Small changes inside the ring should not rotate the entire view.
  const original = mode.packTarget;
  try {
    mode.retargetIn = 1;
    mode.recentring = false;
    mode.tracked = {unit:pack[0]};
    mode.packTarget = u => ({unit:u, score:1,x:before.aimX+1.9,z:before.aimZ-.3});
    for(let i=0;i<30;i++) mode.followTarget(1/60);
    assert.equal(mode.aimX,before.aimX);
    assert.equal(mode.aimZ,before.aimZ);
  } finally {
    mode.packTarget = original;
    mode.retargetIn = 0;
  }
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
    // Observe the victory before the automatic replay resets the bases.
    for (let frame=0; frame<510 && mode.getStateSnapshot().phase!=="victory"; frame++)
      mode.update(1/60);
  }
}
const sVictory = mode.getStateSnapshot();
assert.equal(sVictory.nestsLeft, 0, "All 3 nests should be destroyed");
assert.equal(sVictory.phase, "victory", "Destroying all 3 nests triggers Conquest Victory");

stepMode(mode, 3.2);
assert.equal(mode.getStateSnapshot().phase, "ready");
assert.equal(mode.getStateSnapshot().nestsLeft, 3);

// 6. Survival: the rover stands still behind its bunkers and the crabs come to it
mode.setPlayMode("survival");
const v0 = mode.getStateSnapshot();
assert.equal(v0.playMode, "survival");
assert.equal(v0.phase, "ready");
assert.equal(v0.wave, 1);
assert.equal(v0.bunkers, 5, "five bunkers stand in front of the rover");
assert.equal(v0.rangersAlive, 4, "with explorers between them");
assert.equal(v0.rangeOverlayVisible, true, "the distances are written along the lane");
assert(mode.siege.bunkers.every((b) => b.z < v0.playerZ - 8), "the bunkers are in front");
assert(v0.crabsAlive >= 30, "the first crabs are already on their way");

// nobody swings for five minutes: bunkers fall and rise, nobody gets to the rover, and the wave waits for the player
{
  let fell = 0;
  let nearest = 999;
  for (let i = 0; i < 300 * 30; i++) {
    mode.update(1 / 30);
    const up = mode.siege.bunkers.filter((b) => b.alive).length;
    fell = Math.max(fell, 5 - up);
    nearest = Math.min(nearest, mode.nearestEnemyDistance() ?? 999);
  }
  const idle = mode.getStateSnapshot();
  assert.equal(idle.phase, "ready", "nothing is ever lost");
  assert.equal(idle.wave, 1, "a wave is not over until the balls have done it");
  assert(nearest > 9.5, "nobody gets all the way to the rover (" + nearest.toFixed(1) + " m)");
  assert(idle.crabsAlive <= 75, "and they do not pile up (" + idle.crabsAlive + ")");
  assert(fell >= 1, "but the bunkers do have to take something");
}

// all kinds of players, one after the other: short balls, crooked balls, long balls. Every one of them scatters somebody.
mode.restart();
{
  let queens = 0;
  let empty = 0;
  let most = 0;
  let longest = 0;
  const shots = [];
  const kills = [];
  let before = 0;
  for (let n = 0; mode.getStateSnapshot().wave < 16 && n < 700; n++) {
    const was = mode.getStateSnapshot();
    const speed = [14, 24, 33, 45, 58, 68][n % 6];
    mode.onShot({ speed: 0.6, direction: (((n * 7) % 11) - 5) * 0.05, loft: 0.3, ballSpeedMs: speed, launchAngle: 0.3, source: "test", at: 0 });
    let t = 0;
    for (; t < 15 && mode.getStateSnapshot().phase !== "ready"; t += 1 / 30) mode.update(1 / 30);
    longest = Math.max(longest, t);
    stepMode(mode, 3 + (n % 5) * 4, 1 / 30);
    const now = mode.getStateSnapshot();
    if (now.queen && !was.queen) queens++;
    const hit = now.totalKills - was.totalKills;
    kills.push(hit);
    if (hit === 0) empty++;
    most = Math.max(most, now.crabsAlive);
    assert.equal(now.playerX, was.playerX, "the rover stands still");
    if (now.wave > was.wave) {
      shots.push(n + 1 - before);
      before = n + 1;
    }
  }
  const end = mode.getStateSnapshot();
  assert.equal(end.wave, 16, "it goes on and on");
  assert.equal(queens, 3, "the queen comes every fifth wave (" + queens + ")");
  assert(empty <= kills.length * 0.04, "(almost) no ball is wasted: " + empty + " of " + kills.length);
  assert(Math.min(...shots) >= 6, "a wave is never over in a moment: " + shots.join(" "));
  assert(Math.max(...shots) <= 30, "nor does it drag on: " + shots.join(" "));
  assert(longest < 11, "never a long wait for the next ball: " + longest.toFixed(1));
  assert(most <= 90 && mode.sim.enemies.length < 120, "those who are gone are gone: " + most);
  assert(end.alliedRoversAlive >= 2 && end.rangersAlive > 4 && end.domesAlive >= 1, "help has landed along the way");
  console.log("Survival: " + kills.length + " balls for 15 waves (" + Math.min(...shots) + "-" + Math.max(...shots) + " each), " + (kills.reduce((a, b) => a + b) / kills.length).toFixed(1) + " crabs a ball, " + empty + " empty");
}

// and back to the expedition, which starts afresh
mode.setPlayMode("conquest");
assert.equal(mode.getStateSnapshot().nestsLeft, 3);
assert.equal(mode.getStateSnapshot().rangeOverlayVisible, false);

// 7. Restart & clean dispose
mode.restart();
assert.equal(mode.getStateSnapshot().totalShots, 0);
// Shared party advances just before onShot. Only the shooter gets the carry assist.
const party = await import("../src/core/party.ts");
const setup = await import("../src/modes/fantasy/course/roundSetup.ts");
party.setPartyCount(2);
party.resetParty();
setup.setRoundPlayer(0, { name: "Pro", assist: 1 });
setup.setRoundPlayer(1, { name: "Junior", assist: 3 });
const swing = { source: "hardware", direction: 0, speed: .16, loft: .28, launchAngle: .28, ballSpeedMs: 10, backspinRpm: 1000, sidespinRpm: 0 };
for (const seat of [0, 1]) {
  setPlayerProfile(seat ? "adult" : "kids");
  mode.restart();
  assert.equal(mode.getStateSnapshot().crabsAlive, s0.crabsAlive);
  const target = mode.aimAtWorldPoint(0, 0).distanceM;
  assert.equal(party.partyShot(), 1 - seat);
  mode.onShot(swing);
  party.partyShotDelivered();
  stepMode(mode, 9);
  const distance = mode.getStateSnapshot().lastShotDistM;
  assert(distance > 0);
  if (seat === 0) assert(distance < 15, "Pro retains the small measured swing");
  else assert(Math.abs(distance - target) < 3, "Junior lands at the selected target: " + distance + " vs " + target);
}
mode.dispose();

console.log("Kristallfronten: expedition, call-ins, chart, shooting star, victory and survival OK");

