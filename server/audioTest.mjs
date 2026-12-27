import assert from "node:assert/strict";
import { registerHooks } from "node:module";

registerHooks({
  resolve(id, context, next) {
    return next(id.startsWith(".") && !/\.\w+$/.test(id) ? id + ".ts" : id, context);
  },
});

const { GameAudio } = await import("../src/core/audio.ts");
const { createArenaImpulseResponse, createNoiseBuffer, createSoftClipCurve } = await import(
  "../src/core/audioDsp.ts"
);

// 1. Headless Node safety (no global AudioContext)
{
  const prevCtx = globalThis.AudioContext;
  delete globalThis.AudioContext;
  try {
    const audio = new GameAudio();
    audio.unlock();
    audio.hit();
    audio.whoosh();
    audio.explode();
    audio.goal();
    audio.dartHit("inner-bull");
    audio.stopAll();
  } finally {
    if (prevCtx !== undefined) globalThis.AudioContext = prevCtx;
  }
}

// 2. Full Web Audio Mock verification
class MockAudioParam {
  constructor(initial = 0) {
    this.value = initial;
    this.events = [];
  }
  setValueAtTime(val, time) {
    assert(Number.isFinite(val), `setValueAtTime non-finite val: ${val}`);
    assert(Number.isFinite(time) && time >= 0, `setValueAtTime invalid time: ${time}`);
    this.value = val;
    this.events.push(["set", val, time]);
  }
  linearRampToValueAtTime(val, time) {
    assert(Number.isFinite(val), `linearRamp non-finite val: ${val}`);
    assert(Number.isFinite(time) && time >= 0, `linearRamp invalid time: ${time}`);
    this.value = val;
    this.events.push(["lin", val, time]);
  }
  exponentialRampToValueAtTime(val, time) {
    assert(Number.isFinite(val) && val > 0, `exponentialRamp requires val > 0, got: ${val}`);
    assert(Number.isFinite(time) && time >= 0, `exponentialRamp invalid time: ${time}`);
    this.value = val;
    this.events.push(["exp", val, time]);
  }
}

class MockNode {
  constructor(kind) {
    this.kind = kind;
    this.connections = [];
  }
  connect(dest) {
    assert(dest != null, `${this.kind}.connect called with null`);
    this.connections.push(dest);
    return dest;
  }
  disconnect() {
    this.connections = [];
  }
}

class MockScheduledNode extends MockNode {
  constructor(kind) {
    super(kind);
    this.startedAt = null;
    this.stoppedAt = null;
    this.onended = null;
  }
  start(t = 0) {
    assert(Number.isFinite(t) && t >= 0, `${this.kind}.start invalid time: ${t}`);
    this.startedAt = t;
  }
  stop(t = 0) {
    if (this.startedAt !== null) {
      assert(Number.isFinite(t) && t >= this.startedAt, `${this.kind}.stop(${t}) < start(${this.startedAt})`);
    }
    this.stoppedAt = t;
  }
}

class MockAudioBuffer {
  constructor(channels, length, sampleRate) {
    this.numberOfChannels = channels;
    this.length = length;
    this.sampleRate = sampleRate;
    this.duration = length / sampleRate;
    this._channels = Array.from({ length: channels }, () => new Float32Array(length));
  }
  getChannelData(ch) {
    return this._channels[ch];
  }
}

