import test from "node:test";
import assert from "node:assert/strict";
import { JourneyCity } from "../server/journey-city.ts";
import {
  JOURNEY_LIFE_MOMENTS,
  JOURNEY_TEST_EVENTS,
} from "../shared/journey-content.ts";
import {
  enqueueJourney,
  journeyPlaybackView,
} from "../web/journey-playback.ts";
const game = (roll = 4, events = JOURNEY_TEST_EVENTS.slice(0, 0)) =>
  new JourneyCity(["솔", "별"], {
    starter: true,
    checkpoints: false,
    events,
    random: (min, max) => (min === 1 && max === 11 ? roll : min),
  });
const act = (g: JourneyCity, key: string) => assert(g.act(g.turn, key));
const view = (g: JourneyCity, me = 0) => g.view(me).journeyCity!;
test("public receipt aggregates payday and rejects duplicate/illegal actions without extra money or receipts", () => {
  const g = game();
  act(g, "journeyPath:A");
  const before = view(g).receipts!.length;
  act(g, "journeyRoll");
  const receipt = view(g, 1).receipts!.at(-1)!;
  assert.equal(receipt.actor, 0);
  assert.equal(receipt.cash, 400);
  assert.equal(receipt.movementId, view(g).movement!.id);
  assert.deepEqual(receipt.lines, ["급여 입금 +400만 원"]);
  assert.equal(view(g).receipts!.length, before + 1);
  assert.equal(g.act(0, "journeyRoll"), false);
  assert.equal(view(g).receipts!.length, before + 1);
});
test("wedding and child receipts name the actor and do not replay same-id cues on subsequent choices", () => {
  const g = game(3);
  act(g, "journeyPath:A");
  g.players[0].position = "J3-B01";
  act(g, "journeyRoll");
  const r = view(g, 1).receipts!.at(-1)!;
  assert(r.lines.some((l) => l.includes("배우자")));
  assert.equal(r.actor, 0);
  act(g, "journeyPath:A");
  assert(
    !view(g)
      .receipts!.at(-1)!
      .lines.some((l) => l.includes("배우자")),
  );
});
test("held-card notices never reveal another player's private title, ability, definition or instance id", () => {
  const g = game(
    2,
    JOURNEY_TEST_EVENTS.filter((e) => e.id === "repair-cover"),
  );
  act(g, "journeyPath:A");
  act(g, "journeyRoll");
  const remote = view(g, 1),
    card = view(g).cards[0];
  const serialized = JSON.stringify(remote.receipts);
  assert(!serialized.includes(card.id));
  assert(!serialized.includes(card.title));
  assert(!serialized.includes(card.definitionId));
  assert.match(serialized, /새 손패 1장/);
  assert(!serialized.includes('"debt"'));
});
test("same-roll snapshots merge; two faster peer rolls queue instead of replacing the moving actor", () => {
  const g = game();
  const initial = view(g);
  let state = { latest: initial, queue: [] as (typeof initial)[] };
  assert.equal(enqueueJourney(state, initial, false), state);
  act(g, "journeyPath:A");
  act(g, "journeyRoll");
  const first = view(g);
  state = enqueueJourney(state, first, false);
  act(g, "journeyPath:B");
  state = enqueueJourney(state, view(g), false);
  assert.equal(state.queue.length, 1);
  act(g, "journeyRoll");
  const second = view(g);
  state = enqueueJourney(state, second, false);
  assert.deepEqual(
    state.queue.map((v) => v.movement?.actor),
    [0, 1],
  );
  assert.equal(state.queue[0].movement!.id, first.movement!.id);
  assert.equal(enqueueJourney(state, first, false), state);
  assert.equal(enqueueJourney(state, second, true).queue.length, 0);
});
test("21 original moments offer equal district exposure and mandatory choices always have a free route", () => {
  assert.equal(JOURNEY_LIFE_MOMENTS.length, 21);
  for (let segment = 1; segment <= 7; segment++) {
    const moments = JOURNEY_LIFE_MOMENTS.filter((e) =>
      e.condition?.segments?.includes(segment),
    );
    assert.equal(moments.length, 3);
    assert(
      moments.every(
        (e) =>
          !e.condition?.jobTags && !e.condition?.skill && !e.condition?.home,
      ),
    );
    const cash = moments.flatMap((e) =>
      e.mode === "immediate" ? [e.effect.cash] : [],
    );
    assert.deepEqual(cash, [220, -180]);
    for (const e of moments)
      if (e.mode === "choice")
        assert(e.options.some((o) => !o.require && !(o.effect.cash! < 0)));
  }
});

test("original applied event receipt names its cause and shows the expense, never borrowed cash as income", () => {
  for (const [id, cash] of [
    ["life-first-project", 220],
    ["life-moving-boxes", -180],
  ] as const) {
    const events = JOURNEY_LIFE_MOMENTS.filter((e) => e.id === id);
    const g = game(2, events);
    act(g, "journeyPath:A");
    g.players[0].cash = 50;
    act(g, "journeyRoll");
    const receipt = view(g, 1).receipts!.at(-1)!;
    assert.equal(receipt.cash, cash);
    assert.equal(receipt.skill, 1);
    assert.equal(receipt.memory, 2);
    assert(receipt.lines.includes(events[0].description));
    assert(!JSON.stringify(receipt).includes('"debt"'));
  }
});

test("a queued next roll waits for same-roll family boarding, but explicit skip always releases it", () => {
  const g = game();
  act(g, "journeyPath:A");
  act(g, "journeyRoll");
  const family = view(g);
  act(g, "journeyPath:B");
  act(g, "journeyRoll");
  const later = view(g);
  const state = { latest: later, queue: [later] };
  assert.equal(journeyPlaybackView(state, family, true, false), family);
  assert.equal(journeyPlaybackView(state, family, false, false), later);
  assert.equal(journeyPlaybackView(state, family, true, true), later);
});
