import * as THREE from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import { KIDS_RESULT_EVENT, type KidsResultDetail } from "../../ui/kidsResult";
import type { AaaPostConfig } from "../../core/postPipeline";

export type ToyTheme = "robot" | "crystal" | "bullseye";
export type ToyState = {
  ready: boolean;
  /** 0..1 while the ball is in flight, otherwise null */
  flight: number | null;
  /** horizontal miss offset, negative left */
  miss: number;
  hero: boolean;
  effect?: "normal" | "bomb" | "tnt";
  fuse?: number;
  blastAge?: number;
};

function canvasTex(w: number, h: number, draw: (x: CanvasRenderingContext2D) => void): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = w; c.height = h;
  draw(c.getContext("2d")!);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function starShape(outer: number, inner: number): THREE.Shape {
  const s = new THREE.Shape();
  for (let i = 0; i < 10; i++) {
    const a = Math.PI / 2 + i * Math.PI / 5;
    const r = i % 2 ? inner : outer;
    if (i === 0) s.moveTo(Math.cos(a) * r, Math.sin(a) * r);
    else s.lineTo(Math.cos(a) * r, Math.sin(a) * r);
  }
  s.closePath();
  return s;
}

/** A self-contained kids stage. It never draws or changes the adult scene. */
export class KidsToyStage {
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(50, 16 / 9, 0.1, 600);
  private world = new THREE.Group();
  private backdrop!: THREE.Mesh;
  private hero = new THREE.Group();
  private flyers: THREE.Group[] = [];
  private badges: THREE.Mesh[] = [];
  private shocks: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>[] = [];
  private cheer = new THREE.Group();
  private ball = new THREE.Group();
  private guides = new THREE.Group();
  private chevrons: THREE.Group[] = [];
  private aimMark = new THREE.Group();
  private reward = new THREE.Group();
  private heroShadow!: THREE.Mesh;
  private ballShadow!: THREE.Mesh;
  private readonly mats = new Map<string, THREE.Material>();
  private readonly geos = new Map<string, THREE.BufferGeometry>();
  private readonly animations: ((t: number) => void)[] = [];
  private aspect = 0;
  private rewardAt = -1;
  private aimX = 0.5;
  private aimY = 0.46;
  private aimedAt = -1;
  private disposed = false;
  readonly theme: ToyTheme;
  private renderedBackdrop: THREE.Mesh | null = null;
  private renderedTexture: THREE.Texture | null = null;

  constructor(theme: ToyTheme) {
    this.theme = theme;
    this.scene.add(this.world);
    const post: AaaPostConfig = {
      bloomStrength: 0, bloomRadius: 0, bloomThreshold: 1, warmHighlights: 0, coolShadows: 0,
      vignetteStrength: 0, contrast: 1, saturation: 1, kidsGardenColors: true,
    };
    this.scene.userData.__aaaPost = post;
    window.addEventListener(KIDS_RESULT_EVENT, this.onResult);
    window.addEventListener("pointerdown", this.onPointer, true);
    void this.loadRenderedBackdrop();
  }

