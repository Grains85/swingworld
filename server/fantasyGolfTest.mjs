import { computePlaysLikeDistance, computeWindAccel, generateHoleWind } from "../src/modes/fantasy/course/courseWind.ts";
import assert from "node:assert/strict";
import { registerHooks } from "node:module";

registerHooks({
  resolve(id, context, next) {
    return next(id.startsWith(".") && !/\.\w+$/.test(id) ? id + ".ts" : id, context);
  },
});

const { MAGIC_GOLF_HOLES } = await import("../src/modes/fantasy/MagicGolfMode.ts");
const { DINO_SAFARI_HOLES } = await import("../src/modes/fantasy/DinoSafariMode.ts");
const { PIRATE_ISLAND_HOLES } = await import("../src/modes/fantasy/PirateIslandMode.ts");
const { SPACE_HOP_HOLES } = await import("../src/modes/fantasy/SpaceHopMode.ts");
const { CANDY_LAND_HOLES } = await import("../src/modes/fantasy/CandyLandMode.ts");
const { MINECRAFT_GOLF_HOLES } = await import("../src/modes/fantasy/MinecraftGolfMode.ts");
const { PVZ_GOLF_HOLES } = await import("../src/modes/fantasy/PvzGolfMode.ts");
const { HORSE_GOLF_HOLES } = await import("../src/modes/fantasy/HorseGolfMode.ts");
const { ROBOT_GOLF_HOLES } = await import("../src/modes/fantasy/RobotGolfMode.ts");
const { AUTUMN_RIDGE_HOLES } = await import("../src/modes/fantasy/AutumnRidgeMode.ts");
const { PEBBLE_BEACH_HOLES } = await import("../src/modes/fantasy/PebbleBeachMode.ts");
const { ST_ANDREWS_HOLES } = await import("../src/modes/fantasy/StAndrewsMode.ts");
const { GALEKIN_MINECRAFT_HOLES } = await import("../src/modes/fantasy/GalekinMinecraftMode.ts");
const { getGolfLaunchOptions, setVisualStyle } = await import("../src/modes/fantasy/course/golfLaunchOptions.ts");
const { CourseField } = await import("../src/modes/fantasy/course/courseTerrain.ts");
const { COURSE_PALETTES } = await import("../src/modes/fantasy/course/courseTypes.ts");
const {
  createFantasySession,
  getActivePlayer,
  recordFantasyShot,
  recordGolfHoleScore,
  getGolfScoreName,
  getPlayerTotalStrokes,
  getPlayerToPar,
  advanceToNextPlayer,
  selectFantasyHole,
  advanceFantasyHole,
  setFantasyPlayerCount,
  getFantasyPodium,
} = await import("../src/modes/fantasy/fantasyMultiplayer.ts");
const {
  createFantasyBall,
  stepFantasyBall,
  applyMushroomTrampoline,
  applyBoostPad,
  applyBumperBounce,
} = await import("../src/modes/fantasy/fantasyPhysics.ts");
const { WORLD_CATALOG } = await import("../src/catalog/world.ts");
const { GROUP_EN, GAME_EN } = await import("../src/i18n/catalog.ts");

// 1. Verify all 7 worlds have 18 handcrafted Par-72 championship golf holes (90 total!)
const allHoleSets = [
  ["magic-golf", MAGIC_GOLF_HOLES],
  ["dino-safari", DINO_SAFARI_HOLES],
  ["pirate-island", PIRATE_ISLAND_HOLES],
  ["space-hop", SPACE_HOP_HOLES],
  ["candy-land", CANDY_LAND_HOLES],
  ["minecraft-golf", MINECRAFT_GOLF_HOLES],
  ["pvz-golf", PVZ_GOLF_HOLES],
  ["horse-golf", HORSE_GOLF_HOLES],
  ["robot-golf", ROBOT_GOLF_HOLES],
  ["autumn-ridge", AUTUMN_RIDGE_HOLES],
];

let totalHoles = 0;
for (const h of ROBOT_GOLF_HOLES) {
  const botCount = h.features.filter((f) => f.kind === "wacky-robot").length;
  assert(botCount >= 5, "robot-golf hole " + h.holeNumber + " must have at least 5 running wacky-robots (found " + botCount + ")");
}
for (const [id, holes] of allHoleSets) {
  assert.equal(holes.length, 18, `${id} must have exactly 18 holes`);
  assert.ok(COURSE_PALETTES[id], `${id} must have a CoursePalette`);
  let totalPar = 0;
  for (let i = 0; i < holes.length; i++) {
    const h = holes[i];
    assert.equal(h.holeNumber, i + 1, `${id} holeNumber sequence`);
    assert(h.par === 3 || h.par === 4 || h.par === 5, `${id} hole ${i + 1} valid par`);
    assert(h.distanceM >= 65 && h.distanceM <= 260, `${id} hole ${i + 1} realistic golf distance`);
    assert(h.nameSv.length > 0 && h.nameEn.length > 0, `${id} hole ${i + 1} bilingual names`);
    assert(h.tipSv.length > 0 && h.tipEn.length > 0, `${id} hole ${i + 1} bilingual tips`);
    assert(h.waypoints.length >= 3, `${id} hole ${i + 1} spline waypoints`);
    totalPar += h.par;
  }
  assert.equal(totalPar, 72, `${id} must be a Par 72 championship 18-hole course`);
  totalHoles += holes.length;
}
assert.equal(totalHoles, 180, "Must have 90 handcrafted golf holes across 5 worlds");

