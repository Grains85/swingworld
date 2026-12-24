// ============================================================================
// Lists and settings screens played with the ball. Two signs can be chosen
// between by hitting at one of them; a list of courses or a page of settings
// cannot. There a cursor does it, and it needs only the two directions every
// swing has: a swing to the LEFT moves the cursor on to the next thing (round
// and round), a swing to the RIGHT uses the thing the cursor is on. A swing
// straight down the middle does neither; the hint says what to do.
//
// The cursor (a gold ring) and the hint only appear once a swing has been
// played on the screen, so someone using the mouse never sees them.
// ============================================================================
import { L } from "../i18n/index";

export const SWING_FOCUS_CLASS = "sw-swing-focus";

const CSS = `
.${SWING_FOCUS_CLASS} { outline: 4px solid #ffd257 !important; outline-offset: 3px; box-shadow: 0 0 0 9px rgba(255, 210, 87, 0.28) !important; position: relative; z-index: 2; }
.sw-swing-hint { position: fixed; left: 50%; bottom: 18px; transform: translateX(-50%); z-index: 60; pointer-events: none;
  padding: 10px 24px; border-radius: 999px; background: rgba(14, 22, 36, 0.92); border: 2px solid #ffd257; color: #fffaf0;
  font-size: clamp(1rem, 1.4vw, 1.5rem); font-weight: 800; white-space: nowrap; box-shadow: 0 8px 26px rgba(0,0,0,.4); }
.sw-swing-hint b { color: #ffd257; }
`;

let styled = false;

export function ensureSwingFocusStyle(): void {
  if (styled || typeof document === "undefined" || !document.head) return;
  styled = true;
  const style = document.createElement("style");
  style.textContent = CSS;
  document.head.appendChild(style);
}

export function swingHintHtml(): string {
  return (
    `<div class="sw-swing-hint" data-swing-hint>◀ <b>${L("Slå åt vänster", "Swing left")}</b>: ${L("nästa", "next")}` +
    ` &nbsp;·&nbsp; <b>${L("Slå åt höger", "Swing right")}</b>: ${L("välj", "choose")} ▶</div>`
  );
}

/**
 * Names to pick from with the ball, for a player whose name nobody has typed: each saved player is
 * remembered by their name (core/players.ts), so a child without a keyboard still gets one of their own.
 */
export const NAME_PRESETS: readonly string[] = ["", "Räven", "Ugglan", "Björnen", "Haren", "Älgen", "Lodjuret", "Igelkotten", "Ekorren"];

/** The side a list is played with: a swing within a few degrees of dead straight is neither. */
export type SwingSide = "left" | "right" | "straight";
