import { createServer, type Server, type Socket } from "node:net";
import {
  extractJsonObjects,
  finiteNum,
  normalizeSpeedToMph,
  normalizeSpinData,
  recognizeDeviceName,
  type OpenConnectShot,
} from "./openConnect.ts";

/**
 * Native E6 Connect TCP JSON protocol listener (default port 2483).
 *
 * Allows Garmin Approach R10 / R50, FlightScope Mevo+, Rapsodo MLM2PRO,
 * TruGolf Apogee, and other E6-compatible launch monitors to connect
 * directly to Swingworld over LAN without a separate GSPro bridge.
 */

export type E6ConnectStatus = {
  listening: boolean;
  connected: boolean;
  clients: number;
  host: string;
  port: number;
  connectedDevices: string[];
  lastDeviceId: string | null;
  ballDetected: boolean;
  ready: boolean;
  shotCount: number;
  lastHeartbeatAt: number | null;
  lastShotAt: number | null;
  reason: string | null;
};

export type E6ConnectOptions = {
  host?: string;
  port?: number;
  retryIntervalMs?: number;
  onShot?: (shot: OpenConnectShot) => void;
  onBallReady?: (info: { deviceId: string; ready: boolean; ballDetected: boolean }) => void;
  onBallFinding?: (info: { deviceId: string }) => void;
  onConnect?: (info: { remoteAddress: string }) => void;
  onDisconnect?: (info: { deviceId: string | null; remoteAddress: string }) => void;
  onStatusChange?: (status: E6ConnectStatus) => void;
  logger?: (line: string) => void;
};

type AnyRecord = Record<string, unknown>;

const YARDS_TO_METERS = 0.9144;
const ZERO_SHOT_DUP_MS = 1200;

function firstNum(...values: unknown[]): number | null {
  for (const v of values) {
    const n = finiteNum(v);
    if (n !== null) return n;
  }
  return null;
}

function firstStr(...values: unknown[]): string | null {
  for (const v of values) {
    if (typeof v === "string" && v.trim()) return v.trim();
  }
  return null;
}

function firstBool(...values: unknown[]): boolean | null {
  for (const v of values) {
    if (typeof v === "boolean") return v;
  }
  return null;
}

function asObj(v: unknown): AnyRecord | null {
  return v && typeof v === "object" && !Array.isArray(v) ? (v as AnyRecord) : null;
}

/**
 * Parse an E6 Connect SetBallData / Shot / BallData JSON frame into an OpenConnectShot.
 * Accepts both nested BallData/ClubData objects and flat top-level fields.
 */
