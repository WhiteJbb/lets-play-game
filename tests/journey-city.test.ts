import { test } from "node:test";
import assert from "node:assert/strict";
import { Journey } from "../server/journey.ts";
import { JourneyCity } from "../server/journey-city.ts";
import { start } from "../server/engine.ts";
import { playerCounts } from "../shared/games.ts";
import {
  JOURNEY_CELLS,
  JOURNEY_FORKS,
  JOURNEY_START,
  JOURNEY_END,
} from "../shared/journey-city.ts";
import {
  JOURNEY_HOMES,
  JOURNEY_JOBS,
  JOURNEY_TEST_EVENTS,
} from "../shared/journey-content.ts";

const names = ["솔", "별", "연우", "민트", "도하", "유자"];
const fixed = (faces: number[], events: typeof JOURNEY_TEST_EVENTS = []) =>
  new JourneyCity(names.slice(0, 2), {
    random: (min, max) =>
      min === 1 && max === 11 ? (faces.shift() ?? 7) : min,
    events,
    starter: true,
    checkpoints: false,
  });
const view = (g: JourneyCity, me = g.turn) => g.view(me).journeyCity!;
function act(g: JourneyCity, key: string, seat = g.turn) {
  assert(g.act(seat, key), key);
}
function drawCareer(g: JourneyCity, option = 0) {
  const pending = view(g).pending;
  assert.equal(pending?.kind, "job");
  const blind = pending!.options.filter((o) => o.id !== "later");
  assert.equal(blind[option].detail, undefined);
  assert.match(blind[option].label, /직업 카드 .*뽑기/);
  assert.match(blind[option].key, /^journeyPick:career-/);
  act(g, blind[option].key);
  assert.equal(view(g).pending?.kind, "job-reveal");
  assert(!g.act(g.turn, blind[option].key));
  act(g, view(g).pending!.options[0].key);
}
function advance(g: JourneyCity, target: number) {
  for (let i = 0; g.turn !== target && i < 300; i++)
    act(g, g.view(g.turn).moves[0].key);
  assert.equal(g.turn, target);
}
function place(g: JourneyCity, node: string, seat = 0) {
  g.players[seat].position = node;
}
test("141 nodes, 147 directed edges and 128 pure routes through six ordered stops", () => {
  const nodes = Object.values(JOURNEY_CELLS);
  assert.equal(nodes.length, 141);
  assert.equal(
    nodes.reduce((total, n) => total + n.next.length, 0),
    147,
  );
  assert.equal(nodes.filter((n) => n.next.length === 2).length, 7);
  assert.equal(
    new Set(nodes.map((n) => n.position.x + " " + n.position.z)).size,
    141,
  );
  for (const lengths of JOURNEY_FORKS.map((f) => [
    f.A.cells.length,
    f.B.cells.length,
    f.common.length,
  ]).entries())
    assert.deepEqual(
      lengths[1],
      [
        [6, 10, 6],
        [6, 8, 6],
        [6, 7, 6],
        [7, 8, 6],
        [6, 9, 6],
        [6, 8, 6],
        [4, 11, 2],
      ][lengths[0]],
    );
  const roads: string[][] = [];
  function visit(id: string, path: string[]) {
    assert(!path.includes(id));
    assert(JOURNEY_CELLS[id]);
    const next = [...path, id];
    if (id === JOURNEY_END) roads.push(next);
    else {
      assert(JOURNEY_CELLS[id].next.length);
      JOURNEY_CELLS[id].next.forEach((dst) => visit(dst, next));
    }
  }
  visit(JOURNEY_START, []);
  assert.equal(roads.length, 128);
  assert.deepEqual(
    [
      Math.min(...roads.map((p) => p.length - 1)),
      Math.max(...roads.map((p) => p.length - 1)),
    ],
    [79, 99],
  );
  for (const road of roads)
    assert.deepEqual(
      road.filter((id) => JOURNEY_CELLS[id].effects.includes("stop")),
      JOURNEY_FORKS.slice(0, 6).map((f) => f.stop),
    );
});
test("two 4/9/3 paths: first and common pay happen only once, before work options", () => {
  const g = fixed([4, 4, 9, 9, 2, 3]);
  act(g, "journeyPath:A");
  act(g, "journeyRoll");
  assert.equal(view(g, 1).players[0].cash, 2400);
  assert.equal(view(g, 1).players[0].position, "J1-A04");
  assert.deepEqual(
    view(g, 1).movement!.cues.map((c) => [c.cell, c.amount]),
    [["J1-A03", 400]],
  );
  act(g, "journeyPath:B");
  act(g, "journeyRoll");
  assert.equal(view(g, 0).players[1].cash, 1300);
  assert.equal(view(g, 0).players[1].position, "J1-B04");
  act(g, "journeyRoll");
  assert.equal(view(g).players[0].position, "J1-C06");
  assert.equal(view(g).players[0].cash, 2800);
  assert.equal(view(g).movement!.path.length, 8);
  assert.doesNotMatch(
    JSON.stringify(view(g).pending),
    /정비사|사진사|mechanic|photographer/,
  );
  drawCareer(g);
  assert.equal(view(g).players[0].job?.id, "mechanic");
  assert.equal(view(g).players[0].salary, 430);
  assert.equal(view(g).pending?.kind, "path");
  act(g, "journeyPath:B");
  assert.equal(view(g).players[0].cash, 2700);
  act(g, "journeyRoll");
  assert.equal(view(g).players[1].position, "J1-C03");
  assert.equal(view(g).players[1].salary, 0);
  assert.equal(view(g).players[1].cash, 1300);
  advance(g, 1);
  act(g, "journeyRoll");
  assert.equal(view(g).players[1].position, "J1-C06");
  assert.equal(view(g).movement?.roll, 3);
  assert.equal(view(g).players[1].salary, 700);
  assert.equal(view(g).players[1].cash, 1300);
  assert.doesNotMatch(
    JSON.stringify(view(g).pending),
    /건축가|연구원|architect|ecologist/,
  );
  drawCareer(g, 1);
  assert.equal(view(g).players[1].job?.id, "ecologist");
  assert.equal(view(g).players[1].salary, 665);
});
test("family exact/pass arrivals, twins option, seat upgrade and private events", () => {
  const g = fixed([3, 7]);
  act(g, "journeyPath:A");
  place(g, "J3-B01");
  act(g, "journeyRoll");
  assert.equal(view(g, 1).players[0].passengers.length, 2);
  advance(g, 0);
  place(g, "J3-C06");
  g.players[0].branchHistory.push({ segment: 4, lane: "B" });
  act(g, "journeyRoll");
  assert.equal(view(g).players[0].position, "J4-B07");
  assert.equal(view(g).players[0].passengers.length, 3);
  assert.equal(view(g).pending?.kind, "twins");
  assert.equal(view(g, 1).pending?.options.length, 0);
  act(g, "journeyPick:welcome");
  const p = view(g, 1).players[0];
  assert.equal(p.carSeats, 6);
  assert.deepEqual(
    p.passengers.map((x) => x.seat),
    [0, 1, 2, 3, 4],
  );
  assert.deepEqual(
    view(g, 1).movement!.cues.map((c) => [c.step, c.passenger?.seat]),
    [
      [3, 2],
      [7, 3],
      [7, 4],
    ],
  );
  assert.equal(new Set(p.passengers.map((r) => r.id)).size, 5);
  assert.equal(
    view(g, 1).cards.some((c) => c.owner === 0),
    false,
  );
  assert(!g.act(0, "journeyPick:welcome"));

  for (const [roll, expected, at] of [
    [3, 2, "J4-B03"],
    [8, 2, "J4-B08"],
  ] as const) {
    const solo = fixed([roll]);
    act(solo, "journeyPath:A");
    place(solo, "J3-C06");
    solo.players[0].branchHistory.push({ segment: 4, lane: "B" });
    act(solo, "journeyRoll");
    assert.equal(view(solo, 1).players[0].position, at);
    const passengers = view(solo, 1).players[0].passengers;
    assert.equal(passengers.length, expected);
    assert.deepEqual(
      passengers.map((p) => p.seat),
      [0, 2],
    );
    assert.equal(view(solo, 1).pending?.kind, "path");
  }
  const skip = fixed([7]);
  act(skip, "journeyPath:A");
  place(skip, "J3-C06");
  skip.players[0].branchHistory.push({ segment: 4, lane: "B" });
  act(skip, "journeyRoll");
  act(skip, "journeyPick:stay");
  assert.equal(view(skip, 1).players[0].passengers.length, 2);
  assert.equal(view(skip, 1).players[0].cash, 2000);
});
test("held copies have distinct IDs, stay after use, and repair can be deferred", () => {
  const events = JOURNEY_TEST_EVENTS.filter((e) =>
    ["repair-cover", "repair-bill"].includes(e.id),
  );
  const g = fixed([2, 2, 2, 2, 2], events);
  act(g, "journeyPath:A");
  act(g, "journeyRoll");
  const id = view(g, 0).cards[0].id;
  assert.equal(view(g, 0).cards[0].title, "수리비 보장권");
  assert.equal(view(g, 1).players[0].handCount, 1);
  assert.equal(view(g, 1).cards.length, 0);
  advance(g, 0);
  place(g, "J1-C06");
  g.players[0].branchHistory.push({ segment: 2, lane: "A" });
  act(g, "journeyRoll");
  assert.equal(view(g).pending?.kind, "repair");
  act(g, "journeyPick:pay");
  assert.equal(view(g, 0).cards.find((c) => c.id === id)?.zone, "hand");
  advance(g, 0);
  place(g, "J1-C06");
  act(g, "journeyRoll");
  assert.equal(
    view(g, 0).cards.filter((c) => c.title === "수리비 보장권").length,
    2,
  );
  advance(g, 0);
  place(g, "J1-C06");
  act(g, "journeyRoll");
  act(g, "journeyPick:use");
  assert.deepEqual(
    view(g, 0)
      .cards.filter((c) => c.title === "수리비 보장권")
      .map((c) => c.zone),
    ["album", "hand"],
  );
  assert.equal(view(g, 0).cards.find((c) => c.id === id)?.status, "used");
  assert(!g.act(0, "journeyPick:use"));
  assert.equal(view(fixed([]), 0).cards.length, 0);
});
test("late investment is received once, and cash-purchased home is sold once", () => {
  const g = fixed([9, 6, 4, 2, 1, 10]);
  act(g, "journeyPath:A");
  act(g, "journeyRoll");
  advance(g, 0);
  place(g, "J3-C05");
  g.players[0].cash = 900;
  act(g, "journeyRoll");
  assert.equal(view(g).pending?.kind, "home");
  const options = view(g).pending!.options;
  assert.equal(options[0].loan, undefined);
  assert.equal(options[0].id, "roof");
  assert.deepEqual(options[0].homeSale, [550, 950]);
  assert.equal(options[1].blocked, true);
  assert(!g.act(0, options[1].key));
  act(g, options[0].key);
  assert.equal(g.players[0].cash, 200);
  assert.equal(g.players[0].debt, 0);
  act(g, "journeyPath:A");
  advance(g, 0);
  place(g, "J5-C05");
  g.players[0].cash = 500;
  act(g, "journeyRoll");
  act(g, "journeyPath:A");
  advance(g, 0);
  place(g, "J6-C05");
  act(g, "journeyRoll");
  assert.equal(view(g).players[0].cash, 600);
  assert.equal(view(g).cards.find((c) => c.title === "정기 예금")?.amount, 600);
  act(g, "journeyPath:A");
  advance(g, 0);
  place(g, "J7-C01");
  act(g, "journeyRoll");
  assert.deepEqual(view(g, 0).players[0].settlement, {
    cash: 600,
    homeSale: 550,
    bonus: 550,
    childCount: 0,
    childBonus: 0,
    eventCount: 0,
    eventBonus: 0,
    arrivalOrder: 1,
    arrivalBonus: 300,
    debt: 0,
    net: 2000,
  });
  assert.equal(view(g, 0).cards.find((c) => c.kind === "home")?.amount, 550);
  assert.equal(g.turn, 1);
  assert.equal(view(g, 1).players[0].settlement, undefined);
  assert.doesNotMatch(g.view(1).stats[0].value, /2,000/);
  assert(!g.act(0, "journeyRoll"));
});
test("full bot play for 2, 4 and 6 seats; new engine coexists with legacy path", () => {
  assert.deepEqual(playerCounts("journey"), [2, 3, 4, 5, 6]);
  assert.equal(playerCounts("world-trip").at(-1), 5);
  for (const seats of [2, 4, 6]) {
    const g = start.journey(names.slice(0, seats));
    assert(g instanceof JourneyCity);
    let actions = 0;
    while (!g.result && actions++ < 1000) {
      const moves = g.view(g.turn).moves;
      assert(moves.length);
      const desired = actions % 3 === 0 ? moves.at(-1)! : moves[0];
      assert(g.act(g.turn, desired.key));
    }
    assert(g.result);
    assert(view(g).players.every((p) => p.retired && p.settlement));
    assert(view(g).players.every((p) => p.branchHistory.length === 7));
  }
  assert(new Journey(names.slice(0, 2), () => 4).view(0).journey);
});

