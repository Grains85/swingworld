import { spawn } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

// Each run owns exactly one profile, even when tests run in parallel.
export function launchTestChrome(executable, args, options) {
  const profile = mkdtempSync(join(tmpdir(), "swingworld-chrome-"));
  function removeProfile() {
    rmSync(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
  }

  let chrome;
  try {
    chrome = spawn(executable, [`--user-data-dir=${profile}`, ...args], options);
  } catch (error) {
    removeProfile();
    throw error;
  }

  // Some one-off probes call process.exit() before the child closes.
  function onExit() {
    if (chrome.pid && chrome.exitCode === null && chrome.signalCode === null) {
      chrome.kill("SIGKILL");
    }
    removeProfile();
  }
  function interrupt() {
    process.exit(130);
  }
  function terminate() {
    process.exit(143);
  }
  process.once("exit", onExit);
  process.once("SIGINT", interrupt);
  process.once("SIGTERM", terminate);
  chrome.once("close", () => {
    process.off("exit", onExit);
    process.off("SIGINT", interrupt);
    process.off("SIGTERM", terminate);
    removeProfile();
  });
  return chrome;
}
