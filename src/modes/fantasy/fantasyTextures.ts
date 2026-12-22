import * as THREE from "three";

export type FantasyTexPair = {
  map: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture;
};

const cache = new Map<string, FantasyTexPair | null>();

function makeCanvas(w: number, h: number): { canvas: HTMLCanvasElement; ctx: CanvasRenderingContext2D } | null {
  if (typeof document === "undefined") return null;
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext?.("2d");
  if (!ctx || typeof ctx.createLinearGradient !== "function" || !ctx.createLinearGradient(0, 0, 1, 1)) return null;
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

function cachedPair(
  key: string,
  size: number,
  repeatX: number,
  repeatY: number,
  draw: (ctx: CanvasRenderingContext2D, bctx: CanvasRenderingContext2D, size: number) => void,
): FantasyTexPair | null {
  if (cache.has(key)) return cache.get(key) ?? null;
  const col = makeCanvas(size, size);
  const bmp = makeCanvas(size, size);
  if (!col || !bmp) {
    cache.set(key, null);
    return null;
  }
  draw(col.ctx, bmp.ctx, size);
  const pair: FantasyTexPair = {
    map: finalizeTex(col.canvas, repeatX, repeatY, true),
    bumpMap: finalizeTex(bmp.canvas, repeatX, repeatY, false),
  };
  cache.set(key, pair);
  return pair;
}

function seededNoise(i: number, salt: number): number {
  const x = Math.sin(i * 127.1 + salt * 311.7) * 43758.5453;
  return x - Math.floor(x);
}

// ---------------------------------------------------------------------------
// WORLD 1: MAGISKA ÄVENTYRSGOLFEN (Fairy-tale cobblestone, mushrooms, rainbow, treasure)
// ---------------------------------------------------------------------------

export function getFairyGrassTextures(repeatX = 10, repeatY = 16): FantasyTexPair | null {
  return cachedPair(`fairy-grass-${repeatX}-${repeatY}`, 256, repeatX, repeatY, (ctx, bctx, s) => {
    const g = ctx.createLinearGradient(0, 0, s, s);
    g.addColorStop(0, "#3ca55c");
    g.addColorStop(0.5, "#2f8f4e");
    g.addColorStop(1, "#44b362");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, s, s);
    bctx.fillStyle = "#7a7a7a";
    bctx.fillRect(0, 0, s, s);

    // Lush emerald clover & grass blades
    for (let i = 0; i < 650; i++) {
      const x = seededNoise(i, 1) * s;
      const y = seededNoise(i, 2) * s;
      const h = 4 + seededNoise(i, 3) * 9;
      const bright = seededNoise(i, 4) > 0.45;
      ctx.fillStyle = bright ? "rgba(134, 239, 172, 0.34)" : "rgba(20, 83, 45, 0.32)";
      ctx.fillRect(x, y, 2, h);
      bctx.fillStyle = bright ? "#9c9c9c" : "#606060";
      bctx.fillRect(x, y, 2, h);
    }

    // Tiny fairy wildflowers & golden sparkles
    const flowerColors = ["#fef08a", "#f9a8d4", "#bae6fd", "#ffffff"];
    for (let i = 0; i < 42; i++) {
      const x = seededNoise(i, 9) * s;
      const y = seededNoise(i, 10) * s;
      const r = 1.6 + seededNoise(i, 11) * 2.2;
      ctx.fillStyle = flowerColors[i % flowerColors.length];
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
      bctx.fillStyle = "#cccccc";
      bctx.beginPath();
      bctx.arc(x, y, r, 0, Math.PI * 2);
      bctx.fill();
    }
  });
}

