import * as THREE from "three";
import {
  getCrimsonFabricTextures,
  getDragonBellyScuteTextures,
  getDragonHornTextures,
  getDragonScaleTextures,
  getDragonWingMembraneTextures,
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
  molePilot?: THREE.Object3D;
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
// BOSS 2: PROFESSOR MOLE'S SCRAP ROBOT
// ============================================================================

export function buildScrapRobotArena(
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
  const moleFur = new THREE.MeshStandardMaterial({ color: 0x6a5262, roughness: 0.9 });
  const moleNose = new THREE.MeshStandardMaterial({ color: 0xf09aa8, roughness: 0.6 });
  const hatMat = new THREE.MeshStandardMaterial({ color: 0xffb020, roughness: 0.4 });
  const coatMat = new THREE.MeshStandardMaterial({ color: 0x6a4a34, roughness: 0.98 });
  parts.emissiveMats?.push(mutagenMat);

  // Full moon over the moonlit yard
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

  // Moles that hop and cheer on the flanks
  const minions: THREE.Object3D[] = [];
  for (let i = 0; i < 6; i++) {
    const mole = new THREE.Group();
    const side = i < 3 ? -1 : 1;
    const idx = i % 3;
    mole.position.set(side * (23 + idx * 5.2), 0, -distanceM + 22 + idx * 9);
    // a mole in a hard hat, up out of its heap
    const part = (geo: THREE.BufferGeometry, mat: THREE.Material, x: number, y: number, z: number, sx = 1, sy = 1, sz = 1): void => {
      const m = new THREE.Mesh(geo, mat);
      m.position.set(x, y, z);
      m.scale.set(sx, sy, sz);
      mole.add(m);
    };
    const ball = new THREE.SphereGeometry(1, 18, 14);
    part(ball, moleFur, 0, 2.2, 0, 1.6, 2.4, 1.4);
    part(ball, moleNose, 0, 3.0, 1.55, 0.42, 0.36, 0.42);
    part(ball, moleFur, 0, 2.95, 1.0, 0.8, 0.65, 0.75);
    for (const s of [-1, 1]) {
      part(ball, darkMetal, s * 0.55, 3.75, 1.15, 0.16, 0.16, 0.12);
      part(ball, moleNose, s * 1.6, 2.6, 0.8, 0.6, 0.42, 0.42);
    }
    part(new THREE.SphereGeometry(1, 18, 10, 0, Math.PI * 2, 0, Math.PI / 2), hatMat, 0, 4.0, 0, 1.45, 1.1, 1.4);
    part(new THREE.CylinderGeometry(1, 1, 0.16, 20), hatMat, 0, 4.02, 0.2, 1.65, 1, 1.65);
    part(ball, mutagenMat, 0, 4.55, 1.2, 0.3, 0.3, 0.2);
    part(ball, coatMat, 0, 0, 0, 2.6, 0.8, 2.3);
    envGroup.add(mole);
    minions.push(mole);
  }
  parts.minions = minions;

  addEmberCloud(envGroup, parts, distanceM, 0xa3e635, 130);
}

export function buildScrapRobotModel(bossRoot: THREE.Group, parts: BossAnimParts): void {
  const oliveTex = getRivetedArmorTextures("#3f7f86", "#17383c", "#e2e8f0", 2, 2);
  const crimsonTex = getRivetedArmorTextures("#c0702c", "#5a2e0c", "#f1f5f9", 2, 1);
  const slateTex = getRivetedArmorTextures("#3b4b5e", "#17202b", "#cbd5e1", 2, 2);
  const bootTex = getRivetedArmorTextures("#594230", "#291c13", "#cbd5e1", 2, 1);

  const oliveMat = new THREE.MeshStandardMaterial({
    map: oliveTex?.map,
    bumpMap: oliveTex?.bumpMap,
    bumpScale: 0.42,
    color: oliveTex ? 0xffffff : 0x3f7f86,
    roughness: 0.46,
    metalness: 0.62,
  });
  const oliveDarkMat = new THREE.MeshStandardMaterial({
    map: oliveTex?.map,
    bumpMap: oliveTex?.bumpMap,
    bumpScale: 0.35,
    color: 0x3a6a70,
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
  const buildScrapRobotArm = (side: number): THREE.Group => {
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

  const leftArm = buildScrapRobotArm(-1);
  const rightArm = buildScrapRobotArm(1);
  bossRoot.add(leftArm, rightArm);
  parts.leftWingOrArm = leftArm;
  parts.rightWingOrArm = rightArm;

  // --- CHUNKY SQUARE ROBOTIC HEAD + JAGGED METAL TEETH + OPEN CAB ---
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

  // --- OPEN CAB, WITH THE PROFESSOR AT THE CONTROLS ---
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

  // Professor Mole at the levers: a round mole in a yellow raincoat, with a miner's lamp and thick glasses
  const pilot = new THREE.Group();
  pilot.position.set(0, 4.2, 0.6);
  pilot.scale.setScalar(1.22);
  const furMat = new THREE.MeshStandardMaterial({ color: 0x4a3f52, roughness: 0.95 });
  const rainMat = new THREE.MeshStandardMaterial({ color: 0xffc928, roughness: 0.4 });
  const pinkMat = new THREE.MeshStandardMaterial({ color: 0xff9fb0, roughness: 0.6 });
  const glassMat = new THREE.MeshPhysicalMaterial({ color: 0xcff4ff, roughness: 0.05, transparent: true, opacity: 0.55, clearcoat: 1 });
  const lampMat = new THREE.MeshStandardMaterial({ color: 0xfff3b0, emissive: 0xffe27a, emissiveIntensity: 2.4 });
  const put = (geo: THREE.BufferGeometry, mat: THREE.Material, x: number, y: number, z: number, sx = 1, sy = 1, sz = 1): THREE.Mesh => {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z);
    m.scale.set(sx, sy, sz);
    pilot.add(m);
    return m;
  };
  put(new THREE.CylinderGeometry(2.0, 3.0, 4.0, 16), rainMat, 0, 1.4, 0);
  put(new THREE.TorusGeometry(2.0, 0.45, 8, 20), rainMat, 0, 3.3, 0).rotation.x = Math.PI / 2;
  put(new THREE.SphereGeometry(2.7, 18, 14), furMat, 0, 5.4, 0, 1, 0.95, 1);
  // the long snout with its pink nose, and two big front teeth
  put(new THREE.ConeGeometry(1.35, 2.8, 16), furMat, 0, 4.9, 3.0).rotation.x = Math.PI / 2;
  put(new THREE.SphereGeometry(0.6, 12, 10), pinkMat, 0, 4.9, 4.4);
  for (const side of [-1, 1]) {
    put(new THREE.BoxGeometry(0.5, 0.75, 0.25), labCoatMat, side * 0.28, 3.95, 3.3);
    put(new THREE.SphereGeometry(0.3, 8, 8), darkJointMat, side * 1.05, 5.9, 2.35);
    put(new THREE.SphereGeometry(0.95, 14, 12), glassMat, side * 1.05, 5.9, 2.15, 1, 1, 0.5);
    put(new THREE.TorusGeometry(0.95, 0.16, 8, 18), silverMat, side * 1.05, 5.9, 2.4);
    const arm = put(new THREE.CylinderGeometry(0.62, 0.56, 3.4, 10), rainMat, side * 2.1, 2.0, 1.6);
    arm.rotation.x = Math.PI * 0.42;
    arm.rotation.z = side * -0.15;
    put(new THREE.SphereGeometry(0.85, 10, 8), pinkMat, side * 2.35, 2.5, 3.1, 1.2, 0.6, 1.2);
  }
  // the helmet and its lamp
  put(new THREE.SphereGeometry(2.6, 18, 10, 0, Math.PI * 2, 0, Math.PI / 2), crimsonMat, 0, 6.3, -0.1, 1.05, 0.85, 1.05);
  put(new THREE.CylinderGeometry(3.1, 3.1, 0.25, 22), crimsonMat, 0, 6.35, 0.2);
  put(new THREE.CylinderGeometry(0.75, 0.6, 0.6, 14), lampMat, 0, 7.4, 2.4).rotation.x = Math.PI / 2;

  headGroup.add(pilot);
  parts.molePilot = pilot;

  bossRoot.add(headGroup);
  parts.headOrDome = headGroup;
}

// ============================================================================
// BOSS 3: MEGA-ROBOTEN MK-IX (Colossal Industrial fortress robot)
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

  // --- SPLAYED HYDRAULIC LEGS & STABILIZER FEET ---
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

  // --- SHOULDER-MOUNTED 6-TUBE MISSILE PODS & CANNON ARMS ---
  const buildCannonArm = (side: number): THREE.Group => {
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

  const leftArm = buildCannonArm(-1);
  const rightArm = buildCannonArm(1);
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
// BOSS 4: ELDDRAKEN IGNIS (Colossal Epic Hovering Fantasy Dragon)
// ============================================================================

/**
 * Builds a smooth watertight tapered elliptical tube along a 3D CatmullRomCurve3.
 * Used for organic dragon torso, neck, tail, wing bones, limbs, talons & ribbed horns.
 */
function makeTaperedTube(
  curve: THREE.CatmullRomCurve3,
  tubularSegs: number,
  radialSegs: number,
  radiusXFn: (t: number) => number,
  radiusYFn?: (t: number) => number,
  ribAmp = 0,
  ribFreq = 0,
): THREE.BufferGeometry {
  const frames = curve.computeFrenetFrames(tubularSegs, false);
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  for (let i = 0; i <= tubularSegs; i++) {
    const t = i / tubularSegs;
    const p = curve.getPointAt(t);
    const N = frames.normals[i];
    const B = frames.binormals[i];
    const rib = ribAmp > 0 ? 1 + Math.sin(t * Math.PI * 2 * ribFreq) * ribAmp : 1;
    const rx = Math.max(0.02, radiusXFn(t) * rib);
    const ry = Math.max(0.02, (radiusYFn ? radiusYFn(t) : radiusXFn(t)) * rib);

    for (let j = 0; j <= radialSegs; j++) {
      const v = (j / radialSegs) * Math.PI * 2;
      const cos = Math.cos(v);
      const sin = Math.sin(v);
      const vx = p.x + rx * cos * N.x + ry * sin * B.x;
      const vy = p.y + rx * cos * N.y + ry * sin * B.y;
      const vz = p.z + rx * cos * N.z + ry * sin * B.z;
      positions.push(vx, vy, vz);
      uvs.push(j / radialSegs, t);
    }
  }

  const stride = radialSegs + 1;
  for (let i = 0; i < tubularSegs; i++) {
    for (let j = 0; j < radialSegs; j++) {
      const a = i * stride + j;
      const b = (i + 1) * stride + j;
      const c = (i + 1) * stride + (j + 1);
      const d = i * stride + (j + 1);
      indices.push(a, b, d, b, c, d);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Builds a curved, scalloped, subtly battle-torn organic bat-wing membrane panel
 * stretched smoothly between two curved wing-finger bones (curveA & curveB).
 */
function makeWingMembranePanel(
  curveA: THREE.CatmullRomCurve3,
  curveB: THREE.CatmullRomCurve3,
  segsU: number,
  segsV: number,
  scallopDepth: number,
  billowZ: number,
  raggedSeed: number,
): THREE.BufferGeometry {
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  const pA = new THREE.Vector3();
  const pB = new THREE.Vector3();
  const pt = new THREE.Vector3();

  for (let iu = 0; iu <= segsU; iu++) {
    const u = iu / segsU;
    for (let iv = 0; iv <= segsV; iv++) {
      const v = iv / segsV;
      const arch = Math.sin(v * Math.PI);
      const notch =
        Math.sin(v * Math.PI * 5 + raggedSeed) * 0.025 +
        Math.max(0, Math.sin(v * Math.PI * 9 + raggedSeed * 2.3) - 0.65) * 0.065;
      const uEff = Math.min(1, Math.max(0, u * (1 - arch * scallopDepth - arch * notch)));

      curveA.getPointAt(uEff, pA);
      curveB.getPointAt(uEff, pB);
      pt.lerpVectors(pA, pB, v);

      const billow = Math.sin(u * Math.PI) * arch;
      pt.z += billow * billowZ;
      pt.y += billow * Math.abs(billowZ) * 0.25;

      positions.push(pt.x, pt.y, pt.z);
      uvs.push(v, u);
    }
  }

  const stride = segsV + 1;
  for (let iu = 0; iu < segsU; iu++) {
    for (let iv = 0; iv < segsV; iv++) {
      const a = iu * stride + iv;
      const b = (iu + 1) * stride + iv;
      const c = (iu + 1) * stride + (iv + 1);
      const d = iu * stride + (iv + 1);
      indices.push(a, b, d, b, c, d);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

export function buildDragonArena(
  envGroup: THREE.Group,
  parts: BossAnimParts,
  distanceM: number,
): void {
  // 1. Dramatic Stormy Overcast Sky & Warm Sunlit Horizon Mist behind the Dragon
  const hazeCanvas = typeof document !== "undefined" ? document.createElement("canvas") : null;
  if (hazeCanvas) {
    hazeCanvas.width = 512;
    hazeCanvas.height = 256;
    const ctx = hazeCanvas.getContext("2d");
    if (ctx) {
      const g = ctx.createRadialGradient(256, 190, 25, 256, 175, 270);
      g.addColorStop(0, "rgba(214, 218, 206, 0.78)");
      g.addColorStop(0.42, "rgba(148, 160, 166, 0.45)");
      g.addColorStop(0.75, "rgba(52, 62, 74, 0.18)");
      g.addColorStop(1, "rgba(20, 26, 34, 0)");
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, 512, 256);
    }
    const hazeTex = new THREE.CanvasTexture(hazeCanvas);
    hazeTex.colorSpace = THREE.SRGBColorSpace;
    const hazePlane = new THREE.Mesh(
      new THREE.PlaneGeometry(420, 135),
      new THREE.MeshBasicMaterial({
        map: hazeTex,
        transparent: true,
        depthWrite: false,
        fog: false,
      }),
    );
    hazePlane.position.set(0, 32, -distanceM - 165);
    envGroup.add(hazePlane);
  }

  // Dark moody storm cloud banks overhead
  const stormCloudMat = new THREE.MeshBasicMaterial({
    color: 0x161b23,
    transparent: true,
    opacity: 0.52,
    depthWrite: false,
    fog: false,
  });
  for (let i = 0; i < 14; i++) {
    const cloud = new THREE.Mesh(new THREE.SphereGeometry(32 + (i % 4) * 14, 12, 8), stormCloudMat);
    cloud.scale.set(2.6, 0.34, 1.0);
    cloud.position.set(-180 + i * 28, 78 + (i % 3) * 12, -distanceM - 115 - (i % 4) * 18);
    envGroup.add(cloud);
  }

  // 2. Procedural Rocky-Earth & Moss Texture for Mountain Ridges (eliminates smooth plastic look!)
  let terrainMap: THREE.CanvasTexture | undefined;
  let terrainBump: THREE.CanvasTexture | undefined;
  if (typeof document !== "undefined") {
    const tc = document.createElement("canvas");
    tc.width = 512;
    tc.height = 512;
    const tctx = tc.getContext("2d");
    const bc = document.createElement("canvas");
    bc.width = 512;
    bc.height = 512;
    const bctx = bc.getContext("2d");
    if (tctx && bctx) {
      let s = 7123;
      const r = () => {
        s = (s * 1664525 + 1013904223) | 0;
        return ((s >>> 0) % 10000) / 10000;
      };
      tctx.fillStyle = "#c8c2b4";
      tctx.fillRect(0, 0, 512, 512);
      bctx.fillStyle = "#808080";
      bctx.fillRect(0, 0, 512, 512);
      for (let i = 0; i < 4200; i++) {
        const x = r() * 512;
        const y = r() * 512;
        const w = 3 + r() * 18;
        const h = 2 + r() * 12;
        tctx.fillStyle = r() > 0.5 ? "rgba(255,244,218,0.12)" : "rgba(38,34,24,0.18)";
        tctx.fillRect(x, y, w, h);
        bctx.fillStyle = r() > 0.5 ? "rgba(225,225,225,0.22)" : "rgba(35,35,35,0.22)";
        bctx.fillRect(x, y, w, h);
      }
      terrainMap = new THREE.CanvasTexture(tc);
      terrainMap.wrapS = THREE.RepeatWrapping;
      terrainMap.wrapT = THREE.RepeatWrapping;
      terrainMap.repeat.set(14, 10);
      terrainMap.colorSpace = THREE.SRGBColorSpace;
      terrainBump = new THREE.CanvasTexture(bc);
      terrainBump.wrapS = THREE.RepeatWrapping;
      terrainBump.wrapT = THREE.RepeatWrapping;
      terrainBump.repeat.set(14, 10);
    }
  }

  // 3. Sculpted Rolling Sunlit Mountain Ridges & Coastal Hills BEHIND & BELOW the hovering dragon!
  // Positioned at z = -distanceM - 22 .. -distanceM - 230 so ZERO terrain clips in front of the wings!
  const terrainW = 460;
  const terrainD = 215;
  const terrainGeo = new THREE.PlaneGeometry(terrainW, terrainD, 96, 52);
  terrainGeo.rotateX(-Math.PI / 2);
  const posAttr = terrainGeo.attributes.position as THREE.BufferAttribute;
  const colors = new Float32Array(posAttr.count * 3);
  const col = new THREE.Color();

  const terrainCenterZ = -distanceM - 122;
  const ridgeHeight = (wx: number, wz: number): number => {
    // Only rises behind z = -distanceM - 18 so wings at z = -distanceM stay 100% unobstructed!
    const behindDragon = Math.max(0, -(wz + distanceM + 16));
    const backFade = Math.min(1, behindDragon / 42);

    // Sunlit warm ochre coastal ridge on left (matching reference image!)
    const leftRidge =
      Math.exp(-Math.pow((wx + 95) / 72, 2)) *
      Math.exp(-Math.pow((wz + distanceM + 75) / 55, 2)) *
      22;
    // Mid-left rolling hill sloping down into sunlit central valley
    const midValley =
      (Math.sin(wx * 0.028 + 0.9) * Math.cos(wz * 0.026) * 0.5 + 0.5) * 11.5 * backFade;
    // Right forested coastal headland overlooking misty blue sea
    const rightHeadland =
      wx > 10
        ? Math.exp(-Math.pow((wx - 82) / 56, 2)) *
          Math.exp(-Math.pow((wz + distanceM + 58) / 40, 2)) *
          14.5
        : 0;
    // Crisp rocky crag micro-detail
    const crags =
      (Math.sin(wx * 0.13 + wz * 0.11) * 1.1 +
        Math.cos(wx * 0.07 - wz * 0.16) * 1.5 +
        Math.sin(wx * 0.27 - wz * 0.23) * 0.45) *
      backFade;
    // Open coastal sea bay on far right behind the headland
    const seaCut = wx > 28 && wz < -distanceM - 98 ? -9.5 : 0;

    return Math.max(-1.8, (leftRidge + midValley + rightHeadland + crags) * backFade + seaCut);
  };

  for (let i = 0; i < posAttr.count; i++) {
    const lx = posAttr.getX(i);
    const lz = posAttr.getZ(i);
    const wz = lz + terrainCenterZ;
    const h = ridgeHeight(lx, wz);
    posAttr.setY(i, h);

    if (h > 13.5) {
      col.setHex(0x9e713e); // warm sunlit ochre ridge
    } else if (h > 7.5) {
      col.setHex(0x7c5f36); // earthy golden-brown hillside
    } else if (h > 2.5) {
      col.setHex(0x495331); // dark olive-moss slope
    } else {
      col.setHex(0x2c3426); // misty dark valley floor
    }
    const noise = Math.sin(lx * 0.23 + lz * 0.19) * 0.06;
    col.offsetHSL(0, 0, noise);
    colors[i * 3 + 0] = col.r;
    colors[i * 3 + 1] = col.g;
    colors[i * 3 + 2] = col.b;
  }
  terrainGeo.setAttribute("color", new THREE.BufferAttribute(colors, 3));
  terrainGeo.computeVertexNormals();

  const terrainMesh = new THREE.Mesh(
    terrainGeo,
    new THREE.MeshStandardMaterial({
      map: terrainMap,
      bumpMap: terrainBump,
      bumpScale: 0.45,
      vertexColors: true,
      roughness: 0.95,
      metalness: 0.02,
    }),
  );
  terrainMesh.position.set(0, -0.35, terrainCenterZ);
  terrainMesh.receiveShadow = true;
  envGroup.add(terrainMesh);

  // 4. Misty Coastal Ocean Plane on the right horizon
  const seaMesh = new THREE.Mesh(
    new THREE.PlaneGeometry(280, 180),
    new THREE.MeshStandardMaterial({
      color: 0x3e5162,
      roughness: 0.35,
      metalness: 0.38,
    }),
  );
  seaMesh.rotation.x = -Math.PI / 2;
  seaMesh.position.set(95, 0.15, -distanceM - 155);
  envGroup.add(seaMesh);

  // 5. Dense Realistic Distant Woodland / Pine Forest Clusters along the sunlit ridges
  const trunkMat = new THREE.MeshStandardMaterial({ color: 0x2e2319, roughness: 0.95 });
  const pineMats = [
    new THREE.MeshStandardMaterial({ color: 0x25331d, roughness: 0.92 }),
    new THREE.MeshStandardMaterial({ color: 0x314022, roughness: 0.9 }),
    new THREE.MeshStandardMaterial({ color: 0x1e2a18, roughness: 0.94 }),
  ];
  const trunkGeo = new THREE.CylinderGeometry(0.18, 0.32, 2.2, 5);
  const tier1Geo = new THREE.ConeGeometry(1.75, 3.2, 7);
  const tier2Geo = new THREE.ConeGeometry(1.3, 2.8, 7);
  const tier3Geo = new THREE.ConeGeometry(0.85, 2.2, 6);

  let seed = 5531;
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) | 0;
    return ((seed >>> 0) % 10000) / 10000;
  };

  for (let t = 0; t < 185; t++) {
    const tx = (rand() - 0.5) * 320;
    const tz = -distanceM - 24 - rand() * 145;
    const ty = ridgeHeight(tx, tz) - 0.35;
    if (ty < 0.8) continue;

    const scale = 0.55 + rand() * 0.75;
    const tree = new THREE.Group();
    tree.position.set(tx, ty, tz);

    const trunk = new THREE.Mesh(trunkGeo, trunkMat);
    trunk.position.y = 1.0 * scale;
    trunk.scale.setScalar(scale);
    tree.add(trunk);

    const mat = pineMats[t % pineMats.length];
    const b1 = new THREE.Mesh(tier1Geo, mat);
    b1.position.y = 2.6 * scale;
    b1.scale.setScalar(scale);
    tree.add(b1);

    const b2 = new THREE.Mesh(tier2Geo, mat);
    b2.position.y = 4.2 * scale;
    b2.scale.setScalar(scale);
    tree.add(b2);

    const b3 = new THREE.Mesh(tier3Geo, mat);
    b3.position.y = 5.6 * scale;
    b3.scale.setScalar(scale);
    tree.add(b3);

    envGroup.add(tree);
  }

  // 6. Cinematic Lighting: Warm golden sunset sun + dramatic fiery wing backlight + cool storm top fill
  const warmSun = new THREE.DirectionalLight(0xffcb88, 2.0);
  warmSun.position.set(-55, 34, 32);
  envGroup.add(warmSun);

  const wingBacklight = new THREE.DirectionalLight(0xff7728, 2.35);
  wingBacklight.position.set(10, 26, -distanceM - 70);
  envGroup.add(wingBacklight);

  const bellyBounce = new THREE.PointLight(0xffae52, 7.0, 90, 1.45);
  bellyBounce.position.set(0, 19, -distanceM + 22);
  envGroup.add(bellyBounce);

  addEmberCloud(envGroup, parts, distanceM, 0xffa94d, 75);
}

export function buildFireDragonModel(bossRoot: THREE.Group, parts: BossAnimParts): void {
  const scaleTex = getDragonScaleTextures(3, 4);
  const wingScaleTex = getDragonScaleTextures(2, 5);
  const bellyTex = getDragonBellyScuteTextures(1, 2);
  const wingMemTex = getDragonWingMembraneTextures();
  const hornTex = getDragonHornTextures();

  const scaleMat = new THREE.MeshStandardMaterial({
    map: scaleTex?.map,
    bumpMap: scaleTex?.bumpMap,
    bumpScale: 0.42,
    color: scaleTex ? 0xdbe6ff : 0x455a8a,
    roughness: 0.46,
    metalness: 0.24,
  });

  const crimsonScaleMat = new THREE.MeshStandardMaterial({
    map: wingScaleTex?.map,
    bumpMap: wingScaleTex?.bumpMap,
    bumpScale: 0.4,
    color: 0xc97b9c,
    roughness: 0.44,
    metalness: 0.22,
  });

  const bellyMat = new THREE.MeshStandardMaterial({
    map: bellyTex?.map,
    bumpMap: bellyTex?.bumpMap,
    bumpScale: 0.38,
    color: 0xd9cd82,
    roughness: 0.62,
    metalness: 0.14,
  });

  const wingMembraneMat = new THREE.MeshStandardMaterial({
    map: wingMemTex?.map,
    bumpMap: wingMemTex?.bumpMap,
    bumpScale: 0.32,
    emissive: 0xe8590c,
    emissiveMap: wingMemTex?.emissiveMap,
    emissiveIntensity: 0.34,
    roughness: 0.64,
    metalness: 0.06,
    side: THREE.DoubleSide,
  });

  const hornMat = new THREE.MeshStandardMaterial({
    map: hornTex?.map,
    bumpMap: hornTex?.bumpMap,
    bumpScale: 0.48,
    color: 0xdccbb4,
    roughness: 0.58,
    metalness: 0.12,
  });

  const talonMat = new THREE.MeshStandardMaterial({
    color: 0x261f24,
    roughness: 0.32,
    metalness: 0.38,
  });

  const fangMat = new THREE.MeshStandardMaterial({
    color: 0xf5f0e6,
    roughness: 0.3,
    metalness: 0.08,
  });

  const eyeMat = new THREE.MeshStandardMaterial({
    color: 0xfff3b0,
    emissive: 0xff8c00,
    emissiveIntensity: 4.2,
    roughness: 0.15,
  });
  const throatGlowMat = new THREE.MeshStandardMaterial({
    color: 0xd9480f,
    emissive: 0xe8590c,
    emissiveIntensity: 1.05,
    roughness: 0.3,
  });
  parts.emissiveMats?.push(eyeMat, throatGlowMat);

  // 1. HOVERING MUSCULAR VERTICAL-S TORSO & NECK (ZERO EGG SPHERES!)
  const torsoCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 15.8, -1.5),
    new THREE.Vector3(0, 21.8, -0.3),
    new THREE.Vector3(0, 29.5, 2.0),
    new THREE.Vector3(0, 34.8, 2.6),
    new THREE.Vector3(0, 38.6, 4.8),
  ]);
  const torsoGeo = makeTaperedTube(
    torsoCurve,
    28,
    18,
    (t) => {
      const chestBulge = Math.exp(-Math.pow((t - 0.56) / 0.22, 2)) * 2.55;
      const pelvisTaper = t < 0.25 ? 2.65 + t * 1.4 : 2.85;
      const neckTaper = t > 0.72 ? (t - 0.72) * 2.6 : 0;
      return Math.max(2.1, pelvisTaper + chestBulge - neckTaper);
    },
    (t) => {
      const chestDepth = Math.exp(-Math.pow((t - 0.56) / 0.24, 2)) * 1.95;
      return Math.max(2.0, 2.45 + chestDepth - (t > 0.75 ? (t - 0.75) * 1.8 : 0));
    },
  );
  const torsoMesh = new THREE.Mesh(torsoGeo, scaleMat);
  torsoMesh.castShadow = true;
  bossRoot.add(torsoMesh);

  for (const side of [-1, 1]) {
    const shoulderCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(side * 1.8, 30.8, 2.2),
      new THREE.Vector3(side * 4.4, 31.6, 1.8),
      new THREE.Vector3(side * 6.0, 30.4, 1.4),
    ]);
    const shoulderPack = new THREE.Mesh(
      makeTaperedTube(shoulderCurve, 10, 12, (t) => 2.55 - t * 0.45, (t) => 2.35 - t * 0.35),
      crimsonScaleMat,
    );
    bossRoot.add(shoulderPack);
  }

  // 16 Overlapping Golden-Olive Armored Belly Scutes
  for (let i = 0; i < 16; i++) {
    const t = 0.05 + (i / 15) * 0.84;
    const pt = torsoCurve.getPointAt(t);
    const tangent = torsoCurve.getTangentAt(t);
    const chestFactor = Math.exp(-Math.pow((t - 0.56) / 0.25, 2));
    const plateWidth = 2.6 + chestFactor * 2.5 - (t > 0.75 ? (t - 0.75) * 2.4 : 0);
    const plateDepth = 2.15 + chestFactor * 1.75;

    const scuteGeo = new THREE.CylinderGeometry(
      plateWidth * 0.94,
      plateWidth * 1.04,
      1.68,
      12,
      1,
      false,
      -Math.PI * 0.36,
      Math.PI * 0.72,
    );
    const scute = new THREE.Mesh(scuteGeo, bellyMat);
    scute.scale.set(1.0, 1.0, plateDepth / plateWidth);
    scute.position.set(pt.x, pt.y, pt.z + 0.58);
    scute.rotation.x = Math.atan2(tangent.z, tangent.y) - 0.14;
    bossRoot.add(scute);
  }

  const chestEmber = new THREE.Mesh(new THREE.OctahedronGeometry(0.85, 1), throatGlowMat);
  chestEmber.scale.set(1.3, 1.8, 0.35);
  chestEmber.position.set(0, 29.0, 4.9);
  bossRoot.add(chestEmber);
  parts.coreMesh = chestEmber;

  for (let i = 0; i < 9; i++) {
    const t = 0.2 + (i / 8) * 0.72;
    const pt = torsoCurve.getPointAt(t);
    const spine = new THREE.Mesh(new THREE.ConeGeometry(0.48, 2.3 + (i % 2) * 0.6, 5), crimsonScaleMat);
    spine.position.set(0, pt.y + 0.3, pt.z - 3.6);
    spine.rotation.x = -Math.PI * 0.42;
    bossRoot.add(spine);
  }

  // 2. LONG SWEEPING ARMORED TAIL
  const tailGroup = new THREE.Group();
  tailGroup.position.set(0, 16.2, -1.5);
  const tailCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0.6, 0),
    new THREE.Vector3(0.35, -4.5, -1.0),
    new THREE.Vector3(-0.35, -10.0, -1.8),
    new THREE.Vector3(0.25, -15.4, -2.2),
  ]);
  const tailMesh = new THREE.Mesh(
    makeTaperedTube(tailCurve, 22, 12, (t) => 2.55 * (1 - t * 0.74)),
    scaleMat,
  );
  tailGroup.add(tailMesh);

  for (let i = 0; i < 6; i++) {
    const t = 0.08 + i * 0.13;
    const pt = tailCurve.getPointAt(t);
    const r = 2.4 * (1 - t * 0.72);
    const tScute = new THREE.Mesh(
      new THREE.CylinderGeometry(r * 0.88, r * 0.96, 1.35, 10, 1, false, -Math.PI * 0.32, Math.PI * 0.64),
      bellyMat,
    );
    tScute.position.set(pt.x, pt.y, pt.z + 0.32);
    tailGroup.add(tScute);
  }
  bossRoot.add(tailGroup);
  parts.tailSegments = [tailGroup];

  // 3. TUCKED MUSCULAR FORELIMBS & HANGING HINDLEGS WITH CURVED TALONS
  const addCurvedTalon = (
    parent: THREE.Object3D,
    origin: THREE.Vector3,
    dir: THREE.Vector3,
    length: number,
    baseRadius: number,
  ) => {
    const mid = origin.clone().addScaledVector(dir, length * 0.55);
    mid.z += length * 0.22;
    const tip = origin.clone().addScaledVector(dir, length);
    tip.z -= length * 0.18;
    const c = new THREE.CatmullRomCurve3([origin, mid, tip]);
    const mesh = new THREE.Mesh(
      makeTaperedTube(c, 8, 7, (t) => baseRadius * Math.pow(1 - t, 0.85)),
      talonMat,
    );
    parent.add(mesh);
  };

  for (const side of [-1, 1]) {
    const foreArmCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(side * 4.8, 30.2, 2.0),
      new THREE.Vector3(side * 7.4, 26.2, 3.0),
      new THREE.Vector3(side * 5.6, 22.8, 5.4),
    ]);
    const foreArm = new THREE.Mesh(
      makeTaperedTube(foreArmCurve, 16, 12, (t) => 1.85 - t * 0.52 + Math.sin(t * Math.PI) * 0.22),
      crimsonScaleMat,
    );
    bossRoot.add(foreArm);

    const wrist = new THREE.Vector3(side * 5.6, 22.8, 5.4);
    const palm = new THREE.Mesh(new THREE.SphereGeometry(1.35, 10, 8), crimsonScaleMat);
    palm.scale.set(1.05, 0.9, 1.15);
    palm.position.copy(wrist);
    bossRoot.add(palm);

    for (let f = 0; f < 4; f++) {
      const spread = (f - 1.5) * 0.34;
      const origin = new THREE.Vector3(
        wrist.x + side * (f - 1.5) * 0.52,
        wrist.y - 0.5,
        wrist.z + 0.55 - Math.abs(f - 1.5) * 0.2,
      );
      const dir = new THREE.Vector3(side * spread * 0.45, -1.0, 0.22).normalize();
      addCurvedTalon(bossRoot, origin, dir, 3.1 + (f === 1 || f === 2 ? 0.45 : 0), 0.38);
    }
    addCurvedTalon(
      bossRoot,
      new THREE.Vector3(wrist.x - side * 0.85, wrist.y - 0.3, wrist.z + 0.45),
      new THREE.Vector3(-side * 0.55, -0.82, 0.25).normalize(),
      2.3,
      0.34,
    );

    const hindLegCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(side * 3.0, 18.8, -0.5),
      new THREE.Vector3(side * 5.3, 15.2, 1.8),
      new THREE.Vector3(side * 4.3, 10.6, 0.9),
    ]);
    const hindLeg = new THREE.Mesh(
      makeTaperedTube(hindLegCurve, 16, 12, (t) => 1.95 - t * 0.72 + Math.sin(t * Math.PI) * 0.25),
      scaleMat,
    );
    bossRoot.add(hindLeg);

    const ankle = new THREE.Vector3(side * 4.3, 10.6, 0.9);
    for (let f = 0; f < 4; f++) {
      const origin = new THREE.Vector3(
        ankle.x + side * (f - 1.5) * 0.46,
        ankle.y - 0.3,
        ankle.z + 0.35,
      );
      const dir = new THREE.Vector3(side * (f - 1.5) * 0.14, -1.0, 0.24).normalize();
      addCurvedTalon(bossRoot, origin, dir, 3.0 + (f === 1 || f === 2 ? 0.4 : 0), 0.35);
    }
  }

  // 4. FIERCE SCULPTED DRAGON HEAD, 4 MASSIVE RIBBED HORNS & CHEEK FRILLS
  const headGroup = new THREE.Group();
  headGroup.position.set(0, 37.8, 6.2);
  headGroup.scale.setScalar(1.38);

  const snoutCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0.9, -1.4),
    new THREE.Vector3(0, 0.55, 1.8),
    new THREE.Vector3(0, -0.25, 4.9),
    new THREE.Vector3(0, -0.65, 7.1),
  ]);
  const snoutMesh = new THREE.Mesh(
    makeTaperedTube(
      snoutCurve,
      16,
      10,
      (t) => 2.55 * (1 - t * 0.58),
      (t) => 2.05 * (1 - t * 0.62),
    ),
    scaleMat,
  );
  headGroup.add(snoutMesh);

  const noseSpike = new THREE.Mesh(new THREE.ConeGeometry(0.42, 1.65, 5), hornMat);
  noseSpike.position.set(0, 0.25, 6.2);
  noseSpike.rotation.x = 0.35;
  headGroup.add(noseSpike);

  for (const side of [-1, 1]) {
    const browCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(side * 0.45, 0.72, 4.1),
      new THREE.Vector3(side * 1.65, 1.45, 2.3),
      new THREE.Vector3(side * 2.45, 1.95, 0.2),
    ]);
    const brow = new THREE.Mesh(
      makeTaperedTube(browCurve, 10, 8, (t) => 0.45 + Math.sin(t * Math.PI) * 0.25),
      crimsonScaleMat,
    );
    headGroup.add(brow);

    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.42, 10, 8), eyeMat);
    eye.scale.set(1.15, 0.68, 0.85);
    eye.position.set(side * 1.52, 0.72, 2.65);
    headGroup.add(eye);

    const pupil = new THREE.Mesh(
      new THREE.BoxGeometry(0.11, 0.52, 0.18),
      new THREE.MeshBasicMaterial({ color: 0x090406 }),
    );
    pupil.position.set(side * 1.64, 0.72, 2.98);
    headGroup.add(pupil);

    for (let sp = 0; sp < 4; sp++) {
      const sy = 0.35 - sp * 0.68;
      const sz = 0.3 + sp * 0.42;
      const frillCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(side * 2.1, sy, sz),
        new THREE.Vector3(side * (3.7 + sp * 0.35), sy - 0.15 + (sp === 0 ? 0.5 : 0), sz - 0.5),
        new THREE.Vector3(side * (5.2 - sp * 0.25), sy - 0.3 + (sp === 0 ? 0.9 : 0), sz - 1.1),
      ]);
      const frill = new THREE.Mesh(
        makeTaperedTube(frillCurve, 8, 6, (t) => (0.48 - sp * 0.05) * (1 - t * 0.88)),
        crimsonScaleMat,
      );
      headGroup.add(frill);
    }

    for (let f = 0; f < 3; f++) {
      const fang = new THREE.Mesh(new THREE.ConeGeometry(0.17, f === 0 ? 0.95 : 0.65, 5), fangMat);
      fang.position.set(side * (1.05 - f * 0.16), -0.95, 5.5 - f * 1.15);
      fang.rotation.x = Math.PI;
      headGroup.add(fang);
    }
  }

  const jawPivot = new THREE.Group();
  jawPivot.position.set(0, -0.85, 0.2);

  const jawCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0, -0.4),
    new THREE.Vector3(0, -0.55, 2.8),
    new THREE.Vector3(0, -0.85, 6.2),
  ]);
  const jawMesh = new THREE.Mesh(
    makeTaperedTube(jawCurve, 12, 8, (t) => 1.85 * (1 - t * 0.56), (t) => 0.88 * (1 - t * 0.45)),
    scaleMat,
  );
  jawPivot.add(jawMesh);

  const mouthFire = new THREE.Mesh(new THREE.SphereGeometry(1.1, 10, 8), throatGlowMat);
  mouthFire.scale.set(1.0, 0.52, 1.9);
  mouthFire.position.set(0, 0.05, 2.6);
  jawPivot.add(mouthFire);

  for (const side of [-1, 1]) {
    for (let f = 0; f < 3; f++) {
      const fang = new THREE.Mesh(new THREE.ConeGeometry(0.15, f === 0 ? 0.82 : 0.56, 5), fangMat);
      fang.position.set(side * (0.95 - f * 0.15), -0.05, 5.2 - f * 1.1);
      jawPivot.add(fang);
    }
  }
  headGroup.add(jawPivot);
  parts.jawPivot = jawPivot;

  // 4 MASSIVE SWEEPING CURVED RIBBED HORNS + TALL CENTRAL CRANIAL CREST
  const crestCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 1.7, -0.8),
    new THREE.Vector3(0, 5.2, -1.5),
    new THREE.Vector3(0, 8.2, -0.9),
  ]);
  headGroup.add(
    new THREE.Mesh(makeTaperedTube(crestCurve, 14, 8, (t) => 0.62 * Math.pow(1 - t, 0.82), undefined, 0.06, 8), hornMat),
  );

  for (const side of [-1, 1]) {
    const upperHornCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(side * 1.15, 1.75, -0.5),
      new THREE.Vector3(side * 4.2, 5.6, -0.3),
      new THREE.Vector3(side * 8.4, 8.4, 0.6),
      new THREE.Vector3(side * 11.4, 7.1, 2.1),
    ]);
    headGroup.add(
      new THREE.Mesh(
        makeTaperedTube(upperHornCurve, 24, 10, (t) => 1.18 * Math.pow(1 - t * 0.9, 0.88), undefined, 0.08, 12),
        hornMat,
      ),
    );

    const lowerHornCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(side * 1.9, 0.85, -1.1),
      new THREE.Vector3(side * 5.8, 2.2, -1.4),
      new THREE.Vector3(side * 10.6, 4.4, -0.5),
    ]);
    headGroup.add(
      new THREE.Mesh(
        makeTaperedTube(lowerHornCurve, 18, 9, (t) => 0.82 * Math.pow(1 - t * 0.9, 0.85), undefined, 0.07, 10),
        hornMat,
      ),
    );
  }

  bossRoot.add(headGroup);
  parts.headOrDome = headGroup;

  // 5. COLOSSAL SWEEPING ORGANIC BAT-WINGS (SPANNING ~150m ACROSS 16:9 VIEWPORT!)
  const buildDragonWing = (side: number): THREE.Group => {
    const wing = new THREE.Group();
    wing.position.set(side * 4.8, 31.6, 1.2);

    const wristPt = new THREE.Vector3(side * 34.0, 16.8, 1.8);
    const armCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, 0, 0),
      new THREE.Vector3(side * 12.5, 1.2, -1.4),
      new THREE.Vector3(side * 22.0, 7.6, -0.4),
      wristPt,
    ]);
    const armMesh = new THREE.Mesh(
      makeTaperedTube(armCurve, 22, 12, (t) => 1.85 - t * 0.45 + Math.sin(t * Math.PI) * 0.18),
      scaleMat,
    );
    armMesh.castShadow = true;
    wing.add(armMesh);

    const thumbCurve = new THREE.CatmullRomCurve3([
      wristPt.clone(),
      new THREE.Vector3(side * 33.0, 19.6, 2.5),
      new THREE.Vector3(side * 30.8, 21.6, 3.2),
    ]);
    wing.add(
      new THREE.Mesh(makeTaperedTube(thumbCurve, 10, 8, (t) => 0.72 * Math.pow(1 - t * 0.88, 0.85)), talonMat),
    );

    const fingerCurves = [
      new THREE.CatmullRomCurve3([
        wristPt.clone(),
        new THREE.Vector3(side * 54.0, 13.8, 0.4),
        new THREE.Vector3(side * 76.5, 6.5, -1.2),
      ]),
      new THREE.CatmullRomCurve3([
        wristPt.clone(),
        new THREE.Vector3(side * 52.5, 4.8, -0.9),
        new THREE.Vector3(side * 70.5, -11.5, -2.4),
      ]),
      new THREE.CatmullRomCurve3([
        wristPt.clone(),
        new THREE.Vector3(side * 44.5, -0.8, -1.4),
        new THREE.Vector3(side * 49.5, -19.2, -2.8),
      ]),
      new THREE.CatmullRomCurve3([
        wristPt.clone(),
        new THREE.Vector3(side * 34.5, -4.2, -1.6),
        new THREE.Vector3(side * 31.0, -20.5, -2.2),
      ]),
      new THREE.CatmullRomCurve3([
        wristPt.clone(),
        new THREE.Vector3(side * 23.5, -4.8, -1.2),
        new THREE.Vector3(side * 14.5, -17.8, -1.4),
      ]),
    ];

    fingerCurves.forEach((fCurve, idx) => {
      const baseR = idx === 0 ? 1.15 : 0.85 - idx * 0.06;
      const fMesh = new THREE.Mesh(
        makeTaperedTube(fCurve, 18, 9, (t) => baseR * (1 - t * 0.78)),
        scaleMat,
      );
      fMesh.castShadow = true;
      wing.add(fMesh);
    });

    const flankCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, 0, 0),
      new THREE.Vector3(side * 0.8, -7.2, -0.8),
      new THREE.Vector3(side * 0.4, -14.8, -1.6),
    ]);

    const propInner = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, 0.5, 0.1),
      new THREE.Vector3(side * 14.0, 5.2, -0.3),
      wristPt.clone(),
    ]);
    wing.add(
      new THREE.Mesh(makeWingMembranePanel(propInner, armCurve, 10, 6, 0.04, -0.5, 1.1), wingMembraneMat),
    );

    for (let i = 0; i < fingerCurves.length - 1; i++) {
      const panelGeo = makeWingMembranePanel(
        fingerCurves[i],
        fingerCurves[i + 1],
        14,
        10,
        0.16 + i * 0.02,
        -1.35,
        i * 3.7 + (side > 0 ? 1.2 : 4.8),
      );
      wing.add(new THREE.Mesh(panelGeo, wingMembraneMat));
    }

    const innerPanelGeo = makeWingMembranePanel(
      fingerCurves[fingerCurves.length - 1],
      flankCurve,
      14,
      10,
      0.24,
      -1.15,
      side > 0 ? 9.1 : 2.6,
    );
    wing.add(new THREE.Mesh(innerPanelGeo, wingMembraneMat));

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
  // A heaving storm sea around the ship: faceted swells that roll toward the tee and flatten out
  // before they reach it, with pale crests. Moved on the GPU-free cheap way: ~3 000 vertices a frame.
  const seaW = 200;
  const seaD = 150;
  const seaGeo = new THREE.PlaneGeometry(seaW, seaD, 64, 48);
  seaGeo.rotateX(-Math.PI / 2);
  const seaPos = seaGeo.attributes.position as THREE.BufferAttribute;
  const seaCol = new THREE.BufferAttribute(new Float32Array(seaPos.count * 3), 3);
  seaGeo.setAttribute("color", seaCol);
  const sea = new THREE.Mesh(
    seaGeo,
    new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.5, metalness: 0.1, flatShading: true }),
  );
  sea.position.set(0, 0.12, -distanceM - 5);
  sea.receiveShadow = true;
  const deep = new THREE.Color(0x05202d);
  const crest = new THREE.Color(0xa9e2da);
  const tmpCol = new THREE.Color();
  const waveSea = (time: number): void => {
    for (let i = 0; i < seaPos.count; i++) {
      const x = seaPos.getX(i);
      const z = seaPos.getZ(i);
      // 0 at the edge nearest the tee, 1 out at the ship
      const calm = THREE.MathUtils.smoothstep(seaD / 2 - z, 0, 34);
      const swell =
        Math.sin(x * 0.11 + time * 1.15) * 0.75 +
        Math.sin(z * 0.19 - time * 1.6 + x * 0.04) * 0.6 +
        Math.sin((x + z) * 0.31 + time * 2.3) * 0.28;
      const h = swell * calm * 1.15;
      seaPos.setY(i, h);
      const foam = THREE.MathUtils.smoothstep(swell, 0.95, 1.5) * calm;
      tmpCol.copy(deep).lerp(crest, foam * 0.85);
      seaCol.setXYZ(i, tmpCol.r, tmpCol.g, tmpCol.b);
    }
    seaPos.needsUpdate = true;
    seaCol.needsUpdate = true;
  };
  waveSea(0);
  const seaClock = typeof performance !== "undefined" ? () => performance.now() / 1000 : () => 0;
  sea.onBeforeRender = () => waveSea(seaClock());
  envGroup.add(sea);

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

  // --- THE KRAKEN ITSELF: a colossal head rising out of the sea behind the ship ---
  const eyeGlowMat = new THREE.MeshStandardMaterial({ color: 0xffc46b, emissive: 0xff5a0a, emissiveIntensity: 3.6 });
  const socketMat = new THREE.MeshStandardMaterial({ color: 0x160a26, roughness: 0.6 });
  const cupMat = new THREE.MeshStandardMaterial({ color: 0xe7b59c, roughness: 0.5 });
  const cupCoreMat = new THREE.MeshStandardMaterial({ color: 0x7a3f52, roughness: 0.6 });
  const foamCollarMat = new THREE.MeshStandardMaterial({ color: 0xe6fbf7, roughness: 0.7, emissive: 0x3a5f5c, emissiveIntensity: 0.5 });
  parts.emissiveMats?.push(eyeGlowMat);

  const head = new THREE.Group();
  head.position.set(0, 41, -36);
  const mantleGeo = new THREE.SphereGeometry(1, 48, 36);
  const mp = mantleGeo.attributes.position as THREE.BufferAttribute;
  const bump = (d2: number, w: number) => Math.exp(-d2 / w);
  for (let i = 0; i < mp.count; i++) {
    let x = mp.getX(i);
    const y = mp.getY(i);
    let z = mp.getZ(i);
    const ax = Math.abs(x);
    const front = Math.max(0, z);
    let out = 1;
    // heavy brow over each eye, deep socket under it, and a ridge down the middle of the face
    out += 0.16 * bump((ax - 0.4) ** 2 / 1.6 + (y - 0.3) ** 2, 0.012) * front;
    out -= 0.13 * bump((ax - 0.4) ** 2 + (y - 0.13) ** 2, 0.016) * front;
    out += 0.07 * bump(x * x, 0.02) * bump((y - 0.05) ** 2, 0.12) * front;
    // forehead furrows and a lumpy crown
    out += 0.022 * Math.sin(y * 34 + ax * 5) * THREE.MathUtils.smoothstep(y, 0.3, 0.55) * front;
    out += 0.05 * Math.sin(x * 7 + 1.3) * Math.sin(y * 6 + z * 5) * THREE.MathUtils.smoothstep(y, 0.2, 0.8);
    // bulging crown that leans back, a face that narrows toward the arms
    const crown = Math.max(0, y);
    const jaw = THREE.MathUtils.clamp(-y - 0.05, 0, 1);
    const wide = (1 + 0.16 * crown) * (1 - 0.38 * jaw);
    x *= out * wide;
    z = z * out * wide - 0.3 * crown * crown;
    mp.setXYZ(i, x * 31, y * out * 27, z * 24);
  }
  mantleGeo.computeVertexNormals();
  const mantle = new THREE.Mesh(mantleGeo, krakenMat);
  mantle.castShadow = true;
  head.add(mantle);

  for (const side of [-1, 1]) {
    const socket = new THREE.Mesh(new THREE.SphereGeometry(1, 20, 14), socketMat);
    socket.scale.set(7.0, 4.2, 2.6);
    socket.position.set(side * 12.6, 3.6, 21.0);
    socket.rotation.z = side * -0.3;
    const eye = new THREE.Mesh(new THREE.SphereGeometry(1, 20, 14), eyeGlowMat);
    eye.scale.set(4.6, 2.5, 1.8);
    eye.position.set(side * 12.4, 3.2, 22.3);
    eye.rotation.z = side * -0.3;
    const pupil = new THREE.Mesh(new THREE.SphereGeometry(1, 12, 8), socketMat);
    pupil.scale.set(2.4, 0.24, 0.3);
    pupil.position.set(side * 12.2, 3.1, 23.8);
    pupil.rotation.z = side * -0.3;
    // the lid that makes it scowl: lower toward the middle of the face
    const lid = new THREE.Mesh(new THREE.SphereGeometry(1, 18, 12), krakenMat);
    lid.scale.set(9.2, 3.0, 3.8);
    lid.position.set(side * 12.9, 7.4, 21.2);
    lid.rotation.z = side * -0.42;
    head.add(socket, eye, pupil, lid);
  }
  bossRoot.add(head);
  parts.headOrDome = head;

  // --- EIGHT ARMS: tapered, with two rows of suckers on the inside of the curl, curling at the tip ---
  const tentacles: THREE.Object3D[] = [];
  const cupGeo = new THREE.CylinderGeometry(1, 0.8, 0.5, 12);
  const cupCoreGeo = new THREE.CylinderGeometry(0.5, 0.5, 0.56, 10);
  const yAxis = new THREE.Vector3(0, 1, 0);

  type ArmSpec = {
    x: number; z: number;
    /** stem height, outward lean at the top of the stem, radius of the curl, +1 curls away from the ship / -1 toward it */
    h: number; lean: number; curl: number; dir: 1 | -1;
    radius: number;
    /** horizontal direction the arm leans in (unit), in boss space */
    ox: number; oz: number;
    weakSpotY?: number;
  };
  const arms: ArmSpec[] = [];
  for (const side of [-1, 1] as const) {
    arms.push({ x: side * 22, z: 5.5, h: 31, lean: 1.6, curl: 6.2, dir: -1, radius: 3.5, ox: side, oz: 0, weakSpotY: 22 });
    arms.push({ x: side * 32, z: -5, h: 40, lean: 7, curl: 8.5, dir: 1, radius: 4.2, ox: side * 0.97, oz: 0.24 });
    arms.push({ x: side * 25, z: -24, h: 50, lean: 9, curl: 7.5, dir: 1, radius: 4.4, ox: side * 0.92, oz: -0.39 });
    arms.push({ x: side * 14.5, z: 16, h: 13, lean: 4.5, curl: 4.2, dir: 1, radius: 2.5, ox: side * 0.8, oz: 0.6 });
  }

  const buildArm = (spec: ArmSpec, into: THREE.Object3D): void => {
    const out = new THREE.Vector3(spec.ox, 0, spec.oz).normalize();
    const pts: THREE.Vector3[] = [];
    const at = (u: number, v: number) => new THREE.Vector3(out.x * u, v, out.z * u);
    pts.push(at(-0.6, -5));
    for (let k = 0; k <= 8; k++) {
      const f = k / 8;
      pts.push(at(spec.lean * f * f + Math.sin(f * Math.PI * 2) * 0.9, spec.h * f));
    }
    const cu = spec.lean + spec.dir * spec.curl;
    for (let k = 1; k <= 14; k++) {
      const th = (k / 14) * Math.PI * 1.75;
      const r = spec.curl * Math.exp(-0.3 * th);
      pts.push(at(cu - spec.dir * Math.cos(th) * r, spec.h + Math.sin(th) * r));
    }
    const curve = new THREE.CatmullRomCurve3(pts, false, "centripetal");
    const segs = 54;
    const radial = 12;
    const radiusAt = (t: number) => spec.radius * (0.14 + 0.86 * Math.pow(1 - t, 0.8));
    // The arm lies in one vertical plane, so its cross-sections are built from that plane's own
    // axes (no twisting frames): "inner" always points to the inside of the curl.
    const side = new THREE.Vector3().crossVectors(out, yAxis).normalize();
    const pos: number[] = [];
    const uv: number[] = [];
    const idx: number[] = [];
    const tan = new THREE.Vector3();
    const inner = new THREE.Vector3();
    const point = new THREE.Vector3();
    const cupMatrices: THREE.Matrix4[] = [];
    const q = new THREE.Quaternion();
    const m4 = new THREE.Matrix4();
    const scl = new THREE.Vector3();
    const cupDir = new THREE.Vector3();
    for (let i = 0; i <= segs; i++) {
      const t = i / segs;
      curve.getPointAt(t, point);
      curve.getTangentAt(t, tan);
      inner.crossVectors(side, tan).normalize().multiplyScalar(spec.dir);
      const r = radiusAt(t);
      for (let j = 0; j <= radial; j++) {
        const a = (j / radial) * Math.PI * 2;
        const c = Math.cos(a) * r;
        const d = Math.sin(a) * r;
        pos.push(point.x + inner.x * c + side.x * d, point.y + inner.y * c + side.y * d, point.z + inner.z * c + side.z * d);
        uv.push((j / radial) * 2, t * 7);
      }
      if (i < segs) {
        for (let j = 0; j < radial; j++) {
          const a0 = i * (radial + 1) + j;
          const b0 = a0 + radial + 1;
          idx.push(a0, b0, a0 + 1, b0, b0 + 1, a0 + 1);
        }
      }
      // two rows of suckers along the inside, from just above the water to near the tip
      if (i > 5 && i < segs - 2 && i % 2 === 0) {
        for (const row of [-1, 1]) {
          cupDir.copy(inner).multiplyScalar(0.9).addScaledVector(side, row * 0.42).normalize();
          q.setFromUnitVectors(yAxis, cupDir);
          const cr = r * 0.3;
          scl.set(cr, cr, cr);
          m4.compose(point.clone().addScaledVector(cupDir, r * 0.97), q, scl);
          cupMatrices.push(m4.clone());
        }
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
    geo.setIndex(idx);
    geo.computeVertexNormals();
    const arm = new THREE.Mesh(geo, krakenMat);
    arm.castShadow = true;
    into.add(arm);

    const cups = new THREE.InstancedMesh(cupGeo, cupMat, cupMatrices.length);
    const cores = new THREE.InstancedMesh(cupCoreGeo, cupCoreMat, cupMatrices.length);
    cupMatrices.forEach((m, i) => {
      cups.setMatrixAt(i, m);
      cores.setMatrixAt(i, m);
    });
    into.add(cups, cores);

    // white water where the arm breaks the surface
    const collar = new THREE.Mesh(new THREE.TorusGeometry(spec.radius * 1.35, spec.radius * 0.32, 6, 18), foamCollarMat);
    collar.rotation.x = Math.PI / 2;
    collar.position.y = 0.9;
    into.add(collar);

    if (spec.weakSpotY !== undefined) {
      const f = spec.weakSpotY / spec.h;
      const orb = new THREE.Mesh(new THREE.SphereGeometry(2.3, 14, 12), glowTealMat);
      orb.position.set(out.x * spec.lean * f * f, spec.weakSpotY, radiusAt(f * 0.45) * 0.75 + 0.6);
      into.add(orb);
    }
  };

  for (const spec of arms) {
    const tGroup = new THREE.Group();
    tGroup.position.set(spec.x, 0, spec.z);
    buildArm(spec, tGroup);
    bossRoot.add(tGroup);
    // The two arms that carry a weak spot stand still, so the glowing spot stays inside its target ring.
    if (spec.weakSpotY === undefined) tentacles.push(tGroup);
  }

  parts.tentacles = tentacles;
}
