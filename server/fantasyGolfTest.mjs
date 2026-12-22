import assert from "node:assert/strict";
import { registerHooks } from "node:module";

registerHooks({
  resolve(id, context, next) {
    return next(id.startsWith(".") && !/\.\w+$/.test(id) ? id + ".ts" : id, context);
  },
});

const {
  createFantasyBall,
  computeFantasyLaunch,
  stepFantasyBall,
  applyMushroomTrampoline,
  applyBoostPad,
  applyBumperBounce,
  applyWarpRingBoost,
  classifyDinoTrajectory,
  resolveBarrelChain,
} = await import("../src/modes/fantasy/fantasyPhysics.ts");

const {
  createFantasySession,
  getActivePlayer,
  recordFantasyShot,
  advanceToNextPlayer,
  selectFantasyHole,
  advanceFantasyHole,
  getFantasyPodium,
  setFantasyPlayerCount,
} = await import("../src/modes/fantasy/fantasyMultiplayer.ts");

const { MAGIC_GOLF_HOLES } = await import("../src/modes/fantasy/MagicGolfMode.ts");
const { DINO_SAFARI_HOLES } = await import("../src/modes/fantasy/DinoSafariMode.ts");
const { PIRATE_ISLAND_HOLES } = await import("../src/modes/fantasy/PirateIslandMode.ts");
const { SPACE_HOP_HOLES } = await import("../src/modes/fantasy/SpaceHopMode.ts");
const { CANDY_LAND_HOLES } = await import("../src/modes/fantasy/CandyLandMode.ts");
const { GROUP_EN, GAME_EN } = await import("../src/i18n/catalog.ts");
const { WORLD_CATALOG } = await import("../src/catalog/world.ts");

// 1. Verify all 5 worlds have 9 handcrafted holes = 45 total holes with complete SV & EN text
const allHoleSets = [
  ["magic-golf", MAGIC_GOLF_HOLES],
  ["dino-safari", DINO_SAFARI_HOLES],
  ["pirate-island", PIRATE_ISLAND_HOLES],
  ["space-hop", SPACE_HOP_HOLES],
  ["candy-land", CANDY_LAND_HOLES],
];
let totalHoles = 0;
for (const [id, holes] of allHoleSets) {
  assert.equal(holes.length, 9, `${id} must have 9 unique holes`);
  totalHoles += holes.length;
  for (const h of holes) {
    assert(h.nameSv.length > 2 && h.nameEn.length > 2, `${id} hole missing localized names`);
    assert(h.tipSv.length > 5 && h.tipEn.length > 5, `${id} hole missing localized tips`);
    assert(h.distanceM >= 30 && h.distanceM <= 95, `${id} hole distance out of range`);
  }
}
assert.equal(totalHoles, 45, "All 5 Fantasy Golf worlds must total 45 holes");

// 2. Kids vs Adult launch forgiveness
const kidLaunch = computeFantasyLaunch(10, 0.08, 0.5, true);
const adultLaunch = computeFantasyLaunch(10, 0.08, 0.5, false);
assert(kidLaunch.speedMs > adultLaunch.speedMs * 1.4, "Kids mode should boost gentle swings");
assert(kidLaunch.launchAngleRad > adultLaunch.launchAngleRad, "Kids mode should lift very flat shots");
assert(Math.abs(kidLaunch.directionRad) < Math.abs(adultLaunch.directionRad), "Kids mode should soften dispersion");

// 3. World 1: Mushroom Trampoline & Rainbow Boost Pad physics
const mBall = createFantasyBall({ x: 0, y: 1.0, z: -15 }, 16, 0.1, 0);
const vzBefore = mBall.vel.z;
applyMushroomTrampoline(mBall, 1.3, 14.0);
assert(mBall.vel.y >= 14.0, "Mushroom trampoline must launch ball upward");
assert(mBall.vel.z < vzBefore, "Mushroom trampoline must boost forward speed");

const rbBall = createFantasyBall({ x: 0, y: 0.3, z: -10 }, 12, 0.05, 0);
const rbZBefore = Math.abs(rbBall.vel.z);
applyBoostPad(rbBall, 14, 6.2);
assert(Math.abs(rbBall.vel.z) >= rbZBefore + 10, "Rainbow/Peppermint boost pad must accelerate ball forward");
assert(rbBall.vel.y >= 6.2, "Boost pad must add upward lift");

// 4. World 2: Dino-Safari low/mid/high trajectory classification
assert.equal(classifyDinoTrajectory(2.4), "low");
assert.equal(classifyDinoTrajectory(7.8), "mid");
assert.equal(classifyDinoTrajectory(14.5), "high");