export function parseE6Shot(msg: AnyRecord, fallbackDevice = "E6 Connect"): OpenConnectShot | null {
  const ball = asObj(msg.BallData ?? msg.ballData ?? msg.ShotData ?? msg.shotData) ?? msg;
  const club = asObj(msg.ClubData ?? msg.clubData) ?? msg;

  const rawSpeed = firstNum(
    ball.BallSpeed,
    ball.ballSpeed,
    ball.Speed,
    ball.speed,
    msg.BallSpeed,
    msg.ballSpeed,
  );
  if (rawSpeed === null || rawSpeed <= 0) return null;

  const speedUnit = firstStr(
    ball.SpeedUnits,
    ball.speedUnits,
    ball.SpeedUnit,
    ball.speedUnit,
    msg.SpeedUnits,
    msg.speedUnits,
    msg.SpeedUnit,
    msg.speedUnit,
    msg.BallSpeedUnit,
  );
  const rawUnits = firstStr(msg.Units, msg.units, ball.Units, ball.units);
  const effectiveSpeedUnit =
    speedUnit ??
    (rawUnits && /^(m\/s|mps|km\/h|kph|kmh)$/i.test(rawUnits) ? rawUnits : null);

  const ballSpeedMph = normalizeSpeedToMph(rawSpeed, effectiveSpeedUnit);
  const vlaDeg =
    firstNum(ball.LaunchAngle, ball.launchAngle, ball.VLA, ball.vla, msg.LaunchAngle, msg.VLA) ?? 0;
  const hlaDeg =
    firstNum(
      ball.LaunchDirection,
      ball.launchDirection,
      ball.HLA,
      ball.hla,
      ball.Azimuth,
      ball.azimuth,
      msg.LaunchDirection,
      msg.HLA,
    ) ?? 0;

  const spin = normalizeSpinData({
    backSpinRpm: firstNum(ball.BackSpin, ball.backSpin, msg.BackSpin),
    sideSpinRpm: firstNum(ball.SideSpin, ball.sideSpin, msg.SideSpin),
    totalSpinRpm: firstNum(ball.TotalSpin, ball.totalSpin, ball.SpinRate, ball.spinRate, msg.TotalSpin),
    spinAxisDeg: firstNum(ball.SpinAxis, ball.spinAxis, msg.SpinAxis),
  });

  const units: "Yards" | "Meters" =
    rawUnits && rawUnits.toLowerCase().startsWith("m") ? "Meters" : "Yards";
  const rawCarry = firstNum(ball.CarryDistance, ball.carryDistance, ball.Carry, msg.CarryDistance);
  const carryDistanceM =
    rawCarry !== null && rawCarry > 0
      ? units === "Meters"
        ? rawCarry
        : rawCarry * YARDS_TO_METERS
      : null;

  const rawClubSpeed = firstNum(
    club.ClubSpeed,
    club.clubSpeed,
    club.ClubHeadSpeed,
    club.clubHeadSpeed,
    club !== msg ? club.Speed : null,
    club !== msg ? club.speed : null,
    club.SpeedAtImpact,
  );
  const clubSpeedMph =
    rawClubSpeed !== null && rawClubSpeed > 0
      ? normalizeSpeedToMph(rawClubSpeed, effectiveSpeedUnit)
      : null;

  const rawDevice = firstStr(
    msg.DeviceID,
    msg.DeviceId,
    msg.deviceId,
    msg.DeviceName,
    msg.deviceName,
    msg.Device,
    msg.Product,
    msg.Model,
  );
  const deviceId = rawDevice ? recognizeDeviceName(rawDevice, fallbackDevice) : fallbackDevice;

  return {
    deviceId,
    shotNumber: firstNum(msg.ShotNumber, msg.shotNumber, ball.ShotNumber),
    units,
    ballSpeedMph,
    vlaDeg,
    hlaDeg,
    backSpinRpm: spin.backSpinRpm,
    sideSpinRpm: spin.sideSpinRpm,
    totalSpinRpm: spin.totalSpinRpm,
    spinAxisDeg: spin.spinAxisDeg,
    carryDistanceM,
    clubSpeedMph,
    clubPathDeg: firstNum(club.ClubPath, club.clubPath, club.Path, club.path),
    faceAngleDeg: firstNum(club.FaceAngle, club.faceAngle, club.FaceToTarget, club.faceToTarget),
    attackAngleDeg: firstNum(club.AttackAngle, club.attackAngle, club.AngleOfAttack, club.angleOfAttack),
    clubLieDeg: firstNum(club.Lie, club.lie),
    clubLoftDeg: firstNum(club.Loft, club.loft),
  };
}

type E6ConnectionState = {
  socket: Socket;
  remoteAddress: string;
  buffer: string;
  deviceId: string | null;
  ready: boolean;
  ballDetected: boolean;
  lastShotNumber: number | null;
  lastZeroShotSig: string;
  lastZeroShotAt: number;
};

export class E6ConnectServer {
  private readonly host: string;
  private readonly configuredPort: number;
  private actualPort: number;
  private readonly retryIntervalMs: number;
  private readonly opts: E6ConnectOptions;
  private readonly log: (line: string) => void;

  private server: Server | null = null;
  private retryTimer: ReturnType<typeof setTimeout> | null = null;
  private readonly connections = new Set<E6ConnectionState>();

