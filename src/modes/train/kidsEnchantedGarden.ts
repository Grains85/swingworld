import * as THREE from "three";
import { KidsGardenBackdrops, type GardenBackdrop } from "./kidsGardenBackdrops";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";

/**
 * Kids Garden Adventure: a miniature enchanted garden, rebuilt at every stop of the journey.
 * The layout is composed for the ready camera of that stop; adult mode restores the original world.
 */
export type GardenStop = { n: number; from: THREE.Vector3; heading: THREE.Vector3 };

function canvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement("canvas");
  c.width = w; c.height = h;
  return [c, c.getContext("2d")!];
}
function texture(c: HTMLCanvasElement): THREE.CanvasTexture {
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}
function random(seed: number): () => number {
  let s = (seed >>> 0) % 2147483646;
  if (s <= 0) s += 2147483645;
  return () => ((s = (s * 16807) % 2147483647) / 2147483647);
}

/** A pointed oval leaf, folded across its midrib and bent along its length, with a thin closed edge. */
function curvedLeaf(): THREE.BufferGeometry {
  const N = 32, M = 10;
  const pos: number[] = [], uv: number[] = [], idx: number[] = [];
  const layer = (N + 1) * (M + 1);
  for (let side = 0; side < 2; side++) {
    for (let i = 0; i <= N; i++) {
      const t = i / N;
      const w = 0.245 * Math.pow(Math.sin(Math.PI * t), 0.85) * (1.12 - 0.24 * t);
      for (let j = 0; j <= M; j++) {
        const u = -1 + (2 * j) / M;
        const x = 0.14 * t * t + u * w;
        const y = t - 0.035 * u * u * Math.sin(Math.PI * t);
        const arch = 0.20 * Math.sin(Math.PI * t) - 0.17 * t * t;
        const fold = -0.115 * Math.pow(Math.abs(u), 1.6) * Math.sin(Math.PI * t) + 0.012 * Math.sin(t * 22) * Math.abs(u) * Math.sin(Math.PI * t);
        pos.push(x, y, arch + fold + (side === 0 ? 0.004 : -0.004));
        uv.push((u + 1) / 2, t);
      }
    }
  }
  for (let i = 0; i < N; i++) for (let j = 0; j < M; j++) {
    const a = i * (M + 1) + j, b = a + 1, c = a + M + 1, d = c + 1;
    idx.push(a, b, c, b, d, c);
    idx.push(layer + a, layer + c, layer + b, layer + b, layer + c, layer + d);
  }
  for (let i = 0; i < N; i++) for (const j of [0, M]) {
    const a = i * (M + 1) + j, c = a + M + 1;
    if (j === 0) idx.push(a, c, layer + a, c, layer + c, layer + a);
    else idx.push(a, layer + a, c, c, layer + a, layer + c);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

function grassBlade(): THREE.BufferGeometry {
  const N = 10, pos: number[] = [], uv: number[] = [], idx: number[] = [];
  for (let i = 0; i <= N; i++) {
    const t = i / N;
    const w = 0.13 * Math.pow(1 - t, 0.8) * (0.65 + 0.7 * Math.sin(Math.PI * t * 0.8));
    for (let j = 0; j < 3; j++) {
      const u = j - 1;
      pos.push(0.28 * t * t + u * w, t, 0.12 * t * t + (j === 1 ? 0.035 * (1 - t) : 0));
      uv.push(j / 2, t);
    }
  }
  for (let i = 0; i < N; i++) for (let j = 0; j < 2; j++) {
    const a = i * 3 + j;
    idx.push(a, a + 1, a + 3, a + 1, a + 4, a + 3);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

export class KidsEnchantedGarden {
  readonly group = new THREE.Group();
  private readonly backdrops = new KidsGardenBackdrops();
  private backdrop: THREE.Mesh | null = null;
  private backdropAlpha = 0;
  private backdropShown: GardenBackdrop | null = null;
  private backdropShownStop = -1;
  private backdropTime = 0;
  private builtSplit = false;
  private readonly backdropLane = { value: 0 };
  private stopKey = "";
  private home: THREE.Vector3 | null = null;
  private hidden = new Map<THREE.Object3D, boolean>();
  private readonly glow: THREE.Mesh;
  private readonly bokeh: THREE.Mesh;
  private readonly celebrationBurst: THREE.Mesh;
  private readonly castShadowMat: THREE.MeshBasicMaterial;
  celebrationObject: THREE.Object3D | null = null;
  private readonly scene: THREE.Scene;
  private readonly shadowMat: THREE.MeshBasicMaterial;
  private readonly mats = new Map<string, THREE.MeshPhysicalMaterial>();
  private readonly leafGeo = curvedLeaf();
  private readonly grassGeo = grassBlade();
  private readonly leafMats: THREE.MeshPhysicalMaterial[];
  private readonly sphere: THREE.SphereGeometry;
  private postOriginal: unknown = null;
  private postKids: Record<string, unknown> | null = null;
  private envSaved: number | null = null;
  private fogSaved: { fog: THREE.Fog | THREE.FogExp2 } | null = null;
  /** Deterministic ready camera of the current stop, in world space. */
  readonly stageCamera = new THREE.PerspectiveCamera(52, 16 / 9, 0.1, 700);

  private readonly lowResolution: boolean;

  constructor(scene: THREE.Scene, lowResolution = false) {
    this.lowResolution = lowResolution;
    // At low raster resolutions, hundreds of small rounded ornaments share
    // this mesh. Keep their transforms and silhouettes, reduce tessellation.
    this.sphere = lowResolution ? new THREE.SphereGeometry(1, 7, 5) : new THREE.SphereGeometry(1, 24, 16);
    this.scene = scene;
    this.group.name = "kids-enchanted-garden";
    this.group.visible = false;
    scene.add(this.group);

    const [c, x] = canvas(256, 256);
    const g = x.createRadialGradient(128, 128, 4, 128, 128, 128);
    g.addColorStop(0, "rgba(255,244,171,.78)");
    g.addColorStop(0.35, "rgba(255,244,171,.52)");
    g.addColorStop(0.68, "rgba(255,240,160,.20)");
    g.addColorStop(1, "rgba(255,240,160,0)");
    x.fillStyle = g; x.fillRect(0, 0, 256, 256);
    this.glow = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: texture(c), transparent: true, depthWrite: false, toneMapped: false, fog: false }));
    this.glow.name = "kids-garden-glow";
    this.glow.renderOrder = 1;
    scene.add(this.glow);

    const [b, y] = canvas(1024, 512);
    const bg = y.createLinearGradient(0, 0, 0, 512);
    bg.addColorStop(0, "#2f7a2b");
    bg.addColorStop(0.30, "#438f31");
    bg.addColorStop(0.52, "#5da83a");
    bg.addColorStop(0.75, "#367f2a");
    bg.addColorStop(1, "#245f22");
    y.fillStyle = bg; y.fillRect(0, 0, 1024, 512);
    const rnd = random(11);
    // out-of-focus leaves and tall grass behind the bokeh
    y.save();
    y.filter = "blur(10px)";
    for (let i = 0; i < 75; i++) {
      const px = rnd() * 1024, base = 560, top = 40 + rnd() * 330;
      y.fillStyle = ["rgba(31,91,29,.55)", "rgba(84,151,43,.5)", "rgba(39,112,34,.6)", "rgba(112,171,50,.35)"][i % 4];
      y.beginPath(); y.moveTo(px - 25, base);
      y.quadraticCurveTo(px - 10, top + 100, px + (rnd() - 0.5) * 150, top);
      y.quadraticCurveTo(px + 25, top + 150, px + 30, base);
      y.fill();
    }
    y.restore();
    const sun = y.createRadialGradient(930, 30, 5, 930, 30, 430);
    sun.addColorStop(0, "rgba(190,226,100,.55)");
    sun.addColorStop(1, "rgba(100,170,50,0)");
    y.fillStyle = sun; y.fillRect(0, 0, 1024, 512);
    for (let i = 0; i < 110; i++) {
      const px = rnd() * 1024, py = 40 + rnd() * 390, r = 7 + Math.pow(rnd(), 1.6) * 39;
      const rg = y.createRadialGradient(px, py, 0, px, py, r);
      const a = 0.25 + rnd() * 0.48;
      rg.addColorStop(0, "rgba(155,209,90," + (a * 0.85).toFixed(3) + ")");
      rg.addColorStop(0.72, "rgba(155,209,90," + a.toFixed(3) + ")");
      rg.addColorStop(1, "rgba(155,209,90,0)");
      y.fillStyle = rg;
      y.beginPath(); y.arc(px, py, r, 0, Math.PI * 2); y.fill();
    }
    const behind = y.createRadialGradient(512, 512 * 0.34, 4, 512, 512 * 0.34, 150);
    behind.addColorStop(0, "rgba(222,232,112,.92)");
    behind.addColorStop(0.40, "rgba(198,218,91,.68)");
    behind.addColorStop(1, "rgba(155,209,90,0)");
    y.fillStyle = behind; y.fillRect(0, 0, 1024, 512);
    this.bokeh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: texture(b), toneMapped: false, fog: false, depthWrite: false, depthTest: false }));
    this.bokeh.name = "kids-garden-bokeh";
    this.bokeh.renderOrder = -1000;
    this.bokeh.frustumCulled = false;
    scene.add(this.bokeh);

    // ---- softly blurred tall background grass, with overreaching blades and hanging dew
    {
      const [c2, q] = canvas(1920, 1080);
      const base = q.createLinearGradient(0, 0, 0, 1080);
      base.addColorStop(0, "#176b3c"); base.addColorStop(0.35, "#258d3c");
      base.addColorStop(0.65, "#207f38"); base.addColorStop(1, "#155f2d");
      q.fillStyle = base; q.fillRect(0, 0, 1920, 1080);
      const rndB = random(414);
      q.save(); q.filter = "blur(13px)";
      for (let i = 0; i < 45; i++) {
        const px = rndB() * 1920, py = rndB() * 650, r = 15 + rndB() * 65;
        q.fillStyle = ["rgba(105,190,75,.30)", "rgba(150,215,100,.23)", "rgba(10,85,55,.32)"][i % 3];
        q.beginPath(); q.arc(px, py, r, 0, Math.PI * 2); q.fill();
      }
      q.restore();
      const blade = (pts: number[][], width: number, col: string, light: string, blur: number): void => {
        const curve = (t: number): [number, number] => {
          const v = 1 - t;
          return [0, 1].map(j => v*v*v*pts[0][j] + 3*v*v*t*pts[1][j] + 3*v*t*t*pts[2][j] + t*t*t*pts[3][j]) as [number, number];
        };
        q.save(); q.filter = "blur(" + blur + "px)";
        for (const half of [-1, 1]) {
          q.beginPath();
          for (let k = 0; k <= 40; k++) { const p = curve(k / 40); q.lineTo(p[0], p[1]); }
          for (let k = 40; k >= 0; k--) {
            const t = k / 40, p = curve(t), p2 = curve(Math.min(1, t + .005)), p1 = curve(Math.max(0, t - .005));
            const dx = p2[0] - p1[0], dy = p2[1] - p1[1], len = Math.hypot(dx, dy) || 1;
            const w = width * Math.pow(1 - t, .72) * (.72 + .28 * Math.sin(Math.PI * t));
            q.lineTo(p[0] - dy / len * w * half, p[1] + dx / len * w * half);
          }
          q.closePath(); q.fillStyle = half < 0 ? col : light; q.fill();
        }
        q.restore();
      };
      for (let layer = 0; layer < 2; layer++) for (let i = 0; i < 25; i++) {
        const px = -60 + i / 24 * 2040 + (rndB() - .5) * 90;
        const central = Math.abs(px - 960) < 280;
        const by = 650 + rndB() * 110;
        const height = 1080 * (.60 + rndB() * .10);
        let ty = by - height;
        if (central) ty = Math.max(ty, 90 + rndB() * 125);
        const lean = (rndB() - .5) * 330;
        const palette = layer === 0
          ? [["#105d36", "#176e38"], ["#176c39", "#237e3d"], ["#0e5033", "#155f35"]]
          : [["#1b7135", "#2b9140"], ["#25843a", "#43a444"], ["#104e32", "#176d38"], ["#337f31", "#65b145"]];
        const pal = palette[i % palette.length];
        blade([[px, 1120], [px - lean * .25, 1120 - (1120 - ty) * .45], [px + lean * .45, ty + (1120 - ty) * .28], [px + lean, ty]],
          30 + rndB() * 43, pal[0], pal[1], layer === 0 ? 10 : 6);
      }
      // three broad, soft sunlight shafts from the upper right belong to the background
      q.save(); q.filter = "blur(16px)";
      q.globalCompositeOperation = "screen";
      for (const [x1, y1, x2, y2] of [[1540, 760, 1770, 700], [1030, 820, 1320, 820], [560, 700, 840, 770]]) {
        const ray = q.createLinearGradient(1420, 54, (x1 + x2) / 2, (y1 + y2) / 2);
        ray.addColorStop(0, "rgba(255,242,163,.62)");
        ray.addColorStop(.45, "rgba(255,242,163,.38)");
        ray.addColorStop(1, "rgba(255,242,163,0)");
        q.fillStyle = ray; q.beginPath();
        q.moveTo(1390, 40); q.lineTo(1450, 60);
        q.lineTo(x2, y2); q.lineTo(x1, y1); q.closePath(); q.fill();
      }
      q.restore();
      const corners = [
        [[2050, -40], [1810, -20], [1560, 35], [1430, 205]],
        [[2010, -90], [1900, 90], [1810, 160], [1760, 310]],
        [[-130, -30], [120, -30], [300, 25], [440, 170]],
        [[-80, -100], [45, 80], [100, 160], [145, 285]],
      ];
      corners.forEach((p, i) => {
        blade(p, i % 2 ? 42 : 65, i % 2 ? "#176d36" : "#226f2f", i % 2 ? "#3e9b3c" : "#65ad42", 4.5);
        if (i % 2 === 0) {
          const [dx, dy] = p[3];
          q.save(); q.filter = "blur(3px)";
          q.beginPath(); q.moveTo(dx, dy - 5);
          q.bezierCurveTo(dx - 8, dy + 25, dx - 24, dy + 38, dx - 22, dy + 57);
          q.bezierCurveTo(dx - 20, dy + 88, dx + 25, dy + 88, dx + 25, dy + 56);
          q.bezierCurveTo(dx + 25, dy + 36, dx + 7, dy + 17, dx, dy - 5);
          const dg = q.createLinearGradient(dx - 22, dy, dx + 22, dy + 80);
          dg.addColorStop(0, "rgba(185,243,225,.92)"); dg.addColorStop(.5, "rgba(100,190,165,.75)"); dg.addColorStop(1, "rgba(220,255,240,.95)");
          q.fillStyle = dg; q.fill();
          q.fillStyle = "rgba(255,255,255,.95)"; q.beginPath(); q.ellipse(dx + 8, dy + 43, 5, 10, .3, 0, Math.PI * 2); q.fill();
          q.restore();
        }
      });
      {
        const sx = 1920 * .74, sy = 1080 * .05;
        const sunLight = q.createRadialGradient(sx, sy, 0, sx, sy, 1080 * .275);
        sunLight.addColorStop(0, "rgba(255,242,163,.72)");
        sunLight.addColorStop(.22, "rgba(255,242,163,.55)");
        sunLight.addColorStop(.55, "rgba(255,242,163,.27)");
        sunLight.addColorStop(1, "rgba(255,242,163,0)");
        q.save(); q.globalCompositeOperation = "screen";
        q.fillStyle = sunLight; q.fillRect(0,0,1920,1080);
        q.globalCompositeOperation = "multiply";
        const outer = q.createLinearGradient(0,0,1920,0);
        outer.addColorStop(0,"rgb(177,204,222)");
        outer.addColorStop(.20,"rgb(216,230,237)");
        outer.addColorStop(.43,"rgb(255,255,255)");
        outer.addColorStop(.70,"rgb(255,255,255)");
        outer.addColorStop(.87,"rgb(226,235,237)");
        outer.addColorStop(1,"rgb(185,209,224)");
        q.fillStyle=outer;q.fillRect(0,0,1920,1080);
        q.restore();
      }
      const bm = this.bokeh.material as THREE.MeshBasicMaterial;
      bm.map?.dispose(); bm.map = texture(c2); bm.needsUpdate = true;

      // ---- large, defocused foreground: broad leaves and a violet entering from the lower corners
      const [fc, fq] = canvas(1920, 1080);
      fq.save(); fq.filter = "blur(11px) brightness(.88) saturate(1.05)";
      const frontLeaf = (bx: number, by: number, tx: number, ty: number, width: number, dark: string, light: string): void => {
        const angle = Math.atan2(ty - by, tx - bx), len = Math.hypot(tx - bx, ty - by);
        fq.save(); fq.translate(bx, by); fq.rotate(angle);
        const path = new Path2D();
        path.moveTo(0, 0);
        path.bezierCurveTo(len * .15, -width * 1.25, len * .65, -width * 1.1, len, 0);
        path.bezierCurveTo(len * .65, width * .95, len * .2, width * 1.1, 0, 0);
        const gr = fq.createLinearGradient(0, -width, 0, width);
        gr.addColorStop(0, light); gr.addColorStop(.48, "#24963b"); gr.addColorStop(.52, "#187e35"); gr.addColorStop(1, dark);
        fq.fillStyle = gr; fq.fill(path);
        fq.strokeStyle = "rgba(125,204,80,.72)"; fq.lineWidth = 10;
        fq.beginPath(); fq.moveTo(0, 0); fq.lineTo(len, 0); fq.stroke();
        fq.lineWidth = 6; fq.strokeStyle = "rgba(100,183,66,.5)";
        for (let k = 1; k < 7; k++) {
          const xx = len * k / 8;
          for (const side of [-1, 1]) { fq.beginPath(); fq.moveTo(xx, 0); fq.quadraticCurveTo(xx + 40, side * width * .3, xx + 115, side * width * .72); fq.stroke(); }
        }
        for (const [u, v, r] of [[.40, -.32, 22], [.62, .25, 15], [.77, -.18, 12]]) {
          fq.fillStyle = "rgba(190,244,225,.72)"; fq.beginPath(); fq.ellipse(len*u, width*v, r*1.25, r, 0, 0, Math.PI*2); fq.fill();
          fq.fillStyle = "#ffffff"; fq.beginPath(); fq.arc(len*u + r*.3, width*v - r*.3, r*.28, 0, Math.PI*2); fq.fill();
        }
        fq.restore();
      };
      frontLeaf(-120, 960, 250, 650, 115, "#105d32", "#2c9d3c");
      frontLeaf(-140, 1150, 270, 770, 165, "#0c502d", "#47b342");

      fq.translate(65, 35);
      // violet and clover entering from the lower right
      fq.strokeStyle = "#176e36"; fq.lineWidth = 25; fq.lineCap = "round";
      fq.beginPath(); fq.moveTo(1950, 1130); fq.quadraticCurveTo(1830, 990, 1745, 875); fq.stroke();
      for (let k = 0; k < 3; k++) {
        const a = -2.6 + k * 1.1;
        const cx = 1880 + Math.cos(a) * 120, cy = 1050 + Math.sin(a) * 105;
        fq.fillStyle = ["#167d38", "#218f3c", "#126735"][k];
        fq.beginPath(); fq.ellipse(cx, cy, 105, 85, a, 0, Math.PI * 2); fq.fill();
      }
      for (let k = 0; k < 5; k++) {
        const a = -Math.PI / 2 + k * Math.PI * 2 / 5;
        const cx = 1745 + Math.cos(a) * 78, cy = 875 + Math.sin(a) * 78;
        const gr = fq.createRadialGradient(cx + 25, cy - 30, 5, cx, cy, 95);
        gr.addColorStop(0, k % 2 ? "#a568ef" : "#b77cf5"); gr.addColorStop(1, "#642bbd");
        fq.fillStyle = gr; fq.beginPath(); fq.ellipse(cx, cy, 91, 68, a, 0, Math.PI * 2); fq.fill();
      }
      fq.fillStyle = "#ffc928"; fq.beginPath(); fq.arc(1745, 875, 29, 0, Math.PI * 2); fq.fill();
      fq.restore();
      const front = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: texture(fc), transparent: true, depthTest: false, depthWrite: false, toneMapped: false, fog: false }));
      front.name = "kids-garden-defocused-foreground";
      front.renderOrder = 35; front.frustumCulled = false; front.raycast = () => {};
      this.bokeh.add(front);
    }

    const [bc, bx] = canvas(512, 512);
    for (let i = 0; i < 12; i++) {
      const a = -Math.PI / 2 + i * Math.PI / 6;
      const col = i % 2 === 0 ? "255,244,173" : "255,228,91";
      const grad = bx.createRadialGradient(256, 256, 12, 256, 256, 256);
      grad.addColorStop(0, "rgba(" + col + ",.55)");
      grad.addColorStop(0.40, "rgba(" + col + ",.40)");
      grad.addColorStop(0.72, "rgba(" + col + ",.16)");
      grad.addColorStop(1, "rgba(" + col + ",0)");
      bx.fillStyle = grad;
      bx.beginPath();
      bx.moveTo(256, 256);
      bx.lineTo(256 + Math.cos(a - Math.PI / 24) * 254, 256 + Math.sin(a - Math.PI / 24) * 254);
      bx.lineTo(256 + Math.cos(a + Math.PI / 24) * 254, 256 + Math.sin(a + Math.PI / 24) * 254);
      bx.closePath(); bx.fill();
    }
    this.celebrationBurst = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: texture(bc), transparent: true, depthWrite: false, depthTest: false, toneMapped: false, fog: false }));
    this.celebrationBurst.name = "kids-garden-celebration-burst";
    this.celebrationBurst.visible = false;
    this.celebrationBurst.frustumCulled = false;
    this.celebrationBurst.renderOrder = 20;
    this.celebrationBurst.raycast = () => {};
    const dim = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({
      color: 0x000000, transparent: true, opacity: .25, depthWrite: false, depthTest: false, toneMapped: false, fog: false,
    }));
    dim.name = "kids-garden-celebration-dim";
    dim.renderOrder = 19; dim.frustumCulled = false; dim.raycast = () => {};
    this.celebrationBurst.add(dim);
    scene.add(this.celebrationBurst);

    const [s, z] = canvas(128, 128);
    const sg = z.createRadialGradient(64, 64, 2, 64, 64, 64);
    sg.addColorStop(0, "rgba(12,48,30,.65)");
    sg.addColorStop(0.45, "rgba(12,48,30,.43)");
    sg.addColorStop(0.75, "rgba(12,48,30,.16)");
    sg.addColorStop(1, "rgba(5,30,18,0)");
    z.fillStyle = sg; z.fillRect(0, 0, 128, 128);
    const [cs, cz] = canvas(128, 128);
    const cg = cz.createRadialGradient(64, 64, 2, 64, 64, 64);
    cg.addColorStop(0, "rgba(12,48,30,.46)"); cg.addColorStop(.5, "rgba(12,48,30,.34)");
    cg.addColorStop(.8, "rgba(12,48,30,.07)"); cg.addColorStop(1, "rgba(5,40,25,0)");
    cz.fillStyle = cg; cz.fillRect(0, 0, 128, 128);
    this.castShadowMat = new THREE.MeshBasicMaterial({ map: texture(cs), transparent: true, depthWrite: false, toneMapped: false, fog: false, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 });
    this.shadowMat = new THREE.MeshBasicMaterial({ map: texture(s), transparent: true, depthWrite: false, toneMapped: false, fog: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });

    const leafColors = [["#2e8b2b", "#4caa35", "#6cc644"], ["#287c29", "#3e9d2f", "#5dba3b"], ["#358f2b", "#57b538", "#6cc644"]];
    this.leafMats = leafColors.map((cols) => {
      const [lc, l] = canvas(256, 512);
      const lg = l.createLinearGradient(0, 0, 256, 0);
      lg.addColorStop(0, cols[0]); lg.addColorStop(0.48, cols[1]); lg.addColorStop(0.52, cols[2]); lg.addColorStop(1, cols[0]);
      l.fillStyle = lg; l.fillRect(0, 0, 256, 512);
      l.strokeStyle = "rgba(28,100,29,.38)"; l.lineWidth = 5;
      l.lineCap = "round";
      for (let k = 0; k < 9; k++) {
        const yy = 470 - k * 49;
        for (const side of [-1, 1]) {
          l.beginPath(); l.moveTo(128, yy);
          l.quadraticCurveTo(128 + side * 60, yy - 25, 128 + side * 128, yy - 85);
          l.stroke();
        }
      }
      l.strokeStyle = "rgba(133,209,83,.85)"; l.lineWidth = 2.6;
      for (let k = 0; k < 9; k++) {
        const yy = 468 - k * 49;
        for (const side of [-1, 1]) {
          l.beginPath(); l.moveTo(128, yy);
          l.quadraticCurveTo(128 + side * 60, yy - 25, 128 + side * 128, yy - 85);
          l.stroke();
        }
      }
      l.strokeStyle = "#8bd85a"; l.lineWidth = 7;
      l.beginPath(); l.moveTo(128, 512); l.lineTo(128, 0); l.stroke();
      l.strokeStyle = "rgba(36,112,30,.8)"; l.lineWidth = 2;
      l.beginPath(); l.moveTo(133, 512); l.lineTo(130, 0); l.stroke();
      const leafMat = new THREE.MeshPhysicalMaterial({ map: texture(lc), color: 0xffffff, roughness: 0.32, clearcoat: 0.85, clearcoatRoughness: 0.2, envMapIntensity: 0.65, side: THREE.DoubleSide, fog: false });
      leafMat.onBeforeCompile = (shader) => {
        shader.vertexShader = "varying float vKidsLeafX;\nvarying float vKidsLeafY;\n" + shader.vertexShader.replace("#include <begin_vertex>",
          "#include <begin_vertex>\nvKidsLeafX = uv.x; vKidsLeafY = uv.y;");
        shader.fragmentShader = "varying float vKidsLeafX;\nvarying float vKidsLeafY;\n" + shader.fragmentShader.replace("#include <opaque_fragment>",
          "float leafDir = dot(normalize(normal), normalize(vec3(0.72, 0.62, 0.32)));\noutgoingLight *= mix(vec3(0.52, 0.68, 0.66), vec3(1.0, 1.08, 0.94), smoothstep(-0.35, 0.55, leafDir));\noutgoingLight *= vec3(0.80, 0.85, 0.90);\noutgoingLight += outgoingLight * vec3(0.30, 0.24, 0.02) * smoothstep(0.35, 0.95, leafDir);\n#include <opaque_fragment>");
      };
      leafMat.customProgramCacheKey = () => "kids-directional-leaf";
      return leafMat;

    });
  }

  /** Deep red edging and mushroom caps, consistent after tone mapping, with glossy shading retained. */
  private deepRed(rough = 0.3): THREE.MeshPhysicalMaterial {
    const key = "deep-red:" + rough;
    let m = this.mats.get(key);
    if (m) return m;
    m = new THREE.MeshPhysicalMaterial({ color: 0xd8322f, roughness: rough, clearcoat: 0.65, clearcoatRoughness: 0.2, envMapIntensity: 0.5, fog: false, toneMapped: false });
    m.onBeforeCompile = (shader) => {
      shader.fragmentShader = shader.fragmentShader.replace("#include <opaque_fragment>", [
        "float redDir = dot(normalize(normal), normalize(vec3(0.72, 0.58, 0.38)));",
        "float redSide = smoothstep(-0.55, 0.60, redDir);",
        "float redShade = mix(0.48, 1.06, redSide);",
        "vec3 redBase = vec3(0.6867, 0.0319, 0.0278);",
        "float redGloss = smoothstep(0.20, 0.65, min(outgoingLight.g, outgoingLight.b));",
        "outgoingLight = mix(redBase * redShade, vec3(1.0, 0.72, 0.66), redGloss * 0.45);",
        "outgoingLight += vec3(0.10, 0.075, 0.015) * smoothstep(0.55, 0.95, redDir);",
...(rough < 0.3 ? [
        "float redRim = pow(1.0 - abs(normalize(normal).z), 2.2) * smoothstep(-0.1, 0.7, normalize(normal).x * 0.7 + normalize(normal).y * 0.7);",
        "outgoingLight = mix(outgoingLight, vec3(1.0, 0.72, 0.28), redRim * 0.72);",
 ] : []),
        ...(rough === 0.32 ? [
        "float railTop = abs(normalize(normal).y);",
        "float railFront = abs(normalize(normal).z);",
        "float railLight = mix(0.88, 1.08, smoothstep(0.10, 0.90, max(railTop, railFront * 0.72)));",
        "outgoingLight = vec3(0.72, 0.012, 0.014) * railLight;",
        ] : []),
        "#include <opaque_fragment>"
      ].join("\n"));
    };
    m.customProgramCacheKey = () => rough < 0.3 ? "kids-deep-red-mushroom-r16j" : "kids-deep-red-rail-r16j";
    this.mats.set(key, m);
    return m;
  }

  private mat(color: number, rough = 0.3): THREE.MeshPhysicalMaterial {
    const key = color + ":" + rough;
    let m = this.mats.get(key);
    if (!m) {
      m = new THREE.MeshPhysicalMaterial({ color, roughness: rough, metalness: 0, clearcoat: rough < 0.5 ? 0.8 : 0.15, clearcoatRoughness: 0.2, envMapIntensity: 0.35, fog: false, toneMapped: false });
      m.onBeforeCompile = (shader) => {
        shader.vertexShader = "varying vec4 vKidsPropClip;\n" + shader.vertexShader.replace("#include <project_vertex>",
          "#include <project_vertex>\nvKidsPropClip = gl_Position;");
        shader.fragmentShader = "varying vec4 vKidsPropClip;\n" + shader.fragmentShader;
        shader.fragmentShader = shader.fragmentShader.replace("#include <opaque_fragment>", [
          "vec3 kidsN = normalize(normal);",
          "float kidsD = dot(kidsN, normalize(vec3(0.72, 0.62, 0.32)));",
          "float kidsL = smoothstep(-0.32, 0.46, kidsD);",
          "outgoingLight = mix(diffuseColor.rgb * vec3(0.40, 0.49, 0.57), diffuseColor.rgb * 1.03, kidsL);",
          "float kidsRim = smoothstep(0.55, 0.98, kidsD);",
          "outgoingLight = mix(outgoingLight, outgoingLight * vec3(1.0, 0.946, 0.678) + diffuseColor.rgb * vec3(0.18, 0.16, 0.04), kidsRim * 0.85);",
          "float kidsFresnel = pow(1.0 - abs(kidsN.z), 2.0) * smoothstep(0.1, 0.8, kidsN.x * 0.7 + kidsN.y * 0.7);",
          "outgoingLight += diffuseColor.rgb * vec3(0.28, 0.21, 0.08) * kidsFresnel;",
          "float kidsOuter = smoothstep(0.20, 0.46, abs(vKidsPropClip.x / vKidsPropClip.w * 0.5));",
          "float kidsGreen = step(diffuseColor.r * 1.25, diffuseColor.g) * step(diffuseColor.b * 1.35, diffuseColor.g);",
          "outgoingLight = mix(outgoingLight, outgoingLight * vec3(0.70, 0.81, 0.96) + vec3(0.001, 0.006, 0.004), kidsOuter * kidsGreen * 0.85);",
          "#include <opaque_fragment>"
        ].join("\n"));
      };
      m.customProgramCacheKey = () => "kids-directional-props-r16i";
      this.mats.set(key, m);
    }
    return m;
  }

  /** Camera pose shared by the scenery layout; the ready camera in GardenAdventureMode uses the same pose. */
  static pose(stop: GardenStop, camera: THREE.PerspectiveCamera, aspect: number): void {
    const f = stop.heading.clone().setY(0).normalize();
    camera.position.copy(stop.from).addScaledVector(f, -6.9);
    camera.position.y = stop.from.y + 3.5;
    camera.fov = 52;
    camera.aspect = aspect;
    camera.up.set(0, 1, 0);
    const look = stop.from.clone().addScaledVector(f, 15);
    look.y = stop.from.y + 0.55;
    camera.lookAt(look);
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld(true);
  }

  private clear(): void {
    const geos = new Set<THREE.BufferGeometry>();
    this.group.traverse((o) => {
      const m = o as THREE.Mesh;
      if (!m.isMesh) return;
      if (m.userData.owned) geos.add(m.geometry);
      if (m.userData.ownedMaterial) {
        const mat = m.material as THREE.MeshBasicMaterial;
        mat.map?.dispose(); mat.dispose();
      }
    });
    for (const g of geos) g.dispose();
    this.group.clear();
  }

  private build(stop: GardenStop, aspect: number): void {
    this.clear();
    const G = this.group;
    const f = stop.heading.clone().setY(0).normalize();
    KidsEnchantedGarden.pose(stop, this.stageCamera, aspect);
    G.position.copy(this.stageCamera.position); G.position.y = stop.from.y;
    G.rotation.set(0, Math.atan2(-f.x, -f.z), 0);
    this.home = G.position.clone();
    G.updateMatrixWorld(true);

    // local camera: origin on the lawn below the camera, looking toward -z
    const cam = new THREE.PerspectiveCamera(52, aspect, 0.1, 700);
    cam.position.set(0, 3.5, 0);
    const look = new THREE.Vector3(0, 0.55, -21.9);
    cam.lookAt(look);
    cam.updateProjectionMatrix(); cam.updateMatrixWorld(true);
    const tan = Math.tan(THREE.MathUtils.degToRad(26));
    const at = (sx: number, sy: number, depth: number): THREE.Vector3 =>
      cam.localToWorld(new THREE.Vector3((sx * 2 - 1) * tan * aspect * depth, (1 - sy * 2) * tan * depth, -depth));
    const ground = (sx: number, sy: number): THREE.Vector3 => {
      const p = at(sx, sy, 1);
      const dir = p.sub(cam.position);
      if (dir.y > -0.025) dir.y = -0.025;
      return cam.position.clone().addScaledVector(dir, -cam.position.y / dir.y);
    };
    const project = (p: THREE.Vector3): { x: number; y: number } => {
      const q = p.clone().project(cam);
      return { x: (q.x + 1) / 2, y: (1 - q.y) / 2 };
    };
    /** Position at a screen x, standing on the lawn at a given depth. */
    const side = (sx: number, depth: number): THREE.Vector3 => {
      // horizontal position follows the camera's horizontal spread
      return new THREE.Vector3((sx * 2 - 1) * tan * aspect * depth, 0, -depth);
    };
    const rnd = random(9173 + stop.n * 7717);
    const rr = (a: number, b: number) => a + (b - a) * rnd();
    const cycle = stop.n + Math.floor(stop.n / 6);
    const layout = ((cycle % 3) + 3) % 3;

    const put = (parent: THREE.Object3D, geo: THREE.BufferGeometry, mat: THREE.Material, x = 0, y = 0, z = 0, sx = 1, sy = sx, sz = sx): THREE.Mesh => {
      const m = new THREE.Mesh(geo, mat);
      m.position.set(x, y, z); m.scale.set(sx, sy, sz);
      m.castShadow = true; m.receiveShadow = true;
      parent.add(m);
      return m;
    };
    const ball = (p: THREE.Object3D, color: number, x: number, y: number, z: number, sx: number, sy = sx, sz = sx) =>
      put(p, this.sphere, this.mat(color), x, y, z, sx, sy, sz);
    const owned = (m: THREE.Mesh) => { m.userData.owned = true; return m; };
    const shadowGeo = new THREE.PlaneGeometry(2, 2);
    shadowGeo.rotateX(-Math.PI / 2);
    const shadow = (p: THREE.Vector3, rx: number, rz: number, cast = true): void => {
      const m = put(G, shadowGeo, this.shadowMat, p.x - rx * 0.14, 0.041, p.z + rz * 0.10, rx * .92, 1, rz * .82);
      m.castShadow = false; m.receiveShadow = false; m.renderOrder = 4;
      m.userData.noMerge = true;
      if (!cast) return;
      const sp = project(new THREE.Vector3(p.x, 0, p.z));
      // a short, soft shadow reaching down-left by roughly 5 % of the frame height
      const c = ground(sp.x - .014, sp.y + .023);
      const end = ground(sp.x - .028, sp.y + .046);
      const length = Math.min(Math.max(rz * 1.8, end.z - p.z), rz * 3.5);
      const z = (p.z + Math.max(c.z, p.z)) * .5;
      const castMesh = put(G, shadowGeo, this.castShadowMat, (p.x + c.x) * .5, .039, z,
        rx * .92, 1, Math.max(rz * .65, length * .68));
      castMesh.rotation.y = -.48;
      castMesh.castShadow = false; castMesh.receiveShadow = false; castMesh.renderOrder = 3;
      castMesh.userData.noMerge = true;
    };
    const sub = (name: string, p: THREE.Vector3, scale = 1, ry = 0): THREE.Group => {
      const o = new THREE.Group(); o.name = name; o.position.copy(p); o.scale.setScalar(scale); o.rotation.y = ry; G.add(o); return o;
    };
    const tubeBetween = (p: THREE.Object3D, pts: THREE.Vector3[], r: number, color: number): THREE.Mesh =>
      owned(put(p, new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), this.lowResolution ? 10 : 24, r, this.lowResolution ? 5 : 10, false), this.mat(color)));

    // ---- lawn: curved mowing stripes, with real cast shadows on a separate shadow layer
    const lawnMat = new THREE.MeshBasicMaterial({ color: 0xffffff, fog: false, toneMapped: false, transparent: true, depthWrite: true });
    lawnMat.onBeforeCompile = (shader) => {
      shader.uniforms.uBackdropLane = this.backdropLane;
      shader.uniforms.uLawnA = { value: new THREE.Color(0x91cf39) };
      shader.uniforms.uLawnB = { value: new THREE.Color(0xacdc48) };
      shader.vertexShader = "varying vec3 vGarden; varying vec4 vGardenClip;\n" + shader.vertexShader
        .replace("#include <begin_vertex>", "#include <begin_vertex>\nvGarden = position;")
        .replace("#include <project_vertex>", "#include <project_vertex>\nvGardenClip = gl_Position;");
      shader.fragmentShader = "varying vec3 vGarden; varying vec4 vGardenClip; uniform vec3 uLawnA; uniform vec3 uLawnB; uniform float uBackdropLane;\n" +
        "float kidsBorder(float y) {\n if(y <= 0.4700) return 0.3750;\n if(y <= 0.4950) return mix(0.3750, 0.3800, smoothstep(0.4700, 0.4950, y));\n if(y <= 0.5250) return mix(0.3800, 0.3950, smoothstep(0.4950, 0.5250, y));\n if(y <= 0.5700) return mix(0.3950, 0.3850, smoothstep(0.5250, 0.5700, y));\n if(y <= 0.6200) return mix(0.3850, 0.3550, smoothstep(0.5700, 0.6200, y));\n if(y <= 0.6750) return mix(0.3550, 0.3050, smoothstep(0.6200, 0.6750, y));\n if(y <= 0.7350) return mix(0.3050, 0.2550, smoothstep(0.6750, 0.7350, y));\n if(y <= 0.8050) return mix(0.2550, 0.2200, smoothstep(0.7350, 0.8050, y));\n if(y <= 0.8950) return mix(0.2200, 0.1900, smoothstep(0.8050, 0.8950, y));\n if(y <= 1.0000) return mix(0.1900, 0.1750, smoothstep(0.8950, 1.0000, y));\n if(y <= 1.1400) return mix(0.1750, 0.1650, smoothstep(1.0000, 1.1400, y));\n return 0.1650;\n}\n\nfloat kidsHash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }\nfloat kidsNoise(vec2 p) {\n  vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);\n  return mix(mix(kidsHash(i), kidsHash(i + vec2(1.0,0.0)), f.x), mix(kidsHash(i + vec2(0.0,1.0)), kidsHash(i + vec2(1.0,1.0)), f.x), f.y);\n}\n" + shader.fragmentShader.replace("#include <color_fragment>", "#include <color_fragment>\n" + "\nfloat gd = -vGarden.z + 50.0;\nfloat gx = vGarden.x;\nvec2 scr = vec2(vGardenClip.x, -vGardenClip.y) / vGardenClip.w * 0.5 + 0.5;\nfloat edge = kidsBorder(scr.y);\nfloat crossLane = (scr.x - edge) / max(0.05, 1.0 - 2.0 * edge);\nfloat laneT = (scr.y - 0.46) / 0.54;\nfloat sweep = 0.16 * sin(laneT * 5.2 + 0.2);\nfloat stripe = (crossLane + sweep) * 6.0 + 0.18;\nfloat wave = sin(stripe * 3.141593);\nfloat aa = max(fwidth(wave), 0.035);\nfloat gb = smoothstep(-aa, aa, wave);\nvec3 turf = mix(uLawnA, uLawnB, gb);\nfloat broad = kidsNoise(vec2(gx, gd) * 1.7);\nfloat fine = kidsNoise(vec2(gx * 17.0, gd * 12.0));\nfloat bladeN = kidsNoise(vec2(gx * 48.0 + gd * 9.0, gd * 23.0));\nfloat nx = kidsNoise(vec2((gx + .018) * 48.0 + gd * 9.0, gd * 23.0)) - bladeN;\nfloat ny = kidsNoise(vec2(gx * 48.0 + (gd + .018) * 9.0, (gd + .018) * 23.0)) - bladeN;\nfloat nearTurf = 1.0 - smoothstep(12.0, 28.0, gd);\nvec3 turfN = normalize(vec3(-nx * 1.8, 1.0, -ny * 1.8));\nfloat turfLight = dot(turfN, normalize(vec3(.65, .72, -.25))) - .72;\nturf *= 0.985 + (broad - .5) * .045 + nearTurf * ((fine - .5) * .12 + (bladeN - .5) * .12 + turfLight * .14);\nfloat backLane = .47 - .065 * sqrt(max(0.0, 1.0 - pow((scr.x-.5)/.125,2.0)));\nfloat innerDist = scr.y >= .47 ? min(scr.x-edge,1.0-edge-scr.x) : (abs(scr.x-.5)<.125 ? scr.y-backLane : -1.0);\nfloat along = 1.0;\nfloat edgeShade = (1.0 - smoothstep(0.0, .027, innerDist)) * along;\nturf *= 1.0 - .17 * edgeShade;\nfloat outside = 1.0 - smoothstep(-.012, .001, innerDist);\nturf = mix(turf, mix(vec3(.035,.245,.065), vec3(.055,.315,.075), broad * .7 + fine * .3), outside * along * .88);\n" +
        `
float sunAngle = atan((scr.y-.55)/.32, (scr.x-.505)*1.777778/.325);
vec2 sunP = vec2((scr.x-.505)*1.777778/.325, (scr.y-.55)/.32);
float sunR = length(sunP);
sunR += .075*sin(sunAngle*3.0+.6)+.045*sin(sunAngle*5.0+1.7);
float sunPatch = 1.0-smoothstep(.40,1.12,sunR);
float sideSun = smoothstep(.20,.43,abs(scr.x-.5));
vec3 unlitTurf = turf*mix(vec3(1.0),vec3(.74,.81,.95),sideSun);
vec3 sunlit = min(turf*vec3(1.366,1.292,.927),vec3(.95));
turf = mix(unlitTurf,sunlit,sunPatch);
float farEdge = .423 + .010*sin(scr.x*19.0) + .006*sin(scr.x*37.0+1.3);
turf = mix(turf, vec3(.018,.19,.055), (1.0-smoothstep(.385,.45,scr.y))*.88);
diffuseColor.rgb = turf;
diffuseColor.a = smoothstep(farEdge-.058,farEdge,scr.y);
if (uBackdropLane > 0.5) {
 diffuseColor.a *= smoothstep(-0.003,0.003,innerDist);
 if (diffuseColor.a < 0.01) discard;
}
`);
    };
    lawnMat.customProgramCacheKey = () => "kids-enchanted-lawn-r16i";
    const lawnGeo = new THREE.PlaneGeometry(300, 300, 1, 1);
    lawnGeo.rotateX(-Math.PI / 2);
    const lawn = owned(put(G, lawnGeo, lawnMat, 0, 0, -50));
    lawn.name = "kids-garden-lawn"; lawn.castShadow = false; lawn.userData.ownedMaterial = true; lawn.userData.noMerge = true; lawn.renderOrder = -10;
    const catcher = put(G, lawnGeo, new THREE.ShadowMaterial({ color: 0x061a10, opacity: 0.25, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 }), 0, 0.008, -50);
    catcher.castShadow = false; catcher.userData.noMerge = true; catcher.userData.ownedMaterial = true; catcher.renderOrder = 2;

    // ---- rounded coral edging, from both foreground corners toward the back of the lawn
    const coral = this.deepRed(0.32);
    const cream = this.mat(0xc8c9c5, 0.32);
    cream.emissive.set(0x000000);
    const rivetWhite = this.mat(0xf4f7fa, .38);
    const borderHighlight = new THREE.MeshBasicMaterial({ color: 0xe83c35, toneMapped: false, fog: false });
    for (const s of [-1, 1]) {
      const shift = (s < 0 ? 0 : 0.012) + rr(-0.006, 0.006);
      const curveAmount = [0, 0.018, -0.018][layout];
      const route: [number, number][] = [
        [0.165, 1.14], [0.175, 1.00], [0.190, 0.895], [0.220, 0.805],
        [0.255 + curveAmount, 0.735], [0.305 + curveAmount, 0.675], [0.355, 0.620], [0.385, 0.570],
        [0.395, 0.525], [0.380, 0.495], [0.375, 0.470],
      ];
      const pts = route.map(([x, y], i) => {
        const taper = i < 9 ? 1 : 0;
        const asym = s > 0 ? Math.sin(i * 0.75) * 0.012 * taper : 0;
        const sx = x + (shift + asym) * taper;
        return ground(s < 0 ? sx : 1 - sx, y);
      });
      // continue around the back half of the round green; both sides meet in the middle
      for (let k = 1; k <= 8; k++) {
        const a = k / 8 * Math.PI / 2;
        const x = 0.5 - 0.125 * Math.cos(a);
        const y = 0.470 - 0.055 * Math.sin(a);
        pts.push(ground(s < 0 ? x : 1 - x, y));
      }
      const curve = new THREE.CatmullRomCurve3(pts, false, "centripetal");
      // swept rounded rectangle: a chunky toy garden border
      const segs = 160, ring = 16;
      const pos: number[] = [], uv: number[] = [], idx: number[] = [];
      for (let i = 0; i <= segs; i++) {
        const t = i / segs;
        const p = curve.getPointAt(t);
        const tg = curve.getTangentAt(t).setY(0).normalize();
        const n = new THREE.Vector3(-tg.z, 0, tg.x);
        const depth = Math.max(4, -p.z);
        const size = THREE.MathUtils.clamp(depth / 22, 0.48, 1.65);
        for (let j = 0; j <= ring; j++) {
          const a = (j / ring) * Math.PI * 2;
          const ca = Math.cos(a), sa = Math.sin(a);
          const u = Math.sign(ca) * Math.pow(Math.abs(ca), 0.55) * 0.34 * size;
          const v = (Math.sign(sa) * Math.pow(Math.abs(sa), 0.55) * 0.30 + 0.30) * size;
          pos.push(p.x + n.x * u, Math.max(-0.02, v), p.z + n.z * u);
          uv.push(t, j / ring);
        }
      }
      for (let i = 0; i < segs; i++) for (let j = 0; j < ring; j++) {
        const a = i * (ring + 1) + j, b = a + ring + 1;
        idx.push(a, a + 1, b, b, a + 1, b + 1);
      }
      const geo = new THREE.BufferGeometry();
      geo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
      geo.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
      geo.setIndex(idx); geo.computeVertexNormals();
      const edgeMat = coral;
      edgeMat.side = THREE.DoubleSide;
      const edge = owned(put(G, geo, edgeMat));
      edge.name = s < 0 ? "kids-edging-left" : "kids-edging-right";
      edge.castShadow = false;

      const rivets = Array.from({ length: 19 }, (_, k) => .025 + k * .051);
      rivets.forEach((t) => {
        const p = curve.getPointAt(t);
        const size = THREE.MathUtils.clamp(Math.max(4, -p.z) / 22, 0.48, 1.65);
        const r = put(G, this.sphere, cream);
        r.name = "kids-edging-rivet";
        r.position.copy(p).add(new THREE.Vector3(0, 0.615 * size, 0));
        r.scale.set(.115 * size, .045 * size, .115 * size);
        r.castShadow = false;
        const glint = put(G, this.sphere, rivetWhite);
        glint.userData.keepLane = true;
        glint.position.copy(r.position).add(new THREE.Vector3(.025 * size, .035 * size, -.015 * size));
        glint.scale.set(.045 * size, .025 * size, .045 * size);
        glint.castShadow = false;
      });
      const highlight: THREE.Vector3[] = [];
      for (let k = 0; k <= 100; k++) {
        const p = curve.getPointAt(k / 100);
        const tg = curve.getTangentAt(k / 100).setY(0).normalize();
        let n = new THREE.Vector3(-tg.z, 0, tg.x);
        if (-n.x * s < 0) n.negate();
        const size = THREE.MathUtils.clamp(Math.max(4, -p.z) / 22, .48, 1.65);
        highlight.push(p.addScaledVector(n, .22 * size).add(new THREE.Vector3(0, .565 * size, 0)));
      }
      const hi = owned(put(G, new THREE.TubeGeometry(new THREE.CatmullRomCurve3(highlight), 160, .035, 6, false), borderHighlight));
      hi.castShadow = false; hi.userData.noMerge = true;
      if (s < 0) hi.userData.ownedMaterial = true;
      for (let k = 0; k < 24; k++) {
        const p = curve.getPointAt((k + 0.5) / 24);
        const size = THREE.MathUtils.clamp(Math.max(4, -p.z) / 22, 0.48, 1.65);
        shadow(p, 0.58 * size, 0.8 * size, false);
      }
    }

    // ---- round putting green at the end of the lane
    {
      const center = ground(0.5, 0.470);
      const disc = (rx: number, ry: number, color: number, lift: number): void => {
        const verts: number[] = [center.x, lift, center.z];
        const indices: number[] = [];
        const count = 64;
        for (let i = 0; i <= count; i++) {
          const a = i / count * Math.PI * 2;
          const p = ground(0.5 + Math.cos(a) * rx, 0.470 + Math.sin(a) * ry);
          verts.push(p.x, lift, p.z);
          if (i < count) indices.push(0, i + 2, i + 1);
        }
        const geo = new THREE.BufferGeometry();
        geo.setAttribute("position", new THREE.Float32BufferAttribute(verts, 3));
        geo.computeVertexNormals();
        geo.setIndex(indices);
        geo.computeVertexNormals();
        const material = new THREE.MeshBasicMaterial({ color, side: THREE.DoubleSide, fog: false });
        const d = owned(put(G, geo, material));
        d.castShadow = false; d.userData.ownedMaterial = true; d.userData.noMerge = true;
        d.name = "kids-garden-round-green";
      };
      disc(0.125, 0.055, 0x78c629, 0.025);
      disc(0.098, 0.040, 0xb0e83e, 0.035);
    }

    // ---- leaves
    const dew = new THREE.MeshPhysicalMaterial({ color: 0xd8f8f2, roughness: 0.06, metalness: 0, clearcoat: 1, transparent: true, opacity: 0.78, depthWrite: false, envMapIntensity: 1.2, fog: false });
    let dewUsed = false;
    const dewGlint = new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false, fog: false });
    dewGlint.userData.kidsGlint = true;
    const leafBetween = (parent: THREE.Object3D, base: THREE.Vector3, tip: THREE.Vector3, mi: number, width = 1): THREE.Mesh => {
      const m = put(parent, this.leafGeo, this.leafMats[mi % this.leafMats.length]);
      const dir = tip.clone().sub(base);
      const len = dir.length();
      const Y = dir.normalize();
      const toward = cam.position.clone().sub(base).normalize();
      const X = new THREE.Vector3().crossVectors(Y, toward).normalize();
      const Z = new THREE.Vector3().crossVectors(X, Y).normalize();
      m.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(X, Y, Z));
      m.position.copy(base);
      m.scale.set(len * width, len, len);
      return m;
    };
    for (const s of [-1, 1]) {
      const X = (x: number) => s < 0 ? x : 1 - x;
      const specs = [
        { b: [-0.045, 1.00], t: [0.070, 0.665], d: 3.6, m: 1, w: 0.95 },
        { b: [-0.020, 1.075], t: [0.112, 0.710], d: 3.4, m: 0, w: 1.00 },
        { b: [0.015, 1.10], t: [0.132, 0.865], d: 3.2, m: 2, w: 0.80 },
      ];
      specs.forEach((sp, k) => {
        const jit = rr(-0.004, 0.004);
        const base = at(X(sp.b[0]), sp.b[1], sp.d);
        const tip = at(X(sp.t[0] + jit), sp.t[1] + jit, sp.d + 0.35);
        const leaf = leafBetween(G, base, tip, sp.m + (s > 0 ? 1 : 0), sp.w);
        leaf.name = s < 0 ? "kids-corner-leaf-left" : "kids-corner-leaf-right";
        leaf.castShadow = false;
        // mirror the curvature so both sides arch inward
        if (s > 0) leaf.scale.x *= -1;
        if (k === 1) {
          const dewPlaces = s < 0 ? [[-0.07, 0.43], [0.08, 0.60], [0.0, 0.79]] : [[0.07, 0.45], [-0.06, 0.68]];
          for (const [u, v] of dewPlaces) {
            const arch = 0.20 * Math.sin(Math.PI * v) - 0.17 * v * v;
            const fold = -0.115 * Math.pow(Math.abs(u) / 0.245, 1.6) * Math.sin(Math.PI * v);
            const d = put(leaf, this.sphere, dew, 0.14 * v * v + u, v, arch + fold + 0.035, 0.035, 0.042, 0.020);
            d.castShadow = false; d.userData.noMerge = true;
            if (!dewUsed) { d.userData.ownedMaterial = true; dewUsed = true; }
            const glint = put(d, this.sphere, dewGlint, 0.28, 0.30, 0.95, 0.34, 0.30, 0.30);
            glint.castShadow = false; glint.userData.noMerge = true;
          }
        }
      });
    }

    // Keep every corner leaf within the outer 14 % of the frame.
    for (const o of G.children) {
      if (!o.name.startsWith("kids-corner-leaf-")) continue;
      const leaf = o as THREE.Mesh;
      leaf.geometry = this.leafGeo.clone();
      leaf.userData.owned = true;
      leaf.updateMatrix();
      const pos = leaf.geometry.getAttribute("position") as THREE.BufferAttribute;
      const left = o.name.endsWith("left");
      const inv = new THREE.Matrix4().copy(leaf.matrix).invert();
      let extent = 0;
      for (let i = 0; i < pos.count; i++) {
        const v = new THREE.Vector3(pos.getX(i), pos.getY(i), pos.getZ(i)).applyMatrix4(leaf.matrix).applyMatrix4(cam.matrixWorldInverse);
        const sx = (v.x / (-v.z * tan * aspect) + 1) / 2;
        extent = Math.max(extent, left ? sx : 1 - sx);
      }
      if (extent > 0.135) {
        const factor = 0.135 / extent;
        for (let i = 0; i < pos.count; i++) {
          const q = new THREE.Vector3(pos.getX(i), pos.getY(i), pos.getZ(i)).applyMatrix4(leaf.matrix).applyMatrix4(cam.matrixWorldInverse);
          const sx = (q.x / (-q.z * tan * aspect) + 1) / 2;
          const nx = left ? sx * factor : 1 - (1 - sx) * factor;
          q.x = (nx * 2 - 1) * (-q.z * tan * aspect);
          q.applyMatrix4(cam.matrixWorld).applyMatrix4(inv);
          pos.setXYZ(i, q.x, q.y, q.z);
        }
      }
      leaf.geometry.computeVertexNormals();
    }
    // preserve dew drops when the leaves themselves are merged
    G.updateMatrixWorld(true);
    const drops: THREE.Object3D[] = [];
    G.traverse((o) => { if ((o as THREE.Mesh).isMesh && (o as THREE.Mesh).material === dew) drops.push(o); });
    for (const [i, d] of drops.entries()) {
      const leaf = d.parent as THREE.Mesh;
      if (leaf) {
        leaf.updateMatrixWorld(true);
        G.attach(d);
      }
      if (i === 0 && d.children[0]) (d.children[0] as THREE.Mesh).userData.ownedMaterial = true;
    }

    // ---- mushrooms, sized in screen space
    const mushroom = (sx: number, baseY: number, height: number, name: string): void => {
      const p = ground(sx, baseY);
      const o = sub(name, p);
      const projHeight = (h: number) => project(p).y - project(p.clone().add(new THREE.Vector3(0, h, 0))).y;
      let h = 2;
      for (let k = 0; k < 5; k++) h *= height / Math.max(0.001, projHeight(h));
      o.scale.setScalar(h);
      // face the camera
      o.rotation.y = Math.atan2(-p.x, -p.z);
      const stemProfile = [
        new THREE.Vector2(0, 0), new THREE.Vector2(0.115, 0), new THREE.Vector2(0.13, 0.06),
        new THREE.Vector2(0.105, 0.25), new THREE.Vector2(0.085, 0.48), new THREE.Vector2(0.10, 0.68), new THREE.Vector2(0, 0.68),
      ];
      let whiteStem = this.mats.get("white-stem");
      if (!whiteStem) {
        whiteStem = new THREE.MeshPhysicalMaterial({ color: 0xffffff, roughness: .6, fog: false, toneMapped: false });
        whiteStem.onBeforeCompile = (shader) => {
          shader.fragmentShader = shader.fragmentShader.replace("#include <opaque_fragment>",
            "float stemLight = smoothstep(-0.85, 0.05, normalize(normal).x + normalize(normal).z * 0.22);\noutgoingLight = mix(vec3(0.43, 0.51, 0.57), vec3(1.0), stemLight);\n#include <opaque_fragment>");
        };
        whiteStem.customProgramCacheKey = () => "kids-white-stem";
        this.mats.set("white-stem", whiteStem);
      }
      owned(put(o, new THREE.LatheGeometry(stemProfile, this.lowResolution ? 10 : 28), whiteStem));
      const R = 0.255, cy = 0.655, H = 0.345;
      const surface = (n: THREE.Vector3, lift = 0): THREE.Vector3 => {
        const v = new THREE.Vector3(n.x * R, cy + n.y * H, n.z * R);
        const normal = new THREE.Vector3(n.x / R, n.y / H, n.z / R).normalize();
        return v.addScaledVector(normal, lift);
      };
      const cap = new THREE.SphereGeometry(1, this.lowResolution ? 16 : 48, this.lowResolution ? 8 : 24, 0, Math.PI * 2, 0, Math.PI * 0.56);
      const cp = cap.attributes.position;
      for (let i = 0; i < cp.count; i++) {
        const v = surface(new THREE.Vector3(cp.getX(i), cp.getY(i), cp.getZ(i)));
        cp.setXYZ(i, v.x, v.y, v.z);
      }
      cap.computeVertexNormals();
      owned(put(o, cap, this.deepRed(0.27)));
      const under = put(o, new THREE.CircleGeometry(1, 40), this.mat(0xe8c995, 0.65), 0, cy + H * Math.cos(Math.PI * 0.56), 0, R * Math.sin(Math.PI * 0.56), R * Math.sin(Math.PI * 0.56), 1);
      under.rotation.x = Math.PI / 2;
      owned(under);

      const spots: [number, number, number][] = [
        [0.30, -0.45, 0.15], [0.12, 2.4, 0.12], [0.65, 0.18, 0.17],
        [0.78, -0.85, 0.14], [0.90, 0.98, 0.15], [1.20, -0.30, 0.13],
        [1.25, 0.48, 0.11], [1.25, -1.40, 0.12], [1.30, 1.52, 0.12],
        [0.65, 2.0, 0.14], [0.8, -2.2, 0.15], [1.15, 3.0, 0.14],
      ];
      const pos: number[] = [], uv: number[] = [], idx: number[] = [];
      for (const [th, ph, rad] of spots) {
        const n = new THREE.Vector3(Math.sin(th) * Math.sin(ph), Math.cos(th), Math.sin(th) * Math.cos(ph)).normalize();
        const ta = new THREE.Vector3().crossVectors(n, Math.abs(n.y) > 0.95 ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 1, 0)).normalize();
        const tb = new THREE.Vector3().crossVectors(n, ta).normalize();
        const start = pos.length / 3;
        const rings = [0, 0.78, 1, 1];
        const lifts = [0.010, 0.009, 0.006, -0.002];
        const count = 24;
        for (let a = 0; a < rings.length; a++) for (let k = 0; k <= count; k++) {
          const ang = k / count * Math.PI * 2;
          const r = rad * rings[a];
          const dir = n.clone().multiplyScalar(Math.cos(r))
            .addScaledVector(ta, Math.cos(ang) * Math.sin(r))
            .addScaledVector(tb, Math.sin(ang) * Math.sin(r));
          const v = surface(dir, lifts[a]);
          pos.push(v.x, v.y, v.z); uv.push(0.5, 0.5);
        }
        for (let a = 0; a < rings.length - 1; a++) for (let k = 0; k < count; k++) {
          const i0 = start + a * (count + 1) + k, i1 = i0 + 1, i2 = i0 + count + 1, i3 = i2 + 1;
          idx.push(i0, i2, i1, i1, i2, i3);
        }
      }
      const spotGeo = new THREE.BufferGeometry();
      spotGeo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
      spotGeo.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
      spotGeo.setIndex(idx); spotGeo.computeVertexNormals();
      const sm = this.mat(0xf4f7fa, 0.38);
      sm.side = THREE.DoubleSide;
      const spot = owned(put(o, spotGeo, sm));
      spot.name = "kids-mushroom-spots";
      shadow(p, h * 0.36, h * 0.22);
    };
    const mushroomLayouts = [
      [[0.125, 0.625, 0.30], [0.875, 0.625, 0.28]],
      [[0.105, 0.565, 0.23], [0.850, 0.655, 0.31]],
      [[0.155, 0.650, 0.29], [0.905, 0.560, 0.22]],
    ];
    const ml = mushroomLayouts[layout].map((v) => [...v]);
    if (stop.n === 6) ml[1] = [0.975, 0.640, 0.20];
    if (stop.n === 12) ml[0] = [0.045, 0.700, 0.20];
    if (stop.n === 0) ml[0] = [0.065, 0.665, 0.28];
    mushroom(ml[0][0], ml[0][1], ml[0][2], "kids-mushroom-left");
    mushroom(ml[1][0], ml[1][1], ml[1][2], "kids-mushroom-right");
    if (layout !== 1) {
      if (stop.n === 12) mushroom(0.025, 0.455, 0.09, "kids-mushroom-small-left");
      else mushroom(stop.n === 0 ? 0.285 : 0.220 + rr(-0.01, 0.01), stop.n === 0 ? 0.555 : 0.535, 0.12 + rr(0, 0.025), "kids-mushroom-small-left");
    }
    else mushroom(0.025, 0.660, 0.15, "kids-mushroom-small-left");
    if (layout === 1) mushroom(0.975, 0.550, 0.12, "kids-mushroom-small-right");
    else if (stop.n !== 6) mushroom(0.775 + rr(-0.01, 0.01), 0.530, 0.11 + rr(0, 0.025), "kids-mushroom-small-right");

    // ---- landmarks
    const logTunnel = (o: THREE.Group): void => {
      const outer = owned(put(o, new THREE.CylinderGeometry(1, 1.04, 2.2, 40, 1, true), this.mat(0x9c6232, 0.65), 0, 1, 0));
      outer.rotation.x = Math.PI / 2;
      // open ends: the front rim is a ring, the inside is a dark hollow
      const rim = owned(put(o, new THREE.RingGeometry(0.70, 1.02, 48), this.mat(0xe0ad6c, 0.6), 0, 1, 1.105));
      (rim.material as THREE.Material).side = THREE.DoubleSide;
      let brown = this.mats.get("tunnel-inside");
      if (!brown) {
        brown = new THREE.MeshPhysicalMaterial({ color: 0x59432b, roughness: 1, side: THREE.DoubleSide, fog: false, toneMapped: false });
        brown.onBeforeCompile = (shader) => {
          shader.fragmentShader = shader.fragmentShader.replace("#include <opaque_fragment>", "outgoingLight = vec3(0.0999, 0.0561, 0.0242);\n#include <opaque_fragment>");
        };
        brown.customProgramCacheKey = () => "kids-tunnel-brown";
        this.mats.set("tunnel-inside", brown);
      }
      const innerMat = brown;
      const inner = owned(put(o, new THREE.CylinderGeometry(0.70, 0.66, 2.15, 40, 1, true), innerMat, 0, 1, 0));
      inner.rotation.x = Math.PI / 2;
      const back = owned(put(o, new THREE.CircleGeometry(0.67, 40), innerMat, 0, 1, -0.65));
      (back.material as THREE.Material).side = THREE.DoubleSide;
      for (const r of [0.79, 0.91]) owned(put(o, new THREE.TorusGeometry(r, 0.018, 6, 48), this.mat(0xb78045, 0.65), 0, 1, 1.12));
      for (let k = 0; k < 15; k++) {
        const a = k / 15 * Math.PI * 2;
        const ridge = ball(o, k % 2 ? 0x805027 : 0xb2763c, Math.cos(a) * 1.01, 1 + Math.sin(a) * 1.01, 0, 0.075, 0.075, 1.08);
        ridge.rotation.z = a;
      }
      for (let k = 0; k < 9; k++) {
        const a = 0.35 + k * 0.30;
        ball(o, k % 2 ? 0x4eaa31 : 0x6cc644, Math.cos(a) * 0.96, 1 + Math.sin(a) * 0.98, 0.65 - (k % 3) * 0.45, 0.28, 0.13, 0.38);
      }
      // tiny blue mushroom growing on the moss
      owned(put(o, new THREE.CylinderGeometry(0.06, 0.08, 0.3, 10), this.mat(0xffedc4), 0.65, 1.92, 0.45));
      ball(o, 0x32a9d6, 0.65, 2.10, 0.45, 0.23, 0.12, 0.23);
      o.rotation.y += 0.48;
    };
    const ladybird = (o: THREE.Group): void => {
      const leaf = put(o, this.leafGeo, this.leafMats[0], -1.15, 0.05, 0);
      const Y = new THREE.Vector3(2.15, 1.55, 0).normalize();
      const XX = new THREE.Vector3(Y.y, -Y.x, 0);
      const ZZ = new THREE.Vector3().crossVectors(XX, Y).normalize();
      leaf.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(XX, Y, ZZ));
      leaf.scale.set(2.65 * 1.5, 2.65, 2.65);
      tubeBetween(o, [new THREE.Vector3(-0.6, 0, -0.2), new THREE.Vector3(-0.65, 0.7, -0.2), new THREE.Vector3(-0.4, 1.1, -0.2)], 0.07, 0x3b922c);

      const bug = new THREE.Group();
      bug.position.set(0.05, 1.62, 0.28); bug.rotation.z = -0.18; o.add(bug);
      ball(bug, 0x22251e, 0, -0.05, 0, 0.78, 0.25, 0.62);
      ball(bug, 0x30352b, 0.72, 0.10, 0.12, 0.36, 0.34, 0.38);
      for (const s of [-1, 1]) {
        const shell = ball(bug, 0xe8352e, -0.08, 0.25, s * 0.30, 0.76, 0.65, 0.36);
        shell.rotation.x = s * 0.12;
        ball(bug, 0xfff8e8, 0.82 + s * 0.13, 0.22, 0.43, 0.115, 0.13, 0.08);
        ball(bug, 0x171d25, 0.84 + s * 0.13, 0.22, 0.505, 0.055);
        tubeBetween(bug, [new THREE.Vector3(0.8, 0.35, s * 0.15), new THREE.Vector3(1.0, 0.65, s * 0.22), new THREE.Vector3(1.17, 0.69, s * 0.25)], 0.025, 0x25281e);
        ball(bug, 0x25281e, 1.17, 0.69, s * 0.25, 0.05);
        for (let k = 0; k < 3; k++) {
          const x = -0.5 + k * 0.45;
          tubeBetween(bug, [new THREE.Vector3(x, -0.1, s * 0.4), new THREE.Vector3(x - 0.08, -0.32, s * 0.65), new THREE.Vector3(x + 0.1, -0.43, s * 0.73)], 0.035, 0x25281e);
        }
      }
      // spots on the front shell
      for (const [x, y] of [[-0.48, 0.23], [-0.12, 0.60], [0.30, 0.30], [-0.15, 0.12], [0.23, 0.60]]) {
        const q = 1 - ((x + 0.08) / 0.76) ** 2 - ((y - 0.25) / 0.65) ** 2;
        const z = 0.30 + 0.36 * Math.sqrt(Math.max(0.02, q));
        const spot = ball(bug, 0x242820, x, y, z, 0.14, 0.14, 0.045);
        spot.lookAt(new THREE.Vector3(x * 1.4, y + 0.2, z + 1));
      }
    };
    const wateringCan = (o: THREE.Group): void => {
      const blue = this.mat(0x39bbd0, 0.27);
      const profile = [[0, 0], [0.62, 0], [0.72, 0.12], [0.73, 0.95], [0.65, 1.22], [0.43, 1.35], [0, 1.35]].map(([x, y]) => new THREE.Vector2(x, y));
      owned(put(o, new THREE.LatheGeometry(profile, 40), blue));
      for (const y of [0.12, 1.12]) {
        const ring = owned(put(o, new THREE.TorusGeometry(y < 1 ? 0.72 : 0.68, 0.055, 10, 48), this.mat(0xffd45c), 0, y, 0));
        ring.rotation.x = Math.PI / 2;
      }
      tubeBetween(o, [new THREE.Vector3(0.55, 0.35, 0), new THREE.Vector3(1.0, 0.65, 0), new THREE.Vector3(1.35, 1.15, 0), new THREE.Vector3(1.55, 1.35, 0)], 0.14, 0x39bbd0);
      const rose = owned(put(o, new THREE.CylinderGeometry(0.32, 0.15, 0.32, 28), this.mat(0xffd45c), 1.64, 1.46, 0));
      rose.rotation.z = -0.72;
      tubeBetween(o, [new THREE.Vector3(-0.6, 1.05, 0), new THREE.Vector3(-1.15, 1.1, 0), new THREE.Vector3(-1.25, 0.55, 0), new THREE.Vector3(-0.65, 0.3, 0)], 0.11, 0x187fae);
      tubeBetween(o, [new THREE.Vector3(-0.4, 1.3, 0), new THREE.Vector3(-0.35, 1.9, 0), new THREE.Vector3(0.2, 1.98, 0), new THREE.Vector3(0.4, 1.3, 0)], 0.085, 0x187fae);
      ball(o, 0xfff1cf, 0, 0.65, 0.72, 0.25, 0.25, 0.035);
      for (let k = 0; k < 5; k++) {
        const a = k / 5 * Math.PI * 2;
        ball(o, 0xf58ab5, Math.cos(a) * 0.16, 0.65 + Math.sin(a) * 0.16, 0.755, 0.11, 0.11, 0.04);
      }
      ball(o, 0xffd45c, 0, 0.65, 0.80, 0.08);
      for (let k = 0; k < 3; k++) ball(o, 0x55c9ee, 1.88 + k * 0.08, 1.18 - k * 0.32, 0.04, 0.055, 0.10, 0.055);
    };
    const snail = (o: THREE.Group): void => {
      ball(o, 0xf2c66d, 0, 0.22, 0, 1.25, 0.25, 0.43);
      ball(o, 0xf2c66d, 0.95, 0.55, 0.05, 0.35, 0.57, 0.35);
      const shellTexture = canvas(512, 128);
      const sx = shellTexture[1];
      for (let k = 0; k < 8; k++) {
        sx.fillStyle = "#FFFFFF";
        sx.fillRect(0, k * 16, 512, 16);
      }
      const shellMat = new THREE.MeshBasicMaterial({ color: stop.n === 6 ? 0xb96545 : 0xf56800, map: texture(shellTexture[0]), toneMapped: false, fog: false });
      shellMat.onBeforeCompile = (shader) => {
        shader.vertexShader = "varying vec3 vShellN;\n" + shader.vertexShader.replace("#include <begin_vertex>", "#include <begin_vertex>\nvShellN = normal;");
        shader.fragmentShader = "varying vec3 vShellN;\n" + shader.fragmentShader.replace("#include <opaque_fragment>",
          "vec3 shellN = normalize(vShellN);\nshellN.x *= -1.0;\nfloat shellL = dot(shellN, normalize(vec3(0.65, 0.65, 0.4)));\noutgoingLight *= mix(vec3(0.48, 0.40, 0.43), vec3(1.03), smoothstep(-0.45, 0.55, shellL));\nfloat shellRim = pow(1.0 - abs(shellN.z), 2.0) * smoothstep(-0.1, 0.7, shellN.x * 0.7 + shellN.y * 0.7);\n"+ (stop.n === 6 ? "outgoingLight = mix(outgoingLight, vec3(0.48, 0.20, 0.10), shellRim * 0.30);" : "outgoingLight = mix(outgoingLight, vec3(1.0, 0.78, 0.30), shellRim * 0.78);") + "\n#include <opaque_fragment>");
      };
      const snailKey = stop.n === 6 ? "kids-snail-terracotta-r16j" : "kids-snail-orange-r16j";
      shellMat.customProgramCacheKey = () => snailKey;
      const shellGeo = new THREE.SphereGeometry(1, this.lowResolution ? 16 : 48, this.lowResolution ? 12 : 32);
      const shell = owned(put(o, shellGeo, shellMat, -0.15, 0.91, 0, 0.88, 0.88, 0.53));
      shell.userData.noMerge = true; shell.userData.ownedMaterial = true;
      for (const s of [-1, 1]) {
        const pts: THREE.Vector3[] = [];
        for (let k = 0; k <= 80; k++) {
          const t = k / 80, a = t * Math.PI * 4.2, r = 0.04 + t * 0.77;
          pts.push(new THREE.Vector3(-0.15 + Math.cos(a) * r, 0.91 + Math.sin(a) * r, s * (0.54 * Math.sqrt(Math.max(0.08, 1 - (r / 0.93) ** 2)) + 0.02)));
        }
        tubeBetween(o, pts, 0.085, stop.n === 6 ? 0xd49a78 : 0xffb34b);
      }
      // two separate eye stalks, both turned toward the target
      for (const s of [-1, 1]) {
        const ex = s < 0 ? 1.02 : 1.48;
        const ey = s < 0 ? 1.70 : 1.48;
        tubeBetween(o, [new THREE.Vector3(0.95, 0.85, 0.12), new THREE.Vector3((0.95 + ex) / 2, 1.25, 0.16), new THREE.Vector3(ex, ey, 0.20)], 0.075, 0xf2c66d);
        ball(o, 0xfffae9, ex, ey, 0.22, 0.18, 0.20, 0.15);
        ball(o, 0x23304a, ex + 0.085, ey + 0.015, 0.35, 0.09, 0.105, 0.055);
        ball(o, 0xffffff, ex + 0.105, ey + 0.055, 0.40, 0.027);
      }
      ball(o, 0xf28f79, 1.03, 0.68, 0.38, 0.10, 0.065, 0.035);
      if (stop.n === 6) {
        const smileMat = new THREE.MeshBasicMaterial({ color: 0x302052, toneMapped: false, fog: false });
        const curve = new THREE.CatmullRomCurve3([
          new THREE.Vector3(.77, .66, .37), new THREE.Vector3(.87, .48, .43),
          new THREE.Vector3(1.03, .45, .44), new THREE.Vector3(1.20, .57, .36),
        ]);
        const smile = owned(put(o, new THREE.TubeGeometry(curve, 24, .045, 8, false), smileMat));
        smile.userData.noMerge = true; smile.userData.ownedMaterial = true;
      }
    };
    const builders = [logTunnel, ladybird, wateringCan, snail];
    const names = ["log-tunnel", "ladybird", "watering-can", "snail"];
    // consecutive stops change landmark; every fourth stop the cycle shifts
    const variant = (((stop.n % 4) + Math.floor(stop.n / 6)) % 4 + 4) % 4;
    const primarySide = ((cycle % 2) + 2) % 2 === 0 ? -1 : 1;
    for (let k = 0; k < 2; k++) {
      const v = (variant + k * 2) % 4;
      const s = k === 0 ? primarySide : -primarySide;
      const depth = k === 0 ? rr(19, 21) : rr(25, 28);
      const sx = k === 0 ? 0.285 + rr(-0.008, 0.008) : 0.30 + rr(-0.015, 0.015);
      const p = side(s < 0 ? sx : 1 - sx, depth);
      const targetH = k === 0 ? 0.19 : 0.125;
      const o = sub("kids-landmark-" + names[v], p, 1);
      builders[v](o);
      if (s > 0 && v === 0) o.rotation.y -= 0.96;
      if (s > 0 && v !== 0) o.rotation.y = 0;
      o.updateMatrixWorld(true);
      // bounding box in the landmark's own coordinates is the world box only before scaling;
      // measure by projecting the local box corners after applying a unit transform
      const inv = new THREE.Matrix4().copy(G.matrixWorld).invert();
      const box = new THREE.Box3();
      o.traverse((c) => {
        const m = c as THREE.Mesh;
        if (!m.isMesh) return;
        if (!m.geometry.boundingBox) m.geometry.computeBoundingBox();
        const bb = m.geometry.boundingBox!;
        const matrix = new THREE.Matrix4().multiplyMatrices(inv, m.matrixWorld);
        for (let q = 0; q < 8; q++) {
          const corner = new THREE.Vector3(q & 1 ? bb.max.x : bb.min.x, q & 2 ? bb.max.y : bb.min.y, q & 4 ? bb.max.z : bb.min.z);
          box.expandByPoint(corner.applyMatrix4(matrix));
        }
      });
      const h = Math.max(0.5, box.max.y - Math.min(0, box.min.y));
      let scale = 1.5;
      for (let n = 0; n < 4; n++) {
        const ph = project(p).y - project(p.clone().add(new THREE.Vector3(0, h * scale, 0))).y;
        scale *= targetH / Math.max(0.001, ph);
      }
      o.scale.setScalar(scale);
      shadow(p, Math.max(1, (box.max.x - box.min.x) * scale * 0.62), h * scale * 0.32);
    }

    // ---- giant grass, violets and rounded distant bushes
    const grassMats = [0x2f8b2b, 0x469f2c, 0x5db936, 0x3a9630].map((c) => {
      const m = this.mat(c, 0.42); m.side = THREE.DoubleSide; return m;
    });
    for (let i = 0; i < 70; i++) {
      const s = i % 2 ? 1 : -1;
      const depth = rr(17, 62);
      const edge = depth < 25 ? 0.34 : depth < 40 ? 0.39 : 0.43;
      const sx = rr(-0.04, edge);
      const p = side(s < 0 ? sx : 1 - sx, depth);
      const viewH = 2 * tan * depth;
      const h = viewH * rr(0.035, 0.105);
      const grassX = s > 0 ? 1 - sx : sx;
      // keep the feature landmarks and the round green free of crossing grass blades
      if (grassX > 0.365 && grassX < 0.635 && depth > 28) continue;
      if (stop.n === 6 && grassX > 0.625 && grassX < 0.885 && depth < 42) continue;
      if (stop.n === 12 && grassX > 0.145 && grassX < 0.375 && depth < 32) continue;
      const m = put(G, this.grassGeo, grassMats[i % grassMats.length], p.x, -0.03, p.z, h, h, h);
      m.rotation.set(0, rr(-0.7, 0.7), s * rr(-0.05, 0.28));
      m.scale.x *= rnd() > 0.5 ? -1 : 1;
    }
    // the far edge of the lawn blends directly into the blurred background
    const violet = (p: THREE.Vector3, h: number, color: number): void => {
      const o = sub("kids-violet", p);
      for (let k = 0; k < 3; k++) {
        const a = (k - 1) * 0.95 + rr(-0.2, 0.2);
        const tip = new THREE.Vector3(Math.sin(a) * h * 0.75, Math.cos(a) * h * 0.55, rr(-0.1, 0.1) * h);
        leafBetweenLocal(o, new THREE.Vector3(0, 0, 0), tip, k);
      }
      const flower = new THREE.Group();
      flower.position.set(0, h * 0.72, h * 0.12);
      o.add(flower);
      tubeBetween(o, [new THREE.Vector3(0, 0, 0), new THREE.Vector3(0, h * 0.4, 0), flower.position.clone()], h * 0.025, 0x3e922c);
      for (let k = 0; k < 5; k++) {
        const a = k / 5 * Math.PI * 2 + Math.PI / 2;
        const petal = ball(flower, color, Math.cos(a) * h * 0.15, Math.sin(a) * h * 0.15, 0, h * 0.12, h * 0.16, h * 0.045);
        petal.rotation.z = a - Math.PI / 2;
        if (k === 2 || k === 4) petal.material = this.mat(color === 0x9254e8 ? 0x7d3fd8 : color);
      }
      ball(flower, 0xffd43b, 0, -h * 0.015, h * 0.05, h * 0.065);
      shadow(p, h * 0.45, h * 0.25);
    };
    const leafBetweenLocal = (o: THREE.Object3D, base: THREE.Vector3, tip: THREE.Vector3, mi: number): void => {
      const m = put(o, this.leafGeo, this.leafMats[mi % 3]);
      const dir = tip.clone().sub(base), len = dir.length();
      const Y = dir.normalize();
      const X = new THREE.Vector3().crossVectors(Y, new THREE.Vector3(0, 0, 1)).normalize();
      const Z = new THREE.Vector3().crossVectors(X, Y).normalize();
      m.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(X, Y, Z));
      m.position.copy(base); m.scale.set(len * 1.5, len, len);
    };
    const flowerPlaces: [number, number, number][] = [
      [0.015, 14, 0.12], [0.21, 16.5, 0.09], [0.035, 23, 0.09],
      [0.20, 25, 0.085], [0.36, 30, 0.065], [0.25, 12.5, 0.085],
      [0.10, 34, 0.08], [0.40, 38, 0.055],
    ];
    for (const s of [-1, 1]) for (const [x, d, h] of flowerPlaces) {
      const depth = d * rr(0.95, 1.05);
      const sx = x + rr(-0.012, 0.012);
      const p = side(s < 0 ? sx : 1 - sx, depth);
      const flowerColor = rnd() > 0.88 ? 0xb05ce0 : 0x9254e8;
      const fx = s < 0 ? sx : 1 - sx;
      const hideFlower = (stop.n === 0 && fx > 0.055 && fx < 0.27 && depth > 17)
        || (stop.n === 6 && fx > 0.62 && fx < 0.88 && depth < 32)
        || (stop.n === 12 && fx > 0.14 && fx < 0.38 && depth < 32)
        || (fx > 0.37 && fx < 0.63 && depth > 28);
      if (!hideFlower) violet(p, 2 * tan * depth * h, flowerColor);
      // a smaller companion flower
      const p2 = p.clone().add(new THREE.Vector3(s * depth * 0.025, 0, depth * 0.025));
      if (!hideFlower && stop.n !== 6) violet(p2, 2 * tan * depth * h * 0.62, 0x9c62ed);
    }

    // one different ground accent at each stop, placed in the side beds
    const accent = ((cycle % 4) + 4) % 4;
    const accentNames = ["stepping-stones", "pond", "clovers", "pumpkin-patch"];
    for (const s of ([] as number[])) {
      const sx = s < 0 ? 0.15 : 0.85;
      const p = ground(sx + (s < 0 ? 0.015 : -0.015), 0.735 + (s < 0 ? 0 : -0.035));
      if (accent === 0) {
        // rounded pebbles alternating with small clusters of daisies
        for (let k = 0; k < 7; k++) {
          const d = 7.5 + k * 1.65;
          const x = s * (d * 0.69 + Math.sin(k * 1.3) * 0.35);
          if (k % 2 === 0) {
            const pebble = put(G, this.sphere, this.mat(k % 4 ? 0x8e9b91 : 0xa79b83, 0.72), x, d * 0.018, -d, d * 0.043, d * 0.027, d * 0.032);
            pebble.rotation.set(0.12, rr(-0.7, 0.7), 0.10);
            const small = put(G, this.sphere, this.mat(0xb1a68c, 0.72), x + s * d * 0.043, d * 0.010, -d + d * 0.025, d * 0.020, d * 0.014, d * 0.018);
            small.castShadow = false;
            shadow(new THREE.Vector3(x - d * 0.005, 0, -d), d * 0.052, d * 0.035);
          } else {
            for (let q = 0; q < 3; q++) {
              const size = d * (q === 0 ? 0.025 : 0.017);
              const dx = (q - 1) * d * 0.042;
              const dz = q === 0 ? 0 : d * 0.025 * (q === 1 ? 1 : -0.4);
              const root = new THREE.Vector3(x + dx, 0, -d + dz);
              const top = root.clone(); top.y = size * 1.8;
              const stem = put(G, this.sphere, this.mat(0x3b922c), root.x, top.y / 2, root.z, size * 0.10, top.y / 2, size * 0.10);
              stem.castShadow = false;
              const daisy = sub("kids-daisy", top);
              daisy.rotation.x = -0.55;
              for (let j = 0; j < 8; j++) {
                const ang = j / 8 * Math.PI * 2;
                const petal = put(daisy, this.sphere, this.mat(0xfff8e8, 0.55), Math.cos(ang) * size * 0.62, Math.sin(ang) * size * 0.62, 0, size * 0.62, size * 0.25, size * 0.10);
                petal.rotation.z = ang; petal.castShadow = false;
              }
              put(daisy, this.sphere, this.mat(0xffc928, 0.45), 0, 0, size * 0.12, size * 0.36, size * 0.36, size * 0.20).castShadow = false;
            }
          }
        }
      } else if (accent === 1) {
        const pond = new THREE.Vector3(s * 7.9, 0.025, -11.6);
        put(G, this.sphere, this.mat(0x168fae, 0.16), pond.x, pond.y, pond.z, 1.75, 0.025, 2.25).castShadow = false;
        for (let k = 0; k < 9; k++) {
          const a = k / 9 * Math.PI * 2;
          put(G, this.sphere, this.mat(0xd8cda9, 0.7), pond.x + Math.cos(a) * 1.8, 0.06, pond.z + Math.sin(a) * 2.3, 0.27, 0.12, 0.22);
        }
        for (const [x, z] of [[-0.6, -0.5], [0.55, 0.3], [-0.2, 1.1]]) {
          put(G, this.sphere, this.mat(0x31983a), pond.x + x, 0.065, pond.z + z, 0.40, 0.025, 0.34).castShadow = false;
        }
        for (let k = 0; k < 6; k++) {
          const a = k / 6 * Math.PI * 2;
          ball(G, 0xff8fb8, pond.x + 0.55 + Math.cos(a) * 0.15, 0.13, pond.z + 0.3 + Math.sin(a) * 0.15, 0.14, 0.06, 0.09);
        }
        ball(G, 0xffd94d, pond.x + 0.55, 0.18, pond.z + 0.3, 0.09);
      } else if (accent === 2) {
        for (let k = 0; k < 22; k++) {
          const d = rr(7.0, 17);
          const edge = 0.24 + (17 - d) * 0.035;
          const x = s * d * (edge + rr(0.02, 0.30));
          const size = d * rr(0.018, 0.030);
          for (let q = 0; q < 3; q++) {
            const a = q / 3 * Math.PI * 2 + k;
            put(G, this.sphere, this.mat(q === 1 ? 0x267e2c : 0x318f30, 0.4), x + Math.cos(a) * size * 0.55, 0.05, -d + Math.sin(a) * size * 0.55, size * 0.65, 0.035, size * 0.65).castShadow = false;
          }
        }
      } else {
        for (let k = 0; k < 5; k++) {
          const q = p.clone().add(new THREE.Vector3((k - 2) * 0.65, 0, (k % 2) * 0.65));
          const size = rr(0.28, 0.48);
          for (let lobe = 0; lobe < 6; lobe++) {
            const a = lobe / 6 * Math.PI * 2;
            ball(G, k % 2 ? 0xf28a25 : 0xfaa133, q.x + Math.cos(a) * size * 0.32, size * 0.65, q.z + Math.sin(a) * size * 0.32, size * 0.65, size * 0.68, size * 0.65);
          }
          ball(G, 0x3e7b29, q.x, size * 1.35, q.z, size * 0.12, size * 0.25, size * 0.12);
          shadow(q, size * 1.1, size * 0.9);
        }
      }
    }

    /** Match an object's projected bounds to a requested screen centre and height. */
    const frameObject = (o: THREE.Object3D, cx: number, cy: number, height: number): void => {
      const inv = new THREE.Matrix4().copy(G.matrixWorld).invert();
      const bounds = () => {
        G.updateMatrixWorld(true);
        let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
        o.traverse((c) => {
          const m = c as THREE.Mesh;
          if (!m.isMesh) return;
          if (!m.geometry.boundingBox) m.geometry.computeBoundingBox();
          const mat = new THREE.Matrix4().multiplyMatrices(inv, m.matrixWorld);
          const pos = m.geometry.getAttribute("position");
          const step = Math.max(1, Math.floor(pos.count / 160));
          for (let i = 0; i < pos.count; i += step) {
            const q = project(new THREE.Vector3().fromBufferAttribute(pos, i).applyMatrix4(mat));
            x0 = Math.min(x0, q.x); x1 = Math.max(x1, q.x);
            y0 = Math.min(y0, q.y); y1 = Math.max(y1, q.y);
          }
        });
        return { x: (x0 + x1) / 2, y: (y0 + y1) / 2, h: y1 - y0, bottom: y1 };
      };
      for (let k = 0; k < 4; k++) {
        const b = bounds();
        const centerDepth = Math.max(2, -o.position.z);
        o.scale.multiplyScalar(height / Math.max(0.001, b.h));
        o.updateMatrixWorld(true);
        const after = bounds();
        const from = at(after.x, after.y, centerDepth);
        const to = at(cx, cy, centerDepth);
        o.position.add(to.sub(from));
        o.updateMatrixWorld(true);
      }
    };

    if (stop.n === 6) {
      const o = G.children.find((c) => c.name === "kids-landmark-snail");
      if (o) {
        // remove the shadow that was placed for the generic layout
        const old = o.position.clone();
        for (const c of [...G.children]) {
          if (((c as THREE.Mesh).material === this.shadowMat || (c as THREE.Mesh).material === this.castShadowMat) && Math.abs(c.position.z - old.z) < 1.2 && Math.abs(c.position.x - old.x) < 1.5) c.removeFromParent();
        }
        o.scale.x *= -1; // face left, toward the zombie
        o.rotation.y = -0.12;
        o.position.z = -18;
        // choose a depth where the bottom of the requested snail bounds rests on the lawn
        o.position.z = ground(0.83, 0.680).z;
        frameObject(o, 0.83, 0.560, 0.24);
        const base = ground(0.83, 0.680);
        shadow(base, 2.9, 0.85);
      }
    }
    if (stop.n === 12) {
      const o = G.children.find((c) => c.name === "kids-landmark-watering-can");
      if (o) {
        const old = o.position.clone();
        for (const c of [...G.children]) {
          if (((c as THREE.Mesh).material === this.shadowMat || (c as THREE.Mesh).material === this.castShadowMat) && Math.abs(c.position.z - old.z) < 1.2 && Math.abs(c.position.x - old.x) < 1.5) c.removeFromParent();
        }
        // the generic drops are replaced below by a stream onto the big flower
        for (const c of [...o.children]) {
          if ((c as THREE.Mesh).material === this.mat(0x55c9ee)) c.removeFromParent();
        }
        o.rotation.z = -0.62;
        o.position.z = -15;
        frameObject(o, .157, .490, .190);
        // rest the lowest point of the tilted can directly on the lawn
        G.updateMatrixWorld(true);
        {
          const inv0 = new THREE.Matrix4().copy(G.matrixWorld).invert();
          let low = Infinity;
          o.traverse((c) => {
            const mesh = c as THREE.Mesh;
            if (!mesh.isMesh) return;
            const pos = mesh.geometry.attributes.position as THREE.BufferAttribute;
            const mat = new THREE.Matrix4().multiplyMatrices(inv0, mesh.matrixWorld);
            for (let i = 0; i < pos.count; i++) low = Math.min(low, new THREE.Vector3().fromBufferAttribute(pos, i).applyMatrix4(mat).y);
          });
          o.position.y -= low;
          G.updateMatrixWorld(true);
        }
        const inv = new THREE.Matrix4().copy(G.matrixWorld).invert();
        o.updateMatrixWorld(true);
        const spout = o.localToWorld(new THREE.Vector3(1.77, 1.53, 0)).applyMatrix4(inv);
        const sp = project(spout);
        shadow(new THREE.Vector3(o.position.x + .15, 0, o.position.z), 1.6, .75);

        const foot = ground(.255, .635);
        const fd = -foot.z;
        const fx = .255, fy = Math.max(.540, sp.y + .075);
        const flower = sub("kids-big-yellow-flower", at(fx, fy, fd), 2 * tan * fd * 0.01);
        tubeBetween(G, [foot, at(fx - .006, (fy + .705) * .5, fd).add(new THREE.Vector3(-.08, 0, 0)), at(fx, fy, fd)], .13, 0x3b922c);
        leafBetweenLocal(flower, new THREE.Vector3(0, -7.2, 0), new THREE.Vector3(-5.4, -4.0, 0), 0);
        leafBetweenLocal(flower, new THREE.Vector3(0, -6.2, 0), new THREE.Vector3(4.4, -3.6, 0), 1);
        const yellow = new THREE.MeshBasicMaterial({ color: 0xffd52b, toneMapped: false, fog: false });
        const lightYellow = new THREE.MeshBasicMaterial({ color: 0xffe75e, toneMapped: false, fog: false });
        for (let k = 0; k < 12; k++) {
          const a = k / 12 * Math.PI * 2;
          const p = put(flower, this.sphere, k % 2 ? yellow : lightYellow, Math.cos(a) * 4.2, Math.sin(a) * 4.2, 0, 3.1, 1.45, 0.55);
          p.rotation.z = a; p.castShadow = false;
          p.userData.noMerge = true;
        }
        const firstPetal = flower.children.find((c) => (c as THREE.Mesh).material === yellow);
        const secondPetal = flower.children.find((c) => (c as THREE.Mesh).material === lightYellow);
        if (firstPetal) firstPetal.userData.ownedMaterial = true;
        if (secondPetal) secondPetal.userData.ownedMaterial = true;
        put(flower, this.sphere, this.mat(0xa85d18, 0.45), 0, 0, 0.5, 2.65, 2.65, 0.85).castShadow = false;
        put(flower, this.sphere, this.mat(0xd98220, 0.35), 0, 0, 1.05, 1.85, 1.85, 0.45).castShadow = false;

        {
          const ink = new THREE.MeshBasicMaterial({ color: 0x302052, toneMapped: false, fog: false });
          for (const side2 of [-1, 1]) {
            const eye = put(flower, this.sphere, ink, side2 * .78, .62, 1.55, .30, .43, .13);
            eye.userData.noMerge = true;
            if (side2 < 0) eye.userData.ownedMaterial = true;
            const cheek = ball(flower, 0xff8e78, side2 * 1.35, -.30, 1.49, .43, .26, .10);
            cheek.castShadow = false;
          }
          const curve = new THREE.CatmullRomCurve3([
            new THREE.Vector3(-1.05, -.45, 1.55), new THREE.Vector3(-.55, -1.05, 1.62),
            new THREE.Vector3(0, -1.20, 1.65), new THREE.Vector3(.55, -1.05, 1.62),
            new THREE.Vector3(1.05, -.45, 1.55),
          ]);
          const smile = owned(put(flower, new THREE.TubeGeometry(curve, 24, .17, 8, false), ink));
          smile.userData.noMerge = true;
        }
        const water = new THREE.MeshBasicMaterial({ color: 0x8deeff, transparent: true, opacity: 0.96, toneMapped: false, fog: false });
        const sparkle = new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false, fog: false });
        for (let k = 0; k < 7; k++) {
          const t = k / 6;
          const x = THREE.MathUtils.lerp(sp.x, fx, 1 - (1 - t) * (1 - t));
          const y = THREE.MathUtils.lerp(sp.y, fy - .060, t * t * .65 + t * .35);
          const d = THREE.MathUtils.lerp(-spout.z, fd - .5, t);
          const p = at(x, y, d);
          const size = 2 * tan * d * (k % 3 === 0 ? 0.010 : 0.008);
          const drop = put(G, this.sphere, water, p.x, p.y, p.z, size * 0.72, size * 1.15, size * 0.5);
          drop.castShadow = false; drop.userData.noMerge = true;
          const glint = put(G, this.sphere, sparkle, p.x + size * 0.18, p.y + size * 0.25, p.z + size, size * 0.30, size * 0.30, size * 0.15);
          glint.castShadow = false; glint.userData.noMerge = true;
          if (k === 0) { drop.userData.ownedMaterial = true; glint.userData.ownedMaterial = true; }
        }
        shadow(foot, 1.5, 0.55);
      }

      // thick braided vine arch rooted on both sides behind the zombie
      const ad = 36;
      const arch = sub("kids-golden-grass-arch", new THREE.Vector3());
      const unit = 2 * tan * ad;
      const point = (t: number): THREE.Vector3 => {
        const a = Math.PI * t;
        return at(0.5 + Math.cos(a) * 0.166, 0.535 - Math.sin(a) * 0.392, ad);
      };
      const path = (t: number): THREE.Vector3 => {
        if (t < .10) return ground(.666, .552).lerp(point(0), t / .10);
        if (t > .90) return point(1).lerp(ground(.334, .552), (t - .90) / .10);
        return point((t - .10) / .80);
      };
      const core = Array.from({ length: 101 }, (_, k) => path(k / 100));
      owned(put(arch, new THREE.TubeGeometry(new THREE.CatmullRomCurve3(core), 160, unit * .011, 10, false), this.mat(0x2d7d28, .5)));
      for (let strand = 0; strand < 3; strand++) {
        const pts: THREE.Vector3[] = [];
        for (let k = 0; k <= 180; k++) {
          const t = k / 180;
          const p = path(t);
          const tangent = path(Math.min(1, t + .002)).sub(path(Math.max(0, t - .002))).normalize();
          const normal = new THREE.Vector3(-tangent.y, tangent.x, 0).normalize();
          const phase = t * Math.PI * 2 * 10 + strand * Math.PI * 2 / 3;
          p.addScaledVector(normal, Math.cos(phase) * unit * .0085);
          p.z += Math.sin(phase) * unit * .0085;
          pts.push(p);
        }
        const color = [0x77b931, 0x4fa52b, 0x91c936][strand];
        owned(put(arch, new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 240, unit * .0072, 10, false), this.mat(color, .42)));
      }
      for (let k = 0; k < 18; k++) {
        const t = .06 + k / 17 * .88;
        const p = path(t);
        const a = Math.PI * (1 - (t - .1) / .8);
        const outward = new THREE.Vector3(Math.cos(a), Math.sin(a), 0);
        const tip = p.clone().addScaledVector(outward, unit * .038).add(new THREE.Vector3((k % 2 ? .012 : -.012) * unit, .006 * unit, 0));
        leafBetweenLocal(arch, p, tip, k % 3);
      }
      const archColors = [0xff69a5, 0xffd447, 0xfff2cb];
      for (let k = 0; k < 9; k++) {
        const p = point(.025 + k * .11875).add(new THREE.Vector3(0, 0, 1.2));
        const flower = new THREE.Group(); flower.position.copy(p); arch.add(flower);
        const size = unit * (k % 2 === 0 ? .0165 : .0145);
        const petalMat = new THREE.MeshBasicMaterial({ color: archColors[k % 3], toneMapped: false, fog: false });
        for (let j = 0; j < 6; j++) {
          const a = j / 6 * Math.PI * 2 + Math.PI / 2;
          const petal = put(flower, this.sphere, petalMat, Math.cos(a)*size*.9, Math.sin(a)*size*.9, 0, size*.65, size*.95, size*.25);
          petal.rotation.z = a - Math.PI / 2;
          petal.userData.noMerge = true;
          if (j === 0) petal.userData.ownedMaterial = true;
        }
        ball(flower, k % 3 === 1 ? 0xf07818 : 0xffb51b, 0, 0, size*.3, size*.48);
      }
      arch.traverse((c) => { c.castShadow = false; });
    }

    // ---- stop-specific landmarks
    if (stop.n === 0 || stop.n === 12) {
      const tunnel = G.children.find((c) => c.name === "kids-landmark-log-tunnel");
      if (tunnel) {
        const old = tunnel.position.clone();
        for (const c of [...G.children]) {
          const mat = (c as THREE.Mesh).material;
          if ((mat === this.shadowMat || mat === this.castShadowMat) && Math.abs(c.position.z - old.z) < 1.8 && Math.abs(c.position.x - old.x) < 1.8) c.removeFromParent();
        }
        if (stop.n === 12) {
          tunnel.removeFromParent();
        } else {
          const base = ground(.17, .505);
          tunnel.position.copy(base);
          tunnel.rotation.set(0, .48, 0);
          frameObject(tunnel, .17, .44, .13);
          shadow(base, 1.9, .8);
        }
      }
    }

    if (stop.n === 0) {
      const can = G.children.find((c) => c.name === "kids-landmark-watering-can");
      if (can) {
        const old = can.position.clone();
        for (const c of [...G.children]) {
          const mat = (c as THREE.Mesh).material;
          if ((mat === this.shadowMat || mat === this.castShadowMat) && Math.abs(c.position.z - old.z) < 1.8 && Math.abs(c.position.x - old.x) < 1.8) c.removeFromParent();
        }
        can.position.copy(ground(.705, .49));
        frameObject(can, .705, .435, .11);
        shadow(ground(.705, .49), 1.6, .65);
      }
    }

    if (stop.n === 0) {
      const base = ground(.115, .845);
      const o = sub("kids-stop1-ladybird", base);
      ladybird(o);
      const gloss = new THREE.MeshPhysicalMaterial({ color: 0xec3027, roughness: .18, clearcoat: 1, toneMapped: false, fog: false });
      gloss.onBeforeCompile = (shader) => {
        shader.fragmentShader = shader.fragmentShader.replace("#include <opaque_fragment>", [
          "vec3 bugN = normalize(normal);",
          "float bugL = dot(bugN, normalize(vec3(0.65, 0.65, 0.4)));",
          "outgoingLight = vec3(0.845, 0.029, 0.020) * mix(0.48, 1.08, smoothstep(-0.5, 0.6, bugL));",
          "outgoingLight += vec3(1.0, 0.88, 0.72) * smoothstep(0.90, 0.96, bugL) * 0.85;",
          "float bugRim = pow(1.0 - abs(bugN.z), 2.0) * smoothstep(0.0, 0.7, bugN.x * 0.7 + bugN.y * 0.7);",
          "outgoingLight += vec3(0.45, 0.25, 0.06) * bugRim;",
          "#include <opaque_fragment>"
        ].join("\n"));
      };
      gloss.customProgramCacheKey = () => "kids-glossy-ladybird";
      let first = true;
      o.traverse((c) => {
        const mesh = c as THREE.Mesh;
        if (mesh.isMesh && mesh.material === this.mat(0xe8352e)) {
          mesh.material = gloss;
          mesh.userData.noMerge = true;
          if (first) { mesh.userData.ownedMaterial = true; first = false; }
        }
      });
      o.children[0].removeFromParent();
      const genericStem = o.children[0] as THREE.Mesh;
      genericStem.removeFromParent();
      genericStem.geometry.dispose();
      const bug = o.children.find((c) => !(c as THREE.Mesh).isMesh)!;
      bug.name = "kids-stop1-ladybird-body";
      bug.position.set(0, 0, 0);
      bug.rotation.set(0, 0, .06);

      const shape = new THREE.Shape();
      shape.moveTo(-1.45, -.90);
      shape.bezierCurveTo(-1.20, -.10, .10, -.05, 1.55, -.35);
      shape.bezierCurveTo(1.20, -1.30, -.40, -1.50, -1.45, -.90);
      const geo = new THREE.ShapeGeometry(shape, 24);
      const mat = new THREE.MeshBasicMaterial({ color: 0x4fc536, side: THREE.DoubleSide, toneMapped: false, fog: false });
      const leaf = owned(put(o, geo, mat, 0, 0, -.20));
      leaf.userData.noMerge = true; leaf.userData.ownedMaterial = true;
      tubeBetween(o, [new THREE.Vector3(-1.45, -.90, -.16), new THREE.Vector3(0, -.77, -.16), new THREE.Vector3(1.50, -.37, -.16)], .035, 0x32a32c);
      // dew drops on the broad leaf
      ball(o, 0xeafff5, 1.02, -.67, -.10, .075, .095, .04);
      ball(o, 0xeafff5, -.95, -.88, -.10, .055, .070, .035);

      // Size the ladybird itself; the broad leaf stays directly beneath its feet.
      const support = o.children.filter((c) => c !== bug);
      for (const c of support) o.remove(c);
      o.position.copy(at(.122, .735, 10));
      frameObject(o, .122, .735, .14);
      for (const c of support) o.add(c);

      // This close foreground character is drawn in front of the blurred corner leaves.
      const copies = new Map<THREE.Material, THREE.Material>();
      const uniqueMaterials = new Set<THREE.Material>();
      o.traverse((c) => {
        const mesh = c as THREE.Mesh;
        if (!mesh.isMesh || Array.isArray(mesh.material)) return;
        mesh.userData.noMerge = true;
        mesh.castShadow = false;
        const original = mesh.material;
        const unique = mesh.userData.ownedMaterial;
        mesh.userData.ownedMaterial = false;
        if (unique) uniqueMaterials.add(original);
        let top = copies.get(original);
        if (!top) {
          top = original.clone();
          top.onBeforeCompile = original.onBeforeCompile;
          top.customProgramCacheKey = original.customProgramCacheKey.bind(original);
          top.transparent = true;
          top.depthWrite = true;
          copies.set(original, top);
          mesh.userData.ownedMaterial = true;
        }
        mesh.material = top;
        mesh.renderOrder = bug === mesh.parent ? 42 : 40;
      });
      for (const original of uniqueMaterials) original.dispose();
      // Bring the foreground group closer along the camera rays so the lawn cannot cut through it.
      o.updateMatrixWorld(true);
      {
        const factor = .72;
        const cameraLocal = new THREE.Vector3(0, 3.5, 0);
        o.position.sub(cameraLocal).multiplyScalar(factor).add(cameraLocal);
        o.scale.multiplyScalar(factor);
      }
      shadow(base, 1.6, .65);
    }

    // The first two corners are framed by the separate defocused foreground.
    for (const c of [...G.children]) {
      if (c.name.startsWith("kids-corner-leaf-") || ((c as THREE.Mesh).isMesh && (c as THREE.Mesh).material === dew)) {
        c.traverse((o) => {
          const m = o as THREE.Mesh;
          if (m.isMesh) {
            if (m.userData.owned) m.geometry.dispose();
            if (m.userData.ownedMaterial) (m.material as THREE.Material).dispose();
          }
        });
        c.removeFromParent();
      }
    }

    // ---- coherent groups of moss, pebbles, clover and flowers beside the border
    {
      const cr = random(5521 + stop.n * 113);
      const rand = (a: number, b: number) => a + (b - a) * cr();
      const low = (p: THREE.Vector3, color: number, x: number, y: number, z: number, a: number, b: number, c: number): THREE.Mesh => {
        const m = put(G, this.sphere, this.mat(color, .65), p.x + x, y, p.z + z, a, b, c);
        m.castShadow = false;
        return m;
      };
      const clover = (p: THREE.Vector3, size: number, color = 0x278f36): void => {
        for (let k = 0; k < 3; k++) {
          const a = k / 3 * Math.PI * 2 + .3;
          const m = put(G, this.sphere, this.mat(k === 1 ? 0x3b9f36 : color, .55),
            p.x + Math.cos(a)*size*.52, .045 + size*.24, p.z + Math.sin(a)*size*.52,
            size*.53, size*.13, size*.43);
          m.rotation.y = -a; m.castShadow = false;
        }
      };
      const daisy = (p: THREE.Vector3, size: number, color: number): void => {
        const d = -p.z;
        const f = sub("kids-cluster-flower", new THREE.Vector3(p.x, size * 1.7, p.z));
        low(p, 0x328f30, 0, size*.85, 0, size*.12, size*.85, size*.12);
        for (let k = 0; k < 5; k++) {
          const a = k / 5 * Math.PI * 2 + Math.PI / 2;
          const petal = put(f, this.sphere, this.mat(color, .5), Math.cos(a)*size*.62, Math.sin(a)*size*.62, 0, size*.66, size*.43, size*.16);
          petal.rotation.z = a; petal.castShadow = false;
        }
        put(f, this.sphere, this.mat(color === 0xffc928 ? 0xf28a13 : 0xffc928, .45), 0, 0, size*.16, size*.32, size*.32, size*.2).castShadow = false;
        void d;
      };
      const borderAt = (y: number): number => {
        const pts = [[.47,.375],[.495,.38],[.525,.395],[.57,.385],[.62,.355],[.675,.305],[.735,.255],[.805,.22],[.895,.19],[1,.175]];
        for (let i = 1; i < pts.length; i++) if (y <= pts[i][0]) {
          const [y0,x0]=pts[i-1], [y1,x1]=pts[i];
          return THREE.MathUtils.lerp(x0,x1,(y-y0)/(y1-y0));
        }
        return .175;
      };

      let tinyFlower = 0;
      for (const s of [-1, 1]) {
        [ .485, .525, .57, .615, .665, .715, .77, .835, .91 ].forEach((y, idx) => {
          const x0 = borderAt(y) - (.045 + .012 * (idx % 2));
          const colors = [[0xffffff,0xff79b8,0x9254e8],[0xffc928,0xffffff,0xff8c55],[0x9c62ed,0xff79b8,0xffffff]][(idx + (s > 0 ? 1 : 0)) % 3];
          for (let bed = 0; bed < 2; bed++) {
            const xx = x0 - bed * (.055 + rand(.005,.025));
            const yy = y + (bed ? .012 : 0);
            const x = s < 0 ? xx : 1 - xx;
            if (x < -.02 || x > 1.02) continue;
            if (stop.n === 0 && x > .10 && x < .24 && y < .54) continue;
            if (stop.n === 12 && x < .28 && y > .69 && y < .86) continue;
            if (stop.n === 0 && x < .23 && y > .66 && y < .90) continue;
            const p = ground(x, yy);
            const u = 2 * tan * -p.z;
            const radius = u * (.026 + rand(0,.012));
            shadow(p, radius * 1.05, radius * .75, false);
            for (let k = 0; k < 5; k++) {
              const a = k / 5 * Math.PI * 2;
              low(p, [0x287f30,0x318f32,0x3c9c34][k%3], Math.cos(a)*radius*.55, radius*.06, Math.sin(a)*radius*.43,
                radius*.65, radius*.20, radius*.52);
            }
            for (let k = 0; k < 3; k++) {
              const q = p.clone().add(new THREE.Vector3(rand(-.8,.8)*radius, 0, rand(-.6,.6)*radius));
              clover(q, radius * rand(.35,.55));
            }
            for (let k = 0; k < 3; k++) {
              const q = p.clone().add(new THREE.Vector3(rand(-.65,.65)*radius, 0, rand(-.65,.35)*radius));
              const size = u * rand(.0065,.0105) * (y > .8 ? 1.15 : 1);
              if (stop.n === 6) {
                if ((tinyFlower++ % 2) === 1) continue;
                if (x > .70 && y > .55 && y < .86) continue;
              }
              if (stop.n === 12 && x > .14 && x < .37 && y > .50 && y < .72) continue;
              daisy(q, size, colors[(k + bed) % 3]);
            }
            for (let k = 0; k < 2; k++) {
              const pr = radius * rand(.18,.30);
              const pebble = low(p, k ? 0x9b9f98 : 0xb4afa0, (k ? -1 : 1)*radius*.85, pr*.55, radius*.65, pr*1.35, pr*.75, pr);
              pebble.rotation.y = rand(-1,1);
            }
          }
        });
      }

      // Stop 13: one coherent flower bed where the scattered clover discs used to be.
      if (stop.n === 12) {
        const p = ground(.137, .80);
        const u = 2 * tan * -p.z * .78;
        shadow(p, u*.15, u*.22, false);
        low(p, 0x246f32, 0, .06, 0, u*.145, .13, u*.22);
        for (let k = 0; k < 18; k++) {
          const a = k / 18 * Math.PI * 2;
          const rr2 = .98;
          const stone = low(p, k % 2 ? 0xb8b5a5 : 0x969f98, Math.cos(a)*u*.145*rr2, u*.008, Math.sin(a)*u*.215*rr2, u*.018, u*.012, u*.016);
          stone.rotation.y = -a;
        }
        for (let row = 0; row < 3; row++) for (let k = 0; k < 5; k++) {
          const nx = (k-2)/2.3, nz = (row-1)/1.15;
          if (nx*nx+nz*nz > 1.45) continue;
          const q = p.clone().add(new THREE.Vector3(nx*u*.11, 0, nz*u*.13));
          clover(q, u*.022);
          daisy(q, u*(row===1 ? .021 : .016), [[0xff65ad,0x9254e8,0xffffff],[0xff65ad,0xffffff,0xff65ad],[0x9254e8,0xffc928,0xff65ad]][row][k%3]);
        }
      }

      // Stop 7: one large clover with three broad heart-shaped leaves on the right.
      if (stop.n === 6) {
        const base = ground(.865, .855);
        const d = -base.z;
        const u = 2 * tan * d;
        const cloverGroup = sub("kids-big-clover", at(.865, .750, d));
        const shape = new THREE.Shape();
        shape.moveTo(0, 0);
        shape.bezierCurveTo(-.18, .10, -.55, .30, -.52, .66);
        shape.bezierCurveTo(-.49, .98, -.16, 1.04, 0, .82);
        shape.bezierCurveTo(.16, 1.04, .49, .98, .52, .66);
        shape.bezierCurveTo(.55, .30, .18, .10, 0, 0);
        const geo = new THREE.ExtrudeGeometry(shape, { depth: .06, bevelEnabled: true, bevelThickness: .05, bevelSize: .045, bevelSegments: this.lowResolution ? 1 : 3, curveSegments: this.lowResolution ? 5 : 16 });
        // bend each leaflet slightly toward the light
        const pos = geo.attributes.position as THREE.BufferAttribute;
        for (let i = 0; i < pos.count; i++) {
          const x = pos.getX(i), y = pos.getY(i);
          pos.setZ(i, pos.getZ(i) + .18 * Math.abs(x) - .12 * y * y);
        }
        geo.computeVertexNormals();
        const angles = [0, 2.12, -2.12];
        angles.forEach((a, k) => {
          const leaflet = new THREE.Group();
          leaflet.rotation.z = a;
          cloverGroup.add(leaflet);
          const len = u * (k === 0 ? .087 : .080);
          const leaf = owned(put(leaflet, geo, this.mat(k === 1 ? 0x6fb33a : 0x78bd43, .48), 0, 0, k * .02));
          leaf.userData.owned = k === 0;
          leaf.scale.set(len, len, len);
          tubeBetween(leaflet, [new THREE.Vector3(0, len*.06, len*.10), new THREE.Vector3(0, len*.40, len*.09), new THREE.Vector3(0, len*.76, len*.05)], len*.018, 0xa5d95d);
        });
        const centre = at(.865, .750, d);
        tubeBetween(G, [base, base.clone().lerp(centre, .5).add(new THREE.Vector3(-u*.012, 0, -.1)), centre.clone().add(new THREE.Vector3(0, 0, -.1))], u*.006, 0x3f922f);
        shadow(base, u*.075, u*.035);
      }

      // Actual short turf blades near the camera, following the same light direction.
      {
        const positions: number[] = [], normals: number[] = [];
        const tr = random(801 + stop.n);
        for (let i=0;i<4200;i++) {
          const y=.76+tr()*.27;
          const edge=borderAt(Math.min(1,y));
          const cross=.015+tr()*.97;
          const x=edge+(1-2*edge)*cross;
          const p=ground(x,y), u=2*tan*-p.z;
          const h=u*(.0025+tr()*.0045), w=u*(.0006+tr()*.0006);
          const lean=(tr()-.5)*h*.8;
          // merge into the existing lawn through a transparent vertex-coloured mesh below
          positions.push(p.x-w,.004,p.z, p.x+w,.004,p.z, p.x+lean,h,p.z-h*.25);
          normals.push(-.3,.85,.3, .5,.8,.3, .2,.95,.2);
        }
        const geo=new THREE.BufferGeometry();
        geo.setAttribute("position",new THREE.Float32BufferAttribute(positions,3));
        geo.setAttribute("normal",new THREE.Float32BufferAttribute(normals,3));
        const mat=new THREE.MeshBasicMaterial({color:0x4e9d28,transparent:true,opacity:.38,depthWrite:false,side:THREE.DoubleSide,toneMapped:false,fog:false});
        const turf=owned(put(G,geo,mat));
        turf.name="kids-garden-short-turf";turf.castShadow=false;turf.receiveShadow=false;
        turf.userData.noMerge=true;turf.userData.ownedMaterial=true;turf.renderOrder=1;
      }
    }

    // Separate the lane only when rendered backdrops exist, so a backdrop can replace everything else.
    this.builtSplit = this.backdrops.hasImages;
    const laneBatches = new Map<THREE.Material, { geos: THREE.BufferGeometry[]; meshes: THREE.Mesh[]; cast: boolean }>();
    if (this.builtSplit) {
      G.traverse((o) => {
        if (o.name === "kids-edging-left" || o.name === "kids-edging-right" || o.name === "kids-edging-rivet" ||
            o.name === "kids-garden-round-green" || o.name === "kids-garden-short-turf" ||
            (o as THREE.Mesh).material === borderHighlight) o.userData.keepLane = true;
      });
    }

    // merge opaque static geometry by material: one draw call per material
    G.updateMatrixWorld(true);
    const inverse = G.matrixWorld.clone().invert();
    const batches = new Map<THREE.Material, { geos: THREE.BufferGeometry[]; meshes: THREE.Mesh[]; cast: boolean }>();
    G.traverse((o) => {
      const m = o as THREE.Mesh;
      if (!m.isMesh || m.userData.noMerge || Array.isArray(m.material)) return;
      // Preserve shared vertices during batching. Expanding every triangle
      // before merging made software renderers transform the same vertex repeatedly.
      const src = m.geometry;
      const g = new THREE.BufferGeometry();
      const position = src.getAttribute("position");
      g.setAttribute("position", position.clone());
      if (src.index) g.setIndex(src.index.clone());
      else g.setIndex(Array.from({ length: position.count }, (_, i) => i));
      if (src.getAttribute("normal")) g.setAttribute("normal", src.getAttribute("normal").clone());
      else g.computeVertexNormals();
      g.setAttribute("uv", src.getAttribute("uv") ? src.getAttribute("uv").clone() : new THREE.Float32BufferAttribute(new Float32Array(position.count * 2), 2));
      const matrix = new THREE.Matrix4().multiplyMatrices(inverse, m.matrixWorld);
      g.applyMatrix4(matrix);
      if (matrix.determinant() < 0) {
        // Mirrored leaves need reversed winding, including their UVs and normals.
        const indices = g.index!.array;
        for (let i = 0; i < indices.length; i += 3) {
          const tmp = indices[i + 1]; indices[i + 1] = indices[i + 2]; indices[i + 2] = tmp;
        }
      }
      const target = this.builtSplit && m.userData.keepLane ? laneBatches : batches;
      let batch = target.get(m.material);
      if (!batch) { batch = { geos: [], meshes: [], cast: false }; target.set(m.material, batch); }
      batch.geos.push(g); batch.meshes.push(m); batch.cast ||= m.castShadow;
    });

    // preserve named landmark metadata for diagnostics
    const landmarks: string[] = [];
    G.traverse((o) => { if (o.name.startsWith("kids-landmark-")) landmarks.push(o.name); });
    G.userData = { stop: stop.n, variant: names[variant], landmarks, layout, accent: accentNames[accent] };
    for (const [material, batch] of [...batches, ...laneBatches]) {
      const merged = mergeGeometries(batch.geos, false);
      for (const g of batch.geos) g.dispose();
      if (!merged) continue;
      for (const m of batch.meshes) {
        m.removeFromParent();
        if (m.userData.owned) m.geometry.dispose();
      }
      const mesh = new THREE.Mesh(merged, material);
      mesh.name = "kids-garden-batch";
      if (laneBatches.get(material) === batch) { mesh.name = "kids-garden-lane-batch"; mesh.userData.keepLane = true; }
      mesh.castShadow = batch.cast; mesh.receiveShadow = true;
      mesh.userData.owned = true;
      G.add(mesh);
    }
    G.traverse((o) => { o.raycast = () => {}; });
  }

  /** Show or hide the enchanted garden, hiding the realistic scenery in kids mode and restoring it after. */
  update(kids: boolean, camera: THREE.PerspectiveCamera, lead: THREE.Object3D | null, celebrating: boolean, stop?: GardenStop, travelling = false, allowed?: Set<THREE.Object3D>, drawFilter = false): void {
    if (!kids) {
      if (this.backdrop) this.backdrop.visible = false;
      this.backdropAlpha = 0;
      this.backdropLane.value = 0;
      if (this.group.visible || this.hidden.size || this.postKids) {
        this.group.visible = false;
        this.glow.visible = false;
        this.bokeh.visible = false;
        this.celebrationBurst.visible = false;
        for (const [o, v] of this.hidden) o.visible = v;
        this.hidden.clear();
        this.restoreEffects();
      }
      return;
    }
    if (stop) {
      this.backdrops.start();
      const key = [stop.n, stop.from.x.toFixed(2), stop.from.y.toFixed(2), stop.from.z.toFixed(2), stop.heading.x.toFixed(3), stop.heading.z.toFixed(3), camera.aspect.toFixed(2)].join(":");
      if (key !== this.stopKey || (this.backdrops.hasImages && !this.builtSplit && !travelling)) {
        this.stopKey = key;
        this.build(stop, camera.aspect);
      }
    }
    this.group.visible = true;
    const home = this.home;
    if (travelling && home) {
      // carry the kids garden along during travel, without revealing the adult scenery
      const delta = camera.position.clone().sub(this.stageCamera.position);
      this.group.position.copy(home).addScaledVector(delta, 0.85);
    } else if (home) {
      this.group.position.copy(home);
    }
    const hide = (o: THREE.Object3D): void => {
      if (!o.visible) return;
      if (!this.hidden.has(o)) this.hidden.set(o, true);
      o.visible = false;
    };
    const keep = new Set<THREE.Object3D>([this.group, this.glow, this.bokeh, this.celebrationBurst]);
    if (this.backdrop) keep.add(this.backdrop);
    if (allowed) for (const o of allowed) keep.add(o);
    for (const c of this.scene.children) {
      if ((c as THREE.Light).isLight) {
        keep.add(c);
        const target = (c as THREE.DirectionalLight).target;
        if (target) keep.add(target);
      }
    }
    if (drawFilter) for (const c of this.scene.children) if (!keep.has(c)) hide(c);

    // separate post settings: never change the shared preset used by adult mode
    const post = this.scene.userData.__aaaPost as Record<string, unknown> | undefined;
    if (post && post !== this.postKids) {
      this.postOriginal = post;
      this.postKids = { ...post, bloomStrength: 0, warmHighlights: 0, coolShadows: 0, vignetteStrength: 0.02, contrast: 1.0, saturation: 1.0, kidsGardenColors: true };
      this.scene.userData.__aaaPost = this.postKids;
    }
    if (this.scene.fog) {
      this.fogSaved = { fog: this.scene.fog as THREE.Fog | THREE.FogExp2 };
      this.scene.fog = null;
    }
    if (this.envSaved === null) this.envSaved = this.scene.environmentIntensity;
    this.scene.environmentIntensity = Math.min(this.scene.environmentIntensity, 0.65);

    camera.updateMatrixWorld();
    this.bokeh.visible = true;
    const depth = 180;
    const h = 2 * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) * depth;
    this.bokeh.quaternion.copy(camera.quaternion);
    this.bokeh.position.copy(camera.localToWorld(new THREE.Vector3(0, 0, -depth)));
    this.bokeh.scale.set(h * camera.aspect * 1.04, h * 1.04, 1);

    this.updateBackdrop(camera, stop, travelling, allowed, drawFilter);

    // soft golden glow behind the zombie
    const on = !!lead && lead.visible && !celebrating && !travelling;
    this.glow.visible = on;
    if (lead && on) {
      const lh = ((lead.userData.kidsHeight as number | undefined) ?? 2.8) * lead.scale.y;
      const special = stop?.n === 12;
      const centre = lead.position.clone().setY(lead.position.y + lh * (special ? .70 : .52));
      const away = centre.clone().sub(camera.position).normalize();
      this.glow.position.copy(centre).addScaledVector(away, lh * .55);
      this.glow.quaternion.copy(camera.quaternion);
      const gd = -this.glow.position.clone().applyMatrix4(camera.matrixWorldInverse).z;
      this.glow.scale.setScalar(2 * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) * gd * (special ? .64 : .35));
      (this.glow.material as THREE.MeshBasicMaterial).opacity = special ? 1 : .65;
    }
    // the radial celebration burst sits behind the jumping zombie, in a fixed composition
    const jumper = this.celebrationObject;
    this.celebrationBurst.visible = !!jumper && jumper.visible && celebrating && !travelling;
    if (drawFilter && this.celebrationBurst.visible && jumper) {
      const depthB = 10.8;
      const tB = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
      const cx = .50;
      this.celebrationBurst.position.copy(camera.localToWorld(new THREE.Vector3((cx * 2 - 1) * tB * camera.aspect * depthB, (1 - .34 * 2) * tB * depthB, -depthB)));
      this.celebrationBurst.quaternion.copy(camera.quaternion);
      this.celebrationBurst.scale.setScalar(2 * tB * depthB * .90);
      const dim = this.celebrationBurst.children[0];
      if (dim) {
        dim.position.set((.5 - cx) * camera.aspect / .90, (.34 - .5) / .90, -.002);
        dim.scale.set(camera.aspect * 1.1 / .90, 1.1 / .90, 1);
      }
      // draw the character later for this frame only, so the radial burst covers the near lawn
      // while the character remains fully visible in front of it
      jumper.traverse((o) => {
        const mesh = o as THREE.Mesh;
        if (!mesh.isMesh || Array.isArray(mesh.material)) return;
        this.celebrationSavedOrders.set(o, o.renderOrder);
        o.renderOrder = o.name === "kids-bullseye-halo" ? 24 : 25;
        const mat = mesh.material;
        if (!mat.transparent) {
          mat.transparent = true;
          this.celebrationSavedMaterials.add(mat);
        }
      });
    }
  }

  private updateBackdrop(camera: THREE.PerspectiveCamera, stop: GardenStop | undefined, travelling: boolean, allowed: Set<THREE.Object3D> | undefined, drawFilter: boolean): void {
    if (!stop) return;
    const now = performance.now();
    const dt = this.backdropTime ? Math.max(0, (now - this.backdropTime) / 1000) : 0;
    this.backdropTime = now;

    // setOff changes the stop number when travel begins; fade out the image of the stop we left.
    let show = 0;
    if (travelling) {
      show = 0;
    } else {
      const current = this.backdrops.get(stop.n);
      if (current) {
        if (this.backdropShownStop !== stop.n || this.backdropShown?.texture !== current.texture) {
          this.backdropAlpha = 0;
          this.backdropShown = current;
          this.backdropShownStop = stop.n;
        }
        show = 1;
      }
    }

    const step = dt / 0.35;
    if (show > this.backdropAlpha) this.backdropAlpha = Math.min(show, this.backdropAlpha + step);
    else if (show < this.backdropAlpha) this.backdropAlpha = Math.max(show, this.backdropAlpha - step);
    if (this.backdropAlpha <= 0 && !show) {
      this.backdropShown = null;
      this.backdropShownStop = -1;
    }

    const wanted = travelling ? [stop.n - 1, stop.n, stop.n + 1] : [stop.n, stop.n + 1];
    if (this.backdropShownStop >= 0) wanted.push(this.backdropShownStop);
    this.backdrops.retain(wanted.filter((n) => n >= 0));

    const shown = this.backdropShown;
    const alpha = shown ? this.backdropAlpha : 0;
    this.backdropLane.value = 0;
    if (!shown || alpha <= 0) {
      if (this.backdrop) {
        this.backdrop.visible = false;
        (this.backdrop.material as THREE.MeshBasicMaterial).map = null;
      }
      return;
    }
    if (!this.backdrop) {
      this.backdrop = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({
        toneMapped: false, fog: false, depthWrite: false, depthTest: false,
      }));
      this.backdrop.name = "kids-garden-rendered-backdrop";
      this.backdrop.frustumCulled = false;
      this.backdrop.raycast = () => {};
      this.scene.add(this.backdrop);
    }
    // the draw filter list was built before a lazily created backdrop joined the scene
    this.backdrop.visible = true;
    const b = this.backdrop;
    const mat = b.material as THREE.MeshBasicMaterial;
    const t = shown.texture;
    const image = t.image as HTMLImageElement;
    const ia = image.naturalWidth / image.naturalHeight;
    if (camera.aspect > ia) {
      const k = ia / camera.aspect;
      t.repeat.set(1, k); t.offset.set(0, (1 - k) / 2);
    } else {
      const k = camera.aspect / ia;
      t.repeat.set(k, 1); t.offset.set((1 - k) / 2, 0);
    }
    if (mat.map !== t) { mat.map = t; mat.needsUpdate = true; }
    const depth = 180;
    const h = 2 * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) * depth;
    b.quaternion.copy(camera.quaternion);
    b.position.copy(camera.localToWorld(new THREE.Vector3(0, 0, -depth)));
    b.scale.set(h * camera.aspect, h, 1);
    if (!drawFilter) return;

    const hide = (o: THREE.Object3D): void => {
      if (!o.visible) return;
      if (!this.hidden.has(o)) this.hidden.set(o, true);
      o.visible = false;
    };
    const lift = (o: THREE.Object3D, base: number): void => {
      o.traverse((c) => {
        const mesh = c as THREE.Mesh;
        if (!mesh.isMesh || Array.isArray(mesh.material)) return;
        if (mesh.renderOrder >= 19) return;
        if (!this.celebrationSavedOrders.has(mesh)) this.celebrationSavedOrders.set(mesh, mesh.renderOrder);
        mesh.renderOrder = base + Math.max(0, Math.min(10, mesh.renderOrder)) * 0.01;
        if (!mesh.material.transparent) {
          mesh.material.transparent = true;
          this.celebrationSavedMaterials.add(mesh.material);
        }
      });
    };
    const full = alpha >= 1;
    if (mat.transparent === full) { mat.transparent = !full; mat.needsUpdate = true; }
    mat.opacity = alpha;
    b.renderOrder = full ? -1000 : 8;

    const front = this.bokeh.children[0] as THREE.Mesh | undefined;
    if (full) {
      this.bokeh.visible = false;
      this.backdropLane.value = shown.laneIncluded ? 0 : 1;
      for (const c of this.group.children) {
        const lane = !shown.laneIncluded && (c.userData.keepLane || c.name === "kids-garden-lawn");
        if (!lane) hide(c);
      }
    } else {
      // Blend the image over the 3D garden, then draw gameplay objects and any retained lane above it.
      if (front) {
        const fm = front.material as THREE.MeshBasicMaterial;
        this.frontOpacity = fm.opacity;
        fm.opacity = this.frontOpacity * (1 - alpha);
      }
      if (!shown.laneIncluded) {
        for (const c of this.group.children) if (c.userData.keepLane) lift(c, 9);
      }
      lift(this.glow, 9.2);
      if (allowed) for (const o of allowed) lift(o, 10);
    }
  }
  private frontOpacity: number | null = null;

  private readonly celebrationSavedOrders = new Map<THREE.Object3D, number>();
  private readonly celebrationSavedMaterials = new Set<THREE.Material>();

  endFrame(): void {
    if (this.frontOpacity !== null) {
      const front = this.bokeh.children[0] as THREE.Mesh | undefined;
      if (front) (front.material as THREE.MeshBasicMaterial).opacity = this.frontOpacity;
      this.frontOpacity = null;
    }
    for (const [o, v] of this.hidden) o.visible = v;
    this.hidden.clear();
    for (const [o, order] of this.celebrationSavedOrders) o.renderOrder = order;
    this.celebrationSavedOrders.clear();
    for (const mat of this.celebrationSavedMaterials) mat.transparent = false;
    this.celebrationSavedMaterials.clear();
  }

  private restoreEffects(): void {
    if (this.postKids && this.scene.userData.__aaaPost === this.postKids) this.scene.userData.__aaaPost = this.postOriginal;
    this.postKids = null; this.postOriginal = null;
    if (this.envSaved !== null) { this.scene.environmentIntensity = this.envSaved; this.envSaved = null; }
    if (this.fogSaved) { this.scene.fog = this.fogSaved.fog; this.fogSaved = null; }
  }

  dispose(): void {
    this.restoreEffects();
    this.backdrops.dispose();
    if (this.backdrop) {
      this.backdrop.removeFromParent();
      this.backdrop.geometry.dispose();
      (this.backdrop.material as THREE.Material).dispose();
    }
    for (const d of [this.group, this.glow, this.bokeh, this.celebrationBurst]) d.removeFromParent();
  }
}

