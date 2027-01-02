import * as THREE from "three";
import { clamp } from "../../core/events";
import type { HorseActor } from "./HorseActor";

/** Reserve grounded strides on both sides. The highest point stays over the fence. */
export function fenceRide(horse: HorseActor, start: THREE.Vector3, end: THREE.Vector3,
  t: number, height: number, power: number, line: number) {
  const half = .22 + .105 * clamp(power,0,1);
  const u = clamp((t - .5 + half) / (2*half),0,1);
  const arc = 4*u*(1-u);
  const y = arc*height;
  horse.position.lerpVectors(start,end,t);
  // Come onto the line before taking off, with a small lateral error carried through landing.
  const approach = THREE.MathUtils.smoothstep(t,0,.37);
  horse.position.x = THREE.MathUtils.lerp(start.x,end.x + line,approach);
  horse.root.position.y = y;
  // Pitch about the horse’s local right axis even on a diagonal approach.
  const heading = Math.PI - (1-approach)*Math.atan2(end.x+line-start.x, (start.z-end.z)*.37);
  horse.root.rotation.set(-.35*Math.sin(2*Math.PI*u), heading, 0, "YXZ");
  horse.poseJump(u);
  return y;
}
