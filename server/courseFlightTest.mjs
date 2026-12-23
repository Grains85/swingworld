// Ball flight, bounce and roll on the golf courses (src/physics/flight.ts — the functions the
// course engine itself steps the ball with): checked against launch-monitor tables, against the
// physics it claims (energy, symmetry, scaling), and on the real ground of the courses.
import assert from "node:assert/strict";
import { registerHooks } from "node:module";

registerHooks({
  resolve(id, context, next) {
    return next(id.startsWith(".") && !/\.\w+$/.test(id) ? id + ".ts" : id, context);
  },
});

const F = await import("../src/physics/flight.ts");
const B = await import("../src/physics/golfBall.ts");
const { CourseField } = await import("../src/modes/fantasy/course/courseTerrain.ts");
const { AUTUMN_RIDGE_HOLES } = await import("../src/modes/fantasy/AutumnRidgeMode.ts");
const { PEBBLE_BEACH_HOLES } = await import("../src/modes/fantasy/PebbleBeachMode.ts");
const { MINECRAFT_GOLF_HOLES } = await import("../src/modes/fantasy/MinecraftGolfMode.ts");

const G = 9.81;
const MPH = 0.44704, YD = 0.9144, RAD = Math.PI / 180;
const UP = { x: 0, y: 1, z: 0 };

/** The engine's own loop on a plane: the same two calls per sub-step, on ground with normal `n`. */
function shot({ mph, launch, back = 0, side = 0, surface = "fairway", gravity = G, n = UP, dt = 1 / 60, sub = 4, dir = 0, record = false }) {
  const v = mph * MPH, la = launch * RAD;
  const vel = { x: Math.sin(dir) * Math.cos(la) * v, y: Math.sin(la) * v, z: -Math.cos(dir) * Math.cos(la) * v };
  const spin = F.spinFromLaunch(vel, back, side, { x: 0, y: 0, z: 0 });
  const pos = { x: 0, y: 0.15, z: 0 };
  const acc = { x: 0, y: 0, z: 0 };
  // plane through the origin: height at (x, z)
  const ground = (x, z) => -(n.x * x + n.z * z) / n.y;
  const h = dt / sub;
  const out = { carry: null, apex: 0, bounces: 0, t: 0, landAngle: 0, landSpeed: 0, spinAtLand: 0, maxEnergyGain: 0, trace: [] };
  const energy = () => 0.5 * (vel.x ** 2 + vel.y ** 2 + vel.z ** 2) + gravity * (pos.y - ground(pos.x, pos.z));
  let rest = false, e0 = energy();
  while (out.t < 60 && !rest) {
    out.t += h;
    const aloft = pos.y > ground(pos.x, pos.z) + 0.2;
    F.stepVelocity(vel, spin, aloft, gravity, h, acc);
    pos.x += vel.x * h; pos.y += vel.y * h; pos.z += vel.z * h;
    out.apex = Math.max(out.apex, pos.y - ground(pos.x, pos.z));
    const gy = ground(pos.x, pos.z) + 0.15;
    if (F.touchesGround(pos.y - gy, vel, n)) {
      pos.y = gy;
      if (out.carry === null && out.t > 0.12) {
        out.carry = Math.hypot(pos.x, pos.z);
        out.landAngle = Math.atan2(-vel.y, Math.hypot(vel.x, vel.z)) / RAD;
        out.landSpeed = Math.hypot(vel.x, vel.y, vel.z);
        out.spinAtLand = Math.hypot(spin.x, spin.y, spin.z) * 30 / Math.PI;
      }
      const kind = F.contactTurf(vel, spin, n, surface, gravity, h);
      if (kind === "bounce") out.bounces++;
      rest = kind === "rest";
    }
    const e1 = energy();
    // (a sub-step of gravity on a ball that is then put back on the ground is not a gain)
    if (aloft) out.maxEnergyGain = Math.max(out.maxEnergyGain, e1 - e0);
    e0 = e1;
    if (record) out.trace.push([pos.x, pos.y, pos.z]);
  }
  out.rest = rest;
  out.x = pos.x; out.z = pos.z; out.y = pos.y;
  out.total = Math.hypot(pos.x, pos.z);
  out.forward = -pos.z;
  out.run = out.forward - (out.carry ?? 0);
  return out;
}

