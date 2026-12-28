import { createServer, type ServerResponse } from "node:http";
import { open, readFile } from "node:fs/promises";
import { networkInterfaces } from "node:os";
import { eventsFromProteeLine } from "./proteeParse.ts";
import { parseRoundDocument, type RoundShot } from "./gsproParse.ts";
import { launchFromPlayerLogLine, mphToMs, spinFromLaunch, type LaunchLogShot } from "./gsproLaunchParse.ts";
import { readDirection, sideFromDirection, speedFromShot } from "./direction.ts";
import { launchFromPath, launchFromShot } from "../src/physics/launch.ts";
import { defaultPlayerLog, defaultProteeRoot, defaultRoundFile, todayLogPath } from "./paths.ts";
import { OpenConnectServer, type OpenConnectShot, type OpenConnectStatus } from "./openConnect.ts";
import { E6ConnectServer, type E6ConnectStatus } from "./e6Connect.ts";
import { ProteeLinkClient, type ProteeLinkStatus } from "./proteeLink.ts";
import type { ProteeLinkShot } from "./proteeLinkParse.ts";
import { HqBridge } from "./hq.ts";

type Client = ServerResponse;

const PORT = Number(process.env.SWINGWORLD_OBSERVER_PORT ?? 8787);
const OPENCONNECT_HOST = process.env.SWINGWORLD_OPENCONNECT_HOST ?? "0.0.0.0";
const OPENCONNECT_PORT = Number(process.env.SWINGWORLD_OPENCONNECT_PORT ?? 921);
const OPENCONNECT_DISABLED =
  process.env.SWINGWORLD_OPENCONNECT_DISABLED === "1" ||
  process.env.SWINGWORLD_OPENCONNECT_DISABLED === "true";
const E6_HOST = process.env.SWINGWORLD_E6_HOST ?? process.env.E6_HOST ?? "0.0.0.0";
const E6_PORT = Number(process.env.SWINGWORLD_E6_PORT ?? process.env.E6_PORT ?? 2483);
const E6_DISABLED =
  process.env.E6_DISABLE === "1" ||
  process.env.E6_DISABLE === "true" ||
  process.env.SWINGWORLD_E6_DISABLED === "1" ||
  process.env.SWINGWORLD_E6_DISABLED === "true";
const PROTEE_LINK_DISABLED =
  process.env.SWINGWORLD_PROTEE_LINK_DISABLED === "1" ||
  process.env.SWINGWORLD_PROTEE_LINK_DISABLED === "true";
const POLL_MS = 80;
const ROUND_DUP_MS = 25000;
const LAUNCH_DUP_MS = 1200;

const clients = new Set<Client>();
const seenRoundShots = new Set<string>();
let primedRound = false;
let logOffset = 0;
let logBuffer = "";
let logPrimed = false;
let playerOffset = 0;
let playerBuffer = "";
let playerPrimed = false;
let playerMissing = false;
let launchSeq = 0;
let lastLaunchSig = "";
let lastLaunchAt = 0;
let lastShotMethod: string | null = null;
let lastHitAt: number | null = null;
let lastReady = false;
let roundReadAt = 0;
let logReadAt = 0;
let playerReadAt = 0;
let roundEventAt = 0;
let vxEventAt = 0;
const pendingLaunches: { at: number; ballSpeedMph: number; shotId: string }[] = [];

const proteeRoot = process.env.SWINGWORLD_PROTEE_ROOT ?? defaultProteeRoot();
const roundFile = process.env.SWINGWORLD_ROUND_FILE ?? defaultRoundFile();
const playerLog = process.env.SWINGWORLD_PLAYER_LOG ?? defaultPlayerLog();

function ipPriority(ip: string): number {
  if (ip.startsWith("192.168.")) return 0;
  if (ip.startsWith("10.")) return 1;
  const m = /^172\.(\d+)\./.exec(ip);
  if (m) {
    const second = Number(m[1]);
    if (second >= 16 && second <= 31) return 2;
  }
  return 3;
}