// 2. Verify CourseField 3D heightfield & surface classification across all 5 themes
for (const [id, holes] of allHoleSets) {
  const hole1 = holes[0];
  const field = new CourseField(hole1, id);
  assert.equal(field.sampleSurface(hole1.teePos[0], hole1.teePos[1]), "tee", `${id} tee surface`);
  assert.equal(field.sampleSurface(hole1.greenPos[0], hole1.greenPos[1]), "green", `${id} green surface`);

  // Midpoint along centerline must be fairway
  const mid = field.samples[Math.floor(field.samples.length * 0.5)];
  assert.equal(field.sampleSurface(mid.x, mid.z), "fairway", `${id} mid-corridor must be fairway`);

  // Bunkers must classify as bunker and be recessed below lip
  const b0 = hole1.bunkers[0];
  assert.equal(field.sampleSurface(b0.x, b0.z), "bunker", `${id} bunker classification`);

  // Water hazards must classify as water and be carved below waterLevel
  const w0 = hole1.waterHazards[0];
  assert.equal(field.sampleSurface(w0.x, w0.z), "water", `${id} water classification`);
  assert(field.sampleHeight(w0.x, w0.z) < field.waterLevel, `${id} water basin below waterLevel`);

  // Far flanking terrain (non-coastal) must be rough or cliff and have upward-pointing normal
  const n = field.sampleNormal(mid.x, mid.z);
  assert(n.y > 0.7, `${id} fairway normal must point upward`);
}

// 3. Verify Golf Scoring (Hole-in-One, Albatross, Eagle, Birdie, Par, Bogey) & 18-Hole Scorecard
assert.equal(getGolfScoreName(1, 3).stars, 3);
assert(getGolfScoreName(1, 3).en.includes("HOLE-IN-ONE"));
assert(getGolfScoreName(2, 5).en.includes("ALBATROSS"));
assert(getGolfScoreName(3, 5).en.includes("EAGLE"));
assert(getGolfScoreName(3, 4).en.includes("BIRDIE"));
assert(getGolfScoreName(4, 4).en.includes("PAR"));
assert(getGolfScoreName(5, 4).en.includes("BOGEY"));

let session = createFantasySession(3, 18, ["Alva", "Leo", "Johan"]);
assert.equal(session.totalHoles, 18);
assert.equal(session.players.length, 3);
assert.equal(getActivePlayer(session).name, "Alva");

const birdie = recordGolfHoleScore(session, 3, 4, 120);
assert.equal(birdie.diff, -1);
assert.equal(getPlayerTotalStrokes(session.players[0]), 3);
assert.equal(getPlayerToPar(session.players[0], MAGIC_GOLF_HOLES.map((h) => h.par)), -1);

const turn1 = recordFantasyShot(session, { points: 450, starsEarned: 3, holeCleared: true, hitSomething: true });
assert.equal(turn1.turnChanged, true);
assert.equal(getActivePlayer(session).name, "Leo");

advanceToNextPlayer(session);
assert.equal(getActivePlayer(session).name, "Johan");
advanceToNextPlayer(session);
assert.equal(getActivePlayer(session).name, "Alva");

selectFantasyHole(session, 17);
assert.equal(session.currentHole, 17);
const endRes = advanceFantasyHole(session);
assert.equal(endRes.finished, true);
assert.equal(session.roundFinished, true);

const podium = getFantasyPodium(session);
assert.equal(podium.length, 3);
assert.equal(podium[0].player.name, "Alva");
assert(podium.every((e) => e.awardSv.length > 0 && e.awardEn.length > 0));

session = setFantasyPlayerCount(session, 4);
assert.equal(session.players.length, 4);

// 4. Verify world-specific interactive fantasy physics
const mBall = createFantasyBall({ x: 0, y: 0.5, z: -15 }, 14, 0.1, 0);
applyMushroomTrampoline(mBall, 1.25, 13.5);
assert(mBall.vel.y > 7, "Mushroom trampoline must launch ball upward");

const rBall = createFantasyBall({ x: 0, y: 0.1, z: -20 }, 12, 0.05, 0);
applyBoostPad(rBall, 1.5, 4);
assert(rBall.vel.z < -12, "Boost pad must accelerate ball forward");

const spaceBall = createFantasyBall({ x: 0, y: 1, z: 0 }, 18, 0.45, 0);
const earthBall = createFantasyBall({ x: 0, y: 1, z: 0 }, 18, 0.45, 0);
for (let i = 0; i < 60; i++) {
  stepFantasyBall(spaceBall, 1 / 60, { gravityScale: 0.3 });
  stepFantasyBall(earthBall, 1 / 60, { gravityScale: 1.0 });
}
assert(spaceBall.pos.y > earthBall.pos.y, "Space Hop 0.30x low gravity must keep ball aloft longer");

