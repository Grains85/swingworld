import { getParty, setPartyCount } from "../core/party";
import { chooseAssist, assistLabel } from "./assistPicker";
import { getLocale } from "../i18n/index";
import { getRoundSetup, playerAssistLevel, setRoundPlayer } from "../modes/fantasy/course/roundSetup";
import { setGolfLaunchOptions } from "../modes/fantasy/course/golfLaunchOptions";
import type { AssistLevel } from "../modes/fantasy/course/ballDynamics";

export function partyLabel() {
  const count = getParty().count;
  return count + (getLocale() === "sv" ? " spelare" : count === 1 ? " player" : " players");
}

export function editParty(button: HTMLButtonElement, onSave?: (count: number) => void,
  round?: { count: number; canSave: (count: number) => boolean }) {
  const sv = getLocale() === "sv";
  const dialog = document.createElement("dialog");
  dialog.className = "party-setup";
  dialog.setAttribute("aria-labelledby", "party-title");
  dialog.innerHTML = `<form method="dialog">
    <h2 id="party-title">${sv ? "Vilka spelar?" : "Who's playing?"}</h2>
    <div class="party-count" role="group" aria-label="${sv ? "Antal spelare" : "Player count"}"></div>
    <div class="party-columns" aria-hidden="true">
      <span>${sv ? "Namn" : "Name"}</span><span>${sv ? "Slaghjälp" : "Assistance"}</span><span>HCP</span>
    </div>
    <div class="party-seats"></div>
    <small>${sv ? "Golf · Handicap (HCP) 0–54 avrundas till hela slag och fördelas efter hålindex." : "Golf · Handicap (HCP) 0–54 rounds to whole strokes allocated by hole index."}</small>
    <footer><button value="cancel" formnovalidate>${sv ? "Avbryt" : "Cancel"}</button>
    <button value="save">${sv ? "Klar" : "Done"}</button></footer>
  </form>`;
  let count = round?.count ?? getParty().count;
  const seats = getRoundSetup().players.map((player, i) => {
    const row = document.createElement("div");
    const number = document.createElement("button");
    number.type = "button";
    number.textContent = String(i + 1);
    number.onclick = () => { count = i + 1; refresh(); };
    dialog.querySelector(".party-count")!.append(number);
    const name = document.createElement("input");
    name.placeholder = (sv ? "Spelare " : "Player ") + (i + 1);
    name.setAttribute("aria-label", name.placeholder);
    name.maxLength = 16;
    name.value = player.name;
    const level = document.createElement("button");
    level.type = "button";
    level.className = "party-level";
    level.setAttribute("aria-haspopup", "dialog");
    const display = (lv: AssistLevel) => {
      level.value = String(lv);
      level.textContent = assistLabel(lv, sv);
      level.setAttribute("aria-label", (name.value || name.placeholder) + " · " + level.textContent);
    };
    display(playerAssistLevel(i));
    name.oninput = () => display(Number(level.value) as AssistLevel);
    level.onclick = () => chooseAssist(level, name.value.trim() || name.placeholder, Number(level.value) as AssistLevel, display);
    const hcp = document.createElement("input");
    hcp.type = "number";
    hcp.inputMode = "decimal";
    hcp.min = "0";
    hcp.max = "54";
    hcp.step = "0.1";
    hcp.setAttribute("aria-label", name.placeholder + " HCP");
    hcp.value = String(player.hcp);
    row.append(name, level, hcp);
    dialog.querySelector(".party-seats")!.append(row);
    return { row, number, name, level, hcp };
  });
  const refresh = () => seats.forEach(({ row, number, hcp }, i) => {
    row.hidden = hcp.disabled = i >= count;
    number.setAttribute("aria-pressed", String(count === i + 1));
  });
  refresh();
  dialog.addEventListener("keydown", e => {
    e.stopPropagation();
    if (e.key === "Enter" && e.target instanceof HTMLInputElement) {
      e.preventDefault();
      if (dialog.querySelector("form")!.reportValidity()) dialog.close("save");
    }
  });
  dialog.onclose = () => {
    if (dialog.returnValue === "save" && (!round || round.canSave(count))) {
      seats.slice(0, count).forEach(({ name, level, hcp }, i) =>
        setRoundPlayer(i, { name: name.value.trim(), hcp: Number(hcp.value), assist: Number(level.value) as AssistLevel }));
      setPartyCount(count);
      setGolfLaunchOptions({ playerCount: count });
      if (!round) button.textContent = partyLabel();
      onSave?.(count);
    }
    dialog.remove();
    button.focus();
  };
  document.body.append(dialog);
  dialog.showModal();
}
