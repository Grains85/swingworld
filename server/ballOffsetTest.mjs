import assert from "node:assert/strict";
import { registerHooks } from "node:module";

registerHooks({
  resolve(id, context, next) {
    return next(id.startsWith(".") && !/\.\w+$/.test(id) ? id + ".ts" : id, context);
  },
});
import * as THREE from "three";

// Mock localStorage before importing ballOffset
const store = new Map();
globalThis.localStorage = {
  getItem: (k) => (store.has(k) ? store.get(k) : null),
  setItem: (k, v) => void store.set(k, String(v)),
  removeItem: (k) => void store.delete(k),
};

const {
  BALL_OFFSET_MAX_CM,
  BALL_OFFSET_MIN_CM,
  BALL_OFFSET_STORAGE_KEY,
  DEFAULT_SCREEN_WIDTH_M,
  SCREEN_WIDTH_STORAGE_KEY,
  applyBallOffsetToCamera,
  ballOffsetCmOnDefaultScreen,
  ballOffsetMeters,
  ballOffsetNdcX,
  cameraViewOffsetX,
  clampBallOffsetCm,
  getBallOffsetCm,
  getScreenWidthM,
  onBallOffsetChange,
  setBallOffsetCm,
  setScreenWidthM,
} = await import("../src/core/ballOffset.ts");

const { simulatePhysicalScreenImpact } = await import("../src/modes/dart/dartScoring.ts");

// 1. Clamping & bounds
assert.equal(clampBallOffsetCm(0), 0);
assert.equal(clampBallOffsetCm(-0), 0);
assert.equal(clampBallOffsetCm(20.4), 20);
assert.equal(clampBallOffsetCm(20.6), 21);
assert.equal(clampBallOffsetCm(999), BALL_OFFSET_MAX_CM);
assert.equal(clampBallOffsetCm(-999), BALL_OFFSET_MIN_CM);
assert.equal(clampBallOffsetCm(Number.NaN), 0);
assert.equal(clampBallOffsetCm(Number.POSITIVE_INFINITY), 0);

// 2. Persistence & listeners
const events = [];
const unsub = onBallOffsetChange((cm) => events.push(cm));
assert.equal(getBallOffsetCm(), 0);
assert.equal(setBallOffsetCm(20), 20);
assert.equal(getBallOffsetCm(), 20);
assert.equal(store.get(BALL_OFFSET_STORAGE_KEY), "20");
assert.deepEqual(events, [20]);

// Setting the same value does not double-fire
assert.equal(setBallOffsetCm(20), 20);
assert.deepEqual(events, [20]);

// Resetting to 0 removes the key
assert.equal(setBallOffsetCm(0), 0);
assert.equal(store.has(BALL_OFFSET_STORAGE_KEY), false);
assert.deepEqual(events, [20, 0]);
unsub();

// 3. Meters & NDC math on a 4.0 m screen
assert.equal(DEFAULT_SCREEN_WIDTH_M, 4.0);
assert.equal(ballOffsetMeters(20), 0.2);
assert.equal(ballOffsetMeters(-20), -0.2);
assert.ok(Math.abs(ballOffsetNdcX(20, 4.0) - 0.1) < 1e-9);
assert.ok(Math.abs(ballOffsetNdcX(-20, 4.0) - (-0.1)) < 1e-9);
assert.ok(Math.abs(cameraViewOffsetX(1000, 20, 4.0) - (-50)) < 1e-9);
assert.ok(Math.abs(cameraViewOffsetX(1000, -20, 4.0) - 50) < 1e-9);

// 4. Three.js PerspectiveCamera projection check:
//    With +20 cm offset on a 4.0 m screen, world (0, 0, -10) must project to ndcX = +0.10 (+20 cm right of center)!
const cam = new THREE.PerspectiveCamera(45, 16 / 9, 0.1, 100);
cam.position.set(0, 0, 10);
cam.lookAt(0, 0, 0);
cam.updateMatrixWorld();

for (const cm of [-45, -20, 0, 20, 45]) {
  applyBallOffsetToCamera(cam, cm, 4.0);
  const p = new THREE.Vector3(0, 0, 0).project(cam);
  const expectedNdcX = ballOffsetNdcX(cm, 4.0);
  assert.ok(
    Math.abs(p.x - expectedNdcX) < 1e-5,
    "PerspectiveCamera center NDC mismatch for " + cm + " cm: got " + p.x + ", expected " + expectedNdcX,
  );
}

// Aspect ratio (projectionMatrix[0] / projectionMatrix[5]) must remain identical to un-offset camera!
applyBallOffsetToCamera(cam, 0, 4.0);
const baseScaleX = cam.projectionMatrix.elements[0];
const baseScaleY = cam.projectionMatrix.elements[5];
applyBallOffsetToCamera(cam, 20, 4.0);
assert.ok(
  Math.abs(cam.projectionMatrix.elements[0] - baseScaleX) < 1e-4,
  "PerspectiveCamera horizontal scale changed (aspect distortion): " + cam.projectionMatrix.elements[0] + " vs " + baseScaleX,
);
assert.ok(
  Math.abs(cam.projectionMatrix.elements[5] - baseScaleY) < 1e-4,
  "PerspectiveCamera vertical scale changed: " + cam.projectionMatrix.elements[5] + " vs " + baseScaleY,
);

// Clearing back to 0 disables view offset
applyBallOffsetToCamera(cam, 0, 4.0);
assert.equal(Boolean(cam.view?.enabled), false);

