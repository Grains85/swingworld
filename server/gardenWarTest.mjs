// Trädgårdskriget: the world waits for the player, every ball hits somebody, nothing can be lost, and it goes on
// from level to level by itself. Played with beginners' balls, crooked balls and long ones.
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
  localStorage: { getItem: (k) => disk.get(k) ?? null, setItem: (k, v) => void disk.set(k, String(v)) },
};
globalThis.document = { createElement: () => ({ getContext: () => gl, style: {}, width: 0, height: 0 }) };

const { GardenWar, laneOf, rowOf, ROWS } = await import("../src/modes/train/gardenWar.ts");
const { GardenWarMode } = await import("../src/modes/train/GardenWarMode.ts");
const rad = (deg) => (deg * Math.PI) / 180;

assert.deepEqual([-20, -5, -2, 0, 2, 5, 20].map((d) => laneOf(rad(d))), [0, 0, 1, 1, 1, 2, 2], "left, straight, right");
assert.equal(rowOf(5), 0, "a topped ball is on the board too");
assert.equal(rowOf(400), ROWS - 1);

const asked = [];
const ctx = { renderer: { domElement: null }, setHint: noop, setChoice: (c) => c && asked.push("choice"), showResults: (on) => on && asked.push("results"), showStats: noop };
const mode = new GardenWarMode(new Proxy({}, { get: () => noop }), ctx);
mode.start();

// nobody moves until somebody has swung
const where = () => mode.war.foes.map((f) => [f.id, f.lane, f.row].join()).join(" ");
const before = where();
for (let i = 0; i < 60 * 30; i++) mode.update(1 / 30);
assert.equal(where(), before, "a minute without a ball changes nothing");
assert.equal(mode.phase, "ready");

const shot = (speed, deg) => ({ speed: 0.6, direction: rad(deg), loft: 0.3, ballSpeedMs: speed, launchAngle: 0.3, source: "test", at: 0 });
let longest = 0;
let last = 1;
let n = 0;
const lengths = [];
const kills = [];
for (; mode.war.level < 26 && n < 1200; n++) {
  const done = mode.war.foes.length;
  mode.onShot(shot([12, 20, 31, 44, 58, 70][n % 6], (((n * 7) % 13) - 6) * 2.2));
  const s = mode.lastShot;
  assert.ok(s.gone.length + s.sparked.length + s.hurt.length > 0 || s.bossHit, `ball ${n} hits somebody (${done} there)`);
  kills.push(s.gone.length + s.sparked.length);
  let t = 0;
  for (; mode.phase !== "ready" && t < 20; t += 1 / 30) mode.update(1 / 30);
  longest = Math.max(longest, t);
  for (let i = 0; i < 20; i++) mode.update(1 / 30);
  assert.ok(mode.war.foes.length >= 4 || mode.war.boss, "there is always somebody to hit");
  assert.ok(mode.war.foes.length <= 24, "but never a crush: " + mode.war.foes.length);
  assert.equal(mode.walkers.size, mode.war.foes.length, "everybody in the rules is on the paths, and nobody else");
  if (mode.war.level !== last) {
    lengths.push(n + 1 - lengths.reduce((a, b) => a + b, 0));
    last = mode.war.level;
  }
}
assert.equal(mode.war.level, 26, "it goes on and on");
assert.deepEqual(asked, [], "and never stops to ask");
assert.ok(Math.min(...lengths) >= 7 && Math.max(...lengths) <= 32, "a level is neither over at once nor endless: " + lengths.join(" "));
assert.ok(longest < 3.2, "the next ball can be hit almost at once: " + longest.toFixed(1) + " s");
assert.ok(mode.flyers.length < 40);

// it carries on where one left off, and starting over starts over
assert.equal(JSON.parse(disk.get("swingworld.tradgardskriget")).level, 26);
mode.start();
assert.equal(mode.war.level, 26);
mode.restart();
assert.equal(mode.war.level, 1);
mode.dispose();

// even somebody who only ever hits straight and short gets on
const lazy = new GardenWar(1);
for (let i = 0; i < 60; i++) lazy.step(lazy.shoot(1, 0).bossDown);
assert.ok(lazy.level >= 3, "straight and short is enough: level " + lazy.level);

console.log(`gardenWarTest OK: 25 levels in ${n} balls (${Math.min(...lengths)}-${Math.max(...lengths)} each), ${(kills.reduce((a, b) => a + b) / kills.length).toFixed(1)} zombies a ball, longest wait ${longest.toFixed(1)} s`);

// Played with the mouse the ball lands where it was clicked: a foe only falls if the ball lands within its hit radius.
{
  const laneX = (l) => (l - 1) * 9.2;
  const rowZ = (r) => -3.2 - r * 5.4;
  const w = new GardenWar(1);
  const f = w.foes.find((o) => o.lane === 1 && o.row === 2);
  assert.ok(f, "a zombie stands on the middle path, row 2");
  const before = w.foes.length;
  const miss = w.shootAt(laneX(1) + 7.5, rowZ(2) + 9, 4);
  assert.equal(miss.gone.length + miss.hurt.length + miss.sparked.length, 0, "a mouse ball far from every zombie hits nobody");
  assert.equal(w.foes.length, before, "nobody falls when the ball lands elsewhere");
  const hit = w.shootAt(laneX(1) + 1, rowZ(2) + 1, 4);
  assert.ok(hit.gone.some((o) => o.id === f.id), "a mouse ball landing within the hit radius fells the zombie");
  const k = new GardenWar(1);
  const kf = k.foes.find((o) => o.lane === 1 && o.row === 2);
  const kid = k.shootAt(laneX(1) + 4.8, rowZ(2), 5.5);
  assert.ok(kid.gone.some((o) => o.id === kf.id), "kids get the generous radius");
  console.log("gardenWarTest mouse hit radius OK");
}

// A shared lawn should not grant the next player's click radius to the shooter.
{
  const P = await import("../src/core/party.ts");
  const { setRoundPlayer } = await import("../src/modes/fantasy/course/roundSetup.ts");
  P.setPartyCount(2);
  P.resetParty();
  setRoundPlayer(0, { assist: 1 });
  setRoundPlayer(1, { assist: 3 });
  for (const seat of [0, 1]) {
    const trial = new GardenWarMode(new Proxy({}, { get: () => noop }), ctx);
    trial.start();
    const centre = trial.war.foes.find(f => f.lane === 1 && f.row === 2);
    assert.ok(centre);
    P.partyShot();
    trial.onShot({ speed: .5, loft: .2, direction: 0, landAt: { x: 4.8, y: 0, z: -14 } });
    P.partyShotDelivered();
    assert.equal(trial.lastShot.gone.includes(centre), seat === 1, "shooter radius for seat " + seat);
    trial.dispose();
  }
}
