import { test } from "node:test";
import assert from "node:assert/strict";
import { once } from "node:events";
import { spawn } from "node:child_process";
import { captureShutdown, stopCapture } from "./stop_capture.mjs";

for (const ignore of [false, true]) {
  test("wait for capture exit, ignore TERM " + ignore, {timeout: 5000}, async t => {
    const child = spawn(process.execPath, ["-e", (ignore ? 'process.on("SIGTERM",()=>{});' : '') +
      'console.log("ready"); setInterval(()=>{},1000)']);
    t.after(() => child.kill("SIGKILL"));
    await once(child.stdout, "data");
    await stopCapture(child, 0, 100);
    assert.equal(child.signalCode, ignore ? "SIGKILL" : "SIGTERM");
    await stopCapture(child);
  });
}
test("a clean exit cancels both signals", async () => {
  const child = spawn(process.execPath, ["-e", ""]);
  await stopCapture(child);
  assert.equal(child.exitCode, 0);
  assert.equal(child.killed, false);
});
test("interrupted capture requests one clean engine exit", {timeout: 3000}, async t => {
  const child = spawn(process.execPath, ["-e", 'process.stdin.once("data", () => process.exit(0))']);
  t.after(() => { if (child.exitCode === null) child.kill(); });
  const commands = [];
  const shutdown = captureShutdown(child, () => ({ send(data) {
    commands.push(JSON.parse(data));
    child.stdin.write(data);
  }}));
  const pending = shutdown();
  assert.equal(shutdown(), pending);
  await pending;
  assert.deepEqual(commands, [{ type: "quit" }]);
  assert.equal(child.exitCode, 0);
  assert.equal(child.killed, false);
});
test("Mac waits for a late game connection without signalling the process", {timeout: 3000}, async t => {
  const child = spawn(process.execPath, ["-e", 'process.stdin.once("data", () => process.exit(0))']);
  t.after(() => { if (child.exitCode === null) child.kill(); });
  let socket;
  const shutdown = captureShutdown(child, () => socket, "darwin");
  const pending = shutdown();
  assert.equal(child.listenerCount("exit"), 1);
  socket = { send: data => child.stdin.write(data) };
  await pending;
  assert.equal(child.killed, false);
  assert.equal(child.exitCode, 0);
});
