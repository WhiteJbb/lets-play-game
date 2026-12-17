import test from "node:test";
import assert from "node:assert/strict";
import { Journey } from "../server/journey.ts";
import { playerCounts } from "../shared/games.ts";
import {
  JOURNEY_LAST,
  JOURNEY_YEARS,
  journeyBadgeCount,
  journeyTotal,
} from "../shared/journey.ts";

const game = (...rolls: number[]) =>
  new Journey(["솔", "별"], () => rolls.shift() ?? 4);
const phases = (g: Journey) => g.view(g.turn).journey!;
const run = (g: Journey, action: string) =>
  assert(g.act(g.turn, action), action);
const chooseFirst = (g: Journey) => {
  const next = g.view(g.turn).moves.find((m) => m.key.startsWith("journey:"));
  assert(next);
  run(g, next.key);
};

test("journey: branching, legal actions, private control and real delayed salaries", () => {
  const g = game(1, 2, 3, 4, 1, 2);
  assert.deepEqual(playerCounts("journey"), [2, 3, 4, 5]);
  assert(!g.act(1, "origin:study"));
  assert(!g.act(0, "roll"));
  run(g, "origin:study");
  assert.equal(phases(g).people[0].funds, 4);
  assert.equal(phases(g).people[0].skill, 2);
  run(g, "roll");
  assert.equal(phases(g).people[0].funds, 4);
  assert.deepEqual(phases(g).last, {
    actor: 0,
    from: 0,
    to: 1,
    roll: 1,
    pay: 0,
  });
  assert.equal(g.view(1).moves.length, 0);
  run(g, "journey:1");
  assert.equal(phases(g).people[0].skill, 4);
  run(g, "origin:field");
  run(g, "roll");
  assert.equal(phases(g).people[1].funds, 11);
  assert.equal(phases(g).last?.pay, 4);
  chooseFirst(g);
  assert.equal(phases(g).year, 2);
  assert(!g.act(0, "origin:field"));
  run(g, "roll");
  assert.equal(phases(g).last?.pay, 0);
  chooseFirst(g);
  run(g, "roll");
  chooseFirst(g);
  assert.equal(phases(g).year, 3);
  run(g, "roll");
  assert.equal(phases(g).last?.pay, 5);
});

test("journey: blocked cost and experience are authoritative; promotion pays next year, max two", () => {
  const g = game(1, 1);
  g.year = 5;
  g.phase = "travel";
  g.people[0].path = "field";
  g.people[0].position = 12;
  g.people[0].funds = 1;
  run(g, "roll");
  assert.equal(phases(g).event?.title, "맡아 보는 프로젝트");
  assert.equal(phases(g).event?.choices[0].blocked, "역량 3 필요");
  g.people[0].skill = 3;
  g.people[0].funds = 2;
  assert.equal(phases(g).event?.choices[0].blocked, "자금 3 필요");
  assert(!g.act(0, "journey:0"));
  g.people[0].funds = 3;
  run(g, "journey:0");
  assert.equal(g.people[0].funds, 0);
  assert.equal(g.people[0].promotions, 1);
  g.turn = 0;
  g.phase = "travel";
  g.year++;
  g.people[0].position = 12;
  g.people[0].promotions = 2;
  run(g, "roll");
  assert.equal(phases(g).last?.pay, 6);
  assert.equal(
    phases(g).event?.choices[0].blocked,
    "급여는 두 번까지 올릴 수 있어요",
  );
});

test("journey: all five seats finish exactly ten years even after reaching the last stop", () => {
  const g = new Journey(["가", "나", "다", "라", "마"], () => 4);
  const years = [0, 0, 0, 0, 0];
  while (!g.result) {
    const v = phases(g),
      on = g.turn;
    if (v.phase === "origin")
      run(g, on % 2 === 0 ? "origin:field" : "origin:study");
    if (phases(g).phase === "travel") {
      run(g, "roll");
      years[on]++;
    }
    chooseFirst(g);
  }
  assert.deepEqual(years, Array(5).fill(JOURNEY_YEARS));
  assert.deepEqual(
    g.people.map((p) => p.position),
    Array(5).fill(JOURNEY_LAST),
  );
  assert.equal(g.view(0).moves.length, 0);
  const scores = phases(g).people.map((p) => p.score);
  assert.equal(g.view(4).stats[4].value, `${scores[4]}점`);
  assert.deepEqual(scores, g.people.map(journeyTotal));
  assert.equal(journeyBadgeCount({ funds: 26, skill: 5, memory: 6 }), 2);
  assert.equal(journeyTotal({ funds: 26, skill: 5, memory: 6 }), 54);
});
