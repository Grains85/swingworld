import * as THREE from "three";
import { createHorizonCylinder, loadArenaTexture } from "../arena/proArenaAssets";
import { getBrushedMetalTextures, getConcreteTextures } from "../shared/proceduralTextures";

export const BASE_ELEVATION = 5.0;
export const RANGE_PLATFORM_POS = new THREE.Vector3(0, 18.0, 22.0);
export const RAMP_TOP_Z = -14.0;
export const RAMP_BOTTOM_Z = -36.0;
export const RAMP_HALF_WIDTH = 7.4;

export const DISTANCE_RINGS = [30, 50, 75, 100, 130, 160] as const;

function clamp(v: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, v));
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = clamp((x - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

/**
 * Deterministic Lost Temple heightfield:
 * - High-ground Terran main base around tee (z >= -14, |x| <= 26): y = 5.0 m
 * - Classic stepped chokepoint ramp (z in [-36, -14], |x| <= 7.4): smooth slope 5.0 -> 0.0 m
 * - Flanking cliff walls beside the ramp (z in [-34, -14], |x| > 8.5): steep temple rock
 * - Natural Expansion & Jungle Temple ruins (z in [-185, -36]): undulating mossy basin ~0..0.7 m
 * - Flanking jungle canyon walls (|x| > 44): rising up to 11 m
 */
export function getLostTempleHeight(x: number, z: number): number {
  if (z >= RAMP_TOP_Z) {
    const outerCliff = smoothstep(26, 38, Math.abs(x)) * 4.5;
    const backRise = smoothstep(14, 28, z) * 3.5;
    return BASE_ELEVATION + outerCliff + backRise;
  }

  if (z > RAMP_BOTTOM_Z) {
    const rampT = smoothstep(RAMP_BOTTOM_Z, RAMP_TOP_Z, z);
    const inRamp = 1 - smoothstep(RAMP_HALF_WIDTH - 0.8, RAMP_HALF_WIDTH + 3.2, Math.abs(x));
    const cliffT = smoothstep(-25, -15.5, z);
    const cliffH = cliffT * BASE_ELEVATION + (1 - inRamp) * smoothstep(10, 26, Math.abs(x)) * 2.2 * cliffT;
    const rampH = rampT * BASE_ELEVATION;
    const base = rampH * inRamp + cliffH * (1 - inRamp);
    const canyon = smoothstep(42, 62, Math.abs(x)) * 9.0;
    return base + canyon;
  }

  const undul =
    Math.sin(x * 0.065) * Math.cos(z * 0.055) * 0.32 +
    Math.sin(x * 0.14 + z * 0.09) * 0.14;
  const hatchDist = Math.hypot(x, z + 162);
  const hatchMound = (1 - smoothstep(6, 22, hatchDist)) * 1.8;
  const canyon = smoothstep(44, 66, Math.abs(x)) * 11.5;
  const farWall = smoothstep(-174, -196, z) * 10.0;
  return Math.max(0, 0.25 + undul) + hatchMound + canyon + farWall;
}

export type SiegeTankRig = {
  root: THREE.Group;
  turret: THREE.Group;
  barrelPivot: THREE.Group;
  barrelRecoil: THREE.Group;
  muzzlePoint: THREE.Object3D;
  muzzleFlash: THREE.Mesh;
  muzzleLight: THREE.PointLight;
  recoil: number;
  flashTime: number;
};

export type LostTempleWorldHandle = {
  group: THREE.Group;
  terrainMesh: THREE.Mesh;
  rangeGroup: THREE.Group;
  radarDish: THREE.Object3D;
  siegeTank: SiegeTankRig;
  rangeTank: SiegeTankRig;
  bunkerFlashes: THREE.Mesh[];
  bunkerLights: THREE.PointLight[];
  commandHpFill: THREE.Mesh;
  commandHpMat: THREE.MeshBasicMaterial;
  shieldMesh: THREE.Mesh;
  shieldMat: THREE.MeshBasicMaterial;
  creepMat: THREE.MeshStandardMaterial;
  hatcheryGroup: THREE.Group;
  vespenePos: THREE.Vector3;
  mineralLight: THREE.PointLight;
  setRangeOverlayVisible(visible: boolean): void;
  update(dt: number, elapsed: number, aimYaw: number, baseHpRatio: number): void;
  triggerTankFire(useRangeTank?: boolean): void;
  triggerBunkerFire(): void;
  dispose(): void;
};

function makeBadgeTexture(text: string, accent: string): THREE.CanvasTexture | null {
  if (typeof document === "undefined") return null;
  const canvas = document.createElement("canvas");
  canvas.width = 256;
  canvas.height = 96;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;

  ctx.clearRect(0, 0, 256, 96);
  ctx.fillStyle = "rgba(8, 18, 30, 0.84)";
  ctx.strokeStyle = accent;
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.roundRect(8, 10, 240, 76, 12);
  ctx.fill();
  ctx.stroke();

  ctx.font = "900 44px system-ui, -apple-system, sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillStyle = accent;
  ctx.fillText(text, 128, 50);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeSkyDome(): THREE.Mesh {
  const geo = new THREE.SphereGeometry(340, 28, 18);
  const pos = geo.attributes.position as THREE.BufferAttribute;
  const colors = new Float32Array(pos.count * 3);
  const cZenith = new THREE.Color(0x090d1f);
  const cMid = new THREE.Color(0x1f193b);
  const cHorizon = new THREE.Color(0x6e3552);
  const cGlow = new THREE.Color(0xd96e43);
  const tmp = new THREE.Color();

  for (let i = 0; i < pos.count; i++) {
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const h = clamp(y / 340, -0.1, 1);
    if (h < 0.16) {
      tmp.copy(cHorizon).lerp(cMid, clamp(h / 0.16, 0, 1));
    } else {
      tmp.copy(cMid).lerp(cZenith, clamp((h - 0.16) / 0.65, 0, 1));
    }
    const horizonGlow = Math.max(0, -z / 340) * Math.exp(-Math.abs(h - 0.04) * 14);
    tmp.lerp(cGlow, clamp(horizonGlow * 0.65, 0, 0.7));
    colors[i * 3] = tmp.r;
    colors[i * 3 + 1] = tmp.g;
    colors[i * 3 + 2] = tmp.b;
  }
  geo.setAttribute("color", new THREE.BufferAttribute(colors, 3));
  const mat = new THREE.MeshBasicMaterial({
    vertexColors: true,
    side: THREE.BackSide,
    fog: false,
    depthWrite: false,
  });
  return new THREE.Mesh(geo, mat);
}

function buildAlienSkyBodies(parent: THREE.Group): void {
  const alienHorizon = createHorizonCylinder({
    url: "/assets/arenas/lost-temple-horizon.webp",
    radius: 215,
    height: 124,
    bottomY: -14,
    centerZ: -55,
    repeatX: 2,
    fallbackColor: 0x161a30,
    fog: false,
  });
  parent.add(alienHorizon);
}

function buildTerrainMesh(): THREE.Mesh {
  const width = 156;
  const depth = 236;
  const segX = 96;
  const segZ = 148;
  const geo = new THREE.PlaneGeometry(width, depth, segX, segZ);
  geo.rotateX(-Math.PI / 2);
  geo.translate(0, 0, -86);

  const pos = geo.attributes.position as THREE.BufferAttribute;
  const colors = new Float32Array(pos.count * 3);

  const cBaseMetal = new THREE.Color(0x4b5868);
  const cRampStone = new THREE.Color(0x7c7468);
  const cCliffRock = new THREE.Color(0x4a433d);
  const cJungleGrass = new THREE.Color(0x2f4d35);
  const cTempleDirt = new THREE.Color(0x52483b);
  const cCreep = new THREE.Color(0x4b1d5c);
  const tmp = new THREE.Color();

  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const z = pos.getZ(i);
    const y = getLostTempleHeight(x, z);
    pos.setY(i, y);

    if (z >= RAMP_TOP_Z - 0.5 && Math.abs(x) < 25) {
      tmp.copy(cBaseMetal);
      const tile = (Math.floor(x / 4) + Math.floor(z / 4)) & 1;
      if (tile) tmp.multiplyScalar(0.92);
    } else if (z > RAMP_BOTTOM_Z && Math.abs(x) <= RAMP_HALF_WIDTH + 1.2) {
      tmp.copy(cRampStone);
      const step = Math.floor((z - RAMP_BOTTOM_Z) / 2.2) & 1;
      if (step) tmp.multiplyScalar(0.9);
    } else if (y > 2.4 && z < RAMP_TOP_Z) {
      tmp.copy(cCliffRock);
    } else {
      const centerPath = 1 - smoothstep(4, 24, Math.abs(x));
      tmp.copy(cJungleGrass).lerp(cTempleDirt, centerPath * 0.65);
      const creepNoise = Math.sin(x * 0.17) * 8 + Math.cos(z * 0.13) * 6;
      const creepAmt = smoothstep(-92, -138, z + creepNoise) * (1 - smoothstep(18, 42, Math.abs(x)));
      tmp.lerp(cCreep, creepAmt * 0.85);
    }

    colors[i * 3] = tmp.r;
    colors[i * 3 + 1] = tmp.g;
    colors[i * 3 + 2] = tmp.b;
  }

  geo.setAttribute("color", new THREE.BufferAttribute(colors, 3));
  geo.computeVertexNormals();

  const concrete = getConcreteTextures();
  if (concrete) {
    concrete.map.repeat.set(16, 24);
    concrete.roughnessMap?.repeat.set(16, 24);
    concrete.bumpMap?.repeat.set(16, 24);
  }

  const proGround = loadArenaTexture("/assets/arenas/lost-temple-ground-pro.webp", { repeatX: 16, repeatY: 24 });
  if (proGround) {
    // Lift vertex color luminance slightly so multiplying with the detailed photorealistic stone/moss map stays vivid
    for (let i = 0; i < colors.length; i++) {
      colors[i] = Math.min(1, colors[i] * 1.38 + 0.14);
    }
    (geo.attributes.color as THREE.BufferAttribute).needsUpdate = true;
  }

  const mat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    ...(proGround ? { map: proGround } : {}),
    roughness: 0.82,
    metalness: 0.1,
    bumpMap: concrete?.bumpMap ?? null,
    bumpScale: 0.09,
    envMapIntensity: 0.9,
  });

  const mesh = new THREE.Mesh(geo, mat);
  mesh.receiveShadow = true;
  mesh.name = "lost-temple-terrain";
  return mesh;
}

