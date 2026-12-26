import * as THREE from "three";

const texCache = new Map<string, THREE.Texture>();

export function loadArenaTexture(
  url: string,
  opts: { repeatX?: number; repeatY?: number; flipX?: boolean; clamp?: boolean } = {},
): THREE.Texture | null {
  if (typeof window === "undefined" || typeof Image === "undefined") return null;
  const key = [url, opts.repeatX ?? 1, opts.repeatY ?? 1, opts.flipX ? 1 : 0, opts.clamp ? 1 : 0].join("|");
  const existing = texCache.get(key);
  if (existing) return existing;

  const loader = new THREE.TextureLoader();
  const tex = loader.load(url);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 16;
  tex.userData.shared = true;
  if (opts.clamp) {
    tex.wrapS = THREE.ClampToEdgeWrapping;
    tex.wrapT = THREE.ClampToEdgeWrapping;
  } else {
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
  }
  const rx = (opts.repeatX ?? 1) * (opts.flipX ? -1 : 1);
  const ry = opts.repeatY ?? 1;
  tex.repeat.set(rx, ry);
  if (opts.flipX) tex.offset.x = 1;
  texCache.set(key, tex);
  return tex;
}

export function createProSoccerBall(radius = 0.14): THREE.Mesh {
  const geo = new THREE.SphereGeometry(radius, 36, 28);
  let map: THREE.CanvasTexture | null = null;
  let bumpMap: THREE.CanvasTexture | null = null;

  if (typeof document !== "undefined") {
    const w = 1024;
    const h = 512;
    const c = document.createElement("canvas");
    c.width = w;
    c.height = h;
    const ctx = c.getContext("2d");

    const bc = document.createElement("canvas");
    bc.width = w;
    bc.height = h;
    const bctx = bc.getContext("2d");

    if (ctx && bctx) {
      ctx.fillStyle = "#f4f6f9";
      ctx.fillRect(0, 0, w, h);
      bctx.fillStyle = "#e0e0e0";
      bctx.fillRect(0, 0, w, h);

      ctx.fillStyle = "rgba(15,23,42,0.025)";
      for (let i = 0; i < 1800; i++) {
        ctx.fillRect((i * 73) % w, (i * 137) % h, 2, 2);
      }

      const drawPentagon = (cx: number, cy: number, rx: number, ry: number, rot = 0, dark = true) => {
        ctx.beginPath();
        bctx.beginPath();
        for (let i = 0; i < 5; i++) {
          const a = rot + (i * Math.PI * 2) / 5 - Math.PI / 2;
          const px = cx + Math.cos(a) * rx;
          const py = cy + Math.sin(a) * ry;
          if (i === 0) { ctx.moveTo(px, py); bctx.moveTo(px, py); }
          else { ctx.lineTo(px, py); bctx.lineTo(px, py); }
        }
        ctx.closePath();
        bctx.closePath();
        if (dark) { ctx.fillStyle = "#141923"; ctx.fill(); }
        ctx.strokeStyle = "#94a3b8";
        ctx.lineWidth = 3.5;
        ctx.stroke();
        bctx.strokeStyle = "#222222";
        bctx.lineWidth = 6;
        bctx.stroke();
      };

      drawPentagon(w * 0.5, 18, 92, 34, 0, true);
      drawPentagon(w * 0.5, h - 18, 92, 34, Math.PI, true);

      for (let i = 0; i < 5; i++) {
        const u1 = ((i + 0.5) / 5) * w;
        drawPentagon(u1, h * 0.30, 56, 54, 0, true);
        const u2 = ((i / 5) * w + w) % w;
        drawPentagon(u2, h * 0.70, 56, 54, Math.PI, true);
        if (i === 0) drawPentagon(w, h * 0.70, 56, 54, Math.PI, true);

        ctx.strokeStyle = "#cbd5e1";
        ctx.lineWidth = 3;
        bctx.strokeStyle = "#3a3a3a";
        bctx.lineWidth = 5;
        const nextU1 = ((i + 1.5) / 5) * w;
        ctx.beginPath();
        ctx.moveTo(u1, h * 0.30 + 52);
        ctx.lineTo(u2 + w * 0.1, h * 0.50);
        ctx.lineTo(u1, h * 0.70 - 52);
        ctx.stroke();
        bctx.beginPath();
        bctx.moveTo(u1, h * 0.30 + 52);
        bctx.lineTo(u2 + w * 0.1, h * 0.50);
        bctx.lineTo(nextU1, h * 0.30 + 52);
        bctx.stroke();
      }

      map = new THREE.CanvasTexture(c);
      map.colorSpace = THREE.SRGBColorSpace;
      map.anisotropy = 16;
      bumpMap = new THREE.CanvasTexture(bc);
      bumpMap.anisotropy = 8;
    }
  }

  const mat = new THREE.MeshPhysicalMaterial({
    color: 0xffffff,
    ...(map ? { map } : {}),
    ...(bumpMap ? { bumpMap, bumpScale: 0.014 } : {}),
    roughness: 0.32,
    metalness: 0.04,
    clearcoat: 0.42,
    clearcoatRoughness: 0.22,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

let shadowMap: THREE.CanvasTexture | null = null;

export function createContactShadow(radius: number, opacity = 0.52): THREE.Mesh {
  // (one soft round picture for every shadow there is)
  let map = shadowMap;
  if (!map && typeof document !== "undefined") {
    const c = document.createElement("canvas");
    c.width = 128;
    c.height = 128;
    const ctx = c.getContext("2d");
    if (ctx) {
      const g = ctx.createRadialGradient?.(64, 64, 4, 64, 64, 60);
      if (g && typeof g.addColorStop === "function") {
        g.addColorStop(0, "rgba(0,0,0,0.75)");
        g.addColorStop(0.5, "rgba(0,0,0,0.32)");
        g.addColorStop(1, "rgba(0,0,0,0)");
        ctx.fillStyle = g;
        ctx.fillRect(0, 0, 128, 128);
      }
      map = new THREE.CanvasTexture(c);
      map.colorSpace = THREE.SRGBColorSpace;
      shadowMap = map;
    }
  }
  const mesh = new THREE.Mesh(
    new THREE.PlaneGeometry(radius * 2, radius * 2),
    new THREE.MeshBasicMaterial({
      ...(map ? { map } : { color: 0x000000 }),
      transparent: true,
      opacity: map ? opacity : opacity * 0.4,
      depthWrite: false,
    }),
  );
  mesh.rotation.x = -Math.PI / 2;
  mesh.position.y = 0.014;
  return mesh;
}


export function createHorizonCylinder(opts: {
  url: string;
  radius: number;
  height: number;
  bottomY: number;
  centerX?: number;
  centerZ?: number;
  thetaStart?: number;
  thetaLength?: number;
  repeatX?: number;
  fallbackColor?: number;
  fog?: boolean;
  rotationY?: number;
}): THREE.Mesh {
  const thetaLength = opts.thetaLength ?? Math.PI * 2;
  const thetaStart = opts.thetaStart ?? 0;
  const isPartial = thetaLength < Math.PI * 1.95;
  const repeatX = opts.repeatX ?? (isPartial ? 1 : 2);

  let tex: THREE.Texture | null = null;
  if (typeof window !== "undefined" && typeof Image !== "undefined") {
    tex = loadArenaTexture(opts.url, {
      repeatX,
      repeatY: 1,
      flipX: true,
      clamp: isPartial,
    });
    if (tex && !isPartial) {
      // MirroredRepeatWrapping guarantees mathematically zero seam at 360° wrap boundaries!
      tex.wrapS = THREE.MirroredRepeatWrapping;
      tex.wrapT = THREE.ClampToEdgeWrapping;
      tex.needsUpdate = true;
    }
  }

  const geo = new THREE.CylinderGeometry(
    opts.radius,
    opts.radius,
    opts.height,
    72,
    1,
    true,
    thetaStart,
    thetaLength,
  );
  const mat = new THREE.MeshBasicMaterial({
    color: tex ? 0xffffff : (opts.fallbackColor ?? 0x1a2638),
    ...(tex ? { map: tex } : {}),
    side: THREE.BackSide,
    fog: opts.fog ?? false,
    toneMapped: true,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.set(opts.centerX ?? 0, opts.bottomY + opts.height * 0.5, opts.centerZ ?? 0);
  // Rotate full 360° panoramas by PI/2 so the center of the artwork faces straight ahead (-Z)
  mesh.rotation.y = opts.rotationY ?? (isPartial ? 0 : Math.PI * 0.5);
  mesh.renderOrder = -5;
  return mesh;
}
