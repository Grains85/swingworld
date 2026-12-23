import assert from "node:assert/strict";
import * as THREE from "three";
import { registerHooks } from "node:module";
registerHooks({
  resolve(id, context, next) {
    return next(id.startsWith(".") && !/\.\w+$/.test(id) ? id + ".ts" : id, context);
  },
});
const { Dust2AwpMode } = await import("../src/modes/shooter/Dust2AwpMode.ts");

let lastHint = "";
let lastStats = null;

const noop = () => {};
const mockCtx = {
  assets: {},
  audio: {
    ui: noop,
    explode: noop,
    gold: noop,
    blockHit: noop,
    post: noop,
    cheer: noop,
    hit: noop,
  },
  renderer: {
    domElement: {
      getBoundingClientRect: () => ({ left: 0, top: 0, width: 1920, height: 1080 }),
    },
    toneMapping: 0,
    toneMappingExposure: 1,
    outputColorSpace: "",
    shadowMap: { enabled: false, type: 0 },
  },
  overlay: {},
  setHint: (t) => { lastHint = t; },
  setChoice: noop,
  showResults: noop,
  showStats: (s) => { lastStats = s; },
  switchMode: noop,
  enterWorld: noop,
  onPonyReward: noop,
  onPonySelect: noop,
  onTrainResults: noop,
};

function stepMode(mode, seconds, dt = 1 / 60) {
  const steps = Math.ceil(seconds / dt);
  for (let i = 0; i < steps; i++) mode.update(dt);
}

function projectToNdc(mode, worldPos) {
  mode.camera.updateMatrixWorld(true);
  const v = worldPos.clone().project(mode.camera);
  return { x: v.x, y: v.y };
}

const mode = new Dust2AwpMode(mockCtx);
mode.resize(1920, 1080);
mode.start();

// 1. Verify 5 iconic Dust 2 rail sectors
assert.equal(mode.getSectorCount(), 5, "Must have 5 Dust 2 rail sectors");
assert.equal(mode.sectorIndex, 0);
assert.equal(mode.getCurrentSector().name, "Mid Double Doors");
assert.equal(mode.phase, "aiming");
assert.equal(mode.getAliveCount(), 3);

// 2. GSPro plain click-to-aim (must NOT fire a shot)
const handledAim = mode.onCanvasPointer({ shiftKey: false, clientX: 1152, clientY: 432 });
assert.equal(handledAim, true, "Plain click should be handled by Dust2AwpMode");
assert.equal(mode.shotsFired, 0, "Plain click must NOT fire a shot");
stepMode(mode, 0.6);
assert(mode.aimOffsetX > 0.15, "aimOffsetX should move right toward click, got " + mode.aimOffsetX);
assert(mode.aimOffsetY > 0.12, "aimOffsetY should move up toward click, got " + mode.aimOffsetY);

// 3. Shift+Click debug fire (must fire a shot and return true)
const handledShift = mode.onCanvasPointer({ shiftKey: true, clientX: 200, clientY: 200 });
assert.equal(handledShift, true, "Shift+Click should be handled directly as debug fire");
assert.equal(mode.shotsFired, 1, "Shift+Click must fire 1 debug AWP shot");

// 4. Real golf shot headshot on Bot Alpha (peeking Mid Double Doors gap)
mode.restart();
const botAlpha = mode.getActiveBots()[0];
const headNdc = projectToNdc(mode, botAlpha.getHeadWorldPos());
// Zero scope near head, then fire straight real golf shot
mode.onCanvasPointer({
  shiftKey: false,
  clientX: (headNdc.x * 0.5 + 0.5) * 1920,
  clientY: (-headNdc.y * 0.5 + 0.5) * 1080,
});
stepMode(mode, 0.6);
// Re-project in case bot shifted slightly and fire real golf shot with exact direction/launchAngle
const headNdc2 = projectToNdc(mode, botAlpha.getHeadWorldPos());
const dirNeeded = (headNdc2.x - mode.aimOffsetX) / 2.1;
const launchNeeded = 0.21 + (headNdc2.y - mode.aimOffsetY) / 2.2;
mode.onShot({
  speed: 0.72,
  direction: dirNeeded,
  loft: 0.32,
  launchAngle: launchNeeded,
  ballSpeedMs: 56,
  source: "test",
  at: Date.now(),
});
assert.equal(botAlpha.alive, false, "Bot Alpha should be eliminated by headshot");
assert.equal(mode.headshots, 1, "Should record 1 headshot");
assert(mode.score >= 300, "Headshot should award at least 300 points, got " + mode.score);
assert.equal(lastStats?.shotLabel, "HEADSHOT");

// 5. Real golf shot body hit on Bot Bravo
const botBravo = mode.getActiveBots()[1];
const bodyNdc = projectToNdc(mode, botBravo.getBodyWorldPos());
mode.onShot({
  speed: 0.65,
  direction: (bodyNdc.x - mode.aimOffsetX) / 2.1,
  loft: 0.32,
  launchAngle: 0.21 + (bodyNdc.y - mode.aimOffsetY) / 2.2,
  source: "test",
  at: Date.now(),
});
assert.equal(botBravo.alive, false, "Bot Bravo should be eliminated by body shot");
assert.equal(mode.kills, 2);

