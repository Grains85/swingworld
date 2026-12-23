import type * as THREE from "three";
import type { PlayableModeId } from "../catalog/types";
import type { HorseAssets } from "../core/assets";
import type { GameAudio } from "../core/audio";
import type { BallReadyEvent, ShotEvent, ShotImpactEvent } from "../core/events";
import type { Overlay } from "../ui/overlay";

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
  multiplierLabel?: string;
  ballSpeedMs: number;
  launchAngleDeg: number;
  scoreLabel?: string;
  scoreValue?: string;
};

export type ModeContext = {
  assets: HorseAssets;
  audio: GameAudio;
  renderer: THREE.WebGLRenderer;
  overlay: Overlay;
  setHint: (text: string) => void;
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
  onShot(event: ShotEvent): void;
  onCanvasPointer?(event: PointerEvent): boolean;
  restart(): void;
  dispose(): void;
  gates(): { ready: boolean; shot: boolean };
  /** True while something is being played that leaving would throw away (a golf round under way). */
  hasUnfinishedPlay?(): boolean;
}