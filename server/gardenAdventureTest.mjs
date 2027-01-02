// Trädgårdsäventyret: the whole journey is played here, from the gate to the clock and into the next one, with all
// sorts of swings. One ball is one deed, after every ball one gets on, and nothing ever stops or asks.
import assert from "node:assert/strict";
import { registerHooks } from "node:module";

registerHooks({
  resolve(id, context, next) {
    return next(id.startsWith(".") && !/\.\w+$/.test(id) ? id + ".ts" : id, context);
  },
});

const noop = () => {};
const gl = new Proxy({}, { get: (o, k) => (k === "measureText" ? () => ({ width: 10 }) : k in o ? o[k] : () => gl), set: (o, k, v) => ((o[k] = v), true) });
const disk = new Map();
globalThis.window = {
  innerWidth: 1920, innerHeight: 1080, setTimeout: () => 0, clearTimeout: noop, addEventListener: noop, removeEventListener: noop, location: { search: "" },
  localStorage: { getItem: (k) => disk.get(k) ?? null, setItem: (k, v) => void disk.set(k, String(v)), removeItem: (k) => void disk.delete(k) },
};
globalThis.document = { createElement: () => ({ getContext: () => gl, style: {}, width: 0, height: 0 }) };

const { STOPS, LANDS, BOSS_HEARTS, loadJourney, firstStopOf } = await import("../src/modes/train/journey/story.ts");
const { STREAMS, LEG, stopZ, deedZ, roadX, roadY, groundY, landAt } = await import("../src/modes/train/journey/land.ts");
const { GardenAdventureMode } = await import("../src/modes/train/GardenAdventureMode.ts");

// ---- the journey on paper
{
  assert.equal(LANDS.length, 8);
  assert.equal(new Set(LANDS.map((l) => l.boss)).size, LANDS.length, "every land has a boss of its own");
  assert.equal(STOPS.at(-1).kind, "bell");
  assert.equal(new Set(STOPS.map((s) => s.kind)).size, 11, "every kind of deed is met");
  for (const [i, l] of LANDS.entries()) {
    const here = STOPS.filter((s) => s.land === i);
    assert.equal(here.filter((s) => s.kind === "boss").length, BOSS_HEARTS, l.sv);
    assert(new Set(here.map((s) => s.kind)).size >= 4, l.sv + ": different things to do");
    assert.equal(here[0].n, firstStopOf(i));
    assert(Math.abs(landAt(stopZ(here[2].n)) - i) < 0.01, l.sv + ": the ground is that land's own");
  }
  for (let n = 0; n < STOPS.length; n++) {
    const z = stopZ(n);
    assert(STREAMS.every((s) => Math.abs(z - s) > 5.5), `stop ${n} is on dry land`);
    assert(Math.abs(groundY(roadX(z), z) - roadY(z)) < 0.05, `stop ${n}: the road lies on the ground`);
    assert(Math.abs(roadY(z) - roadY(z - LEG)) < 9, `stop ${n}: no cliff on the way to the next`);
  }
  for (const s of STREAMS) assert(groundY(roadX(s), s) < roadY(s) - 2.5, "there is a stream under the bridge");
}

// ---- and on foot
let rewards = 0;
let tally = 0;
const quiet = new Proxy({}, { get: () => noop });
const ctx = {
  assets: {}, audio: quiet, renderer: { domElement: null }, overlay: {}, setHint: noop, setChoice: (c) => assert(!c, "nobody is asked anything"), showResults: (on) => assert(!on, "no results in the way"),
  showStats: (s) => { if (s && Number(s.scoreValue) > tally) rewards++; tally = s ? Number(s.scoreValue) : tally; }, reward: () => void rewards++, switchMode: noop,
};
const mode = new GardenAdventureMode(quiet, ctx);
mode.start();
assert.equal(mode.phase, "ready");
assert.equal(mode.journey.stop, 0);

// A CPU renderer must not reuse the high-density sculpture warmed by another game.
{
  const { zombieParts } = await import("../src/modes/train/garden/zombie.ts");
  const detailed = zombieParts(0, 1.5);
  const draft = zombieParts(0, 3);
  assert(draft.head.index.length < detailed.head.index.length);
  assert.equal(zombieParts(0, 1.5), detailed);
  assert.equal(zombieParts(0, 3), draft);
}

