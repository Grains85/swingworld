// Strategic trees on all 252 holes: never on fairway, green, tee or in the playing line.
// Run: node server/strategicTreesTest.mjs
import assert from "node:assert/strict";
import { registerHooks } from "node:module";
registerHooks({
  resolve(id, context, next) {
    return next(id.startsWith(".") && !/\.\w+$/.test(id) ? id + ".ts" : id, context);
  },
});
const COURSES = {
  "autumn-ridge": ["AutumnRidgeMode", "AUTUMN_RIDGE_HOLES"],
  "magic-golf": ["MagicGolfMode", "MAGIC_GOLF_HOLES"],
  "dino-safari": ["DinoSafariMode", "DINO_SAFARI_HOLES"],
  "pirate-island": ["PirateIslandMode", "PIRATE_ISLAND_HOLES"],
  "horse-golf": ["HorseGolfMode", "HORSE_GOLF_HOLES"],
  "zombie-garden": ["ZombieGardenMode", "ZOMBIE_GARDEN_HOLES"],
  "robot-golf": ["RobotGolfMode", "ROBOT_GOLF_HOLES"],
  "cliff-coast": ["CliffCoastMode", "CLIFF_COAST_HOLES"],
  "old-heath": ["OldHeathMode", "OLD_HEATH_HOLES"],
  "space-hop": ["SpaceHopMode", "SPACE_HOP_HOLES"],
  "candy-land": ["CandyLandMode", "CANDY_LAND_HOLES"],
  "giant-garden": ["GiantGardenMode", "GIANT_GARDEN_HOLES"],
  "block-valley": ["BlockValleyMode", "BLOCK_VALLEY_HOLES"],
  "block-kingdom": ["BlockKingdomMode", "BLOCK_KINGDOM_HOLES"],
};
const { CourseField } = await import("../src/modes/fantasy/course/courseTerrain.ts");
const { planTrees, CROWN_RATIO } = await import("../src/modes/fantasy/course/treePlan.ts");
const { placeStrategicTrees } = await import("../src/modes/fantasy/course/strategicTrees.ts");
const { buildHqHole } = await import("../src/modes/fantasy/course/hq/hqHole.ts");

function distLine(x, z, a, b) {
  const dx = b[0] - a[0], dz = b[1] - a[1], l = dx * dx + dz * dz;
  const u = l ? Math.max(0, Math.min(1, ((x-a[0])*dx + (z-a[1])*dz)/l)) : 0;
  return Math.hypot(x-a[0]-u*dx, z-a[1]-u*dz);
}
function problems(field, x, z, r) {
  const h = field.hole;
  const m = field.surfaceMetrics(x, z, {fairwaySd:0, greenNorm:9, bunkerNorm:9, teeSd:9, waterNorm:9});
  const d = field.surfaceMetrics(x, z, {fairwaySd:0, greenNorm:9, bunkerNorm:9, teeSd:9, waterNorm:9}, true);
  const out = [];
  if (m.fairwaySd < 6+r-1e-6 || d.fairwaySd < 6+r-1e-6) out.push("fairway");
  if ((m.greenNorm-1)*h.greenRadius < 6+r-1e-6) out.push("green");
  if (m.teeSd < 6+r-1e-6) out.push("tee");
  const route = [h.teePos, ...h.waypoints, field.pinPos];
  let line = field.closestOnCenterline(x,z).dist;
  for (let i=0;i+1<route.length;i++) line=Math.min(line,distLine(x,z,route[i],route[i+1]));
  if (line < 6+r-1e-6) out.push("playing line");
  return out;
}

let holes=0, authored=0, moved=0, dropped=0, kept=0, previous=0;
const affected=[];
const started=Date.now();
for (const [slug,[file,name]] of Object.entries(COURSES)) {
 const list=(await import("../src/modes/fantasy/"+file+".ts"))[name];
 assert.equal(list.length,18);
 for (const hole of list) {
  const field=new CourseField(hole,slug);
  const where=slug+" H"+hole.holeNumber;
  holes++;
  const placed=placeStrategicTrees(field);
  const old=hole.strategicTrees??[];
  assert.equal(placed.length,old.length,where);
  let bad=false;
  for (let i=0;i<old.length;i++) {
   const st=old[i];
   authored++;
   const wasSent=Math.hypot(st.x-hole.teePos[0],st.z-hole.teePos[1])>=40 && field.sampleHeight(st.x,st.z)>field.waterLevel+0.2;
   const k=st.kind??"oak";
   let kind=["oak","maple","birch","spruce","palm"].includes(k)?k:["pine","cypress","juniper"].includes(k)?"spruce":["pirate-island","dino-safari"].includes(slug)?"palm":"oak";
   const slim=kind==="spruce"?0.92:1.08;
   const r=CROWN_RATIO[kind]*Math.max(9,Math.min(28,st.height))*slim*slim;
   if(wasSent){previous++; if(problems(field,st.x,st.z,r).length)bad=true;}
   const p=placed[i];
   if(!p){dropped++;continue;}
   if(p.moved)moved++;else kept++;
   const pr=problems(field,p.x,p.z,r);
   assert.deepEqual(pr,[],where+": strategic tree at "+p.x.toFixed(1)+","+p.z.toFixed(1));
   const surf=field.sampleSurface(p.x,p.z);
   assert.ok(surf==="rough"||surf==="cliff",where+": strategic tree on "+surf);
   assert.equal(p.y,field.sampleHeight(p.x,p.z),where+": tree height on the ground");
  }
  if(bad)affected.push(where);
  const expected=placed.filter(Boolean).map(p=>[p.x,p.y,p.z,p.height]);
  const plan=planTrees(field);
  if(plan.profile.flora!=="own"&&!field.block)
   assert.deepEqual(plan.strategicTrees.map(p=>[p.x,p.y,p.z,p.height]),expected,where+": planned strategic trees");
  const packet=buildHqHole(field,where,{autumn:false,timeOfDay:"day",sun:{x:0,y:1,z:0},surfaceRes:32});
  const len=new DataView(packet).getUint32(4,true);
  const head=JSON.parse(Buffer.from(packet,8,len).toString("utf8"));
  assert.deepEqual((head.strategicTrees??[]).map(p=>[p.x,p.y,p.z,p.height]),expected,where+": strategic trees sent to Unreal");
 }
}
assert.equal(holes,252);
console.log("Strategic trees OK: "+holes+" holes; "+authored+" authored, "+previous+" previously sent; "+kept+" kept, "+moved+" moved, "+dropped+" dropped.");
console.log("Previously obstructed holes: "+affected.length+(affected.length?" ("+affected.join(", ")+")":""));
console.log("Time "+((Date.now()-started)/1000).toFixed(1)+" s");
