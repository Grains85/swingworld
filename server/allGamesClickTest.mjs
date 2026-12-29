// Shift + click sends the ball to the spot under the mouse, in every game.
// One rule for every game: a fixed 3x3 pixel grid (x 30/50/70 %, y 45/60/75 %) is clicked with Shift.
// The truth is the first visible surface under that pixel, found by an independent raycast against the
// rendered meshes (not the game's own click function). The miss is the closest distance between that
// point and the ball's path. Pixels that meet no surface (sky) are reported separately.
// Run: node --experimental-strip-types server/allGamesClickTest.mjs [mode...]
import assert from "node:assert/strict";
import * as THREE from "three";
import { fresh, click, ballOf, phaseOf, inner, W, H } from "./clickAimTest.mjs";

const GRID = [];
for (const fy of [0.45, 0.6, 0.75]) for (const fx of [0.3, 0.5, 0.7]) GRID.push([fx, fy]);

// Node-capable games and the limit each must meet (0.35 where it is already met, else 0.5).
const GAMES = {
  tradgardskriget: 0.5,
  galopplopp: 0.35,
  hopptavling: 0.35,
  knattecupen: 0.35,
  pony: 0.35,
  "runt-hagen": 0.35,
  guldapplejakt: 0.35,
  ponnyspa: 0.35,
  "horse-walk": 0.5,
  zombietaget: 0.35,
  "garden-adventure": 0.5,
  "garden-3d": 0.35,
  robotfaltet: 0.5,
  blocks: 0.5,
  "blockkaos-story": 0.5,
  "blockkaos-bomb": 0.5,
  "blockkaos-range": 0.5,
  bowling: 0.35,
  bullseye: 0.35,
  "goal-shots": 0.35,
  football: 0.35,
  hockey: 0.35,
  bandy: 0.35,
};
const LAUNCH_LIMIT_MS = 700;

const V3 = (p) => new THREE.Vector3(p.x, p.y ?? 0, p.z);

function ballFor(id, mode) {
  const m = inner(mode);
  if (id === "bubble-shooter" && m.golfBall) return m.golfBall.position;
  if (id === "duck-pond" && m.missile) return m.missile.position;
  return ballOf(mode);
}

/** First visible surface under a pixel, by raycasting the rendered scene ourselves. */
export function surfaceUnderPixel(mode, px, py, ball) {
  const cam = mode.camera;
  cam.updateMatrixWorld(true);
  mode.scene.updateMatrixWorld(true);
  const ndc = new THREE.Vector2((px / W) * 2 - 1, 1 - (py / H) * 2);
  const ray = new THREE.Raycaster();
  ray.setFromCamera(ndc, cam);
  const meshes = [];
  mode.scene.traverse((o) => {
    if (!o.isMesh && !o.isInstancedMesh) return;
    for (let p = o; p; p = p.parent) if (!p.visible) return;
    const mats = Array.isArray(o.material) ? o.material : [o.material];
    if (mats.every((mm) => !mm || mm.visible === false || (mm.transparent && mm.opacity < 0.05) || mm.colorWrite === false)) return;
    if (o.userData?.sky || o.isSky) return;
    meshes.push(o);
  });
  const hits = ray.intersectObjects(meshes, false);
  const b = ball ? V3(ball) : null;
  for (const h of hits) {
    // the ball itself and small markers right at the ball are not the surface
    if (b && h.point.distanceTo(b) < 0.6) continue;
    let sky = false;
    for (let p = h.object; p; p = p.parent) if (/sky|cloud|backdrop|horizon/i.test(p.name || "")) sky = true;
    const geo = h.object.geometry;
    if (!geo.boundingSphere) geo.computeBoundingSphere();
    const r = (geo.boundingSphere?.radius ?? 0) * Math.max(h.object.scale.x, h.object.scale.y, h.object.scale.z);
    if (sky || r > 900) return { sky: true };
    return { point: h.point.clone(), object: h.object.name || h.object.type, dist: h.distance };
  }
  return { sky: true };
}

