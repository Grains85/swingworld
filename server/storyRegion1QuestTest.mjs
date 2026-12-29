// End-to-end test: Blockkaos Story Region 1 (Smaragddalen / Emerald Valley)
// Plays all 3 places from start to finish with real golf shots, verifying:
// - continuous fine-voxel world with elevation, waterfall, village, keep & distant landmarks
// - Quest 1 (Golden Bell), Quest 2 (Left & Right TNT), Quest 3 (Shield Crystals + Slime King Crown)
// - Byggmästare Ture SV/EN dialogue & Quest Log objectives
// - smooth CatmullRom camera travel along the road (no hard cut)
// - saved progress, XP, rewards (Emerald Key, Valley Hero, Golden Trail) & Act 2 unlock
import assert from "node:assert/strict";
import { registerHooks } from "node:module";

registerHooks({
  resolve(id, context, next) {
    return next(id.startsWith(".") && !/\.\w+$/.test(id) ? id + ".ts" : id, context);
  },
});

// Minimal in-memory localStorage mock for Node test environment
const store = new Map();
globalThis.localStorage = {
  getItem: (k) => (store.has(k) ? store.get(k) : null),
  setItem: (k, v) => { store.set(k, String(v)); },
  removeItem: (k) => { store.delete(k); },
  clear: () => { store.clear(); },
};

const { BlockkaosTrilogyMode } = await import("../src/modes/arena/blockkaos/BlockkaosTrilogyMode.ts");
const {
  REGION1_ID,
  REGION1_QUEST_TARGETS,
  getStageObjectives,
  getTureDialogue,
  loadStoryQuestProgress,
  resetStoryQuestProgress,
} = await import("../src/modes/arena/blockkaos/storyQuest.ts");
const { setLocale } = await import("../src/i18n/index.ts");

const noop = () => {};
const audio = { hit: noop, whoosh: noop, explode: noop, cheer: noop, sparkle: noop };
let lastStats = null;
const ctx = {
  assets: {},
  audio,
  renderer: {},
  overlay: {},
  setHint: noop,
  setChoice: noop,
  showResults: noop,
  showStats: (s) => { lastStats = s; },
  switchMode: noop,
  enterWorld: noop,
  onPonyReward: noop,
  onPonySelect: noop,
  onTrainResult: noop,
  onTrainResults: noop,
};

function shootAndSettle(mode, targetX, targetZ, speed = 0.72, loft = 0.16) {
  assert.equal(mode.phase, "ready", "mode must be ready before shooting");
  mode.aimAtWorldPoint(targetX, targetZ);
  mode.onShot({ speed, direction: 0, loft });
  for (let f = 0; f < 60 * 18; f++) {
    mode.update(1 / 60);
    if (mode.phase === "ready" || mode.phase === "stageClear") return;
  }
  assert.fail("Shot did not settle in time");
}

function advanceAndVerifyTravel(mode, expectedNextStage) {
  assert.equal(mode.phase, "stageClear", "stage must be cleared before advancing");
  const prevSpecVoxels = mode.spec.voxels;
  for (let f = 0; f < 60 * 5; f++) {
    mode.update(1 / 60);
    if (mode.stageIndex === expectedNextStage) break;
  }
  assert.equal(mode.stageIndex, expectedNextStage, "must advance to stage " + expectedNextStage);
  assert.equal(mode.phase, "ready", "must be ready after advancing");
  // Continuous world: exact same voxel array stayed mounted (no hard cut!)
  assert.equal(mode.spec.voxels, prevSpecVoxels, "Region 1 must stay in the same continuous world");
  assert(mode.travelDuration > 0, "Camera travel spline must activate between Region 1 places");

  const startPos = mode.camera.position.clone();
  let maxStep = 0;
  let prevPos = startPos.clone();
  for (let f = 0; f < Math.ceil(mode.travelDuration * 60) + 10; f++) {
    mode.update(1 / 60);
    const step = mode.camera.position.distanceTo(prevPos);
    if (step > maxStep) maxStep = step;
    prevPos = mode.camera.position.clone();
  }
  const totalMoved = mode.camera.position.distanceTo(startPos);
  assert(totalMoved > 40, "Camera must travel along the valley road (moved " + totalMoved.toFixed(1) + " m)");
  assert(maxStep < 12, "Camera travel must be smooth without teleporting (maxStep=" + maxStep.toFixed(2) + ")");
  return { totalMoved: +totalMoved.toFixed(1), maxStep: +maxStep.toFixed(2) };
}

resetStoryQuestProgress();
const mode = new BlockkaosTrilogyMode(audio, ctx, "story", "blockkaos-story");
mode.start();
mode.loadStage(0, true);

// Verify continuous world richness, elevation, and horizon landmarks
assert.equal(mode.spec.regionId, REGION1_ID);
assert(mode.spec.voxels.length >= 2500, "Region 1 must be a rich fine-voxel world (got " + mode.spec.voxels.length + ")");
const maxY = mode.spec.voxels.reduce((m, v) => Math.max(m, v.y), 0);
const minZ = mode.spec.voxels.reduce((m, v) => Math.min(m, v.z), 0);
assert(maxY >= 50, "World must have dramatic elevation + clouds/peaks (maxY=" + maxY + ")");
assert(minZ <= -360, "World must include distant Regions 2-5 horizon landmarks (minZ=" + minZ + ")");

