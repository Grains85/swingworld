import * as THREE from "three";
import { L } from "../../i18n/index";
import { disposeObject3D } from "../shared/golfBallMesh";

type Point = [number, number, number];
const brown = 0x572a19, tan = 0xa45528, gold = 0xffc35c, teal = 0x086975;
function piece(group: THREE.Group, shape: THREE.BufferGeometry, color: number, at: Point) {
  const mesh = new THREE.Mesh(shape, new THREE.MeshStandardMaterial({
    color, roughness: color === gold ? .26 : .69, metalness: color === gold ? .64 : 0,
  }));
  mesh.position.set(...at);
  mesh.castShadow = true;
  group.add(mesh);
  return mesh;
}
function oval(g: THREE.Group, color: number, at: Point, size: Point) {
  const mesh = piece(g, new THREE.SphereGeometry(1,20,12),color,at);
  mesh.scale.set(...size);
  return mesh;
}
function strap(g: THREE.Group, color: number, radius: number, ...points: Point[]) {
  const path = new THREE.CatmullRomCurve3(points.map(p => new THREE.Vector3(...p)));
  return piece(g, new THREE.TubeGeometry(path,24,radius,8),color,[0,0,0]);
}

// Sol's local coordinates in metres, nose along +Z. The visible flank is -X.
function makeSaddle(g: THREE.Group) {
  for (const sign of [-1,1]) {
    const x = .35*sign;
    // A quilted cloth with a rounded rear corner and a forward-cut leather flap.
    const panel = (shape:THREE.Shape, offset:number, color:number) => {
      const geo = new THREE.ExtrudeGeometry(shape, {depth:.015, bevelSize:.008, bevelThickness:.006, bevelSegments:3});
      geo.rotateY(-Math.PI/2);
      const vertices = geo.getAttribute("position");
      for (let i=0;i<vertices.count;i++) {
        const y = vertices.getY(i);
        const z = vertices.getZ(i);
        vertices.setXYZ(i,vertices.getX(i)-sign*(y-.78)*.075,1.22+(y-1.22)*.86,z*.87);
      }
      geo.computeVertexNormals();
      piece(g,geo,color,[offset*sign+.0075,0,0]);
    };
    const pad = new THREE.Shape();
    pad.moveTo(-.425,1.204);
    pad.quadraticCurveTo(-.454,.78,-.31,.772);
    pad.lineTo(.207,.772);
    pad.quadraticCurveTo(.324,.79,.313,1.218);
    pad.lineTo(-.425,1.204);
    panel(pad,.423,teal);
    strap(g,gold,.009,[.423*sign,1.184,-.358],[.44*sign,.883,-.317],
      [.44*sign,.845,-.22],[.44*sign,.85,.176],[.44*sign,.894,.225],[.423*sign,1.184,.257]);
    const flap = new THREE.Shape();
    flap.moveTo(-.237,1.239);
    flap.bezierCurveTo(-.21,1.04,-.11,1.07,-.064,.898);
    flap.bezierCurveTo(.01,.814,.175,.84,.21,.954);
    flap.quadraticCurveTo(.313,1.26,.172,1.245);
    flap.lineTo(-.237,1.239);
    panel(flap,.463,brown);
    oval(g,tan,[.466*sign,1.065,.191],[.024,.128,.052]).rotation.x=.26;
    strap(g,0xcd9257,.005,[.451*sign,1.2,-.18],[.47*sign,1,-.078],
      [.47*sign,.902,-.036],[.47*sign,.88,.072],[.47*sign,.925,.17]);
    strap(g,brown,.025,[.12*sign,1.29,.03],[x*1.4,1.1,.06],[x*1.4,.73,.02]);
    strap(g,gold,.013,[x*1.4,.74,.02],[x*1.4,.62,-.064],[x*1.4,.6,.02],
      [x*1.4,.62,.104],[x*1.4,.74,.02]);
    strap(g,brown,.035,[x,1,.2],[x,.75,.2],[.24*sign,.56,.2],[0,.54,.2]);
    for (let k=0;k<4;k++) oval(g,gold,[x*1.27,.94,-.24+.043*k],[.009,.012,.012]);
  }
  oval(g,teal,[0,1.205,-.03],[.416,.075,.34]);
  oval(g,brown,[0,1.274,-.018],[.29,.081,.31]);
  oval(g,tan,[0,1.326,-.27],[.26,.084,.093]);
  oval(g,tan,[0,1.31,.204],[.225,.07,.07]);
  g.scale.x = .94;
}

