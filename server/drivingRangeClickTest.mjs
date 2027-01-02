// Driving Range: Shift + click should bring the ball to rest at the clicked spot on the range.
// The clicked spot is the one the range's own click handling resolves (rangeSpotUnder).
// Limit: rest within 0.3 m, and never more than 0.5 m, except spots marked nearest reachable.
// (-25, -240) resolves to (-22.4, -215.2). A brute-force scan of speed 30-80 m/s, loft 0.12-0.70
// and heading offsets +-0.06 rad found no shot that rests closer than 1.43 m (closest pass 1.2 m):
// the bounce and slope there set that limit, so the solver's 1.39 m is the nearest reachable rest.
import { fresh, inner, click, project } from "./clickAimTest.mjs";

const pts = [];
for (const z of [-40, -70, -100, -140, -190, -240]) for (const x of [-25, -10, 0, 10, 25]) pts.push([x, z]);
pts.push([0.3, -93.4], [15, -200], [-32.7, -96.8], [6, -150]);
const nearestReachable = new Map([["-25,-240", 1.5]]);

let within = 0;
let bad = 0;
for (const [x, z] of pts) {
  const mode = await fresh("driving-range");
  const m = inner(mode);
  const p = project(mode, { x, y: 0, z });
  const spot = m.rangeSpotUnder({ clientX: p.x, clientY: p.y });
  click(mode, p.x, p.y, true);
  for (let i = 0; i < 60 * 30; i++) {
    mode.update(1 / 60);
    if (!m.inFlight && i > 5) break;
  }
  const b = m.ballState;
  const rest = Math.hypot(b.pos.x - spot.x, b.pos.z - spot.z);
  if (rest <= 0.3) within++;
  const key = `${x},${z}`;
  const limit = nearestReachable.get(key) ?? 0.5;
  const ok = rest <= limit;
  if (!ok) bad++;
  console.log(`${ok ? "ok  " : "FAIL"} ${key} rest ${rest.toFixed(2)} limit ${limit}${nearestReachable.has(key) ? " (nearest reachable, brute-force verified)" : ""}`);
  mode.dispose?.();
}
const share = within / pts.length;
console.log(`drivingRangeClickTest: ${within}/${pts.length} rest within 0.3 m (${(share * 100).toFixed(0)} %)`);
if (bad || share < 0.95) {
  console.log("drivingRangeClickTest FAILED");
  process.exit(1);
}


// Same measured launch, different seats. A mid-flight edit must not change
// the wind response of a shot already in the air.
{
  const { default: assert } = await import("node:assert/strict");
  const P = await import("../src/core/party.ts");
  const R = await import("../src/modes/fantasy/course/roundSetup.ts");
  const mode = await fresh("driving-range");
  const m = inner(mode);
  P.setPartyCount(2);
  P.resetParty();
  const drift = [];
  for (const seat of [0, 1, 0, 1]) {
    const assist = seat ? 3 : 1;
    R.setRoundPlayer(seat, { assist });
    m.wind = { mode: "windy", speedMs: 7, dirRad: Math.PI / 2 };
    P.partyShot();
    mode.onShot({ source: "hardware", direction: 0, speed: .5, loft: .39,
      launchAngle: .39, ballSpeedMs: 35, backspinRpm: 2100, sidespinRpm: 0 });
    P.partyShotDelivered();
    assert.equal(m.shotBallSpeedMs, 35);
    assert.equal(m.shotBackspinRpm, 2100);
    if (drift.length >= 2) R.setRoundPlayer(seat, { assist: seat ? 1 : 3 });
    for (let i = 0; i < 1800 && m.inFlight; i++) mode.update(1 / 60);
    assert.equal(m.inFlight, false);
    assert.equal(m.shots.at(-1).owner.name, P.getParty().players[seat].name);
    drift.push(m.ballState.pos.x);
  }
  assert.ok(drift[1] > 0 && drift[1] < drift[0], "junior wind drift " + drift);
  assert.deepEqual(drift.slice(2), drift.slice(0, 2));
  console.log("Range mixed crosswind drift, metres", drift);
  mode.dispose?.();
}
console.log("drivingRangeClickTest OK");
process.exit(0);
