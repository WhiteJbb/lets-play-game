import { action, die, Game, shuffled } from "./core.ts";
import type { Action } from "./core.ts";
import type { Table, CueKind } from "../shared/games.ts";
import {
  nightBills,
  nightRoutes,
  nightRules,
  nightSpaces,
  won,
} from "../shared/night-market.ts";
import type {
  NightArrivalReward,
  NightHistory,
  NightMarketView,
  NightMovement,
  NightPhase,
  NightTitle,
} from "../shared/night-market.ts";

const { denominations } = nightBills;
const { setup, improvements, specials } = nightRules;
type TravelCard = (typeof specials.travelDeck)[number];
type Debt = {
  payer: number;
  payee?: number;
  amount: number;
  kind: "rent" | "card";
  city?: number;
  text: string;
};
type Auction = {
  city: number;
  visitor: number;
  expiresAt: number;
  bids: (number | undefined)[];
};
type Config = {
  die?: () => number;
  now?: () => number;
  shuffleCards?: (cards: TravelCard[]) => TravelCard[];
  auctionMs?: number;
};

export const billTotal = (bills: readonly number[]) =>
  denominations.reduce((sum, value, i) => sum + value * bills[i], 0);
export function nightChange(amount: number): number[] {
  if (
    !Number.isSafeInteger(amount) ||
    amount < 0 ||
    amount % nightBills.minimumStep
  )
    throw new RangeError("Invalid KRW amount");
  const bills = denominations.map(() => 0);
  for (let i = bills.length - 1; i >= 0; i--) {
    bills[i] = Math.floor(amount / denominations[i]);
    amount -= bills[i] * denominations[i];
  }
  return bills;
}
const sumCost = (level: number) =>
  improvements.slice(0, level).reduce((sum, item) => sum + item.cost, 0);
const baseMove = (key: string) => key.slice(0, key.indexOf("@"));
const moneyCue = new Set([
  "marketBuy",
  "marketTakeover",
  "marketBuild",
  "marketSell",
  "marketForfeit",
]);

export class NightMarket extends Game {
  round = 1;
  rounds: number;
  phase: NightPhase = "roll";
  positions: number[];
  wallets: number[];
  bills: number[][];
  titles: (NightTitle | null)[] = nightSpaces.map(() => null);
  bankrupt: boolean[];
  transfers: boolean[];
  dice?: [number, number];
  landed?: number;
  movement?: NightMovement;
  #movements: NightMovement[] = [];
  #arrivalReward?: NightArrivalReward;
  history: NightHistory[] = [];
  #serial = 0;
  // Match evidence is independent of the bounded public transaction log.
  #builtLandmarks = this.names.map(() => new Set<number>());
  rankLandmarkCount(seat: number) {
    return this.#builtLandmarks[seat].size;
  }
  #epoch = 0;
  #turnOrdinal = 0;
  #acquired = nightSpaces.map(() => -1);
  #landInvestment = nightSpaces.map(() => 0);
  #paidToll?: { city: number; seller: number; toll: number };
  #auction?: Auction;
  #debt?: Debt;
  #deck: TravelCard[] = [];
  #nonce = globalThis.crypto.randomUUID();
  #rollDie: () => number;
  #now: () => number;
  #shuffle: (cards: TravelCard[]) => TravelCard[];
  #auctionMs: number;

  constructor(names: string[], config: Config = {}) {
    super(names);
    if (names.length < setup.minPlayers || names.length > setup.maxPlayers)
      throw new RangeError("Invalid Market player count");
    this.rounds =
      setup.rounds[String(names.length) as keyof typeof setup.rounds];
    this.positions = names.map(() => 0);
    this.wallets = names.map(() => setup.cash);
    this.bills = names.map(() => [...nightBills.openingCounts]);
    this.bankrupt = names.map(() => false);
    this.transfers = names.map(() => false);
    this.#rollDie = config.die ?? die;
    this.#now = config.now ?? Date.now;
    this.#shuffle = config.shuffleCards ?? shuffled;
    this.#auctionMs =
      config.auctionMs ?? nightRules.actions.auction.seconds * 1000;
  }

