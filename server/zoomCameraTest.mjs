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
const { lookSensitivity, rotateLook, LOOK_YAW_LIMIT, LOOK_PITCH_MIN, LOOK_PITCH_MAX } = Z;
const settle = (c, n = 400) => { for (let i = 0; i < n; i++) c.update(1 / 60); };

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


ok("free-look: pan turns the wanted look and eases toward it smoothly", () => {
  const c = new ZoomCamera();
  c.zoomIn();
  c.panBy(0.5, 0.2);
  assert.equal(c.targetYaw, 0.5);
  assert.equal(c.yaw, 0, "eased, not jumped");
  c.update(1 / 60);
  assert.ok(c.yaw > 0 && c.yaw < 0.5, "part way: " + c.yaw);
  settle(c);
  assert.ok(Math.abs(c.yaw - 0.5) < 1e-3 && Math.abs(c.pitch - 0.2) < 1e-3);
  assert.equal(c.lookOffCenter, true);
});

ok("free-look: yaw clamped to +/-1.15, pitch to -0.30..+0.38", () => {
  const c = new ZoomCamera();
  c.zoomIn();
  c.panBy(5, 5);
  assert.equal(c.targetYaw, LOOK_YAW_LIMIT);
  assert.equal(c.targetPitch, LOOK_PITCH_MAX);
  c.panBy(-10, -10);
  assert.equal(c.targetYaw, -LOOK_YAW_LIMIT);
  assert.equal(c.targetPitch, LOOK_PITCH_MIN);
});

ok("free-look: panning does nothing while the camera is put away", () => {
  const c = new ZoomCamera();
  c.panBy(0.5, 0.2);
  c.panDrag(100, 100);
  assert.equal(c.targetYaw, 0);
  assert.equal(c.targetPitch, 0);
});

ok("free-look: drag grabs the view (drag right looks left, drag down looks up)", () => {
  const c = new ZoomCamera();
  c.zoomIn();
  c.panDrag(100, 50);
  assert.ok(c.targetYaw < 0, "drag right -> look left");
  assert.ok(c.targetPitch > 0, "drag down -> look up");
});

ok("free-look: sensitivity drops with zoom, steady at 6.5x", () => {
  assert.equal(lookSensitivity(1.8), 1);
  let prev = 2;
  for (const z of ZOOM_STEPS.slice(1)) {
    const k = lookSensitivity(z);
    assert.ok(k < prev, "monotonic");
    prev = k;
  }
  assert.ok(lookSensitivity(6.5) < 0.3 && lookSensitivity(6.5) >= 0.22);
  const a = new ZoomCamera();
  a.zoomIn();
  settle(a);
  a.panDrag(50, 0);
  const b = new ZoomCamera();
  for (let i = 0; i < 4; i++) b.zoomIn();
  settle(b);
  b.panDrag(50, 0);
  assert.ok(Math.abs(b.targetYaw) < Math.abs(a.targetYaw) * 0.35, "6.5x pans much less per px");
});

ok("free-look: held arrow keys pan continuously, release stops", () => {
  const c = new ZoomCamera();
  c.zoomIn();
  c.setLookHold(1, 0);
  for (let i = 0; i < 30; i++) c.update(1 / 60);
  const y1 = c.targetYaw;
  assert.ok(y1 > 0.2, "panned right: " + y1);
  for (let i = 0; i < 30; i++) c.update(1 / 60);
  assert.ok(c.targetYaw > y1 + 0.2, "keeps panning while held");
  c.setLookHold(0, 0);
  const y2 = c.targetYaw;
  settle(c, 30);
  assert.equal(c.targetYaw, y2);
  c.setLookHold(0, -1);
  settle(c, 30);
  assert.ok(c.targetPitch < 0, "down looks down");
});

ok("free-look: recenterLook glides back to centre and keeps the zoom", () => {
  const c = new ZoomCamera();
  c.zoomIn();
  c.zoomIn();
  c.panBy(-0.8, 0.3);
  settle(c);
  c.recenterLook();
  assert.equal(c.step, 2);
  settle(c);
  assert.ok(Math.abs(c.yaw) < 1e-3 && Math.abs(c.pitch) < 1e-3);
  assert.equal(c.lookOffCenter, false);
  assert.equal(c.step, 2);
});

ok("free-look: zooming back out to 1x / Esc / snap return the look to the aim line", () => {
  const c = new ZoomCamera();
  c.zoomIn();
  c.zoomIn();
  c.panBy(0.9, -0.2);
  settle(c);
  c.zoomOut();
  assert.equal(c.targetYaw, 0.9, "still zoomed: look kept");
  c.zoomOut();
  assert.equal(c.step, 0);
  assert.equal(c.targetYaw, 0);
  assert.equal(c.targetPitch, 0);
  settle(c);
  assert.ok(Math.abs(c.yaw) < 1e-3 && Math.abs(c.pitch) < 1e-3, "glided back: " + c.yaw);

  const d = new ZoomCamera();
  d.zoomIn();
  d.panBy(-0.6, 0.2);
  d.setLookHold(1, 1);
  settle(d);
  d.reset();
  settle(d);
  assert.ok(Math.abs(d.yaw) < 1e-3 && Math.abs(d.pitch) < 1e-3);
  assert.equal(d.targetYaw, 0, "held key released on close");

  const e = new ZoomCamera();
  e.zoomIn();
  e.panBy(0.4, 0.1);
  settle(e);
  e.snap();
  assert.equal(e.yaw, 0);
  assert.equal(e.pitch, 0);
});

ok("rotateLook: yaw right / pitch up, distance kept, level horizon basis", () => {
  const pos = { x: 0, y: 2, z: 0 };
  const look = { x: 0, y: 2, z: -100 };
  const same = rotateLook(pos, look, 0, 0);
  assert.deepEqual(same, look);
  const r = rotateLook(pos, look, 0.5, 0);
  assert.ok(r.x > 0, "positive yaw looks to the right (+x)");
  assert.ok(Math.abs(Math.hypot(r.x, r.y - 2, r.z) - 100) < 1e-6);
  assert.ok(Math.abs(Math.atan2(r.x, -r.z) - 0.5) < 1e-9);
  const u = rotateLook(pos, look, 0, 0.3);
  assert.ok(u.y > 2, "positive pitch looks up");
  assert.ok(Math.abs(Math.hypot(u.x, u.y - 2, u.z) - 100) < 1e-6);
  const dn = rotateLook(pos, look, -1.15, -0.3);
  assert.ok(dn.x < 0 && dn.y < 2);
});

console.log("zoomCameraTest: " + passed + " passed");

