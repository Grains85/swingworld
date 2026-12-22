export type RobotImpactKind = "ice" | "fire" | "water" | "spikes";

type ScheduledNode = OscillatorNode | AudioBufferSourceNode;

export class GameAudio {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private whiteNoiseBuffer: AudioBuffer | null = null;
  private pinkNoiseBuffer: AudioBuffer | null = null;
  private activeNodes = new Set<ScheduledNode>();
  private hoofToggle = false;
  private lastBlockHitMs = 0;

  unlock(): void {
    if (typeof AudioContext === "undefined") return;
    if (!this.ctx || this.ctx.state === "closed") {
      this.ctx = new AudioContext();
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
    if (!ctx) return;
    const p = this.clamp(power, 0.25, 1.3);
    const now = ctx.currentTime;

    // 1. Crisp metallic/composite club-face transient click
    this.playNoise(ctx, {
      buffer: "white",
      start: now,
      dur: 0.024,
      gain: 0.14 * p,
      filterType: "bandpass",
      freqStart: this.jitter(3600, 0.07),
      freqEnd: 2400,
      q: 1.7,
      attack: 0.001,
    });

    // 2. Resonant clubhead THWACK body
    this.playOsc(ctx, {
      type: "triangle",
      start: now,
      dur: 0.075,
      freqStart: this.jitter(420 * (0.9 + 0.15 * p), 0.06),
      freqEnd: 112,
      gain: 0.15 * p,
      attack: 0.001,
    });

    // 3. Warm low-end compression thump
    this.playOsc(ctx, {
      type: "sine",
      start: now,
      dur: 0.12,
      freqStart: this.jitter(145, 0.05),
      freqEnd: 56,
      gain: 0.14 * p,
      attack: 0.002,
    });

    // 4. Subtle titanium face ring overtone
    this.playOsc(ctx, {
      type: "sine",
      start: now,
      dur: 0.055,
      freqStart: this.jitter(2050, 0.06),
      freqEnd: 1850,
      gain: 0.032 * p,
      attack: 0.001,
    });
  }

  whoosh(power = 0.85): void {
    const ctx = this.ready();
    if (!ctx) return;
    const p = this.clamp(power, 0.3, 1.3);
    const now = ctx.currentTime;

    // Doppler-like airy ball flight sweep
    this.playNoise(ctx, {
      buffer: "pink",
      start: now,
      dur: 0.28,
      gain: 0.085 * p,
      filterType: "bandpass",
      freqStart: this.jitter(680, 0.06),
      freqMid: this.jitter(2150 * (0.85 + 0.2 * p), 0.06),
      freqMidAt: 0.09,
      freqEnd: 460,
      q: 1.5,
      attack: 0.045,
    });
  }

  bounce(intensity = 0.75): void {
    const ctx = this.ready();
    if (!ctx) return;
    const v = this.clamp(intensity, 0.2, 1.2);
    const now = ctx.currentTime;

    // Ground/turf thud
    this.playOsc(ctx, {
      type: "sine",
      start: now,
      dur: 0.09,
      freqStart: this.jitter(155, 0.08),
      freqEnd: 52,
      gain: 0.11 * v,
      attack: 0.002,
    });
    this.playNoise(ctx, {
      buffer: "pink",
      start: now,
      dur: 0.05,
      gain: 0.055 * v,
      filterType: "lowpass",
      freqStart: this.jitter(720, 0.08),
      freqEnd: 320,
      attack: 0.002,
    });
  }

  // ---------------------------------------------------------------------------
  // Pony & Horse Games
  // ---------------------------------------------------------------------------

  gallop(): void {
    const ctx = this.ready();
    if (!ctx) return;
    const now = ctx.currentTime;
    this.hoofToggle = !this.hoofToggle;
    const pitchScale = this.hoofToggle ? 1.0 : 1.14;

    // Crisp hollow hoofbeat "clip-clop"
    this.playNoise(ctx, {
      buffer: "white",
      start: now,
      dur: 0.038,
      gain: 0.055,
      filterType: "bandpass",
      freqStart: this.jitter(1050 * pitchScale, 0.06),
      freqEnd: 780 * pitchScale,
      q: 4.2,
      attack: 0.001,
    });

    // Soft turf hoof thump
    this.playOsc(ctx, {
      type: "sine",
      start: now,
      dur: 0.055,
      freqStart: this.jitter(122 * pitchScale, 0.06),
      freqEnd: 58,
      gain: 0.06,
      attack: 0.002,
    });
  }

  nicker(): void {
    const ctx = this.ready();
    if (!ctx) return;
    const now = ctx.currentTime;
    const base = this.jitter(440, 0.06);

    // Friendly warm horse whinny with vibrato + formant bandpass sweep
    const osc = ctx.createOscillator();
    const lfo = ctx.createOscillator();
    const lfoGain = ctx.createGain();
    const formant = ctx.createBiquadFilter();
    const gain = ctx.createGain();

    osc.type = "sawtooth";
    osc.frequency.setValueAtTime(base, now);
    osc.frequency.exponentialRampToValueAtTime(base * 1.46, now + 0.11);
    osc.frequency.exponentialRampToValueAtTime(base * 0.88, now + 0.34);

    lfo.type = "sine";
    lfo.frequency.setValueAtTime(15, now);
    lfoGain.gain.setValueAtTime(26, now);
    lfo.connect(lfoGain);
    lfoGain.connect(osc.frequency);

    formant.type = "bandpass";
    formant.Q.setValueAtTime(3.0, now);
    formant.frequency.setValueAtTime(1050, now);
    formant.frequency.exponentialRampToValueAtTime(1700, now + 0.12);
    formant.frequency.exponentialRampToValueAtTime(880, now + 0.34);

    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(0.09, now + 0.035);
    gain.gain.setValueAtTime(0.085, now + 0.14);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.36);

    osc.connect(formant);
    formant.connect(gain);
    gain.connect(this.output(ctx));

    this.trackAndRun(osc, now, now + 0.37);
    this.trackAndRun(lfo, now, now + 0.37);

    // Gentle breathy snort layer
    this.playNoise(ctx, {
      buffer: "pink",
      start: now + 0.01,
      dur: 0.24,
      gain: 0.03,
      filterType: "bandpass",
      freqStart: 1300,
      freqEnd: 780,
      q: 2.0,
      attack: 0.025,
    });
  }

