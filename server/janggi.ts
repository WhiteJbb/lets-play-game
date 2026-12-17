import { Game, action, seq } from "./core.ts";
import { pieceName, square, type Duel } from "../shared/classics.ts";

const directions = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
];
const diagonals = [
  [1, 1],
  [-1, 1],
  [1, -1],
  [-1, -1],
];
const cell = (x: number, y: number) =>
  x >= 0 && x < 9 && y >= 0 && y < 10 ? y * 9 + x : -1;
const side = (p: string) => (p === p.toUpperCase() ? 0 : 1);
const palace = (x: number, y: number, who: number) =>
  x >= 3 && x <= 5 && (who === 0 ? y >= 7 && y <= 9 : y >= 0 && y <= 2);
const hub = (x: number, y: number) => x === 4 && (y === 1 || y === 8);
export function initialJanggi() {
  const army = [
    "reha.aher",
    "....k....",
    ".c.....c.",
    "s.s.s.s.s",
    ".........",
  ];
  return [
    ...army,
    ...army
      .slice()
      .reverse()
      .map((row) => row.toUpperCase()),
  ]
    .join("")
    .split("")
    .map((p) => (p === "." ? "" : p));
}

// Movement before king safety filtering. The palace has only the two marked
// diagonals, never a connection between adjacent edge midpoints.
export function targets(b: string[], from: number) {
  const p = b[from];
  if (!p) return [];
  const color = side(p),
    kind = p.toLowerCase(),
    x = from % 9,
    y = Math.floor(from / 9);
  const result: number[] = [];
  const add = (to: number) => {
    if (to >= 0 && (!b[to] || side(b[to]) !== color)) result.push(to);
  };
  if (kind === "h" || kind === "e") {
    for (const [dx, dy] of directions) {
      let u = x + dx,
        v = y + dy;
      if (cell(u, v) < 0 || b[cell(u, v)]) continue;
      for (const bend of [-1, 1]) {
        const sx = dx || bend,
          sy = dy || bend,
          next = cell(u + sx, v + sy);
        if (kind === "h") add(next);
        else if (next >= 0 && !b[next]) add(cell(u + 2 * sx, v + 2 * sy));
      }
    }
    return result;
  }
  for (const [dx, dy] of [...directions, ...diagonals]) {
    let u = x,
      v = y,
      screen = false;
    while (true) {
      if (dx && dy && !hub(u, v) && !hub(u + dx, v + dy)) break;
      u += dx;
      v += dy;
      const to = cell(u, v);
      if (to < 0) break;
      const occupant = b[to];
      if (kind === "k" || kind === "a") {
        if (palace(u, v, color)) add(to);
        break;
      }
      if (kind === "s") {
        if (dy === 0 || dy === (color ? 1 : -1)) add(to);
        break;
      }
      if (kind === "c") {
        if (occupant.toLowerCase() === "c") break;
        if (!screen) {
          screen = !!occupant;
          continue;
        }
      }
      add(to);
      if (occupant) break;
    }
  }
  return result;
}
const king = (b: string[], who: number) => b.indexOf(who ? "k" : "K");
export function checked(b: string[], who: number) {
  const at = king(b, who);
  return b.some((p, i) => p && side(p) !== who && targets(b, i).includes(at));
}
export function facing(b: string[]) {
  const a = king(b, 1),
    z = king(b, 0);
  if (a % 9 !== z % 9) return false;
  for (let i = a + 9; i < z; i += 9) if (b[i]) return false;
  return true;
}
export class Janggi extends Game {
  board: string[];
  last?: [number, number];
  captures: Duel["captures"] = [[], []];
  passes = 0;
  ply = 0;
  seen = new Map<string, number>();
  constructor(names: string[], board = initialJanggi(), turn = 0) {
    super(names);
    this.board = board;
    this.turn = turn;
    this.seen.set(this.position(), 1);
  }
  private position() {
    return this.turn + this.board.map((p) => p || ".").join("");
  }
  private finishMove(wasFacing: boolean) {
    this.turn = 1 - this.turn;
    this.ply++;
    const id = this.position(),
      repeats = (this.seen.get(id) ?? 0) + 1;
    this.seen.set(id, repeats);
    if (checked(this.board, this.turn) && !this.legal().length)
      this.winners([1 - this.turn], " · 외통장군");
    else if (wasFacing && facing(this.board)) this.winners([], " · 빅장");
    else if (this.passes === 2) this.winners([], " · 양쪽 한 수 쉼");
    else if (repeats >= 3) this.winners([], " · 같은 배치 3회");
  }
  legal() {
    const b = this.board,
      who = this.turn,
      ahead = facing(b);
    const moves = seq(b.length)
      .filter((i) => b[i] && side(b[i]) === who)
      .flatMap((from) => {
        const p = b[from];
        const name = p === "s" ? "병" : pieceName[p.toLowerCase()];
        return targets(b, from).flatMap((to) => {
          if (b[to].toLowerCase() === "k") return [];
          const next = b.slice();
          next[to] = p;
          next[from] = "";
          if (checked(next, who)) return [];
          const label =
            name +
            " " +
            square(from, 9) +
            " → " +
            square(to, 9) +
            (b[to] ? " · 잡기" : "");
          return [
            action("put:" + from + ":" + to, label, () => {
              if (b[to]) this.captures[who].push(b[to]);
              this.board = next;
              this.last = [from, to];
              this.note = label;
              this.passes = 0;
              this.finishMove(ahead);
            }),
          ];
        });
      });
    if (!checked(b, who))
      moves.push(
        action(
          "pass",
          ahead ? "빅장 수락" : this.passes ? "한 수 쉼 · 무승부" : "한 수 쉼",
          () => {
            this.note = `${this.names[who]} 님이 ${ahead ? "빅장을 받았어요" : "한 수 쉬었어요"}`;
            this.last = undefined;
            this.passes++;
            this.finishMove(ahead);
          },
        ),
      );
    return moves;
  }
  display() {
    const check = checked(this.board, this.turn)
      ? king(this.board, this.turn)
      : undefined;
    const warning =
      (check !== undefined ? "장군! " : "") +
      (facing(this.board) ? "빅장 제안 · " : "");
    return {
      duel: {
        pieces: this.board.slice(),
        last: this.last,
        check,
        ply: this.ply,
        resting: this.passes > 0,
        facing: facing(this.board)
          ? [king(this.board, 0), king(this.board, 1)]
          : undefined,
        captures: [[...this.captures[0]], [...this.captures[1]]],
      } satisfies Duel,
      headline: this.result
        ? "대국 종료"
        : warning + (this.turn ? "한" : "초") + " · " + (this.ply + 1) + "수",
      stats: this.stats((i) => ({ value: i ? "한 漢" : "초 楚" })),
    };
  }
}
