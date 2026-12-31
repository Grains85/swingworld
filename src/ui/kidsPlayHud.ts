// Shared Kids ("Barn") play HUD: one goal pill with an illustrated icon, one picture-progress
// pill top right, a reward burst that flies from the impact point into the progress, a pulsing
// target ring, and a tiny collapsed Ball Data icon. Only active for profile=kids on mini-games.
import { isKidsMode } from "../core/playerProfile";
import { KIDS_ROUND_EVENT, KIDS_RESULT_EVENT, kidsRewardFor, kidsTargetNow, type KidsResultDetail } from "./kidsResult";

type IconName =
  | "star" | "ball" | "flag" | "football" | "pin" | "dart" | "target" | "duck" | "bubble"
  | "horse" | "apple" | "brush" | "hurdle" | "gate" | "robot" | "zombie" | "sunflower"
  | "crystal" | "fox" | "boss" | "heart" | "trophy" | "shield";

const INK = "#10213d";

// Progress slots: solid shapes. Filled = full colour with a white outline; empty = same shape in navy with a clear light outline.
function slotSvg(name: IconName, on: boolean): string {
  const style = on
    ? "<style>.s *{stroke:#fff!important;stroke-width:4.5px!important;opacity:1!important}</style>"
    : "<style>.s *{fill:#10213d!important;stroke:#d7ecff!important;stroke-width:4.5px!important;opacity:1!important}</style>";
  const base = svg(name, true).replace("<svg ", '<svg class="s" ');
  const k = base.indexOf(">") + 1;
  return base.slice(0, k) + style + base.slice(k);
}