  eat(): void {
    const ctx = this.ready();
    if (!ctx) return;
    const now = ctx.currentTime;

    // Two crisp apple/carrot CRUNCH-CRUNCH bursts
    for (let i = 0; i < 2; i++) {
      const t = now + i * 0.115;
      const f = i === 0 ? 2200 : 2650;
      this.playNoise(ctx, {
        buffer: "white",
        start: t,
        dur: 0.068,
        gain: 0.095,
        filterType: "bandpass",
        freqStart: this.jitter(f, 0.07),
        freqEnd: f * 0.65,
        q: 1.4,
        attack: 0.004,
      });
      this.playOsc(ctx, {
        type: "triangle",
        start: t,
        dur: 0.045,
        freqStart: this.jitter(360 + i * 45, 0.07),
        freqEnd: 155,
        gain: 0.055,
        attack: 0.002,
      });
    }
  }

  jump(): void {
    const ctx = this.ready();
    if (!ctx) return;
    const now = ctx.currentTime;

    // Elastic upward leap sweep
    this.playOsc(ctx, {
      type: "triangle",
      start: now,
      dur: 0.19,
      freqStart: this.jitter(220, 0.05),
      freqEnd: this.jitter(620, 0.05),
      gain: 0.09,
      attack: 0.008,
    });

    // Airy lift whoosh
    this.playNoise(ctx, {
      buffer: "pink",
      start: now,
      dur: 0.15,
      gain: 0.045,
      filterType: "bandpass",
      freqStart: 900,
      freqEnd: 2400,
      q: 1.6,
      attack: 0.015,
    });

    // Bright peak chime accent
    this.playOsc(ctx, {
      type: "sine",
      start: now + 0.1,
      dur: 0.12,
      freqStart: this.jitter(880, 0.04),
      gain: 0.045,
      attack: 0.006,
    });
  }

  bubble(): void {
    const ctx = this.ready();
    if (!ctx) return;
    const now = ctx.currentTime;
    const freqs = [340, 490, 660];
    for (let i = 0; i < freqs.length; i++) {
      const t = now + i * 0.065;
      const f = this.jitter(freqs[i], 0.07);
      this.playOsc(ctx, {
        type: "sine",
        start: t,
        dur: 0.075,
        freqStart: f,
        freqEnd: f * 1.9,
        gain: 0.055,
        attack: 0.005,
      });
    }
  }

  sparkle(): void {
    const ctx = this.ready();
    if (!ctx) return;
    const now = ctx.currentTime;
    // Magical harp sparkle arpeggio (C6–E6–G6–B6–C7)
    const notes = [1046.5, 1318.5, 1567.98, 1975.53, 2093.0];
    for (let i = 0; i < notes.length; i++) {
      this.playOsc(ctx, {
        type: "sine",
        start: now + i * 0.048,
        dur: 0.22,
        freqStart: this.jitter(notes[i], 0.015),
        gain: 0.042,
        attack: 0.004,
      });
    }
  }

  // ---------------------------------------------------------------------------
  // Celebrations & Straffläggaren (Fotboll, Bandy, Hockey)
  // ---------------------------------------------------------------------------

