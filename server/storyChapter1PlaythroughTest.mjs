// Chapter 1 (Smaragddalen) automated playthrough, kids and adults:
// map -> village (bell/gate) -> travel -> mill/bridge (two charges) -> travel -> castle (crystals + crown) -> victory.
// Also: misses + stuck help, restart, resume after reload. Prints shots per place.
import assert from "node:assert/strict";
import { registerHooks } from "node:module";
registerHooks({ resolve(id, context, next) { return next(id.startsWith(".") && !/\.\w+$/.test(id) ? id + ".ts" : id, context); } });
const store = new Map();
globalThis.localStorage = {
  getItem: (k) => (store.has(k) ? store.get(k) : null),
  setItem: (k, v) => { store.set(k, String(v)); },
  removeItem: (k) => { store.delete(k); },
  clear: () => { store.clear(); },
};
const { BlockkaosTrilogyMode } = await import("../src/modes/arena/blockkaos/BlockkaosTrilogyMode.ts");
const { REGION1_QUEST_TARGETS, resetStoryQuestProgress } = await import("../src/modes/arena/blockkaos/storyQuest.ts");
const { setPlayerProfile } = await import("../src/core/playerProfile.ts");
const noop = () => {};
const audio = { hit: noop, whoosh: noop, explode: noop, cheer: noop, sparkle: noop };
const ctx = { assets: {}, audio, renderer: {}, overlay: {}, setHint: noop, setChoice: noop, showResults: noop, showStats: noop, switchMode: noop, enterWorld: noop, onPonyReward: noop, onPonySelect: noop, onTrainResult: noop, onTrainResults: noop };
const T = REGION1_QUEST_TARGETS;

function shoot(mode, x, z, speed = 0.74, loft = 0.14) {
  assert.equal(mode.phase, "ready", "ready before shot");
  mode.aimAtWorldPoint(x, z);
  mode.onShot({ speed, direction: 0, loft });
  for (let f = 0; f < 60 * 20; f++) { mode.update(1 / 60); if (mode.phase === "ready" || mode.phase === "stageClear") return; }
  assert.fail("shot did not settle");
}
// Unreal rebuilds every voxel instance when the hole key changes (stage advance). Completed quest
// steps must be re-applied: collect what the HQ frames remove, per hole key.
function hqRemovedByKey(mode, frames = 8) {
  const out = new Map();
  for (let f = 0; f < frames; f++) {
    mode.update(1 / 60);
    const fr = mode.hqFrame();
    const key = mode.hqKey();
    if (!out.has(key)) out.set(key, new Set());
    for (const i of fr.voxel?.removed ?? fr.removed ?? []) out.get(key).add(i);
  }
  return out;
}
function assertRemovedAfterKeyChange(mode, tag, profile) {
  const idx = mode.spec.voxels.map((v, i) => (v.tag === tag ? i : -1)).filter((i) => i >= 0);
  assert(idx.length > 0, tag + " exists");
  assert(idx.every((i) => !mode.spec.voxels[i].alive), profile + " " + tag + " removed in game state");
  const byKey = hqRemovedByKey(mode);
  const sent = new Set([...byKey.values()].flatMap((s) => [...s]));
  const missing = idx.filter((i) => !sent.has(i));
  assert.equal(missing.length, 0, profile + " " + tag + " stays removed in Unreal after stage change (" + missing.length + " of " + idx.length + " not re-sent)");
}
// Unreal builds the packet asynchronously. Model a slow load: the scene is built from the packet
// alone, and any removal delta that arrives before the build ends is lost (applied to the old scene).
// The finished scene must still have completed quest steps gone, via packet flag bit 15.
function packetGoneFlags(mode) {
  const buf = mode.hqHole();
  const dv = new DataView(buf);
  const jsonLen = dv.getUint32(8, true);
  let off = 12 + ((jsonLen + 3) & ~3);
  const count = dv.getUint32(off, true); off += 4;
  const gone = [];
  for (let i = 0; i < count; i++) gone.push((dv.getUint16(off + i * 28 + 26, true) & 0x8000) !== 0);
  return gone;
}
function assertGoneInPacket(mode, tag, profile, wantGone = true) {
  const gone = packetGoneFlags(mode);
  const idx = mode.spec.voxels.map((v, i) => (v.tag === tag ? i : -1)).filter((i) => i >= 0);
  assert(idx.length > 0, tag + " exists");
  const bad = idx.filter((i) => gone[i] !== wantGone);
  assert.equal(bad.length, 0, profile + " " + tag + (wantGone ? " flagged gone" : " not flagged gone") + " in the Unreal packet (" + bad.length + " of " + idx.length + " wrong)");
}
function travel(mode, next) {
  assert.equal(mode.phase, "stageClear");
  for (let f = 0; f < 60 * 8 && mode.stageIndex !== next; f++) mode.update(1 / 60);
  assert.equal(mode.stageIndex, next, "auto-advance to stage " + next);
  const dur = mode.travelDuration;
  let prev = mode.camera.position.clone(); let maxStep = 0; let frames = 0;
  for (let f = 0; f < 60 * 10 && mode.travelDuration > 0 && mode.travelTimer < mode.travelDuration; f++) {
    mode.update(1 / 60); frames++;
    maxStep = Math.max(maxStep, mode.camera.position.distanceTo(prev)); prev = mode.camera.position.clone();
  }
  for (let f = 0; f < 30; f++) mode.update(1 / 60);
  assert.equal(mode.phase, "ready");
  return { dur, maxStep: +maxStep.toFixed(2) };
}
function newMode() { const m = new BlockkaosTrilogyMode(audio, ctx, "story", "blockkaos-story"); m.start(); return m; }

