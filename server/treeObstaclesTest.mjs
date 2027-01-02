// Trees that stop a golf ball: the trunk is solid, the crown porous, a bush is flown through, and the
// same shot always ends the same way.
import assert from "node:assert/strict";
import { registerHooks } from "node:module";

registerHooks({
  resolve(id, context, next) {
    return next(id.startsWith(".") && !/\.\w+$/.test(id) ? id + ".ts" : id, context);
  },
});

const { TreeField, newTreeShot, treeShotSeed, BRANCH_PER_M } = await import("../src/modes/fantasy/course/treeObstacles.ts");

const H = 1 / 240;
const flat = () => 0;
const oak = { x: 0, z: -50, height: 16, crownRadius: 9, conifer: false };

/** Flies a ball in a straight line (no gravity: the trees are what is tested) until it has gone `far` metres or met a tree. */
function fly(field, start, vel0, seed, far = 120) {
  const pos = { ...start };
  const vel = { ...vel0 };
  const spin = { x: 300, y: 0, z: 0 };
  const shot = newTreeShot(seed);
  const hits = [];
  for (let t = 0; t < far / Math.hypot(vel0.x, vel0.y, vel0.z); t += H) {
    pos.x += vel.x * H;
    pos.y += vel.y * H;
    pos.z += vel.z * H;
    const hit = field.step(pos, vel, spin, shot, H);
    if (hit) {
      hits.push(hit);
      break;
    }
  }
  return { pos, vel, spin, hits, shot };
}

// Visual contacts on junior and ghost shots leave the ball untouched.
{
  const field = new TreeField([oak], flat);
  const ball = Object.freeze({x: 0, y: 1, z: -50});
  assert.equal(field.visualContact(ball), "trunk");
  assert.equal(field.visualContact({x: 2, y: 12, z: -50}), "branch");
  assert.equal(field.visualContact({x: 0, y: 20, z: -50}), null);
  assert.equal(field.visualContact({x: 40, y: 1, z: -50}), null);
}

// 1. The trunk is solid: a ball along the ground straight at it comes back off the bark
{
  const field = new TreeField([oak], flat);
  assert.equal(field.count, 1);
  const out = fly(field, { x: 0, y: 0.5, z: 0 }, { x: 0, y: 0, z: -60 }, 1);
  assert.deepEqual(out.hits, ["trunk"]);
  assert.ok(out.vel.z > 0, "it comes back the way it came");
  assert.ok(Math.abs(out.vel.z) < 60 * 0.5, "with less than half its pace");
  assert.ok(out.pos.z > -50 && out.pos.z < -49.5, "it is left just clear of the bark (" + out.pos.z + ")");
  assert.ok(Math.abs(out.spin.x) < 100, "most of its spin is gone");
  // a glancing blow turns it aside instead
  const glance = fly(field, { x: 0.25, y: 0.5, z: 0 }, { x: 0, y: 0, z: -60 }, 1);
  assert.deepEqual(glance.hits, ["trunk"]);
  assert.ok(glance.vel.x > 0, "glancing off the right of the trunk sends it right");
  // past the trunk by a metre along the ground: nothing in the way under the crown
  const past = fly(field, { x: 1.2, y: 0.5, z: 0 }, { x: 0, y: 0, z: -60 }, 1);
  assert.deepEqual(past.hits, [], "under the crown and beside the trunk there is nothing to meet");
  // a fast ball does not tunnel through a trunk between two steps
  const fast = fly(field, { x: 0, y: 0.5, z: 0 }, { x: 0, y: 0, z: -85 }, 1);
  assert.deepEqual(fast.hits, ["trunk"]);
}

// 2. The crown is porous: most balls flown through the middle of it meet a branch, a few get through
{
  const field = new TreeField([oak], flat);
  let branch = 0;
  let through = 0;
  const N = 400;
  for (let i = 0; i < N; i++) {
    const out = fly(field, { x: 0, y: 10.4, z: 0 }, { x: 0, y: 0, z: -50 }, treeShotSeed(i, 10.4, -50));
    if (out.hits[0] === "branch") {
      branch++;
      assert.ok(out.vel.y < -1, "a ball off a branch drops");
      assert.ok(Math.hypot(out.vel.x, out.vel.z) < 50 * 0.15, "with most of its pace gone");
    } else {
      through++;
    }
  }
  // 18 m of crown at 0.28 a metre: about 0.6 % get through; over the top of the crown far more do
  assert.ok(branch > N * 0.95, `through the middle of an oak nearly every ball is stopped (${branch}/${N})`);
  let edge = 0;
  for (let i = 0; i < N; i++) {
    // across the crown near its edge: about 3.5 m of leaves
    const out = fly(field, { x: 8.8, y: 10.4, z: 0 }, { x: 0, y: 0, z: -50 }, treeShotSeed(i, 8.8));
    if (out.hits.length === 0) edge++;
  }
  const expected = Math.exp(-BRANCH_PER_M * 2 * Math.sqrt(81 - 8.8 * 8.8));
  assert.ok(Math.abs(edge / N - expected) < 0.09, `the share that gets through the edge follows the metres of leaves (${(edge / N).toFixed(2)} vs ${expected.toFixed(2)})`);
  assert.ok(through < N * 0.05);
  // over the top: clear
  assert.deepEqual(fly(field, { x: 0, y: 17, z: 0 }, { x: 0, y: 0, z: -50 }, 5).hits, []);
}

