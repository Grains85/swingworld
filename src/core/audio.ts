import {
  createArenaImpulseResponse,
  createNoiseBuffer,
  createSoftClipCurve,
  type NoiseKind,
} from "./audioDsp";

export type RobotImpactKind = "ice" | "fire" | "water" | "spikes";
export type DartRingKind = "inner-bull" | "outer-bull" | "triple" | "double" | "single" | "miss";
export type GolfClubKind = "driver" | "iron" | "wedge" | "putter";
export type GolfSurfaceKind = "fairway" | "green" | "rough" | "bunker" | "water";

type ScheduledNode = OscillatorNode | AudioBufferSourceNode;

const MAX_ACTIVE_NODES = 110;

function readMuted(): boolean {
  try {
    return typeof window !== "undefined" && !!window.localStorage && window.localStorage.getItem("swingworld.muted") === "1";
  } catch {
    return false;
  }
}

export class GameAudio {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private dryBus: GainNode | null = null;
  private reverbSend: GainNode | null = null;
  private whiteNoiseBuffer: AudioBuffer | null = null;
  private pinkNoiseBuffer: AudioBuffer | null = null;
  private brownNoiseBuffer: AudioBuffer | null = null;
  private activeNodes = new Set<ScheduledNode>();
  private lastTriggerMs = new Map<string, number>();
  private hoofToggle = false;

  unlock(): void {
    const AudioCtx =
      typeof AudioContext !== "undefined"
        ? AudioContext
        : (globalThis as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (typeof AudioCtx === "undefined") return;
    if (!this.ctx || this.ctx.state === "closed") {
      this.ctx = new AudioCtx();
      this.initMasterChain(this.ctx);
    }
    if (this.ctx.state === "suspended") {
      void this.ctx.resume();
    }
  }

  stopAll(): void {
    for (const node of this.activeNodes) {
      try {
        node.stop();
      } catch {
        // already stopped
      }
      try {
        node.disconnect();
      } catch {
        // already disconnected
      }
    }
    this.activeNodes.clear();
  }

  // ---------------------------------------------------------------------------
  // Golf & Ball
  // ---------------------------------------------------------------------------

  hit(power = 0.85): void {
    const ctx = this.ready();
    if (!ctx || !this.canTrigger("hit", 28, 95)) return;
    const p = this.clamp(power, 0.25, 1.35);
    const now = ctx.currentTime;
    const pan = this.microPan(0.08);

    // 1. Crisp titanium/forged club-face transient crack
    this.playNoise(ctx, {
      buffer: "white",
      start: now,
      dur: 0.028,
      gain: 0.17 * p,
      filterType: "bandpass",
      freqStart: this.jitter(3950, 0.06),
      freqEnd: 2200,
      q: 1.5,
      attack: 0.0008,
      pan,
      reverb: 0.26,
    });

    // 2. Resonant clubhead THWACK body
    this.playOsc(ctx, {
      type: "triangle",
      start: now,
      dur: 0.085,
      freqStart: this.jitter(445 * (0.9 + 0.16 * p), 0.05),
      freqEnd: 102,
      gain: 0.18 * p,
      attack: 0.001,
      pan,
      reverb: 0.22,
    });

    // 3. Chest-thumping ball compression sub
    this.playOsc(ctx, {
      type: "sine",
      start: now,
      dur: 0.14,
      freqStart: this.jitter(155, 0.05),
      freqEnd: 48,
      gain: 0.18 * p,
      attack: 0.0015,
      pan: 0,
      reverb: 0.08,
    });

    // 4. Dual titanium driver face ring overtones (subtle metallic shimmer)
    this.playOsc(ctx, {
      type: "sine",
      start: now,
      dur: 0.065,
      freqStart: this.jitter(2150, 0.05),
      freqEnd: 1920,
      gain: 0.038 * p,
      attack: 0.001,
      pan: pan + 0.05,
      reverb: 0.34,
    });
    this.playOsc(ctx, {
      type: "sine",
      start: now,
      dur: 0.045,
      freqStart: this.jitter(4320, 0.05),
      freqEnd: 3900,
      gain: 0.018 * p,
      attack: 0.001,
      pan: pan - 0.05,
      reverb: 0.3,
    });

    // 5. Short turf/mat brush tail
    this.playNoise(ctx, {
      buffer: "pink",
      start: now + 0.004,
      dur: 0.055,
      gain: 0.06 * p,
      filterType: "bandpass",
      freqStart: 1200,
      freqEnd: 520,
      q: 1.1,
      attack: 0.003,
      pan,
      reverb: 0.18,
    });
  }

  whoosh(power = 0.85): void {
    const ctx = this.ready();
    if (!ctx || !this.canTrigger("whoosh", 45, 95)) return;
    const p = this.clamp(power, 0.3, 1.35);
    const now = ctx.currentTime;
    const pan = this.microPan(0.22);

    // 1. Wide Doppler-like airy ball flight sweep
    this.playNoise(ctx, {
      buffer: "pink",
      start: now,
      dur: 0.34,
      gain: 0.105 * p,
      filterType: "bandpass",
      freqStart: this.jitter(620, 0.06),
      freqMid: this.jitter(2350 * (0.85 + 0.22 * p), 0.06),
      freqMidAt: 0.095,
      freqEnd: 410,
      q: 1.35,
      attack: 0.04,
      pan,
      reverb: 0.28,
    });

    // 2. Subtle high-speed dimple air-whistle layer
    this.playNoise(ctx, {
      buffer: "white",
      start: now + 0.02,
      dur: 0.24,
      gain: 0.032 * p,
      filterType: "bandpass",
      freqStart: this.jitter(2900, 0.08),
      freqMid: 4200,
      freqMidAt: 0.075,
      freqEnd: 1650,
      q: 2.8,
      attack: 0.035,
      pan: -pan * 0.6,
      reverb: 0.22,
    });
  }

  bounce(intensity = 0.75): void {
    const ctx = this.ready();
    if (!ctx || !this.canTrigger("bounce", 35, 95)) return;
    const v = this.clamp(intensity, 0.2, 1.25);
    const now = ctx.currentTime;
    const pan = this.microPan(0.25);

    // 1. Earthy turf/fairway sub thud
    this.playOsc(ctx, {
      type: "sine",
      start: now,
      dur: 0.1,
      freqStart: this.jitter(162, 0.07),
      freqEnd: 48,
      gain: 0.14 * v,
      attack: 0.002,
      pan,
      reverb: 0.15,
    });

    // 2. Deep brown-noise soil body
    this.playNoise(ctx, {
      buffer: "brown",
      start: now,
      dur: 0.075,
      gain: 0.09 * v,
      filterType: "lowpass",
      freqStart: this.jitter(420, 0.08),
      freqEnd: 160,
      attack: 0.002,
      pan,
      reverb: 0.16,
    });

    // 3. Crisp grass/turf brush transient
    this.playNoise(ctx, {
      buffer: "pink",
      start: now,
      dur: 0.048,
      gain: 0.06 * v,
      filterType: "bandpass",
      freqStart: this.jitter(1150, 0.1),
      freqEnd: 480,
      q: 1.2,
      attack: 0.0015,
      pan,
      reverb: 0.18,
    });
  }

  // ---------------------------------------------------------------------------
  // Pony & Horse Games
  // ---------------------------------------------------------------------------

  gallop(): void {
    const ctx = this.ready();
    if (!ctx || !this.canTrigger("gallop", 40, 90)) return;
    const now = ctx.currentTime;
    this.hoofToggle = !this.hoofToggle;
    const pitchScale = this.hoofToggle ? 0.96 : 1.13;
    const pan = this.hoofToggle ? -0.18 + this.microPan(0.08) : 0.18 + this.microPan(0.08);

    // 1. Hollow woody/earthen hoof "clip-clop" resonance
    this.playNoise(ctx, {
      buffer: "white",
      start: now,
      dur: 0.042,
      gain: 0.068,
      filterType: "bandpass",
      freqStart: this.jitter(1120 * pitchScale, 0.06),
      freqEnd: 740 * pitchScale,
      q: 4.0,
      attack: 0.001,
      pan,
      reverb: 0.22,
    });

    // 2. Secondary hoof-cup resonance
    this.playNoise(ctx, {
      buffer: "pink",
      start: now + 0.004,
      dur: 0.036,
      gain: 0.052,
      filterType: "bandpass",
      freqStart: this.jitter(540 * pitchScale, 0.07),
      freqEnd: 380 * pitchScale,
      q: 3.2,
      attack: 0.001,
      pan,
      reverb: 0.18,
    });

    // 3. Soft turf hoof thump
    this.playOsc(ctx, {
      type: "sine",
      start: now,
      dur: 0.062,
      freqStart: this.jitter(128 * pitchScale, 0.06),
      freqEnd: 54,
      gain: 0.075,
      attack: 0.002,
      pan,
      reverb: 0.1,
    });
  }

  nicker(): void {
    const ctx = this.ready();
    if (!ctx || !this.canTrigger("nicker", 140, 95)) return;
    const now = ctx.currentTime;
    const base = this.jitter(435, 0.06);
    const pan = this.microPan(0.18);

    // Friendly warm horse whinny with vibrato + dual formant resonance
    const osc = ctx.createOscillator();
    const lfo = ctx.createOscillator();
    const lfoGain = ctx.createGain();
    const formant1 = ctx.createBiquadFilter();
    const formant2 = ctx.createBiquadFilter();
    const voiceGain = ctx.createGain();

    osc.type = "sawtooth";
    osc.frequency.setValueAtTime(base, now);
    osc.frequency.exponentialRampToValueAtTime(base * 1.52, now + 0.11);
    osc.frequency.exponentialRampToValueAtTime(base * 1.24, now + 0.22);
    osc.frequency.exponentialRampToValueAtTime(base * 0.84, now + 0.42);

    lfo.type = "sine";
    lfo.frequency.setValueAtTime(16.5, now);
    lfoGain.gain.setValueAtTime(28, now);
    lfo.connect(lfoGain);
    lfoGain.connect(osc.frequency);

    // Primary vocal-tract formant (F1)
    formant1.type = "bandpass";
    formant1.Q.setValueAtTime(3.2, now);
    formant1.frequency.setValueAtTime(980, now);
    formant1.frequency.exponentialRampToValueAtTime(1750, now + 0.12);
    formant1.frequency.exponentialRampToValueAtTime(840, now + 0.42);

    // Upper nasal formant (F2)
    formant2.type = "bandpass";
    formant2.Q.setValueAtTime(4.0, now);
    formant2.frequency.setValueAtTime(2350, now);
    formant2.frequency.exponentialRampToValueAtTime(3100, now + 0.12);
    formant2.frequency.exponentialRampToValueAtTime(1850, now + 0.42);

    voiceGain.gain.setValueAtTime(0.0001, now);
    voiceGain.gain.linearRampToValueAtTime(0.11, now + 0.035);
    voiceGain.gain.setValueAtTime(0.095, now + 0.18);
    voiceGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.44);

    osc.connect(formant1);
    osc.connect(formant2);
    formant1.connect(voiceGain);
    formant2.connect(voiceGain);
    this.routeToMaster(ctx, voiceGain, { pan, reverb: 0.34 });

    this.trackAndRun(osc, now, now + 0.45);
    this.trackAndRun(lfo, now, now + 0.45);

    // Breathy warm snort layer
    this.playNoise(ctx, {
      buffer: "pink",
      start: now + 0.015,
      dur: 0.28,
      gain: 0.038,
      filterType: "bandpass",
      freqStart: 1450,
      freqEnd: 740,
      q: 1.9,
      attack: 0.025,
      pan,
      reverb: 0.25,
    });
  }

  eat(): void {
    const ctx = this.ready();
    if (!ctx || !this.canTrigger("eat", 90, 95)) return;
    const now = ctx.currentTime;

    // Three staggered crisp apple/carrot CRUNCH bursts
    const bursts = [
      { delay: 0, freq: 2150, gain: 0.11, pan: -0.08 },
      { delay: 0.105, freq: 2680, gain: 0.105, pan: 0.08 },
      { delay: 0.21, freq: 2320, gain: 0.085, pan: -0.04 },
    ];
    for (const b of bursts) {
      const t = now + b.delay;
      // Fibrous crisp snap
      this.playNoise(ctx, {
        buffer: "white",
        start: t,
        dur: 0.068,
        gain: b.gain,
        filterType: "bandpass",
        freqStart: this.jitter(b.freq, 0.08),
        freqEnd: b.freq * 0.6,
        q: 1.35,
        attack: 0.003,
        pan: b.pan,
        reverb: 0.16,
      });
      // Warm mouth-cavity crunch body
      this.playOsc(ctx, {
        type: "triangle",
        start: t,
        dur: 0.05,
        freqStart: this.jitter(370, 0.09),
        freqEnd: 145,
        gain: 0.065,
        attack: 0.002,
        pan: b.pan,
        reverb: 0.12,
      });
    }
  }

