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

/** Radius of a real golf ball (m): 42.67 mm across. */
export const GOLF_BALL_RADIUS_M = 0.021335;
/** Depth of a dimple on the real-size ball (m). A real one is a quarter of a millimetre; twice that reads at arm's length on a screen. */
const DIMPLE_DEPTH_M = 0.0005;
const REAL_DIMPLES = 336;

let cachedRealDimpleMap: THREE.CanvasTexture | null = null;

/**
 * Height map of a real ball's cover: 336 round dimples spread evenly over the whole sphere (a
 * Fibonacci spiral), each drawn as it falls on the unrolled map, so they stay round on the ball
 * and do not bunch up at the poles as a grid of dots does.
 */
function getRealDimpleMap(): THREE.CanvasTexture | null {
  if (cachedRealDimpleMap) return cachedRealDimpleMap;
  if (typeof document === "undefined") return null;
  const W = 1024;
  const H = 512;
  const canvas = document.createElement("canvas");
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext?.("2d");
  if (!ctx || typeof ctx.createImageData !== "function" || typeof ctx.putImageData !== "function") return null;
  const img = ctx.createImageData(W, H);
  if (!img || !img.data || img.data.length !== W * H * 4) return null;
  const height = new Float32Array(W * H).fill(1);
  const a = 0.082; // angular radius of a dimple (rad): they nearly touch
  const cosA = Math.cos(a);
  const golden = Math.PI * (3 - Math.sqrt(5));
  for (let i = 0; i < REAL_DIMPLES; i++) {
    const cy = 1 - (2 * (i + 0.5)) / REAL_DIMPLES;
    const ring = Math.sqrt(Math.max(0, 1 - cy * cy));
    const lon = (i * golden) % (Math.PI * 2);
    const cx = Math.cos(lon) * ring;
    const cz = Math.sin(lon) * ring;
    const polar = Math.acos(cy);
    const row0 = Math.max(0, Math.floor(((polar - a) / Math.PI) * H));
    const row1 = Math.min(H - 1, Math.ceil(((polar + a) / Math.PI) * H));
    for (let row = row0; row <= row1; row++) {
      const th = ((row + 0.5) / H) * Math.PI;
      const sinTh = Math.sin(th);
      const cosTh = Math.cos(th);
      // (a row near a pole runs through the dimple all the way round)
      const reach = sinTh > Math.sin(a) * 1.02 ? Math.asin(Math.sin(a) / sinTh) * 1.05 : Math.PI;
      const cols = Math.min(W / 2, Math.ceil((reach / (Math.PI * 2)) * W) + 1);
      const mid = Math.round((lon / (Math.PI * 2)) * W);
      for (let dc = -cols; dc <= cols; dc++) {
        const col = (((mid + dc) % W) + W) % W;
        const ph = ((col + 0.5) / W) * Math.PI * 2;
        const dot = cx * Math.cos(ph) * sinTh + cy * cosTh + cz * Math.sin(ph) * sinTh;
        if (dot <= cosA) continue;
        const t = Math.acos(Math.min(1, dot)) / a;
        // a shallow bowl with a crisp rim
        const h = t * t;
        const k = row * W + col;
        if (h < height[k]) height[k] = h;
      }
    }
  }
  for (let k = 0; k < W * H; k++) {
    const v = Math.round(height[k] * 255);
    img.data[k * 4] = v;
    img.data[k * 4 + 1] = v;
    img.data[k * 4 + 2] = v;
    img.data[k * 4 + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
  const tex = new THREE.CanvasTexture(canvas);
  tex.userData.shared = true;
  tex.wrapS = THREE.RepeatWrapping;
  tex.anisotropy = 4;
  cachedRealDimpleMap = tex;
  return tex;
}

/**
 * A golf ball as it is: 42.67 mm across, a white urethane cover with a soft sheen and 336 dimples,
 * and no glow of its own. Draw it with `fitGolfBallToView` every frame.
 */
export function createRealGolfBall(): THREE.Mesh {
  const dimples = getRealDimpleMap();
  const mat = new THREE.MeshStandardMaterial({
    color: 0xeeeee8,
    roughness: 0.3,
    metalness: 0,
    ...(dimples ? { bumpMap: dimples, bumpScale: 0 } : {}),
  });
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(GOLF_BALL_RADIUS_M, 48, 32), mat);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  mesh.userData.ignoreClick = true;
  return mesh;
}

/** Across the ball, as a share of the height of the picture: the least it is drawn at, near and far. */
const BALL_MIN_NEAR = 0.0095;
const BALL_MIN_FAR = 0.004;

/**
 * Size the real ball for this frame and return the radius it is drawn with (m). It is its real
 * size whenever that is enough to see it; from further off (a real ball is five pixels across from
 * the camera behind the tee, and nothing at all in flight) it is held at about a hundredth of the
 * height of the picture, easing down to a small dot far down the fairway. `viewHeightPx` is the
 * height of the picture being drawn, in pixels.
 */
export function fitGolfBallToView(
  ball: THREE.Mesh,
  camera: THREE.PerspectiveCamera,
  at: THREE.Vector3,
  viewHeightPx = 1080,
): number {
  const d = Math.max(0.05, camera.position.distanceTo(at));
  const far = Math.min(1, Math.max(0, (d - 15) / 135));
  const share = BALL_MIN_NEAR + (BALL_MIN_FAR - BALL_MIN_NEAR) * far * far * (3 - 2 * far);
  // half the height of the picture at the ball (m)
  const halfView = (d * Math.tan((camera.fov * Math.PI) / 360)) / Math.max(0.01, camera.zoom);
  const radius = Math.max(GOLF_BALL_RADIUS_M, share * halfView);
  const scale = radius / GOLF_BALL_RADIUS_M;
  ball.scale.setScalar(scale);
  // three reads a bump map as a rise per pixel on the screen, not per metre on the ball: a depth in
  // metres has to be turned into pixels at this distance, or the dimples show from one distance only
  const mat = ball.material as THREE.MeshStandardMaterial;
  if (mat.bumpMap) {
    const metresPerPixel = (2 * halfView) / Math.max(1, viewHeightPx);
    mat.bumpScale = Math.min(8, (DIMPLE_DEPTH_M * scale) / metresPerPixel);
  }
  return radius;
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