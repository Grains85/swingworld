import * as THREE from "three";
import { loadArenaTexture } from "../arena/proArenaAssets";

export type Dust2TextureBundle = {
  sandstone: THREE.Texture;
  sandstoneBump: THREE.CanvasTexture;
  ground: THREE.Texture;
  crate: THREE.CanvasTexture;
  doorWood: THREE.CanvasTexture;
  metalBlue: THREE.CanvasTexture;
  concrete: THREE.CanvasTexture;
  siteA: THREE.CanvasTexture;
  siteB: THREE.CanvasTexture;
  dispose: () => void;
};

function makeTex(
  size: number,
  paint: (ctx: CanvasRenderingContext2D, s: number) => void,
  repeatX = 1,
  repeatY = 1,
  srgb = true,
): THREE.CanvasTexture | null {
  if (typeof document === "undefined") return null;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;
  paint(ctx, size);
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  if (srgb) tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

function seeded(seed: number): () => number {
  let s = seed | 0;
  return () => {
    s = (s * 1664525 + 1013904223) | 0;
    return ((s >>> 0) % 10000) / 10000;
  };
}

export function createDust2Textures(): Dust2TextureBundle | null {
  if (typeof document === "undefined") return null;

  // 1. Warm Middle Eastern sandstone blocks + weathered plaster
  const sandstone = makeTex(512, (ctx, s) => {
    const rand = seeded(20261);
    ctx.fillStyle = "#d9be94";
    ctx.fillRect(0, 0, s, s);
    for (let i = 0; i < 4200; i++) {
      const x = rand() * s;
      const y = rand() * s;
      const r = 1 + rand() * 3.5;
      ctx.fillStyle = rand() > 0.5 ? "rgba(255,244,218,0.14)" : "rgba(148,112,72,0.14)";
      ctx.fillRect(x, y, r, r);
    }
    const rows = 8;
    const rowH = s / rows;
    for (let r = 0; r < rows; r++) {
      const y = r * rowH;
      const cols = 4;
      const colW = s / cols;
      const offset = (r % 2) * (colW * 0.5);
      for (let c = -1; c <= cols; c++) {
        const x = c * colW + offset;
        const tone = (rand() - 0.5) * 18;
        ctx.fillStyle = "rgb(" + Math.round(216 + tone) + "," + Math.round(188 + tone * 0.85) + "," + Math.round(144 + tone * 0.65) + ")";
        ctx.fillRect(x + 2, y + 2, colW - 4, rowH - 4);
      }
      ctx.fillStyle = "rgba(122, 92, 58, 0.34)";
      ctx.fillRect(0, y, s, 2.5);
    }
    for (let i = 0; i < 14; i++) {
      const x = rand() * s;
      const y = rand() * s;
      const w = 36 + rand() * 78;
      const h = 24 + rand() * 52;
      ctx.fillStyle = rand() > 0.4 ? "rgba(232,208,168,0.28)" : "rgba(176,140,98,0.22)";
      ctx.fillRect(x, y, w, h);
    }
  }, 2, 2, true);

  const sandstoneBump = makeTex(256, (ctx, s) => {
    const rand = seeded(20262);
    ctx.fillStyle = "#888888";
    ctx.fillRect(0, 0, s, s);
    for (let i = 0; i < 2400; i++) {
      const v = Math.floor(105 + rand() * 50);
      ctx.fillStyle = "rgb(" + v + "," + v + "," + v + ")";
      ctx.fillRect(rand() * s, rand() * s, 2 + rand() * 3, 2 + rand() * 3);
    }
    const rows = 8;
    const rowH = s / rows;
    ctx.fillStyle = "#3a3a3a";
    for (let r = 0; r < rows; r++) ctx.fillRect(0, r * rowH, s, 2);
  }, 2, 2, false);

  // 2. Compacted desert sand & dusty limestone pavers
  const ground = makeTex(512, (ctx, s) => {
    const rand = seeded(20263);
    ctx.fillStyle = "#cfb487";
    ctx.fillRect(0, 0, s, s);
    for (let i = 0; i < 6000; i++) {
      const x = rand() * s;
      const y = rand() * s;
      const sz = 1 + rand() * 3;
      ctx.fillStyle = rand() > 0.48 ? "rgba(245,228,194,0.2)" : "rgba(146,114,74,0.18)";
      ctx.fillRect(x, y, sz, sz);
    }
    ctx.strokeStyle = "rgba(175, 140, 95, 0.16)";
    ctx.lineWidth = 5;
    for (let y = 16; y < s; y += 32) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      for (let x = 0; x <= s; x += 64) ctx.lineTo(x, y + Math.sin(x * 0.04 + y) * 5);
      ctx.stroke();
    }
    for (let i = 0; i < 24; i++) {
      const x = rand() * (s - 48);
      const y = rand() * (s - 48);
      const w = 28 + rand() * 26;
      const h = 22 + rand() * 22;
      ctx.fillStyle = "rgba(196, 170, 128, 0.42)";
      ctx.fillRect(x, y, w, h);
      ctx.strokeStyle = "rgba(128, 98, 64, 0.25)";
      ctx.lineWidth = 1.5;
      ctx.strokeRect(x, y, w, h);
    }
  }, 6, 6, true);

  // 3. Classic Counter-Strike banded wooden shipping crate
  const crate = makeTex(512, (ctx, s) => {
    const rand = seeded(20264);
    ctx.fillStyle = "#a67b48";
    ctx.fillRect(0, 0, s, s);
    for (let i = 0; i < 8; i++) {
      const y = (s / 8) * i;
      const shade = (rand() - 0.5) * 20;
      ctx.fillStyle = "rgb(" + Math.round(168 + shade) + "," + Math.round(124 + shade * 0.75) + "," + Math.round(74 + shade * 0.5) + ")";
      ctx.fillRect(0, y + 1, s, s / 8 - 2);
      ctx.fillStyle = "rgba(62, 40, 18, 0.42)";
      ctx.fillRect(0, y, s, 3);
    }
    for (let i = 0; i < 650; i++) {
      ctx.fillStyle = rand() > 0.5 ? "rgba(75,48,22,0.12)" : "rgba(220,180,120,0.1)";
      ctx.fillRect(rand() * s, rand() * s, 20 + rand() * 65, 2);
    }
    ctx.strokeStyle = "#8a6234";
    ctx.lineWidth = 42;
    ctx.beginPath();
    ctx.moveTo(34, 34);
    ctx.lineTo(s - 34, s - 34);
    ctx.stroke();
    ctx.strokeStyle = "#7b552a";
    ctx.lineWidth = 48;
    ctx.strokeRect(24, 24, s - 48, s - 48);
    ctx.strokeStyle = "rgba(42, 26, 12, 0.55)";
    ctx.lineWidth = 5;
    ctx.strokeRect(48, 48, s - 96, s - 96);
    const corners: [number, number][] = [[14, 14], [s - 50, 14], [14, s - 50], [s - 50, s - 50]];
    for (const [cx, cy] of corners) {
      ctx.fillStyle = "#3f464e";
      ctx.fillRect(cx, cy, 36, 36);
      ctx.fillStyle = "#1f2428";
      ctx.fillRect(cx + 12, cy + 12, 10, 10);
    }
    ctx.fillStyle = "rgba(38, 28, 16, 0.52)";
    ctx.font = "bold 56px monospace";
    ctx.fillText("D2-07", 86, 122);
  }, 1, 1, true);

  // 4. Weathered heavy Mid Double Doors wood with iron bands
  const doorWood = makeTex(512, (ctx, s) => {
    const rand = seeded(20265);
    ctx.fillStyle = "#5f4128";
    ctx.fillRect(0, 0, s, s);
    const planks = 6;
    const pw = s / planks;
    for (let i = 0; i < planks; i++) {
      const shade = (rand() - 0.5) * 18;
      ctx.fillStyle = "rgb(" + Math.round(98 + shade) + "," + Math.round(68 + shade * 0.75) + "," + Math.round(42 + shade * 0.55) + ")";
      ctx.fillRect(i * pw + 2, 0, pw - 4, s);
      ctx.fillStyle = "rgba(28, 16, 8, 0.65)";
      ctx.fillRect(i * pw, 0, 4, s);
    }
    for (let i = 0; i < 700; i++) {
      ctx.fillStyle = rand() > 0.5 ? "rgba(32,18,8,0.16)" : "rgba(165,120,76,0.11)";
      ctx.fillRect(rand() * s, rand() * s, 2.5, 22 + rand() * 75);
    }
    ctx.fillStyle = "#2d3238";
    ctx.fillRect(0, s * 0.16, s, 28);
    ctx.fillRect(0, s * 0.78, s, 28);
    ctx.fillStyle = "#5a626b";
    for (let x = 28; x < s; x += 68) {
      ctx.beginPath();
      ctx.arc(x, s * 0.16 + 14, 5, 0, Math.PI * 2);
      ctx.arc(x, s * 0.78 + 14, 5, 0, Math.PI * 2);
      ctx.fill();
    }
    for (let i = 0; i < 10; i++) {
      const bx = 40 + rand() * (s - 80);
      const by = 140 + rand() * 230;
      ctx.fillStyle = "rgba(20, 12, 6, 0.72)";
      ctx.beginPath();
      ctx.arc(bx, by, 4 + rand() * 3, 0, Math.PI * 2);
      ctx.fill();
    }
  }, 1, 1, true);

  // 5. Corrugated tactical blue dumpster / metal container
  const metalBlue = makeTex(256, (ctx, s) => {
    const rand = seeded(20266);
    ctx.fillStyle = "#2b4d63";
    ctx.fillRect(0, 0, s, s);
    for (let x = 0; x < s; x += 24) {
      ctx.fillStyle = "rgba(14, 28, 38, 0.35)";
      ctx.fillRect(x, 0, 8, s);
      ctx.fillStyle = "rgba(110, 165, 196, 0.18)";
      ctx.fillRect(x + 8, 0, 6, s);
    }
    for (let i = 0; i < 24; i++) {
      ctx.fillStyle = rand() > 0.5 ? "rgba(162, 102, 54, 0.25)" : "rgba(204, 178, 134, 0.18)";
      ctx.fillRect(rand() * s, rand() * s, 12 + rand() * 34, 8 + rand() * 22);
    }
  }, 1, 1, true);

  // 6. Sun-bleached concrete / stone trim
  const concrete = makeTex(256, (ctx, s) => {
    const rand = seeded(20267);
    ctx.fillStyle = "#b9aa92";
    ctx.fillRect(0, 0, s, s);
    for (let i = 0; i < 1600; i++) {
      const v = Math.floor(155 + rand() * 48);
      ctx.fillStyle = "rgba(" + v + "," + (v - 10) + "," + (v - 22) + ",0.22)";
      ctx.fillRect(rand() * s, rand() * s, 2 + rand() * 3, 2 + rand() * 3);
    }
  }, 2, 2, true);

  // 7. Bomb Site A & B painted spray signs
  const makeSiteSign = (letter: "A" | "B") =>
    makeTex(256, (ctx, s) => {
      ctx.fillStyle = "#d4b78b";
      ctx.fillRect(0, 0, s, s);
      ctx.strokeStyle = "#b82822";
      ctx.lineWidth = 14;
      ctx.strokeRect(22, 22, s - 44, s - 44);
      ctx.fillStyle = "#b82822";
      ctx.font = "900 150px sans-serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(letter, s / 2, s / 2 + 8);
    }, 1, 1, true);

  const siteA = makeSiteSign("A");
  const siteB = makeSiteSign("B");

  const proSandstone = loadArenaTexture("/assets/arenas/dust2-sandstone-pro.webp", { repeatX: 2, repeatY: 2 });
  const proGround = loadArenaTexture("/assets/arenas/dust2-ground-pro.webp", { repeatX: 16, repeatY: 16 });
  const finalSandstone: THREE.Texture | null = proSandstone ?? sandstone;
  const finalGround: THREE.Texture | null = proGround ?? ground;

  if (!finalSandstone || !sandstoneBump || !finalGround || !crate || !doorWood || !metalBlue || !concrete || !siteA || !siteB) {
    return null;
  }

  return {
    sandstone: finalSandstone, sandstoneBump, ground: finalGround, crate, doorWood, metalBlue, concrete, siteA, siteB,
    dispose() {
      if (!finalSandstone.userData?.shared) finalSandstone.dispose();
      if (sandstone && sandstone !== finalSandstone) sandstone.dispose();
      sandstoneBump.dispose();
      if (!finalGround.userData?.shared) finalGround.dispose();
      if (ground && ground !== finalGround) ground.dispose();
      crate.dispose(); doorWood.dispose(); metalBlue.dispose(); concrete.dispose(); siteA.dispose(); siteB.dispose();
    },
  };
}
