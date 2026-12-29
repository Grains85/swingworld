// The park the minigolf course lies in: a mown lawn in the low sun, real trees round about, grass and
// summer flowers along the borders, strings of lamps. The same park for every hole; what grows moves
// out of the way of the hole being played.
import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { getSoftGlowTexture } from "../../shared/proceduralTextures";
import { HDRLoader } from "three/examples/jsm/loaders/HDRLoader.js";
import type { Hole } from "./physics";
import { inside, type P } from "./physics";
import { awayFrom, boundsOf, canvasTexture, rng } from "./build";
import { SUNSHINE_LOOKS } from "./sunshine";

export const GROUND_Y = -0.12;
const ASSETS = "/assets/realistic/";
/** Towards the sun: low, from the left and a little ahead. */
export const SUN = new THREE.Vector3(-0.72, 0.62, -0.22).normalize();
/** The Sunshine course: high at midday. */
const NOON = new THREE.Vector3(-0.28, 0.93, 0.24).normalize();

type Kind = { file: string; nodes: string[]; count: number; near: number; far: number; size: [number, number]; leaf: number };
const KINDS: Kind[] = [
  { file: "spruce", nodes: ["spruce_0_LOD1", "spruce_1_LOD1"], count: 56, near: 9, far: 44, size: [0.45, 0.74], leaf: 0x4e9644 },
  { file: "spruce", nodes: ["spruce_0_LOD2", "spruce_1_LOD2"], count: 260, near: 46, far: 88, size: [0.78, 1.28], leaf: 0x3e7e38 },
  { file: "birch", nodes: ["birch_0_LOD1"], count: 26, near: 5.5, far: 26, size: [0.32, 0.48], leaf: 0x90cc3e },
  { file: "oak", nodes: ["oak_0_LOD1"], count: 22, near: 7, far: 34, size: [0.35, 0.54], leaf: 0x5ca838 },
  { file: "shrub", nodes: ["shrub_0_LOD1", "shrub_1_LOD1", "shrub_2_LOD1"], count: 58, near: 2.6, far: 13, size: [0.42, 0.78], leaf: 0x6ec044 },
];

type Grove = { kind: Kind; meshes: THREE.InstancedMesh[]; at: number };

export type Park = {
  group: THREE.Group;
  sun: THREE.DirectionalLight;
  wind: { value: number };
  /** Plant everything clear of a hole and of the ground it asks to have open. */
  setHole(hole: Hole, open: readonly (readonly P[])[]): void;
  update(time: number, camera: THREE.Camera): void;
  dispose(): void;
};

/** Let what stands on the ground sway: the higher up, the more. */
function sway(mat: THREE.Material, wind: { value: number }, amount: number): void {
  mat.onBeforeCompile = (s) => {
    s.uniforms.uWind = wind;
    s.vertexShader = "uniform float uWind;\n" + s.vertexShader.replace(
      "#include <begin_vertex>",
      `#include <begin_vertex>
#ifdef USE_INSTANCING
  { float ph = instanceMatrix[3].x * 0.7 + instanceMatrix[3].z * 0.9;
    float up = position.y * position.y * ${amount.toFixed(4)};
    transformed.x += (sin(uWind * 1.3 + ph) + 0.4 * sin(uWind * 3.1 + ph * 2.3)) * up;
    transformed.z += sin(uWind * 1.1 + ph * 1.7) * up * 0.6; }
#endif`,
    );
  };
}

