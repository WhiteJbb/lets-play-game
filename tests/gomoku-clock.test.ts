import test from "node:test";
import assert from "node:assert/strict";
import { Gomoku } from "../server/boards.ts";
import { ChessTable } from "../server/chess.ts";
import { chessClocks } from "../shared/chess-control.ts";

test("Renju clocks: all shared presets; black first, only legal placements increment", () => {
  for (const preset of Object.keys(
    chessClocks,
  ) as (keyof typeof chessClocks)[]) {
    let now = 0;
    const g = new Gomoku(["black", "white"], () => now);
    g.setClock(preset);
    const initial = chessClocks[preset].minutes * 60000;
    now = 1000;
    assert.equal(
      g.display().gomokuControl.running,
      preset === "unlimited" ? undefined : 0,
    );
    assert(!g.act(1, "put:112"));
    assert(!g.act(0, "put:225"));
    assert.equal(
      g.display().gomokuControl.remaining[0],
      initial ? initial - 1000 : 0,
    );
    assert(g.act(0, "put:112"));
    assert.equal(
      g.display().gomokuControl.remaining[0],
      initial ? initial - 1000 + chessClocks[preset].increment * 1000 : 0,
    );
    g.setClock("unlimited");
    assert.equal(g.display().gomokuControl.preset, preset);
    now = 2000;
    assert(!g.act(1, "put:112"));
    assert(g.act(1, "put:0"));
    assert.equal(
      g.display().gomokuControl.remaining[1],
      initial ? initial - 1000 + chessClocks[preset].increment * 1000 : 0,
    );
  }
});
test("Renju forbidden point drains time with no increment, expires once and freezes", () => {
  let now = 0;
  const g = new Gomoku(["b", "w"], () => now);
  g.setClock("3+2");
  [111, 113, 97, 127].forEach((i) => (g.grid[i] = 1));
  now = 5000;
  assert(!g.act(0, "put:112"));
  assert.equal(g.grid[112], 0);
  assert.equal(g.display().gomokuControl.remaining[0], 175000);
  now = 180000;
  assert(g.expire());
  assert.deepEqual(g.outcomes, ["loss", "win"]);
  assert.equal(g.timeoutAt(), undefined);
  assert(!g.expire());
  assert(!g.act(0, "put:0"));
  now += 100000;
  assert.deepEqual(g.display().gomokuControl.remaining, [0, 180000]);
});
test("Renju last-second win freezes clock; timeout beats late winning move; unlimited no timeout", () => {
  for (const late of [false, true]) {
    let now = 0;
    const g = new Gomoku(["b", "w"], () => now);
    g.setClock("5+0");
    [105, 106, 107, 108].forEach((i) => (g.grid[i] = 1));
    now = late ? 300000 : 299999;
    assert(g.act(0, "put:109"));
    assert.deepEqual(g.outcomes, late ? ["loss", "win"] : ["win", "loss"]);
    assert.equal(g.grid[109], late ? 0 : 1);
    assert.equal(g.timeoutAt(), undefined);
  }
  let now = 0;
  const g = new Gomoku(["b", "w"], () => now);
  now = 1e12;
  assert(!g.expire());
  assert.equal(g.timeoutAt(), undefined);
  assert(g.act(0, "put:112"));
});
test("chess remains white first with independent clock contract", () => {
  let now = 0;
  const g = new ChessTable(["w", "b"], undefined, () => now);
  g.setClock("3+2");
  now = 1000;
  assert.equal(g.display().chessControl.running, 0);
  assert(g.act(0, "put:52:36"));
  assert.equal(g.display().chessControl.remaining[0], 181000);
});
