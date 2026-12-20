import assert from "node:assert/strict";
import test from "node:test";
import { Domino, Gomoku } from "../server/boards.ts";
import { Blackjack, Hearts, Sevens, Shed } from "../server/cards.ts";
import { ChessTable } from "../server/chess.ts";
import type { Game } from "../server/core.ts";
import { Liar, Yacht } from "../server/dice.ts";
import { start } from "../server/engine.ts";
import { Janggi } from "../server/janggi.ts";
import { JourneyCity } from "../server/journey-city.ts";
import { Journey } from "../server/journey.ts";
import { Market } from "../server/market.ts";
import { NightMarket, nightChange } from "../server/night-market.ts";
import { OldMaid } from "../server/oldmaid.ts";
import { rankEligibility, rankResult } from "../server/rank-adapters.ts";
import { Stud } from "../server/stud.ts";
import { YUT_DONE } from "../shared/classics.ts";
import { ids, playerCounts, type Id } from "../shared/games.ts";
import { JOURNEY_TEST_EVENTS } from "../shared/journey-content.ts";
import {
  oneCardSixNearEnd,
  rankDemoNames,
  yutStackNearFinish,
} from "./fixtures/rank-games.ts";

const two = rankDemoNames.slice(0, 2);
const three = rankDemoNames.slice(0, 3);
const four = rankDemoNames.slice(0, 4);
function move(g: Game, key: string) {
  const act = g
    .view(g.turn)
    .moves.find((m) => m.key === key || m.key.startsWith(key + "@"));
  assert(act, `${key} is not legal for seat ${g.turn}`);
  assert(g.act(g.turn, act.key));
}
const close = (id: Id | "market", g: Game) => {
  const original = g.outcomes?.slice();
  const result = rankResult(id, g);
  assert(result, id);
  assert.deepEqual(
    g.outcomes,
    original,
    "old account outcome must be unchanged",
  );
  assert.deepEqual(rankResult(id, g), result, "readback must be deterministic");
  return result;
};
const places = (result: ReturnType<typeof close>) =>
  result.results.map((r) => r.rank);

test("rank scope lists real registry formats, and unfinished engines cannot settle", () => {
  assert.equal(ids.length, 16);
  for (const id of ids) {
    const counts = playerCounts(id);
    for (const n of counts) {
      assert.equal(
        Boolean(rankEligibility(id, n)),
        id === "stud" && n > 2,
        `${id} ${n}`,
      );
      const board = start[id](rankDemoNames.slice(0, n));
      if (board.result) assert(rankResult(id, board), id);
      else assert.equal(rankResult(id, board), undefined, id);
    }
  }
  assert(rankEligibility("yut", 3));
  assert(rankEligibility("one", 1));
});

test("six real One Card seats: only winner gets rank; next own turn proof; lower opponents aren't tied", () => {
  const g = oneCardSixNearEnd();
  move(g, "card:4");
  assert.equal(rankResult("one", g), undefined);
  const declaration = g.view(0).shedding?.calls?.find(({ target }) => target === 0);
  assert(declaration);
  assert(g.act(0, declaration.key));
  for (let seat = 1; seat <= 5; seat++) {
    assert.equal(g.turn, seat);
    move(g, "draw");
  }
  move(g, "card:5");
  const f = close("one", g);
  assert.equal(f.shape, "winnerOnly");
  assert.deepEqual(places(f), [1, null, null, null, null, null]);
  assert.deepEqual(
    f.units.map((u) => u.group),
    [1, 2, 2, 2, 2, 2],
  );
  assert.deepEqual(f.results[0].proof, ["one-last-card"]);
  assert.equal(f.results[1].proof, undefined);
  assert.equal(rankResult("eights", g), undefined);
});

test("One Card must actually shrink to one in play; a bare last-card win has no achievement", () => {
  const g = oneCardSixNearEnd();
  g.hands[0] = [5]; // Game starts near its last move, with no proven penultimate action.
  move(g, "card:5");
  assert.equal(close("one", g).results[0].proof, undefined);
});