function getLanIps(): string[] {
  const ifaces = networkInterfaces();
  const seen = new Set<string>();
  const ips: string[] = [];
  for (const entries of Object.values(ifaces)) {
    if (!entries) continue;
    for (const entry of entries) {
      if (entry.internal) continue;
      if (entry.family !== "IPv4" && entry.family !== (4 as unknown as string)) continue;
      if (!entry.address || entry.address.startsWith("169.254.")) continue;
      if (!seen.has(entry.address)) {
        seen.add(entry.address);
        ips.push(entry.address);
      }
    }
  }
  ips.sort((a, b) => ipPriority(a) - ipPriority(b) || a.localeCompare(b));
  return ips;
}

function send(event: Record<string, unknown>): void {
  const payload = `data: ${JSON.stringify({ ...event, at: Date.now() })}\n\n`;
  for (const client of clients) client.write(payload);
}

/**
 * Open the file directly and inspect handle.stat() rather than bare fs.stat().
 * On Windows NTFS, directory metadata size can lag behind active Unity/GSPro writes
 * until a file handle is opened.
 */
async function readNewBytes(
  file: string,
  offset: number,
  primeOnly: boolean,
): Promise<{ size: number; chunk: string; truncated: boolean }> {
  const handle = await open(file, "r");
  try {
    const info = await handle.stat();
    if (primeOnly) return { size: info.size, chunk: "", truncated: false };
    let truncated = false;
    let start = offset;
    if (info.size < start) {
      start = 0;
      truncated = true;
    }
    if (info.size === start) return { size: info.size, chunk: "", truncated };
    const length = info.size - start;
    const buf = Buffer.alloc(length);
    const { bytesRead } = await handle.read(buf, 0, length, start);
    return { size: start + bytesRead, chunk: buf.toString("utf8", 0, bytesRead), truncated };
  } finally {
    await handle.close();
  }
}

function errCode(err: unknown): string | undefined {
  return err && typeof err === "object" && "code" in err ? String((err as { code?: unknown }).code) : undefined;
}

async function pollLog(): Promise<void> {
  if (!proteeRoot) return;
  const file = todayLogPath(proteeRoot);
  try {
    const next = await readNewBytes(file, logOffset, !logPrimed);
    logReadAt = Date.now();
    if (!logPrimed) {
      logOffset = next.size;
      logPrimed = true;
      return;
    }
    if (next.truncated) logBuffer = "";
    logOffset = next.size;
    if (!next.chunk) return;
    logBuffer += next.chunk;
    const lines = logBuffer.split(/\r?\n/);
    logBuffer = lines.pop() ?? "";
    for (const line of lines) {
      for (const event of eventsFromProteeLine(line)) {
        vxEventAt = Date.now();
        if (event.kind === "ready" && !lastReady) {
          lastReady = true;
          send({ type: "ballReady", source: "hardware" });
        }
        if (event.kind === "finding" && lastReady) {
          lastReady = false;
          send({ type: "ballFinding", source: "hardware" });
        }
        if (event.kind === "hit") {
          lastReady = false;
          lastHitAt = Date.now();
          send({ type: "shotImpact", source: "hardware", triggerId: event.triggerId, hitAt: lastHitAt });
        }
      }
    }
  } catch (err) {
    // Only unprime if file vanished (e.g. midnight rotation), never on transient Windows EBUSY/EACCES.
    if (errCode(err) === "ENOENT") {
      logPrimed = false;
      logOffset = 0;
      logBuffer = "";
    }
  }
}

function processPlayerLine(line: string): void {
  const launch = launchFromPlayerLogLine(line);
  if (!launch) return;
  if (proteeLinkLive()) return;
  const now = Date.now();
  const sig = `${launch.rawId}:${launch.ballSpeedMph}:${launch.launchAngleDeg}:${launch.azimuthDeg}`;
  // Deduplicate only accidental duplicate log lines for the same strike, never reused IDs across rounds/sessions.
  if (sig === lastLaunchSig && now - lastLaunchAt < LAUNCH_DUP_MS) return;
  lastLaunchSig = sig;
  lastLaunchAt = now;
  roundEventAt = now;
  publishLaunch(launch);
}

