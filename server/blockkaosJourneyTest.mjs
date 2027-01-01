
// Real shots and travel in Blockkaos. No renderer required.
import assert from "node:assert/strict";
import { registerHooks } from "node:module";

registerHooks({
  resolve(id, context, next) {
    return next(id.startsWith(".") && !/\.\w+$/.test(id) ? id + ".ts" : id, context);
  },
});

const { BlockkaosTrilogyMode } = await import("../src/modes/arena/blockkaos/BlockkaosTrilogyMode.ts");
const { setPlayerProfile } = await import("../src/core/playerProfile.ts");

const noop = () => {};
const audio = { hit: noop, whoosh: noop, explode: noop, cheer: noop, sparkle: noop };
const ctx = {
  assets: {}, audio, renderer: {}, overlay: {},
  setHint: noop, setChoice: noop, showResults: noop, showStats: noop,
  switchMode: noop, enterWorld: noop, onPonyReward: noop, onPonySelect: noop,
  onTrainResult: noop, onTrainResults: noop,
};

function stage(type, index) {
  const mode = new BlockkaosTrilogyMode(audio, ctx, type, "blockkaos-" + type);
  mode.loadStage(index, true);
  for (let i = 0; i < 150; i++) mode.update(1 / 60);
  return mode;
}

function shoot(mode, x, y, z) {
  const cameraZ = mode.camera.position.z;
  mode.onShot({ speed: 0.7, direction: 0, loft: 0.16, landAt: { x, y, z } });
  for (let i = 0; i < 320 && mode.phase === "flight" && !mode.lastShotHitSomething; i++) {
    mode.update(1 / 30);
    assert.ok(mode.camera.position.z >= cameraZ - 0.1, "camera chased the ball");
  }
  assert.ok(mode.lastShotHitSomething, "miss at " + [x, y, z]);
}

setPlayerProfile("adult");
for (const n of [0, 3]) {
  const range = stage("range", n);
  assert.equal(range.spec.greens.length, n === 0 ? 5 : 7);
  for (const g of range.spec.greens) {
    shoot(range, g.x, g.y + 0.66, g.z);
    assert.ok(Math.abs(range.lastCarryM - Math.hypot(g.x, g.z)) < 0.5, g.name);
    assert.equal(range.phase, "ready");
  }
  range.dispose();
}
const aerial = stage("range", 1);
shoot(aerial, ...aerial.spec.targetPos);
assert.ok(aerial.spec.voxels.some(v => v.tag === "banner-50-bull" && !v.alive));
assert.ok(aerial.calloutText.includes("+300"));
aerial.dispose();

const mine = stage("story", 3);
for (const x of [-11, 11]) {
  shoot(mine, x, 8.5, -48);
  for (let i = 0; i < 620 && mine.phase === "flight"; i++) mine.update(1 / 60);
}
assert.ok(mine.storyQuestProgress.region2.stage0Done);
assert.equal(mine.phase, "stageClear");
for (const n of [4, 5, 6]) {
  mine.nextStage();
  assert.equal(mine.stageIndex, n);
  assert.ok(mine.travelDuration > 0);
  const start = mine.camera.position.clone();
  for (let i = 0; i < 330; i++) mine.update(1 / 60);
  assert.equal(mine.travelTimer, mine.travelDuration);
  assert.ok(mine.camera.position.distanceTo(start) > 5);
  if (n === 6) break;
  const shots = n === 4 ? 3 : 4;
  for (let shot = 1; shot <= shots; shot++) {
    shoot(mine, ...mine.spec.targetPos);
    for (let i = 0; i < 620 && mine.phase === "flight"; i++) mine.update(1 / 60);
    if (n === 5) assert.equal(mine.storyQuestProgress.region2.golemCoreHits, Math.max(0, shot - 2));
    assert.equal(mine.phase, shot === shots ? "stageClear" : "ready", "stage " + n + " shot " + shot);
  }
}
mine.dispose();
console.log("12 raised greens, both switches, three pillars, two shoulders, two heart shots, spectator camera and 3 journeys OK");
