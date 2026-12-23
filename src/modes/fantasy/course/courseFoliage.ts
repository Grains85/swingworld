import * as THREE from "three";
import type { CourseField } from "./courseTerrain";
import type { CourseFeatureSpec, CourseThemeId, SignatureLandmarkKind } from "./courseTypes";

export type BuiltCourseFeature = {
  spec: CourseFeatureSpec;
  group: THREE.Group;
  worldPos: THREE.Vector3;
  radius: number;
  triggered: boolean;
  hitCooldown: number;
  update(t: number): void;
};

export type BuiltCourseFoliage = {
  group: THREE.Group;
  features: BuiltCourseFeature[];
  update(t: number): void;
  dispose(): void;
};

/** Deterministic fast PRNG. */
function makeRng(seed: number): () => number {
  let s = Math.max(1, Math.floor(seed * 9973) % 2147483647);
  return () => {
    s = (s * 16807) % 2147483647;
    return s / 2147483647;
  };
}

/**
 * Builds dense, high-FPS AAA instanced organic trees, ground tufts/boulders,
 * dramatic distant landmarks, and sculpted interactive fantasy course features.
 */
export function buildCourseFoliage(field: CourseField): BuiltCourseFoliage {
  const { hole, theme, bounds } = field;
  const group = new THREE.Group();
  const disposables: { dispose(): void }[] = [];
  const updaters: ((t: number) => void)[] = [];
  const features: BuiltCourseFeature[] = [];
  const rng = makeRng(hole.holeNumber * 31 + theme.charCodeAt(0) * 7);

  // -------------------------------------------------------------------------
  // 1. Instanced Organic Trees & Environment Framing (180–220 per hole!)
  // -------------------------------------------------------------------------
  const treePositions: { x: number; y: number; z: number; scale: number; rotY: number; lean: number; tint: number }[] = [];
  const targetTrees = theme === "space-hop" ? 68 : 210;
  const teeX = hole.teePos[0];
  const teeZ = hole.teePos[1];

  for (let attempt = 0; attempt < targetTrees * 8 && treePositions.length < targetTrees; attempt++) {
    const x = bounds.minX + 10 + rng() * (bounds.maxX - bounds.minX - 20);
    const z = bounds.minZ + 12 + rng() * (bounds.maxZ - bounds.minZ - 24);
    const surf = field.sampleSurface(x, z);
    if (surf !== "rough") continue;

    // Keep clear sightline immediately around tee box
    const distFromTee = Math.hypot(x - teeX, z - teeZ);
    if (distFromTee < 16) continue;

    // Keep clear margin from fairway edge so trees frame nicely without blocking shots
    const cl = field.closestOnCenterline(x, z);
    if (cl.dist < hole.fairwayWidth * 0.5 + 3.2) continue;
    if (field.greenNormDist(x, z) < 1.38) continue;

    const y = field.sampleHeight(x, z);
    if (y < field.waterLevel + 0.55) continue;

    treePositions.push({
      x,
      y,
      z,
      scale: 0.78 + rng() * 0.78,
      rotY: rng() * Math.PI * 2,
      lean: (rng() - 0.5) * 0.16,
      tint: rng(),
    });
  }

  if (theme === "dino-safari" || theme === "pirate-island") {
    buildInstancedTropicalPalms(group, treePositions, theme, disposables);
  } else if (theme === "space-hop") {
    buildInstancedLunarPylonsAndSpires(group, treePositions, field, disposables);
  } else {
    buildInstancedOrganicCanopyTrees(group, treePositions, theme, disposables);
  }

  // -------------------------------------------------------------------------
  // 2. Instanced Ground Details: Boulders, Grass Tufts & Wildflowers
  // -------------------------------------------------------------------------
  buildInstancedGroundDetails(group, field, rng, disposables);

  // -------------------------------------------------------------------------
  // 3. Signature Distant Landmark (Castle, Volcano, Galleon, Lighthouse, Saturn, Alpine Peaks)
  // -------------------------------------------------------------------------
  const landmark = hole.signatureLandmark ?? defaultLandmarkForTheme(theme, hole.holeNumber);
  buildSignatureLandmark(group, field, landmark, disposables, updaters);

  // -------------------------------------------------------------------------
  // 4. Floating Atmosphere (Fireflies in Magic, Starfield in Space, Petals in Candy)
  // -------------------------------------------------------------------------
  if (theme === "magic-golf" || theme === "space-hop" || theme === "candy-land") {
    buildAmbientParticles(group, field, theme, rng, disposables, updaters);
  }

  // -------------------------------------------------------------------------
  // 5. World-Specific Interactive Course Features (Sculpted, Organic, Zero Toy Primitives)
  // -------------------------------------------------------------------------
  for (const spec of hole.features) {
    const built = buildCourseFeature(spec, field, disposables);
    group.add(built.group);
    features.push(built);
  }

  return {
    group,
    features,
    update(t: number) {
      for (const fn of updaters) fn(t);
      for (const f of features) f.update(t);
    },
    dispose() {
      for (const d of disposables) d.dispose();
    },
  };
}

function defaultLandmarkForTheme(theme: CourseThemeId, holeNumber: number): SignatureLandmarkKind {
  if (theme === "magic-golf") return holeNumber % 3 === 0 ? "windmill" : "castle";
  if (theme === "dino-safari") return holeNumber % 4 === 0 ? "waterfall" : "volcano";
  if (theme === "pirate-island") return holeNumber % 2 === 0 ? "lighthouse" : "galleon";
  if (theme === "space-hop") return "saturn-dome";
  return "cream-peaks";
}

// ---------------------------------------------------------------------------
// Instanced Multi-Tier Organic Canopy Trees (Magic Golf & Candy Land)
// ---------------------------------------------------------------------------

function buildInstancedOrganicCanopyTrees(
  parent: THREE.Group,
  trees: { x: number; y: number; z: number; scale: number; rotY: number; lean: number; tint: number }[],
  theme: CourseThemeId,
  disposables: { dispose(): void }[],
): void {
  if (trees.length === 0) return;

  const trunkGeo = new THREE.CylinderGeometry(0.24, 0.48, 4.4, 8);
  trunkGeo.translate(0, 2.2, 0);
  const trunkMat = new THREE.MeshStandardMaterial({
    color: theme === "candy-land" ? 0x7c4a32 : 0x563925,
    roughness: 0.9,
  });

  // 3 overlapping organic irregular foliage crown clusters per tree!
  const crownGeo = new THREE.SphereGeometry(2.15, 14, 10);
  // Subtle organic displacement so canopies look like sculpted foliage, never smooth spheres
  const cpos = crownGeo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < cpos.count; i++) {
    const vx = cpos.getX(i);
    const vy = cpos.getY(i);
    const vz = cpos.getZ(i);
    const n = 1 + 0.16 * Math.sin(vx * 2.1 + vy * 1.7) * Math.cos(vz * 2.3);
    cpos.setXYZ(i, vx * n, vy * n * 0.82, vz * n);
  }
  crownGeo.computeVertexNormals();

  const crownMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 0.82,
    metalness: 0.02,
  });
  disposables.push(trunkGeo, trunkMat, crownGeo, crownMat);

  const trunkInst = new THREE.InstancedMesh(trunkGeo, trunkMat, trees.length);
  trunkInst.castShadow = true;
  trunkInst.receiveShadow = true;

  const crownCount = trees.length * 3;
  const crownInst = new THREE.InstancedMesh(crownGeo, crownMat, crownCount);
  crownInst.castShadow = true;
  crownInst.receiveShadow = true;

  const dummy = new THREE.Object3D();
  const color = new THREE.Color();

  const magicColors = [0x226b2a, 0x2d8234, 0x3b943a, 0x1e5c26, 0x52a341, 0xf4a6c8]; // emerald oaks + cherry blossom accents
  const candyColors = [0x389c62, 0x4bb574, 0x7bd39a, 0xf7a8c9, 0xfbcfe8, 0xa7f3d0]; // lush pastel-mint & blossom Augusta trees

  const palette = theme === "candy-land" ? candyColors : magicColors;

  let cIdx = 0;
  for (let i = 0; i < trees.length; i++) {
    const t = trees[i];
    dummy.position.set(t.x, t.y - 0.2, t.z);
    dummy.rotation.set(t.lean, t.rotY, t.lean * 0.6);
    dummy.scale.setScalar(t.scale);
    dummy.updateMatrix();
    trunkInst.setMatrixAt(i, dummy.matrix);

    const baseHex = palette[Math.floor(t.tint * palette.length) % palette.length];
    const offsets: [number, number, number, number][] = [
      [0, 5.2, 0, 1.15],
      [1.2, 4.1, 0.7, 0.86],
      [-1.15, 4.3, -0.8, 0.82],
    ];
    for (const [ox, oy, oz, sc] of offsets) {
      const cosR = Math.cos(t.rotY);
      const sinR = Math.sin(t.rotY);
      dummy.position.set(
        t.x + (ox * cosR - oz * sinR) * t.scale,
        t.y + oy * t.scale,
        t.z + (ox * sinR + oz * cosR) * t.scale,
      );
      dummy.rotation.set(0, t.rotY + cIdx * 0.7, 0);
      dummy.scale.setScalar(t.scale * sc);
      dummy.updateMatrix();
      crownInst.setMatrixAt(cIdx, dummy.matrix);

      color.setHex(baseHex).offsetHSL((t.tint - 0.5) * 0.03, 0, (sc - 0.9) * 0.08);
      crownInst.setColorAt(cIdx, color);
      cIdx++;
    }
  }

  trunkInst.instanceMatrix.needsUpdate = true;
  crownInst.instanceMatrix.needsUpdate = true;
  if (crownInst.instanceColor) crownInst.instanceColor.needsUpdate = true;
  parent.add(trunkInst, crownInst);
}