function buildCommandCenter(
  metalMat: THREE.MeshStandardMaterial,
  darkSteelMat: THREE.MeshStandardMaterial,
  glowCyanMat: THREE.MeshBasicMaterial,
): {
  group: THREE.Group;
  radarDish: THREE.Object3D;
  hpFill: THREE.Mesh;
  hpMat: THREE.MeshBasicMaterial;
} {
  const group = new THREE.Group();
  const base = new THREE.Mesh(new THREE.CylinderGeometry(4.4, 5.1, 2.2, 8), darkSteelMat);
  base.position.y = 1.1;
  base.castShadow = true;
  base.receiveShadow = true;
  group.add(base);

  const upper = new THREE.Mesh(new THREE.CylinderGeometry(3.2, 4.1, 1.8, 8), metalMat);
  upper.position.y = 3.0;
  upper.castShadow = true;
  upper.receiveShadow = true;
  group.add(upper);

  const visor = new THREE.Mesh(new THREE.CylinderGeometry(3.32, 3.38, 0.34, 8), glowCyanMat);
  visor.position.y = 3.15;
  group.add(visor);

  const bay = new THREE.Mesh(new THREE.BoxGeometry(2.2, 1.8, 1.2), darkSteelMat);
  bay.position.set(0, 0.9, 4.2);
  group.add(bay);

  const radarTower = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.45, 1.6, 8), darkSteelMat);
  radarTower.position.set(-1.1, 4.5, -0.6);
  group.add(radarTower);

  const radarDish = new THREE.Group();
  radarDish.position.set(-1.1, 5.35, -0.6);
  const dish = new THREE.Mesh(
    new THREE.CylinderGeometry(1.15, 0.25, 0.38, 12, 1, true),
    metalMat,
  );
  dish.rotation.z = Math.PI * 0.32;
  radarDish.add(dish);
  const beacon = new THREE.Mesh(new THREE.SphereGeometry(0.18, 10, 8), glowCyanMat);
  beacon.position.set(0.35, 0.25, 0);
  radarDish.add(beacon);
  group.add(radarDish);

  const hpBg = new THREE.Mesh(
    new THREE.PlaneGeometry(5.2, 0.48),
    new THREE.MeshBasicMaterial({ color: 0x09111c, side: THREE.DoubleSide }),
  );
  hpBg.position.set(0, 6.7, 0);
  group.add(hpBg);

  const hpMat = new THREE.MeshBasicMaterial({ color: 0x22c55e, side: THREE.DoubleSide });
  const hpFill = new THREE.Mesh(new THREE.PlaneGeometry(4.9, 0.32), hpMat);
  hpFill.position.set(0, 6.7, 0.04);
  group.add(hpFill);

  return { group, radarDish, hpFill, hpMat };
}

