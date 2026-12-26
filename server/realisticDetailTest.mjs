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
  // (the Block World courses are not here: they are built of whole blocks — walls and steps are the
  //  point — and are never drawn by the Realistic renderer; server/blockWorldTest.mjs covers them)
  ["zombie-garden", "ZombieGardenMode", "ZOMBIE_GARDEN_HOLES"],
  ["horse-golf", "HorseGolfMode", "HORSE_GOLF_HOLES"],
  ["robot-golf", "RobotGolfMode", "ROBOT_GOLF_HOLES"],
  ["autumn-ridge", "AutumnRidgeMode", "AUTUMN_RIDGE_HOLES"],
  ["cliff-coast", "CliffCoastMode", "CLIFF_COAST_HOLES"],
  ["old-heath", "OldHeathMode", "OLD_HEATH_HOLES"],
  ["space-hop", "SpaceHopMode", "SPACE_HOP_HOLES"],
  ["candy-land", "CandyLandMode", "CANDY_LAND_HOLES"],
];
const { CourseField } = await import("../src/modes/fantasy/course/courseTerrain.ts");
const { buildRealisticBunkerLips } = await import("../src/modes/fantasy/course/realistic/bunkerLips.ts");
const { buildRealisticTeeDetails } = await import("../src/modes/fantasy/course/realistic/teeDetails.ts");

const { buildRealisticTerrainApron } = await import("../src/modes/fantasy/course/realistic/terrainApron.ts");
const THREE = await import("three");

// ---- species architecture: oak, maple and birch must not be one silhouette three times ----
// The three share a scanned skeleton; CROWN_SHAPES gives each its own build. Run a cloud of points
// spread like that skeleton's crown through each shape and compare what comes out.
const { CROWN_SHAPES } = await import("../src/modes/fantasy/course/realistic/forest.ts");
const crown = {};
for (const sp of ["oak", "maple", "birch"]) {
  let top = 0, rad = 0, sumX = 0, n = 0;
  const pts = [];
  for (let i = 0; i < 4000; i++) {
    const y = 3 + ((i * 0.61803) % 1) * 16.5, a = i * 2.39996, r = Math.sqrt((i * 0.754877) % 1) * 7.5 * Math.sin(Math.PI * Math.min(1, (y - 2) / 18));
    const p = new THREE.Vector3(Math.cos(a) * r, y, Math.sin(a) * r), nn = new THREE.Vector3(Math.cos(a), 0.3, Math.sin(a)).normalize();
    CROWN_SHAPES[sp](p, nn);
    assert.ok(Number.isFinite(p.x + p.y + p.z) && Math.abs(nn.length() - 1) < 1e-6, `${sp}: shape returns a broken point or normal`);
    top = Math.max(top, p.y); rad = Math.max(rad, Math.hypot(p.x, p.z)); sumX += p.x; n++;
    pts.push(p);
  }
  crown[sp] = { top, rad, ratio: (rad * 2) / top, pts };
}
assert.ok(crown.oak.ratio > crown.maple.ratio * 1.2 && crown.maple.ratio > crown.birch.ratio * 1.5, `crown proportions too alike: oak ${crown.oak.ratio.toFixed(2)}, maple ${crown.maple.ratio.toFixed(2)}, birch ${crown.birch.ratio.toFixed(2)} (width / height)`);
assert.ok(crown.birch.top > crown.maple.top * 1.15 && crown.oak.top < crown.maple.top, "birch should be the tallest and oak the lowest of the three");
// not mirror images or plain rescales of each other: the same skeleton point ends up in a different
// direction from the trunk in each species (limbs fork towards different points of the compass)
for (const [a, b] of [["oak", "maple"], ["oak", "birch"], ["maple", "birch"]]) {
  let apart = 0;
  for (let i = 0; i < crown[a].pts.length; i++) {
    const p = crown[a].pts[i], q = crown[b].pts[i];
    for (const sx of [1, -1]) { const d = Math.abs(Math.atan2(p.z, p.x) - Math.atan2(q.z, q.x * sx)); if (Math.min(d, Math.PI * 2 - d) < 0.35) { apart--; break; } }
    apart++;
  }
  assert.ok(apart > crown[a].pts.length * 0.55, `${a} and ${b}: limbs point the same way (or mirrored) on ${crown[a].pts.length - apart} of ${crown[a].pts.length} probes`);
}

