import * as THREE from "three";


import { Meadow } from "./Meadow";
import { createAtmosphere, type AtmosphereHandle } from "../../core/atmosphere";
import {
  buildFaluBarn,
  buildNordicSpruce,
  buildOrganicDeciduousTree,
  buildWildflowerMeadow,
  buildWoodFenceRun,
  createEquestrianHorizon,
  createPastureGroundMaterial,
} from "./ponyScenery";

export const TEE = new THREE.Vector3(0, 0, 8.4);
export const PADDOCK = { minX: -16, maxX: 16, minZ: -20, maxZ: 6.2 };

export class PaddockWorld {
  readonly meadow = new Meadow();
  readonly scene = new THREE.Scene();
  readonly sun: THREE.DirectionalLight;
  readonly ball: THREE.Mesh;
  readonly treat = new THREE.Group();
  private readonly dust: THREE.Points;
  private readonly atmosphere: AtmosphereHandle;

  private dustLife = 0;

  constructor() {
    this.scene.fog = new THREE.Fog(0xdce6d4, 175, 520);
    this.atmosphere = createAtmosphere(this.scene, "sunny-countryside", { radius: 460, horizonY: -12 });

    const hemi = new THREE.HemisphereLight(0xfff1d2, 0x99a653, 1.65);
    this.scene.add(hemi);

    this.sun = new THREE.DirectionalLight(0xffe0b0, 1.7);
    this.sun.position.set(-16, 20, -12);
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

    const rim = new THREE.DirectionalLight(0xfff4d8, 0.55);
    rim.position.set(-8, 6, 10);
    this.scene.add(rim);

    // Build a full 3D Scandinavian golden-hour pasture framing the Meadow
    this.scene.add(
      createEquestrianHorizon("nordic-farm", {
        radius: 195,
        height: 155,
        bottomY: -34,
        centerZ: -8,
      }),
    );
    const outerPasture = new THREE.Mesh(
      new THREE.PlaneGeometry(400, 400),
      createPastureGroundMaterial(40, 40, 0xf6f6ea),
    );
    outerPasture.rotation.x = -Math.PI / 2;
    outerPasture.position.set(0, -0.02, -8);
    outerPasture.receiveShadow = true;
    this.scene.add(outerPasture);
    this.scene.add(buildWoodFenceRun(-26, -24, 26, -24, "white", 3.8));
    this.scene.add(buildWoodFenceRun(-26, -24, -26, 12, "white", 3.8));
    this.scene.add(buildWoodFenceRun(26, -24, 26, 12, "white", 3.8));
    const barn = buildFaluBarn({ warmGlow: true });
    barn.position.set(-22, 0, -34);
    barn.rotation.y = 0.48;
    this.scene.add(barn);
    for (let i = 0; i < 18; i++) {
      const ang = -Math.PI * 0.95 + (i / 17) * Math.PI * 0.9;
      const dist = 30 + (i % 3) * 6.5;
      const tree =
        i % 3 === 0
          ? buildOrganicDeciduousTree("birch", i * 5 + 2).group
          : i % 3 === 1
            ? buildOrganicDeciduousTree("oak", i * 9 + 4).group
            : buildNordicSpruce(i * 11 + 1);
      const tx = Math.cos(ang) * dist;
      const tz = Math.sin(ang) * dist - 4;
      if (Math.hypot(tx - -22, tz - -34) < 10.5 || (Math.abs(tx) < 12 && tz < -18)) continue;
      tree.position.set(tx, 0, tz);
      tree.scale.setScalar(0.88 + (i % 4) * 0.14);
      this.scene.add(tree);
    }
    this.scene.add(
      buildWildflowerMeadow({
        count: 150,
        minX: -25,
        maxX: 25,
        minZ: -24,
        maxZ: 10,
        excludeRect: { minX: -5, maxX: 5, minZ: 4, maxZ: 11 },
        seed: 42,
      }),
    );
    this.scene.add(this.meadow);
    const ground = new THREE.Mesh(
      new THREE.PlaneGeometry(110, 110),
      new THREE.ShadowMaterial({ opacity: 0.55, color: 0x202810, fog: false }),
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
  }

  burstDust(at: THREE.Vector3): void {
    this.dust.position.copy(at);
    this.dust.position.y = 0.15;
    this.dustLife = 0.45;
    this.dust.visible = true;
  }

  update(dt: number): void {
    this.atmosphere.update(dt);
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
    this.atmosphere.dispose();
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
    // Panoramic 360 sky is managed by createAaaSceneHandle("countryside-golden")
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
