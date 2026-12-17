import { action, Game, die, seq, sum } from "./core.ts";
import { YACHT_UPPER_TARGET, YACHT_UPPER_AWARD } from "../shared/games.ts";

const rows = [
  "1의 합",
  "2의 합",
  "3의 합",
  "4의 합",
  "5의 합",
  "6의 합",
  "자유 선택",
  "포카드",
  "풀하우스",
  "스몰 스트레이트",
  "라지 스트레이트",
  "요트 (5개)",
];
export function scores(dice: number[]) {
  const counts = seq(6).map((i) => dice.filter((d) => d === i + 1).length);
  const total = sum(dice);
  const consecutive = (n: number) =>
    counts.some((_, i) => i + n <= 6 && counts.slice(i, i + n).every(Boolean));
  return [
    ...counts.map((n, i) => n * (i + 1)),
    total,
    counts.some((n) => n >= 4) ? total : 0,
    counts.includes(3) && counts.includes(2) ? total : 0,
    consecutive(4) ? 15 : 0,
    consecutive(5) ? 30 : 0,
    counts.includes(5) ? 50 : 0,
  ];
}
export class Yacht extends Game {
  private rollDie: () => number;
  constructor(names: string[], rollDie = die) {
    super(names);
    this.rollDie = rollDie;
  }
  dice: number[] = [];
  kept: number[] = [];
  rolls = 0;
  sheet = this.names.map(() => rows.map((): number | null => null));
  get upper() {
    return this.sheet.map((row) => {
      const subtotal = sum(row.slice(0, 6).map((n) => n ?? 0));
      return {
        subtotal,
        bonus: subtotal >= YACHT_UPPER_TARGET ? YACHT_UPPER_AWARD : 0,
      };
    });
  }
  get totals() {
    const upper = this.upper;
    return this.sheet.map(
      (row, i) => sum(row.map((n) => n ?? 0)) + upper[i].bonus,
    );
  }
  legal() {
    const out = [];
    if (this.rolls < 3) {
      if (this.kept.length < 5)
        out.push(
          action("roll", this.rolls ? "다시 굴리기" : "주사위 굴리기", () => {
            this.dice = seq(5).map((i) =>
              this.kept.includes(i) ? this.dice[i] : this.rollDie(),
            );
            this.rolls++;
          }),
        );
      this.dice.forEach((_, i) =>
        out.push(
          action("keep:" + i, "킵 " + (i + 1), () => {
            this.kept = this.kept.includes(i)
              ? this.kept.filter((k) => k !== i)
              : [...this.kept, i];
          }),
        ),
      );
    }
    if (this.rolls)
      scores(this.dice).forEach((v, i) => {
        if (this.sheet[this.turn][i] === null)
          out.push(
            action("score:" + i, String(v), () => {
              this.sheet[this.turn][i] = v;
              this.note =
                this.names[this.turn] +
                " 님 · " +
                rows[i] +
                "에 " +
                v +
                "점 기록";
              this.rolls = 0;
              this.kept = [];
              this.dice = [];
              this.turn = (this.turn + 1) % this.n;
              if (!this.sheet[this.turn].includes(null)) this.best(this.totals);
            }),
          );
      });
    return out;
  }
  display() {
    const round = 13 - this.sheet[this.turn].filter((x) => x === null).length;
    return {
      headline: this.result
        ? "최종 점수"
        : round + " / 12 라운드 · " + (3 - this.rolls) + "회 남음",
      yacht: { round, rolls: this.rolls },
      dice: this.dice,
      kept: this.kept,
      sheet: { labels: rows, rows: this.sheet, upper: this.upper },
      stats: this.stats((i) => ({ value: this.totals[i] + "점" })),
    };
  }
}
export class Liar extends Game {
  cups = this.names.map(() => seq(5).map(die));
  #eliminated: number[] = [];
  #correctCalls = this.names.map(() => 0);
  get rankEliminated(): readonly number[] {
    return [...this.#eliminated];
  }
  rankCorrectCalls(seat: number) {
    return this.#correctCalls[seat];
  }
  bid?: { qty: number; face: number; by: number };
  reveal?: number[][];
  challenge?: { qty: number; face: number; actual: number; loser: number };
  get count() {
    return sum(this.cups.map((x) => x.length));
  }
  next(i: number) {
    do {
      i = (i + 1) % this.n;
    } while (!this.cups[i].length);
    return i;
  }
  legal() {
    const b = this.bid;
    if (this.reveal)
      return [
        action("again", "다음 굴림", () => {
          this.reveal = undefined;
          this.challenge = undefined;
          this.cups = this.cups.map((c) => c.map(die));
          this.note = "";
        }),
      ];
    const actions = [];
    if (b)
      actions.push(
        action("doubt", "도전!", () => {
          const real = this.cups.flat().filter((d) => d === b.face).length;
          const loser = real >= b.qty ? this.turn : b.by;
          if (real < b.qty) this.#correctCalls[this.turn]++;
          this.note = `${b.face} 눈, 선언 ${b.qty}개 · 실제 ${real}개. ${this.names[loser]} 님이 주사위 1개를 잃었어요.`;
          this.reveal = this.cups.map((c) => [...c]);
          this.challenge = { qty: b.qty, face: b.face, actual: real, loser };
          this.cups[loser].pop();
          if (!this.cups[loser].length) this.#eliminated.push(loser);
          this.turn = this.cups[loser].length ? loser : this.next(loser);
          if (this.cups.filter((c) => c.length).length === 1)
            this.winners([this.turn]);
          this.bid = undefined;
        }),
      );
    for (let q = b?.qty ?? 1; q <= this.count; q++)
      for (let f = 1; f <= 6; f++) {
        if (q === b?.qty && f <= b.face) continue;
        actions.push(
          action("bid:" + q + ":" + f, f + " 눈 " + q + "개", () => {
            this.bid = { qty: q, face: f, by: this.turn };
            this.turn = this.next(this.turn);
          }),
        );
      }
    return actions;
  }
  display(me: number) {
    const b = this.bid;
    return {
      headline: this.reveal
        ? "주사위를 모두 열었어요"
        : b
          ? this.names[b.by] + " · " + b.face + " 눈 " + b.qty + "개 이상"
          : "첫 선언을 해 주세요",
      stats: this.stats((i) => ({
        value: this.cups[i].length ? this.cups[i].length + "개" : "탈락",
        dice: this.reveal?.[i],
        hidden: this.cups[i].length,
      })),
      liarBid: b ? { ...b } : undefined,
      liarReveal: this.challenge && { ...this.challenge },
      dice: this.reveal?.[me] ?? this.cups[me],
      count: this.count,
    };
  }
}
