import { createServer, type Server, type Socket } from "node:net";

/**
 * Native GSPro Open Connect API v1 TCP server (default port 921).
 *
 * Allows ProTee VX (via ProTee Labs), Uneekor, Foresight GC3/BLP, Mevo+,
 * SkyTrak, Garmin R10, Square Golf, and any Open Connect v1 launch monitor
 * to connect directly to Swingworld with zero GSPro installation required.
 */

export type OpenConnectBallData = {
  Speed?: number;
  SpinAxis?: number;
  TotalSpin?: number;
  BackSpin?: number;
  SideSpin?: number;
  HLA?: number;
  VLA?: number;
  CarryDistance?: number;
};

export type OpenConnectClubData = {
  Speed?: number;
  AngleOfAttack?: number;
  FaceToTarget?: number;
  Lie?: number;
  Loft?: number;
  Path?: number;
  SpeedAtImpact?: number;
  VerticalFaceImpact?: number;
  HorizontalFaceImpact?: number;
  ClosureRate?: number;
};

export type OpenConnectShotDataOptions = {
  ContainsBallData?: boolean;
  ContainsClubData?: boolean;
  LaunchMonitorIsReady?: boolean;
  LaunchMonitorBallDetected?: boolean;
  IsHeartBeat?: boolean;
};

export type OpenConnectMessage = {
  DeviceID?: string;
  Units?: string;
  ShotNumber?: number;
  APIversion?: string;
  BallData?: OpenConnectBallData;
  ClubData?: OpenConnectClubData;
  ShotDataOptions?: OpenConnectShotDataOptions;
};

export type OpenConnectShot = {
  deviceId: string;
  shotNumber: number | null;
  units: "Yards" | "Meters";
  ballSpeedMph: number;
  vlaDeg: number;
  hlaDeg: number;
  backSpinRpm: number | null;
  sideSpinRpm: number | null;
  totalSpinRpm: number | null;
  spinAxisDeg: number | null;
  carryDistanceM: number | null;
  clubSpeedMph: number | null;
  clubPathDeg: number | null;
  faceAngleDeg: number | null;
  attackAngleDeg: number | null;
  clubLieDeg: number | null;
  clubLoftDeg: number | null;
};

