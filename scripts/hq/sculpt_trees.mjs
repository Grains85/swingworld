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

// Stride-safe accessor helper (handles interleaved glTF bufferViews cleanly!)
function getVec3Accessor(gltf, bin, accIdx) {
  const acc = gltf.accessors[accIdx];
  const bv = gltf.bufferViews[acc.bufferView];
  const baseOffset = (bv.byteOffset || 0) + (acc.byteOffset || 0);
  const stride = bv.byteStride || 12;
  const count = acc.count;
  return {
    acc,
    count,
    get(v) {
      const o = baseOffset + v * stride;
      return [bin.readFloatLE(o), bin.readFloatLE(o + 4), bin.readFloatLE(o + 8)];
    },
    set(v, x, y, z) {
      const o = baseOffset + v * stride;
      bin.writeFloatLE(x, o);
      bin.writeFloatLE(y, o + 4);
      bin.writeFloatLE(z, o + 8);
    },
    recomputeBounds() {
      const min = [Infinity, Infinity, Infinity];
      const max = [-Infinity, -Infinity, -Infinity];
      for (let v = 0; v < count; v++) {
        const [x, y, z] = this.get(v);
        if (x < min[0]) min[0] = x; if (x > max[0]) max[0] = x;
        if (y < min[1]) min[1] = y; if (y > max[1]) max[1] = y;
        if (z < min[2]) min[2] = z; if (z > max[2]) max[2] = z;
      }
      acc.min = min;
      acc.max = max;
    },
  };
}

function getIndices(gltf, bin, accIdx) {
  const acc = gltf.accessors[accIdx];
  const bv = gltf.bufferViews[acc.bufferView];
  const offset = (bv.byteOffset || 0) + (acc.byteOffset || 0);
  const idx = acc.componentType === 5125 ? new Uint32Array(bin.buffer, bin.byteOffset + offset, acc.count) : new Uint16Array(bin.buffer, bin.byteOffset + offset, acc.count);
  return { idx, acc };
}

