import assert from "node:assert/strict";
import test from "node:test";
import { Market } from "../server/market.ts";
import { MARKET_ROUNDS, marketTiles } from "../shared/market.ts";
test("market lands, buys, upgrades and charges owner from public game state", () => {
  const g = new Market(["가", "나"], () => 1);
  assert.equal(g.act(1, "roll"), false);
  assert(g.act(0, "roll"));
  assert.equal(g.view(0).market?.landed, 1);
  assert.deepEqual(g.view(1).moves, []);
  assert(g.act(0, "marketBuy"));
  assert.equal(g.wallets[0], 248);
  assert(g.act(1, "roll"));
  assert.deepEqual(g.wallets, [257, 291]);
  assert(g.act(1, "marketNext"));
  g.positions[0] = 0;
  assert(g.act(0, "roll"));
  assert(g.act(0, "marketBuild"));
  assert.deepEqual(g.titles[1], { owner: 0, tier: 1 });
  g.positions[1] = 0;
  assert(g.act(1, "roll"));
  assert.deepEqual(g.wallets, [251, 273]);
  assert.equal(g.view(1).market?.worth[0], 327);
});
test("market debt liquidates lowest-value deed first, partially pays and never eliminates", () => {
  const g = new Market(["가", "나"], () => 1);
  g.titles[1] = { owner: 1, tier: 3 };
  g.titles[4] = { owner: 0, tier: 0 };
  g.wallets[0] = 0;
  assert(g.act(0, "roll"));
  assert.deepEqual(g.wallets, [0, 334]);
  assert.equal(g.titles[4], null);
  assert.match(g.note, /부족분 면제/);
  assert(g.act(0, "marketNext"));
  g.positions[1] = 15;
  assert(g.act(1, "roll"));
  assert.equal(g.wallets[1], 394);
});
test("market completes all seat rounds at every supported player count and preserves valid balances", () => {
  for (const n of [2, 3, 4, 5]) {
    let roll = 0;
    const g = new Market(
      Array.from({ length: n }, (_, i) => "손님" + i),
      () => [1, 5, 2, 4, 6, 3][roll++ % 6],
    );
    const served = Array(n).fill(0);
    for (let i = 0; i < n * MARKET_ROUNDS; i++) {
      const seat = g.turn;
      assert(g.act(seat, "roll"));
      served[seat]++;
      const v = g.view(seat);
      assert(
        v.market!.positions.every((p) => p >= 0 && p < marketTiles.length),
      );
      assert(g.act(seat, v.moves[0].key));
      assert(g.wallets.every((c) => Number.isSafeInteger(c) && c >= 0));
    }
    assert(g.result);
    assert(served.every((x) => x === MARKET_ROUNDS));
    assert(!g.act(0, "roll"));
  }
});
