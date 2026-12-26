import { L } from "../i18n/index";
import type { HqSource } from "../modes/fantasy/course/hq/hqHole";

// ============================================================================
// Default or HQ: who draws a golf course. Default is this page (three.js). HQ is
// Swingworld HQ, an Unreal program on the same computer. The game itself always
// runs here: HQ is told where the ball and the camera are, and draws. Should HQ
// be missing, fail or be closed, this page simply draws again.
// ============================================================================

export type GraphicsChoice = "default" | "hq";

const ORIGIN = "http://127.0.0.1:8787";
const STORAGE_KEY = "swingworld.graphics";
/** The courses HQ draws. */
const HQ_COURSES: readonly string[] = ["autumn-ridge", "cliff-coast", "old-heath"];
/** HQ has this long to come up (s): the first start compiles its shaders. */
const START_LIMIT_S = 240;
/** The curtain never stays longer than this (s), whatever HQ does (the first start compiles shaders). */
const CURTAIN_LIMIT_S = 240;
/** Keys HQ passes on to the game. */
const KEYS = new Set(["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown", " ", "Enter", "1", "2", "3", "4", "5", "a", "d", "r", "c", "m", "o", "g", "v"]);

/** True when Swingworld is running inside Unreal HQ's embedded Chromium (SWebBrowser). */
export function isHqHost(): boolean {
  try {
    return typeof window !== "undefined" && new URLSearchParams(window.location.search).get("hqHost") === "1";
  } catch {
    return false;
  }
}

let choice: GraphicsChoice = isHqHost() ? "hq" : "default";
try {
  if (typeof window !== "undefined" && window.localStorage?.getItem(STORAGE_KEY) === "hq") choice = "hq";
} catch {
  // storage is optional
}
let installed: boolean | null = isHqHost() ? true : null;

/** Launch the Unreal HQ window hosting this Swingworld web app (?hqHost=1). */
export async function launchHqWindow(): Promise<boolean> {
  try {
    const webUrl = `${window.location.origin}/?hqHost=1`;
    const res = await fetch(`${ORIGIN}/hq/start?webUrl=${encodeURIComponent(webUrl)}`, { method: "POST" });
    return res.ok;
  } catch {
    return false;
  }
}

/** Toggle native fullscreen on the Unreal HQ window (when running inside ?hqHost=1). */
export async function toggleHqFullscreen(): Promise<boolean> {
  try {
    const res = await fetch(`${ORIGIN}/hq/fullscreen`, { method: "POST" });
    return res.ok;
  } catch {
    return false;
  }
}

/** Close the Unreal HQ window. */
export async function stopHqWindow(): Promise<void> {
  try {
    await fetch(`${ORIGIN}/hq/stop`, { method: "POST" });
  } catch {
    // ignore
  }
}

export function hqDraws(courseId: string): boolean {
  return HQ_COURSES.includes(courseId);
}

/** null until the computer has been asked. */
export function hqInstalled(): boolean | null {
  return installed;
}

/** What is asked for, and can be had. */
export function getGraphics(): GraphicsChoice {
  return choice === "hq" && installed === true ? "hq" : "default";
}

export function setGraphics(next: GraphicsChoice): void {
  choice = next === "hq" ? "hq" : "default";
  try {
    window.localStorage.setItem(STORAGE_KEY, choice);
  } catch {
    // storage is optional
  }
}

/** Ask the local server whether there is an HQ program. */
export async function lookForHq(): Promise<boolean> {
  try {
    const res = await fetch(`${ORIGIN}/hq/status`, { signal: AbortSignal.timeout(1500) });
    installed = res.ok && ((await res.json()) as { installed?: boolean }).installed === true;
  } catch {
    installed = false;
  }
  return installed;
}

type Phase = "off" | "starting" | "showing";

