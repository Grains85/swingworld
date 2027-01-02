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

  private incoming: { piece: Piece; rest: THREE.Matrix4; delay: number }[] = [];

  beginArrival(tee: THREE.Vector3, heading: number): void {
    this.finishArrival();
    const dx = Math.sin(heading), dz = -Math.cos(heading);
    const center = new THREE.Vector3();
    for (const piece of this.pieces) {
      if (piece.split) continue;
      piece.bounds.getCenter(center).sub(tee);
      const along = dx*center.x+dz*center.z;
      if (along < 10 || along > 138 || Math.abs(dz*center.x-dx*center.z) > 24+along*.45) continue;
      const rest = new THREE.Matrix4();
      piece.mesh.getMatrixAt(piece.index,rest);
      const layer = piece.mesh.userData.arrivalLayer ?? 0;
      this.incoming.push({piece,rest,delay:.12+2.55*along/138+layer*.18});
    }
    this.arrive(0);
  }

  arrive(age: number): void {
    if (!this.incoming.length) return;
    if (age >= 4.4) return this.finishArrival();
    for (const {piece,rest,delay} of this.incoming) {
      const t = THREE.MathUtils.clamp((age-delay)/.9,0,1);
      const bounce = THREE.MathUtils.clamp((age-delay-.9)/.24,0,1);
      const attr = piece.mesh.instanceMatrix;
      const offset = piece.index*16;
      const scale = THREE.MathUtils.smoothstep(t,0,.22);
      for (let i=0;i<12;i++) attr.array[offset+i] = rest.elements[i]*scale;
      attr.array[offset+13] = rest.elements[13]+24*(1-t*t)+1.2*bounce*(1-bounce);
      attr.needsUpdate = true;
    }
  }

  finishArrival(): void {
    for (const {piece,rest} of this.incoming) {
      piece.mesh.setMatrixAt(piece.index,rest);
      piece.mesh.instanceMatrix.needsUpdate = true;
    }
    this.incoming.length = 0;
  }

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
    this.finishArrival();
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
    this.finishArrival();
    for (const mesh of this.spawned) { mesh.removeFromParent(); mesh.dispose(); }
    this.unit.dispose();
    this.pieces.length = this.spawned.length = 0;
  }
}
