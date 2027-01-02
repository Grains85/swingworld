import * as THREE from "three";
import { getRusticWoodTextures } from "../../shared/proceduralTextures";
import { createArenaSandMaterial } from "../ponyScenery";
import { buildCosyMeadowDressing, buildCosyLandscape, COSY, cosyStd, rectOutside, scatterCosyDetails, applyCosyAtmosphere, buildCosyFraming, buildCosyGround, buildCosyWoodland, type GroundPatch } from "../forest/cosyKit";
import { buildFlowerBox, buildFlowerPlanterBox, buildOrganicDeciduousTree, buildPennantGarland } from "../ponyScenery";
import {
  BRIDGE_CENTER,
  CHECKPOINTS,
  POND_CENTER,
  POND_RADIUS,
  ROUTE_POINTS,
  streamCenterZ,
} from "./route";

export interface DroppedApple {
  mesh: THREE.Group;
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  eaten: boolean;
  settled: boolean;
}

export interface OrchardTree {
  x: number;
  z: number;
  applesLeft: number;
  canopyApples: THREE.Mesh[];
}

export interface FarmWorldHandles {
  streamMaterial: THREE.MeshStandardMaterial;
  pondMaterial: THREE.MeshStandardMaterial;
  beaconGroup: THREE.Group;
  beaconRing: THREE.Mesh;
  beaconBeam: THREE.Mesh;
  prepGateGlow: THREE.Mesh;
  finishRosette: THREE.Group;
  buntingFlags: THREE.Mesh[];
  orchardTrees: OrchardTree[];
  droppedApples: DroppedApple[];
  particles: FarmParticles;
  update(dt: number, elapsed: number): void;
  moveBeaconTo(x: number, y: number, z: number): void;
  shakeNearbyApples(x: number, z: number): DroppedApple[];
  resetApples(): void;
  dispose(): void;
}

export class FarmParticles {
  readonly group = new THREE.Group();
  private readonly items: {
    mesh: THREE.Mesh;
    vel: THREE.Vector3;
    life: number;
    maxLife: number;
    spin: number;
  }[] = [];
  private readonly geo = new THREE.OctahedronGeometry(0.18, 0);

  burst(
    origin: THREE.Vector3,
    count: number,
    colors: number[],
    speedMin = 3.5,
    speedMax = 8.5,
    upward = 4.5,
  ): void {
    for (let i = 0; i < count; i++) {
      const color = colors[i % colors.length];
      const mat = new THREE.MeshStandardMaterial({
        color,
        emissive: color,
        emissiveIntensity: 0.45,
        roughness: 0.35,
      });
      const mesh = new THREE.Mesh(this.geo, mat);
      mesh.position.copy(origin);
      mesh.position.x += (Math.random() - 0.5) * 1.4;
      mesh.position.y += 0.3 + Math.random() * 1.1;
      mesh.position.z += (Math.random() - 0.5) * 1.4;
      const angle = Math.random() * Math.PI * 2;
      const spd = speedMin + Math.random() * (speedMax - speedMin);
      const vel = new THREE.Vector3(
        Math.cos(angle) * spd,
        upward + Math.random() * 4.5,
        Math.sin(angle) * spd,
      );
      this.group.add(mesh);
      this.items.push({
        mesh,
        vel,
        life: 0,
        maxLife: 1.1 + Math.random() * 0.9,
        spin: (Math.random() - 0.5) * 8,
      });
    }
  }

  update(dt: number): void {
    for (let i = this.items.length - 1; i >= 0; i--) {
      const p = this.items[i];
      p.life += dt;
      if (p.life >= p.maxLife) {
        this.group.remove(p.mesh);
        (p.mesh.material as THREE.Material).dispose();
        this.items.splice(i, 1);
        continue;
      }
      p.vel.y -= 9.8 * dt;
      p.mesh.position.addScaledVector(p.vel, dt);
      if (p.mesh.position.y < 0.1) {
        p.mesh.position.y = 0.1;
        p.vel.y *= -0.35;
        p.vel.x *= 0.7;
        p.vel.z *= 0.7;
      }
      p.mesh.rotation.x += p.spin * dt;
      p.mesh.rotation.y += p.spin * 0.7 * dt;
      const fade = 1 - p.life / p.maxLife;
      p.mesh.scale.setScalar(Math.max(0.01, fade));
    }
  }

  dispose(): void {
    for (const p of this.items) {
      this.group.remove(p.mesh);
      (p.mesh.material as THREE.Material).dispose();
    }
    this.items.length = 0;
    this.geo.dispose();
  }
}

/** Creates a charming saddle blanket + golden rosette attached to the pony once prepared. */
export function createSaddleAndRosette(): THREE.Group {
  const g = new THREE.Group();
  const blanket = new THREE.Mesh(
    new THREE.BoxGeometry(0.46, 0.08, 0.58),
    new THREE.MeshStandardMaterial({ color: 0x2a69b8, roughness: 0.75 }),
  );
  blanket.position.set(0, 1.04, 0.02);
  const saddle = new THREE.Mesh(
    new THREE.BoxGeometry(0.36, 0.12, 0.42),
    new THREE.MeshStandardMaterial({ color: 0x5c341a, roughness: 0.65 }),
  );
  saddle.position.set(0, 1.11, 0.02);

  // Golden winner rosette pinned on the saddle pad
  const rosette = new THREE.Mesh(
    new THREE.CylinderGeometry(0.11, 0.11, 0.04, 14),
    new THREE.MeshStandardMaterial({
      color: 0xffd24a,
      emissive: 0x996500,
      emissiveIntensity: 0.4,
      roughness: 0.35,
    }),
  );
  rosette.rotation.z = Math.PI / 2;
  rosette.position.set(0.25, 1.02, 0.14);

  const ribbon1 = new THREE.Mesh(
    new THREE.BoxGeometry(0.03, 0.22, 0.06),
    new THREE.MeshStandardMaterial({ color: 0x2e86de, roughness: 0.6 }),
  );
  ribbon1.position.set(0.25, 0.87, 0.12);
  const ribbon2 = ribbon1.clone();
  ribbon2.position.set(0.25, 0.87, 0.17);

  g.add(blanket, saddle, rosette, ribbon1, ribbon2);
  return g;
}

