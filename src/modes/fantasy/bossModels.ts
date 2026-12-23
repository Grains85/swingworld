import * as THREE from "three";
import {
  getCrimsonFabricTextures,
  getDragonScaleTextures,
  getHammeredBronzeTextures,
  getKrakenSkinTextures,
  getPirateTimberTextures,
  getRivetedArmorTextures,
  getWeatheredStoneTextures,
} from "./bossTextures";

export type BossAnimParts = {
  leftWingOrArm?: THREE.Object3D;
  rightWingOrArm?: THREE.Object3D;
  headOrDome?: THREE.Object3D;
  coreMesh?: THREE.Object3D;
  crownSpinner?: THREE.Object3D;
  tentacles?: THREE.Object3D[];
  minions?: THREE.Object3D[];
  hullGroup?: THREE.Object3D;
  bellClapper?: THREE.Object3D;
  flailGroup?: THREE.Object3D;
  joysticks?: THREE.Object3D[];
  zombossPilot?: THREE.Object3D;
  jawPivot?: THREE.Object3D;
  tailSegments?: THREE.Object3D[];
  floatingEmbers?: THREE.Points;
  emissiveMats?: THREE.MeshStandardMaterial[];
};

function addEmberCloud(
  envGroup: THREE.Group,
  parts: BossAnimParts,
  distanceM: number,
  colorHex: number,
  count = 160,
): void {
  const positions = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) {
    positions[i * 3 + 0] = (Math.random() - 0.5) * 95;
    positions[i * 3 + 1] = 1 + Math.random() * 54;
    positions[i * 3 + 2] = -distanceM + (Math.random() - 0.5) * 65;
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.BufferAttribute(positions, 3));
  const mat = new THREE.PointsMaterial({
    color: colorHex,
    size: 0.75,
    transparent: true,
    opacity: 0.78,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const pts = new THREE.Points(geo, mat);
  envGroup.add(pts);
  parts.floatingEmbers = pts;
}

function makeChain(
  links: number,
  linkRadius: number,
  tubeRadius: number,
  mat: THREE.Material,
): THREE.Group {
  const g = new THREE.Group();
  const geo = new THREE.TorusGeometry(linkRadius, tubeRadius, 8, 16);
  const step = linkRadius * 1.48;
  for (let i = 0; i < links; i++) {
    const link = new THREE.Mesh(geo, mat);
    link.position.y = -i * step;
    if (i % 2 === 1) link.rotation.y = Math.PI / 2;
    link.castShadow = true;
    g.add(link);
  }
  return g;
}

function buildGothicArch(
  stoneMat: THREE.Material,
  darkIronMat: THREE.Material,
  emberMat: THREE.Material,
  height: number,
  span: number,
  broken = false,
): THREE.Group {
  const g = new THREE.Group();
  const colW = span * 0.22;
  const colH = height * 0.62;

  for (const side of [-1, 1]) {
    const h = broken && side === 1 ? colH * 0.78 : colH;
    // Fluted gothic column
    const col = new THREE.Mesh(new THREE.BoxGeometry(colW, h, colW * 1.15), stoneMat);
    col.position.set(side * (span * 0.5), h * 0.5, 0);
    col.castShadow = true;
    col.receiveShadow = true;
    g.add(col);

    // Base plinth
    const plinth = new THREE.Mesh(new THREE.BoxGeometry(colW * 1.38, 2.8, colW * 1.45), stoneMat);
    plinth.position.set(side * (span * 0.5), 1.4, 0);
    g.add(plinth);

    // Capital & gothic buttress fin
    const cap = new THREE.Mesh(new THREE.BoxGeometry(colW * 1.28, 1.8, colW * 1.32), stoneMat);
    cap.position.set(side * (span * 0.5), h, 0);
    g.add(cap);

    const fin = new THREE.Mesh(new THREE.BoxGeometry(colW * 0.45, h * 0.8, colW * 1.8), stoneMat);
    fin.position.set(side * (span * 0.5 + colW * 0.42), h * 0.4, 0);
    g.add(fin);
  }

  // Pointed gothic lancet arch ribs cleanly bridging the two columns
  const leftCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-span * 0.5, colH - 0.5, 0),
    new THREE.Vector3(-span * 0.36, colH + height * 0.22, 0),
    new THREE.Vector3(0, colH + height * 0.36, 0),
  ]);
  const rightCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(span * 0.5, colH - 0.5, 0),
    new THREE.Vector3(span * 0.36, colH + height * 0.22, 0),
    new THREE.Vector3(0, colH + height * 0.36, 0),
  ]);
  const archRadius = colW * 0.38;
  g.add(new THREE.Mesh(new THREE.TubeGeometry(leftCurve, 12, archRadius, 8, false), stoneMat));
  if (!broken) {
    g.add(new THREE.Mesh(new THREE.TubeGeometry(rightCurve, 12, archRadius, 8, false), stoneMat));
  } else {
    const partialRight = new THREE.CatmullRomCurve3([
      new THREE.Vector3(span * 0.5, colH * 0.78 - 0.5, 0),
      new THREE.Vector3(span * 0.41, colH * 0.78 + height * 0.14, 0),
    ]);
    g.add(new THREE.Mesh(new THREE.TubeGeometry(partialRight, 6, archRadius, 8, false), stoneMat));
  }

  // Hanging iron chain from arch soffit
  const chain = makeChain(8, 0.72, 0.2, darkIronMat);
  chain.position.set(broken ? -span * 0.18 : 0, colH + height * 0.22, 0.4);
  g.add(chain);

  // Iron brazier torch on inner pillar
  const brazier = new THREE.Mesh(new THREE.CylinderGeometry(1.4, 0.75, 1.5, 8), darkIronMat);
  brazier.position.set(-span * 0.5 + colW * 0.85, colH * 0.42, colW * 0.5);
  g.add(brazier);

  const flame = new THREE.Mesh(new THREE.OctahedronGeometry(1.05, 1), emberMat);
  flame.position.set(-span * 0.5 + colW * 0.85, colH * 0.42 + 1.35, colW * 0.5);
  g.add(flame);

  return g;
}

// ============================================================================
// BOSS 1: KLOCK-TITANEN (Cathedral Bell-Titan — Gothic Dark-Fantasy Colossus)
// ============================================================================

export function buildBellTitanArena(
  envGroup: THREE.Group,
  parts: BossAnimParts,
  distanceM: number,
): void {
  const stoneTex = getWeatheredStoneTextures("#3a424d", 2, 3);
  const stoneMat = new THREE.MeshStandardMaterial({
    map: stoneTex?.map,
    bumpMap: stoneTex?.bumpMap,
    bumpScale: 0.4,
    color: stoneTex ? 0xffffff : 0x3a424d,
    roughness: 0.92,
    metalness: 0.08,
  });
  const darkIronMat = new THREE.MeshStandardMaterial({
    color: 0x1c2128,
    roughness: 0.48,
    metalness: 0.82,
  });
  const emberMat = new THREE.MeshStandardMaterial({
    color: 0xffd166,
    emissive: 0xf97316,
    emissiveIntensity: 3.0,
    roughness: 0.25,
  });
  parts.emissiveMats?.push(emberMat);

  // Glowing full moon in misty dark-teal sky
  const moon = new THREE.Mesh(
    new THREE.SphereGeometry(18, 24, 18),
    new THREE.MeshBasicMaterial({ color: 0xd9f3f0, fog: false }),
  );
  moon.position.set(-34, 68, -distanceM - 120);
  envGroup.add(moon);

  const moonHalo = new THREE.Mesh(
    new THREE.CircleGeometry(38, 32),
    new THREE.MeshBasicMaterial({
      color: 0x5eead4,
      transparent: true,
      opacity: 0.14,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      fog: false,
    }),
  );
  moonHalo.position.set(-34, 68, -distanceM - 122);
  envGroup.add(moonHalo);

  // Misty dark-teal mountain ridges along the distant horizon
  const mtnMat = new THREE.MeshStandardMaterial({ color: 0x13262b, roughness: 0.96, metalness: 0.04 });
  for (let i = -5; i <= 5; i++) {
    const h = 42 + ((Math.abs(i * 19 + 7) % 5) * 11);
    const mtn = new THREE.Mesh(new THREE.ConeGeometry(34 + (Math.abs(i) % 3) * 9, h, 6), mtnMat);
    mtn.position.set(i * 36, h * 0.42, -distanceM - 105 - (Math.abs(i) % 2) * 18);
    envGroup.add(mtn);
  }

  // Towering ruined gothic cathedral arches flanking the courtyard
  const archConfigs: [number, number, number, number, number, boolean][] = [
    [-46, -distanceM + 26, 44, 18, 0.28, false],
    [46, -distanceM + 26, 44, 18, -0.28, true],
    [-54, -distanceM - 14, 54, 22, 0.18, true],
    [54, -distanceM - 14, 54, 22, -0.18, false],
    [-38, -distanceM + 58, 32, 14, 0.36, true],
    [38, -distanceM + 58, 32, 14, -0.36, false],
  ];
  for (const [ax, az, h, span, ry, broken] of archConfigs) {
    const arch = buildGothicArch(stoneMat, darkIronMat, emberMat, h, span, broken);
    arch.position.set(ax, 0, az);
    arch.rotation.y = ry;
    envGroup.add(arch);
  }

  // Shattered cathedral rubble pillars & glowing molten floor fissures
  for (let i = 0; i < 14; i++) {
    const side = i % 2 === 0 ? -1 : 1;
    const x = side * (22 + (i % 4) * 7.5);
    const z = -28 - i * 6.5;
    const h = 3.5 + (i % 4) * 2.6;
    const pillar = new THREE.Mesh(new THREE.CylinderGeometry(1.5, 1.9, h, 8), stoneMat);
    pillar.position.set(x, h * 0.45, z);
    pillar.rotation.z = side * (0.06 + (i % 3) * 0.08);
    pillar.castShadow = true;
    envGroup.add(pillar);
  }

  // Glowing molten courtyard fissures leading toward the Titan
  const fissureMat = new THREE.MeshBasicMaterial({ color: 0xf97316, transparent: true, opacity: 0.45 });
  for (const [fx, fz, flen, frot] of [
    [-12, -distanceM + 20, 26, 0.35],
    [14, -distanceM + 18, 28, -0.4],
    [0, -distanceM + 28, 32, 0.04],
  ] as const) {
    const f = new THREE.Mesh(new THREE.PlaneGeometry(0.85, flen), fissureMat);
    f.rotation.x = -Math.PI / 2;
    f.rotation.z = frot;
    f.position.set(fx, 0.04, fz);
    envGroup.add(f);
  }

  // Dramatic molten under-light illuminating the Titan's chest bell & courtyard
  const moltenGlow = new THREE.PointLight(0xff8c38, 22, 110, 1.2);
  moltenGlow.position.set(0, 20, -distanceM + 20);
  envGroup.add(moltenGlow);

  const moonRim = new THREE.DirectionalLight(0x7dd3fc, 1.65);
  moonRim.position.set(-48, 72, -distanceM - 65);
  envGroup.add(moonRim);

  addEmberCloud(envGroup, parts, distanceM, 0xff9f43, 190);
}

