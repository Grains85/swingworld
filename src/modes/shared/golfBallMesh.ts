import * as THREE from "three";

let cachedDimpleMap: THREE.CanvasTexture | null = null;

function getDimpleMap(): THREE.CanvasTexture | null {
  if (cachedDimpleMap) return cachedDimpleMap;
  if (typeof document === "undefined") return null;
  const canvas = document.createElement("canvas");
  canvas.width = 128;
  canvas.height = 64;
  const ctx = canvas.getContext?.("2d");
  if (!ctx || typeof ctx.fillRect !== "function" || typeof ctx.arc !== "function") return null;
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, 128, 64);
  for (let row = 0; row < 8; row++) {
    const y = (row + 0.5) * 8;
    const offset = (row % 2) * 4;
    for (let col = 0; col < 16; col++) {
      const x = col * 8 + offset;
      const grad = ctx.createRadialGradient?.(x, y, 0.5, x, y, 3);
      if (!grad || typeof grad.addColorStop !== "function") return null;
      grad.addColorStop(0, "#b8c0cc");
      grad.addColorStop(1, "#ffffff");
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(x, y, 3, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.userData.shared = true;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  cachedDimpleMap = tex;
  return tex;
}

export function createGolfBall(radius = 0.09): THREE.Mesh {
  const dimples = getDimpleMap();
  const mat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    emissive: 0x262c38,
    emissiveIntensity: 0.45,
    roughness: 0.26,
    metalness: 0.04,
    ...(dimples ? { bumpMap: dimples, bumpScale: 0.014 } : {}),
  });
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(radius, 20, 16), mat);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

export function createGolfTee(height = 0.12): THREE.Group {
  const group = new THREE.Group();
  const mat = new THREE.MeshStandardMaterial({ color: 0xd9a15b, roughness: 0.65 });
  const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.008, height, 8), mat);
  stem.position.y = height * 0.5;
  const cup = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.015, 0.025, 10), mat);
  cup.position.y = height;
  group.add(stem, cup);
  return group;
}


export function createReadyRing(color = 0xffe46b, radius = 0.28): THREE.Mesh {
  const mat = new THREE.MeshBasicMaterial({
    color,
    transparent: true,
    opacity: 0.82,
    side: THREE.DoubleSide,
  });
  const ring = new THREE.Mesh(new THREE.RingGeometry(radius * 0.72, radius, 32), mat);
  ring.rotation.x = -Math.PI / 2;
  return ring;
}

export function createTeeMat(radius = 0.44, color = 0x1a5c34): THREE.Mesh {
  const mat = new THREE.MeshStandardMaterial({ color, roughness: 0.85, metalness: 0.02 });
  const disc = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius * 1.04, 0.025, 24), mat);
  disc.receiveShadow = true;
  return disc;
}

export class BallTrail {
  readonly line: THREE.Mesh;
  private readonly points: THREE.Vector3[] = [];
  private readonly maxPoints: number;
  private readonly positions: Float32Array;
  private readonly colors: Float32Array;
  private readonly baseColor: THREE.Color;
  private readonly width: number;

  /** Change the colour of the trail (for the points pushed from now on). */
  setColor(color: number): void {
    this.baseColor.setHex(color);
  }

