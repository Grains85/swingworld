import assert from "node:assert/strict";
import { registerHooks } from "node:module";
registerHooks({
  resolve(id, context, next) {
    return next(id.startsWith(".") && !/\.\w+$/.test(id) ? id + ".ts" : id, context);
  },
});
const { CASTLE_SHELF, SKY_HOLES, shelfSupports, SKY_ROUTES, onRouteLabel } = await import("../src/modes/fantasy/course/skyIslands.ts");
const { placeSetPieces, setPiecesOf } = await import("../src/modes/fantasy/course/holeSetPieces.ts");
assert(setPiecesOf("magic-golf",1).length>0,"keep the mainland colonnade");
const { CourseField } = await import("../src/modes/fantasy/course/courseTerrain.ts");
const { teeSpot, TEE_IDS } = await import("../src/modes/fantasy/course/courseTees.ts");
const field = new CourseField(SKY_HOLES[0], "magic-golf");
const { juniorRecovery, sampleShelfRescue, shelfLift } = await import("../src/modes/fantasy/course/juniorPace.ts");
for (const [x,z] of [[0,-81],[0,-223],[-140,-150],[field.bounds.maxX+10,-195]]) {
  const lie = juniorRecovery(field, {x,z}, teeSpot(field, "white"));
  assert.ok(field.sampleHeight(lie.x,lie.z)>48);
  assert.ok(["tee","fairway","semi","fringe"].includes(field.sampleSurface(lie.x,lie.z)));
  assert.ok(lie.x >= field.bounds.minX && lie.x <= field.bounds.maxX &&
            lie.z >= field.bounds.minZ && lie.z <= field.bounds.maxZ);
}
// Include both sides of the high route and a path crossing a taller
// neighbouring island. The rescue must stay visible above the shelves.
const start = teeSpot(field, "white");
let gaps = 0;
for (let z = -20; z >= -340; z -= 8) for (let x = -108; x <= 108; x += 9) {
  if (field.sampleSurface(x,z) !== "water") continue;
  const from = { x, y: 48, z };
  const lie = juniorRecovery(field, from, start);
  assert.notDeepEqual(lie, start, "unnecessary return to original tee");
  const to = { ...lie, y: field.sampleHeight(lie.x,lie.z) + .15 };
  for (let i=0; i<24; i++) {
    const a = i*Math.PI/12;
    assert.ok(field.sampleHeight(to.x+3*Math.cos(a), to.z+3*Math.sin(a)) >= 48,
      "unsafe junior drop from " + x + "," + z);
  }
  const lift = shelfLift(field, from, to);
  const p = { ...from };
  for (let frame = 0; frame <= 100; frame++) {
    sampleShelfRescue(p, from, to, lift, frame / 100);
    assert.ok(p.y >= field.sampleHeight(p.x,p.z) + .1, "buried recovery from " + x + "," + z);
    if (!frame) assert.deepEqual(p, from);
  }
  assert.ok(Math.hypot(p.x-to.x, p.y-to.y, p.z-to.z) < 1e-8);
  gaps++;
}
assert.ok(gaps > 700);
console.log("Wind Gate unobstructed junior rescue paths", gaps);
// A short forward swing off the wide island used to return the child to
// the same lip. Exercise both the new landing and the animated rescue.
{
  const rim = { x: -22, z: -181 };
  const pinDistance = p => Math.hypot(p.x-field.pinPos[0], p.z-field.pinPos[1]);
  const direction = Math.atan2(field.pinPos[0]-rim.x, rim.z-field.pinPos[1]);
  let cases = 0;
  for (let degrees=-20; degrees<=20; degrees+=5) {
    const angle = direction + degrees*Math.PI/180;
    for (let distance=10; distance<=40; distance+=5) {
      const miss = {x:rim.x+distance*Math.sin(angle), y:48, z:rim.z-distance*Math.cos(angle)};
      assert.equal(field.sampleSurface(miss.x,miss.z), "water");
      const drop = juniorRecovery(field,miss,rim);
      assert.ok(pinDistance(rim)-pinDistance(drop) > 70, "move to the next shelf");
      assert.ok(pinDistance(drop) >= 15, "leave a playable approach");
      assert.ok(["fairway","semi","fringe"].includes(field.sampleSurface(drop.x,drop.z)));
      const to = { ...drop, y:field.sampleHeight(drop.x,drop.z)+.15 };
      const lift = shelfLift(field,miss,to);
      const point = { ...miss };
      for (let i=0; i<=120; i++) {
        sampleShelfRescue(point,miss,to,lift,i/120);
        assert.ok(point.y >= field.sampleHeight(point.x,point.z)+.1);
      }
      cases++;
    }
  }
  assert.equal(cases,63);
  const normal = Object.create(field);
  normal.hole = {...field.hole,skyIslands:false};
  const short = {x:-18,z:-201};
  assert.ok(pinDistance(juniorRecovery(normal, short, rim)) > 100, "ordinary holes keep local recovery");
  for (const miss of [{x:-22,z:-188},{x:2,z:-194},{x:-65,z:-160}]) {
    assert.ok(pinDistance(juniorRecovery(field,miss,rim)) > 100, "no free crossing for taps or sideways shots");
  }
  console.log("Wind Gate forward junior rescue paths", cases);
}
for (const id of TEE_IDS) {
  const {x,z} = teeSpot(field, id);
  console.log(id, x,z,field.sampleHeight(x,z),field.sampleSurface(x,z));
  assert.ok(field.sampleHeight(x,z)>48);
  assert.notEqual(field.sampleSurface(x,z),"water");
}
for (const [x,z] of [[-24,-150],[68,-195],[0,-300]]) {
  console.log(x,z,field.sampleSurface(x,z),field.sampleHeight(x,z));
  assert.notEqual(field.sampleSurface(x,z),"water");
}
for (const [x,z] of [[0,-54],[0,-84],[0,-223]]) {
  assert.equal(field.sampleSurface(x,z),"water");
  assert.ok(field.sampleHeight(x,z)<0);
}
assert.equal(field.sampleSurface(0,-300),"green");
assert.equal(field.sampleSurface(68,-195),"fairway");
for (let z=field.bounds.minZ; z<=field.bounds.maxZ; z++) {
  for (const x of [field.bounds.minX,field.bounds.maxX])
    assert.ok(field.sampleHeight(x,z)<0, "an island intersects the outer skirt");
}
for (const x of [-12,0,12]) for (const z of [-9,0,9]) {
  const wx = CASTLE_SHELF[0]+x, wz = CASTLE_SHELF[1]+z;
  assert.ok(field.sampleHeight(wx,wz) >= 48);
  assert.equal(shelfSupports(wx,wz), false);
}
for (let z = -41; z >= -195; z--) assert.equal(shelfSupports(-(68/195)*z,z), false);

