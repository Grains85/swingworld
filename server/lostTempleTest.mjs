import assert from "node:assert/strict";
import { registerHooks } from "node:module";

registerHooks({
  resolve(id, context, next) {
    return next(id.startsWith(".") && !/\.\w+$/.test(id) ? id + ".ts" : id, context);
  },
});

const { LostTempleMode } = await import("../src/modes/scifi/LostTempleMode.ts");
const {
  BASE_ELEVATION,
  TEMPLE_ELEVATION,
  LOST_TEMPLE_BASES,
  getLostTempleMapHeight,
} = await import("../src/modes/scifi/lostTemple/mapLayout.ts");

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

// 1. Canonical 4-base StarCraft Brood War Lost Temple heightfield
assert(
  Math.abs(getLostTempleMapHeight(LOST_TEMPLE_BASES.south.x, LOST_TEMPLE_BASES.south.z) - BASE_ELEVATION) < 0.25,
  "6 o'clock Terran main base should sit at 5.0 m elevation",
);
assert(
  Math.abs(getLostTempleMapHeight(LOST_TEMPLE_BASES.north.x, LOST_TEMPLE_BASES.north.z) - BASE_ELEVATION) < 0.25,
  "12 o'clock Zerg Hive should sit at 5.0 m elevation",
);
assert(
  Math.abs(getLostTempleMapHeight(LOST_TEMPLE_BASES.west.x, LOST_TEMPLE_BASES.west.z) - BASE_ELEVATION) < 0.25,
  "9 o'clock West Zerg base should sit at 5.0 m elevation",
);
assert(
  Math.abs(getLostTempleMapHeight(LOST_TEMPLE_BASES.east.x, LOST_TEMPLE_BASES.east.z) - BASE_ELEVATION) < 0.25,
  "3 o'clock East Zerg base should sit at 5.0 m elevation",
);
assert(
  Math.abs(getLostTempleMapHeight(0, 0) - TEMPLE_ELEVATION) < 0.25,
  "Central Lost Temple plateau should sit at 3.2 m elevation",
);
const rampH = getLostTempleMapHeight(0, 72);
assert(rampH > 0.8 && rampH < 4.5, "South ramp should slope smoothly from 5.0 m down to natural basin");
assert(getLostTempleMapHeight(0, 52) < 0.9, "South Natural expansion should lie in the low jungle basin");

// 2. Default mode is Conquest ("conquest") with 3 Zerg bases & units spread across the map
const ctx = makeStubCtx();
const mode = new LostTempleMode(ctx.audio, ctx);
assert.equal(mode.id, "lost-temple");
mode.start();

const s0 = mode.getStateSnapshot();
assert.equal(s0.playMode, "conquest", "Default Lost Temple mode should be Conquest (Fälttåg)");
assert.equal(s0.phase, "ready");
assert.equal(s0.zergBasesLeft, 3, "Conquest starts with 3 enemy Zerg bases (West, East, North Hive)");
assert(s0.zergAlive >= 90, "Zerg packs should be spread across the entire Lost Temple map");
assert.equal(s0.marinesAlive, 4, "Player starts with 4 Terran Marines defending South ramp");
assert.equal(s0.minerals, 100);
assert.equal(s0.gas, 25);
assert.equal(s0.rangeOverlayVisible, false, "Range distance signs should be hidden in Conquest");

