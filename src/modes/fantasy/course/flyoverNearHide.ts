import * as THREE from "three";

/**
 * Flyover view: while the hole flyover runs, course vegetation and props closer than NEAR_M to the
 * camera are hidden, so a crown right beside the camera cannot fill the picture. Everything is put
 * back exactly as it was when the flyover ends.
 */
export const FLYOVER_HIDE_NEAR_M = 14;

type InstRec = { mesh: THREE.InstancedMesh; index: number; matrix: THREE.Matrix4 };
type ObjRec = { obj: THREE.Object3D; visible: boolean };

const _m = new THREE.Matrix4();
const _w = new THREE.Matrix4();
const _p = new THREE.Vector3();
const _s = new THREE.Vector3();
const _q = new THREE.Quaternion();
const _box = new THREE.Box3();
const _c = new THREE.Vector3();
const _hidden = new THREE.Matrix4().makeScale(0, 0, 0);

export class FlyoverNearHide {
  private root: THREE.Object3D | null = null;
  private inst: InstRec[] = [];
  private objs: ObjRec[] = [];
  private hiddenInst = new Set<InstRec>();
  private hiddenObjs = new Set<ObjRec>();
  active = false;

  /** Hide what is within NEAR_M of the camera under root. Safe to call every frame. */
  update(root: THREE.Object3D | null, cam: THREE.Vector3): void {
    if (!root) return;
    if (this.root !== root) {
      this.restore();
      this.root = root;
      this.collect(root);
    }
    this.active = true;
    root.updateMatrixWorld(true);
    const near2 = FLYOVER_HIDE_NEAR_M * FLYOVER_HIDE_NEAR_M;
    const touched = new Set<THREE.InstancedMesh>();
    for (const rec of this.inst) {
      _w.multiplyMatrices(rec.mesh.matrixWorld, rec.matrix);
      _w.decompose(_p, _q, _s);
      // distance from the camera to the instance origin, and to its top (tall crowns reach up)
      if (!rec.mesh.geometry.boundingSphere) rec.mesh.geometry.computeBoundingSphere();
      const bs = rec.mesh.geometry.boundingSphere!;
      const rad = bs.radius * Math.max(_s.x, _s.y, _s.z);
      _c.copy(bs.center).applyMatrix4(_w);
      const d2 = Math.max(0, cam.distanceTo(_c) - rad) ** 2;
      const hide = d2 < near2;
      const isHidden = this.hiddenInst.has(rec);
      if (hide && !isHidden) {
        rec.mesh.setMatrixAt(rec.index, _hidden);
        this.hiddenInst.add(rec);
        touched.add(rec.mesh);
      } else if (!hide && isHidden) {
        rec.mesh.setMatrixAt(rec.index, rec.matrix);
        this.hiddenInst.delete(rec);
        touched.add(rec.mesh);
      }
    }
    for (const m of touched) m.instanceMatrix.needsUpdate = true;
    for (const rec of this.objs) {
      _box.setFromObject(rec.obj);
      const d2 = _box.distanceToPoint(cam) ** 2;
      const hide = d2 < near2;
      if (hide && !this.hiddenObjs.has(rec)) {
        rec.obj.visible = false;
        this.hiddenObjs.add(rec);
      } else if (!hide && this.hiddenObjs.has(rec)) {
        rec.obj.visible = rec.visible;
        this.hiddenObjs.delete(rec);
      }
    }
  }

  /** Put everything back. */
  restore(): void {
    const touched = new Set<THREE.InstancedMesh>();
    for (const rec of this.hiddenInst) {
      rec.mesh.setMatrixAt(rec.index, rec.matrix);
      touched.add(rec.mesh);
    }
    for (const m of touched) m.instanceMatrix.needsUpdate = true;
    for (const rec of this.hiddenObjs) rec.obj.visible = rec.visible;
    this.hiddenInst.clear();
    this.hiddenObjs.clear();
    this.inst = [];
    this.objs = [];
    this.root = null;
    this.active = false;
  }

  private collect(root: THREE.Object3D): void {
    root.updateMatrixWorld(true);
    const visit = (o: THREE.Object3D) => {
      const im = o as THREE.InstancedMesh;
      if (im.isInstancedMesh) {
        for (let i = 0; i < im.count; i++) {
          im.getMatrixAt(i, _m);
          this.inst.push({ mesh: im, index: i, matrix: _m.clone() });
        }
        return;
      }
      // single props: hide the whole object if it is a mesh-bearing group that is not the root
      if (o !== root && (o as THREE.Mesh).isMesh && !(o.parent && (o.parent as THREE.InstancedMesh).isInstancedMesh)) {
        // only top-level meshes directly under a group; children follow their parent
        if (o.parent === root || (o.parent && o.parent.parent === root)) this.objs.push({ obj: o, visible: o.visible });
        return;
      }
      for (const c of o.children) visit(c);
    };
    visit(root);
  }
}