export class HqLink {
  private phase: Phase = "off";
  private socket: WebSocket | null = null;
  private connected = false;
  private sentKey = "";
  private shownKey = "";
  private since = 0;
  /** The game HQ was turned off for (Esc, an error, the end of the round): not started again for it. */
  private declined: HqSource | null = null;
  private source: HqSource | null = null;
  /** HQ was closed because the round ended: a new round in the same game may start it again. */
  private roundEnded = false;
  private clock: Worker | null = null;
  private note: HTMLDivElement | null = null;
  private noteTimer = 0;
  /** The loading curtain over an HQ hole that is not settled yet (hosted in Unreal only). */
  private curtain: HTMLDivElement | null = null;
  private curtainUp = false;
  private curtainSince = 0;
  private curtainKey = "";
  private revealQueued = false;
  private revealToken = 0;
  private curtainHideTimer = 0;
  private readonly step: () => void;

  /** `step`: play one frame. Called when the browser has stopped asking for them, as it does for a page behind another window. */
  constructor(step: () => void) {
    this.step = step;
  }

  /** True while HQ has the picture: this page need not draw. */
  get showing(): boolean {
    return this.phase === "showing";
  }

  /** True while the HQ loading curtain covers the picture (up, not yet fading). */
  get curtainCovering(): boolean {
    return this.curtainUp;
  }

  /** Once a frame, with the game being played. */
  tick(source: HqSource | null): void {
    if (this.source !== source) {
      if (this.phase !== "off") this.end();
      this.source = source;
      this.declined = null;
    }
    if (!source) {
      this.dropCurtain();
      return;
    }
    if (this.declined === source) {
      if (!this.roundEnded || source.hqFrame().over) {
        this.dropCurtain();
        return;
      }
      this.declined = null;
    }
    this.roundEnded = false;
    if (this.phase === "off") {
      if (getGraphics() !== "hq" || source.hqKey() === null || source.hqFrame().over) {
        this.dropCurtain();
        return;
      }
      this.begin();
    }
    const key = source.hqKey();
    // A look HQ does not draw (Tecknat, Block) only pauses HQ: switching back to Sommar or Höst
    // must hand the picture to Unreal again. Giving up here marked the round as declined, so
    // after BYT STIL every later hole stayed in Three.js.
    if (key === null) {
      if (this.phase !== "off") this.end();
      this.dropCurtain();
      return;
    }
    // Cover the picture from the very first frame of an HQ hole until Unreal says it is settled.
    if (isHqHost() && !(this.phase === "showing" && this.shownKey === key)) this.raiseCurtain(key);
    else if (isHqHost() && this.curtainUp && this.shownKey === key) this.revealCurtain();
    if (this.curtainUp && (performance.now() - this.curtainSince) / 1000 > CURTAIN_LIMIT_S) this.dropCurtain();
    if (this.phase === "starting" && (performance.now() - this.since) / 1000 > START_LIMIT_S) {
      return this.giveUp(L("HQ kom inte igång. Du spelar i Default.", "HQ did not start. You are playing in Default."));
    }
    if (!this.connected) return;
    if (key !== this.sentKey) {
      this.sentKey = key;
      const body = source.hqHole();
      void fetch(`${ORIGIN}/hq/hole?key=${encodeURIComponent(key)}`, { method: "POST", body }).catch(() => {
        this.sentKey = "";
      });
    }
    const frame = source.hqFrame();
    if (frame.over) {
      this.giveUp(null);
      this.roundEnded = true;
      return;
    }
    if (this.shownKey === key) this.send({ type: "frame", ...frame });
  }