// Verify localized SV & EN dialogue
setLocale("sv");
const d0Sv = getTureDialogue(mode.storyQuestProgress, 0, 0);
assert(d0Sv && d0Sv.sv.includes("klockan"), "SV dialogue must mention bell");
setLocale("en");
const d0En = getTureDialogue(mode.storyQuestProgress, 0, 0);
assert(d0En && d0En.en.toLowerCase().includes("bell"), "EN dialogue must mention bell");

// --- PLACE 1: Solbyns Port (Ring the Golden Bell) ---
shootAndSettle(mode, REGION1_QUEST_TARGETS.bell.x, REGION1_QUEST_TARGETS.bell.z, 0.72, 0.16);
assert.equal(mode.storyQuestProgress.region1.bellRung, true, "Golden bell must be rung");
assert.equal(mode.phase, "stageClear", "Place 1 must clear once bell is rung");
assert(mode.storyQuestProgress.xp >= 100, "Place 1 must award 100 XP");
assert(lastStats !== null, "Ball data stats must be emitted");

const travel01 = advanceAndVerifyTravel(mode, 1);

// --- PLACE 2: Vattenfallsbron (Ignite Left & Right TNT Charges) ---
shootAndSettle(mode, REGION1_QUEST_TARGETS.tntLeft.x, REGION1_QUEST_TARGETS.tntLeft.z, 0.74, 0.14);
assert.equal(mode.storyQuestProgress.region1.tntLeft, true, "Left TNT must ignite");
if (mode.phase !== "stageClear") {
  shootAndSettle(mode, REGION1_QUEST_TARGETS.tntRight.x, REGION1_QUEST_TARGETS.tntRight.z, 0.76, 0.14);
}
assert.equal(mode.storyQuestProgress.region1.tntRight, true, "Right TNT must ignite");
assert.equal(mode.phase, "stageClear", "Place 2 must clear once both TNT charges blow");
assert(mode.storyQuestProgress.xp >= 300, "Place 2 must award 200 XP (total >= 300)");

const travel12 = advanceAndVerifyTravel(mode, 2);

// --- PLACE 3: Byns Borgtorn (Destroy Shield Crystals + Strike Slime King Crown) ---
shootAndSettle(mode, REGION1_QUEST_TARGETS.crystalLeft.x, REGION1_QUEST_TARGETS.crystalLeft.z, 0.72, 0.14);
assert.equal(mode.storyQuestProgress.region1.crystalLeft, true, "Left shield crystal must shatter");
if (mode.phase !== "stageClear") {
  shootAndSettle(mode, REGION1_QUEST_TARGETS.crystalRight.x, REGION1_QUEST_TARGETS.crystalRight.z, 0.72, 0.14);
  assert.equal(mode.storyQuestProgress.region1.crystalRight, true, "Right shield crystal must shatter");
}
// Shield down! Now strike the Slime King's golden crown
for (const [spd, loft] of [[0.76, 0.16], [0.72, 0.12], [0.68, 0.10]]) {
  if (mode.phase === "stageClear") break;
  shootAndSettle(mode, REGION1_QUEST_TARGETS.crown.x, REGION1_QUEST_TARGETS.crown.z, spd, loft);
}
assert.equal(mode.phase, "stageClear", "Place 3 boss must be defeated");
assert.equal(mode.storyQuestProgress.region1.bossDefeated, true, "Boss defeated flag must be true");
assert.equal(mode.storyQuestProgress.region1.completed, true, "Region 1 completed flag must be true");
assert.equal(mode.storyQuestProgress.act2Unlocked, true, "Act 2 must be unlocked");
assert.equal(mode.storyQuestProgress.emeraldKey, true, "Emerald Key reward must be granted");
assert.equal(mode.storyQuestProgress.valleyHero, true, "Valley Hero badge must be granted");
assert.equal(mode.storyQuestProgress.goldenDriverTrail, true, "Golden Driver Trail reward must be granted");
assert.equal(mode.storyQuestProgress.xp, 700, "Total Region 1 XP must be 700");

// Verify objectives all checked off and persistence round-trip
const objs2 = getStageObjectives(mode.storyQuestProgress, 2);
assert(objs2.every((o) => o.done), "All Place 3 objectives must be checked off");
const reloaded = loadStoryQuestProgress();
assert.equal(reloaded.region1.completed, true, "Saved progress must persist across reloads");
assert.equal(reloaded.emeraldKey, true, "Rewards must persist across reloads");

mode.dispose();
console.log(JSON.stringify({
  ok: true,
  voxels: mode.spec.voxels.length,
  maxY: +maxY.toFixed(1),
  minZ: +minZ.toFixed(1),
  travel01,
  travel12,
  xp: reloaded.xp,
  rewards: { emeraldKey: reloaded.emeraldKey, valleyHero: reloaded.valleyHero, goldenDriverTrail: reloaded.goldenDriverTrail, act2Unlocked: reloaded.act2Unlocked },
}, null, 2));
process.exit(0);

