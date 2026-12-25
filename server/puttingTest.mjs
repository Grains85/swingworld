// The putting view's reading of a green (src/modes/fantasy/course/puttingRead.ts): the survey of a
// green against the course's own ground, and the read of a putt against the game's own roll
// (physics/flight.ts, stepped as the course engine steps it) on the real greens of the courses.
import assert from "node:assert/strict";
import { registerHooks } from "node:module";

registerHooks({
  resolve(id, context, next) {
    return next(id.startsWith(".") && !/\.\w+$/.test(id) ? id + ".ts" : id, context);
  },
});

const F = await import("../src/physics/flight.ts");
const P = await import("../src/modes/fantasy/course/puttingRead.ts");
const { CourseField } = await import("../src/modes/fantasy/course/courseTerrain.ts");
const { AUTUMN_RIDGE_HOLES } = await import("../src/modes/fantasy/AutumnRidgeMode.ts");
const { PEBBLE_BEACH_HOLES } = await import("../src/modes/fantasy/PebbleBeachMode.ts");
const { MAGIC_GOLF_HOLES } = await import("../src/modes/fantasy/MagicGolfMode.ts");
const { MINECRAFT_GOLF_HOLES } = await import("../src/modes/fantasy/MinecraftGolfMode.ts");

const THREE = await import("three");
const { PuttingGrid, planeMeshGround } = await import("../src/modes/fantasy/course/puttingGrid.ts");

const G = 9.81;

// 1. How long a putt plays
assert.equal(P.puttPlaysLikeM(6, 0), 6, "a level putt plays its own length");
assert.ok(P.puttPlaysLikeM(6, 0.1) > 7 && P.puttPlaysLikeM(6, 0.1) < 7.6, "10 cm of climb costs about 1.3 m at stimp 10");
assert.ok(P.puttPlaysLikeM(6, -0.1) < 5 && P.puttPlaysLikeM(6, -0.1) > 4.4, "10 cm of fall saves as much");
assert.ok(P.puttPlaysLikeM(2, -1) > 0, "a putt never plays no length at all");

/** A putt rolled by the game's own functions on the hole's own ground: how near the cup it passes, and where it stops. */
function enginePutt(field, x, z, heading, speed) {
  const pos = { x, y: field.sampleHeight(x, z) + 0.15, z };
  const vel = { x: Math.sin(heading) * speed, y: 0, z: -Math.cos(heading) * speed };
  const spin = { x: (vel.z / speed) * (speed / 0.021335), y: 0, z: (-vel.x / speed) * (speed / 0.021335) };
  const acc = { x: 0, y: 0, z: 0 };
  const h = 1 / 240;
  const [pinX, pinZ] = field.pinPos;
  let nearest = Infinity;
  let slow = 0;
  for (let t = h; t < 40; t += h) {
    F.stepVelocity(vel, spin, false, G, h, acc);
    pos.x += vel.x * h;
    pos.y += vel.y * h;
    pos.z += vel.z * h;
    const groundY = field.sampleHeight(pos.x, pos.z) + 0.15;
    const above = pos.y - groundY;
    if (above <= 0.04) {
      const n = field.sampleNormal(pos.x, pos.z);
      if (F.touchesGround(above, vel, n)) {
        pos.y = groundY;
        F.contactTurf(vel, spin, n, field.sampleSurface(pos.x, pos.z), G, h);
      }
    }
    nearest = Math.min(nearest, Math.hypot(pos.x - pinX, pos.z - pinZ));
    // (the engine calls a ball at rest once it has been slower than 0.45 m/s for 0.55 s)
    if (t > 0.45 && Math.hypot(vel.x, vel.y, vel.z) < 0.45) {
      slow += h;
      if (slow > 0.55) break;
    } else slow = 0;
  }
  return { nearest, restToPin: Math.hypot(pos.x - pinX, pos.z - pinZ) };
}

let greens = 0;
let asked = 0;
let read = 0;
let worstNode = 0;
let worstBetween = 0;
let worstPass = 0;
let worstRest = 0;
let worstEnd = 0;
const passes = [];
let slopes = 0;
let slopesTrue = 0;
let signChecked = 0;
let signRight = 0;
let longestBreak = 0;
const scratch = { h: 0, gu: 0, gv: 0, edge: 0, inside: true };

