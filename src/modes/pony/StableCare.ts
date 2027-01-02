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
  const girth = new THREE.Group();
  girth.name = "Girth";
  const buckles = new THREE.Group();
  buckles.name = "GirthBuckles";
  girth.add(buckles);
  g.add(girth);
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
    // Place the roll on the outside of the flap, with a sewn leather border.
    oval(g,tan,[.475*sign,1.066,.172],[.024,.12,.044]).rotation.x=.24;
    strap(g,0xbd8250,.004,[.476*sign,1.183,.178],[.48*sign,1.12,.135],
      [.484*sign,1.01,.113],[.48*sign,.948,.14]);
    strap(g,0xcd9257,.005,[.451*sign,1.2,-.18],[.47*sign,1,-.078],
      [.47*sign,.902,-.036],[.47*sign,.88,.072],[.47*sign,.925,.17]);
    // With no rider, run the irons up the leathers against the flaps.
    const iron = .985;
    const outer = x*1.41;
    strap(g,brown,.021,[.44*sign,1.196,.06],[outer,1.15,.06],[outer,iron,.02]);
    oval(g,gold,[.51*sign,1.15,.06],[.01,.012,.012]);
    strap(g,gold,.013,[outer,iron,.02],[outer,iron-.12,-.064],[outer,iron-.14,.02],
      [outer,iron-.12,.104],[outer,iron,.02]);
    // Follow the barrel behind the elbow, with the buckle below the pad.
    strap(girth,brown,.033,[.377*sign,1,.145],[.39*sign,.81,.145],[.3*sign,.65,.145],
      [.17*sign,.611,.145],[0,.593,.145]);
    strap(girth,tan,.009,[.397*sign,.82,.145],[.366*sign,.738,.145],[.304*sign,.642,.145]);
    const buckle = piece(buckles,new THREE.TorusGeometry(.026,.006,6,16),gold,
      [.403*sign,.795,.145]);
    buckle.rotation.y=Math.PI/2;
    buckle.scale.y=.74;
    for (let k=0;k<4;k++) oval(g,gold,[x*1.27,.94,-.24+.043*k],[.009,.012,.012]);
  }
  // A continuous padded arch overlaps both panels all the way to their corners.
  const arch = new THREE.Shape();
  arch.moveTo(-.397,1.174);
  arch.bezierCurveTo(-.39,1.309,.39,1.309,.397,1.174);
  arch.lineTo(.367,1.158);
  arch.bezierCurveTo(.36,1.27,-.36,1.27,-.367,1.158);
  arch.closePath();
  piece(g,new THREE.ExtrudeGeometry(arch,{depth:.625,bevelSize:.009,bevelThickness:.008,
    curveSegments:24,bevelSegments:3}),teal,[0,0,-.364]);
  // One continuous leather seat. Each section runs across the back
  // from left to right, narrowing at the waist behind the pommel.
  const sections: [number,number,number,number][] = [
    // z, half width, crown height, side drop
    [-.344,.186,1.325,.05],[-.322,.245,1.395,.102],[-.286,.274,1.406,.113],
    [-.24,.288,1.368,.09],[-.17,.284,1.334,.076],[-.08,.258,1.32,.066],
    [.015,.209,1.323,.064],[.10,.175,1.337,.068],[.17,.19,1.376,.093],
    [.212,.216,1.384,.104],[.242,.215,1.325,.058],
  ];
  const vertices:number[] = [], indices:number[] = [];
  const sides=24;
  for (const [j,[z,width,top,drop]] of sections.entries()) {
    for(let i=0;i<sides;i++) {
      const angle=i*2*Math.PI/sides;
      const x=Math.sin(angle), y=Math.cos(angle);
      vertices.push(width*x,y>=0 ? top-drop*x*x : top-drop+(top-drop-1.228)*y,z);
      if(j===0) continue;
      const a=(j-1)*sides+i, b=(j-1)*sides+(i+1)%sides;
      indices.push(a,a+sides,b,b,a+sides,b+sides);
    }
  }
  const end=(sections.length-1)*sides;
  for(let i=1;i<sides-1;i++) indices.push(0,i,i+1,end,end+i+1,end+i);
  const seat=new THREE.BufferGeometry();
  seat.setAttribute("position",new THREE.Float32BufferAttribute(vertices,3));
  seat.setIndex(indices);
  seat.computeVertexNormals();
  piece(g,seat,brown,[0,0,0]).name="SaddleSeat";
  for(const sign of [-1,1]) {
    strap(g,tan,.006,...sections.map(([z,width,top,drop]):Point=>[sign*width,top-drop,z]));
  }
  g.scale.x = .94;
  return {girth, buckles};
}

