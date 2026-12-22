import * as THREE from "three";
import { createHorizonCylinder, loadArenaTexture } from "../../arena/proArenaAssets";
import { getBrushedMetalTextures, getConcreteTextures } from "../../shared/proceduralTextures";
import {
  BASE_ELEVATION,
  CORNER_ISLANDS,
  getCornerWaterDepth,
  getLostTempleMapHeight,
  isOnDirtRamp,
  LOST_TEMPLE_BASES,
  RANGE_DISTANCE_MARKERS,
  RANGE_TEE_POS,
  TEMPLE_ELEVATION,
  WATER_LEVEL,
  type BaseId,
} from "./mapLayout";

type AnimatedScv = {
  group: THREE.Group;
  crystal: THREE.Mesh;
  spark: THREE.Mesh;
  startX: number;
  startZ: number;
  endX: number;
  endZ: number;
  phase: number;
  speed: number;
};

type AnimatedOverlord = {
  group: THREE.Group;
  cx: number;
  cz: number;
  radius: number;
  alt: number;
  phase: number;
  speed: number;
  tendrils: THREE.Mesh[];
};

type AnimatedMutalisk = {
  group: THREE.Group;
  leftWing: THREE.Mesh;
  rightWing: THREE.Mesh;
  cx: number;
  cz: number;
  radius: number;
  alt: number;
  phase: number;
  speed: number;
};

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
  triggerTankMuzzleFlash(): void;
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

function makeSelectionRing(radius: number, colorHex: number, opacity = 0.85): THREE.Mesh {
  const ring = new THREE.Mesh(
    new THREE.RingGeometry(radius * 0.86, radius, 32),
    new THREE.MeshBasicMaterial({
      color: colorHex,
      transparent: true,
      opacity,
      side: THREE.DoubleSide,
    }),
  );
  ring.rotation.x = -Math.PI / 2;
  ring.position.y = 0.14;
  return ring;
}

function buildTerrainMesh(): THREE.Mesh {
  const size = 300;
  const segs = 164;
  const geo = new THREE.PlaneGeometry(size, size, segs, segs);
  geo.rotateX(-Math.PI / 2);

  const pos = geo.attributes.position as THREE.BufferAttribute;
  const colors = new Float32Array(pos.count * 3);
  const c = new THREE.Color();
  const creepColor = new THREE.Color(0x4a1259);
  const creepVein = new THREE.Color(0x701a75);
  const dirtColor = new THREE.Color(0x8d6e4c);

  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const z = pos.getZ(i);
    const y = getLostTempleMapHeight(x, z);
    pos.setY(i, y);

    // Estimate local cliff slope for crisp Brood War ochre/terracotta striated cliff walls
    const hx = getLostTempleMapHeight(x + 1.5, z) - y;
    const hz = getLostTempleMapHeight(x, z + 1.5) - y;
    const slope = Math.hypot(hx, hz) / 1.5;

    const dCenter = Math.hypot(x, z);
    const dWest = Math.hypot(x - LOST_TEMPLE_BASES.west.x, z - LOST_TEMPLE_BASES.west.z);
    const dEast = Math.hypot(x - LOST_TEMPLE_BASES.east.x, z - LOST_TEMPLE_BASES.east.z);
    const dNorth = Math.hypot(x - LOST_TEMPLE_BASES.north.x, z - LOST_TEMPLE_BASES.north.z);
    const dSouth = Math.hypot(x - LOST_TEMPLE_BASES.south.x, z - LOST_TEMPLE_BASES.south.z);

    const n = Math.sin(x * 0.11) * Math.cos(z * 0.11) * 0.5 + 0.5;
    const strata = Math.sin(y * 3.8 + x * 0.08 + z * 0.08) * 0.5 + 0.5;

    // 1. Base Brood War Jungle Tileset low-ground emerald/olive turf
    c.setRGB(0.20 + n * 0.07, 0.37 + n * 0.10, 0.17 + n * 0.04);

    // 2. Submerged seabed around corner ocean islands
    const waterDepth = getCornerWaterDepth(x, z);
    if (y < WATER_LEVEL + 0.65 || waterDepth > 0.35) {
      c.setRGB(0.06, 0.16, 0.22);
    }

    // 3. High-ground main plateaus (weathered Brood War sandstone / pale olive plateau)
    if (y >= 4.25) {
      c.setRGB(0.45 + n * 0.06, 0.44 + n * 0.05, 0.32 + n * 0.04);
    }

    // 4. Central Lost Temple carved sandstone plateau
    if (dCenter < 23 && y > 1.8) {
      c.setRGB(0.56 + n * 0.05, 0.50 + n * 0.04, 0.36 + n * 0.04);
    }

    // 5. Striated ochre / terracotta / brown mesa cliff walls (unmistakable Brood War readability!)
    if (slope > 0.38 && y > -1.0 && !isOnDirtRamp(x, z)) {
      const cliffBlend = Math.min(1, (slope - 0.35) * 1.6);
      const cliffCol = new THREE.Color().setRGB(
        0.54 + strata * 0.14,
        0.34 + strata * 0.09,
        0.21 + strata * 0.05,
      );
      c.lerp(cliffCol, cliffBlend);
    }

    // 6. Warm sandy/dirt Brood War choke ramps
    if (isOnDirtRamp(x, z)) {
      c.lerp(dirtColor, 0.72);
    }

    // 7. Terran industrial concrete pad at 6 o'clock main base
    if (dSouth < 24 && y > 4.2) {
      c.setRGB(0.32 + n * 0.04, 0.38 + n * 0.04, 0.44 + n * 0.04);
    }

    // 8. Pulsing dark-purple Zerg Creep with fleshy veins under West, East, North bases
    const minZergDist = Math.min(dWest, dEast, dNorth);
    if (minZergDist < 29) {
      const creep = Math.max(0, 1 - minZergDist / 29);
      const vein = Math.sin(x * 0.45) * Math.cos(z * 0.45) * 0.5 + 0.5;
      const targetCreep = creepColor.clone().lerp(creepVein, vein * 0.55);
      c.lerp(targetCreep, Math.min(0.92, creep * 1.05));
    }

    colors[i * 3] = c.r;
    colors[i * 3 + 1] = c.g;
    colors[i * 3 + 2] = c.b;
  }

  geo.setAttribute("color", new THREE.BufferAttribute(colors, 3));
  geo.computeVertexNormals();

  const proGround = loadArenaTexture("/assets/arenas/lost-temple-ground-pro.webp", {
    repeatX: 22,
    repeatY: 22,
  });
  const mat = new THREE.MeshStandardMaterial({
    map: proGround,
    vertexColors: true,
    roughness: 0.86,
    metalness: 0.05,
  });

  const mesh = new THREE.Mesh(geo, mat);
  mesh.receiveShadow = true;
  mesh.name = "lost-temple-terrain";
  return mesh;
}

