// Shift + click plays the ball with the mouse: in every minigame it ends up where the mouse was.
// Every game is started for real and clicked at several places in its picture.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { registerHooks } from "node:module";
import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";

registerHooks({
  resolve(id, context, next) {
    return next(id.startsWith(".") && !/\.\w+$/.test(id) ? id + ".ts" : id, context);
  },
});

const noop = () => {};
const gl = new Proxy({}, { get: (o, k) => (k === "measureText" ? () => ({ width: 10 }) : k in o ? o[k] : () => gl), set: (o, k, v) => ((o[k] = v), true) });
globalThis.window = { innerWidth: 1920, innerHeight: 1080, setTimeout: () => 0, clearTimeout: noop, addEventListener: noop, removeEventListener: noop };
globalThis.document = { createElement: () => ({ getContext: () => gl, style: {}, width: 0, height: 0 }) };

const { SwingBus } = await import("../src/core/events.ts");
const { planThrough, planToRest } = await import("../src/physics/clickShot.ts");
const { stepBall } = await import("../src/physics/golfBall.ts");
const { setPlayerProfile } = await import("../src/core/playerProfile.ts");

// ---- the strikes themselves
for (const dist of [1, 3, 5, 12, 40, 90, 160, 220]) {
  for (const rise of [0, 4, -3]) {
    for (const dt of [1 / 144, 1 / 60, 1 / 25]) {
      if (rise && dist < 12) continue;
      const to = { x: dist * 0.6, y: rise, z: -dist * 0.8 };
      const { ball, roll } = planToRest({ x: 0, y: 0, z: 0 }, to);
      let t = 0;
      let stopped = false;
      while (!stopped && t < 14) {
        const step = stepBall(ball, dt, to.y);
        roll.follow(ball, step, dt);
        stopped = step.stopped;
        t += dt;
      }
      assert(stopped, `${dist} m: the ball stops`);
      assert(Math.hypot(ball.pos.x - to.x, ball.pos.z - to.z) < 0.05, `${dist} m, ${rise} m up: ${JSON.stringify(ball.pos)}`);
    }
  }
}
for (const to of [{ x: 3, y: 2, z: -14 }, { x: -20, y: 12, z: -60 }, { x: 5, y: 45, z: -110 }, { x: 0, y: 1, z: -200 }]) {
  const { ball } = planThrough({ x: 0, y: 0.1, z: 0 }, to, 42);
  let best = Infinity;
  for (let i = 0; i < 2000; i++) {
    stepBall(ball, 1 / 240, -100);
    best = Math.min(best, Math.hypot(ball.pos.x - to.x, ball.pos.y - to.y, ball.pos.z - to.z));
  }
  assert(best < 0.2, `through ${JSON.stringify(to)}: ${best}`);
}

// ---- the games
const audio = new Proxy({}, { get: () => noop });
const horse = async (name) => new GLTFLoader().parseAsync(Uint8Array.from(await readFile("public/models/" + name + ".glb")).buffer, "");
const assets = { sol: await horse("sol"), chestnut: await horse("horse"), white: await horse("white-horse") };
const ctx = {
  assets, audio, renderer: {}, overlay: new Proxy({}, { get: () => noop }),
  setHint: noop, setChoice: noop, showResults: noop, showStats: noop, switchMode: noop, enterWorld: noop,
  onPonyReward: noop, onPonySelect: noop, onTrainResults: noop,
};

/** Clicks at a place in the picture (0..1) and hands back the spot the game says it is. */
function shiftClick(mode, u, v) {
  mode.camera.aspect = 1920 / 1080;
  mode.camera.updateProjectionMatrix?.();
  mode.scene.updateMatrixWorld(true);
  return mode.clickTarget({ shiftKey: true, clientX: u * 1920, clientY: v * 1080, currentTarget: null });
}

function play(mode, landAt) {
  const bus = new SwingBus();
  bus.setGates(true, true);
  bus.onShot((e) => mode.onShot(e));
  assert(bus.emitShot({ speed: 0.62, direction: 0, loft: 0.28, source: "test", ballSpeedMs: 37.7, launchAngle: 0.156, landAt }));
}

