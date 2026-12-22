import * as THREE from "three";
import { loadArenaTexture } from "../arena/proArenaAssets";
import { DART_RINGS, SECTOR_ORDER, type DartHit } from "./dartScoring";

export const BOARD_Z = 0;
export const BOARD_CENTER_Y = 3.68;
export const BOARD_RADIUS = 2.25; // Commanding big-screen simulator dartboard (~13.2x official 170mm)
export const CATCH_RADIUS = BOARD_RADIUS * DART_RINGS.catchOuter; // ~2.98m

const SISAL_COLORS = {
  black: "#111317",
  cream: "#dfd2b4",
  red: "#b21a22",
  green: "#136e36",
  surround: "#111317",
};

type DartPinAnim = {
  group: THREE.Group;
  age: number;
  baseRotX: number;
  baseRotY: number;
};

export type ChampionshipDartboard = {
  group: THREE.Group;
  boardPlane: THREE.Mesh;
  boardCenter: THREE.Vector3;
  aimReticle: THREE.Group;
  setAimPoint: (localX: number, localY: number) => void;
  flashHit: (hit: DartHit) => void;
  placeDartPin: (localX: number, localY: number, slotIndex: number) => void;
  clearDartPins: () => void;
  update: (dt: number) => void;
  dispose: () => void;
};

function createSisalTextures(): {
  map: THREE.CanvasTexture | null;
  bumpMap: THREE.CanvasTexture | null;
} {
  if (typeof document === "undefined") return { map: null, bumpMap: null };

  const size = 2048;
  const cx = size * 0.5;
  const cy = size * 0.5;
  const maxR = size * 0.5;
  const scoreR = maxR / DART_RINGS.catchOuter;

  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d");

  const bumpCanvas = document.createElement("canvas");
  bumpCanvas.width = 1024;
  bumpCanvas.height = 1024;
  const bctx = bumpCanvas.getContext("2d");

  if (!ctx || !bctx) return { map: null, bumpMap: null };

  // Matte black EVA catch surround
  ctx.fillStyle = SISAL_COLORS.surround;
  ctx.fillRect(0, 0, size, size);

  const grad = typeof ctx.createRadialGradient === "function"
    ? ctx.createRadialGradient(cx, cy, scoreR * 0.99, cx, cy, maxR)
    : null;
  if (grad && typeof grad.addColorStop === "function") {
    grad.addColorStop(0, "#0b0d10");
    grad.addColorStop(0.12, "#15181e");
    grad.addColorStop(0.88, "#12151a");
    grad.addColorStop(1, "#090b0e");
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(cx, cy, maxR, 0, Math.PI * 2);
    ctx.fill();
  }

  const sectorStep = (Math.PI * 2) / 20;

  for (let i = 0; i < 20; i++) {
    const centerAngle = -Math.PI / 2 + i * sectorStep;
    const a0 = centerAngle - sectorStep * 0.5;
    const a1 = centerAngle + sectorStep * 0.5;
    const isEven = i % 2 === 0;
    const singleColor = isEven ? SISAL_COLORS.black : SISAL_COLORS.cream;
    const ringColor = isEven ? SISAL_COLORS.red : SISAL_COLORS.green;

    const fillWedge = (rInner: number, rOuter: number, color: string) => {
      ctx.beginPath();
      ctx.arc(cx, cy, rOuter, a0, a1, false);
      ctx.arc(cx, cy, rInner, a1, a0, true);
      ctx.closePath();
      ctx.fillStyle = color;
      ctx.fill();
    };

    fillWedge(scoreR * DART_RINGS.outerBull, scoreR * DART_RINGS.tripleInner, singleColor);
    fillWedge(scoreR * DART_RINGS.tripleInner, scoreR * DART_RINGS.tripleOuter, ringColor);
    fillWedge(scoreR * DART_RINGS.tripleOuter, scoreR * DART_RINGS.doubleInner, singleColor);
    fillWedge(scoreR * DART_RINGS.doubleInner, scoreR * DART_RINGS.doubleOuter, ringColor);
  }

  // Outer bull (25)
  ctx.beginPath();
  ctx.arc(cx, cy, scoreR * DART_RINGS.outerBull, 0, Math.PI * 2);
  ctx.fillStyle = SISAL_COLORS.green;
  ctx.fill();

  // Inner bull (50)
  ctx.beginPath();
  ctx.arc(cx, cy, scoreR * DART_RINGS.innerBull, 0, Math.PI * 2);
  ctx.fillStyle = SISAL_COLORS.red;
  ctx.fill();

  // Fine sisal bristle grain
  let seed = 133742;
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };

  for (let i = 0; i < 42000; i++) {
    const rad = Math.sqrt(rand()) * scoreR * 1.01;
    const ang = rand() * Math.PI * 2;
    const px = cx + Math.cos(ang) * rad;
    const py = cy + Math.sin(ang) * rad;
    const bright = rand() > 0.5;
    ctx.fillStyle = bright ? "rgba(255,248,232,0.055)" : "rgba(0,0,0,0.085)";
    ctx.fillRect(px, py, 2, 2);
  }

  // Subtle compressed sisal biscuit seams
  ctx.strokeStyle = "rgba(0,0,0,0.09)";
  ctx.lineWidth = 1.4;
  for (let v = 0; v < 26; v++) {
    const a = rand() * Math.PI * 2;
    const r0 = scoreR * (0.15 + rand() * 0.65);
    const x0 = cx + Math.cos(a) * r0;
    const y0 = cy + Math.sin(a) * r0;
    ctx.beginPath();
    ctx.moveTo(x0, y0);
    ctx.quadraticCurveTo(
      x0 + (rand() - 0.5) * 180,
      y0 + (rand() - 0.5) * 180,
      x0 + (rand() - 0.5) * 260,
      y0 + (rand() - 0.5) * 260,
    );
    ctx.stroke();
  }

  // High-frequency sisal bump map
  bctx.fillStyle = "#808080";
  bctx.fillRect(0, 0, 1024, 1024);
  for (let i = 0; i < 36000; i++) {
    const x = Math.floor(rand() * 1024);
    const y = Math.floor(rand() * 1024);
    const v = 90 + Math.floor(rand() * 85);
    bctx.fillStyle = "rgb(" + v + "," + v + "," + v + ")";
    bctx.fillRect(x, y, 2, 2);
  }

  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 8;
  map.needsUpdate = true;

  const bumpMap = new THREE.CanvasTexture(bumpCanvas);
  bumpMap.anisotropy = 4;
  bumpMap.needsUpdate = true;

  return { map, bumpMap };
}

