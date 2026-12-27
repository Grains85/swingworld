// Skogspromenad med häst: lively procedural 3D woodland animals that animate and react as the horse walks past.
import * as THREE from "three";
import type { AnimalKind } from "./story";

export type WoodlandAnimal = {
  kind: AnimalKind;
  group: THREE.Group;
  stopIndex: number;
  basePos: THREE.Vector3;
  update(t: number, dt: number, horsePos: THREE.Vector3, excited: boolean): void;
};

function mat(color: number, roughness = 0.72, emissive = 0x000000): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({ color, roughness, metalness: 0.04, emissive });
}

function shadow(obj: THREE.Object3D): void {
  obj.traverse((o) => {
    if (o instanceof THREE.Mesh) {
      o.castShadow = true;
      o.receiveShadow = true;
    }
  });
}

function buildDeer(): { group: THREE.Group; animate: (t: number, excited: boolean, near: boolean) => void } {
  const g = new THREE.Group();
  const coat = mat(0xb87038, 0.74);
  const belly = mat(0xf6ead6, 0.8);
  const dark = mat(0x2a1d15, 0.5);
  const antlerMat = mat(0xdcc39b, 0.7);

  // Body
  const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.32, 0.78, 8, 12), coat);
  body.rotation.z = Math.PI / 2;
  body.position.set(0, 0.96, 0);
  g.add(body);

  // White rump/tail
  const tail = new THREE.Mesh(new THREE.ConeGeometry(0.11, 0.24, 8), belly);
  tail.position.set(-0.56, 1.05, 0);
  tail.rotation.z = 0.9;
  g.add(tail);

  // Legs
  const legs: THREE.Mesh[] = [];
  const legGeo = new THREE.CylinderGeometry(0.055, 0.042, 0.9, 8);
  for (const [lx, lz] of [[0.32, 0.16], [0.32, -0.16], [-0.34, 0.16], [-0.34, -0.16]]) {
    const leg = new THREE.Mesh(legGeo, coat);
    leg.position.set(lx, 0.45, lz);
    g.add(leg);
    legs.push(leg);
  }

  // Neck + head pivot
  const headPivot = new THREE.Group();
  headPivot.position.set(0.42, 1.12, 0);
  g.add(headPivot);

  const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.16, 0.55, 10), coat);
  neck.position.set(0.1, 0.24, 0);
  neck.rotation.z = -0.3;
  headPivot.add(neck);

  const head = new THREE.Mesh(new THREE.SphereGeometry(0.18, 10, 10), coat);
  head.scale.set(1.3, 0.95, 0.88);
  head.position.set(0.24, 0.52, 0);
  headPivot.add(head);

  const nose = new THREE.Mesh(new THREE.SphereGeometry(0.055, 8, 8), dark);
  nose.position.set(0.45, 0.49, 0);
  headPivot.add(nose);

  for (const s of [-1, 1]) {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.032, 8, 8), dark);
    eye.position.set(0.3, 0.56, s * 0.12);
    headPivot.add(eye);

    const ear = new THREE.Mesh(new THREE.ConeGeometry(0.065, 0.22, 8), coat);
    ear.position.set(0.13, 0.68, s * 0.13);
    ear.rotation.set(s * 0.35, 0, 0.35);
    headPivot.add(ear);

    const antler = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.026, 0.34, 6), antlerMat);
    antler.position.set(0.18, 0.78, s * 0.09);
    antler.rotation.set(s * 0.28, 0, -0.18);
    headPivot.add(antler);

    const tine = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.018, 0.18, 6), antlerMat);
    tine.position.set(0.24, 0.84, s * 0.14);
    tine.rotation.set(s * 0.5, 0, -0.55);
    headPivot.add(tine);
  }

  shadow(g);
  return {
    group: g,
    animate(t, excited, near) {
      // Graze when calm, lift head & bound gently when horse is near or excited
      const alert = excited ? 1 : near ? 0.85 : 0;
      const grazeAngle = -0.78 * (1 - alert) + Math.sin(t * 2.4) * 0.08;
      headPivot.rotation.z = grazeAngle;
      headPivot.rotation.y = alert * Math.sin(t * 1.9) * 0.35;
      const hop = excited ? Math.abs(Math.sin(t * 6.5)) * 0.38 : near ? Math.abs(Math.sin(t * 3.2)) * 0.12 : 0;
      g.position.y = hop;
      tail.rotation.z = 0.9 + Math.sin(t * (excited ? 14 : 4)) * 0.25;
      legs.forEach((leg, i) => {
        leg.rotation.z = excited ? Math.sin(t * 7 + i * 1.6) * 0.35 : 0;
      });
    },
  };
}

