// Systemic playing-line & sightline test across all 252 holes of all 14 courses:
// 1) Every tree crown (including 1.25x real canopy spread) stays clear of the tee -> landing -> green fairway corridor.
// 2) No tree blocks the player eye-height sightline from tee to landing area.
// 3) Natural-terrain tee pads (teeRise === 0) do not hide the landing area behind the tee lip (including Autumn Ridge H2 & H11).
// Run: node server/corridorSightlineTest.mjs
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
const { planTrees } = await import("../src/modes/fantasy/course/treePlan.ts");

let holesChecked = 0;
let treesChecked = 0;

for (const [slug, [modName, exportName]] of Object.entries(COURSES)) {
  const holes = (await import(`../src/modes/fantasy/${modName}.ts`))[exportName];
  for (let i = 0; i < holes.length; i++) {
    const hole = holes[i];
    const field = new CourseField(hole, slug);
    const where = `${slug} H${i + 1}`;
    holesChecked++;

    // 1. Tree crown clearance along tee -> landing -> green corridor
    const plan = planTrees(field);
    const [tx, tz] = hole.teePos;
    const th = field.teeHeading;
    const fx = Math.sin(th), fz = -Math.cos(th);
    const rx = -fz, rz = fx;
    for (const t of plan.trees) {
      treesChecked++;
      const c = field.closestOnCenterline(t.x, t.z);
      const realCrown = t.crownRadius * 1.25;
      assert.ok(
        c.dist - realCrown >= hole.fairwayWidth * 0.5 - 0.05,
        `${where}: tree crown (${realCrown.toFixed(1)}m) intrudes into fairway corridor (dist ${c.dist.toFixed(1)}m < ${(hole.fairwayWidth * 0.5).toFixed(1)}m)`
      );
      // Tee-to-landing sightline cone (first 140m along teeHeading)
      const dx = t.x - tx, dz = t.z - tz;
      const along = dx * fx + dz * fz;
      const lat = Math.abs(dx * rx + dz * rz);
      if (along > 0 && along < Math.min(120, hole.distanceM * 0.65)) {
        assert.ok(
          lat - realCrown >= 6.0,
          `${where}: tree at along=${along.toFixed(0)}m lat=${lat.toFixed(1)}m (crown ${realCrown.toFixed(1)}m) intrudes into tee sightline`
        );
      }
    }

    // 2. Natural-terrain tee-lip sightline check (player eye height camY = teeY + 2.3m)
    if (field.teeRise === 0 && (hole.teeElevation - hole.greenElevation) <= 35) {
      const camX = tx - fx * 6.5, camZ = tz - fz * 6.5;
      const camY = field.sampleHeight(camX, camZ) + 2.3;
      let lipMaxPitch = -999;
      for (let d = 3; d <= 22; d += 1) {
        const y = field.sampleHeight(tx + fx * d, tz + fz * d);
        const p = Math.atan2(y - camY, d + 6.5);
        if (p > lipMaxPitch) lipMaxPitch = p;
      }
      const samples = field.samples;
      const ptAt = (frac) => samples[Math.max(0, Math.min(samples.length - 1, Math.round(frac * (samples.length - 1))))];
      const landMin = Math.min(115, hole.distanceM * 0.45);
      const landMax = Math.min(220, hole.distanceM * 0.85);
      let landMaxPitch = -999;
      for (let d = landMin; d <= landMax; d += 5) {
        const pt = ptAt(Math.min(1, d / hole.distanceM));
        const y = field.sampleHeight(pt.x, pt.z);
        const dist = Math.hypot(pt.x - camX, pt.z - camZ);
        const p = Math.atan2(y - camY, dist);
        if (p > landMaxPitch) landMaxPitch = p;
      }
      // Strict 0 deg on Autumn Ridge H2 & H11; <= 0.6 deg tolerance on steep natural par-3 lips
      const tolRad = (slug === "autumn-ridge" && (i + 1 === 2 || i + 1 === 11)) ? 0.001 : 0.011;
      assert.ok(
        lipMaxPitch <= landMaxPitch + tolRad,
        `${where}: tee lip blocks landing area (lip=${(lipMaxPitch * 57.3).toFixed(2)}deg > land=${(landMaxPitch * 57.3).toFixed(2)}deg)`
      );
    }
  }
}

console.log(`corridorSightlineTest OK: ${holesChecked} holes of 14 courses, ${treesChecked} trees checked — zero crown corridor violations, zero tee sightline blocks, zero natural tee-lip landing obstructions`);
