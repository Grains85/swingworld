import { createServer, type Server, type Socket } from "node:net";

/**
 * Native GSPro Open Connect API v1 TCP server (default port 921).
 *
 * Allows ProTee VX, Uneekor (Eye XO / Eye Mini / QED), Foresight / Bushnell
 * (GC3 / BLP / GCQuad / GCHawk), FlightScope (Mevo+ / X3), Garmin (R10 / R50),
 * SkyTrak / SkyTrak+, Rapsodo MLM2PRO, Square Golf, TrackMan, TruGolf Apogee,
 * Full Swing KIT, and any Open Connect v1 launch monitor to connect directly
 * to Swingworld with zero GSPro installation required.
 */

export type OpenConnectBallData = {
  Speed?: number;
  speed?: number;
  BallSpeed?: number;
  ballSpeed?: number;
  SpinAxis?: number;
  spinAxis?: number;
  TotalSpin?: number;
  totalSpin?: number;
  BackSpin?: number;
  backSpin?: number;
  SideSpin?: number;
  sideSpin?: number;
  HLA?: number;
  hla?: number;
  LaunchDirection?: number;
  launchDirection?: number;
  Azimuth?: number;
  azimuth?: number;
  VLA?: number;
  vla?: number;
  LaunchAngle?: number;
  launchAngle?: number;
  CarryDistance?: number;
  carryDistance?: number;
  SpeedUnits?: string;
  speedUnits?: string;
  SpeedUnit?: string;
  speedUnit?: string;
};

export type OpenConnectClubData = {
  Speed?: number;
  speed?: number;
  ClubSpeed?: number;
  clubSpeed?: number;
  ClubHeadSpeed?: number;
  clubHeadSpeed?: number;
  AngleOfAttack?: number;
  angleOfAttack?: number;
  AttackAngle?: number;
  attackAngle?: number;
  FaceToTarget?: number;
  faceToTarget?: number;
  FaceAngle?: number;
  faceAngle?: number;
  Lie?: number;
  lie?: number;
  Loft?: number;
  loft?: number;
  Path?: number;
  path?: number;
  ClubPath?: number;
  clubPath?: number;
  SpeedAtImpact?: number;
  speedAtImpact?: number;
  VerticalFaceImpact?: number;
  HorizontalFaceImpact?: number;
  ClosureRate?: number;
};

export type OpenConnectShotDataOptions = {
  ContainsBallData?: boolean;
  containsBallData?: boolean;
  ContainsClubData?: boolean;
  containsClubData?: boolean;
  LaunchMonitorIsReady?: boolean;
  launchMonitorIsReady?: boolean;
  LaunchMonitorBallDetected?: boolean;
  launchMonitorBallDetected?: boolean;
  IsHeartBeat?: boolean;
  isHeartBeat?: boolean;
  isHeartbeat?: boolean;
};