function buildCornerOceanWater(parent: THREE.Group): THREE.Mesh {
  const waterMat = new THREE.MeshStandardMaterial({
    color: 0x0c4a6e,
    emissive: 0x082f49,
    emissiveIntensity: 0.45,
    roughness: 0.22,
    metalness: 0.55,
    transparent: true,
    opacity: 0.9,
  });
  const water = new THREE.Mesh(new THREE.PlaneGeometry(310, 310), waterMat);
  water.rotation.x = -Math.PI / 2;
  water.position.y = WATER_LEVEL;
  water.name = "lost-temple-ocean";
  parent.add(water);

  // Subtle shoreline foam rings around the 4 corner mineral islands
  const foamMat = new THREE.MeshBasicMaterial({
    color: 0x7dd3fc,
    transparent: true,
    opacity: 0.38,
    side: THREE.DoubleSide,
  });
  for (const isl of CORNER_ISLANDS) {
    const foam = new THREE.Mesh(new THREE.RingGeometry(isl.radius + 0.6, isl.radius + 2.4, 36), foamMat);
    foam.rotation.x = -Math.PI / 2;
    foam.position.set(isl.x, WATER_LEVEL + 0.08, isl.z);
    parent.add(foam);
  }
  return water;
}

function addMineralPatch(
  parent: THREE.Group,
  cx: number,
  cz: number,
  facingAngle: number,
  mineralsOut: THREE.Mesh[],
  radius = 11.5,
): void {
  const mat = new THREE.MeshStandardMaterial({
    color: 0x38bdf8,
    emissive: 0x0284c7,
    emissiveIntensity: 0.72,
    roughness: 0.18,
    metalness: 0.35,
  });
  const tipGeo = new THREE.OctahedronGeometry(1.15, 0);
  for (let i = -2; i <= 2; i++) {
    const a = facingAngle + i * 0.26;
    const mx = cx + Math.cos(a) * radius;
    const mz = cz + Math.sin(a) * radius;
    const my = getLostTempleMapHeight(mx, mz);

    // Multi-shard Brood War mineral cluster
    const cluster = new THREE.Group();
    cluster.position.set(mx, my, mz);
    for (let k = 0; k < 3; k++) {
      const shard = new THREE.Mesh(tipGeo, mat);
      const sx = (k - 1) * 0.55;
      const sz = (k === 1 ? -0.35 : 0.25);
      shard.position.set(sx, 0.85 + (k === 1 ? 0.35 : 0), sz);
      shard.scale.set(0.65, 1.35 + (k === 1 ? 0.45 : 0), 0.65);
      shard.rotation.set((k - 1) * 0.24, a + k * 0.5, (k - 1) * 0.22);
      shard.castShadow = true;
      cluster.add(shard);
      if (k === 1) mineralsOut.push(shard);
    }
    parent.add(cluster);
  }
}

function addVespeneGeyser(parent: THREE.Group, x: number, z: number, geysersOut: THREE.Mesh[]): void {
  const y = getLostTempleMapHeight(x, z);
  const g = new THREE.Group();
  g.position.set(x, y, z);

  const mound = new THREE.Mesh(
    new THREE.CylinderGeometry(1.6, 2.7, 1.15, 8),
    new THREE.MeshStandardMaterial({ color: 0x3b3f36, roughness: 0.92 }),
  );
  mound.position.y = 0.52;
  g.add(mound);

  const vent = new THREE.Mesh(
    new THREE.CylinderGeometry(1.1, 1.2, 0.42, 8),
    new THREE.MeshStandardMaterial({
      color: 0x22c55e,
      emissive: 0x16a34a,
      emissiveIntensity: 1.0,
      roughness: 0.25,
    }),
  );
  vent.position.y = 1.0;
  g.add(vent);

  const plume = new THREE.Mesh(
    new THREE.ConeGeometry(1.0, 3.2, 7),
    new THREE.MeshBasicMaterial({ color: 0x4ade80, transparent: true, opacity: 0.48 }),
  );
  plume.position.y = 2.5;
  g.add(plume);
  geysersOut.push(plume);

  parent.add(g);
}

