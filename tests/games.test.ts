import { test } from "node:test";
import assert from "node:assert/strict";
import { playerCounts, ids } from "../shared/games.ts";
import { start } from "../server/engine.ts";
import { scores, Yacht, Liar } from "../server/dice.ts";
import { Stud, rank, seven } from "../server/stud.ts";
import { Shed, total, Blackjack } from "../server/cards.ts";
import { Gomoku } from "../server/boards.ts";
import { outcomes } from "../shared/account.ts";
import { seq, sum } from "../server/core.ts";

const players = ["민트", "망고"];
for (const id of ids) {
  test(id + " · all supported player counts finish by valid actions", () => {
    for (const count of playerCounts(id)) {
      const g = start[id](seq(count).map((i) => "player" + i));
      let pickSeed = 593765 + count;
      const nextPick = () => {
        pickSeed = (Math.imul(pickSeed, 1664525) + 1013904223) >>> 0;
        return pickSeed / 2 ** 32;
      };
      for (let i = 0; !g.result && i < (id === "stud" ? 10000 : 1500); i++) {
        const auction = g.view(g.turn).nightMarket?.auction;
        const seat = auction?.replied.indexOf(false) ?? g.turn;
        const view = g.view(seat);
        assert(view.moves.length, "no legal move: " + view.headline);
        const other = (seat + 1) % count;
        const concurrentKey = (key: string) =>
          (id === "one" && key.startsWith("oneCall:")) ||
          (id === "chess" &&
            /^chess(?:Resign$|Offer$|Accept:|Decline:)/.test(key));
        if (!auction && view.maid?.phase !== "prepare")
          assert(g.view(other).moves.every((m) => concurrentKey(m.key)));
        const turnOnly = view.moves.find((m) => !concurrentKey(m.key));
        if (turnOnly) assert(!g.act(other, turnOnly.key));
        assert(!g.act(seat, "unknown"));
        // Play a card/tile if possible, check/call in stud, bid low then
        // challenge, stand in blackjack and always take the next Yacht box.
        // Always drawing position zero can circulate the same unmatched card
        // forever now that Old Maid preserves player-controlled hand order.
        // Vary legal picks reproducibly, keeping the same completion bound.
        const fallback =
          id === "oldmaid" && view.maid?.phase === "draw"
            ? view.moves[Math.floor(nextPick() * view.moves.length)]
            : view.moves[0];
        const m =
          view.moves.find(
            (a) => a.key.startsWith("score:") || a.key === "stand",
          ) ?? fallback;
        assert(g.act(seat, m.key));
      }
      assert(g.result, id + " did not finish");
      assert.equal(g.outcomes?.length, count);
      assert(g.outcomes?.every((outcome) => outcomes.includes(outcome)));
      assert.equal(g.view(g.turn).moves.length, 0);
      if (g instanceof Stud) assert.equal(sum(g.chips), 40 * count);
    }
  });
}
test("Yacht: all reference categories and arbitrary ordering", () => {
  assert.deepEqual(
    scores([2, 4, 3, 6, 5]),
    [0, 2, 3, 4, 5, 6, 20, 0, 0, 15, 30, 0],
  );
  assert.deepEqual(scores([3, 5, 5, 5, 5]).slice(6), [23, 23, 0, 0, 0, 0]);
  assert.deepEqual(scores([3, 3, 4, 4, 4]).slice(6), [18, 0, 18, 0, 0, 0]);
  assert.deepEqual(scores([1, 2, 3, 4, 4]).slice(9), [15, 0, 0]);
  assert.deepEqual(scores([2, 2, 4, 5, 6]).slice(9), [0, 0, 0]);

  assert.deepEqual(scores([2, 2, 2, 3, 3]).slice(6), [12, 0, 12, 0, 0, 0]);
  assert.deepEqual(scores([6, 6, 6, 6, 6]).slice(6), [30, 30, 0, 0, 0, 50]);
  assert.equal(scores([1, 2, 3, 4, 5])[10], 30);
  assert.equal(scores([6, 2, 3, 4, 5])[10], 30);
});
test("Yacht: three rolls, hold toggling and exactly 12 scoreable positions", () => {
  const g = new Yacht(players);
  assert(!g.act(0, "score:0"));
  g.act(0, "roll");
  const n = g.dice[0];
  assert.equal(
    g.view(0).moves.filter((m) => m.key.startsWith("score:")).length,
    12,
  );
  assert(g.act(0, "keep:0"));
  assert.equal(g.view(0).kept?.length, 1);
  assert(g.act(0, "keep:0"));
  assert.deepEqual(g.view(0).kept, []);
  assert(g.act(0, "keep:0"));
  g.act(0, "roll");
  g.act(0, "roll");
  assert.equal(g.dice[0], n);
  assert(!g.act(0, "roll"));
});
test("Yacht: automatic 62/63 upper threshold and bonus determines final outcome", () => {
  const g = new Yacht(players);
  g.sheet = [
    [3, 6, 9, 12, 15, 18, 10, 0, 0, 0, 0, null],
    [2, 6, 9, 12, 15, 18, 29, 0, 0, 0, 0, 0],
  ];
  assert.deepEqual(g.view(0).sheet?.upper, [
    { subtotal: 63, bonus: 35 },
    { subtotal: 62, bonus: 0 },
  ]);
  assert.deepEqual(g.totals, [108, 91]);
  g.dice = [3, 3, 4, 4, 4];
  g.rolls = 3;
  assert.deepEqual(g.view(0).moves, [{ key: "score:11", label: "0" }]);
  assert(!g.act(0, "score:12"));
  assert(g.act(0, "score:11"));
  assert.deepEqual(g.outcomes, ["win", "loss"]);
  assert(g.result);
});
test("stud: straights, kickers, raises and hidden cards", () => {
  const g = new Stud(players);
  const straightFlush = rank([0, 1, 2, 3, 4]);
  assert(straightFlush > rank([0, 13, 26, 39, 5]));
  assert(rank([1, 2, 3, 4, 5]) > straightFlush);
  assert(rank([12, 25, 5, 4, 0]) > rank([12, 25, 5, 4, 11]));
  assert.equal(seven([0, 1, 2, 3, 4, 16, 17]), straightFlush);
  assert.deepEqual(g.view(0).stats[1].cards, [-1, -1, g.hands[1][2]]);
  g.act(g.turn, "raise");
  g.act(g.turn, "raise");
  assert(!g.act(g.turn, "raise"));
  while (g.street < 7) g.act(g.turn, "call");
  assert.equal(g.view(0).stats[1].cards?.[6], -1);
  g.act(1, "fold") || g.act(0, "fold");
  assert.equal(g.view(0).stats[1].cards?.[0], -1);
});
test("blackjack deals only to the players and values multiple aces correctly", () => {
  assert.equal(total([0, 13, 9]), 12);
  assert.equal(total([0, 5, 8]), 16); // A changes to one after drawing a nine.
  const g = new Blackjack(players);
  assert.equal(g.stock.length, 6 * 52 - players.length * 2);
  assert.equal(g.view(0).center, undefined);
});
test("One Card attack stacks and cannot be dodged using a seven", () => {
  const g = new Shed(players, true);
  g.hands = [
    [1, 18],
    [6, 13, 12],
  ];
  g.discard = [4];
  g.suit = 0;
  assert(g.act(0, "card:1"));
  assert(!g.act(1, "card:6"));
  assert(g.act(1, "card:13"));
  assert.equal(g.attack, 5);
  g.act(0, "draw");
  assert.equal(g.hands[0].length, 6);
});
test("liar dice: no revealed cups until challenge; first bidder loses if wrong", () => {
  const g = new Liar(players);
  g.cups = [[1, 1], [3]];
  assert.equal(g.view(0).stats[1].dice, undefined);
  assert.equal(g.view(0).liarReveal, undefined);
  g.act(0, "bid:3:3");
  assert(!g.act(1, "bid:3:2"));
  g.act(1, "doubt");
  assert.equal(g.cups[0].length, 1);
  assert.deepEqual(g.view(1).stats[0].dice, [1, 1]);
  assert.deepEqual(g.view(0).liarReveal, {
    face: 3,
    qty: 3,
    actual: 1,
    loser: 0,
  });
  assert.deepEqual(g.view(1).liarReveal, g.view(0).liarReveal);
  assert(g.act(0, "again"));
  assert.equal(g.view(1).liarReveal, undefined);
});

