// Makes the source files Unreal imports (unreal/SourceAssets) out of the web game's own CC0 assets:
//   - every tree, shrub and bush as one glb without pictures: the finest LOD, with the same crown
//     shape forest.ts gives it, one uniquely named material slot per part
//   - the pictures as png / jpg (Unreal reads no webp)
//   - a clump of grass blades
//   - manifest.json: which picture belongs to which slot
// Needs `npm i --no-save @gltf-transform/core @gltf-transform/extensions @gltf-transform/functions sharp`.
// Run:  node --experimental-strip-types scripts/hq/assets.mjs     (only when the web assets change)
import { registerHooks } from "node:module";
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { Document, NodeIO } from "@gltf-transform/core";
import { EXTTextureWebP, KHRMeshQuantization } from "@gltf-transform/extensions";
import { dequantize } from "@gltf-transform/functions";
import sharp from "sharp";
import * as THREE from "three";

registerHooks({ resolve: (id, c, n) => n(id.startsWith(".") && !/\.\w+$/.test(id) ? id + ".ts" : id, c) });
const { CROWN_SHAPES } = await import("../../src/modes/fantasy/course/realistic/forest.ts");

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const from = path.join(root, "public/assets/realistic");
const out = path.join(root, "unreal/SourceAssets");
for (const d of ["Meshes", "Textures"]) mkdirSync(path.join(out, d), { recursive: true });

const io = new NodeIO().registerExtensions([EXTTextureWebP, KHRMeshQuantization]);
const manifest = { meshes: {}, textures: {} };
const picture = async (name, image, kind) => {
  if (manifest.textures[name]) return name;
  const img = sharp(Buffer.from(image));
  const file = kind === "leaf" ? `${name}.png` : `${name}.jpg`;
  await (kind === "leaf" ? img.png({ compressionLevel: 9 }) : img.removeAlpha().jpeg({ quality: 92, chromaSubsampling: "4:4:4" })).toFile(path.join(out, "Textures", file));
  manifest.textures[name] = { file: `Textures/${file}`, kind };
  return name;
};

for (const [id, variants] of Object.entries({ oak: 1, maple: 1, birch: 1, spruce: 2, shrub: 3, bush: 2 })) {
  const doc = await io.read(path.join(from, "models", `${id}.glb`));
  await doc.transform(dequantize());
  const mats = doc.getRoot().listMaterials();
  for (let v = 0; v < variants; v++) {
    const node = doc.getRoot().listNodes().find((n) => n.getName() === `${id}_${v}_LOD0`);
    const world = new THREE.Matrix4().fromArray(node.getWorldMatrix());
    const turn = new THREE.Matrix3().getNormalMatrix(world);
    const next = new Document();
    const buffer = next.createBuffer();
    const name = `${id}_${v}`;
    const mesh = next.createMesh(name);
    const slots = [];
    for (const prim of node.getMesh().listPrimitives()) {
      const mat = prim.getMaterial();
      const slot = `${name}_${mat.getName()}${slots.length}`;
      const pos = prim.getAttribute("POSITION").getArray();
      const nrm = prim.getAttribute("NORMAL").getArray();
      const P = new Float32Array(pos.length);
      const N = new Float32Array(pos.length);
      const p = new THREE.Vector3();
      const n = new THREE.Vector3();
      for (let i = 0; i < pos.length; i += 3) {
        p.fromArray(pos, i).applyMatrix4(world);
        n.fromArray(nrm, i).applyMatrix3(turn).normalize();
        CROWN_SHAPES[id]?.(p, n);
        p.toArray(P, i);
        n.toArray(N, i);
      }
      const acc = (type, arr) => next.createAccessor().setType(type).setArray(arr).setBuffer(buffer);
      mesh.addPrimitive(
        next.createPrimitive()
          .setIndices(acc("SCALAR", new Uint32Array(prim.getIndices().getArray())))
          .setAttribute("POSITION", acc("VEC3", P))
          .setAttribute("NORMAL", acc("VEC3", N))
          .setAttribute("TEXCOORD_0", acc("VEC2", new Float32Array(prim.getAttribute("TEXCOORD_0").getArray())))
          .setMaterial(next.createMaterial(slot).setDoubleSided(mat.getDoubleSided())),
      );
      const leaf = mat.getName() === "leaf";
      const k = mats.indexOf(mat);
      const nt = mat.getNormalTexture();
      slots.push({
        slot,
        kind: leaf ? "leaf" : "wood",
        albedo: await picture(`T_${id}_${k}_A`, mat.getBaseColorTexture().getImage(), leaf ? "leaf" : "albedo"),
        normal: nt ? await picture(`T_${id}_${k}_N`, nt.getImage(), "normal") : null,
      });
    }
    next.createScene(name).addChild(next.createNode(name).setMesh(mesh));
    await new NodeIO().write(path.join(out, "Meshes", `${name}.glb`), next);
    manifest.meshes[name] = { file: `Meshes/${name}.glb`, slots };
  }
}

