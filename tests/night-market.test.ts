import assert from "node:assert/strict";
import test from "node:test";
import { NightMarket, billTotal, nightChange } from "../server/night-market.ts";
import {
  nightSpaces,
  nightRoutes,
  nightRules,
  nightBills,
} from "../shared/night-market.ts";

const snap = (g: NightMarket, seat = g.turn) => g.view(seat).nightMarket!;
function move(g: NightMarket, kind: string, seat = g.turn) {
  const a = g
    .view(seat)
    .moves.find((option) => option.key.startsWith(kind + "@"));
  assert(a, `P${seat + 1}: ${kind} not offered during ${g.phase}`);
  assert(g.act(seat, a.key));
  g.wallets.forEach((cash, i) => {
    assert.equal(billTotal(snap(g, i).bills), cash);
    assert(Number.isSafeInteger(cash) && cash >= 0 && cash % 10000 === 0);
  });
  return a.key;
}
const setCash = (g: NightMarket, seat: number, amount: number) => {
  g.wallets[seat] = amount;
  g.bills[seat] = nightChange(amount);
};

test("Night Market draft defines a clockwise 32-cell 20-city loop, 10 disjoint routes and opening bills", () => {
  const path = new Set<number>();
  let step = 0;
  for (let i = 0; i < 32; i++) {
    const tile = nightSpaces[step],
      next = nightSpaces[tile.next];
    assert(!path.has(tile.id));
    path.add(tile.id);
    assert.equal(
      Math.abs(tile.col - next.col) + Math.abs(tile.row - next.row),
      1,
    );
    step = tile.next;
  }
  assert.equal(step, 0);
  assert.equal(
    new Set(nightSpaces.map(({ col, row }) => col + "," + row)).size,
    32,
  );
  const cities = nightSpaces.filter((s) => s.kind === "city");
  assert.equal(cities.length, 20);
  assert.equal(
    cities.flatMap((c) => c.modelsByLevel.filter(Boolean)).length,
    60,
  );
  assert.equal(new Set(nightRoutes.flatMap((r) => [...r.cityIds])).size, 20);
  assert.equal(billTotal(nightBills.openingCounts), 6000000);
  assert.equal(nightRules.actions.auction.seconds, 12);
});
test("Seoul purchase exact bill counts, no remote/same-turn upgrades, actual repeat visit and cross-player rent", () => {
  const dice = [1, 1, 2, 2, 1, 1, 6, 6, 6, 6];
  const g = new NightMarket(["서울 친구", "뉴욕 친구"], {
    die: () => dice.shift()!,
  });
  assert.deepEqual(snap(g).bills, [5, 3, 8, 2, 4]);
  assert(!g.act(0, "marketBuild"));
  move(g, "roll");
  assert.equal(snap(g).landed, 2);
  assert(g.view(0).moves.every((x) => !x.key.startsWith("marketBuild")));
  const buy = move(g, "marketBuy");
  assert.equal(g.wallets[0], 4800000);
  assert.deepEqual(snap(g).history.at(-1)?.notes, [0, 0, 2, 0, 1]);
  assert(!g.act(0, buy));
  assert(!g.act(1, buy));
  assert.deepEqual(snap(g).titles[2], { owner: 0, level: 0 });
  move(g, "roll");
  move(g, "marketSkip");
  move(g, "roll");
  move(g, "marketSkip");
  move(g, "roll");
  move(g, "marketCruise:6");
  assert.equal(g.round, 3);
  move(g, "marketFlight:2");
  assert.deepEqual(snap(g).construction, {
    city: 2,
    level: 1,
    name: "한옥 중정 빌라 건설",
    cost: 500000,
    rent: 440000,
    balance: 4300000,
  });
  assert.deepEqual(snap(g).movement?.path, [2]);
  const build = move(g, "marketBuild");
  assert(!g.act(0, build));
  assert.deepEqual(snap(g).titles[2], { owner: 0, level: 1 });
  assert.equal(g.wallets[0], 4300000);
  move(g, "roll");
  assert.equal(g.phase, "transfer");
  move(g, "marketAdjust:0");
  assert.equal(g.wallets[0], 4740000);
  assert.equal(g.wallets[1], 6760000);
  const rent = snap(g).history.at(-1)!;
  assert.deepEqual(
    [rent.kind, rent.from, rent.to, rent.amount, rent.city],
    ["rent", 1, 0, 440000, 2],
  );
  assert.equal(billTotal(rent.notes!), 440000);
  assert.equal(dice.length, 0);
});
test("exact change when holding one 1M note; sale selection, route breakup and bankruptcy", () => {
  const g = new NightMarket(["payer", "host"], { die: () => 1 });
  g.titles[2] = { owner: 1, level: 1 };
  setCash(g, 0, 1000000);
  move(g, "roll");
  assert.equal(g.wallets[0], 560000);
  assert.deepEqual(snap(g, 0).bills, [1, 1, 0, 1, 0]);
  assert.equal(billTotal(snap(g).history.at(-1)?.notes ?? []), 440000);

  const h = new NightMarket(["payer", "host", "guest"], { die: () => 1 });
  h.titles[2] = { owner: 1, level: 3 };
  for (const tile of [3, 7]) h.titles[tile] = { owner: 0, level: 0 };
  setCash(h, 0, 0);
  assert.deepEqual(h.activeRoutes(), [{ id: 1, owner: 0 }]);
  assert.equal(h.rentAt(3), 310000);
  move(h, "roll");
  assert.equal(h.phase, "liquidate");
  assert.equal(snap(h).debt?.amount, 1440000);
  move(h, "marketSell:7");
  assert.equal(h.wallets[0], 600000);
  assert.equal(h.rentAt(3), 160000);
  move(h, "marketSell:3");
  assert.equal(h.wallets[0], 0);
  assert.equal(h.wallets[1], 7080000);
  assert.deepEqual(h.bankrupt, [true, false, false]);
  assert.equal(h.turn, 1);
  assert.equal(h.view(0).moves.length, 0);
});
test("private independent auction responses, one response each, timer boundary, tie order, rent basis excludes premium", () => {
  let now = 5000;
  const g = new NightMarket(["a", "visitor", "c"], {
    die: () => 1,
    now: () => now,
  });
  g.positions[0] = 0;
  move(g, "roll");
  move(g, "marketSkip");
  g.positions[1] = 23;
  move(g, "roll");
  move(g, "marketAuction:2");
  assert.equal(g.timeoutAt(), 17000);
  const keys = [0, 1, 2].map(
    (i) =>
      g.view(i).moves.find((m) => m.key.startsWith("marketBid:1600000@"))!.key,
  );
  assert(!g.act(2, keys[2].replace("1600000", "1250000")));
  assert(g.acceptsConcurrent(2, keys[2]));
  move(g, "marketBid:1600000", 2);
  assert(!g.act(2, keys[2]));
  assert.equal(snap(g, 2).auction?.ownBid, 1600000);
  assert.equal(snap(g, 0).auction?.ownBid, undefined);
  assert.equal(
    snap(g, 0).history.some((e) => e.amount === 1600000),
    false,
  );
  move(g, "marketBid:1600000", 1);
  now = 16999;
  assert(!g.expire(now));
  now = 17000;
  assert(!g.act(0, keys[0]));
  assert(g.expire(now));
  assert(!g.expire(now));
  assert.deepEqual(g.titles[2], { owner: 1, level: 0 });
  assert.equal(g.wallets[1], 4400000);
  assert.equal(g.rentAt(2), 240000);
  assert.equal(snap(g).propertyValue[1], 960000);
  assert.equal(snap(g).saleValue[1], 720000);
});
test("transfer is one token, applies after roll only, and airport income credits exactly once on reaching it", () => {
  const g = new NightMarket(["a", "b"], { die: () => 1 });
  g.positions[0] = 4;
  move(g, "roll");
  assert.equal(g.transfers[0], true);
  g.positions[1] = 30;
  move(g, "roll");
  assert.equal(g.wallets[1], 7200000);
  assert.equal(
    snap(g).history.filter((item) => item.kind === "airport").length,
    1,
  );
  g.positions[0] = 5;
  move(g, "roll");
  move(g, "marketAdjust:-1");
  assert.equal(g.positions[0], 6);
  assert.equal(g.transfers[0], true); // used one, picked up one on the destination
  g.positions[1] = 4;
  g.transfers[1] = true;
  move(g, "roll");
  move(g, "marketAdjust:0");
  assert.equal(g.wallets[1], 7300000);
  assert.equal(g.transfers[1], true);
  assert.equal(
    snap(g).history.filter((item) => item.kind === "airport").length,
    1,
  );
});
test("all six travel card events are consumed once per deck", () => {
  const g = new NightMarket(["a", "b"], {
    die: () => 1,
    shuffleCards: (cards) => cards,
  });
  const seen = [];
  for (let i = 0; i < 7; i++) {
    g.positions[g.turn] = 10;
    if (g.transfers[g.turn]) {
      move(g, "roll");
      move(g, "marketAdjust:0");
    } else move(g, "roll");
    seen.push(
      snap(g)
        .history.filter(
          (item) => item.kind === "card" && item.amount === undefined,
        )
        .at(-1)?.text,
    );
  }
  assert.deepEqual(seen, [
    ...nightRules.specials.travelDeck.map((c) => c.name),
    nightRules.specials.travelDeck[0].name,
  ]);
});
test("every player count deterministically completes full cash-constrained matches", () => {
  for (const n of [2, 3, 4, 5]) {
    let seed = n,
      buys = 0,
      builds = 0,
      rents = 0,
      endings = 0;
    for (let trial = 0; trial < 8; trial++) {
      const die = () => {
        seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
        return 1 + ((seed >>> 16) % 6);
      };
      const g = new NightMarket(
        Array.from({ length: n }, (_, i) => "친구 " + i),
        { die, shuffleCards: (cards) => cards },
      );
      for (let i = 0; i < 1600 && !g.result; i++) {
        const seat = snap(g).auction?.replied.indexOf(false) ?? g.turn;
        const actions = g.view(seat).moves.map((m) => m.key);
        const want =
          actions.find((k) =>
            /^market(?:(?:Flight|Auction):|Buy@|Build@)/.test(k),
          ) ??
          actions.find((k) => k.startsWith("marketBid:")) ??
          actions[0];
        assert(want, g.phase);
        assert(g.act(seat, want));
        for (let x = 0; x < n; x++)
          assert.equal(billTotal(snap(g, x).bills), g.wallets[x]);
        buys += +want.startsWith("marketBuy@");
        builds += +want.startsWith("marketBuild@");
        rents +=
          snap(g).history.at(-1)?.kind === "rent" && g.cue.kind === "roll"
            ? 1
            : 0;
      }
      endings += +!!g.result;
      assert.equal(g.outcomes?.length, n);
      assert(g.round === g.rounds || g.bankrupt.filter((x) => !x).length === 1);
    }
    assert.equal(endings, 8);
    assert(buys > 0 && builds > 0 && rents > 0);
  }
});