for (const [id, holes] of [
  ["autumn-ridge", AUTUMN_RIDGE_HOLES],
  ["pebble-beach", PEBBLE_BEACH_HOLES],
  ["magic-golf", MAGIC_GOLF_HOLES],
  ["minecraft-golf", MINECRAFT_GOLF_HOLES],
]) {
  for (const idx of [0, 4, 8, 13, 17]) {
    const hole = holes[idx];
    if (!hole) continue;
    const field = new CourseField(hole, id);
    const s = P.surveyGreen(field);
    assert.equal(s.cell, 0.25, "a green is surveyed every quarter of a metre");
    greens++;
    const [pinX, pinZ] = field.pinPos;

    // 2. The survey is the course's own ground: at its nodes exactly, between them to within a few centimetres on the green
    assert.ok(Math.abs(s.rx * s.fx + s.rz * s.fz) < 1e-9 && Math.abs(Math.hypot(s.fx, s.fz) - 1) < 1e-9, "the survey's axes are unit and square");
    assert.ok(Math.hypot(...P.worldToSurvey(s, pinX, pinZ)) < 1e-9, "the cup is the survey's origin");
    for (let j = 0; j < s.n; j += 7) {
      for (let i = 0; i < s.n; i += 7) {
        const [x, z] = P.surveyToWorld(s, s.u0 + i * s.cell, s.v0 + j * s.cell);
        worstNode = Math.max(worstNode, Math.abs(s.height[j * s.n + i] - field.sampleHeight(x, z)));
      }
    }
    let onGreen = 0;
    for (let k = 0; k < 400; k++) {
      const u = s.u0 + ((k * 0.6180339) % 1) * (s.n - 1) * s.cell;
      const v = s.v0 + ((k * 0.7548777) % 1) * (s.n - 1) * s.cell;
      const [x, z] = P.surveyToWorld(s, u, v);
      const p = P.surveyAt(s, u, v, scratch);
      assert.ok(p.inside);
      const norm = field.greenNormDist(x, z);
      // (well inside the putting surface: its rim is where the land outside is blended in)
      if (norm > 0.85) continue;
      onGreen++;
      worstBetween = Math.max(worstBetween, Math.abs(p.h - field.sampleHeight(x, z)));
      assert.ok(p.edge < 0, `a point on the green is inside the survey's outline (${id} ${idx + 1})`);
      // the slope it reports is the ground's: a short step against it goes down
      const steep = Math.hypot(p.gu, p.gv);
      if (steep > 0.025) {
        // a quarter of a metre down the slope it reports, the ground has fallen by about that slope
        // (all but where a greenside bunker's lip runs onto the green: a crease no lattice follows)
        const [dx, dz] = [(-p.gu * s.rx - p.gv * s.fx) / steep, (-p.gu * s.rz - p.gv * s.fz) / steep];
        const fall = field.sampleHeight(x, z) - field.sampleHeight(x + dx * 0.25, z + dz * 0.25);
        slopes++;
        if (fall > 0 && Math.abs(fall - steep * 0.25) < 0.01) slopesTrue++;
      }
    }
    assert.ok(onGreen > 40, `the survey covers the green (${id} ${idx + 1}: ${onGreen} points)`);
    assert.equal(P.surveyAt(s, s.u0 - 3, 0, scratch).inside, false, "beyond the lattice is outside");

    // 3. A read putt, rolled by the game's own physics on the hole's own ground, finds the cup
    if (field.block) continue; // (block courses: the survey is checked above; their stepped ground is not a putting surface to read)
    for (const dist of [3, 6, 10]) {
      for (let a = 0; a < 8; a++) {
        const ang = (a / 8) * Math.PI * 2 + idx;
        const x = pinX + Math.cos(ang) * dist;
        const z = pinZ + Math.sin(ang) * dist;
        if (field.sampleSurface(x, z) !== "green" || field.greenNormDist(x, z) > 0.88) continue;
        asked++;
        const r = P.readPutt(s, x, z, G);
        if (!r) continue;
        read++;
        assert.ok(Math.abs(r.distM - dist) < 1e-6);
        assert.ok(Math.abs(r.elevM - (field.sampleHeight(pinX, pinZ) - field.sampleHeight(x, z))) < 0.01);
        assert.ok(r.speedMs > 0.5 && r.speedMs < 9, `a putter's pace (${r.speedMs.toFixed(2)} m/s for ${dist} m)`);
        assert.ok(r.path.length >= 4 && Math.hypot(r.path[0] - x, r.path[1] - z) < 1e-6, "the path starts at the ball");
        const end = r.path.length - 2;
        worstEnd = Math.max(worstEnd, Math.hypot(r.path[end] - pinX, r.path[end + 1] - pinZ));
        const e = enginePutt(field, x, z, r.heading, r.speedMs);
        passes.push(e.nearest);
        worstPass = Math.max(worstPass, e.nearest);
        worstRest = Math.max(worstRest, e.restToPin);
        longestBreak = Math.max(longestBreak, Math.abs(r.aimOffsetM));
        // the line is started on the high side: with the ground rising to the right of the putt, right of the cup
        const direct = Math.atan2(pinX - x, -(pinZ - z));
        let rise = 0;
        for (const f of [0.25, 0.5, 0.75]) {
          const mx = x + (pinX - x) * f;
          const mz = z + (pinZ - z) * f;
          rise += field.sampleHeight(mx + Math.cos(direct) * 0.5, mz + Math.sin(direct) * 0.5) - field.sampleHeight(mx - Math.cos(direct) * 0.5, mz - Math.sin(direct) * 0.5);
        }
        if (Math.abs(r.aimOffsetM) > 0.2 && Math.abs(rise) > 0.03) {
          signChecked++;
          if (Math.sign(r.aimOffsetM) === Math.sign(rise)) signRight++;
        }
        const off = Math.atan2(Math.sin(r.heading - direct), Math.cos(r.heading - direct));
        assert.ok(Math.abs(Math.tan(off) * dist - r.aimOffsetM) < 1e-6, "the heading and the offset at the cup say the same");
      }
    }
  }
}