function makeBridle(g: THREE.Group) {
  for (const s of [-1,1]) {
    strap(g,brown,.015,[0,1.56,.9],[.263*s,1.47,.967],[.232*s,1.325,1.046],
      [.19*s,1.235,1.13],[.141*s,1.169,1.205]);
    strap(g,teal,.017,[.263*s,1.47,.967],[.239*s,1.49,1.106],[0,1.491,1.235]);
    strap(g,brown,.018,[0,1.127,1.205],[.137*s,1.207,1.235],[.111*s,1.282,1.247],[0,1.312,1.246]);
    oval(g,gold,[.272*s,1.47,.967],[.015,.026,.026]);
    oval(g,gold,[.226*s,1.31,1.057],[.012,.013,.013]);
    piece(g,new THREE.TorusGeometry(.032,.007,8,24),gold,[.144*s,1.15,1.21]).rotation.y=Math.PI/2;
  }
}

// Riding scenes reuse the same equipment, bound to the rig before the first stride.
export function fitRidingTack(horse: THREE.Group) {
  const saddle = new THREE.Group(), bridle = new THREE.Group();
  makeSaddle(saddle);
  makeBridle(bridle);
  horse.add(saddle,bridle);
  horse.getObjectByName("Torso2")?.attach(saddle);
  horse.getObjectByName("Head")?.attach(bridle);
  return () => {
    for (const group of [saddle,bridle]) {
      group.removeFromParent();
      disposeObject3D(group);
    }
  };
}

/** Equipment is built once. Animation only transforms existing objects. */
export class StableCare {
  step = 0;
  readonly root = new THREE.Group();
  readonly saddle = new THREE.Group();
  readonly bridle = new THREE.Group();
  private pick = new THREE.Group();
  private brush = new THREE.Group();
  private dirt = new THREE.Group();
  private mud = new THREE.Group();
  private head?: THREE.Object3D;
  private leg?: THREE.Object3D;
  private legRest = new THREE.Quaternion();
  private lifted = false;
  private shoe = new THREE.Group();
  private parentRotation = new THREE.Quaternion();
  private turn = new THREE.Quaternion();
  private axis = new THREE.Vector3();
  private bind = new THREE.Matrix4();
  private tmp = new THREE.Matrix4();
  private focus = new THREE.Vector3();
  private eye = new THREE.Vector3();
  private look = new THREE.Vector3();

  private readonly horse: THREE.Group;
  constructor(horse: THREE.Group) {
    this.horse = horse;
    horse.add(this.root);
    this.root.add(this.pick,this.brush,this.saddle,this.bridle,this.dirt,this.mud);
    this.head = horse.getObjectByName("Head");
    this.leg = horse.getObjectByName("FrontLowerLegR");
    this.root.add(this.shoe);
    this.shoe.add(this.mud, this.pick);
    oval(this.shoe,0x523931,[0,.012,0],[.108,.033,.122]);
    strap(this.shoe,0xb7bdc1,.016,[-.078,-.021,-.08],[-.092,-.021,.02],[0,-.021,.105],[.092,-.021,.02],[.078,-.021,-.08]);
    for (const sign of [-1,1]) {
      for (const z of [-.055,-.015,.025]) oval(this.shoe,0x454441,[sign*.089,-.038,z],[.005,.003,.005]);
    }
    makeSaddle(this.saddle);
    makeBridle(this.bridle);
    this.pick.scale.setScalar(.85);
    oval(this.pick,teal,[-.14,-.095,0],[.112,.025,.026]).rotation.z=.42;
    strap(this.pick,0xb7c9d4,.012,[-.09,-.076,0],[.01,-.06,0],[.037,-.05,.006],[.037,-.018,.01]);
    oval(this.brush,teal,[0,0,0],[.033,.079,.135]);
    strap(this.brush,gold,.018,[0,0,-.09],[-.07,0,0],[0,0,.09]);
    for(let i=0;i<7;i++) oval(this.brush,0xffdb94,[.044,0,(i-3)*.03],[.04,.053,.016]);
    for(let i=0;i<18;i++) {
      const z = .44 - i*.048;
      oval(this.dirt,i%2 ? 0x743c1f : 0x925432,[-(z<-.26?.405:.338),.91+.065*Math.sin(i*2),z],[.009,.019+.009*Math.sin(i),.046]);
      const grit = piece(this.mud,new THREE.DodecahedronGeometry(1),i%2 ? 0xa27546 : 0xc28b52,
        [.042*Math.cos(i*2),-.024,.08-i*.008]);
      grit.material.emissive.setHex(0x301907);
      grit.scale.set(.021+.008*Math.cos(i),.006,.014+.005*Math.sin(i));
      grit.rotation.y=i*1.7;
    }
    this.root.visible=false;
  }

  private reverse = false;
  private brushHeight = .95;
  private strokes = 3;
  stroke(direction:number, loft:number, speed:number) {
    this.reverse = direction<0;
    this.brushHeight = THREE.MathUtils.clamp(.84+loft*.35,.87,1.055);
    this.strokes = 2 + Math.round(THREE.MathUtils.clamp(speed,0,1)*3);
  }

