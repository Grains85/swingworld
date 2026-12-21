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

// 1. Range mode: starts ready, destroys blocks with tighter crater, persists & rebuilds
assert.equal(mode.id, "blocks");
assert.equal(mode.playMode, "range");
assert.equal(mode.phase, "ready");
assert(mode.blocks.length > 1000, "Range world should have solid blocks");

mode.onShot({ speed: 0.65, direction: 0.04, loft: 0.14 });
assert.equal(mode.phase, "flight");
assert(stepUntil(mode, () => mode.phase === "ready" || mode.phase === "milestone"), "Range shot 1 should settle");
const d1 = mode.destroyedCount;
assert(d1 > 0, "Range shot 1 should destroy blocks");
assert(d1 < mode.blocks.length * 0.25, "Tighter blast should not wipe >25% of world");

if (mode.phase === "ready") {
  mode.onShot({ speed: 0.65, direction: -0.04, loft: 0.14 });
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
  activeChunks: 49,
  farRegionLandmarksAt560m: farLandmarks,
  craterPersistedAfter560mRoundTrip: true,
  eastAimedShotDxM: Number((mode.liePos.x - beforeX).toFixed(1)),
  rangeShot1Destroyed: d1,
  worlds: WORLD_THEMES.map((w) => w.name),
  lastHint,
  lastStats: lastStats?.shotLabel,
  hasChoiceApi: lastChoice === null || typeof lastChoice === "object",
}, null, 2));

