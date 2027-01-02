import { fitRidingTack } from "./StableCare";
import { dress, herd, type PonyChoice } from "./herd";
import { getSoftGlowTexture } from "../shared/proceduralTextures";
import * as THREE from "three";
import { clone as cloneSkinned } from "three/addons/utils/SkeletonUtils.js";
import type { GLTF } from "three/addons/loaders/GLTFLoader.js";
import { findClip } from "../../core/assets";
import { damp } from "../../core/events";

export type HorseClip =
  | "Idle"
  | "Idle_2"
  | "Idle_Headlow"
  | "Trot"
  | "Walk"
  | "Gallop"
  | "Eating"
  | "Idle_HitReact_Left"
  | "Idle_HitReact_Right";

const CLIP_NAMES: HorseClip[] = [
  "Idle",
  "Idle_2",
  "Idle_Headlow",
  "Walk",
  "Gallop",
  "Eating",
  "Idle_HitReact_Left",
  "Idle_HitReact_Right",
];

export class HorseActor {
  readonly root = new THREE.Group();
  readonly name: string;
  readonly id: PonyChoice;
  private readonly groundContact: THREE.Mesh;
  private fleece?: THREE.Mesh;
  chosen = false;
  busy = false;
  home = new THREE.Vector3();
  wanderTarget = new THREE.Vector3();
  private readonly mixer: THREE.AnimationMixer;
  private readonly actions = new Map<HorseClip, THREE.AnimationAction>();
  private current: HorseClip | null = null;
  private readonly visual: THREE.Object3D;
  private readonly head: THREE.Object3D | null;
  private readonly neck: THREE.Object3D | null;
  private facingOffset = 0;
  private lookWeight = 0;
  private lookTarget: THREE.Vector3 | null = null;
  private yaw = 0;
  private gallopTimer = 0;
  private blinkIn = 0.5 + Math.random() * 3;
  private readonly blinkTargets: { weights: number[]; index: number }[] = [];
  private earClock = Math.random() * 4;
  private readonly leftEar: THREE.Object3D | null;
  private readonly rightEar: THREE.Object3D | null;
  private readonly tail1: THREE.Object3D | null;
  private readonly tail2: THREE.Object3D | null;
  private tailApplied = false;
  private readonly tail1Base = new THREE.Quaternion();
  private readonly tail2Base = new THREE.Quaternion();
  private tailClock = Math.random() * 6;
  private celebrateTimer = 0;
  private celebrateDuration = 1.15;
  private baseVisualY = 0;
  private readonly celebrateSparks: { mesh: THREE.Mesh; vel: THREE.Vector3; life: number }[] = [];
  onHoof: (() => void) | null = null;

