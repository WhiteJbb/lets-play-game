import assert from "node:assert/strict";
import test from "node:test";
import { nightRoutes } from "../shared/night-market.ts";
import { NightMarket, billTotal, nightChange } from "../server/night-market.ts";

const view = (g: NightMarket, seat = g.turn) => g.view(seat).nightMarket!;
const move = (g: NightMarket, prefix: string, seat = g.turn) => {
  const key = g
    .view(seat)
    .moves.find((m) => m.key.startsWith(prefix + "@"))?.key;
  assert(key, prefix + " unavailable");
  assert(g.act(seat, key));
  g.wallets.forEach((balance, i) =>
    assert.equal(billTotal(view(g, i).bills), balance),
  );
  return key;
};
function cash(g: NightMarket, seat: number, amount: number) {
  g.wallets[seat] = amount;
  g.bills[seat] = nightChange(amount);
}

test("takeover pays rent then optional 150% cumulative acquisition; title level and routes move but no build achievement", () => {
  const h = new NightMarket(["buyer", "seller"], { die: () => 1 });
  cash(h, 0, 10000000);
  h.titles[2] = { owner: 1, level: 3 };
  const route = nightRoutes.find((r) =>
    (r.cityIds as readonly number[]).includes(2),
  )!;
  const pair = route.cityIds.find((id) => id !== 2)!;
  h.titles[pair] = { owner: 0, level: 0 };
  assert.deepEqual(h.activeRoutes(), []);
  move(h, "roll");
  assert.equal(h.phase, "takeover");
  assert.deepEqual(view(h).takeover, {
    city: 2,
    seller: 1,
    level: 3,
    toll: 1440000,
    investment: 3700000,
    cost: 5550000,
    balance: 3010000,
  });
  assert.deepEqual(h.wallets, [8560000, 7440000]);
  assert.equal(h.view(1).moves.length, 0);
  const key = h
    .view(0)
    .moves.find((m) => m.key.startsWith("marketTakeover@"))!.key;
  assert(!h.act(1, key));
  assert.equal(h.titles[2]?.owner, 1);
  move(h, "marketTakeover");
  assert.deepEqual(h.titles[2], { owner: 0, level: 3 });
  assert.deepEqual(h.wallets, [3010000, 12990000]);
  assert.equal(h.rankLandmarkCount(0), 0);
  assert.deepEqual(h.activeRoutes(), [{ id: route.id, owner: 0 }]);
  assert.equal(h.rentAt(2), 1590000);
  assert.equal(h.turn, 1);
  assert.equal(h.phase, "roll");
  assert(!h.act(0, key));
  assert.equal(h.history.filter((x) => x.kind === "rent").length, 1);
  assert.equal(h.history.filter((x) => x.kind === "takeover").length, 1);
  assert.equal(view(h).takeover, undefined);
});

test("insufficient cash exposes quote and skip only; declining never changes title or creates debt", () => {
  const g = new NightMarket(["buyer", "seller"], { die: () => 1 });
  g.titles[2] = { owner: 1, level: 1 };
  cash(g, 0, 1000000);
  move(g, "roll");
  assert.deepEqual(view(g).takeover, {
    city: 2,
    seller: 1,
    level: 1,
    toll: 440000,
    investment: 1700000,
    cost: 2550000,
    balance: -1990000,
  });
  assert.equal(g.view(0).moves.length, 1);
  assert(!g.act(0, "marketTakeover"));
  move(g, "marketSkip");
  assert.deepEqual(g.wallets, [560000, 6440000]);
  assert.deepEqual(g.titles[2], { owner: 1, level: 1 });
  assert.equal(g.phase, "roll");
});

