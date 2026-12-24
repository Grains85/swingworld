import assert from "node:assert/strict";
import { createServer, createConnection } from "node:net";
import { OpenConnectServer, extractJsonObjects, parseOpenConnectShot } from "./openConnect.ts";

function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

async function waitFor(predicate, timeoutMs = 3000, stepMs = 15) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    if (predicate()) return;
    await sleep(stepMs);
  }
  throw new Error("Timed out waiting for condition");
}

function connectClient(port) {
  return new Promise((resolve, reject) => {
    // responses: the acknowledgements (code 200), in order. playerInfo: the player messages (code 201).
    // arrivals: when each data chunk came in and how many JSON objects it held.
    const responses = [];
    const playerInfo = [];
    const arrivals = [];
    let buf = "";
    const socket = createConnection({ host: "127.0.0.1", port }, () => {
      resolve({ socket, responses, playerInfo, arrivals });
    });
    socket.setEncoding("utf8");
    socket.on("data", (chunk) => {
      buf += chunk;
      const { objects, rest } = extractJsonObjects(buf);
      buf = rest;
      arrivals.push({ at: Date.now(), objects: objects.length });
      for (const obj of objects) (obj.Code === 201 ? playerInfo : responses).push(obj);
    });
    socket.on("error", reject);
  });
}

// 0. Unit checks on extractJsonObjects & parseOpenConnectShot
{
  const { objects, rest } = extractJsonObjects("\uFEFF{\"a\":1}{\"b\":\"hello {world}\"}\n{\"c\":");
  assert.equal(objects.length, 2, "parses BOM + concatenated JSON objects");
  assert.deepEqual(objects[0], { a: 1 });
  assert.deepEqual(objects[1], { b: "hello {world}" });
  assert.equal(rest, '{"c":', "retains trailing partial chunk");

  const derived = parseOpenConnectShot({
    DeviceID: "SkyTrak",
    Units: "Meters",
    ShotNumber: 7,
    BallData: { Speed: 140, VLA: 14, HLA: 1.5, TotalSpin: 3000, SpinAxis: 10, CarryDistance: 185 },
  });
  assert.ok(derived, "derives spin components from TotalSpin + SpinAxis");
  assert.ok(Math.abs(derived.backSpinRpm - 3000 * Math.cos((10 * Math.PI) / 180)) < 1);
  assert.ok(Math.abs(derived.sideSpinRpm - 3000 * Math.sin((10 * Math.PI) / 180)) < 1);
  assert.equal(derived.carryDistanceM, 185);
}

