import { isKidsMode } from "./playerProfile";
import { L, onLocaleChange, t, type TranslationKey } from "../i18n/index";
import {
  BALL_OFFSET_MAX_CM,
  BALL_OFFSET_MIN_CM,
  getBallOffsetCm,
  getScreenWidthM,
  onBallOffsetChange,
  setBallOffsetCm,
  setScreenWidthM,
} from "./ballOffset";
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
  spinAxisDeg?: number | null;
  attackAngleDeg?: number | null;
  carryDistanceM?: number | null;
  dynamicLoftDeg?: number | null;
  side?: "left" | "right" | "straight" | "unknown";
  health?: Health;
};

type Signal = "active" | "waiting" | "missing" | "offline";
export type ReadySignalState = "ready" | "offline" | "idle";
type BadgeState = "connected" | "waiting" | "offline";

type ConnectorHealth = {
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
  lanIps?: string[];
  openConnect?: ConnectorHealth;
  e6Connect?: ConnectorHealth;
  proteeLink?: ConnectorHealth;
};

type ResetFeedback = {
  tone: "ok" | "warn" | "error";
  text: string;
} | null;

type BrandOption = {
  id: string;
  label: string;
  guideKey: TranslationKey;
};

const BRAND_GUIDES: readonly BrandOption[] = [
  { id: "protee", label: "ProTee VX", guideKey: "hw.guide.protee" },
  { id: "uneekor", label: "Uneekor (Eye XO / Eye Mini / QED)", guideKey: "hw.guide.uneekor" },
  { id: "foresight", label: "Foresight / Bushnell (GC3 / BLP / GCQuad)", guideKey: "hw.guide.foresight" },
  { id: "flightscope", label: "FlightScope (Mevo+ / X3)", guideKey: "hw.guide.flightscope" },
  { id: "garmin", label: "Garmin (Approach R10 / R50)", guideKey: "hw.guide.garmin" },
  { id: "skytrak", label: "SkyTrak / SkyTrak+", guideKey: "hw.guide.skytrak" },
  { id: "rapsodo", label: "Rapsodo (MLM2PRO)", guideKey: "hw.guide.rapsodo" },
  { id: "square", label: "Square Golf", guideKey: "hw.guide.square" },
  { id: "other", label: "TrackMan / TruGolf / Full Swing", guideKey: "hw.guide.other" },
];

const OBSERVER_ORIGIN = "http://127.0.0.1:8787";

function formatClock(ts: number | null | undefined): string {
  if (!ts || !Number.isFinite(ts)) return "—";
  try {
    return new Date(ts).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" });
  } catch {
    return "—";
  }
}

function maxTimestamp(...values: (number | null | undefined)[]): number | null {
  let best: number | null = null;
  for (const v of values) {
    if (typeof v === "number" && Number.isFinite(v) && (best === null || v > best)) {
      best = v;
    }
  }
  return best;
}

function connectorClientCount(c: ConnectorHealth | null | undefined): number {
  if (!c) return 0;
  return typeof c.clients === "number" ? c.clients : c.connectedDevices.length;
}

function formatLinkRow(c: ConnectorHealth | null | undefined): { text: string; tone: "ok" | "wait" | "warn" | "off" } {
  if (!c) return { text: t("hw.portOff"), tone: "off" };
  if (c.connected || connectorClientCount(c) > 0) {
    return { text: t("hw.linkConnected"), tone: "ok" };
  }
  if (c.listening) {
    return { text: t("hw.linkWaiting"), tone: "wait" };
  }
  if (c.reason === "dll_missing" || c.reason === "compiler_missing" || c.reason === "compile_failed") {
    return { text: t("hw.linkMissing"), tone: "warn" };
  }
  return { text: t("hw.portOff"), tone: "off" };
}

function formatPortRow(c: ConnectorHealth | null | undefined, defaultPort: number): { text: string; tone: "ok" | "wait" | "warn" | "off" } {
  const port = c?.port ?? defaultPort;
  if (!c) return { text: t("hw.portOff"), tone: "off" };
  const clients = connectorClientCount(c);
  if (c.connected || clients > 0) {
    return { text: t("hw.portConnected", { count: Math.max(1, clients), port }), tone: "ok" };
  }
  if (c.listening) {
    return { text: t("hw.portListening", { port }), tone: "wait" };
  }
  if (c.reason === "port_in_use") {
    return { text: t("hw.portBusy", { port }), tone: "warn" };
  }
  return { text: t("hw.portOff"), tone: "off" };
}

