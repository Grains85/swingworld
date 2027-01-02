import type { WebGLRenderer } from "three";
import { GAMES } from "../../catalog/games";
import { localizeGame } from "../../i18n/catalog";
import { L } from "../../i18n/index";
import type { GameMode, ModeContext } from "../types";
import type { BallReadyEvent, ShotEvent, ShotImpactEvent } from "../../core/events";
import { RuntHagenMode } from "./RuntHagenMode";
import { PonySpaMode } from "./PonySpaMode";
import { GoldenAppleMode } from "./GoldenAppleMode";
import { ShowJumpingMode } from "./ShowJumpingMode";
import { GallopRaceMode } from "./GallopRaceMode";

const activities = ["runt-hagen", "ponnyspa", "ponnyspa", "guldapplejakt", "hopptavling", "galopplopp"] as const;
const soloGames = ["runt-hagen", "ponnyspa", "knattecupen", "guldapplejakt", "hopptavling", "galopplopp"] as const;

export class HorseDayMode implements GameMode {
  readonly id = "horse-day";
  inner!: GameMode;
  private stage = 0;
  // One bounded set per visit. Washing and brushing share the stable.
  private readonly scenes = new Map<number, GameMode>();
  private readonly prepared = new Set<number>();
  private readonly upcoming = [1, 3, 4, 5];
  private walkwayRetries = 4;
  private waiting = false;
  private elapsed = -1;
  private frozenFrame = false;
  private celebrating = false;
  private width = 0;
  private height = 0;
  private readonly names = [
    L("Hagen", "Paddock"), L("Tvätta Sol", "Wash Sol"),
    L("Gör Sol ridklar", "Get Sol ready to ride"), L("Trav i äppellunden", "Orchard trot"),
    L("Hopptävling", "Show jumping"), L("Galopplopp", "Final race"),
  ];
  private readonly cues = [
    L("Kast 1/3 · Slå längs stigen", "Throw 1/3 · Hit along the trail"), L("Sikta på bubblorna", "Aim for the bubbles"),
    L("Kratsa framhoven", "Pick out the front hoof"), L("Träffa ett äpple", "Hit an apple"),
    L("Slå för att hoppa", "Swing to jump"), L("Slå bollen så ökar Sol farten", "Hit the ball to speed up Sol"),
  ];
  private readonly veil = typeof document !== "undefined" && typeof document.body?.append === "function" ? document.createElement("div") : null;
  private picker?: HTMLDialogElement;
  private choose?: HTMLButtonElement;
  private readonly activity: ModeContext;

  private readonly ctx: ModeContext;
  constructor(ctx: ModeContext) {
    this.ctx = ctx;
    this.activity = { ...ctx, setHint: text => this.hint(text) };
    this.inner = new RuntHagenMode(ctx.assets, ctx.audio, this.activity, true);
    this.scenes.set(0, this.inner);
    if (this.veil) {
      this.veil.className = "horse-day-change";
      this.veil.setAttribute("role", "status");
      this.veil.setAttribute("aria-atomic", "true");
      document.body.append(this.veil);
      this.mountPicker();
    }
  }

  get camera() { return this.inner.camera; }
  get scene() { return this.inner.scene; }
  private mountPicker() {
    const button = this.choose = document.createElement("button");
    button.className = "hd-choose";
    button.textContent = L("Välj moment", "Choose activity");
    button.setAttribute("aria-haspopup", "dialog");
    const dialog = this.picker = document.createElement("dialog");
    dialog.className = "hd-picker";
    dialog.setAttribute("aria-labelledby", "hd-heading");
    const heading = document.createElement("h2");
    heading.id = "hd-heading";
    heading.textContent = L("Hästdagen", "Horse Day");
    const close = document.createElement("button");
    close.className = "hd-close";
    close.textContent = "×";
    close.setAttribute("aria-label", L("Stäng", "Close"));
    close.onclick = () => dialog.close();
    const tabs = document.createElement("div");
    tabs.className = "hd-tabs";
    const note = document.createElement("p");
    const grid = document.createElement("div");
    grid.className = "hd-grid";
    const show = (solo: boolean) => {
      tabs.querySelectorAll("button").forEach((tab, i) => tab.setAttribute("aria-pressed", String(i === Number(solo))));
      note.textContent = solo
        ? L("Spela ett spel så länge du vill.", "Stay in one game for as long as you like.")
        : L("Börja där du vill. Dagen fortsätter automatiskt.", "Start anywhere. The day continues automatically.");
      grid.replaceChildren();
      (solo ? soloGames : activities).forEach((id, i) => {
        const card = document.createElement("button");
        const image = document.createElement("img");
        image.src = "/assets/covers/" + id + ".webp";
        image.alt = "";
        const caption = document.createElement("span");
        caption.textContent = solo ? localizeGame(GAMES[id]).name : (i + 1) + " · " + this.names[i];
        if (!solo && i === this.stage) card.setAttribute("aria-current", "step");
        card.append(image, caption);
        if (!solo && (i === 1 || i === 2)) {
          const tool = document.createElement("b");
          tool.setAttribute("aria-hidden", "true");
          tool.textContent = i === 1 ? "🚿" : "🪮";
          card.append(tool);
        }
        card.onclick = () => {
          dialog.close();
          if (solo) this.playSolo(i);
          else this.selectStage(i);
        };
        grid.append(card);
      });
    };
    for (const solo of [false, true]) {
      const tab = document.createElement("button");
      tab.textContent = solo ? L("Fritt spel", "Free play") : L("Dagens moment", "Day activities");
      tab.onclick = () => show(solo);
      tabs.append(tab);
    }
    button.onclick = () => {
      if (!this.gates().shot) return;
      show(false);
      dialog.showModal();
    };
    dialog.onkeydown = e => e.stopPropagation();
    dialog.onclick = e => { if (e.target === dialog) dialog.close(); };
    const panel = document.createElement("div");
    panel.append(heading, close, tabs, note, grid);
    dialog.append(panel);
    document.body.append(button, dialog);
  }

