import * as THREE from "three";
import { EffectComposer } from "three/examples/jsm/postprocessing/EffectComposer.js";
import { OutputPass } from "three/examples/jsm/postprocessing/OutputPass.js";
import { RenderPass } from "three/examples/jsm/postprocessing/RenderPass.js";
import { ShaderPass } from "three/examples/jsm/postprocessing/ShaderPass.js";
import { UnrealBloomPass } from "three/examples/jsm/postprocessing/UnrealBloomPass.js";

export type AaaPostConfig = {
  bloomStrength: number;
  bloomRadius: number;
  bloomThreshold: number;
  vignetteStrength: number;
  contrast: number;
  saturation: number;
  warmHighlights: number;
  coolShadows: number;
  kidsGardenColors?: boolean;
  kidsToyColors?: boolean;
};

export const DEFAULT_POST_CONFIG: AaaPostConfig = {
  bloomStrength: 0.26,
  bloomRadius: 0.45,
  bloomThreshold: 0.9,
  vignetteStrength: 0.16,
  contrast: 1.04,
  saturation: 1.07,
  warmHighlights: 0.26,
  coolShadows: 0.2,
};

const CinematicGradeShader = {
  name: "CinematicGradeShader",
  uniforms: {
    tDiffuse: { value: null as THREE.Texture | null },
    uContrast: { value: DEFAULT_POST_CONFIG.contrast },
    uSaturation: { value: DEFAULT_POST_CONFIG.saturation },
    uVignette: { value: DEFAULT_POST_CONFIG.vignetteStrength },
    uWarmHighlights: { value: DEFAULT_POST_CONFIG.warmHighlights },
    uCoolShadows: { value: DEFAULT_POST_CONFIG.coolShadows },
    uMaxWhite: { value: 1 },
  },
  vertexShader: [
    "varying vec2 vUv;",
    "void main() {",
    "  vUv = uv;",
    "  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);",
    "}",
  ].join("\n"),
  fragmentShader: [
    "uniform sampler2D tDiffuse;",
    "uniform float uContrast;",
    "uniform float uSaturation;",
    "uniform float uVignette;",
    "uniform float uWarmHighlights;",
    "uniform float uCoolShadows;",
    "uniform float uMaxWhite;",
    "varying vec2 vUv;",
    "void main() {",
    "  vec4 texel = texture2D(tDiffuse, vUv);",
    "  vec3 c = texel.rgb;",
    "  c = clamp((c - 0.5) * uContrast + 0.5, 0.0, 1.0);",
    "  float luma = dot(c, vec3(0.2126, 0.7152, 0.0722));",
    "  c = mix(vec3(luma), c, uSaturation);",
    "  float hiMask = smoothstep(0.45, 0.95, luma) * uWarmHighlights;",
    "  float loMask = (1.0 - smoothstep(0.05, 0.55, luma)) * uCoolShadows;",
    "  c *= mix(vec3(1.0), vec3(1.045, 1.015, 0.955), hiMask);",
    "  c *= mix(vec3(1.0), vec3(0.955, 0.985, 1.045), loMask);",
    "  vec2 dist = (vUv - 0.5) * vec2(1.18, 1.0);",
    "  float vig = 1.0 - uVignette * smoothstep(0.36, 0.94, length(dist) * 1.25);",
    "  c *= vig;",
    "  gl_FragColor = vec4(clamp(c, 0.0, uMaxWhite), texel.a);",
    "}",
  ].join("\n"),
};

export type PostPipeline = {
  render: (scene: THREE.Scene, camera: THREE.Camera) => void;
  resize: (width: number, height: number) => void;
  dispose: () => void;
};

export function createPostPipeline(renderer: THREE.WebGLRenderer): PostPipeline | null {
  try {
    if (typeof renderer.getContext !== "function") return null;
    const gl = renderer.getContext();
    if (!gl) return null;

    const size = new THREE.Vector2();
    renderer.getSize(size);
    const width = Math.max(1, Math.floor(size.x || window.innerWidth || 1280));
    const height = Math.max(1, Math.floor(size.y || window.innerHeight || 720));
    const pixelRatio = renderer.getPixelRatio();

    const isWebGL2 = Boolean(renderer.capabilities?.isWebGL2);
    const rt = new THREE.WebGLRenderTarget(
      Math.max(1, Math.floor(width * pixelRatio)),
      Math.max(1, Math.floor(height * pixelRatio)),
      {
        type: THREE.HalfFloatType,
        samples: isWebGL2 ? 4 : 0,
      },
    );

    const composer = new EffectComposer(renderer, rt);
    // RenderPass and bloom stay on the multisampled scene buffer. OutputPass
    // writes a fullscreen quad, then grade goes to screen. Those two swaps
    // restore the pair every frame. The intermediate quad needs neither a
    // multisample resolve nor a depth attachment.
    composer.writeBuffer.samples = 0;
    composer.writeBuffer.depthBuffer = false;
    composer.setPixelRatio(pixelRatio);
    composer.setSize(width, height);

    const dummyScene = new THREE.Scene();
    const dummyCamera = new THREE.PerspectiveCamera();
    const renderPass = new RenderPass(dummyScene, dummyCamera);
    const bloomPass = new UnrealBloomPass(
      new THREE.Vector2(width, height),
      DEFAULT_POST_CONFIG.bloomStrength,
      DEFAULT_POST_CONFIG.bloomRadius,
      DEFAULT_POST_CONFIG.bloomThreshold,
    );
    const outputPass = new OutputPass();
    const gradePass = new ShaderPass(CinematicGradeShader);

    composer.addPass(renderPass);
    composer.addPass(bloomPass);
    composer.addPass(outputPass);
    composer.addPass(gradePass);

    let lastConfig: AaaPostConfig | null = null;

    return {
      render(scene: THREE.Scene, camera: THREE.Camera) {
        renderPass.scene = scene;
        renderPass.camera = camera;

        const cfg = (scene.userData?.__aaaPost as AaaPostConfig | undefined) ?? DEFAULT_POST_CONFIG;
        if (cfg !== lastConfig) {
          bloomPass.strength = cfg.bloomStrength;
          bloomPass.radius = cfg.bloomRadius;
          bloomPass.threshold = cfg.bloomThreshold;
          gradePass.uniforms.uContrast.value = cfg.contrast;
          gradePass.uniforms.uSaturation.value = cfg.saturation;
          gradePass.uniforms.uVignette.value = cfg.vignetteStrength;
          gradePass.uniforms.uWarmHighlights.value = cfg.warmHighlights;
          gradePass.uniforms.uCoolShadows.value = cfg.coolShadows;
          lastConfig = cfg;
        }

        gradePass.uniforms.uMaxWhite.value = cfg.kidsToyColors ? 240 / 255 : 1;
        if (cfg.kidsGardenColors) {
          const mapping = renderer.toneMapping;
          renderer.toneMapping = THREE.NoToneMapping;
          try { composer.render(); }
          finally { renderer.toneMapping = mapping; }
        } else {
          composer.render();
        }
      },
      resize(w: number, h: number) {
        const rw = Math.max(1, Math.floor(w));
        const rh = Math.max(1, Math.floor(h));
        composer.setPixelRatio(renderer.getPixelRatio());
        composer.setSize(rw, rh);
        bloomPass.setSize(rw, rh);
      },
      dispose() {
        bloomPass.dispose();
        gradePass.dispose();
        outputPass.dispose();
        composer.dispose();
        rt.dispose();
      },
    };
  } catch {
    return null;
  }
}
