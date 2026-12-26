// Smart initial aim (smartAim.ts): on a long hole or a dogleg the player is set up looking down the
// fairway to the landing zone a drive ahead, not straight at a flag round the corner; par 3s and
// anything inside a wedge's reach look at the flag.
// Run: node server/smartAimTest.mjs
import assert from "node:assert/strict";
import { registerHooks } from "node:module";

registerHooks({
  resolve(id, context, next) {
    return next(id.startsWith(".") && !/\.\w+$/.test(id) ? id + ".ts" : id, context);
  },
});

const F = "../src/modes/fantasy/course/";
const { CourseField } = await import(F + "courseTerrain.ts");
const { AUTUMN_RIDGE_HOLES } = await import(F + "realCourses/autumnRidge.ts");
const { smartAimHeading, headingTo, angleDiff, landingZoneS } = await import(F + "smartAim.ts");

const deg = (r) => (r * 180) / Math.PI;
function lineOf(f) {
  const S = f.samples;
  const cum = [0];
  for (let i = 1; i < S.length; i++) cum.push(cum[i - 1] + Math.hypot(S[i].x - S[i - 1].x, S[i].z - S[i - 1].z));
  const total = cum[cum.length - 1];
  const at = (s) => {
    const want = Math.max(0, Math.min(total, s));
    let i = 0;
    while (i < S.length - 2 && cum[i + 1] < want) i++;
    const seg = cum[i + 1] - cum[i];
    const u = seg > 1e-6 ? (want - cum[i]) / seg : 0;
    return { x: S[i].x + (S[i + 1].x - S[i].x) * u, z: S[i].z + (S[i + 1].z - S[i].z) * u };
  };
  return { total, at };
}

let doglegs = 0;
let par3s = 0;
const rows = [];
for (const h of AUTUMN_RIDGE_HOLES) {
  const f = new CourseField(h, "autumn-ridge");
  const [tx, tz] = h.teePos;
  const [px, pz] = f.pinPos;
  const pinH = headingTo(tx, tz, px, pz);
  const aim = smartAimHeading(f, tx, tz, h.par);
  const off = deg(angleDiff(aim, pinH));
  const dPin = Math.hypot(px - tx, pz - tz);
  const { at } = lineOf(f);
  rows.push(`H${h.holeNumber} par${h.par} ${dPin.toFixed(0)} m: aim ${deg(aim).toFixed(1)}°, flag ${deg(pinH).toFixed(1)}°, off ${off.toFixed(1)}°`);
  if (h.par === 3) {
    par3s++;
    assert.ok(Math.abs(off) < 0.5, `H${h.holeNumber}: a par 3 is aimed at the flag (off by ${off.toFixed(1)}°)`);
    continue;
  }
  // the landing zone a drive ahead, on the centre line
  const lzS = landingZoneS(f, 0);
  assert.ok(lzS >= 150 && lzS <= 215, `H${h.holeNumber}: landing zone ${lzS.toFixed(0)} m ahead`);
  const lz = at(lzS);
  const lzH = headingTo(tx, tz, lz.x, lz.z);
  const teeDir = headingTo(tx, tz, at(60).x, at(60).z);
  const dogleg = Math.abs(deg(angleDiff(teeDir, pinH))) > 6;
  if (dogleg) {
    doglegs++;
    assert.ok(Math.abs(deg(angleDiff(aim, lzH))) < 0.5, `H${h.holeNumber}: tee aim looks at the landing zone`);
    assert.ok(Math.abs(off) > 6, `H${h.holeNumber}: tee aim is not straight at the flag (off by ${off.toFixed(1)}°)`);
    // nearer the fairway's own direction off the tee than the line to the flag
    assert.ok(Math.abs(deg(angleDiff(aim, teeDir))) < Math.abs(deg(angleDiff(pinH, teeDir))), `H${h.holeNumber}: aim follows the fairway`);
  }
  // forward tees on long holes look down the fairway too
  for (const t of f.forwardTees) {
    const d = Math.hypot(px - t.x, pz - t.z);
    if (d <= 215) continue;
    const a = smartAimHeading(f, t.x, t.z, h.par);
    const p = headingTo(t.x, t.z, px, pz);
    // (from a forward tee the landing zone a drive ahead may already be round the bend, toward the flag:
    //  then looking at it is looking toward the flag, which is right)
    const tl = lineOf(f);
    let sT = 0;
    let best = Infinity;
    for (let s = 0; s <= tl.total; s += 2) {
      const q = tl.at(s);
      const dd = Math.hypot(q.x - t.x, q.z - t.z);
      if (dd < best) { best = dd; sT = s; }
    }
    const lzq = tl.at(landingZoneS(f, sT));
    const lzHt = headingTo(t.x, t.z, lzq.x, lzq.z);
    if (dogleg && Math.abs(deg(angleDiff(lzHt, p))) > 3) {
      assert.ok(Math.abs(deg(angleDiff(a, lzHt))) < 0.5, `H${h.holeNumber} ${t.id}: forward tee looks at its landing zone`);
    }
  }
}
assert.ok(doglegs >= 8, `Höstparken has dogleg par 4/5 holes (${doglegs})`);
assert.equal(par3s, 5);

