// Kristallfronten: the picture of the crater. Ground, lakes, plants, crystals, the landing site and the great
// crystal on its hill; the crabs and the expedition's people belong to conquestSim.ts.
import * as THREE from "three";
import { createHorizonCylinder, loadArenaTexture } from "../../arena/proArenaAssets";
import { castShadows, Kit, weld } from "../../shared/figureKit";
import { makeCommandRover } from "./figures";
import {
  BASE_ELEVATION, CRYSTAL_FRONT_BASES, fromBase, getCrystalFrontMapHeight, isOnRamp, isPlayableGround, lakeDepth, LAKES,
  RANGE_DISTANCE_MARKERS, RANGE_TEE_POS, HEART_ELEVATION, WATER_LEVEL, type BaseId, type Owner,
} from "./mapLayout";

export type CrystalFrontWorldHandle = {
  terrain: THREE.Mesh;
  update(dt: number, elapsed: number): void;
  setRangeOverlayVisible(visible: boolean): void;
  isRangeOverlayVisible(): boolean;
  setHeartOwner(owner: Owner): void;
  setBaseOwner(baseId: BaseId, owner: Owner): void;
  setPlayerRoverPose(x: number, z: number, aimYaw: number, recoil?: number): void;
  triggerRoverMuzzleFlash(): void;
};

const OWNER_COLOR: Record<Owner, number> = { ours: 0x00d8ff, wild: 0xd938ff, neutral: 0xcbd5e1 };

function buildTerrain(): THREE.Mesh {
  const geo = new THREE.PlaneGeometry(330, 330, 176, 176);
  geo.rotateX(-Math.PI / 2);
  const pos = geo.attributes.position as THREE.BufferAttribute;
  const colors = new Float32Array(pos.count * 3);
  const c = new THREE.Color();
  const tones = {
    meadow: new THREE.Color(0x28544e), fresh: new THREE.Color(0x3a7668), sand: new THREE.Color(0x6a7688), cliff: new THREE.Color(0x3d334f), cliffDark: new THREE.Color(0x1f1a2e),
    top: new THREE.Color(0x2f685e), bed: new THREE.Color(0x115872), glow: new THREE.Color(0x9848f2), pad: new THREE.Color(0x5a6a7e),
  };
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const z = pos.getZ(i);
    const y = getCrystalFrontMapHeight(x, z);
    pos.setY(i, y);
    const slope = Math.hypot(getCrystalFrontMapHeight(x + 1.5, z) - y, getCrystalFrontMapHeight(x, z + 1.5) - y) / 1.5;
    const n = Math.sin(x * 0.11) * Math.cos(z * 0.11) * 0.5 + 0.5;
    c.copy(tones.meadow).lerp(tones.fresh, n * 0.7);
    if (y > 4.2) c.lerp(tones.top, 0.7);
    if (slope > 0.34 && !isOnRamp(x, z)) c.lerp(tones.cliff.clone().lerp(tones.cliffDark, Math.sin(y * 4.2 + x * 0.1) * 0.5 + 0.5), Math.min(1, (slope - 0.32) * 1.9));
    if (isOnRamp(x, z)) c.lerp(tones.sand, 0.75);
    const lake = lakeDepth(x, z);
    if (lake > 0.02) c.lerp(lake > 0.4 ? tones.bed : tones.sand, Math.min(1, lake * 2.4));
    // round the nests and the great crystal the ground has taken colour from the crystals
    for (const id of ["west", "east", "north", "center"] as const) {
      const b = CRYSTAL_FRONT_BASES[id];
      const d = Math.hypot(x - b.x, z - b.z) + Math.sin(x * 0.5 + z * 0.3) * 1.5;
      if (d < 21) c.lerp(tones.glow, (1 - d / 21) * 0.75);
    }
    const s = CRYSTAL_FRONT_BASES.south;
    if (Math.hypot(x - s.x, z - s.z) < 13) c.lerp(tones.pad, 0.85);
    colors.set([c.r, c.g, c.b], i * 3);
  }
  geo.setAttribute("color", new THREE.BufferAttribute(colors, 3));
  geo.computeVertexNormals();
  const map = loadArenaTexture("/assets/arenas/pasture-grass-pro.webp", { repeatX: 34, repeatY: 34 });
  // (the grass picture is dark green: it is there for its blades, the colour comes from the ground's own)
  const mesh = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ map, vertexColors: true, color: map ? new THREE.Color(3.4, 2.7, 5.2) : 0xffffff, roughness: 0.92 }));
  mesh.receiveShadow = true;
  mesh.name = "crystal-front-terrain";
  return mesh;
}