  jump(): void {
    const ctx = this.ready();
    if (!ctx || !this.canTrigger("jump", 60, 95)) return;
    const now = ctx.currentTime;

    // 1. Soft turf push-off thump
    this.playOsc(ctx, {
      type: "sine",
      start: now,
      dur: 0.07,
      freqStart: 140,
      freqEnd: 65,
      gain: 0.085,
      attack: 0.002,
      reverb: 0.12,
    });

    // 2. Elastic upward leap sweep
    this.playOsc(ctx, {
      type: "triangle",
      start: now + 0.01,
      dur: 0.21,
      freqStart: this.jitter(230, 0.05),
      freqEnd: this.jitter(660, 0.05),
      gain: 0.1,
      attack: 0.008,
      reverb: 0.26,
    });

    // 3. Airy lift whoosh
    this.playNoise(ctx, {
      buffer: "pink",
      start: now,
      dur: 0.17,
      gain: 0.055,
      filterType: "bandpass",
      freqStart: 880,
      freqEnd: 2650,
      q: 1.5,
      attack: 0.015,
      reverb: 0.24,
    });

    // 4. Sparkling peak chime accent
    this.playOsc(ctx, {
      type: "sine",
      start: now + 0.1,
      dur: 0.18,
      freqStart: this.jitter(880, 0.03),
      gain: 0.052,
      attack: 0.005,
      reverb: 0.36,
    });
  }

  bubble(): void {
    const ctx = this.ready();
    if (!ctx || !this.canTrigger("bubble", 55, 95)) return;
    const now = ctx.currentTime;
    const freqs = [340, 495, 680, 820];
    for (let i = 0; i < freqs.length; i++) {
      const t = now + i * 0.058;
      const f = this.jitter(freqs[i], 0.07);
      const pan = (i % 2 === 0 ? -0.22 : 0.22) + this.microPan(0.1);
      this.playOsc(ctx, {
        type: "sine",
        start: t,
        dur: 0.08,
        freqStart: f,
        freqEnd: f * 1.95,
        gain: 0.062,
        attack: 0.004,
        pan,
        reverb: 0.34,
      });
    }
  }

  /** One bubble bursting: a wet little pop, higher the further into a chain it comes (step 0, 1, 2 ...). */
  bubblePop(step = 0): void {
    const ctx = this.ready();
    if (!ctx || !this.canTrigger("bubblePop", 18, 95)) return;
    const now = ctx.currentTime;
    const semis = [0, 2, 4, 7, 9, 12, 14, 16, 19, 21, 24];
    const note = semis[Math.max(0, Math.min(semis.length - 1, Math.round(step)))];
    const f = this.jitter(392 * Math.pow(2, note / 12), 0.012);
    const pan = this.microPan(0.3);
    this.playOsc(ctx, { type: "sine", start: now, dur: 0.11, freqStart: f, freqEnd: f * 2.05, gain: 0.085, attack: 0.003, pan, reverb: 0.3 });
    this.playOsc(ctx, { type: "triangle", start: now + 0.012, dur: 0.07, freqStart: f * 2, freqEnd: f * 3, gain: 0.03, attack: 0.002, pan, reverb: 0.34 });
    this.playNoise(ctx, { buffer: "white", start: now, dur: 0.022, gain: 0.05, filterType: "bandpass", freqStart: 2600 + note * 90, freqEnd: 1400, q: 1.2, attack: 0.0008, pan, reverb: 0.2 });
  }

  /** A bubble sticking to the others without bursting: a soft, low knock. */
  bubbleStick(): void {
    const ctx = this.ready();
    if (!ctx || !this.canTrigger("bubbleStick", 60, 95)) return;
    const now = ctx.currentTime;
    const pan = this.microPan(0.15);
    this.playOsc(ctx, { type: "sine", start: now, dur: 0.12, freqStart: this.jitter(250, 0.04), freqEnd: 150, gain: 0.11, attack: 0.002, pan, reverb: 0.22 });
    this.playNoise(ctx, { buffer: "white", start: now, dur: 0.03, gain: 0.035, filterType: "lowpass", freqStart: 1500, freqEnd: 500, attack: 0.001, pan, reverb: 0.18 });
  }

  /** A bubble of glass breaking: a bright crack and a scatter of tinkles (strength 0..1). */
  glassBreak(strength = 0.6): void {
    const ctx = this.ready();
    if (!ctx || !this.canTrigger("glassBreak", 28, 95)) return;
    const now = ctx.currentTime;
    const k = this.clamp(strength, 0.1, 1);
    const pan = this.microPan(0.45);
    this.playNoise(ctx, { buffer: "white", start: now, dur: 0.05 + 0.06 * k, gain: 0.05 + 0.07 * k, filterType: "highpass", freqStart: 3200, freqEnd: 5200, q: 0.8, attack: 0.0006, pan, reverb: 0.34 });
    this.playNoise(ctx, { buffer: "white", start: now + 0.004, dur: 0.16, gain: 0.018 + 0.03 * k, filterType: "bandpass", freqStart: 7400, freqEnd: 9000, q: 3.2, attack: 0.001, pan: -pan, reverb: 0.42 });
    const chimes = 2 + Math.round(3 * k);
    for (let i = 0; i < chimes; i++) {
      const f = this.jitter(2300 + Math.random() * 3900, 0.02);
      this.playOsc(ctx, { type: "sine", start: now + 0.012 + i * (0.022 + Math.random() * 0.03), dur: 0.09 + Math.random() * 0.1, freqStart: f, freqEnd: f * 0.985, gain: 0.014 + 0.016 * k, attack: 0.001, pan: this.microPan(0.6), reverb: 0.46 });
    }
  }

  /** One splinter of glass landing on wood: a single small tinkle (strength 0..1). */
  glassTinkle(strength = 0.5): void {
    const ctx = this.ready();
    if (!ctx || !this.canTrigger("glassTinkle", 45, 95)) return;
    const now = ctx.currentTime;
    const f = this.jitter(3000 + Math.random() * 3600, 0.03);
    const k = this.clamp(strength, 0.1, 1);
    this.playOsc(ctx, { type: "sine", start: now, dur: 0.07 + Math.random() * 0.06, freqStart: f, freqEnd: f * 0.98, gain: 0.008 + 0.014 * k, attack: 0.0008, pan: this.microPan(0.7), reverb: 0.4 });
    this.playNoise(ctx, { buffer: "white", start: now, dur: 0.012, gain: 0.01 + 0.012 * k, filterType: "highpass", freqStart: 5200, freqEnd: 6400, attack: 0.0005, pan: this.microPan(0.5), reverb: 0.25 });
  }

  sparkle(): void {
    const ctx = this.ready();
    if (!ctx || !this.canTrigger("sparkle", 65, 95)) return;
    const now = ctx.currentTime;
    // Shimmering stereo celesta/harp arpeggio (C6–E6–G6–B6–C7)
    const notes = [1046.5, 1318.5, 1567.98, 1975.53, 2093.0];
    for (let i = 0; i < notes.length; i++) {
      const t = now + i * 0.046;
      const pan = -0.35 + (i / (notes.length - 1)) * 0.7;
      const f = this.jitter(notes[i], 0.012);
      this.playOsc(ctx, {
        type: "sine",
        start: t,
        dur: 0.32,
        freqStart: f,
        gain: 0.052,
        attack: 0.003,
        pan,
        reverb: 0.52,
      });
      this.playOsc(ctx, {
        type: "triangle",
        start: t,
        dur: 0.16,
        freqStart: f * 2,
        gain: 0.018,
        attack: 0.002,
        pan: -pan * 0.5,
        reverb: 0.45,
      });
    }
  }

  // ---------------------------------------------------------------------------
  // Celebrations & Sports Stadium (Fotboll, Bandy, Hockey, Bowling)
  // ---------------------------------------------------------------------------

  cheer(): void {
    const ctx = this.ready();
    if (!ctx || !this.canTrigger("cheer", 140, 100)) return;
    const now = ctx.currentTime;

    // 1. Wide stereo stadium crowd swell + applause sparkle
    this.playCrowdSwell(ctx, now, 0.85, 0.1);

    // 2. Warm celebratory brass/marimba fanfare arpeggio + shimmering top chord
    const notes = [523.25, 659.25, 783.99, 1046.5, 1318.51];
    notes.forEach((n, idx) => {
      const t = now + idx * 0.072;
      const isPeak = idx >= 3;
      const pan = -0.25 + idx * 0.125;
      this.playFilteredOsc(ctx, {
        type: "triangle",
        start: t,
        dur: isPeak ? 0.48 : 0.2,
        freqStart: n,
        gain: 0.078,
        filterFreq: 3200,
        attack: 0.006,
        pan,
        reverb: 0.44,
      });
      this.playOsc(ctx, {
        type: "sine",
        start: t,
        dur: isPeak ? 0.52 : 0.18,
        freqStart: n * 2,
        gain: 0.028,
        attack: 0.006,
        pan: -pan * 0.6,
        reverb: 0.48,
      });
    });
  }

  goal(): void {
    const ctx = this.ready();
    if (!ctx || !this.canTrigger("goal", 160, 105)) return;
    const now = ctx.currentTime;

    // 1. Massive stereo stadium crowd roar + crisp applause wave
    this.playCrowdSwell(ctx, now, 1.25, 0.155);

    // 2. Authentic brassy arena goal horn (detuned sawtooth power-fifth + sub-octave)
    this.playStadiumHorn(ctx, now, 0.52, 130.81, 0.085); // C3 foundation
    this.playStadiumHorn(ctx, now, 0.5, 261.63, 0.072); // C4 main horn
    this.playStadiumHorn(ctx, now + 0.01, 0.48, 392.0, 0.058); // G4 fifth

    // 3. Jubilant victory brass/bell triad sailing over the crowd
    const triad = [523.25, 659.25, 783.99, 1046.5];
    triad.forEach((n, i) => {
      const t = now + 0.08 + i * 0.082;
      const pan = -0.28 + i * 0.19;
      this.playFilteredOsc(ctx, {
        type: "sawtooth",
        start: t,
        dur: i === triad.length - 1 ? 0.6 : 0.24,
        freqStart: n,
        gain: 0.055,
        filterFreq: 2100,
        attack: 0.012,
        pan,
        reverb: 0.48,
      });
      this.playOsc(ctx, {
        type: "triangle",
        start: t,
        dur: i === triad.length - 1 ? 0.58 : 0.22,
        freqStart: n,
        gain: 0.068,
        attack: 0.008,
        pan: -pan * 0.5,
        reverb: 0.42,
      });
    });
  }

  save(): void {
    const ctx = this.ready();
    if (!ctx || !this.canTrigger("save", 80, 95)) return;
    const now = ctx.currentTime;

    // 1. Heavy leather goalkeeper glove THUMP
    this.playOsc(ctx, {
      type: "sine",
      start: now,
      dur: 0.12,
      freqStart: this.jitter(182, 0.05),
      freqEnd: 56,
      gain: 0.16,
      attack: 0.0015,
      reverb: 0.16,
    });
    this.playNoise(ctx, {
      buffer: "pink",
      start: now,
      dur: 0.07,
      gain: 0.1,
      filterType: "lowpass",
      freqStart: 920,
      freqEnd: 280,
      attack: 0.002,
      reverb: 0.2,
    });

    // 2. Sympathetic stereo stadium "oooh" crowd groan
    for (const side of [-0.32, 0.32]) {
      this.playFilteredOsc(ctx, {
        type: "triangle",
        start: now + 0.055,
        dur: 0.42,
        freqStart: this.jitter(325, 0.03),
        freqEnd: 185,
        gain: 0.045,
        filterFreq: 680,
        attack: 0.05,
        pan: side,
        reverb: 0.42,
      });
      this.playNoise(ctx, {
        buffer: "pink",
        start: now + 0.06,
        dur: 0.46,
        gain: 0.048,
        filterType: "bandpass",
        freqStart: 680,
        freqEnd: 340,
        q: 1.5,
        attack: 0.055,
        pan: side,
        reverb: 0.44,
      });
    }
  }

