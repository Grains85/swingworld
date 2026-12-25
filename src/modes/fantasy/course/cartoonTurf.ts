// Turf for the drawn (Tecknat) look of the golf courses, with the tricks that make the pony
// paddock's grass look alive (modes/pony/Meadow.ts): colour that changes patch by patch in the
// pixel shader — sunlit yellow-green, cooler shade — over a grain of brush strokes at three scales,
// and real blades of grass in the foreground, moving in the wind.
import * as THREE from "three";
import type { CourseField } from "./courseTerrain";

let grainTexture: THREE.DataTexture | null = null;

/** Grain with overlapping tapered strokes, so the turf has direction even where there are no blades. */
function turfGrain(): THREE.DataTexture {
  if (grainTexture) return grainTexture;
  let seed = 739;
  const random = (): number => ((seed = (Math.imul(1664525, seed) + 1013904223) >>> 0) / 4294967296);
  const size = 512;
  const pixels = new Uint8Array(size * size * 4);
  for (let i = 0; i < pixels.length; i += 4) {
    const grain = 48 + random() * 206;
    pixels[i] = pixels[i + 1] = pixels[i + 2] = grain;
    pixels[i + 3] = 255;
  }
  for (let i = 0; i < 27000; i++) {
    const x = random() * size;
    const y = random() * size;
    const dx = random() * 6 - 3;
    const light = 80 + random() * 170;
    for (let k = 0; k < 6; k++) {
      const at = (((Math.floor(y + k) & 511) * size) + (Math.floor(x + (k * dx) / 6) & 511)) * 4;
      pixels[at] = pixels[at + 1] = pixels[at + 2] = light * (0.64 + 0.07 * k);
    }
  }
  const texture = new THREE.DataTexture(pixels, size, size);
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.magFilter = THREE.LinearFilter;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.generateMipmaps = true;
  texture.anisotropy = 4;
  texture.needsUpdate = true;
  grainTexture = texture;
  return texture;
}

/** What the pixel shader needs to cut the fairway and its first cut along a clean line (colours linear). */
export interface TurfEdge {
  fairwayDark: [number, number, number];
  fairwayLight: [number, number, number];
  semi: [number, number, number];
  /** sin and cos of the tee's heading: the mower's stripes run along the hole. */
  heading: [number, number];
  /** The putting green and its collar (colours linear), cut to the pixel like the fairway. */
  greenDark: [number, number, number];
  greenLight: [number, number, number];
  fringe: [number, number, number];
  /** Mown in stripes, or in squares of this size (m). */
  checker: number;
  /** The paddock's mottling and grain over the grass (the drawn look; a Block World's turf is flat). */
  mottle: boolean;
  /**
   * A world of blocks: the fairway and its first cut are laid block by block (this many metres a
   * block, on the world's grid), their edges in steps, and the mown squares lie on the same grid.
   */
  block?: number;
}

/**
 * Per-pixel life for the grass of the drawn terrain. The terrain's own colours come from its
 * vertices, 3 m apart — smooth and flat; this lays the paddock's mottling and grain over the grass
 * (sand, rock and shore are left as they are), and it draws the edge of the fairway and of the
 * first cut where they are, to the pixel: the terrain carries how far each vertex is outside the
 * fairway (`fwEdge`) and whether it is plain turf (`turfMask`).
 */