function buildBunker(
  metalMat: THREE.MeshStandardMaterial,
  darkSteelMat: THREE.MeshStandardMaterial,
): { group: THREE.Group; flash: THREE.Mesh; light: THREE.PointLight } {
  const group = new THREE.Group();
  const body = new THREE.Mesh(new THREE.CylinderGeometry(2.1, 2.55, 1.85, 6), darkSteelMat);
  body.position.y = 0.92;
  body.castShadow = true;
  body.receiveShadow = true;
  group.add(body);

  const roof = new THREE.Mesh(new THREE.CylinderGeometry(1.65, 2.15, 0.55, 6), metalMat);
  roof.position.y = 2.05;
  roof.castShadow = true;
  group.add(roof);

  const slit = new THREE.Mesh(
    new THREE.BoxGeometry(2.0, 0.24, 0.3),
    new THREE.MeshBasicMaterial({ color: 0x38bdf8 }),
  );
  slit.position.set(0, 1.25, -2.05);
  group.add(slit);

  for (const bx of [-0.55, 0.55]) {
    const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 0.9, 8), metalMat);
    barrel.rotation.x = Math.PI / 2;
    barrel.position.set(bx, 1.25, -2.45);
    group.add(barrel);
  }

  const flash = new THREE.Mesh(
    new THREE.SphereGeometry(0.65, 10, 8),
    new THREE.MeshBasicMaterial({ color: 0xffd166, transparent: true, opacity: 0.9 }),
  );
  flash.position.set(0, 1.25, -2.95);
  flash.visible = false;
  group.add(flash);

  const light = new THREE.PointLight(0xffb703, 0, 14);
  light.position.set(0, 1.4, -3.1);
  group.add(light);

  return { group, flash, light };
}

function buildSiegeTank(
  metalMat: THREE.MeshStandardMaterial,
  darkSteelMat: THREE.MeshStandardMaterial,
): SiegeTankRig {
  const root = new THREE.Group();
  const oliveMat = new THREE.MeshStandardMaterial({
    color: 0x4b5c4d,
    metalness: 0.55,
    roughness: 0.42,
  });
  const hazardMat = new THREE.MeshStandardMaterial({
    color: 0xeab308,
    metalness: 0.35,
    roughness: 0.45,
  });

  const hull = new THREE.Mesh(new THREE.BoxGeometry(2.7, 0.95, 3.6), oliveMat);
  hull.position.y = 0.72;
  hull.castShadow = true;
  hull.receiveShadow = true;
  root.add(hull);

  for (const sx of [-1.45, 1.45]) {
    const tread = new THREE.Mesh(new THREE.BoxGeometry(0.65, 0.8, 3.9), darkSteelMat);
    tread.position.set(sx, 0.42, 0);
    tread.castShadow = true;
    root.add(tread);

    for (const sz of [-1.4, 1.4]) {
      const leg = new THREE.Mesh(new THREE.BoxGeometry(0.85, 0.32, 0.55), hazardMat);
      leg.position.set(sx + Math.sign(sx) * 0.55, 0.16, sz);
      root.add(leg);
    }
  }

  const turret = new THREE.Group();
  turret.position.set(0, 1.38, 0.1);
  root.add(turret);

  const turretBody = new THREE.Mesh(new THREE.BoxGeometry(2.15, 0.82, 2.55), oliveMat);
  turretBody.castShadow = true;
  turret.add(turretBody);

  const cockpit = new THREE.Mesh(
    new THREE.BoxGeometry(1.1, 0.25, 0.3),
    new THREE.MeshBasicMaterial({ color: 0x38bdf8 }),
  );
  cockpit.position.set(0, 0.12, -1.24);
  turret.add(cockpit);

  const barrelPivot = new THREE.Group();
  barrelPivot.position.set(0, 0.18, -0.75);
  barrelPivot.rotation.x = 0.38;
  turret.add(barrelPivot);

  const barrelRecoil = new THREE.Group();
  barrelPivot.add(barrelRecoil);

  const breech = new THREE.Mesh(new THREE.BoxGeometry(0.85, 0.62, 1.4), darkSteelMat);
  breech.position.z = -0.7;
  barrelRecoil.add(breech);

  const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.26, 3.6, 12), metalMat);
  barrel.rotation.x = Math.PI / 2;
  barrel.position.z = -2.6;
  barrel.castShadow = true;
  barrelRecoil.add(barrel);

  const muzzleBrake = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.26, 0.55, 10), darkSteelMat);
  muzzleBrake.rotation.x = Math.PI / 2;
  muzzleBrake.position.z = -4.45;
  barrelRecoil.add(muzzleBrake);

  const muzzlePoint = new THREE.Object3D();
  muzzlePoint.position.set(0, 0, -4.8);
  barrelRecoil.add(muzzlePoint);

  const muzzleFlash = new THREE.Mesh(
    new THREE.SphereGeometry(0.95, 12, 10),
    new THREE.MeshBasicMaterial({ color: 0xffae34, transparent: true, opacity: 0.92 }),
  );
  muzzleFlash.position.set(0, 0, -4.95);
  muzzleFlash.visible = false;
  barrelRecoil.add(muzzleFlash);

  const muzzleLight = new THREE.PointLight(0xff922b, 0, 22);
  muzzleLight.position.set(0, 0.3, -5.0);
  barrelRecoil.add(muzzleLight);

  return {
    root,
    turret,
    barrelPivot,
    barrelRecoil,
    muzzlePoint,
    muzzleFlash,
    muzzleLight,
    recoil: 0,
    flashTime: 0,
  };
}