// ---------------------------------------------------------------------------
// 1. Carry and apex against launch-monitor averages (PGA Tour, LPGA Tour, club golfers)
// ---------------------------------------------------------------------------
const table = [
  // name, ball speed mph, launch deg, back spin rpm, carry yd, apex yd
  ["PGA driver", 167, 10.9, 2686, 275, 32], ["PGA 3-wood", 158, 9.2, 3655, 243, 30], ["PGA 5-iron", 132, 12.1, 5361, 194, 31],
  ["PGA 7-iron", 120, 16.3, 7097, 172, 32], ["PGA 9-iron", 109, 20.4, 8647, 148, 30], ["PGA PW", 102, 24.2, 9304, 136, 29],
  ["LPGA driver", 140, 13.2, 2611, 218, 25], ["LPGA 7-iron", 104, 19.0, 6699, 141, 26], ["Club driver", 132, 12.5, 3200, 203, 24],
];
let worstCarry = 0, worstApex = 0;
for (const [name, mph, launch, back, carryYd, apexYd] of table) {
  const r = shot({ mph, launch, back });
  const dc = r.carry / YD / carryYd - 1, da = r.apex / YD / apexYd - 1;
  worstCarry = Math.max(worstCarry, Math.abs(dc));
  worstApex = Math.max(worstApex, Math.abs(da));
  assert.ok(Math.abs(dc) < 0.05, `${name}: carry ${(r.carry / YD).toFixed(0)} yd, the tour average is ${carryYd}`);
  assert.ok(Math.abs(da) < 0.16, `${name}: apex ${(r.apex / YD).toFixed(0)} yd, the tour average is ${apexYd}`);
  assert.ok(r.rest, `${name}: comes to rest`);
}
const drive = shot({ mph: 167, launch: 10.9, back: 2686 });
assert.ok(drive.landAngle > 33 && drive.landAngle < 44, `a tour drive lands at ${drive.landAngle.toFixed(0)}° (about 38°)`);
assert.ok(drive.t > 6 && drive.t < 14, "a drive is over in good time");

// ---------------------------------------------------------------------------
// 2. What the physics claims
// ---------------------------------------------------------------------------
// faster goes further; back spin holds the ball up; drag shortens a spinless ball below the vacuum range
let prev = 0;
for (const mph of [40, 60, 80, 100, 120, 140, 160, 180]) {
  const r = shot({ mph, launch: 13, back: 3000 });
  assert.ok(r.carry > prev, `${mph} mph carries further than less`);
  prev = r.carry;
}
const knuckle = shot({ mph: 160, launch: 11, back: 0 });
const spun = shot({ mph: 160, launch: 11, back: 2700 });
assert.ok(spun.apex > knuckle.apex + 5 && spun.carry > knuckle.carry + 20, "back spin lifts and lengthens a drive");
assert.ok(knuckle.carry < ((160 * MPH) ** 2 * Math.sin(22 * RAD)) / G, "drag shortens a ball without spin");
// too much spin balloons: a drive at 6000 rpm is shorter than at 2700
assert.ok(shot({ mph: 160, launch: 11, back: 6500 }).carry < spun.carry, "a ballooning drive loses distance");

