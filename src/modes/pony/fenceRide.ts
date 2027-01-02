import * as THREE from "three";
import { clamp } from "../../core/events";
import type { HorseActor } from "./HorseActor";

/** Cubic lateral path over a forward run. Both slopes are dx per metre
 * towards -Z. Face the actual tangent, including the first and last stride. */
export function steerStride(horse: HorseActor, startX: number, endX: number,
  run: number, u: number, entrySlope: number, exitSlope: number) {
  const dx = endX - startX;
  const entry = entrySlope * run;
  const exit = exitSlope * run;
  const v = 1-u;
  horse.position.x = startX + dx*u*u*(3-2*u) + u*v*(entry*v-exit*u);
  const tangent = 6*dx*u*v + entry*v*(1-3*u) + exit*u*(3*u-2);
  horse.root.rotation.y = Math.PI - Math.atan2(tangent,run);
}

/** Reserve grounded strides on both sides. The highest point stays over the fence. */
export function fenceRide(horse: HorseActor, start: THREE.Vector3, end: THREE.Vector3,
  t: number, height: number, power: number, line: number) {
  const half = .22 + .105 * clamp(power,0,1);
  const u = clamp((t - .5 + half) / (2*half),0,1);
  const arc = 4*u*(1-u);
  const y = arc*height;
  horse.position.set(start.x,y,THREE.MathUtils.lerp(start.z,end.z,t));
  // Come onto the line before taking off, with a small lateral error carried through landing.
  const distance = start.z-end.z;
  const approach = Math.min(1,t/.37);
  // Both arenas place the landing 5.2 metres beyond the centre of the fence.
  horse.root.rotation.set(-.35*Math.sin(2*Math.PI*u), 0, 0, "YXZ");
  steerStride(horse,start.x,end.x+line,distance*.37,approach,(end.x-start.x)/(distance-5.2),0);
  horse.poseJump(u);
  return y;
}
