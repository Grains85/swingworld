
// Blockkaos: repeated real shots clear every Bomb level; the game advances by itself and loops.
import assert from "node:assert/strict";
import { registerHooks } from "node:module";

registerHooks({
  resolve(id, context, next) {
    return next(id.startsWith(".") && !/\.\w+$/.test(id) ? id + ".ts" : id, context);
  },
});

const { BlockkaosTrilogyMode, STORY_STAGES, BOMB_LEVELS } = await import("../src/modes/arena/blockkaos/BlockkaosTrilogyMode.ts");
const { setPlayerProfile } = await import("../src/core/playerProfile.ts");

const noop = () => {};
const audio = { hit: noop, whoosh: noop, explode: noop, cheer: noop, sparkle: noop };
const ctx = {
  assets: {}, audio, renderer: {}, overlay: {},
  setHint: noop, setChoice: noop, showResults: noop, showStats: noop,
  switchMode: noop, enterWorld: noop, onPonyReward: noop, onPonySelect: noop,
  onTrainResult: noop, onTrainResults: noop,
};

// Deterministic spread of shots; the first ones are aimed near the centre.
const shots = [];
const variations = [
  [0, 0.75, 0.08], [0, 0.68, 0.16], [0, 0.85, 0.0], [0, 0.62, 0.24],
  [-0.15, 0.75, 0.08], [0.15, 0.75, 0.08], [-0.3, 0.75, 0.16], [0.3, 0.75, 0.16],
  [0, 0.95, 0.16], [-0.45, 0.85, 0.08], [0.45, 0.85, 0.08], [0, 0.55, 0.0],
  [-0.2, 0.95, 0.28], [0.2, 0.95, 0.28], [0, 0.68, 0.42], [-0.1, 0.6, 0.0],
  [0.1, 0.6, 0.0], [-0.35, 0.6, 0.0], [0.35, 0.6, 0.0], [0, 0.8, 0.28],
];
for (const [direction, speed, loft] of variations) shots.push({ direction, speed, loft });

function clearWithShots(mode, label) {
  for (let k = 0; k < 40; k++) {
    assert.equal(mode.phase, "ready", label + " should be ready for a shot");
    // Alternate between aiming at the original target and at a remaining block.
    if (k >= shots.length || k % 2 === 1) {
      const alive = mode.spec.voxels.filter((v) => v.alive && (v.flags & 1));
      if (alive.length) {
        const v = alive[(k * 37) % alive.length];
        mode.aimAtWorldPoint(v.x, v.z);
      }
    } else {
      mode.aimAtWorldPoint(mode.spec.targetPos[0], mode.spec.targetPos[2]);
    }
    mode.onShot({ ...shots[k % shots.length] });
    let settled = false;
    for (let f = 0; f < 60 * 20; f++) {
      mode.update(1 / 60);
      if (mode.phase === "ready" || mode.phase === "stageClear") { settled = true; break; }
    }
    assert(settled, label + " shot should settle");
    if (mode.phase === "stageClear") return k + 1;
  }
  assert.fail(label + " was not cleared after 40 shots (" + mode.destructionPct + "% / " + mode.spec.targetDestructionPct + "%)");
}

function waitAndAdvance(mode, levels, label) {
  const from = mode.stageIndex;
  const next = (from + 1) % levels.length;
  const finale = from === levels.length - 1;
  assert.equal(mode.phase, "stageClear", label);
  assert(mode.calloutText.includes(levels[next].titleSv) || mode.calloutText.includes(levels[next].titleEn),
    label + " message names the next level: " + mode.calloutText);
  const wait = finale ? 5.5 : 4.0;
  for (let f = 0; f < Math.floor((wait - 0.2) * 60); f++) mode.update(1 / 60);
  assert.equal(mode.stageIndex, from, label + " waits for the celebration");
  for (let f = 0; f < 60; f++) mode.update(1 / 60);
  assert.equal(mode.stageIndex, next, label + " advances automatically exactly one level");
  assert.equal(mode.phase, "ready", label);
  for (let f = 0; f < 60 * 6; f++) mode.update(1 / 60);
  assert.equal(mode.stageIndex, next, label + " does not skip another level");
}

