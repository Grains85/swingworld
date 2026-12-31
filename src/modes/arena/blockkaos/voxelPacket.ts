// ============================================================================
// Binary "BKVX" Voxel Scene Packet Encoder for Unreal HQ (/hq/hole)
// 100% open-source, compact, zero-dependency binary format.
// Layout:
//   [0..3]   ASCII "BKVX"
//   [4..7]   uint32 version = 1
//   [8..11]  uint32 jsonByteLength
//   [12..]   UTF-8 JSON metadata (padded to 4-byte boundary)
//   [...]    uint32 voxelCount + voxelCount * 28 bytes:
//              float32 x, y, z, sx, sy, sz, uint16 mat, uint16 flags
//   [...]    uint32 mobCount + mobCount * 28 bytes:
//              uint32 id, float32 x, y, z, yaw, scale, uint32 kind
// ============================================================================

import { VOXEL_PALETTE, type VoxelSceneSpec } from "./palette";
import { QUAD_STRIDE_BYTES } from "./voxelChunkMesher";

export function encodeVoxelPacket(key: string, spec: VoxelSceneSpec): ArrayBuffer {
  const chunks = spec.terrainChunks && spec.terrainChunks.length > 0 ? spec.terrainChunks : null;
  const version = chunks ? 2 : 1;

  const meta = {
    v: version,
    key,
    mode: spec.mode,
    stageId: spec.stageId,
    title: spec.titleEn,
    mechanic: spec.mechanic,
    worldBuilt: !!spec.worldBuilt,
    biome: spec.biome ?? "",
    sun: spec.sunDir,
    skyTop: spec.skyTopHex,
    skyHorizon: spec.skyHorizonHex,
    fog: spec.fogHex,
    ground: spec.groundHex,
    waterLevel: spec.waterLevel,
    tee: spec.teePos,
    target: spec.targetPos,
    palette: VOXEL_PALETTE.map((p, pi) => ({
      r: +p.r.toFixed(3),
      g: +p.g.toFixed(3),
      b: +p.b.toFixed(3),
      rough: p.rough,
      metal: p.metal,
      // Story ch1: the golden bell hangs in the shaded gate and read as a dark olive dome.
      // Gold is self-lit in story packets so it stays golden in shade (bell, rings, crown).
      emissive: spec.mode === "story" && pi === 15 ? Math.max(p.emissive, 0.6) : spec.mode === "story" && pi === 29 ? Math.max(p.emissive, 0.45) : p.emissive,
    })),
  };

  const enc = new TextEncoder();
  const jsonBytes = enc.encode(JSON.stringify(meta));
  const jsonPadded = (jsonBytes.byteLength + 3) & ~3;

  const voxelCount = spec.voxels.length;
  const mobCount = spec.mobs.length;
  let chunkBytes = 0;
  if (chunks) {
    chunkBytes = 4;
    for (const c of chunks) chunkBytes += 4 + c.quadCount * QUAD_STRIDE_BYTES;
  }
  const totalBytes = 12 + jsonPadded + 4 + voxelCount * 28 + 4 + mobCount * 28 + chunkBytes;

  const buf = new ArrayBuffer(totalBytes);
  const u8 = new Uint8Array(buf);
  const dv = new DataView(buf);

  // Magic "BKVX"
  u8[0] = 0x42; // B
  u8[1] = 0x4b; // K
  u8[2] = 0x56; // V
  u8[3] = 0x58; // X
  dv.setUint32(4, version, true);
  dv.setUint32(8, jsonBytes.byteLength, true);
  u8.set(jsonBytes, 12);

  let off = 12 + jsonPadded;
  dv.setUint32(off, voxelCount, true);
  off += 4;

  for (let i = 0; i < voxelCount; i++) {
    const v = spec.voxels[i];
    dv.setFloat32(off, v.x, true);
    dv.setFloat32(off + 4, v.y, true);
    dv.setFloat32(off + 8, v.z, true);
    dv.setFloat32(off + 12, v.sx, true);
    dv.setFloat32(off + 16, v.sy, true);
    dv.setFloat32(off + 20, v.sz, true);
    dv.setUint16(off + 24, v.mat, true);
    // Story ch1: bit 15 marks a voxel that is already gone (completed quest step or destroyed).
    // Unreal hides it while building, so a rebuilt or freshly loaded scene never shows it, even
    // when removal deltas arrive before the async packet build finishes. Index stays stable.
    dv.setUint16(off + 26, v.alive === false ? (v.flags | 0x8000) : (v.flags & 0x7fff), true);
    off += 28;
  }

  dv.setUint32(off, mobCount, true);
  off += 4;

  for (let i = 0; i < mobCount; i++) {
    const m = spec.mobs[i];
    dv.setUint32(off, m.id, true);
    dv.setFloat32(off + 4, m.x, true);
    dv.setFloat32(off + 8, m.y, true);
    dv.setFloat32(off + 12, m.z, true);
    dv.setFloat32(off + 16, m.yaw, true);
    dv.setFloat32(off + 20, m.scale, true);
    dv.setUint32(off + 24, m.kind, true);
    off += 28;
  }

  if (chunks) {
    dv.setUint32(off, chunks.length, true);
    off += 4;
    for (const c of chunks) {
      dv.setUint32(off, c.quadCount, true);
      off += 4;
      const bytes = new Uint8Array(c.quads, 0, c.quadCount * QUAD_STRIDE_BYTES);
      u8.set(bytes, off);
      off += bytes.byteLength;
    }
  }

  return buf;
}