  cheer(): void {
    const ctx = this.ready();
    if (!ctx) return;
    const now = ctx.currentTime;

    // Warm crowd cheer / applause swell
    this.playNoise(ctx, {
      buffer: "pink",
      start: now,
      dur: 0.62,
      gain: 0.07,
      filterType: "bandpass",
      freqStart: 1200,
      freqMid: 1850,
      freqMidAt: 0.2,
      freqEnd: 950,
      q: 0.9,
      attack: 0.07,
    });

    // Bright celebratory fanfare arpeggio + sparkle chord
    const notes = [523.25, 659.25, 783.99, 1046.5, 1318.51];
    notes.forEach((n, idx) => {
      const t = now + idx * 0.075;
      this.playOsc(ctx, {
        type: "triangle",
        start: t,
        dur: idx >= 3 ? 0.36 : 0.16,
        freqStart: n,
        gain: 0.068,
        attack: 0.006,
      });
      this.playOsc(ctx, {
        type: "sine",
        start: t,
        dur: idx >= 3 ? 0.4 : 0.15,
        freqStart: n * 2,
        gain: 0.025,
        attack: 0.006,
      });
    });
  }

  goal(): void {
    const ctx = this.ready();
    if (!ctx) return;
    const now = ctx.currentTime;

    // 1. Stadium crowd roar (dual-band pink noise swell)
    this.playNoise(ctx, {
      buffer: "pink",
      start: now,
      dur: 0.92,
      gain: 0.12,
      filterType: "bandpass",
      freqStart: 850,
      freqMid: 1550,
      freqMidAt: 0.24,
      freqEnd: 720,
      q: 0.85,
      attack: 0.065,
    });
    this.playNoise(ctx, {
      buffer: "white",
      start: now + 0.03,
      dur: 0.72,
      gain: 0.045,
      filterType: "bandpass",
      freqStart: 2400,
      freqEnd: 1500,
      q: 1.1,
      attack: 0.08,
    });

    // 2. Punchy stadium goal horn (warm detuned sawtooth through lowpass)
    this.playFilteredOsc(ctx, {
      type: "sawtooth",
      start: now,
      dur: 0.38,
      freqStart: 261.63,
      gain: 0.065,
      filterFreq: 1450,
      attack: 0.015,
    });
    this.playFilteredOsc(ctx, {
      type: "sawtooth",
      start: now,
      dur: 0.38,
      freqStart: 392.0,
      gain: 0.055,
      filterFreq: 1650,
      attack: 0.015,
    });

    // 3. Jubilant victory brass/chime triad
    const triad = [523.25, 659.25, 783.99, 1046.5];
    triad.forEach((n, i) => {
      const t = now + 0.06 + i * 0.08;
      this.playOsc(ctx, {
        type: "triangle",
        start: t,
        dur: i === triad.length - 1 ? 0.45 : 0.2,
        freqStart: n,
        gain: 0.072,
        attack: 0.008,
      });
    });
  }

  save(): void {
    const ctx = this.ready();
    if (!ctx) return;
    const now = ctx.currentTime;

    // Firm leather goalkeeper glove THUMP
    this.playOsc(ctx, {
      type: "sine",
      start: now,
      dur: 0.11,
      freqStart: this.jitter(178, 0.05),
      freqEnd: 62,
      gain: 0.13,
      attack: 0.002,
    });
    this.playNoise(ctx, {
      buffer: "pink",
      start: now,
      dur: 0.065,
      gain: 0.08,
      filterType: "lowpass",
      freqStart: 820,
      freqEnd: 300,
      attack: 0.002,
    });

    // Sympathetic downward crowd "oooh"
    this.playFilteredOsc(ctx, {
      type: "triangle",
      start: now + 0.05,
      dur: 0.34,
      freqStart: 330,
      freqEnd: 195,
      gain: 0.055,
      filterFreq: 720,
      attack: 0.04,
    });
    this.playNoise(ctx, {
      buffer: "pink",
      start: now + 0.06,
      dur: 0.36,
      gain: 0.045,
      filterType: "bandpass",
      freqStart: 680,
      freqEnd: 360,
      q: 1.6,
      attack: 0.05,
    });
  }

  post(): void {
    const ctx = this.ready();
    if (!ctx) return;
    const now = ctx.currentTime;
    const base = this.jitter(880, 0.03);

    // Metallic strike transient
    this.playNoise(ctx, {
      buffer: "white",
      start: now,
      dur: 0.022,
      gain: 0.1,
      filterType: "highpass",
      freqStart: 2800,
      attack: 0.001,
    });

    // Unmistakable resonant metallic goalpost PING! (inharmonic partials)
    const partials: Array<[number, number, number]> = [
      [1.0, 0.11, 0.46],
      [1.528, 0.075, 0.38],
      [2.395, 0.048, 0.28],
      [3.62, 0.025, 0.18],
    ];
    for (const [ratio, gain, dur] of partials) {
      this.playOsc(ctx, {
        type: "sine",
        start: now,
        dur,
        freqStart: base * ratio,
        gain,
        attack: 0.001,
      });
    }
  }

