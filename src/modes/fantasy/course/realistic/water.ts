import * as THREE from "three";
import type { RealisticGroundData } from "./groundData";
import { realisticPrePasses } from "./renderPipeline";
import { REALISTIC_SUN_COLOR } from "./sky";
import { REALISTIC_SKY } from "./assetManifest";
import { realisticView, usePcfShadowType } from "./viewState";

// ============================================================================
// Physical lake water for the Realistic renderer.
//  - real-time planar reflection (mirrored camera, oblique clip plane)
//  - Schlick Fresnel, dual-layer scrolling ripple normals, sun glitter path
//  - depth based absorption from the ground height map: clear shallows over the
//    stony bed -> dark, humic Nordic lake water in the deep, soft shore contact
//  - a living waterline: the edge breathes in and out and leaves lacy foam; on
//    the sea (uSurf = 1) swell rolls in and breaks into foam lines over the shallows
//  - Fresnel and sun glitter that hold up in a low sun: wave slopes keep distant
//    water from turning into a perfect mirror, and the glitter path widens away
//    from the eye instead of thinning out
// ============================================================================

/** Layer used by objects that are skipped in the mirrored reflection pass (3D grass). */
export const REALISTIC_NO_REFLECT_LAYER = 2;

let rippleTex: THREE.DataTexture | null = null;

