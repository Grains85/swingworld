import { L } from "../i18n/index";
import {
  ASSIST_LEVELS,
  BOOST_STEPS,
  GRAVITY_PRESETS,
  getBallDynamics,
  setBallDynamics,
  type AssistLevel,
  type GravityPreset,
} from "../modes/fantasy/course/ballDynamics";
import {
  getCourseLookPreset,
  getGolfLaunchOptions,
  setCourseLookPreset,
  setGolfLaunchOptions,
  type CourseLookPreset,
  type GimmeDistanceM,
} from "../modes/fantasy/course/golfLaunchOptions";
import type { WindMode } from "../modes/fantasy/course/courseWind";
import {
  getRoundSetup,
  PLAYER_COLORS,
  playerAssistLevel,
  setRoundPlayer,
  setRoundSetup,
  STROKE_CAPS,
  TIMES_OF_DAY,
  type StrokeCap,
  type TimeOfDay,
} from "../modes/fantasy/course/roundSetup";
import { TEE_CHOICES, TEE_INFO, type TeeChoice } from "../modes/fantasy/course/courseTees";
import { courseTeeTotal, metresLabel, renderCourseLayoutHtml } from "./courseLayoutMap";
import { ensureSwingFocusStyle, NAME_PRESETS, SWING_FOCUS_CLASS, swingHintHtml } from "./swingFocus";

// ============================================================================
// Round Settings: the screen between choosing a course and playing it, after
// GSPro's. Three tabs - PLAYERS (how many, names, colour, adult / child and
// forgiveness level per player), MATCH (round, course and assistance in three
// cards) and HOLES (the layout of the course; pick the hole to start on).
// Every control writes straight to the shared settings the round reads.
// ============================================================================

export type RoundSettingsCallbacks = {
  onPlay: () => void;
  onClose: () => void;
  onRange?: () => void;
};

type Tab = "players" | "match" | "holes";

const LEVEL_NAMES: Record<AssistLevel, [string, string]> = {
  1: ["Pro / Original", "Pro / Original"],
  2: ["Klubbspelare", "Club player"],
  3: ["Familj / Barn", "Family / Kids"],
  4: ["Superhjälp", "Super assist"],
  5: ["Hole-in-One / Magnet", "Hole-in-One / Magnet"],
};
const LEVEL_BLURBS: Record<AssistLevel, [string, string]> = {
  1: ["100 % rå launch monitor-fysik, ingen hjälp", "100 % raw launch-monitor physics, no help"],
  2: ["Lätt riktningshjälp, mjukare slice och hook", "A little help with direction, softer slice and hook"],
  3: ["Generös sikthjälp, fria droppar, större kopp", "Generous aim help, free drops, a wider cup"],
  4: ["Stark riktningskorrigering och extra carry mot green", "Strong direction correction and extra carry towards the green"],
  5: ["Bollen dras magnetiskt mot flaggan", "The ball is drawn to the flag like a magnet"],
};
const GRAVITY_LABEL: Record<GravityPreset, [string, string]> = {
  normal: ["Normal 1.0g", "Normal 1.0g"],
  arcade: ["Arkad 0.75g", "Arcade 0.75g"],
  moon: ["Måne 0.45g", "Moon 0.45g"],
  heavy: ["Tung 1.2g", "Heavy 1.2g"],
};

function esc(s: string): string {
  return s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c] ?? c);
}

const SPACE_GRAVITY_CHOSEN = "swingworld.spaceHop.gravity";
const GRAVITY_BEFORE_SPACE = "swingworld.spaceHop.gravityBefore";

function readFlag(key: string): string | null {
  try {
    return typeof window !== "undefined" ? window.localStorage.getItem(key) : null;
  } catch {
    return null;
  }
}

function storeFlag(key: string, value: string | null): void {
  try {
    if (typeof window === "undefined") return;
    if (value === null) window.localStorage.removeItem(key);
    else window.localStorage.setItem(key, value);
  } catch {
    // storage is optional
  }
}