  private async loadRenderedBackdrop(): Promise<void> {
    const base = (import.meta.env?.BASE_URL || "/") + "kids/" + this.theme + "/";
    let url = "";
    try {
      const r = await fetch(base + "index.json", { cache: "no-cache" });
      if (!r.ok || !(r.headers.get("content-type") || "").includes("json")) return;
      const info = await r.json() as { file?: string; laneIncluded?: boolean };
      if (info?.file !== "stage.webp" || this.disposed) return;
      const response = await fetch(base + info.file);
      if (!response.ok) throw new Error("HTTP " + response.status);
      const blob = await response.blob();
      if (blob.size >= 3_000_000) throw new Error("image must be smaller than 3 MB");
      if (this.disposed) return;
      url = URL.createObjectURL(blob);
      const image = new Image();
      image.src = url;
      await image.decode();
      if (this.disposed) return;
      const texture = new THREE.Texture(image);
      texture.colorSpace = THREE.SRGBColorSpace;
      texture.repeat.set(1, 1);
      texture.needsUpdate = true;
      this.renderedTexture = texture;
      const mesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({
        map: texture, toneMapped: false, fog: false, depthWrite: false, depthTest: false,
      }));
      // Keep the foreground crisp and give distant scenery less contrast
      // than the playable pieces, even on a washed-out projector.
      mesh.material.onBeforeCompile = shader => {
        shader.fragmentShader = shader.fragmentShader.replace("#include <map_fragment>", `
          #include <map_fragment>
          float distanceFade = smoothstep(.18, .72, vMapUv.y);
          float luma = dot(diffuseColor.rgb, vec3(.2126, .7152, .0722));
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(luma), .20 * distanceFade);
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.54, .80, 1.), .10 * distanceFade);
        `);
      };
      mesh.name = "kids-" + this.theme + "-rendered-backdrop";
      mesh.userData.laneIncluded = true;
      mesh.frustumCulled = false;
      mesh.raycast = () => {};
      mesh.renderOrder = -1000;
      this.renderedBackdrop = mesh;
      this.scene.add(mesh);
    } catch (error) {
      if (!this.disposed) console.warn("Kids " + this.theme + " backdrop could not be loaded", error);
    } finally {
      if (url) URL.revokeObjectURL(url);
    }
  }

  private applyRenderedBackdrop(): void {
    const mesh = this.renderedBackdrop, texture = this.renderedTexture;
    if (!mesh || !texture) return;
    const image = texture.image as HTMLImageElement;
    const ia = image.naturalWidth / image.naturalHeight;
    const aspect = this.camera.aspect;
    if (aspect > ia) { const k = ia / aspect; texture.repeat.set(1, k); texture.offset.set(0, (1 - k) / 2); }
    else { const k = aspect / ia; texture.repeat.set(k, 1); texture.offset.set((1 - k) / 2, 0); }
    const depth = 180;
    mesh.position.copy(this.camera.localToWorld(new THREE.Vector3(0, 0, -depth)));
    mesh.quaternion.copy(this.camera.quaternion);
    mesh.scale.set(this.unit(depth) * aspect / this.camera.zoom, this.unit(depth) / this.camera.zoom, 1);
    const keep = new Set<THREE.Object3D>([
      this.hero, this.cheer, this.ball, this.guides, this.aimMark, this.heroShadow, this.ballShadow, this.reward,
    ]);
    if (this.shocks.length) {
      for (const shock of this.shocks) keep.add(shock);
      for (const child of [...this.flyers, ...this.badges]) keep.add(child);
    }
    for (const child of this.world.children) if (!keep.has(child)) child.visible = false;
  }

  private readonly onResult = (e: Event): void => {
    const d = (e as CustomEvent<KidsResultDetail>).detail;
    if (d && (d.outcome === "hit" || d.outcome === "super")) this.rewardAt = performance.now();
  };

  private readonly onPointer = (e: PointerEvent): void => {
    if (!(e.target instanceof HTMLCanvasElement) || e.shiftKey) return;
    const x = e.clientX / Math.max(1, window.innerWidth);
    const y = e.clientY / Math.max(1, window.innerHeight);
    this.aimX = x; this.aimY = y;
    this.aimedAt = performance.now();
  };

  private mat(color: number, kind: "toy" | "flat" | "tin" = "toy"): THREE.MeshBasicMaterial {
    const key = color + ":" + kind;
    const old = this.mats.get(key) as THREE.MeshBasicMaterial | undefined;
    if (old) return old;
    const m = new THREE.MeshBasicMaterial({ color, toneMapped: false, fog: false });
    if (kind !== "flat") {
      m.onBeforeCompile = (shader) => {
        shader.vertexShader = "varying vec3 vToyNormal;\n" + shader.vertexShader.replace("#include <begin_vertex>",
          "#include <begin_vertex>\nvToyNormal = normalize(normalMatrix * normal);");
        shader.fragmentShader = "varying vec3 vToyNormal;\n" + shader.fragmentShader.replace("#include <opaque_fragment>", [
          "vec3 toyN = normalize(vToyNormal);",
          "float toyD = dot(toyN, normalize(vec3(-0.58, 0.66, 0.47)));",
          "vec3 toyC = outgoingLight * mix(vec3(0.38, 0.49, 0.68), vec3(1.12, 1.04, 0.91), smoothstep(-0.35, 0.86, toyD));",
          kind === "tin"
            ? "toyC += vec3(1.0, 0.91, 0.70) * pow(max(dot(toyN, normalize(vec3(-0.58, 0.66, 1.47))), 0.0), 42.0) * 0.52;"
            : "toyC += vec3(1.0, 0.91, 0.70) * pow(max(dot(toyN, normalize(vec3(-0.58, 0.66, 1.47))), 0.0), 32.0) * 0.28;",
          "float toyRim = pow(1.0 - abs(toyN.z), 2.5) * smoothstep(-0.1, 0.7, -toyN.x * 0.6 + toyN.y * 0.8);",
          "toyC += vec3(0.10, 0.07, 0.02) * toyRim;",
          "outgoingLight = toyC;",
          "#include <opaque_fragment>",
        ].join("\n"));
      };
      m.customProgramCacheKey = () => "kids-toy-stage-" + kind;
    }
    this.mats.set(key, m);
    return m;
  }

  private geo(kind: string): THREE.BufferGeometry {
    let g = this.geos.get(kind);
    if (g) return g;
    switch (kind) {
      case "sphere": g = new THREE.SphereGeometry(1, 28, 20); break;
      case "box": g = new RoundedBoxGeometry(1, 1, 1, 4, 0.20); break;
      case "cyl": g = new THREE.CylinderGeometry(1, 1, 1, 32); break;
      case "torus": g = new THREE.TorusGeometry(1, 0.13, 12, 48); break;
      case "rock": {
        g = new THREE.IcosahedronGeometry(1, 1);
        break;
      }
      default: g = new THREE.SphereGeometry(1, 16, 12);
    }
    this.geos.set(kind, g);
    return g;
  }

  private mesh(p: THREE.Object3D, kind: string, color: number, x: number, y: number, z: number,
    sx: number, sy = sx, sz = sx, mk: "toy" | "flat" | "tin" = "toy"): THREE.Mesh {
    const m = new THREE.Mesh(this.geo(kind), this.mat(color, mk));
    m.position.set(x, y, z); m.scale.set(sx, sy, sz);
    p.add(m);
    return m;
  }
  private group(p: THREE.Object3D, x = 0, y = 0, z = 0): THREE.Group {
    const g = new THREE.Group(); g.position.set(x, y, z); p.add(g); return g;
  }
  private at(x: number, y: number, depth: number): THREE.Vector3 {
    const t = Math.tan(THREE.MathUtils.degToRad(this.camera.fov / 2));
    return this.camera.localToWorld(new THREE.Vector3((x * 2 - 1) * t * this.camera.aspect * depth, (1 - y * 2) * t * depth, -depth));
  }
  private ground(x: number, y: number): THREE.Vector3 {
    const p = this.at(x, y, 1);
    const d = p.sub(this.camera.position);
    if (d.y > -0.025) d.y = -0.025;
    return this.camera.position.clone().addScaledVector(d, -this.camera.position.y / d.y);
  }
  private unit(depth: number): number {
    return 2 * Math.tan(THREE.MathUtils.degToRad(this.camera.fov / 2)) * depth;
  }
  private depth(p: THREE.Vector3): number {
    return -p.clone().applyMatrix4(this.camera.matrixWorldInverse).z;
  }
  /** Put a model whose feet are at local y=0 onto the ground at a screen position. */
  private stand(p: THREE.Object3D, x: number, y: number, modelH: number, screenH: number): THREE.Group {
    const g = this.group(p);
    const pos = this.ground(x, y);
    g.position.copy(pos);
    g.scale.setScalar(this.unit(this.depth(pos)) * screenH / modelH);
    g.rotation.y = Math.atan2(-pos.x, -pos.z) * 0.55;
    return g;
  }
  private facing(g: THREE.Object3D, x: number, y: number, depth: number, screenH: number, modelH: number): void {
    g.position.copy(this.at(x, y, depth));
    g.quaternion.copy(this.camera.quaternion);
    g.scale.setScalar(this.unit(depth) * screenH / modelH);
    g.updateMatrixWorld(true);
  }

  private shadow(p: THREE.Object3D, x: number, z: number, rx: number, rz: number): THREE.Mesh {
    let tex = this.shadowTexture;
    if (!tex) {
      tex = canvasTex(128, 128, (c) => {
        const g = c.createRadialGradient(64, 64, 4, 64, 64, 64);
        g.addColorStop(0, "rgba(16,38,30,.76)");
        g.addColorStop(.55, "rgba(16,38,30,.52)");
        g.addColorStop(1, "rgba(25,65,35,0)");
        c.fillStyle = g; c.fillRect(0, 0, 128, 128);
      });
      this.shadowTexture = tex;
      this.shadowMat = new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false, toneMapped: false, fog: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
    }
    if (!this.geos.has("shadow")) this.geos.set("shadow", new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2));
    const m = new THREE.Mesh(this.geos.get("shadow")!, this.shadowMat!);
    m.position.set(x + rx * .22, .025, z + rz * .08);
    m.scale.set(rx * 1.25, 1, rz * 1.25);
    m.renderOrder = 2;
    p.add(m);
    return m;
  }
  private shadowTexture: THREE.CanvasTexture | null = null;
  private shadowMat: THREE.MeshBasicMaterial | null = null;

  private tube(p: THREE.Object3D, pts: THREE.Vector3[], r: number, color: number): THREE.Mesh {
    const m = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 20, r, 10, false), this.mat(color));
    m.userData.ownGeometry = true;
    p.add(m);
    return m;
  }

  private robot(parent: THREE.Object3D, body: number, accent: number, cheer = false, target = false): THREE.Group {
    const g = this.group(parent);
    const cream = 0xece6d3, ink = 0x243454;
    for (const s of [-1, 1]) {
      this.mesh(g, "cyl", accent, s * .32, .40, 0, .17, .48, .17, "tin");
      this.mesh(g, "box", body, s * .36, .16, .12, .52, .32, .72, "tin");
      this.mesh(g, "box", cream, s * .36, .07, .13, .54, .12, .74);
    }
    this.mesh(g, "box", body, 0, 1.12, 0, 1.28, 1.05, .78, "tin");
    this.mesh(g, "box", accent, 0, 1.12, .02, 1.32, .13, .81);
    this.mesh(g, "cyl", accent, 0, 1.70, 0, .22, .20, .22, "tin");
    // rounded tin head
    this.mesh(g, "box", body, 0, 2.25, 0, 1.48, 1.03, .88, "tin");
    this.mesh(g, "box", cream, 0, 2.24, .43, 1.16, .72, .16, "flat");
    for (const s of [-1, 1]) {
      const ear = this.mesh(g, "cyl", accent, s * .82, 2.25, 0, .27, .22, .27, "tin");
      ear.rotation.z = Math.PI / 2;
      const bolt = this.mesh(g, "cyl", 0xffd447, s * .95, 2.25, 0, .12, .08, .12, "tin");
      bolt.rotation.z = Math.PI / 2;
      this.mesh(g, "sphere", ink, s * .25, 2.34, .525, .115, .155, .035, "flat");
      this.mesh(g, "sphere", 0xeeeeee, s * .25 - .035, 2.40, .558, .042, .052, .018, "flat");
      this.mesh(g, "sphere", 0xff9b91, s * .43, 2.10, .525, .105, .058, .025, "flat");
      this.mesh(g, "sphere", cream, s * .62, 2.62, .45, .045, .045, .025);
      const arm = this.group(g, s * .72, 1.43, 0);
      arm.rotation.z = cheer ? s * 2.45 : s * .72;
      this.mesh(arm, "sphere", accent, 0, 0, 0, .23, .23, .23, "tin");
      this.mesh(arm, "box", body, 0, -.34, 0, .32, .58, .34, "tin");
      this.mesh(arm, "sphere", cream, 0, -.70, .02, .23, .23, .22);
    }
    // The smile vertices already lie on the face, so move the mesh with the raised target-robot head.
    const smile = this.tube(g, [new THREE.Vector3(-.22, 2.12, .54), new THREE.Vector3(0, 2.00, .55), new THREE.Vector3(.22, 2.12, .54)], .035, ink);
    smile.name = "kids-robot-smile";
    this.mesh(g, "cyl", accent, 0, 2.91, 0, .055, .30, .055, "tin");
    this.mesh(g, "sphere", 0xff3f62, 0, 3.10, 0, .15, .15, .15);
    if (target) {
      // broad rounded belly supports a large, clearly readable target
      this.mesh(g, "box", body, 0, 1.29, 0, 1.82, 1.74, .86, "tin");
      for (const c of [...g.children]) {
        if (c === smile) c.position.y += .49;
        else if ((c as THREE.Group).isGroup && Math.abs(c.position.x) > .6) {
          c.position.x = Math.sign(c.position.x) * .98;
          c.position.y = 1.65;
        } else if (c.position.y >= 1.69) c.position.y += .49;
      }
      const b = this.bullseye(g, .81);
      b.position.set(0, 1.25, .64);
      b.name = "kids-toy-bullseye";
      b.userData.radius = .81;
    } else {
      const star = cheer
        ? new THREE.Mesh(new THREE.ExtrudeGeometry(starShape(.32, .15), { depth: .06, bevelEnabled: true, bevelSize: .025, bevelThickness: .025 }), this.mat(0xffd52e))
        : new THREE.Mesh(new THREE.ShapeGeometry(starShape(.23, .11)), this.mat(0xffd52e, "flat"));
      star.userData.ownGeometry = true; star.position.set(0, 1.13, .44); g.add(star);
    }
    for (const s of [-1, 1]) for (const y of [.73, 1.51]) this.mesh(g, "sphere", cream, s * .49, y, .41, .045, .045, .025);
    return g;
  }

  private bullseye(p: THREE.Object3D, r: number): THREE.Group {
    const g = this.group(p);
    const rings: [number, number][] = [
      [1, 0x10213d], [.94, 0xfff4db], [.78, 0xff3048], [.60, 0xfff4db], [.40, 0xff3048], [.16, 0xfff4db],
    ];
    rings.forEach(([k, c], i) => {
      const geo = this.unitDisc();
      const d = new THREE.Mesh(geo, this.mat(c, "flat"));
      d.scale.set(r * k, r * k, 1);
      d.position.z = i * r * .035;
      g.add(d);
    });
    return g;
  }
  private unitDisc(): THREE.BufferGeometry {
    let g = this.geos.get("disc");
    if (!g) { g = new THREE.CircleGeometry(1, 64); this.geos.set("disc", g); }
    return g;
  }

  private block(p: THREE.Object3D, color: number, x: number, y: number, z: number, size: number, symbol: number, rot = 0): THREE.Group {
    const g = this.group(p, x, y + size / 2, z);
    g.rotation.y = rot;
    this.mesh(g, "box", color, 0, 0, 0, size, size, size);
    const cream = 0xece6d3;
    if (symbol === 0) {
      const s = new THREE.Mesh(new THREE.ShapeGeometry(starShape(size * .29, size * .14)), this.mat(cream, "flat"));
      s.userData.ownGeometry = true; s.position.z = size * .506; g.add(s);
    } else if (symbol === 1) {
      this.mesh(g, "sphere", cream, 0, 0, size * .505, size * .25, size * .25, size * .025, "flat");
      this.mesh(g, "sphere", color, 0, 0, size * .535, size * .11, size * .11, size * .012, "flat");
    } else if (symbol === 2) {
      const sh = new THREE.Shape();
      sh.moveTo(-size * .27, -size * .20); sh.lineTo(size * .27, -size * .20); sh.lineTo(0, size * .28); sh.closePath();
      const s = new THREE.Mesh(new THREE.ShapeGeometry(sh), this.mat(cream, "flat"));
      s.userData.ownGeometry = true; s.position.z = size * .506; g.add(s);
    } else {
      for (const dx of [-1, 1]) for (const dy of [-1, 1]) this.mesh(g, "sphere", cream, dx * size * .18, dy * size * .18, size * .508, size * .075, size * .075, size * .02, "flat");
    }
    // wooden inset on the visible side
    this.mesh(g, "box", color, 0, size * .49, 0, size * .70, size * .08, size * .70);
    return g;
  }

  private gear(p: THREE.Object3D, color: number, radius: number, teeth: number): THREE.Group {
    const g = this.group(p);
    const s = new THREE.Shape();
    const steps = teeth * 4;
    for (let i = 0; i < steps; i++) {
      const a = i / steps * Math.PI * 2;
      const r = radius * (i % 4 === 0 || i % 4 === 1 ? 1 : .82);
      const x = Math.cos(a) * r, y = Math.sin(a) * r;
      if (i === 0) s.moveTo(x, y); else s.lineTo(x, y);
    }
    s.closePath();
    for (let k = 0; k < 5; k++) {
      const a = k / 5 * Math.PI * 2;
      const h = new THREE.Path();
      h.absarc(Math.cos(a) * radius * .48, Math.sin(a) * radius * .48, radius * .17, 0, Math.PI * 2, true);
      s.holes.push(h);
    }
    const center = new THREE.Path();
    center.absarc(0, 0, radius * .16, 0, Math.PI * 2, true);
    s.holes.push(center);
    const geo = new THREE.ExtrudeGeometry(s, { depth: radius * .22, bevelEnabled: true, bevelThickness: radius * .045, bevelSize: radius * .045, bevelSegments: 2, curveSegments: 12 });
    geo.translate(0, 0, -radius * .11);
    const m = new THREE.Mesh(geo, this.mat(color, "tin"));
    m.userData.ownGeometry = true; g.add(m);
    const hub = this.mesh(g, "cyl", 0xfff5da, 0, 0, 0, radius * .24, radius * .36, radius * .24);
    hub.rotation.x = Math.PI / 2;
    const bolt = this.mesh(g, "cyl", 0x3b5d91, 0, 0, radius * .20, radius * .11, radius * .08, radius * .11);
    bolt.rotation.x = Math.PI / 2;
    return g;
  }

  private tree(p: THREE.Object3D, x: number, y: number, h: number, color: number): void {
    const g = this.stand(p, x, y, 3, h);
    g.name = "kids-tree";
    this.shadow(g, 0, 0, 1.0, .7);
    this.mesh(g, "cyl", 0xb8773d, 0, .8, 0, .20, 1.6, .20);
    this.mesh(g, "sphere", color, 0, 2.0, 0, 1.0, 1.05, .85);
    this.mesh(g, "sphere", color, -.62, 1.65, .12, .62, .62, .60);
    this.mesh(g, "sphere", color, .62, 1.70, .08, .65, .65, .60);
    if (Math.round(x * 100) % 2 === 0) {
      for (const [fx, fy] of [[-.4, 2.1], [.35, 2.45], [.5, 1.65], [-.1, 1.65]]) this.mesh(g, "sphere", 0xffe15b, fx, fy, .88, .10);
    }
  }

  private flower(p: THREE.Object3D, x: number, y: number, h: number, color: number): void {
    const g = this.stand(p, x, y, 2, h);
    g.name = "kids-flower";
    this.shadow(g, 0, 0, .65, .4);
    this.tube(g, [new THREE.Vector3(0, 0, 0), new THREE.Vector3(-.08, .7, 0), new THREE.Vector3(0, 1.35, 0)], .07, 0x219b38);
    const l = this.mesh(g, "sphere", 0x28a83e, -.28, .52, 0, .40, .15, .12); l.rotation.z = -.5;
    const r = this.mesh(g, "sphere", 0x35bc42, .28, .72, 0, .40, .15, .12); r.rotation.z = .5;
    for (let k = 0; k < 6; k++) {
      const a = k / 6 * Math.PI * 2;
      this.mesh(g, "sphere", color, Math.cos(a) * .36, 1.38 + Math.sin(a) * .36, .02, .29, .29, .13);
    }
    this.mesh(g, "sphere", 0xffd936, 0, 1.38, .14, .22, .22, .14);
  }

  private makeBackdrop(): void {
    const crystal = this.theme === "crystal";
    const tex = canvasTex(1920, 1080, (c) => {
      const sky = c.createLinearGradient(0, 0, 0, 650);
      sky.addColorStop(0, crystal ? "#087dbd" : "#0878d5");
      sky.addColorStop(.55, crystal ? "#39b6df" : "#159fe5");
      sky.addColorStop(1, "#8ed8ed");
      c.fillStyle = sky; c.fillRect(0, 0, 1920, 1080);
      c.fillStyle = "#efd878";
      c.beginPath(); c.arc(760, 225, 58, 0, Math.PI * 2); c.fill();
      c.fillStyle = "#f0e4a4";
      c.beginPath(); c.arc(756, 220, 44, 0, Math.PI * 2); c.fill();
      c.save();
      c.globalAlpha = .025; c.fillStyle = "#f0e8b5";
      for (const [a, b] of [[500, 760], [1000, 1230], [1510, 1770]]) {
        c.beginPath(); c.moveTo(1510, 140); c.lineTo(1550, 140); c.lineTo(b, 760); c.lineTo(a, 760); c.closePath(); c.fill();
      }
      c.restore();
      const cloud = (x: number, y: number, s: number): void => {
        c.beginPath();
        for (const [dx, dy, r] of [[-90, 12, 42], [-40, -16, 62], [25, -30, 74], [90, 2, 50], [0, 20, 55]]) {
          c.moveTo(x + (dx + r) * s, y + dy * s);
          c.arc(x + dx * s, y + dy * s, r * s, 0, Math.PI * 2);
        }
        const cg = c.createLinearGradient(0, y - 95 * s, 0, y + 65 * s);
        cg.addColorStop(0, "#e9eef0"); cg.addColorStop(.48, "#e0e9ef"); cg.addColorStop(1, "#a9cfe5");
        c.fillStyle = cg;
        c.fill();
      };
      cloud(250, 175, .9); cloud(650, 125, .65); cloud(1080, 215, .75); cloud(1830, 300, .7);

      const hill = (base: number, amp: number, phase: number, color: string): void => {
        c.save(); c.filter = "blur(3px)";
        c.fillStyle = color; c.beginPath(); c.moveTo(0, 1080);
        for (let x = 0; x <= 1920; x += 16) {
          const y = base - amp * (.55 + .28 * Math.sin(x / 1920 * Math.PI * 2.2 + phase) + .17 * Math.sin(x / 1920 * Math.PI * 4.1 + phase * 1.7));
          c.lineTo(x, y);
        }
        c.lineTo(1920, 1080); c.closePath(); c.fill(); c.restore();
      };
      hill(440, 170, .4, crystal ? "#c9a6c5" : "#3da86c");
      hill(455, 135, 2.6, crystal ? "#e5b98c" : "#239c53");
      hill(475, 95, 4.4, crystal ? "#65b77b" : "#198e40");
      c.fillStyle = crystal ? "#65b77b" : "#198e40"; c.fillRect(0, 480, 1920, 600);

      if (!crystal) {
        // distant toy windmill and bunting add a playroom-like layer without filling the centre
        c.save(); c.translate(430, 350);
        c.fillStyle = "#e9dfbd"; c.beginPath(); c.moveTo(-32, 100); c.lineTo(-20, -25); c.lineTo(20, -25); c.lineTo(34, 100); c.closePath(); c.fill();
        c.fillStyle = "#f05d65"; c.beginPath(); c.moveTo(-32, -22); c.lineTo(0, -65); c.lineTo(32, -22); c.closePath(); c.fill();
        c.translate(0, -20); c.rotate(.35);
        for (let k = 0; k < 4; k++) {
          c.rotate(Math.PI / 2); c.fillStyle = k % 2 ? "#ece7d5" : "#ffca38";
          c.fillRect(-8, -88, 18, 88);
        }
        c.restore();
        const cols = ["#ff4f79", "#ffd43b", "#e8e8e0", "#8b5cf6", "#ff8b32", "#17c4c0"];
        for (const side of [-1, 1]) {
          const x0 = side < 0 ? 0 : 1450, x1 = side < 0 ? 470 : 1920;
          c.strokeStyle = "#e6dfcb"; c.lineWidth = 5;
          c.beginPath(); c.moveTo(x0, side < 0 ? 0 : 300);
          const y0 = side < 0 ? 105 : 315;
          c.moveTo(x0, y0);
          c.quadraticCurveTo((x0 + x1) / 2, y0 + 150, x1, side < 0 ? 300 : 90);
          c.stroke();
          for (let k = 0; k < 9; k++) {
            const t = (k + .5) / 9;
            const ya = y0, yb = y0 + 150, yc = side < 0 ? 300 : 90;
            const x = x0 + (x1 - x0) * t;
            const y = (1 - t) * (1 - t) * ya + 2 * (1 - t) * t * yb + t * t * yc;
            c.fillStyle = cols[k % cols.length];
            c.beginPath(); c.moveTo(x - 20, y - 2); c.lineTo(x + 20, y + 2); c.lineTo(x + 2, y + 43); c.closePath(); c.fill();
          }
        }
      }
    });
    this.backdrop = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: tex, toneMapped: false, fog: false, depthTest: false, depthWrite: false }));
    this.backdrop.renderOrder = -1000;
    this.backdrop.frustumCulled = false;
    this.backdrop.userData.ownGeometry = true;
    this.world.add(this.backdrop);
  }

  private laneHalfWidth(y: number): number {
    const t = THREE.MathUtils.clamp((y - .43) / .57, 0, 1.2);
    return .065 + .205 * t;
  }

  private makeGround(): void {
    const crystal = this.theme === "crystal";
    const mat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, toneMapped: false, fog: false, depthWrite: true });
    const a = new THREE.Color(crystal ? 0x218847 : 0x16793a);
    const b = new THREE.Color(crystal ? 0x56c755 : 0x49be50);
    const laneA = new THREE.Color(crystal ? 0xd9b27d : 0x45ba3b);
    const laneB = new THREE.Color(crystal ? 0xe8c694 : 0x2da334);
    mat.onBeforeCompile = (s) => {
      s.uniforms = { ...s.uniforms, uA: { value: a }, uB: { value: b }, uL: { value: laneA }, uM: { value: laneB } };
      s.vertexShader = "varying vec3 vGround; varying vec4 vGroundClip;\n" + s.vertexShader
        .replace("#include <begin_vertex>", "#include <begin_vertex>\nvGround=position;")
        .replace("#include <project_vertex>", "#include <project_vertex>\nvGroundClip=gl_Position;");
      s.fragmentShader = "varying vec3 vGround; varying vec4 vGroundClip; uniform vec3 uA; uniform vec3 uB; uniform vec3 uL; uniform vec3 uM;\n" +
        s.fragmentShader.replace("#include <color_fragment>", [
          "#include <color_fragment>",
          "vec2 p=vec2(vGroundClip.x,-vGroundClip.y)/vGroundClip.w*.5+.5;",
          "float t=clamp((p.y-.43)/.57,0.0,1.2);",
          "float width=.065+.205*t;",
          "float dx=abs(p.x-.5);",
          "float z=-vGround.z+100.0;",
          "float band=fract(sqrt(max(z,0.0))*1.12 + .14*sin(16.0*p.x+3.0*p.y));",
          "float stripe=smoothstep(.47,.53,band)*(1.0-smoothstep(.94,1.0,band));",
          "vec3 outer=mix(uA,uB,.5+.5*sin(vGround.x*.18+vGround.z*.12));",
          "vec3 inner=mix(uL,uM,.15+.7*stripe);",
          // Fine blades fade out before they become subpixel at the horizon.
          "vec2 blade=vec2(vGround.x*31.0+vGround.z*4.0,vGround.z*7.0);",
          "float detail=1.0-smoothstep(.3,1.5,length(fwidth(blade)));",
          "float grain=fract(sin(dot(floor(blade),vec2(12.9898,78.233)))*43758.5453)-.5;",
          "float cloud=sin(21.0*p.x+4.0*sin(9.0*p.y))*sin(13.0*p.y+5.0*p.x);",
          "outer*=.94+.14*cloud;",
          "inner*=1.0+.055*grain*detail;",
          "outer*=1.0+.13*grain*detail;",
          "outer=mix(vec3(dot(outer,vec3(.2126,.7152,.0722))),outer,.88);\n          outer=mix(outer,vec3(.40,.65,.62),.10*(1.0-smoothstep(.43,.57,p.y)));\n          diffuseColor.rgb=mix(inner,outer,smoothstep(width,width+.004,dx));",
          "diffuseColor.rgb*=1.0-.13*(1.0-smoothstep(.002,.014,abs(dx-width)));",
          "diffuseColor.a=smoothstep(.415,.455,p.y);",
        ].join("\n"));
    };
    mat.customProgramCacheKey = () => "kids-toy-ground-v2-" + this.theme;
    mat.userData.own = true;
    const geo = new THREE.PlaneGeometry(500, 500).rotateX(-Math.PI / 2);
    const g = new THREE.Mesh(geo, mat);
    g.position.z = -100;
    g.userData.ownGeometry = true;
    g.renderOrder = -10;
    g.name = "kids-toy-ground-and-lane";
    this.world.add(g);

    // low, separate toy bricks follow both edges and lead the eye to the target
    const colors = crystal ? [0x0cb5ca, 0xe94bc4, 0xefb94e] : [0xe83e45, 0x2174dc, 0xf0bd20];
    const far = this.ground(.5, .46).z, near = this.ground(.5, 1.02).z;
    const count = 18;
    const border = this.group(this.world);
    border.name = "kids-toy-lane-border";
    // distribute by square root of depth so nearby bricks are not enormous
    const distances: THREE.Vector3[][] = [[], []];
    for (let i = 0; i <= count; i++) {
      const k = i / count;
      const z = far + (near - far) * (k * k * .65 + k * .35);
      const v = new THREE.Vector3(0, 0, z).project(this.camera);
      const y = (1 - v.y) / 2;
      for (let side = 0; side < 2; side++) {
        distances[side].push(this.ground(.5 + (side ? 1 : -1) * this.laneHalfWidth(y), y));
      }
    }
    for (let side = 0; side < 2; side++) {
      for (let i = 0; i < count; i++) {
        const p0 = distances[side][i], p1 = distances[side][i + 1];
        const mid = p0.clone().add(p1).multiplyScalar(.5);
        const len = p0.distanceTo(p1);
        const scale = this.unit(this.depth(mid));
        const width = Math.min(len * .65, scale * .035);
        const height = scale * .018;
        const color = colors[(count - i) % colors.length];
        const brick = this.mesh(border, "box", color, mid.x, height / 2, mid.z, width, height, len * .92);
        brick.rotation.y = Math.atan2(p1.x - p0.x, p1.z - p0.z);
        this.shadow(border, mid.x, mid.z, width * .8, len * .53);
      }
    }
  }

  private buildRobotWorld(): void {
    const w = this.world;
    // layered soft hills along the horizon
    for (const [x, y, sx, sy, c] of [
      [-65, 0, 48, 10, 0x1d9d49], [62, 0, 50, 12, 0x20a34c],
      [-32, -5, 28, 7, 0x35af35], [35, -5, 30, 8, 0x30aa35],
    ]) {
      const depth = 75;
      const pos = this.at(.5 + x / (2 * 65 * Math.tan(THREE.MathUtils.degToRad(25)) * this.camera.aspect / 75 * 75), .43, depth);
      this.mesh(w, "sphere", c, pos.x, y - 3, pos.z, sx, sy, 12).name = "kids-hill";
    }
    this.tree(w, .075, .49, .25, 0x19a66b);
    this.tree(w, .275, .475, .15, 0x29b85c);
    this.tree(w, .735, .48, .17, 0x23ae62);
    this.tree(w, .94, .50, .27, 0x149f70);
    this.tree(w, .19, .465, .12, 0x65c943);
    this.tree(w, .83, .47, .13, 0x56c746);

    // big clockwork gears on the left
    {
      const g = this.stand(w, .155, .625, 4.5, .36 * 19 / 29);
      g.name = "kids-clockwork-gears";
      this.shadow(g, 0, .1, 2.4, 1.0);
      this.mesh(g, "box", 0x347ee8, 0, .20, -.1, 3.4, .4, 1.25);
      this.mesh(g, "box", 0x347ee8, 0, 1.25, -.38, .55, 2.1, .45);
      const a = this.gear(g, 0xffbd22, 1.65, 12); a.position.set(-.25, 2.35, 0);
      const b = this.gear(g, 0xf04e78, 1.02, 10); b.position.set(1.95, 1.25, .12);
      this.animations.push((t) => { a.rotation.z = t * .18; b.rotation.z = -t * .29; });
    }
    // tower of toy blocks and a rainbow arch on the right
    {
      const g = this.stand(w, .855, .61, 4.6, .35 * 22 / 32);
      g.name = "kids-block-tower-rainbow";
      this.shadow(g, 0, 0, 2.3, 1.0);
      const rainbow = [0xf34f5b, 0xffa52d, 0xffdc42, 0x27bdb3, 0x427fe5];
      rainbow.forEach((c, i) => {
        const geo = new THREE.TorusGeometry(1.85 - i * .23, .125, 10, 48, Math.PI);
        const m = new THREE.Mesh(geo, this.mat(c));
        m.userData.ownGeometry = true; m.position.set(.3, .15, -.8); g.add(m);
      });
      this.block(g, 0xef4e5d, -1.05, 0, .45, 1.45, 0, .12);
      this.block(g, 0x347fe5, .45, 0, .55, 1.45, 2, -.10);
      this.block(g, 0x9a5ce5, -.35, 1.45, .40, 1.30, 2, .16);
      this.block(g, 0xffc928, -.30, 2.75, .30, 1.00, 3, -.12);
    }
    // friendly background tin robots
    for (const [x, y, h, body, accent] of [
      [.315, .535, .15, 0x20b8c8, 0x2674c9],
      [.685, .535, .15, 0xa66be8, 0x6846bd],
      [.265, .49, .085, 0xf45e83, 0xb83d70],
    ]) {
      const g = this.stand(w, x, y, 3.25, h);
      g.name = "kids-background-robot";
      this.shadow(g, 0, 0, 1, .65);
      const r = this.robot(g, body, accent);
      const phase = x * 10;
      this.animations.push((t) => { r.rotation.z = Math.sin(t * 1.6 + phase) * .035; });
    }
    // foreground play groups
    {
      const g = this.stand(w, .112, .895, 2.5, .185);
      g.name = "kids-foreground-blocks-left";
      this.shadow(g, 0, 0, 2.1, 1.1);
      this.block(g, 0x347fe5, -.55, 0, 0, 1.65, 3, .22);
      this.block(g, 0xffc928, 1.15, 0, .30, 1.25, 0, -.15);
      this.block(g, 0xf34f69, -.45, 1.65, -.05, 1.15, 2, -.12);
    }
    {
      const g = this.stand(w, .845, .855, 2.5, .21);
      g.name = "kids-foreground-robot";
      this.shadow(g, 0, 0, 1.8, 1);
      const r = this.robot(g, 0x20b9c7, 0x276fd0, true);
      r.scale.setScalar(.77);
      r.name = "kids-toy-side-robot";
      this.animations.push((t) => { r.position.y = Math.max(0, Math.sin(t * 2.1)) * .08; });
    }
    {
      const g = this.stand(w, .735, .66, 1.8, .12);
      g.name = "kids-blocks-right";
      this.shadow(g, 0, 0, 1.1, .7);
      this.block(g, 0xff8a32, -.35, 0, 0, 1.0, 0, .2);
      this.block(g, 0x26b8b0, .70, 0, .15, .78, 2, -.2);
    }
    {
      const g = this.stand(w, .275, .68, 1.6, .105);
      g.name = "kids-block-left";
      this.shadow(g, 0, 0, 1, .6);
      this.block(g, 0x9a5ce5, 0, 0, 0, 1.1, 0, .18);
    }
    this.flower(w, .235, .895, .10, 0xff5d9c);
    this.flower(w, .755, .76, .09, 0xff5d9c);
    // small blocks in the near right foreground
    {
      const g = this.stand(w, .935, .925, 2, .13);
      g.name = "kids-foreground-block-right";
      this.shadow(g, 0, 0, .9, .6);
      this.block(g, 0xf34f69, 0, 0, 0, 1.45, 2, -.18);
    }

    // keep the hero's feet on its own soft contact shadow
    this.hero = this.group(w);
    this.robot(this.hero, 0xff941c, 0x2458cb, false, true);
    this.hero.name = "kids-toy-hero";
    this.cheer = this.group(w);
    this.robot(this.cheer, 0xff941c, 0x2458cb, true, false);
    this.cheer.name = "kids-toy-cheer";
  }

  private overlay(g: THREE.Object3D, order: number): void {
    g.traverse((o) => {
      const m = o as THREE.Mesh;
      if (!m.isMesh) return;
      const src = m.material as THREE.MeshBasicMaterial;
      const key = src.uuid + ":overlay";
      let mat = this.overlayMats.get(key);
      if (!mat) {
        mat = src.clone();
        mat.onBeforeCompile = src.onBeforeCompile;
        mat.customProgramCacheKey = () => src.customProgramCacheKey() + "-overlay";
        mat.transparent = true;
        this.overlayMats.set(key, mat);
      }
      m.material = mat;
      m.renderOrder = order;
    });
  }
  private readonly overlayMats = new Map<string, THREE.MeshBasicMaterial>();

  private makeCommon(): void {
    const w = this.world;
    this.heroShadow = this.shadow(w, 0, 0, 1, 1);
    this.ballShadow = this.shadow(w, 0, 0, 1, 1);

    this.guides = this.group(w);
    const make = (pts: number[][]): THREE.ShapeGeometry => {
      const shape = new THREE.Shape();
      pts.forEach(([x, y], i) => { if (i === 0) shape.moveTo(x, y); else shape.lineTo(x, y); });
      shape.closePath();
      return new THREE.ShapeGeometry(shape);
    };
    const innerGeo = make([[-1.02, -0.16], [0, 0.40], [1.02, -0.16], [1.02, -0.64], [0, -0.08], [-1.02, -0.64]]);
    const outerGeo = make([[-1.22, -0.06], [0, 0.62], [1.22, -0.06], [1.22, -0.86], [0, -0.30], [-1.22, -0.86]]);
    for (let i = 0; i < 3; i++) {
      const g = this.group(this.guides);
      const edge = new THREE.MeshBasicMaterial({ color: 0x10213d, transparent: true, depthTest: false, depthWrite: false, toneMapped: false, fog: false, side: THREE.DoubleSide });
      const fill = new THREE.MeshBasicMaterial({ color: 0xfffce0, transparent: true, depthTest: false, depthWrite: false, toneMapped: false, fog: false, side: THREE.DoubleSide });
      edge.userData.own = true; fill.userData.own = true;
      const outer = new THREE.Mesh(i === 0 ? outerGeo : outerGeo.clone(), edge);
      const inner = new THREE.Mesh(i === 0 ? innerGeo : innerGeo.clone(), fill);
      outer.userData.ownGeometry = true; inner.userData.ownGeometry = true;
      outer.renderOrder = 5; inner.renderOrder = 6;
      inner.position.z = .01;
      g.add(outer, inner);
      this.facing(g, .5, [.802, .752, .702][i], 8 + i * .7, .050, 1.48);
      this.chevrons.push(g);
    }

    this.aimMark = this.group(w);
    const aim = new THREE.Mesh(new THREE.RingGeometry(.85, 1, 48), new THREE.MeshBasicMaterial({ color: 0xefbd45, transparent: true, opacity: .95, depthTest: false, depthWrite: false, toneMapped: false, side: THREE.DoubleSide }));
    aim.userData.ownGeometry = true; aim.material.userData.own = true; aim.renderOrder = 8;
    this.aimMark.add(aim);
    this.aimMark.visible = false;

    const ballTex = canvasTex(256, 256, (c) => {
      const g = c.createRadialGradient(94, 78, 8, 128, 128, 124);
      g.addColorStop(0, "#ffffff"); g.addColorStop(.56, "#fff9e8"); g.addColorStop(1, "#91abc3");
      c.fillStyle = g; c.beginPath(); c.arc(128, 128, 119, 0, Math.PI * 2); c.fill();
      c.strokeStyle = "#10213d"; c.lineWidth = 7; c.stroke();
      c.fillStyle = "rgba(120,151,174,.25)";
      for (let row = 0; row < 7; row++) for (let col = 0; col < 7; col++) {
        const x = 35 + col * 31 + (row % 2) * 12, y = 35 + row * 31;
        if (Math.hypot(x - 128, y - 128) < 103) { c.beginPath(); c.arc(x, y, 6, 0, Math.PI * 2); c.fill(); }
      }
    });
    this.ball = this.group(w);
    const ballMesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: ballTex, transparent: true, depthTest: false, depthWrite: false, toneMapped: false }));
    ballMesh.userData.ownGeometry = true; ballMesh.material.userData.own = true;
    ballMesh.renderOrder = 12;
    this.ball.add(ballMesh);
    this.ball.name = "kids-toy-ball";

    this.reward = this.group(w);
    const dim = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: .32, depthTest: false, depthWrite: false, toneMapped: false }));
    dim.userData.ownGeometry = true; dim.material.userData.own = true;
    this.facing(dim, .5, .5, 15, 1.02, 1);
    dim.scale.x *= this.camera.aspect * 1.02;
    dim.renderOrder = 20;
    this.reward.add(dim);
    const burstTex = canvasTex(512, 512, (c) => {
      c.translate(256, 256);
      const g = c.createRadialGradient(0, 0, 0, 0, 0, 256);
      g.addColorStop(0, "rgba(255,244,170,.85)");
      g.addColorStop(.4, "rgba(255,235,140,.55)");
      g.addColorStop(1, "rgba(255,235,140,0)");
      c.fillStyle = g;
      for (let i = 0; i < 16; i++) {
        const a = i / 16 * Math.PI * 2;
        c.beginPath(); c.moveTo(0, 0); c.arc(0, 0, 256, a, a + Math.PI / 16); c.closePath(); c.fill();
      }
    });
    const burst = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: burstTex, transparent: true, depthTest: false, depthWrite: false, toneMapped: false }));
    burst.userData.ownGeometry = true; burst.material.userData.own = true;
    this.facing(burst, .50, .33, 14, .95, 1);
    burst.renderOrder = 21;
    this.reward.add(burst);
    this.reward.visible = false;

    // position hero with its feet on the ground
    this.frameHero();
    this.hero.updateMatrixWorld(true);
    const feet = this.hero.position;
    const hu = this.unit(this.depth(feet));
    this.heroShadow.position.set(feet.x + hu * .024, .035, feet.z);
    this.heroShadow.scale.set(hu * .35, 1, hu * .22);
    const bp = this.ground(.5, .878 + .106 * .43);
    const bu = this.unit(this.depth(bp));
    this.ballShadow.position.set(bp.x - bu * .008, .035, bp.z);
    this.ballShadow.scale.set(bu * .058, 1, bu * .032);
  }


  private buildBullseyeHero(): void {
    // Replace the robot with one big upright target facing the camera.
    this.world.remove(this.hero);
    this.hero = this.group(this.world);
    this.hero.name = "kids-toy-hero";
    const g = this.hero;
    const wood = 0xc9843a, woodDark = 0x8a5424;
    for (const s of [-1, 1]) {
      const leg = this.mesh(g, "box", wood, s * .72, 1.15, -.18, .22, 2.3, .22);
      leg.rotation.z = s * .18;
      this.mesh(g, "box", woodDark, s * .95, .12, .05, .7, .22, .55);
    }
    this.mesh(g, "box", wood, 0, 1.55, -.22, 2.15, .22, .28);
    const b = this.bullseye(g, 1.55);
    b.position.set(0, 2.35, .12);
    b.name = "kids-toy-bullseye";
    b.userData.radius = 1.55;
    // friendly face above the rings, clear of the target
    this.mesh(g, "sphere", 0xffe7a3, 0, 4.15, .05, .42, .38, .28);
    for (const s of [-1, 1]) {
      this.mesh(g, "sphere", 0x243454, s * .14, 4.22, .30, .055, .07, .03, "flat");
      this.mesh(g, "sphere", 0xff9b91, s * .24, 4.08, .28, .07, .04, .02, "flat");
    }
    this.tube(g, [new THREE.Vector3(-.12, 4.04, .31), new THREE.Vector3(0, 3.96, .32), new THREE.Vector3(.12, 4.04, .31)], .025, 0x243454);
  }

  private thinSideProps(): void {
    const scenery = this.world.children.filter((o) =>
      o !== this.hero && o !== this.cheer && o.name !== "kids-toy-ground-and-lane" && o.name !== "kids-toy-lane-border" && o !== this.backdrop);
    // Keep the landscape continuous. Thin only freestanding toys, so a
    // change in prop count cannot remove a cliff, waterfall or tree.
    const landscape = new Set(["kids-hill", "kids-tree", "kids-crater-wall", "kids-waterfall", "kids-flower"]);
    const side = scenery.filter((o) => {
      if (landscape.has(o.name)) return false;
      const p = o.getWorldPosition(new THREE.Vector3()).project(this.camera);
      const x = (p.x + 1) / 2;
      return x < .26 || x > .74;
    });
    const drop = Math.round(side.length * .4);
    side.sort((a, b) => a.position.x - b.position.x);
    for (let i = 0; i < drop; i++) side[i * 2 % side.length].visible = false;
    // keep the central 48 % clear of side props that lean inward
    for (const o of scenery) {
      if (!o.visible) continue;
      const p = o.getWorldPosition(new THREE.Vector3()).project(this.camera);
      const x = (p.x + 1) / 2;
      if (x > .30 && x < .70 && !landscape.has(o.name)) o.visible = false;
    }
  }

  private frameHero(): void {
    // Keep the feet on the ground while placing a 19 % H bullseye at the requested centre.
    const b = this.hero.getObjectByName("kids-toy-bullseye")!;
    const radius = b.userData.radius as number;
    let feetY = .68;
    let scale = this.unit(this.depth(this.ground(.5, feetY))) * .10;
    this.hero.rotation.set(0, 0, 0);
    const projected = (v: THREE.Vector3): number => (1 - v.project(this.camera).y) / 2;
    for (let i = 0; i < 12; i++) {
      this.hero.position.copy(this.ground(.5, feetY));
      this.hero.scale.setScalar(scale);
      this.hero.updateMatrixWorld(true);
      const centre = projected(b.localToWorld(new THREE.Vector3()));
      const top = projected(b.localToWorld(new THREE.Vector3(0, radius, 0)));
      const bottom = projected(b.localToWorld(new THREE.Vector3(0, -radius, 0)));
      scale *= (this.theme === "bullseye" ? .32 : .23) / (bottom - top);
      feetY += (this.theme === "bullseye" ? .55 : .50) - centre;
    }
    this.hero.position.copy(this.ground(.5, feetY));
    this.hero.scale.setScalar(scale);
    this.hero.updateMatrixWorld(true);
    if (!b.getObjectByName("kids-toy-gold-rim")) {
      const gold = new THREE.Mesh(new THREE.RingGeometry(radius * 1.04, radius * 1.15, 64), new THREE.MeshBasicMaterial({ color: 0xffd21a, transparent: true, opacity: 1, depthTest: false, depthWrite: false, toneMapped: false, side: THREE.DoubleSide }));
      gold.userData.ownGeometry = true; gold.material.userData.own = true;
      gold.name = "kids-toy-gold-rim";
      gold.position.z = -.025;
      gold.renderOrder = 4;
      gold.visible = false;
      b.add(gold);
      const pulse = new THREE.Mesh(new THREE.RingGeometry(radius * .96, radius * 1.075, 64), new THREE.MeshBasicMaterial({ color: 0xefd27a, transparent: true, opacity: .9, depthWrite: false, toneMapped: false, side: THREE.DoubleSide }));
      pulse.userData.ownGeometry = true; pulse.material.userData.own = true;
      pulse.name = "kids-toy-outer-pulse";
      const haloCanvas = document.createElement("canvas");
      haloCanvas.width = haloCanvas.height = 128;
      const hx = haloCanvas.getContext("2d")!;
      const hg = hx.createRadialGradient(64, 64, 28, 64, 64, 64);
      hg.addColorStop(0, "rgba(255,214,90,.55)");
      hg.addColorStop(.55, "rgba(255,206,70,.22)");
      hg.addColorStop(1, "rgba(255,206,70,0)");
      hx.fillStyle = hg; hx.fillRect(0, 0, 128, 128);
      const haloTex = new THREE.CanvasTexture(haloCanvas);
      haloTex.colorSpace = THREE.SRGBColorSpace;
      const halo = new THREE.Mesh(new THREE.PlaneGeometry(radius * 3.1, radius * 3.1), new THREE.MeshBasicMaterial({ map: haloTex, transparent: true, depthWrite: false, toneMapped: false }));
      halo.userData.ownGeometry = true; halo.material.userData.own = true;
      halo.name = "kids-toy-golden-halo";
      halo.position.z = -.04;
      halo.renderOrder = 2;
      b.add(halo);
      pulse.position.z = .005;
      pulse.renderOrder = 3;
      b.add(pulse);
    }
  }

  private facetedColumn(
    parent: THREE.Object3D,
    rings: readonly (readonly [number, number, number])[],
    palette: readonly number[],
    sides = 6,
    seed = 0,
    irregular = 0,
  ): THREE.Mesh {
    const positions: number[] = [], colors: number[] = [];
    const loops = rings.map(([y, rx, rz], j) => Array.from({ length: sides }, (_, i) => {
      const a = Math.PI / 2 - Math.PI / sides + i / sides * Math.PI * 2;
      const k = 1 + irregular * Math.sin(i * 2.7 + seed * 3.1 + j * .65);
      return new THREE.Vector3(Math.cos(a) * rx * k, y, Math.sin(a) * rz * k);
    }));
    const tri = (a: THREE.Vector3, b: THREE.Vector3, c: THREE.Vector3, color: number): void => {
      const col = new THREE.Color(color);
      for (const v of [a, b, c]) { positions.push(v.x, v.y, v.z); colors.push(col.r, col.g, col.b); }
    };
    for (let j = 0; j < loops.length - 1; j++) {
      for (let i = 0; i < sides; i++) {
        const n = (i + 1) % sides;
        const mid = Math.PI / 2 + i / sides * Math.PI * 2;
        const light = -Math.cos(mid) * .75 + .55;
        let index = light > .95 ? 3 : light > .45 ? 2 : light > -.05 ? 1 : 0;
        if (j === loops.length - 2 && rings[rings.length - 1][1] === 0) index = Math.min(4, index + 1);
        const color = palette[Math.min(index, palette.length - 1)];
        tri(loops[j][i], loops[j][n], loops[j + 1][n], color);
        tri(loops[j][i], loops[j + 1][n], loops[j + 1][i], color);
      }
    }
    const last = loops[loops.length - 1];
    const top = new THREE.Vector3(0, rings[rings.length - 1][0], 0);
    if (rings[rings.length - 1][1] > 0) {
      for (let i = 0; i < sides; i++) tri(last[i], last[(i + 1) % sides], top, palette[palette.length - 1]);
    }
    let material = this.mats.get("faceted-crystal-world") as THREE.MeshBasicMaterial | undefined;
    if (!material) {
      material = new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide, toneMapped: false, fog: false });
      // The crystal faces catch a narrow diagonal reflection from the sky.
      material.onBeforeCompile = shader => {
        shader.vertexShader = "varying vec3 gemPosition;\n" + shader.vertexShader.replace(
          "#include <begin_vertex>", "#include <begin_vertex>\ngemPosition = position;");
        shader.fragmentShader = "varying vec3 gemPosition;\n" + shader.fragmentShader.replace(
          "#include <opaque_fragment>", `
          float glint = 1.0 - smoothstep(.01, .10, abs(gemPosition.y - .54 * gemPosition.x - 3.18));
          float edge = smoothstep(.65, 1.16, abs(gemPosition.x));
          outgoingLight *= .68 + .40 * smoothstep(.1, 3.5, gemPosition.y);
          outgoingLight += vec3(1., .64, .88) * (glint * .46 + edge * .18);
          #include <opaque_fragment>
        `);
      };
      this.mats.set("faceted-crystal-world", material);
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
    geometry.setAttribute("color", new THREE.Float32BufferAttribute(colors, 3));
    geometry.setAttribute("normal", new THREE.Float32BufferAttribute(new Float32Array(positions.length).fill(0), 3));
    geometry.computeVertexNormals();
    const mesh = new THREE.Mesh(geometry, material);
    mesh.userData.ownGeometry = true;
    parent.add(mesh);
    return mesh;
  }

  private gem(parent: THREE.Object3D, kind: "cyan" | "magenta", x: number, y: number, z: number, r: number, h: number, tilt = 0): THREE.Group {
    const g = this.group(parent, x, y, z);
    g.rotation.z = tilt;
    const palette = kind === "cyan"
      ? [0x008fb8, 0x00b8d4, 0x16d2e5, 0x65e5e8, 0xa5eeee]
      : [0xb923a5, 0xd72cc0, 0xef45cf, 0xfa79df, 0xf0a5e8];
    this.facetedColumn(g, [[0, r * .68, r * .48], [h * .12, r, r * .72], [h * .72, r * .91, r * .66], [h, 0, 0]], palette, 6);
    return g;
  }

  private crystalHero(parent: THREE.Object3D, cheer: boolean): THREE.Group {
    const g = this.group(parent);
    if (!cheer) {
      this.mesh(g, "cyl", 0xc9864e, 0, .08, 0, 1.48, .16, .90);
      this.mesh(g, "cyl", 0xe8b574, 0, .19, 0, 1.35, .10, .82);
    }
    this.gem(g, "cyan", -1.20, .10, -.30, .42, 1.55, .38);
    this.gem(g, "cyan", 1.20, .10, -.30, .42, 1.45, -.38);
    this.facetedColumn(g, [[.12, .90, .50], [.45, 1.25, .70], [3.05, 1.15, .68], [4, 0, 0]],
      [0xb923a5, 0xd72cc0, 0xef45cf, 0xfa79df, 0xf0a5e8], 6);
    const ink = 0x10213d;
    for (const s of [-1, 1]) {
      this.mesh(g, "sphere", ink, s * .32, 2.95, .72, .12, .15, .06, "flat");
      this.mesh(g, "sphere", 0xeeeeee, s * .32 - .035, 3.00, .78, .043, .05, .025, "flat");
      this.mesh(g, "sphere", 0xff9b91, s * .62, 2.75, .68, .13, .065, .04, "flat");
    }
    this.tube(g, [new THREE.Vector3(-.22, 2.73, .74), new THREE.Vector3(0, 2.60, .77), new THREE.Vector3(.22, 2.73, .74)], .043, ink);
    if (cheer) {
      for (const s of [-1, 1]) this.gem(g, s < 0 ? "magenta" : "cyan", s * 1.65, 2.3, 0, .20, .62, -s * .5);
      const star = new THREE.Mesh(new THREE.ExtrudeGeometry(starShape(.55, .25), { depth: .06, bevelEnabled: false }), this.mat(0xffd52e, "flat"));
      star.userData.ownGeometry = true; star.position.set(0, 1.40, .79); g.add(star);
    } else {
      const b = this.bullseye(g, .955);
      b.position.set(0, 1.35, .88);
      b.name = "kids-toy-bullseye";
      b.userData.radius = .955;
    }
    return g;
  }

  private makeCrystalWorld(): void {
    const w = this.world;
    const sand = [0xc47b4e, 0xd99157, 0xe9aa68, 0xf0bd7e, 0xf0cd94];
    const farSand = [0xd49b70, 0xdda978, 0xe7b985, 0xecc594, 0xf0d0a4];
    const deepSand = [0xb96e49, 0xcb7f4d, 0xdf9257, 0xeaaa6a, 0xefbd83];
    const frame = (x: number, y: number, depth: number): THREE.Group => {
      const g = this.group(w);
      this.facing(g, x, y, depth, 1, 1);
      return g;
    };
    const cliff = (x: number, base: number, depth: number, width: number, height: number, seed: number, palette: readonly number[] = sand, tilt = 0): THREE.Group => {
      const g = frame(x, base, depth);
      g.name = "kids-crater-wall";
      g.rotateZ(tilt);
      const dx = width / 2;
      // uneven sandstone terraces with grass growing along the sunny top
      this.facetedColumn(g, [
        [-.08, dx * 1.12, dx * .65],
        [height * .28, dx, dx * .62],
        [height * .31, dx * .91, dx * .56],
        [height * .64, dx * .85, dx * .53],
        [height * .67, dx * .77, dx * .48],
        [height * .91, dx * .72, dx * .43],
        [height, dx * .55, dx * .33],
      ], palette, 8, seed, .10);
      this.mesh(g, "sphere", depth > 35 ? 0x48ac50 : 0x35a644, -.01, height * .965, 0, dx * .70, height * .065, dx * .43);
      return g;
    };

    // distant warm rim closes the crater behind the main crystal
    for (let i = 0; i < 9; i++) {
      const x = .16 + i * .085;
      const edge = Math.abs(x - .5) * 2;
      cliff(x, .49, 65, .22, .055 + edge * .22 + (i % 2) * .015, i + 2, farSand);
    }

    // large sunlit walls framing the left and right; the opening stays behind the target
    for (const s of [-1, 1]) {
      const X = (x: number): number => s < 0 ? x : 1 - x;
      cliff(X(.015), .66, 32, .40, .64, s + 3, deepSand, s * .08);
      cliff(X(.105), .59, 38, .34, .48, s + 5, sand, s * .12);
      cliff(X(.205), .54, 43, .29, .37, s + 7, deepSand, s * .10);
      cliff(X(.285), .515, 48, .22, .24, s + 9, sand, s * .08);

      const clusters: [number, number, number, "cyan" | "magenta"][] = [
        [.090, .65, .19, "cyan"],
        [.235, .56, .15, "magenta"],
        [.335, .515, .09, "cyan"],
        [.115, .91, .12, "magenta"],
      ];
      clusters.forEach(([xx, yy, hh, kind], k) => {
        const x = X(xx);
        const swapped = s > 0 ? (kind === "cyan" ? "magenta" : "cyan") : kind;
        const g = this.stand(w, x, yy, 2, hh);
        g.name = "kids-crystal-cluster";
        this.shadow(g, 0, 0, 1.05, .55);
        this.mesh(g, "sphere", s < 0 ? 0xd99d62 : 0xe1a96d, 0, .05, 0, 1.12, .22, .65);
        this.gem(g, swapped, 0, 0, 0, .43, 2);
        this.gem(g, swapped === "cyan" ? "magenta" : "cyan", -.62, 0, .13, .30, 1.25, .32);
        this.gem(g, swapped, .60, 0, .10, .29, 1.05 - k * .06, -.36);
        this.gem(g, "cyan", .30, 0, .47, .18, .58, -.12);
      });

      this.flower(w, X(.205), .77, .075, s < 0 ? 0xf04dc4 : 0xffb52e);
    }

    // a small waterfall on the distant right-hand rim
    {
      const fall = frame(.675, .475, 55);
      fall.name = "kids-waterfall";
      this.mesh(fall, "box", 0x55cce3, 0, .055, 0, .026, .12, .008, "flat");
      for (const dx of [-.007, .006]) this.mesh(fall, "box", 0xb5e8e8, dx, .055, .006, .004, .115, .004, "flat");
      this.mesh(fall, "sphere", 0x35bfd7, 0, -.008, .02, .045, .012, .015, "flat");
    }

    // a few floating crystal fragments at the sides
    for (const [x, y, size, kind] of [
      [.315, .29, .045, "cyan"], [.685, .25, .038, "magenta"],
      [.29, .36, .025, "magenta"], [.70, .34, .026, "cyan"],
    ] as const) {
      const g = frame(x, y, 22);
      g.name = "kids-floating-crystal";
      this.gem(g, kind, 0, 0, 0, size * .32, size);
      const base = g.position.clone();
      this.animations.push((t) => {
        g.position.copy(base); g.position.y += Math.sin(t * 1.4 + x * 20) * this.unit(22) * .006;
        g.rotateY(.002);
      });
    }

    this.hero = this.group(w);
    this.crystalHero(this.hero, false);
    this.hero.name = "kids-toy-hero";
    this.cheer = this.group(w);
    this.crystalHero(this.cheer, true);
    this.cheer.name = "kids-toy-cheer";
  }


  private build(aspect: number): void {
    this.clearWorld();
    this.aspect = aspect;
    this.camera.aspect = aspect;
    this.camera.position.set(0, 3.1, 0);
    this.camera.up.set(0, 1, 0);
    this.camera.lookAt(0, .55, -20);
    this.camera.updateProjectionMatrix();
    this.camera.updateMatrixWorld(true);
    this.makeBackdrop();
    this.makeGround();
    this.chevrons = [];
    if (this.theme === "crystal") this.makeCrystalWorld(); else this.buildRobotWorld();
    if (this.theme === "bullseye") this.buildBullseyeHero();
    this.thinSideProps();
    // Offset the two groves so the silhouette breaks at different heights.
    for (const [x, y, height, colour] of [
      [.025, .56, .26, 0x158355], [.065, .54, .17, 0x66bc37],
      [.218, .51, .12, 0x359646], [.785, .52, .15, 0x168957],
      [.904, .55, .19, 0x70bd38], [.99, .59, .29, 0x1d9652],
    ]) this.tree(this.world, x, y, height, colour);
    for (const [x, y] of [[.06, .76], [.17, .58], [.84, .71], [.94, .64]]) {
      this.flower(this.world, x, y, .045, 0xffc42b);
      this.flower(this.world, x + .019, y + .009, .032, 0xfff7ce);
    }
    if (this.theme === "crystal") {
      // Frame the mineral clusters without covering the playable lane.
      for (const [x, y, size, colour] of [
        [.12, .68, .052, 0xffc539], [.15, .69, .034, 0xff7dad],
        [.82, .63, .042, 0xff85bf], [.85, .645, .03, 0xfff1a0],
        [.91, .81, .06, 0xffbe38], [.875, .825, .038, 0xff79ad],
      ]) this.flower(this.world, x, y, size, colour);
    }
    this.makeCommon();
    this.styleScenery();
    this.overlay(this.cheer, 25);
    if (this.theme === "robot") {
      this.flyers = Array.from({length: 5}, () => this.cheer.clone());
      this.shocks = [false, true].map(tnt => {
        // Bake one transparent plane per effect, shared across all five shots.
        const map = canvasTex(768, 768, c => {
          c.translate(384,384);
          const circle = (r: number, colour: string, width: number) => {
            c.beginPath(); c.arc(0,0,r,0,Math.PI*2);
            c.lineWidth = width; c.strokeStyle = colour; c.stroke();
          };
          const glow = c.createRadialGradient(0,0,0,0,0,255);
          glow.addColorStop(0, tnt ? "#fffacdee" : "#ffdf6333");
          glow.addColorStop(1,"#fff9a000");
          c.fillStyle = glow; c.fillRect(-256,-256,512,512);
          circle(268,tnt ? "#ff4719" : "#ffb700",20);
          circle(255,"#fffad3",8);
          if (tnt) { circle(180,"#ffbe13",16); circle(169,"#fff6b8",6); }
          const count = tnt ? 12 : 5;
          for (let i=0; i<count; i++) {
            c.save(); c.rotate(i*2*Math.PI/count+.24);
            c.translate(0,i%3 ? 317 : 224);
            c.beginPath();
            for (let k=0;k<10;k++) {
              const r=k%2 ? 17 : 38;
              c.lineTo(Math.sin(k*Math.PI/5)*r, -Math.cos(k*Math.PI/5)*r);
            }
            c.closePath(); c.lineJoin="round";
            c.strokeStyle="#b95604"; c.lineWidth=10; c.stroke();
            c.strokeStyle="#fff"; c.lineWidth=tnt ? 5 : 6; c.stroke();
            c.fillStyle="#ffdb21"; c.fill(); c.restore();
          }
        });
        const mesh = new THREE.Mesh(new THREE.PlaneGeometry(1,1),
          new THREE.MeshBasicMaterial({map, transparent:true, depthTest:false, depthWrite:false}));
        mesh.userData.ownGeometry = mesh.material.userData.own = true;
        mesh.renderOrder = 23;
        return mesh;
      });
      this.badges = ["BOMB", "TNT"].map((label, i) => {
        const map = canvasTex(256, 96, c => {
          c.fillStyle = i ? "#d92a22" : "#182d52";
          c.strokeStyle = "#ffda57"; c.lineWidth = 7;
          c.beginPath(); c.roundRect(5, 5, 246, 86, 30); c.fill(); c.stroke();
          c.fillStyle = "#fff"; c.textAlign = "center"; c.font = "900 62px Arial";
          c.fillText(label, 128, 69);
        });
        const badge = new THREE.Mesh(new THREE.PlaneGeometry(256/96, 1),
          new THREE.MeshBasicMaterial({map, transparent: true, depthWrite: false, depthTest: false}));
        badge.userData.ownGeometry = badge.material.userData.own = true;
        badge.renderOrder = 29;
        return badge;
      });
      this.world.add(...this.flyers, ...this.badges, ...this.shocks);
    }
    this.world.traverse((o) => { o.raycast = () => {}; });

    this.backdrop.position.copy(this.camera.localToWorld(new THREE.Vector3(0, 0, -300)));
    this.backdrop.quaternion.copy(this.camera.quaternion);
    this.backdrop.scale.set(this.unit(300) * aspect, this.unit(300), 1);
    const tex = (this.backdrop.material as THREE.MeshBasicMaterial).map!;
    const ia = 16 / 9;
    if (aspect > ia) { const k = ia / aspect; tex.repeat.set(1, k); tex.offset.set(0, (1 - k) / 2); }
    else { const k = aspect / ia; tex.repeat.set(k, 1); tex.offset.set((1 - k) / 2, 0); }
  }

  /** Keep the scenery slightly quieter than the hero and lane, with haze on distant layers. */
  private styleScenery(): void {
    const cache = new Map<string, THREE.MeshBasicMaterial>();
    this.world.updateMatrixWorld(true);
    for (const child of this.world.children) {
      if (child === this.hero || child === this.cheer || child === this.reward || child === this.ball ||
          child === this.guides || child === this.aimMark || child === this.heroShadow || child === this.ballShadow ||
          child.name === "kids-toy-lane-border" || child === this.backdrop) continue;
      child.traverse((o) => {
        const mesh = o as THREE.Mesh;
        if (!mesh.isMesh) return;
        const src = mesh.material as THREE.MeshBasicMaterial;
        if (src.map || src === this.shadowMat || src.userData.own) return;
        const depth = this.depth(mesh.getWorldPosition(new THREE.Vector3()));
        // ground shader is handled separately, preserving the saturated lane
        if (src.customProgramCacheKey().startsWith("kids-toy-ground")) return;
        const far = depth > 27 ? 1 : depth > 20 ? .5 : 0;
        const key = src.uuid + ":" + far;
        let mat = cache.get(key);
        if (!mat) {
          mat = src.clone();
          const before = src.onBeforeCompile;
          mat.onBeforeCompile = (shader, renderer) => {
            before.call(mat!, shader, renderer);
            shader.fragmentShader = shader.fragmentShader.replace("#include <opaque_fragment>", [
              "float sceneryLuma = dot(outgoingLight, vec3(0.2126, 0.7152, 0.0722));",
              "outgoingLight = outgoingLight;",
              far ? "outgoingLight = mix(outgoingLight, vec3(0.40, 0.66, 0.65), " + (far === 1 ? "0.16" : "0.08") + ");" : "",
              far && !src.vertexColors
                ? "diffuseColor.a *= mix(0.30, 1.0, smoothstep(0.0, 0.30, abs(normalize(vToyNormal).z)));"
                : "",
              "#include <opaque_fragment>",
            ].join("\n"));
          };
          const srcKey = src.customProgramCacheKey();
          mat.customProgramCacheKey = () => srcKey + "-scenery-" + far;
          if (far && !src.vertexColors && !src.customProgramCacheKey().startsWith("kids-toy-stage-satin-")) {
            // flat scenery has no normal varying; only soften shaded distant meshes
            mat.onBeforeCompile = (() => {
              const inner = mat!.onBeforeCompile;
              return (shader: THREE.WebGLProgramParametersWithUniforms, renderer: THREE.WebGLRenderer) => {
                inner.call(mat!, shader, renderer);
                shader.fragmentShader = shader.fragmentShader.replace(
                  "diffuseColor.a *= mix(0.30, 1.0, smoothstep(0.0, 0.30, abs(normalize(vToyNormal).z)));", "");
              };
            })();
          } else if (far && !src.vertexColors) {
            mat.transparent = true;
          }
          mat.userData.own = true;
          cache.set(key, mat);
        }
        mesh.material = mat;
      });
    }
  }

  /** Screen position of the visible target, in CSS pixels. */

  target(): { x: number; y: number; r: number } {
    if (!this.aspect) return { x: window.innerWidth / 2, y: window.innerHeight * .48, r: 100 };
    let cx = .5, cy = .45;
    {
      const b = this.hero.getObjectByName("kids-toy-bullseye");
      if (b) {
        const v = b.getWorldPosition(new THREE.Vector3()).project(this.camera);
        cx = (v.x + 1) / 2; cy = (1 - v.y) / 2;
      }
    }
    return { x: cx * window.innerWidth, y: cy * window.innerHeight, r: window.innerHeight * .095 };
  }

  /** Does a click land on the displayed hero or its target? */
  contains(e: PointerEvent): boolean {
    const x = e.clientX - window.innerWidth / 2;
    const y = e.clientY / window.innerHeight;
    const width = window.innerHeight * (this.theme === "crystal" ? .18 : this.theme === "bullseye" ? .28 : .23);
    return Math.abs(x) <= width && y >= (this.theme === "bullseye" ? .16 : .14) && y <= (this.theme === "bullseye" ? .78 : .70);
  }

  reset(): void {
    this.rewardAt = -1;
    this.aimedAt = -1;
    this.aimX = .5;
  }

  render(renderer: THREE.WebGLRenderer, aspect: number, state: ToyState): void {
    if (this.disposed) return;
    if (Math.abs(aspect - this.aspect) > .001) this.build(aspect);
    const now = performance.now(), t = now / 1000;
    for (const a of this.animations) a(t);
    const blast = state.blastAge ?? -1;
    const celebrating = this.rewardAt >= 0 && now - this.rewardAt < 1900 && (blast < 0 || blast > .85);
    this.reward.visible = celebrating;
    this.hero.visible = (state.hero || (state.fuse ?? 0) > 0) && !celebrating;
    this.heroShadow.visible = this.hero.visible;
    this.cheer.visible = celebrating;
    if (celebrating) {
      const age = (now - this.rewardAt) / 1000;
      const hop = Math.abs(Math.sin(age * 5.2)) * .010;
      this.cheer.position.set(0, 0, 0);
      // center the cheering model around the same right-hand composition as the Garden
      const h = .30, depth = 12;
      this.facing(this.cheer, .76, .45 + h / 2 - hop, depth, h, this.theme === "crystal" ? 4 : 3.25);
      this.cheer.rotateZ(Math.sin(age * 5) * .05);
    }
    const ready = state.ready && !celebrating;
    this.guides.visible = ready;
    const aiming = this.aimedAt >= 0 && ready;
    const bull = this.hero.getObjectByName("kids-toy-bullseye");
    if (bull) {
      const aimPulse = aiming ? 1.03 + .03 * Math.sin(t * Math.PI * 2 / .65) : 1;
      bull.scale.setScalar(aimPulse);
      const gold = bull.getObjectByName("kids-toy-gold-rim");
      if (gold) gold.visible = aiming;
      const halo = bull.getObjectByName("kids-toy-golden-halo");
      if (halo) halo.visible = aiming;
      const pulse = bull.getObjectByName("kids-toy-outer-pulse") as THREE.Mesh | undefined;
      if (pulse) {
        const phase = (t % 1.3) / 1.3;
        pulse.visible = aiming && this.theme !== "crystal";
        pulse.scale.setScalar(1.14 + .28 * phase);
        (pulse.material as THREE.MeshBasicMaterial).opacity = .95 * (1 - phase);
      }
    }
    const dx = THREE.MathUtils.clamp((this.aimX - .5) * .5, -.12, .12);
    document.body.dataset.kidsAiming = aiming ? "1" : "0";
    this.chevrons.forEach((c, i) => {
      const travel = aiming ? (((now - this.aimedAt) / 900 + i / 3) % 1) : 0;
      const y = aiming ? .804 - travel * .102 : [.798, .759, .720][i];
      const k = (i + 1) / 3;
      this.facing(c, aiming ? .5 + dx * k * .35 : .5, y, 8 + i * .7, aiming ? .036 : .030, 1.48);
      const edge = (c.children[0] as THREE.Mesh).material as THREE.MeshBasicMaterial;
      const fill = (c.children[1] as THREE.Mesh).material as THREE.MeshBasicMaterial;
      edge.color.set(0x123454);
      fill.color.set(aiming ? 0xffdd13 : 0xfffbe0);
      edge.opacity = aiming ? 1 : .55;
      fill.opacity = aiming ? 1 : .68;
    });
    this.aimMark.visible = aiming && (Math.abs(this.aimX - .5) * window.innerWidth > window.innerHeight * .16 || this.aimY < .22 || this.aimY > .69);
    if (this.aimMark.visible) {
      this.facing(this.aimMark, this.aimX, this.aimY, 8, .055, 2);
    }

    this.ball.visible = !celebrating;
    if (state.flight !== null) {
      const f = THREE.MathUtils.clamp(state.flight, 0, 1);
      const tgt = this.target();
      const tx = Math.abs(state.miss) > .08 ? .5 + THREE.MathUtils.clamp(state.miss, -.4, .4) : tgt.x / window.innerWidth;
      const ty = Math.abs(state.miss) > .08 ? .62 : tgt.y / window.innerHeight;
      const x = THREE.MathUtils.lerp(.5, tx, f);
      const y = THREE.MathUtils.lerp(.878, ty, f) - Math.sin(f * Math.PI) * .16;
      this.facing(this.ball, x, y, 7, THREE.MathUtils.lerp(.106 * 128 / 122.5, .035, f), 1);
    } else {
      this.facing(this.ball, .5, .878, 7, .106 * 128 / 122.5, 1);
      if (!state.ready) this.ball.visible = false;
    }
    this.ballShadow.visible = this.ball.visible && state.flight === null;

    if (this.shocks.length) {
      const age = state.blastAge ?? -1;
      const fuse = state.fuse ?? 0;
      const tnt = state.effect === "tnt";
      const flying = age >= 0 && age < 1.35;
      const pull = fuse > 0 ? THREE.MathUtils.smoothstep(1 - fuse/.8, 0, 1)
        : tnt && flying ? 1 - THREE.MathUtils.smoothstep(age, .7, 1.35) : 0;
      this.camera.zoom = 1 - .16 * pull;
      this.camera.updateProjectionMatrix();
      this.backdrop.scale.set(this.unit(300) * aspect / this.camera.zoom, this.unit(300) / this.camera.zoom, 1);
      this.badges.forEach((badge, i) => {
        badge.visible = (state.ready || fuse > 0) && state.effect === (i ? "tnt" : "bomb");
        if (badge.visible) this.facing(badge, .5, fuse ? .19 : .746, 6, fuse ? .09 : .066, 1);
      });
      this.flyers.forEach((g, i) => {
        const neighbour = Math.abs(i-2) === 1;
        const armed = state.ready || state.flight !== null;
        g.visible = (fuse > 0 && i !== 2)
          || (armed && state.effect === "bomb" && neighbour)
          || (flying && (tnt || i === 2 || neighbour));
        if (!g.visible) return;
        const u = Math.max(0, age);
        const dx = (i - 2) * (tnt ? .13 + u * .12 : .17 + u * .19);
        const height = i === 2 ? .23 : .16;
        const lift = i === 2 ? 1.28 : neighbour ? .96 : .55;
        const y = .64 - height / 2 - lift * u + 1.38 * u * u;
        this.facing(g, .5 + dx, y, 10, height, 3.25);
        // Spin around the torso so the feet cannot swing across a neighbour.
        g.rotateZ((i % 2 ? -1 : 1) * u * (2.8 + i * 1.4));
        g.translateY(-1.625 * g.scale.y);
      });
      this.shocks.forEach((shock, i) => {
        shock.visible = flying && age < .75 && i === Number(tnt);
        if (!shock.visible) return;
        shock.material.opacity = 1 - THREE.MathUtils.smoothstep(age, .28, .75);
        this.facing(shock, .5, .52, 9, (tnt ? 1.2 : .85) * (.18 + Math.min(.55,age) * (tnt ? 2.7 : 1.55)), 1);
      });
    }
    this.applyRenderedBackdrop();
    const mapping = renderer.toneMapping;
    const target = renderer.getRenderTarget();
    renderer.toneMapping = THREE.NoToneMapping;
    try {
      renderer.setRenderTarget(null);
      renderer.render(this.scene, this.camera);
    } finally {
      renderer.toneMapping = mapping;
      renderer.setRenderTarget(target);
    }
  }

  private clearWorld(): void {
    const materials = new Set<THREE.Material>(this.overlayMats.values());
    this.world.traverse((o) => {
      const m = o as THREE.Mesh;
      if (!m.isMesh) return;
      if (m.userData.ownGeometry) m.geometry.dispose();
      const mat = m.material as THREE.MeshBasicMaterial;
      if (mat.userData.own) materials.add(mat);
    });
    for (const m of materials) {
      const b = m as THREE.MeshBasicMaterial;
      // overlay clones share no textures in this stage; still only dispose owned textures
      if (b.userData.own) b.map?.dispose();
      b.dispose();
    }
    this.overlayMats.clear();
    if (this.backdrop && this.aspect) {
      const b = this.backdrop.material as THREE.MeshBasicMaterial;
      b.map?.dispose(); b.dispose();
    }
    this.world.clear();
    this.animations.length = 0;
  }

  dispose(): void {
    if (this.disposed) return;
    this.clearWorld();
    if (this.renderedBackdrop) {
      this.renderedBackdrop.removeFromParent();
      this.renderedBackdrop.geometry.dispose();
      (this.renderedBackdrop.material as THREE.Material).dispose();
    }
    this.renderedTexture?.dispose();
    this.renderedBackdrop = null;
    this.renderedTexture = null;
    this.disposed = true;
    window.removeEventListener(KIDS_RESULT_EVENT, this.onResult);
    window.removeEventListener("pointerdown", this.onPointer, true);
    for (const g of this.geos.values()) g.dispose();
    for (const m of this.mats.values()) m.dispose();
    this.shadowTexture?.dispose();
    this.shadowMat?.dispose();
  }
}
