import { randomInt } from "node:crypto";
import type { Outcome } from "../shared/account.ts";
import type { Table, Stat, TableCue, CueKind } from "../shared/games.ts";

export type Action = { key: string; label: string; run: () => void };
export const action = (
  key: string,
  label: string,
  run: () => void,
): Action => ({ key, label, run });
export function shuffled<T>(items: T[]) {
  for (let n = items.length; n > 1; n--) {
    const j = randomInt(n);
    [items[j], items[n - 1]] = [items[n - 1], items[j]];
  }
  return items;
}
export const seq = (n: number) => Array.from({ length: n }, (_, i) => i);
export const deck = (sets = 1) => shuffled(seq(52 * sets).map((c) => c % 52));
export const die = () => randomInt(1, 7);
export const uniformInt = (min: number, max: number) => randomInt(min, max);
export const sum = (numbers: number[]) => numbers.reduce((a, b) => a + b, 0);
export { cardValue as val } from "../shared/card-value.ts";
// Legal moves and the public representation of those moves come from one list.
// Internal game state, callbacks and opponent hands are never serialized.
const moveCue: Record<string, CueKind> = {
  card: "play",
  draw: "draw",
  hit: "draw",
  roll: "roll",
  journeyRoll: "roll",
  again: "roll",
  keep: "keep",
  score: "score",
  put: "place",
  tile: "place",
  doubt: "reveal",
  marketBuy: "chip",
  marketBuild: "chip",
  raise: "chip",
  call: "chip",
  fold: "turn",
};
export abstract class Game {
  cue: TableCue = { index: 0, kind: "deal" };
  names: string[];
  turn = 0;
  result?: string;
  outcomes?: readonly Outcome[];
  note = "";
  constructor(names: string[]) {
    this.names = names;
  }
  conclude(outcomes: Outcome[], message: string) {
    this.outcomes = outcomes;
    this.result = message;
  }
  winners(seats: number[], suffix = "") {
    const outcomes = this.names.map((_, i): Outcome =>
      !seats.length
        ? "draw"
        : !seats.includes(i)
          ? "loss"
          : seats.length === 1
            ? "win"
            : "draw",
    );
    const names = seats.map((i) => this.names[i]).join(" · ");
    const text =
      seats.length > 1
        ? names + " 공동 1위 · 무승부!"
        : seats.length === 1
          ? names + " 승리!"
          : "무승부!";
    this.conclude(outcomes, text + suffix);
  }
  best(points: number[], low = false) {
    const target = low ? Math.min(...points) : Math.max(...points);
    this.winners(seq(this.n).filter((i) => points[i] === target));
  }
  get n() {
    return this.names.length;
  }
  stats(f: (i: number) => Omit<Stat, "name">) {
    return this.names.map((name, i) => ({ name, ...f(i) }));
  }
  // True only when this seat can never be required to act again in this match.
  seatFinished?(seat: number): boolean;
  timeoutAt?(): number | undefined;
  expire?(now: number): boolean;
  acceptsConcurrent?(seat: number, key: string): boolean;
  abstract legal(): Action[];
  abstract display(me: number): Omit<Table, "moves" | "turn" | "cue">;
  view(me: number): Table {
    const moves =
      this.turn === me && !this.result
        ? this.legal().map(({ key, label }) => ({ key, label }))
        : [];
    return {
      ...this.display(me),
      note: this.note,
      cue: this.cue,
      turn: this.turn,
      result: this.result,
      outcome: this.result ? this.outcomes?.[me] : undefined,
      finalOutcomes: this.result ? this.outcomes : undefined,
      moves,
    };
  }
  act(me: number, key: string) {
    if (this.result || me !== this.turn) return false;
    const a = this.legal().find((a) => a.key === key);
    if (!a) return false;
    a.run();
    const kind = moveCue[key.split(":", 1)[0]] ?? "turn";
    this.cue = {
      index: this.cue.index + 1,
      actor: me,
      kind,
      ...(key.startsWith("tile:") && {
        side: key.endsWith(":left") ? "left" : "right",
      }),
    };
    return true;
  }
}