export function buildBellTitanModel(bossRoot: THREE.Group, parts: BossAnimParts): void {
  const stoneTex = getWeatheredStoneTextures("#525a66", 2, 2);
  const bronzeTex = getHammeredBronzeTextures(2, 1);
  const cloakTex = getCrimsonFabricTextures();

  const stoneMat = new THREE.MeshStandardMaterial({
    map: stoneTex?.map,
    bumpMap: stoneTex?.bumpMap,
    bumpScale: 0.45,
    color: stoneTex ? 0xe5ebf2 : 0x5c6675,
    roughness: 0.84,
    metalness: 0.14,
  });
  const darkStoneMat = new THREE.MeshStandardMaterial({
    map: stoneTex?.map,
    bumpMap: stoneTex?.bumpMap,
    bumpScale: 0.35,
    color: 0x2b313a,
    roughness: 0.88,
    metalness: 0.18,
  });
  const boneMat = new THREE.MeshStandardMaterial({
    color: 0xd9d2c5,
    roughness: 0.68,
    metalness: 0.06,
  });
  const darkHornMat = new THREE.MeshStandardMaterial({
    color: 0x231e1b,
    roughness: 0.72,
    metalness: 0.18,
  });
  const bronzeMat = new THREE.MeshStandardMaterial({
    map: bronzeTex?.map,
    bumpMap: bronzeTex?.bumpMap,
    bumpScale: 0.55,
    color: bronzeTex ? 0xffe4b8 : 0x9c7842,
    roughness: 0.38,
    metalness: 0.82,
  });
  const goldTrimMat = new THREE.MeshStandardMaterial({
    color: 0xe6b85c,
    roughness: 0.28,
    metalness: 0.9,
  });
  const darkIronMat = new THREE.MeshStandardMaterial({
    color: 0x1d2229,
    roughness: 0.42,
    metalness: 0.86,
  });
  const cloakMat = new THREE.MeshStandardMaterial({
    map: cloakTex?.map,
    bumpMap: cloakTex?.bumpMap,
    bumpScale: 0.32,
    color: cloakTex ? 0xffffff : 0x54121b,
    roughness: 0.92,
    metalness: 0.04,
    side: THREE.DoubleSide,
  });
  const moltenMat = new THREE.MeshStandardMaterial({
    color: 0xfff0b3,
    emissive: 0xff6b00,
    emissiveIntensity: 3.6,
    roughness: 0.2,
  });
  const moltenCoreMat = new THREE.MeshStandardMaterial({
    color: 0xfef08a,
    emissive: 0xf97316,
    emissiveIntensity: 4.2,
    roughness: 0.15,
  });
  parts.emissiveMats?.push(moltenMat, moltenCoreMat);

  // --- LOWER STANCE: Massive legs & tattered crimson-dark robe skirts ---
  for (const side of [-1, 1]) {
    const thigh = new THREE.Mesh(new THREE.CylinderGeometry(3.8, 4.8, 13, 10), darkStoneMat);
    thigh.position.set(side * 8.2, 6.2, -1.5);
    thigh.rotation.z = side * -0.12;
    thigh.castShadow = true;
    bossRoot.add(thigh);

    const kneeArmor = new THREE.Mesh(new THREE.DodecahedronGeometry(3.4, 0), stoneMat);
    kneeArmor.position.set(side * 8.5, 9.8, 2.2);
    bossRoot.add(kneeArmor);

    const boot = new THREE.Mesh(new THREE.BoxGeometry(6.8, 3.6, 10.2), darkStoneMat);
    boot.position.set(side * 8.8, 1.8, 1.2);
    boot.castShadow = true;
    bossRoot.add(boot);
  }

  // Tattered lower robe banners draping between & beside the legs
  for (let i = -3; i <= 3; i++) {
    const stripH = 14 + (Math.abs(i) % 2) * 3.5;
    const strip = new THREE.Mesh(new THREE.PlaneGeometry(3.6, stripH, 2, 4), cloakMat);
    strip.position.set(i * 3.1, stripH * 0.5 + 1.5, -3.5 - Math.abs(i) * 0.6);
    strip.rotation.y = i * 0.14;
    strip.rotation.x = 0.08;
    bossRoot.add(strip);
  }

  // --- HOLLOWED TORSO CAVITY & SCULPTED SKELETAL RIBCAGE ---
  const spine = new THREE.Mesh(new THREE.CylinderGeometry(3.6, 4.4, 24, 10), darkStoneMat);
  spine.position.set(0, 22, -4.8);
  spine.rotation.x = 0.16;
  spine.castShadow = true;
  bossRoot.add(spine);

  // Back obsidian cavity behind the bell so the molten glow pops dramatically
  const cavity = new THREE.Mesh(new THREE.CylinderGeometry(8.6, 7.8, 19, 12, 1, true, Math.PI * 0.35, Math.PI * 1.3), darkStoneMat);
  cavity.position.set(0, 20.5, -0.5);
  bossRoot.add(cavity);

  // 6 pairs of sweeping curved bone ribs wrapping around the cathedral bell
  for (let r = 0; r < 6; r++) {
    const ry = 13.5 + r * 2.85;
    const spread = 8.4 + Math.sin((r / 5) * Math.PI) * 3.4;
    const forward = 4.6 + Math.sin((r / 5) * Math.PI) * 3.2;
    for (const side of [-1, 1]) {
      const curve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(side * 1.8, ry + 0.8, -4.2),
        new THREE.Vector3(side * spread * 0.92, ry + 0.3, -0.2),
        new THREE.Vector3(side * spread, ry - 0.5, forward * 0.68),
        new THREE.Vector3(side * (spread * 0.56), ry - 1.3, forward),
      ]);
      const ribGeo = new THREE.TubeGeometry(curve, 14, 0.72 - r * 0.03, 8, false);
      const rib = new THREE.Mesh(ribGeo, boneMat);
      rib.castShadow = true;
      bossRoot.add(rib);
    }
  }

  // --- COLOSSAL CRACKED ANTIQUE-BRONZE CATHEDRAL BELL (CHEST CORE!) ---
  const bellGroup = new THREE.Group();
  bellGroup.position.set(0, 19.8, 5.2);
  bellGroup.scale.setScalar(1.08);

  // LatheGeometry for authentic flared cathedral bell profile
  const bellPoints = [
    new THREE.Vector2(0.01, 7.6),
    new THREE.Vector2(2.6, 7.3),
    new THREE.Vector2(3.8, 6.2),
    new THREE.Vector2(4.4, 3.5),
    new THREE.Vector2(5.1, 0.0),
    new THREE.Vector2(6.3, -3.8),
    new THREE.Vector2(7.6, -6.6),
    new THREE.Vector2(7.9, -7.2),
    new THREE.Vector2(6.9, -7.2),
    new THREE.Vector2(5.6, -4.0),
    new THREE.Vector2(3.7, 3.5),
  ];
  const bellGeo = new THREE.LatheGeometry(bellPoints, 28);
  const bellMesh = new THREE.Mesh(bellGeo, bronzeMat);
  bellMesh.castShadow = true;
  bellGroup.add(bellMesh);

  // Ornate raised gold relief rings around the bell
  for (const [ry, rr] of [[5.6, 4.15], [1.2, 4.95], [-4.8, 6.95], [-6.6, 7.72]] as const) {
    const band = new THREE.Mesh(new THREE.TorusGeometry(rr, 0.34, 8, 28), goldTrimMat);
    band.rotation.x = Math.PI / 2;
    band.position.y = ry;
    bellGroup.add(band);
  }

  // Inner molten furnace orb shining from inside the bell
  const innerFire = new THREE.Mesh(new THREE.SphereGeometry(4.4, 18, 16), moltenCoreMat);
  innerFire.position.set(0, -1.2, 0.3);
  bellGroup.add(innerFire);

  // Jagged glowing molten crack tearing down the front of the cathedral bell
  const crackCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-0.3, 4.8, 4.35),
    new THREE.Vector3(0.85, 2.2, 4.92),
    new THREE.Vector3(-0.65, -0.4, 5.45),
    new THREE.Vector3(0.95, -3.2, 6.45),
    new THREE.Vector3(-0.25, -6.5, 7.75),
  ]);
  const crackMesh = new THREE.Mesh(new THREE.TubeGeometry(crackCurve, 18, 0.56, 8, false), moltenMat);
  bellGroup.add(crackMesh);

  // Secondary branching crack
  const branchCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-0.5, -0.4, 5.42),
    new THREE.Vector3(-2.3, -1.8, 5.55),
    new THREE.Vector3(-3.5, -3.6, 5.75),
  ]);
  bellGroup.add(new THREE.Mesh(new THREE.TubeGeometry(branchCurve, 10, 0.34, 6, false), moltenMat));

  // Swinging heavy bronze clapper hanging below the bell
  const clapperPivot = new THREE.Group();
  clapperPivot.position.set(0, 1.5, 0);
  const clapperRod = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.55, 10.5, 8), darkIronMat);
  clapperRod.position.y = -5.2;
  clapperPivot.add(clapperRod);
  const clapperBall = new THREE.Mesh(new THREE.SphereGeometry(1.95, 14, 12), bronzeMat);
  clapperBall.position.y = -10.6;
  clapperPivot.add(clapperBall);
  const clapperGlowRing = new THREE.Mesh(new THREE.TorusGeometry(2.0, 0.22, 8, 18), moltenMat);
  clapperGlowRing.rotation.x = Math.PI / 2;
  clapperGlowRing.position.y = -10.6;
  clapperPivot.add(clapperGlowRing);
  bellGroup.add(clapperPivot);

  bossRoot.add(bellGroup);
  parts.coreMesh = innerFire;
  parts.bellClapper = clapperPivot;

  // --- MASSIVE SHOULDERS & TATTERED CRIMSON-BURGUNDY HOODED CLOAK ---
  const shoulderBar = new THREE.Mesh(new THREE.BoxGeometry(27, 6.2, 10.5), stoneMat);
  shoulderBar.position.set(0, 31.2, -1.2);
  shoulderBar.castShadow = true;
  bossRoot.add(shoulderBar);

  // Draped crimson cloak mantle ONLY across the back & flanks (open front reveals the ribcage & cathedral bell!)
  const mantle = new THREE.Mesh(new THREE.CylinderGeometry(12.2, 18.2, 30, 16, 1, true, Math.PI * 0.52, Math.PI * 0.96), cloakMat);
  mantle.position.set(0, 17.5, -2.5);
  bossRoot.add(mantle);

  for (const side of [-1, 1]) {
    // Layered crimson shoulder pauldrons/drape
    const drape = new THREE.Mesh(new THREE.SphereGeometry(6.8, 14, 12, 0, Math.PI * 2, 0, Math.PI * 0.62), cloakMat);
    drape.position.set(side * 12.2, 32.0, 0.2);
    drape.scale.set(1.22, 0.85, 1.15);
    drape.rotation.z = side * -0.22;
    bossRoot.add(drape);

    // Ornate gold-bronze gothic shoulder clasp
    const clasp = new THREE.Mesh(new THREE.OctahedronGeometry(2.1, 0), goldTrimMat);
    clasp.position.set(side * 9.5, 31.8, 4.6);
    bossRoot.add(clasp);

    // Tattered front crimson stole strips
    const stole = new THREE.Mesh(new THREE.PlaneGeometry(4.2, 16), cloakMat);
    stole.position.set(side * 10.8, 23.0, 5.2);
    stole.rotation.y = side * -0.28;
    bossRoot.add(stole);
  }

  // --- HEAD: DEEP CRIMSON HOOD, PALE ELONGATED SKULL/BEAK MASK & COLOSSAL RIBBED HORNS ---
  const headGroup = new THREE.Group();
  headGroup.position.set(0, 34.0, 4.2);

  // Deep pointed gothic hood
  const hood = new THREE.Mesh(new THREE.ConeGeometry(7.2, 11.5, 12, 1, true), cloakMat);
  hood.position.set(0, 3.2, -1.8);
  hood.rotation.x = -0.35;
  headGroup.add(hood);

  // Dark inner hood shadow
  const hoodInterior = new THREE.Mesh(new THREE.SphereGeometry(4.6, 12, 10), darkStoneMat);
  hoodInterior.position.set(0, 1.4, -0.8);
  headGroup.add(hoodInterior);

  // Pale elongated plague-skull / beak mask
  const cranium = new THREE.Mesh(new THREE.SphereGeometry(3.8, 14, 12), boneMat);
  cranium.scale.set(0.88, 1.25, 1.12);
  cranium.position.set(0, 1.8, 1.8);
  headGroup.add(cranium);

  const beakMask = new THREE.Mesh(new THREE.ConeGeometry(2.4, 7.6, 6), boneMat);
  beakMask.rotation.x = Math.PI * 0.62;
  beakMask.position.set(0, -1.5, 4.4);
  headGroup.add(beakMask);

  // Piercing molten-amber eye sockets
  for (const side of [-1, 1]) {
    const socket = new THREE.Mesh(new THREE.SphereGeometry(1.05, 10, 8), darkIronMat);
    socket.position.set(side * 1.45, 1.6, 4.75);
    headGroup.add(socket);
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.62, 10, 8), moltenMat);
    eye.position.set(side * 1.45, 1.6, 5.35);
    headGroup.add(eye);
  }

  // Twin colossal curved ribbed dark-bone horns towering to y ≈ 50m!
  for (const side of [-1, 1]) {
    const hornCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(side * 2.4, 3.8, 0.8),
      new THREE.Vector3(side * 8.6, 7.4, 1.8),
      new THREE.Vector3(side * 13.2, 9.2, 2.8),
      new THREE.Vector3(side * 10.6, 12.0, 4.0),
    ]);
    const hornMesh = new THREE.Mesh(new THREE.TubeGeometry(hornCurve, 24, 1.15, 10, false), darkHornMat);
    hornMesh.castShadow = true;
    headGroup.add(hornMesh);

    // Tapered horn tip
    const tip = new THREE.Mesh(new THREE.ConeGeometry(1.1, 4.2, 10), darkHornMat);
    tip.position.set(side * 10.0, 13.0, 4.3);
    tip.rotation.z = side * 0.52;
    headGroup.add(tip);

    // 13 sculpted bone growth ridges along each horn
    for (let k = 1; k <= 13; k++) {
      const t = k / 14;
      const pt = hornCurve.getPoint(t);
      const tan = hornCurve.getTangent(t);
      const ring = new THREE.Mesh(new THREE.TorusGeometry(1.38 - t * 0.42, 0.24, 6, 12), boneMat);
      ring.position.copy(pt);
      ring.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), tan);
      headGroup.add(ring);
    }
  }

  bossRoot.add(headGroup);
  parts.headOrDome = headGroup;

  // --- LEFT ARM: MUSCULAR STONE ARM, ORNATE GOLD BRACER & ENORMOUS CLAWED HAND PLANTED IN SHATTERED STONE ---
  const leftArm = new THREE.Group();
  leftArm.position.set(-14.2, 30.0, 1.2);

  const lUpper = new THREE.Mesh(new THREE.CylinderGeometry(3.5, 3.1, 14, 10), stoneMat);
  lUpper.position.set(-3.4, -6.2, 2.4);
  lUpper.rotation.z = -0.35;
  lUpper.rotation.x = 0.28;
  lUpper.castShadow = true;
  leftArm.add(lUpper);

  const lForearm = new THREE.Mesh(new THREE.CylinderGeometry(3.4, 2.8, 15, 10), stoneMat);
  lForearm.position.set(-5.8, -17.5, 6.8);
  lForearm.rotation.z = -0.08;
  lForearm.rotation.x = 0.22;
  lForearm.castShadow = true;
  leftArm.add(lForearm);

  // Ornate gold-chased gothic bracer on left forearm
  const lBracer = new THREE.Mesh(new THREE.CylinderGeometry(3.95, 3.55, 7.6, 12), bronzeMat);
  lBracer.position.set(-5.7, -17.5, 6.8);
  lBracer.rotation.z = -0.08;
  lBracer.rotation.x = 0.22;
  leftArm.add(lBracer);
  for (const offset of [-3.2, 0, 3.2]) {
    const trim = new THREE.Mesh(new THREE.TorusGeometry(3.95, 0.3, 8, 16), goldTrimMat);
    trim.position.set(-5.7, -17.5 + offset, 6.8);
    trim.rotation.x = Math.PI / 2 + 0.22;
    leftArm.add(trim);
  }

  // Enormous gnarled clawed left hand planted into shattered arena stone!
  const lPalm = new THREE.Mesh(new THREE.BoxGeometry(7.2, 3.4, 7.8), stoneMat);
  lPalm.position.set(-6.0, -26.5, 9.2);
  lPalm.castShadow = true;
  leftArm.add(lPalm);

  for (let f = 0; f < 5; f++) {
    const ang = -0.75 + f * 0.38;
    const fx = -6.0 + Math.sin(ang) * 4.4;
    const fz = 9.2 + Math.cos(ang) * 4.4;
    const knuckle = new THREE.Mesh(new THREE.CylinderGeometry(0.95, 0.85, 3.8, 8), stoneMat);
    knuckle.position.set(fx, -27.2, fz);
    knuckle.rotation.x = 0.65;
    knuckle.rotation.z = -ang * 0.35;
    leftArm.add(knuckle);

    const talon = new THREE.Mesh(new THREE.ConeGeometry(0.82, 4.2, 8), darkHornMat);
    talon.position.set(fx * 1.04, -28.8, fz + 1.8);
    talon.rotation.x = Math.PI * 0.82;
    leftArm.add(talon);
  }

  bossRoot.add(leftArm);
  parts.leftWingOrArm = leftArm;

  // Shattered stone crater shards around the planted left claw
  for (let s = 0; s < 10; s++) {
    const a = (s / 10) * Math.PI * 2;
    const shard = new THREE.Mesh(new THREE.ConeGeometry(1.6 + (s % 3) * 0.6, 3.8 + (s % 2) * 1.8, 5), darkStoneMat);
    shard.position.set(-20.2 + Math.cos(a) * 6.8, 1.4, 10.6 + Math.sin(a) * 6.2);
    shard.rotation.z = -Math.cos(a) * 0.55;
    shard.rotation.x = Math.sin(a) * 0.55;
    bossRoot.add(shard);
  }

  // --- RIGHT ARM: GOLD-CHASED BRACER & COLOSSAL CHAINED FLAMING SPIKED CENSER/FLAIL! ---
  const rightArm = new THREE.Group();
  rightArm.position.set(14.2, 30.0, 1.2);

  const rUpper = new THREE.Mesh(new THREE.CylinderGeometry(3.5, 3.1, 14, 10), stoneMat);
  rUpper.position.set(3.8, -5.8, 2.5);
  rUpper.rotation.z = 0.42;
  rUpper.rotation.x = 0.25;
  rUpper.castShadow = true;
  rightArm.add(rUpper);

  const rForearm = new THREE.Mesh(new THREE.CylinderGeometry(3.4, 2.9, 13.5, 10), stoneMat);
  rForearm.position.set(6.8, -14.2, 6.8);
  rForearm.rotation.z = 0.16;
  rForearm.rotation.x = 0.36;
  rForearm.castShadow = true;
  rightArm.add(rForearm);

  // Matching ornate gold-chased gothic bracer
  const rBracer = new THREE.Mesh(new THREE.CylinderGeometry(3.95, 3.55, 7.6, 12), bronzeMat);
  rBracer.position.set(6.8, -14.2, 6.8);
  rBracer.rotation.z = 0.16;
  rBracer.rotation.x = 0.36;
  rightArm.add(rBracer);
  for (const offset of [-3.0, 0, 3.0]) {
    const trim = new THREE.Mesh(new THREE.TorusGeometry(3.95, 0.3, 8, 16), goldTrimMat);
    trim.position.set(6.8, -14.2 + offset, 6.8);
    trim.rotation.x = Math.PI / 2 + 0.36;
    rightArm.add(trim);
  }

  // Right fist gripping the heavy iron chain
  const rFist = new THREE.Mesh(new THREE.DodecahedronGeometry(3.6, 0), stoneMat);
  rFist.position.set(7.4, -20.0, 9.6);
  rightArm.add(rFist);

  // Swinging chained flaming spiked censer/flail!
  const flailPivot = new THREE.Group();
  flailPivot.position.set(7.4, -20.0, 9.6);

  const flailChain = makeChain(5, 0.72, 0.24, darkIronMat);
  flailPivot.add(flailChain);

  const censerGroup = new THREE.Group();
  censerGroup.position.set(0, -7.8, 0.6);

  // Blazing inner molten fire core of the censer
  const censerFire = new THREE.Mesh(new THREE.IcosahedronGeometry(3.6, 1), moltenCoreMat);
  censerGroup.add(censerFire);

  // Gothic bronze & iron spiked cage around the fire core
  for (let ringIdx = 0; ringIdx < 3; ringIdx++) {
    const cageRing = new THREE.Mesh(new THREE.TorusGeometry(4.35, 0.48, 8, 20), bronzeMat);
    if (ringIdx === 1) cageRing.rotation.y = Math.PI / 2;
    if (ringIdx === 2) cageRing.rotation.x = Math.PI / 2;
    censerGroup.add(cageRing);
  }

  // Protruding iron flail spikes
  const spikeDirs: [number, number, number][] = [
    [1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1],
    [0.7, 0.7, 0], [-0.7, 0.7, 0], [0.7, -0.7, 0], [-0.7, -0.7, 0],
    [0, 0.7, 0.7], [0, -0.7, 0.7], [0, 0.7, -0.7], [0, -0.7, -0.7],
  ];
  for (const [sx, sy, sz] of spikeDirs) {
    const dir = new THREE.Vector3(sx, sy, sz).normalize();
    const spike = new THREE.Mesh(new THREE.ConeGeometry(0.75, 3.2, 6), darkIronMat);
    spike.position.copy(dir).multiplyScalar(5.5);
    spike.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir);
    censerGroup.add(spike);
  }

  const censerLight = new THREE.PointLight(0xff7700, 10, 42, 1.5);
  censerGroup.add(censerLight);

  flailPivot.add(censerGroup);
  rightArm.add(flailPivot);
  bossRoot.add(rightArm);

  parts.rightWingOrArm = rightArm;
  parts.flailGroup = flailPivot;
}