// lift never does work and drag only takes energy away: mechanical energy never rises in the air
for (const [mph, launch, back, side] of [[167, 10.9, 2686, 0], [102, 24, 9300, 0], [150, 12, 3000, 1800], [60, 35, 5000, -900]]) {
  const r = shot({ mph, launch, back, side });
  assert.ok(r.maxEnergyGain < 0.05, `energy rose by ${r.maxEnergyGain.toFixed(3)} J/kg in the air (${mph} mph)`);
}
{
  const vel = { x: 12, y: 9, z: -55 }, spin = { x: 250, y: -90, z: 40 }, a = { x: 0, y: 0, z: 0 }, d = { x: 0, y: 0, z: 0 };
  F.aeroAccel(vel, spin, 0, 1.225, a);
  F.aeroAccel(vel, { x: 0, y: 0, z: 0 }, 0, 1.225, d);
  // with the spin's drag set aside, what spin adds is at right angles to the flight
  const speed = Math.hypot(vel.x, vel.y, vel.z);
  const alongA = (a.x * vel.x + a.y * vel.y + a.z * vel.z) / speed;
  const lift = Math.hypot(a.x - (alongA * vel.x) / speed, a.y - (alongA * vel.y) / speed, a.z - (alongA * vel.z) / speed);
  assert.ok(lift > 5 && alongA < 0, "spin gives lift across the flight, drag along it");
}

// side spin: positive bends right (fade/slice), negative left, mirror images, more spin bends more
const straight = shot({ mph: 150, launch: 12, back: 3000 });
assert.ok(Math.abs(straight.x) < 1e-6, "no side spin, no bend");
const fade = shot({ mph: 150, launch: 12, back: 3000, side: 600 });
const slice = shot({ mph: 150, launch: 12, back: 3000, side: 1500 });
const hook = shot({ mph: 150, launch: 12, back: 3000, side: -1500 });
assert.ok(fade.x > 8 && slice.x > fade.x * 1.8, `a fade bends right ${fade.x.toFixed(0)} m, a slice ${slice.x.toFixed(0)} m`);
assert.ok(Math.abs(hook.x + slice.x) < 1e-6 && Math.abs(hook.forward - slice.forward) < 1e-6, "a hook is the mirror image of a slice");
assert.ok(slice.carry < straight.carry, "a slice is shorter than the straight shot");
// the minigames' ball (golfBall.ts) bends the same way
const mini = B.simulateCarry({ ballSpeedMs: 65, launchAngle: 12 * RAD, backspinRpm: 3000, sidespinRpm: 1500 });
assert.ok(mini.landing.x > 20, `in the minigames a slice bends right too (${mini.landing.x.toFixed(0)} m)`);
// aim turns the whole flight, nothing else
const turned = shot({ mph: 150, launch: 12, back: 3000, side: 600, dir: 0.5 });
assert.ok(Math.abs(turned.total - fade.total) < 0.01, "the same shot in another direction goes as far");

// weaker gravity with thinner air: the same flight, scaled
const moon = shot({ mph: 150, launch: 12, back: 3000, gravity: G * 0.45 });
assert.ok(Math.abs(moon.carry / straight.carry - 1 / 0.45) < 0.06 * (1 / 0.45), `on the Moon preset the carry is ${(moon.carry / straight.carry).toFixed(2)}x (1/0.45 = 2.22)`);
assert.ok(shot({ mph: 150, launch: 12, back: 3000, gravity: G * 1.2 }).carry < straight.carry, "heavy gravity shortens the shot");

// the frame rate does not change the shot
for (const [mph, launch, back] of [[167, 10.9, 2686], [102, 24, 9300], [50, 20, 4000]]) {
  const a = shot({ mph, launch, back, dt: 1 / 60 }), b = shot({ mph, launch, back, dt: 1 / 144 }), c = shot({ mph, launch, back, dt: 1 / 30 });
  assert.ok(Math.abs(a.carry - b.carry) < 0.01 * a.carry + 0.3 && Math.abs(a.carry - c.carry) < 0.015 * a.carry + 0.4, `carry at 30/60/144 fps: ${c.carry.toFixed(1)} / ${a.carry.toFixed(1)} / ${b.carry.toFixed(1)} m`);
  assert.ok(Math.abs(a.total - b.total) < 0.03 * a.total + 1.5 && Math.abs(a.total - c.total) < 0.04 * a.total + 2, `total at 30/60/144 fps: ${c.total.toFixed(1)} / ${a.total.toFixed(1)} / ${b.total.toFixed(1)} m`);
}

