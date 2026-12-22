import * as THREE from "three";
import { disposeObject3D } from "../../shared/golfBallMesh";
import type { BlockWorld } from "./worldBuilder";
import type { WorldTheme } from "./worlds";

const DISTANCE_MARKERS: readonly { dist: number; xOffset: number; accent: string; flagColor: number }[] = [
  { dist: 50, xOffset: 17, accent: "#e53935", flagColor: 0xe53935 },
  { dist: 100, xOffset: 35, accent: "#f8fafc", flagColor: 0xffffff },
  { dist: 150, xOffset: 38, accent: "#2196f3", flagColor: 0x2196f3 },
  { dist: 200, xOffset: 40, accent: "#ffb300", flagColor: 0xffc107 },
  { dist: 250, xOffset: 36, accent: "#ff7043", flagColor: 0xff7043 },
];

const TARGET_FLAGS: readonly { dist: number; x: number; color: number; ringColor: number }[] = [
  { dist: 50, x: 13, color: 0xe53935, ringColor: 0xff6b6b },
  { dist: 100, x: -14, color: 0xffffff, ringColor: 0xf1f5f9 },
  { dist: 150, x: 13, color: 0x29b6f6, ringColor: 0x4fc3f7 },
  { dist: 200, x: -21, color: 0xffca28, ringColor: 0xffd54f },
];

function makeSignMaterial(
  label: string,
  accentHex: string,
  subtitle?: string,
): THREE.MeshStandardMaterial {
  if (typeof document === "undefined") {
    return new THREE.MeshStandardMaterial({ color: 0x162231, roughness: 0.72, metalness: 0.08 });
  }
  const canvas = document.createElement("canvas");
  canvas.width = 512;
  canvas.height = 256;
  const ctx = canvas.getContext("2d");
  if (!ctx) {
    return new THREE.MeshStandardMaterial({ color: 0x162231, roughness: 0.72, metalness: 0.08 });
  }

  // Dark slate board with crisp border & color-coded top bar
  ctx.fillStyle = "#101b29";
  ctx.fillRect(0, 0, 512, 256);

  ctx.fillStyle = accentHex;
  ctx.fillRect(0, 0, 512, 34);

  ctx.strokeStyle = "rgba(255,255,255,0.85)";
  ctx.lineWidth = 10;
  ctx.strokeRect(10, 10, 492, 236);

  ctx.fillStyle = "#ffffff";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  if (subtitle) {
    ctx.font = "900 72px system-ui, -apple-system, BlinkMacSystemFont, sans-serif";
    ctx.fillText(label, 256, 114);
    ctx.fillStyle = "#cfe8ff";
    ctx.font = "700 34px system-ui, -apple-system, BlinkMacSystemFont, sans-serif";
    ctx.fillText(subtitle, 256, 192);
  } else {
    ctx.font = "900 128px system-ui, -apple-system, BlinkMacSystemFont, sans-serif";
    ctx.fillText(label, 256, 148);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return new THREE.MeshStandardMaterial({
    map: tex,
    roughness: 0.55,
    metalness: 0.05,
  });
}

function addHittingMat(
  group: THREE.Group,
  x: number,
  y: number,
  z: number,
  isPrimary: boolean,
): void {
  const matGroup = new THREE.Group();
  matGroup.position.set(x, y, z);

  // Dark rubber base frame
  const base = new THREE.Mesh(
    new THREE.BoxGeometry(3.1, 0.06, 2.3),
    new THREE.MeshStandardMaterial({ color: 0x1d232a, roughness: 0.9, metalness: 0.05 }),
  );
  base.position.y = 0.03;
  base.receiveShadow = true;
  matGroup.add(base);

  // Synthetic green range turf mat
  const turf = new THREE.Mesh(
    new THREE.BoxGeometry(2.82, 0.05, 2.02),
    new THREE.MeshStandardMaterial({
      color: isPrimary ? 0x267339 : 0x226333,
      roughness: 0.88,
      metalness: 0.02,
    }),
  );
  turf.position.y = 0.06;
  turf.receiveShadow = true;
  matGroup.add(turf);

  // Lighter hitting strip + subtle white target alignment line
  const strip = new THREE.Mesh(
    new THREE.BoxGeometry(0.62, 0.015, 1.72),
    new THREE.MeshStandardMaterial({ color: 0x348f48, roughness: 0.85, metalness: 0.02 }),
  );
  strip.position.set(0, 0.09, 0);
  matGroup.add(strip);

  const alignLine = new THREE.Mesh(
    new THREE.BoxGeometry(0.045, 0.01, 1.6),
    new THREE.MeshBasicMaterial({ color: 0xf1f5f9 }),
  );
  alignLine.position.set(-0.34, 0.095, 0);
  matGroup.add(alignLine);

  // Small rubber ball tray beside the mat
  const tray = new THREE.Mesh(
    new THREE.BoxGeometry(0.55, 0.09, 0.82),
    new THREE.MeshStandardMaterial({ color: 0x181e24, roughness: 0.82, metalness: 0.1 }),
  );
  tray.position.set(1.25, 0.05, 0.45);
  matGroup.add(tray);

  const ballGeo = new THREE.SphereGeometry(0.065, 8, 6);
  const ballMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.32, metalness: 0.04 });
  for (let row = 0; row < 2; row++) {
    for (let col = 0; col < 4; col++) {
      const b = new THREE.Mesh(ballGeo, ballMat);
      b.position.set(1.13 + row * 0.18, 0.12, 0.18 + col * 0.17);
      matGroup.add(b);
    }
  }

  group.add(matGroup);
}