const report = [];
const failures = [];
/** `ball`: where the ball is drawn; `over`: the ball has got where it was going. */
async function check(name, make, { ready = () => true, ball, over, spots, limit = 0.15, fps = 60 }) {
  for (const profile of ["kids", "adult"]) {
    setPlayerProfile(profile);
    for (const [u, v] of spots) {
      const mode = await make();
      mode.start();
      if (name === "robotfaltet") mode.effect = "rainbow"; // Exercise the rare sweep on every calibration shot.
      if (name === "bowling") mode.setChallenge(false); // Unobstructed aiming calibration
      for (let i = 0; i < 3000 && !ready(mode); i++) mode.update(1 / 60);
      assert(ready(mode), name + ": gets ready");
      const spot = shiftClick(mode, u, v);
      assert(spot && Number.isFinite(spot.x + spot.y + spot.z), `${name}: ${u},${v} is a spot`);
      play(mode, spot);
      let at = null;
      let nearest = Infinity;
      for (let i = 0; i < 16 * fps && !over(mode, spot); i++) {
        mode.update(1 / fps);
        at = ball(mode).clone();
        nearest = Math.min(nearest, Math.hypot(at.x - spot.x, at.z - spot.z));
      }
      assert(over(mode, spot), `${name}: the shot at ${u},${v} ends`);
      const off = Math.hypot(at.x - spot.x, at.z - spot.z);
      report.push([name, profile, `${u},${v}`, `${spot.x.toFixed(1)}, ${spot.y.toFixed(1)}, ${spot.z.toFixed(1)}`, off.toFixed(2)]);
      if (name === "knattecupen" || name === "hopptavling") {
        // After the clicked ball has stopped, the next fence must still have its ball on its tee.
        for (let i = 0; i < 60 * 3; i++) {
          mode.update(1 / fps);
          if (mode.phase === "ready") {
            mode.update(1 / fps);
            const d = Math.hypot(mode.ball.position.x - mode.tee.position.x, mode.ball.position.z - mode.tee.position.z);
            if (d > 0.05) failures.push(name + ": the next fence's ball is " + d.toFixed(2) + " m from its tee");
            break;
          }
        }
      }
      if (!(off < limit)) failures.push(`${name} (${profile}) ${u},${v}: ${off.toFixed(2)} m from the click (${JSON.stringify(spot)}, ball ${JSON.stringify(at)}, nearest ${nearest.toFixed(2)})`);
    }
  }
}

const load = async (path, cls) => (await import("../src/modes/" + path + ".ts"))[cls];
const isReady = (m) => m.phase === "ready";
const grass = [[0.5, 0.62], [0.3, 0.6], [0.72, 0.66], [0.55, 0.75], [0.12, 0.2]];
const rests = { ready: isReady, ball: (m) => m.ball.position, over: (m) => m.ballState === null || m.roll?.done, spots: grass };

