// Swingworld HQ (hq.ts, hqSocket.ts, hqHole.ts): the link between the game and the Unreal program,
// and the hole that goes over it. Unreal itself is played here by a WebSocket client.
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { registerHooks } from "node:module";
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

registerHooks({
  resolve(id, context, next) {
    return next(id.startsWith(".") && !/\.\w+$/.test(id) ? id + ".ts" : id, context);
  },
});
const { HqBridge, findHqProgram, hqOriginAllowed, localWebUrl } = await import("./hq.ts");
const { buildHqHole, HQ_PLANTS, HQ_PLANT_FLOATS } = await import("../src/modes/fantasy/course/hq/hqHole.ts");
const { CourseField } = await import("../src/modes/fantasy/course/courseTerrain.ts");
const { planTrees } = await import("../src/modes/fantasy/course/treePlan.ts");

const { TEE_IDS } = await import("../src/modes/fantasy/course/courseTees.ts");
const { resolveTee } = await import("../src/modes/fantasy/course/roundSetup.ts");
const { smartAimHeading } = await import("../src/modes/fantasy/course/smartAim.ts");
const { juniorRecovery } = await import("../src/modes/fantasy/course/juniorPace.ts");
// ---- the hole ----
const sun = { x: 0.5, y: 0.6, z: 0.4 };
for (const [file, name, id] of [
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
]) {
  const holes = (await import(`../src/modes/fantasy/course/${file}.ts`))[name];
  for (const hole of holes) {
    const field = new CourseField(hole, id);
    const at = `${id} ${hole.holeNumber}`;
    const start = {x:hole.teePos[0],z:hole.teePos[1]};
    for (const miss of [{x:field.bounds.maxX,z:start.z}, {x:start.x,z:field.bounds.minZ},
      ...(hole.waterHazards ?? [])]) {
      const safe = juniorRecovery(field,miss,start);
      assert.ok(Number.isFinite(safe.x+safe.z),at);
      assert.notEqual(field.sampleSurface(safe.x,safe.z),"water",at+" junior recovery");
      assert.ok(safe.x>field.bounds.minX+4 && safe.x<field.bounds.maxX-4 &&
        safe.z>field.bounds.minZ+4 && safe.z<field.bounds.maxZ-4,at+" junior recovery bounds");
    }
    const starts = [
      ...TEE_IDS.map(tee => resolveTee(field, tee, 1).spot),
      ...[3, 4, 5].map(level => resolveTee(field, "auto", level).spot),
    ];
    const packet = buildHqHole(field, `${at}/å`, { autumn: true, timeOfDay: "day", sun, surfaceRes: 128 });
    if (id === "autumn-ridge" && hole.holeNumber === 1) {
      // The collision forest continues past the grid. An independent
      // ornamental forest used to leave those trunks invisible.
      const opts = { autumn: true, timeOfDay: "day", sun, surfaceRes: 128 };
      const tree = { x: field.bounds.minX - 18, z: field.bounds.minZ + 11, height: 24, crownRadius: 4, conifer: true };
      const collisionTrees = [tree];
      const measured = buildHqHole(field, at, { ...opts, collisionTrees });
      const length = new DataView(measured).getUint32(4, true);
      const header = JSON.parse(Buffer.from(measured, 8, length).toString("utf8"));
      assert.equal(header.apron.measured, true);
      const spec = header.blobs.plants;
      const data = new Float32Array(measured, 8 + length + spec.at, spec.count);
      assert.equal(header.collisionRadii.length, spec.count / HQ_PLANT_FLOATS);
      let matches = 0;
      for (let k = 0; k < data.length; k += HQ_PLANT_FLOATS) {
        if (Math.hypot(data[k + 1] - tree.x, data[k + 3] - tree.z) > 0.001) continue;
        assert.equal(HQ_PLANTS[data[k]], "spruce");
        assert.equal(data[k + 4], tree.height);
        assert.equal(header.collisionRadii[k / HQ_PLANT_FLOATS], tree.crownRadius);
        assert.ok(Math.abs(data[k + 2] - field.sampleHeight(tree.x, tree.z)) < 0.001);
        matches++;
      }
      assert.equal(matches, 1);
      const trial = buildHqHole(field, at, { ...opts, autumn: false, summerStudy: true, collisionTrees });
      const trialHead = JSON.parse(Buffer.from(trial, 8, new DataView(trial).getUint32(4, true)).toString("utf8"));
      assert.equal(trialHead.summerStudy, true);
      assert.equal(trialHead.autumn, false);
      assert.equal(trialHead.apron.measured, true);
      assert.equal(header.blobs.woodland, undefined);
      const mask = trialHead.blobs.woodland;
      const res = opts.surfaceRes;
      assert.equal(mask.count, Math.ceil(res * res / 8));
      const bits = new Uint8Array(trial, 8 + new DataView(trial).getUint32(4, true) + mask.at, mask.count);
      const metrics = {};
      let safe = 0;
      const { minX, minZ, maxX, maxZ } = field.bounds;
      for (let cell = 0; cell < res * res; cell++) {
        const x = minX + ((cell % res + 0.5) / res) * (maxX - minX);
        const z = minZ + ((Math.floor(cell / res) + 0.5) / res) * (maxZ - minZ);
        field.surfaceMetrics(x, z, metrics);
        const ok = metrics.greenNorm >= 4.5 && metrics.bunkerNorm >= 2.8 && metrics.fairwaySd >= 3.5 && metrics.teeSd >= 4;
        assert.equal(Boolean(bits[cell >> 3] & (1 << (cell & 7))), ok);
        if (ok) safe++;
      }
      assert.ok(safe > 0 && safe < res * res);
      for (const style of [{ cartoon: true }, { block: true }]) {
        const base = { ...opts, ...style, autumn: false };
        assert.ok(Buffer.from(buildHqHole(field, at, base)).equals(
          Buffer.from(buildHqHole(field, at, { ...base, collisionTrees, summerStudy: true }))),
          "summer study must not change stylized packets");
      }
      for (const style of [{ cartoon: true }, { block: true }, { autumn: false }]) {
        const base = { ...opts, ...style };
        assert.ok(Buffer.from(buildHqHole(field, at, base)).equals(
          Buffer.from(buildHqHole(field, at, { ...base, collisionTrees }))), "reference placement leaked into another style");
      }
    }
    const view = new DataView(packet);
    assert.equal(Buffer.from(packet, 0, 4).toString(), "SWHQ");
    const len = view.getUint32(4, true);
    assert.equal(len % 4, 0, `${at}: the arrays start on a whole number`);
    const head = JSON.parse(Buffer.from(packet, 8, len).toString("utf8"));
    assert.equal(head.key, `${at}/å`);
    const blob = (k) => {
      const b = head.blobs[k];
      return b.type === "u8" ? new Uint8Array(packet, 8 + len + b.at, b.count) : new Float32Array(packet, 8 + len + b.at, b.count);
    };
    const heights = blob("heights");
    assert.equal(heights.length, head.grid.nx * head.grid.nz);
    assert.ok(heights.every(Number.isFinite), `${at}: every height is a number`);
    // Mirror FHqHole::HeightAt and the symmetric marker test on the transmitted grid.
    const { nx, nz } = head.grid;
    function gridY(x, z) {
      const u = (x - head.rect.minX) * (nx - 1) / head.rect.width;
      const v = (z - head.rect.minZ) * (nz - 1) / head.rect.depth;
      const i = Math.floor(u), j = Math.floor(v);
      const row = k => heights[k*nx+i]*(1-u+i) + heights[k*nx+i+1]*(u-i);
      return row(j)*(1-v+j) + row(j+1)*(v-j);
    }
    for (const {x,z} of starts) {
      const heading = smartAimHeading(field, x, z, hole.par);
      const c = Math.cos(heading), s = Math.sin(heading);
      assert.ok([2.15,1.85,1.55,1.25].some(w => [-w,w].every(d => {
        const y = gridY(x + .25*s + c*d, z - .25*c + s*d);
        return y > head.waterLevel && Math.abs(y - gridY(x,z)) <= .24;
      })), at + " missing paired tee markers at " + x + ", " + z);
    }
    // a spot read off the grid is where the ball rolls
    let worst = 0;
    for (let k = 0; k < 200; k++) {
      const i = Math.floor((k * 7919) % head.grid.nx);
      const j = Math.floor((k * 104729) % head.grid.nz);
      const x = head.rect.minX + (i / (head.grid.nx - 1)) * head.rect.width;
      const z = head.rect.minZ + (j / (head.grid.nz - 1)) * head.rect.depth;
      worst = Math.max(worst, Math.abs(field.sampleHeight(x, z) - heights[j * head.grid.nx + i]));
    }
    assert.ok(worst < 1e-3, `${at}: the ground is ${worst} m off`);
    const a = blob("surfaceA");
    assert.equal(a.length, 128 * 128 * 4);
    const texel = ([x, z]) => (Math.floor(((z - head.rect.minZ) / head.rect.depth) * 128) * 128 + Math.floor(((x - head.rect.minX) / head.rect.width) * 128)) * 4;
    assert.ok(a[texel(field.pinPos) + 1] <= 115, `${at}: the pin stands on the green in the surface map`);
    const land = blob("apron");
    assert.equal(land.length, head.apron.around * head.apron.rings * 3);
    assert.ok(land.every(Number.isFinite));
    for (let k = 0; k < head.apron.around; k++) assert.ok(Math.abs(land[k * 3 + 1] - field.sampleHeight(land[k * 3], land[k * 3 + 2])) < 1e-3, `${at}: the land beyond starts at the edge`);
    // every tree a ball can meet is sent, where it stands and as tall as it is
    const plants = blob("plants");
    assert.equal(plants.length % HQ_PLANT_FLOATS, 0);
    assert.ok(plants.every(Number.isFinite), `${at}: every plant's numbers are numbers`);
    const sent = new Set();
    for (let k = 0; k < plants.length; k += HQ_PLANT_FLOATS) {
      assert.ok(plants[k] >= 0 && plants[k] < HQ_PLANTS.length);
      assert.ok(plants[k + 4] > 0.3 && plants[k + 4] < 90, `${at}: a plant ${plants[k + 4]} m tall`);
      sent.add(`${plants[k + 1].toFixed(2)},${plants[k + 3].toFixed(2)},${plants[k + 4].toFixed(1)}`);
    }
    for (const st of head.strategicTrees ?? []) sent.add(`${Math.fround(st.x).toFixed(2)},${Math.fround(st.z).toFixed(2)},${Math.fround(st.height).toFixed(1)}`);
    for (const t of planTrees(field).obstacles) assert.ok(sent.has(`${Math.fround(t.x).toFixed(2)},${Math.fround(t.z).toFixed(2)},${Math.fround(t.height).toFixed(1)}`), `${at}: a tree at ${t.x}, ${t.z} is not drawn`);
  }
}
console.log("Hål för HQ OK: 252 hål (alla 14 banor)");