assert.ok(worstNode < 1e-4, `survey nodes are the ground (${worstNode})`);
// (the worst is at the crease where a greenside bunker's lip runs onto the green)
assert.ok(worstBetween < 0.03, `between nodes within a few centimetres (${worstBetween.toFixed(4)} m)`);
assert.ok(slopes > 500 && slopesTrue >= slopes * 0.95, `the slope it reports is the ground's (${slopesTrue} of ${slopes})`);
// (the wilder greens have slopes a ball barely rests on: no read is given there, and none is better than a wrong one)
assert.ok(asked > 200 && read >= asked * 0.55, `most putts on a green can be read (${read} of ${asked})`);
// the cup takes a ball that passes within 0.48 m: every read putt passes inside that, nearly all well inside
passes.sort((a, b) => a - b);
assert.ok(worstPass < 0.48, `a read putt passes the cup within ${worstPass.toFixed(2)} m`);
assert.ok(passes[Math.floor(passes.length * 0.9)] < 0.3, `nine in ten within 0.3 m (${passes[Math.floor(passes.length * 0.9)].toFixed(2)} m)`);
assert.ok(worstRest < 0.6, `and stops within ${worstRest.toFixed(2)} m of it`);
assert.ok(worstEnd < 0.45, `the drawn path ends at the cup (${worstEnd.toFixed(2)} m)`);
assert.ok(signChecked >= 10 && signRight >= signChecked * 0.9, `putts are started on the high side (${signRight} of ${signChecked})`);

