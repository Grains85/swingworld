import * as THREE from "three";
import { applyBallOffsetToCamera } from "../../core/ballOffset";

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
  opts: { ground?: number | ((x: number, z: number) => number); reach?: number; solids?: THREE.Object3D[] } = {},
): ClickSpot {
  const { ground = 0, reach = 120, solids } = opts;
  const heightAt = typeof ground === "number" ? () => ground : ground;
  const { origin, direction } = pointerRay(event, camera).ray;
  const p = new THREE.Vector3();
  let far = 600;
  let found = false;
  if (typeof ground === "number") {
    const t = direction.y < -1e-5 ? (ground - origin.y) / direction.y : -1;
    if (t > 0) {
      far = t;
      found = true;
    }
  } else {
    let last = 0;
    for (let t = 0.5; t < 600 && !found; t += 0.5) {
      p.copy(direction).multiplyScalar(t).add(origin);
      if (p.y > heightAt(p.x, p.z)) {
        last = t;
        continue;
      }
      let hi = t;
      for (let i = 0; i < 10; i++) {
        const mid = (last + hi) / 2;
        p.copy(direction).multiplyScalar(mid).add(origin);
        if (p.y > heightAt(p.x, p.z)) last = mid;
        else hi = mid;
      }
      far = hi;
      found = true;
    }
  }
  if (solids) {
    const hit = firstSeen(caster, solids);
    if (hit && (!found || hit.distance < far)) far = hit.distance;
  }
  p.copy(direction).multiplyScalar(far).add(origin);
  let dx = p.x - ball.x;
  let dz = p.z - ball.z;
  const dist = Math.hypot(dx, dz);
  if (dist > reach) {
    dx *= reach / dist;
    dz *= reach / dist;
  }
  const x = ball.x + dx;
  const z = ball.z + dz;
  return { x, y: heightAt(x, z), z };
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
