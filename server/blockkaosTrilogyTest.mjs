import assert from "node:assert/strict";
import { registerHooks } from "node:module";

registerHooks({
  resolve(id, context, next) {
    return next(id.startsWith(".") && !/\.\w+$/.test(id) ? id + ".ts" : id, context);
  },
});

const { BlockkaosTrilogyMode, STORY_STAGES, BOMB_LEVELS, RANGE_MODES } = await import(
  "../src/modes/arena/blockkaos/BlockkaosTrilogyMode.ts"
);
const { VOXEL_FLAG_TNT, VoxelMat } = await import("../src/modes/arena/blockkaos/palette.ts");

// Story terrain combines adjacent faces across chunk boundaries, except
// for removable quest geometry. Material and layer splits must survive.
{
  const { QuadStream } = await import("../src/modes/arena/blockkaos/voxelChunkMesher.ts");
  const { optimizeStoryChunks } = await import("../src/modes/arena/blockkaos/storyChunkOptimize.ts");
  function face(id, x, z, flags = 0, dir = 2) {
    const stream = new QuadStream(1);
    stream.push(x, 8, z, 1, 1, 40, 100, 50, dir, flags, 90, 90, 90, 90);
    return stream.toChunk(id);
  }
  // Trim crossing a bin boundary wins over timber and terrain, but the
  // uncovered half of the timber must survive in either input order.
  for (const dir of [0,1,2,3,4,5]) {
    const trim = face("village025_0_0",0,0,16,dir);
    const shell = face("hero05m_0_0",dir < 2 ? 0 : .5,dir < 2 ? .5 : 0,0,dir);
    const lawn = face("valley1m_0_0",0,0,0,dir);
    const visible = optimizeStoryChunks([lawn,shell,trim]);
    assert.deepEqual(visible,optimizeStoryChunks([trim,shell,lawn]));
    assert.equal(visible.length,2);
    const timber = visible.find(c=>c.id.startsWith("hero05m"));
    const v = new DataView(timber.quads);
    assert.equal(timber.quadCount,1);
    assert.equal(v.getFloat32(12,true),.5);
    assert.equal(v.getFloat32(dir<2 ? 8 : 0,true),.75);
  }
  const input = [
    face("hill_0_0", -5, -12), face("hill_1_0", -4, -12),
    face("hill_0_1", -5, -11), face("hill_1_1", -4, -11),
    face("hill_2_0", -3, -12, 32), face("hill_3_0", -2, -12, 32, 3),
    face("other_2_0", -3, -12),
    face("bridge_0_0", -20, -150), face("bridge_1_0", -19, -150),
  ];
  const output = optimizeStoryChunks(input);
  assert.deepEqual(output.map(c => [c.id, c.quadCount]), [
    ["hill_r-1_-1", 2], ["other_r-1_-1", 1], ["bridge_r-1_-1", 2],
  ]);
  assert.deepEqual([...new Float32Array(output[0].quads, 0, 5)], [-4.5, 8, -11.5, 2, 2]);
  assert.deepEqual(optimizeStoryChunks(input), output, "source geometry is reusable");
}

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
  onTrainResults: noop,
};

function stepUntil(mode, pred, maxFrames = 900) {
  for (let i = 0; i < maxFrames; i++) {
    if (pred()) return true;
    mode.update(1 / 60);
  }
  return pred();
}

// 1. Blockkaos Story — all 15 chapters (~30 min adventure)
assert.equal(STORY_STAGES.length, 15, "Story must have 15 chapters");
function checkOpeningView(mode) {
  mode.resize(1920,1080);
  for (let i=0; i<240; ++i) mode.update(1/60);
  const camera = mode.camera;
  camera.updateMatrixWorld();
  const frame = mode.hqFrame();
  assert.equal(frame.fov, camera.fov, "HQ and input must use the same lens");
  const project = xyz => camera.position.clone().set(...xyz).project(camera);
  const ball = project(mode.spec.teePos);
  const target = project(mode.spec.targetPos);
  assert.ok(Math.abs(ball.x)<.04 && ball.y>-.95 && ball.y<-.4, "keep tee centred and visible");
  assert.ok(Math.abs(target.x)<.5 && Math.abs(target.y)<.8 && target.z<1, "keep the target in view");
}

