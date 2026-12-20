import { chessClocks, type ChessClock } from "../shared/chess-control.ts";
import { action, Game, seq, shuffled, sum } from "./core.ts";
import { renjuAnalyzer, stoneLines, type RenjuFoul } from "../shared/renju.ts";
import type { Tile } from "../shared/games.ts";

export class Gomoku extends Game {
  grid = seq(225).map(() => 0);
  winningLine?: number[];
  last?: number;
  terminalReason?: "timeout";
  private preset: ChessClock = "unlimited";
  private remaining: [number, number] = [0, 0];
  private tick: number;
  private now: () => number;
  constructor(names: string[], now = () => performance.now()) {
    super(names);
    this.now = now;
    this.tick = now();
  }
  setClock(preset: ChessClock) {
    if (this.last !== undefined || this.result) return;
    this.preset = preset;
    this.remaining = [chessClocks[preset].minutes * 60000, chessClocks[preset].minutes * 60000];
    this.tick = this.now();
  }
  private clock() {
    const value: [number, number] = [...this.remaining];
    if (this.preset !== "unlimited" && !this.result)
      value[this.turn] = Math.max(0, value[this.turn] - Math.max(0, this.now() - this.tick));
    return value;
  }
  timeoutAt() {
    return this.preset !== "unlimited" && !this.result ? Date.now() + this.clock()[this.turn] : undefined;
  }
  expire(_wallNow?: number) {
    if (this.result || this.preset === "unlimited" || this.clock()[this.turn] > 0) return false;
    this.remaining = this.clock();
    this.terminalReason = "timeout";
    this.winners([1 - this.turn], " · 시간 초과");
    return true;
  }
  override act(me: number, key: string) {
    if (this.expire()) return true;
    const before = this.clock(), actor = this.turn;
    const success = super.act(me, key);
    if (success) {
      this.remaining = before;
      if (this.preset !== "unlimited" && key.startsWith("put:"))
        this.remaining[actor] += chessClocks[this.preset].increment * 1000;
      this.tick = this.now();
    }
    return success;
  }
  private analysisKey = "";
  private forbidden: Record<number, RenjuFoul> = {};
  private bans() {
    const key = this.grid.join("");
    if (key !== this.analysisKey) {
      const analyze = renjuAnalyzer(this.grid);
      this.forbidden = {};
      for (let i = 0; i < this.grid.length; i++) {
        if (this.grid[i]) continue;
        const foul = analyze(i).foul;
        if (foul) this.forbidden[i] = foul;
      }
      this.analysisKey = key;
    }
    return this.forbidden;
  }
  legal() {
    const bans = this.turn === 0 ? this.bans() : {};
    const moves = this.grid.flatMap((v, i) =>
      v || bans[i]
        ? []
        : [
            action("put:" + i, "착수 " + (i + 1), () => {
              const stone = this.turn + 1;
              this.last = i;
              this.grid[i] = stone;
              const line = stoneLines(this.grid, i).find((line) =>
                stone === 1 ? line.length === 5 : line.length >= 5,
              );
              if (line) {
                this.winningLine = line;
                this.winners([this.turn]);
                return;
              }
              if (this.grid.every(Boolean)) this.winners([]);
              this.note = "";
              this.turn = 1 - this.turn;
            }),
          ],
    );
    // Digital tables reject forbidden placements instead of declaring a loss.
    // If every remaining point is forbidden, black must still be able to pass.
    if (!moves.length && this.grid.includes(0))
      return [
        action("pass", "둘 곳 없음 · 차례 넘기기", () => {
          this.note = "흑돌이 둘 수 있는 곳이 없어 차례를 넘겼어요.";
          this.turn = 1;
        }),
      ];
    return moves;
  }
  display() {
    return {
      headline: this.result ? "대국 종료" : (this.turn === 0 ? "흑돌" : "백돌") + " 차례",
      gomokuControl: { preset: this.preset, remaining: this.clock(), running: !this.result && this.preset !== "unlimited" ? this.turn : undefined },
      grid: this.grid,
      winningLine: this.winningLine,
      last: this.last,
      forbidden: this.turn === 0 && !this.result ? this.bans() : undefined,
      stats: this.stats((i) => ({ value: i === 0 ? "흑돌" : "백돌" })),
    };
  }
}

export class Domino extends Game {
  stock = shuffled(seq(7).flatMap((n) => seq(n + 1).map((m): Tile => [n, m])));
  hands = this.names.map(() => this.stock.splice(0, this.n === 2 ? 7 : 5));
  chain: Tile[] = [];
  passes = 0;
  next() {
    this.turn = (this.turn + 1) % this.n;
  }
  legal() {
    const hand = this.hands[this.turn];
    const options = hand.flatMap(([a, b], i) => {
      const left = this.chain[0]?.[0],
        right = this.chain.at(-1)?.[1];
      const lay = (side: "left" | "right") =>
        action(
          "tile:" + i + ":" + side,
          (side === "left" ? "왼쪽" : "오른쪽") + "에 " + a + "·" + b,
          () => {
            if (side === "left")
              this.chain.unshift(b === left ? [a, b] : [b, a]);
            else this.chain.push(a === right ? [a, b] : [b, a]);
            this.passes = 0;
            hand.splice(i, 1);
            this.note =
              this.names[this.turn] +
              " · " +
              (side === "left" ? "왼쪽" : "오른쪽") +
              "에 " +
              a +
              "·" +
              b;
            if (!hand.length) this.winners([this.turn]);
            this.next();
          },
        );
      if (!this.chain.length) return [lay("right")];
      return [
        ...(a === left || b === left ? [lay("left")] : []),
        ...(a === right || b === right ? [lay("right")] : []),
      ];
    });
    if (options.length) return options;
    if (this.stock.length)
      return [
        action("draw", "패 하나 뽑기", () => {
          hand.push(this.stock.pop()!);
        }),
      ];
    return [
      action("pass", "차례 넘기기", () => {
        this.passes++;
        if (this.passes === this.n)
          this.best(
            this.hands.map((h) => sum(h.flat())),
            true,
          );
        this.next();
      }),
    ];
  }
  display(me: number) {
    return {
      headline: this.chain.length
        ? "왼쪽 " + this.chain[0][0] + " · 오른쪽 " + this.chain.at(-1)![1]
        : "첫 패를 놓으세요",
      chain: this.chain,
      tiles: this.hands[me],
      count: this.stock.length,
      stats: this.stats((i) => ({
        hidden: this.hands[i].length,
        value: this.result
          ? "남은 눈 " + sum(this.hands[i].flat()) + "점"
          : this.hands[i].length + "개",
      })),
    };
  }
}