export type OpenConnectMessage = {
  DeviceID?: string;
  DeviceId?: string;
  deviceId?: string;
  deviceID?: string;
  Units?: string;
  units?: string;
  SpeedUnits?: string;
  speedUnits?: string;
  SpeedUnit?: string;
  speedUnit?: string;
  BallSpeedUnit?: string;
  ShotNumber?: number;
  shotNumber?: number;
  APIversion?: string;
  BallData?: OpenConnectBallData;
  ballData?: OpenConnectBallData;
  ClubData?: OpenConnectClubData;
  clubData?: OpenConnectClubData;
  ShotDataOptions?: OpenConnectShotDataOptions;
  shotDataOptions?: OpenConnectShotDataOptions;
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
const MPS_TO_MPH = 2.2369362920544;
const KPH_TO_MPH = 0.62137119223733;
const ZERO_SHOT_DUP_MS = 1200;
// A launch monitor that loses its link just after sending a shot cannot know whether it arrived, so
// it sends it again on the new link (seen in OpenFlight and the MLM2PRO connector). The same numbered
// shot with the same ball data inside this window is that resend: acknowledged, never played twice.
const RESEND_WINDOW_MS = 60_000;
// Several connectors read one JSON object per packet: two replies written in the same instant are
// both lost to them. Replies to one connection are therefore never written closer together than this.
const SEND_GAP_MS = 75;
// Some connectors arm the launch monitor only on a player message whose DistanceToTarget is above
// zero (they read zero as "the simulator is in its menus"). Swingworld is always ready for a swing.
const DEFAULT_DISTANCE_TO_TARGET = 150;

type DeviceRule = {
  pattern: RegExp;
  name: string;
};

const DEVICE_CATALOG: readonly DeviceRule[] = [
  { pattern: /protee.*vx|vx.*protee/i, name: "ProTee VX" },
  { pattern: /\bprotee\b/i, name: "ProTee VX" },
  { pattern: /eye\s*xo\s*2|eyexo2/i, name: "Uneekor Eye XO2" },
  { pattern: /eye\s*xo|eyexo/i, name: "Uneekor Eye XO" },
  { pattern: /eye\s*mini\s*lite|eyeminilite|\beml\b/i, name: "Uneekor Eye Mini Lite" },
  { pattern: /eye\s*mini|eyemini/i, name: "Uneekor Eye Mini" },
  { pattern: /uneekor.*qed|\bqed\b/i, name: "Uneekor QED" },
  { pattern: /uneekor/i, name: "Uneekor" },
  { pattern: /gc\s*quad|gcquad/i, name: "Foresight GCQuad" },
  { pattern: /gc\s*hawk|gchawk/i, name: "Foresight GCHawk" },
  { pattern: /gc\s*4|gc4/i, name: "Foresight GC4" },
  { pattern: /gc\s*3|gc3|bushnell|\bblp\b|launch\s*pro/i, name: "Foresight GC3 / BLP" },
  { pattern: /gc\s*2|gc2/i, name: "Foresight GC2" },
  { pattern: /foresight|fsx/i, name: "Foresight" },
  { pattern: /mevo\s*\+|mevo\s*plus|mevoplus/i, name: "FlightScope Mevo+" },
  { pattern: /flightscope.*x3|\bx3\b.*flightscope/i, name: "FlightScope X3" },
  { pattern: /mevo/i, name: "FlightScope Mevo+" },
  { pattern: /flightscope/i, name: "FlightScope" },
  { pattern: /approach\s*r50|\br50\b/i, name: "Garmin Approach R50" },
  { pattern: /approach\s*r10|\br10\b|garmin/i, name: "Garmin Approach R10" },
  { pattern: /skytrak\s*\+|skytrak\s*plus|skytrakplus|\bst\+/i, name: "SkyTrak+" },
  { pattern: /skytrak/i, name: "SkyTrak" },
  { pattern: /mlm2\s*pro|mlm2pro|\bmlm2\b|rapsodo/i, name: "Rapsodo MLM2PRO" },
  { pattern: /square\s*golf|\bsquare\b/i, name: "Square Golf" },
  { pattern: /trackman|\btm4\b/i, name: "TrackMan" },
  { pattern: /apogee|trugolf/i, name: "TruGolf Apogee" },
  { pattern: /full\s*swing|fskit/i, name: "Full Swing KIT" },
];

/**
 * Map a raw launch monitor DeviceID string to a clean friendly display name.
 * Falls back cleanly to the trimmed raw DeviceID (or defaultName) when unknown.
 */
export function recognizeDeviceName(
  rawDeviceId: string | null | undefined,
  defaultName = "Open Connect",
): string {
  if (typeof rawDeviceId !== "string") return defaultName;
  const trimmed = rawDeviceId.trim();
  if (!trimmed) return defaultName;
  for (const rule of DEVICE_CATALOG) {
    if (rule.pattern.test(trimmed)) return rule.name;
  }
  return trimmed;
}

export function finiteNum(value: unknown): number | null {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value === "string" && value.trim() !== "") {
    const n = Number(value);
    if (Number.isFinite(n)) return n;
  }
  return null;
}

function firstNum(...values: unknown[]): number | null {
  for (const v of values) {
    const n = finiteNum(v);
    if (n !== null) return n;
  }
  return null;
}