// ============================================================================
// BOSS 2: DR. ZOMBOSS ZOMBOT (Reference 1: Layered Olive Mech + Cables + Open Cockpit)
// ============================================================================

export function buildZombotArena(
  envGroup: THREE.Group,
  parts: BossAnimParts,
  distanceM: number,
): void {
  const fenceMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.78 });
  const darkMetal = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.5, metalness: 0.7 });
  const mutagenMat = new THREE.MeshStandardMaterial({
    color: 0xa3e635,
    emissive: 0x65a30d,
    emissiveIntensity: 2.6,
    roughness: 0.2,
  });
  const zombieSkin = new THREE.MeshStandardMaterial({ color: 0x84cc16, roughness: 0.7 });
  const coatMat = new THREE.MeshStandardMaterial({ color: 0x475569, roughness: 0.85 });
  const coneMat = new THREE.MeshStandardMaterial({ color: 0xf97316, roughness: 0.65 });
  parts.emissiveMats?.push(mutagenMat);

  // Full moon over the moonlit suburban yard
  const moon = new THREE.Mesh(
    new THREE.SphereGeometry(14, 20, 16),
    new THREE.MeshBasicMaterial({ color: 0xfef9c3, fog: false }),
  );
  moon.position.set(42, 62, -distanceM - 110);
  envGroup.add(moon);

  // Smashed suburban picket fence sections & tilted streetlamps
  for (let i = 0; i < 10; i++) {
    for (const side of [-1, 1]) {
      const picket = new THREE.Mesh(new THREE.BoxGeometry(0.9, 5.2, 0.35), fenceMat);
      picket.position.set(side * (28 + (i % 2) * 3.5), 2.4, -20 - i * 9);
      picket.rotation.z = side * (0.12 + (i % 3) * 0.08);
      envGroup.add(picket);
    }
  }

  // Tilted streetlamps & glowing mutagen barrels
  for (const side of [-1, 1]) {
    for (const z of [-42, -74]) {
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.42, 16, 8), darkMetal);
      pole.position.set(side * 34, 8, z);
      pole.rotation.z = side * -0.14;
      envGroup.add(pole);

      const lamp = new THREE.Mesh(new THREE.SphereGeometry(1.15, 10, 8), mutagenMat);
      lamp.position.set(side * 32.2, 15.6, z);
      envGroup.add(lamp);

      const barrel = new THREE.Mesh(new THREE.CylinderGeometry(1.6, 1.6, 3.6, 12), darkMetal);
      barrel.position.set(side * 25, 1.8, z + 6);
      envGroup.add(barrel);

      const ooze = new THREE.Mesh(new THREE.CylinderGeometry(1.42, 1.42, 0.5, 12), mutagenMat);
      ooze.position.set(side * 25, 3.7, z + 6);
      envGroup.add(ooze);
    }
  }

  // Hopping zombie minions cheering on the flanks
  const minions: THREE.Object3D[] = [];
  for (let i = 0; i < 6; i++) {
    const zmb = new THREE.Group();
    const side = i < 3 ? -1 : 1;
    const idx = i % 3;
    zmb.position.set(side * (23 + idx * 5.2), 0, -distanceM + 22 + idx * 9);
    const body = new THREE.Mesh(new THREE.BoxGeometry(2.1, 3.2, 1.3), coatMat);
    body.position.y = 2.6;
    zmb.add(body);
    const head = new THREE.Mesh(new THREE.BoxGeometry(1.85, 1.85, 1.85), zombieSkin);
    head.position.y = 5.1;
    zmb.add(head);
    if (i % 2 === 0) {
      const cone = new THREE.Mesh(new THREE.ConeGeometry(1.15, 2.3, 8), coneMat);
      cone.position.y = 6.9;
      zmb.add(cone);
    }
    envGroup.add(zmb);
    minions.push(zmb);
  }
  parts.minions = minions;

  addEmberCloud(envGroup, parts, distanceM, 0xa3e635, 130);
}