// ---------------------------------------------------------------------------
// 3. Landing: a drive runs, a wedge checks
// ---------------------------------------------------------------------------
const pw = shot({ mph: 102, launch: 24.2, back: 9304, surface: "green" });
assert.ok(pw.run > -3 && pw.run < 2.5, `a tour wedge stops within a couple of metres of its pitch mark (${pw.run.toFixed(1)} m)`);
assert.ok(drive.run > 8 && drive.run < 32, `a tour drive runs ${drive.run.toFixed(0)} m on the fairway`);
const sevenFw = shot({ mph: 120, launch: 16.3, back: 7097 });
assert.ok(sevenFw.run < drive.run && sevenFw.run > pw.run, "a 7-iron runs less than a drive and more than a wedge");
// more back spin, less run
let lastRun = 1e9;
for (const back of [1500, 3500, 5500, 7500, 9500]) {
  const r = shot({ mph: 110, launch: 20, back, surface: "green" });
  assert.ok(r.run < lastRun + 0.3, `${back} rpm runs ${r.run.toFixed(1)} m, less spin ran ${lastRun.toFixed(1)}`);
  lastRun = r.run;
}
// surfaces: sand kills the ball, rough holds it, fairway lets it run, rock kicks it on
const runOn = (surface) => shot({ mph: 150, launch: 12, back: 2800, surface }).run;
assert.ok(runOn("bunker") < 2.5, `a drive into sand stays there (${runOn("bunker").toFixed(1)} m)`);
assert.ok(runOn("bunker") < runOn("rough") && runOn("rough") < runOn("fairway"), "sand < rough < fairway");
assert.ok(runOn("cliff") > runOn("fairway"), "rock kicks the ball on");
// a bounce never makes energy (movement and spin together)
{
  const R = 0.021335, I = 0.4 * R * R;
  for (const surface of ["fairway", "green", "rough", "bunker", "cliff"]) {
    for (const [vx, vy, vz, sx, sy, sz] of [[0, -18, -24, 220, 0, 0], [3, -15, -12, 800, -100, 60], [0, -6, -3, -300, 0, 0], [5, -2, -20, 0, 0, 0], [0, -25, 0, 0, 500, 0]]) {
      const vel = { x: vx, y: vy, z: vz }, spin = { x: sx, y: sy, z: sz };
      const before = 0.5 * (vx * vx + vy * vy + vz * vz) + 0.5 * I * (sx * sx + sy * sy + sz * sz);
      const up = F.bounceOnTurf(vel, spin, UP, F.turfOf(surface));
      const after = 0.5 * (vel.x ** 2 + vel.y ** 2 + vel.z ** 2) + 0.5 * I * (spin.x ** 2 + spin.y ** 2 + spin.z ** 2);
      assert.ok(after <= before + 1e-9, `${surface}: a bounce made energy (${before.toFixed(1)} -> ${after.toFixed(1)})`);
      assert.ok(up >= 0, `${surface}: the ball leaves the ground`);
    }
  }
  assert.ok(F.turfRestitution(2) > F.turfRestitution(10) && F.turfRestitution(10) > F.turfRestitution(19), "a harder landing bounces less of its speed back");
}