// 6. Miss shot into sandstone wall resets streak
const missRes = mode.fireAtNdc(-0.88, 0.45);
assert.equal(missRes.hit, false, "Shot at far wall should miss");
assert.equal(mode.streak, 0, "Miss must reset streak to 0");

// 7. Eliminate final bot in Sector 1 -> automatic rail transition to Sector 2 (Long A & Pit)
const botCharlie = mode.getActiveBots()[2];
// Wait until Charlie peeks out
for (let i = 0; i < 240 && botCharlie.getPeekFactor() < 0.75; i++) mode.update(1 / 60);
const charlieNdc = projectToNdc(mode, botCharlie.getBodyWorldPos());
const cRes = mode.fireAtNdc(charlieNdc.x, charlieNdc.y);
assert.equal(cRes.hit, true, "Bot Charlie should be eliminated");
assert.equal(mode.phase, "sector-clear", "Clearing all targets must enter sector-clear");
assert.equal(mode.gates().shot, false, "Shot gate must close during sector-clear");

stepMode(mode, 1.7);
assert.equal(mode.phase, "rail-moving", "Should glide on rail to Sector 2");
assert.equal(mode.sectorIndex, 1, "Sector index should advance to 1 (Long A & Pit)");

stepMode(mode, 2.3);
assert.equal(mode.phase, "aiming", "Should arrive at Sector 2 aiming phase");
assert.equal(mode.getCurrentSector().name, "Long A & Pit");
assert.equal(mode.gates().shot, true, "Shot gate must reopen on arrival");

// 8. Clear remaining 4 sectors (Long A, Catwalk, A Site, B Tunnels) -> Round 2 loop!
const visitedSectors = ["Mid Double Doors", mode.getCurrentSector().name];
for (let s = 1; s < 5; s++) {
  for (const bot of mode.getActiveBots()) {
    for (let i = 0; i < 260 && bot.getPeekFactor() < 0.8; i++) mode.update(1 / 60);
    const p = projectToNdc(mode, bot.getHeadWorldPos());
    const r = mode.fireAtNdc(p.x, p.y);
    assert.equal(r.hit, true, "Expected to hit " + bot.name + " in sector " + mode.getCurrentSector().name);
  }
  assert.equal(mode.phase, "sector-clear");
  stepMode(mode, 4.3);
  assert.equal(mode.phase, "aiming", "Should arrive at next sector after rail glide");
  if (s < 4) visitedSectors.push(mode.getCurrentSector().name);
}

assert.equal(mode.round, 2, "Clearing all 5 sectors must loop into Round 2");
assert.equal(mode.sectorIndex, 0, "Round 2 must return to Sector 1 (Mid Double Doors)");
assert.equal(visitedSectors.length, 5);

// 8b. Auto-aim toggle guarantees a clean hit even on a wildly off-center golf shot!
assert.equal(mode.autoAim, false, "Auto-aim should default to off");
mode.setAutoAim(true);
assert.equal(mode.autoAim, true);
const killsBeforeAuto = mode.kills;
mode.aimOffsetX = -0.75;
mode.aimOffsetY = -0.55;
mode.onShot({ speed: 0.55, direction: 0.9, loft: 0.45 });
assert.equal(mode.kills, killsBeforeAuto + 1, "Auto-aim must guarantee a hit/kill even on a wildly off-center golf shot");
// 8c. Auto-träff sweep: any reasonable shot on the screen (wide direction, any loft, soft chips) = hit
for (const shot of [
  { speed: 0.08, direction: 0, loft: 0.9 },
  { speed: 0.12, direction: -0.5, loft: 0.05, launchAngle: -0.05 },
  { speed: 0.95, direction: 0.52, loft: 0.2, launchAngle: 0.75 },
  { speed: 0.3, direction: -0.6, loft: 1.2 },
]) {
  if (mode.phase !== "aiming" || mode.getAliveCount() === 0) mode.jumpToSector(mode.sectorIndex + 1);
  const k = mode.kills;
  mode.onShot(shot);
  assert.equal(mode.kills, k + 1, "Auto-träff must hit on shot " + JSON.stringify(shot));
}
// Only true whiffs miss
if (mode.phase !== "aiming" || mode.getAliveCount() === 0) mode.jumpToSector(mode.sectorIndex + 1);
assert.equal(Dust2AwpMode.isAutoAimWhiff({ speed: 0.01, direction: 0, loft: 0.3 }), true);
assert.equal(Dust2AwpMode.isAutoAimWhiff({ speed: 0.5, direction: 1.4, loft: 0.3 }), true);
assert.equal(Dust2AwpMode.isAutoAimWhiff({ speed: 0.1, direction: 0.55, loft: 1.0 }), false);
mode.setAutoAim(false);

// 9. Clean dispose
mode.dispose();

console.log(JSON.stringify({
  ok: true,
  visitedSectors,
  roundReached: mode.round,
  totalKills: mode.kills,
  headshots: mode.headshots,
  score: mode.score,
  lastHint,
}, null, 2));
