// ============================================================================
// A board that shows what the players have found in a world (core/collection.ts):
// a timber sign on two posts with the world's name, how much of it is found, and
// its eight finds, the ones not found yet as shapes. It stands where a game has
// no better way of showing them: the trophy cabinet beside the goal in the
// penalty games, the garden patch beside the zombie field, and on the tee of
// every golf course that belongs to a world (the safari book on the animal
// courses, the stable on the horse course, and so on).
//
// The pictures are the book's own (ui/collectionArt.ts), drawn on a canvas. A new
// find is drawn the moment it is made. Where there is no canvas (the Node tests)
// the board is a plain plank.
// ============================================================================
import * as THREE from "three";
import { collectionWorld, worldOfGame, type CollectionWorld, type CollectionWorldId, type Find } from "../../core/collection";
import { partyFound } from "../../core/collectionParty";
import { onPlayersChange } from "../../core/players";
import { getLocale } from "../../i18n/index";
import { isKidsMode, onPlayerProfileChange } from "../../core/playerProfile";
import { findArt } from "../../ui/collectionArt";

export type FindBoard = { group: THREE.Group; dispose(): void };

export type FindBoardOptions = {
  /** How wide the board is (m); its height follows. */
  width?: number;
  /** How many are playing, for a game that keeps its own count (a golf round). */
  seats?: () => number;
};

const W = 768;
const H = 512;
const EMOJI_FONT = '"Apple Color Emoji", "Segoe UI Emoji", "Noto Color Emoji", sans-serif';
const TEXT_FONT = '"Arial Rounded MT Bold", "Avenir Next", "Segoe UI", sans-serif';

/** A find's picture as an image the canvas can draw (null: an emoji, drawn as text). */
const pictures = new Map<string, HTMLImageElement>();

function pictureOf(find: Find, onLoad: () => void): HTMLImageElement | null {
  if (find.look.kind === "emoji" || typeof Image === "undefined") return null;
  const key = JSON.stringify(find.look);
  let img = pictures.get(key);
  if (!img) {
    img = new Image();
    const svg = findArt(find.look).replace(/^<svg[^>]*>/, '<svg xmlns="http://www.w3.org/2000/svg" width="192" height="192" viewBox="0 0 64 64">');
    img.src = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(svg);
    pictures.set(key, img);
  }
  if (!img.complete) img.addEventListener("load", onLoad, { once: true });
  return img;
}

