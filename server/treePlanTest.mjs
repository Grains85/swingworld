// The trees of every hole of every course, against what the course is meant to be (treePlan.ts).
// Run: node server/treePlanTest.mjs
import assert from "node:assert/strict";
import { registerHooks } from "node:module";

registerHooks({
  resolve(id, context, next) {
    return next(id.startsWith(".") && !/\.\w+$/.test(id) ? id + ".ts" : id, context);
  },
});

const COURSES = {
  "autumn-ridge": ["AutumnRidgeMode", "AUTUMN_RIDGE_HOLES"],
  "magic-golf": ["MagicGolfMode", "MAGIC_GOLF_HOLES"],
  "dino-safari": ["DinoSafariMode", "DINO_SAFARI_HOLES"],
  "pirate-island": ["PirateIslandMode", "PIRATE_ISLAND_HOLES"],
  "horse-golf": ["HorseGolfMode", "HORSE_GOLF_HOLES"],
  "zombie-garden": ["ZombieGardenMode", "ZOMBIE_GARDEN_HOLES"],
  "robot-golf": ["RobotGolfMode", "ROBOT_GOLF_HOLES"],
  "cliff-coast": ["CliffCoastMode", "CLIFF_COAST_HOLES"],
  "old-heath": ["OldHeathMode", "OLD_HEATH_HOLES"],
  "space-hop": ["SpaceHopMode", "SPACE_HOP_HOLES"],
  "candy-land": ["CandyLandMode", "CANDY_LAND_HOLES"],
  "giant-garden": ["GiantGardenMode", "GIANT_GARDEN_HOLES"],
  "block-valley": ["BlockValleyMode", "BLOCK_VALLEY_HOLES"],
  "block-kingdom": ["BlockKingdomMode", "BLOCK_KINGDOM_HOLES"],
};

const { CourseField } = await import("../src/modes/fantasy/course/courseTerrain.ts");
const { planTrees, TREE_PROFILES, CROWN_RATIO } = await import("../src/modes/fantasy/course/treePlan.ts");
const { TreeField } = await import("../src/modes/fantasy/course/treeObstacles.ts");

const quantile = (sorted, t) => (sorted.length ? sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * t))] : 0);
const summary = [];
let holesSeen = 0;
let treesSeen = 0;

