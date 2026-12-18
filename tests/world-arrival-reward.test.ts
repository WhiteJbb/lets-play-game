import assert from "node:assert/strict";
import test from "node:test";
import { NightMarket, nightChange, billTotal } from "../server/night-market.ts";
import { nightRules } from "../shared/night-market.ts";

function move(g: NightMarket, prefix: string) {
  const key = g
    .view(g.turn)
    .moves.find((m) => m.key.startsWith(prefix + "@"))?.key;
  assert(key, prefix);
  assert(g.act(g.turn, key));
  for (let i = 0; i < g.wallets.length; i++)
    assert.equal(billTotal(g.view(i).nightMarket!.bills), g.wallets[i]);
}
const view = (g: NightMarket, i = 0) => g.view(i).nightMarket!;
function cardFixture(index: number, held = false) {
  const g = new NightMarket(["first", "second"], {
    die: () => 1,
    shuffleCards: (cards) => [
      cards[index],
      ...cards.filter((_, i) => i !== index),
    ],
  });
  g.positions[0] = 10; // two steps to travel card
  g.transfers[0] = held;
  move(g, "roll");
  if (held) move(g, "marketAdjust:0");
  return g;
}

for (const i of [0, 1, 2, 3, 4, 5])
  test("exact receipt for " + nightRules.specials.travelDeck[i].name, () => {
    const card = nightRules.specials.travelDeck[i];
    const g = cardFixture(i);
    const moveId = view(g).movement!.id,
      receipt = view(g).arrivalReward!;
    assert.deepEqual(receipt, {
      id: moveId,
      actor: 0,
      city: 12,
      card: card.name,
      effect: card.effect,
      amount: card.amount,
    });
    assert.deepEqual(view(g, 1).arrivalReward, receipt);
    assert.equal(g.turn, 1);
    assert.equal(
      g.wallets[0],
      6000000 +
        (card.effect === "credit"
          ? card.amount
          : card.effect === "debit"
            ? -card.amount
            : 0),
    );
    assert.equal(g.transfers[0], card.effect === "transfer");
    // Next ordinary move replaces the receipt rather than replaying it.
    g.positions[1] = 0;
    move(g, "roll");
    assert.equal(view(g).arrivalReward, undefined);
  });

test("held transfer card and held transfer tile both produce one exact overflow receipt", () => {
  const g = cardFixture(5, true);
  assert.deepEqual(view(g).arrivalReward, {
    id: view(g).movement!.id,
    actor: 0,
    city: 12,
    card: "무료 환승",
    effect: "transfer-overflow",
    amount: 100000,
  });
  assert.equal(g.wallets[0], 6100000);
  assert.equal(view(g).history.filter((x) => x.kind === "transfer").length, 1);
  const h = new NightMarket(["first", "second"], { die: () => 1 });
  h.positions[0] = 4;
  h.transfers[0] = true;
  move(h, "roll");
  assert.equal(view(h).arrivalReward, undefined);
  move(h, "marketAdjust:0");
  assert.deepEqual(view(h).arrivalReward, {
    id: view(h).movement!.id,
    actor: 0,
    city: 6,
    effect: "transfer-overflow",
    amount: 100000,
  });
  assert.equal(h.wallets[0], 6100000);
});

test("earned transfer tile has zero cash amount; spending a transfer on ordinary landing creates no new receipt", () => {
  const g = new NightMarket(["first", "second"], { die: () => 1 });
  g.positions[0] = 4;
  move(g, "roll");
  assert.deepEqual(view(g).arrivalReward, {
    id: view(g).movement!.id,
    actor: 0,
    city: 6,
    effect: "transfer",
    amount: 0,
  });
  assert.equal(g.transfers[0], true);
  g.positions[1] = 0;
  move(g, "roll");
  move(g, "marketSkip");
  g.positions[0] = 0;
  move(g, "roll");
  move(g, "marketAdjust:1");
  assert.equal(g.positions[0], 3);
  assert.equal(g.transfers[0], false);
  assert.equal(view(g).arrivalReward, undefined);
});

test("debit receipt reports nominal fee through liquidation or bankruptcy, not a fabricated payment", () => {
  const make = () => {
    const g = new NightMarket(["first", "second"], {
      die: () => 1,
      shuffleCards: (cards) => [cards[1], ...cards.filter((_, i) => i !== 1)],
    });
    g.positions[0] = 10;
    g.wallets[0] = 100000;
    g.bills[0] = nightChange(100000);
    return g;
  };
  const g = make();
  g.titles[2] = { owner: 0, level: 0 };
  move(g, "roll");
  const receipt = view(g).arrivalReward;
  assert.equal(g.phase, "liquidate");
  assert.equal(view(g).debt?.amount, 200000);
  assert.equal(receipt?.amount, 200000);
  assert.equal(g.wallets[0], 100000);
  move(g, "marketSell:2");
  assert.deepEqual(view(g).arrivalReward, receipt);
  assert.equal(g.wallets[0], 620000);
  const h = make();
  move(h, "roll");
  assert.equal(h.bankrupt[0], true);
  assert.equal(h.wallets[0], 0);
  assert.equal(view(h).arrivalReward?.amount, 200000);
  assert.equal(
    view(h)
      .history.filter((x) => x.kind === "card" && x.amount !== undefined)
      .at(-1)?.amount,
    100000,
  );
});
