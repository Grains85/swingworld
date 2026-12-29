// Golf course clicks: three holes per course; from the tee, the fairway and the green, three clicks each.
// Golf sends the ball to rest on the clicked spot, so the miss is measured at rest (total distance).
// The first landing is recorded as well. Run: node --experimental-strip-types server/allGamesClickGolf.mjs [course...]
import assert from "node:assert/strict";
import { writeFileSync } from "node:fs";
import * as THREE from "three";
import { fresh, click, project, inner, W, H } from "./clickAimTest.mjs";
const { setGolfLaunchOptions } = await import("../src/modes/fantasy/course/golfLaunchOptions.ts");
const { terrainClickHits } = await import("../src/modes/shared/clickSurface.ts");
document.createTextNode ??= (t) => ({ textContent: t });

export const GOLF_HOLES = {
  "autumn-ridge": [1, 3, 4],
  "cliff-coast": [1, 2, 3],
  "magic-golf": [1, 2, 4],
};
const r2 = (v) => +v.toFixed(2);
const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const angle = (a, b) => Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b))) * 180 / Math.PI;
// Full shots roll on slopes; short putts must stop close to the click.
export const golfTolerance = (d, putt = false) => (putt ? 0.5 : Math.max(1.5, d * 0.02));

function slope(f, x, z) {
  return Math.hypot(f.sampleHeight(x + 1, z) - f.sampleHeight(x - 1, z), f.sampleHeight(x, z + 1) - f.sampleHeight(x, z - 1)) / 2;
}

/** The centre line of the hole, with cumulative length. */
function line(f) {
  const h = f.hole;
  const pts = (h.waypoints?.length ? h.waypoints : [h.teePos, h.greenPos]).map((p) => [p[0], p[1]]);
  if (dist(pts[pts.length - 1], f.pinPos) > 1) pts.push([...f.pinPos]);
  let total = 0;
  const cum = [0];
  for (let i = 1; i < pts.length; i++) { total += dist(pts[i - 1], pts[i]); cum.push(total); }
  return {
    total,
    at(s, side = 0) {
      s = Math.max(0, Math.min(total, s));
      let i = 1;
      while (i < pts.length - 1 && cum[i] < s) i++;
      const a = pts[i - 1], b = pts[i], l = cum[i] - cum[i - 1] || 1;
      const u = (s - cum[i - 1]) / l;
      const ux = (b[0] - a[0]) / l, uz = (b[1] - a[1]) / l;
      return [a[0] + (b[0] - a[0]) * u - uz * side, a[1] + (b[1] - a[1]) * u + ux * side];
    },
  };
}

function place(mode, x, z, strokes) {
  const m = inner(mode), f = m.field;
  m.clearPendingClickShot?.();
  m.inFlight = false;
  if (m.flyover) m.stopFlyover?.();
  m.shotOptions = null;
  m.shotHazard = null;
  const lie = m.getActiveLie();
  const y = f.sampleHeight(x, z) + 0.15;
  lie.pos.set ? lie.pos.set(x, y, z) : Object.assign(lie.pos, { x, y, z });
  lie.strokes = strokes;
  lie.holed = false;
  m.syncBallToActivePlayer(true);
  for (let i = 0; i < 5; i++) mode.update(1 / 60);
  mode.scene.updateMatrixWorld(true);
  mode.camera.updateMatrixWorld(true);
}

/** Screen point of the drawn terrain above (x, z), if the camera sees it first. */
function visible(mode, x, z) {
  const m = inner(mode), f = m.field;
  // Use the field height first; the chosen point is then checked against the drawn mesh.
  const p = new THREE.Vector3(x, f.sampleHeight(x, z), z);
  const s = project(mode, p);
  if (!(s.z > -1 && s.z < 1 && s.x > 20 && s.x < W - 20 && s.y > 20 && s.y < H - 20)) return null;
  const o = mode.camera.position;
  const n = Math.ceil(o.distanceTo(p) / 2);
  for (let i = 1; i < n; i++) {
    const q = o.clone().lerp(p, i / n);
    if (q.distanceTo(p) < 3) break;
    if (q.y < f.sampleHeight(q.x, q.z) - 0.15) return null;
  }
  // A click near the flag means the pin; avoid that band for these ordinary ground clicks.
  const [px, pz] = f.pinPos;
  const a = project(mode, { x: px, y: f.sampleHeight(px, pz), z: pz });
  const b = project(mode, { x: px, y: f.sampleHeight(px, pz) + 3.4, z: pz });
  const ex = b.x - a.x, ey = b.y - a.y;
  const u = Math.max(0, Math.min(1, ((s.x - a.x) * ex + (s.y - a.y) * ey) / (ex * ex + ey * ey || 1)));
  if (Math.hypot(s.x - a.x - ex * u, s.y - a.y - ey * u) < 40) return null;
  return s;
}

