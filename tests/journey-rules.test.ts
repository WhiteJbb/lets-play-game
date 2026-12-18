import test from "node:test";
import assert from "node:assert/strict";
import { JourneyCity } from "../server/journey-city.ts";
import {
  JOURNEY_CELLS,
  JOURNEY_FORKS,
  JOURNEY_COSTS as cost,
} from "../shared/journey-city.ts";
import { JOURNEY_LIFE_MOMENTS } from "../shared/journey-content.ts";
import { rankResult } from "../server/rank-adapters.ts";
const event = JOURNEY_LIFE_MOMENTS.filter((e) => e.id === "life-first-project");
const make = (roll = 4, seats = 2) =>
  new JourneyCity(
    Array.from({ length: seats }, (_, i) => "손님" + i),
    {
      events: event,
      random: (min, max) => (min === 1 && max === 11 ? roll : min),
    },
  );
const view = (g: JourneyCity, seat = 0) => g.view(seat).journeyCity!;
const act = (g: JourneyCity, key: string) => assert(g.act(g.turn, key), key);
test("62 actual action tiles repurpose blank road without new geometry or pass-trigger changes", () => {
  assert.equal(Object.keys(JOURNEY_CELLS).length, 141);
  assert.equal(
    Object.values(JOURNEY_CELLS).reduce((n, c) => n + c.next.length, 0),
    147,
  );
  assert.equal(
    Object.values(JOURNEY_CELLS).filter((c) => c.effects.includes("event"))
      .length,
    62,
  );
  for (const f of JOURNEY_FORKS)
    for (const lane of ["A", "B"] as const) {
      const road = f[lane].cells.map((id) => JOURNEY_CELLS[id]);
      assert(
        road.filter((c) => c.effects.includes("event")).length >=
          Math.floor(road.length / 2) - 1,
      );
    }
  for (const c of Object.values(JOURNEY_CELLS))
    if (c.effects.includes("event"))
      assert(
        !c.effects.some((e) =>
          ["salary", "baby", "spouse", "stop", "retire", "twins"].includes(e),
        ),
        c.id,
      );
});
test("a newly activated fourth tile draws only after salary confirmation and grants a separate retirement stamp", () => {
  const g = make();
  act(g, "journeyPath:A");
  act(g, "journeyRoll");
  assert.equal(g.players[0].position, "J1-A03");
  assert.equal(view(g).pending, undefined);
  assert.equal(g.players[0].cash, 2400);
  act(g, view(g).checkpoint!.key);
  assert.equal(g.players[0].position, "J1-A04");
  assert.equal(view(g).pending!.kind, "event-draw");
  assert.equal(g.players[0].cash, 2400);
  assert(!JSON.stringify(view(g, 1)).includes(event[0].title));
  act(g, view(g).pending!.options[0].key);
  assert.equal(g.players[0].cash, 2620);
  assert.equal(
    view(g).checkpoint!.receipt.retirementValue,
    cost.eventRetirement,
  );
  const earned = view(g).cards.find((c) => c.kind === "event")!;
  assert.equal(earned.retirementValue, cost.eventRetirement);
  assert.equal(earned.status, "applied");
  const cp = view(g).checkpoint!;
  act(g, cp.key);
  assert(!g.act(0, cp.key));
  assert.equal(g.players[0].cash, 2620);
});
test("children exclude driver/spouse and completed events exclude hand, active and used cards; every bonus settles once", () => {
  const g = make(1);
  act(g, "journeyPath:A");
  const p = g.players[0];
  p.position = "J7-C01";
  p.cash = 1000;
  p.debt = 100;
  p.memory = 999;
  p.passengers.push(
    { id: "spouse", role: "spouse", seat: 1, eventId: "w" },
    ...Array.from({ length: 3 }, (_, i) => ({
      id: "child" + i,
      role: "child" as const,
      seat: i + 2,
      eventId: "c",
    })),
  );
  const add = (
    id: string,
    zone: "hand" | "album",
    status: "stored" | "used" | "active" | "applied",
  ) =>
    p.cards.push({
      id,
      definitionId: id,
      owner: 0,
      kind: "event",
      title: id,
      description: id,
      zone,
      status,
      acquiredTurn: 1,
      cell: "J1-A02",
      retirementValue: cost.eventRetirement,
    });
  add("completed-a", "album", "applied");
  add("completed-b", "album", "applied");
  add("held", "hand", "stored");
  add("used-cover", "album", "used");
  add("unfinished", "album", "active");
  act(g, "journeyRoll");
  const s = p.settlement!;
  assert.equal(s.childCount, 3);
  assert.equal(s.childBonus, 3 * cost.childRetirement);
  assert.equal(s.eventCount, 2);
  assert.equal(s.eventBonus, 2 * cost.eventRetirement);
  assert.equal(s.arrivalOrder, 1);
  assert.equal(s.arrivalBonus, 300);
  assert.equal(s.debt, 110);
  assert.equal(
    s.net,
    1000 + 3 * cost.childRetirement + 2 * cost.eventRetirement + 300 - 110,
  );
  assert.equal(p.cash, 1000);
  assert.equal(view(g, 1).players[0].settlement, undefined);
  assert.equal(rankResult("journey", g), undefined);
  assert(p.representative);
  assert(
    p.representative.every(
      (c) =>
        !["자녀와 함께한 여정", "인생 기록 정산", "등대 마을 도착"].includes(
          c.title,
        ),
    ),
  );
  const frozen = structuredClone(s);
  assert(!g.act(0, "journeyRoll"));
  assert.deepEqual(p.settlement, frozen);
  assert.equal(
    p.cards.filter((c) => c.title === "자녀와 함께한 여정").length,
    1,
  );
});
test("arrival order rewards stop at third place for every 2–6 player count, without replay or mutating cash", () => {
  for (const seats of [2, 3, 4, 5, 6]) {
    const g = make(1, seats);
    act(g, "journeyPath:A");
    for (const p of g.players) {
      p.position = "J7-C01";
      p.cash = 1000;
    }
    for (let i = 0; i < seats; i++) {
      act(g, "journeyRoll");
      assert.equal(g.players[i].settlement!.arrivalOrder, i + 1);
      assert.equal(
        g.players[i].settlement!.arrivalBonus,
        Math.max(0, 300 - i * 100),
      );
      assert.equal(g.players[i].cash, 1000);
    }
    assert(g.result);
    for (const p of g.players) assert(!g.act(p.seat, "journeyRoll"));
    assert(g.view(0).journeyCity!.players.every((p) => p.settlement));
    assert.equal(g.outcomes![0], "win");
  }
});