// ---------------------------------------------------------------------------
// Instanced Curved Tropical Palms (Dino-Safari & Pirate Island)
// ---------------------------------------------------------------------------

function buildInstancedTropicalPalms(
  parent: THREE.Group,
  trees: { x: number; y: number; z: number; scale: number; rotY: number; lean: number; tint: number }[],
  theme: CourseThemeId,
  disposables: { dispose(): void }[],
): void {
  if (trees.length === 0) return;

  // Curved tapered palm trunk via TubeGeometry
  const curve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0, 0),
    new THREE.Vector3(0.45, 2.4, 0.15),
    new THREE.Vector3(1.15, 4.9, 0.25),
    new THREE.Vector3(1.6, 6.8, 0.2),
  ]);
  const trunkGeo = new THREE.TubeGeometry(curve, 10, 0.24, 7, false);
  const trunkMat = new THREE.MeshStandardMaterial({
    color: theme === "pirate-island" ? 0x7c5b3e : 0x5c422c,
    roughness: 0.92,
  });

  // Real arching outward-drooping tropical palm frond (extends along +Z, curves gracefully down!)
  const frondGeo = new THREE.PlaneGeometry(1.15, 4.4, 2, 8);
  frondGeo.rotateX(-Math.PI / 2); // now lies flat in XZ with length along -Z..+Z
  frondGeo.translate(0, 0, 2.2);  // pivot at stem (0,0,0), extends outward to z = +4.4
  const fp = frondGeo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < fp.count; i++) {
    const fx = fp.getX(i);
    const fz = fp.getZ(i);
    const u = Math.max(0, Math.min(1, fz / 4.4));
    // Graceful upward lift near crown, then sweeping outward and drooping downward at tip!
    const widthScale = Math.sin(Math.pow(u, 0.72) * Math.PI) * 1.15 + 0.08;
    const archY = Math.sin(u * Math.PI * 0.78) * 1.05 - u * u * 1.75;
    const vFold = Math.abs(fx) * widthScale * 0.24;
    fp.setXYZ(i, fx * widthScale, archY - vFold, fz);
  }
  frondGeo.computeVertexNormals();

  const frondMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    side: THREE.DoubleSide,
    roughness: 0.72,
  });
  disposables.push(trunkGeo, trunkMat, frondGeo, frondMat);

  const trunkInst = new THREE.InstancedMesh(trunkGeo, trunkMat, trees.length);
  trunkInst.castShadow = true;
  trunkInst.receiveShadow = true;

  const frondsPerPalm = 8;
  const frondInst = new THREE.InstancedMesh(frondGeo, frondMat, trees.length * frondsPerPalm);
  frondInst.castShadow = true;

  const dummy = new THREE.Object3D();
  const color = new THREE.Color();
  const palmGreens = theme === "pirate-island" ? [0x2e8b3c, 0x3da147, 0x4fb34e] : [0x216b2c, 0x2a7d32, 0x368f38];

  let fIdx = 0;
  for (let i = 0; i < trees.length; i++) {
    const t = trees[i];
    dummy.position.set(t.x, t.y - 0.25, t.z);
    dummy.rotation.set(0, t.rotY, 0);
    dummy.scale.setScalar(t.scale);
    dummy.updateMatrix();
    trunkInst.setMatrixAt(i, dummy.matrix);

    const cosR = Math.cos(t.rotY);
    const sinR = Math.sin(t.rotY);
    const topX = t.x + (1.6 * cosR + 0.2 * sinR) * t.scale;
    const topY = t.y + 6.65 * t.scale;
    const topZ = t.z + (-1.6 * sinR + 0.2 * cosR) * t.scale;

    const hex = palmGreens[Math.floor(t.tint * palmGreens.length) % palmGreens.length];
    for (let k = 0; k < frondsPerPalm; k++) {
      const ang = t.rotY + (k / frondsPerPalm) * Math.PI * 2 + (t.tint - 0.5) * 0.4;
      dummy.position.set(topX, topY, topZ);
      dummy.rotation.set(-0.18 + (k % 2) * 0.22, ang, 0);
      dummy.scale.setScalar(t.scale * (0.9 + (k % 3) * 0.1));
      dummy.updateMatrix();
      frondInst.setMatrixAt(fIdx, dummy.matrix);
      color.setHex(hex).offsetHSL(0, 0, ((k % 3) - 1) * 0.04);
      frondInst.setColorAt(fIdx, color);
      fIdx++;
    }
  }

  trunkInst.instanceMatrix.needsUpdate = true;
  frondInst.instanceMatrix.needsUpdate = true;
  if (frondInst.instanceColor) frondInst.instanceColor.needsUpdate = true;
  parent.add(trunkInst, frondInst);
}

// ---------------------------------------------------------------------------
// Instanced Lunar Rock Spires & Glowing Fairway Guide Pylons (Space Hop)
// ---------------------------------------------------------------------------