test("Crazy Eights: accepted eight and deliberate suit choice; winner-only in a regular finish", () => {
  const g = new Shed(three, false);
  g.hands = [
    [7, 4],
    [14, 21],
    [27, 34],
  ];
  g.stock = [40, 30, 25, 50];
  g.discard = [3];
  g.suit = 0;
  move(g, "card:7");
  move(g, "suit:0");
  move(g, "draw");
  move(g, "draw");
  move(g, "card:4");
  assert.deepEqual(close("eights", g).results[0].proof, [
    "eights-played-eight",
  ]);
  assert.deepEqual(places(close("eights", g)), [1, null, null]);
});

test("One Card and Eights: officially blocked finish orders equal remaining card counts as ties", () => {
  for (const id of ["one", "eights"] as const) {
    const g = new Shed(four, id === "one");
    g.discard = [3];
    g.stock = [];
    g.suit = 0;
    g.hands = [[14], [17, 18], [22, 23], [30, 31, 36]];
    for (let i = 0; i < 4; i++) move(g, "draw");
    const f = close(id, g);
    assert.equal(f.shape, "ordered");
    assert.deepEqual(places(f), [1, 2, 2, 4]);
  }
});

test("six-Yacht live scorecard: all 12 categories complete, six ranked totals and real 50 point Yacht", () => {
  const g: Yacht = new Yacht(rankDemoNames, () => 6 - g.turn);
  for (let row = 0; row < 12; row++) {
    for (let seat = 0; seat < 6; seat++) {
      assert.equal(g.turn, seat);
      move(g, "roll");
      move(g, "score:" + row);
    }
  }
  assert.deepEqual(g.totals, [140, 125, 110, 95, 80, 65]);
  const f = close("yacht", g);
  assert.deepEqual(places(f), [1, 2, 3, 4, 5, 6]);
  assert(f.results.every((r) => r.proof?.includes("yacht-yacht")));
});

test("Yut actual stack and split: seats 1 and 3 are teammates; only the qualifying mover owns the proof", () => {
  for (const names of [two, four]) {
    const g = yutStackNearFinish(names);
    g.throwSticks([1, 1, 0, 0]);
    move(g, "put:19:2:" + YUT_DONE);
    const f = close("yut", g);
    assert.deepEqual(places(f), names.length === 4 ? [2, 1, 2, 1] : [2, 1]);
    assert.deepEqual(
      f.units.map((u) => u.seats),
      names.length === 4
        ? [
            [1, 3],
            [0, 2],
          ]
        : [[1], [0]],
    );
    assert.deepEqual(f.results[g.turn].proof, ["yut-stack-finish"]);
    if (names.length === 4) assert.equal(f.results[1].proof, undefined);
  }
});

test("Yut stack title requires the actual winning move, not an earlier stack finish", () => {
  const g = yutStackNearFinish(four);
  g.positions[1][3] = 18;
  g.throwSticks([1, 1, 0, 0]);
  move(g, "put:19:2:" + YUT_DONE);
  assert.equal(rankResult("yut", g), undefined);
  g.turn = 3;
  g.throwSticks([1, 1, 1, 0]);
  move(g, "put:18:3:" + YUT_DONE);
  assert.equal(close("yut", g).results[3].proof, undefined);
});

test("Old Maid: last joker holder only, survivors are not fictitious winner ranks or ties", () => {
  const g = new OldMaid(three);
  g.hands = [[16], [52, 3], []];
  g.turn = 0;
  g.target = 1;
  g.phase = "draw";
  move(g, g.view(0).moves[1].key);
  assert.equal(g.phase, "discard");
  move(g, g.view(0).moves[0].key);
  const f = close("oldmaid", g);
  assert.equal(f.shape, "lastOnly");
  assert.deepEqual(
    f.results.map((r) => r.outcome),
    ["survived", "loss", "survived"],
  );
  assert.deepEqual(places(f), [null, 3, null]);
  assert.deepEqual(
    f.results.map((r) => r.proof),
    [["oldmaid-survived"], undefined, ["oldmaid-survived"]],
  );
});

