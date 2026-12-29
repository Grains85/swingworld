import * as THREE from "three";
import { applyBallOffsetToCamera } from "../../core/ballOffset";
import { spotUnderClick } from "./clickAim";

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
  
  const solids = opts.scene ? [...(opts.solids ?? []), ...standingAnimals(opts.scene)] : opts.solids;
  const heightAt = typeof ground === "number" ? () => ground : ground;
  const spot = spotUnderClick(event, camera, { ground, reach, surfaces: solids, ball });
  // something standing in front of the ground means the ground it stands on
  if (spot.onObject) return { x: spot.x, y: heightAt(spot.x, spot.z), z: spot.z };
  return { x: spot.x, y: spot.y, z: spot.z };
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
