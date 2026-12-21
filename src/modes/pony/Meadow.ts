import * as THREE from "three";

// The ground and the blades use the same world coordinates. Fade the far
// ground into the illustrated tree line, keeping the foreground in perspective.
export class Meadow extends THREE.Group {
  private readonly time = { value: 0 };
  private readonly contacts = {
    value: Array.from({ length: 11 }, () => new THREE.Vector3(100, 100, 100)),
  };

  constructor() {
    super();
    let seed = 739;
    const random = () => ((seed = Math.imul(1664525, seed) + 1013904223 >>> 0) / 4294967296);
    const pixels = new Uint8Array(512 * 512 * 4);
    for (let i = 0; i < pixels.length; i += 4) {
      const grain = 48 + random() * 206;
      pixels[i] = pixels[i + 1] = pixels[i + 2] = grain;
      pixels[i + 3] = 255;
    }
    // Overlapping tapered strokes give the turf direction even beyond blade range.
    for (let i=0; i<27000; i++) {
      const x = random()*512, y = random()*512, dx = random()*6-3;
      const light = 80 + random()*170;
      for (let k=0;k<6;k++) {
        const at = (((Math.floor(y+k)&511)*512)+(Math.floor(x+k*dx/6)&511))*4;
        pixels[at] = light*(.64+.07*k);
      }
    }
    const texture = new THREE.DataTexture(pixels, 512, 512);
    texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
    texture.magFilter = THREE.LinearFilter;
    texture.minFilter = THREE.LinearMipmapLinearFilter;
    texture.generateMipmaps = true;
    texture.anisotropy = 4;
    texture.needsUpdate = true;

    const material = (blades: boolean) => {
      const mat = new THREE.MeshBasicMaterial({
        transparent: true, depthWrite: false, toneMapped: false, fog: false,
        map: texture, side: THREE.DoubleSide, vertexColors: true,
      });
      mat.forceSinglePass = true;
      mat.customProgramCacheKey = () => "meadow-" + blades;
      mat.onBeforeCompile = shader => {
        shader.uniforms.windTime = this.time;
        shader.uniforms.contacts = this.contacts;
        shader.vertexShader = "uniform float windTime; varying vec3 field;\n" + shader.vertexShader.replace(
          "#include <begin_vertex>", `
          vec3 transformed = position;
          field = position;
          transformed.x += position.y * (0.25*sin(2.4*position.x+position.z+windTime*1.6)
            +0.16*sin(position.x+3.1*position.z+windTime*2.7));
          vMapUv = position.xz * 0.21;
        `);
        shader.fragmentShader = "varying vec3 field; uniform vec3 contacts[11];\n" + shader.fragmentShader.replace(
          "#include <map_fragment>", `
          vec2 p = field.xz;
          float d = distance(cameraPosition.xz,p);
          float broad = sin(p.x*.62+sin(p.y*.93)) * cos(p.y*.81+p.x*.29);
          float mottling = sin(p.x*3.1+p.y*.6)*sin(p.y*2.7+sin(p.x*2.3));
          float stripe = sin(p.x*1.7 + sin(p.y*.38)*.7);
          float sun = clamp(.54+.24*broad+.105*mottling+.10*stripe+.07*sin(p.y*5.+p.x*6.),0.,1.);
          vec3 grass = mix(vec3(.042,.131,.009), vec3(.54,.691,.035),sun);
          float grain = texture2D(map,vMapUv).r;
          float patches = texture2D(map,vMapUv*.045).r;
          float leaves = texture2D(map,vMapUv*.16).r;
          float shade = smoothstep(1.,5.,abs(p.x)+sin(p.y*1.6)+patches*2.);
          grass *= mix(vec3(1.),vec3(.41,.59,.63),shade*smoothstep(.35,.76,patches*.68+leaves*.32));
          diffuseColor.rgb *= grass*(.24+1.23*grain);
          for(int i=0;i<11;i++){
            vec3 c = contacts[i];
            vec2 diff = (p-c.xz) / (i==0 ? .14 : .69);
            diffuseColor.rgb *= 1.-.52*exp(-dot(diff,diff)*1.6-max(c.y,0.)*4.);
          }
          diffuseColor.a *= 1.-smoothstep(${blades ? "10.,20." : "14.,36."},d);
        `);
      };
      return mat;
    };

    const floor = new THREE.PlaneGeometry(120, 120).rotateX(-Math.PI/2);
    floor.setAttribute("color", new THREE.Float32BufferAttribute(new Array(12).fill(1), 3));
    const turf = new THREE.Mesh(floor, material(false));
    turf.renderOrder = -3;
    this.add(turf);

    // Reuse a single batch of rooted blades. Leave the tee and rolling lane short.
    const count = 216000;
    const positions = new Float32Array(count * 9);
    const colors = new Float32Array(count * 9);
    for (let i = 0; i < count; i++) {
      const near = i > 125000;
      const x = (random() - .5) * (near ? 12 : 40);
      const z = near ? random()*14-3 : random()*40-26;
      const border = THREE.MathUtils.smoothstep(Math.max(Math.abs(x), -z - 4), 12, 16);
      const h = (.031 + random() * .059 + border * .15) * (.8 + .2 * Math.sin(x * 4 + z));
      const w = .007 + .013 * random();
      const shade = .64 + random() * .82;
      positions.set([x-w,0,z, x+w,0,z, x+(random()-.5)*h,h,z+h*.26], 9*i);
      colors.set([.49,.56,.47, .49,.56,.47, shade*1.29,shade*1.2,shade*.82], 9*i);
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position",new THREE.BufferAttribute(positions,3));
    geometry.setAttribute("color",new THREE.BufferAttribute(colors,3));
    geometry.setAttribute("uv",new THREE.BufferAttribute(new Float32Array(count*6),2));
    const blades = new THREE.Mesh(geometry,material(true));
    blades.renderOrder = -2;
    this.add(blades);
    this.addFlowers(random);
  }

  private addFlowers(random: () => number): void {
    // All petals and stems share one draw call. Keep the centre clear.
    const positions: number[] = [], colors: number[] = [];
    const vertex = (x:number,y:number,z:number,rgb:number[]) => {
      positions.push(x,y,z);
      colors.push(...rgb);
    };
    for (let cluster=0;cluster<54;cluster++) {
      const cx = (cluster%2 ? -1 : 1)*(3.4+random()*11);
      const cz = 9-random()*28;
      const petal = [[1,.97,.81],[1,.65,.025],[.62,.35,.92]][cluster%3];
      for (let i=0;i<16;i++) {
        const x = cx+random()-.5, z=cz+random()-.5;
        const h = .11+random()*.15, size=.023+random()*.032;
        const green = [.08,.24,.018];
        vertex(x-.009,0,z,green);
        vertex(x+.009,0,z,green);
        vertex(x,h,z,green);
        for (let k=0;k<10;k++) {
          const point=(angle:number,r:number,col:number[])=>{
            const y = size*Math.sin(angle)*r;
            vertex(x+Math.cos(angle)*r*size,h+y*.76,z-y*.65,col);
          };
          const a=k*Math.PI/5;
          point(0,0,[1,.45,.01]);
          point(a,k%2 ? 1 : .48,petal);
          point(a+Math.PI/5,k%2 ? .48 : 1,petal);
        }
      }
    }
    const flowers = new THREE.BufferGeometry();
    flowers.setAttribute("position",new THREE.Float32BufferAttribute(positions,3));
    flowers.setAttribute("color",new THREE.Float32BufferAttribute(colors,3));
    this.add(new THREE.Mesh(flowers,new THREE.MeshBasicMaterial({
      vertexColors:true,side:THREE.DoubleSide,toneMapped:false,
    })));
  }

  advance(dt: number, ball: THREE.Mesh, herd: readonly {position: THREE.Vector3}[]): void {
    this.time.value += dt;
    const points = this.contacts.value;
    if (ball.visible) points[0].copy(ball.position);
    else points[0].setScalar(100);
    for (let i=1;i<points.length;i++) {
      if (herd[i-1]) points[i].copy(herd[i-1].position);
      else points[i].setScalar(100);
    }
  }
}