function buildFox(): { group: THREE.Group; animate: (t: number, excited: boolean, near: boolean) => void } {
  const g = new THREE.Group();
  const orange = mat(0xe85d1a, 0.72);
  const cream = mat(0xfff5e6, 0.82);
  const dark = mat(0x1f1916, 0.5);

  const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.2, 0.5, 8, 10), orange);
  body.rotation.z = Math.PI / 2;
  body.position.set(0, 0.42, 0);
  g.add(body);

  const chest = new THREE.Mesh(new THREE.SphereGeometry(0.18, 10, 10), cream);
  chest.position.set(0.24, 0.42, 0);
  g.add(chest);

  const headPivot = new THREE.Group();
  headPivot.position.set(0.32, 0.56, 0);
  g.add(headPivot);

  const head = new THREE.Mesh(new THREE.SphereGeometry(0.16, 10, 10), orange);
  head.scale.set(1.25, 0.92, 0.95);
  headPivot.add(head);

  const snout = new THREE.Mesh(new THREE.ConeGeometry(0.09, 0.24, 8), orange);
  snout.rotation.z = -Math.PI / 2;
  snout.position.set(0.2, -0.03, 0);
  headPivot.add(snout);

  const nose = new THREE.Mesh(new THREE.SphereGeometry(0.032, 8, 8), dark);
  nose.position.set(0.32, -0.03, 0);
  headPivot.add(nose);

  for (const s of [-1, 1]) {
    const ear = new THREE.Mesh(new THREE.ConeGeometry(0.065, 0.19, 8), orange);
    ear.position.set(0.02, 0.17, s * 0.1);
    ear.rotation.x = s * 0.2;
    headPivot.add(ear);
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.028, 8, 8), dark);
    eye.position.set(0.14, 0.04, s * 0.1);
    headPivot.add(eye);
  }

  // Fluffy bushy tail with white tip
  const tailPivot = new THREE.Group();
  tailPivot.position.set(-0.34, 0.42, 0);
  g.add(tailPivot);

  const tail = new THREE.Mesh(new THREE.CapsuleGeometry(0.11, 0.4, 8, 10), orange);
  tail.rotation.z = 1.05;
  tail.position.set(-0.22, 0.12, 0);
  tailPivot.add(tail);

  const tip = new THREE.Mesh(new THREE.SphereGeometry(0.115, 8, 8), cream);
  tip.position.set(-0.42, 0.24, 0);
  tailPivot.add(tip);

  for (const [lx, lz] of [[0.18, 0.1], [0.18, -0.1], [-0.18, 0.1], [-0.18, -0.1]]) {
    const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.032, 0.38, 8), dark);
    leg.position.set(lx, 0.19, lz);
    g.add(leg);
  }

  shadow(g);
  return {
    group: g,
    animate(t, excited, near) {
      tailPivot.rotation.y = Math.sin(t * (excited ? 10 : near ? 6.5 : 3.2)) * 0.45;
      headPivot.rotation.y = Math.sin(t * 2.1) * 0.32;
      headPivot.rotation.z = Math.sin(t * 1.5) * 0.1;
      g.position.y = excited ? Math.abs(Math.sin(t * 8)) * 0.24 : 0;
    },
  };
}

