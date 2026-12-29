// Click to launch on the golf course is never more than 700 ms, even for the slow searches (hole 7 far).
import { fresh, inner } from "./clickAimTest.mjs";
const { setGolfLaunchOptions } = await import("../src/modes/fantasy/course/golfLaunchOptions.ts");
document.createTextNode = (t) => ({ textContent: t });
const hole = Number(process.argv[2] ?? 7);
setGolfLaunchOptions({ startHole: hole });
const W = 1920, H = 1080;
const pts = [[0.5, 0.42], [0.5, 0.62], [0.33, 0.55], [0.67, 0.55], [0.5, 0.3]];
let worst = 0, fail = 0;
for (const [fx, fy] of pts) {
  // A flag click can hole out. The next click would advance to another hole.
  // Time each launch from the same tee, with a fresh camera and lie.
  const mode = await fresh("autumn-ridge");
  const m = inner(mode);
  const px = fx * W, py = fy * H;
  const t0 = performance.now();
  m.onCanvasPointer({ button: 0, shiftKey: true, clientX: px, clientY: py, preventDefault() {}, stopPropagation() {} });
  let launched = -1;
  for (let i = 0; i < 60 * 40; i++) {
    mode.update(1 / 60);
    if (m.inFlight) { launched = performance.now() - t0; break; }
    // real time passes between frames too
    await new Promise((r) => setTimeout(r, 4));
  }
  let rest = null;
  for (let i = 0; i < 60 * 40 && m.inFlight; i++) mode.update(1 / 60);
  rest = m.ballPos ? [m.ballPos.x, m.ballPos.z].map((v) => +v.toFixed(1)) : null;
  worst = Math.max(worst, launched);
  if (!(launched >= 0 && launched <= 700)) fail++;
  console.log(`hole ${hole} click ${Math.round(px)},${Math.round(py)} launch ${launched.toFixed(0)} ms rest ${JSON.stringify(rest)}`);
}
console.log(`worst ${worst.toFixed(0)} ms ${fail ? "FAIL" : "OK"}`);
process.exit(fail ? 1 : 0);
