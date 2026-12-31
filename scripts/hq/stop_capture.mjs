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
export function captureShutdown(child, getSocket, platform = process.platform) {
  let pending;
  return () => {
    if (pending) return pending;
    if (!child.pid || child.exitCode !== null || child.signalCode !== null) {
      return pending = Promise.resolve();
    }
    const requestExit = () => {
      try {
        const socket = getSocket();
        if (!socket) return false;
        socket.send(JSON.stringify({ type: "quit" }));
        return true;
      } catch { return false; }
    };
    if (platform !== "darwin") {
      pending = stopCapture(child);
      requestExit();
      return pending;
    }
    // A Mac commandlet can block the game thread while building Nanite
    // assemblies. TERM during that wait has coincided with SIGSEGV. Keep
    // the lock and let the game consume quit, even on a late connection.
    let retry;
    pending = new Promise(resolve => {
      child.once("exit", () => {
        clearInterval(retry);
        resolve();
      });
    });
    if (!requestExit()) {
      retry = setInterval(() => {
        if (requestExit()) clearInterval(retry);
      }, 250);
    }
    return pending;
  };
}
