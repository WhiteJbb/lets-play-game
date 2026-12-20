import test from "node:test";
import assert from "node:assert/strict";
import { ChessTable } from "../server/chess.ts";
import {
  checked,
  facing,
  Janggi,
  targets,
  initialJanggi,
} from "../server/janggi.ts";
import { OldMaid, pair } from "../server/oldmaid.ts";
import { Yut, destinations } from "../server/yut.ts";
import { playerCounts } from "../shared/games.ts";
import { expansionBooks } from "../web/expansion-rulebooks.ts";

const names = ["솔", "별"];
test("Yut: only supported seating, both branches, center crossing vs landing, exit", () => {
  assert.deepEqual(playerCounts("yut"), [2, 4]);
  assert.throws(() => new Yut([...names, "눈"]));
  assert.deepEqual(destinations(4, 3), [7]);
  assert.deepEqual(destinations(5, 3), [8, 23]);
  assert.deepEqual(destinations(5, 4), [9, 24]);
  assert.deepEqual(destinations(10, 4), [14, 28]);
  assert.deepEqual(destinations(23, 3), [20]);
  assert.deepEqual(destinations(25, 2), [16]);
  assert.deepEqual(destinations(20, 1), [30]);
  assert.deepEqual(destinations(29, 5), [30]);
});
test("Yut: accumulated throws, extra capture bonus even on yut, stack, team win", () => {
  const g = new Yut([...names, "달", "빛"]);
  g.positions = [
    [0, 0, 0, 0],
    [4, 4, 0, 0],
  ];
  g.throwSticks([1, 1, 1, 1]);
  assert(!g.act(0, "put:0:4:4"));
  g.throwSticks([1, 0, 0, 0]);
  assert(g.act(0, "put:0:4:4"));
  assert.deepEqual(g.positions, [
    [4, 0, 0, 0],
    [0, 0, 0, 0],
  ]);
  assert(g.rolling);
  assert(!g.act(0, "put:4:1:5"));
  g.throwSticks([1, 0, 0, 0]);
  assert(g.act(0, "put:4:1:5"));
  assert(g.act(0, "put:0:1:1"));
  assert.equal(g.turn, 1);
  g.positions = [
    [0, 0, 0, 0],
    [18, 18, 19, 30],
  ];
  g.throwSticks([1, 0, 0, 0]);
  assert(g.act(1, "put:18:1:19"));
  assert.deepEqual(g.positions[1], [19, 19, 19, 30]);
  g.turn = 3;
  g.throwSticks([1, 1, 0, 0]);
  assert(g.act(3, "put:19:2:30"));
  assert.deepEqual(g.outcomes, ["loss", "win", "loss", "win"]);
});
test("Yut: normal capture earns a throw without losing the remaining result", () => {
  const g = new Yut(names);
  g.positions[1] = [1, 0, 0, 0];
  g.throwSticks([0, 0, 0, 0]);
  g.throwSticks([1, 0, 0, 0]);
  assert(g.act(0, "put:0:1:1"));
  assert(g.rolling);
  assert.deepEqual(g.bank, [5]);
  assert.deepEqual(
    g.view(0).moves.map((m) => m.key),
    ["roll"],
  );
});
test("Old Maid: 52 regular cards and one joker, no pairs in hand; concealed, stable positional choices", () => {
  const g = new OldMaid([...names, "봄", "달"]);
  assert.equal(g.hands.flat().length, 53);
  while (g.phase === "prepare") assert(g.act(g.turn, g.view(g.turn).moves[0].key));
  const cards = g.hands.flat();
  assert.equal(cards.filter((c) => c === 52).length, 1);
  assert.equal(cards.filter((c) => c % 13 === 11).length % 2, 0);
  assert.equal(new Set(cards).size, cards.length);
  for (const hand of g.hands)
    assert.equal(
      new Set(hand.map((c) => (c === 52 ? c : c % 13))).size,
      hand.length,
    );
  const v = g.view(g.turn);
  assert.equal(v.moves.length, g.hands[g.target].length);
  assert.deepEqual(v.moves, g.view(g.turn).moves);
  assert(v.moves.every((m, i) => m.key.startsWith("draw:" + i + "@")));
  assert(!("order" in v || "hands" in v));
  assert(v.stats.every((s) => !s.cards));
  const sample: number[] = [];
  for (const c of [1, 14, 27, 40]) pair(sample, c);
  assert.deepEqual(sample, []);
});
test("Old Maid: position maps to private draw, empty hands skip and only one player loses", () => {
  const g = new OldMaid([...names, "봄"]);
  g.hands = [[16], [52, 3], []];
  g.turn = 0;
  g.target = 1;
  g.phase = "draw";
  assert(!g.act(0, "draw:2"));
  assert(g.act(0, g.view(0).moves[1].key));
  assert.equal(g.phase, "discard");
  assert(g.act(0, g.view(0).moves[0].key));
  assert.deepEqual(g.hands, [[], [52], []]);
  assert.deepEqual(g.outcomes, ["win", "loss", "win"]);
  assert.match(g.view(0).receipt!, /♣4/);
  assert.equal(g.view(2).receipt, undefined);
  assert(!g.view(2).note?.includes("♣4"));
});
test("chess: castling, forbidden attacked transit, en passant and four promotions", () => {
  const castle = new ChessTable(names, "r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 1");
  assert(castle.act(0, "put:60:62"));
  assert.deepEqual(castle.view(0).duel?.pieces.slice(60), ["", "R", "K", ""]);
  const unsafe = new ChessTable(names, "4kr2/8/8/8/8/8/8/4K2R w K - 0 1");
  assert(!unsafe.act(0, "put:60:62"));
  const ep = new ChessTable(names, "4k3/8/8/3pP3/8/8/8/4K3 w - d6 0 2");
  assert(ep.act(0, "put:28:19"));
  assert.equal(ep.view(1).duel?.pieces[27], "");
  assert.deepEqual(ep.view(1).duel?.captures, [["p"], []]);
  assert.equal(ep.view(0).duel?.ply, 1);
  const promo = new ChessTable(names, "4k3/P7/8/8/8/8/8/4K3 w - - 0 1");
  assert.deepEqual(
    promo
      .view(0)
      .moves.filter((m) => m.key.startsWith("put:8:0:"))
      .map((m) => m.key.slice(-1))
      .sort(),
    ["b", "n", "q", "r"],
  );
  assert(!promo.act(0, "put:8:0"));
  assert(promo.act(0, "put:8:0:n"));
  assert.equal(promo.view(0).duel?.pieces[0], "N");
  assert.match(promo.result!, /기물 부족/);
});
test("chess: mate, stalemate, repetition and automatic 50-move draw", () => {
  const mate = new ChessTable(names);
  for (const move of ["53:45", "12:28", "54:38", "3:39"])
    assert(mate.act(mate.turn, "put:" + move));
  assert.deepEqual(mate.outcomes, ["loss", "win"]);
  assert.match(
    new ChessTable(names, "7k/5Q2/6K1/8/8/8/8/8 b - - 0 1").result!,
    /스테일메이트/,
  );
  const repeated = new ChessTable(names);
  for (let i = 0; i < 2; i++)
    for (const move of ["62:45", "6:21", "45:62", "21:6"])
      assert(repeated.act(repeated.turn, "put:" + move));
  assert.match(repeated.result!, /같은 배치/);
  const fifty = new ChessTable(names, "4k3/8/8/8/8/8/8/R3K3 w - - 99 52");
  assert(fifty.act(0, "put:56:48"));
  assert.match(fifty.result!, /50수/);
});
const position = (pieces: Record<number, string>) =>
  Object.assign(Array<string>(90).fill(""), pieces);