for (const [x,y,z] of SKY_ROUTES) {
  assert.equal(field.sampleHeight(x,z),y);
  assert.equal(field.sampleSurface(x,z),"fairway");
}
for (const height of [720,1080,1440,2160]) {
  const u = height/1080;
  assert.ok(onRouteLabel(0,-45*u,height));
  assert.ok(!onRouteLabel(0,-37*u,height));
  assert.ok(onRouteLabel(80*u,-100*u,height));
  assert.ok(!onRouteLabel(84*u,-100*u,height));
  assert.ok(!onRouteLabel(0,0,height));
}

// A bunker must not spill over a shelf edge into the ocean.
for (const {x,z,rx,rz,rot=0} of SKY_HOLES[0].bunkers) {
  for (let i=0;i<96;i++) {
    const u=rx*Math.cos(i*Math.PI/48), v=rz*Math.sin(i*Math.PI/48);
    const px=x+u*Math.cos(rot)-v*Math.sin(rot), pz=z+u*Math.sin(rot)+v*Math.cos(rot);
    assert.ok(field.sampleHeight(px,pz)>=48, "unsupported bunker at "+x+","+z);
  }
}

// Deterministic dispersion envelope, not a probability model. The same
// angular and relative carry errors should reward taking the wide route.
const dispersion = SKY_ROUTES.map(([x,,z]) => {
  let safe = 0, total = 0;
  for (let angle=-8;angle<=8;angle++) for (let error=-16;error<=16;error+=2) {
    const a=angle*Math.PI/180, k=1+error/100;
    const px=k*(x*Math.cos(a)-z*Math.sin(a)), pz=k*(z*Math.cos(a)+x*Math.sin(a));
    if (field.sampleSurface(px,pz)!=="water") safe++;
    total++;
  }
  console.log("Landing envelope",x,z,safe,total);
  return safe/total;
});
assert.ok(dispersion[0] > dispersion[1]);

