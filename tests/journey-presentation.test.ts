import assert from "node:assert/strict";
import test from "node:test";
import type {
  JourneyMovement,
  JourneyPassenger,
} from "../shared/journey-city.ts";
import {
  journeyPresentationAt,
  journeyPresentationPlan,
  journeyRenderTime,
  journeyTravelBeats,
  nextJourneyPresentation,
  JOURNEY_BOARD_MS,
  JOURNEY_DRIVE_MS,
  JOURNEY_HOLD_MS,
  JOURNEY_SPIN_MS,
  JOURNEY_TILE_MS,
} from "../web/journey-presentation.ts";
import {
  buildJourneyCar,
  disposeJourneyCar,
} from "../web/journey-city-cars.ts";

const spouse: JourneyPassenger = {
  id: "J-spouse-receipt",
  role: "spouse",
  seat: 1,
  eventId: "J-family-park",
};
const move: JourneyMovement = {
  id: 12,
  actor: 1,
  from: "J3-B01",
  roll: 9,
  path: ["J3-B02", "J3-B03", "J3-B04"],
  cues: [
    {
      id: "married",
      kind: "board",
      step: 2,
      cell: "J3-B03",
      passenger: spouse,
    },
    { id: "plaza", kind: "stop", step: 3, cell: "J3-B04" },
  ],
};

test("confirmed number settles before the first drive; a short server path never gains extra tiles", () => {
  const plan = journeyPresentationPlan(move, 100);
  assert.equal(plan.actor, 1);
  assert.equal(plan.roll, 9);
  assert.equal(plan.spinEndsAt, 100 + JOURNEY_SPIN_MS);
  assert.equal(plan.startsAt, plan.spinEndsAt + JOURNEY_HOLD_MS);
  assert.equal(journeyPresentationAt(plan, 100)?.stage, "spinning");
  assert.equal(journeyPresentationAt(plan, plan.spinEndsAt)?.stage, "landed");
  assert.equal(journeyPresentationAt(plan, plan.startsAt - 1)?.stage, "landed");
  assert.equal(journeyPresentationAt(plan, plan.startsAt)?.stage, "moving");
  const { beats, end } = journeyTravelBeats(move, plan.startsAt);
  assert.deepEqual(
    beats.map(({ from, tile, step }) => [from, tile, step]),
    [
      ["J3-B01", "J3-B02", 1],
      ["J3-B02", "J3-B03", 2],
      ["J3-B03", "J3-B04", 3],
    ],
  );
  for (const [i, beat] of beats.entries()) {
    assert.equal(beat.arrival - beat.start, JOURNEY_DRIVE_MS);
    assert(beat.end - beat.arrival >= JOURNEY_TILE_MS);
    if (i) assert.equal(beat.start, beats[i - 1].end);
  }
  assert(beats[1].end - beats[1].arrival >= JOURNEY_BOARD_MS);
  assert.deepEqual(
    beats[1].cues.map((cue) => cue.passenger?.id),
    [spouse.id],
  );
  assert.equal(plan.endsAt, end);
  assert.equal(journeyPresentationAt(plan, end), undefined);
});

test("ten confirmed tiles stay distinct and take 1.5s with no boarding", () => {
  const long = {
    ...move,
    roll: 10,
    path: Array.from({ length: 10 }, (_, index) => "tile-" + index),
    cues: [],
  };
  const { beats, end } = journeyTravelBeats(long, 100);
  assert.equal(end - 100, 1500);
  assert.deepEqual(
    beats.map((beat) => beat.tile),
    long.path,
  );
  assert(beats.every((beat) => beat.end - beat.arrival >= 54));
});

test("first/resume snapshots, older moves and local skip do not reanimate or lock input", () => {
  const initial = { seen: move.id };
  assert.equal(nextJourneyPresentation(initial, move, false, 300), initial);
  assert.equal(
    nextJourneyPresentation(initial, undefined, false, 310),
    initial,
  );
  const fresh = nextJourneyPresentation({ seen: 11 }, move, false, 500);
  assert.equal(fresh.plan?.beganAt, 500);
  assert.equal(nextJourneyPresentation(fresh, move, false, 550), fresh);
  const cancelled = nextJourneyPresentation(fresh, move, true, 551);
  assert.equal(cancelled.plan, undefined);
  assert.equal(nextJourneyPresentation(cancelled, move, false, 552), cancelled);
  assert.equal(
    nextJourneyPresentation(cancelled, { ...move, id: 11 }, false, 553),
    cancelled,
  );
  const latest = nextJourneyPresentation(
    fresh,
    { ...move, id: 20 },
    false,
    580,
  );
  assert.equal(latest.plan?.id, 20);
  assert.equal(latest.plan?.beganAt, 580);
  assert.equal(
    nextJourneyPresentation(latest, undefined, false, 581).plan,
    undefined,
  );
});

test("female spouse uses the shared board and portrait model without altering the confirmed seat", () => {
  const driver: JourneyPassenger = {
    ...spouse,
    id: "J-driver",
    role: "driver",
    seat: 0,
  };
  const car = buildJourneyCar(1, 4, [driver, spouse]);
  try {
    const figure = car.passengerNodes.get(spouse.id)!;
    assert.equal(figure.userData.appearance, "spouse-bob");
    assert.equal(figure.name, spouse.id);
    assert.deepEqual(figure.position.toArray(), Object.values(car.seatFor(1)));
    assert.equal(
      car.passengerNodes.get(driver.id)!.userData.appearance,
      "driver",
    );
  } finally {
    disposeJourneyCar(car);
  }
});

test("a delayed native frame passes each exact arrival instead of jumping to the destination", () => {
  const { beats, end } = journeyTravelBeats(move, 0);
  const stops = beats.map((beat) => beat.arrival);
  const length = 18;
  const sampled: number[] = [0];
  for (let i = 0; i < length && sampled.at(-1)! < end; i++)
    sampled.push(journeyRenderTime(sampled.at(-1)!, 1500, stops));
  assert.deepEqual(
    sampled.filter((value) => stops.includes(value)),
    stops,
  );
  assert.equal(sampled[0], 0);
  assert(sampled.at(-1)! >= end);
  assert.equal(journeyRenderTime(0, 0, stops), 0);
});