  boardBounce(): void {
    const ctx = this.ready();
    if (!ctx) return;
    const now = ctx.currentTime;

    // Crisp hollow wooden hockey-board BANG + slight arcade bumper bounce
    this.playOsc(ctx, {
      type: "triangle",
      start: now,
      dur: 0.095,
      freqStart: this.jitter(195, 0.07),
      freqEnd: 82,
      gain: 0.13,
      attack: 0.001,
    });
    this.playNoise(ctx, {
      buffer: "white",
      start: now,
      dur: 0.055,
      gain: 0.085,
      filterType: "bandpass",
      freqStart: this.jitter(980, 0.08),
      freqEnd: 520,
      q: 1.8,
      attack: 0.001,
    });
    // Subtle springy tonal rebound (works great for bowling bumpers & hockey boards)
    this.playOsc(ctx, {
      type: "sine",
      start: now + 0.01,
      dur: 0.095,
      freqStart: this.jitter(270, 0.06),
      freqEnd: this.jitter(410, 0.06),
      gain: 0.05,
      attack: 0.004,
    });
  }

  gate(): void {
    const ctx = this.ready();
    if (!ctx) return;
    const now = ctx.currentTime;
    // Sparkling checkpoint chime
    const notes = [739.99, 987.77, 1479.98];
    notes.forEach((f, i) => {
      this.playOsc(ctx, {
        type: "sine",
        start: now + i * 0.055,
        dur: 0.2,
        freqStart: this.jitter(f, 0.02),
        gain: 0.062 - i * 0.01,
        attack: 0.003,
      });
    });
  }

  kick(): void {
    const ctx = this.ready();
    if (!ctx) return;
    const now = ctx.currentTime;
    // Deep leather football kick thump
    this.playOsc(ctx, {
      type: "sine",
      start: now,
      dur: 0.11,
      freqStart: this.jitter(165, 0.06),
      freqEnd: 54,
      gain: 0.15,
      attack: 0.002,
    });
    this.playNoise(ctx, {
      buffer: "pink",
      start: now,
      dur: 0.04,
      gain: 0.08,
      filterType: "bandpass",
      freqStart: 1200,
      freqEnd: 600,
      q: 1.2,
      attack: 0.001,
    });
  }

  slap(): void {
    const ctx = this.ready();
    if (!ctx) return;
    const now = ctx.currentTime;
    // Crisp hockey slapshot crack
    this.playNoise(ctx, {
      buffer: "white",
      start: now,
      dur: 0.032,
      gain: 0.15,
      filterType: "bandpass",
      freqStart: this.jitter(2900, 0.08),
      freqEnd: 1400,
      q: 1.5,
      attack: 0.001,
    });
    this.playOsc(ctx, {
      type: "triangle",
      start: now,
      dur: 0.065,
      freqStart: this.jitter(310, 0.06),
      freqEnd: 95,
      gain: 0.12,
      attack: 0.001,
    });
  }

  // ---------------------------------------------------------------------------
  // Blockkaos & Bowling
  // ---------------------------------------------------------------------------

  blockHit(): void {
    const ctx = this.ready();
    if (!ctx) return;
    const perfNow = typeof performance !== "undefined" ? performance.now() : Date.now();
    if (perfNow - this.lastBlockHitMs < 24 && this.activeNodes.size > 14) return;
    this.lastBlockHitMs = perfNow;

    const now = ctx.currentTime;
    const base = this.jitter(290, 0.18);

    // Crisp woody/voxel knock
    this.playOsc(ctx, {
      type: "triangle",
      start: now,
      dur: 0.065,
      freqStart: base,
      freqEnd: base * 0.55,
      gain: 0.085,
      attack: 0.001,
    });
    this.playNoise(ctx, {
      buffer: "white",
      start: now,
      dur: 0.045,
      gain: 0.065,
      filterType: "bandpass",
      freqStart: this.jitter(1450, 0.16),
      freqEnd: 850,
      q: 2.2,
      attack: 0.001,
    });
  }

  collapse(): void {
    const ctx = this.ready();
    if (!ctx) return;
    const now = ctx.currentTime;

    // Deep tumbling rubble / pin-scatter rumble
    this.playNoise(ctx, {
      buffer: "pink",
      start: now,
      dur: 0.34,
      gain: 0.11,
      filterType: "lowpass",
      freqStart: 640,
      freqEnd: 210,
      attack: 0.008,
    });
    this.playOsc(ctx, {
      type: "sine",
      start: now,
      dur: 0.22,
      freqStart: this.jitter(125, 0.06),
      freqEnd: 46,
      gain: 0.1,
      attack: 0.003,
    });

    // Staggered cascading wooden/stone clatter taps
    const offsets = [0, 0.042, 0.088, 0.145, 0.21];
    for (let i = 0; i < offsets.length; i++) {
      const t = now + offsets[i] + Math.random() * 0.015;
      const tapGain = 0.075 * (1 - i * 0.12);
      const tapFreq = this.jitter(340 - i * 28, 0.18);
      this.playOsc(ctx, {
        type: "triangle",
        start: t,
        dur: 0.055,
        freqStart: tapFreq,
        freqEnd: tapFreq * 0.58,
        gain: tapGain,
        attack: 0.001,
      });
      this.playNoise(ctx, {
        buffer: "white",
        start: t,
        dur: 0.036,
        gain: tapGain * 0.8,
        filterType: "bandpass",
        freqStart: this.jitter(1650 - i * 140, 0.15),
        freqEnd: 900,
        q: 2.5,
        attack: 0.001,
      });
    }
  }

