import * as THREE from "three";
import type { CourseThemeId } from "./courseTypes";
import type { VisualStyle } from "./golfLaunchOptions";

/**
 * A course's far scenery as each look shows it.
 *
 * The far scenery is a picture round the horizon (courseEngine: horizonPanorama). The pictures of
 * the real courses are photographs, and behind a drawn course or one built of blocks a photograph
 * reads as a poster hung behind a model: every leaf and ripple is in it, and nothing in front of it
 * has any. So:
 *
 *  - Tecknat shows a painted copy of a photograph: areas of even colour with clean edges
 *    (public/assets/vistas/painted, made by scripts/paint-vistas.py). The pictures that are
 *    paintings already (the castle, the galleon, the candy mountains) are shown as they are.
 *  - Block shows scenery that is itself built of blocks, on every course: in that look a course is
 *    the same green block world whichever course it is. Most stand before the wooded lake
 *    (block-forest.webp: arenas/blocks-forest.webp cut so that its shoreline is where the others
 *    have theirs, and without its sun, which stood four times round the horizon).
 *
 * In both, the picture also stands in the air the course stands in. Most holes are played on a
 * clear day: the whole hole in full colour, the land fading only beyond the green, and the picture
 * in its own colours behind a thin veil at the horizon. A hole here and there lies in mist
 * (mistyHole): the far end of the hole fades into a pale haze, and the picture is paled with that
 * same haze, most at the horizon where the hole meets it and less above. (The drawn looks had that
 * haze on every hole, and the picture behind it had none: the last trees of a long hole stood as
 * white cut-outs against full colour. With the picture hazed to match, a whole course was misty.)
 *
 * A photograph is also taken from among near things: a maple, a barn, a cypress on the shore, which
 * round a golf hole stood the height of a hill. The painted copies are shown lower (heightForLook),
 * so that their hills are hills. Where the near things filled the sides of the picture (Höstparken's
 * maples, Pebble Beach's cypress) and stood as twins where the picture meets its mirror image, the
 * painted copy is of the far scenery between them only, and stands more times round the horizon
 * (TURNS) to keep its proportions. The clubhouse at St Andrews and the barns of Hästgolf are kept:
 * they are the place.
 *
 * Realistic shows the pictures as they are, and so does a course that has one look only (the Block
 * Worlds, Jätteträdgården): its pictures were made for that look.
 */

/** The photographs. Keep the same as PHOTOGRAPHS in scripts/paint-vistas.py. */
const PAINTED = new Set([
  "autumn-ridge", "pebble-beach", "monterey", "pacific",
  "st-andrews", "links-dunes", "links-fields", "horse-golf",
]);

/**
 * How many times a picture stands round the horizon, each the mirror image of the one beside it:
 * four for a whole picture, more for a painted copy that is a part of its photograph's width
 * (FAR in scripts/paint-vistas.py), in proportion.
 */
const TURNS: Record<string, number> = {
  "/assets/vistas/painted/autumn-ridge.webp": 8,
  "/assets/vistas/painted/pebble-beach.webp": 8,
};

/** See TURNS. Always even: the picture has to meet itself where the circle closes. */
export function turnsForVista(shown: string): number {
  return TURNS[shown] ?? 4;
}

const BUILT_OF_BLOCKS = /\/(blocks-[a-z-]+|block-forest|galekin-minecraft|sky-islands|ocean-cliff|mesa|cave)\.webp$/;

function isPainted(url: string): boolean {
  return url.startsWith("/assets/vistas/painted/");
}

/** The picture to show for `url` (the hole's far scenery) in `look`. */
export function vistaForLook(
  url: string,
  look: VisualStyle,
  at: { course: CourseThemeId; coastal: boolean },
): string {
  if (look === "cartoon") {
    const name = /\/vistas\/([a-z-]+)\.webp$/.exec(url)?.[1];
    return name && PAINTED.has(name) ? `/assets/vistas/painted/${name}.webp` : url;
  }
  if (look === "block" && !BUILT_OF_BLOCKS.test(url)) {
    if (at.course === "pirate-island" || at.coastal) return "/assets/vistas/ocean-cliff.webp";
    if (at.course === "space-hop" || at.course === "candy-land") return "/assets/vistas/sky-islands.webp";
    if (at.course === "dino-safari") return "/assets/vistas/mesa.webp";
    // the castle and its town where the course has one of its own; the wooded lake elsewhere
    if (at.course === "magic-golf" || at.course === "pvz-golf" || at.course === "st-andrews") {
      return "/assets/vistas/galekin-minecraft.webp";
    }
    return "/assets/vistas/block-forest.webp";
  }
  return url;
}

/**
 * The holes that lie in mist: three of eighteen, six holes apart, different holes on different
 * courses and never the first. The others are played on a clear day.
 */
export function mistyHole(course: string, holeNumber: number): boolean {
  let sum = 0;
  for (let i = 0; i < course.length; i++) sum += course.charCodeAt(i);
  return (holeNumber + sum % 5) % 6 === 0;
}

/**
 * A clear day's haze: where it begins and where the land is lost in it, given the look's own
 * (`near`, `far`, already fitted to the hole's length) and the distance from tee to green. It
 * begins behind the green, so the hole is in full colour to its end, and nothing is lost before the
 * far plane has to hide it.
 */