function tuftGeometry(): THREE.BufferGeometry {
  const r = rng(3);
  const pos: number[] = [];
  const nor: number[] = [];
  const col: number[] = [];
  for (let i = 0; i < 9; i++) {
    const a = r() * Math.PI * 2;
    const d = r() * 0.09;
    const [x, z] = [Math.cos(a) * d, Math.sin(a) * d];
    const h = 0.14 + r() * 0.16;
    const [lx, lz] = [Math.cos(a) * h * 0.35, Math.sin(a) * h * 0.35];
    const w = 0.011;
    const [px, pz] = [-Math.sin(a) * w, Math.cos(a) * w];
    pos.push(x - px, 0, z - pz, x + px, 0, z + pz, x + lx, h, z + lz);
    for (let k = 0; k < 3; k++) nor.push(0, 1, 0);
    col.push(0.45, 0.5, 0.4, 0.45, 0.5, 0.4, 1.1, 1.15, 0.9);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("normal", new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute("color", new THREE.Float32BufferAttribute(col, 3));
  return g;
}

/** A flower: `spike` for a lupin, otherwise a daisy with petals round a middle. White where the instance colours it. */
function flowerGeometry(spike: boolean): THREE.BufferGeometry {
  const pos: number[] = [];
  const nor: number[] = [];
  const col: number[] = [];
  const add = (g: THREE.BufferGeometry, r: number, gr: number, b: number) => {
    const f = g.index ? g.toNonIndexed() : g;
    pos.push(...f.getAttribute("position").array);
    nor.push(...f.getAttribute("normal").array);
    for (let i = 0; i < f.getAttribute("position").count; i++) col.push(r, gr, b);
    g.dispose();
  };
  const h = spike ? 0.3 : 0.24;
  const stem = new THREE.CylinderGeometry(0.006, 0.008, h, 4);
  stem.translate(0, h / 2, 0);
  add(stem, 0.12, 0.3, 0.06);
  if (spike) {
    for (let i = 0; i < 6; i++) {
      const r = 0.045 * (1 - i / 7.5);
      const bud = new THREE.IcosahedronGeometry(r, 0);
      bud.translate(0, h * 0.62 + i * 0.043, 0);
      add(bud, 1, 1, 1);
    }
  } else {
    for (let i = 0; i < 7; i++) {
      const petal = new THREE.CircleGeometry(0.034, 5);
      petal.scale(0.62, 1.25, 1);
      petal.translate(0, 0.046, 0);
      petal.rotateZ((i / 7) * Math.PI * 2);
      petal.rotateX(-1.15);
      petal.translate(0, h, 0);
      add(petal, 1, 1, 1);
    }
    const eye = new THREE.SphereGeometry(0.02, 6, 4);
    eye.translate(0, h + 0.008, 0.004);
    add(eye, 1.4, 0.75, 0.05);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("normal", new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute("color", new THREE.Float32BufferAttribute(col, 3));
  return g;
}

const TUFTS = 5200;
const FLOWERS = 420;

export function buildPark(scene: THREE.Scene, renderer: THREE.WebGLRenderer): Park {
  const group = new THREE.Group();
  scene.add(group);
  const wind = { value: 0 };
  let gone = false;
  let hole: Hole | null = null;
  let open: readonly (readonly P[])[] = [];
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const up = new THREE.Vector3(0, 1, 0);
  const v = new THREE.Vector3();
  const s = new THREE.Vector3();

  // the sky, and the light it gives
  const skyTex = new THREE.TextureLoader().load("/assets/skies/sky-countryside-golden.webp");
  skyTex.colorSpace = THREE.SRGBColorSpace;
  skyTex.wrapS = THREE.RepeatWrapping;
  // (Sunshine Park: a clear midday blue sky with a few soft clouds)
  const blueTex = canvasTexture(1024, 512, (c) => {
    const g = c.createLinearGradient(0, 0, 0, 512);
    g.addColorStop(0, "#0b55c8");
    g.addColorStop(0.4, "#1470dc");
    g.addColorStop(0.62, "#2a86e8");
    g.addColorStop(0.78, "#4a9cee");
    g.addColorStop(1, "#62acf0");
    c.fillStyle = g;
    c.fillRect(0, 0, 1024, 512);
    const r = rng(77);
    for (let i = 0; i < 9; i++) {
      const x = (i + 0.5) * (1024 / 9) + (r() - 0.5) * 40;
      const y = 262 + r() * 96;
      const s = 11 + r() * 9;
      c.fillStyle = "rgba(255,255,255,0.92)";
      for (let j = 0; j < 5; j++) {
        c.beginPath();
        c.ellipse(x + (j - 2) * s * 0.7, y + Math.sin(j * 1.9) * s * 0.25, s * (0.7 + (j % 2) * 0.3), s * 0.55, 0, 0, Math.PI * 2);
        c.fill();
      }
    }
  });
  blueTex.wrapS = THREE.RepeatWrapping;
  const dome = new THREE.Mesh(new THREE.SphereGeometry(180, 48, 32), new THREE.MeshBasicMaterial({ map: skyTex, side: THREE.BackSide, fog: false, depthWrite: false, color: new THREE.Color(1.25, 1.22, 1.2) }));
  dome.renderOrder = -10;
  dome.rotation.y = -1.15;
  group.add(dome);
  const fog = new THREE.Fog(0xd8ca9e, 42, 165);
  scene.fog = fog;
  let envK = 0.42;
  new HDRLoader().load(ASSETS + "sky/sky_afternoon_ibl_1k.hdr", (tex) => {
    if (gone) return tex.dispose();
    tex.mapping = THREE.EquirectangularReflectionMapping;
    const pm = new THREE.PMREMGenerator(renderer);
    scene.environment = pm.fromEquirectangular(tex).texture;
    scene.environmentIntensity = envK;
    pm.dispose();
    tex.dispose();
  });
  const hemi = new THREE.HemisphereLight(0xdbeeff, 0x6f7c3c, 0.72);
  group.add(hemi);
  const sun = new THREE.DirectionalLight(0xffdca6, 3.3);
  sun.castShadow = true;
  sun.shadow.mapSize.set(3072, 3072);
  sun.shadow.bias = -0.0004;
  sun.shadow.normalBias = 0.025;
  group.add(sun, sun.target);

  // the lawn
  const tl = new THREE.TextureLoader();
  const lawn = tl.load("/assets/arenas/garden-lawn-pro.webp");
  lawn.colorSpace = THREE.SRGBColorSpace;
  lawn.wrapS = lawn.wrapT = THREE.RepeatWrapping;
  lawn.repeat.set(26, 26);
  lawn.anisotropy = 12;
  const ground = new THREE.Mesh(new THREE.CircleGeometry(150, 72), new THREE.MeshStandardMaterial({ map: lawn, roughness: 0.95, color: 0xb9c08c, envMapIntensity: 0.6 }));
  ground.rotation.x = -Math.PI / 2;
  ground.position.y = GROUND_Y;
  ground.receiveShadow = true;
  group.add(ground);

  // grass and flowers along the borders
  const tuftMat = new THREE.MeshStandardMaterial({ vertexColors: true, color: 0x7da63c, roughness: 0.9, side: THREE.DoubleSide, envMapIntensity: 0.6 });
  sway(tuftMat, wind, 0.35);
  const tufts = new THREE.InstancedMesh(tuftGeometry(), tuftMat, TUFTS);
  const flowerMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.75, side: THREE.DoubleSide });
  sway(flowerMat, wind, 0.4);
  const lupins = new THREE.InstancedMesh(flowerGeometry(true), flowerMat, FLOWERS);
  const daisies = new THREE.InstancedMesh(flowerGeometry(false), flowerMat, FLOWERS);
  const LUPIN = [0x6a45c8, 0x8a5be0, 0xc65bb8, 0xe88cc4, 0x4a56d0].map((c) => new THREE.Color(c));
  const DAISY = [0xffffff, 0xffffff, 0xffd23c, 0xff6a4a, 0xff9ac0].map((c) => new THREE.Color(c));
  for (const mesh of [tufts, lupins, daisies]) {
    mesh.receiveShadow = true;
    mesh.frustumCulled = false;
    group.add(mesh);
  }
  lupins.castShadow = daisies.castShadow = true;

  // lamps on strings between timber posts, either side
  const bulbs = new THREE.InstancedMesh(new THREE.SphereGeometry(0.052, 10, 8), new THREE.MeshBasicMaterial({ color: new THREE.Color(1.9, 1.38, 0.68) }), 260);
  bulbs.frustumCulled = false;
  const cable = new THREE.LineSegments(new THREE.BufferGeometry(), new THREE.LineBasicMaterial({ color: 0x2b241c }));
  cable.frustumCulled = false;
  const posts = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.052, 0.064, 2.9, 10), new THREE.MeshStandardMaterial({ color: 0x5d3e24, roughness: 0.86 }), 24);
  posts.castShadow = true;
  posts.frustumCulled = false;
  const caps = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.025, 0.085, 0.12, 10), new THREE.MeshStandardMaterial({ color: 0x2c2925, roughness: 0.45, metalness: 0.55 }), 24);
  caps.castShadow = true;
  caps.frustumCulled = false;
  group.add(bulbs, cable, posts, caps);

  // gentle golden-hour sun motes drifting over the meadow
  const MOTE_N = 72;
  const moteBase = new Float32Array(MOTE_N * 3);
  const motePos = new Float32Array(MOTE_N * 3);
  const mr = rng(421);
  for (let i = 0; i < MOTE_N; i++) {
    moteBase[i * 3] = (mr() - 0.5) * 22;
    moteBase[i * 3 + 1] = 0.6 + mr() * 3.8;
    moteBase[i * 3 + 2] = -mr() * 20 + 2;
  }
  const moteGeo = new THREE.BufferGeometry();
  moteGeo.setAttribute("position", new THREE.BufferAttribute(motePos, 3));
  const moteMat = new THREE.PointsMaterial({
    map: getSoftGlowTexture(),
    color: 0xffe49e,
    size: 0.22,
    transparent: true,
    opacity: 0.42,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const motes = new THREE.Points(moteGeo, moteMat);
  motes.frustumCulled = false;
  group.add(motes);

  // the trees, once they have come in
  const groves: Grove[] = [];
  const allowed = (h: Hole, x: number, z: number, gap: number): boolean => {
    if (awayFrom(h, x, z) < gap) return false;
    // (open ground behind the tee, where the player looks from)
    if (z > -0.5 && Math.abs(x) < gap * 0.6 + 2.6) return false;
    return !open.some((r) => inside(r, x, z));
  };
  const plant = (g: Grove, h: Hole) => {
    const r = rng(101 + g.kind.count * 7);
    const b = boundsOf(h);
    const [cx, cz] = [(b.x0 + b.x1) / 2, (b.z0 + b.z1) / 2];
    const n = g.kind.nodes.length;
    const per = g.meshes.length / n;
    const used = new Array<number>(n).fill(0);
    let placed = 0;
    for (let tries = 0; tries < 6000 && placed < g.kind.count; tries++) {
      const a = r() * Math.PI * 2;
      const d = g.kind.near + (g.kind.far - g.kind.near) * r() ** 1.5;
      const x = cx + Math.cos(a) * (d + (b.x1 - b.x0) / 2);
      const z = cz + Math.sin(a) * (d + (b.z1 - b.z0) / 2);
      if (!allowed(h, x, z, Math.min(8, g.kind.near * 0.75))) continue;
      // (Sunshine: the trees step back behind the hole so a strip of blue sky shows over it)
      if (h.id in SUNSHINE_LOOKS && z < b.z0 + 1 && Math.abs(x - cx) < 26) continue;
      const k = placed % n;
      const size = g.kind.size[0] + (g.kind.size[1] - g.kind.size[0]) * r();
      m.compose(v.set(x, GROUND_Y - 0.04, z), q.setFromAxisAngle(up, r() * 6.28), s.set(size * (0.9 + r() * 0.2), size, size * (0.9 + r() * 0.2)));
      for (let i = 0; i < per; i++) g.meshes[k * per + i].setMatrixAt(used[k], m);
      used[k]++;
      placed++;
    }
    for (let k = 0; k < n; k++) {
      for (let i = 0; i < per; i++) {
        const mesh = g.meshes[k * per + i];
        mesh.count = used[k];
        mesh.instanceMatrix.needsUpdate = true;
      }
    }
  };
  for (const kind of KINDS) {
    new GLTFLoader().load(ASSETS + "models/" + kind.file + ".glb", (gltf) => {
      if (gone) return;
      const meshes: THREE.InstancedMesh[] = [];
      const first: THREE.Mesh[][] = kind.nodes.map((name) => {
        const list: THREE.Mesh[] = [];
        gltf.scene.getObjectByName(name)?.traverse((o) => {
          if ((o as THREE.Mesh).isMesh) list.push(o as THREE.Mesh);
        });
        return list;
      });
      const per = Math.min(...first.map((l) => l.length));
      for (const list of first) {
        for (const src of list.slice(0, per)) {
          const from = src.material as THREE.MeshStandardMaterial;
          const leaf = from.name === "leaf";
          // (the colour attribute holds baked shading for another renderer, not a colour)
          src.geometry.deleteAttribute("color");
          const mat = new THREE.MeshStandardMaterial({ map: from.map, normalMap: from.normalMap, roughness: leaf ? 0.75 : 0.95, envMapIntensity: 0.8, color: leaf ? new THREE.Color(kind.leaf).multiplyScalar(1.3) : 0xffffff });
          if (leaf) {
            mat.alphaTest = 0.34;
            mat.side = THREE.DoubleSide;
          }
          sway(mat, wind, kind.file === "shrub" ? 0.004 : 0.00035);
          const mesh = new THREE.InstancedMesh(src.geometry, mat, kind.count);
          mesh.castShadow = kind.near < 40;
          mesh.receiveShadow = !leaf;
          mesh.frustumCulled = false;
          group.add(mesh);
          meshes.push(mesh);
        }
      }
      const g: Grove = { kind, meshes, at: 0 };
      groves.push(g);
      if (hole) plant(g, hole);
    });
  }

  const setHole = (h: Hole, clear: readonly (readonly P[])[]) => {
    hole = h;
    open = clear;
    const b = boundsOf(h);
    const [cx, cz] = [(b.x0 + b.x1) / 2, (b.z0 + b.z1) / 2];
    const reach = Math.max(b.x1 - b.x0, b.z1 - b.z0) / 2 + 3;
    const bright = h.id in SUNSHINE_LOOKS;
    envK = bright ? 0.58 : 0.42;
    scene.environmentIntensity = envK;
    sun.color.setHex(bright ? 0xfff7ea : 0xffdca6);
    sun.intensity = bright ? 2.7 : 3.3;
    sun.shadow.intensity = bright ? 0.45 : 1;
    hemi.intensity = bright ? 1.1 : 0.72;
    dome.material.map = bright ? blueTex : skyTex;
  dome.material.needsUpdate = true;
  dome.material.color.setRGB(bright ? 1 : 1.25, bright ? 1 : 1.22, bright ? 1 : 1.2);
    fog.color.setHex(bright ? 0x8cc4f2 : 0xd8ca9e);
    ground.material.color.setHex(bright ? 0xc6dc9c : 0xb9c08c);
    sun.target.position.set(cx, 0, cz);
    sun.position.copy(bright ? NOON : SUN).multiplyScalar(40).add(sun.target.position);
    const cam = sun.shadow.camera;
    cam.left = cam.bottom = -reach;
    cam.right = cam.top = reach;
    cam.near = 5;
    cam.far = 75;
    cam.updateProjectionMatrix();
    groves.forEach((g) => {
      for (const mesh of g.meshes) mesh.castShadow = !bright && g.kind.near < 40;
      // (Sunshine: the dark realistic park trees at the frame edges clash with the toy style;
      // the biome draws its own rounded toy trees at the sides instead)
      if (bright) {
        for (const mesh of g.meshes) {
          mesh.count = 0;
          mesh.instanceMatrix.needsUpdate = true;
        }
        return;
      }
      plant(g, h);
    });

    const r = rng(17 + Math.round(h.cup[1] * 100));
    const scatter = (mesh: THREE.InstancedMesh, count: number, near: number, spread: number, size: () => number, colour: (() => THREE.Color) | null, clump: boolean) => {
      let n = 0;
      let [bx, bz] = [0, 0];
      for (let tries = 0; tries < count * 14 && n < count; tries++) {
        if (!clump || tries % 14 === 0) {
          bx = b.x0 - spread + r() * (b.x1 - b.x0 + spread * 2);
          bz = b.z0 - spread + r() * (b.z1 - b.z0 + spread * 2);
        }
        const x = clump ? bx + (r() - 0.5) * 1.1 : bx;
        const z = clump ? bz + (r() - 0.5) * 0.9 : bz;
        const d = awayFrom(h, x, z);
        // (thickest by the border, thinning out over the lawn)
        if (d < near || r() > Math.exp(-(d - near) / (spread * 0.4)) || open.some((o) => inside(o, x, z))) continue;
        const k = size();
        m.compose(v.set(x, GROUND_Y, z), q.setFromAxisAngle(up, r() * 6.28), s.set(k, k * (0.85 + r() * 0.4), k));
        mesh.setMatrixAt(n, m);
        if (colour) mesh.setColorAt(n, colour());
        n++;
      }
      mesh.count = n;
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    };
    const shade = new THREE.Color();
    scatter(tufts, bright ? 0 : TUFTS, 0.27, 5, () => 0.6 + r() * 0.8, () => shade.setHSL(0.2 + r() * 0.08, 0.5, 0.62 + r() * 0.3), false);
    scatter(lupins, bright ? 0 : FLOWERS, 0.42, 5, () => 0.95 + r() * 0.7, () => LUPIN[Math.floor(r() * LUPIN.length)], true);
    scatter(daisies, bright ? Math.round(FLOWERS * 0.3) : FLOWERS, 0.36, 5, () => 0.8 + r() * 0.6, () => DAISY[Math.floor(r() * DAISY.length)], true);

    // the lamp posts: a row down either side
    let nb = 0;
    let np = 0;
    const line: number[] = [];
    for (const side of [-1, 1]) {
      const x = side < 0 ? b.x0 - 1.7 : b.x1 + 1.7;
      const span = 4.6;
      const k = Math.max(2, Math.round((b.z1 - b.z0 + 2) / span));
      const step = (b.z1 - b.z0 + 2) / k;
      for (let i = 0; i <= k && np < 24; i++) {
        const z = b.z1 - i * step;
        posts.setMatrixAt(np, m.makeTranslation(x, GROUND_Y + 1.45, z));
        caps.setMatrixAt(np++, m.makeTranslation(x, GROUND_Y + 2.94, z));
        if (i === k) continue;
        const B = 13;
        let [oy, oz] = [2.7, z];
        for (let j = 1; j <= B; j++) {
          const u = j / B;
          const y = 2.7 - 0.62 * 4 * u * (1 - u);
          const zz = z - step * u;
          line.push(x, oy, oz, x, y, zz);
          [oy, oz] = [y, zz];
          if (j < B && nb < 260) bulbs.setMatrixAt(nb++, m.makeTranslation(x, y - 0.08, zz));
        }
      }
    }
    if (bright) nb = np = 0;
    line.length = bright ? 0 : line.length;
    motes.visible = !bright;
    bulbs.count = nb;
    posts.count = caps.count = np;
    bulbs.instanceMatrix.needsUpdate = posts.instanceMatrix.needsUpdate = caps.instanceMatrix.needsUpdate = true;
    cable.geometry.dispose();
    cable.geometry = new THREE.BufferGeometry().setAttribute("position", new THREE.Float32BufferAttribute(line, 3));
  };

  return {
    group,
    sun,
    wind,
    setHole,
    update(time, camera) {
      wind.value = time;
      dome.position.set(camera.position.x, camera.position.y + 26, camera.position.z);
      const mp = moteGeo.getAttribute("position") as THREE.BufferAttribute;
      for (let i = 0; i < MOTE_N; i++) {
        const bx = moteBase[i * 3];
        const by = moteBase[i * 3 + 1];
        const bz = moteBase[i * 3 + 2];
        mp.setXYZ(i, bx + Math.sin(time * 0.45 + i * 1.3) * 0.55, by + Math.sin(time * 0.7 + i * 0.9) * 0.25, bz + Math.cos(time * 0.35 + i * 1.1) * 0.45);
      }
      mp.needsUpdate = true;
    },
    dispose() {
      gone = true;
      scene.environment?.dispose();
      scene.environment = null;
    },
  };
}