test("janggi: horse and elephant blockers; palace diagonals respect lines", () => {
  assert.equal(initialJanggi().filter(Boolean).length, 32);
  assert(targets(position({ 40: "H" }), 40).includes(23));
  assert(!targets(position({ 40: "H", 31: "s" }), 40).includes(23));
  assert(targets(position({ 40: "E" }), 40).includes(15));
  assert(!targets(position({ 40: "E", 31: "s" }), 40).includes(15));
  assert(!targets(position({ 40: "E", 23: "s" }), 40).includes(15));
  assert.equal(targets(position({ 76: "K" }), 76).length, 8);
  assert(!targets(position({ 67: "A" }), 67).includes(58));
  assert(!targets(position({ 67: "A" }), 67).includes(75));
  assert(targets(position({ 21: "S" }), 21).includes(13));
  assert(!targets(position({ 21: "s" }), 21).includes(13));
  assert(targets(position({ 21: "R" }), 21).includes(5));
  assert(!targets(position({ 21: "R", 13: "A" }), 21).includes(5));
});
test("janggi: cannon needs a non-cannon screen, cannot take another cannon", () => {
  assert(!targets(position({ 36: "C", 40: "r" }), 36).includes(40));
  assert(targets(position({ 36: "C", 38: "S", 40: "r" }), 36).includes(40));
  assert(!targets(position({ 36: "C", 38: "C", 40: "r" }), 36).includes(40));
  assert(!targets(position({ 36: "C", 38: "S", 40: "c" }), 36).includes(40));
  assert(
    !targets(position({ 36: "C", 38: "S", 39: "s", 40: "r" }), 36).includes(40),
  );
  assert(targets(position({ 21: "C", 13: "a", 5: "r" }), 21).includes(5));
});
test("janggi: pins, check, no pass while in check, mate", () => {
  const pinned = new Janggi(
    names,
    position({ 13: "k", 31: "r", 49: "R", 76: "K" }),
  );
  assert(!pinned.act(0, "put:49:50"));
  const attack = new Janggi(names, position({ 13: "k", 31: "r", 76: "K" }));
  assert(checked(attack.board, 0));
  assert(!attack.act(0, "pass"));
  assert(attack.act(0, "put:76:75"));
  const mate = new Janggi(
    names,
    position({ 13: "k", 17: "r", 63: "r", 81: "r", 76: "K" }),
    1,
  );
  assert(mate.act(1, "put:17:80"));
  assert.match(mate.result!, /외통장군/);
  assert.deepEqual(mate.outcomes, ["loss", "win"]);
});
test("janggi: bikjang can be broken or accepted; repeated states and passes draw", () => {
  const b = position({ 13: "k", 49: "R", 76: "K" });
  for (const respond of [true, false]) {
    const g = new Janggi(names, b);
    assert(g.act(0, "put:49:50"));
    assert(facing(g.board));
    if (respond) {
      assert(g.act(1, "put:13:12"));
      assert(!g.result);
    } else {
      assert(g.act(1, "pass"));
      assert.match(g.result!, /빅장/);
    }
  }
  const repeated = new Janggi(names);
  for (let i = 0; i < 2; i++)
    for (const move of ["54:55", "27:28", "55:54", "28:27"])
      assert(repeated.act(repeated.turn, "put:" + move));
  assert.match(repeated.result!, /같은 배치/);
  const passed = new Janggi(names);
  assert(passed.act(0, "pass"));
  assert(passed.act(1, "pass"));
  assert.deepEqual(passed.outcomes, ["draw", "draw"]);
});
test("each expansion book explains the local variant, turn, scoring and example", () => {
  for (const b of Object.values(expansionBooks)) {
    assert(
      b.objective &&
        b.example &&
        b.setup.length &&
        b.turn.length >= 3 &&
        b.actions.length >= 2 &&
        b.scoring.length >= 2,
    );
  }
});
