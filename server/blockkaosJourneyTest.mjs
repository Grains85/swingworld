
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

function assertCentred(m) {
  m.camera.updateMatrixWorld();
  const ball = m.camera.position.clone().set(...m.spec.teePos).project(m.camera);
  assert.ok(Math.abs(ball.x) < .015 && ball.y > -.85 && ball.y < -.55, "tee framing " + ball.toArray());
}

setPlayerProfile("adult");

// A skipped stage may still deliver its message. It must not replace the
// current preview, and a damaged stage must never be reused after restart.
{
  const { buildBombScene } = await import("../src/modes/arena/blockkaos/bombLevels.ts");
  const { prepareChunkSurfaces, terrainTransfers } = await import("../src/modes/arena/blockkaos/voxelChunkMesher.ts");
  const jobs = [];
  const previous = globalThis.Worker;
  globalThis.Worker = class {
    postMessage(index) { this.index = index; jobs.push(this); }
    terminate() { this.stopped = true; }
  };
  const bomb = new BlockkaosTrilogyMode(audio, ctx, "bomb", "blockkaos-bomb");
  try {
    bomb.start();
    assert.equal(jobs[0].index, 1);
    bomb.loadStage(17);
    assert.ok(jobs[0].stopped);
    assert.equal(jobs[1].index, 18);
    const spec = buildBombScene(18);
    const surfaces = prepareChunkSurfaces(spec.terrainChunks);
    const data = structuredClone({spec, surfaces}, {transfer:terrainTransfers(spec.terrainChunks, surfaces)});
    jobs[1].onmessage({data});
    jobs[0].onmessage({data:{spec:{stageIndex:1}}});
    bomb.loadStage(18);
    assert.equal(bomb.spec, data.spec);
    assert.equal(bomb.spec.mobs.length, 500);
    const key = bomb.hqKey();
    const packet = bomb.hqHole();
    bomb.spec.mobs[0].alive = false;
    bomb.loadStage(18, true);
    assert.ok(bomb.spec.mobs[0].alive);
    const { encodeVoxelPacket } = await import("../src/modes/arena/blockkaos/voxelPacket.ts");
    assert.equal(Buffer.compare(Buffer.from(packet), Buffer.from(encodeVoxelPacket(key, bomb.spec))), 0);
    bomb.loadStage(19);
    assert.equal(jobs.at(-1).index, 0);
    jobs.at(-1).onerror();
    assert.ok(jobs.at(-1).stopped);

    // Skip a cold map before its worker finishes. Only the last request
    // can change the scene, even after input or a late worker response.
    bomb.prevStage();
    const skipped = jobs.at(-1);
    assert.equal(skipped.index, 18);
    assert.equal(bomb.stageIndex, 19);
    assert.deepEqual(bomb.gates(), { ready: false, shot: false });
    assert.equal(bomb.consumeTransitionShot(), true);
    bomb.requestStage(7);
    assert.ok(skipped.stopped);
    skipped.onmessage({data});
    assert.equal(bomb.stageIndex, 19);
    const dam = buildBombScene(7);
    jobs.at(-1).onmessage({data: {spec: dam, surfaces: prepareChunkSurfaces(dam.terrainChunks)}});
    assert.equal(bomb.spec, dam);
    assert.equal(bomb.stageIndex, 7);
    assert.equal(bomb.consumeTransitionShot(), false);
    bomb.rebuild();
    const failed = jobs.at(-1);
    failed.onerror();
    assert.equal(bomb.stageIndex, 7);
    assert.notEqual(bomb.spec, dam, "worker failure rebuilds synchronously");
    bomb.prevStage();
    const abandoned = jobs.at(-1);
    bomb.stop();
    assert.ok(abandoned.stopped);
    abandoned.onmessage({data});
    assert.equal(bomb.stageIndex, 7);
  } finally {
    bomb.dispose();
    if (previous === undefined) delete globalThis.Worker;
    else globalThis.Worker = previous;
  }
}