export function getFairyCobbleTextures(repeatX = 4, repeatY = 8): FantasyTexPair | null {
  return cachedPair(`fairy-cobble-${repeatX}-${repeatY}`, 256, repeatX, repeatY, (ctx, bctx, s) => {
    ctx.fillStyle = "#2d5a3b";
    ctx.fillRect(0, 0, s, s);
    bctx.fillStyle = "#353535";
    bctx.fillRect(0, 0, s, s);

    const rows = 6;
    const cols = 4;
    const rw = s / cols;
    const rh = s / rows;
    for (let r = 0; r < rows; r++) {
      const offset = (r % 2) * (rw * 0.5);
      for (let c = -1; c <= cols; c++) {
        const idx = r * 11 + c + 7;
        const x = c * rw + offset + 4;
        const y = r * rh + 4;
        const w = rw - 8;
        const h = rh - 8;
        const tone = 165 + Math.floor(seededNoise(idx, 3) * 42);
        const warm = Math.floor(seededNoise(idx, 5) * 18);
        ctx.fillStyle = `rgb(${tone + warm}, ${tone + 6}, ${tone - 4})`;
        ctx.beginPath();
        ctx.roundRect(x, y, w, h, 8);
        ctx.fill();

        bctx.fillStyle = "#c8c8c8";
        bctx.beginPath();
        bctx.roundRect(x + 2, y + 2, w - 4, h - 4, 7);
        bctx.fill();
      }
    }
  });
}

export function getMushroomCapTextures(baseColor = "#ef4444"): FantasyTexPair | null {
  return cachedPair(`mushroom-cap-${baseColor}`, 256, 2, 1, (ctx, bctx, s) => {
    ctx.fillStyle = baseColor;
    ctx.fillRect(0, 0, s, s);
    bctx.fillStyle = "#707070";
    bctx.fillRect(0, 0, s, s);

    // Velvet radial shading
    const g = ctx.createLinearGradient(0, 0, 0, s);
    g.addColorStop(0, "rgba(255,255,255,0.22)");
    g.addColorStop(0.6, "rgba(255,255,255,0)");
    g.addColorStop(1, "rgba(0,0,0,0.26)");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, s, s);

    // Cream glowing polka spots with raised bump
    const spots = [
      [38, 42, 20], [116, 36, 16], [198, 52, 22],
      [76, 108, 18], [162, 118, 24], [234, 132, 15],
      [34, 178, 19], [118, 196, 22], [202, 208, 18],
    ];
    for (const [x, y, r] of spots) {
      ctx.fillStyle = "#fff7ed";
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = "rgba(254, 215, 170, 0.7)";
      ctx.lineWidth = 3;
      ctx.stroke();

      bctx.fillStyle = "#e8e8e8";
      bctx.beginPath();
      bctx.arc(x, y, r, 0, Math.PI * 2);
      bctx.fill();
    }
  });
}

export function getRainbowBridgeTextures(): FantasyTexPair | null {
  return cachedPair("rainbow-bridge", 256, 1, 4, (ctx, bctx, s) => {
    const bands = ["#ff4d6d", "#ff9e00", "#ffd60a", "#38b000", "#00bbf9", "#8338ec"];
    const bw = s / bands.length;
    bands.forEach((col, i) => {
      ctx.fillStyle = col;
      ctx.fillRect(i * bw, 0, bw + 1, s);
    });
    // Forward boost chevrons
    bctx.fillStyle = "#787878";
    bctx.fillRect(0, 0, s, s);
    for (let y = 16; y < s; y += 64) {
      ctx.strokeStyle = "rgba(255,255,255,0.68)";
      ctx.lineWidth = 8;
      ctx.beginPath();
      ctx.moveTo(28, y + 32);
      ctx.lineTo(s * 0.5, y);
      ctx.lineTo(s - 28, y + 32);
      ctx.stroke();

      bctx.strokeStyle = "#e0e0e0";
      bctx.lineWidth = 8;
      bctx.beginPath();
      bctx.moveTo(28, y + 32);
      bctx.lineTo(s * 0.5, y);
      bctx.lineTo(s - 28, y + 32);
      bctx.stroke();
    }
  });
}

