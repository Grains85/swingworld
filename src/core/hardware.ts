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
  health?: Health;
};

type Signal = "active" | "waiting" | "missing" | "offline";
export type ReadySignalState = "ready" | "offline" | "idle";
type BadgeState = "connected" | "waiting" | "offline";

type OpenConnectHealth = {
  listening: boolean;
  connected?: boolean;
  clients?: number;
  port: number;
  connectedDevices: string[];
  lastDeviceId: string | null;
  ballDetected: boolean;
  ready: boolean;
  shotCount: number;
  lastHeartbeatAt?: number | null;
  lastShotAt?: number | null;
  reason: string | null;
};

type Health = {
  ballReady?: boolean;
  gspro?: Signal;
  vx?: Signal;
  primedRound: boolean;
  logPrimed: boolean;
  lastHitAt?: number | null;
  openConnect?: OpenConnectHealth;
};

type ResetFeedback = {
  tone: "ok" | "warn" | "error";
  text: string;
} | null;

const OBSERVER_ORIGIN = "http://127.0.0.1:8787";

function formatClock(ts: number | null | undefined): string {
  if (!ts || !Number.isFinite(ts)) return "—";
  try {
    return new Date(ts).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" });
  } catch {
    return "—";
  }
}

export class HardwareLink {
  private timer?: number;
  private feedbackTimer?: number;
  private readonly panel = document.createElement("div");
  private readonly badgeBtn = document.createElement("button");
  private readonly badgeIcon = document.createElement("span");
  private readonly badgeLabel = document.createElement("span");
  private readonly popover = document.createElement("div");
  private readonly popHeaderStatus = document.createElement("span");
  private readonly popTitle = document.createElement("span");
  private readonly popDeviceLabel = document.createElement("span");
  private readonly popDeviceVal = document.createElement("span");
  private readonly popClientsLabel = document.createElement("span");
  private readonly popClientsVal = document.createElement("span");
  private readonly popShotLabel = document.createElement("span");
  private readonly popShotVal = document.createElement("span");
  private readonly popHbLabel = document.createElement("span");
  private readonly popHbVal = document.createElement("span");
  private readonly popHint = document.createElement("p");
  private readonly resetBtn = document.createElement("button");
  private readonly feedbackEl = document.createElement("div");

  private lastGs: Signal = "offline";
  private lastVx: Signal = "offline";
  private lastOc: OpenConnectHealth | null = null;
  private lastHitAt: number | null = null;
  private popoverOpen = false;
  private resetting = false;
  private feedback: ResetFeedback = null;

  private unsubLocale: (() => void) | null = null;
  private readonly glow = document.createElement("div");
  private readonly pill = document.createElement("div");
  private readonly pillText = document.createElement("span");
  private ballReady = false;
  private online = false;
  private preview: ReadySignalState | null = null;
  private offlineSince = 0;

  private source: EventSource | null = null;
  connected = false;
  private readonly bus: SwingBus;

