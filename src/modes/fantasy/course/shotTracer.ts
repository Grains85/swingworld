import * as THREE from "three";

export const TRACER_PALETTE = [
  0x38bdf8, // cyan
  0x34d399, // emerald
  0xfbbf24, // gold
  0xfb7185, // coral
  0xa78bfa, // violet
  0x60a5fa, // sky
] as const;

export const TRACER_HEX_CSS = [
  "#38bdf8",
  "#34d399",
  "#fbbf24",
  "#fb7185",
  "#a78bfa",
  "#60a5fa",
] as const;

/**
 * Broadcast-grade 3D glowing golf shot tracer ribbon:
 * crisp bright inner core tube + soft additive outer glow halo tube + optional landing ring.
 */
export class ShotTracer3D {
  readonly group = new THREE.Group();
  readonly colorHex: number;
  private coreMesh: THREE.Mesh | null = null;
  private haloMesh: THREE.Mesh | null = null;
  private ringMesh: THREE.Mesh | null = null;
  private readonly coreMat: THREE.MeshBasicMaterial;
  private readonly haloMat: THREE.MeshBasicMaterial;
  private readonly ringMat: THREE.MeshBasicMaterial;
  private lastPointCount = 0;

  constructor(colorHex: number = TRACER_PALETTE[0]) {
    this.colorHex = colorHex;
    this.coreMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.96,
      depthWrite: false,
    });
    this.haloMat = new THREE.MeshBasicMaterial({
      color: colorHex,
      transparent: true,
      opacity: 0.42,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.ringMat = new THREE.MeshBasicMaterial({
      color: colorHex,
      transparent: true,
      opacity: 0.85,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    this.group.renderOrder = 10;
  }

  /** Rebuilds the smooth 3D tube geometry from sampled flight points. */
  updatePoints(points: THREE.Vector3[], coreRadius = 0.085, haloRadius = 0.24): void {
    if (points.length < 2) return;
    // Filter out near-duplicate consecutive points to prevent CatmullRom NaN tangents
    const clean: THREE.Vector3[] = [points[0]];
    for (let i = 1; i < points.length; i++) {
      if (points[i].distanceToSquared(clean[clean.length - 1]) > 0.04) {
        clean.push(points[i]);
      }
    }
    if (clean.length < 2) return;
    if (clean.length === this.lastPointCount && this.coreMesh) return;
    this.lastPointCount = clean.length;

    const curve = new THREE.CatmullRomCurve3(clean, false, "centripetal", 0.5);
    const tubularSegments = Math.min(140, Math.max(12, clean.length * 2));

    const newCoreGeo = new THREE.TubeGeometry(curve, tubularSegments, coreRadius, 6, false);
    const newHaloGeo = new THREE.TubeGeometry(curve, tubularSegments, haloRadius, 8, false);

    if (this.coreMesh) {
      this.coreMesh.geometry.dispose();
      this.coreMesh.geometry = newCoreGeo;
    } else {
      this.coreMesh = new THREE.Mesh(newCoreGeo, this.coreMat);
      this.coreMesh.frustumCulled = false;
      this.coreMesh.renderOrder = 11;
      this.group.add(this.coreMesh);
    }

    if (this.haloMesh) {
      this.haloMesh.geometry.dispose();
      this.haloMesh.geometry = newHaloGeo;
    } else {
      this.haloMesh = new THREE.Mesh(newHaloGeo, this.haloMat);
      this.haloMesh.frustumCulled = false;
      this.haloMesh.renderOrder = 10;
      this.group.add(this.haloMesh);
    }
  }

  /** Places a crisp glowing landing marker ring on the turf where the shot landed. */
  setLandingMarker(x: number, y: number, z: number, radius = 1.15): void {
    if (!this.ringMesh) {
      const geo = new THREE.RingGeometry(radius * 0.62, radius, 28);
      geo.rotateX(-Math.PI / 2);
      this.ringMesh = new THREE.Mesh(geo, this.ringMat);
      this.ringMesh.renderOrder = 9;
      this.group.add(this.ringMesh);
    }
    this.ringMesh.position.set(x, y + 0.08, z);
    this.ringMesh.visible = true;
  }

  setOpacity(alpha: number): void {
    const a = Math.max(0, Math.min(1, alpha));
    this.coreMat.opacity = 0.96 * a;
    this.haloMat.opacity = 0.42 * a;
    this.ringMat.opacity = 0.85 * a;
    this.group.visible = a > 0.01;
  }

  clear(): void {
    this.lastPointCount = 0;
    if (this.coreMesh) {
      this.group.remove(this.coreMesh);
      this.coreMesh.geometry.dispose();
      this.coreMesh = null;
    }
    if (this.haloMesh) {
      this.group.remove(this.haloMesh);
      this.haloMesh.geometry.dispose();
      this.haloMesh = null;
    }
    if (this.ringMesh) {
      this.ringMesh.visible = false;
    }
  }

  dispose(): void {
    this.clear();
    if (this.ringMesh) {
      this.group.remove(this.ringMesh);
      this.ringMesh.geometry.dispose();
      this.ringMesh = null;
    }
    this.coreMat.dispose();
    this.haloMat.dispose();
    this.ringMat.dispose();
  }
}
