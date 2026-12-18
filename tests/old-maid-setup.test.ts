import test from "node:test";
import assert from "node:assert/strict";
import { OldMaid } from "../server/oldmaid.ts";
import { playerCounts } from "../shared/games.ts";

function setup() {
  const g = new OldMaid(["솔", "달", "별"]);
  g.hands = [
    [0, 13, 2],
    [1, 14, 3],
    [4, 17, 52],
  ];
  g.phase = "prepare";
  g.turn = 0;
  return g;
}
test("all supported deals retain all 53 unique cards, one joker, and at most one card imbalance before manual pairing", () => {
  for (const n of playerCounts("oldmaid"))
    for (let run = 0; run < 30; run++) {
      const g = new OldMaid(Array.from({ length: n }, (_, i) => "p" + i));
      assert.equal(g.hands.flat().length, 53);
      assert.equal(new Set(g.hands.flat()).size, 53);
      assert.equal(g.hands.flat().filter((c) => c === 52).length, 1);
      assert(
        Math.max(...g.hands.map((h) => h.length)) -
          Math.min(...g.hands.map((h) => h.length)) <=
          1,
      );
      assert.equal(g.view(0).maid?.discards.length, 0);
    }
});
test("simultaneous preparation: own revision, no premature pick, exact two public faces, all-ready transition and no-pair auto-ready", () => {
  const g = setup(),
    keys = g.hands.map((_, i) => g.view(i).moves[0].key);
  assert(!g.act(1, keys[0]));
  assert(!g.act(0, "draw:0"));
  assert(g.act(2, keys[2]));
  assert(g.acceptsConcurrent(1, keys[1]));
  assert(g.act(1, keys[1]));
  assert.equal(g.phase, "prepare");
  assert.deepEqual(g.view(0).maid?.ready, [false, true, true]);
  assert.deepEqual(g.view(0).maid?.discards, [
    { seq: 1, actor: 2, cards: [4, 17] },
    { seq: 2, actor: 1, cards: [1, 14] },
  ]);
  assert(!g.act(2, keys[2]));
  assert(!g.view(0).maid?.discards.some((d) => d.cards.includes(52)));
  assert(g.act(0, keys[0]));
  assert.equal(g.phase, "draw");
  assert(g.view(0).moves.every((m) => m.key.startsWith("draw:")));
  assert(g.view(1).maid?.shuffleKey === undefined);
  assert(!g.act(0, keys[0]));
  const h = setup();
  h.hands[2] = [52];
  assert.equal(h.view(2).moves.length, 0);
  assert(h.view(2).maid?.ready[2]);
  assert(h.act(0, h.view(0).moves[0].key));
  assert(h.act(1, h.view(1).moves[0].key));
  assert.equal(h.phase, "draw");
});
test("shuffle retains own multiset, invalidates only own offers, and cannot alter the currently offered fan", () => {
  const g = setup(),
    pair = g.view(0).moves[0].key,
    shuffle = g.view(0).maid!.shuffleKey!;
  const foreign = g.view(1).moves[0].key;
  assert(!g.act(1, shuffle));
  const before = [...g.hands[0]].sort();
  assert(g.act(0, shuffle));
  assert.deepEqual([...g.hands[0]].sort(), before);
  assert(!g.act(0, pair));
  assert(!g.act(0, shuffle));
  assert(g.act(1, foreign));
  while (g.phase === "prepare")
    assert(g.act(g.turn, g.view(g.turn).moves[0].key));
  g.hands = [
    [0, 2],
    [3, 6],
    [4, 5, 52],
  ];
  g.turn = 0;
  g.target = 1;
  const draw = g.view(0).moves[0].key,
    free = g.view(2).maid!.shuffleKey!;
  assert.equal(g.view(1).maid?.shuffleKey, undefined);
  assert(g.act(2, free));
  assert(g.acceptsConcurrent(0, draw));
  assert(g.act(0, draw));
  assert(!g.acceptsConcurrent(0, draw));
  assert(!g.act(2, free));
  assert.equal(g.view(2).maid?.shuffleKey, undefined);
});
test("four-of-a-kind is two deliberate discards and malformed/duplicate slots never mutate", () => {
  const g = setup();
  g.hands[0] = [0, 13, 26, 39, 52];
  const key = g.view(0).moves[0].key;
  for (const malformed of [
    key.replace(/:\d,\d$/, ":0,0"),
    key.replace(/:\d,\d$/, ":0,4"),
    key + ",2",
  ])
    assert(!g.act(0, malformed));
  assert(g.act(0, key));
  assert.equal(g.hands[0].length, 3);
  assert(g.act(0, g.view(0).moves[0].key));
  assert.deepEqual(g.hands[0], [52]);
  assert.equal(g.view(0).maid?.discards.length, 2);
  const publicView = g.view(1);
  assert(!("hands" in publicView));
  assert(publicView.stats.every((s) => !s.cards));
  assert(
    !publicView.maid?.pairs.some((p) =>
      p.key.includes(key.split(":")[1] + ":"),
    ),
  );
});

test("every real move conserves all 53 cards across private hands and public discard pairs", () => {
  for (const n of playerCounts("oldmaid")) {
    const g = new OldMaid(Array.from({ length: n }, (_, i) => "p" + i));
    let seed = 593765 + n;
    for (let steps = 0; !g.result && steps < 1500; steps++) {
      const view = g.view(g.turn),
        moves = view.moves;
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      const chosen =
        g.phase === "prepare"
          ? moves[0]
          : moves[Math.floor((seed / 2 ** 32) * moves.length)];
      assert(g.act(g.turn, chosen.key));
      const discards = g.view(0).maid!.discards;
      const all = [...g.hands.flat(), ...discards.flatMap((d) => d.cards)];
      assert.equal(all.length, 53);
      assert.equal(new Set(all).size, 53);
      assert(
        discards.every(
          (d, i) =>
            d.seq === i + 1 &&
            d.cards.every((c) => c < 52) &&
            d.cards[0] % 13 === d.cards[1] % 13,
        ),
      );
    }
    assert(g.result);
    assert.equal(g.view(0).maid!.discards.length, 26);
    assert.deepEqual(g.hands.flat(), [52]);
  }
});
