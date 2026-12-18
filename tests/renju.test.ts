import { test } from "node:test";
import assert from "node:assert/strict";
import { renjuAnalyzer, type RenjuFoul } from "../shared/renju.ts";
import { Gomoku } from "../server/boards.ts";
import { catalog } from "../shared/games.ts";
import { books } from "../web/rulebook-content.ts";
import { quickRulebook } from "../web/rulebook-quick.ts";

type Point = [number, number];
const point = ([x, y]: Point) => y * 15 + x;
const board = (black: Point[], white: Point[] = []) => {
  const g = Array<number>(225).fill(0);
  for (const p of black) g[point(p)] = 1;
  for (const p of white) g[point(p)] = 2;
  return g;
};
const cross: Point[] = [
  [6, 7],
  [8, 7],
  [7, 6],
  [7, 8],
];
const fixtures: {
  name: string;
  black: Point[];
  white?: Point[];
  at?: Point;
  foul?: RenjuFoul;
}[] = [
  { name: "crossed open threes", black: cross, foul: "double-three" },
  { name: "one open three with two extension ends is not 33", black: [[6,7],[8,7]] },
  {
    name: "broken open three is a real three",
    black: [
      [5, 7],
      [8, 7],
      [7, 6],
      [7, 8],
    ],
    foul: "double-three",
  },
  {
    name: "edge threes cannot become open fours",
    black: [
      [0, 1],
      [2, 1],
      [1, 0],
      [1, 2],
    ],
    at: [1, 1],
  },
  {
    name: "white-blocked three is not open",
    black: cross,
    white: [
      [5, 7],
      [9, 7],
    ],
  },
  {
    name: "overline-blocked endpoints are not straight-four completions",
    black: [...cross, [3, 7], [11, 7]],
  },
  {
    name: "single open four is not two fours",
    black: [
      [5, 7],
      [6, 7],
      [8, 7],
    ],
  },
  {
    name: "closed four is legal",
    black: [
      [4, 7],
      [5, 7],
      [6, 7],
    ],
    white: [[3, 7]],
  },
  {
    name: "broken four is legal",
    black: [
      [4, 7],
      [5, 7],
      [8, 7],
    ],
  },
  {
    name: "four-three is legal",
    black: [
      [5, 7],
      [6, 7],
      [8, 7],
      [7, 6],
      [7, 8],
    ],
  },
  {
    name: "crossed fours",
    black: [
      [5, 7],
      [6, 7],
      [8, 7],
      [7, 5],
      [7, 6],
      [7, 8],
    ],
    foul: "double-four",
  },
  {
    name: "same-axis distinct fours",
    black: [
      [4, 7],
      [6, 7],
      [8, 7],
      [10, 7],
    ],
    foul: "double-four",
  },
  {
    name: "six in a row",
    black: [
      [4, 7],
      [5, 7],
      [6, 7],
      [8, 7],
      [9, 7],
    ],
    foul: "overline",
  },
  {
    name: "fake three: extension creates perpendicular overline",
    black: [...cross, [9, 5], [9, 6], [9, 8], [9, 9], [9, 10]],
    white: [[4, 7]],
  },
  {
    name: "fake three: extension creates double-four",
    black: [...cross, [9, 5], [9, 6], [9, 8]],
    white: [[4, 7]],
  },
  {
    name: "fake three: extension already wins five elsewhere",
    black: [...cross, [9, 5], [9, 6], [9, 8], [9, 9]],
    white: [[4, 7]],
  },
  {
    name: "fake three: extension creates recursive double-three",
    black: [...cross, [9, 6], [9, 8], [8, 6], [10, 8]],
    white: [[4, 7]],
  },
];
for (const fixture of fixtures)
  test("Renju: " + fixture.name + " in all 8 symmetries", () => {
    for (let mirror = 0; mirror < 2; mirror++)
      for (let rotation = 0; rotation < 4; rotation++) {
        const transform = ([x0, y0]: Point): Point => {
          let x = mirror ? 14 - x0 : x0,
            y = y0;
          for (let r = 0; r < rotation; r++) [x, y] = [14 - y, x];
          return [x, y];
        };
        const grid = board(
          fixture.black.map(transform),
          fixture.white?.map(transform),
        );
        const before = [...grid];
        assert.equal(
          renjuAnalyzer(grid)(point(transform(fixture.at ?? [7, 7]))).foul,
          fixture.foul,
        );
        assert.deepEqual(grid, before, "analysis must not mutate input");
      }
  });

