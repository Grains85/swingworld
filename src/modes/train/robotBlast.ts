import * as THREE from "three";

function canvasTex(w: number, h: number, draw: (x: CanvasRenderingContext2D) => void): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = w; c.height = h;
  draw(c.getContext("2d")!);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export function robotBlast(scene: THREE.Scene, renderer: THREE.WebGLRenderer) {
  const shocks = [false, true].map(tnt => {
    // Bake one transparent plane per effect, shared across all five shots.
    const map = canvasTex(768, 768, c => {
      c.translate(384,384);
      const circle = (r: number, colour: string, width: number) => {
        c.beginPath(); c.arc(0,0,r,0,Math.PI*2);
        const rim = c.createLinearGradient(0,-r,0,r);
        rim.addColorStop(0, "#fffad4");
        rim.addColorStop(.24, colour);
        rim.addColorStop(.68, colour);
        rim.addColorStop(1, colour === "#ff4719" ? "#ee2407" : "#ffad08");
        c.save();
        c.shadowColor = colour;
        c.shadowBlur = width * .85;
        c.lineWidth = width; c.strokeStyle = rim; c.stroke();
        c.restore();
      };
      const glow = c.createRadialGradient(0,0,0,0,0,255);
      glow.addColorStop(0, tnt ? "#fffacdee" : "#ffdf6333");
      glow.addColorStop(1,"#fff9a000");
      c.fillStyle = glow; c.fillRect(-256,-256,512,512);
      circle(268,tnt ? "#ff4719" : "#ffb700",tnt ? 26 : 20);
      circle(255,"#fffad3",8);
      if (tnt) { circle(180,"#ffbe13",16); circle(169,"#fff6b8",6); }
      const count = tnt ? 8 : 5;
      for (let i=0; i<count; i++) {
        c.save(); c.rotate((i+.5)*2*Math.PI/count);
        c.translate(0,318);
        c.beginPath();
        for (let k=0;k<10;k++) {
          const r=(k%2 ? 17 : 38) * (tnt ? .84 : 1);
          c.lineTo(Math.sin(k*Math.PI/5)*r, -Math.cos(k*Math.PI/5)*r);
        }
        c.closePath(); c.lineJoin="round";
        c.shadowColor="#91440999"; c.shadowBlur=9; c.shadowOffsetY=6;
        c.strokeStyle="#b95604"; c.lineWidth=10; c.stroke();
        c.shadowColor="transparent";
        c.strokeStyle="#fff"; c.lineWidth=tnt ? 4 : 6; c.stroke();
        const gold = c.createLinearGradient(-18,-28,13,28);
        gold.addColorStop(0,"#fff9aa"); gold.addColorStop(.38,"#ffdf23"); gold.addColorStop(1,"#ff9b0a");
        c.fillStyle=gold; c.fill(); c.restore();
      }
    });
    renderer.initTexture?.(map);
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(1,1),
      new THREE.MeshBasicMaterial({map, transparent:true, depthTest:true, depthWrite:false}));
    mesh.userData.ownGeometry = mesh.material.userData.own = true;
    mesh.rotation.x = -Math.PI / 2;
    mesh.visible = false;
    mesh.renderOrder = 2;
    return mesh;
  });
  scene.add(...shocks);
  return (age: number, tnt: boolean, at: THREE.Vector3, radius: number, vortex = false) => {
    shocks.forEach((plane, i) => {
      plane.visible = age >= 0 && age < (tnt ? 1.1 : .95) && i === Number(tnt);
      if (!plane.visible) return;
      plane.material.color.setRGB(1, vortex ? .75 : 1, vortex ? 4 : 1);
      plane.material.opacity = 1 - THREE.MathUtils.smoothstep(age, tnt ? .9 : .48, tnt ? 1.1 : .95);
      plane.position.set(at.x, .26, at.z);
      // Outer ring radius is 268/768 of the plane width.
      plane.scale.setScalar(tnt ? radius * 768 / 268 * Math.min(age / .9, 1) : (vortex ? 62 : 31) * (1 - (1 - age) ** 3));
    });
  };
}
