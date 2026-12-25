import * as THREE from "three";

/**
 * Reusable Swedish crowd for the arenas (Bandy, Ishockey & Fotboll).
 *
 * Packed tiered stands of stylised spectators in Swedish blue and yellow
 * (InstancedMesh, a handful of draw calls), waving Swedish flags on the upper
 * railing and along the tiers, and blue/yellow arena banners with the three
 * crowns. \`triggerCheer()\` makes the spectators jump and the flags wave faster
 * for about 2.5 s after a goal.
 */

export type SwedishCrowdVariant = "bandy" | "hockey" | "football";

export type SwedishCrowdHandle = {
  group: THREE.Group;
  update: (dt: number) => void;
  triggerCheer: () => void;
  dispose: () => void;
};

const SWE_BLUE = 0x006aa7;
const SWE_BLUE_DEEP = 0x004b80;
const SWE_YELLOW = 0xfecc02;
/** Front face of the hockey back boards/glass, just behind the goal (see HockeyMode). */
const GOAL_BACK_BOARD_Z = -14.08;

const SKIN = [0xf6d3b8, 0xe9bb98, 0xd29b72, 0xa9714b, 0x7a4e33, 0x5a3824];
const DARK_JACKETS = [0x1d2a3d, 0x263449, 0x2f2a2a, 0x3a3f4a, 0x1b3a2c, 0x4a1f2a];

type Spectator = {
  x: number;
  y: number;
  z: number;
  ry: number;
  scale: number;
  phase: number;
  torso: THREE.Color;
  arms: THREE.Color;
  hat: THREE.Color;
  scarfA: THREE.Color;
  scarfB: THREE.Color;
  skin: THREE.Color;
  pants: THREE.Color;
};

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function jitter(c: THREE.Color, rnd: () => number, amt = 0.08): THREE.Color {
  const k = 1 + (rnd() - 0.5) * 2 * amt;
  return c.clone().multiplyScalar(k);
}

function pickOutfit(rnd: () => number): Pick<Spectator, "torso" | "arms" | "hat" | "scarfA" | "scarfB" | "skin" | "pants"> {
  const blue = new THREE.Color(SWE_BLUE);
  const yellow = new THREE.Color(SWE_YELLOW);
  const r = rnd();
  let torso: THREE.Color;
  let hat: THREE.Color;
  let scarfA: THREE.Color;
  let scarfB: THREE.Color;
  if (r < 0.36) {
    // Blue Tre Kronor jersey, yellow hat
    torso = jitter(blue, rnd);
    hat = jitter(yellow, rnd, 0.05);
    scarfA = yellow.clone();
    scarfB = blue.clone();
  } else if (r < 0.66) {
    // Yellow jersey, blue hat
    torso = jitter(yellow, rnd, 0.05);
    hat = jitter(blue, rnd);
    scarfA = blue.clone();
    scarfB = yellow.clone();
  } else if (r < 0.84) {
    // Blue jacket with yellow scarf
    torso = jitter(new THREE.Color(SWE_BLUE_DEEP), rnd, 0.12);
    hat = rnd() < 0.5 ? yellow.clone() : blue.clone();
    scarfA = yellow.clone();
    scarfB = yellow.clone();
  } else {
    // Dark winter jacket, but always a blue/yellow hat or scarf
    torso = jitter(new THREE.Color(DARK_JACKETS[Math.floor(rnd() * DARK_JACKETS.length)]), rnd, 0.12);
    hat = rnd() < 0.5 ? yellow.clone() : blue.clone();
    scarfA = rnd() < 0.5 ? yellow.clone() : blue.clone();
    scarfB = scarfA.getHex() === SWE_YELLOW ? blue.clone() : yellow.clone();
  }
  const arms = rnd() < 0.7 ? torso.clone() : (torso.getHex() === SWE_YELLOW ? blue.clone() : torso.clone());
  return {
    torso,
    arms,
    hat,
    scarfA,
    scarfB,
    skin: new THREE.Color(SKIN[Math.floor(rnd() * SKIN.length)]),
    pants: new THREE.Color(rnd() < 0.5 ? 0x1c2740 : 0x2b3140),
  };
}