function startOpening(mode) {
  const opening = mode.spec;
  const key = mode.hqKey();
  mode.start();
  assert.equal(mode.spec, opening, "first entry keeps the constructed world");
  assert.equal(mode.hqKey(), key, "first entry does not invalidate the opening HQ packet");
}

// Exercise the actual village, not only synthetic layer pairs. On each
// same-facing plane, sweep the first tangent coordinate and allow shared
// edges. Two materials occupying the same area shimmer during the intro.
function checkVillageFaces(chunks, stride) {
  const planes = new Map();
  for (const {quads, quadCount, id} of chunks) {
    const view = new DataView(quads);
    for (let i=0; i<quadCount; i++) {
      const o = i*stride;
      const z = view.getFloat32(o+8,true);
      if (z < -91 || z > 10) continue;
      const x = view.getFloat32(o,true), y = view.getFloat32(o+4,true);
      if (Math.abs(x)>50 || y>45) continue;
      const dir = view.getUint8(o+23) & 7, axis = dir >> 1;
      const plane = Math.round([x,y,z][axis]*200)*8 + dir;
      const u = axis === 0 ? z : x, v = axis === 1 ? z : y;
      const du = view.getFloat32(o+12,true)/2, dv = view.getFloat32(o+16,true)/2;
      if (!planes.has(plane)) planes.set(plane, []);
      planes.get(plane).push({left:u-du, right:u+du, low:v-dv, high:v+dv, id});
    }
  }
  assert(planes.size > 0);
  for (const [plane, faces] of planes) {
    faces.sort((a,b) => a.left-b.left);
    for (let i=0; i<faces.length; i++) {
      const a = faces[i];
      for (let j=i+1; j<faces.length && faces[j].left<a.right-.001; j++) {
        const b = faces[j];
        if (Math.min(a.high,b.high)-Math.max(a.low,b.low)>.001) {
          assert.fail("Solbyn face overlap " + JSON.stringify({plane,a,b}));
        }
      }
    }
  }
}

let openingPositions;
// A separate module instance models the worker's independent cache. A
// transferable detaches the buffers there, but scenery AND trees must be
// available to the main thread without building the valley a second time.
{
  const path = "../src/modes/arena/blockkaos/storyRegion1World.ts";
  const worker = await import(path + "?terrainWorker");
  const main = await import(path);
  const steps = [];
  const data = worker.buildStoryTerrain(step => steps.push(step));
  assert.deepEqual(steps, [1, 2, 3]);
  assert.ok(data.trees.length && data.chunks.length);
  const { prepareChunkSurfaces, terrainTransfers, QUAD_STRIDE_BYTES } = await import("../src/modes/arena/blockkaos/voxelChunkMesher.ts");
  checkVillageFaces(data.chunks, QUAD_STRIDE_BYTES);
  const surfaces = prepareChunkSurfaces(worker.valleyQuestChunks(data.chunks, false));
  const packet = structuredClone({ ...data, surfaces, repaired: false }, { transfer: terrainTransfers(data.chunks, surfaces) });
  assert.equal(surfaces[0].positions.byteLength, 0);
  const stale = await import(path + "?stale");
  stale.installStoryTerrain(packet);
  assert.equal(stale.takeOpeningSurfaces(packet.chunks, true), undefined);
  assert.equal(stale.takeOpeningSurfaces(packet.chunks, false), undefined);
  openingPositions = packet.surfaces[0].positions;
  assert.equal(data.chunks[0].quads.byteLength, 0);
  main.installStoryTerrain(packet);
  main.installStoryTerrain(packet);
  assert.equal(main.storyTerrainReady(), true);
  const stage = main.buildRegion1StoryStage(0);
  assert.equal(stage.terrainChunks, packet.chunks);
  assert.deepEqual(stage.voxels, worker.buildRegion1StoryStage(0).voxels);
}