// 4. The ground as a look draws it: a plane of quads, each split from its (0, 1) corner to its (1, 0) corner
{
  const geo = new THREE.PlaneGeometry(8, 6, 4, 3);
  geo.rotateX(-Math.PI / 2);
  const pos = geo.getAttribute("position");
  const hill = (x, z) => 0.3 * Math.sin(x * 0.9) + 0.2 * Math.cos(z * 1.3) + 0.05 * x * z;
  for (let i = 0; i < pos.count; i++) pos.setY(i, hill(pos.getX(i) + 10, pos.getZ(i) - 20));
  const mesh = new THREE.Mesh(geo);
  mesh.position.set(10, 0, -20);
  const ground = planeMeshGround(mesh);
  assert.ok(ground, "a terrain plane can be read");
  for (let i = 0; i < pos.count; i++) {
    assert.ok(Math.abs(ground(pos.getX(i) + 10, pos.getZ(i) - 20) - pos.getY(i)) < 1e-6, "at a vertex the drawn ground is the vertex");
  }
  // inside a triangle: where a ray straight down meets the mesh
  const ray = new THREE.Raycaster();
  mesh.updateMatrixWorld();
  let worst = 0;
  for (let k = 0; k < 60; k++) {
    const x = 6.2 + ((k * 0.6180339) % 1) * 7.6;
    const z = -22.8 + ((k * 0.7548777) % 1) * 5.6;
    ray.set(new THREE.Vector3(x, 50, z), new THREE.Vector3(0, -1, 0));
    const hit = ray.intersectObject(mesh)[0];
    assert.ok(hit, "the ray meets the plane");
    worst = Math.max(worst, Math.abs(hit.point.y - ground(x, z)));
  }
  assert.ok(worst < 1e-5, `between vertices it is the triangle under the point (${worst})`);
  assert.equal(planeMeshGround(new THREE.Mesh(new THREE.SphereGeometry(1))), null, "anything else is not read");
}