test("standings record only joint leaders as draws", () => {
  const game = new Yacht(["A", "B", "C"]);
  game.best([99, 99, 77]);
  assert.deepEqual(game.outcomes, ["draw", "draw", "loss"]);
});
test("stud: tied hands split the hand pot without ending the stack match", () => {
  const game = new Stud(["A", "B", "C"]);
  game.hands = [
    [0, 14, 28, 42, 4, 22, 37],
    [13, 27, 41, 3, 17, 35, 50],
    [6, 20, 34, 48, 10, 25, 39],
  ];
  game.folded = [false, false, true];
  game.finish();
  assert.equal(game.outcomes, undefined);
  assert(game.between);
  assert.equal(sum(game.chips), 120);
});
const blackjackRound = (hands: number[][], stock: number[] = []) => {
  const g = new Blackjack(hands.map((_, i) => "p" + i));
  g.hands = hands.map((h) => [...h]);
  g.stock = [...stock];
  g.turn = 0;
  g.states = hands.map(() => "playing");
  g.result = undefined;
  g.outcomes = undefined;
  g.advance();
  return g;
};
test("blackjack busts immediately, hides the bust hand and rewards the highest surviving score", () => {
  const g = blackjackRound(
    [
      [9, 7],
      [8, 19],
      [9, 23],
    ],
    [5],
  );
  assert(g.act(0, "hit"));
  assert.equal(g.turn, 1);
  assert.equal(g.states[0], "bust");
  assert.equal(g.view(0).moves.length, 0);
  assert.equal(g.view(1).stats[0].cards, undefined);
  assert.equal(g.view(1).stats[0].value, "3장 · 버스트");
  assert(g.act(1, "stand"));
  assert(g.act(2, "stand"));
  assert.deepEqual(g.outcomes, ["loss", "loss", "win"]);
  assert.deepEqual(g.view(2).stats[0].cards, [9, 7, 5]);
});
test("blackjack auto-stands at 21, and three-card and two-card 21 tie", () => {
  const g = blackjackRound(
    [
      [0, 9],
      [8, 19],
      [8, 20],
    ],
    [4, 4],
  );
  assert.equal(g.turn, 1);
  assert.equal(g.states[0], "held");
  assert(g.act(1, "hit"));
  assert.equal(g.turn, 2);
  assert.equal(g.states[1], "held");
  assert(g.act(2, "stand"));
  assert.deepEqual(g.outcomes, ["draw", "draw", "loss"]);
});
test("blackjack all bust is a draw, but a soft ace may avoid a bust", () => {
  const soft = blackjackRound(
    [
      [0, 5],
      [7, 9],
    ],
    [8],
  );
  assert(soft.act(0, "hit"));
  assert.equal(soft.turn, 0);
  assert.equal(soft.view(0).blackjack?.score, 16);
  const g = blackjackRound(
    [
      [9, 8],
      [10, 7],
    ],
    [6, 8],
  );
  assert(g.act(0, "hit"));
  assert(g.act(1, "hit"));
  assert.deepEqual(g.states, ["bust", "bust"]);
  assert.deepEqual(g.outcomes, ["draw", "draw"]);
});
test("gomoku draws on a filled board without five in a line", () => {
  const game = new Gomoku(players);
  game.grid = seq(225).map((i) =>
    ((i % 15) + 2 * Math.floor(i / 15)) % 4 < 2 ? 1 : 2,
  );
  game.turn = game.grid[112] - 1;
  game.grid[112] = 0;
  assert(game.act(game.turn, "put:112"));
  assert.deepEqual(game.outcomes, ["draw", "draw"]);
});

test("gomoku: only the completed public winning line is exposed", () => {
  const g = new Gomoku(players);
  for (let i = 0; i < 4; i++) {
    assert(g.act(0, "put:" + (105 + i)));
    assert(g.act(1, "put:" + i));
  }
  assert.equal(g.view(1).winningLine, undefined);
  assert(g.act(0, "put:109"));
  assert.deepEqual(g.view(0).winningLine, [105, 106, 107, 108, 109]);
  assert.deepEqual(g.view(1).winningLine, g.view(0).winningLine);
  assert.deepEqual(g.outcomes, ["win", "loss"]);
});
