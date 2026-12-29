
// Kids layout resolution check: every kids screen at 4 sizes.
// Fails on clipped text, overlapping HUD panels, off-screen UI, and text/buttons below minimum size.
import { spawn } from "node:child_process";
import { setTimeout as delay } from "node:timers/promises";
import { writeFileSync, mkdirSync } from "node:fs";
const PORT = 9371, VITE = process.env.VITE ?? "http://127.0.0.1:5267";
const OUT = process.env.OUT ?? "/Users/johan/swi167/rescheck";
mkdirSync(OUT, { recursive: true });
const SIZES = [[1280,720],[1440,900],[1600,900],[1920,1080]];
const chrome = spawn("/Applications/Google Chrome.app/Contents/MacOS/Google Chrome", ["--headless=new","--remote-debugging-port="+PORT,"--window-size=1920,1080","--no-first-run","--use-angle=metal","--enable-unsafe-swiftshader","--user-data-dir=/tmp/swi167-chrome-"+PORT,"about:blank"], { stdio: "ignore" });
const cleanup = () => { try { chrome.kill("SIGTERM"); } catch {} };
process.on("exit", cleanup);
let ws;
const report = [];
try {
  for (let i = 0; i < 60; i++) { try { const l = await (await fetch("http://127.0.0.1:"+PORT+"/json/list")).json(); const p = l.find(t=>t.type==="page"); if (p) { ws = new WebSocket(p.webSocketDebuggerUrl); break; } } catch {} await delay(200); }
  await new Promise((res, rej) => { ws.addEventListener("open", res); ws.addEventListener("error", rej); });
  let seq = 1;
  const rpc = (method, params={}) => new Promise((res, rej) => { const id = seq++; const on = (e) => { const m = JSON.parse(e.data); if (m.id !== id) return; ws.removeEventListener("message", on); m.error ? rej(new Error(m.error.message)) : res(m.result); }; ws.addEventListener("message", on); ws.send(JSON.stringify({ id, method, params })); });
  const ev = async (x) => { const r = await rpc("Runtime.evaluate", { expression: x, awaitPromise: true, returnByValue: true }); if (r.exceptionDetails) return null; return r.result?.value; };
  await rpc("Page.enable");

  const CHECK = String.raw`(() => {
    const W = innerWidth, H = innerHeight, issues = [];
    const vis = (el) => {
      const cs = getComputedStyle(el);
      if (cs.display === "none" || cs.visibility === "hidden" || +cs.opacity < 0.05) return false;
      for (let p = el.parentElement; p; p = p.parentElement) { const c = getComputedStyle(p); if (c.display === "none" || c.visibility === "hidden" || +c.opacity < 0.05) return false; }
      const r = el.getBoundingClientRect(); return r.width > 1 && r.height > 1;
    };
    const name = (el) => el.tagName.toLowerCase() + (el.id ? "#" + el.id : "") + (el.className && typeof el.className === "string" ? "." + el.className.trim().split(/\s+/).slice(0,2).join(".") : "");
    const clippedByAncestor = (el, r) => {
      for (let p = el.parentElement; p && p !== document.body; p = p.parentElement) {
        const c = getComputedStyle(p);
        if (/(hidden|clip|scroll|auto)/.test(c.overflow + c.overflowX + c.overflowY)) {
          const pr = p.getBoundingClientRect();
          if (r.left < pr.left - 2 || r.right > pr.right + 2 || r.top < pr.top - 2 || r.bottom > pr.bottom + 2) return name(p);
        }
      }
      return null;
    };
    const texts = [];
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    let n;
    while ((n = walker.nextNode())) {
      const t = n.textContent.trim(); if (!t) continue;
      const el = n.parentElement; if (!el || ["SCRIPT","STYLE","NOSCRIPT"].includes(el.tagName)) continue;
      if (!vis(el)) continue;
      const rg = document.createRange(); rg.selectNodeContents(n);
      const r = rg.getBoundingClientRect(); if (r.width < 1 || r.height < 1) continue;
      texts.push({ el, t, r });
    }
    for (const { el, t, r } of texts) {
      const label = JSON.stringify(t.slice(0, 30));
      if (r.left < -1 || r.top < -1 || r.right > W + 1 || r.bottom > H + 1) issues.push("offscreen text " + label + " " + name(el));
      const clip = clippedByAncestor(el, r); if (clip) issues.push("clipped text " + label + " by " + clip);
      if ((el.scrollWidth > el.clientWidth + 2 || el.scrollHeight > el.clientHeight + 2) && /(hidden|clip)/.test(getComputedStyle(el).overflow + getComputedStyle(el).overflowX)) issues.push("clipped text " + label + " in " + name(el));
      const fs = parseFloat(getComputedStyle(el).fontSize);
      if (fs < 14) issues.push("tiny text " + label + " " + fs.toFixed(1) + "px " + name(el));
    }
    // overlaps between text pieces in different HUD containers
    const root = (el) => { let p = el; while (p.parentElement && p.parentElement !== document.body && getComputedStyle(p.parentElement).position !== "fixed" && p.parentElement.id !== "ui") p = p.parentElement; return p; };
    for (let i = 0; i < texts.length; i++) for (let j = i + 1; j < texts.length; j++) {
      const a = texts[i], b = texts[j];
      if (a.el.contains(b.el) || b.el.contains(a.el)) continue;
      if (root(a.el) === root(b.el) && root(a.el) !== a.el) continue;
      const ox = Math.min(a.r.right, b.r.right) - Math.max(a.r.left, b.r.left);
      const oy = Math.min(a.r.bottom, b.r.bottom) - Math.max(a.r.top, b.r.top);
      if (ox > 4 && oy > 4) issues.push("overlap " + JSON.stringify(a.t.slice(0,20)) + " / " + JSON.stringify(b.t.slice(0,20)));
    }
    for (const b of document.querySelectorAll("button, [role=button]")) {
      if (!vis(b)) continue;
      const r = b.getBoundingClientRect();
      if (r.left < -1 || r.top < -1 || r.right > W + 1 || r.bottom > H + 1) issues.push("offscreen button " + name(b) + " " + JSON.stringify((b.textContent||"").trim().slice(0,20)));
      if (r.width < 40 || r.height < 40) issues.push("small button " + name(b) + " " + Math.round(r.width) + "x" + Math.round(r.height));
    }
    return { mode: document.body.dataset.mode || "", issues: [...new Set(issues)] };
  })()`;

  const screens = [];
  const menus = [[null,"menu_world"],["pony-world","menu_pony"],["sports","menu_sports"],["blocks","menu_blocks"],["robot-zombie","menu_robot_zombie"],["fantasy-golf","menu_golf"]];
  const modes = ["goal-shots","bowling","dart","bullseye","duck-pond","bubble-shooter","mini-golf","driving-range","horse-walk","pony","runt-hagen","knattecupen","hopptavling","galopplopp","guldapplejakt","ponnyspa","boss-battle","train","robotfaltet","zombietaget","tradgardskriget","garden-3d","garden-adventure","crystal-front","desert-marksman"];
  for (const [w, h] of SIZES) {
    await rpc("Emulation.setDeviceMetricsOverride", { width: w, height: h, deviceScaleFactor: 1, mobile: false });
    for (const [cid, nm] of menus) {
      await rpc("Page.navigate", { url: VITE + "/?profile=kids&lang=sv&graphics=web" });
      await delay(2400);
      if (cid) {
        const pt = await ev("(() => { const el = document.querySelector('[data-choice-id=\"" + cid + "\"]'); if (!el) return null; const b = el.getBoundingClientRect(); return { x: b.left + b.width/2, y: b.top + b.height/2 }; })()");
        if (pt) { await rpc("Input.dispatchMouseEvent", { type: "mousePressed", x: pt.x, y: pt.y, button: "left", clickCount: 1 }); await rpc("Input.dispatchMouseEvent", { type: "mouseReleased", x: pt.x, y: pt.y, button: "left", clickCount: 1 }); }
        await delay(1600);
      }
      const res = await ev(CHECK);
      report.push({ size: w + "x" + h, screen: nm, issues: res?.issues ?? ["check failed"] });
    }
    for (const id of modes) {
      await rpc("Page.navigate", { url: VITE + "/?profile=kids&lang=sv&graphics=web&mode=" + id });
      await delay(id === "driving-range" || id === "bullseye" ? 6500 : 3600);
      const res = await ev(CHECK);
      report.push({ size: w + "x" + h, screen: id, issues: res?.issues ?? ["check failed"] });
    }
  }
  writeFileSync(OUT + "/resolution_report.json", JSON.stringify(report, null, 1));
  const bad = report.filter(r => r.issues.length);
  const counts = {};
  for (const r of bad) for (const i of r.issues) { const k = i.replace(/"[^"]*"/g, '"…"').replace(/\d+/g, "N"); counts[k] = (counts[k] || 0) + 1; }
  console.log("screens checked:", report.length, "with issues:", bad.length);
  for (const [k, v] of Object.entries(counts).sort((a, b) => b[1] - a[1])) console.log(v, k);
  process.exitCode = bad.length ? 1 : 0;
} catch (e) { console.error("ERROR", e); process.exitCode = 2; }
finally { try { ws?.close(); } catch {} cleanup(); }