export function applyCartoonTurf(mat: THREE.MeshStandardMaterial, edge: TurfEdge): void {
  const grain = { value: turfGrain() };
  mat.customProgramCacheKey = () => `cartoon-turf-v4-${edge.mottle ? 1 : 0}-${edge.checker > 0 ? 1 : 0}-${edge.block ? 1 : 0}`;
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.turfGrain = grain;
    shader.uniforms.uFwDark = { value: new THREE.Vector3(...edge.fairwayDark) };
    shader.uniforms.uFwLight = { value: new THREE.Vector3(...edge.fairwayLight) };
    shader.uniforms.uSemi = { value: new THREE.Vector3(...edge.semi) };
    shader.uniforms.uGreenDark = { value: new THREE.Vector3(...edge.greenDark) };
    shader.uniforms.uGreenLight = { value: new THREE.Vector3(...edge.greenLight) };
    shader.uniforms.uFringe = { value: new THREE.Vector3(...edge.fringe) };
    shader.uniforms.uHeading = { value: new THREE.Vector2(...edge.heading) };
    shader.uniforms.uChecker = { value: edge.checker };
    shader.uniforms.uBlock = { value: edge.block ?? 0 };
    shader.vertexShader = "attribute float fwEdge;\nattribute float turfMask;\nattribute vec2 grEdge;\nvarying float vFwEdge;\nvarying float vTurfMask;\nvarying vec2 vGrEdge;\nvarying vec3 vTurfW;\n" + shader.vertexShader.replace(
      "#include <begin_vertex>",
      "#include <begin_vertex>\nvTurfW = (modelMatrix * vec4(position, 1.0)).xyz;\nvFwEdge = fwEdge;\nvTurfMask = turfMask;\nvGrEdge = grEdge;",
    );
    shader.fragmentShader = "varying float vFwEdge;\nvarying float vTurfMask;\nvarying vec2 vGrEdge;\nvarying vec3 vTurfW;\nuniform sampler2D turfGrain;\nuniform vec3 uGreenDark;\nuniform vec3 uGreenLight;\nuniform vec3 uFringe;\nuniform vec3 uFwDark;\nuniform vec3 uFwLight;\nuniform vec3 uSemi;\nuniform vec2 uHeading;\nuniform float uChecker;\nuniform float uBlock;\n" + shader.fragmentShader.replace(
      "#include <color_fragment>",
      /* glsl */ `#include <color_fragment>
      float inFairway = 0.0;
      float inGreenPx = 0.0;
      {
        vec2 p = vTurfW.xz;
        // the mown line, a pixel wide however far away it is
        float aa = clamp(fwidth(vFwEdge), 0.03, 2.0);
        float fwE = vFwEdge;
        float grE = vGrEdge.x;
        float alongC = p.x * uHeading.y - p.y * uHeading.x;
        float crossC = p.x * uHeading.x + p.y * uHeading.y;
        if (uBlock > 0.0) {
          // In a world of blocks a block is fairway or it is not: every pixel of a block asks how far
          // the block's middle is from the fairway edge (read off the slope of that distance here),
          // so the edge runs in steps along the grid instead of a curve drawn across the blocks.
          vec2 mid = (floor(p / uBlock) + 0.5) * uBlock;
          vec2 px = dFdx(p);
          vec2 py = dFdy(p);
          float det = px.x * py.y - px.y * py.x;
          if (abs(det) > 1e-10) {
            float ex = dFdx(vFwEdge);
            float ey = dFdy(vFwEdge);
            vec2 slope = clamp(vec2(ex * py.y - ey * px.y, ey * px.x - ex * py.x) / det, -1.5, 1.5);
            fwE += dot(slope, mid - p);
            float gx = dFdx(vGrEdge.x);
            float gy = dFdy(vGrEdge.x);
            grE += dot(clamp(vec2(gx * py.y - gy * px.y, gy * px.x - gx * py.x) / det, -1.5, 1.5), mid - p);
          }
          aa = 0.02;
          alongC = p.y;
          crossC = p.x;
        }
        float mask = smoothstep(0.35, 0.65, vTurfMask);
        inFairway = (1.0 - smoothstep(-aa, aa, fwE)) * mask;
        float inSemi = (1.0 - smoothstep(${SEMI_EDGE} - aa, ${SEMI_EDGE} + aa, fwE)) * mask;
        float stripe = uChecker > 0.0
          ? smoothstep(-0.18, 0.18, sin(crossC / uChecker * 3.14159) * sin(alongC / uChecker * 3.14159))
          : smoothstep(-0.15, 0.15, sin(alongC / 4.4 * 3.14159));
        // (far away the stripes melt into their mean: no shimmer)
        float sw = clamp(fwidth(alongC) / 4.4, 0.0, 1.0);
        stripe = mix(stripe, 0.5, smoothstep(0.35, 0.9, sw));
        vec3 c = diffuseColor.rgb;
        c = mix(c, uSemi, inSemi);
        c = mix(c, mix(uFwDark, uFwLight, stripe), inFairway);
        // the taller cut shades the edge of the lower one
        float lip = (1.0 - inFairway) * mask * exp(-pow(max(vFwEdge, 0.0) / 0.35, 2.0));
        lip = max(lip, 0.6 * mask * (1.0 - inSemi) * exp(-pow(max(vFwEdge - ${SEMI_EDGE}, 0.0) / 0.4, 2.0)));
        c *= 1.0 - 0.22 * lip * (1.0 - smoothstep(40.0, 160.0, distance(cameraPosition, vTurfW))) * (uBlock > 0.0 ? 0.0 : 1.0);
        // The putting green and its collar, cut to the pixel as well. (They were painted on the
        // terrain's vertices, three metres apart: a soft-edged patch with its stripes smeared, and in
        // a Block World a dark, speckled one that read as rough.) Fine stripes across the line of play;
        // in a Block World the green is laid block by block in two close shades.
        {
          float gaa = uBlock > 0.0 ? 0.02 : clamp(fwidth(vGrEdge.x), 0.02, 1.5);
          float gmask = smoothstep(0.35, 0.65, vGrEdge.y);
          float gstripe = smoothstep(-0.15, 0.15, sin(alongC / 1.9 * 3.14159));
          gstripe = mix(gstripe, 0.5, smoothstep(0.35, 0.9, clamp(fwidth(alongC) / 1.9, 0.0, 1.0)));
          float glift = 1.0;
          if (uBlock > 0.0) {
            // (two shades a step apart, and lighter than the fairway's squares: a smooth pale pad)
            vec2 cellId = floor(p / uBlock);
            gstripe = 0.6 + 0.3 * mod(cellId.x + cellId.y, 2.0);
            glift = 1.2;
          }
          float inFringe = (1.0 - smoothstep(1.7 - gaa, 1.7 + gaa, grE)) * gmask;
          inGreenPx = (1.0 - smoothstep(-gaa, gaa, grE)) * gmask;
          c = mix(c, uFringe, inFringe);
          c = mix(c, mix(uGreenDark, uGreenLight, gstripe) * glift, inGreenPx);
        }
        diffuseColor.rgb = c;
      }
      ${edge.mottle ? MOTTLE : ""}`,
    );
  };
}

