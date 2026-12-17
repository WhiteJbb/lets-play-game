import test from "node:test";
import assert from "node:assert/strict";
import { restingPose, topFace } from "../web/dice-court-webgl.ts";

test("every authoritative result is the top surface at any resting yaw", () => {
  for (let n = 1; n <= 6; n++)
    for (const radians of [-3.2, -0.65, 0, 0.37, 1.42, 2.78, 6.18])
      assert.equal(topFace(restingPose(n, radians)), n);
});