// Reduce tessellation without removing scenery, changing the seeded placement
// or moving the bell target in the software-rendered journey.
{
  const { buildCastle } = await import("../src/modes/train/journey/land.ts");
  const { buildHat } = await import("../src/modes/train/garden/cast.ts");
  const triangles = root => {
    let count = 0;
    root.traverse(o => {
      if (o.isMesh) count += (o.geometry.index?.count ?? o.geometry.attributes.position.count) / 3;
    });
    return count;
  };
  const full = mode.world.castle;
  const draft = buildCastle(true);
  assert(draft.clock.position.equals(full.clock.position));
  const layout = castle => castle.group.children.map(o => [...o.position, ...o.quaternion, ...o.scale]);
  assert.deepEqual(layout(draft), layout(full));
  assert(triangles(draft.group) < triangles(full.group));
  assert(triangles(buildHat("moss", true)) < triangles(buildHat("moss")));
}

// Software culling compacts visible instances. Restoring full detail must
// preserve the original seeded positions, including flowers and stalks.
{
  const growth = mode.world.growth;
  const counts = (software) => {
    growth.update(0, 0, software);
    return growth.stretches.map(s => s.mesh.count);
  };
  const full = counts(false);
  const reduced = counts(true);
  assert(growth.stretches.some((s, i) => s.grass && s.mesh.visible && reduced[i] < full[i] / 3));
  growth.stretches.forEach((s, i) => {
    if (!s.grass) assert.equal(reduced[i], full[i]);
  });
  const nearby = growth.stretches.filter(s => s.mesh.visible);
  const snapshot = () => nearby.map(({mesh:m}) => [
    m.count, m.instanceMatrix.array.slice(0,16*m.count), m.instanceColor.array.slice(0,3*m.count),
  ]);
  const seeded = snapshot();
  const camera = mode.camera.clone();
  camera.position.set(0,4,6);
  camera.lookAt(0,1,-18);
  camera.updateMatrixWorld();
  const start = camera.quaternion.clone();
  growth.cullForCamera(camera);
  const front = snapshot();
  assert(front.some(([count],i) => count < seeded[i][0]));
  assert(front.some(([count]) => count > 0));
  camera.rotateY(Math.PI);
  camera.updateMatrixWorld();
  growth.cullForCamera(camera);
  assert.notDeepEqual(snapshot(),front);
  camera.quaternion.copy(start);
  camera.updateMatrixWorld();
  growth.cullForCamera(camera);
  assert.deepEqual(snapshot(),front);
  assert.deepEqual(counts(false), full);
  counts(true);
  assert.deepEqual(snapshot(),seeded);
  counts(false);
}

