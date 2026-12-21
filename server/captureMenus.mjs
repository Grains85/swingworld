import { spawn } from "node:child_process";
import { mkdir, writeFile } from "node:fs/promises";
import { setTimeout as delay } from "node:timers/promises";

const chromePath = "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const port = 9337;
const outDir = process.argv[2] ?? "design/implementation";
const base = process.argv[3] ?? "http://127.0.0.1:5173/";

const chrome = spawn(chromePath, [
  `--remote-debugging-port=${port}`,
  "--window-size=1920,1080",
  "--hide-scrollbars",
  "--no-first-run",
  "--disable-search-engine-choice-screen",
  "--user-data-dir=/tmp/swing-chrome-capture",
  "about:blank",
], { stdio: "ignore" });

async function waitForDebugger() {
  for (let i = 0; i < 50; i++) {
    try {
      const res = await fetch(`http://127.0.0.1:${port}/json/version`);
      if (res.ok) return await res.json();
    } catch {
      // retry
    }
    await delay(150);
  }
  throw new Error("Chrome debugger startade inte");
}

function rpc(ws, id, method, params = {}) {
  return new Promise((resolve, reject) => {
    const onMessage = (event) => {
      const msg = JSON.parse(event.data);
      if (msg.id !== id) return;
      ws.removeEventListener("message", onMessage);
      if (msg.error) reject(new Error(msg.error.message));
      else resolve(msg.result);
    };
    ws.addEventListener("message", onMessage);
    ws.send(JSON.stringify({ id, method, params }));
  });
}

async function evaluate(ws, expression) {
  const result = await rpc(ws, nextId(), "Runtime.evaluate", {
    expression,
    awaitPromise: true,
    returnByValue: true,
  });
  return result.result?.value;
}

let seq = 1;
function nextId() {
  seq += 1;
  return seq;
}

async function screenshot(ws, name, width, height) {
  await rpc(ws, nextId(), "Emulation.setDeviceMetricsOverride", {
    width, height, deviceScaleFactor: 1, mobile: false,
  });
  await delay(350);
  const shot = await rpc(ws, nextId(), "Page.captureScreenshot", { format: "png", fromSurface: true });
  const file = `${outDir}/${name}`;
  await writeFile(file, Buffer.from(shot.data, "base64"));
  console.log(file);
}

async function key(ws, key, code, vk) {
  await rpc(ws, nextId(), "Input.dispatchKeyEvent", { type: "keyDown", key, code, windowsVirtualKeyCode: vk });
  await rpc(ws, nextId(), "Input.dispatchKeyEvent", { type: "keyUp", key, code, windowsVirtualKeyCode: vk });
  await delay(1100);
}

async function waitFor(ws, expression, timeoutMs = 20000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    if (await evaluate(ws, expression)) return;
    await delay(150);
  }
  throw new Error(`Timeout: ${expression}`);
}

try {
  await mkdir(outDir, { recursive: true });
  const version = await waitForDebugger();
  const ws = new WebSocket(version.webSocketDebuggerUrl);
  await new Promise((resolve, reject) => {
    ws.addEventListener("open", resolve);
    ws.addEventListener("error", reject);
  });

  let page;
  for (let i = 0; i < 30 && !page; i++) {
    const targets = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json();
    page = targets.find((item) => item.type === "page" && (item.url === "about:blank" || item.url.startsWith("http")));
    if (!page) await delay(150);
  }
  if (!page) throw new Error("Ingen Chrome-flik att styra");
  const pageWs = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((resolve, reject) => {
    pageWs.addEventListener("open", resolve);
    pageWs.addEventListener("error", reject);
  });

  await rpc(pageWs, nextId(), "Page.enable");
  await rpc(pageWs, nextId(), "Runtime.enable");
  await rpc(pageWs, nextId(), "Emulation.setDeviceMetricsOverride", {
    width: 1920, height: 1080, deviceScaleFactor: 1, mobile: false,
  });
  await rpc(pageWs, nextId(), "Page.navigate", { url: base });
  await delay(2800);
  await evaluate(pageWs, `document.querySelector('[data-start-btn]')?.click()`);
  await delay(900);

  const sizes = [
    [1920, 1080],
    [1440, 1080],
  ];

  for (const [w, h] of sizes) {
    await screenshot(pageWs, `varldskarta-${w}x${h}.png`, w, h);
  }

  await key(pageWs, "2", "Digit2", 50);
  await waitFor(pageWs, `document.querySelector('.world-menu .world-sign.left .sign-label')?.textContent === 'Ponnyhagen'`);
  for (const [w, h] of sizes) {
    await screenshot(pageWs, `aventyr-${w}x${h}.png`, w, h);
  }

  await key(pageWs, "5", "Digit5", 53);
  await key(pageWs, "5", "Digit5", 53);
  await waitFor(pageWs, `document.querySelector('.world-menu .world-sign.left .sign-label')?.textContent === 'Äventyr'`);
  await key(pageWs, "3", "Digit3", 51);
  await waitFor(pageWs, `document.querySelector('.world-menu .world-sign.left .sign-label')?.textContent === 'Blockkaos'`);
  for (const [w, h] of sizes) {
    await screenshot(pageWs, `arena-${w}x${h}.png`, w, h);
  }

  await key(pageWs, "5", "Digit5", 53);
  await key(pageWs, "5", "Digit5", 53);
  await waitFor(pageWs, `document.querySelector('.world-menu .world-sign.left .sign-label')?.textContent === 'Äventyr'`);
  await key(pageWs, "2", "Digit2", 50);
  await waitFor(pageWs, `document.querySelector('.world-menu .world-sign.left .sign-label')?.textContent === 'Ponnyhagen'`);
  await key(pageWs, "2", "Digit2", 50);
  await waitFor(pageWs, `!document.querySelector('.pony-stage')?.classList.contains('hidden')`);
  await waitFor(pageWs, `document.querySelector('.paddock-hero')?.complete && document.querySelector('.pony-play-bg')?.complete`);
  await delay(900);
  await rpc(pageWs, nextId(), "Emulation.setDeviceMetricsOverride", {
    width: 1920, height: 1080, deviceScaleFactor: 1, mobile: false,
  });
  await delay(400);
  for (const [w, h] of sizes) {
    await screenshot(pageWs, `ponnyhagen-${w}x${h}.png`, w, h);
  }

  await key(pageWs, "r", "KeyR", 82);
  await key(pageWs, "1", "Digit1", 49);
  await waitFor(pageWs, `!document.querySelector('.pony-feed')?.classList.contains('hidden')`, 25000);
  await delay(500);
  for (const [w, h] of sizes) {
    await screenshot(pageWs, `matning-${w}x${h}.png`, w, h);
  }

  const labels = await evaluate(pageWs, `JSON.stringify({
    playHint: document.querySelector('.pony-play-hint')?.textContent,
    feedHint: document.querySelector('.pony-feed-hint')?.textContent,
    feedVisible: !document.querySelector('.pony-feed')?.classList.contains('hidden'),
    portrait: document.querySelector('.pony-portrait')?.getAttribute('src'),
    treats: [...document.querySelectorAll('.pony-treat .sign-label')].map((el) => el.textContent),
  })`);
  console.log(labels);

  pageWs.close();
  ws.close();
} finally {
  chrome.kill();
}