  constructor(gltf: GLTF, id: PonyChoice) {
    this.id = id;
    this.name = herd[id].name;
    this.visual = cloneSkinned(gltf.scene);
    this.root.add(this.visual);
    this.visual.traverse((obj) => {
      if (!(obj instanceof THREE.Mesh)) return;
      dress(obj, id);
      if (obj.material.name === "Sol_Fleece") this.fleece = obj;
      if (obj.material instanceof THREE.MeshStandardMaterial) {
        const src = obj.material;
        const m = new THREE.MeshPhysicalMaterial({
          name: src.name,
          color: src.color.clone(),
          map: src.map,
          normalMap: src.normalMap,
          bumpMap: src.bumpMap,
          bumpScale: src.bumpScale,
          roughnessMap: src.roughnessMap,
          metalnessMap: src.metalnessMap,
          vertexColors: src.vertexColors,
          // Solid body: GLB exports can flag opaque parts as transparent /
          // back-faced, which makes the horse look hollow up close.
          side: src.side === THREE.BackSide ? THREE.FrontSide : src.side,
          transparent: false,
          opacity: 1,
          depthWrite: true,
          alphaTest: src.transparent ? Math.max(src.alphaTest, 0.5) : src.alphaTest,
        });
        if (m.name === "Sol_Eyes") {
          m.roughness = 0.08;
          m.metalness = 0.08;
          m.clearcoat = 1.0;
          m.clearcoatRoughness = 0.06;
          m.envMapIntensity = 1.75;
        } else if (m.name === "Sol_Flax") {
          m.roughness = 0.6;
          m.metalness = 0.02;
          m.sheen = 0.38;
          m.sheenRoughness = 0.55;
          m.sheenColor = new THREE.Color(0xfff4dc);
          m.envMapIntensity = 1.1;
        } else if (m.name === "Sol_Velvet") {
          m.roughness = 0.74;
          m.metalness = 0.01;
          m.sheen = 0.55;
          m.sheenRoughness = 0.62;
          m.sheenColor = new THREE.Color(0xffe9dc);
          m.envMapIntensity = 0.92;
        } else {
          m.roughness = Math.min(src.roughness, 0.54);
          m.metalness = 0.02;
          m.sheen = 0.48;
          m.sheenRoughness = 0.42;
          m.sheenColor = new THREE.Color(0xfff1d6);
          m.clearcoat = 0.14;
          m.clearcoatRoughness = 0.38;
          m.envMapIntensity = 1.2;
        }
        obj.material = m;
      }
      obj.castShadow = true;
      obj.receiveShadow = true;
      const index = obj.morphTargetDictionary?.Blink;
      if (
        index !== undefined &&
        obj.morphTargetInfluences &&
        obj.material.name === "Sol_Eyes"
      ) {
        this.blinkTargets.push({ weights: obj.morphTargetInfluences, index });
      }
    });
    this.mixer = new THREE.AnimationMixer(this.visual);
    for (const clipName of CLIP_NAMES) {
      const clip = findClip(gltf.animations, clipName);
      if (!clip) continue;
      const action = this.mixer.clipAction(clip);
      action.enabled = true;
      this.actions.set(clipName, action);
    }

    this.fitToGround();
    const glowTex = getSoftGlowTexture();
    const contactShadow = new THREE.Mesh(
      new THREE.PlaneGeometry(1.55, 2.05),
      new THREE.MeshBasicMaterial({
        color: 0x16220e,
        ...(glowTex ? { alphaMap: glowTex } : {}),
        transparent: true,
        opacity: 0.42,
        depthWrite: false,
      }),
    );
    contactShadow.rotation.x = -Math.PI / 2;
    contactShadow.position.set(0, 0.018, 0.04);
    this.groundContact = contactShadow;
    this.root.add(contactShadow);
    this.head = this.visual.getObjectByName("Head") ?? null;
    this.neck =
      this.visual.getObjectByName("Neck2") ??
      this.visual.getObjectByName("Neck1") ??
      null;
    this.leftEar =
      this.visual.getObjectByName("Ear1.L") ??
      this.visual.getObjectByName("Ear2.L") ??
      null;
    this.rightEar =
      this.visual.getObjectByName("Ear1.R") ??
      this.visual.getObjectByName("Ear2.R") ??
      null;
    this.tail1 = this.visual.getObjectByName("Tail1") ?? null;
    this.tail2 = this.visual.getObjectByName("Tail2") ?? null;
    this.baseVisualY = this.visual.position.y;
    this.computeFacing();
    const jump = findClip(gltf.animations, "Gallop_Jump");
    if (jump) {
      this.jumpDuration = jump.duration;
      for (const track of jump.tracks) {
        const name = track.name.split(".")[0];
        if (!/^(Front|Back)(Upper|Lower)?Leg[LR]$/.test(name) || !track.name.endsWith(".quaternion")) continue;
        const bone = this.visual.getObjectByName(name);
        if (bone) this.jumpJoints.push({
          bone, rest: new THREE.Quaternion(),
          curve: new THREE.QuaternionLinearInterpolant(track.times, track.values, 4),
        });
      }
    }
    this.play("Idle_Headlow", 0);
  }

  get position(): THREE.Vector3 {
    return this.root.position;
  }