// Both arcade modes must accept a real shot during construction.
for (const type of ["bomb","range"]) {
  const opening = new BlockkaosTrilogyMode(audio,ctx,type,"blockkaos-"+type);
  assert(opening.camera.position.y>30);
  structureFrame(opening,false);
  for(let i=0;i<34;i++) opening.update(1/60);
  const [x,y,z]=opening.spec.targetPos;
  opening.onShot({speed:.7,direction:0,loft:.16,landAt:{x,y,z}});
  assert.equal(opening.phase,"flight");
  structureFrame(opening,true);
  assert(!opening.hqFrame().voxel.moved);
  opening.dispose();
}
const cabin = stage("bomb", 0);
assertCentred(cabin);
assert.ok(cabin.spec.teePos[1] > .5, "tee above the terrain");
const tree = cabin.spec.voxels.find(v => v.tag === "tree" && v.z < -35 && v.y > 5);
assert.ok(tree);
cabin.onShot({ speed: .7, direction: 0, loft: .16, landAt: {x: tree.x, y: tree.y, z: tree.z} });
for (let i=0; i<620 && cabin.phase === "flight"; i++) cabin.update(1/60);
assert.ok(cabin.spec.voxels.some(v => v.tag === "tree" && !v.alive), "tree breaks on impact");
assert.equal(cabin.destructionPct, 0, "tree cannot clear the cabin");
assert.equal(cabin.phase, "ready");
const tee = cabin.hqFrame();
assert.ok(tee.ballR >= .021 && tee.ballR < .14, "standard golf ball at tee");
const wing = cabin.spec.voxels.find(v => v.tag === "lodge-balcony" && v.x < -7 && v.y > 6);
assert.ok(wing);
shoot(cabin, wing.x, wing.y, wing.z);
// A hit during staging must survive until Unreal acknowledges this level.
const { HqLink } = await import("../src/core/hq.ts");
const link = new HqLink(() => {});
const frames = [];
Object.assign(link, { source: cabin, phase: "showing", connected: true,
  sentKey: cabin.hqKey(), shownKey: "blockkaos/previous", send: frame => frames.push(frame) });
