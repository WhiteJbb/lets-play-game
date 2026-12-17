import { Game, action, die, seq, sum } from "./core.ts";
import {
  YUT_DONE as DONE,
  spaceName,
  team,
  yutLabels,
  yutRoutes,
} from "../shared/classics.ts";

export function destinations(from: number, steps: number) {
  // An exact landing and every overshoot are one finish target, even if
  // more than one legal route could end there. The chosen bank result is
  // still consumed in full by the move.
  return [
    ...new Set(yutRoutes(from, steps).map((route) => route.at(-1) ?? DONE)),
  ];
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
  #winningStackMover?: number;
  rankWonWithStack(seat: number) {
    return this.#winningStackMover === seat;
  }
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
    const stackCrossed =
      to === DONE && from !== 0 && mine.filter((p) => p === from).length > 1;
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
      (capture ? " · 상대 말을 잡았어요" : stack ? " · 말을 업었어요" : "");
    if (this.positions[side].every((x) => x === DONE)) {
      if (stackCrossed) this.#winningStackMover = this.turn;
      this.conclude(
        this.names.map((_, i) => (i % 2 === side ? "win" : "loss")),
        team(side) + "이 말 네 개를 모두 완주시켰어요!",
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
