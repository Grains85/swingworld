// ============================================================================
// Reusable 0.25 m Fine-Voxel & Hero Asset Kit (Shared by Story & Bomb)
// Builds high-craft architectural castles, rounded translucent bosses,
// faceted crystal clusters, sunlit meadows, and victory debris bursts while
// staying >= 60 fps via merged visible-face VoxelVolume(0.25) chunks.
// ============================================================================

import * as THREE from "three";
import {
  CHUNK_MAT_EMISSIVE,
  CHUNK_MAT_FOLIAGE,
  CHUNK_MAT_OPAQUE,
  VoxelVolume,
  type VoxelChunkData,
} from "./voxelChunkMesher";

const PAL_ASHLAR = [0xe8d0a4, 0xdfc496, 0xedd8b0, 0xd8bc8e] as const;
const PAL_COURSE = [0xc9ae82, 0xc0a478, 0xd2b88c] as const;
const PAL_QUOIN = [0xb59c76, 0xa8906c, 0xc0a782] as const;
const PAL_ROOF_BLUE = [0x2458b8, 0x1d4ca6, 0x2e66cc, 0x184294] as const;
const PAL_ROOF_RED = [0xc83c30, 0xb83226, 0xd6483a, 0xa82b20] as const;
const PAL_IVY = [0x3ea840, 0x4ebd4c, 0x329436, 0x62cc56] as const;
const PAL_TIMBER = [0x6e4422, 0x5d381a, 0x7c4e28] as const;

function fillAshlarWall(
  vol: VoxelVolume,
  x0: number, y0: number, z0: number,
  x1: number, y1: number, z1: number,
): void {
  // Calm warm sandstone masonry with real horizontal dressed-stone courses & subtle recessed mortar bands
  vol.fillMasonryBox(x0, y0, z0, x1, y1, z1, PAL_ASHLAR, 3);
  for (let cy = Math.floor(y0) + 2.5; cy < y1 - 1.0; cy += 3.0) {
    vol.fillMasonryBox(x0 - 0.12, cy, z0 - 0.12, x1 + 0.12, cy + 0.35, z1 + 0.12, PAL_COURSE, 2);
  }
}

function addGothicWindow(
  vol: VoxelVolume,
  wx: number, wy: number, wz: number,
  w: number, h: number,
  facingZ: 1 | -1 = 1,
): void {
  const dz = facingZ * 0.25;
  // Dark recessed stone arch frame + projecting sill
  vol.fillWorldBox(wx - w * 0.5 - 0.35, wy - 0.25, wz - 0.35, wx + w * 0.5 + 0.35, wy + h + 0.35, wz + 0.35, 0x4a4e5a, CHUNK_MAT_OPAQUE, 3);
  vol.fillWorldBox(wx - w * 0.5 - 0.5, wy - 0.5, wz - 0.45, wx + w * 0.5 + 0.5, wy - 0.1, wz + 0.55 * facingZ, 0xb8a07a, CHUNK_MAT_OPAQUE, 3);
  // Warm golden interior glass glow
  vol.fillWorldBox(wx - w * 0.48, wy, wz + facingZ * 0.12, wx + w * 0.48, wy + h - 0.22, wz + facingZ * 0.46, 0xe8a848, CHUNK_MAT_EMISSIVE, 3);
  vol.fillWorldBox(wx - w * 0.28, wy + h - 0.22, wz + facingZ * 0.12, wx + w * 0.28, wy + h + 0.18, wz + facingZ * 0.46, 0xe8a848, CHUNK_MAT_EMISSIVE, 3);
  // Pointed Gothic arch crown
  vol.fillWorldBox(wx - w * 0.28, wy + h - 0.25, wz + dz * 0.3 - 0.2, wx + w * 0.28, wy + h + 0.15, wz + dz * 0.3 + 0.2, 0xe8a848, CHUNK_MAT_EMISSIVE, 3);
  // Fine 0.25 m vertical mullion bar
  vol.fillWorldBox(wx - 0.14, wy, wz + facingZ * 0.38, wx + 0.14, wy + h + 0.1, wz + facingZ * 0.56, 0x3b3f4a, CHUNK_MAT_OPAQUE, 2);
}

function addTower025(
  vol: VoxelVolume,
  tx: number, ty: number, tz: number,
  radius: number, height: number,
  roofPal: readonly number[],
  bannerHex: number | null,
  withIvy = true,
): void {
  // Base plinth & flared stone foundation
  vol.fillMasonryBox(tx - radius - 1.35, ty - 5.0, tz - radius - 1.35, tx + radius + 1.35, ty + 1.8, tz + radius + 1.35, PAL_QUOIN, 3);
  vol.fillMasonryBox(tx - radius - 0.85, ty + 1.8, tz - radius - 0.85, tx + radius + 0.85, ty + 4.4, tz + radius + 0.85, PAL_QUOIN, 3);
  // Stepped mid-tower stone stringcourse belt for architectural hierarchy
  vol.fillMasonryBox(tx - radius - 0.35, ty + height * 0.52, tz - radius - 0.35, tx + radius + 0.35, ty + height * 0.52 + 0.65, tz + radius + 0.35, PAL_COURSE, 2);
  // Main ashlar shaft
  fillAshlarWall(vol, tx - radius, ty + 2.0, tz - radius, tx + radius, ty + height, tz + radius);
  // Dressed corner quoins & buttresses
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      const qx = tx + sx * (radius - 0.25);
      const qz = tz + sz * (radius - 0.25);
      vol.fillMasonryBox(qx - 0.55, ty + 1.5, qz - 0.55, qx + 0.55, ty + height - 1.0, qz + 0.55, PAL_QUOIN, 3);
    }
  }
  // Projecting corbel ring & crenellated battlements (machicolations!)
  const corbR = radius + 0.85;
  for (let a = -radius; a <= radius; a += 1.5) {
    vol.fillMasonryBox(tx + a - 0.35, ty + height - 1.8, tz + radius - 0.2, tx + a + 0.35, ty + height - 0.4, tz + corbR, PAL_QUOIN, 2);
    vol.fillMasonryBox(tx + a - 0.35, ty + height - 1.8, tz - corbR, tx + a + 0.35, ty + height - 0.4, tz - radius + 0.2, PAL_QUOIN, 2);
  }
  vol.fillMasonryBox(tx - corbR, ty + height - 0.5, tz - corbR, tx + corbR, ty + height + 0.75, tz + corbR, PAL_COURSE, 3);
  for (let mx = -corbR + 0.6; mx <= corbR - 0.5; mx += 1.75) {
    vol.fillMasonryBox(tx + mx - 0.45, ty + height + 0.75, tz + corbR - 0.75, tx + mx + 0.45, ty + height + 1.9, tz + corbR, PAL_ASHLAR, 2);
    vol.fillMasonryBox(tx + mx - 0.45, ty + height + 0.75, tz - corbR, tx + mx + 0.45, ty + height + 1.9, tz - corbR + 0.75, PAL_ASHLAR, 2);
  }
  // Steep conical roof with real overhanging eaves + golden trim & finial + fluttering pennant!
  const roofSteps = Math.round(radius * 3.4);
  const eaveR = radius + 1.65;
  for (let s = 0; s < roofSteps; s++) {
    const t = s / roofSteps;
    const rw = Math.max(0.35, eaveR * (1 - t * 0.96));
    const ry = ty + height + 1.2 + s * 0.65;
    vol.fillMasonryBox(tx - rw, ry, tz - rw, tx + rw, ry + 0.72, tz + rw, roofPal, 4);
  }
  const topY = ty + height + 1.2 + roofSteps * 0.65;
  vol.fillWorldBox(tx - 0.25, topY, tz - 0.25, tx + 0.25, topY + 2.8, tz + 0.25, 0xffd542, CHUNK_MAT_EMISSIVE, 3);
  vol.fillWorldBox(tx + 0.2, topY + 1.5, tz - 0.12, tx + 3.2, topY + 2.6, tz + 0.12, bannerHex ?? 0xe03c31, CHUNK_MAT_OPAQUE, 3);

  // Recessed Gothic windows with warm light
  addGothicWindow(vol, tx, ty + height * 0.68, tz + radius, 1.8, 3.2, 1);
  if (height > 20) addGothicWindow(vol, tx, ty + height * 0.36, tz + radius, 1.6, 2.8, 1);

  // Heraldic banner hanging on front face
  if (bannerHex !== null) {
    vol.fillWorldBox(tx - 1.1, ty + 4.0, tz + radius + 0.08, tx + 1.1, ty + 10.5, tz + radius + 0.32, bannerHex, CHUNK_MAT_OPAQUE, 3);
    vol.fillWorldBox(tx - 1.15, ty + 3.7, tz + radius + 0.08, tx + 1.15, ty + 4.2, tz + radius + 0.36, 0xffd542, CHUNK_MAT_EMISSIVE, 2);
  }

  // Cascading emerald ivy vines softening masonry corners
  if (withIvy) {
    vol.fillMasonryBox(tx - radius - 0.22, ty + 1.5, tz + radius - 1.6, tx - radius + 0.4, ty + height * 0.55, tz + radius + 0.25, PAL_IVY, 6);
    vol.fillMasonryBox(tx + radius - 0.4, ty + 1.5, tz + radius - 1.2, tx + radius + 0.22, ty + height * 0.38, tz + radius + 0.25, PAL_IVY, 6);
  }
}