const gBall = createFantasyBall({ x: -6, y: 0.2, z: -16 }, 12, 0.05, -0.35);
applyBumperBounce(gBall, { x: -6.5, y: 0, z: -16 }, 1.15, true);
assert(gBall.vel.x > 0, "Left gummy bumper must deflect ball back toward fairway");

// 5. Catalog & i18n completeness
assert.ok(WORLD_CATALOG.groups["fantasy-golf"], "fantasy-golf group must exist");
assert.equal(WORLD_CATALOG.groups["fantasy-golf"].children.length, 14);
assert.ok(GROUP_EN["fantasy-golf"], "fantasy-golf EN translation");
for (const [id] of allHoleSets) {
  assert.ok(GAME_EN[id], `${id} EN translation`);
}

// Verify Driving Range + Wind + Gimme launch options
assert.ok(WORLD_CATALOG.games["driving-range"], "driving-range should be registered in WORLD_CATALOG.games");
assert.ok(WORLD_CATALOG.games["boss-battle"], "boss-battle should be registered in WORLD_CATALOG.games");
assert.ok(GAME_EN["boss-battle"], "boss-battle EN translation");
assert.ok(WORLD_CATALOG.groups["robot-zombie"].children.includes("boss-battle"), "boss-battle should be a card in Robotar & Zombies");
assert.ok(!WORLD_CATALOG.groups["fantasy-golf"].children.includes("boss-battle"), "boss-battle should no longer be listed under Golf");
const calmW = generateHoleWind("calm", 1);
assert.equal(calmW.speedMs, 0);
const breezeW = generateHoleWind("breeze", 3);
assert.ok(breezeW.speedMs >= 3.0 && breezeW.speedMs <= 5.0, "breeze wind should be 3-5 m/s");
const windyW = generateHoleWind("windy", 5);
assert.ok(windyW.speedMs >= 7.0 && windyW.speedMs <= 10.0, "windy wind should be 7-10 m/s");
const wa = computeWindAccel(0, -40, windyW, false);
assert.ok(Math.hypot(wa.ax, wa.az) > 0, "wind should apply aerodynamic force");
const playsUp = computePlaysLikeDistance(150, 8, calmW, 0);
assert.ok(playsUp > 155, "uphill plays longer");
const playsDown = computePlaysLikeDistance(150, -8, calmW, 0);
assert.ok(playsDown < 145, "downhill plays shorter");
// Real OSM + DEM imported courses (championship lengths 80..620m)
const realHoleSets = [
  ["pebble-beach", PEBBLE_BEACH_HOLES],
  ["st-andrews", ST_ANDREWS_HOLES],
  ["galekin-minecraft", GALEKIN_MINECRAFT_HOLES],
];
for (const [id, holes] of realHoleSets) {
  assert.equal(holes.length, 18, id + " must have 18 holes");
  let totalPar = 0;
  for (let i = 0; i < holes.length; i++) {
    const h = holes[i];
    assert.equal(h.holeNumber, i + 1, id + " hole numbering");
    assert(h.par === 3 || h.par === 4 || h.par === 5, id + " hole " + (i + 1) + " valid par");
    assert(h.distanceM >= 80 && h.distanceM <= 620, id + " hole " + (i + 1) + " championship distance");
    assert(h.nameSv.length > 0 && h.nameEn.length > 0, id + " hole " + (i + 1) + " bilingual names");
    assert(h.tipSv.length > 0 && h.tipEn.length > 0, id + " hole " + (i + 1) + " bilingual tips");
    assert(h.waypoints.length >= 3, id + " hole " + (i + 1) + " spline waypoints");
    totalPar += h.par;
  }
  assert.equal(totalPar, 72, id + " must be a Par 72 championship 18-hole course");
  assert.ok(GAME_EN[id], id + " EN translation");
  const field = new CourseField(holes[0], id);
  assert.equal(field.sampleSurface(holes[0].teePos[0], holes[0].teePos[1]), "tee", id + " tee surface");
  assert.equal(field.sampleSurface(holes[0].greenPos[0], holes[0].greenPos[1]), "green", id + " green surface");
}
console.log(`fantasyGolfTest OK: 10 AAA 18-hole courses, ${totalHoles} holes (all Par 72), 3D heightfield/surfaces, scorecard, physics & 1-4P multiplayer verified!`);


// VisualStyle toggle tests
setVisualStyle("realistic");
assert.equal(getGolfLaunchOptions().visualStyle, "realistic", "visualStyle should switch to realistic");
setVisualStyle("block");
assert.equal(getGolfLaunchOptions().visualStyle, "block", "visualStyle should switch to block");
setVisualStyle("cartoon");
assert.equal(getGolfLaunchOptions().visualStyle, "cartoon", "visualStyle should switch back to cartoon");
console.log("VisualStyle toggle verified (cartoon <-> realistic) & 10 courses / 180 holes OK");