// A spanning face crosses the gap despite its centre being outside.
{
  const { QuadStream } = await import("../src/modes/arena/blockkaos/voxelChunkMesher.ts");
  const { cutRegion1BridgeGap, clearRegion1BridgeClutter, clearRegion1KingSurroundings } =
    await import("../src/modes/arena/blockkaos/storyRegion1World.ts");
  const stream = new QuadStream(6);
  for (const [x, y, z, width] of [[0,0,0,1], [-27,8,-150,4], [1,0,0,1], [-20,9,-150,1], [18,25,-280,1]]) {
    stream.push(x, y, z, width, 1, 25, 100, 25, 2, 0, 90, 90, 90, 90);
  }
  const original = stream.toChunk("bridge");
  const [cut] = cutRegion1BridgeGap([original]);
  assert.equal(cut.quadCount, 3);
  assert.equal(cutRegion1BridgeGap([original])[0], cut);
  assert.equal(cutRegion1BridgeGap([cut])[0], cut);
  assert.equal(clearRegion1BridgeClutter([original])[0].quadCount, 4);
  const [both] = clearRegion1KingSurroundings([cut]);
  assert.equal(both.quadCount, 2);
  assert.equal(new DataView(both.quads).getFloat32(28, true), 1);
  assert.equal(original.quadCount, 5);
}

// A cancelled mine job cannot displace the next one. Geometry warmed
// under the castle must be the same geometry consumed at the mine tee.
{
  const { MinePreload } = await import("../src/modes/arena/blockkaos/minePreload.ts");
  const { getRegion2Chunks } = await import("../src/modes/arena/blockkaos/storyRegion2World.ts");
  const worker = await import("../src/modes/arena/blockkaos/storyRegion2World.ts?mineWorker");
  const { prepareChunkSurfaces, terrainTransfers } = await import("../src/modes/arena/blockkaos/voxelChunkMesher.ts");
  const { Scene } = await import("three");
  const previous = globalThis.Worker;
  const jobs = [];
  globalThis.Worker = class {
    constructor() { jobs.push(this); }
    postMessage(stage) { this.stage = stage; }
    terminate() { this.stopped = true; }
  };
  try {
    const pending = new MinePreload();
    pending.start();
    pending.start();
    assert.equal(jobs.length, 1);
    pending.cancel();
    assert.ok(jobs[0].stopped);
    pending.start();
    jobs[0].onmessage({ data: null });
    assert.ok(!jobs[1].stopped);
    const chunks = worker.getRegion2Chunks();
    const surfaces = prepareChunkSurfaces(chunks);
    const transfer = terrainTransfers(chunks, surfaces);
    const data = structuredClone({ chunks, surfaces }, { transfer });
    jobs[1].onmessage({ data });
    assert.ok(jobs[1].stopped);
    const scene = new Scene();
    const proxy = pending.warm(scene);
    assert.equal(proxy.material.visible, false);
    assert.equal(proxy.castShadow, false);
    proxy.removeFromParent();
    const ready = pending.take(getRegion2Chunks());
    assert.equal(ready.stats.meshCount, surfaces.length);
    assert.equal(ready.group.children[0].geometry, proxy.geometry);
    assert.equal(proxy.geometry.attributes.position.array, data.surfaces[0].positions);
    assert.equal(pending.take(getRegion2Chunks()), undefined);
    assert.equal(pending.warm(scene), undefined);
    pending.start();
    jobs[2].onerror();
    assert.ok(jobs[2].stopped);
    assert.equal(pending.take(getRegion2Chunks()), undefined);
    pending.start(6);
    pending.start(7);
    assert.ok(jobs[3].stopped);
    assert.equal(jobs[4].stage, 7);
    jobs[3].onmessage({ data: null });
    jobs[4].onmessage({ data });
    assert.equal(pending.realmChunks(6), undefined);
    assert.equal(pending.realmChunks(7), data.chunks);
    assert.ok(pending.take(data.chunks));
    assert.equal(pending.realmChunks(7), undefined);
  } finally {
    if (previous === undefined) delete globalThis.Worker;
    else globalThis.Worker = previous;
  }
}