async function pollPlayerLog(): Promise<void> {
  if (!playerLog) return;
  try {
    const primeOnly = !playerPrimed && !playerMissing;
    const next = await readNewBytes(playerLog, playerOffset, primeOnly);
    playerReadAt = Date.now();
    roundReadAt = Date.now();
    if (!playerPrimed) {
      playerOffset = next.size;
      playerPrimed = true;
      playerMissing = false;
      if (primeOnly) return;
    }
    if (next.truncated) {
      playerBuffer = "";
    }
    playerOffset = next.size;
    if (next.chunk) {
      playerBuffer += next.chunk;
      const lines = playerBuffer.split(/\r?\n/);
      playerBuffer = lines.pop() ?? "";
      for (const line of lines) processPlayerLine(line);
    } else if (playerBuffer && launchFromPlayerLogLine(playerBuffer)) {
      // Handle a complete LaunchExt line that was flushed without a trailing newline yet.
      const pending = playerBuffer;
      playerBuffer = "";
      processPlayerLine(pending);
    }
  } catch (err) {
    // If GSPro recreates Player.log (ENOENT), read the recreated file from offset 0.
    // On transient Windows locks (EBUSY/EACCES), keep playerPrimed & playerOffset intact!
    if (errCode(err) === "ENOENT") {
      playerPrimed = false;
      playerMissing = true;
      playerOffset = 0;
      playerBuffer = "";
    }
  }
}

async function pollRound(): Promise<void> {
  if (!roundFile) return;
  try {
    const text = await readFile(roundFile, "utf8");
    const shots = parseRoundDocument(text);
    if (!shots) return;
    roundReadAt = Date.now();
    if (!primedRound) {
      for (const shot of shots) seenRoundShots.add(shot.shotId);
      primedRound = true;
      return;
    }
    for (const shot of shots) {
      if (seenRoundShots.has(shot.shotId)) continue;
      seenRoundShots.add(shot.shotId);
      if (proteeLinkLive()) continue;
      if (isDuplicateOfLaunch()) continue;
      roundEventAt = Date.now();
      publishShot(shot);
    }
  } catch {
    // File missing or mid-write. Next poll retries. Do not prime on absence.
  }
}

function isDuplicateOfLaunch(): boolean {
  const now = Date.now();
  while (pendingLaunches.length && now - pendingLaunches[0]!.at > ROUND_DUP_MS) pendingLaunches.shift();
  if (!pendingLaunches.length) return false;
  pendingLaunches.shift();
  return true;
}

function proteeLinkLive(): boolean {
  const status = proteeLink?.getStatus();
  return Boolean(status?.connected);
}

function publishProteeLinkShot(shot: ProteeLinkShot): void {
  const hitAt = lastHitAt;
  lastHitAt = null;
  lastReady = false;
  const ballSpeedMs = shot.ballSpeedMs;
  const direction = (shot.hlaDeg * Math.PI) / 180;
  const launchAngle = (shot.vlaDeg * Math.PI) / 180;
  const launch = launchFromShot({
    speed: Math.min(1, Math.max(0.12, ballSpeedMs / 70)),
    direction,
    loft: Math.min(1, Math.max(0, launchAngle / 0.45)),
    ballSpeedMs,
    launchAngle,
    backspinRpm: shot.backSpinRpm ?? undefined,
    sidespinRpm: shot.sideSpinRpm ?? undefined,
  });
  const uniqueId = `pl-${shot.shotNumber}-${++launchSeq}`;
  pendingLaunches.push({ at: Date.now(), ballSpeedMph: shot.ballSpeedMph, shotId: uniqueId });
  lastShotMethod = "proteelink";
  console.log(
    `[observer] instant shot via ProTee Link (${uniqueId}, ${shot.ballSpeedMs.toFixed(1)} m/s, az ${shot.hlaDeg.toFixed(1)}°)`,
  );
  send({
    type: "shotRegistered",
    source: "hardware",
    connector: "proteelink",
    deviceId: shot.deviceId,
    shotId: uniqueId,
    speed: Math.min(1, Math.max(0.12, ballSpeedMs / 70)),
    direction: launch.direction,
    loft: launch.launchAngle < 0.08 ? 0.04 : 0.4,
    ballSpeedMs: launch.ballSpeedMs,
    ballSpeedMph: shot.ballSpeedMph,
    launchAngle: launch.launchAngle,
    vlaDeg: shot.vlaDeg,
    hlaDeg: shot.hlaDeg,
    backspinRpm: launch.backspinRpm,
    sidespinRpm: launch.sidespinRpm,
    backSpinRpm: shot.backSpinRpm,
    sideSpinRpm: shot.sideSpinRpm,
    totalSpinRpm: shot.totalSpinRpm,
    spinAxisDeg: shot.spinAxisDeg,
    clubSpeedMph: shot.clubSpeedMph,
    clubPathDeg: shot.clubPathDeg,
    faceAngleDeg: shot.faceAngleDeg,
    attackAngleDeg: shot.attackAngleDeg,
    side: sideFromDirection(direction),
    method: "proteelink",
    hitAt,
    directionAt: Date.now(),
    latencyMs: hitAt ? Date.now() - hitAt : null,
  });
}

