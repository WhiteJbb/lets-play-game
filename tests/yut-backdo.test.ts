import test from "node:test";
import assert from "node:assert/strict";
import { Yut } from "../server/yut.ts";
import { yutValue, yutLabels, yutRoutes } from "../shared/classics.ts";
const names = ["청", "홍"];
function walk(g: Yut, from: number, steps: number, to: number, seat = 0) {
  g.turn = seat;
  g.rolling = false;
  g.bank = [steps];
  assert(g.act(seat, `put:${from}:${steps}:${to}`));
}

test("all 16 stick faces have one marked backdo, three do, six gae, four geol, yut and mo", () => {
  const counts: Record<number, number> = {};
  for (let bits = 0; bits < 16; bits++) {
    const sticks = Array.from({ length: 4 }, (_, i) =>
      Number(!!(bits & (1 << i))),
    );
    const v = yutValue(sticks);
    counts[v] = (counts[v] ?? 0) + 1;
    const g = new Yut(names);
    g.throwSticks(sticks);
    assert.equal(g.bank[0], v);
    assert.equal(g.rolling, v >= 4);
    assert(g.note.includes(yutLabels[v]));
  }
  assert.deepEqual(counts, { [-1]: 1, 1: 3, 2: 6, 3: 4, 4: 1, 5: 1 });
  assert.deepEqual(yutRoutes(23, -1), []); // client may not invent reverse paths
});

test("backdo follows arrival branch at center, junctions, and gate instead of arbitrary predecessor", () => {
  for (const [corner, steps, center, expected] of [
    [5, 3, 23, 22],
    [10, 3, 23, 27],
    [5, 5, 25, 24],
    [10, 5, 29, 28],
  ]) {
    const g = new Yut(names);
    walk(g, 0, 5, 5);
    if (corner === 10) walk(g, 5, 5, 10);
    walk(g, corner, steps, center);
    g.turn = 0;
    assert.equal(g.view(0).yut!.back![center], expected);
    walk(g, center, -1, expected);
  }
  const g = new Yut(names);
  walk(g, 0, 5, 5);
  walk(g, 5, 3, 23);
  walk(g, 23, 3, 20);
  walk(g, 20, -1, 29);
  walk(g, 29, -1, 28);
  walk(g, 28, -1, 23);
  walk(g, 23, -1, 22);
  walk(g, 22, -1, 21);
  walk(g, 21, -1, 5);
  walk(g, 5, -1, 4);
  const outer = new Yut(names);
  walk(outer, 0, 5, 5);
  walk(outer, 5, 5, 10);
  walk(outer, 10, 5, 15);
  walk(outer, 15, 5, 20);
  walk(outer, 20, -1, 19);
});

test("first-square retreat returns to reserve, cannot win or capture reserve, resets trail", () => {
  const g = new Yut(names);
  walk(g, 0, 1, 1);
  walk(g, 1, -1, 0);
  assert.deepEqual(g.positions[0], [0, 0, 0, 0]);
  assert.deepEqual(g.trails[0][0], [0]);
  assert.equal(g.turn, 1);
  assert(!g.result);
  assert(!g.note.includes("잡"));
  walk(g, 0, 2, 2);
  walk(g, 2, -1, 1);
});

test("no active piece offers explicit skip, preserving other bank values and blocking remote backwards-from-reserve", () => {
  const g = new Yut(names);
  g.rolling = false;
  g.bank = [-1, 2, -1];
  assert(!g.act(0, "put:0:-1:20"));
  assert(!g.act(1, "skip-back"));
  assert(g.act(0, "skip-back"));
  assert.deepEqual(g.bank, [2, -1]);
  assert(g.act(0, "put:0:2:2"));
  assert(!g.act(0, "skip-back"));
  assert(g.act(0, "put:2:-1:1"));
  assert.equal(g.turn, 1);
  const finished = new Yut(names);
  finished.positions[0] = [30, 30, 0, 0];
  finished.bank = [-1];
  finished.rolling = false;
  assert.deepEqual(
    finished.view(0).moves.map((m) => m.key),
    ["skip-back"],
  );
  assert(finished.act(0, "skip-back"));
  assert.equal(finished.turn, 1);
  assert.deepEqual(finished.positions[0], [30, 30, 0, 0]);
});

test("merging stack follows last arriving path; retreat and capture reset every piece route", () => {
  const g = new Yut(names);
  walk(g, 0, 5, 5);
  walk(g, 5, 3, 23); // first comes by22
  walk(g, 0, 5, 5);
  walk(g, 5, 5, 10);
  walk(g, 10, 3, 23); // second comes by27
  assert.deepEqual(g.positions[0], [23, 23, 0, 0]);
  assert.deepEqual(g.trails[0][0], g.trails[0][1]);
  g.positions[1][0] = 27;
  g.positions[1][1] = 27;
  walk(g, 23, -1, 27);
  assert.deepEqual(g.positions[0], [27, 27, 0, 0]);
  assert.deepEqual(g.positions[1], [0, 0, 0, 0]);
  assert.deepEqual(g.trails[1], [[0], [0], [0], [0]]);
  assert(g.rolling);
  assert.equal(g.turn, 0);
  assert(!g.act(0, "put:27:-1:26")); // must take capture roll first
});

test("yut and mo captures each earn their own extra throw, preserve bank, only one bonus for a captured stack", () => {
  for (const value of [1, 4, 5]) {
    const g = new Yut(names);
    g.positions[1] = [value, value, 0, 0];
    g.throwSticks(
      value === 4 ? [1, 1, 1, 1] : value === 5 ? [0, 0, 0, 0] : [1, 0, 0, 0],
    );
    if (value >= 4) g.throwSticks([1, 1, 0, 0]);
    assert(g.act(0, `put:0:${value}:${value}`));
    assert(g.rolling);
    assert.equal(g.turn, 0);
    assert.deepEqual(g.bank, value >= 4 ? [2] : []);
    g.throwSticks([1, 0, 0, 0]);
    assert(!g.rolling);
    assert.deepEqual(g.bank, value >= 4 ? [2, 1] : [1]);
    assert(!g.act(0, `put:0:${value}:${value}`) || value === 1);
  }
});

test("four-player teammate uses shared history, terminal move grants no capture throw", () => {
  const g = new Yut(["청1", "홍1", "청2", "홍2"]);
  walk(g, 0, 5, 5, 0);
  walk(g, 5, 3, 23, 2);
  walk(g, 23, -1, 22, 0);
  assert.equal(g.positions[0][0], 22);
  g.positions[0] = [20, 20, 20, 20];
  g.rolling = false;
  g.bank = [5, 1];
  g.turn = 2;
  assert(g.act(2, "put:20:5:30"));
  assert.deepEqual(g.outcomes, ["win", "loss", "win", "loss"]);
  assert.deepEqual(g.view(2).moves, []);
  assert(!g.act(2, "roll"));
});