test("a tied highest settlement records a joint win, not a loss or draw", () => {
  const g = fixed([7, 7]);
  act(g, "journeyPath:A");
  place(g, "J7-C01");
  place(g, "J7-C01", 1);
  g.players.forEach((p) => {
    p.cash = 500 + p.seat * 100;
  }); // Offset the 1st/2nd arrival bonus so final net still ties.
  act(g, "journeyRoll");
  assert.equal(g.result, undefined);
  assert.equal(g.turn, 1);
  act(g, "journeyRoll");
  assert.match(g.result ?? "", /공동 우승/);
  assert.deepEqual(g.view(0).finalOutcomes, ["win", "win"]);
});

test("the fund cannot create debt when cash is short", () => {
  const g = fixed([1]);
  act(g, "journeyPath:A");
  place(g, "J6-C05");
  g.players[0].cash = 499;
  act(g, "journeyRoll");
  assert.equal(view(g).pending?.kind, "path");
  // J6-C06 opens the 7th fork, move fixture to previous mandatory stop.
  const g2 = fixed([1]);
  act(g2, "journeyPath:A");
  place(g2, "J5-C05");
  g2.players[0].cash = 499;
  act(g2, "journeyRoll");
  assert.equal(
    view(g2).pending?.options.find((o) => o.id === "B")?.blocked,
    true,
  );
  assert.equal(view(g2).pending?.options.find((o) => o.id === "A")?.cash, 0);
  assert(!g2.act(0, "journeyPath:B"));
  act(g2, "journeyPath:A");
  assert.equal(view(g2, 0).players[0].cash, 499);
  assert.equal(view(g2, 0).debt, 0);
});