function svg(name: IconName, filled = true): string {
  const f = filled ? "#ffc928" : "#ffffff";
  const o = filled ? 1 : 0.55;
  const stroke = filled ? INK : "#5b6b86";
  const star = '<path d="M32 4l8.2 17.2 18.8 2.4-13.8 13 3.6 18.6L32 46.2 15.2 55.2l3.6-18.6-13.8-13 18.8-2.4z" fill="' + f + '" stroke="' + stroke + '" stroke-width="4" stroke-linejoin="round" opacity="' + o + '"/>';
  const wrap = (body: string) => '<svg viewBox="0 0 64 64" width="100%" height="100%" aria-hidden="true">' + body + "</svg>";
  switch (name) {
    case "star": return wrap(star);
    case "ball": return wrap('<circle cx="32" cy="32" r="26" fill="#fff" stroke="' + INK + '" stroke-width="4" opacity="' + o + '"/><circle cx="24" cy="26" r="3" fill="#c9d3e0"/><circle cx="36" cy="22" r="3" fill="#c9d3e0"/><circle cx="40" cy="34" r="3" fill="#c9d3e0"/><circle cx="28" cy="40" r="3" fill="#c9d3e0"/>');
    case "flag": return wrap('<path d="M18 58V8" stroke="' + INK + '" stroke-width="5" stroke-linecap="round"/><path d="M20 9h32l-8 11 8 11H20z" fill="' + (filled ? "#ff4d5e" : "#fff") + '" stroke="' + stroke + '" stroke-width="3" stroke-linejoin="round" opacity="' + o + '"/>');
    case "football": return wrap('<circle cx="32" cy="32" r="26" fill="#fff" stroke="' + INK + '" stroke-width="4" opacity="' + o + '"/><path d="M32 18l12 9-4.5 14h-15L20 27z" fill="' + INK + '"/><path d="M32 6v12M6 26l14 1M58 26l-14 1M17 55l7.5-14M47 55l-7.5-14" stroke="' + INK + '" stroke-width="3.5"/>');
    case "pin": return wrap('<path d="M32 4c7 0 10 6 9 12-1 5-5 7-5 12 0 6 7 10 7 20 0 8-5 12-11 12s-11-4-11-12c0-10 7-14 7-20 0-5-4-7-5-12-1-6 2-12 9-12z" fill="#fff" stroke="' + INK + '" stroke-width="4" opacity="' + o + '"/><path d="M25 20h14M24 26h16" stroke="#ff3b4e" stroke-width="4"/>');
    case "dart": return wrap('<path d="M8 56l20-20" stroke="#8a5a2b" stroke-width="6" stroke-linecap="round"/><path d="M26 40l8-22 6 6-4 10z" fill="#ff4d5e" stroke="' + INK + '" stroke-width="3" stroke-linejoin="round"/><path d="M40 26l14-18-4 16z" fill="#2f7cf6" stroke="' + INK + '" stroke-width="3" stroke-linejoin="round"/><circle cx="50" cy="12" r="5" fill="#ffc928" stroke="' + INK + '" stroke-width="3"/>');
    case "target": return wrap('<circle cx="32" cy="32" r="27" fill="#fff" stroke="' + INK + '" stroke-width="4"/><circle cx="32" cy="32" r="19" fill="#2f7cf6"/><circle cx="32" cy="32" r="11" fill="#fff"/><circle cx="32" cy="32" r="5" fill="#ff3b4e"/>');
    case "duck": return wrap('<ellipse cx="30" cy="40" rx="22" ry="14" fill="' + (filled ? "#ffd83d" : "#fff") + '" stroke="' + stroke + '" stroke-width="4" opacity="' + o + '"/><circle cx="44" cy="22" r="11" fill="' + (filled ? "#ffd83d" : "#fff") + '" stroke="' + stroke + '" stroke-width="4" opacity="' + o + '"/><path d="M54 22l9 3-9 4z" fill="#ff8a1f" stroke="' + INK + '" stroke-width="2"/><circle cx="46" cy="19" r="2.5" fill="' + INK + '"/><path d="M20 38c6 6 16 6 22 0" stroke="#e0a800" stroke-width="3" fill="none"/>');
    case "bubble": return wrap('<circle cx="32" cy="32" r="25" fill="' + (filled ? "#7fd4ff" : "#fff") + '" stroke="' + stroke + '" stroke-width="4" opacity="' + o + '"/><ellipse cx="23" cy="22" rx="6" ry="4" fill="#fff" transform="rotate(-30 23 22)"/>');
    case "horse": return wrap('<path d="M14 58c0-16 4-26 14-30l-4-12 8 4 4-10 6 10c10 2 14 10 12 20l-4 18" fill="' + (filled ? "#c98a4b" : "#fff") + '" stroke="' + stroke + '" stroke-width="4" stroke-linejoin="round" opacity="' + o + '"/><circle cx="40" cy="28" r="2.5" fill="' + INK + '"/>');
    case "apple": return wrap('<path d="M32 18c-6-8-22-6-22 10 0 16 10 30 22 30s22-14 22-30c0-16-16-18-22-10z" fill="' + (filled ? "#ffcc33" : "#fff") + '" stroke="' + stroke + '" stroke-width="4" opacity="' + o + '"/><path d="M32 18c0-8 4-12 10-13" stroke="#7a4a1d" stroke-width="4" fill="none" stroke-linecap="round"/><path d="M36 10c6-4 12-2 14 2-6 3-11 2-14-2z" fill="#3fbf4a" stroke="' + INK + '" stroke-width="2"/>');
    case "brush": return wrap('<rect x="26" y="4" width="12" height="26" rx="5" fill="#c98a4b" stroke="' + INK + '" stroke-width="3"/><rect x="16" y="28" width="32" height="12" rx="4" fill="#ff79b9" stroke="' + INK + '" stroke-width="3"/><path d="M18 40v16M26 40v18M34 40v18M42 40v16" stroke="#ffe0f0" stroke-width="4" stroke-linecap="round"/>');
    case "hurdle": return wrap('<path d="M14 58V14M50 58V14" stroke="' + INK + '" stroke-width="5" stroke-linecap="round"/><rect x="10" y="20" width="44" height="9" rx="3" fill="#ff4d5e" stroke="' + INK + '" stroke-width="3"/><rect x="10" y="34" width="44" height="9" rx="3" fill="#fff" stroke="' + INK + '" stroke-width="3"/>');
    case "gate": return wrap('<path d="M10 58V26a22 22 0 0 1 44 0v32" fill="none" stroke="' + (filled ? "#ffc928" : "#fff") + '" stroke-width="8" stroke-linecap="round" opacity="' + o + '"/><path d="M10 58V26a22 22 0 0 1 44 0v32" fill="none" stroke="' + stroke + '" stroke-width="2"/>');
    case "robot": return wrap('<rect x="12" y="16" width="40" height="34" rx="9" fill="' + (filled ? "#9fb3c8" : "#fff") + '" stroke="' + stroke + '" stroke-width="4" opacity="' + o + '"/><circle cx="24" cy="32" r="5" fill="#ff8a1f"/><circle cx="40" cy="32" r="5" fill="#ff8a1f"/><path d="M32 16V6" stroke="' + INK + '" stroke-width="4"/><circle cx="32" cy="5" r="3.5" fill="#ff3b4e"/>');
    case "zombie": return wrap('<circle cx="32" cy="32" r="25" fill="' + (filled ? "#8fd14f" : "#fff") + '" stroke="' + stroke + '" stroke-width="4" opacity="' + o + '"/><circle cx="23" cy="28" r="5" fill="#fff" stroke="' + INK + '" stroke-width="2"/><circle cx="41" cy="28" r="5" fill="#fff" stroke="' + INK + '" stroke-width="2"/><circle cx="24" cy="29" r="2" fill="' + INK + '"/><circle cx="40" cy="29" r="2" fill="' + INK + '"/><path d="M22 44h20v-5h-4v3h-4v-3h-4v3h-4v-3h-4z" fill="#fff" stroke="' + INK + '" stroke-width="2"/>');
    case "sunflower": { let p = ""; for (let i = 0; i < 10; i++) { const a = (i / 10) * Math.PI * 2; p += '<ellipse cx="' + (32 + Math.cos(a) * 17).toFixed(1) + '" cy="' + (32 + Math.sin(a) * 17).toFixed(1) + '" rx="8" ry="5" fill="#ffd83d" stroke="' + INK + '" stroke-width="2" transform="rotate(' + ((a * 180) / Math.PI).toFixed(1) + " " + (32 + Math.cos(a) * 17).toFixed(1) + " " + (32 + Math.sin(a) * 17).toFixed(1) + ')"/>'; } return wrap(p + '<circle cx="32" cy="32" r="11" fill="#8a5a2b" stroke="' + INK + '" stroke-width="3"/>'); }
    case "crystal": return wrap('<path d="M32 3l18 18-18 40L14 21z" fill="' + (filled ? "#c77dff" : "#fff") + '" stroke="' + stroke + '" stroke-width="4" stroke-linejoin="round" opacity="' + o + '"/><path d="M14 21h36M32 3v58M23 21l9 40 9-40" stroke="#fff" stroke-width="2.5" fill="none" opacity="0.8"/>');
    case "fox": return wrap('<path d="M8 8l14 12h20L56 8l-2 26c0 14-10 24-22 24S10 48 10 34z" fill="' + (filled ? "#ff8a1f" : "#fff") + '" stroke="' + stroke + '" stroke-width="4" stroke-linejoin="round" opacity="' + o + '"/><path d="M18 40c4 8 10 12 14 12s10-4 14-12c-6 2-10 3-14 3s-8-1-14-3z" fill="#fff"/><circle cx="24" cy="32" r="3" fill="' + INK + '"/><circle cx="40" cy="32" r="3" fill="' + INK + '"/><circle cx="32" cy="46" r="3" fill="' + INK + '"/>');
    case "boss": return wrap('<path d="M32 6a24 24 0 0 1 24 24v22H8V30A24 24 0 0 1 32 6z" fill="' + (filled ? "#7b8794" : "#fff") + '" stroke="' + stroke + '" stroke-width="4" opacity="' + o + '"/><circle cx="23" cy="32" r="6" fill="#ffd83d" stroke="' + INK + '" stroke-width="2"/><circle cx="41" cy="32" r="6" fill="#ffd83d" stroke="' + INK + '" stroke-width="2"/><path d="M20 44h24" stroke="' + INK + '" stroke-width="4"/>');
    case "heart": return wrap('<path d="M32 56S6 40 6 23A13 13 0 0 1 32 16a13 13 0 0 1 26 7c0 17-26 33-26 33z" fill="' + (filled ? "#ff5ca8" : "#fff") + '" stroke="' + stroke + '" stroke-width="4" stroke-linejoin="round" opacity="' + o + '"/>');
    case "trophy": return wrap('<path d="M18 8h28v14a14 14 0 0 1-28 0z" fill="' + (filled ? "#ffc928" : "#fff") + '" stroke="' + stroke + '" stroke-width="4" opacity="' + o + '"/><path d="M18 12H8c0 10 5 15 12 16M46 12h10c0 10-5 15-12 16" fill="none" stroke="' + stroke + '" stroke-width="4"/><path d="M32 36v10M20 56h24M24 46h16v10H24z" fill="#ffc928" stroke="' + stroke + '" stroke-width="3"/>');
    case "shield": return wrap('<path d="M32 4l24 8v18c0 14-10 24-24 30C18 54 8 44 8 30V12z" fill="' + (filled ? "#2f7cf6" : "#fff") + '" stroke="' + stroke + '" stroke-width="4" stroke-linejoin="round" opacity="' + o + '"/><path d="M22 32l7 7 14-15" fill="none" stroke="#fff" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"/>');
  }
  return wrap(star);
}

