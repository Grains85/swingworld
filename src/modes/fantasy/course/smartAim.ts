/**
 * Where a golfer sets up: on a long hole or a dogleg the first look is down the fairway to the
 * landing zone a drive away (about 200 m ahead, along the hole's centre line), not straight at a
 * flag that sits round the corner behind trees. Inside a wedge's reach, and on and around the
 * green, the aim is the flag itself.
 */

export interface AimSample {
  x: number;
  z: number;
}

export interface AimField {
  readonly samples: readonly AimSample[];
  readonly pinPos: readonly [number, number];
  sampleSurface(x: number, z: number): string;
}

/** Inside this distance to the flag (m) the shot is played at the flag. */
export const PIN_AIM_WITHIN_M = 195;
/** How far ahead along the hole the landing zone of a full drive is looked for (m). */
const LANDING_AHEAD_M = 205;
/** The landing zone is never looked for closer than this to the end of the hole (m). */
const LANDING_END_MARGIN_M = 20;
/** Past this distance to the flag (m) a long hole is always played down the fairway. */
const LONG_HOLE_M = 215;
/** A fairway line that differs from the line to the flag by more than this (rad) is a real dogleg. */
const DOGLEG_RAD = (4 * Math.PI) / 180;
/** The window along the hole (m ahead) in which a sharp dogleg corner is looked for. */
const BEND_FROM_M = 150;
const BEND_TO_M = 215;
/** A corner is sharp when the centre line has turned by more than this (rad) inside the window. */
const SHARP_BEND_RAD = (22 * Math.PI) / 180;

export function headingTo(fromX: number, fromZ: number, toX: number, toZ: number): number {
  return Math.atan2(toX - fromX, -(toZ - fromZ));
}

export function angleDiff(a: number, b: number): number {
  let d = a - b;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return d;
}

interface Line {
  cum: number[];
  total: number;
}

function measure(S: readonly AimSample[]): Line {
  const cum = [0];
  for (let i = 1; i < S.length; i++) cum.push(cum[i - 1] + Math.hypot(S[i].x - S[i - 1].x, S[i].z - S[i - 1].z));
  return { cum, total: cum[cum.length - 1] };
}

function pointAt(S: readonly AimSample[], line: Line, s: number): { x: number; z: number } {
  const want = Math.max(0, Math.min(line.total, s));
  let i = 0;
  while (i < S.length - 2 && line.cum[i + 1] < want) i++;
  const seg = line.cum[i + 1] - line.cum[i];
  const u = seg > 1e-6 ? (want - line.cum[i]) / seg : 0;
  return { x: S[i].x + (S[i + 1].x - S[i].x) * u, z: S[i].z + (S[i + 1].z - S[i].z) * u };
}

/** How far along the hole (m) the point of the centre line nearest to (x, z) lies. */
function projectAlong(S: readonly AimSample[], line: Line, x: number, z: number): number {
  let best = Infinity;
  let bestS = 0;
  for (let i = 0; i < S.length - 1; i++) {
    const a = S[i];
    const b = S[i + 1];
    const dx = b.x - a.x;
    const dz = b.z - a.z;
    const l2 = dx * dx + dz * dz;
    const u = l2 > 1e-9 ? Math.max(0, Math.min(1, ((x - a.x) * dx + (z - a.z) * dz) / l2)) : 0;
    const px = a.x + dx * u;
    const pz = a.z + dz * u;
    const d2 = (x - px) * (x - px) + (z - pz) * (z - pz);
    if (d2 < best) {
      best = d2;
      bestS = line.cum[i] + Math.sqrt(l2) * u;
    }
  }
  return bestS;
}

function tangentHeading(S: readonly AimSample[], line: Line, s: number): number {
  const a = pointAt(S, line, s - 8);
  const b = pointAt(S, line, s + 8);
  return headingTo(a.x, a.z, b.x, b.z);
}

/** The landing zone a drive ahead of sNow, pulled back to a sharp dogleg corner when one lies in the way. */
export function landingZoneS(field: AimField, sNow: number): number {
  const S = field.samples;
  const line = measure(S);
  let target = Math.min(line.total - LANDING_END_MARGIN_M, sNow + LANDING_AHEAD_M);
  const from = sNow + BEND_FROM_M;
  const to = Math.min(sNow + BEND_TO_M, line.total - LANDING_END_MARGIN_M);
  if (to > from) {
    const ref = tangentHeading(S, line, from);
    for (let s = from + 5; s <= to; s += 5) {
      if (Math.abs(angleDiff(tangentHeading(S, line, s), ref)) > SHARP_BEND_RAD) {
        // the corner: aim at it rather than past it, through whatever stands inside the bend
        if (s < target) target = s;
        break;
      }
    }
  }
  return target;
}

export function smartAimHeading(field: AimField, ballX: number, ballZ: number, par?: number): number {
  const [pinX, pinZ] = field.pinPos;
  const dPin = Math.hypot(pinX - ballX, pinZ - ballZ);
  const pinHeading = headingTo(ballX, ballZ, pinX, pinZ);
  const surf = field.sampleSurface(ballX, ballZ);
  if (par === 3 || surf === "green" || surf === "fringe" || dPin <= PIN_AIM_WITHIN_M) return pinHeading;
  const S = field.samples;
  if (S.length < 2) return pinHeading;
  const line = measure(S);
  const sNow = projectAlong(S, line, ballX, ballZ);
  const targetS = landingZoneS(field, sNow);
  // nothing of the hole left ahead to aim down: play at the flag
  if (targetS <= sNow + 40) return pinHeading;
  const lz = pointAt(S, line, targetS);
  if (Math.hypot(lz.x - ballX, lz.z - ballZ) < 30) return pinHeading;
  const fairwayHeading = headingTo(ballX, ballZ, lz.x, lz.z);
  if (dPin > LONG_HOLE_M || Math.abs(angleDiff(fairwayHeading, pinHeading)) > DOGLEG_RAD) return fairwayHeading;
  return pinHeading;
}
