import * as THREE from "three";

import { L } from "../../../i18n/index";

export type StageId = 1 | 2 | 3 | 4 | 5;

export interface StageMeta {
  readonly id: StageId;
  readonly name: string;
  readonly shortName: string;
  readonly introHint: string;
}

export interface RouteCheckpoint {
  readonly index: number;
  readonly stage: StageId;
  readonly name: string;
  readonly x: number;
  readonly z: number;
  readonly captureRadius: number;
  readonly isGate?: boolean;
  readonly isBridge?: boolean;
  readonly isFinish?: boolean;
}

export const STAGES: Record<StageId, StageMeta> = {
  1: {
    id: 1,
    get name() { return L("Stallet", "The Stable"); },
    get shortName() { return L("Stallet", "Stable"); },
    get introHint() { return L("Etapp 1/5: Stallet · Slå genom Rykt & Sadel-porten för att sadla ponnyn!", "Stage 1/5: Stable · Hit through the Tack & Saddle gate to saddle up!"); },
  },
  2: {
    id: 2,
    get name() { return L("Rodeon", "The Rodeo"); },
    get shortName() { return L("Rodeon", "Rodeo"); },
    get introHint() { return L("Etapp 2/5: Rodeon · Rid ett helt varv runt tunnorna i paddocken!", "Stage 2/5: Rodeo · Ride a full lap around the barrels in the paddock!"); },
  },
  3: {
    id: 3,
    get name() { return L("Sommarhagen & Träbron", "Summer Meadow & Wooden Bridge"); },
    get shortName() { return L("Sommarhagen", "Meadow"); },
    get introHint() { return L("Etapp 3/5: Sommarhagen · Ut genom grinden och över träbron!", "Stage 3/5: Meadow · Out through the gate and over the wooden bridge!"); },
  },
  4: {
    id: 4,
    get name() { return L("Äppelodlingen & Skogsgläntan", "Apple Orchard & Forest Glade"); },
    get shortName() { return L("Äppelodlingen", "Orchard"); },
    get introHint() { return L("Etapp 4/5: Äppelodlingen · Slå nära träden för guldäpplen till ponnyn!", "Stage 4/5: Orchard · Hit near the trees for golden apples!"); },
  },
  5: {
    id: 5,
    get name() { return L("Galoppsträckan hem", "Home Gallop Stretch"); },
    get shortName() { return L("Hemåt", "Homeward"); },
    get introHint() { return L("Etapp 5/5: Galoppsträckan · Full fart längs staketet mot Målportalen!", "Stage 5/5: Home Stretch · Full speed along the fence to the Finish Arch!"); },
  },
};

export const START_POS = { x: 0, y: 0.095, z: 22 } as const;

export const CHECKPOINTS: readonly RouteCheckpoint[] = [
  {
    index: 0,
    stage: 1,
    name: "Rykt & Sadel-porten",
    x: 0,
    z: 2,
    captureRadius: 8.5,
    isGate: true,
  },
  {
    index: 1,
    stage: 2,
    name: "Rodeon · Första tunnan",
    x: 0,
    z: -24,
    captureRadius: 8.5,
  },
  {
    index: 2,
    stage: 2,
    name: "Rodeon · Norra kurvan",
    x: -14,
    z: -44,
    captureRadius: 8.5,
  },
  {
    index: 3,
    stage: 2,
    name: "Rodeon · Utgångsgrinden",
    x: -32,
    z: -32,
    captureRadius: 8.5,
    isGate: true,
  },
  {
    index: 4,
    stage: 3,
    name: "Sommarhagen",
    x: -54,
    z: -56,
    captureRadius: 9.5,
  },
  {
    index: 5,
    stage: 3,
    name: "Träbron över bäcken",
    x: -36,
    z: -78,
    captureRadius: 9.5,
    isBridge: true,
  },
  {
    index: 6,
    stage: 4,
    name: "Äppelodlingen",
    x: 14,
    z: -92,
    captureRadius: 10.5,
  },
  {
    index: 7,
    stage: 4,
    name: "Skogsgläntan",
    x: 52,
    z: -62,
    captureRadius: 10.5,
  },
  {
    index: 8,
    stage: 5,
    name: "Galoppsträckan hem",
    x: 48,
    z: -14,
    captureRadius: 10.5,
  },
  {
    index: 9,
    stage: 5,
    name: "Målportalen vid Stallet",
    x: 16,
    z: 16,
    captureRadius: 9.5,
    isFinish: true,
  },
];

export const ROUTE_POINTS: readonly { x: number; z: number }[] = [
  { x: START_POS.x, z: START_POS.z },
  ...CHECKPOINTS.map((c) => ({ x: c.x, z: c.z })),
];

export const FARM_BOUNDS = {
  minX: -92,
  maxX: 92,
  minZ: -116,
  maxZ: 54,
} as const;