function createNumberRingTexture(): THREE.CanvasTexture | null {
  if (typeof document === "undefined") return null;
  const size = 2048;
  const cx = size * 0.5;
  const cy = size * 0.5;
  const maxR = size * 0.5;
  const numR = maxR * (1.98 / CATCH_RADIUS);

  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;

  ctx.clearRect(0, 0, size, size);
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.font = "800 108px 'SF Pro Display', 'Segoe UI', system-ui, sans-serif";

  const sectorStep = (Math.PI * 2) / 20;
  for (let i = 0; i < 20; i++) {
    const num = String(SECTOR_ORDER[i]);
    const angle = -Math.PI / 2 + i * sectorStep;
    const x = cx + Math.cos(angle) * numR;
    const y = cy + Math.sin(angle) * numR;

    ctx.lineWidth = 12;
    ctx.strokeStyle = "rgba(6, 8, 12, 0.94)";
    ctx.strokeText(num, x, y);

    ctx.fillStyle = "#f5f7fb";
    ctx.fillText(num, x, y);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  tex.needsUpdate = true;
  return tex;
}

function createDartPinMesh(slotIndex: number): THREE.Group {
  const pin = new THREE.Group();
  const flightColors = [0xdc2626, 0xeab308, 0x10b981];
  const accentColor = flightColors[slotIndex % flightColors.length];

  const steelMat = new THREE.MeshPhysicalMaterial({
    color: 0xdbe2ec,
    metalness: 0.95,
    roughness: 0.15,
  });
  const tungstenMat = new THREE.MeshPhysicalMaterial({
    color: 0x3b424d,
    metalness: 0.92,
    roughness: 0.24,
    clearcoat: 0.45,
  });
  const brassMat = new THREE.MeshPhysicalMaterial({
    color: 0xd4a44a,
    metalness: 0.9,
    roughness: 0.22,
  });
  const shaftMat = new THREE.MeshStandardMaterial({
    color: 0x161920,
    metalness: 0.5,
    roughness: 0.35,
  });
  const flightMat = new THREE.MeshPhysicalMaterial({
    color: accentColor,
    metalness: 0.18,
    roughness: 0.32,
    emissive: accentColor,
    emissiveIntensity: 0.24,
    side: THREE.DoubleSide,
  });

  const tip = new THREE.Mesh(new THREE.CylinderGeometry(0.011, 0.003, 0.14, 12), steelMat);
  tip.rotation.x = Math.PI / 2;
  tip.position.z = 0.05;
  pin.add(tip);

  const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.027, 0.38, 16), tungstenMat);
  barrel.rotation.x = Math.PI / 2;
  barrel.position.z = 0.28;
  barrel.castShadow = true;
  pin.add(barrel);

  for (const rz of [0.19, 0.28, 0.37]) {
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.0255, 0.0045, 8, 20), brassMat);
    ring.position.z = rz;
    pin.add(ring);
  }

  const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.013, 0.016, 0.26, 12), shaftMat);
  shaft.rotation.x = Math.PI / 2;
  shaft.position.z = 0.57;
  pin.add(shaft);

  const wingGeo = new THREE.PlaneGeometry(0.24, 0.28);
  const w1 = new THREE.Mesh(wingGeo, flightMat);
  w1.position.z = 0.74;
  w1.rotation.y = Math.PI / 2;
  pin.add(w1);

  const w2 = new THREE.Mesh(wingGeo, flightMat);
  w2.position.z = 0.74;
  w2.rotation.x = Math.PI / 2;
  pin.add(w2);

  const collar = new THREE.Mesh(
    new THREE.RingGeometry(0.034, 0.068, 24),
    new THREE.MeshBasicMaterial({
      color: accentColor,
      transparent: true,
      opacity: 0.9,
      side: THREE.DoubleSide,
    }),
  );
  collar.position.z = 0.026;
  pin.add(collar);

  return pin;
}