/**
 * Reusable 0.25 m Fine-Voxel Grand Fairytale Castle (5 asymmetric towers, real ashlar courses,
 * recessed warm Gothic windows, overhanging conical roofs, arched gatehouse, ivy & banners).
 */
export function buildGrandFairytaleCastle025(cx: number, cy: number, cz: number): VoxelChunkData[] {
  const vol = new VoxelVolume(0.25);

  // 1. Raised dressed-stone courtyard plinth & grand stepped approach stairs
  vol.fillMasonryBox(cx - 21, cy - 3.5, cz - 26, cx + 21, cy, cz + 17, PAL_QUOIN, 3);
  vol.fillMasonryBox(cx - 19, cy - 0.25, cz - 24, cx + 19, cy + 0.25, cz + 16, PAL_ASHLAR, 3);

  // 2. Curtain walls with battlements & timber wall-walk gallery
  fillAshlarWall(vol, cx - 20, cy, cz - 14, cx - 16.5, cy + 13.5, cz + 12);
  fillAshlarWall(vol, cx + 16.5, cy, cz - 14, cx + 20, cy + 13.5, cz + 12);
  fillAshlarWall(vol, cx - 20, cy, cz - 16, cx + 20, cy + 15.0, cz - 12.5);

  // 3. Monumental Arched Gatehouse Breach (dark recessed archway behind Slime King for huge figure contrast!)
  fillAshlarWall(vol, cx - 12.5, cy, cz - 12.5, cx - 7.5, cy + 17.5, cz - 8.5);
  fillAshlarWall(vol, cx + 7.5, cy, cz - 12.5, cx + 12.5, cy + 17.5, cz - 8.5);
  fillAshlarWall(vol, cx - 13.5, cy + 19.5, cz - 13.0, cx + 13.5, cy + 24.5, cz - 8.5);
  // Dark recessed archway interior so bright emerald Slime King pops cleanly!
  vol.fillWorldBox(cx - 9.8, cy + 0.25, cz - 13.5, cx + 9.8, cy + 20.5, cz - 9.5, 0x0f1622, CHUNK_MAT_OPAQUE, 2);
  // Environmental storytelling: Slime King occupation goo tendrils oozing over the gatehouse parapet & moss patches!
  const PAL_GOO = [0x3ef558, 0x5eff6e, 0x28d644];
  for (const [gx, gyDrop, gw] of [[-9.5, 4.5, 1.4], [-5.2, 6.2, 1.6], [4.8, 5.4, 1.5], [9.2, 3.8, 1.3]]) {
    vol.fillMasonryBox(cx + gx - gw * 0.5, cy + 20.5 - gyDrop, cz - 8.7, cx + gx + gw * 0.5, cy + 24.6, cz - 8.0, PAL_GOO, 4);
  }
  // Weathered moss accumulation along courtyard plinth & lower walls
  vol.fillMasonryBox(cx - 19.5, cy - 0.2, cz + 15.2, cx - 12.0, cy + 1.4, cz + 16.4, PAL_IVY, 5);
  vol.fillMasonryBox(cx + 12.0, cy - 0.2, cz + 15.2, cx + 19.5, cy + 1.2, cz + 16.4, PAL_IVY, 5);
  // Central Keep dormer window breaking up the tall royal-blue roof!
  vol.fillMasonryBox(cx - 2.2, cy + 41.0, cz - 16.2, cx + 2.2, cy + 45.2, cz - 14.0, PAL_ASHLAR, 2);
  addGothicWindow(vol, cx, cy + 41.5, cz - 14.0, 1.8, 2.8, 1);
  vol.fillMasonryBox(cx - 2.6, cy + 45.0, cz - 16.5, cx + 2.6, cy + 46.6, cz - 13.6, PAL_ROOF_RED, 3);
  // Sculpted golden-stone voussoir arch ring
  for (let a = 0; a <= 12; a++) {
    const ang = (a / 12) * Math.PI;
    const ax = cx + Math.cos(ang) * 7.6;
    const ay = cy + 9.5 + Math.sin(ang) * 5.4;
    vol.fillMasonryBox(ax - 0.85, ay - 0.75, cz - 9.2, ax + 0.85, ay + 0.75, cz - 8.0, PAL_COURSE, 2);
  }

  // 4. SOARING CENTRAL KEEP CITADEL (height 38 m + 14 m royal-blue spire = 52 m grand silhouette!)
  fillAshlarWall(vol, cx - 11.5, cy, cz - 27, cx + 11.5, cy + 38.0, cz - 15.5);
  // Warm timber-framed upper gallery band on Central Keep
  vol.fillMasonryBox(cx - 12.0, cy + 30.5, cz - 27.5, cx + 12.0, cy + 35.0, cz - 15.0, [0xf3e8d2, 0xeadbc0], 2);
  for (let tx = -11.5; tx <= 11.5; tx += 2.3) {
    vol.fillMasonryBox(cx + tx - 0.25, cy + 30.5, cz - 15.3, cx + tx + 0.25, cy + 35.0, cz - 14.8, PAL_TIMBER, 2);
  }
  // 3 tall recessed Gothic lancet windows + grand upper rose window on Keep front face
  for (const wx of [cx - 6.0, cx, cx + 6.0]) {
    addGothicWindow(vol, wx, cy + 20.0, cz - 15.5, 2.2, 5.8, 1);
  }
  addGothicWindow(vol, cx, cy + 31.2, cz - 15.0, 2.8, 3.2, 1);
  // Steep overhanging royal-blue Central Keep roof + golden crest & crimson pennant
  for (let s = 0; s < 20; s++) {
    const rw = Math.max(0.8, 12.6 - s * 0.6);
    const ry = cy + 37.5 + s * 0.72;
    vol.fillMasonryBox(cx - rw, ry, cz - 27.8, cx + rw, ry + 0.78, cz - 14.7, PAL_ROOF_RED, 4);
  }
  vol.fillWorldBox(cx - 0.4, cy + 51.8, cz - 21.6, cx + 0.4, cy + 56.5, cz - 20.8, 0xffd542, CHUNK_MAT_EMISSIVE, 3);
  vol.fillWorldBox(cx + 0.35, cy + 54.0, cz - 21.4, cx + 5.2, cy + 56.0, cz - 21.0, 0xe03c31, CHUNK_MAT_OPAQUE, 3);

  // 5. FOUR ADDITIONAL ASYMMETRIC TOWERS (varying heights, widths & roof colors!)
  // Left Front Barbican Tower (tall, crimson/blue spire, red banner)
  addTower025(vol, cx - 17.5, cy, cz + 11.5, 4.4, 24.0, PAL_ROOF_RED, 0xd93829, true);
  // Right Front Gatehouse Tower (asymmetric lower height, blue spire, blue banner)
  addTower025(vol, cx + 17.5, cy, cz + 11.5, 4.1, 20.5, PAL_ROOF_BLUE, 0x2664cc, true);
  // Tall Slender NW Watchtower (soaring behind left barbican)
  addTower025(vol, cx - 21.0, cy, cz - 12.0, 3.8, 33.0, PAL_ROOF_RED, null, true);
  // East Belfry Turret (distinct height & slender spire)
  addTower025(vol, cx + 21.0, cy, cz - 13.0, 3.6, 30.5, PAL_ROOF_BLUE, null, false);

  return vol.extractChunks("castle025", 48);
}