/** A clump of crystals standing out of the ground. */
function crystalClump(k: Kit, to: THREE.Object3D, x: number, z: number, size: number, color: number, seed: number): void {
  const y = getCrystalFrontMapHeight(x, z);
  for (let i = 0; i < 5; i++) {
    const a = seed + i * 2.4;
    const h = size * (i === 0 ? 1.5 : 0.6 + ((seed * 7 + i * 3) % 5) * 0.12);
    const lean = i === 0 ? 0.05 : 0.35;
    const r = i === 0 ? 0 : size * 0.4;
    const m = k.mat(color, 0.12, 0.1, 0.4);
    const px = x + Math.cos(a) * r;
    const pz = z + Math.sin(a) * r;
    const shard = new THREE.CylinderGeometry(0.02, size * 0.24, h, 6);
    k.add(to, shard, m, [px + Math.cos(a) * lean * h * 0.4, y + h * 0.42, pz + Math.sin(a) * lean * h * 0.4], 1, [Math.sin(a) * lean, 0, -Math.cos(a) * lean]);
  }
}

/** The crater's plants: round-headed trees, giant ferns and glowing mushrooms, wherever nobody has to walk. */
function buildFlora(root: THREE.Group, coarse: boolean): void {
  const k = new Kit(coarse);
  const far = new THREE.Group();
  let seed = 5;
  const rand = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const taken: [number, number][] = [];
  for (let tries = 0; tries < 900 && taken.length < 96; tries++) {
    const a = rand() * Math.PI * 2;
    const r = 34 + Math.sqrt(rand()) * 96;
    const x = Math.cos(a) * r;
    const z = Math.sin(a) * r;
    if (!isPlayableGround(x, z) || lakeDepth(x, z) > 0.01 || isOnRamp(x, z)) continue;
    if (Math.abs(x) < 26 && z > -110 && z < 100 && r < 100) continue; // (the range's lane, and the way to the hill)
    if ((Object.keys(CRYSTAL_FRONT_BASES) as BaseId[]).some((id) => Math.hypot(x - CRYSTAL_FRONT_BASES[id].x, z - CRYSTAL_FRONT_BASES[id].z) < 31)) continue;
    if (taken.some(([tx, tz]) => Math.hypot(tx - x, tz - z) < 8)) continue;
    const y = getCrystalFrontMapHeight(x, z);
    const s = 0.8 + rand() * 0.7;
    const kind = taken.length % 5;
    if (kind < 2) {
      const lean = (rand() - 0.5) * 0.2;
      k.tube(far, 0.3 * s, 0.5 * s, 5 * s, k.mat(0x8a6a4a, 0.9), [x, y + 2.4 * s, z], [0, 0, lean], 8);
      const leaf = k.mat([0x3fa86a, 0x58c07a, 0x2f8f7a][taken.length % 3], 0.85);
      for (const [dx, dy, dz, q] of [[0, 5.6, 0, 2.3], [1.4, 4.7, 0.6, 1.6], [-1.3, 4.9, -0.5, 1.7], [0.2, 4.6, -1.5, 1.4]]) k.add(far, new THREE.IcosahedronGeometry(q * s, 1), leaf, [x - lean * 5 * s + dx * s, y + dy * s, z + dz * s]);
    } else if (kind < 4) {
      for (let f = 0; f < 7; f++) {
        const b = (f / 7) * Math.PI * 2 + rand();
        k.ball(far, 1.5 * s, k.mat(f % 2 ? 0x4fb45a : 0x7fd05a, 0.8), [x + Math.cos(b) * 1.1 * s, y + 0.9 * s, z + Math.sin(b) * 1.1 * s], [0.26, 0.1, 1.15], [-0.65, Math.PI / 2 - b, 0]);
      }
    } else {
      const c = [0xff8ac8, 0xffc04a, 0x7fd8ff][taken.length % 3];
      for (const [dx, dz, q] of [[0, 0, 1], [1.4, 0.5, 0.6], [-0.9, 1.1, 0.5]]) {
        k.tube(far, 0.24 * q * s, 0.34 * q * s, 2.6 * q * s, k.mat(0xfff0dc, 0.8), [x + dx * s, y + 1.2 * q * s, z + dz * s], [0, 0, 0], 10);
        k.add(far, new THREE.SphereGeometry(1.35 * q * s, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2), k.mat(c, 0.5, 0, 0.35), [x + dx * s, y + 2.3 * q * s, z + dz * s], [1, 0.75, 1]);
      }
    }
    taken.push([x, z]);
  }
  for (const l of LAKES) for (let i = 0; i < 5; i++) crystalClump(k, far, l.x + Math.cos(i * 1.4 + l.z) * (l.radius + 3), l.z + Math.sin(i * 1.4 + l.z) * (l.radius + 3), 2 + (i % 3) * 0.8, [0x5fe0ff, 0xff8ae0, 0xffc65a][i % 3], i + l.x);
  for (const id of ["west", "east", "north"] as const) {
    for (const [out, side] of [[-14, 13], [-13, -14], [4, 17], [2, -18]]) {
      const [x, z] = fromBase(id, out, side);
      crystalClump(k, far, x, z, 3, [0xff8ae0, 0x9a86ff, 0xffc65a][Math.abs(side) % 3], side);
    }
  }
  weld(far);
  castShadows(far);
  root.add(far);
}

