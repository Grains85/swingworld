// Generates airy, sculptural Nordic parkland tree variants (bare-trunk Scots pines,
// open-crown parkland oak/maple/birch) from the existing CC0 GLB meshes in unreal/SourceAssets/Meshes
// and registers them in unreal/SourceAssets/manifest.json.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const assetsDir = path.join(root, "unreal/SourceAssets");
const meshDir = path.join(assetsDir, "Meshes");
const manifestPath = path.join(assetsDir, "manifest.json");

function readGlb(filePath) {
  const buf = fs.readFileSync(filePath);
  const jsonLen = buf.readUInt32LE(12);
  const gltf = JSON.parse(buf.subarray(20, 20 + jsonLen).toString("utf8"));
  const binHeader = 20 + jsonLen;
  const binLen = buf.readUInt32LE(binHeader);
  const bin = Buffer.from(buf.subarray(binHeader + 8, binHeader + 8 + binLen));
  return { gltf, bin };
}

function writeGlb(filePath, gltf, bin) {
  let jsonBuf = Buffer.from(JSON.stringify(gltf), "utf8");
  while (jsonBuf.length % 4 !== 0) jsonBuf = Buffer.concat([jsonBuf, Buffer.from(" ")]);
  let binBuf = bin;
  while (binBuf.length % 4 !== 0) binBuf = Buffer.concat([binBuf, Buffer.alloc(1)]);
  const total = 12 + 8 + jsonBuf.length + 8 + binBuf.length;
  const out = Buffer.alloc(total);
  out.writeUInt32LE(0x46546c67, 0); // glTF
  out.writeUInt32LE(2, 4);
  out.writeUInt32LE(total, 8);
  out.writeUInt32LE(jsonBuf.length, 12);
  out.writeUInt32LE(0x4e4f534a, 16); // JSON
  jsonBuf.copy(out, 20);
  const binOff = 20 + jsonBuf.length;
  out.writeUInt32LE(binBuf.length, binOff);
  out.writeUInt32LE(0x004e4942, binOff + 4); // BIN
  binBuf.copy(out, binOff + 8);
  fs.writeFileSync(filePath, out);
}

function getAccessorFloat32(gltf, bin, accIdx) {
  const acc = gltf.accessors[accIdx];
  const bv = gltf.bufferViews[acc.bufferView];
  const offset = (bv.byteOffset || 0) + (acc.byteOffset || 0);
  const comps = acc.type === "VEC3" ? 3 : acc.type === "VEC2" ? 2 : 1;
  return { acc, arr: new Float32Array(bin.buffer, bin.byteOffset + offset, acc.count * comps), comps };
}

function getIndices(gltf, bin, accIdx) {
  const acc = gltf.accessors[accIdx];
  const bv = gltf.bufferViews[acc.bufferView];
  const offset = (bv.byteOffset || 0) + (acc.byteOffset || 0);
  if (acc.componentType === 5125) return new Uint32Array(bin.buffer, bin.byteOffset + offset, acc.count);
  return new Uint16Array(bin.buffer, bin.byteOffset + offset, acc.count);
}

function recomputeMinMax(acc, arr, comps) {
  const min = new Array(comps).fill(Infinity);
  const max = new Array(comps).fill(-Infinity);
  for (let i = 0; i < arr.length; i += comps) {
    for (let c = 0; c < comps; c++) {
      const v = arr[i + c];
      if (v < min[c]) min[c] = v;
      if (v > max[c]) max[c] = v;
    }
  }
  acc.min = min;
  acc.max = max;
}

