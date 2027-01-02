import * as THREE from "three";

type Gate = { x:number; z:number; width:number; travel:number; ramp:boolean; height:number; lift?:number };
const rail = (x:number,z:number,width:number,travel=0,height=.76):Gate =>
  ({x,z,width,travel,height,ramp:false});
const jump = (x:number,z:number,width:number,lift=4.6):Gate =>
  ({x,z,width,travel:0,height:.34,ramp:true,lift});

export const lanes = [
  ["Porten","The gate", [rail(-1.96,-7,1.3), rail(1.96,-7,1.3)]],
  ["Håll vänster","Stay left", [rail(1,-8,3)]],
  ["Håll höger","Stay right", [rail(-1,-9,3)]],
  ["Luftsprånget","First flight", [jump(0,-2.9,2.1,6.1), rail(0,-7.3,4.9,0,.49)]],
  ["Pendeln","Pendulum", [rail(0,-9,1.18,1.72)]],
  ["Slalom","Slalom", [rail(1.55,-4,2.1),rail(-1.55,-11,2.1)]],
  ["Tvillingramper","Twin jumps", [jump(-1.42,-6,1.55),jump(1.42,-6,1.55),rail(0,-8.4,5.2,0,.55)]],
  ["Rörlig port","Moving gate", [rail(-1.68,-7,1.4,.74),rail(1.68,-7,1.4,.74)]],
  ["Dubbelsprång","Double jump", [jump(0,-1.7,2),rail(0,-3.7,5,0,.45),jump(0,-13,1.6),rail(0,-15,5,0,.45)]],
  ["Finalen","Finale", [rail(0,-4,1.1,1.65),jump(0,-9,1.9),rail(0,-11.3,5,0,.54),rail(-2,-14,1.1),rail(2,-14,1.1)]],
] as const;

export class BowlingChallenge {
  readonly root = new THREE.Group();
  private pieces: {gate:Gate; model:THREE.Group}[] = [];
  private box = new THREE.BoxGeometry(1,1,1);
  private coral = new THREE.MeshStandardMaterial({color:0xe4395b, roughness:.36});
  private sea = new THREE.MeshStandardMaterial({color:0x07718c, roughness:.3});
  private light = new THREE.MeshBasicMaterial({color:0x62ffef});
  private amber = new THREE.MeshBasicMaterial({color:0xffe98a});

  private built = -1;
  build(index:number) {
    if (this.built === index) return;
    this.built = index;
    this.root.clear();
    this.pieces = [];
    if (index < 0) return;
    for (const gate of lanes[index][2]) {
      const model = new THREE.Group();
      const {width:w, height:h, ramp} = gate;
      const add = (mat:THREE.Material,x:number,y:number,z:number,sx:number,sy:number,sz:number) => {
        const part = new THREE.Mesh(this.box,mat);
        part.position.set(x,y,z);
        part.scale.set(sx,sy,sz);
        model.add(part);
        return part;
      };
      if (ramp) {
        const angle = Math.atan(h/1.6);
        add(this.sea,0,h/2-.035,.8,w,.08,Math.hypot(1.6,h)).rotation.x = angle;
        for (const sign of [-1,1]) {
          add(this.light,sign*(w/2-.04),h/2+.02,.8,.065,.045,1.62).rotation.x = angle;
          for (const z of [.48,1.04]) {
            const stripe=add(this.light,sign*.15,h*(1-z/1.6)+.024,z,.37,.025,.07);
            stripe.rotation.set(angle,-sign*.55,0);
          }
        }
      } else {
        add(this.coral,0,h/2,0,w,h,.32);
        add(this.amber,0,h-.05,0,w+.02,.068,.34);
        const count=Math.floor(w/.43);
        for(let i=0;i<count;i++)
          add(this.amber,(i-(count-1)/2)*.43,h*.44,.166,.12,h*.55,.02).rotation.z=-.48;
      }
      model.position.set(gate.x,0,gate.z);
      this.root.add(model);
      this.pieces.push({gate,model});
    }
  }

  update(time:number) {
    for(const {gate,model} of this.pieces)
      if(gate.travel) model.position.x=gate.x+gate.travel*Math.sin(time*1.65);
  }

  // Sweep the lane planes so even the fastest permitted shot cannot skip a rail.
  roll(from:THREE.Vector3,to:THREE.Vector3,velocity:THREE.Vector3,radius:number) {
    for(const {gate:g,model} of this.pieces) {
      const plane=g.z+(g.ramp?0:radius+.16);
      if(from.z<=plane || to.z>plane) continue;
      const t=(from.z-plane)/(from.z-to.z);
      const dx=from.x+(to.x-from.x)*t-model.position.x;
      const bottom=from.y+(to.y-from.y)*t-radius;
      if(Math.abs(dx)>g.width/2+(g.ramp?0:radius) || bottom>g.height) continue;
      if(g.ramp) {
        to.y=radius+g.height;
        velocity.y=Math.max(velocity.y,g.lift ?? 4.6,-velocity.z*.24);
      } else {
        to.y=Math.max(to.y,g.height+radius);
        velocity.x=(dx<0?-1:1)*Math.max(3.5,Math.abs(velocity.z)*.46);
        velocity.z*=.68;
        velocity.y=2.2;
      }
      return g.ramp?"jump":"rail";
    }
    return null;
  }

  dispose() {
    this.root.clear();
    for(const item of [this.box,this.coral,this.sea,this.light,this.amber]) item.dispose();
  }
}

// Rows run away from the player. A cluster has its own pocket, so a good
// hit on one side of the twin ramps can never clear the opposite bank.
function cluster(x: number, ...rows: number[]) {
  return rows.flatMap((size, row) => Array.from({length: size}, (_, col) => ({
    x: x + (col - (size - 1) / 2) * .82, row, pocket: x,
  })));
}
export const classicRack = cluster(0, 1, 2, 3, 4);
export const racks = [
  cluster(0, 1, 2, 3),
  cluster(-1.85, 1, 2),
  cluster(1.85, 1, 2),
  cluster(0, 3, 2, 1),
  cluster(0, 1, 2, 1),
  cluster(0, 1, 1, 1),
  [...cluster(-1.85, 1, 2), ...cluster(1.85, 1, 2)],
  cluster(0, 2, 3, 2),
  cluster(0, 1, 2, 3, 2, 1),
  classicRack,
] as const;

export class BowlingRound {
  level = 0;
  rolls = 0;
  misses = 0;
  stars = 0;
  readonly fallen = new Set<number>();
  get rack() { return racks[this.level]; }
  get remaining() { return this.rack.length - this.fallen.size; }
  // Three extra attempts beyond par, even when a spare survives.
  get limit() { return this.par + 3; }
  get done() { return !this.remaining || this.rolls >= this.limit; }
  get open() { return this.misses >= 2 || this.rolls === this.limit - 1; }
  get availableStars() { return Math.max(1, 3 - Math.max(0, this.rolls + 1 - this.par)); }
  get par() { return this.level === 6 ? 2 : 1; }

  record(hits: number[]) {
    if (this.done) return 0;
    const possible = this.availableStars;
    this.rolls++;
    for (const id of hits) this.fallen.add(id);
    if (!this.open) this.misses = hits.length ? 0 : this.misses + 1;
    const earned = this.remaining ? 0 : possible;
    this.stars += earned;
    return earned;
  }

  advance() {
    if (!this.done) return;
    this.level = (this.level + 1) % lanes.length;
    this.fallen.clear();
    this.rolls = this.misses = 0;
    if (!this.level) this.stars = 0;
  }
}
