// Flight, bounce and roll of a golf ball over sloping ground, for the golf courses.
//
// In the air: drag and Magnus lift from the ball's spin (the same coefficient fits as golfBall.ts,
// which reproduce launch-monitor carry and apex within a few per cent), so back spin holds the
// ball up and side spin bends it. On landing: the turf gives under an oblique impact (Penner, "The
// run of a golf ball", 2002), restitution falls with impact speed, and friction acts on the
// contact point, which a ball with back spin drives forwards — so a wedge checks and a drive runs.
// On the ground: rolling resistance by surface (a green of stimp 10, fairway, rough, sand) and the
// pull of the slope.
import { AIR_DENSITY, BALL_AREA, BALL_MASS, BALL_RADIUS, SPIN_DECAY, rpmToRad } from "./golfBall.ts";

export type V3 = { x: number; y: number; z: number };

/** Acceleration of a ball in flight (m/s²): gravity, drag and spin lift. Writes to and returns `out`. */
export function aeroAccel(vel: V3, spin: V3, gravity: number, airDensity: number, out: V3): V3 {
  const speed = Math.hypot(vel.x, vel.y, vel.z);
  if (speed < 1e-4) {
    out.x = 0;
    out.y = -gravity;
    out.z = 0;
    return out;
  }
  const spinRate = Math.hypot(spin.x, spin.y, spin.z);
  const s = Math.min(0.6, (spinRate * BALL_RADIUS) / speed);
  const cd = 0.1445 + 0.8832 * s - 0.7669 * s * s;
  const cl = 0.0598 + 1.1721 * s - 0.9573 * s * s;
  const q = (0.5 * airDensity * BALL_AREA) / BALL_MASS;
  const drag = q * cd * speed;
  let ax = -drag * vel.x;
  let ay = -drag * vel.y - gravity;
  let az = -drag * vel.z;
  // lift acts along spin × velocity
  const cx = spin.y * vel.z - spin.z * vel.y;
  const cy = spin.z * vel.x - spin.x * vel.z;
  const cz = spin.x * vel.y - spin.y * vel.x;
  const cross = Math.hypot(cx, cy, cz);
  if (cross > 1e-6) {
    const lift = (q * cl * speed * speed) / cross;
    ax += lift * cx;
    ay += lift * cy;
    az += lift * cz;
  }
  out.x = ax;
  out.y = ay;
  out.z = az;
  return out;
}

/**
 * Spin vector (rad/s) of a struck ball. Back spin turns about the horizontal axis across the line
 * of flight and lifts the ball; side spin is positive for a ball that bends to the right (a fade or
 * slice for a right-hander — the spin axis tilted to the right, as launch monitors report it).
 */
export function spinFromLaunch(vel: V3, backspinRpm: number, sidespinRpm: number, out: V3): V3 {
  const horiz = Math.hypot(vel.x, vel.z);
  const axisX = horiz > 1e-6 ? -vel.z / horiz : 1;
  const axisZ = horiz > 1e-6 ? vel.x / horiz : 0;
  const back = rpmToRad(backspinRpm);
  out.x = axisX * back;
  out.y = -rpmToRad(sidespinRpm);
  out.z = axisZ * back;
  return out;
}

/** Spin dies away slowly in flight (about 4 % a second on a drive). */
export function decaySpin(spin: V3, speed: number, dt: number): void {
  const f = Math.exp((-SPIN_DECAY * speed * dt) / BALL_RADIUS);
  spin.x *= f;
  spin.y *= f;
  spin.z *= f;
}

export type Turf = {
  /** Restitution relative to a normal fairway. */
  bounce: number;
  /** How far the surface gives under an oblique impact, relative to a normal fairway (1). */
  give: number;
  /** Friction between ball and surface during the impact. */
  grip: number;
  /** Rolling resistance (deceleration / g) of a ball running along the surface. */
  roll: number;
};

/** A green of stimp 10 slows a ball by 0.55 m/s²: 1.83 m/s off the stimpmeter runs 3.05 m. */
export const TURF: Record<string, Turf> = {
  tee: { bounce: 1, give: 1, grip: 0.4, roll: 0.2 },
  fairway: { bounce: 1, give: 1, grip: 0.4, roll: 0.2 },
  fringe: { bounce: 0.95, give: 1.1, grip: 0.42, roll: 0.1 },
  green: { bounce: 0.9, give: 1.2, grip: 0.45, roll: 0.056 },
  rough: { bounce: 0.6, give: 1.5, grip: 0.5, roll: 0.5 },
  bunker: { bounce: 0.25, give: 2.4, grip: 0.7, roll: 1.1 },
  cliff: { bounce: 1.5, give: 0.35, grip: 0.3, roll: 0.25 },
  water: { bounce: 0.25, give: 2.4, grip: 0.7, roll: 1.1 },
};