// Block Chaos: the land, the sky, the buildings and the trees all over the picture, in two worlds
{
  const M = await load("arena/BlocksMode", "BlocksMode");
  const { WORLD_THEMES } = await import("../src/modes/arena/blocks/worlds.ts");
  let exact = 0;
  let clicks = 0;
  for (const world of [0, 2]) {
    for (let u = 0.05; u < 1; u += 0.1) {
      for (const v of [0.35, 0.5, 0.6, 0.7, 0.85]) {
        const mode = new M(audio, ctx);
        mode.start();
        if (world) mode.setWorld(WORLD_THEMES[world].id);
        const spot = shiftClick(mode, u, v);
        play(mode, spot);
        const lies = mode.roll !== null;
        let free = lies;
        const fps = [30, 60, 144][clicks % 3];
        for (let i = 0; i < 16 * fps && mode.phase === "flight"; i++) {
          mode.update(1 / fps);
          if (!mode.roll) free = false;
        }
        const off = Math.hypot(mode.lastBallPos.x - spot.x, mode.lastBallPos.z - spot.z);
        clicks += 1;
        if (off < 0.15) exact += 1;
        // nothing in the way: on the spot. Into a building or a tree: it stays about there.
        if (!(off < (free ? 0.15 : 12))) failures.push(`blocks ${world} ${u.toFixed(2)},${v}: ${off.toFixed(2)} m from ${JSON.stringify(spot)}`);
      }
    }
  }
  report.push(["blocks", "", clicks + " clicks", exact + " on the spot", ""]);
  assert(exact > clicks * 0.7, `${exact} of ${clicks} clicks in Block Chaos end on the spot`);
}
// A paddock visit lasts three throws, then a snack and a walk to the wash stall.
{
  const Day = await load("pony/HorseDayMode", "HorseDayMode");
  const day = new Day(ctx);
  day.start();
  const paddock = day.inner;
  const phases = new Set();
  for (let shot = 1; shot <= 3; shot++) {
    assert(day.gates().shot);
    play(day, shiftClick(day, .5, .67));
    for (let i = 0; i < 1200 && !day.gates().shot; i++) {
      day.update(1 / 60);
      phases.add(paddock.phase);
      if (paddock.phase === "feed" || paddock.phase === "walk") assert(!day.gates().shot);
    }
    assert.equal(paddock.shots, shot);
    if (shot < 3) {
      assert.equal(day.inner, paddock);
      assert(!phases.has("feed"));
    }
  }
  assert(phases.has("feed") && phases.has("walk") && paddock.apples >= 1);
  assert.equal(day.inner.id, "ponnyspa");
  day.restart();
  assert.equal(day.inner.shots, 0);
  assert(!day.inner.treat.visible && day.gates().shot);
  day.dispose();
}
// (a click in the pond or beyond the farm is helped back on to the trail, as any ball there is)
await check("runt-hagen", async () => new (await load("pony/RuntHagenMode", "RuntHagenMode"))(assets, audio, ctx), { ...rests, limit: 0.3, spots: grass.slice(0, 4) });
await check("guldapple", async () => new (await load("pony/GoldenAppleMode", "GoldenAppleMode"))(assets, audio, ctx), rests);
await check("ponnyspa", async () => new (await load("pony/PonySpaMode", "PonySpaMode"))(assets, audio, ctx), rests);
await check("target", async () => new (await load("arena/TargetGameMode", "TargetGameMode"))(ctx), { ...rests, over: (m) => m.phase === "show" });
await check("fotboll", async () => new (await load("arena/FootballMode", "FootballMode"))(audio, ctx), { ...rests, over: (m) => m.phase === "resolve", limit: 0.7, spots: [[0.4, 0.45], [0.6, 0.4], [0.5, 0.3], [0.45, 0.7], [0.6, 0.75]] });
await check("bandy", async () => new (await load("arena/BandyMode", "BandyMode"))(audio, ctx), { ...rests, ball: (m) => m.bandyBall.position, over: (m) => m.phase === "resolve", limit: 0.7, spots: [[0.4, 0.42], [0.6, 0.4], [0.5, 0.3], [0.45, 0.7], [0.6, 0.65]] });
await check("hockey", async () => new (await load("arena/HockeyMode", "HockeyMode"))(audio, ctx), { ...rests, ball: (m) => m.puckGroup.position, over: (m) => m.phase === "resolve", limit: 0.7, spots: [[0.4, 0.42], [0.6, 0.4], [0.5, 0.3], [0.45, 0.7], [0.6, 0.65]] });
await check("bowling", async () => new (await load("arena/BowlingMode", "BowlingMode"))(audio, ctx), { ready: isReady, ball: (m) => m.pos, over: (m, s) => m.pos.z <= s.z, limit: 0.4, spots: [[0.45, 0.45], [0.55, 0.5], [0.5, 0.6], [0.4, 0.4]] });
{
  const mode = new (await load("arena/BowlingMode","BowlingMode"))(audio,ctx);
  mode.start();
  assert.equal(mode.level, 0);
  mode.setStrikeRate(0);
  mode.onShot({speed:.6,direction:0,loft:0,landAt:{x:-2.29,y:.28,z:-8.85661}});
  for(let n=0;n<600&&mode.pos.z>-8.85;n++)mode.update(1/60);
  assert(mode.pos.y>.4 && mode.pos.x>-2);
  mode.restart();
  mode.setChallenge(false);
  mode.setStrikeRate(0);
  for (const x of [-7.18,7.18,0]) {
    const score=mode.score;
    mode.onShot({speed:.6,direction:0,loft:0,landAt:{x,y:0,z:-16.95}});
    for(let n=0;n<600&&mode.phase==="roll";n++) mode.update(1/60);
    assert.equal(mode.phase,"resolve");
    assert.equal(mode.sideHits.length>0, x!==0);
    assert.equal(mode.score-score,x===0 ? 300 : 0);
    for(let n=0;n<160;n++) mode.update(1/60);
    assert.equal(mode.sideHits.length,0);
  }
  mode.setChallenge(true);
  const roll = x => {
    mode.onShot({speed:.6,direction:0,loft:0,landAt:{x,y:0,z:-17}});
    let jumps=0;
    for(let n=0;n<600&&mode.phase!=="ready";n++){
      const before=mode.vel.y;
      mode.update(1/60);
      if(before<=4&&mode.vel.y>4) jumps++;
    }
    assert.equal(mode.phase,"ready");
    return jumps;
  };
  const visible = () => mode.pins.filter(p=>p.mesh.visible).length;
  roll(1.34);
  assert.equal(mode.level,0);
  assert(visible()>0 && visible()<6, "partial hits leave a spare");
  const spare = visible();
  mode.setChallenge(false);
  assert.equal(visible(),10);
  mode.setChallenge(true);
  assert.equal(visible(),spare);
  roll(7.18); roll(-7.18);
  assert.equal(visible(),spare);
  assert.equal(mode.challenge.root.children.length,0,"open lane after two misses");
  roll(0);
  assert.equal(mode.level,1);
  assert.equal(mode.round.stars,1);
  assert.equal(mode.totalPins,16,"six challenge pins plus ten in classic, no duplicate points");
  mode.restart();
  for(let lane=0;lane<10;lane++) {
    const limit=lane===6?5:4;
    for(let i=0;i<limit;i++) {
      assert.equal(mode.level,lane);
      if(i===limit-1) assert(mode.round.open);
      roll(i%2?-7.18:7.18);
    }
    assert.equal(mode.level,(lane+1)%10,"no deadlock on misses");
    assert.equal(mode.round.stars,0);
    assert.equal(mode.round.rolls,0);
  }
  mode.restart();
  for(let i=0;i<10;i++) {
    assert.equal(visible(),[6,3,3,6,4,3,6,7,9,10][i]);
    if (i===3) {
      mode.camera.updateMatrixWorld(true);
      const [ramp, rail] = mode.challenge.pieces.map(p => p.gate);
      const screenY = (y,z) => new THREE.Vector3(0,y,z).project(mode.camera).y * 540;
      assert(screenY(0,rail.z+.16)-screenY(ramp.height+.045,ramp.z) >= 16, "visible lane between ramp and barrier");
      for (const speed of [5.4, 8, 15, 30]) {
        const pos = new THREE.Vector3(0,.28,ramp.z+.01);
        const vel = new THREE.Vector3(0,0,-speed);
        const contacts = [];
        for (let frame=0;frame<100 && pos.z>rail.z;frame++) {
          const prev = pos.clone();
          vel.y -= 14.5/60;
          vel.z = Math.min(-5.4,vel.z*(1-.08/60));
          pos.addScaledVector(vel,1/60);
          const hit = mode.challenge.roll(prev,pos,vel,.28);
          if (hit) contacts.push(hit);
        }
        assert.deepEqual(contacts,["jump"],"clear the rail at "+speed);
      }
    }
    if(i===4 || i===9) {
      // Time the moving rail so the middle is open when the ball arrives.
      mode.clock = Math.PI / 3.3 - (i===4 ? .71 : .36);
    }
    if(i===6) {
      roll(-1.85);
      assert.equal(mode.level,6);
      assert.equal(visible(),3,"opposite bank remains standing");
    }
    const jumps = roll(i===1 ? -1.85 : i===2 || i===6 ? 1.85 : 0);
    assert.equal(mode.round.stars, ((i+1)%10)*3, "full marks for an on-par clearance at "+i);
    assert.equal(mode.level,(i+1)%10);
    if (i===3) {
      mode.setChallenge(false);
      assert.equal(mode.level,-1);
      mode.setChallenge(true);
      assert.equal(mode.level,4);
    }
    if(i===8) assert.equal(jumps,2);
  }
  mode.dispose();
}