test("Blackjack true completed hand only; same nonbust totals tie, multiple busts remain unranked", () => {
  const g = new Blackjack(rankDemoNames, [
    0,
    9, // 21 (A+10)
    8,
    22, // 19
    21,
    35, // 19
    10,
    11, // 20, then bust
    23,
    24, // 20, then bust
    4,
    6, // 12
    1,
    2,
  ]);
  assert.equal(rankResult("blackjack", g), undefined);
  move(g, "stand");
  move(g, "stand");
  move(g, "hit");
  move(g, "hit");
  assert.equal(rankResult("blackjack", g), undefined);
  move(g, "stand");
  const f = close("blackjack", g);
  assert.deepEqual(places(f), [1, 2, 2, null, null, 4]);
  assert.deepEqual(
    f.units.slice(-2).map((u) => u.group),
    [5, 5],
  );
  assert.deepEqual(f.results[0].proof, ["blackjack-exact-21"]);
  const rematch = new Blackjack(two, [10, 11, 23, 24, 1, 2]);
  move(rematch, "hit");
  move(rematch, "hit");
  const draw = close("blackjack", rematch);
  assert.deepEqual(places(draw), [null, null]);
  assert.deepEqual(
    draw.results.map((r) => r.outcome),
    ["draw", "draw"],
  );
  assert(draw.results.every((r) => !r.proof && !("sharedWin" in r)));
});

test("Stud lives across streets, settle only a completed stack match; folds never impose loser ordering", () => {
  const g = new Stud(two);
  while (!g.result) {
    assert.equal(rankResult("stud", g), undefined);
    if (g.between) assert(g.act(g.turn, "studNext:" + g.handNumber));
    else move(g, "call");
  }
  assert.equal(g.street, 7);
  const f = close("stud", g);
  assert.equal(f.shape, "ordered");
  for (const row of f.results)
    assert.equal(
      row.proof?.[0],
      row.outcome === "win" ? "stud-showdown-win" : undefined,
    );
  const folds = new Stud(four);
  while (!folds.result) {
    if (folds.between)
      assert(folds.act(folds.turn, "studNext:" + folds.handNumber));
    else move(folds, "fold");
  }
  const endings = close("stud", folds);
  assert.equal(endings.shape, "winnerOnly");
  assert.equal(endings.results.filter((r) => r.rank === null).length, 3);
  assert(
    endings.results.every(
      (r) =>
        r.proof?.[0] ===
        (r.outcome === "win" && folds.reveal ? "stud-showdown-win" : undefined),
    ),
    "only the final showdown awards its proof",
  );
});

test("Liars: two valid false calls and true elimination order, not dice counts or seat order", () => {
  const g = new Liar(three);
  g.turn = 2;
  g.cups = [[1], [2, 2], [3, 3]];
  for (let i = 0; i < 2; i++) {
    const absent = [1, 2, 3, 4, 5, 6].find(
      (face) => !g.cups.flat().includes(face),
    );
    move(g, "bid:1:" + absent);
    move(g, "doubt");
    move(g, "again");
  }
  for (let i = 0; i < 2; i++) {
    move(g, "bid:1:" + g.cups[0][0]); // True declaration; caller loses a die.
    move(g, "doubt");
    if (!g.result) {
      move(g, "again");
      const absent = [1, 2, 3, 4, 5, 6].find(
        (face) => !g.cups.flat().includes(face),
      );
      // Player 1 starts after losing a die; their false declaration is caught by 0.
      move(g, "bid:1:" + absent);
      move(g, "doubt");
      break;
    }
  }
  const f = close("liar", g);
  assert.deepEqual(places(f), [1, 2, 3]);
  assert.deepEqual(f.results[0].proof, ["liar-two-calls"]);
});

test("Hearts official low score ties and moon exchange before ranks or zero-penalty proof", () => {
  const g = new Hearts(four);
  g.round = 13;
  g.turn = 0;
  g.hands = [[1], [28], [50], [0]]; // Last trick's 14 points go to clubs ace.
  g.points = [0, 3, 3, 6];
  for (const card of [1, 28, 50, 0]) move(g, "card:" + card);
  assert.deepEqual(places(close("hearts", g)), [1, 2, 2, 4]);
  assert.deepEqual(close("hearts", g).results[0].proof, ["hearts-zero"]);
  const moon = new Hearts(four);
  moon.round = 13;
  moon.turn = 0;
  moon.hands = [[0], [28], [50], [1]];
  moon.points = [12, 0, 0, 0];
  for (const card of [0, 28, 50, 1]) move(moon, "card:" + card);
  assert.deepEqual(moon.points, [0, 26, 26, 26]);
  assert.deepEqual(close("hearts", moon).results[0].proof, ["hearts-zero"]);
});

