import * as THREE from "three";

export type GoalieSport = "football" | "hockey" | "bandy";

export type GoalieAnimState = {
  clock: number;
  moveVelX?: number;
  diveDir?: number;
  diveAmount?: number;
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

function buildIceGoalkeeper(sport: "hockey" | "bandy"): ProGoalieHandle {
  const root = new THREE.Group();
  const body = new THREE.Group();
  root.add(body);
  addContactShadow(root, 0.78, 0.52);

  const isHockey = sport === "hockey";
  const jerseyTex = makeJerseyTexture({
    base: isHockey ? "#13428c" : "#b91c1c",
    accent: isHockey ? "#0a1f44" : "#1e293b",
    trim: isHockey ? "#facc15" : "#f8fafc",
    stripeStyle: sport,
  });
  const padTex = makePadTexture(
    "#f8fafc",
    isHockey ? "#13428c" : "#b91c1c",
    isHockey ? "#facc15" : "#1e293b",
  );

  const jerseyMat = new THREE.MeshStandardMaterial({
    color: jerseyTex ? 0xffffff : (isHockey ? 0x13428c : 0xb91c1c),
    ...(jerseyTex ? { map: jerseyTex } : {}),
    roughness: 0.55,
    metalness: 0.05,
  });
  const sleeveMat = new THREE.MeshStandardMaterial({
    color: isHockey ? 0x13428c : 0xb91c1c,
    roughness: 0.55,
    metalness: 0.05,
  });
  const pantMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.62 });
  const padMat = new THREE.MeshStandardMaterial({
    color: padTex ? 0xffffff : 0xf8fafc,
    ...(padTex ? { map: padTex } : {}),
    roughness: 0.36,
    metalness: 0.04,
  });
  const padSideMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.45 });
  const skateMat = new THREE.MeshStandardMaterial({ color: 0x111827, roughness: 0.35, metalness: 0.18 });
  const bladeMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.15, metalness: 0.9 });
  const maskMat = new THREE.MeshPhysicalMaterial({
    color: 0xf8fafc,
    roughness: 0.16,
    metalness: 0.08,
    clearcoat: 0.9,
    clearcoatRoughness: 0.12,
  });
  const maskStripeMat = new THREE.MeshStandardMaterial({ color: isHockey ? 0x13428c : 0xb91c1c, roughness: 0.3 });
  const cageMat = new THREE.MeshStandardMaterial({ color: 0xd1d5db, roughness: 0.25, metalness: 0.85 });

  // Crouching butterfly/ready stance
  const pelvis = new THREE.Group();
  pelvis.position.set(0, 0.72, 0);
  body.add(pelvis);

  // Padded goalie breezers / pants
  const pants = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.28, 0.34), pantMat);
  pants.castShadow = true;
  pelvis.add(pants);

  // Contoured pro goalie leg pads + skates
  for (const s of [-1, 1]) {
    const legGroup = new THREE.Group();
    legGroup.position.set(s * 0.22, -0.05, 0.04);
    pelvis.add(legGroup);

    if (isHockey) {
      // Sculpted multi-segment curved NHL goalie pad (thigh rise + knee block + shin + boot channel)
      const thighRise = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.24, 0.14), padMat);
      thighRise.position.set(0, -0.06, 0.07);
      thighRise.rotation.x = 0.24;
      thighRise.rotation.y = -s * 0.14;
      thighRise.castShadow = true;

      const shinPad = new THREE.Mesh(new THREE.BoxGeometry(0.25, 0.44, 0.15), padMat);
      shinPad.position.set(s * 0.03, -0.35, 0.09);
      shinPad.rotation.x = -0.08;
      shinPad.rotation.y = -s * 0.14;
      shinPad.castShadow = true;

      const bootPad = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.13, 0.22), padSideMat);
      bootPad.position.set(s * 0.04, -0.59, 0.14);
      bootPad.rotation.y = -s * 0.14;

      const innerRoll = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.52, 10), padSideMat);
      innerRoll.position.set(-s * 0.10, -0.32, 0.04);
      legGroup.add(thighRise, shinPad, bootPad, innerRoll);
    } else {
      // Bandy goalie: sleek padded leg guards & pants (more agile, slightly slimmer than NHL butterfly pads)
      const thighPad = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.10, 0.30, 12), pantMat);
      thighPad.position.set(0, -0.14, 0.04);
      thighPad.rotation.x = -0.22;
      thighPad.castShadow = true;
      const shinPad = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.38, 0.13), padMat);
      shinPad.position.set(s * 0.02, -0.40, 0.07);
      shinPad.castShadow = true;
      legGroup.add(thighPad, shinPad);
    }

    // Skate boot + steel runner blade
    const skate = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.10, 0.28), skateMat);
    skate.position.set(s * 0.03, -0.61, 0.04);
    const blade = new THREE.Mesh(new THREE.BoxGeometry(0.015, 0.035, 0.30), bladeMat);
    blade.position.set(s * 0.03, -0.66, 0.04);
    legGroup.add(skate, blade);
  }

  // Broad padded chest protector & goalie jersey
  const upperBody = new THREE.Group();
  upperBody.position.set(0, 0.10, 0);
  upperBody.rotation.x = 0.24; // classic athletic goalie crouch
  pelvis.add(upperBody);

  const chestPts = [
    new THREE.Vector2(0.0, 0.0),
    new THREE.Vector2(0.24, 0.02),
    new THREE.Vector2(0.25, 0.18),
    new THREE.Vector2(0.30, 0.38),
    new THREE.Vector2(0.32, 0.50),
    new THREE.Vector2(0.26, 0.57),
    new THREE.Vector2(0.12, 0.60),
    new THREE.Vector2(0.0, 0.61),
  ];
  const chest = new THREE.Mesh(new THREE.LatheGeometry(chestPts, 20), jerseyMat);
  chest.scale.set(1.06, 1.0, 0.72);
  chest.castShadow = true;
  upperBody.add(chest);

  // Sculpted fiberglass goalie mask + metallic wire cage
  const headGroup = new THREE.Group();
  headGroup.position.set(0, 0.72, 0.05);
  headGroup.rotation.x = -0.22;
  upperBody.add(headGroup);

  const shell = new THREE.Mesh(new THREE.SphereGeometry(0.155, 20, 16), maskMat);
  shell.scale.set(0.92, 1.05, 1.12);
  shell.castShadow = true;
  const chin = new THREE.Mesh(new THREE.ConeGeometry(0.12, 0.16, 14), maskMat);
  chin.rotation.x = Math.PI * 0.78;
  chin.position.set(0, -0.09, 0.11);
  const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.05, 0.26), maskStripeMat);
  stripe.position.set(0, 0.135, -0.01);

  // Dark face cavity + metallic cage bars
  const faceVoid = new THREE.Mesh(
    new THREE.PlaneGeometry(0.16, 0.12),
    new THREE.MeshBasicMaterial({ color: 0x0b0f19 }),
  );
  faceVoid.position.set(0, -0.01, 0.155);
  headGroup.add(shell, chin, stripe, faceVoid);

  for (let i = -2; i <= 2; i++) {
    const vBar = new THREE.Mesh(new THREE.CylinderGeometry(0.004, 0.004, 0.125, 6), cageMat);
    vBar.position.set(i * 0.032, -0.01, 0.172 - Math.abs(i) * 0.006);
    headGroup.add(vBar);
  }
  for (let j = -1; j <= 1; j++) {
    const hBar = new THREE.Mesh(new THREE.CylinderGeometry(0.004, 0.004, 0.165, 6), cageMat);
    hBar.rotation.z = Math.PI / 2;
    hBar.position.set(0, -0.01 + j * 0.036, 0.172);
    headGroup.add(hBar);
  }

  // Left arm — Pro Catching Glove / Trapper (or Bandy catching glove)
  const leftArm = new THREE.Group();
  leftArm.position.set(-0.31, 0.46, 0.03);
  leftArm.rotation.z = -0.38;
  leftArm.rotation.x = -0.55;
  upperBody.add(leftArm);

  const lUpper = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.065, 0.28, 12), sleeveMat);
  lUpper.position.y = -0.14;
  lUpper.castShadow = true;
  const lFore = new THREE.Mesh(new THREE.CylinderGeometry(0.065, 0.055, 0.22, 12), sleeveMat);
  lFore.position.set(0, -0.32, 0.08);
  lFore.rotation.x = -0.7;
  leftArm.add(lUpper, lFore);

  // Pro trapper mitt / bandy catching glove
  const trapper = new THREE.Group();
  trapper.position.set(0, -0.42, 0.18);
  trapper.rotation.x = -0.4;
  const cuff = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.26, 0.08), padMat);
  cuff.castShadow = true;
  const pocket = new THREE.Mesh(new THREE.TorusGeometry(0.10, 0.025, 8, 16), maskStripeMat);
  pocket.position.set(-0.04, 0.05, 0.03);
  trapper.add(cuff, pocket);
  leftArm.add(trapper);

  // Right arm — Hockey: Pro Blocker + Curved Goalie Stick | Bandy: Matching Pro Catching Glove (no stick!)
  const rightArm = new THREE.Group();
  rightArm.position.set(0.31, 0.46, 0.03);
  rightArm.rotation.z = 0.36;
  rightArm.rotation.x = -0.52;
  upperBody.add(rightArm);

  const rUpper = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.065, 0.28, 12), sleeveMat);
  rUpper.position.y = -0.14;
  rUpper.castShadow = true;
  const rFore = new THREE.Mesh(new THREE.CylinderGeometry(0.065, 0.055, 0.22, 12), sleeveMat);
  rFore.position.set(0, -0.32, 0.08);
  rFore.rotation.x = -0.7;
  rightArm.add(rUpper, rFore);

  if (isHockey) {
    // Pro waffle blocker
    const blocker = new THREE.Mesh(new THREE.BoxGeometry(0.19, 0.30, 0.09), padMat);
    blocker.position.set(0.02, -0.42, 0.18);
    blocker.rotation.x = -0.3;
    blocker.castShadow = true;
    rightArm.add(blocker);

    // Curved pro goalie stick anchored cleanly from blocker hand down to ice across the five-hole
    const stickMat = new THREE.MeshStandardMaterial({ color: 0xd49b54, roughness: 0.38 });
    const tapeMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.72 });
    const stickGroup = new THREE.Group();
    stickGroup.position.set(0.38, 0.62, 0.34);
    const shaft = new THREE.Mesh(new THREE.BoxGeometry(0.034, 0.68, 0.024), stickMat);
    shaft.position.set(0.10, 0.18, -0.02);
    shaft.rotation.z = -0.26;
    const paddle = new THREE.Mesh(new THREE.BoxGeometry(0.095, 0.58, 0.026), stickMat);
    paddle.position.set(-0.08, -0.32, 0.02);
    paddle.rotation.z = -0.36;
    paddle.castShadow = true;
    const blade = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.095, 0.024), tapeMat);
    blade.position.set(-0.34, -0.57, 0.04);
    blade.castShadow = true;
    stickGroup.add(shaft, paddle, blade);
    body.add(stickGroup);
  } else {
    // Authentic Bandy second catching glove
    const rGlove = new THREE.Group();
    rGlove.position.set(0, -0.42, 0.18);
    rGlove.rotation.x = -0.4;
    const rCuff = new THREE.Mesh(new THREE.BoxGeometry(0.21, 0.25, 0.08), padMat);
    rCuff.castShadow = true;
    const rPocket = new THREE.Mesh(new THREE.TorusGeometry(0.095, 0.024, 8, 16), maskStripeMat);
    rPocket.position.set(0.04, 0.05, 0.03);
    rGlove.add(rCuff, rPocket);
    rightArm.add(rGlove);
  }

  return {
    group: root,
    update(_dt: number, state: GoalieAnimState) {
      const vel = THREE.MathUtils.clamp(state.moveVelX ?? 0, -4, 4);
      const diveAmt = THREE.MathUtils.clamp(state.diveAmount ?? 0, 0, 1);
      const diveDir = state.diveDir ?? 0;

      const bounce = Math.sin(state.clock * 4.8) * 0.018 * (1 - diveAmt);
      pelvis.position.y = 0.72 + bounce - diveAmt * 0.14;
      body.rotation.z = -vel * 0.035 - diveDir * diveAmt * 0.65;

      // Subtle active glove tracking
      leftArm.rotation.z = -0.38 + Math.sin(state.clock * 2.6) * 0.05 - diveAmt * 0.35;
      rightArm.rotation.z = 0.36 - Math.sin(state.clock * 2.6) * 0.05 + diveAmt * 0.35;
    },
  };
}

export function createProGoalie(sport: GoalieSport): ProGoalieHandle {
  if (sport === "football") return buildFootballGoalkeeper();
  return buildIceGoalkeeper(sport);
}

