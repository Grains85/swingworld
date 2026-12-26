import { spawn } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const viteBin = path.join(root, "node_modules", "vite", "bin", "vite.js");
const observerEntry = path.join(root, "server", "observer.ts");
const rawArgs = process.argv.slice(2);
const webOnly = rawArgs.includes("--web");
const noLaunch = rawArgs.includes("--no-launch");
const extraViteArgs = rawArgs.filter((a) => a !== "--web" && a !== "--no-launch" && a !== "--open");

const observerBase = "http://127.0.0.1:8787";
const observerHealth = `${observerBase}/health`;
const viteBase = "http://127.0.0.1:5173";

async function httpOk(url, timeoutMs = 400) {
  try {
    const response = await fetch(url, { signal: AbortSignal.timeout(timeoutMs) });
    return response.ok;
  } catch {
    return false;
  }
}

async function waitForUrl(url, maxMs = 15000) {
  const deadline = Date.now() + maxMs;
  while (Date.now() < deadline) {
    if (await httpOk(url, 500)) return true;
    await new Promise((r) => setTimeout(r, 200));
  }
  return false;
}

function openInBrowser(url) {
  const cmd = process.platform === "darwin" ? "open" : process.platform === "win32" ? "cmd" : "xdg-open";
  const args = process.platform === "win32" ? ["/c", "start", "", url] : [url];
  try {
    const child = spawn(cmd, args, { stdio: "ignore", detached: true });
    child.unref();
  } catch {
    // ignore
  }
}

const children = [];
if (await httpOk(observerHealth)) {
  console.log("Swingworld observer already running on http://127.0.0.1:8787");
} else {
  children.push(
    spawn(process.execPath, ["--experimental-strip-types", observerEntry], {
      cwd: root,
      stdio: "inherit",
    }),
  );
}

children.push(
  spawn(process.execPath, [viteBin, ...extraViteArgs], {
    cwd: root,
    stdio: "inherit",
    env: { ...process.env, SWINGWORLD_SKIP_OBSERVER: "1" },
  }),
);

let shuttingDown = false;
function shutdown(code = 0) {
  if (shuttingDown) return;
  shuttingDown = true;
  for (const child of children) {
    if (!child.killed) {
      try {
        child.kill("SIGTERM");
      } catch {
        // ignore
      }
    }
  }
  setTimeout(() => process.exit(code), 150);
}

for (const child of children) {
  child.on("exit", (code) => {
    if (!shuttingDown) shutdown(code ?? 0);
  });
}

process.on("SIGINT", () => shutdown(0));
process.on("SIGTERM", () => shutdown(0));

if (!noLaunch) {
  void (async () => {
    const [obsReady, viteReady] = await Promise.all([waitForUrl(observerHealth), waitForUrl(viteBase)]);
    if (shuttingDown || !viteReady) return;
    if (webOnly) {
      const url = `${viteBase}/?graphics=web`;
      console.log(`\nÖppnar Swingworld (webbvariant) i webbläsaren: ${url}`);
      openInBrowser(url);
      return;
    }
    if (obsReady) {
      try {
        const st = await (await fetch(`${observerBase}/hq/status`, { signal: AbortSignal.timeout(1500) })).json();
        if (st && st.installed) {
          const webUrl = encodeURIComponent(`${viteBase}/?hqHost=1`);
          const res = await fetch(`${observerBase}/hq/start?webUrl=${webUrl}`, {
            method: "POST",
            signal: AbortSignal.timeout(2500),
          });
          if (res.ok) {
            console.log(`\nSwingworld HQ startar i eget fönster (bakgrundsserver ${viteBase}).`);
            console.log('Tips: kör "npm run web" för den snabba webbläsarvarianten utan Unreal.\n');
            return;
          }
        }
      } catch {
        // fall through to browser fallback
      }
    }
    console.log(`\nUnreal HQ är inte installerat — öppnar Swingworld i webbläsaren: ${viteBase}/`);
    openInBrowser(`${viteBase}/`);
  })();
}