export function getTreasureWoodTextures(): FantasyTexPair | null {
  return cachedPair("treasure-wood", 256, 1, 1, (ctx, bctx, s) => {
    ctx.fillStyle = "#7c3f1c";
    ctx.fillRect(0, 0, s, s);
    bctx.fillStyle = "#808080";
    bctx.fillRect(0, 0, s, s);

    for (let y = 0; y < s; y += 32) {
      ctx.fillStyle = y % 64 === 0 ? "#8c4a22" : "#6f3616";
      ctx.fillRect(0, y, s, 30);
      ctx.fillStyle = "#3f1d0b";
      ctx.fillRect(0, y + 30, s, 2);
      bctx.fillStyle = "#303030";
      bctx.fillRect(0, y + 30, s, 2);
    }
    // Ornate gold bands with rivets
    for (const bx of [20, s - 46]) {
      const grad = ctx.createLinearGradient(bx, 0, bx + 26, 0);
      grad.addColorStop(0, "#ca8a04");
      grad.addColorStop(0.5, "#fde047");
      grad.addColorStop(1, "#a16207");
      ctx.fillStyle = grad;
      ctx.fillRect(bx, 0, 26, s);
      bctx.fillStyle = "#dcdcdc";
      bctx.fillRect(bx, 0, 26, s);
      for (let ry = 18; ry < s; ry += 36) {
        ctx.fillStyle = "#fef9c3";
        ctx.beginPath();
        ctx.arc(bx + 13, ry, 4.5, 0, Math.PI * 2);
        ctx.fill();
        bctx.fillStyle = "#ffffff";
        bctx.beginPath();
        bctx.arc(bx + 13, ry, 4.5, 0, Math.PI * 2);
        bctx.fill();
      }
    }
  });
}

// ---------------------------------------------------------------------------
// WORLD 2: DINO-SAFARI (Jurassic jungle, volcanic basalt/magma, dino scales, eggs)
// ---------------------------------------------------------------------------

export function getJungleTerrainTextures(repeatX = 12, repeatY = 18): FantasyTexPair | null {
  return cachedPair(`jungle-terrain-${repeatX}-${repeatY}`, 256, repeatX, repeatY, (ctx, bctx, s) => {
    const g = ctx.createLinearGradient(0, 0, s, s);
    g.addColorStop(0, "#4d7c0f");
    g.addColorStop(0.5, "#3f6212");
    g.addColorStop(1, "#5c8a1b");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, s, s);
    bctx.fillStyle = "#767676";
    bctx.fillRect(0, 0, s, s);

    // Rich earthy patches & tropical fern fronds
    for (let i = 0; i < 420; i++) {
      const x = seededNoise(i, 21) * s;
      const y = seededNoise(i, 22) * s;
      const r = 3 + seededNoise(i, 23) * 11;
      const warm = seededNoise(i, 24) > 0.72;
      ctx.fillStyle = warm ? "rgba(133, 94, 52, 0.24)" : "rgba(132, 204, 22, 0.22)";
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
      bctx.fillStyle = warm ? "#585858" : "#9a9a9a";
      bctx.beginPath();
      bctx.arc(x, y, r * 0.7, 0, Math.PI * 2);
      bctx.fill();
    }
  });
}

export function getVolcanoBasaltTextures(repeatX = 3, repeatY = 3): FantasyTexPair | null {
  return cachedPair(`volcano-basalt-${repeatX}-${repeatY}`, 256, repeatX, repeatY, (ctx, bctx, s) => {
    ctx.fillStyle = "#292524";
    ctx.fillRect(0, 0, s, s);
    bctx.fillStyle = "#909090";
    bctx.fillRect(0, 0, s, s);

    for (let i = 0; i < 160; i++) {
      const x = seededNoise(i, 31) * s;
      const y = seededNoise(i, 32) * s;
      const w = 12 + seededNoise(i, 33) * 28;
      const h = 10 + seededNoise(i, 34) * 24;
      ctx.fillStyle = i % 2 === 0 ? "#3f3836" : "#1c1917";
      ctx.fillRect(x, y, w, h);
      bctx.fillStyle = i % 2 === 0 ? "#b8b8b8" : "#505050";
      bctx.fillRect(x, y, w, h);
    }

    // Glowing magma fissures
    ctx.strokeStyle = "#ff5500";
    ctx.lineWidth = 4;
    bctx.strokeStyle = "#202020";
    bctx.lineWidth = 5;
    for (let i = 0; i < 6; i++) {
      let x = seededNoise(i, 40) * s;
      let y = 0;
      ctx.beginPath();
      bctx.beginPath();
      ctx.moveTo(x, y);
      bctx.moveTo(x, y);
      for (let step = 1; step <= 6; step++) {
        x += (seededNoise(i * 10 + step, 41) - 0.5) * 52;
        y = (step / 6) * s;
        ctx.lineTo(x, y);
        bctx.lineTo(x, y);
      }
      ctx.stroke();
      bctx.stroke();
    }
  });
}

