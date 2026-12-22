import { onLocaleChange, t } from "../i18n/index";
import type { SwingBus } from "./events";

type HardwareMessage = {
  type?: string;
  hitAt?: number | null;
  shotId?: string;
  method?: string;
  speed?: number;
  direction?: number;
  loft?: number;
  ballSpeedMs?: number;
  launchAngle?: number;
  totalDistance?: number;
  backspinRpm?: number;
  sidespinRpm?: number;
  side?: "left" | "right" | "straight" | "unknown";
};

type Signal = "active" | "waiting" | "missing" | "offline";
type Health = { gspro?: Signal; vx?: Signal; primedRound: boolean; logPrimed: boolean };

export class HardwareLink {
  private timer?: number;
  private readonly panel = document.createElement("div");
  private readonly gs = document.createElement("span");
  private readonly vx = document.createElement("span");
  private lastGs: Signal = "offline";
  private lastVx: Signal = "offline";
  private unsubLocale: (() => void) | null = null;

  private display(gs: Signal, vx: Signal): void {
    this.lastGs = gs;
    this.lastVx = vx;
    const labels = { active: t("hw.active"), waiting: t("hw.waiting"),
      missing: t("hw.missing"), offline: t("hw.offline") };
    for (const [el, name, state] of [[this.gs, "GSPro", gs], [this.vx, "ProTee VX", vx]] as const) {
      el.dataset.state = state;
      el.textContent = name;
      el.title = name + " · " + labels[state];
      el.setAttribute("aria-label", el.title);
    }
  }

  private async refresh(): Promise<void> {
    try {
      const response = await fetch("http://127.0.0.1:8787/health", {
        cache: "no-store", signal: AbortSignal.timeout(2000),
      });
      if (!response.ok || !this.connected) throw new Error();
      const status: Health = await response.json();
      this.display(status.gspro ?? (status.primedRound ? "waiting" : "missing"),
        status.vx ?? (status.logPrimed ? "waiting" : "missing"));
    } catch {
      this.display("offline", "offline");
    }
  }

  private source: EventSource | null = null;
  connected = false;
  private readonly bus: SwingBus;

  constructor(bus: SwingBus) {
    this.bus = bus;
  }

  start(): void {
    this.panel.className = "sim-status";
    this.panel.append(this.gs, this.vx);
    document.body.append(this.panel);
    this.display("offline", "offline");
    this.unsubLocale = onLocaleChange(() => this.display(this.lastGs, this.lastVx));
    try {
      this.source = new EventSource("http://127.0.0.1:8787/events");
    } catch {
      this.connected = false;
      return;
    }
    this.source.onopen = () => {
      this.connected = true;
      void this.refresh();
    };
    this.timer = window.setInterval(() => void this.refresh(), 3000);
    this.source.onerror = () => {
      this.display("offline", "offline");
      this.connected = false;
    };
    this.source.onmessage = (message) => {
      const data = JSON.parse(message.data) as HardwareMessage;
      if (data.type === "ballReady") this.bus.emitBallReady("hardware");
      const logFrame = () => {
        const hit = data.hitAt;
        if (!hit) return;
        requestAnimationFrame(() => console.info("Swingworld", data.type, {
          shotId: data.shotId, side: data.side, method: data.method,
          msSinceObservedTrigger: Date.now() - hit,
        }));
      };
      if (data.type === "shotImpact" && this.bus.emitImpact("hardware")) logFrame();
      if (data.type === "shotRegistered") {
        const accepted = this.bus.emitShot({
          speed: data.speed ?? 0.4,
          direction: data.direction ?? 0,
          loft: data.loft ?? 0.3,
          totalDistance: data.totalDistance,
          ballSpeedMs: data.ballSpeedMs,
          launchAngle: data.launchAngle,
          backspinRpm: data.backspinRpm,
          sidespinRpm: data.sidespinRpm,
          source: "hardware",
          side: data.side,
        });
        if (accepted) logFrame();
      }
    };
  }

  dispose(): void {
    this.unsubLocale?.();
    this.unsubLocale = null;
    window.clearInterval(this.timer);
    this.panel.remove();
    this.source?.close();
    this.source = null;
  }
}
