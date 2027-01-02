import type { GolfHoleSpec } from "./courseTypes";

// The two middle shelves give the player a choice between a generous
// landing to the left and a narrower elevated landing to the right.
export const SKY_HOLES: GolfHoleSpec[] = [{
  holeNumber: 1, par: 4, nameSv: "Vindporten", nameEn: "Wind Gate",
  tipSv: "Välj den breda ön till vänster eller den höga ön till höger för ett kortare inspel.",
  tipEn: "Choose the wide island on the left or the high island on the right for a shorter approach.",
  distanceM: 308, teePos: [0,0], greenPos: [0,-300],
  waypoints: [[0,0],[-10,-75],[-24,-150],[-10,-230],[0,-300]],
  teeElevation: 91, greenElevation: 52, hillAmplitude: 0, waterLevel: 0,
  greenRadius: 13, fairwayWidth: 42, features: [], skyIslands: true,
  waterHazards: [], bunkers: [
    { x: -13, z: -161, rx: 5, rz: 8, rot: .45 },
    { x: 74, z: -212, rx: 7, rz: 3, rot: .45 },
    { x: 14, z: -282, rx: 6, rz: 4, rot: -.35 },
    { x: -19, z: -304, rx: 4, rz: 7 },
  ],
}];

export const CASTLE_SHELF = [-61,-361,19,22,78] as const;
export const islands = [
  [0,6,24,17,91], [-55,-54,15,17,62], [-30,-143,32,46,53], [68,-195,24,33,66],
  [0,-297,39,42,52], [-84,-85,16,19,73], [99,-102,19,24,69],
  [-91,-237,25,32,63], [111,-249,20,24,80], CASTLE_SHELF,
] as const;

// Plateau edges lose altitude sharply. Both the ball and the HQ mesh read
// the same surface. Gaps are hazards regardless of the fairway centreline.
export function skyHeight(x: number, z: number, n = 1) {
  let y = -8;
  for (const [cx,cz,rx,rz,h] of islandsFor(n)) {
    const u = (x-cx)/rx, v = (z-cz)/rz;
    if (Math.abs(u)>1.2 || Math.abs(v)>1.2) continue;
    const r = Math.hypot(u,v) + .038*Math.sin(x*.31)*Math.cos(z*.27) + .04*Math.sin(z*.12+x*.17);
    if (r >= .96) continue;
    const edge = Math.max(0, (r-.78)/.18);
    const roll = Math.min(1, Math.max(0, (r-.35)*2)) * (1.1*Math.sin(x*.15)+.85*Math.cos(z*.16));
    y = Math.max(y, h + roll - 2*edge*edge);
  }
  return y;
}

export function shelfSupports(x: number, z: number, n = 1) {
  // Reserve the distant landmark foundation in the shared tree plan.
  const [cx,cz,rx,rz] = castleFor(n);
  if (Math.hypot((x-cx)/rx,(z-cz)/rz) < 1.1) return false;
  if (n > 1) {
    const [gx,gz] = SKY_HOLES[n-1].greenPos;
    if (Math.hypot(x-gx,z-gz)<28 || Math.hypot(x,z)<20) return false;
    for (const [u,,v] of routesFor(n)) {
      if (z >= v-18 && Math.abs(x-u*Math.min(1,z/v))<18) return false;
    }
  } else {
    // Keep the flag clear on approaches from both sides of the gap.
    if (z < -254 && z > -337 && Math.abs(x) < 23) return false;
    // Keep the high route visible from the back tee.
    if (z < -40 && z > -208 && Math.abs(x + z * (68/195)) < 16) return false;
  }
  return skyHeight(x,z,n) >= 48 && skyHeight(x-3,z,n)>=48 && skyHeight(x+3,z,n)>=48
    && skyHeight(x,z-3,n)>=48 && skyHeight(x,z+3,n)>=48;
}

// Match the route callouts projected by AHqHud, in CSS pixels.
export const SKY_TEE_CAMERA = { back: 17, up: 12.4 } as const;
export const SKY_ROUTES = [[-24,53,-150],[68,66,-195]] as const;
export function onRouteLabel(dx: number, dy: number, height: number) {
  const scale = height / 1080;
  return Math.abs(dx) <= 82*scale && dy >= -142*scale && dy <= -38*scale;
}