function buildRabbit(): { group: THREE.Group; animate: (t: number, excited: boolean, near: boolean) => void } {
  const g = new THREE.Group();
  const fur = mat(0xf4e8d4, 0.85);
  const pink = mat(0xf9a8d4, 0.65);
  const dark = mat(0x221b18, 0.45);

  const body = new THREE.Mesh(new THREE.SphereGeometry(0.22, 10, 10), fur);
  body.scale.set(1.25, 0.95, 0.95);
  body.position.set(0, 0.22, 0);
  g.add(body);

  const head = new THREE.Mesh(new THREE.SphereGeometry(0.14, 10, 10), fur);
  head.position.set(0.22, 0.36, 0);
  g.add(head);

  const nose = new THREE.Mesh(new THREE.SphereGeometry(0.028, 8, 8), pink);
  nose.position.set(0.36, 0.35, 0);
  g.add(nose);

  const cotton = new THREE.Mesh(new THREE.SphereGeometry(0.085, 8, 8), mat(0xffffff, 0.9));
  cotton.position.set(-0.27, 0.22, 0);
  g.add(cotton);

  const ears: THREE.Mesh[] = [];
  for (const s of [-1, 1]) {
    const ear = new THREE.Mesh(new THREE.CapsuleGeometry(0.036, 0.22, 6, 8), fur);
    ear.position.set(0.18, 0.58, s * 0.065);
    ear.rotation.set(s * 0.18, 0, -0.12);
    g.add(ear);
    ears.push(ear);
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.024, 8, 8), dark);
    eye.position.set(0.31, 0.4, s * 0.085);
    g.add(eye);
  }

  shadow(g);
  return {
    group: g,
    animate(t, excited, near) {
      const rate = excited ? 7.5 : near ? 5.0 : 2.8;
      const bounce = Math.max(0, Math.sin(t * rate));
      g.position.y = bounce * (excited ? 0.42 : 0.22);
      g.rotation.z = bounce * 0.15;
      ears.forEach((ear, i) => {
        ear.rotation.z = -0.12 + Math.sin(t * 6 + i) * 0.14;
      });
    },
  };
}

function buildSquirrel(): { group: THREE.Group; animate: (t: number, excited: boolean, near: boolean) => void } {
  const g = new THREE.Group();
  const russet = mat(0xc2541c, 0.78);
  const cream = mat(0xfbe5c8, 0.85);
  const dark = mat(0x1f1916, 0.45);
  const bark = mat(0x6b4423, 0.92);

  // Mossy stump the squirrel sits on
  const stump = new THREE.Mesh(new THREE.CylinderGeometry(0.34, 0.42, 0.55, 10), bark);
  stump.position.y = 0.275;
  g.add(stump);

  const squirrel = new THREE.Group();
  squirrel.position.set(0, 0.55, 0);
  g.add(squirrel);

  const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.11, 0.18, 8, 8), russet);
  body.position.set(0, 0.18, 0);
  squirrel.add(body);

  const belly = new THREE.Mesh(new THREE.SphereGeometry(0.09, 8, 8), cream);
  belly.position.set(0.06, 0.16, 0);
  squirrel.add(belly);

  const head = new THREE.Mesh(new THREE.SphereGeometry(0.1, 8, 8), russet);
  head.position.set(0.06, 0.34, 0);
  squirrel.add(head);

  for (const s of [-1, 1]) {
    const ear = new THREE.Mesh(new THREE.ConeGeometry(0.035, 0.09, 6), russet);
    ear.position.set(0.03, 0.45, s * 0.055);
    squirrel.add(ear);
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.02, 6, 6), dark);
    eye.position.set(0.14, 0.36, s * 0.055);
    squirrel.add(eye);
  }

  // Big curled bushy tail
  const tailPivot = new THREE.Group();
  tailPivot.position.set(-0.1, 0.14, 0);
  squirrel.add(tailPivot);
  const tail1 = new THREE.Mesh(new THREE.CapsuleGeometry(0.085, 0.24, 6, 8), russet);
  tail1.position.set(-0.08, 0.18, 0);
  tail1.rotation.z = 0.35;
  tailPivot.add(tail1);
  const tail2 = new THREE.Mesh(new THREE.SphereGeometry(0.1, 8, 8), russet);
  tail2.position.set(-0.02, 0.36, 0);
  tailPivot.add(tail2);

  shadow(g);
  return {
    group: g,
    animate(t, excited, near) {
      squirrel.position.y = 0.55 + Math.abs(Math.sin(t * (excited ? 9 : 4.5))) * (excited ? 0.22 : 0.08);
      squirrel.rotation.y = Math.sin(t * (near ? 3.5 : 1.6)) * 0.55;
      tailPivot.rotation.z = Math.sin(t * 7) * 0.22;
    },
  };
}

