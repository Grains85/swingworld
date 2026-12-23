import * as THREE from "three";
import type { CourseField } from "./courseTerrain";
import { getBrushedMetalTexture, getContactShadowTexture, getStudioEnvTexture } from "./photorealTextures";

/**
 * Populates EVERY hole across ALL 8 courses with living, animated actors & props
 * (trotting horses, shambling zombies, wandering voxel mobs, soaring dragons &
 * pterodactyls, circling seagulls, patrolling UFOs & hopping gummy bears)
 * so every course feels genuinely alive right from the tee box!
 */
export function buildCourseLivingWorld(
  parent: THREE.Group,
  field: CourseField,
  rng: () => number,
  disposables: { dispose(): void }[],
  updaters: ((t: number) => void)[],
): void {
  const { hole } = field;
  // The real-look courses have no creatures of their own. With characters on they borrow a fitting
  // cast, so every hole of every course has something alive on it: horses in the Swedish park, the
  // pirates' world on the Pacific coast, the fairy folk on the links.
  const borrowed: Partial<Record<string, string>> = { "autumn-ridge": "horse-golf", "pebble-beach": "pirate-island", "st-andrews": "magic-golf" };
  const theme = borrowed[field.theme] ?? field.theme;
  const teeX = hole.teePos[0];
  const teeZ = hole.teePos[1];
  const gx = hole.greenPos[0];
  const gz = hole.greenPos[1];
  const midX = (teeX + gx) * 0.5;
  const midZ = (teeZ + gz) * 0.5;
  const hdg = field.teeHeading;
  const rightX = Math.cos(hdg);
  const rightZ = Math.sin(hdg);
  const fwdX = Math.sin(hdg);
  const fwdZ = -Math.cos(hdg);

  // Helper to get a scenic fairway-adjacent coordinate visible from the tee box!
  const sidePos = (forwardDist: number, lateralOffset: number): [number, number] => [
    teeX + fwdX * forwardDist + rightX * lateralOffset,
    teeZ + fwdZ * forwardDist + rightZ * lateralOffset,
  ];

  // =========================================================================
  // 1. HÄSTGÅRDEN (horse-golf): Trotting & Grazing Articulated Horses + Paddock Fences + Hay Bales
  // =========================================================================
  if (theme === "horse-golf") {
    const coats: { body: number; mane: number; spots?: number }[] = [
      { body: 0x92400e, mane: 0x291509 }, // Chestnut
      { body: 0xeab308, mane: 0xfef3c7 }, // Palomino
      { body: 0xdbe4ee, mane: 0x94a3b8 }, // Dapple grey
      { body: 0xf8fafc, mane: 0x451a03, spots: 0x7c2d12 }, // Pinto
      { body: 0x5c3317, mane: 0x1c0f07 }, // Dark bay
    ];

    const bodyGeo = new THREE.CapsuleGeometry(0.46, 1.05, 8, 14);
    bodyGeo.rotateX(Math.PI / 2);
    const neckGeo = new THREE.CylinderGeometry(0.20, 0.30, 0.96, 12);
    const headGeo = new THREE.CapsuleGeometry(0.20, 0.46, 6, 10);
    headGeo.rotateX(Math.PI / 2);
    const earGeo = new THREE.ConeGeometry(0.08, 0.26, 6);
    const legGeo = new THREE.CylinderGeometry(0.10, 0.08, 1.06, 10);
    legGeo.translate(0, -0.53, 0);
    const tailGeo = new THREE.ConeGeometry(0.13, 0.95, 8);
    tailGeo.rotateX(Math.PI);
    tailGeo.translate(0, -0.45, 0);
    const maneGeo = new THREE.CapsuleGeometry(0.09, 0.72, 4, 8);
    disposables.push(bodyGeo, neckGeo, headGeo, earGeo, legGeo, tailGeo, maneGeo);

    for (let i = 0; i < 5; i++) {
      const coat = coats[i % coats.length];
      const bodyMat = new THREE.MeshStandardMaterial({ color: coat.body, roughness: 0.65 });
      const maneMat = new THREE.MeshStandardMaterial({ color: coat.mane, roughness: 0.78 });
      disposables.push(bodyMat, maneMat);

      const horse = new THREE.Group();
      const torso = new THREE.Mesh(bodyGeo, bodyMat);
      torso.position.y = 1.48;
      torso.castShadow = true;

      const neckPivot = new THREE.Group();
      neckPivot.position.set(0, 1.72, 0.82);
      const neck = new THREE.Mesh(neckGeo, bodyMat);
      neck.position.set(0, 0.42, 0.18);
      neck.rotation.x = 0.42;
      neck.castShadow = true;
      const mane = new THREE.Mesh(maneGeo, maneMat);
      mane.position.set(0, 0.48, -0.02);
      mane.rotation.x = 0.42;
      const head = new THREE.Mesh(headGeo, bodyMat);
      head.position.set(0, 0.82, 0.56);
      head.rotation.x = 0.25;
      const earL = new THREE.Mesh(earGeo, bodyMat);
      earL.position.set(-0.14, 1.1, 0.34);
      const earR = new THREE.Mesh(earGeo, bodyMat);
      earR.position.set(0.14, 1.1, 0.34);
      neckPivot.add(neck, mane, head, earL, earR);

      const tail = new THREE.Mesh(tailGeo, maneMat);
      tail.position.set(0, 1.72, -1.0);
      tail.rotation.x = -0.35;

      const legs: THREE.Mesh[] = [];
      const legOffsets: [number, number][] = [
        [-0.3, 0.72],
        [0.3, 0.72],
        [-0.3, -0.72],
        [0.3, -0.72],
      ];
      for (const [lx, lz] of legOffsets) {
        const leg = new THREE.Mesh(legGeo, bodyMat);
        leg.position.set(lx, 1.12, lz);
        leg.castShadow = true;
        horse.add(leg);
        legs.push(leg);
      }

      if (coat.spots) {
        const spotMat = new THREE.MeshStandardMaterial({ color: coat.spots, roughness: 0.7 });
        const spotGeo = new THREE.BoxGeometry(1.0, 0.48, 0.65);
        disposables.push(spotMat, spotGeo);
        const spot = new THREE.Mesh(spotGeo, spotMat);
        spot.position.set(0, 1.56, -0.15);
        horse.add(spot);
      }

      horse.add(torso, neckPivot, tail);
      const sc = i === 1 || i === 3 ? 0.82 : 1.05; // Mix of cute ponies & full horses!
      horse.scale.setScalar(sc);

      const side = i % 2 === 0 ? -1 : 1;
      const fwd = 26 + i * 24;
      const lat = side * (hole.fairwayWidth * 0.5 + 8.5 + (i % 3) * 3.5);
      const [cx, cz] = sidePos(fwd, lat);
      const orbitRx = 6.5 + (i % 2) * 3.5;
      const orbitRz = 9.0 + (i % 3) * 3.0;
      const speed = 0.55 + (i % 3) * 0.18;
      const phase0 = i * 1.4;

      horse.position.set(cx, field.sampleHeight(cx, cz), cz);
      parent.add(horse);

      updaters.push((t) => {
        const ang = t * speed + phase0;
        const nx = cx + Math.cos(ang) * orbitRx;
        const nz = cz + Math.sin(ang) * orbitRz;
        const dx = -Math.sin(ang) * orbitRx;
        const dz = Math.cos(ang) * orbitRz;
        const ny = field.sampleHeight(nx, nz);
        horse.position.set(nx, ny, nz);
        horse.rotation.y = Math.atan2(dx, dz);

        // Crisp 4-beat trot leg animation + head bob + tail swish!
        const stride = t * (speed * 11.5) + phase0;
        legs[0].rotation.x = Math.sin(stride) * 0.55;
        legs[3].rotation.x = Math.sin(stride) * 0.55;
        legs[1].rotation.x = -Math.sin(stride) * 0.55;
        legs[2].rotation.x = -Math.sin(stride) * 0.55;
        neckPivot.rotation.x = Math.sin(stride * 0.5) * 0.14;
        tail.rotation.z = Math.sin(t * 4.5 + i) * 0.25;
      });
    }

    // Classic Swedish White Riding-Paddock Fences & Golden Round Hay Bales
    const fenceMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.55 });
    const hayMat = new THREE.MeshStandardMaterial({ color: 0xeab308, roughness: 0.92 });
    const postGeo = new THREE.BoxGeometry(0.22, 1.45, 0.22);
    const railGeo = new THREE.BoxGeometry(5.6, 0.16, 0.12);
    const baleGeo = new THREE.CylinderGeometry(1.15, 1.15, 1.5, 14);
    baleGeo.rotateZ(Math.PI / 2);
    disposables.push(fenceMat, hayMat, postGeo, railGeo, baleGeo);

    for (const side of [-1, 1]) {
      for (let seg = 0; seg < 4; seg++) {
        const [fx, fz] = sidePos(12 + seg * 22, side * (hole.fairwayWidth * 0.5 + 3.8));
        const fy = field.sampleHeight(fx, fz);
        const fg = new THREE.Group();
        fg.position.set(fx, fy, fz);
        fg.rotation.y = -hdg + Math.PI * 0.5;
        for (const px of [-2.6, 0, 2.6]) {
          const post = new THREE.Mesh(postGeo, fenceMat);
          post.position.set(px, 0.72, 0);
          post.castShadow = true;
          fg.add(post);
        }
        for (const ry of [0.55, 1.15]) {
          const rail = new THREE.Mesh(railGeo, fenceMat);
          rail.position.set(0, ry, 0);
          fg.add(rail);
        }
        parent.add(fg);
      }
      // Golden hay bales in pasture
      const [bx, bz] = sidePos(38 + (side > 0 ? 28 : 0), side * (hole.fairwayWidth * 0.5 + 7.5));
      const bale = new THREE.Mesh(baleGeo, hayMat);
      bale.position.set(bx, field.sampleHeight(bx, bz) + 1.05, bz);
      bale.rotation.y = side * 0.4;
      bale.castShadow = true;
      parent.add(bale);
    }
    return;
  }

  // =========================================================================
  // 2. ZOMBIETRÄDGÅRDEN (pvz-golf): Animated Shambling Zombies & Flying Green Peas!
  // =========================================================================
  if (theme === "pvz-golf") {
    const skinMat = new THREE.MeshStandardMaterial({ color: 0x84a97c, roughness: 0.78 });
    const coatMat = new THREE.MeshStandardMaterial({ color: 0x5c4738, roughness: 0.85 });
    const pantsMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.85 });
    const coneMat = new THREE.MeshStandardMaterial({ color: 0xf97316, roughness: 0.5 });
    const bucketMat = new THREE.MeshStandardMaterial({ color: 0x94a3b8, metalness: 0.75, roughness: 0.3 });
    const peaMat = new THREE.MeshStandardMaterial({
      color: 0x4ade80,
      emissive: 0x22c55e,
      emissiveIntensity: 0.65,
      roughness: 0.25,
    });
    const torsoGeo = new THREE.BoxGeometry(0.95, 1.25, 0.55);
    const headGeo = new THREE.SphereGeometry(0.48, 12, 10);
    const armGeo = new THREE.BoxGeometry(0.28, 0.28, 1.15);
    const legGeo = new THREE.BoxGeometry(0.3, 1.05, 0.3);
    legGeo.translate(0, -0.52, 0);
    const coneGeo = new THREE.ConeGeometry(0.46, 1.0, 10);
    const bucketGeo = new THREE.CylinderGeometry(0.45, 0.4, 0.7, 10);
    const peaGeo = new THREE.SphereGeometry(0.34, 10, 8);
    disposables.push(skinMat, coatMat, pantsMat, coneMat, bucketMat, peaMat, torsoGeo, headGeo, armGeo, legGeo, coneGeo, bucketGeo, peaGeo);

    for (let i = 0; i < 5; i++) {
      const zGroup = new THREE.Group();
      const torso = new THREE.Mesh(torsoGeo, coatMat);
      torso.position.y = 1.65;
      torso.castShadow = true;
      const head = new THREE.Mesh(headGeo, skinMat);
      head.position.y = 2.65;
      const hat = new THREE.Mesh(i % 2 === 0 ? coneGeo : bucketGeo, i % 2 === 0 ? coneMat : bucketMat);
      hat.position.y = 3.25;
      hat.rotation.z = 0.14;
      const armL = new THREE.Mesh(armGeo, coatMat);
      armL.position.set(-0.6, 1.95, 0.52);
      const armR = new THREE.Mesh(armGeo, coatMat);
      armR.position.set(0.6, 1.95, 0.52);
      const legL = new THREE.Mesh(legGeo, pantsMat);
      legL.position.set(-0.24, 1.05, 0);
      const legR = new THREE.Mesh(legGeo, pantsMat);
      legR.position.set(0.24, 1.05, 0);
      zGroup.add(torso, head, hat, armL, armR, legL, legR);

      const side = i % 2 === 0 ? 1 : -1;
      const fwd = 30 + i * 22;
      const [bx, bz] = sidePos(fwd, side * (hole.fairwayWidth * 0.5 + 4.8));
      parent.add(zGroup);

      updaters.push((t) => {
        const walk = Math.sin(t * 0.55 + i * 1.3);
        const dir = Math.cos(t * 0.55 + i * 1.3) >= 0 ? 1 : -1;
        const wx = bx + rightX * walk * 6.5;
        const wz = bz + rightZ * walk * 6.5;
        zGroup.position.set(wx, field.sampleHeight(wx, wz), wz);
        zGroup.rotation.y = Math.atan2(rightX * dir, rightZ * dir);
        const step = t * 4.8 + i;
        legL.rotation.x = Math.sin(step) * 0.5;
        legR.rotation.x = -Math.sin(step) * 0.5;
        zGroup.rotation.z = Math.sin(step) * 0.08;
      });
    }

    // Animated green peas firing across the sunny lawn!
    for (let p = 0; p < 3; p++) {
      const pea = new THREE.Mesh(peaGeo, peaMat);
      parent.add(pea);
      const fwd = 36 + p * 34;
      const [sx, sz] = sidePos(fwd, -(hole.fairwayWidth * 0.5 + 4));
      const [ex, ez] = sidePos(fwd, hole.fairwayWidth * 0.5 + 4);
      updaters.push((t) => {
        const u = (t * 0.65 + p * 0.33) % 1;
        const px = sx + (ex - sx) * u;
        const pz = sz + (ez - sz) * u;
        pea.position.set(px, field.sampleHeight(px, pz) + 1.9 + Math.sin(u * Math.PI) * 1.4, pz);
      });
    }
    return;
  }

  // =========================================================================
  // 3. BLOCKVÄRLDEN (minecraft-golf): Wandering Voxel Sheep, Pigs, Creepers & Spinning Emeralds!
  // =========================================================================
  if (theme === "minecraft-golf" || theme === "galekin-minecraft") {
    const mobColors = [0xf8fafc, 0xf472b6, 0x4ade80, 0xf8fafc, 0xf472b6]; // Sheep, Pig, Creeper!
    const bodyGeo = new THREE.BoxGeometry(1.15, 0.95, 1.55);
    const headGeo = new THREE.BoxGeometry(0.92, 0.92, 0.92);
    const legGeo = new THREE.BoxGeometry(0.35, 0.68, 0.35);
    legGeo.translate(0, -0.34, 0);
    const eyeGeo = new THREE.BoxGeometry(0.18, 0.18, 0.1);
    const eyeMat = new THREE.MeshStandardMaterial({ color: 0x111827, roughness: 0.5 });
    const gemGeo = new THREE.OctahedronGeometry(0.85, 0);
    const gemMat = new THREE.MeshStandardMaterial({
      color: 0x10b981,
      emissive: 0x34d399,
      emissiveIntensity: 0.85,
      roughness: 0.15,
      metalness: 0.4,
    });
    disposables.push(bodyGeo, headGeo, legGeo, eyeGeo, eyeMat, gemGeo, gemMat);

    for (let i = 0; i < 5; i++) {
      const mMat = new THREE.MeshStandardMaterial({ color: mobColors[i], roughness: 0.8 });
      disposables.push(mMat);
      const mob = new THREE.Group();
      const body = new THREE.Mesh(bodyGeo, mMat);
      body.position.y = 1.15;
      body.castShadow = true;
      const head = new THREE.Mesh(headGeo, mMat);
      head.position.set(0, 1.45, 0.95);
      const eL = new THREE.Mesh(eyeGeo, eyeMat);
      eL.position.set(-0.22, 1.55, 1.42);
      const eR = new THREE.Mesh(eyeGeo, eyeMat);
      eR.position.set(0.22, 1.55, 1.42);
      const legs: THREE.Mesh[] = [];
      for (const [lx, lz] of [[-0.36, 0.5], [0.36, 0.5], [-0.36, -0.5], [0.36, -0.5]]) {
        const l = new THREE.Mesh(legGeo, mMat);
        l.position.set(lx, 0.72, lz);
        mob.add(l);
        legs.push(l);
      }
      mob.add(body, head, eL, eR);
      const side = i % 2 === 0 ? -1 : 1;
      const [cx, cz] = sidePos(24 + i * 24, side * (hole.fairwayWidth * 0.5 + 6.5));
      parent.add(mob);

      updaters.push((t) => {
        const ang = t * (0.45 + (i % 3) * 0.12) + i * 1.5;
        const nx = cx + Math.cos(ang) * 5.0;
        const nz = cz + Math.sin(ang) * 6.5;
        mob.position.set(nx, field.sampleHeight(nx, nz), nz);
        mob.rotation.y = Math.atan2(-Math.sin(ang) * 5.0, Math.cos(ang) * 6.5);
        const s = t * 6.0 + i;
        legs[0].rotation.x = Math.sin(s) * 0.45;
        legs[3].rotation.x = Math.sin(s) * 0.45;
        legs[1].rotation.x = -Math.sin(s) * 0.45;
        legs[2].rotation.x = -Math.sin(s) * 0.45;
      });
    }

    // Spinning emerald gems hovering along the course!
    for (let gIdx = 0; gIdx < 3; gIdx++) {
      const gem = new THREE.Mesh(gemGeo, gemMat);
      const [gx0, gz0] = sidePos(38 + gIdx * 36, (gIdx % 2 === 0 ? 1 : -1) * (hole.fairwayWidth * 0.5 + 4.5));
      const gy0 = field.sampleHeight(gx0, gz0) + 3.2;
      gem.position.set(gx0, gy0, gz0);
      parent.add(gem);
      updaters.push((t) => {
        gem.rotation.y = t * 2.2 + gIdx;
        gem.position.y = gy0 + Math.sin(t * 2.6 + gIdx) * 0.55;
      });
    }
    return;
  }

  // =========================================================================
  // 4. MAGISKA ÄVENTYRSGOLFEN (magic-golf): Soaring Friendly Dragon + Fluttering Fairies!
  // =========================================================================
  if (theme === "magic-golf") {
    const dragonG = new THREE.Group();
    const dMat = new THREE.MeshStandardMaterial({ color: 0x10b981, emissive: 0x059669, emissiveIntensity: 0.25, roughness: 0.4 });
    const wingMat = new THREE.MeshStandardMaterial({ color: 0xfacc15, roughness: 0.45, side: THREE.DoubleSide });
    const dBody = new THREE.Mesh(new THREE.CapsuleGeometry(0.95, 3.8, 6, 10), dMat);
    dBody.rotation.x = Math.PI / 2;
    const dHead = new THREE.Mesh(new THREE.ConeGeometry(0.9, 2.2, 8), dMat);
    dHead.rotation.x = Math.PI / 2;
    dHead.position.z = 3.2;
    const wingGeo = new THREE.ConeGeometry(1.3, 5.2, 4);
    wingGeo.rotateZ(-Math.PI / 2);
    wingGeo.scale(1, 0.15, 1.0);
    wingGeo.translate(2.6, 0, 0);
    const wingL = new THREE.Mesh(wingGeo, wingMat);
    const wingR = new THREE.Mesh(wingGeo, wingMat);
    wingR.scale.x = -1;
    disposables.push(dMat, wingMat, dBody.geometry, dHead.geometry, wingGeo);
    dragonG.add(dBody, dHead, wingL, wingR);
    parent.add(dragonG);

    updaters.push((t) => {
      const ang = t * 0.34;
      const rx = 38;
      const rz = 46;
      const dx = midX + Math.cos(ang) * rx;
      const dz = midZ + Math.sin(ang) * rz;
      dragonG.position.set(dx, hole.greenElevation + 22 + Math.sin(t * 1.4) * 2.5, dz);
      dragonG.rotation.y = Math.atan2(-Math.sin(ang) * rx, Math.cos(ang) * rz);
      const flap = Math.sin(t * 5.5) * 0.55;
      wingL.rotation.z = flap;
      wingR.rotation.z = -flap;
    });

    // Fluttering glowing fairies dancing above the fairway margins
    const fGeo = new THREE.SphereGeometry(0.32, 8, 8);
    const fColors = [0xfef08a, 0xf472b6, 0x38bdf8, 0xa855f7];
    disposables.push(fGeo);
    for (let i = 0; i < 6; i++) {
      const fMat = new THREE.MeshStandardMaterial({
        color: fColors[i % fColors.length],
        emissive: fColors[i % fColors.length],
        emissiveIntensity: 1.8,
      });
      disposables.push(fMat);
      const fairy = new THREE.Mesh(fGeo, fMat);
      const [fx0, fz0] = sidePos(24 + i * 18, (i % 2 === 0 ? -1 : 1) * (hole.fairwayWidth * 0.45));
      parent.add(fairy);
      updaters.push((t) => {
        const fx = fx0 + Math.cos(t * 1.4 + i) * 3.8;
        const fz = fz0 + Math.sin(t * 1.2 + i * 1.7) * 3.8;
        fairy.position.set(fx, field.sampleHeight(fx, fz) + 2.6 + Math.sin(t * 3.2 + i) * 0.9, fz);
      });
    }
    return;
  }

  // =========================================================================
  // 5. DINO-SAFARI (dino-safari): Gliding Pterodactyls Overhead!
  // =========================================================================
  if (theme === "dino-safari") {
    const pMat = new THREE.MeshStandardMaterial({ color: 0xd97706, roughness: 0.65, side: THREE.DoubleSide });
    const bodyGeo = new THREE.ConeGeometry(0.65, 3.2, 8);
    bodyGeo.rotateX(Math.PI / 2);
    const wingGeo = new THREE.ConeGeometry(0.85, 4.4, 4);
    wingGeo.rotateZ(-Math.PI / 2);
    wingGeo.scale(1, 0.16, 1.0);
    wingGeo.translate(2.2, 0, 0);
    disposables.push(pMat, bodyGeo, wingGeo);

    for (let i = 0; i < 3; i++) {
      const ptero = new THREE.Group();
      const body = new THREE.Mesh(bodyGeo, pMat);
      const wL = new THREE.Mesh(wingGeo, pMat);
      const wR = new THREE.Mesh(wingGeo, pMat);
      wR.scale.x = -1;
      ptero.add(body, wL, wR);
      parent.add(ptero);
      const rad = 28 + i * 14;
      const spd = 0.36 + i * 0.08;
      updaters.push((t) => {
        const ang = t * spd + i * 2.1;
        const px = midX + Math.cos(ang) * rad;
        const pz = midZ + Math.sin(ang) * rad;
        ptero.position.set(px, hole.greenElevation + 26 + i * 5 + Math.sin(t * 1.6 + i) * 1.8, pz);
        ptero.rotation.y = Math.atan2(-Math.sin(ang), Math.cos(ang));
        const flap = Math.sin(t * 4.6 + i) * 0.48;
        wL.rotation.z = flap;
        wR.rotation.z = -flap;
      });
    }
    return;
  }

  // =========================================================================
  // 6. PIRATÖN (pirate-island): Circling White Seagulls + Scuttling Red Beach Crabs!
  // =========================================================================
  if (theme === "pirate-island") {
    const gullMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.6, side: THREE.DoubleSide });
    const gBodyGeo = new THREE.ConeGeometry(0.32, 1.4, 6);
    gBodyGeo.rotateX(Math.PI / 2);
    const gWingGeo = new THREE.PlaneGeometry(2.1, 0.75);
    gWingGeo.translate(1.05, 0, 0);
    const crabMat = new THREE.MeshStandardMaterial({ color: 0xef4444, roughness: 0.45 });
    const crabGeo = new THREE.SphereGeometry(0.65, 10, 8);
    disposables.push(gullMat, gBodyGeo, gWingGeo, crabMat, crabGeo);

    for (let i = 0; i < 4; i++) {
      const gull = new THREE.Group();
      const body = new THREE.Mesh(gBodyGeo, gullMat);
      const wL = new THREE.Mesh(gWingGeo, gullMat);
      const wR = new THREE.Mesh(gWingGeo, gullMat);
      wR.scale.x = -1;
      gull.add(body, wL, wR);
      parent.add(gull);
      const rad = 24 + i * 11;
      updaters.push((t) => {
        const ang = t * (0.45 + i * 0.08) + i * 1.6;
        gull.position.set(midX + Math.cos(ang) * rad, hole.greenElevation + 15 + i * 3, midZ + Math.sin(ang) * rad);
        gull.rotation.y = Math.atan2(-Math.sin(ang), Math.cos(ang));
        const flap = Math.sin(t * 6.8 + i) * 0.5;
        wL.rotation.z = flap;
        wR.rotation.z = -flap;
      });
    }

    for (let c = 0; c < 4; c++) {
      const crab = new THREE.Mesh(crabGeo, crabMat);
      crab.scale.set(1.2, 0.65, 0.9);
      const [cx, cz] = sidePos(28 + c * 24, (c % 2 === 0 ? -1 : 1) * (hole.fairwayWidth * 0.5 + 4.5));
      parent.add(crab);
      updaters.push((t) => {
        const sc = Math.sin(t * 1.8 + c * 1.4) * 4.5;
        const nx = cx + rightX * sc;
        const nz = cz + rightZ * sc;
        crab.position.set(nx, field.sampleHeight(nx, nz) + 0.4, nz);
      });
    }
    return;
  }

  // =========================================================================
  // 7. RYMDHOPP (space-hop): Patrolling UFOs with Tractor Beams + Hopping Lunar Rovers!
  // =========================================================================
  if (theme === "space-hop") {
    const ufoMat = new THREE.MeshStandardMaterial({ color: 0x94a3b8, metalness: 0.85, roughness: 0.2 });
    const domeMat = new THREE.MeshStandardMaterial({ color: 0x38bdf8, emissive: 0x0ea5e9, emissiveIntensity: 1.3 });
    const beamMat = new THREE.MeshBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.2, side: THREE.DoubleSide, depthWrite: false });
    const discGeo = new THREE.CylinderGeometry(2.6, 3.6, 0.9, 18);
    const domeGeo = new THREE.SphereGeometry(1.6, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.5);
    const beamGeo = new THREE.ConeGeometry(3.2, 11, 14, 1, true);
    disposables.push(ufoMat, domeMat, beamMat, discGeo, domeGeo, beamGeo);

    for (let i = 0; i < 2; i++) {
      const ufo = new THREE.Group();
      const disc = new THREE.Mesh(discGeo, ufoMat);
      const dome = new THREE.Mesh(domeGeo, domeMat);
      dome.position.y = 0.4;
      const beam = new THREE.Mesh(beamGeo, beamMat);
      beam.position.y = -5.8;
      ufo.add(disc, dome, beam);
      parent.add(ufo);
      updaters.push((t) => {
        const ang = t * (0.38 + i * 0.14) + i * Math.PI;
        const ux = midX + Math.cos(ang) * (24 + i * 14);
        const uz = midZ + Math.sin(ang) * (32 + i * 12);
        ufo.position.set(ux, field.sampleHeight(ux, uz) + 13 + Math.sin(t * 2.2 + i) * 1.4, uz);
        ufo.rotation.y = t * 1.4;
      });
    }
    return;
  }

  // =========================================================================
  // 8. GODISLANDET (candy-land): Bouncing Gummy Bears + Drifting Pastel Balloons!
  // =========================================================================
  if (theme === "candy-land") {
    const gummyColors = [0xf43f5e, 0x38bdf8, 0xfacc15, 0xa855f7, 0x4ade80];
    const gBodyGeo = new THREE.SphereGeometry(0.95, 12, 10);
    const gHeadGeo = new THREE.SphereGeometry(0.68, 12, 10);
    const gEarGeo = new THREE.SphereGeometry(0.24, 8, 8);
    const balloonGeo = new THREE.SphereGeometry(2.6, 16, 14);
    const basketGeo = new THREE.BoxGeometry(1.1, 0.9, 1.1);
    const basketMat = new THREE.MeshStandardMaterial({ color: 0xb47438, roughness: 0.85 });
    disposables.push(gBodyGeo, gHeadGeo, gEarGeo, balloonGeo, basketGeo, basketMat);

    // Bouncing Gummy Bears cheering beside the fairway!
    for (let i = 0; i < 5; i++) {
      const mat = new THREE.MeshStandardMaterial({
        color: gummyColors[i % gummyColors.length],
        emissive: gummyColors[i % gummyColors.length],
        emissiveIntensity: 0.18,
        roughness: 0.18,
        transparent: true,
        opacity: 0.9,
      });
      disposables.push(mat);
      const bear = new THREE.Group();
      const b = new THREE.Mesh(gBodyGeo, mat);
      b.position.y = 0.95;
      b.scale.set(0.95, 1.1, 0.85);
      const h = new THREE.Mesh(gHeadGeo, mat);
      h.position.y = 2.15;
      const eL = new THREE.Mesh(gEarGeo, mat);
      eL.position.set(-0.48, 2.68, 0);
      const eR = new THREE.Mesh(gEarGeo, mat);
      eR.position.set(0.48, 2.68, 0);
      bear.add(b, h, eL, eR);
      const [bx, bz] = sidePos(22 + i * 24, (i % 2 === 0 ? -1 : 1) * (hole.fairwayWidth * 0.5 + 4.8));
      const baseY = field.sampleHeight(bx, bz);
      bear.position.set(bx, baseY, bz);
      parent.add(bear);
      updaters.push((t) => {
        const hop = Math.abs(Math.sin(t * 3.2 + i * 1.1));
        bear.position.y = baseY + hop * 1.35;
        bear.rotation.y = Math.sin(t * 1.5 + i) * 0.4;
      });
    }

    // Drifting Pastel Hot-Air Balloons in the sky!
    for (let i = 0; i < 3; i++) {
      const bMat = new THREE.MeshStandardMaterial({ color: gummyColors[(i + 1) % gummyColors.length], roughness: 0.45 });
      disposables.push(bMat);
      const bal = new THREE.Group();
      const env = new THREE.Mesh(balloonGeo, bMat);
      env.scale.set(1, 1.18, 1);
      const bsk = new THREE.Mesh(basketGeo, basketMat);
      bsk.position.y = -4.2;
      bal.add(env, bsk);
      parent.add(bal);
      const ang0 = i * 2.1 + rng();
      updaters.push((t) => {
        const ang = t * 0.14 + ang0;
        bal.position.set(
          midX + Math.cos(ang) * (42 + i * 16),
          hole.greenElevation + 24 + i * 6 + Math.sin(t * 0.9 + i) * 2.0,
          midZ + Math.sin(ang) * (42 + i * 16),
        );
      });
    }
  }

  // =========================================================================
  // 9. ROBOTFABRIKEN (robot-golf): Pulsing Charging Pylons & Hovering Factory Drones!
  // =========================================================================
  if (theme === "robot-golf") {
    const pylonGeo = new THREE.CylinderGeometry(0.32, 0.52, 4.2, 20);
    const collarGeo = new THREE.TorusGeometry(0.5, 0.09, 10, 28);
    const pShGeo = new THREE.PlaneGeometry(2.6, 2.6);
    const pShMat = new THREE.MeshBasicMaterial({ map: getContactShadowTexture() ?? undefined, transparent: true, depthWrite: false, opacity: 0.6, polygonOffset: true, polygonOffsetFactor: -2 });
    const chromeRing = new THREE.MeshStandardMaterial({ color: 0xf1f5f9, roughness: 0.1, metalness: 1.0, envMap: getStudioEnvTexture() ?? undefined, envMapIntensity: 1.5 });
    disposables.push(collarGeo, pShGeo, pShMat, chromeRing);
    const capGeo = new THREE.SphereGeometry(0.55, 10, 8);
    const droneBodyGeo = new THREE.BoxGeometry(1.6, 0.65, 1.2);
    const rotorGeo = new THREE.BoxGeometry(1.4, 0.08, 0.18);
    const steelMat = new THREE.MeshStandardMaterial({ color: 0x94a3b8, map: getBrushedMetalTexture() ?? undefined, roughness: 0.24, metalness: 0.85, envMap: getStudioEnvTexture() ?? undefined, envMapIntensity: 1.2 });
    const cyanMat = new THREE.MeshStandardMaterial({ color: 0x22d3ee, emissive: 0x06b6d4, emissiveIntensity: 1.0, roughness: 0.2 });
    const orangeMat = new THREE.MeshStandardMaterial({ color: 0xf97316, roughness: 0.35, metalness: 0.4 });
    disposables.push(pylonGeo, capGeo, droneBodyGeo, rotorGeo, steelMat, cyanMat, orangeMat);

    // Charging pylons framing the fairway
    for (let i = 0; i < 6; i++) {
      const side = i % 2 === 0 ? -1 : 1;
      const [px, pz] = sidePos(24 + i * 22, side * (hole.fairwayWidth * 0.5 + 5.2));
      const py = field.sampleHeight(px, pz);
      const pylon = new THREE.Group();
      pylon.position.set(px, py, pz);
      const post = new THREE.Mesh(pylonGeo, steelMat);
      post.position.y = 2.1;
      post.castShadow = true;
      const orb = new THREE.Mesh(capGeo, cyanMat);
      orb.position.y = 4.45;
      const collarLo = new THREE.Mesh(collarGeo, chromeRing);
      collarLo.rotation.x = Math.PI / 2;
      collarLo.position.y = 0.25;
      const collarHi = new THREE.Mesh(collarGeo, chromeRing);
      collarHi.rotation.x = Math.PI / 2;
      collarHi.scale.setScalar(0.72);
      collarHi.position.y = 4.0;
      const psh = new THREE.Mesh(pShGeo, pShMat);
      psh.rotation.x = -Math.PI / 2;
      psh.position.y = 0.06;
      pylon.add(post, orb, collarLo, collarHi, psh);
      parent.add(pylon);
      updaters.push((t) => {
        orb.scale.setScalar(0.88 + Math.sin(t * 3.8 + i) * 0.18);
      });
    }

    // Zippy Hovering Delivery Drones soaring overhead!
    for (let i = 0; i < 3; i++) {
      const drone = new THREE.Group();
      const body = new THREE.Mesh(droneBodyGeo, orangeMat);
      const lens = new THREE.Mesh(capGeo, cyanMat);
      lens.scale.setScalar(0.45);
      lens.position.set(0, -0.15, 0.58);
      const rotL = new THREE.Mesh(rotorGeo, steelMat);
      rotL.position.set(-0.95, 0.45, 0);
      const rotR = new THREE.Mesh(rotorGeo, steelMat);
      rotR.position.set(0.95, 0.45, 0);
      drone.add(body, lens, rotL, rotR);
      parent.add(drone);
      const ang0 = i * 2.1 + rng();
      updaters.push((t) => {
        const ang = t * (0.48 + i * 0.1) + ang0;
        const r = 24 + i * 10;
        const dx = midX + Math.cos(ang) * r;
        const dz = midZ + Math.sin(ang) * r;
        drone.position.set(dx, hole.greenElevation + 14 + i * 3.5 + Math.sin(t * 2.4 + i) * 1.4, dz);
        drone.rotation.y = -ang;
        rotL.rotation.y = t * 24;
        rotR.rotation.y = -t * 24;
      });
    }
  }
}
