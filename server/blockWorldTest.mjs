// The Block World (the two Minecraft-style courses): every hole stands in a landscape of whole
// blocks, never flat, and the blocks you see are the blocks the ball hits.
import assert from "node:assert/strict";
import { registerHooks } from "node:module";

registerHooks({
  resolve(id, context, next) {
    return next(id.startsWith(".") && !/\.\w+$/.test(id) ? id + ".ts" : id, context);
  },
});

const { CourseField } = await import("../src/modes/fantasy/course/courseTerrain.ts");
const { BLOCK_CELL, BlockType } = await import("../src/modes/fantasy/course/blockField.ts");
const { buildBlockWorld } = await import("../src/modes/fantasy/course/blockWorld.ts");
const { MINECRAFT_GOLF_HOLES } = await import("../src/modes/fantasy/MinecraftGolfMode.ts");
const { GALEKIN_MINECRAFT_HOLES } = await import("../src/modes/fantasy/GalekinMinecraftMode.ts");

const BIOMES = ["sky-tee", "village", "mountain-pass", "volcano", "cave", "sky-islands", "ocean-cliff", "mesa"];
let holes = 0, cellsChecked = 0, lavaCells = 0, voidCells = 0, mobs = 0, triangles = 0, worstTriangles = 0, lowestRelief = 1e9, tallestTee = 0;

for (const [id, set] of [["minecraft-golf", MINECRAFT_GOLF_HOLES], ["galekin-minecraft", GALEKIN_MINECRAFT_HOLES]]) {
  assert.equal(set.length, 18);
  const seen = new Set(set.map((h) => h.blockBiome));
  for (const b of BIOMES) assert.ok(seen.has(b), `${id}: no ${b} hole`);
  assert.ok(set.filter((h) => h.blockBiome === "sky-tee").every((h) => h.blockTower >= 36), `${id}: a sky tee stands at least 36 m up`);

  for (const hole of set) {
    holes++;
    const field = new CourseField(hole, id);
    const bf = field.block;
    assert.ok(bf, `${id} #${hole.holeNumber}: has a Block World`);
    const tag = `${id} #${hole.holeNumber} (${bf.biome})`;

    // the tee stands on its tower, above the start of the fairway
    const s = field.samples;
    const teeY = field.sampleHeight(hole.teePos[0], hole.teePos[1]);
    assert.ok(Math.abs(teeY - (hole.teeElevation + 0.38)) < 0.01, `${tag}: tee pad at its elevation`);
    const clear = s.find((p) => Math.hypot(p.x - hole.teePos[0], p.z - hole.teePos[1]) > 13 + hole.blockTower * 0.5 + 8) ?? s[s.length - 1];
    const startY = field.sampleHeight(clear.x, clear.z);
    assert.ok(teeY - startY > hole.blockTower * 0.6, `${tag}: tee ${teeY.toFixed(1)} m stands above the fairway ${startY.toFixed(1)} m`);
    tallestTee = Math.max(tallestTee, teeY - startY);

    // the playing corridor is untouched: smooth fairway all the way, green at the end
    for (let i = Math.max(6, s.indexOf(clear)); i < s.length - 1; i++) {
      const cl = field.closestOnCenterline(s[i].x, s[i].z);
      assert.equal(bf.blend(s[i].x, s[i].z, cl), 0, `${tag}: blocks on the fairway at t=${s[i].t.toFixed(2)}`);
      const a = field.sampleHeight(s[i].x, s[i].z), b = field.sampleHeight(s[i].x + s[i].tx, s[i].z + s[i].tz);
      const surf = field.sampleSurface(s[i].x, s[i].z);
      if (surf === "fairway") assert.ok(Math.abs(a - b) < 0.6, `${tag}: fairway steps ${Math.abs(a - b).toFixed(2)} m in one metre`);
    }
    assert.equal(field.sampleSurface(hole.greenPos[0], hole.greenPos[1]), "green", `${tag}: green`);

    // what you see is what the ball hits: inside every drawn column the ground is the column's top
    let lo = 1e9, hi = -1e9;
    for (let iz = 0; iz < bf.nz; iz += 3) {
      for (let ix = 0; ix < bf.nx; ix += 3) {
        const c = bf.cell(ix, iz);
        if (!c.solid) continue;
        const h = c.h, type = c.type;
        const x0 = bf.ox + ix * BLOCK_CELL, z0 = bf.oz + iz * BLOCK_CELL;
        if (type === BlockType.Lava) lavaCells++;
        if (type === BlockType.Void) voidCells++;
        // (the void under an island in the sky counts as the sea it drops to)
        lo = Math.min(lo, type === BlockType.Void ? bf.sea : h); hi = Math.max(hi, h);
        for (const [fx, fz] of [[0.5, 0.5], [0.06, 0.06], [0.94, 0.06], [0.06, 0.94], [0.94, 0.94]]) {
          const x = x0 + fx * BLOCK_CELL, z = z0 + fz * BLOCK_CELL;
          assert.ok(Math.abs(field.sampleHeight(x, z) - h) < 1e-6, `${tag}: ground ${field.sampleHeight(x, z).toFixed(2)} is not the column top ${h} at ${x.toFixed(1)},${z.toFixed(1)}`);
          if (type === BlockType.Lava || type === BlockType.Void) {
            assert.equal(field.sampleSurface(x, z), "water", `${tag}: lava and the void cost a stroke`);
          }
        }
        cellsChecked++;
      }
    }
    // never flat
    assert.ok(hi - lo >= 18, `${tag}: only ${hi - lo} m of relief`);
    lowestRelief = Math.min(lowestRelief, hi - lo);

    // and the picture builds: columns, features, mobs
    const built = buildBlockWorld(field);
    assert.ok(built.triangles > 8000, `${tag}: ${built.triangles} triangles`);
    assert.ok(built.triangles < 700000, `${tag}: ${built.triangles} triangles is too heavy`);
    assert.ok(built.mobs >= 3, `${tag}: only ${built.mobs} mobs`);
    built.group.traverse((o) => {
      const p = o.geometry?.getAttribute?.("position");
      if (!p) return;
      for (let i = 0; i < p.array.length; i += 997) assert.ok(Number.isFinite(p.array[i]), `${tag}: NaN in a mesh`);
    });
    built.update(1.5);
    built.dispose();
    mobs += built.mobs;
    triangles += built.triangles;
    worstTriangles = Math.max(worstTriangles, built.triangles);
  }
}
assert.ok(lavaCells > 100, "volcano holes have lava");
assert.ok(voidCells > 1000, "sky-island holes have a void around them");
console.log(`blockWorldTest OK: ${holes} holes in 8 kinds of block landscape; ${cellsChecked} columns where the ball's ground is the column top; least relief on a hole ${lowestRelief} m, tallest tee ${tallestTee.toFixed(0)} m above its fairway; ${mobs} mobs; ${Math.round(triangles / holes / 1000)}k triangles a hole on average, ${Math.round(worstTriangles / 1000)}k at most`);
