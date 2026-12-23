import * as THREE from "three";

export type PbrTextureSet = {
  map: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture;
  roughnessMap?: THREE.CanvasTexture;
};

const cache = new Map<string, PbrTextureSet>();

function makeCanvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] | null {
  if (typeof document === "undefined") return null;
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  const ctx = c.getContext("2d");
  if (!ctx) return null;
  return [c, ctx];
}

function finalizeTex(canvas: HTMLCanvasElement, repeatX = 1, repeatY = 1, isColor = true): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  if (isColor) {
    tex.colorSpace = THREE.SRGBColorSpace;
  }
  tex.needsUpdate = true;
  return tex;
}

function seededRand(seed: number): () => number {
  let s = seed | 0;
  return () => {
    s = (s * 1664525 + 1013904223) | 0;
    return ((s >>> 0) % 10000) / 10000;
  };
}

/**
 * Procedural riveted & weathered painted steel armor plates (Zombot olive/crimson/slate, MK-IX gunmetal).
 */
export function getRivetedArmorTextures(
  baseColor: string,
  panelDark: string,
  rivetHex = "#cbd5e1",
  repeatX = 2,
  repeatY = 2,
): PbrTextureSet | null {
  const key = `armor:${baseColor}:${panelDark}:${rivetHex}:${repeatX}:${repeatY}`;
  const hit = cache.get(key);
  if (hit) return hit;

  const colPair = makeCanvas(512, 512);
  const bumpPair = makeCanvas(512, 512);
  if (!colPair || !bumpPair) return null;

  const [cCanvas, c] = colPair;
  const [bCanvas, b] = bumpPair;
  const rand = seededRand(baseColor.length * 733 + 19);

  // Base metallic paint
  c.fillStyle = baseColor;
  c.fillRect(0, 0, 512, 512);
  b.fillStyle = "#808080";
  b.fillRect(0, 0, 512, 512);

  // Subtle brushed grime & panel variation
  for (let i = 0; i < 420; i++) {
    const x = rand() * 512;
    const y = rand() * 512;
    const w = 18 + rand() * 75;
    const h = 3 + rand() * 14;
    c.fillStyle = rand() > 0.5 ? "rgba(255,255,255,0.035)" : "rgba(0,0,0,0.065)";
    c.fillRect(x, y, w, h);
    b.fillStyle = rand() > 0.5 ? "rgba(180,180,180,0.08)" : "rgba(70,70,70,0.08)";
    b.fillRect(x, y, w, h);
  }

  // 2x2 armor panels with beveled seam lines
  const panels = [
    [0, 0, 256, 256],
    [256, 0, 256, 256],
    [0, 256, 256, 256],
    [256, 256, 256, 256],
  ];

  for (const [px, py, pw, ph] of panels) {
    // Inner panel bevel highlight & shadow
    c.strokeStyle = "rgba(255,255,255,0.12)";
    c.lineWidth = 4;
    c.strokeRect(px + 5, py + 5, pw - 10, ph - 10);

    c.strokeStyle = panelDark;
    c.lineWidth = 6;
    c.strokeRect(px + 1, py + 1, pw - 2, ph - 2);

    b.strokeStyle = "#181818";
    b.lineWidth = 7;
    b.strokeRect(px + 1, py + 1, pw - 2, ph - 2);

    // Rivets along panel perimeter
    const step = 42;
    for (let rx = px + 22; rx <= px + pw - 22; rx += step) {
      for (const ry of [py + 20, py + ph - 20]) {
        drawRivet(c, b, rx, ry, 6.2, rivetHex);
      }
    }
    for (let ry = py + 64; ry <= py + ph - 64; ry += step) {
      for (const rx of [px + 20, px + pw - 20]) {
        drawRivet(c, b, rx, ry, 6.2, rivetHex);
      }
    }
  }

  // Scratches & edge wear
  for (let i = 0; i < 65; i++) {
    const x1 = rand() * 512;
    const y1 = rand() * 512;
    const len = 12 + rand() * 44;
    const ang = (rand() - 0.5) * 1.4;
    c.strokeStyle = rand() > 0.45 ? "rgba(226,232,240,0.18)" : "rgba(15,23,42,0.25)";
    c.lineWidth = 1 + rand() * 1.8;
    c.beginPath();
    c.moveTo(x1, y1);
    c.lineTo(x1 + Math.cos(ang) * len, y1 + Math.sin(ang) * len);
    c.stroke();

    b.strokeStyle = "#404040";
    b.lineWidth = 1.6;
    b.beginPath();
    b.moveTo(x1, y1);
    b.lineTo(x1 + Math.cos(ang) * len, y1 + Math.sin(ang) * len);
    b.stroke();
  }

  const set: PbrTextureSet = {
    map: finalizeTex(cCanvas, repeatX, repeatY, true),
    bumpMap: finalizeTex(bCanvas, repeatX, repeatY, false),
  };
  cache.set(key, set);
  return set;
}

