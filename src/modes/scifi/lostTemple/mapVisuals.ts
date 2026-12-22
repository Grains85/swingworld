import * as THREE from "three";
import { createHorizonCylinder, loadArenaTexture } from "../../arena/proArenaAssets";
import { getBrushedMetalTextures, getConcreteTextures } from "../../shared/proceduralTextures";
import {
  BASE_ELEVATION,
  CORNER_ISLANDS,
  getLostTempleMapHeight,
  LOST_TEMPLE_BASES,
  RANGE_DISTANCE_MARKERS,
  RANGE_TEE_POS,
  TEMPLE_ELEVATION,
  type BaseId,
} from "./mapLayout";

export type LostTempleWorldHandle = {
  root: THREE.Group;
  terrainMesh: THREE.Mesh;
  rangeOverlayGroup: THREE.Group;
  playerTank: THREE.Group;
  turretGroup: THREE.Group;
  barrelMesh: THREE.Mesh;
  templeCrystal: THREE.Mesh;
  templeRingMat: THREE.MeshBasicMaterial;
  baseBeacons: Record<BaseId, THREE.MeshBasicMaterial>;
  minerals: THREE.Mesh[];
  geysers: THREE.Mesh[];
  update(dt: number, elapsed: number): void;
  setRangeOverlayVisible(visible: boolean): void;
  setTempleOwner(owner: "terran" | "zerg" | "neutral"): void;
  setBaseOwner(baseId: BaseId, owner: "terran" | "zerg" | "neutral"): void;
  setPlayerTankPose(x: number, z: number, aimYaw: number, recoil?: number): void;
};

function makeSignTexture(label: string, accent: string): THREE.CanvasTexture | null {
  if (typeof document === "undefined") return null;
  const canvas = document.createElement("canvas");
  canvas.width = 256;
  canvas.height = 128;
  const ctx = canvas.getContext?.("2d");
  if (!ctx) return null;
  ctx.fillStyle = "#0b1322";
  ctx.fillRect(0, 0, 256, 128);
  ctx.strokeStyle = accent;
  ctx.lineWidth = 8;
  ctx.strokeRect(6, 6, 244, 116);
  ctx.fillStyle = "#f8fafc";
  ctx.font = "900 58px system-ui, -apple-system, sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(label, 128, 66);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function buildTerrainMesh(): THREE.Mesh {
  const size = 300;
  const segs = 148;
  const geo = new THREE.PlaneGeometry(size, size, segs, segs);
  geo.rotateX(-Math.PI / 2);

  const pos = geo.attributes.position as THREE.BufferAttribute;
  const colors = new Float32Array(pos.count * 3);
  const c = new THREE.Color();

  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const z = pos.getZ(i);
    const y = getLostTempleMapHeight(x, z);
    pos.setY(i, y);

    const dCenter = Math.hypot(x, z);
    const dWest = Math.hypot(x - LOST_TEMPLE_BASES.west.x, z - LOST_TEMPLE_BASES.west.z);
    const dEast = Math.hypot(x - LOST_TEMPLE_BASES.east.x, z - LOST_TEMPLE_BASES.east.z);
    const dNorth = Math.hypot(x - LOST_TEMPLE_BASES.north.x, z - LOST_TEMPLE_BASES.north.z);
    const dSouth = Math.hypot(x - LOST_TEMPLE_BASES.south.x, z - LOST_TEMPLE_BASES.south.z);

    // Base mossy jungle terrain
    const n = Math.sin(x * 0.09) * Math.cos(z * 0.09) * 0.5 + 0.5;
    c.setRGB(0.24 + n * 0.07, 0.36 + n * 0.09, 0.22 + n * 0.04);

    // Elevated cliffs / stone slopes
    if (y > 1.1 && y < 4.5 && dCenter > 26) {
      c.setRGB(0.36 + n * 0.05, 0.34 + n * 0.04, 0.30 + n * 0.04);
    }
    // High-ground main plateaus (weathered temple sandstone)
    if (y >= 4.35) {
      c.setRGB(0.46 + n * 0.06, 0.45 + n * 0.05, 0.39 + n * 0.04);
    }
    // Central Lost Temple carved stone plateau
    if (dCenter < 26 && y > 1.5) {
      c.setRGB(0.50 + n * 0.05, 0.48 + n * 0.05, 0.40 + n * 0.04);
    }
    // Terran metallic concrete pad at 6 o'clock
    if (dSouth < 22 && y > 4.2) {
      c.setRGB(0.36, 0.41, 0.47);
    }
    // Organic purple Zerg creep around West, East, North bases
    const minZergDist = Math.min(dWest, dEast, dNorth);
    if (minZergDist < 28) {
      const creep = Math.max(0, 1 - minZergDist / 28);
      c.lerp(new THREE.Color(0x4b1d52), creep * 0.78);
    }

    colors[i * 3] = c.r;
    colors[i * 3 + 1] = c.g;
    colors[i * 3 + 2] = c.b;
  }

  geo.setAttribute("color", new THREE.BufferAttribute(colors, 3));
  geo.computeVertexNormals();

  const proGround = loadArenaTexture("/assets/arenas/lost-temple-ground-pro.webp", {
    repeatX: 20,
    repeatY: 20,
  });
  const mat = new THREE.MeshStandardMaterial({
    map: proGround,
    vertexColors: true,
    roughness: 0.88,
    metalness: 0.05,
  });

  const mesh = new THREE.Mesh(geo, mat);
  mesh.receiveShadow = true;
  mesh.name = "lost-temple-terrain";
  return mesh;
}