function drawnPoint(mode, c) {
  const terrain = inner(mode).builtTerrain.terrainMesh;
  const down = new THREE.Raycaster(new THREE.Vector3(c.x, 1000, c.z), new THREE.Vector3(0, -1, 0));
  const hit = terrainClickHits(terrain, down)[0];
  return hit ? project(mode, hit.point) : project(mode, c);
}

/** Does the camera ray through this point meet the drawn terrain there first? */
function onDrawnTerrain(mode, c) {
  const s = drawnPoint(mode, c);
  mode.camera.updateMatrixWorld(true);
  const ray = new THREE.Raycaster();
  ray.setFromCamera(new THREE.Vector2((s.x / W) * 2 - 1, 1 - (s.y / H) * 2), mode.camera);
  const hit = terrainClickHits(inner(mode).builtTerrain.terrainMesh, ray)[0];
  return !!hit && Math.hypot(hit.point.x - c.x, hit.point.z - c.z) <= Math.max(0.5, c.d * 0.005);
}

function chooseStarts(mode) {
  const m = inner(mode), f = m.field, L = line(f);
  const tee = [m.ballPos.x, m.ballPos.z];
  const [px, pz] = f.pinPos;
  let fairway = null;
  const desired = Math.max(30, L.total - Math.min(L.total * 0.55, 110));
  for (let k = 0; k < 40 && !fairway; k++) {
    for (const sign of [1, -1]) {
      const s = desired + sign * k * 3;
      for (const side of [0, 5, -5, 10, -10]) {
        const p = L.at(s, side);
        if (!fairway && f.sampleSurface(...p) === "fairway" && dist(p, [px, pz]) > 25) fairway = p;
      }
      if (fairway) break;
    }
  }
  let green = null;
  for (const d of [12, 10, 14, 9, 8, 16]) {
    for (let a = 0; a < 16 && !green; a++) {
      const ang = Math.atan2(fairway ? fairway[1] - pz : 1, fairway ? fairway[0] - px : 0) + (a % 2 ? 1 : -1) * Math.ceil(a / 2) * Math.PI / 8;
      const p = [px + Math.cos(ang) * d, pz + Math.sin(ang) * d];
      if (f.sampleSurface(...p) === "green" && f.greenNormDist(...p) < 0.9) green = p;
    }
    if (green) break;
  }
  return { tee, fairway, green };
}

function chooseBank(mode, kind) {
  if (kind === "green") return null;
  const m = inner(mode), f = m.field, b = m.ballPos;
  const found = [];
  const lo = kind === "tee" ? 50 : 20, hi = kind === "tee" ? 190 : 110;
  for (let d = lo; d <= hi; d += 10) for (const deg of [0, -8, 8, -16, 16, -24, 24, -32, 32, -40, 40]) {
    const a = m.aimHeading + deg * Math.PI / 180;
    const x = b.x + Math.sin(a) * d, z = b.z - Math.cos(a) * d;
    const surf = f.sampleSurface(x, z);
    if (surf === "water") continue;
    const sl = slope(f, x, z);
    if (sl <= 0.2 || sl > 0.8) continue;
    if (Math.hypot(x - f.pinPos[0], z - f.pinPos[1]) < 2) continue;
    if (!visible(mode, x, z)) continue;
    found.push({ x, z, d, deg, surf, slope: sl, tag: "bank", bank: true });
  }
  return found.find((c) => onDrawnTerrain(mode, c)) ?? null;
}

