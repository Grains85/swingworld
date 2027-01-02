import * as THREE from "three";
import { realisticView } from "./viewState";
import { TERRAIN_LAYERS, TERRAIN_LAYER_MEAN } from "./assetManifest";
import type { RealisticGroundData } from "./groundData";
import type { RealisticBiomeProfile } from "./biomeProfiles";
import { getGroundNoiseTexture, GROUND_NOISE_TEX_GLSL } from "./groundNoise";
import { getTerrainLayerTextures } from "./terrainTextures";

// ============================================================================
// Multi-layer photo-PBR terrain splatting for the Realistic renderer.
// Seven scanned materials are blended per pixel from continuous surface fields:
// mown fairway / fringe / green / tee, first cut, leafy rough, dry fescue,
// autumn forest floor, bunker sand, wet shoreline pebbles and dark lake mud.
// ============================================================================

export const GROUND_NOISE_GLSL = /* glsl */ `
float gHash(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}
float gNoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(gHash(i), gHash(i + vec2(1.0, 0.0)), u.x), mix(gHash(i + vec2(0.0, 1.0)), gHash(i + vec2(1.0, 1.0)), u.x), u.y);
}
float gFbm(vec2 p) {
  return gNoise(p) * 0.55 + gNoise(p * 2.13 + 17.3) * 0.3 + gNoise(p * 4.37 + 5.1) * 0.15;
}
`;

const FRAG_PARS = /* glsl */ `
uniform sampler2D tSplatA;
uniform sampler2D tSplatB;
uniform highp sampler2DArray tLayerAlbedo;
uniform highp sampler2DArray tLayerNR;
uniform highp sampler2DArray tLayerAOH;
uniform vec4 uGroundRect;
uniform float uWaterLevel;
uniform float uHasWater;
uniform float uFringeNorm;
uniform float uAutumn;
uniform vec2 uStripeDir;
uniform vec3 uLayerMean[7];
uniform float uLayerTile[7];
uniform vec3 uFairwayColor;
uniform vec3 uGreenColor;
uniform vec3 uRoughColor;
uniform vec3 uFescueTint;
uniform vec3 uSandColor;
uniform float uRetintStrength;
uniform float uFescueBoost;
uniform float uSculptedLips;
#ifdef REALISTIC_LIP
varying vec2 vLip;
#endif
varying vec3 vTerrainWPos;
varying vec3 vTerrainWNormal;
${GROUND_NOISE_TEX_GLSL}
// Fine grain without a texture: value noise on a hashed grid (the shared ground noise is smooth at
// every scale; this is what gives un-mown ground its speckle).
float terrHash(vec2 p) {
  vec3 q = fract(vec3(p.xyx) * 0.1031);
  q += dot(q, q.yzx + 33.33);
  return fract((q.x + q.y) * q.z);
}
float terrGrain(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(terrHash(i), terrHash(i + vec2(1.0, 0.0)), f.x), mix(terrHash(i + vec2(0.0, 1.0)), terrHash(i + vec2(1.0, 1.0)), f.x), f.y);
}
vec3 terrainRetint(vec3 tex, vec3 mean, vec3 target, float keepHue) {
  float l = dot(tex, vec3(0.3, 0.59, 0.11));
  float lm = dot(mean, vec3(0.3, 0.59, 0.11));
  vec3 ratio = mix(vec3(l / lm), tex / mean, keepHue);
  return target * ratio;
}
// Stochastic tiling (after Inigo Quilez, "texture repetition"): a low frequency noise picks two of
// eight random tile offsets and cross-fades them, so a scan never lines up into a visible grid.
void terrainStoch(vec2 wxz, float tile, float seed, out vec2 offA, out vec2 offB, out float f) {
  float idx = gTex(wxz / (tile * 4.7) + seed).a * 8.0;
  float i = floor(idx);
  f = fract(idx);
  offA = sin(vec2(3.0, 7.0) * i);
  offB = sin(vec2(3.0, 7.0) * (i + 1.0));
}
`;

