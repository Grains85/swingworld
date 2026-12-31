import * as THREE from "three";
import { KidsBall } from "./kidsBall";
import { buildRobot } from "./rescuedCrew";
import { buildKidsHappyRobot } from "./kidsHappyRobot";
import type { TrainWorld } from "./TrainWorld";

/** Screen placement of the five kids robots: left/right, feet, height (fractions of the frame). */
const SLOTS: readonly (readonly [number, number, number])[] = [
  [0.5, 0.68, 0.41],
  [0.27, 0.59, 0.168],
  [0.73, 0.59, 0.168],
  [0.13, 0.55, 0.128],
  [0.87, 0.55, 0.128],
];

/** Daylight toy-railway look for Robotfältet in kids mode. Everything is restored when switched off. */
export class KidsRobotField {
  private on = false;
  private readonly root = new THREE.Group();
  private readonly chest = new THREE.Group();
  private readonly shadow: THREE.Mesh;
  private readonly ball: KidsBall;
  private readonly eyes = new THREE.Group();
  private readonly smile = new THREE.Mesh(
    new THREE.TubeGeometry(new THREE.CatmullRomCurve3([
      new THREE.Vector3(-0.09, 0.0, 0), new THREE.Vector3(-0.045, -0.035, 0), new THREE.Vector3(0, -0.045, 0), new THREE.Vector3(0.045, -0.035, 0), new THREE.Vector3(0.09, 0.0, 0),
    ]), 14, 0.014, 6, false),
    new THREE.MeshBasicMaterial({ color: 0x67f5ff, toneMapped: false }),
  );
  private readonly toy = new THREE.Group();
  private horizonHidden: THREE.Object3D | null = null;
  private lampSaved: { mesh: THREE.InstancedMesh; i: number; m: THREE.Matrix4 }[] = [];
  private hiddenScenery = new Set<THREE.Object3D>();
  private hiddenTee: THREE.Object3D | null = null;
  private readonly hero = buildKidsHappyRobot(false);
  private readonly cheer = buildKidsHappyRobot(true);
  private groundSaved: { mesh: THREE.Mesh; pos: Float32Array }[] = [];