  private listening = false;
  private stopped = false;
  private reason: string | null = null;
  private lastLoggedError: string | null = null;
  private lastDeviceId: string | null = null;
  private shotCount = 0;
  private lastHeartbeatAt: number | null = null;
  private lastShotAt: number | null = null;
  private aggregateBallDetected = false;

  constructor(options: E6ConnectOptions = {}) {
    this.host = options.host ?? "0.0.0.0";
    this.configuredPort = options.port ?? 2483;
    this.actualPort = this.configuredPort;
    this.retryIntervalMs = options.retryIntervalMs ?? 10_000;
    this.opts = options;
    this.log = options.logger ?? ((line) => console.log(line));
  }

  start(): void {
    this.stopped = false;
    this.tryListen();
  }

  async stop(): Promise<void> {
    this.stopped = true;
    if (this.retryTimer) {
      clearTimeout(this.retryTimer);
      this.retryTimer = null;
    }
    for (const conn of this.connections) {
      try {
        conn.socket.destroy();
      } catch {
        // ignore
      }
    }
    this.connections.clear();
    this.listening = false;
    this.aggregateBallDetected = false;

    const srv = this.server;
    this.server = null;
    if (!srv) return;
    await new Promise<void>((resolve) => {
      try {
        srv.close(() => resolve());
      } catch {
        resolve();
      }
    });
  }

  async reset(): Promise<E6ConnectStatus> {
    if (this.retryTimer) {
      clearTimeout(this.retryTimer);
      this.retryTimer = null;
    }
    for (const conn of this.connections) {
      try {
        conn.socket.destroy();
      } catch {
        // ignore
      }
    }
    this.connections.clear();
    this.listening = false;
    this.aggregateBallDetected = false;
    this.reason = null;
    this.lastLoggedError = null;

    const srv = this.server;
    this.server = null;
    if (srv) {
      await new Promise<void>((resolve) => {
        try {
          srv.close(() => resolve());
        } catch {
          resolve();
        }
      });
    }

    this.stopped = false;
    await new Promise<void>((resolve) => {
      this.tryListen(resolve);
    });
    const status = this.getStatus();
    this.opts.onStatusChange?.(status);
    return status;
  }

  getStatus(): E6ConnectStatus {
    const devices: string[] = [];
    let anyReady = false;
    let anyBallDetected = false;
    for (const conn of this.connections) {
      const label = conn.deviceId ?? "E6 Connect";
      if (!devices.includes(label)) devices.push(label);
      if (conn.ready) anyReady = true;
      if (conn.ballDetected) anyBallDetected = true;
    }
    return {
      listening: this.listening,
      connected: this.connections.size > 0,
      clients: this.connections.size,
      host: this.host,
      port: this.actualPort,
      connectedDevices: devices,
      lastDeviceId: this.lastDeviceId,
      ballDetected: anyBallDetected,
      ready: anyReady,
      shotCount: this.shotCount,
      lastHeartbeatAt: this.lastHeartbeatAt,
      lastShotAt: this.lastShotAt,
      reason: this.reason,
    };
  }