for (let i = 0; i < 30; i++) link.tick(cabin);
assert.equal(frames.length, 0);
link.shownKey = cabin.hqKey();
link.tick(cabin);
assert.equal(frames.length, 1);
const damage = frames[0].voxel;
assert.ok(!cabin.hqFrame().voxel.explosions?.length, "breach delivered exactly once");
assert.equal(cabin.phase, "ready");
assert.equal(damage.collapse, false);
assert.equal(damage.explosions[0].kind, "breach");
assert.ok(damage.explosions[0].x < -5 && damage.removed.length > 0);
assert.ok(!wing.alive && cabin.destructionPct > 0);
assert.ok(cabin.spec.voxels.some(v => v.tag === "lodge-balcony" && v.x > 7 && v.alive));
assert.ok(cabin.spec.voxels.filter(v => v.tag === "lodge-tnt").every(v => v.alive));
for (let i=0; i<270; i++) cabin.update(1/60);
assert.equal(cabin.stageIndex, 0);
assert.equal(wing.alive, false);
shoot(cabin, ...cabin.spec.targetPos);
assert.equal(cabin.hqFrame().voxel.collapse, true);
assert.equal(cabin.phase, "stageClear", "first collapse wins");
for (let i=0; i<270; i++) cabin.update(1/60);
assert.equal(cabin.stageIndex, 1, "next building arrives automatically");
// A key change while a large demolition is queued must send each
// removal once, including damage no longer in the outgoing queue.
const dead = cabin.spec.voxels;
assert.ok(dead.length > 1300);
for (let i = 0; i < 1300; i++) dead[i].alive = false;
cabin.hqRemovedQueue = Array.from({length: 1200}, (_, i) => i);
const expected = dead.flatMap((v, i) => v.alive ? [] : [i]);
const received = [];
for (let batch = 0; batch < Math.ceil(expected.length / 600); batch++) {
  const part = cabin.hqFrame().voxel.removed;
  assert.ok(part.length <= 600);
  received.push(...part);
}
assert.deepEqual(received, expected);
assert.equal(cabin.hqFrame().voxel.removed, undefined);
cabin.dispose();
for (const n of [0, 3]) {
  const range = stage("range", n);
  assertCentred(range);
  assert.equal(range.assembly.length,range.spec.greens.length*4,"each green assembles its surface, centre, pole and flag");
  assert.equal(range.spec.greens.length, n === 0 ? 5 : 7);
  for (const g of range.spec.greens) {
    shoot(range, g.x, g.y + 0.66, g.z);
    assert.ok(Math.abs(range.lastCarryM - Math.hypot(g.x, g.z)) < 0.5, g.name);
    assert.equal(range.phase, "ready");
  }
  range.dispose();
}
// A normal pointer rotates the spectator view, keeps the ball on tee and
// sends a straight hardware shot down the chosen line. Shift stays with Game.
const aimed = stage("range", 0);
aimed.resize(1920,1080);
const ev = {button:0, clientX:1260, clientY:604, currentTarget:{getBoundingClientRect:()=>({left:0,top:0,width:1920,height:1080})}};
assert.equal(aimed.onCanvasPointer({...ev,shiftKey:true}), false);
assert.equal(aimed.onCanvasPointer(ev), true);
const clicked = aimed.aimYaw;
aimed.onKeyDown("ArrowLeft");
const axis = aimed.aimYaw;
assert.ok(axis < clicked);
const [ax, , az] = aimed.hqFrame().voxel.aim;
assert.ok(Math.abs(Math.atan2(ax-aimed.spec.teePos[0], aimed.spec.teePos[2]-az)-axis)<1e-6);
assert.ok(axis > .01);
for(let f=0;f<90;f++) aimed.update(1/60);
assertCentred(aimed);
assert.equal(aimed.shotsTaken,0);
assert.deepEqual(aimed.hqFrame().voxel.aim,aimed.rangeAim);
aimed.onShot({speed:.67,loft:.12,direction:0});
assert.ok(Math.abs(Math.atan2(aimed.ballState.vx,-aimed.ballState.vz)-axis)<1e-6);
aimed.dispose();

const zombies = stage("range", 2);
const [zx, zy, zz] = zombies.hqFrame().voxel.aim;
assert.ok(zombies.spec.mobs.some(m => m.alive && !m.blasted && m.x === zx && m.z === zz && zy === m.y + 1.1 * m.scale));
zombies.dispose();

for (const [index, tag] of [[1, "wall-0"], [16, "mill"]]) {
  const level = stage("bomb", index);
  const [x, y, z] = level.hqFrame().voxel.aim;
  const front = level.spec.voxels.filter(v => v.tag === tag && v.y === y && v.z === z);
  assert.ok(front.length && Math.abs(front.reduce((sum, v) => sum + v.x, 0) / front.length - x) < .001, tag);
  level.dispose();
}

const towers = stage("bomb", 2);
const [tx, ty, tz] = towers.spec.targetPos;
assert.ok(towers.spec.voxels.some(v => v.tag === "domino-2" && v.x === tx && v.y === ty && v.z === tz));
towers.onShot({ speed: .7, direction: 0, loft: .16, landAt: {x: tx, y: ty, z: tz} });
for (let frame = 0; frame < 120 && towers.phase === "flight"; frame++) towers.update(1 / 60);
assert.equal(towers.phase, "stageClear", "front tower charge hit within two seconds");
assert.equal(towers.hqFrame().ballR,0,"consumed ball disappears in HQ");
assert.equal(towers.ballMesh.visible,false,"no frozen web ball in the rubble");
towers.loadStage(3);
assert(towers.hqFrame().ballR>0 && towers.ballMesh.visible);
towers.dispose();

