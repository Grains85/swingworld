// Check the actual binary interface for every seasonal hole, not just the palette table.
import assert from "node:assert/strict";
import {registerHooks} from "node:module";
registerHooks({resolve(id, context, next) {
  return next(id.startsWith(".") && !/\.\w+$/.test(id) ? id + ".ts" : id, context);
}});
const root = "../src/modes/fantasy/course/";
const {CourseField} = await import(root+"courseTerrain.ts");
const {buildHqHole} = await import(root+"hq/hqHole.ts");
const courses = [
  ["realCourses/autumnRidge", "AUTUMN_RIDGE_HOLES", "autumn-ridge"],
  ["realCourses/cliffCoast", "CLIFF_COAST_HOLES", "cliff-coast"],
  ["realCourses/oldHeath", "OLD_HEATH_HOLES", "old-heath"],
  ["realCourses/dinoSafari", "DINO_SAFARI_HOLES", "dino-safari"],
  ["realCourses/pirateIsland", "PIRATE_ISLAND_HOLES", "pirate-island"],
  ["realCourses/magicGolf", "MAGIC_GOLF_HOLES", "magic-golf"],
  ["realCourses/blockKingdom", "BLOCK_KINGDOM_HOLES", "block-kingdom"],
  ["realCourses/blockValley", "BLOCK_VALLEY_HOLES", "block-valley"],
  ["realCourses/candyLand", "CANDY_LAND_HOLES", "candy-land"],
  ["realCourses/giantGarden", "GIANT_GARDEN_HOLES", "giant-garden"],
  ["realCourses/horseGolf", "HORSE_GOLF_HOLES", "horse-golf"],
  ["realCourses/robotGolf", "ROBOT_GOLF_HOLES", "robot-golf"],
  ["realCourses/spaceHop", "SPACE_HOP_HOLES", "space-hop"],
  ["realCourses/zombieGarden", "ZOMBIE_GARDEN_HOLES", "zombie-garden"],
];
const profiles = new Set();
const shard = Number(process.argv[2] ?? 0), count = Number(process.argv[3] ?? 1);
assert.ok(Number.isInteger(count) && count>0 && Number.isInteger(shard) && shard>=0 && shard<count);
let n = 0;
for (const [file, name, id] of courses) {
  const holes = (await import(root+file+".ts"))[name];
  assert.equal(holes.length,18);
  for (const hole of holes) {
    if ((hole.holeNumber-1)%count !== shard) continue;
    const field = new CourseField(hole,id,"studio");
    const read = style => {
      const key = [id,hole.holeNumber,style,"day","yellow"].join("/");
      const bytes = Buffer.from(buildHqHole(field,key,{autumn:style==="autumn",block:style==="block",
        cartoon:style==="cartoon",summerStudy:field.ridgeStudy,timeOfDay:"day",sun:{x:.5,y:.6,z:.4},surfaceRes:128}));
      assert.equal(bytes.toString("ascii",0,4),"SWHQ");
      const offset=8+bytes.readUInt32LE(4);
      const h=JSON.parse(bytes.toString("utf8",8,offset));
      assert.equal(h.key,key);
      assert.equal(h.course,id);
      assert.equal(h.hole,hole.holeNumber);
      const heights=h.blobs.heights;
      return [h,bytes.subarray(offset+heights.at,offset+heights.at+4*heights.count)];
    };
    const [s,a] = read("summer"), [t,b]=read("autumn");
    for (const h of [s,t]) {
      const d=h.seasonDesign;
      assert.ok(d && d.elevation>=35 && d.elevation<=60 && d.kelvin>=4800 && d.kelvin<=6600);
      assert.ok([...d.rough,...d.sand].every(c=>c>=.5 && c<=1.5));
      profiles.add(JSON.stringify(d));
      assert.equal(h.grid.nx*h.grid.nz,h.blobs.heights.count);
      n++;
    }
    assert.equal(s.autumn,false); assert.equal(t.autumn,true);
    assert.notDeepEqual(s.seasonDesign.rough,t.seasonDesign.rough);
    assert.ok(a.equals(b),s.key+" changed the terrain between seasons");
    for(const k of ["tee","tees","pin","waterLevel","arch"]) assert.deepEqual(s[k],t[k],s.key+" "+k);
    if(hole.holeNumber===1) for(const style of ["cartoon","block"]) assert.equal(read(style)[0].seasonDesign,undefined);
    console.log(id,hole.holeNumber,"summer autumn OK");
  }
}
assert.equal(profiles.size,28);
assert.equal(n,28*Array.from({length:18},(_,i)=>i).filter(i=>i%count===shard).length);
console.log("PASS",n);