// 2b. Conquest lines the tank up by itself: the aim sits on something to hit, in reach, and is not a manual aim
assert.equal(s0.manualAim, false, "Conquest should start lined up automatically");
assert(s0.aimDistM >= 20 && s0.aimDistM <= 235, "Auto line-up should pick a target in reach (got " + s0.aimDistM + ")");
assert.equal(mode.sim.isAreaCleared(s0.aimX, s0.aimZ, 16), false, "Auto line-up should aim at something to hit");
// A spot the player picks is a manual aim; once that spot is empty the tank lines itself up again after the shot
const emptySpot = mode.aimAtWorldPoint(60, 60);
assert.equal(mode.getStateSnapshot().manualAim, true);
if (mode.sim.isAreaCleared(60, 60, 16)) {
  mode.fireDebugShotToDistance(emptySpot.distanceM);
  for (let i = 0; i < 900 && mode.getStateSnapshot().phase !== "ready"; i++) mode.update(1 / 60);
  const relined = mode.getStateSnapshot();
  assert.equal(relined.manualAim, false, "After a shot at an empty spot the tank should line itself up again");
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
assert(aimedNat.distanceM > 48 && aimedNat.distanceM < 56, "South Natural should be ~52m from South base");
assert.equal(mode.getStateSnapshot().phase, "ready");
assert.equal(mode.getStateSnapshot().totalShots, 0);

// 4. Firing a shot kills Zerglings, creates blood splatters, and awards Minerals
mode.fireDebugShotToDistance(aimedNat.distanceM);
assert.equal(mode.getStateSnapshot().phase, "flying");
stepMode(mode, 7.5);
const sAfter1 = mode.getStateSnapshot();
assert.equal(sAfter1.totalShots, 1);
assert(sAfter1.totalKills >= 3, "Precision artillery into South Natural Zerg pack should score kills");
assert(sAfter1.minerals > 100, "Killing Zerg should earn Minerals");
assert(sAfter1.bloodPoolCount > 0, "Killing Zerglings should create crimson blood splatters");
assert.equal(sAfter1.phase, "ready");

// 5. Build System: Marines (50 Min), Bunker (100 Min), Siege Tank (125 Min / 50 Gas), Nuke (150 Min / 100 Gas)
const beforeMarines = mode.getStateSnapshot().minerals;
assert.equal(mode.buildOption("marines"), true, "Building Marines should succeed with >= 50 Minerals");
assert.equal(mode.getStateSnapshot().minerals, beforeMarines - 50);
assert(mode.getStateSnapshot().marinesAlive >= 4, "Marines squad should spawn");

// Let passive income & skirmishes tick to test Bunker, Tank & Nuke
stepMode(mode, 18.0);
const beforeBunker = mode.getStateSnapshot().minerals;
if (beforeBunker >= 100) {
  assert.equal(mode.buildOption("bunker"), true, "Building Bunker should succeed");
  assert.equal(mode.getStateSnapshot().bunkersAlive, 1);
}

// Clear Central Temple & verify front-line advance + Temple capture
for (let i = 0; i < 3 && mode.getStateSnapshot().templeOwner !== "terran"; i++) {
  const aimC = mode.aimAtWorldPoint(0, 0);
  mode.fireDebugShotToDistance(aimC.distanceM);
  stepMode(mode, 7.5);
}
const sAfterTemple = mode.getStateSnapshot();
assert.equal(sAfterTemple.templeOwner, "terran", "Clearing Central Temple should capture it for Terran");
assert(sAfterTemple.controlledBases.includes("center"), "Central Temple should become a controlled base");

// Reposition to Central Temple to attack West, East, and North Hive!
assert.equal(mode.repositionToBase("center"), true, "Player can reposition Command Tank to captured Central Temple");
assert(Math.abs(mode.getStateSnapshot().playerZ) < 1, "Tank should reposition to Central Temple (0, 0)");

// Accumulate enough resources for Siege Tank & Tactical Nuke, then test both!
stepMode(mode, 45.0);
assert.equal(mode.buildOption("tank"), true, "Building allied Siege Tank should succeed");
assert(mode.getStateSnapshot().alliedTanksAlive >= 1);

stepMode(mode, 45.0);
assert.equal(mode.buildOption("nuke"), true, "Arming Tactical Nuke should succeed");
assert.equal(mode.getStateSnapshot().nukeArmed, true);

// Drop the Tactical Nuke on West Zerg Base (-102, 0)!
const aimWest = mode.aimAtWorldPoint(LOST_TEMPLE_BASES.west.x, LOST_TEMPLE_BASES.west.z);
mode.fireDebugShotToDistance(aimWest.distanceM);
stepMode(mode, 8.5);
const sAfterNuke = mode.getStateSnapshot();
assert.equal(sAfterNuke.nukeArmed, false, "Nuke should be consumed on shot");
assert(sAfterNuke.zergBasesLeft <= 2, "Tactical Nuke + allied tank volley should destroy West Hatchery");

// Destroy East Base (+102, 0) and North Hive (0, -102) to verify Conquest Victory!
for (const base of [LOST_TEMPLE_BASES.east, LOST_TEMPLE_BASES.north]) {
  for (let shot = 0; shot < 4 && mode.getStateSnapshot().phase !== "victory"; shot++) {
    if (mode.getStateSnapshot().phase === "ready") {
      const aimB = mode.aimAtWorldPoint(base.x, base.z);
      mode.fireDebugShotToDistance(aimB.distanceM);
    }
    stepMode(mode, 8.5);
  }
}
const sVictory = mode.getStateSnapshot();
assert.equal(sVictory.zergBasesLeft, 0, "All 3 Zerg bases should be destroyed");
assert.equal(sVictory.phase, "victory", "Destroying all 3 Zerg bases triggers Conquest Victory");

// 6. Switch to single polished Lost Temple Range mode
mode.setPlayMode("range");
const sRange0 = mode.getStateSnapshot();
assert.equal(sRange0.playMode, "range");
assert.equal(sRange0.phase, "ready");
assert.equal(sRange0.rangeOverlayVisible, true, "Range distance markers (50/100/150/200m) must be visible in Range mode");
assert(sRange0.zergAlive >= 60, "Range mode should spawn dense Zergling swarms across 50-200m");

const aim100 = mode.aimAtWorldPoint(0, 2);
mode.fireDebugShotToDistance(aim100.distanceM);
stepMode(mode, 7.5);
const sRange1 = mode.getStateSnapshot();
assert.equal(sRange1.phase, "ready", "Range mode smoothly returns to ready after every shot");
assert(sRange1.totalKills >= 1, "Range artillery shot should kill Zerglings at 100m");
assert(sRange1.bloodPoolCount > 0, "Range kills should leave crimson blood splatters");

// 7. Restart & clean dispose
mode.restart();
assert.equal(mode.getStateSnapshot().totalShots, 0);
mode.dispose();

console.log("Lost Temple (Fälttåg 4-bas RTS + byggsystem + minimap + Nuke + seger & trimmad Range) OK!");

