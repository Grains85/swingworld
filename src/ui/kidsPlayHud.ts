// Shared Kids ("Barn") play HUD: one goal pill with an illustrated icon, one picture-progress
// pill top right, a reward burst that flies from the impact point into the progress, a pulsing
// target ring, and a tiny collapsed Ball Data icon. Only active for profile=kids on mini-games.
import { isKidsMode } from "../core/playerProfile";

type IconName =
  | "star" | "ball" | "flag" | "football" | "pin" | "dart" | "target" | "duck" | "bubble"
  | "horse" | "apple" | "brush" | "hurdle" | "gate" | "robot" | "zombie" | "sunflower"
  | "crystal" | "fox" | "boss" | "heart" | "trophy" | "shield";

const INK = "#10213d";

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

const SPECS: Record<string, ModeSpec> = {
  "goal-shots": { icon: "football", goal: "Gör mål!", progress: "football", slots: 5, ring: [0.5, 0.36, 150], praise: "MÅL!" },
  bowling: { icon: "pin", goal: "Fäll käglorna!", progress: "pin", slots: 5, ring: [0.5, 0.42, 150], praise: "STRIKE!" },
  dart: { icon: "dart", goal: "Träffa tavlan!", progress: "star", slots: 5, ring: [0.5, 0.53, 120], praise: "TRÄFF!" },
  bullseye: { icon: "target", goal: "Träffa tavlan!", progress: "star", slots: 5, ring: [0.5, 0.63, 170], praise: "TRÄFF!" },
  "duck-pond": { icon: "duck", goal: "Träffa en anka!", progress: "duck", slots: 5, praise: "TRÄFF!" },
  "bubble-shooter": { icon: "bubble", goal: "Matcha färger!", progress: "bubble", slots: 5, praise: "POPP!" },
  "mini-golf": { icon: "flag", goal: "Rulla i hålet!", progress: "flag", slots: 5, praise: "I HÅL!" },
  "driving-range": { icon: "star", goal: "Slå långt!", progress: "star", slots: 5, praise: "BRA SLAG!" },
  "horse-walk": { icon: "horse", goal: "Följ stigen!", progress: "star", slots: 5, praise: "BRA!" },
  pony: { icon: "heart", goal: "Slå ut bollen!", progress: "heart", slots: 5, ring: [0.5, 0.5, 150], praise: "BRA!" },
  "runt-hagen": { icon: "gate", goal: "Rid genom porten!", progress: "gate", slots: 5, ring: [0.5, 0.4, 170], praise: "BRA!" },
  knattecupen: { icon: "hurdle", goal: "Hoppa över!", progress: "hurdle", slots: 5, ring: [0.5, 0.45, 160], praise: "HOPP!" },
  hopptavling: { icon: "hurdle", goal: "Hoppa över!", progress: "trophy", slots: 5, ring: [0.5, 0.45, 160], praise: "HOPP!" },
  galopplopp: { icon: "trophy", goal: "Rid i mål!", progress: "star", slots: 5, praise: "BRA!" },
  guldapplejakt: { icon: "apple", goal: "Samla äpplen!", progress: "apple", slots: 5, praise: "ÄPPLE!" },
  ponnyspa: { icon: "brush", goal: "Pyssla om ponnyn!", progress: "heart", slots: 3, praise: "BRA!" },
  "boss-battle": { icon: "boss", goal: "Klock-Titanen", progress: "shield", slots: 5, ring: [0.5, 0.47, 190], praise: "SUPERTRÄFF!" },
  train: { icon: "robot", goal: "Träffa roboten!", progress: "robot", slots: 5, ring: [0.5, 0.5, 200], praise: "TRÄFF!" },
  robotfaltet: { icon: "robot", goal: "Träffa robotarna!", progress: "robot", slots: 5, praise: "TRÄFF!" },
  zombietaget: { icon: "zombie", goal: "Väck zombierna!", progress: "zombie", slots: 5, praise: "TRÄFF!" },
  tradgardskriget: { icon: "sunflower", goal: "Välj bana!", progress: "sunflower", slots: 5, praise: "TRÄFF!" },
  "garden-3d": { icon: "sunflower", goal: "Skydda trädgården!", progress: "shield", slots: 5, praise: "TRÄFF!" },
  "garden-adventure": { icon: "zombie", goal: "Skjutsa hem zombierna!", progress: "zombie", slots: 5, praise: "TRÄFF!" },
  "crystal-front": { icon: "crystal", goal: "Försvara kristallerna!", progress: "crystal", slots: 5, ring: [0.5, 0.5, 170], praise: "TRÄFF!" },
  "desert-marksman": { icon: "fox", goal: "Hitta räven!", progress: "fox", slots: 3, praise: "TRÄFF!" },
};

