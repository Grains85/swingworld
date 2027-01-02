import * as THREE from "three";
import { islandsFor } from "./skyIslands";

// Exposed, fissured faces with a broken crown and a narrower foot. Each
// stratum has a slightly different slope so the silhouette catches light.
function rockFormation() {
  const shape = new THREE.BoxGeometry(2,2,2,2,6,1).toNonIndexed();
  const pos=shape.attributes.position;
  const tints=new Float32Array(pos.count*3);
  const ledge=[.56,.94,.78,1,.84,.96,.64];
  for(let i=0;i<pos.count;i++) {
    const x=pos.getX(i), y=pos.getY(i), z=pos.getZ(i);
    const k=Math.round((y+1)*3);
    const width=ledge[k]*(1-.13*Math.abs(z));
    const split=.08*Math.sin(9*x+2*y)+.085*Math.cos(4*x-2*z);
    pos.setXYZ(i,x*width+.14*y,y*.89+.09*x+.035*Math.sin(5*x+3*z),z*(ledge[k]-.12*Math.abs(x)+split));
    const l=.81+.11*y+.09*Math.sin(17*k+2*x)+split;
    tints.fill(l,i*3,i*3+3);
  }
  shape.setAttribute("color",new THREE.BufferAttribute(tints,3));
  shape.computeVertexNormals();
  return shape;
}

type Style = "cartoon" | "block" | "realistic";

