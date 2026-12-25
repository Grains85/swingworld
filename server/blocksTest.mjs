import assert from "node:assert/strict";
import { registerHooks } from "node:module";

registerHooks({
  resolve(id, context, next) {
    return next(id.startsWith(".") && !/\.\w+$/.test(id) ? id + ".ts" : id, context);
  },
});

const { BlocksMode } = await import("../src/modes/arena/BlocksMode.ts");
const { Block, WORLD_THEMES } = await import("../src/modes/arena/blocks/worlds.ts");

const noop = () => {};
const audio = {
  hit: noop,
  whoosh: noop,
  explode: noop,
  cheer: noop,
  collapse: noop,
  blockHit: noop,
  sparkle: noop,
  gate: noop,
};

let lastChoice = null;
let lastHint = "";
let lastStats = null;
const ctx = {
  assets: {},
  audio,
  renderer: {},
  overlay: {},
  setHint: (t) => { lastHint = t; },
  setChoice: (c) => { lastChoice = c; },
  showResults: noop,
  showStats: (s) => { lastStats = s; },
  switchMode: noop,
  enterWorld: noop,
  onPonyReward: noop,
  onPonySelect: noop,
  onTrainResults: noop,
};

function stepUntil(mode, predicate, maxFrames = 900) {
  for (let i = 0; i < maxFrames; i++) {
    if (predicate()) return true;
    mode.update(1 / 60);
  }
  return predicate();
}

const mode = new BlocksMode(audio, ctx);
mode.start();

// 0. Default playMode is Open World ("open")
assert.equal(mode.id, "blocks");
assert.equal(mode.playMode, "open", "Blockkaos default playMode must be open");
assert.equal(mode.phase, "ready");
assert.equal(mode.world.totalWorldSizeM, 1440);

// 1. Expanded Range mode (180m wide x 300m deep, 276m ahead of tee)
mode.setPlayMode("range");
assert.equal(mode.playMode, "range");
assert.equal(mode.phase, "ready");
const rangeWidthM = mode.world.maxX - mode.world.minX;
const rangeDepthM = mode.world.maxZ - mode.world.minZ;
const rangeAheadM = mode.world.spawnZ - mode.world.minZ;
assert(rangeWidthM >= 175, "Expanded Range width should be >= 175m (got " + rangeWidthM + "m)");
assert(rangeDepthM >= 295, "Expanded Range depth should be >= 295m (got " + rangeDepthM + "m)");
assert(rangeAheadM >= 270, "Expanded Range ahead of tee should be >= 270m (got " + rangeAheadM + "m)");
const rangeDistances = mode.world.landmarks.map((lm) => Math.hypot(lm.x - mode.world.spawnX, lm.z - mode.world.spawnZ));
assert(rangeDistances.some((d) => d >= 30 && d <= 80), "Range must have short-range landmarks (30-80m)");
assert(rangeDistances.some((d) => d >= 90 && d <= 150), "Range must have mid-range landmarks (90-150m)");
assert(rangeDistances.some((d) => d >= 180 && d <= 250), "Range must have long-range landmarks (180-250m)");
assert(mode.blocks.length > 1000, "Range world should have solid blocks");

mode.aimAtWorldPoint(-8, -68);
mode.onShot({ speed: 0.62, direction: 0, loft: 0.14 });
assert.equal(mode.phase, "flight");
assert(stepUntil(mode, () => mode.phase === "ready" || mode.phase === "milestone"), "Range shot 1 should settle");
const d1 = mode.destroyedCount;
assert(d1 > 0, "Range shot 1 should destroy blocks");
assert(d1 < mode.blocks.length * 0.25, "Tighter blast should not wipe >25% of world");

if (mode.phase === "ready") {
  mode.aimAtWorldPoint(28, -56);
  mode.onShot({ speed: 0.58, direction: 0, loft: 0.14 });
  assert(stepUntil(mode, () => mode.phase === "ready" || mode.phase === "milestone"), "Range shot 2 should settle");
  assert(mode.destroyedCount >= d1, "Damage should persist across shots");
}

mode.rebuild();
assert.equal(mode.destroyedCount, 0, "Rebuild resets destroyedCount");
assert(mode.blocks.every((b) => b.state === "intact"), "Rebuild resets all blocks to intact");