function drawRivet(
  c: CanvasRenderingContext2D,
  b: CanvasRenderingContext2D,
  x: number,
  y: number,
  r: number,
  rivetHex: string,
): void {
  // Shadow ring
  c.fillStyle = "rgba(0,0,0,0.52)";
  c.beginPath();
  c.arc(x + 1.5, y + 1.8, r + 1.1, 0, Math.PI * 2);
  c.fill();

  // Metallic rivet dome
  const g = c.createRadialGradient(x - r * 0.3, y - r * 0.3, r * 0.1, x, y, r);
  g.addColorStop(0, "#ffffff");
  g.addColorStop(0.55, rivetHex);
  g.addColorStop(1, "#334155");
  c.fillStyle = g;
  c.beginPath();
  c.arc(x, y, r, 0, Math.PI * 2);
  c.fill();

  // Bump dome
  const bg = b.createRadialGradient(x, y, 0.5, x, y, r + 1);
  bg.addColorStop(0, "#ffffff");
  bg.addColorStop(0.75, "#c8c8c8");
  bg.addColorStop(1, "#606060");
  b.fillStyle = bg;
  b.beginPath();
  b.arc(x, y, r + 1, 0, Math.PI * 2);
  b.fill();
}

/**
 * Hammered antique cathedral bronze with verdigris patina & ornate gothic relief bands (Klock-Titanen bell & bracers).
 */
export function getHammeredBronzeTextures(repeatX = 2, repeatY = 1): PbrTextureSet | null {
  const key = `bronze:${repeatX}:${repeatY}`;
  const hit = cache.get(key);
  if (hit) return hit;

  const colPair = makeCanvas(512, 512);
  const bumpPair = makeCanvas(512, 512);
  if (!colPair || !bumpPair) return null;

  const [cCanvas, c] = colPair;
  const [bCanvas, b] = bumpPair;
  const rand = seededRand(8801);

  const grad = c.createLinearGradient(0, 0, 0, 512);
  grad.addColorStop(0, "#6d5230");
  grad.addColorStop(0.35, "#9c7842");
  grad.addColorStop(0.7, "#7f5f32");
  grad.addColorStop(1, "#523c1f");
  c.fillStyle = grad;
  c.fillRect(0, 0, 512, 512);

  b.fillStyle = "#808080";
  b.fillRect(0, 0, 512, 512);

  // Hammered bronze dimples
  for (let i = 0; i < 650; i++) {
    const x = rand() * 512;
    const y = rand() * 512;
    const r = 4 + rand() * 14;
    c.fillStyle = rand() > 0.5 ? "rgba(255,224,150,0.06)" : "rgba(30,20,10,0.08)";
    c.beginPath();
    c.arc(x, y, r, 0, Math.PI * 2);
    c.fill();

    b.fillStyle = rand() > 0.5 ? "rgba(210,210,210,0.14)" : "rgba(50,50,50,0.14)";
    b.beginPath();
    b.arc(x, y, r, 0, Math.PI * 2);
    b.fill();
  }

  // Subtle verdigris patina streaks
  for (let i = 0; i < 45; i++) {
    const x = rand() * 512;
    const y = rand() * 512;
    c.fillStyle = "rgba(52, 118, 98, 0.14)";
    c.fillRect(x, y, 4 + rand() * 12, 22 + rand() * 60);
  }

  // Ornate raised gothic relief bands across the bell
  for (const bandY of [90, 240, 395, 455]) {
    c.fillStyle = "#c8a055";
    c.fillRect(0, bandY - 8, 512, 16);
    c.fillStyle = "#3f2d16";
    c.fillRect(0, bandY - 12, 512, 4);
    c.fillRect(0, bandY + 8, 512, 4);

    b.fillStyle = "#e8e8e8";
    b.fillRect(0, bandY - 8, 512, 16);
    b.fillStyle = "#282828";
    b.fillRect(0, bandY - 12, 512, 4);
    b.fillRect(0, bandY + 8, 512, 4);

    // Repeating gothic arch filigree along the band
    for (let x = 16; x < 512; x += 32) {
      c.strokeStyle = "#f2d28a";
      c.lineWidth = 2.5;
      c.beginPath();
      c.arc(x, bandY + 2, 9, Math.PI, 0);
      c.stroke();

      b.strokeStyle = "#ffffff";
      b.lineWidth = 3;
      b.beginPath();
      b.arc(x, bandY + 2, 9, Math.PI, 0);
      b.stroke();
    }
  }

  const set: PbrTextureSet = {
    map: finalizeTex(cCanvas, repeatX, repeatY, true),
    bumpMap: finalizeTex(bCanvas, repeatX, repeatY, false),
  };
  cache.set(key, set);
  return set;
}

