import assert from "node:assert/strict";
import test from "node:test";
import { Shed } from "../server/cards.ts";
import { withoutCardHints } from "../shared/card-hints.ts";
function fixture(one = true) {
  const g = new Shed(["솔", "달", "별"], one);
  g.hands = [
    [4, 5],
    [17, 18],
    [30, 31],
  ];
  g.stock = [40, 41, 42];
  g.discard = [3];
  g.suit = 0;
  return g;
}
const calls = (g: Shed) => g.view(0).shedding!.calls!;
test("one-card: all seats see one target; owner declaration is off-turn and only once", () => {
  const g = fixture();
  assert(g.act(0, "card:4"));
  const key = calls(g)[0].key;
  for (let i = 0; i < 3; i++)
    assert(g.view(i).moves.some((m) => m.key === key));
  assert(g.act(0, key));
  assert.equal(g.turn, 1);
  assert.equal(g.hands[0].length, 1);
  assert.deepEqual(calls(g), []);
  assert.deepEqual(g.view(0).shedding!.declared, [0]);
  assert(!g.act(1, key));
  assert(!g.act(0, key));
});
test("one-card: opponent catches exactly one, unchanged attack/suit/turn and no repeated penalty", () => {
  const g = fixture();
  g.hands[0] = [0, 5];
  assert(g.act(0, "card:0"));
  const key = calls(g)[0].key;
  assert(g.act(2, key));
  assert.equal(g.hands[0].length, 2);
  assert.equal(g.stock.length, 2);
  assert.equal(g.cue.actor, 0); // Card animation follows the recipient, not the caller.
  assert.equal(g.attack, 3);
  assert.equal(g.suit, 0);
  assert.equal(g.turn, 1);
  assert(!g.act(1, key));
  assert(!g.act(0, key));
  assert.equal(g.hands[0].length, 2);
});
test("one-card: invalid seat, guessed/stale/previous-match keys rejected; no private hand in call data", () => {
  const g = fixture();
  g.act(0, "card:4");
  const key = calls(g)[0].key;
  for (const n of [-1, 3, NaN, 1.2]) assert(!g.act(n, key));
  assert(!g.act(1, key + "x"));
  const h = fixture();
  h.act(0, "card:4");
  assert(!h.act(1, key));
  assert.deepEqual(Object.keys(calls(g)[0]).sort(), ["key", "target"]);
  assert.equal(g.view(2).hand!.length, 2);
  assert(g.view(2).stats[0].cards === undefined);
});
test("one-card: multiple players have independent races; unrelated revisions do not invalidate them", () => {
  const g = fixture();
  g.act(0, "card:4");
  const a = calls(g)[0].key;
  g.act(1, "card:17");
  assert.equal(calls(g).length, 2);
  const b = calls(g).find((c) => c.target === 1)!.key;
  assert(g.acceptsConcurrent(2, a));
  assert(g.act(2, a));
  assert(g.act(1, b));
  assert.equal(g.hands[0].length, 2);
  assert.equal(g.hands[1].length, 1);
});
test("one-card: hand change invalidates old race; future one-card hand gets new key", () => {
  const g = fixture();
  g.act(0, "card:4");
  const first = calls(g)[0].key;
  g.turn = 0;
  assert(g.act(0, "draw"));
  assert(!g.act(1, first));
  g.turn = 0;
  g.suit = 0;
  assert(g.act(0, "card:5"));
  const next = calls(g)[0].key;
  assert.notEqual(next, first);
  assert(g.act(0, next));
});
test("one-card: K extra turn cannot finish before calling, and seven suit choice remains available", () => {
  const g = fixture();
  g.hands[0] = [12, 5];
  assert(g.act(0, "card:12"));
  assert.equal(g.turn, 0);
  assert(!g.act(0, "card:5"));
  assert(g.act(0, calls(g)[0].key));
  assert(g.act(0, "card:5"));
  assert(g.result);
  assert.equal(g.view(1).moves.length, 0);
  const h = fixture();
  h.hands[0] = [6, 5];
  h.act(0, "card:6");
  const key = calls(h)[0].key;
  assert(h.choosing);
  assert(h.act(2, key));
  assert(h.choosing);
  assert(h.act(0, "suit:2"));
  assert.equal(h.suit, 2);
  assert.equal(h.turn, 1);
});
test("one-card: recycle discards for penalty, preserve top, no stock gives disclosed exemption", () => {
  const g = fixture();
  g.stock = [];
  g.act(0, "card:4");
  assert(g.act(1, calls(g)[0].key));
  assert.deepEqual(g.discard, [4]);
  assert.deepEqual(g.hands[0], [5, 3]);
  const h = fixture();
  h.stock = [];
  h.act(0, "card:4");
  h.discard = [4];
  assert(h.act(2, calls(h)[0].key));
  assert.equal(h.hands[0].length, 1);
  assert.equal(calls(h).length, 0);
  assert.equal(h.view(0).shedding!.callResult!.drawn, 0);
});
test("one-card: hints off retains calls and prevents last-card bypass; Crazy Eights unchanged", () => {
  const g = fixture();
  g.act(0, "card:4");
  g.turn = 0;
  const t = withoutCardHints("one", g.view(0), false)!;
  assert(t.moves.some((m) => m.key.startsWith("oneCall:")));
  assert(!g.act(0, "card:5"));
  const h = fixture(false);
  h.act(0, "card:4");
  assert.equal(h.view(0).shedding!.calls, undefined);
  h.turn = 0;
  assert(h.act(0, "card:5"));
  assert(h.result);
});
