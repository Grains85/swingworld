import "./style.css";
import { installKidsPlayHud } from "./ui/kidsPlayHud";
import { Game } from "./core/Game";

const canvas = document.querySelector("#view");
const ui = document.querySelector("#ui");
if (!(canvas instanceof HTMLCanvasElement) || !(ui instanceof HTMLElement)) {
  throw new Error("Swingworld kunde inte starta");
}

const game = new Game(canvas, ui);
void game.boot();
installKidsPlayHud();