/**
 * Reusable 0.25 m Sunlit Foreground Meadow (grass tufts, wildflower clusters, fieldstones)
 * to dissolve coarse 1 m terrain steps in hero tee views.
 */
export function buildSunlitMeadow025(
  xMin: number, xMax: number, zMin: number, zMax: number,
  groundAt: (x: number, z: number) => number,
): VoxelChunkData[] {
  const vol = new VoxelVolume(0.25);
  const STEP = 0.25;
  // Fairway centreline: gentle curve from the tee up to the Slime King.
  const centre = (z: number): number => {
    const t = Math.max(0, Math.min(1, (z - -204) / (-264 - -204)));
    return -8 + t * 26 + Math.sin(t * Math.PI) * 2.2;
  };
  const halfWidth = (z: number): number => 8.0 + Math.sin(z * 0.09) * 1.1 + Math.sin(z * 0.23 + 1.3) * 0.5;
  // Distance along the centreline (arc length) so mowing bands stay perpendicular to the curve.
  const arc = (z: number): number => {
    let d = 0;
    for (let zz = -200; zz > z; zz -= 0.5) {
      const dx = centre(zz - 0.5) - centre(zz);
      d += Math.hypot(dx, 0.5);
    }
    return d;
  };
  const topAt = (x: number, z: number): number => Math.round(groundAt(x, z) / 0.5) * 0.5;
  const LIGHT = 0xa8c84a;
  const DARK = 0x86ad3c;
  const ROUGH = 0x6f9a38;
  // 1. Continuous surface: rough collar + clean alternating mowing bands, sampled on the 0.25 m grid.
  for (let z = zMin; z <= zMax; z += STEP) {
    const c = centre(z);
    const hw = halfWidth(z);
    const band = Math.floor(arc(z) / 4.0) % 2;
    for (let x = xMin; x <= xMax; x += STEP) {
      const d = Math.abs(x - c);
      const g = topAt(x, z);
      // Warm path from the castle tee (16, -232) toward the gate (18, -266), with hedge-dark edges
      const pt = Math.max(0, Math.min(1, (z - -228) / (-264 - -228)));
      const pathX = 16 + pt * 2;
      const onPath = z < -206 && z > -266 && Math.abs(x - pathX) < 2.6;
      const hedge = z < -208 && z > -264 && Math.abs(x - pathX) >= 3.6 && Math.abs(x - pathX) < 4.8;
      if (d <= hw) {
        const meadow = band === 0 ? LIGHT : DARK;
        vol.fillWorldBox(x, g - 0.2, z, x + STEP, g + 0.14, z + STEP, onPath ? 0xd2b27a : hedge ? 0x3f7a32 : meadow, CHUNK_MAT_OPAQUE, 1);
      } else if (d <= hw + 1.5) {
        vol.fillWorldBox(x, g - 0.2, z, x + STEP, g + 0.08, z + STEP, ROUGH, CHUNK_MAT_OPAQUE, 1);
      }
      // The castle path (x ~16..18) lies outside the fairway strip, so paint it on whatever ground is there.
      if ((onPath || hedge) && d > hw) {
        vol.fillWorldBox(x, g - 0.05, z, x + STEP, g + 0.16, z + STEP, onPath ? 0xd2b27a : 0x3f7a32, CHUNK_MAT_OPAQUE, 1);
      }
    }
  }
  // 2. Sides: fine grass tufts, rounded shrubs and grouped 0.25 m flower clusters (no crate-like cubes).
  const flowerCols = [0xfff1f6, 0xff6f91, 0xb58cff, 0xfff1f6, 0x8fd0ff, 0xffd86b];
  const tuftCols = [0x3f9e32, 0x4fb53c, 0x358c2c, 0x5cc446];
  const shrubCols = [0x2f8a30, 0x3a9c38, 0x287a2a];
  let idx = 0;
  for (let z = zMin; z <= zMax; z += 1.3) {
    for (let x = xMin; x <= xMax; x += 1.3) {
      idx++;
      const jx = x + Math.sin(idx * 12.7) * 0.5;
      const jz = z + Math.cos(idx * 19.3) * 0.5;
      const d = Math.abs(jx - centre(jz)) - halfWidth(jz);
      if (d < 1.8) continue;
      const g = topAt(jx, jz) + 0.05;
      const h = (idx * 37) % 100;
      if (d > 5 && h < 14) {
        const r = 0.9 + (h % 3) * 0.25;
        vol.fillEllipsoid(jx, g + 0.55, jz, r, 0.7 + (h % 2) * 0.2, r, shrubCols, CHUNK_MAT_FOLIAGE, 5, 0.85);
      } else if (h < 70 && idx % 3 !== 0) {
        // Story ch1: scattered single tufts read as loose debris on the castle lawn. Keep only every
        // third cell, and make it a small grouped clump with a flower, so the lawn stays clean.
        continue;
      } else if (h < 70) {
        const gc = tuftCols[idx % tuftCols.length];
        const th = 0.5 + (h % 3) * 0.25;
        vol.fillWorldBox(jx - 0.125, g, jz - 0.125, jx + 0.125, g + th, jz + 0.125, gc, CHUNK_MAT_FOLIAGE, 3);
        vol.fillWorldBox(jx + 0.25, g, jz + 0.125, jx + 0.5, g + th * 0.7, jz + 0.375, gc, CHUNK_MAT_FOLIAGE, 3);
        vol.fillWorldBox(jx - 0.5, g, jz + 0.25, jx - 0.25, g + th * 0.8, jz + 0.5, gc, CHUNK_MAT_FOLIAGE, 3);
        const fc2 = flowerCols[idx % flowerCols.length];
        vol.fillWorldBox(jx - 0.125, g + th, jz - 0.125, jx + 0.125, g + th + 0.25, jz + 0.125, fc2, CHUNK_MAT_OPAQUE, 2);
      } else if (h < 93) {
        // grouped cluster: 4-6 tiny 0.25 m blossoms of one colour, with short stems
        const fc = flowerCols[Math.floor(Math.abs(jx * 0.21 + jz * 0.13)) % flowerCols.length];
        const offs: Array<[number, number]> = [[0, 0], [0.5, 0.25], [-0.5, 0.25], [0.25, -0.5], [-0.25, 0.5], [0.75, -0.25]];
        const n = 4 + (h % 3);
        for (let k = 0; k < n; k++) {
          const [ox, oz] = offs[k];
          const sh = 0.35 + ((k * 7 + h) % 3) * 0.1;
          vol.fillWorldBox(jx + ox - 0.125, g, jz + oz - 0.125, jx + ox, g + sh, jz + oz, 0x3d9a32, CHUNK_MAT_FOLIAGE, 2);
          vol.fillWorldBox(jx + ox - 0.125, g + sh, jz + oz - 0.125, jx + ox + 0.125, g + sh + 0.25, jz + oz + 0.125, fc, CHUNK_MAT_OPAQUE, 2);
        }
      } else {
        vol.fillWorldBox(jx - 0.4, g - 0.1, jz - 0.3, jx + 0.4, g + 0.3, jz + 0.3, 0x9a9a90, CHUNK_MAT_OPAQUE, 3);
        vol.fillWorldBox(jx - 0.25, g + 0.25, jz - 0.2, jx + 0.2, g + 0.4, jz + 0.2, 0x4fae3c, CHUNK_MAT_FOLIAGE, 3);
      }
    }
  }
  return vol.extractChunks("meadow025", 48);
}

