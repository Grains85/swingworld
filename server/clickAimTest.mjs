// Shift + click plays the ball to the spot that was clicked, in every game.
// Each game is started in Node, a known world spot is projected to the screen with the game's own
// camera, the Shift + click is sent the way Game.ts sends it, and the ball's path is followed until
// it first comes to the spot (or the shot is over). Run: node --experimental-strip-types server/clickAimTest.mjs [mode...]
import { readFile } from "node:fs/promises";
import { registerHooks } from "node:module";
import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
registerHooks({ resolve(id, context, next) { return next(id.startsWith(".") && !/\.\w+$/.test(id) ? id + ".ts" : id, context); } });
const noop = () => {};
const PUB = new URL("../public", import.meta.url).pathname;
const mkEl = (d = 0) => { const e = { style: { setProperty: noop, removeProperty: noop }, dataset: {}, children: d < 3 ? Array.from({ length: 8 }, () => mkEl(d + 1)) : [], classList: { add: noop, remove: noop, toggle: noop, contains: () => false }, addEventListener: noop, removeEventListener: noop, appendChild: (c) => c, insertBefore: (c) => c, prepend: noop, replaceChildren: noop, append: noop, remove: noop, setAttribute: noop, getAttribute: () => null, querySelector: () => mkEl(1), querySelectorAll: () => [], getContext: () => gl, getBoundingClientRect: () => ({ left: 0, top: 0, width: 0, height: 0, right: 0, bottom: 0 }), width: 0, height: 0, textContent: "", get innerHTML() { return this._html ?? ""; }, set innerHTML(v) { this._html = v; const n = (String(v).match(/class="fg-vtile"/g) || []).length; if (n) this.children = Array.from({ length: n }, () => mkEl(2)); }, value: "", hidden: false, focus: noop, blur: noop, click: noop, closest: () => null, contains: () => false, setPointerCapture: noop, parentElement: null }; return e; };
const gl = new Proxy({}, { get: (o, k) => (k === "measureText" ? () => ({ width: 10 }) : k === "canvas" ? {} : k in o ? o[k] : () => gl), set: (o, k, v) => ((o[k] = v), true) });
globalThis.window = { innerWidth: 1920, innerHeight: 1080, setTimeout: (f) => 0, clearTimeout: noop, addEventListener: noop, removeEventListener: noop, devicePixelRatio: 1, location: { search: "" }, matchMedia: () => ({ matches: false, addEventListener: noop }) };
globalThis.location = window.location;
globalThis.document = { createElement: () => mkEl(), createElementNS: () => mkEl(), getElementById: () => null, querySelector: () => null, querySelectorAll: () => [], body: mkEl(), documentElement: mkEl(), addEventListener: noop, removeEventListener: noop, head: mkEl() };
globalThis.Image = class { constructor() { this.width = 1; this.height = 1; } set src(v) { setTimeout(() => this.onload?.(), 0); } };
const realFetch = globalThis.fetch;
globalThis.fetch = async (u, o) => { const s = String(u && u.url ? u.url : u); if (s.startsWith("/") || s.startsWith("assets")) { const b = await readFile("" + PUB + "" + (s.startsWith("/") ? s : "/" + s)); return new Response(b); } return realFetch(u, o); };
const RealRequest = globalThis.Request;
globalThis.Request = class extends RealRequest { constructor(u, o) { super(typeof u === "string" && u.startsWith("/") ? "http://swi161.local" + u : u, o); } };
const realFetch2 = globalThis.fetch;
globalThis.fetch = async (u, o) => { const s = String(u && u.url ? u.url : u); const m = s.match(/swi161\.local(\/.*)$/) || (s.startsWith("/") ? [0, s] : null); if (m) { try { const b = await readFile("" + PUB + "" + m[1]); return new Response(b); } catch { return new Response("", { status: 404 }); } } return realFetch2(u, o); };
globalThis.MutationObserver = class { observe() {} disconnect() {} takeRecords() { return []; } };
globalThis.ProgressEvent = class { constructor(t, o) { Object.assign(this, o); this.type = t; } };
globalThis.self = globalThis;
globalThis.localStorage = { getItem: () => null, setItem: noop, removeItem: noop };
globalThis.requestAnimationFrame = () => 0;
const { setPlayerProfile } = await import("../src/core/playerProfile.ts");
setPlayerProfile("adult");
const { createRegisteredMode } = await import("../src/modes/registry.ts");
const { SwingBus } = await import("../src/core/events.ts");
const horse = async (name) => new GLTFLoader().parseAsync(Uint8Array.from(await readFile(PUB + "/models/" + name + ".glb")).buffer, "");
const assets = { sol: await horse("sol"), chestnut: await horse("horse"), white: await horse("white-horse") };
const audio = new Proxy({}, { get: () => noop });
const W = 1920, H = 1080;
const canvas = mkEl();
canvas.getBoundingClientRect = () => ({ left: 0, top: 0, width: 1920, height: 1080, right: 1920, bottom: 1080 });
const ctx = { assets, audio, renderer: { domElement: canvas, getPixelRatio: () => 1, getSize: (v) => v?.set(W, H), getDrawingBufferSize: (v) => v.set(W, H) }, overlay: new Proxy({}, { get: (o, k) => o[k] ?? (k === "train" ? new Proxy({}, { get: () => noop }) : noop) }), setHint: noop, setChoice: noop, showResults: noop, showStats: noop, switchMode: noop, enterWorld: noop, onPonyReward: noop, onPonySelect: noop, onTrainResults: noop };