function sculptVariant(srcName, dstName, transformPrim) {
  const { gltf, bin } = readGlb(path.join(meshDir, srcName + ".glb"));
  gltf.meshes[0].name = dstName;
  if (gltf.nodes?.[0]) gltf.nodes[0].name = dstName;
  if (gltf.scenes?.[0]) gltf.scenes[0].name = dstName;

  for (const prim of gltf.meshes[0].primitives) {
    const mat = gltf.materials[prim.material];
    const oldSlot = mat.name;
    mat.name = oldSlot.replace(srcName + "_", dstName + "_");
    const pos = getAccessorFloat32(gltf, bin, prim.attributes.POSITION);
    const nrm = prim.attributes.NORMAL !== undefined ? getAccessorFloat32(gltf, bin, prim.attributes.NORMAL) : null;
    const idx = prim.indices !== undefined ? getIndices(gltf, bin, prim.indices) : null;
    const kind = oldSlot.includes("leaf") ? "leaf" : oldSlot.includes("trunk") ? "trunk" : "branch";
    transformPrim(kind, oldSlot, pos.arr, nrm?.arr || null, idx);
    recomputeMinMax(pos.acc, pos.arr, 3);
  }

  writeGlb(path.join(meshDir, dstName + ".glb"), gltf, bin);

  const manifest = JSON.parse(fs.readFileSync(manifestPath, "utf8"));
  const srcSpec = manifest.meshes[srcName];
  manifest.meshes[dstName] = {
    file: "Meshes/" + dstName + ".glb",
    slots: srcSpec.slots.map((s) => ({
      ...s,
      slot: s.slot.replace(srcName + "_", dstName + "_"),
    })),
  };
  fs.writeFileSync(manifestPath, JSON.stringify(manifest, null, 1) + "\n");
  console.log("Sculpted", dstName, "from", srcName);
}

// Collapse triangles whose centroid fails predicate (cleanly removes lower skirt / makes sky gaps)
function pruneTriangles(pos, idx, keepTri) {
  if (!idx) return;
  for (let i = 0; i < idx.length; i += 3) {
    const a = idx[i] * 3, b = idx[i + 1] * 3, c = idx[i + 2] * 3;
    const cx = (pos[a] + pos[b] + pos[c]) / 3;
    const cy = (pos[a + 1] + pos[b + 1] + pos[c + 1]) / 3;
    const cz = (pos[a + 2] + pos[b + 2] + pos[c + 2]) / 3;
    if (!keepTri(cx, cy, cz, i)) {
      idx[i + 1] = idx[i];
      idx[i + 2] = idx[i];
    }
  }
}

// 1) spruce_2: Tall, slender Nordic Scots Pine (54% clear bare curved trunk + asymmetric airy upper tiers)
sculptVariant("spruce_1", "spruce_2", (kind, slot, pos, _nrm, idx) => {
  const maxY = 17.5;
  // Remove low dead branches completely
  if (slot.includes("branch2")) {
    pruneTriangles(pos, idx, () => false);
    return;
  }
  if (kind === "leaf" || kind === "branch") {
    pruneTriangles(pos, idx, (cx, cy, cz) => {
      const hn = cy / maxY;
      // Clear bare trunk up to 52% height!
      if (hn < 0.42) return false;
      // Carve 2 horizontal sky-gap bands between upper branch tiers for airy Whispering Pines silhouette
      const ang = Math.atan2(cz, cx);
      const tierWave = Math.sin(hn * 24.0 + Math.sin(ang * 2.0 + 0.7) * 1.4);
      if (kind === "leaf" && hn > 0.48 && hn < 0.84 && tierWave < -0.82) return false;
      return true;
    });
  }
  for (let i = 0; i < pos.length; i += 3) {
    let x = pos[i], y = pos[i + 1], z = pos[i + 2];
    const hn = Math.max(0, Math.min(1.1, y / maxY));
    // Gentle organic S-curve in the tall bare pine trunk
    const bendX = Math.sin(hn * 3.1 + 0.4) * 0.65 * hn;
    const bendZ = Math.cos(hn * 2.4 + 1.1) * 0.42 * hn;
    if (kind === "trunk") {
      // Stretch trunk slightly taller and sleeker
      x = x * 0.72 + bendX;
      z = z * 0.72 + bendZ;
      y = y * 1.12;
    } else {
      // Spread upper pine crown into wider flat-topped asymmetric umbrella tiers
      const crownT = Math.max(0, (hn - 0.48) / 0.52);
      const spread = 0.96 + 0.58 * Math.sin(crownT * Math.PI * 0.92);
      const asym = 1.0 + 0.18 * Math.sin(Math.atan2(z, x) * 2.0 + 0.8);
      x = x * spread * asym + bendX;
      z = z * spread * asym + bendZ;
      y = y * 1.08 + (crownT > 0.75 ? -0.35 * (crownT - 0.75) * maxY : 0);
    }
    pos[i] = x; pos[i + 1] = y; pos[i + 2] = z;
  }
});

