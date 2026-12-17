import { test } from "node:test";
import assert from "node:assert/strict";
import { catalog, ids } from "../shared/games.ts";
import { start } from "../server/engine.ts";
import { Stud } from "../server/stud.ts";
import { Blackjack } from "../server/cards.ts";
import { between } from "../web/cues.ts";
import type { Snapshot } from "../shared/games.ts";

test("masked counts are safe fields, never extra opponents' cards or dice", () => {
  for (const game of ids) {
    const players = Array.from(
      { length: catalog[game].min },
      (_, i) => "p" + i,
    );
    const board = start[game](players);
    // Initial hands can legitimately end Blackjack immediately when every
    // player has 21; this test is only about in-progress projections.
    if (game === "blackjack" && board.result) continue;
    const view = board.view(0);
    for (let i = 1; i < players.length; i++) {
      const limited = view.stats[i];
      if (game === "stud") {
        assert.deepEqual(limited.cards?.slice(0, 2), [-1, -1]);
        assert(limited.cards![2] >= 0);
      } else {
        assert.equal(limited.cards, undefined);
        assert.equal(limited.dice, undefined);
        if (
          [
            "oldmaid",
            "one",
            "hearts",
            "eights",
            "sevens",
            "blackjack",
            "domino",
            "liar",
          ].includes(game)
        )
          assert.equal(
            limited.hidden,
            board.view(i).hand?.length ??
              board.view(i).tiles?.length ??
              board.view(i).dice?.length,
          );
      }
    }
  }
});

test("authorized reveals: Blackjack hands at finish and Stud showdown; folded seat stays hidden", () => {
  const blackjack = new Blackjack(["a", "b"]);
  blackjack.result = undefined;
  blackjack.turn = 0;
  blackjack.states = ["playing", "playing"];
  blackjack.hands = [
    [9, 6],
    [0, 7],
  ];
  assert.equal(blackjack.view(0).stats[1].cards, undefined);
  assert(blackjack.act(0, "stand"));
  assert.equal(blackjack.view(1).stats[0].cards, undefined);
  const snapshot = {
    code: "ABC234",
    game: "blackjack",
    boardVersion: 1,
    rev: 3,
    me: 1,
    host: 0,
    players: [
      { name: "a", online: true },
      { name: "b", online: true },
    ],
    table: blackjack.view(1),
  } satisfies Snapshot;
  assert(blackjack.act(1, "stand"));
  const result = blackjack.view(1);
  assert.deepEqual(result.stats[0].cards, [9, 6]);
  assert.deepEqual(result.stats[1].cards, [0, 7]);
  const cue = between(snapshot, { ...snapshot, rev: 4, table: result });
  assert.equal(cue?.finish, true);
  assert.equal(cue?.reveal, true);

  const stud = new Stud(["a", "b", "c"]);
  stud.hands = [
    [0, 1, 2, 3, 4, 5, 6],
    [13, 14, 15, 16, 17, 18, 19],
    [26, 27, 28, 29, 30, 31, 32],
  ];
  stud.folded[1] = true;
  assert.deepEqual(stud.view(0).stats[2].cards, [-1, -1, 28, 29, 30, 31, -1]);
  stud.finish();
  assert.deepEqual(stud.view(0).stats[1].cards, [-1, -1, 15, 16, 17, 18, -1]);
  assert.deepEqual(stud.view(0).stats[2].cards, stud.hands[2]);
});

test("cues contain no action payload and ignore initial load, reconnect, sync and perspective changes", () => {
  const board = start.one(["a", "b"]);
  const base: Snapshot = {
    code: "ABC234",
    game: "one",
    rev: 1,
    me: 0,
    host: 0,
    players: [
      { name: "a", online: true },
      { name: "b", online: true },
    ],
  };
  const started = { ...base, rev: 2, boardVersion: 2, table: board.view(0) };
  assert.equal(between(undefined, started), undefined);
  assert.equal(between(base, started)?.kind, "deal");
  assert(!board.act(1, "draw"));
  assert(board.act(0, "draw"));
  const moved = { ...started, rev: 3, table: board.view(0) };
  assert.deepEqual(moved.table.cue, { kind: "draw", actor: 0, index: 1 });
  assert.equal(between(started, moved)?.kind, "draw");
  assert.equal(between(started, { ...moved, silent: true }), undefined);
  assert.equal(between(started, { ...moved, me: 1 }), undefined);
  assert.equal(between(started, { ...moved, rev: 2 }), undefined);
  assert.equal(between(moved, { ...moved, rev: 4 }), undefined);
});
