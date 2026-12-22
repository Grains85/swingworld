import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import * as THREE from "three";

registerHooks({
  resolve(id, context, next) {
    return next(id.startsWith(".") && !/\.\w+$/.test(id) ? id + ".ts" : id, context);
  },
});

const { LostTempleMode } = await import("../src/modes/scifi/LostTempleMode.ts");
const { getLostTempleHeight, BASE_ELEVATION } = await import("../src/modes/scifi/lostTempleTerrain.ts");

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

// 1. Verify Lost Temple heightfield geometry (High-ground base -> chokepoint ramp -> jungle basin)
assert.equal(getLostTempleHeight(0, 0), BASE_ELEVATION, "Tee på höglägesbasen ska ligga på 5.0 m");
assert(getLostTempleHeight(0, -25) > 0.8 && getLostTempleHeight(0, -25) < 4.5, "Rampen ska slutta ner mot Natural");
assert(getLostTempleHeight(0, -70) < 1.2, "Natural Expansion / djungeltemplet ska ligga lågt");

// 2. Mode lifecycle & initial Survival wave
const ctx = makeStubCtx();
const mode = new LostTempleMode(ctx.audio, ctx);
assert.equal(mode.id, "lost-temple");
mode.start();

const s0 = mode.getStateSnapshot();
assert.equal(s0.playMode, "survival");
assert.equal(s0.phase, "ready");
assert.equal(s0.wave, 1);
assert.equal(s0.baseHp, 100);
assert(s0.zergAlive >= 10, "Våg 1 ska spawna zergling-svärmar");

// 3. GSPro click-to-aim (aimAtWorldPoint) aims WITHOUT firing
const aimed = mode.aimAtWorldPoint(-10, -58);
assert(aimed.distanceM > 50 && aimed.distanceM < 70, "Klick på första zerg-klustret ska mäta ~59 m");
assert.equal(mode.getStateSnapshot().phase, "ready", "Vanligt sikte får INTE avlossa skottet");
assert.equal(mode.getStateSnapshot().totalShots, 0);

// 4. Calibrated Shift+Click / real-physics shot lands and kills Zerglings with splash!
mode.fireDebugShotToDistance(aimed.distanceM);
assert.equal(mode.getStateSnapshot().phase, "flying");
stepMode(mode, 7.5);
const sAfterShot1 = mode.getStateSnapshot();
assert.equal(sAfterShot1.totalShots, 1);
assert(sAfterShot1.totalKills >= 1, "Precisionsskott mot zergling-kluster ska ge kills");
assert.equal(sAfterShot1.phase, "ready", "Efter nedslag + rush ska spelet återgå till ready");

// 5. Switch to Slagfälts-Range mode (2-mode toggle)
mode.setPlayMode("range");
const sRange0 = mode.getStateSnapshot();
assert.equal(sRange0.playMode, "range");
assert.equal(sRange0.phase, "ready");
assert(sRange0.simAlive >= 55, "Slagfälts-Range ska ha stora svärmar av små Zerglings + Terran & Protoss");

// Let live AI battle run briefly and fire an orbital artillery strike from the cliff!
stepMode(mode, 1.5);
mode.aimAtWorldPoint(0, -90);
mode.fireDebugShotToDistance(112);
assert.equal(mode.getStateSnapshot().phase, "flying");
stepMode(mode, 7.5);
assert.equal(mode.getStateSnapshot().phase, "ready", "Slagfälts-Range ska aldrig bli Game Over");
// Verify blood splatter pools are created when blasting units in Range mode
mode.aimAtWorldPoint(8, -88);
mode.fireDebugShotToDistance(Math.hypot(8, -88 - 22));
stepMode(mode, 7.5);
assert(mode.getStateSnapshot().bloodPoolCount > 0 || mode.getStateSnapshot().rangeKills === 0, "Blodsplatter ska skapas vid träff i Range");

// 6. Switch back to Survival, verify Base HP damage -> Game Over -> Restart
mode.setPlayMode("survival");
assert.equal(mode.getPlayMode(), "survival");
// Fire intentionally short misses so surviving Zerg rush all the way up the ramp and destroy the base!
for (let shot = 0; shot < 18 && mode.getStateSnapshot().phase !== "gameover"; shot++) {
  if (mode.getStateSnapshot().phase === "ready") {
    mode.aimAtWorldPoint(26, -155);
    mode.fireDebugShotToDistance(160);
  }
  stepMode(mode, 7.5);
}
const sEnd = mode.getStateSnapshot();
assert(sEnd.baseHp < 100, "Zerg som når rampen ska skada Bas-HP");
assert.equal(sEnd.phase, "gameover", "När Bas-HP når 0% ska spelet gå in i Game Over");

// Restart recovers cleanly to 100% HP and Wave 1
mode.restart();
const sRestart = mode.getStateSnapshot();
assert.equal(sRestart.phase, "ready");
assert.equal(sRestart.baseHp, 100);
assert.equal(sRestart.wave, 1);

// 7. Clean dispose
mode.dispose();
console.log("Lost Temple (Överlevnad + Slagfälts-Range, klick-sikte, Zerg-splash, AI-strid, Game Over & restart) OK!");

