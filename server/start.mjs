import { spawn } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const viteBin = path.join(root, "node_modules", "vite", "bin", "vite.js");
const observerEntry = path.join(root, "server", "observer.ts");
const extraViteArgs = process.argv.slice(2);
const observerHealth = "http://127.0.0.1:8787/health";

async function observerAlreadyUp() {
  try {
    const response = await fetch(observerHealth, { signal: AbortSignal.timeout(400) });
    return response.ok;
  } catch {
    return false;
  }
}

const children = [];
if (await observerAlreadyUp()) {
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