function addMineralPatch(
  parent: THREE.Group,
  cx: number,
  cz: number,
  facingAngle: number,
  mineralsOut: THREE.Mesh[],
): void {
  const mat = new THREE.MeshStandardMaterial({
    color: 0x38bdf8,
    emissive: 0x0284c7,
    emissiveIntensity: 0.55,
    roughness: 0.22,
    metalness: 0.35,
  });
  const geo = new THREE.OctahedronGeometry(1.15, 0);
  for (let i = -2; i <= 2; i++) {
    const a = facingAngle + i * 0.26;
    const r = 11.5;
    const mx = cx + Math.cos(a) * r;
    const mz = cz + Math.sin(a) * r;
    const my = getLostTempleMapHeight(mx, mz);
    const crystal = new THREE.Mesh(geo, mat);
    crystal.position.set(mx, my + 0.95, mz);
    crystal.scale.set(0.95, 1.45 + (Math.abs(i) % 2) * 0.35, 0.85);
    crystal.rotation.set((i % 2) * 0.2, a, (i % 3 - 1) * 0.18);
    crystal.castShadow = true;
    parent.add(crystal);
    mineralsOut.push(crystal);
  }
}

function addVespeneGeyser(parent: THREE.Group, x: number, z: number, geysersOut: THREE.Mesh[]): void {
  const y = getLostTempleMapHeight(x, z);
  const g = new THREE.Group();
  g.position.set(x, y, z);

  const mound = new THREE.Mesh(
    new THREE.CylinderGeometry(1.5, 2.5, 1.1, 8),
    new THREE.MeshStandardMaterial({ color: 0x3f433c, roughness: 0.92 }),
  );
  mound.position.y = 0.5;
  g.add(mound);

  const vent = new THREE.Mesh(
    new THREE.CylinderGeometry(1.05, 1.15, 0.4, 8),
    new THREE.MeshStandardMaterial({
      color: 0x22c55e,
      emissive: 0x16a34a,
      emissiveIntensity: 0.9,
      roughness: 0.3,
    }),
  );
  vent.position.y = 0.98;
  g.add(vent);

  const plume = new THREE.Mesh(
    new THREE.ConeGeometry(0.95, 2.8, 7),
    new THREE.MeshBasicMaterial({ color: 0x4ade80, transparent: true, opacity: 0.42 }),
  );
  plume.position.y = 2.3;
  g.add(plume);
  geysersOut.push(plume);

  parent.add(g);
}