/**
 * Weathered cracked gothic stone & dark cathedral masonry (Klock-Titanen limbs, ruins, obsidian spires).
 */
export function getWeatheredStoneTextures(baseHex = "#4a515c", repeatX = 2, repeatY = 2): PbrTextureSet | null {
  const key = `stone:${baseHex}:${repeatX}:${repeatY}`;
  const hit = cache.get(key);
  if (hit) return hit;

  const colPair = makeCanvas(512, 512);
  const bumpPair = makeCanvas(512, 512);
  if (!colPair || !bumpPair) return null;

  const [cCanvas, c] = colPair;
  const [bCanvas, b] = bumpPair;
  const rand = seededRand(4123 + baseHex.length * 37);

  c.fillStyle = baseHex;
  c.fillRect(0, 0, 512, 512);
  b.fillStyle = "#888888";
  b.fillRect(0, 0, 512, 512);

  // Coarse stone grain & moss mottling
  for (let i = 0; i < 1200; i++) {
    const x = rand() * 512;
    const y = rand() * 512;
    const s = 3 + rand() * 18;
    c.fillStyle = rand() > 0.5 ? "rgba(255,255,255,0.055)" : "rgba(0,0,0,0.09)";
    c.fillRect(x, y, s, s * (0.5 + rand()));
    b.fillStyle = rand() > 0.5 ? "rgba(220,220,220,0.14)" : "rgba(40,40,40,0.14)";
    b.fillRect(x, y, s, s);
  }

  // Masonry block seams
  const rowH = 64;
  for (let row = 0; row < 8; row++) {
    const y = row * rowH;
    c.fillStyle = "rgba(10,14,20,0.48)";
    c.fillRect(0, y, 512, 4);
    b.fillStyle = "#222222";
    b.fillRect(0, y, 512, 5);

    const offset = (row % 2) * 64;
    for (let x = offset; x < 512; x += 128) {
      c.fillStyle = "rgba(10,14,20,0.45)";
      c.fillRect(x, y, 4, rowH);
      b.fillStyle = "#222222";
      b.fillRect(x, y, 5, rowH);
    }
  }

  // Jagged stone cracks
  for (let k = 0; k < 22; k++) {
    let x = rand() * 512;
    let y = rand() * 512;
    c.strokeStyle = "rgba(8,10,14,0.68)";
    c.lineWidth = 1.6 + rand() * 1.4;
    b.strokeStyle = "#121212";
    b.lineWidth = 2.6;
    c.beginPath();
    b.beginPath();
    c.moveTo(x, y);
    b.moveTo(x, y);
    for (let seg = 0; seg < 6; seg++) {
      x += (rand() - 0.5) * 42;
      y += (rand() - 0.5) * 42;
      c.lineTo(x, y);
      b.lineTo(x, y);
    }
    c.stroke();
    b.stroke();
  }

  const set: PbrTextureSet = {
    map: finalizeTex(cCanvas, repeatX, repeatY, true),
    bumpMap: finalizeTex(bCanvas, repeatX, repeatY, false),
  };
  cache.set(key, set);
  return set;
}

/**
 * Tattered crimson-burgundy gothic cloak fabric with coarse weave & grime (Klock-Titanen).
 */
