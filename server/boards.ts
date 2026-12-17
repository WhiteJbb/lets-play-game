import { action, Game, seq, shuffled, sum } from "./core.ts";
import type { Tile } from "../shared/games.ts";

export class Gomoku extends Game {
  grid = seq(225).map(() => 0);
  winningLine?: number[];
  last?: number;
  legal() {
    return this.grid.flatMap((v, i) =>
      v
        ? []
        : [
            action("put:" + i, "착수 " + (i + 1), () => {
              const x = i % 15,
                y = Math.floor(i / 15),
                stone = this.turn + 1;
              this.last = i;
              this.grid[i] = stone;
              for (const [dx, dy] of [
                [1, 0],
                [0, 1],
                [1, 1],
                [1, -1],
              ]) {
                const line = [i];
                for (const d of [-1, 1]) {
                  for (let j = 1; j < 15; j++) {
                    const a = x + dx * d * j,
                      b = y + dy * d * j;
                    if (
                      a < 0 ||
                      a >= 15 ||
                      b < 0 ||
                      b >= 15 ||
                      this.grid[a + b * 15] !== stone
                    )
                      break;
                    if (d === -1) line.unshift(a + b * 15);
                    else line.push(a + b * 15);
                  }
                }
                if (line.length >= 5) {
                  this.winningLine = line;
                  this.winners([this.turn]);
                  return;
                }
              }
              if (this.grid.every(Boolean)) this.winners([]);
              this.turn = 1 - this.turn;
            }),
          ],
    );
  }
  display() {
    return {
      headline: (this.turn === 0 ? "흑돌" : "백돌") + " 차례",
      grid: this.grid,
      winningLine: this.winningLine,
      last: this.last,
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