const swings = [
  { speed: 0.6, direction: 0, loft: 0.3 }, // as it should be
  { speed: 0.05, direction: 0.4, loft: 0.1 }, // a topped little thing to the right
  { speed: 1, direction: -0.6, loft: 0.5, ballSpeedMs: 72, launchAngle: 0.5 }, // a big hook
  { speed: 0.4, direction: 0.1, loft: 0.9, ballSpeedMs: 20, launchAngle: 0.8 }, // up in the air
  { speed: 0.7, direction: -0.05, loft: 0.3, ballSpeedMs: 40, launchAngle: 0.25 },
];
let longest = 0;
let total = 0;
let met = new Set();
for (let n = 0; n < STOPS.length; n++) {
  assert.equal(mode.phase, "ready", `ball ${n}: the tee is free`);
  assert.equal(mode.journey.stop, n, `ball ${n} is hit at stop ${n}`);
  assert(mode.camAt.distanceTo(mode.wantAt) < 1e-5, "camera settled before shot " + n);
  assert(mode.camLook.distanceTo(mode.wantLook) < 1e-5, "aim settled before shot " + n);
  met.add(STOPS[n].kind);
  if (STOPS[n].kind === "boss") assert.equal(mode.boss.hearts, BOSS_HEARTS - STOPS[n].i, "every ball costs the boss a heart");
  const friends = mode.journey.friends;
  mode.onShot({ source: "test", at: 0, ...swings[n % swings.length] });
  assert.equal(mode.gates().shot, false, "one ball at a time");
  let wait = 0;
  while (!mode.gates().shot && mode.phase !== "finale" && wait < 20) {
    mode.update(1 / 30);
    wait += 1 / 30;
  }
  if (STOPS[n].kind !== "bell") longest = Math.max(longest, wait);
  if (STOPS[n].kind === "cage") assert.equal(mode.journey.friends, friends + 1, "a friend is free");
  assert.equal(rewards, n + 1, `ball ${n} (${STOPS[n].kind}) counts as a hit`);
  assert(mode.sleepers.length < 48 && mode.flyers.length < 60, "the road behind is cleared");
  if (n === 40) assert.equal(loadJourney().stop, 41, "the place is remembered");
}
assert.equal(mode.phase, "finale", "the clock rings");
total = mode.journey.zombies;
assert(longest < 7, `at most a few seconds from ball to ball (${longest.toFixed(1)})`);
assert.equal(met.size, 11);
  assert(STOPS.some((s) => s.kind === "lantern") && STOPS.some((s) => s.kind === "chest"), "the new lantern and treasure stops are on the trail");
  assert(STOPS.length >= 96, `the journey is longer than before (${STOPS.length} balls)`);

// Let the finale play. No shot or menu input should be required.
for (let i=0; i<360; ++i) {
  assert.equal(mode.gates().shot, false);
  mode.update(1 / 30);
}
for (let i = 0; i < 80; i++) mode.update(1 / 30);
assert.equal(mode.phase, "ready");
assert.deepEqual([mode.journey.stop, mode.journey.lap], [0, 2]);
assert.deepEqual([loadJourney().stop, loadJourney().lap], [0, 2]);

// taken up again anywhere, it is as if one had never been away
for (const n of [21, 23, 24, 43, 63, 87, STOPS.length - 2]) {
  mode.begin({ stop: n, lap: 1, shots: 0, zombies: 0, friends: 2 });
  for (let i = 0; i < 20; i++) mode.update(1 / 30);
  assert.equal(mode.phase, "ready");
  if (STOPS[n].kind === "boss") assert(mode.boss, "the boss is there");
  assert.equal(mode.hero.group.position.y > groundY(mode.hero.group.position.x, mode.hero.group.position.z) - 0.2, true, "on the ground");
}
// anything at any time: balls while the last one is still flying, clicks, a tab that slept, a restart in the middle
{
  let seed = 7;
  const r = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  mode.restart();
  assert.deepEqual([mode.journey.stop, loadJourney().stop], [0, 0]);
  const count = () => {
    let n = 0;
    mode.scene.traverse(() => n++);
    return n;
  };
  let most = 0;
  for (let i = 0; i < 6000; i++) {
    const dice = r();
    if (dice < 0.05) mode.onShot({ source: "test", at: 0, speed: r(), direction: r() * 3 - 1.5, loft: r(), ballSpeedMs: r() * 90, launchAngle: r() * 1.4 - 0.1 });
    else if (dice < 0.055) mode.onShot({ source: "test", at: 0, speed: 0.6, direction: 0, loft: 0.3, landAt: { x: r() * 60 - 30, y: 0, z: mode.from.z - r() * 50 } });
    else if (dice < 0.056) mode.restart();
    else if (dice < 0.06) mode.onBallReady();
    mode.update(dice > 0.99 ? 5 : 1 / (20 + r() * 124));
    const p = mode.camera.position;
    assert(Number.isFinite(p.x + p.y + p.z) && p.y > groundY(p.x, p.z), "the camera is above the ground");
    most = Math.max(most, count());
  }
  assert(most < 2600, `the scene does not grow (${most})`);
}
mode.dispose();
console.log(`gardenAdventureTest OK: ${STOPS.length} balls through ${LANDS.length} lands, ${Math.round(-stopZ(STOPS.length))} m, longest wait ${longest.toFixed(1)} s, ${total} zombies`);