function addBallBucketAndPyramid(group: THREE.Group, x: number, y: number, z: number): void {
  const bucketGroup = new THREE.Group();
  bucketGroup.position.set(x, y, z);

  // Classic green driving range bucket
  const bucket = new THREE.Mesh(
    new THREE.CylinderGeometry(0.30, 0.22, 0.46, 16),
    new THREE.MeshStandardMaterial({ color: 0x1b7a3d, roughness: 0.45, metalness: 0.12 }),
  );
  bucket.position.y = 0.23;
  bucket.castShadow = true;
  bucketGroup.add(bucket);

  const rim = new THREE.Mesh(
    new THREE.TorusGeometry(0.30, 0.025, 8, 18),
    new THREE.MeshStandardMaterial({ color: 0xffd54f, roughness: 0.38, metalness: 0.2 }),
  );
  rim.rotation.x = Math.PI / 2;
  rim.position.y = 0.46;
  bucketGroup.add(rim);

  // Overflowing range balls in the bucket
  const ballGeo = new THREE.SphereGeometry(0.068, 8, 6);
  const ballMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.28, metalness: 0.05 });
  const bucketOffsets: [number, number, number][] = [
    [0, 0.50, 0],
    [0.12, 0.47, 0.06],
    [-0.12, 0.47, 0.07],
    [0.06, 0.47, -0.12],
    [-0.08, 0.47, -0.10],
    [0.17, 0.44, -0.04],
    [-0.17, 0.44, -0.02],
    [0, 0.59, 0],
  ];
  for (const [bx, by, bz] of bucketOffsets) {
    const b = new THREE.Mesh(ballGeo, ballMat);
    b.position.set(bx, by, bz);
    bucketGroup.add(b);
  }

  // Neat 3-tier pyramid of white range balls on a small tray beside the bucket
  const pyrBase = new THREE.Mesh(
    new THREE.BoxGeometry(0.62, 0.04, 0.62),
    new THREE.MeshStandardMaterial({ color: 0x1b2430, roughness: 0.8 }),
  );
  pyrBase.position.set(0.64, 0.02, -0.08);
  bucketGroup.add(pyrBase);

  const r = 0.068;
  const step = r * 1.95;
  for (let layer = 0; layer < 3; layer++) {
    const n = 3 - layer;
    const offset = ((n - 1) * step) / 2;
    for (let ix = 0; ix < n; ix++) {
      for (let iz = 0; iz < n; iz++) {
        const b = new THREE.Mesh(ballGeo, ballMat);
        b.position.set(
          0.64 - offset + ix * step,
          0.09 + layer * r * 1.55,
          -0.08 - offset + iz * step,
        );
        bucketGroup.add(b);
      }
    }
  }

  group.add(bucketGroup);
}

function addBayDivider(group: THREE.Group, x: number, y: number, z: number): void {
  const postMat = new THREE.MeshStandardMaterial({ color: 0x3b2c20, roughness: 0.82, metalness: 0.08 });
  const railMat = new THREE.MeshStandardMaterial({ color: 0xc2935b, roughness: 0.72, metalness: 0.06 });

  const postGeo = new THREE.BoxGeometry(0.14, 0.82, 0.14);
  const frontPost = new THREE.Mesh(postGeo, postMat);
  frontPost.position.set(x, y + 0.41, z - 1.25);
  const backPost = new THREE.Mesh(postGeo, postMat);
  backPost.position.set(x, y + 0.41, z + 1.25);

  const topRail = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.09, 2.6), railMat);
  topRail.position.set(x, y + 0.74, z);
  const midRail = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.07, 2.55), railMat);
  midRail.position.set(x, y + 0.36, z);

  group.add(frontPost, backPost, topRail, midRail);
}

