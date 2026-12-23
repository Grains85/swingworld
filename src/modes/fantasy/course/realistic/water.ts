import * as THREE from "three";
import type { RealisticGroundData } from "./groundData";
import { realisticPrePasses } from "./renderPipeline";
import { REALISTIC_SUN_COLOR } from "./sky";
import { realisticView, usePcfShadowType } from "./viewState";

// ============================================================================
// Physical lake water for the Realistic renderer.
//  - real-time planar reflection (mirrored camera, oblique clip plane)
//  - Schlick Fresnel, dual-layer scrolling ripple normals, sun glitter path
//  - depth based absorption from the ground height map: clear shallows over the
//    stony bed -> dark, humic Nordic lake water in the deep, soft shore contact
// ============================================================================

/** Layer used by objects that are skipped in the mirrored reflection pass (3D grass). */
export const REALISTIC_NO_REFLECT_LAYER = 2;

let rippleTex: THREE.DataTexture | null = null;

function getRippleNormalTexture(): THREE.DataTexture {
  if (rippleTex) return rippleTex;
  const n = 256;
  const waves: { kx: number; ky: number; a: number; ph: number }[] = [];
  let s = 90210;
  const rnd = (): number => {
    s = (s * 16807) % 2147483647;
    return s / 2147483647;
  };
  for (let i = 0; i < 34; i++) {
    const kx = Math.round((rnd() - 0.5) * 26);
    const ky = Math.round((rnd() - 0.5) * 26);
    const k = Math.hypot(kx, ky);
    if (k < 1.5) continue;
    waves.push({ kx, ky, a: 1 / Math.pow(k, 1.35), ph: rnd() * Math.PI * 2 });
  }
  const gx = new Float32Array(n * n);
  const gy = new Float32Array(n * n);
  let max = 1e-6;
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      const u = x / n;
      const v = y / n;
      let dx = 0;
      let dy = 0;
      for (const w of waves) {
        const c = Math.cos(Math.PI * 2 * (w.kx * u + w.ky * v) + w.ph) * w.a;
        dx += c * w.kx;
        dy += c * w.ky;
      }
      gx[y * n + x] = dx;
      gy[y * n + x] = dy;
      max = Math.max(max, Math.abs(dx), Math.abs(dy));
    }
  }
  const data = new Uint8Array(n * n * 4);
  for (let i = 0; i < n * n; i++) {
    data[i * 4] = Math.round((gx[i] / max) * 127 + 128);
    data[i * 4 + 1] = Math.round((gy[i] / max) * 127 + 128);
    data[i * 4 + 2] = 255;
    data[i * 4 + 3] = 255;
  }
  rippleTex = new THREE.DataTexture(data, n, n, THREE.RGBAFormat, THREE.UnsignedByteType);
  rippleTex.wrapS = THREE.RepeatWrapping;
  rippleTex.wrapT = THREE.RepeatWrapping;
  rippleTex.minFilter = THREE.LinearMipmapLinearFilter;
  rippleTex.magFilter = THREE.LinearFilter;
  rippleTex.generateMipmaps = true;
  rippleTex.anisotropy = 4;
  rippleTex.userData.shared = true;
  rippleTex.needsUpdate = true;
  return rippleTex;
}

const WATER_VERT = /* glsl */ `
uniform mat4 uTextureMatrix;
varying vec4 vReflUv;
varying vec3 vWPos;
void main() {
  vec4 wp = modelMatrix * vec4(position, 1.0);
  vWPos = wp.xyz;
  vReflUv = uTextureMatrix * wp;
  gl_Position = projectionMatrix * viewMatrix * wp;
}
`;