export function getCrimsonFabricTextures(): PbrTextureSet | null {
  const key = "fabric:crimson";
  const hit = cache.get(key);
  if (hit) return hit;

  const colPair = makeCanvas(512, 512);
  const bumpPair = makeCanvas(512, 512);
  if (!colPair || !bumpPair) return null;

  const [cCanvas, c] = colPair;
  const [bCanvas, b] = bumpPair;
  const rand = seededRand(9012);

  const grad = c.createLinearGradient(0, 0, 0, 512);
  grad.addColorStop(0, "#5c131d");
  grad.addColorStop(0.55, "#450d15");
  grad.addColorStop(1, "#21070b");
  c.fillStyle = grad;
  c.fillRect(0, 0, 512, 512);

  b.fillStyle = "#787878";
  b.fillRect(0, 0, 512, 512);

  // Woven cloth threads & vertical drapery folds
  for (let x = 0; x < 512; x += 4) {
    const shade = Math.sin(x * 0.08) * 18;
    c.fillStyle = shade > 0 ? "rgba(255,140,140,0.05)" : "rgba(0,0,0,0.14)";
    c.fillRect(x, 0, 3, 512);
    b.fillStyle = shade > 0 ? "rgba(200,200,200,0.14)" : "rgba(40,40,40,0.14)";
    b.fillRect(x, 0, 3, 512);
  }
  for (let y = 0; y < 512; y += 6) {
    c.fillStyle = "rgba(0,0,0,0.07)";
    c.fillRect(0, y, 512, 2);
  }

  // Torn grime & ash stains near bottom hem
  for (let i = 0; i < 180; i++) {
    const x = rand() * 512;
    const y = 260 + rand() * 252;
    c.fillStyle = "rgba(18, 12, 14, 0.25)";
    c.fillRect(x, y, 8 + rand() * 24, 10 + rand() * 34);
  }

  const set: PbrTextureSet = {
    map: finalizeTex(cCanvas, 2, 2, true),
    bumpMap: finalizeTex(bCanvas, 2, 2, false),
  };
  cache.set(key, set);
  return set;
}

/**
 * Overlapping obsidian-crimson dragon scales with glowing magma veins (Elddraken Ignis).
 */
export function getDragonScaleTextures(repeatX = 3, repeatY = 3): PbrTextureSet | null {
  const key = `dragon:${repeatX}:${repeatY}`;
  const hit = cache.get(key);
  if (hit) return hit;

  const colPair = makeCanvas(512, 512);
  const bumpPair = makeCanvas(512, 512);
  if (!colPair || !bumpPair) return null;

  const [cCanvas, c] = colPair;
  const [bCanvas, b] = bumpPair;

  // Molten under-skin peeking between scales
  c.fillStyle = "#5a1308";
  c.fillRect(0, 0, 512, 512);
  b.fillStyle = "#202020";
  b.fillRect(0, 0, 512, 512);

  const scaleW = 44;
  const scaleH = 38;
  for (let row = -1; row < 16; row++) {
    for (let col = -1; col < 14; col++) {
      const cx = col * scaleW + (row % 2) * (scaleW / 2);
      const cy = row * (scaleH * 0.78);

      const g = c.createRadialGradient(cx, cy - 6, 3, cx, cy, scaleW * 0.65);
      g.addColorStop(0, "#7c1d18");
      g.addColorStop(0.55, "#420f12");
      g.addColorStop(1, "#1c090c");
      c.fillStyle = g;
      c.beginPath();
      c.ellipse(cx, cy, scaleW * 0.48, scaleH * 0.56, 0, 0, Math.PI * 2);
      c.fill();

      c.strokeStyle = "rgba(251, 146, 60, 0.35)";
      c.lineWidth = 1.6;
      c.stroke();

      const bg = b.createRadialGradient(cx, cy - 4, 2, cx, cy, scaleW * 0.55);
      bg.addColorStop(0, "#ffffff");
      bg.addColorStop(0.7, "#909090");
      bg.addColorStop(1, "#222222");
      b.fillStyle = bg;
      b.beginPath();
      b.ellipse(cx, cy, scaleW * 0.46, scaleH * 0.54, 0, 0, Math.PI * 2);
      b.fill();
    }
  }

  const set: PbrTextureSet = {
    map: finalizeTex(cCanvas, repeatX, repeatY, true),
    bumpMap: finalizeTex(bCanvas, repeatX, repeatY, false),
  };
  cache.set(key, set);
  return set;
}

/**
 * Weathered pirate galleon oak timber planks with iron nail heads (Kraken-Skeppet).
 */