// Unreal retains the last delta per block. Every part needs its own
// restoration after a reaction, even when thousands share the timer.
function checkReactionReset(mode) {
  function movingParts() {
    const moved = mode.hqFrame().voxel.moved ?? [];
    const parts = new Map();
    for (let i = 0; i < moved.length; i += 8) {
      const index = moved[i];
      if (["quest-bell", "p3-boss", "quest-crown"].includes(mode.spec.voxels[index].tag)) {
        parts.set(index, moved.slice(i + 1, i + 8));
      }
    }
    return parts;
  }
  movingParts();
  mode.kingHitT = 0.8;
  mode.bellHoist = 1;
  const changed = movingParts();
  mode.kingHitT = -1;
  mode.bellHoist = 0;
  const restored = movingParts();
  for (const tag of ["quest-bell", "p3-boss", "quest-crown"]) {
    const indices = mode.spec.voxels.flatMap((v, i) => v.tag === tag ? [i] : []);
    assert.ok(indices.length > 1);
    for (const index of indices) {
      assert.ok(changed.has(index), tag + " animates");
      const {x, y, z} = mode.spec.voxels[index];
      const position = [x, y, z].map(n => Math.round(n * 100) / 100);
      assert.deepEqual(restored.get(index), [...position, 0, 1, 1, 1], tag + " returns to rest");
    }
  }
  assert.equal(movingParts().size, 0, "idle props do not resend");
}

