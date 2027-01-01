import * as THREE from "three";
import { Kit, castShadows, weld } from "../../shared/figureKit";
import { createContactShadow } from "../../arena/proArenaAssets";

// Keep the shamble rig and the existing hit envelope. Only Garden Defence
// uses these round garden raiders, so the other zombie games keep their cast.
export function gardenGremlin(variant: number): THREE.Group {
  const root = new THREE.Group();
  const kit = new Kit(true);
  const coat = kit.mat([0x7955d9, 0xff9121, 0x179fbb, 0xd24995, 0x526eee, 0xe87527][variant]);
  const dark = kit.mat(0x261330);
  const white = kit.mat(0xfff6df, .35, 0, .13);
  const part = (name: string, x: number, y: number) => {
    const group = new THREE.Group();
    group.name = name;
    group.position.set(x, y, 0);
    root.add(group);
    return group;
  };
  const head = part("head", 0, 1.17);
  kit.ball(head, .79, coat, [0,0,0], [1, .95, .84]);
  for (let i=0; i<17; i++) {
    const a=i*2*Math.PI/17;
    kit.add(head, new THREE.ConeGeometry(.15,.38,5),coat,
      [Math.cos(a)*.74, Math.sin(a)*.68, 0],1,[0,0,a-Math.PI/2+.34]);
  }
  kit.ball(head,.58,dark,[0,-.08,.46],[1,.74,.46]);
  kit.ball(head,.24,kit.mat(0xff4874),[.13,-.36,.71],[1.14,.55,.72],[0,0,-.27]);
  for (const sign of [-1,1]) {
    const side = sign < 0 ? "left" : "right";
    const eyeY = .72 + sign * (variant % 2 ? .095 : -.06);
    const eyeX = sign*.295;
    kit.ball(head,.16,coat,[eyeX,.54,.11],[1,1.9,1]);
    kit.ball(head,.29,white,[eyeX,eyeY,.22]);
    kit.ball(head,.155,dark,[eyeX-sign*.038,eyeY,.45]);
    kit.ball(head,.05,white,[eyeX-.067,eyeY+.065,.586]);
    kit.box(head,.16,.19,.12,white,[sign*.136,.17,.7],[0,0,sign*.15]);
    const arm = part(side+"Arm",sign*.66,1.18);
    kit.ball(arm,.15,coat,[sign*.18,-.09,.12],[1.95,1,1],[0,0,-sign*.42]);
    kit.ball(arm,.18,coat,[sign*.39,-.18,.18]);
    weld(arm);
    const leg = part(side+"Leg",sign*.34,.55);
    kit.ball(leg,.135,coat,[0,-.16,0],[1,1.7,1]);
    kit.ball(leg,.23,kit.mat(0x693623),[0,-.365,.08],[1,.79,1.42]);
  }
  const sprout = new THREE.Group();
  sprout.name = "hat";
  sprout.position.y = .76;
  for (const sign of [-1,1]) kit.ball(sprout,.11,coat,[sign*.08,.16,-.09],[.74,2,1],[0,0,-sign*.48]);
  weld(sprout);
  head.add(sprout);
  weld(head);
  castShadows(root);
  root.add(createContactShadow(.86,.61));
  return root;
}