  play(name: HorseClip, fade = 0.22): void {
    if (this.current === name) return;
    const next = this.actions.get(name) ?? this.actions.get("Idle");
    if (!next) return;
    const prev = this.current ? this.actions.get(this.current) : undefined;
    next.reset();
    next.setEffectiveWeight(1);
    next.play();
    if (prev && fade > 0) {
      next.crossFadeFrom(prev, fade, false);
    } else if (prev) {
      prev.stop();
    }
    this.current = name;
  }

  /** Drive a racing stride without speeding up the idle animation or crossfade.
   * Return the side of each half-stride for hoof audio and dust. */
  updateRaceStride(dt: number, speed: number, startPhase: number): number {
    const action = this.actions.get("Gallop");
    if (speed <= 0 || !action || action.getClip().duration <= 0) {
      this.play("Idle");
      this.update(dt);
      return 0;
    }
    const starting = this.current !== "Gallop";
    this.play("Gallop", .14);
    const duration = action.getClip().duration;
    if (starting) action.time = startPhase * duration;
    // The arcade boost compresses several seconds of travel. Keep the
    // animation readable at top speed and let it ease back into a canter.
    const cadence = 1.25 + 1.12 * THREE.MathUtils.smoothstep(speed, 4, 38);
    action.setEffectiveTimeScale(duration * cadence);
    const left = action.time < duration / 2;
    this.update(dt);
    if (left === (action.time < duration / 2)) return 0;
    return left ? 1 : -1;
  }

  setLookTarget(target: THREE.Vector3 | null): void {
    this.lookTarget = target;
  }

  faceToward(point: THREE.Vector3, dt: number, rate = 6): void {
    const dx = point.x - this.root.position.x;
    const dz = point.z - this.root.position.z;
    if (dx * dx + dz * dz < 0.0001) return;
    const desired = Math.atan2(dx, dz);
    this.yaw = dampAngle(this.yaw, desired, rate, dt);
    this.root.rotation.y = this.yaw + this.facingOffset;
  }

  private moveSpeed = 0;
  private gaitGallop = false;

  // Sol's walk has 28 intervals. The hind hooves peak seven intervals
  // after their opposite forefeet. Advance only the hind tracks to form
  // two diagonal beats. Never mutate the shared walk used by other horses.
  prepareTrot(): void {
    const walk = this.actions.get("Walk")?.getClip();
    if (!walk || this.actions.has("Trot")) return;
    const trot = walk.clone();
    trot.name = "Trot";
    for (const track of trot.tracks) {
      if (!/^Back(Upper|Lower)?Leg[LR]\.quaternion$/.test(track.name)) continue;
      const curve = new THREE.QuaternionLinearInterpolant(track.times, track.values.slice(), 4);
      for (let i=0; i<track.times.length; i++) {
        const t = (track.times[i] + walk.duration / 4) % walk.duration;
        track.values.set(curve.evaluate(t), i*4);
      }
    }
    this.actions.set("Trot", this.mixer.clipAction(trot));
  }

  /** Smoothly accelerates/decelerates toward target; never overshoots. */
  moveToward(target: THREE.Vector3, speed: number, dt: number, arrive = 2.5, trot = false): number {
    const dx = target.x - this.root.position.x;
    const dz = target.z - this.root.position.z;
    const dist = Math.hypot(dx, dz);
    const desired = dist < 0.001 ? 0 : speed * Math.min(1, Math.max(0.18, dist / arrive));
    this.moveSpeed = damp(this.moveSpeed, desired, 3.2, dt);
    if (dist < 0.001) return 0;
    if (dist > 0.25) this.faceToward(target, dt, 4.5);
    const step = Math.min(dist, this.moveSpeed * dt);
    this.root.position.x += (dx / dist) * step;
    this.root.position.z += (dz / dist) * step;
    // Keep a small speed band between changing up and down.
    if (this.gaitGallop && this.moveSpeed < 2.6) this.gaitGallop = false;
    else if (!this.gaitGallop && this.moveSpeed > 3.6) this.gaitGallop = true;
    if (this.gaitGallop) {
      const action = trot ? this.actions.get("Trot") : undefined;
      this.play(action ? "Trot" : "Gallop", 0.35);
      // One full diagonal cycle per three metres, including the deceleration.
      if (action) action.timeScale = this.moveSpeed * action.getClip().duration / 3;
      this.gallopTimer += dt;
      if (this.gallopTimer > (action ? 1.5 / this.moveSpeed : .28)) {
        this.gallopTimer = 0;
        this.onHoof?.();
      }
    } else {
      this.play("Walk", 0.35);
    }
    return dist - step;
  }

