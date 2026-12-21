import * as THREE from "three";
import { makeCanvasTexture } from "../../render/sky";

function makeRng(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

export type TrainSceneryHandle = {
  group: THREE.Group;
  update: (dt: number) => void;
};

/**
 * Rich Nordic twilight-alpine railway world around the Robottåget tracks:
 * - Textured meadow valley floor + raised gravel ballast embankment + instanced sleepers
 * - Rolling layered hills & distant snow-tipped alpine mountains
 * - Instanced Nordic pine & birch tree clusters along ridges & station flanks
 * - Stone/steel tunnel portals, overhead signal gantries, charming station houses,
 *   blinking railroad crossing posts, warm lamp poles & wooden tee fences
 * - Stylized floating clouds & glowing moon
 */
export function buildTrainWorldScenery(): TrainSceneryHandle {
  const group = new THREE.Group();
  const rng = makeRng(20261221);
  const dummy = new THREE.Object3D();

  // 1. Textured valley meadow floor
  const meadowTex = makeCanvasTexture(256, (ctx, size) => {
    ctx.fillStyle = "#1b333d";
    ctx.fillRect(0, 0, size, size);
    // Subtle organic meadow stripes & grain for depth without visual noise
    for (let y = 0; y < size; y += 32) {
      ctx.fillStyle = y % 64 === 0 ? "rgba(42, 86, 94, 0.22)" : "rgba(18, 40, 52, 0.18)";
      ctx.fillRect(0, y, size, 16);
    }
    const r = makeRng(42);
    for (let i = 0; i < 650; i++) {
      const x = r() * size;
      const y = r() * size;
      const w = 2 + r() * 5;
      const h = 1 + r() * 3;
      ctx.fillStyle = r() > 0.5 ? "rgba(68, 125, 118, 0.14)" : "rgba(14, 28, 38, 0.16)";
      ctx.fillRect(x, y, w, h);
    }
  });
  meadowTex.repeat.set(36, 64);
  const ground = new THREE.Mesh(
    new THREE.PlaneGeometry(480, 760),
    new THREE.MeshStandardMaterial({
      map: meadowTex,
      roughness: 0.94,
      metalness: 0.04,
    }),
  );
  ground.rotation.x = -Math.PI / 2;
  ground.position.set(0, 0, -230);
  ground.receiveShadow = true;
  group.add(ground);

  // 2. Raised gravel ballast embankment + instanced sleepers + rails
  const ballastTex = makeCanvasTexture(128, (ctx, size) => {
    ctx.fillStyle = "#3a404c";
    ctx.fillRect(0, 0, size, size);
    const r = makeRng(99);
    for (let i = 0; i < 700; i++) {
      const shade = 48 + Math.floor(r() * 44);
      ctx.fillStyle = "rgb(" + shade + "," + (shade + 4) + "," + (shade + 10) + ")";
      ctx.fillRect(r() * size, r() * size, 2 + r() * 3, 2 + r() * 3);
    }
  });
  ballastTex.repeat.set(2, 180);
  const ballastGeo = new THREE.BoxGeometry(4.6, 0.14, 600);
  const ballast = new THREE.Mesh(
    ballastGeo,
    new THREE.MeshStandardMaterial({ map: ballastTex, roughness: 0.95, metalness: 0.05 }),
  );
  ballast.position.set(0, 0.02, -245);
  group.add(ballast);

  // Sloped gravel shoulders
  const shoulderMat = new THREE.MeshStandardMaterial({ color: 0x2c3542, roughness: 0.95 });
  for (const s of [-1, 1]) {
    const shoulder = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.1, 600), shoulderMat);
    shoulder.position.set(s * 2.8, 0.0, -245);
    shoulder.rotation.z = -s * 0.16;
    group.add(shoulder);
  }

  // Instanced wooden railway sleepers (ties)
  const sleeperCount = 500;
  const sleepers = new THREE.InstancedMesh(
    new THREE.BoxGeometry(2.55, 0.09, 0.28),
    new THREE.MeshStandardMaterial({ color: 0x3b2c26, roughness: 0.9 }),
    sleeperCount,
  );
  for (let i = 0; i < sleeperCount; i++) {
    dummy.position.set(0, 0.085, 44 - i * 1.16);
    dummy.rotation.set(0, (rng() - 0.5) * 0.02, 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    sleepers.setMatrixAt(i, dummy.matrix);
  }
  sleepers.instanceMatrix.needsUpdate = true;
  group.add(sleepers);

  // Steel rails + glowing futuristic guide strip
  const railMetal = new THREE.MeshStandardMaterial({
    color: 0x9eb2c9,
    metalness: 0.85,
    roughness: 0.25,
  });
  for (const x of [-0.72, 0.72]) {
    const rail = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.11, 600), railMetal);
    rail.position.set(x, 0.145, -245);
    group.add(rail);
  }
  const glowStrip = new THREE.Mesh(
    new THREE.BoxGeometry(0.16, 0.04, 600),
    new THREE.MeshStandardMaterial({
      color: 0x45dcff,
      emissive: 0x1aa8e0,
      emissiveIntensity: 1.25,
    }),
  );
  glowStrip.position.set(0, 0.11, -245);
  group.add(glowStrip);

  // 3. Rolling layered hills along valley flanks (safely outside robot swarm corridor)
  const hillMat = new THREE.MeshStandardMaterial({
    color: 0x1d4047,
    roughness: 0.92,
    flatShading: true,
  });
  const hillGeo = new THREE.DodecahedronGeometry(1, 1);
  const innerHillSpecs: { x: number; z: number; rx: number; ry: number; rz: number }[] = [];
  for (let z = 50; z >= -550; z -= 34) {
    for (const s of [-1, 1]) {
      innerHillSpecs.push({
        x: s * (88 + rng() * 34),
        z: z + (rng() - 0.5) * 18,
        rx: 28 + rng() * 22,
        ry: 9 + rng() * 11,
        rz: 26 + rng() * 22,
      });
    }
  }
  const innerHills = new THREE.InstancedMesh(hillGeo, hillMat, innerHillSpecs.length);
  innerHillSpecs.forEach((h, i) => {
    dummy.position.set(h.x, h.ry * 0.28, h.z);
    dummy.rotation.set(0, rng() * Math.PI * 2, 0);
    dummy.scale.set(h.rx, h.ry, h.rz);
    dummy.updateMatrix();
    innerHills.setMatrixAt(i, dummy.matrix);
  });
  innerHills.instanceMatrix.needsUpdate = true;
  group.add(innerHills);

  // 4. Towering distant alpine mountain silhouettes + snow caps
  const mtnSpecs: { x: number; z: number; r: number; h: number; rot: number }[] = [];
  for (let z = 70; z >= -580; z -= 42) {
    for (const s of [-1, 1]) {
      mtnSpecs.push({
        x: s * (145 + rng() * 52),
        z: z + (rng() - 0.5) * 24,
        r: 34 + rng() * 28,
        h: 46 + rng() * 54,
        rot: rng() * Math.PI * 2,
      });
    }
  }
  // Far horizon alpine wall behind the track end (z = -545 .. -605)
  for (let x = -190; x <= 190; x += 38) {
    mtnSpecs.push({
      x: x + (rng() - 0.5) * 14,
      z: -565 - rng() * 38,
      r: 38 + rng() * 24,
      h: 55 + rng() * 55,
      rot: rng() * Math.PI * 2,
    });
  }
  const mtnMesh = new THREE.InstancedMesh(
    new THREE.ConeGeometry(1, 1, 7),
    new THREE.MeshStandardMaterial({ color: 0x1e3554, roughness: 0.92, flatShading: true }),
    mtnSpecs.length,
  );
  const snowMesh = new THREE.InstancedMesh(
    new THREE.ConeGeometry(0.36, 0.34, 7),
    new THREE.MeshStandardMaterial({ color: 0xaad0f0, roughness: 0.72, flatShading: true }),
    mtnSpecs.length,
  );
  mtnSpecs.forEach((m, i) => {
    dummy.position.set(m.x, m.h * 0.48, m.z);
    dummy.rotation.set(0, m.rot, 0);
    dummy.scale.set(m.r, m.h, m.r * (0.85 + rng() * 0.3));
    dummy.updateMatrix();
    mtnMesh.setMatrixAt(i, dummy.matrix);

    dummy.position.set(m.x, m.h * 0.81, m.z);
    dummy.scale.set(m.r, m.h, m.r * 0.95);
    dummy.updateMatrix();
    snowMesh.setMatrixAt(i, dummy.matrix);
  });
  mtnMesh.instanceMatrix.needsUpdate = true;
  snowMesh.instanceMatrix.needsUpdate = true;
  group.add(mtnMesh, snowMesh);

  // 5. Instanced Nordic Pine & Birch Tree Clusters
  const pinePositions: { x: number; z: number; s: number }[] = [];
  const birchPositions: { x: number; z: number; s: number }[] = [];

  // Valley ridge forest (outside fairway |x| = 62..120)
  for (let z = 36; z >= -535; z -= 6.5) {
    for (const side of [-1, 1]) {
      const count = 2 + Math.floor(rng() * 3);
      for (let k = 0; k < count; k++) {
        const x = side * (62 + rng() * 58);
        const tz = z + (rng() - 0.5) * 6;
        const scale = 0.85 + rng() * 0.95;
        if (rng() > 0.22) pinePositions.push({ x, z: tz, s: scale });
        else birchPositions.push({ x, z: tz, s: scale * 0.95 });
      }
    }
  }
  // Station flank groves (safe zone behind/beside each station tee where robots never spawn)
  for (let st = 0; st < 5; st++) {
    const zTee = -st * 100 - 8;
    for (const side of [-1, 1]) {
      for (let k = 0; k < 10; k++) {
        const x = side * (19 + rng() * 36);
        const tz = zTee + 2 + rng() * 20;
        const scale = 0.8 + rng() * 0.7;
        if (rng() > 0.35) pinePositions.push({ x, z: tz, s: scale });
        else birchPositions.push({ x, z: tz, s: scale * 0.9 });
      }
    }
  }

  // Build instanced pines (trunk + lower tier + upper tier)
  const pineTrunk = new THREE.InstancedMesh(
    new THREE.CylinderGeometry(0.18, 0.28, 1.8, 6),
    new THREE.MeshStandardMaterial({ color: 0x4b3326, roughness: 0.95 }),
    pinePositions.length,
  );
  const pineLow = new THREE.InstancedMesh(
    new THREE.ConeGeometry(1.55, 3.6, 7),
    new THREE.MeshStandardMaterial({ color: 0x1b4d42, roughness: 0.88, flatShading: true }),
    pinePositions.length,
  );
  const pineTop = new THREE.InstancedMesh(
    new THREE.ConeGeometry(1.12, 3.0, 7),
    new THREE.MeshStandardMaterial({ color: 0x246352, roughness: 0.85, flatShading: true }),
    pinePositions.length,
  );
  pinePositions.forEach((p, i) => {
    const rot = rng() * Math.PI * 2;
    dummy.position.set(p.x, 0.9 * p.s, p.z);
    dummy.rotation.set(0, rot, 0);
    dummy.scale.setScalar(p.s);
    dummy.updateMatrix();
    pineTrunk.setMatrixAt(i, dummy.matrix);

    dummy.position.set(p.x, 2.9 * p.s, p.z);
    dummy.updateMatrix();
    pineLow.setMatrixAt(i, dummy.matrix);

    dummy.position.set(p.x, 4.7 * p.s, p.z);
    dummy.updateMatrix();
    pineTop.setMatrixAt(i, dummy.matrix);
  });
  pineTrunk.instanceMatrix.needsUpdate = true;
  pineLow.instanceMatrix.needsUpdate = true;
  pineTop.instanceMatrix.needsUpdate = true;
  group.add(pineTrunk, pineLow, pineTop);

  // Build instanced birches (white trunk + golden-sage foliage crown)
  const birchTrunk = new THREE.InstancedMesh(
    new THREE.CylinderGeometry(0.12, 0.18, 3.2, 6),
    new THREE.MeshStandardMaterial({ color: 0xdce4ea, roughness: 0.8 }),
    birchPositions.length,
  );
  const birchCrown = new THREE.InstancedMesh(
    new THREE.DodecahedronGeometry(1.35, 0),
    new THREE.MeshStandardMaterial({ color: 0x5c8f68, roughness: 0.82, flatShading: true }),
    birchPositions.length,
  );
  birchPositions.forEach((b, i) => {
    const rot = rng() * Math.PI * 2;
    dummy.position.set(b.x, 1.6 * b.s, b.z);
    dummy.rotation.set(0, rot, 0);
    dummy.scale.setScalar(b.s);
    dummy.updateMatrix();
    birchTrunk.setMatrixAt(i, dummy.matrix);

    dummy.position.set(b.x, 3.9 * b.s, b.z);
    dummy.scale.set(b.s * 1.05, b.s * 1.25, b.s);
    dummy.updateMatrix();
    birchCrown.setMatrixAt(i, dummy.matrix);
  });
  birchTrunk.instanceMatrix.needsUpdate = true;
  birchCrown.instanceMatrix.needsUpdate = true;
  group.add(birchTrunk, birchCrown);

  // 6. Stone & Steel Tunnel Portals at track ends (z = -528 and z = +34)
  const buildTunnelPortal = (z: number) => {
    const portal = new THREE.Group();
    const stone = new THREE.MeshStandardMaterial({ color: 0x546273, roughness: 0.9, flatShading: true });
    const steel = new THREE.MeshStandardMaterial({ color: 0x2c3b4f, metalness: 0.65, roughness: 0.35 });
    const dark = new THREE.MeshBasicMaterial({ color: 0x050912 });

    for (const s of [-1, 1]) {
      const pillar = new THREE.Mesh(new THREE.BoxGeometry(3.4, 9.5, 4.2), stone);
      pillar.position.set(s * 5.2, 4.75, 0);
      portal.add(pillar);
    }
    const lintel = new THREE.Mesh(new THREE.BoxGeometry(14.6, 2.8, 4.8), stone);
    lintel.position.set(0, 10.4, 0);
    const beam = new THREE.Mesh(new THREE.BoxGeometry(11.4, 0.7, 5.1), steel);
    beam.position.set(0, 8.9, 0);
    const voidBox = new THREE.Mesh(new THREE.BoxGeometry(7.6, 8.5, 3.2), dark);
    voidBox.position.set(0, 4.25, z < 0 ? -1.1 : 1.1);
    const beacon = new THREE.Mesh(
      new THREE.BoxGeometry(2.2, 0.45, 0.3),
      new THREE.MeshBasicMaterial({ color: 0x4ef2ff }),
    );
    beacon.position.set(0, 9.9, z < 0 ? 2.5 : -2.5);
    portal.add(lintel, beam, voidBox, beacon);
    portal.position.set(0, 0, z);
    group.add(portal);
  };
  buildTunnelPortal(-528);
  buildTunnelPortal(34);

  // 7. Overhead Steel Signal Gantries, Charming Nordic Station Houses,
  //    Blinking Railroad Crossings, Warm Lamp Poles & Tee Wooden Fences
  const steelMat = new THREE.MeshStandardMaterial({ color: 0x3b4d63, metalness: 0.65, roughness: 0.38 });
  const redTimber = new THREE.MeshStandardMaterial({ color: 0x9b2c2c, roughness: 0.82 });
  const roofMat = new THREE.MeshStandardMaterial({ color: 0x222c3a, roughness: 0.85 });
  const trimMat = new THREE.MeshStandardMaterial({ color: 0xe6edf5, roughness: 0.7 });
  const warmWinMat = new THREE.MeshBasicMaterial({ color: 0xffd27a });
  const signalGreen = new THREE.MeshBasicMaterial({ color: 0x4effa1 });
  const signalCyan = new THREE.MeshBasicMaterial({ color: 0x4ce8ff });
  const woodFenceMat = new THREE.MeshStandardMaterial({ color: 0x6b4c38, roughness: 0.9 });
  const lampPostMat = new THREE.MeshStandardMaterial({ color: 0x2b394a, metalness: 0.5, roughness: 0.5 });
  const lampBulbMat = new THREE.MeshBasicMaterial({ color: 0xffe09a });

  const blinkLeftMats: THREE.MeshBasicMaterial[] = [];
  const blinkRightMats: THREE.MeshBasicMaterial[] = [];

  for (let st = 0; st < 5; st++) {
    const zTee = -st * 100 - 8;

    // Overhead signal gantry behind/between stations (at zTee + 16)
    const gantry = new THREE.Group();
    for (const s of [-1, 1]) {
      const leg = new THREE.Mesh(new THREE.BoxGeometry(0.65, 13.5, 0.65), steelMat);
      leg.position.set(s * 10.2, 6.75, 0);
      gantry.add(leg);
    }
    const crossbar = new THREE.Mesh(new THREE.BoxGeometry(21.4, 0.85, 0.7), steelMat);
    crossbar.position.set(0, 12.8, 0);
    gantry.add(crossbar);
    for (const sx of [-3.5, 0, 3.5]) {
      const box = new THREE.Mesh(new THREE.BoxGeometry(0.9, 1.5, 0.55), steelMat);
      box.position.set(sx, 11.7, 0);
      const sig = new THREE.Mesh(
        new THREE.SphereGeometry(0.24, 10, 8),
        sx === 0 ? signalCyan : signalGreen,
      );
      sig.position.set(sx, 11.7, 0.3);
      gantry.add(box, sig);
    }
    gantry.position.set(0, 0, zTee + 16);
    group.add(gantry);

    // Charming Nordic Falu-red station house + signal tower (alternating sides)
    const side = st % 2 === 0 ? -1 : 1;
    const station = new THREE.Group();
    const platform = new THREE.Mesh(
      new THREE.BoxGeometry(6.5, 0.45, 16),
      new THREE.MeshStandardMaterial({ color: 0x5c6773, roughness: 0.9 }),
    );
    platform.position.set(side * 11.8, 0.22, 0);
    const house = new THREE.Mesh(new THREE.BoxGeometry(5.6, 3.8, 8.8), redTimber);
    house.position.set(side * 14.5, 2.35, -0.5);
    const roof = new THREE.Mesh(new THREE.ConeGeometry(5.6, 2.5, 4), roofMat);
    roof.rotation.y = Math.PI / 4;
    roof.scale.set(1.0, 1.0, 1.45);
    roof.position.set(side * 14.5, 5.45, -0.5);
    station.add(platform, house, roof);

    // Glowing station windows facing the tracks
    for (const wz of [-3.1, -0.5, 2.1]) {
      const frame = new THREE.Mesh(new THREE.BoxGeometry(0.18, 1.25, 1.35), trimMat);
      frame.position.set(side * 11.68, 2.45, wz);
      const pane = new THREE.Mesh(new THREE.BoxGeometry(0.22, 1.0, 1.1), warmWinMat);
      pane.position.set(side * 11.64, 2.45, wz);
      station.add(frame, pane);
    }

    // Signal tower beside the station house
    const towerBase = new THREE.Mesh(new THREE.BoxGeometry(2.6, 6.2, 2.6), redTimber);
    towerBase.position.set(side * 14.2, 3.1, 6.4);
    const towerCab = new THREE.Mesh(new THREE.BoxGeometry(3.1, 2.0, 3.1), trimMat);
    towerCab.position.set(side * 14.2, 7.1, 6.4);
    const towerWin = new THREE.Mesh(new THREE.BoxGeometry(3.18, 1.15, 2.4), warmWinMat);
    towerWin.position.set(side * 14.2, 7.15, 6.4);
    const towerRoof = new THREE.Mesh(new THREE.ConeGeometry(2.6, 1.8, 4), roofMat);
    towerRoof.rotation.y = Math.PI / 4;
    towerRoof.position.set(side * 14.2, 9.0, 6.4);
    const beacon = new THREE.Mesh(new THREE.SphereGeometry(0.32, 10, 8), signalCyan);
    beacon.position.set(side * 14.2, 10.1, 6.4);
    station.add(towerBase, towerCab, towerWin, towerRoof, beacon);

    station.position.set(0, 0, zTee + 4.5);
    group.add(station);

    // Blinking railroad crossing posts on both sides just ahead of the tee
    const leftBlinkMat = new THREE.MeshBasicMaterial({ color: 0xff3b3b });
    const rightBlinkMat = new THREE.MeshBasicMaterial({ color: 0x551414 });
    blinkLeftMats.push(leftBlinkMat);
    blinkRightMats.push(rightBlinkMat);

    for (const cs of [-1, 1]) {
      const crossing = new THREE.Group();
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.14, 4.4, 8), trimMat);
      post.position.y = 2.2;
      const band = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.13, 0.65, 8), redTimber);
      band.position.y = 1.6;
      const crossA = new THREE.Mesh(new THREE.BoxGeometry(1.65, 0.22, 0.1), trimMat);
      crossA.position.set(0, 3.65, 0.1);
      crossA.rotation.z = 0.62;
      const crossB = new THREE.Mesh(new THREE.BoxGeometry(1.65, 0.22, 0.1), trimMat);
      crossB.position.set(0, 3.65, 0.1);
      crossB.rotation.z = -0.62;
      const lightBar = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.16, 0.16), lampPostMat);
      lightBar.position.set(0, 2.85, 0.12);
      const lampL = new THREE.Mesh(new THREE.SphereGeometry(0.18, 10, 8), leftBlinkMat);
      lampL.position.set(-0.4, 2.85, 0.22);
      const lampR = new THREE.Mesh(new THREE.SphereGeometry(0.18, 10, 8), rightBlinkMat);
      lampR.position.set(0.4, 2.85, 0.22);
      crossing.add(post, band, crossA, crossB, lightBar, lampL, lampR);
      crossing.position.set(cs * 6.6, 0, zTee - 1.3);
      group.add(crossing);
    }

    // Wooden fence rails flanking the tee meadow
    for (const fs of [-1, 1]) {
      for (let seg = 0; seg < 4; seg++) {
        const fx = fs * (10.5 + seg * 3.8);
        const fz = zTee + 9.5 - seg * 0.6;
        const post = new THREE.Mesh(new THREE.BoxGeometry(0.18, 1.15, 0.18), woodFenceMat);
        post.position.set(fx, 0.58, fz);
        group.add(post);
        if (seg < 3) {
          for (const ry of [0.42, 0.88]) {
            const rail = new THREE.Mesh(new THREE.BoxGeometry(3.9, 0.11, 0.08), woodFenceMat);
            rail.position.set(fx + fs * 1.9, ry, fz - 0.3);
            rail.rotation.y = fs * 0.15;
            group.add(rail);
          }
        }
      }
    }
  }

  // Warm lamp poles along the railway flanks (instanced posts + glowing lanterns)
  const lampCoords: { x: number; z: number }[] = [];
  for (let z = 14; z >= -490; z -= 26) {
    lampCoords.push({ x: -9.4, z }, { x: 9.4, z });
  }
  const lampPosts = new THREE.InstancedMesh(
    new THREE.CylinderGeometry(0.09, 0.13, 5.2, 6),
    lampPostMat,
    lampCoords.length,
  );
  const lampBulbs = new THREE.InstancedMesh(
    new THREE.SphereGeometry(0.26, 10, 8),
    lampBulbMat,
    lampCoords.length,
  );
  lampCoords.forEach((l, i) => {
    dummy.position.set(l.x, 2.6, l.z);
    dummy.rotation.set(0, 0, 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    lampPosts.setMatrixAt(i, dummy.matrix);

    dummy.position.set(l.x + (l.x < 0 ? 0.45 : -0.45), 5.25, l.z);
    dummy.updateMatrix();
    lampBulbs.setMatrixAt(i, dummy.matrix);
  });
  lampPosts.instanceMatrix.needsUpdate = true;
  lampBulbs.instanceMatrix.needsUpdate = true;
  group.add(lampPosts, lampBulbs);

  // 8. Stylized Floating Clouds & Glowing Moon
  const cloudGroup = new THREE.Group();
  const cloudMat = new THREE.MeshStandardMaterial({
    color: 0xd4e8fc,
    emissive: 0x5d89b5,
    emissiveIntensity: 0.78,
    roughness: 0.95,
    flatShading: true,
  });
  const cloudSpecs: { x: number; y: number; z: number; sx: number; sy: number; sz: number; speed: number }[] = [];
  for (let i = 0; i < 42; i++) {
    cloudSpecs.push({
      x: (rng() - 0.5) * 320,
      y: 44 + rng() * 28,
      z: 20 - rng() * 580,
      sx: 12 + rng() * 18,
      sy: 3.2 + rng() * 3.4,
      sz: 8 + rng() * 10,
      speed: 0.4 + rng() * 0.7,
    });
  }
  const clouds = new THREE.InstancedMesh(
    new THREE.DodecahedronGeometry(1, 1),
    cloudMat,
    cloudSpecs.length,
  );
  const syncClouds = (time: number) => {
    cloudSpecs.forEach((c, i) => {
      const driftX = ((c.x + time * c.speed + 180) % 360) - 180;
      dummy.position.set(driftX, c.y, c.z);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(c.sx, c.sy, c.sz);
      dummy.updateMatrix();
      clouds.setMatrixAt(i, dummy.matrix);
    });
    clouds.instanceMatrix.needsUpdate = true;
  };
  syncClouds(0);
  cloudGroup.add(clouds);
  group.add(cloudGroup);

  // Luminous moon high in the twilight sky
  const moonMesh = new THREE.Mesh(
    new THREE.SphereGeometry(14, 24, 18),
    new THREE.MeshBasicMaterial({ color: 0xe8f4ff }),
  );
  moonMesh.position.set(-85, 118, -340);
  group.add(moonMesh);

  let clock = 0;
  const update = (dt: number) => {
    clock += dt;
    const phaseA = Math.sin(clock * 6.2) >= 0;
    const onColor = 0xff3b3b;
    const offColor = 0x451212;
    for (let i = 0; i < blinkLeftMats.length; i++) {
      blinkLeftMats[i].color.setHex(phaseA ? onColor : offColor);
      blinkRightMats[i].color.setHex(phaseA ? offColor : onColor);
    }
    syncClouds(clock);
  };

  return { group, update };
}