  /** HQ is closed (or cleared when hosted inside Unreal) and this page draws again. */
  end(): void {
    if (this.phase === "off") return;
    this.phase = "off";
    this.connected = false;
    this.sentKey = "";
    this.shownKey = "";
    this.setOverlayActive(false);
    this.dropCurtain();
    this.clock?.terminate();
    this.clock = null;
    this.showNote(null);
    const socket = this.socket;
    this.socket = null;
    if (socket) socket.onclose = socket.onmessage = null;
    if (isHqHost()) {
      // Inside Unreal's embedded browser: keep Unreal open and just clear the 3D hole for the menu!
      if (socket?.readyState === WebSocket.OPEN) {
        try { socket.send('{"type":"clear"}'); } catch { /* ignore */ }
      }
      socket?.close();
    } else {
      // External browser: close the separate HQ window.
      void fetch(`${ORIGIN}/hq/stop`, { method: "POST" })
        .catch(() => undefined)
        .finally(() => socket?.close());
    }
  }

  dispose(): void {
    this.end();
    window.clearTimeout(this.noteTimer);
    this.note?.remove();
    this.note = null;
  }

  private giveUp(why: string | null): void {
    this.declined = this.source;
    this.end();
    if (why) this.showNote(why, 7000);
  }

  private setOverlayActive(active: boolean): void {
    if (typeof document === "undefined") return;
    document.documentElement.classList.toggle("hq-overlay-active", active);
    document.body.classList.toggle("hq-overlay-active", active);
  }

  private begin(): void {
    this.phase = "starting";
    this.since = performance.now();
    const hosted = isHqHost();
    if (!hosted) {
      this.showNote(L("HQ startar … du kan spela så länge", "HQ is starting … you can play meanwhile"));
      void launchHqWindow().then((ok) => {
        if (!ok && this.phase === "starting") this.giveUp(L("HQ hittades inte. Du spelar i Default.", "HQ was not found. You are playing in Default."));
      });
    }
    const socket = new WebSocket(`${ORIGIN.replace("http", "ws")}/hq/link?role=game${hosted ? "&host=1" : ""}`);
    this.socket = socket;
    socket.onmessage = (e) => this.hear(String(e.data));
    socket.onclose = () => {
      if (this.socket === socket) this.giveUp(L("Kontakten med HQ bröts. Du spelar i Default.", "HQ was lost. You are playing in Default."));
    };
    if (!hosted) this.startClock();
  }

  private hear(text: string): void {
    let m: { type?: string; connected?: boolean; key?: string; error?: string | null };
    try {
      m = JSON.parse(text);
    } catch {
      return;
    }
    if (m.type === "view") {
      const was = this.connected;
      this.connected = m.connected === true;
      this.sentKey = "";
      this.shownKey = "";
      if (was && !this.connected) this.giveUp(L("HQ stängdes. Du spelar i Default.", "HQ was closed. You are playing in Default."));
    } else if (m.type === "exit") {
      this.giveUp(L("HQ stängdes. Du spelar i Default.", "HQ was closed. You are playing in Default."));
    } else if (m.type === "shown" && m.key === this.sentKey) {
      this.shownKey = this.sentKey;
      this.phase = "showing";
      if (isHqHost()) this.setOverlayActive(true);
      this.showNote(null);
      if (isHqHost()) this.revealCurtain();
    } else if (m.type === "key" && typeof m.key === "string") {
      if (m.key === "Escape") this.giveUp(null);
      else if (KEYS.has(m.key)) {
        for (const type of ["keydown", "keyup"]) window.dispatchEvent(new KeyboardEvent(type, { key: m.key, bubbles: true, cancelable: true }));
      }
    }
  }

  private send(message: unknown): void {
    // (a frame that would have to wait in line is old by the time it arrives)
    if (this.socket?.readyState === WebSocket.OPEN && this.socket.bufferedAmount < 16384) this.socket.send(JSON.stringify(message));
  }

  /** HQ covers this window, and a covered page gets no animation frames: a worker's timer goes on ticking. */
  private startClock(): void {
    try {
      const url = URL.createObjectURL(new Blob(["setInterval(() => postMessage(0), 1000 / 60)"], { type: "text/javascript" }));
      this.clock = new Worker(url);
      this.clock.onmessage = () => this.step();
      URL.revokeObjectURL(url);
    } catch {
      this.clock = null;
    }
  }