export function buildZombotModel(bossRoot: THREE.Group, parts: BossAnimParts): void {
  const oliveTex = getRivetedArmorTextures("#647c38", "#2d3b16", "#e2e8f0", 2, 2);
  const crimsonTex = getRivetedArmorTextures("#991b1b", "#450a0a", "#f1f5f9", 2, 1);
  const slateTex = getRivetedArmorTextures("#3b4b5e", "#17202b", "#cbd5e1", 2, 2);
  const bootTex = getRivetedArmorTextures("#594230", "#291c13", "#cbd5e1", 2, 1);

  const oliveMat = new THREE.MeshStandardMaterial({
    map: oliveTex?.map,
    bumpMap: oliveTex?.bumpMap,
    bumpScale: 0.42,
    color: oliveTex ? 0xffffff : 0x647c38,
    roughness: 0.46,
    metalness: 0.62,
  });
  const oliveDarkMat = new THREE.MeshStandardMaterial({
    map: oliveTex?.map,
    bumpMap: oliveTex?.bumpMap,
    bumpScale: 0.35,
    color: 0x455825,
    roughness: 0.54,
    metalness: 0.65,
  });
  const crimsonMat = new THREE.MeshStandardMaterial({
    map: crimsonTex?.map,
    bumpMap: crimsonTex?.bumpMap,
    bumpScale: 0.4,
    color: crimsonTex ? 0xffffff : 0x991b1b,
    roughness: 0.4,
    metalness: 0.58,
  });
  const slateMat = new THREE.MeshStandardMaterial({
    map: slateTex?.map,
    bumpMap: slateTex?.bumpMap,
    bumpScale: 0.38,
    color: slateTex ? 0xffffff : 0x3b4b5e,
    roughness: 0.48,
    metalness: 0.68,
  });
  const bootMat = new THREE.MeshStandardMaterial({
    map: bootTex?.map,
    bumpMap: bootTex?.bumpMap,
    bumpScale: 0.4,
    color: bootTex ? 0xffffff : 0x594230,
    roughness: 0.58,
    metalness: 0.55,
  });
  const darkJointMat = new THREE.MeshStandardMaterial({ color: 0x181c22, roughness: 0.55, metalness: 0.8 });
  const silverMat = new THREE.MeshStandardMaterial({ color: 0xdbe4ee, roughness: 0.24, metalness: 0.92 });
  const eyeYellowMat = new THREE.MeshStandardMaterial({
    color: 0xfef08a,
    emissive: 0xfacc15,
    emissiveIntensity: 3.2,
    roughness: 0.15,
  });
  const coreGlowMat = new THREE.MeshStandardMaterial({
    color: 0xd9f99d,
    emissive: 0x84cc16,
    emissiveIntensity: 3.0,
    roughness: 0.18,
  });
  const brainMat = new THREE.MeshStandardMaterial({ color: 0x84cc16, roughness: 0.52, metalness: 0.05 });
  const labCoatMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.72 });
  const redKnobMat = new THREE.MeshStandardMaterial({ color: 0xef4444, emissive: 0x991b1b, emissiveIntensity: 0.8, roughness: 0.25 });
  parts.emissiveMats?.push(eyeYellowMat, coreGlowMat);

  // Multicolored cable materials (red, blue, yellow, black — signature Ref 1 detail!)
  const cableMats = [
    new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.42, metalness: 0.15 }),
    new THREE.MeshStandardMaterial({ color: 0x2563eb, roughness: 0.42, metalness: 0.15 }),
    new THREE.MeshStandardMaterial({ color: 0xeab308, roughness: 0.42, metalness: 0.15 }),
    new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.6, metalness: 0.35 }),
  ];

  const addCableBundle = (parent: THREE.Object3D, origin: THREE.Vector3, end: THREE.Vector3, bow: THREE.Vector3) => {
    cableMats.forEach((cMat, idx) => {
      const offset = new THREE.Vector3((idx - 1.5) * 0.55, (idx % 2) * 0.5, ((idx + 1) % 2) * 0.55);
      const mid = origin.clone().lerp(end, 0.5).add(bow).add(offset);
      const curve = new THREE.CatmullRomCurve3([
        origin.clone().add(offset.clone().multiplyScalar(0.5)),
        mid,
        end.clone().add(offset.clone().multiplyScalar(0.5)),
      ]);
      const mesh = new THREE.Mesh(new THREE.TubeGeometry(curve, 14, 0.42, 7, false), cMat);
      parent.add(mesh);
    });
  };

  // --- STURDY DARK SLATE-BLUE PANELED LEGS & HEAVY BROWN-STEEL BOOTS ---
  for (const side of [-1, 1]) {
    const legX = side * 9.8;
    // Heavy brown-steel boot with bolted toe-cap
    const bootSole = new THREE.Mesh(new THREE.BoxGeometry(8.8, 2.2, 13.5), darkJointMat);
    bootSole.position.set(legX, 1.1, 1.8);
    bossRoot.add(bootSole);

    const bootUpper = new THREE.Mesh(new THREE.BoxGeometry(7.8, 3.8, 11.4), bootMat);
    bootUpper.position.set(legX, 3.8, 1.2);
    bootUpper.castShadow = true;
    bossRoot.add(bootUpper);

    const toeCap = new THREE.Mesh(new THREE.CylinderGeometry(3.8, 4.0, 3.4, 10), bootMat);
    toeCap.position.set(legX, 3.5, 6.2);
    bossRoot.add(toeCap);

    // Slate-blue paneled shin & knee guard
    const shin = new THREE.Mesh(new THREE.BoxGeometry(6.4, 8.5, 6.8), slateMat);
    shin.position.set(legX, 9.6, 0.2);
    shin.castShadow = true;
    bossRoot.add(shin);

    const kneeCap = new THREE.Mesh(new THREE.CylinderGeometry(3.4, 3.4, 6.8, 12), oliveDarkMat);
    kneeCap.rotation.z = Math.PI / 2;
    kneeCap.position.set(legX, 14.2, 1.8);
    bossRoot.add(kneeCap);

    // Thigh + chrome hydraulic piston
    const thigh = new THREE.Mesh(new THREE.BoxGeometry(6.8, 6.8, 6.6), slateMat);
    thigh.position.set(legX, 17.6, -0.2);
    thigh.castShadow = true;
    bossRoot.add(thigh);

    const piston = new THREE.Mesh(new THREE.CylinderGeometry(0.65, 0.65, 9.5, 8), silverMat);
    piston.position.set(legX + side * 3.4, 13.5, 2.2);
    bossRoot.add(piston);
  }

  // --- PELVIS & HULKING OLIVE-GREEN ARMORED TORSO ---
  const pelvis = new THREE.Mesh(new THREE.BoxGeometry(19.5, 4.6, 11.5), slateMat);
  pelvis.position.set(0, 19.2, 0);
  bossRoot.add(pelvis);

  // Main layered olive chest hull
  const torsoMain = new THREE.Mesh(new THREE.BoxGeometry(22.5, 13.5, 14.2), oliveMat);
  torsoMain.position.set(0, 26.8, 0.2);
  torsoMain.castShadow = true;
  bossRoot.add(torsoMain);

  // Beveled layered chest breastplates
  for (const side of [-1, 1]) {
    const chestPlate = new THREE.Mesh(new THREE.BoxGeometry(8.6, 8.8, 3.2), oliveMat);
    chestPlate.position.set(side * 5.6, 27.6, 7.2);
    chestPlate.rotation.y = side * -0.14;
    bossRoot.add(chestPlate);
  }

  // Glowing reactor core recessed in chest
  const coreHousing = new THREE.Mesh(new THREE.CylinderGeometry(4.4, 4.8, 2.4, 16), darkJointMat);
  coreHousing.rotation.x = Math.PI / 2;
  coreHousing.position.set(0, 24.4, 7.2);
  bossRoot.add(coreHousing);

  const coreOrb = new THREE.Mesh(new THREE.SphereGeometry(3.5, 16, 14), coreGlowMat);
  coreOrb.position.set(0, 24.4, 7.8);
  bossRoot.add(coreOrb);
  parts.coreMesh = coreOrb;

  // --- HEAVY BOLTED CRIMSON NECK COLLAR WITH LARGE SILVER RIVETS! ---
  const collar = new THREE.Mesh(new THREE.CylinderGeometry(8.6, 10.2, 3.6, 18), crimsonMat);
  collar.position.set(0, 33.8, 0.6);
  bossRoot.add(collar);

  for (let i = 0; i < 14; i++) {
    const a = (i / 14) * Math.PI * 2;
    const rivet = new THREE.Mesh(new THREE.SphereGeometry(0.68, 10, 8), silverMat);
    rivet.position.set(Math.cos(a) * 9.3, 33.8, 0.6 + Math.sin(a) * 9.3);
    bossRoot.add(rivet);
  }

  // --- TWIN CURVED CORRUGATED DORSAL EXHAUST PIPES ---
  for (const side of [-1, 1]) {
    const pipeCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(side * 8.2, 29.0, -6.4),
      new THREE.Vector3(side * 11.4, 34.8, -8.5),
      new THREE.Vector3(side * 12.6, 41.2, -7.0),
      new THREE.Vector3(side * 11.8, 44.5, -5.2),
    ]);
    const pipe = new THREE.Mesh(new THREE.TubeGeometry(pipeCurve, 18, 1.55, 10, false), darkJointMat);
    pipe.castShadow = true;
    bossRoot.add(pipe);

    // Corrugated metal rings along exhaust
    for (let r = 1; r <= 8; r++) {
      const t = r / 9;
      const pt = pipeCurve.getPoint(t);
      const tan = pipeCurve.getTangent(t);
      const ring = new THREE.Mesh(new THREE.TorusGeometry(1.78, 0.25, 6, 12), silverMat);
      ring.position.copy(pt);
      ring.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), tan);
      bossRoot.add(ring);
    }

    const exhaustGlow = new THREE.Mesh(new THREE.CylinderGeometry(1.3, 1.3, 0.6, 10), eyeYellowMat);
    exhaustGlow.position.set(side * 11.8, 44.6, -5.2);
    bossRoot.add(exhaustGlow);
  }

  // --- MASSIVE LAYERED DOME SHOULDER PAULDRONS, EXPOSED MULTICOLORED CABLES & ARTICULATED 4-FINGERED HANDS ---
  const buildZombotArm = (side: number): THREE.Group => {
    const arm = new THREE.Group();
    arm.position.set(side * 15.2, 30.8, 0.8);

    // Exposed dark mechanical shoulder socket
    const socket = new THREE.Mesh(new THREE.SphereGeometry(3.8, 12, 10), darkJointMat);
    arm.add(socket);

    // Huge layered rounded olive-green dome pauldron
    const pauldron = new THREE.Mesh(new THREE.SphereGeometry(6.4, 16, 14, 0, Math.PI * 2, 0, Math.PI * 0.65), oliveMat);
    pauldron.position.set(side * 2.4, 2.2, 0);
    pauldron.rotation.z = side * -0.45;
    pauldron.castShadow = true;
    arm.add(pauldron);

    const pauldronRim = new THREE.Mesh(new THREE.TorusGeometry(6.2, 0.55, 8, 22), oliveDarkMat);
    pauldronRim.position.set(side * 3.1, 0.9, 0);
    pauldronRim.rotation.x = Math.PI / 2;
    pauldronRim.rotation.y = side * -0.45;
    arm.add(pauldronRim);

    // Vivid multicolored cable bundle exposed under the shoulder joint!
    addCableBundle(
      arm,
      new THREE.Vector3(side * -1.2, -0.5, 2.2),
      new THREE.Vector3(side * 4.4, -7.2, 3.0),
      new THREE.Vector3(side * 2.8, -1.8, 3.2),
    );

    // Upper arm + elbow hinge
    const upper = new THREE.Mesh(new THREE.CylinderGeometry(3.0, 2.8, 9.2, 12), darkJointMat);
    upper.position.set(side * 4.2, -5.2, 1.0);
    upper.rotation.z = side * 0.16;
    arm.add(upper);

    const elbow = new THREE.Mesh(new THREE.CylinderGeometry(3.3, 3.3, 5.2, 12), crimsonMat);
    elbow.rotation.z = Math.PI / 2;
    elbow.position.set(side * 5.0, -10.2, 1.8);
    arm.add(elbow);

    // Chunky olive riveted forearm
    const forearm = new THREE.Mesh(new THREE.BoxGeometry(6.4, 9.6, 6.8), oliveMat);
    forearm.position.set(side * 5.4, -15.6, 3.4);
    forearm.rotation.x = -0.22;
    forearm.castShadow = true;
    arm.add(forearm);

    // Exposed multicolored wrist cables!
    addCableBundle(
      arm,
      new THREE.Vector3(side * 5.2, -18.8, 5.2),
      new THREE.Vector3(side * 5.6, -21.8, 5.8),
      new THREE.Vector3(side * 1.6, -0.2, 2.2),
    );

    // Huge articulated 4-fingered armored hand with bolted silver knuckles!
    const hand = new THREE.Group();
    hand.position.set(side * 5.6, -22.2, 4.8);

    const palm = new THREE.Mesh(new THREE.BoxGeometry(6.4, 4.4, 5.8), oliveDarkMat);
    hand.add(palm);

    // 3 heavy front fingers + 1 opposing thumb (4-fingered mech hand)
    for (let f = -1; f <= 1; f++) {
      const fx = f * 2.05;
      const knuckleBolt = new THREE.Mesh(new THREE.SphereGeometry(0.72, 8, 8), silverMat);
      knuckleBolt.position.set(fx, -2.0, 2.6);
      hand.add(knuckleBolt);

      const seg1 = new THREE.Mesh(new THREE.BoxGeometry(1.45, 3.2, 1.75), oliveMat);
      seg1.position.set(fx, -3.5, 2.2);
      seg1.rotation.x = 0.25;
      hand.add(seg1);

      const seg2 = new THREE.Mesh(new THREE.BoxGeometry(1.3, 2.6, 1.55), slateMat);
      seg2.position.set(fx, -5.6, 1.1);
      seg2.rotation.x = 0.85;
      hand.add(seg2);
    }

    // Articulated opposing thumb
    const thumb = new THREE.Mesh(new THREE.BoxGeometry(1.6, 3.6, 1.8), oliveMat);
    thumb.position.set(-side * 3.4, -2.2, 2.4);
    thumb.rotation.z = side * 0.65;
    hand.add(thumb);

    arm.add(hand);
    return arm;
  };

  const leftArm = buildZombotArm(-1);
  const rightArm = buildZombotArm(1);
  bossRoot.add(leftArm, rightArm);
  parts.leftWingOrArm = leftArm;
  parts.rightWingOrArm = rightArm;

  // --- CHUNKY SQUARE ROBOTIC HEAD + JAGGED METAL TEETH + OPEN COCKPIT WITH DR. ZOMBOSS! ---
  const headGroup = new THREE.Group();
  headGroup.position.set(0, 39.2, 1.4);

  // Lower boxy armored face housing (open on top for the cockpit!)
  const headLower = new THREE.Mesh(new THREE.BoxGeometry(15.6, 8.2, 13.8), oliveMat);
  headLower.position.set(0, -1.2, 0);
  headLower.castShadow = true;
  headGroup.add(headLower);

  // Angry overhanging metallic brow ridge
  const brow = new THREE.Mesh(new THREE.BoxGeometry(16.4, 2.2, 4.4), oliveDarkMat);
  brow.position.set(0, 1.6, 6.2);
  brow.rotation.x = 0.18;
  headGroup.add(brow);

  // Slanted glowing yellow robotic eyes
  for (const side of [-1, 1]) {
    const eyeBg = new THREE.Mesh(new THREE.BoxGeometry(4.4, 2.2, 0.8), darkJointMat);
    eyeBg.position.set(side * 3.8, -0.2, 6.85);
    eyeBg.rotation.z = side * 0.18;
    headGroup.add(eyeBg);

    const eyeGlow = new THREE.Mesh(new THREE.BoxGeometry(3.8, 1.55, 0.9), eyeYellowMat);
    eyeGlow.position.set(side * 3.8, -0.2, 7.05);
    eyeGlow.rotation.z = side * 0.18;
    headGroup.add(eyeGlow);
  }

  // Hinged metallic jaw with jagged steel teeth!
  const jawPivot = new THREE.Group();
  jawPivot.position.set(0, -4.4, 3.8);
  const jawBox = new THREE.Mesh(new THREE.BoxGeometry(13.8, 2.8, 8.2), oliveDarkMat);
  jawBox.position.set(0, -0.6, 1.6);
  jawPivot.add(jawBox);

  // Mouth dark interior
  const mouthDark = new THREE.Mesh(new THREE.BoxGeometry(11.6, 2.4, 1.2), darkJointMat);
  mouthDark.position.set(0, 1.1, 3.2);
  jawPivot.add(mouthDark);

  // 9 jagged silver metal teeth (upper + lower)
  for (let t = -4; t <= 4; t++) {
    const toothL = new THREE.Mesh(new THREE.ConeGeometry(0.62, 1.65, 4), silverMat);
    toothL.position.set(t * 1.32, 0.95, 5.2);
    jawPivot.add(toothL);

    const toothU = new THREE.Mesh(new THREE.ConeGeometry(0.58, 1.5, 4), silverMat);
    toothU.rotation.x = Math.PI;
    toothU.position.set(t * 1.32 + 0.3, -2.55, 7.15);
    headGroup.add(toothU);
  }
  headGroup.add(jawPivot);
  parts.jawPivot = jawPivot;

  // --- OPEN COCKPIT RIM & DR. ZOMBOSS AT THE CONTROLS! ---
  const cockpitRim = new THREE.Mesh(new THREE.TorusGeometry(6.8, 0.85, 10, 20), crimsonMat);
  cockpitRim.rotation.x = Math.PI / 2;
  cockpitRim.position.set(0, 3.1, 0.2);
  headGroup.add(cockpitRim);

  // Curved glass windshield arc at the front of the open cockpit
  const windshield = new THREE.Mesh(
    new THREE.CylinderGeometry(6.5, 6.8, 3.6, 16, 1, true, -Math.PI * 0.42, Math.PI * 0.84),
    new THREE.MeshPhysicalMaterial({
      color: 0xa5f3fc,
      transparent: true,
      opacity: 0.28,
      roughness: 0.08,
      metalness: 0.1,
      side: THREE.DoubleSide,
    }),
  );
  windshield.position.set(0, 4.9, 0.2);
  headGroup.add(windshield);

  // Control console inside cockpit
  const consoleDash = new THREE.Mesh(new THREE.BoxGeometry(8.2, 2.2, 2.8), darkJointMat);
  consoleDash.position.set(0, 3.4, 3.8);
  headGroup.add(consoleDash);

  // Twin red-knobbed joysticks!
  const joysticks: THREE.Object3D[] = [];
  for (const side of [-1, 1]) {
    const stickPivot = new THREE.Group();
    stickPivot.position.set(side * 2.4, 4.2, 3.6);
    const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.28, 2.8, 8), silverMat);
    shaft.position.y = 1.4;
    stickPivot.add(shaft);
    const knob = new THREE.Mesh(new THREE.SphereGeometry(0.75, 12, 10), redKnobMat);
    knob.position.y = 2.95;
    stickPivot.add(knob);
    headGroup.add(stickPivot);
    joysticks.push(stickPivot);
  }
  parts.joysticks = joysticks;

  // DR. ZOMBOSS inside the open cockpit!
  const pilot = new THREE.Group();
  pilot.position.set(0, 4.2, 0.6);
  pilot.scale.setScalar(1.22);

  // Crisp white lab coat torso & collar
  const coat = new THREE.Mesh(new THREE.CylinderGeometry(2.3, 2.9, 3.8, 12), labCoatMat);
  coat.position.y = 1.4;
  pilot.add(coat);

  // Lab coat arms reaching forward to grip the twin joysticks!
  for (const side of [-1, 1]) {
    const pArm = new THREE.Mesh(new THREE.CylinderGeometry(0.58, 0.52, 3.4, 8), labCoatMat);
    pArm.position.set(side * 2.1, 2.0, 1.6);
    pArm.rotation.x = Math.PI * 0.42;
    pArm.rotation.z = side * -0.15;
    pilot.add(pArm);

    const pHand = new THREE.Mesh(new THREE.SphereGeometry(0.65, 8, 8), brainMat);
    pHand.position.set(side * 2.35, 2.5, 3.1);
    pilot.add(pHand);
  }

  // Iconic giant bulbous green brain head!
  const face = new THREE.Mesh(new THREE.BoxGeometry(3.2, 2.6, 2.9), brainMat);
  face.position.set(0, 4.2, 0.4);
  pilot.add(face);

  // Sculpted oversized multi-lobe brain hemispheres
  for (const side of [-1, 1]) {
    const lobe = new THREE.Mesh(new THREE.SphereGeometry(2.55, 14, 12), brainMat);
    lobe.scale.set(0.95, 1.08, 1.25);
    lobe.position.set(side * 1.15, 6.2, -0.2);
    pilot.add(lobe);
  }
  const brainCap = new THREE.Mesh(new THREE.SphereGeometry(2.4, 14, 12), brainMat);
  brainCap.scale.set(1.2, 0.85, 1.15);
  brainCap.position.set(0, 7.2, -0.3);
  pilot.add(brainCap);

  // Bulging yellow eyes & manic grin on Dr. Zomboss
  for (const side of [-1, 1]) {
    const zEye = new THREE.Mesh(new THREE.SphereGeometry(0.52, 10, 8), eyeYellowMat);
    zEye.position.set(side * 0.82, 4.45, 1.85);
    pilot.add(zEye);
    const pupil = new THREE.Mesh(new THREE.SphereGeometry(0.22, 8, 8), darkJointMat);
    pupil.position.set(side * 0.82, 4.45, 2.28);
    pilot.add(pupil);
  }
  const grin = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.65, 0.4), labCoatMat);
  grin.position.set(0, 3.4, 1.85);
  pilot.add(grin);

  headGroup.add(pilot);
  parts.zombossPilot = pilot;

  bossRoot.add(headGroup);
  parts.headOrDome = headGroup;
}