// Exercise the actual turf and flight integrator, including rollout. These
// are independent shots from fixed lies in still air without trees or aids.
const { stepVelocity, spinFromLaunch, contactTurf, touchesGround } = await import("../src/physics/flight.ts");
function landing(start, target, speed, error, loft, backspin, junior = false) {
  const rad = Math.PI / 180;
  const [x,,z] = start;
  const [gx,,gz] = target;
  const aim = Math.atan2(gx-x,z-gz) + error*rad;
  const horizontal = Math.cos(loft*rad)*speed;
  const pos = { x, y:field.sampleHeight(x,z)+.15, z };
  const vel = { x:Math.sin(aim)*horizontal, y:Math.sin(loft*rad)*speed, z:-Math.cos(aim)*horizontal };
  const acc = {x:0,y:0,z:0};
  const spin = spinFromLaunch(vel,backspin,0,{x:0,y:0,z:0});
  const h = 1/240;
  let touched = false;
  for (let i=0; i<24*240; i++) {
    stepVelocity(vel, spin, pos.y>field.sampleHeight(pos.x,pos.z)+.2, 9.81, h, acc);
    pos.x += vel.x*h;
    pos.y += vel.y*h;
    pos.z += vel.z*h;
    const ground = field.sampleHeight(pos.x,pos.z)+.15;
    if (junior && pos.y<=48 && vel.y<=0 && field.sampleSurface(pos.x,pos.z)==="water") {
      const drop = juniorRecovery(field,pos,{x,z});
      assert.notEqual(field.sampleSurface(drop.x,drop.z),"water");
      return { rescued:drop };
    }
    if (pos.y<=field.waterLevel+.16 && field.sampleSurface(pos.x,pos.z)==="water")
      return { touched, safe:false, green:false };
    if (pos.y>ground+.04) continue;
    const normal = field.sampleNormal(pos.x,pos.z);
    if (!touchesGround(pos.y-ground,vel,normal)) continue;
    pos.y = ground;
    const surface = field.sampleSurface(pos.x,pos.z);
    touched = true;
    if (contactTurf(vel,spin,normal,surface,9.81,h)==="rest")
      return { touched, safe:Math.hypot(pos.x-gx,pos.z-gz)<55, green:surface==="green" };
  }
  assert.fail("Wind Gate shot did not settle");
}