await check("garden-3d", async () => new (await load("train/GardenDefenceMode", "GardenDefenceMode"))(audio, ctx), { ready: isReady, ball: (m) => m.ballGroup.position, over: (m) => m.phase !== "shot", limit: 1.05, spots: grass });
await check("garden-adventure", async () => new (await load("train/GardenAdventureMode", "GardenAdventureMode"))(audio, ctx), { ready: isReady, ball: (m) => m.ball.position, over: (m) => m.phase !== "flight", limit: 0.5, spots: grass });
await check("zombie", async () => new (await load("train/ZombieTrainMode", "ZombieTrainMode"))(audio, ctx), { ready: isReady, ball: (m) => m.ball.position, over: (m) => m.phase === "resolve", spots: grass });

const jumpers = [[0.5, 0.62], [0.3, 0.7], [0.7, 0.75]];
const rolled = { ready: isReady, ball: (m) => m.ball.position, over: (m) => m.roll?.done, spots: jumpers };
await check("knattecupen", async () => new (await load("pony/KnattecupenMode", "KnattecupenMode"))(assets, audio, ctx), rolled);
await check("hopptavling", async () => new (await load("pony/ShowJumpingMode", "ShowJumpingMode"))(assets, audio, ctx), rolled);
await check("galopplopp", async () => new (await load("pony/GallopRaceMode", "GallopRaceMode"))(assets, audio, ctx), rolled);
await check("robotfaltet", async () => {
  const M = await load("train/TrainMode", "TrainMode");
  // (its picture is drawn through a composer that needs a graphics card: the game is run without it)
  const { TrainWorld } = await import("../src/modes/train/TrainWorld.ts");
  const { RobotHighlight } = await import("../src/modes/train/robotHighlight.ts");
  const { ShotCamera } = await import("../src/modes/train/shotCamera.ts");
  const world = new TrainWorld();
  const quiet = new Proxy({}, { get: () => noop });
  return Object.assign(Object.create(M.prototype), {
    id: "robotfaltet", rainbowDir: new THREE.Vector3(), rainbowStart: new THREE.Vector3(), highlight: new RobotHighlight(), vortexDuration: 1.4, pullFrom: new THREE.Vector3(), lookFrom: new THREE.Vector3(), audio, hud: quiet, composer: quiet, world, scene: world.scene, camera: new THREE.PerspectiveCamera(56, 16 / 9, 0.1, 1250),
    shotCam: new ShotCamera({ teeOffset: new THREE.Vector3(0, 2.05, 6.2), teeLookOffset: new THREE.Vector3(0, 0.95, -18), baseFov: 56, zoomFov: 40, impactFov: 50, minHoldTime: 0.65, maxHoldTime: 1.05, holdFraction: 0.36, chaseBack: 9.2, chaseUp: 3.1, chaseSide: 2.7, minY: 2.1 }),
    phase: "travel", shots: 0, knockedTotal: 0, hits: 0, element: 0, timer: 0, soundCooldown: 0, path: [], cursor: 0, duration: 0, heading: 0, speed: 0, previous: new THREE.Vector3(),
  });
}, { ready: (m) => m.phase === "wait", ball: (m) => m.world.energy.position, over: (m) => m.phase === "resolve", spots: grass });