// ============================================================================
// BOSS 3: MEGA-ROBOTEN MK-IX (Colossal Industrial Siege-Mech)
// ============================================================================

export function buildRobotArena(
  envGroup: THREE.Group,
  parts: BossAnimParts,
  distanceM: number,
): void {
  const metalTex = getRivetedArmorTextures("#2d3748", "#0f172a", "#94a3b8", 2, 3);
  const pylonMat = new THREE.MeshStandardMaterial({
    map: metalTex?.map,
    bumpMap: metalTex?.bumpMap,
    bumpScale: 0.35,
    color: metalTex ? 0xffffff : 0x2d3748,
    roughness: 0.45,
    metalness: 0.78,
  });
  const cyanMat = new THREE.MeshStandardMaterial({
    color: 0x7dd3fc,
    emissive: 0x0ea5e9,
    emissiveIntensity: 3.0,
  });
  const lavaMat = new THREE.MeshBasicMaterial({ color: 0xf97316, transparent: true, opacity: 0.62 });
  parts.emissiveMats?.push(cyanMat);

  // Glowing volcanic magma trenches flanking the fairway
  for (const side of [-1, 1]) {
    const trench = new THREE.Mesh(new THREE.PlaneGeometry(11, 180), lavaMat);
    trench.rotation.x = -Math.PI / 2;
    trench.position.set(side * 34, 0.04, -distanceM + 20);
    envGroup.add(trench);
  }

  // Towering angled industrial reactor gantries with cyan beacons
  for (let i = 0; i < 6; i++) {
    const side = i % 2 === 0 ? -1 : 1;
    const z = -34 - Math.floor(i / 2) * 32;
    const h = 34 + (i % 3) * 8;
    const pylon = new THREE.Mesh(new THREE.BoxGeometry(5.5, h, 5.5), pylonMat);
    pylon.position.set(side * 44, h * 0.5, z);
    pylon.rotation.z = side * 0.08;
    pylon.castShadow = true;
    envGroup.add(pylon);

    const beam = new THREE.Mesh(new THREE.BoxGeometry(10, 2.2, 2.2), pylonMat);
    beam.position.set(side * 39, h - 4, z);
    envGroup.add(beam);

    const beacon = new THREE.Mesh(new THREE.SphereGeometry(1.8, 12, 10), cyanMat);
    beacon.position.set(side * 44, h + 1.5, z);
    envGroup.add(beacon);
  }

  addEmberCloud(envGroup, parts, distanceM, 0x38bdf8, 150);
}

