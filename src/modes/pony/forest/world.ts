// Skogspromenad med häst: 7-biome grand expedition world (Sunlit Birch, Brook & Apple, Enchanted Dark Forest,
// Misty Boardwalk Swamp, Steep Mountain Climb, Snowy Alpine Pass, Golden Valley & Grand Stable Finale).
import * as THREE from "three";
import { spawnWoodlandAnimal, type WoodlandAnimal } from "./animals";
import {
  BRIDGE_ZS,
  DRINK_ZS,
  SWAMP_END_Z,
  SWAMP_START_Z,
  SWAMP_WATER_Y,
  TRAIL_END,
  TRAIL_START,
  biomeAt,
  groundY,
  pathX,
  pathY,
  pathYaw,
  stopZ,
  stretchAt,
  stretchBlend,
} from "./path";
import { ANIMAL_BY_STOP, FOREST_STRETCHES, WALK_STOPS, type WalkStop } from "./story";

export type StopProp = {
  stop: WalkStop;
  group: THREE.Group;
  horseSpot: THREE.Vector3;
  lookAt: THREE.Vector3;
  target: THREE.Vector3;
  ripples: THREE.Mesh[];
  apples: { mesh: THREE.Mesh; vel: THREE.Vector3; start: THREE.Vector3; dropped: boolean }[];
  lanterns: { bulb: THREE.Mesh; mat: THREE.MeshStandardMaterial; light: THREE.PointLight | null }[];
  bush?: THREE.Group;
  triggered: boolean;
};

type Firefly = {
  mesh: THREE.Mesh;
  base: THREE.Vector3;
  phase: number;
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

function std(color: number, roughness = 0.78, emissive = 0x000000, emissiveIntensity = 0): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({ color, roughness, metalness: 0.04, emissive, emissiveIntensity });
}

export class ForestWorld {
  readonly group = new THREE.Group();
  readonly props: StopProp[] = [];
  readonly animals: WoodlandAnimal[] = [];
  private readonly waters: THREE.Mesh[] = [];
  private readonly fireflies: Firefly[] = [];
  private readonly sky: THREE.Mesh;
  private readonly skyMat: THREE.ShaderMaterial;

