import test from "node:test";
import assert from "node:assert/strict";
import { Blackjack, Hearts, Shed } from "../server/cards.ts";
import { Liar, Yacht } from "../server/dice.ts";

test("staging fields describe only public actions, public cards, and the viewer's own outcome", () => {
  const blackjack = new Blackjack(["민트", "망고"]);
  blackjack.hands = [
    [7, 9],
    [0, 5],
  ];
  blackjack.states = ["playing", "playing"];
  blackjack.result = undefined;
  assert.deepEqual(blackjack.view(1).blackjack, {
    score: 17,
    states: ["playing", "playing"],
    revealed: false,
  });
  assert.equal(blackjack.view(1).stats[0].cards, undefined);
  blackjack.conclude(["loss", "win"], "결과");
  assert.equal(blackjack.view(0).outcome, "loss");
  assert.equal(blackjack.view(1).outcome, "win");
  assert.deepEqual(blackjack.view(1).stats[0].cards, [7, 9]);
  assert.equal(blackjack.view(1).blackjack?.revealed, true);

  const liar = new Liar(["민트", "망고"]);
  assert.equal(liar.view(1).liarBid, undefined);
  assert.equal(liar.act(0, "bid:2:4"), true);
  assert.deepEqual(liar.view(1).liarBid, { qty: 2, face: 4, by: 0 });
  assert.equal(liar.view(1).stats[0].dice, undefined);

  const yacht = new Yacht(["민트", "망고"]);
  assert.deepEqual(yacht.view(1).yacht, { round: 1, rolls: 0 });
  assert.equal(yacht.act(0, "roll"), true);
  assert.deepEqual(yacht.view(1).yacht, { round: 1, rolls: 1 });
  const shed = new Shed(["민트", "망고"], true);
  assert.equal(shed.view(1).shedding?.suit, Math.floor(shed.top / 13));
  assert.equal(shed.view(1).stats[0].cards, undefined);
});

test("Hearts physical wells follow only cards actually played, and reset on the next trick", () => {
  const hearts = new Hearts(["민트", "망고", "누리", "모카"]);
  const playedBy: number[] = [];
  for (let i = 0; i < 4; i++) {
    const seat = hearts.turn;
    assert.equal(hearts.act(seat, hearts.view(seat).moves[0].key), true);
    playedBy.push(seat);
  }
  assert.deepEqual(hearts.view(0).heartTrick?.seats, playedBy);
  assert.equal(hearts.view(1).heartTrick?.collector, hearts.turn);
  assert.equal(hearts.view(2).center?.length, 4);
  assert.equal(hearts.act(hearts.turn, "next"), true);
  assert.deepEqual(hearts.view(3).heartTrick?.seats, []);
  assert.equal(hearts.view(0).heartTrick?.round, 2);
});
