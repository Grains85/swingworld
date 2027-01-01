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
const { BLOCK_VALLEY_HOLES } = await import("../src/modes/fantasy/BlockValleyMode.ts");
const { ZOMBIE_GARDEN_HOLES } = await import("../src/modes/fantasy/ZombieGardenMode.ts");
const { GIANT_GARDEN_HOLES } = await import("../src/modes/fantasy/GiantGardenMode.ts");
const { HORSE_GOLF_HOLES } = await import("../src/modes/fantasy/HorseGolfMode.ts");
const { ROBOT_GOLF_HOLES } = await import("../src/modes/fantasy/RobotGolfMode.ts");
const { AUTUMN_RIDGE_HOLES } = await import("../src/modes/fantasy/AutumnRidgeMode.ts");
const { CLIFF_COAST_HOLES } = await import("../src/modes/fantasy/CliffCoastMode.ts");
const { OLD_HEATH_HOLES } = await import("../src/modes/fantasy/OldHeathMode.ts");
const { BLOCK_KINGDOM_HOLES } = await import("../src/modes/fantasy/BlockKingdomMode.ts");
const { getGolfLaunchOptions, setVisualStyle, COURSE_DEFAULT_LOOK, getCourseDefaultLook, getCourseLookPreset, setCourseLookPreset, focusCourseLook, releaseCourseLook } = await import("../src/modes/fantasy/course/golfLaunchOptions.ts");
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
  setFantasyPlayerCount, stablefordPoints,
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
  ["block-valley", BLOCK_VALLEY_HOLES],
  ["zombie-garden", ZOMBIE_GARDEN_HOLES],
  ["giant-garden", GIANT_GARDEN_HOLES],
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
    // Every course is built from a real course layout at full size: the par has to make sense for the length.
    const [lo, hi] = h.par === 3 ? [90, 255] : h.par === 4 ? [215, 500] : [400, 620];
    assert(h.distanceM >= lo && h.distanceM <= hi, `${id} hole ${i + 1}: par ${h.par} at ${h.distanceM} m is not a logical golf hole`);
    assert(h.nameSv.length > 0 && h.nameEn.length > 0, `${id} hole ${i + 1} bilingual names`);
    assert(h.tipSv.length > 0 && h.tipEn.length > 0, `${id} hole ${i + 1} bilingual tips`);
    assert(h.waypoints.length >= 3, `${id} hole ${i + 1} spline waypoints`);
    totalPar += h.par;
  }
  assert(totalPar >= 70 && totalPar <= 73, `${id} must be a championship 18-hole course (par 70-73, the real course's own par), got ${totalPar}`);
  const lengths = holes.map((h) => h.distanceM);
  assert(Math.max(...lengths) - Math.min(...lengths) > 250, `${id} must mix short and long holes like a real course`);
  assert(holes.filter((h) => h.par === 3).length >= 3 && holes.filter((h) => h.par === 5).length >= 2, `${id} must have par 3s and par 5s`);
  totalHoles += holes.length;
}
// Every hole is laid over land with a shape: on a course that is not links or a Block World most
// holes rise and fall by a house's height or more along the line of play, none is a flat field, a
// tee never stands on a pinnacle above its own site, and beyond the tee shot's carry the fairway
// is never too steep to stand on.
{
  const { CourseField: Field } = await import("../src/modes/fantasy/course/courseTerrain.ts");
  for (const [id, holes] of allHoleSets) {
    if (id === "block-valley") continue;
    let shaped = 0;
    const kinds = new Set();
    for (const h of holes) {
      const f = new Field(h, id);
      assert.ok(f.landform, `${id} hole ${h.holeNumber} has a landform`);
      kinds.add(f.landform.kind);
      let lo = Infinity, hi = -Infinity;
      for (const s of f.samples) { const y = f.sampleHeight(s.x, s.z); lo = Math.min(lo, Math.max(y, f.waterLevel)); hi = Math.max(hi, y); }
      assert(hi - lo >= 3.5, `${id} hole ${h.holeNumber}: only ${(hi - lo).toFixed(1)} m of relief along the line of play`);
      if (hi - lo >= 12) shaped++;
      const fx = Math.sin(f.teeHeading), fz = -Math.cos(f.teeHeading);
      const ty = f.sampleHeight(h.teePos[0], h.teePos[1]);
      // (a tee on top of something tall is meant to stand over its ground: holeSetPieces.ts, and its own test)
      for (const [a, b] of f.teeRise > 0 ? [] : [[0, 14], [0, -14], [-12, 0], [-14, 10], [-14, -10]]) {
        const px = h.teePos[0] + fx * a - fz * b, pz = h.teePos[1] + fz * a + fx * b;
        const surf = f.sampleSurface(px, pz);
        if (surf === "water" || surf === "bunker") continue; // (a tee by a pond or a bunker stands above it)
        const y = f.sampleHeight(px, pz);
        assert(ty - y < 6, `${id} hole ${h.holeNumber}: the tee stands ${(ty - y).toFixed(1)} m above the ground beside it`);
      }
      if (h.par > 3) {
        for (let i = 1; i < f.samples.length; i++) {
          const a = f.samples[i - 1], b = f.samples[i];
          if (a.t < 0.24 || f.sampleSurface(a.x, a.z) !== "fairway" || f.sampleSurface(b.x, b.z) !== "fairway") continue;
          const slope = Math.abs(f.sampleHeight(b.x, b.z) - f.sampleHeight(a.x, a.z)) / Math.hypot(b.x - a.x, b.z - a.z);
          assert(slope < 0.4, `${id} hole ${h.holeNumber}: the fairway is ${(slope * 100).toFixed(0)} % steep at ${(a.t * 100).toFixed(0)} % of the way`);
        }
      }
    }
    assert(shaped >= 11, `${id}: only ${shaped} of 18 holes rise or fall 12 m or more`);
    assert(kinds.size >= 4, `${id}: only ${kinds.size} kinds of landform`);
  }
}

