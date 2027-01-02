import assert from "node:assert/strict";
import * as THREE from "three";
import { registerHooks } from "node:module";
registerHooks({
  resolve(id, context, next) {
    return next(id.startsWith(".") && !/\.\w+$/.test(id) ? id + ".ts" : id, context);
  },
});
const { DesertMarksmanMode } = await import("../src/modes/shooter/DesertMarksmanMode.ts");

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

const mode = new DesertMarksmanMode(mockCtx);
mode.resize(1920, 1080);
mode.start();

// 1. Five places in the oasis town
assert.equal(mode.getSectorCount(), 5, "five places");
assert.equal(mode.sectorIndex, 0);
assert.equal(mode.getCurrentSector().id, "well");
assert.equal(mode.phase, "aiming");
assert.equal(mode.getAliveCount(), 3);

// 1b. Every fox can be reached: out from its cover, nothing solid stands between it and the player
for (let i = 0; i < mode.getSectorCount(); i++) {
  mode.jumpToSector(i);
  for (const fox of mode.getActiveFoxes()) {
    for (let n = 0; n < 400 && fox.getPeekFactor() < 0.97; n++) fox.update(1 / 60);
    const p = projectToNdc(mode, fox.getHeadWorldPos());
    assert(Math.abs(p.x) < 0.8 && Math.abs(p.y) < 0.8, fox.name + " is in the picture");
    assert.equal(mode.fireAtNdc(p.x, p.y).victimName, fox.name, fox.name + " can be hit");
  }
}
mode.restart();

// 2. plain click-to-aim (must NOT fire a shot)
const handledAim = mode.onCanvasPointer({ shiftKey: false, clientX: 1152, clientY: 432 });
assert.equal(handledAim, true, "Plain click should be handled by DesertMarksmanMode");
assert.equal(mode.shotsFired, 0, "Plain click must NOT fire a shot");
stepMode(mode, 0.6);
assert(mode.aimOffsetX > 0.15, "aimOffsetX should move right toward click, got " + mode.aimOffsetX);
assert(mode.aimOffsetY > 0.12, "aimOffsetY should move up toward click, got " + mode.aimOffsetY);

// 3. Shift+Click debug fire (must fire a shot and return true)
const handledShift = mode.onCanvasPointer({ shiftKey: true, clientX: 200, clientY: 200 });
assert.equal(handledShift, true, "Shift+Click should be handled directly as debug fire");
assert.equal(mode.shotsFired, 1, "Shift+Click must fire 1 test shot");

// 4. Real golf shot head hit on the first fox (leaning out beside the well)
mode.restart();
const foxA = mode.getActiveFoxes()[0];
const headNdc = projectToNdc(mode, foxA.getHeadWorldPos());
// Zero scope near head, then fire straight real golf shot
mode.onCanvasPointer({
  shiftKey: false,
  clientX: (headNdc.x * 0.5 + 0.5) * 1920,
  clientY: (-headNdc.y * 0.5 + 0.5) * 1080,
});
stepMode(mode, 0.6);
// Re-project in case bot shifted slightly and fire real golf shot with exact direction/launchAngle
const headNdc2 = projectToNdc(mode, foxA.getHeadWorldPos());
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
assert.equal(foxA.alive, false, "the first fox should be hit by head hit");
assert.equal(mode.headHits, 1, "Should record 1 head hit");
assert(mode.score >= 300, "A head hit should award at least 300 points, got " + mode.score);
assert(["Träff", "Hit"].includes(lastStats?.shotLabel));

// 5. Real golf shot body hit on the second fox
const foxB = mode.getActiveFoxes()[1];
const bodyNdc = projectToNdc(mode, foxB.getBodyWorldPos());
mode.onShot({
  speed: 0.65,
  direction: (bodyNdc.x - mode.aimOffsetX) / 2.1,
  loft: 0.32,
  launchAngle: 0.21 + (bodyNdc.y - mode.aimOffsetY) / 2.2,
  source: "test",
  at: Date.now(),
});
assert.equal(foxB.alive, false, "the second fox should be hit by body shot");
assert.equal(mode.found, 2);

// 6. Miss shot into a wall resets streak
const missRes = mode.fireAtNdc(-0.88, 0.45);
assert.equal(missRes.hit, false, "Shot at far wall should miss");
assert.equal(mode.streak, 0, "Miss must reset streak to 0");

// 7. Hit last fox in Sector 1 -> automatic rail transition to Sector 2
const foxC = mode.getActiveFoxes()[2];
// Wait until Charlie peeks out
for (let i = 0; i < 240 && foxC.getPeekFactor() < 0.75; i++) mode.update(1 / 60);
const foxCNdc = projectToNdc(mode, foxC.getBodyWorldPos());
const cRes = mode.fireAtNdc(foxCNdc.x, foxCNdc.y);
assert.equal(cRes.hit, true, "the third fox should be hit");
assert.equal(mode.phase, "place-clear", "Clearing all targets must enter place-clear");
assert.equal(mode.gates().shot, false, "Shot gate must close during place-clear");

