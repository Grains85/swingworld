import * as THREE from "three";
import { pointerRay, type ClickSpot } from "./clickPoint";

/**
 * Central click-to-shot aiming (Shift + click).
 *
 * 1. spotUnderClick: the screen click -> the world point under it, from the mode's live camera and
 *    canvas size. A point on an object keeps that object's height; the ground gives the ground point;
 *    sky or a point beyond reach goes in the clicked direction as far as the shot can reach.
 * 2. solveClickLaunch: finds the launch whose flight (run by the mode's own flight step, supplied as
 *    `simulate`) first meets the clicked point, by a coarse search over speed and loft plus refinement.
 *
 * Launch-monitor shots never carry `landAt`, so they never reach this code.
 */

export type ClickLaunch = { vx: number; vy: number; vz: number };

export type ClickTrace = {
  /** Where the ball first hits something (ground, object, target). */
  impact: ClickSpot | null;
  /** Closest the ball came to the target during the flight (used for points in the air). */
  closest?: ClickSpot;
  closestDist?: number;
};

export type SpotOptions = {
  /** Objects that can be clicked (targets, blocks, terrain meshes). */
  surfaces?: THREE.Object3D[];
  /** Ground height (ball-centre height is not added). Default 0. */
  ground?: number | ((x: number, z: number) => number);
  /** Ball position on the ground, for the direction of sky / far clicks. */
  ball: { x: number; z: number };
  /** Farthest horizontal distance a click may name. Default 300. */
  reach?: number;
  /** Ignore hits closer than this to the camera (e.g. the ball itself). */
  ignore?: (hit: THREE.Intersection) => boolean;
};

const tmp = new THREE.Vector3();

function groundHit(origin: THREE.Vector3, dir: THREE.Vector3, heightAt: (x: number, z: number) => number): THREE.Vector3 | null {
  let last = 0;
  for (let t = 0.25; t < 1500; t += 0.25) {
    tmp.copy(dir).multiplyScalar(t).add(origin);
    if (tmp.y > heightAt(tmp.x, tmp.z)) {
      last = t;
      continue;
    }
    let lo = last;
    let hi = t;
    for (let i = 0; i < 14; i++) {
      const mid = (lo + hi) / 2;
      tmp.copy(dir).multiplyScalar(mid).add(origin);
      if (tmp.y > heightAt(tmp.x, tmp.z)) lo = mid;
      else hi = mid;
    }
    return dir.clone().multiplyScalar(hi).add(origin);
  }
  return null;
}

/** World point under a Shift + click. */
export function spotUnderClick(event: PointerEvent, camera: THREE.Camera, opts: SpotOptions): ClickSpot & { onObject: boolean; sky: boolean } {
  const { ground = 0, reach = 300, surfaces, ball } = opts;
  const heightAt = typeof ground === "number" ? () => ground : ground;
  const ray = pointerRay(event, camera);
  const { origin, direction } = ray.ray;
  const g = groundHit(origin, direction, heightAt);
  let best: THREE.Vector3 | null = g;
  let onObject = false;
  if (surfaces && surfaces.length) {
    const hits = ray.intersectObjects(surfaces, true);
    for (const hit of hits) {
      let visible = true;
      for (let o: THREE.Object3D | null = hit.object; o; o = o.parent) if (!o.visible) visible = false;
      if (!visible || opts.ignore?.(hit)) continue;
      if (!best || hit.distance < origin.distanceTo(best) - 1e-3) {
        best = hit.point.clone();
        onObject = true;
      }
      break;
    }
  }
  let sky = false;
  if (!best) {
    // sky: go straight that way (horizontally) as far as the shot reaches
    sky = true;
    const flat = new THREE.Vector3(direction.x, 0, direction.z);
    if (flat.lengthSq() < 1e-8) flat.set(ball.x - origin.x, 0, ball.z - origin.z);
    flat.normalize();
    const x = ball.x + flat.x * reach;
    const z = ball.z + flat.z * reach;
    return { x, y: heightAt(x, z), z, onObject: false, sky };
  }
  let dx = best.x - ball.x;
  let dz = best.z - ball.z;
  const dist = Math.hypot(dx, dz);
  if (dist > reach) {
    dx *= reach / dist;
    dz *= reach / dist;
    const x = ball.x + dx;
    const z = ball.z + dz;
    return { x, y: onObject ? best.y : heightAt(x, z), z, onObject, sky };
  }
  return { x: best.x, y: best.y, z: best.z, onObject, sky };
}

