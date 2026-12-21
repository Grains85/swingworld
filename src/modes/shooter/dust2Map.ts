import * as THREE from "three";
import type { Dust2TextureBundle } from "./dust2Textures";
import type { BotSpawnSpec } from "./tacticalBot";

export type Dust2SectorSpec = {
  id: string;
  name: string;
  callout: string;
  cameraPos: THREE.Vector3;
  lookTarget: THREE.Vector3;
  fov: number;
  /** Waypoints from previous sector to this vantage point for smooth rail glide. */
  railApproach: THREE.Vector3[];
  bots: BotSpawnSpec[];
  /** Optional wallbangable wood volumes (e.g. Mid Double Doors edges). */
  wallbangBoxes: THREE.Box3[];
  /** Solid meshes for bullet miss raycasting in this sector. */
  colliders: THREE.Mesh[];
};

export type Dust2MapResult = {
  group: THREE.Group;
  sectors: Dust2SectorSpec[];
  dispose: () => void;
};

type MatPalette = {
  sandstone: THREE.MeshStandardMaterial;
  sandstoneDark: THREE.MeshStandardMaterial;
  ground: THREE.MeshStandardMaterial;
  crate: THREE.MeshStandardMaterial;
  doorWood: THREE.MeshStandardMaterial;
  metalBlue: THREE.MeshStandardMaterial;
  concrete: THREE.MeshStandardMaterial;
  terracotta: THREE.MeshStandardMaterial;
  barrelRed: THREE.MeshStandardMaterial;
  barrelGreen: THREE.MeshStandardMaterial;
  palmTrunk: THREE.MeshStandardMaterial;
  palmLeaf: THREE.MeshStandardMaterial;
  siteA: THREE.MeshStandardMaterial;
  siteB: THREE.MeshStandardMaterial;
  shadowArch: THREE.MeshStandardMaterial;
};

function createPalette(tex: Dust2TextureBundle | null): MatPalette {
  return {
    sandstone: new THREE.MeshStandardMaterial({
      color: tex ? 0xffffff : 0xd9be94,
      map: tex?.sandstone ?? null,
      bumpMap: tex?.sandstoneBump ?? null,
      bumpScale: 0.06,
      roughness: 0.88,
      metalness: 0.02,
    }),
    sandstoneDark: new THREE.MeshStandardMaterial({
      color: 0xb8996e,
      map: tex?.sandstone ?? null,
      bumpMap: tex?.sandstoneBump ?? null,
      bumpScale: 0.05,
      roughness: 0.9,
      metalness: 0.02,
    }),
    ground: new THREE.MeshStandardMaterial({
      color: tex ? 0xffffff : 0xcfb487,
      map: tex?.ground ?? null,
      roughness: 0.94,
      metalness: 0.01,
    }),
    crate: new THREE.MeshStandardMaterial({
      color: tex ? 0xffffff : 0xa67b48,
      map: tex?.crate ?? null,
      roughness: 0.82,
      metalness: 0.05,
    }),
    doorWood: new THREE.MeshStandardMaterial({
      color: tex ? 0xffffff : 0x5f4128,
      map: tex?.doorWood ?? null,
      roughness: 0.86,
      metalness: 0.08,
    }),
    metalBlue: new THREE.MeshStandardMaterial({
      color: tex ? 0xffffff : 0x2b4d63,
      map: tex?.metalBlue ?? null,
      roughness: 0.56,
      metalness: 0.48,
    }),
    concrete: new THREE.MeshStandardMaterial({
      color: tex ? 0xffffff : 0xb9aa92,
      map: tex?.concrete ?? null,
      roughness: 0.9,
      metalness: 0.03,
    }),
    terracotta: new THREE.MeshStandardMaterial({
      color: 0x9c4d32,
      roughness: 0.84,
      metalness: 0.04,
    }),
    barrelRed: new THREE.MeshStandardMaterial({
      color: 0xd9534f,
      map: tex?.metalBlue ?? null,
      roughness: 0.48,
      metalness: 0.56,
    }),
    barrelGreen: new THREE.MeshStandardMaterial({
      color: 0x678f5c,
      map: tex?.metalBlue ?? null,
      roughness: 0.5,
      metalness: 0.52,
    }),
    palmTrunk: new THREE.MeshStandardMaterial({
      color: 0x7a5c3c,
      roughness: 0.94,
    }),
    palmLeaf: new THREE.MeshStandardMaterial({
      color: 0x4b7438,
      roughness: 0.78,
      side: THREE.DoubleSide,
    }),
    siteA: new THREE.MeshStandardMaterial({
      color: tex ? 0xffffff : 0xc83e2b,
      map: tex?.siteA ?? null,
      roughness: 0.86,
    }),
    siteB: new THREE.MeshStandardMaterial({
      color: tex ? 0xffffff : 0xc83e2b,
      map: tex?.siteB ?? null,
      roughness: 0.86,
    }),
    shadowArch: new THREE.MeshStandardMaterial({
      color: 0x5c4a36,
      roughness: 0.95,
    }),
  };
}

