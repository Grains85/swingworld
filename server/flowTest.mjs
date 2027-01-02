import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { registerHooks } from "node:module";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { SwingBus } from "../src/core/events.ts";
import { parseRoundDocument } from "./gsproParse.ts";
import { readDirection, speedFromShot } from "./direction.ts";
import { launchFromPath } from "../src/physics/launch.ts";

registerHooks({resolve(id, context, next) {
  return next(id.startsWith(".") && !/\.\w+$/.test(id) ? id + ".ts" : id, context);
}});
const { getPlayerProfile, setPlayerProfile, syncProfileDom } = await import("../src/core/playerProfile.ts");
assert.equal(getPlayerProfile(), "kids", "Global default player profile must be kids");
// A saved junior profile must not move menu controls or change the course HUD.
globalThis.document = {body:{dataset:{}}, documentElement:{dataset:{}}};
for (const modeKind of ["menu", "golf", "minigame", "blockkaos"]) {
  document.body.dataset.modeKind = modeKind;
  syncProfileDom();
  assert.equal(document.body.dataset.profile, "adult");
  assert.equal(document.documentElement.dataset.profile, document.body.dataset.profile);
  assert.equal(getPlayerProfile(), "kids");
}
delete globalThis.document;
setPlayerProfile("adult");
const { getCardArtUrl, getLoadingArtUrl, getBackdropUrl } = await import("../src/ui/menuArtwork.ts");
const { ACTIVE_GAME_IDS } = await import("../src/catalog/games.ts");
const { COURSE_DEFAULT_LOOK } = await import("../src/modes/fantasy/course/golfLaunchOptions.ts");
const art = new Set();
for (const id of [...ACTIVE_GAME_IDS, "world", "blocks", "sports", "robot-zombie", "pony-world", "fantasy-golf", "bandy", "hockey"]) {
  const card = getCardArtUrl(id);
  assert.match(card, /^\/assets\/covers\//);
  assert.notEqual(card, getLoadingArtUrl(id));
  art.add(card);
  art.add(getBackdropUrl(id));
  assert.equal(getBackdropUrl(id), card);
  art.add(getLoadingArtUrl(id));
}
for (const course of Object.keys(COURSE_DEFAULT_LOOK)) {
  if (course === "driving-range") continue;
  for (const style of ["summer", "autumn", "block", "cartoon"]) {
    const url = getLoadingArtUrl(course, style);
    assert.equal(url, "/assets/play/" + course + "-" + style + ".webp");
    art.add(url);
    if (style === "block" || style === "cartoon") {
      const holes = Array.from({ length: 18 }, (_, i) => getLoadingArtUrl(course, style, i + 1));
      assert.equal(new Set(holes).size, 18);
      holes.forEach(path => art.add(path));
      assert.equal(getLoadingArtUrl(course, style, 19), url);
    }
  }
}
for (const url of art) {
  const data = await readFile(new URL("../public" + url, import.meta.url));
  assert.equal(data.toString("ascii", 8, 12), "WEBP", url);
}
const { qualifiesForHighlight, RobotHighlight } = await import("../src/modes/train/robotHighlight.ts");
assert(!qualifiesForHighlight("normal",7101,0));
for (const [effect,minimum,chance] of [["bomb",180,.15],["vortex",650,.5],["tnt",3000,.5]]) {
  assert(!qualifiesForHighlight(effect,minimum-1,0));
  assert(qualifiesForHighlight(effect,minimum,chance-.001));
  assert(!qualifiesForHighlight(effect,minimum,chance));
  const file = await readFile(new URL("../public/assets/robot-highlights/"+effect+".mp4",import.meta.url));
  assert.equal(file.toString("ascii",4,8),"ftyp");
}
// A failed decoder must leave no overlay or cooldown. A successful
// cinematic skips five stations and can never cover the next aim.
{
  const random=Math.random;
  const previous=globalThis.document;
  try {
    Math.random=()=>0;
    globalThis.document={getElementById:()=>({after:v=>{v.isConnected=true;}})};
    const h=new RobotHighlight();
    const clip={readyState:4, classList:{add(){}}, pause(){}, remove(){this.isConnected=false;}, removeAttribute(){},load(){}};
    h.effect="bomb";
    h.clip=clip;
    clip.play=async()=>{throw Error("unsupported");};
    h.reward("bomb",200);
    await new Promise(resolve=>setImmediate(resolve));
    assert(!clip.isConnected && !h.skip);
    h.clip=clip;
    clip.play=async()=>{};
    h.reward("bomb",200);
    await Promise.resolve();
    assert(clip.isConnected && h.skip===5);
    h.beforeAim();
    assert(!clip.isConnected);
    for(let i=4;i>=0;i--){
      h.prepare("tnt");
      assert.equal(h.skip,i);
      assert(!h.clip);
    }
  } finally { Math.random=random; globalThis.document=previous; }
}
const { robotEffect } = await import("../src/modes/train/robotEffect.ts");
assert.deepEqual([0,.02499,.025,.04999,.05,.24999,.25,.99999].map(robotEffect),
  ["tnt","tnt","vortex","vortex","bomb","bomb","normal","normal"]);
const { trajectory } = await import("../src/modes/train/trajectory.ts");
const { Vector3, Raycaster } = await import("three");
// Welding must preserve triangle order, UV seams and normals even when
// indexed figures share a material with a non-indexed decorative part.
{
  const {weld}=await import("../src/modes/shared/figureKit.ts");
  const {Group,Mesh,MeshStandardMaterial,SphereGeometry,BoxGeometry}=await import("three");
  const mat=new MeshStandardMaterial(), group=new Group();
  const expected={position:[],normal:[],uv:[]};
  for(const geo of [new SphereGeometry(.5,20,14),new BoxGeometry().toNonIndexed()]){
    const mesh=new Mesh(geo,mat);
    mesh.position.set(group.children.length,.3,-1);
    mesh.rotation.x=.25;
    mesh.scale.set(1,2,.8);
    mesh.updateMatrix();
    group.add(mesh);
    const expanded=(geo.index ? geo.toNonIndexed() : geo.clone()).applyMatrix4(mesh.matrix);
    for(const key in expected) expected[key].push(...expanded.attributes[key].array);
  }
  weld(group);
  assert.equal(group.children.length,1);
  const merged=group.children[0].geometry;
  assert(merged.attributes.position.count < merged.index.count/2);
  const expanded=merged.toNonIndexed();
  for(const key in expected) assert.deepEqual([...expanded.attributes[key].array],expected[key]);
}
const testLaunch={ballSpeedMs:42,launchAngle:.25,backspinRpm:3200,sidespinRpm:800,direction:0};
const origin=new Vector3(0,.48,0);
const flight=trajectory(testLaunch,origin);
const reachOf=f=>Math.hypot(f.path.at(-1).x,f.path.at(-1).z);
const shortFlight=trajectory(testLaunch,origin,2);
const juniorFlight=trajectory(testLaunch,origin,2,true);
assert(reachOf(juniorFlight)>reachOf(shortFlight) && reachOf(juniorFlight)<=3*reachOf(shortFlight)+1e-6);
assert.equal(juniorFlight.stats.distance,2);
assert(reachOf(trajectory(testLaunch,origin,300,true))<=85+1e-6);
assert(juniorFlight.path.at(-1).x*shortFlight.path.at(-1).x>0);
const opposite=trajectory({...testLaunch,sidespinRpm:-800},origin);
assert.equal(flight.stats.measured,false);
assert.equal(flight.stats.gameDistance,flight.stats.distance*10);
assert(flight.path.at(-1).x*opposite.path.at(-1).x<0);
assert(flight.path.some((p,i,a)=>i>1 && p.y>a[i-1].y && a[i-1].y<a[i-2].y),"visible bounce");
assert(flight.path.at(-1).distanceTo(flight.path.at(-2))<flight.path[0].distanceTo(flight.path[1])*.05);
const rolling=trajectory({...testLaunch,ballSpeedMs:4.2,launchAngle:0},origin);
assert(rolling.path.every(p=>p.y===origin.y));
assert(Math.abs(rolling.stats.distance-6.4)<.1);
const { Swarm } = await import("../src/modes/train/Swarm.ts");
// Shared vertices must retain every triangle and each face's attributes.
function checkRobotGeometry(mesh, triangles) {
  const { index, attributes } = mesh.geometry;
  assert.equal(index.count, triangles * 3);
  assert.ok(attributes.position.count < index.count);
  for (const key of ["normal", "uv", "color"]) assert.equal(attributes[key].count, attributes.position.count);
  for (const i of index.array) assert.ok(i < attributes.position.count);
}
const swarm=new Swarm();
checkRobotGeometry(swarm.bots, 848);
checkRobotGeometry(swarm.distant, 112);
const cpuSwarm = new Swarm(true);
checkRobotGeometry(cpuSwarm.bots, 106);
cpuSwarm.setReducedDetail(true);
checkRobotGeometry(cpuSwarm.distant, 16);
const effects=swarm.effects;
{
  // Both specials have 25 of 1,000 equal probability intervals.
  const counts = { tnt:0, vortex:0, bomb:0, rainbow:0, normal:0 };
  for (let i=0;i<1000;i++) counts[robotEffect((i+.5)/1000)]++;
  assert.deepEqual(counts,{tnt:25,vortex:25,bomb:200,rainbow:50,normal:700});
  for (const [centre,steps] of [[new Vector3(0,.48,-45),84],[new Vector3(94,.48,-9),12]]) {
    swarm.reset(0,"fire");
    const actors=swarm.actors.slice(0,swarm.size);
    const distances=actors.map(a=>Math.hypot(a.pos.x-centre.x,a.pos.z-centre.z));
    assert(Math.max(...distances)>85);
    for(let i=0;i<steps;i++) swarm.pullIntoVortex(centre,i/steps,(i+1)/steps);
    assert(actors.every((a,i)=>Math.hypot(a.pos.x-centre.x,a.pos.z-centre.z)<=distances[i]*.00501));
    assert.equal(swarm.blast(centre,new Vector3(0,20,0),Infinity,true),swarm.size);
    assert.equal(swarm.waveRadius,0);
    assert(actors.every(a=>a.delay===0 && a.blown && a.life!==0));
    assert.equal(actors.filter(a=>a.life>0).length, Math.floor(swarm.size/32));
    assert.equal(swarm.blast(centre,new Vector3(0,20,0),Infinity,true),0);
    swarm.update(.35);
    assert.equal(swarm.vortexScale,1);
  }
}
let baseline;
for(const kind of ["ice","fire","spikes","water"]){
  swarm.reset(0,kind);
  assert.equal(swarm.bots.count + swarm.distant.count,7101);
  assert(swarm.bots.count>0 && swarm.distant.count>swarm.bots.count);
  const full = swarm.distant.geometry.attributes.position.count;
  swarm.setReducedDetail(true);
  assert.equal(swarm.bots.count + swarm.distant.count,7101);
  assert(swarm.distant.geometry.attributes.position.count < full);
  swarm.setReducedDetail(false);
  assert.equal(swarm.distant.geometry.attributes.position.count,full);
  assert.equal(swarm.bots.count + swarm.distant.count,7101);
  const target=new Vector3(0,.48,-6);
  const hits=swarm.sweep(origin,target,14);
  baseline??=hits;
  assert(hits>0);
  assert.equal(hits,baseline);
  assert.equal(swarm.sweep(origin,target,14),0);
  swarm.update(1/60);
  if(kind==="ice"){
    assert.equal(effects.shells.count,hits);
    assert.equal(effects.shards.count,0);
    for(let i=0;i<16;i++)swarm.update(1/60);
    assert.equal(effects.shells.count,0);
    assert.equal(effects.clouds.count,hits);
    assert.equal(effects.shards.count + effects.clouds.count*effects.clouds.geometry.attributes.position.count/3,hits*1000);
  }
  if(kind==="fire") assert(effects.spheres.count && effects.shards.count);
  if(kind==="spikes") assert(effects.metal.count && effects.shards.count);
  if(kind==="water") assert(effects.rings.count && effects.spheres.count);
  for(let i=0;i<30;i++)swarm.update(.05);
  assert(effects.children.every(mesh=>mesh.count===0));
}
const scores=[];
for(const distance of [5.5,25,100,200,300]){
  const {path,stats}=trajectory({...testLaunch,sidespinRpm:0},origin,distance);
  assert.equal(stats.gameDistance,distance*10);
  swarm.reset(0,"fire");
  let hits=0;
  for(let i=1;i<path.length;i++) hits+=swarm.sweep(path[i-1],path[i],14);
  assert(hits>(scores.at(-1)?.hits ?? 0));
  scores.push({distance,hits});
}
assert(scores.at(-1).hits>=190);
console.log("Robottåget",scores);

const { Game } = await import("../src/core/Game.ts");
const { PlayerHud } = await import("../src/ui/playerHud.ts");
const { Narrator } = await import("../src/core/narrator.ts");
const savedPlayers = await import("../src/core/players.ts");
const { MenuNavigator } = await import("../src/nav/MenuNavigator.ts");
const { WORLD_CATALOG } = await import("../src/catalog/world.ts");

const noop = () => {};
const stub = new Proxy({}, {get: (obj, key) => obj[key] ?? noop});
const timers = [];
const windowEvents = new EventTarget();
globalThis.window = {
  addEventListener: windowEvents.addEventListener.bind(windowEvents),
  removeEventListener: windowEvents.removeEventListener.bind(windowEvents),
  dispatchEvent: windowEvents.dispatchEvent.bind(windowEvents),
  innerWidth: 1920,
  innerHeight: 1080,
  setTimeout: (fn) => {
    timers.push(fn);
    return timers.length;
  },
  clearTimeout: (id) => {
    if (id) timers[id - 1] = null;
  },
};
const canvasStub = new Proxy({createRadialGradient: () => ({addColorStop: noop}), createLinearGradient: () => ({addColorStop: noop})}, {get: (obj, key) => obj[key] ?? noop});
globalThis.document = {createElement: () => ({getContext: () => canvasStub})};

{
  const hud = new PlayerHud();
  let visible = false;
  hud.banner = { classList: { add() { visible = true; }, remove() { visible = false; } } };
  hud.setBallTurn(1, "Kim");
  hud.celebrate({ id: "name:kim", name: "Kim" }, 1, [], null, ["rocket"]);
  assert(visible && hud.banner.innerHTML.includes("Kim"));
  hud.setBallTurn(0, "Johan");
  assert(!visible);
  hud.queue({ icon: "*", title: "Sticker", text: "OK" });
  assert(visible && hud.banner.innerHTML.includes("Sticker"));
  timers[1]();
  timers[2]();
  hud.setBallTurn(1, "Alex");
  assert(!visible);
  hud.setBallTurn(1, "Kim");
  assert(visible && hud.banner.innerHTML.includes("Kim"));
  hud.clearNotifications();
  assert(!visible && !hud.banners.length && !hud.ballTurn);
  timers.length = 0;
}

function flushTimers() {
  const queued = timers.splice(0);
  for (const fn of queued) fn?.();
}

async function horse(name) {
  const bytes = await readFile("public/models/" + name + ".glb");
  return new GLTFLoader().parseAsync(Uint8Array.from(bytes).buffer, "");
}

let lastStats, fed, objective;
const bus = new SwingBus();
const game = Object.assign(Object.create(Game.prototype), {
  assets:{sol:await horse("sol"), chestnut:await horse("horse"), white:await horse("white-horse")},
  resize:noop, bus, overlay: Object.assign(stub, { setHint: (_,step)=>objective=step, showPonyFeed:id=>fed=id, train:{station:noop,stats:s=>lastStats=s,score:noop}, world: stub }), audio:stub, input:stub,
  renderer:{getPixelRatio:()=>1,getSize:()=>({width:1920,height:1080})},
  navigator: new MenuNavigator(WORLD_CATALOG),
  started:false, choice:null, choiceLock:false, feedingChoice:null, straightAtFeed:false, straightAtChoice:false,
  inWorldMenu:false, menuLock:false, menuToken:0, menuTimer:null, previewTimer:null,
  // the saved players' card and the narrator: real ones (with no page to draw on and the sound off they stay quiet)
  playerHud: new PlayerHud(), narrator: new Narrator({isMuted: () => true, locale: () => "sv"}), lastSwing: null,
});
bus.onBallReady(event => game.mode.onBallReady(event));
bus.onImpact(event => game.onImpact(event));
bus.onShot(event => game.onShot(event));
game.startPlay();
flushTimers();

function until(check, maxFrames = 1800) {
  for(let i=0;i<maxFrames;i++){
    if(check()) return;
    game.mode.update(1/60);
  }
  assert.fail("Timeout in mode " + game.mode?.id + " phase " + game.mode?.phase);
}

async function shot(name, {flush = true} = {}) {
  until(() => game.choice || game.mode.gates().shot);
  const gates = game.choice || game.inWorldMenu ? {ready:true,shot:true} : game.mode.gates();
  bus.setGates(gates.ready,gates.shot);
  const recorded = parseRoundDocument(await readFile("fixtures/recorded/short-"+name+".json","utf8")).at(-1);
  const before = game.choice;
  assert(bus.emitImpact("hardware"));
  if (game.inWorldMenu) assert.equal(game.navigator.view().left.name, before.left);
  else assert.equal(game.choice,before);
  const reading = readDirection(recorded);
  const launch = launchFromPath(recorded.path, recorded.ballSpeed ?? 12, reading.direction, {
    totalDistance: recorded.totalDistance,
  });
  assert(bus.emitShot({
    ...reading,
    speed: speedFromShot(recorded),
    loft: .04,
    source: "hardware",
    totalDistance: recorded.totalDistance,
    ballSpeedMs: launch.ballSpeedMs,
    launchAngle: launch.launchAngle,
    backspinRpm: launch.backspinRpm,
    sidespinRpm: launch.sidespinRpm,
  }));
  if (flush) {
    flushTimers();
    await Promise.resolve();
    flushTimers();
  }
}

async function simShot(opts) {
  until(() => game.choice || game.mode.gates().shot);
  const gates = game.choice || game.inWorldMenu ? {ready:true,shot:true} : game.mode.gates();
  bus.setGates(gates.ready, gates.shot);
  assert(bus.emitImpact("keyboard"));
  assert(bus.emitShot({ speed: 0.65, direction: 0, loft: 0.25, source: "keyboard", ...opts }));
  flushTimers();
  await Promise.resolve();
  flushTimers();
}

async function unknownShot() {
  until(() => game.choice || game.inWorldMenu);
  bus.setGates(true, true);
  const before = game.navigator.view().groupId;
  assert(bus.emitImpact("hardware"));
  assert(bus.emitShot({speed:0.3, direction:0, loft:0.1, source:"hardware", side:"unknown"}));
  flushTimers();
  assert.equal(game.navigator.view().groupId, before);
  assert.equal(game.mode.id, "menu");
}

async function menuPick(index) {
  until(() => game.inWorldMenu && !game.menuLock);
  game.selectMenuChoice(index);
  flushTimers();
  await Promise.resolve();
  flushTimers();
}

// 0. Root menu checks (5-card Home screen)
assert.equal(game.navigator.view().groupId, "world");
assert.equal(game.navigator.view().choices.length, 5);
assert.equal(game.choice.left, "Golf");
await unknownShot();
assert.equal(game.choice.left, "Golf");

// Transition lock check: far-left shot enters Häst (pony-world)
await shot("left", {flush:false});
assert.equal(game.menuLock, true);
bus.setGates(true, true);
assert(bus.emitImpact("hardware"));
assert(bus.emitShot({speed:0.3, direction:-0.5, loft:0.1, source:"hardware", side:"left"}));
flushTimers();
await Promise.resolve();
flushTimers();
assert.equal(game.choice.left, "Höstparken");
assert.equal(game.navigator.view().groupId, "fantasy-golf");

// Back to root and re-enter Häst
game.goBack();
flushTimers();
await Promise.resolve();
flushTimers();
assert.equal(game.navigator.view().groupId, "world");
await menuPick(1);
assert.equal(game.choice.left, "Hästdagen");
await menuPick(0);
const day = game.mode;
assert.equal(day.id, "horse-day");
const firstPaddock = day.inner;
const paddockSol = firstPaddock.horse;
let bathCamera, bathYaw;
day.selectStage(2);
assert.equal(day.inner.id, "ponnyspa");
assert.equal(day.inner.dayStation, "brush");
await simShot({});
day.selectStage(5);
assert.equal(day.stage, 2, "cannot change activity during a shot");
until(() => day.gates().shot);
for (const [step,part] of [[0,1],[0,2],[0,3],[1,0],[1,1],[2,0],[3,0]]) {
  assert.equal(day.inner.care.part,part);
  assert.equal(day.stage, 2);
  assert.equal(day.inner.care.step, step);
  assert(!day.inner.ball.visible);
  await simShot({});
  until(() => day.gates().shot);
}
assert.equal(day.stage, 3);
day.selectStage(0);
for (const [stage,id] of ["runt-hagen","ponnyspa","ponnyspa","guldapplejakt","hopptavling","galopplopp"].entries()) {
  assert.equal(day.stage, stage);
  assert.equal(day.inner.id, id);
  if (id === "ponnyspa") {
    assert.equal(day.inner.ball.parent, day.scene);
    assert.equal(day.inner.particles.length, 0);
    assert.equal(day.inner.ambientBubbles.visible, stage === 1);
    if (stage === 1) {
      bathCamera = day.camera.position.clone();
      bathYaw = day.inner.horse.root.rotation.y;
    } else {
      assert(day.camera.position.distanceTo(bathCamera) > 1, "grooming has a distinct viewpoint");
      assert(day.inner.rinse.wet.every(p => p.w === 0));
      assert(Math.abs(day.inner.horse.root.rotation.y - bathYaw) > .5, "Sol turns side-on for the brush");
    }
    assert.deepEqual(day.inner.stations.filter(s => s.group.visible).map(s => s.id), stage === 1 ? ["bubbles"] : []);
  }
  let attempts = 0;
  do {
    attempts++;
    await simShot({});
    assert(!day.gates().shot);
    if (stage === 0 && attempts < 3) {
      until(() => day.gates().shot);
      assert.equal(day.inner, firstPaddock);
      assert.equal(firstPaddock.shots, attempts);
      assert(firstPaddock.readyRing.visible && firstPaddock.world.beaconGroup.visible);
      assert(!firstPaddock.saddled);
    } else if (stage === 0) {
      until(() => firstPaddock.phase === "feed");
      assert(!day.gates().shot && firstPaddock.treat.visible);
      until(() => firstPaddock.phase === "walk");
      const departure = paddockSol.position.clone();
      until(() => day.elapsed >= 0);
      assert(paddockSol.position.distanceTo(departure) > 2);
      assert(!firstPaddock.treat.visible && firstPaddock.apples >= 1);
      const paddock = day.inner;
      assert.equal(paddock.horse, paddockSol);
      assert(!paddock.saddled && !paddock.horse.removeTack, "wash before saddling");
      assert(!paddock.readyRing.visible && !paddock.world.beaconGroup.visible, "no second tee on the way to the wash");
      const draw = paddock.render;
      let frames = 0;
      paddock.render = () => { frames++; };
      try {
        day.render();
        day.update(1 / 60);
        day.render();
        assert.equal(frames, 2, "keep rendering through the fade into the wash");
      } finally {
        paddock.render = draw;
      }
      until(() => day.stage === 1);
      const spa = day.inner;
      const walkway = { image: null };
      const uploads = [];
      const gpu = { initTexture: texture => uploads.push(texture) };
      spa.walkwayMap = walkway;
      assert(!spa.warmWalkway(gpu));
      assert.equal(uploads.length, 0);
      walkway.image = { complete: true };
      assert(spa.warmWalkway(gpu));
      assert(spa.warmWalkway(gpu));
      assert.deepEqual(uploads, [walkway], "upload the late sand map only once");
      const shadow = spa.sun.shadow;
      assert.equal(spa.dayStation, "bubbles");
      assert(!day.gates().shot);
      assert.equal(shadow.map, null);
      spa.rememberWashLighting();
      assert(shadow.autoUpdate, "never suppress a first shadow pass");
      const { WebGLRenderTarget } = await import("three");
      const map = new WebGLRenderTarget(1,1);
      shadow.map = map;
      try {
        spa.rememberWashLighting();
        assert(!shadow.autoUpdate, "keep a warmed wash pose while stationary");
        until(() => day.elapsed < 0);
        day.update(1 / 60);
        assert(shadow.autoUpdate, "resume dynamic shadows before animation");
      } finally {
        shadow.map = null;
        map.dispose();
      }
    }
    if (stage === 1) {
      const spa = day.inner;
      until(() => spa.phase === "pamper" && spa.pamperTimer >= 1);
      assert(spa.rinse.root.visible && !spa.ball.visible && !day.gates().shot);
      const firstLeg = spa.rinse.spray.position.z;
      until(() => spa.pamperTimer >= 2.65);
      assert(firstLeg * spa.rinse.spray.position.z < 0);
      until(() => day.stage === 2);
      assert.equal(day.inner, spa);
      assert.equal(day.elapsed, -1, "stay in the stable without fading out");
      assert.equal(spa.phase, "approach");
      assert(!spa.rinse.root.visible && !spa.care.pick.visible);
      assert(spa.rinse.wet.every(p => p.w === 1));
      assert(spa.camera.position.distanceTo(bathCamera) > 2);
      const start = spa.camera.position.clone(), previous = start.clone();
      until(() => {
        assert(previous.distanceTo(spa.camera.position) < .09, "smooth move to the first hoof");
        previous.copy(spa.camera.position);
        if (spa.phase === "approach") assert(!day.gates().shot);
        return day.gates().shot;
      });
      assert(start.distanceTo(spa.camera.position) > 2 && spa.care.pick.visible);
    }
    if (stage === 2 && attempts <= 4) {
      const { pick, mud } = day.inner.care;
      const hook = pick.children.find(c => c.geometry?.type === "TubeGeometry");
      const tip = hook.geometry.parameters.path.getPoint(1);
      const contact = pick.localToWorld(tip.clone());
      const clump = mud.children[0].getWorldPosition(new Vector3());
      assert(contact.distanceTo(clump) < .01, "pick tip starts at the first piece of dirt");
    }
    if (stage === 2 && (attempts === 5 || attempts === 6)) {
      const spa = day.inner;
      const { brush, mudEdge } = spa.care;
      const side = attempts - 5;
      // Sample the same 18 coat locations against the animated material.
      const patches = Array.from({length:18}, (_, i) => .44 - i*.048);
      assert.equal(mudEdge.getComponent(side), .535);
      let remaining = 18, lastZ = .45, lifted = false;
      until(() => {
        if (spa.care.step !== 1 || spa.care.part !== attempts-5) return true;
        assert(Math.abs(mudEdge.getComponent(1-side) - (side ? -.465 : .535)) < 1e-6);
        const now = patches.filter(z => z < mudEdge.getComponent(side)).length;
        assert(now <= remaining, "dirt must not return between strokes");
        for (let i=now;i<remaining;i++) {
          assert(brush.position.z < patches[17-i], "brush must pass each patch before it disappears");
          assert(Math.abs(brush.position.x) < .45, "never clean on the lifted return");
        }
        if (brush.position.z > lastZ && Math.abs(brush.position.x) > .45) lifted = true;
        lastZ = brush.position.z;
        remaining = now;
        return false;
      });
      assert(lifted, "lift brush away from coat on return");
      assert.equal(remaining, 0);
    }
    if (stage === 2 && attempts === 7) {
      const spa = day.inner;
      const { saddle, girth, cart, bridle } = spa.care;
      assert(cart.visible && bridle.visible && saddle.position.z === cart.position.z);
      const parked = bridle.position.clone();
      until(() => spa.pamperTimer >= .8);
      assert(saddle.position.y > .5 && saddle.position.x < cart.position.x, "lift clear of the rail");
      until(() => spa.pamperTimer >= 3.2 * .53);
      assert(parked.equals(bridle.position), "bridle stays on the peg during saddling");
      assert.equal(saddle.position.y,0);
      assert(!girth.visible, "seat saddle before bringing up the girth");
      const seat = saddle.getObjectByName("SaddleSeat");
      const ray = new Raycaster();
      function surface(z) {
        const origin = seat.localToWorld(new Vector3(0,2,z));
        ray.set(origin, new Vector3(0,-1,0).transformDirection(seat.matrixWorld));
        const hit = ray.intersectObject(seat)[0];
        assert(hit, "continuous seat with outward-facing surface");
        return seat.worldToLocal(hit.point).y;
      }
      const centre = surface(-.06);
      assert(surface(-.29) > centre + .06, "raised cantle");
      assert(surface(.19) > centre + .04, "raised pommel");
      until(() => spa.pamperTimer >= 3.2 * .69);
      assert(girth.visible && girth.position.y < 0);
      until(() => spa.care.step === 3);
      assert.equal(girth.position.y,0);
      assert.equal(saddle.position.z,0);
    }
    if (stage === 2 && attempts === 8) {
      until(() => day.stage === 3);
      const orchard = day.inner;
      const start = orchard.horse.position.clone();
      until(() => day.elapsed >= 1.6);
      assert(!day.gates().shot && !orchard.ball.visible);
      assert.equal(orchard.horse.current, "Walk");
      assert(orchard.horse.position.distanceTo(start) > .7);
      until(() => day.gates().shot);
      assert(orchard.ball.visible && orchard.readyRing.visible);
      assert.equal(orchard.horse.current, "Idle");
      assert(orchard.horse.position.distanceTo(new Vector3(-1.9,0,7.6)) < .001);
    }
    if (stage === 4) {
      const mode = day.inner;
      const sol = mode.horse;
      assert.equal(mode.rosettes, attempts - 1, "no award on approach");
      const forward = sol.position.clone();
      until(() => mode.jumpTimer >= mode.jumpDuration * .35);
      assert(sol.root.getWorldDirection(forward).y > .1, "shoulders rise on takeoff");
      until(() => mode.jumpTimer >= mode.jumpDuration * .5);
      assert.equal(sol.jumpJoints.length, 10);
      assert(!sol.groundContact.visible);
      assert.equal(sol.root.getObjectByName("RidingSaddle").parent.name, "Torso2");
      assert(Math.abs(mode.camera.position.x - sol.position.x) > 4);
      for (const prefix of ["Front", "Back"]) {
        const legs = sol.jumpJoints.filter(j => j.bone.name.startsWith(prefix));
        assert(legs.some(j => j.bone.quaternion.angleTo(j.rest) > .05), prefix + " legs articulate");
      }
      assert(Math.abs(sol.position.y - mode.jumpHeight) < .02, "no double lift from the animation");
      until(() => mode.jumpTimer >= mode.jumpDuration * .65);
      assert(sol.root.getWorldDirection(forward).y < -.1, "shoulders descend on landing");
      const fence = mode.obstacles[mode.currentIndex];
      assert.equal(mode.sparkles.length,12);
      assert(mode.sparkles.every(s => s.mesh.visible && Math.abs(s.mesh.position.x - fence.x) >= 2.54));
      until(() => mode.phase === "land");
      assert(sol.groundContact.visible && !sol.posing);
      assert.equal(mode.rosettes, attempts, "award on landing");
      if (attempts < 4) {
        const previous = sol.position.clone();
        const step = new Vector3();
        let strides = 0;
        until(() => {
          step.subVectors(sol.position, previous);
          previous.copy(sol.position);
          if (step.length() > .02) {
            sol.root.getWorldDirection(forward);
            assert(forward.angleTo(step) < .08, "Sol follows the curve without sliding sideways");
            strides++;
          }
          return mode.phase === "ready";
        });
        assert(strides > 40, "continuous canter between fences");
        const next = mode.obstacles[attempts];
        assert(sol.position.distanceTo(new Vector3(next.x-2.3*next.direction,0,next.z+5.2*next.direction)) < .001);
      }
    }
    if (stage === 3) {
      const orchard = day.inner;
      until(() => orchard.horse.current === "Trot");
      const trot = orchard.horse.actions.get("Trot");
      assert.notEqual(trot.getClip(),orchard.horse.actions.get("Walk").getClip());
      const heights = ["FrontLowerLegL_end","BackLowerLegR_end","FrontLowerLegR_end","BackLowerLegL_end"]
        .map(name => ({ bone:orchard.horse.visual.getObjectByName(name), y:[] }));
      const foot = new Vector3();
      until(() => {
        if (orchard.phase === "munch") return true;
        if (trot.getEffectiveWeight() > .99 && orchard.horse.current === "Trot") {
          for(const h of heights) h.y.push(h.bone.getWorldPosition(foot).y);
        }
        return false;
      });
      assert(heights[0].y.length>30);
      const error=(a,b)=>a.y.reduce((sum,v,i)=>sum+Math.abs(v-b.y[i]),0);
      assert(error(heights[0],heights[1])<error(heights[0],heights[3]),"left fore moves with right hind");
      assert(error(heights[2],heights[3])<error(heights[2],heights[1]),"right fore moves with left hind");
      assert.equal(orchard.snack.kind, "apple");
      assert(orchard.snack.mesh.position.distanceTo(orchard.snackSpot) < .001);
      until(() => orchard.munchTimer > 1);
      assert.equal(orchard.snack.mesh.scale.x, 0);
      assert(!day.gates().shot);
      until(() => day.elapsed >= 0);
      assert.equal(day.stage, 3);
      const renders = [];
      const drawTwice = () => {
        const mode = day.inner;
        const original = mode.render;
        mode.render = () => renders.push(day.stage);
        try { day.render(); day.render(); }
        finally { mode.render = original; }
      };
      drawTwice();
      until(() => day.stage === 4);
      drawTwice();
      day.resize(1920,1080);
      drawTwice();
      assert.deepEqual(renders, [3,4,4], "draw each frozen pose once and invalidate on resize");
      until(() => day.elapsed < 0);
      drawTwice();
      assert.deepEqual(renders.slice(3), [4,4], "render every live frame after the fade");
      assert(orchard.horse.position.distanceTo(orchard.munchSpot) < .1);
      assert.equal(orchard.snack, undefined);
    }
    if (stage === 5 && day.inner.player().targetZ <= -day.inner.lapLength) {
      const finalRace = day.inner;
      until(() => finalRace.phase === "finish");
      const finishView = finalRace.camera.position.clone();
      const finishZ = finalRace.player().z;
      const rivals = finalRace.racers.filter(r => !r.isPlayer);
      assert.equal(1 + rivals.filter(r => r.z < finishZ).length, finalRace.lastPlace);
      if (finalRace.lastPlace === 1) assert(rivals.every(r => r.z > finishZ), "winner visibly leads in the finish shot");
      until(() => day.elapsed >= 0);
      assert.equal(finalRace.player().z, finishZ, "keep Sol at the finish under the fade");
      assert(finalRace.camera.position.equals(finishView), "do not jump back to the starting gate");
      assert.equal(finalRace.raceNumber, 1);
      assert(!day.gates().shot);
    }
    until(() => day.gates().shot);
    assert.equal(game.mode, day);
    if (day.stage === 5) {
      day.update(1/60);
      assert.equal(day.inner.ball.position.x, day.inner.tee.position.x);
      assert.equal(day.inner.ball.position.z, day.inner.tee.position.z);
    }
    assert.equal(game.choice, null);
    if (stage === 1) assert.equal(day.inner.lastStation, "bubbles");
  } while (day.stage === stage && ((stage === 0 && attempts < 3) || (stage === 5 && day.inner.shots < 40) || (stage === 2 && attempts < 8) || (stage === 4 && attempts < 4)));
  if (stage === 2 || stage === 4) assert.equal(attempts, stage === 2 ? 8 : 4);
  if (stage === 4) {
    const jumping = day.scenes.get(4);
    assert.deepEqual(jumping.obstacles.map(o => o.kind), ["oxer","water","rainbow","rose"]);
    assert(jumping.obstacles.every(o => o.cleared));
    assert.deepEqual(jumping.obstacles.map(o => o.direction), [1,1,-1,-1]);
    const first = jumping.obstacles[0];
    jumping.restart();
    assert.equal(jumping.obstacles[0], first);
    assert(jumping.obstacles.every(o => !o.cleared && o.rosette.visible));
    // A long clicked roll must not freeze the canter and camera after landing.
    jumping.onShot({source:"test",speed:.65,direction:0,loft:0,landAt:{x:0,y:0,z:-60}});
    for (let frame=0; frame<118; frame++) jumping.update(1/60);
    assert.equal(jumping.phase,"land");
    assert(!jumping.roll.done && !jumping.gates().shot);
    assert(jumping.horse.position.distanceTo(jumping.landing) > 2);
    assert(jumping.camera.position.distanceTo(jumping.landingCamera) > 2);
    for (let frame=0; frame<600 && !jumping.gates().shot; frame++) jumping.update(1/60);
    assert.equal(jumping.currentIndex,1);
    assert(jumping.gates().shot);
    jumping.restart();
  }
}
assert.equal(day.stage, 0);
assert.equal(day.inner, firstPaddock);
assert.equal(day.inner.horse, paddockSol, "reuse the paddock skeleton across days");
assert(day.inner.readyRing.visible && day.inner.world.beaconGroup.visible);
// A new day resets gameplay without cloning the same skinned character again.
const race = day.scenes.get(5);
const {derbyPoint, DERBY_LAP} = await import("../src/modes/pony/derbyOval.ts");
for (const lane of [-3.9,-1.3,1.3,3.9]) {
  assert.deepEqual(derbyPoint(0,lane),derbyPoint(DERBY_LAP,lane));
  for (let m=0;m<DERBY_LAP;m++) {
    const a=derbyPoint(m,lane), b=derbyPoint(m+1,lane);
    const step=Math.hypot(a.x-b.x,a.z-b.z);
    assert(step>.8 && step<1.2, "continuous lane through both turns");
  }
}
const mounts = race.racers.map(r => r.actor);
const confetti = race.confetti;
const cadence = () => {
  const action = race.player().actor.actions.get("Gallop");
  return action.getEffectiveTimeScale() / action.getClip().duration;
};
day.selectStage(5);
day.onShot({source:"test", speed:.1, direction:0, loft:.04,landAt:{x:0,y:0,z:-60}});
for (let frame=0;frame<18;frame++) day.update(1/60);
const boostedCadence = cadence();
assert(confetti.count > 0 && !race.teeMat.visible);
assert.equal(new Set(mounts.map(m => m.actions.get("Gallop").time)).size, 4, "distinct strides");
for (let frame=18;frame<92;frame++) day.update(1/60);
assert(cadence() < boostedCadence, "ease back to cruising after the boost");
const sprintEnd = race.player().z;
const cameraEnd = race.camera.position.z;
for (let frame=0;frame<24;frame++) day.update(1/60);
assert(!race.roll.done && !day.gates().shot);
assert(race.player().z < sprintEnd-1.7 && race.camera.position.z < cameraEnd-1.7);
until(()=>race.roll?.done);
assert(Math.abs(race.ball.position.z+60)<.15);
until(()=>day.gates().shot);
until(()=>day.celebrating, 60*52);
assert(!day.gates().shot);
until(()=>day.stage===0 && day.gates().shot);
assert.equal(day.inner,firstPaddock);
race.restart();
race.onShot({source:"test", speed:.1, direction:0, loft:.04});
for (let frame=0;frame<100;frame++) race.update(1/60);
assert(race.gates().shot);
// Come back over the shoulder without a camera cut as each boost ends.
const relativeCamera = () => race.camera.position.clone().sub(race.player().actor.position);
const readyOffset = relativeCamera();
race.onShot({source:"test", speed:.35, direction:0, loft:.12});
let previousOffset = readyOffset;
for (let frame=0; frame<120 && !race.gates().shot; frame++) {
  race.update(1/60);
  const next = relativeCamera();
  assert(next.distanceTo(previousOffset)<.15, "no sudden camera movement on re-tee");
  previousOffset=next;
}
assert(race.gates().shot);
assert(readyOffset.distanceTo(relativeCamera())<.001);
const beforeCruise = race.racers.map(r=>r.z);
for (let frame=0;frame<60;frame++) race.update(1/60);
assert(race.racers.every((r,i)=>r.z < beforeCruise[i]-4));
assert.equal(race.ball.position.z,race.tee.position.z);
for (let frame=0;frame<3000 && race.phase !== "finish";frame++) race.update(1/60);
assert.equal(race.phase,"finish");
assert.equal(race.lastPlace,4);
assert(!race.ball.visible && !race.teeMat.visible);
race.update(1/60);
assert(mounts.every(actor => actor.current === "Idle"), "no galloping in place after the finish");
race.restart();
assert.equal(race.confetti, confetti);
assert.equal(confetti.count, 0);
assert(race.teeMat.visible && race.ball.visible);
assert.equal(race.finishFill.intensity, 0);
while (race.phase === "ready" && race.shots < 10) {
  race.onShot({source:"test", speed:.1, direction:0, loft:.04});
  for (let frame=0; frame<300 && race.phase === "gallop"; frame++) race.update(1/60);
}
assert.equal(race.phase, "finish");
assert.equal(race.lastPlace, 4);
assert(race.racers.filter(r => !r.isPlayer).every(r => r.z < race.player().z), "earlier finishers stay ahead");
race.restart();
assert.equal(race.racers.length, 4);
race.racers.forEach((r, i) => {
  assert.equal(r.actor, mounts[i]);
  assert.equal(r.z, 0);
});
for (const stage of [1, 4]) {
  const activity = day.scenes.get(stage);
  const sol = activity.horse;
  activity.restart();
  assert.equal(activity.horse, sol);
}
assert.equal(day.scenes.size, 5);
day.restart();
assert(day.gates().shot);
assert.equal(day.scenes.size, 5);
game.enterWorld();
assert.equal(day.scenes.size, 0);
await menuPick(1);

// 1. PONNYHAGEN: 3 feedings, all 10 ponies fetch, submenu -> Havre -> Meny
await menuPick(1);
const pony = game.mode;
assert.deepEqual(game.assets.sol.animations.map(c=>c.name), game.assets.chestnut.animations.map(c=>c.name));
assert.equal(pony.horses.length,10);
assert.equal(new Set(pony.horses.map(h=>h.id)).size,10);
for(const h of pony.horses){
  assert(h.blinkTargets.length>0);
  assert(h.actions.has("Eating") && h.actions.has("Gallop"));
}
for(const h of pony.horses) assert.equal(pony.nearestHorse(h.position),h);
assert.equal(pony.id, "pony");
for(const food of ["right","left","right"]){
  const starts = new Map(pony.horses.map(h=>[h,h.position.clone()]));
  await shot("straight");
  const runner = pony.fetcher;
  const start = starts.get(runner);
  until(()=>runner.current==="Gallop" && runner.position.distanceTo(start)>0.5);
  assert.equal(pony.fetcher, runner);
  until(()=>pony.phase==="fetch");
  const ball = pony.world.ball.position;
  for (const h of pony.horses) assert(pony.fetcher.position.distanceTo(ball)<=h.position.distanceTo(ball)+1e-6);
  until(()=>pony.phase==="pickup");
  assert.equal(runner.current, "Idle_Headlow");
  until(()=>pony.phase==="return");
  until(()=>game.choice?.right==="Morot");
  assert.equal(fed,pony.fetcher.id);
  await shot(food);
  assert.equal(game.mode.phase,"eat");
  until(()=>game.mode.phase==="idle");
  assert.equal(game.choice,null);
}
for(const [id,path] of Object.entries({
  sol:"lll",havre:"llrl",fjord:"llrr",sno:"lrl",silver:"lrr",
  natt:"rll",kanel:"rlr",domino:"rrl",prick:"rrrl",kola:"rrrr"
})){
  pony.selectAgain();
  for(const side of path)await shot(side==="l"?"left":"right");
  assert.equal(pony.chosen.id,id);
  pony.onBallReady({source:"test",at:0});
  pony.onShot({source:"test",at:0,direction:-.66,ballSpeedMs:2.3,launchAngle:0,speed:.05,loft:0});
  until(()=>pony.phase==="reward");
  assert.equal(pony.fetcher.id,id);
  assert.equal(fed,id);
  await shot("right");
  until(()=>pony.phase==="idle");
}

// 2. KNATTECUPEN reached from Ponnyhagen feeding submenu (a round at once, and the next one by itself: no signs)
await shot("straight");
until(()=>game.choice?.right==="Morot");
await shot("straight");
await shot("straight");
assert.equal(game.choice.left, "Ponnylekar");
assert.equal(game.choice.right, "Meny");
await shot("left"); // Ponnylekar -> Byt ponny | Fler ponnyspel
await shot("right"); // Fler ponnyspel -> Knattecupen | Runt hagen
await shot("left"); // Knattecupen
assert.equal(game.mode.id, "knattecupen");
assert.equal(game.choice, null, "Knattecupen börjar direkt, utan val");
for (const [round, fences] of [[1, 5], [2, 6]]) {
  assert.equal(game.mode.phase, "ready");
  assert.equal(game.mode.round, round);
  assert.equal(game.mode.totalObstacles, fences);
  for (let i = 0; i < fences; i++) {
    await simShot({ speed: 0.7, direction: 0, loft: 0.25 });
    until(() => game.mode.phase === "ready" || game.mode.phase === "victory");
  }
  assert.equal(game.mode.clearedCount, fences);
  assert.equal(game.mode.phase, "victory");
  until(() => game.mode.phase === "ready");
  assert.equal(game.choice, null, "Nästa runda börjar av sig själv");
}
assert.equal(game.mode.round, 3);
game.enterWorld();
assert.equal(game.mode.id, "menu");

// 3. RUNT HAGEN: 3 consecutive shots preserving ball position without reset
await menuPick(1); // Häst
await menuPick(1); // Ponnyhagen
await shot("straight");
until(()=>game.choice?.right==="Morot");
await shot("straight");
await shot("straight");
await shot("left"); // Ponnylekar
await shot("right"); // Fler ponnyspel
await shot("right"); // Runt hagen
assert.equal(game.mode.id, "runt-hagen");
const rh = game.mode;
const startZ0 = rh.ballPos.z;
await simShot({ speed: 0.32, direction: 0, loft: 0.08 });
until(() => rh.phase === "ready");
const stopZ1 = rh.ballPos.z;
assert(stopZ1 < startZ0 - 1, "Slag 1 ska flytta fram bollen");
await simShot({ speed: 0.28, direction: 0, loft: 0.06 });
until(() => rh.phase === "ready");
const stopZ2 = rh.ballPos.z;
assert(stopZ2 < stopZ1 - 1, "Slag 2 ska starta där slag 1 stannade");
await simShot({ speed: 0.28, direction: 0, loft: 0.06 });
until(() => rh.phase === "ready");
const stopZ3 = rh.ballPos.z;
assert(stopZ3 < stopZ2 - 1, "Slag 3 ska starta där slag 2 stannade");
assert.equal(rh.shots, 3);
game.enterWorld();
assert.equal(game.mode.id, "menu");

// 4. ROBOTTÅGET (the roof duel): the train tears along, a machine lands on the roof ahead, time slows and
//    there is one shot at its target; three balls a machine, three machines -> Spela igen / Meny
await menuPick(4); // Robotar & Zombies
await menuPick(game.navigator.view().choices.findIndex((c) => c.id === "train"));
assert.equal(game.mode.id, "train");
const rail = game.mode;
assert.equal(rail.phase, "rush");
assert.equal(rail.stage, 0);
assert.equal(rail.ballsLeft, 3);
assert.equal(rail.gates().shot, false, "Inget slag i full fart");
{
  assert(rail.travelling);
  const departure = rail.locomotive.position.z;
  until(() => rail.locomotive.position.z < departure - 55, 250);
  assert(rail.travelling && !rail.gates().shot);
  until(() => !rail.travelling, 120);
  assert.equal(rail.phase, "rush");
  // a swing in full speed is not a shot
  bus.setGates(true, true);
  bus.emitShot({ speed: 0.65, direction: 0, loft: 0.25, source: "keyboard", side: "straight" });
  assert.equal(rail.shots, 0);
  until(() => rail.phase === "aim", 600);
  until(() => rail.timeScale < 0.1, 120); // slow motion at the station
  assert.equal(rail.phase, "aim", "Stationen väntar på slaget");
  assert.equal(rail.gates().shot, true);
  const hp0 = rail.bossHp;
  assert.equal(hp0, rail.boss.hpMax);
  // dead centre in the one big target
  const tg = rail.boss.targets[0];
  rail.fire(tg.x, tg.y);
  assert.equal(rail.phase, "shot");
  assert.equal(rail.ballsLeft, 2);
  until(() => rail.phase !== "shot", 300);
  assert.equal(rail.lastHit, "bullseye");
  assert.equal(rail.bossHp, hp0 - 60);
  assert(rail.score >= 600, "En fullträff ger poäng");
  // back to full speed, and to the next station
  until(() => rail.phase === "rush", 300);
  assert(!rail.travelling, "do not replay the journey between shots at the same machine");
  until(() => rail.phase === "aim", 600);
  // far out to the side: nothing
  const score = rail.score;
  rail.fire(60, 700);
  until(() => rail.phase !== "shot", 300);
  assert.equal(rail.lastHit, "miss");
  assert.equal(rail.bossHp, hp0 - 60);
  assert.equal(rail.score, score);
  until(() => rail.phase === "aim", 900);
  // a real swing, straight: it is on line with the target and is drawn to its height
  await simShot({ speed: 0.9, direction: 0, loft: 0.2, ballSpeedMs: 60, side: "straight" });
  assert.equal(rail.shots, 3);
  until(() => rail.phase !== "shot", 300);
  assert(["bullseye", "inner", "outer"].includes(rail.lastHit), "Rakt slag träffar tavlan: " + rail.lastHit);
  // that was the third ball: the machine is down or away, and the train is through the tunnel
  until(() => rail.stage === 1 && rail.phase === "aim", 1500);
  assert.equal(rail.ballsLeft, 3);
  assert.equal(rail.boss.targets.length, 3);
  assert.equal(rail.bossHp, rail.boss.hpMax);
  // three targets, and armour between them: the middle of each is a full hit, its edge a lesser one,
  // the armour beside it a dent, the sky nothing
  for (const tg of rail.boss.targets) {
    assert.equal(rail.hitAt(tg.x, tg.y), "bullseye");
    assert.equal(rail.hitAt(tg.x, tg.y - tg.r * 0.5), "inner");
    assert.equal(rail.hitAt(tg.x, tg.y - tg.r * 0.9), "outer");
  }
  assert.equal(rail.hitAt(850, 300), "armour");
  assert.equal(rail.hitAt(60, 60), "miss");
  {
    const hp = rail.bossHp;
    rail.fire(850, 300);
    until(() => rail.phase !== "shot", 300);
    assert.equal(rail.lastHit, "armour");
    assert.equal(rail.bossHp, hp - 12);
    until(() => rail.phase === "aim", 900);
  }
  // the rest of the run: every ball in the middle of a target
  let guard = 0;
  while (rail.phase !== "results" && guard++ < 40) {
    until(() => rail.phase === "aim" || rail.phase === "results", 1500);
    if (rail.phase === "results") break;
    const t0 = rail.boss.targets[guard % rail.boss.targets.length];
    rail.fire(t0.x, t0.y);
  }
  assert.equal(rail.phase, "results");
  assert.equal(rail.stage, 2);
  assert(rail.kills >= 2 && rail.kills <= 3, "Maskiner nedkämpade: " + rail.kills);
  assert(Number.isFinite(rail.score) && rail.score > 2000);
}
assert.equal(game.choice,null);
until(() => rail.phase === "rush");
assert.equal(rail.phase, "rush");
assert.equal(rail.stage, 0);
assert.equal(rail.score, 0);
assert.equal(rail.kills, 0);
game.enterWorld();

// 5. ROBOTFÄLTET (the robot swarm, the first Robot Train): 5 stops, one shot through the swarm at
// each -> results -> play again starts over
game.enter("robotfaltet");
assert.equal(game.mode.id, "robotfaltet");
until(() => game.mode.phase === "wait");
assert.equal(objective.current, 1);
assert.equal(objective.total, 5);
await shot("straight");
const train=game.mode;
train.effect="bomb"; // Only the bomb now has the original local blast.
assert.equal(train.phase,"shot");
until(()=>train.phase==="resolve");
assert.equal(lastStats.gameDistance,55);
assert(train.swept>0 && train.swept<30); // the ball ploughs a narrow lane ...
assert(train.hits>train.swept+30); // ... and blows up where it stops, with the robots round it
for(const side of ["left","right","left","right"]) {
  await shot(side);
  assert.equal(Math.sign(train.path.at(-1).x),side==="left" ? -1 : 1);
  train.effect=side==="left" ? "normal" : "tnt";
  until(()=>train.phase==="resolve");
  assert.equal(train.hits,train.swept);
  if (train.effect==="tnt") {
    assert(train.fuse>0);
    until(()=>train.fuse===0);
    assert.equal(train.hits,train.world.swarm.size);
    const swarm=train.world.swarm;
    assert(swarm.waveRadius>50);
    assert(swarm.actors.some(a=>a.delay>.8));
    until(()=>train.blastAge>=.95);
    assert(swarm.actors.every(a=>a.delay===0));
  } else {
    assert.equal(train.fuse,0);
    assert.equal(train.blastAge,-1);
  }
}
until(()=>train.phase==="results");
assert.equal(game.choice,null);
assert.equal(train.shots, 5);
until(()=>train.shots===0);
assert.equal(train.shots, 0);
// Only the rainbow lane is swept. The same robots cannot score twice.
{
  assert.deepEqual([.29999,.30,.34999,.35].map(robotEffect),["normal","rainbow","rainbow","normal"]);
  assert(!qualifiesForHighlight("rainbow",7101,0));
  const random=Math.random;
  try {
    Math.random=()=>.32;
    train.nextStation();
  } finally { Math.random=random; }
  until(()=>train.phase==="wait");
  assert.equal(train.effect,"rainbow");
  assert(train.world.rainbow.visible);
  train.onShot({source:"test", speed:.52, loft:.4, direction:0, landAt:{x:12,y:.48,z:-52}});
  until(()=>train.phase==="resolve");
  const direct=train.hits;
  until(()=>train.fuse===0);
  assert(train.hits>direct+40 && train.hits<train.world.swarm.size/2);
  assert.equal(train.knockedTotal,train.hits);
  assert(!train.world.rainbow.visible);
  assert.equal(train.blastAge,-1);
  assert(train.world.rainbow.position.x>12);
  assert.equal(train.world.swarm.rainbowSweep(train.rainbowStart,train.world.rainbow.position,train.rainbowDir),0);
  train.restart();
}
// Exercise the entire vortex station, including the delay and score handoff.
{
  const random = Math.random;
  try {
    Math.random = () => .03;
    train.nextStation();
  } finally { Math.random = random; }
  until(()=>train.phase==="wait");
  assert.equal(train.effect,"vortex");
  assert(train.world.vortex.visible && !train.world.core.visible);
  train.onShot({source:"test", speed:.52, loft:.4, direction:0, landAt:{x:0,y:.48,z:-52}});
  until(()=>train.phase==="resolve");
  const swept = train.swept;
  until(()=>train.fuse < .7);
  assert(train.world.vortex.scale.x > 6);
  assert.equal(train.blastAge,-1);
  assert.equal(train.hits,swept);
  until(()=>train.fuse===0);
  assert(train.blastAge>=0 && !train.world.energy.visible);
  assert.equal(train.hits,train.world.swarm.size,"black hole clears all ranks, including direct hits counted once");
  const score = train.hits;
  until(()=>train.phase==="wait");
  assert.equal(train.knockedTotal,score);
  assert.equal(train.blastAge,-1);
  assert.equal(train.world.vortex.scale.x,1);
}
// The party advances just before delivery, so the shooter (not the next
// player) must determine the flight of each otherwise identical swing.
{
  const P=await import("../src/core/party.ts");
  const R=await import("../src/modes/fantasy/course/roundSetup.ts");
  const previous=R.getRoundSetup().players;
  P.setPartyCount(2);
  P.resetParty();
  const lengths=[];
  R.setRoundPlayer(0,{assist:1});
  R.setRoundPlayer(1,{assist:3});
  for(const seat of [0,1]){
    until(()=>train.phase==="wait");
    const start=train.world.energy.position.clone();
    P.partyShot();
    assert.equal(P.partyAssistance("shooter"),seat===1);
    assert.equal(P.partyAssistance("active"),seat===0);
    train.effect="normal";
    train.onShot({source:"hardware",side:"straight",speed:.3,direction:0,loft:.1,totalDistance:2});
    P.partyShotDelivered();
    lengths.push(start.distanceTo(train.path.at(-1)));
  }
  assert(lengths[1]>lengths[0] && lengths[1]<=lengths[0]*3);
  previous.forEach((p,i)=>R.setRoundPlayer(i,p));
  P.setPartyCount(1);
  P.resetParty();
}
game.enterWorld();

// 6. ZOMBIETÅGET: dancing friends + combo + 5 shots -> Meny
game.enter("zombietaget");
const zt = game.mode;
assert.equal(zt.id, "zombietaget");
for (let i = 0; i < 5; i++) {
  await simShot({ speed: 0.55, direction: (i - 2) * 0.12, loft: 0.15 });
  until(() => zt.phase === "ready" || zt.phase === "results");
}
assert.equal(zt.phase, "results");
assert(zt.dancingTotal > 0, "Zombietåget ska förvandla zombier till dansande vänner");
assert(zt.bestCombo >= 1);
until(()=>zt.phase==="ready");
assert.equal(zt.shots,0);
assert.equal(game.choice,null);
game.enterWorld();
assert.equal(game.mode.id, "menu");

// 7. BLOCKKAOS TRILOGY: Home -> Blockkaos group -> Story
await menuPick(3); // Blockkaos group
await menuPick(0); // Blockkaos Story
assert.equal(game.mode.id, "blockkaos-story");
const blk = game.mode;
await simShot({ speed: 0.72, direction: 0, loft: 0.16 });
until(() => blk.phase === "ready" || blk.phase === "stageClear");
const d1 = blk.destroyedCount;
assert(d1 > 0, "Blockkaos Story ska slå bort block");
blk.rebuild();
assert.equal(blk.destroyedCount, 0);
// A swing used to advance a completed stage is navigation. It must not
// rotate the roster, spend a shot on the next stage or award a coin.
{
  const P = await import("../src/core/party.ts");
  P.setPartyCount(2);
  P.resetParty();
  const before = P.getParty();
  const { totalShots, coins } = savedPlayers.playerAtSeat(0);
  const oldOverlay = game.overlay;
  game.overlay = Object.assign(Object.create(oldOverlay), { notePartyShot: P.partyShot, partyShotDelivered: P.partyShotDelivered });
  blk.phase = "stageClear";
  blk.bellHoist = 1;
  const stage = blk.stageIndex;
  await simShot({ speed: .62, direction: 0, loft: .2 });
  assert.equal(blk.stageIndex, stage + 1);
  assert.equal(blk.shotsTaken, 0);
  assert.deepEqual(P.getParty(), before);
  assert.equal(savedPlayers.playerAtSeat(0).totalShots, totalShots);
  assert.equal(savedPlayers.playerAtSeat(0).coins, coins);
  game.overlay = oldOverlay;
  P.setPartyCount(1);
  P.resetParty();
}
game.enterWorld();

function sampleFlight(mode, getPos) {
  const pts = [];
  for (let i = 0; i < 900; i++) {
    if (mode.phase !== "flight" && mode.phase !== "glide") break;
    mode.update(1 / 60);
    const pos = getPos();
    pts.push({ x: pos.x, y: pos.y, z: pos.z });
  }
  let maxJump = 0;
  let yBounces = 0;
  for (let i = 1; i < pts.length; i++) {
    const d = Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y, pts[i].z - pts[i - 1].z);
    if (d > maxJump) maxJump = d;
    if (i >= 2 && pts[i - 1].y > pts[i - 2].y && pts[i].y < pts[i - 1].y && pts[i - 1].y > 0.24) {
      yBounces += 1;
    }
  }
  return {
    pts,
    maxJump,
    yBounces,
    maxY: Math.max(...pts.map(p => p.y)),
    peakAbsX: Math.max(...pts.map(p => Math.abs(p.x))),
    first: pts[0],
    last: pts[pts.length - 1],
  };
}

