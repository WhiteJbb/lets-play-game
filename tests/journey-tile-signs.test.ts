import { strict as assert } from "node:assert";
import test from "node:test";
import {
  JOURNEY_CELLS,
  JOURNEY_FORKS,
  JOURNEY_START,
  JOURNEY_END,
} from "../shared/journey-city.ts";
import {
  JOURNEY_SIGNS,
  JOURNEY_SIGN_CELLS,
  JOURNEY_SIGN_TIMING,
  journeySignKind,
} from "../web/journey-tile-signs.ts";

test("Journey map signs follow the actual pass, land and forced-stop rules", () => {
  const timing = (id: string) => {
    const kind = journeySignKind(JOURNEY_CELLS[id]);
    return kind ? JOURNEY_SIGNS[kind].timing : undefined;
  };
  for (const id of ["J1-A03", "J2-C03", "J3-B03", "J4-B03", "J7-B06"])
    assert.equal(timing(id), "pass", id);
  for (const id of ["J1-A02", "J4-B07", "J4-C02", "J7-B09"])
    assert.equal(timing(id), "land", id);
  for (const { stop } of JOURNEY_FORKS)
    assert.equal(timing(stop), "stop", stop);
  assert.equal(journeySignKind(JOURNEY_CELLS["J3-C06"]), "house");
  assert.equal(journeySignKind(JOURNEY_CELLS[JOURNEY_END]), "retire");
  assert.equal(journeySignKind(JOURNEY_CELLS[JOURNEY_START]), "start");
  assert.equal(timing("J1-A01"), undefined);
  assert.equal(
    JOURNEY_SIGN_CELLS.length,
    Object.values(JOURNEY_CELLS).filter(
      (c) => c.id === JOURNEY_START || c.effects.length,
    ).length,
  );
  assert.equal(JOURNEY_SIGN_TIMING.pass, "통과해도 발동");
  assert.equal(JOURNEY_SIGN_TIMING.land, "멈춤 때만");
});
test("Journey sign shapes remain distinguishable without colour", () => {
  const signatures = Object.values(JOURNEY_SIGNS).map((v) =>
    JSON.stringify(v.strokes),
  );
  assert.equal(new Set(signatures).size, signatures.length);
  for (const { strokes } of Object.values(JOURNEY_SIGNS))
    for (const stroke of strokes) {
      assert.equal(stroke.length % 2, 0);
      assert.ok(stroke.length >= 4 && stroke.every((v) => v >= 0 && v <= 24));
    }
});
