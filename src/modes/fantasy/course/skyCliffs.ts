import * as THREE from "three";
import { islandsFor } from "./skyIslands";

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
    ? [0x889747,0x594a35,0x96897b,0x6a6770,0x81766b,0x4a5269,0x383f58]
    : block ? [0x70bd39,0x704734,0xbb7849,0x7d4842,0xa56146,0x634059,0x343557]
    : [0x96d046,0x754533,0xe29b60,0xa56051,0xc17b65,0x795372,0x474369]).map(hex=>new THREE.Color(hex));
  const vertices: number[] = [], shades: number[] = [];
  const columns = new Map<number, THREE.Vector3[]>();
  function column(i: number) {
    const cached = columns.get(i);
    if (cached) return cached;
    const x = pos.getX(i)+cx, z = pos.getZ(i)+cz, y = pos.getY(i);
    const island = islands.find(([u,v,w,d])=>Math.hypot((x-u)/w,(z-v)/d)<1.1)!;
    const [u,v,w,d,h] = island;
    const depth = Math.min(h-13, Math.sqrt(w*d)*1.12);
    const wave = Math.sin(x*.31 + z*.42)*.55 + Math.cos(z*.54 - x*.39)*.45;
    const chip = Math.sin(i*37.11)*.5 + .5;
    const ring = (inset: number, drop: number) => new THREE.Vector3(
      x+(u-x)*inset, y-drop, z+(v-z)*inset);
    const points = [ring(0,0),ring(-.006,.48+chip*.35),ring(.018,1.4+chip*.55),
      ring(.025+chip*.036,depth*(.18+.04*wave)),
      ring(.11+wave*.055,depth*(.32+.045*wave)),
      ring(.18+chip*.11,depth*(.52+.06*wave)),
      ring(.46+wave*.12,depth*(.72+.1*wave)),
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
      const light = 1+.17*Math.sin(a*7+j*19);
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
  group.add(cliffs,sea);
  return {group,dispose(){rock.dispose();mat.dispose();deck.dispose();clouds.dispose();}};
}
