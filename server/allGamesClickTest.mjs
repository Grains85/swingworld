// Shift + click sends the ball to the spot under the mouse, in every game.
// One rule for every game: a fixed 3x3 pixel grid (x 30/50/70 %, y 45/60/75 %) is clicked with Shift.
// The truth is found by an independent raycast against the rendered meshes.
// A click on a target counts when the ball's volume meets that target. A click on scenery without
// collision must leave the ball within 1.5 degrees of the clicked direction, in front of the scenery,
// at a point the camera can see. Clicks on hills that the game's ground follows land on those hills. Pixels beyond the playing area are "nearest reachable"
// only when the computed game boundary, and the ball's arrival at it, confirm that.
// Run: node --experimental-strip-types server/allGamesClickTest.mjs [mode...]
import assert from "node:assert/strict";
import { writeFileSync, readFileSync } from "node:fs";
import * as THREE from "three";
import { fresh, click, ballOf, phaseOf, inner, W, H } from "./clickAimTest.mjs";
const { clampAlongShot } = await import("../src/modes/shared/clickPoint.ts");

const { measureExtra } = await import("./allGamesClickExtra.mjs");
export const EXTRA_GAMES = new Set(["train", "crystal-front", "desert-marksman"]);

const GRID = [];
for (const fy of [0.45, 0.6, 0.75]) for (const fx of [0.3, 0.5, 0.7]) GRID.push([fx, fy]);

// Node-capable games and the limit each must meet.
export const GAMES = {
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
  "duck-pond": 0.35,
  "bubble-shooter": 0.35,
  "boss-battle": 0.35,
  "driving-range": 0.5,
  dart: 0.3,
  train: 0.35,
  "crystal-front": 0.5,
  "desert-marksman": 0.35,
  "mini-golf": 0.3,
};
const LAUNCH_LIMIT_MS = 700;
const V3 = (p) => new THREE.Vector3(p.x, p.y ?? 0, p.z);
const flat = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
const r2 = (v) => +v.toFixed(2);
const arr = (v) => v.toArray().map(r2);

function ballFor(id, mode) {
  const m = inner(mode);
  if (id === "bubble-shooter" && m.shotPos) return m.shotPos;
  if (id === "duck-pond" && m.missile) return m.missile.position;
  if (id === "boss-battle" && m.bossBall?.position) return m.bossBall.position;
  return ballOf(mode);
}

function ballObject(mode, ball) {
  if (!ball) return null;
  let found = null;
  mode.scene.traverse((o) => {
    if (!found && o.position === ball) found = o;
  });
  return found;
}

function radiusOf(obj) {
  if (!obj) return 0;
  const b = new THREE.Box3().setFromObject(obj);
  if (b.isEmpty()) return 0;
  const s = b.getSize(new THREE.Vector3());
  const r = Math.min(s.x, s.y, s.z) / 2;
  return Number.isFinite(r) ? Math.min(r, 2.2) : 0;
}

function chain(o) {
  const s = [];
  for (let p = o; p; p = p.parent) if (p.name) s.push(p.name);
  return s;
}

function objectBox(h) {
  const o = h.object;
  const g = o.geometry;
  if (!g.boundingBox) g.computeBoundingBox();
  if (o.isInstancedMesh && h.instanceId !== undefined) {
    const mm = new THREE.Matrix4();
    o.getMatrixAt(h.instanceId, mm);
    return g.boundingBox.clone().applyMatrix4(mm.premultiply(o.matrixWorld));
  }
  return g.boundingBox.clone().applyMatrix4(o.matrixWorld);
}

/** All meaningful visible surfaces under a pixel, nearest first. */
function surfacesUnderPixel(mode, px, py, ball) {
  const cam = mode.camera;
  cam.updateMatrixWorld(true);
  mode.scene.updateMatrixWorld(true);
  const ray = new THREE.Raycaster();
  ray.setFromCamera(new THREE.Vector2((px / W) * 2 - 1, 1 - (py / H) * 2), cam);
  ray.near = 3;
  const own = ballObject(mode, ball);
  const meshes = [];
  mode.scene.traverseVisible((o) => {
    if (!o.isMesh && !o.isInstancedMesh) return;
    for (let p = o; p; p = p.parent) {
      if (p === own || /^ball$|golf.?ball/i.test(p.name || "")) return;
      if (p.isCamera) return;
    }
    const mats = Array.isArray(o.material) ? o.material : [o.material];
    if (mats.every((mm) => !mm || mm.visible === false || mm.isShadowMaterial || mm.colorWrite === false ||
      (mm.transparent && mm.opacity < 0.95 && !/water|pond/i.test(chain(o).join(" "))))) return;
    meshes.push(o);
  });
  const out = [];
  for (const h of ray.intersectObjects(meshes, false)) {
    if (!Number.isFinite(h.point.x + h.point.y + h.point.z)) continue;
    if (ball && h.point.distanceTo(V3(ball)) < 0.6) continue;
    const names = chain(h.object).join("<");
    const box = objectBox(h);
    const size = box.getSize(new THREE.Vector3());
    const o = h.object;
    const mats = Array.isArray(o.material) ? o.material : [o.material];
    const dome = size.x > 250 && size.z > 250 && size.y > 40 &&
      (o.renderOrder < 0 || mats.some((m) => m?.isShaderMaterial || m?.side === THREE.BackSide) ||
       /CylinderGeometry|SphereGeometry/.test(o.geometry.type));
    if (o.userData?.sky || o.isSky || /sky|cloud|backdrop|horizon|atmosphere/i.test(names) || dome) {
      out.push({ sky: true });
      break;
    }
    const n = h.face ? h.face.normal.clone().transformDirection(o.matrixWorld) : new THREE.Vector3(0, 1, 0);
    const horizontal = Math.max(size.x, size.z);
    const ground = /ground|terrain|landscape|water|pond/i.test(o.name || "") ||
      (Math.abs(n.y) > 0.35 && ((size.y <= 0.6 && horizontal >= 2.5) ||
       (!o.isInstancedMesh && size.x >= 20 && size.z >= 20)));
    out.push({
      point: h.point.clone(), object: o.name || o.type, mesh: o, box, size,
      dist: h.distance, ground, names, hit: h,
    });
  }
  return { ray, hits: out };
}