export class HardwareLink {
  private timer?: number;
  private feedbackTimer?: number;
  private copyTimer?: number;
  private readonly panel = document.createElement("div");
  private readonly badgeBtn = document.createElement("button");
  private readonly badgeIcon = document.createElement("span");
  private readonly badgeLabel = document.createElement("span");
  private readonly badgeOffset = document.createElement("span");
  private readonly popover = document.createElement("div");
  private readonly popHeaderStatus = document.createElement("span");
  private readonly popTitle = document.createElement("span");
  private readonly popDeviceLabel = document.createElement("span");
  private readonly popDeviceVal = document.createElement("span");
  private readonly popPlLabel = document.createElement("span");
  private readonly popPlVal = document.createElement("span");
  private readonly popOcLabel = document.createElement("span");
  private readonly popOcVal = document.createElement("span");
  private readonly popE6Label = document.createElement("span");
  private readonly popE6Val = document.createElement("span");
  private readonly popIpLabel = document.createElement("span");
  private readonly popIpWrap = document.createElement("span");
  private readonly popIpVal = document.createElement("span");
  private readonly copyIpBtn = document.createElement("button");
  private readonly popShotLabel = document.createElement("span");
  private readonly popShotVal = document.createElement("span");
  private readonly popHbLabel = document.createElement("span");
  private readonly popHbVal = document.createElement("span");
  private readonly setupTitle = document.createElement("span");
  private readonly brandSelect = document.createElement("select");
  private readonly guideText = document.createElement("p");
  private readonly offsetTitleEl = document.createElement("span");
  private readonly offsetValEl = document.createElement("span");
  private readonly offsetLeftTag = document.createElement("span");
  private readonly offsetRightTag = document.createElement("span");
  private readonly offsetDotEl = document.createElement("span");
  private readonly offsetSlider = document.createElement("input");
  private readonly widthTitleEl = document.createElement("span");
  private readonly widthValEl = document.createElement("span");
  private readonly offsetHintEl = document.createElement("p");
  private readonly offsetPresetBtns: { cm: number; el: HTMLButtonElement }[] = [];
  private readonly resetBtn = document.createElement("button");
  private readonly feedbackEl = document.createElement("div");

  private lastGs: Signal = "offline";
  private lastVx: Signal = "offline";
  private lastOc: ConnectorHealth | null = null;
  private lastE6: ConnectorHealth | null = null;
  private lastPl: ConnectorHealth | null = null;
  private lastLanIps: string[] = [];
  private lastHitAt: number | null = null;
  private selectedBrand = "protee";
  private ipCopied = false;
  private popoverOpen = false;
  private resetting = false;
  private feedback: ResetFeedback = null;

  private unsubLocale: (() => void) | null = null;
  private unsubOffset: (() => void) | null = null;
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
    const rawState: ReadySignalState = this.preview ?? (offline ? "offline" : this.online && this.ballReady ? "ready" : "idle");
    const state: ReadySignalState = isKidsMode() && rawState === "offline" ? "idle" : rawState;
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

  private primaryIp(): string {
    return this.lastLanIps[0] ?? "127.0.0.1";
  }

