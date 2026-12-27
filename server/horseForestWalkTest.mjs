// Automated test for HorseForestWalkMode (7-biome Skogspromenad med häst grand expedition).
import assert from "node:assert/strict";
import { registerHooks } from "node:module";

registerHooks({
  resolve(id, context, next) {
    return next(id.startsWith(".") && !/\.\w+$/.test(id) ? id + ".ts" : id, context);
  },
});

const { HorseForestWalkMode } = await import("../src/modes/pony/HorseForestWalkMode.ts");
const { FOREST_STRETCHES, WALK_STOPS, WALK_COATS, ANIMAL_BY_STOP } = await import("../src/modes/pony/forest/story.ts");
const { groundY, pathY, stopZ } = await import("../src/modes/pony/forest/path.ts");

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

assert.equal(FOREST_STRETCHES.length, 7, "7 distinct expedition biomes");
assert.deepEqual(
  FOREST_STRETCHES.map((s) => s.id),
  ["birch", "brook", "dark", "swamp", "mountain", "snow", "valley"],
);
assert.equal(WALK_STOPS.length, 75, "74 stretch stops + 1 golden stable finale");

// Verify dramatic mountain climb elevation gain (>= 25 m)
let minY = Infinity;
let maxY = -Infinity;
for (let s = 0; s < WALK_STOPS.length; s++) {
  const y = pathY(stopZ(s));
  if (y < minY) minY = y;
  if (y > maxY) maxY = y;
}
assert(maxY - minY >= 25, `Expected steep mountain elevation climb >= 25 m, got ${(maxY - minY).toFixed(1)} m`);

// Verify all 7 walk kinds & all 11 animal species
const kindsPresent = new Set(WALK_STOPS.map((s) => s.kind));
for (const k of ["eat", "drink", "apple", "bridge", "lantern", "meadow", "finale"]) {
  assert(kindsPresent.has(k), `WalkKind ${k} must be present`);
}
const animalsPresent = new Set(ANIMAL_BY_STOP);
for (const a of ["rabbit", "squirrel", "fox", "deer", "owl", "ducks", "birds", "butterflies", "frog", "eagle", "hare"]) {
  assert(animalsPresent.has(a), `Animal ${a} must appear along the 7-biome trek`);
}

const mode = new HorseForestWalkMode({ sol: null }, quietAudio, ctx);
assert.equal(mode.id, "horse-walk");
assert.equal(mode.phase, "ready");
assert.equal(mode.horse.currentClip, "Eating", "Horse eats at first berry bush until shot");

const nextCoat = mode.cycleCoat();
assert(WALK_COATS.includes(nextCoat));

mode.begin({ stop: 0, lap: 1, shots: 0 }, true);
const clipsSeen = new Set();

function stepUntil(pred, maxSteps = 400) {
  for (let i = 0; i < maxSteps; i++) {
    mode.update(1 / 30);
    clipsSeen.add(mode.horse.currentClip);
    if (pred()) return i;
  }
  throw new Error("Timed out at stop " + mode.save.stop + " phase=" + mode.phase);
}

for (let s = 0; s < WALK_STOPS.length - 1; s++) {
  assert.equal(mode.save.stop, s);
  assert.equal(mode.phase, "ready");
  if (WALK_STOPS[s].kind === "eat") assert.equal(mode.horse.currentClip, "Eating");
  if (WALK_STOPS[s].kind === "drink") assert.equal(mode.horse.currentClip, "Idle_Headlow");

  mode.onShot({
    source: "test",
    at: s,
    speed: s % 4 === 0 ? 0.82 : 0.35,
    direction: s % 2 === 0 ? -0.35 : 0.35,
    loft: 0.25,
  });
  assert.equal(mode.phase, "flight");
  stepUntil(() => mode.save.stop === s + 1 && (mode.phase === "ready" || mode.phase === "finale"));

  const p = mode.camera.position;
  assert(Number.isFinite(p.x + p.y + p.z), "Camera position finite");
  assert(p.y > groundY(p.x, p.z) + 0.4, "Camera stays above terrain across all 7 biomes");
}

assert.equal(mode.save.stop, WALK_STOPS.length - 1);
assert.equal(mode.phase, "finale");
assert.equal(rewards, WALK_STOPS.length - 1);
assert(clipsSeen.has("Eating"));
assert(clipsSeen.has("Idle_Headlow"));
assert(clipsSeen.has("Walk"));
assert(clipsSeen.has("Gallop"));
assert(played.includes("fairyChime"));
assert(played.includes("duckQuack"));
assert(played.includes("waterSkip"));
assert(played.includes("podiumFanfare"));

for (let i = 0; i < 90; i++) mode.update(1 / 30);
mode.onShot({ source: "test", at: 99, speed: 0.5, direction: 0, loft: 0.3 });
assert.equal(mode.save.stop, 0);
assert.equal(mode.save.lap, 2);

mode.dispose();
console.log(
  `horseForestWalkTest OK: ${WALK_STOPS.length} stops across ${FOREST_STRETCHES.length} biomes, ${Math.round(-stopZ(WALK_STOPS.length))} m trail, ${(maxY - minY).toFixed(1)} m elevation climb, ${mode.world.animals.length} animals`,
);