  post(): void {
    const ctx = this.ready();
    if (!ctx || !this.canTrigger("post", 65, 95)) return;
    const now = ctx.currentTime;
    const base = this.jitter(880, 0.025);
    const pan = this.microPan(0.22);

    // 1. Razor-sharp steel contact crack
    this.playNoise(ctx, {
      buffer: "white",
      start: now,
      dur: 0.025,
      gain: 0.13,
      filterType: "highpass",
      freqStart: 2600,
      attack: 0.0008,
      pan,
      reverb: 0.32,
    });

    // 2. Low structural tube thump
    this.playOsc(ctx, {
      type: "sine",
      start: now,
      dur: 0.12,
      freqStart: 210,
      freqEnd: 92,
      gain: 0.11,
      attack: 0.001,
      pan,
      reverb: 0.2,
    });

    // 3. Unmistakable resonant tubular steel goalpost PING! (inharmonic partials in stereo)
    const partials: Array<[number, number, number, number]> = [
      [1.0, 0.13, 0.62, pan],
      [1.004, 0.055, 0.56, -pan],
      [1.528, 0.085, 0.48, pan * 0.7],
      [2.395, 0.055, 0.35, -pan * 0.7],
      [3.62, 0.032, 0.22, pan],
    ];
    for (const [ratio, gain, dur, p] of partials) {
      this.playOsc(ctx, {
        type: "sine",
        start: now,
        dur,
        freqStart: base * ratio,
        gain,
        attack: 0.001,
        pan: p,
        reverb: 0.52,
      });
    }
  }

  boardBounce(): void {
    const ctx = this.ready();
    if (!ctx || !this.canTrigger("boardBounce", 40, 95)) return;
    const now = ctx.currentTime;
    const pan = this.microPan(0.32);

    // 1. Hollow resonant hockey-board / bumper BANG
    this.playOsc(ctx, {
      type: "triangle",
      start: now,
      dur: 0.11,
      freqStart: this.jitter(198, 0.07),
      freqEnd: 76,
      gain: 0.155,
      attack: 0.001,
      pan,
      reverb: 0.28,
    });

    // 2. Plexiglass / hardwood rattle transient
    this.playNoise(ctx, {
      buffer: "white",
      start: now,
      dur: 0.06,
      gain: 0.095,
      filterType: "bandpass",
      freqStart: this.jitter(1050, 0.09),
      freqEnd: 480,
      q: 1.7,
      attack: 0.001,
      pan,
      reverb: 0.32,
    });

    // 3. Subtle springy tonal rebound
    this.playOsc(ctx, {
      type: "sine",
      start: now + 0.01,
      dur: 0.1,
      freqStart: this.jitter(265, 0.06),
      freqEnd: this.jitter(420, 0.06),
      gain: 0.055,
      attack: 0.004,
      pan,
      reverb: 0.22,
    });
  }

  gate(): void {
    const ctx = this.ready();
    if (!ctx || !this.canTrigger("gate", 60, 95)) return;
    const now = ctx.currentTime;
    // Sparkling ascending checkpoint bell chime
    const notes = [739.99, 987.77, 1479.98];
    notes.forEach((f, i) => {
      const pan = -0.22 + i * 0.22;
      this.playOsc(ctx, {
        type: "sine",
        start: now + i * 0.052,
        dur: 0.26,
        freqStart: this.jitter(f, 0.015),
        gain: 0.072 - i * 0.008,
        attack: 0.003,
        pan,
        reverb: 0.46,
      });
      this.playOsc(ctx, {
        type: "triangle",
        start: now + i * 0.052,
        dur: 0.14,
        freqStart: f * 2,
        gain: 0.02,
        attack: 0.002,
        pan: -pan,
        reverb: 0.42,
      });
    });
  }

  kick(): void {
    const ctx = this.ready();
    if (!ctx || !this.canTrigger("kick", 45, 95)) return;
    const now = ctx.currentTime;
    // Deep pressurized leather football BOOM-THUMP
    this.playOsc(ctx, {
      type: "sine",
      start: now,
      dur: 0.13,
      freqStart: this.jitter(172, 0.06),
      freqEnd: 48,
      gain: 0.185,
      attack: 0.0015,
      reverb: 0.2,
    });
    this.playNoise(ctx, {
      buffer: "pink",
      start: now,
      dur: 0.048,
      gain: 0.105,
      filterType: "bandpass",
      freqStart: 1350,
      freqEnd: 540,
      q: 1.2,
      attack: 0.001,
      reverb: 0.24,
    });
  }

  slap(): void {
    const ctx = this.ready();
    if (!ctx || !this.canTrigger("slap", 45, 95)) return;
    const now = ctx.currentTime;
    // Explosive hockey stick-on-ice + puck slapshot CRACK
    this.playNoise(ctx, {
      buffer: "white",
      start: now,
      dur: 0.036,
      gain: 0.18,
      filterType: "bandpass",
      freqStart: this.jitter(3100, 0.08),
      freqEnd: 1350,
      q: 1.4,
      attack: 0.0008,
      reverb: 0.36,
    });
    this.playOsc(ctx, {
      type: "triangle",
      start: now,
      dur: 0.075,
      freqStart: this.jitter(330, 0.06),
      freqEnd: 88,
      gain: 0.15,
      attack: 0.001,
      reverb: 0.26,
    });
    // Crisp ice-scrape tail
    this.playNoise(ctx, {
      buffer: "pink",
      start: now + 0.01,
      dur: 0.07,
      gain: 0.055,
      filterType: "highpass",
      freqStart: 2200,
      attack: 0.004,
      reverb: 0.28,
    });
  }

  // ---------------------------------------------------------------------------
  // Blockkaos & Bowling
  // ---------------------------------------------------------------------------

  blockHit(): void {
    const ctx = this.ready();
    if (!ctx || !this.canTrigger("blockHit", 22, 85)) return;

    const now = ctx.currentTime;
    const base = this.jitter(310, 0.16);
    const pan = this.microPan(0.45);

    // 1. Resonant woody/stone knock body
    this.playOsc(ctx, {
      type: "triangle",
      start: now,
      dur: 0.072,
      freqStart: base,
      freqEnd: base * 0.52,
      gain: 0.105,
      attack: 0.001,
      pan,
      reverb: 0.28,
    });

    // 2. Crisp multi-modal surface clack (works great for voxel blocks & maple pins)
    this.playNoise(ctx, {
      buffer: "white",
      start: now,
      dur: 0.048,
      gain: 0.088,
      filterType: "bandpass",
      freqStart: this.jitter(1620, 0.16),
      freqEnd: 880,
      q: 2.3,
      attack: 0.0008,
      pan,
      reverb: 0.3,
    });

    // 3. Secondary hollow wood overtone ping
    this.playOsc(ctx, {
      type: "sine",
      start: now,
      dur: 0.048,
      freqStart: this.jitter(base * 2.75, 0.12),
      freqEnd: base * 2.35,
      gain: 0.036,
      attack: 0.001,
      pan: -pan * 0.4,
      reverb: 0.32,
    });
  }

  collapse(): void {
    const ctx = this.ready();
    if (!ctx || !this.canTrigger("collapse", 65, 95)) return;
    const now = ctx.currentTime;

    // 1. Deep structural rumble (brown + pink noise)
    this.playNoise(ctx, {
      buffer: "brown",
      start: now,
      dur: 0.46,
      gain: 0.15,
      filterType: "lowpass",
      freqStart: 560,
      freqEnd: 140,
      attack: 0.008,
      reverb: 0.34,
    });
    this.playOsc(ctx, {
      type: "sine",
      start: now,
      dur: 0.26,
      freqStart: this.jitter(128, 0.06),
      freqEnd: 42,
      gain: 0.135,
      attack: 0.003,
      reverb: 0.16,
    });

    // 2. Staggered stereo-panned cascading wooden/stone/pin clatter taps
    const offsets = [0, 0.038, 0.082, 0.135, 0.195, 0.265];
    for (let i = 0; i < offsets.length; i++) {
      const t = now + offsets[i] + Math.random() * 0.014;
      const tapGain = 0.095 * (1 - i * 0.11);
      const tapFreq = this.jitter(365 - i * 26, 0.18);
      const pan = ((i % 2 === 0 ? -1 : 1) * (0.18 + i * 0.08)) + this.microPan(0.12);

      this.playOsc(ctx, {
        type: "triangle",
        start: t,
        dur: 0.062,
        freqStart: tapFreq,
        freqEnd: tapFreq * 0.56,
        gain: tapGain,
        attack: 0.001,
        pan,
        reverb: 0.35,
      });
      this.playNoise(ctx, {
        buffer: "white",
        start: t,
        dur: 0.04,
        gain: tapGain * 0.9,
        filterType: "bandpass",
        freqStart: this.jitter(1820 - i * 130, 0.15),
        freqEnd: 920,
        q: 2.6,
        attack: 0.0008,
        pan,
        reverb: 0.36,
      });
    }
  }

  explode(): void {
    const ctx = this.ready();
    if (!ctx || !this.canTrigger("explode", 42, 98)) return;
    const now = ctx.currentTime;
    const pan = this.microPan(0.2);

    // 1. Sub-bass concussive shockwave punch (45->24 Hz + 115->28 Hz)
    this.playOsc(ctx, {
      type: "sine",
      start: now,
      dur: 0.44,
      freqStart: this.jitter(118, 0.06),
      freqEnd: 26,
      gain: 0.24,
      attack: 0.0015,
      pan: 0,
      reverb: 0.14,
    });
    this.playOsc(ctx, {
      type: "sine",
      start: now,
      dur: 0.52,
      freqStart: 54,
      freqEnd: 23,
      gain: 0.18,
      attack: 0.003,
      pan: 0,
      reverb: 0.08,
    });

    // 2. Razor-sharp supersonic initial blast crack (doubles great for Ökenskytten!)
    this.playNoise(ctx, {
      buffer: "white",
      start: now,
      dur: 0.055,
      gain: 0.19,
      filterType: "bandpass",
      freqStart: this.jitter(2400, 0.08),
      freqEnd: 950,
      q: 0.9,
      attack: 0.0008,
      pan,
      reverb: 0.48,
    });

    // 3. Heavy fireball rumble (brown + pink noise roaring into arena reverb)
    this.playNoise(ctx, {
      buffer: "brown",
      start: now + 0.008,
      dur: 0.68,
      gain: 0.22,
      filterType: "lowpass",
      freqStart: 980,
      freqEnd: 115,
      attack: 0.006,
      pan,
      reverb: 0.45,
    });
    this.playNoise(ctx, {
      buffer: "pink",
      start: now + 0.015,
      dur: 0.56,
      gain: 0.13,
      filterType: "bandpass",
      freqStart: 1250,
      freqEnd: 240,
      q: 0.85,
      attack: 0.008,
      pan: -pan * 0.5,
      reverb: 0.5,
    });

    // 4. Stereo-scattered flying debris & crackling ember pops
    for (let i = 0; i < 4; i++) {
      const t = now + 0.075 + i * 0.085 + Math.random() * 0.035;
      const dPan = (i % 2 === 0 ? -0.45 : 0.45) + this.microPan(0.2);
      this.playNoise(ctx, {
        buffer: "white",
        start: t,
        dur: 0.03,
        gain: 0.062 * (1 - i * 0.14),
        filterType: "bandpass",
        freqStart: this.jitter(2900 - i * 250, 0.2),
        q: 2.4,
        attack: 0.001,
        pan: dPan,
        reverb: 0.42,
      });
    }
  }

  tnt(): void {
    const ctx = this.ready();
    if (!ctx || !this.canTrigger("tnt", 55, 100)) return;
    this.explode();
    // Delayed secondary concussive shockwave + cavernous ground rumble
    const now = ctx.currentTime + 0.085;
    this.playFilteredOsc(ctx, {
      type: "sawtooth",
      start: now,
      dur: 0.44,
      freqStart: 82,
      freqEnd: 24,
      gain: 0.11,
      filterFreq: 340,
      attack: 0.006,
      pan: 0,
      reverb: 0.3,
    });
    this.playNoise(ctx, {
      buffer: "brown",
      start: now + 0.02,
      dur: 0.62,
      gain: 0.16,
      filterType: "lowpass",
      freqStart: 620,
      freqEnd: 95,
      attack: 0.01,
      pan: this.microPan(0.3),
      reverb: 0.55,
    });
  }

