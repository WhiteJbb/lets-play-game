import assert from "node:assert/strict";
import { NightMarket, billTotal } from "../server/night-market.ts";

// Repeatable mechanical sanity test, not a model of real players or a promise of balance.
// Bots buy/build if affordable, reserve cash for trips, and bid no more than list price.
const trials = Number(process.argv[2] ?? 50);
assert(Number.isInteger(trials) && trials > 0 && trials <= 1000);
for (const count of [2, 3, 4, 5]) {
  let seed = 2197 + count;
  const rng = () =>
    (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
  const die = () => Math.floor(rng() * 6) + 1;
  const total = {
    finished: 0,
    early: 0,
    seatsWithBuild: 0,
    builds: 0,
    buildOpportunities: 0,
    rentTransfers: 0,
    insolvencies: 0,
  };
  for (let trial = 0; trial < trials; trial++) {
    const game = new NightMarket(
      Array.from({ length: count }, (_, i) => "P" + (i + 1)),
      {
        die,
        now: () => 0,
        shuffleCards: (cards) => {
          for (let i = cards.length - 1; i > 0; i--) {
            const j = Math.floor(rng() * (i + 1));
            [cards[i], cards[j]] = [cards[j], cards[i]];
          }
          return cards;
        },
      },
    );
    let last = 0;
    const builders = new Set<number>();
    for (let i = 0; i < 2000 && !game.result; i++) {
      const current = game.display(game.turn).nightMarket;
      const auction = current.auction;
      const seat = auction?.replied.indexOf(false) ?? game.turn;
      const moves = auction ? game.view(seat).moves : game.legal();
      const build = moves.find((m) => m.key.startsWith("marketBuild@"));
      if (current.phase === "build") total.buildOpportunities++;
      const isFirstPurchase = current.phase === "purchase";
      const options = [
        build,
        moves.find((m) => m.key.startsWith("marketFlight:")),
        ...(isFirstPurchase && current.wallets[seat] > 1300000
          ? [moves.find((m) => m.key.startsWith("marketBuy@"))]
          : []),
        ...(auction && current.wallets[seat] >= 2400000
          ? [moves.find((m) => m.key.startsWith("marketBid:"))]
          : []),
        moves.find((m) => m.key.startsWith("marketPassBid@")),
        isFirstPurchase
          ? moves.find((m) => m.key.startsWith("marketSkip@"))
          : undefined,
      ];
      const next = options.find(Boolean) ?? moves[0];
      assert(next, "No bot move");
      assert(game.act(seat, next.key));
      for (const event of game.history.filter((e) => e.id > last)) {
        if (event.kind === "build") {
          total.builds++;
          if (event.actor !== undefined) builders.add(event.actor);
        } else if (event.kind === "rent" && (event.amount ?? 0) > 0)
          total.rentTransfers++;
        last = event.id;
      }
      game.wallets.forEach((cash, index) =>
        assert.equal(cash, billTotal(game.bills[index])),
      );
    }
    assert(game.result);
    total.finished++;
    total.early += Number(game.round !== game.rounds);
    total.insolvencies += game.bankrupt.filter(Boolean).length;
    total.seatsWithBuild += builders.size;
  }
  console.log(JSON.stringify({ players: count, trials, ...total }));
}