  explode(): void {
    const ctx = this.ready();
    if (!ctx) return;
    const now = ctx.currentTime;

    // 1. Sub-bass punchy boom
    this.playOsc(ctx, {
      type: "sine",
      start: now,
      dur: 0.36,
      freqStart: this.jitter(115, 0.06),
      freqEnd: 28,
      gain: 0.18,
      attack: 0.002,
    });

    // 2. Crisp initial blast crack
    this.playNoise(ctx, {
      buffer: "white",
      start: now,
      dur: 0.045,
      gain: 0.13,
      filterType: "highpass",
      freqStart: 1400,
      attack: 0.001,
    });

    // 3. Warm crackling low-passed roar tail
    this.playNoise(ctx, {
      buffer: "pink",
      start: now + 0.01,
      dur: 0.48,
      gain: 0.16,
      filterType: "lowpass",
      freqStart: 920,
      freqEnd: 150,
      attack: 0.006,
    });

    // 4. Subtle crackling ember pops
    for (let i = 0; i < 3; i++) {
      this.playNoise(ctx, {
        buffer: "white",
        start: now + 0.08 + i * 0.09 + Math.random() * 0.03,
        dur: 0.025,
        gain: 0.045,
        filterType: "bandpass",
        freqStart: this.jitter(2600, 0.2),
        q: 2.5,
        attack: 0.001,
      });
    }
  }

  tnt(): void {
    this.explode();
    const ctx = this.ready();
    if (!ctx) return;
    // Secondary chain rumble slightly delayed
    const now = ctx.currentTime + 0.09;
    this.playOsc(ctx, {
      type: "sawtooth",
      start: now,
      dur: 0.32,
      freqStart: 78,
      freqEnd: 26,
      gain: 0.08,
      attack: 0.005,
    });
  }

  gold(): void {
    this.sparkle();
  }

  bumper(): void {
    const ctx = this.ready();
    if (!ctx) return;
    const now = ctx.currentTime;
    // Bouncy arcade BOING! with upward pitch bend
    this.playOsc(ctx, {
      type: "sine",
      start: now,
      dur: 0.18,
      freqStart: this.jitter(240, 0.06),
      freqEnd: this.jitter(590, 0.06),
      gain: 0.12,
      attack: 0.003,
    });
    this.playOsc(ctx, {
      type: "triangle",
      start: now,
      dur: 0.12,
      freqStart: this.jitter(480, 0.06),
      freqEnd: this.jitter(820, 0.06),
      gain: 0.055,
      attack: 0.003,
    });
  }

  pinCrash(): void {
    this.collapse();
  }

  strike(): void {
    this.collapse();
    this.cheer();
  }

  roll(): void {
    const ctx = this.ready();
    if (!ctx) return;
    const now = ctx.currentTime;
    // Smooth hardwood bowling lane roll rumble
    this.playNoise(ctx, {
      buffer: "pink",
      start: now,
      dur: 0.45,
      gain: 0.05,
      filterType: "lowpass",
      freqStart: 220,
      freqEnd: 160,
      attack: 0.05,
    });
  }

  // ---------------------------------------------------------------------------
  // Robot Train, Robot Field & Zombie Train
  // ---------------------------------------------------------------------------

  robotImpact(kind: RobotImpactKind): void {
    if (kind === "fire") {
      this.explode();
      return;
    }
    const ctx = this.ready();
    if (!ctx) return;
    const now = ctx.currentTime;

    if (kind === "ice") {
      // Shimmering glass/crystal shatter + cold chimes
      this.playNoise(ctx, {
        buffer: "white",
        start: now,
        dur: 0.15,
        gain: 0.09,
        filterType: "highpass",
        freqStart: 4200,
        attack: 0.001,
      });
      const shards = [1680, 2290, 2860, 3540, 4180];
      shards.forEach((f, i) => {
        this.playOsc(ctx, {
          type: "sine",
          start: now + i * 0.018,
          dur: 0.24 - i * 0.02,
          freqStart: this.jitter(f, 0.04),
          gain: 0.045 - i * 0.005,
          attack: 0.001,
        });
      });
      return;
    }

    if (kind === "water") {
      // Juicy liquid SPLASH (swept resonant bandpass noise + bubbling droplets)
      this.playNoise(ctx, {
        buffer: "pink",
        start: now,
        dur: 0.36,
        gain: 0.13,
        filterType: "bandpass",
        freqStart: 1950,
        freqMid: 560,
        freqMidAt: 0.13,
        freqEnd: 1250,
        q: 2.0,
        attack: 0.008,
      });
      const drops = [340, 460, 610, 780];
      drops.forEach((f, i) => {
        const t = now + 0.04 + i * 0.055;
        const startF = this.jitter(f, 0.07);
        this.playOsc(ctx, {
          type: "sine",
          start: t,
          dur: 0.085,
          freqStart: startF,
          freqEnd: startF * 1.85,
          gain: 0.055,
          attack: 0.004,
        });
      });
      return;
    }

    // "spikes": sharp metallic CLANG + crunchy mechanical impact
    this.playNoise(ctx, {
      buffer: "white",
      start: now,
      dur: 0.095,
      gain: 0.11,
      filterType: "bandpass",
      freqStart: 3200,
      freqEnd: 1600,
      q: 1.8,
      attack: 0.001,
    });
    const clang = [760, 1185, 1870, 2640];
    clang.forEach((f, i) => {
      this.playOsc(ctx, {
        type: i % 2 === 0 ? "triangle" : "square",
        start: now,
        dur: 0.18 - i * 0.025,
        freqStart: this.jitter(f, 0.04),
        gain: (i % 2 === 0 ? 0.06 : 0.022),
        attack: 0.001,
      });
    });
    this.playOsc(ctx, {
      type: "sine",
      start: now,
      dur: 0.09,
      freqStart: 160,
      freqEnd: 58,
      gain: 0.1,
      attack: 0.001,
    });
  }

