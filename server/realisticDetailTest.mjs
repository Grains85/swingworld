// Realistic-mode visual details on every hole: the sculpted bunker lips and the tee furniture are
// purely visual, so this checks what the eye would catch - a lip that does not hug the sand line or
// floats off the terrain, a bench standing in water, in a bunker, on a green or in the line of play.
import assert from "node:assert/strict";
import { registerHooks } from "node:module";

registerHooks({
  resolve(id, context, next) {
    return next(id.startsWith(".") && !/\.\w+$/.test(id) ? id + ".ts" : id, context);
  },
});

const sets = [
  ["magic-golf", "MagicGolfMode", "MAGIC_GOLF_HOLES"],
  ["dino-safari", "DinoSafariMode", "DINO_SAFARI_HOLES"],
  ["pirate-island", "PirateIslandMode", "PIRATE_ISLAND_HOLES"],
  ["minecraft-golf", "MinecraftGolfMode", "MINECRAFT_GOLF_HOLES"],
  ["pvz-golf", "PvzGolfMode", "PVZ_GOLF_HOLES"],
  ["horse-golf", "HorseGolfMode", "HORSE_GOLF_HOLES"],
  ["robot-golf", "RobotGolfMode", "ROBOT_GOLF_HOLES"],
  ["autumn-ridge", "AutumnRidgeMode", "AUTUMN_RIDGE_HOLES"],
  ["pebble-beach", "PebbleBeachMode", "PEBBLE_BEACH_HOLES"],
  ["st-andrews", "StAndrewsMode", "ST_ANDREWS_HOLES"],
  ["space-hop", "SpaceHopMode", "SPACE_HOP_HOLES"],
  ["candy-land", "CandyLandMode", "CANDY_LAND_HOLES"],
];
const { CourseField } = await import("../src/modes/fantasy/course/courseTerrain.ts");
const { buildRealisticBunkerLips } = await import("../src/modes/fantasy/course/realistic/bunkerLips.ts");
const { buildRealisticTeeDetails } = await import("../src/modes/fantasy/course/realistic/teeDetails.ts");

const { buildRealisticTerrainApron } = await import("../src/modes/fantasy/course/realistic/terrainApron.ts");
const THREE = await import("three");

