import assert from "node:assert/strict";
import test from "node:test";
import { getYutLaunch } from "../web/yut-gesture.ts";

test("Yut accepts a deliberate upward swipe, not a tap, side drag or down drag", () => {
  for (const [x, y] of [
    [0, 0],
    [4, -8],
    [100, -35],
    [12, 50],
  ])
    assert.equal(getYutLaunch(x, y, 400, 250, 155), undefined);
  assert(getYutLaunch(15, -70, 400, 250, 215));
  assert(getYutLaunch(-13, -30, 90, 65, 133));
});
