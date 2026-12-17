import { die, Game, action } from "./core.ts";
import {
  MARKET_PASS,
  MARKET_ROUNDS,
  MARKET_START,
  marketTiles,
  marketUpgrade,
  marketMultipliers,
} from "../shared/market.ts";
import type { MarketTitle, MarketView } from "../shared/market.ts";

export class Market extends Game {
  round = 1;
  phase: MarketView["phase"] = "roll";
  positions: number[];
  wallets: number[];
  titles: (MarketTitle | null)[] = marketTiles.map(() => null);
  face?: number;
  landed?: number;
  private rollDie: () => number;
  constructor(names: string[], rollDie = die) {
    super(names);
    this.rollDie = rollDie;
    this.positions = names.map(() => 0);
    this.wallets = names.map(() => MARKET_START);
  }
  value(i: number) {
    const tile = marketTiles[i],
      title = this.titles[i];
    return tile.kind === "plot" && title
      ? tile.price +
          marketUpgrade.slice(0, title.tier).reduce((a, b) => a + b, 0)
      : 0;
  }
  worth(seat: number) {
    return (
      this.wallets[seat] +
      this.titles.reduce(
        (sum, title, i) => sum + (title?.owner === seat ? this.value(i) : 0),
        0,
      )
    );
  }
  private debit(seat: number, amount: number, owner?: number) {
    // Lowest-value holdings liquidate first; board order breaks ties.
    const deeds = this.titles
      .map((title, i) => (title?.owner === seat ? i : -1))
      .filter((i) => i >= 0)
      .sort((a, b) => this.value(a) - this.value(b) || a - b);
    let sold = 0;
    for (const i of deeds) {
      if (this.wallets[seat] >= amount) break;
      this.wallets[seat] += Math.floor(this.value(i) / 2);
      this.titles[i] = null;
      sold++;
    }
    const paid = Math.min(amount, this.wallets[seat]);
    this.wallets[seat] -= paid;
    if (owner !== undefined) this.wallets[owner] += paid;
    return (
      paid +
      "칩 지급" +
      (sold ? " · 점포 " + sold + "곳 정리" : "") +
      (paid < amount ? " · 부족분 면제" : "")
    );
  }
  private land() {
    const seat = this.turn;
    this.face = this.rollDie();
    const next = this.positions[seat] + this.face;
    const crossed = next >= marketTiles.length;
    if (crossed) this.wallets[seat] += MARKET_PASS;
    this.landed = next % marketTiles.length;
    this.positions[seat] = this.landed;
    this.phase = "resolve";
    const tile = marketTiles[this.landed],
      title = this.titles[this.landed];
    let effect = "";
    if (tile.kind === "grant") {
      this.wallets[seat] += tile.amount;
      effect = " · 지원금 +" + tile.amount;
    }
    if (tile.kind === "fee") effect = " · " + this.debit(seat, tile.amount);
    if (tile.kind === "plot" && title && title.owner !== seat)
      effect =
        " · " +
        this.names[title.owner] +
        "에게 " +
        this.debit(
          seat,
          tile.rent * marketMultipliers[title.tier],
          title.owner,
        );
    this.note =
      this.names[seat] +
      " · " +
      tile.name +
      effect +
      (crossed ? " · 입구 보너스 +" + MARKET_PASS : "");
  }
  private next() {
    this.phase = "roll";
    this.face = undefined;
    this.landed = undefined;
    this.turn = (this.turn + 1) % this.n;
    if (this.turn === 0) {
      if (this.round === MARKET_ROUNDS)
        this.best(this.names.map((_, i) => this.worth(i)));
      else this.round++;
    }
  }
  legal() {
    if (this.phase === "roll")
      return [action("roll", "주사위 굴리기", () => this.land())];
    const seat = this.turn,
      i = this.positions[seat],
      tile = marketTiles[i],
      title = this.titles[i];
    const options = [action("marketNext", "턴 넘기기", () => this.next())];
    if (tile.kind === "plot") {
      if (!title && this.wallets[seat] >= tile.price)
        options.unshift(
          action("marketBuy", "매입 · " + tile.price + "칩", () => {
            this.wallets[seat] -= tile.price;
            this.titles[i] = { owner: seat, tier: 0 };
            this.note = this.names[seat] + " · " + tile.name + " 매입";
            this.next();
          }),
        );
      if (
        title?.owner === seat &&
        title.tier < marketUpgrade.length &&
        this.wallets[seat] >= marketUpgrade[title.tier]
      )
        options.unshift(
          action(
            "marketBuild",
            "개발 · " + marketUpgrade[title.tier] + "칩",
            () => {
              this.wallets[seat] -= marketUpgrade[title.tier];
              title.tier++;
              this.note = this.names[seat] + " · " + tile.name + " 개발";
              this.next();
            },
          ),
        );
    }
    return options;
  }
  display() {
    return {
      headline: this.result
        ? "최종 자산"
        : this.phase === "roll"
          ? this.round + " / " + MARKET_ROUNDS + " 라운드"
          : marketTiles[this.landed!].name,
      note: this.note,
      market: {
        round: this.round,
        rounds: MARKET_ROUNDS,
        phase: this.phase,
        positions: [...this.positions],
        wallets: [...this.wallets],
        worth: this.names.map((_, i) => this.worth(i)),
        titles: this.titles.map((t) => (t ? { ...t } : null)),
        face: this.face,
        landed: this.landed,
      },
      stats: this.stats((i) => ({
        value: (this.result ? this.worth(i) : this.wallets[i]) + "칩",
      })),
    };
  }
}