// 8. MÅLSKOTT (Fotboll): real struck flight + physical bounce/curve forgiveness + endless
await menuPick(2); // Sport
assert.equal(game.navigator.view().groupId, "sports");
await menuPick(0); // Målskott
assert.equal(game.mode.id, "goal-shots");
assert.equal(game.mode.activeSport, "football");
assert.equal(game.mode.hqKey?.() ?? null, null, "keep the sport-specific arena and keeper");
const fb = game.mode.activeMode;
fb.onBallReady({});
assert.equal(objective.current, 1);
assert.equal(objective.total, 5);

// 8a. Left vs Right real directional flight
await simShot({ speed: 0.72, direction: -0.45, loft: 0.14 });
const fbLeft = sampleFlight(fb, () => fb.ball.position);
until(() => fb.phase === "ready");
assert.equal(objective.current, 2);
assert(fbLeft.last.x < -1.5, "Vänsterslag ska flyga vänster, fick x=" + fbLeft.last.x.toFixed(2));
assert.equal(fb.lastOutcome, "goal");
assert.equal(fb.goals, 1, "Ett mål ska räknas exakt en gång");

await simShot({ speed: 0.72, direction: 0.45, loft: 0.14 });
const fbRight = sampleFlight(fb, () => fb.ball.position);
until(() => fb.phase === "ready");
assert(fbRight.last.x > 1.5, "Högerslag ska flyga höger, fick x=" + fbRight.last.x.toFixed(2));
assert.equal(fb.lastOutcome, "goal");