function buildDistanceMarkers(parent: THREE.Group): void {
  const colors = ["#38bdf8", "#38bdf8", "#22d3ee", "#facc15", "#fb923c", "#f87171"];

  DISTANCE_RINGS.forEach((dist, idx) => {
    const colorHex = colors[idx] ?? "#38bdf8";
    const threeColor = new THREE.Color(colorHex);

    const pts: THREE.Vector3[] = [];
    const span = dist <= 50 ? 0.42 : 0.48;
    const steps = 36;
    for (let i = 0; i <= steps; i++) {
      const a = -span + (i / steps) * (span * 2);
      const x = Math.sin(a) * dist;
      const z = -Math.cos(a) * dist;
      const y = getLostTempleHeight(x, z) + 0.16;
      pts.push(new THREE.Vector3(x, y, z));
    }
    const lineGeo = new THREE.BufferGeometry().setFromPoints(pts);
    const lineMat = new THREE.LineBasicMaterial({
      color: threeColor,
      transparent: true,
      opacity: 0.65,
    });
    parent.add(new THREE.Line(lineGeo, lineMat));

    const tex = makeBadgeTexture(String(dist) + " m", colorHex);
    if (tex) {
      const badgeMat = new THREE.SpriteMaterial({
        map: tex,
        transparent: true,
        depthWrite: false,
      });
      const scaleW = dist < 60 ? 5.2 : dist < 110 ? 7.0 : 9.2;
      const scaleH = scaleW * (96 / 256);
      for (const side of [-1, 1]) {
        const angle = side * (span * 0.85);
        const bx = Math.sin(angle) * dist;
        const bz = -Math.cos(angle) * dist;
        const by = getLostTempleHeight(bx, bz) + 2.2 + dist * 0.012;
        const sprite = new THREE.Sprite(badgeMat);
        sprite.position.set(bx, by, bz);
        sprite.scale.set(scaleW, scaleH, 1);
        parent.add(sprite);
      }
    }
  });
}