export function buildDust2Map(tex: Dust2TextureBundle | null): Dust2MapResult {
  const group = new THREE.Group();
  const mats = createPalette(tex);
  const disposables: (THREE.BufferGeometry | THREE.Material)[] = Object.values(mats);

  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    disposables.push(g);
    return g;
  };

  // Shared desert floor plane spanning all 5 sectors
  const floorGeo = trackGeo(new THREE.PlaneGeometry(320, 140));
  const floor = new THREE.Mesh(floorGeo, mats.ground);
  floor.rotation.x = -Math.PI / 2;
  floor.position.set(92, 0, -2);
  floor.receiveShadow = true;
  group.add(floor);

  const addBox = (
    parent: THREE.Group,
    colliders: THREE.Mesh[],
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    mat: THREE.Material,
    castShadow = true,
  ): THREE.Mesh => {
    const mesh = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(w, h, d)), mat);
    mesh.position.set(x, y, z);
    mesh.castShadow = castShadow;
    mesh.receiveShadow = true;
    parent.add(mesh);
    colliders.push(mesh);
    return mesh;
  };

  const addBarrel = (parent: THREE.Group, colliders: THREE.Mesh[], x: number, y: number, z: number, red: boolean) => {
    const mesh = new THREE.Mesh(
      trackGeo(new THREE.CylinderGeometry(0.36, 0.36, 1.08, 14)),
      red ? mats.barrelRed : mats.barrelGreen,
    );
    mesh.position.set(x, y + 0.54, z);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    parent.add(mesh);
    colliders.push(mesh);
  };

  const addPalm = (parent: THREE.Group, x: number, y: number, z: number, height = 7.8) => {
    const palm = new THREE.Group();
    palm.position.set(x, y, z);
    const trunk = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.18, 0.32, height, 8)), mats.palmTrunk);
    trunk.position.y = height * 0.5;
    trunk.rotation.z = 0.06;
    trunk.castShadow = true;
    palm.add(trunk);

    const frondGeo = trackGeo(new THREE.ConeGeometry(0.55, 2.9, 4));
    for (let i = 0; i < 7; i++) {
      const angle = (i / 7) * Math.PI * 2;
      const frond = new THREE.Mesh(frondGeo, mats.palmLeaf);
      frond.position.set(Math.cos(angle) * 1.15, height - 0.1, Math.sin(angle) * 1.15);
      frond.rotation.z = -1.18;
      frond.rotation.y = -angle;
      frond.castShadow = true;
      palm.add(frond);
    }
    parent.add(palm);
  };

  const addArch = (
    parent: THREE.Group,
    colliders: THREE.Mesh[],
    cx: number,
    baseY: number,
    cz: number,
    spanW: number,
    height: number,
    depth: number,
  ) => {
    const pillarW = 1.4;
    addBox(parent, colliders, cx - spanW * 0.5 - pillarW * 0.5, baseY + height * 0.5, cz, pillarW, height, depth, mats.sandstone);
    addBox(parent, colliders, cx + spanW * 0.5 + pillarW * 0.5, baseY + height * 0.5, cz, pillarW, height, depth, mats.sandstone);
    addBox(parent, colliders, cx, baseY + height + 0.9, cz, spanW + pillarW * 2, 1.8, depth, mats.sandstone);
    // Decorative stone cornice
    addBox(parent, colliders, cx, baseY + height + 1.85, cz, spanW + pillarW * 2 + 0.3, 0.28, depth + 0.25, mats.concrete, false);
  };

  const addWallDetail = (parent: THREE.Group, colliders: THREE.Mesh[], x: number, zStart: number, zEnd: number, sideSign: number) => {
    for (let z = zStart; z <= zEnd; z += 7.5) {
      // Sandstone pilaster column
      addBox(parent, colliders, x + sideSign * 1.48, 4.2, z, 0.36, 8.2, 0.72, mats.concrete);
      // Recessed upper desert window
      addBox(parent, colliders, x + sideSign * 1.44, 5.5, z + 3.6, 0.16, 1.5, 1.15, mats.shadowArch, false);
      addBox(parent, colliders, x + sideSign * 1.52, 4.7, z + 3.6, 0.32, 0.16, 1.45, mats.concrete, false);
    }
  };

  // =========================================================================
  // SECTOR 1: MID DOUBLE DOORS (x = 0)
  // =========================================================================
  const s1Group = new THREE.Group();
  const s1Col: THREE.Mesh[] = [floor];
  group.add(s1Group);

  // Left & Right tall sandstone canyon walls framing Mid alley
  addBox(s1Group, s1Col, -6.4, 4.2, -2, 2.8, 8.4, 42, mats.sandstone);
  addBox(s1Group, s1Col, 6.4, 4.5, -2, 2.8, 9.0, 42, mats.sandstone);
  // Cornice trims & stepped desert rooftops
  addBox(s1Group, s1Col, -6.4, 8.55, -2, 3.1, 0.35, 42.2, mats.concrete, false);
  addBox(s1Group, s1Col, 6.4, 9.15, -2, 3.1, 0.35, 42.2, mats.concrete, false);
  addWallDetail(s1Group, s1Col, -6.4, -14, 10, 1);
  addWallDetail(s1Group, s1Col, 6.4, -14, 10, -1);
  // Left terracotta awning & shadowed doorway recess
  addBox(s1Group, s1Col, -4.6, 3.4, 3.5, 1.2, 0.18, 4.6, mats.terracotta);
  addBox(s1Group, s1Col, -5.05, 1.6, 3.5, 0.2, 3.2, 2.4, mats.shadowArch, false);

  // Iconic Mid Double Doors at z = -8.0 with crisp 1.48 m central sniper gap!
  const leftDoor = addBox(s1Group, s1Col, -2.55, 2.05, -8.0, 3.62, 4.1, 0.34, mats.doorWood);
  const rightDoor = addBox(s1Group, s1Col, 2.55, 2.05, -8.0, 3.62, 4.1, 0.34, mats.doorWood);
  // Sandstone lintel & upper wall above the Mid Doors
  addBox(s1Group, s1Col, 0, 5.5, -8.0, 10.6, 2.8, 1.1, mats.sandstone);
  addBox(s1Group, s1Col, 0, 4.15, -8.0, 10.8, 0.26, 1.3, mats.concrete, false);

  // Wallbangable inner wooden edges of Mid Double Doors
  const s1Wallbang: THREE.Box3[] = [
    new THREE.Box3(new THREE.Vector3(-1.45, 0, -8.35), new THREE.Vector3(-0.72, 4.1, -7.65)),
    new THREE.Box3(new THREE.Vector3(0.72, 0, -8.35), new THREE.Vector3(1.45, 4.1, -7.65)),
  ];
  void leftDoor;
  void rightDoor;

  // Sunlit courtyard & far CT-Mid wall visible right through the Mid Doors gap!
  addBox(s1Group, s1Col, 0, 3.6, -22, 16, 7.2, 1.8, mats.sandstoneDark);
  addBox(s1Group, s1Col, -3.4, 0.9, -15.2, 1.8, 1.8, 1.8, mats.crate);
  addBox(s1Group, s1Col, 3.2, 0.9, -14.8, 1.8, 1.8, 1.8, mats.crate);

  // Mid alley cover crates & barrels
  addBox(s1Group, s1Col, 3.4, 0.85, -2.0, 1.7, 1.7, 1.7, mats.crate);
  addBox(s1Group, s1Col, 3.6, 2.35, -2.2, 1.3, 1.3, 1.3, mats.crate);
  addBox(s1Group, s1Col, -3.7, 0.8, -4.4, 1.6, 1.6, 1.6, mats.crate);
  addBarrel(s1Group, s1Col, -4.1, 0, 0.8, true);
  addBarrel(s1Group, s1Col, 4.2, 0, 4.0, false);
  addPalm(s1Group, 7.8, 0, -14, 11.5);
  addPalm(s1Group, -8.2, 0, -18, 10.8);

  // =========================================================================
  // SECTOR 2: LONG A & PIT (x = 46)
  // =========================================================================
  const s2X = 46;
  const s2Group = new THREE.Group();
  const s2Col: THREE.Mesh[] = [floor];
  group.add(s2Group);

  // Wide sunlit Long A corridor walls
  addBox(s2Group, s2Col, s2X - 9.2, 4.4, -2, 2.6, 8.8, 44, mats.sandstone);
  addBox(s2Group, s2Col, s2X + 9.2, 4.8, -2, 2.6, 9.6, 44, mats.sandstone);
  addBox(s2Group, s2Col, s2X, 4.2, -23, 20, 8.4, 2.2, mats.sandstoneDark);
  addArch(s2Group, s2Col, s2X, 0, -17.5, 8.6, 4.6, 1.6);
  addWallDetail(s2Group, s2Col, s2X - 9.2, -16, 10, 1);
  addWallDetail(s2Group, s2Col, s2X + 9.2, -16, 10, -1);

  // Iconic blue metal dumpster / container on the right of Long A!
  addBox(s2Group, s2Col, s2X + 4.3, 0.95, -4.2, 2.6, 1.9, 4.2, mats.metalBlue);
  // Sloped Pit curb wall on the left
  addBox(s2Group, s2Col, s2X - 6.2, 0.55, 2.0, 3.2, 1.1, 10.0, mats.concrete);
  // Wooden crate stack on left-mid Long A
  addBox(s2Group, s2Col, s2X - 4.4, 0.9, -7.8, 1.8, 1.8, 1.8, mats.crate);
  addBox(s2Group, s2Col, s2X - 4.8, 2.5, -8.0, 1.4, 1.4, 1.4, mats.crate);
  addBox(s2Group, s2Col, s2X + 5.2, 0.85, -12.6, 1.7, 1.7, 1.7, mats.crate);
  addBarrel(s2Group, s2Col, s2X - 3.0, 0, -6.4, true);
  addBarrel(s2Group, s2Col, s2X + 2.6, 0, -1.6, false);
  addPalm(s2Group, s2X + 10.5, 0, -10, 12.2);
  addPalm(s2Group, s2X - 10.2, 0, -16, 11.4);

  // =========================================================================
  // SECTOR 3: SHORT A / CATWALK (x = 92)
  // =========================================================================
  const s3X = 92;
  const s3Y = 1.6;
  const s3Group = new THREE.Group();
  const s3Col: THREE.Mesh[] = [floor];
  group.add(s3Group);

  // Elevated Catwalk stone deck
  addBox(s3Group, s3Col, s3X, s3Y * 0.5, -1, 12.0, s3Y, 40, mats.concrete);
  // Left tall building wall & right low tactical parapet overlooking Mid
  addBox(s3Group, s3Col, s3X - 7.0, s3Y + 4.0, -2, 2.2, 8.0, 40, mats.sandstone);
  addBox(s3Group, s3Col, s3X + 5.8, s3Y + 0.7, -2, 0.65, 1.4, 38, mats.sandstone);
  addBox(s3Group, s3Col, s3X + 5.8, s3Y + 1.45, -2, 0.8, 0.18, 38.2, mats.concrete, false);
  // Catwalk sandstone archways & A-Site skyline behind
  addArch(s3Group, s3Col, s3X - 0.5, s3Y, -10.5, 6.8, 3.8, 1.4);
  addBox(s3Group, s3Col, s3X, s3Y + 3.6, -21, 18, 7.4, 2.0, mats.sandstoneDark);

  // Catwalk crates & Short A stairs blocks
  addBox(s3Group, s3Col, s3X + 2.8, s3Y + 0.85, -3.5, 1.7, 1.7, 1.7, mats.crate);
  addBox(s3Group, s3Col, s3X + 3.1, s3Y + 2.35, -3.7, 1.3, 1.3, 1.3, mats.crate);
  addBox(s3Group, s3Col, s3X - 3.3, s3Y + 0.8, -7.2, 1.6, 1.6, 1.6, mats.crate);
  addBarrel(s3Group, s3Col, s3X - 4.4, s3Y, 1.2, false);
  addPalm(s3Group, s3X + 9.2, 0, -8, 11.8);

  // =========================================================================
  // SECTOR 4: A SITE & GOOSE (x = 138)
  // =========================================================================
  const s4X = 138;
  const s4Y = 0.7;
  const s4Group = new THREE.Group();
  const s4Col: THREE.Mesh[] = [floor];
  group.add(s4Group);

  // Raised Bomb Site A concrete platform + ramp
  addBox(s4Group, s4Col, s4X, s4Y * 0.5, -8.5, 16.5, s4Y, 16.0, mats.concrete);
  // Enclosure walls + Goose corner alcove
  addBox(s4Group, s4Col, s4X - 9.6, 4.2, -3, 2.4, 8.4, 40, mats.sandstone);
  addBox(s4Group, s4Col, s4X + 9.6, 4.5, -3, 2.4, 9.0, 40, mats.sandstone);
  addBox(s4Group, s4Col, s4X, 4.4, -18.5, 20.5, 8.8, 2.2, mats.sandstone);

  // Iconic red painted "A" bomb site spray sign on Goose wall!
  const signA = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(2.6, 2.6)), mats.siteA);
  signA.position.set(s4X + 2.8, 3.2, -17.35);
  s4Group.add(signA);

  // Classic A-Site triple crate stack + cover boxes + barrels
  addBox(s4Group, s4Col, s4X - 1.2, s4Y + 0.9, -5.6, 1.8, 1.8, 1.8, mats.crate);
  addBox(s4Group, s4Col, s4X - 1.2, s4Y + 2.65, -5.6, 1.65, 1.65, 1.65, mats.crate);
  addBox(s4Group, s4Col, s4X + 0.65, s4Y + 0.85, -5.4, 1.7, 1.7, 1.7, mats.crate);
  addBox(s4Group, s4Col, s4X - 5.2, 0.8, -3.5, 1.6, 1.6, 1.6, mats.crate);
  addBox(s4Group, s4Col, s4X + 4.8, s4Y + 0.85, -10.8, 1.7, 1.7, 1.7, mats.crate);
  addBox(s4Group, s4Col, s4X - 2.6, s4Y + 0.85, -11.0, 1.7, 1.7, 1.7, mats.crate);
  addBarrel(s4Group, s4Col, s4X - 4.0, 0, -1.8, true);
  addBarrel(s4Group, s4Col, s4X + 5.6, s4Y, -6.5, false);
  addPalm(s4Group, s4X - 10.6, 0, -15, 12.0);
  addPalm(s4Group, s4X + 10.8, 0, -14, 11.2);

  // =========================================================================
  // SECTOR 5: B TUNNELS -> B SITE (x = 184)
  // =========================================================================
  const s5X = 184;
  const s5Group = new THREE.Group();
  const s5Col: THREE.Mesh[] = [floor];
  group.add(s5Group);

  // Shadowed B Tunnels archway framing the camera foreground!
  addBox(s5Group, s5Col, s5X - 4.6, 3.0, 13.0, 2.4, 6.0, 11.0, mats.sandstoneDark);
  addBox(s5Group, s5Col, s5X + 4.6, 3.0, 13.0, 2.4, 6.0, 11.0, mats.sandstoneDark);
  addBox(s5Group, s5Col, s5X, 5.2, 13.0, 11.6, 1.6, 11.0, mats.sandstoneDark);
  addArch(s5Group, s5Col, s5X, 0, 7.6, 6.8, 4.1, 1.6);

  // Sunlit Bomb Site B courtyard walls
  addBox(s5Group, s5Col, s5X - 9.2, 4.4, -5, 2.4, 8.8, 28, mats.sandstone);
  addBox(s5Group, s5Col, s5X + 9.2, 4.4, -5, 2.4, 8.8, 28, mats.sandstone);
  addBox(s5Group, s5Col, s5X, 4.6, -17.5, 20.4, 9.2, 2.2, mats.sandstone);

  // Painted red "B" bomb site sign!
  const signB = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(2.6, 2.6)), mats.siteB);
  signB.position.set(s5X - 3.6, 3.2, -16.35);
  s5Group.add(signB);

  // Elevated B Window frame on back-right wall!
  addBox(s5Group, s5Col, s5X + 4.6, 0.9, -11.5, 4.8, 1.8, 1.6, mats.sandstone);
  addBox(s5Group, s5Col, s5X + 4.6, 4.8, -11.5, 4.8, 2.2, 1.6, mats.sandstone);
  addBox(s5Group, s5Col, s5X + 6.6, 2.8, -11.5, 1.2, 2.4, 1.6, mats.sandstone);

  // B-Site central crates, left blue car/metal cover & right platform
  addBox(s5Group, s5Col, s5X - 1.6, 0.9, -4.8, 1.8, 1.8, 1.8, mats.crate);
  addBox(s5Group, s5Col, s5X - 1.5, 2.55, -5.0, 1.5, 1.5, 1.5, mats.crate);
  addBox(s5Group, s5Col, s5X - 5.2, 0.78, -2.8, 2.2, 1.56, 3.6, mats.metalBlue);
  addBox(s5Group, s5Col, s5X + 0.6, 0.4, -11.5, 5.2, 0.8, 4.4, mats.concrete);
  addBarrel(s5Group, s5Col, s5X + 3.2, 0, -2.0, true);
  addBarrel(s5Group, s5Col, s5X - 4.0, 0, -8.5, false);
  addPalm(s5Group, s5X - 10.2, 0, -14, 12.2);

  // =========================================================================
  // SECTOR DEFINITIONS & RAIL WAYPOINTS
  // =========================================================================
  const sectors: Dust2SectorSpec[] = [
    {
      id: "mid-doors",
      name: "Mid Double Doors",
      callout: "T-Spawn → Mid",
      cameraPos: new THREE.Vector3(0, 2.35, 15.5),
      lookTarget: new THREE.Vector3(0, 1.55, -11.5),
      fov: 38,
      railApproach: [
        new THREE.Vector3(0, 2.35, 21.0),
        new THREE.Vector3(0, 2.35, 15.5),
      ],
      wallbangBoxes: s1Wallbang,
      colliders: s1Col,
      bots: [
        {
          id: "mid-1",
          name: "Bot Alpha",
          coverPos: [-1.25, 0, -11.4],
          peekPos: [0.04, 0, -11.4],
          facingYaw: 0,
          peekSpeed: 1.05,
          phaseOffset: 0,
          startExposed: true,
        },
        {
          id: "mid-2",
          name: "Bot Bravo",
          coverPos: [3.25, 0, -3.6],
          peekPos: [1.85, 0, -3.6],
          facingYaw: -0.18,
          peekSpeed: 0.92,
          phaseOffset: 1.2,
          startExposed: true,
        },
        {
          id: "mid-3",
          name: "Bot Charlie",
          coverPos: [-3.65, 0, -5.6],
          peekPos: [-2.05, 0, -5.6],
          facingYaw: 0.2,
          peekSpeed: 1.15,
          phaseOffset: 2.3,
        },
      ],
    },
    {
      id: "long-a",
      name: "Long A & Pit",
      callout: "Long Doors → Long A",
      cameraPos: new THREE.Vector3(s2X, 2.25, 16.5),
      lookTarget: new THREE.Vector3(s2X, 1.48, -12.0),
      fov: 40,
      railApproach: [
        new THREE.Vector3(14, 2.5, 20),
        new THREE.Vector3(32, 2.4, 21),
        new THREE.Vector3(s2X, 2.25, 16.5),
      ],
      wallbangBoxes: [],
      colliders: s2Col,
      bots: [
        {
          id: "long-1",
          name: "Bot Delta",
          coverPos: [s2X + 4.2, 0, -6.6],
          peekPos: [s2X + 2.1, 0, -6.6],
          facingYaw: -0.16,
          peekSpeed: 1.02,
          phaseOffset: 0,
          startExposed: true,
        },
        {
          id: "long-2",
          name: "Bot Echo",
          coverPos: [s2X - 4.4, 0, -9.2],
          peekPos: [s2X - 2.4, 0, -9.2],
          facingYaw: 0.16,
          peekSpeed: 0.95,
          phaseOffset: 1.4,
          startExposed: true,
        },
        {
          id: "long-3",
          name: "Bot Foxtrot",
          coverPos: [s2X + 2.2, 0, -14.8],
          peekPos: [s2X - 0.1, 0, -14.8],
          facingYaw: 0,
          peekSpeed: 1.22,
          phaseOffset: 2.6,
        },
      ],
    },
    {
      id: "catwalk",
      name: "Short A / Catwalk",
      callout: "Catwalk → A Stairs",
      cameraPos: new THREE.Vector3(s3X, s3Y + 2.25, 14.5),
      lookTarget: new THREE.Vector3(s3X, s3Y + 1.45, -10.5),
      fov: 40,
      railApproach: [
        new THREE.Vector3(64, 3.0, 20),
        new THREE.Vector3(82, 3.6, 19),
        new THREE.Vector3(s3X, s3Y + 2.25, 14.5),
      ],
      wallbangBoxes: [],
      colliders: s3Col,
      bots: [
        {
          id: "cat-1",
          name: "Bot Golf",
          coverPos: [s3X + 2.9, s3Y, -5.0],
          peekPos: [s3X + 1.2, s3Y, -5.0],
          facingYaw: -0.14,
          peekSpeed: 1.08,
          phaseOffset: 0,
          startExposed: true,
        },
        {
          id: "cat-2",
          name: "Bot Hotel",
          coverPos: [s3X - 3.3, s3Y, -8.6],
          peekPos: [s3X - 1.5, s3Y, -8.6],
          facingYaw: 0.15,
          peekSpeed: 0.98,
          phaseOffset: 1.5,
          startExposed: true,
        },
        {
          id: "cat-3",
          name: "Bot India",
          coverPos: [s3X + 1.8, s3Y, -13.6],
          peekPos: [s3X - 0.2, s3Y, -13.6],
          facingYaw: 0,
          peekSpeed: 1.24,
          phaseOffset: 2.8,
        },
      ],
    },
    {
      id: "a-site",
      name: "A Site & Goose",
      callout: "Bombplats A",
      cameraPos: new THREE.Vector3(s4X, 2.55, 15.5),
      lookTarget: new THREE.Vector3(s4X, 1.95, -10.5),
      fov: 42,
      railApproach: [
        new THREE.Vector3(112, 3.4, 20),
        new THREE.Vector3(128, 2.8, 19),
        new THREE.Vector3(s4X, 2.55, 15.5),
      ],
      wallbangBoxes: [],
      colliders: s4Col,
      bots: [
        {
          id: "asite-1",
          name: "Bot Juliet",
          coverPos: [s4X + 0.5, s4Y, -7.2],
          peekPos: [s4X + 2.45, s4Y, -7.2],
          facingYaw: -0.08,
          peekSpeed: 1.05,
          phaseOffset: 0,
          startExposed: true,
        },
        {
          id: "asite-2",
          name: "Bot Kilo",
          coverPos: [s4X + 4.8, s4Y, -12.4],
          peekPos: [s4X + 3.0, s4Y, -12.4],
          facingYaw: -0.2,
          peekSpeed: 1.15,
          phaseOffset: 1.1,
          startExposed: true,
        },
        {
          id: "asite-3",
          name: "Bot Lima",
          coverPos: [s4X - 5.2, 0, -5.0],
          peekPos: [s4X - 3.3, 0, -5.0],
          facingYaw: 0.22,
          peekSpeed: 1.0,
          phaseOffset: 2.2,
        },
        {
          id: "asite-4",
          name: "Bot Mike",
          coverPos: [s4X - 2.6, s4Y, -12.4],
          peekPos: [s4X - 4.35, s4Y, -12.4],
          facingYaw: 0.1,
          peekSpeed: 1.28,
          phaseOffset: 3.3,
        },
      ],
    },
    {
      id: "b-tunnels",
      name: "B Tunnels → B Site",
      callout: "Upper Tunnels → Bombplats B",
      cameraPos: new THREE.Vector3(s5X, 2.25, 15.8),
      lookTarget: new THREE.Vector3(s5X, 1.75, -10.5),
      fov: 42,
      railApproach: [
        new THREE.Vector3(158, 2.6, 20),
        new THREE.Vector3(174, 2.4, 20),
        new THREE.Vector3(s5X, 2.25, 15.8),
      ],
      wallbangBoxes: [],
      colliders: s5Col,
      bots: [
        {
          id: "bsite-1",
          name: "Bot November",
          coverPos: [s5X - 1.5, 0, -6.4],
          peekPos: [s5X + 0.4, 0, -6.4],
          facingYaw: 0,
          peekSpeed: 1.08,
          phaseOffset: 0,
          startExposed: true,
        },
        {
          id: "bsite-2",
          name: "Bot Oscar",
          coverPos: [s5X + 5.6, 1.85, -11.4],
          peekPos: [s5X + 3.85, 1.85, -11.4],
          facingYaw: -0.22,
          peekSpeed: 1.18,
          phaseOffset: 1.2,
          startExposed: true,
        },
        {
          id: "bsite-3",
          name: "Bot Papa",
          coverPos: [s5X - 5.0, 0, -4.4],
          peekPos: [s5X - 3.1, 0, -4.4],
          facingYaw: 0.24,
          peekSpeed: 1.02,
          phaseOffset: 2.3,
        },
        {
          id: "bsite-4",
          name: "Bot Quebec",
          coverPos: [s5X + 1.8, 0.8, -12.6],
          peekPos: [s5X - 0.3, 0.8, -12.6],
          facingYaw: 0,
          peekSpeed: 1.3,
          phaseOffset: 3.4,
        },
      ],
    },
  ];

  return {
    group,
    sectors,
    dispose() {
      for (const d of disposables) d.dispose();
    },
  };
}