// 2. Huge Streamed Open-World (1,440m x 1,440m)
mode.setWorld("gron-borg");
mode.setPlayMode("open");
assert.equal(mode.playMode, "open");
assert.equal(mode.phase, "ready");
assert.equal(mode.world.totalWorldSizeM, 1440, "Open world should be 1,440m x 1,440m (~64x area)");
assert.equal(mode.world.loadedChunkCount, 49, "7x7 active chunks should be loaded around spawn");

// 3. Crater persistence across chunk unload (>500m away) and reload!
const blastHits = [];
const blastPoint = { x: 0, y: mode.world.groundHeight(0, -44), z: -44 };
const blastRes = mode.world.blast(blastPoint.x, blastPoint.y, blastPoint.z, 4.5, 6.0, blastHits);
assert(blastRes.solids > 10, "Should blast solid voxels at (0, -44)");
const sampleHit = blastHits.find((h) => h.id !== Block.WATER && h.id !== Block.LAVA);
assert(sampleHit, "Should have a blasted solid sample voxel");
assert.equal(mode.world.get(sampleHit.ix, sampleHit.iy, sampleHit.iz), Block.AIR, "Blasted voxel is AIR");
const diffsBefore = mode.world.destroyedDiffCount;
assert(diffsBefore >= blastRes.solids, "Destroyed diffs recorded");

// Stream 560m away so chunk (0, -1) unloads completely
mode.world.streamAround(0, -560, 64);
assert(mode.world.loadedChunkCount <= 49, "Far chunks should unload to keep memory & FPS steady");
const farLandmarks = mode.world.landmarks.length;
assert(farLandmarks > 5, "Far 560m region should stream rich deterministic landmarks (" + farLandmarks + ")");

// Stream back to (0, 0) and confirm the crater at (0, -44) persisted!
mode.world.streamAround(0, 0, 64);
assert.equal(
  mode.world.get(sampleHit.ix, sampleHit.iy, sampleHit.iz),
  Block.AIR,
  "Crater must persist after chunk unload and reload!",
);

// 4. GSPro-style click-to-aim & Shift+Click debug shot
mode.rebuild();
const shiftHandled = mode.onCanvasPointer({ shiftKey: true, clientX: 640, clientY: 360 });
assert.equal(shiftHandled, false, "Shift+Click must return false to allow debug shot");

// Aim due East (+X) at (70, 0) without firing a shot
const aimRes = mode.aimAtWorldPoint(70, 0);
assert.equal(mode.phase, "ready", "Aiming must NOT fire a shot");
assert(Math.abs(aimRes.yaw - Math.PI / 2) < 0.05, "Aim yaw should point East (~PI/2), got " + aimRes.yaw);
assert(Math.abs(aimRes.distanceM - 70) < 1, "Aim distance should be ~70m");
assert(mode.aimTargetPos !== null, "Aim target marker should be active");

// Fire a straight real golf shot (direction: 0) -> must travel East (+X) along aimYaw!
const beforeX = mode.liePos.x;
mode.onShot({ speed: 0.55, direction: 0, loft: 0.16 });
assert(stepUntil(mode, () => mode.phase === "ready" || mode.phase === "milestone"), "Aimed East shot should settle");
assert(mode.liePos.x - beforeX > 25, "Straight shot should fly East along aimYaw (dx=" + (mode.liePos.x - beforeX).toFixed(1) + "m)");

// 5. Verify ball ALWAYS rests cleanly ON TOP of ground/crater surface (never underground)
const BALL_RADIUS = 0.16;
mode.setPlayMode("range");
for (const shot of [
  { speed: 0.45, direction: 0, loft: 0.18 },
  { speed: 0.65, direction: 0.12, loft: 0.24 },
  { speed: 0.85, direction: -0.1, loft: 0.12 },
]) {
  mode.onShot(shot);
  assert(stepUntil(mode, () => mode.phase === "settle"), "Range shot should enter settle phase");
  const settlePos = mode.getBallPosition();
  const settleSurfaceY = Math.max(0, mode.world.groundHeight(settlePos.x, settlePos.z));
  assert(
    settlePos.y >= settleSurfaceY + BALL_RADIUS - 1e-4,
    "Range settle ball must rest on ground (y=" + settlePos.y.toFixed(3) + ", min=" + (settleSurfaceY + BALL_RADIUS).toFixed(3) + ")",
  );
  assert(stepUntil(mode, () => mode.phase === "ready" || mode.phase === "milestone"), "Range shot should finish settle");
  const readyPos = mode.getBallPosition();
  const readySurfaceY = Math.max(0, mode.world.groundHeight(readyPos.x, readyPos.z));
  assert(
    readyPos.y >= readySurfaceY + BALL_RADIUS - 1e-4,
    "Range post-settle ball must rest on ground (y=" + readyPos.y.toFixed(3) + ", min=" + (readySurfaceY + BALL_RADIUS).toFixed(3) + ")",
  );
  if (mode.phase === "milestone") mode.rebuild();
}