  private tryListen(onSettled?: () => void): void {
    if (this.stopped || this.listening) {
      onSettled?.();
      return;
    }

    let settled = false;
    const settle = () => {
      if (settled) return;
      settled = true;
      onSettled?.();
    };

    const srv = createServer((socket) => this.handleConnection(socket));
    this.server = srv;

    srv.on("error", (err: NodeJS.ErrnoException) => {
      this.listening = false;
      const code = err.code ?? "error";
      try {
        srv.close();
      } catch {
        // ignore
      }
      if (this.server === srv) this.server = null;

      if (code === "EADDRINUSE") {
        this.reason = "port_in_use";
        if (this.lastLoggedError !== "EADDRINUSE") {
          this.lastLoggedError = "EADDRINUSE";
          this.log(
            `[e6connect] E6 Connect :${this.configuredPort} upptagen – försöker igen automatiskt`,
          );
        }
      } else {
        this.reason = code;
        if (this.lastLoggedError !== code) {
          this.lastLoggedError = code;
          this.log(`[e6connect] Kunde inte öppna port ${this.configuredPort} (${code}) – försöker igen`);
        }
      }
      this.opts.onStatusChange?.(this.getStatus());
      this.scheduleRetry();
      settle();
    });

    srv.listen(this.configuredPort, this.host, () => {
      const addr = srv.address();
      if (addr && typeof addr === "object") {
        this.actualPort = addr.port;
      }
      this.listening = true;
      this.reason = null;
      this.lastLoggedError = null;
      this.log(
        `[e6connect] E6 Connect lyssnar på ${this.host}:${this.actualPort} (Garmin R10, Mevo+, MLM2PRO m.fl.)`,
      );
      this.opts.onStatusChange?.(this.getStatus());
      settle();
    });
  }

  private scheduleRetry(): void {
    if (this.stopped || this.retryTimer) return;
    this.retryTimer = setTimeout(() => {
      this.retryTimer = null;
      this.tryListen();
    }, this.retryIntervalMs);
    this.retryTimer.unref?.();
  }

  private handleConnection(socket: Socket): void {
    socket.setNoDelay(true);
    socket.setEncoding("utf8");
    const remoteAddress = socket.remoteAddress ?? "unknown";
    const conn: E6ConnectionState = {
      socket,
      remoteAddress,
      buffer: "",
      deviceId: null,
      ready: false,
      ballDetected: false,
      lastShotNumber: null,
      lastZeroShotSig: "",
      lastZeroShotAt: 0,
    };
    this.connections.add(conn);
    this.opts.onConnect?.({ remoteAddress });
    this.opts.onStatusChange?.(this.getStatus());

    socket.on("data", (chunk: string) => {
      conn.buffer += chunk;
      const { objects, rest } = extractJsonObjects(conn.buffer);
      conn.buffer = rest;
      for (const obj of objects) {
        this.handleMessage(conn, obj as AnyRecord);
      }
    });

    const cleanup = () => {
      if (!this.connections.delete(conn)) return;
      this.syncBallReadyState(conn.deviceId ?? "E6 Connect");
      this.opts.onDisconnect?.({ deviceId: conn.deviceId, remoteAddress });
      this.opts.onStatusChange?.(this.getStatus());
    };

    socket.on("close", cleanup);
    socket.on("error", () => {
      cleanup();
    });
  }

  private sendJson(socket: Socket, payload: AnyRecord): void {
    if (socket.destroyed || !socket.writable) return;
    try {
      socket.write(JSON.stringify(payload) + "\n");
    } catch {
      // ignore broken pipe
    }
  }

  private syncBallReadyState(deviceId: string): void {
    let anyDetected = false;
    let anyReady = false;
    for (const c of this.connections) {
      if (c.ballDetected) anyDetected = true;
      if (c.ready) anyReady = true;
    }
    if (anyDetected && !this.aggregateBallDetected) {
      this.aggregateBallDetected = true;
      this.opts.onBallReady?.({ deviceId, ready: anyReady, ballDetected: true });
    } else if (!anyDetected && this.aggregateBallDetected) {
      this.aggregateBallDetected = false;
      this.opts.onBallFinding?.({ deviceId });
    }
  }