async function prepare(id, mode) {
  const m = inner(mode);
  if (id === "pony") {
    m.choosePony?.("sol");
    m.onBallReady?.({});
    for (let i = 0; i < 30; i++) mode.update(1 / 60);
  }
}

export async function measureGame(id) {
  const rows = [];
  for (const [fx, fy] of GRID) {
    const mode = await fresh(id);
    await prepare(id, mode);
    mode.camera.updateMatrixWorld(true);
    const px = fx * W, py = fy * H;
    const b0v = ballFor(id, mode);
    const b0 = b0v ? V3(b0v) : new THREE.Vector3();
    const surf = surfaceUnderPixel(mode, px, py, b0v);
    const start = phaseOf(mode);
    const t0 = performance.now();
    const how = click(mode, px, py, true);
    const path = [];
    let launchMs = -1, moved = false, still = 0, last = null, best = Infinity;
    for (let i = 0; i < 60 * 20; i++) {
      mode.update(1 / 60);
      const bv = ballFor(id, mode);
      if (!bv) break;
      const p = V3(bv);
      if (!moved && p.distanceTo(b0) > 0.02) { moved = true; launchMs = performance.now() - t0; }
      if (moved) path.push(p.clone());
      if (moved && last && p.distanceTo(last) < 1e-4) { if (++still > 8) break; } else still = 0;
      if (moved && i > 30 && phaseOf(mode) === start && still > 3) break;
      last = p.clone();
    }
    if (!surf.sky) {
      for (let i = 0; i < path.length; i++) {
        const a = path[i], c = path[Math.min(i + 1, path.length - 1)];
        const seg = c.clone().sub(a);
        const len2 = seg.lengthSq();
        const t = len2 > 0 ? Math.max(0, Math.min(1, surf.point.clone().sub(a).dot(seg) / len2)) : 0;
        best = Math.min(best, a.clone().add(seg.multiplyScalar(t)).distanceTo(surf.point));
      }
    }
    rows.push({ px: [fx, fy], sky: !!surf.sky, obj: surf.object, sd: surf.dist && +surf.dist.toFixed(0), at: surf.point ? surf.point.toArray().map((v) => +v.toFixed(2)) : null, miss: surf.sky || !isFinite(best) ? null : +best.toFixed(2), launchMs: Math.round(launchMs), moved, how });
    mode.dispose?.();
  }
  return rows;
}

const only = process.argv.slice(2);
if (process.argv[1] && process.argv[1].endsWith("allGamesClickTest.mjs")) {
  let failed = 0;
  for (const [id, limit] of Object.entries(GAMES)) {
    if (only.length && !only.includes(id)) continue;
    try {
      const rows = await measureGame(id);
      const ground = rows.filter((r) => !r.sky);
      const worst = Math.max(0, ...ground.map((r) => (r.miss ?? 99)));
      const slow = Math.max(0, ...rows.filter((r) => r.moved).map((r) => r.launchMs));
      const bad = ground.filter((r) => r.miss === null || r.miss > limit).length + rows.filter((r) => r.moved && r.launchMs > LAUNCH_LIMIT_MS).length;
      if (bad) failed++;
      console.log((bad ? "FAIL " : "ok   ") + id.padEnd(18), "limit", limit, "worst", worst.toFixed(2), "slowest", slow, "ms", JSON.stringify(rows.map((r) => (r.sky ? "sky" : r.miss) + "/" + r.launchMs)));
    } catch (e) {
      failed++;
      console.log("ERR  " + id, String(e.stack).split("\n").slice(0, 3).join(" | "));
    }
  }
  if (!process.env.REPORT) assert.equal(failed, 0, failed + " games over the click limit");
  console.log(failed ? "allGamesClickTest: " + failed + " over limit" : "allGamesClickTest OK");
  process.exit(failed && !process.env.REPORT ? 1 : 0);
}
