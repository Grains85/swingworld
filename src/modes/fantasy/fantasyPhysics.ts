import { clamp } from "../../core/events";
import { GRAVITY } from "../../physics/golfBall";

export type Vec3 = { x: number; y: number; z: number };

export type FantasyBallState = {
  pos: Vec3;
  vel: Vec3;
  radius: number;
  active: boolean;
  bounces: number;
  waterSkips: number;
  maxHeight: number;
  distanceTraveled: number;
  flightTime: number;
};

export type FantasyPhysicsConfig = {
  gravityScale?: number;
  drag?: number;
  groundY?: number;
  restitution?: number;
  rollingFriction?: number;
  waterSurfaceY?: number | null;
  maxWaterSkips?: number;
};

export type FantasyStepEvents = {
  bouncedGround: boolean;
  waterSkipped: boolean;
  sankInWater: boolean;
  stopped: boolean;
};

export function createFantasyBall(
  origin: Vec3,
  speedMs: number,
  launchAngleRad: number,
  directionRad: number,
  radius = 0.24,
): FantasyBallState {
  const horiz = Math.cos(launchAngleRad) * speedMs;
  const vx = Math.sin(directionRad) * horiz;
  const vz = -Math.cos(directionRad) * horiz;
  const vy = Math.sin(launchAngleRad) * speedMs;
  return {
    pos: { x: origin.x, y: origin.y, z: origin.z },
    vel: { x: vx, y: vy, z: vz },
    radius,
    active: true,
    bounces: 0,
    waterSkips: 0,
    maxHeight: origin.y,
    distanceTraveled: 0,
    flightTime: 0,
  };
}

/**
 * Computes kid-friendly or adult launch parameters for Fantasy Golf worlds.
 * Kids mode boosts gentle swings so even 8-15 m/s preschool swings fly joyfully.
 */
export function computeFantasyLaunch(
  ballSpeedMs: number,
  launchAngleRad: number,
  directionRad: number,
  isKids: boolean,
  speedScale = 1.0,
): { speedMs: number; launchAngleRad: number; directionRad: number } {
  const baseSpeed = Math.max(4, ballSpeedMs);
  const boostedSpeed = isKids
    ? clamp(Math.max(baseSpeed * 1.18, 17.5) * speedScale, 12, 62)
    : clamp(baseSpeed * speedScale, 6, 72);
  const angle = isKids
    ? clamp(Math.max(launchAngleRad, 0.14), 0.08, 0.85)
    : clamp(launchAngleRad, 0.04, 0.92);
  const dir = isKids ? clamp(directionRad * 0.82, -0.78, 0.78) : clamp(directionRad, -0.95, 0.95);
  return { speedMs: boostedSpeed, launchAngleRad: angle, directionRad: dir };
}

/**
 * Steps a fantasy golf ball with configurable gravity (e.g. 0.30x in Space Hop),
 * shallow-angle water skipping (Pirate Island), and crisp ground rolling.
 */
export function stepFantasyBall(
  ball: FantasyBallState,
  dt: number,
  cfg: FantasyPhysicsConfig = {},
): FantasyStepEvents {
  const ev: FantasyStepEvents = {
    bouncedGround: false,
    waterSkipped: false,
    sankInWater: false,
    stopped: false,
  };
  if (!ball.active) return ev;

  const g = GRAVITY * (cfg.gravityScale ?? 1.0);
  const drag = cfg.drag ?? 0.012;
  const groundY = cfg.groundY ?? 0;
  const restitution = cfg.restitution ?? 0.46;
  const rollingFriction = cfg.rollingFriction ?? 0.982;
  const waterY = cfg.waterSurfaceY ?? null;
  const maxSkips = cfg.maxWaterSkips ?? 4;

  const prevX = ball.pos.x;
  const prevZ = ball.pos.z;

  // Apply air drag & gravity
  const dragFactor = Math.max(0.85, 1 - drag * dt * 60 * 0.03);
  ball.vel.x *= dragFactor;
  ball.vel.z *= dragFactor;
  ball.vel.y -= g * dt;

  ball.pos.x += ball.vel.x * dt;
  ball.pos.y += ball.vel.y * dt;
  ball.pos.z += ball.vel.z * dt;
  ball.flightTime += dt;

  const dx = ball.pos.x - prevX;
  const dz = ball.pos.z - prevZ;
  ball.distanceTraveled += Math.hypot(dx, dz);
  if (ball.pos.y > ball.maxHeight) ball.maxHeight = ball.pos.y;

  // Water skip physics (Pirate Island!)
  if (waterY !== null && ball.pos.y <= waterY + ball.radius && ball.vel.y < 0) {
    const horizSpeed = Math.hypot(ball.vel.x, ball.vel.z);
    const impactAngle = Math.atan2(Math.abs(ball.vel.y), Math.max(0.01, horizSpeed));
    // Shallow angle (< ~38 deg) & enough horizontal speed skips across the waves!
    if (horizSpeed > 6.5 && impactAngle < 0.68 && ball.waterSkips < maxSkips) {
      ball.pos.y = waterY + ball.radius + 0.02;
      ball.vel.y = Math.max(Math.abs(ball.vel.y) * 0.62, 3.2);
      ball.vel.x *= 0.84;
      ball.vel.z *= 0.84;
      ball.waterSkips += 1;
      ball.bounces += 1;
      ev.waterSkipped = true;
      return ev;
    } else {
      ball.pos.y = waterY - ball.radius * 0.5;
      ball.vel.x = 0;
      ball.vel.y = 0;
      ball.vel.z = 0;
      ball.active = false;
      ev.sankInWater = true;
      ev.stopped = true;
      return ev;
    }
  }

  // Ground collision & roll
  if (ball.pos.y <= groundY + ball.radius) {
    ball.pos.y = groundY + ball.radius;
    if (ball.vel.y < -1.1) {
      ball.vel.y = -ball.vel.y * restitution;
      ball.vel.x *= 0.88;
      ball.vel.z *= 0.88;
      ball.bounces += 1;
      ev.bouncedGround = true;
    } else {
      ball.vel.y = 0;
      const rollDecay = Math.pow(rollingFriction, dt * 60);
      ball.vel.x *= rollDecay;
      ball.vel.z *= rollDecay;
      const horizSpeed = Math.hypot(ball.vel.x, ball.vel.z);
      if (horizSpeed < 0.35 && ball.flightTime > 0.35) {
        ball.vel.x = 0;
        ball.vel.z = 0;
        ball.active = false;
        ev.stopped = true;
      }
    }
  }

  return ev;
}

