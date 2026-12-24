// ============================================================================
// The narrator: a voice that reacts to what the players do. A line is a
// recorded clip when there is one (public/voice/, see core/voiceLines.ts) and
// otherwise the browser's own voice for the language; with neither it is not
// said (the game shows everything it says as text as well).
//
// One voice at a time: a line that comes while another is being said is
// dropped, unless it is urgent (a new sticker, a new rank), in which case it
// waits its turn - one waiting line at most, the latest. The same line is not
// said again inside REPEAT_GAP_MS. Short lines only; nothing loops.
//
// The timing and the choice of take are plain logic with the clock and the two
// ways of making sound passed in, so they are tested under Node.
// ============================================================================
import { clipFor, VOICE_LINES, type VoiceLineId, type VoiceLocale, type VoiceManifest } from "./voiceLines";

/** A breath between two lines (ms). */
const GAP_MS = 350;
/** The same line (whatever the take) is not said twice inside this (ms). */
const REPEAT_GAP_MS = 9000;
/** How long a line is taken to last: a recorded clip reports its own length once it is loaded. */
const estimateMs = (text: string): number => 500 + text.length * 70;

export type NarratorDeps = {
  isMuted: () => boolean;
  locale: () => VoiceLocale;
  now?: () => number;
  /** Plays a recorded clip (a path under public/voice/); calls `failed` if it cannot be played. */
  playClip?: (path: string, failed: () => void) => void;
  /** Speaks a line with the browser's own voice. */
  speak?: (text: string, locale: VoiceLocale) => void;
  /** Runs `fn` after `ms` (the page's timer; tests pass their own). */
  later?: (fn: () => void, ms: number) => void;
};

export class Narrator {
  private manifest: VoiceManifest | null = null;
  private busyUntil = 0;
  private readonly lastSaid = new Map<VoiceLineId, number>();
  private readonly lastTake = new Map<VoiceLineId, number>();
  private waiting: VoiceLineId | null = null;
  private enabled = true;
  private readonly deps: Required<NarratorDeps>;

  constructor(deps: NarratorDeps) {
    this.deps = {
      now: () => Date.now(),
      playClip: defaultPlayClip,
      speak: () => {},
      later: (fn, ms) => void setTimeout(fn, ms),
      ...deps,
    };
    try {
      if (typeof window !== "undefined" && window.localStorage) this.enabled = window.localStorage.getItem("swingworld.narrator") !== "off";
    } catch {
      // ignore storage restrictions
    }
  }

  /** The clips there are (public/voice/manifest.json, or what a test hands in). */
  setManifest(manifest: VoiceManifest | null): void {
    this.manifest = manifest;
  }

  /** Fetches the list of recorded clips; without one every line is spoken by the browser's voice. */
  async loadManifest(url = "voice/manifest.json"): Promise<void> {
    try {
      if (typeof fetch !== "function") return;
      const res = await fetch(url, { cache: "no-cache" });
      if (!res.ok) return;
      const json = (await res.json()) as unknown;
      if (json && typeof json === "object") this.manifest = json as VoiceManifest;
    } catch {
      // no manifest: the browser's voice
    }
  }

  isEnabled(): boolean {
    return this.enabled;
  }

  setEnabled(on: boolean): void {
    this.enabled = on;
    if (!on) this.waiting = null;
    try {
      if (typeof window !== "undefined" && window.localStorage) window.localStorage.setItem("swingworld.narrator", on ? "on" : "off");
    } catch {
      // ignore storage restrictions
    }
  }

  /**
   * Say a line. Returns true when it is being said now or will be once the current line is over.
   * @param urgent worth waiting for: said after the line being said now instead of being dropped
   */
  say(id: VoiceLineId, urgent = false): boolean {
    if (!this.enabled || this.deps.isMuted()) return false;
    const now = this.deps.now();
    const last = this.lastSaid.get(id);
    if (last !== undefined && now - last < REPEAT_GAP_MS) return false;
    if (now < this.busyUntil) {
      if (!urgent) return false;
      const first = this.waiting === null;
      this.waiting = id;
      if (first) this.deps.later(() => this.sayWaiting(), this.busyUntil - now);
      return true;
    }
    this.start(id, now);
    return true;
  }

  private sayWaiting(): void {
    const id = this.waiting;
    this.waiting = null;
    if (id === null || !this.enabled || this.deps.isMuted()) return;
    const now = this.deps.now();
    if (now < this.busyUntil) {
      // the line before ran longer than it was taken to: wait it out
      this.waiting = id;
      this.deps.later(() => this.sayWaiting(), this.busyUntil - now);
      return;
    }
    this.start(id, now);
  }

  private start(id: VoiceLineId, now: number): void {
    const locale = this.deps.locale();
    const takes = VOICE_LINES[id][locale];
    // the next take round, so the same sentence is not heard twice running
    const take = ((this.lastTake.get(id) ?? -1) + 1) % takes.length;
    this.lastTake.set(id, take);
    this.lastSaid.set(id, now);
    const text = takes[take];
    this.busyUntil = now + estimateMs(text) + GAP_MS;
    const clip = clipFor(this.manifest, locale, id, take);
    if (clip) this.deps.playClip(clip, () => this.deps.speak(text, locale));
    else this.deps.speak(text, locale);
  }
}

function defaultPlayClip(path: string, failed: () => void): void {
  try {
    if (typeof Audio === "undefined") return failed();
    const audio = new Audio("voice/" + path);
    audio.volume = 0.95;
    let done = false;
    const fail = () => {
      if (done) return;
      done = true;
      failed();
    };
    audio.addEventListener("error", fail, { once: true });
    void audio.play().catch(fail);
  } catch {
    failed();
  }
}