// 5. World 3: Pirate Island shallow-angle water skip vs steep sink + Rum Barrel chain reaction
const skipBall = createFantasyBall({ x: 0, y: 1.4, z: 0 }, 28, 0.06, 0, 0.3);
let skipped = false;
for (let i = 0; i < 240; i++) {
  const ev = stepFantasyBall(skipBall, 1 / 60, { waterSurfaceY: 0, maxWaterSkips: 5 });
  if (ev.waterSkipped) skipped = true;
}
assert(skipped && skipBall.waterSkips >= 1, "Shallow fast cannonball must skip across Caribbean water");

const steepBall = createFantasyBall({ x: 0, y: 10, z: 0 }, 6, -0.8, 0, 0.3);
let sank = false;
for (let i = 0; i < 180; i++) {
  const ev = stepFantasyBall(steepBall, 1 / 60, { waterSurfaceY: 0, maxWaterSkips: 5 });
  if (ev.sankInWater) sank = true;
}
assert(sank, "Steep slow shot must splash & sink in water");

const barrels = [
  { x: -6, z: -30, intact: true },
  { x: 0, z: -34, intact: true },
  { x: 6, z: -38, intact: true },
  { x: 30, z: -70, intact: true }, // out of chain range
];
const chain = resolveBarrelChain(0, barrels, 11.5);
assert.deepEqual(chain, [0, 1, 2], "Rum barrel chain reaction should cascade across connected barrels only");

// 6. World 4: Space Hop 0.30x Low Gravity hangtime/distance & Warp Ring boost
const earthBall = createFantasyBall({ x: 0, y: 0.3, z: 0 }, 22, 0.32, 0);
const spaceBall = createFantasyBall({ x: 0, y: 0.3, z: 0 }, 22, 0.32, 0);
for (let i = 0; i < 400; i++) {
  stepFantasyBall(earthBall, 1 / 60, { gravityScale: 1.0 });
  stepFantasyBall(spaceBall, 1 / 60, { gravityScale: 0.30, drag: 0.004 });
}
assert(spaceBall.maxHeight > earthBall.maxHeight * 2.3, "Space Hop 0.30x gravity must soar >2.3x higher");
assert(spaceBall.distanceTraveled > earthBall.distanceTraveled * 1.8, "Space Hop 0.30x gravity must carry significantly farther");

const warpBall = createFantasyBall({ x: 2, y: 6, z: -20 }, 18, 0.1, 0.15);
const wZBefore = Math.abs(warpBall.vel.z);
applyWarpRingBoost(warpBall);
assert(Math.abs(warpBall.vel.z) > wZBefore * 1.15, "Warp ring must boost forward velocity");

// 7. World 5: Candy Land gummy-bear bumper deflection
const gBall = createFantasyBall({ x: -5.5, y: 1.0, z: -15 }, 16, 0.05, -0.4);
applyBumperBounce(gBall, { x: -6.5, y: 0, z: -16 }, 1.15, true);
assert(gBall.vel.x > 0, "Left gummy bumper must bounce ball back toward center fairway");
assert(gBall.vel.z < -3, "Gummy bumper must preserve forward momentum");

// 8. 1-4P Turn-Based Multiplayer & End-of-Round Podium
let session = createFantasySession(3, 9, ["Alva", "Leo", "Johan"]);
assert.equal(session.players.length, 3);
assert.equal(getActivePlayer(session).name, "Alva");

const turn1 = recordFantasyShot(session, { points: 450, starsEarned: 3, holeCleared: true, hitSomething: true });
assert.equal(turn1.turnChanged, true);
assert.equal(getActivePlayer(session).name, "Leo");

const turn2 = recordFantasyShot(session, { points: 300, starsEarned: 2, hitSomething: true });
assert.equal(getActivePlayer(session).name, "Johan");

advanceToNextPlayer(session);
assert.equal(getActivePlayer(session).name, "Alva");

selectFantasyHole(session, 8);
assert.equal(session.currentHole, 8);
const endRes = advanceFantasyHole(session);
assert.equal(endRes.finished, true);
assert.equal(session.roundFinished, true);

const podium = getFantasyPodium(session);
assert.equal(podium.length, 3);
assert.equal(podium[0].player.name, "Alva");
assert.equal(podium[1].player.name, "Leo");
assert(podium.every((e) => e.awardSv.length > 0 && e.awardEn.length > 0), "Every kid gets a joyful podium award");

session = setFantasyPlayerCount(session, 4);
assert.equal(session.players.length, 4);

// 9. Catalog & i18n completeness
assert.ok(WORLD_CATALOG.groups["fantasy-golf"], "fantasy-golf group must exist in WORLD_CATALOG");
assert.equal(WORLD_CATALOG.groups["fantasy-golf"].children.length, 5);
assert.ok(GROUP_EN["fantasy-golf"], "fantasy-golf must have English translation");
for (const [id] of allHoleSets) {
  assert.ok(GAME_EN[id], `${id} must have English catalog translation`);
}

console.log(`fantasyGolfTest OK: 5 worlds, ${totalHoles} holes, distinct physics, 1-4P multiplayer & podium, i18n verified!`);