mode.setPlayMode("open");
for (const shot of [
  { speed: 0.55, direction: 0.05, loft: 0.2 },
  { speed: 0.78, direction: -0.15, loft: 0.14 },
]) {
  mode.onShot(shot);
  assert(stepUntil(mode, () => mode.phase === "settle"), "Open-world shot should enter settle phase");
  const settlePos = mode.getBallPosition();
  const settleSurfaceY = Math.max(0, mode.world.groundHeight(settlePos.x, settlePos.z));
  assert(
    settlePos.y >= settleSurfaceY + BALL_RADIUS - 1e-4,
    "Open-world settle ball must rest on ground (y=" + settlePos.y.toFixed(3) + ", min=" + (settleSurfaceY + BALL_RADIUS).toFixed(3) + ")",
  );
  assert(stepUntil(mode, () => mode.phase === "ready" || mode.phase === "milestone"), "Open-world shot should finish settle");
  const nextPos = mode.getBallPosition();
  const nextSurfaceY = Math.max(0, mode.world.groundHeight(nextPos.x, nextPos.z));
  assert(
    nextPos.y >= nextSurfaceY + BALL_RADIUS - 1e-4,
    "Open-world next-tee ball must rest on ground (y=" + nextPos.y.toFixed(3) + ", min=" + (nextSurfaceY + BALL_RADIUS).toFixed(3) + ")",
  );
}

// 6. Realistic golf-ball physics: NO ground plowing, tight horizontal penetration, slow bounce, and massive TNT chain reaction
mode.setWorld("gron-borg");
mode.setPlayMode("range");
mode.rebuild();

// 6a. Low shot over open grass (clear corridor between tee and archway) must NOT plow the ground floor
{
  const tee = mode.liePos;
  const gBefore = mode.world.groundHeight(tee.x, tee.z - 8);
  mode.onShot({ speed: 0.22, direction: 0, loft: 0.05 });
  assert(stepUntil(mode, () => mode.phase === "ready" || mode.phase === "milestone"), "Low grass roll should settle");
  const m = mode.getLastShotMetrics();
  assert.equal(m.solids, 0, "Rolling/bouncing on open terrain must NOT plow ground blocks (got " + m.solids + ")");
  assert.equal(mode.world.groundHeight(tee.x, tee.z - 8), gBefore, "Ground height must remain intact after ball rolls over it");
}

// 6b. Fast shot into a solid cobble wall punches a tight horizontal hole (NOT a giant missile tunnel)
mode.rebuild();
let normalWallSolids = 0;
{
  const tee = mode.liePos;
  const g = Math.round(mode.world.groundHeight(tee.x, tee.z - 10) / mode.world.voxelSize);
  for (let x = -4; x <= 4; x++) {
    for (let y = 0; y < 5; y++) {
      const v = mode.world.worldToVoxel(tee.x + x, (g + y) * mode.world.voxelSize + 0.1, tee.z - 10);
      mode.world.voxels[mode.world.index(v.ix, v.iy, v.iz)] = Block.COBBLE;
    }
  }
  mode.onShot({ speed: 0.55, direction: 0, loft: 0.10 });
  assert(stepUntil(mode, () => mode.phase === "ready" || mode.phase === "milestone"), "Fast wall shot should settle");
  const m = mode.getLastShotMetrics();
  normalWallSolids = m.solids;
  assert(m.solids >= 1 && m.solids <= 20, "Fast shot should punch a tight horizontal hole (got " + m.solids + " solids)");
  const restPos = mode.getBallPosition();
  const restG = Math.max(0, mode.world.groundHeight(restPos.x, restPos.z));
  assert(restPos.y >= restG + BALL_RADIUS - 1e-4, "Ball must rest cleanly ON TOP of ground after wall penetration");
}

