import type { GolfHoleSpec } from "./courseTypes";

// The two middle shelves give the player a choice between a generous
// landing to the left and a narrower elevated landing to the right.
export const SKY_HOLES: GolfHoleSpec[] = [{
  holeNumber: 1, par: 4, nameSv: "Vindporten", nameEn: "Wind Gate",
  tipSv: "Välj den breda ön till vänster eller den höga ön till höger för ett kortare inspel.",
  tipEn: "Choose the wide island on the left or the high island on the right for a shorter approach.",
  distanceM: 308, teePos: [0,0], greenPos: [0,-300],
  waypoints: [[0,0],[-10,-75],[-24,-150],[-10,-230],[0,-300]],
  teeElevation: 91, greenElevation: 52, hillAmplitude: 0, waterLevel: 0,
  greenRadius: 13, fairwayWidth: 42, features: [], skyIslands: true,
  waterHazards: [], bunkers: [
    { x: -13, z: -161, rx: 5, rz: 8, rot: .45 },
    { x: 74, z: -212, rx: 7, rz: 3, rot: .45 },
    { x: 14, z: -282, rx: 6, rz: 4, rot: -.35 },
    { x: -19, z: -304, rx: 4, rz: 7 },
  ],
}];

export const CASTLE_SHELF = [-61,-361,19,22,78] as const;
export const islands = [
  [0,6,24,17,91], [-55,-54,15,17,62], [-30,-143,32,46,53], [68,-195,24,33,66],
  [0,-297,39,42,52], [-84,-85,16,19,73], [99,-102,19,24,69],
  [-91,-237,25,32,63], [111,-249,20,24,80], CASTLE_SHELF,
] as const;

// Plateau edges lose altitude sharply. Both the ball and the HQ mesh read
// the same surface. Gaps are hazards regardless of the fairway centreline.
export function skyHeight(x: number, z: number) {
  let y = -8;
  for (const [cx,cz,rx,rz,h] of islands) {
    const u = (x-cx)/rx, v = (z-cz)/rz;
    if (Math.abs(u)>1.2 || Math.abs(v)>1.2) continue;
    const r = Math.hypot(u,v) + .038*Math.sin(x*.31)*Math.cos(z*.27) + .04*Math.sin(z*.12+x*.17);
    if (r >= .96) continue;
    const edge = Math.max(0, (r-.78)/.18);
    const roll = Math.min(1, Math.max(0, (r-.35)*2)) * (1.1*Math.sin(x*.15)+.85*Math.cos(z*.16));
    y = Math.max(y, h + roll - 2*edge*edge);
  }
  return y;
}

export function shelfSupports(x: number, z: number) {
  // Reserve the distant landmark foundation in the shared tree plan.
  const [cx,cz,rx,rz] = CASTLE_SHELF;
  if (Math.hypot((x-cx)/rx,(z-cz)/rz) < 1.1) return false;
  // Keep the flag clear on approaches from both sides of the gap.
  if (z < -254 && z > -337 && Math.abs(x) < 23) return false;
  // Keep the high route visible from the back tee.
  if (z < -40 && z > -208 && Math.abs(x + z * (68/195)) < 16) return false;
  return skyHeight(x,z) >= 48 && skyHeight(x-3,z)>=48 && skyHeight(x+3,z)>=48
    && skyHeight(x,z-3)>=48 && skyHeight(x,z+3)>=48;
}

// Match the route callouts projected by AHqHud, in CSS pixels.
export const SKY_TEE_CAMERA = { back: 17, up: 12.4 } as const;
export const SKY_ROUTES = [[-24,53,-150],[68,66,-195]] as const;
export function onRouteLabel(dx: number, dy: number, height: number) {
  const scale = height / 1080;
  return Math.abs(dx) <= 82*scale && dy >= -142*scale && dy <= -38*scale;
}
