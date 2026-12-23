import assert from "node:assert/strict";
import { createServer, createConnection } from "node:net";
import {
  OpenConnectServer,
  extractJsonObjects,
  parseOpenConnectShot,
  recognizeDeviceName,
} from "./openConnect.ts";
import { E6ConnectServer, parseE6Shot } from "./e6Connect.ts";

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
    const responses = [];
    let buf = "";
    const socket = createConnection({ host: "127.0.0.1", port }, () => {
      resolve({ socket, responses });
    });
    socket.setEncoding("utf8");
    socket.on("data", (chunk) => {
      buf += chunk;
      const { objects, rest } = extractJsonObjects(buf);
      buf = rest;
      responses.push(...objects);
    });
    socket.on("error", reject);
  });
}

// 1. Device recognition catalog
{
  const cases = [
    ["ProTee VX", "ProTee VX"],
    ["PROTEE_VX_01", "ProTee VX"],
    ["Uneekor EYE XO", "Uneekor Eye XO"],
    ["Uneekor EyeXO2", "Uneekor Eye XO2"],
    ["UNEEKOR EYE MINI", "Uneekor Eye Mini"],
    ["Eye Mini Lite", "Uneekor Eye Mini Lite"],
    ["Uneekor QED", "Uneekor QED"],
    ["Bushnell Launch Pro", "Foresight GC3 / BLP"],
    ["GC3 Connector", "Foresight GC3 / BLP"],
    ["Foresight GCQuad", "Foresight GCQuad"],
    ["GCHawk", "Foresight GCHawk"],
    ["FlightScope Mevo+", "FlightScope Mevo+"],
    ["FlightScope X3", "FlightScope X3"],
    ["Garmin Approach R10", "Garmin Approach R10"],
    ["R50", "Garmin Approach R50"],
    ["SkyTrak+", "SkyTrak+"],
    ["SkyTrak", "SkyTrak"],
    ["Rapsodo MLM2PRO", "Rapsodo MLM2PRO"],
    ["Square Golf Connector", "Square Golf"],
    ["TrackMan 4", "TrackMan"],
    ["TruGolf Apogee", "TruGolf Apogee"],
    ["Full Swing KIT", "Full Swing KIT"],
    ["Custom DIY Radar", "Custom DIY Radar"],
    ["", "Open Connect"],
  ];
  for (const [raw, expected] of cases) {
    assert.equal(recognizeDeviceName(raw), expected, `recognizeDeviceName("${raw}")`);
  }
}

// 2. Multi-vendor Open Connect payload normalization (alternate casing, m/s & km/h units, spin derivation)
{
  // Lowercase & alternate keys (LaunchAngle/LaunchDirection, m/s speed unit)
  const metricShot = parseOpenConnectShot({
    deviceId: "Garmin R10 Bridge",
    Units: "Meters",
    SpeedUnits: "m/s",
    shotNumber: 3,
    ballData: {
      ballSpeed: 60, // m/s -> ~134.22 mph
      launchAngle: 15.2,
      launchDirection: -2.1,
      backSpin: 4800,
      sideSpin: -450,
      carryDistance: 170,
    },
    clubData: {
      clubHeadSpeed: 42, // m/s -> ~93.95 mph
      clubPath: 1.5,
      faceAngle: -0.8,
      attackAngle: -3.2,
    },
  });
  assert.ok(metricShot, "parses lowercase + m/s shot");
  assert.equal(metricShot.deviceId, "Garmin Approach R10");
  assert.ok(Math.abs(metricShot.ballSpeedMph - 60 * 2.23693629) < 0.05);
  assert.ok(Math.abs(metricShot.clubSpeedMph - 42 * 2.23693629) < 0.05);
  assert.equal(metricShot.vlaDeg, 15.2);
  assert.equal(metricShot.hlaDeg, -2.1);
  assert.equal(metricShot.carryDistanceM, 170);
  assert.ok(metricShot.totalSpinRpm > 4800, "derives TotalSpin from BackSpin + SideSpin");
  assert.ok(metricShot.spinAxisDeg < 0, "derives negative SpinAxis from negative SideSpin");

  // km/h speed unit + TotalSpin/SpinAxis derivation (Square Golf)
  const kphShot = parseOpenConnectShot({
    DeviceID: "Square Golf",
    SpeedUnit: "km/h",
    BallData: {
      Speed: 200, // km/h -> ~124.27 mph
      VLA: 18,
      HLA: 0.5,
      TotalSpin: 6000,
      SpinAxis: 8,
    },
  });
  assert.ok(kphShot, "parses km/h Square Golf shot");
  assert.equal(kphShot.deviceId, "Square Golf");
  assert.ok(Math.abs(kphShot.ballSpeedMph - 200 * 0.62137119) < 0.05);
  assert.ok(Math.abs(kphShot.backSpinRpm - 6000 * Math.cos((8 * Math.PI) / 180)) < 1);
  assert.ok(Math.abs(kphShot.sideSpinRpm - 6000 * Math.sin((8 * Math.PI) / 180)) < 1);
}

