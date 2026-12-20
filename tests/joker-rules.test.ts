import assert from "node:assert/strict";
import test from "node:test";
import { Shed } from "../server/cards.ts";
import { OldMaid, pair } from "../server/oldmaid.ts";
import { COLOR_JOKER, MONO_JOKER, SPADE_ACE } from "../shared/games.ts";

const names = ["민트", "망고", "누리"];
const moves = (g: Shed) =>
  g
    .view(g.turn)
    .moves.filter(({ key }) => !key.startsWith("oneCall:"))
    .map(({ key }) => key);
function fixture(top: number, attack: number, options: number[]) {
  const g = new Shed(names, true);
  g.turn = 0;
  g.hands = [options, [8, 9], [10, 11]];
  g.stock = Array.from({ length: 32 }, (_, i) => i + 12);
  g.discard = [top];
  g.attack = attack;
  g.suit = Math.floor((top < 52 ? top : 4) / 13);
  return g;
}
test("one card: complete 54-card deck; eights remains unmodified", () => {
  for (const one of [false, true]) {
    const g = new Shed(names, one);
    const all = [...g.stock, ...g.hands.flat(), ...g.discard];
    assert.equal(new Set(all).size, one ? 54 : 52);
    assert.equal(all.includes(MONO_JOKER), one);
    assert.equal(all.includes(COLOR_JOKER), one);
    assert(g.top < 52);
  }
});
test("mono + spade adds 12; mono + color adds 19 and cannot be blocked", () => {
  for (const [card, amount] of [
    [SPADE_ACE, 12],
    [COLOR_JOKER, 19],
  ]) {
    const g = fixture(MONO_JOKER, 7, [0, 1, 2, SPADE_ACE, COLOR_JOKER]);
    assert.deepEqual(moves(g), ["card:39", "card:53", "draw"]);
    assert(g.act(0, "card:" + card));
    assert.equal(g.attack, amount);
    assert.equal(g.turn, 1);
    assert.equal(g.act(0, "card:1"), false);
    if (card === COLOR_JOKER) {
      // Give the next player the actual spade ace, without duplicating it
      // or the mono joker buried under the color joker in the discard.
      g.hands[0] = g.hands[0].filter((c) => c !== SPADE_ACE);
      g.hands[1] = [3, 4, SPADE_ACE, 8, 9];
    }
    const used = new Set([...g.hands.flat(), ...g.discard]);
    g.stock = Array.from({ length: 54 }, (_, c) => c).filter((c) => !used.has(c));
    if (card === COLOR_JOKER) {
      assert.deepEqual(moves(g), ["draw"]);
      assert.equal(g.act(1, "card:39"), false);
      assert(g.act(1, "draw"));
      assert(g.seatFinished(1));
      assert.equal(g.view(1).stats[1].value, "20장 · 탈락");
      assert.equal(g.hands[1].length, 0);
    } else {
      assert(g.act(1, "draw"));
      assert(!g.seatFinished(1));
      assert.equal(g.hands[1].length, 14);
    }
    assert.equal(g.attack, 0);
    assert.equal(g.turn, 2);
    const all = [...g.hands.flat(), ...g.discard, ...g.stock];
    assert.equal(all.length, 54);
    assert.equal(new Set(all).size, 54);
  }
});
test("2 stacks or A stacks; only matching suit three on two cancels the accumulated attack", () => {
  const g = fixture(1, 4, [2, 15, 0, 14, 8]);
  assert(moves(g).includes("card:14"));
  assert(moves(g).includes("card:0"));
  assert(!moves(g).includes("card:15"));
  assert(g.act(0, "card:2"));
  assert.equal(g.attack, 0);
  assert.equal(g.top, 2);
  assert.equal(g.turn, 1);
  for (const top of [0, SPADE_ACE, MONO_JOKER, COLOR_JOKER]) {
    const h = fixture(top, 5, [2, 41, 0, 13, 1, 8, MONO_JOKER, COLOR_JOKER]);
    assert(!moves(h).includes("card:2"));
    assert(!moves(h).includes("card:41"));
  }
  const ace = fixture(0, 3, [13, 9]);
  assert(ace.act(0, "card:13"));
  assert.equal(ace.attack, 6);
  const two = fixture(1, 2, [14, 9]);
  assert(two.act(0, "card:14"));
  assert.equal(two.attack, 4);
});
test("open Joker does not change suit and does not create a matching fictitious rank", () => {
  const g = fixture(31, 0, [MONO_JOKER, 9]);
  assert(g.act(0, "card:52"));
  assert.equal(g.suit, 2);
  g.attack = 0;
  g.hands[1] = [0, 3, 31];
  assert.deepEqual(moves(g), ["card:31", "draw"]);
});
test("Old Maid: single Joker persists without pairing, and its draw is private", () => {
  const hand = [0, 11];
  assert.equal(pair(hand, MONO_JOKER), false);
  assert.equal(pair(hand, 24), true);
  assert.deepEqual(hand, [0, MONO_JOKER]);
  const g = new OldMaid(names);
  g.hands = [[1], [MONO_JOKER, 14], [3, 4]];
  g.turn = 0;
  g.target = 1;
  g.phase = "draw";
  assert.equal(g.view(2).maid?.target, 1);
  assert.equal(g.view(2).maid?.count, 2);
  assert.equal(g.view(1).maid?.arrangeKey, undefined);
  assert(g.act(0, g.view(0).moves[0].key));
  assert.match(g.view(0).receipt!, /흑백 조커/);
  assert.equal(g.view(2).receipt, undefined);
  assert(!JSON.stringify(g.view(2)).includes("흑백 조커"));
  assert(g.view(2).stats.every((s) => s.cards === undefined));
});

test("even a full table reserves an ordinary opening card before the deal", () => {
  const names = ["a", "b", "c", "d", "e", "f"];
  for (let i = 0; i < 32; i++) {
    const one = new Shed(names, true);
    assert(one.top < 52 && ![0, 1, 6, 10, 11, 12].includes(one.top % 13));
    assert.equal(
      new Set([one.top, ...one.stock, ...one.hands.flat()]).size,
      54,
    );
    const eight = new Shed(names, false);
    assert(eight.top < 52 && eight.top % 13 !== 7);
    assert.equal(
      new Set([eight.top, ...eight.stock, ...eight.hands.flat()]).size,
      52,
    );
  }
});
