import * as THREE from "three";

export const RECOVERY_GUIDE = { start: .14, step: .047, count: 15 } as const;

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
 * How thick the tracer is drawn. Its tube used to be one thickness in metres all the way (a core of
 * 17 cm in a glow of half a metre): right for the far end of a drive, but the near end, a few
 * metres from the camera, was a white bar across the picture some sixty pixels wide. The tube is
 * now as thick as its distance from the eye makes a few pixels (the core about 3 of them on a
 * 1080-line picture, its glow about 6), and never thicker than the tube it used to be.
 */
const CORE_HALF_PER_M = 0.0013;
/** The glow is this many times the core across, at most (it was nearly three). */
const HALO_TIMES_CORE = 2.1;
/** The tube as it is built (m): the shader moves each vertex out from the middle to the thickness wanted. */
const BUILT_RADIUS = 0.01;
const THINNEST_M = 0.0015;
/** The tracer is see-through, and more so towards the end the ball left from. */
const CORE_OPACITY = 0.72;
const HALO_OPACITY = 0.16;
const TAIL_OPACITY = 0.45;

/** A tube material whose thickness follows the distance from the eye (see above) and whose far end from the ball is fainter. */
function tracerMaterial(params: THREE.MeshBasicMaterialParameters, thickness: { value: number }, cap: { value: number }): THREE.MeshBasicMaterial {
  const mat = new THREE.MeshBasicMaterial(params);
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uTubePerM = thickness;
    shader.uniforms.uTubeCap = cap;
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\nuniform float uTubePerM;\nuniform float uTubeCap;\nvarying float vAlong;")
      .replace(
        "#include <begin_vertex>",
        [
          // (a tube's normal points straight out from its middle)
          `vec3 tubeMiddle = position - normal * ${BUILT_RADIUS.toFixed(4)};`,
          "float tubeAway = length((modelViewMatrix * vec4(tubeMiddle, 1.0)).xyz);",
          `vec3 transformed = tubeMiddle + normal * min(uTubeCap, max(${THINNEST_M.toFixed(4)}, tubeAway * uTubePerM));`,
          "vAlong = uv.x;",
        ].join("\n"),
      );
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", "#include <common>\nvarying float vAlong;")
      .replace("vec4 diffuseColor = vec4( diffuse, opacity );", `vec4 diffuseColor = vec4( diffuse, opacity * mix(${TAIL_OPACITY.toFixed(2)}, 1.0, vAlong) );`);
  };
  mat.customProgramCacheKey = () => "shot-tracer-2";
  return mat;
}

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
  /** Thickness per metre from the eye, and the thickest each tube is drawn (the radius asked for in updatePoints). */
  private readonly coreThickness = { value: CORE_HALF_PER_M };
  private readonly haloThickness = { value: CORE_HALF_PER_M * HALO_TIMES_CORE };
  private readonly coreCap = { value: 0.085 };
  private readonly haloCap = { value: 0.24 };

  constructor(colorHex: number = TRACER_PALETTE[0]) {
    this.colorHex = colorHex;
    this.coreMat = tracerMaterial(
      { color: 0xffffff, transparent: true, opacity: CORE_OPACITY, depthWrite: false },
      this.coreThickness,
      this.coreCap,
    );
    this.haloMat = tracerMaterial(
      { color: colorHex, transparent: true, opacity: HALO_OPACITY, blending: THREE.AdditiveBlending, depthWrite: false },
      this.haloThickness,
      this.haloCap,
    );
    this.ringMat = new THREE.MeshBasicMaterial({
      color: colorHex,
      transparent: true,
      opacity: 0.85,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    this.group.renderOrder = 10;
  }

  /**
   * Rebuilds the smooth 3D tube geometry from sampled flight points. The radii are the thickest
   * the core and its glow are drawn, far from the eye; nearer they are a few pixels (see the top).
   */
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

    this.coreCap.value = coreRadius;
    this.haloCap.value = haloRadius;
    this.haloThickness.value = CORE_HALF_PER_M * Math.min(HALO_TIMES_CORE, haloRadius / Math.max(0.01, coreRadius));
    const newCoreGeo = new THREE.TubeGeometry(curve, tubularSegments, BUILT_RADIUS, 6, false);
    const newHaloGeo = new THREE.TubeGeometry(curve, tubularSegments, BUILT_RADIUS, 8, false);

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
    this.coreMat.opacity = CORE_OPACITY * a;
    this.haloMat.opacity = HALO_OPACITY * a;
    this.ringMat.opacity = 0.85 * a;
    this.group.visible = a > 0.01;
  }

  private recovering = false;
  private guide?: THREE.InstancedMesh<THREE.OctahedronGeometry, THREE.MeshBasicMaterial>;

  /** Keep the assisted path distinct from a measured shot. */
  markRecovery(to: THREE.Vector3, points: THREE.Vector3[]): void {
    this.recovering = true;
    if (!this.guide) {
      this.guide = new THREE.InstancedMesh(new THREE.OctahedronGeometry(.17),
        new THREE.MeshBasicMaterial({ color: 0xffc329, toneMapped:false }), points.length);
      this.guide.frustumCulled = false;
      this.group.add(this.guide);
    }
    const matrix = new THREE.Matrix4();
    for (let i=0; i<points.length; i++) {
      this.guide.setMatrixAt(i, matrix.makeTranslation(points[points.length-1-i]));
    }
    this.guide.instanceMatrix.needsUpdate = true;
    this.guide.count = points.length;
    this.coreMat.color.setHex(0xffad00);
    this.coreMat.opacity = 1;
    this.coreThickness.value = CORE_HALF_PER_M * 1.65;
    this.haloMat.color.setHex(TRACER_PALETTE[2]);
    this.ringMat.color.setHex(TRACER_PALETTE[2]);
    this.setLandingMarker(to.x, to.y, to.z);
  }

  advanceRecovery(t: number): void {
    if (this.guide) this.guide.count = Math.max(0, Math.min(this.guide.instanceMatrix.count,
      this.guide.instanceMatrix.count - Math.floor((t-RECOVERY_GUIDE.start)/RECOVERY_GUIDE.step)));
  }

  clear(): void {
    if (this.recovering) {
      this.recovering = false;
      if (this.guide) this.guide.count = 0;
      this.coreMat.color.setHex(0xffffff);
      this.coreMat.opacity = CORE_OPACITY;
      this.coreThickness.value = CORE_HALF_PER_M;
      this.haloMat.color.setHex(this.colorHex);
      this.ringMat.color.setHex(this.colorHex);
    }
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
    this.guide?.geometry.dispose();
    this.guide?.material.dispose();
    this.guide?.dispose();
    this.coreMat.dispose();
    this.haloMat.dispose();
    this.ringMat.dispose();
  }
}
