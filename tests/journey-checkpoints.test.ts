import test from "node:test";
import assert from "node:assert/strict";
import { JOURNEY_COSTS } from "../shared/journey-city.ts";
import { JourneyCity } from "../server/journey-city.ts";
import {
  JOURNEY_LIFE_MOMENTS,
  JOURNEY_TEST_EVENTS,
} from "../shared/journey-content.ts";
import {
  journeyPresentationPlan,
  journeyPresentationAt,
} from "../web/journey-presentation.ts";
const view = (g: JourneyCity, me = 0) => g.view(me).journeyCity!;
const act = (g: JourneyCity, key: string) => assert(g.act(g.turn, key), key);
const make = (
  roll = 10,
  events = JOURNEY_TEST_EVENTS.slice(0, 0),
  now = () => 1000,
) =>
  new JourneyCity(["솔", "별"], {
    starter: true,
    events,
    now,
    random: (min, max) => (min === 1 && max === 11 ? roll : min),
  });
test("each salary checkpoints at its own tile; confirmations resume exact remaining path without reroll or future money", () => {
  const g = make();
  act(g, "journeyPath:A");
  const cash = g.players[0].cash;
  act(g, "journeyRoll");
  const first = structuredClone(view(g));
  assert.equal(first.players[0].position, "J1-A03");
  assert.equal(first.checkpoint?.remaining, 7);
  assert.equal(first.players[0].cash, cash + 400);
  assert.equal(g.turn, 0);
  assert(!g.act(1, first.checkpoint!.key));
  assert(!g.act(0, "journeyRoll"));
  assert.equal(g.view(1).moves.length, 0);
  act(g, first.checkpoint!.key);
  assert(!g.act(0, first.checkpoint!.key));
  const second = structuredClone(view(g));
  assert.equal(second.players[0].position, "J1-C03");
  assert.equal(second.checkpoint?.remaining, 1);
  assert.equal(second.players[0].cash, cash + 800);
  assert(second.movement!.continuation);
  assert.equal(second.movement!.offset, 3);
  assert.equal(second.movement!.rollId, first.movement!.rollId);
  const plan = journeyPresentationPlan(second.movement!, 123);
  assert.equal(plan.startsAt, 123);
  assert.equal(journeyPresentationAt(plan, 123)?.stage, "moving");
  act(g, second.checkpoint!.key);
  assert.equal(g.turn, 1);
  assert.equal(view(g).checkpoint, undefined);
  assert.equal(g.players[0].position, "J1-C04");
  assert.equal(g.players[0].cash, cash + 800);
  assert.equal(
    [
      ...first.movement!.path,
      ...second.movement!.path,
      ...view(g).movement!.path,
    ].length,
    10,
  );
});
test("arrival-only event stays secret until draw; reload projection and repeated actions never reroll or repay", () => {
  const events = JOURNEY_LIFE_MOMENTS.filter(
    (e) => e.id === "life-first-project",
  );
  const g = make(2, events);
  act(g, "journeyPath:A");
  const cash = g.players[0].cash;
  act(g, "journeyRoll");
  assert.equal(view(g).pending?.kind, "event-draw");
  assert.equal(g.players[0].cash, cash);
  const key = view(g).pending!.options[0].key;
  for (const me of [0, 1]) {
    const wire = JSON.stringify(g.view(me));
    assert(!wire.includes(events[0].title));
    assert(!wire.includes(events[0].id));
  }
  assert.deepEqual(view(g), view(g));
  assert(!g.act(1, key));
  act(g, key);
  assert(!g.act(0, key));
  assert.equal(g.players[0].cash, cash + 220);
  assert.equal(view(g).checkpoint?.receipt.title, events[0].title);
  assert.equal(g.turn, 0);
  const checkpoint = view(g).checkpoint!;
  act(g, checkpoint.key);
  assert.equal(g.turn, 1);
  assert(!view(g).checkpoint);
  assert(!g.act(0, checkpoint.key));
  assert.equal(g.players[0].cash, cash + 220);
  const crossing = make(4, events);
  act(crossing, "journeyPath:A");
  act(crossing, "journeyRoll");
  assert.equal(view(crossing).pending, undefined);
  assert(!view(crossing).cards.some((c) => c.definitionId === events[0].id));
});
test("marriage checkpoint is stable across reconnect views and timeout resumes once; event deck also has bounded idle recovery", () => {
  let now = 1000;
  const g = make(3, [], () => now);
  act(g, "journeyPath:A");
  g.players[0].position = "J3-B01";
  act(g, "journeyRoll");
  const cp = view(g).checkpoint!;
  assert.equal(g.players[0].position, "J3-B03");
  assert.equal(g.players[0].passengers.length, 2);
  assert.equal(cp.remaining, 1);
  assert.deepEqual(view(g).checkpoint, cp);
  assert(!g.expire(cp.deadline - 1));
  now = cp.deadline;
  assert(g.expire(now));
  assert(!g.expire(now));
  assert(!g.act(0, cp.key));
  assert.equal(g.players[0].passengers.length, 2);
  assert.equal(g.players[0].position, "J3-B04");
  const event = make(
    2,
    JOURNEY_LIFE_MOMENTS.filter((e) => e.id === "life-first-project"),
    () => now,
  );
  act(event, "journeyPath:A");
  act(event, "journeyRoll");
  const deadline = event.timeoutAt()!;
  assert(!event.expire(deadline - 1));
  now = deadline;
  assert(event.expire(now));
  assert(view(event).checkpoint);
  assert.equal(event.timeoutAt(), now + 90000);
  now += 90000;
  assert(event.expire(now));
  assert.equal(event.turn, 1);
});
test("drawn choice card uses its options as confirmation, and private held cards never leak to observers", () => {
  const event = JOURNEY_LIFE_MOMENTS.find((e) => e.mode === "choice")!;
  const g = make(2, [event]);
  act(g, "journeyPath:A");
  act(g, "journeyRoll");
  act(g, view(g).pending!.options[0].key);
  assert.equal(view(g).pending?.kind, "event");
  assert(!view(g).checkpoint);
  act(g, g.view(0).moves[0].key);
  assert.equal(g.turn, 1);
  assert(!view(g).checkpoint);
  const held = make(
    2,
    JOURNEY_TEST_EVENTS.filter((e) => e.id === "repair-cover"),
  );
  act(held, "journeyPath:A");
  act(held, "journeyRoll");
  act(held, view(held).pending!.options[0].key);
  const own = view(held).cards.find((c) => c.zone === "hand")!;
  assert(own);
  assert(view(held).checkpoint);
  const wire = JSON.stringify(held.view(1));
  assert(!wire.includes(own.id));
  assert(!wire.includes(own.title));
  assert(!wire.includes(own.definitionId!));
});
test("deterministic whole-game economics match before/after checkpoints across 2,4,6 seats and both initial routes", () => {
  for (const seats of [2, 4, 6])
    for (const route of ["A", "B"])
      for (const seed of [17, 501]) {
        const run = (checkpoints: boolean) => {
          let random = seed;
          const g = new JourneyCity(
            Array.from({ length: seats }, (_, i) => "손님" + i),
            {
              checkpoints,
              random: (min, max) => {
                random = (Math.imul(random, 1664525) + 1013904223) >>> 0;
                return min + (random % (max - min));
              },
            },
          );
          let count = 0;
          while (!g.result && count++ < 4000) {
            const v = g.view(g.turn);
            const option =
              v.moves.find((m) => m.key === "journeyPath:" + route) ??
              v.moves[0];
            assert(option, "no deadlock");
            act(g, option.key);
          }
          assert(g.result, "all seats retire");
          return g.players.map((p) => ({
            cash: p.cash,
            debt: p.debt,
            settlement: p.settlement,
            position: p.position,
            passengers: p.passengers.map((x) => x.role),
            salary: p.salary,
            skill: p.skill,
            memory: p.memory,
            cards: p.cards.map((c) => [
              c.definitionId,
              c.amount,
              c.status,
              c.choice,
            ]),
          }));
        };
        assert.deepEqual(run(true), run(false), `${seats}/${route}/${seed}`);
      }
});