  private computeStatus(
    gs: Signal,
    vx: Signal,
    oc: ConnectorHealth | null,
    e6: ConnectorHealth | null,
    pl: ConnectorHealth | null,
  ): {
    state: BadgeState;
    badgeText: string;
    statusPillText: string;
    deviceText: string;
  } {
    const isOffline = !this.online && gs === "offline" && vx === "offline" && !oc && !e6 && !pl;

    if (isOffline) {
      return {
        state: "offline",
        badgeText: t("hw.badgeOffline"),
        statusPillText: t("hw.statusOffline"),
        deviceText: t("hw.none"),
      };
    }

    const ocClients = connectorClientCount(oc);
    const e6Clients = connectorClientCount(e6);
    const plClients = connectorClientCount(pl);
    const ocConnected = Boolean(oc && (oc.connected === true || ocClients > 0));
    const e6Connected = Boolean(e6 && (e6.connected === true || e6Clients > 0));
    const plConnected = Boolean(pl && (pl.connected === true || plClients > 0));

    if (plConnected || ocConnected || e6Connected) {
      const devices = [...(pl?.connectedDevices ?? []), ...(oc?.connectedDevices ?? []), ...(e6?.connectedDevices ?? [])];
      const namedDevice =
        devices.find((d) => d && d !== "Open Connect" && d !== "E6 Connect" && d !== "ProTee Link") ??
        devices[0] ??
        null;
      const badgeText =
        namedDevice && namedDevice !== "Open Connect" && namedDevice !== "E6 Connect"
          ? t("hw.badgeConnectedDevice", { device: namedDevice })
          : t("hw.badgeConnectedGeneric");
      return {
        state: "connected",
        badgeText,
        statusPillText: t("hw.statusConnected"),
        deviceText: namedDevice ?? (plConnected ? "ProTee VX" : e6Connected ? "E6 Connect" : "Open Connect"),
      };
    }

    // A ball lying still writes nothing to the VX log, so the signal goes quiet after a minute while
    // the ball is still ready: the badge must not say "waiting" next to "ready to hit".
    const vxBallReady = vx === "waiting" && this.ballReady;
    if (vx === "active" || vxBallReady || gs === "active") {
      const device = vx === "active" || vxBallReady ? "ProTee VX" : "GSPro";
      return {
        state: "connected",
        badgeText: t("hw.badgeConnectedDevice", { device }),
        statusPillText: t("hw.statusPassive"),
        deviceText: device,
      };
    }

    const isPassiveBusy = oc?.reason === "port_in_use" && !e6?.listening;
    return {
      state: "waiting",
      badgeText: t("hw.badgeWaiting"),
      statusPillText: isPassiveBusy ? t("hw.statusPassive") : t("hw.statusWaiting"),
      deviceText: t("hw.none"),
    };
  }

  private renderGuide(): void {
    const brand = BRAND_GUIDES.find((b) => b.id === this.selectedBrand) ?? BRAND_GUIDES[0]!;
    const ip = this.primaryIp();
    const ocPort = this.lastOc?.port ?? 921;
    const e6Port = this.lastE6?.port ?? 2483;
    this.setupTitle.textContent = t("hw.setupTitle");
    this.brandSelect.setAttribute("aria-label", t("hw.setupAria"));
    this.guideText.textContent = t(brand.guideKey, { ip, ocPort, e6Port });
  }

  private renderBallOffset(): void {
    const cm = getBallOffsetCm();
    this.offsetTitleEl.textContent = t("hw.offsetTitle");
    this.offsetValEl.textContent =
      cm === 0
        ? t("hw.offsetCentered")
        : cm > 0
          ? t("hw.offsetRight", { cm })
          : t("hw.offsetLeft", { cm: Math.abs(cm) });
    this.offsetValEl.dataset.active = cm === 0 ? "false" : "true";
    this.offsetLeftTag.textContent = t("hw.offsetLeftShort");
    this.offsetRightTag.textContent = t("hw.offsetRightShort");
    this.offsetSlider.value = String(cm);
    this.offsetSlider.setAttribute("aria-label", t("hw.offsetAria"));
    this.offsetHintEl.textContent = t("hw.offsetHint");
    this.widthTitleEl.textContent = t("hw.screenWidth");
    this.widthValEl.textContent = getScreenWidthM().toFixed(1).replace(".", L(",", ".")) + " m";

    // Map [-60, +60] cm smoothly onto [10%, 90%] of the preview screen bar
    const span = BALL_OFFSET_MAX_CM - BALL_OFFSET_MIN_CM;
    const pct = 10 + ((cm - BALL_OFFSET_MIN_CM) / span) * 80;
    this.offsetDotEl.style.left = pct.toFixed(2) + "%";
    this.offsetDotEl.dataset.active = cm === 0 ? "false" : "true";

    for (const preset of this.offsetPresetBtns) {
      preset.el.dataset.active = preset.cm === cm ? "true" : "false";
    }

    if (cm === 0) {
      this.badgeOffset.hidden = true;
      this.badgeOffset.textContent = "";
    } else {
      this.badgeOffset.hidden = false;
      this.badgeOffset.textContent = (cm > 0 ? "+" : "") + cm + " cm";
    }
  }

