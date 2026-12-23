export type Locale = "sv" | "en";

const STORAGE_KEY = "swingworld.locale";

type Listener = (locale: Locale) => void;
const listeners = new Set<Listener>();

function readInitialLocale(): Locale {
  try {
    if (typeof window !== "undefined" && window.location && typeof window.location.search === "string") {
      const param = new URLSearchParams(window.location.search).get("lang")?.toLowerCase();
      if (param === "en" || param === "sv") return param;
    }
  } catch {
    // ignore in headless/stubbed environments
  }
  try {
    if (typeof localStorage !== "undefined") {
      const saved = localStorage.getItem(STORAGE_KEY);
      if (saved === "en" || saved === "sv") return saved;
    }
  } catch {
    // ignore storage errors
  }
  return "sv";
}

let currentLocale: Locale = readInitialLocale();

function syncDocumentLang(locale: Locale): void {
  try {
    if (typeof document !== "undefined" && document.documentElement) {
      document.documentElement.lang = locale;
    }
  } catch {
    // ignore in headless environments
  }
}

syncDocumentLang(currentLocale);

export function getLocale(): Locale {
  return currentLocale;
}

export function setLocale(next: Locale): void {
  if (next !== "sv" && next !== "en") return;
  const changed = next !== currentLocale;
  currentLocale = next;
  try {
    if (typeof localStorage !== "undefined") {
      localStorage.setItem(STORAGE_KEY, next);
    }
  } catch {
    // ignore storage errors
  }
  syncDocumentLang(next);
  if (changed) {
    for (const listener of [...listeners]) {
      listener(next);
    }
  }
}

export function toggleLocale(): Locale {
  const next: Locale = currentLocale === "sv" ? "en" : "sv";
  setLocale(next);
  return next;
}