function buildInstancedLunarPylonsAndSpires(
  parent: THREE.Group,
  spots: { x: number; y: number; z: number; scale: number; rotY: number; lean: number; tint: number }[],
  field: CourseField,
  disposables: { dispose(): void }[],
): void {
  // Sculpted jagged lunar basalt spires in rough
  if (spots.length > 0) {
    const spireGeo = new THREE.IcosahedronGeometry(1.85, 2);
    const sp = spireGeo.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < sp.count; i++) {
      const vx = sp.getX(i);
      const vy = sp.getY(i);
      const vz = sp.getZ(i);
      const tall = vy > 0 ? 1.85 : 0.7;
      sp.setXYZ(i, vx * 0.85, vy * tall, vz * 0.85);
    }
    spireGeo.computeVertexNormals();
    const spireMat = new THREE.MeshStandardMaterial({
      color: 0x3b4261,
      roughness: 0.85,
      metalness: 0.22,
    });
    disposables.push(spireGeo, spireMat);

    const spireInst = new THREE.InstancedMesh(spireGeo, spireMat, spots.length);
    spireInst.castShadow = true;
    spireInst.receiveShadow = true;
    const dummy = new THREE.Object3D();
    for (let i = 0; i < spots.length; i++) {
      const s = spots[i];
      dummy.position.set(s.x, s.y + 0.5, s.z);
      dummy.rotation.set(s.lean, s.rotY, s.lean * 0.5);
      dummy.scale.set(s.scale, s.scale * (0.9 + s.tint * 1.1), s.scale);
      dummy.updateMatrix();
      spireInst.setMatrixAt(i, dummy.matrix);
    }
    spireInst.instanceMatrix.needsUpdate = true;
    parent.add(spireInst);
  }

  // Sleek glowing perimeter fairway beacons lining the bio-turf corridor
  const pylonGeo = new THREE.CylinderGeometry(0.12, 0.2, 1.5, 8);
  pylonGeo.translate(0, 0.75, 0);
  const beaconGeo = new THREE.SphereGeometry(0.18, 10, 8);
  const pylonMat = new THREE.MeshStandardMaterial({ color: 0x475569, metalness: 0.75, roughness: 0.25 });
  const beaconMat = new THREE.MeshStandardMaterial({
    color: 0x38bdf8,
    emissive: 0x38bdf8,
    emissiveIntensity: 1.4,
    roughness: 0.2,
  });
  disposables.push(pylonGeo, beaconGeo, pylonMat, beaconMat);

  const step = 4;
  const halfFw = field.hole.fairwayWidth * 0.5 + 1.4;
  const pylonPts: [number, number, number][] = [];
  for (let i = 3; i < field.samples.length - 2; i += step) {
    const s = field.samples[i];
    const nx = -s.tz;
    const nz = s.tx;
    for (const side of [-1, 1]) {
      const px = s.x + nx * halfFw * side;
      const pz = s.z + nz * halfFw * side;
      const py = field.sampleHeight(px, pz);
      if (py > field.waterLevel + 0.3) pylonPts.push([px, py, pz]);
    }
  }
  if (pylonPts.length > 0) {
    const pInst = new THREE.InstancedMesh(pylonGeo, pylonMat, pylonPts.length);
    const bInst = new THREE.InstancedMesh(beaconGeo, beaconMat, pylonPts.length);
    const dummy = new THREE.Object3D();
    for (let i = 0; i < pylonPts.length; i++) {
      const [px, py, pz] = pylonPts[i];
      dummy.position.set(px, py, pz);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.setScalar(1);
      dummy.updateMatrix();
      pInst.setMatrixAt(i, dummy.matrix);
      dummy.position.set(px, py + 1.58, pz);
      dummy.updateMatrix();
      bInst.setMatrixAt(i, dummy.matrix);
    }
    pInst.instanceMatrix.needsUpdate = true;
    bInst.instanceMatrix.needsUpdate = true;
    parent.add(pInst, bInst);
  }
}

// ---------------------------------------------------------------------------
// Instanced Ground Detail: Boulders, Grass Tufts, Ferns & Wildflowers
// ---------------------------------------------------------------------------

function buildInstancedGroundDetails(
  parent: THREE.Group,
  field: CourseField,
  rng: () => number,
  disposables: { dispose(): void }[],
): void {
  const { bounds, theme, hole } = field;

  // 1. Sculpted mossy/coastal/lunar boulders along rough & water edges
  const rockGeo = new THREE.DodecahedronGeometry(0.95, 1);
  const rockMat = new THREE.MeshStandardMaterial({
    color: theme === "candy-land" ? 0xd9a679 : theme === "space-hop" ? 0x4b5575 : 0x6b7280,
    roughness: 0.88,
    metalness: theme === "space-hop" ? 0.25 : 0.04,
  });
  disposables.push(rockGeo, rockMat);

  const rocks: [number, number, number, number, number][] = [];
  for (let i = 0; i < 420 && rocks.length < 95; i++) {
    const x = bounds.minX + 16 + rng() * (bounds.maxX - bounds.minX - 32);
    const z = bounds.minZ + 18 + rng() * (bounds.maxZ - bounds.minZ - 32);
    const surf = field.sampleSurface(x, z);
    if (surf !== "rough" && surf !== "cliff") continue;
    const cl = field.closestOnCenterline(x, z);
    if (cl.dist < hole.fairwayWidth * 0.5 + 1.8) continue;
    const y = field.sampleHeight(x, z);
    if (y < field.waterLevel - 0.1) continue;
    rocks.push([x, y, z, 0.55 + rng() * 1.4, rng() * Math.PI * 2]);
  }
  if (rocks.length > 0) {
    const rockInst = new THREE.InstancedMesh(rockGeo, rockMat, rocks.length);
    rockInst.castShadow = true;
    rockInst.receiveShadow = true;
    const dummy = new THREE.Object3D();
    for (let i = 0; i < rocks.length; i++) {
      const [x, y, z, sc, r] = rocks[i];
      dummy.position.set(x, y + sc * 0.22, z);
      dummy.rotation.set(r * 0.3, r, r * 0.2);
      dummy.scale.set(sc * 1.25, sc * 0.68, sc * 1.05);
      dummy.updateMatrix();
      rockInst.setMatrixAt(i, dummy.matrix);
    }
    rockInst.instanceMatrix.needsUpdate = true;
    parent.add(rockInst);
  }

  // 2. Wildflower / fern / grass tufts along rough borders (skip in Space Hop)
  if (theme !== "space-hop") {
    const tuftGeo = new THREE.SphereGeometry(0.42, 8, 6);
    tuftGeo.scale(1.1, 0.82, 1.05);
    tuftGeo.translate(0, 0.28, 0);
    const tuftMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.85 });
    disposables.push(tuftGeo, tuftMat);

    const tufts: [number, number, number, number, number][] = [];
    for (let i = 0; i < 650 && tufts.length < 220; i++) {
      const s = field.samples[Math.floor(rng() * field.samples.length)];
      const side = rng() < 0.5 ? -1 : 1;
      const offset = hole.fairwayWidth * 0.5 + 1.4 + rng() * 18;
      const x = s.x + (-s.tz) * offset * side + (rng() - 0.5) * 6;
      const z = s.z + s.tx * offset * side + (rng() - 0.5) * 6;
      if (field.sampleSurface(x, z) !== "rough") continue;
      const y = field.sampleHeight(x, z);
      if (y < field.waterLevel + 0.3) continue;
      tufts.push([x, y, z, 0.65 + rng() * 0.9, rng()]);
    }
    if (tufts.length > 0) {
      const tuftInst = new THREE.InstancedMesh(tuftGeo, tuftMat, tufts.length);
      const dummy = new THREE.Object3D();
      const color = new THREE.Color();
      const colors =
        theme === "candy-land"
          ? [0x2d8a56, 0x3da368, 0x4fb57a, 0xd98ab5]
          : theme === "magic-golf"
            ? [0x1f6327, 0x2c7a34, 0x3a8c3c, 0x4e9c44]
            : [0x246b2b, 0x328235, 0x43963f];
      for (let i = 0; i < tufts.length; i++) {
        const [x, y, z, sc, tint] = tufts[i];
        dummy.position.set(x, y - 0.05, z);
        dummy.rotation.set(0, tint * Math.PI * 2, 0);
        dummy.scale.set(sc * 1.2, sc, sc * 1.2);
        dummy.updateMatrix();
        tuftInst.setMatrixAt(i, dummy.matrix);
        color.setHex(colors[Math.floor(tint * colors.length) % colors.length]);
        tuftInst.setColorAt(i, color);
      }
      tuftInst.instanceMatrix.needsUpdate = true;
      if (tuftInst.instanceColor) tuftInst.instanceColor.needsUpdate = true;
      parent.add(tuftInst);
    }
  }
}