function buildTerranMainBase(
  parent: THREE.Group,
  metalMat: THREE.MeshStandardMaterial,
  concreteMat: THREE.MeshStandardMaterial,
  mineralsOut: THREE.Mesh[],
  geysersOut: THREE.Mesh[],
): {
  radarDish: THREE.Group;
  turretHeads: THREE.Group[];
  scvs: AnimatedScv[];
} {
  const b = LOST_TEMPLE_BASES.south;
  const g = new THREE.Group();
  g.position.set(b.x, b.elevation, 0);

  const blueMat = new THREE.MeshStandardMaterial({
    color: 0x2563eb,
    emissive: 0x1d4ed8,
    emissiveIntensity: 0.35,
    metalness: 0.55,
    roughness: 0.32,
  });
  const darkSteelMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, metalness: 0.72, roughness: 0.38 });
  const cyanGlowMat = new THREE.MeshBasicMaterial({ color: 0x38bdf8 });
  const yellowMat = new THREE.MeshStandardMaterial({ color: 0xfacc15, metalness: 0.45, roughness: 0.4 });
  const greenGasMat = new THREE.MeshStandardMaterial({
    color: 0x22c55e,
    emissive: 0x16a34a,
    emissiveIntensity: 0.9,
    roughness: 0.25,
  });

  // ── 1. Iconic Terran Command Center (left flank of 6 o'clock plateau, clearly visible from tee!) ──
  const cc = new THREE.Group();
  cc.position.set(-18.5, 0, 91.5);
  cc.add(makeSelectionRing(6.8, 0x22c55e, 0.75));

  const ccOctBase = new THREE.Mesh(new THREE.CylinderGeometry(5.1, 6.0, 2.5, 8), metalMat);
  ccOctBase.position.y = 1.25;
  ccOctBase.castShadow = true;
  ccOctBase.receiveShadow = true;
  cc.add(ccOctBase);

  const ccUpper = new THREE.Mesh(new THREE.CylinderGeometry(3.7, 4.5, 1.6, 8), concreteMat);
  ccUpper.position.y = 3.2;
  ccUpper.castShadow = true;
  cc.add(ccUpper);

  // Team-blue armored collar + glowing cyan command bridge windows
  const ccCollar = new THREE.Mesh(new THREE.CylinderGeometry(4.0, 4.1, 0.55, 8), blueMat);
  ccCollar.position.y = 2.65;
  cc.add(ccCollar);

  const bridgeWin = new THREE.Mesh(new THREE.BoxGeometry(3.2, 0.55, 0.6), cyanGlowMat);
  bridgeWin.position.set(1.8, 3.35, -3.2);
  bridgeWin.rotation.y = -0.45;
  cc.add(bridgeWin);

  // Landing-pad yellow chevron stripes on roof
  for (const cz of [-1.1, 1.1]) {
    const padStripe = new THREE.Mesh(new THREE.BoxGeometry(3.4, 0.14, 0.36), yellowMat);
    padStripe.position.set(0, 4.06, cz);
    cc.add(padStripe);
  }

  // Twin industrial exhaust vents
  for (const ex of [-3.6, 3.6]) {
    const stack = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.55, 2.4, 6), darkSteelMat);
    stack.position.set(ex, 2.8, 2.4);
    cc.add(stack);
  }

  // Rotating Command Center Comsat Radar Dish
  const radarDish = new THREE.Group();
  radarDish.position.set(-1.6, 4.5, -0.8);
  const radarMast = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.38, 1.4, 6), darkSteelMat);
  radarDish.add(radarMast);
  const dish = new THREE.Mesh(new THREE.ConeGeometry(1.35, 0.55, 8), cyanGlowMat);
  dish.rotation.x = Math.PI * 0.68;
  dish.position.set(0, 0.9, -0.45);
  radarDish.add(dish);
  cc.add(radarDish);
  g.add(cc);

  // ── 2. Terran Refinery right over a green Vespene Geyser at 6 o'clock left edge ──
  const ref = new THREE.Group();
  ref.position.set(-22.5, 0, 81.5);
  ref.add(makeSelectionRing(4.2, 0x22c55e, 0.65));
  const refBase = new THREE.Mesh(new THREE.CylinderGeometry(2.8, 3.6, 1.5, 8), darkSteelMat);
  refBase.position.y = 0.75;
  refBase.castShadow = true;
  ref.add(refBase);
  for (const rx of [-1.4, 1.4]) {
    const tank = new THREE.Mesh(new THREE.CylinderGeometry(0.75, 0.75, 2.5, 8), metalMat);
    tank.position.set(rx, 2.0, 0);
    ref.add(tank);
    const glowBand = new THREE.Mesh(new THREE.CylinderGeometry(0.8, 0.8, 0.45, 8), greenGasMat);
    glowBand.position.set(rx, 2.3, 0);
    ref.add(glowBand);
  }
  const refPipe = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.32, 3.4, 6), blueMat);
  refPipe.rotation.z = Math.PI / 2;
  refPipe.position.set(0, 2.8, 0);
  ref.add(refPipe);
  const refPlume = new THREE.Mesh(
    new THREE.ConeGeometry(0.85, 2.8, 7),
    new THREE.MeshBasicMaterial({ color: 0x4ade80, transparent: true, opacity: 0.48 }),
  );
  refPlume.position.set(0, 4.1, 0);
  ref.add(refPlume);
  geysersOut.push(refPlume);
  g.add(ref);

  // ── 3. Terran Barracks (right flank of 6 o'clock plateau, arched steel hangar bay) ──
  const rax = new THREE.Group();
  rax.position.set(18.5, 0, 90.5);
  rax.add(makeSelectionRing(5.8, 0x22c55e, 0.75));
  const raxBody = new THREE.Mesh(new THREE.BoxGeometry(7.8, 2.4, 6.8), concreteMat);
  raxBody.position.y = 1.2;
  raxBody.castShadow = true;
  rax.add(raxBody);

  const raxArch = new THREE.Mesh(new THREE.CylinderGeometry(2.6, 2.6, 7.6, 10, 1, false, 0, Math.PI), metalMat);
  raxArch.rotation.z = Math.PI / 2;
  raxArch.position.y = 2.2;
  raxArch.castShadow = true;
  rax.add(raxArch);

  const raxStripe = new THREE.Mesh(new THREE.BoxGeometry(8.0, 0.55, 7.0), blueMat);
  raxStripe.position.y = 2.35;
  rax.add(raxStripe);

  const raxDoor = new THREE.Mesh(new THREE.BoxGeometry(3.2, 1.8, 0.4), cyanGlowMat);
  raxDoor.position.set(0, 1.0, -3.35);
  rax.add(raxDoor);

  const raxMast = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.22, 3.6, 6), darkSteelMat);
  raxMast.position.set(2.8, 4.2, 1.8);
  rax.add(raxMast);
  g.add(rax);

  // ── 4. Terran Supply Depots (ribbed blue/steel domed roofs) ──
  for (const [dx, dz] of [[-14.5, 84.5], [15.5, 83.5], [22.5, 82.0]] as [number, number][]) {
    const dep = new THREE.Group();
    dep.position.set(dx, 0, dz);
    const depBase = new THREE.Mesh(new THREE.BoxGeometry(4.2, 1.15, 3.8), metalMat);
    depBase.position.y = 0.58;
    depBase.castShadow = true;
    dep.add(depBase);
    const depDome = new THREE.Mesh(new THREE.SphereGeometry(1.75, 10, 6, 0, Math.PI * 2, 0, Math.PI * 0.5), blueMat);
    depDome.position.y = 1.1;
    depDome.scale.set(1.1, 0.65, 0.95);
    dep.add(depDome);
    const depRib = new THREE.Mesh(new THREE.BoxGeometry(4.3, 0.35, 0.55), darkSteelMat);
    depRib.position.y = 1.55;
    dep.add(depRib);
    g.add(dep);
  }

  // ── 5. Terran Missile Turrets with spinning radar heads guarding the 6 o'clock cliff lip ──
  const turretHeads: THREE.Group[] = [];
  for (const tx of [-11.0, 11.0]) {
    const tur = new THREE.Group();
    tur.position.set(tx, 0, 79.2);
    tur.add(makeSelectionRing(2.1, 0x22c55e, 0.65));

    const pedestal = new THREE.Mesh(new THREE.CylinderGeometry(0.8, 1.4, 2.3, 6), darkSteelMat);
    pedestal.position.y = 1.15;
    pedestal.castShadow = true;
    tur.add(pedestal);

    const head = new THREE.Group();
    head.position.y = 2.65;
    const hub = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.9, 1.4), blueMat);
    head.add(hub);
    for (const side of [-1, 1]) {
      const pod = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.32, 1.5, 6), metalMat);
      pod.rotation.x = Math.PI / 2;
      pod.position.set(side * 0.92, 0.05, -0.2);
      head.add(pod);
    }
    const radar = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.55, 0.16), cyanGlowMat);
    radar.position.set(0, 0.85, 0.1);
    head.add(radar);
    tur.add(head);
    turretHeads.push(head);
    g.add(tur);
  }

  // ── 6. Visible 6 o'clock Mineral Line along the left plateau rim + 3 Active Mining SCVs! ──
  addMineralPatch(parent, -14, 91, Math.PI * 0.96, mineralsOut, 11.0);

  const scvs: AnimatedScv[] = [];
  const scvRoutes: [number, number, number, number][] = [
    [-23.2, 87.0, -18.0, 90.0],
    [-24.2, 91.2, -18.5, 91.5],
    [-23.0, 95.4, -18.0, 93.0],
  ];
  scvRoutes.forEach(([sx, sz, ex, ez], idx) => {
    const scvGroup = new THREE.Group();
    // Chunky yellow-and-blue Terran SCV worker chassis
    const body = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.95, 1.25), yellowMat);
    body.position.y = 0.85;
    body.castShadow = true;
    scvGroup.add(body);
    const cockpit = new THREE.Mesh(new THREE.BoxGeometry(0.75, 0.55, 0.65), blueMat);
    cockpit.position.set(0, 1.38, 0.1);
    scvGroup.add(cockpit);
    const visor = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.28, 0.12), cyanGlowMat);
    visor.position.set(0, 1.42, 0.44);
    scvGroup.add(visor);
    for (const side of [-1, 1]) {
      const arm = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.24, 0.95), darkSteelMat);
      arm.position.set(side * 0.68, 0.78, 0.68);
      scvGroup.add(arm);
    }
    // Carried blue mineral crystal chunk (visible on return trip!)
    const crystal = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.38, 0),
      new THREE.MeshBasicMaterial({ color: 0x38bdf8 }),
    );
    crystal.position.set(0, 0.82, 1.1);
    scvGroup.add(crystal);

    // Mining fusion-cutter weld spark (flashes while harvesting!)
    const spark = new THREE.Mesh(
      new THREE.SphereGeometry(0.32, 6, 5),
      new THREE.MeshBasicMaterial({ color: 0xe0f2fe }),
    );
    spark.position.set(0, 0.82, 1.18);
    spark.visible = false;
    scvGroup.add(spark);

    scvGroup.add(makeSelectionRing(1.05, 0x22c55e, 0.65));
    parent.add(scvGroup);

    scvs.push({
      group: scvGroup,
      crystal,
      spark,
      startX: sx,
      startZ: sz,
      endX: ex,
      endZ: ez,
      phase: idx * 2.1,
      speed: 0.42 + idx * 0.05,
    });
  });

  parent.add(g);
  return { radarDish, turretHeads, scvs };
}