export class RoundSettingsScreen {
  /** The control the swing cursor is on (see swingFocus.ts); null until a swing has been played here. */
  private swingKey: string | null = null;
  private readonly root: HTMLDivElement;
  private readonly callbacks: RoundSettingsCallbacks;
  private tab: Tab = "match";
  private open_ = false;
  private courseId = "";
  private courseName = "";
  private hasRange = false;

  constructor(parent: HTMLElement, callbacks: RoundSettingsCallbacks) {
    this.callbacks = callbacks;
    const root = document.createElement("div");
    root.className = "rs-screen hidden";
    root.dataset.rsScreen = "1";
    this.root = root;
    parent.appendChild(root);
    // nothing in here may reach the world-menu surface behind (it treats taps as shots)
    for (const ev of ["pointerdown", "mousedown", "touchstart"]) root.addEventListener(ev, (e) => e.stopPropagation());
    root.addEventListener("click", (e) => {
      e.stopPropagation();
      const el = (e.target as HTMLElement).closest<HTMLElement>("[data-rs]");
      if (el) this.act(el.dataset.rs ?? "");
    });
    root.addEventListener("input", (e) => {
      const t = e.target as HTMLInputElement;
      if (t.dataset.rsName !== undefined) setRoundPlayer(Number(t.dataset.rsName), { name: t.value });
    });
    root.addEventListener("change", (e) => {
      const t = e.target as HTMLSelectElement;
      if (t.dataset.rsLevel !== undefined) {
        setRoundPlayer(Number(t.dataset.rsLevel), { assist: t.value === "" ? null : (Number(t.value) as AssistLevel) });
        this.render();
      } else if (t.dataset.rsTee !== undefined) {
        setRoundPlayer(Number(t.dataset.rsTee), { tee: t.value === "" ? null : (t.value as TeeChoice) });
        this.render();
      } else if (t.dataset.rsStart !== undefined) {
        setGolfLaunchOptions({ startHole: Number(t.value) });
        this.render();
      }
    });
    root.addEventListener("keydown", (e) => e.stopPropagation());
    window.addEventListener(
      "keydown",
      (e) => {
        if (!this.open_) return;
        const typing = (e.target as HTMLElement | null)?.tagName === "INPUT";
        if (e.key === "Escape") {
          e.preventDefault();
          e.stopImmediatePropagation();
          this.close();
        } else if (e.key === "Enter" && !typing) {
          e.preventDefault();
          e.stopImmediatePropagation();
          this.play();
        } else if (!typing) {
          // the course list behind must not react to arrows, space or letters while this is open
          e.stopImmediatePropagation();
        }
      },
      true,
    );
  }

  isOpen(): boolean {
    return this.open_;
  }

  /**
   * Space Hop is the low-gravity course, but the gravity that is set is the gravity you get: there
   * is nothing hidden on top. So the course only pre-selects Moon — the player's last own choice for
   * it if there is one — and going to any other course puts back what was set before.
   */
  private suggestCourseGravity(courseId: string): void {
    const before = readFlag(GRAVITY_BEFORE_SPACE);
    if (courseId === "space-hop") {
      // Already on this course since the suggestion was made: whatever is set now (also from the
      // in-round menu) is the player's doing and stays.
      if (before !== null) return;
      const own = readFlag(SPACE_GRAVITY_CHOSEN);
      const want = (own && (GRAVITY_PRESETS as readonly string[]).includes(own) ? own : "moon") as GravityPreset;
      const now = getBallDynamics().gravity;
      if (now !== want) {
        if (before === null) storeFlag(GRAVITY_BEFORE_SPACE, now);
        setBallDynamics({ gravity: want });
      }
    } else if (before !== null) {
      if ((GRAVITY_PRESETS as readonly string[]).includes(before)) setBallDynamics({ gravity: before as GravityPreset });
      storeFlag(GRAVITY_BEFORE_SPACE, null);
    }
  }

  open(course: { id: string; name: string; accent?: string; hasRange?: boolean }): void {
    this.courseId = course.id;
    this.suggestCourseGravity(course.id);
    this.courseName = course.name;
    this.hasRange = Boolean(course.hasRange);
    this.root.style.setProperty("--course-accent", course.accent ?? "#1d8cf8");
    this.swingKey = null;
    this.open_ = true;
    this.root.classList.remove("hidden");
    this.render();
  }