// after the drive: a second shot still far from the flag on a bending hole looks down the fairway,
// and once inside 195 m (or on the green) the aim is the flag
let layups = 0;
let approaches = 0;
for (const n of [1, 9, 13, 15]) {
  const h = AUTUMN_RIDGE_HOLES.find((x) => x.holeNumber === n);
  const f = new CourseField(h, "autumn-ridge");
  const [px, pz] = f.pinPos;
  const { total, at } = lineOf(f);
  for (let s = 150; s < total - 10; s += 10) {
    const p = at(s);
    const d = Math.hypot(px - p.x, pz - p.z);
    const aim = smartAimHeading(f, p.x, p.z, h.par);
    const pinH = headingTo(p.x, p.z, px, pz);
    const surf = f.sampleSurface(p.x, p.z);
    if (d <= 195 || surf === "green" || surf === "fringe") {
      approaches++;
      assert.ok(Math.abs(deg(angleDiff(aim, pinH))) < 0.01, `H${n} at ${s} m (${d.toFixed(0)} m to flag): approach aimed at the flag`);
    }
  }
}
{
  // Höstparken 13 bends hard late: from the fairway ~300 m out the layup looks down the fairway
  const h = AUTUMN_RIDGE_HOLES.find((x) => x.holeNumber === 13);
  const f = new CourseField(h, "autumn-ridge");
  const { at } = lineOf(f);
  const p = at(200);
  const aim = smartAimHeading(f, p.x, p.z, h.par);
  const pinH = headingTo(p.x, p.z, f.pinPos[0], f.pinPos[1]);
  assert.ok(Math.abs(deg(angleDiff(aim, pinH))) > 10, `H13 layup looks down the fairway, not at the flag (${deg(angleDiff(aim, pinH)).toFixed(1)}°)`);
  layups++;
}
// on the green the aim is always the flag
for (const h of AUTUMN_RIDGE_HOLES) {
  const f = new CourseField(h, "autumn-ridge");
  const [px, pz] = f.pinPos;
  for (const [dx, dz] of [[6, 4], [-8, 3], [0, 12]]) {
    const x = px + dx;
    const z = pz + dz;
    const s = f.sampleSurface(x, z);
    if (s !== "green" && s !== "fringe") continue;
    assert.ok(Math.abs(angleDiff(smartAimHeading(f, x, z, h.par), headingTo(x, z, px, pz))) < 1e-9);
  }
}
console.log(rows.join("\n"));
console.log(`smartAimTest: ok (${doglegs} dogleg tee shots down the fairway, ${par3s} par 3s at the flag, ${approaches} approaches at the flag, ${layups} layup)`);