class MockAudioContext {
  constructor() {
    this.sampleRate = 48000;
    this.currentTime = 1.0;
    this.state = "suspended";
    this.destination = new MockNode("destination");
    this.resumed = false;
    this.counts = {
      gain: 0,
      filter: 0,
      osc: 0,
      bufferSource: 0,
      convolver: 0,
      waveShaper: 0,
      compressor: 0,
      panner: 0,
      buffer: 0,
    };
    this.convolvers = [];
    this.waveShapers = [];
  }
  async resume() {
    this.resumed = true;
    this.state = "running";
  }
  createBuffer(channels, length, sampleRate) {
    this.counts.buffer++;
    return new MockAudioBuffer(channels, length, sampleRate);
  }
  createGain() {
    this.counts.gain++;
    const n = new MockNode("gain");
    n.gain = new MockAudioParam(1);
    return n;
  }
  createBiquadFilter() {
    this.counts.filter++;
    const n = new MockNode("filter");
    n.type = "lowpass";
    n.frequency = new MockAudioParam(350);
    n.Q = new MockAudioParam(1);
    return n;
  }
  createOscillator() {
    this.counts.osc++;
    const n = new MockScheduledNode("osc");
    n.type = "sine";
    n.frequency = new MockAudioParam(440);
    return n;
  }
  createBufferSource() {
    this.counts.bufferSource++;
    const n = new MockScheduledNode("bufferSource");
    n.buffer = null;
    n.loop = false;
    return n;
  }
  createConvolver() {
    this.counts.convolver++;
    const n = new MockNode("convolver");
    n.buffer = null;
    this.convolvers.push(n);
    return n;
  }
  createWaveShaper() {
    this.counts.waveShaper++;
    const n = new MockNode("waveShaper");
    n.curve = null;
    n.oversample = "none";
    this.waveShapers.push(n);
    return n;
  }
  createDynamicsCompressor() {
    this.counts.compressor++;
    const n = new MockNode("compressor");
    n.threshold = new MockAudioParam(-24);
    n.knee = new MockAudioParam(30);
    n.ratio = new MockAudioParam(12);
    n.attack = new MockAudioParam(0.003);
    n.release = new MockAudioParam(0.25);
    return n;
  }
  createStereoPanner() {
    this.counts.panner++;
    const n = new MockNode("panner");
    n.pan = new MockAudioParam(0);
    return n;
  }
}

// 3. Test DSP helper generators directly
{
  const mockCtx = new MockAudioContext();
  for (const kind of ["white", "pink", "brown"]) {
    const buf = createNoiseBuffer(mockCtx, kind, 0.25);
    assert.equal(buf.numberOfChannels, 1);
    const data = buf.getChannelData(0);
    let nonZero = 0;
    for (let i = 0; i < data.length; i++) {
      assert(Number.isFinite(data[i]), `${kind} noise NaN at ${i}`);
      assert(data[i] >= -1 && data[i] <= 1, `${kind} noise out of bounds: ${data[i]}`);
      if (Math.abs(data[i]) > 1e-6) nonZero++;
    }
    assert(nonZero > data.length * 0.5, `${kind} noise unexpectedly silent`);
  }

  const ir = createArenaImpulseResponse(mockCtx, 0.5, 2.5);
  assert.equal(ir.numberOfChannels, 2, "IR must be stereo");
  for (let ch = 0; ch < 2; ch++) {
    const data = ir.getChannelData(ch);
    for (let i = 0; i < data.length; i++) {
      assert(Number.isFinite(data[i]) && Math.abs(data[i]) <= 1);
    }
  }

  const curve = createSoftClipCurve(1.45, 512);
  assert.equal(curve.length, 512);
  assert(curve[0] >= -1 && curve[0] < -0.95);
  assert(curve[511] <= 1 && curve[511] > 0.95);
  assert(Math.abs(curve[255] + curve[256]) < 0.02, "soft clip curve should be odd-symmetric");
}