  whistle(): void {
    const ctx = this.ready();
    if (!ctx) return;
    const now = ctx.currentTime;
    // Cheerful dual-tone steam train whistle (F#5 + A#5) with airy steam hiss
    const tones = [739.99, 932.33];
    for (const f of tones) {
      this.playFilteredOsc(ctx, {
        type: "triangle",
        start: now,
        dur: 0.34,
        freqStart: f * 0.96,
        freqEnd: f,
        gain: 0.065,
        filterFreq: 2400,
        attack: 0.035,
      });
    }
    this.playNoise(ctx, {
      buffer: "white",
      start: now,
      dur: 0.32,
      gain: 0.032,
      filterType: "bandpass",
      freqStart: 2800,
      freqEnd: 2200,
      q: 1.8,
      attack: 0.03,
    });
  }

  zap(): void {
    const ctx = this.ready();
    if (!ctx) return;
    const now = ctx.currentTime;
    // Punchy sci-fi robot zap
    this.playFilteredOsc(ctx, {
      type: "sawtooth",
      start: now,
      dur: 0.16,
      freqStart: this.jitter(1280, 0.06),
      freqEnd: 220,
      gain: 0.075,
      filterFreq: 2800,
      attack: 0.002,
    });
  }

  coreHit(): void {
    const ctx = this.ready();
    if (!ctx) return;
    const now = ctx.currentTime;

    // Punchy sci-fi energy sweep + shimmering power chime
    this.playFilteredOsc(ctx, {
      type: "sawtooth",
      start: now,
      dur: 0.28,
      freqStart: this.jitter(360, 0.04),
      freqEnd: 1280,
      gain: 0.075,
      filterFreq: 2600,
      attack: 0.006,
    });
    this.playOsc(ctx, {
      type: "triangle",
      start: now + 0.07,
      dur: 0.34,
      freqStart: 880,
      freqEnd: 1318.5,
      gain: 0.065,
      attack: 0.006,
    });
    this.playOsc(ctx, {
      type: "sine",
      start: now + 0.12,
      dur: 0.3,
      freqStart: 1760,
      gain: 0.04,
      attack: 0.005,
    });
  }

  zombieDance(): void {
    const ctx = this.ready();
    if (!ctx) return;
    const now = ctx.currentTime;
    // Funky playful pentatonic disco-boogie pluck
    const notes = [261.63, 311.13, 349.23, 392.0, 466.16, 523.25];
    const base = notes[Math.floor(Math.random() * notes.length)];

    this.playFilteredOsc(ctx, {
      type: "sawtooth",
      start: now,
      dur: 0.13,
      freqStart: base,
      freqEnd: base * 1.03,
      gain: 0.065,
      filterFreq: 1600,
      attack: 0.004,
    });
    this.playOsc(ctx, {
      type: "triangle",
      start: now + 0.065,
      dur: 0.15,
      freqStart: base * 1.25,
      gain: 0.06,
      attack: 0.005,
    });
  }

  // ---------------------------------------------------------------------------
  // UI & Menu Navigation
  // ---------------------------------------------------------------------------

  ui(): void {
    const ctx = this.ready();
    if (!ctx) return;
    const now = ctx.currentTime;
    this.playOsc(ctx, {
      type: "sine",
      start: now,
      dur: 0.055,
      freqStart: this.jitter(620, 0.03),
      freqEnd: 780,
      gain: 0.055,
      attack: 0.002,
    });
  }

  choose(): void {
    const ctx = this.ready();
    if (!ctx) return;
    const now = ctx.currentTime;
    // Pleasant crisp ascending marimba/chime confirmation
    this.playOsc(ctx, {
      type: "triangle",
      start: now,
      dur: 0.095,
      freqStart: 587.33,
      gain: 0.072,
      attack: 0.003,
    });
    this.playOsc(ctx, {
      type: "sine",
      start: now + 0.055,
      dur: 0.15,
      freqStart: 880.0,
      gain: 0.068,
      attack: 0.003,
    });
    this.playOsc(ctx, {
      type: "sine",
      start: now + 0.055,
      dur: 0.13,
      freqStart: 1318.51,
      gain: 0.025,
      attack: 0.003,
    });
  }