/** Where the expedition came down: the rocket, a greenhouse, the big dish and a flag. */
function buildLandingSite(root: THREE.Group): { dish: THREE.Group; lamps: THREE.Mesh[] } {
  const k = new Kit();
  const g = new THREE.Group();
  const site = CRYSTAL_FRONT_BASES.south;
  g.name = "cf-landing-site";
  g.position.set(site.x, BASE_ELEVATION, site.z);
  const white = k.mat(0xf4f6f8, 0.4);
  const orange = k.mat(0xff8a2a, 0.5);
  // the rocket stands beside the pad on three fins
  const rx = -20.5;
  const rz = -1.5;
  k.tube(g, 2.1, 2.5, 7.5, white, [rx, 6, rz], [0, 0, 0], 28);
  k.add(g, new THREE.SphereGeometry(2.1, 24, 14, 0, Math.PI * 2, 0, Math.PI / 2), orange, [rx, 9.7, rz], [1, 1.7, 1]);
  k.tube(g, 2.35, 2.42, 0.9, orange, [rx, 4.4, rz], [0, 0, 0], 28);
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * Math.PI * 2 + 0.5;
    k.box(g, 0.35, 4.6, 2.4, orange, [rx + Math.cos(a) * 3, 2.3, rz + Math.sin(a) * 3], [0, -a + Math.PI / 2, 0]);
  }
  k.tube(g, 1.3, 1.8, 1.4, k.mat(0x3a4450, 0.5, 0.5), [rx, 1.7, rz], [0, 0, 0], 20);
  for (const y of [6.2, 8.2]) {
    k.add(g, new THREE.TorusGeometry(0.62, 0.14, 8, 20), orange, [rx + 0.9, y, rz + 2.05], 1, [0, 0.42, 0]);
    k.ball(g, 0.58, k.mat(0x7fdcff, 0.05, 0.1, 0.25), [rx + 0.85, y, rz + 1.92], [1, 1, 0.4], [0, 0.42, 0]);
  }
  // the greenhouse: rows of green under glass
  const gx = 17;
  const gz = -2;
  k.tube(g, 4.2, 4.4, 0.7, orange, [gx, 0.35, gz], [0, 0, 0], 32);
  for (let i = 0; i < 14; i++) k.ball(g, 0.6, k.mat(i % 3 ? 0x4fb45a : 0xff6a5a, 0.8), [gx + Math.cos(i * 2.4) * (0.6 + i * 0.2), 1.0 + (i % 2) * 0.35, gz + Math.sin(i * 2.4) * (0.6 + i * 0.2)]);
  k.tube(g, 0.12, 0.12, 6.5, white, [9, 3.2, 8], [0, 0, 0], 8);
  k.box(g, 2.6, 1.5, 0.08, orange, [10.4, 5.6, 8]);
  k.ball(g, 0.42, k.mat(0xffffff, 0.4), [10.4, 5.6, 8.02], [1, 1, 0.2]);
  weld(g);
  const glass = new THREE.MeshPhysicalMaterial({ color: 0xd6f6ff, transparent: true, opacity: 0.24, roughness: 0.03, clearcoat: 1, depthWrite: false });
  k.add(g, new THREE.SphereGeometry(4.1, 28, 14, 0, Math.PI * 2, 0, Math.PI / 2), glass, [gx, 0.6, gz], [1, 0.9, 1]).renderOrder = 2;
  const dish = new THREE.Group();
  dish.position.set(-10, 0, 12);
  k.tube(dish, 0.3, 0.5, 3, white, [0, 1.5, 0], [0, 0, 0], 12);
  k.add(dish, new THREE.SphereGeometry(2.4, 24, 10, 0, Math.PI * 2, 0, Math.PI * 0.32), new THREE.MeshStandardMaterial({ color: 0xf4f6f8, side: THREE.DoubleSide, roughness: 0.4 }), [0, 5.0, -1.6], 1, [Math.PI * 0.72, 0, 0]);
  k.tube(dish, 0.06, 0.06, 1.8, orange, [0, 3.7, 0.7], [0.9, 0, 0], 6);
  g.add(dish);
  const lamps: THREE.Mesh[] = [];
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    lamps.push(k.ball(g, 0.32, new THREE.MeshBasicMaterial({ color: 0xffd23f }), [Math.cos(a) * 11.5, 0.4, Math.sin(a) * 11.5]));
  }
  castShadows(g);
  root.add(g);
  return { dish, lamps };
}

