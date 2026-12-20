// Shared display metadata only: all move generation and adjudication stay on the server.
export type Duel = {
  /** Top left first. Uppercase = White/Cho, lowercase = Black/Han. */
  pieces: string[];
  last?: [number, number];
  check?: number;
  /** Pieces taken by each player; public and never inferred from starting material. */
  captures: [string[], string[]];
  ply: number;
  resting?: boolean;
  facing?: [number, number];
};
export const chessPieces: Record<string, string> = {
  k: "킹",
  q: "퀸",
  r: "룩",
  b: "비숍",
  n: "나이트",
  p: "폰",
};
export const janggiPieces: Record<string, string> = {
  K: "楚",
  k: "漢",
  R: "車",
  r: "車",
  C: "包",
  c: "包",
  H: "馬",
  h: "馬",
  E: "象",
  e: "象",
  A: "士",
  a: "士",
  S: "卒",
  s: "兵",
};
export const pieceName: Record<string, string> = {
  k: "궁",
  r: "차",
  c: "포",
  h: "마",
  e: "상",
  a: "사",
  s: "졸",
};
export const square = (i: number, cols = 8) =>
  "abcdefghi"[i % cols] + ((cols === 8 ? 8 : 10) - Math.floor(i / cols));
export type YutView = {
  positions: number[][];
  sticks: number[];
  bank: number[];
  last?: number;
  /** Authoritative reverse destination per active team position. */
  back?: Record<number, number>;
};
export const YUT_DONE = 30;
// 1–20 run counterclockwise from the gate. A shortcut is chosen at the
// START of a move; landing at the centre can turn onto the exit diagonal.
const yutPaths = [
  [...Array.from({ length: 21 }, (_, i) => i), YUT_DONE],
  [5, 21, 22, 23, 24, 25, 15, 16, 17, 18, 19, 20, YUT_DONE],
  [10, 26, 27, 23, 28, 29, 20, YUT_DONE],
];
export function yutRoutes(from: number, steps: number) {
  // Reverse paths need server-owned history; never guess a shared junction.
  if (steps < 1) return [];
  const paths =
    from === 23
      ? [yutPaths[2]]
      : from <= 20
        ? yutPaths.filter((path, i) => !i || path[0] === from)
        : yutPaths.slice(1).filter((path) => path.includes(from));
  return paths.map((path) => {
    const offset = path.indexOf(from);
    return path.slice(offset, offset + steps + 1);
  });
}
export const YUT_MARKED_STICK = 3;
export const yutValue = (sticks: readonly number[]) => {
  const count = sticks.reduce((a, b) => a + b, 0);
  return count === 1 && sticks[YUT_MARKED_STICK] === 1 ? -1 : count || 5;
};
export const yutLabels: Record<number, string> = {
  [-1]: "빽도",
  1: "도",
  2: "개",
  3: "걸",
  4: "윷",
  5: "모",
};
export const yutDistance = (steps: number) =>
  steps === -1 ? "뒤로 1칸" : steps + "칸";
export const team = (seat: number) => (seat % 2 === 0 ? "청팀" : "홍팀");
export function spaceName(at: number) {
  switch (at) {
    case 0:
      return "새 말";
    case 5:
      return "오른쪽 위";
    case 10:
      return "왼쪽 위";
    case 15:
      return "왼쪽 아래";
    case 20:
      return "출구";
    case 23:
      return "한가운데";
    case YUT_DONE:
      return "완주";
    default:
      return at + "번 칸";
  }
}
