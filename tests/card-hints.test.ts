import assert from "node:assert/strict";
import { test } from "node:test";
import {
  canTryOwnCard,
  supportsCardHints,
  withoutCardHints,
} from "../shared/card-hints.ts";
import type { Table } from "../shared/games.ts";
import { start } from "../server/engine.ts";

const four = ["one", "eights", "hearts", "sevens"] as const;
const people = ["민트", "망고", "솔", "별"];

test("off projects no card suggestions but retains stock, pass and suit actions", () => {
  for (const id of four) {
    const t: Table = {
      ...start[id](people).view(0),
      moves: [
        { key: "card:3", label: "♣4" },
        { key: "draw", label: "뽑기" },
        { key: "pass", label: "넘기기" },
        { key: "suit:1", label: "다이아몬드" },
      ],
    };
    const masked = withoutCardHints(id, t, false)!;
    assert.deepEqual(
      masked.moves.map(({ key }) => key),
      ["draw", "pass", "suit:1"],
    );
    assert.equal(withoutCardHints(id, t, true), t);
    assert.equal(masked.hand, t.hand);
    assert.equal(t.moves.length, 4);
  }
  const other = start.stud(people).view(0);
  assert.equal(supportsCardHints("stud"), false);
  assert.equal(withoutCardHints("stud", other, false), other);
});

test("blind card input only opens during a card phase and does not test private feasibility", () => {
  for (const id of four) {
    const table = start[id](people);
    const t = { ...table.view(table.turn), moves: [] };
    assert.equal(canTryOwnCard(id, t, t.turn), true);
    assert.equal(canTryOwnCard(id, t, (t.turn + 1) % people.length), false);
    assert.equal(
      canTryOwnCard(id, { ...t, result: "게임 종료" }, t.turn),
      false,
    );
  }
  const one = start.one(people).view(0);
  const eights = start.eights(people).view(0);
  const hearts = start.hearts(people).view(0);
  for (const [id, t] of [
    ["one", one],
    ["eights", eights],
  ] as const)
    assert.equal(
      canTryOwnCard(
        id,
        { ...t, shedding: { ...t.shedding!, choosing: true } },
        t.turn,
      ),
      false,
    );
  assert.equal(
    canTryOwnCard(
      "hearts",
      { ...hearts, heartTrick: { ...hearts.heartTrick!, collector: 0 } },
      hearts.turn,
    ),
    false,
  );
  for (const [card, attack, mayTry] of [
    [53, 5, false],
    [53, 0, true],
    [52, 3, true],
  ] as const)
    assert.equal(
      canTryOwnCard(
        "one",
        { ...one, center: [card], shedding: { ...one.shedding!, attack } },
        one.turn,
      ),
      mayTry,
    );
});