function publishDirectShot(shot: OpenConnectShot, connector: "openconnect" | "e6connect"): void {
  const hitAt = lastHitAt;
  lastHitAt = null;
  lastReady = false;
  const ballSpeedMs = mphToMs(shot.ballSpeedMph);
  const direction = (shot.hlaDeg * Math.PI) / 180;
  const launchAngle = (shot.vlaDeg * Math.PI) / 180;
  const launch = launchFromShot({
    speed: Math.min(1, Math.max(0.12, ballSpeedMs / 70)),
    direction,
    loft: Math.min(1, Math.max(0, launchAngle / 0.45)),
    ballSpeedMs,
    launchAngle,
    backspinRpm: shot.backSpinRpm ?? undefined,
    sidespinRpm: shot.sideSpinRpm ?? undefined,
  });
  const prefix = connector === "e6connect" ? "e6" : "oc";
  const uniqueId = `${prefix}-${shot.shotNumber ?? 0}-${++launchSeq}`;
  pendingLaunches.push({ at: Date.now(), ballSpeedMph: shot.ballSpeedMph, shotId: uniqueId });
  lastShotMethod = connector;
  const label = connector === "e6connect" ? "E6 Connect" : "Open Connect";
  console.log(
    `[observer] instant shot via ${label} (${shot.deviceId}, ${uniqueId}, ${shot.ballSpeedMph.toFixed(1)} mph, az ${shot.hlaDeg.toFixed(1)}°)`,
  );
  send({
    type: "shotRegistered",
    source: "hardware",
    connector,
    deviceId: shot.deviceId,
    shotId: uniqueId,
    speed: Math.min(1, Math.max(0.12, ballSpeedMs / 70)),
    direction: launch.direction,
    loft: launch.launchAngle < 0.08 ? 0.04 : 0.4,
    ballSpeedMs: launch.ballSpeedMs,
    ballSpeedMph: shot.ballSpeedMph,
    launchAngle: launch.launchAngle,
    vlaDeg: shot.vlaDeg,
    hlaDeg: shot.hlaDeg,
    backspinRpm: launch.backspinRpm,
    sidespinRpm: launch.sidespinRpm,
    backSpinRpm: shot.backSpinRpm,
    sideSpinRpm: shot.sideSpinRpm,
    totalSpinRpm: shot.totalSpinRpm,
    spinAxisDeg: shot.spinAxisDeg,
    carryDistanceM: shot.carryDistanceM,
    clubSpeedMph: shot.clubSpeedMph,
    clubPathDeg: shot.clubPathDeg,
    faceAngleDeg: shot.faceAngleDeg,
    attackAngleDeg: shot.attackAngleDeg,
    dynamicLoftDeg: shot.clubLoftDeg,
    side: sideFromDirection(direction),
    method: connector,
    hitAt,
    directionAt: Date.now(),
    latencyMs: hitAt ? Date.now() - hitAt : null,
  });
}