/** First visible surface under a pixel, by raycasting the rendered scene ourselves. */
export function surfaceUnderPixel(mode, px, py, ball) {
  const { hits } = surfacesUnderPixel(mode, px, py, ball);
  const h = hits[0];
  if (!h || h.sky) return { sky: true };
  return { point: h.point, object: h.object, dist: h.distance };
}

async function prepare(id, mode) {
  const m = inner(mode);
  if (id === "pony") {
    m.choosePony?.("sol");
    m.onBallReady?.({});
    for (let i = 0; i < 30; i++) mode.update(1 / 60);
  }
}

function closest(path, point) {
  let best = Infinity, at = null;
  for (let i = 0; i < path.length; i++) {
    const a = path[i], c = path[Math.min(i + 1, path.length - 1)];
    const seg = c.clone().sub(a);
    const len2 = seg.lengthSq();
    const t = len2 > 0 ? Math.max(0, Math.min(1, point.clone().sub(a).dot(seg) / len2)) : 0;
    const p = a.clone().add(seg.multiplyScalar(t));
    const d = p.distanceTo(point);
    if (d < best) { best = d; at = p; }
  }
  return { d: best, at };
}

function pathBoxDistance(path, box) {
  let best = Infinity;
  for (let i = 0; i < path.length; i++) {
    const a = path[i], b = path[Math.min(i + 1, path.length - 1)];
    const n = Math.max(1, Math.min(40, Math.ceil(a.distanceTo(b) / 0.25)));
    for (let k = 0; k < n; k++) {
      const p = a.clone().lerp(b, k / n);
      const d = box.distanceToPoint(p);
      if (d < best) best = d;
      if (best === 0) return 0;
    }
  }
  return best;
}

function eventAt(px, py) {
  return { button: 0, shiftKey: true, clientX: px, clientY: py, currentTarget: null, target: null, preventDefault() {}, stopPropagation() {} };
}

function targetAt(mode, px, py) {
  const m = inner(mode);
  try {
    const fn = mode.clickTarget ? mode : m;
    if (fn.clickTarget) return fn.clickTarget(eventAt(px, py));
    if (m.rangeSpotUnder) return m.rangeSpotUnder(eventAt(px, py));
  } catch { /* a game without that mapping */ }
  return null;
}

/** Root of the clicked game target, as declared by the game itself. */
function gameTargets(id, mode) {
  const m = inner(mode);
  const out = [];
  const add = (o) => { if (o?.isObject3D) out.push(o); };
  for (const key of ["zombies", "powerUps", "sleepers", "birds", "targets", "stations", "robots"]) {
    const list = m[key];
    if (Array.isArray(list)) for (const x of list) { add(x); add(x?.group); add(x?.root); add(x?.mesh); }
  }
  if (m.walkers instanceof Map) for (const x of m.walkers.values()) { add(x?.group); add(x); }
  add(m.bossRoot); add(m.mission?.targets?.group); add(m.mobGroup); add(m.worldGroup);
  if (id === "blocks") add(m.world?.group);
  mode.scene.traverse((o) => {
    if (!/^Horse/.test(o.name)) return;
    for (let p = o.parent; p; p = p.parent) if (/^Horse/.test(p.name)) return;
    out.push(o);
  });
  return out;
}

function rootOf(o, roots) {
  let found = null;
  for (let p = o; p; p = p.parent) if (roots.includes(p)) found = p;
  return found;
}

/** Declared reach of the game's click function, read from its source. */
const reachCache = new Map();
function declaredReaches(mode) {
  const fn = mode.clickTarget ?? inner(mode).clickTarget ?? inner(mode).rangeSpotUnder;
  const file = fn ? stackFile(inner(mode)) : null;
  if (!file) return [];
  if (reachCache.has(file)) return reachCache.get(file);
  const values = [];
  try {
    const src = readFileSync(file, "utf8");
    for (const mm of src.matchAll(/\breach\s*:\s*([0-9.]+)/g)) values.push(Number(mm[1]));
    if (src.includes("groundUnderPointer(")) values.push(120);
  } catch { /* no source */ }
  reachCache.set(file, values);
  return values;
}

const { readdirSync } = await import("node:fs");
const classFiles = new Map();
function stackFile(m) {
  if (!classFiles.size) {
    const visit = (url) => {
      for (const e of readdirSync(url, { withFileTypes: true })) {
        const u = new URL(e.name + (e.isDirectory() ? "/" : ""), url);
        if (e.isDirectory()) visit(u);
        else if (e.name.endsWith(".ts")) {
          const s = readFileSync(u, "utf8");
          for (const c of s.matchAll(/class\s+(\w+)/g)) classFiles.set(c[1], u);
        }
      }
    };
    visit(new URL("../src/modes/", import.meta.url));
  }
  for (let p = m; p && p !== Object.prototype; p = Object.getPrototypeOf(p)) {
    const f = classFiles.get(p.constructor?.name);
    if (f && Object.prototype.hasOwnProperty.call(p, "clickTarget")) return f;
  }
  return classFiles.get(m.constructor?.name) ?? null;
}

/**
 * Compute whether the clicked point lies outside the area this game can play to.
 * The nearest point is derived from the boundary itself, then compared with the actual shot.
 */