// 2) spruce_3: Second Nordic Scots Pine (even taller 58% bare trunk, different lean & asymmetry)
sculptVariant("spruce_0", "spruce_3", (kind, slot, pos, _nrm, idx) => {
  const maxY = 17.6;
  if (slot.includes("branch2")) {
    pruneTriangles(pos, idx, () => false);
    return;
  }
  if (kind === "leaf" || kind === "branch") {
    pruneTriangles(pos, idx, (cx, cy, cz) => {
      const hn = cy / maxY;
      if (hn < 0.45) return false;
      const ang = Math.atan2(cz, cx);
      const tierWave = Math.sin(hn * 21.0 + Math.cos(ang * 3.0 - 0.4) * 1.3);
      if (kind === "leaf" && hn > 0.50 && hn < 0.84 && tierWave < -0.80) return false;
      return true;
    });
  }
  for (let i = 0; i < pos.length; i += 3) {
    let x = pos[i], y = pos[i + 1], z = pos[i + 2];
    const hn = Math.max(0, Math.min(1.1, y / maxY));
    const bendX = -Math.sin(hn * 2.7 + 0.9) * 0.55 * hn;
    const bendZ = Math.sin(hn * 2.1 + 0.2) * 0.50 * hn;
    if (kind === "trunk") {
      x = x * 0.68 + bendX;
      z = z * 0.68 + bendZ;
      y = y * 1.15;
    } else {
      const crownT = Math.max(0, (hn - 0.54) / 0.46);
      const spread = 0.94 + 0.62 * Math.sin(crownT * Math.PI * 0.90);
      const asym = 1.0 + 0.22 * Math.cos(Math.atan2(z, x) * 2.0 - 0.5);
      x = x * spread * asym + bendX;
      z = z * spread * asym + bendZ;
      y = y * 1.10;
    }
    pos[i] = x; pos[i + 1] = y; pos[i + 2] = z;
  }
});

// 3) oak_1: Open-crown sculptural Parkland Oak (visible lower trunk & sunlit crown pockets)
sculptVariant("oak_0", "oak_1", (kind, _slot, pos, _nrm, idx) => {
  if (kind === "leaf") {
    pruneTriangles(pos, idx, (cx, cy, cz) => {
      if (cy < 4.6) return false;
      // Carve subtle sunlit pockets so canopy isn't a solid lollipop
      const p = Math.sin(cx * 0.65 + cy * 0.45) * Math.cos(cz * 0.62 - cy * 0.38);
      if (cy > 5.5 && cy < 14.5 && p < -0.68) return false;
      return true;
    });
  }
  for (let i = 0; i < pos.length; i += 3) {
    let x = pos[i], y = pos[i + 1], z = pos[i + 2];
    const hn = Math.max(0, Math.min(1.1, y / 16.6));
    const asym = 1.0 + 0.14 * Math.sin(Math.atan2(z, x) * 2.0 + 1.1) * hn;
    pos[i] = x * 1.04 * asym;
    pos[i + 1] = y * 1.02;
    pos[i + 2] = z * 0.98 * asym;
  }
});

// 4) maple_1: Airy Parkland Autumn Maple (clear lower trunk + irregular sculpted crown)
sculptVariant("maple_0", "maple_1", (kind, _slot, pos, _nrm, idx) => {
  if (kind === "leaf") {
    pruneTriangles(pos, idx, (cx, cy, cz) => {
      if (cy < 4.4) return false;
      const p = Math.sin(cx * 0.72 - cy * 0.48) * Math.cos(cz * 0.68 + cy * 0.41);
      if (cy > 5.5 && cy < 15.0 && p < -0.66) return false;
      return true;
    });
  }
  for (let i = 0; i < pos.length; i += 3) {
    let x = pos[i], y = pos[i + 1], z = pos[i + 2];
    const hn = Math.max(0, Math.min(1.1, y / 17.4));
    pos[i] = x * (0.96 + 0.12 * Math.cos(hn * 4.0));
    pos[i + 1] = y * 1.04;
    pos[i + 2] = z * (1.02 - 0.10 * Math.sin(hn * 3.5));
  }
});

// 5) birch_1: Tall graceful Silver Birch (tall pale bare trunk up to 6.8m + delicate airy crown)
sculptVariant("birch_0", "birch_1", (kind, _slot, pos, _nrm, idx) => {
  if (kind === "leaf") {
    pruneTriangles(pos, idx, (cx, cy, cz) => {
      if (cy < 6.8) return false;
      const p = Math.sin(cx * 0.85 + cy * 0.55) * Math.cos(cz * 0.82 - cy * 0.44);
      if (cy > 8.0 && cy < 20.5 && p < -0.60) return false;
      return true;
    });
  }
});