// Only the plateau triangles belong to the playable mesh. Preserve its
// vertex grid for putting and derive watertight rock rims from its edges.
export function buildSkyCliffs(geo: THREE.PlaneGeometry, cx: number, cz: number, style: Style, n = 1) {
  const islands = islandsFor(n);
  const pos = geo.attributes.position, indices = geo.index!.array;
  const top: number[] = [];
  const boundary = new Map<number, [number, number]>();
  function edge(a: number, b: number) {
    const key = Math.min(a,b)*pos.count + Math.max(a,b);
    if (!boundary.delete(key)) boundary.set(key, [a,b]);
  }
  for (let i=0; i<indices.length; i+=3) {
    const a=indices[i], b=indices[i+1], c=indices[i+2];
    if (Math.min(pos.getY(a), pos.getY(b), pos.getY(c)) < 48) continue;
    top.push(a,b,c);
    edge(a,b); edge(b,c); edge(c,a);
  }
  geo.setIndex(top);

  const block = style === "block";
  const colors = (style === "realistic"
    ? [0x669338,0x445923,0xc4a57b,0x8a755e,0x97866e,0x514b42,0x373537]
    : block ? [0x70bd39,0x704734,0xbb7849,0x7d4842,0xa56146,0x634059,0x343557]
    : [0x96d046,0x754533,0xe29b60,0xa56051,0xc17b65,0x795372,0x474369]).map(hex=>new THREE.Color(hex));
  const vertices: number[] = [], shades: number[] = [];
  // Smooth along the actual coastline, never across a nearby shelf.
  // The upper ring still shares every edge with the original grass mesh.
  const contour = new Map<number, THREE.Vector3>();
  const neighbours = new Map<number, number[]>();
  for (const [a,b] of boundary.values()) {
    for (const [i,j] of [[a,b],[b,a]]) {
      if (!contour.has(i)) {
        contour.set(i, new THREE.Vector3(pos.getX(i)+cx,pos.getY(i),pos.getZ(i)+cz));
        neighbours.set(i, []);
      }
      neighbours.get(i)!.push(j);
    }
  }
  if (!block) for (let pass=0;pass<5;pass++) {
    const next = new Map<number, THREE.Vector3>();
    for (const [i,adj] of neighbours) if (adj.length===2) {
      next.set(i, contour.get(i)!.clone().multiplyScalar(.5)
        .addScaledVector(contour.get(adj[0])!, .25).addScaledVector(contour.get(adj[1])!, .25));
    }
    for (const [i,v] of next) contour.set(i,v);
  }
  // A single coastline must converge to a single base. Overlapping search
  // radii used to send adjacent columns to different islands, leaving an
  // open triangle at the bottom. Match each connected rim as a whole.
  const foundations = new Map<number, (typeof islands)[number]>();
  const visited = new Set<number>();
  for (const start of neighbours.keys()) {
    if (visited.has(start)) continue;
    const rim = [start];
    visited.add(start);
    const centre = new THREE.Vector3();
    for (const i of rim) {
      centre.add(contour.get(i)!);
      for (const j of neighbours.get(i)!) if (!visited.has(j)) {
        visited.add(j);
        rim.push(j);
      }
    }
    centre.divideScalar(rim.length);
    let foundation = islands[0], best = Infinity;
    for (const island of islands) {
      const [x,z,w,d,h] = island;
      const score = ((centre.x-x)/w)**2 + ((centre.z-z)/d)**2 + ((centre.y-h)/10)**2;
      if (score < best) { best = score; foundation = island; }
    }
    for (const i of rim) foundations.set(i,foundation);
  }
  const columns = new Map<number, THREE.Vector3[]>();
  function column(i: number) {
    const cached = columns.get(i);
    if (cached) return cached;
    const x = pos.getX(i)+cx, z = pos.getZ(i)+cz, y = pos.getY(i);
    const island = foundations.get(i)!;
    const [u,v,w,d,h] = island;
    const depth = Math.min(h-13, Math.sqrt(w*d)*1.12);
    const wave = Math.sin(x*.31 + z*.42)*.55 + Math.cos(z*.54 - x*.39)*.45;
    const chip = block ? Math.sin(i*37.11)*.5 + .5 : .5+.5*Math.sin(.63*x+.57*z);
    const rim = contour.get(i)!;
    const ring = (inset: number, drop: number) => new THREE.Vector3(
      rim.x+(u-rim.x)*inset, rim.y-drop, rim.z+(v-rim.z)*inset);
    const points = [new THREE.Vector3(x,y,z),ring(-.012,.62+chip*.35),ring(-.006,1.4+chip*.95),
      ring(.012+wave*.054,Math.max(2.6,depth*(.18+.04*wave))),
      ring(.065+wave*.08,depth*(.32+.045*wave)),
      ring(.14+chip*.11,depth*(.52+.06*wave)),
      ring(.41+wave*.12,depth*(.72+.1*wave)),
      new THREE.Vector3(u,h-depth,v)];
    columns.set(i,points);
    return points;
  }
  const shade = new THREE.Color();
  function face(a: THREE.Vector3, b: THREE.Vector3, c: THREE.Vector3, layer: number, light: number) {
    vertices.push(a.x,a.y,a.z,b.x,b.y,b.z,c.x,c.y,c.z);
    shade.copy(colors[layer]).multiplyScalar(light);
    for(let i=0;i<3;i++) shades.push(shade.r,shade.g,shade.b);
  }
  for (const [a,b] of boundary.values()) {
    const left=column(a), right=column(b);
    for (let j=0;j<colors.length;j++) {
      // Neighbouring rock faces share broad patches of colour. Keep
      // independent per-block tints only on the voxel course.
      const light = block ? 1+.17*Math.sin(a*7+j*19)
        : 1+.12*Math.sin(left[j].x*.24+left[j].z*.18+j*.6);
      face(right[j],left[j],left[j+1],j,light);
      if(j+1<colors.length) face(right[j],left[j+1],right[j+1],j,light*.94);
    }
  }
  const rock = new THREE.BufferGeometry();
  rock.setAttribute("position",new THREE.Float32BufferAttribute(vertices,3));
  rock.setAttribute("color",new THREE.Float32BufferAttribute(shades,3));
  rock.computeVertexNormals();
  const mat = new THREE.MeshLambertMaterial({vertexColors:true,side:THREE.DoubleSide,emissive:0x231e33});
  const cliffs = new THREE.Mesh(rock,mat);
  cliffs.name = "Wind Gate cliffs";

  // Rock ledges share the continuous shell, even on irregular coastlines.
  // Place by metres, not grid index, so the two terrain resolutions have
  // similar density. All ledges are one draw and never alter shot physics.
  const ledges: THREE.Matrix4[] = [];
  const tints: THREE.Color[] = [];
  const natural = style === "realistic";
  const used = new Set<string>();
  const pose = new THREE.Object3D();
  const variation = (seed:number) => .5+.5*Math.sin(seed*17.53+Math.cos(seed*2.7)*11);
  const {width,height,widthSegments:nx,heightSegments:nz}=geo.parameters;
  function groundLimit(x:number,z:number,r:number) {
    // Include neighbouring grass vertices, not just the centre. Two
    // shelves can almost touch while their fairways differ by 30 metres.
    const minX=Math.max(0,Math.floor(((x-r-cx)/width+.5)*nx));
    const maxX=Math.min(nx,Math.ceil(((x+r-cx)/width+.5)*nx));
    const minZ=Math.max(0,Math.floor(((z-r-cz)/height+.5)*nz));
    const maxZ=Math.min(nz,Math.ceil(((z+r-cz)/height+.5)*nz));
    let low=Infinity;
    for(let j=minZ;j<=maxZ;j++) for(let k=minX;k<=maxX;k++) {
      const y=pos.getY(j*(nx+1)+k);
      if(y>=48) low=Math.min(low,y);
    }
    return low;
  }
  for (const [i,points] of columns) {
    const [u,v] = foundations.get(i)!;
    for (const layer of [2,3,5]) {
      const p=points[layer];
      const step=layer===2 ? 4.5 : 6.5;
      const bx=Math.floor(p.x/step), bz=Math.floor(p.z/step);
      const key=layer+":"+bx+":"+bz;
      if (used.has(key)) continue;
      used.add(key);
      const seed=bx*63+bz*97+layer*7;
      const a=variation(seed), b=variation(seed+1);
      const moss=layer===2;
      const radius=moss ? 1.65+1.05*a : 3.1+1.75*a;
      const halfHeight=moss ? .7+.65*b : 3.2+4*b;
      const tilt=block ? 0 : (a-.5)*.32;
      pose.rotation.set(0,block ? 0 : Math.atan2(p.x-u,p.z-v),tilt,"YXZ");
      pose.scale.set(radius*1.35,halfHeight,radius);
      pose.position.copy(p);
      if (!moss) {
        const recess=block ? .23 : .34;
        const inset=recess*radius/Math.max(1,Math.hypot(u-p.x,v-p.z));
        pose.position.x+=(u-p.x)*inset;
        pose.position.z+=(v-p.z)*inset;
      }
      const extent=halfHeight*1.02+radius*1.55*Math.abs(tilt);
      const ceiling=groundLimit(pose.position.x,pose.position.z,2*radius+halfHeight*Math.abs(tilt)+Math.max(width/nx,height/nz));
      pose.position.y=Math.min(p.y,ceiling-extent-(natural ? .9 : 1.65));
      if (p.y-pose.position.y>halfHeight+2.5) continue;
      pose.updateMatrix();
      ledges.push(pose.matrix.clone());
      const tint=moss ? colors[0] : colors[layer===3 ? 2 : 4];
      tints.push(tint.clone().multiplyScalar((.76+.55*variation(seed+4))*(layer===5 ? .68 : 1)));
    }
  }
  const crag = block ? new THREE.BoxGeometry(2,2,2) : natural ? rockFormation() : new THREE.DodecahedronGeometry(1,0);
  const relief = new THREE.MeshLambertMaterial({vertexColors:natural,emissive:0x141121});
  const outcrops = new THREE.InstancedMesh(crag,relief,ledges.length);
  outcrops.name = "Wind Gate ledges";
  ledges.forEach((m,i)=>{outcrops.setMatrixAt(i,m);outcrops.setColorAt(i,tints[i]);});

  // Four octaves in world space keep the cloud deck stationary as the
  // player moves. Fade to sunlit haze before reaching the panorama.
  const deck = new THREE.PlaneGeometry(2000,2000).rotateX(-Math.PI/2);
  const clouds = new THREE.ShaderMaterial({
    transparent:true, depthWrite:false,
    uniforms: { block: {value:block} },
    vertexShader: `
      varying vec3 world;
      void main(){
        world=(modelMatrix*vec4(position,1.)).xyz;
        gl_Position=projectionMatrix*viewMatrix*vec4(world,1.);
      }`,
    fragmentShader: `
      varying vec3 world;
      uniform bool block;
      float hash(vec2 p){
        vec3 q=fract(p.xyx*vec3(.1031,.1030,.0973));
        q+=dot(q,q.yzx+33.33);
        return fract((q.x+q.y)*q.z);
      }
      float noise(vec2 p){
        vec2 i=floor(p),f=fract(p);
        f=f*f*(3.-2.*f);
        return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),
                   mix(hash(i+vec2(0,1)),hash(i+1.),f.x),f.y);
      }
      void main(){
        vec2 p=world.xz/42.;
        if(block) p=floor(p*16.)/16.;
        float n=noise(p)*.54+noise(p*2.35)*.26+noise(p*5.2)*.14+noise(p*11.)*.06;
        vec3 c=mix(vec3(.027,.073,.26),vec3(.15,.37,.67),smoothstep(.25,.62,n));
        c=mix(c,vec3(1.,.96,.89),smoothstep(.59,.82,n));
        float dist=distance(cameraPosition,world)+80.*(n-.5);
        float haze=smoothstep(130.,520.,dist);
        gl_FragColor=vec4(mix(c,vec3(.50,.62,.9),haze),1.-smoothstep(275.,550.,dist));
        #include <colorspace_fragment>
      }`
  });
  const sea = new THREE.Mesh(deck,clouds);
  sea.renderOrder = -4;
  sea.name = "Wind Gate clouds";
  sea.position.set(cx,8,cz);
  const group = new THREE.Group();
  group.add(cliffs,outcrops,sea);
  return {group,dispose(){rock.dispose();mat.dispose();outcrops.dispose();crag.dispose();relief.dispose();deck.dispose();clouds.dispose();}};
}
