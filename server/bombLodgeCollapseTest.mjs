// Display-only lodge collapse plan, mirroring FHqVoxelEngine::CollapseUnsupported in HqVoxel.cpp.
// Run: node --experimental-strip-types server/bombLodgeCollapseTest.mjs
import { registerHooks } from "node:module";
import assert from "node:assert";
registerHooks({ resolve(id, ctx, next) { return next(id.startsWith(".") && !/\.\w+$/.test(id) ? id + ".ts" : id, ctx); } });
const { BlockkaosTrilogyMode } = await import("../src/modes/arena/blockkaos/BlockkaosTrilogyMode.ts");
const { setPlayerProfile } = await import("../src/core/playerProfile.ts");
const noop = () => {};
const audio = { hit: noop, whoosh: noop, explode: noop, cheer: noop, sparkle: noop };
const ctx = { assets: {}, audio, renderer: {}, overlay: {}, setHint: noop, setChoice: noop, showResults: noop, showStats: noop, switchMode: noop, enterWorld: noop, onPonyReward: noop, onPonySelect: noop, onTrainResult: noop, onTrainResults: noop };

const TOL = 0.0; // touching faces only (kids scaling)
const touch = (a, b) => a.x - a.sx / 2 <= b.x + b.sx / 2 + TOL && b.x - b.sx / 2 <= a.x + a.sx / 2 + TOL
  && a.y - a.sy / 2 <= b.y + b.sy / 2 + TOL && b.y - b.sy / 2 <= a.y + a.sy / 2 + TOL
  && a.z - a.sz / 2 <= b.z + b.sz / 2 + TOL && b.z - b.sz / 2 <= a.z + a.sz / 2 + TOL;

export function planLodgeCollapse(V, T, destroyed) {
  const alive = V.map((_, i) => !destroyed.has(i));
  const destr = V.map((v, i) => i).filter((i) => (V[i].flags & 1) !== 0);
  const par = new Map(destr.map((i) => [i, i]));
  const find = (i) => { while (par.get(i) !== i) { par.set(i, par.get(par.get(i))); i = par.get(i); } return i; };
  for (let a = 0; a < destr.length; a++) for (let b = a + 1; b < destr.length; b++)
    if (touch(V[destr[a]], V[destr[b]])) { const ra = find(destr[a]), rb = find(destr[b]); if (ra !== rb) par.set(ra, rb); }
  const dist = (v) => Math.hypot(v.x - T[0], v.y - T[1], v.z - T[2]);
  const compDist = new Map();
  for (const i of destr) { const r = find(i); compDist.set(r, Math.min(compDist.get(r) ?? Infinity, dist(V[i]))); }
  const compSize = new Map();
  for (const i of destr) { const r = find(i); compSize.set(r, (compSize.get(r) || 0) + 1); }
  let barrel = -1, best = Infinity;
  for (const [r, d] of compDist) if (d < best) { best = d; barrel = r; }
  const lodge = destr.filter((i) => find(i) !== barrel && compDist.get(find(i)) <= 40 && !(compDist.get(find(i)) <= 8 && compSize.get(find(i)) <= 3)); // loose fuse bits: tiny components within 8 m of the barrel
  const barrelSet = new Set(destr.filter((i) => find(i) === barrel));
  let plinth = 0;
  for (const i of lodge) if (V[i].y - V[i].sy / 2 <= 0.3) plinth = Math.max(plinth, V[i].y + V[i].sy / 2);
  if (plinth < 0.5) plinth = 1.2;
  const sup = new Set(), q = [];
  for (const i of lodge) if (alive[i] && V[i].y - V[i].sy / 2 <= plinth + 0.05) { sup.add(i); q.push(i); }
  while (q.length) { const a = q.pop(); for (const b of lodge) if (alive[b] && !sup.has(b) && touch(V[a], V[b])) { sup.add(b); q.push(b); } }
  const cand = lodge.filter((i) => alive[i] && V[i].y - V[i].sy / 2 > plinth + 0.05)
    .map((i) => [dist(V[i]), i]).sort((a, b) => a[0] - b[0]).map((p) => p[1]);
  const c = cand.length;
  const waves = [cand.slice(0, Math.floor(c / 3)), cand.slice(Math.floor(c / 3), Math.floor(2 * c / 3)), cand.slice(Math.floor(2 * c / 3))];
  return { lodge, barrelSet, plinth, waves, supported: sup, alive };
}

for (const prof of ["adult", "kids"]) {
  setPlayerProfile(prof);
  const m = new BlockkaosTrilogyMode(audio, ctx, "bomb", "blockkaos-bomb");
  m.start(); m.loadStage(0);
  const V = m.spec.voxels, T = m.spec.targetPos;
  m.onShot({ direction: 0, speed: 0.8, loft: 0.1 });
  const destroyed = new Set();
  let planned = null;
  for (let f = 0; f < 120; f++) {
    m.update(1 / 60);
    const v = m.hqFrame().voxel;
    if (v && v.removed) for (const i of v.removed) destroyed.add(i);
    if (v && v.explosions && v.explosions.length && !planned) {
      // plan at the blast, after this frame's removals (game events at 0 and 0.017 s)
      planned = f;
    }
    if (planned !== null && f === planned + 2) break;
  }
  const P = planLodgeCollapse(V, T, destroyed);
  const tags = (a) => { const o = {}; for (const i of a) o[V[i].tag] = (o[V[i].tag] || 0) + 1; return o; };
  const lodgeTags = new Set(P.lodge.map((i) => V[i].tag));
  for (const t of ["lodge-turret", "lodge-turret-roof", "lodge-chimney", "lodge-roof"]) assert.ok(lodgeTags.has(t), `${prof}: lodge component misses ${t}`);
  for (const i of P.lodge) if (String(V[i].tag).startsWith("lodge-tnt")) console.log("BARREL IN LODGE", prof, i, V[i].tag, V[i].x.toFixed(1), V[i].y.toFixed(1), V[i].z.toFixed(1), V[i].sx.toFixed(1), V[i].sy.toFixed(1), V[i].sz.toFixed(1), "alive", P.alive[i]);
  for (const i of P.lodge) assert.ok(!String(V[i].tag).startsWith("lodge-tnt"), `${prof}: barrel block counted as lodge`);
  const dropped = new Set(P.waves.flat());
  for (const i of dropped) assert.ok(!P.barrelSet.has(i), "barrel block in a wave");
  const leftAbove = P.lodge.filter((i) => P.alive[i] && !dropped.has(i) && V[i].y - V[i].sy / 2 > P.plinth + 0.05);
  assert.equal(leftAbove.length, 0, `${prof}: ${leftAbove.length} lodge blocks left above plinth`);
  const towerLeft = P.lodge.filter((i) => P.alive[i] && !dropped.has(i) && /turret|chimney/.test(V[i].tag) && V[i].y - V[i].sy / 2 > P.plinth + 0.05);
  assert.equal(towerLeft.length, 0);
  console.log(prof, "plinth", P.plinth.toFixed(2), "waves", P.waves.map((w) => w.length).join("/"), "above-plinth left after last wave", leftAbove.length, JSON.stringify(tags(P.waves.flat())));
}
console.log("bombLodgeCollapseTest OK");