// 3. Multi-vendor Open Connect TCP live shots (Foresight BLP, SkyTrak+, concatenated frames)
{
  const shots = [];
  const server = new OpenConnectServer({
    host: "127.0.0.1",
    port: 0,
    onShot: (s) => shots.push(s),
    logger: () => {},
  });
  server.start();
  await waitFor(() => server.getStatus().listening);
  const { port } = server.getStatus();

  const c1 = await connectClient(port);
  const c2 = await connectClient(port);

  // Concatenated BLP heartbeat + shot with no newline
  const blpHb = JSON.stringify({
    DeviceID: "Bushnell Launch Pro",
    ShotDataOptions: { IsHeartBeat: true, LaunchMonitorIsReady: true },
  });
  const blpShot = JSON.stringify({
    DeviceID: "Bushnell Launch Pro",
    ShotNumber: 1,
    BallData: { Speed: 151.5, VLA: 13.1, HLA: -1.2, TotalSpin: 2900, SpinAxis: -4 },
    ShotDataOptions: { ContainsBallData: true },
  });
  c1.socket.write(blpHb + blpShot);

  // SkyTrak+ shot without ShotDataOptions (inferred ball data)
  c2.socket.write(
    JSON.stringify({
      DeviceID: "SkyTrak+",
      ShotNumber: 1,
      BallData: { Speed: 138, VLA: 16.5, HLA: 2.0, BackSpin: 5200, SideSpin: 300 },
    }) + "\n",
  );

  await waitFor(() => shots.length === 2);
  const devices = server.getStatus().connectedDevices;
  assert.ok(devices.includes("Foresight GC3 / BLP"));
  assert.ok(devices.includes("SkyTrak+"));
  assert.equal(shots.find((s) => s.deviceId === "Foresight GC3 / BLP")?.ballSpeedMph, 151.5);
  assert.equal(shots.find((s) => s.deviceId === "SkyTrak+")?.ballSpeedMph, 138);

  c1.socket.destroy();
  c2.socket.destroy();
  await server.stop();
}

// 4. Native E6 Connect TCP protocol listener (handshake, BallReady, SetBallData, status, reset, EADDRINUSE)
{
  const shots = [];
  const readyEvents = [];
  const server = new E6ConnectServer({
    host: "127.0.0.1",
    port: 0,
    onShot: (s) => shots.push(s),
    onBallReady: (i) => readyEvents.push(i),
    logger: () => {},
  });
  server.start();
  await waitFor(() => server.getStatus().listening);
  const { port } = server.getStatus();

  assert.equal(server.getStatus().connected, false);
  assert.equal(server.getStatus().clients, 0);

  const client = await connectClient(port);
  await waitFor(() => server.getStatus().clients === 1);
  assert.equal(server.getStatus().connected, true);

  // Handshake from Garmin Approach R10
  client.socket.write(JSON.stringify({ Type: "Handshake", DeviceName: "Garmin Approach R10" }) + "\n");
  await waitFor(() => client.responses.length >= 1);
  assert.equal(client.responses[0].Type, "Handshake");
  assert.equal(client.responses[0].Status, "Success");
  assert.deepEqual(server.getStatus().connectedDevices, ["Garmin Approach R10"]);

  // BallReady status
  client.socket.write(JSON.stringify({ Type: "SimStatus", BallReady: true, Ready: true }) + "\n");
  await waitFor(() => client.responses.length >= 2 && readyEvents.length === 1);
  assert.equal(server.getStatus().ballDetected, true);

  // SetBallData shot
  client.socket.write(
    JSON.stringify({
      Type: "SetBallData",
      ShotNumber: 5,
      BallData: {
        BallSpeed: 145.2,
        LaunchAngle: 14.8,
        LaunchDirection: -1.6,
        TotalSpin: 3200,
        SpinAxis: -6,
        CarryDistance: 230,
      },
      ClubData: {
        ClubHeadSpeed: 99.4,
        ClubPath: 1.2,
        FaceAngle: -0.5,
      },
    }) + "\n",
  );
  await waitFor(() => shots.length === 1 && client.responses.length >= 3);
  assert.equal(client.responses[2].Type, "ACK");
  assert.equal(shots[0].deviceId, "Garmin Approach R10");
  assert.equal(shots[0].ballSpeedMph, 145.2);
  assert.equal(shots[0].vlaDeg, 14.8);
  assert.equal(shots[0].hlaDeg, -1.6);
  assert.equal(shots[0].clubSpeedMph, 99.4);
  assert.equal(server.getStatus().shotCount, 1);
  assert.equal(server.getStatus().ballDetected, false);

  // Flat FlightScope Mevo+ E6 payload unit test
  const flatShot = parseE6Shot({
    Type: "SetBallData",
    DeviceName: "FlightScope Mevo+",
    BallSpeed: 132,
    VLA: 17.5,
    HLA: 0.8,
    BackSpin: 6100,
    SideSpin: 250,
  });
  assert.ok(flatShot);
  assert.equal(flatShot.deviceId, "FlightScope Mevo+");
  assert.equal(flatShot.ballSpeedMph, 132);

  // reset() drops existing client & rebinds cleanly
  let closed = false;
  client.socket.on("close", () => { closed = true; });
  const afterReset = await server.reset();
  assert.equal(afterReset.listening, true);
  assert.equal(afterReset.connected, false);
  assert.equal(afterReset.clients, 0);
  await waitFor(() => closed);

  await server.stop();

  // EADDRINUSE graceful handling
  const blocker = createServer();
  await new Promise((r) => blocker.listen(0, "127.0.0.1", r));
  const busyPort = blocker.address().port;
  const e6Busy = new E6ConnectServer({ host: "127.0.0.1", port: busyPort, retryIntervalMs: 60, logger: () => {} });
  e6Busy.start();
  await waitFor(() => e6Busy.getStatus().reason === "port_in_use");
  assert.equal(e6Busy.getStatus().listening, false);
  await new Promise((r) => blocker.close(r));
  await waitFor(() => e6Busy.getStatus().listening === true, 3000);
  await e6Busy.stop();
}

console.log("launchMonitorTest PASS (device catalog, multi-vendor Open Connect, m/s & km/h units, E6 Connect handshake/shot/reset/EADDRINUSE)");