/** The great crystal hovers in a ring of old standing stones. */
function buildGreatCrystal(root: THREE.Group): { crystal: THREE.Mesh; light: THREE.MeshStandardMaterial; ring: THREE.MeshBasicMaterial } {
  const k = new Kit();
  const g = new THREE.Group();
  g.name = "cf-great-crystal";
  g.position.y = HEART_ELEVATION;
  for (let i = 0; i < 9; i++) {
    const a = (i / 9) * Math.PI * 2 + 0.2;
    const h = 3.4 + (i % 3) * 0.9;
    k.add(g, new THREE.CapsuleGeometry(0.85, h, 4, 8), k.mat(i % 2 ? 0x9a94a8 : 0x857e96, 0.95), [Math.cos(a) * 11.5, h * 0.45, Math.sin(a) * 11.5], [1, 1, 0.7], [0, -a, (i % 2 ? 1 : -1) * 0.07]);
    k.add(g, new THREE.TorusGeometry(0.42, 0.09, 6, 16), k.mat(0x7fe9ff, 0.2, 0, 0.9), [Math.cos(a) * 10.85, h * 0.6, Math.sin(a) * 10.85], 1, [0, Math.PI / 2 - a, 0]);
  }
  k.tube(g, 3.4, 4.2, 0.7, k.mat(0x9a94a8, 0.95), [0, 0.3, 0], [0, 0, 0], 9);
  k.tube(g, 2.4, 3.0, 0.7, k.mat(0x857e96, 0.95), [0, 0.95, 0], [0, 0.3, 0], 9);
  weld(g);
  const light = new THREE.MeshStandardMaterial({ color: OWNER_COLOR.wild, emissive: OWNER_COLOR.wild, emissiveIntensity: 0.65, roughness: 0.08, metalness: 0.1, flatShading: true });
  const shape = new THREE.LatheGeometry([[0, -3.6], [1.5, -1.2], [1.75, 0.6], [0.9, 2.6], [0, 4.2]].map(([x, y]) => new THREE.Vector2(x, y)), 7);
  const crystal = new THREE.Mesh(shape, light);
  crystal.position.y = 5.8;
  g.add(crystal);
  for (let i = 0; i < 6; i++) {
    const m = new THREE.Mesh(new THREE.OctahedronGeometry(0.42, 0), light);
    m.position.set(Math.cos(i * 1.047) * 3.2, Math.sin(i * 2) * 1.2, Math.sin(i * 1.047) * 3.2);
    crystal.add(m);
  }
  const ring = new THREE.MeshBasicMaterial({ color: OWNER_COLOR.wild, transparent: true, opacity: 0.5, side: THREE.DoubleSide });
  const circle = new THREE.Mesh(new THREE.RingGeometry(6.2, 6.9, 48), ring);
  circle.rotation.x = -Math.PI / 2;
  circle.position.y = 0.14;
  g.add(circle);
  castShadows(g);
  root.add(g);
  return { crystal, light, ring };
}

