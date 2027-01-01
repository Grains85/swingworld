export type EventSource = "keyboard" | "test" | "auto" | "hardware";

export type BallReadyEvent = {
  /** Synthesized for an incoming shot, not a separate ball placement. */
  forShot?: boolean;
  source: EventSource;
  at: number;
};

export type ShotImpactEvent = {
  source: EventSource;
  at: number;
};

export type ShotEvent = {
  /** 0 = mycket svagt, 1 = full kraft */
  speed: number;
  /** Radianer. 0 = rakt fram, negativt = vänster, positivt = höger */
  direction: number;
  /** 0 = rullare, 1 = högt slag */
  loft: number;
  source: EventSource;
  at: number;
  side?: Side | "unknown";
  /** Uppmätt eller härledd bollfart i m/s. */
  ballSpeedMs?: number;
  /** Vertikal launchvinkel i radianer. */
  launchAngle?: number;
  totalDistance?: number;
  backspinRpm?: number;
  sidespinRpm?: number;
  clubSpeedMph?: number;
  clubPathDeg?: number;
  faceAngleDeg?: number;
  /** Ball speed exactly as measured, before the Barn profile's help (set by the game; for smash factor). */
  rawBallSpeedMs?: number;
  rawTotalM?: number;
  /** Spin axis from the launch monitor (deg, positive = right / fade for a right-hander). */
  spinAxisDeg?: number;
  /** Angle of attack from the launch monitor (deg, positive = hitting up). */
  attackAngleDeg?: number;
  /** The launch monitor's own carry (m), when it reports one. */
  carryDistanceM?: number;
  /** Dynamic loft from the launch monitor (deg), when it reports one. */
  dynamicLoftDeg?: number;
  deviceId?: string;
  /** A shot played with the mouse: the spot in the game's world where the ball is to end up. */
  landAt?: { x: number; y: number; z: number };
};

export type Side = "left" | "right" | "straight";

type ReadyHandler = (event: BallReadyEvent) => void;
type ImpactHandler = (event: ShotImpactEvent) => void;
type ShotHandler = (event: ShotEvent) => void;

export class SwingBus {
  private readyHandlers = new Set<ReadyHandler>();
  private impactHandlers = new Set<ImpactHandler>();
  private shotHandlers = new Set<ShotHandler>();
  private readyOpen = false;
  private shotOpen = false;
  ballReadyLatched = false;
  impactLatched = false;

  setGates(readyOpen: boolean, shotOpen: boolean): void {
    this.readyOpen = readyOpen;
    this.shotOpen = shotOpen;
  }

  onBallReady(handler: ReadyHandler): () => void {
    this.readyHandlers.add(handler);
    return () => this.readyHandlers.delete(handler);
  }

  onImpact(handler: ImpactHandler): () => void {
    this.impactHandlers.add(handler);
    return () => this.impactHandlers.delete(handler);
  }

  onShot(handler: ShotHandler): () => void {
    this.shotHandlers.add(handler);
    return () => this.shotHandlers.delete(handler);
  }

  emitBallReady(source: EventSource, forShot = false): boolean {
    if (!this.readyOpen || this.ballReadyLatched) return false;
    this.ballReadyLatched = true;
    this.impactLatched = false;
    const event: BallReadyEvent = { source, forShot, at: performance.now() };
    for (const handler of this.readyHandlers) handler(event);
    return true;
  }

  emitImpact(source: EventSource): boolean {
    if (!this.shotOpen || this.impactLatched) return false;
    if (!this.ballReadyLatched) {
      if (!this.emitBallReady(source, true)) return false;
    }
    this.impactLatched = true;
    const event: ShotImpactEvent = { source, at: performance.now() };
    for (const handler of this.impactHandlers) handler(event);
    return true;
  }

  emitShot(partial: Omit<ShotEvent, "at">): boolean {
    if (!this.shotOpen) return false;
    // a shot without real numbers (a garbled reading from a launch monitor, a half-filled test shot)
    // is no shot: let through, the NaN reached the ball's position and the screen went black
    if (!Number.isFinite(partial.speed) || !Number.isFinite(partial.direction) || !Number.isFinite(partial.loft)) return false;
    for (const v of [partial.ballSpeedMs, partial.launchAngle, partial.backspinRpm, partial.sidespinRpm]) {
      if (v !== undefined && !Number.isFinite(v)) return false;
    }
    if (!this.ballReadyLatched) {
      if (!this.emitBallReady(partial.source, true)) return false;
    }
    if (!this.impactLatched) this.emitImpact(partial.source);
    this.ballReadyLatched = false;
    this.impactLatched = false;
    const direction = clamp(partial.direction, -1.1, 1.1);
    const event: ShotEvent = {
      speed: clamp01(partial.speed),
      direction,
      loft: clamp01(partial.loft),
      source: partial.source,
      at: performance.now(),
      side: partial.side ?? sideFromShot(direction),
      totalDistance: optionalClamp(partial.totalDistance, 0, Infinity),
      ballSpeedMs: optionalClamp(partial.ballSpeedMs, 0.4, 90),
      launchAngle: optionalClamp(partial.launchAngle, 0, 0.7),
      backspinRpm: optionalClamp(partial.backspinRpm, 0, 12000),
      sidespinRpm: optionalClamp(partial.sidespinRpm, -8000, 8000),
      clubSpeedMph: optionalClamp(partial.clubSpeedMph, 10, 180),
      clubPathDeg: optionalClamp(partial.clubPathDeg, -45, 45),
      faceAngleDeg: optionalClamp(partial.faceAngleDeg, -45, 45),
      spinAxisDeg: optionalClamp(partial.spinAxisDeg, -90, 90),
      attackAngleDeg: optionalClamp(partial.attackAngleDeg, -45, 45),
      carryDistanceM: optionalClamp(partial.carryDistanceM, 0, 1000),
      dynamicLoftDeg: optionalClamp(partial.dynamicLoftDeg, -20, 90),
      deviceId: partial.deviceId,
      landAt: partial.landAt,
    };
    for (const handler of this.shotHandlers) handler(event);
    return true;
  }

  resetLatch(): void {
    this.ballReadyLatched = false;
    this.impactLatched = false;
  }
}

export function sideFromShot(direction: number): Side {
  if (Math.abs(direction) < 0.061) return "straight";
  return direction < 0 ? "left" : "right";
}

export function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

export function clamp01(value: number): number {
  return clamp(value, 0, 1);
}

function optionalClamp(value: number | undefined, min: number, max: number): number | undefined {
  if (value === undefined || !Number.isFinite(value)) return undefined;
  return clamp(value, min, max);
}

export function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

export function damp(current: number, target: number, lambda: number, dt: number): number {
  return lerp(current, target, 1 - Math.exp(-lambda * dt));
}