  constructor(scene: THREE.Scene) {
    const skyGeo = new THREE.SphereGeometry(460, 24, 16);
    this.skyMat = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      uniforms: {
        topColor: { value: new THREE.Color(FOREST_STRETCHES[0].skyTop) },
        bottomColor: { value: new THREE.Color(FOREST_STRETCHES[0].skyBottom) },
      },
      vertexShader: `
        varying vec3 vLocalPos;
        void main() {
          vLocalPos = position;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: `
        uniform vec3 topColor;
        uniform vec3 bottomColor;
        varying vec3 vLocalPos;
        void main() {
          float h = clamp(normalize(vLocalPos).y * 1.45 + 0.12, 0.0, 1.0);
          gl_FragColor = vec4(mix(bottomColor, topColor, pow(h, 0.65)), 1.0);
        }
      `,
    });
    this.sky = new THREE.Mesh(skyGeo, this.skyMat);
    this.sky.name = "ForestSky";
    this.group.add(this.sky);

    this.buildTerrain();
    this.buildSwampBoardwalk();
    this.buildStreams();
    this.buildForestScenery();
    this.buildStopProps();
    this.buildStartPaddock();

    scene.add(this.group);
  }

  /** Smoothly blends sky, fog, sun, and hemisphere light across all 7 biomes. */
  updateAtmosphere(
    x: number,
    y: number,
    z: number,
    fog: THREE.Fog,
    sun: THREE.DirectionalLight,
    hemi: THREE.HemisphereLight,
    t: number,
  ): void {
    this.sky.position.set(x, y, z);
    const { a, b, t: k } = stretchBlend(z);
    const sa = FOREST_STRETCHES[a];
    const sb = FOREST_STRETCHES[b];
    this.skyMat.uniforms.topColor.value.setHex(sa.skyTop).lerp(new THREE.Color(sb.skyTop), k);
    this.skyMat.uniforms.bottomColor.value.setHex(sa.skyBottom).lerp(new THREE.Color(sb.skyBottom), k);
    fog.color.setHex(sa.fog).lerp(new THREE.Color(sb.fog), k);
    sun.color.setHex(sa.sun).lerp(new THREE.Color(sb.sun), k);
    sun.intensity = THREE.MathUtils.lerp(sa.sunIntensity, sb.sunIntensity, k);
    hemi.color.setHex(sa.hemiSky).lerp(new THREE.Color(sb.hemiSky), k);
    hemi.groundColor.setHex(sa.hemiGround).lerp(new THREE.Color(sb.hemiGround), k);

    for (let i = 0; i < this.waters.length; i++) {
      this.waters[i].position.y += Math.sin(t * 2.2 + i) * 0.0003;
    }
  }

  private buildTerrain(): void {
    const len = TRAIL_START - TRAIL_END;
    const width = 104;
    const segX = 56;
    const segZ = 420;
    const geo = new THREE.PlaneGeometry(width, len, segX, segZ);
    geo.rotateX(-Math.PI / 2);

    const pos = geo.attributes.position as THREE.BufferAttribute;
    const colors = new Float32Array(pos.count * 3);
    const cGrass = new THREE.Color();
    const cDark = new THREE.Color();
    const cPath = new THREE.Color();
    const cTmp = new THREE.Color();
    const cTmpB = new THREE.Color();
    const cSand = new THREE.Color(0xc8a46e);
    const cRock = new THREE.Color(0x6c757e);

    for (let i = 0; i < pos.count; i++) {
      const lx = pos.getX(i);
      const z = (TRAIL_START + TRAIL_END) / 2 + pos.getZ(i);
      const cx = pathX(z);
      const x = lx + cx;
      const y = groundY(x, z);
      pos.setXYZ(i, x, y, z);

      const { a, b, t } = stretchBlend(z);
      const sa = FOREST_STRETCHES[a];
      const sb = FOREST_STRETCHES[b];
      cGrass.setHex(sa.grass).lerp(cTmpB.setHex(sb.grass), t);
      cDark.setHex(sa.grassDark).lerp(cTmpB.setHex(sb.grassDark), t);
      cPath.setHex(sa.pathColor).lerp(cTmpB.setHex(sb.pathColor), t);

      const side = Math.abs(x - cx);
      const noise = Math.sin(x * 0.23 + z * 0.17) * 0.5 + 0.5;
      cTmp.copy(cGrass).lerp(cDark, noise * 0.44);

      // Rocky granite shading on steep mountain cliffs
      if (sa.id === "mountain" && side > 4.5) {
        cTmp.lerp(cRock, Math.min(0.82, (side - 4.5) / 10));
      }

      if (side < 2.65) {
        const edge = Math.max(0, Math.min(1, (side - 1.55) / 1.1));
        cTmp.copy(cPath).lerp(cTmp, edge * edge);
      }

      if (y < pathY(z) - 0.35 && sa.id !== "swamp" && sa.id !== "snow") {
        cTmp.lerp(cSand, 0.55);
      }

      colors[i * 3] = cTmp.r;
      colors[i * 3 + 1] = cTmp.g;
      colors[i * 3 + 2] = cTmp.b;
    }

    geo.setAttribute("color", new THREE.BufferAttribute(colors, 3));
    geo.computeVertexNormals();

    const mesh = new THREE.Mesh(
      geo,
      new THREE.MeshStandardMaterial({
        vertexColors: true,
        roughness: 0.9,
        metalness: 0.02,
      }),
    );
    mesh.receiveShadow = true;
    this.group.add(mesh);
  }

  /** Builds the continuous raised wooden plank boardwalk ("spång") over shimmering marsh water across the Swamp biome. */
  private buildSwampBoardwalk(): void {
    const rand = mulberry32(88421);
    const swampLen = SWAMP_START_Z - SWAMP_END_Z + 18;
    const midZ = (SWAMP_START_Z + SWAMP_END_Z) / 2;
    const swampWaterMat = new THREE.MeshPhysicalMaterial({
      color: 0x1e8c7a,
      emissive: 0x0b3a36,
      emissiveIntensity: 0.25,
      roughness: 0.16,
      metalness: 0.08,
      transparent: true,
      opacity: 0.88,
    });
    const swampSheet = new THREE.Mesh(new THREE.PlaneGeometry(88, swampLen), swampWaterMat);
    swampSheet.rotation.x = -Math.PI / 2;
    swampSheet.position.set(pathX(midZ), SWAMP_WATER_Y, midZ);
    swampSheet.receiveShadow = true;
    this.group.add(swampSheet);
    this.waters.push(swampSheet);

    const plankA = std(0x8a5b32, 0.88);
    const plankB = std(0x744a27, 0.9);
    const postMat = std(0x5a381d, 0.92);
    const lilyMat = std(0x22a648, 0.7);
    const lotusMat = std(0xf472b6, 0.45, 0x831843, 0.2);
    const reedMat = std(0x2d843a, 0.78);
    const tipMat = std(0x5c341a, 0.9);

    const plankGeo = new THREE.BoxGeometry(3.7, 0.14, 0.68);
    const postGeo = new THREE.CylinderGeometry(0.11, 0.14, 1.55, 6);
    const lilyGeo = new THREE.CylinderGeometry(0.68, 0.68, 0.05, 12);
    const lotusGeo = new THREE.SphereGeometry(0.22, 8, 8);

    let stepIdx = 0;
    for (let z = SWAMP_START_Z; z >= SWAMP_END_Z; z -= 0.95) {
      const cx = pathX(z);
      const y = pathY(z);
      const yaw = pathYaw(z);

      const plank = new THREE.Mesh(plankGeo, stepIdx % 2 === 0 ? plankA : plankB);
      plank.position.set(cx, y - 0.05, z);
      plank.rotation.y = yaw;
      plank.receiveShadow = true;
      plank.castShadow = true;
      this.group.add(plank);

      // Vertical wooden boardwalk posts every ~4 m
      if (stepIdx % 4 === 0) {
        for (const s of [-1.85, 1.85]) {
          const px = cx + Math.cos(yaw) * s;
          const pz = z - Math.sin(yaw) * s;
          const post = new THREE.Mesh(postGeo, postMat);
          post.position.set(px, y - 0.18, pz);
          post.castShadow = true;
          this.group.add(post);
        }
      }

      // Giant lily pads, pink lotus blossoms & cattail reeds floating in the marsh on both sides!
      if (stepIdx % 3 === 0) {
        for (const side of [-1, 1]) {
          const lx = cx + side * (3.2 + rand() * 8.5);
          const lz = z + (rand() - 0.5) * 2.5;
          const pad = new THREE.Mesh(lilyGeo, lilyMat);
          pad.position.set(lx, SWAMP_WATER_Y + 0.03, lz);
          pad.scale.setScalar(0.7 + rand() * 0.65);
          this.group.add(pad);

          if (rand() < 0.48) {
            const flower = new THREE.Mesh(lotusGeo, lotusMat);
            flower.position.set(lx, SWAMP_WATER_Y + 0.18, lz);
            flower.scale.set(1.1, 0.65, 1.1);
            this.group.add(flower);
          }

          if (rand() < 0.55) {
            const rx = cx + side * (2.6 + rand() * 5.2);
            const rz = z + (rand() - 0.5) * 2.0;
            const stalk = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.045, 1.85, 6), reedMat);
            stalk.position.set(rx, SWAMP_WATER_Y + 0.9, rz);
            this.group.add(stalk);
            const tip = new THREE.Mesh(new THREE.CapsuleGeometry(0.065, 0.24, 4, 6), tipMat);
            tip.position.set(rx, SWAMP_WATER_Y + 1.65, rz);
            this.group.add(tip);
          }
        }
      }
      stepIdx++;
    }
  }

  private buildStreams(): void {
    const waterMat = new THREE.MeshPhysicalMaterial({
      color: 0x22c8e8,
      emissive: 0x0a4a66,
      emissiveIntensity: 0.25,
      roughness: 0.12,
      metalness: 0.08,
      transparent: true,
      opacity: 0.88,
    });

    for (const bz of BRIDGE_ZS) {
      if (biomeAt(bz) === "swamp") continue;
      const cx = pathX(bz);
      const y = pathY(bz) - 0.52;
      const stream = new THREE.Mesh(new THREE.PlaneGeometry(54, 6.2), waterMat);
      stream.rotation.x = -Math.PI / 2;
      stream.position.set(cx, y, bz);
      stream.receiveShadow = true;
      this.group.add(stream);
      this.waters.push(stream);
    }

    for (const dz of DRINK_ZS) {
      if (biomeAt(dz) === "swamp") continue;
      const cx = pathX(dz);
      const y = pathY(dz) - 0.42;
      const pond = new THREE.Mesh(new THREE.CircleGeometry(4.3, 24), waterMat);
      pond.rotation.x = -Math.PI / 2;
      pond.position.set(cx + 4.2, y, dz - 1.2);
      pond.receiveShadow = true;
      this.group.add(pond);
      this.waters.push(pond);
    }
  }

  private buildForestScenery(): void {
    const rand = mulberry32(20261227);
    const trunkOak = std(0x6e4726, 0.92);
    const trunkDark = std(0x3f2818, 0.94);
    const trunkBirch = std(0xf2ede4, 0.82);
    const rockMat = std(0x747e88, 0.88);
    const cliffMat = std(0x626b75, 0.9);
    const iceRockMat = std(0xcceaff, 0.35, 0x38bdf8, 0.12);
    const snowCapMat = std(0xf8fcff, 0.68);
    const heatherMat = std(0x9333ea, 0.72, 0x581c87, 0.1);
    const glowCapA = std(0x38bdf8, 0.3, 0x0ea5e9, 0.75);
    const glowCapB = std(0xfbbf24, 0.3, 0xf59e0b, 0.8);
    const fireflyMat = new THREE.MeshBasicMaterial({ color: 0xfef08a });
    const flowerMats = [0xfef08a, 0xff6b9d, 0x60a5fa, 0xfb923c, 0xffffff].map((c) => std(c, 0.6));

    const birchTrunkGeo = new THREE.CylinderGeometry(0.18, 0.26, 5.2, 7);
    const oakTrunkGeo = new THREE.CylinderGeometry(0.28, 0.42, 4.6, 8);
    const pineTrunkGeo = new THREE.CylinderGeometry(0.22, 0.36, 4.4, 7);
    const canopyGeo = new THREE.DodecahedronGeometry(2.1, 1);
    const coneGeo = new THREE.ConeGeometry(2.1, 5.4, 8);
    const snowConeGeo = new THREE.ConeGeometry(1.42, 2.5, 8);
    const rockGeo = new THREE.DodecahedronGeometry(0.85, 0);
    const cliffGeo = new THREE.DodecahedronGeometry(3.4, 0);
    const flowerGeo = new THREE.SphereGeometry(0.16, 6, 6);
    const fireflyGeo = new THREE.SphereGeometry(0.08, 6, 6);

    const leafMatCache = new Map<number, THREE.MeshStandardMaterial>();
    const getLeaf = (hex: number) => {
      let m = leafMatCache.get(hex);
      if (!m) {
        m = std(hex, 0.78);
        leafMatCache.set(hex, m);
      }
      return m;
    };

    for (let z = TRAIL_START - 8; z > TRAIL_END + 14; z -= 4.0) {
      const cx = pathX(z);
      const st = FOREST_STRETCHES[stretchAt(z)];
      const biome = st.id;

      // Floating golden fireflies in the Enchanted Dark Forest!
      if (biome === "dark" && rand() < 0.75) {
        const fx = cx + (rand() - 0.5) * 9.5;
        const fz = z + (rand() - 0.5) * 3.5;
        const fy = pathY(fz) + 1.2 + rand() * 2.8;
        const ff = new THREE.Mesh(fireflyGeo, fireflyMat);
        ff.position.set(fx, fy, fz);
        this.group.add(ff);
        this.fireflies.push({ mesh: ff, base: new THREE.Vector3(fx, fy, fz), phase: rand() * 6.28 });
      }

      for (const side of [-1, 1]) {
        if (side === 1 && DRINK_ZS.some((dz) => Math.abs(z - dz) < 6.2)) continue;
        if (BRIDGE_ZS.some((bz) => Math.abs(z - bz) < 4.5)) continue;

        const minDist = biome === "dark" ? 4.4 : biome === "swamp" ? 6.8 : 5.4;
        const dist = minDist + rand() * 15.5;
        const x = cx + side * dist;
        const y = biome === "swamp" ? SWAMP_WATER_Y - 0.25 : groundY(x, z);
        const scale = (biome === "dark" ? 1.15 : 0.85) + rand() * 0.55;
        const leafM = getLeaf(rand() > 0.45 ? st.leafA : st.leafB);

        const tree = new THREE.Group();
        tree.position.set(x, y - 0.15, z);
        tree.scale.setScalar(scale);

        if (biome === "snow") {
          // Crisp alpine spruce crowned with thick white snow!
          const tr = new THREE.Mesh(pineTrunkGeo, trunkDark);
          tr.position.y = 2.1;
          tr.castShadow = true;
          tree.add(tr);
          const c1 = new THREE.Mesh(coneGeo, getLeaf(0x1b6644));
          c1.position.y = 4.4;
          c1.castShadow = true;
          tree.add(c1);
          const c2 = new THREE.Mesh(coneGeo, getLeaf(0x227a52));
          c2.position.y = 6.2;
          c2.scale.setScalar(0.76);
          tree.add(c2);
          const cap = new THREE.Mesh(snowConeGeo, snowCapMat);
          cap.position.y = 7.8;
          tree.add(cap);
          const cap2 = new THREE.Mesh(snowConeGeo, snowCapMat);
          cap2.position.y = 5.4;
          cap2.scale.set(1.22, 0.72, 1.22);
          tree.add(cap2);
        } else if (biome === "mountain") {
          // Rugged alpine pine + towering granite cliff monoliths on the steep climb!
          if (side === -1 && rand() < 0.72) {
            const cliff = new THREE.Mesh(cliffGeo, cliffMat);
            cliff.position.set(0, 2.2, 0);
            cliff.scale.set(1.1 + rand() * 0.7, 1.6 + rand() * 1.4, 1.1 + rand() * 0.6);
            cliff.rotation.y = rand() * Math.PI;
            cliff.castShadow = true;
            cliff.receiveShadow = true;
            tree.add(cliff);
          } else {
            const tr = new THREE.Mesh(pineTrunkGeo, trunkDark);
            tr.position.y = 2.0;
            tr.castShadow = true;
            tree.add(tr);
            const c1 = new THREE.Mesh(coneGeo, getLeaf(0x1f6b3e));
            c1.position.y = 4.4;
            c1.castShadow = true;
            tree.add(c1);
            const c2 = new THREE.Mesh(coneGeo, getLeaf(0x2c824c));
            c2.position.y = 6.1;
            c2.scale.setScalar(0.72);
            tree.add(c2);
          }
        } else if (biome === "dark") {
          // Towering ancient dark pines & gnarled oaks
          const tr = new THREE.Mesh(pineTrunkGeo, trunkDark);
          tr.position.y = 2.5;
          tr.scale.y = 1.35;
          tr.castShadow = true;
          tree.add(tr);
          const c1 = new THREE.Mesh(coneGeo, getLeaf(st.leafA));
          c1.position.y = 5.6;
          c1.scale.set(1.15, 1.35, 1.15);
          c1.castShadow = true;
          tree.add(c1);
          const c2 = new THREE.Mesh(coneGeo, getLeaf(st.leafB));
          c2.position.y = 8.0;
          c2.scale.set(0.85, 1.1, 0.85);
          tree.add(c2);
        } else if (biome === "swamp") {
          // Mossy swamp cypress / willow rising right out of the marsh water
          const tr = new THREE.Mesh(oakTrunkGeo, trunkDark);
          tr.position.y = 2.3;
          tr.scale.set(1.25, 1.15, 1.25);
          tr.castShadow = true;
          tree.add(tr);
          const c1 = new THREE.Mesh(canopyGeo, leafM);
          c1.position.set(0, 5.2, 0);
          c1.scale.set(1.45, 0.95, 1.45);
          c1.castShadow = true;
          tree.add(c1);
        } else if (biome === "birch" || rand() < 0.38) {
          // Bright white Nordic birch
          const tr = new THREE.Mesh(birchTrunkGeo, trunkBirch);
          tr.position.y = 2.6;
          tr.castShadow = true;
          tree.add(tr);
          const c1 = new THREE.Mesh(canopyGeo, leafM);
          c1.position.set(0, 5.4, 0);
          c1.scale.set(0.95, 1.15, 0.95);
          c1.castShadow = true;
          tree.add(c1);
        } else {
          // Lush oak
          const tr = new THREE.Mesh(oakTrunkGeo, trunkOak);
          tr.position.y = 2.3;
          tr.castShadow = true;
          tree.add(tr);
          const c1 = new THREE.Mesh(canopyGeo, leafM);
          c1.position.set(0, 5.1, 0);
          c1.scale.set(1.25, 1.0, 1.2);
          c1.castShadow = true;
          tree.add(c1);
        }
        this.group.add(tree);

        // Biome-specific trailside accents!
        if (biome === "dark" && rand() < 0.65) {
          // Bioluminescent fairy mushrooms lining the Dark Forest path
          const mx = cx + side * (2.6 + rand() * 2.2);
          const mz = z + (rand() - 0.5) * 3.0;
          const my = groundY(mx, mz);
          const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.11, 0.38, 6), std(0xe2e8f0, 0.8));
          stem.position.set(mx, my + 0.19, mz);
          this.group.add(stem);
          const cap = new THREE.Mesh(new THREE.SphereGeometry(0.28, 8, 6, 0, Math.PI * 2, 0, Math.PI / 2), rand() > 0.5 ? glowCapA : glowCapB);
          cap.position.set(mx, my + 0.36, mz);
          this.group.add(cap);
        } else if (biome === "mountain" && rand() < 0.68) {
          // Purple mountain heather & rugged granite boulders
          const rx = cx + side * (2.8 + rand() * 3.4);
          const rz = z + (rand() - 0.5) * 3.0;
          const ry = groundY(rx, rz);
          const rock = new THREE.Mesh(rockGeo, rockMat);
          rock.position.set(rx, ry + 0.3, rz);
          rock.scale.set(0.9 + rand() * 0.9, 0.6 + rand() * 0.7, 0.9 + rand() * 0.9);
          rock.castShadow = true;
          this.group.add(rock);
          const heath = new THREE.Mesh(new THREE.DodecahedronGeometry(0.45, 0), heatherMat);
          heath.position.set(rx + side * 0.5, ry + 0.25, rz + 0.4);
          this.group.add(heath);
        } else if (biome === "snow" && rand() < 0.5) {
          // Sparkling glacial ice boulders & snow drifts
          const rx = cx + side * (3.0 + rand() * 3.4);
          const rz = z + (rand() - 0.5) * 3.0;
          const rock = new THREE.Mesh(rockGeo, iceRockMat);
          rock.position.set(rx, groundY(rx, rz) + 0.25, rz);
          rock.scale.set(0.8 + rand() * 0.8, 0.5 + rand() * 0.6, 0.8 + rand() * 0.8);
          this.group.add(rock);
        } else if (biome !== "swamp") {
          if (rand() < 0.42) {
            const rx = cx + side * (3.3 + rand() * 3.2);
            const rz = z + (rand() - 0.5) * 3;
            const rock = new THREE.Mesh(rockGeo, rockMat);
            rock.position.set(rx, groundY(rx, rz) + 0.18, rz);
            rock.scale.set(0.7 + rand() * 0.7, 0.45 + rand() * 0.45, 0.7 + rand() * 0.7);
            rock.rotation.y = rand() * Math.PI;
            rock.castShadow = true;
            this.group.add(rock);
          }
          if (rand() < 0.72) {
            const fx = cx + side * (2.5 + rand() * 2.8);
            const fz = z + (rand() - 0.5) * 3.2;
            const fl = new THREE.Mesh(flowerGeo, flowerMats[Math.floor(rand() * flowerMats.length)]);
            fl.position.set(fx, groundY(fx, fz) + 0.16, fz);
            this.group.add(fl);
          }
        }
      }
    }
  }

  private buildStartPaddock(): void {
    const postMat = std(0x9a6434, 0.85);
    const railMat = std(0xb47942, 0.82);
    for (const side of [-1, 1]) {
      for (let i = 0; i < 4; i++) {
        const z = 8 - i * 3.2;
        const x = pathX(z) + side * 3.9;
        const y = groundY(x, z);
        const post = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.12, 1.35, 6), postMat);
        post.position.set(x, y + 0.65, z);
        post.castShadow = true;
        this.group.add(post);
        if (i < 3) {
          const rail = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.12, 3.2), railMat);
          rail.position.set(x, y + 1.0, z - 1.6);
          this.group.add(rail);
          const rail2 = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.12, 3.2), railMat);
          rail2.position.set(x, y + 0.55, z - 1.6);
          this.group.add(rail2);
        }
      }
    }
  }

  private buildStopProps(): void {
    const wood = std(0x8c5528, 0.86);
    const woodLight = std(0xb87b44, 0.82);
    const appleRed = std(0xe11d48, 0.35, 0x450a0a, 0.15);
    const mushroomRed = std(0xef4444, 0.5);
    const mushroomStem = std(0xfef3c7, 0.8);
    const waterfallMat = new THREE.MeshPhysicalMaterial({
      color: 0x38bdf8,
      emissive: 0x0ea5e9,
      emissiveIntensity: 0.35,
      roughness: 0.15,
      transparent: true,
      opacity: 0.82,
    });

    WALK_STOPS.forEach((stop, idx) => {
      const z = stopZ(stop.n);
      const cx = pathX(z);
      const y = pathY(z);
      const st = FOREST_STRETCHES[stop.land];
      const biome = st.id;
      const yaw = pathYaw(z);

      const propGroup = new THREE.Group();
      const horseSpot = new THREE.Vector3(cx, y, z);
      const lookAt = new THREE.Vector3(pathX(z - 8), pathY(z - 8), z - 8);
      const target = new THREE.Vector3(pathX(z - 9), pathY(z - 9) + 1.0, z - 9);
      const ripples: THREE.Mesh[] = [];
      const apples: StopProp["apples"] = [];
      const lanterns: StopProp["lanterns"] = [];
      let bush: THREE.Group | undefined;

      if (stop.kind === "eat") {
        const side = idx % 2 === 0 ? 1 : -1;
        const bx = cx + side * 2.1;
        const bz = z - 0.8;
        const by = biome === "swamp" ? y - 0.1 : groundY(bx, bz);
        bush = new THREE.Group();
        bush.position.set(bx, by, bz);

        const bushLeaf = std(biome === "snow" ? 0x1e7a4c : 0x28a43c, 0.75);
        const bushLight = std(biome === "snow" ? 0xe0f2fe : 0x4ade50, 0.72);
        const berryMat = std(st.berryColor, 0.35, st.berryColor, 0.2);

        for (const [ox, oy, oz, r, m] of [
          [0, 0.65, 0, 0.88, bushLeaf],
          [-0.55, 0.52, 0.3, 0.62, bushLight],
          [0.52, 0.58, -0.25, 0.66, bushLeaf],
          [0.12, 1.02, 0.18, 0.54, bushLight],
        ] as const) {
          const blob = new THREE.Mesh(new THREE.DodecahedronGeometry(r, 1), m);
          blob.position.set(ox, oy, oz);
          blob.castShadow = true;
          bush.add(blob);
        }

        for (let b = 0; b < 14; b++) {
          const a = (b / 14) * Math.PI * 2;
          const h = 0.45 + (b % 3) * 0.28;
          const rad = 0.68 + (b % 2) * 0.22;
          const berry = new THREE.Mesh(new THREE.SphereGeometry(0.11, 8, 8), berryMat);
          berry.position.set(Math.cos(a) * rad, h, Math.sin(a) * rad);
          bush.add(berry);
        }
        propGroup.add(bush);

        horseSpot.set(cx + side * 0.55, y, z + 0.35);
        lookAt.set(bx, by + 0.55, bz);
        target.set(bx, by + 0.9, bz);
      } else if (stop.kind === "drink") {
        const wx = cx + 3.2;
        const wz = z - 1.0;
        const wy = biome === "swamp" ? SWAMP_WATER_Y + 0.03 : pathY(z) - 0.38;

        if (biome !== "swamp") {
          const stoneMat = std(biome === "snow" ? 0xcce8ff : 0x88949e, 0.82);
          for (let r = 0; r < 7; r++) {
            const a = (r / 7) * Math.PI * 2;
            const stMesh = new THREE.Mesh(new THREE.DodecahedronGeometry(0.36 + (r % 2) * 0.16, 0), stoneMat);
            stMesh.position.set(wx + Math.cos(a) * 3.1, wy + 0.15, wz + Math.sin(a) * 2.8);
            stMesh.scale.y = 0.55;
            propGroup.add(stMesh);
          }
        }

        // Cascading turquoise waterfall on mountain drink stops!
        if (biome === "mountain") {
          const fall = new THREE.Mesh(new THREE.CylinderGeometry(0.65, 0.95, 5.2, 10), waterfallMat);
          fall.position.set(wx + 2.4, wy + 2.5, wz - 0.8);
          propGroup.add(fall);
          const cliffBack = new THREE.Mesh(new THREE.DodecahedronGeometry(2.6, 0), std(0x646e78, 0.9));
          cliffBack.position.set(wx + 3.8, wy + 3.2, wz - 1.2);
          cliffBack.scale.set(1.0, 1.8, 1.2);
          propGroup.add(cliffBack);
        }

        const rippleMat = new THREE.MeshBasicMaterial({
          color: 0xe0faff,
          transparent: true,
          opacity: 0.68,
          side: THREE.DoubleSide,
          depthWrite: false,
        });
        for (let i = 0; i < 3; i++) {
          const ring = new THREE.Mesh(new THREE.RingGeometry(0.28, 0.36, 20), rippleMat.clone());
          ring.rotation.x = -Math.PI / 2;
          ring.position.set(cx + 2.25, wy + 0.04, z - 0.55);
          propGroup.add(ring);
          ripples.push(ring);
        }

        horseSpot.set(cx + 0.85, y, z + 0.25);
        lookAt.set(cx + 2.55, wy + 0.1, z - 0.65);
        target.set(wx, wy + 0.5, wz);
      } else if (stop.kind === "apple") {
        const side = idx % 2 === 0 ? -1 : 1;
        const tx = cx + side * 3.1;
        const tz = z - 4.2;
        const ty = groundY(tx, tz);

        const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.48, 3.6, 8), wood);
        trunk.position.set(tx, ty + 1.8, tz);
        trunk.castShadow = true;
        propGroup.add(trunk);

        const crown = new THREE.Mesh(new THREE.DodecahedronGeometry(2.6, 1), std(0x36b544, 0.76));
        crown.position.set(tx - side * 1.1, ty + 4.3, tz);
        crown.scale.set(1.25, 0.9, 1.15);
        crown.castShadow = true;
        propGroup.add(crown);

        for (let a = 0; a < 7; a++) {
          const ax = tx - side * (0.4 + (a % 3) * 0.85) + Math.sin(a * 2.1) * 0.4;
          const ay = ty + 3.2 + (a % 2) * 0.55;
          const az = tz + Math.cos(a * 1.7) * 0.95;
          const appleMesh = new THREE.Mesh(new THREE.SphereGeometry(0.22, 10, 10), appleRed);
          appleMesh.position.set(ax, ay, az);
          appleMesh.castShadow = true;
          propGroup.add(appleMesh);
          apples.push({ mesh: appleMesh, vel: new THREE.Vector3(), start: appleMesh.position.clone(), dropped: false });
        }

        horseSpot.set(cx, y, z);
        lookAt.set(tx - side * 0.8, ty + 3.0, tz);
        target.set(tx - side * 0.8, ty + 3.8, tz);
      } else if (stop.kind === "bridge") {
        const bz = z - 4.8;
        const bx = pathX(bz);
        const by = pathY(bz);
        const bridge = new THREE.Group();
        bridge.position.set(bx, by, bz);
        bridge.rotation.y = pathYaw(bz);

        for (let p = -5; p <= 5; p++) {
          const pz = p * 0.72;
          const arch = Math.cos((p / 5) * (Math.PI / 2)) * 0.58;
          const plank = new THREE.Mesh(new THREE.BoxGeometry(4.2, 0.16, 0.62), p % 2 === 0 ? woodLight : wood);
          plank.position.set(0, arch, pz);
          plank.castShadow = true;
          plank.receiveShadow = true;
          bridge.add(plank);
        }

        for (const s of [-2.05, 2.05]) {
          for (const pz of [-3.4, -1.2, 1.2, 3.4]) {
            const arch = Math.cos((pz / 3.8) * (Math.PI / 2)) * 0.58;
            const post = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.13, 1.25, 7), wood);
            post.position.set(s, arch + 0.62, pz);
            post.castShadow = true;
            bridge.add(post);
          }
          const rail = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.14, 7.2), woodLight);
          rail.position.set(s, 1.38, 0);
          bridge.add(rail);
        }

        propGroup.add(bridge);
        horseSpot.set(cx, y, z + 0.5);
        lookAt.set(bx, by + 0.8, bz);
        target.set(bx, by + 1.1, bz);
      } else if (stop.kind === "lantern") {
        const lz = z - 6.2;
        const lx = pathX(lz);
        const ly = pathY(lz);
        const arch = new THREE.Group();
        arch.position.set(lx, ly, lz);
        arch.rotation.y = pathYaw(lz);

        for (const s of [-2.85, 2.85]) {
          const post = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.24, 4.6, 8), wood);
          post.position.set(s, 2.3, 0);
          post.castShadow = true;
          arch.add(post);

          for (let m = 0; m < 2; m++) {
            const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.16, 0.45, 7), mushroomStem);
            stem.position.set(s + (m === 0 ? -0.55 : 0.5), 0.22, 0.45 - m * 0.35);
            arch.add(stem);
            const cap = new THREE.Mesh(new THREE.SphereGeometry(0.34 - m * 0.08, 10, 8, 0, Math.PI * 2, 0, Math.PI / 2), mushroomRed);
            cap.position.set(stem.position.x, 0.42, stem.position.z);
            arch.add(cap);
          }
        }

        const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.18, 6.4, 8), woodLight);
        beam.rotation.z = Math.PI / 2;
        beam.position.set(0, 4.45, 0);
        arch.add(beam);

        const baseEmissive = biome === "dark" || biome === "snow" ? 1.15 : 0.5;
        for (const ox of [-1.7, 0, 1.7]) {
          const bulbMat = std(0xffe08a, 0.25, 0xffa820, baseEmissive);
          const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.3, 10, 10), bulbMat);
          bulb.position.set(ox, 3.85, 0);
          arch.add(bulb);
          const light = ox === 0 ? new THREE.PointLight(0xffb84d, biome === "dark" ? 2.4 : 0.9, 22) : null;
          if (light) {
            light.position.set(0, 3.6, 0);
            arch.add(light);
          }
          lanterns.push({ bulb, mat: bulbMat, light });
        }

        propGroup.add(arch);
        horseSpot.set(cx, y, z);
        lookAt.set(lx, ly + 2.8, lz);
        target.set(lx, ly + 3.4, lz);
      } else if (stop.kind === "meadow") {
        const mz = z - 6.5;
        const mx = pathX(mz);
        const my = pathY(mz);

        const log = new THREE.Mesh(
          new THREE.CylinderGeometry(0.26, 0.3, 4.2, 8),
          biome === "snow" ? std(0xe0f2fe, 0.6) : wood,
        );
        log.rotation.z = Math.PI / 2;
        log.rotation.y = yaw;
        log.position.set(mx, my + 0.22, mz);
        log.castShadow = true;
        propGroup.add(log);

        const fColors = biome === "snow" ? [0x38bdf8, 0xe0f2fe, 0x93c5fd, 0xffffff] : [0xfef08a, 0xff6b9d, 0x38bdf8, 0xfb923c];
        for (let f = 0; f < 14; f++) {
          const side = f % 2 === 0 ? -1 : 1;
          const fx = mx + side * (2.2 + (f % 4) * 0.65);
          const fz = mz + ((f % 5) - 2) * 1.4;
          const fy = biome === "swamp" ? SWAMP_WATER_Y + 0.12 : groundY(fx, fz) + 0.2;
          const fl = new THREE.Mesh(new THREE.SphereGeometry(0.2, 7, 7), std(fColors[f % fColors.length], 0.55));
          fl.position.set(fx, fy, fz);
          propGroup.add(fl);
        }

        horseSpot.set(cx, y, z);
        lookAt.set(mx, my + 0.8, mz - 3);
        target.set(mx, my + 1.0, mz);
      } else if (stop.kind === "finale") {
        const fz = z - 5.5;
        const fx = pathX(fz);
        const fy = pathY(fz);
        const gate = new THREE.Group();
        gate.position.set(fx, fy, fz);
        gate.rotation.y = yaw;

        for (const s of [-3.4, 3.4]) {
          const post = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.28, 5.2, 8), wood);
          post.position.set(s, 2.6, 0);
          post.castShadow = true;
          gate.add(post);
        }
        const topBeam = new THREE.Mesh(new THREE.BoxGeometry(7.6, 0.42, 0.42), woodLight);
        topBeam.position.set(0, 5.1, 0);
        gate.add(topBeam);

        const flagCols = [0xff4d6d, 0xfacc15, 0x38bdf8, 0x4ade80, 0xc084fc];
        for (let b = 0; b < 9; b++) {
          const bx = -2.8 + b * 0.7;
          const dip = Math.sin((b / 8) * Math.PI) * 0.55;
          const flag = new THREE.Mesh(new THREE.ConeGeometry(0.26, 0.48, 3), std(flagCols[b % flagCols.length], 0.5));
          flag.rotation.x = Math.PI;
          flag.position.set(bx, 4.75 - dip, 0.24);
          gate.add(flag);
        }

        const hayMat = std(0xf2c94c, 0.9);
        for (const s of [-4.2, 4.2]) {
          const hay = new THREE.Mesh(new THREE.CylinderGeometry(0.85, 0.85, 1.1, 12), hayMat);
          hay.rotation.z = Math.PI / 2;
          hay.position.set(s, 0.85, 1.6);
          hay.castShadow = true;
          gate.add(hay);
        }
        propGroup.add(gate);

        const partyKinds = ["deer", "fox", "rabbit", "frog", "hare", "owl", "butterflies"] as const;
        partyKinds.forEach((pk, pi) => {
          const angle = -Math.PI * 0.8 + (pi / (partyKinds.length - 1)) * Math.PI * 1.6;
          const ax = fx + Math.sin(angle) * 5.8;
          const az = fz - 1.5 + Math.cos(angle) * 4.2;
          const ay = groundY(ax, az);
          const animal = spawnWoodlandAnimal(pk, stop.n, new THREE.Vector3(ax, ay, az), Math.atan2(fx - ax, fz - az));
          this.group.add(animal.group);
          this.animals.push(animal);
        });

        horseSpot.set(cx, y, z);
        lookAt.set(fx, fy + 1.5, fz);
        target.set(fx, fy + 2.0, fz);
      }

      const animalKind = ANIMAL_BY_STOP[stop.n];
      if (stop.kind !== "finale" && animalKind) {
        let ax: number;
        let az: number;
        let ay: number;
        if (animalKind === "ducks") {
          ax = biome === "swamp" ? cx + (idx % 2 === 0 ? -4.2 : 4.2) : stop.kind === "bridge" ? pathX(z - 4.8) + 4.0 : cx + 4.6;
          az = stop.kind === "bridge" ? z - 4.8 : z - 1.8;
          ay = biome === "swamp" ? SWAMP_WATER_Y + 0.04 : pathY(az) - 0.42;
        } else if (animalKind === "frog") {
          const side = idx % 2 === 0 ? -1 : 1;
          ax = cx + side * 3.4;
          az = z - 2.6;
          ay = SWAMP_WATER_Y + 0.03;
        } else if (animalKind === "eagle") {
          ax = cx;
          az = z - 6.0;
          ay = pathY(az) + 1.5;
        } else {
          const side = stop.kind === "drink" ? -1 : idx % 2 === 0 ? -1 : 1;
          ax = cx + side * (animalKind === "deer" ? 4.8 : 3.7);
          az = z - 3.6;
          ay = groundY(ax, az);
        }
        const faceYaw = Math.atan2(cx - ax, z - az) - Math.PI / 2;
        const animal = spawnWoodlandAnimal(animalKind, stop.n, new THREE.Vector3(ax, ay, az), faceYaw);
        this.group.add(animal.group);
        this.animals.push(animal);
      }

      this.group.add(propGroup);
      this.props.push({
        stop,
        group: propGroup,
        horseSpot,
        lookAt,
        target,
        ripples,
        apples,
        lanterns,
        bush,
        triggered: false,
      });
    });
  }

  resetPropsFrom(startStop: number): void {
    for (const p of this.props) {
      if (p.stop.n < startStop) continue;
      p.triggered = false;
      for (const a of p.apples) {
        a.dropped = false;
        a.vel.set(0, 0, 0);
        a.mesh.position.copy(a.start);
      }
      const biome = FOREST_STRETCHES[p.stop.land].id;
      for (const l of p.lanterns) {
        l.mat.emissiveIntensity = biome === "dark" || biome === "snow" ? 1.15 : 0.5;
        if (l.light) l.light.intensity = biome === "dark" ? 2.4 : 0.9;
      }
    }
  }

  update(t: number, dt: number, currentStop: number, horsePos: THREE.Vector3, horseEating: boolean, horseDrinking: boolean, excitedStop: number): void {
    for (const p of this.props) {
      if (Math.abs(p.stop.n - currentStop) > 3) continue;

      if (p.ripples.length > 0) {
        const active = p.stop.n === currentStop && horseDrinking;
        p.ripples.forEach((ring, i) => {
          const phase = (t * (active ? 0.9 : 0.45) + i / p.ripples.length) % 1;
          const s = 0.55 + phase * (active ? 2.6 : 1.4);
          ring.scale.set(s, s, 1);
          (ring.material as THREE.MeshBasicMaterial).opacity = (1 - phase) * (active ? 0.72 : 0.32);
        });
      }

      if (p.bush) {
        const rustle = p.stop.n === currentStop && horseEating;
        p.bush.rotation.z = rustle ? Math.sin(t * 14) * 0.065 : Math.sin(t * 1.8 + p.stop.n) * 0.015;
        p.bush.scale.y = rustle ? 1 + Math.sin(t * 11) * 0.035 : 1;
      }

      for (const a of p.apples) {
        if (!a.dropped) continue;
        a.vel.y -= 15 * dt;
        a.mesh.position.addScaledVector(a.vel, dt);
        const floor = groundY(a.mesh.position.x, a.mesh.position.z) + 0.22;
        if (a.mesh.position.y < floor) {
          a.mesh.position.y = floor;
          a.vel.y = Math.abs(a.vel.y) * 0.36;
          a.vel.x *= 0.78;
          a.vel.z *= 0.78;
        }
      }

      if (p.lanterns.length > 0 && p.triggered) {
        const pulse = 1.85 + Math.sin(t * 5.2 + p.stop.n) * 0.28;
        for (const l of p.lanterns) {
          l.mat.emissiveIntensity = pulse;
          if (l.light) l.light.intensity = 3.8 + Math.sin(t * 5.2) * 0.45;
        }
      }
    }

    // Float golden fireflies in the Dark Forest
    for (const ff of this.fireflies) {
      if (Math.abs(ff.base.z - horsePos.z) > 65) continue;
      ff.mesh.position.set(
        ff.base.x + Math.sin(t * 1.4 + ff.phase) * 0.9,
        ff.base.y + Math.sin(t * 2.1 + ff.phase * 1.3) * 0.45,
        ff.base.z + Math.cos(t * 1.2 + ff.phase) * 0.9,
      );
    }

    for (const animal of this.animals) {
      if (Math.abs(animal.stopIndex - currentStop) > 3) continue;
      animal.update(t, dt, horsePos, animal.stopIndex === excitedStop);
    }
  }
}

