import type { StudVerdict } from "../shared/games.ts";
import { action, deck, Game, seq, sum, val } from "./core.ts";

export const classes = [
  "하이 카드",
  "원 페어",
  "투 페어",
  "트리플",
  "스트레이트",
  "플러시",
  "풀하우스",
  "포카드",
  "스트레이트 플러시",
];
const base = 15 ** 5;
// Encode category + descending kickers in base 15. With fewer than five
// exposed cards, only sets and high cards determine the next opening seat.
export function rank(cards: number[]) {
  const values = cards.map(val);
  const groups = [...new Set(values)]
    .map((v) => ({ v, n: values.filter((x) => x === v).length }))
    .sort((a, b) => b.n - a.n || b.v - a.v);
  const flush =
    cards.length === 5 &&
    cards.every((c) => Math.floor(c / 13) === Math.floor(cards[0] / 13));
  const wheel = groups.length === 5 && groups[0].v === 14 && groups[1].v === 5;
  const straight =
    groups.length === 5 && (wheel || groups[0].v - groups[4].v === 4);
  const [a, b] = groups;
  const category =
    flush && straight
      ? 8
      : a.n === 4
        ? 7
        : a.n === 3 && b?.n === 2
          ? 6
          : flush
            ? 5
            : straight
              ? 4
              : a.n === 3
                ? 3
                : a.n === 2 && b?.n === 2
                  ? 2
                  : a.n === 2
                    ? 1
                    : 0;
  const kickers = straight ? [wheel ? 5 : a.v] : groups.map((g) => g.v);
  return category * base + sum(kickers.map((v, i) => v * 15 ** (4 - i)));
}
// The numeric score is the existing payout order. Keep its winning subset
// rather than inventing a second, presentation-only poker evaluator.
function bestFive(cards: number[]) {
  let score = -1;
  let best: number[] = [];
  for (let i = 0; i < 7; i++)
    for (let j = i + 1; j < 7; j++) {
      const subset = cards.filter((_, k) => k !== i && k !== j);
      const candidate = rank(subset);
      if (candidate > score) {
        score = candidate;
        best = subset;
      }
    }
  const category = Math.floor(score / base);
  const ranks = seq(5)
    .map((i) => Math.floor(score / 15 ** (4 - i)) % 15)
    .filter(Boolean);
  // Put the combination before its kickers. A is low only in a five-high straight.
  const straight = category === 4 || category === 8;
  const order = (c: number) =>
    straight
      ? -(ranks[0] === 5 && val(c) === 14 ? 1 : val(c))
      : ranks.indexOf(val(c));
  return {
    score,
    category,
    ranks,
    cards: best.sort((a, b) => order(a) - order(b)),
  };
}
export const seven = (cards: number[]) => bestFive(cards).score;
const face = (n: number) =>
  (({ 14: "A", 13: "K", 12: "Q", 11: "J" }) as Record<number, string>)[n] ??
  String(n);