function chooseTargets(mode, kind) {
  const m = inner(mode), f = m.field, b = m.ballPos;
  const heading = m.aimHeading;
  const cands = [];
  const ranges = kind === "tee" ? [50, 70, 90, 110, 130, 150, 170, 190] : kind === "fairway" ? [20, 30, 40, 50, 60, 70, 80, 95, 110] : [4.5, 5.5, 6.5, 8, 9.5, 11, 13];
  // Add intermediate distances for narrow fairways.
  for (let i = ranges.length - 1; i > 0; i--) ranges.push((ranges[i] + ranges[i - 1]) / 2);
  ranges.sort((a, b) => a - b);
  for (const d of ranges) for (const deg of [0, -2, 2, -4, 4, -6, 6, -8, 8, -10, 10, -13, 13, -16, 16, -19, 19, -23, 23, -26, 26, -32, 32]) {
    const a = heading + deg * Math.PI / 180;
    const x = b.x + Math.sin(a) * d, z = b.z - Math.cos(a) * d;
    const surf = f.sampleSurface(x, z);
    const allowed = kind === "green" ? surf === "green" : kind === "tee" ? ["fairway", "tee", "fringe", "green"].includes(surf) : ["fairway", "fringe", "green", "rough"].includes(surf);
    if (!allowed) continue;
      // Steep banks are measured separately (chooseBank); a slope below 20 % is still clearly a slope.
      if (slope(f, x, z) > 0.2) continue;
    if (Math.hypot(x - f.pinPos[0], z - f.pinPos[1]) < 2) continue;
    if (!visible(mode, x, z)) continue;
    cands.push({ x, z, d, deg, surf, slope: slope(f, x, z) });
  }
  const chosen = [];
  const add = (c, tag) => {
    if (!c) return;
    chosen.push({ ...c, tag });
  };
  const separate = (c) => chosen.every((q) => Math.hypot(q.x - c.x, q.z - c.z) >= (kind === "green" ? 1.5 : 12));
  // One click on the clearest slope in view.
  const bySlope = [...cands].sort((a, b) => b.slope - a.slope || a.d - b.d);
  add(bySlope.find((c) => onDrawnTerrain(mode, c)), "slope");
  for (const side of [-1, 1]) {
    const pool = cands.filter((c) => !chosen.includes(c) && separate(c) && (kind === "green" || c.surf !== "rough" || cands.filter((q) => q.surf !== "rough").length < 3));
    pool.sort((a, b) => {
      const pref = kind === "green" ? 6.5 : kind === "tee" ? 110 : 55;
      return (Math.abs(a.d - pref) + Math.abs(a.deg - side * 8) * 2) - (Math.abs(b.d - pref) + Math.abs(b.deg - side * 8) * 2);
    });
    const c = pool.find((q) => onDrawnTerrain(mode, q));
    add(c, c?.surf ?? "ground");
  }
  // Sculpted ground can leave too few targets on the usual tee distances: look further over
  // visible fairway and first cut, nearer and at smaller steps.
  if (kind === "tee" && chosen.length < 3) {
    const extra = [];
    for (let d = 25; d <= 220; d += 5) for (let deg = -40; deg <= 40; deg += 2) {
      const a = heading + deg * Math.PI / 180;
      const x = b.x + Math.sin(a) * d, z = b.z - Math.cos(a) * d;
      const surf = f.sampleSurface(x, z);
      if (surf !== "fairway" && surf !== "semi") continue;
      const sl = slope(f, x, z);
      if (sl > 0.2 || Math.hypot(x - f.pinPos[0], z - f.pinPos[1]) < 2) continue;
      extra.push({ x, z, d, deg, surf, slope: sl });
    }
    const score = (c) => Math.abs(c.d - 110) + Math.abs(c.deg) * 2 + (c.surf === "semi" ? 40 : 0);
    extra.sort((a, c) => score(a) - score(c));
    for (const c of extra) {
      if (chosen.length >= 3) break;
      if (!separate(c) || !visible(mode, c.x, c.z)) continue;
      if (onDrawnTerrain(mode, c)) add(c, c.surf);
    }
  }
  return chosen;
}

