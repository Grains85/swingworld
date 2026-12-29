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

export const KIDS_RESULT_EVENT = "swingworld:kids-result";

/** Pure rule: only a real hit (or super hit) fills progress and flies rewards. */
export function kidsRewardFor(outcome: KidsOutcome): { reward: boolean; word: string } {
  if (outcome === "miss") return { reward: false, word: "NÄRA!" };
  if (outcome === "super") return { reward: true, word: "SUPERTRÄFF!" };
  return { reward: true, word: "" };
}

type Projector = { project(camera: unknown): { x: number; y: number; z: number } };

/** Project a world point to CSS pixels using the game camera and its canvas. */
export function kidsScreenOf(world: Projector | null | undefined, camera: unknown, canvas?: HTMLCanvasElement | null): { x: number; y: number } | undefined {
  try {
    if (!world || !camera) return undefined;
    const p = world.project(camera);
    const el = canvas ?? (document.querySelector("canvas#view") as HTMLCanvasElement | null);
    const r = el ? el.getBoundingClientRect() : { left: 0, top: 0, width: window.innerWidth, height: window.innerHeight };
    if (!Number.isFinite(p.x) || !Number.isFinite(p.y)) return undefined;
    return { x: r.left + (p.x * 0.5 + 0.5) * r.width, y: r.top + (-p.y * 0.5 + 0.5) * r.height };
  } catch {
    return undefined;
  }
}

export function kidsResult(outcome: KidsOutcome, at?: { x: number; y: number }, word?: string): void {
  if (typeof window === "undefined") return;
  const detail: KidsResultDetail = { outcome, x: at?.x, y: at?.y, word };
  window.dispatchEvent(new CustomEvent<KidsResultDetail>(KIDS_RESULT_EVENT, { detail }));
}