const ordinal = ["첫", "두", "세", "네", "다섯"];
function compareStud(
  first: ReturnType<typeof bestFive> & { seat: number },
  second: ReturnType<typeof bestFive> & { seat: number },
) {
  const result = (title: string, a: string, b: string, shared?: string) => ({
    kind: "comparison" as const,
    title,
    shared,
    first: { seat: first.seat, value: a },
    second: { seat: second.seat, value: b },
  });
  if (first.category !== second.category)
    return result(
      "족보 순위",
      classes[first.category],
      classes[second.category],
    );
  const i = first.ranks.findIndex((v, i) => v !== second.ranks[i]);
  const group = [
    [],
    ["페어"],
    ["높은 페어", "낮은 페어"],
    ["트리플"],
    [],
    [],
    ["트리플", "페어"],
    ["포카드"],
    [],
  ][first.category];
  const a = face(first.ranks[i]),
    b = face(second.ranks[i]);
  const combination =
    i > 0 && first.category === 1
      ? face(first.ranks[0]) + " 원 페어"
      : classes[first.category];
  if (first.category === 8 || first.category === 4)
    return result("가장 높은 카드", a, b, combination);
  const title =
    group[i] ??
    (group.length
      ? ordinal[i - group.length] + " 번째 키커"
      : i
        ? ordinal[i] + " 번째 높은 카드"
        : "가장 높은 카드");
  return result(title, a, b, combination);
}
export class Stud extends Game {
  stock: number[] = [];
  hands: number[][] = this.names.map(() => []);
  folded = this.names.map(() => false);
  eliminated = this.names.map(() => false);
  paid = this.names.map(() => 0);
  committed = this.names.map(() => 0);
  chips = this.names.map(() => 40);
  pending = new Set<number>();
  actedAt: (number | undefined)[] = this.names.map(() => undefined);
  street = 3;
  raises = 0;
  reveal = false;
  final: string[] = [];
  verdict?: StudVerdict;
  handNumber = 0;
  between = false;
  lastPot = 0;
  payouts = this.names.map(() => 0);
  constructor(names: string[]) {
    super(names);
    this.beginHand();
  }
  get ante() {
    return Math.min(40, 2 ** Math.floor((this.handNumber - 1) / 5));
  }
  get active() {
    return seq(this.n).filter((i) => !this.eliminated[i] && !this.folded[i]);
  }
  get pot() {
    return sum(this.committed);
  }
  seatFinished(seat: number) {
    return this.eliminated[seat];
  }
  private contribute(i: number, amount: number, street = true) {
    const paid = Math.min(amount, this.chips[i]);
    this.chips[i] -= paid;
    this.committed[i] += paid;
    if (street) this.paid[i] += paid;
  }
  beginHand() {
    this.handNumber++;
    this.between = false;
    this.reveal = false;
    this.verdict = undefined;
    this.final = [];
    this.lastPot = 0;
    this.payouts.fill(0);
    this.street = 3;
    this.raises = 0;
    this.paid.fill(0);
    this.committed.fill(0);
    this.actedAt.fill(undefined);
    this.eliminated = this.chips.map((c) => c === 0);
    this.folded = [...this.eliminated];
    this.stock = deck();
    this.hands = this.chips.map((c) => (c ? this.stock.splice(0, 3) : []));
    for (const i of this.active) this.contribute(i, this.ante, false);
    const low = [...this.active].sort(
      (i, j) =>
        val(this.hands[i][2]) - val(this.hands[j][2]) ||
        this.hands[i][2] - this.hands[j][2],
    )[0];
    this.contribute(low, this.ante);
    this.pending = new Set(this.active.filter((i) => this.chips[i] > 0));
    this.turn = low;
    this.note =
      this.handNumber +
      "번째 핸드 · 앤티 " +
      this.ante +
      " · " +
      this.names[low] +
      " 브링인 " +
      this.paid[low];
    this.advance();
  }
  finish() {
    if (this.between || this.result) return;
    this.reveal = this.active.length > 1;
    const shown = this.reveal
      ? this.active
          .map((seat) => ({ seat, ...bestFive(this.hands[seat]) }))
          .sort((a, b) => b.score - a.score || a.seat - b.seat)
      : [];
    const ranks = this.hands.map((_, i) =>
      this.folded[i] ? -1 : (shown.find((h) => h.seat === i)?.score ?? 0),
    );
    this.verdict = !this.reveal
      ? { kind: "uncontested" }
      : {
          kind: "showdown",
          hands: shown.map(({ seat, cards }) => ({ seat, cards })),
          decision:
            shown[0].score === shown[1].score
              ? { kind: "tie" }
              : compareStud(shown[0], shown[1]),
        };
    this.final = ranks.map((r, i) =>
      this.eliminated[i]
        ? "탈락"
        : r < 0
          ? "폴드"
          : this.reveal
            ? classes[Math.floor(r / base)]
            : "단독",
    );
    this.lastPot = this.pot;
    this.payouts.fill(0);
    let previous = 0;
    // Contributions (including folded money) form independent pots. An
    // unmatched top layer goes back to its contributor, never to a short stack.
    for (const level of [...new Set(this.committed)]
      .filter((n) => n > 0)
      .sort((a, b) => a - b)) {
      const payers = seq(this.n).filter((i) => this.committed[i] >= level);
      const amount = (level - previous) * payers.length;
      previous = level;
      const eligible = payers.filter((i) => !this.folded[i]);
      const best = Math.max(...eligible.map((i) => ranks[i]));
      const winners = eligible.filter((i) => ranks[i] === best);
      const recipients = winners.length ? winners : payers;
      recipients.forEach(
        (i, k) =>
          (this.payouts[i] +=
            Math.floor(amount / recipients.length) +
            (k < amount % recipients.length ? 1 : 0)),
      );
    }
    this.chips = this.chips.map((c, i) => c + this.payouts[i]);
    this.committed.fill(0);
    this.eliminated = this.chips.map((c) => c === 0);
    const survivors = seq(this.n).filter((i) => !this.eliminated[i]);
    this.note = this.payouts
      .map((c, i) => (c ? this.names[i] + " +" + c + "칩" : ""))
      .filter(Boolean)
      .join(" · ");
    if (survivors.length === 1)
      this.winners(survivors, " · 총 " + this.n * 40 + "칩");
    else {
      this.between = true;
      this.turn = survivors[0];
    }
  }
  private advance() {
    for (;;) {
      if (this.active.length === 1) {
        this.finish();
        return;
      }
      for (const i of this.pending)
        if (this.folded[i] || !this.chips[i]) this.pending.delete(i);
      const live = this.active.filter((i) => this.chips[i] > 0);
      // A sole funded player may call an outstanding bet, but cannot bet
      // against opponents who have no chips left.
      if (live.length === 1 && this.paid[live[0]] >= Math.max(...this.paid))
        this.pending.clear();
      if (this.pending.size) {
        for (let d = 1; d <= this.n; d++) {
          const i = (this.turn + d) % this.n;
          if (this.pending.has(i)) {
            this.turn = i;
            return;
          }
        }
      }
      if (this.street === 7) {
        this.finish();
        return;
      }
      this.street++;
      for (const i of this.active) this.hands[i].push(this.stock.pop()!);
      this.raises = 0;
      this.paid.fill(0);
      this.actedAt.fill(undefined);
      this.pending = new Set(live.length > 1 ? live : []);
      if (this.pending.size) {
        const show = (i: number) => rank(this.hands[i].slice(2, 6));
        this.turn = live.reduce((a, b) => (show(a) >= show(b) ? a : b));
        return;
      }
    }
  }
  legal() {
    if (this.result) return [];
    if (this.between)
      return [
        action("studNext:" + this.handNumber, "다음 핸드", () =>
          this.beginHand(),
        ),
      ];
    const i = this.turn;
    const target = Math.max(...this.paid),
      due = target - this.paid[i],
      unit = this.ante * (this.street < 5 ? 1 : 2);
    const pay = (amount: number, label: string) => {
      this.contribute(i, amount);
      this.actedAt[i] = Math.max(...this.paid);
      this.note = this.names[i] + " · " + label;
      this.pending.delete(i);
      this.advance();
    };
    const amount = Math.min(due, this.chips[i]);
    const call = due
      ? (amount === this.chips[i] ? "올인 콜 " : "콜 ") + amount + "칩"
      : "체크";
    const choices = [action("call", call, () => pay(amount, call))];
    const mayRaise =
      this.actedAt[i] === undefined || target - this.actedAt[i]! >= unit;
    if (
      this.raises < 2 &&
      this.chips[i] > due &&
      mayRaise &&
      this.active.some((j) => j !== i && this.chips[j] > 0)
    ) {
      const cost = Math.min(due + unit, this.chips[i]);
      const label =
        (cost === this.chips[i] ? "올인" : "베팅 / 레이즈") +
        " · " +
        cost +
        "칩";
      choices.push(
        action("raise", label, () => {
          if (cost - due >= unit) {
            this.raises++;
            this.actedAt.fill(undefined);
          }
          this.pending = new Set(
            this.active.filter((j) => this.chips[j] > 0 && j !== i),
          );
          pay(cost, label);
        }),
      );
    }
    choices.push(
      action("fold", "폴드", () => {
        this.folded[i] = true;
        this.pending.delete(i);
        this.note = this.names[i] + " · 폴드";
        this.advance();
      }),
    );
    return choices;
  }
  display(me: number) {
    return {
      headline: this.result
        ? "최종 우승"
        : this.handNumber +
          "번째 핸드 · " +
          (this.between
            ? "정산 완료"
            : this.street + "번째 카드 · 팟 " + this.pot + "칩"),
      hand: this.hands[me],
      stud: {
        street: this.street,
        pot: this.pot,
        handNumber: this.handNumber,
        between: this.between,
        ante: this.ante,
        lastPot: this.lastPot,
        payouts: this.payouts,
        ...(this.verdict && { verdict: this.verdict }),
      },
      stats: this.stats((i) => ({
        value:
          this.chips[i] +
          "칩 · " +
          (this.eliminated[i]
            ? "탈락"
            : (this.final[i] ??
              (this.folded[i]
                ? "폴드"
                : !this.chips[i]
                  ? "올인"
                  : "낸 칩 " + this.paid[i]))),
        cards: this.hands[i].map((c, j) =>
          i === me || (this.reveal && !this.folded[i]) || (j >= 2 && j < 6)
            ? c
            : -1,
        ),
      })),
    };
  }
}
