// Autumn Lake, summer design study. Coordinates in metres, q along negative Z.
// The same heights feed the launch monitor's collision field and Unreal.
export const ridgeTraps = [
  { x: -9, z: -199, rx: 14.6, rz: 6.7, rot: -0.15, depth: 0.64 },
  { x: 78, z: -232, rx: 12.4, rz: 9.1, rot: 0.47, depth: 0.78 },
];

function ramp(t: number) {
  t = Math.max(0, Math.min(1, t));
  return t * t * (3 - 2 * t);
}

export function sculptRidge(x: number, q: number, y: number, water: number) {
  if (q <= 103 || q >= 396 || x <= -95 || x >= 145) return y;
  const hill = (cx: number, cq: number, w: number, d: number) =>
    Math.exp(-(((x - cx) / w) ** 2 + ((q - cq) / d) ** 2));
  const edge = ramp((q - 103) / 7) * ramp((396 - q) / 38)
    * ramp((x + 95) / 26) * ramp((145 - x) / 24);
  const height = y - water;
  const shore = Math.exp(-((height / 1.65) ** 2));
  const shelves = 0.38 * Math.sin(0.39*x + 0.17*q) + 0.14*Math.sin(1.13*x - 0.73*q)
    + 0.74*hill(54,174,10,7) - 0.55*hill(38,177,6,9) + 0.66*hill(15,124,5,8);
  const land = 1.95*hill(52,190,10,7) - 0.84*hill(33,196,16,9)
    + 2.36*hill(9,204,13,9) - 1.6*hill(55,211,18,16) + 1.3*hill(25,216,13,8)
    + 2.8*hill(78,225,14,13) + 1.9*hill(37,232,18,10)
    - 2.05*hill(25,252,18,20) + 2.45*hill(59,266,16,17)
    - 4.8*hill(37,310,40,47) + 2.9*hill(-23,246,19,25)
    + 2.2*hill(100,196,16,14) + 1.32*hill(-30,192,12,22)
    + .92*hill(23,188,12,6) - .81*hill(42,205,10,7)
    + 1.16*hill(47,217,11,7) - .66*hill(30,226,11,6)
    + .84*hill(18,245,14,9) - 1.45*hill(24,266,38,33);
  // Stagger the crests behind the second trap. The draw below the lip
  // opens towards the landing zone, away from the back bank of the pond.
  const spur = 3.65*hill(93,243,17,20) + 2.45*hill(66,248,14,12)
    - 1.53*hill(74,215,15,12) + 2.02*hill(98,197,17,12)
    + 1.81*hill(47,238,17,11) - 1.46*hill(35,222,14,10)
    + 1.72*hill(13,239,16,19);
  return y + edge*(shore*shelves + ramp(height/2.1)*land + ramp((height-1.6)/2)*spur);
}

// Smoothly cut a grassy finger into the back edge of the sand. The
// height field and the playing surface both evaluate this contour.
export function ridgeSandDistance(u: number, v: number) {
  const lip = Math.hypot(u, v + 0.13 * Math.sin(3.2 * u)) - 1;
  const finger = 1 - Math.hypot((u - 0.08 + 0.14 * v) / 0.32, (v + 1.04) / 0.78);
  const overlap = Math.max(0, 0.32 - Math.abs(lip - finger));
  return 1 + Math.max(lip, finger) + overlap * overlap / 1.28;
}

// A tee-side hornbeam and a birch at the inlet. Shared with the obstacle grid.
export const ridgeCanopy = [
  ...[[-12,224,16], [-15,233,12], [-23,237,17], [-20,245,13], [-25,249,10]].map(([x,q,height]) => ({
    x, z: -q, height, crownRadius: height * 1061.76215 / (2 * 1559.30513), conifer: false,
  })),
  { x: 43, z: -100, height: 19, crownRadius: 19 * 1061.76215 / (2 * 1559.30513), conifer: false },
  { x: 4, z: -124, height: 14, crownRadius: 14 * 377.64619 / (2 * 1491.95505), conifer: false },
];
