import test from "node:test";
import assert from "node:assert/strict";
import { OldMaid } from "../server/oldmaid.ts";
import { withoutCardHints, supportsCardHints } from "../shared/card-hints.ts";
function game() {
  const g = new OldMaid(["a", "b", "c"]);
  g.phase = "draw";
  g.hands = [
    [0, 2],
    [13, 4],
    [17, 52],
  ];
  g.turn = 0;
  g.target = 1;
  return g;
}
test("draw retains an actual matching pair privately until the actor manually discards; no premature next pick", () => {
  const g = game(),
    draw = g.view(0).moves[0].key;
  assert(g.act(0, draw));
  assert.equal(g.phase, "discard");
  assert.equal(g.turn, 0);
  assert.deepEqual(g.hands[0], [0, 2, 13]);
  assert.equal(g.view(1).maid!.discards.length, 0);
  assert.equal(g.view(1).moves.length, 0);
  assert.equal(g.view(1).maid!.pairKey, undefined);
  assert.deepEqual(g.view(1).maid!.pairs, []);
  assert(!g.act(0, draw));
  assert(!g.acceptsConcurrent(0, draw));
  assert(!g.act(1, g.view(0).moves[0].key));
  const pending = g.view(0).moves[0].key;
  assert(g.act(2, g.view(2).maid!.shuffleKey!));
  assert(g.acceptsConcurrent(0, pending));
  assert(g.act(0, pending));
  assert.equal(g.phase, "draw");
  assert.equal(g.turn, 1);
  assert.equal(g.target, 2);
  assert.deepEqual(g.view(2).maid!.discards, [
    { seq: 1, actor: 0, cards: [0, 13] },
  ]);
  assert(!g.act(0, pending));
});
test("hints OFF strips suggestions from wire while preserving blind manual attempts, stale protection and original snapshot", () => {
  const g = game();
  g.act(0, g.view(0).moves[0].key);
  const raw = g.view(0),
    blind = withoutCardHints("oldmaid", raw, false)!;
  assert(supportsCardHints("oldmaid"));
  assert(raw.maid!.pairs.length);
  assert(raw.moves.length);
  assert.deepEqual(blind.moves, []);
  assert.deepEqual(blind.maid!.pairs, []);
  assert(blind.maid!.pairKey);
  const prefix = blind.maid!.pairKey!;
  assert(!g.act(0, prefix + ":0,1"));
  assert(!g.act(0, prefix + ":0,0"));
  assert.equal(g.phase, "discard");
  assert(g.act(0, prefix + ":0,2"));
  assert.equal(g.phase, "draw");
  assert(!g.act(0, prefix + ":0,2"));
  const h = game();
  h.phase = "prepare";
  h.hands = [
    [0, 13, 2],
    [1, 14],
    [3, 52],
  ];
  for (const seat of [0, 1]) {
    const masked = withoutCardHints("oldmaid", h.view(seat), false)!;
    assert.deepEqual(masked.moves, []);
    assert.deepEqual(masked.maid!.pairs, []);
    assert(h.act(seat, masked.maid!.pairKey + ":0,1"));
  }
  assert.equal(h.phase, "draw");
});
test("no match advances immediately; matching final draw cannot finish until manual discard", () => {
  const g = game();
  assert(g.act(0, g.view(0).moves[1].key));
  assert.equal(g.phase, "draw");
  assert.equal(g.turn, 1);
  const h = game();
  h.hands = [[0], [13, 52], []];
  assert(h.act(0, h.view(0).moves[0].key));
  assert.equal(h.result, undefined);
  assert.equal(h.seatFinished(0), false);
  assert.equal(h.phase, "discard");
  const pair = h.view(0).moves[0].key;
  assert(h.act(0, pair));
  assert.deepEqual(h.outcomes, ["win", "loss", "win"]);
  assert.equal(h.seatFinished(0), true);
});
test("shuffling while manually pairing invalidates only that private pair offer and never discards on its own", () => {
  const g = game();
  g.act(0, g.view(0).moves[0].key);
  const old = g.view(0).moves[0].key;
  assert(g.act(0, g.view(0).maid!.shuffleKey!));
  assert.equal(g.phase, "discard");
  assert.equal(g.turn, 0);
  assert(!g.act(0, old));
  assert.equal(g.view(0).maid!.discards.length, 0);
  assert(g.act(0, g.view(0).moves[0].key));
  assert.equal(g.phase, "draw");
});
