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
    vol.fillMasonryBox(cx - rw, ry, cz - 27.8, cx + rw, ry + 0.78, cz - 14.7, PAL_ROOF_BLUE, 4);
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
  // 1. MOWED STRIPED GOLF FAIRWAY curving organically from Tee 3 (-10, -206) straight to Slime King (18, -264)!
  for (let z = zMin; z <= zMax; z += 0.5) {
    const t = Math.max(0, Math.min(1, (z - -204) / (-262 - -204)));
    const centerX = -8 + t * 24 + Math.sin(t * Math.PI * 1.4) * 3.8;
    const halfW = 7.6 + Math.sin(z * 0.14) * 1.5 + Math.cos(z * 0.27) * 0.8;
    const stripe = Math.floor((z + 300) / 3.2) % 2;
    const fwCol = stripe === 0 ? 0x82eb52 : 0x3da830;
    const x0 = Math.max(xMin, centerX - halfW);
    const x1 = Math.min(xMax, centerX + halfW);
    const gy = 19.55;
    vol.fillWorldBox(x0 - 0.8, gy - 0.05, z, x1 + 0.8, gy + 0.28, z + 0.5, 0x35962c, CHUNK_MAT_OPAQUE, 2);
    vol.fillWorldBox(x0, gy + 0.22, z, x1, gy + 0.42, z + 0.5, fwCol, CHUNK_MAT_OPAQUE, 2);
  }
  // 2. RICH NATURAL MEADOW FRAMING BOTH SIDES: tall layered grass clusters, rounded shrubs & grouped wildflower beds!
  const flowerBeds = [0xffe042, 0xffffff, 0xff627e, 0x70c6ff, 0xffa838];
  const grassCols = [0x3ea832, 0x4ebc3c, 0x33942b, 0x60cc46];
  const shrubCols = [0x2d8830, 0x3aa03a, 0x257428, 0x4cb544];
  let idx = 0;
  for (let z = zMin; z <= zMax; z += 1.45) {
    const t = Math.max(0, Math.min(1, (z - -204) / (-262 - -204)));
    const centerX = -8 + t * 24 + Math.sin(t * Math.PI * 1.4) * 3.8;
    const halfW = 8.2 + Math.sin(z * 0.14) * 1.5 + Math.cos(z * 0.27) * 0.8;
    for (let x = xMin; x <= xMax; x += 1.55) {
      idx++;
      const jx = x + Math.sin(idx * 12.7) * 0.55;
      const jz = z + Math.cos(idx * 19.3) * 0.55;
      const distEdge = Math.abs(jx - centerX) - halfW;
      if (distEdge < 0) continue;
      const gy = Math.round(groundAt(jx, jz)) + 0.50;
      const h = (idx * 37) % 100;
      if (distEdge > 3.6 && h < 16) {
        const r = 0.85 + (h % 3) * 0.28;
        const sh = 0.95 + (h % 3) * 0.35;
        vol.fillEllipsoid(jx, gy + sh * 0.55, jz, r, sh * 0.65, r, shrubCols, CHUNK_MAT_FOLIAGE, 6, 0.85);
      } else if (h < 62) {
        const gc = grassCols[idx % grassCols.length];
        const th = 0.55 + (h % 4) * 0.18;
        for (const [bx, bz, sc] of [[0, 0, 1.0], [0.28, 0.18, 0.82], [-0.24, 0.22, 0.72]]) {
          vol.fillWorldBox(jx + bx - 0.12, gy - 0.05, jz + bz - 0.12, jx + bx + 0.12, gy + th * sc, jz + bz + 0.12, gc, CHUNK_MAT_FOLIAGE, 4);
        }
      } else if (h < 88) {
        const fc = flowerBeds[Math.floor((jx * 0.18 + jz * 0.15 + 100)) % flowerBeds.length];
        for (const [ox, oz, sh] of [[0, 0, 0.62], [0.32, 0.22, 0.52], [-0.3, 0.18, 0.55], [0.12, -0.32, 0.48], [-0.22, -0.24, 0.58]]) {
          vol.fillWorldBox(jx + ox - 0.09, gy - 0.05, jz + oz - 0.09, jx + ox + 0.09, gy + sh, jz + oz + 0.09, 0x3ba634, CHUNK_MAT_FOLIAGE, 4);
          vol.fillWorldBox(jx + ox - 0.14, gy + sh - 0.04, jz + oz - 0.14, jx + ox + 0.14, gy + sh + 0.24, jz + oz + 0.14, fc, CHUNK_MAT_OPAQUE, 4);
        }
      } else {
        vol.fillWorldBox(jx - 0.55, gy - 0.1, jz - 0.45, jx + 0.55, gy + 0.45, jz + 0.45, 0x8e969e, CHUNK_MAT_OPAQUE, 4);
        vol.fillWorldBox(jx - 0.45, gy + 0.35, jz - 0.35, jx + 0.35, gy + 0.58, jz + 0.35, 0x4fb53e, CHUNK_MAT_FOLIAGE, 4);
      }
    }
  }
  // Charming medieval timber fairway fence posts along left & right meadow edge
  for (const [px, pz] of [[-17.5, -224], [-13.5, -238], [13.5, -228], [21.5, -242]]) {
    vol.fillMasonryBox(px - 0.28, 19.4, pz - 0.28, px + 0.28, 21.3, pz + 0.28, PAL_TIMBER, 2);
    vol.fillWorldBox(px - 0.34, 21.2, pz - 0.34, px + 0.34, 21.55, pz + 0.34, 0xffd242, CHUNK_MAT_OPAQUE, 2);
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