export function buildMegaRobotModel(bossRoot: THREE.Group, parts: BossAnimParts): void {
  const hullTex = getRivetedArmorTextures("#3b4a5e", "#111827", "#e2e8f0", 2, 2);
  const darkTex = getRivetedArmorTextures("#1e293b", "#090d16", "#94a3b8", 2, 2);

  const hullMat = new THREE.MeshStandardMaterial({
    map: hullTex?.map,
    bumpMap: hullTex?.bumpMap,
    bumpScale: 0.4,
    color: hullTex ? 0xffffff : 0x3b4a5e,
    roughness: 0.36,
    metalness: 0.82,
  });
  const darkMat = new THREE.MeshStandardMaterial({
    map: darkTex?.map,
    bumpMap: darkTex?.bumpMap,
    bumpScale: 0.32,
    color: darkTex ? 0xffffff : 0x1e293b,
    roughness: 0.48,
    metalness: 0.85,
  });
  const hazardMat = new THREE.MeshStandardMaterial({ color: 0xf59e0b, roughness: 0.4, metalness: 0.45 });
  const chromeMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.2, metalness: 0.95 });
  const cyanMat = new THREE.MeshStandardMaterial({
    color: 0xe0f2fe,
    emissive: 0x0ea5e9,
    emissiveIntensity: 3.4,
    roughness: 0.15,
  });
  const missileRedMat = new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.35, metalness: 0.5 });
  parts.emissiveMats?.push(cyanMat);

  // --- SPLAYED HYDRAULIC SIEGE LEGS & STABILIZER FEET ---
  for (const side of [-1, 1]) {
    const lx = side * 10.5;
    const foot = new THREE.Mesh(new THREE.BoxGeometry(9.6, 3.4, 14.5), darkMat);
    foot.position.set(lx, 1.7, 1.5);
    foot.castShadow = true;
    bossRoot.add(foot);

    const shin = new THREE.Mesh(new THREE.BoxGeometry(6.8, 12.5, 7.6), hullMat);
    shin.position.set(lx, 9.2, 0.2);
    shin.castShadow = true;
    bossRoot.add(shin);

    const knee = new THREE.Mesh(new THREE.BoxGeometry(7.8, 4.4, 8.6), hazardMat);
    knee.position.set(lx, 15.8, 1.2);
    bossRoot.add(knee);

    const thigh = new THREE.Mesh(new THREE.BoxGeometry(7.4, 7.8, 7.4), hullMat);
    thigh.position.set(lx * 0.94, 20.6, -0.2);
    bossRoot.add(thigh);

    // Dual hydraulic struts
    for (const zOff of [-2.4, 3.2]) {
      const piston = new THREE.Mesh(new THREE.CylinderGeometry(0.65, 0.65, 11.5, 8), chromeMat);
      piston.position.set(lx + side * 3.8, 12.5, zOff);
      bossRoot.add(piston);
    }
  }

  // --- LAYERED ARMORED CHEST & SPINNING PLASMA TURBINE REACTOR CORE ---
  const pelvis = new THREE.Mesh(new THREE.BoxGeometry(20, 4.5, 11.5), darkMat);
  pelvis.position.set(0, 22.8, 0);
  bossRoot.add(pelvis);

  const torso = new THREE.Mesh(new THREE.BoxGeometry(24, 14.5, 14.5), hullMat);
  torso.position.set(0, 31.0, 0.2);
  torso.castShadow = true;
  bossRoot.add(torso);

  // Beveled layered chest plates
  for (const side of [-1, 1]) {
    const plate = new THREE.Mesh(new THREE.BoxGeometry(8.5, 11.2, 3.6), hullMat);
    plate.position.set(side * 7.2, 31.2, 7.4);
    plate.rotation.y = side * -0.2;
    bossRoot.add(plate);
  }

  // Recessed glowing plasma turbine reactor core behind ribcage grille
  const coreRing = new THREE.Mesh(new THREE.TorusGeometry(5.2, 0.9, 10, 24), darkMat);
  coreRing.position.set(0, 28.8, 7.6);
  bossRoot.add(coreRing);

  const coreOrb = new THREE.Mesh(new THREE.IcosahedronGeometry(4.2, 1), cyanMat);
  coreOrb.position.set(0, 28.8, 7.2);
  bossRoot.add(coreOrb);
  parts.coreMesh = coreOrb;

  // Armored reactor grille bars
  for (let b = -2; b <= 2; b++) {
    const bar = new THREE.Mesh(new THREE.BoxGeometry(0.55, 9.6, 0.65), darkMat);
    bar.position.set(b * 1.9, 28.8, 8.6);
    bossRoot.add(bar);
  }

  // --- SHOULDER-MOUNTED 6-TUBE MISSILE PODS & SIEGE ARMS ---
  const buildSiegeArm = (side: number): THREE.Group => {
    const arm = new THREE.Group();
    arm.position.set(side * 16.2, 34.5, 0.6);

    // Massive layered shoulder armor + 6-tube missile pod on top!
    const pauldron = new THREE.Mesh(new THREE.BoxGeometry(9.2, 8.2, 11.2), hullMat);
    pauldron.position.set(side * 2.2, 1.8, 0);
    pauldron.castShadow = true;
    arm.add(pauldron);

    const pod = new THREE.Mesh(new THREE.BoxGeometry(6.8, 5.2, 7.2), darkMat);
    pod.position.set(side * 2.2, 7.6, -0.4);
    arm.add(pod);

    for (let r = 0; r < 2; r++) {
      for (let c = -1; c <= 1; c++) {
        const tip = new THREE.Mesh(new THREE.ConeGeometry(0.82, 1.8, 8), missileRedMat);
        tip.rotation.x = Math.PI / 2;
        tip.position.set(side * 2.2 + c * 1.85, 6.6 + r * 2.0, 3.6);
        arm.add(tip);
      }
    }

    // Upper arm + shield cannon + 3-clawed manipulator
    const upper = new THREE.Mesh(new THREE.CylinderGeometry(3.2, 2.9, 10.5, 10), darkMat);
    upper.position.set(side * 4.2, -5.8, 1.2);
    arm.add(upper);

    const cannon = new THREE.Mesh(new THREE.CylinderGeometry(3.6, 3.8, 11.5, 12), hullMat);
    cannon.rotation.x = Math.PI / 2;
    cannon.position.set(side * 5.2, -13.2, 5.6);
    cannon.castShadow = true;
    arm.add(cannon);

    const muzzle = new THREE.Mesh(new THREE.TorusGeometry(2.8, 0.45, 8, 16), cyanMat);
    muzzle.position.set(side * 5.2, -13.2, 11.4);
    arm.add(muzzle);

    // 3 articulated industrial manipulator claws around cannon
    for (let cl = 0; cl < 3; cl++) {
      const a = (cl / 3) * Math.PI * 2;
      const claw = new THREE.Mesh(new THREE.BoxGeometry(1.1, 3.4, 2.8), chromeMat);
      claw.position.set(side * 5.2 + Math.cos(a) * 3.8, -13.2 + Math.sin(a) * 3.8, 10.2);
      claw.rotation.z = a;
      arm.add(claw);
    }

    return arm;
  };

  const leftArm = buildSiegeArm(-1);
  const rightArm = buildSiegeArm(1);
  bossRoot.add(leftArm, rightArm);
  parts.leftWingOrArm = leftArm;
  parts.rightWingOrArm = rightArm;

  // --- ARMORED VISOR HEAD & ROTATING RADAR CROWN ---
  const head = new THREE.Group();
  head.position.set(0, 41.2, 1.2);

  const helm = new THREE.Mesh(new THREE.BoxGeometry(12.2, 7.6, 10.8), hullMat);
  helm.castShadow = true;
  head.add(helm);

  const visor = new THREE.Mesh(new THREE.BoxGeometry(10.4, 2.2, 1.2), cyanMat);
  visor.position.set(0, 0.4, 5.4);
  head.add(visor);

  // Rotating radar crown
  const crown = new THREE.Group();
  crown.position.set(0, 5.4, 0);
  const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.65, 1.0, 3.8, 8), darkMat);
  crown.add(mast);
  const dish = new THREE.Mesh(new THREE.TorusGeometry(3.4, 0.48, 8, 18), cyanMat);
  dish.rotation.x = Math.PI / 2;
  dish.position.y = 2.0;
  crown.add(dish);
  const orb = new THREE.Mesh(new THREE.OctahedronGeometry(1.6, 0), cyanMat);
  orb.position.y = 2.4;
  crown.add(orb);
  head.add(crown);

  bossRoot.add(head);
  parts.headOrDome = head;
  parts.crownSpinner = crown;
}