function publishLaunch(shot: LaunchLogShot): void {
  const hitAt = lastHitAt;
  lastHitAt = null;
  const ballSpeedMs = mphToMs(shot.ballSpeedMph);
  const direction = (shot.azimuthDeg * Math.PI) / 180;
  const launchAngle = (shot.launchAngleDeg * Math.PI) / 180;
  const spin = spinFromLaunch(shot);
  const launch = launchFromShot({
    speed: Math.min(1, Math.max(0.12, ballSpeedMs / 70)),
    direction,
    loft: Math.min(1, Math.max(0, launchAngle / 0.45)),
    ballSpeedMs,
    launchAngle,
    backspinRpm: spin.backspinRpm ?? undefined,
    sidespinRpm: spin.sidespinRpm ?? undefined,
  });
  const uniqueId = `launch-${shot.rawId}-${++launchSeq}`;
  pendingLaunches.push({ at: Date.now(), ballSpeedMph: shot.ballSpeedMph, shotId: uniqueId });
  lastShotMethod = "launch-log";
  console.log(
    `[observer] instant shot via Player.log (${uniqueId}, ${shot.ballSpeedMph.toFixed(1)} mph, az ${shot.azimuthDeg.toFixed(1)}°)`,
  );
  send({
    type: "shotRegistered",
    source: "hardware",
    shotId: uniqueId,
    speed: Math.min(1, Math.max(0.12, ballSpeedMs / 70)),
    direction: launch.direction,
    loft: launch.launchAngle < 0.08 ? 0.04 : 0.4,
    ballSpeedMs: launch.ballSpeedMs,
    launchAngle: launch.launchAngle,
    backspinRpm: launch.backspinRpm,
    sidespinRpm: launch.sidespinRpm,
    side: sideFromDirection(direction),
    method: "launch-log",
    hitAt,
    directionAt: Date.now(),
    latencyMs: hitAt ? Date.now() - hitAt : null,
  });
}

function roundBallSpeedMs(shot: RoundShot): number {
  const raw = shot.ballSpeed ?? (playerPrimed ? 27 : 12);
  // Live GSPro stores BallSpeed in mph, matching Player.log. Recorded fixtures stay m/s.
  return playerPrimed ? mphToMs(raw) : raw;
}

function publishShot(shot: RoundShot): void {
  const reading = readDirection(shot);
  const hitAt = lastHitAt;
  lastHitAt = null;
  const ballSpeedMs = roundBallSpeedMs(shot);
  const launch = launchFromPath(shot.path, ballSpeedMs, reading.direction, {
    launchAngle: shot.launchAngleDeg === null ? null : (shot.launchAngleDeg * Math.PI) / 180,
    backspinRpm: shot.backspinRpm,
    sidespinRpm: shot.sidespinRpm,
    totalDistance: shot.totalDistance,
  });
  lastShotMethod = reading.method;
  console.log(
    `[observer] fallback shot via currentRound.dat (${shot.shotId}, method=${reading.method})`,
  );
  send({
    type: "shotRegistered",
    source: "hardware",
    shotId: shot.shotId,
    speed: speedFromShot({ ...shot, ballSpeed: ballSpeedMs }),
    direction: reading.direction,
    loft: (shot.totalDistance ?? 20) < 12 ? 0.04 : 0.4,
    totalDistance: shot.totalDistance ?? undefined,
    ballSpeedMs: launch.ballSpeedMs,
    launchAngle: launch.launchAngle,
    backspinRpm: launch.backspinRpm,
    sidespinRpm: launch.sidespinRpm,
    side: reading.side,
    method: reading.method,
    hitAt,
    directionAt: Date.now(),
    latencyMs: hitAt ? Date.now() - hitAt : null,
  });
}

function signal(readAt: number, eventAt: number) {
  if (Date.now() - readAt > 2500) return "missing";
  return Date.now() - eventAt < 60000 ? "active" : "waiting";
}