// 6c. Slow shot into a cobble wall bounces cleanly without breaking stone
mode.rebuild();
{
  const tee = mode.liePos;
  const g = Math.round(mode.world.groundHeight(tee.x, tee.z - 8) / mode.world.voxelSize);
  for (let x = -4; x <= 4; x++) {
    for (let y = 0; y < 5; y++) {
      const v = mode.world.worldToVoxel(tee.x + x, (g + y) * mode.world.voxelSize + 0.1, tee.z - 8);
      mode.world.voxels[mode.world.index(v.ix, v.iy, v.iz)] = Block.COBBLE;
    }
  }
  mode.onShot({ speed: 0.12, direction: 0, loft: 0.04 });
  assert(stepUntil(mode, () => mode.phase === "ready" || mode.phase === "milestone"), "Slow wall shot should settle");
  const m = mode.getLastShotMetrics();
  assert.equal(m.solids, 0, "Slow roll into stone wall must bounce instead of breaking stone (got " + m.solids + ")");
  assert(m.bounces >= 1, "Slow roll into stone wall must register a bounce (got " + m.bounces + ")");
}

// 6d. Hitting a TNT block triggers a MASSIVE explosion and chain-reacts nearby TNT
mode.rebuild();
let tntWallSolids = 0;
let tntChained = 0;
{
  const tee = mode.liePos;
  const g = Math.round(mode.world.groundHeight(tee.x, tee.z - 10) / mode.world.voxelSize);
  for (let x = -5; x <= 5; x++) {
    for (let y = 0; y < 6; y++) {
      for (let zOff = 0; zOff < 2; zOff++) {
        const v = mode.world.worldToVoxel(tee.x + x, (g + y) * mode.world.voxelSize + 0.1, tee.z - 10 - zOff);
        mode.world.voxels[mode.world.index(v.ix, v.iy, v.iz)] = Block.COBBLE;
      }
    }
  }
  const vTnt1 = mode.world.worldToVoxel(tee.x, g * mode.world.voxelSize + 0.1, tee.z - 10);
  const vTnt2 = mode.world.worldToVoxel(tee.x + 3, g * mode.world.voxelSize + 0.1, tee.z - 10);
  mode.world.voxels[mode.world.index(vTnt1.ix, vTnt1.iy, vTnt1.iz)] = Block.TNT;
  mode.world.voxels[mode.world.index(vTnt2.ix, vTnt2.iy, vTnt2.iz)] = Block.TNT;

  mode.onShot({ speed: 0.50, direction: 0, loft: 0.08 });
  assert(stepUntil(mode, () => mode.phase === "ready" || mode.phase === "milestone"), "TNT shot should settle");
  const m = mode.getLastShotMetrics();
  tntWallSolids = m.solids;
  tntChained = m.tnt;
  assert(m.tnt >= 2, "TNT blast must chain-react nearby TNT (got " + m.tnt + ")");
  assert(
    m.solids >= Math.max(80, normalWallSolids * 5),
    "TNT explosion must destroy dramatically more blocks than a normal pass-through (tnt=" + m.solids + ", normal=" + normalWallSolids + ")",
  );
}

// Cycle through all 4 worlds in Range mode
for (const theme of WORLD_THEMES) {
  mode.setWorld(theme.id);
  assert.equal(mode.playMode, "range");
  assert.equal(mode.phase, "ready");
  assert(mode.world.landmarks.length >= 8, "Each Range theme should have >= 8 landmarks (" + theme.id + ")");
}

mode.setPlayMode("open");

// Cycle through all 4 worlds in Open-World mode
for (const theme of WORLD_THEMES) {
  mode.setWorld(theme.id);
  assert.equal(mode.playMode, "open");
  assert.equal(mode.phase, "ready");
  assert.equal(mode.world.loadedChunkCount, 49);
}

mode.dispose();

console.log(JSON.stringify({
  ok: true,
  worldSizeM: 1440,
  rangeWidthM,
  rangeDepthM,
  rangeAheadM,
  rangeLandmarkCount: mode.world.landmarks.length,
  activeChunks: 49,
  farRegionLandmarksAt560m: farLandmarks,
  craterPersistedAfter560mRoundTrip: true,
  eastAimedShotDxM: Number((mode.liePos.x - beforeX).toFixed(1)),
  rangeShot1Destroyed: d1,
  normalWallSolids,
  tntWallSolids,
  tntChained,
  worlds: WORLD_THEMES.map((w) => w.name),
  lastHint,
  lastStats: lastStats?.shotLabel,
  hasChoiceApi: lastChoice === null || typeof lastChoice === "object",
}, null, 2));

