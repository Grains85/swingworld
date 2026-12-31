import * as THREE from "three";
import type { GroundMetrics, RealisticGroundData } from "./groundData";

// ============================================================================
// Sculpted bunker lips for the Realistic renderer.
// The terrain height field models a bunker as a smooth bowl, so the turf used
// to melt into the sand. A real bunker is cut into the ground: the sod ends in
// a rounded nose that overhangs a short face of dark soil above the sand.
// This builds that edge as a separate ribbon of geometry laid on top of the
// terrain along the sand line. It is purely visual - heights, surface
// classification and ball physics are untouched.
// ============================================================================

export type BunkerLipSource = { x: number; z: number; rx: number; rz: number };

/** Normalised bunker distance of the sand line drawn by the terrain shader. */
const SAND_NORM = 0.985;
/** The sod is cut this far inside the sand line (metres), so the sand always runs in under the lip. */
const LIP_INSET = 0.1;
/**
 * Cross-section, from the foot of the soil face to where the lip goes down into the turf (metres from
 * the edge). `own`: how far the sod has its own trimmed green; at 0 it has taken on that of the ground
 * around it. (It used to be faded out there. But the ground under it is sand almost to the crown, and
 * to an eye low across the bunker that sand showed through the faded edge as a pale thread.)
 */
const RINGS = [
  { d: 0.018, grass: 0, own: 1 }, // foot of the soil face, buried in the sand
  { d: -0.022, grass: 0, own: 1 }, // top of the soil face: undercut, leans out over the sand
  { d: -0.034, grass: 0.55, own: 1 }, // underside of the sod nose
  { d: -0.012, grass: 1, own: 1 }, // nose
  { d: 0.06, grass: 1, own: 1 }, // crown
  { d: 0.24, grass: 1, own: 1 },
  { d: 0.5, grass: 1, own: 0.6 },
  { d: 0.72, grass: 1, own: 0.1 },
  { d: 0.82, grass: 1, own: 0 }, // a finger's breadth under the turf: no edge to see
] as const;

export type BunkerLipHandle = { mesh: THREE.Mesh; dispose(): void };

/**
 * @param bunkers centres and rough radii of the bunkers (only used to start the contour search)
 * @param ground the hole's ground data: the sand line and all heights are read from it
 * @param material the terrain material variant made with `{ lip: true }`
 */