const story = new BlockkaosTrilogyMode(audio, ctx, "story", "blockkaos-story");
startOpening(story);
{
  let terrain;
  story.worldGroup.traverse(obj => {
    if (obj.geometry?.attributes.position?.array === openingPositions) terrain = obj.parent;
  });
  assert.ok(terrain, "consume transferred buffers directly");
  const main = await import("../src/modes/arena/blockkaos/storyRegion1World.ts");
  assert.equal(main.takeOpeningSurfaces(main.buildRegion1StoryStage(0).terrainChunks, false), undefined);
}
checkOpeningView(story);
for (let i = 0; i < STORY_STAGES.length; i++) {
  story.loadStage(i);
  assert(story.spec.voxels.length > 80, "Story stage " + i + " must have rich voxels");
  if (i >= 6) assert.ok(story.spec.terrainChunks?.some(c => c.id.includes("_far")), "surrounding valley at " + i);
  if (story.spec.terrainChunks?.length) {
    // Count the actual scene, not just the stats from the last mesh build.
    let drawn = 0;
    story.worldGroup.traverse(obj => {
      if (!obj.isInstancedMesh && obj.geometry?.attributes.color) drawn++;
    });
    assert.equal(drawn, story.chunkStats.meshCount, "Story " + i + " draws terrain exactly once");
  }
  const pkt = story.hqHole();
  const u8 = new Uint8Array(pkt);
  assert.equal(String.fromCharCode(u8[0], u8[1], u8[2], u8[3]), "BKVX", "Packet must start with BKVX");
  assert(story.hqKey().startsWith("blockkaos/story/"), "HQ key must start with blockkaos/story/");
}
story.loadStage(0);
story.onShot({ speed: 0.72, direction: 0, loft: 0.16 });
assert(stepUntil(story, () => story.phase === "ready" || story.phase === "stageClear"), "Story shot should settle");
assert(story.destroyedCount > 0, "Story shot should destroy blocks");
assert(lastStats !== null, "Unified ball-data stats should be emitted");

// 2. Blockkaos Bomb — all 20 escalating destruction levels
assert.equal(BOMB_LEVELS.length, 20, "Bomb must have 20 escalating levels");
const bomb = new BlockkaosTrilogyMode(audio, ctx, "bomb", "blockkaos-bomb");
startOpening(bomb);
checkOpeningView(bomb);
function impact(mode, block) {
  assert.ok(block?.alive);
  Object.assign(mode.ballState, {x:block.x, y:block.y, z:block.z});
  mode.checkVoxelImpacts();
}
function hitProp(x, z) {
  const prop = bomb.spec.voxels.find(v => v.tag === "scenery" && Math.abs(v.x-x)<.25 && Math.abs(v.z-z)<.25);
  const score = bomb.score, count = bomb.destroyedCount;
  const remote = bomb.spec.voxels.find(v=>v.alive && v.tag==="scenery" && Math.abs(v.x-x)>5);
  impact(bomb,prop);
  assert.equal(prop.alive,false);
  assert.ok(bomb.hqRemovedQueue.includes(bomb.spec.voxels.indexOf(prop)));
  assert.equal(remote?.alive,true);
  assert.equal(bomb.score,score);
  assert.equal(bomb.destroyedCount,count);
  assert.equal(bomb.breached,false);
  assert.equal(bomb.collapsed,false);
}
hitProp(-9.6,-31.2);
const wall = bomb.spec.voxels.find(v => v.tag === "lodge-wall" && Math.abs(v.x)>6);
impact(bomb,wall);
assert.equal(bomb.breached,true);
assert.equal(bomb.collapsed,false);
impact(bomb,bomb.spec.voxels.find(v => v.alive && v.tag === "lodge-tnt" && v.y>1));
assert.equal(bomb.breachBonus,true);
assert.equal(bomb.collapsed,true);
bomb.loadStage(1);
hitProp(-16,-20);
assert.equal(bomb.breached,false);
assert.equal(bomb.breachBonus,false);
for (let i = 0; i < BOMB_LEVELS.length; i++) {
  lastStats = { stage: "previous" };
  bomb.loadStage(i);
  assert.equal(lastStats, null, "Old stage stats must leave with the stage");
  assert(bomb.spec.voxels.length > 60, "Bomb level " + (i + 1) + " must have voxels");
  if (i === 12) {
    const material = id => bomb.instancedByMat.get(id).mesh.material;
    assert.equal(material(VoxelMat.OBSIDIAN).color.getHex(), 0xffffff,
      "instance palette must not be multiplied twice");
    assert.ok(material(VoxelMat.TNT).map?.userData.shared);
    assert.ok(material(VoxelMat.TNT_CORE).map?.userData.shared);
    assert.notEqual(material(VoxelMat.TNT).map, material(VoxelMat.TNT_CORE).map);
  }
  assert.equal(bomb.bombTrail.mesh.visible, false, "no streak carried between stages");
  // Fire from the actual tee, including the offset first tee. A shot may
  // cut through several foreground pieces before reaching the selected one.
  const [tx, , tz] = bomb.spec.teePos;
  const distance = v => Math.hypot(v.x - tx, v.z - tz);
  const prop = bomb.spec.voxels.filter(v => (v.tag === "scenery" || v.tag === "tree") &&
    v.y > .5 && v.z < tz - 4).sort((a, b) => distance(a) - distance(b))[0];
  assert.ok(prop, "Missing breakable scenery in Bomb " + (i + 1));
  const score = bomb.score;
  bomb.onShot({ speed: .7, direction: 0, loft: .04, landAt: { x: prop.x, y: prop.y, z: prop.z } });
  bomb.update(1 / 60);
  assert.equal(bomb.bombTrail.mesh.visible, true);
  assert(stepUntil(bomb, () => !prop.alive, 180), "Shot missed scenery in Bomb " + (i + 1));
  assert.equal(bomb.score, score);
  assert.equal(bomb.breached, false);
  assert.equal(bomb.collapsed, false);
}