function buildTempleRuinsAndJungle(parent: THREE.Group): void {
  const stoneMat = new THREE.MeshStandardMaterial({
    color: 0x7b7567,
    roughness: 0.9,
    metalness: 0.05,
  });
  const mossStoneMat = new THREE.MeshStandardMaterial({
    color: 0x52644e,
    roughness: 0.92,
    metalness: 0.04,
  });
  const runeMat = new THREE.MeshBasicMaterial({ color: 0x38bdf8 });

  const archZ = [-62, -106, -142];
  for (const z of archZ) {
    const span = z === -62 ? 26 : 32;
    for (const side of [-1, 1]) {
      const px = side * span * 0.5;
      const py = getLostTempleHeight(px, z);
      const pillarH = 9.5 + (Math.abs(z) % 3);
      const pillar = new THREE.Mesh(new THREE.BoxGeometry(2.6, pillarH, 2.6), stoneMat);
      pillar.position.set(px, py + pillarH * 0.5, z);
      pillar.castShadow = true;
      pillar.receiveShadow = true;
      parent.add(pillar);

      const cap = new THREE.Mesh(new THREE.BoxGeometry(3.4, 0.9, 3.4), mossStoneMat);
      cap.position.set(px, py + pillarH + 0.4, z);
      parent.add(cap);

      const rune = new THREE.Mesh(new THREE.BoxGeometry(0.28, 3.2, 2.7), runeMat);
      rune.position.set(px, py + 4.4, z);
      parent.add(rune);
    }

    const lintelSide = z === -106 ? -1 : 1;
    const lx = lintelSide * (span * 0.5 - 4.2);
    const ly = getLostTempleHeight(lx, z) + 10.2;
    const lintel = new THREE.Mesh(new THREE.BoxGeometry(10.5, 1.5, 2.4), mossStoneMat);
    lintel.position.set(lx, ly, z);
    lintel.rotation.z = -lintelSide * 0.08;
    lintel.castShadow = true;
    parent.add(lintel);
  }

  const obeliskCoords: [number, number][] = [
    [-21, -44],
    [21, -44],
    [-30, -82],
    [30, -82],
    [-34, -124],
    [34, -124],
  ];
  for (const [ox, oz] of obeliskCoords) {
    const oy = getLostTempleHeight(ox, oz);
    const ob = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 1.5, 7.2, 4), stoneMat);
    ob.position.set(ox, oy + 3.4, oz);
    ob.rotation.y = Math.PI / 4;
    ob.castShadow = true;
    parent.add(ob);
  }

  const trunkMat = new THREE.MeshStandardMaterial({ color: 0x5c4632, roughness: 0.92 });
  const frondMat = new THREE.MeshStandardMaterial({ color: 0x2a5c34, roughness: 0.8 });
  const palmSpots: [number, number][] = [
    [-26, -32], [27, -32], [-34, -54], [35, -52],
    [-39, -76], [38, -74], [-40, -96], [41, -98],
    [-42, -118], [42, -120], [-38, -144], [39, -146],
    [-24, -16], [24, -16],
  ];
  for (const [px, pz] of palmSpots) {
    const py = getLostTempleHeight(px, pz);
    const palm = new THREE.Group();
    palm.position.set(px, py, pz);
    const h = 6.5 + ((Math.abs(px * 7 + pz) % 5) * 0.7);
    const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.45, h, 7), trunkMat);
    trunk.position.y = h * 0.5;
    trunk.rotation.z = (px > 0 ? -1 : 1) * 0.08;
    trunk.castShadow = true;
    palm.add(trunk);

    for (let f = 0; f < 6; f++) {
      const a = (f / 6) * Math.PI * 2;
      const frond = new THREE.Mesh(new THREE.ConeGeometry(0.85, 3.6, 4), frondMat);
      frond.position.set(Math.cos(a) * 1.3, h - 0.1, Math.sin(a) * 1.3);
      frond.rotation.z = Math.PI * 0.42;
      frond.rotation.y = -a;
      palm.add(frond);
    }
    parent.add(palm);
  }
}

function buildZergHatchery(parent: THREE.Group): {
  hatcheryGroup: THREE.Group;
  creepMat: THREE.MeshStandardMaterial;
} {
  const hatcheryGroup = new THREE.Group();
  const hz = -162;
  const hy = getLostTempleHeight(0, hz);
  hatcheryGroup.position.set(0, hy, hz);

  const carapaceMat = new THREE.MeshStandardMaterial({
    color: 0x4b1d52,
    roughness: 0.55,
    metalness: 0.18,
  });
  const bioGlowMat = new THREE.MeshStandardMaterial({
    color: 0xd946ef,
    emissive: 0xa21caf,
    emissiveIntensity: 0.85,
    roughness: 0.35,
  });

  const dome = new THREE.Mesh(new THREE.DodecahedronGeometry(8.5, 1), carapaceMat);
  dome.scale.set(1.35, 0.68, 1.15);
  dome.position.y = 3.2;
  dome.castShadow = true;
  hatcheryGroup.add(dome);

  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    const sac = new THREE.Mesh(new THREE.SphereGeometry(1.7, 12, 10), bioGlowMat);
    sac.position.set(Math.cos(a) * 7.2, 2.2, Math.sin(a) * 5.8);
    hatcheryGroup.add(sac);

    const spire = new THREE.Mesh(new THREE.ConeGeometry(1.2, 6.2, 6), carapaceMat);
    spire.position.set(Math.cos(a + 0.3) * 9.0, 3.0, Math.sin(a + 0.3) * 7.5);
    spire.rotation.z = -Math.cos(a) * 0.25;
    hatcheryGroup.add(spire);
  }

  const hiveLight = new THREE.PointLight(0xd946ef, 3.6, 55);
  hiveLight.position.set(0, 7.5, 6);
  hatcheryGroup.add(hiveLight);
  parent.add(hatcheryGroup);

  const creepMat = new THREE.MeshStandardMaterial({
    color: 0x581c87,
    emissive: 0x6b21a8,
    emissiveIntensity: 0.45,
    roughness: 0.4,
    metalness: 0.15,
    transparent: true,
    opacity: 0.78,
  });
  const creepSpots: [number, number, number][] = [
    [0, -152, 24],
    [-18, -138, 15],
    [18, -138, 15],
    [0, -124, 17],
    [-10, -108, 11],
    [12, -106, 11],
  ];
  for (const [cx, cz, r] of creepSpots) {
    const disc = new THREE.Mesh(new THREE.CircleGeometry(r, 20), creepMat);
    disc.rotation.x = -Math.PI / 2;
    disc.position.set(cx, getLostTempleHeight(cx, cz) + 0.08, cz);
    parent.add(disc);
  }

  return { hatcheryGroup, creepMat };
}

/**
 * Builds the Slagfälts-Range extras:
 * - Elevated Cliff Driving-Range Overlook Platform at (0, 18, 22)
 * - Protoss Nexus + Pylons on right flank (+30, -98)
 * - Terran Forward Outpost on left flank (-28, -92)
 */