// 8b. Low vs High real vertical arc
await simShot({ speed: 0.72, direction: 0.4, loft: 0.03 });
const fbLow = sampleFlight(fb, () => fb.ball.position);
until(() => fb.phase === "ready");
await simShot({ speed: 0.72, direction: 0.4, loft: 0.55 });
const fbHigh = sampleFlight(fb, () => fb.ball.position);
until(() => fb.phase === "ready");
assert(fbHigh.maxY > fbLow.maxY + 0.6, "Högt slag ska ha högre bollbana (" + fbHigh.maxY.toFixed(2) + " vs " + fbLow.maxY.toFixed(2) + ")");

// 8c. Forgiven short shot: visibly bounces forward into goal (no teleport!)
// Reset luck so next non-ideal shot is forgiven (first) and the one after is natural
fb.assistance.reset();
await simShot({ speed: 0.05, direction: 0, loft: 0.02 });
const fbShort = sampleFlight(fb, () => fb.ball.position);
until(() => fb.phase === "ready");
assert.equal(fb.lastOutcome, "goal", "Förlåtet kort slag ska studsa hela vägen in i mål");
assert(fbShort.yBounces >= 2, "Kort slag ska synligt studsa framåt (fick " + fbShort.yBounces + " studsar)");
assert(fbShort.maxJump < 0.7, "Ingen teleportering på kort slag (maxJump=" + fbShort.maxJump.toFixed(2) + ")");
assert(fbShort.last.z <= -13.8, "Kort slag ska korsa mållinjen fysiskt (z=" + fbShort.last.z.toFixed(2) + ")");