function buildTerranMainBase(parent: THREE.Group, metalMat: THREE.MeshStandardMaterial, concreteMat: THREE.MeshStandardMaterial): void {
  const b = LOST_TEMPLE_BASES.south;
  const g = new THREE.Group();
  g.position.set(b.x, b.elevation, b.z + 10);

  // Command Center
  const ccBase = new THREE.Mesh(new THREE.BoxGeometry(9.5, 2.8, 8.2), metalMat);
  ccBase.position.set(-10, 1.4, 2);
  ccBase.castShadow = true;
  ccBase.receiveShadow = true;
  g.add(ccBase);

  const ccDeck = new THREE.Mesh(
    new THREE.CylinderGeometry(3.1, 3.6, 1.6, 8),
    new THREE.MeshStandardMaterial({ color: 0x1d4ed8, metalness: 0.55, roughness: 0.35 }),
  );
  ccDeck.position.set(-10, 3.5, 2);
  ccDeck.castShadow = true;
  g.add(ccDeck);

  const radar = new THREE.Mesh(
    new THREE.BoxGeometry(0.35, 2.2, 2.2),
    new THREE.MeshStandardMaterial({ color: 0x38bdf8, emissive: 0x0284c7, emissiveIntensity: 0.7 }),
  );
  radar.position.set(-10, 5.2, 2);
  g.add(radar);

  // Barracks (right flank)
  const rax = new THREE.Mesh(new THREE.BoxGeometry(7.2, 2.5, 6.2), concreteMat);
  rax.position.set(11, 1.25, 0);
  rax.castShadow = true;
  g.add(rax);

  const raxStripe = new THREE.Mesh(
    new THREE.BoxGeometry(7.35, 0.55, 6.35),
    new THREE.MeshStandardMaterial({ color: 0x2563eb, emissive: 0x1d4ed8, emissiveIntensity: 0.45 }),
  );
  raxStripe.position.set(11, 2.35, 0);
  g.add(raxStripe);

  // 2 Supply Depots
  for (const dx of [-16, 16]) {
    const depot = new THREE.Mesh(new THREE.BoxGeometry(4.2, 1.5, 3.6), metalMat);
    depot.position.set(dx, 0.75, -8);
    depot.castShadow = true;
    g.add(depot);
  }

  parent.add(g);
}

function buildCentralTemple(parent: THREE.Group, stoneMat: THREE.MeshStandardMaterial): {
  crystal: THREE.Mesh;
  ringMat: THREE.MeshBasicMaterial;
} {
  const g = new THREE.Group();
  g.position.set(0, TEMPLE_ELEVATION, 0);

  // Stepped temple dais
  const dais1 = new THREE.Mesh(new THREE.CylinderGeometry(13.5, 15.2, 0.7, 8), stoneMat);
  dais1.position.y = 0.35;
  dais1.receiveShadow = true;
  g.add(dais1);

  const dais2 = new THREE.Mesh(new THREE.CylinderGeometry(8.5, 9.6, 0.7, 8), stoneMat);
  dais2.position.y = 1.0;
  dais2.receiveShadow = true;
  g.add(dais2);

  // 8 Ancient temple pillars around the dais
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2 + Math.PI / 8;
    const px = Math.cos(a) * 12.0;
    const pz = Math.sin(a) * 12.0;
    const h = i % 2 === 0 ? 7.5 : 5.4;
    const pillar = new THREE.Mesh(new THREE.BoxGeometry(1.5, h, 1.5), stoneMat);
    pillar.position.set(px, h * 0.5 + 0.5, pz);
    pillar.castShadow = true;
    g.add(pillar);
  }

  // Central glowing Temple Relic Crystal
  const crystal = new THREE.Mesh(
    new THREE.OctahedronGeometry(2.1, 0),
    new THREE.MeshStandardMaterial({
      color: 0xf59e0b,
      emissive: 0xd97706,
      emissiveIntensity: 0.9,
      roughness: 0.18,
      metalness: 0.3,
    }),
  );
  crystal.position.y = 4.5;
  crystal.scale.set(0.85, 1.5, 0.85);
  g.add(crystal);

  // Capture perimeter ring
  const ringMat = new THREE.MeshBasicMaterial({
    color: 0xf59e0b,
    transparent: true,
    opacity: 0.65,
    side: THREE.DoubleSide,
  });
  const ring = new THREE.Mesh(new THREE.RingGeometry(15.2, 16.4, 40), ringMat);
  ring.rotation.x = -Math.PI / 2;
  ring.position.y = 0.22;
  g.add(ring);

  parent.add(g);
  return { crystal, ringMat };
}

