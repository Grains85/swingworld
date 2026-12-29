import * as THREE from "three";
import { applyBallOffsetToCamera } from "../../core/ballOffset";
import { spotUnderClick } from "./clickAim";
import { cachedAnimals, firstClickSurface, pickSolids, visibleRest } from "./clickSurface";

/** What in the picture lies under the mouse (for shift + click, which plays the ball there). */

export type ClickSpot = { x: number; y: number; z: number };

const caster = new THREE.Raycaster();
const ndc = new THREE.Vector2();

export function pointerRay(event: PointerEvent, camera: THREE.Camera): THREE.Raycaster {
  const el = event.currentTarget as Element | null;
  const rect = el?.getBoundingClientRect?.() ?? { left: 0, top: 0, width: window.innerWidth, height: window.innerHeight };
  ndc.set(((event.clientX - rect.left) / Math.max(1, rect.width)) * 2 - 1, 1 - ((event.clientY - rect.top) / Math.max(1, rect.height)) * 2);
  camera.updateMatrixWorld();
  applyBallOffsetToCamera(camera as THREE.PerspectiveCamera);
  caster.setFromCamera(ndc, camera);
  return caster;
}

/** The nearest thing the ray meets that is really drawn (three.js also meets what is hidden). */
export function firstSeen(ray: THREE.Raycaster, objects: THREE.Object3D[]): THREE.Intersection | undefined {
  return ray.intersectObjects(objects, true).find((hit) => {
    for (let o: THREE.Object3D | null = hit.object; o; o = o.parent) if (!o.visible) return false;
    return true;
  });
}

/**
 * The spot on the ground under the mouse. Something of `solids` standing in front of the ground means
 * the ground it stands on; the sky means straight that way, as far as `reach` from the ball.
 */
export function groundUnderPointer(
  event: PointerEvent,
  camera: THREE.Camera,
  ball: { x: number; z: number },
  opts: { ground?: number | ((x: number, z: number) => number); reach?: number; solids?: THREE.Object3D[]; scene?: THREE.Object3D } = {},
): ClickSpot {
  // One shared aiming function decides the spot (clickAim.spotUnderClick).
  const { ground = 0, reach = 120 } = opts;
  // horses and ponies standing in the picture can be clicked too: the spot is the ground they stand on
  
  const solids = opts.scene ? [...pickSolids(opts.solids ?? []), ...cachedAnimals(opts.scene, ball)] : opts.solids;
  const heightAt = typeof ground === "number" ? () => ground : ground;
  const spot = spotUnderClick(event, camera, { ground, reach, surfaces: solids, ball });
  if (opts.scene) {
    const ray = pointerRay(event, camera);
    const origin = ray.ray.origin.clone(), direction = ray.ray.direction.clone();
    const first = firstClickSurface(ray, opts.scene, ball, heightAt);
    if (first) {
      const seen = first.hit;
      const planeDist = origin.distanceTo(new THREE.Vector3(spot.x, spot.y, spot.z));
      if (spot.onObject && planeDist <= seen.distance + 0.05) {
        return { x: spot.x, y: heightAt(spot.x, spot.z), z: spot.z };
      }
      const seenFlat = Math.hypot(seen.point.x - ball.x, seen.point.z - ball.z);
      if (first.kind === "scenery") {
        // Scenic hill, wall, tree or prop: go back along the shot's direction to the last
        // playable ground point in front of it that the camera can see.
        if (seenFlat > 1e-6) {
          const ux = (seen.point.x - ball.x) / seenFlat, uz = (seen.point.z - ball.z) / seenFlat;
          const start = Math.min(seenFlat, reach);
          const step = 0.25;
          const at = (d: number): THREE.Vector3 => {
            const x = ball.x + ux * d, z = ball.z + uz * d;
            return new THREE.Vector3(x, heightAt(x, z), z);
          };
          const ok = (d: number): boolean => {
            const p = at(d);
            p.y += 0.12;
            return visibleRest(camera, opts.scene!, ball, p, heightAt);
          };
          // Walk back in small steps at first, then in coarser steps through a long scenic hill.
          let hi = start;
          let found = -1;
          let d = start - Math.min(step, start);
          for (let i = 0; d > 0; i++) {
            if (ok(d)) { found = d; break; }
            hi = d;
            d -= i < 16 ? step : 1;
          }
          if (found >= 0) {
            let lo = found;
            if (hi - lo > step + 1e-6) {
              for (let x = hi - step; x > lo + 1e-6; x -= step) {
                if (ok(x)) { lo = x; break; }
                hi = x;
              }
            }
            for (let i = 0; i < 3; i++) {
              const mid = (lo + hi) / 2;
              if (ok(mid)) lo = mid; else hi = mid;
            }
            const p = at(lo);
            return markScenery({ x: p.x, y: p.y, z: p.z }, camera, opts.scene!, ball, heightAt);
          }
        }
      } else if (first.kind === "target") {
        // A game target with collision: play to the ground beneath it, where the ball strikes it.
        let x = seen.point.x, z = seen.point.z;
        const inst = seen.object as THREE.InstancedMesh;
        if (inst.isInstancedMesh && seen.instanceId !== undefined) {
          const mm = new THREE.Matrix4();
          inst.getMatrixAt(seen.instanceId, mm);
          mm.premultiply(inst.matrixWorld);
          const center = new THREE.Vector3().setFromMatrixPosition(mm);
          x = center.x; z = center.z;
        }
        const d = Math.hypot(x - ball.x, z - ball.z);
        if (d > reach) {
          x = ball.x + (x - ball.x) * reach / d;
          z = ball.z + (z - ball.z) * reach / d;
        }
        return { x, y: heightAt(x, z), z };
      } else {
        const spotFlat = Math.hypot(spot.x - ball.x, spot.z - ball.z);
        const clamped = spotFlat >= reach - 0.01;
        const nearer = seen.distance < planeDist - 0.05 || (clamped && seenFlat < spotFlat);
        const plane = heightAt(spot.x, spot.z);
        const lower = !spot.onObject && direction.y < -0.01 && seen.distance > planeDist + 0.05 &&
          seen.point.y < plane - 0.05 && plane - seen.point.y < 2;
        if (nearer || lower) {
          if (seenFlat <= reach) {
            const y = lower && !nearer ? spot.y + heightAt(seen.point.x, seen.point.z) - plane : heightAt(seen.point.x, seen.point.z);
            return { x: seen.point.x, y, z: seen.point.z };
          }
          const k = reach / seenFlat;
          const x = ball.x + (seen.point.x - ball.x) * k, z = ball.z + (seen.point.z - ball.z) * k;
          return { x, y: heightAt(x, z), z };
        }
      }
    }
  }
  // something standing in front of the ground means the ground it stands on
  if (spot.onObject) return { x: spot.x, y: heightAt(spot.x, spot.z), z: spot.z };
  return { x: spot.x, y: spot.y, z: spot.z };
}

