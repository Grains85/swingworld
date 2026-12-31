import * as THREE from "three";

type Piece = { bounds: THREE.Box3; mesh: THREE.InstancedMesh; index: number; split: boolean };

/** Three.js fallback. Split only a struck box, then sweep subsequent shots
 * against the surviving cells. Positions are local to the course group. */
export class BlockTreePieces {
  private pieces: Piece[] = [];
  private spawned: THREE.InstancedMesh[] = [];
  private unit = new THREE.BoxGeometry();
  private ray = new THREE.Ray();
  private point = new THREE.Vector3();
  private sweep = new THREE.Box3();

  add(mesh: THREE.InstancedMesh): void {
    mesh.geometry.computeBoundingBox();
    const transform = new THREE.Matrix4();
    for (let index = 0; index < mesh.count; index++) {
      mesh.getMatrixAt(index, transform);
      const bounds = mesh.geometry.boundingBox!.clone().applyMatrix4(transform);
      this.pieces.push({ bounds, mesh, index, split: false });
    }
  }

  cut(from: THREE.Vector3, to: THREE.Vector3): number {
    const length = from.distanceTo(to);
    if (length < .001 || length > 40) return 0;
    this.ray.origin.copy(from);
    this.ray.direction.subVectors(to, from).normalize();
    this.sweep.makeEmpty().expandByPoint(from).expandByPoint(to);
    let removed = 0;
    for (let i = this.pieces.length - 1; i >= 0; i--) {
      const { bounds, mesh, index, split } = this.pieces[i];
      if (!bounds.intersectsBox(this.sweep)) continue;
      if (!bounds.containsPoint(from) && (!this.ray.intersectBox(bounds, this.point) || this.point.distanceTo(from) > length)) continue;
      mesh.setMatrixAt(index, new THREE.Matrix4().makeScale(0, 0, 0));
      mesh.instanceMatrix.needsUpdate = true;
      this.pieces.splice(i, 1);
      removed++;
      if (split) continue;
      const size = bounds.getSize(new THREE.Vector3());
      const cells = size.clone().divideScalar(.9).ceil();
      const step = size.divide(cells);
      const left = new THREE.InstancedMesh(this.unit, mesh.material, cells.x * cells.y * cells.z);
      left.castShadow = mesh.castShadow;
      left.receiveShadow = mesh.receiveShadow;
      const tint = mesh.instanceColor ? new THREE.Color() : null;
      if (tint) mesh.getColorAt(index, tint);
      let count = 0;
      for (let x=0; x<cells.x; x++) for (let y=0; y<cells.y; y++) for (let z=0; z<cells.z; z++) {
        const centre = new THREE.Vector3(x+.5,y+.5,z+.5).multiply(step).add(bounds.min);
        if (this.ray.distanceSqToPoint(centre) < 1.15 ** 2) continue;
        left.setMatrixAt(count, new THREE.Matrix4().makeScale(step.x,step.y,step.z).setPosition(centre));
        if (tint) left.setColorAt(count, tint);
        this.pieces.push({ bounds: new THREE.Box3().setFromCenterAndSize(centre,step), mesh: left, index: count++, split: true });
      }
      left.count = count;
      mesh.parent?.add(left);
      this.spawned.push(left);
    }
    return removed;
  }

  dispose(): void {
    for (const mesh of this.spawned) { mesh.removeFromParent(); mesh.dispose(); }
    this.unit.dispose();
    this.pieces.length = this.spawned.length = 0;
  }
}
