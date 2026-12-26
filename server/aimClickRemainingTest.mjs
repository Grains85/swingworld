// Remaining distance to the pin from a clicked aim point (aimClickMarker.ts).
// Run: node server/aimClickRemainingTest.mjs
import assert from "node:assert/strict";
import { registerHooks } from "node:module";

registerHooks({
  resolve(id, context, next) {
    return next(id.startsWith(".") && !/\.\w+$/.test(id) ? id + ".ts" : id, context);
  },
});

const { formatAimClickRemaining, formatAimClickDistance } = await import("../src/modes/fantasy/course/aimClickMarker.ts");

let passed = 0;
const ok = (name, fn) => { fn(); passed++; console.log("ok  " + name); };

ok("swedish remaining line", () => {
  assert.equal(formatAimClickRemaining(118.4, true, true), "118 m kvar");
});
ok("english remaining line", () => {
  assert.equal(formatAimClickRemaining(118.4, false, false), "118 m to pin");
});
ok("short remaining keeps one decimal with comma in swedish", () => {
  assert.equal(formatAimClickRemaining(12.34, true, true), "12,3 m kvar");
  assert.equal(formatAimClickRemaining(12.34, false, false), "12.3 m to pin");
});
ok("hidden when clicked on the flagstick (< 0.5 m) or invalid", () => {
  assert.equal(formatAimClickRemaining(0.2, true, true), "");
  assert.equal(formatAimClickRemaining(Number.NaN, true, true), "");
});
ok("plain latin text only (Unreal HUD font)", () => {
  assert.match(formatAimClickRemaining(95, true, true), /^[\x20-\x7e]+$/);
  assert.match(formatAimClickRemaining(95, false, false), /^[\x20-\x7e]+$/);
});
ok("distance formatting unchanged", () => {
  assert.equal(formatAimClickDistance(195.2, true), "195 m");
});
console.log(passed + " passed");