  /**
   * The loading curtain: a warm, bright cover over the whole window while Unreal builds and settles
   * a hole, so neither the Three.js course, an empty Unreal scene nor a half-lit hole is ever seen.
   */
  private raiseCurtain(key: string): void {
    if (typeof document === "undefined") return;
    if (this.curtainUp && this.curtainKey === key) return;
    this.curtainKey = key;
    this.revealToken++;
    this.revealQueued = false;
    window.clearTimeout(this.curtainHideTimer);
    if (!this.curtain) {
      const el = document.createElement("div");
      el.className = "hq-load-curtain";
      el.dataset.hqCurtain = "1";
      el.setAttribute("aria-live", "polite");
      el.innerHTML =
        '<div class="hq-load-card">' +
        '<div class="hq-load-kicker">SWINGWORLD · UNREAL HQ</div>' +
        `<div class="hq-load-title">${L("Laddar bana…", "Loading course…")}</div>` +
        '<div class="hq-load-bar"><i></i></div>' +
        `<div class="hq-load-step">${L("Bygger hålet och ställer in ljuset …", "Building the hole and setting the light …")}</div>` +
        "</div>";
      document.body.append(el);
      this.curtain = el;
    }
    if (!this.curtainUp) this.curtainSince = performance.now();
    this.curtain.classList.remove("leaving");
    this.curtain.style.display = "flex";
    this.curtainUp = true;
  }

  /** Fade the curtain away once the settled hole, the overlay and the HUD have all had a layout pass. */
  private revealCurtain(): void {
    if (!this.curtainUp || this.revealQueued) return;
    this.revealQueued = true;
    const token = ++this.revealToken;
    const key = this.curtainKey;
    const ready = () =>
      token === this.revealToken &&
      this.curtainUp &&
      this.phase === "showing" &&
      this.shownKey === key &&
      this.sentKey === key &&
      document.documentElement.classList.contains("hq-overlay-active");
    // Three frames: overlay class applied, HUD + pin beacon laid out, then one painted frame.
    requestAnimationFrame(() =>
      requestAnimationFrame(() =>
        requestAnimationFrame(() => {
          if (token !== this.revealToken) return;
          this.revealQueued = false;
          if (!ready() || !this.curtain) return;
          this.curtainUp = false;
          this.curtain.classList.add("leaving");
          const el = this.curtain;
          this.curtainHideTimer = window.setTimeout(() => {
            if (!this.curtainUp) el.style.display = "none";
          }, 240);
        }),
      ),
    );
  }

  /** Take the curtain away at once (menu, a look HQ does not draw, HQ lost, timeout). */
  private dropCurtain(): void {
    this.revealToken++;
    this.revealQueued = false;
    window.clearTimeout(this.curtainHideTimer);
    if (!this.curtainUp && (!this.curtain || this.curtain.style.display === "none")) return;
    this.curtainUp = false;
    this.curtainKey = "";
    if (this.curtain) {
      this.curtain.classList.remove("leaving");
      this.curtain.style.display = "none";
    }
  }

  private showNote(text: string | null, ms = 0): void {
    window.clearTimeout(this.noteTimer);
    if (text === null) {
      if (this.note) this.note.style.display = "none";
      return;
    }
    if (!this.note) {
      this.note = document.createElement("div");
      this.note.dataset.hqNote = "1";
      this.note.style.cssText =
        "position:fixed;left:50%;bottom:22px;transform:translateX(-50%);z-index:9000;padding:10px 18px;border-radius:8px;background:rgba(8,15,30,.86);color:#fff;font:600 15px system-ui,sans-serif;pointer-events:none";
      document.body.append(this.note);
    }
    this.note.textContent = text;
    this.note.style.display = "block";
    if (ms > 0) this.noteTimer = window.setTimeout(() => this.showNote(null), ms);
  }
}