  constructor(color = 0xfff5cc, maxPoints = 90, width = 0.13) {
    this.maxPoints = maxPoints;
    this.baseColor = new THREE.Color(color);
    this.width = width;
    // Crossed ribbon (horizontal + vertical): 2 quads = 4 triangles = 12 vertices per segment
    const maxVerts = Math.max(1, maxPoints - 1) * 12;
    this.positions = new Float32Array(maxVerts * 3);
    this.colors = new Float32Array(maxVerts * 3);
    const geom = new THREE.BufferGeometry();
    geom.setAttribute("position", new THREE.BufferAttribute(this.positions, 3));
    geom.setAttribute("color", new THREE.BufferAttribute(this.colors, 3));
    geom.setDrawRange(0, 0);
    const mat = new THREE.MeshBasicMaterial({
      vertexColors: true,
      transparent: true,
      opacity: 0.86,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    this.line = new THREE.Mesh(geom, mat);
    this.line.frustumCulled = false;
  }

  clear(): void {
    this.points.length = 0;
    this.line.geometry.setDrawRange(0, 0);
  }

  push(x: number, y: number, z: number): void {
    if (this.points.length > 0) {
      const last = this.points[this.points.length - 1];
      if (last.distanceToSquared(new THREE.Vector3(x, y, z)) < 0.015) return;
    }
    if (this.points.length >= this.maxPoints) this.points.shift();
    this.points.push(new THREE.Vector3(x, y, z));
    this.rebuild();
  }

  private rebuild(): void {
    const n = this.points.length;
    if (n < 2) {
      this.line.geometry.setDrawRange(0, 0);
      return;
    }
    let vi = 0;
    const setV = (px: number, py: number, pz: number, fade: number) => {
      const o = vi * 3;
      this.positions[o] = px;
      this.positions[o + 1] = py;
      this.positions[o + 2] = pz;
      const lift = 0.45 + 0.55 * fade;
      this.colors[o] = Math.min(1, this.baseColor.r * lift + 0.18 * fade);
      this.colors[o + 1] = Math.min(1, this.baseColor.g * lift + 0.18 * fade);
      this.colors[o + 2] = Math.min(1, this.baseColor.b * lift + 0.18 * fade);
      vi += 1;
    };
    for (let i = 0; i < n - 1; i++) {
      const a = this.points[i];
      const b = this.points[i + 1];
      const t0 = i / (n - 1);
      const t1 = (i + 1) / (n - 1);
      const w0 = this.width * (0.18 + 0.82 * t0);
      const w1 = this.width * (0.18 + 0.82 * t1);
      const dx = b.x - a.x;
      const dz = b.z - a.z;
      const len = Math.hypot(dx, dz) || 1;
      const sx = -dz / len;
      const sz = dx / len;
      // Horizontal ribbon quad
      setV(a.x - sx * w0, a.y, a.z - sz * w0, t0);
      setV(a.x + sx * w0, a.y, a.z + sz * w0, t0);
      setV(b.x + sx * w1, b.y, b.z + sz * w1, t1);
      setV(a.x - sx * w0, a.y, a.z - sz * w0, t0);
      setV(b.x + sx * w1, b.y, b.z + sz * w1, t1);
      setV(b.x - sx * w1, b.y, b.z - sz * w1, t1);
      // Vertical ribbon quad
      setV(a.x, a.y - w0 * 0.75, a.z, t0);
      setV(a.x, a.y + w0 * 0.75, a.z, t0);
      setV(b.x, b.y + w1 * 0.75, b.z, t1);
      setV(a.x, a.y - w0 * 0.75, a.z, t0);
      setV(b.x, b.y + w1 * 0.75, b.z, t1);
      setV(b.x, b.y - w1 * 0.75, b.z, t1);
    }
    const posAttr = this.line.geometry.attributes.position as THREE.BufferAttribute;
    const colAttr = this.line.geometry.attributes.color as THREE.BufferAttribute;
    posAttr.needsUpdate = true;
    colAttr.needsUpdate = true;
    this.line.geometry.setDrawRange(0, vi);
  }

  dispose(): void {
    this.line.geometry.dispose();
    (this.line.material as THREE.Material).dispose();
  }
}

function disposeMaterial(mat: THREE.Material | null | undefined): void {
  if (!mat) return;
  const record = mat as unknown as Record<string, unknown>;
  for (const key of ["map", "emissiveMap", "normalMap", "roughnessMap", "metalnessMap", "alphaMap", "aoMap"]) {
    const tex = record[key];
    if (tex && typeof (tex as THREE.Texture).dispose === "function" && !(tex as THREE.Texture).userData?.shared) {
      (tex as THREE.Texture).dispose();
    }
  }
  mat.dispose();
}

export function disposeObject3D(root: THREE.Object3D): void {
  root.traverse((obj) => {
    const light = obj as THREE.DirectionalLight;
    if (light.shadow && typeof light.shadow.dispose === 'function') light.shadow.dispose();
    const mesh = obj as THREE.Mesh;
    if (mesh.geometry && typeof mesh.geometry.dispose === "function") {
      mesh.geometry.dispose();
    }
    const mat = mesh.material;
    if (Array.isArray(mat)) {
      for (const m of mat) disposeMaterial(m);
    } else if (mat) {
      disposeMaterial(mat);
    }
  });
}