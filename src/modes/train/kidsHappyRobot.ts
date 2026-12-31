import * as THREE from "three";

/** Rounded toy robot for Robotfältet kids mode. The same model celebrates with both arms raised. */
export function buildKidsHappyRobot(cheer = false): THREE.Group {
  const g = new THREE.Group();
  g.name = cheer ? "kids-robot-cheer" : "kids-robot-hero";
  const mat = (c: number, flat = false) => flat
    ? new THREE.MeshBasicMaterial({ color: c, toneMapped: false })
    : new THREE.MeshStandardMaterial({ color: c, emissive: c, emissiveIntensity: 0.28, roughness: 0.48, metalness: 0 });
  const orange = mat(0xff8c1a);
  const deep = mat(0xe96f0c);
  const cream = mat(0xfff1cc);
  const face = mat(0xfff4d6, true);
  const navy = mat(0x17304d, true);
  const bodyNavy = mat(0x28577a);
  const add = (geo: THREE.BufferGeometry, m: THREE.Material, x: number, y: number, z: number, parent: THREE.Object3D = g) => {
    const mesh = new THREE.Mesh(geo, m);
    mesh.position.set(x, y, z);
    mesh.raycast = () => {};
    parent.add(mesh);
    return mesh;
  };
  const ball = (m: THREE.Material, x: number, y: number, z: number, sx: number, sy: number, sz: number, parent: THREE.Object3D = g) => {
    const mesh = add(new THREE.SphereGeometry(1, 32, 22), m, x, y, z, parent);
    mesh.scale.set(sx, sy, sz);
    return mesh;
  };

  // feet and legs
  for (const s of [-1, 1]) {
    ball(orange, s * 0.22, -0.66, 0, 0.14, 0.17, 0.15);
    ball(deep, s * 0.23, -0.78, 0.06, 0.21, 0.09, 0.27);
  }
  // rounded orange body
  ball(orange, 0, -0.26, 0, 0.46, 0.34, 0.32);
  add(new THREE.CylinderGeometry(0.12, 0.14, 0.12, 20), bodyNavy, 0, 0.04, 0);

  // big rounded head with a cream face plate in front
  ball(orange, 0, 0.37, 0, 0.52, 0.34, 0.34);
  for (const s of [-1, 1]) ball(deep, s * 0.53, 0.37, 0, 0.09, 0.14, 0.14);
  add(new THREE.CylinderGeometry(0.025, 0.025, 0.10, 10), bodyNavy, 0, 0.73, 0);
  ball(mat(0xffd83d), 0, 0.78, 0, 0.055, 0.055, 0.055);
  ball(face, 0, 0.365, 0.25, 0.43, 0.275, 0.18);

  // facial features sit in front of the cream plate (front of the plate is z = 0.43)
  const disc = (m: THREE.Material, x: number, y: number, z: number, rx: number, ry: number) => {
    const d = add(new THREE.CircleGeometry(1, 40), m, x, y, z);
    d.scale.set(rx, ry, 1);
    d.renderOrder = 3;
    return d;
  };
  const white = mat(0xffffff, true);
  const cyan = mat(0x16cfe0, true);
  const blush = mat(0xffa58b, true);
  for (const s of [-1, 1]) {
    disc(navy, s * 0.155, 0.435, 0.435, 0.088, 0.103);
    disc(white, s * 0.155, 0.435, 0.439, 0.074, 0.089);
    disc(cyan, s * 0.155, 0.425, 0.443, 0.055, 0.069);
    disc(navy, s * 0.155, 0.425, 0.447, 0.030, 0.043);
    disc(white, s * 0.155 - 0.017, 0.455, 0.451, 0.019, 0.021);
    disc(blush, s * 0.285, 0.315, 0.395, 0.055, 0.032);
  }
  const smile = new THREE.Shape();
  smile.moveTo(-0.17, 0.325);
  smile.quadraticCurveTo(0, 0.305, 0.17, 0.325);
  smile.bezierCurveTo(0.14, 0.17, -0.14, 0.17, -0.17, 0.325);
  const mouth = add(new THREE.ShapeGeometry(smile, 20), navy, 0, 0, 0.44);
  mouth.renderOrder = 3;
  const tongue = disc(mat(0xff7f72, true), 0, 0.235, 0.444, 0.065, 0.025);
  tongue.renderOrder = 4;

  // rounded arms; the celebration robot raises both of them
  for (const s of [-1, 1]) {
    const arm = new THREE.Group();
    arm.position.set(s * 0.45, -0.10, 0);
    arm.rotation.z = cheer ? s * 2.45 : s * 0.30;
    g.add(arm);
    add(new THREE.CapsuleGeometry(0.105, 0.23, 8, 18), orange, 0, -0.17, 0, arm);
    ball(cream, 0, -0.39, 0, 0.13, 0.13, 0.13, arm);
    ball(deep, s * 0.45, -0.10, 0, 0.17, 0.16, 0.18);
  }
  if (cheer) {
    // small friendly star badge on the celebrating robot
    disc(mat(0xfff1cc, true), 0, -0.25, 0.325, 0.15, 0.15);
    disc(mat(0x25c6c8, true), 0, -0.25, 0.329, 0.09, 0.09);
    disc(mat(0xffd83d, true), 0, -0.25, 0.333, 0.04, 0.04);
  }
  if (cheer) {
    // keep the celebrating robot clear of particles and scenery
    g.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (!mesh.isMesh) return;
      const m = mesh.material as THREE.Material;
      m.transparent = true;
      m.depthWrite = true;
      mesh.renderOrder = 30 + mesh.renderOrder;
    });
  }
  g.visible = false;
  return g;
}
