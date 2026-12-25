/**
 * What stands over the mission's building in the world: a bouncing arrow that says "this one", the
 * building's life bar under it, and a red and white ring on each piece of its dynamite ("here").
 * They are seen through hills and trees and stay about the same size on the screen however far
 * off the building is, so a child sees where to hit from anywhere.
 */
import * as THREE from "three";

const ARROW_ROWS = [
  "....kkkkkkkk....",
  "....kyyyyyyk....",
  "....kyyyyyyk....",
  "....kyyyyyyk....",
  "....kyyyyyyk....",
  "....kyyyyyyk....",
  "....kyyyyyyk....",
  "kkkkkyyyyyykkkkk",
  "kyyyyyyyyyyyyyyk",
  ".kyyyyyyyyyyyyk.",
  "..kyyyyyyyyyyk..",
  "...kyyyyyyyyk...",
  "....kyyyyyyk....",
  ".....kyyyyk.....",
  "......kyyk......",
  ".......kk.......",
];

const HEART_ROWS = [
  ".kk...kk.",
  "krrk.krrk",
  "krwrkrrrk",
  "krrrrrrrk",
  ".krrrrrk.",
  "..krrrk..",
  "...krk...",
  "....k....",
];

const BAR_W = 256;
const BAR_H = 48;
const LIFE_CHUNKS = 10;
/** As high on the screen as the arrow's tail may go (1 is the top edge). */
const ARROW_TOP = 0.74;

type Canvas2D = { canvas: HTMLCanvasElement; ctx: CanvasRenderingContext2D };

function makeCanvas(width: number, height: number): Canvas2D | null {
  if (typeof document === "undefined") return null;
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext?.("2d");
  return ctx ? { canvas, ctx } : null;
}

function pixelTexture(c2d: Canvas2D | null): THREE.Texture {
  // without a page (the tests) there is nothing to draw on: one white texel stands in
  const texture = c2d
    ? new THREE.CanvasTexture(c2d.canvas)
    : new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1);
  texture.magFilter = THREE.NearestFilter;
  texture.minFilter = THREE.LinearFilter;
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.needsUpdate = true;
  return texture;
}

function drawRows(ctx: CanvasRenderingContext2D, rows: readonly string[], colours: Record<string, string>, x0: number, y0: number, cell: number): void {
  rows.forEach((row, y) => {
    for (let x = 0; x < row.length; x++) {
      const fill = colours[row[x]];
      if (!fill) continue;
      ctx.fillStyle = fill;
      ctx.fillRect(x0 + x * cell, y0 + y * cell, cell, cell);
    }
  });
}

function overlaySprite(texture: THREE.Texture, order: number): THREE.Sprite {
  const sprite = new THREE.Sprite(
    new THREE.SpriteMaterial({ map: texture, transparent: true, depthTest: false, depthWrite: false, fog: false }),
  );
  sprite.renderOrder = order;
  sprite.frustumCulled = false;
  return sprite;
}

export class MissionMarker {
  readonly group = new THREE.Group();

  private readonly arrow: THREE.Sprite;
  private readonly bar: THREE.Sprite;
  private readonly rings: THREE.Sprite[] = [];
  private readonly barCanvas: Canvas2D | null;
  private readonly textures: THREE.Texture[] = [];
  private readonly anchor = new THREE.Vector3();
  private readonly scratch = new THREE.Vector3();
  private readonly projected = new THREE.Vector3();
  private life = 1;
  private drawnLife = -1;
  /** The bar jumps when the building is hurt. */
  private punch = 0;

