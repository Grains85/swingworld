import * as THREE from "three";


import { Meadow } from "./Meadow";
import {
  buildFaluBarn,
  buildWildflowerMeadow,
} from "./ponyScenery";
import { buildCosyRibbon, buildCosyWornPatch, buildCosyMeadowDressing, buildCosyLandscape, applyCosyAtmosphere, buildCosyFraming, buildCosyFence, buildCosyGate, buildCosyGround, buildCosyWoodland, buildCosyBush, mulberry32, cosyRender, rectOutside, scatterCosyDetails } from "./forest/cosyKit";

export const TEE = new THREE.Vector3(0, 0, 8.4);
export const PADDOCK = { minX: -16, maxX: 16, minZ: -20, maxZ: 6.2 };

// A mipmapped meadow tile keeps the striking lane clear without adding
// geometry or moving foliage across the ball. Vertex colours carry the paths.
function meadowTile() {
  const size = 512;
  const pixels = new Uint8Array(size * size * 4).fill(255);
  const random = mulberry32(5129);
  for (let n = 0; n < 30000; n++) {
    const x = random() * size, y = random() * size;
    const bend = random() * 5 - 2, length = 2 + random() * 7;
    const base = random() * 76 + 143;
    for (let h = 0; h < length; h++) {
      const t = h / length;
      const col = Math.floor(x + bend * t * t + size) % size;
      const row = Math.floor(y + h) % size;
      const i = (row * size + col) * 4;
      pixels[i] = Math.min(255, base + 48 * t);
      pixels[i+1] = Math.min(255, base + 31 * t);
      pixels[i+2] = base - 16;
    }
  }
  const tile = new THREE.DataTexture(pixels, size, size);
  tile.wrapS = tile.wrapT = THREE.RepeatWrapping;
  tile.repeat.setScalar(520 / 4.5);
  tile.generateMipmaps = true;
  tile.minFilter = THREE.LinearMipmapLinearFilter;
  tile.magFilter = THREE.LinearFilter;
  tile.anisotropy = 4;
  tile.needsUpdate = true;
  return tile;
}

export class PaddockWorld {
  readonly meadow = new Meadow();
  readonly scene = new THREE.Scene();
  readonly sun: THREE.DirectionalLight;
  readonly ball: THREE.Mesh;
  readonly treat = new THREE.Group();
  private readonly dust: THREE.Points;

  private dustLife = 0;
  private cosyAnimals: { update(t: number, dt: number, horsePos: THREE.Vector3, excited: boolean): void }[] = [];
  private cosyClock = 0;