const FRAG_MAP = /* glsl */ `
  vec3 terrN = normalize(vTerrainWNormal);
  vec2 wxz = vTerrainWPos.xz;
  float camDist = length(vViewPosition);
  // How steeply the eye looks down on this ground (0 from a tee, 1 from the flyover). Looking down
  // into a sward one sees into it: lit blade sides and green right to the ground, where the low view
  // across it shows the tips and the shade between them.
  float lookDown = smoothstep(0.14, 0.55, (cameraPosition.y - vTerrainWPos.y) / max(camDist, 1.0));
  vec2 suv = (wxz - uGroundRect.xy) * uGroundRect.zw;
  vec4 splA = texture2D(tSplatA, suv);
  vec4 splB = texture2D(tSplatB, suv);
  float nLow = gTex(wxz * 0.17).r;
  float nMid = gTex(wxz * 1.1 + 31.7).g;
  float nHi = gTex(wxz * 7.0 + 3.3).b;
  float nMacro = gTex(wxz * 0.031 + 11.0).b;

  // ---- surface classification from continuous fields (crisp, organically broken edges) ----
  // (a mower follows its line: long slow bends, not a torn edge; and the line is never drawn finer
  //  than a pixel, or it breaks up into steps down the fairway)
  float fwSd = splA.r + (nLow - 0.5) * 1.1 + (nMid - 0.5) * 0.14 + (nHi - 0.5) * 0.05;
  float fwAa = clamp(0.75 * length(vec2(dFdx(splA.r), dFdy(splA.r))), 0.045, 1.2);
  float wFair = 1.0 - smoothstep(-fwAa, fwAa, fwSd);
  float semiSd = fwSd - 8.0 - (nLow - 0.5) * 1.2; // the first cut is 8 m wide (courseFairway.ts SEMI_WIDTH)
  float wSemi = 1.0 - smoothstep(-max(0.07, fwAa), max(0.07, fwAa), semiSd);
  // metres outside the putting surface (the fringe is 2.3 m wide)
  float greenM = (splA.g - 1.0) * 2.3 / uFringeNorm + (nMid - 0.5) * 0.06;
  float grAa = clamp(0.75 * length(vec2(dFdx(splA.g), dFdy(splA.g))) * 2.3 / uFringeNorm, 0.035, 1.0);
  float wGreen = 1.0 - smoothstep(-grAa, grAa, greenM);
  float wFringe = 1.0 - smoothstep(2.3 - grAa, 2.3 + grAa, greenM);
  float wTee = 1.0 - smoothstep(-0.05, 0.05, splA.a);
  // grass tufts overhang the bunker lip in ~0.4 m scallops; with sculpted lip geometry the sand runs
  // evenly up to (and under) the lip, which supplies the scallops itself
  float bN = splA.b + ((nMid - 0.5) * 0.07 + (nHi - 0.5) * 0.025 + (gTex(wxz * 2.7 + 9.1).r - 0.5) * 0.045) * (1.0 - 0.95 * uSculptedLips);
  #ifdef REALISTIC_LIP
    // this is the lip ribbon itself: always turf, never sand
    bN = 9.0;
  #endif
  float wSand = 1.0 - smoothstep(0.975, 0.995, bN);
  // The sand face climbs steeply to the turf lip and the turf rolls over it: tilt the shading normal
  // towards the middle of the bunker there, so the sun models the edge as a real step.
  vec3 lipTilt = vec3(0.0);
  if (bN > 0.7 && bN < 1.08) {
    vec2 le = uGroundRect.zw * 0.7;
    vec2 bGrad = vec2(
      texture2D(tSplatA, suv + vec2(le.x, 0.0)).b - texture2D(tSplatA, suv - vec2(le.x, 0.0)).b,
      texture2D(tSplatA, suv + vec2(0.0, le.y)).b - texture2D(tSplatA, suv - vec2(0.0, le.y)).b);
    vec2 lipOut = bGrad / max(length(bGrad), 1e-5);
    float lipFace = smoothstep(0.76, 0.97, bN) * wSand * (1.0 - 0.45 * uSculptedLips) + (1.0 - wSand) * (1.0 - smoothstep(1.0, 1.07, bN)) * 0.45 * (1.0 - uSculptedLips);
    lipTilt = vec3(-lipOut.x, 0.0, -lipOut.y) * (1.3 * lipFace);
  }
  float mown = max(max(wFair, wFringe), max(wGreen, wTee));
  float hWater = vTerrainWPos.y - uWaterLevel;
  // shore, mud and wetness only belong to the carved lake basin, not to every dip below its level
  float hasW = uHasWater * (1.0 - smoothstep(1.32, 1.5, splB.g));
  float wPeb = hasW * (1.0 - smoothstep(0.12, 0.85, hWater + (nMid - 0.5) * 0.5 + (nHi - 0.5) * 0.12));
  float wMud = hasW * (1.0 - smoothstep(-0.9, -0.2, hWater + (nMid - 0.5) * 0.35));
  float forest = splB.r;
  float wFor = smoothstep(0.4, 0.9, forest + (nMid - 0.5) * 0.6 + (nHi - 0.5) * 0.2) * mix(0.26, 0.62, uAutumn);
  float wFes = clamp(smoothstep(12.0, 22.0, fwSd + (nLow - 0.5) * 9.0) * smoothstep(0.5 - uFescueBoost * 0.35, 0.68 - uFescueBoost * 0.2, gTex(wxz * 0.09 + 77.0).a) * (0.6 + uFescueBoost * 0.38), 0.0, 0.92);

  #ifdef REALISTIC_LIP
    // the sod of the lip is living grass whatever lies around it (dune fescue, forest litter, shore)
    // ... until it goes down into the ground, whose cover it takes on there
    float lipOut = 1.0 - vLip.y;
    wFes *= lipOut; wFor *= lipOut; wPeb *= lipOut; wMud *= lipOut;
  #endif
  float lw[7];
  lw[1] = (1.0 - wFes) * (1.0 - wFor);
  lw[2] = wFes * (1.0 - wFor);
  lw[3] = wFor;
  lw[0] = mown;
  float keep = 1.0 - mown;
  lw[1] *= keep; lw[2] *= keep; lw[3] *= keep;
  keep = 1.0 - wSand;
  lw[0] *= keep; lw[1] *= keep; lw[2] *= keep; lw[3] *= keep;
  lw[4] = wSand;
  keep = 1.0 - wPeb;
  lw[0] *= keep; lw[1] *= keep; lw[2] *= keep; lw[3] *= keep; lw[4] *= keep;
  lw[5] = wPeb;
  keep = 1.0 - wMud;
  lw[0] *= keep; lw[1] *= keep; lw[2] *= keep; lw[3] *= keep; lw[4] *= keep; lw[5] *= keep;
  lw[6] = wMud;

  // ---- mowing pattern ----
  float stripeC = dot(wxz, uStripeDir);
  float stripePx = length(vec2(dFdx(stripeC), dFdy(stripeC)));
  float stripeFair = smoothstep(-1.0, 1.0, sin(stripeC * 1.122) / max(0.16, stripePx * 0.9)) * 2.0 - 1.0; // ~2.8 m bands (a fairway five-plex)
  float stripeTee = smoothstep(-1.0, 1.0, sin(stripeC * 2.62) / max(0.2, stripePx * 2.0)) * 2.0 - 1.0;    // ~1.2 m bands
  // The last thing cut on a fairway is a pass round its edge: the bands end against it, not in the
  // rough, the bunkers' collars or the fringe. And they grow fainter on the apron in front of the
  // green, so that the putting surface is the picture there.
  float passM = min(-fwSd, greenM - 2.3);
  float wPass = 1.0 - smoothstep(2.0 - max(0.06, fwAa), 2.0 + max(0.06, fwAa), passM);
  stripeFair *= (1.0 - wPass) * mix(0.6, 1.0, smoothstep(3.0, 13.0, greenM));
  // A green is cut twice, on the two diagonals of the line of play: a fine diamond, quieter than the
  // fairway's bands and never at odds with them (both ran the same way in different widths). Round
  // its edge too runs a last pass, and the fringe has no bands at all.
  vec2 gDirA = vec2(uStripeDir.x - uStripeDir.y, uStripeDir.x + uStripeDir.y) * 0.70711;
  vec2 gDirB = vec2(-gDirA.y, gDirA.x);
  float gIn = smoothstep(0.9, 1.0 + grAa, -greenM);
  float gSoft = max(0.2, stripePx * 1.9);
  float layGA = (smoothstep(-1.0, 1.0, sin(dot(wxz, gDirA) * 2.244) / gSoft) * 2.0 - 1.0) * gIn;
  float layGB = (smoothstep(-1.0, 1.0, sin(dot(wxz, gDirB) * 2.244) / gSoft) * 2.0 - 1.0) * gIn;
  // Stripes are a light effect, not paint: the mower lays the blades over, alternately along and
  // against its line of travel. Blades laid away from the eye show their long glossy side (lighter,
  // smoother); blades laid towards it show tips and the shadow between them (darker, rougher).
  vec2 mowDir = vec2(-uStripeDir.y, uStripeDir.x);
  // which way, and how firmly, the blades are laid here
  vec2 mowTilt = mowDir * mix(stripeFair * (1.0 - wFringe), stripeTee, wTee);
  mowTilt = mix(mowTilt, (gDirA * layGB + gDirB * layGA) * 0.5, wGreen);
  vec2 toCamXZ = cameraPosition.xz - wxz;
  float mowAway = -dot(toCamXZ / max(length(toCamXZ), 1e-3), mowTilt);

  // ---- sample the active layers ----
  vec3 tAlb = vec3(0.0);
  vec2 tNrm = vec2(0.0);
  float tRough = 0.0;
  float tAo = 0.0;
  float farMix = smoothstep(14.0, 70.0, camDist) * 0.5;
#ifdef RANGE_TURF
  // At grazing angles a pixel may span metres along the shot line.
  // Limit filtering work without changing shared course textures. Use
  // explicit gradients outside the nonuniform layer branches.
  vec2 groundDx = dFdx(wxz), groundDy = dFdy(wxz);
  float span = length(groundDy) / max(length(groundDx), 1e-6);
  vec2 colorDx = groundDx * max(1.0, span * 0.25);
  vec2 detailDx = groundDx * max(1.0, span * 0.5);
#endif
  for (int i = 0; i < 7; i++) {
    float w = lw[i];
    if (w < 0.004) continue;
    float tile = uLayerTile[i];
    if (i == 0) tile *= mix(1.0, 0.62, max(wGreen, wTee));
    vec2 uv = wxz / tile;
#ifdef RANGE_TURF
    vec2 ddx = colorDx / tile;
    vec2 ddy = groundDy / tile;
#else
    vec2 ddx = dFdx(uv);
    vec2 ddy = dFdy(uv);
#endif
    float fl = float(i);
    vec2 offA, offB;
    float sf;
    terrainStoch(wxz, tile, fl * 13.7, offA, offB, sf);
    // Un-mown ground keeps its grain farther out: its colour is read one step sharper than the
    // pixel's footprint asks for (the wild layers are busy enough to hide the extra sparkle, and
    // without it a slope seen from a height smears into streaks).
    float crisp = (i >= 1 && i <= 3) ? 0.55 : 1.0;
    vec3 alb = textureGrad(tLayerAlbedo, vec3(uv + offA, fl), ddx * crisp, ddy * crisp).rgb;
    float sBlend = 0.0;
    if (camDist < 170.0) {
      vec3 albB = textureGrad(tLayerAlbedo, vec3(uv + offB, fl), ddx * crisp, ddy * crisp).rgb;
      sBlend = smoothstep(0.2, 0.8, sf - 0.1 * ((alb.r + alb.g + alb.b) - (albB.r + albB.g + albB.b)));
      sBlend *= 1.0 - smoothstep(120.0, 170.0, camDist);
      alb = mix(alb, albB, sBlend);
    }
    vec2 uv2 = mat2(0.7986, -0.6018, 0.6018, 0.7986) * uv * 0.37 + 0.37;
    if (farMix > 0.01) {
      vec3 alb2 = textureGrad(tLayerAlbedo, vec3(uv2, fl), ddx * 0.37, ddy * 0.37).rgb;
      alb = mix(alb, alb2, farMix);
    }
#ifdef RANGE_TURF
    ddx = detailDx / tile;
#endif
    vec3 nr = textureGrad(tLayerNR, vec3(uv + offA, fl), ddx, ddy).rgb;
    vec2 aoh = textureGrad(tLayerAOH, vec3(uv + offA, fl), ddx, ddy).rg;
    if (sBlend > 0.003) {
      nr = mix(nr, textureGrad(tLayerNR, vec3(uv + offB, fl), ddx, ddy).rgb, sBlend);
      aoh = mix(aoh, textureGrad(tLayerAOH, vec3(uv + offB, fl), ddx, ddy).rg, sBlend);
    }
    vec3 mean = uLayerMean[i];
    float nScale = 1.0;
    if (i == 0) {
      // mown turf: fairway / fringe / green / tee driven by course biome + season
      vec3 fwAutumn = uFairwayColor * vec3(1.12, 0.95, 0.92);
      vec3 target = mix(uFairwayColor, fwAutumn, uAutumn);
      // the fringe is cut a little higher than the fairway and the green: a shade deeper than either,
      // a quiet frame round the putting surface
      vec3 fringeCol = mix(uFairwayColor, uGreenColor, 0.4) * vec3(0.8, 0.87, 0.82);
      target = mix(target, fringeCol, wFringe);
      target = mix(target, uGreenColor * mix(vec3(1.0), vec3(1.1, 1.05, 1.16), 1.0 - uAutumn), wGreen);
      target = mix(target, mix(uFairwayColor, uGreenColor, 0.38), wTee);
      // (seen low along the cut the two lays differ most: from behind the ball a fairway's stripes are
      //  bold bands of light and dark; from high above they are the faint ones they were)
      target *= 1.0 + mix(0.16, 0.065, lookDown) * mowAway;
      target *= vec3(1.0 + (nMacro - 0.5) * 0.24, 1.0 + (nMacro - 0.5) * 0.12, 1.0);
      // Realistic Summer: deep, vivid emerald mown turf with bolder stripes, instead of the pale
      // yellow-lime that a projector washes out to chalk
      float summer = 1.0 - uAutumn;
      target *= mix(vec3(1.0), vec3(0.7, 0.97, 0.6), summer);
      target *= 1.0 + summer * mix(0.09, 0.035, lookDown) * mowAway;
      alb = terrainRetint(alb, mean, target, mix(uRetintStrength, min(0.9, uRetintStrength + 0.16), summer));
      nScale = mix(0.82, 0.42, max(wGreen, wTee));
      nr.b = mix(0.86, 0.66, mowAway * 0.5 + 0.5);
    } else if (i == 1) {
      vec3 semiCol = mix(uRoughColor, uFairwayColor, 0.8); // the first cut: nearer the fairway's green than the rough's
      vec3 target = mix(uRoughColor, semiCol, wSemi);
      #ifdef REALISTIC_LIP
        // bunker edges are kept as a trimmed collar: closer to the mown turf than to the wild rough
        // (the very green of the first cut it lies in: a shade off, it was a second ring round the sand)
        target = mix(target, semiCol, vLip.y);
      #endif
      target *= vec3(1.0 + (nMacro - 0.5) * 0.5, 1.0 + (nMacro - 0.5) * 0.24, 1.0);
      // Realistic Summer: a deeper, richer green rough that frames the bright fairway
      float summerRough = 1.0 - uAutumn;
      target *= mix(vec3(1.0), vec3(0.66, 0.9, 0.62), summerRough);
      vec3 tinted = terrainRetint(alb, mean, target, clamp(uRetintStrength + 0.12 + 0.1 * summerRough, 0.55, 0.94));
      // keep fallen leaves / dry blades of the scan showing through in the deeper rough
      float leafKeep = (1.0 - wSemi) * smoothstep(0.42, 0.7, nMid) * 0.55 * uAutumn;
      alb = mix(tinted, alb * 0.4, leafKeep);
      nr.b = min(1.0, nr.b + 0.18);
    } else if (i == 2) {
      alb *= uFescueTint * (0.85 + nMacro * 0.3);
    } else if (i == 3) {
      // summer: last year's litter has decayed into dark soil; tint slightly toward biome rough
      vec3 soil = mix(vec3(0.3, 0.29, 0.25), vec3(0.5, 0.45, 0.4), uAutumn);
      alb *= mix(soil, uRoughColor * 2.2, clamp((uRetintStrength - 0.5) * 1.4, 0.0, 0.85)) * (0.8 + nMacro * 0.4);
    } else if (i == 4) {
      // Realistic Summer: warm golden-cream sand rather than blown-out white
      vec3 sandTarget = uSandColor * mix(vec3(1.0), vec3(0.98, 0.9, 0.7), 1.0 - uAutumn);
      alb = terrainRetint(alb, mean, sandTarget, clamp(uRetintStrength + 0.15, 0.6, 0.92));
      nScale = 0.8;
    } else if (i == 5) {
      alb *= 0.86;
    } else {
      alb *= 1.5;
    }
    tAlb += alb * w;
    tNrm += (nr.rg * 2.0 - 1.0) * nScale * w;
    tRough += nr.b * w;
    tAo += aoh.r * w;
  }
  float wSum = lw[0] + lw[1] + lw[2] + lw[3] + lw[4] + lw[5] + lw[6];
  tAlb /= wSum; tNrm /= wSum; tRough /= wSum; tAo /= wSum;

  // Un-mown ground is never one even carpet: tussocks, flattened patches and drier, longer stands a
  // few metres across. Vary brightness, hue and the facing of the surface at those scales, so a bare
  // slope seen from afar (beyond the reach of the 3D grass) still reads as rough ground instead of
  // an even grey sheet. Unlike the scanned detail normals this does not fade with distance.
  // (the first cut is mown: an even band, not tussocky like the rough beyond it)
  float terrWild = (lw[1] * (1.0 - 0.85 * wSemi) + lw[2]) / wSum;
  vec4 tusA = gTex(wxz * 0.41 + 17.0);
  vec4 tusB = gTex(wxz * 0.093 + 41.0);
  float tus = tusA.r * 0.6 + tusB.g * 0.4;
  // (from above the tussocks are a gentle mottle, not dark blots: there is no shade side to see)
  tAlb *= mix(1.0, mix(mix(0.76, 0.9, lookDown), mix(1.17, 1.1, lookDown), smoothstep(0.3, 0.7, tus)), terrWild);
  // ... and the rough is a full green, the long fescue the colour of straw (it lay under the
  // flyover as grey-green camouflage)
  tAlb = mix(tAlb, tAlb * vec3(1.04, 1.24, 0.84), lookDown * lw[1] * (1.0 - wSemi) / wSum);
  tAlb = mix(tAlb, tAlb * vec3(1.3, 1.16, 0.82), lookDown * lw[2] / wSum);
  tAlb = mix(tAlb, tAlb * vec3(1.18, 1.02, 0.68), terrWild * smoothstep(0.52, 0.78, tusB.a) * 0.6);
  tRough = mix(tRough, 1.0, terrWild * 0.5);
  // ... and it has grain. Beyond the reach of the 3D blades, and above all seen from a height (the
  // flyover, a high tee), the scanned detail averages away and rough ground smeared into soft
  // streaks. Tufts of a few decimetres and clumps of blades under them, each drawn only while a
  // pixel is smaller than it is (so nothing shimmers far off).
  // (Seen low across the ground a pixel is many times deeper than it is wide. Judged by its depth
  // alone the grain was gone thirty metres out, and from a tee the rough beyond the 3D grass lay as
  // a smooth smear between crisp fairway stripes; so it is judged by half its depth, and clumps of
  // a couple of metres carry the texture on out to where the far rough is a haze anyway.)
  float pxAcross = length(dFdx(wxz));
  float pxDeep = length(dFdy(wxz));
  float pxM = max(max(pxAcross, pxDeep) * 0.5, min(pxAcross, pxDeep));
  float farGrain = smoothstep(0.12, 0.5, pxM); // out where the fine grain is gone the clumps carry more
  float grain = (smoothstep(0.3, 0.7, terrGrain(wxz * 0.55 + 9.0)) - 0.5) * (1.0 - smoothstep(0.7, 2.2, pxM)) * mix(0.22, 0.5, farGrain)
    + (smoothstep(0.25, 0.75, terrGrain(wxz * 1.7)) - 0.5) * (1.0 - smoothstep(0.24, 0.7, pxM)) * mix(0.36, 0.6, farGrain)
    + (terrGrain(wxz * 5.3 + 17.0) - 0.5) * (1.0 - smoothstep(0.065, 0.19, pxM)) * 0.44
    + (terrGrain(wxz * 16.0 + 5.0) - 0.5) * (1.0 - smoothstep(0.02, 0.062, pxM)) * 0.4;
  tAlb *= 1.0 + grain * terrWild;
  // Mown turf micro-blade texture: fine anti-aliased blade-cluster & micro-blade grain so foreground
  // tees, fairways, and greens keep tactile grass crispness instead of reading as smooth matte green.
  float terrMown = lw[0] / wSum;
  vec2 mownMicroN = vec2(0.0);
  if (terrMown > 0.01) {
    float gMid = (terrGrain(wxz * 8.5 + 13.0) - 0.5) * (1.0 - smoothstep(0.045, 0.16, pxM));
    float gFine = (terrGrain(wxz * 26.0 + 4.7) - 0.5) * (1.0 - smoothstep(0.014, 0.048, pxM));
    float gFine2 = (terrGrain(wxz * 26.0 + vec2(19.3, 7.1)) - 0.5) * (1.0 - smoothstep(0.014, 0.048, pxM));
    float mownScale = mix(1.0, 0.62, max(wGreen, wTee));
    tAlb *= 1.0 + (gMid * 0.13 + gFine * 0.16) * terrMown * mownScale;
    tRough = clamp(tRough + (gMid * 0.06 + gFine * 0.08) * terrMown, 0.18, 0.98);
    mownMicroN = vec2(gFine, gFine2) * (0.24 * terrMown * mownScale);
  }
  vec2 tusN = ((tusA.ga - 0.5) * 0.62 + (tusB.rb - 0.5) * 0.34) * terrWild + mownMicroN;

  // cut line: the taller first cut / rough shades the edge of the lower mown turf
  float cutShade = (1.0 - mown) * exp(-pow(max(fwSd, 0.0) / 0.22, 2.0)) * (1.0 - wSand);
  // ... and the rough in its turn stands over the first cut
  cutShade = max(cutShade, 0.7 * (1.0 - mown) * exp(-pow(semiSd / 0.3, 2.0)) * (1.0 - wSand));
  // ... as the fringe does, by a few millimetres, over the green (a line a hand wide: only near by)
  cutShade = max(cutShade, 0.5 * wFringe * exp(-pow(greenM / 0.09, 2.0)) * (1.0 - smoothstep(0.08, 0.3, pxM)));
  tAo *= 1.0 - 0.3 * cutShade;
  // bunker lip contact shadow
  tAo *= 1.0 - 0.35 * (1.0 - wSand) * (1.0 - smoothstep(0.995, 1.06, bN));
  // ... and the overhanging turf shades the sand right under the lip
  tAo *= 1.0 - 0.58 * wSand * smoothstep(0.88, 0.99, bN);
  // A bunker is not one flat pale shape. Its floor lies deeper and damper than its faces, so it is
  // a shade darker in the middle (which is what shows its bowl from the far end of a hole), and it
  // is raked: furrows a hand apart in long, slightly wandering passes, each with a side to the sun
  // and a side away from it. (Drawn only where a pixel is finer than a furrow.)
  vec3 rakeTilt = vec3(0.0);
  if (wSand > 0.01) {
    float sGrain = (terrGrain(wxz * 19.0 + 3.1) - 0.5) * (1.0 - smoothstep(0.02, 0.09, pxM));
    float sMacro = (terrGrain(wxz * 2.4 + 11.7) - 0.5) * (1.0 - smoothstep(0.18, 0.65, pxM));
    vec3 sandBowl = mix(vec3(0.82, 0.79, 0.74), vec3(1.02, 1.0, 0.96), smoothstep(0.2, 0.94, bN));
    tAlb *= mix(vec3(1.0), sandBowl * (0.95 + 0.1 * nMacro + sMacro * 0.12 + sGrain * 0.16), wSand);
    tRough = mix(tRough, clamp(0.88 + sGrain * 0.14, 0.75, 0.98), wSand);
    float rFade = wSand * (1.0 - smoothstep(0.14, 0.36, pxM / 0.055)) * (1.0 - 0.8 * smoothstep(0.9, 0.99, bN)) * (0.5 + 0.9 * nMid);
    if (rFade > 0.004) {
      vec2 rDir = normalize(uStripeDir * 0.8 + mowDir * 0.6);
      float rPhase = fract((dot(wxz, rDir) + (gTex(wxz * 0.11 + 3.0).r - 0.5) * 1.6) / 0.055) * 6.2831853;
      rakeTilt = vec3(rDir.x, 0.0, rDir.y) * (cos(rPhase) * 0.17 * rFade);
      tAlb *= 1.0 - 0.05 * rFade * (0.5 - 0.5 * sin(rPhase));
    }
  }

  // tee box wear: divots along the line of play, fresh ones filled with sand and soil, older ones
  // healing back to a dull green
  if (wTee > 0.5 && camDist < 60.0) {
    vec2 dv = vec2(dot(wxz, uStripeDir) / 0.46, dot(wxz, mowDir) / 0.62);
    vec2 dId = floor(dv);
    vec2 dRnd = fract(sin(vec2(dot(dId, vec2(127.1, 311.7)), dot(dId, vec2(269.5, 183.3)))) * 43758.5453);
    float dAge = fract(dRnd.x * 7.31 + dRnd.y * 3.17);
    vec2 dF = fract(dv) - 0.5 - (dRnd - 0.5) * 0.5;
    float dShape = length(vec2(dF.x * 0.46 / 0.042, dF.y * 0.62 / (0.085 + 0.05 * dAge)));
    float dWorn = smoothstep(0.42, 0.62, gTex(wxz * 0.21 + 5.0).g) * smoothstep(0.35, 1.0, -splA.a);
    float dMask = (1.0 - smoothstep(0.6, 1.0, dShape + (nHi - 0.5) * 0.5)) * step(dRnd.x, 0.24 * dWorn) * (1.0 - smoothstep(35.0, 60.0, camDist));
    // A divot on a tee is a strip the club has cut, and it is filled with sand and seed: pale, the
    // torn edge of the turf dark at its far end; an old one has grown over to a dull green. (As
    // dark brown ovals they lay on the tee as stains.)
    float dAlong = dF.y * 0.62 / (0.085 + 0.05 * dAge);
    vec3 dFill = mix(vec3(0.36, 0.31, 0.2) * (0.85 + 0.3 * nHi), vec3(0.11, 0.085, 0.05), smoothstep(0.3, 0.9, dAlong));
    vec3 dCol = mix(dFill, tAlb * vec3(0.95, 0.86, 0.66), smoothstep(0.3, 0.75, dAge));
    tAlb = mix(tAlb, dCol, dMask * 0.85);
    tRough = mix(tRough, 0.95, dMask);
    tAo *= 1.0 - 0.25 * dMask;
  }

  // wet shoreline & lake bed
  float wet = hasW * (1.0 - smoothstep(0.03, 0.6, hWater + (nMid - 0.5) * 0.2));
  tAlb *= mix(1.0, 0.46, wet);
  tRough = mix(tRough, 0.2, wet * 0.85);
  float under = hasW * clamp(-hWater, 0.0, 6.0);
  tAlb *= exp(-under * vec3(0.55, 0.3, 0.26));

  // sky light is blocked under the tree canopies
  tAlb *= mix(1.0, 0.7, smoothstep(0.2, 0.85, forest));
  // contact shade at the foot of every trunk
  tAlb *= 1.0 - 0.55 * splB.b;
  diffuseColor.rgb = tAlb * mix(1.0, tAo, 0.75);
  #ifdef REALISTIC_LIP
    // cut face of the sod: dark, damp soil with roots, grading into the shaded underside of the turf
    vec3 lipSoil = vec3(0.058, 0.041, 0.026) * (0.55 + 0.9 * nHi) * (0.8 + 0.4 * nMid);
    diffuseColor.rgb = mix(lipSoil, diffuseColor.rgb * mix(0.55, 1.0, smoothstep(0.5, 1.0, vLip.x)), smoothstep(0.0, 0.6, vLip.x));
  #endif
  float terrNormalFade = 1.0 - smoothstep(45.0, 170.0, camDist) * 0.75;
  vec3 terrNw = normalize(terrN + vec3(tNrm.x, 0.0, tNrm.y) * 0.9 * terrNormalFade + vec3(tusN.x, 0.0, tusN.y) + vec3(mowTilt.x, 0.0, mowTilt.y) * (0.09 * lw[0] / wSum) + lipTilt + rakeTilt);
  float terrRoughness = clamp(tRough, 0.12, 1.0);
  // share of living grass in this pixel (mown turf, rough, fescue): it is lit like foliage, not like a solid
  float terrTurf = (lw[0] + lw[1] + lw[2]) / wSum;
  // un-mown ground within reach of the 3D grass: what shows between the blades (see the alpha below)
  float terrUnderGrass = ((lw[1] + lw[2]) / wSum) * (1.0 - smoothstep(30.0, 46.0, camDist));
`;