// 1-3. Live TCP tests: heartbeat, chunked/concatenated frames, full ProTee VX shot, dedup
{
  const shots = [];
  const readyEvents = [];
  const findingEvents = [];
  const logs = [];

  const server = new OpenConnectServer({
    host: "127.0.0.1",
    port: 0,
    onShot: (shot) => shots.push(shot),
    onBallReady: (info) => readyEvents.push(info),
    onBallFinding: (info) => findingEvents.push(info),
    logger: (line) => logs.push(line),
  });
  server.start();
  await waitFor(() => server.getStatus().listening);
  const { port } = server.getStatus();
  assert.ok(port > 0, "bound to ephemeral port");

  const { socket, responses, playerInfo, arrivals } = await connectClient(port);

  // Test 1: ProTee VX heartbeat + ball detected
  socket.write(
    JSON.stringify({
      DeviceID: "ProTee VX",
      Units: "Yards",
      APIversion: "1",
      ShotDataOptions: {
        ContainsBallData: false,
        ContainsClubData: false,
        LaunchMonitorIsReady: true,
        LaunchMonitorBallDetected: true,
        IsHeartBeat: true,
      },
    }),
  );
  await waitFor(() => responses.length >= 1);
  assert.equal(responses[0].Code, 200);
  assert.equal(responses[0].Player.Handed, "RH");
  assert.ok(responses[0].Player.DistanceToTarget > 0, "every reply carries a DistanceToTarget above zero");
  // the player message follows the first acknowledgement, once, in a packet of its own
  await waitFor(() => playerInfo.length >= 1);
  assert.equal(playerInfo[0].Message, "GSPro Player Information");
  assert.equal(playerInfo[0].Player.Handed, "RH");
  assert.ok(Number.isInteger(playerInfo[0].Player.DistanceToTarget) && playerInfo[0].Player.DistanceToTarget > 0);
  assert.equal(readyEvents.length, 1, "ball_ready callback fired");
  assert.equal(readyEvents[0].deviceId, "ProTee VX");
  const st1 = server.getStatus();
  assert.deepEqual(st1.connectedDevices, ["ProTee VX"]);
  assert.equal(st1.ballDetected, true);
  assert.equal(st1.ready, true);

  // Test 2: Chunked JSON split mid-object + concatenated JSON in one write
  const hb1 = JSON.stringify({
    DeviceID: "ProTee VX",
    ShotDataOptions: { IsHeartBeat: true, LaunchMonitorIsReady: true, LaunchMonitorBallDetected: false },
  });
  const hb2 = JSON.stringify({
    DeviceID: "ProTee VX",
    ShotDataOptions: { IsHeartBeat: true, LaunchMonitorIsReady: true, LaunchMonitorBallDetected: true },
  });
  const splitIdx = Math.floor(hb1.length / 2);
  socket.write("\uFEFF" + hb1.slice(0, splitIdx));
  await sleep(25);
  // Write second half of hb1 concatenated directly with hb2
  socket.write(hb1.slice(splitIdx) + hb2);
  await waitFor(() => responses.length >= 3);
  assert.equal(responses[1].Code, 200);
  assert.equal(responses[2].Code, 200);
  assert.equal(findingEvents.length, 1, "ballFinding fired on transition to false");
  assert.equal(readyEvents.length, 2, "ballReady fired again on transition back to true");

  // Test 3: Full ProTee VX shot (BallData + ClubData)
  const shotPayload = {
    DeviceID: "ProTee VX",
    Units: "Yards",
    ShotNumber: 42,
    APIversion: "1",
    BallData: {
      Speed: 162.4,
      SpinAxis: -3.5,
      TotalSpin: 2650,
      BackSpin: 2645,
      SideSpin: -162,
      HLA: -1.8,
      VLA: 12.4,
      CarryDistance: 278,
    },
    ClubData: {
      Speed: 112.1,
      AngleOfAttack: 2.3,
      FaceToTarget: -0.9,
      Lie: 0.5,
      Loft: 11.2,
      Path: 1.4,
    },
    ShotDataOptions: {
      ContainsBallData: true,
      ContainsClubData: true,
      LaunchMonitorIsReady: true,
      LaunchMonitorBallDetected: true,
      IsHeartBeat: false,
    },
  };
  socket.write(JSON.stringify(shotPayload));
  await waitFor(() => responses.length >= 4 && shots.length >= 1);
  assert.equal(responses[3].Code, 200);
  assert.equal(responses[3].Message, "Shot received successfully");

  const s = shots[0];
  assert.equal(s.deviceId, "ProTee VX");
  assert.equal(s.shotNumber, 42);
  assert.equal(s.ballSpeedMph, 162.4);
  assert.equal(s.vlaDeg, 12.4);
  assert.equal(s.hlaDeg, -1.8);
  assert.equal(s.backSpinRpm, 2645);
  assert.equal(s.sideSpinRpm, -162);
  assert.equal(s.totalSpinRpm, 2650);
  assert.equal(s.spinAxisDeg, -3.5);
  assert.equal(s.clubSpeedMph, 112.1);
  assert.equal(s.clubPathDeg, 1.4);
  assert.equal(s.faceAngleDeg, -0.9);
  assert.equal(s.attackAngleDeg, 2.3);
  assert.ok(Math.abs(s.carryDistanceM - 278 * 0.9144) < 0.01);
  assert.equal(server.getStatus().shotCount, 1);
  assert.equal(server.getStatus().ballDetected, false, "ballDetected cleared after shot");

  // Duplicate ShotNumber on same connection should be ignored (still returns 200)
  socket.write(JSON.stringify(shotPayload));
  await waitFor(() => responses.length >= 5);
  assert.equal(responses[4].Code, 200);
  await sleep(30);
  assert.equal(shots.length, 1, "duplicate ShotNumber ignored");
  assert.equal(server.getStatus().shotCount, 1);

  assert.equal(playerInfo.length, 1, "the player message is sent once per connection");
  assert.ok(arrivals.every((a) => a.objects <= 1), "never two replies in one packet");
  for (let i = 1; i < arrivals.length; i++) {
    assert.ok(arrivals[i].at - arrivals[i - 1].at >= 50, "replies are spaced out (" + (arrivals[i].at - arrivals[i - 1].at) + " ms)");
  }

  // The link drops and the launch monitor sends the same shot again on a new connection: not played twice
  socket.destroy();
  const second = await connectClient(port);
  second.socket.write(JSON.stringify(shotPayload));
  await waitFor(() => second.responses.length >= 1);
  assert.equal(second.responses[0].Code, 200, "a resend is still acknowledged");
  await sleep(30);
  assert.equal(shots.length, 1, "a shot resent on a new connection is not played again");
  // ... but a new swing that happens to carry the same number (a restarted launch monitor) is played
  second.socket.write(JSON.stringify({ ...shotPayload, BallData: { ...shotPayload.BallData, Speed: 98.6, VLA: 21.2 } }));
  await waitFor(() => shots.length >= 2 || second.responses.length >= 2);
  await sleep(30);
  assert.equal(shots.length, 1, "same number on the same connection is still one shot");
  second.socket.destroy();
  const third = await connectClient(port);
  third.socket.write(JSON.stringify({ ...shotPayload, BallData: { ...shotPayload.BallData, Speed: 98.6, VLA: 21.2 } }));
  await waitFor(() => shots.length >= 2);
  assert.equal(shots[1].ballSpeedMph, 98.6, "a different ball with a reused number is a new shot");
  third.socket.destroy();

  await server.stop();
}

