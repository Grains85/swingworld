// Kids playability + Garden grass restore, headless Chrome against Vite (fresh production build on CI).
// 1) Garden Adventure and Robotfältet: 5 aimed shift-clicks on the ringed target = 5 hits.
// 2) A clearly bad shot (second shot, far left or short of the first robot rank) misses, and the round still finishes.
// 3) Garden Adventure grass: kids -> adult -> kids gives the same instance matrices as the start.
// Needs Google Chrome and a dev server (started here on port 5267 if none is running).
import { launchTestChrome } from "./testChrome.mjs";
import { spawn } from "node:child_process";
import { setTimeout as delay } from "node:timers/promises";
import { existsSync, openSync, writeSync, closeSync, readFileSync, unlinkSync } from "node:fs";

const APP_PORT = +(process.env.SW_PORT || 5267);
const PORT = +(process.env.SW_CDP_PORT || 0);
const BASE = "http://127.0.0.1:" + APP_PORT;
const chromePath = process.env.CHROME || (process.platform === "linux" ? "/usr/bin/google-chrome" : "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome");
// Do not let a timed-out sequence keep clicking in the next game.
let currentRun = 0;
let failures = 0;
const check = (ok, msg) => { console.log((ok ? "ok   " : "FAIL ") + msg); if (!ok) failures++; };

let vite = null;
async function up() { try { return (await fetch(BASE + "/")).ok; } catch { return false; } }
// CI builds just before this suite. Avoid transforming the entire module
// graph again while the first five-shot round is on the clock.
const preview = process.env.SW_TEST_BUILT === "1";
const existing = await up();
if (preview && existing) throw new Error("Cannot verify built game on an occupied test port");
if (preview && !existsSync("dist/index.html")) throw new Error("Run npm run build before SW_TEST_BUILT=1");
if (!existing) {
  vite = spawn(process.execPath, ["node_modules/vite/bin/vite.js", ...(preview ? ["preview"] : ["--bypass-lock"]),
    "--host", "127.0.0.1", "--port", String(APP_PORT), "--strictPort"], { stdio: "ignore" });
  for (let i = 0; i < 60 && !(await up()); i++) await delay(500);
}
if (!(await up())) { console.error("kidsPlayableTest: dev server not reachable at " + BASE); process.exit(1); }
// one run at a time: two runs share the debugging port and the Chrome profile and spoil each other's shots
const LOCK = "/tmp/swingworld-kids-playable.lock";
try {
  const fd = openSync(LOCK, "wx"); writeSync(fd, String(process.pid)); closeSync(fd);
} catch {
  let other = 0; try { other = Number(readFileSync(LOCK, "utf8")); } catch {}
  let alive = false; try { if (other > 0) { process.kill(other, 0); alive = true; } } catch {}
  if (alive) { console.error("kidsPlayableTest: another run (pid " + other + ") is still going; wait for it"); process.exit(1); }
  const fd = openSync(LOCK, "w"); writeSync(fd, String(process.pid)); closeSync(fd);
}
process.on("exit", () => { try { if (readFileSync(LOCK, "utf8") === String(process.pid)) unlinkSync(LOCK); } catch {} });

if (!existsSync(chromePath)) { console.error("kidsPlayableTest: Chrome not found at " + chromePath); process.exit(1); }