// ---- what is there to start ----
const root = mkdtempSync(path.join(tmpdir(), "hq-"));
assert.equal(findHqProgram(root, {}, "darwin"), null);
mkdirSync(path.join(root, "hq/Windows"), { recursive: true });
writeFileSync(path.join(root, "hq/Windows/SwingworldHQ.exe"), "");
assert.equal(findHqProgram(root, {}, "win32")?.kind, "packaged");
assert.equal(findHqProgram(root, {}, "darwin"), null);
assert.ok(hqOriginAllowed(undefined) && hqOriginAllowed("http://localhost:5173") && hqOriginAllowed("http://127.0.0.1:4173"));
assert.ok(!hqOriginAllowed("https://example.com") && !hqOriginAllowed("http://localhost.example.com") && !hqOriginAllowed("null"));

// ---- the link ----
let program = null;
const bridge = new HqBridge(0, () => program);
const server = createServer((req, res) => {
  if (!bridge.handle(req, res)) res.writeHead(404).end();
});
bridge.attach(server);
await new Promise((r) => server.listen(0, "127.0.0.1", r));
const { port } = server.address();
const base = `http://127.0.0.1:${port}`;
const open = async (role) => {
  const ws = new WebSocket(`ws://127.0.0.1:${port}/hq/link?role=${role}`);
  const heard = [];
  const waiting = [];
  ws.onmessage = (e) => {
    const m = JSON.parse(e.data);
    const w = waiting.shift();
    if (w) w(m);
    else heard.push(m);
  };
  await new Promise((ok, no) => ((ws.onopen = ok), (ws.onerror = no)));
  return {
    ws,
    say: (m) => ws.send(JSON.stringify(m)),
    next: () => (heard.length ? Promise.resolve(heard.shift()) : new Promise((r, no) => { waiting.push(r); setTimeout(() => no(new Error("nothing heard")), 3000).unref(); })),
  };
};
const get = async (p, o) => {
  const r = await fetch(base + p, o);
  return [r.status, r.headers.get("content-type")?.includes("json") ? await r.json() : Buffer.from(await r.arrayBuffer())];
};
assert.deepEqual((await get("/hq/status"))[1], { installed: false, running: false, connected: false, error: null });
assert.equal((await get("/hq/start", { method: "POST" }))[0], 404);
assert.equal((await get("/hq/status", { headers: { origin: "https://example.com" } }))[0], 403);
assert.equal((await get("/hq/hole"))[0], 404);

