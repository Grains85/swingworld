import * as THREE from "three";
import { groundY, roadX } from "./journey/land";

/**
 * Kids Garden Adventure, R16: a miniature enchanted garden seen from a small creature's height.
 * Oversized coral edging curves along the lawn lane, huge glossy leaves fill the lower corners,
 * big spotted mushrooms, giant grass and violets stand at the sides, a log tunnel is the landmark,
 * and the forest behind becomes soft green bokeh. Built only for kids mode and hidden in adult mode.
 */
export class KidsEnchantedGarden {
  readonly group = new THREE.Group();
  private built = false;
  private hidden: { o: THREE.Object3D; v: boolean }[] = [];
  private readonly glow: THREE.Mesh;
  private readonly bokeh: THREE.Mesh;

  private readonly scene: THREE.Scene;
  constructor(scene: THREE.Scene) {
    this.scene = scene;
    this.group.name = "kids-enchanted-garden";
    this.group.visible = false;
    scene.add(this.group);
    const c = document.createElement("canvas");
    c.width = c.height = 256;
    const x = c.getContext("2d")!;
    const g = x.createRadialGradient(128, 128, 10, 128, 128, 128);
    g.addColorStop(0, "rgba(255,236,150,.85)");
    g.addColorStop(0.35, "rgba(255,214,90,.45)");
    g.addColorStop(1, "rgba(255,200,60,0)");
    x.fillStyle = g;
    x.fillRect(0, 0, 256, 256);
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    this.glow = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false, toneMapped: false, fog: false }));
    this.glow.name = "kids-garden-glow";
    this.glow.visible = false;
    scene.add(this.glow);

    // soft green bokeh backdrop: blurred circles of light in several greens
    const b = document.createElement("canvas");
    b.width = 1024; b.height = 512;
    const y = b.getContext("2d")!;
    const sky = y.createLinearGradient(0, 0, 0, 512);
    sky.addColorStop(0, "#d8f58a");
    sky.addColorStop(0.35, "#9fdf5a");
    sky.addColorStop(1, "#4faa3c");
    y.fillStyle = sky;
    y.fillRect(0, 0, 1024, 512);
    let seed = 11;
    const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    for (let i = 0; i < 90; i++) {
      const px = rnd() * 1024, py = rnd() * 512, r = 18 + rnd() * 70;
      const rg = y.createRadialGradient(px, py, r * 0.2, px, py, r);
      const warm = rnd() > 0.55;
      rg.addColorStop(0, warm ? "rgba(240,255,170,.55)" : "rgba(60,150,50,.45)");
      rg.addColorStop(0.75, warm ? "rgba(220,250,140,.30)" : "rgba(70,160,55,.25)");
      rg.addColorStop(1, "rgba(120,200,70,0)");
      y.fillStyle = rg;
      y.beginPath(); y.arc(px, py, r, 0, Math.PI * 2); y.fill();
    }
    const bt = new THREE.CanvasTexture(b);
    bt.colorSpace = THREE.SRGBColorSpace;
    bt.wrapS = THREE.RepeatWrapping;
    this.bokeh = new THREE.Mesh(new THREE.CylinderGeometry(150, 150, 170, 48, 1, true), new THREE.MeshBasicMaterial({ map: bt, side: THREE.BackSide, toneMapped: false, fog: false, depthWrite: false }));
    this.bokeh.name = "kids-garden-bokeh";
    this.bokeh.visible = false;
    scene.add(this.bokeh);
  }

  private glossy(color: number, rough = 0.28) {
    return new THREE.MeshPhysicalMaterial({ color, roughness: rough, metalness: 0, clearcoat: 0.8, clearcoatRoughness: 0.18, envMapIntensity: 1.1 });
  }

  private build(): void {
    if (this.built) return;
    this.built = true;
    const G = this.group;
    const add = (m: THREE.Mesh, shadow = true) => { m.castShadow = shadow; m.receiveShadow = true; m.raycast = () => {}; G.add(m); return m; };

    // coral garden edging, rounded, with cream rivets, curving along both sides of the lane
    const coral = this.glossy(0xf05249, 0.32);
    const cream = this.glossy(0xfff1cf, 0.35);
    for (const side of [-1, 1]) {
      const pts: THREE.Vector3[] = [];
      for (let i = 0; i <= 24; i++) {
        const z = 4.5 - i * 1.55;
        const t = i / 24;
        // wide in front, narrowing toward the zombie, with a gentle wave
        const off = 5.0 + 9.5 * Math.pow(1 - t, 1.3) + Math.sin(t * 6.0 + (side > 0 ? 0.8 : 0)) * 0.7;
        const x = roadX(z) + side * off;
        pts.push(new THREE.Vector3(x, groundY(x, z) + 0.42, z));
      }
      const curve = new THREE.CatmullRomCurve3(pts);
      const tube = add(new THREE.Mesh(new THREE.TubeGeometry(curve, 120, 0.62, 16, false), coral));
      tube.scale.y = 1.15;
      for (let i = 1; i < 22; i += 2) {
        const p = curve.getPoint(i / 24);
        const rivet = add(new THREE.Mesh(new THREE.SphereGeometry(0.15, 14, 10), cream), false);
        rivet.position.set(p.x, p.y + 0.5, p.z);
        rivet.scale.y = 0.55;
      }
    }

    // huge glossy leaves in the lower corners
    const leafMats = [this.glossy(0x5cc93a, 0.22), this.glossy(0x7edc45, 0.22), this.glossy(0x3fae36, 0.25)];
    const leafShape = new THREE.Shape();
    leafShape.moveTo(0, 0);
    leafShape.bezierCurveTo(0.55, 0.25, 0.62, 1.25, 0, 1.9);
    leafShape.bezierCurveTo(-0.62, 1.25, -0.55, 0.25, 0, 0);
    const leafGeo = new THREE.ExtrudeGeometry(leafShape, { depth: 0.05, bevelEnabled: true, bevelThickness: 0.03, bevelSize: 0.03, bevelSegments: 2, curveSegments: 18 });
    const leaf = (x: number, z: number, s: number, ry: number, rz: number, rx: number, mi: number) => {
      const m = add(new THREE.Mesh(leafGeo, leafMats[mi % 3]));
      m.position.set(x, groundY(x, z) + 0.25, z);
      m.rotation.set(rx, ry, rz);
      m.scale.setScalar(s);
      // pale midrib
      const rib = new THREE.Mesh(new THREE.BoxGeometry(0.035, 1.7, 0.03), this.glossy(0xc8f27a, 0.3));
      rib.position.set(0, 0.9, 0.09);
      rib.raycast = () => {};
      m.add(rib);
      return m;
    };
    // left corner
    leaf(-8.6, 3.6, 4.6, 0.9, -0.75, -1.15, 0);
    leaf(-11.0, 1.5, 4.0, 0.4, -1.1, -1.1, 1);
    leaf(-6.4, 0.6, 3.4, 1.3, -0.45, -1.2, 2);
    // right corner
    leaf(5.6, 3.4, 4.6, -0.9, 0.75, -1.15, 1);
    leaf(8.2, 1.2, 4.0, -0.4, 1.1, -1.1, 0);
    leaf(3.6, 0.2, 3.4, -1.3, 0.45, -1.2, 2);

    // big red spotted mushrooms at the sides
    const capMat = this.glossy(0xe8322f, 0.25);
    const stemMat = this.glossy(0xfff3d6, 0.5);
    const spotMat = this.glossy(0xfff8e6, 0.4);
    const mushroom = (x: number, z: number, h: number, r: number) => {
      const stem = add(new THREE.Mesh(new THREE.CylinderGeometry(r * 0.26, r * 0.36, h, 20), stemMat));
      stem.position.set(x, groundY(x, z) + h / 2, z);
      const cap = add(new THREE.Mesh(new THREE.SphereGeometry(r, 32, 18, 0, Math.PI * 2, 0, Math.PI * 0.55), capMat));
      cap.position.set(x, groundY(x, z) + h, z);
      cap.scale.y = 0.78;
      const under = add(new THREE.Mesh(new THREE.CircleGeometry(r * 0.97, 32), this.glossy(0xf6d7a8, 0.7)), false);
      under.rotation.x = Math.PI / 2;
      under.position.set(x, groundY(x, z) + h - 0.01, z);
      for (let k = 0; k < 9; k++) {
        const a = k * 2.39996, e = 0.35 + (k % 3) * 0.32;
        const spot = add(new THREE.Mesh(new THREE.SphereGeometry(r * (0.1 + (k % 2) * 0.04), 12, 8), spotMat), false);
        spot.position.set(x + Math.cos(a) * Math.sin(e) * r * 0.98, groundY(x, z) + h + Math.cos(e) * r * 0.76, z + Math.sin(a) * Math.sin(e) * r * 0.98);
        spot.scale.y = 0.45;
        spot.lookAt(x, groundY(x, z) + h, z);
      }
    };
    mushroom(roadX(-9) - 10.5, -9, 4.6, 2.5);
    mushroom(roadX(-10) + 10.8, -10, 4.8, 2.6);
    mushroom(roadX(-20) - 12, -20, 3.6, 1.9);
    mushroom(roadX(-21) + 12.5, -21, 3.4, 1.8);

    // giant grass blades behind, instanced and curved
    const bladeShape = new THREE.Shape();
    bladeShape.moveTo(-0.22, 0);
    bladeShape.quadraticCurveTo(-0.12, 1.4, 0.35, 2.6);
    bladeShape.quadraticCurveTo(0.12, 1.5, 0.22, 0);
    bladeShape.closePath();
    const bladeGeo = new THREE.ShapeGeometry(bladeShape, 8);
    const blades = new THREE.InstancedMesh(bladeGeo, new THREE.MeshStandardMaterial({ color: 0x4fbf2e, roughness: 0.4, side: THREE.DoubleSide }), 260);
    const d = new THREE.Object3D();
    let n = 0;
    for (let i = 0; i < 260; i++) {
      const side = i % 2 ? 1 : -1;
      const z = 6 - ((i * 7) % 40) * 0.9;
      const off = 9.5 + ((i * 13) % 17) * 0.8;
      const x = roadX(z) + side * off;
      d.position.set(x, groundY(x, z) - 0.1, z);
      d.rotation.set((Math.sin(i) * 0.15), i * 0.7, side * (0.05 + (i % 5) * 0.05));
      const s = 1.1 + ((i * 3) % 7) * 0.18;
      d.scale.set(s, s * (1.1 + (i % 3) * 0.2), s);
      d.updateMatrix();
      blades.setMatrixAt(n++, d.matrix);
    }
    blades.raycast = () => {};
    blades.castShadow = true;
    G.add(blades);

    // violets: glossy leaves and five-petal flowers
    const violetPetal = this.glossy(0x9b6cf0, 0.35);
    const violetMid = this.glossy(0xffd84a, 0.4);
    const violetLeaf = this.glossy(0x3f9e34, 0.3);
    for (let i = 0; i < 14; i++) {
      const side = i % 2 ? 1 : -1;
      const z = 3 - Math.floor(i / 2) * 3.1;
      const off = 7.2 + (i % 3) * 1.3;
      const x = roadX(z) + side * off;
      const y = groundY(x, z);
      for (let k = 0; k < 3; k++) {
        const lf = add(new THREE.Mesh(leafGeo, violetLeaf));
        lf.position.set(x + (k - 1) * 0.5, y + 0.05, z + (k % 2) * 0.3);
        lf.rotation.set(-1.2, k * 2.1, 0);
        lf.scale.setScalar(0.55);
      }
      for (let f = 0; f < 2; f++) {
        const fx = x + (f - 0.5) * 0.9, fz = z + 0.4 + f * 0.3;
        const fh = 1.0 + (i % 3) * 0.15;
        for (let q = 0; q < 5; q++) {
          const a = (q / 5) * Math.PI * 2;
          const p = add(new THREE.Mesh(new THREE.SphereGeometry(0.26, 12, 8), violetPetal), false);
          p.scale.set(1, 1.25, 0.35);
          p.position.set(fx + Math.cos(a) * 0.27, y + fh + Math.sin(a) * 0.27, fz);
          p.rotation.z = a;
        }
        const mid = add(new THREE.Mesh(new THREE.SphereGeometry(0.12, 10, 8), violetMid), false);
        mid.position.set(fx, y + fh, fz + 0.08);
      }
    }

    // log tunnel landmark on the left, behind the edging
    const bark = new THREE.MeshStandardMaterial({ color: 0xa8703c, roughness: 0.75 });
    const barkDark = new THREE.MeshStandardMaterial({ color: 0x6e4422, roughness: 0.85 });
    const inside = new THREE.MeshStandardMaterial({ color: 0x2a1a0e, roughness: 1 });
    const lz = -15, lx = roadX(lz) - 13.5, ly = groundY(lx, lz);
    const log = new THREE.Group();
    const outer = new THREE.Mesh(new THREE.CylinderGeometry(2.6, 2.7, 6.5, 28, 1, true), bark);
    outer.rotation.x = Math.PI / 2;
    const hollow = new THREE.Mesh(new THREE.CylinderGeometry(1.85, 1.9, 6.6, 28, 1, true), inside);
    hollow.rotation.x = Math.PI / 2;
    const rimF = new THREE.Mesh(new THREE.RingGeometry(1.85, 2.6, 28), barkDark);
    rimF.position.z = 3.26;
    const rimB = rimF.clone();
    rimB.position.z = -3.26;
    rimB.rotation.y = Math.PI;
    log.add(outer, hollow, rimF, rimB);
    log.traverse((o) => { o.raycast = () => {}; o.castShadow = true; o.receiveShadow = true; });
    log.position.set(lx, ly + 2.55, lz);
    log.rotation.y = 0.55;
    G.add(log);

    G.traverse((o) => { o.raycast = () => {}; });
  }

  /** Show or hide the enchanted garden, hiding the realistic scenery in kids mode and restoring it after. */
  update(kids: boolean, camera: THREE.PerspectiveCamera, lead: THREE.Object3D | null, celebrating: boolean): void {
    if (!kids) {
      if (this.group.visible || this.hidden.length) {
        this.group.visible = false;
        this.glow.visible = false;
        this.bokeh.visible = false;
        for (const h of this.hidden) h.o.visible = h.v;
        this.hidden = [];
      }
      return;
    }
    this.build();
    this.group.visible = true;
    const world = this.scene.children.find((c) => c.children.some((k) => k.name === "realistic-forest"));
    if (world && !this.hidden.length) {
      const keep = world.children[0];
      const hide = (o: THREE.Object3D) => {
        if (!o.visible) return;
        this.hidden.push({ o, v: true });
        o.visible = false;
      };
      for (const c of world.children) if (c !== keep) hide(c);
      for (const c of this.scene.children) {
        if (c === world || c === this.group || c === this.glow || c === this.bokeh) continue;
        if (c.name === "kids-garden-props" || c.name === "kids-garden-disc") hide(c);
        if ((c as THREE.Mesh).isMesh && (c as THREE.Mesh).geometry?.type === "IcosahedronGeometry" && ((c as THREE.Mesh).material as THREE.Material).type === "ShaderMaterial") hide(c);
      }
    } else if (world) {
      for (const h of this.hidden) h.o.visible = false;
      const props = this.scene.getObjectByName("kids-garden-props");
      if (props && props.visible) { props.visible = false; }
    }
    this.bokeh.visible = true;
    this.bokeh.position.set(camera.position.x, camera.position.y + 20, camera.position.z);

    // soft golden glow behind the zombie
    const on = !!lead && lead.visible && !celebrating;
    this.glow.visible = on;
    if (lead && on) {
      const h = ((lead.userData.kidsHeight as number | undefined) ?? 2.8) * lead.scale.y;
      const centre = lead.position.clone().setY(lead.position.y + h * 0.52);
      const away = centre.clone().sub(camera.position).normalize();
      this.glow.position.copy(centre).addScaledVector(away, h * 0.35);
      this.glow.quaternion.copy(camera.quaternion);
      this.glow.scale.setScalar(h * 2.1);
    }
  }
}