// The rail carries the seat, leaving the skirts and stirrups free on both sides.
function makeTackCart(g: THREE.Group) {
  function beam(color:number, at:Point, size:Point) {
    piece(g,new THREE.BoxGeometry(...size),color,at);
  }
  beam(tan,[0,.21,0],[.55,.09,1.08]);
  beam(teal,[0,.21,0],[.56,.04,1.09]);
  for(const z of [-.39,.39]) {
    beam(brown,[0,.6,z],[.09,.75,.09]);
    beam(gold,[0,.32,z],[.096,.04,.096]);
    for(const x of [-.22,.22]) {
      piece(g,new THREE.CylinderGeometry(.1,.1,.06,18),0x302429,[x,.1,z]).rotation.z=Math.PI/2;
      oval(g,gold,[x,.1,z],[.04,.046,.046]);
    }
  }
  beam(teal,[0,.93,-.03],[.22,.12,.95]);
  beam(tan,[.14,.86,.46],[.07,1.3,.07]);
  oval(g,gold,[.14,1.52,.46],[.055,.055,.055]);
  beam(brown,[-.025,1.45,.46],[.36,.05,.06]);
  oval(g,gold,[-.2,1.46,.46],[.035,.045,.035]);
}

function makeBridle(g: THREE.Group) {
  for (const s of [-1,1]) {
    // Route the cheekpiece outside the mane and behind the eye.
    const temple: Point = [.251*s,1.466,1.012];
    const buckle: Point = [.223*s,1.31,1.073];
    strap(g,brown,.014,[0,1.56,.9],[.17*s,1.538,.943],temple,
      [.249*s,1.381,1.037],buckle,[.19*s,1.235,1.13],[.144*s,1.171,1.21]);
    strap(g,teal,.015,temple,[.212*s,1.474,1.052],[.133*s,1.472,1.094],[0,1.466,1.115]);
    strap(g,brown,.018,[0,1.127,1.205],[.137*s,1.207,1.235],[.111*s,1.282,1.247],[0,1.312,1.246]);
    oval(g,gold,temple,[.02,.022,.022]);
    piece(g,new THREE.TorusGeometry(.016,.004,6,16),gold,buckle).rotation.y=Math.PI/2;
    piece(g,new THREE.TorusGeometry(.032,.007,8,24),gold,[.144*s,1.15,1.21]).rotation.y=Math.PI/2;
  }
}