function addDistanceBoard(
  group: THREE.Group,
  x: number,
  y: number,
  z: number,
  label: string,
  accentHex: string,
  scale: number,
  subtitle?: string,
  yawRad = 0,
): void {
  const signGroup = new THREE.Group();
  signGroup.position.set(x, y, z);
  signGroup.rotation.y = yawRad;

  const w = 3.6 * scale;
  const h = 1.8 * scale;
  const boardY = h * 0.65 + 0.6 * scale;

  const postMat = new THREE.MeshStandardMaterial({ color: 0x3c2f23, roughness: 0.85, metalness: 0.08 });
  const postGeo = new THREE.BoxGeometry(0.18 * scale, boardY + h * 0.42, 0.18 * scale);
  const leftPost = new THREE.Mesh(postGeo, postMat);
  leftPost.position.set(-w * 0.36, (boardY + h * 0.42) * 0.5, -0.08 * scale);
  const rightPost = new THREE.Mesh(postGeo, postMat);
  rightPost.position.set(w * 0.36, (boardY + h * 0.42) * 0.5, -0.08 * scale);

  const frame = new THREE.Mesh(
    new THREE.BoxGeometry(w + 0.14 * scale, h + 0.14 * scale, 0.14 * scale),
    postMat,
  );
  frame.position.set(0, boardY, 0);

  const face = new THREE.Mesh(
    new THREE.PlaneGeometry(w, h),
    makeSignMaterial(label, accentHex, subtitle),
  );
  face.position.set(0, boardY, 0.08 * scale);

  signGroup.add(leftPost, rightPost, frame, face);
  group.add(signGroup);
}

function addRangeTargetFlag(
  group: THREE.Group,
  x: number,
  y: number,
  z: number,
  flagColor: number,
  ringColor: number,
): void {
  const fg = new THREE.Group();
  fg.position.set(x, y, z);

  // Concentric target rings painted on turf
  const outerRing = new THREE.Mesh(
    new THREE.RingGeometry(4.4, 5.1, 32),
    new THREE.MeshBasicMaterial({
      color: ringColor,
      transparent: true,
      opacity: 0.55,
      side: THREE.DoubleSide,
      depthWrite: false,
    }),
  );
  outerRing.rotation.x = -Math.PI / 2;
  outerRing.position.y = 0.08;

  const innerRing = new THREE.Mesh(
    new THREE.RingGeometry(1.7, 2.2, 24),
    new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.65,
      side: THREE.DoubleSide,
      depthWrite: false,
    }),
  );
  innerRing.rotation.x = -Math.PI / 2;
  innerRing.position.y = 0.09;

  // Tall range flagstick + pennant
  const pole = new THREE.Mesh(
    new THREE.CylinderGeometry(0.07, 0.09, 6.2, 8),
    new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.35, metalness: 0.2 }),
  );
  pole.position.y = 3.1;

  const flagShape = new THREE.Shape();
  flagShape.moveTo(0, 0);
  flagShape.lineTo(2.3, 0.48);
  flagShape.lineTo(0, 1.05);
  flagShape.closePath();
  const flag = new THREE.Mesh(
    new THREE.ShapeGeometry(flagShape),
    new THREE.MeshStandardMaterial({
      color: flagColor,
      roughness: 0.45,
      metalness: 0.05,
      side: THREE.DoubleSide,
    }),
  );
  flag.position.set(0.05, 5.05, 0);

  fg.add(outerRing, innerRing, pole, flag);
  group.add(fg);
}

/**
 * Builds authentic driving-range props (tee bay, hitting mats, ball bucket & pyramid,
 * yardage boards at 50–250 m, target flags, mowed fairway stripes, painted distance arcs,
 * and perimeter range stakes). Only mounted in Range mode!
 */
