import { action, Game, die, seq, sum } from "./core.ts";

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
  "연속 1–5",
  "연속 2–6",
  "요트 (5개)",
];
export function scores(dice: number[]) {
  const counts = seq(6).map((i) => dice.filter((d) => d === i + 1).length);
  const four = counts.findIndex((c) => c >= 4);
  return [
    ...counts.map((n, i) => n * (i + 1)),
    sum(dice),
    4 * (four + 1),
    counts.includes(3) && counts.includes(2) ? sum(dice) : 0,
    counts.slice(0, 5).every(Boolean) ? 30 : 0,
    counts.slice(1).every(Boolean) ? 40 : 0,
    counts.includes(5) ? 50 : 0,
  ];
}
export class Yacht extends Game {
  dice: number[] = [];
  kept: number[] = [];
  rolls = 0;
  sheet = this.names.map(() => rows.map((): number | null => null));
  get totals() {
    return this.sheet.map((row) => sum(row.map((n) => n ?? 0)));
  }
  legal() {
    const out = [];
    if (this.rolls < 3) {
      if (this.kept.length < 5)
        out.push(
          action("roll", this.rolls ? "다시 굴리기" : "주사위 굴리기", () => {
            this.dice = seq(5).map((i) =>
              this.kept.includes(i) ? this.dice[i] : die(),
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
                this.names[this.turn] + " · " + rows[i] + " " + v + "점";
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
      sheet: { labels: rows, rows: this.sheet },
      stats: this.stats((i) => ({ value: this.totals[i] + "점" })),
    };
  }
}
export class Liar extends Game {
  cups = this.names.map(() => seq(5).map(die));
  bid?: { qty: number; face: number; by: number };
  reveal?: number[][];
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
          this.note =
            this.names[b.by] +
            " 선언: " +
            b.face +
            " 눈 " +
            b.qty +
            "개 / 실제 " +
            real +
            "개 → " +
            this.names[loser] +
            " 주사위 −1";
          this.reveal = this.cups.map((c) => [...c]);
          this.cups[loser].pop();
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
        ? "전체 주사위 공개"
        : b
          ? this.names[b.by] + " · " + b.face + " 눈 " + b.qty + "개 이상"
          : "첫 선언을 해 주세요",
      stats: this.stats((i) => ({
        value: this.cups[i].length ? this.cups[i].length + "개" : "탈락",
        dice: this.reveal?.[i],
        hidden: this.cups[i].length,
      })),
      liarBid: b ? { ...b } : undefined,
      dice: this.reveal?.[me] ?? this.cups[me],
      count: this.count,
    };
  }
}