test("Sevens first-out and Domino empty-hand vs official blocked points use different shape", () => {
  const g = new Sevens(three);
  g.turn = 0;
  g.start = false;
  g.lanes = [[6], [], [], []];
  g.hands = [[5], [14], [28]];
  move(g, "card:5");
  const f = close("sevens", g);
  assert.equal(f.shape, "winnerOnly");
  assert.deepEqual(f.results[0].proof, ["sevens-solo-win"]);

  const empty = new Domino(three);
  empty.hands = [[[0, 1]], [[3, 2]], [[4, 4]]];
  move(empty, "tile:0:right");
  assert.deepEqual(places(close("domino", empty)), [1, null, null]);
  assert.deepEqual(close("domino", empty).results[0].proof, [
    "domino-empty-hand",
  ]);

  const blocked = new Domino(three);
  blocked.chain = [[6, 6]];
  blocked.stock = [];
  blocked.hands = [[[3, 0]], [[2, 2]], [[1, 2]]];
  for (let i = 0; i < 3; i++) move(blocked, "pass");
  const b = close("domino", blocked);
  assert.deepEqual(places(b), [1, 3, 1]);
  assert.deepEqual(
    b.results.map((r) => r.outcome),
    ["draw", "loss", "draw"],
  );
  assert(b.results.every((r) => !r.proof));
});

test("Gomoku, chess and janggi use actual wins/draws and checkmate evidence", () => {
  const gomoku = new Gomoku(two);
  for (const space of [0, 15, 1, 16, 2, 17, 3, 18, 4])
    move(gomoku, "put:" + space);
  assert.deepEqual(close("gomoku", gomoku).results[0].proof, [
    "gomoku-solo-win",
  ]);
  const mate = new ChessTable(two);
  for (const coordinates of ["53:45", "12:28", "54:38", "3:39"])
    move(mate, "put:" + coordinates);
  assert.deepEqual(close("chess", mate).results[1].proof, ["chess-checkmate"]);
  assert.deepEqual(places(close("chess", mate)), [2, 1]);
  const stalemate = new ChessTable(two, "7k/5Q2/6K1/8/8/8/8/8 b - - 0 1");
  assert.deepEqual(places(close("chess", stalemate)), [null, null]);
  assert(
    close("chess", stalemate).results.every(
      (r) => r.outcome === "draw" && !r.proof,
    ),
  );
  const passed = new Janggi(two);
  move(passed, "pass");
  move(passed, "pass");
  assert(close("janggi", passed).results.every((r) => r.outcome === "draw"));
  const palace = Object.assign(Array<string>(90).fill(""), {
    13: "k",
    17: "r",
    63: "r",
    81: "r",
    76: "K",
  });
  const janggi = new Janggi(two, palace, 1);
  move(janggi, "put:17:80");
  assert.deepEqual(close("janggi", janggi).results[1].proof, ["janggi-win"]);
});

test("World Trip excludes bankruptcy from numbers; original market alias and historic variants use their own rules", () => {
  const g = new NightMarket(four, { die: () => 1 });
  g.round = g.rounds;
  g.bankrupt = [false, true, true, false];
  g.wallets[0] += 100000;
  g.bills[0] = nightChange(g.wallets[0]);
  g.turn = 3;
  move(g, "roll");
  move(g, "marketSkip");
  const f = close("world-trip", g);
  assert.deepEqual(places(f), [1, null, null, 2]);
  assert.deepEqual(
    f.units.filter((u) => u.rank === null).map((u) => u.group),
    [3, 3],
  );
  assert(f.results.every((r) => !r.forfeit));
  const archived = new Market(three, () => 1);
  archived.wallets[0] += 7;
  while (!archived.result) {
    move(archived, "roll");
    move(archived, "marketNext");
  }
  assert.deepEqual(close("world-trip", archived), close("market", archived));
  assert.deepEqual(places(close("market", archived)), [1, 2, 2]);
});