  private handleMessage(conn: E6ConnectionState, msg: AnyRecord): void {
    const rawDev = firstStr(
      msg.DeviceID,
      msg.DeviceId,
      msg.deviceId,
      msg.DeviceName,
      msg.deviceName,
      msg.Device,
      msg.Product,
      msg.Model,
      msg.Name,
    );
    if (rawDev) {
      const friendly = recognizeDeviceName(rawDev, "E6 Connect");
      if (conn.deviceId !== friendly) {
        conn.deviceId = friendly;
        this.lastDeviceId = friendly;
        this.log(`[e6connect] Ansluten enhet: ${friendly} (${conn.remoteAddress})`);
        this.opts.onStatusChange?.(this.getStatus());
      }
    }

    const deviceId = conn.deviceId ?? "E6 Connect";
    const typeRaw = firstStr(msg.Type, msg.type, msg.MessageType, msg.Command) ?? "";
    const type = typeRaw.toLowerCase();

    if (type === "handshake") {
      conn.ready = true;
      this.lastHeartbeatAt = Date.now();
      this.sendJson(conn.socket, { Type: "Handshake", Status: "Success", Version: "1.0" });
      this.opts.onStatusChange?.(this.getStatus());
      return;
    }

    if (type === "authentication" || type === "auth") {
      conn.ready = true;
      this.lastHeartbeatAt = Date.now();
      this.sendJson(conn.socket, { Type: "Authentication", Status: "Success" });
      this.opts.onStatusChange?.(this.getStatus());
      return;
    }

    if (type === "ping" || type === "heartbeat" || type === "keepalive" || type === "connect") {
      this.lastHeartbeatAt = Date.now();
      this.sendJson(conn.socket, { Type: "ACK", Status: "Success" });
      return;
    }

    if (type === "playerinfo" || type === "ballready" || type === "simstatus" || type === "status") {
      const readyFlag = firstBool(msg.Ready, msg.ready, msg.LaunchMonitorIsReady);
      const ballFlag = firstBool(msg.BallReady, msg.ballReady, msg.BallDetected, msg.ballDetected);
      const statusStr = firstStr(msg.Status, msg.status)?.toLowerCase();
      if (readyFlag !== null) conn.ready = readyFlag;
      if (ballFlag !== null) {
        conn.ballDetected = ballFlag;
      } else if (type === "ballready") {
        conn.ballDetected = true;
        conn.ready = true;
      } else if (statusStr === "ready" || statusStr === "armed") {
        conn.ballDetected = true;
        conn.ready = true;
      } else if (statusStr === "notready" || statusStr === "waiting" || statusStr === "idle") {
        conn.ballDetected = false;
      }
      this.lastHeartbeatAt = Date.now();
      this.syncBallReadyState(deviceId);
      this.sendJson(conn.socket, { Type: "ACK", Status: "Success" });
      this.opts.onStatusChange?.(this.getStatus());
      return;
    }

    const isShotType =
      type === "setballdata" ||
      type === "shot" ||
      type === "balldata" ||
      type === "shotdata" ||
      Boolean(msg.BallData ?? msg.ballData ?? msg.BallSpeed ?? msg.ballSpeed);

    if (isShotType) {
      const shot = parseE6Shot(msg, deviceId);
      this.sendJson(conn.socket, { Type: "ACK", Status: "Success" });
      if (!shot) return;

      if (shot.shotNumber !== null && shot.shotNumber > 0) {
        if (conn.lastShotNumber === shot.shotNumber) return;
        conn.lastShotNumber = shot.shotNumber;
      } else {
        const now = Date.now();
        const sig = `${shot.ballSpeedMph}:${shot.vlaDeg}:${shot.hlaDeg}:${shot.totalSpinRpm}`;
        if (sig === conn.lastZeroShotSig && now - conn.lastZeroShotAt < ZERO_SHOT_DUP_MS) return;
        conn.lastZeroShotSig = sig;
        conn.lastZeroShotAt = now;
      }

      conn.ballDetected = false;
      this.aggregateBallDetected = false;
      this.shotCount++;
      this.lastShotAt = Date.now();
      this.lastHeartbeatAt = this.lastShotAt;
      this.opts.onShot?.(shot);
      this.opts.onStatusChange?.(this.getStatus());
      return;
    }

    // Acknowledge any other E6 control frame cleanly
    this.lastHeartbeatAt = Date.now();
    this.sendJson(conn.socket, { Type: "ACK", Status: "Success" });
  }
}
