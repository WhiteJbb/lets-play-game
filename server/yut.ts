import { Game, action, die, seq, sum } from "./core.ts";
import {
  YUT_DONE as DONE,
  spaceName,
  team,
  yutLabels,
} from "../shared/classics.ts";

// 1–20 counter-clockwise from the lower right; 21–25 ↙ and 26,27,23,28,29 ↘.
// A shortcut can only be entered at the START of a move. Crossing 23 keeps
// the diagonal's direction, but starting there takes the exit diagonal.
const paths = [
  [...seq(21), DONE],
  [5, 21, 22, 23, 24, 25, 15, 16, 17, 18, 19, 20, DONE],
  [10, 26, 27, 23, 28, 29, 20, DONE],
];
export function destinations(from: number, steps: number) {
  const routes =
    from === 23
      ? [paths[2]]
      : from <= 20
        ? paths.filter((p, i) => !i || p[0] === from)
        : paths.slice(1).filter((p) => p.includes(from));
  return routes.map((p) => p[p.indexOf(from) + steps] ?? DONE);
}
export class Yut extends Game {
  positions = [
    [0, 0, 0, 0],
    [0, 0, 0, 0],
  ];
  sticks: number[] = [];
  bank: number[] = [];
  rolling = true;
  last?: number;
  constructor(names: string[]) {
    super(names);
    if (![2, 4].includes(names.length))
      throw Error("윷놀이는 2명 또는 4명이 필요해요.");
  }
  throwSticks(sticks: number[]) {
    this.sticks = sticks;
    const value = sum(sticks) || 5;
    this.bank.push(value);
    this.rolling = value >= 4;
    this.note =
      this.names[this.turn] +
      " · " +
      yutLabels[value] +
      (this.rolling ? "! 한 번 더 던져요" : "");
  }
  legal() {
    if (this.rolling)
      return [
        action("roll", "윷 던지기", () =>
          this.throwSticks(seq(4).map(() => Number(die() <= 3))),
        ),
      ];
    const mine = this.positions[this.turn % 2];
    return [...new Set(this.bank)].flatMap((steps) =>
      [...new Set(mine)]
        .filter((x) => x !== DONE)
        .flatMap((from) =>
          destinations(from, steps).map((to) =>
            action(
              ["put", from, steps, to].join(":"),
              yutLabels[steps] +
                " · " +
                spaceName(from) +
                " → " +
                spaceName(to),
              () => this.move(from, steps, to),
            ),
          ),
        ),
    );
  }
  private move(from: number, steps: number, to: number) {
    const side = this.turn % 2;
    const mine = this.positions[side],
      other = this.positions[1 - side];
    this.bank.splice(this.bank.indexOf(steps), 1);
    const capture = to !== DONE && other.includes(to);
    const stack = to !== DONE && mine.includes(to);
    if (capture)
      this.positions[1 - side] = other.map((x) => (x === to ? 0 : x));
    if (from === 0) mine[mine.indexOf(0)] = to;
    else this.positions[side] = mine.map((x) => (x === from ? to : x));
    this.last = to;
    this.note =
      team(side) +
      " · " +
      yutLabels[steps] +
      " → " +
      spaceName(to) +
      (capture ? " · 잡기!" : stack ? " · 업기!" : "");
    if (this.positions[side].every((x) => x === DONE)) {
      this.conclude(
        this.names.map((_, i) => (i % 2 === side ? "win" : "loss")),
        team(side) + " 네 말 완주 · 승리!",
      );
      return;
    }
    if (capture && steps < 4) {
      this.rolling = true;
      this.note += " 한 번 더 던져요";
    } else if (!this.bank.length) {
      this.rolling = true;
      this.turn = (this.turn + 1) % this.n;
    }
  }
  display() {
    return {
      headline: this.result
        ? "완주"
        : team(this.turn) +
          (this.rolling ? " · 윷을 던지세요" : " · 움직일 말을 고르세요"),
      stats: this.stats((i) => ({
        value:
          team(i) +
          " · 완주 " +
          this.positions[i % 2].filter((x) => x === DONE).length +
          "/4",
      })),
      yut: {
        positions: this.positions.map((p) => [...p]),
        sticks: [...this.sticks],
        bank: [...this.bank],
        last: this.last,
      },
    };
  }
}
