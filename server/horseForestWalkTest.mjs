// Automated test for HorseForestWalkMode (Skogspromenad med häst):
// Verifies all 6 forest stretches, 37 stops, all 7 interactive behaviors (eat, drink, apple, bridge, lantern, meadow, finale),
// horse idle animations (Eating at bush, Idle_Headlow at brook, Walk/Gallop on travel), woodland animals, coat switching,
// Barn-läge forgiveness, camera safety, and scene hygiene.
import assert from "node:assert/strict";
import { registerHooks } from "node:module";

registerHooks({
  resolve(id, context, next) {
    return next(id.startsWith(".") && !/\.\w+$/.test(id) ? id + ".ts" : id, context);
  },
});

const { HorseForestWalkMode } = await import("../src/modes/pony/HorseForestWalkMode.ts");
const { FOREST_STRETCHES, WALK_STOPS, WALK_COATS, ANIMAL_BY_STOP } = await import("../src/modes/pony/forest/story.ts");
const { groundY, stopZ } = await import("../src/modes/pony/forest/path.ts");

const played = [];
const quietAudio = new Proxy(
  {},
  {
    get(_t, prop) {
      return () => {
        played.push(String(prop));
      };
    },
  },
);

let rewards = 0;
const ctx = {
  assets: { sol: null },
  audio: quietAudio,
  renderer: {},
  overlay: {},
  setHint() {},
  setChoice() {},
  showResults() {},
  showStats() {},
  switchMode() {},
  enterWorld() {},
  onPonyReward() {},
  onPonySelect() {},
  onTrainResults() {},
  reward() {
    rewards += 1;
  },
};

assert.equal(FOREST_STRETCHES.length, 6, "6 forest stretches");
assert.equal(WALK_STOPS.length, 37, "36 stretch stops + 1 golden finale");

const kindsPresent = new Set(WALK_STOPS.map((s) => s.kind));
for (const k of ["eat", "drink", "apple", "bridge", "lantern", "meadow", "finale"]) {
  assert(kindsPresent.has(k), `WalkKind ${k} must be present`);
}

const animalsPresent = new Set(ANIMAL_BY_STOP);
for (const a of ["rabbit", "squirrel", "fox", "deer", "owl", "ducks", "birds", "butterflies"]) {
  assert(animalsPresent.has(a), `Woodland animal ${a} must appear along the trail`);
}

const mode = new HorseForestWalkMode({ sol: null }, quietAudio, ctx);
assert.equal(mode.id, "horse-walk");
assert.equal(mode.phase, "ready");
assert.equal(WALK_STOPS[0].kind, "eat");
assert.equal(mode.horse.currentClip, "Eating", "Horse starts eating from the first berry bush until shot");

// Verify coat cycling
const initialCoat = mode.save.coat;
const nextCoat = mode.cycleCoat();
assert.notEqual(nextCoat, initialCoat, "Coat switcher cycles coats");
assert(WALK_COATS.includes(nextCoat));

// Verify drinking stop uses Idle_Headlow
const firstDrink = WALK_STOPS.findIndex((s) => s.kind === "drink");
assert(firstDrink > 0);
mode.begin({ stop: firstDrink, lap: 1, shots: 0 }, true);
assert.equal(mode.horse.currentClip, "Idle_Headlow", "Horse lowers head to drink at forest brook until shot");

// Verify every single stop from 0 -> finale advances smoothly on any shot (Barn-läge forgiveness!)
mode.begin({ stop: 0, lap: 1, shots: 0 }, true);
const clipsSeen = new Set();

function stepUntil(pred, maxSteps = 400) {
  for (let i = 0; i < maxSteps; i++) {
    mode.update(1 / 30);
    clipsSeen.add(mode.horse.currentClip);
    if (pred()) return i;
  }
  throw new Error("Timed out waiting for condition at stop " + mode.save.stop + " phase=" + mode.phase);
}

for (let s = 0; s < WALK_STOPS.length - 1; s++) {
  assert.equal(mode.save.stop, s);
  assert.equal(mode.phase, "ready");

  // Verify idle animation matches stop kind before the player swings
  if (WALK_STOPS[s].kind === "eat") assert.equal(mode.horse.currentClip, "Eating");
  if (WALK_STOPS[s].kind === "drink") assert.equal(mode.horse.currentClip, "Idle_Headlow");

  // Hit even a soft/off-center shot — every shot advances the horse!
  mode.onShot({
    source: "test",
    at: s,
    speed: s % 4 === 0 ? 0.82 : 0.35,
    direction: s % 2 === 0 ? -0.35 : 0.35,
    loft: 0.25,
  });
  assert.equal(mode.phase, "flight");

  // Wait until arrival at next stop
  stepUntil(() => mode.save.stop === s + 1 && (mode.phase === "ready" || mode.phase === "finale"));

  // Camera must always stay safely above ground
  const p = mode.camera.position;
  assert(Number.isFinite(p.x + p.y + p.z), "Camera position finite");
  assert(p.y > groundY(p.x, p.z) + 0.5, "Camera stays above forest ground");
}

assert.equal(mode.save.stop, WALK_STOPS.length - 1, "Reached the Golden Meadow Finale");
assert.equal(mode.phase, "finale", "Finale phase active");
assert.equal(rewards, WALK_STOPS.length - 1, "Every shot rewarded");
assert(clipsSeen.has("Eating"), "Played Eating clip");
assert(clipsSeen.has("Idle_Headlow"), "Played Idle_Headlow drinking clip");
assert(clipsSeen.has("Walk"), "Played Walk clip");
assert(clipsSeen.has("Gallop"), "Played Gallop clip");
assert(played.includes("fairyChime"), "Played fairyChime at lantern stops");
assert(played.includes("duckQuack"), "Played duckQuack at bridge stops");
assert(played.includes("waterSkip"), "Played waterSkip at brook stops");
assert(played.includes("podiumFanfare"), "Played podiumFanfare at finale");

// Verify a shot after the finale hold starts lap 2 cleanly
for (let i = 0; i < 90; i++) mode.update(1 / 30);
assert.equal(mode.gates().shot, true, "Finale unlocks for next walk");
mode.onShot({ source: "test", at: 99, speed: 0.5, direction: 0, loft: 0.3 });
assert.equal(mode.save.stop, 0, "Starts fresh walk at stop 0");
assert.equal(mode.save.lap, 2, "Incremented lap to 2");

mode.dispose();
console.log(
  `horseForestWalkTest OK: ${WALK_STOPS.length} stops across ${FOREST_STRETCHES.length} stretches, ${Math.round(-stopZ(WALK_STOPS.length))} m trail, ${mode.world.animals.length} woodland animals, all horse behaviors verified`,
);