const RESULT_RE = /(träff|hit|mål|goal|strike|super|poäng|\+\d|snyggt|bra|hurra|i hål|hole|popp|perfekt|nära|miss|utanför|förbi|försök igen|apple|äpple|räddad|vann|vinst|klar)/i;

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
  private lastImpact = { x: window.innerWidth * 0.5, y: window.innerHeight * 0.62 };
  private shotPending = 0;
  private lastShotAt = 0;
  private seenTexts = new Map<Element, string>();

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

    // Remember where the player aimed: Shift+click plays the shot there (unchanged), plain click aims.
    window.addEventListener("pointerdown", (e) => {
      const t = e.target as HTMLElement | null;
      if (t && t.closest && t.closest("button, .kph-prog, .kph-mg, a, input")) return;
      this.lastImpact = { x: e.clientX, y: e.clientY };
      if (e.shiftKey) this.noteShot();
    }, true);
    window.addEventListener("keydown", (e) => {
      if (e.code === "Space") this.noteShot();
    }, true);

    const mo = new MutationObserver((records) => this.onMutations(records));
    mo.observe(document.body, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ["class"] });
    window.setInterval(() => this.tick(), 250);
    this.tick();
  }

  private spec(): ModeSpec {
    return SPECS[this.mode] ?? { icon: "star", goal: "Slå bollen!", progress: "star", slots: 5, praise: "BRA!" };
  }

  private noteShot(): void {
    if (!active()) return;
    const now = performance.now();
    if (now - this.lastShotAt < 1500) return;
    this.lastShotAt = now;
    this.shotPending = now;
    // Fallback celebration if the game shows no result text of its own.
    window.setTimeout(() => {
      if (this.shotPending && performance.now() - this.shotPending >= 2300) {
        this.shotPending = 0;
        this.celebrate(this.spec().praise, true);
      }
    }, 2400);
  }

  private onMutations(records: MutationRecord[]): void {
    if (!active()) return;
    for (const r of records) {
      const el = (r.target.nodeType === 1 ? r.target : r.target.parentElement) as HTMLElement | null;
      if (!el || this.root.contains(el)) continue;
      const holder = el.closest<HTMLElement>("[class*='call'], [class*='banner'], [class*='toast'], [class*='result'], .hint, .ja-deed, .pony-play-hint, .mg-call");
      if (!holder) continue;
      const cs = getComputedStyle(holder);
      if (cs.display === "none" || cs.visibility === "hidden") continue;
      const txt = (holder.textContent ?? "").trim();
      if (!txt || this.seenTexts.get(holder) === txt) continue;
      this.seenTexts.set(holder, txt);
      if (RESULT_RE.test(txt) && performance.now() - this.lastShotAt < 9000) {
        this.shotPending = 0;
        const miss = /(miss|utanför|förbi|försök igen)/i.test(txt);
        this.celebrate(miss ? "NÄRA!" : this.praiseFrom(txt), !miss);
      }
    }
  }

  private praiseFrom(txt: string): string {
    if (/super/i.test(txt)) return "SUPERTRÄFF!";
    if (/strike/i.test(txt)) return "STRIKE!";
    if (/mål|goal/i.test(txt)) return "MÅL!";
    if (/hål|hole/i.test(txt)) return "I HÅL!";
    return this.spec().praise;
  }

  private celebrate(word: string, good: boolean): void {
    if (!active()) return;
    const spec = this.spec();
    const W = window.innerWidth, H = window.innerHeight;
    const sx = Math.max(80, Math.min(W - 80, this.lastImpact.x));
    const sy = Math.max(160, Math.min(H - 80, this.lastImpact.y));
    const burst = document.createElement("div");
    burst.className = "kph-burst" + (good ? "" : " near");
    burst.style.left = sx + "px";
    burst.style.top = sy + "px";
    let rays = "";
    for (let i = 0; i < 12; i++) rays += '<i style="transform:rotate(' + i * 30 + 'deg)"></i>';
    burst.innerHTML = '<div class="kph-rays">' + rays + '</div><div class="kph-burst-ico">' + svg(good ? spec.progress : "star") + '</div><div class="kph-burst-word">' + word + "</div>";
    this.fx.appendChild(burst);
    window.setTimeout(() => burst.remove(), 1900);

    if (good) {
      this.filled = Math.min(spec.slots, this.filled + 1);
      const pr = this.progEl.getBoundingClientRect();
      const tx = pr.left + pr.width / 2, ty = pr.top + pr.height / 2;
      for (let i = 0; i < 5; i++) {
        const s = document.createElement("div");
        s.className = "kph-fly";
        s.innerHTML = svg(i % 2 ? "star" : spec.progress);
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
      window.setTimeout(() => { this.renderProgress(); this.progEl.classList.remove("pop"); void this.progEl.offsetWidth; this.progEl.classList.add("pop"); }, 1400);
    }
  }

  private renderProgress(): void {
    const spec = this.spec();
    let html = "";
    for (let i = 0; i < spec.slots; i++) html += '<span class="kph-slot' + (i < this.filled ? " on" : "") + '">' + svg(spec.progress, i < this.filled) + "</span>";
    this.progEl.innerHTML = html;
  }

  private readGoal(): string {
    const cands = Array.from(document.querySelectorAll<HTMLElement>(".hint, .pony-play-hint, .dr-kids-goal, .ja-deed strong, .duck-goal"));
    for (const el of cands) {
      const txt = (el.textContent ?? "").trim();
      if (!txt) continue;
      const cs = getComputedStyle(el);
      if (cs.display === "none") continue;
      if (RESULT_RE.test(txt) && !/!\s*$/.test(txt.replace(/[\p{Emoji}\s]+$/u, "!"))) continue;
      if (RESULT_RE.test(txt) && /(träff|\+|strike|mål!)/i.test(txt)) continue;
      return txt;
    }
    return "";
  }

  private tick(): void {
    const on = active();
    this.root.classList.toggle("on", on);
    document.body.classList.toggle("kph-on", on);
    if (!on) return;
    const mode = document.body.dataset.mode ?? "";
    if (mode !== this.mode) {
      this.mode = mode;
      this.filled = 0;
      this.seenTexts.clear();
      this.goalIcon.innerHTML = svg(this.spec().icon);
      this.renderProgress();
      const ring = this.spec().ring;
      this.ring.style.display = ring ? "block" : "none";
      if (ring) {
        this.ring.style.left = ring[0] * 100 + "%";
        this.ring.style.top = ring[1] * 100 + "%";
        this.ring.style.width = ring[2] + "px";
        this.ring.style.height = ring[2] + "px";
      }
      this.buildMiniGolfSwitch();
    }
    const live = this.readGoal();
    let goal = live && !/^(slå ut bollen|hit the ball out|slå nu|hit now)!?$/i.test(live.replace(/^[\p{Emoji_Presentation}\p{Extended_Pictographic}\s]+/u, "")) ? live : this.spec().goal;
    goal = goal.replace(/\s*\d+\s*\/\s*\d+\s*$/, "").trim();
    if (goal !== this.goalText.textContent) this.goalText.textContent = goal;
    // Ball data: a shot fills the stats panel; keep it collapsed behind the tiny icon.
    const stats = document.querySelector("[data-shot-stats]");
    if (stats && !stats.classList.contains("hidden") && stats.children.length) this.bdBtn.classList.add("has");
    if (this.mode === "mini-golf") this.syncMiniGolfSwitch();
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