/**
 * Reusable Iconic Rounded Translucent Slime King Hero Rig (~16 m tall, glowing inner core,
 * expressive cartoon eyes & smile, heavy jeweled golden crown seated flush on his head!).
 */
export function buildSlimeKingHeroRig(bx: number, by: number, bz: number): THREE.Group {
  const g = new THREE.Group();
  g.name = "slimeKingHero";
  g.position.set(bx, by, bz);

  // Translucent glossy emerald jelly material
  const jellyMat = new THREE.MeshPhysicalMaterial({
    color: 0x48ff5a,
    emissive: 0x24a830,
    emissiveIntensity: 0.42,
    roughness: 0.08,
    metalness: 0.02,
    clearcoat: 1.0,
    clearcoatRoughness: 0.06,
    transparent: true,
    opacity: 0.84,
  });
  // Luminous inner lime-gold core (shines right through the translucent jelly!)
  const coreMat = new THREE.MeshStandardMaterial({
    color: 0xe2ff4a,
    emissive: 0xb8ff32,
    emissiveIntensity: 0.85,
    roughness: 0.2,
  });

  // Rounded multi-tier voxel-inspired dome silhouette (13 m wide x 12 m body + 4 m crown = 16 m tall!)
  const tiers: Array<[number, number, number, number]> = [
    [13.4, 2.2, 10.6, 1.1],
    [12.6, 2.6, 10.0, 3.5],
    [11.4, 2.6, 9.2, 6.1],
    [9.8, 2.2, 8.0, 8.5],
    [7.6, 1.6, 6.4, 10.4],
  ];
  for (const [w, h, d, y] of tiers) {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), jellyMat);
    m.position.y = y;
    m.castShadow = true;
    m.receiveShadow = true;
    g.add(m);
  }
  const innerCore = new THREE.Mesh(new THREE.BoxGeometry(7.2, 6.8, 5.6), coreMat);
  innerCore.position.y = 5.4;
  g.add(innerCore);

  // Cute raised jelly side arms
  for (const sx of [-1, 1]) {
    const arm = new THREE.Mesh(new THREE.BoxGeometry(2.8, 2.6, 2.8), jellyMat);
    arm.position.set(sx * 7.6, 6.2, 1.2);
    arm.rotation.z = sx * 0.35;
    g.add(arm);
  }

  // Big expressive cartoon eyes (crisp white sclera, deep dark pupils, bright specular catchlights!)
  const whiteMat = new THREE.MeshBasicMaterial({ color: 0xecf4ee });
  const darkMat = new THREE.MeshStandardMaterial({ color: 0x0c1b12, roughness: 0.15 });
  for (const sx of [-1, 1]) {
    const sclera = new THREE.Mesh(new THREE.BoxGeometry(2.3, 2.7, 0.5), whiteMat);
    sclera.position.set(sx * 2.55, 6.9, 4.78);
    g.add(sclera);
    const pupil = new THREE.Mesh(new THREE.BoxGeometry(1.35, 1.75, 0.55), darkMat);
    pupil.position.set(sx * 2.4, 6.7, 4.92);
    g.add(pupil);
    const glint = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.55, 0.6), whiteMat);
    glint.position.set(sx * 2.85, 7.45, 5.02);
    g.add(glint);
    // Expressive angled brows
    const brow = new THREE.Mesh(new THREE.BoxGeometry(2.5, 0.55, 0.55), darkMat);
    brow.position.set(sx * 2.55, 8.65, 4.82);
    brow.rotation.z = sx * -0.18;
    g.add(brow);
  }
  // Cheeky wide grin
  const mouth = new THREE.Mesh(new THREE.BoxGeometry(4.4, 1.05, 0.5), darkMat);
  mouth.position.set(0, 3.85, 5.02);
  g.add(mouth);
  for (const sx of [-1, 1]) {
    const corner = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.95, 0.5), darkMat);
    corner.position.set(sx * 2.45, 4.35, 5.02);
    g.add(corner);
  }

  // HEAVY SCULPTED JEWELED GOLDEN CROWN SEATED FLUSH ON HIS HEAD (y = 11.1..15.6!)
  const goldMat = new THREE.MeshStandardMaterial({
    color: 0xffcf33,
    emissive: 0x996600,
    emissiveIntensity: 0.35,
    roughness: 0.22,
    metalness: 0.72,
  });
  const rubyMat = new THREE.MeshBasicMaterial({ color: 0xff2e55 });
  const sapphMat = new THREE.MeshBasicMaterial({ color: 0x22e8ff });
  const crownBase = new THREE.Mesh(new THREE.BoxGeometry(7.6, 1.6, 6.2), goldMat);
  crownBase.position.y = 11.8;
  crownBase.castShadow = true;
  g.add(crownBase);
  const crownRim = new THREE.Mesh(new THREE.BoxGeometry(8.1, 0.55, 6.6), goldMat);
  crownRim.position.y = 11.15;
  g.add(crownRim);
  // 5 heavy pointed golden crown prongs around front & sides
  const prongs: Array<[number, number, number]> = [[-3.1, 2.8, 2.7], [-1.5, 2.5, 2.8], [0, 3.5, 2.9], [1.5, 2.5, 2.8], [3.1, 2.8, 2.7]];
  for (const [px, ph, pz] of prongs) {
    const prong = new THREE.Mesh(new THREE.BoxGeometry(1.15, ph, 1.05), goldMat);
    prong.position.set(px, 12.5 + ph * 0.5, pz);
    g.add(prong);
  }
  const centerGem = new THREE.Mesh(new THREE.BoxGeometry(1.25, 1.45, 0.7), sapphMat);
  centerGem.position.set(0, 12.1, 3.2);
  g.add(centerGem);
  for (const sx of [-2.2, 2.2]) {
    const sideGem = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.95, 0.65), rubyMat);
    sideGem.position.set(sx, 12.0, 3.18);
    g.add(sideGem);
  }

  // Grounded dark-emerald contact shadow puddle beneath Slime King
  const puddleMat = new THREE.MeshStandardMaterial({ color: 0x0b3818, roughness: 0.2, transparent: true, opacity: 0.65 });
  const puddle = new THREE.Mesh(new THREE.BoxGeometry(14.8, 0.22, 11.8), puddleMat);
  puddle.position.y = 0.08;
  g.add(puddle);
  // 8 suspended luminous internal voxel bubbles inside translucent jelly body!
  const bubMat = new THREE.MeshBasicMaterial({ color: 0xeaff98, transparent: true, opacity: 0.72 });
  for (const [bx2, by2, bz2, bs] of [[-3.8, 3.2, 2.2, 0.85], [4.1, 4.4, 1.8, 0.95], [-2.2, 8.6, 1.6, 0.65], [2.8, 8.8, 2.0, 0.72], [-4.6, 6.4, -1.2, 0.8], [4.5, 2.6, -0.8, 0.75], [0.4, 2.2, 2.8, 0.62], [-1.4, 5.2, -2.0, 0.9]]) {
    const bub = new THREE.Mesh(new THREE.BoxGeometry(bs, bs, bs), bubMat);
    bub.position.set(bx2, by2, bz2);
    g.add(bub);
  }
  // Broad glossy white specular highlight patch on upper-right jelly dome!
  const specPatch = new THREE.Mesh(new THREE.BoxGeometry(2.6, 1.3, 0.3), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.52 }));
  specPatch.position.set(3.4, 9.6, 4.2);
  g.add(specPatch);
  // Taller central royal crown spire for unmistakable King authority!
  const spire = new THREE.Mesh(new THREE.BoxGeometry(1.45, 2.1, 1.25), goldMat);
  spire.position.set(0, 16.4, 2.9);
  g.add(spire);
    g.scale.setScalar(1.42);
  return g;
}