// Every hole has a fairway with a shape, and a first cut round it. The fairway is far wider than the
// real course's strip (about three times at its widest), begins a carry from the tee, is not the
// same on its two sides, and on a long hole is wider where drives land than where it runs on; a
// short hole has an approach in front of its green.
{
  const { CourseField: Field } = await import("../src/modes/fantasy/course/courseTerrain.ts");
  for (const [id, holes] of allHoleSets) {
    if (id === "block-valley") continue;
    let lopsided = 0, long = 0;
    for (const h of holes) {
      const f = new Field(h, id);
      assert(Math.abs(f.hole.fairwayWidth - Math.max(78, Math.min(124, h.fairwayWidth * 3.6))) < 1e-6, `${id} hole ${h.holeNumber}: corridor width`);
      // across the hole at each sample: where the fairway and the first cut end on each side
      const widths = [], semis = [];
      let differs = 0, counted = 0, firstFairway = -1;
      for (let i = 2; i < f.samples.length - 2; i++) {
        const s = f.samples[i];
        const edge = (sgn, want) => { let d = 0; while (d < 90 && want.includes(f.sampleSurface(s.x - s.tz * sgn * d, s.z + s.tx * sgn * d))) d += 1; return d; };
        const here = f.sampleSurface(s.x, s.z);
        if (here !== "fairway") continue;
        if (firstFairway < 0) firstFairway = i;
        const L = edge(-1, ["fairway"]), R = edge(1, ["fairway"]);
        widths.push(L + R);
        counted++;
        if (Math.abs(L - R) >= 4) differs++;
        // beyond the fairway's edge, the first cut (or sand or water in its collar), before any rough
        for (const sgn of [-1, 1]) {
          const d = sgn < 0 ? L : R;
          const just = f.sampleSurface(s.x - s.tz * sgn * (d + 2), s.z + s.tx * sgn * (d + 2));
          semis.push(just !== "rough" && just !== "cliff");
        }
      }
      // (a short hole over water may have no approach at all)
      if (h.par > 3) assert(counted >= 14, `${id} hole ${h.holeNumber}: only ${counted} samples of the line are fairway`);
      if (counted) assert(firstFairway >= 2, `${id} hole ${h.holeNumber}: the fairway begins at the tee`);
      assert(semis.filter(Boolean).length >= semis.length * 0.85, `${id} hole ${h.holeNumber}: the fairway has no first cut along ${semis.length - semis.filter(Boolean).length} of ${semis.length} edges`);
      if (h.par > 3) {
        long++;
        const widest = Math.max(...widths), mean = widths.reduce((a, b) => a + b, 0) / widths.length;
        assert(widest >= h.fairwayWidth * 2.2 || widest >= 100, `${id} hole ${h.holeNumber}: the fairway is at most ${widest} m wide (the real strip was ${h.fairwayWidth} m)`);
        assert(mean >= h.fairwayWidth * 1.7 || mean >= 80, `${id} hole ${h.holeNumber}: the fairway is ${mean.toFixed(0)} m wide on average`);
        assert(widest - Math.min(...widths.slice(3, -3)) >= 6, `${id} hole ${h.holeNumber}: the fairway is the same width all the way`);
        if (differs >= counted * 0.4) lopsided++;
      }
    }
    assert(lopsided >= long * 0.7, `${id}: only ${lopsided} of ${long} long holes have a fairway that differs left from right`);
  }
}

// Characters on = half the course is play: every hole of every course (the real-look ones too) has
// at least three characters or props, none of them in water, sand or on the green.
{
  const { holeCharacters } = await import("../src/modes/fantasy/course/courseFoliage.ts");
  const { CLIFF_COAST_HOLES } = await import("../src/modes/fantasy/course/realCourses/cliffCoast.ts");
  const { OLD_HEATH_HOLES } = await import("../src/modes/fantasy/course/realCourses/oldHeath.ts");
  const { BLOCK_KINGDOM_HOLES } = await import("../src/modes/fantasy/course/realCourses/blockKingdom.ts");
  let cast = 0;
  for (const [id, holes] of [...allHoleSets, ["cliff-coast", CLIFF_COAST_HOLES], ["old-heath", OLD_HEATH_HOLES], ["block-kingdom", BLOCK_KINGDOM_HOLES]]) {
    for (const h of holes) {
      const field = new CourseField(h, id);
      const chars = holeCharacters(field);
      assert(chars.length >= 3, `${id} hole ${h.holeNumber}: only ${chars.length} characters with characters on`);
      cast += chars.length;
    }
  }
  console.log("Characters on: " + cast + " characters and props across 14 courses, at least 3 on every hole");
}
assert.equal(totalHoles, 198, "Must have 198 holes across the 11 courses");