const aerial = stage("range", 1);
shoot(aerial, ...aerial.spec.targetPos);
assert.ok(aerial.spec.voxels.some(v => v.tag === "banner-50-bull" && !v.alive));
assert.ok(aerial.calloutText.includes("+300"));
aerial.dispose();

// Shared maps must not assemble scenery from the next or previous objective.
{
  const valley = stage("story",0);
  valley.gateTime = 0;
  valley.prepareAssembly();
  structureFrame(valley,false);
  valley.onKeyDown("Enter");
  structureFrame(valley,true);
  for (const n of [1,2,3]) {
    valley.nextStage();
    assert.equal(valley.stageIndex,n);
    structureFrame(valley,false);
    for(let i=0;i<335;i++) valley.update(1/60);
    structureFrame(valley,true);
  }
  valley.dispose();
}

const mine = stage("story", 3);
assertCentred(mine);
const initialScene = mine.hqKey();
const cart = mine.spec.voxels.findIndex(v=>v.tag==="ore-cart");
function cartX() {
  const moved = mine.hqFrame().voxel.moved ?? [];
  for(let i=0;i<moved.length;i+=8) if(moved[i]===cart) return moved[i+1];
}
assert.equal(cartX(),-19);
for (const x of [-11, 11]) {
  shoot(mine, x, 8.5, -48);
  for (let i = 0; i < 620 && mine.phase === "flight"; i++) mine.update(1 / 60);
}
assert.ok(mine.storyQuestProgress.region2.stage0Done);
assert.equal(cartX(),undefined,"cart stays parked until victory");
for(let i=0;i<120;i++) mine.update(1/60);
assert(Math.abs(cartX())<2,"cart passes centre of bridge");
for(let i=0;i<118;i++) mine.update(1/60);
assert.equal(cartX(),19);
assert(!mine.spec.voxels.some(v=>v.alive && v.tag?.startsWith("r2-switch")));
assert.equal(mine.phase, "stageClear");
for (const n of [4, 5, 6]) {
  mine.nextStage();
  assert.equal(mine.stageIndex, n);
  assert.equal(mine.hqResidentKey(), n < 6 ? initialScene : null, "keep quarry resident until crossing chapters");
  assert.ok(mine.travelDuration > 0);
  const start = mine.camera.position.clone();
  structureFrame(mine,false);
  for (let i = 0; i < 330; i++) mine.update(1 / 60);
  assert.equal(mine.travelTimer, mine.travelDuration);
  assert.ok(mine.camera.position.distanceTo(start) > 5);
  structureFrame(mine,true);
  if (n === 6) { clearLandmark(mine); break; }
  const shots = n === 4 ? 3 : 4;
  mine.hqFrame(); // consume the newly loaded scene

  for (let shot = 1; shot <= shots; shot++) {
    shoot(mine, ...mine.spec.targetPos);
    for (let i = 0; i < 620 && mine.phase === "flight"; i++) mine.update(1 / 60);
    if (n===4) {
      const moved = mine.hqFrame().voxel.moved ?? [];
      const key = ["magenta","cyan","gold"][shot-1];
      assert.equal(moved.length,5*8,"one jewel lights per hit");
      for(let i=0;i<moved.length;i+=8) {
        assert.equal(mine.spec.voxels[moved[i]].tag,"vault-r2-pillar-"+key);
        assert(moved[i+3]>-191);
      }
    }
    if (n===5) {
      assert.equal(mine.storyQuestProgress.region2.golemCoreHits, Math.max(0,shot-2));
      if (shot<4) {
        for(let i=0;i<30;i++) mine.update(1/60);
        const moved = mine.hqFrame().voxel.moved ?? [];
        assert.equal(moved.length,8*(shot===3 ? 5 : 3));
        for(let i=0;i<moved.length;i+=8) {
          const part = mine.spec.voxels[moved[i]];
          if (shot===3) {
            assert.equal(part.tag,"golem-crack");
            assert(moved[i+3]>-291);
          } else {
            assert.equal(part.tag,"golem-shield");
            assert.equal(Math.sign(moved[i+1]),shot===1 ? -1 : 1);
          }
        }
        assert.equal(mine.hqFrame().voxel.moved,undefined);
      }
    }
    assert.equal(mine.phase, shot === shots ? "stageClear" : "ready", "stage " + n + " shot " + shot);
  }
  if (n===4) {
    for(let i=0;i<215;i++) mine.update(1/60);
    const moved = mine.hqFrame().voxel.moved ?? [];
    assert(moved.length>0);
    for(let i=0;i<moved.length;i+=8) {
      const part = mine.spec.voxels[moved[i]];
      assert(moved[i+2]+part.sy/2<9,"gate clears opening");
    }
  }
}
function clearLandmark(mode) {
  for (let shot=0; shot<mode.spec.parShots && mode.phase==="ready"; shot++) {
    const [x,y,z] = mode.spec.targetPos;
    assert(mode.spec.voxels.some(v => v.alive && v.x===x && v.y===y && v.z===z), "aim at a live block");
    const forge = mode.spec.stageId === "act5-lava-bridge";
    if (forge) {
      assert.equal(x,shot===0 ? -16 : 16,"aim follows the surviving tower charge");
      assert.equal(z,-71);
    }
    const keep = mode.spec.stageId === "act5-dragon-ramparts";
    if (keep) assert.equal(z,shot===0 ? -54.8 : -77.6);
    const before = mode.destroyedCount;
    mode.onShot({speed:.7, direction:0, loft:.16, landAt:{x,y,z}});
    for (let i=0; i<620 && mode.phase==="flight"; i++) mode.update(1/60);
    if (forge) {
      assert.equal(mode.phase,shot===0 ? "ready" : "stageClear");
      for (let frame=0;frame<65;frame++) mode.update(1/60);
      const moved = mode.hqFrame().voxel.moved ?? [];
      assert.equal(moved.length,24*8,"only the defeated tower extinguishes its flames");
      for(let j=0;j<moved.length;j+=8) {
        const part = mode.spec.voxels[moved[j]];
        assert.equal(part.tag,"forge-fire");
        assert.equal(Math.sign(part.x),Math.sign(x));
        assert(moved[j+2]<0);
      }
    }
    if (keep && shot===0) {
      assert.equal(mode.phase,"ready");
      assert(mode.spec.voxels.filter(v=>v.tag==="bastion").every(v=>v.alive),"lock consumes the shot");
      for(let i=0;i<60;i++) mode.update(1/60);
      const moved=mode.hqFrame().voxel.moved ?? [];
      const bars=[];
      for(let j=0;j<moved.length;j+=8) {
        const v=mode.spec.voxels[moved[j]];
        if(v.tag==="portcullis") bars.push(moved[j+2]);
      }
      assert.equal(bars.length,27);
      assert(bars.every(y=>y<0),"gate disappears below the road");
    }
    if (keep && shot===1) assert(mode.spec.mobs.every(m=>!m.alive || m.blasted),"legion scattered");
    assert(mode.destroyedCount > before, mode.spec.stageId + " marked shot must damage the structure");
  }
  assert.equal(mode.phase,"stageClear",mode.spec.stageId + " can be cleared within par");
}