  constructor() {

    const hemi = new THREE.HemisphereLight(0xfff1d2, 0x99a653, 1.25);
    this.scene.add(hemi);

    this.sun = new THREE.DirectionalLight(0xffdfaa, 2.25);
    this.sun.position.set(-14, 14, -19);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(2048, 2048);
    this.sun.shadow.camera.near = 2;
    this.sun.shadow.camera.far = 70;
    this.sun.shadow.camera.left = -28;
    this.sun.shadow.camera.right = 28;
    this.sun.shadow.camera.top = 28;
    this.sun.shadow.camera.bottom = -28;
    this.sun.shadow.bias = -0.0008;
    this.scene.add(this.sun);
    this.scene.add(this.sun.target);

    const fill = new THREE.DirectionalLight(0xd7e6ff, 0.85);
    fill.position.set(12, 8, -6);
    this.scene.add(fill);

    const rim = new THREE.DirectionalLight(0xffefd7, 0.76);
    rim.position.set(-8, 6, 10);
    this.scene.add(rim);

    // Shared cosy horse look from Horse Forest Walk: vivid vertex-coloured grass, honey-brown
    // fences, cream birches and rounded oaks, flowers, hay and woodland animals.
    const field = buildCosyGround({
        size: 520,
        centerZ: -8,
        y: -0.02,
        segments: 190,
        patches: [
          {
            kind: "path",
            halfWidth: 1.15,
            feather: 0.7,
            points: [
              { x: -9, z: 26 }, { x: -12, z: 17 }, { x: -16, z: 9 }, { x: -19, z: 1 }, { x: -22.5, z: -8 }, { x: -19, z: -18 }, { x: -12, z: -25.5 },
              { x: -3, z: -27 }, { x: 0, z: -24 },
            ],
          },
          // worn sand patches and a winding path through the foreground meadow (visual only)
          { kind: "path", halfWidth: 1.15, feather: 0.7, points: [{ x: -3, z: 24 }, { x: -5.5, z: 17 }, { x: -3.5, z: 11 }, { x: -6.5, z: 5 }, { x: -9, z: -2 }, { x: -12, z: -9 }] },
          { kind: "path", halfWidth: 0.7, feather: 0.6, points: [{ x: 6, z: 22 }, { x: 8.5, z: 15 }, { x: 7, z: 9 }, { x: 10, z: 2 }, { x: 13, z: -6 }] },
          { kind: "circle", x: -14, z: 12, r: 2.2, feather: 1.0 },
          { kind: "circle", x: 15.5, z: 9, r: 1.8, feather: 0.9 },
          { kind: "circle", x: 3, z: -14, r: 2.0, feather: 1.0 },
          { kind: "circle", x: -17, z: -6, r: 1.6, feather: 0.8 },
          {
            kind: "path",
            halfWidth: 0.95,
            feather: 0.7,
            points: [{ x: 0, z: -24 }, { x: 8, z: -27 }, { x: 17, z: -25 }, { x: 23, z: -16 }, { x: 22, z: -4 }, { x: 24, z: 8 }],
          },
        ],
        hills: { flat: rectOutside(-34, 34, -46, 22), amplitude: 4.2 },
    });
    if (field.material instanceof THREE.MeshStandardMaterial) field.material.map = meadowTile();
    this.scene.add(field);
    this.scene.add(buildCosyFence(-26, -24, 26, -24));
    this.scene.add(buildCosyFence(-26, -24, -26, 12));
    this.scene.add(buildCosyFence(26, -24, 26, 12));
    const gate = buildCosyGate(6.4, 4.6);
    gate.position.set(0, 0, -24);
    this.scene.add(gate);
    const wood = buildCosyWoodland({
      seed: 160,
      minX: -150,
      maxX: 150,
      minZ: -170,
      maxZ: 40,
      spacing: 6.2,
      keepOut: (x, z) =>
        (x > -31 && x < 31 && z > -29 && z < 18) ||
        (x > -29 && x < -15 && z > -41 && z < -27) ||
        (Math.abs(x) < 5.5 && z > -36 && z < -24),
      animals: [
        { kind: "rabbit", x: -29, z: -12, faceYaw: 1.2 },
        { kind: "deer", x: 33, z: -30, faceYaw: -2.2 },
        { kind: "fox", x: -36, z: -30, faceYaw: 1.8 },
        { kind: "squirrel", x: 29.5, z: -4, faceYaw: -1.4 },
      ],
    });
    this.scene.add(wood.group);
    this.cosyAnimals = wood.animals;
    {
      const rnd = mulberry32(5);
      for (const side of [-1, 1]) {
        for (let i = 0; i < 5; i++) {
          const bush = buildCosyBush(rnd);
          const z = -20 + i * 6.5 + rnd() * 2;
          bush.position.set(side * (27.6 + rnd() * 1.2), 0, z);
          bush.scale.setScalar(1.3 + rnd() * 0.7);
          this.scene.add(bush);
        }
      }
      for (const [bx, bz, sc] of [[-24, 9, 1.5], [25, 7, 1.4], [-27, 1, 1.2], [27.5, -2, 1.3], [-20, -25.5, 1.2], [21, -26, 1.4], [-12, -26.5, 1.5], [13, -26.8, 1.3], [-30, -8, 1.6], [30.5, -14, 1.4]] as const) {
        const bush = buildCosyBush(rnd);
        bush.position.set(bx, 0, bz);
        bush.scale.setScalar(sc);
        this.scene.add(bush);
      }
    }
    // Bushes, rocks and flower clumps along the fences and out in the meadow (never on the ponies or the ball line).
    this.scene.add(
      scatterCosyDetails({
        seed: 41,
        count: 150,
        area: { minX: -70, maxX: 70, minZ: -80, maxZ: 24 },
        keepOut: (x, z) =>
          (x > -25.5 && x < 25.5 && z > -23.5 && z < 12 && Math.abs(x) < 17.5) ||
          (x > -29 && x < -15 && z > -41 && z < -27) ||
          (Math.abs(x) < 6 && z > -30 && z < -23),
      }),
    );
    const barn = buildFaluBarn({ warmGlow: true });
    barn.position.set(-22, 0, -34);
    barn.rotation.y = 0.48;
    this.scene.add(barn);
    this.scene.add(
      buildWildflowerMeadow({
        count: 150,
        minX: -25,
        maxX: 25,
        minZ: -24,
        maxZ: 10,
        excludeRect: { minX: -5, maxX: 5, minZ: 4, maxZ: 11 },
        seed: 42,
        dropAboveZ: -1,
      }),
    );
    // The old blade-grass meadow (noisy, yellow-green) is kept only for its contact logic.
    this.meadow.visible = false;
    this.scene.add(this.meadow);
    const ground = new THREE.Mesh(
      new THREE.PlaneGeometry(110, 110),
      new THREE.ShadowMaterial({ opacity: 0.28, color: 0x202810, fog: false }),
    );
    ground.rotation.x = -Math.PI / 2;
    ground.receiveShadow = true;
    this.scene.add(ground);

    this.ball = new THREE.Mesh(
      new THREE.SphereGeometry(0.09, 24, 18),
      new THREE.MeshStandardMaterial({ color: 0xf7f4ea, roughness: 0.32, metalness: 0.04 }),
    );
    this.ball.castShadow = true;
    this.ball.position.set(TEE.x, 0.09, TEE.z);
    this.scene.add(this.ball);

    this.treat.add(this.makeApple());
    this.treat.add(this.makeCarrot());
    this.treat.visible = false;
    this.scene.add(this.treat);

    this.dust = this.createDust();
    this.scene.add(this.dust);

    applyCosyAtmosphere(this.scene, { fogNear: 120, fogFar: 420 });
    // Bounce warm light into the pony’s face from the player side.
    rim.color.setHex(0xffeed2);
    rim.intensity = 1.15;
    rim.position.set(-4, 5, 12);
    this.scene.add(buildCosyFraming({ seed: 306, camX: 0, camZ: 12.8, side: 12.5, fenceReturns: false }));
    // Structural cosy landscape shared with Hopptavling: side banks, wooded hillside, foreground trees and canopy.
    this.scene.add(buildCosyLandscape({ seed: 515, camZ: 12.8, sideX: 30 }).group);
    // Winding sandy path from the foreground (left of the tee) up to the wooden arch, plus worn patches.
    this.scene.add(buildCosyRibbon({
      halfWidth: 1.25,
      feather: 0.35,
      color: 0xe9a84f,
      points: [{ x: -8.6, z: 13.5 }, { x: -7.6, z: 8.5 }, { x: -8.4, z: 3.5 }, { x: -6.6, z: -2 }, { x: -7.4, z: -8 }, { x: -5.2, z: -14 }, { x: -2.4, z: -19 }, { x: -0.4, z: -22.6 }],
    }));
    for (const [px, pz, rx, rz] of [[6.4, 4.2, 1.9, 1.3], [-8.6, -4.5, 1.6, 1.1], [7.2, -9, 2.0, 1.3], [-9.5, 6.5, 1.5, 1.0], [5.6, -16, 1.7, 1.1]] as const) {
      this.scene.add(buildCosyWornPatch(px, pz, rx, rz));
    }
    this.scene.add(buildCosyMeadowDressing({
      seed: 611,
      bushes: [[-10.2, 3.2, 1.6], [-10.6, -1.5, 1.5], [9.6, 2.6, 1.6], [10.2, -2.5, 1.5], [-10.5, -12, 1.8], [10.5, -13, 1.8]],
      hay: [[6.6, 6.2], [-9.6, -7.5]],
      troughs: [[7.4, -5.2, 0.25], [-10.2, -16, -0.3]],
      clover: [[-7.2, 7.6], [5.4, 8.4], [7.0, 0.5], [-7.8, -3.5], [6.2, -12], [-6.8, -11]],
      flowerAreas: [
        { minX: -7.2, maxX: -4.2, minZ: 1, maxZ: 9, count: 14 },
        { minX: 3.4, maxX: 7.6, minZ: 3.8, maxZ: 9, count: 15 },
        { minX: -9, maxX: -5, minZ: -16, maxZ: -6, count: 4 },
        { minX: 5, maxX: 9, minZ: -16, maxZ: -8, count: 4 },
      ],
    }));
  }

