import { test } from "node:test";
import assert from "node:assert/strict";
import { NightMarket } from "../server/night-market.ts";
import { nightSpaces } from "../shared/night-market.ts";
import {
  advanceWorldClock,
  worldFrame,
  worldPacing,
  worldPlan,
} from "../web/night-market-timing.ts";

test("authoritative roll stays at its origin through exact dice result before stepping around the corner", () => {
  const dice = [1, 3];
  const board = new NightMarket(["시작", "친구"], {
    die: () => dice.shift() ?? 1,
  });
  board.positions[0] = 8;
  const view = () => ({ ...board.view(0).nightMarket!, active: board.turn });
  const before = view();
  const roll = board.view(0).moves.find((m) => m.key.startsWith("roll@"))!;
  assert.equal(board.act(0, roll.key), true);
  const after = view();
  const route = after.movement!;
  const plan = worldPlan(before, after, 1000)!;
  assert.equal(plan.id, route.id);
  let t = 1000;
  assert.deepEqual(worldFrame(plan, t).state, {
    id: route.id,
    phase: "dice",
    kind: "dice",
    actor: 0,
    tile: route.from,
    dice: undefined,
    showDice: true,
  });
  t += worldPacing.tumble;
  assert.deepEqual(worldFrame(plan, t).state.dice, [1, 3]);
  assert.equal(
    worldFrame(plan, t + worldPacing.result - 1).state.tile,
    route.from,
  );
  t += worldPacing.result;
  assert.equal(worldFrame(plan, t + worldPacing.stride).fraction, 1);
  let prior = route.from;
  for (const tile of route.path) {
    t += worldPacing.step;
    assert.equal(nightSpaces[prior].next, tile);
    assert.equal(worldFrame(plan, t).state.tile, tile);
    prior = tile;
  }
  assert.equal(worldFrame(plan, t).state.phase, "landing");
  assert.equal(worldFrame(plan, t + worldPacing.landing).state.phase, "ready");
  assert.equal(worldPlan(after, after, 0), undefined);
});

test("voucher roll presents once; adjusted route does not spin the same authorization twice", () => {
  const board = new NightMarket(["시작", "친구"], { die: () => 2 });
  board.transfers[0] = true;
  const before = { ...board.view(0).nightMarket!, active: board.turn };
  assert.equal(
    board.act(
      0,
      board.view(0).moves.find((m) => m.key.startsWith("roll@"))!.key,
    ),
    true,
  );
  const transfer = { ...board.view(0).nightMarket!, active: board.turn };
  const first = worldPlan(before, transfer, 0)!;
  assert.equal(first.travel, 0);
  assert.equal(first.tumble, worldPacing.tumble);
  assert.equal(
    board.act(
      0,
      board.view(0).moves.find((m) => m.key.startsWith("marketAdjust:1@"))!.key,
    ),
    true,
  );
  const adjusted = worldPlan(
    transfer,
    { ...board.view(0).nightMarket!, active: board.turn },
    1000,
  )!;
  assert.equal(adjusted.path.length, 6);
  assert.equal(adjusted.tumble, 0);
  assert.equal(worldFrame(adjusted, 1000).state.phase, "windup");
  assert.equal(
    worldFrame(adjusted, 1000 + adjusted.hold).state.phase,
    "travel",
  );
});

test("slow drawing preserves the next beat instead of queueing a replay after a stall", () => {
  const board = new NightMarket(["시작", "친구"], { die: () => 2 });
  const read = () => ({ ...board.view(0).nightMarket!, active: board.turn });
  const before = read();
  board.act(0, board.view(0).moves.find((m) => m.key.startsWith("roll@"))!.key);
  const plan = worldPlan(before, read(), 500)!;
  const elapsed = advanceWorldClock(plan, 1100, 1000, 1470);
  assert.equal(elapsed, 1100 + worldPacing.renderCap);
  assert.equal(
    advanceWorldClock(plan, 1100, 1470, 3100),
    1100 + worldPacing.renderCap,
  );
  assert.equal(
    advanceWorldClock(plan, 1000, 4500, 4700),
    1000 + worldPacing.renderCap,
  );
});