export async function measureGolf(id, opts = {}) {
  const rows = [];
  const holes = opts.holes ?? GOLF_HOLES[id];
  const courseStart = performance.now();
  for (const hole of holes) {
    setGolfLaunchOptions({ startHole: hole });
    const mode = await fresh(id);
    const m = inner(mode), f = m.field;
    assert.equal(f.hole.holeNumber, hole);
    const starts = chooseStarts(mode);
    const originalTee = { pos: m.getActiveLie().pos.clone?.(), strokes: m.getActiveLie().strokes };
    for (const kind of ["tee", "fairway", "green"]) {
      const start = starts[kind];
      if (!start) { rows.push({ id, hole, kind, status: "fail", reason: "no starting point" }); continue; }
      const strokes = kind === "tee" ? 0 : kind === "fairway" ? 1 : 2;
      const reset = () => {
        if (kind === "tee" && originalTee.pos) {
          place(mode, start[0], start[1], 0);
          m.getActiveLie().pos.copy(originalTee.pos);
          m.syncBallToActivePlayer(true);
          mode.camera.updateMatrixWorld(true);
        } else place(mode, start[0], start[1], strokes);
      };
      // If this fairway spot offers fewer than three visible targets, play from another fairway spot.
      if (kind === "fairway") {
        reset();
        if (chooseTargets(mode, kind).length < 3) {
          const L = line(f);
          outer: for (let along = 30; along < L.total - 25; along += 10) {
            const q = L.at(along);
            if (f.sampleSurface(...q) !== "fairway") continue;
            reset();
            start[0] = q[0]; start[1] = q[1];
            reset();
            if (chooseTargets(mode, kind).length === 3) break outer;
          }
        }
      }
      reset();
      const targets = chooseTargets(mode, kind);
      if (targets.length < 3) rows.push({ id, hole, kind, status: "fail", reason: "only " + targets.length + " visible targets" });
      reset();
      const bank = opts.banks === false ? null : chooseBank(mode, kind);
      if (bank) targets.push(bank);
      for (const c of targets) {
        reset();
        const s = drawnPoint(mode, c);
        const b0 = m.ballPos.clone();

        // Plain click only aims.
        m.aimTarget = null;
        const tPlain = performance.now();
        click(mode, s.x, s.y, false);
        const plainMs = performance.now() - tPlain;
        await new Promise((r) => setImmediate(r));
        mode.update(1 / 60);
        const plainFired = m.inFlight || !!m.pendingClickShot || m.ballPos.distanceTo(b0) > 0.01;
        const aim = m.aimTarget ? { ...m.aimTarget } : null;
        const aimMiss = aim ? Math.hypot(aim.x - c.x, aim.z - c.z) : Infinity;

        // Return the camera to the same view, then Shift + click.
        reset();
        let launched = -1, carry = null;
        const origPlay = m.playClickShot.bind(m);
        const t0 = performance.now();
        let played = null;
        m.playClickShot = (shot) => { played = shot; return origPlay(shot); };
        click(mode, s.x, s.y, true);
        const handlerMs = performance.now() - t0;
        for (let i = 0; i < 600; i++) {
          if (m.inFlight) { launched = performance.now() - t0; break; }
          if (!m.pendingClickShot) break;
          mode.update(1 / 60);
          if (m.inFlight) { launched = performance.now() - t0; break; }
          await new Promise((r) => setTimeout(r, 1));
        }
        m.playClickShot = origPlay;
        let wet = false;
        for (let i = 0; i < 60 * 40 && m.inFlight; i++) {
          mode.update(1 / 60);
          if (!carry && m.shotCarryRecorded) carry = m.ballPos.clone();
          if (m.field.sampleSurface(m.ballPos.x, m.ballPos.z) === "water" && m.ballPos.y <= m.field.waterLevel + 0.16) wet = true;
        }
        const lie = m.getActiveLie();
        const end = lie.pos;
        const d = Math.hypot(c.x - b0.x, c.z - b0.z);
        const miss = Math.hypot(end.x - c.x, end.z - c.z);
        const putt = !!m.shotPutt || kind === "green";
        const carryMiss = carry ? Math.hypot(carry.x - c.x, carry.z - c.z) : Infinity;
        // On a steep bank it is natural for the ball to roll down after landing.
        const steep = !!c.bank && !putt && c.slope > 0.2;
        // A bank passes when the ball stops within the full-shot tolerance, or lands on the spot (within 2 m).
        const bankRest = steep && miss <= golfTolerance(d, false);
        const tolerance = steep && !bankRest ? 2 : golfTolerance(d, putt);
        const measured = steep && !bankRest ? carryMiss : miss;
        const rollM = carry ? Math.hypot(end.x - carry.x, end.z - carry.z) : null;
        const want = Math.atan2(c.x - b0.x, -(c.z - b0.z));
        const dir = played ? angle(played.heading, want) : Infinity;
        // Aim is stored only beyond 4 m, and plain clicks must leave the ball still.
        const ok = !plainFired && aimMiss <= Math.max(1, d * 0.01) && launched >= 0 && measured <= tolerance;
        const row = {
          id, hole, kind, tag: c.tag, surface: c.surf, slope: +c.slope.toFixed(3),
          distance: r2(d), miss: r2(miss), tolerance: r2(tolerance),
          carryMiss: carry ? r2(carryMiss) : null,
          bank: steep,
          clicked: [r2(c.x), r2(c.z)],
          landed: carry ? [r2(carry.x), r2(carry.z)] : null,
          rested: [r2(end.x), r2(end.z)],
          aimMiss: Number.isFinite(aimMiss) ? r2(aimMiss) : null,
          direction: Number.isFinite(dir) ? r2(dir) : null,
          putt: !!m.shotPutt, wet, plainFired,
          plainMs: r2(plainMs), handlerMs: r2(handlerMs), launchMs: r2(launched),
          rollM: rollM === null ? null : r2(rollM),
          trials: m.clickTrials ?? null,
          gridTrials: m.clickGridTrials ?? null,
          work: m.clickWork ?? null,
          status: !ok ? "fail" : steep ? (bankRest ? "stopped near spot" : "landed on spot, then rolled " + (rollM ?? 0).toFixed(1) + " m") : "ok",
        };
        rows.push(row);
        console.log(id, hole, kind, c.tag, "d", row.distance, "slope", row.slope, "rest miss", row.miss, "/", row.tolerance,
          "carry miss", row.carryMiss, "aim miss", row.aimMiss, "plain", row.plainMs, "handler", row.handlerMs, "launch", row.launchMs, row.status);
      }
    }
    m.clearPendingClickShot?.();
    mode.dispose?.();
  }
  console.log(id, "course time", ((performance.now() - courseStart) / 1000).toFixed(1), "s");
  return rows;
}