function buildCentralTemple(parent: THREE.Group, stoneMat: THREE.MeshStandardMaterial): {
  crystal: THREE.Mesh;
  ringMat: THREE.MeshBasicMaterial;
  glyphRing: THREE.Mesh;
} {
  const g = new THREE.Group();
  g.position.set(0, TEMPLE_ELEVATION, 0);

  const sandstoneTrim = new THREE.MeshStandardMaterial({ color: 0xa68a64, roughness: 0.82 });
  const xelCyanMat = new THREE.MeshBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.72, side: THREE.DoubleSide });

  // 3-tier carved Xel'Naga / Protoss stepped temple altar
  const dais1 = new THREE.Mesh(new THREE.CylinderGeometry(14.0, 15.8, 0.65, 8), stoneMat);
  dais1.position.y = 0.32;
  dais1.receiveShadow = true;
  g.add(dais1);

  const dais2 = new THREE.Mesh(new THREE.CylinderGeometry(10.0, 11.4, 0.65, 8), sandstoneTrim);
  dais2.position.y = 0.95;
  dais2.receiveShadow = true;
  g.add(dais2);

  const dais3 = new THREE.Mesh(new THREE.CylinderGeometry(5.2, 6.2, 0.55, 8), stoneMat);
  dais3.position.y = 1.5;
  dais3.receiveShadow = true;
  g.add(dais3);

  // Glowing cyan Xel'Naga floor glyph ring + 8 radial runes
  const glyphRing = new THREE.Mesh(new THREE.RingGeometry(6.4, 7.2, 32), xelCyanMat);
  glyphRing.rotation.x = -Math.PI / 2;
  glyphRing.position.y = 1.32;
  g.add(glyphRing);

  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    const rune = new THREE.Mesh(new THREE.PlaneGeometry(0.45, 3.0), xelCyanMat);
    rune.rotation.x = -Math.PI / 2;
    rune.rotation.z = -a;
    rune.position.set(Math.cos(a) * 8.4, 1.33, Math.sin(a) * 8.4);
    g.add(rune);
  }

  // 8 Carved sandstone Xel'Naga temple obelisks (mix of intact + broken ruins with cyan crystal inlays)
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2 + Math.PI / 8;
    const px = Math.cos(a) * 12.2;
    const pz = Math.sin(a) * 12.2;
    const intact = i % 2 === 0;
    const h = intact ? 7.8 : 4.9;

    const plinth = new THREE.Mesh(new THREE.BoxGeometry(2.1, 0.85, 2.1), sandstoneTrim);
    plinth.position.set(px, 0.9, pz);
    g.add(plinth);

    const pillar = new THREE.Mesh(new THREE.BoxGeometry(1.45, h, 1.45), stoneMat);
    pillar.position.set(px, h * 0.5 + 1.1, pz);
    pillar.castShadow = true;
    g.add(pillar);

    if (intact) {
      const cap = new THREE.Mesh(new THREE.BoxGeometry(2.1, 0.75, 2.1), sandstoneTrim);
      cap.position.set(px, h + 1.3, pz);
      g.add(cap);

      const inlay = new THREE.Mesh(new THREE.BoxGeometry(0.28, h * 0.6, 1.54), xelCyanMat);
      inlay.position.set(px, h * 0.52 + 1.1, pz);
      inlay.rotation.y = -a;
      g.add(inlay);
    }
  }

  // Central glowing Xel'Naga Temple Relic Crystal
  const crystal = new THREE.Mesh(
    new THREE.OctahedronGeometry(2.2, 0),
    new THREE.MeshStandardMaterial({
      color: 0xf59e0b,
      emissive: 0xd97706,
      emissiveIntensity: 0.95,
      roughness: 0.16,
      metalness: 0.35,
    }),
  );
  crystal.position.y = 4.9;
  crystal.scale.set(0.85, 1.55, 0.85);
  g.add(crystal);

  // Capture perimeter ring
  const ringMat = new THREE.MeshBasicMaterial({
    color: 0xf59e0b,
    transparent: true,
    opacity: 0.72,
    side: THREE.DoubleSide,
  });
  const ring = new THREE.Mesh(new THREE.RingGeometry(15.6, 16.9, 40), ringMat);
  ring.rotation.x = -Math.PI / 2;
  ring.position.y = 0.22;
  g.add(ring);

  parent.add(g);
  return { crystal, ringMat, glyphRing };
}

