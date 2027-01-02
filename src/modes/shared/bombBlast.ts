// A bomb going off: billowing fire that turns to smoke, and a spray of glowing sparks. Every puff and spark is a
// soft point in one buffer, so a blast costs one draw however big it is.
import * as THREE from "three";

const VERT = `
  attribute vec4 aColor; attribute vec3 aLook; // (size, glow, turn)
  varying vec4 vColor; varying vec2 vLook;
  uniform float uScale;
  void main(){
    vColor = aColor; vLook = aLook.yz;
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    gl_PointSize = clamp(aLook.x * uScale / max(0.1, -mv.z), 1.0, 500.0);
    gl_Position = projectionMatrix * mv;
  }`;
const FRAG = `
  varying vec4 vColor; varying vec2 vLook;
  void main(){
    vec2 p = gl_PointCoord * 2.0 - 1.0;
    float a = atan(p.y, p.x) + vLook.y;
    // a puff has a lumpy edge and lumps inside it
    float lumps = sin(a * 3.0) * 0.08 + sin(a * 5.0 + vLook.y * 3.0) * 0.06 + sin(a * 9.0 - vLook.y) * 0.03;
    float r = length(p) + lumps * step(vLook.x, 0.95); // (the sparks are round)
    float body = smoothstep(0.92, 0.18, r);
    float curl = 0.78 + 0.22 * sin(p.x * 5.0 + vLook.y * 5.0) * sin(p.y * 6.0 - vLook.y * 4.0);
    float alpha = body * vColor.a;
    if (alpha < 0.004) discard;
    gl_FragColor = vec4(vColor.rgb * mix(curl, 1.0 + 0.5 * smoothstep(0.6, 0.0, r), vLook.x), 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
    gl_FragColor = vec4(gl_FragColor.rgb * alpha, alpha * (1.0 - vLook.x));
  }`;

type Bit = { fire: boolean; wait: number; age: number; span: number; size: number; vx: number; vy: number; vz: number; drag: number; pull: number; turn: number; heat: number };
const MAX = 520;
const lerp = (a: number, b: number, k: number) => a + (b - a) * k;

export class BombBlast {
  readonly points: THREE.Points<THREE.BufferGeometry, THREE.ShaderMaterial>;
  private readonly pos = new Float32Array(MAX * 3);
  private readonly color = new Float32Array(MAX * 4);
  private readonly look = new Float32Array(MAX * 3);
  private readonly bits: Bit[] = Array.from({ length: MAX }, () => ({ fire: false, wait: 0, age: 1, span: 1, size: 0, vx: 0, vy: 0, vz: 0, drag: 1, pull: 0, turn: 0, heat: 1 }));
  private cursor = 0;

  private readonly puffOpacity: number;

  constructor(depthTest = true, puffOpacity = 1) {
    this.puffOpacity = puffOpacity;
    const geo = new THREE.BufferGeometry();
    for (const [name, data, n] of [["position", this.pos, 3], ["aColor", this.color, 4], ["aLook", this.look, 3]] as const) {
      geo.setAttribute(name, new THREE.BufferAttribute(data, n).setUsage(THREE.DynamicDrawUsage));
    }
    this.points = new THREE.Points(geo, new THREE.ShaderMaterial({
      uniforms: { uScale: { value: 1000 } },
      vertexShader: VERT,
      fragmentShader: FRAG,
      transparent: true,
      depthWrite: false,
      depthTest,
      toneMapped: depthTest, // (over a painted picture, which is shown as it is, the fire is too)
      fog: false,
      blending: THREE.CustomBlending,
      blendSrc: THREE.OneFactor,
      blendDst: THREE.OneMinusSrcAlphaFactor,
    }));
    this.points.frustumCulled = false;
    this.points.visible = false;
    this.points.renderOrder = 30;
    const buffer = new THREE.Vector2();
    this.points.onBeforeRender = (renderer, _scene, camera) => {
      const target = renderer.getRenderTarget();
      const h = target ? target.height : renderer.getDrawingBufferSize(buffer).y;
      this.points.material.uniforms.uScale.value = h * 0.5 * (camera as THREE.PerspectiveCamera).projectionMatrix.elements[5];
    };
  }

