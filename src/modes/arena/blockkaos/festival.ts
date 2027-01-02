import { VoxelBuilder } from "./builder";
import { VoxelMat as M, type VoxelSceneSpec, type VoxelMatId } from "./palette";

// A small trail guide with leaf ears, a copper bell and a scarf. Built in the
// scene packet so browser and Unreal agree on scale and position.
function guide(b: VoxelBuilder, x: number, y: number, z: number, coat: VoxelMatId, scarf: VoxelMatId) {
  b.add(x, y + 1.15, z, 2.05, 1.85, 1.7, coat);
  b.add(x, y + .57, z, 2.16, .32, 1.82, scarf);
  b.add(x + .63, y + .32, z + .95, .34, .4, .21, M.GOLD);
  for (const sign of [-1, 1]) {
    const sx = x + sign * .54;
    b.add(sx, y + .16, z + .22, .58, .34, 1.45, M.TIMBER_DARK);
    b.add(sx, y + 1.34, z + .88, .33, .48, .13, M.OBSIDIAN);
    b.add(sx - .06, y + 1.47, z + .96, .12, .13, .06, M.SNOW);
    b.add(x + sign * .78, y + 2.23, z, .45, .55, .55, coat);
    b.add(x + sign * .92, y + 2.58, z, .28, .23, .42, M.BIRCH_LEAF);
    b.add(x + sign * .82, y + 1.06, z + .86, .25, .16, .06, M.FLOWER_PINK);
  }
  b.add(x, y + 1, z + .89, .38, .15, .12, M.OBSIDIAN);
}

const flags = [M.BANNER_RED, M.BANNER_GOLD, M.BANNER_BLUE, M.FLOWER_PINK];

// Side terraces close the open edges seen from the elevated range camera.
// Static decoration only, with the nearest ridge beyond the widest banner.
function rangeValley(b: VoxelBuilder, volcanic: boolean) {
  for (const side of [-1,1]) {
    for (let i=0;i<18;i++) {
      const z = -11-i*15;
      const x = side*(87+6*Math.cos(.68*i+side));
      const height = 11+Math.round(7*Math.sin(i*.8+side)+i*.8);
      for (let j=0;j<3;j++) {
        const h = height+j*5;
        const cx = x+side*j*13;
        b.add(cx,h/2,z,13,h,15,volcanic ? M.OBSIDIAN : j===0 ? M.GRANITE_COOL : M.GRASS_DEEP);
        b.add(cx,h+.65,z,13,1.3,15,volcanic ? M.STONE_DARK : M.GRASS_MOSS);
      }
      if ((i===6 && side<0) || (i===9 && side>0)) {
        const face = x-side*6.5;
        b.add(face-side*.6,height/2+.7,z,1.2,height+1.4,8,volcanic ? M.LAVA : M.WATER_FALL);
        b.add(face-side*3,.32,z,6,.64,11,volcanic ? M.LAVA : M.WATER_SHALLOW);
        for (let j=0;j<5;j++) b.add(face-side*(1.8+j%2),1,z+2*j-4,1.5,1+j%2,1.7,volcanic ? M.TNT_CORE : M.WATER_FOAM);
      } else if (!volcanic) {
        const h = 8+i%5*2;
        b.add(x,height+3,z,1.6,4,1.6,M.TIMBER_DARK);
        for (let j=0;j<4;j++) {
          const width = (4-j)*h*.16;
          b.add(x,height+4+h*(j+.5)/4,z,width,h/4,width,[M.PINE_DARK,M.PINE_MID,M.PINE_MID,M.PINE_TIP][j]);
        }
      }
    }
    // Wildflowers beside the pennants, well away from every green.
    if (!volcanic) for (let i=0;i<13;i++) {
      const x = side*(14+i*1.6+Math.sin(i)*2), z = -10-4*i;
      for(let j=0;j<3;j++) {
        const px=x+side*j*.85, pz=z+Math.sin(j*4+i);
        b.add(px,.32,pz,.62,.64,.62,M.GRASS_DEEP);
        b.add(px,.86,pz,.75,.44,.75,[M.FLOWER_WHITE,M.FLOWER_YELLOW,M.FLOWER_PINK][i%3]);
      }
    }
  }
}