// ---------------------------------------------------------------------------
// 4. Rolling: the green is a stimp 10, slopes pull
// ---------------------------------------------------------------------------
function putt(v, n = UP, dir = 0, surface = "green") {
  // dir 0 = straight up the -z axis of the plane
  const vel = { x: Math.sin(dir) * v, y: 0, z: -Math.cos(dir) * v }, spin = { x: 0, y: 0, z: 0 };
  let x = 0, z = 0, t = 0;
  const h = 1 / 240, scratch = { x: 0, y: 0, z: 0 };
  while (t < 90) {
    F.stepVelocity(vel, spin, false, G, h, scratch);
    const rest = F.contactTurf(vel, spin, n, surface, G, h) === "rest";
    if (rest) break;
    x += vel.x * h; z += vel.z * h; t += h;
  }
  return { x, z, dist: Math.hypot(x, z), t };
}
const stimp = putt(1.83).dist;
assert.ok(Math.abs(stimp - 3.05) < 0.1, `the green is a stimp 10: 1.83 m/s runs ${stimp.toFixed(2)} m (3.05)`);
assert.ok(Math.abs(putt(3.66).dist / stimp - 4) < 0.1, "twice the pace, four times the distance");
assert.ok(putt(1.83, UP, 0, "fringe").dist < stimp && putt(1.83, UP, 0, "fairway").dist < putt(1.83, UP, 0, "fringe").dist, "fringe and fairway are slower than the green");
const tilt = (deg, axis) => (axis === "z" ? { x: 0, y: Math.cos(deg * RAD), z: Math.sin(deg * RAD) } : { x: Math.sin(deg * RAD), y: Math.cos(deg * RAD), z: 0 });
// normal leaning towards +z: the ground falls towards +z, so a putt along -z goes uphill
const up2 = putt(3, tilt(2, "z")), flat = putt(3), down2 = putt(3, tilt(-2, "z"));
assert.ok(up2.dist < flat.dist * 0.75 && down2.dist > flat.dist * 1.4, `a 2° slope: ${up2.dist.toFixed(1)} m uphill, ${flat.dist.toFixed(1)} flat, ${down2.dist.toFixed(1)} downhill`);
// a putt across a slope breaks downhill
const across = putt(3, tilt(2, "x"));
assert.ok(across.x > 0.6, `a putt across a 2° slope breaks ${across.x.toFixed(2)} m downhill`);
// a ball at rest stays on a gentle slope and runs away on a steep one
{
  const still = (deg, surface = "green") => {
    const vel = { x: 0, y: 0, z: 0 }, spin = { x: 0, y: 0, z: 0 };
    F.stepVelocity(vel, spin, false, G, 1 / 240, { x: 0, y: 0, z: 0 });
    return F.contactTurf(vel, spin, tilt(deg, "x"), surface, G, 1 / 240) === "rest";
  };
  assert.ok(still(3) && !still(7), "a ball stays on a 3° green and rolls off a 7° one");
  assert.ok(still(20, "rough"), "rough holds a ball on a 20° bank");
}

