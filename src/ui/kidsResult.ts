// Real shot outcomes for the shared Kids play HUD. Games report what actually happened
// (hit / miss) and, when known, where the ball landed on screen. The HUD never guesses
// a reward from the aim point or from a timer.
export type KidsOutcome = "hit" | "miss" | "super";
export interface KidsResultDetail {
  outcome: KidsOutcome;
  /** Screen position of the impact, CSS pixels. */
  x?: number;
  y?: number;
  word?: string;
}

export const KIDS_ROUND_EVENT = "swingworld:kids-round";

export function kidsRoundStarted(): void {
  if (typeof window !== "undefined" && typeof window.dispatchEvent === "function")
    window.dispatchEvent(new Event(KIDS_ROUND_EVENT));
}

export const KIDS_RESULT_EVENT = "swingworld:kids-result";

/** Pure rule: only a real hit (or super hit) fills progress and flies rewards. */
export function kidsRewardFor(outcome: KidsOutcome): { reward: boolean; word: string } {
  if (outcome === "miss") return { reward: false, word: "NÄRA!" };
  if (outcome === "super") return { reward: true, word: "SUPERTRÄFF!" };
  return { reward: true, word: "" };
}

type Projected = { x: number; y: number; z: number };
// NOTE: THREE.Vector3.project() writes the projected coordinates back into the vector itself.
// Games pass live object positions (e.g. the Train plate, the ball), so always project a copy.
type Projector = Projected & { project(camera: unknown): Projected; clone?: () => Projector };

/** Project a world point to CSS pixels using the game camera and its canvas. */
export function kidsScreenOf(world: Projector | null | undefined, camera: unknown, canvas?: HTMLCanvasElement | null): { x: number; y: number } | undefined {
  try {
    if (!world || !camera) return undefined;
    const src = typeof world.clone === "function" ? world.clone() : ({ x: world.x, y: world.y, z: world.z, project: world.project } as Projector);
    const p = src.project(camera);
    const el = canvas ?? (document.querySelector("canvas#view") as HTMLCanvasElement | null);
    const r = el ? el.getBoundingClientRect() : { left: 0, top: 0, width: window.innerWidth, height: window.innerHeight };
    if (!Number.isFinite(p.x) || !Number.isFinite(p.y) || p.z > 1 || p.z < -1) return undefined;
    return { x: r.left + (p.x * 0.5 + 0.5) * r.width, y: r.top + (-p.y * 0.5 + 0.5) * r.height };
  } catch {
    return undefined;
  }
}

export function kidsResult(outcome: KidsOutcome, at?: { x: number; y: number }, word?: string): void {
  if (typeof window === "undefined") return;
  const detail: KidsResultDetail = { outcome, x: at?.x, y: at?.y, word };
  // headless tests provide a window without events
  if (typeof window.dispatchEvent === "function") window.dispatchEvent(new CustomEvent<KidsResultDetail>(KIDS_RESULT_EVENT, { detail }));
}

// Where the current target is on screen, published every frame by the game. The kids target ring
// follows it, so the ring always sits on the real target instead of a fixed screen fraction.
export interface KidsTargetDetail { x: number; y: number; r?: number; t: number }
let lastTarget: KidsTargetDetail | null = null;

export function kidsTarget(world: Projector | null | undefined, camera: unknown, radiusPx?: number, canvas?: HTMLCanvasElement | null): void {
  if (typeof window === "undefined") return;
  const p = kidsScreenOf(world, camera, canvas);
  if (!p) return;
  lastTarget = { x: p.x, y: p.y, r: radiusPx, t: performance.now() };
  (window as unknown as { __kidsTarget?: KidsTargetDetail }).__kidsTarget = lastTarget;
}

export function kidsTargetScreen(world: { x: number; y: number }, radiusPx?: number): void {
  if (typeof window === "undefined") return;
  lastTarget = { x: world.x, y: world.y, r: radiusPx, t: performance.now() };
  (window as unknown as { __kidsTarget?: KidsTargetDetail }).__kidsTarget = lastTarget;
}

export function kidsClearTarget(): void {
  lastTarget = null;
  if (typeof window !== "undefined") delete (window as unknown as { __kidsTarget?: KidsTargetDetail }).__kidsTarget;
}

/** Latest published target if it is fresh (under 500 ms old). */
export function kidsTargetNow(): KidsTargetDetail | null {
  if (!lastTarget || typeof performance === "undefined") return null;
  return performance.now() - lastTarget.t < 500 ? lastTarget : null;
}