type SceneryContext = {
  camera: THREE.Camera;
  scene: THREE.Object3D;
  ball: { x: number; z: number };
  heightAt: (x: number, z: number) => number;
};
const sceneryContexts = new WeakMap<object, SceneryContext>();

function markScenery(spot: ClickSpot, camera: THREE.Camera, scene: THREE.Object3D,
  ball: { x: number; z: number }, heightAt: (x: number, z: number) => number): ClickSpot {
  sceneryContexts.set(spot, { camera, scene, ball: { x: ball.x, z: ball.z }, heightAt });
  return spot;
}

/** Keep a clicked spot inside a playing area by stopping where the shot's direction leaves that area. */
export function clampAlongShot<T extends { x: number; y?: number; z: number }>(
  spot: T,
  from: { x: number; z: number },
  bounds: { minX?: number; maxX?: number; minZ?: number; maxZ?: number },
): T {
  let t = 1;
  const check = (a: number, b: number, min: number, max: number): void => {
    if (b < min && b < a) t = Math.min(t, (min - a) / (b - a));
    else if (b > max && b > a) t = Math.min(t, (max - a) / (b - a));
  };
  check(from.x, spot.x, bounds.minX ?? -Infinity, bounds.maxX ?? Infinity);
  check(from.z, spot.z, bounds.minZ ?? -Infinity, bounds.maxZ ?? Infinity);
  if (t < 1) {
    t = Math.max(0, t);
    spot.x = from.x + (spot.x - from.x) * t;
    spot.z = from.z + (spot.z - from.z) * t;
  }
  const context = sceneryContexts.get(spot);
  if (t < 1 && context) {
    // The boundary brought the spot nearer; make sure the camera can see this nearer point too.
    const b = context.ball;
    const d0 = Math.hypot(spot.x - b.x, spot.z - b.z);
    if (d0 > 1e-6) {
      const ux = (spot.x - b.x) / d0, uz = (spot.z - b.z) / d0;
      const ok = (d: number): boolean => {
        const x = b.x + ux * d, z = b.z + uz * d;
        return visibleRest(context.camera, context.scene, b,
          new THREE.Vector3(x, context.heightAt(x, z) + 0.12, z), context.heightAt);
      };
      if (!ok(d0)) {
        let hi = d0;
        for (let d = d0 - 0.25; d > 0; d -= (d0 - d < 4 ? 0.25 : 1)) {
          if (ok(d)) {
            let lo = d;
            for (let x = hi - 0.25; x > lo + 1e-6; x -= 0.25) {
              if (ok(x)) { lo = x; break; }
              hi = x;
            }
            spot.x = b.x + ux * lo;
            spot.z = b.z + uz * lo;
            if (typeof spot.y === "number") spot.y = context.heightAt(spot.x, spot.z);
            break;
          }
          hi = d;
        }
      }
    }
  }
  // if the starting point itself lies outside, still keep the result inside
  spot.x = Math.min(bounds.maxX ?? Infinity, Math.max(bounds.minX ?? -Infinity, spot.x));
  spot.z = Math.min(bounds.maxZ ?? Infinity, Math.max(bounds.minZ ?? -Infinity, spot.z));
  return spot;
}

/** Roots of the horses / ponies in a scene (their model nodes are named Horse...). */
export function standingAnimals(scene: THREE.Object3D): THREE.Object3D[] {
  const out: THREE.Object3D[] = [];
  scene.traverse((o) => {
    if (!/^Horse/.test(o.name)) return;
    for (let p = o.parent; p; p = p.parent) if (/^Horse/.test(p.name)) return;
    out.push(o);
  });
  return out;
}

/** In front of a goal: the spot on the ground, or, from the goal line on, the point of the goal's plane. */
export function goalOrGroundUnderPointer(
  event: PointerEvent,
  camera: THREE.Camera,
  goalZ: number,
  limits: { halfW: number; maxY: number; restY: number },
): ClickSpot {
  const { origin, direction } = pointerRay(event, camera).ray;
  const clampX = (x: number): number => Math.min(limits.halfW, Math.max(-limits.halfW, x));
  if (direction.y < -1e-5) {
    const t = -origin.y / direction.y;
    const z = origin.z + direction.z * t;
    if (z > goalZ + 0.05) return { x: clampX(origin.x + direction.x * t), y: limits.restY, z };
  }
  const t = (goalZ - origin.z) / Math.min(-1e-5, direction.z);
  return {
    x: clampX(origin.x + direction.x * t),
    y: Math.min(limits.maxY, Math.max(limits.restY, origin.y + direction.y * t)),
    z: goalZ,
  };
}