// Connect only to the browser we launched. Chrome selects a free port by
// default, and reports its endpoint on stderr before the first tab is ready.
const chrome = launchTestChrome(chromePath, [
  "--headless=new", "--remote-debugging-port=" + PORT, "--window-size=1920,1080",
  "--no-first-run", "--disable-background-networking", "--no-default-browser-check",
  ...(process.platform === "darwin" ? ["--use-angle=metal"] : []),
  "--enable-unsafe-swiftshader", "about:blank",
], { stdio: ["ignore","ignore","pipe"] });
const cleanup = () => { chrome.kill("SIGTERM"); if (vite) vite.kill("SIGTERM"); };
process.on("exit", cleanup);
let debuggerPort, diagnostics = "", launchError;
chrome.once("error", err => { launchError = err; });
chrome.stderr.setEncoding("utf8");
chrome.stderr.on("data", chunk => {
  diagnostics = (diagnostics + chunk).slice(-4096);
  debuggerPort ??= diagnostics.match(/DevTools listening on ws:\/\/127\.0\.0\.1:(\d+)\//)?.[1];
});
let ws;
const startupDeadline = performance.now() + 12000;
while (performance.now() < startupDeadline && !launchError && chrome.exitCode === null && !chrome.signalCode) {
  if (debuggerPort) {
    try {
      const tabs = await (await fetch("http://127.0.0.1:" + debuggerPort + "/json/list",
        {signal: AbortSignal.timeout(1000)})).json();
      const page = tabs.find(t => t.type === "page" && t.url === "about:blank");
      if (page) {
        ws = new WebSocket(page.webSocketDebuggerUrl);
        break;
      }
    } catch { /* Chrome may still be opening its first tab. */ }
  }
  await delay(100);
}
if (!ws) {
  console.error("kidsPlayableTest: Chrome debugger did not start", launchError ?? chrome.signalCode ?? chrome.exitCode ?? "timeout",
    diagnostics.replace(/ws:\/\/[^\s]+/g, "[local debugger]"));
  process.exit(1);
}
await new Promise((res,rej) => {
  ws.addEventListener("open",res,{once:true});
  ws.addEventListener("error",()=>rej(new Error("Chrome debugger connection failed")),{once:true});
});
let seq = 1;
// every browser call answers within 20 s, otherwise the test fails loudly instead of waiting forever
const rpc = (method, params = {}) => new Promise((res, rej) => {
  const id = seq++;
  const timer = setTimeout(() => { ws.removeEventListener("message", on); rej(new Error("kidsPlayableTest: no answer to " + method + " within 20 s")); }, 20000);
  const on = (e) => { const m = JSON.parse(e.data); if (m.id !== id) return; clearTimeout(timer); ws.removeEventListener("message", on); m.error ? rej(new Error(m.error.message)) : res(m.result); };
  ws.addEventListener("message", on);
  ws.send(JSON.stringify({ id, method, params }));
});
let shuttingDown = false;
ws.addEventListener("close", () => { if (shuttingDown) return; console.error("kidsPlayableTest: the Chrome connection closed"); process.exit(1); });
// each game run gets at most 60 s (Crystal Front 180 s)
// Crystal Front is slow in headless Chrome (its runs take more than 60 s) but does finish, so it gets 180 s
const withLimit = (label, p) => { const ms = label.startsWith("crystal-front") ? 180000 : 60000; return Promise.race([p, delay(ms).then(() => { throw new Error("TIMEOUT " + label + " did not finish within " + ms / 1000 + " s"); })]); };
const ev = async (x) => { const r = await rpc("Runtime.evaluate", { expression: x, awaitPromise: true, returnByValue: true }); if (r.exceptionDetails) return "ERR " + JSON.stringify(r.exceptionDetails).slice(0, 300); return r.result?.value; };
await rpc("Runtime.enable"); await rpc("Page.enable");
await rpc("Emulation.setDeviceMetricsOverride", { width: 1920, height: 1080, deviceScaleFactor: 1, mobile: false });
// Queue in wire order without waiting for a full software draw per acknowledgement.
const click = async (x, y) => {
  const send = (type) => rpc("Input.dispatchMouseEvent", {
    type, x, y, modifiers: 8, ...(type === "mouseMoved" ? {} : { button: "left", clickCount: 1 }),
  });
  const move = send("mouseMoved"), down = send("mousePressed");
  await Promise.all([move, down, delay(50).then(() => send("mouseReleased"))]);
};

const install = `(()=>{
 const m=window.__swingworld.getMode();
 window.__res=[];
 if(!window.__resHooked){ window.__resHooked=1; window.addEventListener('swingworld:kids-result',e=>window.__res.push(e.detail.outcome)); }
 return m ? 'ok' : 'nomode';
})()`;

async function load(mode, savedStop = null) {
  await rpc("Storage.clearDataForOrigin", { origin: BASE, storageTypes: "local_storage" });
  // Seed storage before the game reads it, without rendering and discarding
  // a complete first round. Require the exact new page, mode and saved stop.
  const key = "swRun" + currentRun + "_" + Date.now();
  const seed = JSON.stringify({stop:savedStop,lap:1,shots:0,zombies:0,friends:0});
  const source = `if (location.origin === ${JSON.stringify(BASE)} && window === top) {
    window.__kidsPage = ${JSON.stringify(key)};
    ${savedStop === null ? "" : `localStorage.setItem("swingworld.gardenAdventure", ${JSON.stringify(seed)})`};
  }`;
  const { identifier } = await rpc("Page.addScriptToEvaluateOnNewDocument", { source });
  try {
    await rpc("Page.navigate", { url: BASE + "/?profile=kids&lang=sv&graphics=web&dev=1&mode=" + mode });
    for (let i = 0; i < 116; i++) {
      const state = await ev("(()=>{const m=window.__swingworld?.getMode();return [window.__kidsPage,m?.id,m?.phase,m?.journey?.stop]})()");
      if (state?.[0] === key && state[1] === mode && ["ready","wait"].includes(state[2])) {
        if (savedStop !== null && state[3] !== savedStop) throw new Error("Wrong saved stop " + state[3]);
        check(await ev('!document.querySelector("[data-profile-switch], [data-overlay-profile], .robot-profile")'), mode + ": no game-level profile toggle");
        if (await ev(install) !== "ok") throw new Error("Cannot install result listener");
        return;
      }
      await delay(250);
    }
    throw new Error("Mode did not become ready: " + mode);
  } finally {
    await rpc("Page.removeScriptToEvaluateOnNewDocument", { identifier });
  }
}
async function waitReady(mode) {
  // Observe the target in the page. Five round trips through a busy
  // software renderer can miss the whole stationary part of a turn.
  // The target has a 45 s deadline but each CDP request must finish within
  // 20 s. Keep one observer alive across short calls, including its sample count.
  const generation = currentRun;
  await ev(`void (window.__readyObserver = (async () => {
    const moving = ${mode === "robotfaltet" || mode === "crystal-front"};
    let stable = 0, last = "", previousTarget;
    const deadline = performance.now() + 45000;
    for (let i = 0; moving ? performance.now() < deadline : i < 150; i++) {
      const phase = window.__swingworld.getMode().phase;
      const t = window.__kidsTarget;
      if (phase === "results") return { phase };
      const key = t ? [phase, Math.round(t.x), Math.round(t.y)].join("/") : "";
      // Robot Field and Crystal Front can simulate several ticks between software draws.
      // Require five distinct rendered samples instead of polling the
      // same target every 300 ms while the camera is stationary.
      if (!moving || !t || t !== previousTarget) {
        stable = key && key === last ? stable + 1 : 0;
        previousTarget = t;
      }
      if ((phase === "ready" || phase === "wait") && t && stable >= 4) {
        window.__res = [];
        return { phase, target: [t.x, t.y] };
      }
      last = key;
      if (moving) await new Promise(requestAnimationFrame);
      else await new Promise(resolve => setTimeout(resolve, ${mode === "garden-adventure" ? 100 : 300}));
    }
    return { timeout: true };
  })())`);
  while (generation === currentRun) {
    const result = await ev(`Promise.race([
      window.__readyObserver,
      new Promise(resolve => setTimeout(() => resolve({ pending: true }), 5000))
    ])`);
    if (!result?.pending) return result;
  }
  return { timeout: true };
}
// The shared HUD no longer fills the five stars from the retired kids HUD.
// Require actual game progression and readiness for the next shot instead.
const finalState = `(()=>{
  const m = window.__swingworld.getMode();
  return { phase: m.phase, shots: m.journey?.shots ?? m.totalShots ?? m.shots,
    stop: m.journey?.stop, kills: m.totalKills, ready: m.gates().shot };
})()`;

function completed(mode, state, shots, startStop) {
  if (state?.shots !== shots) return false;
  if (mode === "robotfaltet") return state.phase === "results";
  if (!state.ready || state.phase !== "ready") return false;
  if (mode === "garden-adventure") return state.stop === startStop + shots;
  return mode === "crystal-front" && state.kills > 0;
}

async function run(mode, bad, savedStop = null) {
  const generation = ++currentRun;
  const started = performance.now();
  await load(mode, savedStop);
  const outcomes = [];
  const n = bad && mode !== "robotfaltet" ? 6 : 5;
  for (let i = 0; i < n; i++) {
    const r = await waitReady(mode);
    if (generation !== currentRun || r.timeout || r.phase === "results") break;
    console.log(mode, bad ? "miss round" : "aimed round", "ready for shot", i + 1,
      Math.round(performance.now() - started), "ms since navigation");
    const target = r.target;
    const at = (bad && i === 1) ? [250, 700] : target;
    if (!at) break;
    if (generation !== currentRun) break;
    if (mode === "robotfaltet" && i === 1 && !bad) {
      // Edit the actual player without changing the global profile or resetting the field.
      const state = "(()=>{const m=window.__swingworld.getMode();return [m.shots,m.knockedTotal,m.world.swarm.size,m.effect]})()";
      const before = await ev(state);
      check(before[0] === 1 && before[1] > 0 && before[2] === 7101, "full robot field after one shot");
      for (const level of [1,3]) {
        const pos = await ev(`(()=>{const r=document.querySelector('[data-hud] [data-edit-party]').getBoundingClientRect();
          return [r.x+r.width/2,r.y+r.height/2]})()`);
        await click(...pos);
        const result = await ev(`(async()=>{
          const party=document.querySelector("dialog.party-setup[open]");
          const seat=party.querySelector(".party-level");
          seat.click();
          const picker=document.querySelector("dialog.assist-picker[open]");
          const closed=el=>new Promise(resolve=>el.addEventListener("close",()=>resolve(),{once:true}));
          const picked=closed(picker);
          picker.querySelectorAll(".assist-options button")[${level}-1].click();
          await picked;
          const saved=closed(party);
          party.querySelector('[value="save"]').click();
          await saved;
          return [document.body.dataset.profile,window.__swingworld.getPlayerProfile(),seat.value,${state}];
        })()`);
        check(result[0] === "adult" && result[1] === "kids", "shared controls and unchanged global profile");
        check(result[2] === String(level) && JSON.stringify(result[3]) === JSON.stringify(before),
          "edit assistance to level " + level + " during round");
      }
    }
    if (mode === "robotfaltet" && bad && i === 1) {
      // The full arc includes the old left-hand click. Hit a normal ball
      // well short of the first row, even with assistance.
      await ev(`(()=>{const m=window.__swingworld.getMode();m.effect="normal";
        m.onShot({source:"hardware",side:"straight",speed:.01,direction:0,loft:.1,launchAngle:.1,ballSpeedMs:1,totalDistance:.05});})()`);
    } else await click(at[0], at[1]);
    // The persistent hook also captures results dispatched before click()
    // resolves. Wait on the actual event instead of sleeping 300 ms per poll.
    const res = await ev(`window.__res?.length ? window.__res : new Promise(resolve => {
      const finish = () => {
        clearTimeout(timeout);
        window.removeEventListener("swingworld:kids-result",finish);
        resolve(window.__res);
      };
      const timeout = setTimeout(finish,15000);
      window.addEventListener("swingworld:kids-result",finish);
    })`);
    outcomes.push(Array.isArray(res) && res.length === 1 ? res[0] : "missing or duplicate result");
    // Robot and garden both publish readiness and a stable target before the next click.
    if (mode === "crystal-front") await delay(400);
  }
  // The final hit starts travel or impact. Keep the existing per-game
  // deadline and wait for the real transition rather than a fixed sleep.
  let final = await ev(finalState);
  while (generation === currentRun && !completed(mode, final, n, savedStop ?? 0)) {
    await delay(150);
    final = await ev(finalState);
  }
  return { outcomes, final };
}

for (const mode of ["garden-adventure", "robotfaltet", "crystal-front"]) {
 try {
  const started = performance.now();
  const a = await withLimit(mode + ": 5 aimed shots", run(mode, false));
  console.log(mode, "five shots including navigation (ms)", Math.round(performance.now() - started));
  const hits = a.outcomes.filter(o => o === "hit").length;
  check(a.outcomes.length === 5 && hits === 5, mode + ": 5 aimed shots = " + hits + " hits " + JSON.stringify(a.outcomes) + " final " + JSON.stringify(a.final));
  if (mode === "garden-adventure") {
    const progress = await ev("Array.from(document.querySelectorAll('.ja-progress strong,.ja-progress small'), el => el.textContent)");
    check(progress[0] === "Nivå 1/8" && progress[1] === "Trädgården · Stopp 6/12", "garden progress after five shots");
    const c = await withLimit(mode + ": saved round", run(mode, false, 60));
    const ch = c.outcomes.filter(o => o === "hit").length;
    check(c.outcomes.length === 5 && ch === 5, mode + ": saved round at stop 60, 5 aimed shots = " + ch + " hits " + JSON.stringify(c.outcomes));
  }
  const b = await withLimit(mode + ": bad shot", run(mode, true));
  const aimed = b.outcomes.filter((o, i) => i !== 1);
  check(b.outcomes[1] === "miss", mode + ": bad shot misses " + JSON.stringify(b.outcomes));
  check(aimed.length >= 4 && aimed.every(o => o === "hit"), mode + ": aimed shots around the bad one hit");
  const expected = mode === "robotfaltet" ? 5 : 6;
  check(b.outcomes.length === expected && completed(mode, b.final, expected, 0), mode + ": round finishes after the bad shot " + JSON.stringify(b.final));
 } catch (e) { ++currentRun; check(false, mode + ": " + (e && e.message ? e.message : e)); }
}

// A player's assist must never replace the journey or remove scenery.
await load("garden-adventure");
// The forest loads asynchronously and can insert new objects before grass
// in traversal order. Require a loaded world and compare by object identity.
for (let i = 0; i < 80; i++) {
  if (await ev("window.__swingworld.getMode().world.ready") === true) break;
  if (i === 79) throw new Error("Garden world failed to load");
  await delay(250);
}
const snap = `(()=>{
  const m=window.__swingworld.getMode(), out={};
  m.scene.traverse(o=>{
    if(!o.isInstancedMesh) return;
    let s=0;
    for(const v of o.instanceMatrix.array) s=(s*31+Math.round(v*1e5))%4294967291;
    out[o.id]=o.count+':'+s;
  });
  return out;
})()`;
const setP = async (p) => {
  const active = await ev(`(()=>{const app=window.__swingworld;app.setPlayerProfile("${p}");return app.getPlayerProfile()})()`);
  check(active === p, "garden assist profile " + p);
  await delay(1500);
  check(await ev("window.__swingworld.getMode().hero.group.visible && document.body.dataset.profile === 'adult'"), "shared garden hero and interface");
};
const k1 = await ev(snap);
await delay(3000);
const k1b = await ev(snap);
await setP("adult");
const adult = await ev(snap);
await setP("kids");
const k2 = await ev(snap);
if (![k1,k1b,adult,k2].every(v => v && typeof v === "object" && Object.keys(v).length)) {
  check(false, "garden grass: could not read instance matrices");
} else {
  const ids = Object.keys(k1);
  const drift = new Set(ids.filter(i => i in k1b && k1[i] !== k1b[i]));
  const stable = ids.filter(i => !drift.has(i));
  const thinned = stable.filter(i => i in adult && k1[i] !== adult[i]).length;
  const diff = stable.filter(i => !(i in k1b) || !(i in adult) || k1[i] !== k2[i]);
  check(thinned === 0 && stable.length > 0, "garden grass: same lane for both players (" + thinned + " meshes differ from adult)");
  check(diff.length === 0, "garden grass: kids -> adult -> kids matrices identical to start (" + diff.length + " differ, " + drift.size + " animated ignored) " + JSON.stringify({diff, drift:[...drift], n:ids.length}));
}

console.log(failures ? "kidsPlayableTest FAILED: " + failures : "kidsPlayableTest OK");
// Wait for Chrome to close its profile before the process exit hook
// removes it. Otherwise a final profile write can race directory cleanup.
shuttingDown = true;
const closed = new Promise(resolve => chrome.once("close", resolve));
ws.send(JSON.stringify({ id: seq++, method: "Browser.close" }));
await Promise.race([closed, delay(5000)]);
process.exit(failures ? 1 : 0);