const SEMI_EDGE = "8.0"; // courseFairway.ts SEMI_WIDTH

const MOTTLE = /* glsl */ `{
        vec2 p = vTurfW.xz;
        // grass is where the vertex colour is green
        float isGrass = max(inFairway, smoothstep(0.01, 0.07, vColor.g - max(vColor.r, vColor.b)));
        float broad = sin(p.x * 0.19 + sin(p.y * 0.27)) * cos(p.y * 0.23 + p.x * 0.09);
        float mottling = sin(p.x * 0.93 + p.y * 0.2) * sin(p.y * 0.81 + sin(p.x * 0.7));
        float fine = sin(p.y * 2.3 + p.x * 2.9);
        float sun = clamp(0.5 + 0.3 * broad + 0.16 * mottling + 0.06 * fine, 0.0, 1.0);
        vec3 tint = mix(vec3(0.72, 0.83, 0.74), vec3(1.24, 1.15, 0.74), sun);
        float grain = texture2D(turfGrain, p * 0.21).r;
        float patches = texture2D(turfGrain, p * 0.0095).r;
        float leaves = texture2D(turfGrain, p * 0.034).r;
        // strokes close up, cool shade in patches further out; the grain fades with distance so
        // the far hills do not shimmer
        float near = 1.0 - smoothstep(18.0, 70.0, distance(cameraPosition, vTurfW));
        tint *= mix(1.0, 0.55 + 0.82 * grain, near);
        tint *= mix(vec3(1.0), vec3(0.72, 0.86, 0.9), 0.55 * smoothstep(0.35, 0.76, patches * 0.68 + leaves * 0.32));
        // (a mown fairway is even: it takes two thirds of the wild grass's mottling; a green a tenth)
        // Long, soft pools of light break up the mowing pattern on open ground.
        float light = smoothstep(-0.65, 0.8, sin(p.x * .086 + p.y * .04) + .5 * cos(p.y * .13));
        diffuseColor.rgb *= mix(vec3(1.), mix(vec3(.59, .73, .86), vec3(1.03, .98, .87), light), isGrass * (1. - inGreenPx));
        diffuseColor.rgb *= mix(vec3(1.0), tint, isGrass * (1.0 - 0.32 * inFairway) * (1.0 - 0.9 * inGreenPx));
      }`;