export function buildChampionshipDartboard(): ChampionshipDartboard {
  const group = new THREE.Group();
  const disposables: Array<{ dispose: () => void }> = [];
  const boardCenter = new THREE.Vector3(0, BOARD_CENTER_Y, BOARD_Z);

  const walnutTex = loadArenaTexture("/assets/arenas/walnut-cabinet-pro.webp", { repeatX: 2, repeatY: 2 });
  const loungeTex = loadArenaTexture("/assets/arenas/dart-lounge-backdrop.webp", { clamp: true });

  const walnutMat = new THREE.MeshStandardMaterial({
    map: walnutTex,
    color: 0xdfb188,
    roughness: 0.42,
    metalness: 0.06,
  });
  const darkWalnutMat = new THREE.MeshStandardMaterial({
    map: walnutTex,
    color: 0x9c7252,
    roughness: 0.48,
    metalness: 0.06,
  });
  const brassMat = new THREE.MeshPhysicalMaterial({
    color: 0xd6a64f,
    metalness: 0.92,
    roughness: 0.24,
    clearcoat: 0.4,
  });
  const chromeMat = new THREE.MeshPhysicalMaterial({
    color: 0xedf2f8,
    metalness: 0.94,
    roughness: 0.16,
    clearcoat: 0.6,
  });
  const matteBlackMat = new THREE.MeshStandardMaterial({
    color: 0x111318,
    roughness: 0.68,
    metalness: 0.24,
  });

  // 1. Architectural British-Nordic Lounge Backdrop & Floor
  const backWall = new THREE.Mesh(
    new THREE.PlaneGeometry(28, 14),
    new THREE.MeshStandardMaterial({
      map: loungeTex,
      emissiveMap: loungeTex,
      emissive: new THREE.Color(0x7c6246),
      emissiveIntensity: 0.52,
      color: 0xe6ddd0,
      roughness: 0.88,
      metalness: 0.04,
    }),
  );
  backWall.position.set(0, 5.0, -1.65);
  group.add(backWall);

  const sideWallMat = new THREE.MeshStandardMaterial({
    color: 0x110e0c,
    roughness: 0.9,
    metalness: 0.05,
  });
  const leftSide = new THREE.Mesh(new THREE.PlaneGeometry(24, 14), sideWallMat);
  leftSide.position.set(-13.8, 5.0, 8);
  leftSide.rotation.y = Math.PI / 2;
  group.add(leftSide);

  const rightSide = new THREE.Mesh(new THREE.PlaneGeometry(24, 14), sideWallMat);
  rightSide.position.set(13.8, 5.0, 8);
  rightSide.rotation.y = -Math.PI / 2;
  group.add(rightSide);

  const floorTex = loadArenaTexture("/assets/arenas/walnut-cabinet-pro.webp", { repeatX: 8, repeatY: 8 });
  const floor = new THREE.Mesh(
    new THREE.PlaneGeometry(32, 26),
    new THREE.MeshStandardMaterial({
      map: floorTex,
      color: 0x5c4230,
      roughness: 0.42,
      metalness: 0.08,
    }),
  );
  floor.rotation.x = -Math.PI / 2;
  floor.position.set(0, 0, 8);
  floor.receiveShadow = true;
  group.add(floor);

  // Foreground hitting mat & brass oche bar
  const matMesh = new THREE.Mesh(
    new THREE.BoxGeometry(2.6, 0.04, 1.8),
    new THREE.MeshStandardMaterial({ color: 0x193826, roughness: 0.92, metalness: 0.02 }),
  );
  matMesh.position.set(0, 0.02, 10.6);
  matMesh.receiveShadow = true;
  group.add(matMesh);

  const ocheBar = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.05, 0.07), brassMat);
  ocheBar.position.set(0, 0.03, 9.7);
  group.add(ocheBar);

  // 2. Handcrafted Dark Oiled Walnut Cabinet + Open Wing Doors
  const cabinetScale = BOARD_RADIUS / 1.7;
  const cabinet = new THREE.Group();
  cabinet.position.set(0, BOARD_CENTER_Y, BOARD_Z - 0.14);
  cabinet.scale.setScalar(cabinetScale);
  group.add(cabinet);

  const feltBack = new THREE.Mesh(
    new THREE.BoxGeometry(5.15, 5.15, 0.12),
    new THREE.MeshStandardMaterial({ color: 0x13161b, roughness: 0.94, metalness: 0.02 }),
  );
  feltBack.position.z = -0.18;
  feltBack.receiveShadow = true;
  cabinet.add(feltBack);

  const frameDepth = 0.46;
  const topFrame = new THREE.Mesh(new THREE.BoxGeometry(5.58, 0.28, frameDepth), walnutMat);
  topFrame.position.set(0, 2.71, 0);
  cabinet.add(topFrame);

  const crown = new THREE.Mesh(new THREE.BoxGeometry(5.84, 0.14, frameDepth + 0.14), darkWalnutMat);
  crown.position.set(0, 2.91, 0.05);
  cabinet.add(crown);

  const botFrame = new THREE.Mesh(new THREE.BoxGeometry(5.58, 0.28, frameDepth), walnutMat);
  botFrame.position.set(0, -2.71, 0);
  cabinet.add(botFrame);

  const ledge = new THREE.Mesh(new THREE.BoxGeometry(5.76, 0.1, frameDepth + 0.18), darkWalnutMat);
  ledge.position.set(0, -2.88, 0.07);
  cabinet.add(ledge);

  const leftFrame = new THREE.Mesh(new THREE.BoxGeometry(0.26, 5.15, frameDepth), walnutMat);
  leftFrame.position.set(-2.66, 0, 0);
  cabinet.add(leftFrame);

  const rightFrame = new THREE.Mesh(new THREE.BoxGeometry(0.26, 5.15, frameDepth), walnutMat);
  rightFrame.position.set(2.66, 0, 0);
  cabinet.add(rightFrame);

  const brassTrimGeo = new THREE.BoxGeometry(5.2, 0.03, 0.04);
  const topTrim = new THREE.Mesh(brassTrimGeo, brassMat);
  topTrim.position.set(0, 2.56, 0.21);
  cabinet.add(topTrim);
  const botTrim = new THREE.Mesh(brassTrimGeo, brassMat);
  botTrim.position.set(0, -2.56, 0.21);
  cabinet.add(botTrim);

  for (const side of [-1, 1] as const) {
    const pivot = new THREE.Group();
    pivot.position.set(side * 2.79, 0, 0.2);
    pivot.rotation.y = side * -0.58;
    cabinet.add(pivot);

    const doorW = 2.45;
    const doorH = 5.42;
    const door = new THREE.Mesh(new THREE.BoxGeometry(doorW, doorH, 0.14), walnutMat);
    door.position.set(side * (doorW * 0.5), 0, 0);
    door.castShadow = true;
    door.receiveShadow = true;
    pivot.add(door);

    const slate = new THREE.Mesh(
      new THREE.BoxGeometry(doorW - 0.36, doorH - 0.56, 0.03),
      new THREE.MeshStandardMaterial({ color: 0x101318, roughness: 0.88, metalness: 0.04 }),
    );
    slate.position.set(side * (doorW * 0.5), 0, 0.072);
    pivot.add(slate);

    for (const dy of [1.85, -1.85]) {
      const bar = new THREE.Mesh(new THREE.BoxGeometry(doorW - 0.56, 0.028, 0.02), brassMat);
      bar.position.set(side * (doorW * 0.5), dy, 0.092);
      pivot.add(bar);
    }

    for (const hy of [1.75, -1.75]) {
      const hinge = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.34, 0.06), brassMat);
      hinge.position.set(side * 0.02, hy, 0.08);
      pivot.add(hinge);
    }
  }

  // 3. Regulation Bristle Sisal Dartboard + 3D Chrome Razor-Wire Spider
  const boardGroup = new THREE.Group();
  boardGroup.position.copy(boardCenter);
  group.add(boardGroup);

  const boardBody = new THREE.Mesh(
    new THREE.CylinderGeometry(CATCH_RADIUS, CATCH_RADIUS, 0.22, 72),
    matteBlackMat,
  );
  boardBody.rotation.x = Math.PI / 2;
  boardBody.position.z = -0.11;
  boardBody.castShadow = true;
  boardBody.receiveShadow = true;
  boardGroup.add(boardBody);

  const { map: sisalMap, bumpMap: sisalBump } = createSisalTextures();
  if (sisalMap) disposables.push(sisalMap);
  if (sisalBump) disposables.push(sisalBump);

  const faceMat = new THREE.MeshStandardMaterial({
    map: sisalMap,
    bumpMap: sisalBump,
    bumpScale: 0.018,
    roughness: 0.94,
    metalness: 0.01,
  });
  const boardPlane = new THREE.Mesh(new THREE.CircleGeometry(CATCH_RADIUS, 96), faceMat);
  boardPlane.position.z = 0.002;
  boardPlane.receiveShadow = true;
  boardGroup.add(boardPlane);

  const spiderGroup = new THREE.Group();
  spiderGroup.position.z = 0.012;
  boardGroup.add(spiderGroup);

  const ringRadii = [
    DART_RINGS.innerBull,
    DART_RINGS.outerBull,
    DART_RINGS.tripleInner,
    DART_RINGS.tripleOuter,
    DART_RINGS.doubleInner,
    DART_RINGS.doubleOuter,
  ];
  for (const rNorm of ringRadii) {
    const torus = new THREE.Mesh(
      new THREE.TorusGeometry(BOARD_RADIUS * rNorm, 0.0095, 10, 96),
      chromeMat,
    );
    spiderGroup.add(torus);
  }

  const radialLen = BOARD_RADIUS * (DART_RINGS.doubleOuter - DART_RINGS.outerBull);
  const radialMid = BOARD_RADIUS * (DART_RINGS.doubleOuter + DART_RINGS.outerBull) * 0.5;
  const radialGeo = new THREE.BoxGeometry(0.011, radialLen, 0.02);
  const sectorStep = (Math.PI * 2) / 20;
  for (let i = 0; i < 20; i++) {
    const wireAngle = sectorStep * 0.5 + i * sectorStep;
    const wire = new THREE.Mesh(radialGeo, chromeMat);
    wire.position.set(Math.sin(wireAngle) * radialMid, Math.cos(wireAngle) * radialMid, 0);
    wire.rotation.z = -wireAngle;
    spiderGroup.add(wire);
  }

  const numberWire = new THREE.Mesh(new THREE.TorusGeometry(BOARD_RADIUS * 1.165, 0.014, 10, 96), chromeMat);
  numberWire.position.z = 0.016;
  boardGroup.add(numberWire);

  const numTex = createNumberRingTexture();
  if (numTex) disposables.push(numTex);
  const numberPlane = new THREE.Mesh(
    new THREE.CircleGeometry(CATCH_RADIUS, 72),
    new THREE.MeshBasicMaterial({
      map: numTex,
      transparent: true,
      depthWrite: false,
    }),
  );
  numberPlane.position.z = 0.024;
  boardGroup.add(numberPlane);

  // 4. Illuminated Championship LED Surround Light Ring
  const ledRadius = CATCH_RADIUS + 0.19;
  const ledZ = 0.34;

  const ledHousing = new THREE.Mesh(
    new THREE.TorusGeometry(ledRadius, 0.075, 16, 96),
    matteBlackMat,
  );
  ledHousing.position.z = ledZ;
  boardGroup.add(ledHousing);

  const ledStrip = new THREE.Mesh(
    new THREE.TorusGeometry(ledRadius - 0.055, 0.026, 12, 96),
    new THREE.MeshStandardMaterial({
      color: 0xfff5e0,
      emissive: 0xffe8be,
      emissiveIntensity: 1.42,
      roughness: 0.2,
    }),
  );
  ledStrip.position.z = ledZ - 0.02;
  boardGroup.add(ledStrip);

  for (let i = 0; i < 4; i++) {
    const a = Math.PI / 4 + (i * Math.PI) / 2;
    const arm = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.44, 10), brassMat);
    arm.rotation.x = Math.PI / 2;
    arm.position.set(Math.cos(a) * (ledRadius - 0.04), Math.sin(a) * (ledRadius - 0.04), ledZ * 0.5);
    boardGroup.add(arm);
  }

  // 5. Hit-Segment Highlight Mesh & Subtle GSPro Aim Reticle
  const highlightMat = new THREE.MeshBasicMaterial({
    color: 0xffd166,
    transparent: true,
    opacity: 0,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  let highlightMesh: THREE.Mesh | null = null;
  let highlightAlpha = 0;

  const aimReticle = new THREE.Group();
  aimReticle.position.set(0, 0, 0.032);
  boardGroup.add(aimReticle);

  const reticleMat = new THREE.MeshBasicMaterial({
    color: 0xf6c967,
    transparent: true,
    opacity: 0.9,
    depthWrite: false,
  });
  const outerRet = new THREE.Mesh(new THREE.RingGeometry(0.088, 0.11, 36), reticleMat);
  aimReticle.add(outerRet);
  const centerDot = new THREE.Mesh(new THREE.CircleGeometry(0.018, 16), reticleMat);
  aimReticle.add(centerDot);
  for (const [rx, ry, rw, rh] of [
    [-0.15, 0, 0.075, 0.014],
    [0.15, 0, 0.075, 0.014],
    [0, -0.15, 0.014, 0.075],
    [0, 0.15, 0.014, 0.075],
  ] as const) {
    const tick = new THREE.Mesh(new THREE.PlaneGeometry(rw, rh), reticleMat);
    tick.position.set(rx, ry, 0);
    aimReticle.add(tick);
  }

  // 6. Embedded 3D Dart Pins (current visit)
  const pinsGroup = new THREE.Group();
  boardGroup.add(pinsGroup);
  const activePins: DartPinAnim[] = [];

  const clearDartPins = () => {
    while (pinsGroup.children.length > 0) {
      pinsGroup.remove(pinsGroup.children[0]);
    }
    activePins.length = 0;
  };

  const placeDartPin = (localX: number, localY: number, slotIndex: number) => {
    const pin = createDartPinMesh(slotIndex);
    pin.position.set(localX, localY, 0.008);
    const baseRotX = -0.14 + (slotIndex - 1) * 0.025;
    const baseRotY = (localX / BOARD_RADIUS) * -0.06;
    pin.rotation.set(baseRotX, baseRotY, 0);
    pinsGroup.add(pin);
    activePins.push({ group: pin, age: 0, baseRotX, baseRotY });
  };

  const flashHit = (hit: DartHit) => {
    if (highlightMesh) {
      boardGroup.remove(highlightMesh);
      highlightMesh.geometry.dispose();
      highlightMesh = null;
    }
    if (hit.ring === "miss") return;

    let geo: THREE.BufferGeometry;
    if (hit.ring === "inner-bull") {
      geo = new THREE.CircleGeometry(BOARD_RADIUS * DART_RINGS.innerBull, 32);
      highlightMat.color.setHex(0xffd75e);
    } else if (hit.ring === "outer-bull") {
      geo = new THREE.RingGeometry(
        BOARD_RADIUS * DART_RINGS.innerBull,
        BOARD_RADIUS * DART_RINGS.outerBull,
        36,
      );
      highlightMat.color.setHex(0x4ade80);
    } else {
      const idx = SECTOR_ORDER.indexOf(hit.segment as (typeof SECTOR_ORDER)[number]);
      if (idx < 0) return;
      const centerTheta = Math.PI / 2 - idx * sectorStep;
      const thetaStart = centerTheta - sectorStep * 0.5;
      let rIn: number;
      let rOut: number;
      if (hit.ring === "triple") {
        rIn = BOARD_RADIUS * DART_RINGS.tripleInner;
        rOut = BOARD_RADIUS * DART_RINGS.tripleOuter;
        highlightMat.color.setHex(0xffd75e);
      } else if (hit.ring === "double") {
        rIn = BOARD_RADIUS * DART_RINGS.doubleInner;
        rOut = BOARD_RADIUS * DART_RINGS.doubleOuter;
        highlightMat.color.setHex(0x38bdf8);
      } else {
        const isInnerSingle = hit.radiusRatio < DART_RINGS.tripleInner;
        rIn = BOARD_RADIUS * (isInnerSingle ? DART_RINGS.outerBull : DART_RINGS.tripleOuter);
        rOut = BOARD_RADIUS * (isInnerSingle ? DART_RINGS.tripleInner : DART_RINGS.doubleInner);
        highlightMat.color.setHex(0xf8fafc);
      }
      geo = new THREE.RingGeometry(rIn, rOut, 16, 1, thetaStart, sectorStep);
    }

    highlightMesh = new THREE.Mesh(geo, highlightMat);
    highlightMesh.position.z = 0.018;
    boardGroup.add(highlightMesh);
    highlightAlpha = 0.65;
    highlightMat.opacity = highlightAlpha;
  };

  let clock = 0;

  return {
    group,
    boardPlane,
    boardCenter,
    aimReticle,
    setAimPoint: (localX: number, localY: number) => {
      aimReticle.position.set(localX, localY, 0.032);
    },
    flashHit,
    placeDartPin,
    clearDartPins,
    update: (dt: number) => {
      clock += dt;
      const pulse = 1 + Math.sin(clock * 3.4) * 0.045;
      aimReticle.scale.setScalar(pulse);

      if (highlightAlpha > 0) {
        highlightAlpha = Math.max(0, highlightAlpha - dt * 0.45);
        highlightMat.opacity = highlightAlpha;
      }

      for (const p of activePins) {
        p.age += dt;
        if (p.age < 0.45) {
          const decay = Math.exp(-p.age * 11);
          const osc = Math.sin(p.age * 46) * 0.09 * decay;
          p.group.rotation.x = p.baseRotX + osc;
          p.group.rotation.y = p.baseRotY + osc * 0.4;
        } else {
          p.group.rotation.x = p.baseRotX;
          p.group.rotation.y = p.baseRotY;
        }
      }
    },
    dispose: () => {
      for (const d of disposables) d.dispose();
      if (highlightMesh) highlightMesh.geometry.dispose();
    },
  };
}
