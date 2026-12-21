import * as THREE from "three";
import { createSkyDome } from "../../render/sky";
import { AaaFxSystem } from "../shared/aaaVisuals";
import { getBrushedMetalTextures, getSoftGlowTexture } from "../shared/proceduralTextures";
import { Swarm } from "./Swarm";
import { buildTrainWorldScenery, type TrainSceneryHandle } from "./trainScenery";

export const elements = [
  { impact: "ice", name: "Is", color: 0x31dfff, lift: 14 },
  { impact: "fire", name: "Eld", color: 0xff5414, lift: 19 },
  { impact: "spikes", name: "Taggar", color: 0xdc53ff, lift: 23 },
  { impact: "water", name: "Vatten", color: 0x267aff, lift: 16 },
] as const;

function golfGeometry() {
  const geo = new THREE.SphereGeometry(0.74, 160, 100);
  const pts = geo.attributes.position;
  const colors = new THREE.BufferAttribute(new Float32Array(pts.count * 3), 3);
  const centres = Array.from({ length: 252 }, (_, i) =>
    new THREE.Vector3().setFromSphericalCoords(
      1,
      Math.acos(1 - (2 * (i + 0.5)) / 252),
      i * 2.399963,
    ),
  );
  const normal = new THREE.Vector3();
  for (let i = 0; i < pts.count; i++) {
    normal.fromBufferAttribute(pts, i).normalize();
    let dot = 0;
    for (const c of centres) dot = Math.max(dot, c.dot(normal));
    const dent = Math.max(0, (dot - 0.995) / 0.005);
    normal.multiplyScalar(0.74 - 0.014 * dent);
    pts.setXYZ(i, normal.x, normal.y, normal.z);
    const shade = 1 - 0.48 * dent;
    colors.setXYZ(i, shade, shade, shade);
  }
  geo.setAttribute("color", colors);
  geo.computeVertexNormals();
  return geo;
}

const up = new THREE.Vector3(0, 1, 0);

export class TrainWorld {
  readonly scene = new THREE.Scene();
  readonly train = new THREE.Group();
  readonly sky = createSkyDome(0x0d2147, 0x2f5f8f, 0x162438);
  readonly swarm = new Swarm();
  readonly energy = new THREE.Group();
  readonly trail = new THREE.InstancedMesh(
    new THREE.CylinderGeometry(0.056, 0.056, 1, 8),
    new THREE.MeshBasicMaterial(),
    512,
  );
  private readonly scenery: TrainSceneryHandle;
  private readonly fx = new AaaFxSystem(90);
  private steamClock = 0;
  private readonly core = new THREE.Mesh(
    golfGeometry(),
    new THREE.MeshStandardMaterial({ roughness: 0.44, vertexColors: true }),
  );
  private readonly lamp = new THREE.PointLight(0xffffff, 24, 8);
  private readonly forms = elements.map(() => new THREE.Group());
  private readonly dummy = new THREE.Object3D();
  private readonly delta = new THREE.Vector3();