function buildPlayerSiegeTank(): {
  tank: THREE.Group;
  turretGroup: THREE.Group;
  barrelMesh: THREE.Mesh;
} {
  const tank = new THREE.Group();
  const hullMat = new THREE.MeshStandardMaterial({ color: 0x334155, metalness: 0.68, roughness: 0.32 });
  const blueMat = new THREE.MeshStandardMaterial({
    color: 0x2563eb,
    emissive: 0x1d4ed8,
    emissiveIntensity: 0.35,
    metalness: 0.55,
    roughness: 0.35,
  });
  const darkMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, metalness: 0.72, roughness: 0.42 });

  // Main armored chassis
  const hull = new THREE.Mesh(new THREE.BoxGeometry(3.4, 1.15, 4.4), hullMat);
  hull.position.y = 0.95;
  hull.castShadow = true;
  tank.add(hull);

  // Twin armored treads + siege stabilizers
  for (const sx of [-1.95, 1.95]) {
    const tread = new THREE.Mesh(new THREE.BoxGeometry(0.85, 0.95, 4.8), darkMat);
    tread.position.set(sx, 0.5, 0);
    tread.castShadow = true;
    tank.add(tread);

    const outrigger = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.45, 1.3), blueMat);
    outrigger.position.set(sx * 1.25, 0.28, -1.2);
    tank.add(outrigger);
  }

  // Rotating Siege Turret
  const turretGroup = new THREE.Group();
  turretGroup.position.set(0, 1.7, 0);

  const turretBody = new THREE.Mesh(new THREE.BoxGeometry(2.35, 1.05, 2.75), blueMat);
  turretBody.castShadow = true;
  turretGroup.add(turretBody);

  // Shock Cannon barrel (points along -Z in local space)
  const barrelMesh = new THREE.Mesh(
    new THREE.CylinderGeometry(0.24, 0.32, 4.2, 10),
    darkMat,
  );
  barrelMesh.rotation.x = Math.PI / 2 - 0.16;
  barrelMesh.position.set(0, 0.42, -2.55);
  barrelMesh.castShadow = true;
  turretGroup.add(barrelMesh);

  // Glowing blue reactor core on turret top
  const core = new THREE.Mesh(
    new THREE.BoxGeometry(0.9, 0.28, 0.9),
    new THREE.MeshBasicMaterial({ color: 0x38bdf8 }),
  );
  core.position.set(0, 0.62, 0.25);
  turretGroup.add(core);

  tank.add(turretGroup);
  return { tank, turretGroup, barrelMesh };
}

function buildRangeOverlay(): THREE.Group {
  const group = new THREE.Group();
  const teeZ = RANGE_TEE_POS.z;

  // Mowed/marked firing lane lines running north from South base cliff
  const laneMat = new THREE.MeshBasicMaterial({
    color: 0x38bdf8,
    transparent: true,
    opacity: 0.22,
    side: THREE.DoubleSide,
  });
  for (const laneX of [-24, 24]) {
    const lane = new THREE.Mesh(new THREE.PlaneGeometry(0.55, 210), laneMat);
    lane.rotation.x = -Math.PI / 2;
    lane.position.set(laneX, 0.35, teeZ - 110);
    group.add(lane);
  }

  // Distance boards & glowing target rings at 50m, 100m, 150m, 200m
  const accents = ["#22c55e", "#38bdf8", "#f59e0b", "#ef4444"];
  RANGE_DISTANCE_MARKERS.forEach((dist, idx) => {
    const z = teeZ - dist;
    const accent = accents[idx % accents.length];
    const tex = makeSignTexture(dist + " m", accent);

    // Side distance signboards flanking the valley
    for (const side of [-1, 1]) {
      const sx = side * 26;
      const sy = getLostTempleMapHeight(sx, z);
      const post = new THREE.Mesh(
        new THREE.CylinderGeometry(0.22, 0.28, 4.4, 8),
        new THREE.MeshStandardMaterial({ color: 0x334155, metalness: 0.6, roughness: 0.4 }),
      );
      post.position.set(sx, sy + 2.2, z);
      group.add(post);

      const board = new THREE.Mesh(
        new THREE.BoxGeometry(5.6, 2.8, 0.35),
        new THREE.MeshBasicMaterial(tex ? { map: tex, color: 0xffffff } : { color: 0x38bdf8 }),
      );
      board.position.set(sx, sy + 4.8, z);
      board.rotation.y = side * -0.25;
      group.add(board);
    }

    // Glowing ground distance ring on center line
    const cy = getLostTempleMapHeight(0, z);
    const ring = new THREE.Mesh(
      new THREE.RingGeometry(4.2, 5.1, 32),
      new THREE.MeshBasicMaterial({
        color: accent,
        transparent: true,
        opacity: 0.55,
        side: THREE.DoubleSide,
      }),
    );
    ring.rotation.x = -Math.PI / 2;
    ring.position.set(0, cy + 0.18, z);
    group.add(ring);
  });

  group.visible = false;
  return group;
}

