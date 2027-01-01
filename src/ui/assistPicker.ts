import { getLocale } from "../i18n/index";
import { ASSIST_LEVELS, getBallDynamics, type AssistLevel } from "../modes/fantasy/course/ballDynamics";

const choices = [
  ["Vuxen · Pro", "Adult · Pro", "Du styr riktning, skruv och längd själv.", "You control direction, spin and distance."],
  ["Klubb", "Club", "Lite rakare slag med mindre skruv. Ingen extra längd.", "Slightly straighter shots with less spin. No extra distance."],
  ["Barn", "Kids", "Hjälp med riktning och fart. Större kopp och skydd mot för långa puttar.", "Help with aim and speed. A wider cup and protection against long putts."],
  ["Super", "Super", "Mer hjälp att slå rakt. Korta slag får extra längd mot green.", "Stronger aim correction. Short shots get extra carry towards the green."],
  ["Magnet", "Magnet", "Mest hjälp. Bollen dras mot flaggan i luften och när den rullar.", "Maximum help. The ball curves towards the flag in flight and on the ground."],
] as const;

export function assistLabel(level: AssistLevel, sv: boolean) {
  return choices[level - 1][sv ? 0 : 1];
}

export function chooseAssist(
  trigger: HTMLElement, name: string, level: AssistLevel,
  select: (next: AssistLevel) => void, useDefault?: () => void,
) {
  const sv = getLocale() === "sv";
  const modal = document.createElement("dialog");
  modal.className = "assist-picker";
  modal.setAttribute("aria-labelledby", "assist-title");
  modal.innerHTML = `<header><div><small></small><h2 id="assist-title">${sv ? "Välj slaghjälp" : "Choose assistance"}</h2></div>
    <button type="button" aria-label="${sv ? "Stäng" : "Close"}">×</button></header>
    <p>${sv ? "På golfbanan ändrar slaghjälp hur bollen spelas. HCP justerar bara resultatet." : "On the course, assistance changes how the ball plays. HCP only adjusts scoring."}</p>
    <div class="assist-options"></div>
    <footer>${sv ? "Minispel anpassar hjälpen efter spelet." : "Mini-games adapt the help to each game."}</footer>`;
  modal.querySelector("small")!.textContent = name;
  modal.querySelector("header button")!.addEventListener("click", () => modal.close());
  const list = modal.querySelector(".assist-options")!;
  for (const lv of ASSIST_LEVELS) {
    const option = document.createElement("button");
    option.type = "button";
    option.setAttribute("aria-pressed", String(lv === level));
    option.autofocus = lv === level;
    option.innerHTML = `<span>${lv}</span><div><strong>${assistLabel(lv, sv)}</strong><div>${choices[lv-1][sv ? 2 : 3]}</div></div><b aria-hidden="true">${lv === level ? "✓" : ""}</b>`;
    option.onclick = () => modal.close(String(lv));
    list.append(option);
  }
  if (useDefault) {
    const reset = document.createElement("button");
    reset.type = "button";
    reset.textContent = (sv ? "Följ rundan · " : "Use round setting · ") + assistLabel(getBallDynamics().assist, sv);
    reset.onclick = () => modal.close("default");
    list.append(reset);
  }
  modal.onkeydown = e => e.stopPropagation();
  modal.onclick = e => {
    e.stopPropagation();
    const r = modal.getBoundingClientRect();
    if (e.target === modal && (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom)) modal.close();
  };
  modal.onclose = () => {
    const result = modal.returnValue;
    modal.remove();
    trigger.focus();
    if (result === "default") useDefault?.();
    else if (result) select(Number(result) as AssistLevel);
  };
  document.body.append(modal);
  modal.showModal();
}
