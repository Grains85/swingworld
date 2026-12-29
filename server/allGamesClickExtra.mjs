// Click measurements for games whose shots are not a generic ball landing on the ground.
import * as THREE from "three";
import { fresh, click, ballOf, inner, W, H } from "./clickAimTest.mjs";

const V = (p) => new THREE.Vector3(p.x, p.y ?? 0, p.z);
const r2 = (v) => +v.toFixed(2);
const arr = (v) => v.toArray().map(r2);
function rayAt(camera, px, py) {
  camera.updateMatrixWorld(true);
  const r = new THREE.Raycaster();
  r.setFromCamera(new THREE.Vector2((px / W) * 2 - 1, 1 - (py / H) * 2), camera);
  return r;
}

export async function measureExtra(id, limit, grid, T) {
  const rows = [];
  for (const [fx, fy] of grid) {
    const mode = await fresh(id);
    const m = inner(mode);
    mode.scene.updateMatrixWorld(true);
    const px = fx * W, py = fy * H;
    const ray = rayAt(mode.camera, px, py);
    const row = { px: [fx, fy], sky: false, at: null, miss: null, launchMs: -1, clickMs: 0, moved: false, how: null, status: "fail", through: null };
    if (id === "train") {
      // The train game is a painted picture. The ball strikes 0.5 m in front of the picture so it is
      // not hidden inside it; compare its final position with the clicked camera ray at that depth.
      const plateZ = m.plate.getWorldPosition(new THREE.Vector3()).z;
      const start = ballOf(mode) ? V(ballOf(mode)) : new THREE.Vector3();
      const t0 = performance.now();
      row.how = click(mode, px, py, true);
      row.clickMs = r2(performance.now() - t0);
      let end = start.clone();
      for (let i = 0; i < 60 * 10; i++) {
        const before = V(ballOf(mode));
        const phase = m.phase;
        mode.update(1 / 60);
        end = V(ballOf(mode));
        if (!row.moved && end.distanceTo(start) > 0.02) { row.moved = true; row.launchMs = Math.round(performance.now() - t0); }
        if (phase === "shot" && m.phase !== "shot") break;
        if (phase !== "shot" && i > 2) { end = before; break; }
      }
      if (row.moved) {
        const full = ray.ray.origin.clone().addScaledVector(ray.ray.direction, (plateZ - ray.ray.origin.z) / ray.ray.direction.z);
        const at = ray.ray.origin.clone().addScaledVector(ray.ray.direction, (end.z - ray.ray.origin.z) / ray.ray.direction.z);
        const depth = end.z - plateZ;
        const d = end.distanceTo(at);
        row.at = arr(full);
        row.end = arr(end);
        row.miss = r2(d);
        if (d <= limit && depth >= -0.01 && depth <= 0.6) {
          row.status = "ok";
          row.reason = "on the clicked camera ray, " + r2(depth) + " m in front of the picture";
        }
      }
    } else if (id === "crystal-front") {
      const { getCrystalFrontMapHeight: H } = await import("../src/modes/scifi/crystalFront/mapLayout.ts");
      const start = new THREE.Vector3(m.playerX, H(m.playerX, m.playerZ) + 2.2, m.playerZ);
      const { hits } = T.surfacesUnderPixel(mode, px, py, null);
      let first = hits.find((h) => h.sky || !T.ignoredEffect(h.mesh)) ?? { sky: true };
      // The player's own rover is drawn in front of the battlefield. Clicking it aims at the terrain behind it.
      const ownRover = (o) => {
        for (let p = o; p && p !== mode.scene; p = p.parent) {
          if (p.parent?.parent === mode.scene && Math.hypot(p.position.x - m.playerX, p.position.z - m.playerZ) < 0.5) return true;
        }
        return false;
      };
      if (!first.sky && ownRover(first.mesh)) {
        first = hits.find((h) => !h.sky && !ownRover(h.mesh) && !T.ignoredEffect(h.mesh)) ?? first;
      }
      const flat = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
      const snap = T.snapshotScene(mode, null);
      let impact = null;
      const ri = m.resolveImpact.bind(m);
      m.resolveImpact = (p) => { impact = p.clone(); return ri(p); };
      const t0 = performance.now();
      row.how = click(mode, px, py, true);
      row.clickMs = r2(performance.now() - t0);
      for (let i = 0; i < 60 * 10 && m.totalShots > 0; i++) {
        mode.update(1 / 60);
        const p = V(m.ballState.pos);
        if (!row.moved && p.distanceTo(start) > 0.02) { row.moved = true; row.launchMs = Math.round(performance.now() - t0); }
        if (impact || m.phase !== "flying") break;
      }
      if (first.sky && !impact && m.totalShots === 0) row.sky = true, row.status = "sky";
      else if (!first.sky) {
        const at = first.point;
        row.at = arr(at);
        row.obj = first.object;
        if (impact) {
          row.moved = true;
          row.end = arr(impact);
          const scenery = at.y - H(at.x, at.z) > 0.35;
          const ground = scenery ? new THREE.Vector3(at.x, H(at.x, at.z), at.z) : at;
          const d = flat(impact, at);
          row.miss = r2(d);
          const angle = Math.abs(Math.atan2(
            (at.x - start.x) * (impact.z - start.z) - (at.z - start.z) * (impact.x - start.x),
            (at.x - start.x) * (impact.x - start.x) + (at.z - start.z) * (impact.z - start.z))) * 180 / Math.PI;
          if (!scenery && d <= limit && Math.abs(impact.y - at.y) <= limit) {
            row.status = "ok";
          } else if (scenery && angle <= 1.5 && flat(start, impact) <= flat(start, at) + limit) {
            const sight = T.cameraSees(mode, snap, new THREE.Vector3(impact.x, impact.y + 0.3, impact.z), H);
            Object.assign(row, { angle: r2(angle), visible: sight.visible });
            if (sight.visible) {
              row.status = "scenery";
              row.miss = null;
              row.reason = "clicked scenery; direction " + r2(angle) + " deg, resting point visible; stopped in front";
            } else {
              row.reason = "clicked scenery; resting point hidden by " + sight.by;
            }
          }
          // Artillery cannot fire closer than 18 m. A nearer click goes to the minimum range in the same direction.
          if (row.status === "fail" && angle <= 1.5) {
            const g = flat(start, ground);
            if (g < 18 && Math.abs(flat(start, impact) - 18) <= limit) {
              row.status = "nearest";
              row.reason = "closer than the artillery's minimum range of 18 m; fired at 18 m in the clicked direction";
            }
          }
        }
      }
    } else if (id === "desert-marksman") {
      // Desert Marksman fires an instant shot; the outcome returned by the game holds its impact point.
      const { hits } = T.surfacesUnderPixel(mode, px, py, null);
      const first = hits.find((h) => h.sky || !T.ignoredEffect(h.mesh)) ?? { sky: true };
      let outcome = null;
      const fire = m.fireAtNdc.bind(m);
      m.fireAtNdc = (...args) => { outcome = fire(...args); return outcome; };
      const t0 = performance.now();
      row.how = click(mode, px, py, true);
      row.clickMs = r2(performance.now() - t0);
      if (first.sky) {
        row.sky = true;
        row.status = "sky";
      } else {
        row.at = arr(first.point);
        row.obj = first.object;
        if (outcome?.impactPoint) {
          const end = V(outcome.impactPoint);
          row.moved = true;
          row.launchMs = Math.round(row.clickMs);
          row.end = arr(end);
          row.miss = r2(end.distanceTo(first.point));
          if (end.distanceTo(first.point) <= limit) {
            row.status = outcome.hit ? "object" : "ok";
            if (outcome.hit) row.reason = "hit the clicked target";
          }
        }
      }
    } else {
      throw new Error("no measurement for " + id);
    }
    rows.push(row);
    mode.dispose?.();
  }
  return rows;
}