function buildOwl(): { group: THREE.Group; animate: (t: number, excited: boolean, near: boolean) => void } {
  const g = new THREE.Group();
  const brown = mat(0x8a5a32, 0.8);
  const cream = mat(0xf6e6c8, 0.85);
  const gold = mat(0xfacc15, 0.2, 0x854d0e);
  const dark = mat(0x181310, 0.3);
  const bark = mat(0x5c3a1e, 0.92);

  // Perch post / oak branch
  const post = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.2, 2.5, 8), bark);
  post.position.y = 1.25;
  g.add(post);
  const branch = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.12, 1.35, 8), bark);
  branch.rotation.z = Math.PI / 2;
  branch.position.set(0.45, 2.35, 0);
  g.add(branch);

  const owl = new THREE.Group();
  owl.position.set(0.85, 2.42, 0);
  g.add(owl);

  const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.22, 0.28, 8, 10), brown);
  body.position.y = 0.28;
  owl.add(body);

  const chest = new THREE.Mesh(new THREE.SphereGeometry(0.18, 8, 8), cream);
  chest.position.set(0.1, 0.26, 0);
  owl.add(chest);

  const head = new THREE.Group();
  head.position.set(0, 0.58, 0);
  owl.add(head);

  const skull = new THREE.Mesh(new THREE.SphereGeometry(0.19, 10, 10), brown);
  head.add(skull);

  const beak = new THREE.Mesh(new THREE.ConeGeometry(0.045, 0.12, 6), gold);
  beak.rotation.z = -Math.PI / 2;
  beak.position.set(0.2, -0.02, 0);
  head.add(beak);

  const eyes: THREE.Mesh[] = [];
  for (const s of [-1, 1]) {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.062, 8, 8), gold);
    eye.position.set(0.15, 0.04, s * 0.085);
    head.add(eye);
    eyes.push(eye);

    const pupil = new THREE.Mesh(new THREE.SphereGeometry(0.03, 6, 6), dark);
    pupil.position.set(0.2, 0.04, s * 0.085);
    head.add(pupil);

    const tuft = new THREE.Mesh(new THREE.ConeGeometry(0.045, 0.14, 6), brown);
    tuft.position.set(0, 0.19, s * 0.12);
    tuft.rotation.x = s * 0.35;
    head.add(tuft);
  }

  shadow(g);
  return {
    group: g,
    animate(t, excited, near) {
      head.rotation.y = Math.sin(t * (near ? 2.4 : 1.1)) * 0.55;
      head.rotation.x = Math.sin(t * 1.7) * 0.18;
      owl.position.y = 2.42 + (excited ? Math.abs(Math.sin(t * 7)) * 0.18 : 0);
      const blink = Math.sin(t * 1.9) > 0.94 ? 0.15 : 1;
      eyes.forEach((e) => {
        e.scale.y = blink;
      });
    },
  };
}

function buildDucks(): { group: THREE.Group; animate: (t: number, excited: boolean, near: boolean) => void } {
  const g = new THREE.Group();
  const ducks: { mesh: THREE.Group; offset: number; radius: number }[] = [];
  const colors = [0x1f8a5b, 0xf59e0b, 0xfbbf24];

  for (let i = 0; i < 3; i++) {
    const d = new THREE.Group();
    const scale = i === 0 ? 1.05 : 0.72;
    d.scale.setScalar(scale);

    const body = new THREE.Mesh(new THREE.SphereGeometry(0.22, 10, 10), mat(i === 0 ? 0xa37852 : 0xfacc15, 0.7));
    body.scale.set(1.35, 0.85, 0.95);
    body.position.y = 0.12;
    d.add(body);

    const head = new THREE.Mesh(new THREE.SphereGeometry(0.13, 8, 8), mat(colors[i], 0.55));
    head.position.set(0.24, 0.28, 0);
    d.add(head);

    const bill = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.05, 0.1), mat(0xf97316, 0.5));
    bill.position.set(0.36, 0.25, 0);
    d.add(bill);

    g.add(d);
    ducks.push({ mesh: d, offset: i * 1.7, radius: 0.75 + i * 0.45 });
  }

  shadow(g);
  return {
    group: g,
    animate(t, excited) {
      ducks.forEach(({ mesh, offset, radius }) => {
        const a = t * (excited ? 1.5 : 0.65) + offset;
        mesh.position.set(Math.cos(a) * radius, Math.sin(t * 4.2 + offset) * 0.05, Math.sin(a) * radius * 0.7);
        mesh.rotation.y = -a + Math.PI / 2;
      });
    },
  };
}