function canvas2d(width: number, height: number): { canvas: HTMLCanvasElement; ctx: CanvasRenderingContext2D } | null {
  if (typeof document === "undefined") return null;
  try {
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext?.("2d");
    if (!ctx || typeof ctx.fillRect !== "function" || typeof ctx.drawImage !== "function" || typeof ctx.fillText !== "function") return null;
    // a stand-in canvas (the tests' page) has the calls and measures nothing
    if (typeof ctx.measureText !== "function" || typeof ctx.measureText("x")?.width !== "number") return null;
    return { canvas, ctx };
  } catch {
    return null;
  }
}

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number): void {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

/** Draws the board: timber, the world's name and count, the finds in two rows of four. */
function paint(ctx: CanvasRenderingContext2D, world: CollectionWorld, have: number, scratch: { canvas: HTMLCanvasElement; ctx: CanvasRenderingContext2D } | null, redraw: () => void): void {
  const sv = getLocale() === "sv";
  // planks
  ctx.fillStyle = "#7b5232";
  ctx.fillRect(0, 0, W, H);
  for (let i = 0; i < 6; i++) {
    const y = (i * H) / 6;
    ctx.fillStyle = i % 2 ? "rgba(255, 220, 170, 0.07)" : "rgba(40, 20, 8, 0.10)";
    ctx.fillRect(0, y, W, H / 6);
    ctx.fillStyle = "rgba(30, 14, 6, 0.45)";
    ctx.fillRect(0, y, W, 3);
  }
  // the panel the finds are pinned to
  ctx.fillStyle = "rgba(24, 18, 30, 0.78)";
  roundRect(ctx, 22, 20, W - 44, H - 40, 26);
  ctx.fill();
  ctx.strokeStyle = "#ffd257";
  ctx.lineWidth = 5;
  ctx.stroke();

  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillStyle = "#fff3cf";
  ctx.font = `800 50px ${TEXT_FONT}`;
  const title = (sv ? world.sv : world.en) + "  ";
  const count = have + "/" + world.finds.length;
  const titleW = ctx.measureText(title).width;
  const countW = ctx.measureText(count).width;
  const left = W / 2 - (titleW + countW) / 2;
  ctx.textAlign = "left";
  ctx.fillText(title, left, 68);
  ctx.fillStyle = "#ffd257";
  ctx.fillText(count, left + titleW, 68);
  ctx.textAlign = "center";

  const cols = 4;
  const cellW = (W - 80) / cols;
  const size = 132;
  world.finds.forEach((find, i) => {
    const cx = 40 + cellW * (i % cols) + cellW / 2;
    const top = 112 + Math.floor(i / cols) * 192;
    const found = i < have;
    const img = pictureOf(find, redraw);
    // a find not made yet is its shape only: drawn aside and filled with one pale colour
    const target = found || !scratch ? ctx : scratch.ctx;
    const ox = found || !scratch ? cx - size / 2 : 0;
    const oy = found || !scratch ? top : 0;
    if (target !== ctx) {
      target.globalCompositeOperation = "source-over";
      target.clearRect(0, 0, size, size);
    }
    if (img) {
      if (img.complete && img.naturalWidth > 0) target.drawImage(img, ox, oy, size, size);
    } else if (find.look.kind === "emoji") {
      target.font = `${Math.round(size * 0.8)}px ${EMOJI_FONT}`;
      target.textAlign = "center";
      target.textBaseline = "middle";
      target.fillStyle = "#ffffff";
      target.fillText(find.look.emoji, ox + size / 2, oy + size / 2 + 6);
    }
    if (target !== ctx && scratch) {
      target.globalCompositeOperation = "source-in";
      target.fillStyle = "rgba(255, 255, 255, 0.2)";
      target.fillRect(0, 0, size, size);
      ctx.drawImage(scratch.canvas, 0, 0, size, size, cx - size / 2, top, size, size);
    }
    ctx.font = `800 27px ${TEXT_FONT}`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillStyle = found ? "#fffaf0" : "rgba(255, 250, 240, 0.4)";
    ctx.fillText(found ? (sv ? find.sv : find.en) : "?", cx, top + size + 24, cellW - 8);
  });
}

/** A board for a world's finds, standing on y = 0 and facing +z. */
export function buildFindBoard(worldId: CollectionWorldId, options: FindBoardOptions = {}): FindBoard | null {
  const world = collectionWorld(worldId);
  if (!world) return null;
  const width = options.width ?? 2.3;
  const height = (width * H) / W;
  const group = new THREE.Group();

  const timber = new THREE.MeshStandardMaterial({ color: 0x6b4526, roughness: 0.82, metalness: 0.02 });
  const surface = canvas2d(W, H);
  const scratch = canvas2d(160, 160);
  const texture = surface ? new THREE.CanvasTexture(surface.canvas) : null;
  if (texture) {
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.anisotropy = 4;
  }
  // lit by the scene like the timber round it, and a little by itself so that it reads at dusk
  const face = texture
    ? new THREE.MeshStandardMaterial({ map: texture, emissive: 0xffffff, emissiveMap: texture, emissiveIntensity: 0.28, roughness: 0.6, metalness: 0 })
    : timber;
  const boardGeo = new THREE.BoxGeometry(width, height, 0.08);
  const postGeo = new THREE.CylinderGeometry(0.06, 0.075, 1, 10);
  const board = new THREE.Mesh(boardGeo, [timber, timber, timber, timber, face, timber]);
  const clearance = 0.55;
  board.position.set(0, clearance + height / 2, 0);
  board.castShadow = true;
  group.add(board);
  for (const side of [-1, 1]) {
    const post = new THREE.Mesh(postGeo, timber);
    post.scale.y = clearance + height * 0.92;
    post.position.set(side * width * 0.4, post.scale.y / 2, -0.09);
    post.castShadow = true;
    group.add(post);
  }

  let shown = -1;
  let gone = false;
  const draw = (): void => {
    if (gone || !surface || !texture) return;
    try {
      paint(surface.ctx, world, shown, scratch, draw);
    } catch {
      return; // a canvas that cannot be drawn on: the board stays as it was
    }
    texture.needsUpdate = true;
  };
  const sync = (): void => {
    const have = partyFound(worldId, options.seats?.()).length;
    if (have === shown) return;
    shown = have;
    draw();
  };
  sync();
  const stop = onPlayersChange(sync);
  group.visible = !isKidsMode();
  const stopProfile = onPlayerProfileChange((pr) => { group.visible = pr !== "kids"; });

  return {
    group,
    dispose(): void {
      stopProfile();
      gone = true;
      stop();
      boardGeo.dispose();
      postGeo.dispose();
      timber.dispose();
      if (face !== timber) face.dispose();
      texture?.dispose();
    },
  };
}

/** The board of the world a game belongs to (null: a game outside the worlds). */
export function buildFindBoardForGame(gameId: string, options: FindBoardOptions = {}): FindBoard | null {
  const world = worldOfGame(gameId);
  return world ? buildFindBoard(world.id, options) : null;
}
