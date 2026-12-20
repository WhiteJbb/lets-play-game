import { Game, action, die, seq } from "./core.ts";
import {
  YUT_DONE as DONE,
  spaceName,
  team,
  yutLabels,
  yutRoutes,
  yutValue,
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
  // Each piece remembers its incoming path. A joined stack follows the
  // arriving stack's path; all carried pieces share it from then on.
  trails: number[][][] = seq(2).map(() => seq(4).map(() => [0]));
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
    const value = yutValue(sticks);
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
    return [...new Set(this.bank)].flatMap((steps) => {
      const actions = [...new Set(mine)]
        .filter((x) => x !== DONE && (steps !== -1 || x !== 0))
        .flatMap((from) =>
          this.routes(from, steps).map((route) => {
            const to = route.at(-1)!;
            return action(
              ["put", from, steps, to].join(":"),
              yutLabels[steps] +
                " · " +
                spaceName(from) +
                " → " +
                spaceName(to),
              () => this.move(from, steps, to),
            );
          }),
        );
      if (steps === -1 && !actions.length)
        actions.push(
          action("skip-back", "움직일 말 없음 · 빽도 넘기기", () => {
            this.bank.splice(this.bank.indexOf(-1), 1);
            this.note =
              team(this.turn) + " · 판 위에 말이 없어 빽도를 넘겼어요";
            this.nextIfEmpty();
          }),
        );
      return actions;
    });
  }
  private trail(from: number) {
    const side = this.turn % 2,
      index = this.positions[side].indexOf(from);
    const stored = this.trails[side][index];
    if (stored?.at(-1) === from) return stored;
    // Only used by debug/test fixtures that directly set positions. Live
    // pieces always have a complete trail; choose a canonical entry here.
    return from <= 20
      ? seq(from + 1)
      : from <= 25
        ? [...seq(6), ...seq(from - 20).map((n) => n + 21)]
        : [
            ...seq(11),
            ...[26, 27, 23, 28, 29].slice(
              0,
              [26, 27, 23, 28, 29].indexOf(from) + 1,
            ),
          ];
  }
  private routes(from: number, steps: number) {
    if (steps === -1)
      return from && from !== DONE
        ? [[from, this.trail(from).at(-2) ?? 0]]
        : [];
    return yutRoutes(from, steps);
  }
  private nextIfEmpty() {
    if (!this.bank.length) {
      this.rolling = true;
      this.turn = (this.turn + 1) % this.n;
    }
  }

  private move(from: number, steps: number, to: number) {
    const side = this.turn % 2;
    const mine = this.positions[side],
      other = this.positions[1 - side];
    this.bank.splice(this.bank.indexOf(steps), 1);
    const route = this.routes(from, steps).find((r) => r.at(-1) === to)!;
    const trail =
      steps === -1
        ? this.trail(from).slice(0, -1)
        : [...this.trail(from), ...route.slice(1)];
    const capture = to !== 0 && to !== DONE && other.includes(to);
    const stack = to !== 0 && to !== DONE && mine.includes(to);
    const stackCrossed =
      to === DONE && from !== 0 && mine.filter((p) => p === from).length > 1;
    if (capture) {
      other.forEach((x, i) => {
        if (x === to) this.trails[1 - side][i] = [0];
      });
      this.positions[1 - side] = other.map((x) => (x === to ? 0 : x));
    }
    const moving =
      from === 0
        ? [mine.indexOf(0)]
        : mine.flatMap((x, i) => (x === from ? [i] : []));
    // When joining, the arriving stack sets the reverse route for the group.
    mine.forEach((x, i) => {
      if (moving.includes(i) || (stack && x === to))
        this.trails[side][i] = [...trail];
    });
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
    if (capture) {
      this.rolling = true;
      this.note += " 한 번 더 던져요";
    } else this.nextIfEmpty();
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
        back: Object.fromEntries(
          this.positions[this.turn % 2]
            .filter((p) => p !== 0 && p !== DONE)
            .map((p) => [p, this.trail(p).at(-2) ?? 0]),
        ),
      },
    };
  }
}