  stopMoving(): void {
    this.moveSpeed = 0;
    this.gaitGallop = false;
  }

  /** Joyful celebratory double-hop prance with golden sparkle burst! */
  celebrate(duration = 1.15): void {
    this.celebrateDuration = Math.max(0.45, duration);
    this.celebrateTimer = this.celebrateDuration;
    const sparkColors = [0xffd84a, 0xff7eb6, 0x7ce8ff, 0xfff8d2];
    for (let i = 0; i < 14; i++) {
      const ang = (i / 14) * Math.PI * 2 + Math.random() * 0.4;
      const spd = 1.2 + Math.random() * 1.6;
      const mesh = new THREE.Mesh(
        new THREE.OctahedronGeometry(0.08 + Math.random() * 0.05, 0),
        new THREE.MeshBasicMaterial({
          color: sparkColors[i % sparkColors.length],
          transparent: true,
          opacity: 0.95,
        }),
      );
      mesh.position.set(Math.cos(ang) * 0.35, 1.05 + Math.random() * 0.45, Math.sin(ang) * 0.35);
      this.root.add(mesh);
      this.celebrateSparks.push({
        mesh,
        vel: new THREE.Vector3(Math.cos(ang) * spd, 2.2 + Math.random() * 1.8, Math.sin(ang) * spd),
        life: 0.75 + Math.random() * 0.45,
      });
    }
  }

  mouthWorld(target: THREE.Vector3): THREE.Vector3 {
    if (this.head) {
      // World matrices are only refreshed when the scene is drawn; without this the muzzle is where
      // it was a frame ago, and a ball carried at a gallop judders against the mouth.
      this.head.updateWorldMatrix(true, false);
      // The bundled GLBs have their muzzle at ~0.011 along Head's local Y.
      return this.head.localToWorld(target.set(0, 0.013, 0));
    }
    target.copy(this.root.position);
    target.y += 1.1;
    return target;
  }

  private jumpDuration = 0;
  private readonly jumpJoints: {
    bone: THREE.Object3D;
    rest: THREE.Quaternion;
    curve: THREE.QuaternionLinearInterpolant;
  }[] = [];
  private readonly pose = new THREE.Quaternion();
  private posing = false;

  /** Sample only leg rotations after the gait mixer. The course owns the
   * trajectory, so the authored Body translation must not add another lift. */
  poseJump(u: number) {
    if (u <= 0 || u >= 1) return;
    this.groundContact.visible = false;
    // Sol's 35-interval clip crouches at 7, peaks at 18 and lands at 29.
    const time = this.jumpDuration * (7 + 22*u) / 35;
    const weight = THREE.MathUtils.smoothstep(Math.min(u,1-u),0,.22);
    for (const {bone, rest, curve} of this.jumpJoints) {
      if (!this.posing) rest.copy(bone.quaternion);
      this.pose.fromArray(curve.evaluate(time)).normalize();
      bone.quaternion.slerpQuaternions(rest,this.pose,weight);
    }
    this.posing = true;
  }