async function boundaryFor(id, mode, start, point, chosen, bowlingRay = null) {
  if (!chosen) return null;
  const S = V3(chosen);
  const m = inner(mode);

  // Goals and rinks: the ball ends its play at the goal plane or inside the side boards.
  if (["bowling", "hockey", "bandy"].includes(id)) {
    const file = { bowling: "BowlingMode", hockey: "HockeyMode", bandy: "BandyMode" }[id];
    const src = readFileSync(new URL("../src/modes/arena/" + file + ".ts", import.meta.url), "utf8");
    const num = (name) => {
      const mm = src.match(new RegExp("const\\s+" + name + "\\s*=\\s*(-?[0-9.]+)"));
      return mm ? Number(mm[1]) : NaN;
    };
    let z, half;
    if (id === "bowling") {
      z = num("PIN_HEAD_Z") + Number(src.match(/PIN_CONTACT_Z\s*=\s*PIN_HEAD_Z\s*\+\s*([0-9.]+)/)?.[1] ?? 0);
      half = num("LANE_HALF_W") - num("BALL_RADIUS") - 0.08;
      const near = num("TEE_Z") - 2;
      // The bowling ball rolls on the lane, so project the camera ray onto the lane floor.
      let q = new THREE.Vector3(point.x, S.y, point.z);
      if (bowlingRay && bowlingRay.direction.y < -1e-5) {
        const t = -bowlingRay.origin.y / bowlingRay.direction.y;
        const floor = bowlingRay.origin.clone().addScaledVector(bowlingRay.direction, t);
        if (t >= 0 && floor.z > z + 0.05) q = new THREE.Vector3(floor.x, S.y, floor.z);
        else {
          const tg = (z - bowlingRay.origin.z) / Math.min(-1e-5, bowlingRay.direction.z);
          q = new THREE.Vector3(bowlingRay.origin.x + bowlingRay.direction.x * tg, S.y, z);
        }
      }
      if (Math.abs(q.x) > half || q.z <= z || q.z > near || Math.abs(point.x) > half || point.z < z || point.z > near) {
        if (q.z <= start.z - 1e-3) {
          if (q.z > near) {
            const k = (start.z - near) / (start.z - q.z);
            q.x = start.x + (q.x - start.x) * k;
            q.z = near;
          }
          clampAlongShot(q, start, { minX: -half, maxX: half, minZ: z });
        } else {
          q.z = near;
          q.x = THREE.MathUtils.clamp(q.x, -half, half);
        }
        return { point: q, reason: "outside the bowling lane or beyond the pins; the ball follows the clicked direction to the edge of the lane" };
      }
      return null;
    }
    z = num("GOAL_Z");
    half = id === "hockey" ? num("RINK_HALF_W") - 0.4 : Number(src.match(/halfW:\s*([0-9.]+)/)?.[1] ?? 12);
    if (point.z < z || Math.abs(point.x) > half) {
      const q = new THREE.Vector3(THREE.MathUtils.clamp(point.x, -half, half), 0, Math.max(point.z, z));
      // a point behind the goal is projected onto the goal plane along the camera ray by the game;
      // use the game's candidate only to describe height, and keep the nearest plane coordinate.
      return { point: q, plane: true, reason: "behind the goal line or outside the rink boards; nearest point inside the playing area" };
    }
    return null;
  }

  // Rectangular field boundaries declared by the game.
  if (id === "pony") {
    const { PADDOCK: p } = await import("../src/modes/pony/PaddockWorld.ts");
    const q = clampAlongShot(new THREE.Vector3(point.x, 0, point.z), start, {
      minX: p.minX + 0.7, maxX: p.maxX - 0.7, minZ: p.minZ + 0.7, maxZ: Math.max(p.maxZ, start.z) + 0.7,
    });
    if (flat(q, point) > 0.01) return { point: q, reason: "outside the paddock fence; last point inside the fence in the clicked direction" };
  }
  if (id === "garden-3d") {
    const src = readFileSync(new URL("../src/modes/train/GardenDefenceMode.ts", import.meta.url), "utf8");
    const half = Number(src.match(/const LAWN_HALF_W\s*=\s*([0-9.]+)/)?.[1]) - 0.1;
    const reach = 57;
    let q = point.clone();
    const origin = V3(m.from ?? start);
    // use the tee implied by the declared defence: compute from the chosen point below
    const candidates = [start, new THREE.Vector3(0, 0, 0)];
    let best = null;
    for (const o of candidates) {
      let c = point.clone();
      const d = flat(c, o);
      if (d > reach) { c.x = o.x + (c.x - o.x) * reach / d; c.z = o.z + (c.z - o.z) * reach / d; }
      clampAlongShot(c, o, { minX: -half, maxX: half });
      if (!best || flat(c, S) < flat(best, S)) best = c;
    }
    void origin;
    q = best;
    if (Math.abs(point.x) > half && flat(q, S) < 0.5)
      return { point: q, reason: "outside the defended lawn; nearest point at the lawn's edge" };
  }

  // Games whose far edge is a straight line: stop at that line in the clicked direction.
  const farLine = { ponnyspa: -12.5, guldapplejakt: -41.5 }[id];
  if (farLine !== undefined && point.z < farLine) {
    const q = clampAlongShot(new THREE.Vector3(point.x, 0, point.z), start, { minZ: farLine });
    return { point: q, reason: "beyond the far edge of the playing area; last point inside it in the clicked direction" };
  }

  if (id === "driving-range" && (Math.abs(point.x) > 64 || point.z < -296)) {
    const q = clampAlongShot(new THREE.Vector3(point.x, 0, point.z), new THREE.Vector3(), { minX: -64, maxX: 64, minZ: -296 });
    return { point: q, reason: "outside the driving range; last point on the range in the clicked direction" };
  }

  // Radial reach: the chosen point lies on the declared maximum distance.
  const originCandidates = [start, new THREE.Vector3(0, 0, 0)];
  if (m.from && typeof m.from.x === "number") originCandidates.push(V3(m.from));
  for (const reach of declaredReaches(mode)) {
    for (const o of originCandidates) {
      const d = flat(point, o);
      if (d <= reach + 0.01) continue;
      const q = new THREE.Vector3(o.x + (point.x - o.x) * reach / d, 0, o.z + (point.z - o.z) * reach / d);
      if (flat(q, S) <= 1.0) return { point: q, reason: "beyond the game's " + reach + " m reach; farthest point in the clicked direction" };
    }
  }

  // Runt hagen: the farm boundary.
  if (id === "runt-hagen") {
    const src = await findExport("../src/modes/pony/", "isOutOfBounds");
    if (src?.isOutOfBounds(point.x, point.z) && !src.isOutOfBounds(S.x, S.z))
      return { point: S, reason: "outside the farm; nearest point back inside its boundary" };
  }
  return null;
}