test("career choice is stable before acceptance, and prior work remains in the album", () => {
  const data = JOURNEY_TEST_EVENTS.filter((e) => e.id === "career-letter");
  const g = fixed([2, 1, 10, 1, 3], data);
  act(g, "journeyPath:A");
  act(g, "journeyRoll");
  const recommendation = view(g, 0).cards[0];
  assert.equal(recommendation.definitionId, "career-letter");
  advance(g, 0);
  act(g, "journeyRoll");
  drawCareer(g);
  act(g, "journeyPath:A");
  advance(g, 0);
  const use = view(g, 0).cards.find((c) => c.id === recommendation.id)?.useKey;
  assert(use);
  act(g, use);
  const choices = view(g).pending!.options.filter((o) => o.id !== "later");
  assert.equal(choices.length, 9);
  assert(
    !choices.some((o) =>
      /사진사|회계|photographer|bookkeeper/.test(JSON.stringify(o)),
    ),
  );
  act(g, "journeyPick:later");
  act(g, use);
  const reopened = view(g).pending!.options.filter((o) => o.id !== "later");
  assert.deepEqual(
    reopened.map((o) => o.label),
    choices.map((o) => o.label),
  );
  assert(!g.act(g.turn, choices[0].key), "a closed offer token must expire");
  drawCareer(g);
  assert.equal(view(g).players[0].job?.id, "photographer");
  const occupations = view(g, 0).cards.filter((c) => c.kind === "job");
  assert.equal(occupations[0].status, "closed");
  assert.equal(occupations[0].zone, "album");
  assert.equal(occupations[1].status, "active");
  assert.equal(
    view(g, 0).cards.find((c) => c.id === recommendation.id)?.status,
    "used",
  );
  assert(!g.act(0, use));
  assert(view(g, 1).cards.every((c) => c.owner === 1));
});
test("first workshop opens the only shop; later work is paid and guests pay only while owner active", () => {
  const g = fixed([1, 1, 1, 1, 1, 1]);
  act(g, "journeyPath:A");
  place(g, "J3-C05");
  act(g, "journeyRoll");
  act(g, "journeyPick:skip");
  act(g, "journeyPath:A");
  assert.deepEqual(view(g, 1).shop, { owner: 0, cell: "J4-C02" });
  act(g, "journeyPath:A");
  place(g, "J3-C05", 1);
  act(g, "journeyRoll");
  act(g, "journeyPick:skip");
  act(g, "journeyPath:A");
  assert.equal(view(g, 0).players[1].cash, 2100);
  assert.equal(view(g, 0).shop?.owner, 0);
  act(g, "journeyRoll");
  place(g, "J4-C01", 1);
  act(g, "journeyRoll");
  assert.equal(view(g).pending?.kind, "shop");
  act(g, "journeyPick:photo");
  assert.equal(view(g, 0).players[0].cash, 2100);
  assert.equal(view(g, 0).players[1].cash, 2000);
  assert.equal(view(g, 0).players[1].memory, 2);
  place(g, "J7-C01");
  act(g, "journeyRoll");
  assert.equal(view(g, 1).players[0].retired, true);
  place(g, "J4-C01", 1);
  act(g, "journeyRoll");
  act(g, "journeyPick:photo");
  assert.equal(view(g, 0).players[0].cash, 2100);
  assert.equal(view(g, 0).players[1].cash, 2000);
  assert.equal(view(g, 0).players[1].memory, 3);
});

