import type { WebGLRenderer } from "three";
import { L } from "../../i18n/index";
import type { GameMode, ModeContext } from "../types";
import type { BallReadyEvent, ShotEvent, ShotImpactEvent } from "../../core/events";
import { RuntHagenMode } from "./RuntHagenMode";
import { PonySpaMode } from "./PonySpaMode";
import { GoldenAppleMode } from "./GoldenAppleMode";
import { ShowJumpingMode } from "./ShowJumpingMode";
import { GallopRaceMode } from "./GallopRaceMode";

export class HorseDayMode implements GameMode {
  readonly id = "horse-day";
  inner!: GameMode;
  private stage = 0;
  // One bounded set per visit. Washing and brushing share the stable.
  private readonly scenes = new Map<number, GameMode>();
  private readonly prepared = new Set<number>();
  private readonly upcoming = [1, 3, 4, 5];
  private waiting = false;
  private elapsed = -1;
  private width = 0;
  private height = 0;
  private readonly names = [
    L("Lek i hagen", "Paddock play"), L("Tvätta Sol", "Wash Sol"),
    L("Rykta Sol", "Brush Sol"), L("Trav i äppellunden", "Orchard trot"),
    L("Hopptävling", "Show jumping"), L("Galopplopp", "Final race"),
  ];
  private readonly cues = [
    L("Slå längs stigen", "Hit along the trail"), L("Sikta på bubblorna", "Aim for the bubbles"),
    L("Sikta på borsten", "Aim for the brush"), L("Träffa ett äpple", "Hit an apple"),
    L("Slå för att hoppa", "Swing to jump"), L("Slå bollen så ökar Sol farten", "Hit the ball to speed up Sol"),
  ];
  private readonly veil = typeof document !== "undefined" && typeof document.body?.append === "function" ? document.createElement("div") : null;
  private readonly activity: ModeContext;

  private readonly ctx: ModeContext;
  constructor(ctx: ModeContext) {
    this.ctx = ctx;
    this.activity = { ...ctx, setHint: text => this.hint(text) };
    this.inner = new RuntHagenMode(ctx.assets, ctx.audio, this.activity);
    this.scenes.set(0, this.inner);
    if (this.veil) {
      this.veil.className = "horse-day-change";
      document.body.append(this.veil);
    }
  }

  get camera() { return this.inner.camera; }
  get scene() { return this.inner.scene; }
  private hint(text: string) {
    this.ctx.setHint(text, { label: this.names[this.stage], current: this.stage + 1, total: this.names.length });
  }

  private sceneFor(stage: number): GameMode {
    const cached = this.scenes.get(stage);
    if (cached) return cached;
    const { assets, audio } = this.ctx;
    const mode = stage === 1 ? new PonySpaMode(assets, audio, this.activity, true)
      : stage === 3 ? new GoldenAppleMode(assets, audio, this.activity)
      : stage === 4 ? new ShowJumpingMode(assets, audio, this.activity)
      : new GallopRaceMode(assets, audio, this.activity);
    this.scenes.set(stage, mode);
    return mode;
  }

  // Draw one activity per loading frame to upload its geometry and programs.
  // Never run the inactive games' update loops or advance a player's turn.
  warmUp(): boolean {
    const stage = this.upcoming.shift();
    if (stage === undefined) return false;
    const mode = this.sceneFor(stage);
    mode.start();
    if (this.width) mode.resize(this.width, this.height);
    mode.render(this.ctx.renderer);
    this.prepared.add(stage);
    this.hint(this.cues[this.stage]);
    return true;
  }

  private enter(stage: number) {
    this.ctx.showStats(null);
    this.stage = stage;
    this.waiting = false;
    if (stage !== 2) {
      this.inner = this.sceneFor(stage);
      if (!this.prepared.delete(stage)) this.inner.start();
      if (this.width) this.inner.resize(this.width, this.height);
    }
    this.hint(this.cues[stage]);
  }

  start() { this.inner.start(); this.hint(this.cues[this.stage]); }
  restart() {
    this.elapsed = -1;
    this.veil?.classList.remove("show");
    this.enter(0);
  }
  gates() {
    return this.elapsed >= 0 || this.waiting ? {ready:false, shot:false} : this.inner.gates();
  }
  onBallReady(e: BallReadyEvent) { if (this.gates().ready) this.inner.onBallReady(e); }
  onImpact(e: ShotImpactEvent) { if (this.gates().shot) this.inner.onImpact(e); }
  clickTarget(e: PointerEvent) { return this.inner.clickTarget?.(e) ?? null; }
  onShot(e: ShotEvent) {
    if (!this.gates().shot) return;
    this.inner.onShot(e);
    this.waiting = !this.inner.gates().shot;
  }

  update(dt: number) {
    if (this.elapsed >= 0) {
      const previous = this.elapsed;
      this.elapsed += dt;
      if (previous < .36 && this.elapsed >= .36) this.enter((this.stage + 1) % this.names.length);
      if (this.elapsed >= .8) this.veil?.classList.remove("show");
      if (this.elapsed >= 1.16) this.elapsed = -1;
      return;
    }
    this.inner.update(dt);
    if (!this.waiting || !this.inner.gates().shot) return;
    this.waiting = false;
    if (this.inner instanceof GallopRaceMode && this.inner.raceNumber === 1) {
      this.ctx.showStats(null);
      this.hint(this.cues[this.stage]);
      return;
    }
    this.elapsed = 0;
    const next = (this.stage + 1) % this.names.length;
    if (this.veil) {
      this.veil.textContent = (next + 1) + " / " + this.names.length + "  ·  " + this.names[next];
      this.veil.classList.add("show");
    }
  }

  resize(w: number, h: number) {
    this.width = w;
    this.height = h;
    this.inner.resize(w, h);
  }
  render(renderer: WebGLRenderer) { this.inner.render(renderer); }
  dispose() {
    this.veil?.remove();
    for (const mode of this.scenes.values()) mode.dispose();
    this.scenes.clear();
  }
}