function buildHealth() {
  const gsproReadAt = Math.max(roundReadAt, playerReadAt);
  const oc = getOpenConnectStatus();
  const e6 = getE6ConnectStatus();
  const pl = getProteeLinkStatus();
  return {
    proteeRoot,
    roundFile,
    playerLog,
    logPrimed,
    primedRound,
    playerPrimed,
    lastShotMethod,
    lastHitAt,
    clients: clients.size,
    ballReady: lastReady || oc.ballDetected || e6.ballDetected || pl.ballDetected,
    gspro: signal(gsproReadAt, roundEventAt),
    vx: signal(logReadAt, vxEventAt),
    lanIps: getLanIps(),
    openConnect: oc,
    e6Connect: e6,
    proteeLink: pl,
  };
}

function broadcastStatus() {
  send({ type: "status", at: Date.now(), health: buildHealth() });
}

const openConnect = OPENCONNECT_DISABLED
  ? null
  : new OpenConnectServer({
      host: OPENCONNECT_HOST,
      port: OPENCONNECT_PORT,
      onBallReady: ({ deviceId }) => {
        if (!lastReady) {
          lastReady = true;
          send({ type: "ballReady", source: "hardware", deviceId, method: "openconnect" });
        }
      },
      onBallFinding: ({ deviceId }) => {
        if (lastReady) {
          lastReady = false;
          send({ type: "ballFinding", source: "hardware", deviceId, method: "openconnect" });
        }
      },
      onStatusChange: () => {
        broadcastStatus();
      },
      onShot: (shot) => publishDirectShot(shot, "openconnect"),
    });

const e6Connect = E6_DISABLED
  ? null
  : new E6ConnectServer({
      host: E6_HOST,
      port: E6_PORT,
      onBallReady: ({ deviceId }) => {
        if (!lastReady) {
          lastReady = true;
          send({ type: "ballReady", source: "hardware", deviceId, method: "e6connect" });
        }
      },
      onBallFinding: ({ deviceId }) => {
        if (lastReady) {
          lastReady = false;
          send({ type: "ballFinding", source: "hardware", deviceId, method: "e6connect" });
        }
      },
      onStatusChange: () => {
        broadcastStatus();
      },
      onShot: (shot) => publishDirectShot(shot, "e6connect"),
    });

const proteeLink = PROTEE_LINK_DISABLED
  ? null
  : new ProteeLinkClient({
      onBallReady: ({ deviceId }) => {
        if (!lastReady) {
          lastReady = true;
          send({ type: "ballReady", source: "hardware", deviceId, method: "proteelink" });
        }
      },
      onBallFinding: ({ deviceId }) => {
        if (lastReady) {
          lastReady = false;
          send({ type: "ballFinding", source: "hardware", deviceId, method: "proteelink" });
        }
      },
      onStatusChange: () => {
        broadcastStatus();
      },
      onShot: (shot) => publishProteeLinkShot(shot),
    });

openConnect?.start();
e6Connect?.start();
proteeLink?.start();

function getOpenConnectStatus(): OpenConnectStatus {
  return (
    openConnect?.getStatus() ?? {
      listening: false,
      connected: false,
      clients: 0,
      host: OPENCONNECT_HOST,
      port: OPENCONNECT_PORT,
      connectedDevices: [],
      lastDeviceId: null,
      ballDetected: false,
      ready: false,
      shotCount: 0,
      lastHeartbeatAt: null,
      lastShotAt: null,
      reason: "disabled",
    }
  );
}

function getProteeLinkStatus(): ProteeLinkStatus {
  return (
    proteeLink?.getStatus() ?? {
      listening: false,
      connected: false,
      clients: 0,
      port: 0,
      connectedDevices: [],
      lastDeviceId: null,
      ballDetected: false,
      ready: false,
      shotCount: 0,
      lastHeartbeatAt: null,
      lastShotAt: null,
      reason: "disabled",
    }
  );
}