export function buildFarmWorld(scene: THREE.Scene): FarmWorldHandles {

  // Warm Nordic summer lighting
  const hemi = new THREE.HemisphereLight(0xfffcf2, 0x4b8738, 1.15);
  scene.add(hemi);

  const sun = new THREE.DirectionalLight(0xfff1d2, 1.45);
  sun.position.set(46, 62, 34);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.camera.near = 10;
  sun.shadow.camera.far = 220;
  const s = 95;
  sun.shadow.camera.left = -s;
  sun.shadow.camera.right = s;
  sun.shadow.camera.top = s;
  sun.shadow.camera.bottom = -s;
  sun.shadow.bias = -0.0004;
  sun.shadow.normalBias = 0.03;
  scene.add(sun);


  // Gentle floating golden pollen motes across the summer farm
  const pollenCount = 55;
  const pollenGeo = new THREE.SphereGeometry(0.11, 6, 5);
  const pollenMat = new THREE.MeshBasicMaterial({
    color: 0xfff2a8,
    transparent: true,
    opacity: 0.55,
    depthWrite: false,
  });
  const pollenMesh = new THREE.InstancedMesh(pollenGeo, pollenMat, pollenCount);
  const pollenSeeds = Array.from({ length: pollenCount }, (_, i) => ({
    x: -75 + ((i * 29.7) % 150),
    y: 1.6 + ((i * 1.9) % 6.5),
    z: -105 + ((i * 33.1) % 145),
    phase: i * 0.73,
  }));
  const pollenDummy = new THREE.Object3D();
  scene.add(pollenMesh);


  // Procedural PBR textures (headless-Node safe)
  const woodTex = getRusticWoodTextures();

  // Cosy Forest Walk meadow: vivid vertex-coloured grass with a soft-edged sandy riding trail
  // following the route (narrower than the old wide tan sand yard).
  const trail: { x: number; z: number }[] = ROUTE_POINTS.map((p) => ({ x: p.x, z: p.z }));
  const patches: GroundPatch[] = [
    { kind: "path", points: trail, halfWidth: 1.25, feather: 0.7 },
    { kind: "circle", x: 6, z: 16, r: 3.2, feather: 1.4 },
    
    ...ROUTE_POINTS.map((p) => ({ kind: "circle" as const, x: p.x, z: p.z, r: 2.6, feather: 1.0 })),
  ];
  scene.add(buildCosyGround({ size: 640, centerZ: -32, y: -0.005, patches, segments: 200, hills: { flat: rectOutside(-100, 100, -124, 62), amplitude: 4.6 } }));

  // Winding groomed sand riding trail connecting all route points
  const pathMat = createArenaSandMaterial(2.5, 2.5, 0xf8efe0);
  for (let i = 0; i < ROUTE_POINTS.length - 1; i++) {
    const a = ROUTE_POINTS[i];
    const b = ROUTE_POINTS[i + 1];
    const len = Math.hypot(b.x - a.x, b.z - a.z);
    const seg = new THREE.Mesh(new THREE.PlaneGeometry(5.6, len + 4.4), pathMat);
    seg.rotation.x = -Math.PI / 2;
    seg.rotation.z = -Math.atan2(b.x - a.x, b.z - a.z);
    seg.position.set((a.x + b.x) / 2, 0.025, (a.z + b.z) / 2);
    seg.receiveShadow = true;
    seg.visible = false;
    scene.add(seg);
  }
  // Smooth circular gravel pads at checkpoints
  for (const pt of ROUTE_POINTS) {
    const pad = new THREE.Mesh(new THREE.CircleGeometry(3.5, 18), pathMat);
    pad.rotation.x = -Math.PI / 2;
    pad.position.set(pt.x, 0.026, pt.z);
    pad.receiveShadow = true;
    pad.visible = false;
    scene.add(pad);
  }

  // =========================================================================
  // ETAPP 1: STALLET (Falu-red Stable Yard + Rykt & Sadel Gate)
  // =========================================================================
  const yardPad = new THREE.Mesh(new THREE.CircleGeometry(18, 28), pathMat);
  yardPad.rotation.x = -Math.PI / 2;
  yardPad.position.set(6, 0.02, 16);
  yardPad.receiveShadow = true;
  yardPad.visible = false;
  scene.add(yardPad);
  for (const [fx, fz, rot] of [
    [-7.2, 8.5, 0.25], [7.2, 8.5, -0.25],
    [-9.5, 2.0, 1.4], [9.5, 2.0, -1.4],
    [-5.8, -5.2, 0.1], [5.8, -5.2, -0.1],
  ] as const) {
    const box = buildFlowerPlanterBox(Math.abs(Math.round(fx * 5 + fz)));
    box.position.set(fx, 0, fz);
    box.rotation.y = rot;
    scene.add(box);
  }
  scene.add(buildPennantGarland(-11, 10, -11, -6, 3.0, 0.45));
  scene.add(buildPennantGarland(11, 10, 11, -6, 3.0, 0.45));

  const faluRed = new THREE.MeshStandardMaterial({
    color: 0xa62620,
    ...(woodTex?.bumpMap ? { bumpMap: woodTex.bumpMap, bumpScale: 0.05 } : {}),
    roughness: 0.8,
  });
  const whiteTrim = new THREE.MeshStandardMaterial({ color: 0xf7f5ef, roughness: 0.68 });
  const darkRoof = new THREE.MeshStandardMaterial({ color: 0x332d29, roughness: 0.86 });
  const woodMat = new THREE.MeshStandardMaterial({
    color: woodTex ? 0xd9be9e : 0x8a5b32,
    ...(woodTex ? { map: woodTex.map, ...(woodTex.bumpMap ? { bumpMap: woodTex.bumpMap, bumpScale: 0.06 } : {}) } : {}),
    roughness: 0.82,
  });
  const darkWood = new THREE.MeshStandardMaterial({
    color: woodTex ? 0x99785a : 0x5d3b1e,
    ...(woodTex ? { map: woodTex.map, ...(woodTex.bumpMap ? { bumpMap: woodTex.bumpMap, bumpScale: 0.06 } : {}) } : {}),
    roughness: 0.86,
  });
  const hayMat = new THREE.MeshStandardMaterial({ color: 0xe3be58, roughness: 0.92 });

  // Main Falu-red Stable Building
  const stable = new THREE.Group();
  const body = new THREE.Mesh(new THREE.BoxGeometry(12, 5.4, 8.6), faluRed);
  body.position.y = 2.7;
  body.castShadow = true;
  body.receiveShadow = true;
  stable.add(body);

  // Pitched roof (2 sloped planes / triangular prism via extrude-free rotated boxes)
  const roofLeft = new THREE.Mesh(new THREE.BoxGeometry(13.2, 0.35, 5.8), darkRoof);
  roofLeft.position.set(0, 6.7, -2.35);
  roofLeft.rotation.x = -0.58;
  roofLeft.castShadow = true;
  const roofRight = new THREE.Mesh(new THREE.BoxGeometry(13.2, 0.35, 5.8), darkRoof);
  roofRight.position.set(0, 6.7, 2.35);
  roofRight.rotation.x = 0.58;
  roofRight.castShadow = true;
  const gableFill = new THREE.Mesh(new THREE.CylinderGeometry(0, 5.2, 2.9, 4), faluRed);
  gableFill.scale.set(1.65, 1, 1.15);
  gableFill.rotation.y = Math.PI / 4;
  gableFill.position.set(0, 6.8, 0);
  stable.add(roofLeft, roofRight, gableFill);

  // White corner trim & double barn doors
  for (const sx of [-5.95, 5.95]) {
    for (const sz of [-4.25, 4.25]) {
      const corner = new THREE.Mesh(new THREE.BoxGeometry(0.32, 5.5, 0.32), whiteTrim);
      corner.position.set(sx, 2.75, sz);
      stable.add(corner);
    }
  }
  const doorFrame = new THREE.Mesh(new THREE.BoxGeometry(3.8, 3.6, 0.25), whiteTrim);
  doorFrame.position.set(0, 1.8, 4.3);
  const doorInterior = new THREE.Mesh(new THREE.BoxGeometry(3.2, 3.3, 0.28), darkWood);
  doorInterior.position.set(0, 1.65, 4.31);
  stable.add(doorFrame, doorInterior);

  // Windows with white trim
  for (const wx of [-3.8, 3.8]) {
    const win = new THREE.Mesh(new THREE.BoxGeometry(1.5, 1.3, 0.22), whiteTrim);
    win.position.set(wx, 3.1, 4.3);
    const pane = new THREE.Mesh(
      new THREE.BoxGeometry(1.15, 0.95, 0.26),
      new THREE.MeshStandardMaterial({ color: 0xffe49e, emissive: 0x705315, emissiveIntensity: 0.35 }),
    );
    pane.position.set(wx, 3.1, 4.3);
    stable.add(win, pane);
  }
  stable.position.set(15, 0, 29);
  stable.rotation.y = -2.45;
  scene.add(stable);

  // Hay bales & water trough by the stable
  for (const [hx, hy, hz, ry] of [
    [-7.5, 0.55, 22.5, 0.2],
    [-8.8, 0.55, 21.1, -0.35],
    [-8.1, 1.55, 21.8, 0.1],
    [8.2, 0.55, 24.5, 0.5],
  ] as [number, number, number, number][]) {
    const bale = new THREE.Mesh(new THREE.BoxGeometry(1.6, 1.05, 1.1), hayMat);
    bale.position.set(hx, hy, hz);
    bale.rotation.y = ry;
    bale.castShadow = true;
    scene.add(bale);
  }

  // Crafted rustic water trough with iron bands, reflective water & flower box
  const trough = new THREE.Group();
  const troughBox = new THREE.Mesh(new THREE.BoxGeometry(2.4, 0.72, 1.05), woodMat);
  troughBox.position.y = 0.36;
  troughBox.castShadow = true;
  const ironMat = new THREE.MeshStandardMaterial({ color: 0x3a3b3e, roughness: 0.45, metalness: 0.75 });
  for (const by of [0.18, 0.56]) {
    const band = new THREE.Mesh(new THREE.BoxGeometry(2.46, 0.06, 1.1), ironMat);
    band.position.y = by;
    trough.add(band);
  }
  const troughWater = new THREE.Mesh(
    new THREE.BoxGeometry(2.16, 0.08, 0.84),
    new THREE.MeshPhysicalMaterial({ color: 0x2ca2d8, roughness: 0.05, metalness: 0.16, clearcoat: 1.0, envMapIntensity: 1.5 }),
  );
  troughWater.position.y = 0.71;
  const tFlower = buildFlowerBox(1.2, 23);
  tFlower.position.set(0, 0, 0.78);
  trough.add(troughBox, troughWater, tFlower);
  trough.position.set(10.8, 0, 14.5);
  trough.rotation.y = -0.72;
  scene.add(trough);

  // Glowing "Rykt & Sadel" preparation gate at CP 0 (0, 0, 2)
  const prepGate = new THREE.Group();
  for (const sx of [-4.2, 4.2]) {
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.26, 4.5, 10), cosyStd(COSY.wood, 0.86));
    post.position.set(sx, 2.25, 0);
    post.castShadow = true;
    const cap = new THREE.Mesh(
      new THREE.SphereGeometry(0.34, 10, 10),
      new THREE.MeshStandardMaterial({ color: 0xffd24a, emissive: 0x805500, emissiveIntensity: 0.4 }),
    );
    cap.position.set(sx, 4.6, 0);
    prepGate.add(post, cap);
  }
  const crossbeam = new THREE.Mesh(new THREE.BoxGeometry(9.2, 0.48, 0.36), faluRed);
  crossbeam.position.set(0, 4.15, 0);
  crossbeam.castShadow = true;
  const prepGateGlow = new THREE.Mesh(
    new THREE.RingGeometry(2.2, 3.6, 28),
    new THREE.MeshBasicMaterial({
      color: 0xffe46b,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.42,
    }),
  );
  prepGateGlow.rotation.x = -Math.PI / 2;
  prepGateGlow.position.set(0, 0.06, 0);
  const lanternBrass = new THREE.MeshStandardMaterial({ color: 0xb88b3a, roughness: 0.28, metalness: 0.86 });
  const lanternBulb = new THREE.MeshStandardMaterial({ color: 0xfff0be, emissive: 0xffc04a, emissiveIntensity: 1.85, roughness: 0.2 });
  for (const lx of [-3.4, 3.4]) {
    const lCap = new THREE.Mesh(new THREE.ConeGeometry(0.22, 0.18, 6), lanternBrass);
    lCap.position.set(lx, 3.85, 0.28);
    const lGlow = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.1, 0.28, 8), lanternBulb);
    lGlow.position.set(lx, 3.64, 0.28);
    prepGate.add(lCap, lGlow);
    const fbox = buildFlowerBox(1.1, lx > 0 ? 14 : 7);
    fbox.position.set(lx > 0 ? 4.35 : -4.35, 0, 0.45);
    prepGate.add(fbox);
  }
  const trimTop = new THREE.Mesh(new THREE.BoxGeometry(9.35, 0.1, 0.42), whiteTrim);
  trimTop.position.set(0, 4.42, 0);
  const trimBot = new THREE.Mesh(new THREE.BoxGeometry(9.35, 0.1, 0.42), whiteTrim);
  trimBot.position.set(0, 3.88, 0);
  const gateCrest = new THREE.Mesh(
    new THREE.TorusGeometry(0.45, 0.1, 10, 20),
    new THREE.MeshStandardMaterial({ color: 0xffd648, emissive: 0xffa810, emissiveIntensity: 0.95, roughness: 0.18, metalness: 0.88 }),
  );
  gateCrest.position.set(0, 4.95, 0);
  prepGate.add(crossbeam, trimTop, trimBot, gateCrest, prepGateGlow);
  prepGate.position.set(CHECKPOINTS[0].x, 0, CHECKPOINTS[0].z);
  scene.add(prepGate);

  // =========================================================================
  // ETAPP 2: RODEON / RIDBANAN (Sandy Arena, Fence, Barrels, Cones, Bunting)
  // =========================================================================
  const sandMat = pathMat;
  const rodeoFloor = new THREE.Mesh(new THREE.PlaneGeometry(46, 42), sandMat);
  rodeoFloor.rotation.x = -Math.PI / 2;
  rodeoFloor.position.set(-13, 0.03, -33);
  rodeoFloor.receiveShadow = true;
  rodeoFloor.visible = false;
  scene.add(rodeoFloor);

  // Fence builder helper (post + 2 rails)
  const addFenceRun = (
    x1: number,
    z1: number,
    x2: number,
    z2: number,
    mat: THREE.Material,
    postSpacing = 4.2,
  ) => {
    const len = Math.hypot(x2 - x1, z2 - z1);
    const segments = Math.max(1, Math.round(len / postSpacing));
    const angle = Math.atan2(x2 - x1, z2 - z1);
    for (let i = 0; i <= segments; i++) {
      const t = i / segments;
      const px = x1 + (x2 - x1) * t;
      const pz = z1 + (z2 - z1) * t;
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.18, 1.35, 0.18), mat);
      post.position.set(px, 0.68, pz);
      post.castShadow = true;
      scene.add(post);
    }
    for (const ry of [0.55, 1.05]) {
      const rail = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.12, len), mat);
      rail.position.set((x1 + x2) / 2, ry, (z1 + z2) / 2);
      rail.rotation.y = angle;
      scene.add(rail);
    }
  };

  // Rodeo arena fence with wide entry gate at (0, -12) and exit gate at (-36, -34)
  addFenceRun(-36, -12, -5.5, -12, woodMat); // South-west wall
  addFenceRun(5.5, -12, 10, -12, woodMat); // South-east wall
  addFenceRun(10, -12, 10, -54, woodMat); // East wall
  addFenceRun(10, -54, -36, -54, woodMat); // North wall
  addFenceRun(-36, -54, -36, -40, woodMat); // West-north wall
  addFenceRun(-36, -26, -36, -12, woodMat); // West-south wall

  // Rodeo barrels (red, blue, yellow)
  const barrelSpecs: [number, number, number][] = [
    [-4.5, -24, 0xd93832],
    [-14, -36, 0x2b74d4],
    [-24, -24, 0xf2be2c],
  ];
  for (const [bx, bz, color] of barrelSpecs) {
    const barrel = new THREE.Mesh(
      new THREE.CylinderGeometry(0.62, 0.62, 1.35, 14),
      new THREE.MeshStandardMaterial({ color, roughness: 0.55 }),
    );
    barrel.position.set(bx, 0.68, bz);
    barrel.castShadow = true;
    const stripe = new THREE.Mesh(
      new THREE.CylinderGeometry(0.64, 0.64, 0.24, 14),
      whiteTrim,
    );
    stripe.position.set(bx, 0.68, bz);
    scene.add(barrel, stripe);
  }

  // Training cones & low wooden jump rail inside Rodeo
  const coneMat = new THREE.MeshStandardMaterial({ color: 0xff6b2b, roughness: 0.5 });
  for (const [cx, cz] of [
    [5.5, -20],
    [5.5, -34],
    [-8, -48],
    [-26, -44],
    [-28, -18],
  ] as [number, number][]) {
    const cone = new THREE.Mesh(new THREE.ConeGeometry(0.32, 0.72, 10), coneMat);
    cone.position.set(cx, 0.36, cz);
    scene.add(cone);
  }

  // Low training jump rail in Rodeo
  const railPole = new THREE.Mesh(
    new THREE.CylinderGeometry(0.08, 0.08, 4.4, 10),
    new THREE.MeshStandardMaterial({ color: 0x2e86de, roughness: 0.5 }),
  );
  railPole.rotation.z = Math.PI / 2;
  railPole.position.set(-14, 0.52, -29);
  railPole.castShadow = true;
  scene.add(railPole);
  // A pair of low standards cradle the rail just below its end caps.
  for (const sign of [-1, 1]) {
    const x = -14 + sign * 2;
    const foot = new THREE.Mesh(new THREE.BoxGeometry(.32, .12, 1.15), woodMat);
    foot.position.set(x, .06, -29);
    const support = new THREE.Mesh(new THREE.BoxGeometry(.24, .33, .24), whiteTrim);
    support.position.set(x, .28, -29);
    foot.castShadow = support.castShadow = true;
    scene.add(foot, support);
  }
  for (const offset of [-1.4, 0, 1.4]) {
    const stripe = new THREE.Mesh(new THREE.CylinderGeometry(.083, .083, .54, 10), whiteTrim);
    stripe.rotation.z = Math.PI / 2;
    stripe.position.set(-14 + offset, .52, -29);
    scene.add(stripe);
  }

  // Festive bunting flags around the Rodeo corners
  const buntingFlags: THREE.Mesh[] = [];
  const buntingColors = [0xff595e, 0xffca3a, 0x8ac926, 0x1982c4, 0xff924c];
  const buntingSpans: [[number, number], [number, number]][] = [
    [
      [-36, -12],
      [-5.5, -12],
    ],
    [
      [10, -12],
      [10, -54],
    ],
    [
      [10, -54],
      [-36, -54],
    ],
  ];
  for (const [[x1, z1], [x2, z2]] of buntingSpans) {
    for (const [px, pz] of [
      [x1, z1],
      [x2, z2],
    ]) {
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.11, 3.8, 8), whiteTrim);
      pole.position.set(px, 1.9, pz);
      scene.add(pole);
    }
    const count = 11;
    const angle = Math.atan2(x2 - x1, z2 - z1);
    for (let i = 1; i < count; i++) {
      const t = i / count;
      const sag = Math.sin(t * Math.PI) * 0.65;
      const flag = new THREE.Mesh(
        new THREE.ConeGeometry(0.32, 0.62, 3),
        new THREE.MeshStandardMaterial({
          color: buntingColors[i % buntingColors.length],
          roughness: 0.6,
        }),
      );
      flag.position.set(x1 + (x2 - x1) * t, 3.55 - sag, z1 + (z2 - z1) * t);
      flag.rotation.x = Math.PI;
      flag.rotation.y = angle;
      scene.add(flag);
      buntingFlags.push(flag);
    }
  }

  // =========================================================================
  // ETAPP 3: SOMMARHAGEN, BÄCKEN & TRÄBRON
  // =========================================================================
  const streamMaterial = new THREE.MeshPhysicalMaterial({
    color: 0x2a8fd6,
    emissive: 0x0b3a63,
    emissiveIntensity: 0.14,
    roughness: 0.05,
    metalness: 0.16,
    clearcoat: 1.0,
    envMapIntensity: 1.5,
  });

  // Winding stream built from smooth segments from x = -112 to x = -10
  for (let x = -112; x < -10; x += 4) {
    const x2 = x + 4.4;
    const z1 = streamCenterZ(x);
    const z2 = streamCenterZ(x2);
    const len = Math.hypot(x2 - x, z2 - z1);
    const seg = new THREE.Mesh(new THREE.PlaneGeometry(len + 0.8, 6.8), streamMaterial);
    seg.rotation.x = -Math.PI / 2;
    seg.rotation.z = -Math.atan2(z2 - z1, x2 - x);
    seg.position.set((x + x2) / 2, 0.04, (z1 + z2) / 2);
    scene.add(seg);
  }

  // Scenic Farm Pond in the center of the farm loop
  const pondMaterial = streamMaterial.clone();
  const pond = new THREE.Mesh(new THREE.CircleGeometry(POND_RADIUS, 28), pondMaterial);
  pond.rotation.x = -Math.PI / 2;
  pond.position.set(POND_CENTER.x, 0.045, POND_CENTER.z);
  scene.add(pond);

  // Decorative stones around the pond edge
  const rockMat = new THREE.MeshStandardMaterial({ color: 0x8d8f8e, roughness: 0.9 });
  for (let i = 0; i < 16; i++) {
    const a = (i / 16) * Math.PI * 2;
    const rx = POND_CENTER.x + Math.cos(a) * (POND_RADIUS + 0.3);
    const rz = POND_CENTER.z + Math.sin(a) * (POND_RADIUS + 0.3);
    const rock = new THREE.Mesh(new THREE.DodecahedronGeometry(0.65 + (i % 3) * 0.25, 0), rockMat);
    rock.scale.set(1.2, 0.65, 1.0);
    rock.position.set(rx, 0.28, rz);
    scene.add(rock);
  }

  // Arched Wooden Bridge at (-36, -78)
  const bridge = new THREE.Group();
  const plankCount = 13;
  for (let i = 0; i < plankCount; i++) {
    const t = i / (plankCount - 1); // 0..1
    const lz = (t - 0.5) * 12.2;
    const archY = 0.26 + Math.sin(t * Math.PI) * 0.44;
    const plank = new THREE.Mesh(new THREE.BoxGeometry(7.2, 0.24, 0.88), woodMat);
    plank.position.set(0, archY, lz);
    plank.castShadow = true;
    plank.receiveShadow = true;
    bridge.add(plank);
  }
  for (const side of [-3.4, 3.4]) {
    for (let i = 0; i <= 4; i++) {
      const t = i / 4;
      const lz = (t - 0.5) * 11.4;
      const archY = 0.26 + Math.sin(t * Math.PI) * 0.44;
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.24, 1.35, 0.24), darkWood);
      post.position.set(side, archY + 0.65, lz);
      post.castShadow = true;
      bridge.add(post);
    }
    const rail = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.16, 12.0), darkWood);
    rail.position.set(side, 1.48, 0);
    bridge.add(rail);
  }
  bridge.position.set(BRIDGE_CENTER.x, 0, BRIDGE_CENTER.z);
  bridge.rotation.y = 0.58;
  scene.add(bridge);

  // =========================================================================
  // ETAPP 4: ÄPPELODLINGEN & SKOGSGLÄNTAN
  // =========================================================================
  const orchardTrees: OrchardTree[] = [];
  const droppedApples: DroppedApple[] = [];
  const appleTreeCoords: [number, number][] = [
    [-4, -96],
    [6, -100],
    [16, -99],
    [26, -96],
    [10, -83],
    [22, -83],
    [32, -86],
    [38, -77],
  ];
  const appleLeafMat = new THREE.MeshStandardMaterial({ color: 0x439134, roughness: 0.82 });
  const goldAppleMat = new THREE.MeshStandardMaterial({
    color: 0xffd242,
    emissive: 0xffa812,
    emissiveIntensity: 1.05,
    roughness: 0.2,
    metalness: 0.72,
  });

  for (let idx = 0; idx < appleTreeCoords.length; idx++) {
    const [tx, tz] = appleTreeCoords[idx];
    const built = buildOrganicDeciduousTree("apple", idx * 17 + 9);
    built.group.position.set(tx, 0, tz);
    built.group.scale.setScalar(1.18);
    scene.add(built.group);
    const canopyApples = built.apples.slice(0, 4);
    orchardTrees.push({ x: tx, z: tz, applesLeft: canopyApples.length, canopyApples });
  }

  // Instanced Nordic Pines & White Birches for Skogsgläntan and farm perimeter (smooth 60fps!)
  const pineCoords: [number, number, number][] = [];
  const birchCoords: [number, number, number][] = [];

  // Skogsgläntan pine & birch grove
  const groveSamples: [number, number, number][] = [
    [42, -78, 1.15],
    [52, -82, 1.3],
    [62, -76, 1.2],
    [68, -64, 1.35],
    [66, -48, 1.1],
    [44, -46, 1.05],
    [72, -32, 1.25],
    [68, -14, 1.15],
    [66, 8, 1.2],
    // Meadow & perimeter trees
    [-72, -40, 1.2],
    [-76, -66, 1.3],
    [-64, -92, 1.25],
    [-28, -104, 1.2],
    [46, -98, 1.3],
    [-56, -12, 1.1],
    [-46, 14, 1.15],
    [-22, 32, 1.1],
    [34, 34, 1.2],
  ];
  groveSamples.forEach(([x, z, scale], idx) => {
    if (idx % 3 === 0) birchCoords.push([x, z, scale]);
    else pineCoords.push([x, z, scale]);
  });

  // Add outer woodland ring
  for (let i = 0; i < 36; i++) {
    const ang = (i / 36) * Math.PI * 2;
    const rad = 96 + (i % 3) * 10;
    const x = Math.cos(ang) * rad;
    const z = -34 + Math.sin(ang) * rad;
    const scale = 1.0 + (i % 4) * 0.16;
    if (i % 3 === 0) birchCoords.push([x, z, scale]);
    else pineCoords.push([x, z, scale]);
  }

  const dummy = new THREE.Object3D();

  // Instanced Pines
  // Cartoon pines & birches replaced by the realistic golf forest in swedishCountryside

  // Instanced Summer Wildflowers across Sommarhagen & Galoppsträckan
  const flowerCount = 120;
  const flowerMesh = new THREE.InstancedMesh(
    new THREE.DodecahedronGeometry(0.24, 0),
    new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.6 }),
    flowerCount,
  );
  const flowerPalette = [
    new THREE.Color(0xffe14d),
    new THREE.Color(0xff7eb3),
    new THREE.Color(0xffffff),
    new THREE.Color(0xb388ff),
  ];
  for (let i = 0; i < flowerCount; i++) {
    const side = i < 65 ? -1 : 1;
    const fx = side < 0 ? -74 + ((i * 19.3) % 42) : 28 + ((i * 17.7) % 36);
    const fz = side < 0 ? -70 + ((i * 23.1) % 55) : -48 + ((i * 21.3) % 72);
    dummy.position.set(fx, 0.22, fz);
    dummy.scale.setScalar(0.75 + (i % 4) * 0.22);
    dummy.updateMatrix();
    flowerMesh.setMatrixAt(i, dummy.matrix);
    flowerMesh.setColorAt(i, flowerPalette[i % flowerPalette.length]);
  }
  scene.add(flowerMesh);

  // =========================================================================
  // ETAPP 5: GALOPPSTRÄCKAN HEM & MÅLPORTALEN
  // =========================================================================
  // Crisp white Swedish farmyard fence lining the eastern gallop straightaway
  addFenceRun(57, -46, 55, 8, whiteTrim, 4.5);
  addFenceRun(55, 8, 28, 24, whiteTrim, 4.5);

  // Grand Flower-Decorated Målportal at CP 9 (16, 0, 16)
  const finishPortal = new THREE.Group();
  for (const sx of [-4.6, 4.6]) {
    const pillar = new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.32, 5.2, 10), whiteTrim);
    pillar.position.set(sx, 2.6, 0);
    pillar.castShadow = true;
    finishPortal.add(pillar);
    // Flower garland clusters climbing pillars
    for (let f = 0; f < 4; f++) {
      const fl = new THREE.Mesh(
        new THREE.SphereGeometry(0.32, 8, 8),
        new THREE.MeshStandardMaterial({
          color: buntingColors[f % buntingColors.length],
          roughness: 0.55,
        }),
      );
      fl.position.set(sx, 1.0 + f * 1.1, 0.25);
      finishPortal.add(fl);
    }
  }
  const finishBeam = new THREE.Mesh(new THREE.BoxGeometry(10.2, 0.65, 0.42), faluRed);
  finishBeam.position.set(0, 4.85, 0);
  finishBeam.castShadow = true;
  finishPortal.add(finishBeam);

  // Spinning golden rosette crest atop Målportalen
  const finishRosette = new THREE.Group();
  const crest = new THREE.Mesh(
    new THREE.CylinderGeometry(0.9, 0.9, 0.18, 16),
    new THREE.MeshStandardMaterial({
      color: 0xffd24a,
      emissive: 0x996500,
      emissiveIntensity: 0.45,
      roughness: 0.3,
    }),
  );
  crest.rotation.x = Math.PI / 2;
  finishRosette.add(crest);
  finishRosette.position.set(0, 5.85, 0);
  finishPortal.add(finishRosette);

  finishPortal.position.set(CHECKPOINTS[9].x, 0, CHECKPOINTS[9].z);
  finishPortal.rotation.y = 0.72;
  scene.add(finishPortal);

  // =========================================================================
  // DYNAMIC GOLDEN TRAIL BEACON (Guides kids to the next checkpoint!)
  // =========================================================================
  const beaconGroup = new THREE.Group();
  const beaconRing = new THREE.Mesh(
    new THREE.RingGeometry(1.7, 2.5, 32),
    new THREE.MeshBasicMaterial({
      color: 0xffe46b,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.85,
    }),
  );
  beaconRing.rotation.x = -Math.PI / 2;
  beaconRing.position.y = 0.08;

  // Keep the golden checkpoint glow low, around the gate itself. The old 9.5 m column rose
  // far above the 4.5 m gate and drew a pale vertical band straight up through the sky.
  const beaconBeam = new THREE.Mesh(
    new THREE.CylinderGeometry(0.7, 1.8, 3.6, 16, 1, true),
    new THREE.MeshBasicMaterial({
      color: 0xffe46b,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.1,
      depthWrite: false,
    }),
  );
  beaconBeam.position.y = 1.8;
  beaconGroup.add(beaconRing, beaconBeam);
  beaconGroup.position.set(CHECKPOINTS[0].x, 0, CHECKPOINTS[0].z);
  scene.add(beaconGroup);

  const particles = new FarmParticles();
  scene.add(particles.group);

  const spawnDroppedApple = (tree: OrchardTree, dropX: number, dropZ: number): DroppedApple => {
    const g = new THREE.Group();
    const fruit = new THREE.Mesh(new THREE.SphereGeometry(0.32, 12, 10), goldAppleMat);
    const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.2, 6), darkWood);
    stem.position.y = 0.34;
    const leaf = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.06, 0.12), appleLeafMat);
    leaf.position.set(0.14, 0.38, 0);
    g.add(fruit, stem, leaf);
    g.position.set(tree.x, 3.6, tree.z);
    scene.add(g);

    const dx = dropX - tree.x;
    const dz = dropZ - tree.z;
    const dist = Math.max(1, Math.hypot(dx, dz));
    const speed = Math.min(4.2, dist * 0.55);
    const item: DroppedApple = {
      mesh: g,
      pos: g.position.clone(),
      vel: new THREE.Vector3((dx / dist) * speed, 2.5, (dz / dist) * speed),
      eaten: false,
      settled: false,
    };
    droppedApples.push(item);
    return item;
  };

  // Forest Walk woodland framing the whole farm route: birches, oaks, rocks, flowers and animals.
  const trailPts = ROUTE_POINTS.map((p) => ({ x: p.x, z: p.z }));
  const nearTrail = (x: number, z: number, d: number) => {
    for (let k = 0; k < trailPts.length - 1; k++) {
      const a = trailPts[k], b = trailPts[k + 1];
      const dx = b.x - a.x, dz = b.z - a.z;
      const l2 = dx * dx + dz * dz || 1;
      const t = Math.max(0, Math.min(1, ((x - a.x) * dx + (z - a.z) * dz) / l2));
      if (Math.hypot(x - (a.x + dx * t), z - (a.z + dz * t)) < d) return true;
    }
    return false;
  };
  const woodland = buildCosyWoodland({
    seed: 161,
    minX: -170,
    maxX: 170,
    minZ: -200,
    maxZ: 120,
    spacing: 6.4,
    keepOut: (x, z) =>
      nearTrail(x, z, 9) ||
      (x > -42 && x < 16 && z > -58 && z < -8) || // riding arena
      (x > -14 && x < 20 && z > 0 && z < 30) || // stable yard
      (Math.hypot(x - POND_CENTER.x, z - POND_CENTER.z) < POND_RADIUS + 5) ||
      (x > -50 && x < -22 && z > -90 && z < -66) || // bridge & stream
      (x > -10 && x < 42 && z > -104 && z < -74), // apple orchard
    animals: [
      { kind: "rabbit", x: -12, z: 12, faceYaw: 0.8 },
      { kind: "deer", x: 30, z: -40, faceYaw: -1.6 },
      { kind: "fox", x: -60, z: -30, faceYaw: 1.2 },
      { kind: "squirrel", x: 40, z: -84, faceYaw: 2.4 },
    ],
  });
  scene.add(woodland.group);

  scene.add(
    scatterCosyDetails({
      seed: 77,
      count: 170,
      area: { minX: -90, maxX: 90, minZ: -120, maxZ: 50 },
      keepOut: (x, z) =>
        nearTrail(x, z, 4.2) ||
        (x > -37 && x < 11 && z > -55 && z < -11) ||
        (x > -8 && x < 14 && z > 4 && z < 26),
    }),
  );

  applyCosyAtmosphere(scene, { fogNear: 120, fogFar: 420 });
  scene.add(buildCosyFraming({ seed: 307, camX: 0, camZ: 28, side: 11, fenceReturns: true }));
  // Structural cosy landscape shared with Hopptavling, kept well away from the riding route.
  {
    const route = ROUTE_POINTS;
    const nearRoute = (x: number, z: number) => {
      for (let i = 0; i < route.length; i++) {
        const a = route[i];
        const b = route[(i + 1) % route.length];
        const dx = b.x - a.x, dz = b.z - a.z;
        const l2 = dx * dx + dz * dz || 1;
        const t = Math.max(0, Math.min(1, ((x - a.x) * dx + (z - a.z) * dz) / l2));
        if (Math.hypot(x - (a.x + dx * t), z - (a.z + dz * t)) < 15) return true;
      }
      return Math.hypot(x - POND_CENTER.x, z - POND_CENTER.z) < POND_RADIUS + 8;
    };
    scene.add(buildCosyLandscape({ seed: 516, camZ: 28, sideX: 32, farAhead: 140, farHeight: 11, bankHeight: 7, keepOut: nearRoute }).group);
    // Low clover and flower clusters on the foreground verges; the central lane and horse stay clear.
    scene.add(buildCosyMeadowDressing({
      seed: 617,
      keepOut: (x, z) => Math.abs(x) < 3.6 || Math.hypot(x + 3.2, z - 17.4) < 2.6 || Math.hypot(x - POND_CENTER.x, z - POND_CENTER.z) < POND_RADIUS + 2,
      clover: [[-5.2, 19.5], [-6.8, 17], [4.6, 20], [6.4, 18.2], [5.2, 15.5], [-6.2, 13.5], [8.5, 14], [4.4, 12]],
      flowerAreas: [
        { minX: -7.5, maxX: -4.5, minZ: 19, maxZ: 21.5, count: 2 },
        { minX: -9, maxX: -6, minZ: 12, maxZ: 17.5, count: 4 },
        { minX: 4.5, maxX: 8.5, minZ: 12, maxZ: 21, count: 7 },
      ],
    }));
  }

  return {
    streamMaterial,
    pondMaterial,
    beaconGroup,
    beaconRing,
    beaconBeam,
    prepGateGlow,
    finishRosette,
    buntingFlags,
    orchardTrees,
    droppedApples,
    particles,

    moveBeaconTo(x: number, y: number, z: number): void {
      beaconGroup.position.set(x, y, z);
    },

    shakeNearbyApples(x: number, z: number): DroppedApple[] {
      const freshlyDropped: DroppedApple[] = [];
      for (const tree of orchardTrees) {
        if (tree.applesLeft <= 0) continue;
        const d = Math.hypot(tree.x - x, tree.z - z);
        if (d <= 15) {
          tree.applesLeft -= 1;
          const hidden = tree.canopyApples[tree.applesLeft];
          if (hidden) hidden.visible = false;
          const targetX = x + (Math.random() - 0.5) * 3.2;
          const targetZ = z + (Math.random() - 0.5) * 3.2;
          freshlyDropped.push(spawnDroppedApple(tree, targetX, targetZ));
          particles.burst(new THREE.Vector3(tree.x, 3.6, tree.z), 12, [0xffcf33, 0xfff099, 0x67b842], 2, 5.5, 2.5);
        }
      }
      return freshlyDropped;
    },

    resetApples(): void {
      for (const d of droppedApples) {
        scene.remove(d.mesh);
      }
      droppedApples.length = 0;
      for (const tree of orchardTrees) {
        tree.applesLeft = tree.canopyApples.length;
        for (const a of tree.canopyApples) a.visible = true;
      }
    },

    update(dt: number, elapsed: number): void {
      const shimmer = 0.16 + Math.sin(elapsed * 2.6) * 0.06;
      streamMaterial.emissiveIntensity = shimmer;
      pondMaterial.emissiveIntensity = shimmer;

      // Drift golden pollen motes gently in the summer breeze
      for (let i = 0; i < pollenSeeds.length; i++) {
        const ps = pollenSeeds[i];
        pollenDummy.position.set(
          ps.x + Math.sin(elapsed * 0.45 + ps.phase) * 2.4,
          ps.y + Math.cos(elapsed * 0.7 + ps.phase) * 0.8,
          ps.z + Math.cos(elapsed * 0.38 + ps.phase) * 2.0,
        );
        pollenDummy.scale.setScalar(0.75 + Math.sin(elapsed * 2.1 + ps.phase) * 0.25);
        pollenDummy.updateMatrix();
        pollenMesh.setMatrixAt(i, pollenDummy.matrix);
      }
      pollenMesh.instanceMatrix.needsUpdate = true;

      const pulse = 1 + Math.sin(elapsed * 3.4) * 0.09;
      beaconRing.scale.setScalar(pulse);
      beaconBeam.rotation.y += dt * 0.8;
      finishRosette.rotation.y += dt * 1.4;

      for (let i = 0; i < buntingFlags.length; i++) {
        buntingFlags[i].rotation.z = Math.sin(elapsed * 3.5 + i * 0.6) * 0.14;
      }

      for (const apple of droppedApples) {
        if (apple.eaten) continue;
        if (!apple.settled) {
          apple.vel.y -= 9.8 * dt;
          apple.pos.addScaledVector(apple.vel, dt);
          if (apple.pos.y <= 0.32) {
            apple.pos.y = 0.32;
            apple.vel.y *= -0.35;
            apple.vel.x *= 0.65;
            apple.vel.z *= 0.65;
            if (Math.abs(apple.vel.y) < 0.25 && Math.hypot(apple.vel.x, apple.vel.z) < 0.2) {
              apple.settled = true;
            }
          }
          apple.mesh.position.copy(apple.pos);
        } else {
          apple.mesh.rotation.y += dt * 2.2;
        }
      }

      particles.update(dt);
    },

    dispose(): void {
      particles.dispose();
    },
  };
}