export type OpenConnectStatus = {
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

export type OpenConnectOptions = {
  host?: string;
  port?: number;
  retryIntervalMs?: number;
  handed?: "RH" | "LH";
  club?: string;
  onShot?: (shot: OpenConnectShot) => void;
  onBallReady?: (info: { deviceId: string; ready: boolean; ballDetected: boolean }) => void;
  onBallFinding?: (info: { deviceId: string }) => void;
  onConnect?: (info: { remoteAddress: string }) => void;
  onDisconnect?: (info: { deviceId: string | null; remoteAddress: string }) => void;
  onStatusChange?: (status: OpenConnectStatus) => void;
  logger?: (line: string) => void;
};

const MAX_BUFFER_BYTES = 256 * 1024;
const YARDS_TO_METERS = 0.9144;
const ZERO_SHOT_DUP_MS = 1200;

function finiteNum(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

/**
 * Extract all complete top-level JSON objects from a streaming TCP buffer.
 * Handles partial chunks, concatenated objects ({...}{...}), NDJSON, UTF-8 BOM,
 * and leading/trailing whitespace without throwing.
 */
export function extractJsonObjects(raw: string): { objects: unknown[]; rest: string } {
  const objects: unknown[] = [];
  let buf = raw;
  // Strip UTF-8 BOMs anywhere at the start
  while (buf.startsWith("\uFEFF")) buf = buf.slice(1);

  let i = 0;
  const len = buf.length;

  while (i < len) {
    // Advance to the next '{'
    const start = buf.indexOf("{", i);
    if (start === -1) {
      return { objects, rest: "" };
    }

    let depth = 0;
    let inString = false;
    let escaped = false;
    let end = -1;

    for (let j = start; j < len; j++) {
      const ch = buf[j]!;
      if (inString) {
        if (escaped) {
          escaped = false;
        } else if (ch === "\\") {
          escaped = true;
        } else if (ch === '"') {
          inString = false;
        }
        continue;
      }
      if (ch === '"') {
        inString = true;
      } else if (ch === "{") {
        depth++;
      } else if (ch === "}") {
        depth--;
        if (depth === 0) {
          end = j;
          break;
        }
      }
    }

    if (end === -1) {
      // Incomplete JSON object — keep from start for the next TCP chunk
      const rest = buf.slice(start);
      return { objects, rest: rest.length > MAX_BUFFER_BYTES ? "" : rest };
    }

    const slice = buf.slice(start, end + 1);
    try {
      const parsed: unknown = JSON.parse(slice);
      if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
        objects.push(parsed);
      }
    } catch {
      // Ignore malformed JSON frame and continue scanning remaining buffer
    }
    i = end + 1;
  }

  return { objects, rest: "" };
}

/**
 * Normalize an Open Connect v1 BallData + ClubData payload into an OpenConnectShot.
 * Returns null if the message does not contain valid ball speed > 0.
 */
export function parseOpenConnectShot(msg: OpenConnectMessage): OpenConnectShot | null {
  const ball = msg.BallData;
  if (!ball || typeof ball !== "object") return null;

  const speedMph = finiteNum(ball.Speed);
  if (speedMph === null || speedMph <= 0) return null;

  const vlaDeg = finiteNum(ball.VLA) ?? 0;
  const hlaDeg = finiteNum(ball.HLA) ?? 0;

  let backSpinRpm = finiteNum(ball.BackSpin);
  let sideSpinRpm = finiteNum(ball.SideSpin);
  let totalSpinRpm = finiteNum(ball.TotalSpin);
  let spinAxisDeg = finiteNum(ball.SpinAxis);

  // Some launch monitors populate TotalSpin + SpinAxis while leaving BackSpin/SideSpin 0 or omitted
  const hasExplicitComponents =
    (backSpinRpm !== null && Math.abs(backSpinRpm) > 0.1) ||
    (sideSpinRpm !== null && Math.abs(sideSpinRpm) > 0.1);

  if (!hasExplicitComponents && totalSpinRpm !== null && totalSpinRpm > 0) {
    const axisRad = ((spinAxisDeg ?? 0) * Math.PI) / 180;
    backSpinRpm = totalSpinRpm * Math.cos(axisRad);
    sideSpinRpm = totalSpinRpm * Math.sin(axisRad);
  } else if (hasExplicitComponents) {
    const bs = backSpinRpm ?? 0;
    const ss = sideSpinRpm ?? 0;
    if (totalSpinRpm === null || totalSpinRpm <= 0) {
      totalSpinRpm = Math.hypot(bs, ss);
    }
    if (spinAxisDeg === null && totalSpinRpm > 0.1) {
      spinAxisDeg = (Math.atan2(ss, bs) * 180) / Math.PI;
    }
  }

  const units: "Yards" | "Meters" =
    typeof msg.Units === "string" && msg.Units.toLowerCase().startsWith("m") ? "Meters" : "Yards";

  const rawCarry = finiteNum(ball.CarryDistance);
  const carryDistanceM =
    rawCarry !== null && rawCarry > 0
      ? units === "Meters"
        ? rawCarry
        : rawCarry * YARDS_TO_METERS
      : null;

  const club = msg.ClubData && typeof msg.ClubData === "object" ? msg.ClubData : undefined;
  const clubSpeedMph = club ? (finiteNum(club.Speed) ?? finiteNum(club.SpeedAtImpact)) : null;

  const deviceId =
    typeof msg.DeviceID === "string" && msg.DeviceID.trim() ? msg.DeviceID.trim() : "Open Connect";

  return {
    deviceId,
    shotNumber: finiteNum(msg.ShotNumber),
    units,
    ballSpeedMph: speedMph,
    vlaDeg,
    hlaDeg,
    backSpinRpm,
    sideSpinRpm,
    totalSpinRpm,
    spinAxisDeg,
    carryDistanceM,
    clubSpeedMph,
    clubPathDeg: club ? finiteNum(club.Path) : null,
    faceAngleDeg: club ? finiteNum(club.FaceToTarget) : null,
    attackAngleDeg: club ? finiteNum(club.AngleOfAttack) : null,
    clubLieDeg: club ? finiteNum(club.Lie) : null,
    clubLoftDeg: club ? finiteNum(club.Loft) : null,
  };
}

type ConnectionState = {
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

export class OpenConnectServer {
  private readonly host: string;
  private readonly configuredPort: number;
  private actualPort: number;
  private readonly retryIntervalMs: number;
  private readonly handed: "RH" | "LH";
  private readonly club: string;
  private readonly opts: OpenConnectOptions;
  private readonly log: (line: string) => void;

  private server: Server | null = null;
  private retryTimer: ReturnType<typeof setTimeout> | null = null;
  private readonly connections = new Set<ConnectionState>();

  private listening = false;
  private stopped = false;
  private reason: string | null = null;
  private lastLoggedError: string | null = null;
  private lastDeviceId: string | null = null;
  private shotCount = 0;
  private lastHeartbeatAt: number | null = null;
  private lastShotAt: number | null = null;
  private aggregateBallDetected = false;

  constructor(options: OpenConnectOptions = {}) {
    this.host = options.host ?? "0.0.0.0";
    this.configuredPort = options.port ?? 921;
    this.actualPort = this.configuredPort;
    this.retryIntervalMs = options.retryIntervalMs ?? 10_000;
    this.handed = options.handed ?? "RH";
    this.club = options.club ?? "DR";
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

  async reset(): Promise<OpenConnectStatus> {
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

  getStatus(): OpenConnectStatus {
    const devices: string[] = [];
    let anyReady = false;
    let anyBallDetected = false;
    for (const conn of this.connections) {
      const label = conn.deviceId ?? "Open Connect";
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
            `[openconnect] Open Connect :${this.configuredPort} upptagen av GSPro – kör passiv Player.log-läsning`,
          );
        }
      } else {
        this.reason = code;
        if (this.lastLoggedError !== code) {
          this.lastLoggedError = code;
          this.log(`[openconnect] Kunde inte öppna port ${this.configuredPort} (${code}) – försöker igen`);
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
        `[openconnect] Open Connect API v1 lyssnar på ${this.host}:${this.actualPort} (redo för ProTee VX m.fl.)`,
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
    const conn: ConnectionState = {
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
        this.handleMessage(conn, obj as OpenConnectMessage);
      }
    });

    const cleanup = () => {
      if (!this.connections.delete(conn)) return;
      this.syncBallReadyState(conn.deviceId ?? "Open Connect");
      this.opts.onDisconnect?.({ deviceId: conn.deviceId, remoteAddress });
      this.opts.onStatusChange?.(this.getStatus());
    };

    socket.on("close", cleanup);
    socket.on("error", () => {
      cleanup();
    });
  }

  private sendResponse(socket: Socket, code: number, message: string): void {
    if (socket.destroyed || !socket.writable) return;
    const payload = JSON.stringify({
      Code: code,
      Message: message,
      Player: {
        Handed: this.handed,
        Club: this.club,
      },
    });
    try {
      socket.write(payload + "\n");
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

  private handleMessage(conn: ConnectionState, msg: OpenConnectMessage): void {
    if (typeof msg.DeviceID === "string" && msg.DeviceID.trim()) {
      const id = msg.DeviceID.trim();
      if (conn.deviceId !== id) {
        conn.deviceId = id;
        this.lastDeviceId = id;
        this.log(`[openconnect] Ansluten enhet: ${id} (${conn.remoteAddress})`);
        this.opts.onStatusChange?.(this.getStatus());
      }
    }
    const deviceId = conn.deviceId ?? "Open Connect";
    const options = msg.ShotDataOptions ?? {};

    if (typeof options.LaunchMonitorIsReady === "boolean") {
      conn.ready = options.LaunchMonitorIsReady;
    }

    const containsBallData = Boolean(options.ContainsBallData) && Boolean(msg.BallData);
    const isHeartBeat = Boolean(options.IsHeartBeat) || !containsBallData;

    if (containsBallData) {
      const shot = parseOpenConnectShot(msg);
      this.sendResponse(conn.socket, 200, "Shot received successfully");

      if (!shot) return;

      // Deduplicate repeated ShotNumber from the same connection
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

      // Ball has been struck — clear ballDetected state
      conn.ballDetected = false;
      this.aggregateBallDetected = false;
      this.shotCount++;
      this.lastShotAt = Date.now();
      this.lastHeartbeatAt = this.lastShotAt;
      this.opts.onShot?.(shot);
      this.opts.onStatusChange?.(this.getStatus());
      return;
    }

    if (typeof options.LaunchMonitorBallDetected === "boolean") {
      const isReady = options.LaunchMonitorIsReady ?? true;
      conn.ballDetected = options.LaunchMonitorBallDetected && isReady;
      this.syncBallReadyState(deviceId);
    }

    if (isHeartBeat) {
      this.lastHeartbeatAt = Date.now();
      this.sendResponse(conn.socket, 200, "Heartbeat OK");
    }
  }
}
