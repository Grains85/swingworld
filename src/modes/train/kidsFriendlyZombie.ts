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
  skin.emissive.set(0x000000);
  const shadeCharacter = (m: THREE.MeshStandardMaterial): void => {
    m.toneMapped = false;
    m.onBeforeCompile = (shader) => {
      shader.fragmentShader = shader.fragmentShader.replace("#include <opaque_fragment>", [
        "vec3 charN = normalize(normal);",
        "float charD = dot(charN, normalize(vec3(0.72, 0.62, 0.32)));",
        "outgoingLight = mix(diffuseColor.rgb * vec3(0.48, 0.55, 0.65), diffuseColor.rgb, smoothstep(-0.35, 0.45, charD));",
        "float charRim = pow(1.0 - abs(charN.z), 2.0) * smoothstep(0.0, 0.7, charN.x * 0.7 + charN.y * 0.7);",
        "outgoingLight = mix(outgoingLight, vec3(1.0, 0.88, 0.40), charRim * 0.78);",
        "#include <opaque_fragment>"
      ].join("\n"));
    };
    m.customProgramCacheKey = () => "kids-character-directional-r16j";
  };
  shadeCharacter(skin);
  const cloth = mat(0x7651c9, 0.7);
  const clothDark = mat(0x5d3da8, 0.7);
  const shoe = mat(0x4a2f8c, 0.6);
  shadeCharacter(cloth); shadeCharacter(clothDark); shadeCharacter(shoe);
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
  body.scale.set(1.22, 1, 0.86);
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
    const material = flat(color);
    material.fog = false;
    const mesh = new THREE.Mesh(new THREE.CircleGeometry(r, 64), material);
    mesh.position.z = z;
    return mesh;
  };
  {
    const c = document.createElement("canvas");
    c.width = c.height = 256;
    const x = c.getContext("2d")!;
    const g = x.createRadialGradient(128, 128, 96, 128, 128, 128);
    g.addColorStop(0, "rgba(255,226,120,.62)");
    g.addColorStop(.35, "rgba(255,226,120,.38)");
    g.addColorStop(1, "rgba(255,226,120,0)");
    x.fillStyle = g; x.fillRect(0, 0, 256, 256);
    const map = new THREE.CanvasTexture(c);
    map.colorSpace = THREE.SRGBColorSpace;
    const halo = new THREE.Mesh(new THREE.CircleGeometry(1.30, 64), new THREE.MeshBasicMaterial({
      map, transparent: true, depthWrite: false, toneMapped: false, fog: false,
    }));
    halo.name = "kids-bullseye-halo";
    halo.position.z = -0.10;
    halo.renderOrder = 5;
    halo.raycast = () => {};
    bull.add(halo);
  }
  bull.add(
    ring(1.0, 0x302052, 0),
    ring(0.939, 0xffcb29, 0.004),
    ring(0.675, 0xfffdf2, 0.008),
    ring(0.405, 0xffcb29, 0.012),
    ring(0.255, 0xfffdf2, 0.016),
    ring(0.17, 0xf23b42, 0.020)
  );
  bull.position.set(0, 1.42, 0.425);
  bull.position.z = 0.66;
  bull.scale.setScalar(0.667);
  g.add(bull);

  // bigger round head (about 35 % larger than the sculpted one), hair tuft, ears
  const head = new THREE.Group();
  head.name = "head";
  head.position.set(0, 2.48, 0.02);
  head.scale.setScalar(0.92);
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

  // longer legs and outstretched arms keep the whole character readable around the big bullseye
  const lift = 0.55;
  for (const part of [body, collar, head, bull, ...arms]) part.position.y += lift;
  body.scale.set(1.65, 1.08, .90);
  for (let i = 0; i < legs.length; i++) {
    const leg = legs[i];
    const s = i === 0 ? -1 : 1;
    leg.position.set(s * .27, .95 + lift, 0);
    const limb = leg.children[0] as THREE.Mesh;
    limb.geometry.dispose();
    limb.geometry = new THREE.CapsuleGeometry(.15, .55 + lift, 8, 16);
    limb.position.y = -.42 - lift / 2;
    leg.children[1].position.y = -.84 - lift;
    leg.rotation.z = -s * .12;
  }
  arms.forEach((arm, i) => {
    const s = i === 0 ? -1 : 1;
    arm.position.x = s * .70;
    arm.rotation.z = s * 1.05;
  });
  g.traverse((o) => { const mesh = o as THREE.Mesh; if (mesh.isMesh) { mesh.castShadow = true; mesh.receiveShadow = true; } });
  return { group: g, head, arms: [arms[0], arms[1]], legs: [legs[0], legs[1]] };
}
