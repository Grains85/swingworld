import * as THREE from "three";

export type PbrTexPair = {
  map: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture;
};

let cachedTerranSteel: PbrTexPair | null | undefined;
let cachedTerranHazard: THREE.CanvasTexture | null | undefined;
let cachedZergChitin: PbrTexPair | null | undefined;
let cachedZergCreep: THREE.CanvasTexture | null | undefined;
let cachedTempleStone: PbrTexPair | null | undefined;
let cachedWaterRipple: THREE.CanvasTexture | null | undefined;

function makeCanvas(w: number, h: number): { canvas: HTMLCanvasElement; ctx: CanvasRenderingContext2D } | null {
  if (typeof document === "undefined") return null;
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext?.("2d");
  if (!ctx) return null;
  return { canvas, ctx };
}

function finalizeTex(
  canvas: HTMLCanvasElement,
  repeatX = 1,
  repeatY = 1,
  srgb = true,
): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  if (srgb) tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Riveted Terran industrial gunmetal steel plating with panel seams, brushed wear, and bolt rows.
 */
export function getTerranSteelTextures(): PbrTexPair | null {
  if (cachedTerranSteel !== undefined) return cachedTerranSteel;
  const col = makeCanvas(256, 256);
  const bmp = makeCanvas(256, 256);
  if (!col || !bmp) {
    cachedTerranSteel = null;
    return null;
  }

  const { ctx } = col;
  const { ctx: bctx } = bmp;

  // Base brushed gunmetal steel
  const grad = ctx.createLinearGradient(0, 0, 256, 256);
  grad.addColorStop(0, "#64748b");
  grad.addColorStop(0.5, "#4e5d70");
  grad.addColorStop(1, "#5b6b80");
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 256, 256);

  bctx.fillStyle = "#808080";
  bctx.fillRect(0, 0, 256, 256);

  // Subtle brushed metal wear streaks
  for (let i = 0; i < 180; i++) {
    const y = (i * 47) % 256;
    const x = (i * 83) % 256;
    const len = 24 + ((i * 19) % 70);
    ctx.fillStyle = i % 2 === 0 ? "rgba(226,232,240,0.07)" : "rgba(15,23,42,0.09)";
    ctx.fillRect(x, y, len, 1.5);
  }

  // Heavy recessed armored plate seams (2x2 grid)
  const drawSeam = (x1: number, y1: number, x2: number, y2: number) => {
    ctx.strokeStyle = "#1e293b";
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
    ctx.stroke();

    ctx.strokeStyle = "rgba(203,213,225,0.38)";
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(x1 + 2, y1 + 2);
    ctx.lineTo(x2 + 2, y2 + 2);
    ctx.stroke();

    bctx.strokeStyle = "#202020";
    bctx.lineWidth = 4;
    bctx.beginPath();
    bctx.moveTo(x1, y1);
    bctx.lineTo(x2, y2);
    bctx.stroke();
  };

  drawSeam(0, 128, 256, 128);
  drawSeam(128, 0, 128, 256);
  drawSeam(0, 2, 256, 2);
  drawSeam(2, 0, 2, 256);

  // Rivet / bolt rows along panel borders
  const rivetPositions = [14, 42, 70, 98, 114, 142, 170, 198, 226, 242];
  for (const r of rivetPositions) {
    for (const edge of [12, 116, 140, 244]) {
      ctx.fillStyle = "#1e293b";
      ctx.beginPath();
      ctx.arc(r, edge, 2.6, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#cbd5e1";
      ctx.beginPath();
      ctx.arc(r - 0.7, edge - 0.7, 1.3, 0, Math.PI * 2);
      ctx.fill();

      bctx.fillStyle = "#e0e0e0";
      bctx.beginPath();
      bctx.arc(r, edge, 2.4, 0, Math.PI * 2);
      bctx.fill();
    }
  }

  cachedTerranSteel = {
    map: finalizeTex(col.canvas, 2, 2, true),
    bumpMap: finalizeTex(bmp.canvas, 2, 2, false),
  };
  return cachedTerranSteel;
}

/**
 * Classic StarCraft Terran yellow-and-black diagonal industrial hazard stripes.
 */