export function onLocaleChange(listener: Listener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** Inline bilingual picker — 100% type-safe with zero missing translations. */
export function L(sv: string, en: string): string {
  return currentLocale === "en" ? en : sv;
}

export const TRANSLATIONS = {
  "load.default": { sv: "Laddar Swingworld…", en: "Loading Swingworld…" },
  "start.lead": { sv: "Lägg upp bollen och slå.", en: "Tee up the ball and swing." },
  "start.btn": { sv: "Starta", en: "Start" },
  "start.eyebrow": { sv: "GOLF SIMULATOR", en: "GOLF SIMULATOR" },
  "menu.sectionGolf": { sv: "GOLF", en: "GOLF" },
  "menu.sectionGolfSub": { sv: "18-hålsbanor · Driving Range · Sommar, Höst, Tecknat & Block", en: "18-hole courses · Driving Range · Summer, Autumn, Cartoon & Block" },
  "menu.sectionMinigames": { sv: "MINISPEL & BARN", en: "MINIGAMES & KIDS" },
  "menu.golfOpenCta": { sv: "Välj bana & stil →", en: "Choose course & style →" },
  "common.fullscreen": { sv: "Helskärm", en: "Fullscreen" },
  "common.menu": { sv: "Meny", en: "Menu" },
  "common.restart": { sv: "Börja om", en: "Restart" },
  "common.back": { sv: "Tillbaka", en: "Back" },
  "dust2.autoAimOn": { sv: "Auto-sikte: PÅ", en: "Auto-aim: ON" },
  "dust2.autoAimOff": { sv: "Auto-sikte: AV", en: "Auto-aim: OFF" },
  "common.playAgain": { sv: "Spela igen", en: "Play again" },
  "menu.backUpper": { sv: "TILLBAKA", en: "BACK" },
  "menu.fullscreenUpper": { sv: "HELSKÄRM", en: "FULLSCREEN" },
  "menu.readyUpper": { sv: "SLAGREDO", en: "READY" },
  "menu.simTag": { sv: "GOLF SIMULATOR", en: "GOLF SIMULATOR" },
  "menu.prompt": {
    sv: "Klicka på ett kort eller slå golfbollen mot det",
    en: "Click a card or hit the golf ball toward it",
  },
  "menu.gamesCount": { sv: "{count} SPEL", en: "{count} GAMES" },
  "controls.ready": { sv: "Boll redo (R)", en: "Ball ready (R)" },
  "controls.left": { sv: "Vänster (2)", en: "Left (2)" },
  "controls.right": { sv: "Höger (3)", en: "Right (3)" },
  "controls.straight": { sv: "Rakt (5)", en: "Straight (5)" },
  "controls.roll": { sv: "Kort rulle (1)", en: "Short roll (1)" },
  "controls.space": { sv: "Mellanslag slår · testläge", en: "Space swings · test mode" },
  "choice.prompt": { sv: "Slå åt vänster eller höger", en: "Hit left or right" },
  "stats.calculated": { sv: "Beräknat", en: "Calculated" },
  "stats.distance": { sv: "Slaglängd", en: "Carry" },
  "stats.gameDistance": { sv: "Spellängd", en: "Game distance" },
  "stats.ballSpeed": { sv: "Bollfart", en: "Ball speed" },
  "stats.angle": { sv: "Vinkel", en: "Launch" },
  "hw.active": { sv: "Aktiv senaste minuten", en: "Active within the last minute" },
  "hw.waiting": { sv: "Fil hittad, väntar på signal", en: "File found, waiting for signal" },
  "hw.missing": { sv: "Ingen läsbar fil", en: "No readable file" },
  "hw.readyToHit": { sv: "REDO ATT SLÅ", en: "READY TO HIT" },
  "hw.observerOffline": { sv: "Observer ej ansluten — starta med npm start", en: "Observer offline — start with npm start" },
  "hw.offline": { sv: "Observatören är frånkopplad", en: "Observer is disconnected" },
  "hw.direct": { sv: "Direkt", en: "Direct" },
  "hw.openConnectListening": { sv: "Lyssnar på port {port} — redo för ProTee VX", en: "Listening on port {port} — ready for ProTee VX" },
  "hw.openConnectConnected": { sv: "Direktansluten via Open Connect (:{port})", en: "Connected directly via Open Connect (:{port})" },
  "hw.openConnectBusy": { sv: "Port {port} upptagen (GSPro aktiv) — passivt läge", en: "Port {port} in use (GSPro active) — passive mode" },
  "hw.badgeConnectedDevice": { sv: "{device} ansluten", en: "{device} connected" },
  "hw.badgeConnectedGeneric": { sv: "Launch Monitor ansluten", en: "Launch Monitor connected" },
  "hw.badgeWaiting": { sv: "Väntar på Launch Monitor", en: "Waiting for Launch Monitor" },
  "hw.badgeOffline": { sv: "Launch Monitor offline", en: "Server offline" },
  "hw.popoverTitle": { sv: "Launch Monitor", en: "Launch Monitor" },
  "hw.statusConnected": { sv: "Ansluten", en: "Connected" },
  "hw.statusWaitingPort": { sv: "Väntar på port {port}", en: "Waiting on port {port}" },
  "hw.statusPassive": { sv: "Passivt GSPro-läge", en: "Passive GSPro mode" },
  "hw.statusOffline": { sv: "Server offline", en: "Server offline" },
  "hw.rowDevice": { sv: "Enhet", en: "Device" },
  "hw.rowClients": { sv: "Anslutning", en: "Connection" },
  "hw.rowLastShot": { sv: "Senaste slag", en: "Last shot" },
  "hw.rowHeartbeat": { sv: "Heartbeat", en: "Heartbeat" },
  "hw.none": { sv: "Ingen ansluten", en: "None connected" },
  "hw.clientsActive": { sv: "{count} ansluten (port {port})", en: "{count} connected (port {port})" },
  "hw.clientsListening": { sv: "0 anslutna · lyssnar på :{port}", en: "0 connected · listening on :{port}" },
  "hw.clientsPassive": { sv: "Passiv loggläsning (GSPro)", en: "Passive log mode (GSPro)" },
  "hw.clientsOffline": { sv: "Observatör ej nåbar (:8787)", en: "Observer unreachable (:8787)" },
  "hw.hintConnect": { sv: "Anslut ProTee VX via Open Connect (port {port}).", en: "Connect ProTee VX via Open Connect (port {port})." },
  "hw.hintPassive": { sv: "Port {port} används av GSPro — tar emot slag passivt.", en: "Port {port} is used by GSPro — receiving shots passively." },
  "hw.hintOffline": { sv: "Starta lokal observatör (npm start) för att ansluta ProTee VX.", en: "Start the local observer (npm start) to connect ProTee VX." },
  "hw.resetBtn": { sv: "Återställ anslutning", en: "Reset Connection" },
  "hw.resetting": { sv: "Återställer…", en: "Resetting…" },
  "hw.resetOk": { sv: "Återställd — lyssnar på port {port}", en: "Reset — listening on port {port}" },
  "hw.resetBusy": { sv: "Port {port} upptagen (GSPro aktiv)", en: "Port {port} in use (GSPro active)" },
  "hw.resetFail": { sv: "Kunde inte nå lokal observatör (:8787)", en: "Could not reach local observer (:8787)" },
  "hw.badgeAria": { sv: "Launch Monitor-status och anslutningskontroll", en: "Launch Monitor status and connection control" },
  "lang.aria": { sv: "Välj språk", en: "Choose language" },
  "profile.kids": { sv: "Barn", en: "Kids" },
  "profile.adult": { sv: "Vuxen", en: "Adult" },
  "profile.aria": { sv: "Spelarprofil", en: "Player profile" },
} as const;

export type TranslationKey = keyof typeof TRANSLATIONS;

export function t(key: TranslationKey, vars?: Record<string, string | number>): string {
  const entry = TRANSLATIONS[key];
  let out: string = entry[currentLocale];
  if (vars) {
    for (const [k, v] of Object.entries(vars)) {
      out = out.replaceAll("{" + k + "}", String(v));
    }
  }
  return out;
}