// ground: colour, and normal.xy + roughness packed as on the web
for (const id of ["fairway", "rough", "fescue", "forest", "sand"]) {
  for (const [suffix, kind] of [["albedo", "albedo"], ["nr", "packed"]]) {
    await picture(`T_${id}_${suffix}`, await sharp(path.join(from, "tex", `${id}_${suffix}.webp`)).toBuffer(), kind);
  }
}
// what the hole's surface maps are until a hole is sent
await picture("T_surface_none", await sharp({ create: { width: 4, height: 4, channels: 3, background: { r: 255, g: 255, b: 255 } } }).png().toBuffer(), "packed");

// a clump of blades one metre tall and one wide: v runs from foot to tip
{
  const doc = new Document();
  const buffer = doc.createBuffer();
  const P = [], N = [], U = [], I = [];
  let seed = 11;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  for (let b = 0; b < 26; b++) {
    const a = rnd() * Math.PI * 2;
    const r = Math.sqrt(rnd()) * 0.42;
    const face = rnd() * Math.PI * 2;
    const h = 0.55 + rnd() * 0.45;
    const bend = 0.12 + rnd() * 0.38;
    const w = 0.022 + rnd() * 0.016;
    const [fx, fz] = [Math.cos(face), Math.sin(face)];
    const base = P.length / 3;
    for (let s = 0; s <= 4; s++) {
      const t = s / 4;
      const c = [Math.cos(a) * r + fx * bend * t * t, h * (t - 0.12 * t * t), Math.sin(a) * r + fz * bend * t * t];
      const half = w * (1 - t * t);
      for (const side of s === 4 ? [0] : [-1, 1]) {
        P.push(c[0] - fz * half * side, c[1], c[2] + fx * half * side);
        // (normals lean well up: a clump is lit as the ground it stands on)
        const l = Math.hypot(fx * 0.35, 1, fz * 0.35);
        N.push((-fx * 0.35) / l, 1 / l, (-fz * 0.35) / l);
        U.push(side * 0.5 + 0.5, t);
      }
    }
    for (let s = 0; s < 3; s++) I.push(base + s * 2, base + s * 2 + 2, base + s * 2 + 1, base + s * 2 + 1, base + s * 2 + 2, base + s * 2 + 3);
    I.push(base + 6, base + 8, base + 7);
  }
  const acc = (type, arr) => doc.createAccessor().setType(type).setArray(arr).setBuffer(buffer);
  const prim = doc.createPrimitive()
    .setIndices(acc("SCALAR", new Uint32Array(I)))
    .setAttribute("POSITION", acc("VEC3", new Float32Array(P)))
    .setAttribute("NORMAL", acc("VEC3", new Float32Array(N)))
    .setAttribute("TEXCOORD_0", acc("VEC2", new Float32Array(U)))
    .setMaterial(doc.createMaterial("grass_blade").setDoubleSided(true));
  doc.createScene("grass").addChild(doc.createNode("grass").setMesh(doc.createMesh("grass").addPrimitive(prim)));
  await new NodeIO().write(path.join(out, "Meshes/grass.glb"), doc);
  manifest.meshes.grass = { file: "Meshes/grass.glb", slots: [{ slot: "grass_blade", kind: "grass", albedo: null, normal: null }] };
}
writeFileSync(path.join(out, "manifest.json"), JSON.stringify(manifest, null, 1) + "\n");
console.log(Object.keys(manifest.meshes).length, "meshes,", Object.keys(manifest.textures).length, "pictures");