/**
 * Reusable Faceted Crystal Cluster rooted in mossy dark-granite rock (replaces stacked cylinders!).
 */
export function buildFacetedCrystalCluster(
  x: number, y: number, z: number,
  primaryHex: number, accentHex: number, name: string,
): THREE.Group {
  const g = new THREE.Group();
  g.name = name;
  g.position.set(x, y, z);

  // Mossy dark-granite rock base
  const rockMat = new THREE.MeshStandardMaterial({ color: 0x525b68, roughness: 0.85 });
  const mossMat = new THREE.MeshStandardMaterial({ color: 0x4fb53e, roughness: 0.78 });
  const baseRock = new THREE.Mesh(new THREE.DodecahedronGeometry(2.6, 0), rockMat);
  baseRock.scale.set(1.25, 0.55, 1.15);
  baseRock.position.y = 0.7;
  g.add(baseRock);
  const mossCap = new THREE.Mesh(new THREE.DodecahedronGeometry(1.8, 0), mossMat);
  mossCap.scale.set(1.2, 0.35, 1.1);
  mossCap.position.set(-0.6, 1.15, 0.4);
  g.add(mossCap);

  // 7 sharp angled hexagonal crystal shards!
  const matA = new THREE.MeshPhysicalMaterial({
    color: primaryHex,
    emissive: primaryHex,
    emissiveIntensity: 0.55,
    roughness: 0.12,
    metalness: 0.1,
    clearcoat: 1.0,
    transparent: true,
    opacity: 0.9,
  });
  const matB = new THREE.MeshPhysicalMaterial({
    color: accentHex,
    emissive: accentHex,
    emissiveIntensity: 0.65,
    roughness: 0.1,
    clearcoat: 1.0,
    transparent: true,
    opacity: 0.92,
  });
  const shards: Array<[number, number, number, number, number, number, boolean]> = [
    [0, 0, 1.35, 7.6, 0.05, 0.04, true],
    [-1.4, 0.6, 0.95, 5.4, 0.28, -0.18, false],
    [1.4, 0.5, 1.0, 5.8, -0.26, 0.14, false],
    [-0.7, -1.1, 0.85, 4.8, 0.2, 0.25, true],
    [0.9, -1.0, 0.8, 4.4, -0.22, -0.2, true],
    [-1.9, -0.3, 0.65, 3.6, 0.42, 0.1, false],
    [1.8, -0.2, 0.7, 3.8, -0.38, -0.12, false],
  ];
  for (const [sx, sz, rad, h, rz, rx, useA] of shards) {
    const geo = new THREE.CylinderGeometry(rad * 0.12, rad, h, 6);
    const mesh = new THREE.Mesh(geo, useA ? matA : matB);
    mesh.position.set(sx, 0.8 + h * 0.44, sz);
    mesh.rotation.set(rx, sx * 0.5, rz);
    mesh.castShadow = true;
    g.add(mesh);
  }
  return g;
}

/**
 * Reusable Dramatic Victory Castle-Breach Debris Burst + Golden Light Shaft!
 */
export function buildVictoryDebrisBurst(cx: number, cy: number, cz: number): THREE.Group {
  const g = new THREE.Group();
  g.name = "victoryDebrisBurst";
  g.position.set(cx, cy, cz);

  const stoneMats = [
    new THREE.MeshStandardMaterial({ color: 0xe6cda0, roughness: 0.75 }),
    new THREE.MeshStandardMaterial({ color: 0xc8ae82, roughness: 0.78 }),
    new THREE.MeshStandardMaterial({ color: 0x2458b8, roughness: 0.55 }),
    new THREE.MeshBasicMaterial({ color: 0xffe066 }),
  ];
  // 42 dramatic flying masonry blocks & golden sparks radiating outward from the gatehouse breach!
  for (let i = 0; i < 64; i++) {
    const ang = (i / 42) * Math.PI * 1.35 - Math.PI * 0.18;
    const dist = 6.5 + (i % 6) * 3.1;
    const sz = 0.65 + (i % 3) * 0.42;
    const b = new THREE.Mesh(new THREE.BoxGeometry(sz, sz * 0.85, sz), stoneMats[i % stoneMats.length]);
    b.position.set(
      Math.cos(ang) * dist,
      4.5 + Math.abs(Math.sin(ang)) * (dist * 0.85) + (i % 4) * 1.8,
      2.0 + Math.sin(i * 1.7) * 5.5,
    );
    b.rotation.set(i * 0.7, i * 1.1, i * 0.4);
    b.castShadow = true;
    g.add(b);
  }
  return g;
}


// ---------------------------------------------------------------------------
// PORTABLE HERO VOXELS (BKVX v1 voxel section) — visible in BOTH Three.js and Unreal.
// The Slime King and the shield crystals are emitted as finer destructible
// spec.voxels (palette material ids), so Unreal renders exactly what the web shows.
// See docs/story_hero_packet.md for animation / translucency notes.
// ---------------------------------------------------------------------------
export type HeroVoxelSink = {
  add(
    x: number, y: number, z: number,
    sx: number, sy: number, sz: number,
    mat: number, flags?: number, tag?: string, hp?: number,
  ): void;
};

const HM = {
  GRASS_BRIGHT: 1, STONE: 3, STONE_DARK: 4, SNOW: 14, GOLD: 15,
  OBSIDIAN: 18, CRYSTAL_CYAN: 20, CRYSTAL_MAGENTA: 21, LEAVES: 10,
} as const;
const HF_DESTR = 1 << 0;
const HF_GLOW = 1 << 2;
const HF_TARGET = 1 << 3;
const HF_BOSS = 1 << 5;

/**
 * Rounded voxel Slime King, ~22 m tall including crown (1.42x the old 14 m boss),
 * standing on the dais in front of the dark gate. Body voxels tagged "p3-boss",
 * crown voxels tagged crownTag so existing quest rules keep working.
 */