  constructor() {
    this.sky.scale.setScalar(1.85);
    // Gentle atmospheric depth fog that reveals mountains & pine hills without hiding the train or ball.
    this.scene.fog = new THREE.FogExp2(0x162c4d, 0.0042);

    const moon = new THREE.DirectionalLight(0xdff0ff, 2.2);
    moon.position.set(-30, 48, 22);
    const warmFill = new THREE.DirectionalLight(0xffd6a5, 0.55);
    warmFill.position.set(35, 20, -40);

    this.scenery = buildTrainWorldScenery();
    this.scene.add(
      this.sky,
      moon,
      warmFill,
      new THREE.HemisphereLight(0xcbe2ff, 0x2b4156, 1.5),
      this.scenery.group,
      this.energy,
      this.trail,
      this.swarm.bots,
      this.swarm.effects,
    );
    this.buildTrain();
    this.trail.frustumCulled = false;
    this.energy.scale.setScalar(0.52);
    this.energy.add(this.core, this.lamp, ...this.forms);
    const [ice, fire, spikes, water] = this.forms;
    const crystal = new THREE.MeshStandardMaterial({
      color: 0x56c5fe,
      flatShading: true,
      metalness: 0.25,
    });
    const shard = new THREE.OctahedronGeometry(0.13);
    for (let i = 0; i < 9; i++) {
      const flake = new THREE.Mesh(shard, crystal);
      flake.position.set(
        0.9 * Math.cos(i * 0.7),
        0.2 * Math.sin(i * 2),
        0.9 * Math.sin(i * 0.7),
      );
      flake.scale.y = 1.7;
      ice.add(flake);
    }
    const tee = new THREE.Mesh(
      new THREE.CylinderGeometry(0.28, 0.09, 0.38, 24),
      new THREE.MeshStandardMaterial({ color: 0xffae38 }),
    );
    tee.position.set(0, 0.27, -8);
    this.train.add(tee);
    tee.name = "tee";
    const spike = new THREE.ConeGeometry(0.095, 0.38, 6);
    const steel = new THREE.MeshStandardMaterial({
      color: 0xc540ff,
      metalness: 0.45,
    });
    for (let i = 0; i < 24; i++) {
      const pin = new THREE.Mesh(spike, steel);
      pin.position.setFromSphericalCoords(
        0.81,
        Math.acos(1 - (2 * (i + 0.5)) / 24),
        i * 2.4,
      );
      pin.quaternion.setFromUnitVectors(up, pin.position.clone().normalize());
      spikes.add(pin);
    }
    const flame = new THREE.ConeGeometry(0.14, 0.72, 6);
    const hot = new THREE.MeshBasicMaterial({
      color: new THREE.Color(3, 0.52, 0.025),
    });
    for (let i = 0; i < 9; i++) {
      const tongue = new THREE.Mesh(flame, hot);
      tongue.position.set(
        0.59 * Math.cos(i * 0.7),
        0.56,
        0.59 * Math.sin(i * 0.7),
      );
      tongue.rotation.z = 0.23 * Math.sin(i * 3);
      fire.add(tongue);
    }
    for (const angle of [-0.5, 0.5]) {
      const ripple = new THREE.Mesh(
        new THREE.TorusGeometry(0.86, 0.049, 8, 36),
        new THREE.MeshBasicMaterial({ color: 0x8befff }),
      );
      ripple.rotation.set(1.3, angle, 0);
      water.add(ripple);
    }
    // Reserve the near half of the depth buffer for the ball so debris
    // cannot hide it. Keep relative depth within the ball and its ornaments.
    this.energy.traverse((obj) => {
      if (!(obj instanceof THREE.Mesh)) return;
      obj.material.onBeforeCompile = (
        shader: THREE.WebGLProgramParametersWithUniforms,
      ) => {
        shader.vertexShader = shader.vertexShader.replace(
          "#include <project_vertex>",
          "#include <project_vertex>\n gl_Position.z = (gl_Position.z - gl_Position.w) * 0.5;",
        );
      };
    });
  }

  animate(dt: number, teed: boolean) {
    this.scenery.update(dt);
    this.fx.update(dt);
    this.steamClock += dt;
    if (this.steamClock >= 0.14) {
      this.steamClock = 0;
      for (const sx of [-0.98, 0.98]) {
        const exhaustWorld = new THREE.Vector3(sx, 2.48, 0.9).applyMatrix4(this.train.matrixWorld);
        this.fx.emitSteam(exhaustWorld, 0xdff0ff, 1);
      }
    }
    for (const form of this.forms)
      if (form.visible) form.rotation.y += dt * 1.5;
    this.train.getObjectByName("tee")!.visible = teed;
    if (teed) this.energy.position.y = 0.84;
  }

  roll(distance: number, heading: number) {
    const axis = new THREE.Vector3(-Math.cos(heading), 0, -Math.sin(heading));

    this.core.rotateOnWorldAxis(axis, distance / (0.74 * this.energy.scale.x));
  }

  prepare(index: number, z: number) {
    const { color } = elements[index];
    this.forms.forEach((form, i) => (form.visible = i === index));

    this.lamp.color.setHex(color);
    this.trail.material.color.setHex(color).multiplyScalar(1.75);
    this.trail.count = 0;
    this.energy.visible = true;
    this.energy.position.set(0, 0.48, z);
    this.swarm.reset(z, elements[index].impact);
  }

  trace(from: THREE.Vector3, to: THREE.Vector3) {
    const d = this.dummy;
    d.position.lerpVectors(from, to, 0.5);
    d.scale.y = this.delta.subVectors(to, from).length() + 0.03;
    d.quaternion.setFromUnitVectors(up, this.delta.normalize());
    d.updateMatrix();
    if (this.trail.count < this.trail.instanceMatrix.count) {
      this.trail.setMatrixAt(this.trail.count++, d.matrix);
      this.trail.instanceMatrix.needsUpdate = true;
    }
  }