/**
 * Elastic trampoline bounce off a Giant Spotted Mushroom (World 1: Magiska Äventyrsgolfen).
 */
export function applyMushroomTrampoline(
  ball: FantasyBallState,
  forwardBoost = 1.24,
  upwardImpulse = 13.5,
): void {
  ball.vel.x *= forwardBoost;
  ball.vel.z *= forwardBoost;
  // Ensure ball is always propelled forward toward the hole (-Z)
  if (ball.vel.z > -10) ball.vel.z = -12.5;
  ball.vel.y = Math.max(Math.abs(ball.vel.y) * 1.15, upwardImpulse);
  ball.bounces += 1;
}

/**
 * Rainbow Bridge or Peppermint Ramp forward acceleration pad.
 */
export function applyBoostPad(
  ball: FantasyBallState,
  forwardBoostSpeed = 14,
  upwardLift = 6.5,
): void {
  const curZ = Math.abs(ball.vel.z);
  const nextZ = Math.min(48, Math.max(curZ * 1.38, curZ + forwardBoostSpeed));
  ball.vel.z = -nextZ;
  ball.vel.y = Math.max(ball.vel.y, upwardLift);
}

/**
 * Gummy-Bear / Asteroid elastic bumper deflection in XZ (or 3D for asteroids).
 */
export function applyBumperBounce(
  ball: FantasyBallState,
  center: Vec3,
  bounciness = 1.08,
  keepForwardBias = true,
): void {
  const nx = ball.pos.x - center.x;
  const nz = ball.pos.z - center.z;
  const len = Math.hypot(nx, nz) || 1;
  const ux = nx / len;
  const uz = nz / len;
  const dot = ball.vel.x * ux + ball.vel.z * uz;
  if (dot < 0) {
    ball.vel.x = (ball.vel.x - 2 * dot * ux) * bounciness;
    ball.vel.z = (ball.vel.z - 2 * dot * uz) * bounciness;
  } else {
    ball.vel.x += ux * 6;
    ball.vel.z += uz * 6;
  }
  if (keepForwardBias && ball.vel.z > -4) {
    ball.vel.z = -Math.max(8, Math.abs(ball.vel.z));
  }
  ball.vel.y = Math.max(ball.vel.y, 4.2);
  ball.bounces += 1;
}

/**
 * Space Hop Warp Ring pass-through boost!
 */
export function applyWarpRingBoost(ball: FantasyBallState): void {
  ball.vel.z *= 1.18;
  ball.vel.x *= 0.92; // gently straightens flight
  ball.vel.y = Math.max(ball.vel.y + 1.8, 3.2);
}

/**
 * Dino-Safari trajectory classifier based on peak flight height:
 * - "low" (0 - 4.5 m): feeds Triceratops & Stegosaurus on the valley floor
 * - "mid" (4.5 - 11.5 m): hatches glowing Dino Eggs in cliffside/valley nests
 * - "high" (> 11.5 m): feeds tall Brachiosaurus in the jungle canopy or reaches volcano rim!
 */
export type DinoTrajectoryBand = "low" | "mid" | "high";

export function classifyDinoTrajectory(maxHeightM: number): DinoTrajectoryBand {
  if (maxHeightM < 4.5) return "low";
  if (maxHeightM < 11.5) return "mid";
  return "high";
}

/**
 * Pirate Island rum-barrel chain-reaction solver.
 * Given an initial hit barrel index and barrel positions, returns ordered chain indices
 * triggered within blastRadius (cascading outward!).
 */
export function resolveBarrelChain(
  startIndex: number,
  barrels: readonly { x: number; z: number; intact: boolean }[],
  blastRadius = 11.5,
): number[] {
  if (startIndex < 0 || startIndex >= barrels.length || !barrels[startIndex].intact) return [];
  const visited = new Set<number>([startIndex]);
  const order: number[] = [startIndex];
  let cursor = 0;
  while (cursor < order.length) {
    const cur = barrels[order[cursor++]];
    for (let i = 0; i < barrels.length; i++) {
      if (visited.has(i) || !barrels[i].intact) continue;
      const d = Math.hypot(barrels[i].x - cur.x, barrels[i].z - cur.z);
      if (d <= blastRadius) {
        visited.add(i);
        order.push(i);
      }
    }
  }
  return order;
}
