// Tees (courseTees.ts): every course has five, each a length of its own; every tee stands on
// playable, level ground; and the choice - one for everyone or a player's own - is the one played.
import assert from "node:assert/strict";
import { registerHooks } from "node:module";

registerHooks({
  resolve(id, context, next) {
    return next(id.startsWith(".") && !/\.\w+$/.test(id) ? id + ".ts" : id, context);
  },
});

const F = "../src/modes/fantasy/";
const COURSES = {
  "autumn-ridge": ["AutumnRidgeMode", "AUTUMN_RIDGE_HOLES"],
  "cliff-coast": ["CliffCoastMode", "CLIFF_COAST_HOLES"],
  "old-heath": ["OldHeathMode", "OLD_HEATH_HOLES"],
  "block-kingdom": ["BlockKingdomMode", "BLOCK_KINGDOM_HOLES"],
  "magic-golf": ["MagicGolfMode", "MAGIC_GOLF_HOLES"],
  "dino-safari": ["DinoSafariMode", "DINO_SAFARI_HOLES"],
  "pirate-island": ["PirateIslandMode", "PIRATE_ISLAND_HOLES"],
  "block-valley": ["BlockValleyMode", "BLOCK_VALLEY_HOLES"],
  "zombie-garden": ["ZombieGardenMode", "ZOMBIE_GARDEN_HOLES"],
  "giant-garden": ["GiantGardenMode", "GIANT_GARDEN_HOLES"],
  "horse-golf": ["HorseGolfMode", "HORSE_GOLF_HOLES"],
  "robot-golf": ["RobotGolfMode", "ROBOT_GOLF_HOLES"],
  "space-hop": ["SpaceHopMode", "SPACE_HOP_HOLES"],
  "candy-land": ["CandyLandMode", "CANDY_LAND_HOLES"],
};
const { CourseField } = await import(F + "course/courseTerrain.ts");
const { courseTeeLengths, teeSpot, TEE_IDS, TEE_BOX_HALF_LENGTH, TEE_BOX_HALF_WIDTH } = await import(F + "course/courseTees.ts");
const R = await import(F + "course/roundSetup.ts");
const { holeCharacters } = await import(F + "course/courseFoliage.ts");
const Map_ = await import("../src/ui/courseLayoutMap.ts");

const initialTee = R.getRoundSetup().tee;
R.setRoundSetup({ tee: "blue" });
assert.match(Map_.menuLengthLabel("wind-gate", true), /^18 HÅL · PAR 72 · BLÅ · Laddar längd/);
assert.match(Map_.menuLengthLabel("wind-gate", false), /^18 HOLES · PAR 72 · BLUE · Loading length/);
assert(Map_.layoutPending("wind-gate"));
R.setRoundSetup({ tee: initialTee });
const coldLabels = new Map(Object.keys(COURSES).map(id => [id, Map_.menuLengthLabel(id, true)]));
assert(Object.keys(COURSES).every(id => Map_.layoutPending(id)), "opening the list must not build maps");
assert.equal(Map_.layoutPending("driving-range"), false);
assert.equal(Map_.warmCourseHole("old-heath"), "old-heath");
assert(Map_.layoutPending("old-heath"));
for (let i = 0; i < 18; i++) assert.equal(Map_.warmCourseHole("wind-gate"), "wind-gate");
assert(!Map_.layoutPending("wind-gate"));
R.setRoundSetup({ tee: "blue" });
assert.match(Map_.menuLengthLabel("wind-gate", true), /^18 HÅL · PAR 72 · [0-9\s]+ M \(BLÅ\)$/);
assert.match(Map_.menuLengthLabel("wind-gate", false), /^18 HOLES · PAR 72 · [0-9\s]+ M \(BLUE\)$/);
R.setRoundSetup({ tee: initialTee });
assert(Map_.layoutPending("old-heath"));

