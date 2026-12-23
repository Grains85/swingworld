import * as THREE from "three";
import type { GroundMetrics, RealisticGroundData } from "./groundData";

// ============================================================================
// Tee furniture for the Realistic renderer: the small man-made things that
// stand beside every real tee - a routed hole sign, a slatted bench and a ball
// washer. Purely visual: nothing here has a collider and everything stands
// well outside the line of play.
// ============================================================================

export type TeeDetailOptions = {
  teePos: [number, number];
  /** tee heading in radians: 0 = towards -Z, positive towards +X */
  heading: number;
  holeNumber: number;
  par: number;
};

export type TeeDetailHandle = { group: THREE.Group; dispose(): void };

function signTexture(holeNumber: number, par: number): THREE.CanvasTexture | null {
  if (typeof document === "undefined") return null;
  const c = document.createElement("canvas");
  c.width = 512;
  c.height = 256;
  const g = c.getContext("2d");
  if (!g) return null;
  // dark stained board with routed, cream-painted lettering
  g.fillStyle = "#2c2118";
  g.fillRect(0, 0, 512, 256);
  for (let i = 0; i < 90; i++) {
    const y = Math.random() * 256;
    g.strokeStyle = `rgba(${Math.random() < 0.5 ? "255,220,170" : "0,0,0"},${0.03 + Math.random() * 0.06})`;
    g.lineWidth = 1 + Math.random() * 2;
    g.beginPath();
    g.moveTo(0, y);
    g.bezierCurveTo(170, y + (Math.random() - 0.5) * 14, 340, y + (Math.random() - 0.5) * 14, 512, y + (Math.random() - 0.5) * 10);
    g.stroke();
  }
  g.strokeStyle = "rgba(236,226,198,0.9)";
  g.lineWidth = 5;
  g.strokeRect(14, 14, 484, 228);
  g.fillStyle = "#ece2c6";
  g.textAlign = "center";
  g.textBaseline = "middle";
  g.font = "700 150px Georgia, 'Times New Roman', serif";
  g.fillText(String(holeNumber), 150, 134);
  g.font = "700 62px Georgia, 'Times New Roman', serif";
  g.fillText("PAR", 362, 96);
  g.font = "700 84px Georgia, 'Times New Roman', serif";
  g.fillText(String(par), 362, 172);
  g.fillRect(262, 46, 4, 164);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

export function buildRealisticTeeDetails(ground: RealisticGroundData, o: TeeDetailOptions): TeeDetailHandle {
  const group = new THREE.Group();
  group.name = "realistic-tee-details";
  const geometries: THREE.BufferGeometry[] = [];
  const materials: THREE.Material[] = [];
  const textures: THREE.Texture[] = [];
  const fx = Math.sin(o.heading);
  const fz = -Math.cos(o.heading);
  const rx = Math.cos(o.heading);
  const rz = Math.sin(o.heading);
  const m: GroundMetrics = { fairwaySd: 0, greenNorm: 9, bunkerNorm: 9, teeSd: 9, waterNorm: 9 };

  const wood = new THREE.MeshStandardMaterial({ color: new THREE.Color(0.2, 0.125, 0.07), roughness: 0.82, metalness: 0 });
  const woodDark = new THREE.MeshStandardMaterial({ color: new THREE.Color(0.075, 0.05, 0.032), roughness: 0.85, metalness: 0 });
  const iron = new THREE.MeshStandardMaterial({ color: new THREE.Color(0.03, 0.045, 0.035), roughness: 0.5, metalness: 0.6 });
  const enamel = new THREE.MeshStandardMaterial({ color: new THREE.Color(0.02, 0.085, 0.04), roughness: 0.38, metalness: 0.2 });
  materials.push(wood, woodDark, iron, enamel);

  const box = (parent: THREE.Object3D, mat: THREE.Material, w: number, h: number, d: number, x: number, y: number, z: number, rotX = 0): THREE.Mesh => {
    const geo = new THREE.BoxGeometry(w, h, d);
    geometries.push(geo);
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(x, y, z);
    mesh.rotation.x = rotX;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    parent.add(mesh);
    return mesh;
  };

  /** Stand an object on the ground `side` metres right of the tee and `ahead` metres down the line of play. */
  const place = (obj: THREE.Object3D, side: number, ahead: number, faceYaw: number): boolean => {
    const x = o.teePos[0] + rx * side + fx * ahead;
    const z = o.teePos[1] + rz * side + fz * ahead;
    ground.metricsAt(x, z, m);
    const y = ground.heightAt(x, z);
    if (m.bunkerNorm < 1.15 || m.greenNorm < 1.3 || m.waterNorm < 1.1) return false;
    if (ground.hasWater && y < ground.waterLevel + 0.35) return false;
    // not on a steep bank
    const slope = Math.max(Math.abs(ground.heightAt(x + 0.8, z) - ground.heightAt(x - 0.8, z)), Math.abs(ground.heightAt(x, z + 0.8) - ground.heightAt(x, z - 0.8))) / 1.6;
    if (slope > 0.3) return false;
    obj.position.set(x, y - 0.03, z);
    // local +Z of the object looks back at the player, turned by faceYaw
    obj.rotation.y = Math.atan2(-fx, -fz) + faceYaw;
    group.add(obj);
    return true;
  };

  // ---- hole sign: two posts and a routed board, left of the tee ----
  {
    const sign = new THREE.Group();
    box(sign, wood, 0.085, 1.25, 0.085, -0.5, 0.6, 0);
    box(sign, wood, 0.085, 1.25, 0.085, 0.5, 0.6, 0);
    const tex = signTexture(o.holeNumber, o.par);
    if (tex) textures.push(tex);
    const boardMat = new THREE.MeshStandardMaterial({ color: tex ? 0xffffff : 0x2c2118, roughness: 0.7, metalness: 0 });
    if (tex) boardMat.map = tex;
    materials.push(boardMat);
    const board = box(sign, woodDark, 1.02, 0.5, 0.045, 0, 0.92, 0);
    const faceGeo = new THREE.PlaneGeometry(1.0, 0.48);
    geometries.push(faceGeo);
    const face = new THREE.Mesh(faceGeo, boardMat);
    face.position.set(0, 0, 0.0235);
    face.receiveShadow = true;
    board.add(face);
    for (const side of [-4.9, -6.2, 5.4]) if (place(sign, side, 2.4, side < 0 ? -0.38 : 0.38)) break;
  }

  // ---- bench: slatted seat and back on cast-iron ends, right of the tee ----
  {
    const bench = new THREE.Group();
    for (let i = 0; i < 4; i++) box(bench, wood, 1.5, 0.028, 0.085, 0, 0.44, -0.16 + i * 0.105);
    for (let i = 0; i < 3; i++) box(bench, wood, 1.5, 0.085, 0.028, 0, 0.6 + i * 0.115, -0.25 - i * 0.03, -0.2);
    for (const sx of [-0.62, 0.62]) {
      box(bench, iron, 0.04, 0.44, 0.05, sx, 0.22, 0.14);
      box(bench, iron, 0.04, 0.9, 0.05, sx, 0.45, -0.24, -0.09);
      box(bench, iron, 0.04, 0.04, 0.46, sx, 0.415, -0.03);
    }
    for (const side of [5.1, 6.4, -6.6]) if (place(bench, side, 0.5, side > 0 ? 0.55 : -0.55)) break;
  }

  // ---- ball washer: enamelled head on a post ----
  {
    const washer = new THREE.Group();
    box(washer, iron, 0.06, 1.0, 0.06, 0, 0.5, 0);
    const headGeo = new THREE.CylinderGeometry(0.085, 0.085, 0.3, 14);
    const knobGeo = new THREE.SphereGeometry(0.035, 10, 8);
    geometries.push(headGeo, knobGeo);
    const head = new THREE.Mesh(headGeo, enamel);
    head.position.set(0, 1.08, 0);
    head.castShadow = true;
    const knob = new THREE.Mesh(knobGeo, iron);
    knob.position.set(0, 1.3, 0);
    washer.add(head, knob);
    box(washer, iron, 0.02, 0.1, 0.02, 0, 1.25, 0);
    for (const side of [4.3, 5.9, -5.4]) if (place(washer, side, 2.6, 0)) break;
  }

  return {
    group,
    dispose() {
      for (const g of geometries) g.dispose();
      for (const mat of materials) mat.dispose();
      for (const t of textures) t.dispose();
    },
  };
}
