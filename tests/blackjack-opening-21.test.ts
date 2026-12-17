import assert from "node:assert/strict";
import { test } from "node:test";
import { Blackjack } from "../server/cards.ts";
import { rankResult } from "../server/rank-adapters.ts";

test("all opening 21s lock independently before the first live seat acts", () => {
  // A+10, 8+8, A+10, 9+9; draw 5 then 10 from the stock's end.
  const g = new Blackjack(
    ["a", "b", "c", "d"],
    [0, 9, 7, 20, 13, 22, 8, 21, 10, 4],
  );
  assert.deepEqual(g.states, ["held", "playing", "held", "playing"]);
  assert.equal(g.turn, 1);
  assert.equal(g.result, undefined);
  assert.equal(rankResult("blackjack", g), undefined);
  assert.deepEqual(g.view(0).moves, []);
  assert.equal(g.view(0).blackjack?.score, 21);
  assert.equal(g.view(1).stats[0].cards, undefined);
  assert.equal(g.view(1).stats[2].cards, undefined);
  assert.equal(g.view(1).blackjack?.states[2], "playing");
  assert.equal(g.view(2).blackjack?.states[2], "held");
  assert(g.act(1, "hit"));
  assert.equal(g.turn, 3);
  assert.equal(g.states[1], "held");
  assert.equal(g.result, undefined);
  assert.equal(rankResult("blackjack", g), undefined);
  assert(g.act(3, "hit"));
  assert.deepEqual(g.states, ["held", "held", "held", "bust"]);
  assert.deepEqual(g.outcomes, ["draw", "draw", "draw", "loss"]);
  assert.ok(rankResult("blackjack", g));
  assert.equal(g.view(0).blackjack?.revealed, true);
  assert.deepEqual(g.view(0).stats[1].cards, [7, 20, 4]);
});

test("an opening 21 in the final seat waits while the first seat chooses", () => {
  const g = new Blackjack(["a", "b"], [7, 20, 0, 9]);
  assert.deepEqual(g.states, ["playing", "held"]);
  assert.equal(g.turn, 0);
  assert.equal(g.result, undefined);
  assert(g.act(0, "stand"));
  assert.deepEqual(g.outcomes, ["loss", "win"]);
});

test("all natural 21 seats finish in a tie without offering either a move", () => {
  const g = new Blackjack(["a", "b", "c"], [0, 9, 13, 22, 26, 35]);
  assert.deepEqual(g.states, ["held", "held", "held"]);
  assert.deepEqual(g.outcomes, ["draw", "draw", "draw"]);
  assert.equal(g.view(0).moves.length, 0);
  assert.equal(g.view(1).blackjack?.revealed, true);
  assert.ok(rankResult("blackjack", g));
});