function addZergBaseDecor(parent: THREE.Group): {
  overlords: AnimatedOverlord[];
  mutalisks: AnimatedMutalisk[];
  spawningPools: THREE.Mesh[];
} {
  const carapaceMat = new THREE.MeshStandardMaterial({ color: 0x581c87, roughness: 0.65 });
  const fleshMat = new THREE.MeshStandardMaterial({ color: 0x881337, roughness: 0.68 });
  const acidMat = new THREE.MeshStandardMaterial({
    color: 0x84cc16,
    emissive: 0x4d7c0f,
    emissiveIntensity: 0.95,
    roughness: 0.2,
  });
  const eyeMat = new THREE.MeshBasicMaterial({ color: 0xfef08a });
  const sacMat = new THREE.MeshStandardMaterial({
    color: 0xf97316,
    emissive: 0xc2410c,
    emissiveIntensity: 0.65,
  });
  const wingMat = new THREE.MeshStandardMaterial({
    color: 0x9333ea,
    emissive: 0x581c87,
    emissiveIntensity: 0.3,
    roughness: 0.55,
    side: THREE.DoubleSide,
  });

  const overlords: AnimatedOverlord[] = [];
  const mutalisks: AnimatedMutalisk[] = [];
  const spawningPools: THREE.Mesh[] = [];

  const zergBases = [
    { x: LOST_TEMPLE_BASES.west.x, z: LOST_TEMPLE_BASES.west.z, poolDx: 10, poolDz: 10 },
    { x: LOST_TEMPLE_BASES.east.x, z: LOST_TEMPLE_BASES.east.z, poolDx: -10, poolDz: 10 },
    { x: LOST_TEMPLE_BASES.north.x, z: LOST_TEMPLE_BASES.north.z, poolDx: 12, poolDz: 8 },
  ];

  zergBases.forEach((zb, idx) => {
    // ── Spawning Pool (bubbling acid-green pool rimmed by Zerg carapace) ──
    const px = zb.x + zb.poolDx;
    const pz = zb.z + zb.poolDz;
    const py = getLostTempleMapHeight(px, pz);
    const pool = new THREE.Group();
    pool.position.set(px, py, pz);
    pool.add(makeSelectionRing(3.8, 0xef4444, 0.55));

    const rim = new THREE.Mesh(new THREE.TorusGeometry(2.7, 0.82, 7, 12), carapaceMat);
    rim.rotation.x = Math.PI / 2;
    rim.position.y = 0.65;
    pool.add(rim);

    const vat = new THREE.Mesh(new THREE.CylinderGeometry(2.35, 2.35, 0.4, 12), acidMat);
    vat.position.y = 0.55;
    pool.add(vat);
    spawningPools.push(vat);

    for (let r = 0; r < 5; r++) {
      const a = (r / 5) * Math.PI * 2;
      const rib = new THREE.Mesh(new THREE.ConeGeometry(0.45, 2.0, 5), fleshMat);
      rib.position.set(Math.cos(a) * 2.8, 1.35, Math.sin(a) * 2.8);
      rib.rotation.z = -Math.cos(a) * 0.45;
      rib.rotation.x = Math.sin(a) * 0.45;
      pool.add(rib);
    }
    parent.add(pool);

    // ── 2 Floating Zerg Overlords slowly drifting overhead per Zerg base ──
    for (let o = 0; o < 2; o++) {
      const ov = new THREE.Group();
      const shell = new THREE.Mesh(new THREE.SphereGeometry(2.1, 10, 8), carapaceMat);
      shell.scale.set(1.25, 0.85, 1.45);
      shell.castShadow = true;
      ov.add(shell);

      const sac = new THREE.Mesh(new THREE.SphereGeometry(1.5, 8, 6), sacMat);
      sac.position.set(0, -0.55, 0.15);
      sac.scale.set(1.05, 0.72, 1.1);
      ov.add(sac);

      for (const side of [-1, 1]) {
        const eye = new THREE.Mesh(new THREE.SphereGeometry(0.28, 6, 5), eyeMat);
        eye.position.set(side * 0.85, 0.15, 2.35);
        ov.add(eye);
      }

      const tendrils: THREE.Mesh[] = [];
      for (let t = 0; t < 4; t++) {
        const a = (t / 4) * Math.PI * 2 + 0.4;
        const tendril = new THREE.Mesh(new THREE.ConeGeometry(0.18, 2.4, 5), fleshMat);
        tendril.rotation.x = Math.PI;
        tendril.position.set(Math.cos(a) * 0.9, -1.9, Math.sin(a) * 0.9);
        ov.add(tendril);
        tendrils.push(tendril);
      }

      parent.add(ov);
      overlords.push({
        group: ov,
        cx: zb.x,
        cz: zb.z,
        radius: 13 + o * 7,
        alt: 12.5 + o * 3.0,
        phase: idx * 2.1 + o * Math.PI,
        speed: 0.22 + o * 0.06,
        tendrils,
      });
    }

    // ── 2 Flapping Zerg Mutalisks patrolling in circles above each Zerg base ──
    for (let m = 0; m < 2; m++) {
      const muta = new THREE.Group();
      const torso = new THREE.Mesh(new THREE.SphereGeometry(0.72, 8, 6), carapaceMat);
      torso.scale.set(0.85, 0.75, 1.65);
      muta.add(torso);

      const tail = new THREE.Mesh(new THREE.ConeGeometry(0.32, 2.0, 5), fleshMat);
      tail.rotation.x = -Math.PI * 0.62;
      tail.position.set(0, -0.4, -1.4);
      muta.add(tail);

      const wingGeo = new THREE.ConeGeometry(1.15, 2.8, 4);
      const leftWing = new THREE.Mesh(wingGeo, wingMat);
      leftWing.rotation.z = Math.PI * 0.52;
      leftWing.position.set(-1.35, 0.15, 0.1);
      muta.add(leftWing);

      const rightWing = new THREE.Mesh(wingGeo, wingMat);
      rightWing.rotation.z = -Math.PI * 0.52;
      rightWing.position.set(1.35, 0.15, 0.1);
      muta.add(rightWing);

      parent.add(muta);
      mutalisks.push({
        group: muta,
        leftWing,
        rightWing,
        cx: zb.x,
        cz: zb.z,
        radius: 19 + m * 6,
        alt: 15.5 + m * 2.4,
        phase: idx * 1.7 + m * 3.1,
        speed: 0.78 + m * 0.14,
      });
    }
  });

  return { overlords, mutalisks, spawningPools };
}