  retry(): void {
    const ctx = this.ready();
    if (!ctx) return;
    const now = ctx.currentTime;
    // Gentle encouraging soft wood-marimba two-note step (never harsh)
    this.playOsc(ctx, {
      type: "triangle",
      start: now,
      dur: 0.1,
      freqStart: 329.63,
      gain: 0.065,
      attack: 0.004,
    });
    this.playOsc(ctx, {
      type: "sine",
      start: now + 0.08,
      dur: 0.14,
      freqStart: 246.94,
      gain: 0.06,
      attack: 0.005,
    });
  }

  // ---------------------------------------------------------------------------
  // Internal Web Audio Engine
  // ---------------------------------------------------------------------------

  private ready(): AudioContext | null {
    const ctx = this.ctx;
    if (!ctx || ctx.state === "closed") return null;
    if (!this.masterGain) this.initMasterChain(ctx);
    return ctx;
  }

  private initMasterChain(ctx: AudioContext): void {
    const master = ctx.createGain();
    master.gain.value = 0.88;
    this.masterGain = master;

    if (typeof ctx.createDynamicsCompressor === "function") {
      const comp = ctx.createDynamicsCompressor();
      comp.threshold.value = -14;
      comp.knee.value = 18;
      comp.ratio.value = 6;
      comp.attack.value = 0.004;
      comp.release.value = 0.18;
      master.connect(comp);
      comp.connect(ctx.destination);
    } else {
      master.connect(ctx.destination);
    }

    this.whiteNoiseBuffer = this.buildNoiseBuffer(ctx, "white", 1.5);
    this.pinkNoiseBuffer = this.buildNoiseBuffer(ctx, "pink", 1.5);
  }

  private output(ctx: AudioContext): AudioNode {
    return this.masterGain ?? ctx.destination;
  }