// Grass is a volume of thin translucent blades. Seen against a low sun the light comes through the
// blades (bright, saturated yellow-green); it does not bounce off them like a mirror. Without this the
// turf turns grey-white whenever the camera looks towards the sun.
const FRAG_TURF_LIGHT = /* glsl */ `
#include <lights_fragment_end>
{
  #if NUM_DIR_LIGHTS > 0
    float towardSun = saturate(dot(-normalize(vViewPosition), directionalLights[0].direction));
    // the grazing mirror sheen only goes when looking into the light; front-lit turf keeps its soft gloss
    float turfMatte = 1.0 - terrTurf * mix(0.75, 0.93, terrWild) * smoothstep(0.0, 0.7, towardSun);
    // A sward seen at a low angle shows blade tips and the dark gaps between them, never a mirror of
    // the sky: the Fresnel rim of the smooth-surface model is what paints a far slope pale grey.
    // Take it off progressively (no hard edge) the lower the eye and the wilder the grass.
    float turfGraze = 1.0 - saturate(dot(normal, normalize(vViewPosition)));
    float turfRim = 1.0 - terrTurf * mix(0.45, 0.9, terrWild) * smoothstep(0.35, 0.95, turfGraze);
    reflectedLight.directSpecular *= turfMatte * turfRim;
    reflectedLight.indirectSpecular *= turfMatte * turfRim;
    reflectedLight.directDiffuse *= 1.0 + terrTurf * towardSun * towardSun * vec3(1.55, 1.35, 0.48);
    // Velvety grazing-angle sunlit grass sheen on mown turf: subtle golden tip fuzz catching sunlight
    float ndlTurf = saturate(dot(normal, directionalLights[0].direction));
    float velvetSheen = pow(turfGraze, 2.6) * (0.35 + 0.65 * ndlTurf) * terrMown * (1.0 - lookDown * 0.65);
    reflectedLight.directDiffuse += diffuseColor.rgb * directionalLights[0].color * vec3(1.18, 1.12, 0.72) * (velvetSheen * 0.24 * RECIPROCAL_PI);
    // Blades stand up: a low sun that only grazes the ground lights their sides full on, and that
    // is what the eye sees looking down on turf (flat ground alone takes a third of that light).
    reflectedLight.directDiffuse *= 1.0 + terrTurf * lookDown * 0.42;
    // Sky light that reaches the eye from a sward has bounced between the blades first and picked up
    // their colour, and against the sun some of it has come through them: shaded turf stays green
    // (warmer towards the light) instead of taking on the blue-grey of the open sky.
    reflectedLight.indirectDiffuse *= mix(vec3(1.0), vec3(1.1, 1.02, 0.7) + towardSun * towardSun * vec3(0.5, 0.42, 0.06), terrTurf);
    // Canopy light on the forest floor: the sunlight the crowns above scatter and let through,
    // green and warm (forest.ts gives the leaves and trunks the same). The floor of a wood was lit
    // by the sky alone, less what the canopy hides of it, and lay flat and dark.
    reflectedLight.indirectDiffuse += diffuseColor.rgb * directionalLights[0].color * vec3(0.72, 1.0, 0.42) * (RECIPROCAL_PI * 0.09 * smoothstep(0.2, 0.85, forest));
  #endif
}
`;