export const BRIDGE_CENTER = { x: -36, z: -78 } as const;
export const BRIDGE_HALF_WIDTH = 4.2;
export const BRIDGE_HALF_LENGTH = 6.5;

export const POND_CENTER = { x: -4, z: -69 } as const;
export const POND_RADIUS = 10.5;

/** Z centerline of the western stream feeding the farm pond. */
export function streamCenterZ(x: number): number {
  return -78 + Math.sin((x + 36) * 0.065) * 3.2;
}

export function isOnBridge(x: number, z: number): boolean {
  const dx = x - BRIDGE_CENTER.x;
  const dz = z - BRIDGE_CENTER.z;
  // Bridge is aligned roughly NNE-SSW (yaw ~ -0.58 rad) between (-54,-56) and (-20,-90)
  const cos = Math.cos(0.58);
  const sin = Math.sin(0.58);
  const lx = dx * cos - dz * sin;
  const lz = dx * sin + dz * cos;
  return Math.abs(lx) <= BRIDGE_HALF_WIDTH && Math.abs(lz) <= BRIDGE_HALF_LENGTH;
}

export function isInWater(x: number, z: number): boolean {
  if (isOnBridge(x, z)) return false;
  if (x >= -112 && x <= -12) {
    const cz = streamCenterZ(x);
    if (Math.abs(z - cz) < 3.6) return true;
  }
  const pdx = x - POND_CENTER.x;
  const pdz = z - POND_CENTER.z;
  if (pdx * pdx + pdz * pdz < (POND_RADIUS - 0.8) * (POND_RADIUS - 0.8)) {
    return true;
  }
  return false;
}

export function isOutOfBounds(x: number, z: number): boolean {
  return (
    x < FARM_BOUNDS.minX ||
    x > FARM_BOUNDS.maxX ||
    z < FARM_BOUNDS.minZ ||
    z > FARM_BOUNDS.maxZ
  );
}

/** Finds the closest dry point along the farm riding trail to rescue a stray ball. */
export function nearestDryTrailPoint(x: number, z: number): THREE.Vector3 {
  let bestX: number = START_POS.x;
  let bestZ: number = START_POS.z;
  let bestDistSq = Infinity;

  for (let i = 0; i < ROUTE_POINTS.length - 1; i++) {
    const a = ROUTE_POINTS[i];
    const b = ROUTE_POINTS[i + 1];
    const abx = b.x - a.x;
    const abz = b.z - a.z;
    const lenSq = abx * abx + abz * abz;
    const t = lenSq > 1e-6 ? Math.max(0, Math.min(1, ((x - a.x) * abx + (z - a.z) * abz) / lenSq)) : 0;
    const px = a.x + abx * t;
    const pz = a.z + abz * t;
    if (isInWater(px, pz)) continue;
    const dSq = (px - x) * (px - x) + (pz - z) * (pz - z);
    if (dSq < bestDistSq) {
      bestDistSq = dSq;
      bestX = px;
      bestZ = pz;
    }
  }

  return new THREE.Vector3(bestX, START_POS.y, bestZ);
}

/** Ground height including gentle elevation over the arched wooden bridge. */
export function groundHeightAt(x: number, z: number): number {
  if (!isOnBridge(x, z)) return 0;
  const dx = x - BRIDGE_CENTER.x;
  const dz = z - BRIDGE_CENTER.z;
  const cos = Math.cos(0.58);
  const sin = Math.sin(0.58);
  const lz = dx * sin + dz * cos;
  const t = Math.max(0, 1 - Math.abs(lz) / BRIDGE_HALF_LENGTH);
  return 0.28 + Math.sin(t * Math.PI * 0.5) * 0.42;
}

/** Checks if a shot segment (prev -> curr) passed close to or past a checkpoint. */
export function segmentPassedCheckpoint(
  ax: number,
  az: number,
  bx: number,
  bz: number,
  cp: RouteCheckpoint,
): boolean {
  const abx = bx - ax;
  const abz = bz - az;
  const lenSq = abx * abx + abz * abz;
  const t = lenSq > 1e-6 ? Math.max(0, Math.min(1, ((cp.x - ax) * abx + (cp.z - az) * abz) / lenSq)) : 1;
  const px = ax + abx * t;
  const pz = az + abz * t;
  const dist = Math.hypot(cp.x - px, cp.z - pz);
  return dist <= cp.captureRadius;
}

/** Remaining route distance in meters from ballPos through remaining checkpoints. */
export function remainingStageDistance(
  ballX: number,
  ballZ: number,
  cpIndex: number,
): number {
  const cp = CHECKPOINTS[Math.min(cpIndex, CHECKPOINTS.length - 1)];
  return Math.hypot(cp.x - ballX, cp.z - ballZ);
}

/** Computes trail heading (in Swingworld convention: 0 = -Z, +PI/2 = +X) from a point to target. */
export function headingToward(fromX: number, fromZ: number, toX: number, toZ: number): number {
  return Math.atan2(toX - fromX, -(toZ - fromZ));
}