stepMode(mode, 1.7);
assert.equal(mode.phase, "rail-moving", "Should glide on rail to Sector 2");
assert.equal(mode.sectorIndex, 1, "Sector index should advance to 1");

stepMode(mode, 2.3);
assert.equal(mode.phase, "aiming", "Should arrive at Sector 2 aiming phase");
assert.equal(mode.getCurrentSector().id, "camp");
assert.equal(mode.gates().shot, true, "Shot gate must reopen on arrival");

// 8. Clear remaining 4 sectors -> Round 2 loop!
const visitedSectors = ["well", mode.getCurrentSector().id];
for (let s = 1; s < 5; s++) {
  for (const fox of mode.getActiveFoxes()) {
    for (let i = 0; i < 260 && fox.getPeekFactor() < 0.8; i++) mode.update(1 / 60);
    const p = projectToNdc(mode, fox.getHeadWorldPos());
    const r = mode.fireAtNdc(p.x, p.y);
    assert.equal(r.hit, true, "Expected to hit " + fox.name + " in sector " + mode.getCurrentSector().id);
  }
  assert.equal(mode.phase, "place-clear");
  stepMode(mode, 4.3);
  assert.equal(mode.phase, "aiming", "Should arrive at next sector after rail glide");
  if (s < 4) visitedSectors.push(mode.getCurrentSector().id);
}

assert.equal(mode.round, 2, "Clearing all 5 sectors must loop into Round 2");
assert.equal(mode.sectorIndex, 0, "Round 2 must return to Sector 1");
assert.equal(visitedSectors.length, 5);

// 8b. Auto-aim toggle guarantees a clean hit even on a wildly off-center golf shot!
assert.equal(mode.autoAim, false, "Auto-aim should default to off");
mode.setAutoAim(true);
assert.equal(mode.autoAim, true);
const killsBeforeAuto = mode.found;
mode.aimOffsetX = -0.75;
mode.aimOffsetY = -0.55;
mode.onShot({ speed: 0.55, direction: 0.9, loft: 0.45 });
assert.equal(mode.found, killsBeforeAuto + 1, "Auto-aim must guarantee a hit/kill even on a wildly off-center golf shot");
// 8c. Auto-träff sweep: any reasonable shot on the screen (wide direction, any loft, soft chips) = hit
for (const shot of [
  { speed: 0.08, direction: 0, loft: 0.9 },
  { speed: 0.12, direction: -0.5, loft: 0.05, launchAngle: -0.05 },
  { speed: 0.95, direction: 0.52, loft: 0.2, launchAngle: 0.75 },
  { speed: 0.3, direction: -0.6, loft: 1.2 },
]) {
  if (mode.phase !== "aiming" || mode.getAliveCount() === 0) mode.jumpToSector(mode.sectorIndex + 1);
  const k = mode.found;
  mode.onShot(shot);
  assert.equal(mode.found, k + 1, "Auto-träff must hit on shot " + JSON.stringify(shot));
}
// Only true whiffs miss
if (mode.phase !== "aiming" || mode.getAliveCount() === 0) mode.jumpToSector(mode.sectorIndex + 1);
assert.equal(DesertMarksmanMode.isAutoAimWhiff({ speed: 0.01, direction: 0, loft: 0.3 }), true);
assert.equal(DesertMarksmanMode.isAutoAimWhiff({ speed: 0.5, direction: 1.4, loft: 0.3 }), true);
assert.equal(DesertMarksmanMode.isAutoAimWhiff({ speed: 0.1, direction: 0.55, loft: 1.0 }), false);
mode.setAutoAim(false);

// 9. Clean dispose
mode.dispose();

console.log(JSON.stringify({
  ok: true,
  visitedSectors,
  roundReached: mode.round,
  totalKills: mode.found,
  headHits: mode.headHits,
  score: mode.score,
  lastHint,
}, null, 2));

// Game advances the party before dispatch. A narrow miss belongs to the
// shooter, regardless of the previous profile or the next player's level.
const party = await import("../src/core/party.ts");
const setup = await import("../src/modes/fantasy/course/roundSetup.ts");
const profile = await import("../src/core/playerProfile.ts");
party.setPartyCount(2);
party.resetParty();
setup.setRoundPlayer(0, { name: "Pro", assist: 1 });
setup.setRoundPlayer(1, { name: "Junior", assist: 3 });
const mixed = new DesertMarksmanMode(mockCtx);
mixed.resize(1920, 1080);
mixed.start();
try {
  for (const seat of [0, 1]) {
    profile.setPlayerProfile(seat ? "adult" : "kids");
    mixed.restart();
    const head = projectToNdc(mixed, mixed.getActiveFoxes()[0].getHeadWorldPos());
    assert.equal(party.partyShot(), 1 - seat);
    const result = mixed.fireAtNdc(head.x, head.y + .14, { speed: .5, direction: 0, loft: .3, source: "hardware" });
    party.partyShotDelivered();
    assert.equal(result.hit, seat === 1, "Only the junior shooter should receive near-miss help");
  }
} finally {
  mixed.dispose();
}