// Riding scenes reuse the same equipment, bound to the rig before the first stride.
export function fitRidingTack(horse: THREE.Group) {
  const saddle = new THREE.Group(), bridle = new THREE.Group();
  makeSaddle(saddle);
  saddle.name = "RidingSaddle";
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
  part = 0;
  private readonly legs = ["FrontLowerLegR","BackLowerLegR","BackLowerLegL","FrontLowerLegL"];

  advance() {
    this.restoreLeg();
    if (++this.part >= [4,2,1,1][this.step]) {
      this.step++;
      this.part=0;
    }
    if (this.step===0) this.leg=this.horse.getObjectByName(this.legs[this.part]);
  }
  readonly root = new THREE.Group();
  readonly saddle = new THREE.Group();
  readonly bridle = new THREE.Group();
  readonly cart = new THREE.Group();
  private crown = new THREE.Vector3(0,1.56,.9);
  private hanger = new THREE.Vector3();
  private headTurn = new THREE.Quaternion();
  private girth: THREE.Group;
  private buckles: THREE.Group;
  private pick = new THREE.Group();
  private brush = new THREE.Group();
  private readonly tufts: THREE.InstancedMesh;
  // Local z up to which mud remains, independently on each flank.
  readonly mudEdge = new THREE.Vector2(.535, .535);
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
    this.root.add(this.pick,this.brush,this.saddle,this.bridle,this.mud);
    this.head = horse.getObjectByName("Head");
    this.leg = horse.getObjectByName("FrontLowerLegR");
    this.root.add(this.shoe);
    this.shoe.add(this.mud, this.pick);
    oval(this.shoe,0x523931,[0,.012,0],[.108,.033,.122]);
    strap(this.shoe,0xb7bdc1,.016,[-.078,-.021,-.08],[-.092,-.021,.02],[0,-.021,.105],[.092,-.021,.02],[.078,-.021,-.08]);
    for (const sign of [-1,1]) {
      for (const z of [-.055,-.015,.025]) oval(this.shoe,0x454441,[sign*.089,-.038,z],[.005,.003,.005]);
    }
    ({girth:this.girth,buckles:this.buckles} = makeSaddle(this.saddle));
    makeBridle(this.bridle);
    makeTackCart(this.cart);
    this.root.add(this.cart);
    this.pick.scale.setScalar(.85);
    // Tilt the grip clear of the sole, keeping the metal tip on the dirt.
    const grip = new THREE.Group();
    grip.position.set(-.09,-.096,0);
    grip.rotation.y = -.35;
    grip.rotation.z = .24;
    this.pick.add(grip);
    oval(grip,teal,[-.062,-.019,0],[.098,.023,.024]).rotation.z=.42;
    const hook = strap(this.pick,0xd3e0ee,.009,[-.09,-.096,0],[-.018,-.092,-.025],
      [.026,-.073,-.026],[.041,-.044,-.012],[.037,-.018,.01]);
    hook.material.emissive.setHex(0x42454b);
    oval(this.brush,teal,[0,0,0],[.033,.079,.135]);
    strap(this.brush,gold,.018,[0,0,-.09],[-.07,0,0],[0,0,.09]);
    // A flat bed of short tufts, on the coat side of the wooden back.
    const tufts = new THREE.InstancedMesh(new THREE.CylinderGeometry(.009,.011,.036,7),
      new THREE.MeshStandardMaterial({color:0xe9ba79,roughness:.94}), 27 + 32);
    const tuft = new THREE.Matrix4().makeRotationZ(-Math.PI/2);
    for(let i=0;i<27;i++) {
      const row = i%3-1, col = Math.floor(i/3)-4;
      tuft.setPosition(.034-.003*Math.abs(row),row*.039,col*.025);
      tufts.setMatrixAt(i,tuft);
    }
    // A flared outer row projects 7 mm beyond the oval back. Keep the
    // roots inside the back and the tips level with the inner tufts.
    const tip = new THREE.Vector3();
    const root = new THREE.Vector3();
    const up = new THREE.Vector3(0,1,0);
    for(let i=0;i<32;i++) {
      const a=i*Math.PI/16, y=Math.sin(a), z=Math.cos(a);
      root.set(.012,.065*y,.115*z);
      tip.set(.051,.086*y,.142*z);
      const length = root.distanceTo(tip);
      tuft.makeRotationFromQuaternion(new THREE.Quaternion().setFromUnitVectors(up,tip.clone().sub(root).normalize()));
      tuft.scale(new THREE.Vector3(1,length/.036,1));
      tuft.setPosition(root.lerp(tip,.5));
      tufts.setMatrixAt(27+i,tuft);
    }
    this.tufts = tufts;
    this.brush.add(tufts);
    for(let i=0;i<18;i++) {
      const grit = piece(this.mud,new THREE.DodecahedronGeometry(1),i%2 ? 0xa27546 : 0xc28b52,
        [.042*Math.cos(i*2),-.024,.08-i*.008]);
      grit.material.emissive.setHex(0x301907);
      grit.scale.set(.021+.008*Math.cos(i),.006,.014+.005*Math.sin(i));
      grit.rotation.y=i*1.7;
    }
    this.root.visible=false;
  }

  private brushTilt = 0;
  private brushHeight = .95;
  private strokes = 3;
  stroke(direction:number, loft:number, speed:number) {
    this.brushTilt = THREE.MathUtils.clamp(direction,-.6,.6)*.28;
    this.brushHeight = THREE.MathUtils.clamp(.84+loft*.35,.87,1.055);
    this.strokes = 2 + Math.round(THREE.MathUtils.clamp(speed,0,1)*3);
  }

  get hint() {
    const index = [0,4,6,7][this.step]+this.part;
    return (index+1) + "/8 · " + [
      L("Kratsa höger framhov","Pick right fore hoof"), L("Kratsa höger bakhov","Pick right hind hoof"),
      L("Kratsa vänster bakhov","Pick left hind hoof"), L("Kratsa vänster framhov","Pick left fore hoof"),
      L("Borsta vänster sida","Brush left side"), L("Borsta höger sida","Brush right side"),
      L("Lägg på sadeln","Saddle up"), L("Sätt på tränset","Fit the bridle"),
    ][index] + L(" · Slå ett slag"," · Take a shot");
  }

  start(camera: THREE.PerspectiveCamera, rinseLook?: THREE.Vector3) {
    this.restoreLeg();
    this.step=this.part=0;
    this.leg=this.horse.getObjectByName(this.legs[0]);
    this.stroke(0,.18,.5);
    this.root.visible=true;
    if(this.head) {
      this.head.updateWorldMatrix(true,false);
      this.bind.copy(this.head.matrixWorld).invert().multiply(this.horse.matrixWorld);
    }
    if (rinseLook) {
      this.look.copy(rinseLook);
      this.frame(camera, 0, 0, 0);
    } else this.frame(camera,0,1);
  }

  // Remove our additive bend before the animation mixer samples the next pose.
  restoreLeg() {
    if(this.leg && this.lifted) this.leg.quaternion.copy(this.legRest);
    this.lifted = false;
  }

  frame(camera: THREE.PerspectiveCamera, progress:number, blend:number, approach = 1) {
    const k=this.step, p=Math.min(1,progress);
    const side = (k===0 && this.part>=2) || (k===1 && this.part===0) ? -1 : 1;
    const hind = k===0 && (this.part===1 || this.part===2);
    this.brush.scale.x=side;
    this.pick.visible=k===0 && p<.98 && approach>.45;
    this.brush.visible=k===1 && p<.98;
    this.mud.visible=k===0;
    this.saddle.visible=k>=2;
    this.bridle.visible=k>=2;
    this.shoe.visible = k===0;
    const lift = THREE.MathUtils.smoothstep(approach,.05,.78)*(1-THREE.MathUtils.smoothstep(p,.74,.96));
    if(k===0 && this.leg?.parent) {
      this.restoreLeg();
      this.legRest.copy(this.leg.quaternion);
      this.leg.parent.getWorldQuaternion(this.parentRotation).invert();
      this.axis.set(1,0,-.28*side).normalize().applyQuaternion(this.horse.quaternion).applyQuaternion(this.parentRotation);
      this.turn.setFromAxisAngle(this.axis,1.34*lift);
      this.leg.quaternion.premultiply(this.turn);
      this.lifted=true;
      this.shoe.quaternion.setFromAxisAngle(this.axis.set(1,0,-.28*side).normalize(),1.34*lift);
      this.shoe.position.set(0,hind ? -.438 : -.389,.01).applyQuaternion(this.shoe.quaternion);
      this.shoe.position.add(this.horse.worldToLocal(this.leg.getWorldPosition(this.eye)));
    }
    // Track the next clump with the hook, then flick it away from the sole.
    const cursor = THREE.MathUtils.clamp((p-.024)/.038,0,17);
    const flick = Math.sin((cursor%1)*Math.PI);
    this.pick.rotation.z = -.32;
    this.pick.position.set(.037,-.018,.01).multiplyScalar(-.85).applyQuaternion(this.pick.quaternion);
    this.pick.position.x += .042*Math.cos(cursor*2);
    this.pick.position.y -= .030+.022*flick;
    this.pick.position.z += .08-.008*cursor;
    // Bring the hook in from below only after the hoof has left the ground.
    this.pick.position.y -= .38*(1-THREE.MathUtils.smoothstep(approach,.45,1));
    // Short, overlapping strokes with the coat. Lift the bristles on
    // the return. Aim controls tilt, never brushing against the hair.
    const cycle = p*this.strokes;
    const pass = Math.min(this.strokes-1,Math.floor(cycle));
    const t = cycle-pass;
    const contact = THREE.MathUtils.smoothstep(t,0,.72);
    const back = THREE.MathUtils.smoothstep(t,.72,1);
    const reach = 1.36/(this.strokes+.36);
    const start = pass/(this.strokes+.36);
    const cleaned = start+reach*contact;
    const sweep = cleaned-(pass+1<this.strokes ? .36/(this.strokes+.36)*back : 0);
    const offCoat = pass+1<this.strokes ? Math.sin(back*Math.PI) : back;
    this.brush.position.set(-.376-.05*THREE.MathUtils.smoothstep(sweep,.69,.88)-.1*offCoat,
      .91+.26*(this.brushHeight-.91)+.018*(1-2*contact+2*back),.45-1.0*sweep);
    this.brush.rotation.x=this.brushTilt+.24*Math.sin(t*Math.PI*2);
    this.brush.position.x*=side;
    this.brush.position.y-=.95*(1-THREE.MathUtils.smoothstep(approach,.05,1));
    this.brush.rotation.z=side*(.13+(.935-this.brush.position.y)*.65+.3*offCoat);
    // Preserve the cleaned area while the brush returns for the next stroke.
    const furthest = Math.max(cleaned,pass ? start+.36/(this.strokes+.36) : 0);
    if (k === 0) this.mudEdge.setScalar(.535);
    else if (k === 1) this.mudEdge.setComponent(this.part, .535 - furthest);
    else this.mudEdge.setScalar(-.465);
    for(let i=0;i<18;i++){
      const fleck=this.mud.children[i];
      const fall=Math.max(0,p-.024-i*.038);
      fleck.position.y=-.024-fall*.47;
      fleck.position.z=.08-i*.008-3*fall*fall;
      fleck.visible=fall<.18;
    }
    const smooth = THREE.MathUtils.smoothstep;
    const reveal=k===2 ? 0 : smooth(p,.76,1);
    this.cart.visible=k===2 || (k===3 && p<1);
    const travel=k===2 ? 1-smooth(approach,0,1) : reveal;
    this.cart.position.set(-.45,0,1.96+2.6*travel);
    // Lift clear of the rail, swing around the neck and slide back from the withers.
    const move=k===2 ? smooth(p,.1,.415) : 1;
    const raised=THREE.MathUtils.lerp(-.26,.54,smooth(p,0,.2));
    this.saddle.position.set(
      move===1 ? 0 : this.cart.position.x*(1-move)-.6*Math.sin(move*Math.PI),
      k===2 ? raised*(1-smooth(p,.32,.51)) : 0,
      k===2 ? this.cart.position.z*(1-move)+.115*move*(1-smooth(p,.4,.6)) : 0);
    this.girth.visible=k>2 || (k===2 && p>=.6);
    const tighten = k===2 ? THREE.MathUtils.smoothstep(p,.6,.91)-1 : 0;
    this.girth.position.y=.024*tighten;
    this.buckles.position.y=.070*tighten;
    this.buckles.scale.x=1-.028*tighten/.403;
    // Pivot about the crown on the peg, then follow Sol's animated head.
    if(k>=2) {
      const fit=k===2 ? 0 : k===3 ? smooth(p,.07,.76) : 1;
      this.hanger.set(0,1.49,.46).add(this.cart.position);
      this.bridle.rotation.set(.61,0,0);
      this.headTurn.identity();
      this.tmp.identity();
      if(fit>0 && this.head) {
        this.head.updateWorldMatrix(true,false);
        this.tmp.copy(this.horse.matrixWorld).invert().multiply(this.head.matrixWorld).multiply(this.bind);
        this.tmp.decompose(this.axis,this.headTurn,this.eye);
      }
      this.bridle.quaternion.slerp(this.headTurn,fit);
      this.hanger.lerp(this.axis.copy(this.crown).applyMatrix4(this.tmp),fit);
      this.hanger.y+=.36*Math.sin(Math.PI*fit);
      this.bridle.position.copy(this.crown).applyQuaternion(this.bridle.quaternion).negate().add(this.hanger);
    }
    const close=k===0 ? (hind ? -1.02 : .15) : k===3 ? 1.48 : k===2 ? .53 : 0;
    const height=k===0 ? .31 : k===3 ? 1.33 : k===2 ? 1.07 : .93;
    const distance=k===0 ? .76 : k===3 ? 2.25 : k===2 ? 3.25 : 2.64;
    this.focus.set(close*(1-reveal),height+(.87-height)*reveal,0).add(this.horse.position);
    this.eye.copy(this.focus);
    // Sweep around the tail or nose instead of crossing through the horse.
    const swap = (k===0 && this.part===1) || (k===1 && this.part===0);
    const orbit = swap ? Math.PI*reveal : 0;
    const radius = distance+(3-distance)*reveal;
    this.eye.x+=(hind ? -1 : 1)*radius*Math.sin(orbit);
    this.eye.z+=side*radius*Math.cos(orbit);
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
    this.tufts.dispose();
    this.root.removeFromParent();
    disposeObject3D(this.root);
  }
}

