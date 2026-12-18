import { test } from "node:test";
import assert from "node:assert/strict";
import * as T from "three";
import {
  worldDieNormals,
  worldDiePose,
  worldDieTop,
  worldDiceProjection,
  worldDiceStage,
} from "../web/night-market-dice.ts";
import { newOwnership, ownershipEdge } from "../web/night-market-ownership.ts";
import {
  arrivalRewardTracker,
  rewardDebitPaid,
} from "../web/night-market-reward.ts";
import type { NightTitle, NightArrivalReward } from "../shared/night-market.ts";

test("all 36 server-authoritative dice pairs settle with the matching physical top pips", () => {
  for (let a = 1; a <= 6; a++)
    for (let b = 1; b <= 6; b++) {
      assert.equal(worldDieTop(worldDiePose(a, 1, 0)), a);
      assert.equal(worldDieTop(worldDiePose(b, 1, 1)), b);
      assert.equal(worldDieTop(worldDiePose(a, 2, 0)), a);
      assert.equal(
        worldDieNormals[a - 1].clone().applyQuaternion(worldDiePose(a, 1, 0))
          .y > 0.9999,
        true,
      );
    }
  assert.notEqual(worldDieTop(worldDiePose(4, 0.5, 0)), 4);
});
test("large actual dice fit both cameras and desktop ratios; caption projects beneath their corners", () => {
  for (const side of [false, true])
    for (const aspect of [1.2, 1.6, 16 / 9, 2]) {
      const h = Math.max(side ? 15.7 : 11.35, (side ? 25.6 : 22.5) / aspect);
      const c = new T.OrthographicCamera(
        (-h * aspect) / 2,
        (h * aspect) / 2,
        h / 2,
        -h / 2,
        0.1,
        120,
      );
      c.position.set(
        ...((side ? [10.8, 15.9, 20.4] : [0, 21.2, 14.4]) as [
          number,
          number,
          number,
        ]),
      );
      c.lookAt(0, 0, 0);
      c.updateProjectionMatrix();
      c.updateMatrixWorld();
      const caption = worldDiceProjection(c);
      assert(caption.left > 35 && caption.left < 65);
      assert(caption.top > 45 && caption.top < 65);
      assert(caption.width > 14 && caption.width < 40);
      for (const index of [0, 1])
        for (const value of [1, 2, 3, 4, 5, 6])
          for (const x of [-1, 1])
            for (const y of [-1, 1])
              for (const z of [-1, 1]) {
                const p = new T.Vector3(x, y, z)
                  .multiplyScalar(worldDiceStage.half * worldDiceStage.scale)
                  .applyQuaternion(worldDiePose(value, 1, index))
                  .add(
                    new T.Vector3(
                      index ? worldDiceStage.spread : -worldDiceStage.spread,
                      worldDiceStage.scale * 0.31,
                      worldDiceStage.z,
                    ),
                  )
                  .project(c);
                assert(
                  (0.5 - p.y * 0.5) * 100 <= caption.top + 0.001,
                  "label below every physical face",
                );
              }
    }
});
test("ownership cue handles purchase/takeover but not upgrades, bankruptcy or reconnect", () => {
  const a: (NightTitle | null)[] = [
    null,
    { owner: 0, level: 0 },
    { owner: 1, level: 3 },
    { owner: 0, level: 1 },
  ];
  const b: (NightTitle | null)[] = [
    { owner: 0, level: 0 },
    { owner: 0, level: 1 },
    { owner: 0, level: 3 },
    null,
  ];
  assert.deepEqual(newOwnership(a, b), [0, 2]);
  assert.deepEqual(newOwnership(b, b), []);
  assert(ownershipEdge.width >= 0.06);
});
test("arrival receipt only reveals fresh matching movement; baseline, duplicates, silent, obsolete and transfer-use cannot replay", () => {
  const receipt: NightArrivalReward = {
    id: 12,
    actor: 0,
    city: 12,
    effect: "transfer",
    amount: 0,
    card: "무료 환승",
  };
  const initial = arrivalRewardTracker(receipt);
  assert.equal(initial({ ...receipt }, 12, false), undefined);
  const live = arrivalRewardTracker();
  assert.deepEqual(live(receipt, 12, false), receipt);
  assert.equal(live(receipt, 12, false), undefined);
  assert.equal(live({ ...receipt, id: 13 }, 13, true), undefined);
  assert.equal(live({ ...receipt, id: 13 }, 13, false), undefined);
  assert.equal(live({ ...receipt, id: 14 }, "transfer:2:0", false), undefined);
  assert.equal(live(undefined, 15, false), undefined);
  assert.deepEqual(live({ ...receipt, id: 16 }, 16, false), {
    ...receipt,
    id: 16,
  });
});

test("debit receipt distinguishes nominal charge from actual settled cash", () => {
  const r: NightArrivalReward = {
    id: 5,
    actor: 0,
    city: 12,
    effect: "debit",
    amount: 200000,
  };
  assert.equal(rewardDebitPaid(r, []), 0);
  assert.equal(
    rewardDebitPaid(r, [
      {
        id: 6,
        kind: "card",
        actor: 0,
        from: 0,
        city: 12,
        amount: 60000,
        text: "partial",
      },
      { id: 4, kind: "card", from: 0, city: 12, amount: 200000, text: "old" },
    ]),
    60000,
  );
});
