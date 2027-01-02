import * as THREE from "three";
import { loadArenaTexture } from "../arena/proArenaAssets";
import { buildLocomotive } from "./TrainWorld";

// Share one draw for all carriage panels, windows, running boards and bogies.
export function buildExpress(train: THREE.Group) {
  buildLocomotive(train);
  train.traverse(node => {
    if (node instanceof THREE.Mesh && node.material.emissiveIntensity > 1) {
      node.material.emissiveIntensity = .42;
    }
  });
  const panels = new THREE.InstancedMesh(new THREE.BoxGeometry(), new THREE.MeshStandardMaterial(), 128);
  const piece = new THREE.Object3D();
  let n = 0;
  function box(x: number, y: number, z: number, w: number, h: number, l: number, color: number) {
    piece.position.set(x,y,z);
    piece.scale.set(w,h,l);
    piece.updateMatrix();
    panels.setMatrixAt(n, piece.matrix);
    panels.setColorAt(n++, new THREE.Color(color));
  }
  for (let car = 0; car < 4; car++) {
    const z = 6.7 + car * 8;
    box(0,.5,z,2.25,.4,8,0x1d293b);
    box(0,1.3,z,2.2,1.45,7.65,0x195685);
    box(0,2.05,z,2.22,.16,7.7,0x89b4c8);
    box(0,1.16,z,2.23,.12,7.65,0xff9832);
    for (const side of [-1,1]) {
      for (let i=-3;i<=3;i++) box(side*1.11,1.58,z+i, .045,.48,.78,0xffdb91);
      for (const end of [-1,1]) box(side*.87,.2,z+end*2.7,.32,.4,1.5,0x111823);
    }
  }
  panels.count = n;
  train.add(panels);
}

export function dressValley(group: THREE.Group) {
  const ground = group.getObjectByName("train-ground") as THREE.Mesh<THREE.PlaneGeometry, THREE.MeshStandardMaterial>;
  ground.material.map = loadArenaTexture("/assets/arenas/pasture-grass-pro.webp", {repeatX: 44, repeatY: 72});
  ground.material.color.setHex(0x87a86c);
  // Raised banks beyond the platform, leaving the full camera corridor clear.
  const banks = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1,1), new THREE.MeshStandardMaterial({flatShading:true}), 100);
  const crowns = new THREE.InstancedMesh(new THREE.ConeGeometry(1,1,9), new THREE.MeshLambertMaterial(), 1200);
  const pose = new THREE.Object3D();
  let seed = 907;
  const rand = () => (seed = Math.imul(1664525, seed) + 1013904223 >>> 0) / 4294967296;
  let i = 0;
  for (const side of [-1,1]) {
    for (let j=0;j<50;j++) {
      const z = 12-j*8;
      const x = side*(26+rand()*8);
      const h = 2+rand()*7;
      pose.position.set(x,-.65,z);
      pose.scale.set(12,h,12+rand()*7);
      pose.updateMatrix();
      banks.setMatrixAt(i,pose.matrix);
      banks.setColorAt(i, new THREE.Color(j%3 ? 0x42673a : 0x709448));
      for (let k=0;k<4;k++) {
        const size = .65+rand()*.95;
        const tx = x+rand()*6-3, tz = z+rand()*8-4;
        for (let level=0;level<3;level++) {
          const index = i*12+k*3+level;
          const radius = (2.1-.48*level)*size;
          pose.position.set(tx,h-.85+size*(.6+level*1.64),tz);
          pose.scale.set(radius,4*size,radius);
          pose.updateMatrix();
          crowns.setMatrixAt(index,pose.matrix);
          crowns.setColorAt(index,new THREE.Color([0x123930,0x18523d,0x307756][level]).multiplyScalar(.7+rand()*.6));
        }
      }
      i++;
    }
  }
  group.add(banks,crowns);
}