// ============================================================================
// BOSS 4: ELDDRAKEN IGNIS (Colossal 64m-Wingspan Volcanic Wyrm-Dragon)
// ============================================================================

export function buildDragonArena(
  envGroup: THREE.Group,
  parts: BossAnimParts,
  distanceM: number,
): void {
  const rockTex = getWeatheredStoneTextures("#2c1e1d", 2, 3);
  const rockMat = new THREE.MeshStandardMaterial({
    map: rockTex?.map,
    bumpMap: rockTex?.bumpMap,
    bumpScale: 0.45,
    color: rockTex ? 0xffffff : 0x2c1e1d,
    roughness: 0.92,
  });
  const lavaMat = new THREE.MeshBasicMaterial({ color: 0xf97316, transparent: true, opacity: 0.72 });

  // Flanking volcanic lava rivers
  for (const side of [-1, 1]) {
    const river = new THREE.Mesh(new THREE.PlaneGeometry(14, 195), lavaMat);
    river.rotation.x = -Math.PI / 2;
    river.position.set(side * 38, 0.04, -distanceM + 25);
    envGroup.add(river);
  }

  // Jagged obsidian canyon spires framing the dragon
  for (let i = 0; i < 10; i++) {
    const side = i % 2 === 0 ? -1 : 1;
    const h = 32 + (i % 4) * 12;
    const spire = new THREE.Mesh(new THREE.ConeGeometry(8 + (i % 3) * 3, h, 6), rockMat);
    spire.position.set(side * (44 + (i % 3) * 10), h * 0.48, -32 - i * 14);
    spire.rotation.z = side * -0.09;
    spire.castShadow = true;
    envGroup.add(spire);
  }

  addEmberCloud(envGroup, parts, distanceM, 0xfb923c, 190);
}

export function buildFireDragonModel(bossRoot: THREE.Group, parts: BossAnimParts): void {
  const scaleTex = getDragonScaleTextures(3, 3);
  const rockTex = getWeatheredStoneTextures("#2a1d1c", 2, 2);

  const scaleMat = new THREE.MeshStandardMaterial({
    map: scaleTex?.map,
    bumpMap: scaleTex?.bumpMap,
    bumpScale: 0.55,
    color: scaleTex ? 0xffffff : 0x7c1d18,
    roughness: 0.52,
    metalness: 0.22,
  });
  const obsidianMat = new THREE.MeshStandardMaterial({
    map: rockTex?.map,
    bumpMap: rockTex?.bumpMap,
    bumpScale: 0.4,
    color: 0x261a1b,
    roughness: 0.85,
  });
  const wingMembraneMat = new THREE.MeshStandardMaterial({
    color: 0x7f1d1d,
    emissive: 0xb91c1c,
    emissiveIntensity: 0.55,
    roughness: 0.68,
    side: THREE.DoubleSide,
  });
  const boneMat = new THREE.MeshStandardMaterial({ color: 0xe7dcc8, roughness: 0.55, metalness: 0.1 });
  const magmaMat = new THREE.MeshStandardMaterial({
    color: 0xfef08a,
    emissive: 0xf97316,
    emissiveIntensity: 3.8,
    roughness: 0.18,
  });
  parts.emissiveMats?.push(magmaMat);

  // Volcanic rock perch & massive clawed hind feet
  const perch = new THREE.Mesh(new THREE.CylinderGeometry(16, 21, 5.5, 9), obsidianMat);
  perch.position.set(0, 2.75, -1);
  perch.receiveShadow = true;
  bossRoot.add(perch);

  for (const side of [-1, 1]) {
    const leg = new THREE.Mesh(new THREE.CylinderGeometry(3.8, 4.4, 12, 10), scaleMat);
    leg.position.set(side * 10.5, 9.5, 2.5);
    leg.rotation.z = side * -0.18;
    bossRoot.add(leg);

    for (let c = -1; c <= 1; c++) {
      const talon = new THREE.Mesh(new THREE.ConeGeometry(0.95, 4.4, 7), boneMat);
      talon.position.set(side * 10.5 + c * 2.1, 4.8, 6.8);
      talon.rotation.x = Math.PI * 0.65;
      bossRoot.add(talon);
    }
  }

  // Sweeping spiked dragon tail coiling around the perch
  const tailSegs: THREE.Object3D[] = [];
  const tailCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 12, -8),
    new THREE.Vector3(14, 10, -12),
    new THREE.Vector3(24, 11, -3),
    new THREE.Vector3(26, 15, 7),
  ]);
  const tailMesh = new THREE.Mesh(new THREE.TubeGeometry(tailCurve, 22, 2.4, 10, false), scaleMat);
  bossRoot.add(tailMesh);
  for (let s = 1; s <= 7; s++) {
    const pt = tailCurve.getPoint(s / 8);
    const spike = new THREE.Mesh(new THREE.ConeGeometry(0.9, 3.8, 6), boneMat);
    spike.position.set(pt.x, pt.y + 2.4, pt.z);
    bossRoot.add(spike);
    tailSegs.push(spike);
  }
  parts.tailSegments = tailSegs;

  // Sculpted massive dragon chest & blazing magma furnace core
  const body = new THREE.Mesh(new THREE.DodecahedronGeometry(11.6, 1), scaleMat);
  body.scale.set(1.16, 1.32, 0.95);
  body.position.set(0, 20.5, 0);
  body.castShadow = true;
  bossRoot.add(body);

  // Armored chest ribs parting around the molten heart
  for (let r = 0; r < 5; r++) {
    const plate = new THREE.Mesh(new THREE.TorusGeometry(6.4 - r * 0.5, 0.85, 8, 16, Math.PI), obsidianMat);
    plate.position.set(0, 15.0 + r * 2.8, 8.8);
    plate.rotation.x = Math.PI * 0.1;
    bossRoot.add(plate);
  }

  const chestCore = new THREE.Mesh(new THREE.IcosahedronGeometry(5.2, 1), magmaMat);
  chestCore.position.set(0, 20.5, 8.4);
  bossRoot.add(chestCore);
  parts.coreMesh = chestCore;

  // Articulated S-curved neck with dorsal bone spines
  const neckCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 29.5, 1.5),
    new THREE.Vector3(0, 34.5, 3.2),
    new THREE.Vector3(0, 39.2, 7.6),
  ]);
  const neck = new THREE.Mesh(new THREE.TubeGeometry(neckCurve, 14, 3.9, 10, false), scaleMat);
  neck.castShadow = true;
  bossRoot.add(neck);

  for (let i = 0; i < 6; i++) {
    const pt = neckCurve.getPoint(i / 5);
    const spine = new THREE.Mesh(new THREE.ConeGeometry(0.85, 3.6, 5), boneMat);
    spine.position.set(pt.x, pt.y + 1.8, pt.z - 3.6);
    spine.rotation.x = -0.65;
    bossRoot.add(spine);
  }

  // Fiercely sculpted horned dragon skull & articulated magma-breathing jaw
  const head = new THREE.Group();
  head.position.set(0, 38.8, 10.2);
  head.rotation.x = 0.24;

  const cranium = new THREE.Mesh(new THREE.BoxGeometry(7.8, 5.4, 9.2), scaleMat);
  cranium.castShadow = true;
  head.add(cranium);

  const snout = new THREE.Mesh(new THREE.BoxGeometry(5.4, 3.6, 8.6), scaleMat);
  snout.position.set(0, -0.4, 6.8);
  head.add(snout);

  // Articulated fanged lower jaw with molten throat glow
  const jawPivot = new THREE.Group();
  jawPivot.position.set(0, -2.4, 2.2);
  const lowerJaw = new THREE.Mesh(new THREE.BoxGeometry(4.8, 1.8, 9.4), scaleMat);
  lowerJaw.position.set(0, -0.6, 4.4);
  jawPivot.add(lowerJaw);

  const throatFire = new THREE.Mesh(new THREE.SphereGeometry(2.4, 12, 10), magmaMat);
  throatFire.position.set(0, 0.8, 3.2);
  jawPivot.add(throatFire);

  for (const side of [-1, 1]) {
    for (let f = 0; f < 3; f++) {
      const fang = new THREE.Mesh(new THREE.ConeGeometry(0.38, 1.8, 5), boneMat);
      fang.position.set(side * 2.0, 0.9, 3.5 + f * 2.2);
      jawPivot.add(fang);
    }
  }
  head.add(jawPivot);
  parts.jawPivot = jawPivot;

  // Blazing golden eyes & sweeping curved horns
  for (const side of [-1, 1]) {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(1.0, 10, 8), magmaMat);
    eye.position.set(side * 3.1, 1.1, 4.8);
    head.add(eye);

    const hCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(side * 2.6, 2.4, -1.2),
      new THREE.Vector3(side * 6.8, 6.5, -4.8),
      new THREE.Vector3(side * 9.8, 11.2, -3.0),
    ]);
    const horn = new THREE.Mesh(new THREE.TubeGeometry(hCurve, 14, 0.95, 8, false), boneMat);
    head.add(horn);
  }
  bossRoot.add(head);
  parts.headOrDome = head;

  // --- COLOSSAL 64m RIBBED LEATHERY BAT-WINGS ---
  const buildDragonWing = (side: number): THREE.Group => {
    const wing = new THREE.Group();
    wing.position.set(side * 10.2, 29.5, -1.5);

    // Thick wing-arm spar
    const sparCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, 0, 0),
      new THREE.Vector3(side * 11, 8.5, 2.5),
      new THREE.Vector3(side * 23, 12.2, 3.8),
    ]);
    const spar = new THREE.Mesh(new THREE.TubeGeometry(sparCurve, 14, 1.35, 8, false), scaleMat);
    spar.castShadow = true;
    wing.add(spar);

    // Wing thumb claw at apex
    const claw = new THREE.Mesh(new THREE.ConeGeometry(0.95, 3.8, 6), boneMat);
    claw.position.set(side * 11.2, 10.4, 3.2);
    wing.add(claw);

    // 4 splayed bone wing-fingers + stretched leathery membrane panels
    const fingerTips: [number, number, number][] = [
      [side * 26.5, 5.5, 2.5],
      [side * 23.0, -4.5, 1.8],
      [side * 16.5, -11.5, 1.2],
      [side * 8.5, -14.5, 0.6],
    ];
    for (let i = 0; i < fingerTips.length; i++) {
      const [fx, fy, fz] = fingerTips[i];
      const fCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(side * (11 + i * 2.5), 8.2 + (i === 0 ? 3.5 : 0), 2.5),
        new THREE.Vector3(fx, fy, fz),
      ]);
      wing.add(new THREE.Mesh(new THREE.TubeGeometry(fCurve, 8, 0.55, 6, false), boneMat));

      // Glowing magma vein & membrane triangle
      const memShape = new THREE.Shape();
      memShape.moveTo(0, 0);
      memShape.lineTo(side * 11, 8.5);
      memShape.lineTo(fx, fy);
      memShape.closePath();
      const mem = new THREE.Mesh(new THREE.ShapeGeometry(memShape), wingMembraneMat);
      mem.position.z = 1.2;
      wing.add(mem);
    }
    return wing;
  };

  const leftWing = buildDragonWing(-1);
  const rightWing = buildDragonWing(1);
  bossRoot.add(leftWing, rightWing);
  parts.leftWingOrArm = leftWing;
  parts.rightWingOrArm = rightWing;
}

// ============================================================================
// BOSS 5: KRAKEN-SKEPPET (Haunted Multi-Deck Galleon + 8-Tentacle Abyssal Kraken)
// ============================================================================

