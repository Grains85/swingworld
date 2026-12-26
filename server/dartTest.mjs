import assert from "node:assert/strict";
import { registerHooks } from "node:module";

registerHooks({
  resolve(id, context, next) {
    return next(id.startsWith(".") && !/\.\w+$/.test(id) ? id + ".ts" : id, context);
  },
});

const {
  SECTOR_ORDER,
  DART_RINGS,
  scoreDartHit,
  intersectTrajectoryPlane,
  getCheckoutSuggestion,
  createDartMatch,
  applyDartHit,
  getThreeDartAverage,
  getMeanDispersionRatio,
  simulatePhysicalScreenImpact,
  SIM_SCREEN_DISTANCE_M,
  SIM_SCREEN_WIDTH_M,
  SIM_SCREEN_HEIGHT_M,
} = await import("../src/modes/dart/dartScoring.ts");

const R = 1.7;

// 1. Bullseye & Outer Bull
const bull = scoreDartHit(0, 0, R);
assert.equal(bull.ring, "inner-bull");
assert.equal(bull.points, 50);
assert.equal(bull.label, "BULL");

const outerBull = scoreDartHit(0, R * ((DART_RINGS.innerBull + DART_RINGS.outerBull) * 0.5), R);
assert.equal(outerBull.ring, "outer-bull");
assert.equal(outerBull.points, 25);
assert.equal(outerBull.label, "25");

// 2. Every single one of the 20 clockwise sectors across single, triple, double
const sectorStep = (Math.PI * 2) / 20;
const rInnerSingle = R * ((DART_RINGS.outerBull + DART_RINGS.tripleInner) * 0.5);
const rTriple = R * ((DART_RINGS.tripleInner + DART_RINGS.tripleOuter) * 0.5);
const rOuterSingle = R * ((DART_RINGS.tripleOuter + DART_RINGS.doubleInner) * 0.5);
const rDouble = R * ((DART_RINGS.doubleInner + DART_RINGS.doubleOuter) * 0.5);

for (let i = 0; i < 20; i++) {
  const seg = SECTOR_ORDER[i];
  const angle = i * sectorStep;
  const sinA = Math.sin(angle);
  const cosA = Math.cos(angle);

  const sIn = scoreDartHit(sinA * rInnerSingle, cosA * rInnerSingle, R);
  assert.equal(sIn.segment, seg);
  assert.equal(sIn.ring, "single");
  assert.equal(sIn.points, seg);
  assert.equal(sIn.label, "S" + seg);

  const tr = scoreDartHit(sinA * rTriple, cosA * rTriple, R);
  assert.equal(tr.segment, seg);
  assert.equal(tr.ring, "triple");
  assert.equal(tr.points, seg * 3);
  assert.equal(tr.label, "T" + seg);

  const sOut = scoreDartHit(sinA * rOuterSingle, cosA * rOuterSingle, R);
  assert.equal(sOut.segment, seg);
  assert.equal(sOut.ring, "single");
  assert.equal(sOut.points, seg);

  const db = scoreDartHit(sinA * rDouble, cosA * rDouble, R);
  assert.equal(db.segment, seg);
  assert.equal(db.ring, "double");
  assert.equal(db.points, seg * 2);
  assert.equal(db.label, "D" + seg);
}

// 3. Miss outside double outer
const miss = scoreDartHit(R * 1.05, 0, R);
assert.equal(miss.ring, "miss");
assert.equal(miss.points, 0);
assert.equal(miss.label, "MISS");

// 4. Exact trajectory plane intersection (no tunneling)
const ix = intersectTrajectoryPlane({ x: 0, y: 2, z: 2 }, { x: 1, y: 4, z: -2 }, 0);
assert(ix !== null);
assert(Math.abs(ix.t - 0.5) < 1e-9);
assert(Math.abs(ix.x - 0.5) < 1e-9);
assert(Math.abs(ix.y - 3.0) < 1e-9);
assert.equal(intersectTrajectoryPlane({ x: 0, y: 2, z: 5 }, { x: 0, y: 2, z: 1 }, 0), null);

// 5. Checkout suggestions (PDC Double-Out & Straight-Out)
assert.deepEqual(getCheckoutSuggestion(170, 3, true), ["T20", "T20", "BULL"]);
assert.deepEqual(getCheckoutSuggestion(167, 3, true), ["T20", "T19", "BULL"]);
assert.deepEqual(getCheckoutSuggestion(40, 1, true), ["D20"]);
assert.deepEqual(getCheckoutSuggestion(50, 1, true), ["BULL"]);
assert.equal(getCheckoutSuggestion(169, 3, true), null);
assert.equal(getCheckoutSuggestion(168, 3, true), null);
assert.equal(getCheckoutSuggestion(159, 3, true), null);
assert.equal(getCheckoutSuggestion(1, 3, true), null);
assert.deepEqual(getCheckoutSuggestion(60, 1, false), ["T20"]);

// 6. 501 Match State: 180 visit, auto-reset on 4th dart, bust handling, and double-out checkout
const m = createDartMatch("501", true);
const t20 = scoreDartHit(0, rTriple, R);
const d20 = scoreDartHit(0, rDouble, R);
const s20 = scoreDartHit(0, rOuterSingle, R);

