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

export function encodeVoxelPacket(key: string, spec: VoxelSceneSpec): ArrayBuffer {
  const meta = {
    v: 1,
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
    palette: VOXEL_PALETTE.map((p) => ({
      r: +p.r.toFixed(3),
      g: +p.g.toFixed(3),
      b: +p.b.toFixed(3),
      rough: p.rough,
      metal: p.metal,
      emissive: p.emissive,
    })),
  };

  const enc = new TextEncoder();
  const jsonBytes = enc.encode(JSON.stringify(meta));
  const jsonPadded = (jsonBytes.byteLength + 3) & ~3;

  const voxelCount = spec.voxels.length;
  const mobCount = spec.mobs.length;
  const totalBytes = 12 + jsonPadded + 4 + voxelCount * 28 + 4 + mobCount * 28;

  const buf = new ArrayBuffer(totalBytes);
  const u8 = new Uint8Array(buf);
  const dv = new DataView(buf);

  // Magic "BKVX"
  u8[0] = 0x42; // B
  u8[1] = 0x4b; // K
  u8[2] = 0x56; // V
  u8[3] = 0x58; // X
  dv.setUint32(4, 1, true);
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
    dv.setUint16(off + 26, v.flags, true);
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

  return buf;
}

