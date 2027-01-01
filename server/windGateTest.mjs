import assert from "node:assert/strict";
import { registerHooks } from "node:module";
registerHooks({
  resolve(id, context, next) {
    return next(id.startsWith(".") && !/\.\w+$/.test(id) ? id + ".ts" : id, context);
  },
});
const { SKY_HOLES, shelfSupports, SKY_ROUTES, onRouteLabel } = await import("../src/modes/fantasy/course/skyIslands.ts");
const { CourseField } = await import("../src/modes/fantasy/course/courseTerrain.ts");
const { teeSpot, TEE_IDS } = await import("../src/modes/fantasy/course/courseTees.ts");
const field = new CourseField(SKY_HOLES[0], "magic-golf");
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
