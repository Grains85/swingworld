import { onLocaleChange, t } from "../i18n/index";
import type { SwingBus } from "./events";

type HardwareMessage = {
  type?: string;
  ballReady?: boolean;
  hitAt?: number | null;
  shotId?: string;
  method?: string;
  deviceId?: string;
  speed?: number;
  direction?: number;
  loft?: number;
  ballSpeedMs?: number;
  launchAngle?: number;
  totalDistance?: number;
  backspinRpm?: number;
  sidespinRpm?: number;
  clubSpeedMph?: number | null;
  clubPathDeg?: number | null;
  faceAngleDeg?: number | null;
  side?: "left" | "right" | "straight" | "unknown";
};

type Signal = "active" | "waiting" | "missing" | "offline";
export type ReadySignalState = "ready" | "offline" | "idle";
type OpenConnectHealth = {
  listening: boolean;
  port: number;
  connectedDevices: string[];
  lastDeviceId: string | null;
  ballDetected: boolean;
  ready: boolean;
  shotCount: number;
  reason: string | null;
};
type Health = {
  ballReady?: boolean;
  gspro?: Signal;
  vx?: Signal;
  primedRound: boolean;
  logPrimed: boolean;
  openConnect?: OpenConnectHealth;
};

export class HardwareLink {
  private timer?: number;
  private readonly panel = document.createElement("div");
  private readonly oc = document.createElement("span");
  private readonly gs = document.createElement("span");
  private readonly vx = document.createElement("span");
  private lastGs: Signal = "offline";
  private lastVx: Signal = "offline";
  private lastOc: OpenConnectHealth | null = null;
  private unsubLocale: (() => void) | null = null;
  private readonly glow = document.createElement("div");
  private readonly pill = document.createElement("div");
  private readonly pillText = document.createElement("span");
  private ballReady = false;
  private online = false;
  private preview: ReadySignalState | null = null;
  private offlineSince = 0;

  /** Force a visual state (debug/screenshots); null returns to live state. */
  setReadySignalPreview(state: ReadySignalState | null): void {
    this.preview = state;
    this.renderSignal();
  }

  private renderSignal(): void {
    // Grace period so a page load / brief reconnect never flashes the warning.
    const offline = !this.online && Date.now() - this.offlineSince > 2500;
    const state: ReadySignalState = this.preview ?? (offline ? "offline" : this.online && this.ballReady ? "ready" : "idle");
    this.glow.dataset.state = state;
    this.pill.dataset.state = state;
    document.body.dataset.readySignal = state;
    this.pillText.textContent = state === "ready" ? t("hw.readyToHit") : state === "offline" ? t("hw.observerOffline") : "";
  }

  private setOnline(online: boolean): void {
    if (online === this.online) return;
    this.online = online;
    if (!online) { this.offlineSince = Date.now(); this.ballReady = false; }
    this.renderSignal();
  }

  private setBallReady(ready: boolean): void {
    this.ballReady = ready;
    this.renderSignal();
  }