function buildBirds(): { group: THREE.Group; animate: (t: number, excited: boolean, near: boolean) => void } {
  const g = new THREE.Group();
  const birds: { root: THREE.Group; wingL: THREE.Mesh; wingR: THREE.Mesh; phase: number; r: number; h: number }[] = [];
  const palette = [0x38bdf8, 0xf97316, 0xfacc15];

  for (let i = 0; i < 3; i++) {
    const root = new THREE.Group();
    const m = mat(palette[i], 0.5);
    const body = new THREE.Mesh(new THREE.SphereGeometry(0.11, 8, 8), m);
    body.scale.set(1.4, 0.9, 0.9);
    root.add(body);

    const wingGeo = new THREE.BoxGeometry(0.14, 0.025, 0.28);
    const wingL = new THREE.Mesh(wingGeo, m);
    wingL.position.set(0, 0.02, 0.16);
    root.add(wingL);

    const wingR = new THREE.Mesh(wingGeo, m);
    wingR.position.set(0, 0.02, -0.16);
    root.add(wingR);

    g.add(root);
    birds.push({ root, wingL, wingR, phase: i * 2.1, r: 1.8 + i * 0.55, h: 2.6 + i * 0.55 });
  }

  return {
    group: g,
    animate(t, excited) {
      birds.forEach((b) => {
        const a = t * (excited ? 2.1 : 1.1) + b.phase;
        b.root.position.set(Math.cos(a) * b.r, b.h + Math.sin(t * 2.6 + b.phase) * 0.45, Math.sin(a) * b.r);
        b.root.rotation.y = -a + Math.PI / 2;
        const flap = Math.sin(t * 16 + b.phase) * 0.72;
        b.wingL.rotation.x = flap;
        b.wingR.rotation.x = -flap;
      });
    },
  };
}

function buildButterflies(): { group: THREE.Group; animate: (t: number, excited: boolean, near: boolean) => void } {
  const g = new THREE.Group();
  const flies: { root: THREE.Group; wingL: THREE.Mesh; wingR: THREE.Mesh; phase: number; r: number; h: number }[] = [];
  const palette = [0xfef08a, 0x38bdf8, 0xf472b6, 0xfb923c];

  for (let i = 0; i < 4; i++) {
    const root = new THREE.Group();
    const m = new THREE.MeshStandardMaterial({
      color: palette[i],
      emissive: palette[i],
      emissiveIntensity: 0.25,
      roughness: 0.35,
      side: THREE.DoubleSide,
    });
    const wingGeo = new THREE.PlaneGeometry(0.18, 0.22);
    const wingL = new THREE.Mesh(wingGeo, m);
    wingL.position.set(0, 0, 0.09);
    root.add(wingL);

    const wingR = new THREE.Mesh(wingGeo, m);
    wingR.position.set(0, 0, -0.09);
    root.add(wingR);

    g.add(root);
    flies.push({ root, wingL, wingR, phase: i * 1.6, r: 1.15 + (i % 2) * 0.7, h: 1.1 + i * 0.32 });
  }

  return {
    group: g,
    animate(t, excited) {
      flies.forEach((f) => {
        const a = t * (excited ? 1.8 : 0.95) + f.phase;
        f.root.position.set(
          Math.cos(a) * f.r,
          f.h + Math.sin(t * 3.1 + f.phase) * 0.32,
          Math.sin(a * 1.3) * f.r,
        );
        f.root.rotation.y = -a + Math.PI / 2;
        const flap = Math.sin(t * 18 + f.phase) * 0.85;
        f.wingL.rotation.x = flap;
        f.wingR.rotation.x = -flap;
      });
    },
  };
}


