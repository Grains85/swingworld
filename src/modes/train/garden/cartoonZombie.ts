// The earlier friendly, funny cartoon zombies of Zombie Field: the green party zombies in coloured jackets with a
// shirt V and red tie, glowing eyes, and a bright party-cone hat. This is the model Zombie Field built inline in
// spawnZombies() until f6f3d5d (Sat Dec 26 2026) swapped it for the sculpted "lain in the flower bed" zombies.
// Shared by Zombie Field, Garden Battle and Garden Defence. Garden Adventure and the Zombie Garden course landmarks
// keep the sculpted buildZombie in cast.ts.
// Everyone faces +z. Parts: hat (so it can fly off). Signature matches buildZombie in cast.ts.
import * as THREE from "three";
import { createContactShadow } from "../../arena/proArenaAssets";

const JACKETS = [0x4c3f6e, 0x3b4d63, 0x5c4238, 0x395449];
const HATS = [0xff6ad5, 0x56f5d5, 0xffe45e, 0x9b5de5];

/**
 * `look` picks the jacket and party-hat colours and the head tilt exactly as Zombie Field did per place in the crowd:
 * jacket JACKETS[look % 4], hat HATS[look % 4]. `clothes`, when given, recolours the jacket (Garden Battle and Garden
 * Defence tell their zombie kinds apart by clothes colour, hat and size).
 */
export function buildCartoonZombie(_hat: unknown, clothes?: number, variant = 0, _coarse = 1, look?: number): THREE.Group {
  const group = new THREE.Group();
  const place = look ?? variant;
  const skinMat = new THREE.MeshStandardMaterial({ color: 0x76cc68, roughness: 0.56 });
  const darkSkinMat = new THREE.MeshStandardMaterial({ color: 0x59a64f, roughness: 0.65 });
  const pantsMat = new THREE.MeshStandardMaterial({ color: 0x2b3248, roughness: 0.85 });
  const bootMat = new THREE.MeshStandardMaterial({ color: 0x1d1a24, roughness: 0.72 });
  const shirtMat = new THREE.MeshStandardMaterial({ color: 0xe6e0d2, roughness: 0.78 });
  const tieMat = new THREE.MeshStandardMaterial({ color: 0xd9384a, roughness: 0.55 });
  const scleraMat = new THREE.MeshStandardMaterial({ color: 0xf4ffd6, emissive: 0x99ff33, emissiveIntensity: 0.65 });
  const pupilMat = new THREE.MeshBasicMaterial({ color: 0x141022 });

  group.add(createContactShadow(0.68, 0.58));

  for (const s of [-1, 1]) {
    const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.11, 0.58, 8), pantsMat);
    leg.position.set(s * 0.18, 0.34, 0);
    const boot = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.16, 0.34), bootMat);
    boot.position.set(s * 0.18, 0.09, 0.06);
    group.add(leg, boot);
  }

  const bodyMat = new THREE.MeshStandardMaterial({
    color: clothes ?? JACKETS[((place % 4) + 4) % 4],
    roughness: 0.72,
  });
  bodyMat.name = "jacket";
  const torso = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.3, 0.78, 10), bodyMat);
  torso.scale.set(1.12, 1, 0.82);
  torso.position.set(0, 0.96, 0.02);
  torso.rotation.x = 0.1;

  const shirtV = new THREE.Mesh(new THREE.ConeGeometry(0.16, 0.34, 4), shirtMat);
  shirtV.rotation.x = Math.PI;
  shirtV.position.set(0, 1.14, 0.25);

  const tie = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.36, 0.04), tieMat);
  tie.position.set(0, 1.0, 0.29);
  tie.rotation.z = 0.1;

  for (const s of [-1, 1]) {
    const shoulder = new THREE.Mesh(new THREE.SphereGeometry(0.17, 8, 8), bodyMat);
    shoulder.position.set(s * 0.42, 1.24, 0.06);
    const arm = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.085, 0.56, 8), bodyMat);
    arm.rotation.x = Math.PI * 0.42;
    arm.rotation.z = -s * 0.12;
    arm.position.set(s * 0.44, 1.16, 0.34);
    const hand = new THREE.Mesh(new THREE.SphereGeometry(0.1, 8, 8), skinMat);
    hand.position.set(s * 0.45, 1.1, 0.62);
    group.add(shoulder, arm, hand);
  }

  const head = new THREE.Mesh(new THREE.SphereGeometry(0.35, 12, 10), skinMat);
  head.scale.set(0.96, 1.08, 0.98);
  head.position.set(0, 1.66, 0.08);
  head.rotation.z = (place % 2 === 0 ? 1 : -1) * 0.12;
  const jaw = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.16, 0.32), darkSkinMat);
  jaw.position.set(0, 1.38, 0.16);
  const brow = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.09, 0.16), darkSkinMat);
  brow.position.set(0, 1.79, 0.33);
  brow.rotation.z = (place % 2 === 0 ? 1 : -1) * 0.08;

  for (const [idx, s] of [-0.13, 0.13].entries()) {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(idx === 0 ? 0.095 : 0.08, 8, 8), scleraMat);
    eye.position.set(s, 1.68 + (idx === 0 ? 0.02 : -0.01), 0.36);
    const pupil = new THREE.Mesh(new THREE.SphereGeometry(0.042, 6, 6), pupilMat);
    pupil.position.set(s * 1.04, 1.68 + (idx === 0 ? 0.02 : -0.01), 0.43);
    group.add(eye, pupil);
  }

  const hat = new THREE.Mesh(
    new THREE.ConeGeometry(0.28, 0.5, 10),
    new THREE.MeshStandardMaterial({ color: HATS[((place % 4) + 4) % 4], roughness: 0.38 }),
  );
  hat.name = "hat";
  hat.position.set(0.04, 2.18, 0.06);
  hat.rotation.z = -0.12;
  group.add(torso, shirtV, tie, head, jaw, brow, hat);
  group.traverse((o) => {
    if ((o as THREE.Mesh).isMesh) {
      o.castShadow = true;
    }
  });
  return group;
}
