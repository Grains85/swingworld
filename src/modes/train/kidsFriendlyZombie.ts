import * as THREE from "three";

/**
 * Kids Garden Adventure: one friendly zombie instead of the sculpted, torn one.
 * Mint skin, purple clothes, a bigger round head, big round white eyes, a closed smile and a yellow chest bullseye.
 * Built facing +z, feet at y = 0, about as tall as the sculpted zombie it replaces. Adult mode never builds it.
 */
export type KidsFriendlyZombie = { group: THREE.Group; head: THREE.Group; arms: [THREE.Group, THREE.Group]; legs: [THREE.Group, THREE.Group] };

export function buildKidsFriendlyZombie(): KidsFriendlyZombie {
  const mat = (color: number, rough = 0.6) => new THREE.MeshStandardMaterial({ color, roughness: rough, metalness: 0 });
  const flat = (color: number) => new THREE.MeshBasicMaterial({ color, toneMapped: false });
  const skin = mat(0x83df98, 0.55);
  skin.emissive.set(0x173d20);
  // slight warm rim separates the green head and arms from the green garden
  skin.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace("#include <opaque_fragment>",
      "float kidsRim = pow(1.0 - abs(dot(normalize(normal), normalize(vViewPosition))), 2.2);\noutgoingLight += vec3(1.0, 0.91, 0.48) * kidsRim * 0.38;\n#include <opaque_fragment>");
  };
  skin.customProgramCacheKey = () => "kids-friendly-skin-rim";
  const cloth = mat(0x7651c9, 0.7);
  const clothDark = mat(0x5d3da8, 0.7);
  const shoe = mat(0x4a2f8c, 0.6);
  const g = new THREE.Group();
  g.name = "kids-friendly-zombie";

  // legs and round shoes
  const legs: THREE.Group[] = [];
  for (const s of [-1, 1]) {
    const leg = new THREE.Group();
    leg.position.set(s * 0.2, 0.95, 0);
    const limb = new THREE.Mesh(new THREE.CapsuleGeometry(0.15, 0.55, 6, 14), clothDark);
    limb.position.y = -0.42;
    const foot = new THREE.Mesh(new THREE.SphereGeometry(0.2, 18, 12), shoe);
    foot.scale.set(1, 0.62, 1.45);
    foot.position.set(0, -0.84, 0.08);
    leg.add(limb, foot);
    g.add(leg);
    legs.push(leg);
  }

  // rounded purple body with a small collar
  const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.46, 0.62, 8, 24), cloth);
  body.position.y = 1.42;
  body.scale.set(1.05, 1, 0.86);
  g.add(body);
  const collar = new THREE.Mesh(new THREE.TorusGeometry(0.25, 0.06, 8, 24), clothDark);
  collar.rotation.x = Math.PI / 2;
  collar.position.set(0, 1.98, 0.02);
  g.add(collar);

  // arms with round hands
  const arms: THREE.Group[] = [];
  for (const s of [-1, 1]) {
    const arm = new THREE.Group();
    arm.position.set(s * 0.5, 1.78, 0.02);
    const limb = new THREE.Mesh(new THREE.CapsuleGeometry(0.12, 0.5, 6, 14), cloth);
    limb.position.set(s * 0.06, -0.34, 0.04);
    limb.rotation.z = s * 0.18;
    const hand = new THREE.Mesh(new THREE.SphereGeometry(0.15, 16, 12), skin);
    hand.position.set(s * 0.12, -0.68, 0.06);
    arm.add(limb, hand);
    g.add(arm);
    arms.push(arm);
  }

  // chest bullseye, facing the player
  const bull = new THREE.Group();
  bull.name = "kids-chest-bullseye";
  const ring = (r: number, color: number, z: number) => {
    const mesh = new THREE.Mesh(new THREE.CircleGeometry(r, 40), flat(color));
    mesh.position.z = z;
    return mesh;
  };
  bull.add(ring(1.0, 0x25204b, 0), ring(0.90, 0xffda27, 0.004), ring(0.72, 0xfff9dd, 0.008), ring(0.55, 0xffda27, 0.012), ring(0.32, 0xfff9dd, 0.016), ring(0.12, 0xffda27, 0.020));
  bull.position.set(0, 1.42, 0.425);
  bull.scale.setScalar(0.667);
  g.add(bull);

  // bigger round head (about 35 % larger than the sculpted one), hair tuft, ears
  const head = new THREE.Group();
  head.name = "head";
  head.position.set(0, 2.42, 0.02);
  const skull = new THREE.Mesh(new THREE.SphereGeometry(0.56, 32, 24), skin);
  skull.scale.set(1.02, 0.96, 0.96);
  head.add(skull);
  for (const s of [-1, 1]) {
    const ear = new THREE.Mesh(new THREE.SphereGeometry(0.13, 14, 10), skin);
    ear.position.set(s * 0.55, -0.02, 0);
    ear.scale.set(0.6, 1, 0.8);
    head.add(ear);
  }
  const tuft = new THREE.Mesh(new THREE.SphereGeometry(0.16, 14, 10), mat(0x3f8f55, 0.8));
  tuft.scale.set(1.4, 0.7, 0.8);
  tuft.position.set(0.02, 0.53, -0.04);
  head.add(tuft);

  // big round white eyes with dark pupils and a sparkle
  for (const s of [-1, 1]) {
    const white = new THREE.Mesh(new THREE.SphereGeometry(0.17, 22, 16), flat(0xffffff));
    white.scale.set(1, 1.08, 0.45);
    white.position.set(s * 0.2, 0.07, 0.47);
    const pupil = new THREE.Mesh(new THREE.SphereGeometry(0.085, 18, 12), flat(0x17304d));
    pupil.scale.set(1, 1.1, 0.45);
    pupil.position.set(s * 0.2, 0.06, 0.535);
    const spark = new THREE.Mesh(new THREE.SphereGeometry(0.03, 10, 8), flat(0xffffff));
    spark.position.set(s * 0.2 - 0.03, 0.1, 0.565);
    head.add(white, pupil, spark);
    const cheek = new THREE.Mesh(new THREE.SphereGeometry(0.09, 14, 10), flat(0xff9fb0));
    cheek.scale.set(1.2, 0.7, 0.3);
    cheek.position.set(s * 0.36, -0.12, 0.42);
    head.add(cheek);
  }
  // closed, friendly smile
  const smile = new THREE.Mesh(
    new THREE.TubeGeometry(new THREE.CatmullRomCurve3([
      new THREE.Vector3(-0.2, -0.14, 0.47), new THREE.Vector3(-0.1, -0.22, 0.51),
      new THREE.Vector3(0, -0.245, 0.52), new THREE.Vector3(0.1, -0.22, 0.51), new THREE.Vector3(0.2, -0.14, 0.47),
    ]), 18, 0.028, 8, false),
    flat(0x17304d),
  );
  head.add(smile);
  g.add(head);

  g.traverse((o) => { const mesh = o as THREE.Mesh; if (mesh.isMesh) { mesh.castShadow = true; mesh.receiveShadow = true; } });
  return { group: g, head, arms: [arms[0], arms[1]], legs: [legs[0], legs[1]] };
}