test("World Trip exact three separately built landmarks; bounded display history isn't evidence", () => {
  const g = new NightMarket(two, { die: () => 1 });
  g.wallets[0] = 20000000;
  g.bills[0] = nightChange(g.wallets[0]);
  for (const city of [2, 3, 4]) {
    g.turn = 0;
    g.phase = "build";
    g.landed = city;
    g.positions[0] = city;
    g.titles[city] = { owner: 0, level: 2 };
    move(g, "marketBuild");
  }
  assert.equal(g.rankLandmarkCount(0), 3);
  assert.equal(rankResult("world-trip", g), undefined);
  g.history.length = 0; // Same authoritative evidence after history retention.
  g.round = g.rounds;
  g.turn = 1;
  g.phase = "roll";
  g.positions[1] = 6;
  move(g, "roll");
  while (!g.result) {
    const some = g
      .view(g.turn)
      .moves.find((m) => /Skip|Adjust:0|PassBid|Cruise:3/.test(m.key));
    assert(some);
    move(g, some.key);
  }
  assert.deepEqual(close("world-trip", g).results[0].proof, [
    "world-three-landmarks",
  ]);
});

test("Journey 3D engine orders actual retirement cash, joint winners stay official; legacy scoring is separate", () => {
  const g = new JourneyCity(two, {
    random: (min, max) => (min === 1 && max === 11 ? 7 : min),
    events: JOURNEY_TEST_EVENTS,
    starter: true,
  });
  move(g, "journeyPath:A");
  g.players.forEach((p) => {
    p.position = "J7-C01";
    p.cash = 500 + p.seat * 100; // Equal final net after the arrival-order bonus.
  });
  move(g, "journeyRoll");
  assert.equal(rankResult("journey", g), undefined);
  move(g, "journeyRoll");
  assert.equal(g.players[0].settlement!.net, g.players[1].settlement!.net);
  assert.deepEqual(g.outcomes, ["win", "win"]); // Legacy account history unchanged.
  const f = close("journey", g);
  assert.deepEqual(places(f), [1, 1]);
  assert(
    f.results.every(
      (r) => r.outcome === "draw" && "sharedWin" in r && r.sharedWin === true,
    ),
  );
  const old = new Journey(two, () => 4);
  while (!old.result) move(old, old.view(old.turn).moves[0].key);
  assert.deepEqual(places(close("journey", old)), [1, 1]);
  assert(close("journey", old).results.every((r) => !r.proof));
});

test("Journey awards five riders only after real marriage, child and twins reach retirement", () => {
  const faces = [3, 7];
  const g = new JourneyCity(two, {
    random: (min, max) =>
      min === 1 && max === 11 ? (faces.shift() ?? 7) : min,
    events: [],
    starter: true,
  });
  function advanceToHost() {
    for (let i = 0; g.turn !== 0 && i < 300; i++)
      move(g, g.view(g.turn).moves[0].key);
    assert.equal(g.turn, 0);
  }
  move(g, "journeyPath:A");
  g.players[0].position = "J3-B01";
  move(g, "journeyRoll");
  assert.equal(g.players[0].passengers.length, 2);
  const wedding = g.view(0).journeyCity!.checkpoint!;
  assert.equal(wedding.receipt.cell, "J3-B03");
  assert.equal(wedding.remaining, 1);
  move(g, wedding.key);
  advanceToHost();
  g.players[0].position = "J3-C06";
  g.players[0].branchHistory.push({ segment: 4, lane: "B" });
  move(g, "journeyRoll");
  assert.equal(g.players[0].passengers.length, 3);
  const child = g.view(0).journeyCity!.checkpoint!;
  assert.equal(child.receipt.cell, "J4-B03");
  assert.equal(child.remaining, 4);
  move(g, child.key);
  assert.equal(g.view(0).journeyCity!.pending?.kind, "twins");
  move(g, "journeyPick:welcome");
  assert.equal(g.players[0].passengers.length, 5);
  assert.equal(rankResult("journey", g), undefined);
  advanceToHost();
  g.players.forEach((p) => {
    p.position = "J7-C01";
  });
  move(g, "journeyRoll");
  assert.equal(g.players[0].retired, true);
  assert.equal(rankResult("journey", g), undefined);
  move(g, "journeyRoll");
  const f = close("journey", g);
  assert.deepEqual(f.results[0].proof, ["journey-five-riders"]);
  assert.equal(f.results[1].proof, undefined);
});
