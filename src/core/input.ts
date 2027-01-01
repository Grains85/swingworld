import type { SwingBus } from "./events";
import { clamp } from "./events";

export type TestShotKind = "roll" | "slice-left" | "slice-right" | "drive";

export class KeyboardControls {
  aim = 0;
  private spaceHeld = false;
  private pendingShot: number | null = null;
  private readonly bus: SwingBus;
  private readonly onFullscreen: () => void;
  private readonly onBack: () => void;
  private readonly onRestart: () => void;
  private choiceAim = false;

  constructor(
    bus: SwingBus,
    hooks: { onFullscreen: () => void; onBack: () => void; onRestart: () => void },
  ) {
    this.bus = bus;
    this.onFullscreen = hooks.onFullscreen;
    this.onBack = hooks.onBack;
    this.onRestart = hooks.onRestart;
    window.addEventListener("keydown", this.onKeyDown);
    window.addEventListener("keyup", this.onKeyUp);
    window.addEventListener("mousemove", this.onMouseMove);
  }

  setChoiceAim(enabled: boolean): void {
    this.choiceAim = enabled;
  }

  setAimFromClientX(clientX: number): void {
    const nx = (clientX / Math.max(window.innerWidth, 1)) * 2 - 1;
    this.aim = clamp(nx * 0.85, -0.9, 0.9);
  }

  dispose(): void {
    window.removeEventListener("keydown", this.onKeyDown);
    window.removeEventListener("keyup", this.onKeyUp);
    window.removeEventListener("mousemove", this.onMouseMove);
    if (this.pendingShot !== null) window.clearTimeout(this.pendingShot);
  }

  update(dt: number): void {
    void dt;
  }

  fireTestShot(kind: TestShotKind): void {
    const shot = testShot(kind, this.aim);
    this.ensureReadyThenShoot(shot.speed, shot.direction, shot.loft, "test");
  }

  fireSide(side: "left" | "right" | "straight"): void {
    const direction = side === "left" ? -0.55 : side === "right" ? 0.55 : 0;
    this.ensureReadyThenShoot(side === "straight" ? 0.2 : 0.46, direction, 0.2, "test");
  }

  firePointer(clientX: number, side: "left" | "right" | undefined, kind: "menu" | "roll" | "aim"): void {
    if (side) {
      this.fireSide(side);
      return;
    }
    if (kind === "menu") {
      const t = clientX / Math.max(window.innerWidth, 1);
      if (t < 0.38) this.fireSide("left");
      else if (t > 0.62) this.fireSide("right");
      else this.fireSide("straight");
      return;
    }
    const nx = (clientX / Math.max(window.innerWidth, 1)) * 2 - 1;
    this.aim = clamp(nx * 0.85, -0.9, 0.9);
    if (kind === "roll") this.fireTestShot("roll");
    else this.ensureReadyThenShoot(0.62, this.aim, 0.28, "test");
  }

  /** Shift + click in a game that knows what was clicked: the ball ends up on that spot. */
  fireAt(landAt: { x: number; y: number; z: number }): void {
    this.ensureReadyThenShoot(0.62, 0, 0.28, "test", landAt);
  }

  private ensureReadyThenShoot(
    speed: number,
    direction: number,
    loft: number,
    source: "keyboard" | "test",
    landAt?: { x: number; y: number; z: number },
  ): void {
    if (this.pendingShot !== null) return;
    if (!this.bus.ballReadyLatched) {
      const readied = this.bus.emitBallReady(source, true);
      if (!readied) return;
    }
    this.pendingShot = window.setTimeout(() => {
      this.bus.emitImpact(source);
      this.pendingShot = window.setTimeout(() => {
        this.pendingShot = null;
        this.bus.emitShot({
          speed,
          direction,
          loft,
          source,
          ballSpeedMs: 5.5 + speed * 52,
          launchAngle: speed < 0.22 ? 0.02 + loft * 0.04 : 0.05 + loft * 0.38,
          landAt,
        });
      }, 220);
    }, 40);
  }

  private onKeyDown = (event: KeyboardEvent): void => {
    if (event.repeat) return;
    const key = event.key.toLowerCase();
    const target = event.target as HTMLElement | null;
    if (
      key !== "escape" &&
      target &&
      (target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.tagName === "SELECT" || target.isContentEditable)
    ) {
      return;
    }

    if (key === "f") {
      event.preventDefault();
      this.onFullscreen();
      return;
    }
    if (key === "escape") {
      this.onBack();
      return;
    }
    if (key === "backspace") {
      event.preventDefault();
      this.onRestart();
      return;
    }

    if (key === "arrowleft" || key === "a") {
      this.aim = clamp(this.aim - 0.18, -0.9, 0.9);
    }
    if (key === "arrowright" || key === "d") {
      this.aim = clamp(this.aim + 0.18, -0.9, 0.9);
    }

    if (key === "r") {
      this.bus.emitBallReady("keyboard");
      return;
    }

    if (key === " " || key === "spacebar") {
      event.preventDefault();
      if (this.spaceHeld) return;
      this.spaceHeld = true;
      const direction = this.choiceAim ? this.aim : this.aim;
      this.ensureReadyThenShoot(0.74, direction, 0.42, "keyboard");
      return;
    }

    if (key === "1") this.fireTestShot("roll");
    if (key === "2") this.fireSide("left");
    if (key === "3") this.fireSide("right");
    if (key === "4") this.fireTestShot("drive");
    if (key === "5") this.fireSide("straight");
  };

  private onKeyUp = (event: KeyboardEvent): void => {
    if (event.key === " " || event.key === "Spacebar") this.spaceHeld = false;
  };

  private onMouseMove = (event: MouseEvent): void => {
    const nx = (event.clientX / window.innerWidth) * 2 - 1;
    this.aim = clamp(nx * 0.85, -0.9, 0.9);
  };
}

function testShot(kind: TestShotKind, aim: number): { speed: number; direction: number; loft: number } {
  if (kind === "roll") return { speed: 0.16, direction: aim * 0.25, loft: 0.02 };
  if (kind === "slice-left") return { speed: 0.52, direction: -0.62, loft: 0.28 };
  if (kind === "slice-right") return { speed: 0.52, direction: 0.62, loft: 0.28 };
  return { speed: 0.96, direction: aim * 0.2, loft: 0.55 };
}
