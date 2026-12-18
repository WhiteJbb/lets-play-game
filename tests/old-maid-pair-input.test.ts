import test from "node:test";
import assert from "node:assert/strict";
import { maidPairPlacement } from "../web/maid-pair-input.ts";

test("a second visible matching card completes the pair, mismatches retain the first", () => {
  const hand = [0, 2, 13, 26, 52];
  assert.deepEqual(maidPairPlacement(hand, undefined, 0), {
    kind: "first",
    cards: [0],
  });
  assert.deepEqual(maidPairPlacement(hand, 0, 2), {
    kind: "reject",
    cards: [0],
  });
  assert.deepEqual(maidPairPlacement(hand, 0, 13), {
    kind: "pair",
    cards: [0, 13],
  });
  assert.deepEqual(maidPairPlacement(hand, 0, 26), {
    kind: "pair",
    cards: [0, 26],
  });
  assert.deepEqual(maidPairPlacement(hand, 0, 52), {
    kind: "reject",
    cards: [0],
  });
  assert.deepEqual(maidPairPlacement(hand, 52, 0), {
    kind: "reject",
    cards: [52],
  });
});
test("duplicate drops cannot create pairs; click removal and changed hands recover safely", () => {
  assert.deepEqual(maidPairPlacement([0, 13], 0, 0), {
    kind: "ignore",
    cards: [0],
  });
  assert.deepEqual(maidPairPlacement([0, 13], 0, 0, true), {
    kind: "remove",
    cards: [],
  });
  assert.deepEqual(maidPairPlacement([0, 13], 0, 26), {
    kind: "ignore",
    cards: [0],
  });
  assert.deepEqual(maidPairPlacement([13, 26], 0, 26), {
    kind: "first",
    cards: [26],
  });
});
test("every accepted pair is distinct, owned, non-joker and equal rank, independent of hints", () => {
  const hand = Array.from({ length: 53 }, (_, i) => i);
  for (const a of hand)
    for (const b of hand) {
      const p = maidPairPlacement(hand, a, b);
      assert.equal(
        p.kind === "pair",
        a !== b && a < 52 && b < 52 && a % 13 === b % 13,
      );
      if (p.kind === "reject") assert.deepEqual(p.cards, [a]);
    }
});