const report = {};
for (const profile of ["adult", "kids"]) {
  setPlayerProfile(profile);
  store.clear(); resetStoryQuestProgress();
  const mode = newMode(); mode.loadStage(0, true);
  if (profile === "adult") checkReactionReset(mode);
  const limit = profile === "kids" ? 3 : 6;
  const counts = [];
  assertGoneInPacket(mode, "p1-gate", profile + " before bell:", false);
  assert(mode.guideParts.length > 0);
  mode.gateTime = 0;
  ctx.overlay.courseLoadingShown = true;
  mode.update(1 / 60);
  assert.equal(mode.gateTime, 0);
  ctx.overlay.courseLoadingShown = false;
  mode.update(1/60);
  assert(mode.camera.position.y > 30 && mode.doorLift > 5);
  const cast = mode.spec.mobs.filter(m => m.homeZ === -39 && m.patrolR === 0);
  assert.equal(cast.length,5);
  assert(mode.camera.position.x > 45 && mode.camera.position.z < -80);
  const eye = mode.camera.position.clone();
  for (let i=1; i<600; i++) {
    mode.update(1/60);
    assert(mode.camera.position.distanceTo(eye) < .7, "continuous village tour");
    eye.copy(mode.camera.position);
    assert(mode.doorLift > 5 && cast.every(m=>m.y===-300), "peaceful village before raid");
  }
  assert(eye.x < -25 && eye.z > 11);
  for (let i = 1; i < 300; i++) mode.update(1 / 60);
  assert(cast.every(m => m.z > -30 && m.y > 0));
  assert.equal(mode.doorLift,0);
  for (let i = 300; i < 384; i++) mode.update(1 / 60);
  assert(mode.guideLift > .4 && mode.guidePoint > .9);
  if (profile === "adult") {
    mode.onKeyDown("Enter");
    assert.equal(mode.shotsTaken, 0);
    assert.equal(mode.guidePoint, 0);
    assert.equal(mode.gateTime, -1);
  }
  if (profile === "adult") {
    mode.gateTime = 0;
    for (let i=0;i<1205;i++) mode.update(1/60);
    assert.equal(mode.gateTime,-1);
    assert.equal(mode.doorLift,0);
    assert(cast.every(m=>m.y===-300));
    assert.deepEqual(mode.hqFrame().voxel.aim,[]);
    assert.equal(mode.shotsTaken,0);
  }
  // The first real shot must also skip the scene without getting swallowed.
  shoot(mode, 60, 5, 0.3, 0.5);
  assert.equal(mode.gateTime, -1);
  assert.equal(mode.guideLift, 0);
  assert(cast.every(m=>m.y===-300));
  assert.equal(mode.shotsTaken, 1);
  shoot(mode, -60, 5, 0.3, 0.5);
  assert(mode.missStreak >= 2, profile + " misses counted");
  let n = 2;
  for (const [sp, lo] of [[0.72, 0.16], [0.76, 0.14], [0.68, 0.18], [0.8, 0.12], [0.66, 0.2], [0.74, 0.1]]) {
    if (mode.storyQuestProgress.region1.bellRung) break;
    shoot(mode, T.bell.x, T.bell.z, sp, lo); n++;
  }
  assert.equal(mode.storyQuestProgress.region1.bellRung, true, profile + " village bell");
  counts.push(n);
  hqRemovedByKey(mode, 4); // drain the removals sent while still at the village
  const keyBefore = mode.hqKey();
  const t1 = travel(mode, 1);
  assert.notEqual(mode.hqKey(), keyBefore, profile + " stage change gives a new hole key");
  assertRemovedAfterKeyChange(mode, "p1-gate", profile);
  assertGoneInPacket(mode, "p1-gate", profile + " slow load after stage change:");
  // app restart in the middle of the chapter: fresh mode, saved bellRung, packet built before any update
  const restarted = newMode();
  assert.equal(restarted.stageIndex,1,"saved open gate resumes at bridge");
  assert.equal(restarted.storyQuestProgress.region1.bellRung, true, profile + " restart keeps bell");
  assertGoneInPacket(restarted, "p1-gate", profile + " restart mid-chapter:");
  restarted.dispose();
  // more than 600 removals: flag every voxel dead and check the packet carries all of them
  const many = newMode();
  for (const v of many.spec.voxels) v.alive = false;
  const g = packetGoneFlags(many);
  assert(g.length > 600 && g.every(Boolean), profile + " >600 removals all flagged in packet (" + g.filter(Boolean).length + "/" + g.length + ")");
  many.dispose();
  // bridge
  n = 0;
  for (const tgt of [T.tntLeft, T.tntRight, T.tntLeft, T.tntRight, T.tntLeft, T.tntRight]) {
    if (mode.phase === "stageClear") break;
    shoot(mode, tgt.x, tgt.z, 0.75, 0.14); n++;
  }
  assert(mode.storyQuestProgress.region1.tntLeft && mode.storyQuestProgress.region1.tntRight, profile + " bridge cleared");
  counts.push(n);
  // resume after reload mid-chapter
  const resumed = newMode();
  assert.equal(resumed.stageIndex,2,"repaired bridge resumes at castle");
  resumed.loadStage(0, true);
  assert.equal(resumed.storyQuestProgress.region1.bellRung, true, profile + " resume keeps village");
  assert(resumed.storyQuestProgress.region1.tntLeft && resumed.storyQuestProgress.region1.tntRight, profile + " resume keeps bridge");
  resumed.dispose();
  hqRemovedByKey(mode, 4);
  const t2 = travel(mode, 2);
  assertRemovedAfterKeyChange(mode, "p2-barricade", profile);
  // castle
  n = 0;
  for (const tgt of [T.crystalLeft, T.crystalRight]) { if (mode.phase === "stageClear") break; shoot(mode, tgt.x, tgt.z, 0.72, 0.14); n++; }
  for (const [sp, lo] of [[0.76, 0.16], [0.72, 0.12], [0.68, 0.10], [0.78, 0.14], [0.7, 0.12], [0.74, 0.15]]) {
    if (mode.phase === "stageClear") break;
    shoot(mode, T.crown.x, T.crown.z, sp, lo); n++;
  }
  assert.equal(mode.storyQuestProgress.region1.bossDefeated, true, profile + " boss defeated");
  assert.equal(mode.phase, "stageClear", profile + " victory");
  counts.push(n);
  if (profile === "adult") {
    const startHeight = mode.camera.position.y;
    for (let i=0;i<226;i++) mode.update(1/60);
    assert.equal(mode.stageIndex,2);
    assert(mode.camera.position.y > startHeight+20, "lift off from the castle");
    for (let i=0;i<25 && mode.stageIndex===2;i++) mode.update(1/60);
    assert.equal(mode.stageIndex,3);
    assert(mode.camera.position.y > 36, "enter quarry above the crystals");
    const previous = mode.camera.position.clone();
    for (let i=0;i<335;i++) {
      mode.update(1/60);
      assert(mode.camera.position.distanceTo(previous)<.65, "smooth mine descent");
      previous.copy(mode.camera.position);
    }
    assert.equal(mode.travelTimer,mode.travelDuration);
    assert(Math.abs(mode.camera.position.y-mode.spec.teePos[1]-5.7)<.01);
  }
  // restart
  resetStoryQuestProgress();
  const fresh = newMode(); fresh.loadStage(0, true);
  assert.equal(fresh.storyQuestProgress.region1.bellRung, false, profile + " restart clears progress");
  fresh.dispose();
  console.log(profile, JSON.stringify({ counts, t1, t2 }));
  report[profile] = { shots: counts, limit, travel: [t1, t2] };
  for (const c of counts) assert(c <= limit, profile + " place took " + c + " shots > " + limit);
  mode.dispose();
}
console.log("Chapter 1 playthrough OK", JSON.stringify(report));