export function turfOf(surface: string): Turf {
  return TURF[surface] ?? TURF.fairway;
}

/** Restitution of turf by the speed of impact along the normal (Penner 2002). */
export function turfRestitution(vn: number): number {
  const v = Math.abs(vn);
  return v <= 20 ? 0.51 - 0.0375 * v + 0.000903 * v * v : 0.12;
}

/**
 * A ball lands: `vel` and `spin` are changed to what they are as it leaves the ground. `n` is the
 * unit normal of the ground. Returns the speed along the normal after the bounce (m/s, >= 0).
 */
export function bounceOnTurf(vel: V3, spin: V3, n: V3, turf: Turf): number {
  const vnIn = vel.x * n.x + vel.y * n.y + vel.z * n.z;
  if (vnIn >= 0) return vnIn;
  // tangential part of the incoming velocity
  let tx = vel.x - vnIn * n.x;
  let ty = vel.y - vnIn * n.y;
  let tz = vel.z - vnIn * n.z;
  const vt = Math.hypot(tx, ty, tz);

  // The turf gives: an oblique impact meets a surface tilted towards the ball.
  let nx = n.x;
  let ny = n.y;
  let nz = n.z;
  if (vt > 1e-4) {
    tx /= vt;
    ty /= vt;
    tz /= vt;
    // Penner measured 15.4° of tilt for a ball arriving at 18.6 m/s, 44.4° from the normal — 13.3 m/s
    // into the ground. How far the turf gives goes with that speed into the ground: a ball
    // skimming in low hardly marks it, a steep fast one digs in.
    const fromNormal = Math.atan2(vt, -vnIn);
    const tilt = Math.min(fromNormal * 0.85, ((15.4 * Math.PI) / 180) * (-vnIn / 13.3) * turf.give);
    const c = Math.cos(tilt);
    const s = Math.sin(tilt);
    // tilted normal leans back against the direction of travel
    nx = n.x * c - tx * s;
    ny = n.y * c - ty * s;
    nz = n.z * c - tz * s;
  }

  const vn = vel.x * nx + vel.y * ny + vel.z * nz; // < 0
  const e = Math.min(0.8, turfRestitution(vn) * turf.bounce);
  // velocity of the contact point across the (tilted) surface: v_t + R (n × ω)
  const ux0 = vel.x - vn * nx + BALL_RADIUS * (ny * spin.z - nz * spin.y);
  const uy0 = vel.y - vn * ny + BALL_RADIUS * (nz * spin.x - nx * spin.z);
  const uz0 = vel.z - vn * nz + BALL_RADIUS * (nx * spin.y - ny * spin.x);
  const u = Math.hypot(ux0, uy0, uz0);
  // friction either stops the contact point (the ball leaves rolling) or slides and does what it can
  const available = turf.grip * (1 + e) * -vn;
  const needed = (2 / 7) * u;
  const k = u < 1e-6 ? 0 : -Math.min(needed, available) / u;
  const dvx = ux0 * k;
  const dvy = uy0 * k;
  const dvz = uz0 * k;

  vel.x += -(1 + e) * vn * nx + dvx;
  vel.y += -(1 + e) * vn * ny + dvy;
  vel.z += -(1 + e) * vn * nz + dvz;
  // the same impulse turns the ball: Δω = -(5 / 2R) n × Δv
  const f = -5 / (2 * BALL_RADIUS);
  spin.x += f * (ny * dvz - nz * dvy);
  spin.y += f * (nz * dvx - nx * dvz);
  spin.z += f * (nx * dvy - ny * dvx);
  // a ball that the grip has pulled back and the sand has not thrown up stays on the ground
  const vnOut = vel.x * n.x + vel.y * n.y + vel.z * n.z;
  if (vnOut < 0) {
    vel.x -= vnOut * n.x;
    vel.y -= vnOut * n.y;
    vel.z -= vnOut * n.z;
    return 0;
  }
  return vnOut;
}

