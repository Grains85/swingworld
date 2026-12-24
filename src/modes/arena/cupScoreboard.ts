// ============================================================================
// The stadium's scoreboard for the football cup (footballCup.ts): the round, the
// two teams and the score, and a row of lamps for each side's penalties (green
// for a goal, red for a miss, dark for those to come). A lit screen in a dark
// frame, hung over the stand behind the goal.
//
// Drawn on a canvas each time the cup changes. Where there is no canvas (the
// Node tests) it is a dark panel.
// ============================================================================
import * as THREE from "three";
import { getLocale } from "../../i18n/index";
import { CUP_KICKS, CUP_ROUNDS, type FootballCup } from "./footballCup";

const W = 1024;
const H = 288;
const FONT = '"Arial Rounded MT Bold", "Avenir Next", "Segoe UI", sans-serif';

export class CupScoreboard {
  readonly group = new THREE.Group();
  private readonly ctx: CanvasRenderingContext2D | null = null;
  private readonly texture: THREE.CanvasTexture | null = null;
  private readonly disposables: { dispose(): void }[] = [];

  /** @param width how wide the screen is (m) */
  constructor(width = 7.4) {
    const height = (width * H) / W;
    let canvas: HTMLCanvasElement | null = null;
    if (typeof document !== "undefined") {
      try {
        canvas = document.createElement("canvas");
        canvas.width = W;
        canvas.height = H;
        const ctx = canvas.getContext?.("2d");
        // (a stand-in canvas, as in the tests' page, has the calls and draws nothing: it will do)
        if (ctx && typeof ctx.fillRect === "function" && typeof ctx.fillText === "function" && typeof ctx.arc === "function" && typeof ctx.strokeRect === "function") this.ctx = ctx;
      } catch {
        // no canvas here: a dark panel
      }
    }
    if (this.ctx && canvas) {
      this.texture = new THREE.CanvasTexture(canvas);
      this.texture.colorSpace = THREE.SRGBColorSpace;
      this.texture.anisotropy = 4;
    }
    const frameGeo = new THREE.BoxGeometry(width + 0.36, height + 0.36, 0.3);
    const frameMat = new THREE.MeshStandardMaterial({ color: 0x151a24, roughness: 0.55, metalness: 0.5 });
    const screenGeo = new THREE.PlaneGeometry(width, height);
    // a lit screen: it shows its own picture whatever the light on the stadium
    const screenMat = new THREE.MeshBasicMaterial(this.texture ? { map: this.texture, toneMapped: false } : { color: 0x0b1020 });
    const frame = new THREE.Mesh(frameGeo, frameMat);
    const screen = new THREE.Mesh(screenGeo, screenMat);
    screen.position.z = 0.16;
    this.group.add(frame, screen);
    this.disposables.push(frameGeo, frameMat, screenGeo, screenMat);
    if (this.texture) this.disposables.push(this.texture);
  }

  /** Shows the cup as it stands. */
  show(cup: FootballCup): void {
    if (!this.ctx || !this.texture) return;
    try {
      this.paint(this.ctx, cup);
    } catch {
      return; // a canvas that cannot be drawn on: the screen stays as it was
    }
    this.texture.needsUpdate = true;
  }

  private paint(ctx: CanvasRenderingContext2D, cup: FootballCup): void {
    const sv = getLocale() === "sv";
    ctx.fillStyle = "#0b1020";
    ctx.fillRect(0, 0, W, H);
    ctx.strokeStyle = "#ffd257";
    ctx.lineWidth = 6;
    ctx.strokeRect(9, 9, W - 18, H - 18);

    const round = CUP_ROUNDS[cup.round];
    let top = sv ? round.sv : round.en;
    let topColour = "#ffd257";
    if (cup.ended === "champion") top = sv ? "Cupmästare!" : "Cup champions!";
    else if (cup.ended === "match-won") top += sv ? " · Seger!" : " · You win!";
    else if (cup.ended === "match-lost") {
      top += sv ? " · Förlust" : " · Defeat";
      topColour = "#ff9a8a";
    } else if (cup.suddenDeath) top += sv ? " · Avgörande straffar" : " · Sudden death";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillStyle = topColour;
    ctx.font = `800 44px ${FONT}`;
    ctx.fillText(top.toUpperCase(), W / 2, 52, W - 60);

    // the score in the middle, a team on either side of it
    ctx.fillStyle = "#ffffff";
    ctx.font = `800 104px ${FONT}`;
    ctx.fillText(cup.you + " – " + cup.them, W / 2, 150);
    ctx.font = `800 50px ${FONT}`;
    ctx.textAlign = "right";
    ctx.fillText("SWINGWORLD", W / 2 - 150, 150, 330);
    ctx.textAlign = "left";
    ctx.fillText((sv ? cup.opponent.sv : cup.opponent.en).toUpperCase(), W / 2 + 150, 150, 330);

    // a lamp for each penalty: the five of the shootout, or the latest five once it is one each
    const lamps = (kicks: readonly boolean[], centre: number): void => {
      const from = Math.max(0, kicks.length - CUP_KICKS);
      for (let i = 0; i < CUP_KICKS; i++) {
        const kick = kicks[from + i];
        ctx.beginPath();
        ctx.arc(centre + (i - (CUP_KICKS - 1) / 2) * 52, 236, 17, 0, Math.PI * 2);
        ctx.fillStyle = kick === undefined ? "#28304a" : kick ? "#4fe07a" : "#ff5d5d";
        ctx.fill();
        ctx.lineWidth = 3;
        ctx.strokeStyle = "rgba(255, 255, 255, 0.35)";
        ctx.stroke();
      }
    };
    lamps(cup.yours, W / 2 - 300);
    lamps(cup.theirs, W / 2 + 300);
  }

  dispose(): void {
    for (const d of this.disposables) d.dispose();
  }
}