// 2a. Wrecking-Ball Rip-Through (Level 2)
bomb.loadStage(1);
assert.equal(bomb.spec.mechanic, "wrecking-ball");
bomb.onShot({ speed: 0.85, direction: 0, loft: 0.08 });
assert(stepUntil(bomb, () => bomb.phase === "ready" || bomb.phase === "stageClear"), "Wrecking-Ball shot should settle");
assert(bomb.destroyedCount >= 12, "Wrecking-Ball must rip through multiple voxel walls (got " + bomb.destroyedCount + ")");

// Switching after a hit must not bring destroyed walls back.
const profile = await import("../src/core/playerProfile.ts");
const original = profile.getPlayerProfile();
const damaged = bomb.spec;
const destroyed = bomb.destroyedCount;
const taken = bomb.shotsTaken;
profile.togglePlayerProfile();
assert.equal(bomb.spec,damaged);
assert.equal(bomb.destroyedCount,destroyed);
assert.equal(bomb.shotsTaken,taken);
profile.setPlayerProfile(original);

// The next seat is already active when the previous shot enters the game.
const party = await import("../src/core/party.ts");
const roster = await import("../src/modes/fantasy/course/roundSetup.ts");
const prior = roster.getRoundSetup().players;
party.setPartyCount(2);
party.resetParty();
roster.setRoundPlayer(0,{assist:1});
roster.setRoundPlayer(1,{assist:3});
for(const kids of [false,true]) {
  bomb.loadStage(1);
  party.partyShot();
  bomb.onShot({ speed:.85,direction:0,loft:.08 });
  party.partyShotDelivered();
  assert.equal(bomb.shotKids,kids);
  assert.equal(bomb.spec.targetScale,1.2,"shared geometry regardless of seat");
  profile.togglePlayerProfile();
  assert.equal(bomb.shotKids,kids);
  assert.equal(bomb.phase,"flight");
  assert(stepUntil(bomb,()=>bomb.phase==="ready"||bomb.phase==="stageClear"));
}
// A weak, straight junior swing must reach a gameplay target on every
// level. No click coordinates or synthetic impacts supply the distance.
party.setPartyCount(1);
party.resetParty();
roster.setRoundPlayer(0, { assist: 3 });
for (let i = 0; i < BOMB_LEVELS.length; i++) {
  bomb.loadStage(i);
  bomb.onShot({ speed: .1, direction: 0, loft: .04 });
  assert.equal(bomb.shotKids, true);
  assert(stepUntil(bomb, () => bomb.lastShotHitSomething, 360), "Junior fell short in Bomb " + (i + 1));
}
prior.forEach((p,i)=>roster.setRoundPlayer(i,p));
party.setPartyCount(1);
party.resetParty();

// 2b. Signature Level 19: 500 Mobs Blast Arena!
bomb.loadStage(18);
assert.equal(bomb.spec.mechanic, "mobs-blast-500");
assert.equal(bomb.spec.mobs.length, 500, "Level 19 must spawn exactly 500 voxel mobs");
assert.ok(bomb.spec.mobs.every(m => m.homeZ <= bomb.spec.targetPos[2] || Math.abs(m.homeX) >= 5.5),
  "The central approach must stay clear of the crowd");
