import * as THREE from "three";

/** The same clear white golf ball with a gold halo for Garden Adventure and Robotfältet in kids mode. */
export class KidsBall {
  readonly group = new THREE.Group();
  private readonly halo: THREE.Mesh;
  private readonly gardenShadow: THREE.Mesh;
  private readonly hidden = new Map<THREE.Object3D, boolean>();

  setGardenShadow(on: boolean): void {
    this.gardenShadow.visible = on;
    this.halo.visible = !on;
  }

  constructor(scene: THREE.Scene, garden = false) {
    this.group.name = "kids-white-ball";
    this.group.visible = false;
    const c = document.createElement("canvas");
    c.width = c.height = 128;
    const x = c.getContext("2d")!;
    // ball body drawn in the inner half, so the halo is twice the ball's width
    const halo = x.createRadialGradient(64, 64, 26, 64, 64, 64);
    halo.addColorStop(0, "rgba(255,212,71,.95)");
    halo.addColorStop(0.35, "rgba(255,212,71,.65)");
    halo.addColorStop(1, "rgba(255,212,71,0)");
    x.fillStyle = halo;
    x.fillRect(0, 0, 128, 128);
    const ht = new THREE.CanvasTexture(c);
    ht.colorSpace = THREE.SRGBColorSpace;
    this.halo = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.MeshBasicMaterial({ map: ht, transparent: true, depthTest: false, depthWrite: false, toneMapped: false, fog: false }));
    this.halo.renderOrder = 20;

    const b = document.createElement("canvas");
    b.width = b.height = 128;
    const y = b.getContext("2d")!;
    y.beginPath(); y.arc(64, 64, garden ? 60.5 : 61, 0, Math.PI * 2); y.closePath();
    const g = y.createRadialGradient(46, 40, 4, 64, 64, 62);
    g.addColorStop(0, "#ffffff"); g.addColorStop(0.62, "#ffffff"); g.addColorStop(0.88, "#e8edf3"); g.addColorStop(1, "#c3ccda");
    y.fillStyle = g; y.fill();
    y.lineWidth = garden ? 4 : 3; y.strokeStyle = garden ? "#10213d" : "#8a6a2a"; y.stroke();
    y.save(); y.clip();
    for (let row = -3; row <= 3; row++) for (let col = -3; col <= 3; col++) {
      const px = 64 + col * 18 + (row % 2 ? 9 : 0), py = 64 + row * 17;
      if (Math.hypot(px - 64, py - 64) > 51) continue;
      y.beginPath(); y.arc(px, py, 4.2, 0, Math.PI * 2);
      y.fillStyle = "rgba(120,132,150,.20)"; y.fill();
    }
    y.restore();
    const bt = new THREE.CanvasTexture(b);
    bt.colorSpace = THREE.SRGBColorSpace;
    const ball = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: bt, transparent: true, depthTest: false, depthWrite: false, toneMapped: false, fog: false }));
    ball.renderOrder = 21;
    const shadowCanvas = document.createElement("canvas");
    shadowCanvas.width = shadowCanvas.height = 128;
    const sh = shadowCanvas.getContext("2d")!;
    const gradient = sh.createRadialGradient(64, 64, 2, 64, 64, 64);
    gradient.addColorStop(0, "rgba(5,30,18,.85)");
    gradient.addColorStop(.45, "rgba(5,30,18,.65)");
    gradient.addColorStop(1, "rgba(5,30,18,0)");
    sh.fillStyle = gradient; sh.fillRect(0, 0, 128, 128);
    this.gardenShadow = new THREE.Mesh(new THREE.PlaneGeometry(1.65, .48), new THREE.MeshBasicMaterial({
      map: new THREE.CanvasTexture(shadowCanvas), transparent: true, depthTest: false, depthWrite: false, toneMapped: false, fog: false
    }));
    this.gardenShadow.position.set(-.25, -.46, -.01);
    this.gardenShadow.renderOrder = 19;
    this.gardenShadow.visible = false;
    this.group.add(this.gardenShadow, this.halo, ball);
    scene.add(this.group);
  }

  update(kids: boolean, original: THREE.Object3D, camera: THREE.PerspectiveCamera, ready: boolean, lift: number): void {
    if (!kids) {
      this.group.visible = false;
      this.restore();
      return;
    }
    for (const c of original.children) {
      if ((c as THREE.Light).isLight) continue;
      if (c.visible || !this.hidden.has(c)) this.hidden.set(c, c.visible);
      c.visible = false;
    }
    let vis = true;
    for (let o: THREE.Object3D | null = original; o; o = o.parent) if (!o.visible) vis = false;
    this.group.visible = vis;
    if (!vis) return;
    camera.updateMatrixWorld();
    original.updateWorldMatrix(true, false);
    const p = original.getWorldPosition(new THREE.Vector3());
    const local = p.clone().applyMatrix4(camera.matrixWorldInverse);
    const depth = Math.max(0.5, -local.z);
    const size = 2 * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) * depth * 0.05;
    if (ready && lift < 0) {
      // sit on the top of the tee (world Y given as -lift)
      const bottom = p.clone(); bottom.y = -lift + size * 0.46;
      local.copy(bottom.applyMatrix4(camera.matrixWorldInverse));
    } else if (ready) local.y += Math.max(0, size * 0.5 - lift);
    this.group.position.copy(camera.localToWorld(local));
    this.group.quaternion.copy(camera.quaternion);
    const ps = this.group.parent ? this.group.parent.getWorldScale(new THREE.Vector3()).x : 1;
    this.group.scale.setScalar(size / (ps || 1));
  }

  private restore(): void {
    for (const [c, v] of this.hidden) c.visible = v;
    this.hidden.clear();
  }

  dispose(): void {
    this.restore();
    this.group.removeFromParent();
    this.group.traverse((o) => {
      const m = o as THREE.Mesh;
      if (!m.isMesh) return;
      m.geometry.dispose();
      const mat = m.material as THREE.MeshBasicMaterial;
      mat.map?.dispose(); mat.dispose();
    });
  }
}
