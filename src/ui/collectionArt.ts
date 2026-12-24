// ============================================================================
// How a find (core/collection.ts) is drawn: a small picture as markup, made
// from the few things that tell one find from another (a horse's coat, mane
// and marking; a robot's colour, head and antennae; a building's shape, wall
// and roof; a trophy's metal and emblem). Drawn here rather than taken from
// emoji so that every horse is its own horse; animals and plants, where emoji
// already differ, are emoji.
//
// Strings only (no DOM), so the book and the banner can drop them in.
// ============================================================================
import type { FindLook } from "../core/collection";

const LINE = 'stroke="rgba(10,12,24,.55)" stroke-width="1.6" stroke-linejoin="round" stroke-linecap="round"';
const svg = (body: string): string => `<svg class="sw-art" viewBox="0 0 64 64" aria-hidden="true">${body}</svg>`;

function horse(look: Extract<FindLook, { kind: "horse" }>): string {
  const mark =
    look.mark === "blaze"
      ? '<path d="M39.5 21 C45 25 50 32.5 53 40 L50 41.5 C47.5 35 43.5 28.5 38 24.5 Z" fill="#fffdf6"/>'
      : look.mark === "star"
        ? '<path d="M39 20.5 L41.6 23.6 L39.4 27 L36.6 23.8 Z" fill="#fffdf6"/>'
        : look.mark === "patches"
          ? '<path d="M21 40 C24 34 31 33 33 38 C35 43 30 48 25 48 C21 48 19 44 21 40 Z M40 21 C44 20 48 23 48 27 C45 28 41 26 40 21 Z M19 55 C22 52 27 53 28 57 C27 60 22 61 19 59 Z" fill="#fffdf6"/>'
          : look.mark === "spots"
            ? `<g fill="${look.spot ?? "#fffdf6"}"><circle cx="24" cy="37" r="2.2"/><circle cx="30" cy="43" r="1.8"/><circle cx="22" cy="47" r="2"/><circle cx="28" cy="52" r="2.3"/><circle cx="21" cy="57" r="1.7"/><circle cx="31" cy="33" r="1.6"/><circle cx="40" cy="22.5" r="1.5"/><circle cx="47" cy="27" r="1.3"/></g>`
            : "";
  return svg(
    // the mane down the neck, behind the head
    `<path d="M27 11 C15 19 9 36 9.5 57 L19 51 C17.5 38 21.5 27 30 20 Z" fill="${look.mane}" ${LINE}/>` +
      // neck, head and ear
      `<path d="M15 62 C14.5 45 18.5 31 28.5 22.5 L26.5 9.5 L34.5 17.5 C44.5 16.5 52.5 24.5 56.5 36 C58.5 41.5 57.5 46.5 53.5 47.5 C49.5 48.5 46 46.5 43.5 42.5 C40 44.5 36.5 46.5 34 50.5 C32.5 54.5 32.5 58.5 33.5 62 Z" fill="${look.coat}" ${LINE}/>` +
      mark +
      // the forelock over the brow
      `<path d="M29 15.5 C34 16.5 37.5 20.5 38 26 C33.5 24.5 30.5 22 28 18.5 Z" fill="${look.mane}" ${LINE}/>` +
      `<circle cx="43" cy="30" r="2.7" fill="#14141c"/><circle cx="43.9" cy="29.1" r=".9" fill="#fff"/>` +
      `<ellipse cx="53.2" cy="42.2" rx="1.3" ry="1.7" fill="rgba(10,12,24,.6)"/>`,
  );
}

function robot(look: Extract<FindLook, { kind: "robot" }>): string {
  const head =
    look.head === "round"
      ? `<rect x="15" y="16" width="34" height="30" rx="15" fill="${look.body}" ${LINE}/>`
      : look.head === "wide"
        ? `<rect x="9" y="20" width="46" height="25" rx="9" fill="${look.body}" ${LINE}/>`
        : `<rect x="15" y="17" width="34" height="28" rx="6" fill="${look.body}" ${LINE}/>`;
  const top = look.head === "wide" ? 20 : look.head === "round" ? 16 : 17;
  const antenna = (x: number, lean: number): string =>
    `<path d="M${x} ${top} L${x + lean} ${top - 9}" fill="none" ${LINE}/><circle cx="${x + lean}" cy="${top - 10.5}" r="3" fill="${look.eye}" ${LINE}/>`;
  const antennae = look.antennae === 2 ? antenna(24, -3) + antenna(40, 3) : antenna(32, 0);
  const eyeY = look.head === "wide" ? 31 : 29;
  const spread = look.head === "wide" ? 11 : 7.5;
  return svg(
    antennae +
      // shoulders and chest under the head
      `<rect x="20" y="44" width="24" height="16" rx="5" fill="${look.body}" ${LINE}/>` +
      `<rect x="27.5" y="49" width="9" height="6" rx="2" fill="rgba(255,255,255,.35)"/>` +
      head +
      // the face: a lighter plate, two eyes, a mouth
      `<rect x="${32 - spread - 6}" y="${eyeY - 7}" width="${2 * spread + 12}" height="18" rx="7" fill="rgba(255,255,255,.28)"/>` +
      `<circle cx="${32 - spread}" cy="${eyeY}" r="4.2" fill="${look.eye}" ${LINE}/><circle cx="${32 + spread}" cy="${eyeY}" r="4.2" fill="${look.eye}" ${LINE}/>` +
      `<path d="M27 ${eyeY + 8} Q32 ${eyeY + 11} 37 ${eyeY + 8}" fill="none" ${LINE}/>`,
  );
}