  private buildNoiseBuffer(ctx: AudioContext, kind: "white" | "pink", seconds: number): AudioBuffer {
    const length = Math.max(1, Math.floor(ctx.sampleRate * seconds));
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    if (kind === "white") {
      for (let i = 0; i < length; i++) {
        data[i] = Math.random() * 2 - 1;
      }
      return buffer;
    }
    // Paul Kellet's pink noise filter for warm, natural soundscapes
    let b0 = 0;
    let b1 = 0;
    let b2 = 0;
    let b3 = 0;
    let b4 = 0;
    let b5 = 0;
    let b6 = 0;
    for (let i = 0; i < length; i++) {
      const white = Math.random() * 2 - 1;
      b0 = 0.99886 * b0 + white * 0.0555179;
      b1 = 0.99332 * b1 + white * 0.0750759;
      b2 = 0.96900 * b2 + white * 0.1538520;
      b3 = 0.86650 * b3 + white * 0.3104856;
      b4 = 0.55000 * b4 + white * 0.5329522;
      b5 = -0.7616 * b5 - white * 0.0168980;
      data[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362) * 0.14;
      b6 = white * 0.115926;
    }
    return buffer;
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
    },
  ): void {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    const attack = opts.attack ?? 0.003;
    const end = opts.start + opts.dur;

    osc.type = opts.type;
    osc.frequency.setValueAtTime(Math.max(20, opts.freqStart), opts.start);
    if (opts.freqEnd !== undefined) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, opts.freqEnd), end);
    }

    gain.gain.setValueAtTime(0.0001, opts.start);
    gain.gain.linearRampToValueAtTime(Math.max(0.0002, opts.gain), opts.start + attack);
    gain.gain.exponentialRampToValueAtTime(0.0001, end);

    osc.connect(gain);
    gain.connect(this.output(ctx));
    this.trackAndRun(osc, opts.start, end + 0.01);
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
    },
  ): void {
    const osc = ctx.createOscillator();
    const filter = ctx.createBiquadFilter();
    const gain = ctx.createGain();
    const attack = opts.attack ?? 0.005;
    const end = opts.start + opts.dur;

    osc.type = opts.type;
    osc.frequency.setValueAtTime(Math.max(20, opts.freqStart), opts.start);
    if (opts.freqEnd !== undefined) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, opts.freqEnd), end);
    }

    filter.type = "lowpass";
    filter.frequency.setValueAtTime(opts.filterFreq, opts.start);

    gain.gain.setValueAtTime(0.0001, opts.start);
    gain.gain.linearRampToValueAtTime(Math.max(0.0002, opts.gain), opts.start + attack);
    gain.gain.exponentialRampToValueAtTime(0.0001, end);

    osc.connect(filter);
    filter.connect(gain);
    gain.connect(this.output(ctx));
    this.trackAndRun(osc, opts.start, end + 0.01);
  }

  private playNoise(
    ctx: AudioContext,
    opts: {
      buffer: "white" | "pink";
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
    },
  ): void {
    const buffer =
      opts.buffer === "pink"
        ? (this.pinkNoiseBuffer ?? this.buildNoiseBuffer(ctx, "pink", Math.max(0.5, opts.dur)))
        : (this.whiteNoiseBuffer ?? this.buildNoiseBuffer(ctx, "white", Math.max(0.5, opts.dur)));

    const src = ctx.createBufferSource();
    src.buffer = buffer;
    src.loop = opts.dur > buffer.duration;

    const filter = ctx.createBiquadFilter();
    filter.type = opts.filterType;
    if (opts.q !== undefined) filter.Q.setValueAtTime(opts.q, opts.start);
    filter.frequency.setValueAtTime(Math.max(40, opts.freqStart), opts.start);
    const end = opts.start + opts.dur;
    if (opts.freqMid !== undefined && opts.freqMidAt !== undefined) {
      filter.frequency.exponentialRampToValueAtTime(Math.max(40, opts.freqMid), opts.start + opts.freqMidAt);
    }
    if (opts.freqEnd !== undefined) {
      filter.frequency.exponentialRampToValueAtTime(Math.max(40, opts.freqEnd), end);
    }

    const gain = ctx.createGain();
    const attack = opts.attack ?? 0.004;
    gain.gain.setValueAtTime(0.0001, opts.start);
    gain.gain.linearRampToValueAtTime(Math.max(0.0002, opts.gain), opts.start + attack);
    gain.gain.exponentialRampToValueAtTime(0.0001, end);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.output(ctx));
    this.trackAndRun(src, opts.start, end + 0.01);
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
    node.stop(stopTime);
  }

  private jitter(value: number, pct = 0.05): number {
    return value * (1 + (Math.random() * 2 - 1) * pct);
  }

  private clamp(value: number, min: number, max: number): number {
    return Math.min(max, Math.max(min, value));
  }

  // ---------------------------------------------------------------------------
  // Dartboard Championship Audio
  // ---------------------------------------------------------------------------

  dartHit(ring: "inner-bull" | "outer-bull" | "triple" | "double" | "single" | "miss"): void {
    const ctx = this.ready();
    if (!ctx) return;
    const now = ctx.currentTime;

    this.playOsc(ctx, {
      type: "sine",
      start: now,
      dur: 0.09,
      freqStart: ring === "miss" ? 115 : 155,
      freqEnd: 52,
      gain: ring === "miss" ? 0.16 : 0.26,
      attack: 0.002,
    });
    this.playNoise(ctx, {
      buffer: "pink",
      start: now,
      dur: 0.045,
      gain: 0.14,
      filterType: "bandpass",
      freqStart: ring === "miss" ? 650 : 1250,
      freqEnd: 500,
      q: 1.4,
    });

    if (ring === "inner-bull") {
      this.playOsc(ctx, { type: "triangle", start: now + 0.02, dur: 0.28, freqStart: 880, freqEnd: 880, gain: 0.14, attack: 0.004 });
      this.playOsc(ctx, { type: "sine", start: now + 0.07, dur: 0.36, freqStart: 1318.5, freqEnd: 1318.5, gain: 0.13, attack: 0.004 });
    } else if (ring === "triple") {
      this.playOsc(ctx, { type: "triangle", start: now + 0.015, dur: 0.22, freqStart: 784, freqEnd: 784, gain: 0.11, attack: 0.004 });
      this.playOsc(ctx, { type: "sine", start: now + 0.055, dur: 0.26, freqStart: 1174.7, freqEnd: 1174.7, gain: 0.1, attack: 0.004 });
    } else if (ring === "double" || ring === "outer-bull") {
      this.playOsc(ctx, { type: "triangle", start: now + 0.015, dur: 0.19, freqStart: 659.3, freqEnd: 659.3, gain: 0.095, attack: 0.004 });
    }
  }

  dart180(): void {
    const ctx = this.ready();
    if (!ctx) return;
    const now = ctx.currentTime;
    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((f, i) => {
      this.playOsc(ctx, {
        type: "triangle",
        start: now + i * 0.065,
        dur: 0.42,
        freqStart: f,
        freqEnd: f,
        gain: 0.13,
        attack: 0.006,
      });
    });
  }

  dartCheckout(): void {
    const ctx = this.ready();
    if (!ctx) return;
    const now = ctx.currentTime;
    const notes = [587.33, 739.99, 880, 1174.66];
    notes.forEach((f, i) => {
      this.playOsc(ctx, {
        type: "triangle",
        start: now + i * 0.075,
        dur: 0.55,
        freqStart: f,
        freqEnd: f,
        gain: 0.14,
        attack: 0.008,
      });
    });
  }

  dartBust(): void {
    const ctx = this.ready();
    if (!ctx) return;
    const now = ctx.currentTime;
    this.playOsc(ctx, { type: "sawtooth", start: now, dur: 0.18, freqStart: 190, freqEnd: 135, gain: 0.11, attack: 0.005 });
    this.playOsc(ctx, { type: "sawtooth", start: now + 0.13, dur: 0.24, freqStart: 145, freqEnd: 98, gain: 0.11, attack: 0.005 });
  }
}
