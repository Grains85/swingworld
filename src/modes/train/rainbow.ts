import * as THREE from "three";

// Seven helices share one draw call. Gaps keep the robots in view.
export function rainbowFunnel() {
  const pos:number[] = [], rgb:number[] = [], indices:number[] = [];
  const colors = [0xff254f,0xff8420,0xffed32,0x45ff6b,0x16eaff,0x4768ff,0xe642ff];
  for (const [j,hex] of colors.entries()) {
    const color = new THREE.Color(hex).multiplyScalar(1.45);
    for (let i=0;i<=48;i++) {
      const t=i/48, radius=1.2+5*t*t;
      const base=pos.length/3;
      for (const side of [-1,1]) {
        const a = 2*Math.PI*(j/colors.length+1.6*t)+side*.32;
        pos.push(radius*Math.cos(a),t*11,radius*Math.sin(a));
        rgb.push(color.r,color.g,color.b);
      }
      if(i) indices.push(base-2,base-1,base,base,base-1,base+1);
    }
  }
  const geo=new THREE.BufferGeometry();
  geo.setAttribute("position",new THREE.Float32BufferAttribute(pos,3));
  geo.setAttribute("color",new THREE.Float32BufferAttribute(rgb,3));
  geo.setIndex(indices);
  return new THREE.Mesh(geo,new THREE.MeshBasicMaterial({vertexColors:true,side:THREE.DoubleSide}));
}