  burstDust(at: THREE.Vector3): void {
    this.dust.position.copy(at);
    this.dust.position.y = 0.15;
    this.dustLife = 0.45;
    this.dust.visible = true;
  }

  update(dt: number): void {
    this.cosyClock += dt;
    for (const a of this.cosyAnimals) a.update(this.cosyClock, dt, this.ball.position, false);
    if (this.dustLife > 0) {
      this.dustLife -= dt;
      this.dust.position.y += dt * 0.4;
      const mat = this.dust.material as THREE.PointsMaterial;
      mat.opacity = Math.max(0, this.dustLife * 1.6);
      if (this.dustLife <= 0) this.dust.visible = false;
    }
  }

  showTreat(kind: "apple" | "carrot", at: THREE.Vector3): void {
    this.treat.visible = true;
    this.treat.position.copy(at);
    this.treat.children[0].visible = kind === "apple";
    this.treat.children[1].visible = kind === "carrot";
  }

  hideTreat(): void {
    this.treat.visible = false;
  }

  setFeedView(feed: boolean): void {
    this.ball.visible = !feed;

  }

  dispose(): void {
    this.sun.shadow.dispose();
    if (this.scene.background instanceof THREE.Texture && !this.scene.background.userData?.shared) this.scene.background.dispose();
    this.scene.traverse((obj) => {
      const mesh = obj as THREE.Mesh;
      if (mesh.isMesh) {
        mesh.geometry.dispose();
        const materials = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
        for (const material of materials) {
          const map = (material as THREE.MeshBasicMaterial).map;
          if (map && !map.userData?.shared) map.dispose();
          material.dispose();
        }
      }
    });
  }