export function buildKrakenArena(
  envGroup: THREE.Group,
  parts: BossAnimParts,
  distanceM: number,
): void {
  const rockTex = getWeatheredStoneTextures("#182433", 2, 2);
  const rockMat = new THREE.MeshStandardMaterial({
    map: rockTex?.map,
    bumpMap: rockTex?.bumpMap,
    bumpScale: 0.4,
    color: 0x1e2c3d,
    roughness: 0.9,
  });
  const foamMat = new THREE.MeshBasicMaterial({ color: 0x99f6e4, transparent: true, opacity: 0.32 });

  // Swirling white/teal sea-foam rings around the Kraken's emergence
  for (const r of [24, 34, 46]) {
    const ring = new THREE.Mesh(new THREE.RingGeometry(r - 1.2, r + 1.2, 42), foamMat);
    ring.rotation.x = -Math.PI / 2;
    ring.position.set(0, 0.08, -distanceM + 2);
    envGroup.add(ring);
  }

  // Jagged stormy sea cliffs on the horizon
  for (let i = -4; i <= 4; i++) {
    const h = 36 + (Math.abs(i * 11) % 3) * 14;
    const cliff = new THREE.Mesh(new THREE.ConeGeometry(28, h, 6), rockMat);
    cliff.position.set(i * 38, h * 0.44, -distanceM - 78);
    envGroup.add(cliff);
  }

  addEmberCloud(envGroup, parts, distanceM, 0x2dd4bf, 160);
}

export function buildKrakenShipModel(bossRoot: THREE.Group, parts: BossAnimParts): void {
  const timberTex = getPirateTimberTextures(3, 2);
  const krakenTex = getKrakenSkinTextures();

  const oakMat = new THREE.MeshStandardMaterial({
    map: timberTex?.map,
    bumpMap: timberTex?.bumpMap,
    bumpScale: 0.45,
    color: timberTex ? 0xffffff : 0x452715,
    roughness: 0.78,
  });
  const oakTrimMat = new THREE.MeshStandardMaterial({ color: 0x7c4a26, roughness: 0.65 });
  const goldMat = new THREE.MeshStandardMaterial({ color: 0xeab308, roughness: 0.32, metalness: 0.85 });
  const ironMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.45, metalness: 0.85 });
  const sailMat = new THREE.MeshStandardMaterial({
    color: 0xd6d3d1,
    roughness: 0.92,
    side: THREE.DoubleSide,
    transparent: true,
    opacity: 0.92,
  });
  const krakenMat = new THREE.MeshStandardMaterial({
    map: krakenTex?.map,
    bumpMap: krakenTex?.bumpMap,
    bumpScale: 0.5,
    color: krakenTex ? 0xffffff : 0x581c87,
    roughness: 0.38,
    metalness: 0.2,
  });
  const suckerMat = new THREE.MeshStandardMaterial({ color: 0xd8b4fe, roughness: 0.55 });
  const glowGoldMat = new THREE.MeshStandardMaterial({
    color: 0xfef08a,
    emissive: 0xf59e0b,
    emissiveIntensity: 3.2,
  });
  const glowTealMat = new THREE.MeshStandardMaterial({
    color: 0x99f6e4,
    emissive: 0x14b8a6,
    emissiveIntensity: 3.0,
  });
  parts.emissiveMats?.push(glowGoldMat, glowTealMat);

  const hullGroup = new THREE.Group();

  // --- MULTI-DECK WEATHERED TIMBER PIRATE GALLEON HULL ---
  const lowerHull = new THREE.Mesh(new THREE.BoxGeometry(28, 11.5, 18), oakMat);
  lowerHull.position.set(0, 6.2, 0);
  lowerHull.castShadow = true;
  hullGroup.add(lowerHull);

  // Tapered angled galleon bow prow
  const prow = new THREE.Mesh(new THREE.ConeGeometry(11.5, 14, 4), oakMat);
  prow.rotation.x = Math.PI / 2;
  prow.rotation.y = Math.PI / 4;
  prow.scale.set(1.2, 1.0, 0.78);
  prow.position.set(0, 9.2, 11.2);
  hullGroup.add(prow);

  // Tapered prow & raised stern forecastle
  const upperDeck = new THREE.Mesh(new THREE.BoxGeometry(32, 4.6, 20), oakMat);
  upperDeck.position.set(0, 14.0, 0);
  upperDeck.castShadow = true;
  hullGroup.add(upperDeck);

  // Gold gunwale trim rails
  const rail = new THREE.Mesh(new THREE.BoxGeometry(33, 1.1, 20.8), goldMat);
  rail.position.set(0, 16.5, 0);
  hullGroup.add(rail);

  // Raised stern castle & glowing captain's lanterns
  const stern = new THREE.Mesh(new THREE.BoxGeometry(22, 7.2, 8), oakMat);
  stern.position.set(0, 19.2, -6.5);
  hullGroup.add(stern);

  for (const side of [-1, 1]) {
    const lantern = new THREE.Mesh(new THREE.OctahedronGeometry(1.6, 0), glowGoldMat);
    lantern.position.set(side * 10.5, 22.8, -4.5);
    hullGroup.add(lantern);

    // Protruding iron cannons along broadside
    for (let c = -2; c <= 2; c++) {
      const cannon = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.72, 3.2, 8), ironMat);
      cannon.rotation.x = Math.PI / 2;
      cannon.position.set(c * 5.2, 11.2, 9.8);
      hullGroup.add(cannon);
    }
  }

  // Sculpted glowing cursed skull figurehead & Abyssal Kraken eye core at the bow!
  const bowsprit = new THREE.Mesh(new THREE.CylinderGeometry(0.65, 1.25, 14, 8), oakTrimMat);
  bowsprit.rotation.x = Math.PI * 0.36;
  bowsprit.position.set(0, 16.8, 14.2);
  hullGroup.add(bowsprit);

  const skullCore = new THREE.Mesh(new THREE.SphereGeometry(4.4, 16, 14), glowGoldMat);
  skullCore.position.set(0, 15.6, 10.8);
  hullGroup.add(skullCore);
  parts.coreMesh = skullCore;

  // Giant Abyssal Kraken Eye peering beneath the ship bow
  const eyeSocket = new THREE.Mesh(new THREE.SphereGeometry(4.8, 16, 14), krakenMat);
  eyeSocket.position.set(0, 7.6, 9.6);
  hullGroup.add(eyeSocket);
  const krakenEye = new THREE.Mesh(new THREE.SphereGeometry(3.1, 14, 12), glowTealMat);
  krakenEye.position.set(0, 7.6, 11.6);
  hullGroup.add(krakenEye);
  const slit = new THREE.Mesh(new THREE.BoxGeometry(0.7, 4.4, 0.8), ironMat);
  slit.position.set(0, 7.6, 14.4);
  hullGroup.add(slit);

  // --- 3 TALL MASTS, BILLOWING TATTERED SAILS & FLAMING CROW'S NEST BEACON ---
  const addMast = (mx: number, mz: number, h: number, sailW: number, hasBeacon: boolean) => {
    const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.85, 1.35, h, 10), oakTrimMat);
    mast.position.set(mx, 14 + h * 0.5, mz);
    mast.castShadow = true;
    hullGroup.add(mast);

    const yard1 = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.55, sailW + 3, 8), oakTrimMat);
    yard1.rotation.z = Math.PI / 2;
    yard1.position.set(mx, 14 + h * 0.56, mz + 1.2);
    hullGroup.add(yard1);

    // Billowing curved sail
    const sailGeo = new THREE.PlaneGeometry(sailW, h * 0.42, 8, 6);
    const pos = sailGeo.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const yNorm = pos.getY(i) / (h * 0.21);
      pos.setZ(i, Math.cos(yNorm * Math.PI * 0.45) * 2.6);
    }
    sailGeo.computeVertexNormals();
    const sail = new THREE.Mesh(sailGeo, sailMat);
    sail.position.set(mx, 14 + h * 0.38, mz + 1.4);
    hullGroup.add(sail);

    if (hasBeacon) {
      const nest = new THREE.Mesh(new THREE.CylinderGeometry(4.2, 3.2, 4.2, 12), oakMat);
      nest.position.set(mx, 14 + h - 2.8, mz);
      hullGroup.add(nest);

      const beaconGroup = new THREE.Group();
      beaconGroup.position.set(mx, 14 + h + 0.8, mz);
      beaconGroup.add(new THREE.Mesh(new THREE.OctahedronGeometry(2.8, 0), glowGoldMat));
      const halo = new THREE.Mesh(new THREE.TorusGeometry(4.0, 0.35, 8, 18), glowTealMat);
      halo.rotation.x = Math.PI / 2;
      beaconGroup.add(halo);
      hullGroup.add(beaconGroup);
      parts.crownSpinner = beaconGroup;
    }
  };

  addMast(0, 0, 32, 22, true);
  addMast(-11.5, -2.5, 22, 13, false);
  addMast(11.5, -2.5, 22, 13, false);

  bossRoot.add(hullGroup);
  parts.hullGroup = hullGroup;

  // --- 8 COLOSSAL WRITHING SUCKERED KRAKEN TENTACLES ---
  const tentacles: THREE.Object3D[] = [];
  const tentConfigs: [number, number, number, number][] = [
    [-21.5, 5.5, 34, 1.0],
    [21.5, 5.5, 34, -1.0],
    [-27.5, -1.0, 29, 0.85],
    [27.5, -1.0, 29, -0.85],
    [-16.0, 10.5, 25, 0.6],
    [16.0, 10.5, 25, -0.6],
    [-24.0, -8.5, 26, 0.7],
    [24.0, -8.5, 26, -0.7],
  ];

  tentConfigs.forEach(([tx, tz, height, curl], idx) => {
    const tGroup = new THREE.Group();
    tGroup.position.set(tx, 0, tz);
    const side = tx < 0 ? -1 : 1;

    const pts: THREE.Vector3[] = [];
    for (let s = 0; s <= 7; s++) {
      const f = s / 7;
      pts.push(
        new THREE.Vector3(
          side * Math.sin(f * Math.PI * 1.15) * 5.2 * curl,
          f * height,
          Math.cos(f * Math.PI * 0.9) * 3.4,
        ),
      );
    }
    const curve = new THREE.CatmullRomCurve3(pts);

    // Tapered overlapping tentacle segments + pale suction cups
    for (let s = 0; s < 7; s++) {
      const f0 = s / 7;
      const f1 = (s + 1) / 7;
      const p0 = curve.getPoint(f0);
      const p1 = curve.getPoint(f1);
      const mid = p0.clone().lerp(p1, 0.5);
      const len = p0.distanceTo(p1) * 1.15;
      const rBot = 3.2 * (1 - f0 * 0.72);
      const rTop = 3.2 * (1 - f1 * 0.72);

      const seg = new THREE.Mesh(new THREE.CylinderGeometry(rTop, rBot, len, 10), krakenMat);
      seg.position.copy(mid);
      seg.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), p1.clone().sub(p0).normalize());
      seg.castShadow = true;
      tGroup.add(seg);

      // Pair of pale suction cups on the inner face
      const cup = new THREE.Mesh(new THREE.SphereGeometry(rBot * 0.42, 8, 6), suckerMat);
      cup.position.set(mid.x - side * rBot * 0.65, mid.y, mid.z + rBot * 0.55);
      tGroup.add(cup);

      if (s === 4 && idx < 2) {
        const orb = new THREE.Mesh(new THREE.SphereGeometry(2.1, 12, 10), glowTealMat);
        orb.position.set(mid.x, mid.y, mid.z + 2.2);
        tGroup.add(orb);
      }
    }

    bossRoot.add(tGroup);
    tentacles.push(tGroup);
  });

  parts.tentacles = tentacles;
}