const WINDOW = "#ffe9a3";
const DOOR = "rgba(20,14,10,.62)";

function building(look: Extract<FindLook, { kind: "building" }>): string {
  if (look.shape === "barn") {
    return svg(
      `<rect x="9" y="34" width="46" height="24" fill="${look.wall}" ${LINE}/>` +
        `<path d="M6 35 L14 23 L32 16 L50 23 L58 35 Z" fill="${look.roof}" ${LINE}/>` +
        `<rect x="24" y="41" width="16" height="17" fill="${DOOR}"/><path d="M24 41 L40 58 M40 41 L24 58" fill="none" stroke="rgba(255,255,255,.55)" stroke-width="1.4"/>` +
        `<rect x="28.5" y="24" width="7" height="6" fill="${WINDOW}" ${LINE}/>`,
    );
  }
  if (look.shape === "tower") {
    return svg(
      `<path d="M24 58 L25.5 22 L38.5 22 L40 58 Z" fill="${look.wall}" ${LINE}/>` +
        `<path d="M21 23 L32 5 L43 23 Z" fill="${look.roof}" ${LINE}/>` +
        `<rect x="28.5" y="28" width="7" height="9" rx="3.5" fill="${WINDOW}" ${LINE}/>` +
        `<rect x="28.5" y="46" width="7" height="12" rx="3.5" fill="${DOOR}"/>`,
    );
  }
  if (look.shape === "castle") {
    return svg(
      `<path d="M16 58 V34 H20 V30 H25 V34 H30 V30 H34 V34 H39 V30 H44 V34 H48 V58 Z" fill="${look.wall}" ${LINE}/>` +
        `<rect x="7" y="26" width="12" height="32" fill="${look.wall}" ${LINE}/><rect x="45" y="26" width="12" height="32" fill="${look.wall}" ${LINE}/>` +
        `<path d="M5 27 L13 11 L21 27 Z" fill="${look.roof}" ${LINE}/><path d="M43 27 L51 11 L59 27 Z" fill="${look.roof}" ${LINE}/>` +
        `<path d="M27 58 V48 Q32 41 37 48 V58 Z" fill="${DOOR}"/>` +
        `<rect x="11" y="33" width="4" height="7" rx="2" fill="${WINDOW}"/><rect x="49" y="33" width="4" height="7" rx="2" fill="${WINDOW}"/>`,
    );
  }
  return svg(
    `<rect x="15" y="33" width="34" height="25" fill="${look.wall}" ${LINE}/>` +
      `<path d="M10 34 L32 14 L54 34 Z" fill="${look.roof}" ${LINE}/>` +
      `<rect x="39" y="15" width="5" height="10" fill="${look.roof}" ${LINE}/>` +
      `<rect x="20" y="39" width="8" height="8" fill="${WINDOW}" ${LINE}/>` +
      `<rect x="34" y="42" width="9" height="16" fill="${DOOR}"/>`,
  );
}

function trophy(look: Extract<FindLook, { kind: "trophy" }>): string {
  return svg(
    // the handles, behind the bowl
    `<path d="M21 16 C11 16 11 29 22 30" fill="none" stroke="${look.metal}" stroke-width="3.4" stroke-linecap="round"/>` +
      `<path d="M43 16 C53 16 53 29 42 30" fill="none" stroke="${look.metal}" stroke-width="3.4" stroke-linecap="round"/>` +
      `<path d="M19 10 H45 V23 C45 33 39 39 32 39 C25 39 19 33 19 23 Z" fill="${look.metal}" ${LINE}/>` +
      `<path d="M23 13 H27 V25 C27 29 28 32 30 34 C25.5 32 23 28 23 23 Z" fill="rgba(255,255,255,.4)"/>` +
      `<rect x="29" y="38.5" width="6" height="8" fill="${look.metal}" ${LINE}/>` +
      `<rect x="22" y="46" width="20" height="5.5" rx="2" fill="${look.metal}" ${LINE}/>` +
      `<rect x="18" y="51.5" width="28" height="7" rx="2" fill="#3a2f3f" ${LINE}/>` +
      `<text x="32" y="29.5" text-anchor="middle" font-size="14" font-weight="800" fill="rgba(30,20,10,.78)">${look.emblem}</text>`,
  );
}

/** A find's picture, as markup. */
export function findArt(look: FindLook): string {
  switch (look.kind) {
    case "horse":
      return horse(look);
    case "robot":
      return robot(look);
    case "building":
      return building(look);
    case "trophy":
      return trophy(look);
    case "emoji":
      return `<span class="sw-art sw-art-emoji" aria-hidden="true">${look.emoji}</span>`;
  }
}