function buildFrog(): { group: THREE.Group; animate: (t: number, excited: boolean, near: boolean) => void } {
  const g = new THREE.Group();
  const lilyMat = mat(0x22a846, 0.72);
  const lotusMat = mat(0xf472b6, 0.45, 0x831843);
  const green = mat(0x32d63b, 0.45);
  const belly = mat(0xd9f99d, 0.65);
  const gold = mat(0xfacc15, 0.25);
  const dark = mat(0x141414, 0.3);

  // Giant green lily pad with a pink lotus blossom
  const pad = new THREE.Mesh(new THREE.CylinderGeometry(0.95, 0.95, 0.06, 16), lilyMat);
  pad.position.y = 0.03;
  g.add(pad);
  for (let p = 0; p < 5; p++) {
    const a = (p / 5) * Math.PI * 2;
    const petal = new THREE.Mesh(new THREE.ConeGeometry(0.11, 0.26, 6), lotusMat);
    petal.position.set(-0.48 + Math.cos(a) * 0.12, 0.16, -0.3 + Math.sin(a) * 0.12);
    petal.rotation.z = Math.cos(a) * 0.45;
    petal.rotation.x = Math.sin(a) * 0.45;
    g.add(petal);
  }

  const frog = new THREE.Group();
  frog.position.set(0.12, 0.12, 0.08);
  g.add(frog);

  const body = new THREE.Mesh(new THREE.SphereGeometry(0.24, 10, 10), green);
  body.scale.set(1.2, 0.85, 1.0);
  body.position.y = 0.18;
  frog.add(body);

  const throat = new THREE.Mesh(new THREE.SphereGeometry(0.16, 8, 8), belly);
  throat.position.set(0.14, 0.14, 0);
  frog.add(throat);

  for (const s of [-1, 1]) {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.075, 8, 8), gold);
    eye.position.set(0.16, 0.36, s * 0.12);
    frog.add(eye);
    const pupil = new THREE.Mesh(new THREE.SphereGeometry(0.038, 6, 6), dark);
    pupil.position.set(0.22, 0.37, s * 0.12);
    frog.add(pupil);
    const leg = new THREE.Mesh(new THREE.CapsuleGeometry(0.06, 0.16, 6, 8), green);
    leg.position.set(-0.14, 0.1, s * 0.2);
    leg.rotation.z = 0.6;
    frog.add(leg);
  }

  shadow(g);
  return {
    group: g,
    animate(t, excited, near) {
      const rate = excited ? 6.5 : near ? 3.8 : 2.1;
      const hop = Math.max(0, Math.sin(t * rate));
      frog.position.y = 0.12 + hop * (excited ? 0.58 : 0.32);
      frog.rotation.z = hop * 0.25;
      throat.scale.setScalar(1 + Math.sin(t * 5) * 0.15);
    },
  };
}

function buildEagle(): { group: THREE.Group; animate: (t: number, excited: boolean, near: boolean) => void } {
  const g = new THREE.Group();
  const darkBrown = mat(0x5c3618, 0.68);
  const white = mat(0xfaf8f0, 0.72);
  const gold = mat(0xfacc15, 0.4);

  const bird = new THREE.Group();
  g.add(bird);

  const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.22, 0.65, 8, 10), darkBrown);
  body.rotation.z = Math.PI / 2;
  bird.add(body);

  const head = new THREE.Mesh(new THREE.SphereGeometry(0.19, 10, 10), white);
  head.position.set(0.52, 0.06, 0);
  bird.add(head);

  const beak = new THREE.Mesh(new THREE.ConeGeometry(0.075, 0.22, 6), gold);
  beak.rotation.z = -Math.PI / 2;
  beak.position.set(0.75, 0.02, 0);
  bird.add(beak);

  const tail = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.06, 0.36), white);
  tail.position.set(-0.58, 0, 0);
  bird.add(tail);

  const wingGeo = new THREE.BoxGeometry(0.52, 0.07, 1.45);
  const wingL = new THREE.Mesh(wingGeo, darkBrown);
  wingL.position.set(0.05, 0.04, 0.85);
  bird.add(wingL);
  const wingR = new THREE.Mesh(wingGeo, darkBrown);
  wingR.position.set(0.05, 0.04, -0.85);
  bird.add(wingR);

  return {
    group: g,
    animate(t, excited) {
      const a = t * (excited ? 0.95 : 0.55);
      const rad = 6.2;
      bird.position.set(Math.cos(a) * rad, 5.8 + Math.sin(t * 1.4) * 0.9, Math.sin(a) * rad);
      bird.rotation.y = -a + Math.PI / 2;
      bird.rotation.x = 0.16;
      const flap = Math.sin(t * 3.8) * 0.28;
      wingL.rotation.x = flap;
      wingR.rotation.x = -flap;
    },
  };
}