// 5. The grid on a green: beads on its lines, running downhill, never under the ground as drawn
let beadsSeen = 0;
let beadsRun = "";
{
  const field = new CourseField(AUTUMN_RIDGE_HOLES[0], "autumn-ridge");
  const s = P.surveyGreen(field);
  const grid = new PuttingGrid();
  // a drawn ground that stands 4 cm above the true one over half the green
  const drawnGround = (x, z) => field.sampleHeight(x, z) + (x > field.pinPos[0] ? 0.04 : -0.04);
  grid.setGreen(s, drawnGround);
  assert.ok(grid.hasGreen && !grid.isShown && !grid.isDrawn, "a laid grid waits to be shown");
  grid.show(true);
  grid.update(1);
  assert.ok(grid.isShown && grid.isDrawn);
  assert.ok(grid.beadCount > 300 && grid.beadCount < 2500, `a bead to every metre of line on the green (${grid.beadCount})`);
  const mesh = grid.group.getObjectByName("putt-grid");
  const points = grid.group.getObjectByName("putt-beads");
  assert.ok(mesh && points && mesh.geometry.index.count > 3000, "a mesh over the green and its beads");
  const mp = mesh.geometry.getAttribute("position");
  for (let i = 0; i < mp.count; i += 13) {
    const x = mp.getX(i);
    const z = mp.getZ(i);
    assert.ok(mp.getY(i) > field.sampleHeight(x, z) + 0.01 && mp.getY(i) > drawnGround(x, z) + 0.01, "the grid lies above the true ground and above the drawn one");
    assert.ok(mp.getY(i) < Math.max(field.sampleHeight(x, z), drawnGround(x, z)) + 0.05, "and close to it");
  }
  // every bead that moves, moves down (one short step: next to none starts its life again in it,
  // and one that has hardly moved is on ground too nearly level to tell)
  const bp = points.geometry.getAttribute("position");
  const alpha = points.geometry.getAttribute("aAlpha");
  const from = Array.from({ length: bp.count }, (_, i) => [bp.getX(i), bp.getZ(i)]);
  grid.update(0.02);
  let moved = 0;
  let down = 0;
  for (let i = 0; i < bp.count; i++) {
    const d = Math.hypot(bp.getX(i) - from[i][0], bp.getZ(i) - from[i][1]);
    assert.ok(d < 0.031 || d > 0.04, "a bead runs no faster than 1.5 m/s");
    if (d < 0.008 || d > 0.031 || alpha.getX(i) <= 0) continue;
    moved++;
    if (field.sampleHeight(bp.getX(i), bp.getZ(i)) < field.sampleHeight(from[i][0], from[i][1])) down++;
  }
  assert.ok(moved > 100 && down >= moved * 0.97, `beads run downhill (${down} of ${moved} that moved)`);
  beadsSeen = grid.beadCount;
  beadsRun = `${down} of the ${moved} on a slope`;
  // a read putt's line is drawn as a ribbon, and kept when the grid is laid on another look's ground
  const r = P.readPutt(s, field.pinPos[0] + 3, field.pinPos[1] + 2, G);
  if (r) {
    grid.setPath(r.path);
    assert.ok(grid.group.getObjectByName("putt-line"), "the putt's line is drawn");
    grid.drape(null);
    assert.ok(grid.group.getObjectByName("putt-line"), "and kept on another look's ground");
    grid.setPath(null);
  }
  // (laid on the true ground from here on)
  grid.drape(null);
  const ground = (x, z) => field.sampleHeight(x, z);
  assert.equal(grid.group.getObjectByName("putt-line"), undefined);

  // the thread of a rolling putt: its head is the ball in every frame, a point laid down every few
  // centimetres, nothing built anew while the ball rolls
  const thread = grid.group.getObjectByName("putt-thread");
  const tp = thread.geometry.getAttribute("position");
  const [x0, z0] = [field.pinPos[0] + 4, field.pinPos[1] + 1];
  grid.threadStart(x0, z0);
  assert.equal(thread.visible, false, "no thread before the ball has moved");
  const geoBefore = thread.geometry;
  let drawn = 0;
  for (let k = 1; k <= 300; k++) {
    // (2 m/s at 120 frames a second, then slowing)
    const x = x0 - 3 * (1 - Math.exp(-k / 90));
    const z = z0 - 0.3 * (k / 300);
    grid.threadTo(x, z);
    const count = thread.geometry.drawRange.count;
    assert.ok(count >= drawn, "the thread only grows");
    drawn = count;
    const head = count / 6;
    const hx = (tp.getX(head * 2) + tp.getX(head * 2 + 1)) / 2;
    const hz = (tp.getZ(head * 2) + tp.getZ(head * 2 + 1)) / 2;
    // (to the grain of a 32-bit position some hundreds of metres from the origin)
    assert.ok(Math.hypot(hx - x, hz - z) < 3e-4, `the thread's head is the ball in frame ${k}`);
  }
  assert.ok(thread.visible && thread.geometry === geoBefore, "the thread is one ribbon, written in place");
  assert.ok(drawn / 6 > 50 && drawn / 6 < 90, `a point to every four centimetres of a three-metre putt (${drawn / 6})`);
  for (let i = 0; i <= drawn / 6; i += 7) {
    const y = tp.getY(i * 2);
    const x = (tp.getX(i * 2) + tp.getX(i * 2 + 1)) / 2;
    const z = (tp.getZ(i * 2) + tp.getZ(i * 2 + 1)) / 2;
    assert.ok(y > ground(x, z) + 0.02 && y < ground(x, z) + 0.06, "the thread lies on the green");
  }
  grid.threadEnd();
  grid.update(1);
  assert.ok(thread.visible, "a finished putt's thread stays a moment");
  for (let k = 0; k < 5; k++) grid.update(1);
  assert.ok(!thread.visible, "and then goes");

  // the shaders are built ahead: one unseen speck in each material for two frames
  grid.prewarm();
  const specks = grid.group.children[1];
  assert.ok(specks.visible && specks.children.length === 4 && new Set(specks.children.map((c) => c.material)).size === 4, "a speck in each of the four materials");
  grid.update(0.016);
  grid.update(0.016);
  assert.ok(!specks.visible, "drawn for two frames only");

  grid.show(false);
  for (let k = 0; k < 10; k++) grid.update(0.05);
  assert.ok(!grid.isDrawn, "a hidden grid is not drawn");
  grid.setGreen(null);
  assert.ok(!grid.hasGreen && !grid.group.getObjectByName("putt-grid") && !grid.group.getObjectByName("putt-beads"), "nothing is left of it between holes");
  grid.dispose();
}

console.log(
  `puttingTest OK: ${greens} greens surveyed (between nodes within ${(worstBetween * 1000).toFixed(1)} mm, slope true at ${slopesTrue}/${slopes} points); ${read} of ${asked} putts read, ` +
    `each rolled by the game's physics passes within ${(worstPass * 100).toFixed(0)} cm of the cup and stops within ${(worstRest * 100).toFixed(0)} cm; ` +
    `longest break ${longestBreak.toFixed(2)} m; started on the high side ${signRight}/${signChecked}; ${beadsSeen} beads on a green, ${beadsRun} running downhill`,
);