export function getTerranHazardTexture(): THREE.CanvasTexture | null {
  if (cachedTerranHazard !== undefined) return cachedTerranHazard;
  const c = makeCanvas(128, 128);
  if (!c) {
    cachedTerranHazard = null;
    return null;
  }
  const { ctx } = c;
  ctx.fillStyle = "#eab308";
  ctx.fillRect(0, 0, 128, 128);

  ctx.fillStyle = "#111827";
  for (let i = -128; i < 256; i += 32) {
    ctx.beginPath();
    ctx.moveTo(i, 0);
    ctx.lineTo(i + 16, 0);
    ctx.lineTo(i - 112, 128);
    ctx.lineTo(i - 128, 128);
    ctx.closePath();
    ctx.fill();
  }

  // Subtle industrial grime overlay
  ctx.fillStyle = "rgba(15,23,42,0.14)";
  for (let i = 0; i < 40; i++) {
    ctx.fillRect((i * 29) % 128, (i * 53) % 128, 12, 3);
  }

  cachedTerranHazard = finalizeTex(c.canvas, 2, 1, true);
  return cachedTerranHazard;
}

/**
 * Glossy dark violet-maroon Zerg organic chitin carapace with ribs, veins, and cellular pores.
 */
export function getZergChitinTextures(): PbrTexPair | null {
  if (cachedZergChitin !== undefined) return cachedZergChitin;
  const col = makeCanvas(256, 256);
  const bmp = makeCanvas(256, 256);
  if (!col || !bmp) {
    cachedZergChitin = null;
    return null;
  }
  const { ctx } = col;
  const { ctx: bctx } = bmp;

  ctx.fillStyle = "#4a1942";
  ctx.fillRect(0, 0, 256, 256);
  bctx.fillStyle = "#707070";
  bctx.fillRect(0, 0, 256, 256);

  // Chitinous ribbed striations
  for (let y = 0; y < 256; y += 24) {
    const g = ctx.createLinearGradient(0, y, 0, y + 24);
    g.addColorStop(0, "rgba(126,34,206,0.45)");
    g.addColorStop(0.45, "rgba(88,28,135,0.2)");
    g.addColorStop(1, "rgba(25,8,35,0.7)");
    ctx.fillStyle = g;
    ctx.fillRect(0, y, 256, 24);

    const bg = bctx.createLinearGradient(0, y, 0, y + 24);
    bg.addColorStop(0, "#d8d8d8");
    bg.addColorStop(0.6, "#808080");
    bg.addColorStop(1, "#282828");
    bctx.fillStyle = bg;
    bctx.fillRect(0, y, 256, 24);
  }

  // Organic crimson-magenta veins & pores
  for (let i = 0; i < 42; i++) {
    const x = (i * 61) % 256;
    const y = (i * 37) % 256;
    ctx.strokeStyle = "rgba(190,24,93,0.45)";
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.quadraticCurveTo(x + 18, y + ((i % 2 === 0 ? 1 : -1) * 14), x + 36, y + 6);
    ctx.stroke();

    bctx.strokeStyle = "#f0f0f0";
    bctx.lineWidth = 2;
    bctx.beginPath();
    bctx.moveTo(x, y);
    bctx.quadraticCurveTo(x + 18, y + ((i % 2 === 0 ? 1 : -1) * 14), x + 36, y + 6);
    bctx.stroke();
  }

  cachedZergChitin = {
    map: finalizeTex(col.canvas, 2, 2, true),
    bumpMap: finalizeTex(bmp.canvas, 2, 2, false),
  };
  return cachedZergChitin;
}

/**
 * Radial veined organic purple Zerg Creep decal texture with feathered edges.
 */