const [wide, high] = SKY_ROUTES;
const tee = [0,91,0], pin = [0,52,-300];
const results = [];
for (const [from,to,speed,loft,spin] of [
  [tee,wide,43,21,5700], [tee,high,56,15,3400],
  [wide,pin,52.5,21,5700], [high,pin,40.5,21,5700],
]) {
  const centre = landing(from,to,speed,0,loft,spin);
  assert.ok(centre.safe && (to!==pin || centre.green));
  const stats = { speed, total:0, touched:0, safe:0, green:0 };
  for (let angle=-6; angle<=6; angle++) for (let delta=-10; delta<=10; delta+=2) {
    const shot = landing(from,to,speed*(1+delta/100),angle,loft,spin);
    stats.total++;
    stats.touched += Number(shot.touched);
    stats.safe += Number(shot.safe);
    stats.green += Number(shot.green);
  }
  console.log("Wind Gate flight",stats);
  results.push(stats);
}
assert.ok(results[0].safe > results[1].safe,"wide route must forgive more tee errors");
assert.ok(results[3].green > results[2].green,"high route must reward a successful carry");

// Repeated low-speed junior shots off the same edge must not loop back to
// it. Speeds are post-assistance launch speeds. Drive the real integrator to
// the same 48 m interception plane as the engine, before the sea-level test.
{
  const rim = [-22,53,-181];
  let reached = 0;
  for (let speed=8; speed<=22; speed++) {
    for (let angle=-20; angle<=20; angle+=2) {
      const { rescued } = landing(rim,pin,speed,angle,18,3500,true);
      assert.ok(rescued, "short flight must reach the rescue plane");
      assert.ok(Math.hypot(rescued.x,rescued.z+300)<60, "junior stuck on the departure rim");
      reached++;
    }
  }
  console.log("Wind Gate short flights recovered on approach", reached);
}

// Terrain must retain its sampling grid, but no turf triangle can bridge a
// gap. Every open edge should meet six rock strips and a closing triangle.
const THREE = await import("three");
const { buildSkyCliffs } = await import("../src/modes/fantasy/course/skyCliffs.ts");
for (const hole of SKY_HOLES) {
  const field = new CourseField(hole, "magic-golf");
  const { minX, maxX, minZ, maxZ } = field.bounds;
  const cx = (minX + maxX) / 2, cz = (minZ + maxZ) / 2;
  for (const style of ["cartoon", "block", "realistic"]) {
    const scale = style === "realistic" ? 2 : 1;
    const grid = new THREE.PlaneGeometry(maxX-minX, maxZ-minZ, 156*scale, 200*scale).rotateX(-Math.PI/2);
    const pos = grid.attributes.position;
    for (let i=0; i<pos.count; i++) pos.setY(i, field.sampleHeight(pos.getX(i)+cx, pos.getZ(i)+cz));
    const sky = buildSkyCliffs(grid, cx, cz, style, hole.holeNumber);
    const edges = new Set();
    const ids = grid.index.array;
    assert.ok(ids.length > 0);
    for (let i=0; i<ids.length; i++) {
      const a=ids[i], b=ids[i%3===2 ? i-2 : i+1];
      assert.ok(pos.getY(a)>=48);
      const key=Math.min(a,b)*pos.count+Math.max(a,b);
      if (!edges.delete(key)) edges.add(key);
    }
    const rock = sky.group.getObjectByName("Wind Gate cliffs").geometry;
    assert.equal(rock.attributes.position.count, edges.size*13*3);
    for (const attr of Object.values(rock.attributes)) assert.ok(attr.array.every(Number.isFinite));
    assert.ok(sky.group.getObjectByName("Wind Gate clouds").position.y < 48);
    const xyz=rock.attributes.position;
    // Each final triangle joins two rim points to the same island tip.
    // Every rim-to-tip edge must have a matching neighbour.
    const seams = new Set();
    for(let i=0;i<xyz.count;i+=39) {
      const tip = [xyz.getX(i+38),xyz.getY(i+38),xyz.getZ(i+38)].join(",");
      for (const j of [i,i+1]) {
        const seam = [xyz.getX(j),xyz.getY(j),xyz.getZ(j),tip].join(",");
        if (!seams.delete(seam)) seams.add(seam);
      }
    }
    assert.equal(seams.size,0,"open cliff on "+hole.holeNumber+" "+style);
    const ledges=sky.group.getObjectByName("Wind Gate ledges");
    assert(ledges.isInstancedMesh && ledges.count>0);
    assert(ledges.instanceMatrix.array.every(Number.isFinite));
    const triangles=(ledges.geometry.index?.count ?? ledges.geometry.attributes.position.count)/3;
    const transform=new THREE.Matrix4(), point=new THREE.Vector3();
    const stone=ledges.geometry.attributes.position;
    let above=0;
    for(let i=0;i<ledges.count;i++) {
      ledges.getMatrixAt(i,transform);
      for(let j=0;j<stone.count;j++) {
        point.fromBufferAttribute(stone,j).applyMatrix4(transform);
        const ground=field.sampleHeight(point.x,point.z);
        if(ground>=48 && point.y>=ground) above++;
      }
    }
    assert.equal(above,0,"cliff penetrates turf on "+hole.holeNumber+" "+style);
    assert(triangles*ledges.count<135000,"ledge mesh budget on "+hole.holeNumber+" "+style);
    sky.dispose();
    grid.dispose();
  }
}
console.log("54 Wind Gate meshes checked");