  update(dt: number): void {
    if (this.posing) for (const joint of this.jumpJoints) joint.bone.quaternion.copy(joint.rest);
    this.groundContact.visible = true;
    this.posing = false;
    // Take last frame's head turn off again before the animation runs. The turn is added on top of
    // the animated pose; a clip that does not drive the neck (eating, the idle reactions) leaves the
    // bone as it was, and the turn then piled up frame after frame until the head spun right round.
    if (this.lookApplied) {
      if (this.neck) this.neck.quaternion.copy(this.neckBase);
      if (this.head) this.head.quaternion.copy(this.headBase);
      this.lookApplied = false;
    }
    if (this.tailApplied) {
      if (this.tail1) this.tail1.quaternion.copy(this.tail1Base);
      if (this.tail2) this.tail2.quaternion.copy(this.tail2Base);
      this.tailApplied = false;
    }
    this.mixer.update(dt);
    this.updateIdleLife(dt);
    const wantLook = this.lookTarget ? 1 : 0;
    this.lookWeight = damp(this.lookWeight, wantLook, 5, dt);
    if (this.lookWeight > 0.01 && this.lookTarget) {
      if (this.neck) this.neckBase.copy(this.neck.quaternion);
      if (this.head) this.headBase.copy(this.head.quaternion);
      this.lookApplied = true;
      this.applyLook(this.lookTarget, this.lookWeight, dt);
    } else {
      this.lookYaw = damp(this.lookYaw, 0, 7, dt);
      this.lookPitch = damp(this.lookPitch, 0, 7, dt);
    }
  }

  private removeTack?: () => void;
  saddleUp() { this.removeTack ??= fitRidingTack(this.root); }

  dispose(): void {
    this.removeTack?.();
    for (const s of this.celebrateSparks) {
      s.mesh.removeFromParent();
      s.mesh.geometry.dispose();
      (s.mesh.material as THREE.Material).dispose();
    }
    this.celebrateSparks.length = 0;
    this.mixer.stopAllAction();
    this.visual.traverse((obj) => {
      if (obj instanceof THREE.SkinnedMesh) obj.skeleton.dispose();
    });
    this.root.removeFromParent();
  }

  private updateIdleLife(dt: number): void {
    this.blinkIn -= dt;
    if (this.blinkIn < -0.21) this.blinkIn = 2.4 + Math.random() * 3.2;
    const blink = Math.max(0, 1 - Math.abs(this.blinkIn + 0.09) / 0.09);
    for (const { weights, index } of this.blinkTargets)
      weights[index] = Math.sin((blink * Math.PI) / 2);

    this.earClock += dt;
    this.tailClock += dt * (this.celebrateTimer > 0 ? 4.8 : this.gaitGallop ? 3.2 : 1.55);

    const earAmp = this.celebrateTimer > 0 ? 0.18 : 0.09;
    const twitch = Math.sin(this.earClock * 1.9) * earAmp + Math.sin(this.earClock * 0.65) * 0.04;
    if (this.leftEar) this.leftEar.rotation.z = twitch;
    if (this.rightEar) this.rightEar.rotation.z = -twitch;

    // Gentle rhythmic tail swish (saved/restored per frame so it never accumulates)
    const swish = Math.sin(this.tailClock * 1.45) * (this.celebrateTimer > 0 ? 0.2 : 0.08);
    if (this.tail1 || this.tail2) {
      if (this.tail1) this.tail1Base.copy(this.tail1.quaternion);
      if (this.tail2) this.tail2Base.copy(this.tail2.quaternion);
      this.tailApplied = true;
      if (this.tail1) this.tail1.rotateY(swish);
      if (this.tail2) this.tail2.rotateY(swish * 0.7);
    }

    // Joyful celebratory double-hop prance
    if (this.celebrateTimer > 0) {
      this.celebrateTimer = Math.max(0, this.celebrateTimer - dt);
      const t = 1 - this.celebrateTimer / this.celebrateDuration;
      const bounce = Math.abs(Math.sin(t * Math.PI * 2)) * (1 - t * 0.35);
      this.visual.position.y = this.baseVisualY + bounce * 0.42;
      this.visual.rotation.x = -bounce * 0.18;
      if (this.celebrateTimer === 0) {
        this.visual.position.y = this.baseVisualY;
        this.visual.rotation.x = 0;
      }
    } else {
      // Subtle alive breathing rise when standing
      const breath = Math.sin(this.earClock * 1.35) * 0.012;
      this.visual.position.y = this.baseVisualY + breath;
      this.visual.rotation.x = 0;
    }

    // Update celebration sparkle particles
    for (let i = this.celebrateSparks.length - 1; i >= 0; i--) {
      const s = this.celebrateSparks[i];
      s.life -= dt;
      if (s.life <= 0) {
        s.mesh.removeFromParent();
        s.mesh.geometry.dispose();
        (s.mesh.material as THREE.Material).dispose();
        this.celebrateSparks.splice(i, 1);
        continue;
      }
      s.vel.y -= 4.2 * dt;
      s.mesh.position.addScaledVector(s.vel, dt);
      s.mesh.rotation.y += dt * 5;
      s.mesh.rotation.x += dt * 3.5;
      const mat = s.mesh.material as THREE.MeshBasicMaterial;
      mat.opacity = Math.min(1, s.life * 1.6);
    }
  }