// 4. EADDRINUSE graceful fallback & automatic recovery
{
  const blocker = createServer();
  await new Promise((resolve) => blocker.listen(0, "127.0.0.1", resolve));
  const busyPort = blocker.address().port;

  const logs = [];
  const server = new OpenConnectServer({
    host: "127.0.0.1",
    port: busyPort,
    retryIntervalMs: 60,
    logger: (line) => logs.push(line),
  });
  server.start();

  await waitFor(() => server.getStatus().reason === "port_in_use");
  assert.equal(server.getStatus().listening, false);
  assert.ok(
    logs.some((l) => l.includes("upptagen av GSPro")),
    "logged clean Swedish EADDRINUSE fallback message",
  );

  // Release port and verify automatic recovery
  await new Promise((resolve) => blocker.close(resolve));
  await waitFor(() => server.getStatus().listening === true, 3000);
  assert.equal(server.getStatus().reason, null);

  // Verify live connection works after recovery
  const { socket, responses } = await connectClient(busyPort);
  socket.write(JSON.stringify({ DeviceID: "Uneekor EYE XO", ShotDataOptions: { IsHeartBeat: true } }));
  await waitFor(() => responses.length >= 1);
  assert.equal(responses[0].Code, 200);
  assert.deepEqual(server.getStatus().connectedDevices, ["Uneekor Eye XO"]);

  socket.destroy();
  await server.stop();
}

// 5. Honest connection status (0 clients -> connected: false; connect -> 1; disconnect -> 0) & reset()
{
  const server = new OpenConnectServer({ host: "127.0.0.1", port: 0, logger: () => {} });
  server.start();
  await waitFor(() => server.getStatus().listening);
  const port = server.getStatus().port;

  // 0 clients connected must report connected: false / waiting state
  const idle = server.getStatus();
  assert.equal(idle.listening, true);
  assert.equal(idle.connected, false, "0 clients must not report connected");
  assert.equal(idle.clients, 0);
  assert.deepEqual(idle.connectedDevices, []);

  // Connect TCP client -> connected: true, clients: 1
  const c1 = await connectClient(port);
  await waitFor(() => server.getStatus().clients === 1);
  assert.equal(server.getStatus().connected, true);
  assert.equal(server.getStatus().clients, 1);

  c1.socket.write(JSON.stringify({ DeviceID: "ProTee VX", ShotDataOptions: { IsHeartBeat: true } }));
  await waitFor(() => c1.responses.length >= 1);
  assert.ok(server.getStatus().lastHeartbeatAt > 0, "heartbeat timestamp recorded");

  // Disconnect -> returns to connected: false, clients: 0
  c1.socket.destroy();
  await waitFor(() => server.getStatus().clients === 0);
  assert.equal(server.getStatus().connected, false);
  assert.equal(server.getStatus().clients, 0);

  // Connect a stale client, then reset() -> drops stale socket & cleanly accepts a new client
  const stale = await connectClient(port);
  await waitFor(() => server.getStatus().clients === 1);
  let staleClosed = false;
  stale.socket.on("close", () => { staleClosed = true; });

  const afterReset = await server.reset();
  assert.equal(afterReset.listening, true, "listening after reset");
  assert.equal(afterReset.connected, false, "no clients after reset");
  assert.equal(afterReset.clients, 0);
  await waitFor(() => staleClosed, 2000);

  // Reconnect fresh client after reset on the bound port
  const newPort = server.getStatus().port;
  const fresh = await connectClient(newPort);
  await waitFor(() => server.getStatus().clients === 1);
  fresh.socket.write(JSON.stringify({ DeviceID: "ProTee VX", ShotDataOptions: { IsHeartBeat: true } }));
  await waitFor(() => fresh.responses.length >= 1);
  assert.equal(fresh.responses[0].Code, 200);
  assert.equal(server.getStatus().connected, true);
  assert.deepEqual(server.getStatus().connectedDevices, ["ProTee VX"]);

  fresh.socket.destroy();
  await server.stop();
}

console.log("openConnectTest PASS (BOM/chunking, ProTee VX heartbeat & shot, dedup, resend on a new link, player message, reply spacing, EADDRINUSE recovery, honest status & reset)");
