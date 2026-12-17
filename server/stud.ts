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
export function seven(cards: number[]) {
  let score = 0;
  for (let i = 0; i < 7; i++)
    for (let j = i + 1; j < 7; j++)
      score = Math.max(score, rank(cards.filter((_, k) => k !== i && k !== j)));
  return score;
}
export class Stud extends Game {
  stock = deck();
  hands = this.names.map(() => this.stock.splice(0, 3));
  folded = this.names.map(() => false);
  paid = this.names.map(() => 0);
  chips = this.names.map(() => 39);
  pending = new Set(seq(this.n));
  street = 3;
  raises = 0;
  reveal = false;
  final: string[] = [];
  constructor(names: string[]) {
    super(names);
    const low = seq(this.n).sort(
      (i, j) =>
        val(this.hands[i][2]) - val(this.hands[j][2]) ||
        this.hands[i][2] - this.hands[j][2],
    )[0];
    this.chips[low]--;
    this.paid[low] = 1;
    this.turn = (low + 1) % this.n;
    this.note = this.names[low] + " · 브링인 1칩";
  }
  get active() {
    return seq(this.n).filter((i) => !this.folded[i]);
  }
  get pot() {
    return this.n * 40 - sum(this.chips);
  }
  finish() {
    this.reveal = this.active.length > 1;
    const ranks = this.hands.map((h, i) =>
      this.folded[i] ? -1 : this.reveal ? seven(h) : 0,
    );
    this.final = ranks.map((r) =>
      r < 0 ? "폴드" : this.reveal ? classes[Math.floor(r / base)] : "단독",
    );
    const won = this.active.filter((i) => ranks[i] === Math.max(...ranks));
    const pot = this.pot;
    won.forEach(
      (w, i) =>
        (this.chips[w] +=
          Math.floor(pot / won.length) + (i < pot % won.length ? 1 : 0)),
    );
    this.winners(won, " " + pot + "칩");
  }
  after() {
    this.pending.delete(this.turn);
    if (this.active.length === 1) {
      this.finish();
      return;
    }
    if (this.pending.size) {
      do {
        this.turn = (this.turn + 1) % this.n;
      } while (!this.pending.has(this.turn));
      return;
    }
    if (this.street === 7) {
      this.finish();
      return;
    }
    this.street++;
    for (const i of this.active) this.hands[i].push(this.stock.pop()!);
    this.pending = new Set(this.active);
    this.raises = 0;
    this.paid.fill(0);
    const show = (i: number) => rank(this.hands[i].slice(2, 6));
    this.turn = this.active.reduce((a, b) => (show(a) >= show(b) ? a : b));
  }
  legal() {
    const i = this.turn;
    const pay = (delta: number, desc: string) => {
      this.chips[i] -= delta;
      this.paid[i] += delta;
      this.note = this.names[i] + " · " + desc;
      this.after();
    };
    const due = Math.max(...this.paid) - this.paid[i],
      unit = this.street < 5 ? 1 : 2;
    const call = due ? "콜 " + due : "체크";
    const choices = [action("call", call, () => pay(due, call))];
    if (this.raises < 2) {
      const desc =
        (Math.max(...this.paid) ? "레이즈" : "베팅") +
        " · " +
        (due + unit) +
        "칩 내기";
      choices.push(
        action("raise", desc, () => {
          this.raises++;
          this.pending = new Set(this.active);
          pay(due + unit, desc);
        }),
      );
    }
    choices.push(
      action("fold", "폴드", () => {
        this.folded[i] = true;
        this.note = this.names[i] + " · 폴드";
        this.after();
      }),
    );
    return choices;
  }
  display(me: number) {
    return {
      headline: this.result
        ? "최종 칩"
        : this.street + "번째 카드 · 팟 " + this.pot + "칩",
      hand: this.hands[me],
      stud: { street: this.street, pot: this.pot },
      stats: this.stats((i) => ({
        value:
          this.chips[i] +
          "칩 · " +
          (this.final[i] ??
            (this.folded[i] ? "폴드" : "낸 칩 " + this.paid[i])),
        cards: this.hands[i].map((c, j) =>
          i === me || (this.reveal && !this.folded[i]) || (j >= 2 && j < 6)
            ? c
            : -1,
        ),
      })),
    };
  }
}