for (const [theme, [file, name]] of Object.entries(COURSES)) {
  const holes = (await import(`../src/modes/fantasy/${file}.ts`))[name];
  const profile = TREE_PROFILES[theme];
  assert.ok(profile, `${theme} has a tree profile`);
  assert.equal(holes.length, 18, `${theme} has 18 holes`);
  const covers = [];
  const heights = [];
  let veterans = 0;
  let trees = 0;
  let shrubs = 0;
  for (const hole of holes) {
    const field = new CourseField(hole, theme);
    const plan = planTrees(field);
    const where = `${theme} hole ${hole.holeNumber}`;
    holesSeen++;

    // a course that plants itself has no plan
    if (profile.flora === "own") {
      assert.equal(plan.trees.length + plan.shrubs.length, 0, `${where}: no plan`);
      continue;
    }
    // one plan to a hole: asked again, and made afresh for the same hole, it is the same trees
    assert.equal(planTrees(field), plan, `${where}: the plan is kept`);
    const again = planTrees(new CourseField(hole, theme));
    assert.equal(again.trees.length, plan.trees.length, `${where}: the same trees every time`);
    if (plan.trees.length) assert.deepEqual(again.trees[plan.trees.length - 1], plan.trees[plan.trees.length - 1], `${where}: the same trees every time`);

    const m = { fairwaySd: 0, greenNorm: 9, bunkerNorm: 9, teeSd: 9, waterNorm: 9 };
    const kinds = new Set(profile.mix.map((k) => k.kind).concat((profile.stand ?? []).map((k) => k.kind), (profile.veterans?.mix ?? []).map((k) => k.kind)));
    const tallest = Math.max(0, ...profile.mix.map((k) => k.height[1]), ...(profile.stand ?? []).map((k) => k.height[1]));
    const vets = plan.trees.filter((t) => t.veteran);
    for (const t of plan.trees) {
      assert.ok(kinds.has(t.kind), `${where}: a ${t.kind} does not grow here`);
      // on the rough, on dry land, inside the hole's ground
      const surf = field.sampleSurface(t.x, t.z);
      assert.ok(surf === "rough" || surf === "cliff", `${where}: a tree on ${surf}`);
      assert.ok(t.y > field.waterLevel + 0.2, `${where}: a tree in the water`);
      // as broad as its kind is at that height
      assert.ok(Math.abs(t.crownRadius - CROWN_RATIO[t.kind] * t.height * t.slim) < 1e-6, `${where}: crown and height disagree`);
      // never in the corridor of the hole, mown or not (a short hole is played over rough from tee to green)
      assert.ok(field.closestOnCenterline(t.x, t.z).dist >= hole.fairwayWidth * 0.5 + 2.4 - 1e-6, `${where}: a tree in the line of play`);
      // its crown off the mown ground and the green (a links has no tree; veterans keep farther off still)
      field.surfaceMetrics(t.x, t.z, m);
      assert.ok(m.fairwaySd >= t.crownRadius * 0.8 + 2.4, `${where}: a ${t.kind} of ${t.height.toFixed(0)} m, crown ${t.crownRadius.toFixed(1)} m, ${m.fairwaySd.toFixed(1)} m from the fairway`);
      // (the green as it is played: larger than the hole was drawn with)
      assert.ok((m.greenNorm - 1) * field.hole.greenRadius >= t.crownRadius * 0.8 + 2.4 - 1e-6, `${where}: a crown over the green`);
      if (t.veteran) {
        const spec = profile.veterans.mix.find((k) => k.kind === t.kind);
        assert.ok(t.height >= spec.height[0] && t.height <= spec.height[1], `${where}: a veteran of ${t.height.toFixed(0)} m`);
        assert.ok(Math.hypot(t.x - field.hole.teePos[0], t.z - field.hole.teePos[1]) >= t.crownRadius + 45, `${where}: a veteran over the tee`);
        assert.ok(m.fairwaySd >= t.crownRadius * 0.75 + 5 - 1e-6, `${where}: a veteran's crown over the fairway`);
      } else {
        assert.ok(t.height <= tallest + 1e-6, `${where}: a ${t.kind} of ${t.height.toFixed(0)} m among trees of at most ${tallest}`);
        heights.push(t.height);
      }
    }
    // no two veterans nearer each other than their spacing
    for (let i = 0; i < vets.length; i++) {
      for (let j = i + 1; j < vets.length; j++) {
        assert.ok(Math.hypot(vets[i].x - vets[j].x, vets[i].z - vets[j].z) >= profile.veterans.spacingM, `${where}: two veterans side by side`);
      }
    }
    // a ball meets the plan's trees, and only where the course's trees stop one
    assert.equal(plan.obstacles.length, (profile.collide ? plan.trees.length : 0) + plan.strategicTrees.length, `${where}: obstacles`);
    if (plan.obstacles.length) {
      const stops = (profile.collide ? plan.trees.filter((t) => t.height >= 4).length : 0) + plan.strategicTrees.filter((t) => t.height >= 4).length;
      assert.equal(new TreeField(plan.obstacles, (x, z) => field.sampleHeight(x, z)).count, stops, `${where}: every tree of 4 m and more stops a ball`);
    }
    for (const b of plan.shrubs) {
      const [lo, hi] = b.kind === "bush" ? profile.bushHeight : profile.shrubHeight;
      assert.ok(b.height >= lo - 1e-6 && b.height <= hi + 1e-6, `${where}: a ${b.kind} of ${b.height.toFixed(1)} m`);
      field.surfaceMetrics(b.x, b.z, m);
      assert.ok(m.fairwaySd >= 9 && m.greenNorm >= 1.32, `${where}: a ${b.kind} in play`);
    }
    // never more crown than the course is meant to have (the young growth comes on top of the budget)
    assert.ok(plan.cover <= profile.cover * 1.12 + 0.02, `${where}: crowns cover ${plan.cover.toFixed(2)} of the rough, the course's aim is ${profile.cover}`);
    covers.push(plan.cover);
    veterans += vets.length;
    trees += plan.trees.length;
    shrubs += plan.shrubs.length;
    treesSeen += plan.trees.length;
  }
  if (profile.flora === "own") {
    summary.push(`${theme}: plants itself`);
    continue;
  }
  heights.sort((a, b) => a - b);
  const cover = covers.reduce((s, c) => s + c, 0) / covers.length;
  const full = profile.mix.length ? Math.min(...profile.mix.map((k) => k.height[0])) : 0;

  // ---- what the course is meant to be ----
  // the crowns cover the share of the rough the profile aims at, over the course as a whole
  assert.ok(cover >= profile.cover * 0.55, `${theme}: crowns cover ${cover.toFixed(2)} of the rough on average, the aim is ${profile.cover}`);
  if (profile.mix.length) {
    // most trees are full-grown: the middle tree is at least as tall as the lowest full-grown one of the mix
    assert.ok(quantile(heights, 0.5) >= full * 0.95, `${theme}: the middle tree is ${quantile(heights, 0.5).toFixed(0)} m, full-grown starts at ${full}`);
    assert.ok(trees / 18 >= 20, `${theme}: ${(trees / 18).toFixed(0)} trees a hole`);
  } else {
    assert.equal(trees, 0, `${theme}: a links has no tree`);
    assert.ok(shrubs / 18 > 1000, `${theme}: gorse in banks (${(shrubs / 18).toFixed(0)} bushes a hole)`);
  }
  if (profile.veterans) assert.ok(veterans / 18 >= 1, `${theme}: ${(veterans / 18).toFixed(1)} veterans a hole`);
  else assert.equal(veterans, 0, `${theme}: no veterans`);
  if (profile.shrubs > 0) assert.ok(shrubs / 18 >= 10, `${theme}: low growth (${(shrubs / 18).toFixed(0)} a hole)`);
  summary.push(`${theme}: ${(trees / 18).toFixed(0)} trees a hole, ${quantile(heights, 0.05).toFixed(0)}/${quantile(heights, 0.5).toFixed(0)}/${quantile(heights, 0.95).toFixed(0)} m, cover ${cover.toFixed(2)} (aim ${profile.cover}), ${(veterans / 18).toFixed(1)} veterans, ${(shrubs / 18).toFixed(0)} shrubs`);
}

// ---- the courses differ as they are meant to ----
const middle = (theme) => Number(summary.find((s) => s.startsWith(theme + ":")).match(/\/(\d+)\//)[1]);
assert.ok(middle("autumn-ridge") >= 24, "Höstparken is a tall wood");
assert.ok(middle("magic-golf") >= middle("autumn-ridge"), "the enchanted wood is at least as tall as Höstparken");
assert.ok(middle("cliff-coast") <= 14, "the trees of Klippkusten are low");
assert.ok(middle("cliff-coast") * 2 <= middle("autumn-ridge"), "a forest course's trees are twice a sea cliff's");

console.log(summary.map((s) => "  " + s).join("\n"));
console.log(`treePlanTest OK: ${holesSeen} holes of ${Object.keys(COURSES).length} courses, ${treesSeen} trees, each on rough and dry land with its crown clear of fairway and green; cover, heights and veterans as each course's profile says`);