const game = await open("game");
assert.deepEqual(await game.next(), { type: "view", connected: false });
const view = await open("view");
assert.deepEqual(await game.next(), { type: "view", connected: true });
const hole = Buffer.alloc(3_000_000, 7);
await get("/hq/hole?key=a%2F1", { method: "POST", body: hole });
assert.deepEqual(await view.next(), { type: "hole", key: "a/1" });
assert.ok((await get("/hq/hole"))[1].equals(hole), "the hole comes out as it went in");
for (const type of ["built", "lit"]) {
  view.say({ type, key: "a/1" });
  assert.deepEqual(await game.next(), {type, key: "a/1"});
}
view.say({ type: "shown", key: "a/1" });
assert.deepEqual(await game.next(), { type: "shown", key: "a/1" });
for (const n of [1, 125, 126, 127, 4000, 65535, 70000]) {
  const m = { type: "frame", text: "å".repeat(n) };
  game.say(m);
  assert.deepEqual(await view.next(), m, `a message of ${n}`);
}
for (let i = 0; i < 300; i++) game.say({ i });
for (let i = 0; i < 300; i++) assert.equal((await view.next()).i, i);
// a second view that comes late is told of the hole at once
view.ws.close();
assert.deepEqual(await game.next(), { type: "view", connected: false });
const late = await open("view");
assert.deepEqual(await game.next(), { type: "view", connected: true });
assert.deepEqual(await late.next(), { type: "hole", key: "a/1" });
await get("/hq/stop", { method: "POST" });
assert.deepEqual(await late.next(), { type: "quit" });
late.ws.close();
assert.deepEqual(await game.next(), { type: "view", connected: false });