function structureFrame(mode, settled, previous = []) {
  const moved = mode.hqFrame().voxel.moved ?? [];
  const parts = new Set(mode.assembly.map(part=>part.i));
  assert(parts.size > 0,mode.spec.stageId+" has a landmark to build");
  const other = [];
  for(let j=0;j<moved.length;j+=8) {
    const v=mode.spec.voxels[moved[j]];
    if(!parts.delete(moved[j])) other.push(...moved.slice(j,j+8));
    else if(settled) {
      assert.equal(moved[j+2],Math.round(v.y*100)/100);
      assert.equal(moved[j+1],Math.round(v.x*100)/100);
      assert.equal(Math.abs(moved[j+4]),0);
    } else assert(moved[j+2]>v.y+30);
  }
  // HQ sends only changed transforms. Earlier courses may already be at rest.
  for(let j=0;j<previous.length;j+=8) {
    if(!parts.delete(previous[j])) continue;
    const v=mode.spec.voxels[previous[j]];
    assert.equal(previous[j+2],Math.round(v.y*100)/100);
    assert.equal(previous[j+1],Math.round(v.x*100)/100);
    assert.equal(Math.abs(previous[j+4]),0);
  }
  assert.equal(parts.size,0);
  return other;
}

{
  const fast=stage("story",12);
  fast.nextStage();
  structureFrame(fast,false);
  for(let i=0;i<60;i++) fast.update(1/60);
  const [x,y,z]=fast.spec.targetPos;
  fast.onShot({speed:.7,direction:0,loft:.16,landAt:{x,y,z}});
  assert.equal(fast.phase,"flight");
  structureFrame(fast,true);
  assert(!fast.hqFrame().voxel.moved);
}