// A rescue must not leave the next player with a gold trace or a target.
const { ShotTracer3D, RECOVERY_GUIDE } = await import("../src/modes/fantasy/course/shotTracer.ts");
const tracer = new ShotTracer3D(0x0099ff);
const path = Array.from({length: RECOVERY_GUIDE.count}, (_,i) => new THREE.Vector3(i,50,-i));
for (let cycle=0; cycle<2; cycle++) {
  tracer.markRecovery(path.at(-1), path);
  const guide = tracer.group.children.find(child => child.isInstancedMesh);
  assert.equal(guide.count, path.length);
  tracer.advanceRecovery(.5);
  assert.ok(guide.count>0 && guide.count<path.length);
  tracer.clear();
  assert.equal(guide.count, 0);
  tracer.updatePoints(path);
  const tubes = tracer.group.children.filter(child => child.geometry.type==="TubeGeometry");
  assert.deepEqual(tubes.map(t => t.material.color.getHex()).sort(), [0xffffff,0x0099ff].sort());
  tracer.clear();
}
tracer.dispose();

const { planTrees } = await import("../src/modes/fantasy/course/treePlan.ts");
const { buildHqHole } = await import("../src/modes/fantasy/course/hq/hqHole.ts");
const { routesFor, islandsFor } = await import("../src/modes/fantasy/course/skyIslands.ts");
assert.equal(SKY_HOLES.length,18);
assert.equal(SKY_HOLES.reduce((n,h)=>n+h.par,0),72);
assert.equal(new Set(SKY_HOLES.map(h=>JSON.stringify(h.waypoints))).size,18);
for (const [i,h] of SKY_HOLES.entries()) {
  assert.equal(h.holeNumber,i+1);
  const f = new CourseField(h,"magic-golf");
  assert.equal(placeSetPieces(f).pieces.length,0,"no mainland obstacles on "+h.nameSv);
  const grove = planTrees(f);
  assert(grove.trees.length > 0, "missing grove on "+h.nameSv);
  for (const [j,t] of grove.trees.entries()) {
    assert(t.height <= 19.001 && t.crownRadius <= 5.501, h.nameSv+" oversized canopy");
    assert(grove.obstacles.some(o => o.x===t.x && o.z===t.z && o.height===t.height && o.crownRadius===t.crownRadius),
      h.nameSv+" canopy differs from collision");
    for (const other of grove.trees.slice(0,j)) {
      assert(Math.hypot(t.x-other.x,t.z-other.z) >= t.crownRadius+other.crownRadius+3,
        h.nameSv+" overlapping crowns");
    }
  }
  const packet = buildHqHole(f, "wind-gate/"+h.holeNumber, {
    autumn:false, timeOfDay:"day", sun:{x:.5,y:.8,z:.2}, surfaceRes:128,
  });
  const head = JSON.parse(Buffer.from(packet,8,new DataView(packet).getUint32(4,true)).toString());
  assert.ok(!("skyWide" in head || "skyHigh" in head), "no study labels in normal play");
  const study = buildHqHole(f, "wind-gate/"+h.holeNumber, {
    autumn:false, timeOfDay:"day", sun:{x:.5,y:.8,z:.2}, surfaceRes:128, studyRoutes:true,
  });
  const debug = JSON.parse(Buffer.from(study,8,new DataView(study).getUint32(4,true)).toString());
  assert.deepEqual([debug.skyWide,debug.skyHigh],routesFor(h.holeNumber));
  assert.equal(head.setPieces,undefined,"no phantom pillars in HQ");
  assert.equal(head.hole,h.holeNumber);
  assert.equal(head.par,h.par);
  const check = (x,z,label) => {
    assert.ok(f.sampleHeight(x,z)>=48 && f.sampleSurface(x,z)!=="water", h.nameSv+" "+label+" "+x+" "+z);
  };
  for (const id of TEE_IDS) {
    const {x,z} = teeSpot(f,id);
    check(x,z,id);
  }
  assert.equal(f.sampleSurface(...f.pinPos),"green",h.nameSv);
  for (const [x,y,z] of routesFor(i+1)) {
    check(x,z,"route");
    assert.ok(Math.abs(f.sampleHeight(x,z)-y)<1,h.nameSv);
    assert.ok(["green","fairway","tee"].includes(f.sampleSurface(x,z)),h.nameSv+" "+f.sampleSurface(x,z));
    const gap = {x:x*.48,z:z*.48};
    if (f.sampleSurface(gap.x,gap.z)==="water") {
      const drop=juniorRecovery(f,gap,teeSpot(f,"white"));
      check(drop.x,drop.z,"rescue");
    }
  }
  const stops = i ? h.waypoints : [h.teePos,h.waypoints[2],h.greenPos];
  for (const [j,[x,z]] of stops.entries()) {
    check(x,z,"waypoint");
    if (j) {
      const [u,v] = stops[j-1];
      assert.ok(Math.hypot(x-u,z-v)<210,h.nameSv);
      // Large plateaus extend past the midpoint. Measure the continuous
      // gap on the whole line, regardless of which end it sits at.
      const meters = Math.ceil(Math.hypot(x-u,z-v));
      let span=0, widest=0;
      for(let m=1;m<meters;m++) {
        const a=m/meters;
        span=f.sampleSurface(u+(x-u)*a,v+(z-v)*a)==="water" ? span+1 : 0;
        widest=Math.max(span,widest);
      }
      assert.ok(widest>=6,h.nameSv+" gap "+widest);
    }
  }
  assert.ok(islandsFor(i+1).length>=8);
}
console.log("Sky Islands 18 holes, par 72, 90 tee placements and 36 targets OK");

// Both forked routes need a playable second landing. The long finishing
// carry can bypass the left chain's last stop.
for(const [n,x,z] of [[12,54,-291],[18,55,-341]]) {
  const h=SKY_HOLES[n-1];
  const f=new CourseField(h,"magic-golf");
  assert.equal(f.sampleSurface(x,z),"fairway");
  assert.ok(f.sampleHeight(x,z)>=48);
  const [u,,v]=routesFor(n)[1];
  assert.ok(Math.hypot(u-x,v-z)<180);
  const [gx,gz]=n===18?h.greenPos:h.waypoints.at(-2);
  assert.ok(Math.hypot(gx-x,gz-z)<190);
}
for (const n of [6,14]) {
  const [x,z,rx,rz]=islandsFor(n)[1];
  assert.ok(rx>=50 && rz>=90);
  const f=new CourseField(SKY_HOLES[n-1],"magic-golf");
  for(let dz=-75;dz<=75;dz++) assert.ok(f.sampleHeight(x,z+dz)>=48);
}