/**
 * Lightweight shared scenic horizon backdrop for Robotfältet and Zombietåget:
 * adds layered alpine mountain silhouettes, pine clusters, and clouds around an arena
 * without interfering with gameplay geometry.
 */
export function addHorizonBackdrop(
  scene: THREE.Scene,
  opts: {
    centerZ: number;
    innerRadius: number;
    mountainColor: number;
    snowColor: number;
    pineColor: number;
    cloudColor: number;
  },
): void {
  const rng = makeRng(Math.abs(Math.round(opts.centerZ * 17)) + 1337);
  const dummy = new THREE.Object3D();

  // Mountain ring
  const mtnCount = 26;
  const mtnMesh = new THREE.InstancedMesh(
    new THREE.ConeGeometry(1, 1, 7),
    new THREE.MeshStandardMaterial({ color: opts.mountainColor, roughness: 0.92, flatShading: true }),
    mtnCount,
  );
  const snowMesh = new THREE.InstancedMesh(
    new THREE.ConeGeometry(0.35, 0.34, 7),
    new THREE.MeshStandardMaterial({ color: opts.snowColor, roughness: 0.78, flatShading: true }),
    mtnCount,
  );
  for (let i = 0; i < mtnCount; i++) {
    const angle = (i / mtnCount) * Math.PI * 2 + (rng() - 0.5) * 0.14;
    const dist = opts.innerRadius + 32 + rng() * 34;
    const h = 30 + rng() * 34;
    const r = 20 + rng() * 18;
    const x = Math.cos(angle) * dist;
    const z = opts.centerZ + Math.sin(angle) * dist;

    dummy.position.set(x, h * 0.48, z);
    dummy.rotation.set(0, rng() * Math.PI * 2, 0);
    dummy.scale.set(r, h, r);
    dummy.updateMatrix();
    mtnMesh.setMatrixAt(i, dummy.matrix);

    dummy.position.set(x, h * 0.81, z);
    dummy.updateMatrix();
    snowMesh.setMatrixAt(i, dummy.matrix);
  }
  mtnMesh.instanceMatrix.needsUpdate = true;
  snowMesh.instanceMatrix.needsUpdate = true;
  scene.add(mtnMesh, snowMesh);

  // Pine clusters around the outer perimeter
  const pineCount = 90;
  const pineTrunks = new THREE.InstancedMesh(
    new THREE.CylinderGeometry(0.16, 0.24, 1.8, 6),
    new THREE.MeshStandardMaterial({ color: 0x3f2d24, roughness: 0.95 }),
    pineCount,
  );
  const pineCrowns = new THREE.InstancedMesh(
    new THREE.ConeGeometry(1.5, 4.2, 7),
    new THREE.MeshStandardMaterial({ color: opts.pineColor, roughness: 0.88, flatShading: true }),
    pineCount,
  );
  for (let i = 0; i < pineCount; i++) {
    const angle = (i / pineCount) * Math.PI * 2 + (rng() - 0.5) * 0.08;
    const dist = opts.innerRadius + 4 + rng() * 24;
    const s = 0.85 + rng() * 0.85;
    const x = Math.cos(angle) * dist;
    const z = opts.centerZ + Math.sin(angle) * dist;

    dummy.position.set(x, 0.9 * s, z);
    dummy.rotation.set(0, rng() * Math.PI * 2, 0);
    dummy.scale.setScalar(s);
    dummy.updateMatrix();
    pineTrunks.setMatrixAt(i, dummy.matrix);

    dummy.position.set(x, 3.4 * s, z);
    dummy.updateMatrix();
    pineCrowns.setMatrixAt(i, dummy.matrix);
  }
  pineTrunks.instanceMatrix.needsUpdate = true;
  pineCrowns.instanceMatrix.needsUpdate = true;
  scene.add(pineTrunks, pineCrowns);

  // Floating clouds
  const cloudCount = 16;
  const clouds = new THREE.InstancedMesh(
    new THREE.DodecahedronGeometry(1, 1),
    new THREE.MeshStandardMaterial({
      color: opts.cloudColor,
      emissive: opts.mountainColor,
      emissiveIntensity: 0.35,
      roughness: 0.95,
      flatShading: true,
    }),
    cloudCount,
  );
  for (let i = 0; i < cloudCount; i++) {
    const angle = (i / cloudCount) * Math.PI * 2;
    const dist = opts.innerRadius + 15 + rng() * 55;
    dummy.position.set(
      Math.cos(angle) * dist,
      34 + rng() * 18,
      opts.centerZ + Math.sin(angle) * dist,
    );
    dummy.rotation.set(0, 0, 0);
    dummy.scale.set(10 + rng() * 12, 2.8 + rng() * 2.4, 7 + rng() * 7);
    dummy.updateMatrix();
    clouds.setMatrixAt(i, dummy.matrix);
  }
  clouds.instanceMatrix.needsUpdate = true;
  scene.add(clouds);
}