/** Blades of grass around the ball: short on the fairway, long in the rough, none on sand or the green. */
export class CartoonBlades {
  readonly group = new THREE.Group();
  private readonly time = { value: 0 };
  private readonly material: THREE.MeshLambertMaterial;
  private mesh: THREE.Mesh | null = null;

  constructor() {
    this.material = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide });
    this.material.customProgramCacheKey = () => "cartoon-blades-v1";
    this.material.onBeforeCompile = (shader) => {
      shader.uniforms.windTime = this.time;
      shader.vertexShader = "uniform float windTime;\n" + shader.vertexShader.replace(
        "#include <begin_vertex>",
        /* glsl */ `vec3 transformed = position;
        // uv.y is 1 at the tip of a blade and uv.x its height: only the tip moves
        float bend = uv.y * uv.x;
        transformed.x += bend * (0.34 * sin(2.4 * position.x + position.z + windTime * 1.6) + 0.2 * sin(position.x + 3.1 * position.z + windTime * 2.7));
        transformed.z += bend * 0.18 * sin(1.7 * position.z + windTime * 2.1);`,
      );
    };
  }

  /** Grow the blades round (cx, cz); `heading` is the way the player looks. */
  rebuild(
    field: CourseField,
    cx: number,
    cz: number,
    heading: number,
    tints: { rough: readonly [number, number, number]; fairway: readonly [number, number, number] },
  ): void {
    this.clear();
    const R = 17;
    // the patch sits a little ahead of the ball: that is where the camera looks
    const ox = cx + Math.sin(heading) * 4;
    const oz = cz - Math.cos(heading) * 4;
    // heights and surfaces on a 1 m grid; every blade reads from it
    const N = R * 2 + 2;
    const heights = new Float32Array(N * N);
    const kinds = new Uint8Array(N * N);
    for (let j = 0; j < N; j++) {
      for (let i = 0; i < N; i++) {
        const x = ox - R - 1 + i;
        const z = oz - R - 1 + j;
        heights[j * N + i] = field.sampleHeight(x, z);
        const s = field.sampleSurface(x, z);
        kinds[j * N + i] = s === "rough" ? 2 : s === "fairway" || s === "semi" || s === "tee" || s === "fringe" ? 1 : 0;
      }
    }
    let seed = 20231 + Math.round(cx * 7 + cz * 13);
    const random = (): number => ((seed = (Math.imul(1664525, seed) + 1013904223) >>> 0) / 4294967296);
    const count = 70000;
    const positions = new Float32Array(count * 9);
    const colors = new Float32Array(count * 9);
    const uvs = new Float32Array(count * 6);
    const normals = new Float32Array(count * 9);
    let n = 0;
    for (let b = 0; b < count; b++) {
      // denser towards the middle
      const r = R * Math.pow(random(), 0.75);
      const a = random() * Math.PI * 2;
      const x = ox + Math.cos(a) * r;
      const z = oz + Math.sin(a) * r;
      const gx = x - (ox - R - 1);
      const gz = z - (oz - R - 1);
      const i0 = Math.floor(gx);
      const j0 = Math.floor(gz);
      const kind = kinds[Math.round(gz) * N + Math.round(gx)];
      if (kind === 0) continue;
      const fx = gx - i0;
      const fz = gz - j0;
      const h00 = heights[j0 * N + i0];
      const h10 = heights[j0 * N + i0 + 1];
      const h01 = heights[(j0 + 1) * N + i0];
      const h11 = heights[(j0 + 1) * N + i0 + 1];
      // (the Block World's ground is in steps: no blades across a step)
      if (Math.max(h00, h10, h01, h11) - Math.min(h00, h10, h01, h11) > 0.7) continue;
      const y = h00 + (h10 - h00) * fx + (h01 - h00) * fz + (h00 - h10 - h01 + h11) * fx * fz;
      const edge = 1 - Math.min(1, Math.max(0, (r - R * 0.62) / (R * 0.38)));
      const h = (kind === 2 ? 0.1 + random() * 0.16 : 0.035 + random() * 0.035) * (0.8 + 0.2 * Math.sin(x * 4 + z)) * edge;
      if (h < 0.01) continue;
      const w = (kind === 2 ? 0.012 : 0.008) + 0.014 * random();
      const shade = 0.7 + random() * 0.7;
      const tint = kind === 2 ? tints.rough : tints.fairway;
      const lean = (random() - 0.5) * h;
      const o = n * 9;
      positions[o] = x - w; positions[o + 1] = y; positions[o + 2] = z;
      positions[o + 3] = x + w; positions[o + 4] = y; positions[o + 5] = z;
      positions[o + 6] = x + lean; positions[o + 7] = y + h; positions[o + 8] = z + h * 0.26;
      // dark at the root, sunlit at the tip
      colors[o] = tint[0] * 0.5; colors[o + 1] = tint[1] * 0.55; colors[o + 2] = tint[2] * 0.5;
      colors[o + 3] = tint[0] * 0.5; colors[o + 4] = tint[1] * 0.55; colors[o + 5] = tint[2] * 0.5;
      colors[o + 6] = Math.min(1, tint[0] * shade * 1.5 + 0.05); colors[o + 7] = Math.min(1, tint[1] * shade * 1.3 + 0.04); colors[o + 8] = tint[2] * shade * 0.8;
      for (let k = 0; k < 3; k++) normals[o + k * 3 + 1] = 1;
      const u = n * 6;
      uvs[u] = h; uvs[u + 1] = 0; uvs[u + 2] = h; uvs[u + 3] = 0; uvs[u + 4] = h; uvs[u + 5] = 1;
      n++;
    }
    if (n === 0) return;
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.BufferAttribute(positions.subarray(0, n * 9), 3));
    geometry.setAttribute("color", new THREE.BufferAttribute(colors.subarray(0, n * 9), 3));
    geometry.setAttribute("normal", new THREE.BufferAttribute(normals.subarray(0, n * 9), 3));
    geometry.setAttribute("uv", new THREE.BufferAttribute(uvs.subarray(0, n * 6), 2));
    geometry.boundingSphere = new THREE.Sphere(new THREE.Vector3(ox, heights[Math.floor((N * N) / 2)], oz), R + 4);
    this.mesh = new THREE.Mesh(geometry, this.material);
    this.mesh.receiveShadow = true;
    this.group.add(this.mesh);
  }

  /** Number of blades standing (for tests and the performance read-out). */
  get blades(): number {
    return this.mesh ? this.mesh.geometry.getAttribute("position").count / 3 : 0;
  }

  update(t: number): void {
    this.time.value = t;
  }

  clear(): void {
    if (!this.mesh) return;
    this.group.remove(this.mesh);
    this.mesh.geometry.dispose();
    this.mesh = null;
  }

  dispose(): void {
    this.clear();
    this.material.dispose();
  }
}