function buildRangeExtras(
  metalMat: THREE.MeshStandardMaterial,
  darkSteelMat: THREE.MeshStandardMaterial,
): { rangeGroup: THREE.Group; rangeTank: SiegeTankRig } {
  const rangeGroup = new THREE.Group();
  rangeGroup.visible = false;

  // 1. Elevated Cliff Overlook Platform
  const plat = new THREE.Group();
  plat.position.copy(RANGE_PLATFORM_POS);

  const deck = new THREE.Mesh(new THREE.BoxGeometry(16, 1.0, 9), darkSteelMat);
  deck.position.set(0, -0.5, 0);
  deck.receiveShadow = true;
  plat.add(deck);

  // Structural support legs anchoring into the high-ground cliff below
  for (const sx of [-6.5, 6.5]) {
    const pillar = new THREE.Mesh(new THREE.CylinderGeometry(0.65, 0.9, 14, 8), darkSteelMat);
    pillar.position.set(sx, -7.5, 1.2);
    plat.add(pillar);
  }

  // Sleek cyan holographic range railing along front edge
  const railMat = new THREE.MeshBasicMaterial({ color: 0x38e8ff, transparent: true, opacity: 0.7 });
  const frontRail = new THREE.Mesh(new THREE.BoxGeometry(15.6, 0.12, 0.12), railMat);
  frontRail.position.set(0, 0.9, -4.3);
  plat.add(frontRail);
  for (const rx of [-7.6, -3.8, 3.8, 7.6]) {
    const post = new THREE.Mesh(new THREE.BoxGeometry(0.16, 1.0, 0.16), metalMat);
    post.position.set(rx, 0.45, -4.3);
    plat.add(post);
  }

  // Range Tee Pad
  const teeRing = new THREE.Mesh(
    new THREE.RingGeometry(1.3, 1.6, 24),
    new THREE.MeshBasicMaterial({ color: 0x22d3ee, side: THREE.DoubleSide }),
  );
  teeRing.rotation.x = -Math.PI / 2;
  teeRing.position.set(0, 0.04, 0);
  plat.add(teeRing);

  const rangeTank = buildSiegeTank(metalMat, darkSteelMat);
  rangeTank.root.position.set(4.8, 0, -1.5);
  rangeTank.barrelPivot.rotation.x = -0.14; // Aiming down over the battlefield!
  plat.add(rangeTank.root);

  rangeGroup.add(plat);

  // 2. Protoss Nexus & Pylons on right flank (+29, -98)
  const goldMat = new THREE.MeshStandardMaterial({
    color: 0xeab308,
    metalness: 0.78,
    roughness: 0.25,
  });
  const protoCyan = new THREE.MeshStandardMaterial({
    color: 0x38e8ff,
    emissive: 0x0ea5e9,
    emissiveIntensity: 1.2,
    roughness: 0.15,
  });
  const px = 29;
  const pz = -98;
  const py = getLostTempleHeight(px, pz);
  const nexus = new THREE.Group();
  nexus.position.set(px, py, pz);

  const pyramid = new THREE.Mesh(new THREE.ConeGeometry(6.8, 7.4, 4), goldMat);
  pyramid.position.y = 3.7;
  pyramid.rotation.y = Math.PI / 4;
  pyramid.castShadow = true;
  nexus.add(pyramid);

  const nexusCore = new THREE.Mesh(new THREE.OctahedronGeometry(2.1, 0), protoCyan);
  nexusCore.position.y = 8.4;
  nexus.add(nexusCore);

  const nexusLight = new THREE.PointLight(0x38bdf8, 3.2, 42);
  nexusLight.position.set(0, 9.0, 0);
  nexus.add(nexusLight);

  // Twin Protoss Pylons
  for (const [ox, oz] of [[-8.5, 6.5], [-6.5, -8.5]] as [number, number][]) {
    const pylon = new THREE.Mesh(new THREE.OctahedronGeometry(1.6, 0), protoCyan);
    pylon.scale.set(0.75, 1.9, 0.75);
    pylon.position.set(ox, 2.8, oz);
    nexus.add(pylon);
    const pylonRing = new THREE.Mesh(new THREE.TorusGeometry(1.8, 0.22, 8, 16), goldMat);
    pylonRing.rotation.x = Math.PI / 2;
    pylonRing.position.set(ox, 1.4, oz);
    nexus.add(pylonRing);
  }
  rangeGroup.add(nexus);

  // 3. Terran Forward Outpost on left flank (-29, -92)
  const tx = -29;
  const tz = -92;
  const ty = getLostTempleHeight(tx, tz);
  const terranOutpost = new THREE.Group();
  terranOutpost.position.set(tx, ty, tz);

  const tBase = new THREE.Mesh(new THREE.CylinderGeometry(4.2, 4.9, 2.6, 8), darkSteelMat);
  tBase.position.y = 1.3;
  tBase.castShadow = true;
  terranOutpost.add(tBase);

  const tTop = new THREE.Mesh(new THREE.CylinderGeometry(3.1, 3.8, 1.8, 8), metalMat);
  tTop.position.y = 3.5;
  terranOutpost.add(tTop);

  const tAccent = new THREE.Mesh(
    new THREE.CylinderGeometry(3.2, 3.25, 0.35, 8),
    new THREE.MeshBasicMaterial({ color: 0x3b82f6 }),
  );
  tAccent.position.y = 3.6;
  terranOutpost.add(tAccent);

  const tLight = new THREE.PointLight(0x60a5fa, 2.6, 36);
  tLight.position.set(0, 6.2, 0);
  terranOutpost.add(tLight);

  rangeGroup.add(terranOutpost);

  return { rangeGroup, rangeTank };
}