// Compact index buffer to remove pruned triangles cleanly (ZERO degenerate triangles for Nanite!)
function pruneTriangles(posAcc, idxInfo, keepTri) {
  if (!idxInfo) return;
  const { idx, acc } = idxInfo;
  let write = 0;
  for (let i = 0; i < idx.length; i += 3) {
    const a = posAcc.get(idx[i]);
    const b = posAcc.get(idx[i + 1]);
    const c = posAcc.get(idx[i + 2]);
    const cx = (a[0] + b[0] + c[0]) / 3;
    const cy = (a[1] + b[1] + c[1]) / 3;
    const cz = (a[2] + b[2] + c[2]) / 3;
    if (keepTri(cx, cy, cz, i)) {
      idx[write] = idx[i];
      idx[write + 1] = idx[i + 1];
      idx[write + 2] = idx[i + 2];
      write += 3;
    }
  }
  if (write === 0 && idx.length >= 3) {
    // Keep 1 microscopic buried triangle at origin so glTF primitive stays valid with 0 visible area
    posAcc.set(idx[0], 0, -2.0, 0);
    posAcc.set(idx[1], 0.001, -2.0, 0);
    posAcc.set(idx[2], 0, -2.0, 0.001);
    write = 3;
  }
  acc.count = write;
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
    const posAcc = getVec3Accessor(gltf, bin, prim.attributes.POSITION);
    const idx = prim.indices !== undefined ? getIndices(gltf, bin, prim.indices) : null;
    const kind = oldSlot.includes("leaf") ? "leaf" : oldSlot.includes("trunk") ? "trunk" : "branch";
    transformPrim(kind, oldSlot, posAcc, idx);
    posAcc.recomputeBounds();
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

// 1) spruce_2: Tall, slender Nordic Scots Pine (44% bare slightly curved trunk + airy tiered upper crown, NO protruding trunk needle)
sculptVariant("spruce_1", "spruce_2", (kind, slot, posAcc, idx) => {
  const maxY = 17.4;
  if (slot.includes("branch2")) {
    pruneTriangles(posAcc, idx, () => false);
    return;
  }
  if (kind === "leaf" || kind === "branch") {
    pruneTriangles(posAcc, idx, (cx, cy, cz) => {
      const hn = cy / maxY;
      if (hn < 0.36) return false;
      const ang = Math.atan2(cz, cx);
      const tierWave = Math.sin(hn * 22.0 + Math.sin(ang * 2.0 + 0.7) * 1.2);
      if (kind === "leaf" && hn > 0.44 && hn < 0.80 && tierWave < -0.78) return false;
      return true;
    });
  }
  for (let v = 0; v < posAcc.count; v++) {
    let [x, y, z] = posAcc.get(v);
    const hn = Math.max(0, Math.min(1.05, y / maxY));
    const bendX = Math.sin(hn * 2.9 + 0.4) * 0.55 * hn;
    const bendZ = Math.cos(hn * 2.2 + 1.1) * 0.38 * hn;
    if (kind === "trunk") {
      x = x * 0.78 + bendX;
      z = z * 0.78 + bendZ;
      // Keep trunk strictly shorter than crown top so no bare needle ever pokes out!
      y = Math.min(y * 0.96, maxY * 0.84);
    } else {
      const crownT = Math.max(0, (hn - 0.40) / 0.60);
      const spread = 1.0 + 0.38 * Math.sin(crownT * Math.PI * 0.90);
      const asym = 1.0 + 0.14 * Math.sin(Math.atan2(z, x) * 2.0 + 0.8);
      x = x * spread * asym + bendX;
      z = z * spread * asym + bendZ;
      y = y * 1.04;
    }
    posAcc.set(v, x, y, z);
  }
});

// 2) spruce_3: Second Nordic Scots Pine (slightly different lean & umbrella crown, NO protruding needle)
sculptVariant("spruce_0", "spruce_3", (kind, slot, posAcc, idx) => {
  const maxY = 17.6;
  if (slot.includes("branch2")) {
    pruneTriangles(posAcc, idx, () => false);
    return;
  }
  if (kind === "leaf" || kind === "branch") {
    pruneTriangles(posAcc, idx, (cx, cy, cz) => {
      const hn = cy / maxY;
      if (hn < 0.40) return false;
      const ang = Math.atan2(cz, cx);
      const tierWave = Math.sin(hn * 20.0 + Math.cos(ang * 3.0 - 0.4) * 1.1);
      if (kind === "leaf" && hn > 0.46 && hn < 0.82 && tierWave < -0.76) return false;
      return true;
    });
  }
  for (let v = 0; v < posAcc.count; v++) {
    let [x, y, z] = posAcc.get(v);
    const hn = Math.max(0, Math.min(1.05, y / maxY));
    const bendX = -Math.sin(hn * 2.5 + 0.9) * 0.48 * hn;
    const bendZ = Math.sin(hn * 2.0 + 0.2) * 0.44 * hn;
    if (kind === "trunk") {
      x = x * 0.74 + bendX;
      z = z * 0.74 + bendZ;
      y = Math.min(y * 0.95, maxY * 0.82);
    } else {
      const crownT = Math.max(0, (hn - 0.44) / 0.56);
      const spread = 0.98 + 0.42 * Math.sin(crownT * Math.PI * 0.90);
      const asym = 1.0 + 0.16 * Math.cos(Math.atan2(z, x) * 2.0 - 0.5);
      x = x * spread * asym + bendX;
      z = z * spread * asym + bendZ;
      y = y * 1.05;
    }
    posAcc.set(v, x, y, z);
  }
});

// 3) oak_1: Open-crown sculptural Parkland Oak (visible lower trunk & sunlit crown pockets)
sculptVariant("oak_0", "oak_1", (kind, _slot, posAcc, idx) => {
  if (kind === "leaf" || kind === "branch") {
    pruneTriangles(posAcc, idx, (cx, cy, cz) => {
      if (cy < 4.4) return false;
      const p = Math.sin(cx * 0.65 + cy * 0.45) * Math.cos(cz * 0.62 - cy * 0.38);
      if (cy > 5.5 && cy < 14.5 && p < -0.68) return false;
      return true;
    });
  }
  for (let v = 0; v < posAcc.count; v++) {
    const [x, y, z] = posAcc.get(v);
    const hn = Math.max(0, Math.min(1.05, y / 16.6));
    const asym = 1.0 + 0.12 * Math.sin(Math.atan2(z, x) * 2.0 + 1.1) * hn;
    posAcc.set(v, x * 1.05 * asym, y * 1.02, z * 0.98 * asym);
  }
});

// 4) maple_1: Airy Parkland Autumn Maple (clear lower trunk + irregular sculpted crown)
sculptVariant("maple_0", "maple_1", (kind, _slot, posAcc, idx) => {
  if (kind === "leaf" || kind === "branch") {
    pruneTriangles(posAcc, idx, (cx, cy, cz) => {
      if (cy < 4.2) return false;
      const p = Math.sin(cx * 0.72 - cy * 0.48) * Math.cos(cz * 0.68 + cy * 0.41);
      if (cy > 5.5 && cy < 15.0 && p < -0.66) return false;
      return true;
    });
  }
  for (let v = 0; v < posAcc.count; v++) {
    const [x, y, z] = posAcc.get(v);
    const hn = Math.max(0, Math.min(1.05, y / 17.4));
    posAcc.set(v, x * (0.98 + 0.10 * Math.cos(hn * 4.0)), y * 1.03, z * (1.02 - 0.08 * Math.sin(hn * 3.5)));
  }
});

// 5) birch_1: Tall graceful Silver Birch (tall pale bare trunk + delicate airy crown, pruning matching lower branch skirt too)
sculptVariant("birch_0", "birch_1", (kind, slot, posAcc, idx) => {
  if (kind === "leaf" || kind === "branch") {
    pruneTriangles(posAcc, idx, (cx, cy, cz) => {
      if (cy < 5.6) return false;
      if (kind === "leaf") {
        const p = Math.sin(cx * 0.85 + cy * 0.55) * Math.cos(cz * 0.82 - cy * 0.44);
        if (cy > 8.0 && cy < 20.5 && p < -0.60) return false;
      }
      return true;
    });
  }
});