const r1 = applyDartHit(m, t20);
assert.equal(m.remaining, 441);
assert.equal(r1.visitEnded, false);
applyDartHit(m, t20);
const r3 = applyDartHit(m, t20);
assert.equal(m.remaining, 321);
assert.equal(r3.visitEnded, true);
assert.equal(r3.is180, true);
assert.equal(m.bestVisit, 180);
assert.equal(getThreeDartAverage(m), 180);

// 4th dart rolls into Visit 2 automatically
applyDartHit(m, s20);
assert.equal(m.visitNumber, 2);
assert.equal(m.visitDarts.length, 1);
assert.equal(m.remaining, 301);

// Bust: dropping below 0 or hitting 0 without double in double-out reverts to visitStartRemaining
const mBust = createDartMatch("301", true);
mBust.remaining = 40;
mBust.visitStartRemaining = 40;
const bustRes = applyDartHit(mBust, t20); // 40 - 60 = -20 -> BUST
assert.equal(bustRes.busted, true);
assert.equal(mBust.remaining, 40);

// Bust on single 20 when remaining = 20 in double-out
const mBustSingle = createDartMatch("301", true);
mBustSingle.remaining = 20;
mBustSingle.visitStartRemaining = 20;
const bustSingle = applyDartHit(mBustSingle, s20);
assert.equal(bustSingle.busted, true);
assert.equal(mBustSingle.remaining, 20);

// Valid Double-Out checkout on D20 from 40
const mCo = createDartMatch("301", true);
mCo.remaining = 40;
mCo.visitStartRemaining = 40;
const coRes = applyDartHit(mCo, d20);
assert.equal(coRes.checkedOut, true);
assert.equal(mCo.remaining, 0);

// Free practice tracks dispersion & totals
const mFree = createDartMatch("free", false);
applyDartHit(mFree, bull);
applyDartHit(mFree, t20);
assert.equal(mFree.totalPoints, 110);
assert.equal(mFree.bullCount, 1);
assert.equal(mFree.tripleCount, 1);
assert(getMeanDispersionRatio(mFree) > 0 && getMeanDispersionRatio(mFree) < 0.5);

console.log("Alla Dart-tester (20 sektorer, ringar, plan-korsning, 501/301, bust, checkout, fri träning) OK!");


// 8. Physical simulator screen calibration (3.4 m distance, 4.0 m × 3.0 m screen)
assert.equal(SIM_SCREEN_DISTANCE_M, 3.4);
assert.equal(SIM_SCREEN_WIDTH_M, 4.0);
assert.equal(SIM_SCREEN_HEIGHT_M, 3.0);

// Center of 3.0 m tall screen (y = 1.50 m) at 3.4 m distance: ~24 deg launch, straight (0 deg)
const centerLaunchRad = Math.atan2(1.50, 3.4);
const centerHit = simulatePhysicalScreenImpact(35, centerLaunchRad, 0, 0, 0);
assert.equal(centerHit.reachedScreen, true);
assert(Math.abs(centerHit.screenX) < 0.02, "Straight shot must hit center X: " + centerHit.screenX);
assert(Math.abs(centerHit.screenY - 1.50) < 0.12, "Center pitch must hit near 1.50m: " + centerHit.screenY);
assert(Math.abs(centerHit.ndcX) < 0.02);
assert(Math.abs(centerHit.ndcY) < 0.08);

// Aiming 10 degrees right at 3.4 m should hit ~0.60 m right of center (ndcX ≈ +0.30)
const rightRad = (10 * Math.PI) / 180;
const rightHit = simulatePhysicalScreenImpact(35, centerLaunchRad, rightRad, 0, 0);
assert(Math.abs(rightHit.screenX - 3.4 * Math.tan(rightRad)) < 0.05, "Right shot X mismatch: " + rightHit.screenX);
assert(rightHit.ndcX > 0.27 && rightHit.ndcX < 0.33, "Right NDC X mismatch: " + rightHit.ndcX);

// Higher wedge launch (~32 deg) should hit upper half (around T20, y ≈ 2.1 m)
const highHit = simulatePhysicalScreenImpact(35, (32 * Math.PI) / 180, 0, 0, 0);
assert(highHit.screenY > 1.95 && highHit.screenY < 2.25, "High wedge Y mismatch: " + highHit.screenY);
assert(highHit.ndcY > 0.30 && highHit.ndcY < 0.50);


// Lateral ball offset (+20 cm right of center on 4.0 m screen) shifts straight impact to +0.20 m (ndcX ≈ +0.10)
const offsetHit = simulatePhysicalScreenImpact(35, centerLaunchRad, 0, 0, 0, 3.4, 4.0, 3.0, 0.20);
assert(Math.abs(offsetHit.screenX - 0.20) < 0.02, "Offset straight shot X mismatch: " + offsetHit.screenX);
assert(Math.abs(offsetHit.ndcX - 0.10) < 0.02, "Offset straight shot NDC X mismatch: " + offsetHit.ndcX);

console.log("Fysisk duk-kalibrering (3.4m -> 4x3m) OK!");