function signTexture(label: string, accent: string): THREE.CanvasTexture | null {
  if (typeof document === "undefined") return null;
  const canvas = document.createElement("canvas");
  canvas.width = 256;
  canvas.height = 128;
  const ctx = canvas.getContext?.("2d");
  if (!ctx) return null;
  ctx.fillStyle = "#fff8ea";
  ctx.fillRect(0, 0, 256, 128);
  ctx.fillStyle = accent;
  ctx.fillRect(0, 100, 256, 28);
  ctx.fillStyle = "#2b3440";
  ctx.font = "900 76px system-ui, sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(label, 128, 54);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function buildRangeOverlay(): THREE.Group {
  const group = new THREE.Group();
  const accents = ["#3fd08a", "#39c6e8", "#ffb13d", "#ff6ad5"];
  RANGE_DISTANCE_MARKERS.forEach((dist, i) => {
    const z = RANGE_TEE_POS.z - dist;
    const tex = signTexture(dist + " m", accents[i]);
    for (const side of [-1, 1]) {
      const x = side * 24;
      const y = getCrystalFrontMapHeight(x, z);
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.28, 4.4, 10), new THREE.MeshStandardMaterial({ color: 0xf4f6f8, roughness: 0.5 }));
      post.position.set(x, y + 2.2, z);
      const board = new THREE.Mesh(new THREE.BoxGeometry(5.6, 2.8, 0.35), new THREE.MeshBasicMaterial(tex ? { map: tex } : { color: 0xfff8ea }));
      board.position.set(x, y + 4.8, z);
      board.rotation.y = side * -0.25;
      group.add(post, board);
    }
    const ring = new THREE.Mesh(new THREE.RingGeometry(4.2, 5.1, 36), new THREE.MeshBasicMaterial({ color: accents[i], transparent: true, opacity: 0.6, side: THREE.DoubleSide }));
    ring.rotation.x = -Math.PI / 2;
    ring.position.set(0, getCrystalFrontMapHeight(0, z) + 0.18, z);
    group.add(ring);
  });
  group.visible = false;
  return group;
}