// Authored in metres, looking down the negative Z axis. A short hole offers
// a stepping stone or the green. Long holes have a second landing shelf.
type Site = [lateral: number, carry: number, altitude: number];
type Shelf = readonly [number, number, number, number, number];
type Route = readonly [number, number, number];
type Layout = { alternate?: Site[]; shelves: readonly Shelf[]; routes: readonly Route[]; castle: Shelf };
const layouts: Layout[] = [{ shelves: islands, routes: SKY_ROUTES, castle: CASTLE_SHELF }];

type IslandDesign = {
  // A wide, continuous plateau can carry several possible approach positions.
  plateau?: Shelf;
  via?: Site[];
  alternate?: Site[];
  finish?: Shelf;
  join?: Shelf;
  cutCorner?: boolean;
  directFinish?: boolean;
};

function addHole(nameSv: string, nameEn: string, greenX: number, depth: number,
                 safe: Site, high?: Site, turn?: Site, design: IslandDesign = {}) {
  const holeNumber = layouts.length + 1;
  const par = turn ? 5 : high ? 4 : 3;
  const side = greenX > 0 ? -1 : 1;
  const castle: Shelf = [greenX + side*59,-depth-59,19,22,78];
  const shelves: Shelf[] = [
    [0,6,25,19,91],
    design.plateau ?? [safe[0],-safe[1],par===3?29:39,par===3?28:46,safe[2]],
    design.finish ?? [greenX,-depth,42,44,52], castle,
  ];
  if (high) shelves.push([high[0],-high[1],27,34,high[2]]);
  if (turn) shelves.push(design.join ?? [turn[0],-turn[1],40,46,turn[2]]);
  for (const [x,d,h] of [...design.via ?? [],...design.alternate ?? []]) {
    shelves.push([x,-d,35,38,h]);
  }
  // Leave actual sky between the distant scenery and the playable rim.
  for (const sign of [-1,1]) for (const t of [.22,.43,.69,.86]) {
    const x = sign*(98+holeNumber%4*5), z = -depth*t;
    if (shelves.every(([u,v,r,d]) => Math.hypot((u-x)/(r+24),(v-z)/(d+28))>1.08)) {
      shelves.push([x,z,16,20,59+(holeNumber*9+Math.round(t*30)+sign*7)%23]);
    }
  }
  for (const sign of [-1,1]) {
    shelves.push([sign*106,-depth-51,18,22,63+sign*7]);
  }
  const routes: Route[] = [[safe[0],safe[2],-safe[1]],
    high ? [high[0],high[2],-high[1]] : [greenX,52,-depth]];
  layouts.push({ shelves, routes, castle, alternate: design.alternate });
  const waypoints: [number,number][] = [[0,0]];
  if (high) waypoints.push([safe[0],-safe[1]]);
  for (const [x,d] of design.via ?? []) waypoints.push([x,-d]);
  if (design.cutCorner && high) waypoints.push([high[0],-high[1]]);
  if (turn) waypoints.push([turn[0],-turn[1]]);
  waypoints.push([greenX,-depth]);
  const distanceM = Math.round(waypoints.slice(1).reduce((d,[x,z],i) =>
    d + Math.hypot(x-waypoints[i][0],z-waypoints[i][1]),0));
  const left = safe[0]<0;
  const fork = !!design.alternate?.length;
  SKY_HOLES.push({
    holeNumber, par, nameSv, nameEn, teePos:[0,0], greenPos:[greenX,-depth], waypoints, distanceM,
    tipSv: design.directFinish ? "Välj vänstra ökedjan eller gå höger och slå direkt mot green från den andra högerön."
      : design.cutCorner ? "Följ S-kurvan från höger till vänster eller slå direkt till den höga vänsterön."
      : fork ? "Följ vänstra ökedjan eller skär över till höger. Vägarna möts före green." : !high ? "Sikta direkt mot flaggan eller mellanlanda på den lilla ön till "+(left?"vänster.":"höger.")
      : "Den breda ön ligger till "+(left?"vänster.":"höger.")+(turn?" Spela vidare via den långa ön före green.":" Den högre ön ger ett kortare inspel."),
    tipEn: design.directFinish ? "Follow the left chain or aim straight for the green from the second right island."
      : design.cutCorner ? "Follow the S bend from right to left or carry straight to the high left island."
      : fork ? "Follow the left chain or cut across to the right. Both meet before the green." : !high ? "Go for the pin or stop on the small island to the "+(left?"left.":"right.")
      : "The wide island is on the "+(left?"left.":"right.")+(turn?" Continue via the long island before the green.":" The higher island leaves a shorter approach."),
    teeElevation:91, greenElevation:52, hillAmplitude:0, waterLevel:0, greenRadius:14,
    fairwayWidth:44, features:[], skyIslands:true, waterHazards:[],
    bunkers:[
      { x:greenX+side*16,z:-depth+16,rx:6,rz:4,rot:side*.5 },
      { x:greenX-side*21,z:-depth-holeNumber%10,rx:4,rz:7,rot:-side*.4 },
      ...(high ? [{x:safe[0]+(left?18:-18),z:-safe[1]-10,rx:5,rz:8,rot:side*.3}] : []),
      ...(turn ? [{x:turn[0]+side*20,z:-turn[1]+13,rx:5,rz:9}] : []),
    ],
  });
}