  constructor(arrowColour = "#ffd21f") {
    const cell = 8;
    const arrowCanvas = makeCanvas(ARROW_ROWS[0].length * cell, ARROW_ROWS.length * cell);
    if (arrowCanvas) {
      drawRows(arrowCanvas.ctx, ARROW_ROWS, { y: arrowColour, k: "#121a26" }, 0, 0, cell);
      // a lit left edge and a shaded right one: the arrow is a block, not a paper cut-out
      arrowCanvas.ctx.fillStyle = "rgba(255,255,255,0.45)";
      arrowCanvas.ctx.fillRect(5 * cell, cell, cell, 6 * cell);
      arrowCanvas.ctx.fillStyle = "rgba(0,0,0,0.16)";
      arrowCanvas.ctx.fillRect(10 * cell, cell, cell, 6 * cell);
    }
    const arrowTex = pixelTexture(arrowCanvas);
    this.arrow = overlaySprite(arrowTex, 32);

    this.barCanvas = makeCanvas(BAR_W, BAR_H);
    const barTex = pixelTexture(this.barCanvas);
    this.bar = overlaySprite(barTex, 31);

    const ringCanvas = makeCanvas(64, 64);
    if (ringCanvas) {
      const { ctx } = ringCanvas;
      const rings: [number, string][] = [[30, "#121a26"], [27, "#ff3b30"], [20, "#ffffff"], [13, "#ff3b30"], [6, "#ffffff"]];
      for (const [r, fill] of rings) {
        ctx.fillStyle = fill;
        ctx.beginPath();
        ctx.arc(32, 32, r, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    const ringTex = pixelTexture(ringCanvas);
    ringTex.magFilter = THREE.LinearFilter;
    for (let i = 0; i < 3; i++) {
      const ring = overlaySprite(ringTex, 30);
      ring.visible = false;
      this.rings.push(ring);
    }

    this.textures.push(arrowTex, barTex, ringTex);
    this.group.add(this.bar, this.arrow, ...this.rings);
    this.group.visible = false;
    this.drawBar();
  }

  /** Over the building: its middle, its top, and its dynamite (the three pieces nearest the player are ringed). */
  place(x: number, topY: number, z: number, tnt: readonly { x: number; y: number; z: number }[], fromX: number, fromZ: number): void {
    this.anchor.set(x, topY, z);
    const nearest = [...tnt].sort((a, b) => Math.hypot(a.x - fromX, a.z - fromZ) - Math.hypot(b.x - fromX, b.z - fromZ));
    this.rings.forEach((ring, i) => {
      const at = nearest[i];
      ring.visible = at !== undefined;
      if (at) ring.position.set(at.x, at.y, at.z);
    });
    this.group.visible = true;
  }

  hide(): void {
    this.group.visible = false;
  }

  get visible(): boolean {
    return this.group.visible;
  }

  /** 1 untouched, 0 fallen. A fall of the bar is seen as a jump. */
  setLife(life: number): void {
    const next = Math.min(1, Math.max(0, life));
    if (next < this.life - 0.004) this.punch = 1;
    this.life = next;
    this.drawBar();
  }

  private drawBar(): void {
    const c2d = this.barCanvas;
    if (!c2d || Math.abs(this.life - this.drawnLife) < 0.002) return;
    this.drawnLife = this.life;
    const { ctx } = c2d;
    ctx.clearRect(0, 0, BAR_W, BAR_H);
    ctx.fillStyle = "#121a26";
    ctx.fillRect(0, 4, BAR_W, BAR_H - 8);
    ctx.fillStyle = "#f4f7fb";
    ctx.fillRect(4, 8, BAR_W - 8, BAR_H - 16);
    ctx.fillStyle = "#121a26";
    ctx.fillRect(8, 12, BAR_W - 16, BAR_H - 24);
    drawRows(ctx, HEART_ROWS, { r: "#ff4a4a", w: "#ffc2c2", k: "#5a0b12" }, 12, 8, 4);
    const x0 = 54;
    const span = BAR_W - 16 - x0 + 4;
    const chunk = span / LIFE_CHUNKS;
    const lit = Math.max(this.life > 0 ? 1 : 0, Math.round(this.life * LIFE_CHUNKS));
    ctx.fillStyle = this.life > 0.55 ? "#5be04a" : this.life > 0.28 ? "#ffd21f" : "#ff4a3a";
    for (let i = 0; i < lit; i++) ctx.fillRect(Math.round(x0 + i * chunk), 15, Math.round(chunk) - 3, BAR_H - 30);
    ctx.fillStyle = "rgba(255,255,255,0.35)";
    for (let i = 0; i < lit; i++) ctx.fillRect(Math.round(x0 + i * chunk), 15, Math.round(chunk) - 3, 4);
    this.textures[1].needsUpdate = true;
  }

  update(dt: number, clock: number, camera: THREE.Camera): void {
    if (!this.group.visible) return;
    this.punch = Math.max(0, this.punch - dt * 3.2);
    const distance = camera.getWorldPosition(this.scratch).distanceTo(this.anchor);
    // about a twelfth of the screen's height wherever the building is, and never smaller than a doorway
    const u = Math.max(2.8, distance * 0.085);
    const barW = u * 2.1 * (1 + this.punch * 0.22);
    const barY = this.anchor.y + 0.7 + u * 0.28;
    this.bar.position.set(this.anchor.x, barY, this.anchor.z);
    this.bar.scale.set(barW, (barW * BAR_H) / BAR_W, 1);
    const bob = Math.abs(Math.sin(clock * 3.4)) * u * 0.3;
    this.arrow.position.set(this.anchor.x, barY + u * 0.3 + u * 0.56 + bob, this.anchor.z);
    // the arrow is squashed a little as it lands on the bar
    const squash = 1 - Math.max(0, 0.16 - bob / u) * 1.1;
    this.arrow.scale.set(u * (2 - squash), u * squash * 1.02, 1);
    // the arrow never goes up behind the line of text at the top of the screen: all of it comes down with it
    const top = this.projected.set(this.anchor.x, this.arrow.position.y + u * 0.55, this.anchor.z).project(camera);
    if (top.z < 1 && top.y > ARROW_TOP && camera instanceof THREE.PerspectiveCamera) {
      const drop = (top.y - ARROW_TOP) * distance * Math.tan((camera.fov * Math.PI) / 360);
      this.arrow.position.y -= drop;
      this.bar.position.y -= drop;
    }
    const pulse = 1 + Math.sin(clock * 6.2) * 0.18;
    for (const ring of this.rings) {
      if (!ring.visible) continue;
      const d = this.scratch.distanceTo(ring.position);
      ring.scale.setScalar(Math.max(1.5, d * 0.034) * pulse);
    }
  }

  dispose(): void {
    for (const texture of this.textures) texture.dispose();
    this.arrow.material.dispose();
    this.bar.material.dispose();
    const ringMat = this.rings[0]?.material;
    for (const ring of this.rings) if (ring.material !== ringMat) ring.material.dispose();
    ringMat?.dispose();
  }
}