  get hint() {
    return (this.step+1) + "/4 · " + [
      L("Kratsa framhoven","Pick out the front hoof"), L("Borsta pälsen","Brush the coat"),
      L("Lägg på sadeln","Saddle up"), L("Sätt på tränset","Fit the bridle"),
    ][this.step] + L(" · Slå ett slag"," · Take a shot");
  }

  start(camera: THREE.PerspectiveCamera) {
    this.step=0;
    this.root.visible=true;
    if(this.head) {
      this.head.updateWorldMatrix(true,false);
      this.bind.copy(this.head.matrixWorld).invert().multiply(this.horse.matrixWorld);
    }
    this.frame(camera,0,1);
  }

  // Remove our additive bend before the animation mixer samples the next pose.
  restoreLeg() {
    if(this.leg && this.lifted) this.leg.quaternion.copy(this.legRest);
    this.lifted = false;
  }

  frame(camera: THREE.PerspectiveCamera, progress:number, blend:number) {
    const k=this.step, p=Math.min(1,progress), wave=Math.sin(p*Math.PI*2*this.strokes);
    const sweep = this.reverse ? 1-p : p;
    this.pick.visible=k===0 && p<.98;
    this.brush.visible=k===1 && p<.98;
    this.mud.visible=k===0;
    this.dirt.visible=k<2;
    this.saddle.visible=k>=2;
    this.bridle.visible=k===3;
    this.shoe.visible = k===0;
    const lift = 1-THREE.MathUtils.smoothstep(p,.74,.96);
    if(k===0 && this.leg?.parent) {
      this.restoreLeg();
      this.legRest.copy(this.leg.quaternion);
      this.leg.parent.getWorldQuaternion(this.parentRotation).invert();
      this.axis.set(1,0,-.28).normalize().applyQuaternion(this.horse.quaternion).applyQuaternion(this.parentRotation);
      this.turn.setFromAxisAngle(this.axis,1.34*lift);
      this.leg.quaternion.premultiply(this.turn);
      this.lifted=true;
      this.shoe.quaternion.setFromAxisAngle(this.axis.set(1,0,-.28).normalize(),1.34*lift);
      this.shoe.position.set(0,-.389,.01).applyQuaternion(this.shoe.quaternion);
      this.shoe.position.add(this.horse.worldToLocal(this.leg.getWorldPosition(this.eye)));
    }
    // Track the next clump with the hook, then flick it away from the sole.
    const cursor = THREE.MathUtils.clamp((p-.024)/.038,0,17);
    const flick = Math.sin((cursor%1)*Math.PI);
    this.pick.position.set(.042*Math.cos(cursor*2)-.031, -.011-.022*flick, .0715-.008*cursor);
    this.brush.position.set(-.384-.05*THREE.MathUtils.smoothstep(sweep,.69,.88),this.brushHeight+.063*wave,.45-.93*sweep+.063*wave);
    this.brush.rotation.x=.25*wave;
    this.brush.rotation.z=(.935-this.brush.position.y)*1.25;
    for(let i=0;i<18;i++){
      const fleck=this.mud.children[i];
      const fall=Math.max(0,p-.024-i*.038);
      fleck.position.y=-.024-fall*.47;
      fleck.position.z=.08-i*.008-3*fall*fall;
      fleck.visible=fall<.18;
      this.dirt.children[i].visible=k===0 || p<((this.reverse?17-i:i)+1)/19;
    }
    this.saddle.position.y=k===2 ? .56*(1-THREE.MathUtils.smoothstep(p,0,.78)) : 0;
    this.bridle.position.z=.42*(1-THREE.MathUtils.smoothstep(p,0,.76));
    if(k===3 && this.head) {
      this.head.updateWorldMatrix(true,false);
      this.tmp.copy(this.horse.matrixWorld).invert().multiply(this.head.matrixWorld).multiply(this.bind);
      this.bridle.updateMatrix();
      this.bridle.matrix.premultiply(this.tmp);
      this.bridle.matrixAutoUpdate=false;
      this.bridle.matrixWorldNeedsUpdate=true;
    }
    const close=k===0 ? .15 : k===3 ? 1 : 0;
    const height=k===0 ? .31 : k===3 ? 1.33 : k===2 ? 1.07 : .93;
    const distance=k===0 ? .76 : k===3 ? 1.75 : 2.64;
    const reveal=THREE.MathUtils.smoothstep(p,.76,1);
    this.focus.set(close*(1-reveal),height+(.87-height)*reveal,0).add(this.horse.position);
    this.eye.copy(this.focus);
    this.eye.z+= distance+(3-distance)*reveal;
    if(k===0) {
      this.eye.x-=.62*lift;
      this.eye.y+=.36-.4*lift;
    } else this.eye.y+=.36;
    camera.position.lerp(this.eye,blend);
    this.look.lerp(this.focus,blend);
    camera.lookAt(this.look);
  }

  dispose() {
    this.restoreLeg();
    this.root.removeFromParent();
    disposeObject3D(this.root);
  }
}