export function buildCrystalFrontWorld(scene: THREE.Scene, software = false): CrystalFrontWorldHandle {
  const root = new THREE.Group();
  scene.add(root);
  root.add(createHorizonCylinder({ url: "/assets/arenas/crystal-front-horizon.webp", radius: 260, height: 150, bottomY: -12 }));
  const terrain = buildTerrain();
  root.add(terrain);

  const waterMat = new THREE.MeshPhysicalMaterial({ color: 0x4fd8e0, transparent: true, opacity: 0.78, roughness: 0.06, clearcoat: 1, emissive: 0x0f6a78, emissiveIntensity: 0.35 });
  const waters = LAKES.map((l) => {
    const m = new THREE.Mesh(new THREE.CircleGeometry(l.radius + 2.5, 40), waterMat);
    m.rotation.x = -Math.PI / 2;
    m.position.set(l.x, WATER_LEVEL, l.z);
    root.add(m);
    return m;
  });
  buildFlora(root, software);
  const { dish, lamps } = buildLandingSite(root);
  const { crystal, light, ring } = buildGreatCrystal(root);

  // the light round each base says whose it is
  const beacons = {} as Record<BaseId, THREE.MeshBasicMaterial>;
  for (const id of Object.keys(CRYSTAL_FRONT_BASES) as BaseId[]) {
    const b = CRYSTAL_FRONT_BASES[id];
    const mat = new THREE.MeshBasicMaterial({ color: OWNER_COLOR[b.initialOwner], transparent: true, opacity: 0.5, side: THREE.DoubleSide });
    const circle = new THREE.Mesh(new THREE.RingGeometry(id === "center" ? 13.4 : 9.6, id === "center" ? 14.1 : 10.3, 56), mat);
    circle.rotation.x = -Math.PI / 2;
    circle.position.set(b.x, getCrystalFrontMapHeight(b.x, b.z) + 0.16, b.z);
    root.add(circle);
    beacons[id] = mat;
  }

  // glow-moths circle over the nests
  const flyers: { group: THREE.Object3D; cx: number; cz: number; r: number; y: number; speed: number; phase: number }[] = [];
  for (const [id, n] of [["west", 3], ["east", 3], ["north", 4]] as const) {
    for (let i = 0; i < n; i++) {
      const k = new Kit();
      const g = new THREE.Group();
      k.ball(g, 0.5, k.mat(0xffe27a, 0.4, 0, 1.3), [0, 0, 0], [0.7, 0.7, 1.4]);
      for (const s of [-1, 1]) k.ball(g, 1, new THREE.MeshStandardMaterial({ color: 0xff9ae0, transparent: true, opacity: 0.75, emissive: 0xff6ad5, emissiveIntensity: 0.4 }), [s * 0.95, 0.15, 0], [1, 0.06, 0.65], [0, 0, s * 0.35]);
      root.add(g);
      const b = CRYSTAL_FRONT_BASES[id];
      flyers.push({ group: g, cx: b.x, cz: b.z, r: 11 + i * 4, y: BASE_ELEVATION + 11 + i * 1.8, speed: 0.4 + i * 0.09, phase: i * 2.1 + b.x });
    }
  }

  const { rover, turret, barrel, flash } = makeCommandRover();
  rover.position.set(RANGE_TEE_POS.x, BASE_ELEVATION, RANGE_TEE_POS.z);
  root.add(rover);
  const overlay = buildRangeOverlay();
  root.add(overlay);
  let flashFor = 0;

  return {
    terrain,
    update(dt, elapsed) {
      crystal.rotation.y += dt * 0.7;
      crystal.position.y = 5.8 + Math.sin(elapsed * 1.6) * 0.4;
      waters.forEach((w, i) => (w.position.y = WATER_LEVEL + Math.sin(elapsed * 1.1 + i) * 0.07));
      dish.rotation.y = Math.sin(elapsed * 0.25) * 1.2;
      lamps.forEach((l, i) => (l.visible = (Math.floor(elapsed * 3) + i) % 4 !== 0));
      for (const f of flyers) {
        const a = elapsed * f.speed + f.phase;
        f.group.position.set(f.cx + Math.cos(a) * f.r, f.y + Math.sin(elapsed * 2 + f.phase) * 0.8, f.cz + Math.sin(a) * f.r);
        f.group.rotation.set(0, -a, Math.sin(elapsed * 9 + f.phase) * 0.35);
      }
      if (flashFor > 0) {
        flashFor = Math.max(0, flashFor - dt);
        flash.scale.setScalar(0.55 + (1 - flashFor / 0.26) * 1.45);
        flash.visible = flashFor > 0;
      }
    },
    setRangeOverlayVisible(visible) {
      overlay.visible = visible;
    },
    isRangeOverlayVisible: () => overlay.visible,
    setHeartOwner(owner) {
      light.color.setHex(OWNER_COLOR[owner]);
      light.emissive.setHex(OWNER_COLOR[owner]);
      ring.color.setHex(OWNER_COLOR[owner]);
      beacons.center.color.setHex(OWNER_COLOR[owner]);
    },
    setBaseOwner(baseId, owner) {
      beacons[baseId].color.setHex(OWNER_COLOR[owner]);
    },
    setPlayerRoverPose(x, z, aimYaw, recoil = 0) {
      rover.position.set(x, getCrystalFrontMapHeight(x, z), z);
      turret.rotation.y = aimYaw;
      barrel.position.z = -2.9 + recoil * 0.85;
    },
    triggerRoverMuzzleFlash() {
      flashFor = 0.26;
      flash.visible = true;
    },
  };
}