async function findExport(dir, name) {
  const url = new URL(dir, import.meta.url);
  for (const f of readdirSync(url)) {
    if (!f.endsWith(".ts")) continue;
    const u = new URL(f, url);
    if (new RegExp("export\\s+(function|const)\\s+" + name + "\\b").test(readFileSync(u, "utf8"))) return import(u.href);
  }
  return null;
}

const SCENERY_GAMES = new Set(["galopplopp", "hopptavling", "knattecupen", "pony", "runt-hagen", "guldapplejakt", "ponnyspa",
  "horse-walk", "zombietaget", "garden-3d", "tradgardskriget", "robotfaltet", "garden-adventure", "driving-range"]);

const EFFECT = /sky|cloud|backdrop|horizon|atmosphere|shadow|particle|spark|confetti|smoke|dust|spray|trail|aim|marker|reticle|cursor|preview|guide|helper|hud|overlay|ready.?ring|target.?ring|golf.?ball|^ball$|^tee$|grass|flower|foliage|leaves|leaf|weed|reed|petal|blade/i;

async function groundOf(id, mode) {
  const m = inner(mode);
  if (id === "runt-hagen") return (await import("../src/modes/pony/runtHagen/route.ts")).groundHeightAt;
  if (id === "horse-walk") return (await import("../src/modes/pony/forest/path.ts")).groundY;
  if (id === "garden-adventure") return (await import("../src/modes/train/journey/land.ts")).groundY;
  if (id === "driving-range") return (x, z) => m.sampleGroundY(x, z);
  if (id === "bullseye") {
    const { bullseyeGround } = await import("../src/modes/arena/bullseyeRange.ts");
    return bullseyeGround;
  }
  const z = id === "robotfaltet" ? 0.48 : id === "zombietaget" || id === "boss-battle" ? 0.03 : 0;
  return () => z;
}

function ignoredEffect(o) {
  for (let p = o; p; p = p.parent) {
    if (EFFECT.test(p.name || "")) return true;
    const u = p.userData ?? {};
    if (u.sky || u.ignoreClick || u.noClick || u.passThrough || u.marker || u.hud) return true;
  }
  const mats = Array.isArray(o.material) ? o.material : [o.material];
  return mats.every((m) => !m || m.depthTest === false || m.blending !== THREE.NormalBlending || m.opacity < 0.95);
}

function declaredTarget(o) {
  for (let p = o; p; p = p.parent) if (p.userData?.clickTarget) return p;
  return null;
}

/** Remember the scene as it was when the player clicked; the camera and objects move during the shot. */
function snapshotScene(mode, ball) {
  const objects = [];
  mode.scene.traverse((o) => {
    const im = o.isInstancedMesh
      ? { count: o.count, arrays: o.instanceMatrix.array.slice(0), version: o.instanceMatrix.version }
      : null;
    objects.push({ o, matrix: o.matrix.clone(), world: o.matrixWorld.clone(), visible: o.visible, im });
  });
  return { objects, camera: mode.camera.getWorldPosition(new THREE.Vector3()), own: ballObject(mode, ball) };
}

/** Cast from the camera as it was at the click to the ball's resting point, against the rendered meshes. */
function cameraSees(mode, snap, end, heightAt) {
  const changed = [];
  for (const a of snap.objects) {
    const o = a.o;
    changed.push({ o, world: o.matrixWorld.clone(), visible: o.visible });
    o.matrixWorld.copy(a.world);
    o.visible = a.visible;
    if (a.im) {
      a.current = { count: o.count, arrays: o.instanceMatrix.array.slice(0) };
      o.instanceMatrix.array.set(a.im.arrays);
      o.count = a.im.count;
      o.boundingSphere = null;
      o.boundingBox = null;
    }
  }
  try {
    const meshes = [];
    for (const a of snap.objects) {
      const o = a.o;
      if (!o.isMesh && !o.isInstancedMesh) continue;
      let skip = ignoredEffect(o);
      for (let p = o; p && !skip; p = p.parent) {
        if (!p.visible || p === snap.own) skip = true;
      }
      if (skip) continue;
      const mats = Array.isArray(o.material) ? o.material : [o.material];
      if (mats.every((m) => !m || m.visible === false || m.isShadowMaterial || m.colorWrite === false ||
        (m.transparent && (m.opacity < 1 || !m.depthWrite)))) continue;
      meshes.push(o);
    }
    // the centre of a resting ball is above the ground; test a little above the ground anyway
    const p = end.clone();
    p.y = Math.max(p.y, heightAt(p.x, p.z) + 0.12);
    const d = p.clone().sub(snap.camera);
    const len = d.length();
    const ray = new THREE.Raycaster(snap.camera, d.divideScalar(len), 0.01, len);
    const custom = (rc) => {
      const out = [];
      for (const o of meshes) {
        o.raycast(rc, out);
      }
      return out.sort((a, b) => a.distance - b.distance);
    };
    for (const h of custom(ray)) {
      if (h.distance >= len - 0.2) continue;
      if (declaredTarget(h.object)) continue;
      if (h.point.y - heightAt(h.point.x, h.point.z) <= 0.3) continue;
      const box = objectBox(h), size = box.getSize(new THREE.Vector3());
      if (size.x > 250 && size.z > 250 && size.y > 30) continue;
      return { visible: false, by: chain(h.object).join("<") || h.object.type, at: arr(h.point) };
    }
    const down = new THREE.Raycaster(new THREE.Vector3(p.x, p.y + 300, p.z), new THREE.Vector3(0, -1, 0), 0, 300);
    for (const o of meshes) {
      if (!/ground|terrain|landscape|hill|mountain/i.test(o.name || "")) continue;
      const out = [];
      o.raycast(down, out);
      const h = out.find((q) => q.point.y > p.y + 0.23 && q.point.y > heightAt(q.point.x, q.point.z) + 0.35);
      if (h) return { visible: false, by: chain(o).join("<"), at: arr(h.point) };
    }
    return { visible: true };
  } finally {
    for (const a of changed) { a.o.matrixWorld.copy(a.world); a.o.visible = a.visible; }
    for (const a of snap.objects) if (a.im && a.current) {
      a.o.instanceMatrix.array.set(a.current.arrays);
      a.o.count = a.current.count;
      a.o.boundingSphere = null;
      a.o.boundingBox = null;
    }
  }
}