// ---------------------------------------------------------------------------
// Signature Distant Landmarks (Framing the Horizon like PGA Tour / Everybody's Golf)
// ---------------------------------------------------------------------------

function buildSignatureLandmark(
  parent: THREE.Group,
  field: CourseField,
  kind: SignatureLandmarkKind,
  disposables: { dispose(): void }[],
  updaters: ((t: number) => void)[],
): void {
  const gx = field.hole.greenPos[0];
  const gz = field.hole.greenPos[1];
  const side = field.hole.holeNumber % 2 === 0 ? 1 : -1;

  if (kind === "castle") {
    // Distant fairy-tale castle spires perched on the hill behind the green
    const g = new THREE.Group();
    const lx = gx + side * 34;
    const lz = gz - 56;
    const ly = Math.max(field.sampleHeight(lx, lz), field.hole.greenElevation + 4);
    g.position.set(lx, ly - 1, lz);

    const wallMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.72 });
    const roofMat = new THREE.MeshStandardMaterial({ color: 0x3b82f6, roughness: 0.42, metalness: 0.25 });
    const goldMat = new THREE.MeshStandardMaterial({ color: 0xfacc15, metalness: 0.75, roughness: 0.22 });
    disposables.push(wallMat, roofMat, goldMat);

    const keepGeo = new THREE.BoxGeometry(12, 11, 10);
    const keep = new THREE.Mesh(keepGeo, wallMat);
    keep.position.y = 5.5;
    keep.castShadow = true;
    g.add(keep);
    disposables.push(keepGeo);

    const towerGeo = new THREE.CylinderGeometry(2.1, 2.4, 16, 12);
    const spireGeo = new THREE.ConeGeometry(2.7, 7.5, 12);
    disposables.push(towerGeo, spireGeo);

    const towers: [number, number, number][] = [
      [-6, -4.5, 1.0],
      [6, -4.5, 1.0],
      [-6, 4.5, 0.92],
      [6, 4.5, 0.92],
      [0, 0, 1.38],
    ];
    for (const [tx, tz, sc] of towers) {
      const tMesh = new THREE.Mesh(towerGeo, wallMat);
      tMesh.position.set(tx, 8 * sc, tz);
      tMesh.scale.set(sc * 0.85, sc, sc * 0.85);
      tMesh.castShadow = true;
      const sMesh = new THREE.Mesh(spireGeo, roofMat);
      sMesh.position.set(tx, 16 * sc + 3.5 * sc, tz);
      sMesh.scale.setScalar(sc * 0.9);
      g.add(tMesh, sMesh);
    }
    parent.add(g);
  } else if (kind === "windmill") {
    const g = new THREE.Group();
    const lx = gx + side * 28;
    const lz = gz - 36;
    const ly = field.sampleHeight(lx, lz);
    g.position.set(lx, ly - 0.5, lz);
    g.rotation.y = -side * 0.45;

    const stoneMat = new THREE.MeshStandardMaterial({ color: 0xd6d3d1, roughness: 0.85 });
    const woodMat = new THREE.MeshStandardMaterial({ color: 0x7c4a26, roughness: 0.78 });
    const sailMat = new THREE.MeshStandardMaterial({ color: 0xfef3c7, roughness: 0.65, side: THREE.DoubleSide });
    const bodyGeo = new THREE.CylinderGeometry(2.2, 3.6, 13, 12);
    const capGeo = new THREE.ConeGeometry(2.8, 3.2, 12);
    const bladeGeo = new THREE.BoxGeometry(1.1, 7.2, 0.14);
    disposables.push(stoneMat, woodMat, sailMat, bodyGeo, capGeo, bladeGeo);

    const body = new THREE.Mesh(bodyGeo, stoneMat);
    body.position.y = 6.5;
    body.castShadow = true;
    const cap = new THREE.Mesh(capGeo, woodMat);
    cap.position.y = 14.5;
    const rotor = new THREE.Group();
    rotor.position.set(0, 11.2, 2.5);
    for (let i = 0; i < 4; i++) {
      const b = new THREE.Mesh(bladeGeo, sailMat);
      b.rotation.z = (i * Math.PI) / 2;
      b.position.set(Math.sin((i * Math.PI) / 2) * 3.6, Math.cos((i * Math.PI) / 2) * 3.6, 0);
      rotor.add(b);
    }
    g.add(body, cap, rotor);
    parent.add(g);
    updaters.push((t) => {
      rotor.rotation.z = t * 0.55;
    });
  } else if (kind === "volcano" || kind === "waterfall") {
    // Dramatic multi-layered smoking Jurassic volcano peak on the far horizon
    const g = new THREE.Group();
    const lx = gx + side * 42;
    const lz = gz - 78;
    g.position.set(lx, field.hole.greenElevation - 2, lz);

    const rockMat = new THREE.MeshStandardMaterial({ color: 0x3b3532, roughness: 0.94 });
    const lavaMat = new THREE.MeshStandardMaterial({
      color: 0xff5500,
      emissive: 0xff4500,
      emissiveIntensity: 1.8,
      roughness: 0.35,
    });
    const peakGeo = new THREE.CylinderGeometry(8.5, 38, 44, 18, 4);
    // Displace volcano flanks for organic craggy ridges
    const vp = peakGeo.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < vp.count; i++) {
      const vx = vp.getX(i);
      const vy = vp.getY(i);
      const vz = vp.getZ(i);
      const ang = Math.atan2(vz, vx);
      const ridge = 1 + 0.12 * Math.sin(ang * 5) + 0.07 * Math.cos(ang * 9 + vy * 0.15);
      vp.setXYZ(i, vx * ridge, vy, vz * ridge);
    }
    peakGeo.computeVertexNormals();
    const calderaGeo = new THREE.CircleGeometry(8.0, 16);
    calderaGeo.rotateX(-Math.PI / 2);
    const puffGeo = new THREE.IcosahedronGeometry(4.2, 1);
    const puffMat = new THREE.MeshStandardMaterial({
      color: 0xcbd5e1,
      transparent: true,
      opacity: 0.42,
      roughness: 1.0,
    });
    disposables.push(rockMat, lavaMat, peakGeo, calderaGeo, puffGeo, puffMat);

    const peak = new THREE.Mesh(peakGeo, rockMat);
    peak.position.y = 21;
    const caldera = new THREE.Mesh(calderaGeo, lavaMat);
    caldera.position.y = 42.6;
    g.add(peak, caldera);

    const puffs: THREE.Mesh[] = [];
    for (let i = 0; i < 6; i++) {
      const p = new THREE.Mesh(puffGeo, puffMat);
      p.position.set((i - 2.5) * 1.6, 45 + i * 4.5, (i % 2) * 1.8);
      g.add(p);
      puffs.push(p);
    }
    parent.add(g);
    updaters.push((t) => {
      for (let i = 0; i < puffs.length; i++) {
        const phase = (t * 0.16 + i / puffs.length) % 1;
        puffs[i].position.y = 44 + phase * 24;
        puffs[i].position.x = Math.sin(t * 0.5 + i) * 3.5 + phase * 10;
        puffs[i].scale.setScalar(0.85 + phase * 1.9);
      }
    });
  } else if (kind === "galleon") {
    // Detailed multi-mast wooden Pirate Galleon moored in the turquoise coastal bay!
    const g = new THREE.Group();
    const lx = gx + side * 48;
    const lz = gz - 28;
    g.position.set(lx, field.waterLevel + 0.2, lz);
    g.rotation.y = side > 0 ? -0.65 : 0.65;

    const hullMat = new THREE.MeshStandardMaterial({ color: 0x5c361d, roughness: 0.84 });
    const trimMat = new THREE.MeshStandardMaterial({ color: 0xd97706, roughness: 0.5, metalness: 0.35 });
    const sailMat = new THREE.MeshStandardMaterial({ color: 0xfef3c7, roughness: 0.65, side: THREE.DoubleSide });

    const hullGeo = new THREE.BoxGeometry(6.5, 4.2, 18.5);
    const sternGeo = new THREE.BoxGeometry(6.8, 3.4, 5.4);
    const mastGeo = new THREE.CylinderGeometry(0.22, 0.34, 17, 10);
    const sailGeo = new THREE.PlaneGeometry(7.2, 5.6, 6, 4);
    // Billow sails gently forward
    const sp = sailGeo.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < sp.count; i++) {
      const sy = sp.getY(i);
      const sx = sp.getX(i);
      sp.setZ(i, Math.cos((sy / 5.6) * Math.PI) * Math.cos((sx / 7.2) * Math.PI) * 1.15);
    }
    sailGeo.computeVertexNormals();
    disposables.push(hullMat, trimMat, sailMat, hullGeo, sternGeo, mastGeo, sailGeo);

    const hull = new THREE.Mesh(hullGeo, hullMat);
    hull.position.y = 1.6;
    hull.castShadow = true;
    const stern = new THREE.Mesh(sternGeo, hullMat);
    stern.position.set(0, 4.6, 6.2);
    const trim = new THREE.Mesh(new THREE.BoxGeometry(6.7, 0.45, 18.7), trimMat);
    trim.position.y = 3.6;
    disposables.push(trim.geometry);
    g.add(hull, stern, trim);

    for (const mz of [-4.5, 1.5, 6.2]) {
      const mast = new THREE.Mesh(mastGeo, hullMat);
      mast.position.set(0, 10.5, mz);
      const sail = new THREE.Mesh(sailGeo, sailMat);
      sail.position.set(0, 11.2, mz - 0.5);
      const sailTop = new THREE.Mesh(sailGeo, sailMat);
      sailTop.scale.setScalar(0.68);
      sailTop.position.set(0, 16.2, mz - 0.4);
      g.add(mast, sail, sailTop);
    }
    parent.add(g);
    updaters.push((t) => {
      g.rotation.z = Math.sin(t * 0.9) * 0.04;
      g.position.y = field.waterLevel + 0.2 + Math.sin(t * 1.2) * 0.22;
    });
  } else if (kind === "lighthouse") {
    const g = new THREE.Group();
    const lx = gx + side * 38;
    const lz = gz - 46;
    const ly = Math.max(field.sampleHeight(lx, lz), field.waterLevel + 1.5);
    g.position.set(lx, ly - 0.5, lz);

    const whiteMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.65 });
    const redMat = new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.55 });
    const lanternMat = new THREE.MeshStandardMaterial({
      color: 0xfef08a,
      emissive: 0xfacc15,
      emissiveIntensity: 2.2,
    });
    const baseGeo = new THREE.CylinderGeometry(2.0, 3.2, 16, 14);
    const bandGeo = new THREE.CylinderGeometry(2.45, 2.75, 3.8, 14);
    const lanternGeo = new THREE.CylinderGeometry(1.4, 1.4, 2.6, 12);
    const capGeo = new THREE.ConeGeometry(2.2, 2.4, 12);
    disposables.push(whiteMat, redMat, lanternMat, baseGeo, bandGeo, lanternGeo, capGeo);

    const base = new THREE.Mesh(baseGeo, whiteMat);
    base.position.y = 8;
    const band = new THREE.Mesh(bandGeo, redMat);
    band.position.y = 9;
    const lantern = new THREE.Mesh(lanternGeo, lanternMat);
    lantern.position.y = 17.2;
    const cap = new THREE.Mesh(capGeo, redMat);
    cap.position.y = 19.6;
    g.add(base, band, lantern, cap);
    parent.add(g);
  } else if (kind === "saturn-dome") {
    // Giant ringed Saturn rising above the lunar horizon + sleek sci-fi glass dome clubhouse
    const planetG = new THREE.Group();
    planetG.position.set(gx + side * 65, 58, gz - 140);
    planetG.rotation.z = 0.34;
    const pGeo = new THREE.SphereGeometry(22, 28, 22);
    const pMat = new THREE.MeshStandardMaterial({
      color: 0xe2b887,
      emissive: 0x432b17,
      emissiveIntensity: 0.35,
      roughness: 0.75,
    });
    const rGeo = new THREE.RingGeometry(27, 44, 48);
    rGeo.rotateX(Math.PI * 0.44);
    const rMat = new THREE.MeshStandardMaterial({
      color: 0xcbd5e1,
      emissive: 0x64748b,
      emissiveIntensity: 0.25,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.72,
    });
    disposables.push(pGeo, pMat, rGeo, rMat);
    planetG.add(new THREE.Mesh(pGeo, pMat), new THREE.Mesh(rGeo, rMat));
    parent.add(planetG);

    // Glass-dome lunar clubhouse near green
    const domeG = new THREE.Group();
    const dx = gx - side * 34;
    const dz = gz - 32;
    const dy = field.sampleHeight(dx, dz);
    domeG.position.set(dx, dy, dz);
    const dGeo = new THREE.SphereGeometry(7.5, 22, 14, 0, Math.PI * 2, 0, Math.PI * 0.5);
    const dMat = new THREE.MeshStandardMaterial({
      color: 0x38bdf8,
      emissive: 0x0284c7,
      emissiveIntensity: 0.35,
      roughness: 0.15,
      metalness: 0.6,
      transparent: true,
      opacity: 0.78,
    });
    const ringGeo = new THREE.TorusGeometry(7.5, 0.45, 10, 28);
    ringGeo.rotateX(Math.PI / 2);
    const ringMat = new THREE.MeshStandardMaterial({ color: 0x94a3b8, metalness: 0.8, roughness: 0.2 });
    disposables.push(dGeo, dMat, ringGeo, ringMat);
    domeG.add(new THREE.Mesh(dGeo, dMat), new THREE.Mesh(ringGeo, ringMat));
    parent.add(domeG);
  } else if (kind === "cream-peaks") {
    // Swirled whipped-cream & berry alpine mountain range framing the Candy Land horizon
    const range = new THREE.Group();
    const creamMat = new THREE.MeshStandardMaterial({ color: 0xe6d2dc, roughness: 0.94 });
    const berryMat = new THREE.MeshStandardMaterial({ color: 0xd975a6, roughness: 0.88 });
    const mtnGeo = new THREE.SphereGeometry(32, 20, 14, 0, Math.PI * 2, 0, Math.PI * 0.52);
    const mp = mtnGeo.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < mp.count; i++) {
      const vx = mp.getX(i);
      const vy = mp.getY(i);
      const vz = mp.getZ(i);
      const ang = Math.atan2(vz, vx) + vy * 0.04; // soft alpine swirl!
      const r = Math.hypot(vx, vz) * (1 + 0.1 * Math.sin(ang * 5));
      mp.setXYZ(i, Math.cos(ang) * r, vy, Math.sin(ang) * r);
    }
    mtnGeo.computeVertexNormals();
    const capGeo = new THREE.SphereGeometry(14, 16, 10, 0, Math.PI * 2, 0, Math.PI * 0.45);
    disposables.push(creamMat, berryMat, mtnGeo, capGeo);

    const peaks: [number, number, number][] = [
      [gx - 58, gz - 88, 1.15],
      [gx - 12, gz - 102, 1.38],
      [gx + 46, gz - 92, 1.05],
    ];
    for (const [px, pz, sc] of peaks) {
      const m = new THREE.Mesh(mtnGeo, creamMat);
      m.position.set(px, field.hole.greenElevation - 4, pz);
      m.scale.set(sc * 1.15, sc * 1.35, sc * 1.15);
      
      const cap = new THREE.Mesh(capGeo, berryMat);
      cap.position.set(px, field.hole.greenElevation + 27 * sc, pz);
      cap.scale.setScalar(sc * 0.9);
      range.add(m, cap);
    }
    parent.add(range);
  }
}

