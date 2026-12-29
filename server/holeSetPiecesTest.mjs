// What each hole of a fantasy course is remembered for (holeSetPieces.ts), on every hole that has something.
// Run: node server/holeSetPiecesTest.mjs
import assert from "node:assert/strict";
import { registerHooks } from "node:module";

registerHooks({
  resolve(id, context, next) {
    return next(id.startsWith(".") && !/\.\w+$/.test(id) ? id + ".ts" : id, context);
  },
});

const COURSES = {
  "giant-garden": ["GiantGardenMode", "GIANT_GARDEN_HOLES"],
  "magic-golf": ["MagicGolfMode", "MAGIC_GOLF_HOLES"],
  "dino-safari": ["DinoSafariMode", "DINO_SAFARI_HOLES"],
  "zombie-garden": ["ZombieGardenMode", "ZOMBIE_GARDEN_HOLES"],
  "pirate-island": ["PirateIslandMode", "PIRATE_ISLAND_HOLES"],
  "space-hop": ["SpaceHopMode", "SPACE_HOP_HOLES"],
  "candy-land": ["CandyLandMode", "CANDY_LAND_HOLES"],
  "horse-golf": ["HorseGolfMode", "HORSE_GOLF_HOLES"],
  "robot-golf": ["RobotGolfMode", "ROBOT_GOLF_HOLES"],
  "block-valley": ["BlockValleyMode", "BLOCK_VALLEY_HOLES"],
  "block-kingdom": ["BlockKingdomMode", "BLOCK_KINGDOM_HOLES"],
};
const { CourseField } = await import("../src/modes/fantasy/course/courseTerrain.ts");
const { HOLE_SET_PIECES, placeSetPieces, teeRiseOf } = await import("../src/modes/fantasy/course/holeSetPieces.ts");
const { TreeField, newTreeShot } = await import("../src/modes/fantasy/course/treeObstacles.ts");

let holesSeen = 0;
let pillarsSeen = 0;
let skyTees = 0;
const kinds = new Set();
for (const theme of Object.keys(HOLE_SET_PIECES)) assert.ok(COURSES[theme], `${theme} has set pieces and is tested here`);

