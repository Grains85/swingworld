import type { TreeObstacleSpec } from "./treeObstacles";

// Imported half-width/height from the actual summer skeletal mesh bounds,
// verified against [HQ_STAND] native records. These species exist in the
// local Megaplant library. Never infer the radius from a generic broadleaf.
const crown = {
  spruce: 663.29721 / (2 * 2684.41908),
  birch: 377.64619 / (2 * 1491.95505),
  ginkgo: 706.44003 / (2 * 1287.86762),
  rowan: 792.81967 / (2 * 909.99789),
  hornbeam: 1061.76215 / (2 * 1559.30513),
} as const;

export function naturalStand(trees: readonly TreeObstacleSpec[]): TreeObstacleSpec[] {
  return trees.map(t => {
    if (t.trunkRadius) return t;
    // Keep established root positions. Break up the tops by stand, with
    // lower deciduous groups on the exposed leading edge of the forest.
    const band = Math.sin(t.x * 0.079 + t.z * 0.043) + Math.cos(t.z * 0.118 - t.x * 0.053);
    // Exposed crest above the first carry. Low broad crowns at the front
    // and taller birches behind, inside the original obstacle envelopes.
    if (t.conifer && t.x > 98 && t.x < 113 && t.z < -172 && t.z > -213) {
      const ratio = t.z < -202 ? crown.birch : crown.hornbeam;
      const oldHeight = Math.min(t.height * (0.87 + band * .063), 34, t.crownRadius / crown.spruce);
      const height = Math.min(oldHeight, t.z < -202 ? 21 : 13, oldHeight * crown.spruce / ratio);
      return { ...t, conifer: false, height, crownRadius: height * ratio };
    }
    const available = t.crownRadius / t.height;
    const species = t.conifer ? "spruce" : available > .415 && band > .25 ? "rowan"
      : available > .325 ? "hornbeam" : available > .21 ? "ginkgo" : "birch";
    const scale = crown[species];
    const maxHeight = species === "rowan" ? 16 : t.conifer ? 34 : 26;
    const height = Math.min(t.height * (0.87 + band * .063), maxHeight, t.crownRadius / scale);
    // Fitting inside the original safe envelope prevents new overhead obstruction.
    return { ...t, height, crownRadius: height * scale };
  });
}

// Select only the assembly family here. The renderer picks the matching
// native member from that family using its imported aspect ratio.
export function scanFamily(radius: number, height: number, conifer: boolean) {
  if (conifer) return "spruce";
  const ratio = radius / height;
  return ratio > .39 ? "maple" : ratio > .30 ? "oak" : "birch";
}
