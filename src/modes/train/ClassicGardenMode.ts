import * as THREE from "three";
import { L, onLocaleChange, t } from "../../i18n/index";
import type { GameAudio } from "../../core/audio";
import type { BallReadyEvent, ShotEvent } from "../../core/events";
import { getPlayerProfile } from "../../core/playerProfile";
import { simulateCarry } from "../../physics/golfBall";
import { launchFromShot } from "../../physics/launch";
import type { GameMode, ModeContext } from "../types";
import {
  COLS,
  GardenBoard,
  LANE_DEG,
  MAX_HEARTS,
  ROWS,
  ROW_M,
  type Cell,
  type Foe,
  type FoeKind,
  type PickupKind,
  type ShotResult,
} from "./classicGarden";

// ============================================================================
// Trädgårdskriget, the board game: the lawn seen straight from above as a board
// of lanes and rows, drawn flat. One shot a turn — the aim picks the lane, the
// carry picks the row — and then the horde takes its step. The rules live in
// gardenBoard.ts; this file draws them and plays them out.
// ============================================================================

const CW = 1.8; // a square's width (a lane)
const CH = 1.0; // and its depth (a row)
const ROW0_Y = -3.3;
const VIEW_HALF_H = 5.75;
const PATCH_Y = -4.28;
const TEE_X = 0;
const TEE_Y = -5.02;
const PREVIEW_Y = ROW0_Y + ROWS * CH; // the row above the board, where the next arrivals wait
const PX = 150; // board texture: pixels per unit

const cellX = (col: number) => (col - (COLS - 1) / 2) * CW;
const cellY = (row: number) => ROW0_Y + row * CH;

type Ctx2D = CanvasRenderingContext2D;

function canvasTexture(w: number, h: number, paint: (ctx: Ctx2D) => void): THREE.CanvasTexture | null {
  if (typeof document === "undefined") return null;
  try {
    const c = document.createElement("canvas");
    c.width = w;
    c.height = h;
    const ctx = c.getContext("2d");
    if (!ctx || typeof ctx.quadraticCurveTo !== "function") return null;
    paint(ctx);
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 4;
    return tex;
  } catch {
    return null;
  }
}

