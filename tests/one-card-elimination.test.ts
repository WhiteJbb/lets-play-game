import assert from "node:assert/strict";
import test from "node:test";
import { Shed } from "../server/cards.ts";
import { rankResult } from "../server/rank-adapters.ts";
import { COLOR_JOKER } from "../shared/games.ts";
const range = (n: number, first = 0) =>
  Array.from({ length: n }, (_, i) => first + i);
function fixture(n = 3, one = true) {
  const g = new Shed(
    range(n).map((i) => "선수" + i),
    one,
  );
  g.hands = [
    range(19),
    ...range(n - 1).map((_, i) => [20 + i * 2, 21 + i * 2]),
  ];
  const used = new Set(g.hands.flat());
  g.discard = [COLOR_JOKER];
  used.add(COLOR_JOKER);
  g.stock = range(54).filter((c) => !used.has(c));
  g.suit = 0;
  return g;
}
const all = (g: Shed) =>
  [...g.hands.flat(), ...g.stock, ...g.discard].sort((a, b) => a - b);
test("20 inclusive: normal draw eliminates, privately recycles exactly and preserves top/suit", () => {
  const g = fixture();
  const before = all(g);
  assert(g.act(0, "draw"));
  assert.deepEqual([...g.eliminated], [0]);
  assert(g.seatFinished(0));
  assert.equal(g.hands[0].length, 0);
  assert.equal(g.turn, 1);
  assert.equal(g.top, COLOR_JOKER);
  assert.equal(g.suit, 0);
  assert.deepEqual(all(g), before);
  for (let i = 0; i < 3; i++) {
    assert.equal(g.view(i).stats[0].value, "20장 · 탈락");
    assert.equal(g.view(i).stats[0].hidden, 0);
    assert(!g.view(i).stats[0].cards);
  }
  assert.deepEqual(g.view(0).moves, []);
  assert.equal(g.result, undefined);
});
test("19 remains alive; stacked attack stops at20, clears attack and does not pass debt", () => {
  const g = fixture();
  g.hands[0].pop();
  assert(g.act(0, "draw"));
  assert.equal(g.hands[0].length, 19);
  assert.equal(g.eliminated.size, 0);
  g.turn = 0;
  g.attack = 19;
  const before = all(g);
  assert(g.act(0, "draw"));
  assert.equal(g.attack, 0);
  assert.equal(g.turn, 1);
  assert.equal(g.eliminated.size, 1);
  assert.deepEqual(all(g), before);
});
test("two seats: last survivor wins with cards still held and rank only records winner/loser", () => {
  const g = fixture(2);
  assert(g.act(0, "draw"));
  assert.deepEqual(g.outcomes, ["loss", "win"]);
  assert.equal(g.rankTerminal(), "last");
  const r = rankResult("one", g);
  assert(r);
  assert.equal(r.shape, "winnerOnly");
  assert.deepEqual(
    r.results.map((x) => x.outcome),
    ["loss", "win"],
  );
  assert(!g.act(1, "draw"));
  assert.deepEqual(g.view(0).moves, []);
});
test("live-seat traversal: skip/reverse and next ignore eliminated slots both directions", () => {
  const g = fixture(4);
  g.act(0, "draw");
  assert.equal(g.turn, 1);
  g.next(2);
  assert.equal(g.turn, 3);
  g.next();
  assert.equal(g.turn, 1);
  g.direction = -1;
  g.next();
  assert.equal(g.turn, 3);
  g.next(2);
  assert.equal(g.turn, 1);
});
test("eliminated observer cannot win a fresh concurrent declaration race", () => {
  const g = fixture();
  g.act(0, "draw");
  g.hands[1] = [20, 21];
  g.suit = 1;
  g.act(1, "card:20");
  const key = g.view(2).shedding!.calls![0].key;
  assert(!g.acceptsConcurrent(0, key));
  assert(!g.act(0, key));
  assert(!g.view(0).moves.length);
  assert(g.act(2, key));
  assert.equal(g.hands[1].length, 2);
});
test("deck exhaustion draws only available cards, no synthetic cards or false20", () => {
  const g = fixture();
  g.hands[0].pop();
  g.stock = [];
  g.discard = [0, COLOR_JOKER];
  g.attack = 12;
  const before = all(g);
  g.act(0, "draw");
  assert.equal(g.hands[0].length, 19);
  assert.equal(g.eliminated.size, 0);
  assert.deepEqual(all(g), before);
  assert.equal(g.attack, 0);
});
test("after elimination: empty-hand finish excludes zero-card eliminated seat from winners", () => {
  const g = fixture();
  g.act(0, "draw");
  g.hands[1] = [20];
  g.suit = 1;
  g.act(1, "card:20");
  assert.deepEqual(g.outcomes, ["loss", "win", "loss"]);
  assert.equal(rankResult("one", g)?.shape, "winnerOnly");
});
test("after elimination: blocked fallback counts live seats, no empty eliminated hand wins", () => {
  const g = fixture();
  g.act(0, "draw");
  g.stock = [];
  g.discard = [0];
  g.attack = 0;
  g.suit = 0;
  g.hands[1] = [17, 18];
  g.hands[2] = [30, 31];
  assert(g.act(1, "draw"));
  assert(!g.result);
  assert(g.act(2, "draw"));
  assert.deepEqual(g.outcomes, ["loss", "draw", "draw"]);
  assert(rankResult("one", g));
});
test("Crazy Eights unaffected beyond20", () => {
  const g = fixture(3, false);
  g.act(0, "draw");
  assert.equal(g.hands[0].length, 20);
  assert.equal(g.eliminated.size, 0);
  assert.equal(g.seatFinished(0), false);
  assert.equal(g.view(0).shedding!.handLimit, undefined);
});
test("actual J and Q skip busted players, suit choice remains live-seat only", () => {
  const g = fixture(4);
  g.act(0, "draw");
  g.hands[1] = [10, 8];
  g.suit = 0;
  assert(g.act(1, "card:10"));
  assert.equal(g.turn, 3);
  g.hands[3] = [11, 9];
  assert(g.act(3, "card:11"));
  assert.equal(g.turn, 2);
  assert.equal(g.direction, -1);
  g.hands[2] = [6, 4];
  assert(g.act(2, "card:6"));
  assert(g.choosing);
  assert.equal(g.turn, 2);
  assert(g.act(2, "suit:2"));
  assert.equal(g.turn, 1);
  assert(!g.choosing);
});
test("random legal games preserve all54 cards and never schedule busted seats", () => {
  for (let n = 2; n <= 6; n++)
    for (let game = 0; game < 6; game++) {
      const g = new Shed(
        range(n).map((i) => "친구" + i),
        true,
      );
      let seed = n * 107 + game;
      for (let ply = 0; ply < 10000 && !g.result; ply++) {
        assert(!g.eliminated.has(g.turn));
        assert.deepEqual(all(g), range(54));
        for (const i of g.eliminated) assert.equal(g.view(i).moves.length, 0);
        const moves = g.view(g.turn).moves;
        assert(moves.length);
        seed = (seed * 1664525 + 1013904223) >>> 0;
        assert(g.act(g.turn, moves[seed % moves.length].key));
      }
      assert(g.result);
      assert.deepEqual(all(g), range(54));
      assert(rankResult("one", g));
    }
});