// Unforgiven short shot stops naturally short (50% rule)
await simShot({ speed: 0.05, direction: 0, loft: 0.02 });
const fbShortMiss = sampleFlight(fb, () => fb.ball.position);
until(() => fb.phase === "ready");
assert.equal(fb.lastOutcome, "miss", "Varannan kort boll ska stanna kort naturligt");
assert(fbShortMiss.last.z > -13.5, "Naturligt kort slag ska stanna före mållinjen");

// 8d. Forgiven crooked/wide shot: launches outward first, then curves smoothly into goal!
await simShot({ speed: 0.72, direction: 0.92, loft: 0.14 });
const fbCurve = sampleFlight(fb, () => fb.ball.position);
until(() => fb.phase === "ready");
const fbCurveEarlyX = fbCurve.pts[Math.floor(fbCurve.pts.length * 0.25)].x;
assert.equal(fb.lastOutcome, "goal", "Förlåtet snett slag ska skruva in i mål");
assert(fbCurveEarlyX > 0.7, "Snett slag ska först flyga utåt i slagen riktning (earlyX=" + fbCurveEarlyX.toFixed(2) + ")");
assert(fbCurve.peakAbsX > Math.abs(fbCurve.last.x) + 0.3, "Snett slag ska skruva inåt från maxutslag (peak=" + fbCurve.peakAbsX.toFixed(2) + " -> end=" + fbCurve.last.x.toFixed(2) + ")");
assert(fbCurve.maxJump < 0.9, "Ingen teleportering på skruvslag (maxJump=" + fbCurve.maxJump.toFixed(2) + ")");