test("debt paid by selling a deed may show skip-only offer, but bankruptcy cannot buy", () => {
  const g = new NightMarket(["buyer", "seller"], { die: () => 1 });
  g.titles[2] = { owner: 1, level: 1 };
  g.titles[3] = { owner: 0, level: 0 };
  cash(g, 0, 0);
  move(g, "roll");
  assert.equal(g.phase, "liquidate");
  move(g, "marketSell:3");
  assert.equal(g.phase, "takeover");
  assert.equal(view(g).takeover?.toll, 440000);
  assert(view(g).takeover!.balance < 0);
  move(g, "marketSkip");
  assert.equal(g.history.filter((x) => x.kind === "rent").length, 1);
  const h = new NightMarket(["buyer", "seller"], { die: () => 1 });
  h.titles[2] = { owner: 1, level: 3 };
  cash(h, 0, 0);
  move(h, "roll");
  assert.equal(h.phase, "done");
  assert.equal(view(h).takeover, undefined);
  assert.equal(h.view(0).moves.length, 0);
});

test("auction premium remains in investment floor; airport paid before toll and takeover is separate", () => {
  const g = new NightMarket(["auction buyer", "visitor"], { die: () => 2 });
  g.positions[0] = 21; // 4 steps -> auction
  move(g, "roll");
  assert.equal(g.phase, "auction-select");
  move(g, "marketAuction:2");
  move(g, "marketBid:2000000", 0);
  move(g, "marketPassBid", 1);
  assert.deepEqual(g.titles[2], { owner: 0, level: 0 });
  assert.equal(g.turn, 1);
  g.positions[1] = 30; // 31 -> airport -> travel -> Seoul
  move(g, "roll");
  const deal = view(g).takeover!;
  assert.equal(deal.investment, 2000000);
  assert.equal(deal.cost, 3000000);
  assert.equal(deal.toll, 240000);
  assert.deepEqual(g.wallets, [4240000, 6960000]);
  assert.deepEqual(
    g.history.slice(-3).map((x) => x.kind),
    ["move", "airport", "rent"],
  );
  move(g, "marketTakeover");
  assert.deepEqual(g.wallets, [7240000, 3960000]);
  assert.deepEqual(g.titles[2], { owner: 1, level: 0 });
  assert.equal(g.history.filter((x) => x.kind === "airport").length, 1);
});

test("a final-round rent defers settlement until decision; bankruptcy owner cannot be seized", () => {
  const g = new NightMarket(["seller", "buyer"], { die: () => 1 });
  g.turn = 1;
  g.round = g.rounds;
  g.titles[2] = { owner: 0, level: 0 };
  move(g, "roll");
  assert.equal(g.result, undefined);
  assert.equal(g.phase, "takeover");
  move(g, "marketSkip");
  assert(g.result);
  assert.equal(g.phase, "done");
  const h = new NightMarket(["buyer", "bankrupt", "active"], { die: () => 1 });
  h.titles[2] = { owner: 1, level: 0 };
  h.bankrupt[1] = true;
  move(h, "roll");
  assert.equal(h.phase, "roll");
  assert.equal(h.turn, 2);
  assert.equal(view(h).takeover, undefined);
});

test("taking one city breaks seller's route and removes its paired rent bonus immediately", () => {
  const g = new NightMarket(["buyer", "seller"], { die: () => 1 });
  g.titles[2] = { owner: 1, level: 0 };
  const route = nightRoutes.find((r) =>
    (r.cityIds as readonly number[]).includes(2),
  )!;
  const pair = route.cityIds.find((id) => id !== 2)!;
  g.titles[pair] = { owner: 1, level: 0 };
  const priorRent = g.rentAt(pair);
  assert.equal(g.rentAt(2), 390000);
  move(g, "roll");
  assert.equal(view(g).takeover?.toll, 390000);
  move(g, "marketTakeover");
  assert.deepEqual(g.activeRoutes(), []);
  assert.equal(g.rentAt(2), 240000);
  assert.equal(g.rentAt(pair), priorRent - 150000);
  assert.equal(g.wallets[1], 8190000);
});
