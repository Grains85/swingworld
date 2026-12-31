import assert from "node:assert/strict";
import { greenExit, juniorPuttSpeed, juniorApproachSpeed } from "../src/modes/fantasy/course/juniorPace.ts";

// A long, narrow green. The relevant edge depends on the shot direction.
const inside = (x, z) => (x / 8) ** 2 + (z / 15) ** 2 <= 1;
assert(Math.abs(greenExit(0, 0, 1, 0, inside) - 8.2) < 1e-8);
assert(Math.abs(greenExit(0, 0, 0, 1, inside) - 15.2) < 1e-8);
const edge = greenExit(7.8, 0, 1, 0, inside);
assert(juniorPuttSpeed(55, 3, 8, edge) < 1);
assert(juniorPuttSpeed(.25, 3, 8, 10) > 2.7);
assert.equal(juniorPuttSpeed(3, 3, 8, 10), 3);
const total = v => v * v / 4;
for (const pin of [4, 25, 70, 180, 400]) {
  for (const raw of [2, 5, 15, 30, 60]) {
    const speed = juniorApproachSpeed(raw, raw * 2, undefined, pin, 8, total);
    assert(total(speed) <= pin + 7.2);
    assert(total(speed) <= total(raw) * 3);
    assert(speed <= raw * 2);
  }
}
assert(total(juniorApproachSpeed(10, 30, 4, 120, 10, total)) <= 12);
assert.equal(juniorApproachSpeed(10, 10, 25, 25, 10, total), 10);
console.log("Junior pace OK");