assert.ok(bomb.spec.terrainChunks.some(c => c.id.includes("_stands")));
assert.ok(bomb.chargeRing.visible && bomb.chargeRing.position.y > .6);
assert.equal(bomb.mobBodyMesh.count, 500);
assert.equal(bomb.mobHeadMesh.count, 500);
bomb.onShot({ speed: 0.62, direction: 0, loft: 0.24 });
assert(stepUntil(bomb, () => bomb.phase === "charging", 400), "Ball landing in 500-Mobs Arena must enter charging phase");
assert(stepUntil(bomb, () => bomb.phase === "detonating", 150), "Charging must detonate and blast all 500 mobs");
assert.equal(bomb.mobsBlasted, 500, "All 500 mobs must be launched sky-high!");
assert.ok(bomb.debrisMesh.count > 0 && !bomb.debrisMesh.frustumCulled,
  "An initially empty instance pool must remain renderable after the blast");
assert.ok(bomb.chargeRing.visible);
assert.ok(bomb.impactFlash.visible);
const mobFrame = bomb.hqFrame();
assert(mobFrame.voxel?.explosions?.some((e) => e.kind === "mob"), "HQ frame must emit native 500-mob blast event");

assert(stepUntil(bomb, () => !bomb.impactFlash.visible, 30));
assert.ok(bomb.chargeRing.visible, "The ground wave must outlast the flash");
assert(stepUntil(bomb, () => !bomb.chargeRing.visible, 22));
for (const x of [0, 4]) {
  bomb.loadStage(18);
  const pad = bomb.spec.voxels.find(v => v.tag === "festival-pad");
  const z = pad.z;
  assert.deepEqual(bomb.markerTarget(), [pad.x,.72,z]);
  bomb.onShot({ speed:.7, direction:0, loft:.16, landAt:{x,y:2.5,z} });
  assert(stepUntil(bomb, () => bomb.phase === "charging", 400));
  assert.ok(bomb.chargeShadow.visible);
  assert.ok(Math.hypot(bomb.chargePos[0]-x, bomb.chargePos[2]-z) < .4,
    "The charge must stay on the selected part of the pad");
  assert(stepUntil(bomb, () => bomb.phase === "detonating", 150));
}

// 2c. Signature Level 20: 500 TNT Globe Apocalypse!
bomb.loadStage(19);
assert.equal(bomb.spec.mechanic, "tnt-globe-500");
assert.equal(bomb.impactFlash.visible, false);
assert.equal(bomb.chargeShadow.visible, false);
assert.equal(bomb.chargeRing.visible, false, "No stale arena wave on the planet");
assert.equal(bomb.debrisMesh.count, 0);
const tntBlocks = bomb.spec.voxels.filter((v) => (v.flags & VOXEL_FLAG_TNT) !== 0).length;
assert(tntBlocks >= 500, "Level 20 must have >= 500 TNT blocks on the globe (got " + tntBlocks + ")");
bomb.onShot({ speed: 0.68, direction: 0, loft: 0.42 });
assert(stepUntil(bomb, () => bomb.phase === "detonating", 400), "Striking the 500-TNT Globe must trigger detonation");
assert(stepUntil(bomb, () => bomb.phase === "stageClear" || bomb.phase === "ready", 600), "500-TNT cascade should complete");
assert(bomb.destroyedCount >= 400, "500-TNT Globe cascade should destroy >= 400 blocks (got " + bomb.destroyedCount + ")");

const tntGlobeDestroyed = bomb.destroyedCount;

// A rendered stage must leave the scene immediately, while its materials
// stay alive until the first replacement draw can reuse their programs.
{
  const light = () => bomb.worldGroup.children.filter(o => o.isPointLight).map(o => o.intensity);
  const old = () => bomb.instancedByMat.values().next().value.mesh;
  bomb.loadStage(0);
  assert.deepEqual(light(), [22]);
  bomb.render({ render: noop });
  const cabin = old();
  let disposed = 0;
  cabin.material.addEventListener("dispose", () => disposed++);
  bomb.loadStage(1);
  assert.deepEqual(light(), [0]);
  assert.equal(bomb.scene.getObjectById(cabin.id), undefined);
  bomb.render({ render: () => assert.equal(disposed, 0) });
  assert.equal(disposed, 1);
  const walls = old();
  walls.material.addEventListener("dispose", () => disposed++);
  bomb.loadStage(2);
  assert.equal(disposed, 1);
  bomb.loadStage(3); // skip the unrendered stage
  assert.equal(disposed, 2);
  assert.equal(bomb.retiredBomb, undefined);
  bomb.render({ render: noop });
  const village = old();
  village.material.addEventListener("dispose", () => disposed++);
  bomb.loadStage(4);
  bomb.dispose();
  assert.equal(disposed, 3, "exit before the next draw releases the retired stage");
}