export function buildLostTempleWorld(scene: THREE.Scene): LostTempleWorldHandle {
  const group = new THREE.Group();
  scene.add(group);

  scene.fog = new THREE.FogExp2(0x1b1830, 0.0038);
  group.add(makeSkyDome());
  buildAlienSkyBodies(group);

  const hemi = new THREE.HemisphereLight(0x9ec5ff, 0x38283b, 0.98);
  group.add(hemi);

  const sun = new THREE.DirectionalLight(0xffdcb0, 2.35);
  sun.position.set(42, 68, -28);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.camera.near = 10;
  sun.shadow.camera.far = 260;
  sun.shadow.camera.left = -85;
  sun.shadow.camera.right = 85;
  sun.shadow.camera.top = 95;
  sun.shadow.camera.bottom = -130;
  sun.shadow.bias = -0.0005;
  group.add(sun);

  const rimLight = new THREE.DirectionalLight(0x60a5fa, 0.72);
  rimLight.position.set(-40, 26, 40);
  group.add(rimLight);

  const terrainMesh = buildTerrainMesh();
  group.add(terrainMesh);

  const metalTex = getBrushedMetalTextures();
  const metalMat = new THREE.MeshStandardMaterial({
    color: 0x94a3b8,
    metalness: 0.72,
    roughness: 0.34,
    map: metalTex?.map ?? null,
    roughnessMap: metalTex?.roughnessMap ?? null,
  });
  const darkSteelMat = new THREE.MeshStandardMaterial({
    color: 0x334155,
    metalness: 0.65,
    roughness: 0.44,
    map: metalTex?.map ?? null,
  });
  const glowCyanMat = new THREE.MeshBasicMaterial({ color: 0x38bdf8 });

  const cc = buildCommandCenter(metalMat, darkSteelMat, glowCyanMat);
  cc.group.position.set(-10.8, BASE_ELEVATION, -5.8);
  cc.group.rotation.y = 0.28;
  group.add(cc.group);

  const bunkerFlashes: THREE.Mesh[] = [];
  const bunkerLights: THREE.PointLight[] = [];
  for (const bx of [-7.8, 7.8]) {
    const b = buildBunker(metalMat, darkSteelMat);
    b.group.position.set(bx, BASE_ELEVATION, -13.4);
    b.group.rotation.y = bx < 0 ? -0.14 : 0.14;
    group.add(b.group);
    bunkerFlashes.push(b.flash);
    bunkerLights.push(b.light);
  }

  const shieldMat = new THREE.MeshBasicMaterial({
    color: 0x38e8ff,
    transparent: true,
    opacity: 0.16,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  const shieldMesh = new THREE.Mesh(new THREE.PlaneGeometry(13.2, 2.2), shieldMat);
  shieldMesh.position.set(0, BASE_ELEVATION + 1.15, -13.8);
  group.add(shieldMesh);

  for (const [sx, sz] of [[12.0, -3.5], [16.2, -7.8]] as [number, number][]) {
    const depot = new THREE.Group();
    const body = new THREE.Mesh(new THREE.BoxGeometry(3.8, 1.5, 3.2), darkSteelMat);
    body.position.y = 0.75;
    body.castShadow = true;
    depot.add(body);
    const roof = new THREE.Mesh(new THREE.BoxGeometry(3.2, 0.45, 2.6), metalMat);
    roof.position.y = 1.72;
    depot.add(roof);
    const strip = new THREE.Mesh(
      new THREE.BoxGeometry(3.85, 0.18, 0.35),
      new THREE.MeshBasicMaterial({ color: 0xfacc15 }),
    );
    strip.position.set(0, 1.1, -1.55);
    depot.add(strip);
    depot.position.set(sx, BASE_ELEVATION, sz);
    group.add(depot);
  }

  const crystalMat = new THREE.MeshStandardMaterial({
    color: 0x38e8ff,
    emissive: 0x0284c7,
    emissiveIntensity: 0.95,
    roughness: 0.18,
    metalness: 0.25,
  });
  const mineralCoords: [number, number][] = [
    [-16.2, 2.5], [-17.8, 0.2], [-18.4, -2.5], [-17.5, -5.2], [-16.0, -7.8],
  ];
  for (const [mx, mz] of mineralCoords) {
    for (let s = 0; s < 3; s++) {
      const shard = new THREE.Mesh(new THREE.ConeGeometry(0.45 + s * 0.1, 1.9 + s * 0.5, 5), crystalMat);
      shard.position.set(mx + (s - 1) * 0.55, BASE_ELEVATION + 0.9, mz + (s === 1 ? 0.35 : -0.25));
      shard.rotation.z = (s - 1) * 0.28;
      shard.rotation.x = (s - 1) * 0.16;
      group.add(shard);
    }
  }
  const mineralLight = new THREE.PointLight(0x38bdf8, 3.0, 26);
  mineralLight.position.set(-16.5, BASE_ELEVATION + 2.6, -2.4);
  group.add(mineralLight);

  const vespenePos = new THREE.Vector3(14.5, BASE_ELEVATION + 0.8, 2.2);
  const geyserBase = new THREE.Mesh(
    new THREE.CylinderGeometry(1.4, 2.3, 1.1, 9),
    new THREE.MeshStandardMaterial({ color: 0x3b3a36, roughness: 0.92 }),
  );
  geyserBase.position.set(vespenePos.x, BASE_ELEVATION + 0.55, vespenePos.z);
  group.add(geyserBase);
  const geyserCore = new THREE.Mesh(
    new THREE.CircleGeometry(1.1, 12),
    new THREE.MeshBasicMaterial({ color: 0x22c55e }),
  );
  geyserCore.rotation.x = -Math.PI / 2;
  geyserCore.position.set(vespenePos.x, BASE_ELEVATION + 1.12, vespenePos.z);
  group.add(geyserCore);
  const geyserLight = new THREE.PointLight(0x22c55e, 2.2, 16);
  geyserLight.position.set(vespenePos.x, BASE_ELEVATION + 2.4, vespenePos.z);
  group.add(geyserLight);

  const teePad = new THREE.Mesh(
    new THREE.CylinderGeometry(1.85, 2.1, 0.14, 16),
    darkSteelMat,
  );
  teePad.position.set(0, BASE_ELEVATION + 0.07, 0);
  teePad.receiveShadow = true;
  group.add(teePad);
  const teeRing = new THREE.Mesh(
    new THREE.RingGeometry(1.45, 1.72, 24),
    new THREE.MeshBasicMaterial({ color: 0x38e8ff, side: THREE.DoubleSide }),
  );
  teeRing.rotation.x = -Math.PI / 2;
  teeRing.position.set(0, BASE_ELEVATION + 0.15, 0);
  group.add(teeRing);

  const siegeTank = buildSiegeTank(metalMat, darkSteelMat);
  siegeTank.root.position.set(4.5, BASE_ELEVATION, -2.4);
  group.add(siegeTank.root);

  for (let rz = -16; rz >= -34; rz -= 4.5) {
    for (const side of [-1, 1]) {
      const rx = side * (RAMP_HALF_WIDTH + 0.4);
      const ry = getLostTempleHeight(rx, rz);
      const post = new THREE.Mesh(
        new THREE.CylinderGeometry(0.18, 0.24, 1.1, 6),
        darkSteelMat,
      );
      post.position.set(rx, ry + 0.55, rz);
      group.add(post);
      const lamp = new THREE.Mesh(
        new THREE.SphereGeometry(0.18, 8, 6),
        new THREE.MeshBasicMaterial({ color: 0xf59e0b }),
      );
      lamp.position.set(rx, ry + 1.18, rz);
      group.add(lamp);
    }
  }

  buildDistanceMarkers(group);
  buildTempleRuinsAndJungle(group);
  const { hatcheryGroup, creepMat } = buildZergHatchery(group);
  const { rangeGroup, rangeTank } = buildRangeExtras(metalMat, darkSteelMat);
  group.add(rangeGroup);

  let bunkerFlashTimer = 0;

  function updateTankRig(tank: SiegeTankRig, dt: number, aimYaw: number): void {
    const targetRot = -aimYaw;
    tank.turret.rotation.y += (targetRot - tank.turret.rotation.y) * Math.min(1, dt * 10);

    if (tank.recoil > 0.001) {
      tank.recoil = Math.max(0, tank.recoil - dt * 2.8);
      tank.barrelRecoil.position.z = tank.recoil * 1.15;
    } else {
      tank.barrelRecoil.position.z = 0;
    }

    if (tank.flashTime > 0) {
      tank.flashTime = Math.max(0, tank.flashTime - dt);
      const s = 0.6 + (tank.flashTime / 0.16) * 1.1;
      tank.muzzleFlash.visible = tank.flashTime > 0;
      tank.muzzleFlash.scale.setScalar(s);
      tank.muzzleLight.intensity = (tank.flashTime / 0.16) * 8.0;
    } else {
      tank.muzzleFlash.visible = false;
      tank.muzzleLight.intensity = 0;
    }
  }

  return {
    group,
    terrainMesh,
    rangeGroup,
    radarDish: cc.radarDish,
    siegeTank,
    rangeTank,
    bunkerFlashes,
    bunkerLights,
    commandHpFill: cc.hpFill,
    commandHpMat: cc.hpMat,
    shieldMesh,
    shieldMat,
    creepMat,
    hatcheryGroup,
    vespenePos,
    mineralLight,

    setRangeOverlayVisible(visible: boolean): void {
      rangeGroup.visible = visible;
    },

    update(dt: number, elapsed: number, aimYaw: number, baseHpRatio: number): void {
      cc.radarDish.rotation.y += dt * 1.45;
      updateTankRig(siegeTank, dt, aimYaw);
      updateTankRig(rangeTank, dt, aimYaw);

      if (bunkerFlashTimer > 0) {
        bunkerFlashTimer = Math.max(0, bunkerFlashTimer - dt);
        const active = bunkerFlashTimer > 0;
        for (const f of bunkerFlashes) {
          f.visible = active;
          if (active) f.scale.setScalar(0.7 + Math.random() * 0.6);
        }
        for (const l of bunkerLights) {
          l.intensity = active ? 5.5 : 0;
        }
      }

      const hpClamped = clamp(baseHpRatio, 0, 1);
      cc.hpFill.scale.x = Math.max(0.001, hpClamped);
      cc.hpFill.position.x = -(1 - hpClamped) * 2.45;
      if (hpClamped > 0.55) cc.hpMat.color.setHex(0x22c55e);
      else if (hpClamped > 0.28) cc.hpMat.color.setHex(0xf59e0b);
      else cc.hpMat.color.setHex(0xef4444);

      shieldMat.opacity = hpClamped > 0 ? 0.12 + Math.sin(elapsed * 3.5) * 0.05 : 0.0;
      shieldMat.color.setHex(hpClamped < 0.3 ? 0xef4444 : 0x38bdf8);
      creepMat.emissiveIntensity = 0.38 + Math.sin(elapsed * 2.1) * 0.14;
      hatcheryGroup.scale.y = 1 + Math.sin(elapsed * 2.4) * 0.03;
      mineralLight.intensity = 2.6 + Math.sin(elapsed * 3.0) * 0.45;
    },

    triggerTankFire(useRangeTank = false): void {
      const tank = useRangeTank ? rangeTank : siegeTank;
      tank.recoil = 1.0;
      tank.flashTime = 0.16;
    },

    triggerBunkerFire(): void {
      bunkerFlashTimer = 0.35;
    },

    dispose(): void {
      group.traverse((obj) => {
        if (obj instanceof THREE.Mesh) {
          obj.geometry?.dispose?.();
          if (Array.isArray(obj.material)) {
            obj.material.forEach((m) => m.dispose?.());
          } else {
            obj.material?.dispose?.();
          }
        }
      });
      scene.remove(group);
    },
  };
}