// ---- the program: started, stopped, and started anew while the last one is on its way out ----
program = { command: process.execPath, args: ["-e", "setTimeout(() => {}, 60000)", "--"], kind: "packaged" };
assert.equal((await get("/hq/start", { method: "POST" }))[1].running, true);
program = { command: process.execPath, args: ["-e", "process.exit(3)", "--"], kind: "packaged" };
await get("/hq/stop", { method: "POST" });
assert.equal((await get("/hq/start", { method: "POST" }))[1].ok, true);
const exit = await Promise.race([
  new Promise((r) => (game.ws.onmessage = (e) => r(JSON.parse(e.data)))),
  new Promise((_, no) => setTimeout(() => no(new Error("the second program never came")), 15000).unref()),
]);
assert.equal(exit.type, "exit");
assert.match(exit.error, /3/);
// ---- switch to the web browser: origin check, address check, browser opened, HQ closed after ----
{
  const opened = [];
  const sw = new HqBridge(0, () => null, (u) => opened.push(u));
  const swServer = createServer((req, res) => {
    if (!sw.handle(req, res)) res.writeHead(404).end();
  });
  await new Promise((r) => swServer.listen(0, "127.0.0.1", r));
  const swBase = `http://127.0.0.1:${swServer.address().port}`;
  const post = async (p, o = {}) => {
    const r = await fetch(swBase + p, { method: "POST", ...o });
    return [r.status, await r.json()];
  };
  assert.equal((await post("/hq/switch-to-web", { headers: { origin: "https://example.com" } }))[0], 403);
  assert.equal((await fetch(swBase + "/hq/switch-to-web")).status, 404, "only POST switches");
  for (const bad of ["https://example.com/", "file:///etc/passwd", "javascript:alert(1)", "http://localhost.example.com/", "not a url"]) {
    assert.equal((await post(`/hq/switch-to-web?url=${encodeURIComponent(bad)}`))[0], 400, `refused ${bad}`);
  }
  assert.equal(opened.length, 0, "nothing opened for refused requests");
  let [code, body] = await post("/hq/switch-to-web", { headers: { origin: "http://127.0.0.1:5173" } });
  assert.equal(code, 200);
  assert.equal(body.url, "http://localhost:5173/?graphics=web");
  [code, body] = await post(`/hq/switch-to-web?url=${encodeURIComponent("http://127.0.0.1:5173/?graphics=web")}`);
  assert.equal(code, 200);
  assert.deepEqual(opened, ["http://localhost:5173/?graphics=web", "http://127.0.0.1:5173/?graphics=web"]);
  assert.equal(localWebUrl("http://[::1]:5173/"), "http://[::1]:5173/");
  swServer.close();
  console.log("Växla till webbläsare OK");
}

bridge.dispose();
server.close();
console.log("HQ-länken OK");
process.exit(0);