function getE6ConnectStatus(): E6ConnectStatus {
  return (
    e6Connect?.getStatus() ?? {
      listening: false,
      connected: false,
      clients: 0,
      host: E6_HOST,
      port: E6_PORT,
      connectedDevices: [],
      lastDeviceId: null,
      ballDetected: false,
      ready: false,
      shotCount: 0,
      lastHeartbeatAt: null,
      lastShotAt: null,
      reason: "disabled",
    }
  );
}

const hq = new HqBridge(PORT);

const server = createServer((req, res) => {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type");

  if (req.method === "OPTIONS") {
    res.writeHead(204);
    res.end();
    return;
  }

  if (hq.handle(req, res)) return;

  if (req.url === "/health" && req.method === "GET") {
    res.writeHead(200, { "content-type": "application/json" });
    res.end(JSON.stringify(buildHealth()));
    return;
  }

  if ((req.url === "/open-connect/reset" || req.url === "/launch-monitor/reset") && req.method === "POST") {
    void (async () => {
      try {
        lastReady = false;
        const [oc, e6, pl] = await Promise.all([
          openConnect ? openConnect.reset() : Promise.resolve(getOpenConnectStatus()),
          e6Connect ? e6Connect.reset() : Promise.resolve(getE6ConnectStatus()),
          proteeLink ? proteeLink.reset() : Promise.resolve(getProteeLinkStatus()),
        ]);
        const health = buildHealth();
        send({ type: "status", at: Date.now(), health });
        res.writeHead(200, { "content-type": "application/json" });
        res.end(
          JSON.stringify({
            ok: oc.listening || e6.listening || pl.listening,
            openConnect: oc,
            e6Connect: e6,
            proteeLink: pl,
            health,
          }),
        );
      } catch (err) {
        res.writeHead(500, { "content-type": "application/json" });
        res.end(JSON.stringify({ ok: false, error: err instanceof Error ? err.message : String(err) }));
      }
    })();
    return;
  }

  if (req.url === "/events" && req.method === "GET") {
    res.writeHead(200, {
      "content-type": "text/event-stream",
      "cache-control": "no-cache",
      connection: "keep-alive",
    });
    const health = buildHealth();
    res.write(`data: ${JSON.stringify({ type: "hello", at: Date.now(), ballReady: health.ballReady, health })}\n\n`);
    clients.add(res);
    req.on("close", () => clients.delete(res));
    return;
  }
  res.writeHead(404);
  res.end();
});

hq.attach(server);

server.on("error", (error: NodeJS.ErrnoException) => {
  if (error.code === "EADDRINUSE") {
    console.error(`Swingworld observer already running on http://127.0.0.1:${PORT}`);
    process.exit(0);
  }
  throw error;
});

server.listen(PORT, "127.0.0.1", () => {
  const lanIps = getLanIps();
  console.log(`Swingworld observer http://127.0.0.1:${PORT}`);
  console.log(`LAN IP: ${lanIps.length ? lanIps.join(", ") : "(lokal / 127.0.0.1)"}`);
  console.log(`Open Connect API v1: ${OPENCONNECT_DISABLED ? "(avstängd)" : `${OPENCONNECT_HOST}:${OPENCONNECT_PORT}`}`);
  console.log(`E6 Connect: ${E6_DISABLED ? "(avstängd)" : `${E6_HOST}:${E6_PORT}`}`);
  console.log(`ProTee Link: ${PROTEE_LINK_DISABLED ? "(avstängd)" : "väntar på ProTee Labs"}`);
  console.log(`ProTee root: ${proteeRoot ?? "(saknas)"}`);
  console.log(`GSPro round: ${roundFile ?? "(saknas)"}`);
  console.log(`GSPro Player.log: ${playerLog ?? "(saknas)"}`);
});

function shutdown() {
  hq.dispose();
  void Promise.allSettled([openConnect?.stop(), e6Connect?.stop(), proteeLink?.stop()]).finally(() => process.exit(0));
}

process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);

async function poll(): Promise<void> {
  await pollLog();
  await pollPlayerLog();
  await pollRound();
  setTimeout(poll, POLL_MS);
}
void poll();