addHole("Molntrappan","Cloud Steps", 36,324,[46,158,60],[-42,205,74]);
addHole("Svalans språng","Swallow Leap", -19,142,[30,68,70]);
addHole("Tvillingtopparna","Twin Peaks", 58,356,[-26,172,57],[56,199,71],undefined,{finish:[51,-347,68,67,52]});
addHole("Åskpasset","Thunder Pass", -32,464,[31,161,67],[-55,210,79],[-38,316,59]);
addHole("Solseglet","Sun Sail", 13,315,[-65,135,61],[20,205,73],undefined,{plateau:[-69,-156,59,93,61]});
addHole("Kristallkällan","Crystal Spring", 22,162,[-34,78,64]);
addHole("Västanvinden","West Wind", -44,342,[38,169,56],[-65,194,68]);
addHole("Drakryggen","Dragon Ridge", -45,500,[55,145,66],[-35,225,77],[25,395,56],{via:[[75,285,61]]});
addHole("Gryningsvalvet","Dawn Arch", 29,286,[51,137,59],[-39,184,70]);
addHole("Fyrens udde","Beacon Point", 65,155,[-45,85,67]);
addHole("Regnbågsbron","Rainbow Bridge", 25,480,[-65,140,65],[65,155,75],[-15,387,56],{via:[[-80,275,60]],alternate:[[54,291,64]],join:[-10,-386,73,43,56]});
addHole("Kungsörnens bo","Eagle Nest", 38,346,[49,122,63],[-39,224,70],undefined,{cutCorner:true});
addHole("Dimslöjan","Mist Veil", -23,325,[70,142,58],[-25,200,68],undefined,{plateau:[75,-170,54,96,58]});
addHole("Stjärnfallet","Starfall", 16,128,[-39,57,65]);
addHole("Stormögat","Eye of the Storm", -57,362,[-63,180,61],[26,209,72],undefined,{finish:[-45,-350,76,80,52]});
addHole("Skymningsbågen","Twilight Arc", 65,345,[-75,135,59],[35,190,69],undefined,{via:[[-45,245,56]]});
addHole("Himlakronan","Sky Crown", 25,520,[-55,140,68],[60,170,80],[-20,410,56],{via:[[-75,280,62]],alternate:[[55,341,67]],directFinish:true,finish:[21,-527,78,64,52]});

export function routesFor(n: number) { return layouts[n-1].routes; }
export function islandsFor(n: number) { return layouts[n-1].shelves; }
export function castleFor(n: number) { return layouts[n-1].castle; }


// The second chain on the split par fives also needs mown landing areas.
export function alternateFairway(n: number, x: number, z: number) {
  const layout = layouts[n-1];
  const [u,,v] = layout.routes[SKY_HOLES[n-1].par === 3 ? 0 : 1];
  let edge = Math.hypot(x-u,.7*(z-v))-12;
  if (layout.alternate) for (const [ax,d] of layout.alternate) {
    edge = Math.min(edge,Math.hypot(x-ax,.8*(z+d))-19);
  }
  return edge;
}
