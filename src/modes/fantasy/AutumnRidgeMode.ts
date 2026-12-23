import type { GameAudio } from "../../core/audio";
import type { ModeContext } from "../types";
import { FantasyCourseMode } from "./course/courseEngine";
import type { GolfHoleSpec } from "./course/courseTypes";

export const AUTUMN_RIDGE_HOLES: GolfHoleSpec[] = [
  {
    holeNumber: 1, par: 4, distanceM: 152,
    nameSv: "Höstsjön", nameEn: "Autumn Lake",
    tipSv: "Högt utslag ner mot den spegelblanka höstsjön till vänster — dogleg höger längs skogskanten mot höstkullen!",
    tipEn: "Elevated ridge tee plunging toward mirror-calm Autumn Lake on the left — sweeping dogleg right along the forest edge!",
    teePos: [0, 0], greenPos: [26, -148], greenRadius: 11.0, fairwayWidth: 20,
    waypoints: [[0, 0], [-4, -44], [10, -98], [26, -148]],
    teeElevation: 7.8, greenElevation: 2.2, hillAmplitude: 13, waterLevel: -0.5,
    terrainLayout: "ridge-drop", foliageLayout: "asymmetric-right",
    bunkers: [
      { x: 18, z: -124, rx: 7.4, rz: 5.0, rot: 0.24 },
      { x: 14, z: -154, rx: 5.4, rz: 3.8, rot: -0.18 },
    ],
    waterHazards: [
      { x: -30, z: -64, rx: 22, rz: 52, rot: 0.08, kind: "pond" },
    ],
    mounds: [
      { x: 28, z: -202, radius: 80, height: 24 },
      { x: -42, z: -172, radius: 52, height: 18 },
      { x: 76, z: -146, radius: 50, height: 18 },
    ],
    features: [],
  },
  {
    holeNumber: 2, par: 3, distanceM: 116,
    nameSv: "Lönndalen", nameEn: "Maple Hollow",
    tipSv: "Vacker par 3 ner i en gyllene lönndal med vit bunker framme till höger.",
    tipEn: "Scenic par 3 down into a golden maple hollow with a sculpted front-right bunker.",
    teePos: [0, 0], greenPos: [4, -116], greenRadius: 10.8, fairwayWidth: 18,
    waypoints: [[0, 0], [2, -58], [4, -116]],
    teeElevation: 6.4, greenElevation: 1.8, hillAmplitude: 13, waterLevel: -0.8,
    bunkers: [
      { x: 13, z: -108, rx: 5.0, rz: 4.2, rot: 0.18 },
      { x: -9, z: -120, rx: 4.6, rz: 3.8, rot: -0.14 },
    ],
    waterHazards: [
      { x: -22, z: -76, rx: 12, rz: 18, rot: 0.08, kind: "pond" },
    ],
    mounds: [
      { x: 4, z: -175, radius: 64, height: 24 },
    ],
    features: [],
  },
  {
    holeNumber: 3, par: 5, distanceM: 218,
    nameSv: "Gyllene Dalen", nameEn: "Golden Valley",
    tipSv: "Svepande par 5 genom höstskogen — två långa slag öppnar upp för en ren pitch in på greenen.",
    tipEn: "Sweeping par 5 through autumn woods — two strong shots set up a clean wedge into the green.",
    teePos: [0, 0], greenPos: [18, -218], greenRadius: 11.5, fairwayWidth: 23,
    waypoints: [[0, 0], [-8, -72], [4, -148], [18, -218]],
    teeElevation: 5.2, greenElevation: 3.4, hillAmplitude: 15, waterLevel: -1.0,
    bunkers: [
      { x: 6, z: -112, rx: 5.4, rz: 7.2, rot: 0.15 },
      { x: 8, z: -204, rx: 5.2, rz: 4.4, rot: -0.12 },
      { x: 28, z: -212, rx: 4.8, rz: 5.2, rot: 0.2 },
    ],
    waterHazards: [
      { x: -26, z: -166, rx: 14, rz: 24, rot: -0.12, kind: "pond" },
    ],
    mounds: [
      { x: 20, z: -272, radius: 70, height: 26 },
    ],
    features: [],
  },
  {
    holeNumber: 4, par: 4, distanceM: 158,
    nameSv: "Spegeldammen", nameEn: "Mirror Pond",
    tipSv: "Vatten längs hela högersidan — håll utslaget längs den vänstra skogskanten.",
    tipEn: "Water lines the right side — keep your tee shot hugging the left woodland edge.",
    teePos: [0, 0], greenPos: [-12, -158], greenRadius: 10.8, fairwayWidth: 20,
    waypoints: [[0, 0], [-6, -54], [-10, -108], [-12, -158]],
    teeElevation: 4.0, greenElevation: 2.0, hillAmplitude: 12, waterLevel: -0.6,
    bunkers: [
      { x: -21, z: -148, rx: 5.2, rz: 4.4, rot: -0.2 },
    ],
    waterHazards: [
      { x: 22, z: -86, rx: 18, rz: 46, rot: -0.08, kind: "pond" },
    ],
    mounds: [
      { x: -16, z: -215, radius: 68, height: 25 },
    ],
    features: [],
  },
  {
    holeNumber: 5, par: 4, distanceM: 164,
    nameSv: "Ekhöjden", nameEn: "Oak Crest",
    tipSv: "Svag uppförsbacke mot en upphöjd green — ta en klubba extra på inspelet!",
    tipEn: "Gentle climb toward an elevated green — take one extra club on your approach!",
    teePos: [0, 0], greenPos: [8, -164], greenRadius: 11.2, fairwayWidth: 21,
    waypoints: [[0, 0], [3, -58], [6, -112], [8, -164]],
    teeElevation: 2.6, greenElevation: 6.2, hillAmplitude: 14, waterLevel: -1.2,
    bunkers: [
      { x: -4, z: -150, rx: 5.6, rz: 4.6, rot: -0.15 },
      { x: 18, z: -158, rx: 4.8, rz: 5.4, rot: 0.16 },
    ],
    waterHazards: [],
    mounds: [
      { x: 10, z: -222, radius: 72, height: 28 },
    ],
    features: [],
  },
  {
    holeNumber: 6, par: 3, distanceM: 124,
    nameSv: "Bäckravinen", nameEn: "Creek Ravine",
    tipSv: "Slå rent över den lugna höstbäcken in mot en bred, välkomnande green.",
    tipEn: "Carry the quiet autumn creek cleanly onto a wide, welcoming green.",
    teePos: [0, 0], greenPos: [-4, -124], greenRadius: 11.4, fairwayWidth: 19,
    waypoints: [[0, 0], [-2, -62], [-4, -124]],
    teeElevation: 5.0, greenElevation: 2.6, hillAmplitude: 12, waterLevel: -0.6,
    bunkers: [
      { x: 8, z: -120, rx: 5.0, rz: 4.4, rot: 0.18 },
    ],
    waterHazards: [
      { x: -2, z: -74, rx: 32, rz: 11, rot: 0.06, kind: "stream" },
    ],
    hasBridge: true,
    bridgePos: [8, -74],
    mounds: [
      { x: -6, z: -182, radius: 66, height: 24 },
    ],
    features: [],
  },
  {
    holeNumber: 7, par: 4, distanceM: 152,
    nameSv: "Rönnbacken", nameEn: "Rowan Ridge",
    tipSv: "Klassisk dogleg höger — placera utslaget mitt i böjen för fritt inspel.",
    tipEn: "Classic dogleg right — place your drive in the corner for an open approach.",
    teePos: [0, 0], greenPos: [26, -152], greenRadius: 10.8, fairwayWidth: 21,
    waypoints: [[0, 0], [0, -56], [10, -106], [26, -152]],
    teeElevation: 4.4, greenElevation: 3.2, hillAmplitude: 14, waterLevel: -1.0,
    bunkers: [
      { x: 16, z: -96, rx: 5.2, rz: 6.4, rot: 0.25 },
      { x: 17, z: -146, rx: 4.8, rz: 4.2, rot: -0.18 },
    ],
    waterHazards: [],
    mounds: [
      { x: 34, z: -206, radius: 68, height: 25 },
    ],
    features: [],
  },
  {
    holeNumber: 8, par: 5, distanceM: 226,
    nameSv: "Höstallén", nameEn: "Autumn Promenade",
    tipSv: "Lång vacker parkbana kantad av gyllene fescue och brinnande höstlöv.",
    tipEn: "Long parkland par 5 framed by golden fescue and fiery autumn canopies.",
    teePos: [0, 0], greenPos: [-16, -226], greenRadius: 11.6, fairwayWidth: 23,
    waypoints: [[0, 0], [4, -76], [-6, -152], [-16, -226]],
    teeElevation: 4.8, greenElevation: 2.8, hillAmplitude: 15, waterLevel: -0.8,
    bunkers: [
      { x: -12, z: -116, rx: 5.0, rz: 7.4, rot: -0.12 },
      { x: -4, z: -214, rx: 5.4, rz: 4.6, rot: 0.16 },
    ],
    waterHazards: [
      { x: -34, z: -196, rx: 14, rz: 24, rot: 0.1, kind: "pond" },
    ],
    mounds: [
      { x: -20, z: -280, radius: 74, height: 27 },
    ],
    features: [],
  },
  {
    holeNumber: 9, par: 4, distanceM: 168,
    nameSv: "Klubbhusviken", nameEn: "Clubhouse Cove",
    tipSv: "Avsluta första nio med ett säkert inspel förbi viken till höger om greenen.",
    tipEn: "Close the front nine with a composed approach past the cove guarding the right side.",
    teePos: [0, 0], greenPos: [-8, -168], greenRadius: 11.2, fairwayWidth: 20,
    waypoints: [[0, 0], [-2, -58], [-6, -116], [-8, -168]],
    teeElevation: 4.2, greenElevation: 2.4, hillAmplitude: 13, waterLevel: -0.6,
    bunkers: [
      { x: -18, z: -158, rx: 5.0, rz: 4.8, rot: -0.18 },
    ],
    waterHazards: [
      { x: 18, z: -146, rx: 16, rz: 26, rot: -0.12, kind: "bay" },
    ],
    mounds: [
      { x: -10, z: -224, radius: 70, height: 25 },
    ],
    features: [],
  },
  {
    holeNumber: 10, par: 4, distanceM: 162,
    nameSv: "Björkskogen", nameEn: "Birch Woodland",
    tipSv: "Smalare skogskorridor med guldgula björkar — precision slår rå styrka!",
    tipEn: "Tighter woodland corridor lined with golden birches — accuracy beats raw power!",
    teePos: [0, 0], greenPos: [10, -162], greenRadius: 10.6, fairwayWidth: 19,
    waypoints: [[0, 0], [4, -56], [8, -110], [10, -162]],
    teeElevation: 4.6, greenElevation: 3.4, hillAmplitude: 14, waterLevel: -1.0,
    bunkers: [
      { x: -2, z: -152, rx: 5.2, rz: 4.4, rot: -0.14 },
      { x: 20, z: -158, rx: 4.6, rz: 4.8, rot: 0.2 },
    ],
    waterHazards: [],
    mounds: [
      { x: 12, z: -218, radius: 68, height: 26 },
    ],
    features: [],
  },
  {
    holeNumber: 11, par: 4, distanceM: 154,
    nameSv: "Tvillingbunkern", nameEn: "Twin Bunkers",
    tipSv: "Två krämvita bunkers vaktar porten in till greenen — landa mjukt mellan dem.",
    tipEn: "Twin creamy-sand bunkers guard the entrance to the green — thread the needle between them.",
    teePos: [0, 0], greenPos: [-6, -154], greenRadius: 10.8, fairwayWidth: 20,
    waypoints: [[0, 0], [-2, -52], [-4, -104], [-6, -154]],
    teeElevation: 3.8, greenElevation: 3.0, hillAmplitude: 13, waterLevel: -1.0,
    bunkers: [
      { x: -16, z: -140, rx: 5.2, rz: 4.6, rot: -0.2 },
      { x: 5, z: -140, rx: 5.2, rz: 4.6, rot: 0.2 },
    ],
    waterHazards: [],
    mounds: [
      { x: -6, z: -210, radius: 68, height: 25 },
    ],
    features: [],
  },
  {
    holeNumber: 12, par: 3, distanceM: 118,
    nameSv: "Ö-greenen", nameEn: "Peninsula Green",
    tipSv: "Signatur-par 3 ut mot en halvö omgiven av spegelblankt höstvatten!",
    tipEn: "Signature par 3 out to a peninsula green wrapped in mirror-still autumn water!",
    teePos: [0, 0], greenPos: [0, -118], greenRadius: 11.2, fairwayWidth: 16,
    waypoints: [[0, 0], [0, -60], [0, -118]],
    teeElevation: 5.6, greenElevation: 1.6, hillAmplitude: 11, waterLevel: -0.5,
    bunkers: [
      { x: -10, z: -124, rx: 4.4, rz: 3.6, rot: -0.15 },
    ],
    waterHazards: [
      { x: -24, z: -98, rx: 18, rz: 34, rot: 0.05, kind: "pond" },
      { x: 24, z: -98, rx: 18, rz: 34, rot: -0.05, kind: "pond" },
    ],
    mounds: [
      { x: 0, z: -178, radius: 70, height: 28 },
    ],
    features: [],
  },
  {
    holeNumber: 13, par: 5, distanceM: 232,
    nameSv: "Kullarnas Rygg", nameEn: "Highland Spine",
    tipSv: "Storslagen par 5 längs en skogsklädd ås med vida vyer över höstlandskapet.",
    tipEn: "Grand par 5 along a wooded ridge with sweeping autumn vistas.",
    teePos: [0, 0], greenPos: [20, -232], greenRadius: 11.5, fairwayWidth: 23,
    waypoints: [[0, 0], [-6, -78], [8, -156], [20, -232]],
    teeElevation: 6.2, greenElevation: 4.4, hillAmplitude: 16, waterLevel: -1.0,
    bunkers: [
      { x: 10, z: -128, rx: 5.4, rz: 7.0, rot: 0.14 },
      { x: 10, z: -220, rx: 5.2, rz: 4.6, rot: -0.15 },
    ],
    waterHazards: [],
    mounds: [
      { x: 24, z: -286, radius: 74, height: 29 },
    ],
    features: [],
  },
  {
    holeNumber: 14, par: 4, distanceM: 166,
    nameSv: "Sävstranden", nameEn: "Fescue Shore",
    tipSv: "Gyllene fescue till höger och klar insjö till vänster — en riktig mästerskapsutmaning.",
    tipEn: "Golden fescue on the right and a clear lake on the left — a true championship test.",
    teePos: [0, 0], greenPos: [6, -166], greenRadius: 10.8, fairwayWidth: 20,
    waypoints: [[0, 0], [6, -56], [8, -112], [6, -166]],
    teeElevation: 3.8, greenElevation: 2.2, hillAmplitude: 12, waterLevel: -0.5,
    bunkers: [
      { x: 16, z: -154, rx: 5.0, rz: 4.6, rot: 0.18 },
    ],
    waterHazards: [
      { x: -22, z: -96, rx: 20, rz: 48, rot: 0.08, kind: "pond" },
    ],
    mounds: [
      { x: 6, z: -222, radius: 70, height: 26 },
    ],
    features: [],
  },
  {
    holeNumber: 15, par: 4, distanceM: 150,
    nameSv: "Kastanjekröken", nameEn: "Chestnut Dogleg",
    tipSv: "Mjuk dogleg vänster runt en skogskulle — skär inte hörnet för snävt!",
    tipEn: "Gentle dogleg left around a wooded knoll — don't cut the corner too tightly!",
    teePos: [0, 0], greenPos: [-26, -150], greenRadius: 10.8, fairwayWidth: 21,
    waypoints: [[0, 0], [0, -54], [-10, -104], [-26, -150]],
    teeElevation: 4.4, greenElevation: 3.0, hillAmplitude: 14, waterLevel: -1.0,
    bunkers: [
      { x: -16, z: -94, rx: 5.2, rz: 6.2, rot: -0.24 },
      { x: -16, z: -146, rx: 4.8, rz: 4.2, rot: 0.16 },
    ],
    waterHazards: [],
    mounds: [
      { x: -34, z: -206, radius: 68, height: 26 },
    ],
    features: [],
  },
  {
    holeNumber: 16, par: 3, distanceM: 128,
    nameSv: "Dimsjön", nameEn: "Misty Lake",
    tipSv: "Tuff par 3 över sjökanten mot en upphöjd green med bunker bakom flaggan.",
    tipEn: "Demanding par 3 across the lake edge to a raised green backed by a bunker.",
    teePos: [0, 0], greenPos: [6, -128], greenRadius: 10.6, fairwayWidth: 18,
    waypoints: [[0, 0], [3, -64], [6, -128]],
    teeElevation: 5.4, greenElevation: 3.2, hillAmplitude: 12, waterLevel: -0.5,
    bunkers: [
      { x: 6, z: -139, rx: 5.8, rz: 3.8, rot: 0.05 },
    ],
    waterHazards: [
      { x: -16, z: -84, rx: 20, rz: 36, rot: 0.14, kind: "pond" },
    ],
    mounds: [
      { x: 8, z: -186, radius: 68, height: 25 },
    ],
    features: [],
  },
  {
    holeNumber: 17, par: 4, distanceM: 172,
    nameSv: "Mästarbacken", nameEn: "Championship Rise",
    tipSv: "Näst sista hålet kräver ett stadigt utslag uppför backen mot en välskyddad green.",
    tipEn: "The penultimate hole calls for a steady drive uphill toward a well-guarded green.",
    teePos: [0, 0], greenPos: [-8, -172], greenRadius: 11.0, fairwayWidth: 20,
    waypoints: [[0, 0], [-2, -60], [-6, -118], [-8, -172]],
    teeElevation: 2.8, greenElevation: 6.4, hillAmplitude: 15, waterLevel: -1.0,
    bunkers: [
      { x: 4, z: -158, rx: 5.4, rz: 4.8, rot: 0.18 },
      { x: -19, z: -166, rx: 4.8, rz: 5.0, rot: -0.16 },
    ],
    waterHazards: [],
    mounds: [
      { x: -10, z: -230, radius: 72, height: 28 },
    ],
    features: [],
  },
  {
    holeNumber: 18, par: 5, distanceM: 238,
    nameSv: "Höstparkens Final", nameEn: "Autumn Ridge Finale",
    tipSv: "Stor final med sjö till vänster och skogsklädd amfiteater runt 18:e green — avsluta med birdie!",
    tipEn: "Grand finale with the lake on the left and a wooded amphitheater around the 18th green — finish with birdie!",
    teePos: [0, 0], greenPos: [-10, -238], greenRadius: 12.0, fairwayWidth: 23,
    waypoints: [[0, 0], [8, -78], [2, -162], [-10, -238]],
    teeElevation: 4.8, greenElevation: 2.4, hillAmplitude: 14, waterLevel: -0.5,
    bunkers: [
      { x: 4, z: -222, rx: 6.0, rz: 4.8, rot: 0.14 },
      { x: -22, z: -234, rx: 5.2, rz: 4.6, rot: -0.18 },
    ],
    waterHazards: [
      { x: -28, z: -168, rx: 22, rz: 52, rot: 0.10, kind: "pond" },
    ],
    mounds: [
      { x: -12, z: -294, radius: 78, height: 30 },
    ],
    features: [],
  },
];

export class AutumnRidgeMode extends FantasyCourseMode {
  constructor(_audio: GameAudio, ctx: ModeContext) {
    super(ctx, {
      id: "autumn-ridge",
      aaaPreset: "countryside-golden",
      defaultVisualStyle: "realistic",
      hudTheme: {
        worldClass: "fantasy-autumn-ridge",
        badgeEmoji: "🍁",
        titleSv: "Höstparken",
        titleEn: "Autumn Ridge",
        accent: "#d97706",
        accentSoft: "rgba(217, 119, 6, 0.55)",
        bgTint: "rgba(18, 26, 20, 0.88)",
      },
      holes: AUTUMN_RIDGE_HOLES,
      ballColor: 0xfef3c7,
    });
  }
}
