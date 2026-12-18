import assert from "node:assert/strict";
import test from "node:test";
import * as T from "three";
import { buildWorldBank, worldBankBounds } from "../web/world-bank-model.ts";

test("bank has raised plinth, columns, door and readable facade with a board-safe footprint", () => {
  const bank = buildWorldBank();
  const size = new T.Box3().setFromObject(bank).getSize(new T.Vector3());
  assert(
    size.x <= worldBankBounds.width + 0.01 &&
      size.z <= worldBankBounds.depth + 0.01 &&
      size.y <= worldBankBounds.height + 0.01,
  );
  assert(size.x >= 2 && size.y >= 1.2);
  assert.equal(bank.children.filter((x) => x.name === "bank-column").length, 4);
  for (const name of [
    "stone-plinth",
    "bank-recessed-door",
    "gabled-bank-roof",
    "bank-readable-sign",
  ])
    assert(bank.getObjectByName(name));
  const sign = bank.getObjectByName("bank-readable-sign")!;
  assert(sign.position.z > 0 && sign.position.y > 1);
  const geometries = new Set<T.BufferGeometry>();
  const materials = new Set<T.Material>();
  bank.traverse((o) => {
    if (o instanceof T.Mesh) {
      geometries.add(o.geometry);
      for (const m of Array.isArray(o.material) ? o.material : [o.material])
        materials.add(m);
    }
  });
  assert(geometries.size >= 10);
  geometries.forEach((g) => g.dispose());
  materials.forEach((m) => m.dispose());
});
