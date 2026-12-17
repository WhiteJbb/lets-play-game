import { test } from "node:test";
import assert from "node:assert/strict";
import * as T from "three";
import { nightSpaces } from "../shared/night-market.ts";
import {
  buildMarketCity,
  builtCityIDs,
  disposeMarketModel,
  marketMaterials,
} from "../web/night-market-models.ts";
test("each perimeter city has a distinct multistage physical mesh", () => {
  const materials = marketMaterials("#54f3e2");
  const cities = nightSpaces.filter((s) => s.kind === "city");
  assert.deepEqual([...builtCityIDs], [...cities.map((c) => c.id)]);
  const allSignatures = new Set();
  const limitsByCity = new Map<number, number[]>();
  for (const city of cities) {
    const boundsByCity: number[] = [];
    for (const tier of [1, 2, 3]) {
      const model = buildMarketCity(city.id, tier, materials);
      const meshes: T.Mesh[] = [];
      model.traverse((o) => {
        if (o instanceof T.Mesh) meshes.push(o);
      });
      assert.ok(meshes.length > 3, city.name + " " + tier + " meshes");
      const bounds = new T.Box3().setFromObject(model),
        dim = bounds.getSize(new T.Vector3());
      assert.ok(dim.x >= 0.85 && dim.x <= 1.75, city.name + " width " + dim.x);
      assert.ok(dim.z >= 0.44 && dim.z <= 1.1, city.name + " depth " + dim.z);
      assert.ok(dim.y >= 0.2 && dim.y <= 2.2, city.name + " height " + dim.y);
      assert.ok(
        meshes.every(
          (m) =>
            m.geometry.getAttribute("normal").count ===
            m.geometry.getAttribute("position").count,
        ),
      );
      const silhouette =
        meshes
          .map((m) => m.geometry.getAttribute("position").count)
          .sort((a, b) => a - b)
          .join(",") +
        dim
          .toArray()
          .map((x) => x.toFixed(3))
          .join(",");
      assert.ok(
        !allSignatures.has(silhouette),
        city.name + " " + tier + " geometry signature",
      );
      allSignatures.add(silhouette);
      boundsByCity.push(dim.y);
      disposeMarketModel(model);
    }
    limitsByCity.set(city.id, boundsByCity);
  }
  for (const ids of [2, 21]) {
    const [low, hotel, landmark] = limitsByCity.get(ids)!;
    assert.ok(low < hotel && hotel < landmark);
  }
  assert.equal(allSignatures.size, 60);
  for (const material of Object.values(materials)) material.dispose();
});
