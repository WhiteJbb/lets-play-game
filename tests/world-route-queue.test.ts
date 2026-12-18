import test from "node:test";
import assert from "node:assert/strict";
import { NightMarket } from "../server/night-market.ts";
import { createWorldPlayback } from "../web/night-market-playback.ts";
import { worldPawnPose } from "../web/world-movement-pose.ts";
import {
  type WorldPlan,
  type WorldPresentation,
} from "../web/night-market-timing.ts";
const act = (g: NightMarket, prefix: string) => {
  const m = g.view(g.turn).moves.find((m) => m.key.startsWith(prefix + "@"));
  assert(m, prefix);
  assert(g.act(g.turn, m.key));
};
function fixture() {
  const g = new NightMarket(["a", "b"], { die: () => 2 });
  g.positions[0] = 14;
  const seen: WorldPresentation[] = [];
  const poses: { plan: WorldPlan; elapsed: number }[] = [];
  const clock = createWorldPlayback(
    (v) => seen.push(v),
    (p, e) => {
      if (p) poses.push({ plan: p, elapsed: e });
    },
  );
  const view = () => g.view(0).nightMarket!;
  clock.set(view(), g.turn, 0, false, false);
  return { g, seen, poses, clock, view };
}
test("wallet/phase snapshots do not cancel a route and rapid players finish all queued routes without future pawn teleport", () => {
  const { g, clock, seen, poses, view } = fixture();
  act(g, "roll");
  clock.set(view(), g.turn, 10, false, false);
  act(g, "marketSkip");
  clock.set(view(), g.turn, 20, false, false);
  assert.equal(seen.at(-1)?.phase, "dice");
  act(g, "roll");
  clock.set(view(), g.turn, 30, false, false);
  act(g, "marketSkip");
  clock.set(view(), g.turn, 40, false, false);
  act(g, "roll");
  clock.set(view(), g.turn, 50, false, false);
  const ids = view().movements!.map((m) => m.id);
  assert.equal(ids.length, 3);
  for (let t = 60; t < 26000; t += 40) clock.tick(t);
  assert.deepEqual(
    ids.map((id) => [
      ...new Set(
        seen
          .filter((v) => v.id === id && v.phase === "travel")
          .map((v) => v.tile),
      ),
    ]),
    [
      [14, 15, 16, 17],
      [0, 1, 2, 3],
      [18, 19, 20, 21],
    ],
  );
  assert.deepEqual(seen.find((v) => v.id === ids[1])?.positions, [18, 0]);
  assert.deepEqual(seen.find((v) => v.id === ids[2])?.positions, [18, 4]);
  for (const { plan, elapsed } of poses.filter((x) => x.plan.id === ids[0]))
    assert.equal(worldPawnPose(plan, elapsed, 1, g.positions).col, 0);
  assert(seen.some((v) => v.reward?.effect === "transfer"));
  assert.equal(seen.at(-1)?.phase, "ready");
  assert.equal(seen.at(-1)?.reward, undefined);
});
test("one coalesced snapshot preserves initial dice + cruise continuation and pauses on its authoritative travel card", () => {
  const g = new NightMarket(["a", "b"], {
    die: () => 1,
    shuffleCards: (c) => c,
  });
  g.positions[0] = 14;
  const before = g.view(0).nightMarket!;
  act(g, "roll");
  act(g, "marketCruise:3");
  const after = g.view(0).nightMarket!;
  assert.deepEqual(
    after.movements!.map((m) => m.kind),
    ["dice", "cruise"],
  );
  assert.deepEqual(after.movements![0].dice, [1, 1]);
  assert.equal(after.dice, undefined);
  const seen: WorldPresentation[] = [];
  const clock = createWorldPlayback(
    (v) => seen.push(v),
    () => {},
  );
  clock.set(before, 0, 0, false, false);
  clock.set(after, g.turn, 10, false, false);
  for (let t = 20; t < 7000; t += 40) clock.tick(t);
  assert(seen.some((v) => v.dice?.join() === "1,1" && v.kind === "dice"));
  assert.deepEqual(
    [
      ...new Set(
        seen
          .filter((v) => v.kind === "cruise" && v.phase === "travel")
          .map((v) => v.tile),
      ),
    ],
    [16, 17, 18],
  );
  assert.equal(seen.at(-1)?.reward?.card, "여행 지원금");
  clock.continueReceipt(after.arrivalReward!.id, 7000);
  assert.equal(seen.at(-1)?.reward, undefined);
  const fresh: WorldPresentation[] = [];
  createWorldPlayback(
    (v) => fresh.push(v),
    () => {},
  ).set(after, g.turn, 0, false, false);
  assert.equal(fresh.length, 1);
  assert.equal(fresh[0].reward, undefined);
  const copy = g.view(0).nightMarket!.movements!;
  copy[0].path[0] = 99;
  copy[0].dice![0] = 6;
  assert.equal(g.view(0).nightMarket!.movements![0].path[0], 15);
  assert.equal(g.view(0).nightMarket!.movements![0].dice![0], 1);
});
test("actual renderer pose is continuous on every ordinary/wrapping/cruise step and holds authoritative origin before departure", () => {
  for (const kind of ["dice", "cruise", "flight"] as const) {
    const p: WorldPlan = {
      id: 1,
      start: 0,
      actor: 0,
      positions: [30, 10],
      kind,
      path: kind === "flight" ? [30, 2] : [30, 31, 0, 1, 2],
      tumble: kind === "dice" ? 820 : 0,
      hold: kind === "dice" ? 1500 : 0,
      travel: kind === "flight" ? 1180 : 1760,
      landing: 550,
      step: 440,
    };
    let last = worldPawnPose(p, 0, 0, [2, 20]);
    for (let t = 10; t < p.tumble + p.hold + p.travel + 500; t += 10) {
      const pose = worldPawnPose(p, t, 0, [2, 20]);
      assert(
        Number.isFinite(pose.col) &&
          Number.isFinite(pose.row) &&
          Number.isFinite(pose.lift),
      );
      assert(
        Math.hypot(pose.col - last.col, pose.row - last.row) < 0.2,
        `${kind} jumped at ${t}`,
      );
      if (t < p.tumble + p.hold) assert.equal(pose.from, 30);
      assert.equal(worldPawnPose(p, t, 1, [2, 20]).from, 10);
      last = pose;
    }
    assert.equal(last.from, 2);
  }
});