  selectStage(stage: number) {
    if (!this.gates().shot || !Number.isInteger(stage) || stage < 0 || stage >= activities.length) return;
    if (stage !== this.stage) this.enter(stage);
  }

  playSolo(index: number) {
    if (this.gates().shot && soloGames[index]) this.ctx.switchMode(soloGames[index]);
  }

  private hint(text: string) {
    this.ctx.setHint(text, { label: this.names[this.stage], current: this.stage + 1, total: this.names.length });
  }

  private sceneFor(stage: number): GameMode {
    const cached = this.scenes.get(stage);
    if (cached) return cached;
    const { assets, audio } = this.ctx;
    const mode = stage === 1 ? new PonySpaMode(assets, audio, this.activity, true)
      : stage === 3 ? new GoldenAppleMode(assets, audio, this.activity, true)
      : stage === 4 ? new ShowJumpingMode(assets, audio, this.activity, true)
      : new GallopRaceMode(assets, audio, this.activity, true);
    this.scenes.set(stage, mode);
    return mode;
  }

  // Draw one activity per loading frame to upload its geometry and programs.
  // Never run the inactive games' update loops or advance a player's turn.
  warmUp(): boolean {
    const stage = this.upcoming.shift();
    if (stage === undefined) {
      // The sand image loads asynchronously. Give it a few loading frames
      // without holding up play indefinitely on a failed or slow request.
      const spa = this.scenes.get(1);
      if (!(spa instanceof PonySpaMode) || this.walkwayRetries <= 0) return false;
      this.walkwayRetries--;
      return !spa.warmWalkway(this.ctx.renderer);
    }
    const mode = this.sceneFor(stage);
    mode.start();
    if (this.width) mode.resize(this.width, this.height);
    mode.render(this.ctx.renderer);
    if (mode instanceof PonySpaMode) mode.rememberWashLighting();
    this.prepared.add(stage);
    this.hint(this.cues[this.stage]);
    return true;
  }

  private enter(stage: number, fromRinse = false) {
    this.ctx.showStats(null);
    this.frozenFrame = false;
    this.stage = stage;
    this.waiting = false;
    if (stage !== 2 || !(this.inner instanceof PonySpaMode)) {
      const sceneIndex = stage === 2 ? 1 : stage;
      this.inner = this.sceneFor(sceneIndex);
      if (!this.prepared.delete(sceneIndex)) this.inner.start();
      if (this.width) this.inner.resize(this.width, this.height);
    }
    // A fresh or warmed spa already has the wash station set up by start().
    // Grooming shares that same horse and is the only station override.
    if (stage === 2 && this.inner instanceof PonySpaMode) this.inner.selectCare("brush", fromRinse);
    this.hint(stage === 3 && this.elapsed >= 0 ? L("Sol skrittar in", "Sol walks in") :
      this.inner instanceof ShowJumpingMode ? this.inner.dayCue :
      this.inner instanceof PonySpaMode && this.inner.carePending ? this.inner.careHint : this.cues[stage]);
  }