// 3. Blockkaos Range — all 5 switchable adult-friendly driving ranges
assert.equal(RANGE_MODES.length, 5, "Range must have 5 switchable modes");
const range = new BlockkaosTrilogyMode(audio, ctx, "range", "blockkaos-range");
startOpening(range);
checkOpeningView(range);
const target = tag => range.spec.voxels.find(v => v.alive && v.tag === tag);
impact(range,target("banner-50-bull"));
assert.equal(range.combo,1);
impact(range,target("banner-50"));
assert.equal(range.shotBanners.size,1);
impact(range,target("banner-75-bull"));
assert.equal(range.shotBanners.size,2);
assert.equal(range.combo,1);
range.shotBanners.clear();
range.finishShot();
assert.equal(range.combo,0);
assert.equal(range.spec.mechanic, "range-aerial");
range.loadStage(0);
assert.equal(range.spec.mechanic, "range-classic");
// A partner's misses must not redirect your swing, and a partner's
// success must not consume the assistance you earned. Isolate the landing
// from the flight to test both the actual launch yaw and green scoring.
party.setPartyCount(2);
party.resetParty();
roster.setRoundPlayer(0, { assist: 3 });
roster.setRoundPlayer(1, { assist: 3 });
const playRange = (onGreen) => {
  party.partyShot();
  range.onShot({ speed: .65, direction: .6, loft: .2 });
  party.partyShotDelivered();
  const yaw = Math.atan2(range.ballState.vx, -range.ballState.vz);
  const flag = range.spec.greens[0];
  const before = range.score;
  range.ballState.x = onGreen ? flag.x : 400;
  range.ballState.z = onGreen ? flag.z : -400;
  range.finishShot();
  assert.equal(range.score > before, onGreen);
  range.resetBallToTee();
  return yaw;
};
const unassisted = playRange(false);
assert.equal(playRange(false), unassisted);
assert.equal(playRange(false), unassisted, "one miss per seat is not a two-shot streak");
assert.equal(playRange(true), unassisted);
assert.equal(range.missStreak, 0, "a scored green is a hit even without voxel contact");
assert.ok(Math.abs(playRange(true) - unassisted) > .05, "seat one still receives help after two personal misses");
assert.equal(playRange(false), unassisted, "seat two hit the green and should have no nudge");
assert.equal(playRange(false), unassisted, "seat one also hit the green and should have no nudge");
range.loadStage(0);
assert.equal(range.missStreak, 0);
prior.forEach((p,i)=>roster.setRoundPlayer(i,p));
party.setPartyCount(1);
party.resetParty();
for (let i = 0; i < RANGE_MODES.length; i++) {
  range.loadStage(i);
  assert(range.spec.voxels.length > 60, "Range mode " + i + " must have voxels");
}
// Verify Zombie Range has advancing zombies
range.loadStage(2);
assert.equal(range.spec.mechanic, "range-zombie");
assert(range.spec.mobs.length >= 40, "Zombie Range must have advancing zombie horde");
const z0Before = range.spec.mobs[0].z;
for (let f = 0; f < 60; f++) range.update(1 / 60);
assert(range.spec.mobs[0].z > z0Before, "Zombies must advance toward the tee");

// Verify Scattered Greens has 7 greens
range.loadStage(3);
assert.equal(range.spec.mechanic, "range-greens");
assert.equal(range.spec.greens.length, 7, "Scattered Greens must have 7 distinct target greens");

console.log(JSON.stringify({
  ok: true,
  storyStages: STORY_STAGES.length,
  bombLevels: BOMB_LEVELS.length,
  rangeModes: RANGE_MODES.length,
  tntGlobeBlocks: tntBlocks,
  tntGlobeDestroyed,
  mobsArenaCount: 500,
}, null, 2));