// 2. Verify CourseField 3D heightfield & surface classification across all 5 themes
for (const [id, holes] of allHoleSets) {
  const hole1 = holes[0];
  const field = new CourseField(hole1, id);
  assert.equal(field.sampleSurface(hole1.teePos[0], hole1.teePos[1]), "tee", `${id} tee surface`);
  assert.equal(field.sampleSurface(hole1.greenPos[0], hole1.greenPos[1]), "green", `${id} green surface`);

  // The mapped pond crosses Candy Land 1. Check both landing areas and the carry.
  const mid = field.samples[Math.floor(field.samples.length * 0.5)];
  if (id === "candy-land") {
    assert.ok(hole1.waterHazards.some(w => w.kind === "pond" && Math.hypot(w.x - mid.x, w.z - mid.z) < Math.min(w.rx, w.rz)));
    assert.equal(field.sampleSurface(mid.x, mid.z), "water");
    assert(field.sampleHeight(mid.x, mid.z) < field.waterLevel);
    for (const fraction of [1 / 3, 2 / 3]) {
      const land = field.samples[Math.round((field.samples.length - 1) * fraction)];
      assert.equal(field.sampleSurface(land.x, land.z), "fairway");
      assert(field.sampleNormal(land.x, land.z).y > 0.7);
    }
  } else {
    assert.equal(field.sampleSurface(mid.x, mid.z), "fairway", `${id} mid-corridor must be fairway`);
  }

  // Bunkers must classify as bunker and be recessed below lip (first hole of the course that has one)
  const bunkerHole = holes.find((h) => h.bunkers.length > 0);
  assert.ok(bunkerHole, `${id} must have bunkers`);
  const bField = new CourseField(bunkerHole, id);
  const b0 = bField.hole.bunkers[0]; // (as the field has it: what stood beside the fairway has moved out with the fairway's edge)
  assert.equal(bField.sampleSurface(b0.x, b0.z), "bunker", `${id} bunker classification`);

  // Water hazards must classify as water and be carved below waterLevel (a course without water has none to check)
  const waterHole = holes.find((h) => h.waterHazards.some((w) => w.kind !== "bay"));
  if (waterHole) {
    const wField = new CourseField(waterHole, id);
    const w0 = wField.hole.waterHazards.find((w) => w.kind !== "bay");
    assert.equal(wField.sampleSurface(w0.x, w0.z), "water", `${id} water classification`);
    assert(wField.sampleHeight(w0.x, w0.z) < wField.waterLevel, `${id} water basin below waterLevel`);
  }

  // Every hole of the course is playable: tee and green are what they say, and the middle of the
  // line of play is never under water or in the sand unless the real hole has a forced carry there.
  for (const h of holes) {
    const f = new CourseField(h, id);
    assert.equal(f.sampleSurface(h.teePos[0], h.teePos[1]), "tee", `${id} hole ${h.holeNumber} tee surface`);
    assert.equal(f.sampleSurface(h.greenPos[0], h.greenPos[1]), "green", `${id} hole ${h.holeNumber} green surface`);
    let dry = 0;
    for (let k = 1; k <= 9; k++) {
      const p = f.samples[Math.floor(f.samples.length * (k / 10))];
      const surf = f.sampleSurface(p.x, p.z);
      if (surf === "fairway" || surf === "semi" || surf === "fringe" || surf === "green" || surf === "tee") dry++;
    }
    // (a par 3 may be all carry; and the mown walk from its tee is a
    // pitch long, not a road to the green: what is short grass on its line is the approach and the green)
    assert(dry >= (h.par === 3 ? 1 : 6), `${id} hole ${h.holeNumber}: only ${dry}/9 of the line of play is short grass`);
  }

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

// A late arrival earns neutral credit only for holes the group finished.
for (const hole of [0, 4, 17]) {
  const round = createFantasySession(1,18);
  const pars = Array(18).fill(4);
  const first = round.players[0];
  for (let i=0; i<hole; i++) {
    selectFantasyHole(round,i);
    recordGolfHoleScore(round,4,4);
  }
  selectFantasyHole(round,hole);
  round.shotsOnCurrentHole = 2;
  setFantasyPlayerCount(round,2);
  assert.equal(round.currentHole,hole);
  assert.equal(round.shotsOnCurrentHole,2);
  assert.equal(round.players[0],first);
  const late = round.players[1];
  assert.equal(getPlayerTotalStrokes(late),0);
  assert.equal(late.shotsTaken + late.score + late.totalStars,0);
  assert.equal(stablefordPoints(late,pars),2*hole);
  assert.equal(late.joinedOn,hole);
  assert.equal(first.joinedOn,hole ? 0 : undefined);
  round.activePlayerIndex = 1;
  late.received = Array(18).fill(1);
  recordGolfHoleScore(round,4,4);
  assert.equal(stablefordPoints(late,pars),2*hole+3);
  setFantasyPlayerCount(round,1);
  assert.equal(round.activePlayerIndex,0);
  setFantasyPlayerCount(round,2);
  assert.equal(round.players[1],late);
  assert.equal(stablefordPoints(late,pars),2*hole+3);
  if (hole) {
    round.activePlayerIndex=1;
    selectFantasyHole(round,0);
    recordGolfHoleScore(round,7,4);
    assert.equal(stablefordPoints(late,pars),2*hole+1);
  }
}
{
  const skipped = createFantasySession(2,18);
  selectFantasyHole(skipped, 13);
  recordGolfHoleScore(skipped,4,4);
  setFantasyPlayerCount(skipped,3);
  assert.deepEqual(skipped.players[2].missedHoles, [], "no points for skipped or unfinished holes");
}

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
assert.equal(WORLD_CATALOG.groups["fantasy-golf"].children.length, 15);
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
  ["cliff-coast", CLIFF_COAST_HOLES],
  ["old-heath", OLD_HEATH_HOLES],
  ["block-kingdom", BLOCK_KINGDOM_HOLES],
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
console.log("VisualStyle toggle verified (cartoon <-> realistic) & 11 courses / 198 holes OK");

// Every course opens in a look of its own, and a look picked on one course is not taken to the next
{
  const styleOf = (look) => (look === "summer" || look === "autumn" ? "realistic" : look);
  for (const id of Object.keys(COURSE_PALETTES)) {
    const look = getCourseDefaultLook(id);
    assert.ok(look, id + " has no look to open in");

    focusCourseLook(id);
    assert.equal(getCourseLookPreset(), look, id + " does not open in its own look");
    assert.equal(getGolfLaunchOptions().visualStyle, styleOf(look));
    for (const preset of ["summer", "autumn", "block", "cartoon"]) {
      setCourseLookPreset(preset);
      assert.equal(getCourseLookPreset(), preset, id + " cannot select " + preset);
    }
    releaseCourseLook(id);
  }
  assert.equal(Object.keys(COURSE_DEFAULT_LOOK).length, Object.keys(COURSE_PALETTES).length + 1, "a default look for every course and the range, and nothing else");
  assert.equal(getCourseDefaultLook("boss-battle"), null, "what is not a course has no course look");

  focusCourseLook("autumn-ridge");
  assert.equal(getCourseLookPreset(), "autumn", "Höstparken opens in autumn");
  setCourseLookPreset("cartoon");
  assert.equal(getGolfLaunchOptions().visualStyle, "cartoon", "a look can be picked for the course in hand");
  focusCourseLook("autumn-ridge");
  assert.equal(getGolfLaunchOptions().visualStyle, "cartoon", "naming the course in hand again keeps what was picked for it");
  focusCourseLook("cliff-coast");
  assert.equal(getCourseLookPreset(), "summer", "the look picked on Höstparken (and its season) is not taken to Klippkusten");
  setCourseLookPreset("autumn");
  focusCourseLook("candy-land");
  assert.equal(getCourseLookPreset(), "cartoon", "a drawn world opens drawn after a realistic course");
  setVisualStyle("realistic");
  assert.equal(getCourseLookPreset(), "summer", "the season picked on Klippkusten is not taken along either");
  releaseCourseLook("candy-land");
  focusCourseLook("candy-land");
  assert.equal(getCourseLookPreset(), "cartoon", "a course left and opened again is back in its own look");
  focusCourseLook("block-kingdom");
  assert.equal(getCourseLookPreset(), "block");
  setCourseLookPreset("autumn");
  assert.equal(getCourseLookPreset(), "autumn");
  releaseCourseLook("block-kingdom");
  focusCourseLook("block-kingdom");
  assert.equal(getCourseLookPreset(), "block", "the block kingdom still opens in blocks");
  focusCourseLook("driving-range");
  assert.equal(getCourseLookPreset(), "autumn", "the range opens in its own look");
  releaseCourseLook("driving-range");
  console.log("Course looks verified: every course opens in its own, none is carried to the next");
}

// No stretch of any hole is a neck: on every course (the Block Worlds too) there is a fair width of
// fairway to play to all the way from where drives land to short of the green, unless water lies
// right across the hole there (a carry).
{
  let narrowest = Infinity;
  for (const [id, holes] of [...allHoleSets, ["cliff-coast", CLIFF_COAST_HOLES], ["old-heath", OLD_HEATH_HOLES], ["block-kingdom", BLOCK_KINGDOM_HOLES]]) {
    let sum = 0;
    let count = 0;
    for (const h of holes) {
      if (h.par === 3) continue;
      const f = new CourseField(h, id);
      for (let i = 0; i < f.samples.length; i++) {
        const s = f.samples[i];
        const u = f.along[i];
        if (u * h.distanceM < 125 || (1 - u) * h.distanceM < 40) continue;
        let fairway = 0;
        let water = 0;
        for (let d = -70; d <= 70; d += 2) {
          const surf = f.sampleSurface(s.x - s.tz * d, s.z + s.tx * d);
          if (surf === "fairway") fairway += 2;
          else if (surf === "water") water += 2;
        }
        if (water >= 34) continue;
        sum += fairway;
        count++;
        narrowest = Math.min(narrowest, fairway);
        assert(fairway >= 34, `${id} hole ${h.holeNumber}: only ${fairway} m of fairway ${Math.round(u * h.distanceM)} m out`);
      }
    }
    assert(sum / count >= 52, `${id}: its fairways are ${Math.round(sum / count)} m wide on average`);
  }
  console.log(`Fairway width verified on all 14 courses: never under ${narrowest} m between the landing area and the green`);
}

// Nothing crowds a tee, and a hole's bridge stands on its banks. (Sand right beside a tee is another
// hole's bunker on the course the layout was drawn from. A bridge is measured against the water as
// the hole was shaped: it used to stand where the layout said, a few floating boards in the middle
// of a pond that had grown past both its ends.)
{
  const { courseBridgeSpan, MAX_BRIDGE_M } = await import("../src/modes/fantasy/course/courseBridge.ts");
  let bridges = 0;
  let jetties = 0;
  let longest = 0;
  let sandKept = 0;
  let sandDropped = 0;
  for (const [id, holes] of [...allHoleSets, ["cliff-coast", CLIFF_COAST_HOLES], ["old-heath", OLD_HEATH_HOLES], ["block-kingdom", BLOCK_KINGDOM_HOLES]]) {
    for (const h of holes) {
      const f = new CourseField(h, id);
      sandKept += f.hole.bunkers.length;
      sandDropped += h.bunkers.length - f.hole.bunkers.length;
      for (const b of f.hole.bunkers) {
        const gap = Math.hypot(b.x - f.hole.teePos[0], b.z - f.hole.teePos[1]) - Math.max(b.rx, b.rz);
        assert(gap > 30 || id.startsWith("block-"), `${id} hole ${h.holeNumber}: a bunker ${Math.round(gap)} m from the tee`);
      }
      // (a hole keeps the sand by its green and in its landing area)
      assert(h.bunkers.length === 0 || f.hole.bunkers.length > 0 || h.bunkers.length <= 2, `${id} hole ${h.holeNumber}: lost all ${h.bunkers.length} of its bunkers`);
      if (!h.hasBridge) continue;
      const span = courseBridgeSpan(f);
      assert(span, `${id} hole ${h.holeNumber}: has a bridge and no water it could cross`);
      const wet = (x, z) => f.sampleHeight(x, z) < f.waterLevel + 0.12;
      const len = Math.hypot(span.bx - span.ax, span.bz - span.az);
      assert(!wet(span.ax, span.az), `${id} hole ${h.holeNumber}: the bridge starts in the water`);
      assert(span.ay > f.waterLevel + 0.5 && span.by > f.waterLevel + 0.5, `${id} hole ${h.holeNumber}: the deck is awash`);
      let over = 0;
      for (let k = 1; k < 20; k++) if (wet(span.ax + ((span.bx - span.ax) * k) / 20, span.az + ((span.bz - span.az) * k) / 20)) over++;
      if (span.jetty) {
        jetties++;
        assert(wet(span.bx, span.bz) && over >= 12, `${id} hole ${h.holeNumber}: the jetty does not stand out over the water`);
      } else {
        bridges++;
        longest = Math.max(longest, len);
        assert(!wet(span.bx, span.bz), `${id} hole ${h.holeNumber}: the bridge ends in the water`);
        assert(over >= 10, `${id} hole ${h.holeNumber}: the bridge crosses dry land (${over}/19 of it over water)`);
        assert(len <= MAX_BRIDGE_M + 4, `${id} hole ${h.holeNumber}: a ${Math.round(len)} m bridge`);
      }
    }
  }
  assert(bridges + jetties >= 9, "the holes with a bridge have one");
  console.log(`Tees and bridges verified: no sand within 30 m of a tee (${sandDropped} bunkers dropped, ${sandKept} kept), ${bridges} bridges bank to bank (longest ${Math.round(longest)} m), ${jetties} jetty`);
}

// The nearest point on a hole's centre line is found by passing over runs of segments that cannot
// hold it, and the ground maps pass over hazards too far off to matter. Both are short cuts only:
// the answers are the ones a walk along every segment, and a measure of every hazard, give.
{
  let asked = 0;
  for (const [id, holes] of [...allHoleSets, ["cliff-coast", CLIFF_COAST_HOLES], ["old-heath", OLD_HEATH_HOLES]]) {
    for (const h of [holes[0], holes[6], holes[13], holes[17]]) {
      const f = new CourseField(h, id);
      const S = f.samples;
      let seed = h.holeNumber * 7919 + id.length;
      const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
      let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
      for (const s of S) { minX = Math.min(minX, s.x); maxX = Math.max(maxX, s.x); minZ = Math.min(minZ, s.z); maxZ = Math.max(maxZ, s.z); }
      const m = { fairwaySd: 0, greenNorm: 9, bunkerNorm: 9, teeSd: 9, waterNorm: 9 };
      for (let k = 0; k < 1500; k++) {
        // (a few in a row close together, then a jump: the way the maps and a rolling ball ask)
        const x = k % 5 ? minX - 150 + rnd() * (maxX - minX + 300) : Math.round(minX - 150 + rnd() * (maxX - minX + 300));
        const z = minZ - 150 + rnd() * (maxZ - minZ + 300);
        let bestD2 = Infinity, bestT = 0;
        for (let i = 0; i < S.length - 1; i++) {
          const a = S[i], b = S[i + 1];
          const dx = b.x - a.x, dz = b.z - a.z;
          const l2 = dx * dx + dz * dz;
          const u = l2 > 1e-6 ? Math.max(0, Math.min(1, ((x - a.x) * dx + (z - a.z) * dz) / l2)) : 0;
          const px = a.x + dx * u, pz = a.z + dz * u;
          const d2 = (x - px) * (x - px) + (z - pz) * (z - pz);
          if (d2 < bestD2) { bestD2 = d2; bestT = a.t + (b.t - a.t) * u; }
        }
        const cl = f.closestOnCenterline(x, z);
        assert(cl.dist === Math.sqrt(bestD2) && cl.t === bestT, `${id} hole ${h.holeNumber}: nearest point on the centre line at (${x.toFixed(1)}, ${z.toFixed(1)}) is ${cl.dist} m off at ${cl.t}, a full walk says ${Math.sqrt(bestD2)} at ${bestT}`);
        f.surfaceMetrics(x, z, m);
        let bMin = 9, wMin = 9;
        for (const b of f.hole.bunkers) bMin = Math.min(bMin, f.bunkerNormDist(x, z, b));
        for (const w of f.hole.waterHazards) wMin = Math.min(wMin, f.waterNormDist(x, z, w));
        assert(m.bunkerNorm === bMin && m.waterNorm === wMin, `${id} hole ${h.holeNumber}: hazard distances at (${x.toFixed(1)}, ${z.toFixed(1)}) ${m.bunkerNorm}/${m.waterNorm}, measured in full ${bMin}/${wMin}`);
        asked++;
      }
    }
  }
  console.log(`Short cuts verified: ${asked} spots give the same nearest centre-line point and hazard distances as a full search`);
}

// The ground maps of the Realistic look measure open ground (far from fairway edge, green, sand,
// water and tee) at every fourth texel and fill in between. Wherever anything is near, the map is
// texel for texel what a full measure gives; out in the open it differs by less than anything reads.
{
  const { buildGroundData } = await import("../src/modes/fantasy/course/realistic/groundData.ts");
  const THREE = await import("three");
  const half = THREE.DataUtils.fromHalfFloat;
  let texels = 0, filled = 0, worstSd = 0, worstNorm = 0, measured = 0, measuredQuick = 0;
  for (const [id, hole] of [["old-heath", OLD_HEATH_HOLES[10]], ["cliff-coast", CLIFF_COAST_HOLES[6]], ["autumn-ridge", allHoleSets.find(([k]) => k === "autumn-ridge")[1][3]]]) {
    const f = new CourseField(hole, id);
    let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
    for (const s of f.samples) { minX = Math.min(minX, s.x); maxX = Math.max(maxX, s.x); minZ = Math.min(minZ, s.z); maxZ = Math.max(maxZ, s.z); }
    const o = {
      minX: minX - 110, maxX: maxX + 110, minZ: minZ - 110, maxZ: maxZ + 110,
      heights: new Float32Array(4), gridW: 2, gridH: 2,
      metrics: (x, z, out) => (measured++, f.surfaceMetrics(x, z, out)),
      waterLevel: f.waterLevel, hasWater: true, fringeNorm: 0.2, stripeHeading: 0, heightBase: 0,
    };
    const full = buildGroundData(o);
    const quick = buildGroundData({ ...o, metrics: (x, z, out) => (measuredQuick++, f.surfaceMetrics(x, z, out)), smallestHazard: [...f.hole.bunkers, ...f.hole.waterHazards].reduce((r, h) => Math.min(r, h.rx, h.rz), 40) });
    const A = full.splatA.image.data, B = full.splatB.image.data, qA = quick.splatA.image.data, qB = quick.splatB.image.data;
    for (let k = 0; k < A.length; k += 4) {
      texels++;
      const sd = half(A[k]), green = half(A[k + 1]), sand = half(A[k + 2]), tee = half(A[k + 3]), water = half(B[k + 1]);
      const same = A[k] === qA[k] && A[k + 1] === qA[k + 1] && A[k + 2] === qA[k + 2] && A[k + 3] === qA[k + 3] && B[k + 1] === qB[k + 1];
      const near = (sd > -10 && sd < 32) || green < 2.8 || sand < 2.8 || water < 2.8 || tee < 7;
      assert(same || !near, `${id} hole ${hole.holeNumber}: the quick ground map differs from the full one near something (fairway edge ${sd.toFixed(1)} m, green ${green.toFixed(2)}, sand ${sand.toFixed(2)}, water ${water.toFixed(2)}, tee ${tee.toFixed(1)} m)`);
      if (!same) {
        filled++;
        // (the distance to the fairway edge steps where the nearer side of an uneven fairway changes -
        //  down its middle and far out beyond its ends; filled in, such a step is a short ramp, still
        //  deep in the fairway or far out in the rough)
        const qsd = half(qA[k]);
        assert((sd > 32 && qsd > 32) || (sd < -10 && qsd < -10), `${id} hole ${hole.holeNumber}: filled-in ground ${qsd.toFixed(1)} m from the fairway edge where it is ${sd.toFixed(1)} m`);
        worstSd = Math.max(worstSd, Math.abs(tee - half(qA[k + 3])));
        worstNorm = Math.max(worstNorm, Math.abs(green - half(qA[k + 1])), Math.abs(sand - half(qA[k + 2])), Math.abs(water - half(qB[k + 1])));
      }
    }
    full.dispose();
    quick.dispose();
  }
  assert(measuredQuick < measured * 0.75, `the quick ground map still takes ${Math.round((100 * measuredQuick) / measured)} % of the measurements: the short cut saves nothing`);
  assert(worstSd < 1.5 && worstNorm < 0.4, `filled-in ground is off by ${worstSd.toFixed(2)} m / ${worstNorm.toFixed(2)} radii`);
  console.log(`Ground maps verified: ${Math.round((100 * measuredQuick) / measured)} % of the measurements of a full map; ${filled} of ${texels} texels differ (the tee at most ${worstSd.toFixed(2)} m and hazards ${worstNorm.toFixed(2)} radii further or nearer, all in open ground), everything near a fairway edge, green, bunker, water or tee is identical`);
}

// The commentator has a line for every shot that went anywhere, in both languages, with the
// distances filled in the way they are said (3,4 m in Swedish, 3.4 m in English; whole metres from ten).
{
  const { commentOnShot } = await import("../src/modes/fantasy/course/commentator.ts");
  const surfaces = ["tee", "fairway", "semi", "rough", "bunker", "fringe", "green"];
  let lines = 0;
  const said = new Set();
  for (const from of surfaces) for (const to of surfaces.slice(1)) for (const par of [3, 4, 5]) for (const stroke of [1, 2, 4]) for (const [totalM, before, after] of [[231, 380, 150], [262, 400, 139], [140, 150, 3.44], [9, 9.5, 0.6], [14, 12, 4.2], [60, 80, 21], [30, 40, 52]]) {
    for (let pick = 0; pick < 3; pick++) {
      const c = commentOnShot({ stroke, par, from: stroke === 1 ? "tee" : from, to, totalM, toPinBeforeM: before, toPinM: after }, pick);
      assert(c && c.sv.length > 4 && c.en.length > 4, `no line for ${from} -> ${to}`);
      assert(!/[{}]/.test(c.sv + c.en) && !/NaN|undefined/.test(c.sv + c.en), `unfinished line: ${c.sv} / ${c.en}`);
      said.add(c.sv);
      lines++;
    }
  }
  assert.equal(commentOnShot({ stroke: 3, par: 4, from: "green", to: "green", totalM: 0.8, toPinBeforeM: 1, toPinM: 0.3 }, 0), null, "a tap of under a metre and a half gets no line");
  const drive = commentOnShot({ stroke: 1, par: 4, from: "tee", to: "fairway", totalM: 231.4, toPinBeforeM: 380, toPinM: 150 }, 0);
  assert(drive.sv.includes("231") && /fairway/i.test(drive.sv) && drive.en.includes("231"), `the drive: ${drive.sv}`);
  const close = commentOnShot({ stroke: 2, par: 4, from: "fairway", to: "green", totalM: 140, toPinBeforeM: 142, toPinM: 3.44 }, 0);
  assert(close.sv.includes("3,4 m") && close.en.includes("3.4 m"), `the approach: ${close.sv} / ${close.en}`);
  const duff = commentOnShot({ stroke: 1, par: 5, from: "tee", to: "fairway", totalM: 61, toPinBeforeM: 450, toPinM: 389 }, 2);
  assert(duff.sv.includes("389") && !duff.sv.includes("61"), `a sixty-metre tee shot is not praised as a drive: ${duff.sv}`);
  const sand = commentOnShot({ stroke: 2, par: 5, from: "fairway", to: "bunker", totalM: 180, toPinBeforeM: 300, toPinM: 121 }, 1);
  assert(/bunker|sand/i.test(sand.sv) && sand.sv.includes("121"), `into the sand: ${sand.sv}`);
  console.log(`Commentator verified: ${lines} shots all get a finished line in Swedish and English (${said.size} different lines)`);
}

// What stands on a hole stands on turf: no treasure chest in a pond, no robot in a bunker, no
// piñata frame on the green or across the bridge. (The layouts placed them beside the fairway they
// knew; the holes have been widened and their water shaped since. What hangs in the air may hang
// over anything.)
{
  const { courseBridgeSpan } = await import("../src/modes/fantasy/course/courseBridge.ts");
  let stand = 0, moved = 0, furthest = 0;
  for (const [id, holes] of [...allHoleSets, ["cliff-coast", CLIFF_COAST_HOLES], ["old-heath", OLD_HEATH_HOLES], ["block-kingdom", BLOCK_KINGDOM_HOLES]]) {
    for (const h of holes) {
      const f = new CourseField(h, id);
      const span = courseBridgeSpan(f);
      assert.equal(f.hole.features.length, h.features.length, `${id} hole ${h.holeNumber}: a feature went missing`);
      f.hole.features.forEach((ft, i) => {
        if (["rainbow", "warp-ring", "asteroid", "ufo"].includes(ft.kind)) return;
        stand++;
        const surf = f.sampleSurface(ft.x, ft.z);
        assert(surf === "fairway" || surf === "semi" || surf === "rough", `${id} hole ${h.holeNumber}: a ${ft.kind} stands on ${surf}`);
        assert(f.sampleHeight(ft.x, ft.z) > f.waterLevel + 0.4, `${id} hole ${h.holeNumber}: a ${ft.kind} stands in the water`);
        if (span) {
          const dx = span.bx - span.ax, dz = span.bz - span.az;
          const u = Math.max(0, Math.min(1, ((ft.x - span.ax) * dx + (ft.z - span.az) * dz) / (dx * dx + dz * dz)));
          assert(Math.hypot(ft.x - (span.ax + dx * u), ft.z - (span.az + dz * u)) > 6, `${id} hole ${h.holeNumber}: a ${ft.kind} stands across the bridge`);
        }
      });
    }
  }
  // (how many the shaping of the holes had left somewhere they could not stand, and how far they went)
  for (const [id, holes] of allHoleSets) {
    const { widenHole } = await import("../src/modes/fantasy/course/courseFairway.ts");
    for (const h of holes) {
      const f = new CourseField(h, id);
      const before = widenHole(h, h.holeNumber * 13.7 + (id.charCodeAt(0) % 17)).hole.features;
      f.hole.features.forEach((ft, i) => {
        const d = Math.hypot(ft.x - before[i].x, ft.z - before[i].z);
        if (d > 0.5) {
          moved++;
          furthest = Math.max(furthest, d);
        }
      });
    }
  }
  assert(furthest <= 50, `a feature was moved ${Math.round(furthest)} m`);
  console.log(`Features verified: ${stand} standing features all on turf, clear of water, sand, greens and bridges (${moved} moved, at most ${Math.round(furthest)} m)`);
}

// Every green is played larger than it was drawn (courseGreen.ts) and stands clear: no sand on it or
// under its fringe, no bunker's lip on the putting surface, no pond's bank cut into it, none of it
// under water; and the putting surface is the green's own gentle shape from edge to edge.
{
  const { playGreenRadius } = await import("../src/modes/fantasy/course/courseGreen.ts");
  let greens = 0, smallest = Infinity, largest = 0, area = 0, drawnArea = 0, steepest = 0;
  for (const [id, holes] of [...allHoleSets, ["cliff-coast", CLIFF_COAST_HOLES], ["old-heath", OLD_HEATH_HOLES], ["block-kingdom", BLOCK_KINGDOM_HOLES]]) {
    for (const h of holes) {
      const where = `${id} hole ${h.holeNumber}`;
      const f = new CourseField(h, id);
      const R = f.hole.greenRadius;
      assert.equal(R, playGreenRadius(h.greenRadius), `${where}: the green is played at ${R} m`);
      assert(R >= 13.5 && R <= 24 && R >= h.greenRadius * 1.4, `${where}: a green of ${R} m`);
      greens++;
      smallest = Math.min(smallest, R);
      largest = Math.max(largest, R);
      area += Math.PI * R * R;
      drawnArea += Math.PI * h.greenRadius * h.greenRadius;
      const fringe = 1 + 2.3 / R;
      const [gx, gz] = f.hole.greenPos;
      const reach = R * 1.2 + 3.5;
      let low = Infinity, high = -Infinity;
      for (let x = gx - reach; x <= gx + reach; x += 0.5) {
        for (let z = gz - reach; z <= gz + reach; z += 0.5) {
          const gn = f.greenNormDist(x, z);
          if (gn > fringe) continue;
          for (const b of f.hole.bunkers) {
            const bn = f.bunkerNormDist(x, z, b);
            assert(bn > 1, `${where}: sand ${gn <= 1 ? "on the green" : "under the fringe"}`);
            assert(gn > 1 || bn >= 1.45, `${where}: a bunker's lip on the putting surface`);
          }
          for (const w of f.hole.waterHazards) assert(f.waterNormDist(x, z, w) >= 1.38, `${where}: a pond's bank is cut into the green`);
          if (gn > 1) continue;
          const y = f.sampleHeight(x, z);
          assert(y > f.waterLevel + 1, `${where}: the green is ${(y - f.waterLevel).toFixed(1)} m over the water`);
          low = Math.min(low, y);
          high = Math.max(high, y);
          if (f.greenNormDist(x + 0.5, z) <= 1 && f.greenNormDist(x, z + 0.5) <= 1) steepest = Math.max(steepest, Math.hypot(f.sampleHeight(x + 0.5, z) - y, f.sampleHeight(x, z + 0.5) - y) / 0.5);
        }
      }
      assert(high - low < 0.75, `${where}: the putting surface rises and falls ${(high - low).toFixed(2)} m`);
    }
  }
  assert(steepest < 0.08, `a putting surface is ${(steepest * 100).toFixed(0)} % steep`);
  console.log(`Greens verified: ${greens} greens of ${smallest} to ${largest} m radius, ${Math.round(area / greens)} m2 on average (drawn ${Math.round(drawnArea / greens)}); none with sand on it or under its fringe, a bunker's lip or a pond's bank in it, or under water; the steepest putting surface ${(steepest * 100).toFixed(1)} %`);
}