export function buildRangeProps(world: BlockWorld, theme: WorldTheme): THREE.Group {
  const group = new THREE.Group();
  const sx = world.spawnX;
  const sz = world.spawnZ;
  const teeY = Math.max(0, world.groundHeight(sx, sz));

  // 1. Multi-bay driving range tee line (primary bay + left/right neighbor bays)
  addHittingMat(group, sx, teeY, sz, true);
  addHittingMat(group, sx - 6.0, teeY, sz, false);
  addHittingMat(group, sx + 6.0, teeY, sz, false);

  // Bay dividers framing the hitting bays
  addBayDivider(group, sx - 2.9, teeY, sz);
  addBayDivider(group, sx + 2.9, teeY, sz);
  addBayDivider(group, sx - 9.0, teeY, sz);
  addBayDivider(group, sx + 9.0, teeY, sz);

  // Classic green range ball bucket + neat ball pyramid beside the primary mat
  addBallBucketAndPyramid(group, sx + 1.82, teeY, sz - 0.58);

  // Tee-side range info sign (slightly left of the bay, never blocking the shot line)
  addDistanceBoard(
    group,
    sx - 3.65,
    teeY,
    sz - 2.4,
    "RANGE",
    "#38bdf8",
    0.42,
    "50 · 100 · 150 · 200 m",
    0.34,
  );

  // 2. Subtle mowed fairway stripes & painted white distance arcs on the flat landing zone
  const stripeColor =
    theme.id === "oken-pyramider"
      ? 0xf4de9a
      : theme.id === "isrike"
        ? 0xd6f0ff
        : theme.id === "lavaborg"
          ? 0x625a70
          : 0x76cf4c;
  const stripeMat = new THREE.MeshBasicMaterial({
    color: stripeColor,
    transparent: true,
    opacity: theme.id === "lavaborg" ? 0.14 : 0.17,
    depthWrite: false,
  });
  for (let d = 18; d <= 234; d += 24) {
    const zBand = sz - d;
    // Skip river/moat channel around z = -114
    if (Math.abs(zBand - -114) < 16) continue;
    const band = new THREE.Mesh(new THREE.PlaneGeometry(84, 11.5), stripeMat);
    band.rotation.x = -Math.PI / 2;
    band.position.set(sx, teeY + 0.05, zBand);
    group.add(band);
  }

  // Painted distance lines + freestanding yardage boards at 50, 100, 150, 200, 250 m
  const lineMat = new THREE.MeshBasicMaterial({
    color: 0xffffff,
    transparent: true,
    opacity: 0.42,
    depthWrite: false,
  });
  for (const m of DISTANCE_MARKERS) {
    const zPos = sz - m.dist;
    const scale = 1.0 + (m.dist - 50) / 185;
    addDistanceBoard(group, sx - m.xOffset, teeY, zPos, m.dist + " m", m.accent, scale, undefined, 0.14);
    addDistanceBoard(group, sx + m.xOffset, teeY, zPos, m.dist + " m", m.accent, scale, undefined, -0.14);

    if (m.dist <= 200 && Math.abs(zPos - -114) > 12) {
      const strip = new THREE.Mesh(new THREE.PlaneGeometry(m.xOffset * 1.72, 0.48), lineMat);
      strip.rotation.x = -Math.PI / 2;
      strip.position.set(sx, teeY + 0.07, zPos);
      group.add(strip);
    }
  }

  // 3. Classic driving-range target flags & painted target rings
  for (const tf of TARGET_FLAGS) {
    const zPos = sz - tf.dist;
    addRangeTargetFlag(group, sx + tf.x, teeY, zPos, tf.color, tf.ringColor);
  }

  // 4. Range perimeter boundary stakes every 25 m along both edges
  const stakeGeo = new THREE.CylinderGeometry(0.14, 0.18, 2.4, 8);
  const stakeMat = new THREE.MeshStandardMaterial({ color: 0xf1f5f9, roughness: 0.5 });
  const capGeo = new THREE.CylinderGeometry(0.16, 0.16, 0.55, 8);
  const capMat = new THREE.MeshStandardMaterial({ color: 0xff7043, roughness: 0.4 });
  const positions: [number, number, number][] = [];
  for (let d = 15; d <= 250; d += 25) {
    const zPos = sz - d;
    for (const side of [-52, 52]) {
      const py = Math.max(teeY, world.groundHeight(sx + side, zPos));
      positions.push([sx + side, py, zPos]);
    }
  }
  const stakes = new THREE.InstancedMesh(stakeGeo, stakeMat, positions.length);
  const caps = new THREE.InstancedMesh(capGeo, capMat, positions.length);
  const dummy = new THREE.Object3D();
  for (let i = 0; i < positions.length; i++) {
    const [px, py, pz] = positions[i];
    dummy.position.set(px, py + 1.2, pz);
    dummy.rotation.set(0, 0, 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    stakes.setMatrixAt(i, dummy.matrix);
    dummy.position.set(px, py + 2.18, pz);
    dummy.updateMatrix();
    caps.setMatrixAt(i, dummy.matrix);
  }
  stakes.instanceMatrix.needsUpdate = true;
  caps.instanceMatrix.needsUpdate = true;
  group.add(stakes, caps);

  return group;
}

export function disposeRangeProps(group: THREE.Group | null): void {
  if (!group) return;
  disposeObject3D(group);
}
