/**
 * One small yes / no question in the game's own look, for the few things that should not happen on a
 * single stray press — leaving a round that is being played. Enter or the primary button answers yes,
 * Escape or the other button answers no. Only one can be open at a time.
 */
let open: { close: (answer: boolean) => void } | null = null;

export function isConfirmOpen(): boolean {
  return open !== null;
}

export function askConfirm(opts: { title: string; text: string; yes: string; no: string }): Promise<boolean> {
  if (typeof document === "undefined" || !document.body) return Promise.resolve(true);
  if (open) open.close(false);
  return new Promise<boolean>((resolve) => {
    const back = document.createElement("div");
    back.className = "sw-confirm";
    back.innerHTML =
      '<div class="sw-confirm-card" role="dialog" aria-modal="true">' +
      '<h2 class="sw-confirm-title"></h2><p class="sw-confirm-text"></p>' +
      '<div class="sw-confirm-actions"><button type="button" class="sw-confirm-no"></button><button type="button" class="sw-confirm-yes"></button></div>' +
      "</div>";
    (back.querySelector(".sw-confirm-title") as HTMLElement).textContent = opts.title;
    (back.querySelector(".sw-confirm-text") as HTMLElement).textContent = opts.text;
    const yes = back.querySelector(".sw-confirm-yes") as HTMLButtonElement;
    const no = back.querySelector(".sw-confirm-no") as HTMLButtonElement;
    yes.textContent = opts.yes;
    no.textContent = opts.no;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        e.stopImmediatePropagation();
        close(false);
      } else if (e.key === "Enter") {
        e.preventDefault();
        e.stopImmediatePropagation();
        close(true);
      }
    };
    const close = (answer: boolean) => {
      window.removeEventListener("keydown", onKey, true);
      back.remove();
      open = null;
      resolve(answer);
    };
    open = { close };
    yes.addEventListener("click", () => close(true));
    no.addEventListener("click", () => close(false));
    back.addEventListener("pointerdown", (e) => {
      e.stopPropagation();
      if (e.target === back) close(false);
    });
    window.addEventListener("keydown", onKey, true);
    document.body.appendChild(back);
    no.focus();
  });
}