/** Swedish flag texture: blue field with the yellow Nordic cross. */
function makeFlagTexture(): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = 320;
  c.height = 200;
  const g = c.getContext("2d")!;
  g.fillStyle = "#006AA7";
  g.fillRect(0, 0, 320, 200);
  g.fillStyle = "#FECC02";
  g.fillRect(0, 80, 320, 40);
  g.fillRect(100, 0, 40, 200);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

/** Held-up supporter scarf: blue with yellow stripes and yellow fringes. */
function makeScarfTexture(): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = 256;
  c.height = 48;
  const g = c.getContext("2d")!;
  g.fillStyle = "#006AA7";
  g.fillRect(0, 0, 256, 48);
  g.fillStyle = "#FECC02";
  g.fillRect(0, 0, 256, 7);
  g.fillRect(0, 41, 256, 7);
  g.fillRect(112, 0, 32, 48);
  g.fillRect(0, 0, 12, 48);
  g.fillRect(244, 0, 12, 48);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

function drawCrown(g: CanvasRenderingContext2D, cx: number, cy: number, s: number): void {
  g.save();
  g.translate(cx, cy);
  g.scale(s, s);
  g.fillStyle = "#FECC02";
  g.beginPath();
  g.moveTo(-50, 20);
  g.lineTo(-58, -30);
  g.lineTo(-30, -8);
  g.lineTo(0, -46);
  g.lineTo(30, -8);
  g.lineTo(58, -30);
  g.lineTo(50, 20);
  g.closePath();
  g.fill();
  g.fillRect(-52, 22, 104, 14);
  g.fillStyle = "#FFF1A6";
  for (const [px, py] of [[-58, -30], [0, -46], [58, -30]]) {
    g.beginPath();
    g.arc(px, py, 7, 0, Math.PI * 2);
    g.fill();
  }
  g.restore();
}

type BannerKind = "sverige" | "heja" | "crowns";