// 5. Three.js OrthographicCamera projection check (flat games like DuckPond / GardenBoard)
const ortho = new THREE.OrthographicCamera(-8, 8, 4.5, -4.5, 0.1, 80);
ortho.position.set(0, 0, 10);
ortho.lookAt(0, 0, 0);
ortho.updateMatrixWorld();
applyBallOffsetToCamera(ortho, 20, 4.0);
const pOrtho = new THREE.Vector3(0, 0, 0).project(ortho);
assert.ok(
  Math.abs(pOrtho.x - 0.1) < 1e-5,
  "OrthographicCamera center NDC mismatch for +20 cm: got " + pOrtho.x,
);

// 6. End-to-end Dart alignment check:
//    When ProTee VX is at +20 cm right and player hits straight (0 deg HLA) toward bullseye,
//    real ball hits physical screen at +20 cm (ndcX = +0.10), and raycasting through the
//    offset camera hits dead bullseye (localX ≈ 0)!
const dartCam = new THREE.PerspectiveCamera(44, 16 / 9, 0.1, 100);
dartCam.position.set(0, 1.5, 10.6);
dartCam.lookAt(0, 1.5, 0);
dartCam.updateMatrixWorld();
const hitPlane = new THREE.Plane(new THREE.Vector3(0, 0, 1), 0);
const raycaster = new THREE.Raycaster();
const centerLaunchRad = Math.atan2(1.5, 3.4);

for (const cm of [-30, -20, 0, 20, 35]) {
  applyBallOffsetToCamera(dartCam, cm, 4.0);
  const impact = simulatePhysicalScreenImpact(35, centerLaunchRad, 0, 0, 0, 3.4, 4.0, 3.0, cm / 100);
  raycaster.setFromCamera(new THREE.Vector2(impact.ndcX, impact.ndcY), dartCam);
  const hitPt = new THREE.Vector3();
  assert.ok(raycaster.ray.intersectPlane(hitPlane, hitPt), "Ray must hit dartboard plane");
  assert.ok(
    Math.abs(hitPt.x) < 0.02,
    "Straight shot with " + cm + " cm offset must hit bullseye X≈0, got " + hitPt.x,
  );
}


// 7. End-to-end NDC-raycast shooter alignment (DesertMarksmanMode & HyperRailMode):
//    When camera has lateral offset (+cm right), a straight launch-monitor shot
//    maps to ndcX = ballOffsetNdcX(cm) and unprojects straight down world x = 0.
const shooterCam = new THREE.PerspectiveCamera(42, 16 / 9, 0.1, 200);
shooterCam.position.set(0, 1.65, 18);
shooterCam.lookAt(0, 1.65, 0);
shooterCam.updateMatrixWorld();
for (const cm of [-35, -20, 0, 20, 35]) {
  applyBallOffsetToCamera(shooterCam, cm, 4.0);
  const straightNdcX = ballOffsetNdcX(cm, 4.0);
  raycaster.setFromCamera(new THREE.Vector2(straightNdcX, 0), shooterCam);
  const targetPt = new THREE.Vector3();
  assert.ok(raycaster.ray.intersectPlane(hitPlane, targetPt), "Shooter ray must hit target plane");
  assert.ok(
    Math.abs(targetPt.x) < 1e-4,
    "Shooter straight shot with " + cm + " cm offset must hit world X=0, got " + targetPt.x,
  );
  // Unreal HQ OffCenterProjectionOffset.X = -cm / 200 => ndcX = -OffCenterProjectionOffset.X = +cm / 200
  const ueOffCenterX = -cm / 200;
  assert.ok(
    Math.abs(-ueOffCenterX - straightNdcX) < 1e-9,
    "Unreal OffCenterProjectionOffset sign/scale must match Three.js ballOffsetNdcX",
  );
}

// 8. Everybody's screen has its own width: the same 20 cm are a larger share of a narrower picture
{
  const heard = [];
  const off = onBallOffsetChange((cm) => heard.push(cm));
  assert.equal(getScreenWidthM(), DEFAULT_SCREEN_WIDTH_M);
  setBallOffsetCm(20);
  assert.ok(Math.abs(ballOffsetNdcX() - 0.1) < 1e-9);
  assert.equal(setScreenWidthM(3.2), 3.2);
  assert.equal(store.get(SCREEN_WIDTH_STORAGE_KEY), "3.2");
  assert.deepEqual(heard, [20, 20], "the picture moves when the width changes");
  assert.ok(Math.abs(ballOffsetNdcX() - 0.125) < 1e-9);
  assert.ok(Math.abs(ballOffsetCmOnDefaultScreen() / 200 - ballOffsetNdcX()) < 1e-9, "Unreal and the dartboard get the same share");
  const cam = new THREE.PerspectiveCamera(42, 16 / 9, 0.1, 200);
  cam.position.set(0, 0, 10);
  cam.updateMatrixWorld();
  applyBallOffsetToCamera(cam);
  assert.ok(Math.abs(new THREE.Vector3(0, 0, 0).project(cam).x - 0.125) < 1e-4);
  assert.equal(setScreenWidthM(99), 8);
  assert.equal(setScreenWidthM(Number.NaN), DEFAULT_SCREEN_WIDTH_M);
  assert.equal(store.has(SCREEN_WIDTH_STORAGE_KEY), false);
  setBallOffsetCm(0);
  off();
}

console.log("Alla boll-offset-tester (clamp, localStorage, NDC, Perspective/Ortho-kamera, Dart-kalibrering) OK!");