type ModeSpec = { icon: IconName; goal: string; progress: IconName; slots: number; ring?: [number, number, number]; praise: string };

// One table: game id -> goal icon, short Swedish goal (max 3 words), progress icon, progress count, target ring [x, y, px], praise.

/** Picture-only Garden instructions and progress. */
function pictureHud(mode: string): boolean {
  return mode === "garden-adventure" || mode === "robotfaltet" || mode === "crystal-front" || mode === "bullseye";
}
function toyFace(mode: string, on: boolean, target: boolean): string {
  const art = toyFaceArt(mode, target);
  if (target) return art;
  if (!on) return art.replace(/#(?:FF55C8|FFD0F2|C934AE|FFD438|FFFDF2)/gi, "#B9DFF5").replace(/#302052/gi, "#10213D");
  return art.replace(/#(?:FF55C8|FFD0F2|C934AE)/gi, "#FFD447").replace(/#FFFDF2/gi, "#FFD447") + '<circle cx="79" cy="78" r="18" fill="#168C45" stroke="#EEEEEE" stroke-width="4"/>' +
    '<path d="M70 78l6 6 12-13" fill="none" stroke="#EEEEEE" stroke-width="5.5" stroke-linecap="round" stroke-linejoin="round"/>';
}
function toyFaceArt(mode: string, target: boolean): string {
  const bull = target ? '<circle cx="50" cy="72" r="15" fill="#FFCB29" stroke="#302052" stroke-width="2.5"/><circle cx="50" cy="72" r="8" fill="#FFFDF2"/><circle cx="50" cy="72" r="3.5" fill="#F23B42"/>' : '';
  if (mode === "crystal-front") {
    const c = "#FF55C8";
    return '<path d="M50 5L79 32L68 83L50 95L32 83L21 32Z" fill="' + c + '" stroke="#FFFFFF" stroke-width="12" stroke-linejoin="round"/>' +
      '<path d="M50 5L79 32L68 83L50 95L32 83L21 32Z" fill="' + c + '" stroke="#302052" stroke-width="2.5" stroke-linejoin="round"/>' +
      '<path d="M21 32L50 23L79 32L50 43Z" fill="#FFD0F2"/><path d="M50 43V90" stroke="#C934AE" stroke-width="2"/>' +
      '<circle cx="41" cy="52" r="4" fill="#302052"/><circle cx="59" cy="52" r="4" fill="#302052"/>' +
      '<path d="M42 61Q50 69 58 61" fill="none" stroke="#302052" stroke-width="3.5" stroke-linecap="round"/>' + bull;
  }
  const c = "#FFD438";
  return '<path d="M50 10V23" stroke="#FFFFFF" stroke-width="8" stroke-linecap="round"/>' +
    '<rect x="13" y="21" width="74" height="70" rx="20" fill="' + c + '" stroke="#FFFFFF" stroke-width="12"/>' +
    '<rect x="13" y="21" width="74" height="70" rx="20" fill="' + c + '" stroke="#302052" stroke-width="2.5"/>' +
    '<circle cx="50" cy="11" r="7" fill="#F23B42" stroke="#FFFFFF" stroke-width="3"/>' +
    '<rect x="22" y="32" width="56" height="44" rx="13" fill="#FFFDF2"/>' +
    '<circle cx="37" cy="47" r="5.5" fill="#302052"/><circle cx="63" cy="47" r="5.5" fill="#302052"/>' +
    '<path d="M37 60Q50 72 63 60" fill="none" stroke="#302052" stroke-width="4" stroke-linecap="round"/>' + bull;
}
function gardenPicture(kind: "ball" | "arrow" | "zombie"): string {
  const open = '<svg viewBox="0 0 100 100" width="100%" height="100%" aria-hidden="true">';
  if (kind === "ball") return open +
    '<circle cx="50" cy="50" r="43" fill="#FFFFFF" stroke="#302052" stroke-width="4"/>' +
    '<circle cx="35" cy="33" r="5" fill="#DCE5E8"/><circle cx="55" cy="29" r="5" fill="#DCE5E8"/>' +
    '<circle cx="68" cy="45" r="5" fill="#DCE5E8"/><circle cx="47" cy="51" r="5" fill="#DCE5E8"/>' +
    '<circle cx="28" cy="57" r="5" fill="#DCE5E8"/><circle cx="60" cy="69" r="5" fill="#DCE5E8"/></svg>';
  if (kind === "arrow") return open +
    '<path d="M8 35H54V14L94 50L54 86V65H8Z" fill="#FFD438" stroke="#FFFFFF" stroke-width="7" stroke-linejoin="round"/>' +
    '<path d="M8 35H54V14L94 50L54 86V65H8Z" fill="none" stroke="#302052" stroke-width="3" stroke-linejoin="round"/></svg>';
  return open + gardenFace(true, true) + "</svg>";
}
function gardenFace(on: boolean, target = false): string {
  const face = on ? "#B5FA72" : "#83F0A2";
  return '<g transform="translate(7 7) scale(.86)">' +
    '<path d="M17 45C17 18 32 8 50 8S83 18 83 45V72C83 88 70 94 50 94S17 88 17 72Z" fill="' + face + '" stroke="#FFFFFF" stroke-width="17" stroke-linejoin="round"/>' +
    '<path d="M17 45C17 18 32 8 50 8S83 18 83 45V72C83 88 70 94 50 94S17 88 17 72Z" fill="none" stroke="#302052" stroke-width="2.5" stroke-linejoin="round"/>' +
    '<circle cx="36" cy="32" r="10" fill="#FFFFFF" stroke="#302052" stroke-width="3"/><circle cx="64" cy="32" r="10" fill="#FFFFFF" stroke="#302052" stroke-width="3"/>' +
    '<circle cx="37" cy="33" r="4.5" fill="#302052"/><circle cx="63" cy="33" r="4.5" fill="#302052"/>' +
    '<path d="M35 47Q50 59 65 47" fill="none" stroke="#302052" stroke-width="4" stroke-linecap="round"/>' +
    (target
      ? '<circle cx="50" cy="75" r="16" fill="#FFCB29" stroke="#302052" stroke-width="3"/><circle cx="50" cy="75" r="10" fill="#FFFDF2"/><circle cx="50" cy="75" r="5" fill="#F23B42"/>'
      : (on ? '<path d="M50 60l4.6 9.2 10.2 1.5-7.4 7.2 1.8 10.1L50 83.2 40.8 88l1.8-10.1-7.4-7.2 10.2-1.5Z" fill="#FFCB29" stroke="#302052" stroke-width="2.5" stroke-linejoin="round"/>'
            : '<circle cx="29" cy="45" r="6" fill="#FFB3C7"/><circle cx="71" cy="45" r="6" fill="#FFB3C7"/>')) +
    '</g>';
}

const SPECS: Record<string, ModeSpec> = {
  "goal-shots": { icon: "football", goal: "Gör mål!", progress: "football", slots: 5, ring: [0.5, 0.36, 290], praise: "MÅL!" },
  bowling: { icon: "pin", goal: "Fäll käglorna!", progress: "pin", slots: 5, ring: [0.5, 0.42, 280], praise: "STRIKE!" },
  dart: { icon: "dart", goal: "Träffa tavlan!", progress: "star", slots: 5, ring: [0.5, 0.53, 260], praise: "TRÄFF!" },
  bullseye: { icon: "target", goal: "Träffa mitten!", progress: "star", slots: 5, ring: [0.5, 0.63, 320], praise: "TRÄFF!" },
  "duck-pond": { icon: "duck", goal: "Träffa ankan!", progress: "duck", slots: 5, praise: "TRÄFF!" },
  "bubble-shooter": { icon: "bubble", goal: "Matcha färger!", progress: "bubble", slots: 5, praise: "POPP!" },
  "mini-golf": { icon: "flag", goal: "Rulla i hålet!", progress: "flag", slots: 5, praise: "I HÅL!" },
  "driving-range": { icon: "star", goal: "Slå långt!", progress: "star", slots: 5, praise: "BRA SLAG!" },
  "horse-walk": { icon: "horse", goal: "Följ stigen!", progress: "star", slots: 5, praise: "BRA!" },
  pony: { icon: "heart", goal: "Träffa ponnyn!", progress: "heart", slots: 5, ring: [0.5, 0.5, 280], praise: "BRA!" },
  "runt-hagen": { icon: "gate", goal: "Rid genom porten!", progress: "gate", slots: 5, ring: [0.5, 0.4, 300], praise: "BRA!" },
  knattecupen: { icon: "hurdle", goal: "Hoppa över hindret!", progress: "hurdle", slots: 5, ring: [0.5, 0.45, 290], praise: "HOPP!" },
  hopptavling: { icon: "hurdle", goal: "Hoppa över hindret!", progress: "trophy", slots: 5, ring: [0.5, 0.45, 290], praise: "HOPP!" },
  galopplopp: { icon: "trophy", goal: "Rid i mål!", progress: "star", slots: 5, praise: "BRA!" },
  guldapplejakt: { icon: "apple", goal: "Samla äpplena!", progress: "apple", slots: 5, praise: "ÄPPLE!" },
  ponnyspa: { icon: "brush", goal: "Pyssla om ponnyn!", progress: "heart", slots: 3, praise: "BRA!" },
  "boss-battle": { icon: "boss", goal: "Träffa bossen!", progress: "shield", slots: 5, ring: [0.5, 0.47, 320], praise: "SUPERTRÄFF!" },
  train: { icon: "robot", goal: "Träffa roboten!", progress: "robot", slots: 5, ring: [0.5, 0.5, 320], praise: "TRÄFF!" },
  robotfaltet: { icon: "robot", goal: "Träffa robotarna!", progress: "robot", slots: 5, ring: [0.5, 0.48, 200], praise: "TRÄFF!" },
  zombietaget: { icon: "zombie", goal: "Väck zombierna!", progress: "zombie", slots: 5, praise: "TRÄFF!" },
  tradgardskriget: { icon: "sunflower", goal: "Försvara trädgården!", progress: "sunflower", slots: 5, praise: "TRÄFF!" },
  "garden-3d": { icon: "sunflower", goal: "Skydda trädgården!", progress: "shield", slots: 5, praise: "TRÄFF!" },
  "garden-adventure": { icon: "zombie", goal: "Skjutsa hem zombierna!", progress: "zombie", slots: 5, ring: [0.5, 0.4, 260], praise: "TRÄFF!" },
  "crystal-front": { icon: "crystal", goal: "Försvara kristallerna!", progress: "crystal", slots: 5, ring: [0.5, 0.5, 300], praise: "TRÄFF!" },
  "desert-marksman": { icon: "fox", goal: "Hitta räven!", progress: "fox", slots: 3, praise: "TRÄFF!" },
};


function active(): boolean {
  const b = document.body;
  return !!b && isKidsMode() && b.dataset.profile === "kids" && b.dataset.modeKind === "minigame";
}

class KidsPlayHud {
  private root: HTMLElement;
  private goalIcon: HTMLElement;
  private goalText: HTMLElement;
  private progEl: HTMLElement;
  private fx: HTMLElement;
  private ring: HTMLElement;
  private bdBtn: HTMLButtonElement;
  private mgSwitch: HTMLElement;
  private mode = "";
  private filled = 0;
  private gardenRewardVersion = 0;
  private readonly menuPanel = document.createElement("div");
  private ringHiddenUntil = 0;
  private lastResultAt = -1e9;
  private lastOutcome = "";
  private readonly connection = document.createElement("div");
  private monitorWasConnected = false;
  private defaultBdIcon = "";
  private readonly ballDataIcon = '<svg viewBox="0 0 64 64" width="64%" height="64%" aria-hidden="true"><rect x="12" y="8" width="40" height="48" rx="7" fill="#fff" stroke="#10213d" stroke-width="3"/><path d="M21 21h22M21 31h22M21 41h12" stroke="#0865ce" stroke-width="5" stroke-linecap="round"/></svg>';
  private burstLog: { outcome: string; reward: boolean; word: string }[] = [];

  constructor() {
    this.root = document.createElement("div");
    this.root.id = "kph";
    this.root.setAttribute("aria-hidden", "false");
    this.root.innerHTML =
      '<div class="kph-goal"><span class="kph-goal-ico"></span><span class="kph-goal-txt"></span></div>' +
      '<div class="kph-prog"></div>' +
      '<div class="kph-mg"></div>' +
      '<div class="kph-ring"></div>' +
      '<div class="kph-fx"></div>' +
      '<button type="button" class="kph-bd" title="Slagdata" aria-label="Slagdata"><svg viewBox="0 0 64 64" width="60%" height="60%"><rect x="8" y="34" width="12" height="22" rx="3" fill="#fff"/><rect x="26" y="20" width="12" height="36" rx="3" fill="#ffd83d"/><rect x="44" y="8" width="12" height="48" rx="3" fill="#fff"/></svg></button>';
    const capsule = document.createElement("div");
    capsule.className = "kph-capsule";
    const goal = this.root.querySelector(".kph-goal")!;
    const progress = this.root.querySelector(".kph-prog")!;
    this.root.insertBefore(capsule, goal);
    capsule.append(goal, progress);
    this.connection.className = "kph-connection";
    this.connection.title = "Launch Monitor frånkopplad";
    this.connection.setAttribute("aria-label", "Launch Monitor frånkopplad");
    this.connection.style.display = "none";
    this.connection.innerHTML = '<svg viewBox="0 0 64 64" width="68%" height="68%" aria-hidden="true"><path d="M10 27a32 32 0 0 1 44 0M19 37a19 19 0 0 1 26 0M28 46a6 6 0 0 1 8 0" fill="none" stroke="#fff" stroke-width="6" stroke-linecap="round"/><path d="M13 12l39 41" stroke="#fff" stroke-width="6" stroke-linecap="round"/></svg>';
    this.root.appendChild(this.connection);
    document.body.appendChild(this.root);
    this.goalIcon = this.root.querySelector(".kph-goal-ico")!;
    this.goalText = this.root.querySelector(".kph-goal-txt")!;
    this.progEl = this.root.querySelector(".kph-prog")!;
    this.fx = this.root.querySelector(".kph-fx")!;
    this.ring = this.root.querySelector(".kph-ring")!;
    this.bdBtn = this.root.querySelector(".kph-bd")!;
    this.mgSwitch = this.root.querySelector(".kph-mg")!;

    this.bdBtn.addEventListener("click", (e) => {
      e.stopPropagation();
      document.body.classList.toggle("kids-balldata-open");
    });
    for (const t of ["pointerdown", "pointerup", "mousedown", "mouseup"]) this.bdBtn.addEventListener(t, (e) => e.stopPropagation());

    // Kids: Meny opens a small panel; Ball Data is available there instead of over the play field.
    const menu = this.menuPanel;
    menu.className = "kph-menu-backdrop";
    menu.style.display = "none";
    menu.innerHTML = '<div class="kph-menu" role="dialog" aria-modal="true" aria-label="Meny">' +
      '<div class="kph-menu-title">Meny</div>' +
      '<button type="button" data-kids-menu="resume">Fortsätt spela</button>' +
      '<button type="button" data-kids-menu="data">Visa balldata</button>' +
      '<button type="button" data-kids-menu="leave">Till banväljaren</button></div>';
    this.root.appendChild(menu);
    let leaving = false;
    const closeMenu = (): void => { menu.style.display = "none"; menu.setAttribute("aria-hidden", "true"); };
    window.addEventListener("click", (e) => {
      if (leaving || !active()) return;
      const button = e.target instanceof Element ? e.target.closest<HTMLButtonElement>(".topbar > button[data-back]") : null;
      if (!button) return;
      e.preventDefault(); e.stopImmediatePropagation();
      const data = menu.querySelector<HTMLButtonElement>('[data-kids-menu="data"]')!;
      data.textContent = document.body.classList.contains("kids-balldata-open") ? "Dölj balldata" : "Visa balldata";
      menu.style.display = "flex"; menu.setAttribute("aria-hidden", "false");
    }, true);
    for (const type of ["pointerdown", "pointerup", "mousedown", "mouseup", "touchstart", "touchend", "dblclick"]) {
      menu.addEventListener(type, (e) => { e.stopPropagation(); });
    }
    menu.addEventListener("click", (e) => {
      e.stopPropagation();
      const button = e.target instanceof Element ? e.target.closest<HTMLButtonElement>("[data-kids-menu]") : null;
      if (!button) { if (e.target === menu) closeMenu(); return; }
      const action = button.dataset.kidsMenu;
      closeMenu();
      if (action === "data") this.bdBtn.click();
      if (action === "leave") {
        leaving = true;
        try { document.querySelector<HTMLButtonElement>(".topbar > button[data-back]")?.click(); }
        finally { leaving = false; }
      }
    });
    window.addEventListener("keydown", (e) => {
      if (e.key === "Escape" && menu.style.display !== "none") {
        e.preventDefault(); e.stopImmediatePropagation(); closeMenu();
      }
    }, true);

    // Rewards come only from the game's real result event (see kidsResult.ts).
    window.addEventListener(KIDS_ROUND_EVENT, () => {
      this.filled = 0;
      if (this.mode) this.renderProgress();
    });
    window.addEventListener(KIDS_RESULT_EVENT, (e) => this.onResult((e as CustomEvent<KidsResultDetail>).detail));
    (window as unknown as { __kph?: unknown }).__kph = {
      filled: () => this.filled,
      bursts: () => this.burstLog.slice(),
    };
    window.setInterval(() => this.tick(), 250);
    const loop = () => { if (active()) this.placeRing(); requestAnimationFrame(loop); };
    requestAnimationFrame(loop);
    this.tick();
  }

  private spec(): ModeSpec {
    return SPECS[this.mode] ?? { icon: "star", goal: "Slå bollen!", progress: "star", slots: 5, praise: "BRA!" };
  }

  private onResult(d: KidsResultDetail | undefined): void {
    if (!active() || !d) return;
    const now = performance.now();
    // One shot can report once: ignore repeats of the same outcome within a short window (e.g. duplicate banners).
    if (now - this.lastResultAt < 900 && d.outcome === this.lastOutcome) return;
    this.lastResultAt = now;
    this.lastOutcome = d.outcome;
    const rule = kidsRewardFor(d.outcome);
    const word = rule.reward ? (d.word || rule.word || this.spec().praise) : "NÄRA!";
    this.burstLog.push({ outcome: d.outcome, reward: rule.reward, word });
    this.celebrate(word, rule.reward, d.x, d.y);
  }

  private celebrate(word: string, good: boolean, ix?: number, iy?: number): void {
    if (!active()) return;
    const spec = this.spec();
    const W = window.innerWidth, H = window.innerHeight;
    let sx = Math.max(80, Math.min(W - 80, ix ?? W * 0.5));
    let sy = Math.max(160, Math.min(H - 80, iy ?? H * 0.55));
    if (pictureHud(this.mode) && good) { sx = W * 0.50; sy = H * 0.33; }
    const burst = document.createElement("div");
    burst.className = "kph-burst" + (good ? "" : " near");
    burst.style.left = sx + "px";
    burst.style.top = sy + "px";
    let rays = "";
    for (let i = 0; i < 12; i++) rays += '<i style="transform:rotate(' + i * 30 + 'deg)"></i>';
    const garden = pictureHud(this.mode);
    const robots = false; // Robotfältet uses the shared picture HUD and reward
    if (garden) burst.classList.add("garden");
    if (robots) burst.classList.add("robots");
    let ico = svg(good ? spec.progress : "star");
    if (good && garden) {
      // same celebration component as Robotfältet: confetti, a glow behind the reward, one big reward and TRÄFF!
      let conf = "";
      const cols = ["#FF528F", "#FFD324", "#21D9D1", "#FFFFFF", "#FF8A3D", "#9B6BFF"];
      let seed = 167;
      const random = (): number => ((seed = (seed * 16807) % 2147483647) / 2147483647);
      const spots: [number, number][] = [];
      for (let tries = 0; tries < 5000 && spots.length < 28; tries++) {
        const side = spots.length % 2;
        const x = side === 0 ? .025 + random() * .245 : .730 + random() * .245;
        const y = .035 + random() * .93;
        if (x < .22 && y < .15) continue;
        if (Math.hypot((x - .50) * W, (y - .33) * H) < H * .23) continue;
        if (Math.abs(x - .76) * W < H * .14 && y > .29 && y < .61) continue;
        if (spots.some(([px, py]) => Math.hypot((px - x) * W, (py - y) * H) < H * .055)) continue;
        spots.push([x, y]);
      }
      spots.forEach(([fx, fy], i) => {
        const size = 2.6 + (i % 4) * 0.45;
        conf += '<b style="left:' + (fx * W - sx - size * H / 300).toFixed(2) + 'px;top:' + (fy * H - sy - size * H / 200).toFixed(2) +
          'px;width:' + (size * 0.66).toFixed(2) + 'vh;height:' + size.toFixed(2) + 'vh;background:' + cols[i % cols.length] +
          ';transform:rotate(' + ((i * 47) % 120 - 60) + 'deg)"></b>';
      });
      const pts: string[] = [];
      for (let k = 0; k < 10; k++) {
        const r = k % 2 === 0 ? 46 : 24.5;
        const a = -Math.PI / 2 + k * Math.PI / 5;
        pts.push((50 + Math.cos(a) * r).toFixed(2) + "," + (53 + Math.sin(a) * r).toFixed(2));
      }
      const p = pts.join(" ");
      // viewBox height 89.8 matches the visible star and its cream rim exactly
      const star = '<svg viewBox="5.1 3.3 89.8 89.8" width="100%" height="100%" aria-hidden="true" style="overflow:visible">' +
        '<defs><linearGradient id="kphR16iGold" x1="0" y1="0" x2=".25" y2="1"><stop offset="0" stop-color="#FFF36A"/><stop offset=".48" stop-color="#FFD936"/><stop offset="1" stop-color="#FFB51B"/></linearGradient></defs>' +
        '<polygon points="' + p + '" fill="#E99B0C" stroke="#E99B0C" stroke-width="7.2" stroke-linejoin="round" transform="translate(0,2)"/>' +
        '<polygon points="' + p + '" fill="url(#kphR16iGold)" stroke="#FFF9DE" stroke-width="6.4" stroke-linejoin="round" paint-order="stroke"/>' +
        '<path d="M45 24 L39 38 L25 40" fill="none" stroke="#FFFBE0" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round" opacity=".8"/>' +
        '<ellipse cx="42" cy="49" rx="3.2" ry="4.3" fill="#202044"/><ellipse cx="58" cy="49" rx="3.2" ry="4.3" fill="#202044"/>' +
        '<circle cx="43" cy="47.6" r="1.1" fill="#fff"/><circle cx="59" cy="47.6" r="1.1" fill="#fff"/>' +
        '<ellipse cx="35.5" cy="56" rx="3.6" ry="2.2" fill="#FF8290"/><ellipse cx="64.5" cy="56" rx="3.6" ry="2.2" fill="#FF8290"/>' +
        '<path d="M42 56 Q50 68 58 56 Z" fill="#202044" stroke="#202044" stroke-width="1.8" stroke-linejoin="round"/></svg>';
      const mini = (cls: string): string => '<span class="kph-reward-star ' + cls + '"><svg viewBox="0 0 100 100" width="100%" height="100%" aria-hidden="true" style="overflow:visible">' +
        '<polygon points="' + p + '" fill="#E8890E" stroke="#E8890E" stroke-width="12" stroke-linejoin="round" transform="translate(0,4)"/>' +
        '<polygon points="' + p + '" fill="url(#kphR16iGold)" stroke="#FFF9DE" stroke-width="10" stroke-linejoin="round" paint-order="stroke"/>' +
        '<path d="M45 24 L39 38 L25 40" fill="none" stroke="#FFFFFF" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/></svg></span>';
      ico = '<div class="kph-confetti garden">' + conf + '</div><div class="kph-star3d"><div class="kph-star-glow"></div>' + star + '</div>' +
        '<div class="kph-reward-stars">' + mini("a") + mini("b") + mini("c") + '</div>';
      for (const old of Array.from(this.root.querySelectorAll(".kph-dim"))) old.remove();
    }
    if (good && robots) {
      let conf = "";
      const cols = ["#ffd329", "#ff5fa2", "#2fd3c6", "#fff6bc", "#ff8a3d", "#b6f44c"];
      for (let i = 0; i < 64; i++) {
        const a = (i / 64) * Math.PI * 2, r = 120 + ((i * 53) % 330);
        conf += '<b style="left:' + Math.round(Math.cos(a) * r * 1.6) + 'px;top:' + Math.round(Math.sin(a) * r * 0.8) + 'px;background:' + cols[i % cols.length] + ';transform:rotate(' + (i * 47) + 'deg)"></b>';
      }
      const face = '<svg viewBox="0 0 100 100" width="100%" height="100%" aria-hidden="true"><circle cx="36" cy="42" r="6.5" fill="#17304D"/><circle cx="64" cy="42" r="6.5" fill="#17304D"/><circle cx="38" cy="40" r="2.2" fill="#fff"/><circle cx="66" cy="40" r="2.2" fill="#fff"/><ellipse cx="27" cy="54" rx="6" ry="3.6" fill="#FF8A6B" opacity=".85"/><ellipse cx="73" cy="54" rx="6" ry="3.6" fill="#FF8A6B" opacity=".85"/><path d="M32 55 Q50 74 68 55" fill="none" stroke="#17304D" stroke-width="5" stroke-linecap="round"/></svg>';
      ico = '<div class="kph-confetti robots">' + conf + '</div><div class="kph-medal kph-medal-face">' + face + '</div>';
    }
    burst.innerHTML = '<div class="kph-rays">' + rays + '</div><div class="kph-burst-ico">' + ico + '</div><div class="kph-burst-word">' + word + "</div>";
    if (good && (garden || robots)) {
      burst.classList.add("clean");
      burst.style.left = Math.round(garden ? sx : W * 0.5) + "px";
      burst.style.top = Math.round(garden ? sy : H * 0.62) + "px";
      this.ringHiddenUntil = performance.now() + 1900;
      // R15: the instruction pill steps aside during the celebration
      document.body.classList.add("kph-celebrating");
      window.setTimeout(() => document.body.classList.remove("kph-celebrating"), 2000);
      this.ring.style.display = "none";
    }
    if (good && robots) {
      for (const old of Array.from(this.root.querySelectorAll(".kph-dim"))) old.remove();
      const dim = document.createElement("div");
      dim.className = "kph-dim robots";
      this.root.insertBefore(dim, this.root.firstChild);
      window.setTimeout(() => dim.remove(), 2000);
    }
    if (garden && good) for (const old of Array.from(this.fx.querySelectorAll(".kph-burst.garden"))) old.remove();
    // confetti is positioned independently of the star
    if (garden && good) {
      const confEl = burst.querySelector(".kph-confetti.garden");
      if (confEl) burst.appendChild(confEl);
    }
    this.fx.appendChild(burst);
    window.setTimeout(() => burst.remove(), 1900);

    if (good) {
      this.filled = Math.min(spec.slots, this.filled + 1);
      const pr = this.progEl.getBoundingClientRect();
      const tx = pr.left + pr.width / 2, ty = pr.top + pr.height / 2;
      for (let i = 0; i < 5; i++) {
        const s = document.createElement("div");
        s.className = "kph-fly";
        if (garden || robots) continue;
        else s.innerHTML = svg(i % 2 ? "star" : spec.progress);
        s.style.left = sx + "px";
        s.style.top = sy + "px";
        this.fx.appendChild(s);
        const dx = (Math.random() - 0.5) * 220, dy = -80 - Math.random() * 120;
        const anim = s.animate([
          { transform: "translate(-50%,-50%) scale(0.2)", opacity: 0 },
          { transform: "translate(calc(-50% + " + dx + "px), calc(-50% + " + dy + "px)) scale(1.25)", opacity: 1, offset: 0.35 },
          { transform: "translate(calc(-50% + " + (tx - sx) + "px), calc(-50% + " + (ty - sy) + "px)) scale(0.6)", opacity: 1 },
        ], { duration: 1100, delay: 250 + i * 70, easing: "cubic-bezier(.3,.7,.4,1)", fill: "both" });
        anim.onfinish = () => s.remove();
        window.setTimeout(() => s.remove(), 2200);
      }
      let gardenFlight: HTMLElement | null = null;
      if (garden) {
        this.renderProgress();
        gardenFlight = this.progEl.children[this.filled - 1] as HTMLElement | undefined ?? null;
        const bigStar = burst.querySelector<HTMLElement>(".kph-star3d");
        if (gardenFlight && bigStar) {
          const slot = gardenFlight;
          slot.classList.remove("on");
          slot.innerHTML = '<svg viewBox="0 0 100 100" width="100%" height="100%" aria-hidden="true">' + (this.mode === "garden-adventure" ? gardenFace(false) : toyFace(this.mode, false, false)) + '</svg>';
          const dest = slot.getBoundingClientRect();
          const dx = dest.left + dest.width / 2 - sx;
          const dy = dest.top + dest.height / 2 - sy;
          const progressVersion = ++this.gardenRewardVersion;
          const anim = bigStar.animate([
            { transform: "translate(0px,0px) scale(1) rotate(0deg)", opacity: 1 },
            { transform: "translate(" + (W * .34 - sx).toFixed(1) + "px," + (H * .14 - sy).toFixed(1) + "px) scale(.42) rotate(12deg)", opacity: 1, offset: .38 },
            { transform: "translate(" + (W * .68 - sx).toFixed(1) + "px," + (H * .075 - sy).toFixed(1) + "px) scale(.28) rotate(6deg)", opacity: 1, offset: .72 },
            { transform: "translate(" + dx.toFixed(1) + "px," + dy.toFixed(1) + "px) scale(.16) rotate(0deg)", opacity: 1 }
          ], { duration: 620, delay: 1050, easing: "cubic-bezier(.45,.05,.35,1)", fill: "forwards" });
          const modeAtReward = this.mode;
          window.setTimeout(() => {
            if (this.mode !== modeAtReward) return;
            anim.cancel();
            bigStar.style.visibility = "hidden";
            this.renderProgress();
            if (progressVersion === this.gardenRewardVersion) {
              const current = this.progEl.children[this.filled - 1] as HTMLElement | undefined;
              current?.animate([{ transform: "scale(1)" }, { transform: "scale(1.35)" }, { transform: "scale(1)" }], { duration: 260 });
            }
          }, 1670);
        }
      }
      // the earned slot lights up straight away, inside the celebration
      if (!gardenFlight) this.renderProgress();
      this.progEl.classList.remove("pop"); void this.progEl.offsetWidth; this.progEl.classList.add("pop");
    }
  }

  private renderProgress(): void {
    const spec = this.spec();
    let html = "";
    for (let i = 0; i < spec.slots; i++) {
      const icon = pictureHud(this.mode)
        ? '<svg viewBox="0 0 100 100" width="100%" height="100%" aria-hidden="true">' + (this.mode === "garden-adventure" ? gardenFace(i < this.filled) : toyFace(this.mode, i < this.filled, false)) + '</svg>'
        : slotSvg(spec.progress, i < this.filled);
      html += '<span class="kph-slot' + (i < this.filled ? " on" : "") + '">' + icon + "</span>";
    }
    this.progEl.innerHTML = html;
  }

  private placeRing(): void {
    const ring = this.spec().ring;
    const special = pictureHud(this.mode);
    const hidden = special && performance.now() < this.ringHiddenUntil;
    const tgt = ring && !hidden ? kidsTargetNow() : null;
    this.ring.style.display = tgt ? "block" : "none";
    if (!tgt || !ring) return;
    const size = Math.max(ring[2], tgt.r ?? 0) * Math.min(1.25, Math.max(0.7, window.innerHeight / 1080));
    this.ring.style.left = tgt.x + "px";
    this.ring.style.top = tgt.y + "px";
    this.ring.style.width = size + "px";
    this.ring.style.height = size + "px";
  }

  private tick(): void {
    const on = active();
    this.root.classList.toggle("on", on);
    document.body.classList.toggle("kph-on", on);
    if (!on) { this.menuPanel.style.display = "none"; return; }
    const mode = document.body.dataset.mode ?? "";
    if (mode !== this.mode) {
      this.mode = mode;
      this.filled = 0;
      this.goalIcon.innerHTML = pictureHud(mode)
        ? '<span class="kph-pic-part">' + gardenPicture("ball") + '</span><span class="kph-pic-arrow">' + gardenPicture("arrow") + '</span><span class="kph-pic-part">' + (mode === "garden-adventure" ? gardenPicture("zombie") : '<svg viewBox="0 0 100 100" width="100%" height="100%" aria-hidden="true">' + toyFace(mode, true, true) + '</svg>') + "</span>"
        : svg(this.spec().icon);
      this.renderProgress();
      const ring = this.spec().ring;
      const tgt = ring ? kidsTargetNow() : null;
      // The ring only shows on the game's published target position (never at a fixed guess).
      this.ring.style.display = tgt ? "block" : "none";
      if (tgt && ring) {
        const size = Math.max(ring[2], tgt.r ?? 0) * Math.min(1.25, Math.max(0.7, window.innerHeight / 1080));
        this.ring.style.left = tgt.x + "px";
        this.ring.style.top = tgt.y + "px";
        this.ring.style.width = size + "px";
        this.ring.style.height = size + "px";
        this.ring.dataset.tx = String(Math.round(tgt.x));
        this.ring.dataset.ty = String(Math.round(tgt.y));
      }
      this.buildMiniGolfSwitch();
    }
    this.placeRing();
    let goal = this.spec().goal;
    goal = goal.replace(/\s*\d+\s*\/\s*\d+\s*$/, "").trim();
    if (goal !== this.goalText.textContent) this.goalText.textContent = goal;
    // Ball data: a shot fills the stats panel; keep it collapsed behind the tiny icon.
    const stats = document.querySelector("[data-shot-stats]");
    if (stats && !stats.classList.contains("hidden") && stats.children.length) this.bdBtn.classList.add("has");
    if (this.mode === "mini-golf") this.syncMiniGolfSwitch();
    // Ball Data stays available; the separate signal icon appears only when the launch monitor connection is lost
    const state = document.querySelector<HTMLElement>(".sim-status-btn")?.dataset.state ?? "";
    if (state === "connected") this.monitorWasConnected = true;
    const lost = state === "offline" || (this.monitorWasConnected && state !== "" && state !== "connected");
    this.connection.style.display = lost ? "inline-flex" : "none";
    const bd = this.bdBtn;
    const gardenIcon = pictureHud(this.mode);
    if (bd.dataset.garden !== String(gardenIcon)) {
      bd.dataset.garden = String(gardenIcon);
      if (!this.defaultBdIcon) this.defaultBdIcon = bd.innerHTML;
      bd.innerHTML = gardenIcon ? this.ballDataIcon : this.defaultBdIcon;
    }
  }

  private buildMiniGolfSwitch(): void {
    if (this.mode !== "mini-golf") { this.mgSwitch.innerHTML = ""; return; }
    this.mgSwitch.innerHTML =
      '<button type="button" data-kph-course="classic" title="Klassiska banan"><span class="kph-mg-ico">' + svg("flag") + '</span><span>Kvarnen</span></button>' +
      '<button type="button" data-kph-course="sunshine" title="Solskensparken"><span class="kph-mg-ico">' + svg("sunflower") + '</span><span>Solsken</span></button>' +
      '<button type="button" data-kph-score title="Poäng"><span class="kph-mg-ico">' + svg("trophy") + '</span><span>Poäng</span></button>';
    this.mgSwitch.querySelectorAll<HTMLButtonElement>("button").forEach((b) => {
      for (const t of ["pointerdown", "pointerup", "mousedown", "mouseup"]) b.addEventListener(t, (e) => e.stopPropagation());
      b.addEventListener("click", (e) => {
        e.stopPropagation();
        if (b.dataset.kphScore !== undefined) {
          document.body.classList.toggle("kph-mg-score");
          return;
        }
        const want = b.dataset.kphCourse;
        const tabs = Array.from(document.querySelectorAll<HTMLButtonElement>(".mg-courses button"));
        const idx = want === "sunshine" ? 1 : 0;
        const tab = tabs[idx];
        if (tab && !tab.classList.contains("now")) tab.click();
      });
    });
  }

  private syncMiniGolfSwitch(): void {
    const tabs = Array.from(document.querySelectorAll<HTMLButtonElement>(".mg-courses button"));
    const sun = tabs[1]?.classList.contains("now");
    this.mgSwitch.querySelector('[data-kph-course="classic"]')?.classList.toggle("now", !sun);
    this.mgSwitch.querySelector('[data-kph-course="sunshine"]')?.classList.toggle("now", !!sun);
  }
}

export function installKidsPlayHud(): void {
  if (typeof document === "undefined") return;
  const start = () => { if (!document.getElementById("kph")) new KidsPlayHud(); };
  if (document.body) start();
  else document.addEventListener("DOMContentLoaded", start, { once: true });
}