  gold(): void {
    const ctx = this.ready();
    if (!ctx || !this.canTrigger("gold", 55, 95)) return;
    const now = ctx.currentTime;
    // Crisp metallic golden coin-ring + radiant harmonic sparkle
    const notes = [1174.66, 1479.98, 1760.0, 2349.32];
    notes.forEach((f, i) => {
      const t = now + i * 0.045;
      const pan = -0.3 + i * 0.2;
      this.playOsc(ctx, {
        type: "sine",
        start: t,
        dur: 0.38,
        freqStart: this.jitter(f, 0.01),
        gain: 0.072,
        attack: 0.002,
        pan,
        reverb: 0.55,
      });
      this.playOsc(ctx, {
        type: "triangle",
        start: t,
        dur: 0.22,
        freqStart: f * 2.0,
        gain: 0.026,
        attack: 0.002,
        pan: -pan * 0.6,
        reverb: 0.48,
      });
    });
  }

  bumper(): void {
    const ctx = this.ready();
    if (!ctx || !this.canTrigger("bumper", 40, 95)) return;
    const now = ctx.currentTime;
    const pan = this.microPan(0.3);
    // Bouncy arcade spring BOING with warm punch
    this.playOsc(ctx, {
      type: "sine",
      start: now,
      dur: 0.2,
      freqStart: this.jitter(235, 0.06),
      freqEnd: this.jitter(615, 0.06),
      gain: 0.145,
      attack: 0.003,
      pan,
      reverb: 0.32,
    });
    this.playOsc(ctx, {
      type: "triangle",
      start: now,
      dur: 0.14,
      freqStart: this.jitter(470, 0.06),
      freqEnd: this.jitter(860, 0.06),
      gain: 0.068,
      attack: 0.003,
      pan: -pan * 0.5,
      reverb: 0.3,
    });
  }

  pinCrash(): void {
    const ctx = this.ready();
    if (!ctx || !this.canTrigger("pinCrash", 60, 98)) return;
    const now = ctx.currentTime;

    // 1. Heavy bowling ball pocket-hit impact
    this.playOsc(ctx, {
      type: "sine",
      start: now,
      dur: 0.14,
      freqStart: 150,
      freqEnd: 46,
      gain: 0.16,
      attack: 0.0015,
      reverb: 0.22,
    });

    // 2. Dense stereo-scattered maple bowling-pin clacks (multi-modal wood resonances)
    const pinTaps = [0, 0.022, 0.048, 0.078, 0.115, 0.16, 0.215, 0.275];
    for (let i = 0; i < pinTaps.length; i++) {
      const t = now + pinTaps[i] + Math.random() * 0.012;
      const pan = ((i % 2 === 0 ? -1 : 1) * (0.15 + (i % 4) * 0.16)) + this.microPan(0.1);
      const decay = 1 - i * 0.085;
      const woodFreq = this.jitter(760 + (i % 3) * 145, 0.12);

      // Maple wood resonant knock
      this.playOsc(ctx, {
        type: "triangle",
        start: t,
        dur: 0.055,
        freqStart: woodFreq,
        freqEnd: woodFreq * 0.68,
        gain: 0.082 * decay,
        attack: 0.0008,
        pan,
        reverb: 0.42,
      });
      // Crisp hard-maple click transient
      this.playNoise(ctx, {
        buffer: "white",
        start: t,
        dur: 0.032,
        gain: 0.095 * decay,
        filterType: "bandpass",
        freqStart: this.jitter(2250 - i * 95, 0.14),
        freqEnd: 1150,
        q: 2.8,
        attack: 0.0008,
        pan,
        reverb: 0.44,
      });
    }
  }

  strike(): void {
    this.pinCrash();
    this.cheer();
  }

  roll(): void {
    const ctx = this.ready();
    if (!ctx || !this.canTrigger("roll", 120, 95)) return;
    const now = ctx.currentTime;
    // Deep realistic hardwood bowling-lane roll rumble (brown + soft wood-grain pink)
    this.playNoise(ctx, {
      buffer: "brown",
      start: now,
      dur: 0.56,
      gain: 0.09,
      filterType: "lowpass",
      freqStart: 240,
      freqEnd: 140,
      attack: 0.06,
      reverb: 0.24,
    });
    this.playNoise(ctx, {
      buffer: "pink",
      start: now + 0.02,
      dur: 0.48,
      gain: 0.032,
      filterType: "bandpass",
      freqStart: 420,
      freqEnd: 290,
      q: 1.4,
      attack: 0.06,
      reverb: 0.22,
    });
  }

  // ---------------------------------------------------------------------------
  // Robot Train, Robot Field, Kristallfronten & Zombie Train
  // ---------------------------------------------------------------------------

  robotImpact(kind: RobotImpactKind): void {
    if (kind === "fire") {
      this.explode();
      const ctx = this.ready();
      if (ctx) {
        // Extra fiery sizzle crackle
        this.playNoise(ctx, {
          buffer: "white",
          start: ctx.currentTime + 0.03,
          dur: 0.28,
          gain: 0.07,
          filterType: "bandpass",
          freqStart: 3600,
          freqEnd: 1800,
          q: 1.6,
          attack: 0.01,
          reverb: 0.36,
        });
      }
      return;
    }

    const ctx = this.ready();
    if (!ctx || !this.canTrigger("robotImpact", 35, 96)) return;
    const now = ctx.currentTime;

    if (kind === "ice") {
      // Shimmering stereo glass/crystal shatter + cold chimes
      this.playNoise(ctx, {
        buffer: "white",
        start: now,
        dur: 0.18,
        gain: 0.115,
        filterType: "highpass",
        freqStart: 4000,
        attack: 0.001,
        reverb: 0.48,
      });
      const shards = [1680, 2290, 2860, 3540, 4180, 4920];
      shards.forEach((f, i) => {
        const pan = -0.45 + (i / (shards.length - 1)) * 0.9;
        this.playOsc(ctx, {
          type: "sine",
          start: now + i * 0.016,
          dur: 0.3 - i * 0.025,
          freqStart: this.jitter(f, 0.04),
          gain: 0.052 - i * 0.005,
          attack: 0.001,
          pan,
          reverb: 0.56,
        });
      });
      return;
    }

    if (kind === "water") {
      // Lush stereo liquid SPLASH + rising droplet cascade
      this.playNoise(ctx, {
        buffer: "pink",
        start: now,
        dur: 0.44,
        gain: 0.155,
        filterType: "bandpass",
        freqStart: 2100,
        freqMid: 520,
        freqMidAt: 0.14,
        freqEnd: 1350,
        q: 1.8,
        attack: 0.008,
        pan: -0.14,
        reverb: 0.42,
      });
      this.playNoise(ctx, {
        buffer: "white",
        start: now + 0.015,
        dur: 0.24,
        gain: 0.065,
        filterType: "highpass",
        freqStart: 2400,
        attack: 0.01,
        pan: 0.18,
        reverb: 0.38,
      });
      const drops = [340, 465, 620, 790, 960];
      drops.forEach((f, i) => {
        const t = now + 0.035 + i * 0.05;
        const startF = this.jitter(f, 0.07);
        const pan = -0.35 + i * 0.175;
        this.playOsc(ctx, {
          type: "sine",
          start: t,
          dur: 0.095,
          freqStart: startF,
          freqEnd: startF * 1.9,
          gain: 0.062,
          attack: 0.004,
          pan,
          reverb: 0.42,
        });
      });
      return;
    }

    // "spikes": heavy metallic CLANG + crunchy mechanical impact
    this.playNoise(ctx, {
      buffer: "white",
      start: now,
      dur: 0.11,
      gain: 0.135,
      filterType: "bandpass",
      freqStart: 3400,
      freqEnd: 1500,
      q: 1.7,
      attack: 0.0008,
      reverb: 0.4,
    });
    const clang = [740, 1185, 1870, 2640, 3420];
    clang.forEach((f, i) => {
      const pan = (i % 2 === 0 ? -0.25 : 0.25) + this.microPan(0.1);
      this.playOsc(ctx, {
        type: i % 2 === 0 ? "triangle" : "square",
        start: now,
        dur: 0.24 - i * 0.03,
        freqStart: this.jitter(f, 0.04),
        gain: i % 2 === 0 ? 0.068 : 0.024,
        attack: 0.001,
        pan,
        reverb: 0.45,
      });
    });
    this.playOsc(ctx, {
      type: "sine",
      start: now,
      dur: 0.11,
      freqStart: 165,
      freqEnd: 52,
      gain: 0.13,
      attack: 0.001,
      reverb: 0.18,
    });
  }

  whistle(): void {
    const ctx = this.ready();
    if (!ctx || !this.canTrigger("whistle", 140, 95)) return;
    const now = ctx.currentTime;

    // Rich 3-tone steam train chime whistle (F#5 + A#5 + C#6) with vibrato & outdoor reverb
    const tones = [
      { f: 739.99, gain: 0.068, pan: -0.18 },
      { f: 932.33, gain: 0.062, pan: 0.0 },
      { f: 1108.73, gain: 0.045, pan: 0.18 },
    ];
    for (const tone of tones) {
      const osc = ctx.createOscillator();
      const lfo = ctx.createOscillator();
      const lfoGain = ctx.createGain();
      const filter = ctx.createBiquadFilter();
      const gain = ctx.createGain();

      osc.type = "triangle";
      osc.frequency.setValueAtTime(tone.f * 0.94, now);
      osc.frequency.exponentialRampToValueAtTime(tone.f, now + 0.055);
      osc.frequency.setValueAtTime(tone.f, now + 0.36);
      osc.frequency.exponentialRampToValueAtTime(tone.f * 0.97, now + 0.46);

      lfo.type = "sine";
      lfo.frequency.setValueAtTime(5.6, now);
      lfoGain.gain.setValueAtTime(5.5, now);
      lfo.connect(lfoGain);
      lfoGain.connect(osc.frequency);

      filter.type = "lowpass";
      filter.frequency.setValueAtTime(2600, now);

      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.linearRampToValueAtTime(tone.gain, now + 0.045);
      gain.gain.setValueAtTime(tone.gain * 0.92, now + 0.32);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.48);

      osc.connect(filter);
      filter.connect(gain);
      this.routeToMaster(ctx, gain, { pan: tone.pan, reverb: 0.56 });

      this.trackAndRun(osc, now, now + 0.49);
      this.trackAndRun(lfo, now, now + 0.49);
    }