test("Renju: recursive false-three exception reverses legality at two nested extensions", () => {
  // A=(7,7) -> horizontal open four at B=(9,7).
  // B's vertical three can only extend at C=(9,9), since (9,4) is white.
  // Before adding the lower fork C is legal, B is 33, A is legal.
  // With the lower fork C becomes 33, B's vertical three becomes fake,
  // B becomes legal, and A now creates two real threes and is forbidden.
  const base: Point[] = [...cross, [9, 6], [9, 8], [10, 6], [8, 8]];
  const white: Point[] = [
    [4, 7],
    [9, 4],
  ];
  for (const deep of [false, true]) {
    const extra: Point[] = deep
      ? [
          [8, 9],
          [10, 9],
          [8, 10],
          [10, 8],
        ]
      : [];
    const grid = board([...base, ...extra], white);
    assert.equal(
      renjuAnalyzer(grid)(point([7, 7])).foul,
      deep ? "double-three" : undefined,
    );
    grid[point([7, 7])] = 1;
    assert.equal(
      renjuAnalyzer(grid)(point([9, 7])).foul,
      deep ? undefined : "double-three",
    );
    grid[point([9, 7])] = 1;
    assert.equal(
      renjuAnalyzer(grid)(point([9, 9])).foul,
      deep ? "double-three" : undefined,
    );
  }
});

test("Renju RIF 9.2: exact five wins even with simultaneous perpendicular overline or forks", () => {
  const five: Point[] = [
    [3, 7],
    [4, 7],
    [5, 7],
    [6, 7],
  ];
  for (const extra of [
    [
      [7, 4],
      [7, 5],
      [7, 6],
      [7, 8],
      [7, 9],
    ], // perpendicular six
    [
      [7, 5],
      [7, 6],
      [7, 8],
      [5, 5],
      [6, 6],
      [8, 8],
    ], // double-four
    [
      [7, 6],
      [7, 8],
      [6, 6],
      [8, 8],
    ], // double-three
  ] as Point[][]) {
    const g = new Gomoku(["Black", "White"]);
    g.grid = board([...five, ...extra]);
    const result = renjuAnalyzer(g.grid)(112);
    assert.equal(result.foul, undefined);
    assert.equal(result.five?.length, 5);
    assert(g.act(0, "put:112"));
    assert.deepEqual(g.outcomes, ["win", "loss"]);
    assert.equal(g.winningLine?.length, 5);
  }
});

test("Renju: black forbidden server action is rejected without changing turn, board or cue", () => {
  for (const fixture of fixtures.filter((f) => f.foul)) {
    const g = new Gomoku(["Black", "White"]);
    g.grid = board(fixture.black, fixture.white);
    const i = point(fixture.at ?? [7, 7]);
    const before = JSON.stringify(g.view(0));
    assert.equal(g.view(1).forbidden?.[i], fixture.foul);
    assert(!g.view(0).moves.some((m) => m.key === "put:" + i));
    assert(!g.act(0, "put:" + i));
    assert.equal(JSON.stringify(g.view(0)), before);
    assert.equal(g.turn, 0);
    assert.equal(g.grid[i], 0);
  }
});

test("Renju: white can play every black-foul pattern; white overline wins", () => {
  for (const fixture of fixtures.filter((f) => f.foul)) {
    const g = new Gomoku(["Black", "White"]);
    g.grid = board([], fixture.black);
    g.turn = 1;
    assert.equal(g.view(1).forbidden, undefined);
    const i = point(fixture.at ?? [7, 7]);
    assert(g.act(1, "put:" + i));
    if (fixture.foul === "overline")
      assert.deepEqual(g.outcomes, ["loss", "win"]);
    else assert.equal(g.result, undefined);
  }
});

test("Renju: cached forbidden intersections follow moves and arbitrary restored boards", () => {
  const g = new Gomoku(["Black", "White"]);
  g.grid = board(cross);
  assert.equal(g.view(0).forbidden?.[112], "double-three");
  g.grid[point([5, 7])] = 2;
  g.grid[point([9, 7])] = 2;
  assert.equal(g.view(0).forbidden?.[112], undefined);
  assert(g.act(0, "put:112"));
  assert.equal(g.view(0).forbidden, undefined);
  assert(g.act(1, "put:0"));
  assert(g.view(0).forbidden);
});

test("Renju: source and all rulebook summaries agree about forbidden and opening rules", () => {
  assert.match(catalog.gomoku.rules.join(" "), /삼삼·사사·장목/);
  assert.match(books.gomoku.actions.join(" "), /정확한 5목.*우선/);
  assert.match(books.gomoku.setup.join(" "), /첫 돌 위치 제한.*생략/);
  assert.match(quickRulebook("gomoku").exception, /흑만.*금지/);
});