export function dressStage(spec: VoxelSceneSpec) {
  const b = new VoxelBuilder();
  // These trees used to be render-only props. Use the same breakable tiles
  // on both clients, leaving the central shot lane and the greens clear.
  if (!spec.terrainChunks?.length) {
    for (let i=0; i<20; i++) {
      const side = i%2 ? 1 : -1;
      const x = side * (24.5 + (i*7)%18), z = -10 - Math.floor(i/2)*14.5;
      if (spec.greens?.some(g => Math.hypot(g.x-x,g.z-z) < g.radius+5)) continue;
      b.addTree(x, 0, z, 8.5 + (i%4)*2.1, [M.LEAVES,M.BIRCH_LEAF,M.LEAVES_GOLD,M.PINE_MID][i%4],
        i%4 === 3 ? "pine" : "broad");
    }
    const ridge = Math.min(-215, spec.targetPos[2]-115);
    for (let j=-10; j<=10; j++) {
      if (Math.abs(j)<3) continue;
      b.addTree(j*13.5, 0, ridge+44+Math.abs(j%2)*8, 13 + Math.abs(j%4)*2, M.PINE_MID, "pine");
    }
  }
  if (spec.mode === "range") {
    const lava = spec.stageId === "volcano";
    rangeValley(b,lava);
    for (const side of [-1, 1]) {
      // Pennants on both sidelines, well outside the line of play.
      for (let i = 0; i <= 5; i++) {
        const x = side * (19 + i * 7), z = -17 - i * 23;
        b.add(x, 6, z, .38, 12, .38, M.TIMBER_DARK);
        b.add(x, 12, z, .8, .8, .8, lava ? M.TNT_CORE : M.BANNER_GOLD);
        if (i === 5) continue;
        for (let j = 0; j < 11; j++) {
          const t = (j + .5) / 11, h = 11.6 - 6 * t * (1 - t);
          const px = x + side * t * 7, pz = z - t * 23;
          b.add(px, h, pz, .82, .15, 2.14, M.TIMBER_DARK);
          if (j % 2) continue;
          const color = lava ? M.TARGET_RED : flags[(i + j / 2) % flags.length];
          b.add(px, h - .64, pz, .26, 1.3, 1.65, color);
          b.add(px, h - 1.58, pz, .26, .6, .84, color);
        }
      }
      if (!lava) for (let j = 0; j < 3; j++) {
        const x = side * (25 + 10 * j), z = -55 - j * 47, h = 19 + 6 * j + side * 2;
        const color = flags[(j + 1 + side) % flags.length];
        b.add(x, h, z, 6, 6, 6, color);
        b.add(x, h, z, 6.5, 1.1, 6.5, M.SNOW);
        b.add(x, h + 3.4, z, 4, .85, 4, color);
        b.add(x, h - 3.6, z, 4, 1.3, 4, color);
        for (const d of [-1, 1]) b.add(x + d, h - 5, z, .13, 2, .13, M.TIMBER_DARK);
        b.add(x, h - 6.25, z, 2.3, 1.55, 2.3, M.TIMBER_WARM);
      }
    }
    if (!lava && spec.stageId !== "zombie") guide(b, -8, 0, -3, M.GRASS_SUNLIT, M.BANNER_RED);
  } else if (spec.mode === "story") {
    if (spec.regionId) {
      // Both regions persist through three quests. Place a single welcoming guide on entry.
      const quarry = spec.stageId.startsWith("act2-");
      if (spec.stageId.startsWith("act2-")) {
        // The entire quarry shares one packet. The rails run from -28 to +28.
        const part = (x:number,y:number,z:number,w:number,h:number,l:number,mat:VoxelMatId) =>
          b.add(-19+x,y,-48+z,w,h,l,mat,0,"ore-cart");
        part(0,9.65,0,5.1,1.8,2.7,M.METAL_DARK);
        part(0,10.55,0,5.5,.32,3,M.GOLD);
        part(0,9.7,1.38,4.7,.74,.15,M.BANNER_RED);
        for (const sign of [-1,1]) {
          for (const rail of [-1,1]) {
            part(sign*1.65,8.52,rail*1.15,1.32,1.32,.56,M.OBSIDIAN);
            part(sign*1.65,8.52,rail*1.49,.56,.56,.16,M.GOLD);
          }
          part(sign*1.92,11.02,0,.68,1.1,.95,M.CRYSTAL_CYAN);
        }
        const start = b.voxels.length;
        guide(b,-19,10.7,-48,M.FLOWER_PINK,M.BANNER_GOLD);
        for (let i=start;i<b.voxels.length;i++) b.voxels[i].tag="ore-passenger";
      }
      const x = quarry ? -7 : 6;
      const y = spec.groundAt?.(x, -6) ?? 0;
      const firstPart = b.voxels.length;
      guide(b, x, y, -6, M.GRASS_SUNLIT, quarry ? M.BANNER_GOLD : M.BANNER_RED);
      if (!quarry) {
        for (let i = firstPart; i < b.voxels.length; i++) {
          const v = b.voxels[i];
          v.tag = v.mat === M.SNOW || (v.mat === M.OBSIDIAN && v.y > y + 1.1) ? "trail-guide-eye"
            : v.mat === M.OBSIDIAN ? "trail-guide-mouth" : v.y > y + 2 ? "trail-guide-ear" : "trail-guide";
        }
        b.add(x - 1.15, y + .85, -5.68, .54, .52, .6, M.GRASS_SUNLIT, 0, "trail-guide-paw");
      }
      for (const side of [-1, 1]) {
        for (let i = 0; i < 9; i++) {
          const px = side * (7 + b.rand() * 3);
          const z = -9 - b.rand() * 5;
          const base = spec.groundAt?.(px, z) ?? 0;
          const h = .35 + b.rand() * .63;
          if (quarry) {
            b.add(px, base + h / 2, z, .37, h, .37, i % 2 ? M.CRYSTAL_CYAN : M.CRYSTAL_MAGENTA);
          } else {
            b.add(px, base + h / 2, z, .14, h, .14, M.GRASS_DEEP);
            b.add(px, base + h, z, .46, .32, .46, i % 2 ? M.FLOWER_PINK : M.FLOWER_YELLOW);
          }
        }
      }
    } else {
      guide(b, -8, 0, -2, spec.stageIndex < 9 ? M.FLOWER_BLUE : M.GRASS_SUNLIT, M.BANNER_GOLD);
    }
  }
  spec.voxels.push(...b.voxels);
}