/**
 * Roll a ball over the ground until it stops. The same ground model as the game
 * (FantasyCourseMode.stepFlight): the ball rides 15 cm above the height field, slope gravity
 * 0.65 g along the surface normal, exponential rolling resistance by surface (sand 5.2, rough 2.6,
 * green / fringe 0.92, fairway 1.35), and rest once it has moved slower than 0.45 m/s for 0.55 s.
 */
function rollToRest(field, x, z, vx, vz) {
  const g = 9.81, h = 1 / 120, n = new THREE.Vector3();
  let y = field.sampleHeight(x, z) + 0.15, vy = 0, t = 0, still = 0;
  for (let i = 0; i < 120 * 8; i++) {
    vy -= g * h;
    x += vx * h; y += vy * h; z += vz * h;
    const groundY = field.sampleHeight(x, z) + 0.15;
    if (y <= groundY) {
      y = groundY;
      field.sampleNormal(x, z, n);
      const vn = vx * n.x + vy * n.y + vz * n.z;
      const surf = field.sampleSurface(x, z);
      if (vn < -1.1) {
        const e = surf === "bunker" ? 0.14 : surf === "rough" ? 0.24 : surf === "green" || surf === "fringe" ? 0.3 : 0.44;
        vx -= (1 + e) * vn * n.x; vy -= (1 + e) * vn * n.y; vz -= (1 + e) * vn * n.z;
        const td = surf === "bunker" ? 0.48 : surf === "rough" ? 0.74 : 0.88;
        vx *= td; vz *= td;
      } else {
        if (vn < 0) { vx -= vn * n.x; vy -= vn * n.y; vz -= vn * n.z; }
        vx += n.x * g * 0.65 * h; vz += n.z * g * 0.65 * h;
        const fr = surf === "bunker" ? 5.2 : surf === "rough" ? 2.6 : surf === "green" || surf === "fringe" ? 0.92 : 1.35;
        const d = Math.exp(-fr * h);
        vx *= d; vz *= d; vy = 0;
      }
    }
    t += h;
    if (Math.hypot(vx, vy, vz) < 0.45 && t > 0.45) { still += h; if (still > 0.55) break; } else still = 0;
  }
  return { x, y, z };
}