const WATER_FRAG = /* glsl */ `
precision highp float;
uniform sampler2D tReflection;
uniform sampler2D tRipple;
uniform sampler2D tHeight;
uniform vec4 uHeightUv;
uniform float uHeightBase;
uniform float uWaterLevel;
uniform float uTime;
uniform vec3 uSunDir;
uniform vec3 uSunColor;
uniform vec3 uBodyColor;
uniform vec3 uWindDir;
varying vec4 vReflUv;
varying vec3 vWPos;
void main() {
  vec3 V = cameraPosition - vWPos;
  float dist = length(V);
  V /= dist;
  vec2 wind = uWindDir.xy;
  vec2 uv1 = vWPos.xz / 9.0 + wind * uTime * 0.016;
  vec2 uv2 = vWPos.xz / 3.1 + vec2(-wind.y, wind.x) * uTime * 0.011 + wind * uTime * 0.02;
  vec2 r1 = texture2D(tRipple, uv1).rg * 2.0 - 1.0;
  vec2 r2 = texture2D(tRipple, uv2).rg * 2.0 - 1.0;
  float calm = mix(1.0, 0.4, smoothstep(40.0, 260.0, dist));
  vec2 n2 = (r1 * 0.62 + r2 * 0.38) * (0.1 + 0.16 * uWindDir.z) * calm;
  vec3 N = normalize(vec3(n2.x, 1.0, n2.y));

  float bed = texture2D(tHeight, vWPos.xz * uHeightUv.xy + uHeightUv.zw).r + uHeightBase;
  float depth = max(uWaterLevel - bed, 0.0);

  float cosT = max(dot(N, V), 0.0);
  float fres = 0.02 + 0.98 * pow(1.0 - cosT, 5.0);

  vec4 ruv = vReflUv;
  ruv.xy += N.xz * 0.55 * ruv.w * clamp(8.0 / dist, 0.05, 1.0);
  vec3 refl = texture2DProj(tReflection, ruv).rgb;

  // sun glitter path (tight lobe broken up by the ripples)
  vec3 H = normalize(V + uSunDir);
  float nh = max(dot(N, H), 0.0);
  float glint = pow(nh, 1400.0) * 60.0 + pow(nh, 220.0) * 1.2;
  vec3 sun = uSunColor * min(glint, 40.0) * fres;

  // optical path through the water down to the bed and back
  float path = depth / max(V.y * 0.7 + 0.3, 0.3);
  float trans = exp(-path * 1.35);
  vec3 body = uBodyColor * (1.0 - exp(-path * 2.2));

  float shore = smoothstep(0.0, 0.05, depth);
  vec3 col = refl * fres + sun + body * (1.0 - fres);
  float alpha = 1.0 - (1.0 - fres) * trans;
  alpha *= shore;
  gl_FragColor = vec4(col * shore, alpha);
}
`;

export type RealisticWaterHandle = {
  mesh: THREE.Mesh;
  update(t: number): void;
  dispose(): void;
};