test("house budget: cannot buy with zero cash, may skip without borrowing", () => {
  const game = fixed([1]);
  act(game, "journeyPath:A");
  place(game, "J3-C05");
  game.players[0].cash = 0;
  act(game, "journeyRoll");
  const offer = view(game).pending?.options ?? [];
  assert.equal(offer.length, 4);
  const homes = offer.filter((option) => option.id !== "skip");
  assert(homes.every((house) => house.blocked && house.loan === undefined));
  for (const house of homes) assert(!game.act(0, house.key));
  act(game, "journeyPick:skip");
  assert.equal(game.players[0].debt, 0);
  assert.equal(game.players[0].home, undefined);
  assert.equal(view(game).pending?.kind, "path");
});

test("full neutral career positions cover every role in either path; selection is private until reveal", () => {
  for (const [lane, track] of [
    ["A", "work"],
    ["B", "college"],
  ] as const) {
    const pool = JOURNEY_JOBS.filter((job) => job.track === track);
    const found = [];
    for (let i = 0; i < pool.length; i++) {
      const game = new JourneyCity(names.slice(0, 2), {
        events: [],
        random: (min) => min,
      });
      act(game, "journeyPath:" + lane);
      place(game, "J1-C05");
      act(game, "journeyRoll");
      const pending = view(game, 0).pending!;
      assert.equal(pending.kind, "job");
      assert.equal(pending.options.length, 10);
      assert.deepEqual(view(game, 1).pending?.options, []);
      assert.deepEqual(game.view(1).moves, []);
      assert.equal(view(game, 1).players[0].job, undefined);
      assert.equal(
        view(game, 0).cards.filter((c) => c.kind === "job").length,
        0,
      );
      for (const [slot, item] of pending.options.entries()) {
        assert.deepEqual(Object.keys(item).sort(), ["id", "key", "label"]);
        assert.equal(item.label, `직업 카드 ${slot + 1}번 뽑기`);
        assert.match(item.key, /^journeyPick:career-[^:]+-\d+$/u);
        assert.ok(
          pool.every(
            (job) =>
              !item.key.includes(job.id) && !item.label.includes(job.title),
          ),
        );
      }
      const chosen = pending.options[i];
      assert(!game.act(1, chosen.key));
      assert(!game.act(0, "journeyPick:" + pool[i].id));
      act(game, chosen.key);
      found.push(view(game, 0).players[0].job?.id);
      assert.equal(view(game, 0).players[0].salary, pool[i].salary);
      assert.equal(
        view(game, 0).cards.filter((c) => c.kind === "job").length,
        1,
      );
      assert.equal(
        view(game, 1).cards.filter((c) => c.kind === "job").length,
        0,
      );
      assert(!game.act(0, chosen.key));
    }
    assert.deepEqual(
      found,
      pool.map((job) => job.id),
    );
    const shuffled = new JourneyCity(names.slice(0, 2), {
      events: [],
      random: (_min, max) => (max === 11 ? 1 : max - 1),
    });
    act(shuffled, "journeyPath:" + lane);
    place(shuffled, "J1-C05");
    act(shuffled, "journeyRoll");
    const slots = view(shuffled).pending!.options;
    assert.equal(slots.length, 10);
    act(shuffled, slots[0].key);
    assert.equal(view(shuffled).players[0].job?.id, pool.at(-1)?.id);
  }
});