  frameLandscape(_camera: THREE.PerspectiveCamera): void {
    // The cosy Forest Walk sky dome follows the camera by itself.
  }

  prepareRender(renderer: THREE.WebGLRenderer): void {
    cosyRender(renderer, this.scene);
  }

  private makeApple(): THREE.Group {
    const g = new THREE.Group();
    const body = new THREE.Mesh(
      new THREE.SphereGeometry(0.055, 12, 10),
      new THREE.MeshStandardMaterial({ color: 0xc4332a, roughness: 0.4 }),
    );
    const stem = new THREE.Mesh(
      new THREE.CylinderGeometry(0.01, 0.012, 0.06, 6),
      new THREE.MeshStandardMaterial({ color: 0x4a2e16 }),
    );
    stem.position.y = 0.06;
    g.add(body, stem);
    return g;
  }

  private makeCarrot(): THREE.Group {
    const g = new THREE.Group();
    const body = new THREE.Mesh(
      new THREE.ConeGeometry(0.03, 0.16, 8),
      new THREE.MeshStandardMaterial({ color: 0xe07a22, roughness: 0.5 }),
    );
    body.rotation.x = Math.PI;
    const tops = new THREE.Mesh(
      new THREE.ConeGeometry(0.05, 0.08, 6),
      new THREE.MeshStandardMaterial({ color: 0x3f8a32 }),
    );
    tops.position.y = 0.12;
    g.add(body, tops);
    g.visible = false;
    return g;
  }

  private createDust(): THREE.Points {
    const count = 40;
    const positions = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      positions[i * 3] = (Math.random() - 0.5) * 0.8;
      positions[i * 3 + 1] = Math.random() * 0.3;
      positions[i * 3 + 2] = (Math.random() - 0.5) * 0.8;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(positions, 3));
    const points = new THREE.Points(
      geo,
      new THREE.PointsMaterial({ color: 0xcbb48a, size: 0.12, transparent: true, opacity: 0, depthWrite: false }),
    );
    points.visible = false;
    return points;
  }
}