const V = (p) => new THREE.Vector3(p.x, p.y ?? 0, p.z);
function inner(mode) { return mode.inner ?? mode; }
function ballOf(mode) {
  const m = inner(mode);
  if (mode.id === "mini-golf" || m.ball && typeof m.ball.x === "number" && !(m.ball instanceof THREE.Object3D) && !m.ball.position) return { x: m.ball.x, y: m.ball.y, z: m.ball.z };
  if (m.ballPos && m.ballPos.isVector3) return m.ballPos;
  if (m.pos && m.pos.isVector3 && (m.puckGroup || m.bandyBall)) return m.pos;
  for (const k of ["ball", "ballMesh", "golfBall", "bandyBall", "puckGroup", "ballGroup", "pos", "missile"]) {
    const v = m[k];
    if (!v) continue;
    if (v.isObject3D) return v.position;
    if (v.pos) return v.pos;
    if (typeof v.x === "number") return v;
  }
  if (m.ballState && m.ballState.x !== undefined) return m.ballState;
  if (m.world?.energy) return m.world.energy.position;
  if (m.world?.ball) return m.world.ball.position;
  return null;
}
function phaseOf(mode) { const m = inner(mode); return m.phase ?? (m.inFlight !== undefined ? (m.inFlight ? "flight" : "ready") : "?"); }

/** Sends a click the way Game.canvasPointerDown does. */
function click(mode, x, y, shift) {
  const event = { button: 0, shiftKey: shift, clientX: x, clientY: y, currentTarget: canvas, target: canvas, preventDefault: noop, stopPropagation: noop };
  if (mode.onCanvasPointer?.(event)) return "handled";
  if (!shift) return "aim";
  const spot = mode.clickTarget?.(event) ?? null;
  if (spot) mode.onShot({ speed: 0.62, direction: 0, loft: 0.28, source: "test", at: 0, ballSpeedMs: 5.5 + 0.62 * 52, launchAngle: 0.05 + 0.28 * 0.38, landAt: spot });
  else {
    const nx = (x / W) * 2 - 1;
    const aim = Math.max(-0.9, Math.min(0.9, nx * 0.85));
    mode.onShot({ speed: 0.62, direction: aim, loft: 0.28, source: "test", at: 0, ballSpeedMs: 5.5 + 0.62 * 52, launchAngle: 0.05 + 0.28 * 0.38 });
  }
  return spot ? "landAt" : "plainShot";
}

const results = [];
async function fresh(id, opts = {}) {
  if (opts.query) location.search = opts.query; else location.search = "";
  const { mode } = createRegisteredMode(id, ctx);
  mode.start();
  mode.resize?.(W, H);
  const m = inner(mode);
  for (let i = 0; i < 60 * 30; i++) {
    mode.update(1 / 60);
    if (m.flyover && i > 5) m.stopFlyover?.();
    const p = phaseOf(mode);
    if (i > 60 && ["ready", "aim", "aiming", "wait", "idle"].includes(p)) break;
  }
  if (opts.pre) await opts.pre(mode);
  mode.camera.aspect = W / H;
  mode.camera.updateProjectionMatrix?.();
  mode.scene.updateMatrixWorld(true);
  mode.camera.updateMatrixWorld(true);
  return mode;
}

function project(mode, p) {
  const q = V(p).project(mode.camera);
  return { x: ((q.x + 1) / 2) * W, y: ((1 - q.y) / 2) * H, z: q.z };
}

/** Follow the ball; closest distance to the spot; stop at first arrival (local minimum after getting closer) or end. */
function follow(mode, spot, startPhase) {
  let best = Infinity, bestAt = null, moved = false;
  const b0 = V(ballOf(mode));
  const path = [];
  for (let i = 0; i < 60 * 20; i++) {
    mode.update(1 / 60);
    const b = ballOf(mode);
    if (!b) break;
    const p = V(b);
    path.push(p.clone());
    if (p.distanceTo(b0) > 0.02) moved = true;
    const d = p.distanceTo(V(spot));
    if (d < best) { best = d; bestAt = p.clone(); }
    else if (moved && best < Infinity && d > best + 0.02 && i > 3) break; // passed the spot: first arrival
    const ph = phaseOf(mode);
    if (moved && i > 10 && ph === startPhase) break;
  }
  return { best, bestAt, moved, path };
}

export { fresh, click, project, follow, ballOf, phaseOf, inner, results, W, H };

