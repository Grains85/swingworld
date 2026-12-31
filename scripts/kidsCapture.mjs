
import { spawn } from "node:child_process";
import { setTimeout as delay } from "node:timers/promises";
import { writeFileSync, mkdirSync, readFileSync } from "node:fs";
import { createHash } from "node:crypto";

const PORT = 9369, VITE = "http://127.0.0.1:5267";
const W = 1920, H = 1080;
const OUT = process.env.OUT ?? "/Users/johan/swi167/shots/r7";
mkdirSync(OUT, { recursive: true });
const chrome = spawn("/Applications/Google Chrome.app/Contents/MacOS/Google Chrome", ["--headless=new","--remote-debugging-port="+PORT,"--window-size="+W+","+H,"--no-first-run","--no-default-browser-check","--use-angle=metal","--enable-unsafe-swiftshader","--user-data-dir=/tmp/swi167-chrome-"+PORT,"about:blank"], { stdio: "ignore" });
const cleanup = () => { try { chrome.kill("SIGTERM"); } catch {} };
process.on("exit", cleanup);
let ws, failures = [];
try {
  for (let i = 0; i < 60; i++) { try { const l = await (await fetch("http://127.0.0.1:"+PORT+"/json/list")).json(); const p = l.find(t=>t.type==="page"); if (p) { ws = new WebSocket(p.webSocketDebuggerUrl); break; } } catch {} await delay(200); }
  if (!ws) throw new Error("Chrome CDP not ready");
  await new Promise((res, rej) => { ws.addEventListener("open", res); ws.addEventListener("error", rej); });
  let seq = 1;
  const rpc = (method, params={}) => new Promise((res, rej) => { const id = seq++; const on = (e) => { const m = JSON.parse(e.data); if (m.id !== id) return; ws.removeEventListener("message", on); m.error ? rej(new Error(m.error.message)) : res(m.result); }; ws.addEventListener("message", on); ws.send(JSON.stringify({ id, method, params })); });
  const ev = async (x) => { const r = await rpc("Runtime.evaluate", { expression: x, awaitPromise: true, returnByValue: true }); if (r.exceptionDetails) { console.warn("JS err", JSON.stringify(r.exceptionDetails).slice(0,200)); return null; } return r.result?.value; };
  await rpc("Page.enable");
  await rpc("Emulation.setDeviceMetricsOverride", { width: W, height: H, deviceScaleFactor: 1, mobile: false });
  const shot = async (n) => { const r = await rpc("Page.captureScreenshot", { format: "jpeg", quality: 86 }); writeFileSync(OUT + "/" + n + ".jpg", Buffer.from(r.data, "base64")); };
  const nav = async (url, ms) => { await rpc("Page.navigate", { url }); await delay(ms); };
  const click = async (x, y, shift=false) => {
    const modifiers = shift ? 8 : 0;
    await rpc("Input.dispatchMouseEvent", { type: "mouseMoved", x, y, modifiers });
    await rpc("Input.dispatchMouseEvent", { type: "mousePressed", x, y, button: "left", modifiers, clickCount: 1 });
    await delay(50);
    await rpc("Input.dispatchMouseEvent", { type: "mouseReleased", x, y, button: "left", modifiers, clickCount: 1 });
  };
  const clickSel = async (sel) => {
    const pt = await ev("(() => { const el = document.querySelector(" + JSON.stringify(sel) + "); if (!el) return null; const b = el.getBoundingClientRect(); return { x: b.left + b.width/2, y: b.top + b.height/2 }; })()");
    if (!pt) return false;
    await click(pt.x, pt.y); return true;
  };
  const log = {};

  // MENUS via data-choice-id
  const menus = [[null,"menu_world"],["pony-world","menu_pony"],["sports","menu_sports"],["blocks","menu_blocks"],["robot-zombie","menu_robot_zombie"],["fantasy-golf","menu_golf"]];
  for (const [cid, name] of menus) {
    await nav(VITE + "/?profile=kids&lang=sv&graphics=web", 2400);
    if (cid) { const ok = await clickSel('[data-choice-id="' + cid + '"]'); if (!ok) failures.push("menu card missing " + cid); await delay(1800); }
    await shot(name);
  }
  const hashes = {};
  for (const [, name] of menus) {
    const h = createHash("md5").update(readFileSync(OUT + "/" + name + ".jpg")).digest("hex");
    if (hashes[h]) failures.push("identical menu images: " + hashes[h] + " == " + name);
    hashes[h] = name;
  }

  const modes = ["goal-shots","bowling","dart","bullseye","duck-pond","bubble-shooter","mini-golf","driving-range","horse-walk","pony","runt-hagen","knattecupen","hopptavling","galopplopp","guldapplejakt","ponnyspa","boss-battle","train","robotfaltet","zombietaget","tradgardskriget","garden-3d","garden-adventure","crystal-front","desert-marksman"];
  const only = process.env.MODES ? process.env.MODES.split(",") : modes;
  for (const id of only) {
    const url = VITE + "/?profile=kids&lang=sv&graphics=web&mode=" + id;
    await nav(url, id === "driving-range" || id === "bullseye" ? 6500 : 3800);
    await shot(id + "_start");
    // HIT attempt: Shift+click on the target ring if shown, else centre
    const ring = await ev("(() => { const t = window.__kidsTarget; if (t && performance.now() - t.t < 1000 && t.x > 20 && t.x < innerWidth - 20 && t.y > 20 && t.y < innerHeight - 20) return { x: t.x, y: t.y }; const r = document.querySelector('#kph .kph-ring'); if (!r || getComputedStyle(r).display === 'none') return null; const b = r.getBoundingClientRect(); return { x: b.left + b.width/2, y: b.top + b.height/2 }; })()");
    const hx = ring ? ring.x : 960, hy = ring ? ring.y : 520;
    await click(hx, hy, true);
    let bursts = [];
    for (let t = 0; t < 16; t++) { await delay(400); bursts = (await ev("window.__kph ? window.__kph.bursts() : []")) || []; if (bursts.length) break; }
    if (id === "pony") {
      for (let t = 0; t < 30; t++) { await delay(500); const pt = await ev("(() => { const els = [...document.querySelectorAll('body *')].filter(e => /\b(Äpple|Morot)\b/.test(e.textContent || '') && e.getBoundingClientRect().width > 0); if (!els.length) return null; const b = els[0].getBoundingClientRect(); return { x: b.left + b.width/2, y: b.top + b.height/2 }; })()"); if (pt) { await click(pt.x, pt.y); break; } }
    }
    await delay(id === "pony" ? 5000 : 500);
    await shot(id + "_hit");
    log[id + "_ringS"] = await ev("(() => { const r = document.querySelector('#kph .kph-ring'); const t = window.__kidsTarget; if (!r || getComputedStyle(r).display === 'none') return { ring: null, target: t ? [Math.round(t.x), Math.round(t.y)] : null }; const b = r.getBoundingClientRect(); return { ring: [Math.round(b.left+b.width/2), Math.round(b.top+b.height/2), Math.round(b.width)], target: t ? [Math.round(t.x), Math.round(t.y)] : null }; })()");
    const filledHit = await ev("window.__kph ? window.__kph.filled() : -1");
    log[id] = { hit: { bursts, filled: filledHit, at: [Math.round(hx), Math.round(hy)] } };
    // MISS attempt: fresh load, Shift+click at the far edge
    await nav(url, id === "driving-range" || id === "bullseye" ? 6500 : 3800);
    await click(120, 640, true);
    bursts = [];
    for (let t = 0; t < 16; t++) { await delay(400); bursts = (await ev("window.__kph ? window.__kph.bursts() : []")) || []; if (bursts.length) break; }
    await delay(500);
    await shot(id + "_miss");
    const filledMiss = await ev("window.__kph ? window.__kph.filled() : -1");
    log[id].miss = { bursts, filled: filledMiss };
    console.log(id, JSON.stringify(log[id]));
  }
  // mini-golf mid shot for camera check
  await nav(VITE + "/?profile=kids&lang=sv&graphics=web&mode=mini-golf", 3800);
  await click(960, 700, true);
  await delay(1500);
  await shot("mini-golf_mid");
  writeFileSync(OUT + "/results.json", JSON.stringify({ log, failures }, null, 1));
  if (failures.length) { console.error("CAPTURE FAILED:\n" + failures.join("\n")); process.exitCode = 1; }
  console.log("ALL DONE");
} catch (e) { console.error("CAPTURE ERROR:", e); process.exitCode = 1; }
finally { try { ws?.close(); } catch {} cleanup(); }