test("late observer queue retains the checkpoint even if the actor already confirmed its last tile", async () => {
  const { enqueueJourney } = await import("../web/journey-playback.ts");
  const g = make(3);
  const initial = view(g);
  act(g, "journeyPath:A");
  act(g, "journeyRoll");
  const stopped = view(g);
  let queue = enqueueJourney({ latest: initial, queue: [] }, stopped, false);
  act(g, stopped.checkpoint!.key);
  assert.equal(g.turn, 1);
  queue = enqueueJourney(queue, view(g), false);
  assert.equal(queue.queue[0].checkpoint?.id, stopped.checkpoint!.id);
  assert.equal(queue.queue[0].players[0].position, "J1-A03");
  assert.equal(queue.latest.checkpoint, undefined);
});

test("investment maturity is read before the next mandatory route choice without moving beyond its stop", () => {
  const g = make(1);
  act(g, "journeyPath:A");
  const p = g.players[0];
  p.position = "J6-C05";
  const card = {
    id: "invest-fixture",
    definitionId: "deposit",
    owner: 0,
    kind: "investment" as const,
    title: "정기 예금",
    description: "만기 회수",
    zone: "table" as const,
    status: "active" as const,
    acquiredTurn: 1,
    cell: "J6-A01",
    amount: -500,
  };
  p.cards.push(card);
  p.investment = { type: "deposit", card };
  const before = p.cash;
  act(g, "journeyRoll");
  const cp = view(g).checkpoint!;
  assert(cp);
  assert.equal(cp.receipt.cash, JOURNEY_COSTS.depositReturn);
  assert.match(cp.receipt.lines.join(" "), /회수/);
  assert.equal(view(g).pending?.kind, "path");
  assert.equal(p.position, "J6-C06");
  assert.equal(g.turn, 0);
  assert(g.view(0).moves.every((m) => m.key === cp.key));
  act(g, cp.key);
  assert(!view(g).checkpoint);
  assert.equal(view(g).pending?.kind, "path");
  assert.equal(p.position, "J6-C06");
  assert.equal(p.cash, before + JOURNEY_COSTS.depositReturn);
  assert(!g.act(0, cp.key));
  act(g, "journeyPath:A");
  assert.equal(g.turn, 1);
});