// Unforgiven wide shot flies naturally wide
await simShot({ speed: 0.72, direction: 0.92, loft: 0.14 });
const fbWideMiss = sampleFlight(fb, () => fb.ball.position);
until(() => fb.phase === "ready");
assert.equal(fb.lastOutcome, "miss", "Varannan sned boll ska gå utanför naturligt");
assert(fbWideMiss.last.x > 4.0, "Naturligt snett slag ska gå utanför stolpen");

// 8e. Endless flow past 5 kicks + no interruption at 10 -> continue to 11 -> exit
assert.equal(fb.kicks, 8, "Fotboll ska redan ha passerat 5 straffar utan vägg");
assert.equal(fb.phase, "ready");
await simShot({ speed: 0.72, direction: 0.45, loft: 0.14 }); // 9th
until(() => fb.phase === "ready");
await simShot({ speed: 0.72, direction: 0.45, loft: 0.14 }); // 10th, still no prompt
until(() => fb.phase === "ready");
assert.equal(game.choice,null);
assert.equal(game.mode.id, "goal-shots");
assert.equal(game.mode.activeSport, "football");
assert.equal(fb.phase, "ready");
assert.equal(fb.kicks, 10, "Fortsätt ska inte nollställa");
await simShot({ speed: 0.72, direction: 0.45, loft: 0.14 }); // 11th
until(() => fb.phase === "ready");
assert.equal(fb.kicks, 11);
game.enterWorld();
assert.equal(game.mode.id, "menu");