function buildHare(): { group: THREE.Group; animate: (t: number, excited: boolean, near: boolean) => void } {
  const g = new THREE.Group();
  const snowWhite = mat(0xf8fbff, 0.78);
  const earTip = mat(0x1f242c, 0.5);
  const pink = mat(0xf9a8d4, 0.6);

  const body = new THREE.Mesh(new THREE.SphereGeometry(0.25, 10, 10), snowWhite);
  body.scale.set(1.3, 0.95, 0.92);
  body.position.set(0, 0.25, 0);
  g.add(body);

  const head = new THREE.Mesh(new THREE.SphereGeometry(0.15, 10, 10), snowWhite);
  head.position.set(0.25, 0.42, 0);
  g.add(head);

  const nose = new THREE.Mesh(new THREE.SphereGeometry(0.03, 8, 8), pink);
  nose.position.set(0.4, 0.41, 0);
  g.add(nose);

  const ears: THREE.Mesh[] = [];
  for (const s of [-1, 1]) {
    const ear = new THREE.Mesh(new THREE.CapsuleGeometry(0.04, 0.28, 6, 8), snowWhite);
    ear.position.set(0.2, 0.68, s * 0.07);
    ear.rotation.set(s * 0.15, 0, -0.1);
    g.add(ear);
    ears.push(ear);
    const tip = new THREE.Mesh(new THREE.SphereGeometry(0.042, 6, 6), earTip);
    tip.position.set(0.22, 0.82, s * 0.09);
    g.add(tip);
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.026, 6, 6), earTip);
    eye.position.set(0.34, 0.46, s * 0.09);
    g.add(eye);
  }

  shadow(g);
  return {
    group: g,
    animate(t, excited, near) {
      const rate = excited ? 7.8 : near ? 5.2 : 3.0;
      const hop = Math.max(0, Math.sin(t * rate));
      g.position.y = hop * (excited ? 0.48 : 0.26);
      g.rotation.z = hop * 0.18;
      ears.forEach((ear, i) => {
        ear.rotation.z = -0.1 + Math.sin(t * 6.5 + i) * 0.14;
      });
    },
  };
}

export function spawnWoodlandAnimal(
  kind: AnimalKind,
  stopIndex: number,
  pos: THREE.Vector3,
  faceYaw: number,
): WoodlandAnimal {
  const built =
    kind === "deer"
      ? buildDeer()
      : kind === "fox"
        ? buildFox()
        : kind === "rabbit"
          ? buildRabbit()
          : kind === "squirrel"
            ? buildSquirrel()
            : kind === "owl"
              ? buildOwl()
              : kind === "ducks"
                ? buildDucks()
                : kind === "birds"
                  ? buildBirds()
                  : kind === "frog"
                    ? buildFrog()
                    : kind === "eagle"
                      ? buildEagle()
                      : kind === "hare"
                        ? buildHare()
                        : buildButterflies();

  const wrapper = new THREE.Group();
  wrapper.position.copy(pos);
  wrapper.rotation.y = faceYaw;
  wrapper.add(built.group);

  return {
    kind,
    group: wrapper,
    stopIndex,
    basePos: pos.clone(),
    update(t, _dt, horsePos, excited) {
      const dist = Math.hypot(horsePos.x - pos.x, horsePos.z - pos.z);
      built.animate(t + stopIndex * 1.3, excited, dist < 16);
    },
  };
}