export function getDinoScaleTextures(baseColor = "#16a34a", accentColor = "#86efac"): FantasyTexPair | null {
  return cachedPair(`dino-scales-${baseColor}-${accentColor}`, 256, 2, 2, (ctx, bctx, s) => {
    ctx.fillStyle = baseColor;
    ctx.fillRect(0, 0, s, s);
    bctx.fillStyle = "#505050";
    bctx.fillRect(0, 0, s, s);

    const step = 20;
    for (let y = 0; y < s + step; y += step) {
      const shift = ((y / step) % 2) * (step * 0.5);
      for (let x = -step; x < s + step; x += step) {
        ctx.fillStyle = accentColor;
        ctx.globalAlpha = 0.22;
        ctx.beginPath();
        ctx.arc(x + shift, y, step * 0.44, 0, Math.PI * 2);
        ctx.fill();
        ctx.globalAlpha = 1;
        ctx.strokeStyle = "rgba(0,0,0,0.22)";
        ctx.lineWidth = 1.6;
        ctx.stroke();

        bctx.fillStyle = "#cfcfcf";
        bctx.beginPath();
        bctx.arc(x + shift, y, step * 0.4, 0, Math.PI * 2);
        bctx.fill();
      }
    }
  });
}

export function getDinoEggTextures(baseColor = "#fef3c7", spotColor = "#22c55e"): FantasyTexPair | null {
  return cachedPair(`dino-egg-${baseColor}-${spotColor}`, 256, 1, 1, (ctx, bctx, s) => {
    ctx.fillStyle = baseColor;
    ctx.fillRect(0, 0, s, s);
    bctx.fillStyle = "#909090";
    bctx.fillRect(0, 0, s, s);

    for (let i = 0; i < 48; i++) {
      const x = seededNoise(i, 51) * s;
      const y = seededNoise(i, 52) * s;
      const r = 6 + seededNoise(i, 53) * 16;
      ctx.fillStyle = spotColor;
      ctx.globalAlpha = 0.72;
      ctx.beginPath();
      ctx.ellipse(x, y, r, r * 0.78, seededNoise(i, 54) * Math.PI, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalAlpha = 1;
      bctx.fillStyle = "#b4b4b4";
      bctx.beginPath();
      bctx.arc(x, y, r * 0.8, 0, Math.PI * 2);
      bctx.fill();
    }
  });
}

// ---------------------------------------------------------------------------
// WORLD 3: PIRATÖN (Deck planks, Caribbean water ripples, rum barrel oak, sand)
// ---------------------------------------------------------------------------

export function getPirateDeckTextures(repeatX = 4, repeatY = 6): FantasyTexPair | null {
  return cachedPair(`pirate-deck-${repeatX}-${repeatY}`, 256, repeatX, repeatY, (ctx, bctx, s) => {
    ctx.fillStyle = "#854d27";
    ctx.fillRect(0, 0, s, s);
    bctx.fillStyle = "#888888";
    bctx.fillRect(0, 0, s, s);

    const planks = 8;
    const pw = s / planks;
    for (let i = 0; i < planks; i++) {
      const x = i * pw;
      const shade = 115 + Math.floor(seededNoise(i, 61) * 32);
      ctx.fillStyle = `rgb(${shade + 22}, ${Math.floor(shade * 0.64)}, ${Math.floor(shade * 0.34)})`;
      ctx.fillRect(x, 0, pw - 2, s);
      ctx.fillStyle = "#2b1608";
      ctx.fillRect(x + pw - 2, 0, 2, s);
      bctx.fillStyle = "#252525";
      bctx.fillRect(x + pw - 2, 0, 2, s);

      // Wood grain & iron nails
      for (let g = 0; g < 18; g++) {
        ctx.fillStyle = "rgba(45,20,8,0.12)";
        ctx.fillRect(x + seededNoise(i * 30 + g, 62) * (pw - 4), 0, 1.5, s);
      }
      for (const ny of [24, 152]) {
        ctx.fillStyle = "#1e293b";
        ctx.beginPath();
        ctx.arc(x + pw * 0.5, ny, 2.4, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  });
}

export function getCaribbeanWaterTextures(repeatX = 16, repeatY = 20): FantasyTexPair | null {
  return cachedPair(`caribbean-water-${repeatX}-${repeatY}`, 256, repeatX, repeatY, (ctx, bctx, s) => {
    const g = ctx.createLinearGradient(0, 0, s, s);
    g.addColorStop(0, "#06b6d4");
    g.addColorStop(0.5, "#0891b2");
    g.addColorStop(1, "#0ea5e9");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, s, s);
    bctx.fillStyle = "#787878";
    bctx.fillRect(0, 0, s, s);

    // Caustic shimmering wave ribbons
    for (let i = 0; i < 55; i++) {
      const x = seededNoise(i, 71) * s;
      const y = seededNoise(i, 72) * s;
      const w = 18 + seededNoise(i, 73) * 44;
      const h = 4 + seededNoise(i, 74) * 8;
      ctx.fillStyle = i % 3 === 0 ? "rgba(207, 250, 254, 0.34)" : "rgba(103, 232, 249, 0.24)";
      ctx.beginPath();
      ctx.ellipse(x, y, w, h, 0.15, 0, Math.PI * 2);
      ctx.fill();

      bctx.fillStyle = "#c4c4c4";
      bctx.beginPath();
      bctx.ellipse(x, y, w * 0.9, h * 0.85, 0.15, 0, Math.PI * 2);
      bctx.fill();
    }
  });
}

export function getRumBarrelTextures(): FantasyTexPair | null {
  return cachedPair("rum-barrel", 256, 1, 1, (ctx, bctx, s) => {
    ctx.fillStyle = "#92400e";
    ctx.fillRect(0, 0, s, s);
    bctx.fillStyle = "#808080";
    bctx.fillRect(0, 0, s, s);

    for (let x = 0; x < s; x += 24) {
      ctx.fillStyle = x % 48 === 0 ? "#a14c15" : "#7c370d";
      ctx.fillRect(x, 0, 22, s);
      ctx.fillStyle = "#3b1706";
      ctx.fillRect(x + 22, 0, 2, s);
      bctx.fillStyle = "#2a2a2a";
      bctx.fillRect(x + 22, 0, 2, s);
    }

    // Iron bands + bold red explosive warning stripe in middle
    ctx.fillStyle = "#dc2626";
    ctx.fillRect(0, 96, s, 64);
    ctx.fillStyle = "#fef08a";
    for (let x = 16; x < s; x += 64) {
      ctx.fillRect(x, 114, 30, 28);
    }
    for (const y of [22, 74, 168, 218]) {
      ctx.fillStyle = "#334155";
      ctx.fillRect(0, y, s, 16);
      bctx.fillStyle = "#dcdcdc";
      bctx.fillRect(0, y, s, 16);
    }
  });
}

export function getTropicalSandTextures(repeatX = 6, repeatY = 6): FantasyTexPair | null {
  return cachedPair(`tropical-sand-${repeatX}-${repeatY}`, 256, repeatX, repeatY, (ctx, bctx, s) => {
    ctx.fillStyle = "#f4d38c";
    ctx.fillRect(0, 0, s, s);
    bctx.fillStyle = "#808080";
    bctx.fillRect(0, 0, s, s);
    for (let i = 0; i < 600; i++) {
      const x = seededNoise(i, 81) * s;
      const y = seededNoise(i, 82) * s;
      ctx.fillStyle = i % 2 === 0 ? "rgba(255,250,225,0.45)" : "rgba(180,130,60,0.22)";
      ctx.fillRect(x, y, 3, 2);
      bctx.fillStyle = i % 2 === 0 ? "#9c9c9c" : "#666666";
      bctx.fillRect(x, y, 3, 2);
    }
  });
}

// ---------------------------------------------------------------------------
// WORLD 4: RYMDHOPP (Lunar regolith, asteroid metal, neon warp ring, Saturn bands)
// ---------------------------------------------------------------------------

export function getLunarRegolithTextures(repeatX = 12, repeatY = 18): FantasyTexPair | null {
  return cachedPair(`lunar-regolith-${repeatX}-${repeatY}`, 256, repeatX, repeatY, (ctx, bctx, s) => {
    ctx.fillStyle = "#6b7280";
    ctx.fillRect(0, 0, s, s);
    bctx.fillStyle = "#848484";
    bctx.fillRect(0, 0, s, s);

    // Dusty lunar craters with raised rims
    for (let i = 0; i < 36; i++) {
      const x = seededNoise(i, 91) * s;
      const y = seededNoise(i, 92) * s;
      const r = 6 + seededNoise(i, 93) * 24;
      ctx.fillStyle = "rgba(55, 65, 81, 0.55)";
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = "rgba(209, 213, 219, 0.35)";
      ctx.lineWidth = 2.5;
      ctx.stroke();

      bctx.fillStyle = "#484848";
      bctx.beginPath();
      bctx.arc(x, y, r * 0.85, 0, Math.PI * 2);
      bctx.fill();
      bctx.strokeStyle = "#cccccc";
      bctx.lineWidth = 3;
      bctx.stroke();
    }
    for (let i = 0; i < 300; i++) {
      const x = seededNoise(i, 95) * s;
      const y = seededNoise(i, 96) * s;
      ctx.fillStyle = i % 2 === 0 ? "rgba(229,231,235,0.18)" : "rgba(17,24,39,0.22)";
      ctx.fillRect(x, y, 2, 2);
    }
  });
}

export function getAsteroidRockTextures(): FantasyTexPair | null {
  return cachedPair("asteroid-rock", 256, 2, 2, (ctx, bctx, s) => {
    ctx.fillStyle = "#52525b";
    ctx.fillRect(0, 0, s, s);
    bctx.fillStyle = "#808080";
    bctx.fillRect(0, 0, s, s);

    for (let i = 0; i < 90; i++) {
      const x = seededNoise(i, 101) * s;
      const y = seededNoise(i, 102) * s;
      const r = 4 + seededNoise(i, 103) * 18;
      ctx.fillStyle = i % 3 === 0 ? "#a1a1aa" : "#3f3f46";
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
      bctx.fillStyle = i % 3 === 0 ? "#d0d0d0" : "#383838";
      bctx.beginPath();
      bctx.arc(x, y, r, 0, Math.PI * 2);
      bctx.fill();
    }
  });
}

export function getSaturnBandTextures(): FantasyTexPair | null {
  return cachedPair("saturn-bands", 256, 1, 1, (ctx, bctx, s) => {
    const g = ctx.createLinearGradient(0, 0, 0, s);
    g.addColorStop(0, "#d97706");
    g.addColorStop(0.2, "#fbbf24");
    g.addColorStop(0.38, "#fde68a");
    g.addColorStop(0.55, "#f59e0b");
    g.addColorStop(0.75, "#fcd34d");
    g.addColorStop(1, "#b45309");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, s, s);
    bctx.fillStyle = "#808080";
    bctx.fillRect(0, 0, s, s);

    for (let y = 0; y < s; y += 8) {
      ctx.fillStyle = y % 16 === 0 ? "rgba(255,255,255,0.14)" : "rgba(120,53,15,0.12)";
      ctx.fillRect(0, y, s, 4);
    }
  });
}

// ---------------------------------------------------------------------------
// WORLD 5: GODISLANDET (Pastel frosting grass, peppermint stripes, waffle cone, piñata)
// ---------------------------------------------------------------------------

export function getFrostingGrassTextures(repeatX = 10, repeatY = 16): FantasyTexPair | null {
  return cachedPair(`frosting-grass-${repeatX}-${repeatY}`, 256, repeatX, repeatY, (ctx, bctx, s) => {
    const g = ctx.createLinearGradient(0, 0, s, s);
    g.addColorStop(0, "#f9a8d4");
    g.addColorStop(0.5, "#fbcfe8");
    g.addColorStop(1, "#a7f3d0");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, s, s);
    bctx.fillStyle = "#828282";
    bctx.fillRect(0, 0, s, s);

    // Colorful rainbow sprinkles scattered across pastel frosting
    const sprinkles = ["#ef4444", "#3b82f6", "#facc15", "#22c55e", "#a855f7", "#ffffff"];
    for (let i = 0; i < 180; i++) {
      const x = seededNoise(i, 111) * s;
      const y = seededNoise(i, 112) * s;
      const ang = seededNoise(i, 113) * Math.PI;
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(ang);
      ctx.fillStyle = sprinkles[i % sprinkles.length];
      ctx.fillRect(-5, -1.8, 10, 3.6);
      ctx.restore();

      bctx.save();
      bctx.translate(x, y);
      bctx.rotate(ang);
      bctx.fillStyle = "#cfcfcf";
      bctx.fillRect(-5, -1.8, 10, 3.6);
      bctx.restore();
    }
  });
}

export function getPeppermintStripeTextures(repeatX = 2, repeatY = 2): FantasyTexPair | null {
  return cachedPair(`peppermint-${repeatX}-${repeatY}`, 256, repeatX, repeatY, (ctx, bctx, s) => {
    ctx.fillStyle = "#fff5f7";
    ctx.fillRect(0, 0, s, s);
    bctx.fillStyle = "#888888";
    bctx.fillRect(0, 0, s, s);

    ctx.strokeStyle = "#ef4444";
    ctx.lineWidth = 24;
    bctx.strokeStyle = "#b0b0b0";
    bctx.lineWidth = 22;
    for (let i = -s; i < s * 2; i += 56) {
      ctx.beginPath();
      ctx.moveTo(i, 0);
      ctx.lineTo(i + s, s);
      ctx.stroke();

      bctx.beginPath();
      bctx.moveTo(i, 0);
      bctx.lineTo(i + s, s);
      bctx.stroke();
    }
  });
}

export function getWaffleConeTextures(repeatX = 3, repeatY = 3): FantasyTexPair | null {
  return cachedPair(`waffle-cone-${repeatX}-${repeatY}`, 256, repeatX, repeatY, (ctx, bctx, s) => {
    ctx.fillStyle = "#d99b43";
    ctx.fillRect(0, 0, s, s);
    bctx.fillStyle = "#505050";
    bctx.fillRect(0, 0, s, s);

    ctx.strokeStyle = "#b47320";
    ctx.lineWidth = 6;
    bctx.strokeStyle = "#dcdcdc";
    bctx.lineWidth = 6;
    for (let i = -s; i < s * 2; i += 32) {
      ctx.beginPath();
      ctx.moveTo(i, 0);
      ctx.lineTo(i + s, s);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(i, s);
      ctx.lineTo(i + s, 0);
      ctx.stroke();

      bctx.beginPath();
      bctx.moveTo(i, 0);
      bctx.lineTo(i + s, s);
      bctx.stroke();
      bctx.beginPath();
      bctx.moveTo(i, s);
      bctx.lineTo(i + s, 0);
      bctx.stroke();
    }
  });
}

export function getPinataFringeTextures(): FantasyTexPair | null {
  return cachedPair("pinata-fringe", 256, 2, 2, (ctx, bctx, s) => {
    const colors = ["#ff4d6d", "#ffb703", "#00bbf9", "#8ac926", "#9b5de5", "#fb5607"];
    const rows = 12;
    const rh = s / rows;
    bctx.fillStyle = "#707070";
    bctx.fillRect(0, 0, s, s);
    for (let r = 0; r < rows; r++) {
      ctx.fillStyle = colors[r % colors.length];
      ctx.fillRect(0, r * rh, s, rh + 1);
      // Paper fringe cuts
      for (let x = 0; x < s; x += 8) {
        ctx.fillStyle = "rgba(0,0,0,0.18)";
        ctx.fillRect(x, r * rh + rh * 0.45, 1.5, rh * 0.55);
        bctx.fillStyle = "#d8d8d8";
        bctx.fillRect(x + 2, r * rh + 2, 5, rh - 4);
      }
    }
  });
}