  /** R15 kids: toy landscape. Rounded hill layers and a simple stone bridge instead of the photo backdrop, flowers and bushes at the sides. */
  private buildToyWorld(): void {
    this.toy.name = "kids-robot-toy-world";
    const flat = (c: number) => new THREE.MeshBasicMaterial({ color: c, toneMapped: false, fog: false });
    const hill = (x: number, y: number, z: number, rx: number, ry: number, c: number) => {
      const m = new THREE.Mesh(new THREE.SphereGeometry(1, 32, 20), flat(c));
      m.position.set(x, y, z);
      m.scale.set(rx, ry, 30);
      return m;
    };
    // back layer lighter, front layers deeper teal
    for (const [x, rx, ry] of [[-330, 190, 120], [-60, 170, 135], [210, 200, 125], [420, 160, 110]] as const) this.toy.add(hill(x, -20, -440, rx, ry, 0xa8c8c2));
    for (const [x, rx, ry] of [[-250, 170, 90], [20, 190, 100], [300, 180, 92]] as const) this.toy.add(hill(x, -30, -410, rx, ry, 0x8fb2b1));
    for (const [x, rx, ry] of [[-360, 150, 62], [-120, 170, 70], [130, 160, 66], [370, 150, 60]] as const) this.toy.add(hill(x, -34, -380, rx, ry, 0x789fa3));
    // simple stone bridge on the right, like the one in the old backdrop
    const stone = flat(0xcfc6b4);
    const stoneDark = flat(0x9c9486);
    const bridge = new THREE.Group();
    const deck = new THREE.Mesh(new THREE.BoxGeometry(150, 9, 14), stone);
    deck.position.y = 50;
    bridge.add(deck);
    for (let i = 0; i < 5; i++) {
      const px = -60 + i * 30;
      const pier = new THREE.Mesh(new THREE.BoxGeometry(9, 50, 14), stoneDark);
      pier.position.set(px, 22, 0);
      bridge.add(pier);
      if (i < 4) {
        const arch = new THREE.Mesh(new THREE.TorusGeometry(10.5, 3.2, 8, 20, Math.PI), stone);
        arch.position.set(px + 15, 36, 7.2);
        bridge.add(arch);
      }
    }
    bridge.position.set(150, -8, -360);
    this.toy.add(bridge);
    // six enlarged flower and bush groups at the sides of the playing lane
    const petal = [0xff4f9a, 0xffd23f, 0xff8a3d, 0xb96cff, 0xfff4d6, 0xff5a4f].map(flat);
    const middle = flat(0xffe27a);
    const bushMat = [0x3f9f3c, 0x58b847, 0x348f38].map((c) => new THREE.MeshStandardMaterial({ color: c, emissive: c, emissiveIntensity: 0.18, roughness: 0.85 }));
    const stemMat = flat(0x35852d);
    const shadowMat = new THREE.MeshBasicMaterial({ color: 0x2d5a24, transparent: true, opacity: 0.32, depthWrite: false });
    const places: readonly (readonly [number, number])[] = [
      [0.15, 0.84], [0.85, 0.84], [0.11, 0.65], [0.89, 0.65], [0.30, 0.76], [0.70, 0.76],
    ];
    places.forEach(([sx, sy], i) => {
      const item = new THREE.Group();
      item.userData.kind = "garden";
      item.userData.screen = [sx, sy];
      const shadow = new THREE.Mesh(new THREE.CircleGeometry(1, 24), shadowMat);
      shadow.rotation.x = -Math.PI / 2;
      shadow.position.y = 0.035;
      shadow.scale.set(1.35, 0.55, 1);
      item.add(shadow);
      const bushes = i % 3 === 0 ? 3 : 2;
      for (let k = 0; k < bushes; k++) {
        const r = k === 1 ? 0.34 : 0.46;
        const bush = new THREE.Mesh(new THREE.SphereGeometry(1, 22, 16), bushMat[(i + k) % 3]);
        bush.position.set(k === 0 ? -0.25 : k === 1 ? 0.55 : -0.85, r * 0.72, -0.18);
        bush.scale.set(r * 1.25, r, r * 0.8);
        item.add(bush);
      }
      const layouts = [[-0.65, 0.10, 0.65], [-0.15, 0.25, 1.0], [0.35, 0.18, 0.78], [0.8, 0.08, 0.55]] as const;
      layouts.forEach(([fx, fz, h], k) => {
        const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.035, h, 8), stemMat);
        stem.position.set(fx, h / 2, fz);
        item.add(stem);
        const col = petal[(i + (k % 2) * 2) % petal.length];
        for (let q = 0; q < 6; q++) {
          const an = (q / 6) * Math.PI * 2;
          const pp = new THREE.Mesh(new THREE.SphereGeometry(1, 12, 10), col);
          pp.scale.set(0.105, 0.105, 0.045);
          pp.position.set(fx + Math.cos(an) * 0.12, h + Math.sin(an) * 0.12, fz);
          item.add(pp);
        }
        const mid = new THREE.Mesh(new THREE.SphereGeometry(0.075, 12, 10), i % 2 ? flat(0xff9d24) : middle);
        mid.position.set(fx, h, fz + 0.04);
        mid.scale.z = 0.45;
        item.add(mid);
      });
      // about 2.5 times the earlier groups
      item.scale.setScalar(2.5);
      item.traverse((o) => { o.raycast = () => {}; });
      this.toy.add(item);
    });
    // bright daytime sky for the kids' toy landscape
    const skyMat = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
      vertexShader: "varying vec3 vSky;\nvoid main(){ vSky = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }",
      fragmentShader: "varying vec3 vSky;\nvoid main(){ float t = clamp(normalize(vSky).y * 3.2, 0.0, 1.0); gl_FragColor = vec4(mix(vec3(0.62, 0.88, 0.98), vec3(0.08, 0.45, 0.88), t), 1.0);\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n}",
    });
    const sky = new THREE.Mesh(new THREE.SphereGeometry(600, 32, 16), skyMat);
    sky.name = "kids-robot-sky";
    sky.renderOrder = -10;
    sky.frustumCulled = false;
    sky.raycast = () => {};
    this.toy.add(sky);

    // gently rolling green lawn at the sides and in the distance
    const moundMats = [0x72be52, 0x83c957, 0x9adb64].map(flat);
    for (let i = 0; i < 10; i++) {
      const side = i % 2 ? 1 : -1;
      const tier = Math.floor(i / 2);
      const mound = new THREE.Mesh(new THREE.SphereGeometry(1, 32, 16), moundMats[tier % 3]);
      mound.position.set(side * (30 + tier * 22), -3.5, -35 - tier * 48);
      mound.scale.set(24 + tier * 9, 4.2 + tier * 1.6, 25 + tier * 8);
      mound.raycast = () => {};
      this.toy.add(mound);
    }
    // green bank covering the far edge of the lawn
    const bank = new THREE.Mesh(new THREE.PlaneGeometry(2400, 600), flat(0x83c957));
    bank.rotation.x = -Math.PI / 2;
    bank.position.set(0, -0.08, -100);
    bank.raycast = () => {};
    this.toy.add(bank);
    const wall = new THREE.Mesh(new THREE.PlaneGeometry(2400, 300), flat(0x789fa3));
    wall.position.set(0, -135, -370);
    wall.raycast = () => {};
    this.toy.add(wall);

    this.toy.visible = false;
    this.world.scene.add(this.toy);
  }

  /** Hide the photo horizon and the black lamp poles at the edges; gently roll the ground. */
  private dressToyWorld(on: boolean): void {
    const w = this.world;
    if (on) {
      w.scene.traverse((o) => {
        if ((["train-trees", "train-backdrop-mountains", "train-gantry", "atmosphere-dark-ridge", "train-rail", "train-ballast", "train-shoulder", "train-sleepers"].includes(o.name)) && o.visible) {
          o.visible = false;
          this.hiddenScenery.add(o);
        }
      });
      const hz = w.scene.getObjectByName("train-horizon");
      if (hz && hz.visible) { hz.visible = false; this.horizonHidden = hz; }
      if (!this.lampSaved.length) {
        const m = new THREE.Matrix4();
        w.scene.traverse((o) => {
          const im = o as THREE.InstancedMesh;
          if (!im.isInstancedMesh || im.geometry.type !== "CylinderGeometry") return;
          const gp = (im.geometry as THREE.CylinderGeometry).parameters;
          if (Math.abs(gp.height - 5.2) > 0.01 || Math.abs(gp.radiusTop - 0.09) > 0.001) return;
          for (let i = 0; i < im.count; i++) {
            im.getMatrixAt(i, m);
            this.lampSaved.push({ mesh: im, i, m: m.clone() });
            const z = new THREE.Vector3().setFromMatrixPosition(m);
            void z;
            m.scale(new THREE.Vector3(0.0001, 0.0001, 0.0001));
            im.setMatrixAt(i, m);
          }
          im.instanceMatrix.needsUpdate = true;
        });
        // lamp bulbs sit beside the poles
        w.scene.traverse((o) => {
          const im = o as THREE.InstancedMesh;
          if (!im.isInstancedMesh || im.geometry.type !== "SphereGeometry") return;
          const gp = (im.geometry as THREE.SphereGeometry).parameters;
          if (Math.abs(gp.radius - 0.26) > 0.001) return;
          for (let i = 0; i < im.count; i++) {
            im.getMatrixAt(i, m);
            this.lampSaved.push({ mesh: im, i, m: m.clone() });
            m.scale(new THREE.Vector3(0.0001, 0.0001, 0.0001));
            im.setMatrixAt(i, m);
          }
          im.instanceMatrix.needsUpdate = true;
        });
      }
      if (!this.groundSaved.length) {
        for (const name of [] as string[]) {
          const mesh = w.scene.getObjectByName(name) as THREE.Mesh | undefined;
          if (!mesh) continue;
          const pos = mesh.geometry.attributes.position as THREE.BufferAttribute;
          this.groundSaved.push({ mesh, pos: Float32Array.from(pos.array as Float32Array) });
          for (let i = 0; i < pos.count; i++) {
            const flat = name === "train-ground";
            const x = pos.getX(i);
            const z = flat ? -pos.getY(i) + mesh.position.z : pos.getZ(i) + mesh.position.z;
            const side = THREE.MathUtils.smoothstep(Math.abs(x), 5, 16);
            const roll = (0.55 + 0.45 * Math.sin(x * 0.11 + z * 0.05)) * (0.6 + 0.4 * Math.cos(z * 0.07));
            // the ground plane is rotated flat, so its local z is the world height
            if (flat) pos.setZ(i, pos.getZ(i) + side * roll * 1.1);
            else pos.setY(i, pos.getY(i) + side * roll * 0.4);
          }
          pos.needsUpdate = true;
          mesh.geometry.computeVertexNormals();
        }
      }
      this.toy.visible = true;
    } else {
      for (const o of this.hiddenScenery) o.visible = true;
      this.hiddenScenery.clear();
      if (this.hiddenTee) { this.hiddenTee.layers.set(0); this.hiddenTee = null; }
      this.hero.visible = false;
      this.cheer.visible = false;
      if (this.horizonHidden) { this.horizonHidden.visible = true; this.horizonHidden = null; }
      for (const s of this.lampSaved) { s.mesh.setMatrixAt(s.i, s.m); s.mesh.instanceMatrix.needsUpdate = true; }
      this.lampSaved = [];
      for (const g of this.groundSaved) {
        (g.mesh.geometry.attributes.position as THREE.BufferAttribute).copyArray(g.pos);
        g.mesh.geometry.attributes.position.needsUpdate = true;
        g.mesh.geometry.computeVertexNormals();
      }
      this.groundSaved = [];
      this.toy.visible = false;
    }
  }
  private readonly crossings = new Set<THREE.Object3D>();
  private botsOriginal: THREE.Material | null = null;
  private readonly strip: THREE.Mesh;
  private readonly fallback = new THREE.Group();
  private readonly materials = new Map<THREE.Mesh, THREE.Material | THREE.Material[]>();
  private readonly lights = new Map<THREE.Light, () => void>();
  private fog: THREE.Scene["fog"] = null;
  private kidsFog: THREE.FogExp2 | null = null;
  private readonly ray = new THREE.Raycaster();
  private readonly plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  private readonly clones: THREE.Material[] = [];

  private readonly world: TrainWorld;
  constructor(world: TrainWorld) {
    this.world = world;
    this.root.name = "kids-robot-field";
    this.root.visible = false;
    // matte coral / white / yellow bullseye; no glow, so the separate colours stay clear
    const flat = (color: number) => new THREE.MeshBasicMaterial({ color, toneMapped: false, fog: false });
    const disc = (radius: number, color: number, z: number) => {
      const mesh = new THREE.Mesh(new THREE.CircleGeometry(radius, 48), flat(color));
      mesh.position.z = z;
      return mesh;
    };
    const star = (radius: number, color: number, z: number) => {
      const shape = new THREE.Shape();
      for (let k = 0; k < 10; k++) {
        const r = k % 2 === 0 ? radius : radius * 0.45;
        const an = Math.PI / 2 + (k * Math.PI) / 5;
        if (k === 0) shape.moveTo(Math.cos(an) * r, Math.sin(an) * r);
        else shape.lineTo(Math.cos(an) * r, Math.sin(an) * r);
      }
      shape.closePath();
      const mesh = new THREE.Mesh(new THREE.ShapeGeometry(shape), flat(color));
      mesh.position.z = z;
      return mesh;
    };
    this.chest.name = "kids-robot-chest";
    this.ball = new KidsBall(world.scene);
    this.eyes.name = "kids-robot-eyes";
    for (const side of [-1, 1]) {
      const rim = disc(0.105, 0x10213d, 0);
      rim.scale.set(1, 1.08, 1);
      rim.position.x = side * 0.155;
      const eye = disc(0.084, 0x67f5ff, 0.01);
      eye.scale.set(1, 1.08, 1);
      eye.position.x = side * 0.155;
      const pupil = disc(0.041, 0x123b62, 0.02);
      pupil.position.set(side * 0.155, -0.005, 0.02);
      const spark = disc(0.022, 0xffffff, 0.03);
      spark.position.set(side * 0.155 - 0.02, 0.032, 0.03);
      this.eyes.add(rim, eye, pupil, spark);
    }
    this.chest.add(
      disc(0.365, 0x10213d, 0.000),
      disc(0.345, 0xf25444, 0.006),
      disc(0.245, 0xf4f1e8, 0.012),
      disc(0.165, 0xffc928, 0.018),
      star(0.125, 0x10213d, 0.024),
      star(0.090, 0xf4f1e8, 0.030),
    );
    this.shadow = new THREE.Mesh(
      new THREE.CircleGeometry(1, 32),
      new THREE.MeshBasicMaterial({ color: 0x315e2c, transparent: true, opacity: 0.42, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 }),
    );
    this.shadow.rotation.x = -Math.PI / 2;
    this.strip = new THREE.Mesh(
      new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({ color: 0xfff29a, transparent: true, opacity: 0.85, depthWrite: false }),
    );
    const looks = [
      { kind: "robot" as const, body: "#ff7eb6", eye: "#ffffff", head: "round" as const, antennae: 1 as const },
      { kind: "robot" as const, body: "#8b7cff", eye: "#ffffff", head: "square" as const, antennae: 2 as const },
    ];
    for (const look of looks) {
      const r = buildRobot(look as unknown as Parameters<typeof buildRobot>[0]);
      this.fallback.add(r.root);
    }
    this.root.add(this.hero, this.cheer, this.chest, this.eyes, this.smile, this.shadow, this.strip, this.fallback);
    this.eyes.visible = false;
    this.smile.visible = false;
    this.buildToyWorld();
    world.scene.add(this.root);
  }

  private groundAt(camera: THREE.PerspectiveCamera, sx: number, sy: number): THREE.Vector3 {
    this.ray.setFromCamera(new THREE.Vector2(sx * 2 - 1, 1 - sy * 2), camera);
    const out = new THREE.Vector3();
    if (!this.ray.ray.intersectPlane(this.plane, out)) out.set(0, 0, camera.position.z - 20);
    return out;
  }

  /** Choose formation slots from the tee camera. */
  layout(camera: THREE.PerspectiveCamera): void {
    camera.updateMatrixWorld();
    const slots = SLOTS.map(([sx, sy, h]) => {
      const p = this.groundAt(camera, sx, sy);
      let scale = 2;
      for (let k = 0; k < 3; k++) {
        const foot = p.clone().project(camera);
        const head = p.clone().setY(1.65 * scale).project(camera);
        const frac = Math.max(0.01, (head.y - foot.y) / 2);
        scale *= h / frac;
      }
      return { x: p.x, z: p.z, scale };
    });
    this.world.swarm.setKidsSlots(slots);
  }

  private setMaterial(mesh: THREE.Mesh, base: number, opts: { emissive?: number; grass?: boolean; width?: number } = {}): void {
    if (Array.isArray(mesh.material)) return;
    if (!this.materials.has(mesh)) this.materials.set(mesh, mesh.material);
    const m = new THREE.MeshStandardMaterial({ color: base, roughness: 0.88, metalness: 0 });
    if (opts.emissive !== undefined) {
      m.emissive.setHex(opts.emissive);
      m.emissiveIntensity = opts.grass ? 0.28 : 0.15;
    }
    if (opts.grass) {
      m.onBeforeCompile = (shader) => {
        shader.vertexShader = shader.vertexShader
          .replace("#include <common>", "#include <common>\nvarying vec3 vKidsAt;")
          .replace("#include <begin_vertex>", "#include <begin_vertex>\nvKidsAt = (modelMatrix * vec4(position, 1.0)).xyz;");
        shader.fragmentShader = shader.fragmentShader
          .replace("#include <common>", "#include <common>\nvarying vec3 vKidsAt;")
          .replace("#include <opaque_fragment>", "float stripe = smoothstep(-0.08, 0.08, sin(vKidsAt.z * 0.36 + 0.6));\noutgoingLight = mix(vec3(0.1683, 0.5149, 0.0844), vec3(0.3231, 0.7084, 0.1274), stripe);\n#include <opaque_fragment>");
      };
      m.customProgramCacheKey = () => "kids-robot-grass-stripes-r15";
    }
    this.clones.push(m);
    mesh.material = m;
  }

  /** Soft bright haze over the painted mountains and the viaduct; the sky stays mostly clear. */
  private addHaze(mesh: THREE.Mesh): void {
    if (Array.isArray(mesh.material)) return;
    if (!this.materials.has(mesh)) this.materials.set(mesh, mesh.material);
    const m = mesh.material.clone();
    m.onBeforeCompile = (shader) => {
      shader.fragmentShader = shader.fragmentShader.replace("#include <color_fragment>", "#include <color_fragment>\n" + [
        "{ vec3 c = diffuseColor.rgb;",
        "float sky = smoothstep(0.02, 0.18, c.b - max(c.r, c.g * 0.95));",
        "float lum = dot(c, vec3(0.3, 0.59, 0.11));",
        "vec3 soft = mix(c, vec3(lum), 0.10);",
        "diffuseColor.rgb = mix(soft, vec3(0.55, 0.76, 0.86), mix(0.20, 0.0, sky)); }"
      ].join("\n"));
    };
    m.customProgramCacheKey = () => "kids-robot-horizon-haze";
    this.clones.push(m);
    mesh.material = m;
  }

  private enable(): void {
    this.on = true;
    const w = this.world;
    w.scene.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (mesh.isMesh) {
        switch (o.name) {
          case "train-ground": this.setMaterial(mesh, 0x55a93a, { emissive: 0x2d7420, grass: true }); break;
          case "train-shoulder": this.setMaterial(mesh, 0x62b342, { emissive: 0x2d7420, grass: true }); break;
          case "train-ballast": this.setMaterial(mesh, 0xa9855c, { emissive: 0x3d2b18 }); break;
          case "train-sleepers": this.setMaterial(mesh, 0xe0a365, { emissive: 0x4a2810 }); mesh.scale.z = 1; break;
          case "train-guide-strip": o.visible = false; break;
          case "train-horizon": this.addHaze(mesh); break;
        }
      }
      if (o.name === "train-headlight-beam") o.visible = false;
      const l = o as THREE.Light;
      if ((l as THREE.DirectionalLight).isDirectionalLight || (l as THREE.HemisphereLight).isHemisphereLight) {
        const color = l.color.clone(), intensity = l.intensity;
        const h = l as THREE.HemisphereLight;
        const ground = h.isHemisphereLight ? h.groundColor.clone() : null;
        this.lights.set(l, () => {
          l.color.copy(color); l.intensity = intensity;
          if (ground) h.groundColor.copy(ground);
        });
        if (h.isHemisphereLight) {
          h.color.setHex(0xe8f6ff); h.groundColor.setHex(0x6aa84a); h.intensity = 1.25;
        } else if (l.position.z > 0) {
          l.color.setHex(0xfff1c8); l.intensity = 2.6;
        } else {
          l.color.setHex(0xffe6b0); l.intensity = 0.9;
        }
      }
    });
    // the tee ball's strong coloured light washes out the foreground in daylight
    w.scene.traverse((o) => {
      const l = o as THREE.PointLight;
      if (!l.isPointLight) return;
      const saved = l.intensity;
      this.lights.set(l, () => { l.intensity = saved; });
      l.intensity = saved * 0.15;
    });
    this.fog = w.scene.fog;
    this.kidsFog = new THREE.FogExp2(0xc5e8f5, 0.0008);
    w.scene.fog = this.kidsFog;
    const mat = w.swarm.bots.material as THREE.MeshStandardMaterial;
    mat.metalness = 0.18;
    mat.roughness = 0.55;
    const pale = mat.clone();
    pale.onBeforeCompile = (shader) => {
      shader.vertexShader = shader.vertexShader
        .replace("#include <common>", "#include <common>\nattribute float kidsSide;\nvarying float vKidsSide;")
        .replace("#include <begin_vertex>", "#include <begin_vertex>\nvKidsSide = kidsSide;");
      shader.fragmentShader = shader.fragmentShader
        .replace("#include <common>", "#include <common>\nvarying float vKidsSide;")
        .replace("#include <color_fragment>", "#include <color_fragment>\ndiffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.62, 0.72, 0.78), vKidsSide * 0.48);");
    };
    pale.customProgramCacheKey = () => "kids-robot-pale-sides";
    this.botsOriginal = mat;
    this.clones.push(pale);
    w.swarm.bots.material = pale;
    this.root.visible = true;
  }

  disable(): void {
    if (!this.on) return;
    this.on = false;
    const w = this.world;
    for (const [mesh, mat] of this.materials) mesh.material = mat;
    this.materials.clear();
    for (const m of this.clones) m.dispose();
    this.clones.length = 0;
    for (const restore of this.lights.values()) restore();
    this.lights.clear();
    w.scene.fog = this.fog;
    const strip = w.scene.getObjectByName("train-guide-strip");
    if (strip) strip.visible = true;
    w.train.traverse((o) => {
      if (o.name === "train-headlight-beam" || o.name === "train-water-reticle") o.visible = true;
      if (o.userData.kidsSeat) {
        const s = o.userData.kidsSeat as { x: number; y: number; z: number; ry: number };
        o.position.set(s.x, s.y, s.z);
        o.rotation.y = s.ry;
        o.scale.setScalar(0.9);
        delete o.userData.kidsScale;
        delete o.userData.kidsSeat;
      }
      o.visible = true;
    });
    const mat = w.swarm.bots.material as THREE.MeshStandardMaterial;
    mat.metalness = 0.62;
    mat.roughness = 0.34;
    this.dressToyWorld(false);
    this.root.visible = false;
    if (this.botsOriginal) { w.swarm.bots.material = this.botsOriginal as THREE.MeshStandardMaterial; this.botsOriginal = null; }
    for (const c of this.crossings) c.visible = true;
    this.crossings.clear();
  }

  apply(on: boolean, camera: THREE.PerspectiveCamera): THREE.Vector3 | null {
    if (!on) { this.disable(); this.ball.update(false, this.world.energy, camera, false, 0); return null; }
    if (!this.on) this.enable();
    this.dressToyWorld(true);
    const w = this.world;
    camera.updateMatrixWorld();
    w.scene.updateMatrixWorld();
    w.scene.traverse((o) => {
      if (o.name === "train-headlight-beam" || o.name === "train-water-reticle" || o.name === "train-guide-strip") o.visible = false;
      if (o.name === "train-crossing") { this.crossings.add(o); o.visible = false; }
      const mesh = o as THREE.Mesh;
      if (mesh.isMesh && !Array.isArray(mesh.material) && (mesh.material as THREE.MeshBasicMaterial).wireframe) o.visible = false;
    });
    // no chest decoration during the celebration, and none on a side robot that has not stepped forward yet
    const shown = !(w.swarm.kidsHold || w.swarm.kidsShotPendingCentre());
    const active = shown ? w.swarm.kidsActive() : null;
    const scale = w.swarm.kidsActiveScale();
    this.chest.visible = !!active;
    this.shadow.visible = !!active;
    this.strip.visible = !!active;
    this.eyes.visible = false;
    this.smile.visible = false;
    this.placeKidsFlyer(camera);
    const lead = w.swarm.kidsActive();
    this.hero.visible = !!lead && shown;
    if (lead && shown) {
      this.hero.position.copy(lead);
      this.hero.scale.setScalar(scale);
      this.hero.rotation.set(0, Math.atan2(camera.position.x - lead.x, camera.position.z - lead.z) * 0.5, 0);
      w.swarm.hideKidsInstance("hero");
    }
    this.placeSideGardens(camera);
    const tee = w.train.getObjectByName("tee");
    this.ball.update(true, w.energy, camera, !!tee?.visible, -0.46);
    // kids: the ball rests on the lawn; keep tee.visible as the ball's own ready signal
    if (tee) { tee.layers.set(31); this.hiddenTee = tee; }
    let chest: THREE.Vector3 | null = null;
    if (active) {
      this.eyes.position.set(active.x, active.y + 0.36 * scale, active.z + 0.43 * scale);
      this.eyes.scale.setScalar(scale);
      this.smile.position.set(active.x, active.y + 0.25 * scale, active.z + 0.44 * scale);
      this.smile.scale.setScalar(scale);
      // one clear target on the lower body, below the cream face
      this.hero.updateMatrixWorld();
      chest = this.hero.localToWorld(new THREE.Vector3(0, -0.27, 0.40));
      this.chest.position.copy(chest);
      this.chest.rotation.copy(this.hero.rotation);
      this.chest.scale.setScalar(scale * 0.68);
      const pulse = 1 + 0.04 * Math.sin(performance.now() / 220);
      this.chest.scale.multiplyScalar(pulse);
      this.shadow.position.set(active.x, 0.19, active.z);
      this.shadow.scale.set(0.85 * scale, 0.5 * scale, 1);
      const to = active.z + 0.5 * scale;
      const startZ = w.train.position.z - 8.8;
      const length = Math.max(0.1, startZ - to);
      this.strip.position.set(0, 0.205, (startZ + to) / 2);
      this.strip.scale.set(0.3, 1, length);
    }

    // rescued companions stand far to the left and right, away from the robots
    const crew = w.crew.group.children;
    this.fallback.visible = crew.length === 0;
    const people = crew.length ? crew : this.fallback.children;
    w.train.updateMatrixWorld();
    people.forEach((p) => {
      if (crew.length && !p.userData.kidsSeat) {
        p.userData.kidsSeat = { x: p.position.x, y: p.position.y, z: p.position.z, ry: p.rotation.y };
      }
    });
    return chest;
  }

  /** Kids: the hit robot celebrates fully visible above the medal, at (50 %, 30 %). */
  private placeKidsFlyer(camera: THREE.PerspectiveCamera): void {
    const f = this.world.swarm.kidsFlyer();
    this.cheer.visible = !!f;
    if (!f) return;
    camera.updateMatrixWorld();
    const depth = 12;
    const viewH = 2 * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) * depth;
    const bob = Math.sin(performance.now() / 180) * 0.004;
    const local = new THREE.Vector3(0, (1 - (0.30 + bob) * 2) * viewH / 2, -depth);
    const at = camera.localToWorld(local);
    f.pos.set(at.x, at.y, at.z);
    this.world.swarm.hideKidsInstance("flyer", f.pos);
    this.cheer.position.copy(at);
    this.cheer.quaternion.copy(camera.quaternion);
    // 26 % of the frame: between the top HUD and the medal below
    this.cheer.scale.setScalar((viewH * 0.26) / 1.72);
  }

  private placeSideGardens(camera: THREE.PerspectiveCamera): void {
    // keep the backdrop ahead of the train as it travels between stations
    const trainZ = this.world.train.position.z;
    for (const o of this.toy.children) {
      if (o.userData.baseZ === undefined) o.userData.baseZ = o.position.z;
      if (o.name === "kids-robot-sky") {
        o.position.copy(camera.position);
      } else if (o.userData.kind === "garden") {
        const [sx, sy] = o.userData.screen as [number, number];
        // only settle the groups while aiming, so they stay put during the shot
        if (o.userData.trainZ !== trainZ || !o.userData.placed) {
          const at = this.groundAt(camera, sx, sy);
          const side = THREE.MathUtils.smoothstep(Math.abs(at.x), 5, 16);
          const roll = (0.55 + 0.45 * Math.sin(at.x * 0.11 + at.z * 0.05)) * (0.6 + 0.4 * Math.cos(at.z * 0.07));
          void side; void roll;
          at.y = 0;
          o.position.copy(at);
          o.rotation.y = Math.atan2(camera.position.x - at.x, camera.position.z - at.z);
          // keep smaller distant groups in proportion, still clearly enlarged
          const dist = Math.max(4, camera.position.distanceTo(at));
          o.scale.setScalar(THREE.MathUtils.clamp(dist * 0.085, 0.5, 2.0));
          o.userData.placed = true;
          o.userData.trainZ = trainZ;
        }
        // keep every part of the group between 6 % and 94 % of the frame width
        for (let k = 0; k < 4; k++) {
          o.updateMatrixWorld(true);
          let lo = Infinity, hi = -Infinity;
          o.traverse((c) => {
            const mesh = c as THREE.Mesh;
            if (!mesh.isMesh) return;
            if (!mesh.geometry.boundingSphere) mesh.geometry.computeBoundingSphere();
            const bs = mesh.geometry.boundingSphere!;
            const centre = c.localToWorld(bs.center.clone());
            const cv = centre.clone().applyMatrix4(camera.matrixWorldInverse);
            const radius = bs.radius * c.getWorldScale(new THREE.Vector3()).x;
            const depth = Math.max(0.1, -cv.z);
            const halfW = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) * depth * camera.aspect;
            lo = Math.min(lo, ((cv.x - radius) / halfW + 1) / 2);
            hi = Math.max(hi, ((cv.x + radius) / halfW + 1) / 2);
          });
          if (lo >= 0.06 && hi <= 0.94) break;
          const depth = Math.max(0.1, -o.position.clone().applyMatrix4(camera.matrixWorldInverse).z);
          const width = 2 * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) * depth * camera.aspect;
          o.position.x += (lo < 0.06 ? 0.062 - lo : 0.938 - hi) * width;
        }
      } else {
        o.position.z = (o.userData.baseZ as number) + trainZ;
      }
    }
  }

  /** Place companions using the current tee camera. */
  companions(camera: THREE.PerspectiveCamera): void {
    if (!this.on) return;
    const w = this.world;
    const crew = w.crew.group.children;
    const people = crew.length ? crew : this.fallback.children;
    people.forEach((p, i) => {
      const side = i % 2 === 0 ? -1 : 1;
      const tier = Math.floor(i / 2);
      const sx = side < 0 ? 0.1 + tier * 0.045 : 0.9 - tier * 0.045;
      const sy = 0.82 - tier * 0.1;
      const at = this.groundAt(camera, sx, sy);
      const foot = at.clone().project(camera);
      const head = at.clone().setY(1).project(camera);
      const h = tier === 0 ? 0.13 : 0.09;
      const sc = h / Math.max(0.001, (head.y - foot.y) / 2);
      p.position.copy(p.parent ? p.parent.worldToLocal(at.clone()) : at);
      p.rotation.y = Math.atan2(camera.position.x - at.x, camera.position.z - at.z);
      p.scale.setScalar(sc);
      p.userData.kidsScale = sc;
      // kids: the companion figures at the sides compete with the targets
      p.visible = false;
    });
  }
}
