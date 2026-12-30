import { test } from "node:test";
import assert from "node:assert/strict";
import { checkTargets, materialFailure } from "./capture_check.mjs";

const job = {course:"autumn-ridge", holeNum:1, style:"sommar", views:["tee","green"]};
test("preflight catches even the last stale image or timing file", () => {
  for (const suffix of [".png",".png.json"])
    assert.throws(() => checkTargets([job], "/shots", f => f.endsWith("autumn-ridge_h1_sommar_green"+suffix)), /fresh output/);
});
test("duplicate outputs fail without rejecting different seasons", () => {
  assert.throws(() => checkTargets([job,job], "/shots", () => false), /fresh output/);
  checkTargets([job,{...job, style:"host"}], "/shots", () => false);
});
test("Unreal fallback invalidates a benchmark", () => {
  assert.ok(materialFailure("LogMaterial: Warning: Material /Game/SW/M missing usage flag InstancedStaticMeshes! Default Material will be used in game."));
  assert.ok(materialFailure("Failed to compile Material /Game/SW/M"));
  assert.equal(materialFailure("LogMaterial: Display: Compiled material"),false);
});