test("arbitrarily slow visible frames never drop route tiles or its earned receipt", () => {
  const { g, clock, view, seen } = fixture();
  g.positions[0] = 18;
  clock.set(view(), g.turn, 1, false, false);
  act(g, "roll");
  clock.set(view(), g.turn, 10, false, false);
  for (let n = 1; n < 60; n++) clock.tick(10 + n * 2000);
  assert.deepEqual(
    [...new Set(seen.filter((v) => v.phase === "travel").map((v) => v.tile))],
    [18, 19, 20, 21],
  );
  assert(seen.some((v) => v.reward?.effect === "transfer"));
});
test("future bankruptcy stays frozen during motion and late liquidation refreshes only the matching receipt", () => {
  const make = () =>
    new NightMarket(["a", "b", "c"], {
      die: () => 1,
      shuffleCards: (c) => [c[1], ...c.filter((_, i) => i !== 1)],
    });
  for (const asset of [false, true]) {
    const g = make();
    g.positions[0] = 10;
    g.wallets[0] = 60000;
    if (asset) g.titles[2] = { owner: 0, level: 0 };
    const seen: WorldPresentation[] = [];
    const clock = createWorldPlayback(
      (v) => seen.push(v),
      () => {},
    );
    const view = () => g.view(1).nightMarket!;
    clock.set(view(), 0, 0, false, false);
    act(g, "roll");
    clock.set(view(), g.turn, 10, false, false);
    assert.equal(seen.at(-1)?.bankrupt?.[0], false);
    if (asset) {
      act(g, "marketSell:2");
      clock.set(view(), g.turn, 20, false, false);
    }
    for (let t = 30; t < 4500; t += 40) clock.tick(t);
    const reward = seen.at(-1)?.reward;
    assert(reward);
    assert.equal(reward.paid, asset ? 200000 : 60000);
    assert.equal(reward.pending, false);
    assert.equal(reward.bankrupt, !asset);
    assert.equal(seen.at(-1)?.bankrupt?.[0], !asset);
  }
});

test("native renderer's four pawn meshes remain safe with only two occupied seats", () => {
  for (let seat = 0; seat < 4; seat++) {
    const pose = worldPawnPose(undefined, 0, seat, [0, 10]);
    assert.equal(pose.present, seat < 2);
    assert(Number.isFinite(pose.col) && Number.isFinite(pose.row));
  }
});

test("fast movement still shows the earned card; silent/hidden updates discard it", () => {
  for (const discard of [false, true]) {
    const { g, clock, seen, view } = fixture();
    g.positions[0] = 18;
    clock.set(view(), g.turn, 1, true, false, discard);
    act(g, "roll");
    clock.set(view(), g.turn, 10, true, false, discard);
    clock.tick(26);
    assert.equal(seen.at(-1)?.reward?.effect, discard ? undefined : "transfer");
    assert(!seen.some((v) => v.phase === "dice" || v.phase === "travel"));
  }
});
