/** Renju adjudication, RIF §§3, 9.1–9.3: https://www.renju.net/rifrules/
 * Only the new stone's lines count. Exact five wins before any foul (9.2).
 * Fours are distinct sets of four stones, not directions or winning endpoints.
 * A three must extend to a straight four by a legal, non-winning black move;
 * recursive double-three exceptions are evaluated without a depth cutoff.
 * This module has no random, DOM, or server dependencies; solo uses it too.
 */
export type RenjuFoul = "double-three" | "double-four" | "overline";
export const renjuFoulNames: Record<RenjuFoul, string> = {
  "double-three": "삼삼",
  "double-four": "사사",
  overline: "장목",
};
const axes = [
  [1, 0],
  [0, 1],
  [1, 1],
  [1, -1],
] as const;
const size = 15;
const index = (x: number, y: number) =>
  x >= 0 && x < size && y >= 0 && y < size ? y * size + x : -1;
const along = (point: number, dx: number, dy: number, offset: number) =>
  index((point % size) + dx * offset, Math.floor(point / size) + dy * offset);

export function stoneLines(grid: readonly number[], point: number): number[][] {
  const color = grid[point];
  if (!color) return [];
  return axes.map(([dx, dy]) => {
    const line = [point];
    for (const d of [-1, 1]) {
      for (let n = 1; n < size; n++) {
        const p = along(point, dx, dy, n * d);
        if (p < 0 || grid[p] !== color) break;
        if (d < 0) line.unshift(p);
        else line.push(p);
      }
    }
    return line;
  });
}

// Every five-cell window containing point; its single gap must finish exactly
// five on this axis. A straight four's two ends collapse into the same set.
function fourCount(grid: readonly number[], point: number): number {
  const patterns = new Set<string>();
  for (const [dx, dy] of axes) {
    for (let offset = -4; offset <= 0; offset++) {
      const cells = Array.from({ length: 5 }, (_, n) =>
        along(point, dx, dy, offset + n),
      );
      if (cells.some((p) => p < 0 || grid[p] === 2)) continue;
      const stones = cells.filter((p) => grid[p] === 1);
      if (stones.length !== 4) continue;
      if (
        grid[along(point, dx, dy, offset - 1)] === 1 ||
        grid[along(point, dx, dy, offset + 5)] === 1
      )
        continue;
      patterns.add(stones.join(","));
    }
  }
  return patterns.size;
}

// Only possible straight-four extensions are searched, rather than every
// empty intersection. Both ends must make exact five, even at board edges.
function threeExtensions(grid: readonly number[], point: number) {
  const patterns = new Map<string, number[]>();
  for (const [dx, dy] of axes) {
    for (let offset = -3; offset <= 0; offset++) {
      const cells = Array.from({ length: 4 }, (_, n) =>
        along(point, dx, dy, offset + n),
      );
      if (cells.some((p) => p < 0 || grid[p] === 2)) continue;
      const stones = cells.filter((p) => grid[p] === 1);
      if (stones.length !== 3) continue;
      const left = along(point, dx, dy, offset - 1);
      const right = along(point, dx, dy, offset + 4);
      if (left < 0 || right < 0 || grid[left] !== 0 || grid[right] !== 0)
        continue;
      if (
        grid[along(point, dx, dy, offset - 2)] === 1 ||
        grid[along(point, dx, dy, offset + 5)] === 1
      )
        continue;
      const gap = cells.find((p) => grid[p] === 0)!;
      const key = stones.join(",");
      const candidates = patterns.get(key) ?? [];
      if (!candidates.includes(gap)) candidates.push(gap);
      patterns.set(key, candidates);
    }
  }
  return patterns;
}

export type RenjuAnalysis = { foul?: RenjuFoul; five?: number[] };
export function renjuAnalyzer(source: readonly number[]) {
  // Never mutate the game's board, including while recursively testing a three.
  const grid = [...source];
  const memo = new Map<string, RenjuAnalysis>();
  function placed(point: number): RenjuAnalysis {
    const key = point + ":" + grid.join("");
    const cached = memo.get(key);
    if (cached) return cached;
    const lines = stoneLines(grid, point);
    let answer: RenjuAnalysis;
    const five = lines.find((line) => line.length === 5);
    if (five) answer = { five };
    else if (lines.some((line) => line.length > 5))
      answer = { foul: "overline" };
    else if (fourCount(grid, point) > 1) answer = { foul: "double-four" };
    else {
      let threes = 0;
      const candidates = threeExtensions(grid, point);
      // A single possible three is legal regardless of its extensions.
      if (candidates.size > 1) {
        for (const extensions of candidates.values()) {
          const real = extensions.some((extension) => {
            grid[extension] = 1;
            const result = placed(extension);
            grid[extension] = 0;
            // RIF's definition of a three excludes extensions making five.
            return !result.foul && !result.five;
          });
          if (real && ++threes === 2) break;
        }
      }
      answer = threes > 1 ? { foul: "double-three" } : {};
    }
    memo.set(key, answer);
    return answer;
  }
  return (point: number): RenjuAnalysis => {
    if (
      !Number.isInteger(point) ||
      point < 0 ||
      point >= size * size ||
      grid[point] !== 0
    )
      throw new Error("Renju analysis requires an empty intersection");
    grid[point] = 1;
    const result = placed(point);
    grid[point] = 0;
    return result;
  };
}