let boxes = 0;
let raised = 0;
let grounded = 0;
let steepest = 0;
let field0 = null;
for (const [id, [file, name]] of Object.entries(COURSES)) {
  const holes = (await import(`${F}${file}.ts`))[name];
  const fields = holes.map((h) => new CourseField(h, id));
  field0 ??= fields[0];
  const lengths = courseTeeLengths(fields);
  const tot = TEE_IDS.map((t) => lengths[t].totalM);
  assert.equal(coldLabels.get(id), Map_.courseLengthLabel(id, true), id + " cold length");
  // each tee is a course of its own length, clearly shorter than the one behind it
  assert.equal(tot[0], holes.reduce((a, h) => a + Math.round(h.distanceM), 0), `${id}: White is the course as drawn`);
  for (let k = 1; k < tot.length; k++) assert.ok(tot[k - 1] - tot[k] >= 200, `${id}: ${TEE_IDS[k]} (${tot[k]} m) is hardly shorter than ${TEE_IDS[k - 1]} (${tot[k - 1]} m)`);
  assert.ok(tot[1] > 5500 && tot[1] < 6250 && Math.abs(tot[2] - 5500) < 250 && Math.abs(tot[3] - 5000) < 250, `${id}: yellow, blue, red ${tot.slice(1, 4)} m`);
  // the menu says what is played
  for (const [k, t] of TEE_IDS.entries()) assert.equal(Map_.courseTeeTotal(id, t), tot[k], `${id}: the menu's length from ${t}`);
  for (const f of fields) {
    const at = `${id} hole ${f.hole.holeNumber}`;
    let behind = Infinity;
    for (const t of TEE_IDS) {
      const s = teeSpot(f, t);
      assert.ok(s.lengthM <= behind, `${at}: ${t} is longer than the tee behind it`);
      behind = s.lengthM;
      const surf = f.sampleSurface(s.x, s.z);
      assert.ok(["tee", "fairway", "fringe", "semi", "rough"].includes(surf), `${at}: ${t} stands on ${surf}`);
      assert.ok(f.sampleHeight(s.x, s.z) > f.waterLevel + 0.2, `${at}: ${t} is under water`);
    }
    // a junior tee is on the ground also where the others stand up in a tree or on a tower
    if (f.teeRise > 0) grounded += teeSpot(f, "orange").forward ? 1 : 0, raised++;
    const cast = holeCharacters(f);
    for (const t of f.forwardTees) {
      boxes++;
      // nothing stands on a tee, beside its markers, or between it and the eye behind it
      for (const c of cast) assert.ok(Math.hypot(c.x - t.x, c.z - t.z) > 8, `${at}: a ${c.kind} stands on ${t.id}'s tee`);
      for (const a of f.standing().arches) {
        const behind = (t.x - (a.ax + a.bx) / 2) * t.tx + (t.z - (a.az + a.bz) / 2) * t.tz;
        const off = Math.abs((t.x - (a.ax + a.bx) / 2) * t.tz - (t.z - (a.az + a.bz) / 2) * t.tx);
        assert.ok(behind < -8 || behind > 15 || off > 25, `${at}: a gate stands ${Math.abs(behind).toFixed(0)} m ${behind < 0 ? "ahead of" : "behind"} ${t.id}`);
      }
      if (!t.bench) continue;
      assert.equal(f.sampleSurface(t.x, t.z), "tee", `${at}: ${t.id}'s box is mown as a tee`);
      let lo = Infinity;
      let hi = -Infinity;
      for (const a of [-1, 0, 1]) for (const b of [-1, 0, 1]) {
        const al = a * TEE_BOX_HALF_LENGTH;
        const si = b * TEE_BOX_HALF_WIDTH;
        const h = f.sampleHeight(t.x + t.tx * al - t.tz * si, t.z + t.tz * al + t.tx * si);
        lo = Math.min(lo, h);
        hi = Math.max(hi, h);
      }
      steepest = Math.max(steepest, hi - lo);
      assert.ok(hi - lo < 0.35, `${at}: ${t.id}'s box is ${(hi - lo).toFixed(2)} m out of level`);
    }
  }
  console.log(`${id.padEnd(18)} ${TEE_IDS.map((t, k) => `${t} ${tot[k]}`).join("  ")}`);
}

// the choice: one for everyone, a player's own before it, and by level where it is left to the level
R.setRoundSetup({ tee: "blue" });
R.setRoundPlayer(1, { tee: "red" });
assert.deepEqual([0, 1, 2].map(R.playerTeeChoice), ["blue", "red", "blue"]);
R.setRoundPlayer(1, { tee: null });
assert.equal(R.playerTeeChoice(1), "blue");
R.setRoundSetup({ tee: "purple" });
assert.equal(R.getRoundSetup().tee, "auto", "a tee that does not exist falls back to the level's");
assert.equal(R.resolveTee(field0, "auto", 1).id, "white");
assert.ok(R.resolveTee(field0, "auto", 5).spot.lengthM < R.resolveTee(field0, "auto", 3).spot.lengthM);
assert.equal(R.resolveTee(field0, "yellow", 5).id, "yellow", "a picked tee goes before the level");

console.log(`courseTeesTest OK: 14 courses, ${boxes} tee boxes ahead of the back tees, at most ${steepest.toFixed(2)} m out of level; Orange on the ground on ${grounded} of ${raised} holes with a tee on something tall`);
