import assert from "node:assert/strict";
import { test } from "node:test";
import {
  journeyContent,
  type JourneyCondition,
  type JourneyEffect,
} from "../shared/journey-content.ts";

test("Journey content supports the exact starter and the expanded season without changing IDs", () => {
  const starter = journeyContent("starter-v1");
  const city = journeyContent();
  assert.deepEqual(
    [starter.jobs.length, starter.homes.length, starter.events.length],
    [4, 3, 12],
  );
  assert.deepEqual(
    [city.jobs.length, city.homes.length, city.events.length],
    [20, 12, 102],
  );
  for (const key of ["jobs", "homes", "events"] as const) {
    const ids = new Set(city[key].map((x) => x.id));
    assert.equal(ids.size, city[key].length);
    assert.ok(starter[key].every((x) => ids.has(x.id)));
  }
  assert(starter.jobs[0].salary !== starter.jobs[1].salary);
  assert(starter.jobs[2].salary !== starter.jobs[3].salary);
  assert(
    city.jobs.every((j) =>
      j.track === "work"
        ? j.salary >= 350 && j.salary <= 450
        : j.salary >= 620 && j.salary <= 780,
    ),
  );
  assert.ok(
    city.homes.every(
      (h) =>
        h.sale[0] < h.sale[1] && h.sale[0] <= h.price && h.sale[1] >= h.price,
    ),
  );
  assert.equal(
    new Set(city.events.map((e) => e.description)).size,
    city.events.length,
  );
  assert.deepEqual(
    starter.events.flatMap((e) => (e.mode === "held" ? [e.ability] : [])),
    ["repair", "career"],
  );
  for (const event of city.events) {
    if (event.mode === "choice")
      assert.ok(
        event.options.some((o) => !o.require),
        event.id,
      );
    assert.ok(
      (event.condition?.segments ?? []).every(
        (segment) => segment >= 1 && segment <= 7,
      ),
    );
  }
});

test("expanded events differ in playable effects, eligibility or choices, not just text and cash amounts", () => {
  const conditions = (value: JourneyCondition | undefined) =>
    Object.fromEntries(
      Object.entries(value ?? {})
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([key, entry]) => [
          key,
          Array.isArray(entry) ? [...entry].sort() : entry,
        ]),
    );
  const outcomes = ({ cash, skill, memory, repair }: JourneyEffect) => [
    Math.sign(cash ?? 0),
    skill ?? 0,
    memory ?? 0,
    !!repair,
  ];
  const { events } = journeyContent();
  const signatures = events.map((event) =>
    JSON.stringify([
      event.mode,
      conditions(event.condition),
      event.mode === "immediate"
        ? outcomes(event.effect)
        : event.mode === "held"
          ? event.ability
          : event.options
              .map((option) =>
                JSON.stringify([
                  conditions(option.require),
                  outcomes(option.effect),
                ]),
              )
              .sort(),
    ]),
  );
  assert.ok(events.length >= 100);
  assert.equal(new Set(signatures).size, events.length);
});