  constructor(bus: SwingBus) {
    this.bus = bus;
  }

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
    if (!online) {
      this.offlineSince = Date.now();
      this.ballReady = false;
    }
    this.renderSignal();
  }

  private setBallReady(ready: boolean): void {
    this.ballReady = ready;
    this.renderSignal();
  }

  private computeStatus(gs: Signal, vx: Signal, oc: OpenConnectHealth | null): {
    state: BadgeState;
    badgeText: string;
    statusPillText: string;
    deviceText: string;
    clientsText: string;
    hintText: string;
  } {
    const port = oc?.port ?? 921;
    const isOffline = !this.online && gs === "offline" && vx === "offline" && !oc;

    if (isOffline) {
      return {
        state: "offline",
        badgeText: t("hw.badgeOffline"),
        statusPillText: t("hw.statusOffline"),
        deviceText: t("hw.none"),
        clientsText: t("hw.clientsOffline"),
        hintText: t("hw.hintOffline"),
      };
    }

    const clientCount = oc ? (typeof oc.clients === "number" ? oc.clients : oc.connectedDevices.length) : 0;
    const directConnected = Boolean(oc && (oc.connected === true || clientCount > 0));
    const directDevice = oc?.connectedDevices.find((d) => d && d !== "Open Connect") ?? oc?.connectedDevices[0] ?? null;

    if (directConnected) {
      const badgeText =
        directDevice && directDevice !== "Open Connect"
          ? t("hw.badgeConnectedDevice", { device: directDevice })
          : t("hw.badgeConnectedGeneric");
      return {
        state: "connected",
        badgeText,
        statusPillText: t("hw.statusConnected"),
        deviceText: directDevice ?? "Open Connect",
        clientsText: t("hw.clientsActive", { count: Math.max(1, clientCount), port }),
        hintText: t("hw.hintConnect", { port }),
      };
    }

    if (vx === "active" || gs === "active") {
      const device = vx === "active" ? "ProTee VX" : "GSPro";
      return {
        state: "connected",
        badgeText: t("hw.badgeConnectedDevice", { device }),
        statusPillText: t("hw.statusPassive"),
        deviceText: device,
        clientsText: t("hw.clientsPassive"),
        hintText: oc?.reason === "port_in_use" ? t("hw.hintPassive", { port }) : t("hw.hintConnect", { port }),
      };
    }

    const isPassiveBusy = oc?.reason === "port_in_use";
    return {
      state: "waiting",
      badgeText: t("hw.badgeWaiting"),
      statusPillText: isPassiveBusy ? t("hw.statusPassive") : t("hw.statusWaitingPort", { port }),
      deviceText: t("hw.none"),
      clientsText: isPassiveBusy ? t("hw.clientsPassive") : t("hw.clientsListening", { port }),
      hintText: isPassiveBusy ? t("hw.hintPassive", { port }) : t("hw.hintConnect", { port }),
    };
  }

  private display(gs: Signal, vx: Signal, oc: OpenConnectHealth | null, lastHitAt?: number | null): void {
    this.lastGs = gs;
    this.lastVx = vx;
    this.lastOc = oc;
    if (lastHitAt !== undefined) this.lastHitAt = lastHitAt;

    const info = this.computeStatus(gs, vx, oc);

    this.panel.dataset.state = info.state;
    this.badgeBtn.dataset.state = info.state;
    this.badgeIcon.textContent = info.state === "connected" ? "✓" : "";
    this.badgeLabel.textContent = info.badgeText;
    this.badgeBtn.title = info.badgeText;
    this.badgeBtn.setAttribute("aria-label", t("hw.badgeAria") + ": " + info.badgeText);

    this.popTitle.textContent = t("hw.popoverTitle");
    this.popHeaderStatus.dataset.state = info.state;
    this.popHeaderStatus.textContent = info.statusPillText;

    this.popDeviceLabel.textContent = t("hw.rowDevice");
    this.popDeviceVal.textContent = info.deviceText;
    this.popClientsLabel.textContent = t("hw.rowClients");
    this.popClientsVal.textContent = info.clientsText;
    this.popShotLabel.textContent = t("hw.rowLastShot");
    this.popShotVal.textContent = formatClock(oc?.lastShotAt ?? this.lastHitAt);
    this.popHbLabel.textContent = t("hw.rowHeartbeat");
    this.popHbVal.textContent = formatClock(oc?.lastHeartbeatAt);

    this.popHint.textContent = info.hintText;
    this.resetBtn.textContent = this.resetting ? t("hw.resetting") : t("hw.resetBtn");
    this.resetBtn.disabled = this.resetting;

    if (this.feedback) {
      this.feedbackEl.hidden = false;
      this.feedbackEl.dataset.tone = this.feedback.tone;
      this.feedbackEl.textContent = this.feedback.text;
    } else {
      this.feedbackEl.hidden = true;
      this.feedbackEl.textContent = "";
    }
  }

  private applyHealth(status: Health): void {
    this.setOnline(true);
    const ballReady = Boolean(status.ballReady || status.openConnect?.ballDetected);
    this.setBallReady(ballReady);
    this.display(
      status.gspro ?? (status.primedRound ? "waiting" : "missing"),
      status.vx ?? (status.logPrimed ? "waiting" : "missing"),
      status.openConnect ?? null,
      status.lastHitAt ?? null,
    );
  }

  private setPopoverOpen(open: boolean): void {
    if (this.popoverOpen === open) return;
    this.popoverOpen = open;
    this.popover.hidden = !open;
    this.panel.classList.toggle("is-open", open);
    this.badgeBtn.setAttribute("aria-expanded", open ? "true" : "false");
    if (open) {
      void this.refresh();
    }
  }

  private setFeedback(fb: ResetFeedback): void {
    this.feedback = fb;
    window.clearTimeout(this.feedbackTimer);
    if (fb) {
      this.feedbackTimer = window.setTimeout(() => {
        this.feedback = null;
        this.display(this.lastGs, this.lastVx, this.lastOc, this.lastHitAt);
      }, 5000);
    }
    this.display(this.lastGs, this.lastVx, this.lastOc, this.lastHitAt);
  }

  private async resetConnection(): Promise<void> {
    if (this.resetting) return;
    this.resetting = true;
    this.setFeedback(null);
    try {
      const response = await fetch(OBSERVER_ORIGIN + "/open-connect/reset", {
        method: "POST",
        cache: "no-store",
        signal: AbortSignal.timeout(4000),
      });
      if (!response.ok) throw new Error("HTTP " + response.status);
      const data = (await response.json()) as {
        ok?: boolean;
        openConnect?: OpenConnectHealth;
        health?: Health;
      };
      this.resetting = false;
      if (data.health) {
        this.applyHealth(data.health);
      }
      const port = data.openConnect?.port ?? this.lastOc?.port ?? 921;
      if (data.ok) {
        this.setFeedback({ tone: "ok", text: t("hw.resetOk", { port }) });
      } else if (data.openConnect?.reason === "port_in_use") {
        this.setFeedback({ tone: "warn", text: t("hw.resetBusy", { port }) });
      } else {
        this.setFeedback({ tone: "error", text: t("hw.resetFail") });
      }
    } catch {
      this.resetting = false;
      this.display("offline", "offline", null, this.lastHitAt);
      this.setOnline(false);
      this.setFeedback({ tone: "error", text: t("hw.resetFail") });
    }
  }

  private readonly onWindowPointerDown = (ev: PointerEvent): void => {
    if (!this.popoverOpen) return;
    const target = ev.target as Node | null;
    if (target && this.panel.contains(target)) return;
    this.setPopoverOpen(false);
  };

  private readonly onWindowKeyDown = (ev: KeyboardEvent): void => {
    if (!this.popoverOpen) return;
    if (ev.key === "Escape") {
      ev.stopPropagation();
      this.setPopoverOpen(false);
      this.badgeBtn.focus();
    }
  };

  private buildUi(): void {
    this.panel.className = "sim-status";

    this.badgeBtn.type = "button";
    this.badgeBtn.className = "sim-status-btn";
    this.badgeBtn.setAttribute("aria-haspopup", "dialog");
    this.badgeBtn.setAttribute("aria-expanded", "false");
    this.badgeIcon.className = "sim-status-icon";
    this.badgeIcon.setAttribute("aria-hidden", "true");
    this.badgeLabel.className = "sim-status-label";
    this.badgeBtn.append(this.badgeIcon, this.badgeLabel);

    this.popover.className = "sim-popover";
    this.popover.setAttribute("role", "dialog");
    this.popover.setAttribute("aria-label", t("hw.popoverTitle"));
    this.popover.hidden = true;

    const header = document.createElement("div");
    header.className = "sim-popover-head";
    this.popTitle.className = "sim-popover-title";
    this.popHeaderStatus.className = "sim-popover-pill";
    header.append(this.popTitle, this.popHeaderStatus);

    const grid = document.createElement("div");
    grid.className = "sim-popover-grid";
    for (const [labelEl, valEl] of [
      [this.popDeviceLabel, this.popDeviceVal],
      [this.popClientsLabel, this.popClientsVal],
      [this.popShotLabel, this.popShotVal],
      [this.popHbLabel, this.popHbVal],
    ] as const) {
      labelEl.className = "sim-popover-k";
      valEl.className = "sim-popover-v";
      grid.append(labelEl, valEl);
    }

    this.popHint.className = "sim-popover-hint";

    this.resetBtn.type = "button";
    this.resetBtn.className = "sim-popover-reset";
    this.resetBtn.addEventListener("click", (ev) => {
      ev.stopPropagation();
      void this.resetConnection();
    });

    this.feedbackEl.className = "sim-popover-feedback";
    this.feedbackEl.setAttribute("role", "status");
    this.feedbackEl.setAttribute("aria-live", "polite");
    this.feedbackEl.hidden = true;

    this.popover.append(header, grid, this.popHint, this.resetBtn, this.feedbackEl);
    this.panel.append(this.badgeBtn, this.popover);

    // Prevent clicks/pointers on badge or popover from aiming or shooting in-game
    for (const evtName of ["pointerdown", "mousedown", "click", "touchstart", "dblclick"] as const) {
      this.panel.addEventListener(evtName, (ev) => {
        ev.stopPropagation();
      });
    }

    this.badgeBtn.addEventListener("click", (ev) => {
      ev.stopPropagation();
      this.setPopoverOpen(!this.popoverOpen);
    });

    window.addEventListener("pointerdown", this.onWindowPointerDown, true);
    window.addEventListener("keydown", this.onWindowKeyDown, true);
  }

  private async refresh(): Promise<void> {
    try {
      const response = await fetch(OBSERVER_ORIGIN + "/health", {
        cache: "no-store",
        signal: AbortSignal.timeout(2000),
      });
      if (!response.ok) throw new Error();
      const status: Health = await response.json();
      this.applyHealth(status);
    } catch {
      this.display("offline", "offline", null, this.lastHitAt);
      this.setOnline(false);
    }
    this.renderSignal();
  }

  start(): void {
    this.buildUi();
    this.glow.className = "ready-glow";
    this.glow.setAttribute("aria-hidden", "true");
    this.pill.className = "ready-pill";
    this.pill.setAttribute("role", "status");
    this.pill.setAttribute("aria-live", "polite");
    const dot = document.createElement("i");
    this.pill.append(dot, this.pillText);
    document.body.append(this.panel, this.glow, this.pill);
    this.offlineSince = Date.now();
    this.display("offline", "offline", null, null);
    this.renderSignal();
    this.unsubLocale = onLocaleChange(() => {
      this.display(this.lastGs, this.lastVx, this.lastOc, this.lastHitAt);
      this.renderSignal();
    });
    try {
      this.source = new EventSource(OBSERVER_ORIGIN + "/events");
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
      this.display("offline", "offline", null, this.lastHitAt);
      this.connected = false;
      this.setOnline(false);
    };
    this.source.onmessage = (message) => {
      const data = JSON.parse(message.data) as HardwareMessage;
      if (data.health) {
        this.applyHealth(data.health);
      } else if (data.type === "hello" && typeof data.ballReady === "boolean") {
        this.setBallReady(data.ballReady);
      }
      if (data.type === "ballReady") {
        this.setBallReady(true);
        this.bus.emitBallReady("hardware");
      }
      if (data.type === "ballFinding" || data.type === "shotImpact" || data.type === "shotRegistered") {
        this.setBallReady(false);
      }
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
    window.clearTimeout(this.feedbackTimer);
    window.removeEventListener("pointerdown", this.onWindowPointerDown, true);
    window.removeEventListener("keydown", this.onWindowKeyDown, true);
    this.panel.remove();
    this.glow.remove();
    this.pill.remove();
    delete document.body.dataset.readySignal;
    this.source?.close();
    this.source = null;
  }
}