  private lookYaw = 0;
  private lookPitch = 0;
  private lookApplied = false;
  private readonly neckBase = new THREE.Quaternion();
  private readonly headBase = new THREE.Quaternion();
  private readonly lookFrom = new THREE.Vector3();

  private applyLook(target: THREE.Vector3, weight: number, dt: number): void {
    const bone = this.neck ?? this.head;
    if (!bone) return;
    const world = bone.getWorldPosition(this.lookFrom);
    const toX = target.x - world.x;
    const toY = target.y - world.y;
    const toZ = target.z - world.z;
    const localYaw = Math.atan2(toX, toZ) - this.yaw;
    const wrapped = Math.atan2(Math.sin(localYaw), Math.cos(localYaw));
    // A horse does not look at what is behind it. Straight behind, the turn flips between hard left and
    // hard right on the smallest change of heading (the head shook while galloping away from the viewer),
    // so the turn fades to nothing past the shoulder and what is left is eased in over a few frames.
    const side = Math.abs(wrapped);
    const ahead = 1 - THREE.MathUtils.smoothstep(side, 1.2, 2.2);
    this.lookYaw = damp(this.lookYaw, THREE.MathUtils.clamp(wrapped, -0.7, 0.7) * ahead, 7, dt);
    this.lookPitch = damp(this.lookPitch, THREE.MathUtils.clamp(-toY * 0.15 + 0.12, -0.25, 0.45) * ahead, 7, dt);
    const yaw = this.lookYaw;
    const pitch = this.lookPitch;
    bone.rotateY(yaw * 0.35 * weight);
    bone.rotateX(-pitch * 0.25 * weight);
    if (this.head && this.head !== bone) {
      this.head.rotateY(THREE.MathUtils.clamp(yaw, -0.5, 0.5) * 0.25 * weight);
      this.head.rotateX(-pitch * 0.2 * weight);
    }
  }

  detail(camera: THREE.Vector3) {
    if (this.fleece)
      this.fleece.visible = this.position.distanceToSquared(camera) < 155;
  }

  private fitToGround(): void {
    this.visual.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(this.visual);
    const size = box.getSize(new THREE.Vector3());
    const height = Math.max(size.y, 0.001);
    const spec = herd[this.id];
    const scale = spec.height / height;
    this.visual.scale.x *= spec.width;
    this.visual.scale.z *= spec.length;
    this.visual.scale.multiplyScalar(scale);
    this.visual.updateMatrixWorld(true);
    const fitted = new THREE.Box3().setFromObject(this.visual);
    this.visual.position.y -= fitted.min.y;
  }

  private computeFacing(): void {
    this.visual.updateMatrixWorld(true);
    const head = this.visual.getObjectByName("Head");
    const tail =
      this.visual.getObjectByName("Tail1") ??
      this.visual.getObjectByName("Back");
    if (!head || !tail) {
      this.facingOffset = 0;
      return;
    }
    const hp = new THREE.Vector3();
    const tp = new THREE.Vector3();
    head.getWorldPosition(hp);
    tail.getWorldPosition(tp);
    const forward = hp.sub(tp);
    this.facingOffset = forward.z >= 0 ? 0 : Math.PI;
  }
}

function dampAngle(
  current: number,
  target: number,
  lambda: number,
  dt: number,
): number {
  const delta = Math.atan2(
    Math.sin(target - current),
    Math.cos(target - current),
  );
  return current + delta * (1 - Math.exp(-lambda * dt));
}
