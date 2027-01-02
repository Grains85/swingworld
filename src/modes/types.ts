import type * as THREE from "three";
import type { PlayableModeId } from "../catalog/types";
import type { HorseAssets } from "../core/assets";
import type { GameAudio } from "../core/audio";
import type { BallReadyEvent, ShotEvent, ShotImpactEvent } from "../core/events";
import type { Overlay } from "../ui/overlay";

export type ObjectiveStep = { label: string; current: number; total: number };

export type ModeId = "menu" | PlayableModeId;

export type ChoiceSpec = {
  left: string;
  right: string;
  prompt?: string;
  onLeft: () => void;
  onRight: () => void;
  onStraightDouble?: () => void;
};

export type ShotStatsView = {
  shotLabel: string;
  measured: boolean;
  distanceM: number;
  gameDistanceM?: number;
  /** Where the ball stopped, when that is not the carry (Bullseye's hill). */
  totalM?: number;
  multiplierLabel?: string;
  ballSpeedMs: number;
  launchAngleDeg: number;
  scoreLabel?: string;
  scoreValue?: string;
};

/** What a game hands the player who earned it (see core/players.ts). */
export type RewardEvent = {
  /** Whose it is (seat 0..3); left out: whoever swung last. */
  seat?: number;
  /** Whole coins on top of what every swing earns. */
  coins?: number;
  /** The swing hit something worth points (counts towards the player's streak). */
  hit?: boolean;
};

export type ModeContext = {
  strokeIndexes?: (courseId: string) => number[];
  assets: HorseAssets;
  audio: GameAudio;
  renderer: THREE.WebGLRenderer;
  softwareRenderer?: boolean;
  overlay: Overlay;
  setHint: (text: string, step?: ObjectiveStep) => void;
  setChoice: (choice: ChoiceSpec | null) => void;
  showResults: (show: boolean, text?: string) => void;
  showStats: (stats: ShotStatsView | null) => void;
  switchMode: (id: PlayableModeId) => void;
  enterWorld: () => void;
  /** Back one step, as the back button does: from a golf course to the list of courses (asks first if a round is being played). */
  leave?: () => void;
  onPonyReward: (show: boolean) => void;
  onPonySelect: (show: boolean) => void;
  onTrainResults: (show: boolean, text?: string) => void;
  /** Coins and hits for the saved player: a hole finished, a boss beaten. Games without it still pay a coin a swing. */
  reward?: (event: RewardEvent) => void;
};

export interface GameMode {
  readonly id: ModeId;
  readonly scene: THREE.Scene;
  readonly camera: THREE.Camera;
  start(): void;
  update(dt: number): void;
  render(renderer: THREE.WebGLRenderer): void;
  resize(width: number, height: number): void;
  onBallReady(event: BallReadyEvent): void;
  onImpact(event: ShotImpactEvent): void;
  /** A swing used only to advance a cleared stage must not spend a player turn. */
  consumeTransitionShot?(): boolean;
  onShot(event: ShotEvent): void;
  onCanvasPointer?(event: PointerEvent): boolean;
  /**
   * Shift + click: the spot in the game's world under the mouse. The shot that follows carries it as
   * `landAt`, and the game plays the ball so that it ends up there (physics/clickShot.ts).
   */
  clickTarget?(event: PointerEvent): { x: number; y: number; z: number } | null;
  /**
   * For a game started behind the loading page: called before each frame drawn under it, once the files
   * are in. The game shows the next of what it will show later (so that nothing is compiled or sent to
   * the graphics card in the middle of play) and says whether there is more to come.
   */
  warmUp?(): boolean;
  restart(): void;
  dispose(): void;
  gates(): { ready: boolean; shot: boolean };
  /** True while something is being played that leaving would throw away (a golf round under way). */
  hasUnfinishedPlay?(): boolean;
  /** A game that keeps its own turn order (golf): whose swing the next one is (seat 0..3) ... */
  activeSeat?(): number;
  /** ... and how many are playing. Games without these take turns through the shared party. */
  seatCount?(): number;
}