  close(): void {
    if (!this.open_) return;
    this.open_ = false;
    this.root.classList.add("hidden");
    this.callbacks.onClose();
  }

  /** The cursor is put on PLAY (the screen was opened with a swing: one more to the right starts the round). */
  showSwingFocus(): void {
    if (!this.open_) return;
    ensureSwingFocusStyle();
    this.swingKey = "rs:play";
    this.applySwingFocus();
  }

  /**
   * Played with the ball: a swing to the left moves the cursor on to the next control, a swing to the
   * right uses the one it is on (a button is pressed, a list steps to its next value, a name steps to
   * the next one to pick from). The cursor starts on PLAY.
   */
  swing(side: "left" | "right"): void {
    if (!this.open_) return;
    ensureSwingFocusStyle();
    const items = this.swingItems();
    if (items.length === 0) return;
    let at = items.findIndex((it) => it.key === this.swingKey);
    if (at < 0) {
      at = 0;
      this.swingKey = items[0].key;
      if (side === "left") {
        // the first swing to the left only shows where the cursor is
        this.applySwingFocus();
        return;
      }
    }
    if (side === "left") {
      this.swingKey = items[(at + 1) % items.length].key;
      this.applySwingFocus();
      return;
    }
    const el = items[at].el;
    if (el instanceof HTMLSelectElement) {
      el.selectedIndex = (el.selectedIndex + 1) % Math.max(1, el.options.length);
      el.dispatchEvent(new Event("change", { bubbles: true }));
    } else if (el instanceof HTMLInputElement) {
      el.value = NAME_PRESETS[(NAME_PRESETS.indexOf(el.value.trim()) + 1) % NAME_PRESETS.length];
      el.dispatchEvent(new Event("input", { bubbles: true }));
    } else {
      this.act(el.dataset.rs ?? "");
    }
    if (this.open_) this.applySwingFocus();
  }

  /** Everything the cursor can stand on, PLAY first, then as laid out on the screen. */
  private swingItems(): { key: string; el: HTMLElement }[] {
    const items = Array.from(this.root.querySelectorAll<HTMLElement>("[data-rs], select[data-rs-level], select[data-rs-tee], select[data-rs-start], input[data-rs-name]"))
      .filter((el) => !(el as HTMLButtonElement).disabled && el.offsetParent !== null)
      .map((el) => ({
        el,
        key:
          el.dataset.rs !== undefined ? "rs:" + el.dataset.rs
          : el.dataset.rsLevel !== undefined ? "level:" + el.dataset.rsLevel
          : el.dataset.rsTee !== undefined ? "ptee:" + el.dataset.rsTee
          : el.dataset.rsName !== undefined ? "name:" + el.dataset.rsName
          : "start",
      }));
    const play = items.findIndex((it) => it.key === "rs:play");
    if (play > 0) items.unshift(...items.splice(play, 1));
    return items;
  }

  private applySwingFocus(): void {
    this.root.querySelectorAll("." + SWING_FOCUS_CLASS).forEach((el) => el.classList.remove(SWING_FOCUS_CLASS));
    if (this.swingKey === null) return;
    const item = this.swingItems().find((it) => it.key === this.swingKey);
    item?.el.classList.add(SWING_FOCUS_CLASS);
    item?.el.scrollIntoView?.({ block: "nearest" });
    if (!this.root.querySelector("[data-swing-hint]")) this.root.insertAdjacentHTML("beforeend", swingHintHtml());
  }

  private play(): void {
    this.open_ = false;
    this.root.classList.add("hidden");
    this.callbacks.onPlay();
  }