/** Wash the two visible lower legs. Shot direction chooses the first hoof. */
export class LegRinse {
  readonly root = new THREE.Group();
  private readonly spray = new THREE.Group();
  private readonly drops = new THREE.InstancedMesh(
    new THREE.SphereGeometry(1, 6, 4),
    new THREE.MeshBasicMaterial({ color: 0xb9edff, transparent: true, opacity: .8, depthWrite: false }),
    96,
  );
  private readonly drop = new THREE.Object3D();
  private readonly puddles = [-1,1].map(side => {
    const pool = new THREE.Mesh(new THREE.CircleGeometry(1,32), new THREE.MeshStandardMaterial({
      color:0x528994, transparent:true, opacity:.36, roughness:.14, depthWrite:false,
    }));
    pool.rotation.x = -Math.PI/2;
    pool.position.set(-.22,.006,side>0 ? .49 : -.69);
    return pool;
  });
  private readonly aim = new THREE.Vector3();
  private readonly eye = new THREE.Vector3();
  private readonly wet = [new THREE.Vector4(),new THREE.Vector4()];
  private readonly joint = new THREE.Vector3();
  private readonly legs: (THREE.Object3D | undefined)[];
  private first = 1;
  private lift = .36;

  private readonly coatInverse = new THREE.Matrix4();

