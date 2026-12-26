import assert from "node:assert/strict";
import {
  parseProteeLinkBall,
  parseProteeLinkClub,
  proteeLinkShotFromBall,
  proteeLinkStatusConnected,
  proteeLinkStatusReady,
} from "./proteeLinkParse.ts";
import { compileProteeLinkBridge } from "./proteeLink.ts";

const ball = parseProteeLinkBall({
  type: "ball",
  shotNumber: 7,
  ballSpeedMs: 42.5,
  launchDirectionDeg: -3.2,
  launchAngleDeg: 14.1,
  totalSpinRpm: 4100,
  spinAxisDeg: -6,
  backSpinRpm: 4000,
  sideSpinRpm: -350,
});
assert.ok(ball, "ball frame parses");
assert.equal(ball.ballSpeedMs, 42.5);
assert.equal(parseProteeLinkBall({ ballSpeedMs: 0, launchAngleDeg: 10, launchDirectionDeg: 0 }), null);

const club = parseProteeLinkClub({
  shotNumber: 7,
  clubSpeedMs: 31.2,
  faceAngleDeg: 1.5,
  swingPathDeg: -2.4,
  attackAngleDeg: -3.1,
});
assert.ok(club, "club frame parses");

const shot = proteeLinkShotFromBall(ball, club);
assert.equal(shot.deviceId, "ProTee VX");
assert.ok(Math.abs(shot.ballSpeedMph - 42.5 * 2.2369362920544) < 1e-9);
assert.equal(shot.hlaDeg, -3.2);
assert.equal(shot.vlaDeg, 14.1);
assert.ok(shot.clubSpeedMph && shot.clubSpeedMph > 69 && shot.clubSpeedMph < 70);
assert.equal(shot.faceAngleDeg, 1.5);

assert.equal(proteeLinkStatusReady({ ready: true }), true);
assert.equal(proteeLinkStatusReady({ raw: '{"launchMonitorIsReadyForShot":true}' }), true);
assert.equal(proteeLinkStatusReady({ raw: "READY FOR SHOT" }), true);
assert.equal(proteeLinkStatusReady({ raw: "FINDING BALL" }), false);
assert.equal(proteeLinkStatusConnected({ connected: true }), true);
assert.equal(proteeLinkStatusConnected({ raw: "Disconnected" }), false);
assert.equal(proteeLinkStatusConnected({ raw: "WAITING FOR CONNECTION" }), false);
assert.equal(proteeLinkStatusConnected({ raw: "CONNECTED" }), true);

const compiled = compileProteeLinkBridge();
if (process.platform === "win32") {
  assert.equal(compiled.ok, true, `bridge compiles: ${compiled.reason}`);
} else {
  assert.equal(compiled.ok, false);
  assert.equal(compiled.reason, "windows_only");
}

console.log("proteeLinkTest PASS (ball/club mapping, ready/connected flags, bridge compile)");