console.log("Fotboll-banor OK:", {
  leftX: +fbLeft.last.x.toFixed(2),
  rightX: +fbRight.last.x.toFixed(2),
  lowMaxY: +fbLow.maxY.toFixed(2),
  highMaxY: +fbHigh.maxY.toFixed(2),
  shortBounces: fbShort.yBounces,
  curvePeakX: +fbCurve.peakAbsX.toFixed(2),
  curveEndX: +fbCurve.last.x.toFixed(2),
});

// 9. MÅLSKOTT -> BANDY: instant in-game sport switch + gates + physical bounce/curve forgiveness + endless
await menuPick(2); // Sport
await menuPick(0); // Målskott
assert.equal(game.mode.id, "goal-shots");
game.mode.setSport("bandy");
assert.equal(game.mode.activeSport, "bandy");
assert.equal(game.mode.hqKey?.() ?? null, null, "keep the sport-specific arena and keeper");
const bd = game.mode.activeMode;
await simShot({ speed: 0.65, direction: 0, loft: 0.04 }); // straight through both gates into goal
until(() => bd.phase === "ready");
assert(bd.gatesPassedTotal >= 2, "Bandy ska registrera portpassager");
assert.equal(bd.goals, 1, "Bandymål ska räknas exakt en gång");

// Forgiven short Bandy shot visibly hops across the ice into goal
bd.assistance.reset();
await simShot({ speed: 0.04, direction: 0, loft: 0.02 });
const bdGoalsBeforeShort = bd.goals;
const bdShort = sampleFlight(bd, () => bd.bandyBall.position);
assert.equal(bd.lastShotScored, true, "Bandy: förlåtet kort slag ska studsa in");
assert.equal(bd.goals, bdGoalsBeforeShort + 1);
until(() => bd.phase === "ready");
assert(bdShort.yBounces >= 2, "Bandy kort slag ska studsa framåt (fick " + bdShort.yBounces + ")");
assert(bdShort.maxJump < 0.9, "Bandy: ingen teleportering på kort slag");

// Forgiven crooked Bandy shot launches outward then curves in
bd.assistance.reset();
await simShot({ speed: 0.65, direction: 0.95, loft: 0.04 });
const bdGoalsBeforeCurve = bd.goals;
const bdCurve = sampleFlight(bd, () => bd.bandyBall.position);
assert.equal(bd.lastShotScored, true, "Bandy: förlåtet snett slag ska skruva in");
assert.equal(bd.goals, bdGoalsBeforeCurve + 1);
until(() => bd.phase === "ready");
assert(bdCurve.peakAbsX > Math.abs(bdCurve.last.x) + 0.4, "Bandy snett slag ska skruva inåt (peak=" + bdCurve.peakAbsX.toFixed(2) + " -> end=" + bdCurve.last.x.toFixed(2) + ")");

for (let i = 4; i <= 10; i++) {
  await simShot({ speed: 0.6, direction: i % 3 === 0 ? 0.65 : 0, loft: 0.04 });
  until(() => bd.phase === "ready");
  if (i < 10) assert.equal(bd.phase, "ready", "Bandy: ingen 5-skottsvägg (skott " + i + ")");
}
assert.equal(bd.shots, 10);
assert(bd.goals <= bd.shots && bd.goals >= 5, "Bandy förlåtande: minst hälften mål, max ett per skott");
assert.equal(bd.phase,"ready");
assert.equal(game.choice,null);
game.enterWorld();
assert.equal(game.mode.id, "menu");

// 10. MÅLSKOTT -> HOCKEY: instant in-game sport switch + board bounce + physical bounce/curve forgiveness + endless
await menuPick(2); // Sport
await menuPick(0); // Målskott
assert.equal(game.mode.id, "goal-shots");
game.mode.setSport("hockey");
assert.equal(game.mode.activeSport, "hockey");
assert.equal(game.mode.hqKey?.() ?? null, null, "keep the sport-specific arena and keeper");
const hk = game.mode.activeMode;
// Angled shot aimed at side board (RINK_HALF_W = 6.8, GOAL_Z = -18, start z = 1.5 -> dx/dz = 13.0/19.5 => atan = 0.588 rad -> dir ~ 0.69)
await simShot({ speed: 0.72, direction: 0.92, loft: 0.02 });
until(() => hk.phase === "ready");
assert(hk.boardBounces > 0, "Hockey ska registrera sargstuds");
assert.equal(hk.bankGoals, 1, "Sargstuds i mål ska räknas exakt en gång");