function addJungleTrees(parent: THREE.Group): void {
  const trunkMat = new THREE.MeshStandardMaterial({ color: 0x4b3621, roughness: 0.92 });
  const leafMat = new THREE.MeshStandardMaterial({ color: 0x1e5631, roughness: 0.85 });
  const trunkGeo = new THREE.CylinderGeometry(0.32, 0.5, 4.4, 6);
  const crownGeo = new THREE.ConeGeometry(2.6, 3.8, 7);

  // Scenic jungle clusters around corridors and cliff rims (clear of main sightlines)
  const spots: [number, number][] = [
    [-38, 68], [38, 68], [-42, 42], [42, 42],
    [-68, 38], [68, 38], [-68, -38], [68, -38],
    [-42, -42], [42, -42], [-38, -68], [38, -68],
    [-76, 76], [76, 76], [-76, -76], [76, -76],
    [-34, 18], [34, 18], [-34, -18], [34, -18],
  ];

  for (const [tx, tz] of spots) {
    const ty = getLostTempleMapHeight(tx, tz);
    const tree = new THREE.Group();
    tree.position.set(tx, ty, tz);

    const trunk = new THREE.Mesh(trunkGeo, trunkMat);
    trunk.position.y = 2.1;
    trunk.castShadow = true;
    tree.add(trunk);

    const crown = new THREE.Mesh(crownGeo, leafMat);
    crown.position.y = 5.0;
    crown.castShadow = true;
    tree.add(crown);

    parent.add(tree);
  }
}