// the paddock: with the ponies out, the ball stops on the click and a pony fetches it
{
  const M = await load("pony/PonyMode", "PonyMode");
  const { TEE } = await import("../src/modes/pony/PaddockWorld.ts");
  const mode = new M(assets, audio, new Proxy({}, { get: () => noop }));
  mode.phase = "ready";
  mode.beginFetch = noop; // (no ponies are out in this test)
  mode.camera.position.set(TEE.x, 2.4, TEE.z + 6);
  mode.camera.lookAt(0, 0.4, -4);
  const spot = shiftClick(mode, 0.35, 0.6);
  play(mode, spot);
  for (let i = 0; i < 900 && mode.phase === "flight" && !mode.roll.done; i++) mode.updateFlight(1 / 60);
  const at = mode.world.ball.position;
  report.push(["ponny", "", "0.35,0.6", `${spot.x.toFixed(1)}, ${spot.y.toFixed(1)}, ${spot.z.toFixed(1)}`, Math.hypot(at.x - spot.x, at.z - spot.z).toFixed(2)]);
  assert(Math.hypot(at.x - spot.x, at.z - spot.z) < 0.15, "pony: on the spot");
}

// the boss: each of its weak spots is clicked, and the ball goes for the point that was clicked
{
  const M = await load("fantasy/BossBattleMode", "BossBattleMode");
  setPlayerProfile("adult");
  const page = globalThis.document;
  const el = new Proxy(function () {}, { get: (o, k) => (k === Symbol.toPrimitive ? () => "" : k === Symbol.iterator ? function* () {} : k === "length" ? 0 : k === "querySelector" || k === "getElementById" || k === "parentElement" ? () => null : k in o && k !== "name" ? o[k] : el), set: () => true, apply: () => el });
  globalThis.document = new Proxy({}, { get: (_, k) => (k === "getElementById" || k === "querySelector" ? () => null : k === "createElement" ? (t) => (t === "canvas" ? page.createElement(t) : el) : el) });
  let struck = 0;
  let zones = 0;
  {
    for (let z = 0; z < 9; z++) {
      const mode = new M(ctx);
      mode.start();
      if (z >= mode.zones.length) break;
      zones += 1;
      for (let i = 0; i < 30; i++) mode.update(1 / 60);
      mode.camera.aspect = 1920 / 1080;
      mode.camera.updateProjectionMatrix();
      mode.scene.updateMatrixWorld(true);
      const q = mode.zones[z].worldPos.clone().project(mode.camera);
      const click = { shiftKey: true, clientX: ((q.x + 1) / 2) * 1920, clientY: ((1 - q.y) / 2) * 1080, currentTarget: null };
      const spot = mode.spotUnder(click);
      // (the boss's body would take the ball on its way in: here it is let through, to see where it was going)
      mode.resolveImpact = noop;
      mode.onCanvasPointer(click);
      let near = Infinity;
      for (let i = 0; i < 400 && mode.ballState; i++) {
        mode.update(1 / 60);
        near = Math.min(near, mode.ballMesh.position.distanceTo(spot));
      }
      if (near < 1.2) struck += 1;
      else console.log("boss zone", z, near.toFixed(2), spot);
    }
    assert(zones > 0 && struck === zones, `${struck} of ${zones} clicks on the boss go where they were made`);
    report.push(["boss", "adult", zones + " clicks", struck + " on the spot", ""]);
  }
}