export function appendSlimeKingVoxels(b: HeroVoxelSink, bx: number, baseY: number, bz: number, crownTag: string): void {
  const S = 0.5;
  // Rounded dome profile: radius shrinks smoothly toward the top (superellipse in height).
  const bodyTop = 15.2;
  const R0 = 9.4;
  const D0 = 7.4;
  const radiusAt = (fy: number): number => {
    const t = Math.max(0, Math.min(1, fy / bodyTop));
    return Math.pow(Math.max(0, 1 - Math.pow(t, 2.6)), 0.5) * 0.92 + 0.08;
  };
  const ny = Math.round(bodyTop / S);
  for (let iy = 0; iy < ny; iy++) {
    const fy = (iy + 0.5) * S;
    const k = radiusAt(fy);
    const hw = R0 * k;
    const hd = D0 * k;
    const nx = Math.ceil(hw / S);
    const nz = Math.ceil(hd / S);
    for (let ix = -nx; ix <= nx; ix++) {
      for (let iz = -nz; iz <= nz; iz++) {
        const x = ix * S;
        const z = iz * S;
        const e = (x / hw) ** 2 + (z / hd) ** 2;
        if (e > 1.0) continue;
        // shell ~1.2 m thick keeps the voxel budget sane while the silhouette is fine
        const inner = ((x) => x)(e);
        const shellT = 1.2;
        const ei = (Math.abs(x) / Math.max(0.01, hw - shellT)) ** 2 + (Math.abs(z) / Math.max(0.01, hd - shellT)) ** 2;
        const shell = ei > 1.0 || iy === 0 || iy >= ny - 2;
        if (!shell) continue;
        void inner;
        const front = z > hd - S * 1.2;
        let mat: number = HM.GRASS_BRIGHT;
        if (front) {
          const ax = Math.abs(x);
          if (fy > 6.2 && fy < 13.4 && ax > 0.5 && ax < 6.6) {
            mat = 29; // big white eyes
            if (fy > 8.4 && fy < 11.2 && ax > 2.6 && ax < 4.4) mat = HM.OBSIDIAN; // small pupil
          } else if (fy > 2.2 && fy < 6.0 && ax < 6.2) {
            mat = 74; // skin face below the eyes
          } else if (fy > 3.2 && fy < 5.0 && ax < 3.2) {
            mat = HM.OBSIDIAN;
          } else if (fy > 4.6 && fy < 6.2 && ax >= 3.0 && ax < 4.8) {
            mat = HM.OBSIDIAN;
          } else if (fy > 5.6 && fy < 6.8 && ax >= 4.4 && ax < 5.6) {
            mat = HM.OBSIDIAN;
          }
          // dark outline around the face: ring around the eyes and a line under the mouth
          if (fy > 3.4 && fy < 4.6 && ax < 2.6) mat = HM.OBSIDIAN; // small mouth
          // cloak edges showing at the front sides
          if (mat === HM.GRASS_BRIGHT && ax > hw * 0.5 && fy < 11.0) mat = 23; // red cloak from the front
        }
        const face = front && mat !== HM.GRASS_BRIGHT;
        // Royal cloak on the back and lower sides so the king reads as a dressed character, not a green blob.
        if (!front && mat === HM.GRASS_BRIGHT && z < -hd * 0.15 && fy < 11.5) mat = 23; // red cloak
        if (!front && mat === HM.GRASS_BRIGHT && Math.abs(x) > hw * 0.72 && fy < 8.5) mat = 23;
        b.add(bx + x, baseY + fy, bz + z + (face ? S * 0.3 : 0), S * 0.99, S * 0.99, S * 0.99, mat, HF_DESTR | HF_BOSS, "p3-boss");
      }
    }
  }
  // Face plate in front of the body so the face cannot be hidden by body voxels:
  // skin oval, two big white eyes with black pupils, small mouth, red cloak panels at the front sides.
  {
    const fz = bz + D0 * 0.92 + 0.35;
    for (let fy = 1.6; fy <= 13.6; fy += S) {
      for (let fx = -7.2; fx <= 7.2; fx += S) {
        const ax = Math.abs(fx);
        const ny = (fy - 7.4) / 6.4;
        const nx = fx / 7.4;
        if (nx * nx + ny * ny > 1.0) continue;
        let mat = 74; // skin
        const eyeL = ((fx + 3.3) / 2.3) ** 2 + ((fy - 9.6) / 2.9) ** 2 <= 1;
        const eyeR = ((fx - 3.3) / 2.3) ** 2 + ((fy - 9.6) / 2.9) ** 2 <= 1;
        if (eyeL || eyeR) {
          mat = 29;
          const pc = fx < 0 ? -3.3 : 3.3;
          if (((fx - pc) / 1.0) ** 2 + ((fy - 9.3) / 1.3) ** 2 <= 1) mat = HM.OBSIDIAN;
        }
        if (fy > 3.6 && fy < 5.2 && ax < 2.4) mat = HM.OBSIDIAN; // mouth
        if (fy > 4.8 && fy < 5.8 && ax >= 2.4 && ax < 3.6) mat = HM.OBSIDIAN; // smile corners
        b.add(bx + fx, baseY + fy, fz, S * 0.99, S * 0.99, 0.45, mat, HF_DESTR | HF_BOSS, "p3-boss");
      }
    }
    // red cloak visible from the front: panels either side of the face, down to the base
    for (const side of [-1, 1]) {
      for (let fy = 0.4; fy <= 9.0; fy += S) {
        const w = 1.6 + (9.0 - fy) * 0.18;
        for (let d = 0; d < w; d += S) {
          b.add(bx + side * (7.0 + d), baseY + fy, fz - 0.6, S * 0.99, S * 0.99, 0.5, 23, HF_DESTR | HF_BOSS, "p3-boss");
        }
      }
    }
  }
  // rounded jelly arms
  for (const side of [-1, 1]) {
    for (let s = 0; s < 7; s++) {
      const ax = 8.6 + s * 0.55;
      const ay = 6.6 + s * 0.75;
      const rr = 1.25 - s * 0.05;
      for (let dx = -rr; dx <= rr; dx += S) for (let dy = -rr; dy <= rr; dy += S) for (let dz = -rr; dz <= rr; dz += S) {
        if (dx * dx + dy * dy + dz * dz > rr * rr) continue;
        b.add(bx + side * ax + dx, baseY + ay + dy, bz + 1.4 + dz, S * 0.99, S * 0.99, S * 0.99, HM.GRASS_BRIGHT, HF_DESTR | HF_BOSS, "p3-boss");
      }
    }
  }
  // ONE connected gold crown: solid band seated into the head top + 5 prongs growing out of the band
  const kTop = radiusAt(bodyTop - 1.2);
  const cRx = R0 * kTop * 1.15;
  const cRz = D0 * kTop * 1.15;
  const cy0 = baseY + bodyTop - 1.4;
  const C = 0.5;
  const bandH = 2.6;
  for (let y = 0; y < bandH; y += C) {
    for (let x = -cRx - C; x <= cRx + C; x += C) {
      for (let z = -cRz - C; z <= cRz + C; z += C) {
        const e = (x / cRx) ** 2 + (z / cRz) ** 2;
        if (e > 1.08 || e < 0.5) continue;
        b.add(bx + x, cy0 + y + C * 0.5, bz + z, C * 0.99, C * 0.99, C * 0.99, HM.GOLD, HF_DESTR | HF_GLOW | HF_TARGET | HF_BOSS, crownTag);
      }
    }
  }
  const prongAngles = [-1.25, -0.62, 0, 0.62, 1.25];
  for (const ang of prongAngles) {
    const px = Math.sin(ang) * cRx * 0.98;
    const pz = Math.cos(ang) * cRz * 0.98;
    const ph = ang === 0 ? 5.0 : Math.abs(ang) < 1 ? 3.6 : 4.3;
    for (let y = bandH - C; y < bandH + ph; y += C) {
      const taper = 0.75 - 0.45 * ((y - bandH) / ph);
      const w = Math.max(C, taper);
      for (let dx = -w; dx <= w; dx += C) for (let dz = -w; dz <= w; dz += C) {
        if (Math.abs(dx) + Math.abs(dz) > w * 1.5) continue;
        b.add(bx + px + dx, cy0 + y + C * 0.5, bz + pz + dz, C * 0.99, C * 0.99, C * 0.99, HM.GOLD, HF_DESTR | HF_GLOW | HF_TARGET | HF_BOSS, crownTag);
      }
    }
  }
  // gems set into the front of the band (overlap the band so they stay connected)
  const gemZ = cRz * 0.98;
  b.add(bx, cy0 + 1.0, bz + gemZ, 1.1, 1.1, 0.7, HM.CRYSTAL_CYAN, HF_DESTR | HF_GLOW | HF_TARGET | HF_BOSS, crownTag);
  b.add(bx - 2.8, cy0 + 1.0, bz + gemZ * 0.9, 0.8, 0.8, 0.6, HM.CRYSTAL_MAGENTA, HF_DESTR | HF_GLOW | HF_TARGET | HF_BOSS, crownTag);
  b.add(bx + 2.8, cy0 + 1.0, bz + gemZ * 0.9, 0.8, 0.8, 0.6, HM.CRYSTAL_MAGENTA, HF_DESTR | HF_GLOW | HF_TARGET | HF_BOSS, crownTag);
}