  start() { this.inner.start(); this.hint(this.cues[this.stage]); }
  restart() {
    this.picker?.close();
    this.celebrating = false;
    this.veil?.classList.remove("podium", "finale");
    this.elapsed = -1;
    this.veil?.classList.remove("show");
    this.enter(0);
  }
  gates() {
    return this.picker?.open || this.elapsed >= 0 || this.waiting ? {ready:false, shot:false} : this.inner.gates();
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
    if (this.picker?.open) return;
    if (this.choose) this.choose.hidden = this.elapsed >= 0 || this.waiting;
    if (this.elapsed >= 0) {
      const previous = this.elapsed;
      this.elapsed += dt;
      if (previous < .36 && this.elapsed >= .36) this.enter((this.stage + 1) % this.names.length);
      const hold = this.celebrating ? 1.5 : .8;
      if (this.elapsed >= hold) this.veil?.classList.remove("show");
      const arriving = this.stage === 3 && this.elapsed >= .36;
      if (arriving && this.inner instanceof GoldenAppleMode) {
        this.inner.walkIn(Math.min(1, Math.max(0, (this.elapsed - hold) / 1.6)), this.elapsed > hold ? dt : 0);
        this.frozenFrame = false;
      }
      if (this.elapsed >= hold + (arriving ? 1.6 : .36)) {
        if (arriving) this.hint(this.cues[this.stage]);
        this.elapsed = -1;
        this.celebrating = false;
        this.veil?.classList.remove("finale");
      }
      return;
    }
    this.inner.update(dt);
    if (this.inner instanceof GallopRaceMode && this.inner.phase === "finish") this.waiting = true;
    if (!this.waiting) return;
    if (!this.celebrating && this.inner instanceof GallopRaceMode && this.inner.phase === "finish") {
      this.celebrating = true;
      this.ctx.showStats(null);
      if (this.veil) {
        const place = this.inner.lastPlace;
        const medal = document.createElement("b");
        medal.textContent = String(place);
        medal.dataset.place = String(place);
        const title = document.createElement("strong");
        title.textContent = place === 1 ? L("Sol vann!", "Sol won!") : L("Sol i mål", "Sol finished");
        const next = document.createElement("small");
        next.textContent = L("Ny hästdag · ", "New day · ") + this.names[0];
        this.veil.replaceChildren(medal, title, next);
        this.veil.classList.add("podium", "show");
      }
    }
    const raceFinished = this.inner instanceof GallopRaceMode && this.inner.dayComplete;
    if (!raceFinished && !this.inner.gates().shot) return;
    this.waiting = false;
    if (this.inner instanceof RuntHagenMode && !this.inner.dayComplete) return;
    // Rinsing and picking use the same actor and stable. Keep the shot
    // continuous while Sol lifts the first hoof and the camera moves in.
    if (this.stage === 1 && this.inner instanceof PonySpaMode) {
      this.enter(2, true);
      this.waiting = !this.inner.gates().shot;
      return;
    }
    if (this.inner instanceof PonySpaMode && this.inner.carePending) return;
    if (this.inner instanceof ShowJumpingMode && !this.inner.dayComplete) return;
    if (this.inner instanceof GallopRaceMode && !raceFinished) {
      this.ctx.showStats(null);
      return;
    }
    this.elapsed = 0;
    const next = (this.stage + 1) % this.names.length;
    if (this.celebrating) {
      this.veil?.classList.replace("podium", "finale");
    } else if (this.veil) {
      const transition = document.createElement("div");
      transition.className = "hd-handoff";
      const progress = document.createElement("small");
      progress.textContent = L("Hästdagen", "Horse Day") + " · " + (next + 1) + " / " + this.names.length;
      const title = document.createElement("strong");
      title.textContent = this.names[next];
      const track = document.createElement("span");
      track.setAttribute("aria-hidden", "true");
      this.names.forEach((_, i) => {
        const step = document.createElement("i");
        if (i === next) step.className = "current";
        else if (i < next) step.className = "past";
        track.append(step);
      });
      transition.append(progress, title, track);
      this.veil.replaceChildren(transition);
      this.veil.classList.add("show");
    }
  }

  resize(w: number, h: number) {
    this.frozenFrame = false;
    this.width = w;
    this.height = h;
    this.inner.resize(w, h);
  }
  render(renderer: WebGLRenderer) {
    // Keep drawing during the paddock fade-out. After 0.36 s idle,
    // the first stable draw often missed a refresh. All other stationary
    // poses need only one draw under the veil, plus any resize.
    const leavingPaddock = this.stage === 0 && this.elapsed < .36;
    if (this.elapsed >= 0 && this.frozenFrame && !leavingPaddock) return;
    this.inner.render(renderer);
    this.frozenFrame = this.elapsed >= 0;
  }
  dispose() {
    this.choose?.remove();
    this.picker?.remove();
    this.veil?.remove();
    for (const mode of this.scenes.values()) mode.dispose();
    this.scenes.clear();
  }
}