// the robot train: the point of the picture that is clicked is the point the ball is sent at
{
  const M = await load("train/RailShooterMode", "RailShooterMode");
  {
    const mode = new M(audio, ctx);
    mode.start();
    for (let i = 0; i < 3000 && mode.phase !== "aim"; i++) mode.update(1 / 60);
    assert.equal(mode.phase, "aim");
    const station = [mode.stage, mode.ballsLeft, mode.bossHp];
    for (let i = 0; i < 120 * 60; i++) mode.update(1 / 60);
    assert.equal(mode.gates().shot, true);
    assert.deepEqual([mode.stage, mode.ballsLeft, mode.bossHp], station);
    for (const [px, py] of [[600, 300], [900, 500], [1200, 420]]) {
      const w = mode.platePoint(px, py, new THREE.Vector3(), 0.5);
      mode.camera.updateMatrixWorld();
      const q = w.project(mode.camera);
      const spot = mode.clickTarget({ clientX: ((q.x + 1) / 2) * 1920, clientY: ((1 - q.y) / 2) * 1080, currentTarget: null });
      assert(Math.hypot(spot.x - px, spot.y - py) < 6, `train: ${px},${py} is ${JSON.stringify(spot)}`);
    }
    report.push(["train", "", "3 points", "in the plate's pixels", ""]);
  }
}

// the whole way from the mouse to the game: the spot follows the shot through the bus
{
  const { KeyboardControls } = await import("../src/core/input.ts");
  window.setTimeout = (fn) => (fn(), 0);
  const bus = new SwingBus();
  bus.setGates(true, true);
  let got = null;
  bus.onShot((e) => (got = e));
  new KeyboardControls(bus, { onFullscreen: noop, onBack: noop, onRestart: noop }).fireAt({ x: 1, y: 2, z: -3 });
  assert.deepEqual(got?.landAt, { x: 1, y: 2, z: -3 });
}

console.table(report);
assert.deepEqual(failures, []);
console.log("clickShotTest OK");