test("cancelled purchase leaves ownership, exact wallet denominations and records unchanged", () => {
  const g = new NightMarket(["a", "b"], { die: () => 1 });
  move(g, "roll");
  assert.equal(g.phase, "purchase");
  const staleBuy = g
    .view(0)
    .moves.find((m) => m.key.startsWith("marketBuy@"))!.key;
  move(g, "marketSkip");
  assert(!g.act(0, staleBuy));
  assert.equal(g.titles[2], null);
  assert.equal(g.wallets[0], 6000000);
  assert.deepEqual(g.bills[0], [5, 3, 8, 2, 4]);
  assert(!g.history.some((e) => e.kind === "purchase"));
});
test("zero cash / partial payment collapse to one survivor; last-round accounting only awards active highest net worth", () => {
  for (const cash of [0, 50000]) {
    const g = new NightMarket(["payer", "survivor"], { die: () => 1 });
    setCash(g, 0, cash);
    g.titles[2] = { owner: 1, level: 1 };
    move(g, "roll");
    assert.equal(g.phase, "done");
    assert.deepEqual(g.outcomes, ["loss", "win"]);
    assert.equal(g.wallets[0], 0);
    assert.deepEqual(snap(g, 0).bills, [0, 0, 0, 0, 0]);
    assert.equal(g.wallets[1], 6000000 + cash);
    const rent = snap(g).history.find((e) => e.kind === "rent");
    assert.equal(rent?.amount, cash);
    assert.equal(rent?.from, 0);
    assert.equal(rent?.to, 1);
    assert(!g.act(0, "roll"));
    assert(!g.act(1, "roll"));
  }
  const g = new NightMarket(["joint a", "joint b", "bankrupt", "third"], {
    die: () => 1,
  });
  g.round = g.rounds;
  g.turn = 3;
  g.bankrupt[2] = true;
  setCash(g, 0, 5000000);
  // Hong Kong's land contributes 80% of its list price = 1,120,000 won.
  g.titles[4] = { owner: 0, level: 0 };
  setCash(g, 1, 6120000);
  setCash(g, 2, 0);
  setCash(g, 3, 6100000);
  // Land on auction-free Taipei to let the final active seat intentionally pass.
  g.positions[3] = 1;
  move(g, "roll");
  move(g, "marketSkip");
  assert.equal(g.phase, "done");
  assert.deepEqual(snap(g).worth, [6120000, 6120000, 0, 6100000]);
  assert.deepEqual(g.outcomes, ["draw", "draw", "loss", "loss"]);
  assert.match(g.result!, /공동 1위/);
});
