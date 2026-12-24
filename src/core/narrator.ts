// ============================================================================
// The narrator: a voice that reacts to what the players do. A line is said
// only as a recorded clip (public/voice/, see core/voiceLines.ts). With no clip
// it is not said at all: a good voice or none, never the browser's own
// synthetic one (the game shows everything it says as text as well).
//
// One voice at a time: a line that comes while another is being said is
// dropped, unless it is urgent (a new sticker, a new rank), in which case it
// waits its turn - one waiting line at most, the latest. The same line is not
// said again inside REPEAT_GAP_MS. Short lines only; nothing loops.
//
// The timing and the choice of take are plain logic with the clock and the
// playing of a clip passed in, so they are tested under Node.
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
  /** Plays a recorded clip (a path under public/voice/); calls `failed` if it cannot be played (the line is then not said). */
  playClip?: (path: string, failed: () => void) => void;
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

  /** Fetches the list of recorded clips; without one the narrator is silent. */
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

  /** The takes of a line that have a recorded clip, in the language of the game. */
  private recorded(id: VoiceLineId, locale: VoiceLocale): number[] {
    const takes: number[] = [];
    for (let take = 0; take < VOICE_LINES[id][locale].length; take++) if (clipFor(this.manifest, locale, id, take)) takes.push(take);
    return takes;
  }

  /**
   * Say a line. Returns true when it is being said now or will be once the current line is over;
   * false when it is not said (no recorded clip for it, sound off, another line being said).
   * @param urgent worth waiting for: said after the line being said now instead of being dropped
   */
  say(id: VoiceLineId, urgent = false): boolean {
    if (!this.enabled || this.deps.isMuted()) return false;
    if (this.recorded(id, this.deps.locale()).length === 0) return false;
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
    const recorded = this.recorded(id, locale);
    // the language changed while the line waited, and this one has no clips: not said
    if (recorded.length === 0) return;
    // the next recorded take round, so the same sentence is not heard twice running
    const last = this.lastTake.get(id) ?? -1;
    const take = recorded.find((t) => t > last) ?? recorded[0];
    this.lastTake.set(id, take);
    this.lastSaid.set(id, now);
    const until = now + estimateMs(VOICE_LINES[id][locale][take]) + GAP_MS;
    this.busyUntil = until;
    const clip = clipFor(this.manifest, locale, id, take) as string;
    // a clip that cannot be played is silence: the next line need not wait for it
    this.deps.playClip(clip, () => {
      if (this.busyUntil === until) this.busyUntil = this.deps.now();
    });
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