  private act(action: string): void {
    const i = action.indexOf(":");
    const key = i < 0 ? action : action.slice(0, i);
    const val = i < 0 ? "" : action.slice(i + 1);
    switch (key) {
      case "back":
        this.close();
        return;
      case "play":
        this.play();
        return;
      case "range":
        this.open_ = false;
        this.root.classList.add("hidden");
        this.callbacks.onRange?.();
        return;
      case "tab":
        this.tab = val as Tab;
        break;
      case "count":
        setGolfLaunchOptions({ playerCount: Number(val) });
        break;
      case "color": {
        const idx = Number(val);
        const cur = getRoundSetup().players[idx]?.color;
        const next = PLAYER_COLORS[(PLAYER_COLORS.indexOf(cur) + 1) % PLAYER_COLORS.length];
        setRoundPlayer(idx, { color: next });
        break;
      }
      case "adult":
        setRoundPlayer(Number(val), { assist: 1 });
        break;
      case "child":
        setRoundPlayer(Number(val), { assist: 3 });
        break;
      case "start":
        setGolfLaunchOptions({ startHole: Number(val) });
        break;
      case "gimme":
        setGolfLaunchOptions({ gimmeDistanceM: (val === "none" ? -1 : Number(val)) as GimmeDistanceM });
        break;
      case "mull":
        setRoundSetup({ mulligans: val === "1" });
        break;
      case "format":
        if (val === "stroke" || val === "skins" || val === "match") setRoundSetup({ format: val });
        break;
      case "cap":
        setRoundSetup({ strokeCap: (val === "auto" ? "auto" : Number(val)) as StrokeCap });
        break;
      case "look":
        setCourseLookPreset(val as CourseLookPreset);
        break;
      case "time":
        setRoundSetup({ timeOfDay: val as TimeOfDay, timeOfDayPicked: true });
        break;
      case "wind":
        setGolfLaunchOptions({ windMode: val as WindMode });
        break;
      case "chars":
        setRoundSetup({ characters: val === "1" });
        break;
      case "tee":
        // one tee for everybody: clears the per-player picks
        setRoundSetup({ tee: val as TeeChoice });
        for (let p = 0; p < 4; p++) setRoundPlayer(p, { tee: null });
        break;
      case "gravity":
        setBallDynamics({ gravity: val as GravityPreset });
        // from now on this is the player's own choice for this course
        if (this.courseId === "space-hop") storeFlag(SPACE_GRAVITY_CHOSEN, val);
        storeFlag(GRAVITY_BEFORE_SPACE, null);
        break;
      case "assist":
        // one level for everybody: clears the per-player picks
        setBallDynamics({ assist: Number(val) as AssistLevel });
        for (let p = 0; p < 4; p++) setRoundPlayer(p, { assist: null });
        break;
      case "boost":
        setBallDynamics({ boostPct: Number(val) });
        break;
      default:
        return;
    }
    this.render();
  }