/**
 * Faceted crystal cluster rooted in a dark rock base. All voxels carry the
 * crystal's quest tag, so a hit anywhere on the cluster counts.
 */
export function appendFacetedCrystalVoxels(
  b: HeroVoxelSink, x: number, baseY: number, z: number, tag: string, primaryMagenta: boolean,
): void {
  const A = primaryMagenta ? HM.CRYSTAL_MAGENTA : HM.CRYSTAL_CYAN;
  const B = primaryMagenta ? HM.CRYSTAL_CYAN : HM.CRYSTAL_MAGENTA;
  const F = HF_DESTR | HF_GLOW | HF_TARGET;
  // rock base
  for (let ix = -2; ix <= 2; ix++) {
    for (let iz = -2; iz <= 2; iz++) {
      if (Math.abs(ix) + Math.abs(iz) > 3) continue;
      b.add(x + ix * 0.9, baseY + 0.45, z + iz * 0.9, 0.9, 0.9, 0.9, HM.STONE_DARK, HF_DESTR, tag);
    }
  }
  // shards: [ox, oz, height, leanX, leanZ, mat]
  const shards: Array<[number, number, number, number, number, number]> = [
    [0, 0, 8.4, 0, 0, A],
    [-1.6, 0.6, 5.8, -0.22, 0.08, B],
    [1.6, 0.5, 6.2, 0.22, 0.06, B],
    [-0.8, -1.3, 4.6, -0.1, -0.24, A],
    [1.0, -1.2, 4.2, 0.12, -0.22, A],
    [-2.2, -0.4, 3.2, -0.34, -0.05, B],
    [2.2, -0.3, 3.4, 0.34, -0.05, B],
  ];
  const S = 0.7;
  for (const [ox, oz, hgt, lx, lz, mat] of shards) {
    const n = Math.round(hgt / S);
    for (let i = 0; i < n; i++) {
      const t = i / n;
      const w = Math.max(0.45, (1.5 - t * 1.15) * (hgt > 7 ? 1.15 : 0.9));
      b.add(x + ox + lx * i * S, baseY + 0.9 + (i + 0.5) * S, z + oz + lz * i * S, w, S * 0.98, w, mat, F, tag);
    }
  }
}

/**
 * Victory debris burst geometry (masonry + gold blocks frozen mid-air around the gate).
 * NOT added to the initial packet: BKVX has no per-voxel visibility bit, so these are
 * spawned by the victory explosion events instead. Provided for the Bomb worker.
 */
export function victoryDebrisVoxels(cx: number, cy: number, cz: number): Array<[number, number, number, number]> {
  const out: Array<[number, number, number, number]> = [];
  for (let i = 0; i < 64; i++) {
    const ang = (i / 64) * Math.PI * 1.35 - Math.PI * 0.18;
    const dist = 6.5 + (i % 6) * 3.1;
    const sz = 0.65 + (i % 3) * 0.42;
    out.push([
      cx + Math.cos(ang) * dist,
      cy + 4.5 + Math.abs(Math.sin(ang)) * (dist * 0.85) + (i % 4) * 1.8,
      cz + 2.0 + Math.sin(i * 1.7) * 5.5,
      sz,
    ]);
  }
  return out;
}


// ============================================================================
// 0.25 m village + mill detail, bold enough to read from Tee 1:
// contrasting tile courses with staggered joints on the gable faces, dark timber
// studs + braces + sill beams on the front walls, framed windows with mullion
// crosses and flower boxes, plank doors. Chimney smoke becomes a small stone cap.
// ============================================================================
type House025 = [number, number, number, number, number, number, 1 | -1];
const VILLAGE_HOUSES_025: House025[] = [
  [-19, -24, 7.5, 6.5, 4.0, 0, 1],
  [-31, -34, 9.0, 7.5, 5.5, 1, 1],
  [22, -26, 8.0, 6.5, 4.2, 2, 1],
  [34, -36, 9.5, 7.5, 5.2, 0, -1],
  [-16, -50, 8.5, 7.0, 4.8, 0, 1],
  [-28, -56, 10.0, 8.0, 6.0, 1, 1],
  [-15, -66, 8.0, 6.5, 4.5, 3, 1],
  [-29, -74, 9.5, 7.5, 5.5, 0, 1],
  [-42, -62, 8.0, 7.0, 4.2, 2, 1],
  [22, -48, 8.5, 7.0, 5.0, 1, 1],
  [35, -56, 9.0, 7.5, 5.2, 0, -1],
  [24, -68, 10.5, 8.0, 6.2, 0, 1],
  [38, -74, 8.0, 6.5, 4.4, 3, -1],
  [16, -84, 8.5, 7.0, 4.8, 2, 1],
  [-2, -88, 9.0, 7.5, 5.0, 1, 1],
  [-38, -86, 8.5, 7.0, 4.5, 0, 1],
  [36, -102, 8.5, 7.0, 4.6, 0, 1],
  [-46, -118, 9.0, 7.0, 5.0, 1, 1],
];
// [tile, darker course line, lighter highlight]
const ROOF_TILES = [
  [0xd6483a, 0x7e1f16, 0xf0705a],
  [0x2e66cc, 0x14306e, 0x5a8ee8],
  [0xd8b25a, 0x8a6a24, 0xf0d488],
  [0x6d7c8c, 0x36404c, 0x9aa8b8],
];
const TIMBER = 0x4a2c14;

