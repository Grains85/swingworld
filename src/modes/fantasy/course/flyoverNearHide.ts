import * as THREE from "three";

/**
 * Flyover view: while the hole flyover runs, any tree, prop or set piece whose projected size would
 * cover more than COVER of the picture fades out over FADE_S, and fades back in when it is no longer
 * in the way. The green, the flag and landmark buildings beyond the green are never faded.
 * Everything is put back exactly as it was when the flyover ends.
 */
export const FLYOVER_VIEW_COVER = 0.25;
export const FLYOVER_FADE_S = 0.3;

type InstRec = { mesh: THREE.InstancedMesh; index: number; matrix: THREE.Matrix4; center: THREE.Vector3; radius: number; keep: boolean; f: number; applied: number };
type ObjRec = { obj: THREE.Object3D; visible: boolean; box: THREE.Box3; keep: boolean; f: number; applied: number; mats: THREE.Material[] };

const _m = new THREE.Matrix4();
const _w = new THREE.Matrix4();
const _p = new THREE.Vector3();
const _s = new THREE.Vector3();
const _q = new THREE.Quaternion();
const _v = new THREE.Vector3();
const _right = new THREE.Vector3();
const _up = new THREE.Vector3();
const _fwd = new THREE.Vector3();

export class FlyoverNearHide {
  private root: THREE.Object3D | null = null;
  private inst: InstRec[] = [];
  private objs: ObjRec[] = [];
  private keepTest: ((x: number, z: number) => boolean) | null = null;
  active = false;

  /** keepTest: world x/z of things that must stay visible (landmark buildings beyond the green). */
  setKeepTest(fn: ((x: number, z: number) => boolean) | null): void {
    this.keepTest = fn;
  }

  /** Safe to call every frame while the flyover runs. */
  update(root: THREE.Object3D | null, cam: THREE.PerspectiveCamera, dt: number, aspect = 16 / 9): void {
    if (!root) return;
    if (this.root !== root) {
      this.restore();
      this.root = root;
      this.collect(root);
    }
    this.active = true;
    root.updateMatrixWorld(true);
    cam.updateMatrixWorld(true);
    const e = cam.matrixWorld.elements;
    _right.set(e[0], e[1], e[2]).normalize();
    _up.set(e[4], e[5], e[6]).normalize();
    _fwd.set(-e[8], -e[9], -e[10]).normalize();
    const tv = Math.tan((cam.fov * Math.PI) / 360);
    const asp = cam.aspect || aspect;
    const step = Math.min(1, Math.max(0, dt) / FLYOVER_FADE_S);
    // projected share of the picture covered by a sphere (same box model as the view test)
    const cover = (c: THREE.Vector3, r: number, hy: number): number => {
      _v.copy(c).sub(cam.position);
      const z = _v.dot(_fwd);
      if (z <= 0.5) return _v.length() < r + hy ? 1 : 0;
      const hw = r / (z * tv * asp);
      const hh = hy / (z * tv);
      const cx = _v.dot(_right) / (z * tv * asp);
      const cy = _v.dot(_up) / (z * tv);
      const x0 = Math.max(-1, cx - hw), x1 = Math.min(1, cx + hw);
      const y0 = Math.max(-1, cy - hh), y1 = Math.min(1, cy + hh);
      if (x1 <= x0 || y1 <= y0) return 0;
      return ((x1 - x0) * (y1 - y0)) / 4;
    };
    const touched = new Set<THREE.InstancedMesh>();
    for (const rec of this.inst) {
      const inWay = !rec.keep && cover(rec.center, rec.radius, rec.radius) > FLYOVER_VIEW_COVER;
      rec.f = inWay ? Math.max(0, rec.f - step) : Math.min(1, rec.f + step);
      if (rec.f !== rec.applied) {
        if (rec.f >= 0.999) rec.mesh.setMatrixAt(rec.index, rec.matrix);
        else {
          _m.copy(rec.matrix);
          const k = Math.max(0.0001, rec.f);
          _m.scale(_s.set(k, k, k));
          rec.mesh.setMatrixAt(rec.index, _m);
        }
        rec.applied = rec.f;
        touched.add(rec.mesh);
      }
    }
    for (const m of touched) m.instanceMatrix.needsUpdate = true;
    for (const rec of this.objs) {
      const c = rec.box.getCenter(_p);
      const size = rec.box.getSize(_v);
      const r = Math.max(size.x, size.z) * 0.5;
      const inWay = !rec.keep && cover(c.clone(), r, size.y * 0.5) > FLYOVER_VIEW_COVER;
      rec.f = inWay ? Math.max(0, rec.f - step) : Math.min(1, rec.f + step);
      if (rec.f !== rec.applied) {
        rec.obj.visible = rec.visible && rec.f > 0.02;
        rec.applied = rec.f;
      }
    }
  }

  /** Put everything back. */
  restore(): void {
    const touched = new Set<THREE.InstancedMesh>();
    for (const rec of this.inst) {
      if (rec.applied < 0.999) {
        rec.mesh.setMatrixAt(rec.index, rec.matrix);
        touched.add(rec.mesh);
      }
    }
    for (const m of touched) m.instanceMatrix.needsUpdate = true;
    for (const rec of this.objs) if (rec.applied < 0.999) rec.obj.visible = rec.visible;
    this.inst = [];
    this.objs = [];
    this.root = null;
    this.active = false;
  }

  private collect(root: THREE.Object3D): void {
    root.updateMatrixWorld(true);
    const keepAt = (x: number, z: number) => (this.keepTest ? this.keepTest(x, z) : false);
    const inLandmark = (o: THREE.Object3D) => { for (let p: THREE.Object3D | null = o; p; p = p.parent) if (p.name === "hole-landmark") return true; return false; };
    const visit = (o: THREE.Object3D) => {
      const im = o as THREE.InstancedMesh;
      if (im.isInstancedMesh) {
        if (!im.geometry.boundingSphere) im.geometry.computeBoundingSphere();
        const bs = im.geometry.boundingSphere!;
        const nm = (im.name + " " + (im.parent?.name ?? "")).toLowerCase();
        const named = /flag|pin|green|clubhouse|castle/.test(nm);
        for (let i = 0; i < im.count; i++) {
          im.getMatrixAt(i, _m);
          _w.multiplyMatrices(im.matrixWorld, _m);
          _w.decompose(_p, _q, _s);
          const center = bs.center.clone().applyMatrix4(_w);
          const radius = bs.radius * Math.max(_s.x, _s.y, _s.z);
          this.inst.push({ mesh: im, index: i, matrix: _m.clone(), center, radius, keep: named || (inLandmark(im) && keepAt(center.x, center.z)), f: 1, applied: 1 });
        }
        return;
      }
      if (o !== root && (o as THREE.Mesh).isMesh && !(o.parent && (o.parent as THREE.InstancedMesh).isInstancedMesh)) {
        if (o.parent === root || (o.parent && o.parent.parent === root)) {
          const box = new THREE.Box3().setFromObject(o);
          const c = box.getCenter(new THREE.Vector3());
          const nm = (o.name + " " + (o.parent?.name ?? "")).toLowerCase();
          this.objs.push({ obj: o, visible: o.visible, box, keep: /flag|pin|green|clubhouse|castle/.test(nm) || (inLandmark(o) && keepAt(c.x, c.z)), f: 1, applied: 1, mats: [] });
        }
        return;
      }
      for (const c of o.children) visit(c);
    };
    visit(root);
  }
}