let holes = 0, bunkers = 0, lipVerts = 0, items = 0, holesWithAllThree = 0, wallProbes = 0, worstStep = 0, apronVerts = 0;
const short = [];
for (const [id, file, name] of sets) {
  const mod = await import(`../src/modes/fantasy/${file}.ts`);
  for (const hole of mod[name]) {
    holes++;
    const field = new CourseField(hole, id);
    const hasWater = Boolean(hole.coastal) || hole.waterHazards.length > 0;
    // the pieces of RealisticGroundData the two builders read
    const ground = {
      heightAt: (x, z) => field.sampleHeight(x, z),
      metricsAt: (x, z, out) => field.surfaceMetrics(x, z, out),
      waterLevel: field.waterLevel,
      hasWater,
    };
    const m = { fairwaySd: 0, greenNorm: 9, bunkerNorm: 9, teeSd: 9, waterNorm: 9 };

    // ---- no sheer wall behind the tee or beyond the green ----
    // The two flanks of a hole are shaped differently; on the extended centre line they must meet
    // in a slope, not in a wall (it used to stand up to 26 m high right behind some tees).
    {
      const fx = Math.sin(field.teeHeading), fz = -Math.cos(field.teeHeading);
      for (const [ox, oz, dir] of [[hole.teePos[0], hole.teePos[1], -1], [hole.greenPos[0], hole.greenPos[1], 1]]) {
        for (let d = 14; d <= 42; d += 2) {
          for (let s = -9; s <= 9; s += 1) {
            const x = ox + fx * d * dir + -fz * s, z = oz + fz * d * dir + fx * s;
            const x2 = x + -fz, z2 = z + fx;
            if (x < field.bounds.minX + 2 || x > field.bounds.maxX - 2 || z < field.bounds.minZ + 2 || z > field.bounds.maxZ - 2) continue;
            const s1 = field.sampleSurface(x, z), s2 = field.sampleSurface(x2, z2);
            if (s1 === "bunker" || s2 === "bunker" || s1 === "water" || s2 === "water") continue;
            const step = Math.abs(field.sampleHeight(x2, z2) - field.sampleHeight(x, z));
            wallProbes++;
            if (step > worstStep) worstStep = step;
            assert.ok(step < 2.2, `${id} #${hole.holeNumber}: ${step.toFixed(1)} m step within one metre ${dir < 0 ? "behind the tee" : "beyond the green"}`);
          }
        }
      }
    }

    // ---- terrain apron: leaves the edge of the height field at the terrain's own height ----
    {
      const b = field.bounds;
      const apron = buildRealisticTerrainApron({ minX: b.minX, maxX: b.maxX, minZ: b.minZ, maxZ: b.maxZ, heightAt: ground.heightAt, waterLevel: field.waterLevel, hasWater }, new THREE.MeshBasicMaterial());
      const pos = apron.mesh.geometry.getAttribute("position");
      const nrm = apron.mesh.geometry.getAttribute("normal");
      apronVerts += pos.count;
      for (let i = 0; i < pos.count; i++) {
        const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
        assert.ok(Number.isFinite(x) && Number.isFinite(y) && Number.isFinite(z), `${id} #${hole.holeNumber}: apron vertex is not finite`);
        assert.ok(nrm.getY(i) > 0.2, `${id} #${hole.holeNumber}: apron face is turned over or near vertical`);
        const onEdge = x >= b.minX - 1e-6 && x <= b.maxX + 1e-6 && z >= b.minZ - 1e-6 && z <= b.maxZ + 1e-6;
        if (onEdge) {
          const h = field.sampleHeight(Math.min(b.maxX - 0.05, Math.max(b.minX + 0.05, x)), Math.min(b.maxZ - 0.05, Math.max(b.minZ + 0.05, z)));
          assert.ok(Math.abs(y - h) < 1e-3, `${id} #${hole.holeNumber}: apron leaves the terrain edge ${(y - h).toFixed(2)} m off its height`);
        }
      }
      apron.dispose();
    }

    // ---- bunker lips ----
    if (hole.bunkers.length) {
      const lips = buildRealisticBunkerLips(hole.bunkers, ground, null);
      const pos = lips.mesh.geometry.getAttribute("position");
      const lip = lips.mesh.geometry.getAttribute("aLip");
      assert.ok(pos.count > 0, `${id} #${hole.holeNumber}: bunkers but no lip geometry`);
      bunkers += hole.bunkers.length;
      lipVerts += pos.count;
      // only the vertices that triangles use: where the sand runs on into an overlapping bunker the
      // ribbon is cut and its vertices there are left unreferenced
      const used = new Set(lips.mesh.geometry.getIndex().array);
      assert.ok(used.size > pos.count * 0.5, `${id} #${hole.holeNumber}: most of the lip is cut away`);
      for (const i of used) {
        const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
        assert.ok(Number.isFinite(x) && Number.isFinite(y) && Number.isFinite(z), `${id} #${hole.holeNumber}: lip vertex is not finite`);
        const h = field.sampleHeight(x, z);
        const bn = field.surfaceMetrics(x, z, m).bunkerNorm;
        // the ribbon follows the sand line and never leaves the terrain by more than the sod is thick
        assert.ok(bn > 0.82 && bn < 1.45, `${id} #${hole.holeNumber}: lip vertex strays from the sand line (norm ${bn.toFixed(2)})`);
        assert.ok(y - h < 0.36 && y - h > -0.3, `${id} #${hole.holeNumber}: lip vertex ${(y - h).toFixed(2)} m off the terrain`);
        // where it fades out it is flush with the turf
        if (lip.getY(i) < 0.5) assert.ok(Math.abs(y - h) < 0.03, `${id} #${hole.holeNumber}: faded lip edge is not flush (${(y - h).toFixed(3)} m)`);
      }
      lips.dispose();
    }

    // ---- tee furniture ----
    const tee = buildRealisticTeeDetails(ground, { teePos: hole.teePos, heading: field.teeHeading, holeNumber: hole.holeNumber, par: hole.par });
    const fx = Math.sin(field.teeHeading), fz = -Math.cos(field.teeHeading);
    for (const obj of tee.group.children) {
      items++;
      const x = obj.position.x, z = obj.position.z;
      field.surfaceMetrics(x, z, m);
      assert.ok(m.bunkerNorm >= 1.15, `${id} #${hole.holeNumber}: tee furniture in a bunker`);
      assert.ok(m.greenNorm >= 1.3, `${id} #${hole.holeNumber}: tee furniture on a green`);
      assert.ok(m.waterNorm >= 1.1, `${id} #${hole.holeNumber}: tee furniture in a water hazard`);
      if (hasWater) assert.ok(obj.position.y > field.waterLevel + 0.3, `${id} #${hole.holeNumber}: tee furniture under water`);
      assert.ok(Math.abs(obj.position.y + 0.03 - field.sampleHeight(x, z)) < 1e-6, `${id} #${hole.holeNumber}: tee furniture not on the ground`);
      // at least 4 m to the side of the line of play
      const dx = x - hole.teePos[0], dz = z - hole.teePos[1];
      const side = Math.abs(dx * -fz + dz * fx);
      assert.ok(side >= 4, `${id} #${hole.holeNumber}: tee furniture ${side.toFixed(1)} m from the line of play`);
      // and not standing inside one of the hole's own features
      for (const f of hole.features) assert.ok(Math.hypot(x - f.x, z - f.z) >= 2, `${id} #${hole.holeNumber}: tee furniture inside a ${f.kind}`);
    }
    if (tee.group.children.length === 3) holesWithAllThree++;
    else short.push(`${id} #${hole.holeNumber}: ${tee.group.children.length}/3`);
    tee.dispose();
  }
}
assert.ok(holesWithAllThree >= holes * 0.85, `tee furniture missing on too many holes: ${short.join(", ")}`);
console.log(
  `realisticDetailTest OK: ${holes} holes, ${bunkers} bunkers with lips (${lipVerts} vertices hug the sand line), ` +
    `no wall behind any tee or beyond any green (${wallProbes} probes, steepest step ${worstStep.toFixed(2)} m per metre), ` +
    `${apronVerts} apron vertices continue the terrain past its edge, ` +
    `${items} tee furniture pieces clear of water, sand, greens and the line of play (${holesWithAllThree}/${holes} tees fully furnished` +
    (short.length ? `; partial: ${short.join(", ")}` : "") + ")",
);