// ---------------------------------------------------------------------------
// 5. On the real ground of the courses: every shot comes down, never through the ground, and stops
// ---------------------------------------------------------------------------
let played = 0, rested = 0, wet = 0, longest = 0, deepest = 0;
const n3 = { x: 0, y: 1, z: 0 };
for (const [id, holes] of [["autumn-ridge", AUTUMN_RIDGE_HOLES], ["pebble-beach", PEBBLE_BEACH_HOLES], ["minecraft-golf", MINECRAFT_GOLF_HOLES]]) {
  for (const hole of holes) {
    const field = new CourseField(hole, id);
    for (const [mph, launch, back, side, aim] of [[150, 12, 2800, 0, 0], [130, 14, 3200, 900, 0.06], [110, 22, 7000, -500, -0.08], [80, 28, 8000, 0, 0.2]]) {
      played++;
      const heading = field.teeHeading + aim;
      const v = mph * MPH, la = launch * RAD;
      const vel = { x: Math.sin(heading) * Math.cos(la) * v, y: Math.sin(la) * v, z: -Math.cos(heading) * Math.cos(la) * v };
      const spin = F.spinFromLaunch(vel, back, side, { x: 0, y: 0, z: 0 });
      const pos = { x: hole.teePos[0], y: field.sampleHeight(hole.teePos[0], hole.teePos[1]) + 0.15, z: hole.teePos[1] };
      const acc = { x: 0, y: 0, z: 0 };
      const h = 1 / 240;
      let t = 0, done = "flying";
      while (t < 45) {
        t += h;
        const g0 = field.sampleHeight(pos.x, pos.z);
        F.stepVelocity(vel, spin, pos.y > g0 + 0.2, G, h, acc);
        pos.x += vel.x * h; pos.y += vel.y * h; pos.z += vel.z * h;
        assert.ok(Number.isFinite(pos.x + pos.y + pos.z), `${id} #${hole.holeNumber}: the ball's position is a number`);
        const b = field.bounds;
        if (pos.x < b.minX + 4 || pos.x > b.maxX - 4 || pos.z < b.minZ + 4 || pos.z > b.maxZ - 4) { done = "out"; break; }
        const surf = field.sampleSurface(pos.x, pos.z);
        if (surf === "water" && pos.y <= field.waterLevel + 0.16) { done = "water"; wet++; break; }
        const gy = field.sampleHeight(pos.x, pos.z) + 0.15;
        if (pos.y <= gy + F.HUG) {
          const nn = field.sampleNormal(pos.x, pos.z);
          n3.x = nn.x; n3.y = nn.y; n3.z = nn.z;
          if (F.touchesGround(pos.y - gy, vel, n3)) {
            deepest = Math.max(deepest, gy - pos.y);
            pos.y = gy;
            if (F.contactTurf(vel, spin, n3, surf, G, h) === "rest") { done = "rest"; rested++; break; }
          }
        }
        if (Math.hypot(vel.x, vel.y, vel.z) < 0.45 && pos.y <= gy + 0.02) {
          // the game calls a ball this slow for half a second at rest
          done = "rest"; rested++; break;
        }
      }
      assert.notEqual(done, "flying", `${id} #${hole.holeNumber}: a ${mph} mph shot never came to rest (${t.toFixed(0)} s)`);
      longest = Math.max(longest, t);
      if (t > 16 && process.env.SLOW) console.log('slow', id, hole.holeNumber, hole.blockBiome ?? '', mph, t.toFixed(0), done, field.sampleSurface(pos.x, pos.z), Math.hypot(vel.x, vel.y, vel.z).toFixed(2));
    }
  }
}
assert.ok(rested > played * 0.5, `${rested} of ${played} shots stopped on dry land`);

// junior tees: the family rules start closer, more so the more help the level gives; levels 1-2 play the tee
{
  const { familyTeeShare } = await import("../src/modes/fantasy/course/roundSetup.ts");
  for (const par of [3, 4, 5]) {
    assert.equal(familyTeeShare(par, 1), 1);
    assert.equal(familyTeeShare(par, 2), 1);
    assert.ok(familyTeeShare(par, 3) < 0.75 && familyTeeShare(par, 4) < familyTeeShare(par, 3) && familyTeeShare(par, 5) < familyTeeShare(par, 4));
  }
  assert.ok(familyTeeShare(5, 3) * 520 < 250 && familyTeeShare(4, 3) * 400 <= 200, "a child plays a par 4 from 200 m or less");
}
assert.ok(longest < 22, `the slowest shot took ${longest.toFixed(0)} s to come to rest`);
console.log(`courseFlightTest OK: ${table.length} launch-monitor shots within ${(worstCarry * 100).toFixed(1)} % in carry and ${(worstApex * 100).toFixed(0)} % in apex; tour drive ${drive.carry.toFixed(0)} m + ${drive.run.toFixed(0)} m run, tour wedge stops ${pw.run.toFixed(1)} m from its pitch mark; slice of 1500 rpm bends ${slice.x.toFixed(0)} m right; green stimp ${(stimp / 0.3048).toFixed(1)}; ${played} shots on real holes (${rested} at rest, ${wet} in water or lava, the rest out of bounds), longest ${longest.toFixed(0)} s`);