// 3. The same shot ends the same way, every time; a different shot may not
{
  const field = new TreeField([oak], flat);
  const start = { x: 2, y: 9, z: 0 };
  const vel = { x: 0, y: 0, z: -45 };
  const seed = treeShotSeed(start.x, start.y, start.z, vel.x, vel.y, vel.z);
  const a = fly(field, start, vel, seed);
  const b = fly(field, start, vel, seed);
  assert.deepEqual(a.pos, b.pos);
  assert.deepEqual(a.vel, b.vel);
  assert.equal(treeShotSeed(1, 2, 3), treeShotSeed(1.0001, 2, 3), "the same shot to the millimetre has the same seed");
  assert.notEqual(treeShotSeed(1, 2, 3), treeShotSeed(1.01, 2, 3));
  const ends = new Set();
  for (let i = 0; i < 40; i++) ends.add(fly(field, start, vel, treeShotSeed(i)).pos.z.toFixed(2));
  assert.ok(ends.size > 8, "different shots meet their branches in different places");
}

// 4. A conifer is a cone down to the ground; a bush is not an obstacle; a tree met once lets the ball fall out
{
  const spruce = { x: 0, z: -50, height: 17, crownRadius: 3.5, conifer: true };
  const field = new TreeField([spruce, { x: 20, z: -50, height: 2, crownRadius: 1, conifer: false }], flat);
  assert.equal(field.count, 1, "a bush is not counted");
  let low = 0;
  let high = 0;
  for (let i = 0; i < 200; i++) {
    // 2.5 m off the trunk: inside the cone low down, outside it near the top
    if (fly(field, { x: 2.5, y: 3, z: 0 }, { x: 0, y: 0, z: -50 }, treeShotSeed(i, 3)).hits.length) low++;
    if (fly(field, { x: 2.5, y: 14, z: 0 }, { x: 0, y: 0, z: -50 }, treeShotSeed(i, 14)).hits.length) high++;
  }
  assert.ok(low > 100, "a spruce's lower branches are in the way (" + low + "/200)");
  assert.equal(high, 0, "near its top a spruce is narrow: 2.5 m off the trunk is clear air");
  assert.deepEqual(fly(field, { x: 20, y: 1, z: 0 }, { x: 0, y: 0, z: -50 }, 3).hits, [], "over a bush as if it were not there");

  // after a branch the ball falls out of that tree: nothing more happens to it there
  const one = new TreeField([oak], flat);
  const pos = { x: 0.9, y: 10.4, z: -42 };
  const vel = { x: 0, y: 0, z: -50 };
  const spin = { x: 0, y: 0, z: 0 };
  const shot = newTreeShot(77);
  let met = 0;
  for (let i = 0; i < 2000 && pos.y > 0; i++) {
    if (met > 0) vel.y -= 9.81 * H;
    pos.x += vel.x * H;
    pos.y += vel.y * H;
    pos.z += vel.z * H;
    const hit = one.step(pos, vel, spin, shot, H);
    if (hit === "branch") met++;
  }
  assert.equal(met, 1, "one branch per tree: the ball then drops out under it");
  assert.ok(Math.hypot(pos.x, pos.z + 50) < 9 + 6, "and comes down under the crown or just in front of it (" + Math.hypot(pos.x, pos.z + 50).toFixed(1) + " m from the trunk)");
}

console.log("treeObstaclesTest PASS (trunk, crown, same shot same end, conifer, bush, falling out)");

// Block look: a fast segment crosses a thin trunk even if neither endpoint is inside.
{
  const { BlockTreePieces } = await import("../src/modes/fantasy/course/blockTreePieces.ts");
  const { BoxGeometry, Group, InstancedMesh, Matrix4, MeshBasicMaterial, Vector3 } = await import("three");
  const pieces = new BlockTreePieces();
  const trunk = new InstancedMesh(new BoxGeometry(1, 7, 1),new MeshBasicMaterial(),2);
  new Group().add(trunk);
  trunk.setMatrixAt(0,new Matrix4().makeTranslation(0,3.5,0));
  trunk.setMatrixAt(1,new Matrix4().makeTranslation(5,3.5,0));
  pieces.add(trunk);
  pieces.beginArrival(new Vector3(0,0,45),0);
  assert(trunk.instanceMatrix.array[13]>25);
  pieces.arrive(4.65);
  assert.equal(trunk.instanceMatrix.array[13],3.5);
  pieces.beginArrival(new Vector3(0,0,45),0);
  pieces.arrive(1.25);
  assert(trunk.instanceMatrix.array[13]>3.5);
  const fire = (x,y) => pieces.cut(new Vector3(x,y,-4),new Vector3(x,y,4));
  assert.equal(fire(0,9),0);
  assert.equal(trunk.instanceMatrix.array[13],3.5,"an early shot restores the instance before collision");
  assert.equal(fire(0,2),1);
  assert.equal(fire(0,2),0);
  assert.ok(fire(0,6)>0);
  assert.equal(fire(5,2),1);
  pieces.dispose();
  assert.equal(trunk.parent.children.length,1);
  console.log("Block tree holes persist, stay local and reset on disposal");
}