// Forgiven short Hockey shot visibly hops across the ice into goal
hk.assistance.reset();
await simShot({ speed: 0.02, direction: 0, loft: 0.02 });
const hkGoalsBeforeShort = hk.goals;
const hkShort = sampleFlight(hk, () => hk.puckGroup.position);
assert.equal(hk.lastOutcome, "direct-goal", "Hockey: förlåtet kort skott ska studsa in");
assert.equal(hk.goals, hkGoalsBeforeShort + 1);
until(() => hk.phase === "ready");
assert(hkShort.yBounces >= 2, "Hockey kort skott ska studsa framåt (fick " + hkShort.yBounces + ")");
assert(hkShort.maxJump < 0.9, "Hockey: ingen teleportering på kort skott");

// Forgiven crooked non-bank Hockey shot glides outward then curves in
hk.assistance.reset();
await simShot({ speed: 0.65, direction: 0.48, loft: 0.02 });
const hkGoalsBeforeCurve = hk.goals;
const hkCurve = sampleFlight(hk, () => hk.puckGroup.position);
assert.equal(hk.lastOutcome, "direct-goal", "Hockey: förlåtet snett skott ska skruva in");
assert.equal(hk.goals, hkGoalsBeforeCurve + 1);
until(() => hk.phase === "ready");
assert(hkCurve.peakAbsX > Math.abs(hkCurve.last.x) + 0.25, "Hockey snett skott ska skruva inåt (peak=" + hkCurve.peakAbsX.toFixed(2) + " -> end=" + hkCurve.last.x.toFixed(2) + ")");

for (let i = 4; i <= 10; i++) {
  await simShot({ speed: 0.7, direction: i % 2 === 0 ? -0.92 : 0.08, loft: 0.02 });
  until(() => hk.phase === "ready");
  if (i < 10) assert.equal(hk.phase, "ready", "Hockey: ingen 5-skottsvägg (skott " + i + ")");
}
assert.equal(hk.shots, 10);
assert(hk.bankGoals >= 1, "Sargstudsmål ska fortfarande fungera");
assert(hk.goals <= hk.shots && hk.goals >= 5, "Hockey förlåtande: minst hälften mål, max ett per skott");
assert.equal(hk.phase,"ready");
assert.equal(game.choice,null);
game.enterWorld();
assert.equal(game.mode.id, "menu");

// 11. BOWLING: glowing side bumpers bounce + 50% default / 100% strike toggle + endless
await menuPick(2); // Sport
await menuPick(1); // Bowling
assert.equal(game.mode.id, "bowling");
const bw = game.mode;
assert.equal(objective.current, 1);
assert.equal(objective.total, 10);
assert.equal(bw.strikeRate, 50, "Bowling ska börja i 50%-läge");

// Obstacle bowling is the menu default. Verify it before the classic physics suite.
assert.equal(bw.level, 0);
assert.equal(bw.challenge.root.children.length, 2);
assert.equal(bw.hqKey(), null);
// Use launch-monitor inputs, not click trajectories. No automatic hook.
function golfBowl(level,ballSpeedMs,launchAngle,direction,spin, fps=60) {
  bw.restart();
  bw.round.level=level;
  bw.setStrikeRate(0);
  bw.onShot({source:"test",at:0,speed:.5,loft:0,ballSpeedMs,launchAngle,direction,...spin});
  const contacts=[];
  const gate=bw.challenge.roll;
  bw.challenge.roll=function(...args) {
    const contact=gate.apply(this,args);
    if(contact) contacts.push(contact);
    return contact;
  };
  for(let i=0;i<fps*6&&bw.phase==="roll";i++) bw.update(1/fps);
  bw.challenge.roll=gate;
  assert.equal(bw.phase,"resolve");
  return { contacts, pins:bw.pinsDownThisShot, x:bw.pos.x, vx:bw.vel.x, kick:bw.pins[0].vel.x };
}
for(const fps of [30,60,120]) {
  const chip=golfBowl(3,13,.52,0,{},fps);
  const low=golfBowl(3,13,.02,0,{},fps);
  const fade=golfBowl(1,35,.06,-.28,{sidespinRpm:1000},fps);
  const draw=golfBowl(2,35,.06,.28,{spinAxisDeg:-Math.atan(1/4)*180/Math.PI,backspinRpm:4000},fps);
  assert.deepEqual(chip.contacts, [], "a chip clears both ramp and rail");
  assert.equal(chip.pins,6);
  assert.deepEqual(low.contacts, ["jump"], "the same low shot needs the ramp");
  assert.deepEqual(golfBowl(1,13,.02,0,{},fps).contacts,["rail"]);
  assert.deepEqual(golfBowl(1,13,.52,0,{},fps).contacts,[]);
  for (const result of [fade,draw]) {
    assert.deepEqual(result.contacts, []);
    assert.equal(result.pins,3);
    assert(result.x * result.vx < 0, "returning towards centre at contact");
  }
  assert(fade.kick>0 && draw.kick<0, "impact direction transfers to the head pin");
}
bw.restart();
bw.setStrikeRate(50);
bw.setChallenge(false);
assert.equal(bw.level, -1);
assert.equal(bw.challenge.root.children.length, 0);
assert.equal(bw.hqKey(), "bowling/1/summer/day/");

// 11a. Angled shot genuinely bounces off the side bumpers and reaches pins
bw.assistance.reset();
await simShot({ speed: 0.65, direction: 0.58, loft: 0.04 });
const bwBounces = [];
for (let i = 0; i < 900 && bw.phase === "roll"; i++) {
  bw.update(1 / 60);
  bwBounces.push(bw.ball.position.x);
}
const firstShotBounces = bw.bumperBounces;
until(() => bw.phase === "ready");
assert.equal(objective.current, 2);
assert(firstShotBounces >= 1, "Snett bowingslag ska studsa på sidkanterna (fick " + firstShotBounces + ")");
assert(bw.totalPins >= 6, "Bowlingklotet ska nå fram och välta käglor");

// 11b. 50% strike mode over 4 angled shots scores >= 2 strikes (at least ~50%, not 0%)
bw.assistance.reset();
const strikesBefore50 = bw.strikes;
for (let i = 0; i < 4; i++) {
  await simShot({ speed: 0.62, direction: i % 2 === 0 ? 0.56 : -0.56, loft: 0.05 });
  until(() => bw.phase === "ready");
}
const strikesIn50 = bw.strikes - strikesBefore50;
assert(strikesIn50 >= 2, "50%-läge ska ge minst hälften strikes på 4 sneda slag (fick " + strikesIn50 + ")");

// 11c. Toggle to 100% strike mode -> every single angled shot is a STRIKE!
bw.setStrikeRate(100);
assert.equal(bw.strikeRate, 100);
const strikesBefore100 = bw.strikes;
for (let i = 0; i < 5; i++) {
  await simShot({ speed: 0.55, direction: i % 2 === 0 ? 0.64 : -0.64, loft: 0.08 });
  until(() => bw.phase === "ready");
  assert.equal(bw.lastOutcome, "strike", "100%-läge ska alltid ge strike (slag " + (i + 1) + ")");
}
assert.equal(bw.strikes - strikesBefore100, 5, "Alla 5 slag i 100%-läge ska bli strikes");
assert.equal(bw.shots, 10);
assert.equal(bw.phase,"ready");
assert.equal(game.choice,null);

// 11d. A helped ball is never given a strike from the edge: it hooks in and meets the head pin in the pocket
await simShot({ speed: 0.6, direction: 0.5, loft: 0.03 });
let bwImpactX = null;
for (let i = 0; i < 900 && bw.phase === "roll"; i++) {
  bw.update(1 / 60);
  if (bw.phase === "roll") bwImpactX = bw.ball.position.x;
}
assert.equal(bw.lastOutcome, "strike");
assert(bw.hookTargetX !== null, "Hjälpt klot ska skruva mot mitten");
assert(Math.abs(bwImpactX) < 0.7, "Strike ska bara ges när klotet träffar i mitten (x=" + bwImpactX + ")");
until(() => bw.phase === "ready");

// 11e. No help (0): gutters instead of bumpers, an angled ball takes no pins and a ball down the middle strikes
bw.setStrikeRate(0);
assert.equal(bw.strikeRate, 0);
const pinsBeforeGutter = bw.totalPins;
await simShot({ speed: 0.6, direction: 0.5, loft: 0.03 });
until(() => bw.phase === "ready");
assert.equal(bw.inGutter || bw.totalPins === pinsBeforeGutter, true);
assert.equal(bw.totalPins, pinsBeforeGutter, "Utan hjälp ska ett snett klot gå i rännan (0 käglor)");
assert.equal(bw.bumperBounces, 0, "Inga sidkanter utan hjälp");
const strikesBeforeStraight = bw.strikes;
await simShot({ speed: 0.6, direction: 0, loft: 0.03 });
until(() => bw.phase === "ready");
assert.equal(bw.strikes, strikesBeforeStraight + 1, "Rakt klot i mitten ska ge strike även utan hjälp");
// A ball that reaches the pins well off the middle leaves pins standing
const pinsBeforeOff = bw.totalPins;
await simShot({ speed: 0.6, direction: 0.075, loft: 0.03 });
until(() => bw.phase === "ready");
const offPins = bw.totalPins - pinsBeforeOff;
assert(offPins >= 1 && offPins <= 9, "Klot vid sidan av mitten ska ge 1-9 käglor, inte strike (fick " + offPins + ")");
// Shared alley, separate assistance. Even a profile change during flight
// must not switch which player's ball is allowed to jump to the next lane.
{
  const P = await import("../src/core/party.ts");
  const R = await import("../src/modes/fantasy/course/roundSetup.ts");
  const previous = R.getRoundSetup().players;
  // With shared counters in a two-player match, one adult got every
  // correction and the other none. Exercise all four seats and both rates.
  const { ShotAssistance } = await import("../src/modes/arena/shotAssistance.ts");
  const help = new ShotAssistance();
  P.setPartyCount(4);
  P.resetParty();
  for (let seat = 0; seat < 4; seat++) R.setRoundPlayer(seat, { assist: seat < 2 ? 1 : 3 });
  for (let round = 0; round < 7; round++) {
    for (let seat = 0; seat < 4; seat++) {
      P.partyShot();
      help.beginShot();
      P.partyShotDelivered();
      assert.equal(help.junior, seat >= 2);
      assert.equal(help.correctMiss(), seat < 2 ? round % 2 === 0 : round % 4 < 3);
    }
  }
  help.reset();
  for (let seat = 0; seat < 4; seat++) {
    P.partyShot();
    help.beginShot();
    P.partyShotDelivered();
    assert.equal(help.correctMiss(), true);
  }
  P.setPartyCount(2);
  P.resetParty();
  R.setRoundPlayer(0,{assist:1});
  R.setRoundPlayer(1,{assist:3});
  for (const seat of [0,1]) {
    P.partyShot();
    assert.equal(P.getParty().shooter, seat);
    bw.onShot({source:"test",speed:.6,direction:0,loft:0,landAt:{x:8,y:0,z:-19}});
    P.partyShotDelivered();
    assert.equal(bw.vel.y > 0,seat===0);
    R.setRoundPlayer(seat,{assist:seat===0?3:1});
    until(() => bw.phase === "ready");
    assert.equal(bw.assistance.junior,seat===1);
  }
  previous.forEach((p,i)=>R.setRoundPlayer(i,p));
  P.setPartyCount(1);
  P.resetParty();
}
// Garden: a result still belongs to the shooter while the next seat is queued.
{
  const P = await import("../src/core/party.ts");
  const { Overlay } = await import("../src/ui/overlay.ts");
  const roster = { classList: { toggle() {} } };
  const stub = { setAttribute() {}, style: {}, classList: { remove() {}, add() {} } };
  const hud = Object.assign(Object.create(Overlay.prototype), {
    frame: {}, turnTimer: null, root: { dataset: { mode: "garden-3d" }, querySelectorAll: () => [] },
    q: selector => selector === "[data-gf-players]" ? roster : stub,
  });
  P.setPartyCount(2);
  hud.restartParty();
  const highlighted = () => roster.innerHTML.split('class="gf-player on"')[1].split('</div>')[0];
  for (const seat of [0, 1]) {
    hud.notePartyShot();
    hud.partyShotDelivered();
    assert.equal(P.getParty().active, 1 - seat);
    hud.renderParty();
    assert.ok(highlighted().includes('data-party-assist="' + seat + '"'));
    assert.match(highlighted(), /Slog nyss|Just hit/);
    assert.equal(hud.turnTimer, null);
    hud.partyTeeReady();
    assert.match(highlighted(), /Spelar nu|Playing/);
    assert.ok(highlighted().includes('data-party-assist="' + (1 - seat) + '"'));
  }
  hud.notePartyShot();
  hud.partyShotDelivered();
  hud.restartParty();
  assert.equal(hud.turnTimer, null);
  assert.equal(hud.showingShooter, false);
  P.setPartyCount(1);
  P.resetParty();
}
// A Pro hit between two junior misses must not erase the junior's rescue.
{
  const P = await import("../src/core/party.ts");
  const R = await import("../src/modes/fantasy/course/roundSetup.ts");
  const { DuckPondMode } = await import("../src/modes/arena/DuckPondMode.ts");
  const previous = globalThis.document;
  const initialPlayers = R.getRoundSetup().players;
  P.setPartyCount(2);
  P.resetParty();
  R.setRoundPlayer(0, { assist: 1 });
  R.setRoundPlayer(1, { assist: 3 });
  globalThis.document = { ...previous, body: { append: noop }, createElementNS: () => stub,
    createElement: () => ({ style: {}, remove: noop, getContext: () => canvasStub }) };
  const ducks = new DuckPondMode({ audio: stub, setHint: noop, setChoice: noop, showStats: noop });
  globalThis.document = previous;
  for (let turn = 0; turn < 6; turn++) {
    P.partyShot();
    for (const [i, bird] of ducks.birds.entries()) {
      bird.root.visible = i === 0;
      bird.root.position.set(0, .54, 3);
    }
    ducks.onShot({ direction: turn % 2 ? .29 : 0, launchAngle: .22 });
    P.partyShotDelivered();
    assert.equal(!!ducks.target, turn % 2 === 0 || turn === 5, "duck turn " + turn);
    ducks.update(.75);
  }
  assert.equal(ducks.hits, 4);
  ducks.dispose();
  initialPlayers.forEach((player, i) => R.setRoundPlayer(i, player));
  P.setPartyCount(1);
  P.resetParty();
}
bw.setStrikeRate(50);
bw.ctx.enterWorld();
await new Promise((r) => setTimeout(r, 0));
console.log("Bowling OK:", {
  bwImpactX,
  offPins,
  firstShotBounces,
  totalBumperBounces: bw.totalBumperBounces,
  strikesIn50,
  totalStrikes: bw.strikes,
});