export function buildRealisticWater(
  ground: RealisticGroundData,
  sizeX: number,
  sizeZ: number,
  centerX: number,
  centerZ: number,
  bodyColor: [number, number, number] = [0.03, 0.052, 0.046],
): RealisticWaterHandle {
  const geo = new THREE.PlaneGeometry(sizeX, sizeZ, 1, 1);
  geo.rotateX(-Math.PI / 2);
  const rt = new THREE.WebGLRenderTarget(1024, 576, { type: THREE.HalfFloatType, depthBuffer: true });
  const textureMatrix = new THREE.Matrix4();
  const mat = new THREE.ShaderMaterial({
    vertexShader: WATER_VERT,
    fragmentShader: WATER_FRAG,
    uniforms: {
      tReflection: { value: rt.texture },
      tRipple: { value: getRippleNormalTexture() },
      tHeight: { value: ground.heightTex },
      uHeightUv: { value: ground.heightUv },
      uHeightBase: { value: ground.heightBase },
      uWaterLevel: { value: ground.waterLevel },
      uTextureMatrix: { value: textureMatrix },
      uTime: { value: 0 },
      uSunDir: { value: new THREE.Vector3(0.5, 0.6, 0.4) },
      uSunColor: { value: REALISTIC_SUN_COLOR.clone() },
      uBodyColor: { value: new THREE.Color(bodyColor[0], bodyColor[1], bodyColor[2]) },
      uWindDir: { value: new THREE.Vector3(0.8, 0.6, 0.5) },
    },
    transparent: true,
    depthWrite: true,
    blending: THREE.CustomBlending,
    blendSrc: THREE.OneFactor,
    blendDst: THREE.OneMinusSrcAlphaFactor,
    blendSrcAlpha: THREE.OneFactor,
    blendDstAlpha: THREE.OneMinusSrcAlphaFactor,
    fog: false,
    toneMapped: false,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.set(centerX, ground.waterLevel, centerZ);
  mesh.renderOrder = 5;
  mesh.userData.realisticWater = true;

  const virtualCamera = new THREE.PerspectiveCamera();
  const reflectorPlane = new THREE.Plane();
  const normal = new THREE.Vector3(0, 1, 0);
  const reflectorWorldPosition = new THREE.Vector3();
  const cameraWorldPosition = new THREE.Vector3();
  const rotationMatrix = new THREE.Matrix4();
  const lookAtPosition = new THREE.Vector3();
  const clipPlane = new THREE.Vector4();
  const view = new THREE.Vector3();
  const target = new THREE.Vector3();
  const q = new THREE.Vector4();
  const size = new THREE.Vector2();
  let frame = 0;

  const pass = (renderer: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.PerspectiveCamera): void => {
    let root: THREE.Object3D | null = mesh;
    while (root && root.parent) root = root.parent;
    if (root !== scene || !mesh.visible) return;
    reflectorWorldPosition.set(camera.position.x, ground.waterLevel, camera.position.z);
    cameraWorldPosition.setFromMatrixPosition(camera.matrixWorld);
    if (cameraWorldPosition.y <= ground.waterLevel + 0.02) return;
    // mirror image at half the frame rate: calm water hides it and it halves the scene cost
    frame++;
    if (frame % 2 === 1 && frame > 3) return;

    renderer.getDrawingBufferSize(size);
    const w = Math.min(1280, Math.max(256, Math.floor(size.x / 2)));
    const h = Math.min(720, Math.max(144, Math.floor(size.y / 2)));
    if (rt.width !== w || rt.height !== h) rt.setSize(w, h);

    rotationMatrix.extractRotation(camera.matrixWorld);
    view.subVectors(reflectorWorldPosition, cameraWorldPosition);
    view.reflect(normal).negate();
    view.add(reflectorWorldPosition);
    lookAtPosition.set(0, 0, -1).applyMatrix4(rotationMatrix).add(cameraWorldPosition);
    target.subVectors(reflectorWorldPosition, lookAtPosition);
    target.reflect(normal).negate();
    target.add(reflectorWorldPosition);
    virtualCamera.position.copy(view);
    virtualCamera.up.set(0, 1, 0).applyMatrix4(rotationMatrix).reflect(normal);
    virtualCamera.lookAt(target);
    virtualCamera.far = camera.far;
    virtualCamera.updateMatrixWorld();
    virtualCamera.projectionMatrix.copy(camera.projectionMatrix);

    textureMatrix.set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1);
    textureMatrix.multiply(virtualCamera.projectionMatrix);
    textureMatrix.multiply(virtualCamera.matrixWorldInverse);

    // oblique near plane so nothing below the surface leaks into the mirror image
    reflectorPlane.setFromNormalAndCoplanarPoint(normal, reflectorWorldPosition);
    reflectorPlane.applyMatrix4(virtualCamera.matrixWorldInverse);
    clipPlane.set(reflectorPlane.normal.x, reflectorPlane.normal.y, reflectorPlane.normal.z, reflectorPlane.constant);
    const pm = virtualCamera.projectionMatrix;
    q.x = (Math.sign(clipPlane.x) + pm.elements[8]) / pm.elements[0];
    q.y = (Math.sign(clipPlane.y) + pm.elements[9]) / pm.elements[5];
    q.z = -1.0;
    q.w = (1.0 + pm.elements[10]) / pm.elements[14];
    clipPlane.multiplyScalar(2.0 / clipPlane.dot(q));
    pm.elements[2] = clipPlane.x;
    pm.elements[6] = clipPlane.y;
    pm.elements[10] = clipPlane.z + 1.0 - 0.003;
    pm.elements[14] = clipPlane.w;

    const prevTarget = renderer.getRenderTarget();
    const prevShadowAuto = renderer.shadowMap.autoUpdate;
    mesh.visible = false;
    usePcfShadowType(renderer);
    renderer.shadowMap.autoUpdate = false;
    renderer.setRenderTarget(rt);
    renderer.clear();
    renderer.render(scene, virtualCamera);
    renderer.shadowMap.autoUpdate = prevShadowAuto;
    renderer.setRenderTarget(prevTarget);
    mesh.visible = true;
  };
  realisticPrePasses.add(pass);

  return {
    mesh,
    update(t: number) {
      mat.uniforms.uTime.value = t;
      (mat.uniforms.uSunDir.value as THREE.Vector3).copy(realisticView.sunDir);
      (mat.uniforms.uWindDir.value as THREE.Vector3).set(realisticView.windDir.x, realisticView.windDir.y, realisticView.wind);
    },
    dispose() {
      realisticPrePasses.delete(pass);
      geo.dispose();
      mat.dispose();
      rt.dispose();
    },
  };
}
