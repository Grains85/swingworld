import { rainbowFunnel } from "./rainbow";
import * as THREE from "three";
import { createAtmosphere, type AtmosphereHandle } from "../../core/atmosphere";
import { AaaFxSystem } from "../shared/aaaVisuals";
import { getBrushedMetalTextures, getSoftGlowTexture } from "../shared/proceduralTextures";
import { RescuedCrew } from "./rescuedCrew";
import { Swarm } from "./Swarm";
import { buildTrainWorldScenery, type TrainSceneryHandle } from "./trainScenery";

export const elements = [
  { impact: "ice", name: "Is", nameEn: "Ice", color: 0x31dfff, lift: 14 },
  { impact: "fire", name: "Eld", nameEn: "Fire", color: 0xff5414, lift: 19 },
  { impact: "spikes", name: "Taggar", nameEn: "Spikes", color: 0xdc53ff, lift: 23 },
  { impact: "water", name: "Vatten", nameEn: "Water", color: 0x267aff, lift: 16 },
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
  readonly atmosphere: AtmosphereHandle;
  readonly swarm: Swarm;
  readonly energy = new THREE.Group();
  readonly trail = new THREE.InstancedMesh(
    new THREE.CylinderGeometry(0.056, 0.056, 1, 8),
    new THREE.MeshBasicMaterial(),
    512,
  );
  private readonly scenery: TrainSceneryHandle;
  private readonly fx = new AaaFxSystem(90);
  /** The robots the players have rescued, riding on the roof. */
  readonly crew = new RescuedCrew();
  private cosmicTime = 0;
  private steamClock = 0;
  private readonly core = new THREE.Mesh(
    golfGeometry(),
    new THREE.MeshStandardMaterial({ roughness: 0.44, vertexColors: true }),
  );
  readonly rainbow = rainbowFunnel();
  readonly vortex = new THREE.Group();
  private readonly tnt = new THREE.Group();
  private tntLabel?: THREE.CanvasTexture;
  private readonly lamp = new THREE.PointLight(0xffffff, 24, 8);
  private readonly forms = elements.map(() => new THREE.Group());
  private readonly dummy = new THREE.Object3D();
  private readonly delta = new THREE.Vector3();

  constructor(software = false) {
    this.swarm = new Swarm(software);
    this.atmosphere = createAtmosphere(this.scene, "industrial-dusk", { radius: 440, centerZ: -40 });
    // Gentle atmospheric depth fog that reveals mountains & pine hills without hiding the train or ball.
    this.scene.fog = new THREE.FogExp2(0x1e2b3e, 0.0021);

    const moon = new THREE.DirectionalLight(0xcbe2ff, 1.35);
    moon.position.set(-28, 48, 24);
    const warmFill = new THREE.DirectionalLight(0xffa95e, 1.05);
    warmFill.position.set(38, 22, -45);

    this.scenery = buildTrainWorldScenery(software);
    this.scene.add(
      // atmosphere attached via createAtmosphere
      moon,
      warmFill,
      new THREE.HemisphereLight(0xb8d4f5, 0x2b3642, 0.95),
      this.scenery.group,
      this.energy,
      this.trail,
      this.swarm.bots,
      this.swarm.distant,
      this.swarm.effects,
      this.swarm.bomb.points,
    );
    this.buildTrain();
    this.train.add(this.crew.group);
    this.trail.frustumCulled = false;
    this.energy.scale.setScalar(0.52);
    this.scene.add(this.lamp,this.rainbow);
    this.rainbow.visible=false;
    this.energy.add(this.core, ...this.forms, this.tnt);
    this.energy.add(this.vortex);
    this.vortex.visible = false;
    this.vortex.add(new THREE.Mesh(new THREE.SphereGeometry(.74, 24, 16),
      new THREE.MeshBasicMaterial({ color: 0x060219 })));
    for (let i = 0; i < 3; i++) {
      const ring = new THREE.Mesh(new THREE.TorusGeometry(.78 + .19*i, .055 - .011*i, 8, 64),
        new THREE.MeshBasicMaterial({ color: [0xffe6ff,0xa336ff,0x44edff][i] }));
      ring.material.color.multiplyScalar(3);
      if (i) ring.rotation.set(1.05, 0, i === 1 ? .45 : -.45, "ZXY");
      this.vortex.add(ring);
    }
    this.tnt.visible = false;
    this.tnt.name = "TNT";
    const shell = new THREE.Mesh(this.core.geometry, new THREE.MeshStandardMaterial({
      color: 0xff2417, emissive: 0x810400, roughness: .48, vertexColors: true,
    }));
    this.tnt.add(shell);
    // Keep the fuse and printed band facing the player as the underlying ball rolls.
    if (typeof document !== "undefined") {
      const canvas = document.createElement("canvas");
      canvas.width = 512;
      canvas.height = 192;
      const ctx = canvas.getContext("2d");
      if (ctx) {
        ctx.fillStyle = "#fff4d2";
        ctx.fillRect(0, 0, 512, 192);
        ctx.strokeStyle = "#420e0d";
        ctx.lineWidth = 12;
        ctx.strokeRect(4, 4, 504, 184);
        ctx.font = "1000 176px Arial, sans-serif";
        ctx.textAlign = "center";
        ctx.fillStyle = "#24111a";
        ctx.fillText("TNT", 256, 159, 460);
        this.tntLabel = new THREE.CanvasTexture(canvas);
        this.tntLabel.colorSpace = THREE.SRGBColorSpace;
        const band = new THREE.Mesh(new THREE.PlaneGeometry(1.34, .50),
          new THREE.MeshBasicMaterial({ map: this.tntLabel, toneMapped: false }));
        band.position.z = .75;
        this.tnt.add(band);
      }
    }
    const fuse = new THREE.Mesh(new THREE.CylinderGeometry(.047,.06,.36,8), new THREE.MeshBasicMaterial({ color: 0x301f1a }));
    fuse.position.set(.085,.84,0);
    fuse.rotation.z = -.48;
    const spark = new THREE.Mesh(new THREE.OctahedronGeometry(.125), new THREE.MeshBasicMaterial({ color: 0xffdf36 }));
    spark.position.set(.17,1.02,0);
    this.tnt.add(fuse, spark);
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
      ripple.name = "train-water-reticle";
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
    if (this.rainbow.visible) {
      this.rainbow.rotation.y -= dt*5;
      if (this.energy.visible) {
        this.rainbow.position.copy(this.energy.position);
        this.rainbow.position.y -= .43;
      }
    }
    this.scenery.update(dt);
    this.atmosphere.update(dt);
    this.fx.update(dt);
    this.crew.update(dt);
    if (this.vortex.visible) this.discRotation.setFromAxisAngle(this.axisZ, this.cosmicTime += dt * 2.4);
    this.steamClock += dt;
    if (this.steamClock >= 0.14) {
      this.steamClock = 0;
      // kids Robotfältet: no steam clouds in front of the celebrating robot
      for (const sx of [-0.98, 0.98]) {
        const exhaustWorld = new THREE.Vector3(sx, 2.48, 0.9).applyMatrix4(this.train.matrixWorld);
        if (!this.swarm.kidsLayout) this.fx.emitSteam(exhaustWorld, 0xdff0ff, 1);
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

  private readonly discRotation = new THREE.Quaternion();
  private readonly axisZ = new THREE.Vector3(0,0,1);
  faceCharge(camera: THREE.Camera, flashAge = -1) {
    // Removing a light changes shader variants on every lit mesh. Keep
    // the same light count through impact and fade its intensity instead.
    this.lamp.position.copy(this.energy.position);
    const flash = flashAge >= 0 && flashAge < .34;
    this.lamp.distance = flash ? 32 : 8;
    this.lamp.intensity = this.energy.visible ? 24 : 0;
    if (flash) {
      this.lamp.position.y += 4;
      this.lamp.color.setHex(0xe4baff);
      this.lamp.intensity = 1400 * (1 - flashAge / .34) ** 2;
    }
    if (this.vortex.visible) this.vortex.quaternion.copy(camera.quaternion).multiply(this.discRotation);
    if (this.tnt.visible) this.tnt.quaternion.copy(camera.quaternion);
  }

  prepare(index: number, z: number, tnt = false, vortex = false, rainbow = false) {
    this.rainbow.visible=rainbow;
    this.rainbow.scale.set(.18,.12,.18);
    this.rainbow.position.set(0,.05,z);
    const { color } = elements[index];
    this.tnt.visible = tnt;
    this.vortex.visible = vortex;
    this.vortex.scale.setScalar(1);
    this.core.visible = !tnt && !vortex;
    this.forms.forEach((form, i) => (form.visible = !rainbow && !tnt && !vortex && i === index));

    this.lamp.color.setHex(vortex ? 0xad44ff : tnt ? 0xff3721 : color);
    this.trail.material.color.setHex(vortex ? 0xad44ff : tnt ? 0xff3721 : color).multiplyScalar(1.75);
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
    this.tntLabel?.dispose();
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
    this.atmosphere.dispose();
    this.fx.dispose();
    this.swarm.bomb.dispose();
    this.crew.dispose();
    resources.forEach((r) => r.dispose());
  }

  private buildTrain(): void {
    buildLocomotive(this.train);
    this.train.position.set(0, 0, 18);
    this.scene.add(this.train, this.fx.group);
  }
}

/** Shared by the swarm field and the approach to each roof duel. */
export function buildLocomotive(train: THREE.Group): void {
    const metalTex = getBrushedMetalTextures();
    const body = new THREE.MeshPhysicalMaterial({
      color: 0x3b5d82,
      ...(metalTex ? { map: metalTex.map, bumpMap: metalTex.bumpMap, bumpScale: 0.03 } : {}),
      metalness: 0.8,
      roughness: 0.22,
      clearcoat: 0.8,
      clearcoatRoughness: 0.16,
    });
    const steelTrim = new THREE.MeshPhysicalMaterial({
      color: 0xaec4dc,
      ...(metalTex ? { map: metalTex.map, bumpMap: metalTex.bumpMap, bumpScale: 0.02 } : {}),
      metalness: 0.88,
      roughness: 0.18,
      clearcoat: 0.5,
    });
    const darkTrim = new THREE.MeshStandardMaterial({
      color: 0x1a2534,
      metalness: 0.72,
      roughness: 0.34,
    });
    const glow = new THREE.MeshStandardMaterial({
      color: 0x7ef5ff,
      emissive: 0x2ad8ff,
      emissiveIntensity: 2.2,
      roughness: 0.15,
    });
    const warmWindow = new THREE.MeshStandardMaterial({
      color: 0xffe4a8,
      emissive: 0xffa63b,
      emissiveIntensity: 2.0,
      roughness: 0.12,
    });
    const headlightMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(2.2, 2.0, 1.4) });

    // Heavy bogie chassis & armored side skirts
    const chassis = new THREE.Mesh(new THREE.BoxGeometry(2.42, 0.36, 5.8), darkTrim);
    chassis.position.set(0, 0.46, -0.1);
    const cabin = new THREE.Mesh(new THREE.BoxGeometry(2.22, 1.24, 4.5), body);
    cabin.position.set(0, 1.22, 0.05);
    cabin.castShadow = true;

    // Beveled aerodynamic roof cowling & vent housing (stays <= y=2.12 for clear camera sightline)
    const roof = new THREE.Mesh(new THREE.CylinderGeometry(0.92, 1.12, 4.2, 8).rotateX(Math.PI / 2), darkTrim);
    roof.scale.set(1.0, 0.24, 1.0);
    roof.position.set(0, 1.92, 0.15);

    // Sculpted sloped nose cowling & chrome grille ribs
    const noseMain = new THREE.Mesh(new THREE.BoxGeometry(1.96, 0.88, 1.45), body);
    noseMain.position.set(0, 0.96, -2.55);
    const noseSlope = new THREE.Mesh(new THREE.CylinderGeometry(0.74, 1.02, 1.35, 8).rotateX(Math.PI / 2), steelTrim);
    noseSlope.scale.set(1.05, 0.52, 1.0);
    noseSlope.position.set(0, 1.18, -2.65);

    // Front cowcatcher & buffer beam
    const bufferBeam = new THREE.Mesh(new THREE.BoxGeometry(2.38, 0.24, 0.35), darkTrim);
    bufferBeam.position.set(0, 0.52, -3.28);
    const cowcatcher = new THREE.Mesh(new THREE.ConeGeometry(1.18, 0.85, 4).rotateY(Math.PI / 4).rotateX(-Math.PI / 2), steelTrim);
    cowcatcher.scale.set(1.0, 0.45, 0.9);
    cowcatcher.position.set(0, 0.34, -3.52);

    // Glowing HDR plasma racing stripes & panoramic cab visor
    const stripe = new THREE.Mesh(new THREE.BoxGeometry(2.28, 0.11, 4.4), glow);
    stripe.position.set(0, 1.36, 0.05);
    const trimRail = new THREE.Mesh(new THREE.BoxGeometry(2.3, 0.07, 4.55), steelTrim);
    trimRail.position.set(0, 0.88, 0.05);
    const visor = new THREE.Mesh(new THREE.BoxGeometry(1.76, 0.38, 0.14), warmWindow);
    visor.position.set(0, 1.62, -2.22);

    train.add(chassis, cabin, roof, noseMain, noseSlope, bufferBeam, cowcatcher, stripe, trimRail, visor);

    // Warm lit passenger/engineer side windows along the flanks
    for (const s of [-1, 1]) {
      for (const wz of [-1.2, 0.1, 1.4]) {
        const win = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.36, 0.82), warmWindow);
        win.position.set(s * 1.12, 1.54, wz);
        train.add(win);
      }
      // Twin side steam exhaust stacks so the center sightline stays crystal clear
      const stack = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.1, 0.46, 12), darkTrim);
      stack.position.set(s * 0.98, 2.08, 0.9);
      const stackRim = new THREE.Mesh(new THREE.TorusGeometry(0.13, 0.025, 8, 16), steelTrim);
      stackRim.rotation.x = Math.PI / 2;
      stackRim.position.set(s * 0.98, 2.31, 0.9);
      train.add(stack, stackRim);

      // Front chrome buffers
      const buf = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.1, 0.28, 10).rotateX(Math.PI / 2), steelTrim);
      buf.position.set(s * 0.82, 0.54, -3.52);
      train.add(buf);
    }

    // Volumetric headlight beams, chrome housings & flanged wheel bogies
    const beamMat = new THREE.MeshBasicMaterial({
      color: 0xfff3c4,
      transparent: true,
      opacity: 0.075,
      depthWrite: false,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
    });
    const glowTex = getSoftGlowTexture();
    for (const s of [-1, 1]) {
      const housing = new THREE.Mesh(new THREE.CylinderGeometry(0.19, 0.21, 0.22, 14).rotateX(Math.PI / 2), steelTrim);
      housing.position.set(s * 0.68, 0.96, -3.22);
      const hl = new THREE.Mesh(new THREE.SphereGeometry(0.15, 12, 10), headlightMat);
      hl.position.set(s * 0.68, 0.96, -3.31);
      const beam = new THREE.Mesh(new THREE.ConeGeometry(1.4, 10.5, 16, 1, true), beamMat);
      beam.rotation.x = Math.PI / 2;
      beam.position.set(s * 0.68, 0.8, -8.5);
      beam.name = "train-headlight-beam";
      train.add(housing, hl, beam);
      if (glowTex) {
        const halo = new THREE.Sprite(
          new THREE.SpriteMaterial({
            map: glowTex,
            color: 0xffeeb4,
            transparent: true,
            opacity: 0.78,
            depthWrite: false,
            blending: THREE.AdditiveBlending,
          }),
        );
        halo.position.set(s * 0.68, 0.96, -3.4);
        halo.scale.set(2.0, 2.0, 1);
        train.add(halo);
      }
      for (const wz of [-1.8, -0.5, 0.9, 2.1]) {
        const wheel = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.3, 0.16, 16), steelTrim);
        wheel.rotation.z = Math.PI / 2;
        wheel.position.set(s * 0.92, 0.32, wz);
        const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.14, 0.2, 10), darkTrim);
        hub.rotation.z = Math.PI / 2;
        hub.position.set(s * 0.92, 0.32, wz);
        train.add(wheel, hub);
      }
    }

    const lamp = new THREE.PointLight(0x66e7ff, 10, 22);
    lamp.position.set(0, 1.4, -2.6);
    train.add(lamp);
}