// 12. HOPPTÄVLING: endless rolling show jumping with forgiving rosette awards + 10-shot milestone
await menuPick(1); // Häst
await menuPick(0); // Horse Day
game.mode.playSolo(4); // Hopptävling
assert.equal(game.mode.id, "hopptavling");
const sj = game.mode;
for (let i = 0; i < 10; i++) {
  const fence = sj.obstacles[i % 6];
  assert.equal(fence.direction, i % 6 < 3 ? 1 : -1);
  assert(Math.abs(sj.ball.position.z - sj.tee.position.z) < .001);
  await simShot({ speed: i % 3 === 0 ? 0.18 : 0.65, direction: i % 2 === 0 ? -0.08 : 0.08, loft: 0.22 });
  assert(sj.ballState.vel.z * fence.direction < 0, "shot travels down the active rein");
  until(() => sj.phase === "ready");
  if (i < 9) assert.equal(sj.phase, "ready", "Hopptävling rullar på utan 5-skottsvägg");
}
assert.equal(sj.shots, 10);
assert(sj.rosettes >= 8, "Hopptävling ska vara förlåtande med rosetter (fick " + sj.rosettes + ")");
assert.equal(sj.phase,"ready");
assert.equal(game.choice,null);
game.enterWorld();
assert.equal(game.mode.id, "menu");

// 13. Independent rivals and a rolling finish
await menuPick(1); // Häst
await menuPick(0); // Horse Day
game.mode.playSolo(5); // Galopplopp
assert.equal(game.mode.id, "galopplopp");
const gr = game.mode;
assert.equal(gr.lapLength,224);
for (let i = 0; i < 7 && gr.raceNumber === 1; i++) {
  await simShot({ speed: 0.72, direction: 0, loft: 0.18 });
  until(() => gr.phase === "ready");
}
assert(gr.racesWon >= 1, "Galopplopp ska gå i mål efter några slag (fick " + gr.racesWon + ")");
gr.restart();
while (gr.raceNumber === 1 && gr.shots < 10) {
  await simShot({speed:.1,direction:0,loft:.04});
  until(() => gr.phase === "ready");
}
assert.equal(gr.raceNumber,2);
assert.equal(gr.racesWon,0);
assert.equal(gr.lastPlace,4,"rivals can beat a slow ride");
game.enterWorld();
assert.equal(game.mode.id, "menu");

// 14. GULDÄPPLEJAKT: orchard treasure hunt with pony trotting & munching
await menuPick(1); // Häst
await menuPick(0); // Horse Day
game.mode.playSolo(3); // Guldäpplejakt
assert.equal(game.mode.id, "guldapplejakt");
const ga = game.mode;
for (const dir of [-0.25, 0, 0.28]) {
  await simShot({ speed: 0.45, direction: dir, loft: 0.2 });
  until(() => ga.phase === "return");
  until(() => ga.phase === "ready");
}
assert.equal(ga.shots, 3);
assert(ga.treasures >= 6, "Guldäpplejakt ska ge skatter på varje slag (fick " + ga.treasures + ")");
game.enterWorld();
assert.equal(game.mode.id, "menu");

// 15. PONNYSPA: 4 grooming stations + flower crown + happiness hearts
await menuPick(1); // Häst
await menuPick(0); // Horse Day
game.mode.playSolo(1); // Ponnyspa
assert.equal(game.mode.id, "ponnyspa");
const spa = game.mode;
const seenStations = new Set();
for (const dir of [-0.6, -0.18, 0.18, 0.6]) {
  await simShot({ speed: 0.35, direction: dir, loft: 0.12 });
  until(() => spa.phase === "ready");
  if (spa.lastStation) seenStations.add(spa.lastStation);
}
assert.equal(spa.happiness, 4, "Ponnyspa ska öka lyckan på varje slag");
assert(seenStations.size >= 3, "Ponnyspa ska träffa olika spa-stationer (fick " + [...seenStations].join(",") + ")");
game.enterWorld();
assert.equal(game.mode.id, "menu");


// 16. DART: Championship 501, direct launch from Home screen (index 5)
await menuPick(2); // Sport
await menuPick(2); // Dart
assert.equal(game.mode.id, "dart");
const dart = game.mode;
assert.equal(dart.match.remaining, 501);
await simShot({ speed: 0.45, direction: 0, loft: 0.5 });
until(() => dart.phase === "ready" && dart.match.totalDarts === 1);
assert.equal(dart.match.totalDarts, 1, "Dart ska registrera träffen efter bollflykt");
// Calibrate in physical metres. Project the actual flight target back through
// the game camera so an equal translation of board and pin cannot pass.
{
  const { setBallOffsetCm, setScreenWidthM, calibratedShot } = await import("../src/core/ballOffset.ts");
  const { BOARD_CENTER_Y, BOARD_Z, BOARD_RADIUS } = await import("../src/modes/dart/dartboard.ts");
  const P = await import("../src/core/party.ts");
  const R = await import("../src/modes/fantasy/course/roundSetup.ts");
  const previous = R.getRoundSetup().players;
  // A stale junior preference must not pull the adult calibration pin inward.
  setPlayerProfile("kids");
  R.setRoundPlayer(0, { assist: 1 });
  for (const width of [4, 3.2]) {
    setScreenWidthM(width);
    for (const cm of [0, 20, -20]) {
      setBallOffsetCm(cm);
      for (const direction of [0, Math.atan2(-cm / 100, 3.4)]) {
        const input = {source:"hardware", direction, speed:.5, loft:.5, launchAngle:.4,
          ballSpeedMs:35, backspinRpm:0, sidespinRpm:0};
        const expected = cm / 100 + 3.4 * Math.tan(direction);
        assert.ok(Math.abs(3.4 * Math.tan(calibratedShot(input).direction) - expected) < 1e-8);
        assert.equal(calibratedShot({...input,source:"keyboard"}).direction, direction);
        await simShot(input);
        dart.camera.updateMatrixWorld();
        const centre = new Vector3(0,BOARD_CENTER_Y,BOARD_Z).project(dart.camera);
        const pin = new Vector3(dart.flightTargetLocalX,BOARD_CENTER_Y+dart.flightTargetLocalY,BOARD_Z).project(dart.camera);
        assert.ok(Math.abs(centre.x)<1e-6 && Math.abs(centre.y)<1e-6, "bull must stay centred");
        assert.ok(Math.abs(pin.x*width/2-expected)<.001, "Dart impact metres "+[width,cm,direction,pin.x*width/2,expected]);
        until(() => dart.phase === "ready");
      }
    }
  }
  setBallOffsetCm(0);
  setScreenWidthM(4);
  setPlayerProfile("adult");
  P.setPartyCount(2);
  P.resetParty();
  R.setRoundPlayer(1, { assist: 3 });
  dart.restart();
  const { Overlay } = await import("../src/ui/overlay.ts");
  const dartHud = Object.assign(Object.create(Overlay.prototype), {
    frame: null, root: { dataset: { mode: "dart" } }, renderParty() {},
  });
  // Feed identical wide throws. Only the junior's third throw is rescued,
  // even with adult misses in between and edits during the visible flight.
  const wide = {source:"hardware", direction:.42, speed:.5, loft:.5, launchAngle:.4,
    ballSpeedMs:35, backspinRpm:0, sidespinRpm:0};
  let adultRadius;
  for (let turn = 0; turn < 6; turn++) {
    const seat = turn % 2;
    dartHud.notePartyShot();
    assert.equal(P.getParty().shooter, seat);
    dart.onShot(wide);
    dartHud.partyShotDelivered();
    const r = Math.hypot(dart.flightTargetLocalX, dart.flightTargetLocalY);
    if (!turn) {
      adultRadius = r;
      assert.ok(adultRadius * .72 > BOARD_RADIUS);
    }
    const expected = turn === 5 ? BOARD_RADIUS * .65 : adultRadius * (seat ? .72 : 1);
    assert.ok(Math.abs(r - expected) < .001, "Dart assist turn " + turn + ": " + r + " vs " + expected);
    R.setRoundPlayer(seat, { assist: seat ? 1 : 3 });
    until(() => dart.phase === "ready");
    R.setRoundPlayer(seat, { assist: seat ? 3 : 1 });
  }
  previous.forEach((p,i) => R.setRoundPlayer(i,p));
  P.setPartyCount(1);
  P.resetParty();
}
game.enterWorld();
assert.equal(game.mode.id, "menu");

// Every swing played in a game was counted for the saved player in the first seat, and paid a coin;
// swings that only chose in a menu were not.
{
  const p = savedPlayers.playerAtSeat(0);
  const played = Object.values(p.games).reduce((a, b) => a + b, 0);
  assert.equal(played, p.totalShots, "every counted swing belongs to a game");
  assert.ok(p.totalShots >= 20, "the swings of the play-through were counted (" + p.totalShots + ")");
  assert.ok(!("menu" in p.games), "menu swings are not counted");
  assert.ok(Object.keys(p.games).length >= 10, "games played: " + Object.keys(p.games).join(", "));
  assert.ok(p.coins >= p.totalShots, "a coin a swing at least (" + p.coins + " for " + p.totalShots + ")");
  assert.ok(p.stickers.includes("first-swing") && p.stickers.includes("explorer-10"));
}

console.log("Alla 16 spellägen (inkl. Dart) + världsmeny + hårdvaruflöde + fysik OK!");