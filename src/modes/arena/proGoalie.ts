import * as THREE from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";

export type GoalieSport = "football" | "hockey" | "bandy";

export type GoalieAnimState = {
  clock: number;
  moveVelX?: number;
  diveDir?: number;
  diveAmount?: number;
  /** Going for the ball: where it is from the goalie (x sideways in metres, y above the ice) and how committed (0..1). */
  reach?: { x: number; y: number; amount: number };
};

export type ProGoalieHandle = {
  group: THREE.Group;
  update: (dt: number, state: GoalieAnimState) => void;
};

function makeShadowTexture(): THREE.CanvasTexture | null {
  if (typeof document === "undefined") return null;
  const c = document.createElement("canvas");
  c.width = 128;
  c.height = 128;
  const ctx = c.getContext("2d");
  if (!ctx) return null;
  const g = ctx.createRadialGradient?.(64, 64, 6, 64, 64, 60);
  if (g && typeof g.addColorStop === "function") {
    g.addColorStop(0, "rgba(0,0,0,0.52)");
    g.addColorStop(0.55, "rgba(0,0,0,0.22)");
    g.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 128, 128);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeJerseyTexture(opts: {
  base: string;
  accent: string;
  trim: string;
  stripeStyle: "football" | "hockey" | "bandy";
}): THREE.CanvasTexture | null {
  if (typeof document === "undefined") return null;
  const c = document.createElement("canvas");
  c.width = 512;
  c.height = 512;
  const ctx = c.getContext("2d");
  if (!ctx) return null;

  // Base athletic mesh fabric
  ctx.fillStyle = opts.base;
  ctx.fillRect(0, 0, 512, 512);

  // Subtle vertical knit / mesh grain
  ctx.fillStyle = "rgba(255,255,255,0.035)";
  for (let x = 0; x < 512; x += 6) ctx.fillRect(x, 0, 2, 512);
  ctx.fillStyle = "rgba(0,0,0,0.045)";
  for (let y = 0; y < 512; y += 8) ctx.fillRect(0, y, 512, 2);

  if (opts.stripeStyle === "football") {
    // Modern pro goalkeeper subtle geometric chest chevron & shoulder panels
    ctx.fillStyle = opts.accent;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(512, 0);
    ctx.lineTo(512, 115);
    ctx.lineTo(256, 165);
    ctx.lineTo(0, 115);
    ctx.closePath();
    ctx.fill();

    // Subtle tonal diagonal weave across chest
    ctx.strokeStyle = "rgba(255,255,255,0.08)";
    ctx.lineWidth = 10;
    for (let i = -256; i < 768; i += 36) {
      ctx.beginPath();
      ctx.moveTo(i, 120);
      ctx.lineTo(i + 240, 460);
      ctx.stroke();
    }

    // Crisp collar trim & chest crest emblem
    ctx.fillStyle = opts.trim;
    ctx.fillRect(0, 0, 512, 20);
    // Shield crest on left chest
    ctx.save();
    ctx.translate(310, 195);
    ctx.fillStyle = opts.trim;
    ctx.beginPath();
    ctx.moveTo(0, -22);
    ctx.lineTo(18, -14);
    ctx.lineTo(15, 10);
    ctx.lineTo(0, 24);
    ctx.lineTo(-15, 10);
    ctx.lineTo(-18, -14);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = opts.accent;
    ctx.beginPath();
    ctx.arc(0, 0, 8, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  } else {
    // Pro hockey / bandy shoulder yoke + waist stripes
    ctx.fillStyle = opts.accent;
    ctx.fillRect(0, 0, 512, 108);
    ctx.fillStyle = opts.trim;
    ctx.fillRect(0, 104, 512, 14);
    ctx.fillRect(0, 405, 512, 22);
    ctx.fillStyle = opts.accent;
    ctx.fillRect(0, 427, 512, 42);
    ctx.fillStyle = opts.trim;
    ctx.fillRect(0, 469, 512, 14);

    // Classic center emblem
    ctx.save();
    ctx.translate(256, 255);
    ctx.fillStyle = opts.trim;
    ctx.beginPath();
    ctx.arc(0, 0, 48, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = opts.accent;
    ctx.beginPath();
    ctx.arc(0, 0, 36, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = opts.trim;
    ctx.beginPath();
    ctx.moveTo(0, -22);
    ctx.lineTo(18, 12);
    ctx.lineTo(-18, 12);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  // Subtle fabric ambient shading at sides and waist
  const shade = ctx.createLinearGradient?.(0, 0, 0, 512);
  if (shade && typeof shade.addColorStop === "function") {
    shade.addColorStop(0, "rgba(255,255,255,0.06)");
    shade.addColorStop(0.75, "rgba(0,0,0,0.0)");
    shade.addColorStop(1, "rgba(0,0,0,0.18)");
    ctx.fillStyle = shade;
    ctx.fillRect(0, 0, 512, 512);
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

function makePadTexture(primary: string, accent: string, stripe: string): THREE.CanvasTexture | null {
  if (typeof document === "undefined") return null;
  const c = document.createElement("canvas");
  c.width = 256;
  c.height = 512;
  const ctx = c.getContext("2d");
  if (!ctx) return null;

  ctx.fillStyle = primary;
  ctx.fillRect(0, 0, 256, 512);

  // Horizontal knee-roll stitching & padding segments
  ctx.strokeStyle = "rgba(15,23,42,0.18)";
  ctx.lineWidth = 4;
  for (const y of [96, 172, 248, 336, 420]) {
    ctx.beginPath();
    ctx.moveTo(12, y);
    ctx.lineTo(244, y);
    ctx.stroke();
  }

  // Modern pro angled graphic stripe
  ctx.fillStyle = accent;
  ctx.beginPath();
  ctx.moveTo(0, 120);
  ctx.lineTo(256, 60);
  ctx.lineTo(256, 145);
  ctx.lineTo(0, 205);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = stripe;
  ctx.beginPath();
  ctx.moveTo(0, 212);
  ctx.lineTo(256, 152);
  ctx.lineTo(256, 176);
  ctx.lineTo(0, 236);
  ctx.closePath();
  ctx.fill();

  // Outer stitched leather welt
  ctx.strokeStyle = "rgba(15,23,42,0.32)";
  ctx.lineWidth = 10;
  ctx.strokeRect(5, 5, 246, 502);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

function addContactShadow(parent: THREE.Group, rx: number, rz: number): THREE.Mesh {
  const tex = makeShadowTexture();
  const mat = new THREE.MeshBasicMaterial({
    ...(tex ? { map: tex } : { color: 0x000000 }),
    transparent: true,
    opacity: tex ? 0.85 : 0.25,
    depthWrite: false,
  });
  const shadow = new THREE.Mesh(new THREE.PlaneGeometry(rx * 2, rz * 2), mat);
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = 0.012;
  parent.add(shadow);
  return shadow;
}

function buildFootballGoalkeeper(): ProGoalieHandle {
  const root = new THREE.Group();
  const body = new THREE.Group();
  root.add(body);
  addContactShadow(root, 0.72, 0.56);

  // Materials — crisp modern Champions League keeper kit (electric cyan-blue + deep navy + white/black pro gloves)
  const jerseyTex = makeJerseyTexture({
    base: "#0ea5e9",
    accent: "#0b2545",
    trim: "#f8fafc",
    stripeStyle: "football",
  });
  const jerseyMat = new THREE.MeshStandardMaterial({
    color: jerseyTex ? 0xffffff : 0x0ea5e9,
    ...(jerseyTex ? { map: jerseyTex } : {}),
    roughness: 0.62,
    metalness: 0.04,
  });
  const sleeveMat = new THREE.MeshStandardMaterial({ color: 0x0c88c4, roughness: 0.62, metalness: 0.04 });
  const shortMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.68, metalness: 0.03 });
  const sockMat = new THREE.MeshStandardMaterial({ color: 0x0b2545, roughness: 0.72 });
  const sockBandMat = new THREE.MeshStandardMaterial({ color: 0x38bdf8, roughness: 0.6 });
  const skinMat = new THREE.MeshStandardMaterial({ color: 0xe6b58f, roughness: 0.58 });
  const hairMat = new THREE.MeshStandardMaterial({ color: 0x2c1e16, roughness: 0.82 });
  const cleatMat = new THREE.MeshStandardMaterial({ color: 0x111827, roughness: 0.36, metalness: 0.14 });
  const cleatAccentMat = new THREE.MeshStandardMaterial({ color: 0x38bdf8, roughness: 0.32, metalness: 0.18 });
  const glovePalmMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.48 });
  const gloveBackMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.42, metalness: 0.08 });
  const gloveStrapMat = new THREE.MeshStandardMaterial({ color: 0x38bdf8, roughness: 0.45 });

  // Grounded athletic crouch: hips slightly lower, knees bent, torso leaned forward ~10 deg
  const pelvis = new THREE.Group();
  pelvis.position.set(0, 0.84, 0);
  body.add(pelvis);

  // Tailored athletic shorts (sculpted tapered pelvis)
  const shortsCore = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.20, 0.22, 16), shortMat);
  shortsCore.scale.set(1.18, 1.0, 0.78);
  shortsCore.castShadow = true;
  pelvis.add(shortsCore);

  // Sculpted athletic legs in wide ready crouch
  for (const s of [-1, 1]) {
    // Upper thigh (shorts leg)
    const hipX = s * 0.135;
    const thighGroup = new THREE.Group();
    thighGroup.position.set(hipX, -0.05, 0);
    thighGroup.rotation.z = s * 0.14;
    thighGroup.rotation.x = -0.32; // knee bent forward!
    pelvis.add(thighGroup);

    const shortLeg = new THREE.Mesh(new THREE.CylinderGeometry(0.105, 0.095, 0.24, 14), shortMat);
    shortLeg.position.y = -0.11;
    shortLeg.castShadow = true;
    thighGroup.add(shortLeg);

    const bareThigh = new THREE.Mesh(new THREE.CylinderGeometry(0.086, 0.072, 0.22, 14), skinMat);
    bareThigh.position.y = -0.31;
    bareThigh.castShadow = true;
    thighGroup.add(bareThigh);

    // Knee cap
    const knee = new THREE.Mesh(new THREE.SphereGeometry(0.072, 12, 10), skinMat);
    knee.position.y = -0.42;
    thighGroup.add(knee);

    // Lower leg / calf with high keeper sock & shin-guard contour
    const calfGroup = new THREE.Group();
    calfGroup.position.set(0, -0.42, 0);
    calfGroup.rotation.x = 0.44; // shin angles back down to planted foot
    calfGroup.rotation.z = -s * 0.12;
    thighGroup.add(calfGroup);

    const sockTop = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.073, 0.05, 14), sockBandMat);
    sockTop.position.y = -0.04;
    const calf = new THREE.Mesh(new THREE.CylinderGeometry(0.072, 0.048, 0.36, 14), sockMat);
    calf.position.y = -0.22;
    calf.castShadow = true;
    calfGroup.add(sockTop, calf);

    // Sculpted football cleat planted flat on turf
    const bootGroup = new THREE.Group();
    bootGroup.position.set(0, -0.41, 0.03);
    bootGroup.rotation.x = -0.12;
    bootGroup.rotation.y = s * 0.14;
    calfGroup.add(bootGroup);

    const heel = new THREE.Mesh(new THREE.BoxGeometry(0.095, 0.085, 0.14), cleatMat);
    heel.position.set(0, 0.03, -0.02);
    heel.castShadow = true;
    const toe = new THREE.Mesh(new THREE.SphereGeometry(0.052, 12, 10), cleatMat);
    toe.scale.set(0.95, 0.68, 1.55);
    toe.position.set(0, 0.02, 0.085);
    const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.10, 0.022, 0.15), cleatAccentMat);
    stripe.position.set(0, 0.035, 0.02);
    bootGroup.add(heel, toe, stripe);
  }

  // Sculpted athletic upper torso (LatheGeometry: trim waist -> broad chest/lats -> shoulders)
  const upperBody = new THREE.Group();
  upperBody.position.set(0, 0.09, 0);
  upperBody.rotation.x = 0.18; // athletic forward lean!
  pelvis.add(upperBody);

  const torsoPts = [
    new THREE.Vector2(0.0, 0.0),
    new THREE.Vector2(0.175, 0.02),
    new THREE.Vector2(0.168, 0.14),
    new THREE.Vector2(0.205, 0.30),
    new THREE.Vector2(0.245, 0.46),
    new THREE.Vector2(0.225, 0.56),
    new THREE.Vector2(0.12, 0.61),
    new THREE.Vector2(0.0, 0.62),
  ];
  const torsoGeo = new THREE.LatheGeometry(torsoPts, 24);
  const torsoMesh = new THREE.Mesh(torsoGeo, jerseyMat);
  torsoMesh.scale.set(1.06, 1.0, 0.68);
  torsoMesh.castShadow = true;
  upperBody.add(torsoMesh);

  // Neck + sculpted oval head + textured hair
  const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.056, 0.068, 0.11, 14), skinMat);
  neck.position.set(0, 0.64, 0.01);
  neck.castShadow = true;
  upperBody.add(neck);

  const headGroup = new THREE.Group();
  headGroup.position.set(0, 0.79, 0.025);
  headGroup.rotation.x = -0.14; // eyes locked forward on the penalty taker!
  headGroup.scale.setScalar(1.14); // reads as a face from the penalty spot
  upperBody.add(headGroup);

  const cranium = new THREE.Mesh(new THREE.SphereGeometry(0.122, 20, 16), skinMat);
  cranium.scale.set(0.86, 1.06, 0.94);
  cranium.castShadow = true;
  const jaw = new THREE.Mesh(new THREE.SphereGeometry(0.088, 14, 12), skinMat);
  jaw.scale.set(0.84, 0.75, 0.9);
  jaw.position.set(0, -0.055, 0.025);
  const nose = new THREE.Mesh(new THREE.ConeGeometry(0.018, 0.042, 8), skinMat);
  nose.rotation.x = Math.PI * 0.42;
  nose.position.set(0, -0.005, 0.115);

  // Sculpted modern short athletic hair
  // (the cap used to reach below the eyes and hid the whole face: it now sits on the crown and the
  // back of the head, with a short fringe at the hairline)
  const hairTop = new THREE.Mesh(
    new THREE.SphereGeometry(0.128, 18, 14, 0, Math.PI * 2, 0, Math.PI * 0.44),
    hairMat,
  );
  hairTop.scale.set(0.9, 1.04, 1.0);
  hairTop.position.set(0, 0.016, -0.012);
  hairTop.rotation.x = -0.42;
  const hairFront = new THREE.Mesh(new THREE.BoxGeometry(0.17, 0.03, 0.05), hairMat);
  hairFront.position.set(0, 0.098, 0.07);
  hairFront.rotation.x = -0.5;

  // Subtle brow & eyes for natural presence at distance
  const browMat = new THREE.MeshStandardMaterial({ color: 0x2c1e16, roughness: 0.9 });
  const eyeWhiteMat = new THREE.MeshStandardMaterial({ color: 0xf6f3ee, roughness: 0.4 });
  const mouthMat = new THREE.MeshStandardMaterial({ color: 0x8a4a3e, roughness: 0.7 });
  for (const s of [-1, 1]) {
    const ear = new THREE.Mesh(new THREE.SphereGeometry(0.022, 8, 8), skinMat);
    ear.scale.set(0.5, 1.1, 0.8);
    ear.position.set(s * 0.104, -0.005, 0);
    const brow = new THREE.Mesh(new THREE.BoxGeometry(0.044, 0.012, 0.014), browMat);
    brow.position.set(s * 0.04, 0.04, 0.1);
    brow.rotation.z = -s * 0.12;
    const eyeWhite = new THREE.Mesh(new THREE.SphereGeometry(0.018, 10, 8), eyeWhiteMat);
    eyeWhite.scale.set(1.25, 0.85, 0.55);
    eyeWhite.position.set(s * 0.04, 0.016, 0.096);
    const iris = new THREE.Mesh(new THREE.SphereGeometry(0.0095, 8, 8), browMat);
    iris.scale.set(1, 1, 0.5);
    iris.position.set(s * 0.04, 0.015, 0.105);
    headGroup.add(ear, brow, eyeWhite, iris);
  }
  const mouth = new THREE.Mesh(new THREE.BoxGeometry(0.044, 0.007, 0.01), mouthMat);
  mouth.position.set(0, -0.062, 0.098);
  headGroup.add(cranium, jaw, nose, hairTop, hairFront, mouth);

  // Articulated arms in athletic ready crouch (bent elbows, hands poised forward!)
  const READY_ARM_Z = 1.05;
  const READY_ELBOW_Z = 0.95;
  const forearms: THREE.Group[] = [];
  const leftArm = new THREE.Group();
  const rightArm = new THREE.Group();
  const arms = [
    { group: leftArm, s: -1 },
    { group: rightArm, s: 1 },
  ];

  for (const { group: shoulderGroup, s } of arms) {
    shoulderGroup.position.set(s * 0.245, 0.52, 0.01);
    // Penalty stance: arms spread wide to make the goal look small, palms to the shooter
    shoulderGroup.rotation.z = s * READY_ARM_Z;
    shoulderGroup.rotation.x = -0.2;
    upperBody.add(shoulderGroup);

    const deltoid = new THREE.Mesh(new THREE.SphereGeometry(0.072, 14, 12), sleeveMat);
    deltoid.scale.set(1.0, 1.05, 0.92);
    deltoid.castShadow = true;
    const upperArm = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.048, 0.27, 14), sleeveMat);
    upperArm.position.y = -0.14;
    upperArm.castShadow = true;
    shoulderGroup.add(deltoid, upperArm);

    // Elbow + Forearm angled forward and slightly inward toward ready catch zone
    const forearmGroup = new THREE.Group();
    forearmGroup.position.set(0, -0.28, 0);
    forearmGroup.rotation.x = -0.22;
    forearmGroup.rotation.z = s * READY_ELBOW_Z; // forearms up: hands at head height
    shoulderGroup.add(forearmGroup);
    forearms.push(forearmGroup);

    const elbow = new THREE.Mesh(new THREE.SphereGeometry(0.048, 10, 10), sleeveMat);
    const forearm = new THREE.Mesh(new THREE.CylinderGeometry(0.048, 0.038, 0.24, 12), sleeveMat);
    forearm.position.y = -0.12;
    forearm.castShadow = true;
    forearmGroup.add(elbow, forearm);

    // Sculpted pro padded goalkeeper glove (wrist strap + palm + thumb + fingers)
    const gloveGroup = new THREE.Group();
    gloveGroup.position.set(0, -0.25, 0);
    gloveGroup.scale.setScalar(1.28); // big keeper gloves
    forearmGroup.add(gloveGroup);

    const strap = new THREE.Mesh(new THREE.CylinderGeometry(0.046, 0.044, 0.055, 12), gloveStrapMat);
    const palm = new THREE.Mesh(new THREE.BoxGeometry(0.095, 0.11, 0.042), glovePalmMat);
    palm.position.set(0, -0.075, 0.008);
    palm.castShadow = true;
    const backhand = new THREE.Mesh(new THREE.BoxGeometry(0.098, 0.105, 0.022), gloveBackMat);
    backhand.position.set(0, -0.072, -0.016);
    const fingers = new THREE.Mesh(new THREE.BoxGeometry(0.092, 0.075, 0.032), glovePalmMat);
    fingers.position.set(0, -0.155, 0.016);
    fingers.rotation.x = -0.22;
    const thumb = new THREE.Mesh(new THREE.CapsuleGeometry(0.018, 0.042, 6, 8), glovePalmMat);
    thumb.position.set(-s * 0.055, -0.085, 0.025);
    thumb.rotation.z = s * 0.55;
    gloveGroup.add(strap, palm, backhand, fingers, thumb);
  }

  return {
    group: root,
    update(_dt: number, state: GoalieAnimState) {
      const diveAmt = THREE.MathUtils.clamp(state.diveAmount ?? 0, 0, 1);
      const diveDir = state.diveDir ?? 0;

      // On the line before the kick: bouncing on the toes, shuffling side to side, arms waving
      const idle = 1 - diveAmt;
      const idleBounce = Math.abs(Math.sin(state.clock * 4.6)) * 0.045 * idle;
      const idleSway = Math.sin(state.clock * 2.3) * 0.11 * idle;
      const wave = Math.sin(state.clock * 3.4) * 0.1 * idle;

      // The dive: the whole body goes over on its side and off the ground, flat out at full stretch
      const launch = Math.sin(diveAmt * Math.PI * 0.5);
      pelvis.position.y = 0.84 + idleBounce - 0.1 * launch;
      pelvis.position.x = idleSway;
      body.rotation.z = -diveDir * launch * 1.22;
      body.position.y = launch * 0.34;
      upperBody.rotation.x = 0.18 * idle + 0.04 * diveAmt;

      // Arms: spread wide when ready; in the dive both go for the ball, the leading arm straight over the head
      const lead = diveDir < 0 ? 0 : 1;
      const armZ = [READY_ARM_Z + wave, READY_ARM_Z - wave];
      for (let a = 0; a < 2; a++) {
        const sgn = a === 0 ? -1 : 1;
        const reachZ = a === lead ? 2.75 : 1.9;
        const shoulder = a === 0 ? leftArm : rightArm;
        shoulder.rotation.z = sgn * (armZ[a] + (reachZ - armZ[a]) * launch);
        shoulder.rotation.x = -0.2 - launch * 0.15;
        forearms[a].rotation.z = sgn * READY_ELBOW_Z * (1 - launch * 0.9);
      }
    },
  };
}