export function getZergCreepTexture(): THREE.CanvasTexture | null {
  if (cachedZergCreep !== undefined) return cachedZergCreep;
  const c = makeCanvas(256, 256);
  if (!c) {
    cachedZergCreep = null;
    return null;
  }
  const { ctx } = c;
  ctx.clearRect(0, 0, 256, 256);

  // Feathered purple-crimson organic mat
  const rad = ctx.createRadialGradient(128, 128, 20, 128, 128, 124);
  rad.addColorStop(0, "rgba(74, 18, 89, 0.94)");
  rad.addColorStop(0.55, "rgba(88, 22, 92, 0.85)");
  rad.addColorStop(0.82, "rgba(62, 16, 68, 0.52)");
  rad.addColorStop(1, "rgba(45, 10, 52, 0)");
  ctx.fillStyle = rad;
  ctx.beginPath();
  ctx.arc(128, 128, 124, 0, Math.PI * 2);
  ctx.fill();

  // Radial fleshy tendrils & veins
  for (let i = 0; i < 24; i++) {
    const a = (i / 24) * Math.PI * 2;
    ctx.strokeStyle = i % 2 === 0 ? "rgba(162, 28, 175, 0.55)" : "rgba(159, 18, 57, 0.5)";
    ctx.lineWidth = i % 3 === 0 ? 4 : 2.2;
    ctx.beginPath();
    ctx.moveTo(128 + Math.cos(a) * 14, 128 + Math.sin(a) * 14);
    ctx.quadraticCurveTo(
      128 + Math.cos(a + 0.16) * 66,
      128 + Math.sin(a + 0.16) * 66,
      128 + Math.cos(a - 0.08) * 112,
      128 + Math.sin(a - 0.08) * 112,
    );
    ctx.stroke();
  }

  // Glossy bio-pustules
  for (let i = 0; i < 36; i++) {
    const a = (i * 1.9);
    const r = 20 + ((i * 29) % 82);
    ctx.fillStyle = "rgba(217, 70, 239, 0.35)";
    ctx.beginPath();
    ctx.arc(128 + Math.cos(a) * r, 128 + Math.sin(a) * r, 2.5 + (i % 3), 0, Math.PI * 2);
    ctx.fill();
  }

  const tex = new THREE.CanvasTexture(c.canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  cachedZergCreep = tex;
  return cachedZergCreep;
}

/**
 * Weathered carved Xel'Naga / Protoss sandstone temple flagstone with glowing cyan geometric inlays.
 */
export function getTempleStoneTextures(): PbrTexPair | null {
  if (cachedTempleStone !== undefined) return cachedTempleStone;
  const col = makeCanvas(256, 256);
  const bmp = makeCanvas(256, 256);
  if (!col || !bmp) {
    cachedTempleStone = null;
    return null;
  }
  const { ctx } = col;
  const { ctx: bctx } = bmp;

  ctx.fillStyle = "#8d7c60";
  ctx.fillRect(0, 0, 256, 256);
  bctx.fillStyle = "#909090";
  bctx.fillRect(0, 0, 256, 256);

  // Sandstone grain stipple
  for (let i = 0; i < 420; i++) {
    const x = (i * 73) % 256;
    const y = (i * 41) % 256;
    ctx.fillStyle = i % 2 === 0 ? "rgba(254,243,199,0.12)" : "rgba(41,37,36,0.16)";
    ctx.fillRect(x, y, 4, 3);
  }

  // Carved temple flagstone block lines
  ctx.strokeStyle = "#44403c";
  ctx.lineWidth = 3;
  bctx.strokeStyle = "#222222";
  bctx.lineWidth = 4;
  for (let y = 0; y <= 256; y += 64) {
    ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(256, y); ctx.stroke();
    bctx.beginPath(); bctx.moveTo(0, y); bctx.lineTo(256, y); bctx.stroke();
    const offset = (y / 64) % 2 === 0 ? 0 : 64;
    for (let x = offset; x < 256; x += 128) {
      ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x, y + 64); ctx.stroke();
      bctx.beginPath(); bctx.moveTo(x, y); bctx.lineTo(x, y + 64); bctx.stroke();
    }
  }

  // Glowing cyan Xel'Naga geometric circuit inlays
  ctx.strokeStyle = "rgba(56, 189, 248, 0.72)";
  ctx.lineWidth = 2.5;
  ctx.strokeRect(24, 24, 80, 16);
  ctx.strokeRect(152, 152, 80, 16);
  ctx.beginPath();
  ctx.moveTo(104, 32);
  ctx.lineTo(152, 32);
  ctx.lineTo(152, 152);
  ctx.stroke();

  cachedTempleStone = {
    map: finalizeTex(col.canvas, 2, 2, true),
    bumpMap: finalizeTex(bmp.canvas, 2, 2, false),
  };
  return cachedTempleStone;
}

/**
 * Animated dark-teal Brood War jungle ocean ripple texture for corner island chasms.
 */
export function getWaterRippleTexture(): THREE.CanvasTexture | null {
  if (cachedWaterRipple !== undefined) return cachedWaterRipple;
  const c = makeCanvas(256, 256);
  if (!c) {
    cachedWaterRipple = null;
    return null;
  }
  const { ctx } = c;
  ctx.fillStyle = "#08334d";
  ctx.fillRect(0, 0, 256, 256);

  for (let i = 0; i < 65; i++) {
    const x = (i * 59) % 256;
    const y = (i * 31) % 256;
    ctx.strokeStyle = i % 2 === 0 ? "rgba(56,189,248,0.22)" : "rgba(14,116,144,0.35)";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.quadraticCurveTo(x + 22, y - 5, x + 44, y);
    ctx.stroke();
  }

  cachedWaterRipple = finalizeTex(c.canvas, 14, 14, true);
  return cachedWaterRipple;
}