function rr(ctx: Ctx2D, x: number, y: number, w: number, h: number, r: number): void {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

/** Small deterministic noise for the drawings (so the lawn is the same lawn every time). */
function prng(seed: number): () => number {
  let s = seed >>> 0 || 1;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

const KIND_RIM: Record<FoeKind, string> = {
  walker: "#64748b",
  runner: "#ef4444",
  brute: "#8b5cf6",
  sneak: "#d97706",
  caller: "#eab308",
};
const KIND_SKIN: Record<FoeKind, string> = {
  walker: "#9cc47a",
  runner: "#b9d56c",
  brute: "#7fb08f",
  sneak: "#a9c38b",
  caller: "#c6ca7c",
};

function leaf(ctx: Ctx2D, x: number, y: number, len: number, rot: number, color: string): void {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(rot);
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(0, -len / 2);
  ctx.quadraticCurveTo(len * 0.42, 0, 0, len / 2);
  ctx.quadraticCurveTo(-len * 0.42, 0, 0, -len / 2);
  ctx.fill();
  ctx.strokeStyle = "rgba(60,30,10,0.55)";
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(0, -len / 2);
  ctx.lineTo(0, len / 2);
  ctx.stroke();
  ctx.restore();
}

/**
 * A piece: a round token with one of the horde on it. All five are this game's own figures — the
 * same lopsided face, told apart by what they wear: a headband for the runner, an iron jaw for the
 * brute, leaves for the sneak, a megaphone for the caller.
 */
function paintFoe(ctx: Ctx2D, kind: FoeKind, hp: number, maxHp: number, state: "normal" | "hidden" | "frozen", size = 256): void {
  const s = size / 256;
  ctx.save();
  ctx.scale(s, s);
  // shadow under the token
  ctx.fillStyle = "rgba(0,0,0,0.28)";
  ctx.beginPath();
  ctx.ellipse(128, 236, 84, 14, 0, 0, Math.PI * 2);
  ctx.fill();

  if (state === "hidden") {
    // the sneak under its heap of leaves: nothing to hit this turn
    ctx.fillStyle = "rgba(40,60,30,0.5)";
    ctx.beginPath();
    ctx.arc(128, 128, 100, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = "rgba(255,255,255,0.55)";
    ctx.lineWidth = 6;
    if (typeof ctx.setLineDash === "function") ctx.setLineDash([14, 12]);
    ctx.beginPath();
    ctx.arc(128, 128, 100, 0, Math.PI * 2);
    ctx.stroke();
    if (typeof ctx.setLineDash === "function") ctx.setLineDash([]);
    const r = prng(77);
    const cols = ["#c2410c", "#d97706", "#b45309", "#ca8a04", "#92400e", "#e0a030"];
    for (let i = 0; i < 26; i++) {
      const a = r() * Math.PI * 2;
      const d = Math.sqrt(r()) * 62;
      leaf(ctx, 128 + Math.cos(a) * d, 142 + Math.sin(a) * d * 0.62, 44 + r() * 20, r() * Math.PI, cols[i % cols.length]);
    }
    // two eyes in the heap
    for (const ex of [108, 150]) {
      ctx.fillStyle = "#111827";
      ctx.beginPath();
      ctx.ellipse(ex, 128, 15, 11, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#fde047";
      ctx.beginPath();
      ctx.arc(ex + 2, 129, 5.5, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
    return;
  }

  // the token
  ctx.fillStyle = KIND_RIM[kind];
  ctx.beginPath();
  ctx.arc(128, 124, 108, 0, Math.PI * 2);
  ctx.fill();
  const bg = ctx.createRadialGradient(118, 100, 10, 128, 124, 100);
  bg.addColorStop(0, "#3b5568");
  bg.addColorStop(1, "#1c2b3a");
  ctx.fillStyle = bg;
  ctx.beginPath();
  ctx.arc(128, 124, 94, 0, Math.PI * 2);
  ctx.fill();
  ctx.save();
  ctx.beginPath();
  ctx.arc(128, 124, 94, 0, Math.PI * 2);
  ctx.clip();

  const wide = kind === "brute" ? 1.2 : 1;
  // shoulders
  ctx.fillStyle = kind === "runner" ? "#b91c1c" : kind === "brute" ? "#4c1d95" : kind === "caller" ? "#854d0e" : kind === "sneak" ? "#7c2d12" : "#475569";
  ctx.beginPath();
  ctx.moveTo(128 - 78 * wide, 232);
  ctx.quadraticCurveTo(128 - 70 * wide, 170, 128, 170);
  ctx.quadraticCurveTo(128 + 70 * wide, 170, 128 + 78 * wide, 232);
  ctx.closePath();
  ctx.fill();
  // head
  ctx.fillStyle = KIND_SKIN[kind];
  ctx.strokeStyle = "#2f4a2a";
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.ellipse(128, 120, 52 * wide, 58, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  // ears
  for (const sx of [-1, 1]) {
    ctx.beginPath();
    ctx.ellipse(128 + sx * 54 * wide, 124, 9, 14, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  }
  // hair: a few tufts
  ctx.strokeStyle = kind === "caller" ? "#713f12" : "#3f3a2a";
  ctx.lineWidth = 7;
  ctx.lineCap = "round";
  for (const [hx, hy, dx, dy] of [[102, 70, -10, -16], [122, 62, 0, -20], [144, 64, 8, -18], [160, 76, 14, -10]] as const) {
    ctx.beginPath();
    ctx.moveTo(hx, hy);
    ctx.lineTo(hx + dx, hy + dy);
    ctx.stroke();
  }
  // eyes: one big, one small (the sneak's are half shut)
  const lids = kind === "sneak";
  for (const [ex, er, pr] of [[108, 17, 6], [150, 12, 5]] as const) {
    ctx.fillStyle = "#f8fafc";
    ctx.strokeStyle = "#2f4a2a";
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.arc(ex, 112, er, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = "#111827";
    ctx.beginPath();
    ctx.arc(ex + 2, 114, pr, 0, Math.PI * 2);
    ctx.fill();
    if (lids) {
      ctx.fillStyle = KIND_SKIN[kind];
      ctx.beginPath();
      ctx.arc(ex, 112, er + 1, Math.PI, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = "#2f4a2a";
      ctx.beginPath();
      ctx.moveTo(ex - er, 112);
      ctx.lineTo(ex + er, 112);
      ctx.stroke();
    }
  }
  // brow of the brute
  if (kind === "brute") {
    ctx.strokeStyle = "#1f2937";
    ctx.lineWidth = 9;
    ctx.beginPath();
    ctx.moveTo(84, 86);
    ctx.lineTo(126, 98);
    ctx.moveTo(172, 88);
    ctx.lineTo(136, 98);
    ctx.stroke();
  }
  // mouth: crooked, two teeth
  if (kind !== "caller") {
    ctx.strokeStyle = "#2f2a22";
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.moveTo(100, 150);
    ctx.quadraticCurveTo(128, 162, 158, 146);
    ctx.stroke();
    ctx.fillStyle = "#fefce8";
    ctx.fillRect(112, 152, 9, 10);
    ctx.fillRect(138, 151, 9, 10);
  }
  // a stitched scar
  ctx.strokeStyle = "#3f5a36";
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(150, 80);
  ctx.lineTo(170, 96);
  for (const k of [0.25, 0.5, 0.75]) {
    const sx = 150 + 20 * k;
    const sy = 80 + 16 * k;
    ctx.moveTo(sx - 5, sy + 5);
    ctx.lineTo(sx + 5, sy - 5);
  }
  ctx.stroke();

  if (kind === "runner") {
    // headband, its tails flying
    ctx.fillStyle = "#dc2626";
    ctx.beginPath();
    ctx.moveTo(74, 84);
    ctx.quadraticCurveTo(128, 70, 182, 84);
    ctx.lineTo(182, 98);
    ctx.quadraticCurveTo(128, 84, 74, 98);
    ctx.closePath();
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(180, 88);
    ctx.lineTo(214, 72);
    ctx.lineTo(210, 86);
    ctx.lineTo(220, 100);
    ctx.lineTo(182, 98);
    ctx.closePath();
    ctx.fill();
    // speed lines
    ctx.strokeStyle = "rgba(255,255,255,0.75)";
    ctx.lineWidth = 5;
    for (const y of [120, 142, 164]) {
      ctx.beginPath();
      ctx.moveTo(40, y);
      ctx.lineTo(64, y);
      ctx.stroke();
    }
  } else if (kind === "brute") {
    // iron jaw with rivets
    ctx.fillStyle = "#9ca3af";
    ctx.strokeStyle = "#374151";
    ctx.lineWidth = 4;
    rr(ctx, 84, 136, 88, 40, 12);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = "#374151";
    for (const [bx, by] of [[94, 146], [162, 146], [94, 166], [162, 166]] as const) {
      ctx.beginPath();
      ctx.arc(bx, by, 4, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.strokeStyle = "#374151";
    ctx.beginPath();
    ctx.moveTo(106, 156);
    ctx.lineTo(150, 156);
    ctx.stroke();
  } else if (kind === "sneak") {
    leaf(ctx, 100, 66, 46, -0.7, "#d97706");
    leaf(ctx, 132, 56, 50, 0.2, "#c2410c");
    leaf(ctx, 160, 68, 42, 0.9, "#ca8a04");
  } else if (kind === "caller") {
    // megaphone
    ctx.fillStyle = "#f97316";
    ctx.strokeStyle = "#7c2d12";
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(120, 148);
    ctx.lineTo(196, 122);
    ctx.lineTo(196, 190);
    ctx.lineTo(120, 164);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = "#fed7aa";
    ctx.beginPath();
    ctx.ellipse(196, 156, 9, 34, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.strokeStyle = "rgba(255,255,255,0.85)";
    ctx.lineWidth = 5;
    for (const r of [18, 30]) {
      ctx.beginPath();
      ctx.arc(204, 156, r, -0.7, 0.7);
      ctx.stroke();
    }
  }
  ctx.restore(); // clip

  // hits left, for those that take more than one
  if (maxHp > 1) {
    const w = maxHp * 30;
    for (let i = 0; i < maxHp; i++) {
      const cx = 128 - w / 2 + 15 + i * 30;
      ctx.fillStyle = i < hp ? "#f87171" : "rgba(15,23,42,0.85)";
      ctx.strokeStyle = "#ffffff";
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(cx, 222, 11, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }
  }
  if (state === "frozen") {
    ctx.fillStyle = "rgba(125,211,252,0.5)";
    ctx.beginPath();
    ctx.arc(128, 124, 108, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = "#f0f9ff";
    ctx.lineWidth = 6;
    for (let i = 0; i < 3; i++) {
      const a = (i / 3) * Math.PI;
      ctx.beginPath();
      ctx.moveTo(128 + Math.cos(a) * 46, 124 + Math.sin(a) * 46);
      ctx.lineTo(128 - Math.cos(a) * 46, 124 - Math.sin(a) * 46);
      ctx.stroke();
    }
  }
  ctx.restore();
}

function paintPickup(ctx: Ctx2D, kind: PickupKind, size = 256): void {
  const s = size / 256;
  ctx.save();
  ctx.scale(s, s);
  ctx.fillStyle = "rgba(0,0,0,0.25)";
  ctx.beginPath();
  ctx.ellipse(128, 232, 70, 12, 0, 0, Math.PI * 2);
  ctx.fill();
  if (kind === "bomb") {
    ctx.fillStyle = "#fde047";
    ctx.beginPath();
    ctx.arc(128, 128, 100, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = "#111827";
    ctx.lineWidth = 10;
    if (typeof ctx.setLineDash === "function") ctx.setLineDash([26, 20]);
    ctx.beginPath();
    ctx.arc(128, 128, 90, 0, Math.PI * 2);
    ctx.stroke();
    if (typeof ctx.setLineDash === "function") ctx.setLineDash([]);
    const g = ctx.createRadialGradient(108, 118, 6, 128, 140, 62);
    g.addColorStop(0, "#6b7280");
    g.addColorStop(1, "#111827");
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(128, 142, 58, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#374151";
    ctx.fillRect(116, 72, 24, 20);
    ctx.strokeStyle = "#a16207";
    ctx.lineWidth = 7;
    ctx.beginPath();
    ctx.moveTo(128, 72);
    ctx.quadraticCurveTo(150, 40, 170, 52);
    ctx.stroke();
    // the spark
    ctx.fillStyle = "#f97316";
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      ctx.beginPath();
      ctx.moveTo(172, 52);
      ctx.lineTo(172 + Math.cos(a - 0.2) * 8, 52 + Math.sin(a - 0.2) * 8);
      ctx.lineTo(172 + Math.cos(a) * 22, 52 + Math.sin(a) * 22);
      ctx.lineTo(172 + Math.cos(a + 0.2) * 8, 52 + Math.sin(a + 0.2) * 8);
      ctx.fill();
    }
  } else {
    const g = ctx.createRadialGradient(118, 108, 10, 128, 128, 100);
    g.addColorStop(0, "#e0f2fe");
    g.addColorStop(1, "#38bdf8");
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(128, 128, 100, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = "#ffffff";
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.arc(128, 128, 92, 0, Math.PI * 2);
    ctx.stroke();
    ctx.lineWidth = 10;
    ctx.lineCap = "round";
    for (let i = 0; i < 3; i++) {
      const a = (i / 3) * Math.PI + Math.PI / 2;
      const cx = Math.cos(a);
      const cy = Math.sin(a);
      ctx.beginPath();
      ctx.moveTo(128 + cx * 64, 128 + cy * 64);
      ctx.lineTo(128 - cx * 64, 128 - cy * 64);
      ctx.stroke();
      for (const dir of [1, -1]) {
        for (const side of [0.6, -0.6]) {
          const bx = 128 + cx * 42 * dir;
          const by = 128 + cy * 42 * dir;
          ctx.beginPath();
          ctx.moveTo(bx, by);
          ctx.lineTo(bx + Math.cos(a + side) * 18 * dir, by + Math.sin(a + side) * 18 * dir);
          ctx.stroke();
        }
      }
    }
  }
  ctx.restore();
}

/** The board: the lawn in its lanes and rows, the rulers that say what lands where, beds and patch. */
function paintBoard(ctx: Ctx2D, w: number, h: number): void {
  const r = prng(5);
  // world -> pixel
  const X = (x: number) => w / 2 + x * PX;
  const Y = (y: number) => h / 2 - y * PX;
  const left = X(cellX(0) - CW / 2);
  const right = X(cellX(COLS - 1) + CW / 2);
  const top = Y(cellY(ROWS - 1) + CH / 2);
  const bottom = Y(cellY(0) - CH / 2);

  // the beds round the lawn
  ctx.fillStyle = "#3b2a1c";
  rr(ctx, left - 0.62 * PX, Y(PREVIEW_Y + 0.62), right - left + 1.24 * PX, Y(-5.38) - Y(PREVIEW_Y + 0.62), 26);
  ctx.fill();

  // where they come from: a strip of grey ground behind a low stone wall with a gap for each lane
  ctx.fillStyle = "#4b5563";
  ctx.fillRect(left, Y(PREVIEW_Y + 0.5), right - left, top - Y(PREVIEW_Y + 0.5));
  for (let i = 0; i < 260; i++) {
    ctx.fillStyle = r() < 0.5 ? "rgba(17,24,39,0.22)" : "rgba(209,213,219,0.12)";
    ctx.fillRect(left + r() * (right - left), Y(PREVIEW_Y + 0.5) + r() * (top - Y(PREVIEW_Y + 0.5)), 6 + r() * 16, 3);
  }
  ctx.fillStyle = "#9ca3af";
  ctx.strokeStyle = "#374151";
  ctx.lineWidth = 3;
  for (let c = 0; c <= COLS; c++) {
    const x = left + c * CW * PX;
    rr(ctx, x - 26, top - 30, 52, 44, 8);
    ctx.fill();
    ctx.stroke();
  }

  // the lawn, mown in a checker
  for (let row = 0; row < ROWS; row++) {
    for (let col = 0; col < COLS; col++) {
      ctx.fillStyle = (row + col) % 2 === 0 ? "#7ccf58" : "#6cbf4c";
      ctx.fillRect(X(cellX(col) - CW / 2), Y(cellY(row) + CH / 2), CW * PX + 1, CH * PX + 1);
    }
  }
  // grass: short strokes, lighter and darker
  ctx.lineWidth = 2;
  for (let i = 0; i < 5200; i++) {
    const gx = left + r() * (right - left);
    const gy = top + r() * (bottom - top);
    ctx.strokeStyle = r() < 0.5 ? "rgba(34,90,30,0.2)" : "rgba(214,255,170,0.22)";
    ctx.beginPath();
    ctx.moveTo(gx, gy);
    ctx.lineTo(gx + (r() - 0.5) * 5, gy - 5 - r() * 7);
    ctx.stroke();
  }
  // lanes
  ctx.strokeStyle = "rgba(255,255,255,0.4)";
  ctx.lineWidth = 3;
  if (typeof ctx.setLineDash === "function") ctx.setLineDash([14, 14]);
  for (let c = 1; c < COLS; c++) {
    ctx.beginPath();
    ctx.moveTo(left + c * CW * PX, top);
    ctx.lineTo(left + c * CW * PX, bottom);
    ctx.stroke();
  }
  if (typeof ctx.setLineDash === "function") ctx.setLineDash([]);
  ctx.strokeStyle = "rgba(30,70,26,0.9)";
  ctx.lineWidth = 6;
  ctx.strokeRect(left, top, right - left, bottom - top);

  // the vegetable patch
  const pTop = bottom + 10;
  const pBottom = Y(-5.3);
  ctx.fillStyle = "#6b4a2b";
  rr(ctx, left, pTop, right - left, pBottom - pTop, 16);
  ctx.fill();
  ctx.strokeStyle = "#c79a5b";
  ctx.lineWidth = 7;
  ctx.stroke();
  ctx.strokeStyle = "rgba(40,24,10,0.45)";
  ctx.lineWidth = 5;
  for (let i = 1; i < 5; i++) {
    const y = pTop + ((pBottom - pTop) * i) / 5;
    ctx.beginPath();
    ctx.moveTo(left + 16, y);
    ctx.lineTo(right - 16, y);
    ctx.stroke();
  }

  // beside the waiting row: they come down from here
  for (const side of [-1, 1]) {
    const sx = side < 0 ? left - 0.31 * PX : right + 0.31 * PX;
    const sy = Y(PREVIEW_Y);
    ctx.fillStyle = "#e5e7eb";
    ctx.strokeStyle = "#374151";
    ctx.lineWidth = 4;
    rr(ctx, sx - 40, sy - 26, 80, 52, 9);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = "#1f2937";
    ctx.beginPath();
    ctx.moveTo(sx - 16, sy - 10);
    ctx.lineTo(sx + 16, sy - 10);
    ctx.lineTo(sx, sy + 14);
    ctx.closePath();
    ctx.fill();
  }

  // the rulers. Rows: how far the ball has to carry. Lanes: where it has to be aimed.
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  for (let row = 0; row < ROWS; row++) {
    for (const side of [-1, 1]) {
      const sx = side < 0 ? left - 0.31 * PX : right + 0.31 * PX;
      const sy = Y(cellY(row));
      ctx.fillStyle = "#f5e6c4";
      ctx.strokeStyle = "#7c5a2e";
      ctx.lineWidth = 4;
      rr(ctx, sx - 40, sy - 26, 80, 52, 9);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = "#3b2a1c";
      ctx.font = "800 27px 'Avenir Next', 'Segoe UI', sans-serif";
      ctx.fillText(String((row + 1) * ROW_M), sx, sy - 5);
      ctx.font = "700 15px 'Avenir Next', 'Segoe UI', sans-serif";
      ctx.fillText("m", sx, sy + 15);
    }
  }
  for (let col = 0; col < COLS; col++) {
    const deg = (col - (COLS - 1) / 2) * LANE_DEG;
    const lx = X(cellX(col));
    const ly = pTop + 26;
    ctx.fillStyle = "rgba(20,12,6,0.6)";
    rr(ctx, lx - 62, ly - 19, 124, 38, 9);
    ctx.fill();
    ctx.fillStyle = "#fde68a";
    ctx.font = "800 24px 'Avenir Next', 'Segoe UI', sans-serif";
    ctx.fillText(deg === 0 ? "0°" : deg < 0 ? "◀ " + -deg + "°" : deg + "° ▶", lx, ly + 1);
  }

  // flowers in the side beds
  const petals = ["#f472b6", "#fde047", "#f97316", "#ffffff", "#c084fc", "#fb7185"];
  for (let i = 0; i < 70; i++) {
    const side = i % 2 === 0 ? -1 : 1;
    const fx = side < 0 ? left - (0.08 + r() * 0.5) * PX : right + (0.08 + r() * 0.5) * PX;
    const fy = top + r() * (pBottom - top);
    // (not on top of a ruler sign)
    const rowY = (fy - top) / (CH * PX);
    if (Math.abs(rowY - Math.floor(rowY) - 0.5) < 0.3 && fy < bottom) continue;
    const pr = 5 + r() * 4;
    ctx.fillStyle = petals[Math.floor(r() * petals.length)];
    for (let p = 0; p < 5; p++) {
      const a = (p / 5) * Math.PI * 2;
      ctx.beginPath();
      ctx.arc(fx + Math.cos(a) * pr, fy + Math.sin(a) * pr, pr * 0.8, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.fillStyle = "#facc15";
    ctx.beginPath();
    ctx.arc(fx, fy, pr * 0.6, 0, Math.PI * 2);
    ctx.fill();
  }
}

function paintCarrot(ctx: Ctx2D): void {
  ctx.fillStyle = "#16a34a";
  for (const [dx, rot] of [[-16, -0.5], [0, 0], [16, 0.5]] as const) {
    ctx.save();
    ctx.translate(64 + dx, 34);
    ctx.rotate(rot);
    ctx.beginPath();
    ctx.ellipse(0, -8, 8, 22, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
  ctx.fillStyle = "#f97316";
  ctx.strokeStyle = "#9a3412";
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(40, 40);
  ctx.quadraticCurveTo(64, 28, 88, 40);
  ctx.quadraticCurveTo(80, 96, 64, 122);
  ctx.quadraticCurveTo(48, 96, 40, 40);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.lineWidth = 3;
  for (const y of [58, 76, 94]) {
    ctx.beginPath();
    ctx.moveTo(52, y);
    ctx.lineTo(66, y + 3);
    ctx.stroke();
  }
}

function paintBall(ctx: Ctx2D): void {
  const g = ctx.createRadialGradient(52, 48, 6, 64, 64, 56);
  g.addColorStop(0, "#ffffff");
  g.addColorStop(1, "#cbd5e1");
  ctx.fillStyle = g;
  ctx.strokeStyle = "#475569";
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.arc(64, 64, 54, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = "rgba(100,116,139,0.35)";
  for (let i = 0; i < 12; i++) {
    const a = i * 2.4;
    const d = 14 + (i % 4) * 10;
    ctx.beginPath();
    ctx.arc(64 + Math.cos(a) * d, 64 + Math.sin(a) * d, 4.5, 0, Math.PI * 2);
    ctx.fill();
  }
}

function paintRing(ctx: Ctx2D, color: string, dashed: boolean): void {
  ctx.strokeStyle = color;
  ctx.lineWidth = 12;
  if (dashed && typeof ctx.setLineDash === "function") ctx.setLineDash([30, 18]);
  ctx.beginPath();
  ctx.arc(128, 128, 112, 0, Math.PI * 2);
  ctx.stroke();
  if (typeof ctx.setLineDash === "function") ctx.setLineDash([]);
}

function paintBurst(ctx: Ctx2D): void {
  ctx.fillStyle = "#fde047";
  ctx.strokeStyle = "#f97316";
  ctx.lineWidth = 6;
  ctx.beginPath();
  for (let i = 0; i < 24; i++) {
    const a = (i / 24) * Math.PI * 2;
    const rad = i % 2 === 0 ? 120 : 62;
    const x = 128 + Math.cos(a) * rad;
    const y = 128 + Math.sin(a) * rad;
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = "#ffffff";
  ctx.beginPath();
  ctx.arc(128, 128, 40, 0, Math.PI * 2);
  ctx.fill();
}

function paintText(ctx: Ctx2D, text: string, color: string): void {
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.font = "900 76px 'Avenir Next', 'Segoe UI', sans-serif";
  ctx.lineJoin = "round";
  ctx.lineWidth = 16;
  ctx.strokeStyle = "rgba(15,23,42,0.92)";
  ctx.strokeText(text, 384, 64);
  ctx.fillStyle = color;
  ctx.fillText(text, 384, 64);
}

function wrapText(ctx: Ctx2D, text: string, x: number, y: number, maxW: number, lineH: number): number {
  const words = text.split(" ");
  let line = "";
  for (const word of words) {
    const test = line ? line + " " + word : word;
    if (line && ctx.measureText(test).width > maxW) {
      ctx.fillText(line, x, y);
      y += lineH;
      line = word;
    } else line = test;
  }
  if (line) ctx.fillText(line, x, y);
  return y + lineH;
}

/** The card beside the board: who is who, and what each does on its turn. */
function paintLegend(ctx: Ctx2D, w: number, h: number): void {
  ctx.fillStyle = "rgba(22,34,46,0.9)";
  rr(ctx, 4, 4, w - 8, h - 8, 10);
  ctx.fill();
  ctx.strokeStyle = "rgba(255,255,255,0.18)";
  ctx.lineWidth = 3;
  ctx.stroke();
  ctx.textAlign = "left";
  ctx.textBaseline = "alphabetic";
  ctx.fillStyle = "#fde68a";
  ctx.font = "900 34px 'Avenir Next', 'Segoe UI', sans-serif";
  ctx.fillText(L("VEM SKA DU SKJUTA?", "WHO DO YOU SHOOT?"), 30, 62);
  ctx.fillStyle = "#cbd5e1";
  ctx.font = "600 23px 'Avenir Next', 'Segoe UI', sans-serif";
  let y = wrapText(ctx, L("Ett slag per tur. Riktningen väljer bana, längden väljer rad. Sedan går horden ett steg.", "One shot a turn. Your aim picks the lane, your distance the row. Then the horde takes a step."), 30, 100, w - 60, 30);
  y += 6;
  const rows: { kind?: FoeKind; pickup?: PickupKind; name: string; rule: string }[] = [
    { kind: "walker", name: L("Vandrare", "Walker"), rule: L("En ruta per tur.", "One square a turn.") },
    { kind: "runner", name: L("Springare", "Runner"), rule: L("Två rutor per tur – framme på halva tiden!", "Two squares a turn – there in half the time!") },
    { kind: "brute", name: L("Bjässe", "Brute"), rule: L("Tål tre träffar. Går varannan tur.", "Takes three hits. Moves every other turn.") },
    { kind: "sneak", name: L("Smygare", "Sneak"), rule: L("Gömmer sig i löven varannan tur – då går den inte att träffa.", "Hides in the leaves every other turn – it cannot be hit then.") },
    { kind: "caller", name: L("Ropare", "Caller"), rule: L("Ropar in en ny vandrare varannan tur.", "Calls in another walker every second turn.") },
    { pickup: "bomb", name: L("Bomb", "Bomb"), rule: L("Träffa den: allt på de nio rutorna runt om smäller.", "Hit it: everything on the nine squares round it goes up.") },
    { pickup: "frost", name: L("Frost", "Frost"), rule: L("Träffa den: hela horden står still en tur.", "Hit it: the whole horde stands still for a turn.") },
  ];
  const rowH = (h - y - 26) / rows.length;
  for (const row of rows) {
    ctx.save();
    ctx.translate(26, y + (rowH - 92) / 2);
    if (row.kind) paintFoe(ctx, row.kind, row.kind === "brute" ? 3 : row.kind === "caller" ? 2 : 1, row.kind === "brute" ? 3 : row.kind === "caller" ? 2 : 1, "normal", 92);
    else if (row.pickup) paintPickup(ctx, row.pickup, 92);
    ctx.restore();
    ctx.fillStyle = "#ffffff";
    ctx.font = "800 28px 'Avenir Next', 'Segoe UI', sans-serif";
    ctx.textAlign = "left";
    ctx.fillText(row.name, 136, y + rowH / 2 - 14);
    ctx.fillStyle = "#cbd5e1";
    ctx.font = "600 21px 'Avenir Next', 'Segoe UI', sans-serif";
    wrapText(ctx, row.rule, 136, y + rowH / 2 + 14, w - 136 - 28, 25);
    y += rowH;
  }
}

type Phase = "aim" | "flight" | "impact" | "enemy" | "over";
type View = { mesh: THREE.Mesh; mat: THREE.MeshBasicMaterial; key: string; size: number; seed: number };
type Tween = { t: number; dur: number; delay: number; step?: (k: number) => void; done?: () => void };

const FOE_NAME: Record<FoeKind, [string, string]> = {
  walker: ["Vandrare", "Walker"],
  runner: ["Springare", "Runner"],
  brute: ["Bjässe", "Brute"],
  sneak: ["Smygare", "Sneak"],
  caller: ["Ropare", "Caller"],
};

const ease = (k: number) => 1 - (1 - k) * (1 - k);

export class ClassicGardenMode implements GameMode {
  readonly id = "garden-board" as const;
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.OrthographicCamera(-9.7, 9.7, VIEW_HALF_H, -VIEW_HALF_H, -10, 10);

  board: GardenBoard;
  phase: Phase = "aim";
  /** What the last shot did (for the tests and the read-out). */
  lastResult: ShotResult | null = null;

  private readonly audio: GameAudio;
  private readonly ctx: ModeContext;
  private readonly world = new THREE.Group();
  private readonly quad = new THREE.PlaneGeometry(1, 1);
  private readonly textures = new Map<string, THREE.Texture | null>();
  private readonly foeViews = new Map<number, View>();
  private readonly pickupViews = new Map<number, View>();
  private ghosts: View[] = [];
  private readonly carrots: View[] = [];
  private readonly ball: View;
  private readonly ballShadow: View;
  private readonly urgentRing: View;
  private readonly landRing: View;
  private legend: View | null = null;
  private tweens: Tween[] = [];
  private clock = 0;
  private shake = 0;
  private kids = false;
  private seedBase = 1;
  private unsubLocale: (() => void) | null = null;

  constructor(audio: GameAudio, ctx: ModeContext) {
    this.audio = audio;
    this.ctx = ctx;
    this.scene.background = new THREE.Color(0x1d3a22);
    this.scene.userData.flat = true; // drawn flat: shown as drawn, without the 3D games' bloom and grade
    this.camera.position.set(0, 0, 5);
    this.world.position.y = -0.3; // room for the call-out above the board
    this.scene.add(this.world);
    this.board = new GardenBoard(this.seedBase);

    const boardW = COLS * CW + 1.3;
    const boardH = 11.0;
    const boardTex = canvasTexture(Math.round(boardW * PX), Math.round(boardH * PX), (c) => paintBoard(c, Math.round(boardW * PX), Math.round(boardH * PX)));
    const boardMesh = this.sprite(boardTex, 0x6cbf4c, boardW, boardH, 0);
    this.world.add(boardMesh.mesh);

    for (let i = 0; i < MAX_HEARTS; i++) {
      const v = this.sprite(this.tex("carrot", 128, 128, paintCarrot), 0xf97316, 0.62, 0.62, 2);
      v.mesh.position.set((i - (MAX_HEARTS - 1) / 2) * CW, PATCH_Y - 0.12, 0);
      this.world.add(v.mesh);
      this.carrots.push(v);
    }
    this.ballShadow = this.sprite(this.tex("shadow", 64, 64, (c) => {
      c.fillStyle = "rgba(0,0,0,0.35)";
      c.beginPath();
      c.arc(32, 32, 28, 0, Math.PI * 2);
      c.fill();
    }), 0x000000, 0.3, 0.3, 5);
    this.ball = this.sprite(this.tex("ball", 128, 128, paintBall), 0xffffff, 0.34, 0.34, 9);
    this.urgentRing = this.sprite(this.tex("ring-gold", 256, 256, (c) => paintRing(c, "#fde047", true)), 0xfde047, 1.08, 1.08, 3);
    this.landRing = this.sprite(this.tex("ring-white", 256, 256, (c) => paintRing(c, "#ffffff", false)), 0xffffff, 0.5, 0.5, 6);
    this.urgentRing.mesh.visible = false;
    this.landRing.mesh.visible = false;
    this.world.add(this.ballShadow.mesh, this.ball.mesh, this.urgentRing.mesh, this.landRing.mesh);
    this.buildLegend();
    this.unsubLocale = onLocaleChange(() => {
      this.buildLegend();
      if (this.phase === "aim") this.announceTurn();
    });
  }

  // ---------------------------------------------------------------- drawing helpers

  private tex(key: string, w: number, h: number, paint: (ctx: Ctx2D) => void): THREE.Texture | null {
    if (!this.textures.has(key)) this.textures.set(key, canvasTexture(w, h, paint));
    return this.textures.get(key) ?? null;
  }

  private sprite(tex: THREE.Texture | null, fallback: number, w: number, h: number, order: number): View {
    const mat = new THREE.MeshBasicMaterial({ color: tex ? 0xffffff : fallback, transparent: true, depthTest: false, depthWrite: false, toneMapped: false });
    if (tex) mat.map = tex;
    const mesh = new THREE.Mesh(this.quad, mat);
    mesh.scale.set(w, h, 1);
    mesh.renderOrder = order;
    return { mesh, mat, key: "", size: w, seed: Math.random() * 10 };
  }

  private foeTexture(f: Pick<Foe, "kind" | "hp" | "maxHp" | "hidden" | "frozen">): { key: string; tex: THREE.Texture | null } {
    const state = f.hidden ? "hidden" : f.frozen ? "frozen" : "normal";
    const key = "foe-" + f.kind + "-" + f.hp + "-" + state;
    return { key, tex: this.tex(key, 256, 256, (c) => paintFoe(c, f.kind, f.hp, f.maxHp, state)) };
  }

  private setFoeLook(v: View, f: Foe): void {
    const { key, tex } = this.foeTexture(f);
    if (v.key === key) return;
    v.key = key;
    v.mat.map = tex;
    v.mat.color.set(tex ? 0xffffff : new THREE.Color(KIND_RIM[f.kind]).getHex());
    v.mat.needsUpdate = true;
  }

  private buildLegend(): void {
    if (this.legend) {
      this.world.remove(this.legend.mesh);
      this.legend.mat.map?.dispose();
      this.legend.mat.dispose();
    }
    const w = 4.25;
    const h = 8.6;
    const tex = canvasTexture(Math.round(w * PX), Math.round(h * PX), (c) => paintLegend(c, Math.round(w * PX), Math.round(h * PX)));
    this.legend = this.sprite(tex, 0x16222e, w, h, 1);
    this.legend.mesh.position.set(-(COLS * CW) / 2 - 0.9 - w / 2, 0.55, 0);
    this.legend.mesh.visible = tex !== null;
    this.world.add(this.legend.mesh);
  }

  private popup(text: string, color: string, x: number, y: number, size = 2.6): void {
    const tex = canvasTexture(768, 128, (c) => paintText(c, text, color));
    if (!tex) return;
    const v = this.sprite(tex, 0xffffff, size, size / 6, 12);
    v.mesh.position.set(x, y, 0);
    this.world.add(v.mesh);
    this.tween(1.25, (k) => {
      v.mesh.position.y = y + ease(k) * 0.9;
      v.mat.opacity = k < 0.7 ? 1 : 1 - (k - 0.7) / 0.3;
      const s = k < 0.15 ? 0.6 + (k / 0.15) * 0.4 : 1;
      v.mesh.scale.set(size * s, (size / 6) * s, 1);
    }, () => {
      this.world.remove(v.mesh);
      tex.dispose();
      v.mat.dispose();
    });
  }

  private burst(x: number, y: number, scale = 1.5): void {
    const v = this.sprite(this.tex("burst", 256, 256, paintBurst), 0xfde047, 0.2, 0.2, 8);
    v.mesh.position.set(x, y, 0);
    this.world.add(v.mesh);
    this.tween(0.38, (k) => {
      const s = 0.3 + ease(k) * scale;
      v.mesh.scale.set(s, s, 1);
      v.mesh.rotation.z = k * 0.8;
      v.mat.opacity = 1 - k * k;
    }, () => {
      this.world.remove(v.mesh);
      v.mat.dispose();
    });
  }

  private tween(dur: number, step?: (k: number) => void, done?: () => void, delay = 0): void {
    this.tweens.push({ t: 0, dur: Math.max(0.0001, dur), delay, step, done });
  }

  private sfx(name: keyof GameAudio, ...args: unknown[]): void {
    const fn = (this.audio as unknown as Record<string, unknown>)[name as string];
    if (typeof fn === "function") (fn as (...a: unknown[]) => void).apply(this.audio, args);
  }

  // ---------------------------------------------------------------- the pieces on the board

  /** Bring the pieces in line with the rules' board (new ones appear, looks change); positions are set by the callers that animate. */
  private syncViews(placeNew = true): void {
    for (const f of this.board.foes) {
      let v = this.foeViews.get(f.id);
      if (!v) {
        v = this.sprite(null, 0xffffff, 0.94, 0.94, 4);
        this.foeViews.set(f.id, v);
        this.world.add(v.mesh);
        if (placeNew) v.mesh.position.set(cellX(f.col), cellY(f.row), 0);
      }
      this.setFoeLook(v, f);
    }
    for (const p of this.board.pickups) {
      if (this.pickupViews.has(p.id)) continue;
      const v = this.sprite(this.tex("pickup-" + p.kind, 256, 256, (c) => paintPickup(c, p.kind)), p.kind === "bomb" ? 0xfde047 : 0x38bdf8, 0.78, 0.78, 3);
      v.mesh.position.set(cellX(p.col), cellY(p.row), 0);
      this.pickupViews.set(p.id, v);
      this.world.add(v.mesh);
      this.tween(0.3, (k) => v.mesh.scale.setScalar(0.78 * (0.3 + 0.7 * ease(k) + Math.sin(k * Math.PI) * 0.2)));
    }
    for (const [id, v] of this.pickupViews) {
      if (this.board.pickups.some((p) => p.id === id)) continue;
      this.pickupViews.delete(id);
      this.fadeOut(v, 0.25);
    }
  }

  private fadeOut(v: View, dur: number, grow = 0.4): void {
    const base = v.mesh.scale.x;
    this.tween(dur, (k) => {
      v.mat.opacity = 1 - k;
      v.mesh.scale.setScalar(base * (1 + k * grow));
    }, () => {
      this.world.remove(v.mesh);
      v.mat.dispose();
    });
  }

  /** The arrivals waiting above the board: who comes on next turn, and in which lane. */
  private showIncoming(): void {
    for (const g of this.ghosts) this.fadeOut(g, 0.15, 0);
    this.ghosts = [];
    for (const a of this.board.incoming) {
      const hp = a.kind === "brute" ? 3 : a.kind === "caller" ? 2 : 1;
      const { tex } = this.foeTexture({ kind: a.kind, hp, maxHp: hp, hidden: false, frozen: false });
      const g = this.sprite(tex, new THREE.Color(KIND_RIM[a.kind]).getHex(), 0.7, 0.7, 3);
      g.mat.opacity = 0.62;
      g.mesh.position.set(cellX(a.col), PREVIEW_Y + 0.02, 0);
      this.world.add(g.mesh);
      this.ghosts.push(g);
    }
  }

  private showHearts(): void {
    this.carrots.forEach((c, i) => {
      c.mesh.visible = i < this.board.hearts;
    });
  }

  // ---------------------------------------------------------------- the game

  start(): void {
    this.restart();
  }

  restart(seed?: number): void {
    this.seedBase = seed ?? ((this.seedBase * 48271 + 11) % 2147483647 || 1);
    this.board = new GardenBoard(this.seedBase);
    for (const v of this.foeViews.values()) {
      this.world.remove(v.mesh);
      v.mat.dispose();
    }
    this.foeViews.clear();
    for (const v of this.pickupViews.values()) {
      this.world.remove(v.mesh);
      v.mat.dispose();
    }
    this.pickupViews.clear();
    this.tweens = [];
    this.kids = getPlayerProfile() === "kids";
    this.lastResult = null;
    this.ctx.showResults(false);
    this.ctx.showStats(null);
    this.ctx.setChoice(null);
    this.syncViews();
    this.showIncoming();
    this.showHearts();
    this.placeBallOnTee();
    this.phase = "aim";
    this.announceTurn();
  }

  private placeBallOnTee(): void {
    this.ball.mesh.position.set(TEE_X, TEE_Y, 0);
    this.ball.mesh.scale.setScalar(0.34);
    this.ball.mesh.visible = true;
    this.ballShadow.mesh.position.set(TEE_X + 0.04, TEE_Y - 0.05, 0);
    this.ballShadow.mesh.scale.setScalar(0.3);
  }

  /** The call-out for the turn: where the game stands and which one to shoot, with the numbers that hit it. */
  private announceTurn(): void {
    const b = this.board;
    const head = L("Nivå ", "Level ") + b.level + L(" · Tur ", " · Turn ") + (b.turn + 1);
    const f = b.mostUrgent();
    if (!f) {
      this.urgentRing.mesh.visible = false;
      this.ctx.setHint(head + (b.pickups.length || b.incoming.length ? L(" — lugnt just nu: nästa gäng syns överst", " — quiet for now: the next lot shows at the top") : ""));
      return;
    }
    const aim = GardenBoard.aimOf(f);
    const dir = aim.directionDeg === 0 ? L("rakt fram", "straight") : Math.abs(aim.directionDeg) + "° " + (aim.directionDeg < 0 ? L("vänster", "left") : L("höger", "right"));
    this.urgentRing.mesh.visible = true;
    this.urgentRing.mesh.position.set(cellX(f.col), cellY(f.row), 0);
    this.ctx.setHint(head + L(" — skjut först: ", " — shoot first: ") + L(FOE_NAME[f.kind][0], FOE_NAME[f.kind][1]) + " · " + aim.carryM + " m · " + dir);
  }

  gates(): { ready: boolean; shot: boolean } {
    return { ready: true, shot: this.phase === "aim" };
  }

  onBallReady(_event: BallReadyEvent): void {}

  onImpact(): void {
    if (this.phase === "aim") this.audio.hit();
  }

  onShot(event: ShotEvent): void {
    if (this.phase !== "aim") return;
    if (event.side === "unknown") {
      this.ctx.setHint(L("Kunde inte läsa riktningen. Slå igen!", "Could not read direction. Swing again!"));
      this.audio.retry();
      return;
    }
    const launch = launchFromShot(event);
    const carry = event.totalDistance ?? simulateCarry({ ballSpeedMs: launch.ballSpeedMs, launchAngle: launch.launchAngle, backspinRpm: launch.backspinRpm }).carry;
    this.playShot(GardenBoard.cellOf(carry, launch.direction), { carry, direction: launch.direction, ballSpeedMs: launch.ballSpeedMs, launchAngle: launch.launchAngle, measured: event.totalDistance !== undefined });
  }

  /** A shot at a square (the tests come in here too). */
  playShot(cell: Cell | null, data?: { carry: number; direction: number; ballSpeedMs: number; launchAngle: number; measured: boolean }): void {
    if (this.phase !== "aim") return;
    this.phase = "flight";
    this.kids = getPlayerProfile() === "kids";
    this.urgentRing.mesh.visible = false;
    const res = this.board.resolveShot(cell, this.kids ? 2 : 1);
    this.lastResult = res;
    this.ctx.setHint("");
    this.audio.whoosh();
    if (data) {
      this.ctx.showStats({
        shotLabel: L("Tur ", "Turn ") + (this.board.turn + 1),
        measured: data.measured,
        distanceM: Math.round(data.carry),
        ballSpeedMs: data.ballSpeedMs,
        launchAngleDeg: (data.launchAngle * 180) / Math.PI,
        scoreLabel: L("Poäng", "Score"),
        scoreValue: String(this.board.score),
      });
    }
    // the ball: up off the tee (it grows as it climbs) and down on its square
    const tx = cell ? cellX(cell.col) : TEE_X + Math.sin(data?.direction ?? 0) * 0.5;
    const ty = cell ? cellY(cell.row) : TEE_Y + 0.55;
    const dur = cell ? 0.55 + cell.row * 0.05 : 0.3;
    this.tween(dur, (k) => {
      const x = TEE_X + (tx - TEE_X) * k;
      const y = TEE_Y + (ty - TEE_Y) * k;
      const lift = Math.sin(k * Math.PI);
      this.ball.mesh.position.set(x, y + lift * 0.35, 0);
      this.ball.mesh.scale.setScalar(0.34 * (1 + lift * 1.5));
      this.ballShadow.mesh.position.set(x + 0.05 + lift * 0.25, y - 0.06 - lift * 0.3, 0);
      this.ballShadow.mesh.scale.setScalar(0.3 * (1 + lift * 0.9));
    }, () => this.landed(res, tx, ty));
  }

  private landed(res: ShotResult, x: number, y: number): void {
    this.phase = "impact";
    this.landRing.mesh.visible = true;
    this.landRing.mesh.position.set(x, y, 0);
    this.tween(0.5, (k) => {
      this.landRing.mesh.scale.setScalar(0.4 + ease(k) * 0.7);
      this.landRing.mat.opacity = 1 - k;
    }, () => {
      this.landRing.mesh.visible = false;
    });
    const struck = res.struck;
    if (struck && res.landed && (struck.col !== res.landed.col || struck.row !== res.landed.row)) {
      // a bounce on to the neighbour
      this.audio.bounce();
      const bx = cellX(struck.col);
      const by = cellY(struck.row);
      this.tween(0.22, (k) => {
        const lift = Math.sin(k * Math.PI);
        this.ball.mesh.position.set(x + (bx - x) * k, y + (by - y) * k + lift * 0.18, 0);
        this.ball.mesh.scale.setScalar(0.34 * (1 + lift * 0.5));
      }, () => this.applyHit(res, bx, by));
    } else this.applyHit(res, x, y);
  }

  private applyHit(res: ShotResult, x: number, y: number): void {
    this.ball.mesh.visible = false;
    this.ballShadow.mesh.position.set(-99, -99, 0);
    if (res.miss) {
      this.audio.retry();
      this.popup(
        res.miss === "short" ? L("FÖR KORT", "TOO SHORT") : res.miss === "hidden" ? L("GÖMD!", "HIDDEN!") : L("MISS", "MISS"),
        "#e2e8f0",
        Math.max(-3.4, Math.min(3.4, x)),
        y + 0.4,
      );
    }
    if (res.pickup === "bomb") {
      this.audio.explode();
      this.shake = 0.35;
      for (const c of res.blast) this.burst(cellX(c.col), cellY(c.row), 1.9);
      this.popup("BOOM!", "#fb923c", x, y + 0.5, 3.2);
    } else if (res.pickup === "frost") {
      this.audio.sparkle();
      this.popup(L("FRYST!", "FROZEN!"), "#7dd3fc", x, y + 0.5, 3.0);
    }
    for (const f of res.killed) {
      const v = this.foeViews.get(f.id);
      if (!v) continue;
      this.foeViews.delete(f.id);
      this.burst(v.mesh.position.x, v.mesh.position.y);
      this.fadeOut(v, 0.3, 0.6);
    }
    if (res.killed.length) {
      this.audio.slap();
      this.popup("+" + res.points, "#fde047", x, y + 0.45);
    } else if (res.damaged.length) {
      this.audio.blockHit();
      this.burst(x, y, 1.0);
      this.popup(L("TRÄFF!", "HIT!"), "#fca5a5", x, y + 0.45);
    }
    for (const d of res.damaged) {
      const v = this.foeViews.get(d.id);
      if (!v) continue;
      const base = v.mesh.position.x;
      this.tween(0.3, (k) => {
        v.mesh.position.x = base + Math.sin(k * Math.PI * 6) * 0.08 * (1 - k);
      }, () => {
        v.mesh.position.x = base;
      });
    }
    this.syncViews();
    this.tween(0.7, undefined, () => this.hordeTurn());
  }

  /** The horde's step, played out: they move, the new ones come on, the next ones show. */
  private hordeTurn(): void {
    this.phase = "enemy";
    const before = this.board.level;
    const step = this.board.enemyStep();
    this.ctx.setHint(L("Hordens tur …", "The horde moves …"));
    if (step.moves.length) this.sfx("zombieDance");
    for (const m of step.moves) {
      const v = this.foeViews.get(m.id);
      if (!v) continue;
      const fx = v.mesh.position.x;
      const fy = v.mesh.position.y;
      const breach = m.to.row < 0;
      const ty = breach ? PATCH_Y : cellY(m.to.row);
      const hops = Math.max(1, m.from.row - Math.max(m.to.row, -1));
      this.tween(0.5, (k) => {
        const e = ease(k);
        v.mesh.position.set(fx, fy + (ty - fy) * e + Math.abs(Math.sin(k * Math.PI * hops)) * 0.12, 0);
      }, () => {
        if (!breach) return;
        this.foeViews.delete(m.id);
        this.fadeOut(v, 0.3, -0.3);
        this.popup(L("−1 MOROT", "−1 CARROT"), "#f87171", fx, PATCH_Y + 0.5);
        this.shake = 0.3;
        this.audio.collapse();
        this.showHearts();
      });
    }
    // the arrivals walk on from the row above the board
    for (const f of step.spawned) {
      const v = this.sprite(null, 0xffffff, 0.94, 0.94, 4);
      this.setFoeLook(v, f);
      this.foeViews.set(f.id, v);
      this.world.add(v.mesh);
      v.mesh.position.set(cellX(f.col), PREVIEW_Y, 0);
      v.mesh.scale.setScalar(0.7);
      this.tween(0.5, (k) => {
        v.mesh.position.y = PREVIEW_Y + (cellY(f.row) - PREVIEW_Y) * ease(k);
        v.mesh.scale.setScalar(0.7 + 0.24 * k);
      });
    }
    for (const g of this.ghosts) this.fadeOut(g, 0.2, 0);
    this.ghosts = [];
    this.tween(0.55, undefined, () => {
      this.syncViews();
      this.showIncoming();
      this.showHearts();
      if (step.levelCleared) {
        this.audio.podiumFanfare();
        this.popup(L("NIVÅ ", "LEVEL ") + before + L(" KLAR! +", " CLEARED! +") + 100 * before, "#86efac", 0, 0.6, 6.4);
      }
    });
    this.tween(step.levelCleared ? 1.6 : 0.85, undefined, () => {
      if (this.board.over) {
        this.finish();
        return;
      }
      this.placeBallOnTee();
      this.phase = "aim";
      this.announceTurn();
    });
  }

  private finish(): void {
    this.phase = "over";
    this.urgentRing.mesh.visible = false;
    const b = this.board;
    this.ctx.showResults(
      true,
      L("Trädgårdskriget: nivå ", "Garden Warfare: level ") + b.level + " · " + b.kills + L(" nedskjutna · ", " knocked out · ") + b.score + L(" poäng", " points"),
    );
    this.ctx.setChoice({
      left: t("common.playAgain"),
      right: t("common.menu"),
      prompt: L("Vänster: Spela igen · Höger: Meny", "Left: Play again · Right: Menu"),
      onLeft: () => this.restart(),
      onRight: () => this.ctx.enterWorld(),
      onStraightDouble: () => this.ctx.enterWorld(),
    });
  }

  update(dt: number): void {
    const step = Math.min(dt, 0.1);
    this.clock += step;
    // tweens (those added while stepping wait for the next frame)
    const list = this.tweens;
    this.tweens = [];
    const keep: Tween[] = [];
    for (const tw of list) {
      if (tw.delay > 0) {
        tw.delay -= step;
        keep.push(tw);
        continue;
      }
      tw.t += step;
      const k = Math.min(1, tw.t / tw.dur);
      tw.step?.(k);
      if (k >= 1) tw.done?.();
      else keep.push(tw);
    }
    this.tweens = [...keep, ...this.tweens];

    // the pieces breathe a little; the one to shoot first is ringed
    for (const v of this.foeViews.values()) v.mesh.rotation.z = Math.sin(this.clock * 2.2 + v.seed) * 0.05;
    for (const v of this.pickupViews.values()) v.mesh.rotation.z = Math.sin(this.clock * 1.6 + v.seed) * 0.12;
    for (const g of this.ghosts) g.mesh.position.y = PREVIEW_Y + 0.02 + Math.sin(this.clock * 3 + g.seed) * 0.05;
    if (this.urgentRing.mesh.visible) {
      this.urgentRing.mesh.rotation.z = -this.clock * 0.8;
      this.urgentRing.mesh.scale.setScalar(1.08 + Math.sin(this.clock * 5) * 0.06);
    }
    this.shake = Math.max(0, this.shake - step * 1.6);
    this.camera.position.set(Math.sin(this.clock * 61) * this.shake * 0.18, Math.cos(this.clock * 53) * this.shake * 0.18, 5);
  }

  render(renderer: THREE.WebGLRenderer): void {
    renderer.render(this.scene, this.camera);
  }

  resize(width: number, height: number): void {
    // the whole board and the card beside it always fit
    const aspect = width / Math.max(height, 1);
    const halfH = Math.max(VIEW_HALF_H, 9.72 / Math.max(aspect, 0.1));
    this.camera.top = halfH;
    this.camera.bottom = -halfH;
    this.camera.left = -halfH * aspect;
    this.camera.right = halfH * aspect;
    this.camera.updateProjectionMatrix();
  }

  dispose(): void {
    this.unsubLocale?.();
    this.unsubLocale = null;
    for (const tex of this.textures.values()) tex?.dispose();
    this.textures.clear();
    this.scene.traverse((o) => {
      const m = o as THREE.Mesh;
      if (m.isMesh) {
        const mat = m.material as THREE.MeshBasicMaterial;
        if (!this.isShared(mat.map)) mat.map?.dispose();
        mat.dispose();
      }
    });
    this.quad.dispose();
  }

  private isShared(tex: THREE.Texture | null): boolean {
    if (!tex) return true;
    for (const t2 of this.textures.values()) if (t2 === tex) return true;
    return false;
  }
}
