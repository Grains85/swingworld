import { test } from "node:test";
import assert from "node:assert/strict";
import { once } from "node:events";
import { spawn } from "node:child_process";
import { stopCapture } from "./stop_capture.mjs";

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