function buildPlayerSiegeTank(): {
  tank: THREE.Group;
  turretGroup: THREE.Group;
  barrelMesh: THREE.Mesh;
  muzzleFlash: THREE.Group;
} {
  const tank = new THREE.Group();
  const hullMat = new THREE.MeshStandardMaterial({ color: 0x475569, metalness: 0.72, roughness: 0.30 });
  const blueMat = new THREE.MeshStandardMaterial({
    color: 0x2563eb,
    emissive: 0x1d4ed8,
    emissiveIntensity: 0.38,
    metalness: 0.55,
    roughness: 0.32,
  });
  const darkMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, metalness: 0.78, roughness: 0.38 });
  const steelTrim = new THREE.MeshStandardMaterial({ color: 0x94a3b8, metalness: 0.75, roughness: 0.28 });

  // Classic StarCraft emerald-green selection circle beneath Command Siege Tank!
  tank.add(makeSelectionRing(3.9, 0x22c55e, 0.9));

  // Heavy Arclite armored chassis + beveled glacis
  const hull = new THREE.Mesh(new THREE.BoxGeometry(3.6, 1.15, 4.6), hullMat);
  hull.position.y = 0.98;
  hull.castShadow = true;
  tank.add(hull);

  const stripe = new THREE.Mesh(new THREE.BoxGeometry(3.7, 0.26, 1.2), blueMat);
  stripe.position.set(0, 1.38, -1.4);
  tank.add(stripe);

  // Twin armored treads + 4 deployed Siege Mode outrigger stabilizers!
  for (const sx of [-2.05, 2.05]) {
    const tread = new THREE.Mesh(new THREE.BoxGeometry(0.95, 1.0, 5.0), darkMat);
    tread.position.set(sx, 0.52, 0);
    tread.castShadow = true;
    tank.add(tread);

    // Armored tread fenders
    const fender = new THREE.Mesh(new THREE.BoxGeometry(1.05, 0.22, 4.8), steelTrim);
    fender.position.set(sx, 1.08, 0);
    tank.add(fender);

    // Front & rear deployed Siege Mode stabilizer legs
    for (const sz of [-1.85, 1.75]) {
      const leg = new THREE.Mesh(new THREE.BoxGeometry(1.15, 0.42, 1.05), blueMat);
      leg.position.set(sx * 1.32, 0.26, sz);
      leg.rotation.z = sx > 0 ? -0.25 : 0.25;
      tank.add(leg);

      const foot = new THREE.Mesh(new THREE.BoxGeometry(0.75, 0.22, 0.95), darkMat);
      foot.position.set(sx * 1.56, 0.12, sz);
      tank.add(foot);
    }
  }

  // Rotating Arclite Siege Turret
  const turretGroup = new THREE.Group();
  turretGroup.position.set(0, 1.75, 0);

  const turretBase = new THREE.Mesh(new THREE.CylinderGeometry(1.55, 1.85, 0.95, 8), hullMat);
  turretBase.castShadow = true;
  turretGroup.add(turretBase);

  const turretCap = new THREE.Mesh(new THREE.BoxGeometry(2.3, 0.72, 2.8), blueMat);
  turretCap.position.set(0, 0.45, 0.15);
  turretCap.castShadow = true;
  turretGroup.add(turretCap);

  // Heavy Arclite Shock Cannon barrel assembly (points along -Z in local space)
  const barrelMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.38, 4.6, 10), darkMat);
  barrelMesh.rotation.x = Math.PI / 2 - 0.16;
  barrelMesh.position.set(0, 0.56, -2.75);
  barrelMesh.castShadow = true;
  turretGroup.add(barrelMesh);

  // Reinforced muzzle brake + recoil shroud
  const shroud = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.72, 1.6), steelTrim);
  shroud.position.set(0, 0.48, -1.55);
  turretGroup.add(shroud);

  // Muzzle flash + smoke puff group at barrel tip
  const muzzleFlash = new THREE.Group();
  muzzleFlash.position.set(0, 0.92, -5.05);
  const flashCore = new THREE.Mesh(
    new THREE.SphereGeometry(0.95, 8, 6),
    new THREE.MeshBasicMaterial({ color: 0xfef08a, transparent: true, opacity: 0.95 }),
  );
  muzzleFlash.add(flashCore);
  const flashRing = new THREE.Mesh(
    new THREE.SphereGeometry(1.55, 8, 6),
    new THREE.MeshBasicMaterial({ color: 0xf97316, transparent: true, opacity: 0.55 }),
  );
  muzzleFlash.add(flashRing);
  muzzleFlash.visible = false;
  turretGroup.add(muzzleFlash);

  // Glowing cyan sensor visor + hatch on turret top
  const visor = new THREE.Mesh(
    new THREE.BoxGeometry(1.1, 0.28, 0.85),
    new THREE.MeshBasicMaterial({ color: 0x38bdf8 }),
  );
  visor.position.set(0, 0.88, 0.35);
  turretGroup.add(visor);

  tank.add(turretGroup);
  return { tank, turretGroup, barrelMesh, muzzleFlash };
}

