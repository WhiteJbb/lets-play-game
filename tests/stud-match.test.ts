import test from "node:test";
import assert from "node:assert/strict";
import { Stud } from "../server/stud.ts";
import { sum, seq } from "../server/core.ts";
import { rankResult } from "../server/rank-adapters.ts";

const check = (g: Stud) => {
  assert.equal(sum(g.chips) + g.pot, 40 * g.n);
  assert(g.chips.every((c) => Number.isInteger(c) && c >= 0));
};
const step = (g: Stud, key?: string) => {
  const m = g.view(g.turn).moves;
  assert(m.length);
  assert(g.act(g.turn, key ?? m[0].key));
  check(g);
};
const finishHand = (g: Stud) => {
  for (let i = 0; !g.between && !g.result && i < 100; i++) step(g, "call");
  assert(g.between || g.result);
};
const hands = [
  [0, 1, 2, 3, 4, 18, 32],
  [12, 25, 38, 51, 5, 19, 33],
  [11, 24, 37, 10, 23, 20, 34],
];
function staged(committed: number[], chips: number[]) {
  const g = new Stud(committed.map((_, i) => "P" + i));
  g.hands = hands.map((h) => [...h]);
  g.street = 7;
  g.committed = [...committed];
  g.chips = [...chips];
  g.paid = [...committed];
  g.folded.fill(false);
  g.eliminated.fill(false);
  return g;
}

test("Stud carries chips and privacy through fresh deck/hand; only final match is rankable", () => {
  const g = new Stud(["A", "B"]);
  finishHand(g);
  assert(g.between);
  assert(!g.result);
  assert.equal(rankResult("stud", g), undefined);
  const prior = [...g.chips],
    key = g.legal()[0].key;
  step(g, key);
  assert.equal(g.handNumber, 2);
  assert(!g.act(g.turn, key));
  assert(!g.reveal);
  assert(!g.verdict);
  assert.deepEqual(g.view(0).stats[1].cards?.slice(0, 2), [-1, -1]);
  assert(g.chips.every((c, i) => c === prior[i] - 1 || c === prior[i] - 2));
});
test("Stud side pots limit short-stack winnings, conserve chips and retain two survivors", () => {
  const g = staged([10, 30, 30], [0, 0, 50]);
  g.finish();
  assert.deepEqual(g.payouts, [30, 40, 0]);
  assert.deepEqual(g.chips, [30, 40, 50]);
  assert(g.between);
  check(g);
});
test("Stud unmatched excess is returned; tied pots use seat order only for odd chip", () => {
  const g = staged([10, 20, 30], [0, 0, 60]);
  g.finish();
  assert.deepEqual(g.payouts, [30, 20, 10]);
  check(g);
  const tie = staged([3, 3, 3], [37, 37, 37]);
  tie.hands = [
    [0, 14, 28, 42, 4, 22, 37],
    [13, 27, 41, 3, 17, 35, 50],
    hands[2],
  ];
  tie.folded[2] = true;
  tie.finish();
  assert.deepEqual(tie.payouts, [5, 4, 0]);
  assert(!tie.result);
  check(tie);
});
test("Stud eliminated seats are skipped next hand, but all-in seats are not finished early", () => {
  const g = staged([10, 30, 30], [0, 0, 50]);
  g.hands = [hands[2], hands[0], hands[1]];
  assert(!g.seatFinished(0));
  g.finish();
  assert(g.seatFinished(0));
  assert(g.between);
  step(g);
  assert.deepEqual(g.hands[0], []);
  assert.equal(g.chips[0], 0);
  assert(!g.pending.has(0));
  assert.equal(g.view(0).moves.length, 0);
  check(g);
});
test("Stud short ante and bring-in cannot create negative chips; all-ins run out all streets", () => {
  const g = new Stud(["A", "B", "C"]);
  g.chips = [1, 1, 118];
  g.committed.fill(0);
  g.beginHand();
  // two seats are all in from ante; one funded seat need only match any due.
  if (!g.between && !g.result) finishHand(g);
  assert.equal(g.street, 7);
  check(g);
});
test("Stud short all-in raises do not reopen a player who already called", () => {
  const g = new Stud(["A", "B", "C"]);
  g.street = 5;
  g.paid = [2, 2, 2];
  g.committed = [2, 2, 2];
  g.chips = [50, 1, 63];
  g.actedAt = [2, undefined, 2];
  g.turn = 1;
  g.pending = new Set([1]);
  g.raises = 0;
  step(g, "raise");
  assert.equal(g.raises, 0);
  assert.equal(g.turn, 2);
  assert(!g.legal().some((m) => m.key === "raise"));
  step(g, "call");
  assert.equal(g.turn, 0);
  assert(!g.legal().some((m) => m.key === "raise"));
});
test("Stud cannot overbet a lone all-in opponent, and fold settlement does not reveal private cards", () => {
  const g = new Stud(["A", "B"]);
  g.chips = [78, 0];
  g.committed = [1, 1];
  g.paid = [0, 1];
  g.turn = 0;
  g.pending = new Set([0]);
  assert(!g.legal().some((m) => m.key === "raise"));
  step(g, "call");
  assert.equal(g.street, 7);
  const f = new Stud(["A", "B"]);
  const loser = f.turn;
  step(f, "fold");
  assert(!f.reveal);
  assert(f.between);
  assert.deepEqual(f.view(loser).stats[1 - loser].cards?.slice(0, 2), [-1, -1]);
});
test("Stud 2–6 seat complete stack matches conserve every chip, settle once, bounded with escalating ante", () => {
  for (let n = 2; n <= 6; n++)
    for (let run = 0; run < 8; run++) {
      const g = new Stud(seq(n).map(String));
      let count = 0;
      while (!g.result && count++ < 10000) {
        const moves = g.legal();
        const pick =
          run % 2
            ? (moves.find((m) => m.key === "raise") ?? moves[0])
            : moves[0];
        step(g, pick.key);
      }
      assert(g.result, `${n} seats`);
      assert.equal(g.chips.filter((c) => c > 0).length, 1);
      assert(rankResult("stud", g));
      assert(g.outcomes?.filter((o) => o === "win").length === 1);
      const old = [...g.chips];
      g.finish();
      assert.deepEqual(g.chips, old);
    }
});