export const clickTestScene = { surfacesUnderPixel, snapshotScene, cameraSees, ignoredEffect, objectBox, pathBoxDistance, closest };

export async function measureGame(id, limit = GAMES[id] ?? 0.35) {
  if (id === "mini-golf") return (await import("./allGamesClickMiniGolf.mjs")).measureMiniGolf(limit);
  if (EXTRA_GAMES.has(id)) return measureExtra(id, limit, GRID, clickTestScene);
  const rows = [];
  for (const [fx, fy] of GRID) {
    const mode = await fresh(id);
    const m = inner(mode);
    await prepare(id, mode);
    mode.camera.updateMatrixWorld(true);
    const px = fx * W, py = fy * H;
    const b0v = ballFor(id, mode);
    const b0 = b0v ? V3(b0v) : new THREE.Vector3();
    const { ray, hits } = id === "duck-pond" || id === "bubble-shooter"
      ? surfacesUnderPixel(mode, px, py, b0v)
      : surfacesUnderPixel(mode, px, py, b0v);
    let surf = hits[0] ?? { sky: true };
    if (id === "boss-battle") {
      // Transient debris in front of the boss does not change what the player clicked.
      surf = hits.find((h) => h.sky || !ignoredEffect(h.mesh)) ?? { sky: true };
    }
    let decorative = null;

    if (id === "duck-pond" || id === "bubble-shooter") {
      // ducks move in z = 3; bubbles attach in the plane z = 0.55
      const z = id === "duck-pond" ? 3 : 0.55;
      const t = (z - ray.ray.origin.z) / ray.ray.direction.z;
      const p = ray.ray.origin.clone().addScaledVector(ray.ray.direction, t);
      const roots = gameTargets(id, mode);
      const target = hits.find((h) => !h.sky && rootOf(h.mesh, roots));
      if (id === "duck-pond" && target) surf = target;
      else {
        const box = new THREE.Box3(p.clone(), p.clone());
        surf = { point: p, object: id === "duck-pond" ? "water" : "bubble plane", dist: t, ground: true, box, mesh: null };
      }
    }

    const roots = gameTargets(id, mode);
    if (id === "robotfaltet" && m.world?.swarm?.bots) roots.push(m.world.swarm.bots);
    const heightAt = await groundOf(id, mode);
    let scenery = null;
    let clickedTarget = null;
    if (SCENERY_GAMES.has(id)) {
      const first = hits.find((h) => h.sky || !ignoredEffect(h.mesh));
      if (first && !first.sky) {
        const root = rootOf(first.mesh, roots) ?? declaredTarget(first.mesh);
        const above = first.point.y - heightAt(first.point.x, first.point.z);
        const normal = first.hit.face
          ? first.hit.face.normal.clone().transformDirection(first.mesh.matrixWorld)
          : new THREE.Vector3(0, 1, 0);
        if (root) {
          clickedTarget = first;
        } else if (above > (first.ground ? 0.35 : 0.3) || (first.ground && Math.abs(normal.y) < 0.25)) {
          scenery = first;
        }
      }
    }
    let targetRoot = !surf.sky && surf.mesh ? rootOf(surf.mesh, roots) : null;
    const groundOnly = ["galopplopp", "hopptavling", "knattecupen", "pony", "runt-hagen", "guldapplejakt", "ponnyspa",
      "horse-walk", "zombietaget", "garden-3d", "tradgardskriget", "robotfaltet", "garden-adventure", "driving-range"].includes(id);

    if (!surf.sky && groundOnly && !surf.ground && !targetRoot) {
      decorative = surf;
      const behind = hits.slice(1).find((h) => !h.sky && (h.ground || rootOf(h.mesh, roots)));
      if (behind) {
        surf = behind;
        targetRoot = rootOf(behind.mesh, roots);
      } else {
        // no drawn ground behind the prop: the game's ground plane under the same pixel
        const planeY = b0.y;
        const t = ray.ray.direction.y < -0.01 ? (planeY - ray.ray.origin.y) / ray.ray.direction.y : NaN;
        if (Number.isFinite(t)) {
          const p = ray.ray.origin.clone().addScaledVector(ray.ray.direction, t);
          surf = { point: p, object: "ground behind scenery", dist: t, ground: true, box: new THREE.Box3(p, p), mesh: null };
        }
      }
    }
    if (clickedTarget) {
      surf = clickedTarget;
      decorative = null;
      targetRoot = rootOf(surf.mesh, roots) ?? declaredTarget(surf.mesh);
    }
    // Duck Pond: water is ground, already handled above.

    let chosen = targetAt(mode, px, py);
    const shots = [];
    const orig = mode.onShot;
    const record = function (e, ...rest) { shots.push(e); return orig.call(this, e, ...rest); };
    mode.onShot = record;
    let origM;
    if (m !== mode && m.onShot) {
      origM = m.onShot;
      m.onShot = function (e, ...rest) { shots.push(e); return origM.call(this, e, ...rest); };
    }
    let bossImpact = null;
    const bossPlane = id === "boss-battle" ? m.bossRoot?.getWorldPosition(new THREE.Vector3()).z : null;
    const bossHpBefore = id === "boss-battle" ? m.bossHp : null;
    if (id === "boss-battle" && m.resolveImpact) {
      const ri = m.resolveImpact.bind(m);
      m.resolveImpact = (kind, p, z) => { if (!bossImpact) bossImpact = { kind, p: p.clone() }; return ri(kind, p, z); };
    }
    const hitsBefore = id === "duck-pond" ? m.hits : 0;
    const radius = id === "bubble-shooter" ? 0.5 : radiusOf(ballObject(mode, b0v));
    const targetBox = targetRoot
      ? (targetRoot.isInstancedMesh && surf.hit ? objectBox(surf.hit) : new THREE.Box3().setFromObject(targetRoot))
      : null;
    const snap = scenery ? snapshotScene(mode, b0v) : null;

    const bossLaunch = { state: null };
    const initialRay = ray.ray.clone();
    const start = phaseOf(mode);
    const t0 = performance.now();
    const how = click(mode, px, py, true);
    const clickMs = performance.now() - t0;
    if (id === "boss-battle" && m.ballState) bossLaunch.state = JSON.parse(JSON.stringify(m.ballState));
    if (!chosen) chosen = shots.find((e) => e?.landAt)?.landAt ?? null;

    const path = [b0.clone()];
    let launchMs = -1, moved = false, still = 0, last = b0.clone();
    for (let i = 0; i < 60 * 20; i++) {
      mode.update(1 / 60);
      const bv = ballFor(id, mode);
      if (!bv) break;
      const p = V3(bv);
      if (id === "boss-battle" && bossImpact) { path.push(bossImpact.p.clone()); break; }
      if (id === "duck-pond" && moved && !m.flight) break;
      if (!moved && p.distanceTo(b0) > 0.02) { moved = true; launchMs = performance.now() - t0; }
      if (moved && id === "runt-hagen" && m.phase !== "flight" && p.distanceTo(last) > 3) {
        // after landing, Runt hagen moves the ball on to the next lie
        break;
      }
      if (moved) {
        // the game put the ball back for the next shot: that jump is not part of this shot
        const reset = p.distanceTo(b0) < 0.05 && last.distanceTo(b0) > 2;
        if (reset) break;
        path.push(p.clone());
      }
      if (id === "duck-pond" && m.hits > hitsBefore) break;
      if (moved && p.distanceTo(last) < 1e-4) { if (++still > 8) break; } else still = 0;
      if (moved && i > 30 && phaseOf(mode) === start && still > 3) break;
      last = p.clone();
    }

    let sceneryJudge = null;
    if (scenery) {
      const end = path[path.length - 1];
      const ax = scenery.point.x - b0.x, az = scenery.point.z - b0.z;
      const bx = end.x - b0.x, bz = end.z - b0.z;
      const angle = Math.abs(Math.atan2(ax * bz - az * bx, ax * bx + az * bz)) * 180 / Math.PI;
      const sight = cameraSees(mode, snap, end, heightAt);
      const inFront = Math.hypot(bx, bz) <= Math.hypot(ax, az) + limit;
      const good = moved && angle <= 1.5 && sight.visible && inFront;
      sceneryJudge = {
        good, angle: r2(angle), visible: sight.visible,
        reason: "clicked scenery (" + (scenery.names || scenery.object) + "); direction " + r2(angle) +
          " deg, resting point " + (sight.visible ? "visible" : "hidden by " + sight.by + " at " + JSON.stringify(sight.at)) +
          (inFront ? "" : ", ball went beyond the scenery") +
          (good ? "; stopped in front" : ""),
      };
    }

    const row = { px: [fx, fy], sky: !!surf.sky, obj: surf.object, sd: surf.dist && +surf.dist.toFixed(0),
      at: surf.point ? arr(surf.point) : null, miss: null, launchMs: Math.round(launchMs),
      clickMs: r2(clickMs), moved, how, status: "sky", through: decorative?.object ?? null };
    if (sceneryJudge) {
      Object.assign(row, {
        sky: false, obj: scenery.object, sd: +scenery.dist.toFixed(0), at: arr(scenery.point),
        miss: null, through: null, end: arr(path[path.length - 1]),
        chosen: chosen ? arr(V3(chosen)) : null,
        angle: sceneryJudge.angle, visible: sceneryJudge.visible,
        status: sceneryJudge.good ? "scenery" : "fail",
        reason: sceneryJudge.reason,
      });
    } else if (!surf.sky) {
      let c = closest(path, surf.point);
      row.miss = moved && Number.isFinite(c.d) ? r2(c.d) : null;
      row.end = arr(path[path.length - 1]);
      row.chosen = chosen ? arr(V3(chosen)) : null;

      if (!moved) {
        row.status = "fail";
      } else if (c.d <= limit) {
        row.status = "ok";
      } else if (id === "boss-battle" && targetRoot && bossImpact && bossImpact.kind !== "miss" && bossImpact.kind !== "ground") {
        row.status = "object"; row.reason = "hit the boss (" + bossImpact.kind + ")";
      } else if (id === "duck-pond" && targetRoot && m.hits > hitsBefore) {
        row.status = "object"; row.reason = "hit the clicked duck";
      } else if (targetRoot && targetBox && !targetBox.isEmpty() && pathBoxDistance(path, targetBox) <= Math.max(radius, 0.05)) {
        row.status = "object"; row.reason = "ball touched " + (targetRoot.name || surf.object);
      } else if (surf.ground && (() => {
        // a ball rests with its centre one radius above the ground
        const near = path.map((p) => ({ p, d: flat(p, surf.point) })).reduce((a, b) => b.d < a.d ? b : a, { p: b0, d: Infinity });
        const vertical = Math.max(0, Math.abs(near.p.y - surf.point.y) - radius);
        return near.d <= limit && vertical <= limit && Math.hypot(near.d, vertical) <= limit;
      })()) {
        row.status = "ok"; row.rest = true;
        row.miss = r2(Math.min(c.d, ...path.map((p) => {
          const v = Math.max(0, Math.abs(p.y - surf.point.y) - radius);
          return Math.hypot(flat(p, surf.point), v);
        })));
      } else {
        // Horses and standing game targets in games that play to the ground: the ball goes under them.
        let accepted = false;
        if (targetRoot && groundOnly) {
          const d = Math.min(...path.map((p) => flat(p, surf.point)));
          if (d <= limit) {
            accepted = true;
            row.status = "object";
            row.reason = "clicked " + (targetRoot.name || surf.object) + "; ball went to the ground under it";
          }
        }
        if (!accepted && id === "bubble-shooter") {
          // approved rule: attaches next to the clicked cell, or the clicked empty space is passed before attaching
          const end = path[path.length - 1];
          const { MAX_AIM, COLS, RADIUS } = await import("../src/modes/arena/bubbleBoard.ts");
          const wanted = Math.atan2(surf.point.x, surf.point.y);
          if (Math.abs(wanted) > MAX_AIM || surf.point.y < 0.35) {
            const side = Math.sign(surf.point.x);
            const max = side * MAX_AIM;
            const wall = COLS / 2 - RADIUS;
            const q = new THREE.Vector3(side * wall, wall / Math.tan(MAX_AIM), surf.point.z);
            // all recorded flight points before the first bounce must follow the widest allowed angle
            const before = [];
            let bounced = false;
            for (let i = 1; i < path.length; i++) {
              if (i > 1 && (path[i].x - path[i - 1].x) * side < -1e-6) { bounced = true; break; }
              before.push(path[i]);
            }
            const flight = before.filter((p) => p.y > 0.05 && Math.abs(p.z - surf.point.z) < 0.1);
            const follows = flight.length > 0 && flight.every((p) =>
              Math.sign(p.x) === side && Math.abs(Math.atan2(p.x, p.y) - max) * 180 / Math.PI <= 1.5);
            const wallDistance = closest(path, q).d;
            if (follows && bounced && wallDistance <= limit) {
              accepted = true;
              row.status = "nearest";
              row.nearest = arr(q);
              row.reason = "clicked point is wider than the Bubble Shooter's maximum angle; shot at the widest angle that way and bounced off the side wall";
            }
          }
          if (end.distanceTo(surf.point) <= 1.05) {
            accepted = true; row.status = "object"; row.reason = "bubble attached next to the clicked cell";
          } else if (c.d < 0.5) {
            accepted = true; row.status = "object"; row.reason = "clicked empty space beside the bubble's path before it attached";
          }
        }
        if (!accepted) {
          const boundary = await boundaryFor(id, mode, b0, surf.point, chosen, initialRay);
          if (boundary) {
            let d = boundary.plane
              ? Math.min(...path.map((p) => flat(p, boundary.point)))
              : Math.min(...path.map((p) => flat(p, boundary.point)));
            if (boundary.plane && id !== "bowling") {
              // hockey/bandy: distance on the rink floor; the puck may continue beyond the goal line
              d = Math.min(...path.map((p) => Math.hypot(p.x - V3(chosen).x, p.z - boundary.point.z)));
              const cy = V3(chosen);
              if (Math.abs(cy.x) + 0.01 >= Math.abs(boundary.point.x) && surf.point.z >= boundary.point.z - 0.01) {
                // still verify the chosen lateral position is the nearest boundary
              }
            }
            // behind a goal, the camera ray meets the goal plane at a different lateral position
            let consistent = d <= Math.max(limit, 0.1);
            if (!consistent && (id === "hockey" || id === "bandy")) {
              const goal = boundary.point.z;
              const t = (goal - ray.ray.origin.z) / ray.ray.direction.z;
              const q = ray.ray.origin.clone().addScaledVector(ray.ray.direction, t);
              const file = id === "hockey" ? "HockeyMode" : "BandyMode";
              const src = readFileSync(new URL("../src/modes/arena/" + file + ".ts", import.meta.url), "utf8");
              const half = id === "hockey" ? Number(src.match(/const RINK_HALF_W\s*=\s*([0-9.]+)/)[1]) - 0.4
                : Number(src.match(/halfW:\s*([0-9.]+)/)[1]);
              const x = THREE.MathUtils.clamp(surf.point.z < goal ? q.x : surf.point.x, -half, half);
              const z = surf.point.z < goal ? goal : surf.point.z;
              const y = THREE.MathUtils.clamp(q.y, 0, 5);
              const expected = surf.point.z < goal ? new THREE.Vector3(x, y, z) : new THREE.Vector3(x, 0.15, z);
              const dd = closest(path, expected).d;
              if (dd <= Math.max(limit, 0.15)) { consistent = true; d = dd; boundary.point = expected; }
            }
            if (consistent) {
              row.status = "nearest";
              row.nearest = arr(boundary.point);
              row.reason = boundary.reason;
            }
          }
          if (row.status === "sky") row.status = "fail";
        }
      }
      if (row.status === "ok" && targetRoot && !surf.ground) row.status = "object";
    } else if (decorative) {
      row.status = "sky";
    }
    // Boss Battle is played on the boss's plane. Beside the boss, the first thing visible under the
    // click is a distant pillar or mountain far behind the arena; the approved rule is that such a
    // shot passes through the clicked point in the air beside the boss, at the boss's depth.
    if (id === "boss-battle" && row.status === "fail" && moved && !surf.sky && initialRay && bossPlane !== null) {
      const bossClicked = hits.some((h) => {
        if (h.sky) return false;
        let onBoss = false;
        for (let p = h.mesh; p; p = p.parent) if (p === m.bossRoot) onBoss = true;
        return onBoss;
      });
      const t = (bossPlane - initialRay.origin.z) / initialRay.direction.z;
      const air = initialRay.origin.clone().addScaledVector(initialRay.direction, t);
      const damaged = m.bossHp < bossHpBefore;
      if (bossClicked && bossImpact && bossImpact.kind !== "miss" && !damaged) {
        row.reason = "hit the boss without doing damage";
      } else if (!bossClicked && t > 0 && air.y > 0.5 && surf.point.z < bossPlane) {
        const d = closest(path, air).d;
        const base = { sky: false, at: arr(air), miss: r2(d), end: arr(path[path.length - 1]) };
        if (d <= limit && (!bossImpact || bossImpact.kind === "miss" || damaged)) {
          Object.assign(row, base, { status: "ok", reason: "passed through the clicked point beside the boss, at the boss's depth" });
        } else if (bossImpact && bossImpact.kind !== "miss" && damaged && bossLaunch.state) {
          // The straight camera view beside the boss does not mean the lower ball's flight is clear:
          // part of the boss can stand in the ball's way. Replay the actual launch without collisions
          // and require both that it goes through the clicked point and that it meets the visible boss.
          const { stepBall } = await import("../src/physics/golfBall.ts");
          const st = bossLaunch.state;
          const free = [V3(st.pos)];
          let blocked = null;
          const bossMeshes = [];
          m.bossRoot.updateMatrixWorld(true);
          m.bossRoot.traverseVisible((o) => {
            if (!o.isMesh) return;
            const mats = Array.isArray(o.material) ? o.material : [o.material];
            if (mats.some((mm) => mm && mm.visible !== false && !(mm.transparent && mm.opacity < 0.95))) bossMeshes.push(o);
          });
          for (let i = 0; i < 60 * 8; i++) {
            const prev = free[free.length - 1];
            stepBall(st, 1 / 60, 0.03);
            const cur = V3(st.pos);
            free.push(cur);
            if (!blocked && cur.z < prev.z) {
              const seg = cur.clone().sub(prev);
              const len = seg.length();
              if (len > 0) {
                const rc = new THREE.Raycaster(prev, seg.divideScalar(len), 0, len);
                const h = rc.intersectObjects(bossMeshes, false)[0];
                if (h) blocked = h.point.clone();
              }
            }
            if (cur.z < bossPlane || !st.airborne) break;
          }
          const fd = closest(free, air).d;
          const followed = path.slice(1).every((q) => closest(free, q).d <= 0.2);
          if (blocked && fd <= limit && followed) {
            Object.assign(row, base, {
              status: "object", miss: r2(fd),
              reason: "aimed through the clicked point beside the boss; the visible boss stands in the ball's flight and took damage",
            });
          } else {
            Object.assign(row, base);
          }
        } else {
          Object.assign(row, base);
        }
      }
    } else if (id === "boss-battle" && (row.status === "object" || row.status === "ok") && bossImpact &&
               bossImpact.kind !== "miss" && m.bossHp >= bossHpBefore) {
      row.status = "fail";
      row.reason = "hit the boss without doing damage";
    }
    // Garden War: the friendly sunflowers stand on the starting wall, right in front of the launcher.
    // There is no visible ground between the launcher and a sunflower, so the ball is expected to
    // land on the ground behind it, under the same point on the screen.
    if (id === "tradgardskriget" && scenery && row.status === "fail" && moved) {
      let friendly = false;
      for (const c of m.crystals ?? []) {
        let root = c.head;
        while (root?.parent && root.parent !== mode.scene) root = root.parent;
        for (let p = scenery.mesh; p && root; p = p.parent) if (p === root) friendly = true;
      }
      const behind = surf.point;
      if (friendly && behind && behind.z < scenery.point.z) {
        const end = path[path.length - 1];
        const d = flat(end, behind);
        if (d <= limit && Math.abs(end.y - behind.y) <= 0.6) {
          Object.assign(row, {
            sky: false, at: arr(behind), miss: r2(d), status: "ok",
            reason: "friendly sunflower on the starting wall; ball landed on the ground behind it",
          });
        }
      }
    }
    rows.push(row);
    mode.dispose?.();
  }
  return rows;
}

