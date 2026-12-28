import type { HqFrame, HqSource } from "../fantasy/course/hq/hqHole";
import { buildMiniGameHqHole } from "../shared/hqMiniGame";
import type * as THREE from "three";
import type { GameAudio } from "../../core/audio";
import type { BallReadyEvent, ShotEvent, ShotImpactEvent } from "../../core/events";
import { getLocale, onLocaleChange } from "../../i18n/index";
import type { GameMode, ModeContext, ModeId } from "../types";
import { BandyMode } from "./BandyMode";
import { FootballMode } from "./FootballMode";
import { HockeyMode } from "./HockeyMode";

export type GoalSport = "football" | "bandy" | "hockey";

type InnerGoalMode = FootballMode | BandyMode | HockeyMode;

const SPORTS: readonly { id: GoalSport; icon: string; sv: string; en: string }[] = [
  { id: "football", icon: "⚽", sv: "Fotboll", en: "Football" },
  { id: "bandy", icon: "🔴", sv: "Bandy", en: "Bandy" },
  { id: "hockey", icon: "🏒", sv: "Ishockey", en: "Hockey" },
];

/**
 * Unified goal-scoring arena mode ("Målskott" / "Goal Shots").
 * Wraps FootballMode, BandyMode, and HockeyMode with an instant in-game
 * 3-sport switcher that swaps arenas cleanly without leaving the game or
 * losing the active party / profile.
 */
export class GoalShotsMode implements GameMode, HqSource {
  readonly id: ModeId = "goal-shots";
  private readonly audio: GameAudio;
  private readonly ctx: ModeContext;
  private sport: GoalSport;
  private inner: InnerGoalMode;
  private switcherEl: HTMLElement | null = null;
  private unsubLocale: (() => void) | null = null;
  private started = false;
  private lastW = 1280;
  private lastH = 720;

  constructor(audio: GameAudio, ctx: ModeContext, initialSport: GoalSport = "football") {
    this.audio = audio;
    this.ctx = ctx;
    this.sport = initialSport;
    this.inner = this.createInner(initialSport);
  }

  get activeSport(): GoalSport {
    return this.sport;
  }

  get activeMode(): InnerGoalMode {
    return this.inner;
  }

  get scene(): THREE.Scene {
    return this.inner.scene;
  }

  get camera(): THREE.Camera {
    return this.inner.camera;
  }

  private createInner(sport: GoalSport): InnerGoalMode {
    if (sport === "bandy") return new BandyMode(this.audio, this.ctx);
    if (sport === "hockey") return new HockeyMode(this.audio, this.ctx);
    return new FootballMode(this.audio, this.ctx);
  }

  setSport(sport: GoalSport): void {
    if (sport === this.sport && this.started) return;
    this.ctx.audio.stopAll?.();
    this.inner.dispose();
    this.ctx.renderer.renderLists?.dispose?.();
    this.ctx.setChoice(null);
    this.ctx.showResults(false);
    this.ctx.showStats(null);

    this.sport = sport;
    this.inner = this.createInner(sport);
    if (this.started) {
      this.inner.start();
      this.inner.resize(this.lastW, this.lastH);
    }
    this.syncSwitcher();
  }

  start(): void {
    this.started = true;
    this.mountSwitcher();
    this.inner.start();
    this.syncSwitcher();
  }

  update(dt: number): void {
    this.inner.update(dt);
  }

  render(renderer: THREE.WebGLRenderer): void {
    this.inner.render(renderer);
  }

  resize(width: number, height: number): void {
    this.lastW = width;
    this.lastH = height;
    this.inner.resize(width, height);
  }

  onBallReady(event: BallReadyEvent): void {
    this.inner.onBallReady(event);
  }

  onImpact(event: ShotImpactEvent): void {
    (this.inner as GameMode).onImpact(event);
  }

  onShot(event: ShotEvent): void {
    this.inner.onShot(event);
  }

  onCanvasPointer(event: PointerEvent): boolean {
    return (this.inner as GameMode).onCanvasPointer?.(event) ?? false;
  }

  clickTarget(event: PointerEvent): { x: number; y: number; z: number } | null {
    return (this.inner as GameMode).clickTarget?.(event) ?? null;
  }

  restart(): void {
    this.inner.restart();
  }

  gates(): { ready: boolean; shot: boolean } {
    return this.inner.gates();
  }

  dispose(): void {
    this.started = false;
    this.unsubLocale?.();
    this.unsubLocale = null;
    this.switcherEl?.remove();
    this.switcherEl = null;
    this.inner.dispose();
  }

  private mountSwitcher(): void {
    if (this.switcherEl) return;
    if (typeof document === "undefined" || typeof document.createElement !== "function") return;
    const host = (typeof document.getElementById === "function" ? document.getElementById("ui") : null) ?? document.body;
    if (!host || typeof host.appendChild !== "function") return;

    const bar = document.createElement("div");
    bar.className = "gs-goal-switcher";
    bar.dataset.goalSwitcher = "1";
    bar.setAttribute("role", "tablist");
    bar.addEventListener("pointerdown", (e) => e.stopPropagation());
    bar.addEventListener("click", (e) => e.stopPropagation());

    for (const s of SPORTS) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "gs-goal-tab";
      btn.dataset.goalSport = s.id;
      btn.setAttribute("role", "tab");
      btn.innerHTML = `<span class="gs-goal-tab-icon" aria-hidden="true">${s.icon}</span><span class="gs-goal-tab-label"></span>`;
      btn.addEventListener("click", (e) => {
        e.preventDefault();
        e.stopPropagation();
        this.setSport(s.id);
      });
      bar.appendChild(btn);
    }

    host.appendChild(bar);
    this.switcherEl = bar;
    this.unsubLocale = onLocaleChange(() => this.syncSwitcher());
    this.syncSwitcher();
  }

  private syncSwitcher(): void {
    if (!this.switcherEl) return;
    const sv = getLocale() === "sv";
    this.switcherEl.setAttribute("aria-label", sv ? "Välj sport" : "Choose sport");
    if (typeof this.switcherEl.querySelectorAll !== "function") return;
    const btns = this.switcherEl.querySelectorAll<HTMLButtonElement>("[data-goal-sport]");
    btns.forEach((btn) => {
      const id = btn.dataset.goalSport as GoalSport;
      const spec = SPORTS.find((s) => s.id === id);
      const active = id === this.sport;
      btn.classList.toggle("active", active);
      btn.setAttribute("aria-selected", active ? "true" : "false");
      btn.setAttribute("aria-pressed", active ? "true" : "false");
      const lbl = btn.querySelector(".gs-goal-tab-label");
      if (lbl && spec) lbl.textContent = sv ? spec.sv : spec.en;
    });
  }

  // Unreal HQ Integration (HqSource)
  hqKey(): string | null {
    return `goal-shots/1/summer/day/${this.sport}`;
  }

  hqHole(): ArrayBuffer {
    return buildMiniGameHqHole("goal-shots", this.hqKey()!, { tee: [0, 0, 0], pin: [0, 1.2, -14] });
  }

  hqFrame(): HqFrame {
    return this.inner.getHqFrame();
  }
}