  private display(
    gs: Signal,
    vx: Signal,
    oc: ConnectorHealth | null,
    e6: ConnectorHealth | null,
    lastHitAt?: number | null,
    pl: ConnectorHealth | null = this.lastPl,
  ): void {
    this.lastGs = gs;
    this.lastVx = vx;
    this.lastOc = oc;
    this.lastE6 = e6;
    this.lastPl = pl;
    if (lastHitAt !== undefined) this.lastHitAt = lastHitAt;

    const info = this.computeStatus(gs, vx, oc, e6, pl);

    this.panel.dataset.state = info.state;
    this.badgeBtn.dataset.state = info.state;
    this.badgeIcon.textContent = info.state === "connected" ? "✓" : "";
    this.badgeLabel.textContent = info.badgeText;
    const isDebug = typeof location !== "undefined" && new URLSearchParams(location.search).get("debug") === "1";
    this.badgeBtn.style.display = info.state === "connected" || isDebug ? "" : "none";
    this.badgeBtn.title = info.badgeText;
    this.badgeBtn.setAttribute("aria-label", t("hw.badgeAria") + ": " + info.badgeText);

    this.popTitle.textContent = t("hw.popoverTitle");
    this.popHeaderStatus.dataset.state = info.state;
    this.popHeaderStatus.textContent = info.statusPillText;

    this.popDeviceLabel.textContent = t("hw.rowDevice");
    this.popDeviceVal.textContent = info.deviceText;

    const plRow = formatLinkRow(pl);
    this.popPlLabel.textContent = t("hw.rowProteeLink");
    this.popPlVal.textContent = info.state === "offline" ? t("hw.clientsOffline") : plRow.text;
    this.popPlVal.dataset.tone = info.state === "offline" ? "off" : plRow.tone;

    const ocRow = formatPortRow(oc, 921);
    this.popOcLabel.textContent = t("hw.rowOpenConnect");
    this.popOcVal.textContent = info.state === "offline" ? t("hw.clientsOffline") : ocRow.text;
    this.popOcVal.dataset.tone = info.state === "offline" ? "off" : ocRow.tone;

    const e6Row = formatPortRow(e6, 2483);
    this.popE6Label.textContent = t("hw.rowE6Connect");
    this.popE6Val.textContent = info.state === "offline" ? "—" : e6Row.text;
    this.popE6Val.dataset.tone = info.state === "offline" ? "off" : e6Row.tone;

    const ip = this.primaryIp();
    this.popIpLabel.textContent = t("hw.rowLanIp");
    this.popIpVal.textContent = ip;
    this.copyIpBtn.textContent = this.ipCopied ? t("hw.copiedIp") : t("hw.copyIp");
    this.copyIpBtn.dataset.copied = this.ipCopied ? "true" : "false";

    this.popShotLabel.textContent = t("hw.rowLastShot");
    this.popShotVal.textContent = formatClock(maxTimestamp(pl?.lastShotAt, oc?.lastShotAt, e6?.lastShotAt, this.lastHitAt));
    this.popHbLabel.textContent = t("hw.rowHeartbeat");
    this.popHbVal.textContent = formatClock(maxTimestamp(pl?.lastHeartbeatAt, oc?.lastHeartbeatAt, e6?.lastHeartbeatAt));

    this.renderBallOffset();
    this.renderGuide();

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
    if (Array.isArray(status.lanIps)) {
      this.lastLanIps = status.lanIps.filter((ip): ip is string => typeof ip === "string" && ip.length > 0);
    }
    const ballReady = Boolean(
      status.ballReady || status.openConnect?.ballDetected || status.e6Connect?.ballDetected || status.proteeLink?.ballDetected,
    );
    this.setBallReady(ballReady);
    this.display(
      status.gspro ?? (status.primedRound ? "waiting" : "missing"),
      status.vx ?? (status.logPrimed ? "waiting" : "missing"),
      status.openConnect ?? null,
      status.e6Connect ?? null,
      status.lastHitAt ?? null,
      status.proteeLink ?? null,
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
        this.display(this.lastGs, this.lastVx, this.lastOc, this.lastE6, this.lastHitAt, this.lastPl);
      }, 5000);
    }
    this.display(this.lastGs, this.lastVx, this.lastOc, this.lastE6, this.lastHitAt, this.lastPl);
  }

  private async copyLanIp(): Promise<void> {
    const ip = this.primaryIp();
    try {
      if (navigator.clipboard && typeof navigator.clipboard.writeText === "function") {
        await navigator.clipboard.writeText(ip);
      } else {
        const ta = document.createElement("textarea");
        ta.value = ip;
        ta.style.position = "fixed";
        ta.style.opacity = "0";
        document.body.append(ta);
        ta.select();
        document.execCommand("copy");
        ta.remove();
      }
      this.ipCopied = true;
      window.clearTimeout(this.copyTimer);
      this.copyTimer = window.setTimeout(() => {
        this.ipCopied = false;
        this.display(this.lastGs, this.lastVx, this.lastOc, this.lastE6, this.lastHitAt, this.lastPl);
      }, 1800);
      this.display(this.lastGs, this.lastVx, this.lastOc, this.lastE6, this.lastHitAt, this.lastPl);
    } catch {
      // Clipboard blocked in non-secure context; ignore silently
    }
  }

  private async resetConnection(): Promise<void> {
    if (this.resetting) return;
    this.resetting = true;
    this.setFeedback(null);
    try {
      const response = await fetch(OBSERVER_ORIGIN + "/launch-monitor/reset", {
        method: "POST",
        cache: "no-store",
        signal: AbortSignal.timeout(4000),
      });
      if (!response.ok) throw new Error("HTTP " + response.status);
      const data = (await response.json()) as {
        ok?: boolean;
        openConnect?: ConnectorHealth;
        e6Connect?: ConnectorHealth;
        health?: Health;
      };
      this.resetting = false;
      if (data.health) {
        this.applyHealth(data.health);
      }
      const ocPort = data.openConnect?.port ?? this.lastOc?.port ?? 921;
      const e6Port = data.e6Connect?.port ?? this.lastE6?.port ?? 2483;
      if (data.ok) {
        this.setFeedback({
          tone: "ok",
          text:
            data.openConnect?.listening && data.e6Connect?.listening
              ? t("hw.resetOkDual", { ocPort, e6Port })
              : t("hw.resetOk", { port: data.openConnect?.listening ? ocPort : e6Port }),
        });
      } else if (data.openConnect?.reason === "port_in_use") {
        this.setFeedback({ tone: "warn", text: t("hw.resetBusy", { port: ocPort }) });
      } else {
        this.setFeedback({ tone: "error", text: t("hw.resetFail") });
      }
    } catch {
      this.resetting = false;
      this.display("offline", "offline", null, null, this.lastHitAt);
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
    this.badgeOffset.className = "sim-status-offset";
    this.badgeOffset.hidden = true;
    this.badgeBtn.append(this.badgeIcon, this.badgeLabel, this.badgeOffset);

    this.popover.className = "sim-popover";
    this.popover.setAttribute("role", "dialog");
    this.popover.setAttribute("aria-label", t("hw.popoverTitle"));
    this.popover.hidden = true;

    const header = document.createElement("div");
    header.className = "sim-popover-head";
    this.popTitle.className = "sim-popover-title";
    this.popHeaderStatus.className = "sim-popover-pill";
    header.append(this.popTitle, this.popHeaderStatus);

    this.popIpWrap.className = "sim-popover-ip-wrap";
    this.popIpVal.className = "sim-popover-ip";
    this.copyIpBtn.type = "button";
    this.copyIpBtn.className = "sim-popover-copy";
    this.copyIpBtn.addEventListener("click", (ev) => {
      ev.stopPropagation();
      void this.copyLanIp();
    });
    this.popIpWrap.append(this.popIpVal, this.copyIpBtn);

    const grid = document.createElement("div");
    grid.className = "sim-popover-grid";
    for (const [labelEl, valEl] of [
      [this.popDeviceLabel, this.popDeviceVal],
      [this.popPlLabel, this.popPlVal],
      [this.popOcLabel, this.popOcVal],
      [this.popE6Label, this.popE6Val],
      [this.popIpLabel, this.popIpWrap],
      [this.popShotLabel, this.popShotVal],
      [this.popHbLabel, this.popHbVal],
    ] as const) {
      labelEl.className = "sim-popover-k";
      if (valEl !== this.popIpWrap) valEl.className = "sim-popover-v";
      grid.append(labelEl, valEl);
    }

    const setupBox = document.createElement("div");
    setupBox.className = "sim-popover-setup";

    const setupHead = document.createElement("div");
    setupHead.className = "sim-popover-setup-head";
    this.setupTitle.className = "sim-popover-setup-title";

    this.brandSelect.className = "sim-popover-brand";
    for (const b of BRAND_GUIDES) {
      const opt = document.createElement("option");
      opt.value = b.id;
      opt.textContent = b.label;
      this.brandSelect.append(opt);
    }
    this.brandSelect.value = this.selectedBrand;
    this.brandSelect.addEventListener("change", (ev) => {
      ev.stopPropagation();
      this.selectedBrand = this.brandSelect.value;
      this.renderGuide();
    });

    setupHead.append(this.setupTitle, this.brandSelect);
    this.guideText.className = "sim-popover-guide";
    setupBox.append(setupHead, this.guideText);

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

    const offsetBox = document.createElement("div");
    offsetBox.className = "sim-offset-box";
    offsetBox.dataset.ballOffset = "1";

    const offsetHead = document.createElement("div");
    offsetHead.className = "sim-offset-head";
    this.offsetTitleEl.className = "sim-offset-title";
    this.offsetValEl.className = "sim-offset-val";
    offsetHead.append(this.offsetTitleEl, this.offsetValEl);

    const preview = document.createElement("div");
    preview.className = "sim-offset-preview";
    preview.setAttribute("aria-hidden", "true");
    this.offsetLeftTag.className = "sim-offset-edge";
    const track = document.createElement("div");
    track.className = "sim-offset-track";
    const centerTick = document.createElement("span");
    centerTick.className = "sim-offset-center";
    this.offsetDotEl.className = "sim-offset-dot";
    track.append(centerTick, this.offsetDotEl);
    this.offsetRightTag.className = "sim-offset-edge";
    preview.append(this.offsetLeftTag, track, this.offsetRightTag);

    const ctrlRow = document.createElement("div");
    ctrlRow.className = "sim-offset-controls";

    const mkStepBtn = (delta: number, label: string, step = (d: number) => void setBallOffsetCm(getBallOffsetCm() + d)) => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "sim-offset-step";
      btn.textContent = label;
      btn.addEventListener("click", (ev) => {
        ev.stopPropagation();
        step(delta);
      });
      return btn;
    };

    this.offsetSlider.type = "range";
    this.offsetSlider.className = "sim-offset-slider";
    this.offsetSlider.min = String(BALL_OFFSET_MIN_CM);
    this.offsetSlider.max = String(BALL_OFFSET_MAX_CM);
    this.offsetSlider.step = "1";
    this.offsetSlider.value = String(getBallOffsetCm());
    this.offsetSlider.addEventListener("input", (ev) => {
      ev.stopPropagation();
      setBallOffsetCm(Number(this.offsetSlider.value));
    });

    ctrlRow.append(
      mkStepBtn(-5, "-5"),
      mkStepBtn(-1, "-1"),
      this.offsetSlider,
      mkStepBtn(1, "+1"),
      mkStepBtn(5, "+5"),
    );

    const presetsRow = document.createElement("div");
    presetsRow.className = "sim-offset-presets";
    this.offsetPresetBtns.length = 0;
    for (const cm of [-20, 0, 20]) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "sim-offset-preset";
      btn.textContent = (cm > 0 ? "+" : "") + cm + " cm";
      btn.addEventListener("click", (ev) => {
        ev.stopPropagation();
        setBallOffsetCm(cm);
      });
      this.offsetPresetBtns.push({ cm, el: btn });
      presetsRow.append(btn);
    }

    // how wide the picture is: the offset is a share of it
    const widthRow = document.createElement("div");
    widthRow.className = "sim-offset-width";
    this.widthTitleEl.className = "sim-offset-width-title";
    this.widthValEl.className = "sim-offset-val";
    const widen = (d: number) => void setScreenWidthM(getScreenWidthM() + d);
    widthRow.append(this.widthTitleEl, mkStepBtn(-0.1, "\u2212", widen), this.widthValEl, mkStepBtn(0.1, "+", widen));

    this.offsetHintEl.className = "sim-offset-hint";
    offsetBox.append(offsetHead, preview, ctrlRow, presetsRow, widthRow, this.offsetHintEl);

    this.popover.append(header, grid, offsetBox, setupBox, this.resetBtn, this.feedbackEl);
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
      this.display("offline", "offline", null, null, this.lastHitAt);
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
    this.display("offline", "offline", null, null, null);
    this.renderSignal();
    this.unsubLocale = onLocaleChange(() => {
      this.display(this.lastGs, this.lastVx, this.lastOc, this.lastE6, this.lastHitAt, this.lastPl);
      this.renderSignal();
    });
    this.unsubOffset = onBallOffsetChange(() => {
      this.renderBallOffset();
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
      this.display("offline", "offline", null, null, this.lastHitAt);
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
          spinAxisDeg: data.spinAxisDeg ?? undefined,
          attackAngleDeg: data.attackAngleDeg ?? undefined,
          carryDistanceM: data.carryDistanceM ?? undefined,
          dynamicLoftDeg: data.dynamicLoftDeg ?? undefined,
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
    this.unsubOffset?.();
    this.unsubOffset = null;
    window.clearInterval(this.timer);
    window.clearTimeout(this.feedbackTimer);
    window.clearTimeout(this.copyTimer);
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