/**
 * A sphere pushed toward a box (a superellipsoid): the padded, soft-cornered shapes goalie gear is
 * made of. `e` 1 is an ellipsoid, toward 0 a box. The texture wraps once round it, seam at the back,
 * its middle (u 0.5) straight ahead.
 */
function softBox(w: number, h: number, d: number, e = 0.6, taperBottom = 1, seg = 20): THREE.BufferGeometry {
  const g = new THREE.SphereGeometry(1, seg, Math.max(8, Math.round(seg * 0.7)));
  g.rotateY(-Math.PI / 2);
  const p = g.attributes.position as THREE.BufferAttribute;
  const pw = (v: number) => Math.sign(v) * Math.pow(Math.abs(v), e);
  for (let i = 0; i < p.count; i++) {
    const x = pw(p.getX(i));
    const y = pw(p.getY(i));
    const z = pw(p.getZ(i));
    const k = taperBottom + (1 - taperBottom) * ((y + 1) / 2);
    p.setXYZ(i, (x * w * k) / 2, (y * h) / 2, (z * d * (0.4 + 0.6 * k)) / 2);
  }
  g.computeVertexNormals();
  return g;
}

/** The painted mask: white shell, team colour swept back along the sides, a stripe over the crown, the cage. */
function makeMaskTexture(team: string, trim: string): THREE.CanvasTexture | null {
  if (typeof document === "undefined") return null;
  const c = document.createElement("canvas");
  c.width = 512;
  c.height = 256;
  const ctx = c.getContext("2d");
  if (!ctx || typeof ctx.bezierCurveTo !== "function") return null;
  ctx.fillStyle = "#f8fafc";
  ctx.fillRect(0, 0, 512, 256);
  // the sweep on each side, from the cage back round the ear
  for (const dir of [-1, 1]) {
    ctx.fillStyle = team;
    ctx.beginPath();
    ctx.moveTo(256 + dir * 62, 70);
    ctx.bezierCurveTo(256 + dir * 120, 40, 256 + dir * 190, 60, 256 + dir * 236, 120);
    ctx.bezierCurveTo(256 + dir * 190, 110, 256 + dir * 140, 130, 256 + dir * 66, 178);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = trim;
    ctx.beginPath();
    ctx.moveTo(256 + dir * 66, 184);
    ctx.bezierCurveTo(256 + dir * 140, 138, 256 + dir * 190, 120, 256 + dir * 236, 130);
    ctx.bezierCurveTo(256 + dir * 190, 136, 256 + dir * 140, 156, 256 + dir * 70, 200);
    ctx.closePath();
    ctx.fill();
  }
  // over the crown and down the back
  ctx.fillStyle = team;
  ctx.fillRect(256 - 20, 0, 40, 92);
  ctx.fillRect(0, 0, 20, 256);
  ctx.fillRect(492, 0, 20, 256);
  // the cage
  ctx.fillStyle = "#0b0f19";
  ctx.beginPath();
  ctx.moveTo(204, 96);
  ctx.bezierCurveTo(230, 82, 282, 82, 308, 96);
  ctx.bezierCurveTo(318, 130, 312, 160, 292, 180);
  ctx.bezierCurveTo(270, 190, 242, 190, 220, 180);
  ctx.bezierCurveTo(200, 160, 194, 130, 204, 96);
  ctx.closePath();
  ctx.fill();
  ctx.save();
  ctx.clip();
  ctx.strokeStyle = "#d1d5db";
  ctx.lineWidth = 3.5;
  for (let x = 200; x <= 312; x += 16) {
    ctx.beginPath();
    ctx.moveTo(x, 80);
    ctx.lineTo(x, 196);
    ctx.stroke();
  }
  for (let y = 104; y <= 184; y += 20) {
    ctx.beginPath();
    ctx.moveTo(190, y);
    ctx.lineTo(322, y);
    ctx.stroke();
  }
  ctx.restore();
  ctx.strokeStyle = "#94a3b8";
  ctx.lineWidth = 5;
  ctx.stroke();
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

const UP = new THREE.Vector3(0, 1, 0);

/** A rounded limb between two points. */
function limb(mat: THREE.Material, a: THREE.Vector3, b: THREE.Vector3, radius: number): THREE.Mesh {
  const len = a.distanceTo(b);
  const m = new THREE.Mesh(new THREE.CapsuleGeometry(radius, Math.max(0.01, len), 4, 12), mat);
  m.position.copy(a).add(b).multiplyScalar(0.5);
  m.quaternion.setFromUnitVectors(UP, b.clone().sub(a).normalize());
  m.castShadow = true;
  return m;
}

type ArmPose = { sx: number; sz: number; ex: number };
const blendPose = (a: ArmPose, b: ArmPose, t: number): ArmPose => ({
  sx: a.sx + (b.sx - a.sx) * t,
  sz: a.sz + (b.sz - a.sz) * t,
  ex: a.ex + (b.ex - a.ex) * t,
});

/**
 * The goalie on ice. Hockey: the big flat leg pads knee to knee, a deep crouch, catching glove
 * open on one side, blocker and stick on the other with the blade on the ice across the five-hole.
 * Bandy: more upright, slim leg guards, long padded pants, a glove on each hand and no stick.
 * Facing +z. Built life-size in metres, feet at y 0.
 */
function buildIceGoalkeeper(sport: "hockey" | "bandy"): ProGoalieHandle {
  const root = new THREE.Group();
  const body = new THREE.Group();
  root.add(body);
  addContactShadow(root, 0.95, 0.62);

  const isHockey = sport === "hockey";
  const kit = isHockey
    ? { base: "#13428c", accent: "#0a1f44", trim: "#facc15" }
    : { base: "#b91c1c", accent: "#1e293b", trim: "#f8fafc" };
  const baseHex = new THREE.Color(kit.base).getHex();
  const accentHex = new THREE.Color(kit.accent).getHex();
  const jerseyTex = makeJerseyTexture({ ...kit, stripeStyle: sport });
  const padTex = makePadTexture("#f8fafc", kit.base, isHockey ? kit.trim : kit.accent);
  const maskTex = makeMaskTexture(kit.base, isHockey ? kit.trim : kit.accent);

  const jerseyMat = new THREE.MeshStandardMaterial({
    color: jerseyTex ? 0xffffff : baseHex,
    ...(jerseyTex ? { map: jerseyTex } : {}),
    roughness: 0.62,
    metalness: 0.02,
  });
  const sleeveMat = new THREE.MeshStandardMaterial({ color: baseHex, roughness: 0.62, metalness: 0.02 });
  const yokeMat = new THREE.MeshStandardMaterial({ color: accentHex, roughness: 0.6, metalness: 0.02 });
  const pantMat = new THREE.MeshStandardMaterial({ color: isHockey ? 0x0c1a3a : 0x111827, roughness: 0.7 });
  const padMat = new THREE.MeshStandardMaterial({
    color: padTex ? 0xffffff : 0xf8fafc,
    ...(padTex ? { map: padTex } : {}),
    roughness: 0.42,
    metalness: 0.02,
  });
  const padSideMat = new THREE.MeshStandardMaterial({ color: 0xe8edf3, roughness: 0.5 });
  const gloveMat = new THREE.MeshStandardMaterial({ color: baseHex, roughness: 0.5, metalness: 0.03 });
  const darkMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.7 });
  const trimMat = new THREE.MeshStandardMaterial({ color: new THREE.Color(kit.trim).getHex(), roughness: 0.5 });
  const skateMat = new THREE.MeshStandardMaterial({ color: 0x111827, roughness: 0.35, metalness: 0.18 });
  const bladeMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.15, metalness: 0.9 });
  const maskMat = new THREE.MeshPhysicalMaterial({
    color: maskTex ? 0xffffff : 0xf8fafc,
    ...(maskTex ? { map: maskTex } : {}),
    roughness: 0.2,
    metalness: 0.05,
    clearcoat: 0.8,
    clearcoatRoughness: 0.15,
  });

  // The stance. Knees are where the pads hinge; a pad reaches `padBelow` under the knee.
  const P = isHockey
    ? { hipsY: 0.76, dropY: 0.44, lean: 0.4, padW: 0.29, padH: 0.8, padD: 0.17, padBelow: 0.5, kneeX: 0.168, kneeY: -0.24, kneeZ: 0.13, vee: 0.07 }
    : { hipsY: 0.9, dropY: 0.5, lean: 0.24, padW: 0.2, padH: 0.6, padD: 0.13, padBelow: 0.4, kneeX: 0.16, kneeY: -0.38, kneeZ: 0.09, vee: 0.05 };

  const hips = new THREE.Group();
  hips.position.set(0, P.hipsY, 0);
  body.add(hips);

  const pants = new THREE.Mesh(isHockey ? softBox(0.6, 0.38, 0.42, 0.6) : softBox(0.52, 0.36, 0.36, 0.62), pantMat);
  pants.position.set(0, 0.0, -0.03);
  pants.castShadow = true;
  hips.add(pants);

  const padGroups: THREE.Group[] = [];
  for (const s of [-1, 1]) {
    hips.add(
      limb(pantMat, new THREE.Vector3(s * 0.15, -0.04, -0.02), new THREE.Vector3(s * P.kneeX, P.kneeY + 0.02, P.kneeZ - 0.05), isHockey ? 0.115 : 0.118),
    );
    const pad = new THREE.Group();
    hips.add(pad);
    padGroups.push(pad);

    const face = new THREE.Mesh(new RoundedBoxGeometry(P.padW, P.padH, P.padD, 3, 0.045), padMat);
    face.position.set(0, P.padH / 2 - P.padBelow, 0.02);
    face.scale.x = s; // the graphic mirrors from leg to leg
    face.castShadow = true;
    pad.add(face);
    if (isHockey) {
      // the roll down the outside edge, the knee block inside, and the toe over the skate
      const roll = new THREE.Mesh(new THREE.CapsuleGeometry(0.042, P.padH - 0.14, 4, 10), padSideMat);
      roll.position.set(s * (P.padW / 2 - 0.035), P.padH / 2 - P.padBelow, P.padD / 2 + 0.005);
      const knee = new THREE.Mesh(new RoundedBoxGeometry(0.1, 0.2, 0.16, 2, 0.03), padSideMat);
      knee.position.set(-s * (P.padW / 2 - 0.02), 0.02, -0.1);
      const toe = new THREE.Mesh(new RoundedBoxGeometry(P.padW * 0.97, 0.14, P.padD + 0.1, 2, 0.04), padSideMat);
      toe.position.set(0, -P.padBelow + 0.07, 0.065);
      pad.add(roll, knee, toe);
    } else {
      const kneeCap = new THREE.Mesh(softBox(P.padW + 0.02, 0.2, P.padD + 0.05, 0.7), padSideMat);
      kneeCap.position.set(0, 0.03, 0.03);
      kneeCap.castShadow = true;
      pad.add(kneeCap);
    }
    const bootZ = isHockey ? -0.07 : 0.0;
    const boot = new THREE.Mesh(new RoundedBoxGeometry(0.105, 0.13, 0.28, 2, 0.03), skateMat);
    boot.position.set(0, -P.padBelow + 0.085, bootZ);
    const runner = new THREE.Mesh(new THREE.BoxGeometry(0.016, 0.04, 0.31), bladeMat);
    runner.position.set(0, -P.padBelow + 0.0, bootZ);
    pad.add(boot, runner);
  }

  // Chest protector under the jersey: square shoulders, narrower at the waist
  const torso = new THREE.Group();
  torso.position.set(0, 0.12, -0.03);
  hips.add(torso);
  const chest = new THREE.Mesh(softBox(0.66, 0.6, 0.42, 0.62, 0.82, 24), jerseyMat);
  chest.position.y = 0.27;
  chest.castShadow = true;
  torso.add(chest);
  const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.09, 0.1, 12), darkMat);
  neck.position.set(0, 0.59, 0.0);
  torso.add(neck);

  const head = new THREE.Group();
  head.position.set(0, 0.74, 0.03);
  torso.add(head);
  const shell = new THREE.Mesh(softBox(0.29, 0.33, 0.33, 0.84, 0.9, 24), maskMat);
  shell.castShadow = true;
  const chin = new THREE.Mesh(softBox(0.15, 0.07, 0.1, 0.7), new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.3 }));
  chin.position.set(0, -0.16, 0.1);
  head.add(shell, chin);

  type Arm = { s: number; shoulder: THREE.Group; elbow: THREE.Group; hand: THREE.Group; rest: ArmPose };
  const makeArm = (s: number, rest: ArmPose): Arm => {
    const cap = new THREE.Mesh(softBox(0.25, 0.2, 0.32, 0.7), yokeMat);
    cap.position.set(s * 0.3, 0.49, 0.0);
    cap.castShadow = true;
    torso.add(cap);
    const shoulder = new THREE.Group();
    shoulder.position.set(s * 0.345, 0.47, 0.0);
    torso.add(shoulder);
    shoulder.add(limb(sleeveMat, new THREE.Vector3(0, -0.02, 0), new THREE.Vector3(0, -0.27, 0), 0.09));
    const elbow = new THREE.Group();
    elbow.position.set(0, -0.29, 0);
    shoulder.add(elbow);
    const elbowPad = new THREE.Mesh(new THREE.SphereGeometry(0.095, 12, 10), sleeveMat);
    elbow.add(elbowPad, limb(sleeveMat, new THREE.Vector3(0, -0.02, 0), new THREE.Vector3(0, -0.23, 0), 0.078));
    const hand = new THREE.Group();
    hand.position.set(0, -0.27, 0);
    elbow.add(hand);
    return { s, shoulder, elbow, hand, rest };
  };

  /** A catching glove: fan up (+y), palm toward the shooter (+z). `s` is the side its thumb is NOT on. */
  const makeCatcher = (s: number, size: number): THREE.Group => {
    const g = new THREE.Group();
    const cuff = new THREE.Mesh(new RoundedBoxGeometry(0.2, 0.15, 0.1, 2, 0.03), padMat);
    cuff.position.set(0, -0.01, 0);
    cuff.castShadow = true;
    const palm = new THREE.Mesh(softBox(0.25, 0.22, 0.1, 0.7), gloveMat);
    palm.position.set(0, 0.15, 0.01);
    palm.castShadow = true;
    const fanGeo = new THREE.CylinderGeometry(0.145, 0.145, 0.075, 20, 1, false, Math.PI / 2, Math.PI);
    fanGeo.rotateX(Math.PI / 2);
    const fan = new THREE.Mesh(fanGeo, gloveMat);
    fan.position.set(s * 0.015, 0.23, 0.012);
    fan.castShadow = true;
    const pocketGeo = new THREE.CylinderGeometry(0.108, 0.108, 0.02, 20, 1, false, Math.PI / 2, Math.PI);
    pocketGeo.rotateX(Math.PI / 2);
    const pocket = new THREE.Mesh(pocketGeo, darkMat);
    pocket.position.set(s * 0.015, 0.235, 0.046);
    const lacing = new THREE.Mesh(new THREE.TorusGeometry(0.14, 0.014, 6, 18, Math.PI), trimMat);
    lacing.position.set(s * 0.015, 0.23, 0.048);
    const thumb = new THREE.Mesh(softBox(0.085, 0.17, 0.085, 0.7), gloveMat);
    thumb.position.set(-s * 0.135, 0.13, 0.02);
    thumb.rotation.z = s * 0.4;
    g.add(cuff, palm, fan, pocket, lacing, thumb);
    g.scale.setScalar(size);
    return g;
  };

  // +x is the goalie's left: the catching hand. The other holds the blocker and the stick.
  const catchArm = makeArm(1, { sx: -0.2, sz: 0.78, ex: -1.2 });
  const otherArm = makeArm(-1, isHockey ? { sx: -0.02, sz: 0.42, ex: -0.72 } : { sx: -0.2, sz: 0.78, ex: -1.2 });
  const arms = [otherArm, catchArm];

  // A glove hangs off the forearm, which points forward-down: turn it back so the fan stands up.
  const catcher = makeCatcher(1, isHockey ? 1 : 0.86);
  catcher.rotation.x = 1.0;
  catcher.position.set(0, -0.02, 0);
  catchArm.hand.add(catcher);

  let stick: THREE.Group | null = null;
  let stickBlade: THREE.Mesh | null = null;
  const bladeRest = new THREE.Vector3();
  const stickHeel = new THREE.Vector3(-0.14, 0.012, 0.47);
  const grip = new THREE.Object3D();
  if (isHockey) {
    const blocker = new THREE.Group();
    const board = new THREE.Mesh(new RoundedBoxGeometry(0.22, 0.38, 0.055, 2, 0.02), padMat);
    board.position.set(0, 0.1, 0.07);
    board.castShadow = true;
    const fist = new THREE.Mesh(softBox(0.14, 0.16, 0.11, 0.7), darkMat);
    fist.position.set(0, 0.03, -0.01);
    blocker.add(board, fist);
    blocker.rotation.x = 0.52;
    otherArm.hand.add(blocker);
    grip.position.set(0, 0.03, -0.01);
    blocker.add(grip);

    const stickMat = new THREE.MeshStandardMaterial({ color: 0xd49b54, roughness: 0.4 });
    const tapeMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.75 });
    stick = new THREE.Group();
    stick.position.copy(stickHeel);
    const paddle = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.62, 0.026), stickMat);
    paddle.position.y = 0.31;
    paddle.castShadow = true;
    const shaft = new THREE.Mesh(new THREE.BoxGeometry(0.032, 0.74, 0.024), stickMat);
    shaft.position.y = 0.62 + 0.37;
    const knob = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.05, 0.03), tapeMat);
    knob.position.y = 0.62 + 0.74;
    stick.add(paddle, shaft, knob);
    const blade = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.09, 0.022), tapeMat);
    blade.position.set(stickHeel.x + 0.19, 0.05, stickHeel.z + 0.02);
    blade.rotation.y = -0.12;
    blade.castShadow = true;
    bladeRest.copy(blade.position);
    stickBlade = blade;
    body.add(stick, blade);
  } else {
    const second = makeCatcher(-1, 0.86);
    second.rotation.x = 1.0;
    second.position.set(0, -0.02, 0);
    otherArm.hand.add(second);
  }

  // Where an arm goes for a puck on its side: by the ice, or up by the bar
  const REACH_LOW: ArmPose = { sx: -0.1, sz: 0.95, ex: -0.3 };
  const REACH_HIGH: ArmPose = { sx: -0.45, sz: 2.25, ex: -0.3 };
  const TUCK: ArmPose = { sx: -0.3, sz: 0.3, ex: -1.25 };

  let amount = 0;
  let side = 1;
  let height = 0.6;
  let spread = 1;
  const tmp = new THREE.Vector3();

  const handle: ProGoalieHandle = {
    group: root,
    update(dt: number, state: GoalieAnimState) {
      const vel = THREE.MathUtils.clamp(state.moveVelX ?? 0, -4, 4);
      const reach = state.reach;
      const want = THREE.MathUtils.clamp(reach?.amount ?? state.diveAmount ?? 0, 0, 1);
      const wantSide = reach ? Math.sign(reach.x) || side : Math.sign(state.diveDir ?? 0) || side;
      const k = dt > 0 ? 1 - Math.exp(-dt * 16) : 1;
      amount += (want - amount) * k;
      if (want > 0.02) {
        side += (wantSide - side) * k;
        height += ((reach ? reach.y / Math.max(root.scale.y, 0.01) : 0.6) - height) * k;
      }
      const drop = amount * (1 - THREE.MathUtils.smoothstep(height, 0.4, 0.85)); // down on the knees for a low one
      // a ball at the body needs no stretch: the arm goes out as far as the ball is wide
      if (want > 0.02 && reach) spread += (THREE.MathUtils.clamp(Math.abs(reach.x) / (0.62 * Math.max(root.scale.x, 0.01)), 0.2, 1) - spread) * k;
      const high = THREE.MathUtils.clamp((height - 0.3) / 1.0, 0, 1);

      const bounce = Math.sin(state.clock * 4.8) * 0.014 * (1 - amount);
      hips.position.y = P.hipsY + bounce - drop * (P.hipsY - P.dropY);
      body.rotation.z = -vel * 0.03;
      torso.rotation.x = P.lean - drop * 0.14;
      torso.rotation.z = -side * amount * 0.2 * (1 - drop * 0.6);
      head.rotation.x = -(P.lean - drop * 0.14) * 0.85;
      head.rotation.y = side * amount * 0.35;

      // a pad stands in the stance and lies flared on the ice in the butterfly; the leading leg opens on a slide
      const kneeDown = P.padW / 2 + 0.02 - P.dropY;
      for (let i = 0; i < 2; i++) {
        const s = i === 0 ? -1 : 1;
        const pad = padGroups[i];
        const lead = Math.max(0, (s * vel) / 4) * (1 - drop);
        pad.position.set(
          s * (P.kneeX + drop * 0.05 + lead * 0.07),
          P.kneeY + (kneeDown - P.kneeY) * drop,
          P.kneeZ,
        );
        pad.rotation.set(0.1 * (1 - drop), s * 0.12 * (1 - drop), s * (P.vee + lead * 0.16 + drop * (1.36 - P.vee)));
      }

      const sway = Math.sin(state.clock * 2.6) * 0.04 * (1 - amount);
      for (const arm of arms) {
        const near = Math.max(0, arm.s * side) * amount * spread;
        const far = Math.max(0, -arm.s * side) * amount;
        let pose = blendPose(arm.rest, blendPose(REACH_LOW, REACH_HIGH, high), near);
        pose = blendPose(pose, TUCK, far * 0.6);
        arm.shoulder.rotation.set(pose.sx, 0, arm.s * (pose.sz + sway));
        arm.elbow.rotation.x = pose.ex;
      }

      if (stick) {
        // the paddle runs from its heel on the ice up through the blocker hand, wherever that is
        grip.getWorldPosition(tmp);
        body.worldToLocal(tmp);
        tmp.sub(stickHeel);
        const far = tmp.length();
        if (far > 1e-3) {
          tmp.multiplyScalar(1 / far);
          stick.quaternion.setFromUnitVectors(UP, tmp);
          // a hand gone higher than the stick is long takes the stick up off the ice with it
          const lift = Math.max(0, far - 0.96);
          stick.position.copy(stickHeel).addScaledVector(tmp, lift);
          stickBlade?.position.copy(bladeRest).addScaledVector(tmp, lift);
        }
      }
    },
  };
  handle.update(0, { clock: 0 });
  return handle;
}

export function createProGoalie(sport: GoalieSport): ProGoalieHandle {
  if (sport === "football") return buildFootballGoalkeeper();
  return buildIceGoalkeeper(sport);
}

