import { CHUNK_MAT_EMISSIVE, CHUNK_MAT_OPAQUE, VoxelVolume, type VoxelChunkData } from "./voxelChunkMesher";

// Scenery lives outside the destructible objective set. A continuous valley
// wraps around the arrival camera, with a tighter grid for the playable floor.
export function storyRealm(stage: number): VoxelChunkData[] {
  const snow = stage < 9, sand = stage >= 9 && stage < 12;
  const near = new VoxelVolume(1), far = new VoxelVolume(3);
  const stone = snow ? 0x507298 : sand ? 0xb54825 : 0x493264;
  const trim = snow ? 0x9deaff : sand ? 0xffae41 : 0xe94c26;
  const light = snow ? 0x55ffff : sand ? 0xffeb78 : 0xff8a19;
  const crown = snow ? 0xf2fbff : sand ? 0xffb95a : 0x905073;
  const roof = snow ? 0x2141a2 : sand ? 0x008787 : 0x92213d;
  const wall = snow ? 0xb1cfe5 : sand ? 0xffd283 : 0x51395f;
  const dark = snow ? 0x212e53 : sand ? 0x742f20 : 0x27203e;
  const phase = stage * 1.77;
  const {sin, cos, abs, floor, max, min} = Math;
  const box = (x:number,y:number,z:number,r:number,h:number,c:number, glow=false, d=r) =>
    near.fillWorldBox(x-r,y,z-d,x+r+.9,y+h-.1,z+d+.9,c,glow ? CHUNK_MAT_EMISSIVE : CHUNK_MAT_OPAQUE,6);
  // Overlapping ridges with exposed strata, broken snow lines and mesa caps.
  for(let i=-85;i<=85;i++) for(let j=-104;j<=30;j++){
    const x=i*3, z=j*3;
    const edge=max(abs(x)-49+7*sin(z*.09+phase),-z-112+6*cos(x*.09),z-22);
    if(edge < 0) continue;
    const folds=sin(i*.18+phase)+cos(j*.21)+.52*sin(i*.46+j*.33)+.26*cos(j*.94-i*.53);
    const ridge=1-abs(sin(edge*.033+folds*.48));
    const height= min(1,edge/38)*(9+6*folds+ridge*32+edge*.25);
    const top=max(0,floor((sand ? min(height,33+floor(edge/54)*18) : height)/3));
    for(let k=max(-1,top-12);k<=top;k++){
      const cap = k===top || (snow && k>16+3*sin(i*.42) && k>top-4);
      far.setCellHex(i,k,j,cap ? crown : (k+floor(2*sin(i*.15+j*.1)))%6===0 ? trim : stone, CHUNK_MAT_OPAQUE,9);
    }
  }
  for(let x=-59;x<=59;x++) for(let z=-122;z<26;z++){
    const wave=sin(x*.31+z*.09)+cos(z*.36)+sin(x*.61+z*.47);
    const path=abs(x-(stage%3+1)*sin(z*.15));
    const bank=max(0,abs(x)-24,-z-91);
    const h=max(0,floor(bank*(.28+wave*.08)));
    let color=snow ? (wave>1 ? 0xa3d9f4 : 0xdef2ff) : sand ? (wave>1 ? 0xe49342 : 0xffc566) : (wave>1 ? 0x76445a : 0x483a59);
    if(path<4 && z<0 && z>-46) color=path>3 ? trim : (x+z)%3===0 ? wall : crown;
    const river = stage===6 || stage===12 || stage===14;
    const pool = stage===9 && Math.hypot(x*.65,z+56)<10+wave;
    const channel=river && abs(z-(snow?-68:stage===12?-64:-62)+3*sin(x*.21))<7+wave;
    const molten = !snow && !sand && bank>1 && wave>1.55;
    if(channel || pool || molten) color=snow ? 0x34c5ed : sand ? 0x08bfc1 : wave>0 ? 0xff630d : 0xffbb27;
    near.fillWorldBox(x,-1,z,x+.9,h-.1,z+.9,color,(molten || channel && !snow) ? CHUNK_MAT_EMISSIVE : CHUNK_MAT_OPAQUE,7);
  }
  // The royal quarter behind the targets. Stepped roofs, lantern windows,
  // flanking buttresses and gilded finials give each skyline its own rhythm.
  function spire(x:number,z:number,h:number,r:number){
    box(x,0,z,r,h,wall);
    for(const s of [-1,1]){
      box(x+s*r,0,z+r,0,h+1,dark);
      for(let y=3;y<h-2;y+=5) box(x+s*2,y,z+r,0,3,light,true);
    }
    for(let y=2;y<h;y+=10) box(x,y,z,r+1,1,trim);
    box(x,h,z,r+1,2,dark);
    for(let a=r+1;a>0;a--){
      const rise=sand ? 1 : snow ? 2 : 3;
      box(x,h+2,z,a,rise,roof);
      h+=rise;
    }
    box(x,h+2,z,0,4,trim);
    box(x,h+6,z,0,2,light,true);
  }
  for(const s of [-1,1]){
    for(let k=0;k<4;k++) {
      if(stage===8 && k===1 || stage===14 && k<2 || stage===10 && k<2) continue;
      spire(s*(13+k*10),-99+floor(5*sin(k+phase)),14+floor(7*cos(k*2+phase+s))+k*3,3+k%2);
    }
    // Lantern-lined approach, stepped plinths and small gardens.
    for(let i=0;i<5;i++){
      const x=s*(9+i*(stage%3+1)), z=-9-i*9;
      box(x,0,z,1,1,dark);
      box(x,1,z,0,2,trim);
      box(x,3,z,0,1,light,true);
      for(let n=0;n<6;n++) box(x+s*(3+n),0,z+floor(2*sin(n+i)),0,1, n%3===0 ? trim : roof);
    }
    for(let i=0;i<19;i++){
      const x=s*(25+(i*7)%17), z=-5-i*5;
      const h=7+(i*11+stage)%9;
      if(snow){
        box(x,0,z,0,h,0x623224);
        for(let y=3;y<h;y+=3){
          const r=floor((h-y)*.26)+1;
          box(x,y,z,r,2,0x08605d);
          box(x,y+2,z,r-1,1,crown);
        }
        box(x,h,z,0,2,crown);
      }else if(sand){
        box(x,0,z,0,h+1,0x884023);
        for(let a=0;a<8;a++) for(let n=0;n<=5;n++)
          box(x+Math.round(n*cos(a*.785)),h+floor(2*sin(n*.7)),z+Math.round(n*sin(a*.785)),0,2,a%2 ? 0x52951f : 0x008354);
        box(x,h+2,z,0,2,0x8dbb22);
      }else{
        box(x,0,z,2,h-2,dark);
        box(x,h-2,z,1,1,light,true);
        box(x,h-1,z,1,3,stone);
        box(x,h+2,z,0,3,trim);
      }
    }
  }
  if(stage===7 || stage===11 || stage===13){
    // Processional arches, an open temple colonnade and a broken basalt crown.
    for(const side of [-1,1]) for(let i=0;i<3;i++){
      const x=side*(17+3*i), z=-25-i*14;
      const h=12+i*4;
      box(x,0,z,1,h,wall);
      box(x,h,z,2,2,trim);
      box(x,h+2,z,1,2,roof);
      box(x,h+4,z,0,2,light,true);
      if(stage===11 && i<2) box(x+side*2,h,z-7,1,1,trim,false,7);
    }
  }
  if(stage===8 || stage===10 || stage===14){
    // Shards in orbit around the high citadel, floating sun temples or caldera.
    for(const s of [-1,1]) for(let i=0;i<3;i++){
      // Leave the full span of the dragon's wings visible from the tee.
      const x=s*((stage===14 ? 41 : 17)+i*13), z=-74-i*9, y=29+floor(6*sin(phase+s+i*3));
      for(let j=0;j<5;j++) box(x,y-j*2,z,5-j,2,j===0 ? trim : stone);
      box(x,y-10,z,0,2,light,true);
      if(stage===8) spireTop(x,y+2,z);
      else for(let j=0;j<5;j++) box(x,y+2+j,z,4-j,1,j===4 ? light : roof,j===4);
    }
  }
  function spireTop(x:number,y:number,z:number){
    box(x,y,z,2,5,wall);
    box(x,y+1,z+2,0,3,light,true);
    for(let i=0;i<4;i++) box(x,y+5+2*i,z,3-i,2,roof);
  }
  if(sand){
    // Gilded sun wheel hung between the two minarets.
    for(let i=0;i<100;i++){
      const a=i*.06283;
      box(Math.round(9*cos(a)),27+Math.round(9*sin(a)),-97,0,2,light,true);
    }
    box(0,26,-97,2,5,0xff920d,true);
    if(stage===10) for(const side of [-1,1]) for(let y=0;y<21;y++)
      box(side*23,y,-98,20-y,1,y>17 ? light : y%4 ? wall : trim,y>17);
  }else{
    // Glacier falls or a volcanic fissure, framed by dark rock shelves.
    // Keep the passage behind the two fire curtains open. A second,
    // permanent lava fall there made the road still look blocked after victory.
    if(stage===12){
      for(const side of [-1,1]){
        spire(side*11,-94,18,3);
        for(let i=0;i<8;i++){
          const y=12+floor(Math.sqrt(64-i*i));
          box(side*(8-i),y,-94,0,9,stone,false,2);
          box(side*(8-i),y,-91,0,1,0x55eaff,true);
        }
        for(let j=0;j<7;j++) box(side*7,1+j*2,-91,0,1,0x55eaff,true);
      }
      box(0,20,-94,0,9,trim,false,2);
      box(0,19,-91,1,3,0x55eaff,true);
    }
    const centers=stage===12 ? [-40,40] : stage===8 ? [-22,22] : stage===7 || stage===13 ? [] : [0];
    for(const x of centers){
      for(let y=0;y<35;y+=3) box(x,y,-106,9+floor(2*sin(y)),3,stone,false,6);
      for(let i=-5;i<=5;i++){
        const h=36-abs(i);
        box(x+i,0,-98+floor(cos(i)),0,h,snow ? i%3 ? 0x179deb : 0x82faff : i%2 ? 0xff4513 : 0xff9c16,!snow);
        box(x+i,0,-96,1,1+(i*i)%3,snow ? crown : light,!snow);
      }
    }
  }
  // Small blocks of cloud catch the light above the far rim.
  for(let i=0;i<12;i++){
    const x=-150+i*27, y=54+floor(14*sin(phase+i)),z=-163+floor(32*cos(i));
    far.fillWorldBox(x-12,y,z-6,x+12,y+4,z+6,0xfff7ee);
    far.fillWorldBox(x-6,y+4,z-3,x+4,y+9,z+3,0xfff7ee);
  }
  return [...near.extractChunks('realm_'+stage,128),...far.extractChunks('realm_'+stage+'_far',320)];
}