export function getPirateTimberTextures(repeatX = 3, repeatY = 2): PbrTextureSet | null {
  const key = `timber:${repeatX}:${repeatY}`;
  const hit = cache.get(key);
  if (hit) return hit;

  const colPair = makeCanvas(512, 512);
  const bumpPair = makeCanvas(512, 512);
  if (!colPair || !bumpPair) return null;

  const [cCanvas, c] = colPair;
  const [bCanvas, b] = bumpPair;
  const rand = seededRand(5519);

  c.fillStyle = "#3a2112";
  c.fillRect(0, 0, 512, 512);
  b.fillStyle = "#808080";
  b.fillRect(0, 0, 512, 512);

  const plankH = 64;
  for (let row = 0; row < 8; row++) {
    const y = row * plankH;
    const tone = 38 + Math.floor(rand() * 24);
    c.fillStyle = `rgb(${tone + 26}, ${tone + 6}, ${Math.max(10, tone - 14)})`;
    c.fillRect(0, y + 3, 512, plankH - 6);

    // Wood grain streaks
    for (let s = 0; s < 24; s++) {
      const sy = y + 5 + rand() * (plankH - 10);
      c.fillStyle = rand() > 0.5 ? "rgba(255,210,160,0.06)" : "rgba(0,0,0,0.16)";
      c.fillRect(0, sy, 512, 1.5 + rand() * 2.5);
      b.fillStyle = rand() > 0.5 ? "rgba(180,180,180,0.14)" : "rgba(50,50,50,0.14)";
      b.fillRect(0, sy, 512, 2);
    }

    // Plank seam
    c.fillStyle = "#160b06";
    c.fillRect(0, y, 512, 4);
    b.fillStyle = "#161616";
    b.fillRect(0, y, 512, 5);

    // Plank joints & iron bolts
    const jx = ((row * 173 + 64) % 440) + 32;
    c.fillStyle = "#160b06";
    c.fillRect(jx, y, 4, plankH);
    b.fillStyle = "#161616";
    b.fillRect(jx, y, 4, plankH);

    for (const nx of [jx - 12, jx + 16]) {
      for (const ny of [y + 18, y + plankH - 18]) {
        c.fillStyle = "#1e293b";
        c.beginPath();
        c.arc(nx, ny, 3.8, 0, Math.PI * 2);
        c.fill();
        b.fillStyle = "#ffffff";
        b.beginPath();
        b.arc(nx, ny, 4, 0, Math.PI * 2);
        b.fill();
      }
    }
  }

  const set: PbrTextureSet = {
    map: finalizeTex(cCanvas, repeatX, repeatY, true),
    bumpMap: finalizeTex(bCanvas, repeatX, repeatY, false),
  };
  cache.set(key, set);
  return set;
}

/**
 * Abyssal mottled Kraken tentacle hide with bioluminescent speckles (Kraken-Skeppet).
 */
export function getKrakenSkinTextures(): PbrTextureSet | null {
  const key = "kraken:skin";
  const hit = cache.get(key);
  if (hit) return hit;

  const colPair = makeCanvas(512, 512);
  const bumpPair = makeCanvas(512, 512);
  if (!colPair || !bumpPair) return null;

  const [cCanvas, c] = colPair;
  const [bCanvas, b] = bumpPair;
  const rand = seededRand(7741);

  const grad = c.createLinearGradient(0, 0, 512, 512);
  grad.addColorStop(0, "#3b0f5c");
  grad.addColorStop(0.5, "#581c87");
  grad.addColorStop(1, "#260a3f");
  c.fillStyle = grad;
  c.fillRect(0, 0, 512, 512);

  b.fillStyle = "#808080";
  b.fillRect(0, 0, 512, 512);

  for (let i = 0; i < 360; i++) {
    const x = rand() * 512;
    const y = rand() * 512;
    const r = 4 + rand() * 18;
    c.fillStyle = rand() > 0.82 ? "rgba(45, 212, 191, 0.28)" : rand() > 0.5 ? "rgba(192, 132, 252, 0.14)" : "rgba(15, 5, 30, 0.24)";
    c.beginPath();
    c.arc(x, y, r, 0, Math.PI * 2);
    c.fill();

    b.fillStyle = rand() > 0.5 ? "rgba(220,220,220,0.22)" : "rgba(40,40,40,0.22)";
    b.beginPath();
    b.arc(x, y, r * 0.8, 0, Math.PI * 2);
    b.fill();
  }

  const set: PbrTextureSet = {
    map: finalizeTex(cCanvas, 2, 3, true),
    bumpMap: finalizeTex(bCanvas, 2, 3, false),
  };
  cache.set(key, set);
  return set;
}