// ------------------------------------------------------------------------------------------
// The spots: known world points on the playing surface (or on the target), projected to the screen.
const ground = (x, y, z) => ({ x, y, z });
const { bullseyeGround } = await import("../src/modes/arena/bullseyeRange.ts");
const bg = (x, z) => ground(x, bullseyeGround(x, z) + 0.04, z);
const GAMES = {
  dart: { kind: "target", spots: { near: ground(0, 2.3, 0), far: ground(0, 4.6, 0), left: ground(-1.6, 3.68, 0), right: ground(1.6, 3.68, 0) }, tol: 0.3 },
  bullseye: { spots: { near: bg(0, -1), far: bg(0, -80), left: bg(-12, -60), right: bg(12, -60) }, rel: 0.02, tol: 0.3 },
  "goal-shots": { inner: true, spots: { near: ground(0, 0.14, -5), far: ground(0, 1.2, -14), left: ground(-2.5, 1.0, -14), right: ground(2.5, 0.6, -14) }, tol: 0.3 },
  football: { inner: true, spots: { near: ground(0, 0.14, -5), far: ground(0, 1.2, -14), left: ground(-2.5, 1.0, -14), right: ground(2.5, 0.6, -14) }, tol: 0.3 },
  hockey: { inner: true, spots: { near: ground(0, 0.05, -3), far: ground(0, 0.6, -10), left: ground(-0.7, 0.5, -10), right: ground(0.7, 0.3, -10) }, tol: 0.3 },
  bandy: { inner: true, spots: { near: ground(0, 0.16, -5), far: ground(0, 0.8, -16), left: ground(-1.2, 0.6, -16), right: ground(1.2, 0.4, -16) }, tol: 0.3 },
  "duck-pond": { kind: "target", spots: { near: ground(0, -2, 0), far: ground(0, 3, 0), left: ground(-4, 1, 0), right: ground(4, 1, 0) }, tol: 0.3 },
  "bubble-shooter": { kind: "target", spots: { near: ground(0, 3, 0), far: ground(0, 7, 0), left: ground(-3, 5, 0), right: ground(3, 5, 0) }, tol: 0.3 },
  "driving-range": { spots: { near: ground(0, 0, -8), far: ground(0, 0, -60), left: ground(-8, 0, -40), right: ground(8, 0, -40) }, rel: 0.02, tol: 0.5 },
  "boss-battle": { kind: "target", spots: { near: ground(0, 2, -20), far: ground(0, 6, -20), left: ground(-3, 4, -20), right: ground(3, 4, -20) }, tol: 0.6 },
  "mini-golf": { kind: "roll", spots: { near: ground(0, 0, -1.5), far: ground(0, 0, -4), left: ground(-0.6, 0, -2.5), right: ground(0.6, 0, -2.5) }, tol: 0.3 },
  bowling: { kind: "roll", spots: { near: ground(0, 0.28, -4), far: ground(0, 0.28, -12), left: ground(-0.4, 0.28, -8), right: ground(0.4, 0.28, -8) }, tol: 0.3 },
};

async function measure(id, spec) {
  const out = {};
  for (const [name, spot] of Object.entries(spec.spots)) {
    const mode = await fresh(id, spec);
    const start = phaseOf(mode);
    const ball = V(ballOf(mode));
    const s = project(mode, spot);
    if (s.z > 1 || s.z < -1 || s.x < 0 || s.x > W || s.y < 0 || s.y > H) { out[name] = "offscreen"; mode.dispose?.(); continue; }
    const how = click(mode, s.x, s.y, true);
    const f = follow(mode, spot, start);
    const dist = Math.hypot(spot.x - ball.x, spot.z - ball.z);
    out[name] = { miss: +f.best.toFixed(2), moved: f.moved, how, dist: +dist.toFixed(1), px: [Math.round(s.x), Math.round(s.y)] };
    mode.dispose?.();
  }
  // sky: straight up the middle of the sky
  {
    const mode = await fresh(id, spec);
    const start = phaseOf(mode);
    const b0 = V(ballOf(mode));
    const how = click(mode, 0.5 * W, 0.06 * H, true);
    let moved = false, last = b0.clone();
    for (let i = 0; i < 60 * 12; i++) { mode.update(1 / 60); const b = ballOf(mode); if (b) { last = V(b); if (last.distanceTo(b0) > 0.05) moved = true; } if (moved && i > 10 && phaseOf(mode) === start) break; }
    out.sky = { fired: moved, how, end: [last.x, last.y, last.z].map((v) => +v.toFixed(1)) };
    mode.dispose?.();
  }
  return out;
}

const only = process.argv.slice(2);
if (process.argv[1] && process.argv[1].endsWith("clickAimTest.mjs")) {
for (const [id, spec] of Object.entries(GAMES)) {
  if (only.length && !only.includes(id)) continue;
  try {
    const r = await measure(id, spec);
    console.log(id.padEnd(16), JSON.stringify(r));
  } catch (e) {
    console.log(id.padEnd(16), "ERR", String(e.stack).split("\n").slice(0, 3).join(" | "));
  }
}
process.exit(0);
}