function makeBannerTexture(kind: BannerKind): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = 1024;
  c.height = 192;
  const g = c.getContext("2d")!;
  g.fillStyle = "#00508F";
  g.fillRect(0, 0, 1024, 192);
  // Yellow trim stripes top & bottom
  g.fillStyle = "#FECC02";
  g.fillRect(0, 0, 1024, 12);
  g.fillRect(0, 180, 1024, 12);
  if (kind === "crowns") {
    for (let i = 0; i < 7; i++) drawCrown(g, 80 + i * 144, 96, 0.95);
  } else {
    const text = kind === "sverige" ? "SVERIGE" : "HEJA SVERIGE!";
    g.font = "900 118px 'Arial Black', Arial, sans-serif";
    g.textAlign = "center";
    g.textBaseline = "middle";
    g.fillStyle = "#FECC02";
    g.fillText(text, 512, 100);
    drawCrown(g, 92, 98, 0.8);
    drawCrown(g, 932, 98, 0.8);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

type Flag = {
  geo: THREE.PlaneGeometry;
  base: Float32Array;
  phase: number;
  poleX: number;
  group: THREE.Group;
};

export function buildSwedishCrowd(opts: {
  variant: SwedishCrowdVariant;
  /** z of the front edge of the back stand (behind the goal). */
  backFrontZ: number;
  /** Half-width of the back stand. */
  backHalfWidth: number;
  /** |x| of the inner edge of the side stands. */
  sideInnerX: number;
  /** Side stands run from sideFrontZ (near the shooter) back to sideBackZ. */
  sideFrontZ: number;
  sideBackZ: number;
  rows?: number;
}): SwedishCrowdHandle {
  const group = new THREE.Group();
  group.name = "swedish-crowd-" + opts.variant;
  const indoor = opts.variant === "hockey";
  const football = opts.variant === "football";
  const rnd = mulberry32(indoor ? 20261225 : 19120606);
  const disposables: Array<{ dispose: () => void }> = [];
  const track = <T extends { dispose: () => void }>(d: T): T => {
    disposables.push(d);
    return d;
  };

  const rows = opts.rows ?? (indoor ? 9 : football ? 14 : 8);
  const rowDepth = indoor ? 0.95 : 1.05;
  const rowRise = indoor ? 0.62 : 0.58;
  const baseY = indoor ? 1.25 : 1.35; // first row floor height
  const spacing = 0.66;
  const upperRows = indoor ? 7 : 0;
  const upperRise = 0.66;
  const upperDepth = 1.0;

  const spectators: Spectator[] = [];

  // ---- Stand structures -------------------------------------------------
  const stepMat = track(new THREE.MeshStandardMaterial({ color: indoor ? 0x6f7c90 : 0x9aa7b8, roughness: 0.8 }));
  const blueWallMat = track(new THREE.MeshStandardMaterial({ color: SWE_BLUE_DEEP, roughness: 0.6 }));
  const yellowTrimMat = track(new THREE.MeshStandardMaterial({ color: SWE_YELLOW, roughness: 0.5 }));
  const railMat = track(new THREE.MeshStandardMaterial({ color: 0xd8dee8, roughness: 0.35, metalness: 0.6 }));
  const seatBlueMat = track(new THREE.MeshStandardMaterial({ color: 0x0b5fa5, roughness: 0.55 }));
  const seatYellowMat = track(new THREE.MeshStandardMaterial({ color: 0xe9bc10, roughness: 0.55 }));

  const addSpectator = (x: number, y: number, z: number, ry: number) => {
    spectators.push({
      x: x + (rnd() - 0.5) * 0.08,
      y,
      z: z + (rnd() - 0.5) * 0.1,
      ry: ry + (rnd() - 0.5) * 0.35,
      scale: 0.92 + rnd() * 0.16,
      phase: rnd() * Math.PI * 2,
      ...pickOutfit(rnd),
    });
  };

  // Seats: small coloured chair backs behind each spectator (blue/yellow rows)
  const seatGeo = track(new THREE.BoxGeometry(0.5, 0.46, 0.08));
  const seatPositions: { x: number; y: number; z: number; ry: number; yellow: boolean }[] = [];

  // Back stand: rows step back (-z) and up
  {
    const z0 = opts.backFrontZ;
    const hw = opts.backHalfWidth;

    // Front wall (deep Swedish blue with a yellow band)
    const wallH = baseY + 0.1;
    const wall = new THREE.Mesh(track(new THREE.BoxGeometry(hw * 2 + 1.2, wallH, 0.5)), blueWallMat);
    wall.position.set(0, wallH / 2, z0 + 0.25);
    group.add(wall);
    const band = new THREE.Mesh(track(new THREE.BoxGeometry(hw * 2 + 1.24, 0.16, 0.54)), yellowTrimMat);
    band.position.set(0, wallH - 0.1, z0 + 0.25);
    group.add(band);

    for (let r = 0; r < rows; r++) {
      const y = baseY + r * rowRise;
      const zFront = z0 - r * rowDepth;
      const step = new THREE.Mesh(track(new THREE.BoxGeometry(hw * 2 + 1.2, 0.08, rowDepth)), stepMat);
      step.position.set(0, y + 0.02, zFront - rowDepth / 2);
      group.add(step);
      const riser = new THREE.Mesh(track(new THREE.BoxGeometry(hw * 2 + 1.2, rowRise, 0.06)), blueWallMat);
      riser.position.set(0, y - rowRise / 2 + 0.02, zFront);
      group.add(riser);
      const n = Math.floor((hw * 2) / spacing);
      for (let i = 0; i <= n; i++) {
        const x = -hw + ((i + 0.5) * hw * 2) / (n + 1) + (r % 2) * 0.0;
        addSpectator(x, y + 0.06, zFront - rowDepth * 0.45, Math.PI);
        seatPositions.push({ x, y: y + 0.62, z: zFront - rowDepth * 0.86, ry: 0, yellow: (r + Math.floor(i / 6)) % 3 === 0 });
      }
    }


    // Front railing
    const rail = new THREE.Mesh(track(new THREE.BoxGeometry(hw * 2 + 1.2, 0.06, 0.06)), railMat);
    rail.position.set(0, baseY + 1.05, z0 + 0.2);
    group.add(rail);
  }

  // Upper tier (indoor hockey arena): balcony above the back wall, stepping further back
  const upperBaseY = baseY + rows * rowRise + 3.3;
  const upperZ0 = opts.backFrontZ - rows * rowDepth - 1.4;
  if (upperRows > 0) {
    const hw = opts.backHalfWidth + 2;
    const fascia = new THREE.Mesh(track(new THREE.BoxGeometry(hw * 2 + 1.2, 1.5, 0.5)), blueWallMat);
    fascia.position.set(0, upperBaseY - 0.75, upperZ0 + 0.3);
    group.add(fascia);
    const fasciaBand = new THREE.Mesh(track(new THREE.BoxGeometry(hw * 2 + 1.24, 0.14, 0.54)), yellowTrimMat);
    fasciaBand.position.set(0, upperBaseY - 0.08, upperZ0 + 0.3);
    group.add(fasciaBand);
    const balconyRail = new THREE.Mesh(track(new THREE.BoxGeometry(hw * 2 + 1.2, 0.06, 0.06)), railMat);
    balconyRail.position.set(0, upperBaseY + 1.0, upperZ0 + 0.35);
    group.add(balconyRail);
    for (let r = 0; r < upperRows; r++) {
      const y = upperBaseY + r * upperRise;
      const zFront = upperZ0 - r * upperDepth;
      const step = new THREE.Mesh(track(new THREE.BoxGeometry(hw * 2 + 1.2, 0.08, upperDepth)), stepMat);
      step.position.set(0, y + 0.02, zFront - upperDepth / 2);
      group.add(step);
      const riser = new THREE.Mesh(track(new THREE.BoxGeometry(hw * 2 + 1.2, upperRise, 0.06)), blueWallMat);
      riser.position.set(0, y - upperRise / 2 + 0.02, zFront);
      group.add(riser);
      const n = Math.floor((hw * 2) / spacing);
      for (let i = 0; i <= n; i++) {
        const x = -hw + ((i + 0.5) * hw * 2) / (n + 1);
        addSpectator(x, y + 0.06, zFront - upperDepth * 0.45, Math.PI);
        seatPositions.push({ x, y: y + 0.62, z: zFront - upperDepth * 0.86, ry: 0, yellow: (r + Math.floor(i / 6)) % 3 === 0 });
      }
    }
  }
  const topRowY = upperRows > 0 ? upperBaseY + (upperRows - 1) * upperRise : baseY + (rows - 1) * rowRise;
  const topRowZ = upperRows > 0 ? upperZ0 - (upperRows - 1) * upperDepth : opts.backFrontZ - (rows - 1) * rowDepth;
  const standTopY = upperRows > 0 ? upperBaseY + upperRows * upperRise : baseY + rows * rowRise;
  const backWallZ = upperRows > 0 ? upperZ0 - upperRows * upperDepth - 0.6 : opts.backFrontZ - rows * rowDepth - 0.6;
  {
    const hw = opts.backHalfWidth + (upperRows > 0 ? 2 : 0);
    const backWallH = indoor ? 3.0 : football ? 4.2 : 2.2;
    const backWall = new THREE.Mesh(track(new THREE.BoxGeometry(hw * 2 + 1.2, backWallH, 0.4)), blueWallMat);
    backWall.position.set(0, standTopY + backWallH / 2, backWallZ);
    group.add(backWall);
    const backBand = new THREE.Mesh(track(new THREE.BoxGeometry(hw * 2 + 1.24, 0.18, 0.44)), yellowTrimMat);
    backBand.position.set(0, standTopY + (indoor ? 2.9 : football ? 4.1 : 2.1), backWallZ);
    group.add(backBand);
  }

  // Side stands: rows step outward and up
  for (const s of [-1, 1]) {
    const x0 = opts.sideInnerX;
    const zA = Math.min(opts.sideFrontZ, opts.sideBackZ);
    const zB = Math.max(opts.sideFrontZ, opts.sideBackZ);
    const len = zB - zA;
    const sideRows = Math.max(4, rows - 2);
    const ry = s < 0 ? -Math.PI / 2 : Math.PI / 2;

    const wallH = baseY + 0.1;
    const wall = new THREE.Mesh(track(new THREE.BoxGeometry(0.5, wallH, len)), blueWallMat);
    wall.position.set(s * (x0 - 0.25), wallH / 2, (zA + zB) / 2);
    group.add(wall);
    const band = new THREE.Mesh(track(new THREE.BoxGeometry(0.54, 0.16, len + 0.02)), yellowTrimMat);
    band.position.set(s * (x0 - 0.25), wallH - 0.1, (zA + zB) / 2);
    group.add(band);

    for (let r = 0; r < sideRows; r++) {
      const y = baseY + r * rowRise;
      const xIn = x0 + r * rowDepth;
      const step = new THREE.Mesh(track(new THREE.BoxGeometry(rowDepth, 0.08, len)), stepMat);
      step.position.set(s * (xIn + rowDepth / 2), y + 0.02, (zA + zB) / 2);
      group.add(step);
      const n = Math.floor(len / spacing);
      for (let i = 0; i <= n; i++) {
        const z = zA + ((i + 0.5) * len) / (n + 1);
        addSpectator(s * (xIn + rowDepth * 0.45), y + 0.06, z, ry);
        seatPositions.push({ x: s * (xIn + rowDepth * 0.86), y: y + 0.62, z, ry, yellow: (r + Math.floor(i / 6)) % 3 === 0 });
      }
    }
  }

  // Seat backs (instanced, two colours)
  {
    const blueSeats = seatPositions.filter((p) => !p.yellow);
    const yellowSeats = seatPositions.filter((p) => p.yellow);
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const e = new THREE.Euler();
    for (const [list, mat] of [[blueSeats, seatBlueMat], [yellowSeats, seatYellowMat]] as const) {
      if (!list.length) continue;
      const im = new THREE.InstancedMesh(seatGeo, mat, list.length);
      list.forEach((p, i) => {
        q.setFromEuler(e.set(0, p.ry, 0));
        m.compose(new THREE.Vector3(p.x, p.y, p.z), q, new THREE.Vector3(1, 1, 1));
        im.setMatrixAt(i, m);
      });
      im.instanceMatrix.needsUpdate = true;
      group.add(im);
    }
  }

  // ---- Spectators (instanced parts) --------------------------------------
  const N = spectators.length;
  const partMat = track(new THREE.MeshStandardMaterial({ roughness: 0.72, metalness: 0.0 }));
  const skinMat = track(new THREE.MeshStandardMaterial({ roughness: 0.6 }));
  const eyeMat = track(new THREE.MeshBasicMaterial({ color: 0x1a1a22 }));
  const eyeColor = new THREE.Color(0x1a1a22);
  const eyeGeo = track(new THREE.SphereGeometry(0.026, 6, 5));
  eyeGeo.translate(-0.058, 1.13, 0.15);
  const eyeGeoR = track(new THREE.SphereGeometry(0.026, 6, 5));
  eyeGeoR.translate(0.058, 1.13, 0.15);

  const torsoGeo = track(new THREE.CylinderGeometry(0.25, 0.27, 0.62, 10));
  torsoGeo.scale(1, 1, 0.72);
  torsoGeo.translate(0, 0.64, 0);
  const shoulderGeo = track(new THREE.SphereGeometry(0.25, 10, 6));
  shoulderGeo.scale(1.08, 0.55, 0.74);
  shoulderGeo.translate(0, 0.9, 0);
  const legsGeo = track(new THREE.CylinderGeometry(0.17, 0.16, 0.36, 8));
  legsGeo.scale(1, 1, 0.8);
  legsGeo.translate(0, 0.18, 0);
  const headGeo = track(new THREE.SphereGeometry(0.165, 12, 9));
  headGeo.translate(0, 1.12, 0);
  const hatGeo = track(new THREE.SphereGeometry(0.178, 12, 7, 0, Math.PI * 2, 0, Math.PI * 0.5));
  hatGeo.translate(0, 1.2, 0);
  const brimGeo = track(new THREE.TorusGeometry(0.178, 0.04, 6, 14));
  brimGeo.rotateX(Math.PI / 2);
  brimGeo.translate(0, 1.215, 0);
  const pomGeo = track(new THREE.SphereGeometry(0.055, 6, 5));
  pomGeo.translate(0, 1.4, 0);
  const scarfGeo = track(new THREE.TorusGeometry(0.17, 0.06, 6, 14));
  scarfGeo.rotateX(Math.PI / 2);
  scarfGeo.scale(1, 1, 0.8);
  scarfGeo.translate(0, 0.97, 0);
  const scarfTailGeo = track(new THREE.BoxGeometry(0.09, 0.3, 0.035));
  scarfTailGeo.translate(0.07, 0.78, 0.18);
  const armGeo = track(new THREE.CapsuleGeometry(0.065, 0.42, 3, 6));
  armGeo.translate(0, -0.25, 0); // hangs down from the shoulder pivot

  type Part = { mesh: THREE.InstancedMesh; kind: "body" | "armL" | "armR" };
  const parts: Part[] = [];
  const mk = (geo: THREE.BufferGeometry, mat: THREE.Material, kind: Part["kind"], color: (s: Spectator) => THREE.Color) => {
    const im = new THREE.InstancedMesh(geo, mat, N);
    im.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    im.frustumCulled = false;
    for (let i = 0; i < N; i++) im.setColorAt(i, color(spectators[i]));
    if (im.instanceColor) im.instanceColor.needsUpdate = true;
    group.add(im);
    parts.push({ mesh: im, kind });
    return im;
  };
  mk(legsGeo, partMat, "body", (s) => s.pants);
  mk(torsoGeo, partMat, "body", (s) => s.torso);
  mk(shoulderGeo, partMat, "body", (s) => s.torso);
  mk(headGeo, skinMat, "body", (s) => s.skin);
  mk(hatGeo, partMat, "body", (s) => s.hat);
  mk(eyeGeo, eyeMat, "body", () => eyeColor);
  mk(eyeGeoR, eyeMat, "body", () => eyeColor);
  mk(brimGeo, partMat, "body", (s) => (s.hat.getHex() === SWE_YELLOW || s.hat.r > 0.6 ? s.scarfB : s.scarfA));
  mk(pomGeo, partMat, "body", (s) => s.scarfA);
  mk(scarfGeo, partMat, "body", (s) => s.scarfA);
  mk(scarfTailGeo, partMat, "body", (s) => s.scarfB);
  mk(armGeo, partMat, "armL", (s) => s.arms);
  mk(armGeo, partMat, "armR", (s) => s.arms);

  const m4 = new THREE.Matrix4();
  const qRoot = new THREE.Quaternion();
  const qArm = new THREE.Quaternion();
  const qTmp = new THREE.Quaternion();
  const eul = new THREE.Euler();
  const vPos = new THREE.Vector3();
  const vScale = new THREE.Vector3();
  const vLocal = new THREE.Vector3();

  let clock = 0;
  let cheer = 0; // remaining cheer seconds
  const CHEER_LEN = 2.6;

  const writeSpectators = () => {
    const cheerK = cheer > 0 ? Math.min(1, cheer / 0.35) * Math.min(1, (CHEER_LEN - cheer) / 0.3 + 0.2) : 0;
    for (let i = 0; i < N; i++) {
      const s = spectators[i];
      const idle = Math.sin(clock * (football ? 2.6 : 1.6) + s.phase) * (football ? 0.06 : 0.015);
      const jump = cheerK * Math.abs(Math.sin(clock * 7.5 + s.phase)) * 0.42;
      const y = s.y + idle + jump;
      qRoot.setFromEuler(eul.set(0, s.ry, 0));
      vScale.setScalar(s.scale);
      for (const p of parts) {
        if (p.kind === "body") {
          vPos.set(s.x, y, s.z);
          m4.compose(vPos, qRoot, vScale);
        } else {
          const side = p.kind === "armL" ? -1 : 1;
          // Arms: relaxed down at the sides; raised and waving during a cheer
          const wave = Math.sin(clock * 9 + s.phase + side) * 0.25 * cheerK
            + (football ? Math.sin(clock * 3.4 + s.phase) * 0.12 * (1 - cheerK) : 0);
          const outAngle = THREE.MathUtils.lerp(football ? 0.75 : 0.16, -2.5, cheerK) + wave;
          vLocal.set(side * 0.24, 0.86, 0).applyQuaternion(qRoot).multiplyScalar(s.scale);
          vPos.set(s.x + vLocal.x, y + vLocal.y, s.z + vLocal.z);
          qArm.setFromEuler(eul.set(0, 0, -side * outAngle));
          qTmp.copy(qRoot).multiply(qArm);
          m4.compose(vPos, qTmp, vScale);
          eul.set(0, 0, 0);
        }
        p.mesh.setMatrixAt(i, m4);
      }
    }
    for (const p of parts) p.mesh.instanceMatrix.needsUpdate = true;
  };

  // ---- Flags ---------------------------------------------------------------
  const flagTex = track(makeFlagTexture());
  const flagMat = track(new THREE.MeshStandardMaterial({ map: flagTex, side: THREE.DoubleSide, roughness: 0.8 }));
  const poleMat = track(new THREE.MeshStandardMaterial({ color: 0xe8edf3, roughness: 0.3, metalness: 0.5 }));
  const poleGeo = track(new THREE.CylinderGeometry(0.035, 0.045, 1, 8));
  const flags: Flag[] = [];

  const addFlag = (x: number, y: number, z: number, ry: number, w = 2.2, h = 1.38, poleH = 3.2) => {
    const g = new THREE.Group();
    g.position.set(x, y, z);
    g.rotation.y = ry;
    const pole = new THREE.Mesh(poleGeo, poleMat);
    pole.scale.set(1, poleH, 1);
    pole.position.y = poleH / 2;
    g.add(pole);
    const geo = new THREE.PlaneGeometry(w, h, 14, 6);
    geo.translate(w / 2 + 0.04, 0, 0);
    const cloth = new THREE.Mesh(geo, flagMat);
    cloth.position.y = poleH - h / 2 - 0.08;
    g.add(cloth);
    group.add(g);
    const arr = geo.attributes.position.array as Float32Array;
    flags.push({ geo, base: new Float32Array(arr), phase: rnd() * Math.PI * 2, poleX: 0, group: g });
    track(geo);
  };

  // ---- Banners -------------------------------------------------------------
  const bannerTex = {
    sverige: track(makeBannerTexture("sverige")),
    heja: track(makeBannerTexture("heja")),
    crowns: track(makeBannerTexture("crowns")),
  };
  const addBanner = (kind: BannerKind, x: number, y: number, z: number, ry: number, w: number) => {
    const mat = track(new THREE.MeshStandardMaterial({ map: bannerTex[kind], roughness: 0.75, side: THREE.DoubleSide }));
    const mesh = new THREE.Mesh(track(new THREE.PlaneGeometry(w, w * (192 / 1024))), mat);
    mesh.position.set(x, y, z);
    mesh.rotation.y = ry;
    group.add(mesh);
  };

  {
    // Banners on the blue front wall of the stand, left and right of the goal (never behind it)
    if (football) {
      // Football: the low LED pitch boards in front of the stand hide its blue front wall, so the
      // SVERIGE banners stand on the boards themselves, left and right of the goal, and big
      // HEJA SVERIGE! banners are held up by the fans in the lower rows beside the cup scoreboard
      const bz = opts.backFrontZ + 1.62;
      addBanner("sverige", -11.2, 0.46, bz, 0, 3.2);
      addBanner("sverige", 9.6, 0.46, bz, 0, 4.2);
      const hz = opts.backFrontZ + 0.35;
      // Shifted right so the whole "HEJA SVERIGE!" stays clear of the trophy board and the screen edge
      addBanner("heja", -8.7, 3.55, hz, 0, 6.0);
      addBanner("heja", 9.6, 3.55, hz, 0, 6.0);
    } else if (!indoor) {
      // Bandy: banners on the blue front wall of the stand, left and right of the goal
      const wz = opts.backFrontZ + 0.54;
      const wy = (baseY + 0.1) * 0.46;
      addBanner("sverige", -12.9, wy, wz, 0, 5.6);
      addBanner("sverige", 10.6, wy, wz, 0, 7.4);
    } else {
      // Hockey: the upper tier is cut off by the top of the screen and the HUD, so the
      // banners hang on the back plexiglass above the boards instead, left and right of the goal
      const gz = GOAL_BACK_BOARD_Z + 0.12;
      addBanner("sverige", -4.75, 2.12, gz, 0, 3.5);
      addBanner("sverige", 4.75, 2.12, gz, 0, 3.5);
    }

    // Flags waved by fans in the top rows of the back stand
    const count = 7;
    const fhw = opts.backHalfWidth + (upperRows > 0 ? 2 : 0);
    for (let i = 0; i < count; i++) {
      const x = -fhw * 0.86 + (i / (count - 1)) * fhw * 1.72;
      addFlag(x, topRowY + 0.1, topRowZ - 0.25, (rnd() - 0.5) * 0.3, 2.2, 1.38, indoor ? 2.3 : 2.5);
    }
    // A few flags held up inside the crowd (middle rows)
    for (let i = 0; i < 4; i++) {
      const r = Math.max(1, rows - 4 - (i % 2));
      const x = -opts.backHalfWidth * 0.75 + (i / 3) * opts.backHalfWidth * 1.5 + (rnd() - 0.5) * 1.5;
      addFlag(x, baseY + r * rowRise, opts.backFrontZ - r * rowDepth - rowDepth * 0.4, (rnd() - 0.5) * 0.4, 1.8, 1.12, 2.9);
    }
  }
  // Side stand flags + banners on the outer wall
  for (const s of [-1, 1]) {
    const sideRows = Math.max(4, rows - 2);
    const sTop = baseY + sideRows * rowRise;
    const xOuter = s * (opts.sideInnerX + sideRows * rowDepth - 0.3);
    const zA = Math.min(opts.sideFrontZ, opts.sideBackZ);
    const zB = Math.max(opts.sideFrontZ, opts.sideBackZ);
    for (let i = 0; i < 3; i++) {
      const z = zA + ((i + 0.5) / 3) * (zB - zA);
      addFlag(xOuter, sTop + 0.05, z, s < 0 ? Math.PI / 2 : -Math.PI / 2, 2.0, 1.25, 3.0);
    }
  }

  // Football: fans holding blue & yellow scarves stretched above their heads
  type Scarf = { s: Spectator; phase: number };
  const scarves: Scarf[] = [];
  let scarfMesh: THREE.InstancedMesh | null = null;
  const sq = new THREE.Quaternion();
  const se = new THREE.Euler();
  const sm4 = new THREE.Matrix4();
  const writeScarves = () => {
    if (!scarfMesh) return;
    const cheerK = cheer > 0 ? Math.min(1, cheer / 0.35) * Math.min(1, (CHEER_LEN - cheer) / 0.3 + 0.2) : 0;
    for (let i = 0; i < scarves.length; i++) {
      const { s, phase } = scarves[i];
      const idle = Math.sin(clock * 2.6 + s.phase) * 0.06;
      const jump = cheerK * Math.abs(Math.sin(clock * 7.5 + s.phase)) * 0.42;
      const sway = Math.sin(clock * (cheerK > 0 ? 8 : 3.2) + phase) * (0.08 + cheerK * 0.18);
      sq.setFromEuler(se.set(0, s.ry, sway));
      sm4.compose(
        new THREE.Vector3(s.x, s.y + idle + jump + (1.62 + cheerK * 0.12) * s.scale, s.z + 0.12),
        sq,
        new THREE.Vector3(s.scale, s.scale, 1),
      );
      scarfMesh.setMatrixAt(i, sm4);
    }
    scarfMesh.instanceMatrix.needsUpdate = true;
  };
  if (football) {
    for (let i = 0; i < N; i++) {
      if (rnd() < 0.16) scarves.push({ s: spectators[i], phase: rnd() * Math.PI * 2 });
    }
    if (scarves.length) {
      const sg = track(new THREE.PlaneGeometry(1.05, 0.2, 6, 1));
      const sm = track(new THREE.MeshStandardMaterial({ map: track(makeScarfTexture()), side: THREE.DoubleSide, roughness: 0.85 }));
      scarfMesh = new THREE.InstancedMesh(sg, sm, scarves.length);
      scarfMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      scarfMesh.frustumCulled = false;
      group.add(scarfMesh);
    }
  }

  writeSpectators();
  writeScarves();

  return {
    group,
    triggerCheer() {
      cheer = CHEER_LEN;
    },
    update(dt: number) {
      clock += dt;
      if (cheer > 0) cheer = Math.max(0, cheer - dt);
      writeSpectators();
      writeScarves();
      const cheerK = cheer > 0 ? 1 : 0;
      const speed = 3.2 + cheerK * 4.5;
      const amp = 0.16 + cheerK * 0.12;
      for (const f of flags) {
        const pos = f.geo.attributes.position as THREE.BufferAttribute;
        const arr = pos.array as Float32Array;
        for (let i = 0; i < arr.length; i += 3) {
          const bx = f.base[i];
          const by = f.base[i + 1];
          const k = Math.min(1, Math.max(0, bx / 2.2));
          arr[i + 2] = Math.sin(bx * 2.6 - clock * speed + f.phase) * amp * k * 2.2
            + Math.sin(bx * 5.1 - clock * speed * 1.7 + by * 1.3 + f.phase) * amp * 0.35 * k;
          arr[i + 1] = by + Math.sin(bx * 2.2 - clock * speed * 0.8 + f.phase) * 0.05 * k;
        }
        pos.needsUpdate = true;
        f.geo.computeVertexNormals();
      }
    },
    dispose() {
      for (const p of parts) p.mesh.dispose();
      group.traverse((o) => {
        const im = o as THREE.InstancedMesh;
        if (im.isInstancedMesh) im.dispose();
      });
      for (const d of disposables) d.dispose();
      group.removeFromParent();
      group.clear();
    },
  };
}