  private display(gs: Signal, vx: Signal, oc: OpenConnectHealth | null): void {
    this.lastGs = gs;
    this.lastVx = vx;
    this.lastOc = oc;
    const labels = { active: t("hw.active"), waiting: t("hw.waiting"),
      missing: t("hw.missing"), offline: t("hw.offline") };

    const directDevice = oc && oc.connectedDevices.length > 0 ? oc.connectedDevices[0]! : null;
    const ocListening = Boolean(oc?.listening);

    if (directDevice) {
      this.oc.hidden = false;
      this.oc.dataset.state = "active";
      this.oc.dataset.direct = "true";
      this.oc.textContent = `${directDevice} (${t("hw.direct")})`;
      this.oc.title = `${directDevice} · ${t("hw.openConnectConnected", { port: oc!.port })}`;
      this.oc.setAttribute("aria-label", this.oc.title);
    } else if (ocListening && oc) {
      this.oc.hidden = false;
      this.oc.dataset.state = "listening";
      delete this.oc.dataset.direct;
      this.oc.textContent = `Open Connect (:${oc.port})`;
      this.oc.title = t("hw.openConnectListening", { port: oc.port });
      this.oc.setAttribute("aria-label", this.oc.title);
    } else {
      this.oc.hidden = true;
      delete this.oc.dataset.direct;
      this.oc.dataset.state = "offline";
      this.oc.textContent = "";
      this.oc.title = oc?.reason === "port_in_use" ? t("hw.openConnectBusy", { port: oc.port }) : "";
    }

    // When Open Connect is active/listening and passive files aren't present, avoid noisy red × indicators.
    const hideMissingPassive = Boolean(directDevice || ocListening);
    for (const [el, name, state] of [[this.gs, "GSPro", gs], [this.vx, "ProTee VX", vx]] as const) {
      el.hidden = hideMissingPassive && state === "missing";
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
      this.setOnline(true);
      const ballReady = Boolean(status.ballReady || status.openConnect?.ballDetected);
      this.setBallReady(ballReady);
      this.display(
        status.gspro ?? (status.primedRound ? "waiting" : "missing"),
        status.vx ?? (status.logPrimed ? "waiting" : "missing"),
        status.openConnect ?? null,
      );
    } catch {
      this.display("offline", "offline", null);
      this.setOnline(false);
    }
    this.renderSignal();
  }

  private source: EventSource | null = null;
  connected = false;
  private readonly bus: SwingBus;

  constructor(bus: SwingBus) {
    this.bus = bus;
  }

  start(): void {
    this.panel.className = "sim-status";
    this.panel.append(this.oc, this.gs, this.vx);
    this.glow.className = "ready-glow";
    this.glow.setAttribute("aria-hidden", "true");
    this.pill.className = "ready-pill";
    this.pill.setAttribute("role", "status");
    this.pill.setAttribute("aria-live", "polite");
    const dot = document.createElement("i");
    this.pill.append(dot, this.pillText);
    document.body.append(this.panel, this.glow, this.pill);
    this.offlineSince = Date.now();
    this.display("offline", "offline", null);
    this.renderSignal();
    this.unsubLocale = onLocaleChange(() => { this.display(this.lastGs, this.lastVx, this.lastOc); this.renderSignal(); });
    try {
      this.source = new EventSource("http://127.0.0.1:8787/events");
    } catch {
      this.connected = false;
      this.timer = window.setInterval(() => this.renderSignal(), 1000);
      return;
    }
    this.source.onopen = () => {
      this.connected = true;
      this.setOnline(true);
      void this.refresh();
    };
    this.timer = window.setInterval(() => void this.refresh(), 3000);
    this.source.onerror = () => {
      this.display("offline", "offline", null);
      this.connected = false;
      this.setOnline(false);
    };
    this.source.onmessage = (message) => {
      const data = JSON.parse(message.data) as HardwareMessage;
      if (data.type === "hello" && typeof data.ballReady === "boolean") this.setBallReady(data.ballReady);
      if (data.type === "ballReady") { this.setBallReady(true); this.bus.emitBallReady("hardware"); }
      if (data.type === "ballFinding" || data.type === "shotImpact" || data.type === "shotRegistered") this.setBallReady(false);
      const logFrame = () => {
        const hit = data.hitAt;
        if (!hit) return;
        requestAnimationFrame(() => console.info("Swingworld", data.type, {
          shotId: data.shotId, side: data.side, method: data.method, deviceId: data.deviceId,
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
          clubSpeedMph: data.clubSpeedMph ?? undefined,
          clubPathDeg: data.clubPathDeg ?? undefined,
          faceAngleDeg: data.faceAngleDeg ?? undefined,
          deviceId: data.deviceId,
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
    this.glow.remove();
    this.pill.remove();
    delete document.body.dataset.readySignal;
    this.source?.close();
    this.source = null;
  }
}