// Exercise every remaining stage in order. Separate worlds must open on
// the new landmark, and settle behind the ball without consuming a shot.
for (let n=7; n<mine.spec.stageCount; n++) {
  mine.nextStage();
  assert.equal(mine.stageIndex,n);
  assert(mine.camera.position.y > 30);
  const previous = mine.camera.position.clone();
  const arm = mine.spec.voxels.findIndex(v=>v.tag==="boss" && v.x>5.5);
  function armPose() {
    const moved = mine.hqFrame().voxel.moved ?? [];
    for(let i=0;i<moved.length;i+=8) if(moved[i]===arm) return moved.slice(i,i+8);
  }
  if(n!==12 && n!==13 && n!==11) structureFrame(mine,false);
  if(n===13) {
    const moved=structureFrame(mine,false);
    assert.equal(moved.length,28*8);
    assert(moved.every((v,i)=>i%8!==2 || v>15),"portcullis starts raised");
  }
  if(n===12) {
    const moved=structureFrame(mine,false);
    assert.equal(moved.length,48*8);
    assert(moved.every((v,i)=>i%8!==2 || v<0),"road clear before ignition");
  }
  if(n===11) {
    assert(arm>=0);
    assert(armPose()[2]<0,"colossus starts below sand");
  }
  let midFlight;
  for (let i=0;i<330;i++) {
    if(n===13 && i===135) {
      const moved=mine.hqFrame().voxel.moved;
      midFlight=moved;
      let landed=0, falling=0;
      for(let j=0;j<moved.length;j+=8) {
        const v=mine.spec.voxels[moved[j]];
        if(v.tag!=="rampart") continue;
        if(v.y<4 && Math.abs(moved[j+2]-v.y)<.01) landed++;
        if(v.y>10 && moved[j+2]>v.y+1) falling++;
      }
      assert(landed && falling,"tower foundations settle before the crown");
    }
    if(n===11 && i===203) assert(armPose()[4]>1.8,"arms rise during flyover");
    mine.update(1/60);
    assert(mine.camera.position.distanceTo(previous)<.8, "continuous arrival at stage "+n);
    previous.copy(mine.camera.position);
  }
  assert.equal(mine.travelTimer,mine.travelDuration);
  assert.equal(mine.shotsTaken,0);
  assertCentred(mine);
  if(n!==12 && n!==13 && n!==11) structureFrame(mine,true);
  if(n===11) {
    const pose=armPose();
    assert.equal(pose[4],0);
    assert(Math.abs(pose[2]-mine.spec.voxels[arm].y)<.01,"arm returns to collision pose");
    assert.equal(armPose(),undefined);
  }
  if(n===12) {
    const moved=structureFrame(mine,true);
    assert.equal(moved.length,48*8);
    assert(moved.every((v,i)=>i%8!==2 || v>0),"fire blocks the road");
    assert(!mine.hqFrame().voxel.moved,"static fire sends no duplicate transforms");
  }
  if(n===13) {
    const moved=structureFrame(mine,true,midFlight);
    assert.equal(moved.length,28*8);
    for(let i=0;i<moved.length;i+=8)
      assert(Math.abs(moved[i+2]-mine.spec.voxels[moved[i]].y)<.01,"portcullis closes before play");
    assert(!mine.hqFrame().voxel.moved);
  }
  clearLandmark(mine);
  if(n===11) {
    for(let i=0;i<120;i++) mine.update(1/60);
    assert(mine.hqFrame().voxel.moved?.some((v,i)=>i%8===2 && v<0),"colossus sinks after victory");
  }
}
// A returning player who closed the game after the penultimate win
// must see the final landmark, not the first one after the quarry.
const quest = await import("../src/modes/arena/blockkaos/storyQuest.ts");
const storage = Object.getOwnPropertyDescriptor(globalThis, "localStorage");
const saves = new Map();
Object.defineProperty(globalThis, "localStorage", { configurable:true, value:{
  getItem:key => saves.get(key), setItem:(key, value) => saves.set(key,value),
}});
try {
  const progress = mine.storyQuestProgress;
  Object.assign(progress.region1,{bellRung:true,tntLeft:true,tntRight:true,bossDefeated:true});
  quest.saveStoryQuestProgress(progress);
  const resumed = new BlockkaosTrilogyMode(audio, ctx, "story", "blockkaos-story");
  assert.equal(resumed.stageIndex,14);
  assert(resumed.travelDuration > 0 && resumed.camera.position.y > 30);
  const wing = resumed.spec.voxels.findIndex(v=>v.tag==="dragon-wing");
  assert(wing>=0);
  function wingAngle() {
    const moved = resumed.hqFrame().voxel.moved ?? [];
    for (let k=0;k<moved.length;k+=8) if (moved[k]===wing) return moved[k+4];
  }
  for (let i=0;i<330;i++) {
    resumed.update(1/60);
    if(i===70) assert(Math.abs(wingAngle())>.05,"wing flaps during entry");
  }
  assert.equal(wingAngle(),0,"wing returns to collision pose");
  assert.equal(wingAngle(),undefined,"no repeated wing packets at rest");
  assertCentred(resumed);
  assert.equal(resumed.shotsTaken,0);
  const xp = resumed.storyQuestProgress.xp;
  clearLandmark(resumed);
  for (let i=0;i<60;i++) resumed.update(1/60);
  assert(resumed.hqFrame().voxel.moved?.some((v,i)=>i%8===2 && v<0),"dragon falls on victory");
  for (let i=60;i<345;i++) resumed.update(1/60);
  assert.equal(resumed.stageIndex,0);
  const replay = quest.loadStoryQuestProgress();
  assert.equal(replay.region1.bellRung,false);
  assert.equal(replay.region2.stage2Done,false);
  assert.equal(replay.nextLandmarkId,undefined);
  assert.equal(replay.xp,xp);
  resumed.dispose();
  quest.resetStoryQuestProgress();
  assert.equal(quest.loadStoryQuestProgress().nextLandmarkId,undefined);
} finally {
  if (storage) Object.defineProperty(globalThis,"localStorage",storage);
  else delete globalThis.localStorage;
}
mine.dispose();
setPlayerProfile("kids");
for (const index of [12,13,14]) {
  const junior = stage("story",index);
  for (let shot=0;shot<junior.spec.parShots && junior.phase==="ready";shot++) {
    junior.onShot({speed:.35, direction:0, loft:.08});
    for(let i=0;i<900 && junior.phase==="flight";i++) junior.update(1/60);
  }
  assert.equal(junior.phase,"stageClear","short straight junior swings reach "+junior.spec.stageId);
  junior.dispose();
}
setPlayerProfile("adult");
console.log("12 raised greens, both switches, three pillars, two shoulders, two heart shots, spectator camera and nine later Story landmarks OK");