test("all 12 face-up home types remain available; cash-only gallery rejects a stale expensive purchase", () => {
  const game = new JourneyCity(names.slice(0, 2), {
    events: [],
    random: (min) => min,
  });
  act(game, "journeyPath:A");
  place(game, "J3-C05");
  game.players[0].cash = 2200;
  game.players[1].home = {
    id: "green",
    title: "온실이 딸린 집",
    sale: [1500, 1950],
  };
  act(game, "journeyRoll");
  const options = view(game, 0).pending!.options;
  assert.equal(options.length, 13);
  assert.deepEqual(
    options.filter((o) => o.id !== "skip").map((o) => o.id),
    JOURNEY_HOMES.map((h) => h.id),
  );
  const green = options.at(-2)!;
  assert.equal(green.id, "green");
  assert.deepEqual(green.homeSale, [1500, 1950]);
  assert.deepEqual(view(game, 1).pending?.options, []);
  assert.equal(green.loan, undefined);
  assert(!game.act(1, green.key));
  game.players[0].cash = 1649;
  assert.equal(
    view(game, 0).pending!.options.find((o) => o.id === "green")?.blocked,
    true,
  );
  assert(!game.act(0, green.key));
  assert.equal(game.players[0].cash, 1649);
  game.players[0].cash = 1650;
  act(game, green.key);
  assert.equal(view(game, 0).players[0].cash, 0);
  assert.equal(view(game, 0).players[0].home?.id, "green");
  assert.equal(view(game, 0).debt, 0);
});