// ---------------------------------------------------------------------------
// Ambient Floating Particles (Fireflies, Starfield, Soft Petals)
// ---------------------------------------------------------------------------

function buildAmbientParticles(
  parent: THREE.Group,
  field: CourseField,
  theme: CourseThemeId,
  rng: () => number,
  disposables: { dispose(): void }[],
  updaters: ((t: number) => void)[],
): void {
  const count = theme === "space-hop" ? 260 : 75;
  const positions = new Float32Array(count * 3);
  const { bounds } = field;
  for (let i = 0; i < count; i++) {
    if (theme === "space-hop") {
      const ang = rng() * Math.PI * 2;
      const elev = 0.12 + rng() * 1.25;
      const rad = 180 + rng() * 120;
      positions[i * 3] = Math.cos(ang) * Math.cos(elev) * rad;
      positions[i * 3 + 1] = Math.sin(elev) * rad;
      positions[i * 3 + 2] = field.hole.greenPos[1] * 0.5 + Math.sin(ang) * Math.cos(elev) * rad;
    } else {
      const x = bounds.minX + 20 + rng() * (bounds.maxX - bounds.minX - 40);
      const z = bounds.minZ + 20 + rng() * (bounds.maxZ - bounds.minZ - 35);
      positions[i * 3] = x;
      positions[i * 3 + 1] = field.sampleHeight(x, z) + 1.4 + rng() * 6.5;
      positions[i * 3 + 2] = z;
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.BufferAttribute(positions, 3));
  const mat = new THREE.PointsMaterial({
    color: theme === "space-hop" ? 0xe0f2fe : theme === "candy-land" ? 0xf9a8d4 : 0xfef08a,
    size: theme === "space-hop" ? 1.4 : 0.42,
    transparent: true,
    opacity: theme === "space-hop" ? 0.9 : 0.78,
  });
  disposables.push(geo, mat);
  const pts = new THREE.Points(geo, mat);
  parent.add(pts);

  if (theme !== "space-hop") {
    updaters.push((t) => {
      pts.position.y = Math.sin(t * 1.1) * 0.45;
      pts.position.x = Math.cos(t * 0.65) * 0.55;
    });
  }
}

// ---------------------------------------------------------------------------
// Sculpted Interactive Fantasy Course Features (Organic, Detailed, Zero Primitives)
// ---------------------------------------------------------------------------

function buildCourseFeature(
  spec: CourseFeatureSpec,
  field: CourseField,
  disposables: { dispose(): void }[],
): BuiltCourseFeature {
  const groundY = field.sampleHeight(spec.x, spec.z);
  const wy = groundY + (spec.yOffset ?? 0);
  const g = new THREE.Group();
  g.position.set(spec.x, wy, spec.z);
  if (spec.rot) g.rotation.y = spec.rot;

  const radius = spec.radius ?? 2.6;
  let updateFn: (t: number) => void = () => {};

  if (spec.kind === "mushroom") {
    // Organic LatheGeometry ribbed fairy mushroom with glowing gills
    const stalkPts = [
      new THREE.Vector2(0.0, 0.0),
      new THREE.Vector2(0.72, 0.0),
      new THREE.Vector2(0.55, 0.7),
      new THREE.Vector2(0.46, 1.55),
      new THREE.Vector2(0.62, 2.0),
    ];
    const capPts = [
      new THREE.Vector2(0.0, 2.95),
      new THREE.Vector2(1.15, 2.82),
      new THREE.Vector2(2.05, 2.38),
      new THREE.Vector2(radius, 1.85),
      new THREE.Vector2(radius * 0.88, 1.72),
      new THREE.Vector2(0.55, 1.88),
    ];
    const stalkGeo = new THREE.LatheGeometry(stalkPts, 16);
    const capGeo = new THREE.LatheGeometry(capPts, 22);
    const stalkMat = new THREE.MeshStandardMaterial({ color: 0xfef3c7, roughness: 0.7 });
    const capColor = spec.color ? new THREE.Color(spec.color) : new THREE.Color(0xef4444);
    const capMat = new THREE.MeshStandardMaterial({
      color: capColor,
      emissive: capColor,
      emissiveIntensity: 0.14,
      roughness: 0.38,
    });
    const spotGeo = new THREE.SphereGeometry(0.24, 10, 8);
    const spotMat = new THREE.MeshStandardMaterial({ color: 0xfffbeb, roughness: 0.5 });
    disposables.push(stalkGeo, capGeo, stalkMat, capMat, spotGeo, spotMat);

    const stalk = new THREE.Mesh(stalkGeo, stalkMat);
    stalk.castShadow = true;
    const cap = new THREE.Mesh(capGeo, capMat);
    cap.castShadow = true;
    cap.receiveShadow = true;
    g.add(stalk, cap);

    for (let i = 0; i < 7; i++) {
      const ang = (i / 7) * Math.PI * 2;
      const r = radius * (i % 2 === 0 ? 0.55 : 0.78);
      const spot = new THREE.Mesh(spotGeo, spotMat);
      spot.position.set(Math.cos(ang) * r, i % 2 === 0 ? 2.66 : 2.32, Math.sin(ang) * r);
      spot.scale.set(1.15, 0.42, 1.15);
      g.add(spot);
    }
    updateFn = (t) => {
      g.scale.y = 1 + Math.sin(t * 2.4 + spec.x) * 0.03;
    };
  } else if (spec.kind === "rainbow") {
    // Shimmering multi-band rainbow arch boost zone
    const bands = [0xef4444, 0xf97316, 0xfacc15, 0x22c55e, 0x38bdf8, 0xa855f7];
    const w = spec.width ?? 6.5;
    for (let i = 0; i < bands.length; i++) {
      const r = w * 0.55 + i * 0.24;
      const geo = new THREE.TorusGeometry(r, 0.14, 8, 28, Math.PI);
      const mat = new THREE.MeshStandardMaterial({
        color: bands[i],
        emissive: bands[i],
        emissiveIntensity: 0.48,
        roughness: 0.25,
        transparent: true,
        opacity: 0.88,
      });
      disposables.push(geo, mat);
      const arc = new THREE.Mesh(geo, mat);
      arc.position.y = 0.1;
      g.add(arc);
    }
  } else if (spec.kind === "treasure") {
    const woodMat = new THREE.MeshStandardMaterial({ color: 0x78350f, roughness: 0.72 });
    const goldMat = new THREE.MeshStandardMaterial({
      color: 0xfacc15,
      emissive: 0xca8a04,
      emissiveIntensity: 0.3,
      metalness: 0.8,
      roughness: 0.22,
    });
    const baseGeo = new THREE.BoxGeometry(2.1, 1.15, 1.4);
    const lidGeo = new THREE.CylinderGeometry(0.7, 0.7, 2.1, 12, 1, false, 0, Math.PI);
    lidGeo.rotateZ(Math.PI / 2);
    const bandGeo = new THREE.BoxGeometry(2.18, 0.18, 1.48);
    disposables.push(woodMat, goldMat, baseGeo, lidGeo, bandGeo);
    const base = new THREE.Mesh(baseGeo, woodMat);
    base.position.y = 0.58;
    base.castShadow = true;
    const lid = new THREE.Mesh(lidGeo, woodMat);
    lid.position.y = 1.15;
    lid.castShadow = true;
    const band = new THREE.Mesh(bandGeo, goldMat);
    band.position.y = 1.12;
    g.add(base, lid, band);
  } else if (spec.kind === "dino-grazer" || spec.kind === "dino-tall") {
    // Sculpted organic multi-segment dinosaur (curved torso, tapered neck, sculpted head & tail — ZERO boxes!)
    const isTall = spec.kind === "dino-tall";
    const bodyColor = isTall ? 0x3b8254 : 0x5d8a42;
    const accentColor = isTall ? 0x86efac : 0xd97706;
    const skinMat = new THREE.MeshStandardMaterial({ color: bodyColor, roughness: 0.68 });
    const accentMat = new THREE.MeshStandardMaterial({ color: accentColor, roughness: 0.55 });
    const eyeMat = new THREE.MeshStandardMaterial({ color: 0x111827, roughness: 0.2 });

    const bodyGeo = new THREE.SphereGeometry(isTall ? 2.1 : 1.75, 16, 12);
    const legGeo = new THREE.CylinderGeometry(0.38, 0.48, isTall ? 3.2 : 1.7, 10);
    const neckCurve = new THREE.CatmullRomCurve3(
      isTall
        ? [
            new THREE.Vector3(0, 3.3, -1.2),
            new THREE.Vector3(0, 6.2, -2.1),
            new THREE.Vector3(0, 9.0, -2.6),
          ]
        : [
            new THREE.Vector3(0, 2.0, -1.4),
            new THREE.Vector3(0, 2.2, -2.3),
          ],
    );
    const neckGeo = new THREE.TubeGeometry(neckCurve, 12, isTall ? 0.55 : 0.65, 10, false);
    const tailCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, isTall ? 2.8 : 1.8, 1.5),
      new THREE.Vector3(0.2, isTall ? 2.1 : 1.4, 3.4),
      new THREE.Vector3(0.5, isTall ? 1.2 : 0.85, 5.2),
    ]);
    const tailGeo = new THREE.TubeGeometry(tailCurve, 10, 0.36, 8, false);
    const headGeo = new THREE.SphereGeometry(isTall ? 0.85 : 0.92, 14, 10);
    disposables.push(skinMat, accentMat, eyeMat, bodyGeo, legGeo, neckGeo, tailGeo, headGeo);

    const body = new THREE.Mesh(bodyGeo, skinMat);
    body.scale.set(0.88, 0.78, 1.38);
    body.position.y = isTall ? 3.2 : 1.95;
    body.castShadow = true;
    g.add(body);

    const legCoords: [number, number][] = [
      [-0.85, -1.0],
      [0.85, -1.0],
      [-0.85, 1.0],
      [0.85, 1.0],
    ];
    for (const [lx, lz] of legCoords) {
      const leg = new THREE.Mesh(legGeo, skinMat);
      leg.position.set(lx, isTall ? 1.6 : 0.85, lz);
      leg.castShadow = true;
      g.add(leg);
    }

    const neck = new THREE.Mesh(neckGeo, skinMat);
    neck.castShadow = true;
    const tail = new THREE.Mesh(tailGeo, skinMat);
    const head = new THREE.Mesh(headGeo, skinMat);
    head.scale.set(0.82, 0.75, 1.3);
    head.position.set(0, isTall ? 9.2 : 2.25, isTall ? -3.1 : -2.85);
    head.castShadow = true;
    g.add(neck, tail, head);

    if (!isTall) {
      // Sculpted Triceratops crest frill + twin curved horns
      const frillGeo = new THREE.CylinderGeometry(1.3, 1.15, 0.25, 14, 1, false, 0, Math.PI * 1.25);
      frillGeo.rotateX(Math.PI * 0.35);
      const hornGeo = new THREE.ConeGeometry(0.14, 0.95, 8);
      hornGeo.rotateX(-Math.PI * 0.42);
      disposables.push(frillGeo, hornGeo);
      const frill = new THREE.Mesh(frillGeo, accentMat);
      frill.position.set(0, 2.7, -2.25);
      g.add(frill);
      for (const hx of [-0.42, 0.42]) {
        const horn = new THREE.Mesh(hornGeo, new THREE.MeshStandardMaterial({ color: 0xfef3c7, roughness: 0.4 }));
        horn.position.set(hx, 2.65, -3.25);
        g.add(horn);
      }
    }

    updateFn = (t) => {
      head.rotation.x = Math.sin(t * 1.5 + spec.x) * 0.12;
      tail.rotation.y = Math.sin(t * 1.8 + spec.z) * 0.08;
    };
  } else if (spec.kind === "dino-egg") {
    // Mossy nest with 3 glowing speckled organic dino eggs
    const nestGeo = new THREE.TorusGeometry(1.45, 0.42, 8, 20);
    nestGeo.rotateX(Math.PI / 2);
    const nestMat = new THREE.MeshStandardMaterial({ color: 0x6b4f2c, roughness: 0.95 });
    const eggPts = [
      new THREE.Vector2(0, 0),
      new THREE.Vector2(0.55, 0.15),
      new THREE.Vector2(0.68, 0.65),
      new THREE.Vector2(0.52, 1.28),
      new THREE.Vector2(0.22, 1.65),
      new THREE.Vector2(0, 1.76),
    ];
    const eggGeo = new THREE.LatheGeometry(eggPts, 16);
    const eggMat = new THREE.MeshStandardMaterial({
      color: 0xfef9c3,
      emissive: 0x4ade80,
      emissiveIntensity: 0.32,
      roughness: 0.42,
    });
    disposables.push(nestGeo, nestMat, eggGeo, eggMat);
    const nest = new THREE.Mesh(nestGeo, nestMat);
    nest.position.y = 0.28;
    g.add(nest);
    for (const [ex, ez, rz] of [[-0.5, 0.2, 0.12], [0.52, 0.15, -0.14], [0, -0.45, 0.05]]) {
      const egg = new THREE.Mesh(eggGeo, eggMat);
      egg.position.set(ex, 0.12, ez);
      egg.rotation.z = rz;
      egg.castShadow = true;
      g.add(egg);
    }
    updateFn = (t) => {
      g.rotation.y = Math.sin(t * 2.2 + spec.x) * 0.06;
    };
  } else if (spec.kind === "barrel") {
    // Ribbed oak pirate rum barrel with iron hoops
    const barrelPts = [
      new THREE.Vector2(0, 0),
      new THREE.Vector2(0.76, 0),
      new THREE.Vector2(0.96, 0.65),
      new THREE.Vector2(0.98, 1.15),
      new THREE.Vector2(0.78, 1.85),
      new THREE.Vector2(0, 1.85),
    ];
    const bGeo = new THREE.LatheGeometry(barrelPts, 16);
    const bMat = new THREE.MeshStandardMaterial({ color: 0x7c3f1d, roughness: 0.82 });
    const hoopGeo = new THREE.TorusGeometry(0.93, 0.07, 8, 20);
    hoopGeo.rotateX(Math.PI / 2);
    const hoopMat = new THREE.MeshStandardMaterial({ color: 0x1f2937, metalness: 0.8, roughness: 0.35 });
    const markMat = new THREE.MeshStandardMaterial({ color: 0xef4444, emissive: 0x991b1b, emissiveIntensity: 0.35 });
    disposables.push(bGeo, bMat, hoopGeo, hoopMat, markMat);

    const bMesh = new THREE.Mesh(bGeo, bMat);
    bMesh.castShadow = true;
    g.add(bMesh);
    for (const hy of [0.35, 1.5]) {
      const h = new THREE.Mesh(hoopGeo, hoopMat);
      h.position.y = hy;
      g.add(h);
    }
    const danger = new THREE.Mesh(hoopGeo, markMat);
    danger.position.y = 0.92;
    danger.scale.setScalar(1.06);
    g.add(danger);
  } else if (spec.kind === "warp-ring") {
    // Sleek holographic sci-fi warp arch over the fairway
    const r = radius;
    const outerGeo = new THREE.TorusGeometry(r, 0.28, 12, 36);
    const outerMat = new THREE.MeshStandardMaterial({ color: 0x64748b, metalness: 0.85, roughness: 0.2 });
    const innerGeo = new THREE.TorusGeometry(r * 0.86, 0.14, 10, 36);
    const innerMat = new THREE.MeshStandardMaterial({
      color: 0x38bdf8,
      emissive: 0x38bdf8,
      emissiveIntensity: 1.6,
      roughness: 0.15,
    });
    disposables.push(outerGeo, outerMat, innerGeo, innerMat);
    const outer = new THREE.Mesh(outerGeo, outerMat);
    outer.position.y = r + 1.2;
    outer.castShadow = true;
    const inner = new THREE.Mesh(innerGeo, innerMat);
    inner.position.y = r + 1.2;
    g.add(outer, inner);
    updateFn = (t) => {
      inner.rotation.z = t * 1.4;
    };
  } else if (spec.kind === "asteroid") {
    const aGeo = new THREE.DodecahedronGeometry(radius * 0.82, 1);
    const aMat = new THREE.MeshStandardMaterial({ color: 0x64748b, roughness: 0.9, metalness: 0.18 });
    disposables.push(aGeo, aMat);
    const ast = new THREE.Mesh(aGeo, aMat);
    ast.position.y = 2.6;
    ast.castShadow = true;
    g.add(ast);
    updateFn = (t) => {
      ast.rotation.y = t * 0.55;
      ast.rotation.x = t * 0.28;
      ast.position.y = 2.6 + Math.sin(t * 1.3 + spec.x) * 0.45;
    };
  } else if (spec.kind === "ufo") {
    const hullGeo = new THREE.CylinderGeometry(1.4, 3.6, 1.0, 22);
    const hullMat = new THREE.MeshStandardMaterial({ color: 0x94a3b8, metalness: 0.85, roughness: 0.2 });
    const domeGeo = new THREE.SphereGeometry(1.6, 18, 12, 0, Math.PI * 2, 0, Math.PI * 0.5);
    const domeMat = new THREE.MeshStandardMaterial({
      color: 0x34d399,
      emissive: 0x10b981,
      emissiveIntensity: 0.95,
      transparent: true,
      opacity: 0.85,
    });
    const beamGeo = new THREE.ConeGeometry(2.6, 7.5, 16, 1, true);
    const beamMat = new THREE.MeshBasicMaterial({
      color: 0x34d399,
      transparent: true,
      opacity: 0.16,
      side: THREE.DoubleSide,
    });
    disposables.push(hullGeo, hullMat, domeGeo, domeMat, beamGeo, beamMat);
    const ufoBody = new THREE.Group();
    ufoBody.position.y = 8.5;
    const hull = new THREE.Mesh(hullGeo, hullMat);
    const dome = new THREE.Mesh(domeGeo, domeMat);
    dome.position.y = 0.45;
    const beam = new THREE.Mesh(beamGeo, beamMat);
    beam.position.y = -4.0;
    ufoBody.add(hull, dome, beam);
    g.add(ufoBody);
    updateFn = (t) => {
      ufoBody.rotation.y = t * 1.2;
      ufoBody.position.y = 8.5 + Math.sin(t * 1.8) * 0.6;
    };
  } else if (spec.kind === "pinata") {
    // Festive star piñata suspended cleanly from a sculpted timber arch gantry over a shortcut!
    const postGeo = new THREE.CylinderGeometry(0.18, 0.22, 6.2, 10);
    const beamGeo = new THREE.BoxGeometry(6.4, 0.34, 0.34);
    const woodMat = new THREE.MeshStandardMaterial({ color: 0x854d27, roughness: 0.78 });
    const bodyGeo = new THREE.OctahedronGeometry(1.35, 1);
    const bodyMat = new THREE.MeshStandardMaterial({
      color: 0xf43f5e,
      emissive: 0x9f1239,
      emissiveIntensity: 0.2,
      roughness: 0.45,
    });
    const coneGeo = new THREE.ConeGeometry(0.45, 1.35, 8);
    const coneColors = [0xfacc15, 0x38bdf8, 0x4ade80, 0xc084fc, 0xf97316];
    disposables.push(postGeo, beamGeo, woodMat, bodyGeo, bodyMat, coneGeo);

    for (const px of [-3.0, 3.0]) {
      const p = new THREE.Mesh(postGeo, woodMat);
      p.position.set(px, 3.1, 0);
      p.castShadow = true;
      g.add(p);
    }
    const beam = new THREE.Mesh(beamGeo, woodMat);
    beam.position.y = 6.1;
    beam.castShadow = true;
    g.add(beam);

    const hanger = new THREE.Group();
    hanger.position.set(0, 6.0, 0);
    const star = new THREE.Mesh(bodyGeo, bodyMat);
    star.position.y = -2.6;
    star.castShadow = true;
    hanger.add(star);

    const dirs: [number, number, number][] = [
      [1, 0, 0],
      [-1, 0, 0],
      [0, 1, 0],
      [0, -1, 0],
      [0, 0, 1],
    ];
    for (let i = 0; i < dirs.length; i++) {
      const [dx, dy, dz] = dirs[i];
      const cMat = new THREE.MeshStandardMaterial({ color: coneColors[i % coneColors.length], roughness: 0.45 });
      disposables.push(cMat);
      const cone = new THREE.Mesh(coneGeo, cMat);
      cone.position.set(dx * 1.45, -2.6 + dy * 1.45, dz * 1.45);
      cone.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), new THREE.Vector3(dx, dy, dz));
      hanger.add(cone);
    }
    g.add(hanger);
    updateFn = (t) => {
      hanger.rotation.z = Math.sin(t * 2.1 + spec.x) * 0.14;
    };
  } else if (spec.kind === "candy-ramp") {
    // Sleek peppermint-striped launch ramp across chocolate river
    const rGeo = new THREE.BoxGeometry(spec.width ?? 5.4, 0.35, spec.length ?? 6.8);
    const rMat = new THREE.MeshStandardMaterial({
      color: 0xf43f5e,
      emissive: 0x881337,
      emissiveIntensity: 0.18,
      roughness: 0.32,
    });
    const stripeGeo = new THREE.BoxGeometry(spec.width ?? 5.45, 0.38, 0.75);
    const stripeMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.25 });
    disposables.push(rGeo, rMat, stripeGeo, stripeMat);
    const ramp = new THREE.Group();
    ramp.position.y = 0.85;
    ramp.rotation.x = 0.24;
    ramp.add(new THREE.Mesh(rGeo, rMat));
    for (const sz of [-2.1, 0, 2.1]) {
      const st = new THREE.Mesh(stripeGeo, stripeMat);
      st.position.z = sz;
      ramp.add(st);
    }
    g.add(ramp);
  } else if (spec.kind === "gummy-bumper") {
    // Soft translucent glossy jewel cushion along dogleg margin
    const cGeo = new THREE.CylinderGeometry(radius * 0.62, radius * 0.78, 1.45, 18);
    const col = spec.color ? new THREE.Color(spec.color) : new THREE.Color(0xf472b6);
    const cMat = new THREE.MeshStandardMaterial({
      color: col,
      emissive: col,
      emissiveIntensity: 0.18,
      roughness: 0.16,
      metalness: 0.08,
      transparent: true,
      opacity: 0.86,
    });
    disposables.push(cGeo, cMat);
    const cushion = new THREE.Mesh(cGeo, cMat);
    cushion.position.y = 0.72;
    cushion.castShadow = true;
    g.add(cushion);
  }

  return {
    spec,
    group: g,
    worldPos: new THREE.Vector3(spec.x, wy, spec.z),
    radius,
    triggered: false,
    hitCooldown: 0,
    update: updateFn,
  };
}