export function buildLostTempleWorld(scene: THREE.Scene): LostTempleWorldHandle {
  const root = new THREE.Group();
  scene.add(root);

  // Horizon sky cylinder
  const horizon = createHorizonCylinder({
    url: "/assets/arenas/lost-temple-horizon.webp",
    radius: 260,
    height: 150,
    bottomY: -12,
  });
  root.add(horizon);

  // Terrain
  const terrainMesh = buildTerrainMesh();
  root.add(terrainMesh);

  // Procedural PBR materials for structures
  const metalTex = getBrushedMetalTextures();
  const concreteTex = getConcreteTextures();
  const metalMat = new THREE.MeshStandardMaterial({
    color: 0x64748b,
    ...(metalTex ? { map: metalTex.map, roughnessMap: metalTex.roughnessMap } : {}),
    metalness: 0.65,
    roughness: 0.35,
  });
  const concreteMat = new THREE.MeshStandardMaterial({
    color: 0x78716c,
    ...(concreteTex ? { map: concreteTex.map, roughnessMap: concreteTex.roughnessMap } : {}),
    roughness: 0.85,
  });
  const stoneMat = new THREE.MeshStandardMaterial({
    color: 0x7c7868,
    ...(concreteTex ? { map: concreteTex.map } : {}),
    roughness: 0.9,
  });

  // 6 o'clock Terran Main Base
  buildTerranMainBase(root, metalMat, concreteMat);

  // Central Lost Temple Ruins & Capture Relic
  const { crystal: templeCrystal, ringMat: templeRingMat } = buildCentralTemple(root, stoneMat);

  // Mineral patches & Vespene geysers at all 4 bases, 4 naturals, and 4 corner islands
  const minerals: THREE.Mesh[] = [];
  const geysers: THREE.Mesh[] = [];

  // Main bases
  addMineralPatch(root, 0, 114, Math.PI * 0.5, minerals);
  addVespeneGeyser(root, -16, 110, geysers);
  addMineralPatch(root, 0, -114, -Math.PI * 0.5, minerals);
  addVespeneGeyser(root, 16, -110, geysers);
  addMineralPatch(root, -114, 0, Math.PI, minerals);
  addVespeneGeyser(root, -110, -16, geysers);
  addMineralPatch(root, 114, 0, 0, minerals);
  addVespeneGeyser(root, 110, 16, geysers);

  // Natural expansions
  addMineralPatch(root, -16, 52, Math.PI, minerals);
  addVespeneGeyser(root, 16, 52, geysers);
  addMineralPatch(root, 16, -52, 0, minerals);
  addVespeneGeyser(root, -16, -52, geysers);

  // Corner mineral-only islands (classic Brood War Lost Temple signature!)
  for (const isl of CORNER_ISLANDS) {
    const a = Math.atan2(-isl.z, -isl.x);
    addMineralPatch(root, isl.x, isl.z, a, minerals);
  }

  // Jungle trees
  addJungleTrees(root);

  // Dynamic glowing base ownership beacons
  const baseBeacons = {} as Record<BaseId, THREE.MeshBasicMaterial>;
  (Object.keys(LOST_TEMPLE_BASES) as BaseId[]).forEach((id) => {
    const b = LOST_TEMPLE_BASES[id];
    const color = b.initialOwner === "terran" ? 0x38bdf8 : b.initialOwner === "zerg" ? 0xc026d3 : 0xf59e0b;
    const mat = new THREE.MeshBasicMaterial({
      color,
      transparent: true,
      opacity: 0.45,
      side: THREE.DoubleSide,
    });
    const ring = new THREE.Mesh(new THREE.RingGeometry(6.5, 7.6, 32), mat);
    ring.rotation.x = -Math.PI / 2;
    ring.position.set(b.x, getLostTempleMapHeight(b.x, b.z) + 0.16, b.z);
    root.add(ring);
    baseBeacons[id] = mat;
  });

  // Player Command Siege Tank
  const { tank: playerTank, turretGroup, barrelMesh } = buildPlayerSiegeTank();
  playerTank.position.set(RANGE_TEE_POS.x, BASE_ELEVATION, RANGE_TEE_POS.z);
  root.add(playerTank);

  // Range mode overlay (distance markers + lanes)
  const rangeOverlayGroup = buildRangeOverlay();
  root.add(rangeOverlayGroup);

  return {
    root,
    terrainMesh,
    rangeOverlayGroup,
    playerTank,
    turretGroup,
    barrelMesh,
    templeCrystal,
    templeRingMat,
    baseBeacons,
    minerals,
    geysers,
    update(dt: number, elapsed: number) {
      templeCrystal.rotation.y += dt * 1.1;
      templeCrystal.position.y = 4.5 + Math.sin(elapsed * 2.2) * 0.35;
      for (let i = 0; i < geysers.length; i++) {
        const plume = geysers[i];
        const s = 0.85 + Math.sin(elapsed * 3.1 + i * 1.3) * 0.2;
        plume.scale.set(s, 0.9 + Math.cos(elapsed * 2.7 + i) * 0.25, s);
      }
    },
    setRangeOverlayVisible(visible: boolean) {
      rangeOverlayGroup.visible = visible;
    },
    setTempleOwner(owner: "terran" | "zerg" | "neutral") {
      const hex = owner === "terran" ? 0x38bdf8 : owner === "zerg" ? 0xc026d3 : 0xf59e0b;
      templeRingMat.color.setHex(hex);
      const cMat = templeCrystal.material as THREE.MeshStandardMaterial;
      cMat.color.setHex(hex);
      cMat.emissive.setHex(hex);
      baseBeacons.center.color.setHex(hex);
    },
    setBaseOwner(baseId: BaseId, owner: "terran" | "zerg" | "neutral") {
      const hex = owner === "terran" ? 0x38bdf8 : owner === "zerg" ? 0xc026d3 : 0xf59e0b;
      baseBeacons[baseId].color.setHex(hex);
    },
    setPlayerTankPose(x: number, z: number, aimYaw: number, recoil = 0) {
      const y = getLostTempleMapHeight(x, z);
      playerTank.position.set(x, y, z);
      turretGroup.rotation.y = aimYaw;
      barrelMesh.position.z = -2.55 + recoil * 0.75;
    },
  };
}

