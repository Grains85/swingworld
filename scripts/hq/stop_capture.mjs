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