for (const [theme, [file, name]] of Object.entries(COURSES)) {
  const holes = (await import(`../src/modes/fantasy/${file}.ts`))[name];
  const signatures = new Set();
  for (const hole of holes) {
    const where = `${theme} hole ${hole.holeNumber}`;
    const field = new CourseField(hole, theme);
    const layout = placeSetPieces(field);
    // every hole of the course has something of its own, and no two holes the same thing
    assert.ok(layout.pieces.length > 0, `${where}: nothing of its own`);
    const signature = JSON.stringify(layout.pieces.map((p) => [p.kind, p.look, p.kind === "sky-tee" ? p.rise : p.t ?? p.side ?? p.count ?? p.at.length]));
    assert.ok(!signatures.has(signature), `${where}: the same as another hole`);
    signatures.add(signature);
    for (const p of layout.pieces) kinds.add(p.kind);
    // and it is there: something of it stands on the hole
    assert.ok(layout.pillars.length > 0 || layout.teeRise > 0, `${where}: none of its set pieces found a place to stand`);
    holesSeen++;

    // a tee on top of something tall: its floor stands that high over the land, with room on it, and the land round it is the land
    const rise = teeRiseOf(theme, hole.holeNumber);
    assert.equal(field.teeRise, rise, `${where}: the field knows its tee's rise`);
    const [tx, tz] = field.hole.teePos;
    if (rise > 0) {
      skyTees++;
      const top = field.sampleHeight(tx, tz);
      assert.ok(Math.abs(top - (field.hole.teeElevation + 0.38)) < 0.01, `${where}: the tee's floor`);
      for (let a = 0; a < 8; a++) {
        const near = field.sampleHeight(tx + Math.cos(a * 0.785) * 8, tz + Math.sin(a * 0.785) * 8);
        const off = field.sampleHeight(tx + Math.cos(a * 0.785) * 22, tz + Math.sin(a * 0.785) * 22);
        assert.ok(Math.abs(near - top) < 0.6, `${where}: the tee's floor is level 8 m out (${(near - top).toFixed(1)} m)`);
        assert.ok(top - off > rise * 0.6, `${where}: 22 m from the tee the ground is ${(top - off).toFixed(0)} m below it, the tee stands ${rise} m up`);
      }
    }

    const m = { fairwaySd: 0, greenNorm: 9, bunkerNorm: 9, teeSd: 9, waterNorm: 9 };
    for (const p of layout.pillars) {
      pillarsSeen++;
      const surf = field.sampleSurface(p.x, p.z);
      assert.ok(surf !== "water" && surf !== "bunker" && surf !== "green" && surf !== "tee", `${where}: a ${p.look} on ${surf}`);
      assert.ok(Math.hypot(p.x - tx, p.z - tz) >= p.radius + 30, `${where}: a ${p.look} at the tee`);
      field.surfaceMetrics(p.x, p.z, m);
      assert.ok((m.greenNorm - 1) * field.hole.greenRadius >= p.radius + 7 - 1e-6, `${where}: a ${p.look} at the green`);
      // the hole can always be played along its line: nothing solid within 8 m of it
      const solid = layout.obstacles[layout.pillars.indexOf(p)].trunkRadius;
      assert.ok(field.closestOnCenterline(p.x, p.z).dist >= solid + 8, `${where}: a ${p.look} ${field.closestOnCenterline(p.x, p.z).dist.toFixed(1)} m from the line of play, ${solid.toFixed(1)} m of it solid`);
    }
    assert.equal(layout.obstacles.length, layout.pillars.length, `${where}: every pillar is an obstacle`);
    for (const a of layout.arches) assert.ok(Math.hypot(a.bx - a.ax, a.bz - a.az) >= 24, `${where}: an arch ${Math.hypot(a.bx - a.ax, a.bz - a.az).toFixed(0)} m wide`);

    // a pillar is solid to a ball from the ground to its top, and nothing above it
    // Johan's playability rule: across all 5 tees, no tall set-piece (> 9m) may stand in the direct playing line or near tee camera.
    {
      const { teeSpot } = await import("../src/modes/fantasy/course/courseTees.ts");
      const [px, pz] = field.pinPos;
      for (const tid of ["white", "yellow", "blue", "red", "orange"]) {
        const ts = teeSpot(field, tid);
        const dx = px - ts.x, dz = pz - ts.z, L = Math.hypot(dx, dz) || 1;
        const ux = dx / L, uz = dz / L;
        const cx = ts.x - ux * 6.2, cz = ts.z - uz * 6.2;
        for (const p of layout.pillars) {
          const along = (p.x - ts.x) * ux + (p.z - ts.z) * uz;
          const lat = (p.x - ts.x) * (-uz) + (p.z - ts.z) * ux;
          const dc = Math.hypot(p.x - cx, p.z - cz);
          assert.ok(dc >= p.radius + 8, where + " (" + tid + "): set-piece pillar too close to tee camera");
          if (p.height > 9) {
            assert.ok(!(along > -3 && along < Math.min(140, L - 20) && Math.abs(lat) < p.radius + 2),
              where + " (" + tid + "): tall set-piece (" + p.look + ", h=" + p.height + ") blocks direct playing line");
          }
        }
      }
    }
    if (layout.obstacles.length) {
      const trees = new TreeField(layout.obstacles, (x, z) => field.sampleHeight(x, z));
      assert.equal(trees.count, layout.obstacles.length, `${where}: every pillar stops a ball`);
      const o = layout.obstacles[0];
      const base = field.sampleHeight(o.x, o.z);
      const fly = (y) => {
        const pos = { x: o.x - o.trunkRadius - 3, y, z: o.z };
        const vel = { x: 30, y: 0, z: 0 };
        const spin = { x: 0, y: 0, z: 0 };
        const shot = newTreeShot(12345);
        for (let i = 0; i < 40; i++) {
          pos.x += vel.x * 0.01;
          const hit = trees.step(pos, vel, spin, shot, 0.01);
          if (hit) return hit;
        }
        return null;
      };
      assert.equal(fly(base + o.height * 0.5), "trunk", `${where}: a ball into a ${layout.pillars[0].look} half way up comes off it`);
      assert.equal(fly(base + o.height + 3), null, `${where}: a ball over a ${layout.pillars[0].look} flies on`);
    }
  }
}

// a course without set pieces is as it was
{
  const { AUTUMN_RIDGE_HOLES } = await import("../src/modes/fantasy/AutumnRidgeMode.ts");
  const field = new CourseField(AUTUMN_RIDGE_HOLES[0], "autumn-ridge");
  const layout = placeSetPieces(field);
  assert.equal(layout.pillars.length + layout.pieces.length, 0);
  assert.equal(field.teeRise, 0);
}

console.log(`holeSetPiecesTest OK: ${holesSeen} holes each with something of its own (${[...kinds].join(", ")}), ${pillarsSeen} pillars clear of tee, green, water and the line of play, ${skyTees} tees on top of something tall`);
