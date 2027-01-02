import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";

// Bake the outfit into the shared mesh. White takes the instance tint,
// while the boots and faces stay dark across all five teams.
function block(w:number, h:number, d:number, x:number, y:number, z:number, shade=1) {
  const part = new THREE.BoxGeometry(w,h,d).translate(x,y,z);
  part.setAttribute("color", new THREE.BufferAttribute(
    new Float32Array(part.attributes.position.count * 3).fill(shade), 3));
  return part;
}

export function crowdBody() {
  const parts = [block(.82,.85,.56,0,.26,0)];
  for (const side of [-1,1]) {
    parts.push(block(.26,.65,.38,side*.54,.28,.1,.76),
      block(.32,.44,.49,side*.23,-.33,0,.2));
  }
  return mergeGeometries(parts);
}

export function crowdHead() {
  const parts = [block(1.02,.92,.89,0,0,0)];
  for (const side of [-1,1]) {
    parts.push(block(.19,.28,.06,side*.235,.05,.46,.008));
  }
  parts.push(block(.23,.075,.05,0,-.17,.46,.02));
  return mergeGeometries(parts);
}