function getRippleNormalTexture(): THREE.DataTexture {
  if (rippleTex) return rippleTex;
  // One tile covers three times the water it used to (its waves are as long as they were: there
  // are three times as many across it). A tile nine metres across came round again nine times in
  // the width of a pond, and the sun's glitter drew that repeat on the water as a net of diamonds.
  const n = 512;
  const waves: { kx: number; ky: number; a: number; ph: number }[] = [];
  let s = 90210;
  const rnd = (): number => {
    s = (s * 16807) % 2147483647;
    return s / 2147483647;
  };
  for (let i = 0; i < 110; i++) {
    const kx = Math.round((rnd() - 0.5) * 78);
    const ky = Math.round((rnd() - 0.5) * 78);
    const k = Math.hypot(kx, ky);
    if (k < 4.5) continue;
    waves.push({ kx, ky, a: 1 / Math.pow(k, 1.35), ph: rnd() * Math.PI * 2 });
  }
  const gx = new Float32Array(n * n);
  const gy = new Float32Array(n * n);
  // cos(A(x) + B(y)) from one table along each axis, so a wave costs two multiplies a texel
  const cA = new Float32Array(n);
  const sA = new Float32Array(n);
  const cB = new Float32Array(n);
  const sB = new Float32Array(n);
  for (const w of waves) {
    for (let x = 0; x < n; x++) {
      const a = (Math.PI * 2 * w.kx * x) / n;
      cA[x] = Math.cos(a);
      sA[x] = Math.sin(a);
    }
    for (let y = 0; y < n; y++) {
      const b = (Math.PI * 2 * w.ky * y) / n + w.ph;
      cB[y] = Math.cos(b) * w.a;
      sB[y] = Math.sin(b) * w.a;
    }
    for (let y = 0; y < n; y++) {
      const cb = cB[y];
      const sb = sB[y];
      const o = y * n;
      for (let x = 0; x < n; x++) {
        const c = cA[x] * cb - sA[x] * sb;
        gx[o + x] += c * w.kx;
        gy[o + x] += c * w.ky;
      }
    }
  }
  let max = 1e-6;
  for (let i = 0; i < n * n; i++) max = Math.max(max, Math.abs(gx[i]), Math.abs(gy[i]));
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
uniform vec3 uSkyLight;
uniform float uSurf;
varying vec4 vReflUv;
varying vec3 vWPos;
void main() {
  vec3 V = cameraPosition - vWPos;
  float dist = length(V);
  V /= dist;
  vec2 wind = uWindDir.xy;
  vec2 uv1 = vWPos.xz / 27.0 + wind * uTime * 0.00533;
  // (the second layer runs on axes turned from the first's and at a scale that shares nothing with
  // it: two copies of one tile laid square on each other showed, from above, as a woven grid)
  vec2 turned = mat2(0.8253, -0.5646, 0.5646, 0.8253) * vWPos.xz;
  vec2 uv2 = turned / 10.11 + vec2(-wind.y, wind.x) * uTime * 0.00367 + wind * uTime * 0.00667;
  vec2 r1 = texture2D(tRipple, uv1).rg * 2.0 - 1.0;
  vec2 r2raw = texture2D(tRipple, uv2).rg * 2.0 - 1.0;
  vec2 r2 = mat2(0.8253, 0.5646, -0.5646, 0.8253) * r2raw;
  float far = smoothstep(40.0, 260.0, dist);
  float calm = mix(1.0, 0.4, far);
  // open sea: long swell under the ripples
  vec2 r0 = texture2D(tRipple, vWPos.xz / 129.0 + wind * uTime * 0.002).rg * 2.0 - 1.0;
  // the ripples come in patches (cat's paws), and a pixel that covers a good part of a tile shows its mean
  float pxW = max(length(dFdx(vWPos.xz)), length(dFdy(vWPos.xz)));
  float patchy = 0.55 + 0.9 * abs(texture2D(tRipple, turned / 213.0 - wind * uTime * 0.00133).r * 2.0 - 1.0);
  // 3rd high-frequency capillary ripple layer for crisp close-up water texture even in calm air
  vec2 uv3 = vWPos.xz / 3.85 - wind * uTime * 0.011 + vec2(wind.y, -wind.x) * uTime * 0.007;
  vec2 r3 = texture2D(tRipple, uv3).rg * 2.0 - 1.0;
  float breeze = 0.16 + 0.18 * uWindDir.z;
  vec2 n2 = (
    r1 * 0.54 * (1.0 - smoothstep(0.45, 2.2, pxW)) +
    r2 * 0.34 * (1.0 - smoothstep(0.17, 0.8, pxW)) +
    r3 * 0.24 * (1.0 - smoothstep(0.055, 0.26, pxW))
  ) * breeze * calm * patchy;
  n2 += r0 * (0.12 * uSurf) * mix(1.0, 0.55, far);
  vec3 N = normalize(vec3(n2.x, 1.0, n2.y));

  vec2 bedUv = vWPos.xz * uHeightUv.xy + uHeightUv.zw;
  float bed = texture2D(tHeight, bedUv).r + uHeightBase;
  float depth = max(uWaterLevel - bed, 0.0);
  // (past the edge of the hole's own ground there is no bed to read: the sea is deep there, and the
  // waterline does not draw itself along the edge of the map)
  float inMap = smoothstep(0.0, 0.012, min(min(bedUv.x, 1.0 - bedUv.x), min(bedUv.y, 1.0 - bedUv.y)));
  depth = mix(max(depth, 9.0), depth, inMap);

  float cosT = max(dot(N, V), 0.0);
  float fres = 0.02 + 0.98 * pow(1.0 - cosT, 5.0);
  // Far away each pixel holds many wave facets, most of them tilted towards the eye: the average
  // Fresnel of a ruffled surface never reaches the 100 % of a flat mirror. Without this the water
  // near the horizon is a strip of pure sky, and in a low sun a strip of pure glare.
  float fresCap = mix(1.0, mix(0.72, 0.56, uSurf), far * (0.5 + 0.5 * uWindDir.z));
  fres = min(fres, fresCap);

  vec4 ruv = vReflUv;
  ruv.xy += N.xz * 0.55 * ruv.w * clamp(8.0 / dist, 0.05, 1.0);
  vec3 refl = texture2DProj(tReflection, ruv).rgb;

  // sun glitter path (tight lobe broken up by the ripples)
  vec3 H = normalize(V + uSunDir);
  float nh = max(dot(N, H), 0.0);
  // near the eye single facets flash; further out thousands of them merge into a broad, softer road of light
  float glint = pow(nh, mix(1200.0, 360.0, far)) * mix(72.0, 20.0, far) + pow(nh, mix(180.0, 60.0, far)) * mix(1.6, 2.6, far);
  vec3 sun = uSunColor * min(glint, 48.0) * max(fres, 0.08);

  // optical path through the water down to the bed and back: warm translucent shallows -> rich deep tint
  float path = depth / max(V.y * 0.7 + 0.3, 0.3);
  float trans = exp(-path * 1.25);
  vec3 shallowTint = uBodyColor * vec3(1.35, 1.55, 1.25) + vec3(0.012, 0.022, 0.014);
  vec3 body = mix(shallowTint, uBodyColor, smoothstep(0.15, 2.2, depth)) * (1.0 - exp(-path * 2.1));

  // ---- the waterline ----
  float shoreN = texture2D(tRipple, vWPos.xz / 18.3 + wind * uTime * 0.00267).r;
  // the edge runs up the shore and falls back (slow on the sea, a quick lap on a lake)
  float swash = 0.5 + 0.5 * sin(uTime * mix(1.1, 0.6, uSurf) + shoreN * 5.0 + vWPos.x * 0.06 + vWPos.z * 0.045);
  float zone = mix(0.12, 0.55, uSurf) * (0.45 + 0.55 * swash);
  float edge = 1.0 - smoothstep(0.0, zone, depth);
  float lace = texture2D(tRipple, vWPos.xz / 5.7 + wind * uTime * 0.00833).g * 0.6 + texture2D(tRipple, vWPos.xz / 2.01 - wind * uTime * 0.006).r * 0.4;
  float foam = edge * smoothstep(0.32, 0.60, lace + edge * 0.52) * mix(0.46, 0.98, uSurf);
  // breakers: crests roll in over the shallows and tip into foam before they reach the shore
  float crestPhase = depth * 2.4 + uTime * 0.45 + shoreN * 3.0;
  float crest = pow(max(0.0, sin(crestPhase)), 7.0);
  foam += crest * smoothstep(2.6, 0.7, depth) * smoothstep(0.08, 0.45, depth) * smoothstep(0.3, 0.58, lace) * 0.85 * uSurf;
  foam = clamp(foam, 0.0, 1.0);
  // foam is a white diffuser lit by the sun and the sky
  vec3 foamCol = (uSunColor * max(uSunDir.y, 0.08) + uSkyLight) * (0.8 * 0.3183);

  float shore = smoothstep(0.0, 0.05, depth);
  vec3 col = refl * fres + sun + body * (1.0 - fres);
  float alpha = 1.0 - (1.0 - fres) * trans;
  col = mix(col, foamCol, foam);
  alpha = max(alpha, foam);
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
  /** 0 = still lake, 1 = open sea (swell, surf and foam lines over the shallows) */
  surf = 0,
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
      uSkyLight: { value: new THREE.Vector3(REALISTIC_SKY.skyIrradiance[0], REALISTIC_SKY.skyIrradiance[1], REALISTIC_SKY.skyIrradiance[2]).multiplyScalar(REALISTIC_SKY.fillGain) },
      uSurf: { value: surf },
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
      // (the sun and the light of whichever sky is up)
      (mat.uniforms.uSunColor.value as THREE.Color).copy(realisticView.sunColor);
      (mat.uniforms.uSkyLight.value as THREE.Vector3).copy(realisticView.skyLight);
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