    // Pressurized steam hiss
    this.playNoise(ctx, {
      buffer: "white",
      start: now,
      dur: 0.44,
      gain: 0.04,
      filterType: "bandpass",
      freqStart: 3100,
      freqEnd: 2100,
      q: 1.6,
      attack: 0.04,
      reverb: 0.46,
    });
  }

  zap(): void {
    const ctx = this.ready();
    if (!ctx || !this.canTrigger("zap", 35, 95)) return;
    const now = ctx.currentTime;
    const pan = this.microPan(0.28);

    // Punchy sci-fi plasma laser sweep + crisp electric snap
    this.playFilteredOsc(ctx, {
      type: "sawtooth",
      start: now,
      dur: 0.18,
      freqStart: this.jitter(1420, 0.07),
      freqEnd: 195,
      gain: 0.095,
      filterFreq: 3200,
      attack: 0.002,
      pan,
      reverb: 0.38,
    });
    this.playNoise(ctx, {
      buffer: "white",
      start: now,
      dur: 0.04,
      gain: 0.065,
      filterType: "highpass",
      freqStart: 3200,
      attack: 0.001,
      pan,
      reverb: 0.34,
    });
  }

  coreHit(): void {
    const ctx = this.ready();
    if (!ctx || !this.canTrigger("coreHit", 60, 96)) return;
    const now = ctx.currentTime;

    // 1. Deep resonant energy core impact
    this.playOsc(ctx, {
      type: "sine",
      start: now,
      dur: 0.24,
      freqStart: 130,
      freqEnd: 42,
      gain: 0.15,
      attack: 0.002,
      reverb: 0.24,
    });

    // 2. Dramatic upward harmonic energy surge
    this.playFilteredOsc(ctx, {
      type: "sawtooth",
      start: now,
      dur: 0.32,
      freqStart: this.jitter(360, 0.04),
      freqEnd: 1380,
      gain: 0.088,
      filterFreq: 2900,
      attack: 0.006,
      pan: -0.18,
      reverb: 0.48,
    });

    // 3. Shimmering power chimes
    this.playOsc(ctx, {
      type: "triangle",
      start: now + 0.07,
      dur: 0.4,
      freqStart: 880,
      freqEnd: 1318.5,
      gain: 0.075,
      attack: 0.006,
      pan: 0.18,
      reverb: 0.52,
    });
    this.playOsc(ctx, {
      type: "sine",
      start: now + 0.12,
      dur: 0.38,
      freqStart: 1760,
      gain: 0.048,
      attack: 0.005,
      pan: 0,
      reverb: 0.56,
    });
  }

  zombieDance(): void {
    const ctx = this.ready();
    if (!ctx || !this.canTrigger("zombieDance", 55, 95)) return;
    const now = ctx.currentTime;
    // Funky playful pentatonic disco-boogie synth pluck
    const notes = [261.63, 311.13, 349.23, 392.0, 466.16, 523.25];
    const base = notes[Math.floor(Math.random() * notes.length)];
    const pan = this.microPan(0.26);

    this.playFilteredOsc(ctx, {
      type: "sawtooth",
      start: now,
      dur: 0.15,
      freqStart: base,
      freqEnd: base * 1.03,
      gain: 0.08,
      filterFreq: 1950,
      attack: 0.004,
      pan,
      reverb: 0.3,
    });
    this.playOsc(ctx, {
      type: "triangle",
      start: now + 0.065,
      dur: 0.18,
      freqStart: base * 1.25,
      gain: 0.072,
      attack: 0.005,
      pan: -pan,
      reverb: 0.34,
    });
  }

  // ---------------------------------------------------------------------------
  // UI & Menu Navigation
  // ---------------------------------------------------------------------------

  ui(): void {
    const ctx = this.ready();
    if (!ctx || !this.canTrigger("ui", 25, 95)) return;
    const now = ctx.currentTime;
    // Crisp modern wooden-glass micro-click
    this.playOsc(ctx, {
      type: "sine",
      start: now,
      dur: 0.058,
      freqStart: this.jitter(640, 0.03),
      freqEnd: 820,
      gain: 0.062,
      attack: 0.002,
      reverb: 0.18,
    });
    this.playOsc(ctx, {
      type: "triangle",
      start: now,
      dur: 0.03,
      freqStart: 1280,
      freqEnd: 1520,
      gain: 0.022,
      attack: 0.001,
      reverb: 0.16,
    });
  }

  choose(): void {
    const ctx = this.ready();
    if (!ctx || !this.canTrigger("choose", 40, 95)) return;
    const now = ctx.currentTime;
    // Warm ascending marimba/bell confirmation
    this.playOsc(ctx, {
      type: "triangle",
      start: now,
      dur: 0.12,
      freqStart: 587.33,
      gain: 0.082,
      attack: 0.003,
      pan: -0.1,
      reverb: 0.3,
    });
    this.playOsc(ctx, {
      type: "sine",
      start: now + 0.052,
      dur: 0.19,
      freqStart: 880.0,
      gain: 0.078,
      attack: 0.003,
      pan: 0.1,
      reverb: 0.36,
    });
    this.playOsc(ctx, {
      type: "sine",
      start: now + 0.052,
      dur: 0.17,
      freqStart: 1318.51,
      gain: 0.032,
      attack: 0.003,
      pan: 0,
      reverb: 0.4,
    });
  }

  retry(): void {
    const ctx = this.ready();
    if (!ctx || !this.canTrigger("retry", 50, 95)) return;
    const now = ctx.currentTime;
    // Gentle encouraging soft wood-marimba two-note step
    this.playOsc(ctx, {
      type: "triangle",
      start: now,
      dur: 0.12,
      freqStart: 329.63,
      gain: 0.078,
      attack: 0.004,
      pan: -0.08,
      reverb: 0.28,
    });
    this.playOsc(ctx, {
      type: "sine",
      start: now + 0.08,
      dur: 0.18,
      freqStart: 246.94,
      gain: 0.072,
      attack: 0.005,
      pan: 0.08,
      reverb: 0.3,
    });
  }

  // ---------------------------------------------------------------------------
  // Dartboard Championship Audio
  // ---------------------------------------------------------------------------

  dartHit(ring: DartRingKind): void {
    const ctx = this.ready();
    if (!ctx || !this.canTrigger("dartHit", 35, 95)) return;
    const now = ctx.currentTime;
    const pan = this.microPan(0.16);

    // 1. Tight compressed sisal-bristle board THWACK
    this.playOsc(ctx, {
      type: "sine",
      start: now,
      dur: 0.085,
      freqStart: this.jitter(ring === "miss" ? 112 : 168, 0.05),
      freqEnd: 46,
      gain: ring === "miss" ? 0.17 : 0.28,
      attack: 0.0015,
      pan,
      reverb: 0.18,
    });
    this.playNoise(ctx, {
      buffer: "pink",
      start: now,
      dur: 0.044,
      gain: ring === "miss" ? 0.12 : 0.17,
      filterType: "bandpass",
      freqStart: this.jitter(ring === "miss" ? 620 : 1380, 0.07),
      freqEnd: 460,
      q: 1.5,
      attack: 0.001,
      pan,
      reverb: 0.22,
    });
    // Subtle flight flutter settle
    this.playNoise(ctx, {
      buffer: "white",
      start: now + 0.012,
      dur: 0.032,
      gain: 0.035,
      filterType: "bandpass",
      freqStart: 3200,
      freqEnd: 1800,
      q: 2.0,
      attack: 0.002,
      pan,
      reverb: 0.2,
    });

    // 2. Ring-specific tournament chimes
    if (ring === "inner-bull") {
      this.playOsc(ctx, { type: "triangle", start: now + 0.018, dur: 0.34, freqStart: 880, gain: 0.145, attack: 0.003, pan: -0.15, reverb: 0.5 });
      this.playOsc(ctx, { type: "sine", start: now + 0.065, dur: 0.44, freqStart: 1318.5, gain: 0.14, attack: 0.003, pan: 0.15, reverb: 0.54 });
      this.playOsc(ctx, { type: "sine", start: now + 0.11, dur: 0.42, freqStart: 1760, gain: 0.07, attack: 0.004, pan: 0, reverb: 0.58 });
      this.playCrowdSwell(ctx, now + 0.04, 0.55, 0.065);
    } else if (ring === "triple") {
      this.playOsc(ctx, { type: "triangle", start: now + 0.015, dur: 0.26, freqStart: 784, gain: 0.12, attack: 0.003, pan: -0.12, reverb: 0.44 });
      this.playOsc(ctx, { type: "sine", start: now + 0.055, dur: 0.32, freqStart: 1174.7, gain: 0.115, attack: 0.003, pan: 0.12, reverb: 0.48 });
    } else if (ring === "double" || ring === "outer-bull") {
      this.playOsc(ctx, { type: "triangle", start: now + 0.015, dur: 0.24, freqStart: 659.3, gain: 0.105, attack: 0.003, pan, reverb: 0.4 });
      this.playOsc(ctx, { type: "sine", start: now + 0.015, dur: 0.2, freqStart: 1318.5, gain: 0.032, attack: 0.003, pan: -pan, reverb: 0.42 });
    }
  }

  dart180(): void {
    const ctx = this.ready();
    if (!ctx || !this.canTrigger("dart180", 140, 100)) return;
    const now = ctx.currentTime;
    // Electric pub/arena 180 fanfare + crowd roar
    this.playCrowdSwell(ctx, now + 0.04, 1.05, 0.125);
    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((f, i) => {
      const t = now + i * 0.065;
      const pan = -0.3 + i * 0.2;
      this.playFilteredOsc(ctx, {
        type: "sawtooth",
        start: t,
        dur: i === notes.length - 1 ? 0.58 : 0.32,
        freqStart: f,
        gain: 0.055,
        filterFreq: 2400,
        attack: 0.008,
        pan,
        reverb: 0.48,
      });
      this.playOsc(ctx, {
        type: "triangle",
        start: t,
        dur: i === notes.length - 1 ? 0.62 : 0.36,
        freqStart: f,
        gain: 0.12,
        attack: 0.006,
        pan: -pan * 0.5,
        reverb: 0.5,
      });
    });
  }

  dartCheckout(): void {
    const ctx = this.ready();
    if (!ctx || !this.canTrigger("dartCheckout", 150, 100)) return;
    const now = ctx.currentTime;
    // Grand championship checkout fanfare + warm crowd applause
    this.playCrowdSwell(ctx, now + 0.05, 1.25, 0.135);
    const notes = [587.33, 739.99, 880, 1174.66];
    notes.forEach((f, i) => {
      const t = now + i * 0.075;
      const pan = -0.3 + i * 0.2;
      this.playFilteredOsc(ctx, {
        type: "sawtooth",
        start: t,
        dur: i === notes.length - 1 ? 0.72 : 0.42,
        freqStart: f,
        gain: 0.06,
        filterFreq: 2300,
        attack: 0.01,
        pan,
        reverb: 0.52,
      });
      this.playOsc(ctx, {
        type: "triangle",
        start: t,
        dur: i === notes.length - 1 ? 0.76 : 0.46,
        freqStart: f,
        gain: 0.13,
        attack: 0.007,
        pan: -pan * 0.5,
        reverb: 0.52,
      });
    });
  }

  dartBust(): void {
    const ctx = this.ready();
    if (!ctx || !this.canTrigger("dartBust", 80, 95)) return;
    const now = ctx.currentTime;
    // Warm low brass trombone-style downward wah-wah
    this.playFilteredOsc(ctx, {
      type: "sawtooth",
      start: now,
      dur: 0.2,
      freqStart: 196,
      freqEnd: 138,
      gain: 0.11,
      filterFreq: 680,
      attack: 0.008,
      reverb: 0.32,
    });
    this.playFilteredOsc(ctx, {
      type: "sawtooth",
      start: now + 0.14,
      dur: 0.28,
      freqStart: 146,
      freqEnd: 94,
      gain: 0.115,
      filterFreq: 560,
      attack: 0.008,
      reverb: 0.36,
    });
  }

  // ---------------------------------------------------------------------------
  // Composite Acoustic Helpers (Crowd, Stadium Horn)
  // ---------------------------------------------------------------------------

  private playCrowdSwell(ctx: AudioContext, start: number, dur: number, level: number): void {
    // Stereo formant-filtered pink noise roar (left + right detuned formants)
    this.playNoise(ctx, {
      buffer: "pink",
      start,
      dur,
      gain: level,
      filterType: "bandpass",
      freqStart: 780,
      freqMid: 1580,
      freqMidAt: dur * 0.28,
      freqEnd: 680,
      q: 0.85,
      attack: Math.min(0.09, dur * 0.14),
      pan: -0.34,
      reverb: 0.52,
    });
    this.playNoise(ctx, {
      buffer: "pink",
      start: start + 0.015,
      dur: dur * 0.96,
      gain: level * 0.95,
      filterType: "bandpass",
      freqStart: 920,
      freqMid: 1740,
      freqMidAt: dur * 0.3,
      freqEnd: 740,
      q: 0.9,
      attack: Math.min(0.095, dur * 0.15),
      pan: 0.34,
      reverb: 0.52,
    });
    // High-frequency stadium applause shimmer
    this.playNoise(ctx, {
      buffer: "white",
      start: start + 0.03,
      dur: dur * 0.78,
      gain: level * 0.38,
      filterType: "bandpass",
      freqStart: 2600,
      freqEnd: 1550,
      q: 1.0,
      attack: 0.08,
      pan: 0,
      reverb: 0.44,
    });
  }

  private playStadiumHorn(
    ctx: AudioContext,
    start: number,
    dur: number,
    freq: number,
    gain: number,
  ): void {
    // Two slightly detuned brassy sawtooth oscillators through warm lowpass -> stereo arena reverb
    for (const [detune, pan] of [
      [0.996, -0.22],
      [1.004, 0.22],
    ] as const) {
      this.playFilteredOsc(ctx, {
        type: "sawtooth",
        start,
        dur,
        freqStart: freq * detune,
        gain: gain * 0.65,
        filterFreq: Math.min(1850, freq * 5.5),
        attack: 0.018,
        pan,
        reverb: 0.52,
      });
    }
  }

  // ---------------------------------------------------------------------------
  // Internal Web Audio Engine & Master Bus
  // ---------------------------------------------------------------------------

  private ready(): AudioContext | null {
    const ctx = this.ctx;
    if (!ctx || ctx.state === "closed") return null;
    if (ctx.state === "suspended") {
      void ctx.resume();
    }
    if (!this.masterGain) this.initMasterChain(ctx);
    return ctx;
  }

  /** Sound on or off (the in-round menu and the settings share it; it is remembered). */
  private muted = readMuted();

  isMuted(): boolean {
    return this.muted;
  }

  setMuted(muted: boolean): void {
    this.muted = muted;
    if (this.masterGain) this.masterGain.gain.value = muted ? 0 : 0.9;
    try {
      if (typeof window !== "undefined" && window.localStorage) window.localStorage.setItem("swingworld.muted", muted ? "1" : "0");
    } catch {
      // ignore storage restrictions
    }
  }

  private initMasterChain(ctx: AudioContext): void {
    const master = ctx.createGain();
    master.gain.value = this.muted ? 0 : 0.9;
    this.masterGain = master;

    const dry = ctx.createGain();
    dry.gain.value = 1.0;
    dry.connect(master);
    this.dryBus = dry;

    // Stereo procedural arena/simulator Convolution Reverb send bus
    if (typeof ctx.createConvolver === "function") {
      const send = ctx.createGain();
      send.gain.value = 1.0;
      const hp = ctx.createBiquadFilter();
      hp.type = "highpass";
      hp.frequency.value = 180; // Keep sub-bass tight and punchy
      const convolver = ctx.createConvolver();
      convolver.buffer = createArenaImpulseResponse(ctx, 1.35, 2.6);
      const wetReturn = ctx.createGain();
      wetReturn.gain.value = 0.3;

      send.connect(hp);
      hp.connect(convolver);
      convolver.connect(wetReturn);
      wetReturn.connect(master);
      this.reverbSend = send;
    } else {
      this.reverbSend = null;
    }

    // Master output stage: Soft-clipping WaveShaper -> Punchy DynamicsCompressor -> Destination
    let tail: AudioNode = master;
    if (typeof ctx.createWaveShaper === "function") {
      const shaper = ctx.createWaveShaper();
      shaper.curve = createSoftClipCurve(1.45, 2048);
      shaper.oversample = "2x";
      tail.connect(shaper);
      tail = shaper;
    }

    if (typeof ctx.createDynamicsCompressor === "function") {
      const comp = ctx.createDynamicsCompressor();
      comp.threshold.value = -12;
      comp.knee.value = 16;
      comp.ratio.value = 5.5;
      comp.attack.value = 0.003;
      comp.release.value = 0.16;
      tail.connect(comp);
      tail = comp;
    }

    tail.connect(ctx.destination);

    // Pre-cache procedural noise buffers (zero GC hitching during 60 fps play)
    this.whiteNoiseBuffer = createNoiseBuffer(ctx, "white", 1.8);
    this.pinkNoiseBuffer = createNoiseBuffer(ctx, "pink", 1.8);
    this.brownNoiseBuffer = createNoiseBuffer(ctx, "brown", 1.8);
  }

  private routeToMaster(
    ctx: AudioContext,
    source: AudioNode,
    opts?: { pan?: number; reverb?: number },
  ): void {
    let out: AudioNode = source;
    const pan = opts?.pan ?? 0;
    if (Math.abs(pan) > 0.005 && typeof ctx.createStereoPanner === "function") {
      const panner = ctx.createStereoPanner();
      panner.pan.value = this.clamp(pan, -1, 1);
      out.connect(panner);
      out = panner;
    }

    out.connect(this.dryBus ?? this.masterGain ?? ctx.destination);

    const reverbLevel = opts?.reverb ?? 0;
    if (reverbLevel > 0.01 && this.reverbSend) {
      const sendGain = ctx.createGain();
      sendGain.gain.value = this.clamp(reverbLevel, 0, 1);
      out.connect(sendGain);
      sendGain.connect(this.reverbSend);
    }
  }

  private playOsc(
    ctx: AudioContext,
    opts: {
      type: OscillatorType;
      start: number;
      dur: number;
      freqStart: number;
      freqEnd?: number;
      gain: number;
      attack?: number;
      pan?: number;
      reverb?: number;
    },
  ): void {
    if (this.activeNodes.size >= MAX_ACTIVE_NODES) return;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    const dur = Math.max(0.01, opts.dur);
    const attack = Math.min(dur * 0.45, Math.max(0.0005, opts.attack ?? 0.003));
    const end = opts.start + dur;

    osc.type = opts.type;
    osc.frequency.setValueAtTime(Math.max(20, opts.freqStart), opts.start);
    if (opts.freqEnd !== undefined) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, opts.freqEnd), end);
    }

    gain.gain.setValueAtTime(0.0001, opts.start);
    gain.gain.linearRampToValueAtTime(Math.max(0.0002, opts.gain), opts.start + attack);
    gain.gain.exponentialRampToValueAtTime(0.0001, end);

    osc.connect(gain);
    this.routeToMaster(ctx, gain, { pan: opts.pan, reverb: opts.reverb });
    this.trackAndRun(osc, opts.start, end + 0.015);
  }

  private playFilteredOsc(
    ctx: AudioContext,
    opts: {
      type: OscillatorType;
      start: number;
      dur: number;
      freqStart: number;
      freqEnd?: number;
      gain: number;
      filterFreq: number;
      attack?: number;
      pan?: number;
      reverb?: number;
    },
  ): void {
    if (this.activeNodes.size >= MAX_ACTIVE_NODES) return;
    const osc = ctx.createOscillator();
    const filter = ctx.createBiquadFilter();
    const gain = ctx.createGain();
    const dur = Math.max(0.01, opts.dur);
    const attack = Math.min(dur * 0.45, Math.max(0.0005, opts.attack ?? 0.005));
    const end = opts.start + dur;

    osc.type = opts.type;
    osc.frequency.setValueAtTime(Math.max(20, opts.freqStart), opts.start);
    if (opts.freqEnd !== undefined) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, opts.freqEnd), end);
    }

    filter.type = "lowpass";
    filter.frequency.setValueAtTime(Math.max(40, opts.filterFreq), opts.start);

    gain.gain.setValueAtTime(0.0001, opts.start);
    gain.gain.linearRampToValueAtTime(Math.max(0.0002, opts.gain), opts.start + attack);
    gain.gain.exponentialRampToValueAtTime(0.0001, end);

    osc.connect(filter);
    filter.connect(gain);
    this.routeToMaster(ctx, gain, { pan: opts.pan, reverb: opts.reverb });
    this.trackAndRun(osc, opts.start, end + 0.015);
  }

  private playNoise(
    ctx: AudioContext,
    opts: {
      buffer: NoiseKind;
      start: number;
      dur: number;
      gain: number;
      filterType: BiquadFilterType;
      freqStart: number;
      freqMid?: number;
      freqMidAt?: number;
      freqEnd?: number;
      q?: number;
      attack?: number;
      pan?: number;
      reverb?: number;
    },
  ): void {
    if (this.activeNodes.size >= MAX_ACTIVE_NODES) return;
    const buffer = this.getNoiseBuffer(ctx, opts.buffer, opts.dur);

    const src = ctx.createBufferSource();
    src.buffer = buffer;
    src.loop = opts.dur > buffer.duration;

    const filter = ctx.createBiquadFilter();
    filter.type = opts.filterType;
    if (opts.q !== undefined) filter.Q.setValueAtTime(opts.q, opts.start);
    filter.frequency.setValueAtTime(Math.max(40, opts.freqStart), opts.start);

    const dur = Math.max(0.01, opts.dur);
    const end = opts.start + dur;
    if (opts.freqMid !== undefined && opts.freqMidAt !== undefined) {
      filter.frequency.exponentialRampToValueAtTime(
        Math.max(40, opts.freqMid),
        opts.start + Math.min(dur * 0.9, Math.max(0.005, opts.freqMidAt)),
      );
    }
    if (opts.freqEnd !== undefined) {
      filter.frequency.exponentialRampToValueAtTime(Math.max(40, opts.freqEnd), end);
    }

    const gain = ctx.createGain();
    const attack = Math.min(dur * 0.45, Math.max(0.0005, opts.attack ?? 0.004));
    gain.gain.setValueAtTime(0.0001, opts.start);
    gain.gain.linearRampToValueAtTime(Math.max(0.0002, opts.gain), opts.start + attack);
    gain.gain.exponentialRampToValueAtTime(0.0001, end);

    src.connect(filter);
    filter.connect(gain);
    this.routeToMaster(ctx, gain, { pan: opts.pan, reverb: opts.reverb });
    this.trackAndRun(src, opts.start, end + 0.015);
  }

  private getNoiseBuffer(ctx: AudioContext, kind: NoiseKind, dur: number): AudioBuffer {
    if (kind === "brown") {
      return this.brownNoiseBuffer ?? createNoiseBuffer(ctx, "brown", Math.max(0.5, dur));
    }
    if (kind === "pink") {
      return this.pinkNoiseBuffer ?? createNoiseBuffer(ctx, "pink", Math.max(0.5, dur));
    }
    return this.whiteNoiseBuffer ?? createNoiseBuffer(ctx, "white", Math.max(0.5, dur));
  }

  private canTrigger(key: string, minIntervalMs: number, softVoiceLimit: number): boolean {
    if (this.activeNodes.size >= MAX_ACTIVE_NODES) return false;
    const nowMs = typeof performance !== "undefined" ? performance.now() : Date.now();
    const prev = this.lastTriggerMs.get(key) ?? -Infinity;
    if (nowMs - prev < minIntervalMs && this.activeNodes.size > softVoiceLimit * 0.45) {
      return false;
    }
    this.lastTriggerMs.set(key, nowMs);
    return true;
  }

  private trackAndRun(node: ScheduledNode, startTime: number, stopTime: number): void {
    this.activeNodes.add(node);
    node.onended = () => {
      this.activeNodes.delete(node);
      try {
        node.disconnect();
      } catch {
        // already disconnected
      }
    };
    node.start(startTime);
    node.stop(Math.max(startTime + 0.005, stopTime));
  }

  private jitter(value: number, pct = 0.05): number {
    return value * (1 + (Math.random() * 2 - 1) * pct);
  }

  private microPan(spread = 0.2): number {
    return (Math.random() * 2 - 1) * spread;
  }

  private clamp(value: number, min: number, max: number): number {
    return Math.min(max, Math.max(min, value));
  }

  // -------------------------------------------------------------------------
  // FANTASY GOLF AAA SFX (5 Worlds + Podium)
  // -------------------------------------------------------------------------

  fairyChime(): void {
    const ctx = this.ready();
    if (!ctx || !this.canTrigger("fairyChime", 55, 95)) return;
    const now = ctx.currentTime;
    const notes = [659.25, 783.99, 987.77, 1318.51, 1567.98];
    notes.forEach((f, i) => {
      const pan = -0.35 + i * 0.18;
      this.playOsc(ctx, {
        type: "sine",
        start: now + i * 0.045,
        dur: 0.34,
        freqStart: this.jitter(f, 0.01),
        gain: 0.068 - i * 0.006,
        attack: 0.004,
        pan,
        reverb: 0.58,
      });
      this.playOsc(ctx, {
        type: "triangle",
        start: now + i * 0.045,
        dur: 0.16,
        freqStart: f * 2,
        gain: 0.022,
        attack: 0.003,
        pan: -pan * 0.5,
        reverb: 0.52,
      });
    });
  }

  mushroomBoing(): void {
    const ctx = this.ready();
    if (!ctx || !this.canTrigger("mushroomBoing", 50, 95)) return;
    const now = ctx.currentTime;
    this.playOsc(ctx, {
      type: "sine",
      start: now,
      dur: 0.28,
      freqStart: this.jitter(165, 0.05),
      freqEnd: 540,
      gain: 0.17,
      attack: 0.004,
      pan: this.microPan(0.25),
      reverb: 0.35,
    });
    this.playOsc(ctx, {
      type: "triangle",
      start: now + 0.04,
      dur: 0.22,
      freqStart: 320,
      freqEnd: 760,
      gain: 0.075,
      attack: 0.005,
      pan: this.microPan(0.25),
      reverb: 0.42,
    });
  }

  rainbowBoost(): void {
    const ctx = this.ready();
    if (!ctx || !this.canTrigger("rainbowBoost", 65, 95)) return;
    const now = ctx.currentTime;
    this.playNoise(ctx, {
      buffer: "pink",
      start: now,
      dur: 0.28,
      gain: 0.095,
      filterType: "bandpass",
      freqStart: 600,
      freqEnd: 3400,
      q: 1.8,
      attack: 0.015,
      reverb: 0.48,
    });
    [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => {
      this.playOsc(ctx, {
        type: "triangle",
        start: now + i * 0.038,
        dur: 0.22,
        freqStart: f,
        freqEnd: f * 1.12,
        gain: 0.062,
        attack: 0.004,
        pan: -0.3 + i * 0.2,
        reverb: 0.5,
      });
    });
  }

  treasureOpen(): void {
    const ctx = this.ready();
    if (!ctx || !this.canTrigger("treasureOpen", 80, 95)) return;
    const now = ctx.currentTime;
    // Wooden latch thump + golden coin cascade
    this.playOsc(ctx, {
      type: "triangle",
      start: now,
      dur: 0.12,
      freqStart: 150,
      freqEnd: 85,
      gain: 0.13,
      attack: 0.002,
      reverb: 0.26,
    });
    const coins = [1396.91, 1760, 2093, 2637.02, 2349.32, 3135.96];
    coins.forEach((f, i) => {
      this.playOsc(ctx, {
        type: "sine",
        start: now + 0.06 + i * 0.048,
        dur: 0.26,
        freqStart: this.jitter(f, 0.02),
        gain: 0.065,
        attack: 0.002,
        pan: -0.4 + (i % 4) * 0.26,
        reverb: 0.55,
      });
    });
  }

  dinoEggCrack(): void {
    const ctx = this.ready();
    if (!ctx || !this.canTrigger("dinoEggCrack", 55, 95)) return;
    const now = ctx.currentTime;
    // Crisp shell crack
    this.playNoise(ctx, {
      buffer: "white",
      start: now,
      dur: 0.06,
      gain: 0.14,
      filterType: "bandpass",
      freqStart: 2800,
      freqEnd: 1100,
      q: 1.6,
      attack: 0.001,
      reverb: 0.25,
    });
    // Cute happy baby dino chirp-chirp!
    [0.09, 0.21].forEach((offset, i) => {
      this.playOsc(ctx, {
        type: "sine",
        start: now + offset,
        dur: 0.11,
        freqStart: 640 + i * 140,
        freqEnd: 1180 + i * 180,
        gain: 0.095,
        attack: 0.005,
        pan: this.microPan(0.2),
        reverb: 0.38,
      });
    });
  }

  dinoHappyCall(): void {
    const ctx = this.ready();
    if (!ctx || !this.canTrigger("dinoHappyCall", 75, 95)) return;
    const now = ctx.currentTime;
    this.playOsc(ctx, {
      type: "sawtooth",
      start: now,
      dur: 0.36,
      freqStart: 195,
      freqEnd: 290,
      gain: 0.08,
      attack: 0.03,
      reverb: 0.45,
    });
    this.playOsc(ctx, {
      type: "triangle",
      start: now + 0.04,
      dur: 0.34,
      freqStart: 390,
      freqEnd: 520,
      gain: 0.055,
      attack: 0.02,
      reverb: 0.45,
    });
  }

  trexRoar(): void {
    const ctx = this.ready();
    if (!ctx || !this.canTrigger("trexRoar", 140, 95)) return;
    const now = ctx.currentTime;
    this.playOsc(ctx, {
      type: "sawtooth",
      start: now,
      dur: 0.68,
      freqStart: 138,
      freqEnd: 56,
      gain: 0.16,
      attack: 0.03,
      reverb: 0.62,
    });
    this.playNoise(ctx, {
      buffer: "brown",
      start: now + 0.02,
      dur: 0.62,
      gain: 0.19,
      filterType: "bandpass",
      freqStart: 560,
      freqEnd: 170,
      q: 1.1,
      attack: 0.035,
      reverb: 0.58,
    });
  }

  cannonBoom(): void {
    const ctx = this.ready();
    if (!ctx || !this.canTrigger("cannonBoom", 65, 95)) return;
    const now = ctx.currentTime;
    this.playOsc(ctx, {
      type: "sine",
      start: now,
      dur: 0.32,
      freqStart: this.jitter(128, 0.06),
      freqEnd: 34,
      gain: 0.24,
      attack: 0.002,
      reverb: 0.44,
    });
    this.playNoise(ctx, {
      buffer: "brown",
      start: now,
      dur: 0.34,
      gain: 0.22,
      filterType: "lowpass",
      freqStart: 1600,
      freqEnd: 220,
      attack: 0.002,
      reverb: 0.48,
    });
  }

  waterSkip(): void {
    const ctx = this.ready();
    if (!ctx || !this.canTrigger("waterSkip", 45, 95)) return;
    const now = ctx.currentTime;
    this.playOsc(ctx, {
      type: "sine",
      start: now,
      dur: 0.11,
      freqStart: this.jitter(290, 0.08),
      freqEnd: 620,
      gain: 0.12,
      attack: 0.003,
      pan: this.microPan(0.3),
      reverb: 0.34,
    });
    this.playNoise(ctx, {
      buffer: "pink",
      start: now + 0.01,
      dur: 0.14,
      gain: 0.095,
      filterType: "bandpass",
      freqStart: 1800,
      freqEnd: 750,
      q: 1.2,
      attack: 0.002,
      reverb: 0.4,
    });
  }

  barrelChainBoom(chainIndex = 0): void {
    const ctx = this.ready();
    if (!ctx || !this.canTrigger("barrelChainBoom", 35, 95)) return;
    const now = ctx.currentTime;
    const boost = 1 + Math.min(chainIndex, 5) * 0.08;
    this.playOsc(ctx, {
      type: "sine",
      start: now,
      dur: 0.26,
      freqStart: 145 * boost,
      freqEnd: 38,
      gain: 0.21,
      attack: 0.002,
      pan: this.microPan(0.45),
      reverb: 0.5,
    });
    this.playNoise(ctx, {
      buffer: "white",
      start: now,
      dur: 0.22,
      gain: 0.16,
      filterType: "lowpass",
      freqStart: 2400 * boost,
      freqEnd: 320,
      attack: 0.001,
      pan: this.microPan(0.45),
      reverb: 0.52,
    });
  }

  spaceLaunch(): void {
    const ctx = this.ready();
    if (!ctx || !this.canTrigger("spaceLaunch", 65, 95)) return;
    const now = ctx.currentTime;
    this.playOsc(ctx, {
      type: "sine",
      start: now,
      dur: 0.42,
      freqStart: 190,
      freqEnd: 680,
      gain: 0.12,
      attack: 0.02,
      reverb: 0.65,
    });
    this.playNoise(ctx, {
      buffer: "pink",
      start: now,
      dur: 0.36,
      gain: 0.08,
      filterType: "bandpass",
      freqStart: 500,
      freqEnd: 2400,
      q: 2.2,
      attack: 0.02,
      reverb: 0.65,
    });
  }

  warpRingChime(combo = 1): void {
    const ctx = this.ready();
    if (!ctx || !this.canTrigger("warpRingChime", 45, 95)) return;
    const now = ctx.currentTime;
    const mult = Math.pow(1.06, Math.min(combo - 1, 8));
    [587.33, 880, 1174.66].forEach((f, i) => {
      this.playOsc(ctx, {
        type: i === 0 ? "triangle" : "sine",
        start: now + i * 0.032,
        dur: 0.32,
        freqStart: f * mult,
        freqEnd: f * mult * 1.03,
        gain: 0.075 - i * 0.012,
        attack: 0.004,
        pan: -0.25 + i * 0.25,
        reverb: 0.64,
      });
    });
  }

  ufoBeam(): void {
    const ctx = this.ready();
    if (!ctx || !this.canTrigger("ufoBeam", 70, 95)) return;
    const now = ctx.currentTime;
    const freqs = [520, 740, 560, 820, 620];
    freqs.forEach((f, i) => {
      this.playOsc(ctx, {
        type: "sine",
        start: now + i * 0.055,
        dur: 0.08,
        freqStart: f,
        freqEnd: f * 1.15,
        gain: 0.085,
        attack: 0.004,
        pan: (i % 2 === 0 ? -0.3 : 0.3),
        reverb: 0.56,
      });
    });
  }

  pinataPop(): void {
    const ctx = this.ready();
    if (!ctx || !this.canTrigger("pinataPop", 60, 95)) return;
    const now = ctx.currentTime;
    // Crisp balloon/piñata POP
    this.playOsc(ctx, {
      type: "sine",
      start: now,
      dur: 0.09,
      freqStart: 420,
      freqEnd: 95,
      gain: 0.22,
      attack: 0.001,
      reverb: 0.36,
    });
    this.playNoise(ctx, {
      buffer: "white",
      start: now,
      dur: 0.07,
      gain: 0.17,
      filterType: "highpass",
      freqStart: 1200,
      attack: 0.001,
      reverb: 0.36,
    });
    this.candyRain();
  }

  candyRain(): void {
    const ctx = this.ready();
    if (!ctx || !this.canTrigger("candyRain", 50, 95)) return;
    const now = ctx.currentTime;
    const notes = [880, 1046.5, 1318.51, 1567.98, 2093];
    notes.forEach((f, i) => {
      this.playOsc(ctx, {
        type: "sine",
        start: now + 0.03 + i * 0.042,
        dur: 0.22,
        freqStart: this.jitter(f, 0.02),
        gain: 0.062,
        attack: 0.002,
        pan: -0.4 + i * 0.2,
        reverb: 0.5,
      });
    });
  }

  gummyBounce(): void {
    const ctx = this.ready();
    if (!ctx || !this.canTrigger("gummyBounce", 40, 95)) return;
    const now = ctx.currentTime;
    this.playOsc(ctx, {
      type: "sine",
      start: now,
      dur: 0.19,
      freqStart: this.jitter(220, 0.08),
      freqEnd: 510,
      gain: 0.15,
      attack: 0.003,
      pan: this.microPan(0.35),
      reverb: 0.3,
    });
  }

  podiumFanfare(): void {
    const ctx = this.ready();
    if (!ctx || !this.canTrigger("podiumFanfare", 150, 95)) return;
    const now = ctx.currentTime;
    const notes = [523.25, 659.25, 783.99, 1046.5, 1318.51];
    notes.forEach((f, i) => {
      this.playOsc(ctx, {
        type: "triangle",
        start: now + i * 0.095,
        dur: i === notes.length - 1 ? 0.65 : 0.24,
        freqStart: f,
        gain: 0.1,
        attack: 0.008,
        pan: -0.3 + i * 0.15,
        reverb: 0.6,
      });
    });
  }


  // ---------------------------------------------------------------------------
  // Upgraded Golf, UI & Mini-Game Signature SFX
  // ---------------------------------------------------------------------------

  clubHit(club: GolfClubKind = "iron", power = 0.85): void {
    const ctx = this.ready();
    if (!ctx || !this.canTrigger("clubHit", 28, 95)) return;
    const p = this.clamp(power, 0.25, 1.35);
    const now = ctx.currentTime;
    const pan = this.microPan(0.06);

    if (club === "putter") {
      // Delicate damped milled-face tap
      this.playOsc(ctx, { type: "triangle", start: now, dur: 0.055, freqStart: this.jitter(1180, 0.04), freqEnd: 540, gain: 0.14 * p, attack: 0.001, pan, reverb: 0.14 });
      this.playNoise(ctx, { buffer: "white", start: now, dur: 0.016, gain: 0.06 * p, filterType: "bandpass", freqStart: 2400, freqEnd: 1400, q: 1.8, attack: 0.0008, pan, reverb: 0.12 });
      return;
    }

    if (club === "driver") {
      // Crisp hollow titanium driver crack + high-Q metallic shell ping + compressed punch
      this.playNoise(ctx, { buffer: "white", start: now, dur: 0.032, gain: 0.22 * p, filterType: "bandpass", freqStart: this.jitter(4400, 0.05), freqEnd: 2300, q: 1.4, attack: 0.0006, pan, reverb: 0.34 });
      this.playOsc(ctx, { type: "sine", start: now, dur: 0.14, freqStart: this.jitter(2680, 0.03), freqEnd: 2420, gain: 0.12 * p, attack: 0.001, pan, reverb: 0.38 });
      this.playOsc(ctx, { type: "triangle", start: now, dur: 0.11, freqStart: this.jitter(420, 0.05), freqEnd: 135, gain: 0.24 * p, attack: 0.001, pan, reverb: 0.25 });
      this.whoosh(p * 0.85);
      return;
    }

    if (club === "wedge") {
      // Crisp grooved wedge nip + soft turf brush
      this.playNoise(ctx, { buffer: "white", start: now, dur: 0.024, gain: 0.15 * p, filterType: "bandpass", freqStart: this.jitter(3250, 0.06), freqEnd: 1950, q: 2.1, attack: 0.0008, pan, reverb: 0.2 });
      this.playOsc(ctx, { type: "triangle", start: now, dur: 0.068, freqStart: this.jitter(1480, 0.05), freqEnd: 580, gain: 0.13 * p, attack: 0.001, pan, reverb: 0.18 });
      this.playNoise(ctx, { buffer: "pink", start: now + 0.012, dur: 0.075, gain: 0.09 * p, filterType: "bandpass", freqStart: 1200, freqEnd: 650, q: 0.9, attack: 0.004, pan, reverb: 0.16 });
      return;
    }

    // Forged iron strike + clean turf divot thump
    this.playNoise(ctx, { buffer: "white", start: now, dur: 0.026, gain: 0.19 * p, filterType: "bandpass", freqStart: this.jitter(3700, 0.05), freqEnd: 1850, q: 1.6, attack: 0.0007, pan, reverb: 0.26 });
    this.playOsc(ctx, { type: "triangle", start: now, dur: 0.095, freqStart: this.jitter(1860, 0.04), freqEnd: 740, gain: 0.14 * p, attack: 0.001, pan, reverb: 0.24 });
    this.playNoise(ctx, { buffer: "brown", start: now + 0.01, dur: 0.09, gain: 0.15 * p, filterType: "lowpass", freqStart: 420, freqEnd: 150, q: 0.8, attack: 0.003, pan, reverb: 0.2 });
    this.whoosh(p * 0.65);
  }

  surfaceLand(surface: GolfSurfaceKind, intensity = 0.75): void {
    const ctx = this.ready();
    if (!ctx || !this.canTrigger("surfaceLand:" + surface, 45, 85)) return;
    const k = this.clamp(intensity, 0.2, 1.3);
    const now = ctx.currentTime;
    const pan = this.microPan(0.16);

    if (surface === "water") {
      // Deep water plop + bubbly splash tail
      this.playOsc(ctx, { type: "sine", start: now, dur: 0.14, freqStart: 360, freqEnd: 120, gain: 0.2 * k, attack: 0.002, pan, reverb: 0.35 });
      this.playOsc(ctx, { type: "sine", start: now + 0.045, dur: 0.12, freqStart: 520, freqEnd: 940, gain: 0.11 * k, attack: 0.006, pan, reverb: 0.32 });
      this.playNoise(ctx, { buffer: "pink", start: now + 0.015, dur: 0.36, gain: 0.22 * k, filterType: "bandpass", freqStart: 1850, freqEnd: 620, q: 0.85, attack: 0.012, pan, reverb: 0.42 });
      return;
    }
    if (surface === "bunker") {
      // Gritty dry bunker sand splash
      this.playNoise(ctx, { buffer: "white", start: now, dur: 0.24, gain: 0.18 * k, filterType: "bandpass", freqStart: 2800, freqEnd: 950, q: 0.9, attack: 0.006, pan, reverb: 0.22 });
      this.playNoise(ctx, { buffer: "brown", start: now, dur: 0.12, gain: 0.14 * k, filterType: "lowpass", freqStart: 320, freqEnd: 110, q: 0.7, attack: 0.003, pan, reverb: 0.15 });
      return;
    }
    if (surface === "rough") {
      // Heavy grassy rustle + damped thud
      this.playNoise(ctx, { buffer: "pink", start: now, dur: 0.18, gain: 0.15 * k, filterType: "bandpass", freqStart: 1550, freqEnd: 700, q: 1.0, attack: 0.004, pan, reverb: 0.18 });
      this.playOsc(ctx, { type: "sine", start: now, dur: 0.075, freqStart: 145, freqEnd: 62, gain: 0.15 * k, attack: 0.002, pan, reverb: 0.12 });
      return;
    }
    // Crisp fairway / green turf thud
    this.playOsc(ctx, { type: "sine", start: now, dur: 0.07, freqStart: this.jitter(170, 0.06), freqEnd: 74, gain: 0.17 * k, attack: 0.0015, pan, reverb: 0.16 });
    this.playNoise(ctx, { buffer: "pink", start: now, dur: 0.055, gain: 0.09 * k, filterType: "lowpass", freqStart: 950, freqEnd: 380, q: 0.8, attack: 0.002, pan, reverb: 0.15 });
  }

  treeHit(kind: "trunk" | "canopy" = "trunk"): void {
    const ctx = this.ready();
    if (!ctx || !this.canTrigger("treeHit:" + kind, 55, 85)) return;
    const now = ctx.currentTime;
    const pan = this.microPan(0.2);
    if (kind === "trunk") {
      // Resonant hollow hardwood trunk knock
      this.playOsc(ctx, { type: "triangle", start: now, dur: 0.12, freqStart: this.jitter(310, 0.08), freqEnd: 145, gain: 0.24, attack: 0.001, pan, reverb: 0.34 });
      this.playOsc(ctx, { type: "sine", start: now, dur: 0.08, freqStart: this.jitter(640, 0.07), freqEnd: 380, gain: 0.13, attack: 0.001, pan, reverb: 0.3 });
      this.playNoise(ctx, { buffer: "white", start: now, dur: 0.025, gain: 0.12, filterType: "bandpass", freqStart: 1900, freqEnd: 900, q: 1.4, attack: 0.001, pan, reverb: 0.24 });
    } else {
      // Crisp dry autumn/summer leaf canopy rustle
      this.playNoise(ctx, { buffer: "pink", start: now, dur: 0.26, gain: 0.17, filterType: "bandpass", freqStart: 2900, freqEnd: 1400, q: 0.75, attack: 0.008, pan, reverb: 0.32 });
      this.playNoise(ctx, { buffer: "white", start: now + 0.03, dur: 0.18, gain: 0.09, filterType: "highpass", freqStart: 3200, freqEnd: 2400, q: 0.7, attack: 0.01, pan, reverb: 0.28 });
    }
  }

  flagstickClank(): void {
    const ctx = this.ready();
    if (!ctx || !this.canTrigger("flagstickClank", 60, 85)) return;
    const now = ctx.currentTime;
    this.playOsc(ctx, { type: "triangle", start: now, dur: 0.16, freqStart: 1420, freqEnd: 1360, gain: 0.16, attack: 0.001, reverb: 0.32 });
    this.playOsc(ctx, { type: "sine", start: now, dur: 0.12, freqStart: 2890, freqEnd: 2740, gain: 0.09, attack: 0.001, reverb: 0.36 });
  }

  cupDrop(): void {
    const ctx = this.ready();
    if (!ctx || !this.canTrigger("cupDrop", 120, 90)) return;
    const now = ctx.currentTime;
    // Authentic 3-bounce hollow cup liner rattle
    const taps = [
      { t: 0.0, f: 740, g: 0.2 },
      { t: 0.075, f: 860, g: 0.15 },
      { t: 0.135, f: 680, g: 0.11 },
    ];
    for (const tap of taps) {
      this.playOsc(ctx, { type: "triangle", start: now + tap.t, dur: 0.055, freqStart: tap.f, freqEnd: tap.f * 0.72, gain: tap.g, attack: 0.001, reverb: 0.35 });
      this.playNoise(ctx, { buffer: "white", start: now + tap.t, dur: 0.018, gain: tap.g * 0.45, filterType: "bandpass", freqStart: 1650, freqEnd: 1100, q: 2.2, attack: 0.0008, reverb: 0.28 });
    }
  }

  golfScoreFanfare(relativeToPar: number, isAce = false): void {
    const ctx = this.ready();
    if (!ctx || !this.canTrigger("golfScoreFanfare", 250, 90)) return;
    const now = ctx.currentTime + 0.18;
    if (isAce || relativeToPar <= -2) {
      // Triumphant Eagle / Hole-in-One brassy chord + crowd applause
      const notes = isAce ? [523.25, 659.25, 783.99, 1046.5, 1318.5] : [523.25, 659.25, 783.99, 1046.5];
      notes.forEach((f, i) => {
        this.playOsc(ctx, { type: "triangle", start: now + i * 0.08, dur: 0.45, freqStart: f, freqEnd: f, gain: 0.14, attack: 0.012, reverb: 0.5 });
      });
      this.playCrowdSwell(ctx, now + 0.06, isAce ? 1.8 : 1.2, isAce ? 0.26 : 0.18);
    } else if (relativeToPar === -1) {
      // Tasteful bright Birdie chime + warm gallery clap
      [587.33, 739.99, 880].forEach((f, i) => {
        this.playOsc(ctx, { type: "sine", start: now + i * 0.075, dur: 0.34, freqStart: f, freqEnd: f, gain: 0.12, attack: 0.01, reverb: 0.42 });
      });
      this.playCrowdSwell(ctx, now + 0.08, 0.9, 0.14);
    } else if (relativeToPar === 0) {
      // Clean warm Par confirmation chord
      [523.25, 659.25].forEach((f, i) => {
        this.playOsc(ctx, { type: "sine", start: now + i * 0.06, dur: 0.24, freqStart: f, freqEnd: f, gain: 0.09, attack: 0.008, reverb: 0.3 });
      });
    }
  }

  duckQuack(): void {
    const ctx = this.ready();
    if (!ctx || !this.canTrigger("duckQuack", 70, 85)) return;
    const now = ctx.currentTime;
    // Playful resonant two-syllable duck quack
    for (let i = 0; i < 2; i++) {
      const t = now + i * 0.11;
      this.playOsc(ctx, { type: "sawtooth", start: t, dur: 0.09, freqStart: this.jitter(680 - i * 60, 0.05), freqEnd: 460 - i * 40, gain: 0.11, attack: 0.006, reverb: 0.22 });
      this.playNoise(ctx, { buffer: "pink", start: t, dur: 0.08, gain: 0.08, filterType: "bandpass", freqStart: 1350, freqEnd: 920, q: 3.2, attack: 0.005, reverb: 0.2 });
    }
  }

  hockeyGoalHorn(): void {
    const ctx = this.ready();
    if (!ctx || !this.canTrigger("hockeyGoalHorn", 300, 90)) return;
    const now = ctx.currentTime;
    // Dual-detuned authentic arena brass goal horn + crowd roar
    for (const freq of [118, 148.5, 236]) {
      this.playOsc(ctx, { type: "sawtooth", start: now, dur: 0.95, freqStart: freq, freqEnd: freq * 0.992, gain: 0.095, attack: 0.025, reverb: 0.55 });
    }
    this.playCrowdSwell(ctx, now + 0.05, 1.4, 0.22);
  }

  gutterThud(): void {
    const ctx = this.ready();
    if (!ctx || !this.canTrigger("gutterThud", 120, 80)) return;
    const now = ctx.currentTime;
    this.playOsc(ctx, { type: "sine", start: now, dur: 0.14, freqStart: 125, freqEnd: 58, gain: 0.18, attack: 0.003, reverb: 0.26 });
    this.playNoise(ctx, { buffer: "brown", start: now, dur: 0.18, gain: 0.12, filterType: "lowpass", freqStart: 280, freqEnd: 110, q: 0.7, attack: 0.005, reverb: 0.22 });
  }

  uiHover(): void {
    const ctx = this.ready();
    if (!ctx || !this.canTrigger("uiHover", 55, 75)) return;
    const now = ctx.currentTime;
    this.playOsc(ctx, { type: "sine", start: now, dur: 0.032, freqStart: 780, freqEnd: 920, gain: 0.045, attack: 0.002, reverb: 0.1 });
  }

  uiBack(): void {
    const ctx = this.ready();
    if (!ctx || !this.canTrigger("uiBack", 80, 80)) return;
    const now = ctx.currentTime;
    this.playOsc(ctx, { type: "triangle", start: now, dur: 0.075, freqStart: 520, freqEnd: 340, gain: 0.075, attack: 0.003, reverb: 0.14 });
  }

  uiProfileSwitch(): void {
    const ctx = this.ready();
    if (!ctx || !this.canTrigger("uiProfileSwitch", 90, 80)) return;
    const now = ctx.currentTime;
    this.playOsc(ctx, { type: "sine", start: now, dur: 0.08, freqStart: 523.25, freqEnd: 523.25, gain: 0.07, attack: 0.003, reverb: 0.18 });
    this.playOsc(ctx, { type: "sine", start: now + 0.055, dur: 0.11, freqStart: 783.99, freqEnd: 783.99, gain: 0.08, attack: 0.003, reverb: 0.22 });
  }

}