export function buildRealisticBunkerLips(bunkers: ReadonlyArray<BunkerLipSource>, ground: RealisticGroundData, material: THREE.Material): BunkerLipHandle {
  const pos: number[] = [];
  const lip: number[] = [];
  /** how far each vertex stands above the terrain: the lip sinks by this much where the ball passes */
  const lift: number[] = [];
  const idx: number[] = [];
  const m: GroundMetrics = { fairwaySd: 0, greenNorm: 9, bunkerNorm: 9, teeSd: 9, waterNorm: 9 };
  const norm = (x: number, z: number): number => ground.metricsAt(x, z, m).bunkerNorm;

  for (const b of bunkers) {
    if (norm(b.x, b.z) > SAND_NORM * 0.85) continue; // centre is not sand (bunker swallowed by something else)
    const reach = Math.max(b.rx, b.rz) * 1.6 + 1;
    const perimeter = Math.PI * 2 * Math.sqrt((b.rx * b.rx + b.rz * b.rz) / 2);
    const n = Math.max(48, Math.min(420, Math.ceil(perimeter / 0.2)));
    const s1 = b.x * 0.37 + b.z * 0.11;
    const s2 = b.x * 0.05 - b.z * 0.29;
    // 1. the cut line: just inside the sand line of the bunker distance field, with hand-cut scallops
    const ex = new Float32Array(n);
    const ez = new Float32Array(n);
    // false where the sand runs on into an overlapping bunker: there is no edge to dress there
    const edge = new Uint8Array(n);
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2;
      const target = SAND_NORM;
      // hand-cut scallops, in metres so big and small bunkers get the same edge
      const inset = LIP_INSET + 0.03 * Math.sin(a * 5 + s1) + 0.02 * Math.sin(a * 11 + s2) + 0.01 * Math.sin(a * 23 - s1 * 2);
      const cx = Math.cos(a);
      const cz = Math.sin(a);
      // walk out from the centre to the first crossing (a neighbouring bunker may lie further along the
      // same ray), then refine it
      let lo = 0;
      let hi = reach;
      for (let d = 0.2; d <= reach; d += 0.2) {
        if (norm(b.x + cx * d, b.z + cz * d) >= target) {
          hi = d;
          edge[i] = 1;
          break;
        }
        lo = d;
      }
      for (let k = 0; k < 14; k++) {
        const mid = (lo + hi) * 0.5;
        if (norm(b.x + cx * mid, b.z + cz * mid) < target) lo = mid;
        else hi = mid;
      }
      lo = Math.max(0.05, lo - inset);
      ex[i] = b.x + cx * lo;
      ez[i] = b.z + cz * lo;
    }
    // 2. sweep the cross-section along it
    const base = pos.length / 3;
    for (let i = 0; i < n; i++) {
      const p = (i + n - 1) % n;
      const q = (i + 1) % n;
      let nx = ez[q] - ez[p];
      let nz = -(ex[q] - ex[p]);
      const nl = Math.hypot(nx, nz) || 1;
      nx /= nl;
      nz /= nl;
      if (nx * (ex[i] - b.x) + nz * (ez[i] - b.z) < 0) {
        nx = -nx;
        nz = -nz;
      }
      const a = (i / n) * Math.PI * 2;
      // the sod is thicker in places: 9-15 cm of soil shows above the sand
      const lipH = 0.115 + 0.03 * Math.sin(a * 3 + s2) + 0.018 * Math.sin(a * 13 + s1);
      const hEdge = ground.heightAt(ex[i], ez[i]);
      const hCrown = ground.heightAt(ex[i] + nx * 0.06, ez[i] + nz * 0.06);
      // On a steep bank a horizontal overhang would span the rise of
      // the entire slope. Limit the exposed sod to one turf thickness
      // above the lower side while preserving a small undercut.
      const underside = ground.heightAt(ex[i] - nx * 0.034, ez[i] - nz * 0.034);
      const top = Math.min(Math.max(hEdge, hCrown) + lipH, Math.min(underside,hEdge,hCrown) + 2 * lipH);
      const crownLift = Math.max(0, top - hCrown);
      // a second bunker close by: the turf between them is narrow, so the lip has to die out sooner
      // (sand is met again only where the distance turns back down. On a bunker some metres across the
      //  first decimetres outside the cut are still under 1.0 of its own outline: taken for a second
      //  bunker, they pressed every lip together to a wall a hand wide, with the sand line bare outside it)
      let room = 0.82;
      let last = norm(ex[i], ez[i]);
      for (let d = 0.12; d < 0.82; d += 0.07) {
        const at = norm(ex[i] + nx * d, ez[i] + nz * d);
        if (at < 1.0 && at < last) {
          room = Math.max(0.07, d - 0.06);
          break;
        }
        // (and round a pot bunker of a few paces it goes no further than belongs to that bunker's edge)
        if (at > 1.38) {
          room = Math.max(0.07, d - 0.06);
          break;
        }
        last = at;
      }
      const squeeze = Math.min(1, (room - 0.06) / (0.82 - 0.06));
      for (let r = 0; r < RINGS.length; r++) {
        const ring = RINGS[r];
        const dist = r > 4 ? 0.06 + (ring.d - 0.06) * squeeze : ring.d;
        const x = Math.fround(ex[i] + nx * dist);
        const z = Math.fround(ez[i] + nz * dist);
        let y: number;
        if (r === 0) y = hEdge - 0.06;
        else if (r === 1) y = top - 0.05;
        else if (r === 2) y = top - 0.026;
        else if (r === 3) y = top - 0.006;
        else {
          const t = Math.min(1, Math.max(0, (ring.d - 0.06) / (0.82 - 0.06)));
          const ease = 1 - t * t * (3 - 2 * t);
          y = ground.heightAt(x, z) + crownLift * ease + (r === RINGS.length - 1 ? -0.014 : 0.008);
        }
        pos.push(x, y, z);
        lip.push(ring.grass, ring.own);
        lift.push(Math.max(0, y - ground.heightAt(x, z) + 0.006));
      }
    }
    const R = RINGS.length;
    for (let i = 0; i < n; i++) {
      const q = (i + 1) % n;
      if (!edge[i] || !edge[q] || Math.hypot(ex[q] - ex[i], ez[q] - ez[i]) > 1.2) continue;
      for (let r = 0; r < R - 1; r++) {
        const a0 = base + i * R + r;
        const a1 = base + q * R + r;
        idx.push(a0, a0 + 1, a1, a1, a0 + 1, a1 + 1);
      }
    }
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  geometry.setAttribute("aLip", new THREE.Float32BufferAttribute(lip, 2));
  geometry.setAttribute("aLipLift", new THREE.Float32BufferAttribute(lift, 1));
  geometry.setIndex(idx);
  geometry.computeVertexNormals();
  // make sure the faces look up / out of the bunker whatever way the contour ran
  const nor = geometry.getAttribute("normal") as THREE.BufferAttribute;
  let up = 0;
  for (let i = 0; i < nor.count; i++) up += nor.getY(i);
  if (up < 0) {
    for (let i = 0; i < idx.length; i += 3) {
      const t = idx[i + 1];
      idx[i + 1] = idx[i + 2];
      idx[i + 2] = t;
    }
    geometry.setIndex(idx);
    geometry.computeVertexNormals();
  }
  // towards its outer edge the sod is lit as the ground it goes down into: lit by its own last few
  // centimetres of slope it ended in a faint line all round the bunker
  const lit = geometry.getAttribute("normal") as THREE.BufferAttribute;
  const E = 0.7;
  for (let i = 0; i < lit.count; i++) {
    const own = lip[i * 2 + 1];
    if (own >= 1) continue;
    const x = pos[i * 3];
    const z = pos[i * 3 + 2];
    const gx = (ground.heightAt(x - E, z) - ground.heightAt(x + E, z)) / (2 * E);
    const gz = (ground.heightAt(x, z - E) - ground.heightAt(x, z + E)) / (2 * E);
    const gl = Math.hypot(gx, 1, gz);
    const nx = lit.getX(i) * own + (gx / gl) * (1 - own);
    const ny = lit.getY(i) * own + (1 / gl) * (1 - own);
    const nz = lit.getZ(i) * own + (gz / gl) * (1 - own);
    const l = Math.hypot(nx, ny, nz) || 1;
    lit.setXYZ(i, nx / l, ny / l, nz / l);
  }
  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = "realistic-bunker-lips";
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  mesh.renderOrder = 1;
  return {
    mesh,
    dispose() {
      geometry.dispose();
    },
  };
}
