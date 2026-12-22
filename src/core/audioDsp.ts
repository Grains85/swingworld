export type NoiseKind = "white" | "pink" | "brown";

/**
 * Generates a pre-cached procedural noise buffer (white, pink, or brown).
 * Generated once on audio engine initialization to prevent GC hitching during 60 fps play.
 */
export function createNoiseBuffer(ctx: AudioContext, kind: NoiseKind, seconds: number): AudioBuffer {
  const sampleRate = Math.max(8000, ctx.sampleRate || 44100);
  const length = Math.max(1, Math.floor(sampleRate * seconds));
  const buffer = ctx.createBuffer(1, length, sampleRate);
  const data = buffer.getChannelData(0);

  if (kind === "white") {
    for (let i = 0; i < length; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    return buffer;
  }

  if (kind === "brown") {
    // Warm leaky-integrated brown noise (-6 dB/oct) for explosions, thunder, and bowling roll
    let last = 0;
    for (let i = 0; i < length; i++) {
      const white = Math.random() * 2 - 1;
      last = (last + 0.032 * white) / 1.032;
      data[i] = Math.max(-1, Math.min(1, last * 3.1));
    }
    return buffer;
  }

  // Paul Kellet's pink noise filter (-3 dB/oct) for natural crowds, whooshes, and turf impacts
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
    data[i] = Math.max(-1, Math.min(1, (b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362) * 0.14));
    b6 = white * 0.115926;
  }
  return buffer;
}

/**
 * Generates a stereo procedural impulse response modeled after a spacious
 * golf-simulator / outdoor-arena acoustic space: crisp early reflections
 * followed by a warm, air-absorbed stereo diffuse tail.
 */
export function createArenaImpulseResponse(
  ctx: AudioContext,
  durationSec = 1.35,
  decay = 2.6,
): AudioBuffer {
  const sampleRate = Math.max(8000, ctx.sampleRate || 44100);
  const length = Math.max(1, Math.floor(sampleRate * durationSec));
  const buffer = ctx.createBuffer(2, length, sampleRate);

  const earlyTaps: Array<{ ms: number; left: number; right: number }> = [
    { ms: 11, left: 0.52, right: 0.36 },
    { ms: 19, left: 0.32, right: 0.48 },
    { ms: 29, left: 0.38, right: 0.28 },
    { ms: 41, left: 0.24, right: 0.34 },
    { ms: 56, left: 0.2, right: 0.18 },
  ];

  for (let ch = 0; ch < 2; ch++) {
    const out = buffer.getChannelData(ch);
    let lpState = 0;

    // Smooth diffuse tail with progressive high-frequency air damping
    for (let i = 0; i < length; i++) {
      const t = i / length;
      const env = Math.pow(1 - t, decay);
      // Gentle pre-delay fade-in over first 8 ms
      const preDelayFade = Math.min(1, i / Math.max(1, sampleRate * 0.008));
      const white = Math.random() * 2 - 1;
      // Progressive lowpass coefficient: brighter early, warmer late
      const alpha = 0.58 - 0.38 * t;
      lpState = lpState + alpha * (white - lpState);
      out[i] = lpState * env * preDelayFade * 0.48;
    }

    // Stamp crisp early reflections for immediate spatial depth
    for (const tap of earlyTaps) {
      const idx = Math.floor((tap.ms / 1000) * sampleRate);
      if (idx > 0 && idx < length) {
        const amp = ch === 0 ? tap.left : tap.right;
        out[idx] = Math.max(-1, Math.min(1, out[idx] + amp * 0.35));
      }
    }
  }

  return buffer;
}

/**
 * Creates a smooth tanh soft-clipper transfer curve for the master bus.
 * Keeps normal playback transparent while warmly rounding stacked peaks
 * (e.g. chained TNT blasts or 10 bowling pins) without harsh digital clipping.
 */
export function createSoftClipCurve(drive = 1.45, samples = 2048): Float32Array<ArrayBuffer> {
  const curve = new Float32Array(new ArrayBuffer(samples * 4));
  const norm = Math.tanh(drive);
  for (let i = 0; i < samples; i++) {
    const x = (i * 2) / (samples - 1) - 1;
    curve[i] = Math.tanh(x * drive) / norm;
  }
  return curve;
}