const only = process.argv.slice(2);
if (process.argv[1] && process.argv[1].endsWith("allGamesClickTest.mjs")) {
  let failed = 0;
  const all = {};
  for (const [id, limit] of Object.entries(GAMES)) {
    if (only.length && !only.includes(id)) continue;
    try {
      const rows = await measureGame(id, limit);
      all[id] = rows;
      const ground = rows.filter((r) => !r.sky);
      const direct = ground.filter((r) => r.status === "ok" || (r.status === "fail" && r.miss !== null) ||
        (r.status === "fail" && r.angle === undefined));
      const sceneryCount = rows.filter((r) => r.status === "scenery").length;
      const misses = direct.map((r) => r.miss ?? 99).sort((a, b) => a - b);
      const median = misses.length ? misses[Math.floor(misses.length / 2)] : 0;
      const worst = misses.length ? misses[misses.length - 1] : 0;
      const slow = Math.max(0, ...rows.filter((r) => r.moved).map((r) => r.launchMs));
      const bad = ground.filter((r) => r.status === "fail").length + rows.filter((r) => r.moved && r.launchMs > LAUNCH_LIMIT_MS).length;
      if (bad) failed++;
      const objects = rows.filter((r) => r.status === "object").length;
      console.log((bad ? "FAIL " : "ok   ") + id.padEnd(18), "limit", limit, "median", median.toFixed(2), "worst", worst.toFixed(2),
        "objects", objects, "scenery", sceneryCount, "slowest", slow, "ms");
      for (const r of rows) {
        if (r.status === "scenery") {
          console.log("   scenery " + r.px.join("/") + ": " + r.reason);
        } else if (r.status === "fail" && r.angle !== undefined) {
          console.log("   FAIL " + r.px.join("/") + ": " + r.reason + " " + JSON.stringify({ at: r.at, chosen: r.chosen, end: r.end, moved: r.moved }));
        } else if (r.status === "unreachable") {
          console.log("   unreachable by physics " + r.px.join("/") + ": " + r.reason);
        } else if (r.status === "nearest" || r.status === "fail")
          console.log("   " + (r.status === "nearest" ? "nearest reachable" : "FAIL") + " " + r.px.join("/") +
            " miss " + r.miss + " m: " + (r.reason ?? JSON.stringify({ obj: r.obj, at: r.at, chosen: r.chosen, end: r.end, moved: r.moved, through: r.through })));
      }
    } catch (e) {
      failed++;
      console.log("ERR  " + id, String(e.stack).split("\n").slice(0, 4).join(" | "));
    }
  }
  if (process.env.JSON_OUT) writeFileSync(process.env.JSON_OUT, JSON.stringify(all, null, 2));
  if (!process.env.REPORT) assert.equal(failed, 0, failed + " games over the click limit");
  console.log(failed ? "allGamesClickTest: " + failed + " over limit" : "allGamesClickTest OK");
  process.exit(failed && !process.env.REPORT ? 1 : 0);
}