  constructor(pony: THREE.Group, mudEdge: THREE.Vector2) {
    this.legs = ["BackLowerLegR","FrontLowerLegR"].map(name => pony.getObjectByName(name));
    // HorseActor owns these materials. Shade only the rinsed patches of the
    // animated mesh, after skinning, without touching shared coat textures.
    pony.traverse(obj => {
      if (!(obj instanceof THREE.SkinnedMesh) || !(obj.material instanceof THREE.MeshPhysicalMaterial)) return;
      obj.material.onBeforeCompile = shader => {
        shader.uniforms.rinsedLegs = {value:this.wet};
        shader.uniforms.mudEdge = { value: mudEdge };
        shader.uniforms.coatInverse = { value: this.coatInverse };
        shader.vertexShader = "uniform mat4 coatInverse; varying vec3 flank; varying vec3 rinseWorld;\n" + shader.vertexShader.replace(
          "#include <project_vertex>", "#include <project_vertex>\n rinseWorld = (modelMatrix * vec4(transformed,1.)).xyz; flank = (coatInverse * vec4(rinseWorld,1.)).xyz;");
        shader.fragmentShader = `
          uniform vec2 mudEdge;
          varying vec3 flank;
          varying vec3 rinseWorld;
          uniform vec4 rinsedLegs[2];
          float coatHash(vec2 xy) {
            vec3 p = fract(xy.xyx * vec3(.1031,.1030,.0973));
            p += dot(p,p.yzx+33.33);
            return fract((p.x+p.y)*p.z);
          }
          float coatNoise(vec2 xy) {
            vec2 i = floor(xy);
            vec2 f = smoothstep(vec2(0.),vec2(1.),fract(xy));
            return mix(mix(coatHash(i),coatHash(i+vec2(1.,0.)),f.x),
              mix(coatHash(i+vec2(0.,1.)),coatHash(i+vec2(1.)),f.x),f.y);
          }
        ` + shader.fragmentShader.replace(
          "#include <roughnessmap_fragment>", `#include <roughnessmap_fragment>
          // A mottled band on the skinned coat. The brush clears it from
          // shoulder to rump without separate geometry hovering over the fur.
          float edge = flank.x > 0. ? mudEdge.x : mudEdge.y;
          float mud = smoothstep(.16,.27,abs(flank.x)) *
            (1.-smoothstep(.35,.45,abs(flank.z))) *
            (1.-smoothstep(edge-.025,edge,flank.z));
          if (mud > .0) {
            vec2 q = flank.zy + vec2(sign(flank.x)*7.,0.);
            float grains = coatNoise(q * vec2(108.,165.));
            float clumps = .56*coatNoise(q*vec2(7.,10.))
                         + .29*coatNoise(q*vec2(26.,34.)) + .15*grains;
            float band = abs(q.y-.915-.032*sin(flank.z*17.));
            mud *= smoothstep(.3,.55,clumps - 2.45*band);
            diffuseColor.rgb = mix(diffuseColor.rgb,vec3(.125,.057,.024), mud*(.48+.38*grains));
          }
          float wetPatch = 0.;
          for (int j=0;j<2;j++) {
            vec3 delta = rinseWorld - rinsedLegs[j].xyz;
            wetPatch = max(wetPatch, rinsedLegs[j].w * (1.-smoothstep(.10,.19,length(delta*vec3(1.,.51,1.)))));
          }
          diffuseColor.rgb *= mix(vec3(1.),vec3(.49,.58,.65),wetPatch);
          roughnessFactor = mix(roughnessFactor,.24,wetPatch);`);
      };
    });
    pony.add(this.root);
    this.root.visible = false;
    this.root.add(this.spray,...this.puddles);

    this.spray.add(this.drops);
    this.drops.frustumCulled = false;
    this.drops.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    // Hose and brass coupling run out of frame towards the player.
    strap(this.spray,0x114749,.027,[-3.4,.03,-.05],[-1.8,-.17,-.2],[-1.3,-.12,-.14],[-1.09,-.07,-.04],[-1,.00,0]);
    strap(this.spray,teal,.048,[-1.06,-.045,0],[-.99,0,0],[-.86,0,0]);
    strap(this.spray,gold,.054,[-.89,0,0],[-.86,0,0],[-.83,0,0]);
    oval(this.spray,0x263839,[-.817,0,0],[.022,.052,.052]);
  }