// 4. Test GameAudio with full mock AudioContext across every single sound method
{
  const prevCtx = globalThis.AudioContext;
  let createdCtx = null;
  globalThis.AudioContext = class extends MockAudioContext {
    constructor() {
      super();
      createdCtx = this;
    }
  };

  try {
    const audio = new GameAudio();
    audio.unlock();
    assert(createdCtx !== null, "AudioContext should be instantiated on unlock");
    assert(createdCtx.resumed, "suspended context should be resumed on unlock");
    assert.equal(createdCtx.counts.convolver, 1, "master chain should create stereo ConvolverNode");
    assert.equal(createdCtx.counts.waveShaper, 1, "master chain should create soft-clip WaveShaperNode");
    assert.equal(createdCtx.counts.compressor, 1, "master chain should create DynamicsCompressorNode");
    assert.equal(createdCtx.counts.buffer, 4, "master chain should pre-cache IR + white/pink/brown buffers");

    const allCalls = [
      () => audio.hit(1.0),
      () => audio.whoosh(0.9),
      () => audio.bounce(0.8),
      () => audio.gallop(),
      () => audio.gallop(),
      () => audio.nicker(),
      () => audio.eat(),
      () => audio.jump(),
      () => audio.bubble(),
      () => audio.bubblePop(0),
      () => audio.bubblePop(7),
      () => audio.bubbleStick(),
      () => audio.glassBreak(0.3),
      () => audio.glassBreak(1),
      () => audio.glassTinkle(0.6),
      () => audio.sparkle(),
      () => audio.cheer(),
      () => audio.goal(),
      () => audio.save(),
      () => audio.post(),
      () => audio.boardBounce(),
      () => audio.gate(),
      () => audio.kick(),
      () => audio.slap(),
      () => audio.blockHit(),
      () => audio.collapse(),
      () => audio.explode(),
      () => audio.tnt(),
      () => audio.gold(),
      () => audio.bumper(),
      () => audio.pinCrash(),
      () => audio.strike(),
      () => audio.roll(),
      () => audio.robotImpact("fire"),
      () => audio.robotImpact("ice"),
      () => audio.robotImpact("water"),
      () => audio.robotImpact("spikes"),
      () => audio.whistle(),
      () => audio.zap(),
      () => audio.coreHit(),
      () => audio.zombieDance(),
      () => audio.ui(),
      () => audio.choose(),
      () => audio.retry(),
      () => audio.dartHit("inner-bull"),
      () => audio.dartHit("outer-bull"),
      () => audio.dartHit("triple"),
      () => audio.dartHit("double"),
      () => audio.dartHit("single"),
      () => audio.dartHit("miss"),
      () => audio.dart180(),
      () => audio.dartCheckout(),
      () => audio.dartBust(),
      () => audio.fairyChime(),
      () => audio.mushroomBoing(),
      () => audio.rainbowBoost(),
      () => audio.treasureOpen(),
      () => audio.dinoEggCrack(),
      () => audio.dinoHappyCall(),
      () => audio.trexRoar(),
      () => audio.cannonBoom(),
      () => audio.waterSkip(),
      () => audio.barrelChainBoom(2),
      () => audio.spaceLaunch(),
      () => audio.warpRingChime(3),
      () => audio.ufoBeam(),
      () => audio.pinataPop(),
      () => audio.candyRain(),
      () => audio.gummyBounce(),
      () => audio.podiumFanfare(),
      // Upgraded golf, UI & mini-game signature SFX
      () => audio.clubHit("driver", 0.9),
      () => audio.clubHit("iron", 0.9),
      () => audio.clubHit("wedge", 0.9),
      () => audio.clubHit("putter", 0.55),
      () => audio.surfaceLand("fairway", 0.8),
      () => audio.surfaceLand("green", 0.8),
      () => audio.surfaceLand("rough", 0.8),
      () => audio.surfaceLand("bunker", 0.8),
      () => audio.surfaceLand("water", 0.8),
      () => audio.treeHit("trunk"),
      () => audio.treeHit("canopy"),
      () => audio.flagstickClank(),
      () => audio.cupDrop(),
      () => audio.golfScoreFanfare(-2, true),
      () => audio.golfScoreFanfare(-1, false),
      () => audio.golfScoreFanfare(0, false),
      () => audio.duckQuack(),
      () => audio.hockeyGoalHorn(),
      () => audio.gutterThud(),
      () => audio.uiHover(),
      () => audio.uiBack(),
      () => audio.uiProfileSwitch(),
    ];

    for (const fn of allCalls) {
      createdCtx.currentTime += 0.5;
      audio.stopAll();
      const beforeOsc = createdCtx.counts.osc;
      const beforeBuf = createdCtx.counts.bufferSource;
      fn();
      assert(
        createdCtx.counts.osc > beforeOsc || createdCtx.counts.bufferSource > beforeBuf,
        "every sound method should schedule at least one audio source node",
      );
    }

    // Verify voice cap under heavy burst (e.g. 12 chained TNTs + 60 block hits)
    audio.stopAll();
    const oscBeforeBurst = createdCtx.counts.osc;
    const bufBeforeBurst = createdCtx.counts.bufferSource;
    for (let i = 0; i < 60; i++) {
      audio.blockHit();
    }
    const burstCreated =
      (createdCtx.counts.osc - oscBeforeBurst) +
      (createdCtx.counts.bufferSource - bufBeforeBurst);
    assert(burstCreated > 0 && burstCreated <= 115, `burst voice guard exceeded: ${burstCreated}`);

    audio.stopAll();
    assert(createdCtx.counts.panner > 0, "stereo panning should be active across sound effects");
    console.log(
      `audioTest OK: ${allCalls.length} sound triggers verified (${createdCtx.counts.osc} oscs, ${createdCtx.counts.bufferSource} noise sources, ${createdCtx.counts.panner} stereo panners, convolver+shaper+compressor active)`,
    );
  } finally {
    if (prevCtx !== undefined) globalThis.AudioContext = prevCtx;
    else delete globalThis.AudioContext;
  }
}