export type TerrainMaterialHandle = {
  material: THREE.MeshStandardMaterial;
  dispose(): void;
};

/** Tile size (metres) of each photo material, tuned to the real footprint of the scans. */
const LAYER_TILE_M: Record<(typeof TERRAIN_LAYERS)[number], number> = {
  fairway: 1.15,
  rough: 2.1,
  fescue: 2.4,
  forest: 2.6,
  sand: 2.3,
  pebbles: 2.2,
  mud: 2.6,
};

export type TerrainMaterialOptions = {
  /** The hole has sculpted bunker lip geometry: keep the sand line even so it runs under the lips. */
  sculptedLips?: boolean;
  rangeTurf?: boolean;
  /** Build the variant drawn on the lip ribbon itself (turf everywhere, soil on the cut face, the ground's own cover at its outer edge). */
  lip?: boolean;
};

export function createRealisticTerrainMaterial(ground: RealisticGroundData, biome?: RealisticBiomeProfile, options: TerrainMaterialOptions = {}): TerrainMaterialHandle {
  const layers = getTerrainLayerTextures();
  const material = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.9, metalness: 0.0 });
  if (options.rangeTurf) material.defines = { ...material.defines, RANGE_TURF: "" };
  if (options.lip) {
    material.defines = { ...(material.defines ?? {}), REALISTIC_LIP: "" };
    // sits a few millimetres above the terrain at its outer edge: never let it z-fight
    material.polygonOffset = true;
    material.polygonOffsetFactor = -1;
    material.polygonOffsetUnits = -2;
  }
  material.envMapIntensity = 1.0;
  const uniforms = {
    tSplatA: { value: ground.splatA },
    tSplatB: { value: ground.splatB },
    tGroundNoise: { value: getGroundNoiseTexture() },
    tLayerAlbedo: { value: layers.albedo },
    tLayerNR: { value: layers.nr },
    tLayerAOH: { value: layers.aoh },
    uGroundRect: { value: ground.rect },
    uWaterLevel: { value: ground.waterLevel },
    uHasWater: { value: ground.hasWater ? 1 : 0 },
    uFringeNorm: { value: ground.fringeNorm },
    uAutumn: { value: ground.autumn },
    uStripeDir: { value: ground.stripeDir },
    uLayerMean: { value: TERRAIN_LAYERS.map((n) => new THREE.Vector3(...TERRAIN_LAYER_MEAN[n])) },
    uLayerTile: { value: TERRAIN_LAYERS.map((n) => LAYER_TILE_M[n]) },
    uFairwayColor: { value: new THREE.Vector3(...(biome?.terrain.fairway ?? [0.064, 0.105, 0.024])) },
    uGreenColor: { value: new THREE.Vector3(...(biome?.terrain.green ?? [0.072, 0.125, 0.034])) },
    uRoughColor: { value: new THREE.Vector3(...(biome?.terrain.rough ?? [0.041, 0.06, 0.02])) },
    uFescueTint: { value: new THREE.Vector3(...(biome?.terrain.fescueTint ?? [0.5, 0.48, 0.4])) },
    uSandColor: { value: new THREE.Vector3(...(biome?.terrain.sand ?? [0.5, 0.435, 0.315])) },
    uRetintStrength: { value: biome?.terrain.retintStrength ?? 0.42 },
    uFescueBoost: { value: biome?.terrain.fescueBoost ?? 0.0 },
    uSculptedLips: { value: options.sculptedLips ? 1 : 0 },
    uBallPos: { value: realisticView.ball },
  };
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\nvarying vec3 vTerrainWPos;\nvarying vec3 vTerrainWNormal;\n#ifdef REALISTIC_LIP\nattribute vec2 aLip;\nattribute float aLipLift;\nuniform vec3 uBallPos;\nvarying vec2 vLip;\n#endif")
      .replace(
        "#include <begin_vertex>",
        // the sod parts around the ball: the lip is only a picture, the ball rolls on the terrain under it
        "#include <begin_vertex>\n#ifdef REALISTIC_LIP\ntransformed.y -= aLipLift * (1.0 - smoothstep(0.24, 0.8, length(transformed.xz - uBallPos.xz) + abs(transformed.y - uBallPos.y) * 0.5));\n#endif",
      )
      .replace(
        "#include <worldpos_vertex>",
        "#include <worldpos_vertex>\nvTerrainWPos = (modelMatrix * vec4(transformed, 1.0)).xyz;\nvTerrainWNormal = normalize(mat3(modelMatrix) * objectNormal);\n#ifdef REALISTIC_LIP\nvLip = aLip;\n#endif",
      );
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", "#include <common>\n" + FRAG_PARS)
      .replace("#include <map_fragment>", FRAG_MAP)
      .replace("#include <roughnessmap_fragment>", "float roughnessFactor = terrRoughness;")
      .replace("#include <lights_fragment_end>", FRAG_TURF_LIGHT)
      // Scene alpha below 1 asks the post pipeline to spare a pixel its ambient occlusion (as the 3D
      // grass does). The ground seen between standing blades needs the same: the blades around it
      // are read as walls and every gap went black, which drew the tufts' lattice as rows of dots.
      .replace("#include <opaque_fragment>", "#include <opaque_fragment>\ngl_FragColor.a = 1.0 - 0.72 * terrUnderGrass;")
      .replace("#include <normal_fragment_maps>", "normal = normalize((viewMatrix * vec4(terrNw, 0.0)).xyz);");
  };
  material.customProgramCacheKey = () => "realistic-terrain-v22" + (options.lip ? "-lip" : "") + (options.rangeTurf ? "-range" : "");
  return {
    material,
    dispose() {
      material.dispose();
    },
  };
}