  assetPrice(tile: number) {
    const space = nightSpaces[tile],
      title = this.titles[tile];
    return space?.kind === "city" && title
      ? space.price + sumCost(title.level)
      : 0;
  }
  assets(seat: number, percent: number) {
    return this.titles.reduce(
      (sum, title, i) =>
        title?.owner === seat
          ? sum + (this.assetPrice(i) * percent) / 100
          : sum,
      0,
    );
  }
  activeRoutes() {
    return nightRoutes.flatMap(({ id, cityIds: [a, b] }) => {
      const owner = this.titles[a]?.owner;
      return owner !== undefined && owner === this.titles[b]?.owner
        ? [{ id, owner }]
        : [];
    });
  }
  rentAt(i: number, routes = this.activeRoutes()) {
    const city = nightSpaces[i],
      title = this.titles[i];
    if (city?.kind !== "city" || !title) return 0;
    return (
      city.baseRent +
      improvements
        .slice(0, title.level)
        .reduce((sum, entry) => sum + entry.extraRent, 0) +
      (routes.some((r) => r.id === city.routeId && r.owner === title.owner)
        ? nightRules.pairReward.rentBonus
        : 0)
    );
  }
  #record(item: Omit<NightHistory, "id">) {
    const id = ++this.#serial;
    this.history.push({ id, ...item });
    if (item.kind === "bankrupt") {
      if (this.movement && this.movement.actor === item.actor)
        this.movement.bankruptAfter = true;
      const reward = this.movement?.reward;
      if (reward && reward.actor === item.actor) {
        reward.bankrupt = true;
        reward.pending = false;
      }
    }
    if (this.history.length > 80) this.history.shift();
    this.note = item.text;
    return id;
  }
  #debit(seat: number, amount: number) {
    if (amount > this.wallets[seat])
      throw new RangeError("Insufficient payment");
    const stock = this.bills[seat],
      spent = denominations.map(() => 0);
    let due = amount;
    for (let i = denominations.length - 1; i >= 0; i--) {
      spent[i] = Math.min(stock[i], Math.floor(due / denominations[i]));
      due -= spent[i] * denominations[i];
    }
    this.wallets[seat] -= amount;
    if (due) {
      this.bills[seat] = nightChange(this.wallets[seat]);
      return nightChange(amount);
    }
    this.bills[seat] = stock.map((qty, i) => qty - spent[i]);
    return spent;
  }
  #credit(seat: number, amount: number, notes = nightChange(amount)) {
    this.wallets[seat] += amount;
    this.bills[seat] = this.bills[seat].map((n, i) => n + notes[i]);
  }
  #transaction(
    kind: NightHistory["kind"],
    amount: number,
    text: string,
    from?: number,
    to?: number,
    city?: number,
    level?: number,
  ) {
    const notes =
      from === undefined ? nightChange(amount) : this.#debit(from, amount);
    if (to !== undefined) this.#credit(to, amount, notes);
    if (
      kind === "card" &&
      from !== undefined &&
      this.movement?.reward?.effect === "debit"
    ) {
      this.movement.reward.paid = (this.movement.reward.paid ?? 0) + amount;
      this.movement.reward.pending = false;
    }
    this.#record({
      kind,
      amount,
      from,
      to,
      city,
      level,
      actor: this.turn,
      notes,
      text,
    });
  }
  override seatFinished(seat: number) {
    return this.bankrupt[seat] === true;
  }
  #finish() {
    this.phase = "done";
    this.#paidToll = undefined;
    this.#auction = undefined;
    this.#debt = undefined;
    const active = this.names
      .map((_, seat) => seat)
      .filter((seat) => !this.bankrupt[seat]);
    if (active.length <= 1) return this.winners(active);
    const worth = this.wallets.map(
      (cash, i) => cash + this.assets(i, nightRules.endgame.propertyPercent),
    );
    const highest = Math.max(...active.map((i) => worth[i]));
    this.winners(active.filter((i) => worth[i] === highest));
  }
  #next() {
    this.#paidToll = undefined;
    const active = this.bankrupt.filter((b) => !b).length;
    if (active <= 1) return this.#finish();
    let next = this.turn + 1;
    while (next < this.n && this.bankrupt[next]) next++;
    if (next >= this.n) {
      if (this.round === this.rounds) return this.#finish();
      this.round++;
      next = this.bankrupt.findIndex((b) => !b);
    }
    this.turn = next;
    this.phase = "roll";
    this.#turnOrdinal++;
  }
  #acquire(city: number, seat: number, paid?: number) {
    const tile = nightSpaces[city];
    if (tile.kind !== "city") throw new RangeError("Not a city");
    this.#landInvestment[city] = Math.max(tile.price, paid ?? 0);
    this.titles[city] = { owner: seat, level: 0 };
    this.#acquired[city] = this.#turnOrdinal;
  }
  #obligation(
    amount: number,
    text: string,
    kind: "rent" | "card",
    payee?: number,
    city?: number,
  ) {
    const payer = this.turn;
    if (this.wallets[payer] < amount) {
      this.#debt = { payer, payee, amount, kind, city, text };
      this.phase = "liquidate";
      if (!this.titles.some((title) => title?.owner === payer))
        this.#resolveDebt(true);
      else this.note = text + " · 매각할 도시를 선택하세요.";
      return;
    }
    this.#transaction(
      kind,
      amount,
      text + " " + won(amount),
      payer,
      payee,
      city,
    );
    this.#afterObligation(kind, city, payee, amount);
  }
  #afterObligation(
    kind: Debt["kind"],
    city: number | undefined,
    seller: number | undefined,
    toll: number,
  ) {
    if (
      kind === "rent" &&
      city !== undefined &&
      seller !== undefined &&
      this.titles[city]?.owner === seller &&
      seller !== this.turn &&
      !this.bankrupt[this.turn] &&
      !this.bankrupt[seller] &&
      nightSpaces[city]?.kind === "city"
    ) {
      this.#paidToll = { city, seller, toll };
      this.phase = "takeover";
      return;
    }
    this.#next();
  }
  #takeover() {
    const paid = this.#paidToll;
    if (
      this.phase !== "takeover" ||
      !paid ||
      this.landed !== paid.city ||
      this.positions[this.turn] !== paid.city ||
      this.bankrupt[this.turn] ||
      this.bankrupt[paid.seller]
    )
      return;
    const tile = nightSpaces[paid.city],
      title = this.titles[paid.city];
    if (
      tile.kind !== "city" ||
      !title ||
      title.owner !== paid.seller ||
      title.owner === this.turn
    )
      return;
    const investment =
      Math.max(tile.price, this.#landInvestment[paid.city]) +
      sumCost(title.level);
    const cost =
      Math.ceil(
        (investment * nightRules.actions.takeover.investmentPercent) /
          (100 * nightBills.minimumStep),
      ) * nightBills.minimumStep;
    return {
      ...paid,
      level: title.level,
      investment,
      cost,
      balance: this.wallets[this.turn] - cost,
    };
  }
  #resolveDebt(bankrupt = false) {
    const debt = this.#debt;
    if (!debt) return;
    const { amount, payer, payee, kind, text, city } = debt;
    if (!bankrupt && this.wallets[payer] < amount) return;
    const paid = Math.min(amount, this.wallets[payer]);
    this.#debt = undefined;
    this.#transaction(kind, paid, text + " " + won(paid), payer, payee, city);
    if (paid < amount) {
      this.bankrupt[payer] = true;
      this.transfers[payer] = false;
      this.#record({
        kind: "bankrupt",
        actor: payer,
        text: this.names[payer] + " · 파산, 남은 경기는 관전해요.",
      });
    }
    if (paid === amount) this.#afterObligation(kind, city, payee, paid);
    else this.#next();
  }
  #sell(city: number) {
    const seat = this.turn,
      value =
        (this.assetPrice(city) * nightRules.endgame.liquidationPercent) / 100;
    this.titles[city] = null;
    this.#acquired[city] = -1;
    this.#landInvestment[city] = 0;
    this.#transaction(
      "sale",
      value,
      nightSpaces[city].name + " 매각 · " + won(value),
      undefined,
      seat,
      city,
      0,
    );
    if (this.wallets[seat] >= this.#debt!.amount) this.#resolveDebt();
    else if (!this.titles.some((title) => title?.owner === seat))
      this.#resolveDebt(true);
  }
  #transfer(city: number, card?: string) {
    const seat = this.turn;
    const overflow = this.transfers[seat];
    this.#arrivalReward = {
      id: this.movement!.id,
      actor: seat,
      city,
      ...(card !== undefined ? { card } : {}),
      effect: overflow ? "transfer-overflow" : "transfer",
      amount: overflow ? specials.transferOverflow : 0,
    };
    if (this.transfers[seat])
      this.#transaction(
        "transfer",
        specials.transferOverflow,
        "환승권 보유 보너스 · " + won(specials.transferOverflow),
        undefined,
        seat,
        city,
      );
    else {
      this.transfers[seat] = true;
      this.#record({
        kind: "transfer",
        actor: seat,
        city,
        text: "환승권 획득 · 다음 일반 턴부터 사용",
      });
    }
  }
  #travel(city: number) {
    if (!this.#deck.length)
      this.#deck = this.#shuffle([...specials.travelDeck]);
    const card = this.#deck.shift()!;
    this.#record({ kind: "card", actor: this.turn, city, text: card.name });
    if (card.effect !== "transfer") {
      this.#arrivalReward = {
        id: this.movement!.id,
        actor: this.turn,
        city,
        card: card.name,
        effect: card.effect,
        amount: card.amount,
      };
    }
    if (card.effect === "debit")
      return this.#obligation(card.amount, card.name, "card", undefined, city);
    if (card.effect === "credit")
      this.#transaction(
        "card",
        card.amount,
        card.name + " · " + won(card.amount),
        undefined,
        this.turn,
        city,
      );
    else this.#transfer(city, card.name);
    this.#next();
  }
  #move(kind: NightMovement["kind"], steps: number, destination?: number) {
    this.#arrivalReward = undefined;
    const actor = this.turn,
      from = this.positions[actor],
      path: number[] = [];
    if (kind === "flight") path.push(destination!);
    else {
      let tile = from;
      for (let i = 0; i < steps; i++) {
        tile = nightSpaces[tile].next;
        path.push(tile);
      }
    }
    const to = path.at(-1)!;
    this.positions[actor] = to;
    this.landed = to;
    const id = this.#record({
      kind: "move",
      actor,
      city: to,
      text: this.names[actor] + " · " + nightSpaces[to].name + " 도착",
    });
    this.movement = {
      id,
      actor,
      from,
      to,
      path,
      kind,
      ...(kind === "dice" && this.dice
        ? { dice: [...this.dice] as [number, number] }
        : {}),
    };
    this.#movements.push(this.movement);
    if (this.#movements.length > 64) this.#movements.shift();
    if (kind === "dice" && path.includes(0))
      this.#transaction(
        "airport",
        setup.airportIncome,
        "출발 공항 보너스 · " + won(setup.airportIncome),
        undefined,
        actor,
        0,
      );
    const movement = this.movement;
    this.#land(to);
    const reward = this.#arrivalReward as NightArrivalReward | undefined;
    movement.bankruptAfter = this.bankrupt[actor];
    if (reward?.id === movement.id)
      movement.reward = {
        ...reward,
        ...(reward.effect === "debit"
          ? {
              paid: this.history
                .filter(
                  (h) =>
                    h.id > movement.id && h.kind === "card" && h.from === actor,
                )
                .reduce((sum, h) => sum + (h.amount ?? 0), 0),
              bankrupt: this.bankrupt[actor],
              pending: !!this.#debt && this.#debt.payer === actor,
            }
          : {}),
      };
  }
  #land(city: number) {
    const tile = nightSpaces[city],
      title = this.titles[city],
      seat = this.turn;
    switch (tile.kind) {
      case "city":
        if (!title) {
          this.phase = "purchase";
          return;
        }
        if (title.owner !== seat)
          return this.#obligation(
            this.rentAt(city),
            this.names[title.owner] + "에게 통행료",
            "rent",
            title.owner,
            city,
          );
        if (
          title.level < improvements.length &&
          this.#acquired[city] < this.#turnOrdinal
        ) {
          this.phase = "build";
          return;
        }
        return this.#next();
      case "airport":
        return this.#next();
      case "travel_card":
        return this.#travel(city);
      case "transfer":
        this.#transfer(city);
        return this.#next();
      case "expo":
        this.#transaction(
          "expo",
          specials.expoGrant,
          "국제 박람회 지원금 · " + won(specials.expoGrant),
          undefined,
          seat,
          city,
        );
        return this.#next();
      case "cruise":
        this.phase = "cruise";
        return;
      case "auction":
        if (nightSpaces.some((s) => s.kind === "city" && !this.titles[s.id])) {
          this.phase = "auction-select";
          return;
        }
        return this.#next();
    }
  }
  #choices(me: number): Action[] {
    if (
      this.result ||
      this.bankrupt[me] ||
      !Number.isInteger(me) ||
      me < 0 ||
      me >= this.n
    )
      return [];
    const auction = this.#auction;
    if (this.phase === "auction" && auction) {
      if (auction.bids[me] !== undefined || this.#now() >= auction.expiresAt)
        return [];
      const city = nightSpaces[auction.city];
      if (city.kind !== "city") return [];
      const bids = [
        action("marketPassBid", "입찰 포기", () => this.#bid(me, 0)),
      ];
      for (
        let price = city.price;
        price <= this.wallets[me];
        price += nightRules.actions.auction.bidStep
      ) {
        const amount = price;
        bids.push(
          action("marketBid:" + amount, won(amount) + " 입찰", () =>
            this.#bid(me, amount),
          ),
        );
      }
      return bids;
    }
    if (me !== this.turn) return [];
    const city = this.landed,
      tile = city === undefined ? undefined : nightSpaces[city];
    const skip = action("marketSkip", "건너뛰기", () => this.#next());
    switch (this.phase) {
      case "roll": {
        const options = [
          action("roll", "주사위 굴리기", () => {
            this.dice = [this.#rollDie(), this.#rollDie()];
            if (this.transfers[me]) this.phase = "transfer";
            else this.#move("dice", this.dice[0] + this.dice[1]);
          }),
        ];
        if (
          (
            nightRules.actions.move.returnFlightRounds as readonly number[]
          ).includes(this.round)
        )
          this.titles.forEach((title, i) => {
            if (
              title?.owner === me &&
              title.level < 3 &&
              i !== this.positions[me]
            )
              options.push(
                action(
                  "marketFlight:" + i,
                  nightSpaces[i].name + " 전용기 이동",
                  () => {
                    this.dice = undefined;
                    this.#move("flight", 0, i);
                  },
                ),
              );
          });
        return options;
      }
      case "transfer":
        return [0, -1, 1].map((delta) =>
          action(
            "marketAdjust:" + delta,
            delta ? "환승권 " + (delta > 0 ? "+1칸" : "−1칸") : "그대로 이동",
            () => {
              if (delta) this.transfers[me] = false;
              this.#move("dice", this.dice![0] + this.dice![1] + delta);
            },
          ),
        );
      case "purchase":
        if (city === undefined || tile?.kind !== "city") return [skip];
        return [
          ...(this.wallets[me] >= tile.price && !this.titles[city]
            ? [
                action("marketBuy", "토지 매입 · " + won(tile.price), () => {
                  this.#acquire(city, me);
                  this.#transaction(
                    "purchase",
                    tile.price,
                    tile.name + " 토지 매입 · " + won(tile.price),
                    me,
                    undefined,
                    city,
                    0,
                  );
                  this.#next();
                }),
              ]
            : []),
          skip,
        ];
      case "takeover": {
        const deal = this.#takeover();
        if (!deal) return [skip];
        return [
          ...(deal.balance >= 0
            ? [
                action(
                  "marketTakeover",
                  "도시 인수 · " + won(deal.cost),
                  () => {
                    this.#transaction(
                      "takeover",
                      deal.cost,
                      nightSpaces[deal.city].name + " 인수 · " + won(deal.cost),
                      me,
                      deal.seller,
                      deal.city,
                      deal.level,
                    );
                    this.titles[deal.city] = { owner: me, level: deal.level };
                    this.#acquired[deal.city] = this.#turnOrdinal;
                    this.#next();
                  },
                ),
              ]
            : []),
          action("marketSkip", "인수하지 않기", () => this.#next()),
        ];
      }
      case "build": {
        const b = this.#construction();
        if (!b || city === undefined) return [skip];
        return [
          ...(b.balance >= 0
            ? [
                action("marketBuild", b.name + " · " + won(b.cost), () => {
                  this.titles[city] = { owner: me, level: b.level };
                  if (b.level === 3) this.#builtLandmarks[me].add(city);
                  this.#transaction(
                    "build",
                    b.cost,
                    nightSpaces[city].name + " " + b.name + " · " + won(b.cost),
                    me,
                    undefined,
                    city,
                    b.level,
                  );
                  this.#next();
                }),
              ]
            : []),
          action("marketSkip", "다음에 짓기", () => this.#next()),
        ];
      }
      case "cruise":
        return specials.cruiseForwardChoices.map((steps) =>
          action("marketCruise:" + steps, steps + "칸 앞으로 이동", () => {
            this.dice = undefined;
            this.#move("cruise", steps);
          }),
        );
      case "auction-select":
        return nightSpaces.flatMap((s) =>
          s.kind === "city" && !this.titles[s.id]
            ? [
                action("marketAuction:" + s.id, s.name + " 경매 열기", () => {
                  this.phase = "auction";
                  this.#auction = {
                    city: s.id,
                    visitor: me,
                    expiresAt: this.#now() + this.#auctionMs,
                    bids: this.names.map(() => undefined),
                  };
                  this.note = s.name + " 경매가 열렸어요.";
                }),
              ]
            : [],
        );
      case "liquidate":
        return this.titles.flatMap((title, i) =>
          title?.owner === me
            ? [
                action(
                  "marketSell:" + i,
                  nightSpaces[i].name +
                    " 매각 · " +
                    won(
                      (this.assetPrice(i) *
                        nightRules.endgame.liquidationPercent) /
                        100,
                    ),
                  () => this.#sell(i),
                ),
              ]
            : [],
        );
      default:
        return [];
    }
  }
  #construction() {
    const city = this.landed;
    if (
      this.phase !== "build" ||
      city === undefined ||
      this.positions[this.turn] !== city ||
      this.#acquired[city] >= this.#turnOrdinal
    )
      return;
    const title = this.titles[city],
      tile = nightSpaces[city];
    const upgrade =
      title?.level === 3 || !title ? undefined : improvements[title.level];
    if (!title || title.owner !== this.turn || !upgrade || tile.kind !== "city")
      return;
    const name =
      tile.modelsByLevel[upgrade.level] +
      (upgrade.level === 1 ? " 건설" : upgrade.level === 2 ? " 증축" : " 완공");
    return {
      city,
      level: upgrade.level,
      name,
      cost: upgrade.cost,
      rent: this.rentAt(city) + upgrade.extraRent,
      balance: this.wallets[this.turn] - upgrade.cost,
    };
  }
  #key(key: string, seat = this.turn) {
    return key + "@" + this.#nonce + "." + this.#epoch + "." + seat;
  }
  legal() {
    return this.#choices(this.turn).map((item) => ({
      ...item,
      key: this.#key(item.key),
    }));
  }
  override view(me: number): Table {
    return {
      ...super.view(me),
      moves: this.#choices(me).map(({ key, label }) => ({
        key: this.#key(key, me),
        label,
      })),
    };
  }
  acceptsConcurrent(me: number, key: string) {
    return (
      this.phase === "auction" &&
      this.#choices(me).some((m) => this.#key(m.key, me) === key)
    );
  }
  timeoutAt() {
    return this.#auction?.expiresAt;
  }
  expire(now: number) {
    if (!this.#auction || now < this.#auction.expiresAt) return false;
    this.#settle();
    this.#epoch++;
    this.cue = { index: this.cue.index + 1, kind: "chip" };
    return true;
  }
  #bid(seat: number, amount: number) {
    const auction = this.#auction;
    if (!auction || auction.bids[seat] !== undefined) return;
    auction.bids[seat] = amount;
    if (auction.bids.every((bid, i) => this.bankrupt[i] || bid !== undefined))
      this.#settle();
  }
  #settle() {
    const auction = this.#auction;
    if (!auction) return;
    this.#auction = undefined; // consume before mutating wallets
    let price = 0,
      winner: number | undefined;
    for (let index = 0; index < this.n; index++) {
      const seat = (auction.visitor + index) % this.n;
      const bid = auction.bids[seat] ?? 0;
      if (!this.bankrupt[seat] && bid > price && bid <= this.wallets[seat]) {
        price = bid;
        winner = seat;
      }
    }
    const title = nightSpaces[auction.city].name;
    if (winner === undefined)
      this.#record({
        kind: "auction",
        city: auction.city,
        text: title + " 경매 · 낙찰자 없음",
      });
    else {
      this.#acquire(auction.city, winner, price);
      this.#transaction(
        "auction",
        price,
        title + " · " + this.names[winner] + " 낙찰 " + won(price),
        winner,
        undefined,
        auction.city,
        0,
      );
    }
    this.#next();
  }
  override act(me: number, key: string) {
    const selected = this.#choices(me).find(
      (item) => this.#key(item.key, me) === key,
    );
    if (!selected) return false;
    const oldAuction = this.#auction;
    selected.run();
    const simultaneous = !!oldAuction && this.#auction === oldAuction;
    if (simultaneous) return true; // keep tags and sounds unchanged; no bid amounts disclosed in cues
    this.#epoch++;
    const command = baseMove(key).split(":")[0];
    const kind: CueKind =
      command === "roll"
        ? "roll"
        : moneyCue.has(command) || oldAuction
          ? "chip"
          : command === "marketFlight" ||
              command === "marketCruise" ||
              command === "marketAdjust"
            ? "place"
            : "turn";
    this.cue = { index: this.cue.index + 1, actor: me, kind };
    return true;
  }
  display(me: number) {
    const routes = this.activeRoutes();
    const propertyValue = this.names.map((_, i) =>
      this.assets(i, nightRules.endgame.propertyPercent),
    );
    const worth = propertyValue.map((value, i) => this.wallets[i] + value);
    const auction = this.#auction;
    const debt = this.#debt;
    const nightMarket: NightMarketView = {
      version: 2,
      round: this.round,
      rounds: this.rounds,
      phase: this.phase,
      positions: [...this.positions],
      wallets: [...this.wallets],
      bills: [...this.bills[me]],
      worth,
      propertyValue,
      saleValue: this.names.map((_, i) =>
        this.assets(i, nightRules.endgame.liquidationPercent),
      ),
      titles: this.titles.map((title) => title && { ...title }),
      rent: nightSpaces.map((s) => this.rentAt(s.id, routes)),
      bankrupt: [...this.bankrupt],
      transfers: [...this.transfers],
      routes,
      dice: this.dice && [...this.dice],
      landed: this.landed,
      movements: this.#movements.map((m) => ({
        ...m,
        path: [...m.path],
        ...(m.reward ? { reward: { ...m.reward } } : {}),
        ...(m.dice ? { dice: [...m.dice] as [number, number] } : {}),
      })),
      movement: this.movement && {
        ...this.movement,
        path: [...this.movement.path],
        ...(this.movement.reward
          ? { reward: { ...this.movement.reward } }
          : {}),
        ...(this.movement.dice
          ? { dice: [...this.movement.dice] as [number, number] }
          : {}),
      },
      arrivalReward: this.#arrivalReward && { ...this.#arrivalReward },
      history: this.history.slice(-48).map((item) => ({
        ...item,
        ...(item.notes && { notes: [...item.notes] }),
      })),
      auction: auction && {
        city: auction.city,
        visitor: auction.visitor,
        expiresAt: auction.expiresAt,
        replied: auction.bids.map(
          (bid, i) => this.bankrupt[i] || bid !== undefined,
        ),
        ...(auction.bids[me] !== undefined && { ownBid: auction.bids[me] }),
      },
      debt: debt && {
        payer: debt.payer,
        payee: debt.payee,
        amount: debt.amount,
      },
      takeover: this.#takeover(),
      construction: this.#construction(),
    };
    return {
      headline: this.result
        ? "최종 순자산"
        : this.round + " / " + this.rounds + " 라운드",
      note: this.note,
      nightMarket,
      stats: this.stats((i) => ({
        value: this.bankrupt[i]
          ? "파산 · 관전"
          : won(this.result ? worth[i] : this.wallets[i]),
      })),
    };
  }
}
