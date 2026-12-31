// Operate only on the ChildProcess returned by this capture's spawn().
// Keep the Unreal lock until exit, including when a load stalls.
export function stopCapture(child, graceMs = 8000, termMs = 1800) {
  if (!child.pid || child.exitCode !== null || child.signalCode !== null) return Promise.resolve();
  return new Promise((resolve) => {
    let escalation;
    const grace = setTimeout(() => {
      child.kill("SIGTERM");
      escalation = setTimeout(() => child.kill("SIGKILL"), termMs);
    }, graceMs);
    child.once("exit", () => {
      clearTimeout(grace);
      clearTimeout(escalation);
      resolve();
    });
  });
}

// Both normal completion and interruption must give Unreal time to shut down.
// Multiple signals must not start a second timer during engine teardown.
export function captureShutdown(child, getSocket) {
  let pending;
  return () => {
    if (!pending) {
      pending = stopCapture(child);
      try { getSocket()?.send(JSON.stringify({ type: "quit" })); }
      catch { /* The child may already have disconnected. */ }
    }
    return pending;
  };
}