  trackCoat(pony: THREE.Group) {
    pony.updateWorldMatrix(true, false);
    this.coatInverse.copy(pony.matrixWorld).invert();
  }

  dry(progress: number) {
    for (const patch of this.wet) patch.w = 1 - progress;
  }

  reset() {
    this.root.visible = false;
    this.dry(1);
  }

  direct(direction:number, loft:number) {
    this.first = direction < 0 ? -1 : 1;
    this.lift = THREE.MathUtils.clamp(.29 + loft * .34,.29,.46);
  }

  frame(t:number, camera:THREE.PerspectiveCamera, look:THREE.Vector3, center:THREE.Vector3, dt:number) {
    const smooth = THREE.MathUtils.smoothstep;
    const pass = smooth(t, .42, .61);
    const leg = this.first * (1 - 2*pass);
    const height = .16 + this.lift * Math.pow(Math.sin(Math.PI * smooth(t % .5, .04, .47)), 2);
    this.root.visible = true;
    this.spray.visible = t > .12 && t < .96;
    for (const [i,pool] of this.puddles.entries()) {
      const start = pool.position.z * this.first > 0 ? .24 : .61;
      const wet = smooth(t,start,start+.24);
      pool.scale.set(.28*wet,.37*wet,1);
      const bone = this.legs[i];
      if (bone) {
        this.root.worldToLocal(bone.getWorldPosition(this.joint));
        pool.position.z = this.joint.z;
      }
      this.joint.set(-.18,.27,pool.position.z);
      this.root.localToWorld(this.joint);
      this.wet[i].set(this.joint.x,this.joint.y,this.joint.z,wet);
    }
    const impact = THREE.MathUtils.lerp(this.puddles[0].position.z,this.puddles[1].position.z,(leg+1)/2);
    // Mirror the hose at the halfway point so it stays outside the stance.
    this.spray.rotation.y = leg*.79;
    this.spray.position.set(-.075 - .35 * (1 - smooth(t,.12,.23) + smooth(t,.86,.96)),height+.16,impact-.18*leg);
    this.drops.visible = t > .23 && t < .86 && Math.abs(leg) > .95;
    if (t >= 1) this.root.visible = false;
    for (let i=0;i<this.drops.count;i++) {
      const u = (t*16 + i*.618034) % 1;
      const a = i * 1.793;
      const r = .012 + u*.024;
      if (i < 64) {
        this.drop.position.set(-.8 + .54*u, -.18*u*u + Math.cos(a)*r, Math.sin(a)*r);
        this.drop.rotation.z = -.61*u;
        this.drop.scale.set(.046,.009,.009);
      } else {
        this.drop.position.set(-.26 - u*(.04+.08*Math.cos(a)), -.18 + .04*u - (height+.02)*u*u, Math.sin(a)*(.022+u*.115));
        this.drop.rotation.z = 0;
        this.drop.scale.set(.008,.015,.008);
      }
      this.drop.updateMatrix();
      this.drops.setMatrixAt(i,this.drop.matrix);
    }
    this.drops.instanceMatrix.needsUpdate = true;
    const blend = 1 - Math.exp(-5.4*dt);
    this.eye.set(leg*.19,1.05,3.21).add(center);
    this.aim.set(leg*.19,.77,0).add(center);
    camera.position.lerp(this.eye,blend);
    look.lerp(this.aim,blend);
    camera.lookAt(look);
  }

  dispose() {
    this.root.removeFromParent();
    this.drops.dispose();
    disposeObject3D(this.root);
  }
}
