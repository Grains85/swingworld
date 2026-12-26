// Zoom & scouting camera (zoomCamera.ts): "+" brings the camera up and zooms in one step, "-" zooms
// out one step and puts it away at 1x, Esc / a shot puts it away; FOV + scout glide math.
// Run: node server/zoomCameraTest.mjs
import assert from "node:assert/strict";
import { registerHooks } from "node:module";

registerHooks({
  resolve(id, context, next) {
    return next(id.startsWith(".") && !/\.\w+$/.test(id) ? id + ".ts" : id, context);
  },
});

const Z = await import("../src/modes/fantasy/course/zoomCamera.ts");
const { ZoomCamera, ZOOM_STEPS, zoomKeyKind, zoomFovDeg, scoutForwardM, scoutRiseM, formatZoom, MAX_ZOOM_FOV_DEG } = Z;

let passed = 0;
const ok = (name, fn) => {
  fn();
  passed++;
  console.log("ok  " + name);
};

ok("steps are 1.0, 1.8, 3.0, 4.5, 6.5", () => {
  assert.deepEqual([...ZOOM_STEPS], [1.0, 1.8, 3.0, 4.5, 6.5]);
});

ok("keys: + = numpad + zoom in; - numpad - zoom out; Esc; modifiers ignored", () => {
  assert.equal(zoomKeyKind({ key: "+" }), "in");
  assert.equal(zoomKeyKind({ key: "=", code: "Equal" }), "in");
  assert.equal(zoomKeyKind({ key: "+", code: "Equal" }), "in"); // US Shift+= / Swedish +
  assert.equal(zoomKeyKind({ key: "+", code: "NumpadAdd" }), "in");
  assert.equal(zoomKeyKind({ key: "Unidentified", code: "NumpadAdd" }), "in");
  assert.equal(zoomKeyKind({ key: "-" }), "out");
  assert.equal(zoomKeyKind({ key: "-", code: "NumpadSubtract" }), "out");
  assert.equal(zoomKeyKind({ key: "Escape" }), "escape");
  assert.equal(zoomKeyKind({ key: "+", metaKey: true }), null);
  assert.equal(zoomKeyKind({ key: "-", ctrlKey: true }), null);
  assert.equal(zoomKeyKind({ key: "a" }), null);
});

ok("+ opens the camera and steps up, clamped at max", () => {
  const c = new ZoomCamera();
  assert.equal(c.active, false);
  assert.equal(c.zoomIn(), true);
  assert.equal(c.step, 1);
  assert.equal(c.target, 1.8);
  assert.equal(c.engaged, true);
  c.zoomIn();
  assert.equal(c.target, 3.0);
  c.zoomIn();
  assert.equal(c.target, 4.5);
  c.zoomIn();
  assert.equal(c.target, 6.5);
  assert.equal(c.zoomIn(), false);
  assert.equal(c.step, 4);
});

ok("- steps down and closes at 1x", () => {
  const c = new ZoomCamera();
  c.zoomIn();
  c.zoomIn();
  assert.equal(c.zoomOut(), true);
  assert.equal(c.target, 1.8);
  assert.equal(c.zoomOut(), true);
  assert.equal(c.step, 0);
  assert.equal(c.target, 1);
  assert.equal(c.engaged, false);
  assert.equal(c.zoomOut(), false);
});

ok("Esc / shot reset puts the camera away", () => {
  const c = new ZoomCamera();
  c.zoomIn();
  c.zoomIn();
  c.zoomIn();
  assert.equal(c.reset(), true);
  assert.equal(c.step, 0);
  assert.equal(c.reset(), false);
});

ok("easing is smooth, monotonic and settles on the target", () => {
  const c = new ZoomCamera();
  c.zoomIn();
  c.zoomIn();
  let prev = c.current;
  let frames = 0;
  while (c.current !== 3.0 && frames < 600) {
    c.update(1 / 60);
    assert.ok(c.current >= prev - 1e-9, "no backward jump");
    assert.ok(c.current <= 3.0 + 1e-6, "no overshoot");
    prev = c.current;
    frames++;
  }
  assert.equal(c.current, 3.0);
  assert.ok(frames > 8 && frames < 120, "settles within ~2 s, frames=" + frames);
  c.reset();
  assert.equal(c.active, true, "still gliding back");
  for (let i = 0; i < 600 && c.active; i++) c.update(1 / 60);
  assert.ok(Math.abs(c.current - 1) < 0.0025, "back at 1x: " + c.current);
  assert.equal(c.active, false);
});

ok("FOV narrows with zoom, down to ~20 deg at max, base at 1x", () => {
  assert.equal(zoomFovDeg(50, 1), 50);
  const fovs = ZOOM_STEPS.map((z) => zoomFovDeg(50, z));
  for (let i = 1; i < fovs.length; i++) assert.ok(fovs[i] < fovs[i - 1], "monotonic " + fovs);
  assert.ok(fovs[fovs.length - 1] >= 18 && fovs[fovs.length - 1] <= 22, "max fov " + fovs[fovs.length - 1]);
  assert.ok(Math.abs(MAX_ZOOM_FOV_DEG - 20) < 1e-9);
  console.log("    fov by step:", fovs.map((f) => f.toFixed(1)).join(", "));
});

ok("scout glide: none at 1x, grows with zoom, capped by distance and max", () => {
  assert.equal(scoutForwardM(1, 200), 0);
  assert.equal(scoutRiseM(1), 0);
  let prev = 0;
  for (const z of ZOOM_STEPS.slice(1)) {
    const f = scoutForwardM(z, 200);
    assert.ok(f > prev, "grows");
    prev = f;
  }
  assert.ok(scoutForwardM(6.5, 200) <= 60 + 1e-9);
  assert.ok(scoutForwardM(6.5, 40) <= 40 * 0.45 + 1e-9, "never past 45% of the way");
  assert.ok(scoutForwardM(6.5, 40, true) < scoutForwardM(6.5, 40), "putting glides less");
  assert.ok(scoutRiseM(6.5) > scoutRiseM(1.8) && scoutRiseM(1.8) > 0);
  console.log("    glide at 200 m:", ZOOM_STEPS.map((z) => scoutForwardM(z, 200).toFixed(1)).join(", "));
});

ok("format", () => {
  assert.equal(formatZoom(1.8), "1.8\u00d7");
  assert.equal(formatZoom(6.5), "6.5\u00d7");
});

console.log("zoomCameraTest: " + passed + " passed");

