// Skogspromenad med häst: sunlit forest terrain, trees, flowers, interactive stop props, and woodland animals.
import * as THREE from "three";
import { spawnWoodlandAnimal, type WoodlandAnimal } from "./animals";
import { BRIDGE_ZS, DRINK_ZS, TRAIL_END, TRAIL_START, groundY, pathX, pathY, pathYaw, stopZ, stretchAt, stretchBlend } from "./path";
import { ANIMAL_BY_STOP, FOREST_STRETCHES, WALK_STOPS, type WalkStop } from "./story";

export type StopProp = {
  stop: WalkStop;
  group: THREE.Group;
  /** Where the horse pauses to interact (eat bush, drink brook, wait under apple tree, etc.). */
  horseSpot: THREE.Vector3;
  /** Where the horse looks while paused (bush, water cove, or forward along trail). */
  lookAt: THREE.Vector3;
  /** Where the golf ball arcs toward when the player hits a shot. */
  target: THREE.Vector3;
  /** Animated ripple meshes for drinking coves. */
  ripples: THREE.Mesh[];
  /** Apples that shake loose and bounce down when triggered. */
  apples: { mesh: THREE.Mesh; vel: THREE.Vector3; start: THREE.Vector3; dropped: boolean }[];
  /** Lantern bulbs + point lights that ignite brightly when triggered. */
  lanterns: { bulb: THREE.Mesh; mat: THREE.MeshStandardMaterial; light: THREE.PointLight | null }[];
  /** Berry bush foliage group that rustles while the horse eats. */
  bush?: THREE.Group;
  triggered: boolean;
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
  private readonly sky: THREE.Mesh;
  private readonly skyMat: THREE.ShaderMaterial;

  constructor(scene: THREE.Scene) {
    // Vivid sunlit gradient sky dome (rich blue sky + warm golden horizon for projector clarity)
    const skyGeo = new THREE.SphereGeometry(420, 24, 16);
    this.skyMat = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      uniforms: {
        topColor: { value: new THREE.Color(FOREST_STRETCHES[0].skyTop) },
        bottomColor: { value: new THREE.Color(FOREST_STRETCHES[0].skyBottom) },
      },
      vertexShader: `
        varying vec3 vWorldPos;
        void main() {
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vWorldPos = wp.xyz;
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: `
        uniform vec3 topColor;
        uniform vec3 bottomColor;
        varying vec3 vWorldPos;
        void main() {
          float h = clamp(normalize(vWorldPos).y * 1.45 + 0.12, 0.0, 1.0);
          gl_FragColor = vec4(mix(bottomColor, topColor, pow(h, 0.65)), 1.0);
        }
      `,
    });
    this.sky = new THREE.Mesh(skyGeo, this.skyMat);
    this.sky.name = "ForestSky";
    this.group.add(this.sky);

    this.buildTerrain();
    this.buildStreams();
    this.buildForestScenery();
    this.buildStopProps();
    this.buildStartPaddock();

    scene.add(this.group);
  }

  /** Smoothly tints sky and fog as the horse walks through the 6 forest stretches. */
  updateAtmosphere(x: number, y: number, z: number, fog: THREE.Fog, sun: THREE.DirectionalLight, t: number): void {
    this.sky.position.set(x, y, z);
    const { a, b, t: k } = stretchBlend(z);
    const sa = FOREST_STRETCHES[a];
    const sb = FOREST_STRETCHES[b];
    const top = new THREE.Color(sa.skyTop).lerp(new THREE.Color(sb.skyTop), k);
    const bot = new THREE.Color(sa.skyBottom).lerp(new THREE.Color(sb.skyBottom), k);
    this.skyMat.uniforms.topColor.value.copy(top);
    this.skyMat.uniforms.bottomColor.value.copy(bot);
    fog.color.copy(new THREE.Color(sa.fog).lerp(new THREE.Color(sb.fog), k));
    sun.color.copy(new THREE.Color(sa.sun).lerp(new THREE.Color(sb.sun), k));

    // Gentle shimmer on forest brooks
    for (let i = 0; i < this.waters.length; i++) {
      this.waters[i].position.y += Math.sin(t * 2.2 + i) * 0.0004;
    }
  }

  private buildTerrain(): void {
    const len = TRAIL_START - TRAIL_END;
    const width = 96;
    const segX = 56;
    const segZ = 220;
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
      const noise = Math.sin(x * 0.25 + z * 0.18) * 0.5 + 0.5;
      cTmp.copy(cGrass).lerp(cDark, noise * 0.42);

      // Warm winding woodland footpath down the center
      if (side < 2.65) {
        const edge = Math.max(0, Math.min(1, (side - 1.55) / 1.1));
        cTmp.copy(cPath).lerp(cTmp, edge * edge);
      } else if (side < 4.2) {
        // Sunlit clover/moss border
        cTmp.offsetHSL(0.01, 0.06, 0.03);
      }

      // Sandy bank near brook beds
      if (y < pathY(z) - 0.35) {
        cTmp.lerp(cSand, 0.65);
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

  private buildStreams(): void {
    const waterMat = new THREE.MeshPhysicalMaterial({
      color: 0x22c8e8,
      emissive: 0x0a4a66,
      emissiveIntensity: 0.25,
      roughness: 0.12,
      metalness: 0.08,
      transmission: 0.25,
      transparent: true,
      opacity: 0.88,
    });

    // Streams flowing underneath every footbridge
    for (const bz of BRIDGE_ZS) {
      const cx = pathX(bz);
      const y = pathY(bz) - 0.52;
      const stream = new THREE.Mesh(new THREE.PlaneGeometry(54, 6.2), waterMat);
      stream.rotation.x = -Math.PI / 2;
      stream.position.set(cx, y, bz);
      stream.receiveShadow = true;
      this.group.add(stream);
      this.waters.push(stream);
    }

    // Sparkling brook coves beside every drink stop
    for (const dz of DRINK_ZS) {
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
    const trunkBirch = std(0xf2ede4, 0.82);
    const rockMat = std(0x7c868e, 0.88);
    const flowerMats = [0xfef08a, 0xff6b9d, 0x60a5fa, 0xfb923c, 0xffffff].map((c) => std(c, 0.6));

    // Shared geometries for lightweight instanced-style forest richness
    const birchTrunkGeo = new THREE.CylinderGeometry(0.18, 0.26, 5.2, 7);
    const oakTrunkGeo = new THREE.CylinderGeometry(0.28, 0.42, 4.6, 8);
    const pineTrunkGeo = new THREE.CylinderGeometry(0.22, 0.34, 4.0, 7);
    const canopyGeo = new THREE.DodecahedronGeometry(2.1, 1);
    const coneGeo = new THREE.ConeGeometry(2.1, 5.4, 8);
    const rockGeo = new THREE.DodecahedronGeometry(0.75, 0);
    const flowerGeo = new THREE.SphereGeometry(0.16, 6, 6);

    const leafMatCache = new Map<number, THREE.MeshStandardMaterial>();
    const getLeaf = (hex: number) => {
      let m = leafMatCache.get(hex);
      if (!m) {
        m = std(hex, 0.78);
        leafMatCache.set(hex, m);
      }
      return m;
    };

    for (let z = TRAIL_START - 8; z > TRAIL_END + 14; z -= 4.2) {
      const cx = pathX(z);
      const st = FOREST_STRETCHES[stretchAt(z)];

      for (const side of [-1, 1]) {
        // Skip right side near drink coves so the horse & brook stay wide open and clear
        if (side === 1 && DRINK_ZS.some((dz) => Math.abs(z - dz) < 6.2)) continue;
        // Skip bridge crossings
        if (BRIDGE_ZS.some((bz) => Math.abs(z - bz) < 4.5)) continue;

        const dist = 5.4 + rand() * 16.5;
        const x = cx + side * dist;
        const y = groundY(x, z);
        const kind = rand();
        const scale = 0.8 + rand() * 0.55;
        const leafHex = rand() > 0.45 ? st.leafA : st.leafB;
        const leafM = getLeaf(leafHex);

        const tree = new THREE.Group();
        tree.position.set(x, y - 0.15, z);
        tree.scale.setScalar(scale);

        if (kind < 0.35) {
          // White Nordic birch
          const tr = new THREE.Mesh(birchTrunkGeo, trunkBirch);
          tr.position.y = 2.6;
          tr.castShadow = true;
          tree.add(tr);
          const c1 = new THREE.Mesh(canopyGeo, leafM);
          c1.position.set(0, 5.4, 0);
          c1.scale.set(0.95, 1.15, 0.95);
          c1.castShadow = true;
          tree.add(c1);
          const c2 = new THREE.Mesh(canopyGeo, leafM);
          c2.position.set(0.7, 4.7, 0.4);
          c2.scale.setScalar(0.68);
          tree.add(c2);
        } else if (kind < 0.7) {
          // Lush sunlit oak
          const tr = new THREE.Mesh(oakTrunkGeo, trunkOak);
          tr.position.y = 2.3;
          tr.castShadow = true;
          tree.add(tr);
          const c1 = new THREE.Mesh(canopyGeo, leafM);
          c1.position.set(0, 5.1, 0);
          c1.scale.set(1.25, 1.0, 1.2);
          c1.castShadow = true;
          tree.add(c1);
          const c2 = new THREE.Mesh(canopyGeo, leafM);
          c2.position.set(-0.9, 4.5, 0.5);
          c2.scale.setScalar(0.8);
          tree.add(c2);
        } else {
          // Tall spruce/pine
          const tr = new THREE.Mesh(pineTrunkGeo, trunkOak);
          tr.position.y = 2.0;
          tr.castShadow = true;
          tree.add(tr);
          const c1 = new THREE.Mesh(coneGeo, getLeaf(st.grassDark));
          c1.position.y = 4.4;
          c1.castShadow = true;
          tree.add(c1);
          const c2 = new THREE.Mesh(coneGeo, leafM);
          c2.position.y = 6.2;
          c2.scale.setScalar(0.76);
          tree.add(c2);
        }
        this.group.add(tree);

        // Occasional mossy boulders & wildflowers close to the path edge
        if (rand() < 0.42) {
          const rx = cx + side * (3.3 + rand() * 3.2);
          const rz = z + (rand() - 0.5) * 3;
          const rock = new THREE.Mesh(rockGeo, rockMat);
          rock.position.set(rx, groundY(rx, rz) + 0.18, rz);
          rock.scale.set(0.7 + rand() * 0.7, 0.45 + rand() * 0.45, 0.7 + rand() * 0.7);
          rock.rotation.y = rand() * Math.PI;
          rock.castShadow = true;
          rock.receiveShadow = true;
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

    WALK_STOPS.forEach((stop, idx) => {
      const z = stopZ(stop.n);
      const cx = pathX(z);
      const y = pathY(z);
      const st = FOREST_STRETCHES[stop.land];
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
        // Lush flowering berry bush right beside the horse's muzzle!
        const side = idx % 2 === 0 ? 1 : -1;
        const bx = cx + side * 2.15;
        const bz = z - 0.8;
        const by = groundY(bx, bz);
        bush = new THREE.Group();
        bush.position.set(bx, by, bz);

        const bushLeaf = std(0x28a43c, 0.75);
        const bushLight = std(0x4ade50, 0.72);
        const berryMat = std(st.berryColor, 0.35, st.berryColor, 0.18);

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

        // Juicy glowing berries dotted over the bush
        for (let b = 0; b < 14; b++) {
          const a = (b / 14) * Math.PI * 2;
          const h = 0.45 + (b % 3) * 0.28;
          const rad = 0.68 + (b % 2) * 0.22;
          const berry = new THREE.Mesh(new THREE.SphereGeometry(0.11, 8, 8), berryMat);
          berry.position.set(Math.cos(a) * rad, h, Math.sin(a) * rad);
          bush.add(berry);
        }
        propGroup.add(bush);

        horseSpot.set(cx + side * 0.6, y, z + 0.35);
        lookAt.set(bx, by + 0.55, bz);
        target.set(bx, by + 0.9, bz);
      } else if (stop.kind === "drink") {
        // Sparkling brook cove on +X side with stepping stones, reeds, and expanding water ripple rings
        const wx = cx + 3.2;
        const wz = z - 1.0;
        const wy = pathY(z) - 0.38;

        // Mossy stones around the cove
        const stoneMat = std(0x88949e, 0.84);
        for (let r = 0; r < 7; r++) {
          const a = (r / 7) * Math.PI * 2;
          const stMesh = new THREE.Mesh(new THREE.DodecahedronGeometry(0.36 + (r % 2) * 0.16, 0), stoneMat);
          stMesh.position.set(wx + Math.cos(a) * 3.1, wy + 0.15, wz + Math.sin(a) * 2.8);
          stMesh.scale.y = 0.55;
          propGroup.add(stMesh);
        }

        // Cattail reeds
        const reedMat = std(0x2f8f3c, 0.78);
        const tipMat = std(0x6b3e20, 0.9);
        for (let r = 0; r < 5; r++) {
          const rx = wx + 2.4 + Math.cos(r * 1.1) * 0.9;
          const rz = wz - 1.6 + Math.sin(r * 1.1) * 1.1;
          const stalk = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.04, 1.45, 6), reedMat);
          stalk.position.set(rx, wy + 0.65, rz);
          propGroup.add(stalk);
          const head = new THREE.Mesh(new THREE.CapsuleGeometry(0.06, 0.2, 4, 6), tipMat);
          head.position.set(rx, wy + 1.28, rz);
          propGroup.add(head);
        }

        // Expanding animated water ripples right under the horse's nose!
        const rippleMat = new THREE.MeshBasicMaterial({
          color: 0xe0faff,
          transparent: true,
          opacity: 0.65,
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

        horseSpot.set(cx + 0.95, y, z + 0.25);
        lookAt.set(cx + 2.55, wy + 0.1, z - 0.65);
        target.set(wx, wy + 0.5, wz);
      } else if (stop.kind === "apple") {
        // Lush apple tree arching over the trail with bright red hanging apples!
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
        // Charming arched mossy wooden footbridge crossing the sparkling stream!
        const bz = z - 4.8;
        const bx = pathX(bz);
        const by = pathY(bz);
        const bridge = new THREE.Group();
        bridge.position.set(bx, by, bz);
        bridge.rotation.y = pathYaw(bz);

        // Arched wooden planks
        for (let p = -5; p <= 5; p++) {
          const pz = p * 0.72;
          const arch = Math.cos((p / 5) * (Math.PI / 2)) * 0.58;
          const plank = new THREE.Mesh(new THREE.BoxGeometry(4.2, 0.16, 0.62), p % 2 === 0 ? woodLight : wood);
          plank.position.set(0, arch, pz);
          plank.castShadow = true;
          plank.receiveShadow = true;
          bridge.add(plank);
        }

        // Log railings on both sides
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
        // Enchanted wooden forest arch with hanging warm amber lanterns + fairy mushrooms!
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

          // Red-capped fairy mushrooms at the base of the arch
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

        for (const ox of [-1.7, 0, 1.7]) {
          const bulbMat = std(0xffe08a, 0.25, 0xffa820, 0.35);
          const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.28, 10, 10), bulbMat);
          bulb.position.set(ox, 3.85, 0);
          arch.add(bulb);
          const light = ox === 0 ? new THREE.PointLight(0xffb84d, 0.6, 18) : null;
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
        // Sunlit wildflower meadow with a low mossy jump log!
        const mz = z - 6.5;
        const mx = pathX(mz);
        const my = pathY(mz);

        const log = new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.3, 4.2, 8), wood);
        log.rotation.z = Math.PI / 2;
        log.rotation.y = yaw;
        log.position.set(mx, my + 0.22, mz);
        log.castShadow = true;
        propGroup.add(log);

        // Bright wildflower clusters framing the meadow jump
        const fColors = [0xfef08a, 0xff6b9d, 0x38bdf8, 0xfb923c];
        for (let f = 0; f < 16; f++) {
          const side = f % 2 === 0 ? -1 : 1;
          const fx = mx + side * (2.2 + (f % 4) * 0.65);
          const fz = mz + ((f % 5) - 2) * 1.4;
          const fl = new THREE.Mesh(new THREE.SphereGeometry(0.2, 7, 7), std(fColors[f % fColors.length], 0.55));
          fl.position.set(fx, groundY(fx, fz) + 0.2, fz);
          propGroup.add(fl);
        }

        horseSpot.set(cx, y, z);
        lookAt.set(mx, my + 0.8, mz - 3);
        target.set(mx, my + 1.0, mz);
      } else if (stop.kind === "finale") {
        // Grand Golden Woodland Paddock with festive timber arch, garlands, hay bales & apple basket!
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

        // Festive colorful bunting flags
        const flagCols = [0xff4d6d, 0xfacc15, 0x38bdf8, 0x4ade80, 0xc084fc];
        for (let b = 0; b < 9; b++) {
          const bx = -2.8 + b * 0.7;
          const dip = Math.sin((b / 8) * Math.PI) * 0.55;
          const flag = new THREE.Mesh(new THREE.ConeGeometry(0.26, 0.48, 3), std(flagCols[b % flagCols.length], 0.5));
          flag.rotation.x = Math.PI;
          flag.position.set(bx, 4.75 - dip, 0.24);
          gate.add(flag);
        }

        // Golden hay bales & apple bucket
        const hayMat = std(0xf2c94c, 0.9);
        for (const s of [-4.2, 4.2]) {
          const hay = new THREE.Mesh(new THREE.CylinderGeometry(0.85, 0.85, 1.1, 12), hayMat);
          hay.rotation.z = Math.PI / 2;
          hay.position.set(s, 0.85, 1.6);
          hay.castShadow = true;
          gate.add(hay);
        }

        propGroup.add(gate);

        // Gather ALL forest friends around the Golden Finale Paddock!
        const partyKinds = ["deer", "fox", "rabbit", "squirrel", "owl", "butterflies"] as const;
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

      // Spawn the stop's signature woodland animal right where the player can spot & enjoy it!
      const animalKind = ANIMAL_BY_STOP[stop.n];
      if (stop.kind !== "finale" && animalKind) {
        let ax: number;
        let az: number;
        let ay: number;
        if (animalKind === "ducks") {
          ax = stop.kind === "bridge" ? pathX(z - 4.8) + 4.0 : cx + 4.6;
          az = stop.kind === "bridge" ? z - 4.8 : z - 1.6;
          ay = pathY(az) - 0.42;
        } else {
          const side = stop.kind === "drink" ? -1 : idx % 2 === 0 ? -1 : 1;
          ax = cx + side * (animalKind === "deer" ? 5.0 : 3.8);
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

  /** Resets dynamic props (apples, lanterns) when starting a fresh lap or jumping to a stop. */
  resetPropsFrom(startStop: number): void {
    for (const p of this.props) {
      if (p.stop.n < startStop) continue;
      p.triggered = false;
      for (const a of p.apples) {
        a.dropped = false;
        a.vel.set(0, 0, 0);
        a.mesh.position.copy(a.start);
      }
      for (const l of p.lanterns) {
        l.mat.emissiveIntensity = 0.35;
        if (l.light) l.light.intensity = 0.6;
      }
    }
  }

  /** Animates ripples, rustling berry bushes, falling apples, lantern glow, and woodland animals. */
  update(t: number, dt: number, currentStop: number, horsePos: THREE.Vector3, horseEating: boolean, horseDrinking: boolean, excitedStop: number): void {
    // Animate stop props near the horse
    for (const p of this.props) {
      if (Math.abs(p.stop.n - currentStop) > 3) continue;

      // Water ripples when horse is drinking
      if (p.ripples.length > 0) {
        const active = p.stop.n === currentStop && horseDrinking;
        p.ripples.forEach((ring, i) => {
          const phase = ((t * (active ? 0.9 : 0.45) + i / p.ripples.length) % 1);
          const s = 0.55 + phase * (active ? 2.6 : 1.4);
          ring.scale.set(s, s, 1);
          (ring.material as THREE.MeshBasicMaterial).opacity = (1 - phase) * (active ? 0.72 : 0.32);
        });
      }

      // Berry bush gentle rustle while horse munches!
      if (p.bush) {
        const rustle = p.stop.n === currentStop && horseEating;
        p.bush.rotation.z = rustle ? Math.sin(t * 14) * 0.065 : Math.sin(t * 1.8 + p.stop.n) * 0.015;
        p.bush.scale.y = rustle ? 1 + Math.sin(t * 11) * 0.035 : 1;
      }

      // Bouncing apples once shaken loose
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

      // Warm lantern flicker once lit
      if (p.lanterns.length > 0 && p.triggered) {
        const pulse = 1.65 + Math.sin(t * 5.2 + p.stop.n) * 0.25;
        for (const l of p.lanterns) {
          l.mat.emissiveIntensity = pulse;
          if (l.light) l.light.intensity = 3.2 + Math.sin(t * 5.2) * 0.4;
        }
      }
    }

    // Animate nearby woodland animals
    for (const animal of this.animals) {
      if (Math.abs(animal.stopIndex - currentStop) > 3) continue;
      animal.update(t, dt, horsePos, animal.stopIndex === excitedStop);
    }
  }
}