if (process.argv[1]?.endsWith("allGamesClickGolf.mjs")) {
  const ids = process.argv.slice(2).length ? process.argv.slice(2) : Object.keys(GOLF_HOLES);
  const all = {};
  for (const id of ids) all[id] = await measureGolf(id, process.env.HOLE ? { holes: process.env.HOLE.split(",").map(Number) } : {});
  if (process.env.JSON_OUT) writeFileSync(process.env.JSON_OUT, JSON.stringify(all, null, 2));
  const rows = Object.values(all).flat();
  const bad = rows.filter((r) => r.status === "fail");
  const banks = rows.filter((r) => r.bank);
  const groups = [
    ["full shots", rows.filter((r) => !r.bank && r.kind !== "green" && r.miss !== undefined)],
    ["short putts", rows.filter((r) => r.kind === "green" && r.miss !== undefined)],
  ];
  for (const [name, list] of groups) {
    if (!list.length) continue;
    const worst = list.reduce((a, b) => (b.miss > a.miss ? b : a));
    const slowest = list.reduce((a, b) => (b.launchMs > a.launchMs ? b : a));
    console.log(name + ": " + list.length + " clicks, worst rest miss " + worst.miss.toFixed(2) + " m (" + worst.id + " hole " + worst.hole + ", " + worst.kind + ", " + worst.distance + " m shot, tolerance " + worst.tolerance + " m); slowest click-to-shot " + slowest.launchMs.toFixed(1) + " ms");
  }
  console.log("steep banks > 20 %: " + banks.length + " clicks");
  for (const r of banks) {
    console.log("  " + r.id + " " + r.hole + " " + r.kind + ": slope " + (r.slope * 100).toFixed(0) + " %, clicked " + JSON.stringify(r.clicked) + ", landed " + JSON.stringify(r.landed) + " (" + r.carryMiss + " m), rested " + JSON.stringify(r.rested) + " (" + r.miss + " m) " + r.status);
  }
  for (const r of bad) console.log("FAIL", r.id, r.hole, r.kind, r.tag || "", r.reason || (r.distance + " m shot, rest miss " + r.miss + " m, landing miss " + r.carryMiss + " m, tolerance " + r.tolerance + " m"));
  console.log("golf clicks", rows.length, "failed", bad.length);
  if (!process.env.REPORT) assert.equal(bad.length, 0);
  process.exit(bad.length && !process.env.REPORT ? 1 : 0);
}
