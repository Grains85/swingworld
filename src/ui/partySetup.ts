import { getParty, setPartyCount } from "../core/party";
import { isKidsMode, setPlayerProfile } from "../core/playerProfile";
import { getLocale } from "../i18n/index";
import { getRoundSetup, setRoundPlayer } from "../modes/fantasy/course/roundSetup";
import { setGolfLaunchOptions } from "../modes/fantasy/course/golfLaunchOptions";
import type { AssistLevel } from "../modes/fantasy/course/ballDynamics";

export function partyLabel() {
  const count = getParty().count;
  return count + (getLocale() === "sv" ? " spelare" : count === 1 ? " player" : " players");
}

export function editParty(button: HTMLButtonElement) {
  const sv = getLocale() === "sv";
  const dialog = document.createElement("dialog");
  dialog.className = "party-setup";
  dialog.setAttribute("aria-labelledby", "party-title");
  dialog.innerHTML = `<form method="dialog">
    <h2 id="party-title">${sv ? "Vilka spelar?" : "Who's playing?"}</h2>
    <div class="party-count" role="group" aria-label="${sv ? "Antal spelare" : "Player count"}"></div>
    <p>${sv ? "Namn · Slaghjälp · HCP" : "Name · Assistance · HCP"}</p>
    <div class="party-seats"></div>
    <small>${sv ? "Golf · HCP 0–54 avrundas till hela slag och fördelas efter hålindex." : "Golf · HCP 0–54 rounds to whole strokes allocated by hole index."}</small>
    <footer><button value="cancel" formnovalidate>${sv ? "Avbryt" : "Cancel"}</button>
    <button value="save">${sv ? "Klar" : "Done"}</button></footer>
  </form>`;
  let count = getParty().count;
  const levels = sv ? ["Vuxen · Pro", "Klubb", "Barn", "Super", "Magnet"] : ["Adult · Pro", "Club", "Kids", "Super", "Magnet"];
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
    const level = document.createElement("select");
    level.setAttribute("aria-label", name.placeholder + (sv ? " slaghjälp" : " assistance"));
    levels.forEach((text, j) => level.add(new Option(text, String(j + 1))));
    level.value = String(player.assist ?? (isKidsMode() ? 3 : 1));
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
    if (dialog.returnValue === "save") {
      seats.slice(0, count).forEach(({ name, level, hcp }, i) =>
        setRoundPlayer(i, { name: name.value.trim(), hcp: Number(hcp.value), assist: Number(level.value) as AssistLevel }));
      setPartyCount(count);
      // The first player sets the menu look. Individual shots use their own seat.
      setPlayerProfile(Number(seats[0].level.value) >= 3 ? "kids" : "adult");
      setGolfLaunchOptions({ playerCount: count });
      button.textContent = partyLabel();
    }
    dialog.remove();
    button.focus();
  };
  document.body.append(dialog);
  dialog.showModal();
}