export function clearDayHaze(near: number, far: number, holeM: number, farPlane: number): { near: number; far: number } {
  const lost = Math.min(farPlane, Math.max(far, holeM + 380));
  return { near: Math.max(near, Math.min(holeM + 70, lost - 150)), far: lost };
}

/**
 * How much of the look's haze lies over the picture `shown` (what vistaForLook returned):
 * [high in the picture, at the horizon], each 0 to 1.
 *
 * On a clear day a thin veil at the horizon only, which sets the picture behind the last trees
 * beyond the green. In mist (`misty`), `farEnd` is how far the end of the hole itself is faded
 * (0 on a short hole, about 0.6 at the green of a long par five seen from its tee): the picture
 * stands behind that, so it is paled at least as much there.
 */
export function hazeForLook(
  shown: string,
  look: VisualStyle,
  oneLookOnly: boolean,
  farEnd: number,
  misty: boolean,
): readonly [number, number] {
  if (look === "realistic" || oneLookOnly) return [0, 0];
  if (!misty) return look === "block" ? [0, 0.12] : isPainted(shown) ? [0.03, 0.26] : [0, 0.14];
  const f = Math.min(1, Math.max(0, farEnd));
  // The block look's haze starts far out (BLOCK_VOXEL_PALETTE.fogNear): the end of a hole is hardly paled.
  if (look === "block") return [0, 0.3 + 0.45 * f];
  // A painted photograph is paled all over as well: its hills stand far off.
  return isPainted(shown) ? [0.08 + 0.12 * f, 0.45 + 0.46 * f] : [0, 0.25 + 0.42 * f];
}

/**
 * How tall the picture `shown` stands: the scale of the horizon cylinder's height (1 is 480 m of
 * picture at 600 m, its shoreline at the eye's height whatever the scale).
 */
export function heightForLook(shown: string, look: VisualStyle): number {
  if (look === "realistic") return 0.62;
  return isPainted(shown) ? 0.64 : 0.85;
}

/**
 * What the renderer makes of a colour (three's ACES filmic tone mapping). The course is drawn tone
 * mapped and the picture is not, so the haze has to be given to the picture as it comes out on screen.
 */
function asDrawn(c: THREE.Color, exposure: number, out: THREE.Color): THREE.Color {
  const k = exposure / 0.6;
  const r = c.r * k;
  const g = c.g * k;
  const b = c.b * k;
  const fit = (v: number) => (v * (v + 0.0245786) - 0.000090537) / (v * (0.983729 * v + 0.4329510) + 0.238081);
  const R = fit(0.59719 * r + 0.35458 * g + 0.04823 * b);
  const G = fit(0.07600 * r + 0.90834 * g + 0.01566 * b);
  const B = fit(0.02840 * r + 0.13383 * g + 0.83777 * b);
  const unit = (v: number) => Math.min(1, Math.max(0, v));
  return out.setRGB(
    unit(1.60475 * R - 0.53108 * G - 0.07367 * B),
    unit(-0.10208 * R + 1.10813 * G - 0.00605 * B),
    unit(-0.00327 * R - 0.07276 * G + 1.07602 * B),
  );
}

export type VistaHaze = {
  /** `amount` from hazeForLook; `fog` the look's fog colour; `exposure` what the course is drawn with. */
  set(amount: readonly [number, number], fog: number, exposure: number): void;
};

/**
 * Fits the far scenery's material to stand behind a hole: at the far plane behind even the longest
 * holes, its rim feathered into the sky, and in the haze set on the handle returned.
 * The picture's shoreline is 30 % above its foot, and that is where the eye's horizon is.
 */
export function hazedVista(vista: THREE.MeshBasicMaterial): VistaHaze {
  const uniforms = {
    uHaze: { value: new THREE.Color(1, 1, 1) },
    uHazeAmount: { value: new THREE.Vector2(0, 0) },
  };
  vista.onBeforeCompile = shader => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader.replace("#include <project_vertex>",
      "#include <project_vertex>\n gl_Position.z = gl_Position.w;");
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <map_pars_fragment>",
        "#include <map_pars_fragment>\nuniform vec3 uHaze;\nuniform vec2 uHazeAmount;")
      .replace("#include <map_fragment>", `#include <map_fragment>
#ifdef USE_MAP
  {
    // thickest from the horizon to three degrees above it, where the end of a hole stands;
    // thinning up the picture, and down over the water in front of the far shore
    float above = 1. - smoothstep(.31, .60, vMapUv.y);
    float below = mix(.45, 1., smoothstep(.12, .27, vMapUv.y));
    diffuseColor.rgb = mix(diffuseColor.rgb, uHaze, mix(uHazeAmount.x, uHazeAmount.y, above) * below);
  }
  diffuseColor.a *= smoothstep(0., .16, vMapUv.y) * (1. - smoothstep(.83, 1., vMapUv.y));
#endif`);
  };
  const fogColor = new THREE.Color();
  return {
    set(amount, fog, exposure) {
      uniforms.uHazeAmount.value.set(amount[0], amount[1]);
      asDrawn(fogColor.setHex(fog), exposure, uniforms.uHaze.value);
    },
  };
}