export function buildVillageAndMill025(groundAt: (x: number, z: number) => number): VoxelChunkData[] {
  const vol = new VoxelVolume(0.25);
  const Q = 0.25;
  for (const [cx, cz, w, d, h, kind, facing] of VILLAGE_HOUSES_025) {
    const baseY = groundAt(cx, cz);
    const hw = w * 0.5, hd = d * 0.5;
    const [tile, dark, light] = ROOF_TILES[kind];
    const roofBaseY = baseY + 1.0 + h;
    const steps = Math.ceil(hw / 0.55) + 2;
    const gableZ = [cz + hd + 0.85, cz - hd - 0.85];
    for (let s = 0; s < steps; s++) {
      const rw = Math.max(0.4, hw + 0.9 - s * 0.55);
      const ry = roofBaseY + s * 0.5;
      // gable faces: each 0.5 m course gets a dark lower lip and staggered vertical joints
      for (const gz of gableZ) {
        const out = gz > cz ? 1 : -1;
        const z0 = out > 0 ? gz + 0.04 : gz - 0.5;
        const z1 = out > 0 ? gz + 0.5 : gz - 0.04;
        vol.fillWorldBox(cx - rw, ry, z0, cx + rw, ry + 0.12, z1, dark, CHUNK_MAT_OPAQUE, 2);
        vol.fillWorldBox(cx - rw, ry + 0.12, z0, cx + rw, ry + 0.2, z1, light, CHUNK_MAT_OPAQUE, 2);
        for (let x = cx - rw + ((s % 2) ? 0.5 : 0.0); x < cx + rw - 0.1; x += 1.0) {
          vol.fillWorldBox(x, ry + 0.12, z0, x + 0.1, ry + 0.5, z1, dark, CHUNK_MAT_OPAQUE, 2);
        }
      }
      // side slopes: tile rows along z with staggered joints
      for (const sx of [-1, 1]) {
        const xf = sx < 0 ? cx - rw : cx + rw;
        const x0 = sx < 0 ? xf - 0.5 : xf - 0.02;
        const xw = 0.52;
        vol.fillWorldBox(x0, ry, cz - hd - 0.85, x0 + xw, ry + 0.12, cz + hd + 0.85, dark, CHUNK_MAT_OPAQUE, 2);
        for (let z = cz - hd - 0.8 + ((s % 2) ? 0.5 : 0); z < cz + hd + 0.8; z += 1.0) {
          vol.fillWorldBox(x0, ry + 0.12, z, x0 + xw, ry + 0.5, z + 0.1, dark, CHUNK_MAT_OPAQUE, 2);
        }
      }
      void tile;
    }
    // ridge cap
    {
      const topY = roofBaseY + steps * 0.5;
      vol.fillWorldBox(cx - 0.4, topY - 0.1, cz - hd - 0.9, cx + 0.4, topY + 0.2, cz + hd + 0.9, dark, CHUNK_MAT_OPAQUE, 2);
    }
    // timber framing on the camera-facing wall
    const wallZ = cz + facing * hd;
    const z0 = facing > 0 ? wallZ + 0.36 : wallZ - 0.62;
    const z1 = facing > 0 ? wallZ + 0.62 : wallZ - 0.36;
    const yb = baseY + 1.0, yt = baseY + 1.0 + h;
    for (let x = cx - hw + 0.9; x <= cx + hw - 0.8; x += 1.6) {
      if (Math.abs(x + 0.125 - cx) < 1.3) continue;
      vol.fillWorldBox(x, yb, z0, x + 0.25, yt, z1, TIMBER, CHUNK_MAT_OPAQUE, 2);
    }
    for (const sx of [-1, 1]) {
      const x = sx < 0 ? cx - hw : cx + hw - 0.3;
      vol.fillWorldBox(x, yb, z0, x + 0.3, yt, z1, TIMBER, CHUNK_MAT_OPAQUE, 2);
    }
    // sill, mid and top beams
    for (const by of [yb, yb + Math.min(3.0, h * 0.52), yt - 0.3]) {
      vol.fillWorldBox(cx - hw, by, z0, cx + hw, by + 0.3, z1, TIMBER, CHUNK_MAT_OPAQUE, 2);
    }
    // diagonal braces in the corner bays
    const n = Math.floor((yt - yb) / Q);
    for (let k = 0; k < n; k++) {
      const y = yb + k * Q;
      const t = k / Math.max(1, n - 1);
      for (const sx of [-1, 1]) {
        const x = cx + sx * (hw - 0.4 - t * 1.3) - 0.12;
        vol.fillWorldBox(x, y, z0, x + 0.25, y + Q, z1, TIMBER, CHUNK_MAT_OPAQUE, 2);
      }
    }
    // framed windows with mullion cross + flower box
    const winY = baseY + 2.1;
    const wz0 = facing > 0 ? wallZ + 0.62 : wallZ - 0.78;
    const wz1 = wz0 + 0.16;
    for (const wx of [cx - hw * 0.55, cx + hw * 0.55]) {
      const F = 0x3a2410;
      vol.fillWorldBox(wx - 0.75, winY - 0.1, wz0, wx - 0.5, winY + 1.25, wz1, F, CHUNK_MAT_OPAQUE, 2);
      vol.fillWorldBox(wx + 0.5, winY - 0.1, wz0, wx + 0.75, winY + 1.25, wz1, F, CHUNK_MAT_OPAQUE, 2);
      vol.fillWorldBox(wx - 0.75, winY + 1.1, wz0, wx + 0.75, winY + 1.3, wz1, F, CHUNK_MAT_OPAQUE, 2);
      vol.fillWorldBox(wx - 0.75, winY - 0.12, wz0, wx + 0.75, winY + 0.08, wz1, F, CHUNK_MAT_OPAQUE, 2);
      vol.fillWorldBox(wx - 0.07, winY, wz0 + 0.02, wx + 0.07, winY + 1.1, wz1 + 0.02, 0x6b4423, CHUNK_MAT_OPAQUE, 2);
      vol.fillWorldBox(wx - 0.5, winY + 0.5, wz0 + 0.02, wx + 0.5, winY + 0.64, wz1 + 0.02, 0x6b4423, CHUNK_MAT_OPAQUE, 2);
      // flower box
      const fb0 = facing > 0 ? wz1 : wz0 - 0.3;
      vol.fillWorldBox(wx - 0.8, winY - 0.5, fb0, wx + 0.8, winY - 0.12, fb0 + 0.3, 0x6b4423, CHUNK_MAT_OPAQUE, 2);
      const blooms = [0xff3f6e, 0xfff4fa, 0xffd23a, 0xb06cff];
      for (let b = 0; b < 6; b++) {
        const bx = wx - 0.75 + b * 0.26;
        vol.fillWorldBox(bx, winY - 0.12, fb0 + 0.02, bx + 0.22, winY + 0.16, fb0 + 0.28, blooms[b % 4], CHUNK_MAT_OPAQUE, 2);
      }
    }
    // plank door with frame and iron bands
    const dx0 = facing > 0 ? wallZ + 0.62 : wallZ - 0.76;
    vol.fillWorldBox(cx - 1.0, baseY + 1.0, dx0, cx - 0.8, baseY + 3.4, dx0 + 0.1, TIMBER, CHUNK_MAT_OPAQUE, 2);
    vol.fillWorldBox(cx + 0.8, baseY + 1.0, dx0, cx + 1.0, baseY + 3.4, dx0 + 0.1, TIMBER, CHUNK_MAT_OPAQUE, 2);
    vol.fillWorldBox(cx - 1.0, baseY + 3.2, dx0, cx + 1.0, baseY + 3.45, dx0 + 0.1, TIMBER, CHUNK_MAT_OPAQUE, 2);
    for (const by of [baseY + 1.5, baseY + 2.7]) vol.fillWorldBox(cx - 0.8, by, dx0 + 0.02, cx + 0.8, by + 0.14, dx0 + 0.12, 0x2a2a2e, CHUNK_MAT_OPAQUE, 2);
  }
  // windmill: stone base courses on the front face
  {
    const mx = 28, mz = -54;
    const my = groundAt(mx, mz);
    for (let y = my - 0.5; y < my + 4.5; y += 0.5) {
      const c = (Math.round(y / 0.5) % 2) ? 0x7a6c52 : 0xab9d80;
      vol.fillWorldBox(mx - 4.25, y, mz + 4.2, mx + 4.25, y + 0.12, mz + 4.32, c, CHUNK_MAT_OPAQUE, 2);
    }
  }
  return vol.extractChunks("village025", 48);
}