assert.equal(BOMB_LEVELS.length, 20);
const failures = [];
for (const profile of ["adult", "kids"]) {
  setPlayerProfile(profile);
  const bomb = new BlockkaosTrilogyMode(audio, ctx, "bomb", "blockkaos-bomb");
  bomb.start();
  bomb.loadStage(0);
  const counts = [];
  for (let i = 0; i < BOMB_LEVELS.length; i++) {
    const label = profile + " Bomb " + (i + 1) + " " + BOMB_LEVELS[i].titleEn;
    try {
      assert.equal(bomb.stageIndex, i, label);
      assert.equal(bomb.spec.stageCount, 20, label);
      counts.push(clearWithShots(bomb, label));
      waitAndAdvance(bomb, BOMB_LEVELS, label);
    } catch (e) {
      failures.push(String(e.message ?? e));
      // Continue to report every failing level; the test still fails at the end.
      bomb.loadStage((i + 1) % BOMB_LEVELS.length);
      counts.push("fail");
    }
  }
  console.log(profile + " Bomb shots per level: " + counts.join(","));
  assert.equal(bomb.stageIndex, 0);
  bomb.dispose();

  // Story: play the first stages with real shots, then the last stage to check the loop.
  const story = new BlockkaosTrilogyMode(audio, ctx, "story", "blockkaos-story");
  story.start();
  story.loadStage(0);
  const storyCounts = [];
  for (const i of [0, 1, 2, STORY_STAGES.length - 1]) {
    const label = profile + " Story " + (i + 1) + " " + STORY_STAGES[i].titleEn;
    if (story.stageIndex !== i) story.loadStage(i);
    try {
      storyCounts.push(clearWithShots(story, label));
      waitAndAdvance(story, STORY_STAGES, label);
    } catch (e) {
      failures.push(String(e.message ?? e));
    }
  }
  console.log(profile + " Story shots (1, 2, 3, last): " + storyCounts.join(","));
  story.dispose();
}

// Early manual triggers advance once; manual selection and leaving cancel the timer.
{
  setPlayerProfile("kids");
  const m = new BlockkaosTrilogyMode(audio, ctx, "bomb", "blockkaos-bomb");
  m.start();
  for (const trigger of [
    () => m.onBallReady({}),
    () => m.onKeyDown("n"),
    () => m.onKeyDown("Enter"),
    () => m.onShot({ direction: 0, speed: 0.75, loft: 0.08 }),
  ]) {
    m.loadStage(0);
    clearWithShots(m, "manual trigger");
    trigger();
    assert.equal(m.stageIndex, 1);
    for (let f = 0; f < 360; f++) m.update(1 / 60);
    assert.equal(m.stageIndex, 1, "early trigger must not double-skip");
  }
  m.loadStage(0);
  clearWithShots(m, "timer between ready and impact");
  m.onBallReady({ source: "keyboard", forShot: true });
  assert.equal(m.stageIndex, 0);
  for (let f = 0; f < 360; f++) m.update(1 / 60);
  assert.equal(m.stageIndex, 1);
  m.onShot({ direction: 0, speed: .75, loft: .08 });
  assert.equal(m.shotsTaken, 0, "delayed navigation shot cannot play the new stage");
  assert.equal(m.stageIndex, 1);
  m.onShot({ direction: 0, speed: .75, loft: .08 });
  assert.equal(m.shotsTaken, 1, "the next swing must still play");
  m.loadStage(0);
  clearWithShots(m, "cancel by selection");
  m.loadStage(5);
  for (let f = 0; f < 360; f++) m.update(1 / 60);
  assert.equal(m.stageIndex, 5, "manual level change cancels auto-advance");

  m.loadStage(0);
  clearWithShots(m, "cancel by leaving");
  m.stop();
  for (let f = 0; f < 360; f++) m.update(1 / 60);
  assert.equal(m.stageIndex, 0, "leaving the mode cancels auto-advance");
  m.dispose();
}

assert.deepEqual(failures, [], failures.join("\n"));
console.log("Blockkaos playthrough OK");
process.exit(0);