/**
 * One step of a ball running along the ground. `vel` lies in the surface and already carries this
 * step's gravity along the slope (stepVelocity added gravity, the caller took out the part into
 * the ground). A rolling ball is pulled by only 5/7 of that, and the surface slows it. Returns
 * true when the ball has come to rest.
 */
export function rollOnTurf(vel: V3, spin: V3, n: V3, turf: Turf, gravity: number, h: number): boolean {
  // gravity along the surface
  const gx = gravity * n.y * n.x;
  const gy = gravity * (n.y * n.y - 1);
  const gz = gravity * n.y * n.z;
  const slope = (5 / 7) * Math.hypot(gx, gy, gz);
  const resist = turf.roll * gravity * n.y;
  vel.x -= (2 / 7) * gx * h;
  vel.y -= (2 / 7) * gy * h;
  vel.z -= (2 / 7) * gz * h;
  const speed = Math.hypot(vel.x, vel.y, vel.z);
  if (speed < 0.12 && slope <= resist) {
    vel.x = 0;
    vel.y = 0;
    vel.z = 0;
    spin.x = 0;
    spin.y = 0;
    spin.z = 0;
    return true;
  }
  if (speed > 1e-6) {
    const next = Math.max(0, speed - resist * h);
    const k = next / speed;
    vel.x *= k;
    vel.y *= k;
    vel.z *= k;
    // a rolling ball turns with the ground under it
    const rate = next / BALL_RADIUS;
    const horiz = Math.hypot(vel.x, vel.z);
    if (horiz > 1e-6) {
      spin.x = (vel.z / horiz) * rate;
      spin.z = (-vel.x / horiz) * rate;
    }
    spin.y *= Math.exp(-3 * h);
  }
  return false;
}

/** Standard air at sea level, kg/m³. */
export const SEA_LEVEL_AIR = AIR_DENSITY;
/** Gravity the air density is tied to: where gravity is weaker (the Moon preset) the air is thinner. */
export const EARTH_GRAVITY = 9.81;

/**
 * One step of the velocity of a ball that is off the ground (`aloft`) or touching it. In the air:
 * gravity, drag and spin lift (thinner air where gravity is weaker, so a Moon shot keeps its shape
 * and simply goes further). Touching the ground: gravity only — contactTurf does the rest.
 */
export function stepVelocity(vel: V3, spin: V3, aloft: boolean, gravity: number, h: number, scratch: V3): void {
  if (!aloft) {
    vel.y -= gravity * h;
    return;
  }
  const acc = aeroAccel(vel, spin, gravity, SEA_LEVEL_AIR * (gravity / EARTH_GRAVITY), scratch);
  vel.x += acc.x * h;
  vel.y += acc.y * h;
  vel.z += acc.z * h;
  decaySpin(spin, Math.hypot(vel.x, vel.y, vel.z), h);
}

/** How close to the ground (m) a ball that is not on its way up counts as running along it. */
export const HUG = 0.04;

/**
 * Is a ball this far above the ground, moving like this, in contact with it? Touching or below
 * always is; within a few centimetres it is unless it is on its way up — so a ball running down a
 * slope stays on the turf (and is slowed by it) instead of skimming over it.
 */
export function touchesGround(above: number, vel: V3, n: V3): boolean {
  if (above <= 0) return true;
  return above <= HUG && vel.x * n.x + vel.y * n.y + vel.z * n.z < 0.6;
}

/**
 * A ball in contact with the ground (see touchesGround; stepVelocity has been applied this step):
 * it bounces if it arrives with pace, otherwise it runs along the surface.
 */
export function contactTurf(vel: V3, spin: V3, n: V3, surface: string, gravity: number, h: number): "bounce" | "roll" | "rest" {
  const turf = turfOf(surface);
  const vn = vel.x * n.x + vel.y * n.y + vel.z * n.z;
  if (vn < -0.9) {
    // lands: the turf gives, grips the spinning ball and sends it on (or back)
    bounceOnTurf(vel, spin, n, turf);
    return "bounce";
  }
  // runs along the ground: the slope pulls, the surface slows
  vel.x -= vn * n.x;
  vel.y -= vn * n.y;
  vel.z -= vn * n.z;
  return rollOnTurf(vel, spin, n, turf, gravity, h) ? "rest" : "roll";
}
