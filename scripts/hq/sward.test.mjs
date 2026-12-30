import assert from "node:assert/strict";
import { test } from "node:test";
import { swardTga } from "./bake_nap.mjs";

test("the turf bake produces repeatable top-down 24-bit TGA data", () => {
  const size = 1024;
  const image = swardTga();
  assert.equal(image[2], 2);
  assert.equal(image.readUInt16LE(12), size);
  assert.equal(image.readUInt16LE(14), size);
  assert.equal(image[16], 24);
  assert.equal(image[17], 32);
  assert.equal(image.length, 18 + size * size * 3);
  assert.deepEqual(image, swardTga());
  // Both variation maps should join at their edges like neighbouring texels.
  for (const channel of [1, 2]) {
    const read = (x, y) => image[18 + 3 * (x + size * y) + channel];
    let span = 0, across = 0, inside = 0;
    for (let i = 0; i < size; i++) {
      for (const at of [(n) => read(n, i), (n) => read(i, n)]) {
        across += Math.abs(at(0) - at(size - 1));
        inside += Math.abs(at(1) - at(0));
        span += Math.abs(at(0) - at(size / 2));
      }
    }
    assert.ok(span > size * 20);
    assert.ok(across < 1.5 * inside);
  }
});