let rolls = 0, restInSand = 0, restAtLip = 0, deepestCut = -1, deepestSink = -1;
let holes = 0, bunkers = 0, lipVerts = 0, items = 0, holesWithAllThree = 0, wallProbes = 0, worstStep = 0, apronVerts = 0;
let playProbes = 0, partProbes = 0, worstPart = 0, edgeProbes = 0, edgeLeaps = 0, lipCuts = 0, broadLips = 0;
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
      const apron = buildRealisticTerrainApron({ minX: b.minX, maxX: b.maxX, minZ: b.minZ, maxZ: b.maxZ, heightAt: ground.heightAt, waterLevel: field.waterLevel, hasWater, openSea: Boolean(hole.coastal) }, new THREE.MeshBasicMaterial());
      const pos = apron.mesh.geometry.getAttribute("position");
      const nrm = apron.mesh.geometry.getAttribute("normal");
      apronVerts += pos.count;
      for (let i = 0; i < pos.count; i++) {
        const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
        assert.ok(Number.isFinite(x) && Number.isFinite(y) && Number.isFinite(z), `${id} #${hole.holeNumber}: apron vertex is not finite`);
        assert.ok(nrm.getY(i) > 0.2, `${id} #${hole.holeNumber}: apron face is turned over or near vertical`);
        // on the open sea nothing of the apron may surface beyond the first rows (it used to leave a rim of land out at sea)
        if (hole.coastal && field.sampleHeight(Math.min(b.maxX - 0.05, Math.max(b.minX + 0.05, x)), Math.min(b.maxZ - 0.05, Math.max(b.minZ + 0.05, z))) < field.waterLevel + 0.25) assert.ok(y < field.waterLevel + 0.26, `${id} #${hole.holeNumber}: apron surfaces out at sea`);
        const onEdge = x >= b.minX - 1e-6 && x <= b.maxX + 1e-6 && z >= b.minZ - 1e-6 && z <= b.maxZ + 1e-6;
        if (onEdge) {
          const h = field.sampleHeight(Math.min(b.maxX - 0.05, Math.max(b.minX + 0.05, x)), Math.min(b.maxZ - 0.05, Math.max(b.minZ + 0.05, z)));
          assert.ok(Math.abs(y - h) < 1e-3, `${id} #${hole.holeNumber}: apron leaves the terrain edge ${(y - h).toFixed(2)} m off its height`);
        }
      }
      apron.dispose();
    }

    // ---- the mown edge as it is drawn round sand ----
    // It is read off a map of the ground, so it must run evenly across the edge (where it leapt, the
    // collars were drawn in steps), and it must be the edge the ball is played from.
    for (const b of field.hole.bunkers) {
      const reach = Math.max(b.rx, b.rz) * 2.1;
      for (let k = 0; k < 24; k++) {
        const a = (k / 24) * Math.PI * 2;
        let last = null;
        for (let r = 0; r <= reach; r += 0.2) {
          const x = b.x + Math.cos(a) * r, z = b.z + Math.sin(a) * r;
          const sd = field.surfaceMetrics(x, z, m, true).fairwaySd;
          if (last !== null && Math.min(Math.abs(sd), Math.abs(last)) < 1) {
            edgeProbes++;
            if (Math.abs(sd - last) > 0.6) edgeLeaps++;
          }
          last = sd;
          const played = field.surfaceMetrics(x, z, m).fairwaySd;
          // (corners between two edges are rounded off, so the two may part there by a stride or two; by more
          //  only right behind a green, where the played edge has a step on the line of play)
          if (m.greenNorm > 1 + 7 / field.hole.greenRadius) {
            playProbes++;
            if (sd > 0 !== played > 0) {
              partProbes++;
              worstPart = Math.max(worstPart, Math.abs(sd));
            }
          }
        }
      }
    }

    // ---- bunker lips ----
    const sand = field.hole.bunkers; // (as the field has them: moved out with the fairway's edge)
    if (sand.length) {
      const lips = buildRealisticBunkerLips(sand, ground, null);
      const pos = lips.mesh.geometry.getAttribute("position");
      const lip = lips.mesh.geometry.getAttribute("aLip");
      assert.ok(pos.count > 0, `${id} #${hole.holeNumber}: bunkers but no lip geometry`);
      bunkers += sand.length;
      lipVerts += pos.count;
      // a lip has its full breadth, but where another bunker lies right beside it
      const rings = 9;
      for (let i = 0; i < pos.count; i += rings) {
        lipCuts++;
        if (Math.hypot(pos.getX(i + rings - 1) - pos.getX(i), pos.getZ(i + rings - 1) - pos.getZ(i)) > 0.7) broadLips++;
      }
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
      // ---- a ball that really rolls into the bunker and comes to rest against the lip ----
      // Not a hand-picked spot: balls are rolled with the engine's own ground model (rollToRest
      // below mirrors the roll branch of FantasyCourseMode.stepFlight) - out from the bunker floor
      // up against the wall, and in over the lip from the turf outside. Wherever one stops, the
      // ball as it is drawn there (seated on the slope) must not cut into the lip, which parts
      // around it exactly as the vertex shader does.
      {
        const bk = sand[hole.holeNumber % sand.length];
        const liftAttr = lips.mesh.geometry.getAttribute("aLipLift");
        const index = lips.mesh.geometry.getIndex().array;
        const starts = [];
        for (let k = 0; k < 3; k++) {
          const a = (k / 3) * Math.PI * 2 + hole.holeNumber;
          const r = Math.min(bk.rx, bk.rz);
          starts.push([bk.x, bk.z, Math.cos(a) * (2.6 + k * 0.9), Math.sin(a) * (2.6 + k * 0.9)]);
          // from the turf outside, rolling in over the lip
          starts.push([bk.x + Math.cos(a) * (r + 2.2), bk.z + Math.sin(a) * (r + 2.2), -Math.cos(a) * 3.2, -Math.sin(a) * 3.2]);
        }
        for (const [sx, sz, svx, svz] of starts) {
          const rest = rollToRest(field, sx, sz, svx, svz);
          rolls++;
          const bn = field.surfaceMetrics(rest.x, rest.z, m).bunkerNorm;
          if (bn < 1.0) restInSand++;
          if (bn > 0.72 && bn < 1.12) restAtLip++;
          // the ball as drawn: raised until it touches the slope (FantasyCourseMode.seatBallOnSlope)
          const ny = field.sampleNormal(rest.x, rest.z).y;
          const off = rest.y - field.sampleHeight(rest.x, rest.z);
          const cy = rest.y + Math.max(0, 0.14 / Math.max(0.55, ny) + 0.004 - off);
          const c = new THREE.Vector3(rest.x, cy, rest.z);
          // the lip parts around the ball (terrainMaterial vertex shader, REALISTIC_LIP)
          const parted = (i) => {
            const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
            const d = Math.hypot(x - c.x, z - c.z) + Math.abs(y - c.y) * 0.5;
            const t = Math.min(1, Math.max(0, (d - 0.24) / (0.8 - 0.24)));
            return new THREE.Vector3(x, y - liftAttr.getX(i) * (1 - t * t * (3 - 2 * t)), z);
          };
          const tri = new THREE.Triangle(), near = new THREE.Vector3();
          for (let k = 0; k < index.length; k += 3) {
            const i0 = index[k];
            if (Math.abs(pos.getX(i0) - c.x) > 1.2 || Math.abs(pos.getZ(i0) - c.z) > 1.2) continue;
            tri.set(parted(i0), parted(index[k + 1]), parted(index[k + 2]));
            tri.closestPointToPoint(c, near);
            const cut = 0.14 - near.distanceTo(c);
            if (cut > deepestCut) deepestCut = cut;
            assert.ok(cut < 0.003, `${id} #${hole.holeNumber}: ball at rest (${rest.x.toFixed(2)}, ${rest.z.toFixed(2)}; bunker norm ${bn.toFixed(2)}) cuts ${(cut * 1000).toFixed(0)} mm into the lip`);
          }
          // ... nor into the ground it lies on
          for (let k = 0; k < 8; k++) {
            const a = (k / 8) * Math.PI * 2;
            for (const r of [0.05, 0.1, 0.14]) {
              const gx = c.x + Math.cos(a) * r, gz = c.z + Math.sin(a) * r;
              const sink = 0.14 - Math.hypot(r, c.y - field.sampleHeight(gx, gz));
              if (sink > deepestSink) deepestSink = sink;
              assert.ok(sink < 0.012, `${id} #${hole.holeNumber}: ball at rest sinks ${(sink * 1000).toFixed(0)} mm into the ground`);
            }
          }
        }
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
      for (const f of field.hole.features) assert.ok(Math.hypot(x - f.x, z - f.z) >= 2, `${id} #${hole.holeNumber}: tee furniture inside a ${f.kind}`);
    }
    if (tee.group.children.length === 3) holesWithAllThree++;
    else short.push(`${id} #${hole.holeNumber}: ${tee.group.children.length}/3`);
    tee.dispose();
  }
}
assert.ok(edgeProbes > 1000 && edgeLeaps < edgeProbes * 0.0005, `the mown edge round sand leaps at ${edgeLeaps} of ${edgeProbes} probes: it is drawn in steps`);
assert.ok(worstPart < 6.5 && partProbes < playProbes * 0.01, `the mown edge drawn round sand is not the one played from: ${partProbes} of ${playProbes} probes differ, by up to ${worstPart.toFixed(2)} m`);
assert.ok(broadLips > lipCuts * 0.85, `only ${broadLips} of ${lipCuts} cuts through the bunker lips have their full breadth`);
assert.ok(holesWithAllThree >= holes * 0.85, `tee furniture missing on too many holes: ${short.join(", ")}`);
console.log(
  `realisticDetailTest OK: crown width/height oak ${crown.oak.ratio.toFixed(2)} / maple ${crown.maple.ratio.toFixed(2)} / birch ${crown.birch.ratio.toFixed(2)}; ${holes} holes, ${bunkers} bunkers with lips (${lipVerts} vertices hug the sand line), ` +
    `${rolls} balls rolled into bunkers with the game's ground model (${restInSand} came to rest in the sand, ${restAtLip} against the lip): deepest cut into a lip ${(deepestCut * 1000).toFixed(1)} mm, into the ground ${(deepestSink * 1000).toFixed(1)} mm, ` +
    `the mown edge round sand runs evenly (${edgeProbes} probes, ${edgeLeaps} of them on a leap; ${((partProbes / playProbes) * 100).toFixed(1)}% drawn otherwise than played, within ${worstPart.toFixed(2)} m of the edge), ${Math.round((broadLips / lipCuts) * 100)}% of the lips at full breadth, ` +
    `no wall behind any tee or beyond any green (${wallProbes} probes, steepest step ${worstStep.toFixed(2)} m per metre), ` +
    `${apronVerts} apron vertices continue the terrain past its edge, ` +
    `${items} tee furniture pieces clear of water, sand, greens and the line of play (${holesWithAllThree}/${holes} tees fully furnished` +
    (short.length ? `; partial: ${short.join(", ")}` : "") + ")",
);
