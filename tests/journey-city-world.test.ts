import { test } from "node:test";
import assert from "node:assert/strict";
import { InstancedMesh, Raycaster, Vector3 } from "three";
import { JOURNEY_CELLS } from "../shared/journey-city.ts";
import type { JourneyPassenger } from "../shared/journey-city.ts";
import {
  buildJourneyCar,
  disposeJourneyCar,
} from "../web/journey-city-cars.ts";
import { createCityWorld } from "../web/journey-city-world.ts";

test("the 3D Journey uses the same 141 public tile centers and supports true lane raycasts", () => {
  const city = createCityWorld();
  city.object.updateMatrixWorld(true);
  assert.equal(JOURNEY_CELLS["J1-A04"].lane, "A");
  assert.equal(JOURNEY_CELLS["J1-B04"].lane, "B");
  const tiles = city.object.children.find(
    (o): o is InstancedMesh =>
      o instanceof InstancedMesh &&
      o.count === Object.keys(JOURNEY_CELLS).length,
  );
  assert(tiles);
  const rays = new Raycaster();
  for (const id of ["J1-A04", "J1-B04", "J4-B03", "J4-B07", "J7-B06"]) {
    const cell = JOURNEY_CELLS[id],
      target = city.routeTargets.get(id);
    assert(target);
    assert.equal(target.userData.branch, cell.lane);
    assert.equal(target.userData.segment, cell.segment);
    const { x, y, z } = cell.position;
    assert.equal(target.position.x, x);
    assert.equal(target.position.z, z);
    rays.set(new Vector3(x, y + 2, z), new Vector3(0, -1, 0));
    assert.equal(rays.intersectObject(target).length > 0, true);
  }
  city.highlight(1, "A");
  city.highlight(1, undefined);
  const blocked = new Vector3(-36, 0.26, 13.65);
  const eye = new Vector3(-36, 1.31, 21.4);
  assert.equal(city.clearView(eye, blocked), true);
  assert.equal(city.clearView(eye, blocked), false);
  assert.equal(city.clearView(eye, undefined), true);
});

test("car portraits and moving scenes use individual seats for spouse and children", () => {
  const driver: JourneyPassenger = {
    id: "driver",
    role: "driver",
    seat: 0,
    eventId: "START",
  };
  const baby: JourneyPassenger = {
    id: "baby",
    role: "child",
    seat: 2,
    eventId: "baby-event",
  };
  const married: JourneyPassenger = {
    id: "partner",
    role: "spouse",
    seat: 1,
    eventId: "wedding",
  };
  const twinA: JourneyPassenger = {
    id: "twin-a",
    role: "child",
    seat: 3,
    eventId: "twins",
  };
  const twinB: JourneyPassenger = {
    id: "twin-b",
    role: "child",
    seat: 4,
    eventId: "twins",
  };

  const independent = buildJourneyCar(0, 4, [driver, baby]);
  assert.equal(independent.passengerNodes.size, 2);
  assert.notDeepEqual(independent.seatFor(0), independent.seatFor(2));
  assert.equal(
    independent.riders.children.some((node) => node.position.z < 0),
    false,
  );
  disposeJourneyCar(independent);

  const expanded = buildJourneyCar(0, 6, [driver, married, baby, twinA, twinB]);
  assert.equal(expanded.passengerNodes.size, 5);
  assert.equal(
    new Set(
      expanded.riders.children.map((node) => node.position.toArray().join(":")),
    ).size,
    5,
  );
  assert.equal(expanded.seatFor(0).x, expanded.seatFor(1).x);
  assert(expanded.seatFor(2).x > expanded.seatFor(4).x);
  assert(expanded.passengerNodes.get("baby")?.children.length);
  disposeJourneyCar(expanded);
});