export function normalizeSpeedToMph(value: number, speedUnit?: string | null): number {
  if (!speedUnit) return value;
  const u = speedUnit.trim().toLowerCase();
  if (u === "m/s" || u === "mps" || u === "ms" || u === "meters/s" || u === "meterspersecond") {
    return value * MPS_TO_MPH;
  }
  if (u === "km/h" || u === "kph" || u === "kmh" || u === "km/hr") {
    return value * KPH_TO_MPH;
  }
  return value;
}

function extractSpeedUnit(msg: OpenConnectMessage, ball?: OpenConnectBallData): string | null {
  const candidates = [
    ball?.SpeedUnits,
    ball?.speedUnits,
    ball?.SpeedUnit,
    ball?.speedUnit,
    msg.SpeedUnits,
    msg.speedUnits,
    msg.SpeedUnit,
    msg.speedUnit,
    msg.BallSpeedUnit,
  ];
  for (const c of candidates) {
    if (typeof c === "string" && c.trim()) return c.trim();
  }
  const units = msg.Units ?? msg.units;
  if (typeof units === "string") {
    const u = units.trim().toLowerCase();
    if (u === "m/s" || u === "mps" || u === "km/h" || u === "kph" || u === "kmh") {
      return u;
    }
  }
  return null;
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
 * Derive missing BackSpin/SideSpin from TotalSpin+SpinAxis, or vice versa.
 */
export function normalizeSpinData(input: {
  backSpinRpm: number | null;
  sideSpinRpm: number | null;
  totalSpinRpm: number | null;
  spinAxisDeg: number | null;
}): {
  backSpinRpm: number | null;
  sideSpinRpm: number | null;
  totalSpinRpm: number | null;
  spinAxisDeg: number | null;
} {
  let { backSpinRpm, sideSpinRpm, totalSpinRpm, spinAxisDeg } = input;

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

  return { backSpinRpm, sideSpinRpm, totalSpinRpm, spinAxisDeg };
}

/**
 * Normalize an Open Connect v1 BallData + ClubData payload into an OpenConnectShot.
 * Returns null if the message does not contain valid ball speed > 0.
 */
export function parseOpenConnectShot(msg: OpenConnectMessage): OpenConnectShot | null {
  const ball = msg.BallData ?? msg.ballData;
  if (!ball || typeof ball !== "object") return null;

  const rawSpeed = firstNum(ball.Speed, ball.speed, ball.BallSpeed, ball.ballSpeed);
  if (rawSpeed === null || rawSpeed <= 0) return null;

  const speedUnit = extractSpeedUnit(msg, ball);
  const speedMph = normalizeSpeedToMph(rawSpeed, speedUnit);

  const vlaDeg = firstNum(ball.VLA, ball.vla, ball.LaunchAngle, ball.launchAngle) ?? 0;
  const hlaDeg = firstNum(ball.HLA, ball.hla, ball.LaunchDirection, ball.launchDirection, ball.Azimuth, ball.azimuth) ?? 0;

  const spin = normalizeSpinData({
    backSpinRpm: firstNum(ball.BackSpin, ball.backSpin),
    sideSpinRpm: firstNum(ball.SideSpin, ball.sideSpin),
    totalSpinRpm: firstNum(ball.TotalSpin, ball.totalSpin),
    spinAxisDeg: firstNum(ball.SpinAxis, ball.spinAxis),
  });

  const rawUnits = msg.Units ?? msg.units;
  const units: "Yards" | "Meters" =
    typeof rawUnits === "string" && rawUnits.toLowerCase().startsWith("m") ? "Meters" : "Yards";

  const rawCarry = firstNum(ball.CarryDistance, ball.carryDistance);
  const carryDistanceM =
    rawCarry !== null && rawCarry > 0
      ? units === "Meters"
        ? rawCarry
        : rawCarry * YARDS_TO_METERS
      : null;

  const club = (msg.ClubData ?? msg.clubData) && typeof (msg.ClubData ?? msg.clubData) === "object"
    ? (msg.ClubData ?? msg.clubData)
    : undefined;
  const rawClubSpeed = club
    ? firstNum(club.Speed, club.speed, club.ClubSpeed, club.clubSpeed, club.ClubHeadSpeed, club.clubHeadSpeed, club.SpeedAtImpact, club.speedAtImpact)
    : null;
  const clubSpeedMph = rawClubSpeed !== null ? normalizeSpeedToMph(rawClubSpeed, speedUnit) : null;

  const rawDeviceId = msg.DeviceID ?? msg.DeviceId ?? msg.deviceId ?? msg.deviceID;
  const deviceId = recognizeDeviceName(rawDeviceId, "Open Connect");

  return {
    deviceId,
    shotNumber: firstNum(msg.ShotNumber, msg.shotNumber),
    units,
    ballSpeedMph: speedMph,
    vlaDeg,
    hlaDeg,
    backSpinRpm: spin.backSpinRpm,
    sideSpinRpm: spin.sideSpinRpm,
    totalSpinRpm: spin.totalSpinRpm,
    spinAxisDeg: spin.spinAxisDeg,
    carryDistanceM,
    clubSpeedMph,
    clubPathDeg: club ? firstNum(club.Path, club.path, club.ClubPath, club.clubPath) : null,
    faceAngleDeg: club ? firstNum(club.FaceToTarget, club.faceToTarget, club.FaceAngle, club.faceAngle) : null,
    attackAngleDeg: club ? firstNum(club.AngleOfAttack, club.angleOfAttack, club.AttackAngle, club.attackAngle) : null,
    clubLieDeg: club ? firstNum(club.Lie, club.lie) : null,
    clubLoftDeg: club ? firstNum(club.Loft, club.loft) : null,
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
  /** Replies waiting for their turn (see SEND_GAP_MS). */
  sendQueue: string[];
  sendTimer: ReturnType<typeof setTimeout> | null;
  lastSendAt: number;
  /** The player message (code 201) has been sent to this connection. */
  greeted: boolean;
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
  /** Shots played lately, by device, number and ball data: what a resend on a new link is recognised by. */
  private readonly recentShots = new Map<string, number>();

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
        `[openconnect] Open Connect API v1 lyssnar på ${this.host}:${this.actualPort} (redo för ProTee VX, Uneekor, Foresight, Garmin m.fl.)`,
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
      sendQueue: [],
      sendTimer: null,
      lastSendAt: 0,
      greeted: false,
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
        // Once per connection, after the first thing the launch monitor says: who is playing, as
        // GSPro does. Connectors that wait for it before arming would otherwise never arm.
        if (!conn.greeted) {
          conn.greeted = true;
          this.sendResponse(conn, 201, "GSPro Player Information");
        }
      }
    });

    const cleanup = () => {
      if (!this.connections.delete(conn)) return;
      if (conn.sendTimer) clearTimeout(conn.sendTimer);
      conn.sendTimer = null;
      conn.sendQueue.length = 0;
      this.syncBallReadyState(conn.deviceId ?? "Open Connect");
      this.opts.onDisconnect?.({ deviceId: conn.deviceId, remoteAddress });
      this.opts.onStatusChange?.(this.getStatus());
    };

    socket.on("close", cleanup);
    socket.on("error", () => {
      cleanup();
    });
  }

  private sendResponse(conn: ConnectionState, code: number, message: string): void {
    conn.sendQueue.push(
      JSON.stringify({
        Code: code,
        Message: message,
        Player: {
          Handed: this.handed,
          Club: this.club,
          DistanceToTarget: DEFAULT_DISTANCE_TO_TARGET,
        },
      }),
    );
    this.pumpSendQueue(conn);
  }

  /** Writes the next waiting reply, one JSON object per write and never two inside SEND_GAP_MS. */
  private pumpSendQueue(conn: ConnectionState): void {
    if (conn.sendTimer) return;
    const socket = conn.socket;
    if (socket.destroyed || !socket.writable) {
      conn.sendQueue.length = 0;
      return;
    }
    const wait = conn.lastSendAt + SEND_GAP_MS - Date.now();
    if (wait > 0) {
      conn.sendTimer = setTimeout(() => {
        conn.sendTimer = null;
        this.pumpSendQueue(conn);
      }, wait);
      conn.sendTimer.unref?.();
      return;
    }
    const next = conn.sendQueue.shift();
    if (next === undefined) return;
    try {
      socket.write(next + "\n");
    } catch {
      // ignore broken pipe
    }
    conn.lastSendAt = Date.now();
    if (conn.sendQueue.length > 0) this.pumpSendQueue(conn);
  }

  /** True when this numbered shot with this ball data was played inside RESEND_WINDOW_MS (on any connection). */
  private isResend(key: string, now: number): boolean {
    const seen = this.recentShots.get(key);
    return seen !== undefined && now - seen < RESEND_WINDOW_MS;
  }

  private rememberShot(key: string, now: number): void {
    for (const [k, at] of this.recentShots) {
      if (now - at >= RESEND_WINDOW_MS) this.recentShots.delete(k);
    }
    this.recentShots.set(key, now);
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
    const rawId = msg.DeviceID ?? msg.DeviceId ?? msg.deviceId ?? msg.deviceID;
    if (typeof rawId === "string" && rawId.trim()) {
      const id = recognizeDeviceName(rawId, "Open Connect");
      if (conn.deviceId !== id) {
        conn.deviceId = id;
        this.lastDeviceId = id;
        this.log(`[openconnect] Ansluten enhet: ${id} (${conn.remoteAddress})`);
        this.opts.onStatusChange?.(this.getStatus());
      }
    }
    const deviceId = conn.deviceId ?? "Open Connect";
    const options = msg.ShotDataOptions ?? msg.shotDataOptions ?? {};
    const ballData = msg.BallData ?? msg.ballData;

    const isReadyOpt = options.LaunchMonitorIsReady ?? options.launchMonitorIsReady;
    if (typeof isReadyOpt === "boolean") {
      conn.ready = isReadyOpt;
    }

    const explicitContainsBall = options.ContainsBallData ?? options.containsBallData;
    const inferredBall =
      explicitContainsBall === undefined &&
      Boolean(ballData && firstNum(ballData.Speed, ballData.speed, ballData.BallSpeed, ballData.ballSpeed));
    const containsBallData = (Boolean(explicitContainsBall) || inferredBall) && Boolean(ballData);
    const isHeartBeat =
      Boolean(options.IsHeartBeat ?? options.isHeartBeat ?? options.isHeartbeat) || !containsBallData;

    if (containsBallData) {
      const shot = parseOpenConnectShot(msg);
      this.sendResponse(conn, 200, "Shot received successfully");

      if (!shot) return;

      // Use connection's friendly deviceId if the shot frame omitted DeviceID
      if (shot.deviceId === "Open Connect" && conn.deviceId) {
        shot.deviceId = conn.deviceId;
      }

      // Deduplicate repeated ShotNumber from the same connection
      const now = Date.now();
      const sig = `${shot.ballSpeedMph}:${shot.vlaDeg}:${shot.hlaDeg}:${shot.totalSpinRpm}`;
      if (shot.shotNumber !== null && shot.shotNumber > 0) {
        if (conn.lastShotNumber === shot.shotNumber) return;
        conn.lastShotNumber = shot.shotNumber;
        // ... and the same shot sent again on a new connection after the link dropped
        const resendKey = `${shot.deviceId}|${shot.shotNumber}|${sig}`;
        if (this.isResend(resendKey, now)) return;
        this.rememberShot(resendKey, now);
      } else {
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

    const ballDetectedOpt = options.LaunchMonitorBallDetected ?? options.launchMonitorBallDetected;
    if (typeof ballDetectedOpt === "boolean") {
      const isReady = isReadyOpt ?? true;
      conn.ballDetected = ballDetectedOpt && isReady;
      this.syncBallReadyState(deviceId);
    }

    if (isHeartBeat) {
      this.lastHeartbeatAt = Date.now();
      this.sendResponse(conn, 200, "Heartbeat OK");
    }
  }
}