  dispose() {
    const resources = new Set<{ dispose(): void }>();
    this.scene.traverse((obj) => {
      if (obj instanceof THREE.InstancedMesh) resources.add(obj);
      if (obj instanceof THREE.Mesh) {
        resources.add(obj.geometry);
        if (Array.isArray(obj.material)) {
          for (const m of obj.material) {
            resources.add(m);
            if ("map" in m && m.map && !(m.map as THREE.Texture).userData?.shared) resources.add(m.map as THREE.Texture);
          }
        } else {
          resources.add(obj.material);
          if ("map" in obj.material && obj.material.map && !(obj.material.map as THREE.Texture).userData?.shared) {
            resources.add(obj.material.map as THREE.Texture);
          }
        }
      }
    });
    this.fx.dispose();
    resources.forEach((r) => r.dispose());
  }

  private buildTrain(): void {
    const metalTex = getBrushedMetalTextures();
    const body = new THREE.MeshStandardMaterial({
      color: 0x456688,
      ...(metalTex ? { map: metalTex.map, bumpMap: metalTex.bumpMap, bumpScale: 0.025 } : {}),
      metalness: 0.72,
      roughness: 0.24,
    });
    const darkTrim = new THREE.MeshStandardMaterial({
      color: 0x1e2c3d,
      metalness: 0.65,
      roughness: 0.4,
    });
    const glow = new THREE.MeshStandardMaterial({
      color: 0x67f0ff,
      emissive: 0x2ad4ff,
      emissiveIntensity: 1.85,
    });
    const headlightMat = new THREE.MeshBasicMaterial({ color: 0xfff3c4 });

    const chassis = new THREE.Mesh(new THREE.BoxGeometry(2.35, 0.38, 5.2), darkTrim);
    chassis.position.set(0, 0.48, -0.2);
    const cabin = new THREE.Mesh(new THREE.BoxGeometry(2.2, 1.32, 4.4), body);
    cabin.position.set(0, 1.25, 0);
    cabin.castShadow = true;
    const roof = new THREE.Mesh(new THREE.BoxGeometry(1.75, 0.25, 3.6), darkTrim);
    roof.position.set(0, 2.02, 0.2);
    const nose = new THREE.Mesh(new THREE.BoxGeometry(1.85, 0.72, 1.25), glow);
    nose.position.set(0, 0.92, -2.55);
    const stripe = new THREE.Mesh(new THREE.BoxGeometry(2.26, 0.14, 4.25), glow);
    stripe.position.set(0, 1.44, 0);
    const visor = new THREE.Mesh(new THREE.BoxGeometry(1.7, 0.42, 0.12), glow);
    visor.position.set(0, 1.66, -2.22);

    this.train.add(chassis, cabin, roof, nose, stripe, visor);

    // Twin side steam exhaust stacks so the center sightline stays crystal clear
    for (const s of [-1, 1]) {
      const stack = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.1, 0.45, 10), darkTrim);
      stack.position.set(s * 0.98, 2.18, 0.9);
      this.train.add(stack);
    }

    // Volumetric headlight beams & halos + wheel bogies
    const beamMat = new THREE.MeshBasicMaterial({
      color: 0xfff3c4,
      transparent: true,
      opacity: 0.068,
      depthWrite: false,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
    });
    const glowTex = getSoftGlowTexture();
    for (const s of [-1, 1]) {
      const hl = new THREE.Mesh(new THREE.SphereGeometry(0.16, 10, 8), headlightMat);
      hl.position.set(s * 0.65, 0.92, -3.2);
      const beam = new THREE.Mesh(new THREE.ConeGeometry(1.35, 9.5, 14, 1, true), beamMat);
      beam.rotation.x = Math.PI / 2;
      beam.position.set(s * 0.65, 0.78, -8.2);
      this.train.add(hl, beam);
      if (glowTex) {
        const halo = new THREE.Sprite(
          new THREE.SpriteMaterial({
            map: glowTex,
            color: 0xfff0b8,
            transparent: true,
            opacity: 0.72,
            depthWrite: false,
            blending: THREE.AdditiveBlending,
          }),
        );
        halo.position.set(s * 0.65, 0.92, -3.35);
        halo.scale.set(1.8, 1.8, 1);
        this.train.add(halo);
      }
      for (const wz of [-1.5, 0, 1.5]) {
        const wheel = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.28, 0.2, 12), darkTrim);
        wheel.rotation.z = Math.PI / 2;
        wheel.position.set(s * 0.85, 0.34, wz);
        this.train.add(wheel);
      }
    }

    this.train.position.set(0, 0, 18);
    this.scene.add(this.train, this.fx.group);

    const lamp = new THREE.PointLight(0x66e7ff, 9, 20);
    lamp.position.set(0, 1.4, -2.4);
    this.train.add(lamp);
  }
}

