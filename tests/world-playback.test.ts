import { test } from "node:test";
import assert from "node:assert/strict";
import { NightMarket } from "../server/night-market.ts";
import { createWorldPlayback } from "../web/night-market-playback.ts";
import {
  worldPacing,
  type WorldPresentation,
} from "../web/night-market-timing.ts";

function fixture(transfer = false) {
  const game = new NightMarket(["나", "친구"], { die: () => 6 });
  game.positions[0] = 28;
  game.transfers[0] = transfer;
  const seen: WorldPresentation[] = [];
  const clock = createWorldPlayback(
    (v) => seen.push(v),
    () => {},
  );
  const view = () => game.view(0).nightMarket!;
  const act = (prefix: string) =>
    game.act(
      0,
      game.view(0).moves.find((m) => m.key.startsWith(prefix + "@"))!.key,
    );
  clock.set(view(), game.turn, 0, false, false);
  return { game, seen, clock, view, act };
}
test("12-step wrapping roll has readable result and all tiles, even beyond the former four-second cutoff", () => {
  const { game, seen, clock, view, act } = fixture();
  act("roll");
  clock.set(view(), game.turn, 10, false, false);
  for (let t = 50; t < 12000; t += 50) clock.tick(t);
  const phases = seen.map((v) => v.phase);
  assert.ok(phases.indexOf("windup") < phases.indexOf("travel"));
  assert.deepEqual(
    [
      ...new Set(
        seen
          .filter((v) => v.phase === "travel" || v.phase === "landing")
          .map((v) => v.tile),
      ),
    ],
    [28, 29, 30, 31, 0, 1, 2, 3, 4, 5, 6, 7, 8],
  );
  assert.equal(seen.at(-1)?.phase, "ready");
  assert.equal(view().history.filter((h) => h.kind === "airport").length, 1);
  assert.ok(worldPacing.result >= 1200);
});
test("transfer waits at origin, no duplicate presentation for identical snapshots; adjusted move starts after a short orientation beat", () => {
  const { game, seen, clock, view, act } = fixture(true);
  act("roll");
  clock.set(view(), game.turn, 10, false, false);
  clock.tick(1000);
  clock.set(view(), game.turn, 1001, false, false);
  for (let t = 1050; t < 4000; t += 50) clock.tick(t);
  assert.ok(
    seen.filter((v) => v.phase !== "ready").every((v) => v.tile === 28),
  );
  assert.equal(seen.filter((v) => v.phase === "dice").length, 1);
  act("marketAdjust:-1");
  clock.set(view(), game.turn, 4000, false, false);
  assert.equal(seen.at(-1)?.phase, "windup");
  for (let t = 4050; t < 12000; t += 50) clock.tick(t);
  assert.equal(seen.filter((v) => v.phase === "dice").length, 1);
  assert.equal(seen.at(-1)?.phase, "ready");
});
test("reconnect baselines, reduced motion result, skip, suspension and replacement never queue obsolete moves", () => {
  const { game, seen, clock, view, act } = fixture();
  act("roll");
  clock.set(view(), game.turn, 10, false, true);
  assert.equal(seen.at(-1)?.phase, "windup");
  assert.equal(seen.at(-1)?.tile, 28);
  for (let t = 50; t < 2000; t += 50) clock.tick(t);
  assert.ok(!seen.some((v) => v.phase === "travel" || v.phase === "dice"));
  assert.equal(seen.at(-1)?.phase, "ready");
  const fresh: WorldPresentation[] = [];
  const reconnect = createWorldPlayback(
    (v) => fresh.push(v),
    () => {},
  );
  reconnect.set(view(), game.turn, 0, false, false);
  assert.equal(fresh.length, 1);
  assert.equal(fresh[0].phase, "ready");
  clock.skip();
  clock.tick(100000);
  assert.equal(seen.at(-1)?.phase, "ready");
});

test("a slow visible frame downgrades the renderer without skipping the roll or its route", () => {
  const game = new NightMarket(["나", "친구"], { die: () => 6 });
  const seen: WorldPresentation[] = [];
  let slow = 0;
  const clock = createWorldPlayback(
    (v) => seen.push(v),
    () => {},
    () => slow++,
  );
  clock.set(game.view(0).nightMarket!, game.turn, 0, false, false);
  game.act(0, game.view(0).moves.find((m) => m.key.startsWith("roll@"))!.key);
  clock.set(game.view(0).nightMarket!, game.turn, 10, false, false);
  clock.tick(2010);
  assert.equal(slow, 1);
  assert.equal(seen.at(-1)?.phase, "dice");
  for (let t = 2060; t < 13000; t += 50) clock.tick(t);
  assert.ok(seen.some((v) => v.phase === "windup"));
  assert.equal(
    new Set(seen.filter((v) => v.phase === "travel").map((v) => v.tile)).size,
    12,
  );
  assert.equal(seen.at(-1)?.phase, "ready");
});

for (const kind of ["flight", "cruise"] as const)
  test(`${kind} keeps server destination and does not invent a roll or airport bonus`, () => {
    const game = new NightMarket(["나", "친구"], { die: () => 2 });
    game.positions[0] = 30;
    game.round = 3;
    if (kind === "flight") game.titles[2] = { owner: 0, level: 0 };
    else game.phase = "cruise";
    const seen: WorldPresentation[] = [];
    const clock = createWorldPlayback(
      (v) => seen.push(v),
      () => {},
    );
    clock.set(game.view(0).nightMarket!, game.turn, 0, false, false);
    const action = kind === "flight" ? "marketFlight:2@" : "marketCruise:6@";
    const key = game.view(0).moves.find((m) => m.key.startsWith(action))!.key;
    assert.equal(game.act(0, key), true);
    clock.set(game.view(0).nightMarket!, game.turn, 10, false, false);
    for (let t = 50; t < 5000; t += 50) clock.tick(t);
    assert.equal(
      seen.some((v) => v.phase === "dice"),
      false,
    );
    assert.equal(
      seen.find((v) => v.phase === "landing")?.tile,
      kind === "flight" ? 2 : 4,
    );
    assert.equal(
      game.view(0).nightMarket!.history.filter((h) => h.kind === "airport")
        .length,
      0,
    );
    assert.equal(seen.at(-1)?.phase, "ready");
  });