export type SolveOptions = {
  /** Hit the point in the air (closest approach) instead of landing on it. */
  through?: boolean;
  minSpeed?: number;
  maxSpeed?: number;
  minLoft?: number;
  maxLoft?: number;
  /** Acceptable miss in metres. Default 0.15. */
  tolerance?: number;
};

export type SolveResult = { launch: ClickLaunch; miss: number; heading: number; speed: number; loft: number };

/**
 * Coarse search + refinement over speed, loft and (a little) heading. `simulate` must run the mode's
 * own flight step from `from` with the given launch velocity and report the first impact.
 */
export function solveClickLaunch(
  from: ClickSpot,
  target: ClickSpot,
  simulate: (launch: ClickLaunch, target: ClickSpot, bestMiss: number) => ClickTrace,
  opts: SolveOptions = {},
): SolveResult {
  const { through = false, minSpeed = 2, maxSpeed = 90, minLoft = 0.02, maxLoft = 1.25, tolerance = 0.15 } = opts;
  const baseHeading = Math.atan2(target.x - from.x, -(target.z - from.z));
  const make = (speed: number, loft: number, heading: number): ClickLaunch => ({
    vx: Math.sin(heading) * speed * Math.cos(loft),
    vy: speed * Math.sin(loft),
    vz: -Math.cos(heading) * speed * Math.cos(loft),
  });
  const evaluate = (speed: number, loft: number, heading: number) => {
    const launch = make(speed, loft, heading);
    const tr = simulate(launch, target, best?.miss ?? Infinity);
    let miss: number;
    if (through) {
      miss = tr.closestDist ?? (tr.closest ? Math.hypot(tr.closest.x - target.x, tr.closest.y - target.y, tr.closest.z - target.z) : Infinity);
    } else {
      const p = tr.impact ?? tr.closest;
      miss = p ? Math.hypot(p.x - target.x, p.z - target.z) + 0.5 * Math.abs(p.y - target.y) : Infinity;
    }
    return { launch, miss, heading, speed, loft };
  };
  let best: SolveResult | null = null;
  const consider = (r: SolveResult) => {
    if (!best || r.miss < best.miss - 1e-9) best = r;
  };
  const NS = 22;
  const NL = 16;
  for (let i = 0; i < NS; i++) {
    const speed = minSpeed + ((maxSpeed - minSpeed) * i) / (NS - 1);
    for (let j = 0; j < NL; j++) {
      const loft = minLoft + ((maxLoft - minLoft) * j) / (NL - 1);
      consider(evaluate(speed, loft, baseHeading));
    }
  }
  let ds = (maxSpeed - minSpeed) / (NS - 1);
  let dl = (maxLoft - minLoft) / (NL - 1);
  let dh = 0.06;
  for (let round = 0; round < 9 && best!.miss > tolerance; round++) {
    const b: SolveResult = best!;
    for (const fs of [-1, -0.5, 0, 0.5, 1])
      for (const fl of [-1, -0.5, 0, 0.5, 1])
        for (const fh of [-1, 0, 1]) {
          if (fs === 0 && fl === 0 && fh === 0) continue;
          const speed = Math.max(0.3, b.speed + fs * ds);
          const loft = Math.min(1.45, Math.max(-0.3, b.loft + fl * dl));
          consider(evaluate(speed, loft, b.heading + fh * dh));
        }
    ds *= 0.5;
    dl *= 0.5;
    dh *= 0.5;
  }
  return best!;
}