  /** `size` 1: a fireball some six metres across. On open ground nothing goes downwards. */
  explode(at: THREE.Vector3, size = 1, ground = true): void {
    const add = (fire: boolean, speed: number, span: number, bulk: number, wait = 0): Bit => {
      const i = this.cursor;
      this.cursor = (this.cursor + 1) % MAX;
      const a = Math.random() * Math.PI * 2;
      const up = ground ? Math.random() ** 0.8 : Math.random() * 2 - 1;
      const flat = Math.sqrt(1 - up * up);
      const v = speed * size;
      const spread = (fire ? 0.5 : 0.2) * size;
      this.pos.set([at.x + Math.cos(a) * flat * spread, at.y + up * spread, at.z + Math.sin(a) * flat * spread], i * 3);
      return Object.assign(this.bits[i], { fire, wait, age: 0, span, size: bulk * size, vx: Math.cos(a) * flat * v, vy: up * v, vz: Math.sin(a) * flat * v, turn: Math.random() * 6.3, heat: 1 });
    };
    for (let i = 0; i < 14; i++) Object.assign(add(true, 2, 0.2 + Math.random() * 0.12, 4.2), { drag: 3, pull: 0, heat: 1.5 }); // the flash
    for (let i = 0; i < 110; i++) Object.assign(add(true, 3 + Math.random() * 13, 0.7 + Math.random() * 0.75, 1.3 + Math.random() * 1.5, Math.random() * 0.12), { drag: 4.2, pull: -1.6, heat: 0.8 + Math.random() * 0.6 });
    for (let i = 0; i < 190; i++) Object.assign(add(false, 9 + Math.random() * 19, 0.5 + Math.random() * 0.9, 0.16 + Math.random() * 0.2), { drag: 1.3, pull: 17 });
    this.points.visible = true;
  }

  update(dt: number): void {
    if (!this.points.visible) return;
    let live = false;
    for (let i = 0; i < MAX; i++) {
      const b = this.bits[i];
      const c = i * 4;
      if (b.age >= b.span) {
        this.color[c + 3] = 0;
        this.look[i * 3] = 0;
        continue;
      }
      live = true;
      if (b.wait > 0) {
        b.wait -= dt;
        this.color[c + 3] = 0;
        continue;
      }
      b.age += dt;
      const k = Math.min(1, b.age / b.span);
      const drag = Math.exp(-b.drag * dt);
      b.vx *= drag;
      b.vz *= drag;
      b.vy = b.vy * drag - b.pull * dt;
      const p = i * 3;
      this.pos[p] += b.vx * dt;
      this.pos[p + 1] += b.vy * dt;
      this.pos[p + 2] += b.vz * dt;
      if (b.fire) {
        // white-hot, yellow, orange, deep red, and then smoke
        const hot = Math.max(0, 1 - k * 1.9);
        const ember = Math.max(0, 1 - Math.abs(k - 0.3) * 2.6);
        const smoke = Math.max(0, (k - 0.5) * 2);
        this.color[c] = (hot * 1.7 + ember * 1.4) * b.heat + smoke * 0.1;
        this.color[c + 1] = (hot * 0.95 + ember * 0.4) * b.heat + smoke * 0.095;
        this.color[c + 2] = (hot * hot * 0.4 + ember * 0.05) * b.heat + smoke * 0.1;
        this.color[c + 3] = this.puffOpacity * (k < 0.12 ? k / 0.12 : 1) * (1 - k) ** 0.8 * lerp(0.8, 0.55, smoke);
        this.look[p] = b.size * lerp(0.55, 1.75, 1 - (1 - k) ** 2);
        this.look[p + 1] = b.heat > 1.45 ? 0.9 : Math.max(0, 0.62 - k * 1.5);
        this.look[p + 2] = b.turn + k * 1.4;
      } else {
        this.color[c] = 3;
        this.color[c + 1] = 1.9 - k * 1.3;
        this.color[c + 2] = 0.7 * (1 - k);
        this.color[c + 3] = 1 - k * k;
        this.look[p] = b.size * (1 - k * 0.6);
        this.look[p + 1] = 1;
      }
    }
    this.points.visible = live;
    for (const key of ["position", "aColor", "aLook"]) (this.points.geometry.attributes[key] as THREE.BufferAttribute).needsUpdate = true;
  }

  clear(): void {
    for (const b of this.bits) b.age = b.span;
    this.points.visible = false;
  }

  dispose(): void {
    this.points.geometry.dispose();
    this.points.material.dispose();
  }
}
