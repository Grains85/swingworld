import assert from "node:assert/strict";
const A = await import("../src/modes/fantasy/golfAnalytics.ts");

const base = { index: 1, club: "7i", carryM: 150, totalM: 156, offlineM: 0, ballSpeedMs: 53, launchDeg: 18, launchDirDeg: 0, peakHeightM: 28, backspinRpm: 6200, sidespinRpm: 0, descentDeg: 46, hangTimeS: 6.1 };
assert.equal(A.classifyShotShape(base).en, "Straight");
assert.equal(A.classifyShotShape({ ...base, launchDirDeg: 3, offlineM: 150 * Math.tan(3 * Math.PI / 180) }).en, "Push");
assert.equal(A.classifyShotShape({ ...base, launchDirDeg: -3, offlineM: -8 }).en, "Pull");
assert.equal(A.classifyShotShape({ ...base, launchDirDeg: 0, offlineM: 8 }).en, "Fade");
assert.equal(A.classifyShotShape({ ...base, launchDirDeg: 0, offlineM: -8 }).en, "Draw");
assert.equal(A.classifyShotShape({ ...base, launchDirDeg: 0, offlineM: 30 }).en, "Slice");
assert.equal(A.classifyShotShape({ ...base, launchDirDeg: 3, offlineM: -6 }).en, "Push-Draw");
assert.equal(A.classifyShotShape({ ...base, carryM: 5 }).en, "Chip");

assert(Math.abs(A.spinAxisDeg(6000, 0)) < 1e-9);
assert(A.spinAxisDeg(6000, 1000) > 9 && A.spinAxisDeg(6000, 1000) < 10);
assert.equal(Math.round(A.totalSpinRpm(3000, 4000)), 5000);

const est = A.clubSpeedMph(base);
assert.equal(est.estimated, true);
assert(est.mph > 80 && est.mph < 95, "estimated 7i club speed plausible: " + est.mph);
const meas = A.smashFactor({ ...base, club: "Driver", ballSpeedMs: 70, clubSpeedMph: 105 });
assert.equal(meas.estimated, false);
assert(Math.abs(meas.value - 1.491) < 0.01);
assert.equal(A.faceToPathDeg(base), null);
assert.equal(A.faceToPathDeg({ clubPathDeg: 2, faceAngleDeg: -1 }), -3);

assert.equal(A.combineScore(0, 100), 100);
assert.equal(A.combineScore(11, 100), 50);
assert.equal(A.combineScore(40, 100), 0);
assert(A.combineScore(5, 50) < A.combineScore(5, 150), "same miss is worth more from further away");
assert.equal(A.longDriveScore(250, 30), 0);
assert(A.longDriveScore(250, 5) > A.longDriveScore(200, 5));

const shots = [base, { ...base, index: 2, carryM: 146, offlineM: 4 }, { ...base, index: 3, club: "Driver", carryM: 230, totalM: 250, offlineM: -12 }];
const sum = A.summariseClubs(shots, ["Driver", "7i"]);
assert.deepEqual(sum.map((s) => s.club), ["Driver", "7i"]);
assert.equal(sum[1].count, 2);
assert.equal(sum[1].avgCarryM, 148);
assert.equal(sum[1].minCarryM, 146);
assert.equal(sum[1].sdCarryM, 2);
const csv = A.shotsToCsv(shots, "yd").split("\n");
assert.equal(csv.length, 4);
assert(csv[0].startsWith("shot,club,carry_yd"));
assert(csv[1].split(",")[2] === (150 * A.M_TO_YD).toFixed(1));
assert.equal(csv[1].split(",").length, csv[0].split(",").length);

const rs = new A.RoundStats();
rs.record({ player: 0, hole: 0, par: 4, stroke: 1, startSurface: "tee", endSurface: "fairway", totalM: 221, distToPinAfterM: 120 });
rs.record({ player: 0, hole: 0, par: 4, stroke: 2, startSurface: "fairway", endSurface: "green", totalM: 118, distToPinAfterM: 4.5 });
rs.record({ player: 0, hole: 0, par: 4, stroke: 3, startSurface: "green", endSurface: "green", totalM: 4, distToPinAfterM: 0.4 });
rs.addPutt(0);
rs.record({ player: 0, hole: 1, par: 3, stroke: 1, startSurface: "tee", endSurface: "bunker", totalM: 140, distToPinAfterM: 12 });
rs.record({ player: 0, hole: 1, par: 3, stroke: 2, startSurface: "bunker", endSurface: "green", totalM: 11, distToPinAfterM: 2 });
rs.record({ player: 0, hole: 2, par: 5, stroke: 1, startSurface: "tee", endSurface: "rough", totalM: 240, distToPinAfterM: 260 });
const st = rs.summary(0);
assert.deepEqual([st.fairwaysHit, st.fairwaysPossible], [1, 2]);
assert.equal(st.greensInRegulation, 1);
assert.equal(st.holesPlayed, 3);
assert.equal(st.putts, 2);
assert.equal(st.longestDriveM, 240);
assert.equal(st.avgApproachProximityM, 3.25);
assert.equal(rs.summary(1).holesPlayed, 0);
// Mulligan: taking back the last shot restores the stats exactly
rs.record({ player: 0, hole: 3, par: 4, stroke: 1, startSurface: "tee", endSurface: "fairway", totalM: 262, distToPinAfterM: 110 });
assert.equal(rs.summary(0).longestDriveM, 262);
assert.equal(rs.summary(0).holesPlayed, 4);
rs.undoLast();
assert.deepEqual(rs.summary(0), st);
rs.undoLast();
assert.deepEqual(rs.summary(0), st);
rs.reset();
assert.equal(rs.summary(0).holesPlayed, 0);
console.log("golfAnalyticsTest OK: shot shapes, spin axis, smash, gapping, Combine score, CSV export, round stats & mulligan undo");