  private render(): void {
    const o = getGolfLaunchOptions();
    const dyn = getBallDynamics();
    const setup = getRoundSetup();
    const sv = L("sv", "en") === "sv";
    const seg = (key: string, opts: { v: string; label: string; title?: string }[], current: string, cls = ""): string =>
      `<div class="rs-seg ${cls}">` +
      opts.map((x) => `<button type="button" class="rs-seg-btn${x.v === current ? " active" : ""}" data-rs="${key}:${x.v}"${x.title ? ` title="${esc(x.title)}"` : ""}>${x.label}</button>`).join("") +
      `</div>`;
    const row = (label: string, control: string, hint = ""): string =>
      `<div class="rs-row"><div class="rs-label">${label}${hint ? `<small>${hint}</small>` : ""}</div><div class="rs-control">${control}</div></div>`;
    const tabBtn = (t: Tab, label: string): string => `<button type="button" class="rs-tab${this.tab === t ? " active" : ""}" data-rs="tab:${t}">${label}</button>`;

    // the tees, each with the length of this course from it
    const teeName = (t: TeeChoice): string => (t === "auto" ? L("Efter nivå", "By level") : L(TEE_INFO[t].sv, TEE_INFO[t].en));
    const teeLen = (t: TeeChoice, level: AssistLevel): string => {
      const m = courseTeeTotal(this.courseId, t, level);
      return m === null ? "" : metresLabel(m);
    };
    const ownTees = setup.players.slice(0, o.playerCount).some((p) => p.tee !== null);
    const teeRow = row(
      L("Tee för alla", "Tee for everyone"),
      `<div class="rs-seg rs-tees">` +
        TEE_CHOICES.map(
          (t) =>
            `<button type="button" class="rs-seg-btn${!ownTees && t === setup.tee ? " active" : ""}" data-rs="tee:${t}">` +
            `<span>${t === "auto" ? "" : `<i class="gsp-tee-dot" style="background:${TEE_INFO[t].css}"></i>`}${teeName(t)}</span>` +
            `<small>${t === "auto" ? L("barn slår närmare", "children closer") : teeLen(t, 1)}</small></button>`,
        ).join("") +
        `</div>`,
      ownTees
        ? L("spelarna har egna tees; välj här för att ge alla samma", "players have their own tees; pick here to give everyone the same")
        : L("hela banans längd från varje tee", "the whole course from each tee"),
    );

    let body = "";
    if (this.tab === "players") {
      const players: string[] = [];
      for (let i = 0; i < o.playerCount; i++) {
        const p = setup.players[i];
        const level = playerAssistLevel(i);
        const levelOpts =
          `<option value=""${p.assist === null ? " selected" : ""}>${L("Som alla", "As everyone")} (${dyn.assist} · ${L(LEVEL_NAMES[dyn.assist][0], LEVEL_NAMES[dyn.assist][1])})</option>` +
          ASSIST_LEVELS.map((lv) => `<option value="${lv}"${p.assist === lv ? " selected" : ""}>${lv} · ${L(LEVEL_NAMES[lv][0], LEVEL_NAMES[lv][1])}</option>`).join("");
        const teeOpts =
          `<option value=""${p.tee === null ? " selected" : ""}>${L("Som alla", "As everyone")} (${teeName(setup.tee)} · ${teeLen(setup.tee, level)})</option>` +
          TEE_CHOICES.map((t) => `<option value="${t}"${p.tee === t ? " selected" : ""}>${teeName(t)} · ${teeLen(t, level)}</option>`).join("");
        players.push(
          `<div class="rs-player" data-rs-player="${i}">` +
            `<button type="button" class="rs-color" style="background:${p.color}" data-rs="color:${i}" title="${L("Byt färg", "Change colour")}"></button>` +
            `<input class="rs-name" data-rs-name="${i}" maxlength="16" value="${esc(p.name)}" placeholder="${L(`Spelare ${i + 1}`, `Player ${i + 1}`)}" spellcheck="false" autocomplete="off" />` +
            `<div class="rs-seg"><button type="button" class="rs-seg-btn${level <= 2 ? " active" : ""}" data-rs="adult:${i}">${L("Vuxen", "Adult")}</button>` +
            `<button type="button" class="rs-seg-btn${level >= 3 ? " active" : ""}" data-rs="child:${i}">${L("Barn", "Child")}</button></div>` +
            `<select class="rs-select" data-rs-level="${i}" title="${L("Hjälpnivå", "Forgiveness level")}">${levelOpts}</select>` +
            `<select class="rs-select" data-rs-tee="${i}" title="${L("Tee", "Tee")}">${teeOpts}</select>` +
            `<div class="rs-player-blurb">${L(LEVEL_BLURBS[level][0], LEVEL_BLURBS[level][1])}</div>` +
            `</div>`,
        );
      }
      body =
        `<div class="rs-card rs-card-wide"><h3>${L("SPELARE", "PLAYERS")}</h3>` +
        row(L("Antal spelare", "Number of players"), seg("count", [1, 2, 3, 4].map((n) => ({ v: String(n), label: String(n) })), String(o.playerCount))) +
        teeRow +
        `<div class="rs-players">${players.join("")}</div>` +
        `<div class="rs-note">${L(
          "Varje spelare har sin egen nivå: pappa kan spela Pro medan barnen spelar Familj eller Magnet i samma runda. Vuxen = nivå 1, Barn = nivå 3; finjustera i listan. Var och en kan också slå från sin egen tee.",
          "Every player has their own level: a parent can play Pro while the children play Family or Magnet in the same round. Adult = level 1, Child = level 3; fine-tune in the list. Each can play from their own tee as well.",
        )}</div></div>`;
    } else if (this.tab === "match") {
      const holeOpts = Array.from({ length: 18 }, (_, k) => `<option value="${k + 1}"${o.startHole === k + 1 ? " selected" : ""}>${L("Hål", "Hole")} ${k + 1}</option>`).join("");
      const round =
        `<div class="rs-card"><h3>${L("RUNDA", "ROUND")}</h3>` +
        row(
          L("Spelform", "Game mode"),
          seg(
            "format",
            [
              { v: "stroke", label: L("Slagspel", "Stroke play"), title: L("Alla slag räknas", "Every stroke counts") },
              { v: "skins", label: "Skins", title: L("Bäst ensam på hålet tar hålets skin; delat hål går vidare till nästa", "Best alone on a hole takes its skin; a tied hole carries over") },
              { v: "match", label: L("Hålspel", "Hole play"), title: L("Bäst ensam på hålet vinner hålet", "Best alone on a hole wins the hole") },
            ],
            setup.format,
            "rs-seg-wrap",
          ),
        ) +
        row(L("Starthål", "Starting hole"), `<select class="rs-select" data-rs-start>${holeOpts}</select>`) +
        row(
          L("Gimme", "Gimme"),
          seg("gimme", [0, 1.5, 2, 3].map((g) => ({ v: String(g), label: g === 0 ? L("Av", "Off") : String(g).replace(".", L(",", ".")) + " m" })).concat([{ v: "none", label: L("Ingen puttning", "No putting") }]), o.gimmeDistanceM < 0 ? "none" : String(o.gimmeDistanceM), "rs-seg-wrap rs-seg-gimme"),
          L("så nära flaggan räknas bollen som i hål", "this close to the flag the ball counts as holed"),
        ) +
        row(L("Mulligans", "Mulligans"), seg("mull", [{ v: "1", label: L("På", "On") }, { v: "0", label: L("Av", "Off") }], setup.mulligans ? "1" : "0")) +
        row(
          L("Max slag per hål", "Concede"),
          seg("cap", STROKE_CAPS.map((c) => ({ v: String(c), label: c === "auto" ? "Auto" : `Par +${c}` })), String(setup.strokeCap), "rs-seg-small rs-seg-wrap"),
          L("Auto: par +4 med familjeregler, annars par +5", "Auto: par +4 with the family rules, otherwise par +5"),
        ) +
        `</div>`;
      const look = getCourseLookPreset();
      const course =
        `<div class="rs-card"><h3>${L("BANA", "COURSE")}</h3>` +
        row(
          L("Utseende", "Course look"),
          seg("look", [
            { v: "summer", label: L("Sommar", "Summer") },
            { v: "autumn", label: L("Höst", "Autumn") },
            { v: "cartoon", label: L("Tecknat", "Cartoon") },
            { v: "block", label: "Block" },
          ], look, "rs-seg-small rs-seg-wrap"),
        ) +
        row(
          L("Tid på dagen", "Time of day"),
          seg("time", TIMES_OF_DAY.map((t) => ({ v: t, label: t === "day" ? L("På dagen", "Day") : t === "morning" ? L("Morgon", "Morning") : t === "afternoon" ? L("Eftermiddag", "Afternoon") : L("Gyllene kväll", "Golden hour") })), setup.timeOfDay, "rs-seg-small rs-seg-grid2"),
          L("gäller Sommar och Höst", "applies to Summer and Autumn"),
        ) +
        row(L("Vind", "Wind"), seg("wind", [{ v: "calm", label: L("Lugnt", "Calm") }, { v: "breeze", label: L("Bris", "Breeze") }, { v: "windy", label: L("Blåsigt", "Windy") }], o.windMode)) +
        row(
          L("Karaktärer", "Characters"),
          seg("chars", [{ v: "1", label: L("Med", "On") }, { v: "0", label: L("Utan", "Off") }], setup.characters ? "1" : "0"),
          L("robotar, zombier, svampar, boostar m.m.", "robots, zombies, mushrooms, boosts and so on"),
        ) +
        teeRow +
        row(L("Gravitation", "Gravity"), seg("gravity", GRAVITY_PRESETS.map((g) => ({ v: g, label: L(GRAVITY_LABEL[g][0], GRAVITY_LABEL[g][1]) })), dyn.gravity, "rs-seg-small rs-seg-grid2")) +
        `</div>`;
      const mixed = setup.players.slice(0, o.playerCount).some((p) => p.assist !== null);
      const assist =
        `<div class="rs-card"><h3>${L("HJÄLP", "ASSISTANCE")}</h3>` +
        row(
          L("Hjälpnivå för alla", "Level for everyone"),
          seg("assist", ASSIST_LEVELS.map((lv) => ({ v: String(lv), label: String(lv), title: L(LEVEL_NAMES[lv][0], LEVEL_NAMES[lv][1]) })), mixed ? "" : String(dyn.assist)),
        ) +
        `<div class="rs-blurb"><b>${mixed ? L("Olika nivåer per spelare", "Different levels per player") : `${dyn.assist} · ${L(LEVEL_NAMES[dyn.assist][0], LEVEL_NAMES[dyn.assist][1])}`}</b><br>` +
        `${mixed ? L("Inställt under fliken Spelare. Välj en nivå här för att ge alla samma.", "Set on the Players tab. Pick a level here to give everyone the same.") : L(LEVEL_BLURBS[dyn.assist][0], LEVEL_BLURBS[dyn.assist][1])}</div>` +
        row(
          L("Extra skjutkraft", "Extra ball speed"),
          seg("boost", BOOST_STEPS.map((b) => ({ v: String(b), label: b + "%" })), String(dyn.boostPct), "rs-seg-small rs-seg-wrap"),
          L("för yngre barn med låg bollfart", "for young children with low ball speed"),
        ) +
        `</div>`;
      body = round + course + assist;
    } else {
      body =
        `<div class="rs-card rs-card-wide rs-holes"><h3>${L("HÅL", "HOLES")} · ${L("starta på hål", "start on hole")} ${o.startHole}</h3>` +
        renderCourseLayoutHtml(this.courseId, sv, o.startHole).replace(/data-gsp-hole-tile="(\d+)"/g, 'data-rs="start:$1"').replace(/data-gsp-tee="(\w+)"/g, 'data-rs="tee:$1"') +
        `</div>`;
    }

    const prevName = (document.activeElement as HTMLInputElement | null)?.dataset?.rsName;
    this.root.innerHTML =
      `<div class="rs-top"><button type="button" class="rs-back" data-rs="back">← ${L("TILLBAKA", "BACK")}</button>` +
      `<div class="rs-title">${L("RUNDINSTÄLLNINGAR", "ROUND SETTINGS")}<small>${esc(this.courseName)}</small></div><div class="rs-top-spacer"></div></div>` +
      `<div class="rs-tabs">${tabBtn("players", L("SPELARE", "PLAYERS"))}${tabBtn("match", "MATCH")}${tabBtn("holes", L("HÅL", "HOLES"))}</div>` +
      `<div class="rs-body rs-body-${this.tab}">${body}</div>` +
      `<div class="rs-foot"><div class="rs-foot-note">${L("Inställningarna sparas till nästa runda.", "Settings are kept for the next round.")}</div>` +
      (this.hasRange || this.callbacks.onRange ? `<button type="button" class="rs-range" data-rs="range">${L("TILL RANGEN", "HEAD TO THE RANGE")}</button>` : "") +
      `<button type="button" class="rs-play" data-rs="play" data-rs-play>▶ ${L("SPELA", "PLAY")} ${esc(this.courseName.toUpperCase())}</button></div>`;
    if (prevName !== undefined) this.root.querySelector<HTMLInputElement>(`[data-rs-name="${prevName}"]`)?.focus();
    if (this.swingKey !== null) this.applySwingFocus();
  }
}