function buildRangeOverlay(): THREE.Group {
  const group = new THREE.Group();
  const teeZ = RANGE_TEE_POS.z;

  // Marked firing lane lines running north from South base cliff
  const laneMat = new THREE.MeshBasicMaterial({
    color: 0x38bdf8,
    transparent: true,
    opacity: 0.24,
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

    const cy = getLostTempleMapHeight(0, z);
    const ring = new THREE.Mesh(
      new THREE.RingGeometry(4.2, 5.1, 32),
      new THREE.MeshBasicMaterial({
        color: accent,
        transparent: true,
        opacity: 0.58,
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

/**
 * Brood War Jungle Tileset flora: multi-frond arching jungle palms + mossy alien boulders!
 * Replaces generic pine cones with unmistakable tropical/alien StarCraft jungle clusters.
 */
function addJungleFlora(parent: THREE.Group): void {
  const trunkMat = new THREE.MeshStandardMaterial({ color: 0x6b4f35, roughness: 0.92 });
  const frondDarkMat = new THREE.MeshStandardMaterial({ color: 0x166534, roughness: 0.78, side: THREE.DoubleSide });
  const frondBrightMat = new THREE.MeshStandardMaterial({ color: 0x228b22, roughness: 0.75, side: THREE.DoubleSide });
  const rockMat = new THREE.MeshStandardMaterial({ color: 0x57534e, roughness: 0.94 });

  const spots: [number, number][] = [
    [-38, 66], [38, 66], [-44, 42], [44, 42],
    [-64, 38], [64, 38], [-64, -38], [64, -38],
    [-44, -42], [44, -42], [-38, -66], [38, -66],
    [-34, 19], [34, 19], [-34, -19], [34, -19],
    [-55, 58], [55, 58], [-55, -58], [55, -58],
  ];

  spots.forEach(([tx, tz], idx) => {
    const ty = getLostTempleMapHeight(tx, tz);
    if (ty < WATER_LEVEL + 0.8) return;

    const cluster = new THREE.Group();
    cluster.position.set(tx, ty, tz);

    // 2 palms per jungle cluster (tall + medium) for rich StarCraft jungle canopy
    for (let p = 0; p < 2; p++) {
      const palm = new THREE.Group();
      const ox = p === 0 ? 0 : (idx % 2 === 0 ? 2.1 : -2.1);
      const oz = p === 0 ? 0 : 1.4;
      const h = p === 0 ? 5.6 : 4.1;
      const lean = p === 0 ? 0.14 : -0.18;
      palm.position.set(ox, 0, oz);

      // Curved 2-segment palm trunk
      const seg1 = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.44, h * 0.55, 6), trunkMat);
      seg1.position.set(0, h * 0.27, 0);
      seg1.rotation.z = lean * 0.6;
      seg1.castShadow = true;
      palm.add(seg1);

      const seg2 = new THREE.Mesh(new THREE.CylinderGeometry(0.20, 0.28, h * 0.5, 6), trunkMat);
      seg2.position.set(-lean * 0.7, h * 0.76, 0);
      seg2.rotation.z = lean * 1.1;
      seg2.castShadow = true;
      palm.add(seg2);

      // 7 arching palm frond blades radiating from crown
      const crownX = -lean * 1.3;
      const crownY = h;
      for (let f = 0; f < 7; f++) {
        const a = (f / 7) * Math.PI * 2 + idx * 0.4;
        const frond = new THREE.Mesh(
          new THREE.ConeGeometry(0.75, 3.6, 4),
          f % 2 === 0 ? frondDarkMat : frondBrightMat,
        );
        frond.scale.set(1.0, 1.0, 0.22);
        frond.position.set(crownX + Math.cos(a) * 1.45, crownY - 0.15, Math.sin(a) * 1.45);
        frond.rotation.order = "YXZ";
        frond.rotation.y = -a + Math.PI / 2;
        frond.rotation.x = Math.PI * 0.64;
        frond.castShadow = true;
        palm.add(frond);
      }
      cluster.add(palm);
    }

    // Mossy alien boulder at base
    const rock = new THREE.Mesh(new THREE.DodecahedronGeometry(1.15, 0), rockMat);
    rock.position.set(-1.3, 0.55, -1.0);
    rock.scale.set(1.3, 0.75, 1.1);
    cluster.add(rock);

    parent.add(cluster);
  });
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

  // Terrain & shimmering Brood War Ocean Water around corner islands
  const terrainMesh = buildTerrainMesh();
  root.add(terrainMesh);
  const oceanMesh = buildCornerOceanWater(root);

  // Procedural PBR materials for structures
  const metalTex = getBrushedMetalTextures();
  const concreteTex = getConcreteTextures();
  const metalMat = new THREE.MeshStandardMaterial({
    color: 0x64748b,
    ...(metalTex ? { map: metalTex.map, roughnessMap: metalTex.roughnessMap } : {}),
    metalness: 0.68,
    roughness: 0.34,
  });
  const concreteMat = new THREE.MeshStandardMaterial({
    color: 0x78716c,
    ...(concreteTex ? { map: concreteTex.map, roughnessMap: concreteTex.roughnessMap } : {}),
    roughness: 0.85,
  });
  const stoneMat = new THREE.MeshStandardMaterial({
    color: 0x8b7e66,
    ...(concreteTex ? { map: concreteTex.map } : {}),
    roughness: 0.88,
  });

  const minerals: THREE.Mesh[] = [];
  const geysers: THREE.Mesh[] = [];

  // 6 o'clock Terran Main Base (Command Center, Refinery, Barracks, Supply Depots, Missile Turrets, 3 Mining SCVs!)
  const { radarDish, turretHeads, scvs } = buildTerranMainBase(root, metalMat, concreteMat, minerals, geysers);

  // Central Xel'Naga / Protoss Lost Temple Ruins & Capture Relic
  const { crystal: templeCrystal, ringMat: templeRingMat, glyphRing } = buildCentralTemple(root, stoneMat);

  // Zerg Spawning Pools, Floating Overlords & Patrolling Mutalisks
  const { overlords, mutalisks, spawningPools } = addZergBaseDecor(root);

  // Mineral patches & Vespene geysers at all 4 bases, naturals, and 4 corner islands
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

  // Corner mineral-only ocean islands (classic Brood War Lost Temple signature!)
  for (const isl of CORNER_ISLANDS) {
    const a = Math.atan2(-isl.z, -isl.x);
    addMineralPatch(root, isl.x, isl.z, a, minerals, 9.5);
  }

  // Brood War jungle palm flora & alien boulders
  addJungleFlora(root);

  // Dynamic glowing base ownership beacons
  const baseBeacons = {} as Record<BaseId, THREE.MeshBasicMaterial>;
  (Object.keys(LOST_TEMPLE_BASES) as BaseId[]).forEach((id) => {
    const b = LOST_TEMPLE_BASES[id];
    const color = b.initialOwner === "terran" ? 0x22c55e : b.initialOwner === "zerg" ? 0xef4444 : 0xf59e0b;
    const mat = new THREE.MeshBasicMaterial({
      color,
      transparent: true,
      opacity: 0.45,
      side: THREE.DoubleSide,
    });
    const ring = new THREE.Mesh(new THREE.RingGeometry(6.8, 7.9, 32), mat);
    ring.rotation.x = -Math.PI / 2;
    ring.position.set(b.x, getLostTempleMapHeight(b.x, b.z) + 0.16, b.z);
    root.add(ring);
    baseBeacons[id] = mat;
  });

  // Player Command Arclite Siege Tank
  const { tank: playerTank, turretGroup, barrelMesh, muzzleFlash } = buildPlayerSiegeTank();
  playerTank.position.set(RANGE_TEE_POS.x, BASE_ELEVATION, RANGE_TEE_POS.z);
  root.add(playerTank);

  let muzzleFlashTimer = 0;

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
    triggerTankMuzzleFlash() {
      muzzleFlashTimer = 0.24;
      muzzleFlash.visible = true;
      muzzleFlash.scale.setScalar(1.0);
    },
    update(dt: number, elapsed: number) {
      templeCrystal.rotation.y += dt * 1.1;
      templeCrystal.position.y = 4.9 + Math.sin(elapsed * 2.2) * 0.35;
      glyphRing.rotation.z += dt * 0.22;

      // Subtle ocean shimmer
      oceanMesh.position.y = WATER_LEVEL + Math.sin(elapsed * 1.3) * 0.08;

      // Terran Command Center radar & Missile Turret heads spinning
      radarDish.rotation.y += dt * 1.3;
      for (let i = 0; i < turretHeads.length; i++) {
        turretHeads[i].rotation.y = elapsed * (i === 0 ? 1.6 : -1.4);
      }

      // 3 Active Mining SCVs shuttling blue mineral chunks back & forth!
      for (const scv of scvs) {
        const cycle = (elapsed * scv.speed + scv.phase) % 2.0;
        const goingToCC = cycle >= 1.0;
        const rawT = goingToCC ? cycle - 1.0 : cycle;
        // Pause briefly at the mineral patch to mine with fusion-cutter weld sparks
        const isMining = !goingToCC && rawT > 0.78;
        const moveT = goingToCC ? rawT : Math.min(1, rawT / 0.78);
        const x = scv.startX + (scv.endX - scv.startX) * (goingToCC ? moveT : 1 - moveT);
        const z = scv.startZ + (scv.endZ - scv.startZ) * (goingToCC ? moveT : 1 - moveT);
        const y = getLostTempleMapHeight(x, z) + Math.sin(elapsed * 7 + scv.phase) * 0.08;
        scv.group.position.set(x, y, z);
        const dx = goingToCC ? scv.endX - scv.startX : scv.startX - scv.endX;
        const dz = goingToCC ? scv.endZ - scv.startZ : scv.startZ - scv.endZ;
        scv.group.rotation.y = Math.atan2(dx, dz);
        scv.crystal.visible = goingToCC;
        scv.spark.visible = isMining && Math.sin(elapsed * 38 + scv.phase) > 0.1;
      }

      // Vespene Geyser plumes & bubbling Spawning Pools
      for (let i = 0; i < geysers.length; i++) {
        const plume = geysers[i];
        const s = 0.85 + Math.sin(elapsed * 3.1 + i * 1.3) * 0.2;
        plume.scale.set(s, 0.9 + Math.cos(elapsed * 2.7 + i) * 0.25, s);
      }
      for (let i = 0; i < spawningPools.length; i++) {
        spawningPools[i].position.y = 0.55 + Math.sin(elapsed * 4.0 + i) * 0.08;
      }

      // Floating Zerg Overlords
      for (const ov of overlords) {
        const a = elapsed * ov.speed + ov.phase;
        const ox = ov.cx + Math.cos(a) * ov.radius;
        const oz = ov.cz + Math.sin(a) * ov.radius;
        ov.group.position.set(ox, BASE_ELEVATION + ov.alt + Math.sin(elapsed * 1.8 + ov.phase) * 0.65, oz);
        ov.group.rotation.y = -a;
        for (let t = 0; t < ov.tendrils.length; t++) {
          ov.tendrils[t].rotation.z = Math.sin(elapsed * 2.8 + ov.phase + t) * 0.18;
        }
      }

      // Flapping Zerg Mutalisks
      for (const mu of mutalisks) {
        const a = elapsed * mu.speed + mu.phase;
        const mx = mu.cx + Math.cos(a) * mu.radius;
        const mz = mu.cz + Math.sin(a) * mu.radius;
        mu.group.position.set(mx, BASE_ELEVATION + mu.alt + Math.sin(elapsed * 3.5 + mu.phase) * 0.55, mz);
        mu.group.rotation.y = -a;
        const flap = Math.sin(elapsed * 12.5 + mu.phase) * 0.52;
        mu.leftWing.rotation.z = Math.PI * 0.52 + flap;
        mu.rightWing.rotation.z = -Math.PI * 0.52 - flap;
      }

      // Player Siege Tank muzzle flash decay
      if (muzzleFlashTimer > 0) {
        muzzleFlashTimer = Math.max(0, muzzleFlashTimer - dt);
        const p = muzzleFlashTimer / 0.24;
        muzzleFlash.scale.setScalar(0.5 + (1 - p) * 1.35);
        muzzleFlash.visible = muzzleFlashTimer > 0;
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
      const hex = owner === "terran" ? 0x22c55e : owner === "zerg" ? 0xef4444 : 0xf59e0b;
      baseBeacons[baseId].color.setHex(hex);
    },
    setPlayerTankPose(x: number, z: number, aimYaw: number, recoil = 0) {
      const y = getLostTempleMapHeight(x, z);
      playerTank.position.set(x, y, z);
      turretGroup.rotation.y = aimYaw;
      barrelMesh.position.z = -2.75 + recoil * 0.8;
    },
  };
}
